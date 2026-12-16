/**
 * Payroll Engine Service
 *
 * Calculates the full monthly payroll for a single employee for a given month/year.
 * Handles:
 *   - Proration for mid-month joiners (CALENDAR / FIXED_26 / FIXED_30)
 *   - Employee PF deduction (12% of basic, optional cap at ₹15,000 basis)
 *   - Employee ESI deduction (0.75% of gross if gross ≤ ₹21,000)
 *   - Employer PF (12% of basic, same basis)
 *   - Employer ESI (3.25% of gross if gross ≤ ₹21,000)
 *   - Net pay = Gross − Employee PF − Employee ESI
 *
 * NO hardcoded component percentages — all from DB structure config.
 */

const { calculateSalaryComponents, calculateStatutoryDeductions } = require('./salary.service');
const { calculateProfessionalTax, calculateLWF, calculateIncomeTax } = require('./compliance.service');

// ─── PRORATION HELPERS ──────────────────────────────────────────────────────

/**
 * Returns the total "divisor" days for a proration rule.
 */
function getProratedDivisor(prorationsRule, year, month) {
  switch (prorationsRule) {
    case 'FIXED_26':
      return 26;
    case 'FIXED_30':
      return 30;
    case 'CALENDAR':
    default:
      return new Date(year, month, 0).getDate(); // actual days in that month
  }
}

/**
 * Get days worked in the month for an employee who joined mid-month.
 * Returns { daysWorked, totalDays, isProrated }
 */
function getDaysWorked(startDate, year, month, prorationsRule) {
  const totalDays = getProratedDivisor(prorationsRule, year, month);
  const firstOfMonth = new Date(year, month - 1, 1);
  const joinDate = new Date(startDate);

  // Joined on or before the first of the month → full month
  if (joinDate <= firstOfMonth) {
    return { daysWorked: totalDays, totalDays, isProrated: false };
  }

  // Joined during this month → prorate
  let daysWorked;
  if (prorationsRule === 'CALENDAR') {
    const lastOfMonth = new Date(year, month, 0);
    const lastDay = Math.min(joinDate.getDate(), lastOfMonth.getDate());
    const joinDay = joinDate.getDate();
    daysWorked = totalDays - joinDay + 1;
  } else {
    // For FIXED_26 / FIXED_30, count calendar days remaining and scale
    const calendarTotal = new Date(year, month, 0).getDate();
    const joinDay = joinDate.getDate();
    const calendarDaysWorked = calendarTotal - joinDay + 1;
    daysWorked = Math.round((calendarDaysWorked / calendarTotal) * totalDays);
  }

  return { daysWorked: Math.max(daysWorked, 0), totalDays, isProrated: daysWorked < totalDays };
}

// ─── MAIN CALCULATION ───────────────────────────────────────────────────────

/**
 * Calculate payroll for one employee for a given month/year.
 *
 * @param {Object} employee - Employee record with salary_histories included
 * @param {Object} salaryHistory - The applicable EmployeeSalaryHistory record
 * @param {Object} structure - CTCStructure with components[]
 * @param {Object} client - Client config (proration_rule, pf_on_actual, esi_auto_apply)
 * @param {number} year
 * @param {number} month - 1-12
 *
 * @returns {Object} Full payroll entry data
 */
function calculateEmployeePayroll(
  employee,
  salaryHistory,
  structure,
  client,
  year,
  month,
  customDaysWorked,
  customOtHours,
  options = {}
) {
  const annualCTC = Number(salaryHistory.annual_ctc);
  const {
    taxDeclaration = null,
    reimbursementsAmount = 0,
    bonusAmount = 0,
    loanDeduction = 0,
    tdsOverride = null,
    ytdGross = 0,
    ytdTdsPaid = 0,
    remainingMonths = 12,
    runType = 'REGULAR',
  } = options;

  // ── Step 1: Calculate full-month salary breakdown ─────────────────────────
  const breakdown = calculateSalaryComponents(
    annualCTC,
    structure.components,
    structure.rounding_rule,
    structure.remainder_comp
  );

  const basicAnnualComp = breakdown.includedComponents.find((c) => c.name.toLowerCase() === 'basic');
  const hraAnnualComp = breakdown.includedComponents.find((c) => c.name.toLowerCase().includes('hra'));
  const annualBasic = basicAnnualComp ? Number(basicAnnualComp.annual || basicAnnualComp.monthly * 12) : 0;
  const annualHraReceived = hraAnnualComp ? Number(hraAnnualComp.annual || hraAnnualComp.monthly * 12) : 0;

  // ── Off-cycle BONUS / ARREARS run handling ──────────────────────────────
  if (runType === 'BONUS' || runType === 'ARREARS') {
    const bonus = Math.max(0, Math.round(Number(bonusAmount || 0)));
    const label = runType === 'ARREARS' ? 'Salary Arrears' : 'Performance / Ad-hoc Bonus';
    const includedComps = bonus > 0
      ? [{ name: label, monthly: 0, prorated: bonus, is_taxable: true }]
      : [];

    let tdsDeducted = 0;
    if (tdsOverride !== null && tdsOverride !== undefined && tdsOverride !== '') {
      tdsDeducted = Math.max(0, Math.round(Number(tdsOverride)));
    } else if (client.tds_enabled && bonus > 0) {
      const remM = Math.max(1, Number(remainingMonths) || 12);
      const baseAnnualGross = Number(ytdGross) > 0
        ? Number(ytdGross) + breakdown.monthlyCTC * remM
        : breakdown.monthlyCTC * 12;
      const taxWithoutBonus = calculateIncomeTax({
        annualGross: baseAnnualGross,
        regime: employee.tax_regime || 'NEW',
        declaration: taxDeclaration,
        annualBasic,
        annualHraReceived,
      });
      const taxWithBonus = calculateIncomeTax({
        annualGross: baseAnnualGross + bonus,
        regime: employee.tax_regime || 'NEW',
        declaration: taxDeclaration,
        annualBasic,
        annualHraReceived,
      });
      tdsDeducted = Math.max(0, taxWithBonus.annualTax - taxWithoutBonus.annualTax);
    }

    const totalDeductions = tdsDeducted;
    const netPay = Math.max(0, bonus - totalDeductions);
    const totalDays = getProratedDivisor(client.proration_rule || 'CALENDAR', year, month);

    const componentsJson = JSON.stringify({
      included: includedComps,
      addedOnTop: [],
      fullMonthlyGross: breakdown.monthlyCTC,
      run_type: runType,
      bonus_amount: bonus,
      tds_deducted: tdsDeducted,
    });

    return {
      employee_id: employee.id,
      salary_history_id: salaryHistory.id,
      total_days_in_month: totalDays,
      days_worked: totalDays,
      is_prorated: false,
      ot_hours: 0,
      ot_amount: 0,
      components_json: componentsJson,
      gross_salary: bonus,
      basic_salary: 0,
      employee_pf: 0,
      employee_esi: 0,
      professional_tax: 0,
      lwf_employee: 0,
      lwf_employer: 0,
      tds_deducted: tdsDeducted,
      reimbursements_amount: 0,
      bonus_amount: bonus,
      loan_deduction: 0,
      total_deductions: totalDeductions,
      net_pay: netPay,
      employer_pf: 0,
      employer_esi: 0,
      _summary: {
        name: employee.name,
        roll_no: employee.roll_no,
        designation: employee.designation,
        annual_ctc: annualCTC,
        structure_version: structure.version_name,
        proration_factor: 1,
        components: includedComps,
        addedOnTop: [],
      },
    };
  }

  // ── Step 2: Check proration & attendance ──────────────────────────────────
  let { daysWorked, totalDays, isProrated } = getDaysWorked(
    employee.start_date,
    year,
    month,
    client.proration_rule || 'CALENDAR'
  );

  // Override with custom attendance / days worked if provided
  if (customDaysWorked !== undefined && customDaysWorked !== null && customDaysWorked !== '') {
    const customDays = Number(customDaysWorked);
    if (!isNaN(customDays) && customDays >= 0) {
      daysWorked = Math.min(customDays, totalDays);
      isProrated = daysWorked < totalDays;
    }
  }

  const prorFactor = totalDays > 0 ? daysWorked / totalDays : 1;

  // ── Step 3: Apply proration to each component ─────────────────────────────
  const proratedIncluded = breakdown.includedComponents.map((c) => ({
    ...c,
    prorated: isProrated ? Math.round(c.monthly * prorFactor) : c.monthly,
  }));

  const proratedAddedOnTop = breakdown.addedOnTopComponents.map((c) => ({
    ...c,
    prorated: isProrated ? Math.round(c.monthly * prorFactor) : c.monthly,
  }));

  // ── Step 4: Overtime (OT) Calculation (Specific to Intravision: ₹60 / OT hour)
  const isIntravision = client?.name?.toLowerCase().includes('intravision');
  const otHours = (customOtHours !== undefined && customOtHours !== null && customOtHours !== '')
    ? Math.max(0, Number(customOtHours))
    : 0;
  const otRate = 60; // ₹60 per OT hour for Intravision
  const otAmount = (isIntravision || otHours > 0) ? Math.round(otHours * otRate) : 0;

  if (otAmount > 0 || (isIntravision && otHours > 0)) {
    proratedIncluded.push({
      name: `Overtime (${otHours} hrs @ ₹${otRate}/hr)`,
      monthly: 0,
      prorated: otAmount,
      is_taxable: true,
      ot_hours: otHours,
      ot_rate: otRate,
    });
  }

  // ── Step 4b: One-time Bonus & Tax-Exempt Reimbursements ──────────────────
  const bonus = Math.max(0, Math.round(Number(bonusAmount || 0)));
  if (bonus > 0) {
    proratedIncluded.push({
      name: 'Performance / Ad-hoc Bonus',
      monthly: 0,
      prorated: bonus,
      is_taxable: true,
    });
  }

  const reimbursement = Math.max(0, Math.round(Number(reimbursementsAmount || 0)));

  // ── Step 5: Derive gross salary and basic (prorated) ─────────────────────
  const grossSalary = proratedIncluded.reduce((s, c) => s + c.prorated, 0);
  const basicComp = proratedIncluded.find((c) => c.name.toLowerCase() === 'basic');
  const basicSalary = basicComp ? basicComp.prorated : 0;

  // ── Step 6: Statutory deductions (PF, ESI, PT, LWF, TDS) ─────────────────
  const { employeePF, employeeESI } = calculateStatutoryDeductions(
    basicSalary,
    grossSalary,
    Boolean(client.pf_on_actual),
    Boolean(client.esi_auto_apply)
  );

  const professionalTax = calculateProfessionalTax(
    grossSalary,
    client.state,
    month,
    Boolean(client.pt_enabled)
  );

  const { lwfEmployee, lwfEmployer } = calculateLWF(
    grossSalary,
    client.state,
    month,
    Boolean(client.lwf_enabled)
  );

  let tdsDeducted = 0;
  if (tdsOverride !== null && tdsOverride !== undefined && tdsOverride !== '') {
    tdsDeducted = Math.max(0, Math.round(Number(tdsOverride)));
  } else if (client.tds_enabled) {
    const hasYtd = Number(ytdGross) > 0 || Number(ytdTdsPaid) > 0;
    const remM = hasYtd ? Math.max(1, Number(remainingMonths) || 12) : 12;
    const annualizedGross = hasYtd
      ? Number(ytdGross) + breakdown.monthlyCTC * remM + bonus + otAmount
      : breakdown.monthlyCTC * 12 + bonus + otAmount;
    const taxCalc = calculateIncomeTax({
      annualGross: annualizedGross,
      regime: employee.tax_regime || 'NEW',
      annualPt: professionalTax * 12,
      declaration: taxDeclaration,
      annualBasic,
      annualHraReceived,
      ytdTdsPaid: hasYtd ? Number(ytdTdsPaid) : 0,
      remainingMonths: remM,
    });
    tdsDeducted = taxCalc.monthlyTds;
  }

  const loanEmi = Math.max(0, Math.round(Number(loanDeduction || 0)));

  // ── Step 7: Employer contributions (for Cost-to-Company tracking) ─────────
  const pfBasis = client.pf_on_actual ? basicSalary : Math.min(basicSalary, 15000);
  const employerPF = Math.round(pfBasis * 0.12);
  const employerESI = (client.esi_auto_apply && grossSalary <= 21000)
    ? Math.round(grossSalary * 0.0325)
    : 0;

  // ── Step 8: Net pay (Gross + Reimbursements - All Deductions) ────────────
  const totalDeductions = employeePF + employeeESI + professionalTax + lwfEmployee + tdsDeducted + loanEmi;
  const netPay = grossSalary + reimbursement - totalDeductions;

  // ── Build components JSON for storage ────────────────────────────────────
  const componentsJson = JSON.stringify({
    included: proratedIncluded,
    addedOnTop: proratedAddedOnTop,
    fullMonthlyGross: breakdown.monthlyCTC,
    ot_hours: otHours,
    ot_rate: otRate,
    ot_amount: otAmount,
    reimbursements_amount: reimbursement,
    bonus_amount: bonus,
    professional_tax: professionalTax,
    lwf_employee: lwfEmployee,
    lwf_employer: lwfEmployer,
    tds_deducted: tdsDeducted,
    loan_deduction: loanEmi,
  });

  return {
    employee_id: employee.id,
    salary_history_id: salaryHistory.id,
    total_days_in_month: totalDays,
    days_worked: daysWorked,
    is_prorated: isProrated,
    ot_hours: otHours,
    ot_amount: otAmount,
    components_json: componentsJson,
    gross_salary: grossSalary,
    basic_salary: basicSalary,
    employee_pf: employeePF,
    employee_esi: employeeESI,
    professional_tax: professionalTax,
    lwf_employee: lwfEmployee,
    lwf_employer: lwfEmployer,
    tds_deducted: tdsDeducted,
    reimbursements_amount: reimbursement,
    bonus_amount: bonus,
    loan_deduction: loanEmi,
    total_deductions: totalDeductions,
    net_pay: Math.max(netPay, 0),
    employer_pf: employerPF,
    employer_esi: employerESI,
    // Extra summary for preview (not stored directly)
    _summary: {
      name: employee.name,
      roll_no: employee.roll_no,
      designation: employee.designation,
      annual_ctc: annualCTC,
      structure_version: structure.version_name,
      proration_factor: prorFactor,
      components: proratedIncluded,
      addedOnTop: proratedAddedOnTop,
    },
  };
}

module.exports = { calculateEmployeePayroll, getDaysWorked };
