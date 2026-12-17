'use strict';

const express = require('express');
const router = express.Router();
const prisma = require('../utils/prisma');
const { verifyToken } = require('../middlewares/auth.middleware');
const { getSystemConfig, resolveFeatures } = require('../config/features');
const { successResponse, errorResponse } = require('../utils/response.utils');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/system/branding (public, non-sensitive)
 */
router.get('/branding', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
  const config = await getSystemConfig();
  return successResponse(res, {
    platform_name: config.platform_name,
    platform_logo_url: config.platform_logo_url,
  });
});

/**
 * GET /api/system/features (authenticated)
 */
router.get('/features', verifyToken, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  let clientId = null;

  if (req.user.role === 'EMPLOYEE') {
    if (req.user.employee_id) {
      const emp = await prisma.employee.findUnique({
        where: { id: req.user.employee_id },
        select: { client_id: true },
      });
      clientId = emp?.client_id || null;
    }
  } else {
    const requested = req.query.clientId || req.query.client_id || null;
    if (requested && requested !== 'all') {
      if (!UUID_REGEX.test(String(requested))) {
        return errorResponse(res, 'Invalid clientId format (must be UUID).', 400);
      }
      clientId = String(requested);
    }
  }

  const [systemConfig, client] = await Promise.all([
    getSystemConfig(),
    clientId
      ? prisma.client.findUnique({
          where: { id: clientId },
          select: { id: true, feature_flags: true },
        })
      : Promise.resolve(null),
  ]);

  const { global_flags, client_flags, effective_flags } = resolveFeatures(systemConfig, client);

  return successResponse(res, {
    platform_name: systemConfig.platform_name,
    platform_logo_url: systemConfig.platform_logo_url,
    global_flags,
    client_flags,
    effective_flags,
  });
});

module.exports = router;
