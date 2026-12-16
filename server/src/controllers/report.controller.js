const prisma = require('../utils/prisma');
const { successResponse, errorResponse } = require('../utils/response.utils');
const { getAllowedClientIds } = require('../middlewares/clientAccess.middleware');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * GET /api/v1/reports/pay-register
 * Query params:
 *   - clientId (optional, 'all' or uuid)
 *   - month (optional, 1-12)
 *   - year (optional, e.g. 2026)
 *   - status (optional, 'FINALIZED', 'DRAFT', 'ALL')
 *   - search (optional, employee name or roll_no)
 */
async function getPayRegister(req, res) {
  const { clientId, month, year, status = 'ALL', search } = req.query;
  const allowedIds = await getAllowedClientIds(req.user);

  // Build filter condition for PayrollRun
  const runWhere = {};
  if (clientId && clientId !== 'all') {
    if (allowedIds !== null && !allowedIds.includes(clientId)) {
      return errorResponse(res, 'Access denied for this client organization.', 403);
    }
    runWhere.client_id = clientId;
  } else if (allowedIds !== null) {
    runWhere.client_id = { in: allowedIds };
  }
  if (month && month !== 'all') {
    runWhere.month = parseInt(month);
  }
  if (year && year !== 'all') {
    runWhere.year = parseInt(year);
  }
  if (status && status !== 'ALL') {
    runWhere.status = status;
  }

  // Fetch runs matching criteria
  const runs = await prisma.payrollRun.findMany({
    where: runWhere,
    include: {
      client: {
        select: {
          id: true,
          name: true,
          registration_no: true,
          pan: true,
          address: true,
          state: true,
          logo_url: true,
          brand_color: true,
          signatory_name: true,
          signatory_title: true,
          signature_url: true,
        },
      },
      run_by_user: {
        select: { name: true, email: true },
      },
      entries: {
        include: {
          employee: {
            select: {
              id: true,
              roll_no: true,
              name: true,
              designation: true,
              department: true,
              email: true,
              tax_regime: true,
              start_date: true,
              pan: true,
              uan: true,
              bank_account_no: true,
              bank_name: true,
              esic_number: true,
            },
          },
        },
        orderBy: [{ employee: { name: 'asc' } }],
      },
    },
    orderBy: [
      { year: 'desc' },
      { month: 'desc' },
      { client: { name: 'asc' } },
    ],
  });

  // Filter entries if search query provided
  let totalEmployees = 0;
  let totalGross = 0;
  let totalBasic = 0;
  let totalEmpPF = 0;
  let totalEmpESI = 0;
  let totalDeductions = 0;
  let totalNetPay = 0;
  let totalEmployerPF = 0;
  let totalEmployerESI = 0;
  let totalCTC = 0;

  const formattedRuns = runs.map((run) => {
    let entries = run.entries;

    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      entries = entries.filter((e) =>
        e.employee.name.toLowerCase().includes(q) ||
        e.employee.roll_no.toLowerCase().includes(q) ||
        (e.employee.department && e.employee.department.toLowerCase().includes(q))
      );
    }

    const runEntries = entries.map((entry) => {
      let comps = { included: [], addedOnTop: [] };
      try {
        comps = JSON.parse(entry.components_json);
      } catch (err) {
        // ignore parse error
      }

      const gross = Number(entry.gross_salary);
      const basic = Number(entry.basic_salary);
      const pf = Number(entry.employee_pf);
      const esi = Number(entry.employee_esi);
      const pt = Number(entry.professional_tax || 0);
      const lwfEmp = Number(entry.lwf_employee || 0);
      const tds = Number(entry.tds_deducted || 0);
      const loan = Number(entry.loan_deduction || 0);
      const reimb = Number(entry.reimbursements_amount || 0);
      const deductions = Number(entry.total_deductions);
      const net = Number(entry.net_pay);
      const erPF = Number(entry.employer_pf);
      const erESI = Number(entry.employer_esi);
      const erLwf = Number(entry.lwf_employer || 0);
      const ctcCost = gross + erPF + erESI + erLwf;

      // Extract common earnings breakdown components
      const included = comps.included || [];
      const hraComp = included.find((c) => c.name.toLowerCase().includes('hra'));
      const hra = hraComp ? (hraComp.prorated ?? hraComp.monthly) : 0;
      const otherAllowances = Math.max(gross - basic - hra, 0);

      totalGross += gross;
      totalBasic += basic;
      totalEmpPF += pf;
      totalEmpESI += esi;
      totalDeductions += deductions;
      totalNetPay += net;
      totalEmployerPF += erPF;
      totalEmployerESI += erESI;
      totalCTC += ctcCost;
      totalEmployees++;

      return {
        id: entry.id,
        employee_id: entry.employee.id,
        employee: {
          id: entry.employee.id,
          roll_no: entry.employee.roll_no,
          name: entry.employee.name,
          designation: entry.employee.designation,
          department: entry.employee.department || '—',
          tax_regime: entry.employee.tax_regime,
          start_date: entry.employee.start_date,
          pan: entry.employee.pan || null,
          uan: entry.employee.uan || null,
          bank_account_no: entry.employee.bank_account_no || null,
          bank_name: entry.employee.bank_name || null,
          esic_number: entry.employee.esic_number || null,
        },
        roll_no: entry.employee.roll_no,
        name: entry.employee.name,
        designation: entry.employee.designation,
        department: entry.employee.department || '—',
        tax_regime: entry.employee.tax_regime,
        start_date: entry.employee.start_date,
        total_days: entry.total_days_in_month,
        total_days_in_month: entry.total_days_in_month,
        days_worked: entry.days_worked,
        is_prorated: entry.is_prorated,
        basic,
        basic_salary: basic,
        hra,
        other_allowances: otherAllowances,
        gross_salary: gross,
        employee_pf: pf,
        employee_esi: esi,
        professional_tax: pt,
        lwf_employee: lwfEmp,
        tds_deducted: tds,
        loan_deduction: loan,
        reimbursements_amount: reimb,
        total_deductions: deductions,
        net_pay: net,
        employer_pf: erPF,
        employer_esi: erESI,
        lwf_employer: erLwf,
        payout_status: entry.payout_status || 'PENDING',
        utr_number: entry.utr_number || '',
        total_ctc_cost: ctcCost,
        components: comps,
      };
    });

    const runTotals = {
      gross: runEntries.reduce((sum, e) => sum + e.gross_salary, 0),
      basic: runEntries.reduce((sum, e) => sum + e.basic, 0),
      employee_pf: runEntries.reduce((sum, e) => sum + e.employee_pf, 0),
      employee_esi: runEntries.reduce((sum, e) => sum + e.employee_esi, 0),
      total_deductions: runEntries.reduce((sum, e) => sum + e.total_deductions, 0),
      net_pay: runEntries.reduce((sum, e) => sum + e.net_pay, 0),
      employer_pf: runEntries.reduce((sum, e) => sum + e.employer_pf, 0),
      employer_esi: runEntries.reduce((sum, e) => sum + e.employer_esi, 0),
      total_ctc_cost: runEntries.reduce((sum, e) => sum + e.total_ctc_cost, 0),
      count: runEntries.length,
    };

    return {
      id: run.id,
      month: run.month,
      year: run.year,
      run_type: run.run_type || 'REGULAR',
      run_sequence: run.run_sequence || 1,
      month_name: MONTH_NAMES[run.month - 1],
      period_label: `${MONTH_NAMES[run.month - 1]} ${run.year}`,
      status: run.status,
      finalized_at: run.finalized_at,
      client: run.client,
      run_by: run.run_by_user?.name,
      entries: runEntries,
      totals: runTotals,
    };
  });

  // Grand summary across all queried runs
  const grandTotals = {
    total_employees: totalEmployees,
    total_runs: runs.length,
    total_gross: totalGross,
    total_basic: totalBasic,
    total_employee_pf: totalEmpPF,
    total_employee_esi: totalEmpESI,
    total_deductions: totalDeductions,
    total_net_pay: totalNetPay,
    total_employer_pf: totalEmployerPF,
    total_employer_esi: totalEmployerESI,
    total_ctc_cost: totalCTC,
  };

  // Optional pagination support (safe bounds, non-breaking for existing Reports UI)
  const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
  let finalRuns = formattedRuns;
  let pagination = null;

  if (hasPagination) {
    const rawPage = parseInt(req.query.page, 10);
    const rawLimit = parseInt(req.query.limit, 10);
    const pageNum = !Number.isFinite(rawPage) || rawPage < 1 ? 1 : rawPage;
    const limitNum = !Number.isFinite(rawLimit) || rawLimit < 1 ? 10 : Math.min(100, rawLimit);
    const total = formattedRuns.length;
    const startIdx = (pageNum - 1) * limitNum;
    finalRuns = formattedRuns.slice(startIdx, startIdx + limitNum);
    pagination = {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    };
  }

  return successResponse(res, {
    runs: finalRuns,
    grand_totals: grandTotals,
    ...(pagination ? { pagination } : {}),
  });
}

/**
 * GET /api/v1/reports/pay-register/export
 * Downloads comprehensive CSV pay register
 */
async function exportPayRegisterCSV(req, res) {
  const { clientId, month, year, status = 'ALL' } = req.query;
  const allowedIds = await getAllowedClientIds(req.user);

  const runWhere = {};
  if (clientId && clientId !== 'all') {
    if (allowedIds !== null && !allowedIds.includes(clientId)) {
      return errorResponse(res, 'Access denied for this client organization.', 403);
    }
    runWhere.client_id = clientId;
  } else if (allowedIds !== null) {
    runWhere.client_id = { in: allowedIds };
  }
  if (month && month !== 'all') runWhere.month = parseInt(month);
  if (year && year !== 'all') runWhere.year = parseInt(year);
  if (status && status !== 'ALL') runWhere.status = status;

  const runs = await prisma.payrollRun.findMany({
    where: runWhere,
    include: {
      client: { select: { name: true, registration_no: true } },
      entries: {
        include: {
          employee: {
            select: {
              roll_no: true,
              name: true,
              designation: true,
              department: true,
              tax_regime: true,
            },
          },
        },
        orderBy: { employee: { roll_no: 'asc' } },
      },
    },
    orderBy: [{ year: 'desc' }, { month: 'desc' }, { client: { name: 'asc' } }],
  });

  const headers = [
    'Month/Year',
    'Client',
    'Status',
    'Roll No',
    'Employee Name',
    'Designation',
    'Department',
    'Tax Regime',
    'Paid Days',
    'Total Days',
    'Prorated',
    'Basic Salary',
    'HRA',
    'Other Allowances',
    'Gross Salary',
    'Reimbursements',
    'Employee PF (12%)',
    'Employee ESI (0.75%)',
    'Professional Tax',
    'LWF Employee',
    'TDS Deducted',
    'Loan EMI',
    'Total Deductions',
    'Net Pay (Take Home)',
    'Employer PF',
    'Employer ESI',
    'Total Company Cost (CTC)',
    'Payout Status',
    'UTR Reference',
  ];

  const rows = [headers];

  for (const run of runs) {
    const period = `${MONTH_NAMES[run.month - 1]} ${run.year}`;
    const clientName = run.client.name;

    for (const entry of run.entries) {
      let comps = { included: [] };
      try {
        comps = JSON.parse(entry.components_json);
      } catch (err) {}

      const gross = Number(entry.gross_salary);
      const basic = Number(entry.basic_salary);
      const pf = Number(entry.employee_pf);
      const esi = Number(entry.employee_esi);
      const pt = Number(entry.professional_tax || 0);
      const lwfEmp = Number(entry.lwf_employee || 0);
      const tds = Number(entry.tds_deducted || 0);
      const loan = Number(entry.loan_deduction || 0);
      const reimb = Number(entry.reimbursements_amount || 0);
      const deductions = Number(entry.total_deductions);
      const net = Number(entry.net_pay);
      const erPF = Number(entry.employer_pf);
      const erESI = Number(entry.employer_esi);
      const erLwf = Number(entry.lwf_employer || 0);
      const ctcCost = gross + erPF + erESI + erLwf;

      const included = comps.included || [];
      const hraComp = included.find((c) => c.name.toLowerCase().includes('hra'));
      const hra = hraComp ? (hraComp.prorated ?? hraComp.monthly) : 0;
      const otherAllowances = Math.max(gross - basic - hra, 0);

      rows.push([
        period,
        clientName,
        run.status,
        entry.employee.roll_no,
        entry.employee.name,
        entry.employee.designation,
        entry.employee.department || '',
        entry.employee.tax_regime,
        entry.days_worked,
        entry.total_days_in_month,
        entry.is_prorated ? 'Yes' : 'No',
        basic,
        hra,
        otherAllowances,
        gross,
        Number(entry.reimbursements_amount || 0),
        pf,
        esi,
        Number(entry.professional_tax || 0),
        Number(entry.lwf_employee || 0),
        Number(entry.tds_deducted || 0),
        Number(entry.loan_deduction || 0),
        deductions,
        net,
        erPF,
        erESI,
        ctcCost,
        entry.payout_status || 'PENDING',
        entry.utr_number || '',
      ]);
    }
  }

  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  const filename = `pay_register_${year || 'all'}_${month || 'all'}.csv`;

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
}

module.exports = {
  getPayRegister,
  exportPayRegisterCSV,
};
