const products = [
  // Fresh Produce
  ['FP001', 'Bananas 1kg', 'Fresh Produce', 280, 450, 180, 1, 6],
  ['FP002', 'Apples 1kg', 'Fresh Produce', 320, 550, 150, 1, 12],
  ['FP003', 'Oranges 1kg', 'Fresh Produce', 300, 500, 120, 1, 12],
  ['FP004', 'Tomatoes 500g', 'Fresh Produce', 220, 400, 120, 1, 7],
  ['FP005', 'Lettuce', 'Fresh Produce', 180, 350, 90, 1, 5],
  ['FP006', 'Carrots 1kg', 'Fresh Produce', 200, 380, 100, 1, 14],
  ['FP007', 'Avocado', 'Fresh Produce', 160, 300, 140, 1, 5],
  ['FP008', 'Strawberries 250g', 'Fresh Produce', 350, 600, 100, 1, 4],

  // Dairy & Chilled
  ['DC001', 'Full Cream Milk 2L', 'Dairy & Chilled', 280, 420, 160, 1, 10],
  ['DC002', 'Lite Milk 2L', 'Dairy & Chilled', 280, 420, 100, 1, 10],
  ['DC003', 'Greek Yoghurt 500g', 'Dairy & Chilled', 350, 600, 100, 1, 14],
  ['DC004', 'Cheddar Cheese 500g', 'Dairy & Chilled', 450, 750, 100, 1, 30],
  ['DC005', 'Butter 250g', 'Dairy & Chilled', 320, 550, 100, 1, 30],
  ['DC006', 'Eggs 12 Pack', 'Dairy & Chilled', 420, 700, 130, 1, 21],
  ['DC007', 'Fruit Yoghurt 4 Pack', 'Dairy & Chilled', 300, 520, 100, 1, 14],
  ['DC008', 'Hummus 200g', 'Dairy & Chilled', 240, 450, 80, 1, 12],

  // Bakery
  ['BK001', 'White Bread Loaf', 'Bakery', 200, 380, 120, 1, 5],
  ['BK002', 'Wholemeal Bread Loaf', 'Bakery', 220, 420, 100, 1, 5],
  ['BK003', 'Croissant', 'Bakery', 180, 350, 100, 1, 3],
  ['BK004', 'Chocolate Muffin', 'Bakery', 200, 400, 100, 1, 4],
  ['BK005', 'Bagels 4 Pack', 'Bakery', 300, 550, 80, 1, 7],
  ['BK006', 'Banana Bread Slice', 'Bakery', 180, 350, 100, 1, 4],

  // Meat & Ready Meals
  ['MR001', 'Chicken Breast 500g', 'Meat & Ready Meals', 650, 1050, 90, 1, 5],
  ['MR002', 'Beef Mince 500g', 'Meat & Ready Meals', 700, 1150, 80, 1, 5],
  ['MR003', 'Ham Sandwich', 'Meat & Ready Meals', 350, 650, 100, 1, 3],
  ['MR004', 'Chicken Wrap', 'Meat & Ready Meals', 400, 750, 100, 1, 3],
  ['MR005', 'Caesar Salad Bowl', 'Meat & Ready Meals', 450, 850, 80, 1, 3],
  ['MR006', 'Vegetarian Pasta Meal', 'Meat & Ready Meals', 500, 900, 80, 1, 5],

  // Pantry
  ['PN001', 'White Rice 1kg', 'Pantry', 250, 450, 150, 0, null],
  ['PN002', 'Pasta 500g', 'Pantry', 150, 300, 180, 0, null],
  ['PN003', 'Pasta Sauce 500g', 'Pantry', 220, 420, 140, 0, null],
  ['PN004', 'Canned Tuna 95g', 'Pantry', 130, 280, 200, 0, null],
  ['PN005', 'Baked Beans 420g', 'Pantry', 140, 300, 150, 0, null],
  ['PN006', 'Olive Oil 500ml', 'Pantry', 550, 950, 80, 0, null],
  ['PN007', 'Instant Noodles 5 Pack', 'Pantry', 250, 450, 150, 0, null],
  ['PN008', 'Breakfast Cereal 500g', 'Pantry', 350, 600, 120, 0, null],

  // Snacks
  ['SN001', 'Potato Chips 170g', 'Snacks', 200, 400, 180, 0, null],
  ['SN002', 'Chocolate Bar', 'Snacks', 120, 250, 250, 0, null],
  ['SN003', 'Biscuits 250g', 'Snacks', 180, 350, 180, 0, null],
  ['SN004', 'Protein Bar', 'Snacks', 200, 400, 180, 0, null],
  ['SN005', 'Mixed Nuts 200g', 'Snacks', 350, 650, 120, 0, null],
  ['SN006', 'Popcorn 100g', 'Snacks', 150, 300, 150, 0, null],

  // Beverages
  ['BV001', 'Still Water 600ml', 'Beverages', 80, 200, 300, 0, null],
  ['BV002', 'Sparkling Water 600ml', 'Beverages', 100, 250, 220, 0, null],
  ['BV003', 'Cola 600ml', 'Beverages', 150, 350, 250, 0, null],
  ['BV004', 'Orange Juice 1L', 'Beverages', 250, 450, 150, 1, 14],
  ['BV005', 'Iced Coffee 500ml', 'Beverages', 250, 500, 180, 1, 14],
  ['BV006', 'Energy Drink 250ml', 'Beverages', 180, 400, 200, 0, null],
  ['BV007', 'Green Tea 500ml', 'Beverages', 150, 350, 160, 0, null],
  ['BV008', 'Sports Drink 600ml', 'Beverages', 180, 400, 180, 0, null]
];

const catalogue = products.map((item) => ({
  product_key: item[0],
  name: item[1],
  category: item[2],
  purchase_cost_cents: item[3],
  selling_price_cents: item[4],
  initial_quantity: item[5],
  is_perishable: item[6],
  shelf_life_days: item[7]
}));

module.exports = catalogue;
