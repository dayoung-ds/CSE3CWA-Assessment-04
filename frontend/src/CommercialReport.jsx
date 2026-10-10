import { useEffect, useState } from 'react';
import './CommercialReport.css';

const aud = (cents) =>
  new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD'
  }).format((cents ?? 0) / 100);

const integer = (value) =>
  new Intl.NumberFormat('en-AU').format(value ?? 0);

const percentage = (value) => `${(value ?? 0).toFixed(2)}%`;

function Metric({ label, value, description }) {
  return (
    <div className="commercial-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {description && <small>{description}</small>}
    </div>
  );
}

function Section({ number, title, description, children }) {
  return (
    <section className="commercial-section">
      <div className="commercial-section-heading">
        <span className="commercial-section-number">{number}</span>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function DataTable({ columns, rows, emptyMessage = 'No data recorded.' }) {
  if (!rows.length) {
    return <div className="commercial-empty">{emptyMessage}</div>;
  }

  return (
    <div className="commercial-table-wrap">
      <table className="commercial-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id ?? row.product_id ?? index}>
              {columns.map((column) => (
                <td key={column.key}>
                  {column.render
                    ? column.render(row[column.key], row)
                    : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Findings({ findings }) {
  const labels = [
    ['observation', 'Observation'],
    ['evidence', 'Evidence'],
    ['diagnosis', 'Diagnosis'],
    ['business_implication', 'Business Implication'],
    ['recommendation', 'Recommendation']
  ];

  return (
    <div className="commercial-findings">
      {findings.map((finding) => (
        <article className="commercial-finding" key={finding.id}>
          <div className="commercial-finding-top">
            <span>Finding {finding.id}</span>
            <span className="commercial-finding-type">{finding.type}</span>
          </div>
          <h3>{finding.title}</h3>
          <div className="commercial-finding-body">
            {labels.map(([key, label]) => (
              <div className="commercial-finding-row" key={key}>
                <strong>{label}</strong>
                <p>{finding[key]}</p>
              </div>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

export default function CommercialReport({ runId }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!runId) {
      setReport(null);
      return;
    }

    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError('');
      setReport(null);

      try {
        const response = await fetch(
          `/api/runs/${runId}/commercial-report`,
          { signal: controller.signal }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Commercial report request failed.');
        }

        if (!controller.signal.aborted) {
          setReport(data);
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    load();
    return () => controller.abort();
  }, [runId]);

  if (!runId) {
    return (
      <div className="commercial-empty">
        Select a completed simulation run before opening the report.
      </div>
    );
  }

  if (loading) {
    return <div className="commercial-empty">Preparing commercial analysis…</div>;
  }

  if (error) {
    return <div className="commercial-error">{error}</div>;
  }

  if (!report) return null;

  const b = report.business_performance;
  const customers = report.customer_analysis;
  const products = report.product_analysis;
  const operations = report.inventory_operations;

  const weekdayWeekendColumns = [
    { key: 'day_type', label: 'Day Type' },
    { key: 'days', label: 'Days', render: integer },
    { key: 'customers', label: 'Customers', render: integer },
    {
      key: 'average_daily_customers',
      label: 'Avg. Customers / Day'
    },
    {
      key: 'revenue_cents',
      label: 'Total Revenue',
      render: aud
    },
    {
      key: 'average_daily_revenue_cents',
      label: 'Avg. Revenue / Day',
      render: aud
    }
  ];

  const productColumns = [
    { key: 'name', label: 'Product' },
    { key: 'category', label: 'Category' },
    { key: 'units_sold', label: 'Units', render: integer },
    { key: 'revenue_cents', label: 'Revenue', render: aud },
    { key: 'gross_profit_cents', label: 'Gross Profit', render: aud }
  ];

  return (
    <div className="commercial-report">
      <div className="commercial-report-header">
        <div>
          <div className="eyebrow">CLIENT COMMERCIAL REVIEW</div>
          <h1>60-Day Commercial Report</h1>
          <p>
            Evidence-based analysis of business performance,
            customer demand and autonomous supermarket operations.
          </p>
        </div>
        <div className="commercial-run-label">
          Run #{report.run_id}
          {report.is_submitted && <span>Submitted</span>}
        </div>
      </div>

      <Section
        number="01"
        title="Business Performance"
        description="Financial and operating outcomes recorded over the complete 60-day simulation."
      >
        <div className="commercial-metrics">
          <Metric label="Sales Revenue" value={aud(b.revenue_cents)} />
          <Metric label="Cost of Goods Sold" value={aud(b.cogs_cents)} />
          <Metric label="Gross Profit" value={aud(b.gross_profit_cents)} />
          <Metric label="Gross Margin" value={percentage(b.gross_margin_pct)} />
          <Metric label="Customer Visits" value={integer(b.customers)} />
          <Metric label="Transactions" value={integer(b.transactions)} />
          <Metric label="Units Sold" value={integer(b.units_sold)} />
          <Metric
            label="Average Transaction"
            value={aud(b.average_transaction_cents)}
          />
          <Metric
            label="Average Basket"
            value={b.average_basket_units.toFixed(2)}
            description="Units per transaction"
          />
          <Metric
            label="Transaction Conversion"
            value={percentage(b.transaction_conversion_pct)}
            description="Transactions / visits"
          />
          <Metric
            label="Closing Operating Cash"
            value={aud(b.closing_cash_cents)}
          />
          <Metric
            label="Closing Inventory"
            value={aud(b.closing_inventory_value_cents)}
          />
        </div>
      </Section>

      <Section
        number="02"
        title="Customer and Basket Analysis"
        description="Customer segments, shopping missions and weekday versus weekend demand."
      >
        <h3 className="commercial-subheading">Weekday vs Weekend</h3>
        <DataTable
          columns={weekdayWeekendColumns}
          rows={customers.weekday_weekend}
        />

        <h3 className="commercial-subheading">Customer Types</h3>
        <DataTable
          columns={[
            { key: 'customer_type', label: 'Customer Type' },
            { key: 'visits', label: 'Visits', render: integer },
            { key: 'transactions', label: 'Transactions', render: integer },
            { key: 'revenue_cents', label: 'Revenue', render: aud },
            {
              key: 'conversion_pct',
              label: 'Conversion',
              render: percentage
            }
          ]}
          rows={customers.customer_types}
        />

        <h3 className="commercial-subheading">Shopping Missions</h3>
        <DataTable
          columns={[
            { key: 'shopping_mission', label: 'Mission' },
            { key: 'visits', label: 'Visits', render: integer },
            { key: 'transactions', label: 'Transactions', render: integer },
            { key: 'revenue_cents', label: 'Revenue', render: aud }
          ]}
          rows={customers.shopping_missions}
        />
      </Section>

      <Section
        number="03"
        title="Product and Category Performance"
        description="Sales contribution, product profitability and the commercial product mix."
      >
        <h3 className="commercial-subheading">Category Performance</h3>
        <DataTable
          columns={[
            { key: 'category', label: 'Category' },
            { key: 'units_sold', label: 'Units', render: integer },
            { key: 'revenue_cents', label: 'Revenue', render: aud },
            {
              key: 'revenue_share_pct',
              label: 'Revenue Share',
              render: percentage
            },
            {
              key: 'gross_profit_cents',
              label: 'Gross Profit',
              render: aud
            },
            {
              key: 'gross_margin_pct',
              label: 'Gross Margin',
              render: percentage
            }
          ]}
          rows={products.categories}
        />

        <div className="commercial-two-column">
          <div>
            <h3 className="commercial-subheading">Top 5 Products by Revenue</h3>
            <DataTable
              columns={productColumns}
              rows={products.top_five_products}
            />
          </div>
          <div>
            <h3 className="commercial-subheading">Bottom 5 Products by Revenue</h3>
            <DataTable
              columns={productColumns}
              rows={products.bottom_five_products}
            />
          </div>
        </div>
      </Section>

      <Section
        number="04"
        title="Inventory and Autonomous Operations"
        description="Replenishment, expiry loss, stock availability and Store Brain decision records."
      >
        <div className="commercial-metrics">
          <Metric
            label="Replenishment Orders"
            value={integer(operations.replenishment.order_count)}
          />
          <Metric
            label="Replenishment Cost"
            value={aud(operations.replenishment.ordered_cost_cents)}
          />
          <Metric
            label="Expired Units"
            value={integer(b.expired_units)}
          />
          <Metric
            label="Expiry Loss"
            value={aud(b.expiry_loss_cents)}
          />
          <Metric
            label="Expiry Cost Share"
            value={percentage(
              operations.expiry_loss_pct_of_sold_and_expired_cost
            )}
            description="Expired cost / (sold cost + expired cost)"
          />
        </div>

        <h3 className="commercial-subheading">Store Brain Event Summary</h3>
        <DataTable
          columns={[
            {
              key: 'event_type',
              label: 'Event Type',
              render: (value) => value.replace(/_/g, ' ')
            },
            { key: 'event_count', label: 'Events', render: integer },
            { key: 'affected_days', label: 'Affected Days', render: integer },
            {
              key: 'affected_products',
              label: 'Affected Products',
              render: integer
            }
          ]}
          rows={operations.store_brain_events}
        />

        <h3 className="commercial-subheading">Inventory Movement Summary</h3>
        <DataTable
          columns={[
            {
              key: 'movement_type',
              label: 'Movement',
              render: (value) => value.replace(/_/g, ' ')
            },
            {
              key: 'movement_count',
              label: 'Ledger Entries',
              render: integer
            },
            { key: 'net_units', label: 'Net Units', render: integer },
            {
              key: 'recorded_value_cents',
              label: 'Recorded Value',
              render: aud
            }
          ]}
          rows={operations.inventory_movements}
        />
      </Section>

      <Section
        number="05"
        title="Three Material Commercial Findings"
        description="Each finding links an observed result to evidence, diagnosis, business implications and recommendations."
      >
        <Findings findings={report.commercial_findings} />
      </Section>

      <Section
        number="06"
        title="Interpretation and Model Limitations"
        description="Important boundaries when interpreting simulated commercial outcomes."
      >
        <ul className="commercial-notes">
          {report.interpretation_notes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      </Section>

      <div className="commercial-footer">
        Source: SQLite simulation records for Run #{report.run_id}.
        All financial amounts are in Australian dollars.
        Commercial Assurance verification is provided separately.
      </div>
    </div>
  );
}
