import { useState, useEffect, useCallback, useRef } from 'react';
import opsService from '../services/ops.service';
import { useFeatures } from '../context/FeatureContext';
import toast from 'react-hot-toast';
import PayslipModal from '../components/PayslipModal';
import Form16Certificate from '../components/Form16Certificate';
import { printElement } from '../utils/printHtml';
import {
  FileText, Calculator, Calendar, Receipt, User, Laptop, Shield, Eye, Printer, X
} from 'lucide-react';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export default function EmployeeSelfServicePage() {
  const { isEnabled } = useFeatures();
  const [activeTab, setActiveTab] = useState('payslips');
  const [loading, setLoading] = useState(true);

  const [profileData, setProfileData] = useState(null);
  const [payslips, setPayslips] = useState([]);
  const [taxSheet, setTaxSheet] = useState(null);
  const [leavesData, setLeavesData] = useState({ balance: null, requests: [] });
  const [claims, setClaims] = useState([]);
  const [assetsPolicies, setAssetsPolicies] = useState({ policies: [], assets: [], letters: [] });
  const [holidays, setHolidays] = useState([]);

  const [selectedPayslip, setSelectedPayslip] = useState(null);
  const [form16Data, setForm16Data] = useState(null);
  const [showForm16Modal, setShowForm16Modal] = useState(false);
  const [form16Loading, setForm16Loading] = useState(false);
  const form16Ref = useRef(null);

  // Forms
  const [declForm, setDeclForm] = useState({
    regime: 'NEW',
    sec_80c: 0,
    sec_80d: 0,
    sec_80ccd_1b: 0,
    hra_rent_annual: 0,
    is_metro: false,
    home_loan_interest: 0,
    proof_notes: '',
  });
  const [leaveForm, setLeaveForm] = useState({
    leave_type: 'CASUAL',
    start_date: new Date().toISOString().split('T')[0],
    end_date: new Date().toISOString().split('T')[0],
    total_days: 1,
    reason: '',
  });
  const [claimForm, setClaimForm] = useState({
    category: 'TRAVEL',
    title: '',
    amount: '',
    expense_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const loadESS = useCallback(async () => {
    setLoading(true);
    try {
      const [profRes, payRes, taxRes, lvRes, clmRes, paRes, holRes] = await Promise.all([
        opsService.essGetProfile().catch(() => ({ data: { data: null } })),
        opsService.essGetPayslips().catch(() => ({ data: { data: [] } })),
        opsService.essGetTaxSheet().catch(() => ({ data: { data: null } })),
        opsService.essGetLeaves().catch(() => ({ data: { data: { balance: null, requests: [] } } })),
        opsService.essGetReimbursements().catch(() => ({ data: { data: [] } })),
        opsService.essGetPoliciesAndAssets().catch(() => ({ data: { data: { policies: [], assets: [], letters: [] } } })),
        opsService.essGetHolidays().catch(() => ({ data: { data: [] } })),
      ]);

      setProfileData(profRes.data?.data);
      setPayslips(payRes.data?.data || []);
      const ts = taxRes.data?.data;
      setTaxSheet(ts);
      if (ts?.declaration) {
        setDeclForm({
          regime: ts.declaration.regime || ts.employee?.tax_regime || 'NEW',
          sec_80c: ts.declaration.sec_80c || 0,
          sec_80d: ts.declaration.sec_80d || 0,
          sec_80ccd_1b: ts.declaration.sec_80ccd_1b || 0,
          hra_rent_annual: ts.declaration.hra_rent_annual || 0,
          is_metro: Boolean(ts.declaration.is_metro),
          home_loan_interest: ts.declaration.home_loan_interest || 0,
          proof_notes: ts.declaration.proof_notes || '',
        });
      }
      setLeavesData(lvRes.data?.data || { balance: null, requests: [] });
      setClaims(clmRes.data?.data || []);
      setAssetsPolicies(paRes.data?.data || { policies: [], assets: [], letters: [] });
      setHolidays(holRes.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadESS();
  }, [loadESS]);

  async function handleSubmitDeclaration(e) {
    e.preventDefault();
    try {
      await opsService.essSubmitTaxDeclaration(declForm);
      toast.success('Tax declaration submitted for HR review!');
      loadESS();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit declaration');
    }
  }

  async function handleViewForm16() {
    setForm16Loading(true);
    try {
      const res = await opsService.essGetForm16(taxSheet?.financial_year);
      setForm16Data(res.data?.data || null);
      setShowForm16Modal(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Form 16');
    } finally {
      setForm16Loading(false);
    }
  }

  async function handleSubmitLeave(e) {
    e.preventDefault();
    try {
      await opsService.essSubmitLeave(leaveForm);
      toast.success('Leave request submitted!');
      setLeaveForm({ ...leaveForm, reason: '' });
      loadESS();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit leave request');
    }
  }

  async function handleSubmitClaim(e) {
    e.preventDefault();
    try {
      await opsService.essSubmitReimbursement(claimForm);
      toast.success('Reimbursement claim submitted!');
      setClaimForm({ ...claimForm, title: '', amount: '', notes: '' });
      loadESS();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit claim');
    }
  }

  const hrEnabled = isEnabled('hr_operations');
  const taxClaimsEnabled = isEnabled('tax_claims_bank');

  const tabs = [
    { id: 'payslips', label: 'My Payslips', icon: FileText },
    ...(taxClaimsEnabled ? [{ id: 'tax', label: 'Form 16 & Tax Planner', icon: Calculator }] : []),
    ...(hrEnabled ? [{ id: 'leaves', label: 'Leaves', icon: Calendar }] : []),
    ...(taxClaimsEnabled ? [{ id: 'claims', label: 'Reimbursements', icon: Receipt }] : []),
    { id: 'profile', label: hrEnabled ? 'Profile, Assets & Letters' : 'My Profile & Bank', icon: User },
  ];

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTab)) {
      setActiveTab('payslips');
    }
  }, [hrEnabled, taxClaimsEnabled, activeTab]);

  if (loading) {
    return <div className="loading-page" style={{ minHeight: 380 }}><div className="spinner" style={{ width: 32, height: 32 }} /></div>;
  }

  const emp = profileData?.employee;
  if (!emp) {
    return (
      <div className="empty-state">
        <div className="empty-title">No Employee Profile Linked</div>
        <p className="empty-desc">Contact your HR Administrator to link your user login to your Employee record.</p>
      </div>
    );
  }

  const employer = emp.client || payslips[0]?.client || null;
  const employerColor = employer?.brand_color || 'var(--accent)';

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto' }}>
      {employer && (
        <div
          className="card"
          style={{
            marginBottom: 18,
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            borderLeft: `4px solid ${employerColor}`,
          }}
        >
          {employer.logo_url ? (
            <img
              src={employer.logo_url}
              alt={employer.name}
              style={{
                height: 40,
                maxWidth: 140,
                width: 'auto',
                objectFit: 'contain',
                background: '#ffffff',
                padding: 4,
                borderRadius: 6,
                border: '1px solid var(--border-subtle)',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                background: `${employerColor}20`,
                color: employerColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 16,
                flexShrink: 0,
              }}
            >
              {employer.name?.[0]?.toUpperCase() || 'C'}
            </div>
          )}
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text-primary)' }}>
              {employer.name}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {[employer.state, employer.registration_no ? `Reg: ${employer.registration_no}` : null].filter(Boolean).join(' · ') || 'Employer Portal'}
            </div>
          </div>
        </div>
      )}

      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">Employee Self-Service Portal</h1>
          <p className="page-subtitle">{emp.name} ({emp.roll_no}) · {emp.designation} · {employer?.name}</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 22, overflowX: 'auto' }}>
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`btn btn-sm ${activeTab === id ? 'btn-primary' : 'btn-secondary'}`}
            style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {activeTab === 'payslips' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div className="card-title">My Finalized Payslips</div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleViewForm16} disabled={form16Loading}>
              <FileText size={13} /> {form16Loading ? 'Loading...' : 'View / Print Form 16'}
            </button>
          </div>
          {payslips.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>No finalized payslips issued yet.</div>
          ) : (
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: 11, textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px' }}>Month</th>
                  <th style={{ padding: '12px 16px' }}>Gross</th>
                  <th style={{ padding: '12px 16px' }}>Deductions</th>
                  <th style={{ padding: '12px 16px' }}>Net Pay</th>
                  <th style={{ padding: '12px 16px' }}>Payout / UTR</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Payslip PDF</th>
                </tr>
              </thead>
              <tbody>
                {payslips.map((p) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                    <td style={{ padding: '12px 16px', fontWeight: 700 }}>{MONTHS[(p.payroll_run?.month || 1) - 1]} {p.payroll_run?.year}</td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(p.gross_salary)}</td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>₹{fmt(p.total_deductions)}</td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--success)' }}>₹{fmt(p.net_pay)}</td>
                    <td style={{ padding: '12px 16px', fontSize: 12 }}>{p.payout_status} {p.utr_number ? `(${p.utr_number})` : ''}</td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => setSelectedPayslip(p)}>
                        <Eye size={13} /> View / Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'tax' && taxClaimsEnabled && taxSheet && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <div className="card-title">Annual Tax Comparison (FY {taxSheet.financial_year})</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="badge badge-accent">Recommended: {taxSheet.comparison?.recommended}</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleViewForm16} disabled={form16Loading}>
                  <FileText size={13} /> {form16Loading ? 'Loading...' : 'View / Print Form 16'}
                </button>
              </div>
            </div>
            {['NEW', 'OLD'].map((r) => {
              const c = taxSheet.comparison?.[r];
              if (!c) return null;
              return (
                <div key={r} style={{ padding: 14, borderRadius: 10, background: 'var(--bg-elevated)', marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>{r} Regime</span>
                    <span>₹{fmt(c.annualTax)} / yr (₹{fmt(c.monthlyTds)}/mo)</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    Taxable Income: ₹{fmt(c.taxableIncome)} · Deductions: ₹{fmt(c.standardDeduction + c.chapter6ADeductions)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="card">
            <div className="card-header">
              <div className="card-title">Submit Form 12BB Declaration</div>
              {taxSheet.declaration && <span className="badge badge-warning">{taxSheet.declaration.status}</span>}
            </div>
            <form onSubmit={handleSubmitDeclaration} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Preferred Tax Regime</label>
                <select className="form-select" value={declForm.regime} onChange={(e) => setDeclForm({ ...declForm, regime: e.target.value })}>
                  <option value="NEW">New Regime (Sec 115BAC)</option>
                  <option value="OLD">Old Regime</option>
                </select>
              </div>
              <div className="form-grid">
                <div className="form-group"><label className="form-label">Sec 80C</label><input type="number" className="form-input" value={declForm.sec_80c} onChange={(e) => setDeclForm({ ...declForm, sec_80c: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Sec 80D</label><input type="number" className="form-input" value={declForm.sec_80d} onChange={(e) => setDeclForm({ ...declForm, sec_80d: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Annual HRA Rent</label><input type="number" className="form-input" value={declForm.hra_rent_annual} onChange={(e) => setDeclForm({ ...declForm, hra_rent_annual: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">NPS 80CCD(1B)</label><input type="number" className="form-input" value={declForm.sec_80ccd_1b} onChange={(e) => setDeclForm({ ...declForm, sec_80ccd_1b: e.target.value })} /></div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(declForm.is_metro)}
                  onChange={(e) => setDeclForm({ ...declForm, is_metro: e.target.checked })}
                />
                <span>Metro City — 50% Basic HRA (Delhi / Mumbai / Kolkata / Chennai)</span>
              </label>
              <button type="submit" className="btn btn-primary">Submit Declaration</button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'leaves' && hrEnabled && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {leavesData.balance && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              {[
                {
                  label: 'Casual Leave (CL)',
                  remaining: Math.max(0, (leavesData.balance.casual_allocated ?? 0) - (leavesData.balance.casual_used ?? 0)),
                  total: leavesData.balance.casual_allocated ?? 0,
                  used: leavesData.balance.casual_used ?? 0,
                },
                {
                  label: 'Sick Leave (SL)',
                  remaining: Math.max(0, (leavesData.balance.sick_allocated ?? 0) - (leavesData.balance.sick_used ?? 0)),
                  total: leavesData.balance.sick_allocated ?? 0,
                  used: leavesData.balance.sick_used ?? 0,
                },
                {
                  label: 'Privilege Leave (PL)',
                  remaining: Math.max(0, (leavesData.balance.priv_allocated ?? 0) - (leavesData.balance.priv_used ?? 0)),
                  total: leavesData.balance.priv_allocated ?? 0,
                  used: leavesData.balance.priv_used ?? 0,
                },
                {
                  label: 'Unpaid / LOP Days',
                  remaining: leavesData.balance.unpaid_days ?? 0,
                  total: null,
                  used: null,
                },
              ].map((b) => (
                <div key={b.label} className="card" style={{ padding: '14px 16px' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {b.label}
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4, color: 'var(--text-primary)' }}>
                    {b.total !== null ? `${b.remaining} / ${b.total}` : `${b.remaining}d`}
                  </div>
                  {b.total !== null && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {b.used} used · {b.remaining} available
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 20 }}>
            <div className="card">
              <div className="card-title" style={{ marginBottom: 14 }}>My Leave Requests</div>
              {(leavesData.requests || []).length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No leave requests submitted yet.</div>
              ) : (
                (leavesData.requests || []).map((lv) => (
                  <div key={lv.id} style={{ padding: 12, borderRadius: 8, background: 'var(--bg-elevated)', marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
                    <div>
                      <strong>{lv.leave_type} ({lv.total_days}d)</strong>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{lv.reason}</div>
                    </div>
                    <span className={`badge ${lv.status === 'APPROVED' ? 'badge-success' : lv.status === 'REJECTED' ? 'badge-danger' : 'badge-warning'}`}>{lv.status}</span>
                  </div>
                ))
              )}
            </div>
            <div className="card">
              <div className="card-title" style={{ marginBottom: 14 }}>Apply for Leave</div>
              <form onSubmit={handleSubmitLeave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <select className="form-select" value={leaveForm.leave_type} onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })}>
                  <option value="CASUAL">Casual Leave</option>
                  <option value="SICK">Sick Leave</option>
                  <option value="PRIVILEGE">Privilege Leave</option>
                  <option value="UNPAID">Unpaid (LOP)</option>
                </select>
                <input type="date" className="form-input" value={leaveForm.start_date} onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} required />
                <input type="date" className="form-input" value={leaveForm.end_date} onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} required />
                <input type="number" step="0.5" min="0.5" className="form-input" value={leaveForm.total_days} onChange={(e) => setLeaveForm({ ...leaveForm, total_days: e.target.value })} required />
                <input className="form-input" placeholder="Reason" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
                <button type="submit" className="btn btn-primary">Submit Leave</button>
              </form>
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ marginBottom: 12 }}>Upcoming Company Holidays</div>
            {holidays.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No holidays published yet.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
                {holidays.map((h) => (
                  <div key={h.id} style={{ padding: '10px 12px', borderRadius: 8, background: 'var(--bg-elevated)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{h.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {new Date(h.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        {h.state ? ` · ${h.state}` : ''}
                      </div>
                    </div>
                    <span className="badge badge-accent" style={{ fontSize: 10 }}>{h.type}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'claims' && taxClaimsEnabled && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 20 }}>
          <div className="card">
            <div className="card-title" style={{ marginBottom: 14 }}>My Reimbursement Claims</div>
            {claims.map((c) => (
              <div key={c.id} style={{ padding: 12, borderRadius: 8, background: 'var(--bg-elevated)', marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
                <div>
                  <strong>{c.title}</strong> ({c.category})
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>₹{fmt(c.amount)}</div>
                </div>
                <span className={`badge ${c.status === 'PAID' || c.status === 'APPROVED' ? 'badge-success' : 'badge-warning'}`}>{c.status}</span>
              </div>
            ))}
          </div>
          <div className="card">
            <div className="card-title" style={{ marginBottom: 14 }}>Submit New Claim</div>
            <form onSubmit={handleSubmitClaim} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select className="form-select" value={claimForm.category} onChange={(e) => setClaimForm({ ...claimForm, category: e.target.value })}>
                <option value="TRAVEL">Travel</option>
                <option value="MEDICAL">Medical</option>
                <option value="FUEL">Fuel</option>
                <option value="TELEPHONE">Telephone</option>
              </select>
              <input className="form-input" placeholder="Expense Title" value={claimForm.title} onChange={(e) => setClaimForm({ ...claimForm, title: e.target.value })} required />
              <input type="number" min="1" className="form-input" placeholder="Amount (₹)" value={claimForm.amount} onChange={(e) => setClaimForm({ ...claimForm, amount: e.target.value })} required />
              <input type="date" className="form-input" value={claimForm.expense_date} onChange={(e) => setClaimForm({ ...claimForm, expense_date: e.target.value })} required />
              <button type="submit" className="btn btn-primary">Submit Claim</button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'profile' && (
        <div style={{ display: 'grid', gridTemplateColumns: hrEnabled ? '1fr 1fr' : '1fr', gap: 20 }}>
          <div className="card">
            <div className="card-title" style={{ marginBottom: 14 }}>My Bank & Statutory Identifiers</div>
            {[
              ['PAN', emp.pan || '—'],
              ['UAN (EPF)', emp.uan || '—'],
              ['Bank Name', emp.bank_name || '—'],
              ['Bank Account', emp.bank_account_no ? `••••${String(emp.bank_account_no).slice(-4)}` : '—'],
              ['IFSC Code', emp.bank_ifsc || '—'],
            ].map(([k, v]) => (
              <div key={k} className="info-row"><span className="info-key">{k}</span><span className="info-val">{v}</span></div>
            ))}
          </div>
          {hrEnabled && (
            <div className="card">
              <div className="card-title" style={{ marginBottom: 14 }}>Assigned Hardware, Company Policies &amp; Issued Letters</div>
              {(assetsPolicies.assets || []).map((a) => (
                <div key={a.id} style={{ padding: 10, borderRadius: 8, background: 'var(--bg-elevated)', marginBottom: 8 }}>
                  <Laptop size={13} style={{ marginRight: 6 }} /> <strong>{a.asset_name}</strong> ({a.asset_tag || 'No tag'}) — {a.status}
                </div>
              ))}
              {(assetsPolicies.policies || []).map((pol) => (
                <div key={pol.id} style={{ padding: 10, borderRadius: 8, background: 'var(--bg-elevated)', marginBottom: 8 }}>
                  <Shield size={13} style={{ marginRight: 6 }} /> <strong>{pol.title}</strong>
                  {pol.summary && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{pol.summary}</div>}
                </div>
              ))}
              {(assetsPolicies.letters || []).length > 0 && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase' }}>
                    Issued HR Letters
                  </div>
                  {(assetsPolicies.letters || []).map((ltr) => (
                    <div key={ltr.id} style={{ padding: 10, borderRadius: 8, background: 'var(--bg-elevated)', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <FileText size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                        <strong>{ltr.letter_type}</strong>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 8 }}>{ltr.reference_no}</span>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                          Issued {ltr.issue_date ? new Date(ltr.issue_date).toLocaleDateString('en-IN') : ''} · Signatory: {ltr.signatory_name}
                        </div>
                      </div>
                      {ltr.pdf_url && (
                        <a href={ltr.pdf_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                          View
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {(assetsPolicies.assets || []).length === 0 &&
                (assetsPolicies.policies || []).length === 0 &&
                (assetsPolicies.letters || []).length === 0 && (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No assets, policies, or issued letters on record.</div>
                )}
            </div>
          )}
        </div>
      )}

      {selectedPayslip && (
        <PayslipModal
          entry={selectedPayslip}
          client={selectedPayslip.client}
          run={selectedPayslip.payroll_run}
          onClose={() => setSelectedPayslip(null)}
        />
      )}

      {showForm16Modal && form16Data && (
        <div className="modal-backdrop" onClick={() => setShowForm16Modal(false)}>
          <div
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 880, width: '95vw', maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-card)' }}
          >
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="modal-title" style={{ fontSize: 17 }}>
                Form 16 — FY {form16Data.financial_year}
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => printElement(form16Ref.current, `Form16_${form16Data.financial_year}`)}
                >
                  <Printer size={14} /> Print / Save PDF
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowForm16Modal(false)}>
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="modal-body" style={{ padding: 16, background: '#f8fafc' }}>
              <div ref={form16Ref}>
                <Form16Certificate
                  form16={form16Data}
                  client={employer}
                  declaration={taxSheet?.declaration}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
