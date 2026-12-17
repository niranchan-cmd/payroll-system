import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider, AuthContext } from '../context/AuthContext';
import { FeatureProvider, useFeatures } from '../context/FeatureContext';
import { ClientProvider, ClientContext, useClient } from '../context/ClientContext';
import DashboardPage from '../pages/DashboardPage';
import PayrollHubPage from '../pages/PayrollHubPage';
import GlobalEmployeesPage from '../pages/GlobalEmployeesPage';
import { DEFAULT_FEATURE_FLAGS } from '../utils/features';
import api from '../services/api';

vi.mock('../services/api');

function FeatureProbe() {
  const { platform } = useFeatures();
  return <span data-testid="platform-name">{platform.platform_name}</span>;
}

function ClientDedupProbe({ onReady }) {
  const { fetchClients } = useClient();
  return (
    <button
      onClick={() => Promise.all([fetchClients(), fetchClients()]).then(onReady)}
    >
      Trigger
    </button>
  );
}

describe('Frontend Performance Optimizations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    window.__payroll_access_token__ = null;
  });

  describe('AuthContext session restore waterfalls', () => {
    it('skips /auth/me and /auth/refresh when neither token nor user is cached', async () => {
      const Consumer = () => (
        <AuthContext.Consumer>
          {(val) => <div>{val.loading ? 'loading' : val.user ? 'user' : 'anon'}</div>}
        </AuthContext.Consumer>
      );

      render(
        <AuthProvider>
          <Consumer />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('anon')).toBeInTheDocument();
      });
      expect(api.get).not.toHaveBeenCalled();
      expect(api.post).not.toHaveBeenCalled();
    });

    it('skips /auth/me and calls /auth/refresh directly when only cachedUser exists', async () => {
      localStorage.setItem('payroll_user', JSON.stringify({ id: 'u1', name: 'Asha', role: 'ADMIN' }));
      api.post.mockResolvedValueOnce({
        data: { data: { accessToken: 'tok-new', user: { id: 'u1', name: 'Asha', role: 'ADMIN' } } },
      });

      render(
        <AuthProvider>
          <AuthContext.Consumer>
            {(val) => <div>{val.loading ? 'loading' : val.user?.name || 'anon'}</div>}
          </AuthContext.Consumer>
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText('Asha')).toBeInTheDocument();
      });
      expect(api.get).not.toHaveBeenCalled();
      expect(api.post).toHaveBeenCalledTimes(1);
      expect(api.post).toHaveBeenCalledWith('/auth/refresh');
    });
  });

  describe('FeatureContext branding cache & waterfall removal', () => {
    it('hydrates branding immediately from localStorage and skips /system/branding when logged in', async () => {
      localStorage.setItem(
        'ployepe_branding_cache',
        JSON.stringify({ platform_name: 'CachedBrand', platform_logo_url: null })
      );

      api.get.mockResolvedValueOnce({
        data: {
          data: {
            global_flags: DEFAULT_FEATURE_FLAGS,
            client_flags: DEFAULT_FEATURE_FLAGS,
            effective_flags: DEFAULT_FEATURE_FLAGS,
            platform_name: 'ServerBrand',
            platform_logo_url: null,
          },
        },
      });

      render(
        <AuthContext.Provider value={{ user: { id: 'u1', role: 'ADMIN' }, loading: false }}>
          <FeatureProvider>
            <FeatureProbe />
          </FeatureProvider>
        </AuthContext.Provider>
      );

      expect(screen.getByTestId('platform-name')).toHaveTextContent('CachedBrand');

      await waitFor(() => {
        expect(screen.getByTestId('platform-name')).toHaveTextContent('ServerBrand');
      });
      expect(api.get).not.toHaveBeenCalledWith('/system/branding');
      expect(JSON.parse(localStorage.getItem('ployepe_branding_cache')).platform_name).toBe('ServerBrand');
    });
  });

  describe('ClientContext request deduplication', () => {
    it('deduplicates concurrent fetchClients calls into a single /clients request', async () => {
      let resolveReq;
      api.get.mockImplementation(
        () => new Promise((resolve) => { resolveReq = resolve; })
      );

      const onReady = vi.fn();
      render(
        <AuthContext.Provider value={{ user: { id: 'u1', role: 'ADMIN' }, loading: false }}>
          <ClientProvider>
            <ClientDedupProbe onReady={onReady} />
          </ClientProvider>
        </AuthContext.Provider>
      );

      screen.getByText('Trigger').click();
      expect(api.get).toHaveBeenCalledTimes(1);
      expect(api.get).toHaveBeenCalledWith('/clients');

      resolveReq({ data: { data: [{ id: 'c1', name: 'Acme' }] } });

      await waitFor(() => {
        expect(onReady).toHaveBeenCalledWith([
          [{ id: 'c1', name: 'Acme' }],
          [{ id: 'c1', name: 'Acme' }],
        ]);
      });
    });
  });

  describe('Batch endpoint pages', () => {
    it('DashboardPage skips /readiness when clients include embedded readiness and falls back when missing', async () => {
      api.get.mockImplementation((url) => {
        if (url === '/clients') {
          return Promise.resolve({
            data: {
              data: [
                { id: 'c1', name: 'Ready Corp', state: 'Delhi', readiness: { is_ready: true, checks: {} } },
                { id: 'c2', name: 'Legacy Mock Corp', state: 'Karnataka' },
              ],
            },
          });
        }
        if (url === '/clients/c2/readiness') {
          return Promise.resolve({ data: { data: { is_ready: false, checks: {} } } });
        }
        return Promise.resolve({ data: { data: [] } });
      });

      render(
        <AuthContext.Provider value={{ user: { id: 'u1', name: 'Admin', role: 'ADMIN' }, loading: false }}>
          <ClientContext.Provider value={{ selectClient: vi.fn() }}>
            <MemoryRouter>
              <DashboardPage />
            </MemoryRouter>
          </ClientContext.Provider>
        </AuthContext.Provider>
      );

      await waitFor(() => {
        expect(screen.getByText('Ready Corp')).toBeInTheDocument();
        expect(screen.getByText('Legacy Mock Corp')).toBeInTheDocument();
      });

      expect(api.get).not.toHaveBeenCalledWith('/clients/c1/readiness');
      expect(api.get).toHaveBeenCalledWith('/clients/c2/readiness');
    });

    it('PayrollHubPage uses single GET /payroll-hub and clears spinner with 0 clients', async () => {
      api.get.mockResolvedValueOnce({ data: { data: [] } });

      render(
        <MemoryRouter>
          <PayrollHubPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('No client organizations found')).toBeInTheDocument();
      });

      expect(api.get).toHaveBeenCalledTimes(1);
      expect(api.get).toHaveBeenCalledWith('/payroll-hub', {
        params: expect.objectContaining({ month: expect.any(Number), year: expect.any(Number) }),
      });
    });

    it('GlobalEmployeesPage uses single GET /employees and flattens client_name', async () => {
      api.get.mockResolvedValueOnce({
        data: {
          data: [
            {
              id: 'e1',
              name: 'Priya Sharma',
              roll_no: 'EMP-01',
              client_id: 'c1',
              client: { id: 'c1', name: 'Acme Labs' },
              status: 'ACTIVE',
              tax_regime: 'NEW',
            },
          ],
        },
      });

      render(
        <ClientContext.Provider value={{ clients: [{ id: 'c1', name: 'Acme Labs' }], fetchClients: vi.fn() }}>
          <MemoryRouter>
            <GlobalEmployeesPage />
          </MemoryRouter>
        </ClientContext.Provider>
      );

      await waitFor(() => {
        expect(screen.getByText('Priya Sharma')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Acme Labs/i })).toBeInTheDocument();
      });

      expect(api.get).toHaveBeenCalledTimes(1);
      expect(api.get).toHaveBeenCalledWith('/employees', { params: undefined });
    });
  });
});
