import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, X } from 'lucide-react';
import {
  JARVIS_LANGS,
  JARVIS_LANG_ORDER,
  JarvisCommand,
  JarvisContext,
  JarvisLang,
  JarvisListener,
  JarvisSuggestions,
  VoiceMode,
  VoiceModelStatus,
  buildSuggestions,
  getJarvisLang,
  idleCheckIn,
  isJarvisSpeaking,
  isVoiceCommandSupported,
  languageConfirmation,
  nextBanter,
  parseJarvisCommand,
  sayJarvis,
  setJarvisLang,
  subscribeVoiceModel,
} from '../voice/jarvisCommands';
import { JarvisCoreOrb, OrbState } from './JarvisCoreOrb';

const HUD_MS = 2500;
const ERROR_MS = 4500;
const SUGGESTIONS_MS = 15000;
const IDLE_CHECKIN_MS = 25000;
const MIN_BANTER_CHARS = 2;

interface HudEvent {
  id: number;
  heard: string;
  /** What J.A.R.V.I.S. answered, or null when the phrase was not a command */
  reply: string | null;
  error?: boolean;
}

export interface JarvisLive {
  /** Normalised mic level 0..1 */
  level: number;
  /** Words heard so far in the phrase being spoken ('' when idle) */
  text: string;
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
  /** Language of recognition, replies and speech */
  lang: JarvisLang;
  setLang: (lang: JarvisLang) => void;
  toggle: () => void;
  /** Live mic level + interim words without re-rendering the app (60 updates a second would be too heavy) */
  subscribeLive: (cb: (live: JarvisLive) => void) => () => void;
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
  const [lang, setLangState] = useState<JarvisLang>(getJarvisLang);
  const executeRef = useRef(execute);
  executeRef.current = execute;
  const contextRef = useRef(context);
  contextRef.current = context;
  const listenerRef = useRef<JarvisListener | null>(null);
  const timers = useRef<number[]>([]);
  const suggestTimer = useRef(0);
  const nextId = useRef(1);
  const live = useRef<JarvisLive>({ level: 0, text: '' });
  const liveSubs = useRef(new Set<(l: JarvisLive) => void>());
  const pushLive = useCallback((patch: Partial<JarvisLive>) => {
    live.current = { ...live.current, ...patch };
    liveSubs.current.forEach((cb) => cb(live.current));
  }, []);
  const subscribeLive = useCallback((cb: (l: JarvisLive) => void) => {
    liveSubs.current.add(cb);
    cb(live.current);
    return () => {
      liveSubs.current.delete(cb);
    };
  }, []);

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

  /** Switches recognition + speech + reply language; `reply` (already in the new language) is spoken and shown. */
  const changeLang = useCallback(
    (next: JarvisLang, reply: string, heard: string) => {
      setJarvisLang(next); // before sayJarvis, so the reply is spoken with the new language's voice
      setLangState(next);
      listenerRef.current?.setLang(JARVIS_LANGS[next].code);
      sayJarvis(reply);
      show({ heard, reply }, HUD_MS);
    },
    [show]
  );

  const runCommand = useCallback(
    (heard: string, cmd: JarvisCommand) => {
      if (cmd.action.kind === 'lang') {
        setSuggestions(null);
        changeLang(cmd.action.lang, cmd.reply, heard);
        return;
      }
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
      const reply = executeRef.current(cmd) || cmd.reply;
      sayJarvis(reply);
      show({ heard, reply }, HUD_MS);
    },
    [show, changeLang]
  );

  // Idle check-in: one soft line per listening session after ~25 s without speech
  const idleTimer = useRef(0);
  const idleDone = useRef(false);
  const armIdle = useCallback(() => {
    window.clearTimeout(idleTimer.current);
    if (idleDone.current) return;
    idleTimer.current = window.setTimeout(() => {
      idleTimer.current = 0;
      if (idleDone.current) return;
      idleDone.current = true;
      const line = idleCheckIn();
      sayJarvis(line);
      show({ heard: '…', reply: line }, HUD_MS + 1500);
    }, IDLE_CHECKIN_MS);
  }, [show]);

  const getListener = useCallback((): JarvisListener => {
    if (!listenerRef.current) {
      listenerRef.current = new JarvisListener(
        {
        onListening: setListening,
        onMode: setMode,
        onInterimTranscript: (text) => pushLive({ text }),
        onAudioLevel: (level) => pushLive({ level }),
        onError: (message, fatal) => {
          if (fatal) setActive(false);
          show({ heard: message, reply: null, error: true }, ERROR_MS);
        },
        onHeard: (alternatives) => {
          armIdle(); // the user is talking: restart the quiet timer
          // Use the first alternative that is a command; otherwise show what was heard
          for (const alt of alternatives) {
            const cmd = parseJarvisCommand(alt);
            if (cmd) {
              runCommand(alt, cmd);
              return;
            }
          }
          const heard = alternatives[0];
          const banter = heard.trim().length >= MIN_BANTER_CHARS && !/^(?:peace|over|execute)\W*$/i.test(heard.trim()) ? nextBanter() : null; // a lone trigger word is not chatter
          if (banter) sayJarvis(banter);
          show({ heard, reply: banter }, HUD_MS);
        },
        },
        JARVIS_LANGS[getJarvisLang()].code
      );
    }
    return listenerRef.current;
  }, [show, runCommand, pushLive, armIdle]);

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

  const setLang = useCallback((next: JarvisLang) => changeLang(next, languageConfirmation(next), JARVIS_LANGS[next].native), [changeLang]);

  useEffect(() => {
    if (!active) {
      window.clearTimeout(idleTimer.current);
      idleTimer.current = 0;
      idleDone.current = false; // a new listening session may check in once again
      return;
    }
    if (listening && idleTimer.current === 0 && !idleDone.current) armIdle();
  }, [active, listening, armIdle]);

  useEffect(() => subscribeVoiceModel(setModel), []);

  useEffect(
    () => () => {
      listenerRef.current?.stop();
      timers.current.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(suggestTimer.current);
      window.clearTimeout(idleTimer.current);
    },
    []
  );

  return { supported, active, listening, mode, model, event, suggestions, fading, lang, setLang, toggle, subscribeLive, dismissSuggestions, say };
}

/** Thin live mic-level bar; updates its own DOM node so the app never re-renders for it. */
const LevelBar: React.FC<{ voice: JarvisVoice; className?: string }> = ({ voice, className = '' }) => {
  const fill = useRef<HTMLSpanElement>(null);
  const { subscribeLive } = voice;
  useEffect(
    () =>
      subscribeLive((l) => {
        if (fill.current) fill.current.style.transform = `scaleX(${l.level.toFixed(2)})`;
      }),
    [subscribeLive]
  );
  return (
    <span aria-hidden="true" className={`block h-[3px] rounded-full bg-line-strong overflow-hidden ${className}`}>
      <span ref={fill} className="block h-full w-full bg-accent origin-left transition-transform duration-75" style={{ transform: 'scaleX(0)' }} />
    </span>
  );
};

/** Words heard so far in the current phrase (cleared 3 s after the last update). */
function useLiveText(voice: JarvisVoice): string {
  const [text, setText] = useState('');
  const { subscribeLive } = voice;
  useEffect(() => {
    let t = 0;
    const off = subscribeLive((l) => {
      setText(l.text);
      window.clearTimeout(t);
      if (l.text) t = window.setTimeout(() => setText(''), 3000);
    });
    return () => {
      off();
      window.clearTimeout(t);
    };
  }, [subscribeLive]);
  return text;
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
      {active && <LevelBar voice={voice} className="absolute left-2 right-2 bottom-1" />}
      {active && (
        <span aria-hidden="true" className="absolute -top-1 -right-1 flex w-2.5 h-2.5">
          {live && <span className="absolute inline-flex w-full h-full rounded-full bg-accent opacity-70 animate-ping motion-reduce:animate-none" />}
          <span className={`relative inline-flex w-2.5 h-2.5 rounded-full ${live ? 'bg-accent' : 'bg-fg-muted'}`} />
        </span>
      )}
    </button>
  );
};

/** Compact language pill: English / Filipino / Japanese / Spanish. Also switchable by voice ("speak tagalog"). */
const LanguagePill: React.FC<{ voice: JarvisVoice }> = ({ voice }) => (
  <div role="group" aria-label="Voice language" className="pointer-events-auto inline-flex items-center p-0.5 rounded-full border border-accent/30 bg-raised/80">
    {JARVIS_LANG_ORDER.map((l) => (
      <button
        key={l}
        type="button"
        onClick={() => voice.setLang(l)}
        aria-pressed={voice.lang === l}
        title={`${JARVIS_LANGS[l].native} (${JARVIS_LANGS[l].code})`}
        className={`min-w-[2rem] px-1.5 h-5 rounded-full text-[10px] font-bold font-mono tracking-wider transition-colors ${
          voice.lang === l ? 'bg-accent text-app' : 'text-fg-soft hover:text-fg'
        }`}
      >
        {JARVIS_LANGS[l].short}
      </button>
    ))}
  </div>
);

/** Translucent HUD capsule under the orb: status, live words, the last command and J.A.R.V.I.S.'s reply. */
const JarvisCapsule: React.FC<{ voice: JarvisVoice; speaking: boolean; onMinimize: () => void }> = ({ voice, speaking, onMinimize }) => {
  const { mode, listening, event: e } = voice;
  const { phase, progress } = voice.model;
  const heard = useLiveText(voice);
  let body: React.ReactNode;
  if (e) {
    body = e.error ? (
      <span className="text-bad">{e.heard}</span>
    ) : e.reply ? (
      <>
        <span className="font-mono">&ldquo;{e.heard}&rdquo;</span>
        <span className="text-accent font-semibold"> → {e.reply}</span>
      </>
    ) : (
      <>
        Heard: <span className="font-mono">&ldquo;{e.heard}&rdquo;</span>
      </>
    );
  } else if (heard) {
    body = (
      <>
        Hearing: <span className="font-mono">&ldquo;{heard}&rdquo;</span>
      </>
    );
  } else {
    let text: string;
    if (speaking) text = 'Speaking...';
    else if (mode === 'fast') text = listening ? 'Listening (Fast Online)...' : 'Starting voice...';
    else if (phase === 'downloading') text = `Downloading voice model... ${Math.round(progress * 100)}%`;
    else if (phase === 'ready') text = listening ? (voice.lang === 'en' ? 'Listening (Offline)...' : 'Listening (Offline, English only)...') : 'Opening microphone...';
    else text = 'Loading offline voice model...';
    body = <span className="uppercase tracking-widest font-mono text-[11px] text-fg-soft">{text}</span>;
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className={`hud-brackets hud-grid relative pointer-events-none w-max max-w-[calc(100vw-7rem)] sm:max-w-md flex flex-col gap-1 px-4 py-2 rounded-xl border bg-panel/80 backdrop-blur-md shadow-[0_0_18px_rgb(var(--c-accent)/0.18)] text-xs sm:text-sm text-fg transition-opacity duration-300 ${
        e?.error ? 'border-bad/60' : 'border-accent/40'
      } ${e && voice.fading ? 'opacity-0' : 'opacity-100'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="hud-tag">J.A.R.V.I.S // VOICE{voice.active ? (mode === 'fast' ? ' · FAST ONLINE' : ' · OFFLINE') : ''}</div>
        <div className="flex items-center gap-1.5">
          {voice.active && <LanguagePill voice={voice} />}
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize J.A.R.V.I.S. to the top-left corner"
            title="Minimize"
            className="pointer-events-auto grid place-items-center w-5 h-5 rounded-full border border-accent/30 bg-raised/80 text-fg-soft hover:text-fg text-[11px] leading-none"
          >
            &minus;
          </button>
        </div>
      </div>
      <div className="truncate">{body}</div>
      {voice.active && <div className="truncate font-mono text-[10px] uppercase tracking-widest text-fg-soft/70">End with &ldquo;peace&rdquo; to execute instantly</div>}
      {voice.active && <LevelBar voice={voice} className="w-full" />}
    </div>
  );
};

/** Compact, dismissible J.A.R.V.I.S. Suggestions chips; tapping a chip runs the command. */
const JarvisSuggestionsCard: React.FC<{ voice: JarvisVoice }> = ({ voice }) => {
  const s = voice.suggestions;
  if (!s) return null;
  return (
    <div
      role="dialog"
      aria-label="J.A.R.V.I.S. Suggestions"
      className="hud-brackets hud-grid relative pointer-events-auto w-[calc(100vw-2rem)] sm:w-96 max-w-full rounded-xl border border-accent/40 bg-panel/85 backdrop-blur-md shadow-[0_0_18px_rgb(var(--c-accent)/0.18)] p-2.5 text-xs sm:text-sm text-fg"
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="hud-tag">J.A.R.V.I.S. Suggestions</span>
        <button type="button" onClick={voice.dismissSuggestions} aria-label="Dismiss suggestions" className="p-1 rounded-md text-fg-muted hover:text-fg hover:bg-raised-hover">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <ul className="flex flex-col gap-1">
        {s.items.map((it) => (
          <li key={it.say}>
            <button
              type="button"
              onClick={() => voice.say(it.say)}
              className="w-full text-left px-2.5 py-1.5 rounded-lg border border-accent/30 bg-raised/80 hover:bg-raised-hover transition-colors"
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

/** The floating core orb (never captures pointer events, so the 3D engine can still be orbited). */
const JarvisOrbHud: React.FC<{ voice: JarvisVoice; speaking: boolean; size?: number }> = ({ voice, speaking, size = 116 }) => {
  const levelRef = useRef(0);
  const { subscribeLive } = voice;
  useEffect(
    () =>
      subscribeLive((l) => {
        levelRef.current = l.level;
      }),
    [subscribeLive]
  );
  const loading = voice.mode === null || (voice.mode === 'offline' && voice.model.phase !== 'ready');
  const state: OrbState = speaking ? 'speaking' : loading ? 'loading' : voice.listening ? 'listening' : 'idle';
  return <JarvisCoreOrb size={size} state={state} levelRef={levelRef} isSpeaking={speaking} />;
};

/** Docked mini-pill: 40px orb, one line of status / heard text and an expand button. */
const JarvisMiniPill: React.FC<{ voice: JarvisVoice; speaking: boolean; onExpand: () => void }> = ({ voice, speaking, onExpand }) => {
  const e = voice.event;
  let text: string;
  if (e?.error) text = e.heard;
  else if (e?.reply) text = e.reply;
  else if (e?.heard) text = `\u201C${e.heard}\u201D`;
  else if (speaking) text = 'Speaking...';
  else text = voice.listening ? 'Listening...' : 'Starting voice...';
  return (
    <div
      role="status"
      aria-live="polite"
      className={`hud-brackets pointer-events-none flex items-center gap-2 max-w-[min(18rem,calc(100vw-1.5rem))] pl-1 pr-2 py-1 rounded-full border bg-panel/80 backdrop-blur-md shadow-[0_0_14px_rgb(var(--c-accent)/0.18)] text-xs text-fg ${
        e?.error ? 'border-bad/60' : 'border-accent/40'
      }`}
    >
      {voice.active && <JarvisOrbHud voice={voice} speaking={speaking} size={40} />}
      <span className="truncate min-w-0 font-mono text-[11px]">{text}</span>
      <button
        type="button"
        onClick={onExpand}
        aria-label="Expand J.A.R.V.I.S. to the centre"
        title="Expand"
        className="pointer-events-auto shrink-0 grid place-items-center w-5 h-5 rounded-full border border-accent/30 bg-raised/80 text-fg-soft hover:text-fg text-[11px] leading-none"
      >
        &#x2922;
      </button>
    </div>
  );
};

/**
 * J.A.R.V.I.S. HUD. Centred at the top of the 3D view (116px orb, status capsule, chips) normally; while hand control / AR is on
 * (or after the user minimizes it) it docks into a compact pill in the top-left corner so the engine and camera feed stay clear.
 */
export const JarvisPill: React.FC<{ voice: JarvisVoice; isHandControlActive: boolean }> = ({ voice, isHandControlActive }) => {
  const [speaking, setSpeaking] = useState(false);
  const [manual, setManual] = useState<boolean | null>(null); // user's own minimize / expand choice; null = follow hand control
  useEffect(() => setManual(null), [isHandControlActive]);
  useEffect(() => {
    if (!voice.active) {
      setSpeaking(false);
      return;
    }
    const id = window.setInterval(() => setSpeaking(isJarvisSpeaking()), 100);
    return () => window.clearInterval(id);
  }, [voice.active]);
  if (!voice.active && !voice.event && !voice.suggestions) return null;
  const minimized = manual ?? isHandControlActive;
  return (
    <div
      className={`pointer-events-none absolute z-20 flex flex-col gap-1.5 max-w-full transition-all duration-300 ease-out ${
        minimized ? 'top-3 left-3 items-start' : 'top-14 left-1/2 -translate-x-1/2 items-center'
      }`}
    >
      {minimized ? (
        (voice.active || voice.event) && <JarvisMiniPill voice={voice} speaking={speaking} onExpand={() => setManual(false)} />
      ) : (
        <>
          {voice.active && <JarvisOrbHud voice={voice} speaking={speaking} />}
          {(voice.active || voice.event) && <JarvisCapsule voice={voice} speaking={speaking} onMinimize={() => setManual(true)} />}
        </>
      )}
      <JarvisSuggestionsCard voice={voice} />
    </div>
  );
};
