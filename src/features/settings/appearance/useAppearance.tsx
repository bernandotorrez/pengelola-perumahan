import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';

export type ThemePreference = 'system' | 'light' | 'dark';
export type TextScale = 1 | 1.125 | 1.25;

export interface AppearanceSettings {
  theme: ThemePreference;
  textScale: TextScale;
}

const STORAGE_KEY = 'wk.appearance';
const DEFAULT_THEME: ThemePreference = 'light';

const VALID_THEMES = new Set<ThemePreference>(['system', 'light', 'dark']);
const VALID_SCALES = new Set<TextScale>([1, 1.125, 1.25]);

function normalizeScale(raw: unknown): TextScale {
  const num = Number(raw);
  if (num === 1.125 || num === 1.25) return num;
  return 1;
}

function normalizeTheme(raw: unknown): ThemePreference {
  if (typeof raw === 'string' && VALID_THEMES.has(raw as ThemePreference)) {
    return raw as ThemePreference;
  }
  return DEFAULT_THEME;
}

export function readStoredAppearance(): AppearanceSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { theme: DEFAULT_THEME, textScale: 1 };
    const parsed = JSON.parse(raw) as { theme?: unknown; textScale?: unknown };
    return {
      theme: normalizeTheme(parsed.theme),
      textScale: normalizeScale(parsed.textScale),
    };
  } catch {
    return { theme: DEFAULT_THEME, textScale: 1 };
  }
}

function hasStoredAppearance(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

interface AppearanceContextValue {
  theme: ThemePreference;
  textScale: TextScale;
  resolvedTheme: 'light' | 'dark';
  setTheme: (theme: ThemePreference) => void;
  setTextScale: (scale: TextScale) => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [settings, setSettings] = useState<AppearanceSettings>(() => readStoredAppearance());
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(() => getSystemTheme());
  const hydratedUserIdRef = useRef<string | null>(null);

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? systemTheme : settings.theme;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.style.setProperty('--text-scale', String(settings.textScale));
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [resolvedTheme, settings]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!userId) {
      hydratedUserIdRef.current = null;
      return;
    }
    if (hydratedUserIdRef.current === userId) {
      return;
    }
    hydratedUserIdRef.current = userId;

    if (hasStoredAppearance()) {
      return;
    }

    let cancelled = false;
    void supabase
      .from('profiles')
      .select('theme, text_scale')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        setSettings({
          theme: normalizeTheme(data.theme),
          textScale: normalizeScale(data.text_scale),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const persistRemote = useCallback(
    (next: AppearanceSettings) => {
      if (!userId) return;
      void supabase
        .from('profiles')
        .update({ theme: next.theme, text_scale: next.textScale })
        .eq('id', userId);
    },
    [userId],
  );

  const setTheme = useCallback(
    (theme: ThemePreference) => {
      const safeTheme = normalizeTheme(theme);
      setSettings((prev) => {
        const next: AppearanceSettings = { ...prev, theme: safeTheme };
        persistRemote(next);
        return next;
      });
    },
    [persistRemote],
  );

  const setTextScale = useCallback(
    (scale: TextScale) => {
      const safeScale = VALID_SCALES.has(scale) ? scale : 1;
      setSettings((prev) => {
        const next: AppearanceSettings = { ...prev, textScale: safeScale };
        persistRemote(next);
        return next;
      });
    },
    [persistRemote],
  );

  return (
    <AppearanceContext.Provider
      value={{
        theme: settings.theme,
        textScale: settings.textScale,
        resolvedTheme,
        setTheme,
        setTextScale,
      }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) {
    throw new Error('useAppearance must be used within AppearanceProvider');
  }
  return ctx;
}
