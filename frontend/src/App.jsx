import { useEffect, useState } from 'react';
import './App.css';
import CommercialReport from './CommercialReport';
import CommercialAssurance from './CommercialAssurance';

const TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'model', label: 'Model Setup' },
  { id: 'runs', label: 'Simulation Runs' },
  { id: 'daily', label: 'Daily Reports' },
  { id: 'commercial', label: 'Commercial Report' },
  { id: 'assurance', label: 'Commercial Assurance' }
];

const money = (cents) =>
  cents === null || cents === undefined
    ? '—'
    : new Intl.NumberFormat('en-AU', {
        style: 'currency',
        currency: 'AUD'
      }).format(cents / 100);

const number = (value) =>
  new Intl.NumberFormat('en-AU').format(value ?? 0);

async function api(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || data.error || `HTTP ${response.status}`);
  }

  return data;
}

function StatCard({ label, value, note }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}

function Panel({ title, subtitle, children, action }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function EmptyState({ children }) {
  return <div className="empty-state">{children}</div>;
}

function StatusPill({ status }) {
  const normalized = String(status || '').toLowerCase();

  return (
    <span className={`status-pill status-${normalized}`}>
      {status || 'Unknown'}
    </span>
  );
}

function PerformanceChart({ days }) {
  const maxRevenue = Math.max(
    1,
    ...days.map((day) => day.revenue_cents)
  );

  return (
    <div className="chart-wrap">
      <div className="chart-bars" aria-label="Daily revenue across 60 days">
        {days.map((day) => (
          <div
            key={day.day_number}
            className="chart-bar-column"
            title={`Day ${day.day_number}: ${money(day.revenue_cents)}`}
          >
            <div
              className="chart-bar"
              style={{
                height: `${Math.max(
                  2,
                  (day.revenue_cents / maxRevenue) * 100
                )}%`
              }}
            />
          </div>
        ))}
      </div>
      <div className="chart-axis">
        <span>Day 1</span>
        <span>Day 15</span>
        <span>Day 30</span>
        <span>Day 45</span>
        <span>Day 60</span>
      </div>
    </div>
  );
}

function Dashboard({ details, days, submittedRun, onNavigate }) {
  if (!details) {
    return (
      <EmptyState>
        Select a completed simulation run to view its performance.
      </EmptyState>
    );
  }

  const { run, summary } = details;
  const averageBasket = summary.total_transactions
    ? summary.total_units_sold / summary.total_transactions
    : 0;

  const averageTransaction = summary.total_transactions
    ? summary.total_revenue_cents / summary.total_transactions
    : 0;

  return (
    <div className="page-stack">
      <div className="section-intro">
        <div>
          <div className="eyebrow">OPERATING OVERVIEW</div>
          <h1>Supermarket Dashboard</h1>
          <p>
            A 60-day view of simulated store performance and operational
            outcomes.
          </p>
        </div>
        <div className="run-tag">
          Run #{run.id}
          {run.is_submitted === 1 && (
            <span className="submitted-mark">Submitted Run</span>
          )}
        </div>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Sales Revenue"
          value={money(summary.total_revenue_cents)}
          note="60-day recorded sales"
        />
        <StatCard
          label="Gross Profit"
          value={money(summary.gross_profit_cents)}
          note="Revenue minus cost of goods sold"
        />
        <StatCard
          label="Closing Operating Cash"
          value={money(summary.closing_cash_cents)}
          note="After replenishment spending"
        />
        <StatCard
          label="Closing Inventory Value"
          value={money(summary.closing_inventory_value_cents)}
          note="Remaining stock at purchase cost"
        />
        <StatCard
          label="Customer Visits"
          value={number(summary.total_customers)}
          note="Across all simulated days"
        />
        <StatCard
          label="Completed Transactions"
          value={number(summary.total_transactions)}
          note={`${summary.days_recorded}/60 daily reports retained`}
        />
        <StatCard
          label="Units Sold"
          value={number(summary.total_units_sold)}
          note={`${averageBasket.toFixed(2)} units per transaction`}
        />
        <StatCard
          label="Expiry / Write-Off"
          value={money(summary.total_write_off_cents)}
          note={`${number(summary.total_expired_units)} expired units`}
        />
      </div>

      <Panel
        title="Daily Sales Performance"
        subtitle="Revenue recorded for each of the 60 simulated days."
        action={
          <button
            className="text-button"
            onClick={() => onNavigate('daily')}
          >
            Explore daily reports →
          </button>
        }
      >
        {days.length > 0
          ? <PerformanceChart days={days} />
          : <EmptyState>No daily revenue data available.</EmptyState>}
      </Panel>

      <div className="two-column">
        <Panel title="Commercial Snapshot">
          <div className="detail-list">
            <div>
              <span>Average transaction value</span>
              <strong>{money(averageTransaction)}</strong>
            </div>
            <div>
              <span>Replenishment spending</span>
              <strong>
                {money(summary.total_replenishment_spending_cents)}
              </strong>
            </div>
            <div>
              <span>Average customers per day</span>
              <strong>
                {(summary.total_customers / 60).toFixed(1)}
              </strong>
            </div>
            <div>
              <span>Product catalogue</span>
              <strong>{summary.product_count} products</strong>
            </div>
          </div>
        </Panel>

        <Panel title="Run & Submission Status">
          <div className="detail-list">
            <div>
              <span>Current run</span>
              <strong>#{run.id}</strong>
            </div>
            <div>
              <span>Run status</span>
              <StatusPill status={run.status} />
            </div>
            <div>
              <span>Submitted Run</span>
              <strong>
                {submittedRun
                  ? `Run #${submittedRun.id}`
                  : 'Not selected'}
              </strong>
            </div>
            <div>
              <span>Stored history</span>
              <strong>{summary.days_recorded}/60 days</strong>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ModelSetup({ model }) {
  if (!model) {
    return <EmptyState>Model configuration is unavailable.</EmptyState>;
  }

  const budgetUsed =
    (model.opening_inventory_cost_cents /
      model.opening_inventory_budget_cents) * 100;

  return (
    <div className="page-stack">
      <div className="section-intro">
        <div>
          <div className="eyebrow">SIMULATION DESIGN</div>
          <h1>Model Setup</h1>
          <p>
            Opening conditions, product catalogue and operating assumptions.
          </p>
        </div>
      </div>

      <div className="stats-grid">
        <StatCard
          label="Opening Inventory Budget"
          value={money(model.opening_inventory_budget_cents)}
          note="Maximum permitted opening purchase cost"
        />
        <StatCard
          label="Opening Inventory Cost"
          value={money(model.opening_inventory_cost_cents)}
          note={`${budgetUsed.toFixed(1)}% of budget allocated`}
        />
        <StatCard
          label="Opening Operating Cash"
          value={money(model.opening_operating_cash_cents)}
          note="Separate from opening inventory funding"
        />
        <StatCard
          label="Simulation Period"
          value={`${model.simulation_days} days`}
          note={`${model.product_count} products`}
        />
      </div>

      <Panel title="Model Declaration" subtitle={model.location}>
        <div className="assumption-grid">
          {Object.entries(model.assumptions).map(([key, value]) => (
            <div className="assumption-card" key={key}>
              <h3>{key.replace(/_/g, ' ')}</h3>
              <p>{value}</p>
            </div>
          ))}
        </div>
        <p className="help-text">
          These are current model defaults. Each completed run retains
          its own frozen configuration in SQLite.
        </p>
      </Panel>

      <Panel
        title="Product Catalogue"
        subtitle="Opening quantities, unit costs, prices and shelf life."
      >
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Product ID</th>
                <th>Product</th>
                <th>Category</th>
                <th className="right">Cost</th>
                <th className="right">Price</th>
                <th className="right">Opening Qty</th>
                <th>Shelf Life</th>
              </tr>
            </thead>
            <tbody>
              {model.products.map((product) => (
                <tr key={product.product_key}>
                  <td className="mono">{product.product_key}</td>
                  <td className="strong-cell">{product.name}</td>
                  <td>{product.category}</td>
                  <td className="right">
                    {money(product.purchase_cost_cents)}
                  </td>
                  <td className="right">
                    {money(product.selling_price_cents)}
                  </td>
                  <td className="right">
                    {number(product.initial_quantity)}
                  </td>
                  <td>
                    {product.is_perishable
                      ? `${product.shelf_life_days} days`
                      : 'Non-perishable'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function SimulationRuns({
  runs,
  selectedRunId,
  submittedRun,
  onSelect,
  onCreate,
  onSubmit,
  busy
}) {
  const [seed, setSeed] = useState('2026');

  function handleCreate(event) {
    event.preventDefault();

    if (!/^\d+$/.test(seed)) {
      window.alert('Enter a valid non-negative integer seed.');
      return;
    }

    const parsed = Number(seed);

    if (!Number.isSafeInteger(parsed) ||
        parsed < 0 ||
        parsed > 1000000000) {
      window.alert('Seed must be between 0 and 1000000000.');
      return;
    }

    onCreate(parsed);
  }

  return (
    <div className="page-stack">
      <div className="section-intro">
        <div>
          <div className="eyebrow">SIMULATION MANAGEMENT</div>
          <h1>Simulation Runs</h1>
          <p>
            Create independent 60-day histories and select the run
            used for client reporting.
          </p>
        </div>
      </div>

      <Panel
        title="Start a New 60-Day Simulation"
        subtitle="Each run creates new records. Existing history is not overwritten."
      >
        <form className="run-form" onSubmit={handleCreate}>
          <div className="form-field">
            <label htmlFor="seed">Random seed</label>
            <input
              id="seed"
              type="number"
              min="0"
              max="1000000000"
              step="1"
              value={seed}
              onChange={(event) => setSeed(event.target.value)}
              disabled={busy}
              required
            />
          </div>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? 'Running simulation…' : 'Run 60-Day Simulation'}
          </button>
        </form>
        <p className="help-text">
          The same seed and model version produce reproducible simulated
          demand. New runs are stored separately in SQLite.
        </p>
      </Panel>

      <Panel
        title="Stored Simulation Runs"
        subtitle={`${runs.length} run(s) retained in SQLite.`}
      >
        {runs.length === 0 ? (
          <EmptyState>No simulation runs have been created yet.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Run ID</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Days</th>
                  <th>Submission</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td className="strong-cell mono">#{run.id}</td>
                    <td><StatusPill status={run.status} /></td>
                    <td>{run.created_at || '—'}</td>
                    <td>{run.simulation_days}</td>
                    <td>
                      {run.is_submitted === 1
                        ? <span className="submitted-mark">Submitted</span>
                        : '—'}
                    </td>
                    <td>
                      <div className="action-row">
                        <button
                          className={
                            selectedRunId === run.id
                              ? 'small-button selected-button'
                              : 'small-button'
                          }
                          onClick={() => onSelect(run.id)}
                          disabled={busy}
                        >
                          {selectedRunId === run.id
                            ? 'Viewing'
                            : 'View Run'}
                        </button>
                        {run.status === 'completed' &&
                          run.is_submitted !== 1 && (
                            <button
                              className="small-button"
                              onClick={() => onSubmit(run.id)}
                              disabled={busy}
                            >
                              Set as Submitted
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="notice">
        <strong>Submitted Run:</strong>{' '}
        {submittedRun
          ? `Run #${submittedRun.id} is currently selected for assessment.`
          : 'No Submitted Run has been selected. Complete the final checks before designating one.'}
      </div>
    </div>
  );
}

function DailyReports({ days, selectedDay, onDayChange, detail, loading }) {
  const report = detail?.report;

  return (
    <div className="page-stack">
      <div className="section-intro">
        <div>
          <div className="eyebrow">DAILY OPERATING HISTORY</div>
          <h1>Daily Reports</h1>
          <p>
            Inspect the recorded operating state for any day of the run.
          </p>
        </div>
        <div className="day-selector">
          <label htmlFor="day-select">Select day</label>
          <select
            id="day-select"
            value={selectedDay}
            onChange={(event) => onDayChange(Number(event.target.value))}
            disabled={days.length === 0}
          >
            {days.map((day) => (
              <option key={day.day_number} value={day.day_number}>
                Day {day.day_number}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && <div className="notice">Loading daily evidence…</div>}

      {!report && !loading && (
        <EmptyState>Select a completed run to inspect its daily reports.</EmptyState>
      )}

      {report && (
        <>
          <div className="stats-grid">
            <StatCard
              label="Customers"
              value={number(report.customer_count)}
            />
            <StatCard
              label="Transactions"
              value={number(report.transaction_count)}
            />
            <StatCard
              label="Units Sold"
              value={number(report.units_sold)}
            />
            <StatCard
              label="Sales Revenue"
              value={money(report.revenue_cents)}
            />
            <StatCard
              label="Gross Profit"
              value={money(report.revenue_cents - report.cogs_cents)}
            />
            <StatCard
              label="Replenishment Spending"
              value={money(report.replenishment_spending_cents)}
            />
            <StatCard
              label="Expired Units"
              value={number(report.expired_units)}
              note={money(report.write_off_cents) + ' written off'}
            />
            <StatCard
              label="Closing Cash"
              value={money(report.closing_cash_cents)}
            />
          </div>

          <Panel
            title={`Day ${selectedDay} — Store Brain Decisions`}
            subtitle="Detected conditions, autonomous actions and recorded outcomes."
          >
            {detail.brain_events.length === 0 ? (
              <EmptyState>No Store Brain events recorded for this day.</EmptyState>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Event</th>
                      <th>Severity</th>
                      <th>Condition</th>
                      <th>Action</th>
                      <th>Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.brain_events.map((event) => (
                      <tr key={event.id}>
                        <td>{event.product_name || 'Store-wide'}</td>
                        <td>{event.event_type.replace(/_/g, ' ')}</td>
                        <td><StatusPill status={event.severity} /></td>
                        <td>{event.condition_text}</td>
                        <td>{event.action_text}</td>
                        <td>{event.outcome_text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel
            title="Closing Inventory"
            subtitle="Product-level closing quantities and inventory values."
          >
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Product ID</th>
                    <th>Product</th>
                    <th>Category</th>
                    <th className="right">Closing Qty</th>
                    <th className="right">Closing Value</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.inventory.map((item) => (
                    <tr key={item.product_id}>
                      <td className="mono">{item.product_key}</td>
                      <td>{item.name}</td>
                      <td>{item.category}</td>
                      <td className="right">{number(item.closing_quantity)}</td>
                      <td className="right">
                        {money(item.closing_value_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel
            title="Customer Transactions"
            subtitle={`${detail.transactions.length} recorded sales on Day ${selectedDay}.`}
          >
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Transaction ID</th>
                    <th>Time</th>
                    <th>Customer Type</th>
                    <th>Shopping Mission</th>
                    <th className="right">Units</th>
                    <th className="right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.transactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td className="mono">#{transaction.id}</td>
                      <td>{transaction.transaction_time}</td>
                      <td>{transaction.customer_type}</td>
                      <td>{transaction.shopping_mission}</td>
                      <td className="right">{transaction.units}</td>
                      <td className="right">{money(transaction.total_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="two-column">
            <Panel title="Replenishment Orders">
              {detail.replenishment_orders.length === 0 ? (
                <EmptyState>No orders placed on this day.</EmptyState>
              ) : (
                <div className="detail-list">
                  {detail.replenishment_orders.map((order) => (
                    <div key={order.id}>
                      <span>
                        Order #{order.id} · Arrival Day {order.arrival_day}
                      </span>
                      <strong>{money(order.total_cost_cents)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Cash Ledger">
              {detail.cash_movements.length === 0 ? (
                <EmptyState>No cash movements recorded.</EmptyState>
              ) : (
                <div className="table-scroll compact-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th className="right">Movement</th>
                        <th className="right">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.cash_movements.map((entry) => (
                        <tr key={entry.id}>
                          <td>{entry.movement_type}</td>
                          <td className="right">
                            {money(entry.amount_cents)}
                          </td>
                          <td className="right">
                            {money(entry.balance_after_cents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState('dashboard');
  const [model, setModel] = useState(null);
  const [runs, setRuns] = useState([]);
  const [submittedRun, setSubmittedRun] = useState(null);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [details, setDetails] = useState(null);
  const [days, setDays] = useState([]);
  const [selectedDay, setSelectedDay] = useState(1);
  const [dailyDetail, setDailyDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadRun(id) {
    const [runDetails, dayReports] = await Promise.all([
      api(`/runs/${id}`),
      api(`/runs/${id}/days`)
    ]);

    setSelectedRunId(id);
    setDetails(runDetails);
    setDays(dayReports.days);
    setSelectedDay(1);
    setDailyDetail(null);
  }

  async function refreshRuns() {
    const [runResponse, submittedResponse] = await Promise.all([
      api('/runs'),
      api('/submitted-run')
    ]);

    setRuns(runResponse.runs);
    setSubmittedRun(submittedResponse.run);
    return { runs: runResponse.runs, submitted: submittedResponse.run };
  }

  useEffect(() => {
    let active = true;

    async function initialise() {
      try {
        const [modelResponse, runResponse, submittedResponse] =
          await Promise.all([
            api('/model'),
            api('/runs'),
            api('/submitted-run')
          ]);

        if (!active) return;

        setModel(modelResponse);
        setRuns(runResponse.runs);
        setSubmittedRun(submittedResponse.run);

        const initialRun =
          submittedResponse.run?.id ?? runResponse.runs[0]?.id;

        if (initialRun) {
          await loadRun(initialRun);
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    initialise();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (tab !== 'daily' || !selectedRunId || days.length === 0) return;

    let active = true;
    setDailyLoading(true);

    api(`/runs/${selectedRunId}/days/${selectedDay}`)
      .then((data) => {
        if (active) setDailyDetail(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setDailyLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tab, selectedRunId, selectedDay, days]);

  async function handleCreate(seed) {
    setBusy(true);
    setError('');
    setMessage('');

    try {
      const result = await api('/runs', {
        method: 'POST',
        body: JSON.stringify({ seed })
      });

      await refreshRuns();
      await loadRun(result.run_id);
      setMessage(`Run #${result.run_id} completed successfully.`);
      setTab('dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSelect(id) {
    setError('');
    setMessage('');

    try {
      await loadRun(id);
      setTab('dashboard');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSubmit(id) {
    const confirmed = window.confirm(
      `Set Run #${id} as the Submitted Run?\n\n` +
      'This changes which run is designated for assessment. ' +
      'Existing simulation history will remain unchanged.'
    );

    if (!confirmed) return;

    setBusy(true);
    setError('');
    setMessage('');

    try {
      await api(`/runs/${id}/submit`, { method: 'POST' });
      await refreshRuns();
      await loadRun(id);
      setMessage(`Run #${id} is now the Submitted Run.`);
      setTab('dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">A</div>
          <div>
            <strong>Autonomous</strong>
            <span>SUPERMARKET</span>
          </div>
        </div>

        <div className="sidebar-caption">MANAGEMENT CONSOLE</div>

        <nav className="navigation" aria-label="Main navigation">
          {TABS.map((item) => (
            <button
              key={item.id}
              className={`nav-link ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className="status-dot" />
            Local Simulation Environment
          </div>
          <div className="sidebar-small">
            Melbourne CBD · 60-day model
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="topbar-label">STORE OPERATIONS</span>
            <span className="topbar-separator">/</span>
            <strong>
              {TABS.find((item) => item.id === tab)?.label}
            </strong>
          </div>

          <div className="topbar-run">
            {selectedRunId
              ? `Viewing Run #${selectedRunId}`
              : 'No run selected'}
          </div>
        </header>

        <div className="content-container">
          {error && (
            <div className="alert alert-error" role="alert">
              {error}
              <button onClick={() => setError('')}>Dismiss</button>
            </div>
          )}

          {message && (
            <div className="alert alert-success" role="status">
              {message}
              <button onClick={() => setMessage('')}>Dismiss</button>
            </div>
          )}

          {loading ? (
            <div className="loading-screen">Loading supermarket data…</div>
          ) : (
            <>
              {tab === 'dashboard' && (
                <Dashboard
                  details={details}
                  days={days}
                  submittedRun={submittedRun}
                  onNavigate={setTab}
                />
              )}

              {tab === 'model' && <ModelSetup model={model} />}

              {tab === 'runs' && (
                <SimulationRuns
                  runs={runs}
                  selectedRunId={selectedRunId}
                  submittedRun={submittedRun}
                  onSelect={handleSelect}
                  onCreate={handleCreate}
                  onSubmit={handleSubmit}
                  busy={busy}
                />
              )}

              {tab === 'assurance' && (
                <CommercialAssurance runId={selectedRunId} />
              )}

              {tab === 'commercial' && (
                <CommercialReport runId={selectedRunId} />
              )}

              {tab === 'daily' && (
                <DailyReports
                  days={days}
                  selectedDay={selectedDay}
                  onDayChange={setSelectedDay}
                  detail={dailyDetail}
                  loading={dailyLoading}
                />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
