const express = require('express');
const { db } = require('../db');

const router = express.Router();

const money = (cents) => `A$${(cents / 100).toFixed(2)}`;
const percent = (part, total) =>
  total > 0 ? Number(((part / total) * 100).toFixed(2)) : 0;

function getCompletedRun(req, res, next) {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid run ID' });
  }

  const run = db.prepare(`
    SELECT *
    FROM simulation_runs
    WHERE id = ?
  `).get(id);

  if (!run) {
    return res.status(404).json({ error: 'Run not found' });
  }

  if (run.status !== 'completed') {
    return res.status(409).json({
      error: 'Commercial analysis requires a completed run'
    });
  }

  const reportCount = db.prepare(`
    SELECT COUNT(*) AS count
    FROM daily_reports
    WHERE run_id = ?
  `).get(id).count;

  if (reportCount !== 60) {
    return res.status(409).json({
      error: 'Commercial analysis requires 60 daily reports'
    });
  }

  req.commercialRun = run;
  next();
}

router.get('/runs/:id/commercial-report', getCompletedRun, (req, res) => {
  const runId = req.commercialRun.id;

  const performance = db.prepare(`
    SELECT
      SUM(customer_count) AS customers,
      SUM(transaction_count) AS transactions,
      SUM(units_sold) AS units_sold,
      SUM(revenue_cents) AS revenue_cents,
      SUM(cogs_cents) AS cogs_cents,
      SUM(expired_units) AS expired_units,
      SUM(write_off_cents) AS expiry_loss_cents,
      SUM(replenishment_spending_cents) AS replenishment_cents
    FROM daily_reports
    WHERE run_id = ?
  `).get(runId);

  const closing = db.prepare(`
    SELECT closing_cash_cents, closing_inventory_value_cents
    FROM daily_reports
    WHERE run_id = ? AND day_number = 60
  `).get(runId);

  const grossProfitCents =
    performance.revenue_cents - performance.cogs_cents;

  const business = {
    ...performance,
    gross_profit_cents: grossProfitCents,
    gross_margin_pct: percent(
      grossProfitCents,
      performance.revenue_cents
    ),
    closing_cash_cents: closing.closing_cash_cents,
    closing_inventory_value_cents:
      closing.closing_inventory_value_cents,
    average_transaction_cents:
      performance.transactions > 0
        ? Math.round(
            performance.revenue_cents / performance.transactions
          )
        : 0,
    average_basket_units:
      performance.transactions > 0
        ? Number(
            (performance.units_sold / performance.transactions).toFixed(2)
          )
        : 0,
    transaction_conversion_pct: percent(
      performance.transactions,
      performance.customers
    )
  };

  const categories = db.prepare(`
    SELECT
      p.category,
      SUM(ti.quantity) AS units_sold,
      SUM(ti.line_total_cents) AS revenue_cents,
      SUM(ti.quantity * ti.unit_cost_cents) AS cogs_cents,
      SUM(
        ti.line_total_cents - ti.quantity * ti.unit_cost_cents
      ) AS gross_profit_cents
    FROM transaction_items ti
    JOIN transactions t ON t.id = ti.transaction_id
    JOIN run_products p ON p.id = ti.product_id
    WHERE t.run_id = ?
    GROUP BY p.category
    ORDER BY revenue_cents DESC
  `).all(runId).map((row) => ({
    ...row,
    revenue_share_pct: percent(
      row.revenue_cents,
      performance.revenue_cents
    ),
    gross_margin_pct: percent(
      row.gross_profit_cents,
      row.revenue_cents
    )
  }));

  const products = db.prepare(`
    SELECT
      p.id AS product_id,
      p.product_key,
      p.name,
      p.category,
      p.initial_quantity,
      p.purchase_cost_cents,
      p.selling_price_cents,
      COALESCE(SUM(ti.quantity), 0) AS units_sold,
      COALESCE(SUM(ti.line_total_cents), 0) AS revenue_cents,
      COALESCE(SUM(ti.quantity * ti.unit_cost_cents), 0)
        AS cogs_cents
    FROM run_products p
    LEFT JOIN transaction_items ti ON ti.product_id = p.id
    WHERE p.run_id = ?
    GROUP BY p.id
    ORDER BY revenue_cents DESC, p.name
  `).all(runId).map((row) => ({
    ...row,
    gross_profit_cents: row.revenue_cents - row.cogs_cents
  }));

  const customerTypes = db.prepare(`
    SELECT
      v.customer_type,
      COUNT(*) AS visits,
      COUNT(t.id) AS transactions,
      COALESCE(SUM(t.total_cents), 0) AS revenue_cents
    FROM customer_visits v
    LEFT JOIN transactions t ON t.customer_visit_id = v.id
    WHERE v.run_id = ?
    GROUP BY v.customer_type
    ORDER BY visits DESC
  `).all(runId).map((row) => ({
    ...row,
    conversion_pct: percent(row.transactions, row.visits)
  }));

  const shoppingMissions = db.prepare(`
    SELECT
      v.shopping_mission,
      COUNT(*) AS visits,
      COUNT(t.id) AS transactions,
      COALESCE(SUM(t.total_cents), 0) AS revenue_cents
    FROM customer_visits v
    LEFT JOIN transactions t ON t.customer_visit_id = v.id
    WHERE v.run_id = ?
    GROUP BY v.shopping_mission
    ORDER BY revenue_cents DESC
  `).all(runId);

  // Model convention: Day 1 is Monday.
  // Days 6 and 7 of each seven-day cycle are weekends.
  const weekdayWeekend = db.prepare(`
    SELECT
      CASE
        WHEN ((day_number - 1) % 7) IN (5, 6)
        THEN 'Weekend'
        ELSE 'Weekday'
      END AS day_type,
      COUNT(*) AS days,
      SUM(customer_count) AS customers,
      SUM(transaction_count) AS transactions,
      SUM(units_sold) AS units_sold,
      SUM(revenue_cents) AS revenue_cents
    FROM daily_reports
    WHERE run_id = ?
    GROUP BY day_type
    ORDER BY day_type
  `).all(runId).map((row) => ({
    ...row,
    average_daily_revenue_cents:
      Math.round(row.revenue_cents / row.days),
    average_daily_customers:
      Number((row.customers / row.days).toFixed(2))
  }));

  const brainEvents = db.prepare(`
    SELECT
      event_type,
      COUNT(*) AS event_count,
      COUNT(DISTINCT day_number) AS affected_days,
      COUNT(DISTINCT product_id) AS affected_products
    FROM store_brain_events
    WHERE run_id = ?
    GROUP BY event_type
    ORDER BY event_count DESC
  `).all(runId);

  const daily = db.prepare(`
    SELECT
      day_number,
      customer_count,
      transaction_count,
      units_sold,
      revenue_cents,
      cogs_cents,
      expired_units,
      write_off_cents,
      replenishment_spending_cents,
      closing_cash_cents,
      closing_inventory_value_cents
    FROM daily_reports
    WHERE run_id = ?
    ORDER BY day_number
  `).all(runId);

  const inventoryMovements = db.prepare(`
    SELECT
      movement_type,
      COUNT(*) AS movement_count,
      SUM(quantity_change) AS net_units,
      SUM(value_cents) AS recorded_value_cents
    FROM inventory_movements
    WHERE run_id = ?
    GROUP BY movement_type
    ORDER BY movement_type
  `).all(runId);

  const replenishment = db.prepare(`
    SELECT
      COUNT(*) AS order_count,
      COALESCE(SUM(total_cost_cents), 0) AS ordered_cost_cents
    FROM replenishment_orders
    WHERE run_id = ?
  `).get(runId);

  const stockoutEvents = brainEvents.find(
    (event) => event.event_type === 'sold_out'
  )?.event_count ?? 0;

  const cashConstraintEvents = brainEvents.find(
    (event) => event.event_type === 'cash_constraint'
  )?.event_count ?? 0;

  const expiryRate = percent(
    performance.expiry_loss_cents,
    performance.cogs_cents + performance.expiry_loss_cents
  );

  const highestCategory = categories[0] || null;

  const findings = [
    {
      id: 1,
      title: 'Expiry Loss and Perishable Inventory Risk',
      type: 'Operational trade-off',
      observation:
        `${performance.expired_units} units expired during the 60-day run.`,
      evidence:
        `Recorded expiry loss was ${money(performance.expiry_loss_cents)}, ` +
        `equivalent to ${expiryRate}% of sold and expired stock cost combined.`,
      diagnosis:
        'Perishable inventory creates a trade-off between maintaining ' +
        'product availability and avoiding unsold stock reaching expiry.',
      business_implication:
        'Expiry reduces the commercial value recovered from purchased ' +
        'inventory and may offset otherwise positive gross profit.',
      recommendation:
        'Review shelf-life assumptions and order quantities for ' +
        'perishable products. Compare expiry loss and availability ' +
        'across additional simulation runs.'
    },
    {
      id: 2,
      title: 'Product Availability and Replenishment Decisions',
      type: 'Autonomous operations',
      observation:
        `${stockoutEvents} sold-out events and ` +
        `${cashConstraintEvents} cash-constraint events were recorded.`,
      evidence:
        `${replenishment.order_count} replenishment orders cost ` +
        `${money(replenishment.ordered_cost_cents)} in total. ` +
        `Closing operating cash was ${money(business.closing_cash_cents)}.`,
      diagnosis:
        'The Store Brain must balance product availability, ' +
        'replenishment spending and the operating cash constraint. ' +
        'Event counts indicate detected conditions, not measured lost sales.',
      business_implication:
        'Under-ordering can limit availability, while excessive ' +
        'ordering ties up cash and increases expiry exposure.',
      recommendation:
        'Review sold-out and cash-constraint events by product and day. ' +
        'Test alternative stock thresholds and order targets while ' +
        'preserving non-negative operating cash.'
    },
    {
      id: 3,
      title: 'Sales Concentration and Customer Basket Performance',
      type: 'Commercial performance',
      observation: highestCategory
        ? `${highestCategory.category} generated the highest category ` +
          `revenue at ${money(highestCategory.revenue_cents)}.`
        : 'No category sales were recorded.',
      evidence: highestCategory
        ? `This category represented ` +
          `${highestCategory.revenue_share_pct}% of total revenue. ` +
          `Average transaction value was ` +
          `${money(business.average_transaction_cents)} with ` +
          `${business.average_basket_units} units per transaction.`
        : 'No transaction evidence was available.',
      diagnosis:
        'The weighted shopping-mission demand model can concentrate ' +
        'sales in selected categories. Simulated demand does not ' +
        'establish real-world customer preferences.',
      business_implication:
        'Category concentration affects the revenue mix and makes ' +
        'commercial outcomes sensitive to the demand assumptions.',
      recommendation:
        'Compare category margins, customer missions and basket size. ' +
        'Run sensitivity tests with different demand seeds before ' +
        'using the results to guide real-world product allocation.'
    }
  ];

  res.json({
    report_title: '60-Day Commercial Report',
    run_id: runId,
    run_status: req.commercialRun.status,
    is_submitted: req.commercialRun.is_submitted === 1,
    period_days: 60,
    business_performance: business,
    customer_analysis: {
      customer_types: customerTypes,
      shopping_missions: shoppingMissions,
      weekday_weekend: weekdayWeekend
    },
    product_analysis: {
      categories,
      products,
      top_five_products: products.slice(0, 5),
      bottom_five_products: [...products]
        .sort((a, b) => a.revenue_cents - b.revenue_cents)
        .slice(0, 5)
    },
    inventory_operations: {
      replenishment,
      expiry_loss_pct_of_sold_and_expired_cost: expiryRate,
      store_brain_events: brainEvents,
      inventory_movements: inventoryMovements
    },
    daily_performance: daily,
    commercial_findings: findings,
    interpretation_notes: [
      'Gross profit equals sales revenue minus sold goods cost. It is not net profit.',
      'Opening inventory is funded separately from opening operating cash.',
      'Operating cash excludes rent, wages, utilities and other overheads.',
      'Store Brain event counts do not directly measure lost customer demand.',
      'The findings describe simulated outcomes and are not real-world forecasts.',
      'Weekday/weekend grouping assumes Day 1 is Monday.'
    ]
  });
});

module.exports = router;
