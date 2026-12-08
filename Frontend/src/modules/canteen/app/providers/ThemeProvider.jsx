import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  useTheme as useCmsTheme,
  setTheme as setCmsTheme,
  syncUserTheme,
} from '@/hooks/useTheme.js';
import { getAuthUser } from '@/modules/auth/authStorage.js';

const ThemeContext = createContext(null);

const USER_MODE_PREFIX = 'cms_canteen_theme_mode_';

const getScopedUserKey = () => {
  const u = getAuthUser();
  const id = u?.userId ?? u?.id ?? u?.staffId ?? u?.email ?? '';
  return id ? `${USER_MODE_PREFIX}${String(id).trim()}` : '';
};

const getSystemResolvedTheme = () => {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
};

const readScopedThemeMode = (scopedKey, fallbackTheme) => {
  if (scopedKey && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(scopedKey);
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
  }
  return fallbackTheme === 'dark' ? 'dark' : 'light';
};

export const ThemeProvider = ({ children, embedded = false }) => {
  const cmsThemeState = useCmsTheme();
  const {
    theme: cmsTheme,
    palette,
    setPalette,
    customColor,
    setCustomColor,
    themePolicy,
    isThemeLocked,
  } = cmsThemeState;

  const [scopedKey, setScopedKey] = useState(() => getScopedUserKey());
  const [themeMode, setThemeModeState] = useState(() =>
    readScopedThemeMode(getScopedUserKey(), cmsTheme)
  );
  const [systemTheme, setSystemTheme] = useState(getSystemResolvedTheme);

  // Clean up legacy unscoped Canteen theme key so preferences stay isolated per user
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('cms_theme_mode');
      }
    } catch {
      // ignore
    }
  }, []);

  // Re-sync scoped preference and backend user preferences on account switch
  useEffect(() => {
    const syncAccountScope = () => {
      const nextKey = getScopedUserKey();
      setScopedKey(nextKey);
      syncUserTheme({ force: true })
        .then((prefs) => {
          const nextMode = readScopedThemeMode(nextKey, prefs?.themeMode || cmsTheme);
          setThemeModeState(nextMode);
        })
        .catch(() => {
          setThemeModeState(readScopedThemeMode(nextKey, cmsTheme));
        });
    };

    window.addEventListener('cms-auth-logout', syncAccountScope);
    window.addEventListener('cms-staff-updated', syncAccountScope);
    return () => {
      window.removeEventListener('cms-auth-logout', syncAccountScope);
      window.removeEventListener('cms-staff-updated', syncAccountScope);
    };
  }, [cmsTheme]);

  // Listen to OS color scheme changes when user selects System Default Theme
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e) => {
      const next = e.matches ? 'dark' : 'light';
      setSystemTheme(next);
      if (themeMode === 'system' && cmsTheme !== next) {
        setCmsTheme(next);
      }
    };
    setSystemTheme(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [themeMode, cmsTheme]);

  const resolvedTheme = themeMode === 'system' ? systemTheme : cmsTheme;

  useEffect(() => {
    if (themeMode === 'system' && cmsTheme !== systemTheme) {
      setCmsTheme(systemTheme);
    }
  }, [themeMode, systemTheme, cmsTheme]);

  const setTheme = useCallback(
    (nextMode) => {
      const normalized =
        nextMode === 'dark' || nextMode === 'system' ? nextMode : 'light';
      const activeKey = getScopedUserKey() || scopedKey;
      setThemeModeState(normalized);
      if (activeKey && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(activeKey, normalized);
        } catch {
          // ignore storage errors
        }
      }
      const nextVisualTheme =
        normalized === 'system' ? getSystemResolvedTheme() : normalized;
      setCmsTheme(nextVisualTheme);
    },
    [scopedKey]
  );

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  }, [resolvedTheme, setTheme]);

  const value = useMemo(
    () => ({
      theme: resolvedTheme,
      themeMode,
      setTheme,
      toggleTheme,
      isDark: resolvedTheme === 'dark',
      palette,
      setPalette,
      customColor,
      setCustomColor,
      isThemeLocked,
      themePolicy,
    }),
    [
      resolvedTheme,
      themeMode,
      setTheme,
      toggleTheme,
      palette,
      setPalette,
      customColor,
      setCustomColor,
      isThemeLocked,
      themePolicy,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>
      <div
        className={`canteen-portal-root${embedded ? ' canteen-embedded' : ''}`}
        data-theme={resolvedTheme}
        data-theme-palette={palette}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    return {
      theme: 'light',
      themeMode: 'light',
      isDark: false,
      palette: 'purple',
      customColor: '#00b4d8',
      isThemeLocked: false,
      themePolicy: null,
      toggleTheme: () => {},
      setTheme: () => {},
      setPalette: () => {},
      setCustomColor: () => {},
    };
  }
  return context;
};
