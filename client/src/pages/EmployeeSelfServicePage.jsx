import { useState, useEffect, useCallback } from 'react';
import opsService from '../services/ops.service';
import toast from 'react-hot-toast';
import PayslipModal from '../components/PayslipModal';
import {
  FileText, Calculator, Calendar, Receipt, User, Laptop, Shield, Plus, Eye
} from 'lucide-react';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export default function EmployeeSelfServicePage() {
  const [activeTab, setActiveTab] = useState('payslips');
  const [loading, setLoading] = useState(true);

  const [profileData, setProfileData] = useState(null);
  const [payslips, setPayslips] = useState([]);
  const [taxSheet, setTaxSheet] = useState(null);
  const [leavesData, setLeavesData] = useState({ balance: null, requests: [] });
  const [claims, setClaims] = useState([]);
  const [assetsPolicies, setAssetsPolicies] = useState({ policies: [], assets: [], letters: [] });

  const [selectedPayslip, setSelectedPayslip] = useState(null);

  // Forms
  const [declForm, setDeclForm] = useState({
    regime: 'NEW',
    sec_80c: 0,
    sec_80d: 0,
    sec_80ccd_1b: 0,
    hra_rent_annual: 0,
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
      const [profRes, payRes, taxRes, lvRes, clmRes, paRes] = await Promise.all([
        opsService.essGetProfile().catch(() => ({ data: { data: null } })),
        opsService.essGetPayslips().catch(() => ({ data: { data: [] } })),
        opsService.essGetTaxSheet().catch(() => ({ data: { data: null } })),
        opsService.essGetLeaves().catch(() => ({ data: { data: { balance: null, requests: [] } } })),
        opsService.essGetReimbursements().catch(() => ({ data: { data: [] } })),
        opsService.essGetPoliciesAndAssets().catch(() => ({ data: { data: { policies: [], assets: [], letters: [] } } })),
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
          home_loan_interest: ts.declaration.home_loan_interest || 0,
          proof_notes: ts.declaration.proof_notes || '',
        });
      }
      setLeavesData(lvRes.data?.data || { balance: null, requests: [] });
      setClaims(clmRes.data?.data || []);
      setAssetsPolicies(paRes.data?.data || { policies: [], assets: [], letters: [] });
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

  const tabs = [
    { id: 'payslips', label: 'My Payslips', icon: FileText },
    { id: 'tax', label: 'Form 16 & Tax Planner', icon: Calculator },
    { id: 'leaves', label: 'Leaves', icon: Calendar },
    { id: 'claims', label: 'Reimbursements', icon: Receipt },
    { id: 'profile', label: 'Profile, Assets & Policies', icon: User },
  ];

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto' }}>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">Employee Self-Service Portal</h1>
          <p className="page-subtitle">{emp.name} ({emp.roll_no}) · {emp.designation} · {emp.client?.name}</p>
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
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div className="card-title">My Finalized Payslips</div>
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

      {activeTab === 'tax' && taxSheet && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <div className="card-title">Annual Tax Comparison (FY {taxSheet.financial_year})</div>
              <span className="badge badge-accent">Recommended: {taxSheet.comparison?.recommended}</span>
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
              <button type="submit" className="btn btn-primary">Submit Declaration</button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'leaves' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 20 }}>
          <div className="card">
            <div className="card-title" style={{ marginBottom: 14 }}>My Leave Requests</div>
            {(leavesData.requests || []).map((lv) => (
              <div key={lv.id} style={{ padding: 12, borderRadius: 8, background: 'var(--bg-elevated)', marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
                <div>
                  <strong>{lv.leave_type} ({lv.total_days}d)</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{lv.reason}</div>
                </div>
                <span className={`badge ${lv.status === 'APPROVED' ? 'badge-success' : lv.status === 'REJECTED' ? 'badge-danger' : 'badge-warning'}`}>{lv.status}</span>
              </div>
            ))}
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
      )}

      {activeTab === 'claims' && (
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
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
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
          <div className="card">
            <div className="card-title" style={{ marginBottom: 14 }}>Assigned Hardware & Company Policies</div>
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
          </div>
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
    </div>
  );
}
