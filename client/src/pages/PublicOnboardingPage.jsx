import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { compressBrandImage } from '../utils/imageUpload';
import toast from 'react-hot-toast';
import { CheckCircle2, AlertTriangle, Upload, ShieldCheck, ShieldOff, Building2 } from 'lucide-react';

export default function PublicOnboardingPage() {
  const { token } = useParams();

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState(null);
  const [invalidReason, setInvalidReason] = useState('');
  const [moduleDisabled, setModuleDisabled] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState('');

  const [form, setForm] = useState({
    name: '',
    start_date: new Date().toISOString().split('T')[0],
    pan: '',
    uan: '',
    esic_number: '',
    aadhaar_last4: '',
    bank_name: '',
    bank_account_no: '',
    bank_ifsc: '',
    bank_account_type: 'SAVINGS',
    tax_regime: 'NEW',
    pan_doc: '',
    aadhaar_doc: '',
    bank_doc: '',
  });

  useEffect(() => {
    let active = true;
    async function loadInvite() {
      setLoading(true);
      setInvalidReason('');
      setModuleDisabled(false);
      try {
        const res = await api.get(`/onboarding/${token}`);
        if (!active) return;
        const data = res.data?.data;
        setInvite(data);
        setForm((prev) => ({
          ...prev,
          name: data?.name || '',
        }));
      } catch (err) {
        if (!active) return;
        if (err.response?.status === 403 || err.response?.data?.code === 'FEATURE_DISABLED') {
          setModuleDisabled(true);
        }
        setInvalidReason(
          err.response?.data?.message ||
            'This onboarding link is invalid, expired, or has already been completed.'
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) loadInvite();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleFileUpload(field, file) {
    if (!file) return;
    setValidationError('');
    try {
      const dataUrl = await compressBrandImage(file, {
        maxWidth: 1024,
        maxHeight: 1024,
        maxBytes: 135000,
        maxChars: 190000,
      });
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
      toast.success('Document attached & compressed');
    } catch (err) {
      toast.error(err.message || 'Failed to process image');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setValidationError('');

    const panClean = form.pan.trim().toUpperCase().replace(/\s+/g, '');
    const ifscClean = form.bank_ifsc.trim().toUpperCase().replace(/\s+/g, '');
    const aadhaarClean = form.aadhaar_last4.trim();

    if (!form.name.trim()) {
      const msg = 'Full Legal Name is required.';
      setValidationError(msg);
      toast.error(msg);
      return;
    }
    if (panClean && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panClean)) {
      const msg = 'PAN must be 10 characters: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).';
      setValidationError(msg);
      toast.error(msg);
      return;
    }
    if (aadhaarClean && !/^[0-9]{4}$/.test(aadhaarClean)) {
      const msg = 'Aadhaar Last 4 Digits must be exactly 4 numeric digits (e.g. 1234).';
      setValidationError(msg);
      toast.error(msg);
      return;
    }
    if (ifscClean && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscClean)) {
      const msg = 'IFSC must be 11 characters with digit 0 at the 5th position (e.g. HDFC0001234).';
      setValidationError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        start_date: form.start_date || undefined,
        pan: panClean || undefined,
        uan: form.uan ? form.uan.trim() : undefined,
        esic_number: form.esic_number ? form.esic_number.trim() : undefined,
        aadhaar_last4: aadhaarClean || undefined,
        bank_name: form.bank_name ? form.bank_name.trim() : undefined,
        bank_account_no: form.bank_account_no ? form.bank_account_no.trim() : undefined,
        bank_ifsc: ifscClean || undefined,
        bank_account_type: form.bank_account_type,
        tax_regime: form.tax_regime,
        ...(form.pan_doc ? { pan_doc: form.pan_doc } : {}),
        ...(form.aadhaar_doc ? { aadhaar_doc: form.aadhaar_doc } : {}),
        ...(form.bank_doc ? { bank_doc: form.bank_doc } : {}),
      };
      await api.post(`/onboarding/${token}`, payload);
      setSubmitted(true);
      toast.success('Onboarding details submitted successfully!');
    } catch (err) {
      const fieldErrors = Array.isArray(err.response?.data?.errors)
        ? err.response.data.errors.map((item) => item.message).filter(Boolean)
        : [];
      const detailedMsg =
        fieldErrors.length > 0
          ? fieldErrors.join(' · ')
          : err.response?.data?.message || 'Failed to submit onboarding details';
      setValidationError(detailedMsg);
      toast.error(detailedMsg);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="loading-page" style={{ minHeight: '100vh' }}>
        <div className="spinner" style={{ width: 32, height: 32 }} />
        <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Verifying onboarding invite...</p>
      </div>
    );
  }

  if (invalidReason || !invite) {
    if (moduleDisabled) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'var(--bg-primary)' }}>
          <div className="card" style={{ maxWidth: 480, width: '100%', textAlign: 'center', padding: 32 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 12,
                background: 'rgba(239, 68, 68, 0.12)',
                color: 'var(--danger, #ef4444)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <ShieldOff size={24} />
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Module Disabled</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 0 }}>
              {invalidReason || 'Self-onboarding & KYC is currently disabled by your administrator.'}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'var(--bg-primary)' }}>
        <div className="card" style={{ maxWidth: 480, width: '100%', textAlign: 'center', padding: 32 }}>
          <AlertTriangle size={40} style={{ color: 'var(--warning)', margin: '0 auto 12px' }} />
          <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Onboarding Link Unavailable</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 0 }}>{invalidReason}</p>
        </div>
      </div>
    );
  }

  const brandColor =
    invite.client?.brand_color && /^#[0-9A-Fa-f]{6}$/.test(invite.client.brand_color)
      ? invite.client.brand_color
      : '#0F5132';

  if (submitted) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'var(--bg-primary)' }}>
        <div className="card" style={{ maxWidth: 520, width: '100%', textAlign: 'center', padding: 36, borderTop: `4px solid ${brandColor}` }}>
          <CheckCircle2 size={44} style={{ color: 'var(--success)', margin: '0 auto 12px' }} />
          <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>Welcome to {invite.client?.name}!</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
            Your personal, statutory, bank, and KYC details have been submitted for HR verification. You may now close this window.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', padding: '32px 16px', background: 'var(--bg-primary)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Employer Header Card */}
        <div className="card" style={{ borderTop: `4px solid ${brandColor}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {invite.client?.logo_url ? (
              <img
                src={invite.client.logo_url}
                alt={invite.client.name}
                style={{ height: 48, maxWidth: 140, objectFit: 'contain', borderRadius: 6 }}
              />
            ) : (
              <div style={{ width: 48, height: 48, borderRadius: 10, background: brandColor, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Building2 size={22} />
              </div>
            )}
            <div>
              <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>{invite.client?.name}</h1>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                Self-Onboarding &amp; KYC Portal · <strong>{invite.designation}</strong>
                {invite.department ? ` (${invite.department})` : ''}
              </div>
            </div>
          </div>
          <span className="badge badge-accent">
            <ShieldCheck size={12} /> Invite: {invite.email}
          </span>
        </div>

        {/* Onboarding Form */}
        <form className="card" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <div className="card-title">Personal &amp; Statutory Details</div>
            <div className="card-subtitle">Complete your payroll &amp; compliance profile for {invite.client?.name}</div>
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Full Legal Name *</label>
              <input
                type="text"
                required
                className="form-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Date of Joining</label>
              <input
                type="date"
                className="form-input"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">PAN Number</label>
              <input
                type="text"
                className="form-input"
                placeholder="ABCDE1234F"
                maxLength={10}
                value={form.pan}
                onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase().replace(/\s+/g, '') })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Aadhaar Last 4 Digits</label>
              <input
                type="text"
                inputMode="numeric"
                className="form-input"
                placeholder="1234"
                maxLength={4}
                value={form.aadhaar_last4}
                onChange={(e) => setForm({ ...form, aadhaar_last4: e.target.value.replace(/\D/g, '').slice(0, 4) })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">EPF UAN (if existing)</label>
              <input
                type="text"
                className="form-input"
                placeholder="100123456789"
                value={form.uan}
                onChange={(e) => setForm({ ...form, uan: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">ESIC IP Number (optional)</label>
              <input
                type="text"
                className="form-input"
                value={form.esic_number}
                onChange={(e) => setForm({ ...form, esic_number: e.target.value })}
              />
            </div>
          </div>

          <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
            <div className="card-title" style={{ fontSize: 15, marginBottom: 10 }}>Bank Account &amp; Tax Regime</div>
            <div className="form-grid">
              <div className="form-group">
                <label className="form-label">Bank Name</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="HDFC Bank"
                  value={form.bank_name}
                  onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Bank Account Number</label>
                <input
                  type="text"
                  className="form-input"
                  value={form.bank_account_no}
                  onChange={(e) => setForm({ ...form, bank_account_no: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">IFSC Code</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="HDFC0001234"
                  maxLength={11}
                  value={form.bank_ifsc}
                  onChange={(e) => setForm({ ...form, bank_ifsc: e.target.value.toUpperCase().replace(/\s+/g, '') })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Account Type</label>
                <select
                  className="form-select"
                  value={form.bank_account_type}
                  onChange={(e) => setForm({ ...form, bank_account_type: e.target.value })}
                >
                  <option value="SAVINGS">Savings</option>
                  <option value="CURRENT">Current</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Income Tax Regime</label>
                <select
                  className="form-select"
                  value={form.tax_regime}
                  onChange={(e) => setForm({ ...form, tax_regime: e.target.value })}
                >
                  <option value="NEW">New Regime (Sec 115BAC)</option>
                  <option value="OLD">Old Regime</option>
                </select>
              </div>
            </div>
          </div>

          <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
            <div className="card-title" style={{ fontSize: 15, marginBottom: 10 }}>KYC Proof Uploads (Optional PNG / JPG / WebP)</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
              {[
                { key: 'pan_doc', label: 'PAN Card Image' },
                { key: 'aadhaar_doc', label: 'Aadhaar Proof Image' },
                { key: 'bank_doc', label: 'Cancelled Cheque / Passbook' },
              ].map((doc) => (
                <div key={doc.key} style={{ padding: 12, borderRadius: 8, background: 'var(--bg-elevated)', border: '1px dashed var(--border-subtle)' }}>
                  <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <Upload size={13} /> {doc.label}
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleFileUpload(doc.key, e.target.files?.[0])}
                    style={{ fontSize: 12, width: '100%' }}
                  />
                  {form[doc.key] && (
                    <div style={{ fontSize: 11, color: 'var(--success)', marginTop: 6, fontWeight: 600 }}>
                      ✓ Attached &amp; ready
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {validationError && (
            <div className="alert alert-danger" role="alert">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{validationError}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 8 }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Complete Self-Onboarding'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
