const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middlewares/auth.middleware');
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
} = require('../controllers/ess.controller');

router.use(verifyToken);

router.get('/profile', getMyProfile);
router.get('/payslips', getMyPayslips);
router.get('/tax-sheet', getMyTaxSheet);
router.post('/tax-declarations', submitMyTaxDeclaration);
router.get('/leaves', getMyLeaves);
router.post('/leaves', submitMyLeave);
router.get('/reimbursements', getMyReimbursements);
router.post('/reimbursements', submitMyReimbursement);
router.get('/policies-assets', getMyPoliciesAndAssets);

module.exports = router;
