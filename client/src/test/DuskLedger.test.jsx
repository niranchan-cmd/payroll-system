import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { AuthContext } from '../context/AuthContext';
import { ClientContext } from '../context/ClientContext';
import { FeatureContext } from '../context/FeatureContext';
import { DEFAULT_FEATURE_FLAGS } from '../utils/features';
import BrandLogo from '../components/BrandLogo';
import AppLayout from '../components/AppLayout';
import DashboardPage from '../pages/DashboardPage';
import PayrollHubPage from '../pages/PayrollHubPage';
import GlobalEmployeesPage from '../pages/GlobalEmployeesPage';
import PublicOnboardingPage from '../pages/PublicOnboardingPage';
import api from '../services/api';

vi.mock('../services/api');

function ThemeProbe() {
  const { theme, themes } = useTheme();
  return (
    <div>
      <span data-testid="active-theme">{theme}</span>
      <span data-testid="first-theme">{themes[0]?.id}</span>
      <span data-testid="has-light">{String(themes.some((t) => t.id === 'light'))}</span>
    </div>
  );
}

describe('Dusk Ledger (Variation 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('defaults ThemeProvider to dusk and preserves light theme option', () => {
    localStorage.setItem('ployepe_theme', 'invalid_theme');
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('active-theme')).toHaveTextContent('dusk');
    expect(screen.getByTestId('first-theme')).toHaveTextContent('dusk');
    expect(screen.getByTestId('has-light')).toHaveTextContent('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dusk');
  });

  it('renders BrandLogo in dark mode for dusk theme', () => {
    document.documentElement.setAttribute('data-theme', 'dusk');
    const { container } = render(<BrandLogo />);
    expect(screen.getByText('by NH Associates')).toHaveStyle({ color: '#CBD5E1' });
    expect(container.querySelector('path[fill="#F8FAFC"]')).toBeInTheDocument();
  });

  it('opens Cmd+K Quick Jump palette in AppLayout and navigates to a client', async () => {
    const selectClient = vi.fn();
    render(
      <AuthContext.Provider value={{ user: { id: 'u1', name: 'Asha', role: 'ADMIN' }, logout: vi.fn(), loading: false }}>
        <ClientContext.Provider
          value={{
            selectedClient: null,
            clearClient: vi.fn(),
            selectClient,
            clients: [{ id: 'c9', name: 'Helios Bio Pvt Ltd', state: 'Gujarat' }],
          }}
        >
          <FeatureContext.Provider
            value={{
              platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
              isEnabled: () => true,
            }}
          >
            <MemoryRouter initialEntries={['/dashboard']}>
              <Routes>
                <Route element={<AppLayout />}>
                  <Route path="/dashboard" element={<div>Dashboard View</div>} />
                  <Route path="/clients/:id" element={<div>Helios Route</div>} />
                </Route>
              </Routes>
            </MemoryRouter>
          </FeatureContext.Provider>
        </ClientContext.Provider>
      </AuthContext.Provider>
    );

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const searchInput = await screen.findByPlaceholderText(/Jump to a client entity/i);
    fireEvent.change(searchInput, { target: { value: 'Helios' } });

    const clientBtn = screen.getByRole('button', { name: /Helios Bio Pvt Ltd/i });
    fireEvent.click(clientBtn);

    expect(selectClient).toHaveBeenCalledWith(expect.objectContaining({ id: 'c9' }));
    expect(await screen.findByText('Helios Route')).toBeInTheDocument();
  });

  it('opens DashboardPage Smoked-Glass Inspector Drawer on row click with statutory details', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/clients') {
        return Promise.resolve({
          data: {
            data: [
              {
                id: 'c1',
                name: 'Vanguard Ledger Ltd',
                state: 'Maharashtra',
                pan: 'AABCV1234F',
                _count: { employees: 24 },
                readiness: {
                  is_ready: false,
                  items: [{ key: 'ctc_structure', label: 'CTC Structure Created & Active', passed: false }],
                },
              },
            ],
          },
        });
      }
      if (url === '/clients/c1') {
        return Promise.resolve({
          data: {
            data: {
              id: 'c1',
              name: 'Vanguard Ledger Ltd',
              pan: 'AABCV1234F',
              tan: 'MUMV12345B',
              pf_code: 'MH/BOM/12345',
              esic_code: '31000123450001001',
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <ClientContext.Provider value={{ selectClient: vi.fn() }}>
        <FeatureContext.Provider
          value={{
            platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
            globalFlags: DEFAULT_FEATURE_FLAGS,
            clientFlags: DEFAULT_FEATURE_FLAGS,
            effectiveFlags: DEFAULT_FEATURE_FLAGS,
            isEnabled: (k) => k !== 'hr_operations' && k !== 'onboarding_kyc',
          }}
        >
          <MemoryRouter>
            <DashboardPage />
          </MemoryRouter>
        </FeatureContext.Provider>
      </ClientContext.Provider>
    );

    const rowTitle = await screen.findByText('Vanguard Ledger Ltd');
    fireEvent.click(rowTitle);

    const inspector = await screen.findByLabelText('Client Inspector');
    expect(inspector).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('MUMV12345B')).toBeInTheDocument();
      expect(screen.getByText('MH/BOM/12345')).toBeInTheDocument();
      expect(screen.getByText('31000123450001001')).toBeInTheDocument();
    });
    expect(screen.getByText('CTC Structure Created & Active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Client Setup/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /HR Operations/i })).not.toBeInTheDocument();
  });

  it('toggles PayrollHubPage Cycle Inspector Drawer on row click', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        data: [
          {
            client: { id: 'c1', name: 'Summit FinTech', state: 'Karnataka', pan: 'AABCS1111K', payroll_cutoff: 25, _count: { employees: 12 } },
            run: { id: 'r1', total_gross_salary: 640000 },
            status: 'FINALIZED',
            entryCount: 12,
            netPay: 520000,
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <PayrollHubPage />
      </MemoryRouter>
    );

    const clientCell = await screen.findByText('Summit FinTech');
    fireEvent.click(clientCell);

    const inspector = await screen.findByLabelText('Cycle Inspector');
    expect(inspector).toBeInTheDocument();
    expect(screen.getByText('₹5,20,000')).toBeInTheDocument();
    expect(screen.getByText('25th of month')).toBeInTheDocument();
  });

  it('renders GlobalEmployeesPage filter selects without vertical text clipping', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/clients') return Promise.resolve({ data: { data: [{ id: 'c1', name: 'Peregrine' }] } });
      if (url === '/employees') return Promise.resolve({ data: { data: [] } });
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <ClientContext.Provider value={{ clients: [{ id: 'c1', name: 'Peregrine' }], selectedClient: null, selectClient: vi.fn() }}>
        <FeatureContext.Provider value={{ isEnabled: () => true }}>
          <MemoryRouter>
            <GlobalEmployeesPage />
          </MemoryRouter>
        </FeatureContext.Provider>
      </ClientContext.Provider>
    );

    const statusSelect = await screen.findByDisplayValue('Active Only');
    expect(statusSelect.style.paddingTop).toBe('0px');
    expect(statusSelect.style.paddingBottom).toBe('0px');
    expect(statusSelect.style.height).toBe('38px');
  });

  it('surfaces explicit validation details on PublicOnboardingPage when API rejects fields', async () => {
    api.get.mockResolvedValueOnce({
      data: {
        data: {
          name: 'Priya Nair',
          email: 'priya@test.in',
          designation: 'Analyst',
          client: { name: 'Alpha FinTech' },
        },
      },
    });
    api.post.mockRejectedValueOnce({
      response: {
        data: {
          message: 'Validation failed',
          errors: [{ field: 'pan_doc', message: 'pan_doc data URI must not exceed 260000 characters' }],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/onboard/tok12345678']}>
        <Routes>
          <Route path="/onboard/:token" element={<PublicOnboardingPage />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByDisplayValue('Priya Nair');
    fireEvent.click(screen.getByRole('button', { name: /Complete Self-Onboarding/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('pan_doc data URI must not exceed 260000 characters');
  });
});
