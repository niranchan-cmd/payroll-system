import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
  Play, CheckCircle2, Clock, Building2, ChevronRight, ArrowUpRight, X
} from 'lucide-react';
import toast from 'react-hot-toast';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  });
}

export default function PayrollHubPage() {
  const navigate = useNavigate();

  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());

  const [clientStatuses, setClientStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inspectedClientId, setInspectedClientId] = useState(null);

  // Load payroll statuses for selected month/year in a single batched request
  const fetchMonthStatuses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/payroll-hub', {
        params: { month: selectedMonth, year: selectedYear },
      });
      setClientStatuses(res.data?.data || []);
    } catch {
      toast.error('Failed to load payroll overview');
      setClientStatuses([]);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    fetchMonthStatuses();
  }, [fetchMonthStatuses]);

  // Aggregate stats
  const stats = useMemo(() => {
    let finalized = 0;
    let draft = 0;
    let notStarted = 0;
    let totalDisbursed = 0;

    clientStatuses.forEach((cs) => {
      if (cs.status === 'FINALIZED') {
        finalized++;
        if (cs.netPay) totalDisbursed += Number(cs.netPay);
      } else if (cs.status === 'DRAFT') {
        draft++;
        if (cs.netPay) totalDisbursed += Number(cs.netPay);
      } else {
        notStarted++;
      }
    });

    return {
      totalClients: clientStatuses.length,
      finalized,
      draft,
      notStarted,
      totalDisbursed,
    };
  }, [clientStatuses]);

  const inspectedItem = clientStatuses.find((cs) => cs.client?.id === inspectedClientId) || null;

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto' }}>
      {/* Page Header */}
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">Payroll Hub</h1>
          <p className="page-subtitle">
            Cross-client payroll processing center and monthly cycle governance
          </p>
        </div>

        {/* Period Selector */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <select
            className="form-select"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            style={{ width: 'auto', fontWeight: 600 }}
          >
            {MONTH_NAMES.map((name, idx) => (
              <option key={idx + 1} value={idx + 1}>
                {name}
              </option>
            ))}
          </select>

          <select
            className="form-select"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            style={{ width: 'auto', fontWeight: 600 }}
          >
            {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Ruled Metric Strip */}
      <div className="ruled-strip" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="strip-cell">
          <span className="strip-cell-label">Total Active Clients</span>
          <span className="strip-cell-value">{stats.totalClients}</span>
          <span className="strip-cell-meta">Covered in cycle</span>
        </div>

        <div className="strip-cell">
          <span className="strip-cell-label">Finalized Runs</span>
          <span className="strip-cell-value" style={{ color: 'var(--success)' }}>
            {stats.finalized}
          </span>
          <span className="strip-cell-meta">
            {stats.totalClients > 0 ? `${Math.round((stats.finalized / stats.totalClients) * 100)}% complete` : '—'}
          </span>
        </div>

        <div className="strip-cell">
          <span className="strip-cell-label">In-Progress Drafts</span>
          <span className="strip-cell-value" style={{ color: 'var(--warning)' }}>
            {stats.draft}
          </span>
          <span className="strip-cell-meta">Pending approval / review</span>
        </div>

        <div className="strip-cell">
          <span className="strip-cell-label">Pending / Not Started</span>
          <span className="strip-cell-value" style={{ color: 'var(--danger)' }}>
            {stats.notStarted}
          </span>
          <span className="strip-cell-meta">Requires execution</span>
        </div>
      </div>

      {/* Cross-Client Status Ledger + Toggleable Smoked-Glass Cycle Inspector */}
      {loading ? (
        <div className="loading-page" style={{ minHeight: 300 }}>
          <div className="spinner" style={{ width: 32, height: 32 }} />
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 10 }}>Loading cycle status...</p>
        </div>
      ) : clientStatuses.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Building2 size={28} /></div>
          <div className="empty-title">No client organizations found</div>
          <p className="empty-desc">Create your first client to start processing payroll runs.</p>
          <button className="btn btn-primary" onClick={() => navigate('/clients')}>
            Go to Clients
          </button>
        </div>
      ) : (
        <div className={`dusk-workspace ${inspectedItem ? '' : 'no-inspector'}`}>
          <div>
            <div style={{
              padding: '10px 4px 12px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
                Status for {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
              </span>
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {clientStatuses.length} organizations · Click any row to inspect cycle
              </span>
            </div>

            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
              <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th>Client organization</th>
                    <th>State &amp; PAN</th>
                    <th>Payroll cycle</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th style={{ textAlign: 'right' }}>Processed</th>
                    <th style={{ textAlign: 'right' }}>Quick action</th>
                  </tr>
                </thead>
                <tbody>
                  {clientStatuses.map(({ client, run, status, entryCount }) => {
                    const needsAttention = status === 'NOT_STARTED' || status === 'DRAFT';
                    const isInspected = inspectedClientId === client.id;
                    return (
                      <tr
                        key={client.id}
                        className={needsAttention ? 'attention-row' : undefined}
                        onClick={() => setInspectedClientId((prev) => (prev === client.id ? null : client.id))}
                        style={{
                          cursor: 'pointer',
                          outline: isInspected ? '1px solid var(--border-active)' : undefined,
                          outlineOffset: -1,
                        }}
                      >
                        <td>
                          <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
                            {client.name}
                          </div>
                          <div style={{ display: 'flex', gap: 8, marginTop: 4 }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                fontSize: 11.5,
                                color: 'var(--accent-light)',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 2,
                              }}
                              onClick={() => navigate(`/clients/${client.id}/payroll`)}
                            >
                              All Runs <ArrowUpRight size={12} />
                            </button>
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{client.state || '—'}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            {client.pan ? `PAN: ${client.pan}` : ''}
                          </div>
                        </td>
                        <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                          {client.payroll_cutoff ? `Cutoff: ${client.payroll_cutoff}th` : 'Monthly'}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {status === 'FINALIZED' && (
                            <span className="badge badge-success">
                              <CheckCircle2 size={11} /> FINALIZED
                            </span>
                          )}
                          {status === 'DRAFT' && (
                            <span className="badge badge-warning">
                              <Clock size={11} /> DRAFT
                            </span>
                          )}
                          {status === 'NOT_STARTED' && (
                            <span className="badge badge-muted">
                              NOT STARTED
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                          {entryCount > 0 ? `${entryCount} emps` : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            {status === 'NOT_STARTED' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => navigate(`/clients/${client.id}/payroll/run?month=${selectedMonth}&year=${selectedYear}`)}
                              >
                                <Play size={13} /> Run Payroll
                              </button>
                            )}
                            {status === 'DRAFT' && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => navigate(`/clients/${client.id}/payroll/run?month=${selectedMonth}&year=${selectedYear}`)}
                              >
                                <Clock size={13} /> Continue Draft
                              </button>
                            )}
                            {status === 'FINALIZED' && run && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => navigate(`/clients/${client.id}/payroll/${run.id}`)}
                              >
                                View Summary
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => navigate(`/clients/${client.id}/payroll`)}
                              title="View client payroll history"
                            >
                              <ChevronRight size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Smoked-Glass Cycle Inspector Drawer */}
          {inspectedItem && (
            <aside className="dusk-inspector" aria-label="Cycle Inspector">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>
                    {MONTH_NAMES[selectedMonth - 1]} {selectedYear} cycle
                  </div>
                  <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)' }}>
                    {inspectedItem.client.name}
                  </h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {inspectedItem.client.state || 'India'}
                    {inspectedItem.client.pan ? ` · ${inspectedItem.client.pan}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon-sm"
                  onClick={() => setInspectedClientId(null)}
                  aria-label="Close cycle inspector"
                >
                  <X size={15} />
                </button>
              </div>

              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, marginBottom: 16 }}>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Net payable breakdown
                </div>
                <div style={{ fontFamily: 'var(--font-heading)', fontSize: 26, fontWeight: 600, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                  {inspectedItem.netPay !== null && inspectedItem.netPay !== undefined
                    ? `₹${fmt(inspectedItem.netPay)}`
                    : '₹0'}
                </div>
                {inspectedItem.run?.total_gross_salary !== undefined && (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Gross payroll: ₹{fmt(inspectedItem.run.total_gross_salary)}
                  </div>
                )}
              </div>

              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, marginBottom: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 12.5 }}>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>Processed staff</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {inspectedItem.entryCount || 0} / {inspectedItem.client._count?.employees ?? inspectedItem.entryCount ?? 0}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>Cutoff day</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {inspectedItem.client.payroll_cutoff ? `${inspectedItem.client.payroll_cutoff}th of month` : 'End of month'}
                  </div>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {inspectedItem.status === 'NOT_STARTED' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/clients/${inspectedItem.client.id}/payroll/run?month=${selectedMonth}&year=${selectedYear}`)}
                  >
                    <Play size={13} /> Run Payroll
                  </button>
                )}
                {inspectedItem.status === 'DRAFT' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/clients/${inspectedItem.client.id}/payroll/run?month=${selectedMonth}&year=${selectedYear}`)}
                  >
                    <Clock size={13} /> Continue Draft
                  </button>
                )}
                {inspectedItem.status === 'FINALIZED' && inspectedItem.run && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/clients/${inspectedItem.client.id}/payroll/${inspectedItem.run.id}`)}
                  >
                    View Summary
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => navigate(`/clients/${inspectedItem.client.id}/payroll`)}
                >
                  All Runs
                </button>
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
