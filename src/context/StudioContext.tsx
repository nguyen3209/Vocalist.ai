// Global studio data context (Supabase read-only snapshot + API access token dialog).
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { DashboardSnapshot } from '../types';
import { fetchDashboardSnapshot } from '../lib/supabaseClient';
import { getApiAccessToken, setApiAccessToken } from '../lib/apiClient';

interface StudioContextValue {
  snapshot: DashboardSnapshot | null;
  loading: boolean;
  refresh: () => Promise<void>;
  hasToken: boolean;
  tokenModalOpen: boolean;
  tokenError: string | null;
  openTokenModal: (reason?: string) => void;
  closeTokenModal: () => void;
  saveToken: (token: string, remember?: boolean) => void;
  toast: { message: string; tone: 'ok' | 'err' | 'info' } | null;
  showToast: (message: string, tone?: 'ok' | 'err' | 'info') => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasToken, setHasToken] = useState(() => Boolean(getApiAccessToken()));
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'err' | 'info' } | null>(null);

  const showToast = useCallback((message: string, tone: 'ok' | 'err' | 'info' = 'info') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    const data = await fetchDashboardSnapshot();
    setSnapshot(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const saveToken = useCallback(
    (token: string, remember = true) => {
      setApiAccessToken(token, remember);
      const present = Boolean(getApiAccessToken());
      setHasToken(present);
      setTokenError(null);
      setTokenModalOpen(false);
      showToast(
        present ? 'Studio access token verified and saved.' : 'Studio access token cleared.',
        present ? 'ok' : 'info',
      );
    },
    [showToast],
  );

  const openTokenModal = useCallback((reason?: string) => {
    setTokenError(reason ?? null);
    setTokenModalOpen(true);
  }, []);

  const closeTokenModal = useCallback(() => {
    setTokenError(null);
    setTokenModalOpen(false);
  }, []);

  return (
    <StudioContext.Provider
      value={{
        snapshot,
        loading,
        refresh,
        hasToken,
        tokenModalOpen,
        tokenError,
        openTokenModal,
        closeTokenModal,
        saveToken,
        toast,
        showToast,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used within StudioProvider');
  return ctx;
}
