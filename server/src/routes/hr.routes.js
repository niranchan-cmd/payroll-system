const express = require('express');
const router = express.Router({ mergeParams: true });
const prisma = require('../utils/prisma');
const { errorResponse } = require('../utils/response.utils');
const {
  getHROverview,
  getLeaveBalances,
  getLeaveRequests,
  createLeaveRequest,
  updateLeaveStatus,
  getMonthlyLOP,
  getDocuments,
  addDocument,
  verifyDocument,
  getAssets,
  assignAsset,
  updateAssetStatus,
  getOrgHierarchy,
  updateEmployeeManager,
  getPolicies,
  createPolicy,
  deletePolicy,
  getIssuedLetters,
  issueLetter,
  getHolidays,
  createHoliday,
  seedIndianHolidays,
  deleteHoliday,
  getOnboardingInvites,
  createOnboardingInvite,
  revokeOnboardingInvite,
} = require('../controllers/hr.controller');
const { verifyToken, requireRole } = require('../middlewares/auth.middleware');
const { requireClientAccess } = require('../middlewares/clientAccess.middleware');
const { requireFeature, requireAnyFeature } = require('../middlewares/feature.middleware');
const { validate, hrValidators } = require('../middlewares/validation.middleware');

// ─── CLIENT TENANT ISOLATION GUARD ───────────────────────────────────────────
async function verifyClientExists(req, res, next) {
  const { clientId } = req.params;
  if (!clientId) {
    return errorResponse(res, 'Client ID is required', 400);
  }
  try {
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { id: true, name: true },
    });
    if (!client) {
      return errorResponse(res, 'Client organization not found or access denied', 404);
    }
    req.client = client;
    next();
  } catch (err) {
    return errorResponse(res, 'Failed to verify client entity', 500);
  }
}

// All HR routes require valid authentication and existing client tenant
router.use(verifyToken);
router.use(requireRole('SUPER_ADMIN', 'ADMIN', 'VIEWER'));
router.use(validate(hrValidators.clientIdParam));
router.use(verifyClientExists);
router.use(requireClientAccess('clientId'));

const requireHrOps = requireFeature('hr_operations');
const requireOnboardingKyc = requireFeature('onboarding_kyc');

// ─── OVERVIEW ────────────────────────────────────────────────────────────────
router.get('/overview', requireAnyFeature('hr_operations', 'onboarding_kyc'), getHROverview);

// ─── LEAVES & ATTENDANCE ─────────────────────────────────────────────────────
router.get('/leaves/balances', requireHrOps, getLeaveBalances);
router.get('/leaves/requests', requireHrOps, getLeaveRequests);
router.post('/leaves/requests', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.createLeaveRequest), createLeaveRequest);
router.patch('/leaves/requests/:id/status', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.updateLeaveStatus), updateLeaveStatus);
router.get('/leaves/lop', requireHrOps, getMonthlyLOP);

// ─── ONBOARDING & DOCUMENTS ──────────────────────────────────────────────────
router.get('/documents', requireOnboardingKyc, getDocuments);
router.post('/documents', requireOnboardingKyc, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.addDocument), addDocument);
router.patch('/documents/:id/verify', requireOnboardingKyc, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.verifyDocument), verifyDocument);

// ─── ASSET ASSIGNMENT ────────────────────────────────────────────────────────
router.get('/assets', requireHrOps, getAssets);
router.post('/assets', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.assignAsset), assignAsset);
router.patch('/assets/:id/status', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.updateAssetStatus), updateAssetStatus);

// ─── ORG DIRECTORY & HIERARCHY ───────────────────────────────────────────────
router.get('/hierarchy', requireHrOps, getOrgHierarchy);
router.patch('/hierarchy/:employeeId/manager', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.updateEmployeeManager), updateEmployeeManager);

// ─── POLICIES ────────────────────────────────────────────────────────────────
router.get('/policies', requireHrOps, getPolicies);
router.post('/policies', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.createPolicy), createPolicy);
router.delete('/policies/:id', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), deletePolicy);

// ─── LETTERHEAD STUDIO ───────────────────────────────────────────────────────
router.get('/letters', requireHrOps, getIssuedLetters);
router.post('/letters', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.issueLetter), issueLetter);

// ─── HOLIDAY CALENDAR ────────────────────────────────────────────────────────
router.get('/holidays', requireHrOps, getHolidays);
router.post('/holidays', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.createHoliday), createHoliday);
router.post('/holidays/seed-india', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), seedIndianHolidays);
router.delete('/holidays/:id', requireHrOps, requireRole('SUPER_ADMIN', 'ADMIN'), deleteHoliday);

// ─── SELF-ONBOARDING INVITES ─────────────────────────────────────────────────
router.get('/onboarding-invites', requireOnboardingKyc, requireRole('SUPER_ADMIN', 'ADMIN'), getOnboardingInvites);
router.post('/onboarding-invites', requireOnboardingKyc, requireRole('SUPER_ADMIN', 'ADMIN'), validate(hrValidators.createOnboardingInvite), createOnboardingInvite);
router.patch('/onboarding-invites/:id/revoke', requireOnboardingKyc, requireRole('SUPER_ADMIN', 'ADMIN'), revokeOnboardingInvite);

module.exports = router;
