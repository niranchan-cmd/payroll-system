/**
 * Statutory Compliance & Income Tax Engine (India)
 *
 * Covers:
 *   - State-wise Professional Tax (PT)
 *   - Labour Welfare Fund (LWF)
 *   - Income Tax / TDS Computation (New Regime Sec 115BAC FY 2025-26/2026-27 & Old Regime)
 *   - EPFO PF ECR (.txt #~# format) generator
 *   - ESIC Monthly Return & TDS Form 24Q / Challan 281 CSV generators
 */

const ZERO_PT_STATES = new Set([
  'delhi',
  'new delhi',
  'haryana',
  'uttar pradesh',
  'up',
  'rajasthan',
  'punjab',
  'himachal pradesh',
  'uttarakhand',
  'goa',
  'jammu and kashmir',
  'chandigarh',
  'ladakh',
]);

/**
 * Calculate monthly Professional Tax (PT) based on client state, monthly gross, and month (1-12).
 */
function calculateProfessionalTax(monthlyGross, state, month, ptEnabled) {
  if (!ptEnabled || !monthlyGross || monthlyGross <= 0) return 0;

  const s = (state || '').trim().toLowerCase();
  if (ZERO_PT_STATES.has(s)) return 0;

  if (s.includes('maharashtra') || s === 'mh') {
    if (monthlyGross <= 7500) return 0;
    if (monthlyGross <= 10000) return 175;
    return Number(month) === 2 ? 300 : 200; // ₹300 in February to cap at ₹2,500/yr
  }

  if (s.includes('karnataka') || s === 'ka') {
    return monthlyGross >= 25000 ? 200 : 0;
  }

  if (s.includes('telangana') || s.includes('andhra') || s === 'ts' || s === 'ap') {
    if (monthlyGross <= 15000) return 0;
    if (monthlyGross <= 20000) return 150;
    return 200;
  }

  if (s.includes('west bengal') || s === 'wb') {
    if (monthlyGross <= 10000) return 0;
    if (monthlyGross <= 15000) return 110;
    if (monthlyGross <= 25000) return 130;
    if (monthlyGross <= 40000) return 150;
    return 200;
  }

  if (s.includes('tamil nadu') || s === 'tn') {
    if (monthlyGross <= 12500) return 0;
    if (monthlyGross <= 16667) return 115;
    if (monthlyGross <= 20833) return 170;
    return 208;
  }

  if (s.includes('gujarat') || s === 'gj') {
    return monthlyGross > 12000 ? 200 : 0;
  }

  // Standard fallback for other PT-applicable states
  return monthlyGross > 15000 ? 200 : 0;
}

/**
 * Calculate Labour Welfare Fund (LWF) monthly/scheduled contribution.
 */
function calculateLWF(monthlyGross, state, month, lwfEnabled) {
  if (!lwfEnabled || !monthlyGross || monthlyGross <= 0) {
    return { lwfEmployee: 0, lwfEmployer: 0 };
  }

  const s = (state || '').trim().toLowerCase();
  const m = Number(month);

  if (s.includes('maharashtra') || s === 'mh') {
    // Semi-annual (June & December)
    if (m === 6 || m === 12) {
      return { lwfEmployee: 25, lwfEmployer: 75 };
    }
    return { lwfEmployee: 0, lwfEmployer: 0 };
  }

  if (s.includes('karnataka') || s === 'ka') {
    // Annual (December)
    if (m === 12) {
      return { lwfEmployee: 20, lwfEmployer: 40 };
    }
    return { lwfEmployee: 0, lwfEmployer: 0 };
  }

  if (s.includes('haryana') || s === 'hr') {
    const emp = Math.min(Math.round(monthlyGross * 0.002), 34);
    return { lwfEmployee: emp, lwfEmployer: emp * 2 };
  }

  // Monthly standard default when enabled
  return { lwfEmployee: 20, lwfEmployer: 40 };
}

/**
 * Compute full Annual Income Tax & Monthly TDS projection for an employee.
 * Follows Indian Income Tax rules (FY 2025-26 / 2026-27 New Regime Sec 115BAC & Old Regime).
 */
function calculateIncomeTax({
  annualGross = 0,
  regime = 'NEW',
  annualPt = 0,
  declaration = null,
}) {
  const effectiveRegime = (declaration?.regime || regime || 'NEW').toUpperCase();
  const gross = Math.max(0, Number(annualGross) || 0);

  let standardDeduction = 0;
  let chapter6ADeductions = 0;
  let ptDeduction = 0;

  if (effectiveRegime === 'NEW') {
    standardDeduction = Math.min(gross, 75000);
  } else {
    standardDeduction = Math.min(gross, 50000);
    ptDeduction = Math.max(0, Number(annualPt) || 0);

    if (declaration) {
      const sec80c = Math.min(Number(declaration.sec_80c || 0), 150000);
      const sec80d = Math.min(Number(declaration.sec_80d || 0), 75000);
      const sec80ccd = Math.min(Number(declaration.sec_80ccd_1b || 0), 50000);
      const hraExemption = Math.max(0, Number(declaration.hra_rent_annual || 0));
      const homeLoan = Math.min(Number(declaration.home_loan_interest || 0), 200000);
      const other = Math.max(0, Number(declaration.other_exemptions || 0));
      chapter6ADeductions = sec80c + sec80d + sec80ccd + hraExemption + homeLoan + other;
    }
  }

  const taxableIncome = Math.max(0, gross - standardDeduction - ptDeduction - chapter6ADeductions);
  let baseTax = 0;
  let rebate87A = 0;

  if (effectiveRegime === 'NEW') {
    // New Regime FY 2025-26 / 2026-27 slabs
    const slabs = [
      { limit: 400000, rate: 0 },
      { limit: 800000, rate: 0.05 },
      { limit: 1200000, rate: 0.10 },
      { limit: 1600000, rate: 0.15 },
      { limit: 2000000, rate: 0.20 },
      { limit: 2400000, rate: 0.25 },
      { limit: Infinity, rate: 0.30 },
    ];
    let prev = 0;
    for (const slab of slabs) {
      if (taxableIncome > prev) {
        const taxableSlice = Math.min(taxableIncome, slab.limit) - prev;
        baseTax += taxableSlice * slab.rate;
        prev = slab.limit;
      } else {
        break;
      }
    }

    // Sec 87A Rebate (New Regime: zero tax up to ₹12L taxable income + marginal relief)
    if (taxableIncome <= 1200000) {
      rebate87A = baseTax;
    } else {
      const excessOver12L = taxableIncome - 1200000;
      if (baseTax > excessOver12L) {
        rebate87A = baseTax - excessOver12L; // marginal relief
      }
    }
  } else {
    // Old Regime slabs
    if (taxableIncome > 250000) {
      baseTax += Math.min(taxableIncome - 250000, 250000) * 0.05;
    }
    if (taxableIncome > 500000) {
      baseTax += Math.min(taxableIncome - 500000, 500000) * 0.20;
    }
    if (taxableIncome > 1000000) {
      baseTax += (taxableIncome - 1000000) * 0.30;
    }

    if (taxableIncome <= 500000) {
      rebate87A = Math.min(baseTax, 12500);
    }
  }

  const taxAfterRebate = Math.max(0, baseTax - rebate87A);
  const cess = Math.round(taxAfterRebate * 0.04);
  const annualTax = Math.round(taxAfterRebate + cess);
  const monthlyTds = Math.round(annualTax / 12);

  return {
    regime: effectiveRegime,
    annualGross: Math.round(gross),
    standardDeduction: Math.round(standardDeduction),
    ptDeduction: Math.round(ptDeduction),
    chapter6ADeductions: Math.round(chapter6ADeductions),
    taxableIncome: Math.round(taxableIncome),
    baseTax: Math.round(baseTax),
    rebate87A: Math.round(rebate87A),
    cess,
    annualTax,
    monthlyTds,
  };
}

/**
 * Generate EPFO ECR text content (#~# delimiter format) for a payroll run.
 * Format: UAN#~#MEMBER_NAME#~#GROSS_WAGES#~#EPF_WAGES#~#EPS_WAGES#~#EDLI_WAGES#~#EPF_CONTRI_REMITTED#~#EPS_CONTRI_REMITTED#~#EPF_EPS_DIFF_REMITTED#~#NCP_DAYS#~#REFUND_OF_ADVANCES
 */
function generateEPFOEcrText(entries = []) {
  const lines = [];
  for (const e of entries) {
    const emp = e.employee || {};
    const uan = emp.uan || emp.roll_no || 'UNASSIGNED';
    const name = String(emp.name || '').replace(/#~#/g, ' ').toUpperCase();
    const grossWages = Math.round(Number(e.gross_salary || 0));
    const basicWages = Math.round(Number(e.basic_salary || 0));
    const epfWages = basicWages;
    const epsWages = Math.min(basicWages, 15000);
    const edliWages = Math.min(basicWages, 15000);
    const eeShare = Math.round(Number(e.employee_pf || 0));
    const epsShare = Math.round(epsWages * 0.0833);
    const erTotal = Math.round(Number(e.employer_pf || 0));
    const diffShare = Math.max(0, erTotal - epsShare);
    const ncpDays = Math.max(0, Number(e.total_days_in_month || 30) - Number(e.days_worked || 0));

    lines.push(
      [
        uan,
        name,
        grossWages,
        epfWages,
        epsWages,
        edliWages,
        eeShare,
        epsShare,
        diffShare,
        ncpDays,
        0,
      ].join('#~#')
    );
  }
  return lines.join('\n');
}

function getCurrentFinancialYear(date = new Date()) {
  const m = date.getMonth() + 1;
  const y = date.getFullYear();
  const startYear = m >= 4 ? y : y - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

module.exports = {
  calculateProfessionalTax,
  calculateLWF,
  calculateIncomeTax,
  generateEPFOEcrText,
  getCurrentFinancialYear,
};
