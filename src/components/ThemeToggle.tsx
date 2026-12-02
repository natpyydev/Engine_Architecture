import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../theme';

/** Header button that switches between the dark (default) and light theme. */
export const ThemeToggle: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const toLight = theme === 'dark';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={toLight ? 'Switch to light theme' : 'Switch to dark theme'}
      title={toLight ? 'Light theme' : 'Dark theme'}
      className="inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg border border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover transition"
    >
      {toLight ? <Sun className="w-[18px] h-[18px]" aria-hidden="true" /> : <Moon className="w-[18px] h-[18px]" aria-hidden="true" />}
      <span className="hidden sm:inline text-xs font-semibold">{toLight ? 'Light' : 'Dark'}</span>
    </button>
  );
};
