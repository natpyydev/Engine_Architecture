import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { GEAR_ORDER, Gear, REDLINE_RPM, IDLE_RPM } from '../engine/drivetrain';

export interface GearboxSectionProps {
  gear: Gear;
  engineRpm: number;
  speedKmh: number;
  shifting: boolean;
  /** Short message such as "Down-shift blocked" (shown for a moment) */
  notice: string | null;
  onShiftTo: (gear: Gear) => void;
  onShiftUp: () => void;
  onShiftDown: () => void;
}

/**
 * 6-speed manual / sequential transmission. Gear buttons and the shift buttons carry data-sfx="none"
 * because they play their own gear clunk instead of the generic UI click.
 */
export const GearboxSection: React.FC<GearboxSectionProps> = ({ gear, engineRpm, speedKmh, shifting, notice, onShiftTo, onShiftUp, onShiftDown }) => {
  const inGear = gear !== 'N';
  const rpmFrac = Math.max(0, Math.min(1, (engineRpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));
  const shiftBtn =
    'flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border border-line-strong bg-raised text-sm font-semibold text-fg-soft hover:text-fg hover:bg-raised-hover disabled:opacity-40 disabled:hover:bg-raised transition';

  return (
    <section className="px-4 py-3.5 border-b border-line" data-sfx="none">
      <div className="mb-2.5">
        <div className="text-[11px] font-bold uppercase tracking-widest text-accent">Drivetrain</div>
        <h2 className="text-sm font-bold text-fg">Transmission (6-speed)</h2>
        <p className="text-xs text-fg-muted leading-snug mt-0.5">
          In gear the wheels set the engine rpm. Shift up and the rpm drops into the next ratio; shift down and it rises.
        </p>
      </div>

      <div role="group" aria-label="Gear selector" className="grid grid-cols-7 rounded-lg overflow-hidden border border-line-strong">
        {GEAR_ORDER.map((g) => (
          <button
            key={String(g)}
            type="button"
            onClick={() => onShiftTo(g)}
            aria-pressed={gear === g}
            aria-label={g === 'N' ? 'Neutral' : `Gear ${g}`}
            className={`min-h-[44px] text-sm font-extrabold font-mono transition ${
              gear === g ? 'bg-brand text-white' : 'bg-raised text-fg-muted hover:text-fg hover:bg-raised-hover'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="flex gap-2 mt-2">
        <button type="button" onClick={onShiftDown} disabled={gear === 'N'} title="Shift down (Q)" aria-keyshortcuts="Q" className={shiftBtn}>
          <ChevronDown className="w-4 h-4" aria-hidden="true" />
          Down
          <kbd className="hidden lg:inline text-[10px] font-mono text-fg-faint border border-line-strong rounded px-1">Q</kbd>
        </button>
        <button type="button" onClick={onShiftUp} disabled={gear === 6} title="Shift up (E)" aria-keyshortcuts="E" className={shiftBtn}>
          <ChevronUp className="w-4 h-4" aria-hidden="true" />
          Up
          <kbd className="hidden lg:inline text-[10px] font-mono text-fg-faint border border-line-strong rounded px-1">E</kbd>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[13px] mt-3">
        <span className="text-fg-muted">Gear</span>
        <span className="text-right font-mono text-fg">{gear === 'N' ? 'Neutral' : `${gear}${shifting ? ' (shifting)' : ''}`}</span>
        <span className="text-fg-muted">Road speed</span>
        <span className="text-right font-mono text-fg">
          {speedKmh.toFixed(0)} km/h · {(speedKmh * 0.621371).toFixed(0)} mph
        </span>
        <span className="text-fg-muted">Engine rpm</span>
        <span className="text-right font-mono text-fg">{engineRpm.toFixed(0)}</span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-raised overflow-hidden" aria-hidden="true">
        <div className={`h-full transition-[width] duration-100 ${rpmFrac > 0.92 ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${rpmFrac * 100}%` }} />
      </div>
      <p className="text-[11px] mt-1.5 leading-snug min-h-[1.5em]" role="status" aria-live="polite">
        {notice ? (
          <span className="text-warm">{notice}</span>
        ) : (
          <span className="text-fg-muted">
            {inGear ? 'Engine speed slider = how many rpm you are asking for (throttle).' : 'Neutral: engine revs freely, wheels coast.'} Keys: Q down, E up.
          </span>
        )}
      </p>
    </section>
  );
};
