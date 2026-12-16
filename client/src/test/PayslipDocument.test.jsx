import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PayslipDocument from '../components/PayslipDocument';

describe('PayslipDocument Branding & Calculations', () => {
  const baseClient = {
    name: 'Acme Industrial Ltd',
    registration_no: 'U12345DL2020PTC111222',
    pan: 'AABCA1234F',
    address: 'Plot 42, Sector 18',
    state: 'Haryana',
    logo_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    brand_color: '#1D4ED8',
    signatory_name: 'Priya Menon',
    signatory_title: 'Head of People & Payroll',
    signature_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  };

  const baseEntry = {
    employee: {
      name: 'Rohan Verma',
      roll_no: 'EMP-101',
      designation: 'Senior Engineer',
      department: 'Engineering',
      tax_regime: 'NEW',
    },
    basic_salary: 40000,
    gross_salary: 70000,
    employee_pf: 1800,
    total_deductions: 3800,
    net_pay: 66200,
    ot_hours: 5,
    ot_amount: 0,
    components: {
      included: [
        { name: 'Basic', monthly: 40000, prorated: 40000 },
        { name: 'HRA', monthly: 20000, prorated: 20000 },
        { name: 'Special Allowance', monthly: 10000, prorated: 10000 },
      ],
      professional_tax: 200,
      tds_deducted: 1800,
    },
  };

  it('renders client logo, signature, signatory details, and reads object components properly', () => {
    render(<PayslipDocument entry={baseEntry} client={baseClient} run={{ month: 11, year: 2026 }} />);

    const logoImg = screen.getByAltText('Acme Industrial Ltd Logo');
    expect(logoImg).toHaveAttribute('src', baseClient.logo_url);

    const sigImg = screen.getByAltText('Authorized Signature');
    expect(sigImg).toHaveAttribute('src', baseClient.signature_url);

    expect(screen.getByText('Priya Menon')).toBeInTheDocument();
    expect(screen.getByText('Head of People & Payroll')).toBeInTheDocument();

    // Object-level deductions from entry.components should be rendered
    expect(screen.getByText('Professional Tax (PT)')).toBeInTheDocument();
    expect(screen.getByText('Income Tax (TDS)')).toBeInTheDocument();
  });

  it('renders OT hours without hardcoded ₹60/hr when ot_amount is 0', () => {
    render(<PayslipDocument entry={baseEntry} client={baseClient} run={{ month: 11, year: 2026 }} />);

    expect(screen.getByText('5 Hours')).toBeInTheDocument();
    expect(screen.queryByText(/₹60\/hr/i)).not.toBeInTheDocument();
  });

  it('derives OT hourly rate from ot_amount / ot_hours when ot_amount > 0', () => {
    const entryWithOt = {
      ...baseEntry,
      ot_hours: 4,
      ot_amount: 1000,
    };
    render(<PayslipDocument entry={entryWithOt} client={baseClient} run={{ month: 11, year: 2026 }} />);

    expect(screen.getByText('4 Hours')).toBeInTheDocument();
    expect(screen.getByText(/\(@ ₹250\/hr\)/)).toBeInTheDocument();
  });
});
