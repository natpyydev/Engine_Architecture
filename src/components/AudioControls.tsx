import React from 'react';
import { Gauge, Music, MousePointerClick } from 'lucide-react';
import { AudioChannel, soundEngine } from '../audio/soundEngine';
import { useAudioSettings } from '../audio/useAudioSettings';

const CHANNELS: { id: AudioChannel; label: string; title: string; icon: React.ReactNode }[] = [
  { id: 'engine', label: 'Engine', title: 'Engine & gear sound', icon: <Gauge className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'bgm', label: 'Music', title: 'Background music (BGM)', icon: <Music className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'sfx', label: 'UI SFX', title: 'UI click & slider sounds', icon: <MousePointerClick className="w-[18px] h-[18px]" aria-hidden="true" /> },
];

/** Compact header control: three independent sound toggles (engine & gears, background music, UI clicks & sliders). */
export const AudioControls: React.FC = () => {
  const settings = useAudioSettings();
  return (
    <div role="group" aria-label="Sound" className="flex items-center rounded-lg border border-line-strong bg-raised overflow-hidden">
      {CHANNELS.map((c, i) => {
        const on = settings[c.id];
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => soundEngine.toggleChannel(c.id)}
            aria-pressed={on}
            aria-label={`${c.title}: ${on ? 'on' : 'off'}`}
            title={`${c.title}: ${on ? 'ON' : 'OFF'}`}
            className={`relative inline-flex items-center justify-center gap-1.5 h-10 min-w-9 px-2 text-xs font-semibold transition ${
              i > 0 ? 'border-l border-line-strong' : ''
            } ${on ? 'bg-accent/15 text-accent' : 'text-fg-muted hover:text-fg hover:bg-raised-hover'}`}
          >
            {c.icon}
            <span className="hidden xl:inline">{c.label}</span>
            {!on && <span aria-hidden="true" className="absolute left-1.5 right-1.5 top-1/2 h-px -rotate-45 bg-current opacity-70" />}
          </button>
        );
      })}
    </div>
  );
};
