import { numberToIndianWords } from '../utils/numberToWords';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  });
}

export default function PayslipDocument({ entry, client, run }) {
  if (!entry) return null;

  const compObj = entry.components && !Array.isArray(entry.components) ? entry.components : {};
  const comps = Array.isArray(compObj.included)
    ? compObj.included
    : Array.isArray(entry.components)
      ? entry.components
      : [];
  const monthName = MONTH_NAMES[(run?.month || 1) - 1];
  const year = run?.year || new Date().getFullYear();

  const employee = {
    name: entry.employee?.name || entry.name || '',
    roll_no: entry.employee?.roll_no || entry.roll_no || '',
    designation: entry.employee?.designation || entry.designation || '',
    department: entry.employee?.department || entry.department || '',
    tax_regime: entry.employee?.tax_regime || entry.tax_regime || 'NEW',
    start_date: entry.employee?.start_date || entry.start_date || null,
    pan: entry.employee?.pan || entry.pan || null,
    uan: entry.employee?.uan || entry.uan || null,
    bank_account_no: entry.employee?.bank_account_no || null,
    bank_name: entry.employee?.bank_name || null,
  };
  const brandColor = client?.brand_color && /^#[0-9A-Fa-f]{6}$/.test(client.brand_color) ? client.brand_color : '#0F5132';
  const clientName = client?.name || 'Company Name';
  const clientReg = [
    client?.registration_no ? `CIN/Reg: ${client.registration_no}` : null,
    client?.pan ? `PAN: ${client.pan}` : null,
  ].filter(Boolean).join(' | ');
  const clientAddr = [client?.address, client?.state].filter(Boolean).join(', ');

  let basic = Number(entry.basic_salary ?? entry.basic ?? 0);
  // Fallback to basic component in comps if basic is not directly set
  if (basic === 0) {
    const basicComp = comps.find((c) => c?.name?.toLowerCase().includes('basic'));
    if (basicComp) {
      basic = Number(basicComp.prorated ?? basicComp.monthly ?? 0);
    }
  }

  const gross = Number(entry.gross_salary || 0);
  const employeePf = Number(entry.employee_pf || 0);
  const employeeEsi = Number(entry.employee_esi || 0);
  const professionalTax = Number(entry.professional_tax || compObj.professional_tax || 0);
  const lwfEmployee = Number(entry.lwf_employee || compObj.lwf_employee || 0);
  const tdsDeducted = Number(entry.tds_deducted || compObj.tds_deducted || 0);
  const loanDeduction = Number(entry.loan_deduction || compObj.loan_deduction || 0);
  const reimbursementsAmount = Number(entry.reimbursements_amount || compObj.reimbursements_amount || 0);
  const totalDeductions = Number(entry.total_deductions || 0);
  const netPay = Number(entry.net_pay || 0);
  const employerPf = Number(entry.employer_pf || 0);
  const employerEsi = Number(entry.employer_esi || 0);
  const lwfEmployer = Number(entry.lwf_employer || compObj.lwf_employer || 0);
  const otHours = Number(entry.ot_hours || compObj.ot_hours || 0);
  const otAmount = Number(entry.ot_amount || compObj.ot_amount || 0);
  const derivedOtRate = otHours > 0 && otAmount > 0 ? Math.round(otAmount / otHours) : 0;

  // Group earnings vs deductions vs employer cost
  const earningsList = [];
  const deductionsList = [];
  const employerCostList = [];

  // Always list Basic
  earningsList.push({ name: 'Basic Salary', amount: basic });

  // HRA
  const hraComp = comps.find((c) => c?.name?.toLowerCase().includes('hra'));
  if (hraComp) {
    earningsList.push({ name: 'House Rent Allowance (HRA)', amount: hraComp.prorated ?? hraComp.monthly });
  } else if (entry.hra && Number(entry.hra) > 0) {
    earningsList.push({ name: 'House Rent Allowance (HRA)', amount: Number(entry.hra) });
  }

  // Other dynamic earnings
  comps.forEach((c) => {
    if (!c?.name) return;
    const lname = c.name.toLowerCase();
    if (lname.includes('basic') || lname.includes('hra')) return;

    if (lname.includes('employer') || lname.includes('lwf employer')) {
      employerCostList.push({ name: c.name, amount: c.prorated ?? c.monthly });
    } else if (lname.includes('pt') || lname.includes('professional tax') || lname.includes('lwf employee') || lname.includes('employee pf') || lname.includes('esi') || lname.includes('tds')) {
      // It's a deduction component
      if (!lname.includes('employee pf') && !lname.includes('esi')) {
        deductionsList.push({ name: c.name, amount: c.prorated ?? c.monthly });
      }
    } else {
      earningsList.push({ name: c.name, amount: c.prorated ?? c.monthly });
    }
  });

  // Fallback if comps was empty but other_allowances exists
  if (earningsList.length === 1 && entry.other_allowances && Number(entry.other_allowances) > 0) {
    earningsList.push({ name: 'Special Allowance', amount: Number(entry.other_allowances) });
  }

  // Standard deductions
  if (employeePf > 0) {
    deductionsList.unshift({ name: 'Provident Fund (PF)', amount: employeePf });
  }
  if (employeeEsi > 0) {
    deductionsList.push({ name: 'Employee State Insurance (ESI)', amount: employeeEsi });
  }
  if (professionalTax > 0 && !deductionsList.some((d) => d.name.toLowerCase().includes('professional tax') || d.name.toLowerCase() === 'pt')) {
    deductionsList.push({ name: 'Professional Tax (PT)', amount: professionalTax });
  }
  if (lwfEmployee > 0 && !deductionsList.some((d) => d.name.toLowerCase().includes('lwf'))) {
    deductionsList.push({ name: 'Labour Welfare Fund (LWF)', amount: lwfEmployee });
  }
  if (tdsDeducted > 0 && !deductionsList.some((d) => d.name.toLowerCase().includes('tds'))) {
    deductionsList.push({ name: 'Income Tax (TDS)', amount: tdsDeducted });
  }
  if (loanDeduction > 0) {
    deductionsList.push({ name: 'Loan / Advance EMI Recovery', amount: loanDeduction });
  }
  if (reimbursementsAmount > 0) {
    earningsList.push({ name: 'Approved Reimbursements (Non-Taxable)', amount: reimbursementsAmount });
  }

  // Employer standard items
  if (employerPf > 0 && !employerCostList.some(c => c.name.toLowerCase().includes('pf'))) {
    employerCostList.push({ name: 'Employer PF', amount: employerPf });
  }
  if (employerEsi > 0 && !employerCostList.some(c => c.name.toLowerCase().includes('esi'))) {
    employerCostList.push({ name: 'Employer ESI', amount: employerEsi });
  }
  if (lwfEmployer > 0 && !employerCostList.some(c => c.name.toLowerCase().includes('lwf'))) {
    employerCostList.push({ name: 'Employer LWF', amount: lwfEmployer });
  }

  // Balance out rows for side-by-side alignment
  const maxRows = Math.max(earningsList.length, deductionsList.length, 1);
  const rows = [];
  for (let i = 0; i < maxRows; i++) {
    rows.push({
      earning: earningsList[i] || null,
      deduction: deductionsList[i] || null,
    });
  }

  const netPayInWords = numberToIndianWords(netPay);

  return (
    <div className="payslip-page-wrapper">
      <div className="payslip-box" style={{ borderTop: `4px solid ${brandColor}` }}>
        {/* ── Company Header ──────────────────────────────── */}
        <div className="payslip-header" style={{ borderBottomColor: brandColor }}>
          {client?.logo_url && (
            <div className="payslip-logo-wrap">
              <img
                src={client.logo_url}
                alt={`${clientName} Logo`}
                className="payslip-logo"
              />
            </div>
          )}
          <div className="payslip-client-title">{clientName}</div>
          {clientAddr && <div className="payslip-client-sub">{clientAddr}</div>}
          {clientReg && <div className="payslip-client-sub">{clientReg}</div>}

          <div className="payslip-doc-badge" style={{ background: brandColor }}>
            PAYSLIP FOR {monthName.toUpperCase()} {year}
          </div>
        </div>

        {/* ── Employee Metadata Grid ──────────────────────── */}
        <div className="payslip-info-grid">
          <div className="payslip-info-row">
            <span className="payslip-info-label">Employee Name:</span>
            <span className="payslip-info-val"><strong>{employee.name || '—'}</strong></span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Employee ID / Roll No:</span>
            <span className="payslip-info-val"><strong>{employee.roll_no || '—'}</strong></span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Designation:</span>
            <span className="payslip-info-val">{employee.designation || '—'}</span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Department:</span>
            <span className="payslip-info-val">{employee.department || 'General'}</span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Tax Regime:</span>
            <span className="payslip-info-val">{employee.tax_regime || 'NEW'} Regime</span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Date of Joining:</span>
            <span className="payslip-info-val">
              {employee.start_date ? new Date(employee.start_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
            </span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Total Days in Month:</span>
            <span className="payslip-info-val">{entry.total_days_in_month || entry.total_days || 31} Days</span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Paid / Worked Days:</span>
            <span className="payslip-info-val">
              <strong>{entry.days_worked ?? entry.total_days_in_month ?? entry.total_days ?? 31} Days</strong>
              {entry.is_prorated && <span style={{ color: '#b45309', fontWeight: 600, marginLeft: 6 }}>(Prorated)</span>}
            </span>
          </div>
          {otHours > 0 && (
            <div className="payslip-info-row">
              <span className="payslip-info-label">Overtime (OT):</span>
              <span className="payslip-info-val">
                <strong style={{ color: '#2563eb' }}>{otHours} Hours</strong>
                {derivedOtRate > 0 ? ` (@ ₹${fmt(derivedOtRate)}/hr)` : ''}
              </span>
            </div>
          )}
          {employee.pan && (
            <div className="payslip-info-row">
              <span className="payslip-info-label">PAN:</span>
              <span className="payslip-info-val">{employee.pan}</span>
            </div>
          )}
          {employee.uan && (
            <div className="payslip-info-row">
              <span className="payslip-info-label">UAN (EPF):</span>
              <span className="payslip-info-val">{employee.uan}</span>
            </div>
          )}
          {employee.bank_account_no && (
            <div className="payslip-info-row">
              <span className="payslip-info-label">Bank Account:</span>
              <span className="payslip-info-val">
                {employee.bank_name ? `${employee.bank_name} · ` : ''}••••{String(employee.bank_account_no).slice(-4)}
              </span>
            </div>
          )}
          {entry.utr_number && (
            <div className="payslip-info-row">
              <span className="payslip-info-label">Bank UTR / Ref:</span>
              <span className="payslip-info-val"><strong>{entry.utr_number}</strong></span>
            </div>
          )}
        </div>

        {/* ── Clean Modern Side-by-Side Breakdown (NO Heavy Box Grid) ────── */}
        <div className="payslip-clean-section">
          <div className="payslip-clean-grid">
            {/* Earnings Column */}
            <div className="payslip-clean-col">
              <div className="payslip-col-header">
                <span>EARNINGS</span>
                <span>AMOUNT (₹)</span>
              </div>
              <div className="payslip-col-body">
                {earningsList.map((e, idx) => (
                  <div key={idx} className="payslip-item-row">
                    <span className="payslip-item-name">{e.name}</span>
                    <span className="payslip-item-amount">₹{fmt(e.amount)}</span>
                  </div>
                ))}
              </div>
              <div className="payslip-col-total">
                <span>Total Gross{reimbursementsAmount > 0 ? ' (+Reimb.)' : ' Earnings'}</span>
                <span className="payslip-total-amount">₹{fmt(gross + reimbursementsAmount)}</span>
              </div>
            </div>

            {/* Deductions Column */}
            <div className="payslip-clean-col">
              <div className="payslip-col-header">
                <span>DEDUCTIONS</span>
                <span>AMOUNT (₹)</span>
              </div>
              <div className="payslip-col-body">
                {deductionsList.length > 0 ? (
                  deductionsList.map((d, idx) => (
                    <div key={idx} className="payslip-item-row">
                      <span className="payslip-item-name">{d.name}</span>
                      <span className="payslip-item-amount">₹{fmt(d.amount)}</span>
                    </div>
                  ))
                ) : (
                  <div className="payslip-item-row">
                    <span className="payslip-item-name" style={{ color: '#64748b' }}>Nil</span>
                    <span className="payslip-item-amount">₹0</span>
                  </div>
                )}
              </div>
              <div className="payslip-col-total">
                <span>Total Deductions</span>
                <span className="payslip-total-amount">₹{fmt(totalDeductions)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Net Take-Home Salary Highlight ──────────────── */}
        <div className="payslip-net-box">
          <div className="payslip-net-left">
            <div className="payslip-net-label">NET TAKE-HOME SALARY</div>
            <div className="payslip-net-words">{netPayInWords}</div>
          </div>
          <div className="payslip-net-amount">
            ₹{fmt(netPay)}
          </div>
        </div>

        {/* ── Employer Contributions Summary ──────────────── */}
        {employerCostList.length > 0 && (
          <div className="payslip-employer-box">
            <span style={{ fontWeight: 700, color: '#0f172a' }}>Employer Contributions (CTC):</span>
            {employerCostList.map((c, i) => (
              <span key={i} style={{ marginLeft: 14, color: '#334155' }}>
                {c.name}: <strong>₹{fmt(c.amount)}</strong>
              </span>
            ))}
          </div>
        )}

        {/* ── Authorized Signatory (if configured) ───────── */}
        {(client?.signature_url || client?.signatory_name) && (
          <div className="payslip-signatory-block">
            {client?.signature_url && (
              <img
                src={client.signature_url}
                alt="Authorized Signature"
                className="payslip-signature-img"
              />
            )}
            {client?.signatory_name && (
              <div className="payslip-signatory-name">{client.signatory_name}</div>
            )}
            {client?.signatory_title && (
              <div className="payslip-signatory-title">{client.signatory_title}</div>
            )}
          </div>
        )}

        {/* ── Footer ──────────────────────────────────────── */}
        <div className="payslip-footer">
          <div className="payslip-footer-note">
            {(client?.signature_url || client?.signatory_name)
              ? '* Digitally authenticated payslip issued by employer.'
              : '* This is a computer-generated document and does not require a physical signature.'}
          </div>
          <div className="payslip-branding">
            Generated via <strong>Ploy.pe</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
