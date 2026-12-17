import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { AuthContext } from './AuthContext';
import { ClientContext } from './ClientContext';
import { DEFAULT_FEATURE_FLAGS, resolveFeatures } from '../utils/features';

export const FeatureContext = createContext(null);

const BRANDING_CACHE_KEY = 'ployepe_branding_cache';

const DEFAULT_PLATFORM = {
  platform_name: 'Ploy.pe',
  platform_logo_url: null,
};

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function getCachedPlatform() {
  try {
    const raw = localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return DEFAULT_PLATFORM;
    const parsed = JSON.parse(raw);
    if (isPlainObject(parsed) && parsed.platform_name) {
      return {
        platform_name: parsed.platform_name,
        platform_logo_url: parsed.platform_logo_url || null,
      };
    }
  } catch {
    // Ignore malformed branding cache
  }
  return DEFAULT_PLATFORM;
}

export function FeatureProvider({ children }) {
  const auth = useContext(AuthContext);
  const clientCtx = useContext(ClientContext);

  const user = auth?.user || null;
  const isLoggedIn = Boolean(user);
  const selectedClient = clientCtx?.selectedClient || null;

  const [platform, setPlatform] = useState(getCachedPlatform);
  const [globalFlags, setGlobalFlags] = useState({ ...DEFAULT_FEATURE_FLAGS });
  const [clientFlags, setClientFlags] = useState({ ...DEFAULT_FEATURE_FLAGS });
  const [effectiveFlags, setEffectiveFlags] = useState({ ...DEFAULT_FEATURE_FLAGS });
  const [loading, setLoading] = useState(false);

  const updatePlatformBranding = useCallback((name, logoUrl) => {
    const nextPlatform = {
      platform_name: name,
      platform_logo_url: logoUrl || null,
    };
    setPlatform(nextPlatform);
    try {
      localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(nextPlatform));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, []);

  const fetchBranding = useCallback(async () => {
    try {
      const res = await api.get('/system/branding');
      const data = res.data?.data;
      if (isPlainObject(data) && data.platform_name) {
        updatePlatformBranding(data.platform_name, data.platform_logo_url);
      }
    } catch {
      // Keep default branding if public branding endpoint is unreachable
    }
  }, [updatePlatformBranding]);

  const fetchFeatures = useCallback(async () => {
    if (!user) {
      setGlobalFlags({ ...DEFAULT_FEATURE_FLAGS });
      setClientFlags({ ...DEFAULT_FEATURE_FLAGS });
      setEffectiveFlags({ ...DEFAULT_FEATURE_FLAGS });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const params =
        selectedClient?.id && user.role !== 'EMPLOYEE'
          ? { clientId: selectedClient.id }
          : undefined;
      const res = await api.get('/system/features', params ? { params } : undefined);
      const data = res.data?.data;

      if (isPlainObject(data) && (isPlainObject(data.effective_flags) || isPlainObject(data.global_flags))) {
        const nextGlobal = { ...DEFAULT_FEATURE_FLAGS, ...(data.global_flags || {}) };
        const nextClient = { ...DEFAULT_FEATURE_FLAGS, ...(data.client_flags || {}) };
        const nextEffective = isPlainObject(data.effective_flags)
          ? { ...DEFAULT_FEATURE_FLAGS, ...data.effective_flags }
          : resolveFeatures(nextGlobal, nextClient);

        setGlobalFlags(nextGlobal);
        setClientFlags(nextClient);
        setEffectiveFlags(nextEffective);

        if (data.platform_name) {
          updatePlatformBranding(data.platform_name, data.platform_logo_url);
        }
      }
    } catch {
      // Fall back safely to current/default flags on transient failure
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role, selectedClient?.id, updatePlatformBranding]);

  useEffect(() => {
    if (!isLoggedIn) {
      fetchBranding();
    }
  }, [isLoggedIn, fetchBranding]);

  useEffect(() => {
    fetchFeatures();
  }, [fetchFeatures]);

  const refreshFeatures = useCallback(async () => {
    await Promise.all([fetchBranding(), fetchFeatures()]);
  }, [fetchBranding, fetchFeatures]);

  const isEnabled = useCallback(
    (key) => {
      if (!key) return true;
      return effectiveFlags?.[key] !== false;
    },
    [effectiveFlags]
  );

  return (
    <FeatureContext.Provider
      value={{
        platform,
        globalFlags,
        clientFlags,
        effectiveFlags,
        isEnabled,
        refreshFeatures,
        loading,
      }}
    >
      {children}
    </FeatureContext.Provider>
  );
}

const FALLBACK_FEATURE_CONTEXT = {
  platform: DEFAULT_PLATFORM,
  globalFlags: DEFAULT_FEATURE_FLAGS,
  clientFlags: DEFAULT_FEATURE_FLAGS,
  effectiveFlags: DEFAULT_FEATURE_FLAGS,
  isEnabled: () => true,
  refreshFeatures: async () => {},
  loading: false,
};

export function useFeatures() {
  const ctx = useContext(FeatureContext);
  return ctx || FALLBACK_FEATURE_CONTEXT;
}
