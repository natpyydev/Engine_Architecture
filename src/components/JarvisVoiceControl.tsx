import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { JarvisCommand, JarvisListener, VoiceModelStatus, isVoiceCommandSupported, parseJarvisCommand, sayJarvis, subscribeVoiceModel } from '../voice/jarvisCommands';

const HUD_MS = 2500;
const ERROR_MS = 4500;

interface HudEvent {
  id: number;
  heard: string;
  /** What J.A.R.V.I.S. answered, or null when the phrase was not a command */
  reply: string | null;
  error?: boolean;
}

export interface JarvisVoice {
  supported: boolean;
  active: boolean;
  listening: boolean;
  model: VoiceModelStatus;
  event: HudEvent | null;
  /** Fading out (the last 300 ms before it disappears) */
  fading: boolean;
  toggle: () => void;
}

/**
 * Owns the listener. `execute` runs the command in the app and may return a different spoken reply
 * (for example when a command is not available on this screen).
 */
export function useJarvisVoice(execute: (cmd: JarvisCommand) => string | void): JarvisVoice {
  const supported = isVoiceCommandSupported();
  const [active, setActive] = useState(false);
  const [listening, setListening] = useState(false);
  const [model, setModel] = useState<VoiceModelStatus>({ phase: 'idle', progress: 0 });
  const [event, setEvent] = useState<HudEvent | null>(null);
  const [fading, setFading] = useState(false);
  const executeRef = useRef(execute);
  executeRef.current = execute;
  const listenerRef = useRef<JarvisListener | null>(null);
  const timers = useRef<number[]>([]);
  const nextId = useRef(1);

  const show = useCallback((e: Omit<HudEvent, 'id'>, ms: number) => {
    timers.current.forEach((t) => window.clearTimeout(t));
    setFading(false);
    setEvent({ ...e, id: nextId.current++ });
    timers.current = [window.setTimeout(() => setFading(true), ms - 300), window.setTimeout(() => setEvent(null), ms)];
  }, []);

  const getListener = useCallback((): JarvisListener => {
    if (!listenerRef.current) {
      listenerRef.current = new JarvisListener({
        onListening: setListening,
        onError: (message, fatal) => {
          if (fatal) setActive(false);
          show({ heard: message, reply: null, error: true }, ERROR_MS);
        },
        onHeard: (alternatives) => {
          // Use the first alternative that is a command; otherwise show what was heard
          let cmd: JarvisCommand | null = null;
          let heard = alternatives[0];
          for (const alt of alternatives) {
            cmd = parseJarvisCommand(alt);
            if (cmd) {
              heard = alt;
              break;
            }
          }
          if (!cmd) {
            show({ heard, reply: null }, HUD_MS);
            return;
          }
          const reply = executeRef.current(cmd) ?? cmd.reply;
          sayJarvis(reply);
          show({ heard, reply }, HUD_MS);
        },
      });
    }
    return listenerRef.current;
  }, [show]);

  const toggle = useCallback(() => {
    const l = getListener();
    if (l.isActive) {
      l.stop();
      setActive(false);
    } else if (l.start()) {
      setActive(true);
    }
  }, [getListener]);

  useEffect(() => subscribeVoiceModel(setModel), []);

  useEffect(
    () => () => {
      listenerRef.current?.stop();
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    []
  );

  return { supported, active, listening, model, event, fading, toggle };
}

/** Header "Voice" toggle with a pulsing indicator while the mic is open. Shown wherever the microphone API exists (offline Whisper, no speech service needed). */
export const JarvisMicButton: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  if (!voice.supported) return null;
  const { active, listening } = voice;
  return (
    <button
      type="button"
      onClick={voice.toggle}
      aria-pressed={active}
      title={active ? 'Voice commands ON: say "Jarvis, mask on", "explode", "set rpm 3000"... (click to turn off)' : 'Voice commands: control the lab by speaking (J.A.R.V.I.S. mode)'}
      className={`relative inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg border transition-colors duration-500 ${
        active ? 'border-accent bg-raised text-accent' : 'border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover'
      }`}
    >
      {active ? <Mic className="w-[18px] h-[18px] text-accent" aria-hidden="true" /> : <MicOff className="w-[18px] h-[18px] text-accent" aria-hidden="true" />}
      <span className="hidden sm:inline text-xs font-semibold">Voice</span>
      {active && (
        <span aria-hidden="true" className="absolute -top-1 -right-1 flex w-2.5 h-2.5">
          {listening && <span className="absolute inline-flex w-full h-full rounded-full bg-accent opacity-70 animate-ping motion-reduce:animate-none" />}
          <span className={`relative inline-flex w-2.5 h-2.5 rounded-full ${listening && voice.model.phase === 'ready' ? 'bg-accent' : 'bg-fg-muted'}`} />
        </span>
      )}
    </button>
  );
};

/** Floating pill at the top-centre of the 3D view: what was heard and what J.A.R.V.I.S. did. Fades after 2.5 s. */
export const JarvisPill: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  const e = voice.event;
  if (!e) return voice.active ? <JarvisStatusPill voice={voice} /> : null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-7rem)] sm:max-w-md inline-flex items-center gap-2 px-3.5 py-2 rounded-full border bg-panel/90 backdrop-blur-md shadow-lg text-xs sm:text-sm transition-opacity duration-300 ${
        voice.fading ? 'opacity-0' : 'opacity-100'
      } ${e.error ? 'border-bad/60 text-bad' : e.reply ? 'border-accent/70 text-fg' : 'border-line-strong text-fg-muted'}`}
    >
      <Mic className={`w-4 h-4 shrink-0 ${e.error ? 'text-bad' : 'text-accent'}`} aria-hidden="true" />
      {e.error ? (
        <span className="truncate">{e.heard}</span>
      ) : (
        <span className="truncate">
          <span className="font-mono">&ldquo;{e.heard}&rdquo;</span>
          {e.reply ? <span className="text-accent font-semibold"> → {e.reply}</span> : <span> · not a command</span>}
        </span>
      )}
    </div>
  );
};

/** Persistent status while the mic is on and no command pill is showing. */
const JarvisStatusPill: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  const { phase, progress } = voice.model;
  const text =
    phase === 'downloading'
      ? `Downloading voice model... ${Math.round(progress * 100)}%`
      : phase === 'ready'
        ? voice.listening
          ? 'Listening (Offline)...'
          : 'Opening microphone...'
        : 'Loading offline voice model...';
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-line-strong bg-panel/90 backdrop-blur-md shadow-lg text-xs sm:text-sm text-fg-muted"
    >
      <Mic className="w-4 h-4 shrink-0 text-accent" aria-hidden="true" />
      <span className="truncate">{text}</span>
    </div>
  );
};
