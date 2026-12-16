'use strict';

const nodemailer = require('nodemailer');

function isEmailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_HOST.trim());
}

function createTransporter() {
  const port = Number(process.env.SMTP_PORT) || 587;
  const auth = process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
    : undefined;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure: port === 465,
    auth,
  });
}

async function sendMailSafe({ to, subject, text, html }) {
  if (!to) {
    return { sent: false, configured: isEmailConfigured(), skipped: true, reason: 'Missing recipient email' };
  }
  if (!isEmailConfigured()) {
    return { sent: false, configured: false };
  }

  try {
    const transporter = createTransporter();
    const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@ploy.pe';
    const info = await transporter.sendMail({ from, to, subject, text, html });
    return { sent: true, configured: true, messageId: info?.messageId || null };
  } catch (err) {
    return { sent: false, configured: true, error: err.message };
  }
}

/**
 * Send monthly payslip notification/summary email to an employee.
 */
async function sendPayslipEmail({ to, employeeName, clientName, periodLabel, netPay, grossSalary, totalDeductions }) {
  const formattedNet = Number(netPay || 0).toLocaleString('en-IN');
  const formattedGross = Number(grossSalary || 0).toLocaleString('en-IN');
  const formattedDed = Number(totalDeductions || 0).toLocaleString('en-IN');
  const subject = `Payslip for ${periodLabel} — ${clientName || 'Ploy.pe'}`;
  const text = [
    `Hi ${employeeName || 'Team Member'},`,
    '',
    `Your payslip for ${periodLabel} from ${clientName || 'your organization'} has been processed.`,
    `Gross Salary: INR ${formattedGross}`,
    `Total Deductions: INR ${formattedDed}`,
    `Net Pay: INR ${formattedNet}`,
    '',
    'Log in to the Employee Self-Service portal to view or download your detailed payslip.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #1f2937; max-width: 560px;">
      <h2 style="color: #0F5132;">Payslip Ready — ${periodLabel}</h2>
      <p>Hi ${employeeName || 'Team Member'},</p>
      <p>Your payroll for <strong>${periodLabel}</strong> (${clientName || 'Employer'}) has been processed:</p>
      <table style="border-collapse: collapse; width: 100%; margin: 16px 0;">
        <tr><td style="padding: 6px 0;">Gross Salary</td><td style="text-align: right;"><strong>&#8377;${formattedGross}</strong></td></tr>
        <tr><td style="padding: 6px 0;">Total Deductions</td><td style="text-align: right;">&#8377;${formattedDed}</td></tr>
        <tr style="border-top: 1px solid #e5e7eb;"><td style="padding: 8px 0;"><strong>Net Pay</strong></td><td style="text-align: right;"><strong>&#8377;${formattedNet}</strong></td></tr>
      </table>
      <p style="font-size: 12px; color: #6b7280;">Please log in to the Employee Self-Service portal to download your itemized PDF payslip.</p>
    </div>
  `;

  return sendMailSafe({ to, subject, text, html });
}

/**
 * Send approval/rejection notification email for Leave or Reimbursement requests.
 */
async function sendStatusNotificationEmail({ to, employeeName, clientName, entityType, itemSummary, status }) {
  const subject = `${entityType} ${status} — ${clientName || 'Ploy.pe'}`;
  const text = [
    `Hi ${employeeName || 'Team Member'},`,
    '',
    `Your ${entityType.toLowerCase()} (${itemSummary}) has been ${status} by ${clientName || 'HR'}.`,
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #1f2937; max-width: 560px;">
      <h3 style="color: #0F5132;">${entityType} ${status}</h3>
      <p>Hi ${employeeName || 'Team Member'},</p>
      <p>Your ${entityType.toLowerCase()} (<strong>${itemSummary}</strong>) has been marked as <strong>${status}</strong>.</p>
    </div>
  `;

  return sendMailSafe({ to, subject, text, html });
}

module.exports = {
  isEmailConfigured,
  sendPayslipEmail,
  sendStatusNotificationEmail,
};
