'use strict';

const prisma = require('../utils/prisma');
const { getSystemConfig, resolveFeatures } = require('../config/features');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves effective feature flags for the request's target client.
 */
async function resolveRequestEffectiveFlags(req) {
  let clientId =
    req.params?.clientId ||
    req.params?.id ||
    req.body?.client_id ||
    req.query?.client_id ||
    req.query?.clientId ||
    req.user?.client_id ||
    null;

  if (clientId === 'all') {
    clientId = null;
  }

  if (!clientId && req.user?.employee_id) {
    const emp = await prisma.employee.findUnique({
      where: { id: req.user.employee_id },
      select: { client_id: true },
    });
    if (emp?.client_id) {
      clientId = emp.client_id;
    }
  }

  const [systemConfig, client] = await Promise.all([
    getSystemConfig(),
    clientId && UUID_REGEX.test(String(clientId))
      ? prisma.client.findUnique({
          where: { id: String(clientId) },
          select: { id: true, feature_flags: true },
        })
      : Promise.resolve(null),
  ]);

  return resolveFeatures(systemConfig, client).effective_flags;
}

/**
 * Middleware factory: Enforce global + per-client feature flag toggle.
 */
function requireFeature(featureKey) {
  return async (req, res, next) => {
    const effective_flags = await resolveRequestEffectiveFlags(req);
    if (effective_flags[featureKey] === false) {
      return res.status(403).json({
        success: false,
        message: 'This module is disabled by your administrator.',
        code: 'FEATURE_DISABLED',
        feature: featureKey,
      });
    }

    return next();
  };
}

/**
 * Middleware factory: Allows access when at least one listed feature is enabled.
 */
function requireAnyFeature(...featureKeys) {
  return async (req, res, next) => {
    const effective_flags = await resolveRequestEffectiveFlags(req);
    const anyEnabled = featureKeys.some((key) => effective_flags[key] !== false);
    if (!anyEnabled) {
      return res.status(403).json({
        success: false,
        message: 'This module is disabled by your administrator.',
        code: 'FEATURE_DISABLED',
        feature: featureKeys[0],
        features: featureKeys,
      });
    }

    return next();
  };
}

module.exports = { requireFeature, requireAnyFeature };
