import { useState, useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useFeatures } from '../context/FeatureContext';
import { FEATURE_DEFINITIONS, DEFAULT_FEATURE_FLAGS } from '../utils/features';
import { compressBrandImage } from '../utils/imageUpload';
import api from '../services/api';
import toast from 'react-hot-toast';
import {
  Shield, Users, Building2, Activity, UserPlus, CheckCircle2,
  XCircle, Clock, DollarSign, FileSpreadsheet, Lock, RefreshCw, X,
  KeyRound, Eye, EyeOff, Sliders, Upload, Save, Search
} from 'lucide-react';

export default function AdminPage() {
  const { user } = useAuth();
  const { refreshFeatures } = useFeatures();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'users' | 'audit' | 'leads' | 'features'

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [usersList, setUsersList] = useState([]);
  const [clientsList, setClientsList] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [leadsList, setLeadsList] = useState([]);

  // Features & Branding state
  const [systemConfig, setSystemConfig] = useState({
    platform_name: 'Ploy.pe',
    platform_logo_url: '',
    feature_flags: { ...DEFAULT_FEATURE_FLAGS },
  });
  const [savingSystemConfig, setSavingSystemConfig] = useState(false);
  const [clientFeatureSearch, setClientFeatureSearch] = useState('');
  const [updatingClientKey, setUpdatingClientKey] = useState(null);

  // Create User Modal state
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [createUserForm, setCreateUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'ADMIN',
    employee_id: '',
  });
  const [creatingUser, setCreatingUser] = useState(false);

  // Reset Password Modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [resetForm, setResetForm] = useState({ newPassword: '', confirmPassword: '' });
  const [resettingPassword, setResettingPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Assign Clients Modal state
  const [showAssignClientsModal, setShowAssignClientsModal] = useState(false);
  const [assignTargetUser, setAssignTargetUser] = useState(null);
  const [selectedClientIds, setSelectedClientIds] = useState([]);
  const [savingClientAccess, setSavingClientAccess] = useState(false);

  const isAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

  useEffect(() => {
    if (isAdmin) {
      loadAllData();
    }
  }, [isAdmin]);

  if (user && !isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  async function loadAllData() {
    setLoading(true);
    try {
      const [statsRes, usersRes, clientsRes, auditRes, leadsRes, sysCfgRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/users'),
        api.get('/admin/clients-summary'),
        api.get('/admin/audit-logs'),
        api.get('/leads/admin'),
        api.get('/admin/system-config').catch(() => ({ data: { data: null } })),
      ]);
      setStats(statsRes.data?.data || {});
      setUsersList(Array.isArray(usersRes.data?.data) ? usersRes.data.data : []);
      setClientsList(Array.isArray(clientsRes.data?.data) ? clientsRes.data.data : []);
      setAuditLogs(Array.isArray(auditRes.data?.data) ? auditRes.data.data : []);
      setLeadsList(Array.isArray(leadsRes.data?.data) ? leadsRes.data.data : []);
      const cfg = sysCfgRes.data?.data;
      if (cfg && typeof cfg === 'object' && !Array.isArray(cfg)) {
        setSystemConfig({
          platform_name: cfg.platform_name || 'Ploy.pe',
          platform_logo_url: cfg.platform_logo_url || '',
          feature_flags: { ...DEFAULT_FEATURE_FLAGS, ...(cfg.feature_flags || {}) },
        });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load admin data.');
    } finally {
      setLoading(false);
    }
  }

  
  async function handleUpdateLeadStatus(leadId, newStatus) {
    try {
      await api.patch(`/leads/admin/${leadId}`, { status: newStatus });
      toast.success(`Lead marked as ${newStatus}`);
      setLeadsList(prev => prev.map(l => l.id === leadId ? { ...l, status: newStatus } : l));
    } catch (err) {
      toast.error('Failed to update lead status');
    }
  }

  async function handleToggleUserStatus(targetUser) {
    const newStatus = !targetUser.is_active;
    const confirmMsg = newStatus
      ? `Re-activate ${targetUser.name}?`
      : `Suspend ${targetUser.name}? They will not be able to log in.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      await api.patch(`/admin/users/${targetUser.id}`, { is_active: newStatus });
      toast.success(`User ${newStatus ? 'activated' : 'suspended'}.`);
      setUsersList((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, is_active: newStatus } : u))
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update user.');
    }
  }

  async function handleChangeRole(targetUser, newRole) {
    try {
      await api.patch(`/admin/users/${targetUser.id}`, { role: newRole });
      toast.success(`Role updated to ${newRole.replace('_', ' ')}.`);
      setUsersList((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, role: newRole } : u))
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to change role.');
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await api.post('/admin/users', createUserForm);
      toast.success('User account created!');
      setShowAddUserModal(false);
      setCreateUserForm({ name: '', email: '', password: '', role: 'ADMIN' });
      setUsersList((prev) => [res.data.data, ...prev]);
      if (stats) setStats({ ...stats, totalUsers: stats.totalUsers + 1 });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create user.');
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!resetForm.newPassword || resetForm.newPassword.length < 6) {
      return toast.error('New password must be at least 6 characters.');
    }
    if (resetForm.newPassword !== resetForm.confirmPassword) {
      return toast.error('Passwords do not match.');
    }
    setResettingPassword(true);
    try {
      await api.post(`/admin/users/${resetTargetUser.id}/reset-password`, {
        password: resetForm.newPassword,
      });
      toast.success(`Password reset successfully for ${resetTargetUser.email}`);
      setShowResetModal(false);
      setResetTargetUser(null);
      setResetForm({ newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset password.');
    } finally {
      setResettingPassword(false);
    }
  }

  function openAssignClientsModal(targetUser) {
    setAssignTargetUser(targetUser);
    setSelectedClientIds(Array.isArray(targetUser.assigned_client_ids) ? [...targetUser.assigned_client_ids] : []);
    setShowAssignClientsModal(true);
  }

  function toggleClientSelection(clientId) {
    setSelectedClientIds((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]
    );
  }

  async function handleSaveUserClients(e) {
    e.preventDefault();
    if (!assignTargetUser) return;
    setSavingClientAccess(true);
    try {
      const res = await api.put(`/admin/users/${assignTargetUser.id}/clients`, {
        client_ids: selectedClientIds,
      });
      const updatedIds = res.data?.data?.assigned_client_ids ?? selectedClientIds;
      setUsersList((prev) =>
        prev.map((u) => (u.id === assignTargetUser.id ? { ...u, assigned_client_ids: updatedIds } : u))
      );
      toast.success(
        updatedIds.length === 0
          ? `${assignTargetUser.name} now has access to All Clients.`
          : `Assigned ${updatedIds.length} client(s) to ${assignTargetUser.name}.`
      );
      setShowAssignClientsModal(false);
      setAssignTargetUser(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update client access.');
    } finally {
      setSavingClientAccess(false);
    }
  }

  async function handlePlatformLogoUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressBrandImage(file, { maxWidth: 320, maxHeight: 160, maxBytes: 55000 });
      setSystemConfig((prev) => ({ ...prev, platform_logo_url: dataUrl }));
      toast.success('Platform logo ready — click Save Global Config to apply.');
    } catch (err) {
      toast.error(err.message || 'Failed to process logo image');
    }
  }

  async function handleSaveSystemConfig(e) {
    e.preventDefault();
    setSavingSystemConfig(true);
    try {
      const res = await api.patch('/admin/system-config', {
        platform_name: systemConfig.platform_name?.trim() || 'Ploy.pe',
        platform_logo_url: systemConfig.platform_logo_url || null,
        feature_flags: systemConfig.feature_flags,
      });
      const updated = res.data?.data;
      if (updated && typeof updated === 'object') {
        setSystemConfig({
          platform_name: updated.platform_name || 'Ploy.pe',
          platform_logo_url: updated.platform_logo_url || '',
          feature_flags: { ...DEFAULT_FEATURE_FLAGS, ...(updated.feature_flags || {}) },
        });
      }
      await refreshFeatures();
      toast.success('Global branding & feature configuration saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save system configuration.');
    } finally {
      setSavingSystemConfig(false);
    }
  }

  async function handleToggleClientFeature(clientObj, featureKey) {
    const currentFlags = { ...DEFAULT_FEATURE_FLAGS, ...(clientObj.feature_flags || {}) };
    const nextVal = !(currentFlags[featureKey] !== false);
    const lockKey = `${clientObj.id}:${featureKey}`;
    setUpdatingClientKey(lockKey);
    try {
      const res = await api.patch(`/admin/clients/${clientObj.id}/features`, {
        feature_flags: { [featureKey]: nextVal },
      });
      const updatedClient = res.data?.data?.client;
      const updatedFlags = updatedClient?.feature_flags || { ...currentFlags, [featureKey]: nextVal };
      setClientsList((prev) =>
        prev.map((c) => (c.id === clientObj.id ? { ...c, feature_flags: updatedFlags } : c))
      );
      await refreshFeatures();
      toast.success(`${clientObj.name}: updated ${featureKey.replace(/_/g, ' ')}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update client feature.');
    } finally {
      setUpdatingClientKey(null);
    }
  }

  if (loading) {
    return (
      <div className="loading-page">
        <div className="spinner" style={{ width: 32, height: 32 }} />
        <p style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>Loading Admin Center...</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', paddingBottom: 40 }}>
      {/* ── Page Header ───────────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 24,
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <h1 style={{ fontSize: 24, margin: 0 }}>Admin Panel</h1>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                padding: '3px 8px',
                borderRadius: 'var(--radius-sm)',
                background: 'rgba(79, 110, 247, 0.15)',
                color: 'var(--accent-light)',
                letterSpacing: '0.04em',
              }}
            >
              {user?.role?.replace('_', ' ')}
            </span>
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', margin: 0 }}>
            System-wide oversight, user access controls, client distribution, and audit activity.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={loadAllData}
            title="Refresh statistics"
          >
            <RefreshCw size={15} /> Refresh
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setShowAddUserModal(true)}
          >
            <UserPlus size={15} /> Add User
          </button>
        </div>
      </div>

      {/* ── KPI Stats Cards ───────────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 16,
          marginBottom: 28,
        }}
      >
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Total Users</span>
            <Users size={18} color="var(--accent-light)" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)' }}>
            {stats?.totalUsers || 0}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
            Super Admins, Admins & Viewers
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Active Clients</span>
            <Building2 size={18} color="#10b981" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)' }}>
            {stats?.totalClients || 0}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
            Configured client organizations
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Active Employees</span>
            <Users size={18} color="#3b82f6" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)' }}>
            {stats?.totalEmployees || 0}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
            Across all onboarded clients
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Payroll Runs</span>
            <FileSpreadsheet size={18} color="#8b5cf6" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)' }}>
            {stats?.totalPayrollRuns || 0}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
            {stats?.finalizedRuns || 0} finalized · {stats?.draftRuns || 0} in draft
          </div>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Total Net Disbursed</span>
            <DollarSign size={18} color="#f59e0b" />
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)' }}>
            ₹{Number(stats?.totalNetDisbursed || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
            Finalized payrolls to date
          </div>
        </div>
      </div>

      {/* ── Navigation Tabs ───────────────────────────────────────── */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          borderBottom: '1px solid var(--border-subtle)',
          marginBottom: 20,
        }}
      >
        <button
          onClick={() => setActiveTab('overview')}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'overview' ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeTab === 'overview' ? 'var(--text-primary)' : 'var(--text-muted)',
            fontWeight: activeTab === 'overview' ? 600 : 500,
            fontSize: 14,
            padding: '10px 16px',
            cursor: 'pointer',
          }}
        >
          Clients Summary ({clientsList.length})
        </button>

        <button
          onClick={() => setActiveTab('users')}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'users' ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeTab === 'users' ? 'var(--text-primary)' : 'var(--text-muted)',
            fontWeight: activeTab === 'users' ? 600 : 500,
            fontSize: 14,
            padding: '10px 16px',
            cursor: 'pointer',
          }}
        >
          User Management ({usersList.length})
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'audit' ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeTab === 'audit' ? 'var(--text-primary)' : 'var(--text-muted)',
            fontWeight: activeTab === 'audit' ? 600 : 500,
            fontSize: 14,
            padding: '10px 16px',
            cursor: 'pointer',
          }}
        >
          System Audit Feed ({auditLogs.length})
        </button>

        <button
          onClick={() => setActiveTab('leads')}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'leads' ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeTab === 'leads' ? 'var(--text-primary)' : 'var(--text-muted)',
            fontWeight: activeTab === 'leads' ? 600 : 500,
            fontSize: 14,
            padding: '10px 16px',
            cursor: 'pointer',
          }}
        >
          Inbound Leads ({(Array.isArray(leadsList) ? leadsList : []).filter(l => l.status === 'NEW').length} New)
        </button>

        <button
          onClick={() => setActiveTab('features')}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'features' ? '2px solid var(--accent)' : '2px solid transparent',
            color: activeTab === 'features' ? 'var(--text-primary)' : 'var(--text-muted)',
            fontWeight: activeTab === 'features' ? 600 : 500,
            fontSize: 14,
            padding: '10px 16px',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Sliders size={14} /> Features &amp; Branding
        </button>
      </div>

      {/* ── TAB 1: Clients Overview ───────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
            <h2 style={{ fontSize: 16, margin: 0 }}>Client Organizations Overview</h2>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', fontSize: 12 }}>
                  <th style={{ padding: '12px 16px' }}>Client Name</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Employees</th>
                  <th style={{ padding: '12px 16px' }}>CTC Version</th>
                  <th style={{ padding: '12px 16px' }}>Latest Payroll</th>
                  <th style={{ padding: '12px 16px' }}>Total Runs</th>
                </tr>
              </thead>
              <tbody>
                {(Array.isArray(clientsList) ? clientsList : []).map((c) => (
                  <tr key={c.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>
                      <button
                        type="button"
                        onClick={() => navigate(`/clients/${c.id}`)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          color: 'var(--accent-light)',
                          fontWeight: 600,
                          fontSize: 13,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        {c.name}
                      </button>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 12,
                          background: c.is_active ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                          color: c.is_active ? '#10b981' : '#ef4444',
                        }}
                      >
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>{c.employee_count}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <span className="badge">{c.active_structure}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {c.latest_run ? (
                        <span style={{ fontSize: 12 }}>
                          {c.latest_run.month}/{c.latest_run.year}{' '}
                          <span
                            style={{
                              fontSize: 10,
                              padding: '2px 6px',
                              borderRadius: 4,
                              background: c.latest_run.status === 'FINALIZED' ? '#10b98122' : '#f59e0b22',
                              color: c.latest_run.status === 'FINALIZED' ? '#10b981' : '#f59e0b',
                              fontWeight: 600,
                            }}
                          >
                            {c.latest_run.status}
                          </span>
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>No runs yet</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>{c.payroll_runs_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 2: User Management ─────────────────────────────────── */}
      {activeTab === 'users' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <h2 style={{ fontSize: 16, margin: 0 }}>System Users & Role Access</h2>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => setShowAddUserModal(true)}
            >
              <UserPlus size={14} /> Add User
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', fontSize: 12 }}>
                  <th style={{ padding: '12px 16px' }}>Name & Email</th>
                  <th style={{ padding: '12px 16px' }}>Role</th>
                  <th style={{ padding: '12px 16px' }}>Client Access</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Activity (Runs/Revisions)</th>
                  <th style={{ padding: '12px 16px' }}>Created</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(Array.isArray(usersList) ? usersList : []).map((u) => (
                  <tr key={u.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{u.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{u.email}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <select
                        value={u.role}
                        onChange={(e) => handleChangeRole(u, e.target.value)}
                        disabled={u.id === user.id}
                        className="form-input"
                        style={{ padding: '4px 8px', fontSize: 12, width: 'auto' }}
                      >
                        <option value="SUPER_ADMIN">SUPER ADMIN</option>
                        <option value="ADMIN">ADMIN</option>
                        <option value="VIEWER">VIEWER</option>
                        <option value="EMPLOYEE">EMPLOYEE</option>
                      </select>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      {u.role === 'EMPLOYEE' ? (
                        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>ESS Only</span>
                      ) : u.role === 'SUPER_ADMIN' || !(u.assigned_client_ids?.length > 0) ? (
                        <span className="badge badge-success">All Clients</span>
                      ) : (
                        <span className="badge badge-accent">
                          {u.assigned_client_ids.length} {u.assigned_client_ids.length === 1 ? 'Client' : 'Clients'}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 12,
                          background: u.is_active ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                          color: u.is_active ? '#10b981' : '#ef4444',
                        }}
                      >
                        {u.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: 12 }}>
                      {u._count?.payroll_runs || 0} runs · {u._count?.salary_changes || 0} revisions
                    </td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: 12 }}>
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                        {(u.role === 'ADMIN' || u.role === 'VIEWER') && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openAssignClientsModal(u)}
                            style={{ fontSize: 11, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                            title="Restrict or assign specific client organizations"
                          >
                            <Building2 size={12} /> Assign Clients
                          </button>
                        )}
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setResetTargetUser(u);
                            setResetForm({ newPassword: '', confirmPassword: '' });
                            setShowResetModal(true);
                          }}
                          style={{ fontSize: 11, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 4 }}
                          title="Reset user credentials"
                        >
                          <KeyRound size={12} /> Reset Password
                        </button>
                        {u.id !== user.id && (
                          <button
                            className={`btn btn-sm ${u.is_active ? 'btn-danger' : 'btn-secondary'}`}
                            onClick={() => handleToggleUserStatus(u)}
                            style={{ fontSize: 11, padding: '4px 10px' }}
                          >
                            {u.is_active ? 'Suspend' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 3: System Audit Feed ──────────────────────────────── */}
      {activeTab === 'audit' && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Audit Trail & Security Activity</h2>
          {auditLogs.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>No audit records found.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {(Array.isArray(auditLogs) ? auditLogs : []).map((log) => (
                <div
                  key={log.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      background: log.type === 'PAYROLL_RUN' ? 'rgba(79, 110, 247, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                      color: log.type === 'PAYROLL_RUN' ? 'var(--accent-light)' : '#10b981',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {log.type === 'PAYROLL_RUN' ? <FileSpreadsheet size={16} /> : <DollarSign size={16} />}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {log.title}
                      </span>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {log.description}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--accent-light)', marginTop: 4 }}>
                      By: <strong>{log.user}</strong> {log.userEmail && `(${log.userEmail})`}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      
      {/* ── TAB 4: Inbound Leads ─────────────────────────────────── */}
      {activeTab === 'leads' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: 16, margin: 0 }}>Website Inbound Leads & Callback Queue</h2>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{leadsList.length} total inquiries</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', fontSize: 12 }}>
                  <th style={{ padding: '12px 16px' }}>Prospect Name</th>
                  <th style={{ padding: '12px 16px' }}>Company</th>
                  <th style={{ padding: '12px 16px' }}>Contact Phone / Email</th>
                  <th style={{ padding: '12px 16px' }}>Team Size</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Received</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {!Array.isArray(leadsList) || leadsList.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                      No incoming leads yet.
                    </td>
                  </tr>
                ) : (
                  leadsList.map((lead) => (
                    <tr key={lead.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                      <td style={{ padding: '12px 16px', fontWeight: 600 }}>{lead.name}</td>
                      <td style={{ padding: '12px 16px' }}>{lead.company_name}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <div><a href={`tel:${lead.phone}`} style={{ color: 'var(--accent-light)', textDecoration: 'none', fontWeight: 600 }}>{lead.phone}</a></div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{lead.email}</div>
                      </td>
                      <td style={{ padding: '12px 16px' }}>{lead.team_size}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: 12,
                            background: lead.status === 'NEW' ? 'rgba(234, 179, 8, 0.15)' : lead.status === 'CONTACTED' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                            color: lead.status === 'NEW' ? '#eab308' : lead.status === 'CONTACTED' ? '#3b82f6' : '#10b981',
                          }}
                        >
                          {lead.status}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-muted)' }}>
                        {new Date(lead.created_at).toLocaleString()}
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <select
                          value={lead.status}
                          onChange={(e) => handleUpdateLeadStatus(lead.id, e.target.value)}
                          className="form-input"
                          style={{ padding: '4px 8px', fontSize: 11, width: 'auto' }}
                        >
                          <option value="NEW">NEW</option>
                          <option value="CONTACTED">CONTACTED</option>
                          <option value="CONVERTED">CONVERTED</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 5: Features & Branding ─────────────────────────────── */}
      {activeTab === 'features' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Platform Branding & Global Module Switches */}
          <form onSubmit={handleSaveSystemConfig} className="card" style={{ padding: 22 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ fontSize: 16, margin: 0 }}>Platform Branding &amp; Global Module Switches</h2>
                <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '4px 0 0' }}>
                  Configure portal-wide branding and master feature kill-switches. Disabling a module globally overrides all clients.
                </p>
              </div>
              {user?.role !== 'SUPER_ADMIN' ? (
                <span className="badge badge-warning" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Lock size={12} /> Read-Only (Super Admin Only)
                </span>
              ) : (
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingSystemConfig}>
                  <Save size={14} /> {savingSystemConfig ? 'Saving...' : 'Save Global Config'}
                </button>
              )}
            </div>

            <div className="form-grid" style={{ marginBottom: 20 }}>
              <div className="form-group">
                <label className="form-label">Platform Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={systemConfig.platform_name}
                  disabled={user?.role !== 'SUPER_ADMIN'}
                  onChange={(e) => setSystemConfig((prev) => ({ ...prev, platform_name: e.target.value }))}
                  placeholder="Ploy.pe"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Platform Logo</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  {systemConfig.platform_logo_url ? (
                    <img
                      src={systemConfig.platform_logo_url}
                      alt="Platform logo preview"
                      style={{
                        height: 38,
                        maxWidth: 140,
                        objectFit: 'contain',
                        background: '#ffffff',
                        padding: 4,
                        borderRadius: 6,
                        border: '1px solid var(--border-subtle)',
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Default Ploy.pe Logo</span>
                  )}
                  {user?.role === 'SUPER_ADMIN' && (
                    <>
                      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} /> Upload Logo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          style={{ display: 'none' }}
                          onChange={handlePlatformLogoUpload}
                        />
                      </label>
                      {systemConfig.platform_logo_url && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setSystemConfig((prev) => ({ ...prev, platform_logo_url: '' }))}
                        >
                          Reset to Default
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              {FEATURE_DEFINITIONS.map((feat) => {
                const enabled = systemConfig.feature_flags?.[feat.key] !== false;
                return (
                  <label
                    key={feat.key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                      padding: '12px 14px',
                      borderRadius: 8,
                      background: 'var(--bg-elevated)',
                      border: `1px solid ${enabled ? 'var(--border-subtle)' : 'rgba(239, 68, 68, 0.35)'}`,
                      cursor: user?.role === 'SUPER_ADMIN' ? 'pointer' : 'not-allowed',
                      opacity: user?.role === 'SUPER_ADMIN' ? 1 : 0.78,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)' }}>
                        {feat.label}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.4 }}>
                        {feat.description}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      aria-label={`Global ${feat.label}`}
                      checked={enabled}
                      disabled={user?.role !== 'SUPER_ADMIN'}
                      onChange={(e) =>
                        setSystemConfig((prev) => ({
                          ...prev,
                          feature_flags: {
                            ...prev.feature_flags,
                            [feat.key]: e.target.checked,
                          },
                        }))
                      }
                      style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
                    />
                  </label>
                );
              })}
            </div>
          </form>

          {/* Per-Client Feature Controls Matrix */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <h2 style={{ fontSize: 16, margin: 0 }}>Per-Client Feature Controls</h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '3px 0 0' }}>
                  Enable or disable specific modules per client organization. Changes take effect immediately.
                </p>
              </div>
              <div style={{ position: 'relative', minWidth: 220 }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Filter clients..."
                  value={clientFeatureSearch}
                  onChange={(e) => setClientFeatureSearch(e.target.value)}
                  style={{ paddingLeft: 32, fontSize: 12.5 }}
                />
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', fontSize: 11.5 }}>
                    <th style={{ padding: '12px 16px' }}>Client Organization</th>
                    {FEATURE_DEFINITIONS.map((f) => (
                      <th key={f.key} style={{ padding: '12px 12px', textAlign: 'center' }}>
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(Array.isArray(clientsList) ? clientsList : [])
                    .filter((c) => !clientFeatureSearch.trim() || c.name.toLowerCase().includes(clientFeatureSearch.toLowerCase()))
                    .map((c) => (
                      <tr key={c.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                        <td style={{ padding: '12px 16px', fontWeight: 600 }}>{c.name}</td>
                        {FEATURE_DEFINITIONS.map((f) => {
                          const globalEnabled = systemConfig.feature_flags?.[f.key] !== false;
                          const clientEnabled = (c.feature_flags || {})[f.key] !== false;
                          const effective = globalEnabled && clientEnabled;
                          const isSavingCell = updatingClientKey === `${c.id}:${f.key}`;

                          return (
                            <td key={f.key} style={{ padding: '10px 12px', textAlign: 'center' }}>
                              <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                                <button
                                  type="button"
                                  disabled={isSavingCell}
                                  aria-label={`${c.name} ${f.label}`}
                                  aria-pressed={effective}
                                  onClick={() => handleToggleClientFeature(c, f.key)}
                                  className={`btn btn-sm ${effective ? 'btn-primary' : 'btn-secondary'}`}
                                  style={{
                                    padding: '4px 10px',
                                    fontSize: 11,
                                    minWidth: 52,
                                    opacity: !globalEnabled ? 0.55 : 1,
                                  }}
                                >
                                  {isSavingCell ? '...' : clientEnabled ? 'ON' : 'OFF'}
                                </button>
                                {!globalEnabled && (
                                  <span style={{ fontSize: 9.5, fontWeight: 700, color: '#ef4444' }}>
                                    Disabled Globally
                                  </span>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── Create User Modal ─────────────────────────────────────── */}
      {showAddUserModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 20,
          }}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 440, padding: 24, position: 'relative' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <h2 style={{ fontSize: 18, margin: 0 }}>Add New User Account</h2>
              <button
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                onClick={() => setShowAddUserModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label">Full Name <span className="required">*</span></label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Sarah Jenkins"
                  value={createUserForm.name}
                  onChange={(e) => setCreateUserForm({ ...createUserForm, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Email Address <span className="required">*</span></label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="name@company.com"
                  value={createUserForm.email}
                  onChange={(e) => setCreateUserForm({ ...createUserForm, email: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Initial Password <span className="required">*</span></label>
                <input
                  type="password"
                  className="form-input"
                  placeholder="••••••••"
                  value={createUserForm.password}
                  onChange={(e) => setCreateUserForm({ ...createUserForm, password: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Role Assignment <span className="required">*</span></label>
                <select
                  className="form-input"
                  value={createUserForm.role}
                  onChange={(e) => setCreateUserForm({ ...createUserForm, role: e.target.value })}
                >
                  <option value="ADMIN">ADMIN (Manage payroll & clients)</option>
                  <option value="VIEWER">VIEWER (Read-only access)</option>
                  <option value="EMPLOYEE">EMPLOYEE (Self-Service Portal)</option>
                  {user?.role === 'SUPER_ADMIN' && (
                    <option value="SUPER_ADMIN">SUPER ADMIN (Full system access)</option>
                  )}
                </select>
              </div>

              {createUserForm.role === 'EMPLOYEE' && (
                <div className="form-group">
                  <label className="form-label">Linked Employee UUID <span className="required">*</span></label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Paste Employee UUID from Employee Profile URL"
                    value={createUserForm.employee_id}
                    onChange={(e) => setCreateUserForm({ ...createUserForm, employee_id: e.target.value })}
                    required
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowAddUserModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={creatingUser}
                >
                  {creatingUser ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Reset User Password ───────────────────────────────── */}
      {showResetModal && resetTargetUser && (
        <div className="modal-overlay" onClick={() => setShowResetModal(false)}>
          <div
            className="modal"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-xl, 16px)',
              boxShadow: '0 20px 45px rgba(0, 0, 0, 0.35)',
              padding: '24px 28px',
              maxWidth: 480,
              width: '100%',
              color: 'var(--text-primary)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: 'var(--accent-dim)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <KeyRound size={18} />
                </div>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 900, color: 'var(--text-primary)' }}>
                    Reset User Password
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Update authentication credentials directly
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowResetModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Target User Info Banner */}
            <div
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 8,
                padding: '12px 14px',
                marginBottom: 18,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Account to Reset
              </div>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)', marginTop: 2 }}>
                {resetTargetUser.name || 'User'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--accent-light, var(--text-secondary))', fontFamily: 'monospace' }}>
                {resetTargetUser.email} · {resetTargetUser.role}
              </div>
            </div>

            <form onSubmit={handleResetPassword}>
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  New Password <span className="required">*</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    className="form-input"
                    placeholder="Min. 6 characters"
                    value={resetForm.newPassword}
                    onChange={(e) => setResetForm({ ...resetForm, newPassword: e.target.value })}
                    required
                    style={{ paddingRight: 40 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      padding: 0,
                    }}
                  >
                    {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 20 }}>
                <label className="form-label" style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  Confirm New Password <span className="required">*</span>
                </label>
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Re-enter new password"
                  value={resetForm.confirmPassword}
                  onChange={(e) => setResetForm({ ...resetForm, confirmPassword: e.target.value })}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowResetModal(false)}
                  disabled={resettingPassword}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={resettingPassword}
                >
                  {resettingPassword ? 'Updating...' : 'Save New Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Assign Clients to ADMIN / VIEWER ───────────────────── */}
      {showAssignClientsModal && assignTargetUser && (
        <div className="modal-overlay" onClick={() => setShowAssignClientsModal(false)}>
          <div
            className="modal"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-xl, 16px)',
              boxShadow: '0 20px 45px rgba(0, 0, 0, 0.35)',
              padding: '24px 28px',
              maxWidth: 500,
              width: '100%',
              color: 'var(--text-primary)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 900, margin: 0 }}>Assign Clients</h3>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {assignTargetUser.name} ({assignTargetUser.role}) — leave none selected to grant access to All Clients
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAssignClientsModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveUserClients}>
              <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                {(Array.isArray(clientsList) ? clientsList : []).length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No active client organizations available.</div>
                ) : (
                  clientsList.map((c) => {
                    const checked = selectedClientIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          borderRadius: 8,
                          background: 'var(--bg-elevated)',
                          border: `1px solid ${checked ? 'var(--accent)' : 'var(--border-subtle)'}`,
                          cursor: 'pointer',
                          fontSize: 13,
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleClientSelection(c.id)}
                          />
                          <strong>{c.name}</strong>
                        </span>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {c.state || 'India'}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setSelectedClientIds([])}
                >
                  Clear (All Clients)
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowAssignClientsModal(false)}
                    disabled={savingClientAccess}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={savingClientAccess}
                  >
                    {savingClientAccess ? 'Saving...' : 'Save Client Access'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
