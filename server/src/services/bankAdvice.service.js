/**
 * Bank Transfer Advice & NEFT/RTGS/IMPS File Export Service
 *
 * Generates standard bank bulk-upload files so companies disburse directly
 * via their own Corporate NetBanking portal without relying on a 3rd-party wallet.
 */

function escapeCsv(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

function resolveTransferMode(amount, bankName) {
  if (amount >= 200000) return 'RTGS';
  if (bankName && String(bankName).toUpperCase().includes('HDFC')) return 'IFT';
  return 'NEFT';
}

/**
 * Generates Bank Advice rows and CSV text for Payroll Entries or Contractor Payouts.
 * Supported bankFormats: 'GENERIC_NEFT' | 'HDFC_ENET' | 'ICICI_CIB' | 'AXIS_CORP' | 'SBI_CMP'
 */
function generateBankAdviceExport({
  items = [],
  client = {},
  periodLabel = '',
  bankFormat = 'GENERIC_NEFT',
}) {
  const format = String(bankFormat || 'GENERIC_NEFT').toUpperCase();
  const rows = [];
  const exceptions = [];

  if (format === 'HDFC_ENET') {
    rows.push([
      'Transaction Type',
      'Beneficiary Code',
      'Beneficiary Account Number',
      'Instrument Amount',
      'Beneficiary Name',
      'Drawee Location',
      'Print Location',
      'Bene Address 1',
      'Instruction Reference Number',
      'Customer Reference Number',
      'Payment Details 1',
      'IFSC Code',
      'Beneficiary Bank Name',
      'Email ID',
    ]);
  } else if (format === 'ICICI_CIB') {
    rows.push([
      'Debit Account No',
      'Credit Account No',
      'Beneficiary Name',
      'Amount',
      'Pay Mode',
      'IFSC Code',
      'Beneficiary Bank',
      'Remarks',
      'Email',
    ]);
  } else if (format === 'AXIS_CORP') {
    rows.push([
      'Identifier',
      'Payment Mode',
      'Debit Account No',
      'Beneficiary Name',
      'Beneficiary Account No',
      'IFSC Code',
      'Amount',
      'Narration',
    ]);
  } else if (format === 'SBI_CMP') {
    rows.push([
      'Beneficiary Name',
      'Account Number',
      'IFSC Code',
      'Amount',
      'Payment Type',
      'Debit Account',
      'Remarks',
    ]);
  } else {
    rows.push([
      'S.No',
      'Employee / Vendor Code',
      'Beneficiary Name',
      'Bank Name',
      'Account Number',
      'IFSC Code',
      'Account Type',
      'Net Payable (INR)',
      'Transfer Mode',
      'Narration / Period',
      'Current Payout Status',
      'UTR Reference',
    ]);
  }

  let totalAmount = 0;
  let validCount = 0;

  items.forEach((item, index) => {
    const amount = Math.round(Number(item.net_amount || 0));
    if (amount <= 0) return;

    const missing = [];
    if (!item.bank_account_no) missing.push('Account Number');
    if (!item.bank_ifsc) missing.push('IFSC Code');

    if (missing.length > 0) {
      exceptions.push({
        code: item.code,
        name: item.name,
        amount,
        missing,
      });
    } else {
      validCount++;
    }

    totalAmount += amount;
    const narration = `${client.name || 'Payroll'} ${periodLabel} - ${item.code}`.slice(0, 40);
    const mode = resolveTransferMode(amount, item.bank_name);

    if (format === 'HDFC_ENET') {
      rows.push([
        mode === 'IFT' ? 'I' : mode === 'RTGS' ? 'R' : 'N',
        item.code,
        item.bank_account_no || 'MISSING_ACCT',
        amount,
        item.name,
        client.state || 'IN',
        '',
        client.address || '',
        `${item.code}-${index + 1}`,
        item.code,
        narration,
        item.bank_ifsc || 'MISSING_IFSC',
        item.bank_name || '',
        item.email || '',
      ]);
    } else if (format === 'ICICI_CIB') {
      rows.push([
        client.bank_account_no || '',
        item.bank_account_no || 'MISSING_ACCT',
        item.name,
        amount,
        mode,
        item.bank_ifsc || 'MISSING_IFSC',
        item.bank_name || '',
        narration,
        item.email || '',
      ]);
    } else if (format === 'AXIS_CORP') {
      rows.push([
        item.code,
        mode,
        client.bank_account_no || '',
        item.name,
        item.bank_account_no || 'MISSING_ACCT',
        item.bank_ifsc || 'MISSING_IFSC',
        amount,
        narration,
      ]);
    } else if (format === 'SBI_CMP') {
      rows.push([
        item.name,
        item.bank_account_no || 'MISSING_ACCT',
        item.bank_ifsc || 'MISSING_IFSC',
        amount,
        mode,
        client.bank_account_no || '',
        narration,
      ]);
    } else {
      rows.push([
        index + 1,
        item.code,
        item.name,
        item.bank_name || '—',
        item.bank_account_no || 'MISSING',
        item.bank_ifsc || 'MISSING',
        item.bank_account_type || 'SAVINGS',
        amount,
        mode,
        narration,
        item.payout_status || 'PENDING',
        item.utr_number || '',
      ]);
    }
  });

  const csv = rows.map((r) => r.map(escapeCsv).join(',')).join('\n');

  return {
    csv,
    summary: {
      bankFormat: format,
      totalRecords: rows.length - 1,
      validBankRecords: validCount,
      missingBankCount: exceptions.length,
      totalAmount,
      exceptions,
    },
  };
}

module.exports = { generateBankAdviceExport };
