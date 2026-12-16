import api from './api';

const opsService = {
  // Tax Declarations (Form 12BB)
  getTaxDeclarations: (clientId, fy) =>
    api.get(`/clients/${clientId}/ops/tax-declarations`, { params: fy ? { fy } : {} }),
  upsertTaxDeclaration: (clientId, data) =>
    api.post(`/clients/${clientId}/ops/tax-declarations`, data),
  reviewTaxDeclaration: (clientId, declId, status) =>
    api.patch(`/clients/${clientId}/ops/tax-declarations/${declId}/review`, { status }),

  // Employee Tax Sheet (Form 16 / Regime Optimizer)
  getEmployeeTaxSheet: (employeeId, fy) =>
    api.get(`/employees/${employeeId}/tax-sheet`, { params: fy ? { fy } : {} }),

  // Reimbursements
  getReimbursements: (clientId, status) =>
    api.get(`/clients/${clientId}/ops/reimbursements`, { params: status ? { status } : {} }),
  createReimbursement: (clientId, data) =>
    api.post(`/clients/${clientId}/ops/reimbursements`, data),
  updateReimbursementStatus: (clientId, claimId, status) =>
    api.patch(`/clients/${clientId}/ops/reimbursements/${claimId}/status`, { status }),

  // Loans & Salary Advances
  getLoans: (clientId) => api.get(`/clients/${clientId}/ops/loans`),
  createLoan: (clientId, data) => api.post(`/clients/${clientId}/ops/loans`, data),
  updateLoanStatus: (clientId, loanId, status) =>
    api.patch(`/clients/${clientId}/ops/loans/${loanId}/status`, { status }),

  // Contractors & Freelancers (194C / 194J)
  getContractors: (clientId) => api.get(`/clients/${clientId}/ops/contractors`),
  createContractor: (clientId, data) => api.post(`/clients/${clientId}/ops/contractors`, data),
  getContractorPayouts: (clientId) => api.get(`/clients/${clientId}/ops/contractor-payouts`),
  createContractorPayout: (clientId, data) => api.post(`/clients/${clientId}/ops/contractor-payouts`, data),
  updateContractorPayoutStatus: (clientId, payoutId, data) =>
    api.patch(`/clients/${clientId}/ops/contractor-payouts/${payoutId}/status`, data),
  exportContractorBankAdvice: (clientId, format = 'GENERIC_NEFT') =>
    api.get(`/clients/${clientId}/ops/contractor-payouts/bank-advice`, {
      params: { format },
      responseType: 'blob',
    }),

  // Full & Final Settlement
  getFnFSettlements: (clientId) => api.get(`/clients/${clientId}/ops/fnf`),
  calculateFnFPreview: (clientId, data) => api.post(`/clients/${clientId}/ops/fnf/calculate`, data),
  saveFnF: (clientId, data) => api.post(`/clients/${clientId}/ops/fnf`, data),
  updateFnFStatus: (clientId, fnfId, data) => api.patch(`/clients/${clientId}/ops/fnf/${fnfId}/status`, data),

  // Compliance Summary Hub & Statutory Returns
  getComplianceSummary: (clientId) => api.get(`/clients/${clientId}/ops/compliance/summary`),
  getForm24Q: (clientId, params = {}) =>
    api.get(`/clients/${clientId}/ops/compliance/form24q`, { params }),
  downloadForm24QCSV: (clientId, fy, quarter) =>
    api.get(`/clients/${clientId}/ops/compliance/form24q`, {
      params: { fy, quarter, format: 'csv' },
      responseType: 'blob',
    }),
  downloadESICReturnCSV: (clientId, params = {}) =>
    api.get(`/clients/${clientId}/ops/compliance/esic-csv`, {
      params,
      responseType: 'blob',
    }),
  downloadPTReturnCSV: (clientId, params = {}) =>
    api.get(`/clients/${clientId}/ops/compliance/pt-csv`, {
      params,
      responseType: 'blob',
    }),
  getEmployeeForm16: (clientId, employeeId, fy) =>
    api.get(`/clients/${clientId}/ops/compliance/form16/${employeeId}`, {
      params: fy ? { fy } : {},
    }),

  // Payroll Bank Advice, UTR Reconciliation & EPFO ECR
  previewBankAdvice: (clientId, runId, format = 'GENERIC_NEFT') =>
    api.get(`/clients/${clientId}/payroll/${runId}/bank-advice`, {
      params: { format, preview: 'true' },
    }),
  downloadBankAdvice: (clientId, runId, format = 'GENERIC_NEFT', markExported = true) =>
    api.get(`/clients/${clientId}/payroll/${runId}/bank-advice`, {
      params: { format, markExported: markExported ? 'true' : 'false' },
      responseType: 'blob',
    }),
  updateEntryPayouts: (clientId, runId, updates) =>
    api.post(`/clients/${clientId}/payroll/${runId}/payouts`, { updates }),
  downloadPayrollECR: (clientId, runId) =>
    api.get(`/clients/${clientId}/payroll/${runId}/ecr`, { responseType: 'blob' }),
  getStatutorySummary: (clientId, runId) =>
    api.get(`/clients/${clientId}/payroll/${runId}/statutory-summary`),
  emailPayrollPayslips: (clientId, runId) =>
    api.post(`/clients/${clientId}/payroll/${runId}/email-payslips`),

  // Employee Self-Service (ESS) Portal
  essGetProfile: () => api.get('/ess/profile'),
  essGetPayslips: () => api.get('/ess/payslips'),
  essGetTaxSheet: (fy) => api.get('/ess/tax-sheet', { params: fy ? { fy } : {} }),
  essSubmitTaxDeclaration: (data) => api.post('/ess/tax-declarations', data),
  essGetLeaves: () => api.get('/ess/leaves'),
  essSubmitLeave: (data) => api.post('/ess/leaves', data),
  essGetReimbursements: () => api.get('/ess/reimbursements'),
  essSubmitReimbursement: (data) => api.post('/ess/reimbursements', data),
  essGetPoliciesAndAssets: () => api.get('/ess/policies-assets'),
  essGetForm16: (fy) => api.get('/ess/form16', { params: fy ? { fy } : {} }),
  essGetHolidays: (year) => api.get('/ess/holidays', { params: year ? { year } : {} }),
};

export default opsService;
