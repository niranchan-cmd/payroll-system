const prisma = require('../utils/prisma');
const { successResponse, errorResponse } = require('../utils/response.utils');
const { resolveEmployeeCTC, resolveStructureForDate } = require('../services/salary.service');
const { calculateEmployeePayroll } = require('../services/payroll.service');
const {
  generateEPFOEcrText,
  getCurrentFinancialYear,
  getFyDateRange,
  getRemainingFyMonths,
} = require('../services/compliance.service');
const { generateBankAdviceExport } = require('../services/bankAdvice.service');
const { sanitizeEmployeeForRole } = require('../utils/masking.utils');
const { recordAuditLog, getClientIp } = require('../utils/audit.utils');
const { getSystemConfig, resolveFeatures } = require('../config/features');
const { sendPayslipEmail, isEmailConfigured } = require('../services/email.service');
const { getAllowedClientIds } = require('../middlewares/clientAccess.middleware');

// ── HELPERS ────────────────────────────────────────────────────────────────

function monthName(month) {
  return new Date(2000, month - 1, 1).toLocaleString('en-IN', { month: 'long' });
}

/**
 * Core computation shared by preview and run.
 */
async function computePayroll(
  clientId,
  year,
  month,
  customDaysWorkedMap = {},
  customOtHoursMap = {},
  extraOptions = {}
) {
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) throw Object.assign(new Error('Client not found.'), { status: 404 });

  const {
    bonusOverrides = {},
    tdsOverrides = {},
    includeReimbursements = true,
    syncLeaves = false,
    runType = 'REGULAR',
    runSequence = 1,
  } = extraOptions;

  // Determine last day of the target month for structure/CTC resolution
  const firstDayOfMonth = new Date(year, month - 1, 1);
  const lastDayOfMonth = new Date(year, month, 0); // e.g. 2026-08-31
  const fyRange = getFyDateRange(year, month);
  const fy = fyRange.fy;
  const remainingMonths = getRemainingFyMonths(year, month);

  // Fetch all active employees with their salary history for the period
  const employees = await prisma.employee.findMany({
    where: { client_id: clientId, status: 'ACTIVE' },
    include: {
      salary_histories: {
        include: {
          structure_version: {
            include: { components: { orderBy: { display_order: 'asc' } } },
          },
        },
        orderBy: { effective_from: 'desc' },
      },
    },
  });

  if (employees.length === 0) {
    throw Object.assign(new Error('No active employees found.'), { status: 400 });
  }

  // Resolve effective feature toggles for this client
  const systemConfig = await getSystemConfig();
  const { effective_flags } = resolveFeatures(systemConfig, client);

  // Fetch supplemental RazorpayX-parity inputs (Tax Declarations, Approved Reimbursements, Active Loans, Unpaid Leaves)
  const [declarations, reimbursements, loans, unpaidLeaves, finalizedFyRuns] = await Promise.all([
    effective_flags.tax_claims_bank && prisma.taxDeclaration
      ? prisma.taxDeclaration.findMany({ where: { client_id: clientId, financial_year: fy } }).catch(() => [])
      : Promise.resolve([]),
    effective_flags.tax_claims_bank && prisma.reimbursement && includeReimbursements
      ? prisma.reimbursement.findMany({ where: { client_id: clientId, status: 'APPROVED', payroll_run_id: null } }).catch(() => [])
      : Promise.resolve([]),
    effective_flags.tax_claims_bank && prisma.loanAdvance
      ? prisma.loanAdvance.findMany({ where: { client_id: clientId, status: 'ACTIVE' } }).catch(() => [])
      : Promise.resolve([]),
    effective_flags.hr_operations && prisma.leaveRequest
      ? prisma.leaveRequest.findMany({ where: { client_id: clientId, status: 'APPROVED', leave_type: 'UNPAID' } }).catch(() => [])
      : Promise.resolve([]),
    prisma.payrollRun
      ? prisma.payrollRun
          .findMany({
            where: { client_id: clientId, status: 'FINALIZED' },
            include: { entries: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  // Compute YTD Gross and YTD TDS paid from finalized runs in the same FY (prior months or other runs in same month)
  const fyMonthOrder = (m) => (Number(m) >= 4 ? Number(m) - 4 : Number(m) + 8);
  const currentFyOrder = fyMonthOrder(month);
  const ytdMap = new Map();
  for (const r of finalizedFyRuns) {
    const rFyStart = Number(r.month) >= 4 ? Number(r.year) : Number(r.year) - 1;
    if (rFyStart !== fyRange.startYear) continue;
    const isSameRunSlot =
      Number(r.month) === Number(month) &&
      Number(r.year) === Number(year) &&
      (r.run_type || 'REGULAR') === runType &&
      Number(r.run_sequence ?? 1) === Number(runSequence);
    if (isSameRunSlot) continue;
    const rOrder = fyMonthOrder(r.month);
    if (rOrder > currentFyOrder) continue;

    for (const e of r.entries || []) {
      const prev = ytdMap.get(e.employee_id) || { gross: 0, tds: 0 };
      prev.gross += Number(e.gross_salary || 0);
      prev.tds += Number(e.tds_deducted || 0);
      ytdMap.set(e.employee_id, prev);
    }
  }

  const declMap = new Map();
  declarations.forEach((d) => {
    if (d.status !== 'REJECTED') declMap.set(d.employee_id, d);
  });

  const reimbMap = new Map();
  reimbursements.forEach((r) => {
    reimbMap.set(r.employee_id, (reimbMap.get(r.employee_id) || 0) + Number(r.amount || 0));
  });

  const loanMap = new Map();
  loans.forEach((l) => {
    const started = l.start_year < year || (l.start_year === year && l.start_month <= month);
    if (started && Number(l.remaining_balance) > 0) {
      const emi = Math.min(Number(l.monthly_emi), Number(l.remaining_balance));
      loanMap.set(l.employee_id, (loanMap.get(l.employee_id) || 0) + emi);
    }
  });

  const lopMap = new Map();
  unpaidLeaves.forEach((lv) => {
    const start = new Date(lv.start_date);
    const end = new Date(lv.end_date);
    if (start <= lastDayOfMonth && end >= firstDayOfMonth) {
      lopMap.set(lv.employee_id, (lopMap.get(lv.employee_id) || 0) + Number(lv.total_days || 0));
    }
  });

  const entries = [];
  const errors = [];

  for (const emp of employees) {
    try {
      // Find the salary history effective on the last day of the payroll month
      const history = emp.salary_histories.find((h) => {
        const from = new Date(h.effective_from);
        const to = h.effective_to ? new Date(h.effective_to) : null;
        return from <= lastDayOfMonth && (!to || to >= lastDayOfMonth);
      });

      if (!history) {
        // Check if employee joined after this month
        const earliestHistory = emp.salary_histories[emp.salary_histories.length - 1];
        if (earliestHistory && new Date(earliestHistory.effective_from) > lastDayOfMonth) {
          // Employee didn't exist in this period — skip silently
          continue;
        }
        errors.push({ employee: emp.name, roll_no: emp.roll_no, reason: 'No salary history for this period' });
        continue;
      }

      const structure = history.structure_version;
      if (!structure) {
        errors.push({ employee: emp.name, roll_no: emp.roll_no, reason: 'No CTC structure linked to salary history' });
        continue;
      }

      let customDays = customDaysWorkedMap[emp.id] ?? customDaysWorkedMap[emp.roll_no];
      const approvedLop = lopMap.get(emp.id) || 0;
      if (customDays === undefined && syncLeaves && approvedLop > 0) {
        const defaultDays = client.proration_rule === 'FIXED_26' ? 26 : client.proration_rule === 'FIXED_30' ? 30 : lastDayOfMonth.getDate();
        customDays = Math.max(0, defaultDays - approvedLop);
      }

      const customOt = customOtHoursMap[emp.id] ?? customOtHoursMap[emp.roll_no];
      const bonusOverride = bonusOverrides[emp.id] ?? bonusOverrides[emp.roll_no] ?? 0;
      const tdsOverride = tdsOverrides[emp.id] ?? tdsOverrides[emp.roll_no];
      const empYtd = ytdMap.get(emp.id) || { gross: 0, tds: 0 };

      // For off-cycle BONUS / ARREARS runs, skip employees without a positive bonus/arrears amount
      if ((runType === 'BONUS' || runType === 'ARREARS') && Number(bonusOverride) <= 0) {
        continue;
      }

      const entry = calculateEmployeePayroll(emp, history, structure, client, year, month, customDays, customOt, {
        taxDeclaration: declMap.get(emp.id) || null,
        reimbursementsAmount: reimbMap.get(emp.id) || 0,
        bonusAmount: bonusOverride,
        loanDeduction: loanMap.get(emp.id) || 0,
        tdsOverride,
        ytdGross: empYtd.gross,
        ytdTdsPaid: empYtd.tds,
        remainingMonths,
        runType,
      });
      entries.push({
        ...entry,
        history_id: history.id,
        approved_lop_days: approvedLop,
        bank_missing: !emp.bank_account_no || !emp.bank_ifsc,
      });
    } catch (err) {
      errors.push({ employee: emp.name, roll_no: emp.roll_no, reason: err.message });
    }
  }

  return { entries, errors, client, month, year };
}

// ── PAYROLL HUB SUMMARY (BATCHED CROSS-CLIENT) ─────────────────────────────

async function getPayrollHubSummary(req, res) {
  const now = new Date();
  const month = req.query.month !== undefined ? parseInt(req.query.month, 10) : now.getMonth() + 1;
  const year = req.query.year !== undefined ? parseInt(req.query.year, 10) : now.getFullYear();

  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return errorResponse(res, 'month must be an integer between 1 and 12.', 400);
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return errorResponse(res, 'year must be a valid 4-digit year.', 400);
  }

  const allowedIds = await getAllowedClientIds(req.user);

  const clients = await prisma.client.findMany({
    where: {
      is_active: true,
      ...(allowedIds !== null ? { id: { in: allowedIds } } : {}),
    },
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      name: true,
      registration_no: true,
      pan: true,
      state: true,
      logo_url: true,
      brand_color: true,
      payroll_cycle: true,
      payroll_cutoff: true,
      created_at: true,
      _count: { select: { employees: true } },
      payroll_runs: {
        where: { month, year },
        orderBy: [{ created_at: 'desc' }],
        include: {
          entries: { select: { net_pay: true, gross_salary: true } },
          _count: { select: { entries: true } },
        },
      },
    },
  });

  const results = clients.map(({ payroll_runs = [], ...client }) => {
    const regularRuns = payroll_runs.filter((r) => (r.run_type || 'REGULAR') === 'REGULAR');
    const pool = regularRuns.length > 0 ? regularRuns : payroll_runs;
    const match = pool.find((r) => r.status === 'FINALIZED') || pool[0] || null;

    if (!match) {
      return {
        client,
        run: null,
        status: 'NOT_STARTED',
        entryCount: 0,
        netPay: null,
      };
    }

    const { entries = [], ...runMeta } = match;
    const netPay = entries.reduce((sum, e) => sum + Number(e.net_pay || 0), 0);
    const grossSalary = entries.reduce((sum, e) => sum + Number(e.gross_salary || 0), 0);
    const entryCount = match._count?.entries ?? entries.length;

    return {
      client,
      run: {
        ...runMeta,
        total_net_pay: netPay,
        total_gross_salary: grossSalary,
      },
      status: match.status,
      entryCount,
      netPay,
    };
  });

  return successResponse(res, results);
}

// ── LIST PAYROLL RUNS ──────────────────────────────────────────────────────

async function listPayrollRuns(req, res) {
  const { clientId } = req.params;

  const runs = await prisma.payrollRun.findMany({
    where: { client_id: clientId },
    include: {
      run_by_user: { select: { name: true } },
      entries: { select: { net_pay: true, gross_salary: true } },
      _count: { select: { entries: true } },
    },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
  });

  const enriched = runs.map(({ entries = [], ...run }) => ({
    ...run,
    total_net_pay: entries.reduce((sum, e) => sum + Number(e.net_pay || 0), 0),
    total_gross_salary: entries.reduce((sum, e) => sum + Number(e.gross_salary || 0), 0),
  }));

  return successResponse(res, enriched);
}

// ── PREVIEW PAYROLL ────────────────────────────────────────────────────────

async function previewPayroll(req, res) {
  const { clientId } = req.params;
  const {
    month,
    year,
    run_type = 'REGULAR',
    run_sequence = 1,
    attendanceOverrides = {},
    otOverrides = {},
    bonusOverrides = {},
    tdsOverrides = {},
    includeReimbursements = true,
    syncLeaves = false,
  } = req.body;

  if (!month || !year) {
    return errorResponse(res, 'month and year are required.', 400);
  }
  const m = parseInt(month);
  const y = parseInt(year);
  const runType = String(run_type || 'REGULAR').toUpperCase();
  const runSeq = Math.max(1, parseInt(run_sequence, 10) || 1);
  if (!['REGULAR', 'BONUS', 'ARREARS', 'FNF'].includes(runType)) {
    return errorResponse(res, 'run_type must be REGULAR, BONUS, ARREARS, or FNF.', 400);
  }
  if (m < 1 || m > 12) return errorResponse(res, 'month must be 1–12.', 400);
  if (y < 2020 || y > 2100) return errorResponse(res, 'year out of range.', 400);

  // Check if already finalized or exists as DRAFT
  const existing = await prisma.payrollRun.findUnique({
    where: {
      client_id_month_year_run_type_run_sequence: {
        client_id: clientId,
        month: m,
        year: y,
        run_type: runType,
        run_sequence: runSeq,
      },
    },
    include: { entries: true },
  });
  if (existing?.status === 'FINALIZED') {
    return errorResponse(res, `Payroll (${runType} #${runSeq}) for ${monthName(m)} ${y} is already finalized.`, 409);
  }

  // If a DRAFT exists and no specific overrides passed, pre-populate with previously saved draft days & OT
  const draftDaysMap = {};
  const draftOtMap = {};
  if (existing?.status === 'DRAFT' && existing.entries) {
    existing.entries.forEach((e) => {
      draftDaysMap[e.employee_id] = Number(e.days_worked);
      try {
        const comps = JSON.parse(e.components_json);
        if (comps.ot_hours !== undefined) {
          draftOtMap[e.employee_id] = Number(comps.ot_hours);
        }
      } catch (err) {}
    });
  }

  const effectiveAttendance = {
    ...draftDaysMap,
    ...attendanceOverrides,
  };

  const effectiveOt = {
    ...draftOtMap,
    ...otOverrides,
  };

  const { entries, errors, client } = await computePayroll(clientId, y, m, effectiveAttendance, effectiveOt, {
    bonusOverrides,
    tdsOverrides,
    includeReimbursements,
    syncLeaves,
    runType,
    runSequence: runSeq,
  });

  const preview = entries.map((e) => ({
    employee_id: e.employee_id,
    name: e._summary.name,
    roll_no: e._summary.roll_no,
    designation: e._summary.designation,
    annual_ctc: e._summary.annual_ctc,
    structure_version: e._summary.structure_version,
    is_prorated: e.is_prorated,
    days_worked: e.days_worked,
    total_days: e.total_days_in_month,
    approved_lop_days: e.approved_lop_days || 0,
    bank_missing: Boolean(e.bank_missing),
    ot_hours: e.ot_hours || 0,
    ot_amount: e.ot_amount || 0,
    bonus_amount: e.bonus_amount || 0,
    reimbursements_amount: e.reimbursements_amount || 0,
    gross_salary: e.gross_salary,
    basic_salary: e.basic_salary,
    employee_pf: e.employee_pf,
    employee_esi: e.employee_esi,
    professional_tax: e.professional_tax || 0,
    lwf_employee: e.lwf_employee || 0,
    lwf_employer: e.lwf_employer || 0,
    tds_deducted: e.tds_deducted || 0,
    loan_deduction: e.loan_deduction || 0,
    total_deductions: e.total_deductions,
    net_pay: e.net_pay,
    employer_pf: e.employer_pf,
    employer_esi: e.employer_esi,
    components: e._summary.components,
  }));

  const totals = {
    total_gross: preview.reduce((s, e) => s + Number(e.gross_salary), 0),
    total_pf: preview.reduce((s, e) => s + Number(e.employee_pf), 0),
    total_esi: preview.reduce((s, e) => s + Number(e.employee_esi), 0),
    total_pt: preview.reduce((s, e) => s + Number(e.professional_tax || 0), 0),
    total_lwf: preview.reduce((s, e) => s + Number(e.lwf_employee || 0), 0),
    total_tds: preview.reduce((s, e) => s + Number(e.tds_deducted || 0), 0),
    total_reimbursements: preview.reduce((s, e) => s + Number(e.reimbursements_amount || 0), 0),
    total_loans: preview.reduce((s, e) => s + Number(e.loan_deduction || 0), 0),
    total_net_pay: preview.reduce((s, e) => s + Number(e.net_pay), 0),
    total_employer_pf: preview.reduce((s, e) => s + Number(e.employer_pf), 0),
    total_employer_esi: preview.reduce((s, e) => s + Number(e.employer_esi), 0),
    total_ot_hours: preview.reduce((s, e) => s + Number(e.ot_hours || 0), 0),
    total_ot_amount: preview.reduce((s, e) => s + Number(e.ot_amount || 0), 0),
    employee_count: preview.length,
    prorated_count: preview.filter((e) => e.is_prorated).length,
    missing_bank_count: preview.filter((e) => e.bank_missing).length,
  };

  return successResponse(res, {
    month: m,
    year: y,
    run_type: runType,
    run_sequence: runSeq,
    month_name: monthName(m),
    already_draft: existing?.status === 'DRAFT',
    draft_run_id: existing?.id || null,
    draft_notes: existing?.notes || '',
    is_intravision: client?.name?.toLowerCase().includes('intravision'),
    client_flags: {
      pt_enabled: Boolean(client?.pt_enabled),
      lwf_enabled: Boolean(client?.lwf_enabled),
      tds_enabled: Boolean(client?.tds_enabled),
    },
    preview,
    entries: preview,
    totals,
    errors,
    total_employees: preview.length,
  });
}

// ── RUN PAYROLL (Save as DRAFT) ────────────────────────────────────────────

async function runPayroll(req, res) {
  const { clientId } = req.params;
  const {
    month,
    year,
    run_type = 'REGULAR',
    run_sequence = 1,
    notes,
    excludedEmployeeIds = [],
    attendanceOverrides = {},
    otOverrides = {},
    bonusOverrides = {},
    tdsOverrides = {},
    includeReimbursements = true,
    syncLeaves = false,
  } = req.body;

  if (!month || !year) return errorResponse(res, 'month and year are required.', 400);
  const m = parseInt(month);
  const y = parseInt(year);
  const runType = String(run_type || 'REGULAR').toUpperCase();
  const runSeq = Math.max(1, parseInt(run_sequence, 10) || 1);
  if (!['REGULAR', 'BONUS', 'ARREARS', 'FNF'].includes(runType)) {
    return errorResponse(res, 'run_type must be REGULAR, BONUS, ARREARS, or FNF.', 400);
  }

  // Check if already finalized
  const existing = await prisma.payrollRun.findUnique({
    where: {
      client_id_month_year_run_type_run_sequence: {
        client_id: clientId,
        month: m,
        year: y,
        run_type: runType,
        run_sequence: runSeq,
      },
    },
  });
  if (existing?.status === 'FINALIZED') {
    return errorResponse(res, `Payroll (${runType} #${runSeq}) for ${monthName(m)} ${y} is already finalized. Cannot re-run.`, 409);
  }

  let { entries, errors } = await computePayroll(clientId, y, m, attendanceOverrides, otOverrides, {
    bonusOverrides,
    tdsOverrides,
    includeReimbursements,
    syncLeaves,
    runType,
    runSequence: runSeq,
  });

  // Filter out skipped/ignored employees for this month
  if (Array.isArray(excludedEmployeeIds) && excludedEmployeeIds.length > 0) {
    const excludedSet = new Set(excludedEmployeeIds);
    entries = entries.filter((e) => !excludedSet.has(e.employee_id));
  }

  if (entries.length === 0) {
    return errorResponse(res, `No payroll entries to save (all employees were skipped or errored).`, 400);
  }

  // Upsert run record + entries in a transaction
  const run = await prisma.$transaction(async (tx) => {
    // Delete existing DRAFT and its entries if re-running
    if (existing?.status === 'DRAFT') {
      await tx.payrollEntry.deleteMany({ where: { payroll_run_id: existing.id } });
      await tx.payrollRun.delete({ where: { id: existing.id } });
    }

    const newRun = await tx.payrollRun.create({
      data: {
        client_id: clientId,
        month: m,
        year: y,
        run_type: runType,
        run_sequence: runSeq,
        status: 'DRAFT',
        run_by: req.user.id,
        notes: notes?.trim() || null,
      },
    });

    await tx.payrollEntry.createMany({
      data: entries.map((e) => ({
        payroll_run_id: newRun.id,
        employee_id: e.employee_id,
        salary_history_id: e.salary_history_id || e.history_id,
        total_days_in_month: e.total_days_in_month,
        days_worked: e.days_worked,
        is_prorated: e.is_prorated,
        components_json: e.components_json,
        gross_salary: e.gross_salary,
        basic_salary: e.basic_salary,
        employee_pf: e.employee_pf,
        employee_esi: e.employee_esi,
        professional_tax: e.professional_tax || 0,
        lwf_employee: e.lwf_employee || 0,
        lwf_employer: e.lwf_employer || 0,
        tds_deducted: e.tds_deducted || 0,
        reimbursements_amount: e.reimbursements_amount || 0,
        bonus_amount: e.bonus_amount || 0,
        loan_deduction: e.loan_deduction || 0,
        total_deductions: e.total_deductions,
        net_pay: e.net_pay,
        employer_pf: e.employer_pf,
        employer_esi: e.employer_esi,
        payout_status: 'PENDING',
      })),
    });

    return newRun;
  });

  await recordAuditLog({
    userId: req.user.id,
    userEmail: req.user.email,
    clientId,
    action: 'PAYROLL_DRAFT_SAVED',
    entityType: 'PAYROLL_RUN',
    targetId: run.id,
    details: { month: m, year: y, run_type: runType, run_sequence: runSeq, entry_count: entries.length },
    ipAddress: getClientIp(req),
  });

  return successResponse(
    res,
    { run_id: run.id, month: m, year: y, run_type: runType, run_sequence: runSeq, entry_count: entries.length, errors },
    'Payroll run saved as DRAFT.',
    201
  );
}

// ── GET PAYROLL RUN DETAIL ─────────────────────────────────────────────────

async function getPayrollRun(req, res) {
  const { clientId, runId } = req.params;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
    include: {
      client: true,
      run_by_user: { select: { name: true, email: true } },
      entries: {
        include: {
          employee: {
            select: {
              id: true,
              name: true,
              roll_no: true,
              designation: true,
              department: true,
              email: true,
              tax_regime: true,
              start_date: true,
              pan: true,
              uan: true,
              esic_number: true,
              bank_name: true,
              bank_account_no: true,
              bank_ifsc: true,
              bank_account_type: true,
            },
          },
        },
        orderBy: { employee: { name: 'asc' } },
      },
    },
  });

  if (!run) return errorResponse(res, 'Payroll run not found.', 404);

  // Parse components JSON & sanitize PII for low-privilege roles
  const entries = run.entries.map((e) => ({
    ...e,
    employee: sanitizeEmployeeForRole(e.employee, req.user?.role),
    components: JSON.parse(e.components_json),
  }));

  const totals = {
    total_gross: entries.reduce((s, e) => s + Number(e.gross_salary), 0),
    total_pf: entries.reduce((s, e) => s + Number(e.employee_pf), 0),
    total_esi: entries.reduce((s, e) => s + Number(e.employee_esi), 0),
    total_pt: entries.reduce((s, e) => s + Number(e.professional_tax || 0), 0),
    total_lwf: entries.reduce((s, e) => s + Number(e.lwf_employee || 0), 0),
    total_tds: entries.reduce((s, e) => s + Number(e.tds_deducted || 0), 0),
    total_reimbursements: entries.reduce((s, e) => s + Number(e.reimbursements_amount || 0), 0),
    total_loans: entries.reduce((s, e) => s + Number(e.loan_deduction || 0), 0),
    total_net_pay: entries.reduce((s, e) => s + Number(e.net_pay), 0),
    total_employer_pf: entries.reduce((s, e) => s + Number(e.employer_pf), 0),
    total_employer_esi: entries.reduce((s, e) => s + Number(e.employer_esi), 0),
    total_employer_lwf: entries.reduce((s, e) => s + Number(e.lwf_employer || 0), 0),
    paid_count: entries.filter((e) => e.payout_status === 'PAID').length,
    employee_count: entries.length,
  };

  return successResponse(res, { ...run, entries, totals });
}

// ── FINALIZE PAYROLL ───────────────────────────────────────────────────────

async function finalizePayroll(req, res) {
  const { clientId, runId } = req.params;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
    include: { entries: true },
  });
  if (!run) return errorResponse(res, 'Payroll run not found.', 404);
  if (run.status === 'FINALIZED') return errorResponse(res, 'Already finalized.', 409);

  const updated = await prisma.$transaction(async (tx) => {
    const finalizedRun = await tx.payrollRun.update({
      where: { id: runId },
      data: { status: 'FINALIZED', finalized_at: new Date() },
    });

    const empIdsWithReimb = (run.entries || [])
      .filter((e) => Number(e.reimbursements_amount || 0) > 0)
      .map((e) => e.employee_id);
    if (empIdsWithReimb.length > 0 && tx.reimbursement) {
      await tx.reimbursement
        .updateMany({
          where: {
            client_id: clientId,
            employee_id: { in: empIdsWithReimb },
            status: 'APPROVED',
            payroll_run_id: null,
          },
          data: { status: 'PAID', payroll_run_id: runId },
        })
        .catch(() => {});
    }

    const entriesWithLoan = (run.entries || []).filter((e) => Number(e.loan_deduction || 0) > 0);
    if (entriesWithLoan.length > 0 && tx.loanAdvance) {
      for (const entry of entriesWithLoan) {
        const activeLoans = await tx.loanAdvance
          .findMany({ where: { client_id: clientId, employee_id: entry.employee_id, status: 'ACTIVE' } })
          .catch(() => []);
        let deductedLeft = Number(entry.loan_deduction || 0);
        for (const loan of activeLoans) {
          if (deductedLeft <= 0) break;
          const rem = Number(loan.remaining_balance || 0);
          const applied = Math.min(rem, Number(loan.monthly_emi || 0), deductedLeft);
          const nextRem = Math.max(0, rem - applied);
          const nextPaid = Number(loan.paid_installments || 0) + 1;
          deductedLeft -= applied;
          await tx.loanAdvance.update({
            where: { id: loan.id },
            data: {
              paid_installments: nextPaid,
              remaining_balance: nextRem,
              status: nextRem <= 0 ? 'COMPLETED' : 'ACTIVE',
            },
          });
        }
      }
    }

    return finalizedRun;
  });

  await recordAuditLog({
    userId: req.user?.id,
    userEmail: req.user?.email,
    clientId,
    action: 'PAYROLL_FINALIZED',
    entityType: 'PAYROLL_RUN',
    targetId: runId,
    details: { month: run.month, year: run.year },
    ipAddress: getClientIp(req),
  });

  return successResponse(res, updated, `Payroll for ${monthName(run.month)} ${run.year} finalized.`);
}

// ── EXPORT PAYROLL CSV ─────────────────────────────────────────────────────

async function exportPayrollCSV(req, res) {
  const { clientId, runId } = req.params;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
    include: {
      client: { select: { name: true } },
      entries: {
        include: {
          employee: { select: { name: true, roll_no: true, designation: true, department: true, tax_regime: true } },
        },
        orderBy: { employee: { name: 'asc' } },
      },
    },
  });

  if (!run) return errorResponse(res, 'Payroll run not found.', 404);

  const rows = [
    [
      'Roll No', 'Name', 'Designation', 'Department', 'Tax Regime',
      'Days Worked', 'Total Days', 'Prorated', 'Gross Salary', 'Basic',
      'Reimbursements', 'Employee PF', 'Employee ESI', 'Professional Tax',
      'LWF Employee', 'TDS', 'Loan EMI', 'Total Deductions', 'Net Pay',
      'Employer PF', 'Employer ESI', 'Employer LWF', 'Payout Status', 'UTR Reference',
    ],
  ];

  for (const e of run.entries) {
    rows.push([
      e.employee.roll_no,
      e.employee.name,
      e.employee.designation,
      e.employee.department || '',
      e.employee.tax_regime,
      e.days_worked,
      e.total_days_in_month,
      e.is_prorated ? 'Yes' : 'No',
      Number(e.gross_salary),
      Number(e.basic_salary),
      Number(e.reimbursements_amount || 0),
      Number(e.employee_pf),
      Number(e.employee_esi),
      Number(e.professional_tax || 0),
      Number(e.lwf_employee || 0),
      Number(e.tds_deducted || 0),
      Number(e.loan_deduction || 0),
      Number(e.total_deductions),
      Number(e.net_pay),
      Number(e.employer_pf),
      Number(e.employer_esi),
      Number(e.lwf_employer || 0),
      e.payout_status || 'PENDING',
      e.utr_number || '',
    ]);
  }

  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const filename = `payroll_${run.client.name}_${monthName(run.month)}_${run.year}.csv`;

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
}

// ── BANK ADVICE / NEFT-RTGS-IMPS EXPORT ────────────────────────────────────

async function exportBankAdvice(req, res) {
  const { clientId, runId } = req.params;
  const { format = 'GENERIC_NEFT', preview = 'false', markExported = 'false' } = req.query;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
    include: {
      client: true,
      entries: {
        include: { employee: true },
        orderBy: { employee: { name: 'asc' } },
      },
    },
  });

  if (!run) return errorResponse(res, 'Payroll run not found.', 404);

  const items = run.entries
    .filter((e) => e.payout_status !== 'ON_HOLD')
    .map((e) => ({
      code: e.employee?.roll_no || '',
      name: e.employee?.name || '',
      email: e.employee?.email || '',
      bank_name: e.employee?.bank_name || '',
      bank_account_no: e.employee?.bank_account_no || '',
      bank_ifsc: e.employee?.bank_ifsc || '',
      bank_account_type: e.employee?.bank_account_type || 'SAVINGS',
      net_amount: Number(e.net_pay || 0),
      payout_status: e.payout_status || 'PENDING',
      utr_number: e.utr_number || '',
    }));

  const periodLabel = `${monthName(run.month)} ${run.year}`;
  const result = generateBankAdviceExport({
    items,
    client: run.client,
    periodLabel,
    bankFormat: format,
  });

  if (markExported === 'true') {
    await prisma.payrollEntry.updateMany({
      where: { payroll_run_id: runId, payout_status: 'PENDING' },
      data: { payout_status: 'FILE_EXPORTED' },
    });
    await recordAuditLog({
      userId: req.user?.id,
      userEmail: req.user?.email,
      clientId,
      action: 'BANK_ADVICE_EXPORTED',
      entityType: 'PAYROLL_RUN',
      targetId: runId,
      details: { format, totalRecords: result.summary.totalRecords, totalAmount: result.summary.totalAmount },
      ipAddress: getClientIp(req),
    });
  }

  if (preview === 'true') {
    return successResponse(res, result.summary);
  }

  const filename = `bank_advice_${format.toLowerCase()}_${run.client.name}_${monthName(run.month)}_${run.year}.csv`;
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(result.csv);
}

// ── RECORD PAYOUT UTR / SETTLEMENT STATUS ──────────────────────────────────

async function updateEntryPayouts(req, res) {
  const { clientId, runId } = req.params;
  const { updates = [] } = req.body;

  const run = await prisma.payrollRun.findFirst({ where: { id: runId, client_id: clientId } });
  if (!run) return errorResponse(res, 'Payroll run not found.', 404);

  const validStatuses = ['PENDING', 'FILE_EXPORTED', 'PAID', 'ON_HOLD'];
  const updatedIds = [];

  await prisma.$transaction(async (tx) => {
    for (const u of updates) {
      if (!u.entry_id || !validStatuses.includes(u.payout_status)) continue;
      const existingEntry = await tx.payrollEntry.findFirst({
        where: { id: u.entry_id, payroll_run_id: runId },
      });
      if (!existingEntry) continue;

      await tx.payrollEntry.update({
        where: { id: u.entry_id },
        data: {
          payout_status: u.payout_status,
          utr_number: u.utr_number !== undefined ? (u.utr_number?.trim() || null) : existingEntry.utr_number,
          paid_at: u.payout_status === 'PAID' ? (u.paid_at ? new Date(u.paid_at) : new Date()) : null,
        },
      });
      updatedIds.push(u.entry_id);
    }
  });

  await recordAuditLog({
    userId: req.user?.id,
    userEmail: req.user?.email,
    clientId,
    action: 'PAYOUT_UTR_UPDATED',
    entityType: 'PAYROLL_RUN',
    targetId: runId,
    details: { updatedCount: updatedIds.length },
    ipAddress: getClientIp(req),
  });

  return successResponse(res, { updatedCount: updatedIds.length }, 'Payout statuses updated.');
}

// ── EPFO ECR (.TXT) & STATUTORY CHALLAN SUMMARY ────────────────────────────

async function exportPayrollECR(req, res) {
  const { clientId, runId } = req.params;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
    include: {
      client: { select: { name: true, pf_code: true } },
      entries: {
        include: { employee: { select: { name: true, roll_no: true, uan: true } } },
        orderBy: { employee: { roll_no: 'asc' } },
      },
    },
  });

  if (!run) return errorResponse(res, 'Payroll run not found.', 404);

  const ecrText = generateEPFOEcrText(run.entries);
  const filename = `EPFO_ECR_${run.client.name}_${monthName(run.month)}_${run.year}.txt`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(ecrText);
}

async function getStatutorySummary(req, res) {
  const { clientId, runId } = req.params;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
    include: {
      client: true,
      entries: {
        include: { employee: { select: { id: true, name: true, roll_no: true, pan: true, uan: true, esic_number: true } } },
      },
    },
  });

  if (!run) return errorResponse(res, 'Payroll run not found.', 404);

  const entries = run.entries || [];
  const summary = {
    period: `${monthName(run.month)} ${run.year}`,
    pf: {
      establishment_code: run.client?.pf_code || 'Not configured',
      member_count: entries.filter((e) => Number(e.employee_pf) > 0).length,
      employee_share: entries.reduce((s, e) => s + Number(e.employee_pf || 0), 0),
      employer_share: entries.reduce((s, e) => s + Number(e.employer_pf || 0), 0),
      missing_uan_count: entries.filter((e) => !e.employee?.uan).length,
    },
    esic: {
      esic_code: run.client?.esic_code || 'Not configured',
      member_count: entries.filter((e) => Number(e.employee_esi) > 0).length,
      employee_share: entries.reduce((s, e) => s + Number(e.employee_esi || 0), 0),
      employer_share: entries.reduce((s, e) => s + Number(e.employer_esi || 0), 0),
    },
    pt: {
      state: run.client?.state || 'Not set',
      total_pt: entries.reduce((s, e) => s + Number(e.professional_tax || 0), 0),
    },
    lwf: {
      employee_share: entries.reduce((s, e) => s + Number(e.lwf_employee || 0), 0),
      employer_share: entries.reduce((s, e) => s + Number(e.lwf_employer || 0), 0),
    },
    tds_24q: {
      tan: run.client?.tan || 'Not configured',
      total_tds: entries.reduce((s, e) => s + Number(e.tds_deducted || 0), 0),
      missing_pan_count: entries.filter((e) => !e.employee?.pan).length,
    },
  };

  return successResponse(res, summary);
}

// ── DELETE DRAFT PAYROLL RUN ───────────────────────────────────────────────

async function deletePayrollRun(req, res) {
  const { clientId, runId } = req.params;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
  });

  if (!run) return errorResponse(res, 'Payroll run not found.', 404);
  if (run.status === 'FINALIZED') {
    return errorResponse(res, 'Cannot delete a finalized payroll run.', 400);
  }

  await prisma.$transaction([
    prisma.payrollEntry.deleteMany({ where: { payroll_run_id: runId } }),
    prisma.payrollRun.delete({ where: { id: runId } }),
  ]);

  return successResponse(res, { id: runId }, 'Draft payroll run discarded successfully.');
}

// ── EMAIL PAYSLIPS ─────────────────────────────────────────────────────────

async function emailPayrollPayslips(req, res) {
  const { clientId, runId } = req.params;

  const run = await prisma.payrollRun.findFirst({
    where: { id: runId, client_id: clientId },
    include: {
      client: { select: { id: true, name: true } },
      entries: {
        include: {
          employee: { select: { id: true, name: true, email: true, roll_no: true } },
        },
      },
    },
  });

  if (!run) return errorResponse(res, 'Payroll run not found.', 404);

  const periodLabel = `${monthName(run.month)} ${run.year}`;
  const configured = isEmailConfigured();
  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const entry of run.entries || []) {
    if (!entry.employee?.email) {
      skippedCount++;
      continue;
    }
    const result = await sendPayslipEmail({
      to: entry.employee.email,
      employeeName: entry.employee.name,
      clientName: run.client?.name,
      periodLabel,
      netPay: entry.net_pay,
      grossSalary: entry.gross_salary,
      totalDeductions: entry.total_deductions,
    });
    if (result.sent) {
      sentCount++;
    } else if (!result.configured) {
      skippedCount++;
    } else {
      failedCount++;
    }
  }

  await recordAuditLog({
    userId: req.user?.id,
    userEmail: req.user?.email,
    clientId,
    action: 'PAYSLIPS_EMAIL_DISPATCHED',
    entityType: 'PAYROLL_RUN',
    targetId: runId,
    details: { configured, sentCount, skippedCount, failedCount },
    ipAddress: getClientIp(req),
  });

  return successResponse(
    res,
    {
      run_id: run.id,
      period: periodLabel,
      configured,
      total_entries: (run.entries || []).length,
      sent: sentCount,
      skipped: skippedCount,
      failed: failedCount,
    },
    configured
      ? `Dispatched ${sentCount} payslip email(s).`
      : 'SMTP is not configured; email delivery skipped.'
  );
}

module.exports = {
  getPayrollHubSummary,
  listPayrollRuns,
  previewPayroll,
  runPayroll,
  getPayrollRun,
  finalizePayroll,
  exportPayrollCSV,
  exportBankAdvice,
  updateEntryPayouts,
  exportPayrollECR,
  getStatutorySummary,
  deletePayrollRun,
  emailPayrollPayslips,
};

