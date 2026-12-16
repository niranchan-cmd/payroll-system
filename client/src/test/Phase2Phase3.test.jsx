import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Form16Certificate from '../components/Form16Certificate';
import PublicOnboardingPage from '../pages/PublicOnboardingPage';
import AdminPage from '../pages/AdminPage';
import { AuthContext } from '../context/AuthContext';
import { FeatureContext } from '../context/FeatureContext';
import { DEFAULT_FEATURE_FLAGS } from '../utils/features';
import api from '../services/api';

vi.mock('../services/api');

describe('Phase 2 & Phase 3 Frontend Suites', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Form16Certificate', () => {
    it('renders Part A/B, employer logo, signature, and Sec 10(13A) HRA exemption', () => {
      const form16 = {
        financial_year: '2025-26',
        partA: {
          employer: {
            name: 'Acme Tech Pvt Ltd',
            tan: 'DELA12345B',
            pan: 'AABCA1234F',
            logo_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
            signature_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
            signatory_name: 'Priya Menon',
            signatory_title: 'VP Finance',
          },
          employee: {
            name: 'Rohan Verma',
            roll_no: 'EMP-101',
            pan: 'ABCDE1234F',
            designation: 'Senior Engineer',
          },
          quarters: [
            { quarter: 'Q1', period: 'Apr-Jun', gross_salary: 300000, tds_deducted: 15000 },
            { quarter: 'Q2', period: 'Jul-Sep', gross_salary: 300000, tds_deducted: 15000 },
            { quarter: 'Q3', period: 'Oct-Dec', gross_salary: 300000, tds_deducted: 15000 },
            { quarter: 'Q4', period: 'Jan-Mar', gross_salary: 300000, tds_deducted: 15000 },
          ],
          total_tds_deducted: 60000,
        },
        partB: {
          regime: 'OLD',
          gross_salary: 1200000,
          hra_exemption_10_13a: 180000,
          standard_deduction_16_ia: 50000,
          professional_tax_16_iii: 2400,
          chapter_6a_deductions: 175000,
          sec_80c: 150000,
          sec_80d: 25000,
          taxable_income: 792600,
          tax_on_total_income: 71020,
          rebate_87a: 0,
          health_and_education_cess: 2841,
          total_tax_payable: 73861,
          total_tax_deducted: 60000,
          balance_tax_payable: 13861,
        },
      };

      render(<Form16Certificate form16={form16} />);

      expect(screen.getByAltText('Acme Tech Pvt Ltd')).toHaveAttribute('src', form16.partA.employer.logo_url);
      expect(screen.getByAltText('Authorized Signature')).toHaveAttribute('src', form16.partA.employer.signature_url);
      expect(screen.getByText('Priya Menon')).toBeInTheDocument();
      expect(screen.getByText(/PART A — SUMMARY OF TAX DEDUCTED AT SOURCE/i)).toBeInTheDocument();
      expect(screen.getByText(/PART B — DETAILS OF SALARY PAID/i)).toBeInTheDocument();
      expect(screen.getByText('2. Less: HRA Exemption u/s 10(13A)')).toBeInTheDocument();
      expect(screen.getByText('- ₹1,80,000')).toBeInTheDocument();
      expect(screen.getByText('Rohan Verma')).toBeInTheDocument();
      expect(screen.getByText('DELA12345B')).toBeInTheDocument();
    });
  });

  describe('PublicOnboardingPage', () => {
    it('loads invite token and submits onboarding payload', async () => {
      api.get.mockResolvedValueOnce({
        data: {
          data: {
            id: 'inv-1',
            email: 'asha@example.com',
            name: 'Asha Rao',
            designation: 'Product Designer',
            department: 'Design',
            status: 'PENDING',
            expires_at: '2027-01-01T00:00:00.000Z',
            client: {
              name: 'Nova Labs',
              logo_url: null,
              brand_color: '#0F5132',
            },
          },
        },
      });
      api.post.mockResolvedValueOnce({
        data: { data: { employee: { id: 'emp-1' } } },
      });

      render(
        <MemoryRouter initialEntries={['/onboard/tok_12345678']}>
          <Routes>
            <Route path="/onboard/:token" element={<PublicOnboardingPage />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Nova Labs')).toBeInTheDocument();
      });
      expect(api.get).toHaveBeenCalledWith('/onboarding/tok_12345678');

      fireEvent.change(screen.getByPlaceholderText('ABCDE1234F'), { target: { value: 'abcde1234f' } });
      fireEvent.change(screen.getByPlaceholderText('HDFC0001234'), { target: { value: 'hdfc0001234' } });
      fireEvent.change(screen.getByPlaceholderText('1234'), { target: { value: '5678' } });

      fireEvent.click(screen.getByRole('button', { name: /Complete Self-Onboarding/i }));

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith(
          '/onboarding/tok_12345678',
          expect.objectContaining({
            name: 'Asha Rao',
            pan: 'ABCDE1234F',
            bank_ifsc: 'HDFC0001234',
            aadhaar_last4: '5678',
            tax_regime: 'NEW',
          })
        );
      });

      expect(await screen.findByText(/Welcome to Nova Labs!/i)).toBeInTheDocument();
    });

    it('renders Module Disabled notice when GET /onboarding/:token returns 403 FEATURE_DISABLED', async () => {
      api.get.mockRejectedValueOnce({
        response: {
          status: 403,
          data: {
            code: 'FEATURE_DISABLED',
            message: 'Self-onboarding & KYC is disabled by your administrator.',
          },
        },
      });

      render(
        <MemoryRouter initialEntries={['/onboard/tok_disabled']}>
          <Routes>
            <Route path="/onboard/:token" element={<PublicOnboardingPage />} />
          </Routes>
        </MemoryRouter>
      );

      expect(await screen.findByText('Module Disabled')).toBeInTheDocument();
      expect(screen.getByText(/Self-onboarding & KYC is disabled by your administrator./i)).toBeInTheDocument();
    });
  });

  describe('AdminPage Assign Clients modal', () => {
    it('dispatches PUT /admin/users/:id/clients with selected client_ids', async () => {
      api.get.mockImplementation((url) => {
        if (url === '/admin/stats') {
          return Promise.resolve({ data: { data: { totalUsers: 2, totalClients: 2 } } });
        }
        if (url === '/admin/users') {
          return Promise.resolve({
            data: {
              data: [
                {
                  id: 'u-admin',
                  name: 'Priya Admin',
                  email: 'priya@ploy.pe',
                  role: 'ADMIN',
                  is_active: true,
                  created_at: '2026-01-01',
                  assigned_client_ids: [],
                },
              ],
            },
          });
        }
        if (url === '/admin/clients-summary') {
          return Promise.resolve({
            data: {
              data: [
                { id: 'c1', name: 'Alpha Corp', state: 'Maharashtra', is_active: true, employee_count: 10 },
                { id: 'c2', name: 'Beta FinTech', state: 'Karnataka', is_active: true, employee_count: 5 },
              ],
            },
          });
        }
        if (url === '/admin/system-config') {
          return Promise.resolve({
            data: { data: { platform_name: 'Ploy.pe', feature_flags: DEFAULT_FEATURE_FLAGS } },
          });
        }
        return Promise.resolve({ data: { data: [] } });
      });

      api.put.mockResolvedValueOnce({
        data: { data: { user_id: 'u-admin', assigned_client_ids: ['c2'] } },
      });

      const authVal = {
        user: { id: 'u-super', name: 'Super Admin', email: 'super@ploy.pe', role: 'SUPER_ADMIN' },
        loading: false,
      };
      const featureVal = {
        platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
        globalFlags: DEFAULT_FEATURE_FLAGS,
        clientFlags: DEFAULT_FEATURE_FLAGS,
        effectiveFlags: DEFAULT_FEATURE_FLAGS,
        isEnabled: () => true,
        refreshFeatures: vi.fn().mockResolvedValue(),
        loading: false,
      };

      render(
        <AuthContext.Provider value={authVal}>
          <FeatureContext.Provider value={featureVal}>
            <MemoryRouter>
              <AdminPage />
            </MemoryRouter>
          </FeatureContext.Provider>
        </AuthContext.Provider>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /User Management/i })).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /User Management/i }));

      await waitFor(() => {
        expect(screen.getByText('Priya Admin')).toBeInTheDocument();
      });
      expect(screen.getByText('All Clients')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Assign Clients/i }));

      await waitFor(() => {
        expect(screen.getByText('Save Client Access')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByLabelText(/Beta FinTech/i));
      fireEvent.click(screen.getByRole('button', { name: /Save Client Access/i }));

      await waitFor(() => {
        expect(api.put).toHaveBeenCalledWith('/admin/users/u-admin/clients', {
          client_ids: ['c2'],
        });
      });

      expect(await screen.findByText('1 Client')).toBeInTheDocument();
    });
  });
});
