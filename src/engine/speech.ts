/**
 * Offline text-to-speech for the tutor, using the browser's built-in speechSynthesis
 * (no files to download; works in Chrome/Edge/Safari, Android WebView and Tauri when the
 * system has a voice installed). Every entry point is guarded, because some WebViews
 * expose no speechSynthesis or have no voices.
 */

export function isSpeechSupported(): boolean {
  try {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  } catch {
    return false;
  }
}

const SPOKEN: [RegExp, string][] = [
  [/η/g, ' eta '], [/γ/g, ' gamma '], [/Δ/g, ' delta '], [/α/g, ' alpha '], [/λ/g, ' lambda '], [/π/g, ' pi '], [/θ/g, ' theta '], [/ω/g, ' omega '], [/τ/g, ' tau '], [/ρ/g, ' rho '], [/σ/g, ' sigma '], [/ε/g, ' epsilon '],
  [/√/g, ' square root of '], [/≈/g, ' approximately '], [/→/g, ' to '], [/×/g, ' times '], [/[−–]/g, ' minus '], [/\^/g, ' to the power of '],
  [/≥/g, ' at least '], [/≤/g, ' at most '], [/·/g, ' '],
  [/\s=\s/g, ' equals '], [/\s\/\s/g, ' divided by '], [/&/g, ' and '], [/₀/g, ' zero '], [/[•|]/g, ', '],
  [/°\s*C\b/g, ' degrees Celsius'], [/°\s*F\b/g, ' degrees Fahrenheit'], [/°/g, ' degrees'],
  [/(\d)\s*%/g, '$1 percent'], [/\bkW\b/g, 'kilowatts'], [/\bMJ\b/g, 'megajoules'], [/\bGPa\b/g, 'gigapascals'], [/\bN\s*m\b/g, 'newton metres'],
  [/\b([A-Za-z])_(\w+)/g, '$1 $2'],
];

/** Removes markdown / LaTeX symbols and spells out math symbols so the voice reads naturally. */
export function cleanForSpeech(text: string): string {
  let t = text
    .replace(/```[\s\S]*?```/g, ' ') // code blocks are not read aloud
    .replace(/```[\s\S]*$/g, ' ') // unfinished code block while streaming
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links / images -> their text
    .replace(/^\s{0,3}#{1,6}\s*/gm, '') // headings
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '') // bullets
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/(\*\*|__|\*|~~)/g, '') // bold / italic / strike
    .replace(/\$\$?/g, '') // LaTeX dollars
    .replace(/\\(?:frac|text|mathrm|left|right|cdot)\b/g, ' ')
    .replace(/[{}\\]/g, ' ');
  for (const [re, to] of SPOKEN) t = t.replace(re, to);
  return t.replace(/_/g, ' ').replace(/\s*\n+\s*/g, '. ').replace(/\s{2,}/g, ' ').replace(/\.\s*\./g, '.').trim();
}

/**
 * Splits streamed text into complete sentences. A sentence ends at . ! ? followed by whitespace, or at a line break,
 * so "3.14" and "e.g." fragments are not cut. Returns the sentences and how many characters were consumed.
 */
export function takeSentences(text: string, final: boolean): { sentences: string[]; consumed: number } {
  const sentences: string[] = [];
  let start = 0;
  const re = /([.!?:;]+["')\]]*)(\s+)|(\n+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    const s = text.slice(start, m.index + (m[1] ? m[1].length : 0));
    if (s.trim()) sentences.push(s);
    start = end;
  }
  if (final) {
    const rest = text.slice(start);
    if (rest.trim()) sentences.push(rest);
    start = text.length;
  }
  return { sentences, consumed: start };
}

/* ------------------------------------------------------------------------------------------------
 * Voice selection
 * The default system voice is often a low-quality, muffled one, so English voices are ranked and the clearest
 * one is used unless the user picked another in the tutor's voice dropdown (saved in localStorage).
 * ---------------------------------------------------------------------------------------------- */

/** Natural speech settings: very slightly brisk, neutral pitch. */
export const SPEECH_RATE = 1.02;
export const SPEECH_PITCH = 1.0;

/** J.A.R.V.I.S. confirmations: brisker and slightly deeper than the tutor voice. */
export const JARVIS_RATE = 1.12;
export const JARVIS_PITCH = 0.95;
const JARVIS_VOICE_PREFERENCE = [/\bdaniel\b/i, /\barthur\b/i, /google uk english male/i, /\balex\b/i];

const VOICE_STORAGE_KEY = 'physics-engine-lab-tts-voice';

/** Name fragments of clearer voices, best first (matched case-insensitively). */
const PREFERRED_VOICE_KEYWORDS = ['natural', 'neural', 'google', 'enhanced', 'premium', 'aria', 'jenny', 'guy', 'samantha', 'daniel'];
/** Robotic / novelty voices that should never win automatically. */
const POOR_VOICE_PATTERN = /espeak|compact|\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|organ|princess|ralph|superstar|trinoids|whisper|wobble|zarvox|fred)\b/i;

function isEnglish(v: SpeechSynthesisVoice): boolean {
  return /^en([-_]|$)/i.test(v.lang);
}

/** Higher = clearer. Keyword tier first, then language, then voices stored on the device. */
export function scoreVoice(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  const kw = PREFERRED_VOICE_KEYWORDS.findIndex((k) => name.includes(k));
  let score = kw >= 0 ? 1000 - kw * 50 : 0;
  const lang = v.lang.replace('_', '-').toLowerCase();
  if (lang === 'en-us') score += 20;
  else if (lang === 'en-gb') score += 15;
  else if (isEnglish(v)) score += 5;
  if (v.localService) score += 8; // generic fallback: on-device voices work offline
  if (POOR_VOICE_PATTERN.test(v.name)) score -= 500;
  return score;
}

/** English voices installed on this device, de-duplicated and sorted best first. */
export function getEnglishVoices(): SpeechSynthesisVoice[] {
  try {
    if (!isSpeechSupported()) return [];
    const seen = new Set<string>();
    return window.speechSynthesis
      .getVoices()
      .filter((v) => isEnglish(v) && !seen.has(v.name) && !!seen.add(v.name))
      .sort((a, b) => scoreVoice(b) - scoreVoice(a) || a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export function getSavedVoiceName(): string | null {
  try {
    return window.localStorage.getItem(VOICE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveVoiceName(name: string): void {
  try {
    window.localStorage.setItem(VOICE_STORAGE_KEY, name);
  } catch {
    /* storage blocked: the choice just will not persist */
  }
}

/** The voice that will actually be used: the saved one if still installed, otherwise the best-ranked English voice. */
export function resolveVoice(): SpeechSynthesisVoice | undefined {
  const voices = getEnglishVoices();
  const saved = getSavedVoiceName();
  return (saved ? voices.find((v) => v.name === saved) : undefined) ?? voices[0];
}

/** Primary language subtags that count as a match for a BCP-47 code (Filipino voices are tagged `fil` or `tl`). */
function langPrefixes(code: string): string[] {
  const primary = code.toLowerCase().split(/[-_]/)[0];
  return primary === 'fil' || primary === 'tl' ? ['fil', 'tl'] : [primary];
}

/** Installed voices for any language (e.g. `ja-JP`), best first: exact region, then natural / Google / on-device voices. */
export function getVoicesForLang(code: string): SpeechSynthesisVoice[] {
  try {
    if (!isSpeechSupported()) return [];
    const prefixes = langPrefixes(code);
    const want = code.replace('_', '-').toLowerCase();
    const rank = (v: SpeechSynthesisVoice): number => {
      const name = v.name.toLowerCase();
      const kw = PREFERRED_VOICE_KEYWORDS.findIndex((k) => name.includes(k));
      let score = kw >= 0 ? 1000 - kw * 50 : 0;
      if (v.lang.replace('_', '-').toLowerCase() === want) score += 20;
      if (v.localService) score += 8;
      if (POOR_VOICE_PATTERN.test(v.name)) score -= 500;
      return score;
    };
    const seen = new Set<string>();
    return window.speechSynthesis
      .getVoices()
      .filter((v) => prefixes.includes(v.lang.replace('_', '-').toLowerCase().split('-')[0]) && !seen.has(v.name) && !!seen.add(v.name))
      .sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/**
 * Voice for J.A.R.V.I.S. in `lang` (BCP-47, default en-US). English: the user's saved choice, else a crisp preferred voice
 * (Daniel, Arthur, Google UK English Male, Alex), else the best English voice. Other languages: the best installed voice
 * for that language, or undefined so the caller can set `utterance.lang` and let the browser pick.
 */
export function resolveJarvisVoice(lang = 'en-US'): SpeechSynthesisVoice | undefined {
  if (!/^en([-_]|$)/i.test(lang)) return getVoicesForLang(lang)[0];
  const voices = getEnglishVoices();
  const saved = getSavedVoiceName();
  const chosen = saved ? voices.find((v) => v.name === saved) : undefined;
  if (chosen) return chosen;
  for (const re of JARVIS_VOICE_PREFERENCE) {
    const v = voices.find((x) => re.test(x.name));
    if (v) return v;
  }
  return voices[0];
}

/**
 * Calls `cb` now and again whenever the voice list changes. Chrome, Android and Windows load voices
 * asynchronously (getVoices() is empty at first and 'voiceschanged' fires later), so this also polls briefly
 * for engines that never fire the event.
 */
export function subscribeToVoices(cb: (voices: SpeechSynthesisVoice[]) => void): () => void {
  if (!isSpeechSupported()) {
    cb([]);
    return () => {};
  }
  const synth = window.speechSynthesis;
  const emit = () => cb(getEnglishVoices());
  emit();
  synth.addEventListener?.('voiceschanged', emit);
  let tries = 0;
  const poll = window.setInterval(() => {
    tries++;
    if (getEnglishVoices().length > 0 || tries >= 12) window.clearInterval(poll);
    emit();
  }, 250);
  return () => {
    window.clearInterval(poll);
    synth.removeEventListener?.('voiceschanged', emit);
  };
}

function applyVoice(u: SpeechSynthesisUtterance, voice: SpeechSynthesisVoice | undefined): void {
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  } else {
    u.lang = 'en-US';
  }
  u.rate = SPEECH_RATE;
  u.pitch = SPEECH_PITCH;
  u.volume = 1;
}

/** Plays a short phrase with the named voice (used right after the user picks a voice). */
export function previewVoice(voiceName: string, phrase = 'Voice updated.'): void {
  if (!isSpeechSupported()) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(phrase);
    applyVoice(u, getEnglishVoices().find((v) => v.name === voiceName) ?? resolveVoice());
    synth.speak(u);
  } catch {
    /* ignore */
  }
}

/** Speaks text sentence by sentence; can follow a growing (streaming) text. Only one text is spoken at a time. */
export class Speaker {
  private token = 0; // bumped on every cancel so late events of cancelled utterances are ignored
  private consumed = 0; // characters of the raw streamed text already queued
  private pending = 0; // utterances queued but not finished
  private finalized = false;
  private activeKey: number | null = null;

  /** @param onActive called with the key currently being spoken, or null when speech ended */
  constructor(private onActive: (key: number | null) => void) {}

  get supported() {
    return isSpeechSupported();
  }

  /** Stops immediately and forgets what was queued. */
  cancel(): void {
    this.token++;
    this.consumed = 0;
    this.pending = 0;
    this.finalized = false;
    if (this.activeKey !== null) {
      this.activeKey = null;
      this.onActive(null);
    }
    try {
      if (this.supported) window.speechSynthesis.cancel();
    } catch {
      /* ignore */
    }
  }

  /** Begin following a message that is still streaming (or already complete). */
  start(key: number): void {
    this.cancel();
    this.activeKey = key;
    this.onActive(key);
  }

  /** Feed the whole text so far; complete sentences are queued, the rest waits for more tokens. */
  update(key: number, fullText: string, final: boolean): void {
    if (!this.supported || this.activeKey !== key) return;
    const { sentences, consumed } = takeSentences(fullText.slice(this.consumed), final);
    this.consumed += consumed;
    for (const s of sentences) this.enqueue(s);
    if (final) {
      this.finalized = true;
      this.maybeFinish();
    }
  }

  /** Read a finished text from the start (used by the per-message speaker button). */
  speakAll(key: number, text: string): void {
    this.start(key);
    this.update(key, text, true);
  }

  private enqueue(raw: string): void {
    const clean = cleanForSpeech(raw);
    if (!/[\p{L}\p{N}]/u.test(clean)) return;
    try {
      const u = new SpeechSynthesisUtterance(clean);
      applyVoice(u, resolveVoice());
      const token = this.token;
      this.pending++;
      const done = () => {
        if (token !== this.token) return;
        this.pending = Math.max(0, this.pending - 1);
        this.maybeFinish();
      };
      u.onend = done;
      u.onerror = done;
      window.speechSynthesis.speak(u);
    } catch {
      this.pending = Math.max(0, this.pending - 1);
      this.maybeFinish();
    }
  }

  private maybeFinish(): void {
    if (this.finalized && this.pending === 0 && this.activeKey !== null) {
      this.activeKey = null;
      this.onActive(null);
    }
  }
}
