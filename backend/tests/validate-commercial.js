const assert = require('node:assert/strict');
const { db } = require('../db');

const API = 'http://localhost:3001/api';
const runId = 1;

function sum(rows, field) {
  return rows.reduce((total, row) => total + row[field], 0);
}

async function main() {
  const response = await fetch(
    `${API}/runs/${runId}/commercial-report`
  );

  assert.equal(response.status, 200, 'Commercial API must return HTTP 200');

  const report = await response.json();
  const b = report.business_performance;
  const categories = report.product_analysis.categories;
  const products = report.product_analysis.products;
  const days = report.daily_performance;

  // 1. Complete reporting period
  assert.equal(days.length, 60);
  assert.deepEqual(
    days.map(day => day.day_number),
    Array.from({ length: 60 }, (_, index) => index + 1)
  );
  console.log('60-day report completeness: PASS');

  // 2. Revenue and cost reconciliations
  assert.equal(sum(days, 'revenue_cents'), b.revenue_cents);
  assert.equal(sum(days, 'cogs_cents'), b.cogs_cents);
  assert.equal(sum(categories, 'revenue_cents'), b.revenue_cents);
  assert.equal(sum(categories, 'cogs_cents'), b.cogs_cents);
  assert.equal(sum(products, 'revenue_cents'), b.revenue_cents);
  assert.equal(sum(products, 'cogs_cents'), b.cogs_cents);
  assert.equal(
    b.gross_profit_cents,
    b.revenue_cents - b.cogs_cents
  );
  console.log('Revenue / COGS / gross profit reconciliation: PASS');

  // 3. Customers, transactions and basket metrics
  assert.equal(sum(days, 'customer_count'), b.customers);
  assert.equal(sum(days, 'transaction_count'), b.transactions);
  assert.equal(sum(days, 'units_sold'), b.units_sold);

  assert.equal(
    sum(report.customer_analysis.customer_types, 'visits'),
    b.customers
  );
  assert.equal(
    sum(report.customer_analysis.customer_types, 'transactions'),
    b.transactions
  );
  assert.equal(
    sum(report.customer_analysis.shopping_missions, 'visits'),
    b.customers
  );
  assert.equal(
    sum(report.customer_analysis.weekday_weekend, 'days'),
    60
  );
  console.log('Customer / transaction / basket reconciliation: PASS');

  // 4. Closing state
  const day60 = days[59];

  assert.equal(b.closing_cash_cents, day60.closing_cash_cents);
  assert.equal(
    b.closing_inventory_value_cents,
    day60.closing_inventory_value_cents
  );
  console.log('Day 60 closing state reconciliation: PASS');

  // 5. Inventory and replenishment
  assert.equal(sum(days, 'expired_units'), b.expired_units);
  assert.equal(sum(days, 'write_off_cents'), b.expiry_loss_cents);
  assert.equal(
    sum(days, 'replenishment_spending_cents'),
    b.replenishment_cents
  );
  assert.equal(
    report.inventory_operations.replenishment.ordered_cost_cents,
    b.replenishment_cents
  );
  console.log('Inventory loss / replenishment reconciliation: PASS');

  // 6. Product coverage and commercial findings
  const productCount = db.prepare(`
    SELECT COUNT(*) AS count
    FROM run_products
    WHERE run_id = ?
  `).get(runId).count;

  assert.equal(products.length, productCount);
  assert.equal(categories.length, 7);
  assert.equal(report.commercial_findings.length, 3);

  const requiredFields = [
    'observation',
    'evidence',
    'diagnosis',
    'business_implication',
    'recommendation'
  ];

  for (const finding of report.commercial_findings) {
    for (const field of requiredFields) {
      assert.ok(
        typeof finding[field] === 'string' &&
        finding[field].trim().length > 0,
        `Finding ${finding.id} is missing ${field}`
      );
    }
  }

  assert.ok(
    report.commercial_findings.some(
      finding => finding.type === 'Operational trade-off'
    ),
    'At least one finding must discuss a trade-off'
  );

  console.log('Product coverage / three commercial findings: PASS');

  // 7. Data persistence and integrity
  const foreignKeyErrors = db.pragma('foreign_key_check');
  assert.equal(foreignKeyErrors.length, 0);
  console.log('SQLite foreign key integrity: PASS');

  console.log('\nSTEP 8 COMMERCIAL REPORT VALIDATION: PASS');
  console.log('Run ID:', runId);
  console.log('Revenue: A$' + (b.revenue_cents / 100).toFixed(2));
  console.log('Gross profit: A$' + (b.gross_profit_cents / 100).toFixed(2));
  console.log('Commercial findings:', report.commercial_findings.length);
}

main().catch(error => {
  console.error('\nSTEP 8 COMMERCIAL REPORT VALIDATION: FAIL');
  console.error(error);
  process.exitCode = 1;
});
