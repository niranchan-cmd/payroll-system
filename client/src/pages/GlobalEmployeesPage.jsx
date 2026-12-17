import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useClient } from '../context/ClientContext';
import {
  Users, Search, Building2, ChevronRight, Plus,
  FileSpreadsheet, CheckCircle2, XCircle
} from 'lucide-react';
import toast from 'react-hot-toast';

function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  });
}

export default function GlobalEmployeesPage() {
  const navigate = useNavigate();
  const { clients: ctxClients, fetchClients } = useClient();
  const [clients, setClients] = useState([]);
  const clientsRef = useRef(clients);
  clientsRef.current = clients;
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedClientId, setSelectedClientId] = useState('all');
  const [search, setSearch] = useState('');
  const [regimeFilter, setRegimeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');

  // Load clients
  useEffect(() => {
    async function loadClientList() {
      if (ctxClients && ctxClients.length > 0) {
        setClients(ctxClients);
      } else if (fetchClients) {
        const list = await fetchClients();
        setClients(list || []);
      } else {
        try {
          const res = await api.get('/clients');
          setClients(res.data?.data || []);
        } catch {
          // ignore
        }
      }
    }
    loadClientList();
  }, [ctxClients, fetchClients]);

  // Load employees in a single batched request
  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/employees', {
        params: selectedClientId !== 'all' ? { clientId: selectedClientId } : undefined,
      });
      const empList = (res.data?.data || []).map((emp) => {
        const clientObj = clientsRef.current.find((c) => c.id === emp.client_id);
        return {
          ...emp,
          client_name: emp.client?.name || clientObj?.name || 'Client',
        };
      });
      setEmployees(empList);
    } catch {
      toast.error('Failed to load employees');
      setEmployees([]);
    } finally {
      setLoading(false);
    }
  }, [selectedClientId]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  // Filtered employees
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (regimeFilter !== 'ALL' && emp.tax_regime !== regimeFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = (emp.name || '').toLowerCase().includes(q);
        const matchesRoll = (emp.roll_no || '').toLowerCase().includes(q);
        const matchesDept = (emp.department || '').toLowerCase().includes(q);
        const matchesDesig = (emp.designation || '').toLowerCase().includes(q);
        const matchesClient = (emp.client_name || '').toLowerCase().includes(q);
        if (!matchesName && !matchesRoll && !matchesDept && !matchesDesig && !matchesClient) {
          return false;
        }
      }
      return true;
    });
  }, [employees, regimeFilter, statusFilter, search]);

  const summary = useMemo(() => {
    let active = 0;
    let newRegime = 0;
    let oldRegime = 0;
    filteredEmployees.forEach((emp) => {
      if (emp.status === 'ACTIVE') active++;
      if ((emp.tax_regime || 'NEW') === 'NEW') newRegime++;
      else oldRegime++;
    });
    return { total: filteredEmployees.length, active, newRegime, oldRegime };
  }, [filteredEmployees]);

  const handleAddEmployee = () => {
    if (selectedClientId !== 'all') {
      navigate(`/clients/${selectedClientId}/employees/new`);
    } else if (clients.length === 1) {
      navigate(`/clients/${clients[0].id}/employees/new`);
    } else {
      toast('Please select a specific client from the dropdown to add an employee.');
    }
  };

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto' }}>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">Global Employees Directory</h1>
          <p className="page-subtitle">
            Search, filter, and manage employees across all client organizations
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {selectedClientId !== 'all' && (
            <button
              className="btn btn-secondary"
              onClick={() => navigate(`/clients/${selectedClientId}/employees/import`)}
            >
              <FileSpreadsheet size={15} /> Bulk Import
            </button>
          )}
          <button className="btn btn-primary" onClick={handleAddEmployee}>
            <Plus size={16} /> Add Employee
          </button>
        </div>
      </div>

      {/* Ruled Metric Strip */}
      <div className="ruled-strip ruled-strip-4">
        <div className="strip-cell">
          <span className="strip-cell-label">Matching employees</span>
          <span className="strip-cell-value">{summary.total}</span>
          <span className="strip-cell-meta">{clients.length} client organizations</span>
        </div>
        <div className="strip-cell">
          <span className="strip-cell-label">Active roster</span>
          <span className="strip-cell-value" style={{ color: 'var(--success)' }}>{summary.active}</span>
          <span className="strip-cell-meta">In current filter</span>
        </div>
        <div className="strip-cell">
          <span className="strip-cell-label">New tax regime</span>
          <span className="strip-cell-value">{summary.newRegime}</span>
          <span className="strip-cell-meta">Default FY 2026-27</span>
        </div>
        <div className="strip-cell">
          <span className="strip-cell-label">Old tax regime</span>
          <span className="strip-cell-value">{summary.oldRegime}</span>
          <span className="strip-cell-meta">Chapter VI-A eligible</span>
        </div>
      </div>

      {/* Inline Borderless Toolbar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 16,
          alignItems: 'end',
          paddingBottom: 16,
          marginBottom: 8,
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div>
          <label className="form-label" style={{ fontSize: 12, display: 'block', marginBottom: 4, color: 'var(--text-secondary)' }}>
            Client organization
          </label>
          <select
            className="form-select"
            value={selectedClientId}
            onChange={(e) => setSelectedClientId(e.target.value)}
            style={{ background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-subtle)', borderRadius: 0, padding: '0 32px 0 0', height: 38, lineHeight: 1.4, fontSize: 13.5 }}
          >
            <option value="all">🏢 All Clients ({clients.length})</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div style={{ position: 'relative' }}>
          <label className="form-label" style={{ fontSize: 12, display: 'block', marginBottom: 4, color: 'var(--text-secondary)' }}>
            Search
          </label>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 0,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              placeholder="Search by name, roll, dept..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid var(--border-subtle)',
                padding: '0 8px 0 22px',
                color: 'var(--text-primary)',
                fontSize: 13.5,
                lineHeight: 1.4,
                outline: 'none',
                fontFamily: 'var(--font-body)',
                height: 38,
              }}
            />
          </div>
        </div>

        <div>
          <label className="form-label" style={{ fontSize: 12, display: 'block', marginBottom: 4, color: 'var(--text-secondary)' }}>
            Tax regime
          </label>
          <select
            className="form-select"
            value={regimeFilter}
            onChange={(e) => setRegimeFilter(e.target.value)}
            style={{ background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-subtle)', borderRadius: 0, padding: '0 32px 0 0', height: 38, lineHeight: 1.4, fontSize: 13.5 }}
          >
            <option value="ALL">All Regimes</option>
            <option value="NEW">New Tax Regime</option>
            <option value="OLD">Old Tax Regime</option>
          </select>
        </div>

        <div>
          <label className="form-label" style={{ fontSize: 12, display: 'block', marginBottom: 4, color: 'var(--text-secondary)' }}>
            Status
          </label>
          <select
            className="form-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-subtle)', borderRadius: 0, padding: '0 32px 0 0', height: 38, lineHeight: 1.4, fontSize: 13.5 }}
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Borderless Ledger Table */}
      {loading ? (
        <div className="loading-page" style={{ minHeight: 300 }}>
          <div className="spinner" style={{ width: 32, height: 32 }} />
          <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 10 }}>Loading employees...</p>
        </div>
      ) : filteredEmployees.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Users size={28} /></div>
          <div className="empty-title">No employees found</div>
          <p className="empty-desc">
            {search || regimeFilter !== 'ALL' || statusFilter !== 'ALL'
              ? 'Try adjusting your search query or filters.'
              : 'Add your first employee to get started.'}
          </p>
        </div>
      ) : (
        <div>
          <div style={{
            padding: '8px 4px 10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 12.5,
            color: 'var(--text-muted)',
          }}>
            <span>Showing <strong>{filteredEmployees.length}</strong> employee records</span>
            {selectedClientId !== 'all' && (
              <span className="badge badge-sm badge-accent">Filtered by Client</span>
            )}
          </div>
          <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
            <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Organization</th>
                  <th>Roll no</th>
                  <th>Role &amp; dept</th>
                  <th style={{ textAlign: 'right' }}>Annual CTC</th>
                  <th style={{ textAlign: 'center' }}>Regime</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => {
                  const latestCtc = emp.salary_histories?.[0]?.annual_ctc || emp.annual_ctc;
                  return (
                    <tr
                      key={emp.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => navigate(`/employees/${emp.id}`)}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 30,
                            height: 30,
                            borderRadius: '50%',
                            background: 'var(--accent-dim)',
                            color: 'var(--accent-light)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                            fontWeight: 600,
                            flexShrink: 0,
                          }}>
                            {emp.name?.[0]?.toUpperCase() || 'E'}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>{emp.name}</div>
                            {emp.email && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{emp.email}</div>}
                          </div>
                        </div>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{
                            padding: '4px 8px',
                            height: 'auto',
                            fontSize: 12.5,
                            color: 'var(--text-primary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                          onClick={() => navigate(`/clients/${emp.client_id}`)}
                        >
                          <Building2 size={12} style={{ color: 'var(--accent-light)' }} />
                          {emp.client_name}
                        </button>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        {emp.roll_no}
                      </td>
                      <td>
                        <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{emp.designation || '—'}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{emp.department || '—'}</div>
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 600 }}>
                        {latestCtc ? `₹${fmt(latestCtc)}` : '—'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="badge badge-muted" style={{ fontSize: 11 }}>
                          {emp.tax_regime || 'NEW'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className={`badge ${emp.status === 'ACTIVE' ? 'badge-success' : 'badge-warning'}`}>
                          {emp.status === 'ACTIVE' ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                          {emp.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => navigate(`/employees/${emp.id}/revise`)}
                          >
                            Revise CTC
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => navigate(`/employees/${emp.id}`)}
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
      )}
    </div>
  );
}
