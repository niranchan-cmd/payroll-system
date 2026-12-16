import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminPage from '../pages/AdminPage';
import { AuthContext } from '../context/AuthContext';
import { FeatureContext } from '../context/FeatureContext';
import { DEFAULT_FEATURE_FLAGS } from '../utils/features';
import api from '../services/api';

vi.mock('../services/api');

function renderAdminPage(role = 'SUPER_ADMIN', refreshFeatures = vi.fn().mockResolvedValue()) {
  const authVal = {
    user: { id: 'u1', name: 'Test Admin', email: 'admin@ploy.pe', role },
    loading: false,
  };
  const featureVal = {
    platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
    globalFlags: DEFAULT_FEATURE_FLAGS,
    clientFlags: DEFAULT_FEATURE_FLAGS,
    effectiveFlags: DEFAULT_FEATURE_FLAGS,
    isEnabled: () => true,
    refreshFeatures,
    loading: false,
  };

  return render(
    <AuthContext.Provider value={authVal}>
      <FeatureContext.Provider value={featureVal}>
        <MemoryRouter>
          <AdminPage />
        </MemoryRouter>
      </FeatureContext.Provider>
    </AuthContext.Provider>
  );
}

describe('AdminPage Features & Branding UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === '/admin/stats') {
        return Promise.resolve({ data: { data: { totalUsers: 2, totalClients: 1 } } });
      }
      if (url === '/admin/users') {
        return Promise.resolve({ data: { data: [{ id: 'u1', name: 'Super', email: 's@ploy.pe', role: 'SUPER_ADMIN', is_active: true, created_at: '2026-01-01' }] } });
      }
      if (url === '/admin/clients-summary') {
        return Promise.resolve({
          data: {
            data: [
              {
                id: 'c1',
                name: 'Alpha Corp',
                is_active: true,
                employee_count: 10,
                active_structure: 'V1',
                payroll_runs_count: 2,
                feature_flags: { hr_operations: true, tax_claims_bank: true },
              },
            ],
          },
        });
      }
      if (url === '/admin/system-config') {
        return Promise.resolve({
          data: {
            data: {
              id: 'default',
              platform_name: 'Ploy.pe',
              platform_logo_url: null,
              feature_flags: { ...DEFAULT_FEATURE_FLAGS, bulk_import: false },
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
  });

  it('allows SUPER_ADMIN to edit global branding/flags and toggle per-client features', async () => {
    const refreshFeatures = vi.fn().mockResolvedValue();
    api.patch.mockImplementation((url, body) => {
      if (url === '/admin/system-config') {
        return Promise.resolve({
          data: {
            data: {
              platform_name: body.platform_name,
              platform_logo_url: body.platform_logo_url,
              feature_flags: body.feature_flags,
            },
          },
        });
      }
      if (url === '/admin/clients/c1/features') {
        return Promise.resolve({
          data: {
            data: {
              client: { id: 'c1', name: 'Alpha Corp', feature_flags: { hr_operations: false } },
            },
          },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    });

    renderAdminPage('SUPER_ADMIN', refreshFeatures);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Features & Branding/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Features & Branding/i }));

    await waitFor(() => {
      expect(screen.getByText('Platform Branding & Global Module Switches')).toBeInTheDocument();
      expect(screen.getByText('Per-Client Feature Controls')).toBeInTheDocument();
    });

    // onboarding_kyc toggle renders alongside other modules
    expect(screen.getByLabelText('Global KYC & Self-Onboarding Invites')).toBeInTheDocument();

    // Global disabled badge should show for bulk_import in per-client matrix
    expect(screen.getByText('Disabled Globally')).toBeInTheDocument();

    // Save global system config
    const nameInput = screen.getByPlaceholderText('Ploy.pe');
    fireEvent.change(nameInput, { target: { value: 'Acme Payroll' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Global Config/i }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith(
        '/admin/system-config',
        expect.objectContaining({ platform_name: 'Acme Payroll' })
      );
      expect(refreshFeatures).toHaveBeenCalled();
    });

    // Toggle client feature
    const clientToggle = screen.getByRole('button', { name: 'Alpha Corp HR Operations' });
    fireEvent.click(clientToggle);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/admin/clients/c1/features', {
        feature_flags: { hr_operations: false },
      });
    });
  });

  it('shows read-only lock badge on global section for ADMIN role', async () => {
    renderAdminPage('ADMIN');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Features & Branding/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Features & Branding/i }));

    await waitFor(() => {
      expect(screen.getByText(/Read-Only \(Super Admin Only\)/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Save Global Config/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Global HR Operations')).toBeDisabled();
  });
});
