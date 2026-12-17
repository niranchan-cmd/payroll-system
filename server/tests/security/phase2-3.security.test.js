'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { app, mockPrisma } = require('../setup');
const { createTestClient } = require('../helpers/testClient');
const { signAccessToken } = require('../../src/utils/jwt.utils');
const {
  getFyDateRange,
  getRemainingFyMonths,
  calculateHraExemption,
  calculateIncomeTax,
  generateForm24QData,
  generateESICReturnCSV,
  generatePTReturnCSV,
  generateForm16Data,
} = require('../../src/services/compliance.service');
const {
  sendPayslipEmail,
  sendStatusNotificationEmail,
} = require('../../src/services/email.service');

const VALID_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('Phase 2 & Phase 3 — Indian Compliance, Off-Cycle Payroll, Holidays, KYC Onboarding, UserClientAccess & Email', () => {
  const http = createTestClient(app);

  let superAdmin;
  let restrictedAdmin;
  let empUser;
  let superToken;
  let restrictedToken;
  let empToken;
  let clientA;
  let clientB;
  let structA;
  let empA;
  let empB;

  beforeEach(async () => {
    mockPrisma.reset();
    delete process.env.SMTP_HOST;

    const pwHash = await bcrypt.hash('Test@123', 10);

    clientA = await mockPrisma.client.create({
      data: {
        id: crypto.randomUUID(),
        name: 'Alpha FinTech Pvt Ltd',
        pan: 'AABCA1234F',
        tan: 'MUMB12345C',
        pf_code: 'MHBAN12345',
        esic_code: '3100099887',
        state: 'Maharashtra',
        logo_url: VALID_PNG_DATA_URI,
        brand_color: '#0F5132',
        proration_rule: 'CALENDAR',
        pf_on_actual: false,
        esi_auto_apply: true,
        pt_enabled: true,
        lwf_enabled: false,
        tds_enabled: true,
        payroll_cycle: 'MONTHLY',
        payroll_cutoff: 25,
        is_active: true,
      },
    });

    clientB = await mockPrisma.client.create({
      data: {
        id: crypto.randomUUID(),
        name: 'Beta Logistics Ltd',
        state: 'Karnataka',
        proration_rule: 'CALENDAR',
        pf_on_actual: false,
        esi_auto_apply: true,
        is_active: true,
      },
    });

    // 50% Basic, 50% of Basic (=25% CTC) HRA, Remainder Special Allowance
    structA = await mockPrisma.cTCStructure.create({
      data: {
        id: crypto.randomUUID(),
        client_id: clientA.id,
        version_name: 'V1-50Basic',
        effective_from: new Date('2024-01-01'),
        status: 'ACTIVE',
        rounding_rule: 'NEAREST_RUPEE',
        remainder_comp: 'Special Allowance',
        components: {
          create: [
            { name: 'Basic', calc_type: 'PERCENT_OF_CTC', value: 50, basis: 'ANNUAL_CTC', ctc_inclusion: 'INCLUDED', is_taxable: true, display_order: 0 },
            { name: 'HRA', calc_type: 'PERCENT_OF_BASIC', value: 50, basis: 'MONTHLY_BASIC', ctc_inclusion: 'INCLUDED', is_taxable: true, display_order: 1 },
            { name: 'Special Allowance', calc_type: 'REMAINDER', value: null, basis: 'N/A', ctc_inclusion: 'INCLUDED', is_taxable: true, display_order: 2 },
          ],
        },
      },
    });

    empA = await mockPrisma.employee.create({
      data: {
        id: crypto.randomUUID(),
        client_id: clientA.id,
        name: 'Aarav Sharma',
        roll_no: 'ALF-001',
        designation: 'Senior Engineer',
        department: 'Engineering',
        email: 'aarav@alphafintech.in',
        start_date: new Date('2020-01-01'),
        tax_regime: 'OLD',
        pan: 'ABCDE1234F',
        uan: '100112233445',
        esic_number: '3100011122',
        bank_name: 'HDFC Bank',
        bank_account_no: '50100123456789',
        bank_ifsc: 'HDFC0001234',
        status: 'ACTIVE',
      },
    });

    empB = await mockPrisma.employee.create({
      data: {
        id: crypto.randomUUID(),
        client_id: clientB.id,
        name: 'Vikram Beta',
        roll_no: 'BET-001',
        designation: 'Ops Lead',
        email: 'vikram@betalogistics.in',
        start_date: new Date('2025-01-01'),
        tax_regime: 'NEW',
        status: 'ACTIVE',
      },
    });

    superAdmin = await mockPrisma.user.create({
      data: {
        id: crypto.randomUUID(),
        email: 'super@ploy.pe',
        name: 'Super Admin',
        role: 'SUPER_ADMIN',
        password: pwHash,
        is_active: true,
      },
    });

    restrictedAdmin = await mockPrisma.user.create({
      data: {
        id: crypto.randomUUID(),
        email: 'ops.alpha@ploy.pe',
        name: 'Alpha Ops Admin',
        role: 'ADMIN',
        password: pwHash,
        is_active: true,
      },
    });

    empUser = await mockPrisma.user.create({
      data: {
        id: crypto.randomUUID(),
        email: 'aarav@alphafintech.in',
        name: 'Aarav Sharma',
        role: 'EMPLOYEE',
        employee_id: empA.id,
        password: pwHash,
        is_active: true,
      },
    });

    await mockPrisma.employeeSalaryHistory.create({
      data: {
        id: crypto.randomUUID(),
        employee_id: empA.id,
        annual_ctc: 1800000, // 18L/yr -> 1.5L/mo -> Basic 75k/mo (9L/yr), HRA 37.5k/mo (4.5L/yr)
        structure_version_id: structA.id,
        effective_from: new Date('2025-04-01'),
        effective_to: null,
        change_reason: 'INITIAL_JOINING',
        created_by: superAdmin.id,
      },
    });

    superToken = signAccessToken({ id: superAdmin.id, email: superAdmin.email, role: superAdmin.role });
    restrictedToken = signAccessToken({ id: restrictedAdmin.id, email: restrictedAdmin.email, role: restrictedAdmin.role });
    empToken = signAccessToken({
      id: empUser.id,
      email: empUser.email,
      role: empUser.role,
      employee_id: empA.id,
    });
  });

  // ── 1. HRA Sec 10(13A) & Tax Declaration is_metro ──────────────────────────
  describe('Phase 2: Sec 10(13A) HRA Exemption & YTD Sec 192 TDS', () => {
    it('calculates Sec 10(13A) HRA exemption accurately for metro vs non-metro and integrates with calculateIncomeTax', () => {
      // Basic = 9,00,000, HRA = 4,50,000, Rent = 4,80,000
      // Rent - 10% Basic = 4,80,000 - 90,000 = 3,90,000
      // Metro (50% Basic) = 4,50,000 -> min(4.5L, 3.9L, 4.5L) = 3,90,000
      const metroEx = calculateHraExemption({
        annualBasic: 900000,
        annualHraReceived: 450000,
        annualRentPaid: 480000,
        isMetro: true,
      });
      assert.equal(metroEx, 390000);

      // Non-Metro (40% Basic) = 3,60,000 -> min(4.5L, 3.9L, 3.6L) = 3,60,000
      const nonMetroEx = calculateHraExemption({
        annualBasic: 900000,
        annualHraReceived: 450000,
        annualRentPaid: 480000,
        isMetro: false,
      });
      assert.equal(nonMetroEx, 360000);

      const taxCalc = calculateIncomeTax({
        annualGross: 1800000,
        regime: 'OLD',
        annualPt: 2500,
        annualBasic: 900000,
        annualHraReceived: 450000,
        declaration: {
          regime: 'OLD',
          sec_80c: 150000,
          hra_rent_annual: 480000,
          is_metro: false,
        },
      });
      assert.equal(taxCalc.hraExemption, 360000);
      assert.equal(taxCalc.chapter6ADeductions, 150000 + 360000);
    });

    it('computes FY date range, remaining FY months, and YTD Sec 192 TDS spread', () => {
      assert.equal(getRemainingFyMonths(2026, 4), 12);
      assert.equal(getRemainingFyMonths(2026, 12), 4);
      assert.equal(getRemainingFyMonths(2027, 1), 3);
      assert.equal(getRemainingFyMonths(2027, 3), 1);

      const rangeJan = getFyDateRange(2027, 1);
      assert.equal(rangeJan.fy, '2026-27');

      const base = calculateIncomeTax({ annualGross: 1800000, regime: 'NEW' });
      const spread = calculateIncomeTax({
        annualGross: 1800000,
        regime: 'NEW',
        ytdTdsPaid: base.annualTax - 40000,
        remainingMonths: 4,
      });
      assert.equal(spread.remainingTax, 40000);
      assert.equal(spread.monthlyTds, 10000);
    });

    it('persists is_metro on TaxDeclaration (Admin + ESS) and uses real Basic/HRA in tax-sheet', async () => {
      const essDecl = await http.withBearer(empToken).post('/api/v1/ess/tax-declarations', {
        financial_year: '2026-27',
        regime: 'OLD',
        sec_80c: 150000,
        hra_rent_annual: 480000,
        is_metro: true,
      });
      assert.equal(essDecl.status, 201);
      assert.equal(essDecl.body.data.is_metro, true);

      const sheet = await http.withBearer(superToken).get(`/api/v1/employees/${empA.id}/tax-sheet?fy=2026-27`);
      assert.equal(sheet.status, 200);
      assert.equal(sheet.body.data.comparison.OLD.hraExemption, 390000);

      // Update via admin with is_metro: false
      const admDecl = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/ops/tax-declarations`, {
        employee_id: empA.id,
        financial_year: '2026-27',
        regime: 'OLD',
        sec_80c: 150000,
        hra_rent_annual: 480000,
        is_metro: false,
      });
      assert.equal(admDecl.status, 201);
      assert.equal(admDecl.body.data.is_metro, false);

      const sheet2 = await http.withBearer(superToken).get(`/api/v1/employees/${empA.id}/tax-sheet?fy=2026-27`);
      assert.equal(sheet2.body.data.comparison.OLD.hraExemption, 360000);
    });

    it('adjusts monthly TDS in computePayroll using finalized YTD runs in the same FY', async () => {
      // Finalize April 2026 run
      const aprRun = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/run`, {
        month: 4,
        year: 2026,
      });
      assert.equal(aprRun.status, 201);
      const finApr = await http
        .withBearer(superToken)
        .post(`/api/v1/clients/${clientA.id}/payroll/${aprRun.body.data.run_id}/finalize`, {});
      assert.equal(finApr.status, 200);

      // Simulate an over-deducted TDS in April on the finalized entry, then preview May (remainingMonths=11)
      const aprEntries = await mockPrisma.payrollEntry.findMany({ where: { payroll_run_id: aprRun.body.data.run_id } });
      await mockPrisma.payrollEntry.update({
        where: { id: aprEntries[0].id },
        data: { tds_deducted: 120000 },
      });

      const mayPreview = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/preview`, {
        month: 5,
        year: 2026,
      });
      assert.equal(mayPreview.status, 200);
      const mayTds = mayPreview.body.data.preview[0].tds_deducted;
      // With 1,20,000 already paid in April, remaining monthly TDS across 11 months must be lower than normal
      assert.ok(mayTds < aprEntries[0].tds_deducted);
    });
  });

  // ── 2. Off-Cycle Payroll Runs & Real Basic Gratuity ────────────────────────
  describe('Phase 2: Off-Cycle Payroll Runs (BONUS/ARREARS/FNF) & Real Basic Gratuity', () => {
    it('supports REGULAR and BONUS runs in the same month without unique constraint collisions', async () => {
      const regRun = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/run`, {
        month: 6,
        year: 2026,
        run_type: 'REGULAR',
      });
      assert.equal(regRun.status, 201);
      assert.equal(regRun.body.data.run_type, 'REGULAR');

      await http
        .withBearer(superToken)
        .post(`/api/v1/clients/${clientA.id}/payroll/${regRun.body.data.run_id}/finalize`, {});

      // Now run an off-cycle BONUS run in the same month/year
      const bonusPreview = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/preview`, {
        month: 6,
        year: 2026,
        run_type: 'BONUS',
        run_sequence: 1,
        bonusOverrides: { [empA.id]: 100000 },
      });
      assert.equal(bonusPreview.status, 200);
      assert.equal(bonusPreview.body.data.run_type, 'BONUS');
      assert.equal(bonusPreview.body.data.preview[0].gross_salary, 100000);
      assert.equal(bonusPreview.body.data.preview[0].basic_salary, 0);
      assert.equal(bonusPreview.body.data.preview[0].employee_pf, 0);
      assert.ok(bonusPreview.body.data.preview[0].tds_deducted > 0);

      const bonusRun = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/run`, {
        month: 6,
        year: 2026,
        run_type: 'BONUS',
        run_sequence: 1,
        bonusOverrides: { [empA.id]: 100000 },
      });
      assert.equal(bonusRun.status, 201);
      assert.equal(bonusRun.body.data.run_type, 'BONUS');
    });

    it('uses actual Basic from CTCStructure in calculateFnFPreview instead of hardcoded 40%', async () => {
      // empA started 2020-01-01, CTC 18L/yr -> monthlyCTC = 150,000, actual Basic (50%) = 75,000
      // Gratuity for 6 years on 75,000 basic = round((75000 * 15 * 6) / 26) = 259,615
      // (vs 40% approx = 60,000 -> 207,692)
      const res = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/ops/fnf/calculate`, {
        employee_id: empA.id,
        last_working_day: '2026-01-15',
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.gratuity_amount, Math.round((75000 * 15 * 6) / 26));
    });
  });

  // ── 3. Statutory Return Generators & Compliance Endpoints ──────────────────
  describe('Phase 2: Form 24Q, ESIC Return, PT Return & Form 16', () => {
    it('generates Form 24Q, ESIC CSV, PT CSV, and Form 16 (Admin + ESS)', async () => {
      // Create an ESI-eligible employee too (gross <= 21,000)
      const empEsi = await mockPrisma.employee.create({
        data: {
          id: crypto.randomUUID(),
          client_id: clientA.id,
          name: 'Neha Support',
          roll_no: 'ALF-002',
          designation: 'Associate',
          start_date: new Date('2025-01-01'),
          tax_regime: 'NEW',
          esic_number: '3100088990',
          status: 'ACTIVE',
        },
      });
      await mockPrisma.employeeSalaryHistory.create({
        data: {
          id: crypto.randomUUID(),
          employee_id: empEsi.id,
          annual_ctc: 216000, // 18,000/mo -> ESI applies
          structure_version_id: structA.id,
          effective_from: new Date('2025-04-01'),
          created_by: superAdmin.id,
        },
      });

      const runRes = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/run`, {
        month: 4,
        year: 2026,
      });
      assert.equal(runRes.status, 201);
      const runId = runRes.body.data.run_id;
      await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/${runId}/finalize`, {});

      // Form 24Q JSON & CSV
      const f24Json = await http
        .withBearer(superToken)
        .get(`/api/v1/clients/${clientA.id}/ops/compliance/form24q?fy=2026-27&quarter=Q1`);
      assert.equal(f24Json.status, 200);
      assert.equal(f24Json.body.data.quarter, 'Q1');
      assert.ok(f24Json.body.data.rows.length >= 1);

      const f24Csv = await http
        .withBearer(superToken)
        .get(`/api/v1/clients/${clientA.id}/ops/compliance/form24q?fy=2026-27&quarter=Q1&format=csv`);
      assert.equal(f24Csv.status, 200);
      assert.ok(String(f24Csv.headers['content-type']).includes('text/csv'));
      assert.ok(f24Csv.body.includes('MUMB12345C'));

      // ESIC CSV
      const esicRes = await http
        .withBearer(superToken)
        .get(`/api/v1/clients/${clientA.id}/ops/compliance/esic-csv?runId=${runId}`);
      assert.equal(esicRes.status, 200);
      assert.ok(esicRes.body.includes('3100088990'));

      // PT CSV
      const ptRes = await http
        .withBearer(superToken)
        .get(`/api/v1/clients/${clientA.id}/ops/compliance/pt-csv?month=4&year=2026`);
      assert.equal(ptRes.status, 200);
      assert.ok(ptRes.body.includes('Maharashtra'));
      assert.ok(ptRes.body.includes('ALF-001'));

      // Form 16 Admin & ESS
      const f16Admin = await http
        .withBearer(superToken)
        .get(`/api/v1/clients/${clientA.id}/ops/compliance/form16/${empA.id}?fy=2026-27`);
      assert.equal(f16Admin.status, 200);
      assert.equal(f16Admin.body.data.partA.employer.tan, 'MUMB12345C');
      assert.equal(f16Admin.body.data.partA.employee.pan, 'ABCDE1234F');
      assert.equal(f16Admin.body.data.partA.quarters.length, 4);
      assert.ok(f16Admin.body.data.partB.gross_salary > 0);

      const f16Ess = await http.withBearer(empToken).get('/api/v1/ess/form16?fy=2026-27');
      assert.equal(f16Ess.status, 200);
      assert.equal(f16Ess.body.data.partA.employee.id, empA.id);

      // Direct unit checks on generators
      const direct24Q = generateForm24QData({ client: clientA, runs: [], quarter: 'Q2', fy: '2026-27' });
      assert.equal(direct24Q.rows.length, 0);
      assert.ok(generateESICReturnCSV({ client: clientA, entries: [], month: 4, year: 2026 }).includes('ESIC Code'));
      assert.ok(generatePTReturnCSV({ client: clientA, entries: [], month: 4, year: 2026 }).includes('Professional Tax'));
      const directF16 = generateForm16Data({ client: clientA, employee: empA, fy: '2026-27', runs: [] });
      assert.equal(directF16.partB.gross_salary, 0);
    });
  });

  // ── 4. Holiday Calendar ────────────────────────────────────────────────────
  describe('Phase 3: Holiday Calendar (HR + ESS)', () => {
    it('seeds Indian holidays idempotently, creates/deletes custom holidays, and exposes them via ESS', async () => {
      const seed1 = await http
        .withBearer(superToken)
        .post(`/api/v1/clients/${clientA.id}/hr/holidays/seed-india`, { year: 2026 });
      assert.equal(seed1.status, 201);
      assert.equal(seed1.body.data.length, 8);

      // Re-seeding same year should not duplicate
      const seed2 = await http
        .withBearer(superToken)
        .post(`/api/v1/clients/${clientA.id}/hr/holidays/seed-india`, { year: 2026 });
      assert.equal(seed2.body.data.length, 8);

      const custom = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/hr/holidays`, {
        name: 'Founders Day',
        date: '2026-09-15',
        type: 'COMPANY',
      });
      assert.equal(custom.status, 201);

      const essHolidays = await http.withBearer(empToken).get('/api/v1/ess/holidays?year=2026');
      assert.equal(essHolidays.status, 200);
      assert.equal(essHolidays.body.data.length, 9);

      const del = await http
        .withBearer(superToken)
        .delete(`/api/v1/clients/${clientA.id}/hr/holidays/${custom.body.data.id}`);
      assert.equal(del.status, 200);

      const hrList = await http.withBearer(superToken).get(`/api/v1/clients/${clientA.id}/hr/holidays?year=2026`);
      assert.equal(hrList.body.data.length, 8);
    });
  });

  // ── 5. Self-Onboarding & KYC Portal ────────────────────────────────────────
  describe('Phase 3: Self-Onboarding Invites & KYC Document Submission', () => {
    it('creates invite, serves safe public metadata, validates & creates employee + salary + KYC docs, and expires token', async () => {
      const createInv = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/hr/onboarding-invites`, {
        email: 'new.joiner@alphafintech.in',
        name: 'Priya Nair',
        designation: 'Product Designer',
        department: 'Design',
        annual_ctc: 1200000,
        structure_version_id: structA.id,
      });
      assert.equal(createInv.status, 201);
      const { token, id: inviteId } = createInv.body.data;
      assert.ok(token);

      // Public GET /:token hides annual_ctc & client_id, includes branding
      const pubGet = await http.get(`/api/v1/onboarding/${token}`);
      assert.equal(pubGet.status, 200);
      assert.equal(pubGet.body.data.name, 'Priya Nair');
      assert.equal(pubGet.body.data.client.name, 'Alpha FinTech Pvt Ltd');
      assert.equal(pubGet.body.data.annual_ctc, undefined);

      // Reject XSS SVG data URI and >260k chars data URI in KYC doc
      const badDoc = await http.post(`/api/onboarding/${token}`, {
        pan: 'ABCDE9999K',
        bank_ifsc: 'HDFC0001234',
        pan_doc: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      });
      assert.equal(badDoc.status, 400);

      const oversizedDoc = await http.post(`/api/onboarding/${token}`, {
        pan: 'ABCDE9999K',
        pan_doc: `data:image/webp;base64,${'A'.repeat(260010)}`,
      });
      assert.equal(oversizedDoc.status, 400);
      assert.match(oversizedDoc.body.errors?.[0]?.message || '', /260000/);

      // Accept compressed data URI up to 240k chars (e.g. ~180KB decoded KYC photo)
      const largeValidUri = `data:image/webp;base64,${'A'.repeat(220000)}`;

      // Valid submission
      const submitRes = await http.post(`/api/onboarding/${token}`, {
        pan: 'abcde9999k',
        uan: '100556677889',
        aadhaar_last4: '4321',
        bank_name: 'HDFC Bank',
        bank_account_no: '50100987654321',
        bank_ifsc: 'hdfc0001234',
        tax_regime: 'NEW',
        pan_doc: largeValidUri,
        aadhaar_doc: VALID_PNG_DATA_URI,
      });
      assert.equal(submitRes.status, 201);
      assert.equal(submitRes.body.data.status, 'COMPLETED');
      assert.equal(submitRes.body.data.documents_uploaded, 2);

      const newEmpId = submitRes.body.data.employee_id;
      const createdEmp = await mockPrisma.employee.findUnique({ where: { id: newEmpId } });
      assert.equal(createdEmp.pan, 'ABCDE9999K');
      assert.equal(createdEmp.bank_ifsc, 'HDFC0001234');

      const docs = await mockPrisma.employeeDocument.findMany({ where: { employee_id: newEmpId } });
      assert.equal(docs.length, 2);
      assert.equal(docs[0].verification_status, 'PENDING');

      const hist = await mockPrisma.employeeSalaryHistory.findFirst({ where: { employee_id: newEmpId } });
      assert.equal(Number(hist.annual_ctc), 1200000);

      // Re-using completed token returns 410 Gone
      const reused = await http.get(`/api/v1/onboarding/${token}`);
      assert.equal(reused.status, 410);

      // Revoke test on a fresh invite
      const inv2 = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/hr/onboarding-invites`, {
        email: 'revoked@alphafintech.in',
        name: 'Revoked User',
        designation: 'Intern',
      });
      const rev = await http
        .withBearer(superToken)
        .patch(`/api/v1/clients/${clientA.id}/hr/onboarding-invites/${inv2.body.data.id}/revoke`, {});
      assert.equal(rev.status, 200);
      assert.equal(rev.body.data.status, 'REVOKED');

      const revGet = await http.get(`/api/v1/onboarding/${inv2.body.data.token}`);
      assert.equal(revGet.status, 410);
      assert.ok(inviteId);
    });
  });

  // ── 6. Multi-Tenant Access Isolation (UserClientAccess) ────────────────────
  describe('Phase 3: Multi-Tenant UserClientAccess Isolation', () => {
    it('enforces client-scoped access when UserClientAccess rows exist while keeping 0-row admins & SUPER_ADMIN unrestricted', async () => {
      // Initially restrictedAdmin has 0 rows -> unrestricted (backward compatible)
      const listBefore = await http.withBearer(restrictedToken).get('/api/v1/clients');
      assert.equal(listBefore.status, 200);
      assert.equal(listBefore.body.data.length, 2);

      // Assign ONLY clientA to restrictedAdmin
      const assignRes = await http
        .withBearer(superToken)
        .put(`/api/v1/admin/users/${restrictedAdmin.id}/clients`, { client_ids: [clientA.id] });
      assert.equal(assignRes.status, 200);
      assert.deepEqual(assignRes.body.data.assigned_client_ids, [clientA.id]);

      // GET /admin/users reflects assigned_client_ids
      const usersRes = await http.withBearer(superToken).get('/api/v1/admin/users');
      const found = usersRes.body.data.find((u) => u.id === restrictedAdmin.id);
      assert.deepEqual(found.assigned_client_ids, [clientA.id]);

      // Restricted admin only sees clientA in listClients
      const listAfter = await http.withBearer(restrictedToken).get('/api/v1/clients');
      assert.equal(listAfter.status, 200);
      assert.equal(listAfter.body.data.length, 1);
      assert.equal(listAfter.body.data[0].id, clientA.id);

      // Client A endpoints succeed; Client B endpoints return 403
      assert.equal((await http.withBearer(restrictedToken).get(`/api/v1/clients/${clientA.id}`)).status, 200);
      assert.equal((await http.withBearer(restrictedToken).get(`/api/v1/clients/${clientB.id}`)).status, 403);
      assert.equal((await http.withBearer(restrictedToken).get(`/api/v1/clients/${clientB.id}/employees`)).status, 403);
      assert.equal((await http.withBearer(restrictedToken).get(`/api/v1/employees/${empB.id}`)).status, 403);
      assert.equal((await http.withBearer(restrictedToken).get(`/api/v1/clients/${clientB.id}/payroll`)).status, 403);
      assert.equal((await http.withBearer(restrictedToken).get(`/api/v1/clients/${clientB.id}/hr/overview`)).status, 403);
      assert.equal((await http.withBearer(restrictedToken).get(`/api/v1/clients/${clientB.id}/ops/reimbursements`)).status, 403);
      assert.equal(
        (await http.withBearer(restrictedToken).get(`/api/v1/reports/pay-register?clientId=${clientB.id}`)).status,
        403
      );

      // SUPER_ADMIN remains unrestricted
      const superList = await http.withBearer(superToken).get('/api/v1/clients');
      assert.equal(superList.body.data.length, 2);
    });
  });

  // ── 7. Outbound Email Delivery ─────────────────────────────────────────────
  describe('Phase 3: Outbound Email Delivery (Safe Unconfigured Fallback & Payslip Dispatch)', () => {
    it('returns { sent: false, configured: false } safely when SMTP is not configured and handles payslip/status triggers', async () => {
      const r1 = await sendPayslipEmail({
        to: 'aarav@alphafintech.in',
        employeeName: 'Aarav',
        clientName: 'Alpha FinTech',
        periodLabel: 'April 2026',
        netPay: 120000,
      });
      assert.deepEqual(r1, { sent: false, configured: false });

      const r2 = await sendStatusNotificationEmail({
        to: 'aarav@alphafintech.in',
        employeeName: 'Aarav',
        clientName: 'Alpha FinTech',
        entityType: 'Leave Request',
        itemSummary: 'CASUAL (2 days)',
        status: 'APPROVED',
      });
      assert.deepEqual(r2, { sent: false, configured: false });

      // Dispatch payslip emails endpoint
      const runRes = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/payroll/run`, {
        month: 7,
        year: 2026,
      });
      const emailRes = await http
        .withBearer(superToken)
        .post(`/api/v1/clients/${clientA.id}/payroll/${runRes.body.data.run_id}/email-payslips`, {});
      assert.equal(emailRes.status, 200);
      assert.equal(emailRes.body.data.configured, false);
      assert.equal(emailRes.body.data.sent, 0);
      assert.equal(emailRes.body.data.skipped, 1);

      // Leave approval with unconfigured SMTP does not fail
      const lv = await http.withBearer(superToken).post(`/api/v1/clients/${clientA.id}/hr/leaves/requests`, {
        employee_id: empA.id,
        leave_type: 'CASUAL',
        start_date: '2026-08-10',
        end_date: '2026-08-11',
        total_days: 2,
        reason: 'Personal',
      });
      const lvApprove = await http
        .withBearer(superToken)
        .patch(`/api/v1/clients/${clientA.id}/hr/leaves/requests/${lv.body.data.id}/status`, { status: 'APPROVED' });
      assert.equal(lvApprove.status, 200);
    });
  });
});
