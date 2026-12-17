import { useInactivityLogout } from '../hooks/useInactivityLogout';
import { useState, useContext, useEffect, useMemo, useRef } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useClient } from '../context/ClientContext';
import { FeatureContext } from '../context/FeatureContext';
import {
  LayoutDashboard, Building2, Users, LogOut, ChevronRight, Shield,
  X, Settings, Play, FileUp, FileSpreadsheet, Lock, Menu, Briefcase, Landmark,
  Search, CornerDownLeft
} from 'lucide-react';
import toast from 'react-hot-toast';
import ThemeSelector from './ThemeSelector';
import ChangePasswordModal from './ChangePasswordModal';
import BrandLogo from './BrandLogo';

const DEFAULT_IS_ENABLED = () => true;

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', exact: true },
  { to: '/clients', icon: Building2, label: 'Clients' },
  { to: '/employees', icon: Users, label: 'Employees' },
  { to: '/payroll', icon: Play, label: 'Payroll Hub' },
  { to: '/reports', icon: FileSpreadsheet, label: 'Pay Register & Reports', feature: 'compliance_reports' },
  { to: '/settings', icon: Settings, label: 'Settings' },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { selectedClient, clearClient, clients = [], selectClient } = useClient();
  const featureCtx = useContext(FeatureContext);
  const isEnabled = featureCtx?.isEnabled || DEFAULT_IS_ENABLED;
  const platform = featureCtx?.platform || { platform_name: 'Ploy.pe', platform_logo_url: null };
  const navigate = useNavigate();

  const [showChangePassModal, setShowChangePassModal] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdIndex, setCmdIndex] = useState(0);
  const cmdInputRef = useRef(null);

  // Auto-logout after 30 minutes of inactivity
  useInactivityLogout(logout, navigate);

  // Global Cmd+K / Ctrl+K shortcut for Quick Jump palette
  useEffect(() => {
    function handleKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => {
          const next = !prev;
          if (next) {
            setCmdQuery('');
            setCmdIndex(0);
          }
          return next;
        });
      } else if (e.key === 'Escape' && cmdOpen) {
        setCmdOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cmdOpen]);

  useEffect(() => {
    if (cmdOpen) {
      requestAnimationFrame(() => cmdInputRef.current?.focus());
    }
  }, [cmdOpen]);

  const cmdItems = useMemo(() => {
    const items = [];
    if (user?.role === 'EMPLOYEE') {
      if (isEnabled('ess_portal')) {
        items.push({ id: 'page-ess', group: 'Pages', label: 'My Self-Service Portal', hint: '/ess', to: '/ess' });
      }
      items.push({ id: 'page-settings', group: 'Pages', label: 'Settings', hint: '/settings', to: '/settings' });
    } else {
      items.push(
        { id: 'page-dashboard', group: 'Pages', label: 'Dashboard', hint: 'Command Center', to: '/dashboard' },
        { id: 'page-clients', group: 'Pages', label: 'Clients', hint: 'Directory', to: '/clients' },
        { id: 'page-employees', group: 'Pages', label: 'Employees', hint: 'Global Roster', to: '/employees' },
        { id: 'page-payroll', group: 'Pages', label: 'Payroll Hub', hint: 'Cycle Runs', to: '/payroll' },
      );
      if (isEnabled('compliance_reports')) {
        items.push({ id: 'page-reports', group: 'Pages', label: 'Pay Register & Reports', hint: 'Exports', to: '/reports' });
      }
      if (user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN') {
        items.push({ id: 'page-admin', group: 'Pages', label: 'Admin Panel', hint: 'Governance', to: '/admin' });
      }
      items.push({ id: 'page-settings', group: 'Pages', label: 'Settings', hint: 'Account & Theme', to: '/settings' });

      if (selectedClient) {
        const cid = selectedClient.id;
        items.push(
          { id: 'sc-setup', group: `Active Client · ${selectedClient.name}`, label: 'Setup & Statutory', hint: 'Overview', to: `/clients/${cid}` },
          { id: 'sc-ctc', group: `Active Client · ${selectedClient.name}`, label: 'CTC Structure', hint: 'Templates', to: `/clients/${cid}/structure` },
          { id: 'sc-emp', group: `Active Client · ${selectedClient.name}`, label: 'Client Employees', hint: 'Roster', to: `/clients/${cid}/employees` },
          { id: 'sc-payroll', group: `Active Client · ${selectedClient.name}`, label: 'Payroll Runs', hint: 'History & Run', to: `/clients/${cid}/payroll` },
        );
        if (isEnabled('hr_operations') || isEnabled('onboarding_kyc')) {
          items.push({ id: 'sc-hr', group: `Active Client · ${selectedClient.name}`, label: 'HR Operations', hint: 'Leave & KYC', to: `/clients/${cid}/hr` });
        }
        if (isEnabled('tax_claims_bank')) {
          items.push({ id: 'sc-ops', group: `Active Client · ${selectedClient.name}`, label: 'Tax, Claims & Bank Suite', hint: 'Disbursals', to: `/clients/${cid}/operations` });
        }
      }

      (clients || []).forEach((client) => {
        items.push({
          id: `client-${client.id}`,
          group: 'Client Entities',
          label: client.name,
          hint: client.state || 'Client',
          to: `/clients/${client.id}`,
          client,
        });
      });
    }

    const q = cmdQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q))
    );
  }, [user?.role, isEnabled, selectedClient, clients, cmdQuery]);

  function handleCmdSelect(item) {
    if (!item) return;
    if (item.client && selectClient) {
      selectClient(item.client);
    }
    setCmdOpen(false);
    setCmdQuery('');
    navigate(item.to);
  }

  function handleCmdInputKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCmdIndex((prev) => (cmdItems.length ? (prev + 1) % cmdItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCmdIndex((prev) => (cmdItems.length ? (prev - 1 + cmdItems.length) % cmdItems.length : 0));
    } else if (e.key === 'Enter' && cmdItems.length > 0) {
      e.preventDefault();
      handleCmdSelect(cmdItems[Math.min(cmdIndex, cmdItems.length - 1)]);
    }
  }

  async function handleLogout() {
    await logout();
    toast.success('Logged out.');
    navigate('/login');
  }

  function handleNavClick() {
    setMobileSidebarOpen(false);
  }

  return (
    <div className="app-shell">
      {/* ── Mobile Backdrop Overlay ────────────────────────── */}
      {mobileSidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* ── Sidebar ──────────────────────────────────────── */}
      <aside className={`sidebar ${mobileSidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-logo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 18px' }}>
          <BrandLogo
            size={32}
            logoUrl={platform.platform_logo_url}
            brandName={platform.platform_name}
          />
          <button
            className="mobile-close-sidebar-btn"
            onClick={() => setMobileSidebarOpen(false)}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: 4,
            }}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <span className="nav-section-label">Navigation</span>

          {user?.role === 'EMPLOYEE' ? (
            <>
              {isEnabled('ess_portal') && (
                <NavLink
                  to="/ess"
                  onClick={handleNavClick}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <LayoutDashboard className="nav-icon" size={18} />
                  My Self-Service Portal
                </NavLink>
              )}
              <NavLink
                to="/settings"
                onClick={handleNavClick}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Settings className="nav-icon" size={18} />
                Settings
              </NavLink>
            </>
          ) : (
            <>
              {(user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN') && (
                <NavLink
                  to="/admin"
                  onClick={handleNavClick}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <Shield className="nav-icon" size={18} />
                  Admin Panel
                </NavLink>
              )}

              {navItems
                .filter((item) => !item.feature || isEnabled(item.feature))
                .map(({ to, icon: Icon, label, exact }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={exact}
                    onClick={handleNavClick}
                    className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                  >
                    <Icon className="nav-icon" size={18} />
                    {label}
                  </NavLink>
                ))}
            </>
          )}

          {selectedClient && user?.role !== 'EMPLOYEE' && (
            <>
              <span className="nav-section-label" style={{ marginTop: 8 }}>
                Active Client
              </span>
              <NavLink
                to={`/clients/${selectedClient.id}`}
                end
                onClick={handleNavClick}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Settings className="nav-icon" size={18} />
                Setup & Statutory
              </NavLink>
              <NavLink
                to={`/clients/${selectedClient.id}/structure`}
                onClick={handleNavClick}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <ChevronRight className="nav-icon" size={18} />
                CTC Structure
              </NavLink>
              <NavLink
                to={`/clients/${selectedClient.id}/employees`}
                onClick={handleNavClick}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Users className="nav-icon" size={18} />
                Employees
              </NavLink>
              {(isEnabled('hr_operations') || isEnabled('onboarding_kyc')) && (
                <NavLink
                  to={`/clients/${selectedClient.id}/hr`}
                  onClick={handleNavClick}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <Briefcase className="nav-icon" size={18} />
                  HR Operations
                </NavLink>
              )}
              {isEnabled('tax_claims_bank') && (
                <NavLink
                  to={`/clients/${selectedClient.id}/operations`}
                  onClick={handleNavClick}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <Landmark className="nav-icon" size={18} />
                  Tax, Claims & Bank Suite
                </NavLink>
              )}
              <NavLink
                to={`/clients/${selectedClient.id}/payroll`}
                onClick={handleNavClick}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                <Play className="nav-icon" size={18} />
                Payroll Runs
              </NavLink>
              {isEnabled('bulk_import') && (
                <NavLink
                  to={`/clients/${selectedClient.id}/employees/import`}
                  onClick={handleNavClick}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <FileUp className="nav-icon" size={18} />
                  Bulk Import
                </NavLink>
              )}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-elevated)',
              marginBottom: 8,
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: 'var(--accent-dim)',
                color: 'var(--accent-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 13,
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {user?.name?.[0]?.toUpperCase() || 'A'}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', truncate: true }}>
                {user?.name}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {user?.role?.replace('_', ' ')}
              </div>
            </div>
            <button
              className="btn btn-icon btn-ghost btn-icon-sm"
              onClick={() => setShowChangePassModal(true)}
              data-tooltip="Change Password"
            >
              <Lock size={14} />
            </button>
            <button
              className="btn btn-icon btn-ghost btn-icon-sm"
              onClick={handleLogout}
              data-tooltip="Logout"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main ─────────────────────────────────────────── */}
      <div className="main-content">
        <header className="topbar">
          <button
            className="topbar-mobile-toggle"
            onClick={() => setMobileSidebarOpen((prev) => !prev)}
            aria-label="Toggle navigation drawer"
          >
            <Menu size={20} />
          </button>

          <div className="topbar-breadcrumb">
            {selectedClient ? (
              <>
                <span style={{ color: 'var(--text-muted)' }}>Client:</span>
                <span style={{ color: 'var(--accent-light)', fontWeight: 600 }}>
                  {selectedClient.name}
                </span>
              </>
            ) : (
              <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)' }}>
                Command Center
              </span>
            )}
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="cmd-k-trigger"
              onClick={() => {
                setCmdQuery('');
                setCmdIndex(0);
                setCmdOpen(true);
              }}
              aria-label="Quick Jump"
              title="Quick Jump (Cmd+K)"
            >
              <Search size={13} />
              <span>Quick Jump</span>
              <kbd className="cmd-k-kbd">⌘K</kbd>
            </button>
            <ThemeSelector />
            {selectedClient && (
              <div className="client-banner">
                {selectedClient.logo_url ? (
                  <img
                    src={selectedClient.logo_url}
                    alt={selectedClient.name}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 4,
                      objectFit: 'contain',
                      background: '#ffffff',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    className="client-banner-dot"
                    style={{
                      background: selectedClient.brand_color || 'var(--accent)',
                      width: 16,
                      height: 16,
                      borderRadius: 4,
                      color: '#ffffff',
                      fontSize: 10,
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {selectedClient.name?.[0]?.toUpperCase() || 'C'}
                  </div>
                )}
                <span style={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {selectedClient.name}
                </span>
                <button
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--text-muted)',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                  onClick={clearClient}
                  data-tooltip="Switch client"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>

      {/* Change Password Modal */}
      {showChangePassModal && (
        <ChangePasswordModal
          isOpen={showChangePassModal}
          onClose={() => setShowChangePassModal(false)}
        />
      )}

      {/* Quick Jump Command Palette (Cmd+K) */}
      {cmdOpen && (
        <div
          className="cmd-palette-overlay"
          onClick={() => setCmdOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Quick Jump Command Palette"
        >
          <div className="cmd-palette" onClick={(e) => e.stopPropagation()}>
            <div className="cmd-palette-header">
              <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <input
                ref={cmdInputRef}
                type="text"
                className="cmd-palette-input"
                placeholder="Jump to a client entity, payroll run, or workspace..."
                value={cmdQuery}
                onChange={(e) => {
                  setCmdQuery(e.target.value);
                  setCmdIndex(0);
                }}
                onKeyDown={handleCmdInputKeyDown}
              />
              <button
                type="button"
                className="btn btn-ghost btn-icon-sm"
                onClick={() => setCmdOpen(false)}
                aria-label="Close Quick Jump"
              >
                <X size={15} />
              </button>
            </div>
            <div className="cmd-palette-list">
              {cmdItems.length === 0 ? (
                <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  No matching pages or client entities.
                </div>
              ) : (
                cmdItems.map((item, idx) => {
                  const showGroup = idx === 0 || cmdItems[idx - 1].group !== item.group;
                  const isActive = idx === cmdIndex;
                  return (
                    <div key={item.id}>
                      {showGroup && <div className="cmd-palette-group-label">{item.group}</div>}
                      <button
                        type="button"
                        className={`cmd-palette-item ${isActive ? 'selected' : ''}`}
                        onMouseEnter={() => setCmdIndex(idx)}
                        onClick={() => handleCmdSelect(item)}
                      >
                        <span style={{ fontWeight: 500 }}>{item.label}</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                          <span>{item.hint}</span>
                          {isActive && <CornerDownLeft size={12} />}
                        </span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
