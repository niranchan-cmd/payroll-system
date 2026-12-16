'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { app, mockPrisma } = require('../setup');
const { createTestClient } = require('../helpers/testClient');
const { seedUser, seedClient, seedCTCStructure, seedEmployee, createToken } = require('../helpers/testFixtures');
const {
  CANONICAL_FEATURE_KEYS,
  sanitizeFeatureFlags,
  resolveFeatures,
  getSystemConfig,
} = require('../../src/config/features');

const VALID_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const VALID_WEBP_DATA_URI = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const SVG_XSS_DATA_URI = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+';

describe('Phase 1 — Ploy.pe Branding & Admin Feature Toggles', () => {
  const http = createTestClient(app);

  beforeEach(() => {
    mockPrisma.reset();
  });

  describe('Feature resolution & config helpers', () => {
    it('resolveFeatures enforces global OFF over client ON and isolates clients', () => {
      const systemConfig = {
        feature_flags: { hr_operations: false, ess_portal: true },
      };
      const clientA = {
        feature_flags: { hr_operations: true, tax_claims_bank: false },
      };
      const clientB = {
        feature_flags: { hr_operations: true, tax_claims_bank: true },
      };

      const resA = resolveFeatures(systemConfig, clientA);
      const resB = resolveFeatures(systemConfig, clientB);

      // Global OFF overrides client ON
      assert.equal(resA.global_flags.hr_operations, false);
      assert.equal(resA.client_flags.hr_operations, true);
      assert.equal(resA.effective_flags.hr_operations, false);

      // Per-client isolation: tax_claims_bank OFF only on clientA
      assert.equal(resA.effective_flags.tax_claims_bank, false);
      assert.equal(resB.effective_flags.tax_claims_bank, true);

      // Unspecified keys default to true
      assert.equal(resA.effective_flags.bulk_import, true);
      assert.equal(resA.effective_flags.compliance_reports, true);
    });

    it('sanitizeFeatureFlags strips unknown keys and non-boolean values', () => {
      const cleaned = sanitizeFeatureFlags({
        hr_operations: false,
        ess_portal: true,
        unknown_flag: false,
        bulk_import: 'true',
        compliance_reports: undefined,
      });
      assert.deepEqual(cleaned, { hr_operations: false, ess_portal: true });
    });

    it('getSystemConfig returns defaults when SystemConfig row is missing', async () => {
      const cfg = await getSystemConfig();
      assert.equal(cfg.platform_name, 'Ploy.pe');
      assert.equal(cfg.platform_logo_url, null);
      for (const key of CANONICAL_FEATURE_KEYS) {
        assert.equal(cfg.feature_flags[key], true);
      }
    });
  });

  describe('Public & authenticated /api/system endpoints', () => {
    it('GET /api/system/branding returns non-sensitive platform branding publicly', async () => {
      await mockPrisma.systemConfig.create({
        data: {
          id: 'default',
          platform_name: 'Ploy.pe Enterprise',
          platform_logo_url: VALID_PNG_DATA_URI,
          feature_flags: { hr_operations: false },
        },
      });

      const res = await http.get('/api/system/branding');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.platform_name, 'Ploy.pe Enterprise');
      assert.equal(res.body.data.platform_logo_url, VALID_PNG_DATA_URI);
      assert.equal(res.body.data.feature_flags, undefined);
    });

    it('GET /api/system/features resolves effective flags for clientId and scopes EMPLOYEE to own client', async () => {
      const client1 = await seedClient({
        name: 'Client One',
        feature_flags: { ess_portal: false, bulk_import: false },
      });
      const client2 = await seedClient({
        name: 'Client Two',
        feature_flags: { ess_portal: true, bulk_import: true },
      });
      const struct = await seedCTCStructure(client1.id);
      const { employee } = await seedEmployee(client1.id, struct.id);
      const { token: adminToken } = await seedUser('ADMIN');
      const empToken = createToken('EMPLOYEE', {
        id: crypto.randomUUID(),
        email: employee.email,
        employee_id: employee.id,
      });

      const adminRes = await http
        .withBearer(adminToken)
        .get(`/api/system/features?clientId=${client1.id}`);
      assert.equal(adminRes.status, 200);
      assert.equal(adminRes.body.data.effective_flags.ess_portal, false);
      assert.equal(adminRes.body.data.effective_flags.bulk_import, false);
      assert.equal(adminRes.body.data.effective_flags.hr_operations, true);

      // Even if EMPLOYEE passes client2's ID, it must scope to their own employee's client1
      const empRes = await http
        .withBearer(empToken)
        .get(`/api/system/features?clientId=${client2.id}`);
      assert.equal(empRes.status, 200);
      assert.equal(empRes.body.data.effective_flags.ess_portal, false);
      assert.equal(empRes.body.data.effective_flags.bulk_import, false);
    });
  });

  describe('requireFeature middleware enforcement', () => {
    it('blocks disabled modules with 403 FEATURE_DISABLED across all 5 gated route groups', async () => {
      const { token: adminToken } = await seedUser('ADMIN');
      const disabledClient = await seedClient({
        name: 'Locked Down Corp',
        feature_flags: {
          hr_operations: false,
          onboarding_kyc: false,
          tax_claims_bank: false,
          ess_portal: false,
          bulk_import: false,
          compliance_reports: false,
        },
      });
      const enabledClient = await seedClient({
        name: 'Open Corp',
        feature_flags: { hr_operations: true },
      });
      const struct = await seedCTCStructure(disabledClient.id);
      const { employee } = await seedEmployee(disabledClient.id, struct.id);
      const empToken = createToken('EMPLOYEE', {
        id: crypto.randomUUID(),
        email: employee.email,
        employee_id: employee.id,
      });

      const hrBlocked = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${disabledClient.id}/hr/overview`);
      assert.equal(hrBlocked.status, 403);
      assert.equal(hrBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(hrBlocked.body.feature, 'hr_operations');

      // Other client remains unaffected
      const hrAllowed = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${enabledClient.id}/hr/overview`);
      assert.equal(hrAllowed.status, 200);

      const opsBlocked = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${disabledClient.id}/ops/reimbursements`);
      assert.equal(opsBlocked.status, 403);
      assert.equal(opsBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(opsBlocked.body.feature, 'tax_claims_bank');

      const essBlocked = await http.withBearer(empToken).get('/api/v1/ess/profile');
      assert.equal(essBlocked.status, 403);
      assert.equal(essBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(essBlocked.body.feature, 'ess_portal');

      const importBlocked = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${disabledClient.id}/employees/import/template`);
      assert.equal(importBlocked.status, 403);
      assert.equal(importBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(importBlocked.body.feature, 'bulk_import');

      const reportsBlocked = await http
        .withBearer(adminToken)
        .get(`/api/v1/reports/pay-register?clientId=${disabledClient.id}`);
      assert.equal(reportsBlocked.status, 403);
      assert.equal(reportsBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(reportsBlocked.body.feature, 'compliance_reports');
    });

    it('gates onboarding_kyc routes and public onboarding token independently from hr_operations', async () => {
      const { token: adminToken } = await seedUser('ADMIN');
      const kycDisabledClient = await seedClient({
        name: 'KYC Off Corp',
        feature_flags: { hr_operations: true, onboarding_kyc: false },
      });
      const hrDisabledClient = await seedClient({
        name: 'HR Off Corp',
        feature_flags: { hr_operations: false, onboarding_kyc: true },
      });

      const inviteToken = 'tok_kyc_gate_test_123';
      await mockPrisma.onboardingInvite.create({
        data: {
          id: crypto.randomUUID(),
          client_id: kycDisabledClient.id,
          token: inviteToken,
          email: 'candidate@kycoff.co',
          name: 'Candidate One',
          designation: 'Analyst',
          status: 'PENDING',
          expires_at: new Date(Date.now() + 86400000),
          created_by: crypto.randomUUID(),
        },
      });

      // When onboarding_kyc is OFF and hr_operations is ON:
      const docsBlocked = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${kycDisabledClient.id}/hr/documents`);
      assert.equal(docsBlocked.status, 403);
      assert.equal(docsBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(docsBlocked.body.feature, 'onboarding_kyc');

      const invitesBlocked = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${kycDisabledClient.id}/hr/onboarding-invites`);
      assert.equal(invitesBlocked.status, 403);
      assert.equal(invitesBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(invitesBlocked.body.feature, 'onboarding_kyc');

      const publicGetBlocked = await http.get(`/api/v1/onboarding/${inviteToken}`);
      assert.equal(publicGetBlocked.status, 403);
      assert.equal(publicGetBlocked.body.code, 'FEATURE_DISABLED');
      assert.equal(publicGetBlocked.body.feature, 'onboarding_kyc');

      const publicPostBlocked = await http.post(`/api/v1/onboarding/${inviteToken}`, {
        pan: 'ABCDE1234F',
      });
      assert.equal(publicPostBlocked.status, 403);
      assert.equal(publicPostBlocked.body.code, 'FEATURE_DISABLED');

      // HR Operations routes and shared /hr/overview still allow 200
      const overviewOk = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${kycDisabledClient.id}/hr/overview`);
      assert.equal(overviewOk.status, 200);

      const leavesOk = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${kycDisabledClient.id}/hr/leaves/requests`);
      assert.equal(leavesOk.status, 200);

      // Conversely, when hr_operations is OFF and onboarding_kyc is ON:
      const hrLeavesBlocked = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${hrDisabledClient.id}/hr/leaves/requests`);
      assert.equal(hrLeavesBlocked.status, 403);
      assert.equal(hrLeavesBlocked.body.feature, 'hr_operations');

      const kycOverviewOk = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${hrDisabledClient.id}/hr/overview`);
      assert.equal(kycOverviewOk.status, 200);

      const kycDocsOk = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${hrDisabledClient.id}/hr/documents`);
      assert.equal(kycDocsOk.status, 200);

      const kycInvitesOk = await http
        .withBearer(adminToken)
        .get(`/api/v1/clients/${hrDisabledClient.id}/hr/onboarding-invites`);
      assert.equal(kycInvitesOk.status, 200);
    });
  });

  describe('Branding & hex color validation', () => {
    it('rejects SVG XSS data URIs, javascript URIs, and invalid hex colors; accepts PNG/WebP data URIs & valid hex', async () => {
      const { token: adminToken } = await seedUser('ADMIN');

      const svgRes = await http.withBearer(adminToken).post('/api/v1/clients', {
        name: 'Bad Logo Co',
        logo_url: SVG_XSS_DATA_URI,
      });
      assert.equal(svgRes.status, 400);

      const jsRes = await http.withBearer(adminToken).post('/api/v1/clients', {
        name: 'JS Uri Co',
        signature_url: 'javascript:alert(1)',
      });
      assert.equal(jsRes.status, 400);

      const badColorRes = await http.withBearer(adminToken).post('/api/v1/clients', {
        name: 'Bad Color Co',
        brand_color: '#123',
      });
      assert.equal(badColorRes.status, 400);

      const goodRes = await http.withBearer(adminToken).post('/api/v1/clients', {
        name: 'Valid Brand Co',
        logo_url: VALID_PNG_DATA_URI,
        signature_url: VALID_WEBP_DATA_URI,
        brand_color: '#1E40AF',
        signatory_name: 'Ananya Sharma',
        signatory_title: 'Director of Finance',
      });
      assert.equal(goodRes.status, 201);
      assert.equal(goodRes.body.data.logo_url, VALID_PNG_DATA_URI);
      assert.equal(goodRes.body.data.signature_url, VALID_WEBP_DATA_URI);
      assert.equal(goodRes.body.data.brand_color, '#1E40AF');
      assert.equal(goodRes.body.data.signatory_name, 'Ananya Sharma');
      assert.equal(goodRes.body.data.signatory_title, 'Director of Finance');

      // List keeps signature_url out while returning logo_url & brand_color
      const listRes = await http.withBearer(adminToken).get('/api/v1/clients');
      assert.equal(listRes.status, 200);
      const listed = listRes.body.data.find((c) => c.id === goodRes.body.data.id);
      assert.equal(listed.logo_url, VALID_PNG_DATA_URI);
      assert.equal(listed.brand_color, '#1E40AF');
      assert.equal(listed.signature_url, undefined);
    });
  });

  describe('Admin system-config, client features & EMPLOYEE role update', () => {
    it('restricts PATCH /api/v1/admin/system-config to SUPER_ADMIN, updates client features, and supports EMPLOYEE role', async () => {
      const { token: adminToken } = await seedUser('ADMIN', { email: 'admin1@ploy.pe' });
      const { token: superAdminToken } = await seedUser('SUPER_ADMIN', { email: 'sa1@ploy.pe' });
      const targetUser = await seedUser('VIEWER', { email: 'viewer1@ploy.pe' });
      const client = await seedClient({ name: 'Toggle Client', brand_color: '#0F5132' });

      // ADMIN can read system-config but cannot patch it
      const getRes = await http.withBearer(adminToken).get('/api/v1/admin/system-config');
      assert.equal(getRes.status, 200);
      assert.equal(getRes.body.data.platform_name, 'Ploy.pe');

      const forbiddenPatch = await http.withBearer(adminToken).patch('/api/v1/admin/system-config', {
        platform_name: 'Hacked',
      });
      assert.equal(forbiddenPatch.status, 403);

      // SUPER_ADMIN can update system-config
      const saPatch = await http.withBearer(superAdminToken).patch('/api/v1/admin/system-config', {
        platform_name: 'Ploy.pe Pro',
        platform_logo_url: VALID_PNG_DATA_URI,
        feature_flags: { bulk_import: false },
      });
      assert.equal(saPatch.status, 200);
      assert.equal(saPatch.body.data.platform_name, 'Ploy.pe Pro');
      assert.equal(saPatch.body.data.feature_flags.bulk_import, false);

      // ADMIN can update client features; global OFF still overrides client ON
      const clientFeatRes = await http
        .withBearer(adminToken)
        .patch(`/api/v1/admin/clients/${client.id}/features`, {
          feature_flags: { bulk_import: true, hr_operations: false },
        });
      assert.equal(clientFeatRes.status, 200);
      assert.equal(clientFeatRes.body.data.client_flags.bulk_import, true);
      assert.equal(clientFeatRes.body.data.effective_flags.bulk_import, false);
      assert.equal(clientFeatRes.body.data.effective_flags.hr_operations, false);

      // clients-summary includes branding & feature_flags
      const summaryRes = await http.withBearer(adminToken).get('/api/v1/admin/clients-summary');
      assert.equal(summaryRes.status, 200);
      const item = summaryRes.body.data.find((c) => c.id === client.id);
      assert.equal(item.brand_color, '#0F5132');
      assert.equal(item.feature_flags.hr_operations, false);

      // updateUser supports EMPLOYEE role
      const roleRes = await http
        .withBearer(superAdminToken)
        .patch(`/api/v1/admin/users/${targetUser.user.id}`, { role: 'EMPLOYEE' });
      assert.equal(roleRes.status, 200);
      assert.equal(roleRes.body.data.role, 'EMPLOYEE');

      // Audit logs recorded
      const audits = await mockPrisma.auditLog.findMany();
      assert.ok(audits.some((a) => a.action === 'SYSTEM_CONFIG_UPDATED'));
      assert.ok(audits.some((a) => a.action === 'CLIENT_FEATURES_UPDATED'));
    });
  });

  describe('Payroll computation gating & Pay Register / ESS branding + statutory fields', () => {
    it('computePayroll skips LOP leaves when hr_operations is false and skips tax/claims/loans when tax_claims_bank is false', async () => {
      const { token: adminToken } = await seedUser('ADMIN');
      const client = await seedClient({
        name: 'Disabled Modules Corp',
        tds_enabled: true,
        feature_flags: { hr_operations: false, tax_claims_bank: false },
      });
      const struct = await seedCTCStructure(client.id);
      const { employee } = await seedEmployee(client.id, struct.id, { annual_ctc: 1200000 });

      await mockPrisma.leaveRequest.create({
        data: {
          client_id: client.id,
          employee_id: employee.id,
          leave_type: 'UNPAID',
          start_date: new Date('2026-03-05'),
          end_date: new Date('2026-03-09'),
          total_days: 5,
          reason: 'Unpaid leave',
          status: 'APPROVED',
        },
      });
      await mockPrisma.reimbursement.create({
        data: {
          client_id: client.id,
          employee_id: employee.id,
          category: 'TRAVEL',
          title: 'Flight',
          amount: 15000,
          expense_date: new Date('2026-03-02'),
          status: 'APPROVED',
          payroll_run_id: null,
        },
      });
      await mockPrisma.loanAdvance.create({
        data: {
          client_id: client.id,
          employee_id: employee.id,
          loan_type: 'SALARY_ADVANCE',
          principal_amount: 20000,
          monthly_emi: 5000,
          total_installments: 4,
          remaining_balance: 20000,
          start_month: 1,
          start_year: 2026,
          status: 'ACTIVE',
        },
      });

      const computedRes = await http
        .withBearer(adminToken)
        .post(`/api/v1/clients/${client.id}/payroll/preview`, {
          month: 3,
          year: 2026,
          syncLeaves: true,
        });
      assert.equal(computedRes.status, 200);
      const preview = computedRes.body.data.preview;
      assert.equal(preview.length, 1);
      assert.equal(preview[0].approved_lop_days, 0);
      assert.equal(preview[0].days_worked, 31);
      assert.equal(preview[0].reimbursements_amount, 0);
      assert.equal(preview[0].loan_deduction, 0);

      // Manual attendance override still works even when hr_operations is false
      const manualRes = await http
        .withBearer(adminToken)
        .post(`/api/v1/clients/${client.id}/payroll/preview`, {
          month: 3,
          year: 2026,
          syncLeaves: true,
          attendanceOverrides: { [employee.id]: 20 },
        });
      assert.equal(manualRes.status, 200);
      assert.equal(manualRes.body.data.preview[0].days_worked, 20);
      assert.equal(manualRes.body.data.preview[0].is_prorated, true);
    });

    it('getPayRegister and ESS getMyPayslips/getMyProfile return branding and statutory fields', async () => {
      const { user: adminUser, token: adminToken } = await seedUser('ADMIN');
      const client = await seedClient({
        name: 'Branded Co',
        logo_url: VALID_PNG_DATA_URI,
        brand_color: '#123456',
        signatory_name: 'Priya Menon',
        signatory_title: 'VP People',
        signature_url: VALID_WEBP_DATA_URI,
      });
      const struct = await seedCTCStructure(client.id);
      const empId = crypto.randomUUID();
      const employee = await mockPrisma.employee.create({
        data: {
          id: empId,
          client_id: client.id,
          roll_no: 'EMP-BRAND-1',
          name: 'Kiran Rao',
          designation: 'Staff Engineer',
          department: 'Platform',
          email: 'kiran@branded.co',
          start_date: new Date('2026-01-01'),
          tax_regime: 'NEW',
          status: 'ACTIVE',
          pan: 'ABCDE1234F',
          uan: '100998877665',
          bank_account_no: '987654321012',
          bank_name: 'HDFC Bank',
          esic_number: '3100012345',
        },
      });
      const hist = await mockPrisma.employeeSalaryHistory.create({
        data: {
          employee_id: employee.id,
          annual_ctc: 900000,
          structure_version_id: struct.id,
          effective_from: new Date('2026-01-01'),
          change_reason: 'INITIAL_JOINING',
          created_by: adminUser.id,
        },
      });
      const run = await mockPrisma.payrollRun.create({
        data: {
          client_id: client.id,
          month: 3,
          year: 2026,
          status: 'FINALIZED',
          run_by: adminUser.id,
          finalized_at: new Date(),
        },
      });
      await mockPrisma.payrollEntry.create({
        data: {
          payroll_run_id: run.id,
          employee_id: employee.id,
          salary_history_id: hist.id,
          total_days_in_month: 31,
          days_worked: 31,
          is_prorated: false,
          components_json: JSON.stringify({ included: [{ name: 'Basic', monthly: 30000, prorated: 30000 }], addedOnTop: [] }),
          gross_salary: 75000,
          basic_salary: 30000,
          employee_pf: 1800,
          employee_esi: 0,
          total_deductions: 1800,
          net_pay: 73200,
          employer_pf: 1800,
          employer_esi: 0,
        },
      });

      const regRes = await http
        .withBearer(adminToken)
        .get(`/api/v1/reports/pay-register?clientId=${client.id}`);
      assert.equal(regRes.status, 200);
      const regRun = regRes.body.data.runs[0];
      assert.equal(regRun.client.logo_url, VALID_PNG_DATA_URI);
      assert.equal(regRun.client.brand_color, '#123456');
      assert.equal(regRun.client.signatory_name, 'Priya Menon');
      assert.equal(regRun.client.signatory_title, 'VP People');
      assert.equal(regRun.client.signature_url, VALID_WEBP_DATA_URI);
      assert.equal(regRun.entries[0].employee.pan, 'ABCDE1234F');
      assert.equal(regRun.entries[0].employee.uan, '100998877665');
      assert.equal(regRun.entries[0].employee.bank_account_no, '987654321012');
      assert.equal(regRun.entries[0].employee.bank_name, 'HDFC Bank');

      const empToken = createToken('EMPLOYEE', {
        id: crypto.randomUUID(),
        email: employee.email,
        employee_id: employee.id,
      });

      const payslipRes = await http.withBearer(empToken).get('/api/v1/ess/payslips');
      assert.equal(payslipRes.status, 200);
      const slip = payslipRes.body.data[0];
      assert.equal(slip.client.logo_url, VALID_PNG_DATA_URI);
      assert.equal(slip.client.brand_color, '#123456');
      assert.equal(slip.client.signatory_name, 'Priya Menon');
      assert.equal(slip.client.signatory_title, 'VP People');
      assert.equal(slip.client.signature_url, VALID_WEBP_DATA_URI);
      assert.equal(slip.employee.pan, 'ABCDE1234F');
      assert.equal(slip.employee.uan, '100998877665');
      assert.equal(slip.employee.bank_account_no, '987654321012');
      assert.equal(slip.employee.bank_name, 'HDFC Bank');

      const profileRes = await http.withBearer(empToken).get('/api/v1/ess/profile');
      assert.equal(profileRes.status, 200);
      assert.equal(profileRes.body.data.employee.client.logo_url, VALID_PNG_DATA_URI);
      assert.equal(profileRes.body.data.employee.client.brand_color, '#123456');
    });
  });
});
