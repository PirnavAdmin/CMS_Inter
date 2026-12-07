import React, { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext(null);

const readCmsTheme = () => {
  try {
    const htmlTheme = document.documentElement.getAttribute('data-theme');
    if (htmlTheme === 'dark' || htmlTheme === 'light') return htmlTheme;
    const savedTheme = localStorage.getItem('cms_theme_mode');
    if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
  } catch {
    // ignore
  }
  return 'light';
};

export const ThemeProvider = ({ children, embedded = false }) => {
  const [theme, setTheme] = useState(readCmsTheme);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    const sync = () => {
      const next = document.documentElement.getAttribute('data-theme');
      if (next === 'dark' || next === 'light') {
        setTheme(next);
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('cms_theme_mode', next);
        if (typeof document !== 'undefined') {
          document.documentElement.setAttribute('data-theme', next);
        }
      } catch {}
      return next;
    });
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, isDark: theme === 'dark', setTheme }}>
      <div
        className={`canteen-portal-root${embedded ? ' canteen-embedded' : ''}`}
        data-theme={theme}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    return { theme: 'light', isDark: false, toggleTheme: () => {}, setTheme: () => {} };
  }
  return context;
};
