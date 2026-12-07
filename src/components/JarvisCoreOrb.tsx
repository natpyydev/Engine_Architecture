import React, { useEffect, useRef } from 'react';

export type OrbState = 'loading' | 'listening' | 'speaking' | 'idle';

export interface JarvisCoreOrbProps {
  /** Diameter in CSS pixels (110-130 for the voice HUD, 36 for the tutor header) */
  size?: number;
  state: OrbState;
  /** Microphone level 0..1 */
  audioLevel?: number;
  /** Same as audioLevel but read every frame without re-rendering (use for fast-changing levels) */
  levelRef?: { current: number };
  /** True while J.A.R.V.I.S. text-to-speech is talking */
  isSpeaking?: boolean;
  /** Number of dots (default ~650, fewer for small orbs) */
  dots?: number;
  className?: string;
}

type Stops = [string, string, string];

const PALETTES: Record<string, Stops> = {
  dark: ['#38bdf8', '#60a5fa', '#a855f7'], // cyan -> electric blue -> violet
  light: ['#38bdf8', '#60a5fa', '#a855f7'],
  red: ['#e11d48', '#fb7185', '#f2b5a0'], // crimson -> rose-gold
  moss: ['#10b981', '#4ade80', '#fbbf24'], // emerald -> gold
  amber: ['#f59e0b', '#fbbf24', '#fde047'], // Ultra, caution stage
  christmas: ['#fcd34d', '#f59e0b', '#dc2626'], // gold -> crimson
};

const BUCKETS = 32;

interface Look {
  css: string[];
  mid: [number, number, number];
  additive: boolean;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Reads the active theme from <html data-theme / data-ultra> (Ultra follows its thermal stage). */
function readLook(): Look {
  const root = document.documentElement;
  const theme = root.getAttribute('data-theme') ?? 'dark';
  const ultra = root.getAttribute('data-ultra');
  const key = theme === 'ultra' ? (ultra === 'overheat' ? 'red' : ultra === 'caution' ? 'amber' : 'moss') : theme;
  const stops = PALETTES[key] ?? PALETTES.dark;
  const [a, b, c] = stops.map(hexToRgb);
  const css: string[] = [];
  for (let i = 0; i < BUCKETS; i++) {
    const u = i / (BUCKETS - 1);
    const [from, to, k] = u < 0.5 ? [a, b, u * 2] : [b, c, (u - 0.5) * 2];
    css.push(`rgb(${Math.round(from[0] + (to[0] - from[0]) * k)},${Math.round(from[1] + (to[1] - from[1]) * k)},${Math.round(from[2] + (to[2] - from[2]) * k)})`);
  }
  return { css, mid: b, additive: theme !== 'light' };
}

const sphereCache = new Map<number, Float32Array>();

/** Fibonacci sphere: n points spread evenly over a unit sphere. */
function fibonacciSphere(n: number): Float32Array {
  const hit = sphereCache.get(n);
  if (hit) return hit;
  const pts = new Float32Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    pts[i * 3] = Math.cos(th) * r;
    pts[i * 3 + 1] = y;
    pts[i * 3 + 2] = Math.sin(th) * r;
  }
  sphereCache.set(n, pts);
  return pts;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Audio-reactive 3D dot-matrix orb: a Fibonacci-sphere particle mesh whose surface ripples with voice energy.
 * Plain 2D canvas (no WebGL), pointer-events-none, paused while the tab is hidden.
 */
export const JarvisCoreOrb: React.FC<JarvisCoreOrbProps> = ({ size = 120, state, audioLevel = 0, levelRef, isSpeaking = false, dots, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ state, audioLevel, levelRef, isSpeaking });
  live.current = { state, audioLevel, levelRef, isSpeaking };
  const count = dots ?? (size < 64 ? 170 : 650);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pts = fibonacciSphere(count);
    let look = readLook();
    const observer = new MutationObserver(() => {
      look = readLook();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-ultra'] });
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const cx = size / 2;
    const R = size * 0.36; // leaves room for the surface displacement
    const dotScale = Math.max(0.75, size / 120);
    const tilt = 0.35;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    let raf = 0;
    let last = performance.now();
    let t = 0; // real time (synthetic speech energy)
    let wt = 0; // wave phase (runs faster with energy)
    let rot = 0;
    let energy = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const { state: st, audioLevel: lvlProp, levelRef: lvlRef, isSpeaking: talking } = live.current;
      const lvl = lvlRef ? lvlRef.current : lvlProp;
      const speaking = talking || st === 'speaking';
      let target: number;
      if (speaking) target = 0.45 + 0.32 * Math.sin(t * 9.1) * Math.sin(t * 5.7 + 1) + 0.15 * Math.sin(t * 17);
      else if (st === 'listening') target = lvl * 1.4;
      else if (st === 'loading') target = 0.22 + 0.1 * Math.sin(t * 3);
      else target = 0.03;
      target = clamp(target, 0, 1);
      energy += (target - energy) * (1 - Math.exp(-dt * (target > energy ? 14 : 5))); // fast attack, slow release
      const loading = st === 'loading' && !speaking;
      const motion = reduce ? 0.25 : 1;
      wt += dt * motion * (loading ? 1.8 : 0.45 + energy * 1.6);
      rot += dt * motion * (0.22 + energy * 0.7) * (loading ? 2.2 : 1);

      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, size, size);
      ctx.globalCompositeOperation = look.additive ? 'lighter' : 'source-over';
      const glow = ctx.createRadialGradient(cx, cx, 0, cx, cx, size * 0.5);
      glow.addColorStop(0, `rgba(${look.mid[0]},${look.mid[1]},${look.mid[2]},${(0.06 + energy * 0.2).toFixed(3)})`);
      glow.addColorStop(1, `rgba(${look.mid[0]},${look.mid[1]},${look.mid[2]},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);

      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const amp = (reduce ? 0.02 : 0.05) + energy * (reduce ? 0.08 : 0.26);
      for (let i = 0; i < count; i++) {
        const x = pts[i * 3];
        const y = pts[i * 3 + 1];
        const z = pts[i * 3 + 2];
        // Flowing latitude / longitude waves plus a cross ripple (cheap simplex-like field)
        const w = 0.5 * Math.sin(y * 7 - wt * 2.1) + 0.3 * Math.sin(Math.atan2(z, x) * 3 + wt * 1.4 + y * 2) + 0.2 * Math.sin(x * 5.3 + z * 4.1 - wt * 1.7);
        const wn = w * 0.5 + 0.5; // 0..1
        const rr = R * (1 + amp * w);
        const px = x * rr;
        const py = y * rr;
        const pz = z * rr;
        const x1 = px * cosR + pz * sinR;
        const z1 = -px * sinR + pz * cosR;
        const y2 = py * cosT - z1 * sinT;
        const z2 = py * sinT + z1 * cosT;
        const depth = clamp((z2 / R + 1) / 2, 0, 1);
        let a = (0.18 + 0.82 * depth) * (0.45 + 0.35 * wn + energy * 0.5);
        if (loading) a += Math.max(0, Math.sin(y * 3 - wt * 3)) * 0.5; // sweeping scan band
        ctx.globalAlpha = clamp(a, 0.05, 1);
        ctx.fillStyle = look.css[Math.floor(clamp(0.5 + (y2 / R) * 0.5 + w * 0.2 + 0.1 * Math.sin(wt * 0.3), 0, 1) * (BUCKETS - 1))];
        ctx.beginPath();
        ctx.arc(cx + x1, cx + y2, (0.6 + 0.8 * depth) * dotScale * (1 + energy * 1.1 * wn), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [size, count]);

  return <canvas ref={canvasRef} aria-hidden="true" style={{ width: size, height: size }} className={`pointer-events-none block shrink-0 ${className}`} />;
};
