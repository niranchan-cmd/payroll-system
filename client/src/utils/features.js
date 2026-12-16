export const FEATURE_DEFINITIONS = [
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

export const CANONICAL_FEATURE_KEYS = FEATURE_DEFINITIONS.map((f) => f.key);

export const DEFAULT_FEATURE_FLAGS = Object.freeze(
  CANONICAL_FEATURE_KEYS.reduce((acc, key) => {
    acc[key] = true;
    return acc;
  }, {})
);

/**
 * Resolves effective feature flags using strict global AND client rules.
 * Any missing/undefined flag defaults to enabled (true); explicit false disables.
 */
export function resolveFeatures(globalFlags = {}, clientFlags = {}) {
  const gFlags = globalFlags && typeof globalFlags === 'object' ? globalFlags : {};
  const cFlags = clientFlags && typeof clientFlags === 'object' ? clientFlags : {};

  return CANONICAL_FEATURE_KEYS.reduce((acc, key) => {
    acc[key] = gFlags[key] !== false && cFlags[key] !== false;
    return acc;
  }, {});
}
