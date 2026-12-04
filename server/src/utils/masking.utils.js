/**
 * PII & Financial Field Masking Helpers
 */

function maskAccountNumber(acct) {
  if (!acct) return null;
  const s = String(acct).trim();
  if (s.length <= 4) return 'XXXX';
  return 'X'.repeat(s.length - 4) + s.slice(-4);
}

function maskPAN(pan) {
  if (!pan) return null;
  const s = String(pan).trim();
  if (s.length < 6) return 'XXXXX';
  return s.slice(0, 2) + 'XXXXX' + s.slice(-3);
}

function sanitizeEmployeeForRole(employee, role) {
  if (!employee) return employee;
  if (role === 'VIEWER') {
    return {
      ...employee,
      pan: maskPAN(employee.pan),
      bank_account_no: maskAccountNumber(employee.bank_account_no),
      salary_histories: [],
    };
  }
  return employee;
}

module.exports = { maskAccountNumber, maskPAN, sanitizeEmployeeForRole };
