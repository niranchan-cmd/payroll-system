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

function getFyDateRange(year, month) {
  const m = Number(month);
  const y = Number(year);
  const startYear = m >= 4 ? y : y - 1;
  const endYear = startYear + 1;
  return {
    fy: `${startYear}-${String(endYear % 100).padStart(2, '0')}`,
    startYear,
    endYear,
    startDate: new Date(Date.UTC(startYear, 3, 1)),
    endDate: new Date(Date.UTC(endYear, 2, 31, 23, 59, 59, 999)),
  };
}

function getRemainingFyMonths(year, month) {
  const m = Number(month);
  if (m >= 4) return 16 - m;
  return 4 - m;
}

/**
 * Calculate HRA Exemption under Section 10(13A) of the Income Tax Act:
 * Minimum of:
 *   1. Actual HRA received
 *   2. Rent paid minus 10% of Basic salary (floored at 0)
 *   3. 50% of Basic (metro) or 40% of Basic (non-metro)
 */
function calculateHraExemption({ annualBasic = 0, annualHraReceived = 0, annualRentPaid = 0, isMetro = false }) {
  const basic = Math.max(0, Number(annualBasic) || 0);
  const hra = Math.max(0, Number(annualHraReceived) || 0);
  const rent = Math.max(0, Number(annualRentPaid) || 0);
  if (basic <= 0 || hra <= 0 || rent <= 0) return 0;

  const excessRent = Math.max(0, rent - 0.10 * basic);
  const cityLimit = (isMetro ? 0.50 : 0.40) * basic;
  return Math.round(Math.min(hra, excessRent, cityLimit));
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
  annualBasic = 0,
  annualHraReceived = 0,
  ytdTdsPaid = 0,
  remainingMonths = 12,
}) {
  const effectiveRegime = (declaration?.regime || regime || 'NEW').toUpperCase();
  const gross = Math.max(0, Number(annualGross) || 0);

  let standardDeduction = 0;
  let chapter6ADeductions = 0;
  let ptDeduction = 0;
  let hraExemption = 0;

  if (effectiveRegime === 'NEW') {
    standardDeduction = Math.min(gross, 75000);
  } else {
    standardDeduction = Math.min(gross, 50000);
    ptDeduction = Math.max(0, Number(annualPt) || 0);

    if (declaration) {
      const sec80c = Math.min(Number(declaration.sec_80c || 0), 150000);
      const sec80d = Math.min(Number(declaration.sec_80d || 0), 75000);
      const sec80ccd = Math.min(Number(declaration.sec_80ccd_1b || 0), 50000);
      if (Number(annualBasic) > 0 && Number(annualHraReceived) > 0) {
        hraExemption = calculateHraExemption({
          annualBasic,
          annualHraReceived,
          annualRentPaid: Number(declaration.hra_rent_annual || 0),
          isMetro: Boolean(declaration.is_metro),
        });
      } else {
        hraExemption = Math.max(0, Number(declaration.hra_rent_annual || 0));
      }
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
  const ytdPaid = Math.max(0, Number(ytdTdsPaid) || 0);
  const remMonths = Math.max(1, Number(remainingMonths) || 12);
  const remainingTax = Math.max(0, annualTax - ytdPaid);
  const monthlyTds = (ytdPaid > 0 || remMonths !== 12)
    ? Math.round(remainingTax / remMonths)
    : Math.round(annualTax / 12);

  return {
    regime: effectiveRegime,
    annualGross: Math.round(gross),
    standardDeduction: Math.round(standardDeduction),
    ptDeduction: Math.round(ptDeduction),
    hraExemption: Math.round(hraExemption),
    chapter6ADeductions: Math.round(chapter6ADeductions),
    taxableIncome: Math.round(taxableIncome),
    baseTax: Math.round(baseTax),
    rebate87A: Math.round(rebate87A),
    cess,
    annualTax,
    ytdTdsPaid: Math.round(ytdPaid),
    remainingTax: Math.round(remainingTax),
    remainingMonths: remMonths,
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

function csvCell(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

function parseFyStartYear(fy) {
  if (!fy) return null;
  const match = String(fy).match(/^(\d{4})-/);
  return match ? parseInt(match[1], 10) : null;
}

const QUARTER_MONTHS = {
  Q1: [4, 5, 6],
  Q2: [7, 8, 9],
  Q3: [10, 11, 12],
  Q4: [1, 2, 3],
};

/**
 * Generate TDS Form 24Q (Quarterly Salary TDS Statement) data & CSV.
 */
function generateForm24QData({ client, runs = [], quarter = 'Q1', fy }) {
  const effectiveFy = fy || getCurrentFinancialYear();
  const startYear = parseFyStartYear(effectiveFy);
  const qKey = String(quarter || 'Q1').toUpperCase();
  const qMonths = QUARTER_MONTHS[qKey] || null;

  const matchingRuns = runs.filter((r) => {
    const runFyStart = Number(r.month) >= 4 ? Number(r.year) : Number(r.year) - 1;
    if (startYear && runFyStart !== startYear) return false;
    if (qMonths && !qMonths.includes(Number(r.month))) return false;
    return true;
  });

  const rows = [];
  for (const run of matchingRuns) {
    const deductionDate = run.finalized_at
      ? new Date(run.finalized_at).toISOString().split('T')[0]
      : new Date(Date.UTC(run.year, run.month, 0)).toISOString().split('T')[0];

    for (const e of run.entries || []) {
      const tds = Math.round(Number(e.tds_deducted || 0));
      if (tds <= 0 && !e.employee?.pan) continue;
      const emp = e.employee || {};
      const cess = Math.round((tds * 4) / 104);
      rows.push({
        tan: client?.tan || '',
        fy: effectiveFy,
        quarter: qKey,
        month: run.month,
        year: run.year,
        employee_id: e.employee_id,
        roll_no: emp.roll_no || '',
        employee_name: emp.name || '',
        pan: emp.pan || 'PANNOTAVBL',
        section: '192B',
        gross_salary: Math.round(Number(e.gross_salary || 0)),
        tds_deducted: tds,
        education_cess: cess,
        total_tax_deposited: tds,
        date_of_deduction: deductionDate,
      });
    }
  }

  const headers = [
    'TAN',
    'Financial Year',
    'Quarter',
    'Month',
    'Year',
    'Roll No',
    'Employee Name',
    'PAN',
    'Section',
    'Gross Salary',
    'TDS Deducted',
    'Education Cess',
    'Total Tax Deposited',
    'Date of Deduction',
  ];

  const csvRows = [
    headers,
    ...rows.map((r) => [
      r.tan,
      r.fy,
      r.quarter,
      r.month,
      r.year,
      r.roll_no,
      r.employee_name,
      r.pan,
      r.section,
      r.gross_salary,
      r.tds_deducted,
      r.education_cess,
      r.total_tax_deposited,
      r.date_of_deduction,
    ]),
  ];

  const csv = csvRows.map((row) => row.map(csvCell).join(',')).join('\n');

  return {
    fy: effectiveFy,
    quarter: qKey,
    total_tds: rows.reduce((s, r) => s + r.tds_deducted, 0),
    rows,
    csv,
  };
}

/**
 * Generate ESIC Monthly Contribution Return CSV.
 */
function generateESICReturnCSV({ client, entries = [], month, year }) {
  const headers = [
    'ESIC Code',
    'Month',
    'Year',
    'IP Number (ESIC No)',
    'Roll No',
    'Employee Name',
    'Days Worked',
    'Gross Wages',
    'Employee Share (0.75%)',
    'Employer Share (3.25%)',
    'Total Contribution',
    'Reason Code',
  ];

  const csvRows = [headers];
  for (const e of entries) {
    const ee = Math.round(Number(e.employee_esi || 0));
    const er = Math.round(Number(e.employer_esi || 0));
    if (ee <= 0 && er <= 0) continue;
    const emp = e.employee || {};
    const daysWorked = Number(e.days_worked || 0);
    csvRows.push([
      client?.esic_code || '',
      month || '',
      year || '',
      emp.esic_number || '',
      emp.roll_no || '',
      emp.name || '',
      daysWorked,
      Math.round(Number(e.gross_salary || 0)),
      ee,
      er,
      ee + er,
      daysWorked > 0 ? '0' : '11',
    ]);
  }

  return csvRows.map((row) => row.map(csvCell).join(',')).join('\n');
}

/**
 * Generate State Professional Tax (PT) Monthly Return CSV.
 */
function generatePTReturnCSV({ client, entries = [], month, year }) {
  const headers = [
    'State',
    'Month',
    'Year',
    'Roll No',
    'Employee Name',
    'PAN',
    'Gross Salary',
    'Professional Tax',
  ];

  const csvRows = [headers];
  for (const e of entries) {
    const emp = e.employee || {};
    csvRows.push([
      client?.state || '',
      month || '',
      year || '',
      emp.roll_no || '',
      emp.name || '',
      emp.pan || '',
      Math.round(Number(e.gross_salary || 0)),
      Math.round(Number(e.professional_tax || 0)),
    ]);
  }

  return csvRows.map((row) => row.map(csvCell).join(',')).join('\n');
}

/**
 * Generate Form 16 (Part A & Part B) structured computation for an employee in an FY.
 */
function generateForm16Data({
  client,
  employee,
  fy,
  runs = [],
  declaration = null,
  annualBasic = 0,
  annualHraReceived = 0,
}) {
  const effectiveFy = fy || getCurrentFinancialYear();
  const startYear = parseFyStartYear(effectiveFy);

  const matchingRuns = runs.filter((r) => {
    if (r.status && r.status !== 'FINALIZED') return false;
    const runFyStart = Number(r.month) >= 4 ? Number(r.year) : Number(r.year) - 1;
    return !startYear || runFyStart === startYear;
  });

  const empEntries = [];
  for (const run of matchingRuns) {
    for (const e of run.entries || []) {
      if (e.employee_id === employee?.id) {
        empEntries.push({ ...e, _month: Number(run.month), _year: Number(run.year) });
      }
    }
  }

  const quarters = [
    { quarter: 'Q1', period: 'Apr-Jun', months: [4, 5, 6] },
    { quarter: 'Q2', period: 'Jul-Sep', months: [7, 8, 9] },
    { quarter: 'Q3', period: 'Oct-Dec', months: [10, 11, 12] },
    { quarter: 'Q4', period: 'Jan-Mar', months: [1, 2, 3] },
  ].map((q) => {
    const qEntries = empEntries.filter((e) => q.months.includes(e._month));
    return {
      quarter: q.quarter,
      period: q.period,
      gross_salary: Math.round(qEntries.reduce((s, e) => s + Number(e.gross_salary || 0), 0)),
      tds_deducted: Math.round(qEntries.reduce((s, e) => s + Number(e.tds_deducted || 0), 0)),
      entries_count: qEntries.length,
    };
  });

  const grossFromRuns = empEntries.reduce((s, e) => s + Number(e.gross_salary || 0), 0);
  const ptFromRuns = empEntries.reduce((s, e) => s + Number(e.professional_tax || 0), 0);
  const totalTdsDeducted = Math.round(empEntries.reduce((s, e) => s + Number(e.tds_deducted || 0), 0));

  let derivedBasic = Number(annualBasic) || 0;
  let derivedHra = Number(annualHraReceived) || 0;
  if (derivedBasic <= 0 && empEntries.length > 0) {
    derivedBasic = empEntries.reduce((s, e) => s + Number(e.basic_salary || 0), 0);
  }
  if (derivedHra <= 0 && empEntries.length > 0) {
    for (const e of empEntries) {
      try {
        const comps = typeof e.components_json === 'string' ? JSON.parse(e.components_json) : e.components_json;
        const hraComp = (comps?.included || []).find((c) => String(c.name || '').toLowerCase().includes('hra'));
        if (hraComp) derivedHra += Number(hraComp.prorated ?? hraComp.monthly ?? 0);
      } catch (_) {}
    }
  }

  const effectiveRegime = (declaration?.regime || employee?.tax_regime || 'NEW').toUpperCase();
  const taxCalc = calculateIncomeTax({
    annualGross: grossFromRuns,
    regime: effectiveRegime,
    annualPt: ptFromRuns,
    declaration,
    annualBasic: derivedBasic,
    annualHraReceived: derivedHra,
  });

  const chapter6AWithoutHra = Math.max(0, taxCalc.chapter6ADeductions - taxCalc.hraExemption);

  return {
    financial_year: effectiveFy,
    partA: {
      employer: {
        name: client?.name || '',
        tan: client?.tan || null,
        pan: client?.pan || null,
        address: client?.address || null,
      },
      employee: {
        id: employee?.id || null,
        name: employee?.name || '',
        roll_no: employee?.roll_no || '',
        pan: employee?.pan || null,
        designation: employee?.designation || null,
      },
      quarters,
      total_tds_deducted: totalTdsDeducted,
    },
    partB: {
      regime: taxCalc.regime,
      gross_salary: taxCalc.annualGross,
      hra_exemption_10_13a: taxCalc.hraExemption,
      standard_deduction_16_ia: taxCalc.standardDeduction,
      professional_tax_16_iii: taxCalc.ptDeduction,
      chapter_6a_deductions: chapter6AWithoutHra,
      taxable_income: taxCalc.taxableIncome,
      tax_on_total_income: taxCalc.baseTax,
      rebate_87a: taxCalc.rebate87A,
      surcharge: 0,
      health_and_education_cess: taxCalc.cess,
      total_tax_payable: taxCalc.annualTax,
      total_tax_deducted: totalTdsDeducted,
      balance_tax_payable: Math.max(0, taxCalc.annualTax - totalTdsDeducted),
    },
  };
}

module.exports = {
  calculateProfessionalTax,
  calculateLWF,
  calculateIncomeTax,
  calculateHraExemption,
  getFyDateRange,
  getRemainingFyMonths,
  generateEPFOEcrText,
  generateForm24QData,
  generateESICReturnCSV,
  generatePTReturnCSV,
  generateForm16Data,
  getCurrentFinancialYear,
};
