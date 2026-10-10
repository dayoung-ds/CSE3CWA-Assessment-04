const products = require('./data/products');

const MAX_BUDGET_CENTS = 4000000;

const productKeys = new Set();
const categorySummary = new Map();

let totalCostCents = 0;

for (const product of products) {
  if (productKeys.has(product.product_key)) {
    throw new Error(`Duplicate product key: ${product.product_key}`);
  }

  productKeys.add(product.product_key);

  if (
    !Number.isInteger(product.purchase_cost_cents) ||
    !Number.isInteger(product.selling_price_cents) ||
    !Number.isInteger(product.initial_quantity) ||
    product.purchase_cost_cents < 0 ||
    product.selling_price_cents < product.purchase_cost_cents ||
    product.initial_quantity < 0
  ) {
    throw new Error(`Invalid price or quantity: ${product.product_key}`);
  }

  if (
    product.is_perishable === 1 &&
    (!Number.isInteger(product.shelf_life_days) ||
      product.shelf_life_days <= 0)
  ) {
    throw new Error(`Invalid shelf life: ${product.product_key}`);
  }

  if (
    product.is_perishable === 0 &&
    product.shelf_life_days !== null
  ) {
    throw new Error(`Unexpected shelf life: ${product.product_key}`);
  }

  const cost = product.purchase_cost_cents * product.initial_quantity;

  totalCostCents += cost;

  const current = categorySummary.get(product.category) || {
    count: 0,
    costCents: 0
  };

  current.count += 1;
  current.costCents += cost;

  categorySummary.set(product.category, current);
}

function money(cents) {
  return `A$${(cents / 100).toFixed(2)}`;
}

console.log('\nAUTONOMOUS SUPERMARKET - PRODUCT VALIDATION');
console.log('-------------------------------------------');

for (const [category, summary] of categorySummary) {
  console.log(
    `${category}: ${summary.count} products, ${money(summary.costCents)}`
  );
}

console.log('-------------------------------------------');
console.log('Total products:', products.length);
console.log('Opening inventory cost:', money(totalCostCents));
console.log('Inventory budget:', money(MAX_BUDGET_CENTS));
console.log('Remaining budget:', money(MAX_BUDGET_CENTS - totalCostCents));

if (products.length !== 50) {
  throw new Error('Expected exactly 50 products');
}

if (totalCostCents > MAX_BUDGET_CENTS) {
  throw new Error('Opening inventory exceeds A$40,000 budget');
}

console.log('Product validation: PASS');
