function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  });
}

/**
 * Printable A4 Form 16 (Part A & Part B) Certificate component.
 * Compatible with printElement() from ../utils/printHtml.
 */
export default function Form16Certificate({ form16, client, declaration }) {
  if (!form16) return null;

  const partA = form16.partA || {};
  const partB = form16.partB || {};
  const employer = {
    name: partA.employer?.name || client?.name || 'Employer Organization',
    tan: partA.employer?.tan || client?.tan || '—',
    pan: partA.employer?.pan || client?.pan || '—',
    address: partA.employer?.address || client?.address || '',
    logo_url: partA.employer?.logo_url || client?.logo_url || null,
    signature_url: partA.employer?.signature_url || client?.signature_url || null,
    signatory_name: partA.employer?.signatory_name || client?.signatory_name || null,
    signatory_title: partA.employer?.signatory_title || client?.signatory_title || 'Authorized Signatory',
  };
  const employee = {
    name: partA.employee?.name || '—',
    roll_no: partA.employee?.roll_no || '—',
    pan: partA.employee?.pan || '—',
    designation: partA.employee?.designation || '—',
  };

  const fy = form16.financial_year || form16.fy || '—';
  const quarters = Array.isArray(partA.quarters) && partA.quarters.length > 0
    ? partA.quarters
    : [
        { quarter: 'Q1', period: 'Apr-Jun', gross_salary: 0, tds_deducted: 0 },
        { quarter: 'Q2', period: 'Jul-Sep', gross_salary: 0, tds_deducted: 0 },
        { quarter: 'Q3', period: 'Oct-Dec', gross_salary: 0, tds_deducted: 0 },
        { quarter: 'Q4', period: 'Jan-Mar', gross_salary: 0, tds_deducted: 0 },
      ];

  const brandColor =
    client?.brand_color && /^#[0-9A-Fa-f]{6}$/.test(client.brand_color)
      ? client.brand_color
      : '#0F5132';

  const sec80c = Number(partB.sec_80c ?? declaration?.sec_80c ?? 0);
  const sec80d = Number(partB.sec_80d ?? declaration?.sec_80d ?? 0);
  const sec80ccd1b = Number(partB.sec_80ccd_1b ?? declaration?.sec_80ccd_1b ?? 0);
  const sec24b = Number(partB.sec_24b ?? declaration?.sec_24b ?? 0);
  const taxAndCess = Number(partB.total_tax_payable ?? (Number(partB.tax_on_total_income || 0) - Number(partB.rebate_87a || 0) + Number(partB.health_and_education_cess || 0)));

  return (
    <div className="payslip-page-wrapper">
      <div className="payslip-box" style={{ borderTop: `4px solid ${brandColor}` }}>
        {/* Header */}
        <div className="payslip-header" style={{ borderBottomColor: brandColor }}>
          {employer.logo_url && (
            <div className="payslip-logo-wrap">
              <img src={employer.logo_url} alt={employer.name} className="payslip-logo" />
            </div>
          )}
          <div className="payslip-client-title" style={{ color: brandColor }}>{employer.name}</div>
          {employer.address && <div className="payslip-client-sub">{employer.address}</div>}
          <div className="payslip-client-sub">
            TAN: <strong>{employer.tan || '—'}</strong> &nbsp;|&nbsp; Employer PAN: <strong>{employer.pan || '—'}</strong>
          </div>
          <div className="payslip-doc-badge" style={{ background: brandColor }}>
            FORM 16 — CERTIFICATE UNDER SECTION 203 OF THE INCOME-TAX ACT, 1961 (FY {fy})
          </div>
        </div>

        {/* Employee & Period Details */}
        <div className="payslip-info-grid">
          <div className="payslip-info-row">
            <span className="payslip-info-label">Employee Name:</span>
            <span className="payslip-info-val"><strong>{employee.name}</strong></span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Financial Year:</span>
            <span className="payslip-info-val"><strong>{fy}</strong></span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Employee ID / Roll No:</span>
            <span className="payslip-info-val">{employee.roll_no}</span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Employee PAN:</span>
            <span className="payslip-info-val"><strong>{employee.pan}</strong></span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Designation:</span>
            <span className="payslip-info-val">{employee.designation}</span>
          </div>
          <div className="payslip-info-row">
            <span className="payslip-info-label">Tax Regime:</span>
            <span className="payslip-info-val"><strong>{partB.regime || 'NEW'} REGIME</strong></span>
          </div>
        </div>

        {/* PART A: Quarter-wise TDS Breakdown */}
        <div className="payslip-clean-section">
          <div className="payslip-col-header" style={{ marginBottom: 8 }}>
            <span>PART A — SUMMARY OF TAX DEDUCTED AT SOURCE (QUARTER-WISE)</span>
            <span>AMOUNT (₹)</span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                <th style={{ textAlign: 'left', padding: '6px 8px' }}>Quarter</th>
                <th style={{ textAlign: 'left', padding: '6px 8px' }}>Period</th>
                <th style={{ textAlign: 'right', padding: '6px 8px' }}>Gross Paid / Credited</th>
                <th style={{ textAlign: 'right', padding: '6px 8px' }}>TDS Deducted &amp; Deposited</th>
              </tr>
            </thead>
            <tbody>
              {quarters.map((q) => (
                <tr key={q.quarter} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '6px 8px', fontWeight: 700 }}>{q.quarter}</td>
                  <td style={{ padding: '6px 8px', color: '#475569' }}>{q.period}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right' }}>₹{fmt(q.gross_salary)}</td>
                  <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600 }}>₹{fmt(q.tds_deducted)}</td>
                </tr>
              ))}
              <tr style={{ background: '#f1f5f9', fontWeight: 800 }}>
                <td colSpan={2} style={{ padding: '7px 8px' }}>Total TDS Deducted (Part A)</td>
                <td style={{ padding: '7px 8px', textAlign: 'right' }}>₹{fmt(partB.gross_salary)}</td>
                <td style={{ padding: '7px 8px', textAlign: 'right' }}>₹{fmt(partA.total_tds_deducted ?? partB.total_tax_deducted)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* PART B: Salary & Tax Computation */}
        <div className="payslip-clean-section">
          <div className="payslip-col-header" style={{ marginBottom: 6 }}>
            <span>PART B — DETAILS OF SALARY PAID &amp; TAX COMPUTATION</span>
            <span>AMOUNT (₹)</span>
          </div>

          <div className="payslip-item-row">
            <span className="payslip-item-name">1. Gross Salary (u/s 17(1))</span>
            <span className="payslip-item-amount">₹{fmt(partB.gross_salary)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name">2. Less: HRA Exemption u/s 10(13A)</span>
            <span className="payslip-item-amount">- ₹{fmt(partB.hra_exemption_10_13a)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name">3. Less: Standard Deduction u/s 16(ia)</span>
            <span className="payslip-item-amount">- ₹{fmt(partB.standard_deduction_16_ia)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name">4. Less: Professional Tax u/s 16(iii)</span>
            <span className="payslip-item-amount">- ₹{fmt(partB.professional_tax_16_iii)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name">
              5. Less: Chapter VI-A Deductions
              {(sec80c > 0 || sec80d > 0 || sec80ccd1b > 0 || sec24b > 0)
                ? ` (80C: ₹${fmt(sec80c)}, 80D: ₹${fmt(sec80d)}, 80CCD(1B): ₹${fmt(sec80ccd1b)}, 24(b): ₹${fmt(sec24b)})`
                : ' (80C, 80D, 80CCD(1B), 24(b))'}
            </span>
            <span className="payslip-item-amount">- ₹{fmt(partB.chapter_6a_deductions)}</span>
          </div>

          <div className="payslip-col-total">
            <span>6. Total Taxable Income</span>
            <span className="payslip-total-amount">₹{fmt(partB.taxable_income)}</span>
          </div>

          <div className="payslip-item-row">
            <span className="payslip-item-name">7. Tax on Total Income</span>
            <span className="payslip-item-amount">₹{fmt(partB.tax_on_total_income)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name">8. Less: Rebate u/s 87A</span>
            <span className="payslip-item-amount">- ₹{fmt(partB.rebate_87a)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name">9. Add: Health &amp; Education Cess (4%)</span>
            <span className="payslip-item-amount">₹{fmt(partB.health_and_education_cess)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name"><strong>10. Total Tax + Cess Payable</strong></span>
            <span className="payslip-item-amount">₹{fmt(taxAndCess)}</span>
          </div>
          <div className="payslip-item-row">
            <span className="payslip-item-name"><strong>11. Total TDS Deducted</strong></span>
            <span className="payslip-item-amount">₹{fmt(partB.total_tax_deducted ?? partA.total_tds_deducted)}</span>
          </div>
          <div className="payslip-col-total">
            <span>12. Net Balance Tax Payable / (Refundable)</span>
            <span className="payslip-total-amount">₹{fmt(partB.balance_tax_payable)}</span>
          </div>
        </div>

        {/* Authorized Signatory */}
        <div className="payslip-signatory-block">
          {employer.signature_url && (
            <img
              src={employer.signature_url}
              alt="Authorized Signature"
              className="payslip-signature-img"
            />
          )}
          {employer.signatory_name && (
            <div className="payslip-signatory-name">{employer.signatory_name}</div>
          )}
          <div className="payslip-signatory-title">{employer.signatory_title || 'Authorized Signatory'}</div>
        </div>

        {/* Footer */}
        <div className="payslip-footer">
          <div className="payslip-footer-note">
            * Certified that tax deducted at source has been paid to the credit of the Central Government.
          </div>
          <div className="payslip-branding">
            Generated via <strong>Ploy.pe</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
