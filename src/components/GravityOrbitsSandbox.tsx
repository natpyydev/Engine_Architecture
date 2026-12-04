import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Orbit, Pause, Play, RotateCcw, X } from 'lucide-react';

/* ------------------------------------------------------------------------------------------------
 * Gravity & Orbits sandbox (Easter egg). 100% offline: plain TypeScript + HTML5 Canvas.
 * Physics: Newtonian gravity  F = -G M m r_vec / |r|^3, integrated with Velocity Verlet (kick-drift-kick).
 * The simulation runs with G = 1 in preset units (a length unit L and a mass unit M); the readouts convert back
 * to km, km/s, newtons and days / years using the real G.
 * ---------------------------------------------------------------------------------------------- */

const G_REAL = 6.674e-11;
const AU = 1.496e11;
const M_SUN = 1.989e30;
const M_EARTH = 5.972e24;
const EARTH_MOON_M = 3.844e8;

interface Body {
  name: string;
  rgb: [number, number, number];
  m: number;
  baseM: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  drawR: number;
  colR: number;
  star: boolean;
  alive: boolean;
  trail: number[];
}

interface Pair {
  label: string;
  a: number;
  b: number;
}

interface Preset {
  id: string;
  label: string;
  blurb: string;
  lenM: number;
  massKg: number;
  /** Period of the reference orbit in sim units: sets how fast the animation runs */
  period: number;
  viewRadius: number;
  escapeR: number;
  vRef: number;
  pairs: Pair[];
  /** Orbiters whose velocity (relative to `parent`) the Orbital Speed slider scales; `follow` bodies get the same change */
  scalable: { idx: number; parent: number; follow?: number[] }[];
  build: () => Body[];
}

const mk = (name: string, rgb: [number, number, number], m: number, x: number, y: number, vx: number, vy: number, drawR: number, colR: number, star = false): Body => ({
  name, rgb, m, baseM: m, x, y, vx, vy, ax: 0, ay: 0, drawR, colR, star, alive: true, trail: [],
});

const PRESETS: Preset[] = [
  {
    id: 'sun-earth',
    label: 'Sun + Earth',
    blurb: 'Earth circles the Sun once per year at 29.8 km/s.',
    lenM: AU,
    massKg: M_SUN,
    period: 2 * Math.PI,
    viewRadius: 1.6,
    escapeR: 7,
    vRef: 1,
    pairs: [{ label: 'Earth around the Sun', a: 0, b: 1 }],
    scalable: [{ idx: 1, parent: 0 }],
    build: () => [
      mk('Sun', [255, 205, 80], 1, 0, 0, 0, 0, 14, 0.03, true),
      mk('Earth', [90, 160, 255], 3.003e-6, 1, 0, 0, 1, 6, 0.012),
    ],
  },
  {
    id: 'earth-moon',
    label: 'Earth + Moon',
    blurb: 'The Moon orbits Earth every 27.3 days at about 1 km/s.',
    lenM: EARTH_MOON_M,
    massKg: M_EARTH,
    period: (2 * Math.PI) / Math.sqrt(1.0123),
    viewRadius: 1.5,
    escapeR: 7,
    vRef: 1,
    pairs: [{ label: 'Moon around Earth', a: 0, b: 1 }],
    scalable: [{ idx: 1, parent: 0 }],
    build: () => [
      mk('Earth', [90, 160, 255], 1, 0, 0, 0, 0, 10, 0.03),
      mk('Moon', [200, 200, 205], 0.0123, 1, 0, 0, Math.sqrt(1.0123), 4, 0.01),
    ],
  },
  {
    id: 'sun-earth-moon',
    label: 'Sun + Earth + Moon',
    blurb: 'Earth and Moon masses and the Moon distance are exaggerated so the pair is visible.',
    lenM: AU,
    massKg: M_SUN,
    period: 2 * Math.PI,
    viewRadius: 1.6,
    escapeR: 7,
    vRef: 1,
    pairs: [
      { label: 'Earth around the Sun', a: 0, b: 1 },
      { label: 'Moon around Earth', a: 1, b: 2 },
    ],
    scalable: [{ idx: 1, parent: 0, follow: [2] }],
    build: () => {
      const vE = Math.sqrt(1 + 1e-3);
      const vM = Math.sqrt((1e-3 + 1e-5) / 0.022);
      return [
        mk('Sun', [255, 205, 80], 1, 0, 0, 0, 0, 14, 0.03, true),
        mk('Earth', [90, 160, 255], 1e-3, 1, 0, 0, vE, 6, 0.006),
        mk('Moon', [200, 200, 205], 1e-5, 1.022, 0, 0, vE + vM, 3, 0.002),
      ];
    },
  },
  {
    id: 'binary',
    label: 'Binary Star / Slingshot',
    blurb: 'A light probe flies past two stars that orbit each other: a gravity assist.',
    lenM: AU,
    massKg: M_SUN,
    period: (2 * Math.PI) / Math.sqrt(1.7),
    viewRadius: 4.2,
    escapeR: 14,
    vRef: 1.3,
    pairs: [
      { label: 'Star A and Star B', a: 0, b: 1 },
      { label: 'Probe and Star A', a: 2, b: 0 },
    ],
    scalable: [{ idx: 2, parent: 0 }],
    build: () => {
      const vRel = Math.sqrt(1.7);
      return [
        mk('Star A', [255, 190, 90], 1, -0.7 / 1.7, 0, 0, -(0.7 / 1.7) * vRel, 13, 0.05, true),
        mk('Star B', [140, 190, 255], 0.7, 1 / 1.7, 0, 0, (1 / 1.7) * vRel, 11, 0.05, true),
        mk('Probe', [120, 255, 160], 1e-6, -3.6, 0.8, 1, 0, 4, 0.01),
      ];
    },
  },
];

/* ------------------------------------------------------------------ physics */

/** Gravitational acceleration of every body (G = 1, tiny softening). */
function computeAccel(bodies: Body[], gravityOn: boolean): void {
  for (const b of bodies) {
    b.ax = 0;
    b.ay = 0;
  }
  if (!gravityOn) return;
  for (let i = 0; i < bodies.length; i++) {
    const bi = bodies[i];
    if (!bi.alive) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      const bj = bodies[j];
      if (!bj.alive) continue;
      const dx = bj.x - bi.x;
      const dy = bj.y - bi.y;
      const r2 = dx * dx + dy * dy + 1e-8;
      const inv = 1 / (r2 * Math.sqrt(r2));
      bi.ax += bj.m * dx * inv;
      bi.ay += bj.m * dy * inv;
      bj.ax -= bi.m * dx * inv;
      bj.ay -= bi.m * dy * inv;
    }
  }
}

/** One Velocity Verlet step (kick - drift - kick). Returns a message when two bodies collide. */
function stepVerlet(bodies: Body[], dt: number, gravityOn: boolean): string | null {
  for (const b of bodies) {
    if (!b.alive) continue;
    b.vx += 0.5 * dt * b.ax;
    b.vy += 0.5 * dt * b.ay;
    b.x += dt * b.vx;
    b.y += dt * b.vy;
  }
  computeAccel(bodies, gravityOn);
  for (const b of bodies) {
    if (!b.alive) continue;
    b.vx += 0.5 * dt * b.ax;
    b.vy += 0.5 * dt * b.ay;
  }
  // Collisions: the lighter body is absorbed (momentum is conserved)
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      if (!a.alive || !b.alive) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) < a.colR + b.colR) {
        const big = a.m >= b.m ? a : b;
        const small = big === a ? b : a;
        const tot = big.m + small.m;
        big.vx = (big.m * big.vx + small.m * small.vx) / tot;
        big.vy = (big.m * big.vy + small.m * small.vy) / tot;
        big.m = tot;
        small.alive = false;
        return `Impact! ${small.name} crashed into ${big.name}.`;
      }
    }
  }
  return null;
}

/** Scales the velocity of the preset's orbiters relative to their parent body by `ratio`. */
function applySpeedRatio(bodies: Body[], preset: Preset, ratio: number): void {
  for (const s of preset.scalable) {
    const b = bodies[s.idx];
    const p = bodies[s.parent];
    if (!b.alive || !p.alive) continue;
    const dvx = (b.vx - p.vx) * (ratio - 1);
    const dvy = (b.vy - p.vy) * (ratio - 1);
    for (const k of [s.idx, ...(s.follow ?? [])]) {
      bodies[k].vx += dvx;
      bodies[k].vy += dvy;
    }
  }
}

/** Fresh bodies for a preset in the centre-of-mass frame, with the slider values applied. */
function buildBodies(preset: Preset, massScale: number, speedScale: number): { bodies: Body[]; fRef: number } {
  const bodies = preset.build();
  const pr = preset.pairs[0];
  const A = bodies[pr.a];
  const B = bodies[pr.b];
  const fRef = (A.m * B.m) / Math.max(1e-9, (A.x - B.x) ** 2 + (A.y - B.y) ** 2);
  let M = 0, px = 0, py = 0, cx = 0, cy = 0;
  for (const b of bodies) {
    M += b.m;
    px += b.m * b.vx;
    py += b.m * b.vy;
    cx += b.m * b.x;
    cy += b.m * b.y;
  }
  for (const b of bodies) {
    b.vx -= px / M;
    b.vy -= py / M;
    b.x -= cx / M;
    b.y -= cy / M;
  }
  bodies[0].m = bodies[0].baseM * massScale;
  applySpeedRatio(bodies, preset, speedScale);
  computeAccel(bodies, true);
  return { bodies, fRef };
}

/* ------------------------------------------------------------------ display helpers */

const fmtDist = (m: number): string => (m >= 1e10 ? `${(m / AU).toFixed(3)} AU` : `${Math.round(m / 1000).toLocaleString('en-US')} km`);
const fmtSpeed = (mps: number): string => `${(mps / 1000).toFixed(mps < 1e4 ? 3 : 2)} km/s`;
const fmtForce = (n: number): string => (n === 0 ? '0 N' : `${n.toExponential(2).replace('e+', ' x 10^')} N`);
function fmtTime(s: number): string {
  const d = s / 86400;
  if (d < 2) return `${(s / 3600).toFixed(1)} hours`;
  if (d < 730) return `${d.toFixed(1)} days`;
  return `${(d / 365.25).toFixed(2)} years`;
}

interface PairReadout {
  label: string;
  r: string;
  v: string;
  f: string;
  period: string;
  shape: string;
}

function readPair(bodies: Body[], preset: Preset, pair: Pair, gravityOn: boolean): PairReadout | null {
  const a = bodies[pair.a];
  const b = bodies[pair.b];
  if (!a.alive || !b.alive) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const r = Math.hypot(dx, dy);
  const dvx = b.vx - a.vx;
  const dvy = b.vy - a.vy;
  const v = Math.hypot(dvx, dvy);
  const mu = a.m + b.m;
  const eps = 0.5 * v * v - mu / r; // specific orbital energy
  const h = dx * dvy - dy * dvx;
  const ecc = Math.sqrt(Math.max(0, 1 + (2 * eps * h * h) / (mu * mu)));
  const tU = Math.sqrt(preset.lenM ** 3 / (G_REAL * preset.massKg)); // seconds per sim time unit
  const rM = r * preset.lenM;
  const F = gravityOn ? (G_REAL * a.m * b.m * preset.massKg ** 2) / (rM * rM) : 0;
  let period = '-';
  let shape: string;
  if (!gravityOn) shape = "Gravity OFF: straight-line motion (Newton's 1st Law)";
  else if (eps >= 0) shape = 'Escape trajectory (unbound, energy >= 0)';
  else {
    const semi = -mu / (2 * eps);
    period = fmtTime(2 * Math.PI * Math.sqrt(semi ** 3 / mu) * tU);
    shape = ecc < 0.03 ? 'Circular orbit' : `Elliptical orbit (e = ${ecc.toFixed(2)})`;
  }
  return { label: pair.label, r: fmtDist(rM), v: fmtSpeed((v * preset.lenM) / tU), f: fmtForce(F), period, shape };
}

/* ------------------------------------------------------------------ component */

interface Settings {
  gravityOn: boolean;
  vectors: boolean;
  trails: boolean;
  paused: boolean;
  zoom: number;
}

const TRAIL_MAX = 520;

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, color: string): void {
  const len = Math.hypot(dx, dy);
  if (len < 3) return;
  const ux = dx / len;
  const uy = dy / len;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dx, y + dy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + dx, y + dy);
  ctx.lineTo(x + dx - ux * 8 - uy * 4, y + dy - uy * 8 + ux * 4);
  ctx.lineTo(x + dx - ux * 8 + uy * 4, y + dy - uy * 8 - ux * 4);
  ctx.closePath();
  ctx.fill();
}

const STARFIELD = Array.from({ length: 110 }, (_, i) => ({
  x: ((i * 7919) % 1000) / 1000,
  y: ((i * 104729) % 997) / 997,
  a: 0.15 + (((i * 31) % 10) / 10) * 0.45,
}));

interface GravityOrbitsSandboxProps {
  onClose: () => void;
}

export const GravityOrbitsSandbox: React.FC<GravityOrbitsSandboxProps> = ({ onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const [massScale, setMassScale] = useState<number>(1);
  const [speedScale, setSpeedScale] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1);
  const [gravityOn, setGravityOn] = useState<boolean>(true);
  const [vectors, setVectors] = useState<boolean>(true);
  const [trails, setTrails] = useState<boolean>(true);
  const [paused, setPaused] = useState<boolean>(false);
  const [readouts, setReadouts] = useState<PairReadout[]>([]);
  const [status, setStatus] = useState<string>('');

  const presetRef = useRef<Preset>(PRESETS[0]);
  const simRef = useRef<{ bodies: Body[]; fRef: number; flashes: { x: number; y: number; t: number }[] }>({ bodies: [], fRef: 1, flashes: [] });
  const settingsRef = useRef<Settings>({ gravityOn: true, vectors: true, trails: true, paused: false, zoom: 1 });
  const speedRef = useRef<number>(1);
  const statusRef = useRef<string>('');
  settingsRef.current = { gravityOn, vectors, trails, paused, zoom };

  const loadPreset = useCallback((id: string, mass: number, speed: number) => {
    const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
    presetRef.current = preset;
    const { bodies, fRef } = buildBodies(preset, mass, speed);
    simRef.current = { bodies, fRef, flashes: [] };
    speedRef.current = speed;
    statusRef.current = '';
    setStatus('');
  }, []);

  useEffect(() => {
    loadPreset(PRESETS[0].id, 1, 1);
  }, [loadPreset]);

  const choosePreset = (id: string) => {
    setPresetId(id);
    setMassScale(1);
    setSpeedScale(1);
    setZoom(1);
    setGravityOn(true);
    setPaused(false);
    loadPreset(id, 1, 1);
  };

  const onMass = (v: number) => {
    setMassScale(v);
    const b = simRef.current.bodies[0];
    if (b && b.alive) b.m = b.baseM * v; // live: the pull changes, the starting speed does not
  };

  const onSpeed = (v: number) => {
    const ratio = v / speedRef.current;
    speedRef.current = v;
    setSpeedScale(v);
    applySpeedRatio(simRef.current.bodies, presetRef.current, ratio); // live velocity change of the orbiter
  };

  const reset = () => loadPreset(presetId, massScale, speedScale);

  // Escape closes the sandbox (captured first, so the Guided Tour underneath does not also react)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // Mouse wheel zoom
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => Math.min(6, Math.max(0.4, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
    };
    wrap.addEventListener('wheel', onWheel, { passive: false });
    return () => wrap.removeEventListener('wheel', onWheel);
  }, []);

  // Render + simulation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let w = 0;
    let h = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let last = performance.now();
    let lastPublish = 0;
    let frame = 0;
    const loop = (now: number) => {
      const dtReal = Math.min(0.05, (now - last) / 1000);
      last = now;
      const preset = presetRef.current;
      const set = settingsRef.current;
      const sim = simRef.current;
      const bodies = sim.bodies;

      // ---- physics: fixed small steps so orbits stay accurate at any frame rate
      if (!set.paused && bodies.length) {
        const dt = preset.period / 5000;
        const steps = Math.min(220, Math.ceil((dtReal * (preset.period / 9)) / dt));
        for (let i = 0; i < steps; i++) {
          const msg = stepVerlet(bodies, dt, set.gravityOn);
          if (msg) {
            statusRef.current = msg;
            const dead = bodies.find((b) => !b.alive && !sim.flashes.some((f) => f.x === b.x && f.y === b.y));
            if (dead) sim.flashes.push({ x: dead.x, y: dead.y, t: 0 });
          }
        }
        const orbiter = bodies[preset.pairs[0].b];
        const centre = bodies[preset.pairs[0].a];
        if (orbiter.alive && centre.alive && !statusRef.current) {
          const r = Math.hypot(orbiter.x - centre.x, orbiter.y - centre.y);
          const v2 = (orbiter.vx - centre.vx) ** 2 + (orbiter.vy - centre.vy) ** 2;
          if (r > preset.escapeR && 0.5 * v2 - (centre.m + orbiter.m) / r >= 0) statusRef.current = `${orbiter.name} escaped: its energy is positive, so it never returns.`;
        }
        for (const b of bodies) {
          if (!b.alive) continue;
          b.trail.push(b.x, b.y);
          if (b.trail.length > TRAIL_MAX * 2) b.trail.splice(0, 2);
        }
        for (const f of sim.flashes) f.t += dtReal;
      }

      // ---- view transform
      const scale = ((Math.min(w, h) / 2) / preset.viewRadius) * 0.92 * set.zoom;
      const cx = w / 2;
      const cy = h / 2;
      const sx = (x: number) => cx + x * scale;
      const sy = (y: number) => cy - y * scale;

      // ---- background
      const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.75);
      bg.addColorStop(0, '#0b1230');
      bg.addColorStop(1, '#02040a');
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      for (const s of STARFIELD) {
        ctx.fillStyle = `rgba(255,255,255,${s.a})`;
        ctx.fillRect(s.x * w, s.y * h, 1.4, 1.4);
      }

      // ---- glowing trails
      if (set.trails) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const b of bodies) {
          const t = b.trail;
          const n = t.length / 2;
          if (n < 3) continue;
          const chunks = 9;
          const per = Math.ceil(n / chunks);
          for (let c = 0; c < chunks; c++) {
            const from = c * per;
            const to = Math.min(n - 1, (c + 1) * per);
            if (to <= from) continue;
            const alpha = (c + 1) / chunks;
            for (const [lw, a] of [[6, 0.1], [1.8, 0.85]] as [number, number][]) {
              ctx.strokeStyle = `rgba(${b.rgb[0]},${b.rgb[1]},${b.rgb[2]},${alpha * a})`;
              ctx.lineWidth = lw;
              ctx.beginPath();
              ctx.moveTo(sx(t[from * 2]), sy(t[from * 2 + 1]));
              for (let k = from + 1; k <= to; k++) ctx.lineTo(sx(t[k * 2]), sy(t[k * 2 + 1]));
              ctx.stroke();
            }
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }

      // ---- bodies
      for (const b of bodies) {
        if (!b.alive) continue;
        const x = sx(b.x);
        const y = sy(b.y);
        const [r, g, bl] = b.rgb;
        if (b.star) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, b.drawR * 3.2);
          glow.addColorStop(0, `rgba(${r},${g},${bl},0.9)`);
          glow.addColorStop(0.35, `rgba(${r},${g},${bl},0.35)`);
          glow.addColorStop(1, `rgba(${r},${g},${bl},0)`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, y, b.drawR * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        const body = ctx.createRadialGradient(x - b.drawR * 0.35, y - b.drawR * 0.35, b.drawR * 0.1, x, y, b.drawR);
        body.addColorStop(0, `rgb(${Math.min(255, r + 70)},${Math.min(255, g + 70)},${Math.min(255, bl + 70)})`);
        body.addColorStop(1, `rgb(${r},${g},${bl})`);
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(x, y, b.drawR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(226,232,240,0.85)';
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(b.name, x + b.drawR + 4, y - b.drawR - 2);
      }

      // ---- velocity (green) and gravity force (orange) vectors
      if (set.vectors) {
        for (const b of bodies) {
          if (!b.alive) continue;
          const x = sx(b.x);
          const y = sy(b.y);
          const vMag = Math.hypot(b.vx, b.vy);
          const vLen = Math.min(150, (vMag / preset.vRef) * 50);
          if (vMag > 0) drawArrow(ctx, x, y, (b.vx / vMag) * vLen, (-b.vy / vMag) * vLen, '#4ade80');
          const F = b.m * Math.hypot(b.ax, b.ay);
          if (F > 0 && set.gravityOn) {
            const fLen = Math.min(150, Math.max(6, (F / sim.fRef) * 50));
            const aMag = Math.hypot(b.ax, b.ay);
            drawArrow(ctx, x, y, (b.ax / aMag) * fLen, (-b.ay / aMag) * fLen, '#fb923c');
          }
        }
      }

      // ---- impact flashes
      for (const f of sim.flashes) {
        if (f.t > 0.8) continue;
        ctx.strokeStyle = `rgba(255,170,80,${1 - f.t / 0.8})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx(f.x), sy(f.y), 8 + f.t * 90, 0, Math.PI * 2);
        ctx.stroke();
      }

      // ---- publish readouts a few times per second
      if (now - lastPublish > 125) {
        lastPublish = now;
        setReadouts(preset.pairs.map((p) => readPair(bodies, preset, p, set.gravityOn)).filter((x): x is PairReadout => x !== null));
        setStatus((prev) => (prev === statusRef.current ? prev : statusRef.current));
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const toggle =
    'inline-flex items-center justify-center min-h-[40px] px-3 rounded-lg border text-xs font-semibold transition';
  const onOff = (on: boolean) => (on ? 'border-accent bg-raised text-accent' : 'border-line-strong bg-raised text-fg-muted hover:text-fg');

  return (
    <div role="dialog" aria-modal="true" aria-label="Gravity and orbits sandbox" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4">
      <div className="flex flex-col w-full max-w-6xl h-full max-h-[92dvh] rounded-2xl border border-line-strong bg-panel text-fg shadow-2xl overflow-hidden">
        <header className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-line">
          <div className="min-w-0 flex items-center gap-2">
            <Orbit className="w-5 h-5 text-accent shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">Gravity &amp; Orbits Sandbox</h2>
              <p className="hidden sm:block text-[11px] text-fg-muted truncate">Newtonian gravity, Velocity Verlet integration. F = -G M m r / |r|^3. Runs 100% offline.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close sandbox" className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-line-strong bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <div ref={wrapRef} className="relative flex-1 min-h-[220px] md:min-h-0 bg-black">
            <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
            {status && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)] rounded-lg border border-accent/60 bg-panel/95 px-3 py-1.5 text-xs font-semibold text-fg shadow-xl">{status}</div>
            )}
            <div className="absolute bottom-2 left-2 flex items-center gap-3 text-[10px] text-fg-muted pointer-events-none">
              <span><span className="inline-block w-2.5 h-0.5 align-middle mr-1 bg-[#4ade80]" />velocity v</span>
              <span><span className="inline-block w-2.5 h-0.5 align-middle mr-1 bg-[#fb923c]" />gravity force F_g</span>
            </div>
          </div>

          <aside className="md:w-80 shrink-0 overflow-y-auto border-t md:border-t-0 md:border-l border-line p-3 space-y-3 max-h-[46dvh] md:max-h-none">
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => choosePreset(p.id)} aria-pressed={p.id === presetId} className={`${toggle} ${onOff(p.id === presetId)}`}>
                  {p.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-fg-muted">{preset.blurb}</p>

            <label className="block text-xs">
              <span className="flex justify-between font-semibold"><span>Central Body Mass</span><span className="font-mono text-accent">{massScale.toFixed(2)}x</span></span>
              <input type="range" min={0.5} max={2} step={0.05} value={massScale} onChange={(e) => onMass(Number(e.target.value))} className="w-full accent-accent" />
            </label>
            <label className="block text-xs">
              <span className="flex justify-between font-semibold"><span>Orbital Speed Multiplier</span><span className="font-mono text-accent">{speedScale.toFixed(2)}x</span></span>
              <input type="range" min={0.2} max={1.6} step={0.01} value={speedScale} onChange={(e) => onSpeed(Number(e.target.value))} className="w-full accent-accent" />
              <span className="block text-[10px] text-fg-muted">1.00x circular, about 1.2x ellipse, 1.41x escape velocity, below 0.3x it crashes. Live: changes the speed right now.</span>
            </label>
            <label className="block text-xs">
              <span className="flex justify-between font-semibold"><span>Zoom</span><span className="font-mono text-accent">{zoom.toFixed(1)}x</span></span>
              <input type="range" min={0.4} max={6} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-accent" />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setGravityOn((v) => !v)} aria-pressed={gravityOn} className={`${toggle} ${onOff(gravityOn)}`}>Gravity {gravityOn ? 'ON' : 'OFF'}</button>
              <button type="button" onClick={() => setVectors((v) => !v)} aria-pressed={vectors} className={`${toggle} ${onOff(vectors)}`}>Show Vectors</button>
              <button type="button" onClick={() => setTrails((v) => !v)} aria-pressed={trails} className={`${toggle} ${onOff(trails)}`}>Path Trails</button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPaused((v) => !v)} aria-label={paused ? 'Play' : 'Pause'} className={`${toggle} flex-1 ${onOff(paused)}`}>
                  {paused ? <Play className="w-4 h-4" aria-hidden="true" /> : <Pause className="w-4 h-4" aria-hidden="true" />}
                </button>
                <button type="button" onClick={reset} aria-label="Reset" title="Reset this preset" className={`${toggle} flex-1 ${onOff(false)}`}>
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {readouts.map((r) => (
                <div key={r.label} className="rounded-lg border border-line bg-raised p-2 text-xs">
                  <div className="font-bold text-accent">{r.label}</div>
                  <div className="text-[11px] text-fg-soft mb-1">{r.shape}</div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 font-mono tabular-nums">
                    <dt className="text-fg-muted">r</dt><dd>{r.r}</dd>
                    <dt className="text-fg-muted">v</dt><dd>{r.v}</dd>
                    <dt className="text-fg-muted">F_g</dt><dd>{r.f}</dd>
                    <dt className="text-fg-muted">Period</dt><dd>{r.period}</dd>
                  </dl>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
