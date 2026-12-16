'use strict';

const crypto = require('crypto');
const prisma = require('../utils/prisma');
const { successResponse, errorResponse } = require('../utils/response.utils');
const { resolveStructureForDate } = require('../services/salary.service');
const { getSystemConfig, resolveFeatures } = require('../config/features');

async function findActiveInvite(token) {
  if (!token) return { error: { status: 404, message: 'Onboarding invite not found.' } };

  const invite = await prisma.onboardingInvite.findUnique({
    where: { token },
    include: {
      client: {
        select: {
          id: true,
          name: true,
          logo_url: true,
          brand_color: true,
          is_active: true,
          feature_flags: true,
        },
      },
    },
  });

  if (!invite || !invite.client || !invite.client.is_active) {
    return { error: { status: 404, message: 'Onboarding invite not found.' } };
  }

  const systemConfig = await getSystemConfig();
  const { effective_flags } = resolveFeatures(systemConfig, invite.client);
  if (effective_flags.onboarding_kyc === false) {
    return {
      error: {
        status: 403,
        code: 'FEATURE_DISABLED',
        message: 'Self-onboarding & KYC is disabled by your administrator.',
      },
    };
  }

  if (invite.status !== 'PENDING') {
    return { error: { status: 410, message: `This onboarding invite has already been ${invite.status.toLowerCase()}.` } };
  }

  if (new Date(invite.expires_at) < new Date()) {
    return { error: { status: 410, message: 'This onboarding invite has expired.' } };
  }

  return { invite };
}

/**
 * GET /api/v1/onboarding/:token (Public)
 * Returns non-sensitive invite metadata + client branding.
 */
async function getInviteByToken(req, res) {
  const { token } = req.params;
  const { invite, error } = await findActiveInvite(token);
  if (error) {
    if (error.code === 'FEATURE_DISABLED') {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        code: error.code,
        feature: 'onboarding_kyc',
      });
    }
    return errorResponse(res, error.message, error.status);
  }

  return successResponse(res, {
    id: invite.id,
    email: invite.email,
    name: invite.name,
    designation: invite.designation,
    department: invite.department,
    status: invite.status,
    expires_at: invite.expires_at,
    client: {
      name: invite.client.name,
      logo_url: invite.client.logo_url || null,
      brand_color: invite.client.brand_color || '#0F5132',
    },
  });
}

/**
 * POST /api/v1/onboarding/:token (Public, validated)
 * Submits personal/statutory/bank fields & KYC documents to onboard the employee.
 */
async function submitOnboarding(req, res) {
  const { token } = req.params;
  const { invite, error } = await findActiveInvite(token);
  if (error) {
    if (error.code === 'FEATURE_DISABLED') {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        code: error.code,
        feature: 'onboarding_kyc',
      });
    }
    return errorResponse(res, error.message, error.status);
  }

  const {
    name,
    roll_no,
    start_date,
    pan,
    uan,
    esic_number,
    aadhaar_last4,
    bank_name,
    bank_account_no,
    bank_ifsc,
    bank_account_type = 'SAVINGS',
    tax_regime = 'NEW',
    pan_doc,
    aadhaar_doc,
    bank_doc,
  } = req.body;

  const effectiveStartDate = start_date ? new Date(start_date) : new Date();
  let resolvedStructureId = invite.structure_version_id || null;
  if (!resolvedStructureId && invite.annual_ctc && Number(invite.annual_ctc) > 0) {
    const struct = await resolveStructureForDate(invite.client_id, effectiveStartDate);
    resolvedStructureId = struct?.id || null;
  }

  const result = await prisma.$transaction(async (tx) => {
    let resolvedRollNo = roll_no ? roll_no.trim() : `ONB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const existingRoll = await tx.employee.findUnique({
      where: { client_id_roll_no: { client_id: invite.client_id, roll_no: resolvedRollNo } },
    });
    if (existingRoll) {
      if (roll_no) {
        const conflictErr = new Error(`Roll No "${resolvedRollNo}" already exists.`);
        conflictErr.status = 409;
        throw conflictErr;
      }
      resolvedRollNo = `ONB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    }

    const employee = await tx.employee.create({
      data: {
        client_id: invite.client_id,
        name: (name && name.trim()) || invite.name,
        roll_no: resolvedRollNo,
        designation: invite.designation,
        department: invite.department || null,
        email: invite.email,
        start_date: effectiveStartDate,
        tax_regime: tax_regime === 'OLD' ? 'OLD' : 'NEW',
        status: 'ACTIVE',
        pan: pan?.trim()?.toUpperCase() || null,
        uan: uan?.trim() || null,
        esic_number: esic_number?.trim() || null,
        aadhaar_last4: aadhaar_last4?.trim() || null,
        bank_name: bank_name?.trim() || null,
        bank_account_no: bank_account_no?.trim() || null,
        bank_ifsc: bank_ifsc?.trim()?.toUpperCase() || null,
        bank_account_type: bank_account_type === 'CURRENT' ? 'CURRENT' : 'SAVINGS',
      },
    });

    if (invite.annual_ctc && Number(invite.annual_ctc) > 0 && resolvedStructureId) {
      let creatorId = invite.created_by;
      if (!creatorId) {
        const fallbackUser = await tx.user.findFirst({
          where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, is_active: true },
          select: { id: true },
        });
        creatorId = fallbackUser?.id || null;
      }
      if (creatorId) {
        await tx.employeeSalaryHistory.create({
          data: {
            employee_id: employee.id,
            annual_ctc: Number(invite.annual_ctc),
            structure_version_id: resolvedStructureId,
            effective_from: effectiveStartDate,
            effective_to: null,
            change_reason: 'INITIAL_JOINING',
            notes: 'Self-onboarding joining compensation',
            created_by: creatorId,
          },
        });
      }
    }

    const docEntries = [
      { value: pan_doc, doc_type: 'PAN', doc_name: 'PAN Card' },
      { value: aadhaar_doc, doc_type: 'AADHAAR', doc_name: 'Aadhaar Card' },
      { value: bank_doc, doc_type: 'BANK_PASSBOOK', doc_name: 'Bank Proof / Cancelled Cheque' },
    ].filter((d) => typeof d.value === 'string' && d.value.trim() !== '');

    const createdDocs = [];
    for (const d of docEntries) {
      const doc = await tx.employeeDocument.create({
        data: {
          client_id: invite.client_id,
          employee_id: employee.id,
          doc_type: d.doc_type,
          doc_name: d.doc_name,
          file_url: d.value.trim(),
          verification_status: 'PENDING',
        },
      });
      createdDocs.push(doc);
    }

    const updatedInvite = await tx.onboardingInvite.update({
      where: { id: invite.id },
      data: {
        status: 'COMPLETED',
        employee_id: employee.id,
        submitted_data: {
          pan: employee.pan,
          uan: employee.uan,
          esic_number: employee.esic_number,
          aadhaar_last4: employee.aadhaar_last4,
          bank_name: employee.bank_name,
          bank_ifsc: employee.bank_ifsc,
          tax_regime: employee.tax_regime,
          docs_count: createdDocs.length,
          submitted_at: new Date().toISOString(),
        },
      },
    });

    return { employee, createdDocs, updatedInvite };
  });

  return successResponse(
    res,
    {
      employee_id: result.employee.id,
      roll_no: result.employee.roll_no,
      status: result.updatedInvite.status,
      documents_uploaded: result.createdDocs.length,
    },
    'Onboarding & KYC details submitted successfully.',
    201
  );
}

module.exports = {
  getInviteByToken,
  submitOnboarding,
};
