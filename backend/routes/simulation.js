const express = require('express');
const { db } = require('../db');
const catalogue = require('../data/products');
const { runSimulation, RULES } = require('../simulation/engine');

const router = express.Router();

const RUN_COLUMNS = `
  id, created_at, completed_at, status, is_submitted,
  simulation_days, opening_cash_cents,
  opening_inventory_budget_cents
`;

function parsePositiveId(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0
    ? number
    : null;
}

function getRun(id) {
  return db.prepare(`
    SELECT ${RUN_COLUMNS}, config_json
    FROM simulation_runs
    WHERE id = ?
  `).get(id);
}

function requireRun(req, res, next) {
  const id = parsePositiveId(req.params.id);

  if (!id) {
    return res.status(400).json({
      error: 'Invalid simulation run ID'
    });
  }

  const run = getRun(id);

  if (!run) {
    return res.status(404).json({
      error: 'Simulation run not found'
    });
  }

  req.simulationRun = run;
  next();
}

router.get('/model', (req, res) => {
  const openingInventoryCost = catalogue.reduce(
    (sum, p) => sum + p.purchase_cost_cents * p.initial_quantity,
    0
  );

  res.json({
    location: 'Swanston Street / Melbourne Town Hall, Melbourne CBD',
    store_format: 'Small autonomous supermarket',
    simulation_days: 60,
    opening_inventory_budget_cents: 4000000,
    opening_operating_cash_cents: 1500000,
    opening_inventory_cost_cents: openingInventoryCost,
    product_count: catalogue.length,
    products: catalogue,
    store_brain_rules: RULES,
    assumptions: {
      demand: 'Customer types, shopping missions, weighted product categories and weekday/weekend variation',
      expiry: 'Perishable stock expires at the start of its expiry day',
      sales: 'First-expiring-first-out inventory allocation',
      replenishment: 'Autonomous end-of-day ordering with next-day arrival',
      cash: 'Replenishment cost deducted when an order is placed',
      exclusions: 'Rent, staffing, utilities, equipment and other overheads are outside the model'
    }
  });
});

router.get('/runs', (req, res) => {
  const runs = db.prepare(`
    SELECT ${RUN_COLUMNS}
    FROM simulation_runs
    ORDER BY id DESC
  `).all();

  res.json({ runs });
});

router.get('/submitted-run', (req, res) => {
  const run = db.prepare(`
    SELECT ${RUN_COLUMNS}
    FROM simulation_runs
    WHERE is_submitted = 1
    LIMIT 1
  `).get();

  res.json({ run: run || null });
});

router.post('/runs', (req, res) => {
  const seed = req.body?.seed === undefined
    ? Math.floor(Math.random() * 1000000000)
    : req.body.seed;

  if (!Number.isSafeInteger(seed) || seed < 0 ||
      seed > 1000000000) {
    return res.status(400).json({
      error: 'Seed must be an integer between 0 and 1000000000'
    });
  }

  try {
    const result = runSimulation(seed);
    return res.status(201).json(result);
  } catch (error) {
    console.error('Simulation failed:', error);
    return res.status(500).json({
      error: 'Simulation failed',
      message: error.message
    });
  }
});

router.get('/runs/:id', requireRun, (req, res) => {
  const run = req.simulationRun;

  const summary = db.prepare(`
    SELECT
      COUNT(*) AS days_recorded,
      COALESCE(SUM(customer_count), 0) AS total_customers,
      COALESCE(SUM(transaction_count), 0) AS total_transactions,
      COALESCE(SUM(units_sold), 0) AS total_units_sold,
      COALESCE(SUM(revenue_cents), 0) AS total_revenue_cents,
      COALESCE(SUM(cogs_cents), 0) AS total_cogs_cents,
      COALESCE(SUM(expired_units), 0) AS total_expired_units,
      COALESCE(SUM(write_off_cents), 0) AS total_write_off_cents,
      COALESCE(SUM(replenishment_spending_cents), 0)
        AS total_replenishment_spending_cents
    FROM daily_reports
    WHERE run_id = ?
  `).get(run.id);

  const closing = db.prepare(`
    SELECT closing_cash_cents, closing_inventory_value_cents
    FROM daily_reports
    WHERE run_id = ?
    ORDER BY day_number DESC
    LIMIT 1
  `).get(run.id);

  const productCount = db.prepare(`
    SELECT COUNT(*) AS count
    FROM run_products
    WHERE run_id = ?
  `).get(run.id).count;

  res.json({
    run: {
      ...run,
      config: JSON.parse(run.config_json),
      config_json: undefined
    },
    summary: {
      ...summary,
      gross_profit_cents:
        summary.total_revenue_cents - summary.total_cogs_cents,
      closing_cash_cents: closing?.closing_cash_cents ?? null,
      closing_inventory_value_cents:
        closing?.closing_inventory_value_cents ?? null,
      product_count: productCount
    }
  });
});

router.get('/runs/:id/days', requireRun, (req, res) => {
  const days = db.prepare(`
    SELECT *
    FROM daily_reports
    WHERE run_id = ?
    ORDER BY day_number
  `).all(req.simulationRun.id);

  res.json({
    run_id: req.simulationRun.id,
    days
  });
});

router.get('/runs/:id/days/:day', requireRun, (req, res) => {
  const day = parsePositiveId(req.params.day);

  if (!day || day > 60) {
    return res.status(400).json({
      error: 'Day must be between 1 and 60'
    });
  }

  const runId = req.simulationRun.id;

  const report = db.prepare(`
    SELECT *
    FROM daily_reports
    WHERE run_id = ? AND day_number = ?
  `).get(runId, day);

  if (!report) {
    return res.status(404).json({
      error: 'Daily report not found'
    });
  }

  const inventory = db.prepare(`
    SELECT
      p.id AS product_id,
      p.product_key,
      p.name,
      p.category,
      i.closing_quantity,
      i.closing_value_cents
    FROM daily_inventory i
    JOIN run_products p ON p.id = i.product_id
    WHERE i.run_id = ? AND i.day_number = ?
    ORDER BY p.category, p.name
  `).all(runId, day);

  const transactions = db.prepare(`
    SELECT
      t.id,
      t.transaction_time,
      t.total_cents,
      v.customer_type,
      v.shopping_mission,
      COALESCE(SUM(ti.quantity), 0) AS units
    FROM transactions t
    JOIN customer_visits v ON v.id = t.customer_visit_id
    LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
    WHERE t.run_id = ? AND t.day_number = ?
    GROUP BY t.id
    ORDER BY t.transaction_time, t.id
  `).all(runId, day);

  const brainEvents = db.prepare(`
    SELECT
      e.*,
      p.product_key,
      p.name AS product_name
    FROM store_brain_events e
    LEFT JOIN run_products p ON p.id = e.product_id
    WHERE e.run_id = ? AND e.day_number = ?
    ORDER BY e.id
  `).all(runId, day);

  const replenishmentOrders = db.prepare(`
    SELECT *
    FROM replenishment_orders
    WHERE run_id = ? AND ordered_day = ?
    ORDER BY id
  `).all(runId, day);

  const inventoryMovements = db.prepare(`
    SELECT
      m.*,
      p.product_key,
      p.name AS product_name
    FROM inventory_movements m
    JOIN run_products p ON p.id = m.product_id
    WHERE m.run_id = ? AND m.day_number = ?
    ORDER BY m.id
  `).all(runId, day);

  const cashMovements = db.prepare(`
    SELECT *
    FROM cash_movements
    WHERE run_id = ? AND day_number = ?
    ORDER BY id
  `).all(runId, day);

  res.json({
    run_id: runId,
    day_number: day,
    report,
    inventory,
    transactions,
    brain_events: brainEvents,
    replenishment_orders: replenishmentOrders,
    inventory_movements: inventoryMovements,
    cash_movements: cashMovements
  });
});

router.post('/runs/:id/submit', requireRun, (req, res) => {
  const run = req.simulationRun;

  if (run.status !== 'completed') {
    return res.status(409).json({
      error: 'Only completed runs can be submitted'
    });
  }

  const days = db.prepare(`
    SELECT COUNT(*) AS count
    FROM daily_reports
    WHERE run_id = ?
  `).get(run.id).count;

  if (days !== 60) {
    return res.status(409).json({
      error: 'A submitted run must contain all 60 daily reports'
    });
  }

  const submit = db.transaction(() => {
    db.prepare(`
      UPDATE simulation_runs
      SET is_submitted = 0
      WHERE is_submitted = 1
    `).run();

    db.prepare(`
      UPDATE simulation_runs
      SET is_submitted = 1
      WHERE id = ?
    `).run(run.id);
  });

  submit();

  res.json({
    message: 'Submitted Run selected successfully',
    run_id: run.id,
    is_submitted: true
  });
});

module.exports = router;
