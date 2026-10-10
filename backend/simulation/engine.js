const { db } = require('../db');
const catalogue = require('../data/products');
const { generateDailyDemand } = require('./demand');

const DAYS = 60;
const OPENING_CASH = 1500000;
const INVENTORY_BUDGET = 4000000;

const RULES = Object.freeze({
  lowStockDays: 3,
  targetStockDays: 7,
  minimumDailyDemand: 2,
  slowMovingDays: 7,
  slowMovingSalesThreshold: 2,
  maximumOrderQuantity: 120,
  expiryWarningDays: 2
});

function getStock(productId) {
  return db.prepare(`
    SELECT COALESCE(SUM(remaining_quantity), 0) AS quantity
    FROM inventory_batches
    WHERE product_id = ?
  `).get(productId).quantity;
}

function getInventoryValue(runId) {
  return db.prepare(`
    SELECT COALESCE(
      SUM(b.remaining_quantity * p.purchase_cost_cents), 0
    ) AS value
    FROM inventory_batches b
    JOIN run_products p ON p.id = b.product_id
    WHERE b.run_id = ?
  `).get(runId).value;
}

function getRecentSales(runId, productId, day) {
  return db.prepare(`
    SELECT COALESCE(SUM(ti.quantity), 0) AS quantity
    FROM transaction_items ti
    JOIN transactions t ON t.id = ti.transaction_id
    WHERE t.run_id = ?
      AND ti.product_id = ?
      AND t.day_number BETWEEN ? AND ?
  `).get(runId, productId, Math.max(1, day - 6), day).quantity;
}

function recordBrain(runId, day, productId, type, severity,
                     condition, action, outcome, details = {}) {
  db.prepare(`
    INSERT INTO store_brain_events (
      run_id, day_number, product_id, event_type, severity,
      condition_text, action_text, outcome_text, details_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    runId, day, productId, type, severity,
    condition, action, outcome, JSON.stringify(details)
  );
}

function recordCash(runId, day, type, amount, balance,
                    transactionId = null, orderId = null) {
  if (balance < 0) {
    throw new Error('Operating cash cannot become negative');
  }

  db.prepare(`
    INSERT INTO cash_movements (
      run_id, day_number, movement_type, amount_cents,
      balance_after_cents, transaction_id, order_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(runId, day, type, amount, balance, transactionId, orderId);
}

function recordInventory(runId, day, productId, batchId,
                         type, quantity, value,
                         transactionId = null, orderId = null) {
  db.prepare(`
    INSERT INTO inventory_movements (
      run_id, day_number, product_id, batch_id, movement_type,
      quantity_change, value_cents, transaction_id, order_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    runId, day, productId, batchId, type,
    quantity, value, transactionId, orderId
  );
}

function receiveOrders(runId, day, productMap) {
  const orders = db.prepare(`
    SELECT oi.id AS order_item_id, oi.order_id, oi.product_id,
           oi.quantity
    FROM replenishment_order_items oi
    JOIN replenishment_orders o ON o.id = oi.order_id
    WHERE o.run_id = ? AND o.arrival_day = ?
    ORDER BY oi.id
  `).all(runId, day);

  for (const item of orders) {
    const product = productMap.get(item.product_id);
    const expiry = product.is_perishable
      ? day + product.shelf_life_days
      : null;

    const batchId = db.prepare(`
      INSERT INTO inventory_batches (
        run_id, product_id, received_day, expiry_day,
        initial_quantity, remaining_quantity,
        source, replenishment_order_item_id
      ) VALUES (?, ?, ?, ?, ?, ?, 'replenishment', ?)
    `).run(
      runId, item.product_id, day, expiry,
      item.quantity, item.quantity, item.order_item_id
    ).lastInsertRowid;

    recordInventory(
      runId, day, item.product_id, batchId,
      'replenishment', item.quantity,
      item.quantity * product.purchase_cost_cents,
      null, item.order_id
    );
  }
}

function expireStock(runId, day, productMap) {
  const batches = db.prepare(`
    SELECT id, product_id, remaining_quantity
    FROM inventory_batches
    WHERE run_id = ?
      AND expiry_day IS NOT NULL
      AND expiry_day <= ?
      AND remaining_quantity > 0
    ORDER BY expiry_day, id
  `).all(runId, day);

  let expiredUnits = 0;
  let writeOff = 0;

  for (const batch of batches) {
    const product = productMap.get(batch.product_id);
    const value = batch.remaining_quantity *
      product.purchase_cost_cents;

    db.prepare(`
      UPDATE inventory_batches
      SET remaining_quantity = 0
      WHERE id = ?
    `).run(batch.id);

    recordInventory(
      runId, day, batch.product_id, batch.id,
      'expiry', -batch.remaining_quantity, value
    );

    recordBrain(
      runId, day, batch.product_id,
      'expiry_action', 'warning',
      `${batch.remaining_quantity} units reached expiry`,
      'Remove expired units from sale',
      `${batch.remaining_quantity} units written off`,
      { batch_id: batch.id, write_off_cents: value }
    );

    expiredUnits += batch.remaining_quantity;
    writeOff += value;
  }

  return { expiredUnits, writeOff };
}

function sellProduct(runId, day, product, quantity, transactionId) {
  const batches = db.prepare(`
    SELECT id, remaining_quantity, expiry_day
    FROM inventory_batches
    WHERE run_id = ?
      AND product_id = ?
      AND remaining_quantity > 0
      AND (expiry_day IS NULL OR expiry_day > ?)
    ORDER BY
      CASE WHEN expiry_day IS NULL THEN 1 ELSE 0 END,
      expiry_day, received_day, id
  `).all(runId, product.id, day);

  const available = batches.reduce(
    (sum, batch) => sum + batch.remaining_quantity, 0
  );

  if (available < quantity) {
    return false;
  }

  let remaining = quantity;

  for (const batch of batches) {
    if (remaining === 0) break;

    const used = Math.min(batch.remaining_quantity, remaining);

    db.prepare(`
      UPDATE inventory_batches
      SET remaining_quantity = remaining_quantity - ?
      WHERE id = ?
    `).run(used, batch.id);

    recordInventory(
      runId, day, product.id, batch.id,
      'sale', -used, used * product.purchase_cost_cents,
      transactionId
    );

    remaining -= used;
  }

  return true;
}

function operateStoreBrain(runId, day, products, cash) {
  const orderLines = [];

  for (const product of products) {
    const stock = getStock(product.id);
    const recentSales = getRecentSales(runId, product.id, day);
    const observedDays = Math.min(day, RULES.slowMovingDays);

    const estimatedDailyDemand = Math.max(
      RULES.minimumDailyDemand,
      Math.ceil(recentSales / observedDays)
    );

    const lowThreshold = estimatedDailyDemand * RULES.lowStockDays;
    const targetStock = estimatedDailyDemand * RULES.targetStockDays;

    if (stock === 0) {
      recordBrain(
        runId, day, product.id, 'sold_out', 'critical',
        'No sellable units remain',
        day < DAYS ? 'Evaluate replenishment' : 'Report closing stockout',
        'Product unavailable until replenished'
      );
    } else if (stock <= lowThreshold) {
      recordBrain(
        runId, day, product.id, 'low_stock', 'warning',
        `Closing stock ${stock}; threshold ${lowThreshold}`,
        day < DAYS ? 'Evaluate replenishment' : 'Report closing low stock',
        'Stock availability risk identified',
        { stock, threshold: lowThreshold }
      );
    }

    if (product.is_perishable) {
      const expiring = db.prepare(`
        SELECT COALESCE(SUM(remaining_quantity), 0) AS quantity
        FROM inventory_batches
        WHERE run_id = ? AND product_id = ?
          AND remaining_quantity > 0
          AND expiry_day > ?
          AND expiry_day <= ?
      `).get(
        runId, product.id, day,
        day + RULES.expiryWarningDays
      ).quantity;

      if (expiring > 0) {
        recordBrain(
          runId, day, product.id, 'expiry_warning', 'warning',
          `${expiring} units approaching expiry`,
          'Prioritise earliest-expiring stock for sales',
          'FEFO inventory allocation remains active',
          { expiring_units: expiring }
        );
      }
    }

    const isSlowMoving =
      day >= RULES.slowMovingDays &&
      recentSales <= RULES.slowMovingSalesThreshold &&
      stock > targetStock;

    if (isSlowMoving) {
      recordBrain(
        runId, day, product.id, 'slow_moving', 'warning',
        `${recentSales} units sold in the last 7 days`,
        'Avoid additional replenishment',
        `${stock} units retained; ordering suppressed`,
        { recent_sales: recentSales, closing_stock: stock }
      );
    }

    if (day === DAYS || isSlowMoving || stock > lowThreshold) {
      continue;
    }

    let desiredQuantity = Math.min(
      RULES.maximumOrderQuantity,
      Math.max(0, targetStock - stock)
    );

    if (product.is_perishable) {
      const safeTarget = estimatedDailyDemand *
        Math.max(1, product.shelf_life_days - 1);

      desiredQuantity = Math.min(
        desiredQuantity,
        Math.max(0, safeTarget - stock)
      );
    }

    if (desiredQuantity > 0) {
      orderLines.push({ product, quantity: desiredQuantity, stock });
    }
  }

  if (day === DAYS || orderLines.length === 0) {
    return { cash, spending: 0 };
  }

  // Prioritise unavailable products, then low-stock products.
  orderLines.sort((a, b) =>
    a.stock - b.stock ||
    a.product.id - b.product.id
  );

  const approved = [];
  let availableCash = cash;

  for (const line of orderLines) {
    const unitCost = line.product.purchase_cost_cents;
    const affordable = unitCost === 0
      ? line.quantity
      : Math.floor(availableCash / unitCost);

    const approvedQuantity = Math.min(line.quantity, affordable);

    if (approvedQuantity < line.quantity) {
      recordBrain(
        runId, day, line.product.id, 'cash_constraint', 'warning',
        `Requested ${line.quantity} units; available cash A$${(availableCash / 100).toFixed(2)}`,
        approvedQuantity > 0
          ? 'Reduce order to affordable quantity'
          : 'Defer order due to insufficient cash',
        `${approvedQuantity} units approved`,
        { requested: line.quantity, approved: approvedQuantity }
      );
    }

    if (approvedQuantity === 0) continue;

    const cost = approvedQuantity * unitCost;
    availableCash -= cost;

    approved.push({
      product: line.product,
      quantity: approvedQuantity,
      cost
    });
  }

  if (approved.length === 0) {
    return { cash, spending: 0 };
  }

  const spending = approved.reduce(
    (sum, line) => sum + line.cost, 0
  );

  const orderId = db.prepare(`
    INSERT INTO replenishment_orders (
      run_id, ordered_day, arrival_day, total_cost_cents, reason
    ) VALUES (?, ?, ?, ?, ?)
  `).run(
    runId, day, day + 1, spending,
    'Autonomous low-stock replenishment'
  ).lastInsertRowid;

  for (const line of approved) {
    db.prepare(`
      INSERT INTO replenishment_order_items (
        order_id, product_id, quantity, unit_cost_cents
      ) VALUES (?, ?, ?, ?)
    `).run(
      orderId, line.product.id, line.quantity,
      line.product.purchase_cost_cents
    );

    recordBrain(
      runId, day, line.product.id, 'replenishment', 'info',
      'Inventory at or below reorder threshold',
      `Order ${line.quantity} units for Day ${day + 1}`,
      `A$${(line.cost / 100).toFixed(2)} committed`,
      { order_id: orderId, quantity: line.quantity }
    );
  }

  const closingCash = cash - spending;

  recordCash(
    runId, day, 'replenishment',
    -spending, closingCash, null, orderId
  );

  return { cash: closingCash, spending };
}

function runSimulation(seed = 2026) {
  if (!Number.isSafeInteger(seed) || seed < 0 ||
      seed > 1000000000) {
    throw new Error('Seed must be an integer between 0 and 1000000000');
  }

  const openingCost = catalogue.reduce(
    (sum, p) => sum + p.purchase_cost_cents * p.initial_quantity,
    0
  );

  if (openingCost > INVENTORY_BUDGET) {
    throw new Error('Opening inventory exceeds A$40,000');
  }

  const execute = db.transaction(() => {
    const config = {
      seed,
      start_day: 'Monday',
      demand_model: 'Customer types, shopping missions and weighted categories',
      catalogue: catalogue.map(p => ({ ...p })),
      brain_rules: RULES,
      expiry_policy: 'Expire at start of expiry day; FEFO sales',
      replenishment_lead_days: 1,
      model_version: '1.0'
    };

    const runId = db.prepare(`
      INSERT INTO simulation_runs (
        status, opening_cash_cents,
        opening_inventory_budget_cents, config_json
      ) VALUES ('running', ?, ?, ?)
    `).run(
      OPENING_CASH, INVENTORY_BUDGET, JSON.stringify(config)
    ).lastInsertRowid;

    const insertProduct = db.prepare(`
      INSERT INTO run_products (
        run_id, product_key, name, category,
        purchase_cost_cents, selling_price_cents,
        initial_quantity, is_perishable, shelf_life_days
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const products = [];
    const productByKey = new Map();
    const productById = new Map();

    for (const p of catalogue) {
      const id = insertProduct.run(
        runId, p.product_key, p.name, p.category,
        p.purchase_cost_cents, p.selling_price_cents,
        p.initial_quantity, p.is_perishable, p.shelf_life_days
      ).lastInsertRowid;

      const product = { ...p, id };
      products.push(product);
      productByKey.set(p.product_key, product);
      productById.set(id, product);

      if (p.initial_quantity > 0) {
        const expiry = p.is_perishable
          ? 1 + p.shelf_life_days
          : null;

        const batchId = db.prepare(`
          INSERT INTO inventory_batches (
            run_id, product_id, received_day, expiry_day,
            initial_quantity, remaining_quantity, source
          ) VALUES (?, ?, 1, ?, ?, ?, 'opening')
        `).run(
          runId, id, expiry, p.initial_quantity, p.initial_quantity
        ).lastInsertRowid;

        recordInventory(
          runId, 1, id, batchId, 'opening',
          p.initial_quantity,
          p.initial_quantity * p.purchase_cost_cents
        );
      }
    }

    const insertVisit = db.prepare(`
      INSERT INTO customer_visits (
        run_id, day_number, visit_time,
        shopping_mission, customer_type
      ) VALUES (?, ?, ?, ?, ?)
    `);

    const insertTransaction = db.prepare(`
      INSERT INTO transactions (
        run_id, day_number, customer_visit_id,
        transaction_time, total_cents
      ) VALUES (?, ?, ?, ?, ?)
    `);

    const insertItem = db.prepare(`
      INSERT INTO transaction_items (
        transaction_id, product_id, quantity,
        unit_price_cents, unit_cost_cents, line_total_cents
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);

    let cash = OPENING_CASH;

    for (let day = 1; day <= DAYS; day++) {
      if (day > 1) {
        receiveOrders(runId, day, productById);
      }

      const expiry = expireStock(runId, day, productById);
      const demand = generateDailyDemand(day, seed, catalogue);

      let revenue = 0;
      let cogs = 0;
      let unitsSold = 0;
      let transactionCount = 0;

      for (const visit of demand.visits) {
        const visitId = insertVisit.run(
          runId, day, visit.visit_time,
          visit.shopping_mission, visit.customer_type
        ).lastInsertRowid;

        // Only fully available lines are sold; unavailable lines are lost sales.
        const basket = [];

        for (const wanted of visit.desired_items) {
          const product = productByKey.get(wanted.product_key);

          if (!product) {
            throw new Error('Unknown product in customer demand');
          }

          if (getStock(product.id) >= wanted.quantity) {
            basket.push({
              product,
              quantity: wanted.quantity,
              total: product.selling_price_cents * wanted.quantity
            });
          }
        }

        if (basket.length === 0) continue;

        const total = basket.reduce(
          (sum, line) => sum + line.total, 0
        );

        const transactionId = insertTransaction.run(
          runId, day, visitId, visit.visit_time, total
        ).lastInsertRowid;

        for (const line of basket) {
          const success = sellProduct(
            runId, day, line.product, line.quantity, transactionId
          );

          if (!success) {
            throw new Error('Inventory allocation failed');
          }

          insertItem.run(
            transactionId, line.product.id, line.quantity,
            line.product.selling_price_cents,
            line.product.purchase_cost_cents, line.total
          );

          unitsSold += line.quantity;
          cogs += line.quantity * line.product.purchase_cost_cents;
        }

        revenue += total;
        cash += total;
        transactionCount++;

        recordCash(
          runId, day, 'sale', total, cash, transactionId
        );
      }

      const brain = operateStoreBrain(runId, day, products, cash);
      cash = brain.cash;

      const closingInventoryValue = getInventoryValue(runId);

      db.prepare(`
        INSERT INTO daily_reports (
          run_id, day_number, customer_count,
          transaction_count, units_sold, revenue_cents,
          cogs_cents, expired_units, write_off_cents,
          replenishment_spending_cents, closing_cash_cents,
          closing_inventory_value_cents
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        runId, day, demand.visitor_count, transactionCount,
        unitsSold, revenue, cogs, expiry.expiredUnits,
        expiry.writeOff, brain.spending, cash, closingInventoryValue
      );

      const insertDailyInventory = db.prepare(`
        INSERT INTO daily_inventory (
          run_id, day_number, product_id,
          closing_quantity, closing_value_cents
        ) VALUES (?, ?, ?, ?, ?)
      `);

      for (const product of products) {
        const quantity = getStock(product.id);

        insertDailyInventory.run(
          runId, day, product.id, quantity,
          quantity * product.purchase_cost_cents
        );
      }
    }

    db.prepare(`
      UPDATE simulation_runs
      SET status = 'completed', completed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(runId);

    return {
      run_id: runId,
      status: 'completed',
      days: DAYS,
      seed,
      opening_inventory_cost_cents: openingCost,
      closing_cash_cents: cash
    };
  });

  return execute();
}

module.exports = { runSimulation, RULES };
