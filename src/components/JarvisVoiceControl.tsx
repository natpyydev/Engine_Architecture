import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, X } from 'lucide-react';
import {
  JarvisCommand,
  JarvisContext,
  JarvisListener,
  JarvisSuggestions,
  VoiceMode,
  VoiceModelStatus,
  buildSuggestions,
  isVoiceCommandSupported,
  parseJarvisCommand,
  sayJarvis,
  subscribeVoiceModel,
} from '../voice/jarvisCommands';

const HUD_MS = 2500;
const ERROR_MS = 4500;
const SUGGESTIONS_MS = 15000;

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
  /** Which engine is running: browser recogniser (fast, online) or offline Whisper */
  mode: VoiceMode | null;
  model: VoiceModelStatus;
  event: HudEvent | null;
  suggestions: JarvisSuggestions | null;
  /** Fading out (the last 300 ms before it disappears) */
  fading: boolean;
  toggle: () => void;
  dismissSuggestions: () => void;
  /** Runs a phrase as if it was spoken (used by the suggestion chips) */
  say: (phrase: string) => void;
}

/**
 * Owns the listener. `execute` runs the command in the app and may return a different spoken reply
 * (for example when a command is not available on this screen). `context` shapes the suggestions.
 */
export function useJarvisVoice(execute: (cmd: JarvisCommand) => string | void, context?: JarvisContext): JarvisVoice {
  const supported = isVoiceCommandSupported();
  const [active, setActive] = useState(false);
  const [listening, setListening] = useState(false);
  const [mode, setMode] = useState<VoiceMode | null>(null);
  const [model, setModel] = useState<VoiceModelStatus>({ phase: 'idle', progress: 0 });
  const [event, setEvent] = useState<HudEvent | null>(null);
  const [suggestions, setSuggestions] = useState<JarvisSuggestions | null>(null);
  const [fading, setFading] = useState(false);
  const executeRef = useRef(execute);
  executeRef.current = execute;
  const contextRef = useRef(context);
  contextRef.current = context;
  const listenerRef = useRef<JarvisListener | null>(null);
  const timers = useRef<number[]>([]);
  const suggestTimer = useRef(0);
  const nextId = useRef(1);

  const show = useCallback((e: Omit<HudEvent, 'id'>, ms: number) => {
    timers.current.forEach((t) => window.clearTimeout(t));
    setFading(false);
    setEvent({ ...e, id: nextId.current++ });
    timers.current = [window.setTimeout(() => setFading(true), ms - 300), window.setTimeout(() => setEvent(null), ms)];
  }, []);

  const dismissSuggestions = useCallback(() => {
    window.clearTimeout(suggestTimer.current);
    setSuggestions(null);
  }, []);

  const runCommand = useCallback(
    (heard: string, cmd: JarvisCommand) => {
      if (cmd.action.kind === 'suggest') {
        const s = buildSuggestions(contextRef.current);
        sayJarvis(s.spoken);
        window.clearTimeout(suggestTimer.current);
        setSuggestions(s);
        suggestTimer.current = window.setTimeout(() => setSuggestions(null), SUGGESTIONS_MS);
        show({ heard, reply: cmd.reply }, HUD_MS);
        return;
      }
      setSuggestions(null);
      const reply = executeRef.current(cmd) ?? cmd.reply;
      sayJarvis(reply);
      show({ heard, reply }, HUD_MS);
    },
    [show]
  );

  const getListener = useCallback((): JarvisListener => {
    if (!listenerRef.current) {
      listenerRef.current = new JarvisListener({
        onListening: setListening,
        onMode: setMode,
        onError: (message, fatal) => {
          if (fatal) setActive(false);
          show({ heard: message, reply: null, error: true }, ERROR_MS);
        },
        onHeard: (alternatives) => {
          // Use the first alternative that is a command; otherwise show what was heard
          for (const alt of alternatives) {
            const cmd = parseJarvisCommand(alt);
            if (cmd) {
              runCommand(alt, cmd);
              return;
            }
          }
          show({ heard: alternatives[0], reply: null }, HUD_MS);
        },
      });
    }
    return listenerRef.current;
  }, [show, runCommand]);

  const toggle = useCallback(() => {
    const l = getListener();
    if (l.isActive) {
      l.stop();
      setActive(false);
      setMode(null);
    } else if (l.start()) {
      setActive(true);
    }
  }, [getListener]);

  const say = useCallback(
    (phrase: string) => {
      const cmd = parseJarvisCommand(phrase);
      if (cmd) runCommand(phrase, cmd);
    },
    [runCommand]
  );

  useEffect(() => subscribeVoiceModel(setModel), []);

  useEffect(
    () => () => {
      listenerRef.current?.stop();
      timers.current.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(suggestTimer.current);
    },
    []
  );

  return { supported, active, listening, mode, model, event, suggestions, fading, toggle, dismissSuggestions, say };
}

/** Header "Voice" toggle with a pulsing indicator while the mic is open. Shown wherever a recogniser or the microphone API exists. */
export const JarvisMicButton: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  if (!voice.supported) return null;
  const { active, listening } = voice;
  const live = listening && (voice.mode === 'fast' || voice.model.phase === 'ready');
  return (
    <button
      type="button"
      onClick={voice.toggle}
      aria-pressed={active}
      title={active ? 'Voice commands ON: say "Jarvis", "mask on", "explode", "set rpm 3000"... (click to turn off)' : 'Voice commands: control the lab by speaking (J.A.R.V.I.S. mode, works online and offline)'}
      className={`relative inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-lg border transition-colors duration-500 ${
        active ? 'border-accent bg-raised text-accent' : 'border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover'
      }`}
    >
      {active ? <Mic className="w-[18px] h-[18px] text-accent" aria-hidden="true" /> : <MicOff className="w-[18px] h-[18px] text-accent" aria-hidden="true" />}
      <span className="hidden sm:inline text-xs font-semibold">Voice</span>
      {active && (
        <span aria-hidden="true" className="absolute -top-1 -right-1 flex w-2.5 h-2.5">
          {live && <span className="absolute inline-flex w-full h-full rounded-full bg-accent opacity-70 animate-ping motion-reduce:animate-none" />}
          <span className={`relative inline-flex w-2.5 h-2.5 rounded-full ${live ? 'bg-accent' : 'bg-fg-muted'}`} />
        </span>
      )}
    </button>
  );
};

/** Persistent status while the mic is on and no command pill is showing. */
const JarvisStatusPill: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  const { mode, listening } = voice;
  const { phase, progress } = voice.model;
  let text: string;
  if (mode === 'fast') text = listening ? 'Listening (Fast Online)...' : 'Starting voice...';
  else if (phase === 'downloading') text = `Downloading voice model... ${Math.round(progress * 100)}%`;
  else if (phase === 'ready') text = listening ? 'Listening (Offline)...' : 'Opening microphone...';
  else text = 'Loading offline voice model...';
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

/** Compact, dismissible J.A.R.V.I.S. Suggestions card; tapping a suggestion runs it. */
const JarvisSuggestionsCard: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  const s = voice.suggestions;
  if (!s) return null;
  return (
    <div
      role="dialog"
      aria-label="J.A.R.V.I.S. Suggestions"
      className="absolute top-16 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-2rem)] sm:w-96 rounded-xl border border-accent/60 bg-panel/95 backdrop-blur-md shadow-lg p-3 text-xs sm:text-sm text-fg"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="font-semibold text-accent">J.A.R.V.I.S. Suggestions</span>
        <button type="button" onClick={voice.dismissSuggestions} aria-label="Dismiss suggestions" className="p-1 rounded-md text-fg-muted hover:text-fg hover:bg-raised-hover">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <ul className="space-y-1.5">
        {s.items.map((it) => (
          <li key={it.say}>
            <button
              type="button"
              onClick={() => voice.say(it.say)}
              className="w-full text-left px-2.5 py-1.5 rounded-lg border border-line-strong bg-raised hover:bg-raised-hover transition-colors"
            >
              <span className="font-mono text-accent">&ldquo;{it.say}&rdquo;</span>
              <span className="text-fg-muted"> {it.why}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Floating pill at the top-centre of the 3D view: what was heard and what J.A.R.V.I.S. did (fades after 2.5 s), plus status and suggestions. */
export const JarvisPill: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  const e = voice.event;
  return (
    <>
      {e ? (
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
      ) : voice.active ? (
        <JarvisStatusPill voice={voice} />
      ) : null}
      <JarvisSuggestionsCard voice={voice} />
    </>
  );
};
