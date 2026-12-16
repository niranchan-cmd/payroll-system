const prisma = require('../utils/prisma');
const { successResponse, errorResponse } = require('../utils/response.utils');
const {
  getCurrentFinancialYear,
  generateForm24QData,
  generateESICReturnCSV,
  generatePTReturnCSV,
  generateForm16Data,
} = require('../services/compliance.service');
const { calculateSalaryComponents } = require('../services/salary.service');
const { generateBankAdviceExport } = require('../services/bankAdvice.service');
const { sendStatusNotificationEmail } = require('../services/email.service');
const { recordAuditLog, getClientIp } = require('../utils/audit.utils');

const TDS_DEFAULT_RATES = {
  '194J': 10,
  '194C_IND': 1,
  '194C_COMP': 2,
  NONE: 0,
};

// ─── IT DECLARATIONS (FORM 12BB) ──────────────────────────────────────────────

async function getTaxDeclarations(req, res) {
  const { clientId } = req.params;
  const fy = req.query.fy || getCurrentFinancialYear();

  const list = await prisma.taxDeclaration.findMany({
    where: { client_id: clientId, financial_year: fy },
    include: {
      employee: { select: { id: true, name: true, roll_no: true, designation: true, tax_regime: true, pan: true } },
    },
    orderBy: { updated_at: 'desc' },
  });

  return successResponse(res, list);
}

async function upsertTaxDeclaration(req, res) {
  const { clientId } = req.params;
  const {
    employee_id,
    financial_year = getCurrentFinancialYear(),
    regime = 'NEW',
    sec_80c = 0,
    sec_80d = 0,
    sec_80ccd_1b = 0,
    hra_rent_annual = 0,
    is_metro = false,
    home_loan_interest = 0,
    other_exemptions = 0,
    proof_notes,
    proof_url,
  } = req.body;

  if (!employee_id) return errorResponse(res, 'employee_id is required.', 400);

  const emp = await prisma.employee.findFirst({ where: { id: employee_id, client_id: clientId } });
  if (!emp) return errorResponse(res, 'Employee not found in this client organization.', 404);

  const decl = await prisma.taxDeclaration.upsert({
    where: {
      client_id_employee_id_financial_year: {
        client_id: clientId,
        employee_id,
        financial_year,
      },
    },
    create: {
      client_id: clientId,
      employee_id,
      financial_year,
      regime,
      sec_80c: Number(sec_80c || 0),
      sec_80d: Number(sec_80d || 0),
      sec_80ccd_1b: Number(sec_80ccd_1b || 0),
      hra_rent_annual: Number(hra_rent_annual || 0),
      is_metro: Boolean(is_metro),
      home_loan_interest: Number(home_loan_interest || 0),
      other_exemptions: Number(other_exemptions || 0),
      proof_notes: proof_notes?.trim() || null,
      proof_url: proof_url?.trim() || null,
      status: 'PENDING',
    },
    update: {
      regime,
      sec_80c: Number(sec_80c || 0),
      sec_80d: Number(sec_80d || 0),
      sec_80ccd_1b: Number(sec_80ccd_1b || 0),
      hra_rent_annual: Number(hra_rent_annual || 0),
      is_metro: Boolean(is_metro),
      home_loan_interest: Number(home_loan_interest || 0),
      other_exemptions: Number(other_exemptions || 0),
      proof_notes: proof_notes?.trim() || null,
      proof_url: proof_url?.trim() || null,
      status: 'PENDING',
    },
  });

  // Keep employee tax_regime aligned with latest declaration
  if (regime === 'OLD' || regime === 'NEW') {
    await prisma.employee.update({ where: { id: employee_id }, data: { tax_regime: regime } });
  }

  return successResponse(res, decl, 'Tax declaration saved.', 201);
}

async function reviewTaxDeclaration(req, res) {
  const { clientId, declId } = req.params;
  const { status } = req.body;

  if (!['VERIFIED', 'REJECTED', 'PENDING'].includes(status)) {
    return errorResponse(res, 'status must be VERIFIED, REJECTED, or PENDING.', 400);
  }

  const existing = await prisma.taxDeclaration.findFirst({ where: { id: declId, client_id: clientId } });
  if (!existing) return errorResponse(res, 'Tax declaration not found.', 404);

  const updated = await prisma.taxDeclaration.update({
    where: { id: declId },
    data: {
      status,
      reviewed_by: req.user.email,
      reviewed_at: new Date(),
    },
  });

  await recordAuditLog({
    userId: req.user.id,
    userEmail: req.user.email,
    clientId,
    action: `TAX_DECLARATION_${status}`,
    entityType: 'TAX_DECLARATION',
    targetId: declId,
    ipAddress: getClientIp(req),
  });

  return successResponse(res, updated, `Tax declaration marked as ${status}.`);
}

// ─── REIMBURSEMENTS & EXPENSE CLAIMS ──────────────────────────────────────────

async function getReimbursements(req, res) {
  const { clientId } = req.params;
  const { status } = req.query;

  const list = await prisma.reimbursement.findMany({
    where: {
      client_id: clientId,
      ...(status && status !== 'ALL' ? { status } : {}),
    },
    include: {
      employee: { select: { id: true, name: true, roll_no: true, designation: true } },
    },
    orderBy: { created_at: 'desc' },
  });

  return successResponse(res, list);
}

async function createReimbursement(req, res) {
  const { clientId } = req.params;
  const { employee_id, category = 'TRAVEL', title, amount, expense_date, receipt_url, notes } = req.body;

  if (!employee_id || !title || !amount || !expense_date) {
    return errorResponse(res, 'employee_id, title, amount, and expense_date are required.', 400);
  }
  const amt = Number(amount);
  if (isNaN(amt) || amt <= 0) return errorResponse(res, 'amount must be positive.', 400);

  const emp = await prisma.employee.findFirst({ where: { id: employee_id, client_id: clientId } });
  if (!emp) return errorResponse(res, 'Employee not found in this client organization.', 404);

  const claim = await prisma.reimbursement.create({
    data: {
      client_id: clientId,
      employee_id,
      category,
      title: title.trim(),
      amount: amt,
      expense_date: new Date(expense_date),
      receipt_url: receipt_url?.trim() || null,
      notes: notes?.trim() || null,
      status: 'PENDING',
    },
  });

  return successResponse(res, claim, 'Reimbursement claim submitted.', 201);
}

async function updateReimbursementStatus(req, res) {
  const { clientId, claimId } = req.params;
  const { status } = req.body;

  if (!['APPROVED', 'REJECTED', 'PAID'].includes(status)) {
    return errorResponse(res, 'status must be APPROVED, REJECTED, or PAID.', 400);
  }

  const existing = await prisma.reimbursement.findFirst({ where: { id: claimId, client_id: clientId } });
  if (!existing) return errorResponse(res, 'Reimbursement claim not found.', 404);

  const updated = await prisma.reimbursement.update({
    where: { id: claimId },
    data: {
      status,
      approved_by: req.user.email,
      approved_at: new Date(),
    },
    include: {
      employee: { select: { id: true, name: true, email: true } },
      client: { select: { id: true, name: true } },
    },
  });

  await recordAuditLog({
    userId: req.user.id,
    userEmail: req.user.email,
    clientId,
    action: `REIMBURSEMENT_${status}`,
    entityType: 'REIMBURSEMENT',
    targetId: claimId,
    details: { amount: existing.amount, employee_id: existing.employee_id },
    ipAddress: getClientIp(req),
  });

  if ((status === 'APPROVED' || status === 'REJECTED') && updated.employee?.email) {
    sendStatusNotificationEmail({
      to: updated.employee.email,
      employeeName: updated.employee.name,
      clientName: updated.client?.name,
      entityType: 'Reimbursement Claim',
      itemSummary: `${existing.title} (INR ${Number(existing.amount || 0)})`,
      status,
    }).catch(() => {});
  }

  return successResponse(res, updated, `Reimbursement marked as ${status}.`);
}

// ─── LOANS & SALARY ADVANCES ──────────────────────────────────────────────────

async function getLoans(req, res) {
  const { clientId } = req.params;
  const loans = await prisma.loanAdvance.findMany({
    where: { client_id: clientId },
    include: {
      employee: { select: { id: true, name: true, roll_no: true, designation: true } },
    },
    orderBy: { created_at: 'desc' },
  });
  return successResponse(res, loans);
}

async function createLoan(req, res) {
  const { clientId } = req.params;
  const {
    employee_id,
    loan_type = 'SALARY_ADVANCE',
    principal_amount,
    total_installments = 3,
    start_month,
    start_year,
    reason,
  } = req.body;

  if (!employee_id || !principal_amount) {
    return errorResponse(res, 'employee_id and principal_amount are required.', 400);
  }
  const principal = Number(principal_amount);
  const installments = Math.max(1, parseInt(total_installments, 10) || 1);
  if (isNaN(principal) || principal <= 0) {
    return errorResponse(res, 'principal_amount must be a positive number.', 400);
  }

  const emp = await prisma.employee.findFirst({ where: { id: employee_id, client_id: clientId } });
  if (!emp) return errorResponse(res, 'Employee not found in this client organization.', 404);

  const now = new Date();
  const emi = Math.round(principal / installments);

  const loan = await prisma.loanAdvance.create({
    data: {
      client_id: clientId,
      employee_id,
      loan_type,
      principal_amount: principal,
      monthly_emi: emi,
      total_installments: installments,
      paid_installments: 0,
      remaining_balance: principal,
      start_month: parseInt(start_month, 10) || now.getMonth() + 1,
      start_year: parseInt(start_year, 10) || now.getFullYear(),
      reason: reason?.trim() || null,
      status: 'ACTIVE',
      approved_by: req.user.email,
    },
  });

  await recordAuditLog({
    userId: req.user.id,
    userEmail: req.user.email,
    clientId,
    action: 'LOAN_CREATED',
    entityType: 'LOAN',
    targetId: loan.id,
    details: { principal, emi, installments, employee_id },
    ipAddress: getClientIp(req),
  });

  return successResponse(res, loan, 'Loan / Advance schedule created.', 201);
}

async function updateLoanStatus(req, res) {
  const { clientId, loanId } = req.params;
  const { status } = req.body;

  if (!['ACTIVE', 'COMPLETED', 'CANCELLED'].includes(status)) {
    return errorResponse(res, 'status must be ACTIVE, COMPLETED, or CANCELLED.', 400);
  }

  const existing = await prisma.loanAdvance.findFirst({ where: { id: loanId, client_id: clientId } });
  if (!existing) return errorResponse(res, 'Loan record not found.', 404);

  const updated = await prisma.loanAdvance.update({
    where: { id: loanId },
    data: {
      status,
      ...(status === 'COMPLETED' ? { remaining_balance: 0 } : {}),
    },
  });

  return successResponse(res, updated, `Loan status updated to ${status}.`);
}

// ─── CONTRACTORS & FREELANCERS (194C / 194J) ──────────────────────────────────

async function getContractors(req, res) {
  const { clientId } = req.params;
  const list = await prisma.contractor.findMany({
    where: { client_id: clientId },
    include: { payouts: true },
    orderBy: { created_at: 'desc' },
  });
  return successResponse(res, list);
}

async function createContractor(req, res) {
  const { clientId } = req.params;
  const {
    name,
    email,
    phone,
    pan,
    gstin,
    tds_section = '194J',
    tds_rate,
    bank_name,
    bank_account_no,
    bank_ifsc,
  } = req.body;

  if (!name || !name.trim()) return errorResponse(res, 'Contractor name is required.', 400);

  const rate = tds_rate !== undefined && tds_rate !== '' ? Number(tds_rate) : (TDS_DEFAULT_RATES[tds_section] ?? 10);

  const contractor = await prisma.contractor.create({
    data: {
      client_id: clientId,
      name: name.trim(),
      email: email?.trim() || null,
      phone: phone?.trim() || null,
      pan: pan?.trim()?.toUpperCase() || null,
      gstin: gstin?.trim()?.toUpperCase() || null,
      tds_section,
      tds_rate: rate,
      bank_name: bank_name?.trim() || null,
      bank_account_no: bank_account_no?.trim() || null,
      bank_ifsc: bank_ifsc?.trim()?.toUpperCase() || null,
      status: 'ACTIVE',
    },
  });

  return successResponse(res, contractor, 'Contractor added.', 201);
}

async function getContractorPayouts(req, res) {
  const { clientId } = req.params;
  const payouts = await prisma.contractorPayout.findMany({
    where: { client_id: clientId },
    include: { contractor: true },
    orderBy: { invoice_date: 'desc' },
  });
  return successResponse(res, payouts);
}

async function createContractorPayout(req, res) {
  const { clientId } = req.params;
  const { contractor_id, invoice_no, invoice_date, description, gross_amount } = req.body;

  if (!contractor_id || !gross_amount || !invoice_date) {
    return errorResponse(res, 'contractor_id, gross_amount, and invoice_date are required.', 400);
  }

  const gross = Number(gross_amount);
  if (isNaN(gross) || gross <= 0) return errorResponse(res, 'gross_amount must be positive.', 400);

  const contractor = await prisma.contractor.findFirst({ where: { id: contractor_id, client_id: clientId } });
  if (!contractor) return errorResponse(res, 'Contractor not found in this client organization.', 404);

  const tdsRate = Number(contractor.tds_rate || 0);
  const tdsAmount = Math.round((gross * tdsRate) / 100);
  const netAmount = Math.max(0, Math.round(gross - tdsAmount));

  const payout = await prisma.contractorPayout.create({
    data: {
      client_id: clientId,
      contractor_id,
      invoice_no: invoice_no?.trim() || null,
      invoice_date: new Date(invoice_date),
      description: description?.trim() || null,
      gross_amount: gross,
      tds_amount: tdsAmount,
      net_amount: netAmount,
      payout_status: 'PENDING',
      created_by: req.user.email,
    },
  });

  return successResponse(res, payout, 'Contractor invoice & TDS payout recorded.', 201);
}

async function updateContractorPayoutStatus(req, res) {
  const { clientId, payoutId } = req.params;
  const { payout_status, utr_number } = req.body;

  if (!['PENDING', 'FILE_EXPORTED', 'PAID'].includes(payout_status)) {
    return errorResponse(res, 'payout_status must be PENDING, FILE_EXPORTED, or PAID.', 400);
  }

  const existing = await prisma.contractorPayout.findFirst({ where: { id: payoutId, client_id: clientId } });
  if (!existing) return errorResponse(res, 'Contractor payout not found.', 404);

  const updated = await prisma.contractorPayout.update({
    where: { id: payoutId },
    data: {
      payout_status,
      utr_number: utr_number !== undefined ? (utr_number?.trim() || null) : existing.utr_number,
      paid_at: payout_status === 'PAID' ? new Date() : null,
    },
  });

  return successResponse(res, updated, 'Contractor payout status updated.');
}

async function exportContractorBankAdvice(req, res) {
  const { clientId } = req.params;
  const { format = 'GENERIC_NEFT' } = req.query;

  const client = await prisma.client.findUnique({ where: { id: clientId } });
  const payouts = await prisma.contractorPayout.findMany({
    where: { client_id: clientId, payout_status: { in: ['PENDING', 'FILE_EXPORTED'] } },
    include: { contractor: true },
  });

  const items = payouts.map((p, idx) => ({
    code: p.invoice_no || `CON-${idx + 1}`,
    name: p.contractor?.name || 'Vendor',
    email: p.contractor?.email || '',
    bank_name: p.contractor?.bank_name || '',
    bank_account_no: p.contractor?.bank_account_no || '',
    bank_ifsc: p.contractor?.bank_ifsc || '',
    bank_account_type: 'CURRENT',
    net_amount: Number(p.net_amount || 0),
    payout_status: p.payout_status,
    utr_number: p.utr_number || '',
  }));

  const result = generateBankAdviceExport({
    items,
    client,
    periodLabel: 'Contractors',
    bankFormat: format,
  });

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="contractor_bank_advice_${format.toLowerCase()}.csv"`);
  return res.send(result.csv);
}

// ─── FULL & FINAL (F&F) SETTLEMENT ────────────────────────────────────────────

async function getFnFSettlements(req, res) {
  const { clientId } = req.params;
  const list = await prisma.fnFSettlement.findMany({
    where: { client_id: clientId },
    include: {
      employee: { select: { id: true, name: true, roll_no: true, designation: true, start_date: true, status: true } },
    },
    orderBy: { created_at: 'desc' },
  });
  return successResponse(res, list);
}

async function calculateFnFPreview(req, res) {
  const { clientId } = req.params;
  const { employee_id, last_working_day, notice_pay_recovery = 0, other_deductions = 0, bonus_pending = 0 } = req.body;

  if (!employee_id || !last_working_day) {
    return errorResponse(res, 'employee_id and last_working_day are required.', 400);
  }

  const emp = await prisma.employee.findFirst({
    where: { id: employee_id, client_id: clientId },
    include: {
      salary_histories: {
        include: {
          structure_version: { include: { components: { orderBy: { display_order: 'asc' } } } },
        },
        orderBy: { effective_from: 'desc' },
      },
    },
  });
  if (!emp) return errorResponse(res, 'Employee not found in this client organization.', 404);

  const lwd = new Date(last_working_day);
  const currentHist = emp.salary_histories.find((h) => !h.effective_to) || emp.salary_histories[0];
  const monthlyCTC = currentHist ? Number(currentHist.annual_ctc) / 12 : 0;
  const daysInMonth = new Date(lwd.getFullYear(), lwd.getMonth() + 1, 0).getDate();
  const dailyRate = daysInMonth > 0 ? monthlyCTC / daysInMonth : 0;
  const unpaidSalary = Math.round(dailyRate * lwd.getDate());

  // Unused Privilege + Casual leave balance encashment
  const lb = await prisma.leaveBalance
    .findFirst({ where: { client_id: clientId, employee_id, year: lwd.getFullYear() } })
    .catch(() => null);
  const unusedPriv = lb ? Math.max(0, Number(lb.priv_allocated) - Number(lb.priv_used)) : 0;
  const leaveEncashmentAmount = Math.round(unusedPriv * (monthlyCTC / 26));

  // Gratuity eligibility (4 years 240 days / ~4.66 years in India Payment of Gratuity Act)
  const yearsServed = (lwd - new Date(emp.start_date)) / (1000 * 60 * 60 * 24 * 365.25);
  let monthlyBasic = monthlyCTC * 0.4;
  if (currentHist?.structure_version?.components?.length) {
    const breakdown = calculateSalaryComponents(
      Number(currentHist.annual_ctc),
      currentHist.structure_version.components,
      currentHist.structure_version.rounding_rule,
      currentHist.structure_version.remainder_comp
    );
    const basicComp = breakdown.includedComponents.find((c) => c.name.toLowerCase() === 'basic');
    if (basicComp && Number(basicComp.monthly) > 0) {
      monthlyBasic = Number(basicComp.monthly);
    }
  }
  const gratuityAmount = yearsServed >= 4.66 ? Math.round((monthlyBasic * 15 * Math.round(yearsServed)) / 26) : 0;

  // Pending approved reimbursements
  const pendingReimbs = await prisma.reimbursement
    .findMany({ where: { client_id: clientId, employee_id, status: 'APPROVED', payroll_run_id: null } })
    .catch(() => []);
  const reimbursementPending = Math.round(pendingReimbs.reduce((s, r) => s + Number(r.amount || 0), 0));

  // Active loan balance recovery
  const activeLoans = await prisma.loanAdvance
    .findMany({ where: { client_id: clientId, employee_id, status: 'ACTIVE' } })
    .catch(() => []);
  const loanRecovery = Math.round(activeLoans.reduce((s, l) => s + Number(l.remaining_balance || 0), 0));

  const totalCredits = unpaidSalary + leaveEncashmentAmount + gratuityAmount + reimbursementPending + Number(bonus_pending || 0);
  const totalDebits = loanRecovery + Number(notice_pay_recovery || 0) + Number(other_deductions || 0);
  const netSettlement = Math.round(totalCredits - totalDebits);

  return successResponse(res, {
    employee_id,
    employee_name: emp.name,
    last_working_day,
    years_served: Number(yearsServed.toFixed(2)),
    unpaid_salary: unpaidSalary,
    leave_encashment_days: unusedPriv,
    leave_encashment_amount: leaveEncashmentAmount,
    gratuity_amount: gratuityAmount,
    reimbursement_pending: reimbursementPending,
    bonus_pending: Number(bonus_pending || 0),
    loan_recovery: loanRecovery,
    notice_pay_recovery: Number(notice_pay_recovery || 0),
    other_deductions: Number(other_deductions || 0),
    net_settlement: netSettlement,
  });
}

async function createOrUpdateFnF(req, res) {
  const { clientId } = req.params;
  const payload = req.body;

  if (!payload.employee_id || !payload.last_working_day) {
    return errorResponse(res, 'employee_id and last_working_day are required.', 400);
  }

  const emp = await prisma.employee.findFirst({ where: { id: payload.employee_id, client_id: clientId } });
  if (!emp) return errorResponse(res, 'Employee not found in this client organization.', 404);

  const fnf = await prisma.fnFSettlement.upsert({
    where: { employee_id: payload.employee_id },
    create: {
      client_id: clientId,
      employee_id: payload.employee_id,
      resignation_date: payload.resignation_date ? new Date(payload.resignation_date) : null,
      last_working_day: new Date(payload.last_working_day),
      exit_reason: payload.exit_reason || 'RESIGNATION',
      unpaid_salary: Number(payload.unpaid_salary || 0),
      leave_encashment_days: Number(payload.leave_encashment_days || 0),
      leave_encashment_amount: Number(payload.leave_encashment_amount || 0),
      gratuity_amount: Number(payload.gratuity_amount || 0),
      bonus_pending: Number(payload.bonus_pending || 0),
      reimbursement_pending: Number(payload.reimbursement_pending || 0),
      notice_pay_recovery: Number(payload.notice_pay_recovery || 0),
      loan_recovery: Number(payload.loan_recovery || 0),
      tds_adjustment: Number(payload.tds_adjustment || 0),
      other_deductions: Number(payload.other_deductions || 0),
      net_settlement: Number(payload.net_settlement || 0),
      notes: payload.notes || null,
      status: 'DRAFT',
      created_by: req.user.email,
    },
    update: {
      last_working_day: new Date(payload.last_working_day),
      exit_reason: payload.exit_reason || 'RESIGNATION',
      unpaid_salary: Number(payload.unpaid_salary || 0),
      leave_encashment_days: Number(payload.leave_encashment_days || 0),
      leave_encashment_amount: Number(payload.leave_encashment_amount || 0),
      gratuity_amount: Number(payload.gratuity_amount || 0),
      bonus_pending: Number(payload.bonus_pending || 0),
      reimbursement_pending: Number(payload.reimbursement_pending || 0),
      notice_pay_recovery: Number(payload.notice_pay_recovery || 0),
      loan_recovery: Number(payload.loan_recovery || 0),
      tds_adjustment: Number(payload.tds_adjustment || 0),
      other_deductions: Number(payload.other_deductions || 0),
      net_settlement: Number(payload.net_settlement || 0),
      notes: payload.notes || null,
    },
  });

  return successResponse(res, fnf, 'Full & Final settlement saved.', 201);
}

async function updateFnFStatus(req, res) {
  const { clientId, fnfId } = req.params;
  const { status, utr_number } = req.body;

  if (!['DRAFT', 'FINALIZED', 'PAID'].includes(status)) {
    return errorResponse(res, 'status must be DRAFT, FINALIZED, or PAID.', 400);
  }

  const existing = await prisma.fnFSettlement.findFirst({ where: { id: fnfId, client_id: clientId } });
  if (!existing) return errorResponse(res, 'F&F settlement record not found.', 404);

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.fnFSettlement.update({
      where: { id: fnfId },
      data: {
        status,
        utr_number: utr_number !== undefined ? (utr_number?.trim() || null) : existing.utr_number,
        paid_at: status === 'PAID' ? new Date() : existing.paid_at,
      },
    });

    if (status === 'FINALIZED' || status === 'PAID') {
      await tx.employee.update({
        where: { id: existing.employee_id },
        data: {
          status: 'INACTIVE',
          exit_date: existing.last_working_day,
          exit_reason: existing.exit_reason,
        },
      });
    }

    if (status === 'PAID') {
      await tx.loanAdvance
        .updateMany({
          where: { client_id: clientId, employee_id: existing.employee_id, status: 'ACTIVE' },
          data: { status: 'COMPLETED', remaining_balance: 0 },
        })
        .catch(() => {});
      await tx.reimbursement
        .updateMany({
          where: { client_id: clientId, employee_id: existing.employee_id, status: 'APPROVED', payroll_run_id: null },
          data: { status: 'PAID' },
        })
        .catch(() => {});
    }

    return rec;
  });

  await recordAuditLog({
    userId: req.user.id,
    userEmail: req.user.email,
    clientId,
    action: `FNF_${status}`,
    entityType: 'FNF_SETTLEMENT',
    targetId: fnfId,
    details: { employee_id: existing.employee_id, net_settlement: existing.net_settlement, utr_number },
    ipAddress: getClientIp(req),
  });

  return successResponse(res, updated, `F&F settlement marked as ${status}.`);
}

// ─── CLIENT COMPLIANCE HUB SUMMARY ────────────────────────────────────────────

async function getComplianceSummary(req, res) {
  const { clientId } = req.params;
  const client = await prisma.client.findUnique({ where: { id: clientId } });

  const runs = await prisma.payrollRun.findMany({
    where: { client_id: clientId },
    include: { entries: true },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    take: 12,
  });

  const contractorPayouts = await prisma.contractorPayout
    .findMany({ where: { client_id: clientId } })
    .catch(() => []);

  const monthlyFilings = runs.map((r) => {
    const entries = r.entries || [];
    return {
      run_id: r.id,
      month: r.month,
      year: r.year,
      status: r.status,
      employees_count: entries.length,
      pf_employee: entries.reduce((s, e) => s + Number(e.employee_pf || 0), 0),
      pf_employer: entries.reduce((s, e) => s + Number(e.employer_pf || 0), 0),
      esi_employee: entries.reduce((s, e) => s + Number(e.employee_esi || 0), 0),
      esi_employer: entries.reduce((s, e) => s + Number(e.employer_esi || 0), 0),
      pt_total: entries.reduce((s, e) => s + Number(e.professional_tax || 0), 0),
      lwf_total: entries.reduce((s, e) => s + Number(e.lwf_employee || 0) + Number(e.lwf_employer || 0), 0),
      tds_24q: entries.reduce((s, e) => s + Number(e.tds_deducted || 0), 0),
      net_disbursed: entries.filter((e) => e.payout_status === 'PAID').reduce((s, e) => s + Number(e.net_pay || 0), 0),
      net_total: entries.reduce((s, e) => s + Number(e.net_pay || 0), 0),
    };
  });

  const contractorTdsTotal = contractorPayouts.reduce((s, p) => s + Number(p.tds_amount || 0), 0);

  return successResponse(res, {
    client: {
      id: client?.id,
      name: client?.name,
      tan: client?.tan,
      pan: client?.pan,
      pf_code: client?.pf_code,
      esic_code: client?.esic_code,
      state: client?.state,
      pt_enabled: Boolean(client?.pt_enabled),
      lwf_enabled: Boolean(client?.lwf_enabled),
      tds_enabled: Boolean(client?.tds_enabled),
    },
    monthlyFilings,
    contractorTdsTotal,
  });
}

async function resolvePayrollRunForReturn(clientId, query) {
  const { runId, month, year } = query;
  if (runId) {
    return prisma.payrollRun.findFirst({
      where: { id: runId, client_id: clientId },
      include: {
        entries: { include: { employee: true } },
      },
    });
  }
  if (month && year) {
    return prisma.payrollRun.findFirst({
      where: { client_id: clientId, month: parseInt(month, 10), year: parseInt(year, 10) },
      include: {
        entries: { include: { employee: true } },
      },
    });
  }
  return null;
}

async function getForm24Q(req, res) {
  const { clientId } = req.params;
  const { fy = getCurrentFinancialYear(), quarter = 'Q1', format = 'json' } = req.query;

  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) return errorResponse(res, 'Client not found.', 404);

  const runs = await prisma.payrollRun.findMany({
    where: { client_id: clientId, status: 'FINALIZED' },
    include: {
      entries: { include: { employee: true } },
    },
  });

  const result = generateForm24QData({ client, runs, quarter, fy });

  if (String(format).toLowerCase() === 'csv') {
    const filename = `form24q_${fy}_${quarter}_${client.name.replace(/\s+/g, '_')}.csv`;
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(result.csv);
  }

  return successResponse(res, result);
}

async function downloadESICReturnCSV(req, res) {
  const { clientId } = req.params;
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) return errorResponse(res, 'Client not found.', 404);

  const run = await resolvePayrollRunForReturn(clientId, req.query);
  if (!run) return errorResponse(res, 'Payroll run not found. Provide runId or month and year.', 404);

  const csv = generateESICReturnCSV({ client, entries: run.entries || [], month: run.month, year: run.year });
  const filename = `esic_return_${run.month}_${run.year}_${client.name.replace(/\s+/g, '_')}.csv`;
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
}

async function downloadPTReturnCSV(req, res) {
  const { clientId } = req.params;
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) return errorResponse(res, 'Client not found.', 404);

  const run = await resolvePayrollRunForReturn(clientId, req.query);
  if (!run) return errorResponse(res, 'Payroll run not found. Provide runId or month and year.', 404);

  const csv = generatePTReturnCSV({ client, entries: run.entries || [], month: run.month, year: run.year });
  const filename = `pt_return_${run.month}_${run.year}_${client.name.replace(/\s+/g, '_')}.csv`;
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
}

async function getEmployeeForm16(req, res) {
  const { clientId, employeeId } = req.params;
  const fy = req.query.fy || getCurrentFinancialYear();

  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) return errorResponse(res, 'Client not found.', 404);

  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, client_id: clientId },
    include: {
      salary_histories: {
        include: {
          structure_version: { include: { components: { orderBy: { display_order: 'asc' } } } },
        },
        orderBy: { effective_from: 'desc' },
      },
    },
  });
  if (!employee) return errorResponse(res, 'Employee not found in this client organization.', 404);

  const [runs, declaration] = await Promise.all([
    prisma.payrollRun.findMany({
      where: { client_id: clientId, status: 'FINALIZED' },
      include: { entries: true },
    }),
    prisma.taxDeclaration
      ? prisma.taxDeclaration
          .findUnique({
            where: {
              client_id_employee_id_financial_year: {
                client_id: clientId,
                employee_id: employeeId,
                financial_year: fy,
              },
            },
          })
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  let annualBasic = 0;
  let annualHraReceived = 0;
  const currentHist = employee.salary_histories.find((h) => !h.effective_to) || employee.salary_histories[0];
  if (currentHist?.structure_version) {
    const breakdown = calculateSalaryComponents(
      Number(currentHist.annual_ctc),
      currentHist.structure_version.components || [],
      currentHist.structure_version.rounding_rule,
      currentHist.structure_version.remainder_comp
    );
    const basicComp = breakdown.includedComponents.find((c) => c.name.toLowerCase() === 'basic');
    const hraComp = breakdown.includedComponents.find((c) => c.name.toLowerCase().includes('hra'));
    annualBasic = basicComp ? Number(basicComp.annual || basicComp.monthly * 12) : 0;
    annualHraReceived = hraComp ? Number(hraComp.annual || hraComp.monthly * 12) : 0;
  }

  const form16 = generateForm16Data({
    client,
    employee,
    fy,
    runs,
    declaration,
    annualBasic,
    annualHraReceived,
  });

  return successResponse(res, form16);
}

module.exports = {
  getTaxDeclarations,
  upsertTaxDeclaration,
  reviewTaxDeclaration,
  getReimbursements,
  createReimbursement,
  updateReimbursementStatus,
  getLoans,
  createLoan,
  updateLoanStatus,
  getContractors,
  createContractor,
  getContractorPayouts,
  createContractorPayout,
  updateContractorPayoutStatus,
  exportContractorBankAdvice,
  getFnFSettlements,
  calculateFnFPreview,
  createOrUpdateFnF,
  updateFnFStatus,
  getComplianceSummary,
  getForm24Q,
  downloadESICReturnCSV,
  downloadPTReturnCSV,
  getEmployeeForm16,
};
