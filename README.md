
# Autonomous Supermarket

**CSE3CWA / CSE5006 — Assessment 4**

## 1. Project Overview

Autonomous Supermarket is a full-stack web application that simulates 60 consecutive days of supermarket operations.

The application models customer visits, shopping baskets, product sales, perishable inventory, replenishment decisions, cash movements, and autonomous store management.

The simulation produces a persistent operational history, daily reports, a 60-Day Commercial Report, and independently calculated Commercial Assurance checks.

## 2. Technology Stack

- Frontend: React and Vite
- Backend: Node.js and Express
- Database: SQLite using better-sqlite3
- Communication: REST API with JSON responses

## 3. Installation and Running

Requirements:
- Node.js
- npm

### Backend

Open a terminal and run:

    cd backend
    npm install
    npm start

The backend runs at:

http://localhost:3001

Health endpoint:

http://localhost:3001/api/health

### Frontend

Open a second terminal and run:

    cd frontend
    npm install
    npm run dev

Open the application at:

http://localhost:5173

Both servers must remain running while using the application.

## 4. Supermarket Simulation

The application simulates 60 consecutive days of supermarket operations.

The simulation includes:

- A catalogue of 50 products across seven categories
- Customer visits and shopping missions
- Customer basket generation and product purchases
- Weekday and weekend demand variation
- Product-level inventory tracking
- Perishable products and expiry dates
- Autonomous inventory replenishment
- Daily cash and commercial performance records
- Persistent SQLite transaction history

Each simulation run has its own run ID and stored configuration.

Completed runs remain available for review.

## 5. Financial Model

The supermarket starts with:

- Opening operating cash: AUD 15,000
- Opening inventory budget: up to AUD 40,000
- Simulation duration: 60 days

Opening inventory is separately funded and is not deducted from opening operating cash.

Sales increase operating cash.

Replenishment orders reduce operating cash when placed.

Product revenue, cost of goods sold, gross profit, expiry losses, inventory value, and closing cash are tracked throughout the simulation.

## 6. Daily Simulation Sequence

The simulation processes each day in the following sequence:

1. Receive replenishment orders scheduled for arrival.
2. Remove expired inventory before customer shopping.
3. Generate customer visits and shopping baskets.
4. Process sales using available inventory.
5. Record transactions, inventory movements, and cash movements.
6. Evaluate store conditions using the autonomous Store Brain.
7. Place eligible replenishment orders for the following day.
8. Save the daily report and closing inventory snapshots.

Replenishment orders arrive on the following simulation day.

No replenishment orders are placed after Day 59.

## 7. Autonomous Store Brain

The Store Brain evaluates store conditions at the end of each simulation day.

Its decision-making considers:

- Low inventory levels
- Sold-out products
- Expiry warnings and expiry-related losses
- Slow-moving products
- Replenishment requirements
- Available operating cash

Store Brain decisions and outcomes are stored as events in SQLite.

Replenishment decisions are subject to cash availability and inventory conditions.

The Store Brain follows an automated, rule-based decision process rather than requiring manual intervention during the simulation.

## 8. Application Features

### Dashboard

Displays an overview of the selected simulation run and its commercial performance.

### Model Setup

Documents the supermarket model, assumptions, product catalogue, and configuration.

### Simulation Runs

Allows users to create simulation runs, review completed runs, and designate one completed run as the Submitted Run.

### Daily Reports

Provides access to reports for Days 1–60, including customer activity, sales, inventory, replenishment, cash, and Store Brain events.

### 60-Day Commercial Report

Presents:

- Overall commercial performance
- Customer and shopping basket analysis
- Weekday and weekend comparisons
- Product and category performance
- Inventory and autonomous operations analysis
- Three structured commercial findings with evidence, diagnosis, business implications, and recommendations

### Commercial Assurance

Performs independent checks covering:

- Data completeness
- Revenue reconciliation
- Inventory reconciliation
- Cash reconciliation
- Integrity exceptions

The assurance interface displays PASS/FAIL results, reconciliation information, and individual verification checks.

## 9. Submitted Run and Data Persistence

The application supports multiple simulation runs.

One completed run can be designated as the Submitted Run.

The Submitted Run selection is stored in SQLite and persists after the backend server is restarted.

The submission database contains the completed simulation history required to reproduce and inspect the selected run's reports.

### Submitted Run Included in This Submission

- Submitted Run ID: 1
- Status: completed
- Duration: 60 days
- Daily reports: 60
- Transactions: 6,880

The Submitted Run database is provided in the submission materials.

## 10. Database and Traceability

The SQLite database records:

- Simulation runs and frozen configurations
- Product information
- Customer visits
- Transactions and transaction items
- Inventory batches and inventory movements
- Replenishment orders and order items
- Cash movements
- Store Brain events
- Daily reports
- Daily inventory snapshots

Run IDs and relational references connect operational records to their originating simulation.

The database supports review of the daily reports, commercial findings, and assurance calculations.

## 11. Validation and Testing

The project includes scripts for validating product data, demand generation, simulation behaviour, and commercial reporting.

From the backend directory, run:

    node validate-products.js
    node simulation/validate-demand.js
    node simulation/validate-engine.js
    node tests/validate-commercial.js

Commercial Assurance is available through:

    GET /api/runs/:id/assurance

The Submitted Run passed 131 Commercial Assurance checks with zero failed checks.

The SQLite submission backup also passed the SQLite integrity check.

## 12. Model Assumptions and Limitations

The supermarket operates in a simulated environment rather than using real-world retail transaction data.

Customer arrivals, shopping missions, baskets, and demand are generated using simulation rules and seeded randomness.

Product prices, purchase costs, shelf lives, and initial quantities are defined by the model catalogue.

Replenishment uses rule-based decisions and next-day delivery assumptions.

The simulation does not attempt to represent every real-world operational factor, such as staffing costs, rent, supplier disruptions, changing market prices, or complex customer substitution behaviour.

Commercial findings should therefore be interpreted within the assumptions of the simulated supermarket.

## 13. AI Collaboration and Development Review

ChatGPT was used as a development support tool during the project.

AI assistance included:

- Explaining assessment requirements and implementation steps
- Suggesting application architecture and database structures
- Assisting with JavaScript, React, Express, and SQLite implementation
- Supporting debugging and performance optimisation
- Helping structure documentation and testing procedures

Generated suggestions were reviewed through local execution, testing, and iterative revisions.

Examples of revisions and verification included:

- Validating the opening inventory budget and financial model
- Testing the 60-day simulation engine
- Checking the commercial reporting outputs
- Implementing independent assurance checks
- Investigating and resolving a slow SQL reconciliation query using a SQLite index
- Verifying that the Submitted Run persists after restarting the backend
- Creating and checking a separate SQLite submission backup

The final project was tested using the implemented application, backend validation scripts, and SQLite records.

## 14. Submission Contents

The source-code submission includes:

- React frontend source code
- Express backend source code
- SQLite schema and simulation logic
- Commercial reporting and assurance implementations
- Package manifests and lockfiles
- This README
- A SQLite database containing the completed Submitted Run

Dependencies can be installed using npm.

The demonstration video is submitted separately according to the assessment submission requirements.

