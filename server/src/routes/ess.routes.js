const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middlewares/auth.middleware');
const { requireFeature } = require('../middlewares/feature.middleware');
const {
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
} = require('../controllers/ess.controller');

router.use(verifyToken);
router.use(requireFeature('ess_portal'));

router.get('/profile', getMyProfile);
router.get('/payslips', getMyPayslips);
router.get('/tax-sheet', getMyTaxSheet);
router.post('/tax-declarations', submitMyTaxDeclaration);
router.get('/leaves', getMyLeaves);
router.post('/leaves', submitMyLeave);
router.get('/reimbursements', getMyReimbursements);
router.post('/reimbursements', submitMyReimbursement);
router.get('/policies-assets', getMyPoliciesAndAssets);
router.get('/form16', getMyForm16);
router.get('/holidays', getMyHolidays);

module.exports = router;
