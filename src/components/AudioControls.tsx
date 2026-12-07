import React from 'react';
import { ChevronDown, Gauge, MousePointerClick, Music, Volume2, VolumeX } from 'lucide-react';
import { AudioChannel, soundEngine } from '../audio/soundEngine';
import { useAudioSettings } from '../audio/useAudioSettings';
import { HeaderPopover } from './HeaderPopover';

const CHANNELS: { id: AudioChannel; label: string; hint: string; icon: React.ReactNode }[] = [
  { id: 'engine', label: 'Engine Sound', hint: 'V8 engine and gear shifts', icon: <Gauge className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'bgm', label: 'Music BGM', hint: 'Background music for the theme', icon: <Music className="w-[18px] h-[18px]" aria-hidden="true" /> },
  { id: 'sfx', label: 'UI SFX', hint: 'Button clicks and slider sounds', icon: <MousePointerClick className="w-[18px] h-[18px]" aria-hidden="true" /> },
];

/** Header "Audio" pill: one button that opens the three independent sound switches. */
export const AudioControls: React.FC = () => {
  const settings = useAudioSettings();
  const anyOn = CHANNELS.some((c) => settings[c.id]);
  const SpeakerIcon = anyOn ? Volume2 : VolumeX;
  return (
    <HeaderPopover
      label={`Audio: ${anyOn ? 'sound on' : 'all muted'}`}
      title="Audio: engine sound, music and UI sounds"
      buttonClassName="shrink-0 text-xs font-semibold"
      panelClassName="w-[17rem]"
      trigger={(open) => (
        <>
          <span className="relative inline-flex">
            <SpeakerIcon className={`w-[18px] h-[18px] ${anyOn ? 'text-accent' : 'text-fg-muted'}`} aria-hidden="true" />
            {anyOn && <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-accent animate-pulse motion-reduce:animate-none" />}
          </span>
          <span className="hidden sm:inline">Audio</span>
          <ChevronDown className={`w-3.5 h-3.5 text-fg-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </>
      )}
    >
      {() => (
        <div role="group" aria-label="Sound" className="space-y-1">
          {CHANNELS.map((c) => {
            const on = settings[c.id];
            return (
              <button
                key={c.id}
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => soundEngine.toggleChannel(c.id)}
                className="w-full flex items-center gap-3 min-h-[48px] px-2.5 rounded-lg text-left hover:bg-raised-hover transition-colors"
              >
                <span className={on ? 'text-accent' : 'text-fg-muted'}>{c.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-fg">{c.label}</span>
                  <span className="block text-[10px] text-fg-muted leading-snug">{c.hint}</span>
                </span>
                <span aria-hidden="true" className={`relative w-9 h-5 rounded-full shrink-0 transition-colors ${on ? 'bg-accent' : 'bg-raised-hover border border-line-strong'}`}>
                  <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${on ? 'left-[1.1rem]' : 'left-0.5'}`} />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </HeaderPopover>
  );
};
