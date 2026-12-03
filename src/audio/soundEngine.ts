/**
 * Procedural sound for the Physics Engine Lab: zero audio files, zero dependencies.
 * Everything is synthesised live with the Web Audio API, so it adds nothing to the APK / desktop
 * installers and works 100 % offline.
 *
 *   1. V8 engine + gear sounds  firing frequency  f = RPM / 60 x 4   (8 cylinders, 4-stroke = 4 firings per rev)
 *                               combustion / intake intensity follows Heat Input (Q_in)
 *   2. Ambient lab BGM          slow synth pad + sparse bell notes, own toggle
 *      Red Room BGM             (Red Room theme) slow sub-bass + velvety dark R&B / synthwave chords, reverb + tape delay
 *      Moss Green BGM           (Moss Green theme) warm electric-piano chords, soft pad and water-drop chimes: calm nature-lab mood
 *      Deep Space BGM           (Night / Dark theme) ethereal space-ambient pad: slow cosmic swells, shimmering high harmonics
 *      Christmas BGM            (Christmas theme) public/christmas-bgm.mp3 via HTMLAudioElement (loop, volume 0.35); synthesized celesta bells if it fails to load
 *   3. UI SFX                   mechanical click on buttons / tabs / selects / toggles, throttled ratchet tick on sliders
 *
 * Only the Christmas theme plays a file (the optional public/christmas-bgm.mp3); everything else is synthesised.
 * Three independent channels (engine, bgm, sfx), persisted in localStorage. The AudioContext is created and
 * resumed on the first user gesture (iOS, Android WebView and Chrome autoplay policies) and suspended while the
 * page / app is in the background.
 */

import type { VisualTheme } from '../theme';

type BgmKind = 'red' | 'moss' | 'space' | 'lab' | 'xmas';

/** Christmas BGM: balanced background level so V8 engine SFX and TTS voice stay clear. */
const XMAS_MP3_VOLUME = 0.35;
/** Celesta fallback melody (MIDI, 0 = rest): a slow, sparse jingle in C major. */
const XMAS_MELODY = [76, 0, 76, 0, 76, 0, 0, 0, 76, 0, 76, 0, 76, 0, 0, 0, 76, 79, 72, 0, 74, 76, 0, 0, 0, 0, 0, 0, 77, 0, 77, 0, 77, 0, 77, 76, 0, 76, 0, 76, 76, 74, 0, 74, 76, 0, 74, 0, 79, 0, 0, 0, 0, 0, 0, 0];
const XMAS_STEP = 0.36;
interface XmasBellGraph {
  bus: GainNode;
  delay: DelayNode;
  nodes: AudioNode[];
  timer: number;
  nextAt: number;
  step: number;
}

export type AudioChannel = 'engine' | 'bgm' | 'sfx';
export interface AudioSettings {
  engine: boolean;
  bgm: boolean;
  sfx: boolean;
}

/** What the simulation tells the engine voice every few frames. */
export interface EngineVoiceState {
  /** Actual engine speed, rpm */
  rpm: number;
  /** Heat input Q_in as % of baseline (100 = baseline) */
  heatPct: number;
  /** 0..1, how hard the engine is working (accelerating = high, lifting off = low) */
  load: number;
  /** false while the simulation is paused */
  running: boolean;
  /** Slow-motion time scale (1 = real time, 0.5, 0.25 ...): engine pitch glides down with it, combustion pops are muted */
  timeScale?: number;
}

const STORAGE_KEY = 'physics-engine-lab-audio';
const DEFAULT_SETTINGS: AudioSettings = { engine: true, bgm: false, sfx: true };

/** Max ratchet ticks per second while dragging a slider (keeps fast drags from clipping / lagging on Android). */
const SLIDER_TICKS_PER_SEC = 27;
const SLIDER_MIN_INTERVAL_MS = 1000 / SLIDER_TICKS_PER_SEC;
const MAX_ENGINE_RPM = 7600;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function loadSettings(): AudioSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        engine: typeof p.engine === 'boolean' ? p.engine : DEFAULT_SETTINGS.engine,
        bgm: typeof p.bgm === 'boolean' ? p.bgm : DEFAULT_SETTINGS.bgm,
        sfx: typeof p.sfx === 'boolean' ? p.sfx : DEFAULT_SETTINGS.sfx,
      };
    }
  } catch {
    /* storage blocked or corrupt: use defaults */
  }
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(s: AudioSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

type AudioCtxCtor = typeof AudioContext;
function getAudioContextCtor(): AudioCtxCtor | null {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || (window as unknown as { webkitAudioContext?: AudioCtxCtor }).webkitAudioContext || null;
}

/* ------------------------------------------------------------------------------------------------ */

interface EngineGraph {
  oscFire: OscillatorNode; // f
  oscHalf: OscillatorNode; // f / 2  (cylinder-bank "lope")
  oscRasp: OscillatorNode; // 2 f     (exhaust rasp)
  oscLope: OscillatorNode; // once per crank rev, makes the crossplane firing slightly uneven
  gFire: GainNode;
  gHalf: GainNode;
  gRasp: GainNode;
  bodyLP: BiquadFilterNode;
  raspBP: BiquadFilterNode;
  noiseBP: BiquadFilterNode;
  noiseGain: GainNode;
  toneLP: BiquadFilterNode;
  duck: GainNode; // gear-shift ignition cut / throttle blip
  bus: GainNode; // on/off + overall level
}

interface BgmGraph {
  bus: GainNode;
  padOscs: OscillatorNode[];
  padFilter: BiquadFilterNode;
  lfo: OscillatorNode;
  delay: DelayNode;
  timer: number;
  nextChordAt: number;
  chordIndex: number;
  nextBellAt: number;
  nodes: AudioNode[];
}

// Slow A-minor-ish progression (MIDI notes), one chord every ~14 s
const BGM_CHORDS: number[][] = [
  [45, 57, 60, 64], // Am
  [41, 57, 60, 64], // Fmaj7 (A C E over F)
  [48, 55, 59, 64], // Cmaj7
  [43, 55, 59, 62], // G
];
const BGM_BELL_SCALE = [69, 72, 74, 76, 79, 81]; // A minor pentatonic
const BGM_CHORD_SECONDS = 14;

/* Red Room: slow dark R&B / synthwave loop in C minor, ~64 BPM, 8 beats per chord (Cm9, Abmaj7, Fm9, G7b9) */
interface RedChord {
  bass: number; // MIDI, sub register
  voicing: number[]; // MIDI, upper chord tones
}
const RED_CHORDS: RedChord[] = [
  { bass: 24, voicing: [58, 62, 63, 67] },
  { bass: 32, voicing: [56, 60, 63, 67] }, // Abmaj7
  { bass: 29, voicing: [56, 60, 63, 67] },
  { bass: 31, voicing: [59, 62, 65, 68] },
];
const RED_MELODY = [72, 75, 77, 79, 82, 84]; // C minor pentatonic-ish, upper register
const RED_BPM = 64;
const RED_BEAT = 60 / RED_BPM;
const RED_CHORD_BEATS = 8;

/* Deep Space: ethereal modal pad in D, one chord every ~18 s (Dm9, Bbmaj7#11, Gm9, Asus4add9), 5 voices each */
const SPACE_CHORDS: number[][] = [
  [38, 45, 52, 57, 65],
  [34, 46, 53, 57, 64],
  [43, 50, 53, 58, 62],
  [33, 45, 52, 59, 62],
];
const SPACE_STAR_SCALE = [86, 88, 89, 91, 93, 84]; // D minor pentatonic, very high register
const SPACE_CHORD_SECONDS = 18;

interface SpaceBgmGraph {
  bus: GainNode;
  reverb: ConvolverNode;
  voices: OscillatorNode[]; // two detuned oscillators per chord note
  shimmer: OscillatorNode[]; // high harmonics that breathe in and out
  drone: OscillatorNode[];
  lfos: OscillatorNode[];
  air: AudioBufferSourceNode;
  timer: number;
  nextChordAt: number;
  chordIndex: number;
  nextStarAt: number;
  nodes: AudioNode[];
}

interface RedBgmGraph {
  bus: GainNode;
  padFilter: BiquadFilterNode;
  delay: DelayNode;
  reverb: ConvolverNode;
  lfo: OscillatorNode;
  timer: number;
  nextChordAt: number;
  chordIndex: number;
  nextBassAt: number;
  bassStep: number;
  nextMelodyAt: number;
  nodes: AudioNode[];
}


/* Moss Green: calm nature-lab loop in F major, ~58 BPM, 8 beats per chord (Fmaj9, Dm9, Bbmaj7, C6/9) */
interface MossChord {
  bass: number; // MIDI, low register
  voicing: number[]; // MIDI, electric-piano chord tones
}
const MOSS_CHORDS: MossChord[] = [
  { bass: 41, voicing: [57, 60, 64, 67] }, // Fmaj9
  { bass: 38, voicing: [57, 60, 64, 65] }, // Dm9
  { bass: 34, voicing: [57, 62, 65, 70] }, // Bbmaj7
  { bass: 36, voicing: [55, 62, 64, 69] }, // C6/9
];
const MOSS_MELODY = [72, 74, 77, 79, 81, 84]; // F major pentatonic, upper register
const MOSS_BPM = 58;
const MOSS_BEAT = 60 / MOSS_BPM;
const MOSS_CHORD_BEATS = 8;

interface MossBgmGraph {
  bus: GainNode;
  keys: GainNode; // tremolo-modulated electric-piano bus
  padFilter: BiquadFilterNode;
  delay: DelayNode;
  reverb: ConvolverNode;
  lfos: OscillatorNode[];
  timer: number;
  nextChordAt: number;
  chordIndex: number;
  nextMelodyAt: number;
  nextDropAt: number;
  nodes: AudioNode[];
}

class SoundEngine {
  private settings: AudioSettings = typeof window === 'undefined' ? { ...DEFAULT_SETTINGS } : loadSettings();
  private listeners = new Set<() => void>();

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private gearBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private engine: EngineGraph | null = null;
  private engineConnected = false;
  private engineFailed = false; // the graph could not be built on this device: stay silent instead of retrying every frame
  private engineWanted = false; // simulation running (not paused)
  private engineDisconnectTimer: number | null = null;
  private lastPopAt = 0;

  private bgm: BgmGraph | null = null;
  private redBgm: RedBgmGraph | null = null;
  private redRoom = false;
  private spaceMode = false;
  private mossMode = false;
  private mossBgm: MossBgmGraph | null = null;
  private spaceBgm: SpaceBgmGraph | null = null;
  private xmasMode = false;
  private xmasAudio: HTMLAudioElement | null = null;
  private xmasBells: XmasBellGraph | null = null;
  private timeScale = 1; // slow-motion target (pops are muted below 1)
  private tsSmooth = 1; // smoothed copy that drives pitch so speed changes glide

  private unlocked = false;
  private gestureListenersOn = false;
  private lastSliderTickAt = 0;
  private uiInstalled = false;

  /* ---------------------------------------------------------------- settings (React-friendly store) */

  getSettings = (): AudioSettings => this.settings;

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  setChannel(channel: AudioChannel, on: boolean): void {
    if (this.settings[channel] === on) return;
    this.settings = { ...this.settings, [channel]: on };
    saveSettings(this.settings);
    this.applySettings();
    this.listeners.forEach((l) => l());
  }

  /** Red Room theme on / off: swaps the lab pad for the dark synth BGM (restarts it if music is playing). */
  setRedRoom(on: boolean): void {
    if (this.redRoom === on) return;
    this.redRoom = on;
    this.refreshBgmTheme();
  }

  /** Deep Space (Night / Dark theme) on / off: swaps the lab pad for the space-ambient pad. */
  setSpaceMode(on: boolean): void {
    if (this.spaceMode === on) return;
    this.spaceMode = on;
    this.refreshBgmTheme();
  }

  /** Picks the BGM that belongs to the visual theme in one step (Ultra passes moss / amber / red from its thermal state). */
  setAmbience(theme: VisualTheme): void {
    const red = theme === 'red';
    const space = theme === 'dark';
    const moss = theme === 'moss' || theme === 'amber'; // Ultra normal + caution keep the Moss Green organic BGM
    const xmas = theme === 'christmas';
    if (this.redRoom === red && this.spaceMode === space && this.mossMode === moss && this.xmasMode === xmas) return;
    this.redRoom = red;
    this.spaceMode = space;
    this.mossMode = moss;
    this.xmasMode = xmas;
    this.refreshBgmTheme();
  }

  private wantedBgm(): BgmKind {
    return this.redRoom ? 'red' : this.xmasMode ? 'xmas' : this.mossMode ? 'moss' : this.spaceMode ? 'space' : 'lab';
  }

  private runningBgm(): BgmKind | null {
    return this.redBgm ? 'red' : this.xmasAudio || this.xmasBells ? 'xmas' : this.mossBgm ? 'moss' : this.spaceBgm ? 'space' : this.bgm ? 'lab' : null;
  }

  /** Restarts the music only if the running track is not the one the current theme wants. */
  private refreshBgmTheme(): void {
    if (!this.settings.bgm || !this.ctx || !this.unlocked) return;
    if (this.runningBgm() === this.wantedBgm()) return;
    this.stopBgm();
    this.startBgm();
  }

  toggleChannel(channel: AudioChannel): void {
    this.setChannel(channel, !this.settings[channel]);
  }

  /* ---------------------------------------------------------------- context lifecycle */

  /** Installs the gesture unlock, page-visibility handling and the global click / slider sounds. Call once at startup. */
  install(): () => void {
    if (typeof window === 'undefined' || this.uiInstalled) return () => {};
    this.uiInstalled = true;
    this.addGestureListeners();
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    document.addEventListener('click', this.onDocClick); // bubble phase: runs after React's handlers
    document.addEventListener('change', this.onDocChange);
    document.addEventListener('input', this.onDocInput);
    return () => {
      this.uiInstalled = false;
      this.removeGestureListeners();
      document.removeEventListener('visibilitychange', this.onVisibility);
      window.removeEventListener('pagehide', this.onPageHide);
      document.removeEventListener('click', this.onDocClick);
      document.removeEventListener('change', this.onDocChange);
      document.removeEventListener('input', this.onDocInput);
    };
  }

  private addGestureListeners(): void {
    if (this.gestureListenersOn) return;
    this.gestureListenersOn = true;
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, this.onGesture, opts);
  }

  private removeGestureListeners(): void {
    if (!this.gestureListenersOn) return;
    this.gestureListenersOn = false;
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.removeEventListener(ev, this.onGesture, true);
  }

  private onGesture = (): void => {
    this.unlock();
    this.resumeXmasAudio(); // retry the MP3 if autoplay was blocked before the first gesture
  };

  /** Public hook for a button click (e.g. the intro's "Launch Lab"): creates / resumes the AudioContext inside that gesture. */
  unlockAudio(): void {
    this.unlock();
  }

  /** Create / resume the AudioContext. Must run inside a user gesture the first time. */
  private unlock(): void {
    if (!this.ensureContext()) return;
    const ctx = this.ctx!;
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }
    if (!this.unlocked) {
      // Playing one silent sample is what actually unlocks iOS Safari
      try {
        const src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 1, 22050);
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        /* ignore */
      }
      this.unlocked = true;
      this.applySettings();
    }
    if (ctx.state === 'running') this.removeGestureListeners();
  }

  private ensureContext(): boolean {
    if (this.ctx) return true;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return false;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor(); // keeps layered sounds from clipping
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      master.connect(comp);
      comp.connect(ctx.destination);

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.6;
      sfxBus.connect(master);
      const gearBus = ctx.createGain();
      gearBus.gain.value = 0.9;
      gearBus.connect(master);

      // Shared white-noise buffer (2 s) used by every noisy sound, so nothing allocates audio buffers while playing
      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      this.ctx = ctx;
      this.master = master;
      this.sfxBus = sfxBus;
      this.gearBus = gearBus;
      this.noiseBuf = noise;

      // If the OS interrupts audio (phone call, iOS), ask for the next gesture to resume
      ctx.onstatechange = () => {
        if (ctx.state === 'running') {
          this.removeGestureListeners();
          this.applySettings();
        } else if (!document.hidden) {
          this.addGestureListeners();
        }
      };
      return true;
    } catch {
      return false;
    }
  }

  private onVisibility = (): void => {
    // Christmas MP3 is a plain media element (not on the AudioContext): pause it when the tab / app goes to the background
    if (document.hidden) this.xmasAudio?.pause();
    else this.resumeXmasAudio();
    const ctx = this.ctx;
    if (!ctx) return;
    if (document.hidden) {
      void ctx.suspend().catch(() => {});
    } else if (this.unlocked) {
      void ctx.resume().catch(() => {});
      this.addGestureListeners(); // in case the OS needs a fresh gesture
    }
  };

  private onPageHide = (): void => {
    this.xmasAudio?.pause();
    if (this.ctx) void this.ctx.suspend().catch(() => {});
  };

  private get ready(): boolean {
    return !!this.ctx && this.unlocked && this.ctx.state === 'running';
  }

  /** Starts / stops BGM and engine voice according to the toggles. */
  private applySettings(): void {
    if (!this.ctx || !this.unlocked) return;
    if (this.settings.bgm) this.startBgm();
    else this.stopBgm();
    this.refreshEngineBus();
  }

  /* ---------------------------------------------------------------- engine voice */

  private buildEngine(): EngineGraph | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return null;
    const t = ctx.currentTime;

    const wave = (() => {
      // Muffled exhaust pulse: strong fundamental + decaying harmonics
      const n = 12;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      const amps = [0, 1, 0.62, 0.38, 0.22, 0.12, 0.07, 0.04, 0.02, 0.01, 0.005, 0.002];
      for (let i = 1; i < n; i++) imag[i] = amps[i];
      return ctx.createPeriodicWave(real, imag);
    })();

    const oscFire = ctx.createOscillator();
    oscFire.setPeriodicWave(wave);
    const oscHalf = ctx.createOscillator();
    oscHalf.type = 'triangle';
    const oscRasp = ctx.createOscillator();
    oscRasp.type = 'sawtooth';
    const oscLope = ctx.createOscillator();
    oscLope.type = 'sine';

    const gFire = ctx.createGain();
    gFire.gain.value = 0.5;
    const gHalf = ctx.createGain();
    gHalf.gain.value = 0.3;
    const gRasp = ctx.createGain();
    gRasp.gain.value = 0.05;

    // Once-per-revolution amplitude wobble: the characteristic uneven V8 "burble"
    const lopeDepth = ctx.createGain();
    lopeDepth.gain.value = 0.16;
    oscLope.connect(lopeDepth);
    lopeDepth.connect(gFire.gain);

    const bodyLP = ctx.createBiquadFilter();
    bodyLP.type = 'lowpass';
    bodyLP.Q.value = 0.9;
    const raspBP = ctx.createBiquadFilter();
    raspBP.type = 'bandpass';
    raspBP.Q.value = 1.2;

    oscFire.connect(gFire);
    gFire.connect(bodyLP);
    oscHalf.connect(gHalf);
    gHalf.connect(bodyLP);
    oscRasp.connect(raspBP);
    raspBP.connect(gRasp);

    // Combustion / intake noise (level follows heat input and load)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuf;
    noise.loop = true;
    const noiseBP = ctx.createBiquadFilter();
    noiseBP.type = 'bandpass';
    noiseBP.Q.value = 0.7;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;
    noise.connect(noiseBP);
    noiseBP.connect(noiseGain);

    // Soft saturation adds the growl, then an overall tone filter
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    const toneLP = ctx.createBiquadFilter();
    toneLP.type = 'lowpass';
    toneLP.Q.value = 0.7;

    bodyLP.connect(shaper);
    gRasp.connect(shaper);
    shaper.connect(toneLP);
    noiseGain.connect(toneLP);

    const duck = ctx.createGain();
    duck.gain.value = 1;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    toneLP.connect(duck);
    duck.connect(bus);
    // bus is connected to master only while the engine is audible (saves CPU when paused / muted)

    for (const o of [oscFire, oscHalf, oscRasp, oscLope]) o.start(t);
    noise.start(t);

    return { oscFire, oscHalf, oscRasp, oscLope, gFire, gHalf, gRasp, bodyLP, raspBP, noiseBP, noiseGain, toneLP, duck, bus };
  }

  /** Called from the animation loop (a few times per second is plenty). */
  updateEngine(state: EngineVoiceState): void {
    this.engineWanted = state.running;
    if (!this.ready) return;
    try {
      this.applyEngineState(state);
    } catch {
      /* audio problems must never interrupt the simulation loop */
    }
  }

  private applyEngineState(state: EngineVoiceState): void {
    this.refreshEngineBus();
    const e = this.engine;
    const ctx = this.ctx;
    if (!e || !ctx || !this.engineConnected) return;

    const t = ctx.currentTime;
    // Slow-motion: pitch follows a smoothed time scale (~0.25 s glide), pops are muted while it is below 1
    this.timeScale = clamp(state.timeScale ?? 1, 0.1, 1);
    this.tsSmooth += (this.timeScale - this.tsSmooth) * 0.12;
    if (Math.abs(this.timeScale - this.tsSmooth) < 0.002) this.tsSmooth = this.timeScale;
    const ts = this.tsSmooth;
    const rpm = clamp(state.rpm, 300, MAX_ENGINE_RPM);
    const rpmN = clamp((rpm - 500) / 6500, 0, 1);
    const load = clamp(state.load, 0, 1);
    const heat = clamp(state.heatPct / 100, 0.2, 1.5);
    const heatN = (heat - 0.2) / 1.3; // 0..1

    // Firing frequency of a four-stroke V8: 4 firings per crank revolution
    const f = (rpm / 60) * 4 * ts;
    e.oscFire.frequency.setTargetAtTime(f, t, 0.025);
    e.oscHalf.frequency.setTargetAtTime(f / 2, t, 0.025);
    e.oscRasp.frequency.setTargetAtTime(f * 2, t, 0.025);
    e.oscLope.frequency.setTargetAtTime((rpm / 60) * ts, t, 0.03);
    e.raspBP.frequency.setTargetAtTime(clamp(f * 2.5, 200, 2400), t, 0.03);

    // Hotter, harder-working engine = brighter and louder
    const cutoff = (320 + 1400 * rpmN + 600 * load) * (0.75 + 0.5 * heatN) * (0.55 + 0.45 * ts); // slow-mo sounds darker
    e.bodyLP.frequency.setTargetAtTime(cutoff, t, 0.04);
    e.toneLP.frequency.setTargetAtTime(cutoff * 1.8 + 500, t, 0.04);
    e.gFire.gain.setTargetAtTime(0.42 + 0.14 * load, t, 0.03);
    e.gHalf.gain.setTargetAtTime(0.26 + 0.1 * (1 - rpmN), t, 0.03);
    e.gRasp.gain.setTargetAtTime(0.02 + 0.12 * load * (0.3 + 0.7 * rpmN) * (0.4 + 0.6 * heatN), t, 0.03);

    // Combustion / intake intensity scales with heat input Q_in
    e.noiseBP.frequency.setTargetAtTime((350 + 1500 * rpmN) * (0.6 + 0.4 * ts), t, 0.05);
    e.noiseGain.gain.setTargetAtTime((0.015 + 0.16 * load * (0.35 + 0.65 * rpmN)) * (0.25 + 0.9 * heatN), t, 0.04);

    const level = (0.2 + 0.3 * load + 0.12 * rpmN) * (0.55 + 0.6 * heatN) * (0.7 + 0.3 * ts);
    e.bus.gain.setTargetAtTime(this.settings.engine && state.running ? level : 0, t, 0.05);

    // Lift-off burble: a pop now and then while the engine is braking at higher rpm
    if (load < 0.2 && rpm > 2600 && t - this.lastPopAt > 0.16 && Math.random() < 0.05) {
      this.lastPopAt = t;
      this.pop(0.18 + Math.random() * 0.12, 0);
    }
  }

  /** Connects / mutes the engine bus depending on settings, pause state and context state. */
  private refreshEngineBus(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.ready) return;
    const audible = this.settings.engine && this.engineWanted;
    if (audible) {
      if (this.engineDisconnectTimer !== null) {
        window.clearTimeout(this.engineDisconnectTimer);
        this.engineDisconnectTimer = null;
      }
      if (!this.engine && !this.engineFailed) {
        try {
          this.engine = this.buildEngine();
        } catch {
          this.engineFailed = true;
        }
        if (!this.engine) this.engineFailed = true;
      }
      if (this.engine && !this.engineConnected) {
        this.engine.bus.connect(this.master);
        this.engineConnected = true;
      }
    } else if (this.engine && this.engineConnected) {
      const t = ctx.currentTime;
      this.engine.bus.gain.cancelScheduledValues(t);
      this.engine.bus.gain.setTargetAtTime(0, t, 0.03);
      if (this.engineDisconnectTimer === null) {
        this.engineDisconnectTimer = window.setTimeout(() => {
          this.engineDisconnectTimer = null;
          if (this.engine && this.engineConnected && !(this.settings.engine && this.engineWanted)) {
            try {
              this.engine.bus.disconnect();
            } catch {
              /* ignore */
            }
            this.engineConnected = false;
          }
        }, 250);
      }
    }
  }

  /** Short dull exhaust pop / burble. */
  private pop(volume: number, delay: number): void {
    if (this.timeScale < 0.999) return; // slow-motion: no combustion pops
    const ctx = this.ctx;
    if (!ctx || !this.gearBus || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 140 + Math.random() * 180;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.gearBus);
    src.start(t, Math.random() * 1.5, 0.1);
    src.onended = () => g.disconnect();
  }

  /**
   * Gear change: mechanical clunk, plus exhaust blow-off burble on an up-shift (ignition cut)
   * or a throttle blip on a down-shift. Controlled by the Engine & Gear toggle.
   */
  playShift(direction: 'up' | 'down'): void {
    const ctx = this.ctx;
    if (!this.ready || !ctx || !this.gearBus || !this.noiseBuf || !this.settings.engine || !this.engineWanted) return;
    const t = ctx.currentTime;

    // Clunk: low thump + metallic tick
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(120, t);
    thump.frequency.exponentialRampToValueAtTime(45, t + 0.09);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.7, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    thump.connect(tg);
    tg.connect(this.gearBus);
    thump.start(t);
    thump.stop(t + 0.14);
    thump.onended = () => tg.disconnect();

    const tick = ctx.createBufferSource();
    tick.buffer = this.noiseBuf;
    const tbp = ctx.createBiquadFilter();
    tbp.type = 'bandpass';
    tbp.frequency.value = 1900;
    tbp.Q.value = 2.2;
    const kg = ctx.createGain();
    kg.gain.setValueAtTime(0.5, t + 0.02);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    tick.connect(tbp);
    tbp.connect(kg);
    kg.connect(this.gearBus);
    tick.start(t, Math.random() * 1.5, 0.12);
    tick.onended = () => kg.disconnect();

    const duck = this.engine?.duck;
    if (direction === 'up') {
      // Ignition cut: engine dips for a moment, exhaust burbles as it comes back
      if (duck) {
        duck.gain.cancelScheduledValues(t);
        duck.gain.setValueAtTime(duck.gain.value, t);
        duck.gain.linearRampToValueAtTime(0.25, t + 0.05);
        duck.gain.setValueAtTime(0.25, t + 0.16);
        duck.gain.linearRampToValueAtTime(1, t + 0.3);
      }
      const pops = 3 + Math.floor(Math.random() * 2);
      for (let i = 0; i < pops; i++) this.pop(0.5 - i * 0.07, 0.07 + i * (0.045 + Math.random() * 0.05));
    } else {
      // Throttle blip on the way down
      if (duck) {
        duck.gain.cancelScheduledValues(t);
        duck.gain.setValueAtTime(duck.gain.value, t);
        duck.gain.linearRampToValueAtTime(1.45, t + 0.07);
        duck.gain.linearRampToValueAtTime(1, t + 0.34);
      }
      this.pop(0.3, 0.1);
    }
  }

  /* ---------------------------------------------------------------- ambient BGM */

  private startBgm(): void {
    const want = this.wantedBgm();
    const running = this.runningBgm();
    if (running && running !== want) this.stopBgm();
    if (want === 'red') this.startRedBgm();
    else if (want === 'xmas') this.startXmasBgm();
    else if (want === 'moss') this.startMossBgm();
    else if (want === 'space') this.startSpaceBgm();
    else this.startLabBgm();
  }

  private startLabBgm(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.bgm) {
      if (this.bgm && ctx) {
        this.bgm.bus.gain.cancelScheduledValues(ctx.currentTime);
        this.bgm.bus.gain.setTargetAtTime(0.5, ctx.currentTime, 0.8);
      }
      return;
    }
    const t = ctx.currentTime;
    const nodes: AudioNode[] = [];

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.setTargetAtTime(0.5, t, 1.0); // gentle fade-in
    bus.connect(this.master);
    nodes.push(bus);

    // Echo: gives the pad and bells space
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.52;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const fbLP = ctx.createBiquadFilter();
    fbLP.type = 'lowpass';
    fbLP.frequency.value = 1500;
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    delay.connect(fbLP);
    fbLP.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(bus);
    nodes.push(delay, fb, fbLP, wet);

    // Pad: four detuned voices through a slowly breathing low-pass
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 650;
    padFilter.Q.value = 0.6;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.13;
    padFilter.connect(padGain);
    padGain.connect(bus);
    padGain.connect(delay);
    nodes.push(padFilter, padGain);

    const types: OscillatorType[] = ['sine', 'triangle', 'sine', 'triangle'];
    const padOscs = BGM_CHORDS[0].map((note, i) => {
      const o = ctx.createOscillator();
      o.type = types[i % types.length];
      o.frequency.value = midiToHz(note);
      o.detune.value = (i % 2 === 0 ? -1 : 1) * (4 + i * 2);
      o.connect(padFilter);
      o.start(t);
      return o;
    });

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 260;
    lfo.connect(lfoDepth);
    lfoDepth.connect(padFilter.frequency);
    lfo.start(t);
    nodes.push(lfoDepth);

    const graph: BgmGraph = {
      bus,
      padOscs,
      padFilter,
      lfo,
      delay,
      timer: 0,
      nextChordAt: t + BGM_CHORD_SECONDS,
      chordIndex: 0,
      nextBellAt: t + 3,
      nodes,
    };
    graph.timer = window.setInterval(() => this.bgmTick(), 400);
    this.bgm = graph;
  }

  private bgmTick(): void {
    const ctx = this.ctx;
    const g = this.bgm;
    if (!ctx || !g || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (now >= g.nextChordAt) {
      g.chordIndex = (g.chordIndex + 1) % BGM_CHORDS.length;
      const chord = BGM_CHORDS[g.chordIndex];
      g.padOscs.forEach((o, i) => o.frequency.setTargetAtTime(midiToHz(chord[i]), now, 1.6)); // slow glide
      g.nextChordAt = now + BGM_CHORD_SECONDS;
    }
    if (now + 0.8 >= g.nextBellAt) {
      this.bell(Math.max(now, g.nextBellAt), BGM_BELL_SCALE[Math.floor(Math.random() * BGM_BELL_SCALE.length)]);
      g.nextBellAt += 2.4 + Math.random() * 3.6;
    }
  }

  /** Soft sine "lab" bell with a long decay, sent into the echo. */
  private bell(at: number, midi: number): void {
    const ctx = this.ctx;
    const g = this.bgm;
    if (!ctx || !g) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = midiToHz(midi);
    const o2 = ctx.createOscillator(); // faint overtone
    o2.type = 'sine';
    o2.frequency.value = midiToHz(midi) * 2.01;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.09, at + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0008, at + 3.2);
    const env2 = ctx.createGain();
    env2.gain.value = 0.25;
    o.connect(env);
    o2.connect(env2);
    env2.connect(env);
    env.connect(g.bus);
    env.connect(g.delay);
    o.start(at);
    o2.start(at);
    o.stop(at + 3.3);
    o2.stop(at + 3.3);
    o.onended = () => {
      env.disconnect();
      env2.disconnect();
    };
  }

  /* ---------------------------------------------------------------- Deep Space BGM */

  private startSpaceBgm(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    if (this.spaceBgm) {
      this.spaceBgm.bus.gain.cancelScheduledValues(ctx.currentTime);
      this.spaceBgm.bus.gain.setTargetAtTime(0.5, ctx.currentTime, 0.8);
      return;
    }
    const t = ctx.currentTime;
    const nodes: AudioNode[] = [];
    const lfos: OscillatorNode[] = [];
    const chord = SPACE_CHORDS[0];

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.setTargetAtTime(0.5, t, 2.2); // very slow fade-in
    bus.connect(this.master);
    nodes.push(bus);

    // Long, dark cathedral-of-space reverb (procedural impulse, no audio file)
    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeImpulse(ctx, 5.5, 2.1);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.7;
    reverb.connect(reverbWet);
    reverbWet.connect(bus);
    nodes.push(reverb, reverbWet);

    // Slow swell: the whole pad breathes in and out over ~22 s
    const swell = ctx.createGain();
    swell.gain.value = 0.62;
    swell.connect(bus);
    swell.connect(reverb);
    const swellLfo = ctx.createOscillator();
    swellLfo.frequency.value = 0.045;
    const swellDepth = ctx.createGain();
    swellDepth.gain.value = 0.34;
    swellLfo.connect(swellDepth);
    swellDepth.connect(swell.gain);
    swellLfo.start(t);
    lfos.push(swellLfo);
    nodes.push(swell, swellDepth);

    // Pad: five chord notes, two detuned voices each, through a slowly opening low-pass
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 560;
    padFilter.Q.value = 0.5;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.085;
    padFilter.connect(padGain);
    padGain.connect(swell);
    const filterLfo = ctx.createOscillator();
    filterLfo.frequency.value = 0.031;
    const filterDepth = ctx.createGain();
    filterDepth.gain.value = 300;
    filterLfo.connect(filterDepth);
    filterDepth.connect(padFilter.frequency);
    filterLfo.start(t);
    lfos.push(filterLfo);
    nodes.push(padFilter, padGain, filterDepth);

    const voices: OscillatorNode[] = [];
    chord.forEach((note, i) => {
      for (let k = 0; k < 2; k++) {
        const o = ctx.createOscillator();
        o.type = k === 0 ? 'sine' : 'triangle';
        o.frequency.value = midiToHz(note);
        o.detune.value = (k === 0 ? -1 : 1) * (5 + i * 1.5);
        o.connect(padFilter);
        o.start(t);
        voices.push(o);
      }
    });

    // Deep drone: root and the octave below it
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.17;
    const droneLP = ctx.createBiquadFilter();
    droneLP.type = 'lowpass';
    droneLP.frequency.value = 180;
    droneLP.connect(droneGain);
    droneGain.connect(swell);
    nodes.push(droneLP, droneGain);
    const drone = [chord[0] - 12, chord[0]].map((note) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = midiToHz(note);
      o.connect(droneLP);
      o.start(t);
      return o;
    });

    // Shimmer: chord tones two octaves up, each fading in and out on its own slow tremolo
    const shimmerBus = ctx.createGain();
    shimmerBus.gain.value = 1;
    shimmerBus.connect(bus);
    shimmerBus.connect(reverb);
    nodes.push(shimmerBus);
    const shimmerRates = [0.11, 0.073, 0.137];
    const shimmer = [2, 3, 4].map((ci, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = midiToHz(chord[ci] + 24);
      const g = ctx.createGain();
      g.gain.value = 0.012;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = shimmerRates[i];
      const depth = ctx.createGain();
      depth.gain.value = 0.011;
      lfo.connect(depth);
      depth.connect(g.gain);
      o.connect(g);
      g.connect(shimmerBus);
      o.start(t);
      lfo.start(t);
      lfos.push(lfo);
      nodes.push(g, depth);
      return o;
    });

    // Solar wind: very quiet band-passed noise drifting up and down
    const air = ctx.createBufferSource();
    air.buffer = this.noiseBuf;
    air.loop = true;
    const airBP = ctx.createBiquadFilter();
    airBP.type = 'bandpass';
    airBP.frequency.value = 700;
    airBP.Q.value = 0.9;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.03;
    air.connect(airBP);
    airBP.connect(airGain);
    airGain.connect(swell);
    const airLfo = ctx.createOscillator();
    airLfo.frequency.value = 0.027;
    const airDepth = ctx.createGain();
    airDepth.gain.value = 450;
    airLfo.connect(airDepth);
    airDepth.connect(airBP.frequency);
    air.start(t);
    airLfo.start(t);
    lfos.push(airLfo);
    nodes.push(airBP, airGain, airDepth);

    const graph: SpaceBgmGraph = {
      bus,
      reverb,
      voices,
      shimmer,
      drone,
      lfos,
      air,
      timer: 0,
      nextChordAt: t + SPACE_CHORD_SECONDS,
      chordIndex: 0,
      nextStarAt: t + 4,
      nodes,
    };
    graph.timer = window.setInterval(() => this.spaceBgmTick(), 500);
    this.spaceBgm = graph;
  }

  private spaceBgmTick(): void {
    const ctx = this.ctx;
    const g = this.spaceBgm;
    if (!ctx || !g || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (now >= g.nextChordAt) {
      g.chordIndex = (g.chordIndex + 1) % SPACE_CHORDS.length;
      const chord = SPACE_CHORDS[g.chordIndex];
      g.voices.forEach((o, i) => o.frequency.setTargetAtTime(midiToHz(chord[i >> 1]), now, 3.5)); // slow glide between chords
      g.drone[0].frequency.setTargetAtTime(midiToHz(chord[0] - 12), now, 3.5);
      g.drone[1].frequency.setTargetAtTime(midiToHz(chord[0]), now, 3.5);
      g.shimmer.forEach((o, i) => o.frequency.setTargetAtTime(midiToHz(chord[i + 2] + 24), now, 4.5));
      g.nextChordAt = now + SPACE_CHORD_SECONDS;
    }
    if (now + 0.8 >= g.nextStarAt) {
      this.starNote(Math.max(now, g.nextStarAt), SPACE_STAR_SCALE[Math.floor(Math.random() * SPACE_STAR_SCALE.length)]);
      g.nextStarAt += 3.2 + Math.random() * 5;
    }
  }

  /** Sparse, glassy "starlight" note: slow bloom, long decay, random stereo position, drowned in reverb. */
  private starNote(at: number, midi: number): void {
    const ctx = this.ctx;
    const g = this.spaceBgm;
    if (!ctx || !g) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = midiToHz(midi);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = midiToHz(midi) * 1.5; // airy fifth overtone
    const env2 = ctx.createGain();
    env2.gain.value = 0.18;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.035, at + 1.3);
    env.gain.exponentialRampToValueAtTime(0.0006, at + 7);
    o.connect(env);
    o2.connect(env2);
    env2.connect(env);
    let tail: AudioNode = env;
    if (typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.6 - 0.8;
      env.connect(pan);
      tail = pan;
    }
    tail.connect(g.bus);
    tail.connect(g.reverb);
    o.start(at);
    o2.start(at);
    o.stop(at + 7.2);
    o2.stop(at + 7.2);
    o.onended = () => {
      env.disconnect();
      env2.disconnect();
      if (tail !== env) tail.disconnect();
    };
  }

  private stopSpaceBgm(): void {
    const g = this.spaceBgm;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    this.spaceBgm = null;
    window.clearInterval(g.timer);
    const t = ctx.currentTime;
    g.bus.gain.cancelScheduledValues(t);
    g.bus.gain.setTargetAtTime(0, t, 0.3);
    window.setTimeout(() => {
      for (const o of [...g.voices, ...g.shimmer, ...g.drone, ...g.lfos]) {
        try {
          o.stop();
        } catch {
          /* already stopped */
        }
      }
      try {
        g.air.stop();
      } catch {
        /* already stopped */
      }
      for (const n of g.nodes) {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    }, 1800);
  }

  /* ---------------------------------------------------------------- Red Room BGM */

  /** Procedural stereo room impulse (decaying noise, no audio file): warm, dark reverb tail. */
  private makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.35; // one-pole low-pass: velvety, no hiss
        d[i] = lp * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  private startRedBgm(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (this.redBgm) {
      this.redBgm.bus.gain.cancelScheduledValues(ctx.currentTime);
      this.redBgm.bus.gain.setTargetAtTime(0.55, ctx.currentTime, 0.8);
      return;
    }
    const t = ctx.currentTime;
    const nodes: AudioNode[] = [];

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.setTargetAtTime(0.55, t, 1.4);
    bus.connect(this.master);
    nodes.push(bus);

    // Warm reverb send
    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeImpulse(ctx, 3.2, 2.6);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.55;
    reverb.connect(reverbWet);
    reverbWet.connect(bus);
    nodes.push(reverb, reverbWet);

    // Tape-style dotted-eighth delay, darkened on every repeat
    const delay = ctx.createDelay(2);
    delay.delayTime.value = RED_BEAT * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.42;
    const fbLP = ctx.createBiquadFilter();
    fbLP.type = 'lowpass';
    fbLP.frequency.value = 1700;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.4;
    delay.connect(fbLP);
    fbLP.connect(fb);
    fb.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(bus);
    delayWet.connect(reverb);
    nodes.push(delay, fb, fbLP, delayWet);

    // Chord pad bus: detuned saws through a slowly breathing low-pass
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 820;
    padFilter.Q.value = 0.9;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.1;
    padFilter.connect(padGain);
    padGain.connect(bus);
    padGain.connect(reverb);
    padGain.connect(delay);
    nodes.push(padFilter, padGain);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 320;
    lfo.connect(lfoDepth);
    lfoDepth.connect(padFilter.frequency);
    lfo.start(t);
    nodes.push(lfoDepth);

    const graph: RedBgmGraph = {
      bus,
      padFilter,
      delay,
      reverb,
      lfo,
      timer: 0,
      nextChordAt: t + 0.1,
      chordIndex: -1,
      nextBassAt: t + 0.1,
      bassStep: 0,
      nextMelodyAt: t + RED_BEAT * 6,
      nodes,
    };
    graph.timer = window.setInterval(() => this.redBgmTick(), 300);
    this.redBgm = graph;
    this.redBgmTick();
  }

  /** Look-ahead scheduler: chords every 8 beats, syncopated sub-bass, sparse melody notes. */
  private redBgmTick(): void {
    const ctx = this.ctx;
    const g = this.redBgm;
    if (!ctx || !g || ctx.state !== 'running') return;
    const horizon = ctx.currentTime + 1.2;

    while (g.nextChordAt < horizon) {
      g.chordIndex = (g.chordIndex + 1) % RED_CHORDS.length;
      this.redPad(g.nextChordAt, RED_CHORDS[g.chordIndex]);
      g.nextChordAt += RED_CHORD_BEATS * RED_BEAT;
    }
    // Sub-bass pattern per chord (in beats): 0 (long), 3.5 (short), 5 (medium), 7 (pickup)
    const pattern: [number, number][] = [[0, 2.8], [3.5, 1.2], [5, 1.8], [7, 0.8]];
    while (g.nextBassAt < horizon) {
      const chord = RED_CHORDS[Math.max(0, g.chordIndex)];
      const barStart = g.nextBassAt - pattern[g.bassStep][0] * RED_BEAT;
      const [beat, len] = pattern[g.bassStep];
      const midi = g.bassStep === 3 ? chord.bass + 12 : chord.bass;
      this.redBass(barStart + beat * RED_BEAT, midi, len * RED_BEAT);
      g.bassStep = (g.bassStep + 1) % pattern.length;
      const next = pattern[g.bassStep][0];
      g.nextBassAt = g.bassStep === 0 ? barStart + RED_CHORD_BEATS * RED_BEAT : barStart + next * RED_BEAT;
    }
    while (g.nextMelodyAt < horizon) {
      const note = RED_MELODY[Math.floor(Math.random() * RED_MELODY.length)];
      this.redKey(g.nextMelodyAt, note);
      g.nextMelodyAt += RED_BEAT * (3 + Math.floor(Math.random() * 4));
    }
  }

  /** Velvety pad chord: two detuned saws per tone, slow attack, long release. */
  private redPad(at: number, chord: RedChord): void {
    const ctx = this.ctx;
    const g = this.redBgm;
    if (!ctx || !g) return;
    const dur = RED_CHORD_BEATS * RED_BEAT;
    chord.voicing.forEach((note, i) => {
      for (const det of [-9, 8]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midiToHz(note);
        o.detune.value = det + i * 1.5;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0, at);
        env.gain.linearRampToValueAtTime(0.5, at + 1.6);
        env.gain.setValueAtTime(0.5, at + dur - 0.4);
        env.gain.linearRampToValueAtTime(0, at + dur + 2.2);
        o.connect(env);
        env.connect(g.padFilter);
        o.start(at);
        o.stop(at + dur + 2.3);
        o.onended = () => env.disconnect();
      }
    });
  }

  /** Deep sine sub with a soft triangle overtone; slow attack so it thumps without clicking. */
  private redBass(at: number, midi: number, len: number): void {
    const ctx = this.ctx;
    const g = this.redBgm;
    if (!ctx || !g) return;
    const hz = midiToHz(midi);
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = hz;
    const tri = ctx.createOscillator();
    tri.type = 'triangle';
    tri.frequency.value = hz * 2;
    const triGain = ctx.createGain();
    triGain.gain.value = 0.18;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.62, at + 0.05);
    env.gain.exponentialRampToValueAtTime(0.28, at + len * 0.7);
    env.gain.linearRampToValueAtTime(0, at + len + 0.25);
    sub.connect(env);
    tri.connect(triGain);
    triGain.connect(env);
    env.connect(g.bus);
    sub.start(at);
    tri.start(at);
    sub.stop(at + len + 0.3);
    tri.stop(at + len + 0.3);
    sub.onended = () => {
      env.disconnect();
      triGain.disconnect();
    };
  }

  /** Soft electric-piano-ish note (sine + 2:1 FM-like overtone), drenched in delay and reverb. */
  private redKey(at: number, midi: number): void {
    const ctx = this.ctx;
    const g = this.redBgm;
    if (!ctx || !g) return;
    const hz = midiToHz(midi);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = hz;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = hz * 2;
    const o2Gain = ctx.createGain();
    o2Gain.gain.setValueAtTime(0.35, at);
    o2Gain.gain.exponentialRampToValueAtTime(0.01, at + 0.9);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.07, at + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0008, at + 3.4);
    o.connect(env);
    o2.connect(o2Gain);
    o2Gain.connect(env);
    env.connect(g.bus);
    env.connect(g.delay);
    env.connect(g.reverb);
    o.start(at);
    o2.start(at);
    o.stop(at + 3.5);
    o2.stop(at + 3.5);
    o.onended = () => {
      env.disconnect();
      o2Gain.disconnect();
    };
  }

  private stopRedBgm(): void {
    const g = this.redBgm;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    this.redBgm = null;
    window.clearInterval(g.timer);
    const t = ctx.currentTime;
    g.bus.gain.cancelScheduledValues(t);
    g.bus.gain.setTargetAtTime(0, t, 0.2);
    window.setTimeout(() => {
      try {
        g.lfo.stop();
      } catch {
        /* already stopped */
      }
      for (const n of g.nodes) {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    }, 1200);
  }

  /* ---------------------------------------------------------------- Christmas BGM */

  /** Plays public/christmas-bgm.mp3 on loop; any load / decode failure falls back to synthesized celesta bells. */
  private startXmasBgm(): void {
    if (this.xmasAudio || this.xmasBells) {
      this.resumeXmasAudio();
      return;
    }
    if (typeof Audio === 'undefined') {
      this.startXmasBells();
      return;
    }
    const a = new Audio(`${import.meta.env.BASE_URL}christmas-bgm.mp3`);
    a.loop = true;
    a.volume = XMAS_MP3_VOLUME;
    a.preload = 'auto';
    a.addEventListener('error', () => this.xmasFallback(a));
    this.xmasAudio = a;
    if (document.hidden) return; // starts when the app comes back to the foreground
    a.play().catch((err: unknown) => {
      // Autoplay blocked: keep the element, the next gesture retries. Anything else (404, bad format): bells.
      if ((err as { name?: string } | null)?.name !== 'NotAllowedError') this.xmasFallback(a);
    });
  }

  private resumeXmasAudio(): void {
    const a = this.xmasAudio;
    if (!a || document.hidden || !this.settings.bgm || !a.paused) return;
    a.play().catch(() => {});
  }

  private xmasFallback(failed: HTMLAudioElement): void {
    if (this.xmasAudio !== failed) return;
    failed.pause();
    failed.removeAttribute('src');
    failed.load();
    this.xmasAudio = null;
    if (this.settings.bgm && this.xmasMode && this.ctx && this.unlocked) this.startXmasBells();
  }

  private startXmasBells(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.xmasBells) return;
    const t = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.setTargetAtTime(0.5, t, 1.0);
    bus.connect(this.master);
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = XMAS_STEP * 1.5;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const wet = ctx.createGain();
    wet.gain.value = 0.4;
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(bus);
    const g: XmasBellGraph = { bus, delay, nodes: [bus, delay, fb, wet], timer: 0, nextAt: t + 0.4, step: 0 };
    g.timer = window.setInterval(() => this.xmasBellTick(), 250);
    this.xmasBells = g;
    this.xmasBellTick();
  }

  private xmasBellTick(): void {
    const g = this.xmasBells;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    while (g.nextAt < ctx.currentTime + 1.2) {
      const note = XMAS_MELODY[g.step % XMAS_MELODY.length];
      if (note > 0) this.xmasBell(g.nextAt, note);
      g.nextAt += XMAS_STEP;
      g.step++;
    }
  }

  /** One celesta bell: sine fundamental + soft octave, fast attack, long decay. */
  private xmasBell(at: number, midi: number): void {
    const g = this.xmasBells;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(0.09, at + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 1.8);
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.3;
    o1.connect(env);
    o2.connect(g2);
    g2.connect(env);
    env.connect(g.bus);
    env.connect(g.delay);
    o1.start(at);
    o2.start(at);
    o1.stop(at + 1.9);
    o2.stop(at + 1.9);
    o1.onended = () => {
      env.disconnect();
      g2.disconnect();
    };
  }

  private stopXmasBgm(): void {
    const a = this.xmasAudio;
    if (a) {
      this.xmasAudio = null;
      a.pause();
      a.removeAttribute('src');
      a.load();
    }
    const g = this.xmasBells;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    this.xmasBells = null;
    window.clearInterval(g.timer);
    const t = ctx.currentTime;
    g.bus.gain.cancelScheduledValues(t);
    g.bus.gain.setTargetAtTime(0, t, 0.2);
    window.setTimeout(() => {
      for (const n of g.nodes) {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    }, 1200);
  }

  /* ---------------------------------------------------------------- Moss Green BGM */

  private startMossBgm(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (this.mossBgm) {
      this.mossBgm.bus.gain.cancelScheduledValues(ctx.currentTime);
      this.mossBgm.bus.gain.setTargetAtTime(0.55, ctx.currentTime, 0.8);
      return;
    }
    const t = ctx.currentTime;
    const nodes: AudioNode[] = [];

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.setTargetAtTime(0.55, t, 1.6); // slow fade-in
    bus.connect(this.master);
    nodes.push(bus);

    // Airy, bright-ish room reverb (shorter decay than the Red Room)
    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeImpulse(ctx, 2.8, 2.2);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.5;
    reverb.connect(reverbWet);
    reverbWet.connect(bus);
    nodes.push(reverb, reverbWet);

    // Soft dotted-eighth echo that gets darker with every repeat
    const delay = ctx.createDelay(2);
    delay.delayTime.value = MOSS_BEAT * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const fbLP = ctx.createBiquadFilter();
    fbLP.type = 'lowpass';
    fbLP.frequency.value = 2200;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.3;
    delay.connect(fbLP);
    fbLP.connect(fb);
    fb.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(bus);
    delayWet.connect(reverb);
    nodes.push(delay, fb, fbLP, delayWet);

    // Electric-piano bus with a gentle tremolo (the classic suitcase-piano wobble)
    const keys = ctx.createGain();
    keys.gain.value = 0.8;
    keys.connect(bus);
    keys.connect(reverb);
    keys.connect(delay);
    const trem = ctx.createOscillator();
    trem.frequency.value = 4.2;
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.18;
    trem.connect(tremDepth);
    tremDepth.connect(keys.gain);
    trem.start(t);
    nodes.push(keys, tremDepth);

    // Warm triangle pad under the keys, with a slowly breathing low-pass
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 1000;
    padFilter.Q.value = 0.6;
    const padGain = ctx.createGain();
    padGain.gain.value = 0.11;
    padFilter.connect(padGain);
    padGain.connect(bus);
    padGain.connect(reverb);
    nodes.push(padFilter, padGain);

    const breathe = ctx.createOscillator();
    breathe.frequency.value = 0.06;
    const breatheDepth = ctx.createGain();
    breatheDepth.gain.value = 360;
    breathe.connect(breatheDepth);
    breatheDepth.connect(padFilter.frequency);
    breathe.start(t);
    nodes.push(breatheDepth);

    const graph: MossBgmGraph = {
      bus,
      keys,
      padFilter,
      delay,
      reverb,
      lfos: [trem, breathe],
      timer: 0,
      nextChordAt: t + 0.1,
      chordIndex: -1,
      nextMelodyAt: t + MOSS_BEAT * 5,
      nextDropAt: t + MOSS_BEAT * 7,
      nodes,
    };
    graph.timer = window.setInterval(() => this.mossBgmTick(), 300);
    this.mossBgm = graph;
    this.mossBgmTick();
  }

  /** Look-ahead scheduler: a chord every 8 beats, sparse melody notes and occasional water-drop chimes. */
  private mossBgmTick(): void {
    const ctx = this.ctx;
    const g = this.mossBgm;
    if (!ctx || !g || ctx.state !== 'running') return;
    const horizon = ctx.currentTime + 1.2;

    while (g.nextChordAt < horizon) {
      g.chordIndex = (g.chordIndex + 1) % MOSS_CHORDS.length;
      const chord = MOSS_CHORDS[g.chordIndex];
      const at = g.nextChordAt;
      this.mossPad(at, chord);
      this.mossBass(at, chord.bass, MOSS_BEAT * 3.6);
      this.mossBass(at + MOSS_BEAT * 4.5, chord.bass + 7, MOSS_BEAT * 2.4);
      // Slightly strummed electric-piano chord, re-struck half-way through the bar
      chord.voicing.forEach((note, i) => {
        this.mossKey(at + i * 0.05, note, 0.075, 3.6);
        this.mossKey(at + MOSS_BEAT * 4 + i * 0.05, note, 0.05, 3.0);
      });
      g.nextChordAt += MOSS_CHORD_BEATS * MOSS_BEAT;
    }
    while (g.nextMelodyAt < horizon) {
      this.mossKey(g.nextMelodyAt, MOSS_MELODY[Math.floor(Math.random() * MOSS_MELODY.length)], 0.06, 3.2);
      g.nextMelodyAt += MOSS_BEAT * (3 + Math.floor(Math.random() * 4));
    }
    while (g.nextDropAt < horizon) {
      this.mossDrop(g.nextDropAt, 1100 + Math.random() * 900);
      g.nextDropAt += MOSS_BEAT * (5 + Math.random() * 6);
    }
  }

  /** Warm triangle pad: two detuned voices per chord tone, slow swell, long release. */
  private mossPad(at: number, chord: MossChord): void {
    const ctx = this.ctx;
    const g = this.mossBgm;
    if (!ctx || !g) return;
    const dur = MOSS_CHORD_BEATS * MOSS_BEAT;
    chord.voicing.forEach((note, i) => {
      for (const det of [-6, 7]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = midiToHz(note - 12);
        o.detune.value = det + i;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0, at);
        env.gain.linearRampToValueAtTime(0.5, at + 2.2);
        env.gain.setValueAtTime(0.5, at + dur - 0.5);
        env.gain.linearRampToValueAtTime(0, at + dur + 2.4);
        o.connect(env);
        env.connect(g.padFilter);
        o.start(at);
        o.stop(at + dur + 2.5);
        o.onended = () => env.disconnect();
      }
    });
  }

  /** Round sine bass with a soft attack (no clicks). */
  private mossBass(at: number, midi: number, len: number): void {
    const ctx = this.ctx;
    const g = this.mossBgm;
    if (!ctx || !g) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = midiToHz(midi);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.4, at + 0.06);
    env.gain.exponentialRampToValueAtTime(0.14, at + len * 0.7);
    env.gain.linearRampToValueAtTime(0, at + len + 0.3);
    o.connect(env);
    env.connect(g.bus);
    o.start(at);
    o.stop(at + len + 0.35);
    o.onended = () => env.disconnect();
  }

  /** Electric-piano tone: sine body + 2x overtone + a short "tine" partial at 4x (bell-like attack). */
  private mossKey(at: number, midi: number, level: number, decay: number): void {
    const ctx = this.ctx;
    const g = this.mossBgm;
    if (!ctx || !g) return;
    const hz = midiToHz(midi);
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.value = hz;
    const mid = ctx.createOscillator();
    mid.type = 'triangle';
    mid.frequency.value = hz * 2;
    const midGain = ctx.createGain();
    midGain.gain.setValueAtTime(0.28, at);
    midGain.gain.exponentialRampToValueAtTime(0.01, at + 1.1);
    const tine = ctx.createOscillator();
    tine.type = 'sine';
    tine.frequency.value = hz * 4;
    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0.14, at);
    tineGain.gain.exponentialRampToValueAtTime(0.002, at + 0.28);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(level, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0008, at + decay);
    body.connect(env);
    mid.connect(midGain);
    midGain.connect(env);
    tine.connect(tineGain);
    tineGain.connect(env);
    env.connect(g.keys);
    for (const o of [body, mid, tine]) {
      o.start(at);
      o.stop(at + decay + 0.1);
    }
    body.onended = () => {
      env.disconnect();
      midGain.disconnect();
      tineGain.disconnect();
    };
  }

  /** Nature-lab water drop: a short sine "plink" with a quick downward pitch bend, into echo and reverb. */
  private mossDrop(at: number, hz: number): void {
    const ctx = this.ctx;
    const g = this.mossBgm;
    if (!ctx || !g) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(hz * 1.5, at);
    o.frequency.exponentialRampToValueAtTime(hz, at + 0.09);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.05, at + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0006, at + 0.7);
    o.connect(env);
    env.connect(g.bus);
    env.connect(g.delay);
    env.connect(g.reverb);
    o.start(at);
    o.stop(at + 0.75);
    o.onended = () => env.disconnect();
  }

  private stopMossBgm(): void {
    const g = this.mossBgm;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    this.mossBgm = null;
    window.clearInterval(g.timer);
    const t = ctx.currentTime;
    g.bus.gain.cancelScheduledValues(t);
    g.bus.gain.setTargetAtTime(0, t, 0.2);
    window.setTimeout(() => {
      for (const l of g.lfos) {
        try {
          l.stop();
        } catch {
          /* already stopped */
        }
      }
      for (const n of g.nodes) {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    }, 1200);
  }

  private stopBgm(): void {
    this.stopXmasBgm();
    this.stopRedBgm();
    this.stopMossBgm();
    this.stopSpaceBgm();
    const g = this.bgm;
    const ctx = this.ctx;
    if (!g || !ctx) return;
    this.bgm = null;
    window.clearInterval(g.timer);
    const t = ctx.currentTime;
    g.bus.gain.cancelScheduledValues(t);
    g.bus.gain.setTargetAtTime(0, t, 0.15);
    window.setTimeout(() => {
      for (const o of [...g.padOscs, g.lfo]) {
        try {
          o.stop();
        } catch {
          /* already stopped */
        }
      }
      for (const n of g.nodes) {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
    }, 900);
  }

  /* ---------------------------------------------------------------- UI sound effects */

  /** Crisp mechanical button click. */
  playClick(): void {
    const ctx = this.ctx;
    if (!this.ready || !ctx || !this.sfxBus || !this.noiseBuf || !this.settings.sfx) return;
    const t = ctx.currentTime;
    const detune = 1 + (Math.random() - 0.5) * 0.06;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(this.sfxBus);
    src.start(t, Math.random() * 1.5, 0.03);

    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1700 * detune, t);
    o.frequency.exponentialRampToValueAtTime(650 * detune, t + 0.035);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.3, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    o.connect(og);
    og.connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.06);

    const th = ctx.createOscillator(); // the "thock" of the switch body
    th.type = 'sine';
    th.frequency.setValueAtTime(200 * detune, t);
    th.frequency.exponentialRampToValueAtTime(90, t + 0.05);
    const thg = ctx.createGain();
    thg.gain.setValueAtTime(0.28, t);
    thg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    th.connect(thg);
    thg.connect(this.sfxBus);
    th.start(t);
    th.stop(t + 0.08);
    th.onended = () => {
      ng.disconnect();
      og.disconnect();
      thg.disconnect();
    };
  }

  /** Subtle rotary-ratchet tick for sliders, throttled to ~27 ticks per second. `fraction` (0..1) nudges the pitch. */
  playSliderTick(fraction = 0.5): void {
    if (!this.settings.sfx) return;
    const now = performance.now();
    if (now - this.lastSliderTickAt < SLIDER_MIN_INTERVAL_MS) return;
    const ctx = this.ctx;
    if (!this.ready || !ctx || !this.sfxBus || !this.noiseBuf) return;
    this.lastSliderTickAt = now;
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3000 + clamp(fraction, 0, 1) * 1800;
    bp.Q.value = 2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.3, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxBus);
    src.start(t, Math.random() * 1.5, 0.02);

    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 1500 + clamp(fraction, 0, 1) * 1300; // pitch rises as the slider goes up
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.13, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
    o.connect(og);
    og.connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.025);
    o.onended = () => {
      ng.disconnect();
      og.disconnect();
    };
  }

  /* ---------------------------------------------------------------- global event delegation */

  private static CLICKABLE = 'button, [role="button"], [role="tab"], summary, input[type="checkbox"], input[type="radio"]';

  private onDocClick = (e: MouseEvent): void => {
    if (!this.settings.sfx) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const el = target.closest(SoundEngine.CLICKABLE);
    if (!el) return;
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
    if (el.closest('[data-sfx="none"]')) return; // elements that make their own sound (gear shifts)
    this.playClick();
  };

  private onDocChange = (e: Event): void => {
    const t = e.target;
    if (t instanceof HTMLSelectElement && !t.closest('[data-sfx="none"]')) this.playClick(); // material / voice pickers
  };

  private onDocInput = (e: Event): void => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.type !== 'range') return;
    const min = parseFloat(t.min || '0');
    const max = parseFloat(t.max || '100');
    const v = parseFloat(t.value);
    this.playSliderTick(max > min ? (v - min) / (max - min) : 0.5);
  };
}

export const soundEngine = new SoundEngine();
