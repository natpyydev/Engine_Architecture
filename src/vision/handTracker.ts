import type { HandLandmarker } from '@mediapipe/tasks-vision';

/**
 * MediaPipe hand tracking + smoothed gesture recognition for the optional Hand Control mode.
 *
 *  - One-hand pinch (thumb tip + index tip) and drag ........ orbit the camera
 *  - Two hands, distance between the palms ................... explode amount 0-100 %
 *  - Open hand (4+ fingers), vertical position ............... engine rpm / throttle 500-7000
 *  - Thumbs up or peace sign (cooldown) ...................... shift up
 *  - Closed fist held 0.6 s .................................. play / pause
 */

// ---------------------------------------------------------------------------------------------------------------
// Model / wasm loading (local copy first, Google / jsDelivr CDN as a fallback)
// ---------------------------------------------------------------------------------------------------------------

const TASKS_VISION_VERSION = '0.10.21';
const CDN_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`;
const CDN_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const localUrl = (path: string): string => new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href;

/** True when the URL really serves a file (dev servers answer unknown paths with index.html, so check the type). */
async function exists(url: string): Promise<boolean> {
  const ctl = new AbortController();
  try {
    const res = await fetch(url, { signal: ctl.signal });
    const type = res.headers.get('content-type') ?? '';
    return res.ok && !type.includes('text/html');
  } catch {
    return false;
  } finally {
    ctl.abort(); // headers are enough, do not download the body
  }
}

export interface Landmark {
  x: number;
  y: number;
  z: number;
}
export type Hand = Landmark[];

export class HandTracker {
  private constructor(private landmarker: HandLandmarker) {}

  static async create(): Promise<HandTracker> {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const localWasm = localUrl('mediapipe/wasm');
    const wasmBase = (await exists(`${localWasm}/vision_wasm_internal.wasm`)) ? localWasm : CDN_WASM;
    const localModel = localUrl('mediapipe/hand_landmarker.task');
    const modelAssetPath = (await exists(localModel)) ? localModel : CDN_MODEL;

    const fileset = await FilesetResolver.forVisionTasks(wasmBase);
    const make = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        numHands: 2,
        runningMode: 'VIDEO',
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    let landmarker: HandLandmarker;
    try {
      landmarker = await make('GPU');
    } catch {
      landmarker = await make('CPU'); // WebViews / GPUs without the needed WebGL features
    }
    return new HandTracker(landmarker);
  }

  /** `timestampMs` must increase between calls (use the requestAnimationFrame timestamp). */
  detect(video: HTMLVideoElement, timestampMs: number): Hand[] {
    return this.landmarker.detectForVideo(video, timestampMs).landmarks;
  }

  close(): void {
    this.landmarker.close();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Landmarks
// ---------------------------------------------------------------------------------------------------------------

export const FINGERTIPS = [4, 8, 12, 16, 20] as const;

/** The 21-point hand skeleton. */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/** Light exponential smoothing that keeps each hand's identity between frames (nearest wrist). */
export class LandmarkSmoother {
  private prev: Hand[] = [];
  constructor(private alpha = 0.55) {}

  reset(): void {
    this.prev = [];
  }

  apply(hands: Hand[]): Hand[] {
    const out: Hand[] = [];
    const used = new Set<number>();
    for (const h of hands) {
      let best = -1;
      let bestD = 0.25;
      this.prev.forEach((p, i) => {
        if (used.has(i)) return;
        const d = Math.hypot(p[0].x - h[0].x, p[0].y - h[0].y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      if (best >= 0) {
        used.add(best);
        const p = this.prev[best];
        const a = this.alpha;
        out.push(h.map((l, i) => ({ x: p[i].x + (l.x - p[i].x) * a, y: p[i].y + (l.y - p[i].y) * a, z: l.z })));
      } else {
        out.push(h.map((l) => ({ x: l.x, y: l.y, z: l.z })));
      }
    }
    this.prev = out;
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Gesture engine
// ---------------------------------------------------------------------------------------------------------------

export interface GestureActions {
  /** Screen-space drag, as fractions of the view (+x right, +y down), already mirror-corrected. */
  orbit: (dx: number, dy: number) => void;
  /** 0..1 */
  setExplode: (amount: number) => void;
  /** 500..7000 */
  setRpm: (rpm: number) => void;
  shiftUp: () => void;
  togglePlay: () => void;
}

export type GestureKind = 'none' | 'idle' | 'pinch' | 'spread' | 'open' | 'fist' | 'shift';

export interface GestureStatus {
  kind: GestureKind;
  /** Text of the readout pill, e.g. "Pinch: Orbiting" */
  label: string;
}

type Pose = 'pinch' | 'open' | 'fist' | 'thumbsUp' | 'peace' | 'other';

const PINCH_ENTER = 0.3; // thumb-index distance / palm size
const PINCH_EXIT = 0.48;
const POSE_FRAMES = 3; // frames a pose must persist before it counts
const LOSS_MS = 400; // forget gesture state after the hands left the view
const FIST_HOLD_MS = 600;
const FIST_COOLDOWN_MS = 1000;
const SHIFT_HOLD_MS = 150;
const SHIFT_COOLDOWN_MS = 1000;
const ORBIT_DEADZONE = 0.0015;
const RPM_Y_TOP = 0.2; // palm this high (fraction of the frame) = 7000 rpm
const RPM_Y_BOTTOM = 0.8; // ... and this low = 500 rpm
const SPREAD_MIN = 0.25; // palm distance in frame heights: hands together = 0 %
const SPREAD_MAX = 0.95; // hands wide apart = 100 %
const RPM_MIN = 500;
const RPM_MAX = 7000;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

interface Features {
  pinchRatio: number;
  extended: [boolean, boolean, boolean, boolean]; // index, middle, ring, pinky
  thumbExt: boolean;
  thumbUp: boolean;
  extCount: number; // of 5 digits
  palm: { x: number; y: number };
  indexReach: number;
}

export class GestureEngine {
  private lastSeen = 0;
  private mode: 'none' | 'one' | 'two' = 'none';

  // pinch / orbit
  private pinching = false;
  private pinchPos: { x: number; y: number } | null = null;
  private pinchPrev: { x: number; y: number } | null = null;

  // pose debouncing
  private candidate: Pose = 'other';
  private candidateCount = 0;
  private stable: Pose = 'other';

  // fist
  private fistStart: number | null = null;
  private fistFired = false;
  private lastFist = -1e9;

  // shift triggers
  private shiftPose: Pose | null = null;
  private shiftStart = 0;
  private shiftFired = false;
  private lastShift = -1e9;

  // smoothed analogue values
  private rpmSmooth: number | null = null;
  private spreadSmooth: number | null = null;
  private lastRpm = -1;
  private lastExplode = -1;

  constructor(private getActions: () => GestureActions) {}

  reset(): void {
    this.mode = 'none';
    this.pinching = false;
    this.pinchPos = this.pinchPrev = null;
    this.candidate = this.stable = 'other';
    this.candidateCount = 0;
    this.fistStart = null;
    this.fistFired = false;
    this.shiftPose = null;
    this.shiftFired = false;
    this.rpmSmooth = this.spreadSmooth = null;
    this.lastRpm = this.lastExplode = -1;
  }

  /** `aspect` = video width / height (landmarks are normalised per axis). `now` in ms. */
  update(hands: Hand[], now: number, aspect: number): GestureStatus {
    if (hands.length === 0) {
      if (this.mode !== 'none' && now - this.lastSeen > LOSS_MS) this.reset();
      return { kind: 'none', label: 'Show your hand' };
    }
    this.lastSeen = now;
    if (hands.length >= 2) {
      this.enter('two');
      return this.twoHands(hands[0], hands[1], aspect);
    }
    this.enter('one');
    return this.oneHand(hands[0], now, aspect);
  }

  private enter(mode: 'one' | 'two'): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.pinching = false;
    this.pinchPos = this.pinchPrev = null;
    this.candidate = this.stable = 'other';
    this.candidateCount = 0;
    this.fistStart = null;
    this.fistFired = false;
    this.shiftPose = null;
    this.rpmSmooth = this.spreadSmooth = null;
  }

  // ---- two hands: spread = explode ---------------------------------------------------------------------------
  private twoHands(a: Hand, b: Hand, aspect: number): GestureStatus {
    const ca = this.palmCenter(a);
    const cb = this.palmCenter(b);
    const d = Math.hypot((ca.x - cb.x) * aspect, ca.y - cb.y);
    const t = clamp01((d - SPREAD_MIN) / (SPREAD_MAX - SPREAD_MIN));
    this.spreadSmooth = this.spreadSmooth === null ? t : this.spreadSmooth + (t - this.spreadSmooth) * 0.35;
    const pct = Math.round(this.spreadSmooth * 100);
    if (pct !== this.lastExplode) {
      this.lastExplode = pct;
      this.getActions().setExplode(pct / 100);
    }
    return { kind: 'spread', label: `Spread: Explode ${pct}%` };
  }

  // ---- one hand ----------------------------------------------------------------------------------------------
  private oneHand(h: Hand, now: number, aspect: number): GestureStatus {
    const f = this.features(h, aspect);

    // Pinch with hysteresis. A closed fist also brings thumb and index tips together, so the index must reach out.
    const fingersOut = f.extended[1] || f.extended[2] || f.extended[3] || f.indexReach > 1.15;
    if (this.pinching) {
      if (f.pinchRatio > PINCH_EXIT) this.pinching = false;
    } else if (f.pinchRatio < PINCH_ENTER && fingersOut) {
      this.pinching = true;
    }
    if (this.pinching) {
      this.resetPoseState();
      return this.pinch(h);
    }
    this.pinchPos = this.pinchPrev = null;

    const pose = this.debounce(this.classify(f));

    if (pose !== 'fist') {
      this.fistStart = null;
      this.fistFired = false;
    }
    if (pose !== 'thumbsUp' && pose !== 'peace') this.shiftPose = null;
    if (pose !== 'open') this.rpmSmooth = null;

    switch (pose) {
      case 'open':
        return this.openHand(f);
      case 'fist':
        return this.fist(now);
      case 'thumbsUp':
      case 'peace':
        return this.shift(pose, now);
      default:
        return { kind: 'idle', label: 'Hand ready' };
    }
  }

  private pinch(h: Hand): GestureStatus {
    const px = (h[4].x + h[8].x) / 2;
    const py = (h[4].y + h[8].y) / 2;
    if (!this.pinchPos) {
      this.pinchPos = { x: px, y: py };
      this.pinchPrev = { x: px, y: py };
    } else {
      this.pinchPos.x += (px - this.pinchPos.x) * 0.5;
      this.pinchPos.y += (py - this.pinchPos.y) * 0.5;
    }
    const prev = this.pinchPrev as { x: number; y: number };
    const dx = -(this.pinchPos.x - prev.x); // the camera image is shown mirrored
    const dy = this.pinchPos.y - prev.y;
    prev.x = this.pinchPos.x;
    prev.y = this.pinchPos.y;
    if (Math.hypot(dx, dy) > ORBIT_DEADZONE) this.getActions().orbit(dx, dy);
    return { kind: 'pinch', label: 'Pinch: Orbiting' };
  }

  private openHand(f: Features): GestureStatus {
    const t = clamp01((RPM_Y_BOTTOM - f.palm.y) / (RPM_Y_BOTTOM - RPM_Y_TOP));
    this.rpmSmooth = this.rpmSmooth === null ? t : this.rpmSmooth + (t - this.rpmSmooth) * 0.3;
    const rpm = Math.round((RPM_MIN + this.rpmSmooth * (RPM_MAX - RPM_MIN)) / 100) * 100;
    if (rpm !== this.lastRpm) {
      this.lastRpm = rpm;
      this.getActions().setRpm(rpm);
    }
    return { kind: 'open', label: `Open Hand: ${rpm.toLocaleString('en-US')} RPM` };
  }

  private fist(now: number): GestureStatus {
    if (this.fistStart === null) this.fistStart = now;
    const held = now - this.fistStart;
    if (!this.fistFired && held >= FIST_HOLD_MS && now - this.lastFist >= FIST_COOLDOWN_MS) {
      this.fistFired = true;
      this.lastFist = now;
      this.getActions().togglePlay();
    }
    return this.fistFired
      ? { kind: 'fist', label: 'Fist: Play / Pause toggled' }
      : { kind: 'fist', label: `Fist: hold ${Math.max(0, (FIST_HOLD_MS - held) / 1000).toFixed(1)}s` };
  }

  private shift(pose: Pose, now: number): GestureStatus {
    const name = pose === 'thumbsUp' ? 'Thumbs Up' : 'Peace';
    if (this.shiftPose !== pose) {
      this.shiftPose = pose;
      this.shiftStart = now;
      this.shiftFired = false;
    }
    if (!this.shiftFired && now - this.shiftStart >= SHIFT_HOLD_MS && now - this.lastShift >= SHIFT_COOLDOWN_MS) {
      this.shiftFired = true;
      this.lastShift = now;
      this.getActions().shiftUp();
    }
    return { kind: 'shift', label: this.shiftFired ? `${name}: Gear +1` : `${name}…` };
  }

  // ---- classification ----------------------------------------------------------------------------------------
  private resetPoseState(): void {
    this.candidate = this.stable = 'other';
    this.candidateCount = 0;
    this.fistStart = null;
    this.fistFired = false;
    this.shiftPose = null;
    this.rpmSmooth = null;
  }

  private debounce(raw: Pose): Pose {
    if (raw === this.candidate) this.candidateCount++;
    else {
      this.candidate = raw;
      this.candidateCount = 1;
    }
    if (this.candidateCount >= POSE_FRAMES) this.stable = this.candidate;
    return this.stable;
  }

  private classify(f: Features): Pose {
    const curled = !f.extended[0] && !f.extended[1] && !f.extended[2] && !f.extended[3];
    if (f.thumbUp && curled) return 'thumbsUp';
    if (curled) return 'fist';
    if (f.extended[0] && f.extended[1] && !f.extended[2] && !f.extended[3]) return 'peace';
    if (f.extCount >= 4) return 'open';
    return 'other';
  }

  private palmCenter(h: Hand): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (const i of [0, 5, 9, 13, 17]) {
      x += h[i].x;
      y += h[i].y;
    }
    return { x: x / 5, y: y / 5 };
  }

  private features(h: Hand, aspect: number): Features {
    const d = (i: number, j: number) => Math.hypot((h[i].x - h[j].x) * aspect, h[i].y - h[j].y);
    const palmSize = Math.max(1e-4, d(0, 9));
    // A finger is extended when its tip is clearly farther from the wrist than its middle joint (rotation-proof)
    const ext = (tip: number, pip: number) => d(0, tip) > d(0, pip) * 1.1;
    const extended: Features['extended'] = [ext(8, 6), ext(12, 10), ext(16, 14), ext(20, 18)];
    const thumbExt = d(4, 17) > d(2, 17) * 1.1;
    // thumb clearly above its base and the index knuckle (image y grows downwards)
    const thumbUp = thumbExt && h[4].y < h[2].y - 0.4 * palmSize && h[4].y < h[5].y - 0.2 * palmSize;
    return {
      pinchRatio: d(4, 8) / palmSize,
      extended,
      thumbExt,
      thumbUp,
      extCount: extended.filter(Boolean).length + (thumbExt ? 1 : 0),
      palm: this.palmCenter(h),
      indexReach: d(0, 8) / palmSize,
    };
  }
}
