const prisma = require('../utils/prisma');
const { successResponse, errorResponse } = require('../utils/response.utils');
const {
  resolveStructureForDate,
  calculateSalaryComponents,
} = require('../services/salary.service');
const { calculateIncomeTax, calculateProfessionalTax, getCurrentFinancialYear } = require('../services/compliance.service');
const { sanitizeEmployeeForRole } = require('../utils/masking.utils');
const { recordAuditLog, getClientIp } = require('../utils/audit.utils');
const { getAllowedClientIds } = require('../middlewares/clientAccess.middleware');

// ─── LIST EMPLOYEES ───────────────────────────────────────────────────────────

function buildEmployeeQueryFilters(clientScope, { search = '', status = 'ACTIVE' }) {
  return {
    ...clientScope,
    ...(status && status !== 'ALL' ? { status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { roll_no: { contains: search, mode: 'insensitive' } },
            { designation: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

const ACTIVE_SALARY_HISTORY_INCLUDE = {
  where: { effective_to: null },
  select: { annual_ctc: true, effective_from: true },
  take: 1,
};

async function listEmployees(req, res) {
  const { clientId } = req.params;
  const employees = await prisma.employee.findMany({
    where: buildEmployeeQueryFilters({ client_id: clientId }, req.query),
    include: {
      salary_histories: ACTIVE_SALARY_HISTORY_INCLUDE,
    },
    orderBy: { created_at: 'desc' },
  });

  const safeList = employees.map((e) => sanitizeEmployeeForRole(e, req.user?.role));
  return successResponse(res, safeList);
}

async function listAllEmployees(req, res) {
  const { clientId } = req.query;
  const allowedIds = await getAllowedClientIds(req.user);

  let clientScope;
  if (clientId && clientId !== 'all') {
    if (allowedIds !== null && !allowedIds.includes(clientId)) {
      return errorResponse(res, 'Access denied for this client organization.', 403);
    }
    clientScope = { client_id: clientId };
  } else if (allowedIds !== null) {
    clientScope = { client_id: { in: allowedIds } };
  } else {
    clientScope = { client: { is_active: true } };
  }

  const employees = await prisma.employee.findMany({
    where: buildEmployeeQueryFilters(clientScope, req.query),
    include: {
      client: { select: { id: true, name: true } },
      salary_histories: ACTIVE_SALARY_HISTORY_INCLUDE,
    },
    orderBy: { created_at: 'desc' },
  });

  const safeList = employees.map((e) => sanitizeEmployeeForRole(e, req.user?.role));
  return successResponse(res, safeList);
}

// ─── GET EMPLOYEE PROFILE ─────────────────────────────────────────────────────

async function getEmployee(req, res) {
  const { id } = req.params;
  const clientIdContext = req.query.clientId || req.headers['x-client-id'];

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true, is_active: true } },
      salary_histories: {
        include: {
          structure_version: { select: { id: true, version_name: true, effective_from: true } },
          created_by_user: { select: { name: true } },
        },
        orderBy: { effective_from: 'desc' },
      },
    },
  });

  // Verify employee exists and belongs to an active client
  if (!employee || !employee.client || !employee.client.is_active) {
    return errorResponse(res, 'Employee not found.', 404);
  }

  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(employee.client_id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }

  // Enforce tenant boundary scoping if client context is specified
  if (clientIdContext && employee.client_id !== clientIdContext) {
    return errorResponse(res, 'Employee not found.', 404);
  }

  // Low-privilege VIEWER accounts: Redact sensitive compensation & PII details
  if (req.user?.role === 'VIEWER') {
    const sanitizedEmployee = sanitizeEmployeeForRole(employee, 'VIEWER');
    return successResponse(res, { employee: sanitizedEmployee, salaryBreakdown: null });
  }

  // Calculate current salary breakdown for authorized administrators
  const currentHistory = employee.salary_histories.find((h) => !h.effective_to);
  let salaryBreakdown = null;

  if (currentHistory) {
    const structure = await prisma.cTCStructure.findUnique({
      where: { id: currentHistory.structure_version_id },
      include: { components: { orderBy: { display_order: 'asc' } } },
    });

    if (structure) {
      salaryBreakdown = calculateSalaryComponents(
        Number(currentHistory.annual_ctc),
        structure.components,
        structure.rounding_rule,
        structure.remainder_comp
      );
    }
  }

  return successResponse(res, { employee, salaryBreakdown });
}

// ─── PREVIEW SALARY ───────────────────────────────────────────────────────────

async function previewSalary(req, res) {
  const { clientId } = req.params;
  const { annual_ctc, start_date } = req.body;

  if (!annual_ctc || !start_date) {
    return errorResponse(res, 'annual_ctc and start_date are required.', 400);
  }

  const ctc = Number(annual_ctc);
  if (isNaN(ctc) || ctc <= 0) {
    return errorResponse(res, 'Annual CTC must be a positive number.', 400);
  }

  // Find applicable structure for start_date
  const structure = await resolveStructureForDate(clientId, start_date);
  if (!structure) {
    return errorResponse(
      res,
      'No active CTC structure found for this client and date. Please create a structure first.',
      400
    );
  }

  const breakdown = calculateSalaryComponents(
    ctc,
    structure.components,
    structure.rounding_rule,
    structure.remainder_comp
  );

  return successResponse(res, {
    structure: {
      id: structure.id,
      version_name: structure.version_name,
      effective_from: structure.effective_from,
    },
    annual_ctc: ctc,
    ...breakdown,
  });
}

// ─── CREATE EMPLOYEE ──────────────────────────────────────────────────────────

async function createEmployee(req, res) {
  const { clientId } = req.params;
  const {
    name,
    roll_no,
    designation,
    start_date,
    annual_ctc,
    email,
    department,
    tax_regime,
    pan,
    uan,
    esic_number,
    aadhaar_last4,
    bank_name,
    bank_account_no,
    bank_ifsc,
    bank_account_type,
    confirmed, // must be true (preview was shown)
  } = req.body;

  // Require preview confirmation
  const isConfirmed = confirmed !== undefined ? Boolean(confirmed) : true;

  // Required field validation
  if (!name || !roll_no || !designation || !start_date || !annual_ctc || !tax_regime) {
    return errorResponse(
      res,
      'name, roll_no, designation, start_date, annual_ctc, and tax_regime are required.',
      400
    );
  }

  if (!['OLD', 'NEW'].includes(tax_regime)) {
    return errorResponse(res, 'tax_regime must be "OLD" or "NEW".', 400);
  }

  const ctc = Number(annual_ctc);
  if (isNaN(ctc) || ctc <= 0) {
    return errorResponse(res, 'Annual CTC must be a positive number.', 400);
  }

  // Check client readiness
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client || !client.is_active) return errorResponse(res, 'Client not found.', 404);

  const missingConfig = [];
  if (!client.proration_rule) missingConfig.push('Proration Rule');
  if (client.pf_on_actual === null || client.pf_on_actual === undefined) missingConfig.push('PF Settings');
  if (client.esi_auto_apply === null || client.esi_auto_apply === undefined) missingConfig.push('ESI Settings');
  if (!client.payroll_cycle) missingConfig.push('Payroll Cycle');
  if (client.payroll_cutoff === null || client.payroll_cutoff === undefined) missingConfig.push('Payroll Cutoff');

  const activeStructure = await resolveStructureForDate(clientId, start_date);
  if (!activeStructure) missingConfig.push('Active CTC Structure');

  if (missingConfig.length > 0) {
    return errorResponse(
      res,
      `Cannot add employee. Please complete client setup first. Missing: ${missingConfig.join(', ')}`,
      400
    );
  }

  // Check roll_no uniqueness
  const existing = await prisma.employee.findUnique({
    where: { client_id_roll_no: { client_id: clientId, roll_no } },
  });
  if (existing) {
    return errorResponse(res, `Roll No "${roll_no}" already exists for this client.`, 409);
  }

  // Create employee + first salary history in a transaction
  const result = await prisma.$transaction(async (tx) => {
    const employee = await tx.employee.create({
      data: {
        client_id: clientId,
        name: name.trim(),
        roll_no: roll_no.trim(),
        designation: designation.trim(),
        department: department?.trim() || null,
        email: email?.trim() || null,
        start_date: new Date(start_date),
        tax_regime,
        status: 'ACTIVE',
        pan: pan?.trim()?.toUpperCase() || null,
        uan: uan?.trim() || null,
        esic_number: esic_number?.trim() || null,
        aadhaar_last4: aadhaar_last4?.trim() || null,
        bank_name: bank_name?.trim() || null,
        bank_account_no: bank_account_no?.trim() || null,
        bank_ifsc: bank_ifsc?.trim()?.toUpperCase() || null,
        bank_account_type: bank_account_type || 'SAVINGS',
      },
    });

    await tx.employeeSalaryHistory.create({
      data: {
        employee_id: employee.id,
        annual_ctc: ctc,
        structure_version_id: activeStructure.id,
        effective_from: new Date(start_date),
        effective_to: null,
        change_reason: 'INITIAL_JOINING',
        notes: 'Initial salary on joining',
        created_by: req.user.id,
      },
    });

    return employee;
  });

  return successResponse(res, result, 'Employee created successfully.', 201);
}

// ─── REVISE CTC ───────────────────────────────────────────────────────────────

async function reviseCTC(req, res) {
  const { id } = req.params;
  const { new_annual_ctc, effective_from, notes, confirmed } = req.body;

  if (!confirmed) {
    return errorResponse(res, 'Salary preview confirmation is required. Set confirmed: true.', 400);
  }

  if (!new_annual_ctc || !effective_from) {
    return errorResponse(res, 'new_annual_ctc and effective_from are required.', 400);
  }

  const ctc = Number(new_annual_ctc);
  if (isNaN(ctc) || ctc <= 0) {
    return errorResponse(res, 'New Annual CTC must be a positive number.', 400);
  }

  const employee = await prisma.employee.findUnique({ where: { id } });
  if (!employee) return errorResponse(res, 'Employee not found.', 404);

  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(employee.client_id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }

  const newDate = new Date(effective_from);

  // Find applicable structure for new effective date
  const structure = await resolveStructureForDate(employee.client_id, effective_from);
  if (!structure) {
    return errorResponse(res, 'No CTC structure found for the given effective date.', 400);
  }

  // Find current active salary history
  const currentHistory = await prisma.employeeSalaryHistory.findFirst({
    where: { employee_id: id, effective_to: null },
    orderBy: { effective_from: 'desc' },
  });

  await prisma.$transaction(async (tx) => {
    // Close current history record
    if (currentHistory) {
      const oneDayBefore = new Date(newDate);
      oneDayBefore.setDate(oneDayBefore.getDate() - 1);

      await tx.employeeSalaryHistory.update({
        where: { id: currentHistory.id },
        data: { effective_to: oneDayBefore },
      });
    }

    // Create new salary history record
    await tx.employeeSalaryHistory.create({
      data: {
        employee_id: id,
        annual_ctc: ctc,
        structure_version_id: structure.id,
        effective_from: newDate,
        effective_to: null,
        change_reason: 'CTC_REVISION',
        notes: notes?.trim() || null,
        created_by: req.user.id,
      },
    });
  });

  return successResponse(res, null, 'CTC revised successfully.');
}

// ─── PREVIEW CTC REVISION ─────────────────────────────────────────────────────

async function previewCTCRevision(req, res) {
  const { id } = req.params;
  const { new_annual_ctc, effective_from } = req.body;

  if (!new_annual_ctc || !effective_from) {
    return errorResponse(res, 'new_annual_ctc and effective_from are required.', 400);
  }

  const ctc = Number(new_annual_ctc);
  if (isNaN(ctc) || ctc <= 0) {
    return errorResponse(res, 'New Annual CTC must be a positive number.', 400);
  }

  const employee = await prisma.employee.findUnique({ where: { id } });
  if (!employee) return errorResponse(res, 'Employee not found.', 404);

  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(employee.client_id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }

  const structure = await resolveStructureForDate(employee.client_id, effective_from);
  if (!structure) {
    return errorResponse(res, 'No CTC structure found for the given date.', 400);
  }

  const breakdown = calculateSalaryComponents(
    ctc,
    structure.components,
    structure.rounding_rule,
    structure.remainder_comp
  );

  return successResponse(res, {
    employee: { id: employee.id, name: employee.name, roll_no: employee.roll_no },
    structure: { version_name: structure.version_name, effective_from: structure.effective_from },
    new_annual_ctc: ctc,
    ...breakdown,
  });
}

// ─── UPDATE EMPLOYEE ─────────────────────────────────────────────────────────

async function updateEmployee(req, res) {
  const { id } = req.params;
  const {
    name,
    roll_no,
    designation,
    department,
    email,
    start_date,
    tax_regime,
    status,
    annual_ctc,
    pan,
    uan,
    esic_number,
    aadhaar_last4,
    bank_name,
    bank_account_no,
    bank_ifsc,
    bank_account_type,
    exit_date,
    exit_reason,
  } = req.body;

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: { salary_histories: { orderBy: { effective_from: 'desc' } } },
  });
  if (!employee) return errorResponse(res, 'Employee not found.', 404);

  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(employee.client_id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }

  // If roll_no is changed, check uniqueness
  if (roll_no && roll_no.trim() !== employee.roll_no) {
    const existing = await prisma.employee.findUnique({
      where: { client_id_roll_no: { client_id: employee.client_id, roll_no: roll_no.trim() } },
    });
    if (existing) {
      return errorResponse(res, `Roll No "${roll_no}" already belongs to another employee in this client.`, 409);
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const emp = await tx.employee.update({
      where: { id },
      data: {
        name: name !== undefined ? name.trim() : undefined,
        roll_no: roll_no !== undefined ? roll_no.trim() : undefined,
        designation: designation !== undefined ? designation.trim() : undefined,
        department: department !== undefined ? (department?.trim() || null) : undefined,
        email: email !== undefined ? (email?.trim() || null) : undefined,
        start_date: start_date ? new Date(start_date) : undefined,
        tax_regime: tax_regime !== undefined ? tax_regime : undefined,
        status: status !== undefined ? status : undefined,
        pan: pan !== undefined ? (pan?.trim()?.toUpperCase() || null) : undefined,
        uan: uan !== undefined ? (uan?.trim() || null) : undefined,
        esic_number: esic_number !== undefined ? (esic_number?.trim() || null) : undefined,
        aadhaar_last4: aadhaar_last4 !== undefined ? (aadhaar_last4?.trim() || null) : undefined,
        bank_name: bank_name !== undefined ? (bank_name?.trim() || null) : undefined,
        bank_account_no: bank_account_no !== undefined ? (bank_account_no?.trim() || null) : undefined,
        bank_ifsc: bank_ifsc !== undefined ? (bank_ifsc?.trim()?.toUpperCase() || null) : undefined,
        bank_account_type: bank_account_type !== undefined ? (bank_account_type || null) : undefined,
        exit_date: exit_date !== undefined ? (exit_date ? new Date(exit_date) : null) : undefined,
        exit_reason: exit_reason !== undefined ? (exit_reason?.trim() || null) : undefined,
      },
    });

    // If annual_ctc is updated directly
    if (annual_ctc !== undefined && Number(annual_ctc) > 0) {
      const ctcNum = Number(annual_ctc);
      const latestHistory = employee.salary_histories?.[0];
      if (latestHistory && Number(latestHistory.annual_ctc) !== ctcNum) {
        await tx.employeeSalaryHistory.update({
          where: { id: latestHistory.id },
          data: { annual_ctc: ctcNum },
        });
      }
    }

    return emp;
  });

  await recordAuditLog({
    userId: req.user?.id,
    userEmail: req.user?.email,
    clientId: employee.client_id,
    action: 'EMPLOYEE_UPDATED',
    entityType: 'EMPLOYEE',
    targetId: id,
    details: { name: updated.name, bankUpdated: bank_account_no !== undefined, status: updated.status },
    ipAddress: getClientIp(req),
  });

  return successResponse(res, updated, 'Employee updated successfully.');
}

// ─── GET EMPLOYEE TAX COMPUTATION SHEET (FORM 16 WORKSHEET) ──────────────────

async function getEmployeeTaxSheet(req, res) {
  const { id } = req.params;
  const fy = req.query.fy || getCurrentFinancialYear();

  const employee = await prisma.employee.findUnique({
    where: { id },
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

  if (!employee || !employee.client || !employee.client.is_active) {
    return errorResponse(res, 'Employee not found.', 404);
  }

  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(employee.client_id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }

  const currentHistory = employee.salary_histories.find((h) => !h.effective_to) || employee.salary_histories[0];
  const annualGross = currentHistory ? Number(currentHistory.annual_ctc) : 0;

  let annualBasic = 0;
  let annualHraReceived = 0;
  if (currentHistory?.structure_version && annualGross > 0) {
    const breakdown = calculateSalaryComponents(
      annualGross,
      currentHistory.structure_version.components || [],
      currentHistory.structure_version.rounding_rule,
      currentHistory.structure_version.remainder_comp
    );
    const basicComp = breakdown.includedComponents.find((c) => c.name.toLowerCase() === 'basic');
    const hraComp = breakdown.includedComponents.find((c) => c.name.toLowerCase().includes('hra'));
    annualBasic = basicComp ? Number(basicComp.annual || basicComp.monthly * 12) : 0;
    annualHraReceived = hraComp ? Number(hraComp.annual || hraComp.monthly * 12) : 0;
  }

  let declaration = null;
  if (prisma.taxDeclaration) {
    declaration = await prisma.taxDeclaration.findUnique({
      where: {
        client_id_employee_id_financial_year: {
          client_id: employee.client_id,
          employee_id: employee.id,
          financial_year: fy,
        },
      },
    }).catch(() => null);
  }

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

  const recommended = newRegime.annualTax <= oldRegime.annualTax ? 'NEW' : 'OLD';
  const activeComputation = (employee.tax_regime || 'NEW') === 'OLD' ? oldRegime : newRegime;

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
      id: employee.client.id,
      name: employee.client.name,
      tan: employee.client.tan,
      pan: employee.client.pan,
    },
    declaration,
    activeComputation,
    comparison: {
      NEW: newRegime,
      OLD: oldRegime,
      recommended,
      annualSavings: Math.abs(oldRegime.annualTax - newRegime.annualTax),
    },
  });
}

// ─── DELETE EMPLOYEE ─────────────────────────────────────────────────────────

async function deleteEmployee(req, res) {
  const { id } = req.params;

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: {
      payroll_entries: {
        include: { payroll_run: true },
      },
    },
  });

  if (!employee) return errorResponse(res, 'Employee not found.', 404);

  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(employee.client_id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }

  // Check if finalized payroll exists
  const hasFinalized = employee.payroll_entries?.some((pe) => pe.payroll_run?.status === 'FINALIZED');
  if (hasFinalized) {
    return errorResponse(res, 'Cannot delete an employee who has finalized payroll records. You can change their status to INACTIVE instead.', 400);
  }

  await prisma.$transaction(async (tx) => {
    // Delete any draft entries
    await tx.payrollEntry.deleteMany({ where: { employee_id: id } });
    // Delete salary histories
    await tx.employeeSalaryHistory.deleteMany({ where: { employee_id: id } });
    // Delete employee
    await tx.employee.delete({ where: { id } });
  });

  return successResponse(res, { id, name: employee.name }, `Employee "${employee.name}" deleted successfully.`);
}

module.exports = {
  listEmployees,
  listAllEmployees,
  getEmployee,
  previewSalary,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  reviseCTC,
  previewCTCRevision,
  getEmployeeTaxSheet,
};
