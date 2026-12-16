import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FeatureGuard from '../components/FeatureGuard';
import BrandLogo from '../components/BrandLogo';
import { FeatureContext } from '../context/FeatureContext';
import { AuthContext } from '../context/AuthContext';
import { ThemeContext } from '../context/ThemeContext';
import { resolveFeatures, DEFAULT_FEATURE_FLAGS, FEATURE_DEFINITIONS } from '../utils/features';

describe('resolveFeatures utility', () => {
  it('defaults all canonical features to true when flags are empty', () => {
    expect(resolveFeatures()).toEqual(DEFAULT_FEATURE_FLAGS);
  });

  it('disables a feature when either global or client flag is false', () => {
    expect(resolveFeatures({ hr_operations: false }, { hr_operations: true }).hr_operations).toBe(false);
    expect(resolveFeatures({ hr_operations: true }, { hr_operations: false }).hr_operations).toBe(false);
    expect(resolveFeatures({ hr_operations: true }, { hr_operations: true }).hr_operations).toBe(true);
  });
});

describe('FeatureGuard component', () => {
  it('renders spinner while features are loading', () => {
    const featureVal = {
      platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
      effectiveFlags: DEFAULT_FEATURE_FLAGS,
      isEnabled: () => true,
      refreshFeatures: vi.fn(),
      loading: true,
    };

    const { container } = render(
      <AuthContext.Provider value={{ user: { id: 'u1', role: 'ADMIN' } }}>
        <FeatureContext.Provider value={featureVal}>
          <MemoryRouter>
            <FeatureGuard feature="hr_operations">
              <div>Protected Content</div>
            </FeatureGuard>
          </MemoryRouter>
        </FeatureContext.Provider>
      </AuthContext.Provider>
    );

    expect(container.querySelector('.spinner')).toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('renders Module Disabled notice when feature is disabled', () => {
    const featureVal = {
      platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
      effectiveFlags: { ...DEFAULT_FEATURE_FLAGS, hr_operations: false },
      isEnabled: (key) => key !== 'hr_operations',
      refreshFeatures: vi.fn(),
      loading: false,
    };

    render(
      <AuthContext.Provider value={{ user: { id: 'u1', role: 'ADMIN' } }}>
        <FeatureContext.Provider value={featureVal}>
          <MemoryRouter>
            <FeatureGuard feature="hr_operations">
              <div>Protected Content</div>
            </FeatureGuard>
          </MemoryRouter>
        </FeatureContext.Provider>
      </AuthContext.Provider>
    );

    expect(screen.getByText('Module Disabled')).toBeInTheDocument();
    expect(screen.getByText('HR Operations')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Back to Dashboard/i })).toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('offers Back to Self-Service Portal button for EMPLOYEE role', () => {
    const featureVal = {
      platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
      effectiveFlags: { ...DEFAULT_FEATURE_FLAGS, ess_portal: false },
      isEnabled: () => false,
      refreshFeatures: vi.fn(),
      loading: false,
    };

    render(
      <AuthContext.Provider value={{ user: { id: 'u2', role: 'EMPLOYEE' } }}>
        <FeatureContext.Provider value={featureVal}>
          <MemoryRouter>
            <FeatureGuard feature="ess_portal">
              <div>ESS Content</div>
            </FeatureGuard>
          </MemoryRouter>
        </FeatureContext.Provider>
      </AuthContext.Provider>
    );

    expect(screen.getByRole('button', { name: /Back to Self-Service Portal/i })).toBeInTheDocument();
  });

  it('renders children when feature is enabled', () => {
    const featureVal = {
      platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
      effectiveFlags: DEFAULT_FEATURE_FLAGS,
      isEnabled: () => true,
      refreshFeatures: vi.fn(),
      loading: false,
    };

    render(
      <AuthContext.Provider value={{ user: { id: 'u1', role: 'ADMIN' } }}>
        <FeatureContext.Provider value={featureVal}>
          <MemoryRouter>
            <FeatureGuard feature="hr_operations">
              <div>Protected HR Workspace</div>
            </FeatureGuard>
          </MemoryRouter>
        </FeatureContext.Provider>
      </AuthContext.Provider>
    );

    expect(screen.getByText('Protected HR Workspace')).toBeInTheDocument();
  });

  it('supports array of features and allows access when any listed feature is enabled', () => {
    const featureVal = {
      platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
      effectiveFlags: { ...DEFAULT_FEATURE_FLAGS, hr_operations: false, onboarding_kyc: true },
      isEnabled: (key) => key === 'onboarding_kyc',
      refreshFeatures: vi.fn(),
      loading: false,
    };

    render(
      <AuthContext.Provider value={{ user: { id: 'u1', role: 'ADMIN' } }}>
        <FeatureContext.Provider value={featureVal}>
          <MemoryRouter>
            <FeatureGuard feature={['hr_operations', 'onboarding_kyc']}>
              <div>HR & Onboarding Workspace</div>
            </FeatureGuard>
          </MemoryRouter>
        </FeatureContext.Provider>
      </AuthContext.Provider>
    );

    expect(screen.getByText('HR & Onboarding Workspace')).toBeInTheDocument();
  });

  it('shows Module Disabled when all features in an array are disabled', () => {
    const featureVal = {
      platform: { platform_name: 'Ploy.pe', platform_logo_url: null },
      effectiveFlags: { ...DEFAULT_FEATURE_FLAGS, hr_operations: false, onboarding_kyc: false },
      isEnabled: () => false,
      refreshFeatures: vi.fn(),
      loading: false,
    };

    render(
      <AuthContext.Provider value={{ user: { id: 'u1', role: 'ADMIN' } }}>
        <FeatureContext.Provider value={featureVal}>
          <MemoryRouter>
            <FeatureGuard feature={['hr_operations', 'onboarding_kyc']}>
              <div>HR & Onboarding Workspace</div>
            </FeatureGuard>
          </MemoryRouter>
        </FeatureContext.Provider>
      </AuthContext.Provider>
    );

    expect(screen.getByText('Module Disabled')).toBeInTheDocument();
    expect(screen.getByText(/HR Operations \/ KYC & Self-Onboarding Invites/)).toBeInTheDocument();
  });

  it('includes onboarding_kyc in canonical feature definitions and default flags', () => {
    expect(FEATURE_DEFINITIONS.some((f) => f.key === 'onboarding_kyc')).toBe(true);
    expect(DEFAULT_FEATURE_FLAGS.onboarding_kyc).toBe(true);
  });
});

describe('BrandLogo theme adaptation', () => {
  it('adapts to dark theme via ThemeContext when mode is auto', () => {
    const darkThemeVal = {
      theme: 'midnight',
      setTheme: vi.fn(),
      themes: [{ id: 'midnight', name: 'Executive Midnight', type: 'dark' }],
    };

    const { container } = render(
      <ThemeContext.Provider value={darkThemeVal}>
        <BrandLogo />
      </ThemeContext.Provider>
    );

    expect(screen.getByText('by NH Associates')).toHaveStyle({ color: '#CBD5E1' });
    expect(container.querySelector('path[fill="#F8FAFC"]')).toBeInTheDocument();
  });

  it('respects explicit light/dark mode overrides and falls back safely outside ThemeProvider', () => {
    document.documentElement.setAttribute('data-theme', 'slate');
    const { container, rerender } = render(<BrandLogo />);
    expect(screen.getByText('by NH Associates')).toHaveStyle({ color: '#CBD5E1' });
    expect(container.querySelector('path[fill="#F8FAFC"]')).toBeInTheDocument();

    rerender(<BrandLogo mode="light" />);
    expect(container.querySelector('path[fill="#0F2E24"]')).toBeInTheDocument();

    document.documentElement.removeAttribute('data-theme');
  });
});
