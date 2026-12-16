const express = require('express');
const router = express.Router({ mergeParams: true });
const {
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
} = require('../controllers/payroll.controller');
const { verifyToken, requireRole } = require('../middlewares/auth.middleware');
const { requireClientAccess } = require('../middlewares/clientAccess.middleware');
const { validate, payrollValidators } = require('../middlewares/validation.middleware');

router.use(verifyToken);
router.use(requireRole('SUPER_ADMIN', 'ADMIN', 'VIEWER'));
router.use(requireClientAccess('clientId'));

// GET  /clients/:clientId/payroll                — list all runs
router.get('/', validate(payrollValidators.listPayrollRuns), listPayrollRuns);

// POST /clients/:clientId/payroll/preview        — preview (no save)
router.post('/preview', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.previewPayroll), previewPayroll);

// POST /clients/:clientId/payroll/run            — save as DRAFT
router.post('/run', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.runPayroll), runPayroll);

// GET  /clients/:clientId/payroll/:runId         — get run detail
router.get('/:runId', validate(payrollValidators.getPayrollRun), getPayrollRun);

// POST /clients/:clientId/payroll/:runId/finalize — lock run
router.post('/:runId/finalize', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.finalizePayroll), finalizePayroll);

// GET  /clients/:clientId/payroll/:runId/export  — download CSV (Admin/SuperAdmin only)
router.get('/:runId/export', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.exportPayrollCSV), exportPayrollCSV);

// GET  /clients/:clientId/payroll/:runId/bank-advice — NEFT/RTGS/IMPS/HDFC/ICICI/Axis/SBI bank file
router.get('/:runId/bank-advice', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.exportPayrollCSV), exportBankAdvice);

// POST /clients/:clientId/payroll/:runId/payouts — record UTR & settlement statuses
router.post('/:runId/payouts', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.updatePayouts), updateEntryPayouts);

// GET  /clients/:clientId/payroll/:runId/ecr — EPFO PF ECR .txt file
router.get('/:runId/ecr', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.exportPayrollCSV), exportPayrollECR);

// GET  /clients/:clientId/payroll/:runId/statutory-summary — PF, ESIC, PT, LWF, TDS summary
router.get('/:runId/statutory-summary', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.getPayrollRun), getStatutorySummary);

// POST /clients/:clientId/payroll/:runId/email-payslips — dispatch payslip emails via SMTP
router.post('/:runId/email-payslips', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.getPayrollRun), emailPayrollPayslips);

// DELETE /clients/:clientId/payroll/:runId       — delete DRAFT run
router.delete('/:runId', requireRole('SUPER_ADMIN', 'ADMIN'), validate(payrollValidators.deletePayrollRun), deletePayrollRun);

module.exports = router;
