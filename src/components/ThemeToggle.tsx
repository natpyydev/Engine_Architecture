import React from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Theme, useTheme } from '../theme';
import { HeaderPopover } from './HeaderPopover';

/** Static swatch per theme (the trigger itself uses the live accent colour, so Ultra shows its current stage). */
const OPTIONS: { id: Theme; label: string; hint?: string; swatch: string }[] = [
  { id: 'light', label: 'Light', swatch: '#e2e8f0' },
  { id: 'dark', label: 'Deep Space', swatch: '#38bdf8' },
  { id: 'red', label: 'Red Room', swatch: '#ff1e42' },
  { id: 'moss', label: 'Moss Green', swatch: '#4ade80' },
  { id: 'ultra', label: 'Ultra', hint: 'reacts to heat', swatch: 'conic-gradient(#4ade80 0 33%, #f59e0b 0 66%, #ff1e42 0)' },
  { id: 'christmas', label: 'Christmas', swatch: 'linear-gradient(135deg, #dc2626 50%, #16a34a 50%)' },
];

/** Compact "Theme" pill (live colour dot + current name) that opens a grid of all six themes. */
export const ThemeToggle: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const current = OPTIONS.find((o) => o.id === theme) ?? OPTIONS[1];
  return (
    <HeaderPopover
      label={`Theme: ${current.label}`}
      title={`Theme: ${current.label} (click to change)`}
      buttonClassName="shrink-0 text-xs font-semibold"
      panelClassName="w-[17rem]"
      trigger={(open) => (
        <>
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full shrink-0 transition-colors duration-500"
            style={{ backgroundColor: 'rgb(var(--c-accent))', boxShadow: '0 0 8px rgb(var(--c-accent) / 0.8)' }}
          />
          <span className="hidden sm:inline whitespace-nowrap">{current.label}</span>
          <ChevronDown className={`w-3.5 h-3.5 text-fg-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </>
      )}
    >
      {(close) => (
        <div role="group" aria-label="Theme" className="grid grid-cols-2 gap-1.5">
          {OPTIONS.map((o) => {
            const active = theme === o.id;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => {
                  setTheme(o.id);
                  close();
                }}
                aria-pressed={active}
                className={`flex items-center gap-2 min-h-[44px] px-2.5 rounded-lg border text-left text-xs font-semibold transition-colors ${
                  active ? 'border-accent bg-accent/15 text-accent' : 'border-line bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover'
                }`}
              >
                <span aria-hidden="true" className="w-4 h-4 rounded-full shrink-0 ring-1 ring-white/25" style={{ background: o.swatch }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{o.label}</span>
                  {o.hint && <span className="block text-[10px] font-normal text-fg-muted truncate">{o.hint}</span>}
                </span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </HeaderPopover>
  );
};
