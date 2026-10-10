const express = require('express');
const { db } = require('../db');

const router = express.Router();

function addCheck(checks, name, expected, actual, description) {
  checks.push({
    name,
    status: expected === actual ? 'PASS' : 'FAIL',
    expected,
    actual,
    difference: actual - expected,
    description
  });
}

function addException(exceptions, type, message, details = {}) {
  exceptions.push({ type, message, ...details });
}

router.get('/runs/:id/assurance', (req, res) => {
  const runId = Number(req.params.id);

  if (!Number.isSafeInteger(runId) || runId < 1) {
    return res.status(400).json({ error: 'Invalid run ID' });
  }

  const run = db.prepare(`
    SELECT *
    FROM simulation_runs
    WHERE id = ?
  `).get(runId);

  if (!run) {
    return res.status(404).json({ error: 'Run not found' });
  }

  const checks = [];
  const exceptions = [];

  // A. COMPLETENESS
  const daily = db.prepare(`
    SELECT *
    FROM daily_reports
    WHERE run_id = ?
    ORDER BY day_number
  `).all(runId);

  const products = db.prepare(`
    SELECT id, product_key, initial_quantity
    FROM run_products
    WHERE run_id = ?
  `).all(runId);

  const snapshots = db.prepare(`
    SELECT day_number, product_id, closing_quantity,
           closing_value_cents
    FROM daily_inventory
    WHERE run_id = ?
    ORDER BY day_number, product_id
  `).all(runId);

  const recordedDays = new Set(daily.map(d => d.day_number));

  addCheck(
    checks,
    '60 daily reports',
    60,
    daily.length,
    'Exactly one daily report must exist for each of 60 days.'
  );

  addCheck(
    checks,
    'Distinct reporting days',
    60,
    recordedDays.size,
    'Reporting must cover all days without duplication.'
  );

  for (let day = 1; day <= 60; day++) {
    if (!recordedDays.has(day)) {
      addException(
        exceptions,
        'missing_day',
        `Daily report missing for Day ${day}`,
        { day_number: day }
      );
    }
  }

  const expectedSnapshots = products.length * 60;

  addCheck(
    checks,
    'Daily inventory snapshots',
    expectedSnapshots,
    snapshots.length,
    'Every product must have a closing snapshot on every day.'
  );

  const snapshotKeys = new Set(
    snapshots.map(s => `${s.day_number}:${s.product_id}`)
  );

  addCheck(
    checks,
    'Distinct product-day snapshots',
    expectedSnapshots,
    snapshotKeys.size,
    'Product-day snapshot keys must be unique and complete.'
  );

  for (let day = 1; day <= 60; day++) {
    for (const product of products) {
      if (!snapshotKeys.has(`${day}:${product.id}`)) {
        addException(
          exceptions,
          'missing_inventory_snapshot',
          `Missing Day ${day} snapshot for ${product.product_key}`,
          { day_number: day, product_id: product.id }
        );
      }
    }
  }

  // B. REVENUE RECONCILIATION
  const transactions = db.prepare(`
    SELECT id, day_number, total_cents
    FROM transactions
    WHERE run_id = ?
    ORDER BY day_number, id
  `).all(runId);

  const itemTotals = db.prepare(`
    SELECT
      t.id AS transaction_id,
      t.day_number,
      COALESCE(SUM(ti.line_total_cents), 0) AS item_total_cents,
      COALESCE(SUM(ti.quantity), 0) AS units
    FROM transactions t
    LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
    WHERE t.run_id = ?
    GROUP BY t.id
  `).all(runId);

  const itemByTransaction = new Map(
    itemTotals.map(t => [t.transaction_id, t])
  );

  for (const transaction of transactions) {
    const items = itemByTransaction.get(transaction.id);

    if (transaction.total_cents !== items.item_total_cents) {
      addException(
        exceptions,
        'transaction_total_mismatch',
        `Transaction #${transaction.id} does not match its items`,
        {
          transaction_id: transaction.id,
          expected_cents: items.item_total_cents,
          actual_cents: transaction.total_cents
        }
      );
    }
  }

  const totalTransactionRevenue = transactions.reduce(
    (sum, t) => sum + t.total_cents, 0
  );

  const totalItemRevenue = itemTotals.reduce(
    (sum, t) => sum + t.item_total_cents, 0
  );

  const totalDailyRevenue = daily.reduce(
    (sum, d) => sum + d.revenue_cents, 0
  );

  addCheck(
    checks,
    'Transaction-to-item revenue',
    totalItemRevenue,
    totalTransactionRevenue,
    'Sum of transaction items must equal recorded transaction totals.'
  );

  addCheck(
    checks,
    'Transaction-to-daily revenue',
    totalTransactionRevenue,
    totalDailyRevenue,
    'Daily report revenue must equal recorded transaction revenue.'
  );

  // Aggregate transactions once instead of repeatedly scanning
  // the complete transaction list for every simulation day.
  const transactionTotalsByDay = new Map();

  for (const transaction of transactions) {
    const previous = transactionTotalsByDay.get(
      transaction.day_number
    ) || { count: 0, revenue_cents: 0 };

    previous.count += 1;
    previous.revenue_cents += transaction.total_cents;

    transactionTotalsByDay.set(
      transaction.day_number,
      previous
    );
  }

  for (const day of daily) {
    const daySummary = transactionTotalsByDay.get(
      day.day_number
    ) || { count: 0, revenue_cents: 0 };

    const dayRevenue = daySummary.revenue_cents;

    addCheck(
      checks,
      `Day ${day.day_number} revenue`,
      dayRevenue,
      day.revenue_cents,
      'Daily revenue reconciles with transactions.'
    );

    addCheck(
      checks,
      `Day ${day.day_number} transaction count`,
      daySummary.count,
      day.transaction_count,
      'Daily transaction count reconciles with transaction records.'
    );
  }

  // C. INVENTORY RECONCILIATION
  const batches = db.prepare(`
    SELECT id, product_id, initial_quantity, remaining_quantity,
           expiry_day, received_day
    FROM inventory_batches
    WHERE run_id = ?
  `).all(runId);

  const movements = db.prepare(`
    SELECT day_number, product_id, batch_id,
           movement_type, quantity_change
    FROM inventory_movements
    WHERE run_id = ?
    ORDER BY day_number, id
  `).all(runId);

  const inventoryByProduct = new Map(
    products.map(p => [p.id, 0])
  );

  const snapshotsByDay = new Map();

  for (const snapshot of snapshots) {
    if (!snapshotsByDay.has(snapshot.day_number)) {
      snapshotsByDay.set(snapshot.day_number, []);
    }
    snapshotsByDay.get(snapshot.day_number).push(snapshot);
  }

  const movementsByDay = new Map();

  for (const movement of movements) {
    if (!movementsByDay.has(movement.day_number)) {
      movementsByDay.set(movement.day_number, []);
    }
    movementsByDay.get(movement.day_number).push(movement);
  }

  for (let day = 1; day <= 60; day++) {
    for (const movement of movementsByDay.get(day) || []) {
      inventoryByProduct.set(
        movement.product_id,
        (inventoryByProduct.get(movement.product_id) || 0) +
          movement.quantity_change
      );
    }

    for (const snapshot of snapshotsByDay.get(day) || []) {
      const expected = inventoryByProduct.get(snapshot.product_id) || 0;

      if (expected !== snapshot.closing_quantity) {
        addException(
          exceptions,
          'inventory_snapshot_mismatch',
          `Day ${day}, product ${snapshot.product_id}: inventory mismatch`,
          {
            day_number: day,
            product_id: snapshot.product_id,
            expected,
            actual: snapshot.closing_quantity
          }
        );
      }
    }
  }

  const finalSnapshots = snapshots.filter(
    snapshot => snapshot.day_number === 60
  );

  const finalSnapshotQuantity = finalSnapshots.reduce(
    (sum, s) => sum + s.closing_quantity, 0
  );

  const finalMovementQuantity = [...inventoryByProduct.values()].reduce(
    (sum, quantity) => sum + quantity, 0
  );

  const finalBatchQuantity = batches.reduce(
    (sum, batch) => sum + batch.remaining_quantity, 0
  );

  addCheck(
    checks,
    'Final inventory movement reconciliation',
    finalMovementQuantity,
    finalSnapshotQuantity,
    'Cumulative inventory movements must equal Day 60 snapshots.'
  );

  addCheck(
    checks,
    'Final batch inventory reconciliation',
    finalBatchQuantity,
    finalSnapshotQuantity,
    'Remaining inventory batches must equal Day 60 inventory.'
  );

  // D. CASH RECONCILIATION
  const cashMovements = db.prepare(`
    SELECT id, day_number, movement_type, amount_cents,
           balance_after_cents
    FROM cash_movements
    WHERE run_id = ?
    ORDER BY id
  `).all(runId);

  const orders = db.prepare(`
    SELECT id, ordered_day, total_cost_cents
    FROM replenishment_orders
    WHERE run_id = ?
  `).all(runId);

  const totalOrders = orders.reduce(
    (sum, order) => sum + order.total_cost_cents, 0
  );

  const expectedClosingCash =
    run.opening_cash_cents +
    totalTransactionRevenue -
    totalOrders;

  const recordedClosingCash =
    daily.find(d => d.day_number === 60)?.closing_cash_cents ?? null;

  if (recordedClosingCash === null) {
    addException(
      exceptions,
      'missing_closing_cash',
      'Day 60 closing operating cash is missing'
    );
  }

  addCheck(
    checks,
    'Opening cash + revenue - replenishment',
    expectedClosingCash,
    recordedClosingCash,
    'Operating cash must reconcile with all sales and orders.'
  );

  const ledgerTotal = cashMovements.reduce(
    (sum, movement) => sum + movement.amount_cents, 0
  );

  addCheck(
    checks,
    'Cash ledger net movement',
    totalTransactionRevenue - totalOrders,
    ledgerTotal,
    'Cash movements must reconcile with revenue and order spending.'
  );

  let runningCash = run.opening_cash_cents;

  for (const movement of cashMovements) {
    runningCash += movement.amount_cents;

    if (runningCash !== movement.balance_after_cents) {
      addException(
        exceptions,
        'cash_ledger_mismatch',
        `Cash movement #${movement.id} has an incorrect running balance`,
        {
          cash_movement_id: movement.id,
          expected_cents: runningCash,
          actual_cents: movement.balance_after_cents
        }
      );
    }
  }

  addCheck(
    checks,
    'Final cash ledger balance',
    expectedClosingCash,
    runningCash,
    'Cash ledger must finish at the independently calculated balance.'
  );

  // E. INTEGRITY EXCEPTIONS
  const foreignKeyErrors = db.pragma('foreign_key_check');

  for (const issue of foreignKeyErrors) {
    addException(
      exceptions,
      'foreign_key_violation',
      `Foreign key violation in ${issue.table}`,
      issue
    );
  }

  for (const batch of batches) {
    if (batch.remaining_quantity < 0) {
      addException(
        exceptions,
        'negative_batch_stock',
        `Batch #${batch.id} has negative remaining stock`
      );
    }
  }

  for (const snapshot of snapshots) {
    if (snapshot.closing_quantity < 0) {
      addException(
        exceptions,
        'negative_inventory',
        `Negative stock on Day ${snapshot.day_number}`,
        {
          day_number: snapshot.day_number,
          product_id: snapshot.product_id
        }
      );
    }
  }

  for (const movement of cashMovements) {
    if (movement.balance_after_cents < 0) {
      addException(
        exceptions,
        'negative_cash',
        `Negative cash after movement #${movement.id}`
      );
    }
  }

  const batchById = new Map(
    batches.map(batch => [batch.id, batch])
  );

  for (const movement of movements) {
    if (movement.movement_type !== 'sale') continue;

    const batch = batchById.get(movement.batch_id);

    if (
      batch &&
      batch.expiry_day !== null &&
      batch.expiry_day <= movement.day_number
    ) {
      addException(
        exceptions,
        'expired_product_sale',
        `Expired stock sold on Day ${movement.day_number}`,
        {
          day_number: movement.day_number,
          batch_id: movement.batch_id,
          expiry_day: batch.expiry_day
        }
      );
    }
  }

  const reconciliationFailures = checks.filter(
    check => check.status === 'FAIL'
  );

  const categories = [
    {
      name: 'Completeness',
      status: checks.slice(0, 4).every(c => c.status === 'PASS') &&
        !exceptions.some(e =>
          ['missing_day', 'missing_inventory_snapshot'].includes(e.type)
        ) ? 'PASS' : 'FAIL'
    },
    {
      name: 'Revenue Reconciliation',
      status: checks.filter(c =>
        c.name.includes('revenue') ||
        c.name.includes('transaction count')
      ).every(c => c.status === 'PASS') &&
        !exceptions.some(e => e.type === 'transaction_total_mismatch')
        ? 'PASS' : 'FAIL'
    },
    {
      name: 'Inventory Reconciliation',
      status: checks.filter(c =>
        c.name.includes('inventory')
      ).every(c => c.status === 'PASS') &&
        !exceptions.some(e =>
          e.type === 'inventory_snapshot_mismatch'
        ) ? 'PASS' : 'FAIL'
    },
    {
      name: 'Cash Reconciliation',
      status: checks.filter(c =>
        c.name.includes('cash') ||
        c.name.includes('Cash')
      ).every(c => c.status === 'PASS') &&
        !exceptions.some(e =>
          ['cash_ledger_mismatch', 'missing_closing_cash'].includes(e.type)
        ) ? 'PASS' : 'FAIL'
    },
    {
      name: 'Integrity Exceptions',
      status: exceptions.length === 0 ? 'PASS' : 'FAIL'
    }
  ];

  res.json({
    run_id: runId,
    run_status: run.status,
    is_submitted: run.is_submitted === 1,
    overall_status:
      categories.every(c => c.status === 'PASS') &&
      reconciliationFailures.length === 0
        ? 'PASS'
        : 'FAIL',
    categories,
    checks,
    exceptions,
    summary: {
      checks_performed: checks.length,
      checks_passed: checks.filter(c => c.status === 'PASS').length,
      checks_failed: reconciliationFailures.length,
      integrity_exceptions: exceptions.length,
      days_checked: daily.length,
      products_checked: products.length,
      transactions_checked: transactions.length,
      inventory_batches_checked: batches.length,
      cash_movements_checked: cashMovements.length
    },
    reconciliation: {
      revenue_cents: {
        transaction_items: totalItemRevenue,
        transactions: totalTransactionRevenue,
        daily_reports: totalDailyRevenue
      },
      inventory_units: {
        movements: finalMovementQuantity,
        batches: finalBatchQuantity,
        day_60_snapshots: finalSnapshotQuantity
      },
      operating_cash_cents: {
        opening_cash: run.opening_cash_cents,
        revenue: totalTransactionRevenue,
        replenishment: totalOrders,
        expected_closing_cash: expectedClosingCash,
        recorded_closing_cash: recordedClosingCash
      }
    }
  });
});

module.exports = router;
