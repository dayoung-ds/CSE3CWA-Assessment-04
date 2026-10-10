const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { db } = require('../db');
const { runSimulation } = require('./engine');

const start = performance.now();
const result = runSimulation(2026);
const elapsed = (performance.now() - start) / 1000;
const runId = result.run_id;

function value(sql) {
  return db.prepare(sql).get(runId).value;
}

const days = value(`
  SELECT COUNT(*) AS value FROM daily_reports WHERE run_id = ?
`);

const customers = value(`
  SELECT COUNT(*) AS value FROM customer_visits WHERE run_id = ?
`);

const transactions = value(`
  SELECT COUNT(*) AS value FROM transactions WHERE run_id = ?
`);

const revenue = value(`
  SELECT COALESCE(SUM(total_cents), 0) AS value
  FROM transactions WHERE run_id = ?
`);

const reportedRevenue = value(`
  SELECT COALESCE(SUM(revenue_cents), 0) AS value
  FROM daily_reports WHERE run_id = ?
`);

const spending = value(`
  SELECT COALESCE(SUM(total_cost_cents), 0) AS value
  FROM replenishment_orders WHERE run_id = ?
`);

const closingCash = value(`
  SELECT closing_cash_cents AS value
  FROM daily_reports
  WHERE run_id = ? AND day_number = 60
`);

const negativeStock = value(`
  SELECT COUNT(*) AS value
  FROM inventory_batches
  WHERE run_id = ? AND remaining_quantity < 0
`);

const negativeCash = value(`
  SELECT COUNT(*) AS value
  FROM cash_movements
  WHERE run_id = ? AND balance_after_cents < 0
`);

const expiredSales = value(`
  SELECT COUNT(*) AS value
  FROM inventory_movements m
  JOIN inventory_batches b ON b.id = m.batch_id
  WHERE m.run_id = ?
    AND m.movement_type = 'sale'
    AND b.expiry_day IS NOT NULL
    AND b.expiry_day <= m.day_number
`);

const inventoryExceptions = db.prepare(`
  SELECT p.product_key
  FROM run_products p
  LEFT JOIN (
    SELECT product_id, SUM(quantity_change) AS movement_total
    FROM inventory_movements
    WHERE run_id = ?
    GROUP BY product_id
  ) m ON m.product_id = p.id
  LEFT JOIN (
    SELECT product_id, SUM(remaining_quantity) AS actual_stock
    FROM inventory_batches
    WHERE run_id = ?
    GROUP BY product_id
  ) b ON b.product_id = p.id
  WHERE p.run_id = ?
    AND COALESCE(m.movement_total, 0) != COALESCE(b.actual_stock, 0)
`).all(runId, runId, runId);

const dailyRevenueExceptions = db.prepare(`
  SELECT d.day_number
  FROM daily_reports d
  LEFT JOIN (
    SELECT day_number, SUM(total_cents) AS actual_revenue
    FROM transactions
    WHERE run_id = ?
    GROUP BY day_number
  ) t ON t.day_number = d.day_number
  WHERE d.run_id = ?
    AND d.revenue_cents != COALESCE(t.actual_revenue, 0)
`).all(runId, runId);

const foreignKeyErrors = db.pragma('foreign_key_check');

assert.equal(days, 60);
assert.ok(customers > 0);
assert.ok(transactions > 0);
assert.equal(revenue, reportedRevenue);
assert.equal(closingCash, 1500000 + revenue - spending);
assert.equal(negativeStock, 0);
assert.equal(negativeCash, 0);
assert.equal(expiredSales, 0);
assert.equal(inventoryExceptions.length, 0);
assert.equal(dailyRevenueExceptions.length, 0);
assert.equal(foreignKeyErrors.length, 0);

console.log('\n60-DAY SIMULATION RESULTS');
console.log('-------------------------');
console.log('Run ID:', runId);
console.log('Status:', result.status);
console.log('Days:', days);
console.log('Customers:', customers);
console.log('Transactions:', transactions);
console.log('Revenue: A$' + (revenue / 100).toFixed(2));
console.log('Replenishment: A$' + (spending / 100).toFixed(2));
console.log('Closing cash: A$' + (closingCash / 100).toFixed(2));
console.log('Execution time:', elapsed.toFixed(2) + ' seconds');
console.log('-------------------------');
console.log('Inventory reconciliation: PASS');
console.log('Revenue reconciliation: PASS');
console.log('Operating cash reconciliation: PASS');
console.log('Expired-product sales: PASS');
console.log('SQLite foreign keys: PASS');
console.log('Step 5 simulation validation: PASS');

db.close();
