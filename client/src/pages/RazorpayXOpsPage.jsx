import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../services/api';
import opsService from '../services/ops.service';
import { useClient } from '../context/ClientContext';
import Form16Certificate from '../components/Form16Certificate';
import { printElement } from '../utils/printHtml';
import toast from 'react-hot-toast';
import {
  ShieldCheck, Receipt, Wallet, Briefcase, UserMinus, FileSpreadsheet,
  Plus, CheckCircle2, XCircle, Download, Landmark, Calculator, X, RefreshCw, Printer, FileText
} from 'lucide-react';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

function getDefaultFy() {
  const now = new Date();
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

function getFyOptions() {
  const curStart = parseInt(getDefaultFy().slice(0, 4), 10);
  return [curStart - 1, curStart, curStart + 1].map((y) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`);
}

export default function RazorpayXOpsPage() {
  const { id: clientId } = useParams();
  const navigate = useNavigate();
  const { selectedClient, syncClientFromId } = useClient();

  const [activeTab, setActiveTab] = useState('compliance'); // 'compliance' | 'tax' | 'reimbursements' | 'loans' | 'contractors' | 'fnf'
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState([]);

  const [complianceData, setComplianceData] = useState(null);
  const [declarations, setDeclarations] = useState([]);
  const [reimbursements, setReimbursements] = useState([]);
  const [loans, setLoans] = useState([]);
  const [contractors, setContractors] = useState([]);
  const [contractorPayouts, setContractorPayouts] = useState([]);
  const [fnfList, setFnfList] = useState([]);

  // Modals
  const [showDeclModal, setShowDeclModal] = useState(false);
  const [showReimbModal, setShowReimbModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [showContractorModal, setShowContractorModal] = useState(false);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [showFnFModal, setShowFnFModal] = useState(false);
  const [contractorBankFormat, setContractorBankFormat] = useState('GENERIC_NEFT');
  const [complianceFy, setComplianceFy] = useState(getDefaultFy);
  const [complianceQuarter, setComplianceQuarter] = useState('Q1');
  const [selectedReturnRunId, setSelectedReturnRunId] = useState('');
  const [form16EmployeeId, setForm16EmployeeId] = useState('');
  const [form16Data, setForm16Data] = useState(null);
  const [showForm16Modal, setShowForm16Modal] = useState(false);
  const [form16Loading, setForm16Loading] = useState(false);
  const form16Ref = useRef(null);

  // Forms
  const [declForm, setDeclForm] = useState({
    employee_id: '',
    regime: 'OLD',
    sec_80c: 0,
    sec_80d: 0,
    sec_80ccd_1b: 0,
    hra_rent_annual: 0,
    is_metro: false,
    home_loan_interest: 0,
    other_exemptions: 0,
    proof_notes: '',
  });
  const [reimbForm, setReimbForm] = useState({
    employee_id: '',
    category: 'TRAVEL',
    title: '',
    amount: '',
    expense_date: new Date().toISOString().split('T')[0],
    notes: '',
  });
  const [loanForm, setLoanForm] = useState({
    employee_id: '',
    loan_type: 'SALARY_ADVANCE',
    principal_amount: '',
    total_installments: 3,
    reason: '',
  });
  const [contractorForm, setContractorForm] = useState({
    name: '',
    email: '',
    phone: '',
    pan: '',
    gstin: '',
    tds_section: '194J',
    tds_rate: 10,
    bank_name: '',
    bank_account_no: '',
    bank_ifsc: '',
  });
  const [payoutForm, setPayoutForm] = useState({
    contractor_id: '',
    invoice_no: '',
    invoice_date: new Date().toISOString().split('T')[0],
    description: '',
    gross_amount: '',
  });
  const [fnfForm, setFnfForm] = useState({
    employee_id: '',
    last_working_day: new Date().toISOString().split('T')[0],
    exit_reason: 'RESIGNATION',
    unpaid_salary: 0,
    leave_encashment_days: 0,
    leave_encashment_amount: 0,
    gratuity_amount: 0,
    bonus_pending: 0,
    reimbursement_pending: 0,
    notice_pay_recovery: 0,
    loan_recovery: 0,
    tds_adjustment: 0,
    other_deductions: 0,
    net_settlement: 0,
    notes: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      if (syncClientFromId) syncClientFromId(clientId).catch(() => {});
      const [empRes, compRes, declRes, reimbRes, loanRes, contRes, payRes, fnfRes] = await Promise.all([
        api.get(`/clients/${clientId}/employees`, { params: { status: 'ALL' } }).catch(() => ({ data: { data: [] } })),
        opsService.getComplianceSummary(clientId).catch(() => ({ data: { data: null } })),
        opsService.getTaxDeclarations(clientId).catch(() => ({ data: { data: [] } })),
        opsService.getReimbursements(clientId).catch(() => ({ data: { data: [] } })),
        opsService.getLoans(clientId).catch(() => ({ data: { data: [] } })),
        opsService.getContractors(clientId).catch(() => ({ data: { data: [] } })),
        opsService.getContractorPayouts(clientId).catch(() => ({ data: { data: [] } })),
        opsService.getFnFSettlements(clientId).catch(() => ({ data: { data: [] } })),
      ]);

      setEmployees(empRes.data?.data || []);
      setComplianceData(compRes.data?.data || null);
      setDeclarations(declRes.data?.data || []);
      setReimbursements(reimbRes.data?.data || []);
      setLoans(loanRes.data?.data || []);
      setContractors(contRes.data?.data || []);
      setContractorPayouts(payRes.data?.data || []);
      setFnfList(fnfRes.data?.data || []);
    } finally {
      setLoading(false);
    }
  }, [clientId, syncClientFromId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSaveDecl(e) {
    e.preventDefault();
    try {
      await opsService.upsertTaxDeclaration(clientId, declForm);
      toast.success('IT Declaration saved!');
      setShowDeclModal(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save declaration');
    }
  }

  async function handleReviewDecl(declId, status) {
    try {
      await opsService.reviewTaxDeclaration(clientId, declId, status);
      toast.success(`Declaration marked ${status}`);
      loadAll();
    } catch {
      toast.error('Failed to update declaration status');
    }
  }

  async function handleSaveReimb(e) {
    e.preventDefault();
    try {
      await opsService.createReimbursement(clientId, reimbForm);
      toast.success('Reimbursement claim submitted!');
      setShowReimbModal(false);
      setReimbForm({ employee_id: '', category: 'TRAVEL', title: '', amount: '', expense_date: new Date().toISOString().split('T')[0], notes: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit claim');
    }
  }

  async function handleReimbStatus(claimId, status) {
    try {
      await opsService.updateReimbursementStatus(clientId, claimId, status);
      toast.success(`Claim ${status}`);
      loadAll();
    } catch {
      toast.error('Failed to update claim');
    }
  }

  async function handleSaveLoan(e) {
    e.preventDefault();
    try {
      await opsService.createLoan(clientId, loanForm);
      toast.success('Advance / Loan created!');
      setShowLoanModal(false);
      setLoanForm({ employee_id: '', loan_type: 'SALARY_ADVANCE', principal_amount: '', total_installments: 3, reason: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create loan');
    }
  }

  async function handleLoanStatus(loanId, status) {
    try {
      await opsService.updateLoanStatus(clientId, loanId, status);
      toast.success(`Loan marked ${status}`);
      loadAll();
    } catch {
      toast.error('Failed to update loan');
    }
  }

  async function handleSaveContractor(e) {
    e.preventDefault();
    try {
      await opsService.createContractor(clientId, contractorForm);
      toast.success('Contractor added!');
      setShowContractorModal(false);
      setContractorForm({ name: '', email: '', phone: '', pan: '', gstin: '', tds_section: '194J', tds_rate: 10, bank_name: '', bank_account_no: '', bank_ifsc: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add contractor');
    }
  }

  async function handleSavePayout(e) {
    e.preventDefault();
    try {
      await opsService.createContractorPayout(clientId, payoutForm);
      toast.success('Contractor payout recorded!');
      setShowPayoutModal(false);
      setPayoutForm({ contractor_id: '', invoice_no: '', invoice_date: new Date().toISOString().split('T')[0], description: '', gross_amount: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record payout');
    }
  }

  async function handleMarkContractorPaid(payoutId) {
    const utr = window.prompt('Enter Bank UTR / Transaction Reference Number:');
    if (utr === null) return;
    try {
      await opsService.updateContractorPayoutStatus(clientId, payoutId, {
        payout_status: 'PAID',
        utr_number: utr.trim() || 'PAID-MANUAL',
      });
      toast.success('Contractor payout marked PAID!');
      loadAll();
    } catch {
      toast.error('Failed to update payout status');
    }
  }

  async function handleDownloadContractorAdvice() {
    try {
      const res = await opsService.exportContractorBankAdvice(clientId, contractorBankFormat);
      const blob = new Blob([res.data], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.setAttribute('download', `contractor_bank_advice_${contractorBankFormat.toLowerCase()}.csv`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Contractor Bank Advice exported!');
    } catch {
      toast.error('Failed to export bank advice');
    }
  }

  function downloadCsvBlob(data, filename) {
    const blob = new Blob([data], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', filename);
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  }

  async function handleDownloadForm24Q() {
    try {
      const res = await opsService.downloadForm24QCSV(clientId, complianceFy, complianceQuarter);
      downloadCsvBlob(res.data, `form24q_${complianceFy}_${complianceQuarter}.csv`);
      toast.success(`Form 24Q (${complianceFy} ${complianceQuarter}) downloaded!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to download Form 24Q CSV');
    }
  }

  async function handleDownloadESIC(runIdOverride) {
    const runId = runIdOverride || selectedReturnRunId || complianceData?.monthlyFilings?.[0]?.run_id;
    if (!runId) {
      toast.error('Select a payroll run first');
      return;
    }
    try {
      const res = await opsService.downloadESICReturnCSV(clientId, { runId });
      downloadCsvBlob(res.data, `esic_challan_${runId}.csv`);
      toast.success('ESIC Challan CSV downloaded!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to download ESIC Challan CSV');
    }
  }

  async function handleDownloadPT(runIdOverride) {
    const runId = runIdOverride || selectedReturnRunId || complianceData?.monthlyFilings?.[0]?.run_id;
    if (!runId) {
      toast.error('Select a payroll run first');
      return;
    }
    try {
      const res = await opsService.downloadPTReturnCSV(clientId, { runId });
      downloadCsvBlob(res.data, `pt_return_${runId}.csv`);
      toast.success('PT Return CSV downloaded!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to download PT Return CSV');
    }
  }

  async function handlePreviewForm16() {
    if (!form16EmployeeId) {
      toast.error('Select an employee to preview Form 16');
      return;
    }
    setForm16Loading(true);
    try {
      const res = await opsService.getEmployeeForm16(clientId, form16EmployeeId, complianceFy);
      setForm16Data(res.data?.data || null);
      setShowForm16Modal(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Form 16');
    } finally {
      setForm16Loading(false);
    }
  }

  async function handleAutoCalculateFnF() {
    if (!fnfForm.employee_id || !fnfForm.last_working_day) {
      return toast.error('Select an employee and last working day first');
    }
    try {
      const res = await opsService.calculateFnFPreview(clientId, {
        employee_id: fnfForm.employee_id,
        last_working_day: fnfForm.last_working_day,
        notice_pay_recovery: fnfForm.notice_pay_recovery,
        other_deductions: fnfForm.other_deductions,
        bonus_pending: fnfForm.bonus_pending,
      });
      const calc = res.data.data;
      setFnfForm((prev) => ({
        ...prev,
        unpaid_salary: calc.unpaid_salary,
        leave_encashment_days: calc.leave_encashment_days,
        leave_encashment_amount: calc.leave_encashment_amount,
        gratuity_amount: calc.gratuity_amount,
        reimbursement_pending: calc.reimbursement_pending,
        loan_recovery: calc.loan_recovery,
        net_settlement: calc.net_settlement,
      }));
      toast.success(`Calculated F&F: ₹${fmt(calc.net_settlement)}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to compute F&F');
    }
  }

  async function handleSaveFnF(e) {
    e.preventDefault();
    try {
      await opsService.saveFnF(clientId, fnfForm);
      toast.success('Full & Final settlement saved!');
      setShowFnFModal(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save F&F');
    }
  }

  async function handleUpdateFnFStatus(fnfId, status) {
    let utr_number;
    if (status === 'PAID') {
      utr_number = window.prompt('Enter F&F Bank Settlement UTR Number:') || 'FNF-PAID';
    }
    try {
      await opsService.updateFnFStatus(clientId, fnfId, { status, utr_number });
      toast.success(`F&F marked ${status}`);
      loadAll();
    } catch {
      toast.error('Failed to update F&F status');
    }
  }

  const tabs = [
    { id: 'compliance', label: 'Compliance & Filings', icon: ShieldCheck },
    { id: 'tax', label: 'IT Declarations (12BB)', icon: FileSpreadsheet },
    { id: 'reimbursements', label: 'Reimbursements', icon: Receipt },
    { id: 'loans', label: 'Loans & Advances', icon: Wallet },
    { id: 'contractors', label: 'Contractors (194C/194J)', icon: Briefcase },
    { id: 'fnf', label: 'Full & Final Exit', icon: UserMinus },
  ];

  if (loading) {
    return <div className="loading-page" style={{ minHeight: 380 }}><div className="spinner" style={{ width: 32, height: 32 }} /></div>;
  }

  return (
    <div style={{ maxWidth: 1240, margin: '0 auto' }}>
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">Finance, Tax & Operations Suite</h1>
          <p className="page-subtitle">
            {selectedClient?.name || 'Client'} · Statutory filings, Form 12BB TDS declarations, claims, loans, contractors & F&F
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={() => navigate(`/clients/${clientId}`)}>
            Client Statutory Settings
          </button>
          <button className="btn btn-primary" onClick={loadAll}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 22, overflowX: 'auto', paddingBottom: 4 }}>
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

      {/* ── TAB 1: COMPLIANCE & FILINGS HUB ───────────────────────────────── */}
      {activeTab === 'compliance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
            <div className="stat-card">
              <div className="stat-label">TAN / Income Tax</div>
              <div className="stat-value" style={{ fontSize: 18 }}>{complianceData?.client?.tan || 'Not Configured'}</div>
              <div className="stat-sub">Auto TDS: {complianceData?.client?.tds_enabled ? 'Enabled ✓' : 'Disabled'}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">EPFO Code</div>
              <div className="stat-value" style={{ fontSize: 18 }}>{complianceData?.client?.pf_code || 'Not Configured'}</div>
              <div className="stat-sub">State: {complianceData?.client?.state || 'Not set'}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">PT & LWF Compliance</div>
              <div className="stat-value" style={{ fontSize: 18 }}>
                {complianceData?.client?.pt_enabled ? 'PT Active' : 'PT Off'} · {complianceData?.client?.lwf_enabled ? 'LWF Active' : 'LWF Off'}
              </div>
              <div className="stat-sub">Configure in Client Settings</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Contractor TDS (194C/194J)</div>
              <div className="stat-value" style={{ fontSize: 18, color: 'var(--accent-light)' }}>₹{fmt(complianceData?.contractorTdsTotal)}</div>
              <div className="stat-sub">Cumulative contractor TDS</div>
            </div>
          </div>

          <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div className="card-title">Statutory Returns &amp; Form 16 Exports</div>
              <div className="card-subtitle">Download Form 24Q TDS, ESIC Challan, Professional Tax returns, and generate printable Form 16 certificates</div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <div className="form-group" style={{ minWidth: 120, marginBottom: 0 }}>
                <label className="form-label">Financial Year</label>
                <select className="form-select" value={complianceFy} onChange={(e) => setComplianceFy(e.target.value)}>
                  {getFyOptions().map((fyOpt) => (
                    <option key={fyOpt} value={fyOpt}>{fyOpt}</option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ minWidth: 110, marginBottom: 0 }}>
                <label className="form-label">Quarter</label>
                <select className="form-select" value={complianceQuarter} onChange={(e) => setComplianceQuarter(e.target.value)}>
                  <option value="Q1">Q1 (Apr-Jun)</option>
                  <option value="Q2">Q2 (Jul-Sep)</option>
                  <option value="Q3">Q3 (Oct-Dec)</option>
                  <option value="Q4">Q4 (Jan-Mar)</option>
                </select>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadForm24Q}>
                <Download size={14} /> Form 24Q CSV
              </button>

              <div className="form-group" style={{ minWidth: 180, marginBottom: 0 }}>
                <label className="form-label">Payroll Period (ESIC / PT)</label>
                <select
                  className="form-select"
                  value={selectedReturnRunId || complianceData?.monthlyFilings?.[0]?.run_id || ''}
                  onChange={(e) => setSelectedReturnRunId(e.target.value)}
                >
                  {(complianceData?.monthlyFilings || []).length === 0 ? (
                    <option value="">No payroll runs</option>
                  ) : (
                    complianceData.monthlyFilings.map((f) => (
                      <option key={f.run_id} value={f.run_id}>
                        {MONTHS[f.month - 1]} {f.year}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleDownloadESIC()}
                disabled={(complianceData?.monthlyFilings || []).length === 0}
              >
                <Download size={14} /> ESIC Challan CSV
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleDownloadPT()}
                disabled={(complianceData?.monthlyFilings || []).length === 0}
              >
                <Download size={14} /> PT Return CSV
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <div className="form-group" style={{ minWidth: 240, marginBottom: 0 }}>
                <label className="form-label">Employee (Form 16 Part A &amp; B)</label>
                <select className="form-select" value={form16EmployeeId} onChange={(e) => setForm16EmployeeId(e.target.value)}>
                  <option value="">Select Employee...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.name} ({emp.roll_no})</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handlePreviewForm16}
                disabled={!form16EmployeeId || form16Loading}
              >
                <FileText size={14} /> {form16Loading ? 'Generating...' : 'Preview & Print Form 16'}
              </button>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div className="card-title">Monthly Statutory Filings & Challan Register</div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-elevated)', fontSize: 11, textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px' }}>Period</th>
                    <th style={{ padding: '12px 16px' }}>EPF (EE+ER)</th>
                    <th style={{ padding: '12px 16px' }}>ESIC (EE+ER)</th>
                    <th style={{ padding: '12px 16px' }}>PT</th>
                    <th style={{ padding: '12px 16px' }}>LWF</th>
                    <th style={{ padding: '12px 16px' }}>TDS 24Q</th>
                    <th style={{ padding: '12px 16px' }}>Bank Settled</th>
                    <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(complianceData?.monthlyFilings || []).length === 0 ? (
                    <tr><td colSpan={8} style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No payroll runs recorded yet.</td></tr>
                  ) : (
                    complianceData.monthlyFilings.map((f) => (
                      <tr key={f.run_id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700 }}>{MONTHS[f.month - 1]} {f.year}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(f.pf_employee + f.pf_employer)}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(f.esi_employee + f.esi_employer)}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(f.pt_total)}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(f.lwf_total)}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(f.tds_24q)}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>₹{fmt(f.net_disbursed)} / ₹{fmt(f.net_total)}</td>
                        <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/clients/${clientId}/payroll/${f.run_id}`)}>
                            Open Bank Advice & ECR
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: IT DECLARATIONS (FORM 12BB) ────────────────────────────── */}
      {activeTab === 'tax' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="card-title">Employee Tax Declarations (Form 12BB)</div>
              <div className="card-subtitle">80C, 80D, HRA Rent & Home Loan declarations applied automatically to monthly TDS</div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowDeclModal(true)}>
              <Plus size={14} /> Add / Update Declaration
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: 11, textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px' }}>Employee</th>
                  <th style={{ padding: '12px 16px' }}>Regime</th>
                  <th style={{ padding: '12px 16px' }}>Sec 80C</th>
                  <th style={{ padding: '12px 16px' }}>Sec 80D</th>
                  <th style={{ padding: '12px 16px' }}>HRA Rent</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Review</th>
                </tr>
              </thead>
              <tbody>
                {declarations.length === 0 ? (
                  <tr><td colSpan={7} style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No IT declarations submitted yet.</td></tr>
                ) : (
                  declarations.map((d) => (
                    <tr key={d.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                      <td style={{ padding: '12px 16px' }}>
                        <strong>{d.employee?.name}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.employee?.roll_no} · FY {d.financial_year}</div>
                      </td>
                      <td style={{ padding: '12px 16px' }}><span className="badge badge-accent">{d.regime}</span></td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(d.sec_80c)}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(d.sec_80d)}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>
                        ₹{fmt(d.hra_rent_annual)}
                        {d.is_metro && <span className="badge badge-accent" style={{ marginLeft: 6, fontSize: 10 }}>Metro 50%</span>}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span className={`badge ${d.status === 'VERIFIED' ? 'badge-success' : d.status === 'REJECTED' ? 'badge-danger' : 'badge-warning'}`}>{d.status}</span>
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => handleReviewDecl(d.id, 'VERIFIED')}><CheckCircle2 size={13} /> Verify</button>
                          <button className="btn btn-ghost btn-sm text-danger" onClick={() => handleReviewDecl(d.id, 'REJECTED')}><XCircle size={13} /></button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 3: REIMBURSEMENTS ─────────────────────────────────────────── */}
      {activeTab === 'reimbursements' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="card-title">Reimbursements & Expense Claims</div>
              <div className="card-subtitle">Approved claims are automatically paid out tax-free in the next payroll run</div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowReimbModal(true)}>
              <Plus size={14} /> Add Expense Claim
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: 11, textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px' }}>Employee</th>
                  <th style={{ padding: '12px 16px' }}>Category & Title</th>
                  <th style={{ padding: '12px 16px' }}>Date</th>
                  <th style={{ padding: '12px 16px' }}>Amount</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {reimbursements.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No reimbursement claims yet.</td></tr>
                ) : (
                  reimbursements.map((r) => (
                    <tr key={r.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                      <td style={{ padding: '12px 16px' }}><strong>{r.employee?.name}</strong><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.employee?.roll_no}</div></td>
                      <td style={{ padding: '12px 16px' }}><span className="badge badge-muted" style={{ marginRight: 6 }}>{r.category}</span>{r.title}</td>
                      <td style={{ padding: '12px 16px', fontSize: 12 }}>{new Date(r.expense_date).toLocaleDateString('en-IN')}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>₹{fmt(r.amount)}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span className={`badge ${r.status === 'PAID' || r.status === 'APPROVED' ? 'badge-success' : r.status === 'REJECTED' ? 'badge-danger' : 'badge-warning'}`}>{r.status}</span>
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        {r.status === 'PENDING' && (
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => handleReimbStatus(r.id, 'APPROVED')}>Approve</button>
                            <button className="btn btn-ghost btn-sm text-danger" onClick={() => handleReimbStatus(r.id, 'REJECTED')}>Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4: LOANS & SALARY ADVANCES ────────────────────────────────── */}
      {activeTab === 'loans' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="card-title">Employee Loans & Salary Advances</div>
              <div className="card-subtitle">Monthly EMI is automatically deducted from Net Pay until remaining balance hits ₹0</div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowLoanModal(true)}>
              <Plus size={14} /> Issue Salary Advance
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: 11, textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px' }}>Employee</th>
                  <th style={{ padding: '12px 16px' }}>Type</th>
                  <th style={{ padding: '12px 16px' }}>Principal</th>
                  <th style={{ padding: '12px 16px' }}>Monthly EMI</th>
                  <th style={{ padding: '12px 16px' }}>Progress</th>
                  <th style={{ padding: '12px 16px' }}>Remaining</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loans.length === 0 ? (
                  <tr><td colSpan={8} style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No loans or advances issued.</td></tr>
                ) : (
                  loans.map((l) => (
                    <tr key={l.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                      <td style={{ padding: '12px 16px' }}><strong>{l.employee?.name}</strong></td>
                      <td style={{ padding: '12px 16px' }}>{l.loan_type.replace('_', ' ')}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(l.principal_amount)}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(l.monthly_emi)}</td>
                      <td style={{ padding: '12px 16px' }}>{l.paid_installments} / {l.total_installments} EMIs</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>₹{fmt(l.remaining_balance)}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span className={`badge ${l.status === 'COMPLETED' ? 'badge-success' : l.status === 'CANCELLED' ? 'badge-danger' : 'badge-accent'}`}>{l.status}</span>
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        {l.status === 'ACTIVE' && (
                          <button className="btn btn-secondary btn-sm" onClick={() => handleLoanStatus(l.id, 'COMPLETED')}>Close Loan</button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 5: CONTRACTORS & FREELANCERS ──────────────────────────────── */}
      {activeTab === 'contractors' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card" style={{ padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary btn-sm" onClick={() => setShowContractorModal(true)}>
                <Plus size={14} /> Add Contractor
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowPayoutModal(true)} disabled={contractors.length === 0}>
                <Plus size={14} /> Record Vendor Invoice
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select className="form-select" style={{ width: 170, fontSize: 12.5, padding: '0 32px 0 10px', height: 34 }} value={contractorBankFormat} onChange={(e) => setContractorBankFormat(e.target.value)}>
                <option value="GENERIC_NEFT">Generic NEFT CSV</option>
                <option value="HDFC_ENET">HDFC E-Net</option>
                <option value="ICICI_CIB">ICICI CIB</option>
                <option value="AXIS_CORP">Axis Corp</option>
                <option value="SBI_CMP">SBI CMP</option>
              </select>
              <button className="btn btn-secondary btn-sm" onClick={handleDownloadContractorAdvice}>
                <Landmark size={13} /> Export Contractor Bank Advice
              </button>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div className="card-title">Contractor Invoices & TDS Deductions (Sec 194C / 194J)</div>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-elevated)', fontSize: 11, textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px' }}>Contractor & PAN</th>
                    <th style={{ padding: '12px 16px' }}>Invoice</th>
                    <th style={{ padding: '12px 16px' }}>Gross</th>
                    <th style={{ padding: '12px 16px' }}>TDS</th>
                    <th style={{ padding: '12px 16px' }}>Net Payable</th>
                    <th style={{ padding: '12px 16px' }}>Status & UTR</th>
                    <th style={{ padding: '12px 16px', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {contractorPayouts.length === 0 ? (
                    <tr><td colSpan={7} style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No contractor payouts recorded yet ({contractors.length} active vendors).</td></tr>
                  ) : (
                    contractorPayouts.map((p) => (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                        <td style={{ padding: '12px 16px' }}>
                          <strong>{p.contractor?.name}</strong>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.contractor?.tds_section} ({p.contractor?.tds_rate}%) · PAN: {p.contractor?.pan || '—'}</div>
                        </td>
                        <td style={{ padding: '12px 16px' }}>{p.invoice_no || '—'} · {new Date(p.invoice_date).toLocaleDateString('en-IN')}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(p.gross_amount)}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>− ₹{fmt(p.tds_amount)}</td>
                        <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--success)' }}>₹{fmt(p.net_amount)}</td>
                        <td style={{ padding: '12px 16px' }}>
                          <span className={`badge ${p.payout_status === 'PAID' ? 'badge-success' : 'badge-warning'}`}>{p.payout_status}</span>
                          {p.utr_number && <div style={{ fontSize: 10, fontFamily: 'var(--font-mono)', marginTop: 2 }}>{p.utr_number}</div>}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                          {p.payout_status !== 'PAID' && (
                            <button className="btn btn-secondary btn-sm" onClick={() => handleMarkContractorPaid(p.id)}>Record UTR Paid</button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 6: FULL & FINAL (F&F) SETTLEMENT ──────────────────────────── */}
      {activeTab === 'fnf' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="card-title">Full & Final (F&F) Exit Settlement Calculator</div>
              <div className="card-subtitle">Automated leave encashment, gratuity eligibility, unpaid salary & loan recovery</div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowFnFModal(true)}>
              <Calculator size={14} /> Compute New F&F
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg-elevated)', fontSize: 11, textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px' }}>Employee</th>
                  <th style={{ padding: '12px 16px' }}>Last Working Day</th>
                  <th style={{ padding: '12px 16px' }}>Salary + Leave + Gratuity</th>
                  <th style={{ padding: '12px 16px' }}>Recoveries</th>
                  <th style={{ padding: '12px 16px' }}>Net F&F</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {fnfList.length === 0 ? (
                  <tr><td colSpan={7} style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No exit settlements computed yet.</td></tr>
                ) : (
                  fnfList.map((f) => (
                    <tr key={f.id} style={{ borderBottom: '1px solid var(--border-subtle)', fontSize: 13 }}>
                      <td style={{ padding: '12px 16px' }}><strong>{f.employee?.name}</strong><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.employee?.roll_no} · {f.exit_reason}</div></td>
                      <td style={{ padding: '12px 16px' }}>{new Date(f.last_working_day).toLocaleDateString('en-IN')}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>₹{fmt(Number(f.unpaid_salary) + Number(f.leave_encashment_amount) + Number(f.gratuity_amount) + Number(f.reimbursement_pending))}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>− ₹{fmt(Number(f.loan_recovery) + Number(f.notice_pay_recovery) + Number(f.other_deductions))}</td>
                      <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--success)' }}>₹{fmt(f.net_settlement)}</td>
                      <td style={{ padding: '12px 16px' }}>
                        <span className={`badge ${f.status === 'PAID' ? 'badge-success' : f.status === 'FINALIZED' ? 'badge-accent' : 'badge-warning'}`}>{f.status}</span>
                        {f.utr_number && <div style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}>{f.utr_number}</div>}
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {f.status === 'DRAFT' && <button className="btn btn-secondary btn-sm" onClick={() => handleUpdateFnFStatus(f.id, 'FINALIZED')}>Finalize Exit</button>}
                          {f.status !== 'PAID' && <button className="btn btn-primary btn-sm" onClick={() => handleUpdateFnFStatus(f.id, 'PAID')}>Mark Paid (UTR)</button>}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── MODALS ────────────────────────────────────────────────────────── */}
      {showDeclModal && (
        <div className="modal-backdrop" onClick={() => setShowDeclModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ fontSize: 17 }}>Form 12BB IT Declaration</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowDeclModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveDecl}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Employee *</label>
                    <select className="form-select" required value={declForm.employee_id} onChange={(e) => setDeclForm({ ...declForm, employee_id: e.target.value })}>
                      <option value="">Select Employee...</option>
                      {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.roll_no})</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Tax Regime *</label>
                    <select className="form-select" value={declForm.regime} onChange={(e) => setDeclForm({ ...declForm, regime: e.target.value })}>
                      <option value="NEW">New Regime (115BAC)</option>
                      <option value="OLD">Old Regime (Exemptions)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Section 80C (Max ₹1.5L)</label>
                    <input type="number" className="form-input" value={declForm.sec_80c} onChange={(e) => setDeclForm({ ...declForm, sec_80c: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Section 80D Medical</label>
                    <input type="number" className="form-input" value={declForm.sec_80d} onChange={(e) => setDeclForm({ ...declForm, sec_80d: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Annual HRA Rent Paid</label>
                    <input type="number" className="form-input" value={declForm.hra_rent_annual} onChange={(e) => setDeclForm({ ...declForm, hra_rent_annual: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">NPS 80CCD(1B) / Home Loan</label>
                    <input type="number" className="form-input" value={declForm.sec_80ccd_1b} onChange={(e) => setDeclForm({ ...declForm, sec_80ccd_1b: e.target.value })} />
                  </div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer', paddingTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(declForm.is_metro)}
                    onChange={(e) => setDeclForm({ ...declForm, is_metro: e.target.checked })}
                  />
                  <span>Metro City — 50% Basic HRA (Delhi / Mumbai / Kolkata / Chennai)</span>
                </label>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowDeclModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Declaration</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showReimbModal && (
        <div className="modal-backdrop" onClick={() => setShowReimbModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ fontSize: 17 }}>Submit Reimbursement Claim</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowReimbModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveReimb}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Employee *</label>
                  <select className="form-select" required value={reimbForm.employee_id} onChange={(e) => setReimbForm({ ...reimbForm, employee_id: e.target.value })}>
                    <option value="">Select Employee...</option>
                    {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.roll_no})</option>)}
                  </select>
                </div>
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Category</label>
                    <select className="form-select" value={reimbForm.category} onChange={(e) => setReimbForm({ ...reimbForm, category: e.target.value })}>
                      <option value="TRAVEL">Travel</option>
                      <option value="MEDICAL">Medical</option>
                      <option value="FUEL">Fuel</option>
                      <option value="TELEPHONE">Telephone / Internet</option>
                      <option value="MEAL">Meal</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Amount (₹) *</label>
                    <input type="number" min={1} required className="form-input" value={reimbForm.amount} onChange={(e) => setReimbForm({ ...reimbForm, amount: e.target.value })} />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Title / Description *</label>
                  <input required className="form-input" placeholder="e.g. Client Site Cab & Flight" value={reimbForm.title} onChange={(e) => setReimbForm({ ...reimbForm, title: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Expense Date *</label>
                  <input type="date" required className="form-input" value={reimbForm.expense_date} onChange={(e) => setReimbForm({ ...reimbForm, expense_date: e.target.value })} />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowReimbModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Submit Claim</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showLoanModal && (
        <div className="modal-backdrop" onClick={() => setShowLoanModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ fontSize: 17 }}>Issue Salary Advance / Loan</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowLoanModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveLoan}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Employee *</label>
                  <select className="form-select" required value={loanForm.employee_id} onChange={(e) => setLoanForm({ ...loanForm, employee_id: e.target.value })}>
                    <option value="">Select Employee...</option>
                    {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.roll_no})</option>)}
                  </select>
                </div>
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Principal (₹) *</label>
                    <input type="number" min={100} required className="form-input" value={loanForm.principal_amount} onChange={(e) => setLoanForm({ ...loanForm, principal_amount: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Installments (Months) *</label>
                    <input type="number" min={1} max={36} required className="form-input" value={loanForm.total_installments} onChange={(e) => setLoanForm({ ...loanForm, total_installments: e.target.value })} />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Reason</label>
                  <input className="form-input" placeholder="e.g. Relocation / Medical advance" value={loanForm.reason} onChange={(e) => setLoanForm({ ...loanForm, reason: e.target.value })} />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowLoanModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create EMI Schedule</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showContractorModal && (
        <div className="modal-backdrop" onClick={() => setShowContractorModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ fontSize: 17 }}>Add Contractor / Vendor</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowContractorModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveContractor}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-grid">
                  <div className="form-group"><label className="form-label">Vendor / Name *</label><input required className="form-input" value={contractorForm.name} onChange={(e) => setContractorForm({ ...contractorForm, name: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">PAN</label><input className="form-input" value={contractorForm.pan} onChange={(e) => setContractorForm({ ...contractorForm, pan: e.target.value.toUpperCase() })} /></div>
                  <div className="form-group">
                    <label className="form-label">TDS Section</label>
                    <select className="form-select" value={contractorForm.tds_section} onChange={(e) => {
                      const sec = e.target.value;
                      const rate = sec === '194J' ? 10 : sec === '194C_COMP' ? 2 : sec === '194C_IND' ? 1 : 0;
                      setContractorForm({ ...contractorForm, tds_section: sec, tds_rate: rate });
                    }}>
                      <option value="194J">194J Professional (10%)</option>
                      <option value="194C_IND">194C Individual (1%)</option>
                      <option value="194C_COMP">194C Company (2%)</option>
                      <option value="NONE">Exempt (0%)</option>
                    </select>
                  </div>
                  <div className="form-group"><label className="form-label">TDS Rate (%)</label><input type="number" step="0.5" className="form-input" value={contractorForm.tds_rate} onChange={(e) => setContractorForm({ ...contractorForm, tds_rate: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Bank Name</label><input className="form-input" value={contractorForm.bank_name} onChange={(e) => setContractorForm({ ...contractorForm, bank_name: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Bank Account No.</label><input className="form-input" value={contractorForm.bank_account_no} onChange={(e) => setContractorForm({ ...contractorForm, bank_account_no: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">IFSC Code</label><input className="form-input" value={contractorForm.bank_ifsc} onChange={(e) => setContractorForm({ ...contractorForm, bank_ifsc: e.target.value.toUpperCase() })} /></div>
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowContractorModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Contractor</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPayoutModal && (
        <div className="modal-backdrop" onClick={() => setShowPayoutModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ fontSize: 17 }}>Record Contractor Invoice & TDS</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowPayoutModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSavePayout}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Contractor *</label>
                  <select className="form-select" required value={payoutForm.contractor_id} onChange={(e) => setPayoutForm({ ...payoutForm, contractor_id: e.target.value })}>
                    <option value="">Select Contractor...</option>
                    {contractors.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.tds_section} · {c.tds_rate}%)</option>)}
                  </select>
                </div>
                <div className="form-grid">
                  <div className="form-group"><label className="form-label">Invoice No.</label><input className="form-input" value={payoutForm.invoice_no} onChange={(e) => setPayoutForm({ ...payoutForm, invoice_no: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Invoice Date *</label><input type="date" required className="form-input" value={payoutForm.invoice_date} onChange={(e) => setPayoutForm({ ...payoutForm, invoice_date: e.target.value })} /></div>
                </div>
                <div className="form-group"><label className="form-label">Gross Invoice Amount (₹) *</label><input type="number" min={1} required className="form-input" value={payoutForm.gross_amount} onChange={(e) => setPayoutForm({ ...payoutForm, gross_amount: e.target.value })} /></div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowPayoutModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Record Payout</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showFnFModal && (
        <div className="modal-backdrop" onClick={() => setShowFnFModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <h3 className="modal-title" style={{ fontSize: 17 }}>Full & Final (F&F) Settlement Calculator</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowFnFModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveFnF}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-grid">
                  <div className="form-group">
                    <label className="form-label">Exiting Employee *</label>
                    <select className="form-select" required value={fnfForm.employee_id} onChange={(e) => setFnfForm({ ...fnfForm, employee_id: e.target.value })}>
                      <option value="">Select Employee...</option>
                      {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.name} ({emp.roll_no})</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Last Working Day *</label>
                    <input type="date" required className="form-input" value={fnfForm.last_working_day} onChange={(e) => setFnfForm({ ...fnfForm, last_working_day: e.target.value })} />
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={handleAutoCalculateFnF}>
                  <Calculator size={14} /> Auto-Calculate Unpaid Salary, Leave Encashment, Gratuity & Loans
                </button>
                <div className="form-grid">
                  <div className="form-group"><label className="form-label">Unpaid Salary (₹)</label><input type="number" className="form-input" value={fnfForm.unpaid_salary} onChange={(e) => setFnfForm({ ...fnfForm, unpaid_salary: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Leave Encashment (₹)</label><input type="number" className="form-input" value={fnfForm.leave_encashment_amount} onChange={(e) => setFnfForm({ ...fnfForm, leave_encashment_amount: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Gratuity (₹)</label><input type="number" className="form-input" value={fnfForm.gratuity_amount} onChange={(e) => setFnfForm({ ...fnfForm, gratuity_amount: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Loan Recovery (−₹)</label><input type="number" className="form-input" value={fnfForm.loan_recovery} onChange={(e) => setFnfForm({ ...fnfForm, loan_recovery: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Notice Pay Recovery (−₹)</label><input type="number" className="form-input" value={fnfForm.notice_pay_recovery} onChange={(e) => setFnfForm({ ...fnfForm, notice_pay_recovery: e.target.value })} /></div>
                  <div className="form-group"><label className="form-label">Net Settlement Payable (₹)</label><input type="number" className="form-input" style={{ fontWeight: 700 }} value={fnfForm.net_settlement} onChange={(e) => setFnfForm({ ...fnfForm, net_settlement: e.target.value })} /></div>
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowFnFModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save F&F Draft</button>
              </div>
            </form>
          </div>
        </div>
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
                Form 16 Preview — {form16Data.partA?.employee?.name} (FY {form16Data.financial_year})
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => printElement(form16Ref.current, `Form16_${form16Data.partA?.employee?.roll_no || 'Employee'}_${form16Data.financial_year}`)}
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
                <Form16Certificate form16={form16Data} client={selectedClient} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
