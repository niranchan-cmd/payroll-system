'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { app, mockPrisma } = require('../setup');
const { createTestClient } = require('../helpers/testClient');
const { signAccessToken } = require('../../src/utils/jwt.utils');
const { calculateProfessionalTax, calculateIncomeTax, generateEPFOEcrText } = require('../../src/services/compliance.service');
const { generateBankAdviceExport } = require('../../src/services/bankAdvice.service');

describe('Security & RazorpayX Parity — Auth Fix, RBAC, ESS Scoping & Statutory Compliance', () => {
  const client = createTestClient(app);

  const clientAId = crypto.randomUUID();
  const clientBId = crypto.randomUUID();
  const empAId = crypto.randomUUID();
  const empBId = crypto.randomUUID();
  const structAId = crypto.randomUUID();

  const adminUser = {
    id: crypto.randomUUID(),
    email: 'niranchan.official@gmail.com',
    name: 'Niranchan',
    role: 'SUPER_ADMIN',
    is_active: true,
    password: '',
  };

  const employeeUser = {
    id: crypto.randomUUID(),
    email: 'employee.self@company.com',
    name: 'Aarav Employee',
    role: 'EMPLOYEE',
    employee_id: empAId,
    is_active: true,
    password: '',
  };

  const viewerUser = {
    id: crypto.randomUUID(),
    email: 'viewer.ops@company.com',
    name: 'Viewer',
    role: 'VIEWER',
    is_active: true,
  };

  const adminToken = signAccessToken({ id: adminUser.id, email: adminUser.email, role: adminUser.role });
  const empToken = signAccessToken({
    id: employeeUser.id,
    email: employeeUser.email,
    role: employeeUser.role,
    employee_id: empAId,
  });
  const viewerToken = signAccessToken({ id: viewerUser.id, email: viewerUser.email, role: viewerUser.role });

  beforeEach(async () => {
    mockPrisma.reset();
    adminUser.password = await bcrypt.hash('Admin@123', 10);
    employeeUser.password = await bcrypt.hash('Emp@123', 10);
    await mockPrisma.user.create({ data: adminUser });
    await mockPrisma.user.create({ data: employeeUser });
    await mockPrisma.user.create({ data: viewerUser });

    await mockPrisma.client.create({
      data: {
        id: clientAId,
        name: 'Peregrine Tech',
        state: 'Maharashtra',
        proration_rule: 'CALENDAR',
        pf_on_actual: false,
        esi_auto_apply: true,
        pt_enabled: true,
        lwf_enabled: true,
        tds_enabled: true,
        payroll_cycle: 'MONTHLY',
        payroll_cutoff: 25,
        is_active: true,
      },
    });

    await mockPrisma.client.create({
      data: { id: clientBId, name: 'Foreign Tenant Ltd', is_active: true },
    });

    await mockPrisma.cTCStructure.create({
      data: {
        id: structAId,
        client_id: clientAId,
        version_name: 'V1',
        effective_from: new Date('2025-01-01'),
        status: 'ACTIVE',
        rounding_rule: 'NEAREST_RUPEE',
        remainder_comp: 'Special Allowance',
        components: {
          create: [
            { name: 'Basic', calc_type: 'PERCENT_OF_CTC', value: 40, basis: 'ANNUAL_CTC', ctc_inclusion: 'INCLUDED', is_taxable: true, display_order: 0 },
            { name: 'HRA', calc_type: 'PERCENT_OF_BASIC', value: 50, basis: 'MONTHLY_BASIC', ctc_inclusion: 'INCLUDED', is_taxable: true, display_order: 1 },
            { name: 'Special Allowance', calc_type: 'REMAINDER', value: null, basis: 'N/A', ctc_inclusion: 'INCLUDED', is_taxable: true, display_order: 2 },
          ],
        },
      },
    });

    await mockPrisma.employee.create({
      data: {
        id: empAId,
        client_id: clientAId,
        roll_no: 'EMP-101',
        name: 'Aarav Employee',
        designation: 'Senior Engineer',
        email: 'employee.self@company.com',
        start_date: new Date('2025-01-01'),
        tax_regime: 'NEW',
        pan: 'ABCDE1234F',
        uan: '100998877665',
        bank_name: 'HDFC Bank',
        bank_account_no: '50100234567890',
        bank_ifsc: 'HDFC0001234',
        status: 'ACTIVE',
      },
    });

    await mockPrisma.employeeSalaryHistory.create({
      data: {
        employee_id: empAId,
        annual_ctc: 1800000,
        structure_version_id: structAId,
        effective_from: new Date('2025-01-01'),
        change_reason: 'INITIAL_JOINING',
        created_by: adminUser.id,
      },
    });

    await mockPrisma.employee.create({
      data: {
        id: empBId,
        client_id: clientBId,
        roll_no: 'EMP-999',
        name: 'Other Tenant Staff',
        designation: 'Analyst',
        start_date: new Date('2025-01-01'),
        tax_regime: 'NEW',
        status: 'ACTIVE',
      },
    });
  });

  it('preserves dots in @gmail.com emails during login (fixes niranchan.official@gmail.com failure)', async () => {
    const res = await client.post('/api/v1/auth/login', {
      email: 'Niranchan.Official@gmail.com',
      password: 'Admin@123',
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.user.email, 'niranchan.official@gmail.com');
  });

  it('supports status=ALL in GET /clients/:clientId/employees without returning empty set', async () => {
    const res = await client.withBearer(adminToken).get(`/api/v1/clients/${clientAId}/employees?status=ALL`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].id, empAId);
  });

  it('redacts bank_account_no and PAN for VIEWER role on employee endpoints', async () => {
    const res = await client.withBearer(viewerToken).get(`/api/v1/employees/${empAId}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.employee.bank_account_no, 'XXXXXXXXXX7890');
    assert.equal(res.body.data.employee.pan, 'ABXXXXX34F');
    assert.equal(res.body.data.salaryBreakdown, null);
  });

  it('confines EMPLOYEE role strictly to /ess and blocks corporate admin/client/payroll endpoints with 403', async () => {
    const blocked1 = await client.withBearer(empToken).get('/api/v1/clients');
    assert.equal(blocked1.status, 403);

    const blocked2 = await client.withBearer(empToken).get(`/api/v1/clients/${clientAId}/payroll`);
    assert.equal(blocked2.status, 403);

    const blocked3 = await client.withBearer(empToken).get(`/api/v1/clients/${clientAId}/ops/compliance/summary`);
    assert.equal(blocked3.status, 403);

    const blocked4 = await client.withBearer(empToken).get('/api/v1/reports/pay-register');
    assert.equal(blocked4.status, 403);

    const essProfile = await client.withBearer(empToken).get('/api/v1/ess/profile');
    assert.equal(essProfile.status, 200);
    assert.equal(essProfile.body.data.employee.id, empAId);

    const essTax = await client.withBearer(empToken).get('/api/v1/ess/tax-sheet');
    assert.equal(essTax.status, 200);
    assert.ok(essTax.body.data.comparison.NEW);
  });

  it('enforces strict tenant isolation on /ops endpoints (rejects cross-client employee IDs with 404)', async () => {
    const res = await client.withBearer(adminToken).post(`/api/v1/clients/${clientAId}/ops/reimbursements`, {
      employee_id: empBId,
      category: 'TRAVEL',
      title: 'Cross-Tenant Claim',
      amount: 1500,
      expense_date: '2026-12-01',
    });
    assert.equal(res.status, 404);
  });

  it('computes Indian Professional Tax, Income Tax Sec 115BAC, EPFO ECR, and Bank Advice exports accurately', async () => {
    // PT checks
    assert.equal(calculateProfessionalTax(25000, 'Maharashtra', 1, true), 200);
    assert.equal(calculateProfessionalTax(25000, 'Maharashtra', 2, true), 300);
    assert.equal(calculateProfessionalTax(25000, 'Delhi', 1, true), 0);

    // Sec 115BAC zero tax up to 12L taxable income (12.75L gross - 75k std deduction)
    const zeroTax = calculateIncomeTax({ annualGross: 1275000, regime: 'NEW' });
    assert.equal(zeroTax.annualTax, 0);

    // Higher income TDS > 0
    const highTax = calculateIncomeTax({ annualGross: 2000000, regime: 'NEW' });
    assert.ok(highTax.annualTax > 0);
    assert.ok(highTax.monthlyTds > 0);

    // Bank advice export
    const advice = generateBankAdviceExport({
      items: [
        {
          code: 'EMP-101',
          name: 'Aarav Employee',
          bank_name: 'HDFC Bank',
          bank_account_no: '50100234567890',
          bank_ifsc: 'HDFC0001234',
          net_amount: 120000,
          payout_status: 'PENDING',
        },
      ],
      client: { name: 'Peregrine Tech', state: 'Maharashtra' },
      periodLabel: 'Dec 2026',
      bankFormat: 'HDFC_ENET',
    });
    assert.equal(advice.summary.totalRecords, 1);
    assert.equal(advice.summary.missingBankCount, 0);
    assert.match(advice.csv, /50100234567890/);

    // EPFO ECR format
    const ecr = generateEPFOEcrText([
      {
        employee: { name: 'Aarav Employee', roll_no: 'EMP-101', uan: '100998877665' },
        gross_salary: 150000,
        basic_salary: 60000,
        employee_pf: 1800,
        employer_pf: 1800,
        total_days_in_month: 31,
        days_worked: 31,
      },
    ]);
    assert.match(ecr, /^100998877665#~#AARAV EMPLOYEE#~#150000#~#60000#~#15000/);
  });

  it('allows 4 failed attempts with remaining count and locks for 10 mins only on the 5th failed attempt', async () => {
    for (let i = 1; i <= 4; i++) {
      const failRes = await client.post('/api/v1/auth/login', {
        email: employeeUser.email,
        password: 'WrongPassword!',
      });
      assert.equal(failRes.status, 401);
      assert.equal(failRes.body.attemptsRemaining, 5 - i);
    }

    const fifthRes = await client.post('/api/v1/auth/login', {
      email: employeeUser.email,
      password: 'WrongPassword!',
    });
    assert.equal(fifthRes.status, 429);
    assert.equal(fifthRes.body.locked, true);
    assert.equal(fifthRes.body.remainingMinutes, 10);
  });
});
