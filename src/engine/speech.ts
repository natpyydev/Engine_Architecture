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

function pickVoice(): SpeechSynthesisVoice | undefined {
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return undefined; // let the system choose its default voice
    const lang = (navigator.language || 'en-US').toLowerCase();
    const base = lang.split('-')[0];
    // Prefer voices stored on the device, so speech works without internet
    const local = voices.filter((v) => v.localService);
    return (
      local.find((v) => v.lang.toLowerCase() === lang) ??
      local.find((v) => v.lang.toLowerCase().startsWith(base)) ??
      voices.find((v) => v.default && v.localService) ??
      undefined
    );
  } catch {
    return undefined;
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
      const v = pickVoice();
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      } else {
        u.lang = navigator.language || 'en-US';
      }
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
