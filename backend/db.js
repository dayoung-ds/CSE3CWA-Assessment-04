const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDirectory = path.join(__dirname, 'data');
fs.mkdirSync(dataDirectory, { recursive: true });

const databasePath = path.join(
  dataDirectory,
  'autonomous_supermarket.sqlite'
);

const db = new Database(databasePath);

db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS simulation_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT,
      status TEXT NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'completed', 'failed')),
      is_submitted INTEGER NOT NULL DEFAULT 0
        CHECK (is_submitted IN (0, 1)),
      simulation_days INTEGER NOT NULL DEFAULT 60
        CHECK (simulation_days = 60),
      opening_cash_cents INTEGER NOT NULL DEFAULT 1500000
        CHECK (opening_cash_cents = 1500000),
      opening_inventory_budget_cents INTEGER NOT NULL DEFAULT 4000000
        CHECK (opening_inventory_budget_cents = 4000000),
      config_json TEXT NOT NULL DEFAULT '{}'
        CHECK (json_valid(config_json))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS
      idx_one_submitted_run
      ON simulation_runs(is_submitted)
      WHERE is_submitted = 1;

    CREATE TABLE IF NOT EXISTS run_products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      product_key TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      purchase_cost_cents INTEGER NOT NULL
        CHECK (purchase_cost_cents >= 0),
      selling_price_cents INTEGER NOT NULL
        CHECK (selling_price_cents >= 0),
      initial_quantity INTEGER NOT NULL
        CHECK (initial_quantity >= 0),
      is_perishable INTEGER NOT NULL DEFAULT 0
        CHECK (is_perishable IN (0, 1)),
      shelf_life_days INTEGER
        CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      UNIQUE (run_id, product_key),
      CHECK (
        (is_perishable = 1 AND shelf_life_days IS NOT NULL)
        OR
        (is_perishable = 0 AND shelf_life_days IS NULL)
      )
    );

    CREATE TABLE IF NOT EXISTS customer_visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL
        CHECK (day_number BETWEEN 1 AND 60),
      visit_time TEXT NOT NULL,
      shopping_mission TEXT NOT NULL,
      customer_type TEXT,
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL
        CHECK (day_number BETWEEN 1 AND 60),
      customer_visit_id INTEGER NOT NULL UNIQUE,
      transaction_time TEXT NOT NULL,
      total_cents INTEGER NOT NULL
        CHECK (total_cents >= 0),
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      FOREIGN KEY (customer_visit_id) REFERENCES customer_visits(id)
    );

    CREATE TABLE IF NOT EXISTS transaction_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price_cents INTEGER NOT NULL
        CHECK (unit_price_cents >= 0),
      unit_cost_cents INTEGER NOT NULL
        CHECK (unit_cost_cents >= 0),
      line_total_cents INTEGER NOT NULL
        CHECK (line_total_cents >= 0),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id),
      FOREIGN KEY (product_id) REFERENCES run_products(id)
    );

    CREATE TABLE IF NOT EXISTS replenishment_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      ordered_day INTEGER NOT NULL
        CHECK (ordered_day BETWEEN 1 AND 59),
      arrival_day INTEGER NOT NULL,
      total_cost_cents INTEGER NOT NULL
        CHECK (total_cost_cents >= 0),
      reason TEXT,
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      CHECK (arrival_day = ordered_day + 1)
    );

    CREATE TABLE IF NOT EXISTS replenishment_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_cost_cents INTEGER NOT NULL
        CHECK (unit_cost_cents >= 0),
      FOREIGN KEY (order_id) REFERENCES replenishment_orders(id),
      FOREIGN KEY (product_id) REFERENCES run_products(id)
    );

    CREATE TABLE IF NOT EXISTS inventory_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      received_day INTEGER NOT NULL
        CHECK (received_day BETWEEN 1 AND 60),
      expiry_day INTEGER,
      initial_quantity INTEGER NOT NULL
        CHECK (initial_quantity > 0),
      remaining_quantity INTEGER NOT NULL
        CHECK (remaining_quantity >= 0),
      source TEXT NOT NULL
        CHECK (source IN ('opening', 'replenishment')),
      replenishment_order_item_id INTEGER,
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      FOREIGN KEY (product_id) REFERENCES run_products(id),
      FOREIGN KEY (replenishment_order_item_id)
        REFERENCES replenishment_order_items(id),
      CHECK (remaining_quantity <= initial_quantity),
      CHECK (expiry_day IS NULL OR expiry_day >= received_day)
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL
        CHECK (day_number BETWEEN 1 AND 60),
      product_id INTEGER NOT NULL,
      batch_id INTEGER,
      movement_type TEXT NOT NULL
        CHECK (
          movement_type IN (
            'opening',
            'sale',
            'replenishment',
            'expiry',
            'write_off'
          )
        ),
      quantity_change INTEGER NOT NULL
        CHECK (quantity_change != 0),
      value_cents INTEGER NOT NULL
        CHECK (value_cents >= 0),
      transaction_id INTEGER,
      order_id INTEGER,
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      FOREIGN KEY (product_id) REFERENCES run_products(id),
      FOREIGN KEY (batch_id) REFERENCES inventory_batches(id),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id),
      FOREIGN KEY (order_id) REFERENCES replenishment_orders(id)
    );

    CREATE TABLE IF NOT EXISTS cash_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL
        CHECK (day_number BETWEEN 1 AND 60),
      movement_type TEXT NOT NULL
        CHECK (movement_type IN ('sale', 'replenishment')),
      amount_cents INTEGER NOT NULL
        CHECK (amount_cents != 0),
      balance_after_cents INTEGER NOT NULL
        CHECK (balance_after_cents >= 0),
      transaction_id INTEGER,
      order_id INTEGER,
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id),
      FOREIGN KEY (order_id) REFERENCES replenishment_orders(id)
    );

    CREATE TABLE IF NOT EXISTS store_brain_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL
        CHECK (day_number BETWEEN 1 AND 60),
      product_id INTEGER,
      event_type TEXT NOT NULL
        CHECK (
          event_type IN (
            'low_stock',
            'sold_out',
            'expiry_warning',
            'expiry_action',
            'slow_moving',
            'replenishment',
            'cash_constraint'
          )
        ),
      severity TEXT NOT NULL DEFAULT 'info'
        CHECK (severity IN ('info', 'warning', 'critical')),
      condition_text TEXT NOT NULL,
      action_text TEXT NOT NULL,
      outcome_text TEXT,
      details_json TEXT NOT NULL DEFAULT '{}'
        CHECK (json_valid(details_json)),
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      FOREIGN KEY (product_id) REFERENCES run_products(id)
    );

    CREATE TABLE IF NOT EXISTS daily_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL
        CHECK (day_number BETWEEN 1 AND 60),
      customer_count INTEGER NOT NULL DEFAULT 0,
      transaction_count INTEGER NOT NULL DEFAULT 0,
      units_sold INTEGER NOT NULL DEFAULT 0,
      revenue_cents INTEGER NOT NULL DEFAULT 0,
      cogs_cents INTEGER NOT NULL DEFAULT 0,
      expired_units INTEGER NOT NULL DEFAULT 0,
      write_off_cents INTEGER NOT NULL DEFAULT 0,
      replenishment_spending_cents INTEGER NOT NULL DEFAULT 0,
      closing_cash_cents INTEGER NOT NULL DEFAULT 0,
      closing_inventory_value_cents INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      UNIQUE (run_id, day_number)
    );

    CREATE TABLE IF NOT EXISTS daily_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      day_number INTEGER NOT NULL
        CHECK (day_number BETWEEN 1 AND 60),
      product_id INTEGER NOT NULL,
      closing_quantity INTEGER NOT NULL
        CHECK (closing_quantity >= 0),
      closing_value_cents INTEGER NOT NULL
        CHECK (closing_value_cents >= 0),
      FOREIGN KEY (run_id) REFERENCES simulation_runs(id),
      FOREIGN KEY (product_id) REFERENCES run_products(id),
      UNIQUE (run_id, day_number, product_id)
    );

    CREATE INDEX IF NOT EXISTS
      idx_transactions_run_day
      ON transactions(run_id, day_number);

    CREATE INDEX IF NOT EXISTS
      idx_customer_visits_run_day
      ON customer_visits(run_id, day_number);

    CREATE INDEX IF NOT EXISTS
      idx_inventory_movements_run_day
      ON inventory_movements(run_id, day_number);

    CREATE INDEX IF NOT EXISTS
      idx_inventory_batches_product
      ON inventory_batches(run_id, product_id);

    CREATE INDEX IF NOT EXISTS
      idx_cash_movements_run_day
      ON cash_movements(run_id, day_number);

    CREATE INDEX IF NOT EXISTS
      idx_brain_events_run_day
      ON store_brain_events(run_id, day_number);
  `);
}

initializeDatabase();

module.exports = {
  db,
  databasePath
};


// Performance indexes for simulation and assurance.

// CREATE INDEX IF NOT EXISTS is safe for existing databases.
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_inventory_batches_product_stock
    ON inventory_batches(product_id, remaining_quantity);

  CREATE INDEX IF NOT EXISTS idx_transaction_items_product
    ON transaction_items(product_id, transaction_id);

  CREATE INDEX IF NOT EXISTS idx_transactions_run_day
    ON transactions(run_id, day_number);

  CREATE INDEX IF NOT EXISTS idx_inventory_movements_run_day
    ON inventory_movements(run_id, day_number);

  CREATE INDEX IF NOT EXISTS idx_daily_inventory_run_day
    ON daily_inventory(run_id, day_number);

  CREATE INDEX IF NOT EXISTS idx_cash_movements_run_day
    ON cash_movements(run_id, day_number);

  CREATE INDEX IF NOT EXISTS idx_customer_visits_run_day
    ON customer_visits(run_id, day_number);
`);


// Additional index for transaction-level assurance reconciliation.
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_transaction_items_transaction_id
    ON transaction_items(transaction_id);
`);
