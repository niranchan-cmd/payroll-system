import { createContext, useContext, useState, useEffect } from 'react';

const THEMES = [
  {
    id: 'light',
    name: 'Swiss Clean White',
    type: 'light',
    primary: '#023326',
    bg: '#ffffff',
    surface: '#f8fafc',
  },
  {
    id: 'emerald',
    name: 'Obsidian & Emerald',
    type: 'dark',
    primary: '#059669',
    bg: '#070b0f',
    surface: '#0c1218',
  },
  {
    id: 'midnight',
    name: 'Executive Midnight',
    type: 'dark',
    primary: '#4f46e5',
    bg: '#070a14',
    surface: '#0d1324',
  },
  {
    id: 'amethyst',
    name: 'Royal Amethyst',
    type: 'dark',
    primary: '#7c3aed',
    bg: '#0b0914',
    surface: '#120f21',
  },
  {
    id: 'amber',
    name: 'Sunset Copper',
    type: 'dark',
    primary: '#d97706',
    bg: '#100c08',
    surface: '#18120c',
  },
  {
    id: 'slate',
    name: 'Nordic Slate',
    type: 'dark',
    primary: '#0891b2',
    bg: '#080e13',
    surface: '#0e171f',
  },
];

export const ThemeContext = createContext({
  theme: 'light',
  setTheme: () => {},
  themes: THEMES,
  isDefault: true,
});

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    // Default to 'light' (Swiss Clean White)
    const saved = localStorage.getItem('ployepe_theme');
    if (!saved) return 'light';
    return THEMES.some((t) => t.id === saved) ? saved : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ployepe_theme', theme);
  }, [theme]);

  const setTheme = (newTheme) => {
    setThemeState(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themes: THEMES }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
