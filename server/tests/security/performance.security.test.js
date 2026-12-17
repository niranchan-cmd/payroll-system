'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { app, mockPrisma } = require('../setup');
const { createTestClient } = require('../helpers/testClient');
const { seedUser, seedClient, seedCTCStructure, seedEmployee } = require('../helpers/testFixtures');
const { invalidateSystemConfigCache } = require('../../src/config/features');

describe('Performance Optimizations — Batch Endpoints, Readiness & Caching', () => {
  const http = createTestClient(app);

  beforeEach(() => {
    mockPrisma.reset();
    invalidateSystemConfigCache();
  });

  describe('GET /api/v1/clients with embedded readiness', () => {
    it('returns readiness (is_ready, items, missing) alongside existing client fields', async () => {
      const { token } = await seedUser('ADMIN');
      const readyClient = await seedClient({ name: 'Ready Org' });
      await seedCTCStructure(readyClient.id, { status: 'ACTIVE' });

      const unreadyClient = await seedClient({
        name: 'Missing Structure Org',
        proration_rule: null,
      });

      const res = await http.withBearer(token).get('/api/v1/clients');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);

      const list = res.body.data;
      assert.equal(list.length, 2);

      const foundReady = list.find((c) => c.id === readyClient.id);
      assert.ok(foundReady);
      assert.equal(foundReady.name, 'Ready Org');
      assert.ok(foundReady._count);
      assert.equal(foundReady.readiness.is_ready, true);
      assert.deepEqual(foundReady.readiness.missing, []);
      assert.ok(Array.isArray(foundReady.readiness.items));

      const foundUnready = list.find((c) => c.id === unreadyClient.id);
      assert.ok(foundUnready);
      assert.equal(foundUnready.readiness.is_ready, false);
      assert.ok(foundUnready.readiness.missing.includes('CTC Structure Created & Active'));
      assert.ok(foundUnready.readiness.missing.includes('Proration Rule Configured'));
    });
  });

  describe('GET /api/v1/payroll-hub', () => {
    it('returns single-query summary preferring REGULAR run and computing entryCount & netPay', async () => {
      const { user, token } = await seedUser('SUPER_ADMIN');
      const clientA = await seedClient({ name: 'Alpha Payroll Org' });
      const clientB = await seedClient({ name: 'Beta Not Started Org' });

      const structA = await seedCTCStructure(clientA.id);
      const { employee: empA, salaryHistory: histA } = await seedEmployee(clientA.id, structA.id);

      // Seed a BONUS run and a REGULAR run for clientA in 2026-08
      const bonusRun = await mockPrisma.payrollRun.create({
        data: {
          client_id: clientA.id,
          month: 8,
          year: 2026,
          run_type: 'BONUS',
          run_sequence: 1,
          status: 'FINALIZED',
          run_by: user.id,
        },
      });
      await mockPrisma.payrollEntry.create({
        data: {
          payroll_run_id: bonusRun.id,
          employee_id: empA.id,
          salary_history_id: histA.id,
          total_days_in_month: 31,
          days_worked: 31,
          components_json: '[]',
          gross_salary: 10000,
          basic_salary: 5000,
          employee_pf: 0,
          employee_esi: 0,
          total_deductions: 0,
          net_pay: 10000,
          employer_pf: 0,
          employer_esi: 0,
        },
      });

      const regularRun = await mockPrisma.payrollRun.create({
        data: {
          client_id: clientA.id,
          month: 8,
          year: 2026,
          run_type: 'REGULAR',
          run_sequence: 1,
          status: 'FINALIZED',
          run_by: user.id,
        },
      });
      await mockPrisma.payrollEntry.create({
        data: {
          payroll_run_id: regularRun.id,
          employee_id: empA.id,
          salary_history_id: histA.id,
          total_days_in_month: 31,
          days_worked: 31,
          components_json: '[]',
          gross_salary: 50000,
          basic_salary: 20000,
          employee_pf: 1800,
          employee_esi: 0,
          total_deductions: 1800,
          net_pay: 48200,
          employer_pf: 1800,
          employer_esi: 0,
        },
      });

      const res = await http.withBearer(token).get('/api/v1/payroll-hub?month=8&year=2026');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.length, 2);

      const alphaRow = res.body.data.find((row) => row.client.id === clientA.id);
      assert.ok(alphaRow);
      assert.equal(alphaRow.status, 'FINALIZED');
      assert.equal(alphaRow.run.id, regularRun.id);
      assert.equal(alphaRow.entryCount, 1);
      assert.equal(alphaRow.netPay, 48200);

      const betaRow = res.body.data.find((row) => row.client.id === clientB.id);
      assert.ok(betaRow);
      assert.equal(betaRow.status, 'NOT_STARTED');
      assert.equal(betaRow.run, null);
      assert.equal(betaRow.entryCount, 0);
      assert.equal(betaRow.netPay, null);
    });

    it('enforces UserClientAccess scoping and role restrictions', async () => {
      const client1 = await seedClient({ name: 'Scoped Client 1' });
      const client2 = await seedClient({ name: 'Scoped Client 2' });
      const { user: scopedAdmin, token: scopedToken } = await seedUser('ADMIN');
      const { token: empToken } = await seedUser('EMPLOYEE');

      await mockPrisma.userClientAccess.create({
        data: { user_id: scopedAdmin.id, client_id: client1.id },
      });

      const scopedRes = await http.withBearer(scopedToken).get('/api/v1/payroll-hub?month=8&year=2026');
      assert.equal(scopedRes.status, 200);
      assert.equal(scopedRes.body.data.length, 1);
      assert.equal(scopedRes.body.data[0].client.id, client1.id);
      assert.ok(!scopedRes.body.data.some((r) => r.client.id === client2.id));

      const empRes = await http.withBearer(empToken).get('/api/v1/payroll-hub?month=8&year=2026');
      assert.equal(empRes.status, 403);

      const badMonthRes = await http.withBearer(scopedToken).get('/api/v1/payroll-hub?month=13&year=2026');
      assert.equal(badMonthRes.status, 400);
    });
  });

  describe('GET /api/v1/employees (cross-client)', () => {
    it('returns employees across allowed clients with client info, salary_histories, filters & UserClientAccess scoping', async () => {
      const client1 = await seedClient({ name: 'Org One' });
      const client2 = await seedClient({ name: 'Org Two' });
      const struct1 = await seedCTCStructure(client1.id);
      const struct2 = await seedCTCStructure(client2.id);

      const { employee: emp1 } = await seedEmployee(client1.id, struct1.id, {
        name: 'Alice One',
        annual_ctc: 900000,
      });
      await mockPrisma.employee.update({
        where: { id: emp1.id },
        data: {
          pan: 'ABCDE1234F',
          bank_account_no: '123456789012',
        },
      });
      await seedEmployee(client2.id, struct2.id, {
        name: 'Bob Two',
        status: 'INACTIVE',
      });
      await seedEmployee(client2.id, struct2.id, {
        name: 'Carol Two',
        status: 'ACTIVE',
      });

      const { token: superToken } = await seedUser('SUPER_ADMIN');
      const { user: scopedAdmin, token: scopedToken } = await seedUser('ADMIN');
      const { user: viewerUser, token: viewerToken } = await seedUser('VIEWER');

      await mockPrisma.userClientAccess.create({
        data: { user_id: scopedAdmin.id, client_id: client1.id },
      });
      await mockPrisma.userClientAccess.create({
        data: { user_id: viewerUser.id, client_id: client1.id },
      });

      // SUPER_ADMIN gets all active employees across clients
      const allActiveRes = await http.withBearer(superToken).get('/api/v1/employees');
      assert.equal(allActiveRes.status, 200);
      assert.equal(allActiveRes.body.data.length, 2);
      const alice = allActiveRes.body.data.find((e) => e.id === emp1.id);
      assert.equal(alice.client.id, client1.id);
      assert.equal(alice.client.name, 'Org One');
      assert.equal(alice.salary_histories.length, 1);
      assert.equal(Number(alice.salary_histories[0].annual_ctc), 900000);

      // status=ALL + search filter
      const searchRes = await http.withBearer(superToken).get('/api/v1/employees?status=ALL&search=Bob');
      assert.equal(searchRes.status, 200);
      assert.equal(searchRes.body.data.length, 1);
      assert.equal(searchRes.body.data[0].name, 'Bob Two');

      // Scoped ADMIN sees only assigned client's employees when clientId is omitted or 'all'
      const scopedAllRes = await http.withBearer(scopedToken).get('/api/v1/employees?clientId=all');
      assert.equal(scopedAllRes.status, 200);
      assert.equal(scopedAllRes.body.data.length, 1);
      assert.equal(scopedAllRes.body.data[0].id, emp1.id);

      // Scoped ADMIN receives 403 when querying unassigned clientId
      const forbiddenRes = await http.withBearer(scopedToken).get(`/api/v1/employees?clientId=${client2.id}`);
      assert.equal(forbiddenRes.status, 403);

      // VIEWER receives masked PII and empty salary_histories
      const viewerRes = await http.withBearer(viewerToken).get('/api/v1/employees');
      assert.equal(viewerRes.status, 200);
      assert.equal(viewerRes.body.data.length, 1);
      assert.equal(viewerRes.body.data[0].pan, 'ABXXXXX34F');
      assert.equal(viewerRes.body.data[0].bank_account_no, 'XXXXXXXX9012');
      assert.deepEqual(viewerRes.body.data[0].salary_histories, []);
    });
  });

  describe('System Cache-Control headers', () => {
    it('sets CDN Cache-Control on GET /api/v1/system/branding and no-store on GET /api/v1/system/features', async () => {
      const { token } = await seedUser('ADMIN');

      const brandingRes = await http.get('/api/v1/system/branding');
      assert.equal(brandingRes.status, 200);
      assert.equal(
        brandingRes.headers['cache-control'],
        'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
      );

      const featuresRes = await http.withBearer(token).get('/api/v1/system/features');
      assert.equal(featuresRes.status, 200);
      assert.equal(featuresRes.headers['cache-control'], 'no-store');
    });
  });
});
