const express = require('express');
const router = express.Router({ mergeParams: true });
const prisma = require('../utils/prisma');
const { errorResponse } = require('../utils/response.utils');
const { verifyToken, requireRole } = require('../middlewares/auth.middleware');
const { requireClientAccess } = require('../middlewares/clientAccess.middleware');
const { requireFeature } = require('../middlewares/feature.middleware');
const {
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
} = require('../controllers/razorpayx.controller');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function verifyClientTenant(req, res, next) {
  const { clientId } = req.params;
  if (!clientId || !UUID_REGEX.test(clientId)) {
    return errorResponse(res, 'Invalid client ID format (must be UUID)', 400);
  }
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client || !client.is_active) {
    return errorResponse(res, 'Client organization not found or access denied', 404);
  }
  req.client = client;
  next();
}

router.use(verifyToken);
router.use(requireRole('SUPER_ADMIN', 'ADMIN', 'VIEWER'));
router.use(verifyClientTenant);
router.use(requireClientAccess('clientId'));
router.use(requireFeature('tax_claims_bank'));

// Tax Declarations (Form 12BB)
router.get('/tax-declarations', requireRole('SUPER_ADMIN', 'ADMIN'), getTaxDeclarations);
router.post('/tax-declarations', requireRole('SUPER_ADMIN', 'ADMIN'), upsertTaxDeclaration);
router.patch('/tax-declarations/:declId/review', requireRole('SUPER_ADMIN', 'ADMIN'), reviewTaxDeclaration);

// Reimbursements & Expense Claims
router.get('/reimbursements', getReimbursements);
router.post('/reimbursements', requireRole('SUPER_ADMIN', 'ADMIN'), createReimbursement);
router.patch('/reimbursements/:claimId/status', requireRole('SUPER_ADMIN', 'ADMIN'), updateReimbursementStatus);

// Loans & Salary Advances
router.get('/loans', requireRole('SUPER_ADMIN', 'ADMIN'), getLoans);
router.post('/loans', requireRole('SUPER_ADMIN', 'ADMIN'), createLoan);
router.patch('/loans/:loanId/status', requireRole('SUPER_ADMIN', 'ADMIN'), updateLoanStatus);

// Contractors & Freelancers (194C / 194J)
router.get('/contractors', getContractors);
router.post('/contractors', requireRole('SUPER_ADMIN', 'ADMIN'), createContractor);
router.get('/contractor-payouts', getContractorPayouts);
router.post('/contractor-payouts', requireRole('SUPER_ADMIN', 'ADMIN'), createContractorPayout);
router.patch('/contractor-payouts/:payoutId/status', requireRole('SUPER_ADMIN', 'ADMIN'), updateContractorPayoutStatus);
router.get('/contractor-payouts/bank-advice', requireRole('SUPER_ADMIN', 'ADMIN'), exportContractorBankAdvice);

// Full & Final Settlement
router.get('/fnf', requireRole('SUPER_ADMIN', 'ADMIN'), getFnFSettlements);
router.post('/fnf/calculate', requireRole('SUPER_ADMIN', 'ADMIN'), calculateFnFPreview);
router.post('/fnf', requireRole('SUPER_ADMIN', 'ADMIN'), createOrUpdateFnF);
router.patch('/fnf/:fnfId/status', requireRole('SUPER_ADMIN', 'ADMIN'), updateFnFStatus);

// Statutory Compliance Hub
router.get('/compliance/summary', requireRole('SUPER_ADMIN', 'ADMIN'), getComplianceSummary);
router.get('/compliance/form24q', requireRole('SUPER_ADMIN', 'ADMIN'), getForm24Q);
router.get('/compliance/esic-csv', requireRole('SUPER_ADMIN', 'ADMIN'), downloadESICReturnCSV);
router.get('/compliance/pt-csv', requireRole('SUPER_ADMIN', 'ADMIN'), downloadPTReturnCSV);
router.get('/compliance/form16/:employeeId', requireRole('SUPER_ADMIN', 'ADMIN'), getEmployeeForm16);

module.exports = router;
