import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useClient } from '../context/ClientContext';
import { useFeatures } from '../context/FeatureContext';
import { compressBrandImage } from '../utils/imageUpload';
import {
  CheckCircle, XCircle, ChevronRight, Settings, Save, Users, GitBranch, Trash2, AlertTriangle, Briefcase, Upload, X
} from 'lucide-react';
import toast from 'react-hot-toast';
import DeleteClientModal from '../components/DeleteClientModal';

const PRORATION_OPTIONS = [
  { value: 'CALENDAR', label: 'Calendar Days', desc: 'Salary ÷ total days in month' },
  { value: 'FIXED_26', label: 'Fixed 26 Days', desc: 'Salary ÷ 26 working days' },
  { value: 'FIXED_30', label: 'Fixed 30 Days', desc: 'Salary ÷ 30 days' },
];

export default function ClientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { selectClient, selectedClient, clearClient } = useClient();
  const { isEnabled } = useFeatures();
  const [client, setClient] = useState(null);
  const [readiness, setReadiness] = useState(null);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  async function fetchData() {
    try {
      const [cR, rR] = await Promise.all([
        api.get(`/clients/${id}`),
        api.get(`/clients/${id}/readiness`),
      ]);
      const c = cR.data.data;
      setClient(c);
      setReadiness(rR.data.data);
      setForm({
        name: c.name || '',
        registration_no: c.registration_no || '',
        pan: c.pan || '',
        tan: c.tan || '',
        pf_code: c.pf_code || '',
        esic_code: c.esic_code || '',
        address: c.address || '',
        state: c.state || '',
        bank_name: c.bank_name || '',
        bank_account_no: c.bank_account_no || '',
        bank_ifsc: c.bank_ifsc || '',
        proration_rule: c.proration_rule || '',
        pf_on_actual: c.pf_on_actual ?? null,
        esi_auto_apply: c.esi_auto_apply ?? null,
        pt_enabled: Boolean(c.pt_enabled),
        lwf_enabled: Boolean(c.lwf_enabled),
        tds_enabled: Boolean(c.tds_enabled),
        payroll_cycle: c.payroll_cycle || 'MONTHLY',
        payroll_cutoff: c.payroll_cutoff ?? '',
        logo_url: c.logo_url || '',
        brand_color: c.brand_color || '#0F5132',
        signatory_name: c.signatory_name || '',
        signatory_title: c.signatory_title || '',
        signature_url: c.signature_url || '',
      });
      if (!selectedClient || selectedClient.id !== id) {
        selectClient(c);
      }
    } catch {
      toast.error('Failed to load client');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { fetchData(); }, [id]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        pf_on_actual: form.pf_on_actual !== null && form.pf_on_actual !== '' ? Boolean(form.pf_on_actual === 'true' || form.pf_on_actual === true) : null,
        esi_auto_apply: form.esi_auto_apply !== null && form.esi_auto_apply !== '' ? Boolean(form.esi_auto_apply === 'true' || form.esi_auto_apply === true) : null,
        payroll_cutoff: form.payroll_cutoff ? parseInt(form.payroll_cutoff) : null,
        logo_url: form.logo_url || null,
        brand_color: form.brand_color && /^#[0-9A-Fa-f]{6}$/.test(form.brand_color) ? form.brand_color : '#0F5132',
        signatory_name: form.signatory_name?.trim() || null,
        signatory_title: form.signatory_title?.trim() || null,
        signature_url: form.signature_url || null,
      };
      const r = await api.patch(`/clients/${id}`, payload);
      setClient(r.data.data);
      selectClient(r.data.data);
      // Refresh readiness
      const rR = await api.get(`/clients/${id}/readiness`);
      setReadiness(rR.data.data);
      toast.success('Client settings saved!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleImageUpload(e, fieldName, options) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressBrandImage(file, options);
      setForm((prev) => ({ ...prev, [fieldName]: dataUrl }));
      toast.success(fieldName === 'logo_url' ? 'Logo processed — click Save Settings to apply.' : 'Signature processed — click Save Settings to apply.');
    } catch (err) {
      toast.error(err.message || 'Failed to process image');
    }
  }

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}><div className="spinner" style={{ width: 28, height: 28 }} /></div>;
  if (!client) return <div className="empty-state"><div className="empty-title">Client not found</div></div>;

  const allReady = readiness?.is_ready;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {client.logo_url ? (
            <img
              src={client.logo_url}
              alt={client.name}
              style={{
                height: 44,
                width: 'auto',
                maxWidth: 96,
                objectFit: 'contain',
                background: '#ffffff',
                padding: 4,
                borderRadius: 8,
                border: '1px solid var(--border-subtle)',
              }}
            />
          ) : (
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                background: client.brand_color ? `${client.brand_color}18` : 'var(--accent-dim)',
                color: client.brand_color || 'var(--accent-light)',
                border: `1px solid ${client.brand_color || 'var(--border-subtle)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 18,
                flexShrink: 0,
              }}
            >
              {client.name?.[0]?.toUpperCase() || 'C'}
            </div>
          )}
          <div>
            <h1 className="page-title">{client.name}</h1>
            <p className="page-subtitle">Client Setup & Configuration</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={() => navigate(`/clients/${id}/structure`)}>
            <GitBranch size={15} /> CTC Structure
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => navigate(`/clients/${id}/employees`)}
            disabled={!allReady}
            data-tooltip={!allReady ? 'Complete setup first' : undefined}
          >
            <Users size={15} /> Employees
          </button>
          {(isEnabled('hr_operations') || isEnabled('onboarding_kyc')) && (
            <button
              className="btn btn-secondary"
              onClick={() => navigate(`/clients/${id}/hr`)}
            >
              <Briefcase size={15} /> HR Operations
            </button>
          )}
          {isEnabled('tax_claims_bank') && (
            <button
              className="btn btn-primary"
              onClick={() => navigate(`/clients/${id}/operations`)}
            >
              <Settings size={15} /> Tax, Claims & Bank Suite
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 24 }}>
        {/* Settings Form */}
        <form onSubmit={handleSave}>
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-header">
              <div className="card-title">Basic Information</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-group">
                <label className="form-label">Company Name <span className="required">*</span></label>
                <input className="form-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Registration No.</label>
                  <input className="form-input" value={form.registration_no} onChange={(e) => setForm({ ...form, registration_no: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">PAN</label>
                  <input className="form-input" value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" />
                </div>
              </div>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">TAN (For Form 24Q / TDS)</label>
                  <input className="form-input" value={form.tan || ''} onChange={(e) => setForm({ ...form, tan: e.target.value.toUpperCase() })} placeholder="DELA12345B" />
                </div>
                <div className="form-group">
                  <label className="form-label">EPFO Establishment Code</label>
                  <input className="form-input" value={form.pf_code || ''} onChange={(e) => setForm({ ...form, pf_code: e.target.value })} placeholder="e.g. DLCPM0012345000" />
                </div>
                <div className="form-group">
                  <label className="form-label">ESIC Employer Code</label>
                  <input className="form-input" value={form.esic_code || ''} onChange={(e) => setForm({ ...form, esic_code: e.target.value })} placeholder="e.g. 11000123450000999" />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">State</label>
                <input className="form-input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} placeholder="e.g. Maharashtra" />
              </div>
              <div className="form-group">
                <label className="form-label">Address</label>
                <textarea className="form-textarea" style={{ minHeight: 70 }} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>

              {/* Corporate Bank Account for Bank Advice Header */}
              <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 10 }}>
                  Corporate Funding Bank Account (Used in Bank Advice NEFT/CIB Exports)
                </div>
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Bank Name</label>
                    <input className="form-input" value={form.bank_name || ''} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} placeholder="e.g. HDFC Bank" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Account Number</label>
                    <input className="form-input" value={form.bank_account_no || ''} onChange={(e) => setForm({ ...form, bank_account_no: e.target.value })} placeholder="e.g. 50200012345678" />
                  </div>
                  <div className="form-group">
                    <label className="form-label">IFSC Code</label>
                    <input className="form-input" value={form.bank_ifsc || ''} onChange={(e) => setForm({ ...form, bank_ifsc: e.target.value.toUpperCase() })} placeholder="e.g. HDFC0001234" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-header">
              <div className="card-title">Payroll Configuration</div>
              <span className="badge badge-warning">Required for employees</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Proration Rule */}
              <div className="form-group">
                <label className="form-label">Proration Rule <span className="required">*</span></label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {PRORATION_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`radio-option ${form.proration_rule === opt.value ? 'selected' : ''}`}
                      style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="radio"
                          name="proration_rule"
                          value={opt.value}
                          checked={form.proration_rule === opt.value}
                          onChange={() => setForm({ ...form, proration_rule: opt.value })}
                        />
                        <span style={{ fontWeight: 600, fontSize: 13.5 }}>{opt.label}</span>
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 24 }}>{opt.desc}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* PF Settings */}
              <div className="form-group">
                <label className="form-label">PF Calculation Basis <span className="required">*</span></label>
                <div style={{ display: 'flex', gap: 10 }}>
                  {[
                    { value: 'false', label: 'Capped at ₹15,000', desc: 'Max PF basis ₹15,000/mo' },
                    { value: 'true', label: 'Actual Basic', desc: 'PF on full basic salary' },
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className={`radio-option ${String(form.pf_on_actual) === opt.value ? 'selected' : ''}`}
                      style={{ flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="radio"
                          name="pf_on_actual"
                          value={opt.value}
                          checked={String(form.pf_on_actual) === opt.value}
                          onChange={() => setForm({ ...form, pf_on_actual: opt.value === 'true' })}
                        />
                        <span style={{ fontWeight: 600, fontSize: 13 }}>{opt.label}</span>
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 22 }}>{opt.desc}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* ESI Settings */}
              <div className="form-group">
                <label className="form-label">ESI Auto-Apply <span className="required">*</span></label>
                <div style={{ display: 'flex', gap: 10 }}>
                  {[
                    { value: 'true', label: 'Yes — Auto Apply', desc: 'Apply ESI if gross ≤ ₹21,000' },
                    { value: 'false', label: 'No — Disable ESI', desc: 'Skip ESI for all employees' },
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className={`radio-option ${String(form.esi_auto_apply) === opt.value ? 'selected' : ''}`}
                      style={{ flex: 1, flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input type="radio" name="esi_auto_apply" value={opt.value}
                          checked={String(form.esi_auto_apply) === opt.value}
                          onChange={() => setForm({ ...form, esi_auto_apply: opt.value === 'true' })} />
                        <span style={{ fontWeight: 600, fontSize: 13 }}>{opt.label}</span>
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 22 }}>{opt.desc}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Statutory Auto-Deductions (PT, LWF, TDS) */}
              <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                <label className="form-label" style={{ marginBottom: 10 }}>Automated Indian Statutory Compliance</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                  <label className={`radio-option ${form.pt_enabled ? 'selected' : ''}`} style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input type="checkbox" checked={Boolean(form.pt_enabled)} onChange={(e) => setForm({ ...form, pt_enabled: e.target.checked })} />
                      <span style={{ fontWeight: 600, fontSize: 13 }}>Professional Tax (PT)</span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 22 }}>Auto-apply state slab by client state</span>
                  </label>
                  <label className={`radio-option ${form.lwf_enabled ? 'selected' : ''}`} style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input type="checkbox" checked={Boolean(form.lwf_enabled)} onChange={(e) => setForm({ ...form, lwf_enabled: e.target.checked })} />
                      <span style={{ fontWeight: 600, fontSize: 13 }}>Labour Welfare Fund (LWF)</span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 22 }}>Employee & Employer LWF shares</span>
                  </label>
                  <label className={`radio-option ${form.tds_enabled ? 'selected' : ''}`} style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input type="checkbox" checked={Boolean(form.tds_enabled)} onChange={(e) => setForm({ ...form, tds_enabled: e.target.checked })} />
                      <span style={{ fontWeight: 600, fontSize: 13 }}>Income Tax (TDS Sec 115BAC)</span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 22 }}>Auto-deduct monthly TDS via Form 12BB</span>
                  </label>
                </div>
              </div>

              {/* Payroll Cycle & Cutoff */}
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Payroll Cycle <span className="required">*</span></label>
                  <select className="form-select" value={form.payroll_cycle}
                    onChange={(e) => setForm({ ...form, payroll_cycle: e.target.value })}>
                    <option value="MONTHLY">Monthly</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Payroll Cutoff Date <span className="required">*</span></label>
                  <input type="number" className="form-input" min={1} max={31}
                    placeholder="e.g. 25"
                    value={form.payroll_cutoff}
                    onChange={(e) => setForm({ ...form, payroll_cutoff: e.target.value })} />
                  <span className="form-hint">Day of month when payroll closes</span>
                </div>
              </div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-header">
              <div className="card-title">Branding &amp; Authorized Signatory</div>
              <span className="badge badge-accent">Used on Payslips &amp; HR Letters</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-grid">
                {/* Company Logo Upload */}
                <div className="form-group">
                  <label className="form-label">Company Logo</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    {form.logo_url ? (
                      <img
                        src={form.logo_url}
                        alt="Client logo preview"
                        style={{
                          height: 48,
                          maxWidth: 160,
                          objectFit: 'contain',
                          background: '#ffffff',
                          padding: 4,
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle)',
                        }}
                      />
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No logo uploaded</div>
                    )}
                    <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={14} /> Upload Logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        style={{ display: 'none' }}
                        onChange={(e) => handleImageUpload(e, 'logo_url', { maxWidth: 320, maxHeight: 160, maxBytes: 55000 })}
                      />
                    </label>
                    {form.logo_url && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setForm({ ...form, logo_url: '' })}
                      >
                        <X size={14} /> Remove
                      </button>
                    )}
                  </div>
                  <span className="form-hint">PNG, JPEG, or WebP (auto-compressed for payslips &amp; letters)</span>
                </div>

                {/* Brand Color Picker */}
                <div className="form-group">
                  <label className="form-label">Brand Accent Color</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="color"
                      aria-label="Brand Accent Color Picker"
                      value={/^#[0-9A-Fa-f]{6}$/.test(form.brand_color || '') ? form.brand_color : '#0F5132'}
                      onChange={(e) => setForm({ ...form, brand_color: e.target.value })}
                      style={{ width: 44, height: 38, padding: 2, borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'transparent', cursor: 'pointer' }}
                    />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="#0F5132"
                      value={form.brand_color || ''}
                      onChange={(e) => setForm({ ...form, brand_color: e.target.value })}
                      style={{ maxWidth: 140, fontFamily: 'var(--font-mono)' }}
                    />
                  </div>
                </div>
              </div>

              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">Authorized Signatory Name</label>
                  <input
                    className="form-input"
                    placeholder="e.g. Rajesh Kulkarni"
                    value={form.signatory_name || ''}
                    onChange={(e) => setForm({ ...form, signatory_name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Signatory Designation / Title</label>
                  <input
                    className="form-input"
                    placeholder="e.g. Director · HR &amp; Payroll"
                    value={form.signatory_title || ''}
                    onChange={(e) => setForm({ ...form, signatory_title: e.target.value })}
                  />
                </div>
              </div>

              {/* Digital Signature Upload */}
              <div className="form-group">
                <label className="form-label">Digital Signature Image</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  {form.signature_url ? (
                    <img
                      src={form.signature_url}
                      alt="Authorized signature preview"
                      style={{
                        height: 44,
                        maxWidth: 180,
                        objectFit: 'contain',
                        background: '#ffffff',
                        padding: 4,
                        borderRadius: 6,
                        border: '1px solid var(--border-subtle)',
                      }}
                    />
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No signature uploaded</div>
                  )}
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                    <Upload size={14} /> Upload Signature
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      style={{ display: 'none' }}
                      onChange={(e) => handleImageUpload(e, 'signature_url', { maxWidth: 300, maxHeight: 100, maxBytes: 45000 })}
                    />
                  </label>
                  {form.signature_url && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setForm({ ...form, signature_url: '' })}
                    >
                      <X size={14} /> Remove
                    </button>
                  )}
                </div>
                <span className="form-hint">Transparent PNG recommended; displayed on generated payslips &amp; HR letters</span>
              </div>
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <><div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} /> Saving...</> : <><Save size={15} /> Save Settings</>}
          </button>

          {/* Danger Zone */}
          <div className="card" style={{ marginTop: 32, border: '1px solid rgba(239, 68, 68, 0.3)', background: 'rgba(239, 68, 68, 0.02)' }}>
            <div className="card-header" style={{ borderBottom: '1px solid rgba(239, 68, 68, 0.15)', paddingBottom: 12 }}>
              <div className="card-title" style={{ color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={16} /> Danger Zone
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 16, flexWrap: 'wrap', gap: 14 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
                  Delete this Client Company
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Permanently deletes {client?.name}, all employee records, salary history, and past payroll runs. Requires password authentication.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setShowDeleteModal(true)}
              >
                <Trash2 size={14} /> Delete Client
              </button>
            </div>
          </div>
        </form>

        {/* Readiness Checklist */}
        <div>
          <div className="card" style={{ position: 'sticky', top: 84 }}>
            <div className="card-header" style={{ marginBottom: 16 }}>
              <div className="card-title">Setup Checklist</div>
              {allReady
                ? <span className="badge badge-success">Ready ✓</span>
                : <span className="badge badge-danger">Incomplete</span>
              }
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(readiness?.items || []).map((item) => (
                <div key={item.key} className="checklist-item">
                  <div className={`checklist-icon ${item.passed ? 'pass' : 'fail'}`}>
                    {item.passed ? '✓' : '✕'}
                  </div>
                  <span style={{ fontSize: 12.5 }}>{item.label}</span>
                </div>
              ))}
            </div>
            {!allReady && (
              <div className="alert alert-warning" style={{ marginTop: 16, fontSize: 12 }}>
                <span>⚠</span>
                <span>Complete all items to enable employee management.</span>
              </div>
            )}
            {allReady && (
              <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 16 }}
                onClick={() => navigate(`/clients/${id}/employees`)}
              >
                <Users size={15} /> Manage Employees
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Delete Client Authentication Modal */}
      {showDeleteModal && (
        <DeleteClientModal
          client={client}
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          onSuccess={() => {
            setShowDeleteModal(false);
            clearClient();
            navigate('/clients');
          }}
        />
      )}
    </div>
  );
}
