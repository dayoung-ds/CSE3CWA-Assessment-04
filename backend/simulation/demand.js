const products = require('../data/products');

const CUSTOMER_TYPES = [
  { name: 'Commuter', weight: 30 },
  { name: 'Student', weight: 25 },
  { name: 'Local Resident', weight: 25 },
  { name: 'Office Worker', weight: 20 }
];

const MISSIONS = {
  Commuter: [
    { name: 'Quick Snack', weight: 45 },
    { name: 'Ready Meal', weight: 35 },
    { name: 'Small Grocery Shop', weight: 20 }
  ],
  Student: [
    { name: 'Quick Snack', weight: 40 },
    { name: 'Ready Meal', weight: 35 },
    { name: 'Small Grocery Shop', weight: 25 }
  ],
  'Local Resident': [
    { name: 'Small Grocery Shop', weight: 50 },
    { name: 'Weekly Grocery Shop', weight: 35 },
    { name: 'Quick Snack', weight: 15 }
  ],
  'Office Worker': [
    { name: 'Ready Meal', weight: 55 },
    { name: 'Quick Snack', weight: 35 },
    { name: 'Small Grocery Shop', weight: 10 }
  ]
};

const CATEGORY_WEIGHTS = {
  'Quick Snack': {
    Snacks: 5,
    Beverages: 5,
    Bakery: 2,
    'Meat & Ready Meals': 1
  },
  'Ready Meal': {
    'Meat & Ready Meals': 6,
    Beverages: 4,
    Bakery: 3,
    Snacks: 2
  },
  'Small Grocery Shop': {
    'Fresh Produce': 4,
    'Dairy & Chilled': 4,
    Pantry: 4,
    Bakery: 3,
    Beverages: 2,
    Snacks: 2,
    'Meat & Ready Meals': 2
  },
  'Weekly Grocery Shop': {
    'Fresh Produce': 5,
    'Dairy & Chilled': 5,
    Pantry: 5,
    Bakery: 3,
    'Meat & Ready Meals': 3,
    Beverages: 2,
    Snacks: 1
  }
};

const BASKET_SIZES = {
  'Quick Snack': [1, 3],
  'Ready Meal': [1, 4],
  'Small Grocery Shop': [2, 6],
  'Weekly Grocery Shop': [5, 12]
};

function createRandom(seed) {
  if (!Number.isSafeInteger(seed)) {
    throw new Error('Seed must be a safe integer');
  }

  let state = seed >>> 0;

  return function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function randomInteger(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function weightedChoice(random, options) {
  const total = options.reduce((sum, option) => sum + option.weight, 0);
  let target = random() * total;

  for (const option of options) {
    target -= option.weight;

    if (target < 0) {
      return option.name;
    }
  }

  return options[options.length - 1].name;
}

function getDayOfWeek(dayNumber) {
  // Simulation assumption: Day 1 is Monday.
  return (dayNumber - 1) % 7;
}

function generateBasket(random, mission, catalogue) {
  const [minSize, maxSize] = BASKET_SIZES[mission];
  const targetSize = randomInteger(random, minSize, maxSize);

  const categoryWeights = CATEGORY_WEIGHTS[mission];

  const available = catalogue.map((product) => ({
    product,
    weight: categoryWeights[product.category] || 0
  })).filter((item) => item.weight > 0);

  const basket = [];

  while (basket.length < targetSize && available.length > 0) {
    const selectedKey = weightedChoice(
      random,
      available.map((item) => ({
        name: item.product.product_key,
        weight: item.weight
      }))
    );

    const index = available.findIndex(
      (item) => item.product.product_key === selectedKey
    );

    const selected = available.splice(index, 1)[0].product;

    basket.push({
      product_key: selected.product_key,
      quantity: random() < 0.12 ? 2 : 1
    });
  }

  return basket;
}

function generateDailyDemand(dayNumber, seed = 2026, catalogue = products) {
  if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 60) {
    throw new Error('Day number must be between 1 and 60');
  }

  if (!Array.isArray(catalogue) || catalogue.length === 0) {
    throw new Error('Product catalogue must not be empty');
  }

  const random = createRandom(seed + dayNumber * 10007);
  const dayOfWeek = getDayOfWeek(dayNumber);
  const isWeekend = dayOfWeek >= 5;

  const baseVisitors = isWeekend ? 85 : 125;
  const variation = randomInteger(random, -20, 20);
  const visitorCount = baseVisitors + variation;

  const visits = [];

  for (let i = 0; i < visitorCount; i++) {
    const customerType = weightedChoice(random, CUSTOMER_TYPES);
    const mission = weightedChoice(random, MISSIONS[customerType]);

    const hour = randomInteger(random, 8, 21);
    const minute = randomInteger(random, 0, 59);

    const visitTime =
      String(hour).padStart(2, '0') +
      ':' +
      String(minute).padStart(2, '0');

    const desiredItems = generateBasket(random, mission, catalogue);

    visits.push({
      customer_number: i + 1,
      customer_type: customerType,
      shopping_mission: mission,
      visit_time: visitTime,
      desired_items: desiredItems
    });
  }

  visits.sort((a, b) =>
    a.visit_time.localeCompare(b.visit_time) ||
    a.customer_number - b.customer_number
  );

  return {
    day_number: dayNumber,
    day_of_week: dayOfWeek,
    is_weekend: isWeekend,
    visitor_count: visitorCount,
    visits
  };
}

module.exports = {
  createRandom,
  generateDailyDemand
};
