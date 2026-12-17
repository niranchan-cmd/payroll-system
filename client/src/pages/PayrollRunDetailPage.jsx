import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useClient } from '../context/ClientContext';
import api from '../services/api';
import opsService from '../services/ops.service';
import {
  Download, Lock, ChevronDown, ChevronUp, CheckCircle, Clock,
  ArrowLeft, FileText, Printer, Eye, Edit3, Trash2, Landmark, ShieldCheck, Check, X, Mail
} from 'lucide-react';
import toast from 'react-hot-toast';
import PayslipModal from '../components/PayslipModal';
import BulkPayslipsModal from '../components/BulkPayslipsModal';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmt(n) { return Number(n || 0).toLocaleString('en-IN'); }

function EntryRow({ entry, onOpenPayslip, onOpenUtr }) {
  const [expanded, setExpanded] = useState(false);
  const comps = entry.components?.included || [];
  const payoutStatus = entry.payout_status || 'PENDING';
  const payoutBadgeClass =
    payoutStatus === 'PAID'
      ? 'badge-success'
      : payoutStatus === 'FILE_EXPORTED'
      ? 'badge-accent'
      : payoutStatus === 'ON_HOLD'
      ? 'badge-danger'
      : 'badge-warning';

  return (
    <>
      <tr
        onClick={() => setExpanded((p) => !p)}
        style={{ cursor: 'pointer', background: expanded ? 'var(--accent-dim)' : '', transition: 'background 150ms' }}
        onMouseEnter={(e) => { if (!expanded) e.currentTarget.style.background = 'var(--bg-hover)'; }}
        onMouseLeave={(e) => { if (!expanded) e.currentTarget.style.background = ''; }}
      >
        <td style={{ padding: '14px 16px' }}>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{entry.employee?.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            {entry.employee?.roll_no} · {entry.employee?.designation}
          </div>
        </td>
        <td style={{ padding: '14px 16px', textAlign: 'right', fontSize: 13 }}>
          {entry.is_prorated
            ? <span style={{ color: 'var(--warning)' }}>{entry.days_worked}/{entry.total_days_in_month}d*</span>
            : <span style={{ color: 'var(--text-secondary)' }}>{entry.total_days_in_month}d</span>}
        </td>
        <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13 }}>₹{fmt(entry.gross_salary)}</td>
        <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--danger)' }}>₹{fmt(entry.employee_pf)}</td>
        <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--danger)' }}>₹{fmt(entry.employee_esi)}</td>
        <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--danger)' }}>₹{fmt(Number(entry.professional_tax || 0) + Number(entry.tds_deducted || 0) + Number(entry.lwf_employee || 0))}</td>
        <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 14, color: 'var(--success)' }}>₹{fmt(entry.net_pay)}</td>
        <td style={{ padding: '14px 16px', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`badge ${payoutBadgeClass}`}
            style={{ border: 'none', cursor: 'pointer', fontSize: 10 }}
            onClick={() => onOpenUtr(entry)}
            title="Click to update bank payout status / UTR"
          >
            {payoutStatus.replace('_', ' ')}
          </button>
          {entry.utr_number && (
            <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
              {entry.utr_number}
            </div>
          )}
        </td>
        <td style={{ padding: '14px 16px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ fontSize: 12, padding: '4px 8px' }}
            onClick={() => onOpenPayslip(entry)}
            title="View & Download Payslip"
          >
            <FileText size={13} /> Payslip
          </button>
        </td>
        <td style={{ padding: '14px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </td>
      </tr>
      {expanded && (
        <tr style={{ background: 'rgba(79,110,247,0.05)' }}>
          <td colSpan={10} style={{ padding: '0 16px 20px 32px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, paddingTop: 16 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 8 }}>Earnings</div>
                {comps.map((c, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {c.name}
                      {entry.is_prorated && <span style={{ fontSize: 10, color: 'var(--warning)', marginLeft: 4 }}>(prorated)</span>}
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>₹{fmt(c.prorated ?? c.monthly)}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                  <span>Gross Salary</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>₹{fmt(entry.gross_salary)}</span>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 8 }}>Deductions</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Employee PF (12% of Basic)</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>− ₹{fmt(entry.employee_pf)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Employee ESI (0.75% of Gross)</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>− ₹{fmt(entry.employee_esi)}</span>
                </div>
                {Number(entry.professional_tax || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Professional Tax (PT)</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>− ₹{fmt(entry.professional_tax)}</span>
                  </div>
                )}
                {Number(entry.tds_deducted || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Income Tax (TDS)</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>− ₹{fmt(entry.tds_deducted)}</span>
                  </div>
                )}
                {Number(entry.loan_deduction || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Loan / Advance EMI</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--danger)' }}>− ₹{fmt(entry.loan_deduction)}</span>
                  </div>
                )}
                {Number(entry.reimbursements_amount || 0) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                    <span style={{ color: 'var(--success)' }}>Approved Reimbursements</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>+ ₹{fmt(entry.reimbursements_amount)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', fontSize: 14, fontWeight: 700 }}>
                  <span>Net Pay</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>₹{fmt(entry.net_pay)}</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', paddingTop: 4, borderTop: '1px solid var(--border-subtle)' }}>
                  Employer PF: ₹{fmt(entry.employer_pf)} | Employer ESI: ₹{fmt(entry.employer_esi)}
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function PayrollRunDetailPage() {
  const { id: clientId, runId } = useParams();
  const navigate = useNavigate();
  const { selectedClient } = useClient();
  const [run, setRun] = useState(null);
  const [loading, setLoading] = useState(true);
  const [finalizing, setFinalizing] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [error, setError] = useState(null);

  // Payslip Modals state
  const [activePayslipEntry, setActivePayslipEntry] = useState(null);
  const [showBulkPayslips, setShowBulkPayslips] = useState(false);

  // Bank Advice & UTR / Statutory State
  const [bankFormat, setBankFormat] = useState('GENERIC_NEFT');
  const [utrModalEntry, setUtrModalEntry] = useState(null);
  const [utrForm, setUtrForm] = useState({ payout_status: 'PAID', utr_number: '' });
  const [bulkUtrInput, setBulkUtrInput] = useState('');
  const [showBulkUtrModal, setShowBulkUtrModal] = useState(false);
  const [statutorySummary, setStatutorySummary] = useState(null);
  const [showStatutoryModal, setShowStatutoryModal] = useState(false);

  async function handleDownloadBankAdvice() {
    try {
      const res = await opsService.downloadBankAdvice(clientId, runId, bankFormat, true);
      const blob = new Blob([res.data], { type: 'text/csv' });
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `bank_advice_${bankFormat.toLowerCase()}_${MONTHS[run.month - 1]}_${run.year}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
      toast.success(`Bank Advice (${bankFormat}) downloaded! Pending rows marked FILE EXPORTED.`);
      fetchRun();
    } catch {
      toast.error('Failed to generate bank advice file.');
    }
  }

  async function handleDownloadECR() {
    try {
      const res = await opsService.downloadPayrollECR(clientId, runId);
      const blob = new Blob([res.data], { type: 'text/plain' });
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `EPFO_ECR_${MONTHS[run.month - 1]}_${run.year}.txt`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
      toast.success('EPFO ECR (.txt) downloaded!');
    } catch {
      toast.error('Failed to export EPFO ECR.');
    }
  }

  async function handleOpenStatutory() {
    try {
      const res = await opsService.getStatutorySummary(clientId, runId);
      setStatutorySummary(res.data.data);
      setShowStatutoryModal(true);
    } catch {
      toast.error('Failed to load statutory challan summary.');
    }
  }

  async function handleSaveSingleUtr(e) {
    e.preventDefault();
    if (!utrModalEntry) return;
    try {
      await opsService.updateEntryPayouts(clientId, runId, [
        {
          entry_id: utrModalEntry.id,
          payout_status: utrForm.payout_status,
          utr_number: utrForm.utr_number,
        },
      ]);
      toast.success('Payout status & UTR updated!');
      setUtrModalEntry(null);
      fetchRun();
    } catch {
      toast.error('Failed to update payout status.');
    }
  }

  async function handleSaveBulkUtr(e) {
    e.preventDefault();
    if (!run?.entries?.length) return;
    try {
      const updates = run.entries
        .filter((en) => en.payout_status !== 'ON_HOLD')
        .map((en) => ({
          entry_id: en.id,
          payout_status: 'PAID',
          utr_number: bulkUtrInput.trim() || en.utr_number || 'BATCH-PAID',
        }));
      await opsService.updateEntryPayouts(clientId, runId, updates);
      toast.success(`Marked ${updates.length} payouts as PAID!`);
      setShowBulkUtrModal(false);
      setBulkUtrInput('');
      fetchRun();
    } catch {
      toast.error('Failed to mark batch paid.');
    }
  }

  const fetchRun = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get(`/clients/${clientId}/payroll/${runId}`);
      setRun(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load payroll run');
    } finally {
      setLoading(false);
    }
  }, [clientId, runId]);

  useEffect(() => { fetchRun(); }, [fetchRun]);

  const handleFinalize = async () => {
    if (!window.confirm('Finalize this payroll run? Once finalized, calculations and attendance will be permanently locked for compliance.')) return;
    setFinalizing(true);
    try {
      await api.post(`/clients/${clientId}/payroll/${runId}/finalize`);
      toast.success('Payroll finalized successfully!');
      fetchRun();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Finalization failed');
    } finally {
      setFinalizing(false);
    }
  };

  const handleDiscard = async () => {
    if (!window.confirm('Are you sure you want to discard this draft payroll run? All draft calculations will be deleted.')) return;
    try {
      await api.delete(`/clients/${clientId}/payroll/${runId}`);
      toast.success('Draft payroll run discarded.');
      navigate(`/clients/${clientId}/payroll`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to discard draft.');
    }
  };

  const handleEmailPayslips = async () => {
    setEmailing(true);
    try {
      const res = await opsService.emailPayrollPayslips(clientId, runId);
      const data = res.data?.data || {};
      if (data.configured === false) {
        toast.error(
          `SMTP is not configured on the server (skipped ${data.skipped ?? 0} payslip(s)). Configure SMTP_HOST, SMTP_USER, and SMTP_PASS to enable email delivery.`
        );
      } else {
        toast.success(
          `Payslip emails dispatched: ${data.sent ?? 0} sent, ${data.skipped ?? 0} skipped${data.failed ? `, ${data.failed} failed` : ''}.`
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to dispatch payslip emails.');
    } finally {
      setEmailing(false);
    }
  };

  if (loading) return <div className="loading-page" style={{ minHeight: 400 }}><div className="spinner" style={{ width: 32, height: 32 }} /></div>;
  if (error) return <div className="alert alert-danger" style={{ margin: 32 }}>{error}</div>;
  if (!run) return null;

  const t = run.totals;
  const periodLabel = `${MONTHS[run.month - 1]} ${run.year}`;
  const clientData = run.client || selectedClient;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/clients/${clientId}/payroll`)}>
              <ArrowLeft size={14} /> Back
            </button>
            <span className={`badge ${run.status === 'FINALIZED' ? 'badge-success' : 'badge-warning'}`}>
              {run.status === 'FINALIZED' ? <CheckCircle size={11} /> : <Clock size={11} />}
              {run.status}
            </span>
            {run.run_type && run.run_type !== 'REGULAR' && (
              <span className="badge badge-accent">{run.run_type}</span>
            )}
          </div>
          <h1 className="page-title">Payroll — {periodLabel}</h1>
          <p className="page-subtitle">{clientData?.name} · Run by {run.run_by_user?.name}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {run.status === 'DRAFT' && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => navigate(`/clients/${clientId}/payroll/run?month=${run.month}&year=${run.year}&run_type=${run.run_type || 'REGULAR'}`)}
                title="Edit working days, LOP, and attendance for this draft"
              >
                <Edit3 size={15} /> Edit Draft & Attendance
              </button>
              <button
                type="button"
                className="btn btn-ghost text-danger"
                onClick={handleDiscard}
                title="Delete this draft run"
              >
                <Trash2 size={15} /> Discard Draft
              </button>
            </>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowBulkPayslips(true)}
            title="Download / Print all payslips"
          >
            <FileText size={15} /> Bulk Payslips (All Employees)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={async () => {
              try {
                const res = await api.get(`/clients/${clientId}/payroll/${runId}/export`, {
                  responseType: 'blob',
                });
                const blob = new Blob([res.data], { type: 'text/csv' });
                const blobUrl = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = blobUrl;
                link.setAttribute('download', `payroll_${clientData?.name || 'client'}_${periodLabel}.csv`);
                document.body.appendChild(link);
                link.click();
                link.remove();
                window.URL.revokeObjectURL(blobUrl);
                toast.success('CSV exported successfully!');
              } catch (err) {
                toast.error('Failed to export CSV.');
              }
            }}
          >
            <Download size={15} /> Export CSV
          </button>
          {run.status === 'FINALIZED' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleEmailPayslips}
              disabled={emailing}
              title="Send payslip summary emails to employees with an email address"
            >
              {emailing ? <span className="spinner" style={{ width: 15, height: 15 }} /> : <Mail size={15} />}
              {emailing ? 'Sending...' : 'Email Payslips'}
            </button>
          )}
          {run.status === 'DRAFT' && (
            <button className="btn btn-primary" onClick={handleFinalize} disabled={finalizing}>
              {finalizing ? <span className="spinner" style={{ width: 15, height: 15 }} /> : <Lock size={15} />}
              Finalize Payroll
            </button>
          )}
        </div>
      </div>

      {/* DRAFT Notice Banner */}
      {run.status === 'DRAFT' && (
        <div className="card" style={{
          marginBottom: 20,
          padding: '12px 18px',
          background: 'rgba(245, 158, 11, 0.08)',
          borderColor: 'rgba(245, 158, 11, 0.3)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Clock size={18} style={{ color: 'var(--warning)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
                This payroll is currently in DRAFT status
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                You can adjust attendance / working days (LOP), re-calculate, or discard this draft anytime before clicking <strong>Finalize Payroll</strong>.
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => navigate(`/clients/${clientId}/payroll/run?month=${run.month}&year=${run.year}`)}
          >
            <Edit3 size={13} /> Edit Days Worked / Attendance
          </button>
        </div>
      )}

      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, marginBottom: 28 }}>
        {[
          { label: 'Employees', value: t.employee_count },
          { label: 'Total Gross', value: `₹${fmt(t.total_gross)}`, color: 'var(--text-primary)' },
          { label: 'Emp PF', value: `₹${fmt(t.total_pf)}`, color: 'var(--danger)' },
          { label: 'Emp ESI', value: `₹${fmt(t.total_esi)}`, color: 'var(--danger)' },
          { label: 'Net Pay', value: `₹${fmt(t.total_net_pay)}`, color: 'var(--success)' },
        ].map((s) => (
          <div key={s.label} className="stat-card">
            <div className="stat-label">{s.label}</div>
            <div className="stat-value" style={{ fontSize: 18, color: s.color, fontFamily: typeof s.value === 'string' ? 'var(--font-mono)' : undefined }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Employer contributions & Bank Advice Bar */}
      <div className="card" style={{ marginBottom: 20, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          <strong>Employer Contributions:</strong> PF ₹{fmt(t.total_employer_pf)} · ESI ₹{fmt(t.total_employer_esi)}
          {Number(t.total_employer_lwf || 0) > 0 && ` · LWF ₹${fmt(t.total_employer_lwf)}`}
          <span style={{ marginLeft: 12, color: 'var(--accent-light)', fontWeight: 700 }}>
            Payouts Settled: {t.paid_count || 0} / {t.employee_count}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="form-select"
            style={{ width: 170, padding: '0 32px 0 10px', height: 34, fontSize: 12.5 }}
            value={bankFormat}
            onChange={(e) => setBankFormat(e.target.value)}
          >
            <option value="GENERIC_NEFT">Generic NEFT / IMPS CSV</option>
            <option value="HDFC_ENET">HDFC Bank E-Net</option>
            <option value="ICICI_CIB">ICICI Corporate CIB</option>
            <option value="AXIS_CORP">Axis Corporate</option>
            <option value="SBI_CMP">SBI CMP Bulk</option>
          </select>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadBankAdvice}>
            <Landmark size={13} /> Bank Advice File
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowBulkUtrModal(true)}>
            <Check size={13} /> Mark Batch Paid (UTR)
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadECR}>
            <Download size={13} /> EPFO ECR (.txt)
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleOpenStatutory}>
            <ShieldCheck size={13} /> Statutory Challans
          </button>
        </div>
      </div>

      {/* Employee table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span className="card-title">Employee-wise Breakdown</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>Click any row to expand earnings & deductions</span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {run.entries.length} employee{run.entries.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg-elevated)' }}>
                {['Employee', 'Days', 'Gross', 'Emp PF', 'Emp ESI', 'PT/TDS/LWF', 'Net Pay', 'Bank Payout', 'Payslip', ''].map((h) => (
                  <th key={h} style={{ padding: '10px 16px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', textAlign: h === 'Employee' || h === '' ? 'left' : h === 'Bank Payout' ? 'center' : 'right', borderBottom: '1px solid var(--border-subtle)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {run.entries.map((e) => (
                <EntryRow
                  key={e.id}
                  entry={e}
                  onOpenPayslip={(entry) => setActivePayslipEntry(entry)}
                  onOpenUtr={(entry) => {
                    setUtrModalEntry(entry);
                    setUtrForm({
                      payout_status: entry.payout_status === 'PENDING' ? 'PAID' : (entry.payout_status || 'PAID'),
                      utr_number: entry.utr_number || '',
                    });
                  }}
                />
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: 'var(--accent-dim)', borderTop: '2px solid var(--accent)' }}>
                <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--accent-light)' }} colSpan={2}>Totals</td>
                <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--accent-light)' }}>₹{fmt(t.total_gross)}</td>
                <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--danger)' }}>₹{fmt(t.total_pf)}</td>
                <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--danger)' }}>₹{fmt(t.total_esi)}</td>
                <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--danger)' }}>₹{fmt(Number(t.total_pt || 0) + Number(t.total_tds || 0) + Number(t.total_lwf || 0))}</td>
                <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--success)' }}>₹{fmt(t.total_net_pay)}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Individual Employee Payslip Modal */}
      {activePayslipEntry && (
        <PayslipModal
          entry={activePayslipEntry}
          client={clientData}
          run={run}
          onClose={() => setActivePayslipEntry(null)}
        />
      )}

      {/* Bulk Payslips (All Employees) Modal */}
      {showBulkPayslips && (
        <BulkPayslipsModal
          entries={run.entries}
          client={clientData}
          run={run}
          onClose={() => setShowBulkPayslips(false)}
        />
      )}

      {/* Individual UTR / Payout Modal */}
      {utrModalEntry && (
        <div className="modal-backdrop" onClick={() => setUtrModalEntry(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title" style={{ fontSize: 17 }}>Update Bank Payout Status</h3>
                <p className="modal-subtitle">{utrModalEntry.employee?.name} · ₹{fmt(utrModalEntry.net_pay)}</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setUtrModalEntry(null)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveSingleUtr}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Payout Status</label>
                  <select className="form-select" value={utrForm.payout_status} onChange={(e) => setUtrForm({ ...utrForm, payout_status: e.target.value })}>
                    <option value="PENDING">Pending</option>
                    <option value="FILE_EXPORTED">Bank File Exported</option>
                    <option value="PAID">Paid (Settled via Corporate Bank)</option>
                    <option value="ON_HOLD">On Hold</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">UTR / Bank Transaction Reference</label>
                  <input className="form-input" placeholder="e.g. HDFCN26338491022" value={utrForm.utr_number} onChange={(e) => setUtrForm({ ...utrForm, utr_number: e.target.value })} />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setUtrModalEntry(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Settlement</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch UTR Settlement Modal */}
      {showBulkUtrModal && (
        <div className="modal-backdrop" onClick={() => setShowBulkUtrModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title" style={{ fontSize: 17 }}>Record Batch Bank Settlement</h3>
                <p className="modal-subtitle">Mark all active payouts in {periodLabel} as PAID after your bank upload</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowBulkUtrModal(false)}><X size={16} /></button>
            </div>
            <form onSubmit={handleSaveBulkUtr}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Batch UTR / Bank Reference No.</label>
                  <input className="form-input" placeholder="e.g. NEFT-BATCH-20261204" value={bulkUtrInput} onChange={(e) => setBulkUtrInput(e.target.value)} required />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowBulkUtrModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Confirm Batch Paid</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Statutory Challan Summary Modal */}
      {showStatutoryModal && statutorySummary && (
        <div className="modal-backdrop" onClick={() => setShowStatutoryModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620, background: 'var(--bg-card)' }}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title" style={{ fontSize: 17 }}>Statutory Compliance & Challan Summary — {statutorySummary.period}</h3>
                <p className="modal-subtitle">Totals ready for EPFO, ESIC, State PT/LWF, and TRACES Form 24Q</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowStatutoryModal(false)}><X size={16} /></button>
            </div>
            <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>EPFO Provident Fund</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>₹{fmt(statutorySummary.pf.employee_share + statutorySummary.pf.employer_share)}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  EE: ₹{fmt(statutorySummary.pf.employee_share)} · ER: ₹{fmt(statutorySummary.pf.employer_share)}
                </div>
                {statutorySummary.pf.missing_uan_count > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--warning)', marginTop: 6 }}>⚠ {statutorySummary.pf.missing_uan_count} employees missing UAN</div>
                )}
              </div>
              <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>ESIC Monthly Return</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>₹{fmt(statutorySummary.esic.employee_share + statutorySummary.esic.employer_share)}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  EE: ₹{fmt(statutorySummary.esic.employee_share)} · ER: ₹{fmt(statutorySummary.esic.employer_share)}
                </div>
              </div>
              <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>TDS Challan 281 / 24Q</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>₹{fmt(statutorySummary.tds_24q.total_tds)}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>TAN: {statutorySummary.tds_24q.tan}</div>
                {statutorySummary.tds_24q.missing_pan_count > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--warning)', marginTop: 6 }}>⚠ {statutorySummary.tds_24q.missing_pan_count} employees missing PAN</div>
                )}
              </div>
              <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>PT ({statutorySummary.pt.state}) & LWF</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>₹{fmt(statutorySummary.pt.total_pt + statutorySummary.lwf.employee_share + statutorySummary.lwf.employer_share)}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  PT: ₹{fmt(statutorySummary.pt.total_pt)} · LWF: ₹{fmt(statutorySummary.lwf.employee_share + statutorySummary.lwf.employer_share)}
                </div>
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn btn-secondary" onClick={handleDownloadECR}><Download size={14} /> Download EPFO ECR (.txt)</button>
              <button className="btn btn-primary" onClick={() => setShowStatutoryModal(false)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
