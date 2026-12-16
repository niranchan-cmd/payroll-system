'use strict';

const prisma = require('../utils/prisma');
const { errorResponse } = require('../utils/response.utils');

/**
 * Resolve allowed client IDs for a user based on UserClientAccess.
 * Returns null when unrestricted (SUPER_ADMIN, or ADMIN/VIEWER with 0 UserClientAccess rows).
 * Returns string[] of assigned client_ids when scoped rows exist.
 */
async function getAllowedClientIds(user) {
  if (!user || !user.id) return [];
  if (user.role === 'SUPER_ADMIN') return null;

  if (!prisma.userClientAccess || typeof prisma.userClientAccess.findMany !== 'function') {
    return null;
  }

  const rows = await prisma.userClientAccess.findMany({
    where: { user_id: user.id },
    select: { client_id: true },
  });

  if (!rows || rows.length === 0) {
    return null;
  }

  return rows.map((r) => r.client_id);
}

/**
 * Middleware factory: Enforce UserClientAccess on a route parameter (default 'clientId').
 */
function requireClientAccess(paramKey = 'clientId') {
  return async (req, res, next) => {
    const targetClientId = req.params?.[paramKey];
    if (!targetClientId || targetClientId === 'all') {
      return next();
    }

    const allowedIds = await getAllowedClientIds(req.user);
    if (allowedIds !== null && !allowedIds.includes(targetClientId)) {
      return errorResponse(res, 'Access denied for this client organization.', 403);
    }

    req.allowedClientIds = allowedIds;
    return next();
  };
}

module.exports = {
  getAllowedClientIds,
  requireClientAccess,
};
