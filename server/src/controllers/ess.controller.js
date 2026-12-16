const prisma = require('../utils/prisma');
const { successResponse, errorResponse } = require('../utils/response.utils');
const { calculateSalaryComponents } = require('../services/salary.service');
const {
  calculateIncomeTax,
  calculateProfessionalTax,
  getCurrentFinancialYear,
  generateForm16Data,
} = require('../services/compliance.service');

/**
 * Ensures the authenticated user is linked to an active Employee record.
 */
async function resolveScopedEmployee(req) {
  const empId = req.user?.employee_id;
  if (!empId) return null;
  const employee = await prisma.employee.findUnique({
    where: { id: empId },
    include: {
      client: true,
      salary_histories: {
        include: {
          structure_version: { include: { components: { orderBy: { display_order: 'asc' } } } },
        },
        orderBy: { effective_from: 'desc' },
      },
    },
  });
  if (!employee || !employee.client || !employee.client.is_active) return null;
  return employee;
}

async function getMyProfile(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) {
    return errorResponse(res, 'No employee profile linked to your account.', 404);
  }

  const currentHist = employee.salary_histories.find((h) => !h.effective_to) || employee.salary_histories[0];
  let salaryBreakdown = null;
  if (currentHist && currentHist.structure_version) {
    salaryBreakdown = calculateSalaryComponents(
      Number(currentHist.annual_ctc),
      currentHist.structure_version.components,
      currentHist.structure_version.rounding_rule,
      currentHist.structure_version.remainder_comp
    );
  }

  if (employee.client) {
    employee.client = {
      ...employee.client,
      logo_url: employee.client.logo_url || null,
      brand_color: employee.client.brand_color || '#0F5132',
    };
  }

  return successResponse(res, { employee, salaryBreakdown });
}

async function getMyPayslips(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const entries = await prisma.payrollEntry.findMany({
    where: {
      employee_id: employee.id,
      payroll_run: { status: 'FINALIZED' },
    },
    include: {
      payroll_run: { select: { id: true, month: true, year: true, finalized_at: true, status: true } },
    },
    orderBy: [{ created_at: 'desc' }],
  });

  const formatted = entries.map((e) => ({
    ...e,
    employee: {
      id: employee.id,
      name: employee.name,
      roll_no: employee.roll_no,
      designation: employee.designation,
      department: employee.department,
      tax_regime: employee.tax_regime,
      start_date: employee.start_date,
      pan: employee.pan || null,
      uan: employee.uan || null,
      bank_account_no: employee.bank_account_no || null,
      bank_name: employee.bank_name || null,
    },
    client: {
      id: employee.client.id,
      name: employee.client.name,
      registration_no: employee.client.registration_no,
      pan: employee.client.pan,
      address: employee.client.address,
      state: employee.client.state,
      logo_url: employee.client.logo_url || null,
      brand_color: employee.client.brand_color || '#0F5132',
      signatory_name: employee.client.signatory_name || null,
      signatory_title: employee.client.signatory_title || null,
      signature_url: employee.client.signature_url || null,
    },
    components: JSON.parse(e.components_json),
  }));

  return successResponse(res, formatted);
}

async function getMyTaxSheet(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const fy = req.query.fy || getCurrentFinancialYear();
  const currentHist = employee.salary_histories.find((h) => !h.effective_to) || employee.salary_histories[0];
  const annualGross = currentHist ? Number(currentHist.annual_ctc) : 0;

  let annualBasic = 0;
  let annualHraReceived = 0;
  if (currentHist?.structure_version && annualGross > 0) {
    const breakdown = calculateSalaryComponents(
      annualGross,
      currentHist.structure_version.components || [],
      currentHist.structure_version.rounding_rule,
      currentHist.structure_version.remainder_comp
    );
    const basicComp = breakdown.includedComponents.find((c) => c.name.toLowerCase() === 'basic');
    const hraComp = breakdown.includedComponents.find((c) => c.name.toLowerCase().includes('hra'));
    annualBasic = basicComp ? Number(basicComp.annual || basicComp.monthly * 12) : 0;
    annualHraReceived = hraComp ? Number(hraComp.annual || hraComp.monthly * 12) : 0;
  }

  const declaration = await prisma.taxDeclaration
    .findUnique({
      where: {
        client_id_employee_id_financial_year: {
          client_id: employee.client_id,
          employee_id: employee.id,
          financial_year: fy,
        },
      },
    })
    .catch(() => null);

  const monthlyPt = calculateProfessionalTax(
    annualGross / 12,
    employee.client.state,
    new Date().getMonth() + 1,
    Boolean(employee.client.pt_enabled)
  );

  const newRegime = calculateIncomeTax({
    annualGross,
    regime: 'NEW',
    annualPt: monthlyPt * 12,
    declaration: { ...declaration, regime: 'NEW' },
    annualBasic,
    annualHraReceived,
  });
  const oldRegime = calculateIncomeTax({
    annualGross,
    regime: 'OLD',
    annualPt: monthlyPt * 12,
    declaration: { ...declaration, regime: 'OLD' },
    annualBasic,
    annualHraReceived,
  });

  return successResponse(res, {
    financial_year: fy,
    employee: {
      id: employee.id,
      name: employee.name,
      roll_no: employee.roll_no,
      pan: employee.pan,
      designation: employee.designation,
      tax_regime: employee.tax_regime,
    },
    client: {
      name: employee.client.name,
      tan: employee.client.tan,
      pan: employee.client.pan,
    },
    declaration,
    comparison: {
      NEW: newRegime,
      OLD: oldRegime,
      recommended: newRegime.annualTax <= oldRegime.annualTax ? 'NEW' : 'OLD',
    },
  });
}

async function submitMyTaxDeclaration(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const {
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
  } = req.body;

  const decl = await prisma.taxDeclaration.upsert({
    where: {
      client_id_employee_id_financial_year: {
        client_id: employee.client_id,
        employee_id: employee.id,
        financial_year,
      },
    },
    create: {
      client_id: employee.client_id,
      employee_id: employee.id,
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
      status: 'PENDING',
    },
  });

  return successResponse(res, decl, 'Tax declaration submitted for HR verification.', 201);
}

async function getMyLeaves(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const year = new Date().getFullYear();
  const [balance, requests] = await Promise.all([
    prisma.leaveBalance.findFirst({ where: { client_id: employee.client_id, employee_id: employee.id, year } }),
    prisma.leaveRequest.findMany({ where: { client_id: employee.client_id, employee_id: employee.id }, orderBy: { created_at: 'desc' } }),
  ]);

  return successResponse(res, { balance, requests });
}

async function submitMyLeave(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const { leave_type = 'CASUAL', start_date, end_date, total_days, reason } = req.body;
  if (!start_date || !end_date || !total_days) {
    return errorResponse(res, 'start_date, end_date, and total_days are required.', 400);
  }

  const leave = await prisma.leaveRequest.create({
    data: {
      client_id: employee.client_id,
      employee_id: employee.id,
      leave_type,
      start_date: new Date(start_date),
      end_date: new Date(end_date),
      total_days: Number(total_days),
      reason: reason?.trim() || 'Leave Request',
      status: 'PENDING',
    },
  });

  return successResponse(res, leave, 'Leave request submitted.', 201);
}

async function getMyReimbursements(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const claims = await prisma.reimbursement.findMany({
    where: { client_id: employee.client_id, employee_id: employee.id },
    orderBy: { created_at: 'desc' },
  });

  return successResponse(res, claims);
}

async function submitMyReimbursement(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const { category = 'TRAVEL', title, amount, expense_date, notes } = req.body;
  if (!title || !amount || !expense_date) {
    return errorResponse(res, 'title, amount, and expense_date are required.', 400);
  }

  const claim = await prisma.reimbursement.create({
    data: {
      client_id: employee.client_id,
      employee_id: employee.id,
      category,
      title: title.trim(),
      amount: Number(amount),
      expense_date: new Date(expense_date),
      notes: notes?.trim() || null,
      status: 'PENDING',
    },
  });

  return successResponse(res, claim, 'Reimbursement claim submitted.', 201);
}

async function getMyPoliciesAndAssets(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const [policies, assets, letters] = await Promise.all([
    prisma.companyPolicy.findMany({ where: { client_id: employee.client_id }, orderBy: { created_at: 'desc' } }),
    prisma.assetAssignment.findMany({ where: { client_id: employee.client_id, employee_id: employee.id }, orderBy: { assigned_date: 'desc' } }),
    prisma.issuedLetter.findMany({ where: { client_id: employee.client_id, employee_id: employee.id }, orderBy: { issue_date: 'desc' } }),
  ]);

  return successResponse(res, { policies, assets, letters });
}

async function getMyForm16(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const fy = req.query.fy || getCurrentFinancialYear();

  const [runs, declaration] = await Promise.all([
    prisma.payrollRun.findMany({
      where: { client_id: employee.client_id, status: 'FINALIZED' },
      include: { entries: true },
    }),
    prisma.taxDeclaration
      ? prisma.taxDeclaration
          .findUnique({
            where: {
              client_id_employee_id_financial_year: {
                client_id: employee.client_id,
                employee_id: employee.id,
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
    client: employee.client,
    employee,
    fy,
    runs,
    declaration,
    annualBasic,
    annualHraReceived,
  });

  return successResponse(res, form16);
}

async function getMyHolidays(req, res) {
  const employee = await resolveScopedEmployee(req);
  if (!employee) return errorResponse(res, 'No employee profile linked.', 404);

  const year = req.query.year ? parseInt(req.query.year, 10) : undefined;
  const where = { client_id: employee.client_id };
  if (year && !Number.isNaN(year)) {
    where.year = year;
  }

  const holidays = await prisma.holiday.findMany({
    where,
    orderBy: { date: 'asc' },
  });

  return successResponse(res, holidays);
}

module.exports = {
  getMyProfile,
  getMyPayslips,
  getMyTaxSheet,
  submitMyTaxDeclaration,
  getMyLeaves,
  submitMyLeave,
  getMyReimbursements,
  submitMyReimbursement,
  getMyPoliciesAndAssets,
  getMyForm16,
  getMyHolidays,
};
