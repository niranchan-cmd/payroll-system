import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useClient } from '../context/ClientContext';
import { useFeatures } from '../context/FeatureContext';
import {
  Building2, Plus, ArrowRight, CheckCircle2,
  AlertCircle, Search, FileSpreadsheet, X, Play, Briefcase, Landmark, Settings
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function DashboardPage() {
  const { fetchClients, selectClient } = useClient();
  const { isEnabled } = useFeatures();
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);
  const [readinessMap, setReadinessMap] = useState({});
  const [clientDetailsMap, setClientDetailsMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'ready' | 'pending'
  const [inspectedClientId, setInspectedClientId] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      try {
        const list = fetchClients
          ? await fetchClients()
          : (await api.get('/clients')).data.data || [];
        if (cancelled) return;

        const resolvedList = list || [];
        setClients(resolvedList);

        const nextReadiness = {};
        const missingReadiness = [];
        resolvedList.forEach((c) => {
          if (c.readiness !== undefined) {
            nextReadiness[c.id] = c.readiness;
          } else {
            missingReadiness.push(c);
          }
        });
        setReadinessMap(nextReadiness);

        // Fallback readiness fetch only for items without embedded readiness
        missingReadiness.forEach((c) => {
          api.get(`/clients/${c.id}/readiness`)
            .then((res) => {
              if (!cancelled) {
                setReadinessMap((prev) => ({ ...prev, [c.id]: res.data.data }));
              }
            })
            .catch(() => {});
        });
      } catch {
        if (!cancelled) {
          toast.error('Failed to load client organizations');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [fetchClients]);

  // Lazy-hydrate full statutory identifiers (TAN, PF, ESIC) when a client is inspected
  useEffect(() => {
    if (!inspectedClientId) return;
    const baseClient = clients.find((c) => c.id === inspectedClientId);
    if (!baseClient) return;
    if (clientDetailsMap[inspectedClientId] || baseClient.tan !== undefined) return;

    let cancelled = false;
    api.get(`/clients/${inspectedClientId}`)
      .then((res) => {
        if (!cancelled && res.data?.data) {
          setClientDetailsMap((prev) => ({ ...prev, [inspectedClientId]: res.data.data }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [inspectedClientId, clients, clientDetailsMap]);

  function openClientRoute(client, subPath = '') {
    if (selectClient) selectClient(client);
    navigate(`/clients/${client.id}${subPath}`);
  }

  const totalEmployees = clients.reduce((s, c) => s + (c._count?.employees || 0), 0);
  const readyCount = clients.filter((c) => readinessMap[c.id]?.is_ready).length;
  const pendingCount = clients.length - readyCount;

  const filteredClients = clients.filter((c) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.state && c.state.toLowerCase().includes(q)) ||
      (c.pan && c.pan.toLowerCase().includes(q));

    const isReady = readinessMap[c.id]?.is_ready;
    if (!matchesSearch) return false;
    if (filterTab === 'ready') return isReady === true;
    if (filterTab === 'pending') return isReady === false;
    return true;
  });

  const inspectedBase = clients.find((c) => c.id === inspectedClientId) || null;
  const inspectedClient = inspectedBase
    ? { ...inspectedBase, ...(clientDetailsMap[inspectedBase.id] || {}) }
    : null;
  const inspectedReadiness = inspectedClient ? readinessMap[inspectedClient.id] : null;

  const checklistItems = inspectedReadiness?.items
    ? inspectedReadiness.items
    : inspectedReadiness?.checks
      ? Object.entries(inspectedReadiness.checks).map(([key, passed]) => ({
          key,
          label: key.replace(/_/g, ' '),
          passed: Boolean(passed),
        }))
      : [];

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto' }}>
      {/* ── Dusk Ledger Header ──────────────────────────────────────── */}
      <div
        className="dashboard-header-toolbar"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          marginBottom: 24,
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(22px, 3vw, 28px)',
              fontWeight: 600,
              letterSpacing: '-0.025em',
              color: 'var(--text-primary)',
              marginBottom: 4,
            }}
          >
            Corporate Client Entities
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Corporate Payroll Command Center · Statutory readiness, workforce coverage, and cycle controls.
          </p>
        </div>

        <div className="dashboard-btn-group" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {isEnabled('compliance_reports') && (
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="btn btn-secondary btn-sm"
            >
              <FileSpreadsheet size={14} />
              Pay Registers
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/clients')}
            className="btn btn-primary"
          >
            <Plus size={15} />
            Add Client
          </button>
        </div>
      </div>

      {/* ── 3-Column Ruled Metric Strip ─────────────────────────────── */}
      <div className="ruled-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="strip-cell">
          <span className="strip-cell-label">Total Active Clients</span>
          <span className="strip-cell-value">{clients.length}</span>
          <span className="strip-cell-meta">{pendingCount} pending setup</span>
        </div>
        <div className="strip-cell">
          <span className="strip-cell-label">Payroll Ready</span>
          <span className="strip-cell-value" style={{ color: 'var(--success)' }}>{readyCount}</span>
          <span className="strip-cell-meta">
            {clients.length > 0 ? `${Math.round((readyCount / clients.length) * 100)}% of entities ready` : 'No active entities'}
          </span>
        </div>
        <div className="strip-cell">
          <span className="strip-cell-label">Workforce Covered</span>
          <span className="strip-cell-value">{totalEmployees}</span>
          <span className="strip-cell-meta">Across all corporate entities</span>
        </div>
      </div>

      {/* ── Underlined Tabs + Inline Search ─────────────────────────── */}
      <div
        className="dashboard-table-controls"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 12,
        }}
      >
        <div className="ruled-tabs" role="tablist" aria-label="Filter client readiness">
          <button
            type="button"
            role="tab"
            aria-selected={filterTab === 'all'}
            className={`ruled-tab ${filterTab === 'all' ? 'active' : ''}`}
            onClick={() => setFilterTab('all')}
          >
            All ({clients.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterTab === 'ready'}
            className={`ruled-tab ${filterTab === 'ready' ? 'active' : ''}`}
            onClick={() => setFilterTab('ready')}
          >
            Ready ({readyCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterTab === 'pending'}
            className={`ruled-tab ${filterTab === 'pending' ? 'active' : ''}`}
            onClick={() => setFilterTab('pending')}
          >
            Pending ({pendingCount})
          </button>
        </div>

        <div style={{ position: 'relative', minWidth: 240, flex: '0 1 300px' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 8,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            placeholder="Filter by entity, state..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              borderBottom: '1px solid var(--border-subtle)',
              padding: '7px 8px 7px 28px',
              color: 'var(--text-primary)',
              fontSize: 13,
              outline: 'none',
              fontFamily: 'var(--font-body)',
            }}
          />
        </div>
      </div>

      {/* ── Workspace Split: Borderless Ledger + Smoked-Glass Inspector ─ */}
      <div className={`dusk-workspace ${inspectedClient ? '' : 'no-inspector'}`}>
        <div>
          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
              <div className="spinner" style={{ width: 28, height: 28 }} />
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Building2 size={26} /></div>
              <div className="empty-title">
                {clients.length === 0 ? 'No client organizations found' : 'No clients match your filter'}
              </div>
              <p className="empty-desc">
                {clients.length === 0
                  ? 'Create your first corporate client entity to begin managing automated payroll.'
                  : 'Try adjusting your search query or switching filter tabs.'}
              </p>
              {clients.length === 0 && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => navigate('/clients')}
                >
                  <Plus size={14} /> Create Client
                </button>
              )}
            </div>
          ) : (
            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
              <table style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr>
                    <th>Client organization</th>
                    <th>State</th>
                    <th style={{ textAlign: 'right' }}>Workforce</th>
                    <th>Readiness</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredClients.map((client) => {
                    const readiness = readinessMap[client.id];
                    const empCount = client._count?.employees || 0;
                    const isReady = readiness?.is_ready;
                    const isPending = isReady === false;
                    const isInspected = inspectedClientId === client.id;

                    return (
                      <tr
                        key={client.id}
                        className={isPending ? 'attention-row' : undefined}
                        onClick={() => setInspectedClientId((prev) => (prev === client.id ? null : client.id))}
                        style={{
                          cursor: 'pointer',
                          outline: isInspected ? '1px solid var(--border-active)' : undefined,
                          outlineOffset: -1,
                        }}
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {client.logo_url ? (
                              <img
                                src={client.logo_url}
                                alt={client.name}
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 6,
                                  objectFit: 'contain',
                                  backgroundColor: '#ffffff',
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 6,
                                  backgroundColor: client.brand_color ? `${client.brand_color}22` : 'var(--accent-dim)',
                                  color: client.brand_color || 'var(--accent-light)',
                                  fontFamily: 'var(--font-heading)',
                                  fontSize: 12.5,
                                  fontWeight: 600,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {client.name ? client.name[0].toUpperCase() : 'C'}
                              </div>
                            )}
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
                                {client.name}
                              </div>
                              {client.pan && (
                                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                                  {client.pan}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="td-muted">{client.state || 'India'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                          {empCount}
                        </td>
                        <td>
                          {readiness === undefined ? (
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Checking…</span>
                          ) : isReady ? (
                            <span className="badge badge-success">
                              <CheckCircle2 size={12} /> Ready
                            </span>
                          ) : (
                            <span className="badge badge-warning">
                              <AlertCircle size={12} /> Pending setup
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                            {isEnabled('tax_claims_bank') && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => openClientRoute(client, '/operations')}
                              >
                                Tax &amp; Bank Suite
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openClientRoute(client)}
                            >
                              Open <ArrowRight size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Right-Side Smoked-Glass Inspector Drawer ──────────────── */}
        {inspectedClient && (
          <aside className="dusk-inspector" aria-label="Client Inspector">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>
                  Client inspector
                </div>
                <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {inspectedClient.name}
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {inspectedClient.state || 'India'} · {inspectedClient._count?.employees || 0} employees
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon-sm"
                onClick={() => setInspectedClientId(null)}
                aria-label="Close inspector"
              >
                <X size={15} />
              </button>
            </div>

            {/* Statutory Identifiers */}
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', marginBottom: 10 }}>
                Statutory identifiers
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 14px', fontSize: 12.5 }}>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>PAN</div>
                  <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                    {inspectedClient.pan || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>TAN</div>
                  <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                    {inspectedClient.tan || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>PF Code</div>
                  <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                    {inspectedClient.pf_code || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>ESIC Code</div>
                  <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                    {inspectedClient.esic_code || '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Itemized Readiness Checklist */}
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, marginBottom: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>
                  Readiness checklist
                </span>
                {inspectedReadiness && (
                  <span className={`badge ${inspectedReadiness.is_ready ? 'badge-success' : 'badge-warning'}`}>
                    {inspectedReadiness.is_ready ? 'Ready' : 'Action needed'}
                  </span>
                )}
              </div>
              {checklistItems.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {inspectedReadiness?.is_ready ? 'All statutory checks passed.' : 'No checklist items reported.'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {checklistItems.map((item) => (
                    <div
                      key={item.key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12.5,
                        color: item.passed ? 'var(--text-secondary)' : 'var(--accent-2, var(--warning))',
                      }}
                    >
                      <span>{item.label}</span>
                      {item.passed ? (
                        <CheckCircle2 size={14} style={{ color: 'var(--success)', flexShrink: 0 }} />
                      ) : (
                        <AlertCircle size={14} style={{ color: 'var(--accent-2, var(--warning))', flexShrink: 0 }} />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 1-Click Navigation */}
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ width: '100%', justifyContent: 'space-between' }}
                onClick={() => openClientRoute(inspectedClient, '/payroll/run')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Play size={13} /> Run Payroll
                </span>
                <ArrowRight size={13} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ width: '100%', justifyContent: 'space-between' }}
                onClick={() => openClientRoute(inspectedClient)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Settings size={13} /> Client Setup
                </span>
                <ArrowRight size={13} />
              </button>
              {(isEnabled('hr_operations') || isEnabled('onboarding_kyc')) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', justifyContent: 'space-between' }}
                  onClick={() => openClientRoute(inspectedClient, '/hr')}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Briefcase size={13} /> HR Operations
                  </span>
                  <ArrowRight size={13} />
                </button>
              )}
              {isEnabled('tax_claims_bank') && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', justifyContent: 'space-between' }}
                  onClick={() => openClientRoute(inspectedClient, '/operations')}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Landmark size={13} /> Tax &amp; Bank Suite
                  </span>
                  <ArrowRight size={13} />
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
