const bcrypt = require('bcryptjs');
const prisma = require('../utils/prisma');
const { successResponse, errorResponse } = require('../utils/response.utils');
const { recordAuditLog, getClientIp } = require('../utils/audit.utils');
const { sanitizeFeatureFlags } = require('../config/features');
const { getAllowedClientIds } = require('../middlewares/clientAccess.middleware');

// ─── CLIENT READINESS CHECK ──────────────────────────────────────────────────

function checkReadiness(client) {
  const items = [
    {
      key: 'ctc_structure',
      label: 'CTC Structure Created & Active',
      // Checked separately via structure query
      passed: null,
    },
    {
      key: 'proration_rule',
      label: 'Proration Rule Configured',
      passed: Boolean(client.proration_rule),
    },
    {
      key: 'pf_settings',
      label: 'PF Settings Configured',
      passed: client.pf_on_actual !== null && client.pf_on_actual !== undefined,
    },
    {
      key: 'esi_settings',
      label: 'ESI Settings Configured',
      passed: client.esi_auto_apply !== null && client.esi_auto_apply !== undefined,
    },
    {
      key: 'payroll_cycle',
      label: 'Payroll Cycle Defined',
      passed: Boolean(client.payroll_cycle),
    },
    {
      key: 'payroll_cutoff',
      label: 'Payroll Cut-off Date Set',
      passed: client.payroll_cutoff !== null && client.payroll_cutoff !== undefined,
    },
  ];
  return items;
}

function buildReadiness(client, hasActiveStructure) {
  const items = checkReadiness(client);
  const structureItem = items.find((i) => i.key === 'ctc_structure');
  structureItem.passed = Boolean(hasActiveStructure);

  const is_ready = items.every((i) => i.passed);
  const missing = items.filter((i) => !i.passed).map((i) => i.label);

  return {
    is_ready,
    items,
    missing,
  };
}

// ─── LIST CLIENTS ────────────────────────────────────────────────────────────

async function listClients(req, res) {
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
      signatory_name: true,
      signatory_title: true,
      feature_flags: true,
      proration_rule: true,
      pf_on_actual: true,
      esi_auto_apply: true,
      payroll_cycle: true,
      payroll_cutoff: true,
      created_at: true,
      _count: { select: { employees: true } },
      structures: {
        where: { status: 'ACTIVE' },
        select: { id: true },
        take: 1,
      },
    },
  });

  const enriched = clients.map((c) => ({
    ...c,
    readiness: buildReadiness(c, Boolean(c.structures?.length)),
  }));

  return successResponse(res, enriched);
}

// ─── GET CLIENT ──────────────────────────────────────────────────────────────

async function getClient(req, res) {
  const { id } = req.params;
  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }
  const client = await prisma.client.findUnique({ where: { id } });
  if (!client || !client.is_active) {
    return errorResponse(res, 'Client not found.', 404);
  }
  return successResponse(res, client);
}

// ─── CREATE CLIENT ───────────────────────────────────────────────────────────

async function createClient(req, res) {
  const {
    name,
    registration_no,
    pan,
    tan,
    pf_code,
    esic_code,
    address,
    state,
    bank_name,
    bank_account_no,
    bank_ifsc,
    proration_rule,
    pf_on_actual,
    esi_auto_apply,
    pt_enabled,
    lwf_enabled,
    tds_enabled,
    payroll_cycle,
    payroll_cutoff,
    logo_url,
    brand_color,
    signatory_name,
    signatory_title,
    signature_url,
    feature_flags,
  } = req.body;

  if (!name || name.trim() === '') {
    return errorResponse(res, 'Client name is required.', 400);
  }

  const validProration = ['CALENDAR', 'FIXED_26', 'FIXED_30', 'WORKING_DAYS'];
  if (proration_rule && !validProration.includes(proration_rule)) {
    return errorResponse(res, `Invalid proration_rule. Must be one of: ${validProration.join(', ')}`, 400);
  }

  if (payroll_cutoff !== undefined && payroll_cutoff !== null && (payroll_cutoff < 1 || payroll_cutoff > 31)) {
    return errorResponse(res, 'Payroll cutoff must be between 1 and 31.', 400);
  }

  const client = await prisma.client.create({
    data: {
      name: name.trim(),
      registration_no: registration_no?.trim() || null,
      pan: pan?.trim()?.toUpperCase() || null,
      tan: tan?.trim()?.toUpperCase() || null,
      pf_code: pf_code?.trim() || null,
      esic_code: esic_code?.trim() || null,
      address: address?.trim() || null,
      state: state?.trim() || null,
      bank_name: bank_name?.trim() || null,
      bank_account_no: bank_account_no?.trim() || null,
      bank_ifsc: bank_ifsc?.trim()?.toUpperCase() || null,
      proration_rule: proration_rule || null,
      pf_on_actual: pf_on_actual !== undefined && pf_on_actual !== null ? Boolean(pf_on_actual) : null,
      esi_auto_apply: esi_auto_apply !== undefined && esi_auto_apply !== null ? Boolean(esi_auto_apply) : null,
      pt_enabled: pt_enabled !== undefined ? Boolean(pt_enabled) : false,
      lwf_enabled: lwf_enabled !== undefined ? Boolean(lwf_enabled) : false,
      tds_enabled: tds_enabled !== undefined ? Boolean(tds_enabled) : false,
      payroll_cycle: payroll_cycle || null,
      payroll_cutoff: payroll_cutoff !== undefined && payroll_cutoff !== null ? parseInt(payroll_cutoff, 10) : null,
      logo_url: logo_url?.trim() || null,
      brand_color: brand_color?.trim() || '#0F5132',
      signatory_name: signatory_name?.trim() || null,
      signatory_title: signatory_title?.trim() || null,
      signature_url: signature_url?.trim() || null,
      ...(feature_flags !== undefined && {
        feature_flags: feature_flags === null ? null : sanitizeFeatureFlags(feature_flags),
      }),
    },
  });

  await recordAuditLog({
    userId: req.user?.id,
    userEmail: req.user?.email,
    clientId: client.id,
    action: 'CLIENT_CREATED',
    entityType: 'CLIENT',
    targetId: client.id,
    details: { name: client.name },
    ipAddress: getClientIp(req),
  });

  return successResponse(res, client, 'Client created successfully.', 201);
}

// ─── UPDATE CLIENT ────────────────────────────────────────────────────────────

async function updateClient(req, res) {
  const { id } = req.params;
  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }
  const {
    name,
    registration_no,
    pan,
    tan,
    pf_code,
    esic_code,
    address,
    state,
    bank_name,
    bank_account_no,
    bank_ifsc,
    proration_rule,
    pf_on_actual,
    esi_auto_apply,
    pt_enabled,
    lwf_enabled,
    tds_enabled,
    payroll_cycle,
    payroll_cutoff,
    logo_url,
    brand_color,
    signatory_name,
    signatory_title,
    signature_url,
    feature_flags,
  } = req.body;

  const client = await prisma.client.findUnique({ where: { id } });
  if (!client || !client.is_active) {
    return errorResponse(res, 'Client not found.', 404);
  }

  // Validate proration_rule if provided
  const validProration = ['CALENDAR', 'FIXED_26', 'FIXED_30', 'WORKING_DAYS'];
  if (proration_rule && !validProration.includes(proration_rule)) {
    return errorResponse(res, `Invalid proration_rule. Must be one of: ${validProration.join(', ')}`, 400);
  }

  // Validate payroll_cutoff
  if (payroll_cutoff !== undefined && payroll_cutoff !== null && (payroll_cutoff < 1 || payroll_cutoff > 31)) {
    return errorResponse(res, 'Payroll cutoff must be between 1 and 31.', 400);
  }

  const updated = await prisma.client.update({
    where: { id },
    data: {
      ...(name && { name: name.trim() }),
      ...(registration_no !== undefined && { registration_no: registration_no?.trim() || null }),
      ...(pan !== undefined && { pan: pan?.trim()?.toUpperCase() || null }),
      ...(tan !== undefined && { tan: tan?.trim()?.toUpperCase() || null }),
      ...(pf_code !== undefined && { pf_code: pf_code?.trim() || null }),
      ...(esic_code !== undefined && { esic_code: esic_code?.trim() || null }),
      ...(address !== undefined && { address: address?.trim() || null }),
      ...(state !== undefined && { state: state?.trim() || null }),
      ...(bank_name !== undefined && { bank_name: bank_name?.trim() || null }),
      ...(bank_account_no !== undefined && { bank_account_no: bank_account_no?.trim() || null }),
      ...(bank_ifsc !== undefined && { bank_ifsc: bank_ifsc?.trim()?.toUpperCase() || null }),
      ...(proration_rule !== undefined && { proration_rule }),
      ...(pf_on_actual !== undefined && { pf_on_actual: Boolean(pf_on_actual) }),
      ...(esi_auto_apply !== undefined && { esi_auto_apply: Boolean(esi_auto_apply) }),
      ...(pt_enabled !== undefined && { pt_enabled: Boolean(pt_enabled) }),
      ...(lwf_enabled !== undefined && { lwf_enabled: Boolean(lwf_enabled) }),
      ...(tds_enabled !== undefined && { tds_enabled: Boolean(tds_enabled) }),
      ...(payroll_cycle !== undefined && { payroll_cycle }),
      ...(payroll_cutoff !== undefined && payroll_cutoff !== null && { payroll_cutoff: parseInt(payroll_cutoff) }),
      ...(logo_url !== undefined && { logo_url: logo_url?.trim() || null }),
      ...(brand_color !== undefined && { brand_color: brand_color?.trim() || '#0F5132' }),
      ...(signatory_name !== undefined && { signatory_name: signatory_name?.trim() || null }),
      ...(signatory_title !== undefined && { signatory_title: signatory_title?.trim() || null }),
      ...(signature_url !== undefined && { signature_url: signature_url?.trim() || null }),
      ...(feature_flags !== undefined && {
        feature_flags:
          feature_flags === null
            ? null
            : { ...sanitizeFeatureFlags(client.feature_flags), ...sanitizeFeatureFlags(feature_flags) },
      }),
    },
  });

  await recordAuditLog({
    userId: req.user?.id,
    userEmail: req.user?.email,
    clientId: id,
    action: 'CLIENT_UPDATED',
    entityType: 'CLIENT',
    targetId: id,
    details: { pt_enabled: updated.pt_enabled, lwf_enabled: updated.lwf_enabled, tds_enabled: updated.tds_enabled },
    ipAddress: getClientIp(req),
  });

  return successResponse(res, updated, 'Client updated successfully.');
}

// ─── CLIENT READINESS ────────────────────────────────────────────────────────

async function getClientReadiness(req, res) {
  const { id } = req.params;
  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }
  const client = await prisma.client.findUnique({ where: { id } });
  if (!client || !client.is_active) {
    return errorResponse(res, 'Client not found.', 404);
  }

  // Check for active structure
  const activeStructure = await prisma.cTCStructure.findFirst({
    where: {
      client_id: id,
      status: 'ACTIVE',
    },
  });

  return successResponse(res, buildReadiness(client, Boolean(activeStructure)));
}

// ─── DELETE CLIENT (PASSWORD AUTHENTICATED) ──────────────────────────────────

async function deleteClient(req, res) {
  const { id } = req.params;
  const { password } = req.body;

  const allowedIds = await getAllowedClientIds(req.user);
  if (allowedIds !== null && !allowedIds.includes(id)) {
    return errorResponse(res, 'Access denied for this client organization.', 403);
  }

  if (!password) {
    return errorResponse(res, 'Authentication password is required to delete a client.', 400);
  }

  // Verify client exists
  const client = await prisma.client.findUnique({ where: { id } });
  if (!client) {
    return errorResponse(res, 'Client not found.', 404);
  }

  // Fetch current user with password
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) {
    return errorResponse(res, 'User not found.', 401);
  }

  // Role check
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return errorResponse(res, 'Only administrators can delete a client company.', 403);
  }

  // Password verification
  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    return errorResponse(res, 'Incorrect password. Deletion cancelled.', 401);
  }

  // Cascade delete all client related records in a transaction
  await prisma.$transaction(async (tx) => {
    // 1. Delete all payroll entries for this client's runs
    const runs = await tx.payrollRun.findMany({
      where: { client_id: id },
      select: { id: true },
    });
    const runIds = runs.map((r) => r.id);
    if (runIds.length > 0) {
      await tx.payrollEntry.deleteMany({ where: { payroll_run_id: { in: runIds } } });
      await tx.payrollRun.deleteMany({ where: { id: { in: runIds } } });
    }

    // 2. Delete all employees and salary histories
    const emps = await tx.employee.findMany({
      where: { client_id: id },
      select: { id: true },
    });
    const empIds = emps.map((e) => e.id);
    if (empIds.length > 0) {
      await tx.employee.updateMany({ where: { id: { in: empIds } }, data: { manager_id: null } });
      await tx.employeeSalaryHistory.deleteMany({ where: { employee_id: { in: empIds } } });
      await tx.employee.deleteMany({ where: { id: { in: empIds } } });
    }

    // 3. Delete all CTC structures & components
    const structs = await tx.cTCStructure.findMany({
      where: { client_id: id },
      select: { id: true },
    });
    const structIds = structs.map((s) => s.id);
    if (structIds.length > 0) {
      await tx.cTCComponent.deleteMany({ where: { structure_id: { in: structIds } } });
      await tx.cTCStructure.deleteMany({ where: { id: { in: structIds } } });
    }

    // 4. Delete the client
    await tx.client.delete({ where: { id } });
  });

  return successResponse(res, { id, name: client.name }, `Client "${client.name}" and all associated data deleted successfully.`);
}

module.exports = { listClients, getClient, createClient, updateClient, getClientReadiness, deleteClient };
