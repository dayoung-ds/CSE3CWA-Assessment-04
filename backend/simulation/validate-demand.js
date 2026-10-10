const assert = require('node:assert/strict');
const products = require('../data/products');
const { generateDailyDemand } = require('./demand');

const productKeys = new Set(products.map((p) => p.product_key));

let totalVisitors = 0;
let weekdayVisitors = 0;
let weekendVisitors = 0;
let weekdayDays = 0;
let weekendDays = 0;

for (let day = 1; day <= 60; day++) {
  const result = generateDailyDemand(day, 2026);
  const repeated = generateDailyDemand(day, 2026);

  assert.deepEqual(result, repeated);
  assert.equal(result.visits.length, result.visitor_count);

  for (const visit of result.visits) {
    assert.ok(visit.desired_items.length > 0);

    for (const item of visit.desired_items) {
      assert.ok(productKeys.has(item.product_key));
      assert.ok(Number.isInteger(item.quantity));
      assert.ok(item.quantity > 0);
    }
  }

  totalVisitors += result.visitor_count;

  if (result.is_weekend) {
    weekendVisitors += result.visitor_count;
    weekendDays++;
  } else {
    weekdayVisitors += result.visitor_count;
    weekdayDays++;
  }
}

assert.throws(() => generateDailyDemand(0), /Day number/);
assert.throws(() => generateDailyDemand(61), /Day number/);

const weekdayAverage = weekdayVisitors / weekdayDays;
const weekendAverage = weekendVisitors / weekendDays;

assert.ok(weekdayAverage > weekendAverage);

console.log('Demand simulation validation');
console.log('----------------------------');
console.log('Simulation days: 60');
console.log('Total visitors:', totalVisitors);
console.log('Average weekday visitors:', weekdayAverage.toFixed(1));
console.log('Average weekend visitors:', weekendAverage.toFixed(1));
console.log('Deterministic results: PASS');
console.log('Basket validation: PASS');
console.log('Day range validation: PASS');
console.log('Step 4 demand validation: PASS');
