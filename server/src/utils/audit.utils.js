const prisma = require('./prisma');

/**
 * Records a security or compliance audit event in the AuditLog table.
 * Non-blocking: audit failures are logged to stderr in non-prod without breaking the primary workflow.
 */
async function recordAuditLog({
  userId = null,
  userEmail = null,
  clientId = null,
  action,
  entityType,
  targetId = null,
  details = null,
  ipAddress = null,
}) {
  try {
    if (!prisma.auditLog || typeof prisma.auditLog.create !== 'function') return;
    await prisma.auditLog.create({
      data: {
        user_id: userId,
        user_email: userEmail,
        client_id: clientId,
        action,
        entity_type: entityType,
        target_id: targetId,
        details: typeof details === 'string' ? details : details ? JSON.stringify(details) : null,
        ip_address: ipAddress,
      },
    });
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[AUDIT LOG WARNING]', err.message);
    }
  }
}

function getClientIp(req) {
  const fwd = req?.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req?.ip || req?.connection?.remoteAddress || null;
}

module.exports = { recordAuditLog, getClientIp };
