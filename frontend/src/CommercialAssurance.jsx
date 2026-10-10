import { useEffect, useState } from 'react';
import './CommercialAssurance.css';

const aud = (cents) =>
  cents == null
    ? 'Not recorded'
    : new Intl.NumberFormat('en-AU', {
        style: 'currency',
        currency: 'AUD'
      }).format(cents / 100);

const number = (value) =>
  new Intl.NumberFormat('en-AU').format(value ?? 0);

function Status({ value }) {
  return (
    <span className={`assurance-status ${value === 'PASS' ? 'pass' : 'fail'}`}>
      {value === 'PASS' ? '✓' : '✕'} {value}
    </span>
  );
}

function SummaryMetric({ label, value }) {
  return (
    <div className="assurance-metric">
      <span>{label}</span>
      <strong>{number(value)}</strong>
    </div>
  );
}

function ReconciliationTable({ title, rows }) {
  return (
    <div className="assurance-reconciliation-card">
      <h3>{title}</h3>
      <table>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <td>{label}</td>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CommercialAssurance({ runId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showAllChecks, setShowAllChecks] = useState(false);

  useEffect(() => {
    if (!runId) {
      setData(null);
      setError('');
      return;
    }

    const controller = new AbortController();

    async function loadAssurance() {
      setLoading(true);
      setError('');
      setData(null);

      try {
        const response = await fetch(`/api/runs/${runId}/assurance`, {
          signal: controller.signal
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || 'Assurance request failed.');
        }

        if (!controller.signal.aborted) {
          setData(result);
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

    loadAssurance();

    return () => controller.abort();
  }, [runId]);

  if (!runId) {
    return (
      <div className="assurance-placeholder">
        Select a completed simulation run to view Commercial Assurance.
      </div>
    );
  }

  if (loading) {
    return <div className="assurance-placeholder">Running assurance checks…</div>;
  }

  if (error) {
    return <div className="assurance-error">{error}</div>;
  }

  if (!data) return null;

  const { summary, reconciliation } = data;
  const failedChecks = data.checks.filter((check) => check.status === 'FAIL');
  const visibleChecks = showAllChecks ? data.checks : failedChecks;

  return (
    <div className="assurance-page">
      <header className="assurance-header">
        <div>
          <div className="assurance-eyebrow">DATA INTEGRITY AND AUDITABILITY</div>
          <h1>Commercial Assurance</h1>
          <p>
            Independent reconciliation of the 60-day simulation against
            recorded transactions, inventory movements, cash ledgers and
            SQLite integrity constraints.
          </p>
        </div>
        <div className="assurance-run-tag">
          Run #{data.run_id}
          {data.is_submitted && <span>Submitted</span>}
        </div>
      </header>

      <section className="assurance-panel">
        <div className="assurance-overall">
          <div>
            <h2>Overall Assurance Result</h2>
            <p>
              {data.overall_status === 'PASS'
                ? 'All implemented reconciliation checks passed for this run.'
                : 'One or more reconciliation checks failed. Review the exceptions below.'}
            </p>
          </div>
          <Status value={data.overall_status} />
        </div>

        <div className="assurance-metrics">
          <SummaryMetric label="Checks Performed" value={summary.checks_performed} />
          <SummaryMetric label="Checks Passed" value={summary.checks_passed} />
          <SummaryMetric label="Checks Failed" value={summary.checks_failed} />
          <SummaryMetric
            label="Integrity Exceptions"
            value={summary.integrity_exceptions}
          />
        </div>
      </section>

      <section className="assurance-panel">
        <div className="assurance-section-title">
          <h2>Five Assurance Categories</h2>
          <p>Each category is evaluated using stored simulation evidence.</p>
        </div>

        <div className="assurance-categories">
          {data.categories.map((category, index) => (
            <div className="assurance-category" key={category.name}>
              <div className="assurance-category-name">
                <span>{String(index + 1).padStart(2, '0')}</span>
                <strong>{category.name}</strong>
              </div>
              <Status value={category.status} />
            </div>
          ))}
        </div>
      </section>

      <section className="assurance-panel">
        <div className="assurance-section-title">
          <h2>Evidence Coverage</h2>
          <p>Records examined by the assurance process.</p>
        </div>

        <div className="assurance-metrics">
          <SummaryMetric label="Daily Reports" value={summary.days_checked} />
          <SummaryMetric label="Products" value={summary.products_checked} />
          <SummaryMetric
            label="Transactions"
            value={summary.transactions_checked}
          />
          <SummaryMetric
            label="Inventory Batches"
            value={summary.inventory_batches_checked}
          />
          <SummaryMetric
            label="Cash Movements"
            value={summary.cash_movements_checked}
          />
        </div>
      </section>

      <section className="assurance-panel">
        <div className="assurance-section-title">
          <h2>Reconciliation Evidence</h2>
          <p>Independent totals used to verify the final commercial records.</p>
        </div>

        <div className="assurance-reconciliations">
          <ReconciliationTable
            title="Revenue Reconciliation"
            rows={[
              ['Transaction Items', aud(reconciliation.revenue_cents.transaction_items)],
              ['Transaction Totals', aud(reconciliation.revenue_cents.transactions)],
              ['Daily Reports', aud(reconciliation.revenue_cents.daily_reports)]
            ]}
          />

          <ReconciliationTable
            title="Inventory Reconciliation"
            rows={[
              ['Inventory Movements', number(reconciliation.inventory_units.movements) + ' units'],
              ['Remaining Batches', number(reconciliation.inventory_units.batches) + ' units'],
              ['Day 60 Snapshots', number(reconciliation.inventory_units.day_60_snapshots) + ' units']
            ]}
          />

          <ReconciliationTable
            title="Operating Cash Reconciliation"
            rows={[
              ['Opening Cash', aud(reconciliation.operating_cash_cents.opening_cash)],
              ['Sales Revenue', aud(reconciliation.operating_cash_cents.revenue)],
              ['Replenishment Spending', aud(reconciliation.operating_cash_cents.replenishment)],
              ['Expected Closing Cash', aud(reconciliation.operating_cash_cents.expected_closing_cash)],
              ['Recorded Closing Cash', aud(reconciliation.operating_cash_cents.recorded_closing_cash)]
            ]}
          />
        </div>
      </section>

      <section className="assurance-panel">
        <div className="assurance-section-title">
          <h2>Integrity Exceptions</h2>
          <p>
            Exceptions are generated from the recorded data rather than
            manually entered.
          </p>
        </div>

        {data.exceptions.length === 0 ? (
          <div className="assurance-no-exceptions">
            <span>✓</span>
            No integrity exceptions detected by the implemented checks.
          </div>
        ) : (
          <div className="assurance-exception-list">
            {data.exceptions.map((exception, index) => (
              <div className="assurance-exception" key={index}>
                <strong>{exception.type.replace(/_/g, ' ')}</strong>
                <p>{exception.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="assurance-panel">
        <div className="assurance-checks-heading">
          <div>
            <h2>Detailed Validation Checks</h2>
            <p>
              {data.checks.length} recorded checks.
              {failedChecks.length === 0
                ? ' No failed checks.'
                : ` ${failedChecks.length} failed checks require attention.`}
            </p>
          </div>

          <button
            className="assurance-toggle"
            type="button"
            onClick={() => setShowAllChecks((value) => !value)}
          >
            {showAllChecks ? 'Hide Detailed Checks' : 'Show All Checks'}
          </button>
        </div>

        {visibleChecks.length > 0 && (
          <div className="assurance-table-wrap">
            <table className="assurance-check-table">
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Expected</th>
                  <th>Actual</th>
                  <th>Difference</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {visibleChecks.map((check, index) => (
                  <tr key={`${check.name}-${index}`}>
                    <td>{check.name}</td>
                    <td>{check.expected == null ? 'N/A' : number(check.expected)}</td>
                    <td>{check.actual == null ? 'N/A' : number(check.actual)}</td>
                    <td>{check.difference == null ? 'N/A' : number(check.difference)}</td>
                    <td><Status value={check.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="assurance-footer">
        Source: SQLite simulation records for Run #{data.run_id}.
        PASS indicates that the implemented checks found no discrepancies;
        it does not independently validate all model assumptions.
      </footer>
    </div>
  );
}
