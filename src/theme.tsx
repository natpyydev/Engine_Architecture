import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Theme = 'dark' | 'light' | 'red' | 'moss' | 'ultra' | 'christmas';
export const THEMES: Theme[] = ['dark', 'light', 'red', 'moss', 'ultra', 'christmas'];

/** Ultra's live thermal stage: normal = Moss Green, caution = amber / gold, overheat = Red Room crimson. */
export type UltraStage = 'normal' | 'caution' | 'overheat';

/** The look the 3D scene, hand skeleton, P-V diagram and BGM actually render (Ultra resolves into one of these). */
export type VisualTheme = 'dark' | 'light' | 'red' | 'moss' | 'amber' | 'christmas';

/** thermalRatio = wallTempK / maxServiceTempK. */
export function ultraStageFor(thermalRatio: number): UltraStage {
  if (thermalRatio >= 1) return 'overheat';
  if (thermalRatio >= 0.75) return 'caution';
  return 'normal';
}

export function resolveVisualTheme(theme: Theme, stage: UltraStage): VisualTheme {
  if (theme !== 'ultra') return theme;
  return stage === 'overheat' ? 'red' : stage === 'caution' ? 'amber' : 'moss';
}

const STORAGE_KEY = 'physics-engine-lab-theme';
const THEME_COLOR: Record<Theme, string> = {
  dark: '#02040a',
  light: '#ffffff',
  red: '#080305',
  moss: '#06100a',
  ultra: '#06100a',
  christmas: '#070d24',
};
const ULTRA_THEME_COLOR: Record<UltraStage, string> = { normal: '#06100a', caution: '#140d03', overheat: '#080305' };

/** Dark is the default; a saved choice (if any) wins. */
function readInitialTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && (THEMES as string[]).includes(saved)) return saved as Theme;
  } catch {
    /* storage blocked: fall through to the default */
  }
  return 'dark';
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  /** Cycles through all six themes */
  toggleTheme: () => void;
  /** Live thermal stage (only meaningful while the Ultra theme is active; App keeps it updated) */
  ultraStage: UltraStage;
  setUltraStage: (stage: UltraStage) => void;
  /** What the scene / skeleton / chart / BGM render right now (Ultra -> moss / amber / red) */
  visualTheme: VisualTheme;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  setTheme: () => {},
  toggleTheme: () => {},
  ultraStage: 'normal',
  setUltraStage: () => {},
  visualTheme: 'dark',
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<Theme>(readInitialTheme);
  const [ultraStage, setUltraStage] = useState<UltraStage>('normal');

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'ultra') root.setAttribute('data-ultra', ultraStage);
    else root.removeAttribute('data-ultra');
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'ultra' ? ULTRA_THEME_COLOR[ultraStage] : THEME_COLOR[theme]);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme, ultraStage]);

  const toggleTheme = useCallback(() => setTheme((t) => THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]), []);
  const visualTheme = resolveVisualTheme(theme, ultraStage);
  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme, ultraStage, setUltraStage, visualTheme }),
    [theme, toggleTheme, ultraStage, visualTheme]
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = (): ThemeContextValue => useContext(ThemeContext);
