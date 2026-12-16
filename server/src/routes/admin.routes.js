const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middlewares/auth.middleware');
const { validate, adminValidators } = require('../middlewares/validation.middleware');
const {
  getStats,
  getUsers,
  createUser,
  updateUser,
  resetUserPassword,
  getClientsSummary,
  getAuditLogs,
  getSystemConfig,
  updateSystemConfig,
  updateClientFeatures,
  updateUserClients,
} = require('../controllers/admin.controller');

// Require authentication and ADMIN or SUPER_ADMIN role for all admin routes
router.use(verifyToken);
router.use(requireRole('SUPER_ADMIN', 'ADMIN'));

router.get('/stats', getStats);
router.get('/users', getUsers);
router.post('/users', createUser);
router.patch('/users/:id', updateUser);
router.put('/users/:id/clients', validate(adminValidators.updateUserClients), updateUserClients);
router.post('/users/:id/reset-password', resetUserPassword);
router.get('/clients-summary', getClientsSummary);
router.patch('/clients/:id/features', validate(adminValidators.updateClientFeatures), updateClientFeatures);
router.get('/system-config', getSystemConfig);
router.patch('/system-config', validate(adminValidators.updateSystemConfig), updateSystemConfig);
router.get('/audit-logs', getAuditLogs);

module.exports = router;
