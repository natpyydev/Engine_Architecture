import type { WhisperRequest, WhisperResponse } from '../workers/whisperWorker';
import { JARVIS_PITCH, JARVIS_RATE, isSpeechSupported, resolveJarvisVoice } from '../engine/speech';

/* ---------------------------------------------------------------------------------------------
 * J.A.R.V.I.S.-style voice commands, hybrid:
 *   - online + browser SpeechRecognition available -> "Fast Online" (instant results)
 *   - otherwise, or on any recogniser/network error -> "Offline": microphone -> energy VAD ->
 *     Whisper tiny.en in a worker (src/workers/whisperWorker.ts), served from the browser cache.
 * ------------------------------------------------------------------------------------------- */

/** What a voice command can ask the app to do. */
export type JarvisAction =
  | { kind: 'ar'; on: boolean }
  | { kind: 'view'; view: 'exploded' | 'normal' | 'cutaway' }
  | { kind: 'shift'; dir: 1 | -1 }
  | { kind: 'rpm'; value: number }
  | { kind: 'theme'; theme: 'dark' | 'light' | 'red' | 'moss' | 'ultra' | 'christmas' }
  | { kind: 'preset'; id: 'cold-idle' | 'peak-efficiency' | 'thermal-overheat' | 'high-conduction' }
  | { kind: 'play'; on: boolean }
  | { kind: 'timeScale'; value: number }
  | { kind: 'ui'; hidden: boolean }
  | { kind: 'tour' }
  | { kind: 'suggest' };

export interface JarvisCommand {
  action: JarvisAction;
  /** Short line J.A.R.V.I.S. says back */
  reply: string;
}

export const RPM_MIN = 500;
export const RPM_MAX = 7000;
export const IDLE_COMMAND_RPM = 900;
export const REV_COMMAND_RPM = 6500;
export const EXPLODE_COMMAND_AMOUNT = 0.75;

/* ------------------------------------------------------------------ parsing */

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/** "3000", "3 thousand", "six thousand five hundred", "thirty five hundred" -> number (null when it is not a number). */
export function parseSpokenNumber(text: string): number | null {
  const tokens = text.split(' ').filter((t) => t && t !== 'and' && t !== 'rpm' && t !== 'revs' && t !== 'r' && t !== 'p' && t !== 'm');
  let total = 0;
  let cur = 0;
  let seen = false;
  for (const t of tokens) {
    if (/^\d+$/.test(t)) cur += Number(t);
    else if (t in UNITS) cur += UNITS[t];
    else if (t in TENS) cur += TENS[t];
    else if (t === 'hundred') cur = (cur || 1) * 100;
    else if (t === 'thousand') {
      total += (cur || 1) * 1000;
      cur = 0;
    } else return null;
    seen = true;
  }
  return seen ? total + cur : null;
}

/** Lower-case, no punctuation, no "hey jarvis" prefix. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:hey |okay |ok )?jarvis\b\s*/, '')
    .replace(/\s*\bplease$/, '')
    .trim();
}

type Rule = [RegExp, (m: RegExpMatchArray) => JarvisCommand | null];

const theme = (t: Extract<JarvisAction, { kind: 'theme' }>['theme'], reply: string): JarvisCommand => ({ action: { kind: 'theme', theme: t }, reply });
const preset = (id: Extract<JarvisAction, { kind: 'preset' }>['id'], reply: string): JarvisCommand => ({ action: { kind: 'preset', id }, reply });

/** Order matters: the first rule that matches wins (so "mask off" is tested before "mask on", presets before "idle"). */
const RULES: Rule[] = [
  [/\b(?:what can you do|what can i say|what do you do|suggestions?|help)\b/, () => ({ action: { kind: 'suggest' }, reply: 'At your service, Sir.' })],
  [/\b(?:guided tour|start (?:the )?tour|defense tour|walk ?through)\b/, () => ({ action: { kind: 'tour' }, reply: 'Starting the guided tour, Sir.' })],

  [/\b(?:mask off|disengage (?:ar|mask)|hands? control off|camera off|hand tracking off)\b/, () => ({ action: { kind: 'ar', on: false }, reply: 'Standing by.' })],
  [/\b(?:mask on|engage (?:ar|mask)|hands? control on|camera on|hand tracking on)\b/, () => ({ action: { kind: 'ar', on: true }, reply: 'Mask engaged, Sir. Hand tracking online.' })],

  [/\b(?:thermal )?over ?heat\b/, () => preset('thermal-overheat', 'Warning: pushing cylinder walls past thermal limits.')],
  [/\bpeak efficiency\b/, () => preset('peak-efficiency', 'Peak efficiency profile loaded, Sir.')],
  [/\bcold idle\b/, () => preset('cold-idle', 'Cold idle. All systems nominal.')],
  [/\bhigh conduction\b/, () => preset('high-conduction', 'High-conduction materials loaded.')],

  [
    /\b(?:set|change|put)\s+(?:the\s+)?(?:engine\s+)?(?:rpm|revs?)(?:\s+(?:to|at))?\s+(.+)$|^rpm\s+(.+)$/,
    (m) => {
      const n = parseSpokenNumber((m[1] ?? m[2] ?? '').trim());
      if (n === null) return null;
      const value = Math.round(Math.min(RPM_MAX, Math.max(RPM_MIN, n)));
      return { action: { kind: 'rpm', value }, reply: `Setting the engine to ${value} rpm, Sir.` };
    },
  ],

  [/\bultra\b/, () => theme('ultra', 'Switching to Ultra thermal-reactive telemetry.')],
  [/\bred room\b/, () => theme('red', 'Red Room protocol active.')],
  [/\b(?:deep space|dark (?:theme|mode))\b/, () => theme('dark', 'Deep Space, Sir.')],
  [/\bmoss(?: green)?\b/, () => theme('moss', 'Moss Green engaged.')],
  [/\bchristmas\b/, () => theme('christmas', 'Festive mode, Sir.')],
  [/\blight (?:theme|mode)\b/, () => theme('light', 'Light theme engaged.')],

  [/\bexplode(?:d)?\b/, () => ({ action: { kind: 'view', view: 'exploded' }, reply: 'Separating components, Sir.' })],
  [/\b(?:assemble|normal view)\b/, () => ({ action: { kind: 'view', view: 'normal' }, reply: 'Reassembling the engine.' })],
  [/\bcut ?away\b/, () => ({ action: { kind: 'view', view: 'cutaway' }, reply: 'Engaging cutaway inspection view.' })],

  [/\b(?:shift up|gear up|up ?shift)\b/, () => ({ action: { kind: 'shift', dir: 1 }, reply: 'Shifting up.' })],
  [/\b(?:shift down|gear down|down ?shift)\b/, () => ({ action: { kind: 'shift', dir: -1 }, reply: 'Shifting down.' })],

  [/\bslow ?(?:motion|mo)\b/, () => ({ action: { kind: 'timeScale', value: 0.25 }, reply: 'Slow motion, Sir.' })],
  [/\b(?:normal|full) speed\b|\breal ?time\b/, () => ({ action: { kind: 'timeScale', value: 1 }, reply: 'Back to real time.' })],

  [/\b(?:show (?:the )?(?:ui|interface|panels)|exit presentation(?: mode)?|leave presentation(?: mode)?)\b/, () => ({ action: { kind: 'ui', hidden: false }, reply: 'Interface restored.' })],
  [/\b(?:hide (?:the )?(?:ui|interface|panels)|presentation mode)\b/, () => ({ action: { kind: 'ui', hidden: true }, reply: 'Presentation mode, Sir.' })],

  [/\b(?:rev|revs|full throttle|red ?line)\b/, () => ({ action: { kind: 'rpm', value: REV_COMMAND_RPM }, reply: 'Full throttle. Brace yourself, Sir.' })],
  [/\bidle\b/, () => ({ action: { kind: 'rpm', value: IDLE_COMMAND_RPM }, reply: 'Returning to idle.' })],

  [/\b(?:pause|freeze|stop (?:the )?simulation)\b/, () => ({ action: { kind: 'play', on: false }, reply: 'Simulation paused.' })],
  [/\b(?:play|resume|unpause|start(?: (?:the )?simulation)?)\b/, () => ({ action: { kind: 'play', on: true }, reply: 'Simulation running.' })],
];

/** Turns what was heard ("Hey Jarvis, set RPM to 3,000") into a command, or null when nothing matches. Just "Jarvis" asks for suggestions. */
export function parseJarvisCommand(heard: string): JarvisCommand | null {
  const text = normalize(heard);
  if (!text) {
    const bare = heard.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
    return /^(?:hey |okay |ok )?jarvis$/.test(bare) ? { action: { kind: 'suggest' }, reply: 'At your service, Sir.' } : null;
  }
  for (const [re, build] of RULES) {
    const m = text.match(re);
    if (m) {
      const cmd = build(m);
      if (cmd) return cmd;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ proactive suggestions */

/** Live app state used to pick relevant suggestions. */
export interface JarvisContext {
  arOn: boolean;
  rpm: number;
  view: string;
}

export interface JarvisSuggestions {
  spoken: string;
  items: { say: string; why: string }[];
}

/** Three things worth saying right now, based on the current simulation state. */
export function buildSuggestions(ctx?: JarvisContext): JarvisSuggestions {
  const items = [
    ctx?.arOn ? { say: 'mask off', why: 'to release hand controls' } : { say: 'engage AR', why: 'for hand controls' },
    (ctx?.rpm ?? 0) >= 4000 ? { say: 'idle', why: 'to bring the revs down' } : { say: 'thermal overheat', why: 'to test material limits' },
    ctx?.view === 'exploded' ? { say: 'cutaway', why: 'for an inspection view' } : { say: 'guided tour', why: 'for a full walkthrough' },
  ];
  const [a, b, c] = items;
  return { items, spoken: `At your service. You can say '${a.say}' ${a.why}, '${b.say}' ${b.why}, or '${c.say}' ${c.why}.` };
}

/* ------------------------------------------------------------------ spoken confirmations */

/** Upper bound for the "J.A.R.V.I.S. is speaking" mute, in case speechSynthesis never fires onend. */
const SPEAK_SAFETY_MS = 4000;
let speaking = false;
let quietUntil = 0;
let spokeAt = 0;
let speakId = 0;
let lastSpoken = '';
let lastSpokenAt = -1e9;

function plain(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** True while J.A.R.V.I.S. is talking (and a moment after), so the mic does not "hear" its own replies. */
export function isJarvisSpeaking(): boolean {
  const now = performance.now();
  return (speaking && now - spokeAt < SPEAK_SAFETY_MS) || now < quietUntil; // Chrome/macOS WebViews can leave `speaking` stuck: never block the mic longer than this
}

/** True when a transcript is just J.A.R.V.I.S.'s own last reply picked up by the microphone. */
function isJarvisEcho(heard: string): boolean {
  if (performance.now() - lastSpokenAt > 20000) return false;
  const h = plain(heard).replace(/^(?:hey |okay |ok )?jarvis\s*/, '');
  return h.length >= 6 && lastSpoken.includes(h);
}

/** Speaks a short confirmation right away (any pending utterance is cancelled first) in the brisk J.A.R.V.I.S. voice. */
export function sayJarvis(text: string): void {
  if (!isSpeechSupported()) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const id = ++speakId;
    const u = new SpeechSynthesisUtterance(text);
    const voice = resolveJarvisVoice();
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = JARVIS_RATE;
    u.pitch = JARVIS_PITCH;
    u.volume = 1;
    const done = () => {
      if (id !== speakId) return; // a newer reply replaced this one
      speaking = false;
      quietUntil = performance.now() + 500;
    };
    u.onend = done;
    u.onerror = done;
    speaking = true;
    spokeAt = performance.now();
    lastSpoken = plain(text);
    lastSpokenAt = spokeAt;
    synth.speak(u);
  } catch {
    /* no voice available: the HUD pill still shows the reply */
  }
}

/* ------------------------------------------------------------------ offline Whisper client */

export interface VoiceModelStatus {
  phase: 'idle' | 'loading' | 'downloading' | 'ready' | 'error';
  /** 0..1 while downloading */
  progress: number;
}

type ModelListener = (s: VoiceModelStatus) => void;

class WhisperClient {
  private worker: Worker | null = null;
  private status: VoiceModelStatus = { phase: 'idle', progress: 0 };
  private listeners = new Set<ModelListener>();
  private pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  private lastError = '';

  get ready(): boolean {
    return this.status.phase === 'ready';
  }
  get error(): string {
    return this.lastError;
  }
  get current(): VoiceModelStatus {
    return this.status;
  }

  subscribe(l: ModelListener): () => void {
    this.listeners.add(l);
    l(this.status);
    return () => {
      this.listeners.delete(l);
    };
  }

  private set(s: VoiceModelStatus) {
    this.status = s;
    this.listeners.forEach((l) => l(s));
  }

  private fail(message: string) {
    this.lastError = message;
    this.worker?.terminate();
    this.worker = null;
    this.pending.forEach((p) => p.reject(new Error(message)));
    this.pending.clear();
    this.set({ phase: 'error', progress: 0 });
  }

  /** Starts loading (downloads the first time, reads the cache afterwards). Safe to call repeatedly. */
  load(): void {
    if (this.worker || this.status.phase === 'ready') return;
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* optional */
    }
    this.set({ phase: 'loading', progress: 0 });
    const w = new Worker(new URL('../workers/whisperWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<WhisperResponse>) => {
      const msg = e.data;
      switch (msg.type) {
        case 'progress':
          this.set({ phase: 'downloading', progress: msg.progress });
          break;
        case 'ready':
          this.set({ phase: 'ready', progress: 1 });
          break;
        case 'result': {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          p?.resolve(msg.text);
          break;
        }
        case 'error':
          if (msg.id !== undefined) {
            const p = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            p?.reject(new Error(msg.message));
          } else {
            this.fail(msg.message);
          }
          break;
        default:
          break;
      }
    };
    w.onerror = (e) => this.fail(e.message || 'The voice worker crashed.');
    this.worker = w;
    const req: WhisperRequest = { type: 'load', wasmBase: new URL('./', document.baseURI).href };
    w.postMessage(req);
  }

  transcribe(audio: Float32Array): Promise<string> {
    const w = this.worker;
    if (!w || !this.ready) return Promise.reject(new Error('The offline voice model is not ready.'));
    const id = this.nextId++;
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const req: WhisperRequest = { type: 'transcribe', id, audio };
      w.postMessage(req, [audio.buffer as ArrayBuffer]);
    });
  }
}

const whisper = new WhisperClient();

/** Subscribes to the offline voice model status (idle / loading / downloading / ready / error). */
export function subscribeVoiceModel(cb: ModelListener): () => void {
  return whisper.subscribe(cb);
}

/* ------------------------------------------------------------------ hybrid listener */

/** Browser SpeechRecognition (fast, needs the speech service online). */
interface JarvisAlternative {
  transcript: string;
}
interface JarvisResult {
  isFinal: boolean;
  length: number;
  [index: number]: JarvisAlternative;
}
interface JarvisResultEvent {
  resultIndex: number;
  results: { length: number; [index: number]: JarvisResult };
}
interface JarvisRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((e: JarvisResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  abort(): void;
}
type JarvisRecognitionCtor = new () => JarvisRecognition;

function getRecognitionCtor(): JarvisRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: JarvisRecognitionCtor; webkitSpeechRecognition?: JarvisRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function hasMic(): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof Worker !== 'undefined';
  } catch {
    return false;
  }
}

/** The Voice button is available wherever a recogniser or the microphone API exists (desktop, VS Code, Tauri, Android). */
export function isVoiceCommandSupported(): boolean {
  return hasMic() || getRecognitionCtor() !== null;
}

export type VoiceMode = 'fast' | 'offline';

const TARGET_RATE = 16000;
const FRAME_SIZE = 2048;
const MIN_SPEECH_S = 0.4;
const MAX_SPEECH_S = 2.5; // force-flush so noisy rooms never leave the recorder stuck
const SILENCE_S = 0.35;
const CALIBRATION_S = 0.4;
const INTERIM_DEBOUNCE_MS = 150;
const PRE_ROLL_S = 0.25;
const MIN_THRESHOLD = 0.015; // RMS (0..1) a voice must exceed
const NOISE_MARGIN = 2.4; // threshold = max(MIN_THRESHOLD, ambient noise x this)

const MIC_CONSTRAINTS: MediaStreamConstraints = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } };
const IS_SAFARI = typeof navigator !== 'undefined' && /^((?!chrome|android|crios|edg).)*safari/i.test(navigator.userAgent);

/** RMS (0..~0.5) -> 0..1 for the level meter. */
function toLevel(rms: number): number {
  return Math.min(1, Math.sqrt(rms) * 2.2);
}

function cmdKey(cmd: JarvisCommand): string {
  return JSON.stringify(cmd.action);
}

/** Whisper writes sound effects like "[BLANK_AUDIO]", "(music)" or "*click*": not speech. */
function cleanTranscript(text: string): string {
  return text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim();
}

function concat(parts: Float32Array[], total: number): Float32Array {
  const out = new Float32Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export interface JarvisListenerEvents {
  /** Final phrases heard (best guess first) */
  onHeard: (alternatives: string[]) => void;
  onListening: (listening: boolean) => void;
  /** Which engine is active */
  onMode: (mode: VoiceMode) => void;
  /** Live (not yet final) words while the user is still speaking; '' clears it */
  onInterimTranscript?: (text: string) => void;
  /** Normalised microphone level 0..1 (about 20 times per second) */
  onAudioLevel?: (level: number) => void;
  /** `fatal` = listening stopped for good (permission denied, no mic, model failed...) */
  onError: (message: string, fatal: boolean) => void;
}

/**
 * Hybrid listener. Starts with the browser's SpeechRecognition when online; on any recogniser error, when the
 * connection drops, or where it does not exist at all, it switches to offline Whisper without stopping.
 */
export class JarvisListener {
  private active = false;
  private mode: VoiceMode | null = null;
  private session = 0;

  // fast (SpeechRecognition)
  private rec: JarvisRecognition | null = null;
  private fastTimer = 0;
  private preloadTimer = 0;
  private startedAt = 0;
  private quickEnds = 0;
  private watchTimer = 0;
  private interimTimer = 0;
  private recGen = 0;
  private started = false;
  private sessionResults = 0;
  private emptyRuns = 0;
  private voiceSeen = false;
  private pendingKey = '';
  private firedIdx = -1;
  private firedKey = '';
  private meter: { stream: MediaStream; ctx: AudioContext; timer: number } | null = null;
  private meterGen = 0;

  // offline (Whisper)
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private proc: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private unsub: (() => void) | null = null;
  private ratio = 3;
  private tail: Float32Array = new Float32Array(0);
  private frac = 0;
  private noise = 0.005;
  private calibSum = 0;
  private calibSamples = 0;
  private minRms = Infinity;
  private recording = false;
  private chunks: Float32Array[] = [];
  private total = 0;
  private silent = 0;
  private preRoll: Float32Array[] = [];
  private preRollLen = 0;
  private busy = false;
  private queued: Float32Array | null = null;

  constructor(private readonly events: JarvisListenerEvents, private readonly lang = 'en-US') {}

  get isActive(): boolean {
    return this.active;
  }

  /** Call from a click / tap so the browser can show its microphone prompt. */
  start(): boolean {
    if (!isVoiceCommandSupported()) {
      this.events.onError('Voice commands need microphone access, which is not available here.', true);
      return false;
    }
    this.active = true;
    const Ctor = getRecognitionCtor();
    if (Ctor && navigator.onLine) this.startFast(Ctor);
    else this.startOffline();
    return true;
  }

  stop(): void {
    this.active = false;
    this.session++;
    this.mode = null;
    this.teardownFast();
    this.teardownOffline();
    this.events.onAudioLevel?.(0);
    this.events.onInterimTranscript?.('');
    this.events.onListening(false);
  }

  private emitHeard(alts: string[]): void {
    if (!this.active || alts.length === 0 || isJarvisSpeaking() || isJarvisEcho(alts[0])) return;
    this.events.onHeard(alts);
  }

  /** Seamless hand-over to Whisper (keeps `active`, the UI just changes its label). */
  private switchToOffline(): void {
    if (!this.active || this.mode === 'offline') return;
    this.teardownFast();
    this.startOffline();
  }

  /* ---------------------------------------------------------------- fast online */

  private readonly onOffline = (): void => this.switchToOffline();

  private startFast(Ctor: JarvisRecognitionCtor): void {
    this.mode = 'fast';
    this.events.onMode('fast');
    this.quickEnds = 0;
    this.emptyRuns = 0;
    this.voiceSeen = false;
    window.addEventListener('offline', this.onOffline);
    // Warm the Whisper cache in the background so the offline fallback is instant (and works in Airplane Mode later)
    this.preloadTimer = window.setTimeout(() => whisper.load(), 4000);
    void this.openMeter();
    this.beginFast(Ctor);
  }

  private dropRec(): void {
    window.clearTimeout(this.watchTimer);
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onstart = null;
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    }
  }

  private teardownFast(): void {
    window.removeEventListener('offline', this.onOffline);
    window.clearTimeout(this.fastTimer);
    window.clearTimeout(this.preloadTimer);
    window.clearTimeout(this.interimTimer);
    this.recGen++;
    this.dropRec();
    this.closeMeter();
  }

  /** Level meter for fast mode: a second, read-only microphone stream into an AnalyserNode (skipped on Safari, where it can disturb recognition). */
  private async openMeter(): Promise<void> {
    if (!hasMic() || IS_SAFARI || this.meter) return;
    const gen = ++this.meterGen;
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (!this.active || this.mode !== 'fast' || gen !== this.meterGen) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ctx = new Ctor();
      await ctx.resume().catch(() => undefined);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const level = toLevel(Math.sqrt(sum / data.length));
        if (level > 0.35 && !isJarvisSpeaking()) this.voiceSeen = true;
        this.events.onAudioLevel?.(level);
      }, 50);
      this.meter = { stream, ctx, timer };
    } catch {
      /* the meter is optional: recognition still works without it */
    }
  }

  private closeMeter(): void {
    this.meterGen++;
    const m = this.meter;
    this.meter = null;
    if (m) {
      window.clearInterval(m.timer);
      m.stream.getTracks().forEach((t) => t.stop());
      void m.ctx.close().catch(() => undefined);
    }
    this.events.onAudioLevel?.(0);
  }

  private handleFastResult(i: number, r: JarvisResult, gen: number): void {
    const alts: string[] = [];
    for (let a = 0; a < r.length; a++) {
      const t = r[a].transcript.trim();
      if (t) alts.push(t);
    }
    if (alts.length === 0) return;
    this.sessionResults++;
    this.emptyRuns = 0;
    this.voiceSeen = false;

    if (!r.isFinal) {
      const text = alts[0];
      if (isJarvisSpeaking() || isJarvisEcho(text)) return;
      this.events.onInterimTranscript?.(text);
      if (this.firedIdx === i) return; // this utterance already triggered its command
      const cmd = parseJarvisCommand(text);
      const needsFinal =
        !cmd || cmd.action.kind === 'suggest' || (cmd.action.kind === 'rpm' && /\b(?:set|change|put)\b|^\s*(?:(?:hey|okay|ok) )?(?:jarvis[ ,]*)?rpm\b/i.test(text)); // numbers / bare "Jarvis" may still be growing
      if (needsFinal) {
        window.clearTimeout(this.interimTimer);
        this.pendingKey = '';
        return;
      }
      const key = cmdKey(cmd);
      if (key === this.pendingKey) return; // same candidate already waiting for its debounce
      this.pendingKey = key;
      window.clearTimeout(this.interimTimer);
      this.interimTimer = window.setTimeout(() => {
        if (!this.active || this.mode !== 'fast' || gen !== this.recGen) return;
        this.firedIdx = i;
        this.firedKey = key;
        this.pendingKey = '';
        this.events.onInterimTranscript?.('');
        this.emitHeard([text]);
      }, INTERIM_DEBOUNCE_MS);
      return;
    }

    window.clearTimeout(this.interimTimer);
    this.pendingKey = '';
    this.events.onInterimTranscript?.('');
    if (this.firedIdx === i) {
      this.firedIdx = -1;
      for (const alt of alts) {
        const cmd = parseJarvisCommand(alt);
        if (cmd) {
          if (cmdKey(cmd) === this.firedKey) return; // already done from the interim transcript
          break;
        }
      }
    }
    this.emitHeard(alts);
  }

  private beginFast(Ctor: JarvisRecognitionCtor): void {
    if (!this.active || this.mode !== 'fast' || this.rec) return;
    const gen = ++this.recGen;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.lang;
    rec.maxAlternatives = 3;
    this.sessionResults = 0;
    this.firedIdx = -1;
    this.firedKey = '';
    this.pendingKey = '';
    this.started = false;
    rec.onstart = () => {
      this.started = true;
      window.clearTimeout(this.watchTimer);
      this.events.onListening(true);
    };
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) this.handleFastResult(i, e.results[i], gen);
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // normal: onend restarts the session
      this.switchToOffline(); // network, service-not-allowed, not-allowed, language-not-supported...
    };
    rec.onend = () => {
      window.clearTimeout(this.watchTimer);
      this.rec = null;
      if (!this.active || this.mode !== 'fast') return;
      const quick = performance.now() - this.startedAt < 1500;
      this.quickEnds = quick ? this.quickEnds + 1 : 0;
      this.emptyRuns = this.sessionResults === 0 ? this.emptyRuns + 1 : 0;
      // Keeps ending at once, or the mic hears speech but the recogniser never returns text: use Whisper instead
      if (this.quickEnds >= 4 || (this.emptyRuns >= 4 && this.voiceSeen)) {
        this.switchToOffline();
        return;
      }
      this.fastTimer = window.setTimeout(() => this.beginFast(Ctor), quick ? Math.min(2000, 150 * 2 ** this.quickEnds) : 60);
    };
    this.rec = rec;
    this.startedAt = performance.now();
    // Watchdog: a session that never reports "started" is aborted and restarted instead of hanging in "Listening..."
    this.watchTimer = window.setTimeout(() => {
      if (!this.active || this.mode !== 'fast' || this.started || gen !== this.recGen) return;
      this.dropRec();
      this.quickEnds++;
      if (this.quickEnds >= 3) this.switchToOffline();
      else this.fastTimer = window.setTimeout(() => this.beginFast(Ctor), 150);
    }, 10000);
    try {
      rec.start();
    } catch {
      this.dropRec();
      this.switchToOffline();
    }
  }

  /* ---------------------------------------------------------------- offline whisper */

  private startOffline(): void {
    if (!hasMic()) {
      this.active = false;
      this.mode = null;
      this.events.onError('Offline voice needs microphone access, which is not available here.', true);
      return;
    }
    this.mode = 'offline';
    this.events.onMode('offline');
    const session = ++this.session;
    whisper.load();
    this.unsub?.();
    this.unsub = whisper.subscribe((s) => {
      if (s.phase === 'error' && this.active && session === this.session) {
        this.events.onError(`Offline voice model failed to load: ${whisper.error || 'unknown error'}`, true);
        this.stop();
      }
    });
    void this.openMic(session);
  }

  private teardownOffline(): void {
    this.unsub?.();
    this.unsub = null;
    this.closeMic();
    this.resetVad();
    this.queued = null;
    this.events.onAudioLevel?.(0);
  }

  private async openMic(session: number): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (!this.active || session !== this.session) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('AudioContext is not available.');
      const audioCtx = new Ctor();
      await audioCtx.resume().catch(() => undefined);
      if (audioCtx.state !== 'running') {
        const resume = () => void audioCtx.resume().catch(() => undefined);
        document.addEventListener('pointerdown', resume, { once: true });
        this.events.onError('Audio is paused by the browser. Tap anywhere to enable the microphone.', false);
      }
      this.stream = stream;
      this.calibSum = 0;
      this.calibSamples = 0;
      this.noise = 0.005;
      this.audioCtx = audioCtx;
      this.ratio = audioCtx.sampleRate / TARGET_RATE;
      this.tail = new Float32Array(0);
      this.frac = 0;
      const source = audioCtx.createMediaStreamSource(stream);
      const proc = audioCtx.createScriptProcessor(FRAME_SIZE, 1, 1);
      const sink = audioCtx.createGain();
      sink.gain.value = 0; // keeps the processor running without playing the mic back
      proc.onaudioprocess = (e) => this.onFrame(e.inputBuffer.getChannelData(0));
      source.connect(proc);
      proc.connect(sink);
      sink.connect(audioCtx.destination);
      this.source = source;
      this.proc = proc;
      this.sink = sink;
      this.events.onListening(true);
    } catch (err) {
      if (session !== this.session) return;
      this.active = false;
      this.mode = null;
      this.teardownOffline();
      const name = err instanceof DOMException ? err.name : '';
      const msg =
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'Microphone access is blocked. Allow the microphone for this page, then tap Voice again.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'No microphone was found.'
            : `Could not open the microphone: ${err instanceof Error ? err.message : String(err)}`;
      this.events.onError(msg, true);
    }
  }

  private closeMic(): void {
    if (this.proc) this.proc.onaudioprocess = null;
    try {
      this.source?.disconnect();
      this.proc?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* already disconnected */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.audioCtx?.close().catch(() => undefined);
    this.source = null;
    this.proc = null;
    this.sink = null;
    this.stream = null;
    this.audioCtx = null;
  }

  /** Box-filter downsample from the device rate to 16 kHz mono, carrying leftover samples between frames. */
  private downsample(input: Float32Array): Float32Array {
    const buf = new Float32Array(this.tail.length + input.length);
    buf.set(this.tail, 0);
    buf.set(input, this.tail.length);
    const out = new Float32Array(Math.ceil(buf.length / this.ratio));
    let n = 0;
    let pos = this.frac;
    while (pos + this.ratio <= buf.length) {
      const a = Math.floor(pos);
      const b = Math.max(a + 1, Math.floor(pos + this.ratio));
      let sum = 0;
      for (let i = a; i < b; i++) sum += buf[i];
      out[n++] = sum / (b - a);
      pos += this.ratio;
    }
    const cut = Math.floor(pos);
    this.tail = buf.slice(cut);
    this.frac = pos - cut;
    return out.subarray(0, n);
  }

  private resetVad(): void {
    this.recording = false;
    this.chunks = [];
    this.total = 0;
    this.silent = 0;
    this.preRoll = [];
    this.preRollLen = 0;
  }

  private onFrame(raw: Float32Array): void {
    const frame = this.downsample(raw);
    if (frame.length === 0) return;
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    this.events.onAudioLevel?.(toLevel(rms));

    // Never listen while J.A.R.V.I.S. speaks
    if (isJarvisSpeaking()) {
      this.resetVad();
      return;
    }
    // Calibrate the ambient noise floor (engine audio, BGM, fans) during the first 0.4 s
    if (this.calibSamples < CALIBRATION_S * TARGET_RATE) {
      this.calibSum += rms * frame.length;
      this.calibSamples += frame.length;
      this.noise = Math.max(0.002, this.calibSum / this.calibSamples);
      return;
    }
    if (!whisper.ready) {
      this.resetVad();
      return;
    }
    const threshold = Math.max(MIN_THRESHOLD, this.noise * NOISE_MARGIN);

    if (!this.recording) {
      if (rms < threshold) this.noise = this.noise * 0.97 + rms * 0.03; // adapt slowly while idle
      this.preRoll.push(frame);
      this.preRollLen += frame.length;
      while (this.preRollLen > PRE_ROLL_S * TARGET_RATE && this.preRoll.length > 1) this.preRollLen -= this.preRoll.shift()!.length;
      if (rms > threshold) {
        this.recording = true;
        this.chunks = this.preRoll;
        this.total = this.preRollLen;
        this.silent = 0;
        this.minRms = rms;
        this.preRoll = [];
        this.preRollLen = 0;
      }
      return;
    }

    this.chunks.push(frame);
    this.total += frame.length;
    this.minRms = Math.min(this.minRms, rms);
    this.silent = rms > threshold * 0.7 ? 0 : this.silent + frame.length;
    const forced = this.total >= MAX_SPEECH_S * TARGET_RATE;
    if (this.silent >= SILENCE_S * TARGET_RATE || forced) this.finishPhrase(forced, threshold);
  }

  private finishPhrase(forced: boolean, threshold: number): void {
    const voiced = this.total - this.silent;
    const audio = concat(this.chunks, this.total);
    // A forced flush where the level never dipped means steady background noise: raise the floor so it stops triggering
    if (forced && this.minRms > threshold * 0.7) this.noise = this.minRms;
    this.resetVad();
    if (voiced < MIN_SPEECH_S * TARGET_RATE) return;
    const clip = audio.length > MAX_SPEECH_S * TARGET_RATE ? audio.slice(0, MAX_SPEECH_S * TARGET_RATE) : audio;
    // Light peak normalisation helps quiet microphones
    let peak = 0;
    for (let i = 0; i < clip.length; i++) peak = Math.max(peak, Math.abs(clip[i]));
    if (peak > 0.01 && peak < 0.5) {
      const g = 0.8 / peak;
      for (let i = 0; i < clip.length; i++) clip[i] *= g;
    }
    if (this.busy) this.queued = clip; // keep only the newest phrase while one is being transcribed
    else void this.transcribe(clip);
  }

  private async transcribe(clip: Float32Array): Promise<void> {
    this.busy = true;
    const session = this.session;
    try {
      const text = cleanTranscript(await whisper.transcribe(clip));
      if (session === this.session && text) this.emitHeard([text]);
    } catch (err) {
      if (this.active && session === this.session) this.events.onError(err instanceof Error ? err.message : 'Transcription failed.', false);
    } finally {
      this.busy = false;
      const next = this.queued;
      this.queued = null;
      if (next && this.active) void this.transcribe(next);
    }
  }
}
