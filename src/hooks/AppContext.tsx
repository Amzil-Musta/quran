import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CompletionToast } from '../components/CompletionToast';
import { colors, lightColors, type AppPalette } from '../constants/theme';
import { getDatabase } from '../database/client';
import { getSettings, updatePreferences } from '../database/repositories/settingsRepository';
import type { ThemeMode } from '../types/common';

interface AppContextValue {
  theme: ThemeMode;
  palette: AppPalette;
  setTheme: (next: ThemeMode) => Promise<void>;
  refreshKey: number;
  notifyDataChanged: () => void;
  loadThemeFromDb: () => Promise<void>;
  showCompletionToast: (message?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const DEFAULT_COMPLETION_MESSAGE = 'تم الإنجاز بحمد الله';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('dark');
  const [refreshKey, setRefreshKey] = useState(0);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState(DEFAULT_COMPLETION_MESSAGE);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadThemeFromDb = useCallback(async () => {
    const db = await getDatabase();
    const s = await getSettings(db);
    setThemeState(s.theme);
  }, []);

  const setTheme = useCallback(async (next: ThemeMode) => {
    setThemeState(next);
    const db = await getDatabase();
    await updatePreferences(db, { theme: next });
    setRefreshKey((k) => k + 1);
  }, []);

  const notifyDataChanged = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const showCompletionToast = useCallback((message?: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message ?? DEFAULT_COMPLETION_MESSAGE);
    setToastVisible(true);
    toastTimerRef.current = setTimeout(() => {
      setToastVisible(false);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const palette = useMemo<AppPalette>(
    () => (theme === 'dark' ? colors : lightColors),
    [theme],
  );

  const value = useMemo(
    () => ({
      theme,
      palette,
      setTheme,
      refreshKey,
      notifyDataChanged,
      loadThemeFromDb,
      showCompletionToast,
    }),
    [theme, palette, setTheme, refreshKey, notifyDataChanged, loadThemeFromDb, showCompletionToast],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <CompletionToast visible={toastVisible} message={toastMessage} palette={palette} />
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
