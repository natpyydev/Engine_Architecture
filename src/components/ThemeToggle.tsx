import React from 'react';
import { Flame, Leaf, Moon, Snowflake, Sun, Thermometer } from 'lucide-react';
import { Theme, useTheme } from '../theme';

const OPTIONS: { id: Theme; label: string; icon: React.ReactNode }[] = [
  { id: 'dark', label: 'Dark', icon: <Moon className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'light', label: 'Light', icon: <Sun className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'red', label: 'Red Room', icon: <Flame className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'moss', label: 'Moss Green', icon: <Leaf className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'ultra', label: 'Ultra', icon: <Thermometer className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'christmas', label: 'Christmas', icon: <Snowflake className="w-[18px] h-[18px]" aria-hidden="true" /> },
];

/** Header switcher: Dark (default), Light, the atmospheric Red Room and the forest Moss Green theme, thermal-reactive Ultra and festive Christmas. */
export const ThemeToggle: React.FC = () => {
  const { theme, setTheme } = useTheme();
  return (
    <div role="group" aria-label="Theme" className="flex shrink-0 items-center rounded-lg border border-line-strong bg-raised overflow-hidden">
      {OPTIONS.map((o, i) => (
        <button
          key={o.id}
          type="button"
          onClick={() => setTheme(o.id)}
          aria-pressed={theme === o.id}
          aria-label={`${o.label} theme`}
          title={`${o.label} theme`}
          className={`inline-flex items-center justify-center gap-1.5 h-10 min-w-9 px-2 text-xs font-semibold transition ${
            i > 0 ? 'border-l border-line-strong' : ''
          } ${theme === o.id ? 'bg-accent/15 text-accent' : 'text-fg-muted hover:text-fg hover:bg-raised-hover'}`}
        >
          {o.icon}
          <span className="hidden 2xl:inline">{o.label}</span>
        </button>
      ))}
    </div>
  );
};
