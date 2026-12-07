import type { WhisperRequest, WhisperResponse } from '../workers/whisperWorker';
import { SPEECH_PITCH, SPEECH_RATE, isSpeechSupported, resolveVoice } from '../engine/speech';

/* ---------------------------------------------------------------------------------------------
 * J.A.R.V.I.S.-style voice commands, 100% offline: microphone -> energy-based voice activity
 * detection -> Whisper tiny.en running in a worker (src/workers/whisperWorker.ts) -> command matcher.
 * The ~40 MB model is downloaded once and then served from the browser cache.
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
  | { kind: 'ui'; hidden: boolean };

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
  [/\b(?:mask off|disengage (?:ar|mask)|hands? control off|camera off|hand tracking off)\b/, () => ({ action: { kind: 'ar', on: false }, reply: 'Standing by.' })],
  [/\b(?:mask on|engage (?:ar|mask)|hands? control on|camera on|hand tracking on)\b/, () => ({ action: { kind: 'ar', on: true }, reply: 'Mask engaged.' })],

  [/\b(?:thermal )?over ?heat\b/, () => preset('thermal-overheat', 'Thermal overheat engaged.')],
  [/\bpeak efficiency\b/, () => preset('peak-efficiency', 'Peak efficiency.')],
  [/\bcold idle\b/, () => preset('cold-idle', 'Cold idle.')],
  [/\bhigh conduction\b/, () => preset('high-conduction', 'High conduction.')],

  [
    /\b(?:set|change|put)\s+(?:the\s+)?(?:engine\s+)?(?:rpm|revs?)(?:\s+(?:to|at))?\s+(.+)$|^rpm\s+(.+)$/,
    (m) => {
      const n = parseSpokenNumber((m[1] ?? m[2] ?? '').trim());
      if (n === null) return null;
      const value = Math.round(Math.min(RPM_MAX, Math.max(RPM_MIN, n)));
      return { action: { kind: 'rpm', value }, reply: `${value} rpm.` };
    },
  ],

  [/\bultra\b/, () => theme('ultra', 'Ultra theme.')],
  [/\bred room\b/, () => theme('red', 'Red Room.')],
  [/\b(?:deep space|dark (?:theme|mode))\b/, () => theme('dark', 'Deep Space.')],
  [/\bmoss(?: green)?\b/, () => theme('moss', 'Moss Green.')],
  [/\bchristmas\b/, () => theme('christmas', 'Christmas theme.')],
  [/\blight (?:theme|mode)\b/, () => theme('light', 'Light theme.')],

  [/\bexplode(?:d)?\b/, () => ({ action: { kind: 'view', view: 'exploded' }, reply: 'Exploding the engine.' })],
  [/\b(?:assemble|normal view)\b/, () => ({ action: { kind: 'view', view: 'normal' }, reply: 'Assembled.' })],
  [/\bcut ?away\b/, () => ({ action: { kind: 'view', view: 'cutaway' }, reply: 'Cutaway view.' })],

  [/\b(?:shift up|gear up|up ?shift)\b/, () => ({ action: { kind: 'shift', dir: 1 }, reply: 'Shifting up.' })],
  [/\b(?:shift down|gear down|down ?shift)\b/, () => ({ action: { kind: 'shift', dir: -1 }, reply: 'Shifting down.' })],

  [/\bslow ?(?:motion|mo)\b/, () => ({ action: { kind: 'timeScale', value: 0.25 }, reply: 'Slow motion.' })],
  [/\b(?:normal|full) speed\b|\breal ?time\b/, () => ({ action: { kind: 'timeScale', value: 1 }, reply: 'Normal speed.' })],

  [/\b(?:show (?:the )?(?:ui|interface|panels)|exit presentation(?: mode)?|leave presentation(?: mode)?)\b/, () => ({ action: { kind: 'ui', hidden: false }, reply: 'Interface restored.' })],
  [/\b(?:hide (?:the )?(?:ui|interface|panels)|presentation mode)\b/, () => ({ action: { kind: 'ui', hidden: true }, reply: 'Presentation mode.' })],

  [/\b(?:rev|revs|full throttle|red ?line)\b/, () => ({ action: { kind: 'rpm', value: REV_COMMAND_RPM }, reply: 'Full throttle.' })],
  [/\bidle\b/, () => ({ action: { kind: 'rpm', value: IDLE_COMMAND_RPM }, reply: 'Idle.' })],

  [/\b(?:pause|freeze|stop (?:the )?simulation)\b/, () => ({ action: { kind: 'play', on: false }, reply: 'Paused.' })],
  [/\b(?:play|resume|unpause|start(?: (?:the )?simulation)?)\b/, () => ({ action: { kind: 'play', on: true }, reply: 'Running.' })],
];

/** Turns what was heard ("Hey Jarvis, set RPM to 3,000") into a command, or null when nothing matches. */
export function parseJarvisCommand(heard: string): JarvisCommand | null {
  const text = normalize(heard);
  if (!text) return null;
  for (const [re, build] of RULES) {
    const m = text.match(re);
    if (m) {
      const cmd = build(m);
      if (cmd) return cmd;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ spoken confirmations */

let speaking = false;
let quietUntil = 0;

/** True while J.A.R.V.I.S. is talking (and a moment after), so the mic does not "hear" its own replies. */
export function isJarvisSpeaking(): boolean {
  return speaking || performance.now() < quietUntil;
}

/** Speaks a short confirmation with the app's chosen voice (see src/engine/speech.ts). */
export function sayJarvis(text: string): void {
  if (!isSpeechSupported()) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    const voice = resolveVoice();
    if (voice) u.voice = voice;
    u.rate = SPEECH_RATE;
    u.pitch = SPEECH_PITCH;
    const done = () => {
      speaking = false;
      quietUntil = performance.now() + 600;
    };
    u.onstart = () => {
      speaking = true;
    };
    u.onend = done;
    u.onerror = done;
    quietUntil = performance.now() + 1500; // covers the delay before the voice actually starts
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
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

/** The Voice button is available wherever the microphone API exists (desktop, VS Code, Tauri, Android). */
export function isVoiceCommandSupported(): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof Worker !== 'undefined';
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ microphone + VAD listener */

const TARGET_RATE = 16000;
const FRAME_SIZE = 2048;
const MIN_SPEECH_S = 0.4;
const MAX_SPEECH_S = 3.5;
const SILENCE_S = 0.55;
const PRE_ROLL_S = 0.25;
const MIN_THRESHOLD = 0.015; // RMS (0..1) a voice must exceed
const NOISE_MARGIN = 3; // threshold = ambient noise x this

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
  /** `fatal` = listening stopped for good (permission denied, no mic, model failed...) */
  onError: (message: string, fatal: boolean) => void;
}

/** Continuous offline listener: records one phrase at a time (energy VAD) and transcribes it with Whisper. */
export class JarvisListener {
  private active = false;
  private session = 0;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private proc: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private unsub: (() => void) | null = null;

  // resampler state
  private ratio = 3;
  private tail: Float32Array = new Float32Array(0);
  private frac = 0;

  // VAD state
  private noise = 0.005;
  private recording = false;
  private chunks: Float32Array[] = [];
  private total = 0;
  private silent = 0;
  private preRoll: Float32Array[] = [];
  private preRollLen = 0;

  private busy = false;
  private queued: Float32Array | null = null;

  constructor(private readonly events: JarvisListenerEvents) {}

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
    const session = ++this.session;
    whisper.load();
    this.unsub = whisper.subscribe((s) => {
      if (s.phase === 'error' && this.active && session === this.session) {
        this.events.onError(`Offline voice model failed to load: ${whisper.error || 'unknown error'}`, true);
        this.stop();
      }
    });
    void this.openMic(session);
    return true;
  }

  stop(): void {
    this.active = false;
    this.session++;
    this.unsub?.();
    this.unsub = null;
    this.closeMic();
    this.resetVad();
    this.queued = null;
    this.events.onListening(false);
  }

  private async openMic(session: number): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      if (!this.active || session !== this.session) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('AudioContext is not available.');
      const audioCtx = new Ctor();
      await audioCtx.resume().catch(() => undefined);
      this.stream = stream;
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
      this.closeMic();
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
    // Never listen while J.A.R.V.I.S. speaks (or before the model is ready)
    if (isJarvisSpeaking() || !whisper.ready) {
      this.resetVad();
      return;
    }
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    const threshold = Math.max(MIN_THRESHOLD, this.noise * NOISE_MARGIN);

    if (!this.recording) {
      if (rms < threshold) this.noise = this.noise * 0.95 + rms * 0.05; // track ambient noise
      this.preRoll.push(frame);
      this.preRollLen += frame.length;
      while (this.preRollLen > PRE_ROLL_S * TARGET_RATE && this.preRoll.length > 1) this.preRollLen -= this.preRoll.shift()!.length;
      if (rms > threshold) {
        this.recording = true;
        this.chunks = this.preRoll;
        this.total = this.preRollLen;
        this.silent = 0;
        this.preRoll = [];
        this.preRollLen = 0;
      }
      return;
    }

    this.chunks.push(frame);
    this.total += frame.length;
    this.silent = rms > threshold * 0.7 ? 0 : this.silent + frame.length;
    if (this.silent >= SILENCE_S * TARGET_RATE || this.total >= MAX_SPEECH_S * TARGET_RATE) this.finishPhrase();
  }

  private finishPhrase(): void {
    const voiced = this.total - this.silent;
    const audio = concat(this.chunks, this.total);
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
      if (this.active && session === this.session && text && !isJarvisSpeaking()) this.events.onHeard([text]);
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
