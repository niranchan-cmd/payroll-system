'use strict';

const prisma = require('../utils/prisma');

const FEATURE_DEFINITIONS = [
  {
    key: 'hr_operations',
    label: 'HR Operations',
    description: 'Leave management, asset tracking, org hierarchy, policies, letters, and holidays.',
  },
  {
    key: 'onboarding_kyc',
    label: 'KYC & Self-Onboarding Invites',
    description: 'Candidate self-onboarding invite links, public onboarding portal, and employee KYC proof review queue.',
  },
  {
    key: 'tax_claims_bank',
    label: 'Tax, Claims & Bank Ops',
    description: 'Form 12BB tax declarations, reimbursements, loans/advances, contractor payouts, and F&F settlements.',
  },
  {
    key: 'ess_portal',
    label: 'Employee Self-Service',
    description: 'Employee portal for payslips, tax sheets, leave applications, and reimbursement claims.',
  },
  {
    key: 'bulk_import',
    label: 'Bulk Excel Import',
    description: 'Excel template download, validation, and bulk employee onboarding.',
  },
  {
    key: 'compliance_reports',
    label: 'Compliance & Reports',
    description: 'Pay register analytics, CSV exports, and statutory compliance reports.',
  },
];

const CANONICAL_FEATURE_KEYS = FEATURE_DEFINITIONS.map((f) => f.key);

const DEFAULT_FEATURE_FLAGS = Object.freeze(
  CANONICAL_FEATURE_KEYS.reduce((acc, key) => {
    acc[key] = true;
    return acc;
  }, {})
);

const DEFAULT_SYSTEM_CONFIG = Object.freeze({
  id: 'default',
  platform_name: 'Ploy.pe',
  platform_logo_url: null,
  feature_flags: DEFAULT_FEATURE_FLAGS,
});

const SYSTEM_CONFIG_CACHE_TTL_MS = 30 * 1000;
let _systemConfigCache = null;

function invalidateSystemConfigCache() {
  _systemConfigCache = null;
}

/**
 * Keeps only canonical feature keys with strict boolean values.
 */
function sanitizeFeatureFlags(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const sanitized = {};
  for (const key of CANONICAL_FEATURE_KEYS) {
    if (typeof input[key] === 'boolean') {
      sanitized[key] = input[key];
    }
  }
  return sanitized;
}

/**
 * Computes effective feature booleans using global AND client overrides.
 * Global OFF overrides client ON.
 */
function resolveFeatures(systemConfig, client) {
  const rawGlobal = sanitizeFeatureFlags(systemConfig?.feature_flags);
  const rawClient = sanitizeFeatureFlags(client?.feature_flags);

  const global_flags = {};
  const client_flags = {};
  const effective_flags = {};

  for (const key of CANONICAL_FEATURE_KEYS) {
    const g = rawGlobal[key] !== false;
    const c = rawClient[key] !== false;
    global_flags[key] = g;
    client_flags[key] = c;
    effective_flags[key] = g && c;
  }

  return { effective_flags, global_flags, client_flags };
}

/**
 * Safely fetches the singleton SystemConfig row ("default"), falling back to defaults
 * if the row does not exist yet or if the table is unavailable during transitions.
 */
async function getSystemConfig() {
  if (
    process.env.NODE_ENV !== 'test' &&
    _systemConfigCache &&
    Date.now() < _systemConfigCache.expiresAt
  ) {
    return {
      ..._systemConfigCache.value,
      feature_flags: { ..._systemConfigCache.value.feature_flags },
    };
  }

  try {
    if (!prisma.systemConfig || typeof prisma.systemConfig.findUnique !== 'function') {
      return { ...DEFAULT_SYSTEM_CONFIG, feature_flags: { ...DEFAULT_FEATURE_FLAGS } };
    }
    const config = await prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const resolved = !config
      ? { ...DEFAULT_SYSTEM_CONFIG, feature_flags: { ...DEFAULT_FEATURE_FLAGS } }
      : {
          ...config,
          platform_name: config.platform_name || 'Ploy.pe',
          platform_logo_url: config.platform_logo_url || null,
          feature_flags: {
            ...DEFAULT_FEATURE_FLAGS,
            ...sanitizeFeatureFlags(config.feature_flags),
          },
        };

    if (process.env.NODE_ENV !== 'test') {
      _systemConfigCache = {
        value: resolved,
        expiresAt: Date.now() + SYSTEM_CONFIG_CACHE_TTL_MS,
      };
    }

    return {
      ...resolved,
      feature_flags: { ...resolved.feature_flags },
    };
  } catch (err) {
    // Gracefully fall back if SystemConfig table hasn't been pushed yet
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[SYSTEM CONFIG FALLBACK]', err.message);
    }
    return { ...DEFAULT_SYSTEM_CONFIG, feature_flags: { ...DEFAULT_FEATURE_FLAGS } };
  }
}

module.exports = {
  FEATURE_DEFINITIONS,
  CANONICAL_FEATURE_KEYS,
  DEFAULT_FEATURE_FLAGS,
  DEFAULT_SYSTEM_CONFIG,
  sanitizeFeatureFlags,
  resolveFeatures,
  getSystemConfig,
  invalidateSystemConfigCache,
};
