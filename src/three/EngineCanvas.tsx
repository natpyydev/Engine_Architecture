import { forwardRef, useEffect, useImperativeHandle, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createEngineMaterials, EngineMaterialPalette, applyCylinderMaterial, applyHeatMap, applyRedRoomMaterials, applyHeaderThermalGlow } from './materials';
import { V8Assembly } from './V8Assembly';
import { FlowVisualizer } from './FlowVisualizer';
import { CylinderTelemetry, ViewMode } from '../engine/types';
import { ENGINE_COMPONENTS } from '../engine/componentSpecs';
import { EngineParams, CylinderMaterialId } from '../engine/engineParams';
import { getWallThermalState, WALL_MODEL } from '../engine/thermodynamics';
import { Camera, Orbit, X } from 'lucide-react';
import { PART_ROLES, getPartThermal } from '../engine/partInspector';
import { VisualTheme as Theme } from '../theme';
import { getRenderProfile } from './deviceProfile';

/** Scene colours per UI theme (the 3D scene follows the dark/light switch). */
const SCENE_THEME: Record<Theme, { bg: number; grid: number; gridFaint: number; floorOpacity: number; exposure: number }> = {
  dark: { bg: 0x05081a, grid: 0x2a4a7a, gridFaint: 0x0d1a3a, floorOpacity: 0.35, exposure: 1.15 }, // Deep Space
  light: { bg: 0xe9eef5, grid: 0x94a3b8, gridFaint: 0xcbd5e1, floorOpacity: 0.18, exposure: 1.05 },
  red: { bg: 0x090204, grid: 0x7a1428, gridFaint: 0x2a0710, floorOpacity: 0.55, exposure: 1.15 },
  moss: { bg: 0x07170e, grid: 0x1f6b3f, gridFaint: 0x0c2a1a, floorOpacity: 0.5, exposure: 1.15 }, // Moss Green
  amber: { bg: 0x140d03, grid: 0x8a5a0c, gridFaint: 0x2e1d06, floorOpacity: 0.5, exposure: 1.15 }, // Ultra caution
  christmas: { bg: 0x070d24, grid: 0x5b7bb8, gridFaint: 0x16224a, floorOpacity: 0.5, exposure: 1.2 }, // Christmas: midnight-navy winter night
};

/** Studio lighting per theme: [colour, intensity]. The Red Room swaps the cool studio for crimson / magenta drama. */
interface LightLook {
  ambient: [number, number];
  key: [number, number];
  fill: [number, number];
  rim: [number, number];
  rimA: [number, number]; // extra cool rim lights (Deep Space): cyan / indigo edge light on the metal parts
  rimB: [number, number];
  under: number; // warm underglow intensity (crimson in the Red Room, emerald in Moss Green)
  underColor: number;
  env: number; // image-based lighting strength
}
const STUDIO: LightLook = {
  ambient: [0xffffff, 0.5],
  key: [0xfffaed, 2.0],
  fill: [0x93c5fd, 1.3],
  rim: [0x0ea5e9, 1.5],
  rimA: [0x38bdf8, 0],
  rimB: [0x818cf8, 0],
  under: 0,
  underColor: 0xff1030,
  env: 1,
};
/** Deep Space / Orbital Lab: cold starlight key, indigo fill, cyan + indigo rim lights. */
const SPACE_LOOK: LightLook = {
  ambient: [0x9db8ff, 0.38],
  key: [0xe6efff, 1.75],
  fill: [0x818cf8, 1.25],
  rim: [0x38bdf8, 2.2],
  rimA: [0x38bdf8, 2.6],
  rimB: [0x818cf8, 2.0],
  under: 0,
  underColor: 0xff1030,
  env: 0.85,
};
const LIGHT_LOOK: Record<Theme, LightLook> = {
  dark: SPACE_LOOK,
  light: STUDIO,
  red: {
    ambient: [0x4a0c1a, 0.9],
    key: [0xff8a7a, 1.5],
    fill: [0xff2d78, 1.5],
    rim: [0xff1e42, 3.2],
    rimA: [0x38bdf8, 0],
    rimB: [0x818cf8, 0],
    under: 160,
    underColor: 0xff1030,
    env: 0.35,
  },
  // Moss Green: deep emerald ambient, warm golden key, emerald fill, golden + emerald rim lights
  moss: {
    ambient: [0x0f3a22, 0.95],
    key: [0xffe9a8, 1.6],
    fill: [0x22c55e, 1.4],
    rim: [0xfbbf24, 2.8],
    rimA: [0x4ade80, 2.4],
    rimB: [0xfbbf24, 1.8],
    under: 120,
    underColor: 0x22c55e,
    env: 0.45,
  },
  // Ultra caution: deep amber ambient, warm gold key, amber fill, gold rim lights
  amber: {
    ambient: [0x3a2404, 0.95],
    key: [0xffe2a0, 1.65],
    fill: [0xf59e0b, 1.4],
    rim: [0xfbbf24, 3.0],
    rimA: [0xf59e0b, 2.4],
    rimB: [0xfcd34d, 1.9],
    under: 125,
    underColor: 0xf59e0b,
    env: 0.45,
  },
  // Christmas: moonlit navy ambient, warm lantern-gold key, icy-blue fill, golden + ruby rim lights, warm glow bounced off the snow
  christmas: {
    ambient: [0x24366f, 1.0],
    key: [0xffe6a8, 1.7],
    fill: [0x6f8cff, 1.2],
    rim: [0xfbbf24, 2.9],
    rimA: [0xffd36b, 2.3],
    rimB: [0xef4444, 2.1],
    under: 95,
    underColor: 0xffb347,
    env: 0.5,
  },
};

const lightTmp = new THREE.Color();
/** Moves one light toward a [colour, intensity] target (k = 1 snaps). Keeps Ultra's green -> amber -> crimson shift smooth. */
function easeLight(l: THREE.Light, target: [number, number], k: number) {
  l.color.lerp(lightTmp.setHex(target[0]), k);
  l.intensity += (target[1] - l.intensity) * k;
}

/** Smooth camera angles (position + look-at target) for the preset bar. Crankshaft axis = Z, banks tilt towards +/-X. */
export type CameraPresetId = 'iso' | 'piston' | 'crank' | 'valve';
const CAMERA_PRESETS: { id: CameraPresetId; label: string; short: string; pos: [number, number, number]; target: [number, number, number] }[] = [
  { id: 'iso', label: 'Isometric', short: 'Iso', pos: [23, 21, 29], target: [0, 3, 0] },
  { id: 'piston', label: 'Piston & Spark', short: 'Piston', pos: [16, 12, 13], target: [6.6, 6.8, 2.9] },
  { id: 'crank', label: 'Crankshaft', short: 'Crank', pos: [-13, 3, 21], target: [0, 0, 0] },
  { id: 'valve', label: 'Valve Train', short: 'Valve', pos: [0, 27, 13], target: [0, 9, 0] },
];
const PRESET_MS = 900;
/** OrbitControls auto-rotate speed (2.0 = one lap per 30 s): a gentle ~43 s lap for presentations. */
const AUTO_ORBIT_SPEED = 1.4;

/* ------------------------------------------------------------------ */
/* Deep Space Earth + Moon (procedural textures, no image files)        */
/* ------------------------------------------------------------------ */

const hash2 = (ix: number, iy: number, seed: number): number => {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Value noise that wraps horizontally every `period` cells (so a lat-long texture has no seam). */
function valueNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const xa = ((x0 % period) + period) % period;
  const xb = (xa + 1) % period;
  const a = hash2(xa, y0, seed);
  const b = hash2(xb, y0, seed);
  const c = hash2(xa, y0 + 1, seed);
  const d = hash2(xb, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const f = baseFreq * 2 ** o;
    sum += amp * valueNoise(u * f, v * f * 0.5, f, seed + o * 17);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Blue oceans, green / brown continents, polar ice and soft clouds on an equirectangular canvas. */
function createEarthTexture(w: number, h: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const img = ctx.createImageData(w, h);
  const SEA = 0.5;
  for (let j = 0; j < h; j++) {
    const v = j / h;
    const lat = Math.abs(v - 0.5) * 2; // 0 equator .. 1 pole
    for (let i = 0; i < w; i++) {
      const u = i / w;
      const n = fbm(u, v, 3, 5, 3);
      let r: number, g: number, b: number;
      if (n < SEA) {
        const k = n / SEA; // deep -> shallow
        r = 8 + 28 * k * k;
        g = 40 + 85 * k * k;
        b = 105 + 85 * k;
      } else {
        const k = Math.min(1, (n - SEA) / 0.2); // lowland green -> highland brown
        r = 52 + 80 * k;
        g = 118 - 20 * k;
        b = 52 + 20 * k;
        if (lat > 0.55) {
          const d = Math.min(1, (lat - 0.55) * 2); // dry, cold land toward the poles
          r += (150 - r) * d * 0.5;
          g += (140 - g) * d * 0.5;
          b += (120 - b) * d * 0.4;
        }
      }
      if (lat > 0.86) {
        const ice = Math.min(1, (lat - 0.86) * 9);
        r += (240 - r) * ice;
        g += (246 - g) * ice;
        b += (252 - b) * ice;
      }
      const cloud = Math.max(0, fbm(u, v, 4, 4, 91) - 0.54) * 3.2;
      const c = Math.min(0.75, cloud);
      const idx = (j * w + i) * 4;
      img.data[idx] = r + (255 - r) * c;
      img.data[idx + 1] = g + (255 - g) * c;
      img.data[idx + 2] = b + (255 - b) * c;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Grey regolith with darker maria and craters (dark floor, bright rim). */
function createMoonTexture(w: number, h: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const img = ctx.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const n = fbm(i / w, j / h, 4, 5, 41);
      const mare = n < 0.45 ? 0.72 : 1;
      const g = (150 + (n - 0.5) * 90) * mare;
      const idx = (j * w + i) * 4;
      img.data[idx] = g;
      img.data[idx + 1] = g * 0.99;
      img.data[idx + 2] = g * 0.96;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  for (let k = 0; k < 46; k++) {
    const x = hash2(k, 1, 7) * w;
    const y = (0.12 + hash2(k, 2, 7) * 0.76) * h;
    const r = 2 + hash2(k, 3, 7) ** 2 * (w / 18);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(55,55,55,0.65)');
    grad.addColorStop(0.7, 'rgba(95,95,95,0.4)');
    grad.addColorStop(0.9, 'rgba(225,225,225,0.4)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SPACE_DIST = 70; // metres in front of the camera (the far plane is 100)

interface SpaceBodies {
  group: THREE.Group;
  earth: THREE.Mesh;
  moon: THREE.Mesh;
  moonPivot: THREE.Object3D;
  dispose: () => void;
}

/** Earth (blue / green, atmosphere rim glow) with a cratered Moon orbiting it. Positioned every frame in the upper-right of the view. */
function createEarthMoon(lowPower: boolean): SpaceBodies {
  const earthTex = createEarthTexture(lowPower ? 256 : 512, lowPower ? 128 : 256);
  const moonTex = createMoonTexture(lowPower ? 128 : 256, lowPower ? 64 : 128);
  const seg = lowPower ? 32 : 48;
  const earthGeo = new THREE.SphereGeometry(5.2, seg, seg);
  const earthMat = new THREE.MeshStandardMaterial({
    map: earthTex,
    emissive: new THREE.Color(0x20406a),
    emissiveMap: earthTex,
    emissiveIntensity: 0.28,
    roughness: 0.85,
    metalness: 0,
    fog: false,
  });
  const earth = new THREE.Mesh(earthGeo, earthMat);
  earth.rotation.z = 0.41; // axial tilt
  const atmoGeo = new THREE.SphereGeometry(5.75, seg, seg);
  const atmoMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.BackSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vN; void main(){ float i = pow(max(0.0, 0.78 - dot(vN, vec3(0.0, 0.0, 1.0))), 3.0); gl_FragColor = vec4(0.28, 0.58, 1.0, 1.0) * i * 1.6; }',
  });
  const atmosphere = new THREE.Mesh(atmoGeo, atmoMat);
  const moonGeo = new THREE.SphereGeometry(1.35, 24, 24);
  const moonMat = new THREE.MeshStandardMaterial({
    map: moonTex,
    emissive: new THREE.Color(0x303030),
    emissiveMap: moonTex,
    emissiveIntensity: 0.25,
    roughness: 1,
    metalness: 0,
    fog: false,
  });
  const moon = new THREE.Mesh(moonGeo, moonMat);
  moon.position.set(10.5, 0, 0);
  const moonPivot = new THREE.Object3D();
  moonPivot.rotation.x = 0.35; // tilted orbit plane
  moonPivot.add(moon);
  const group = new THREE.Group();
  group.name = 'EarthMoon';
  group.add(earth, atmosphere, moonPivot);
  return {
    group,
    earth,
    moon,
    moonPivot,
    dispose: () => {
      [earthGeo, atmoGeo, moonGeo, earthMat, atmoMat, moonMat, earthTex, moonTex].forEach((d) => d.dispose());
    },
  };
}

/* ------------------------------------------------------------------ */
/* Deep Space backdrop: nebula gradient + layered, twinkling starfield */
/* ------------------------------------------------------------------ */

/** Radial nebula (#02040a -> #0b1128 -> #161032) with faint cyan / violet clouds and a touch of dither (no banding). */
/** Moss Green studio backdrop: deep mossy-emerald radial gradient (#0d2618 centre -> #040b07 edge), no image file. */
function createMossBackdropTexture(c0 = '#0d2618', c1 = '#081a10', c2 = '#040b07'): THREE.CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(256, 210, 0, 256, 210, 400);
  g.addColorStop(0, c0);
  g.addColorStop(0.55, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Christmas backdrop: midnight-navy sky, moon glow, stars, distant snowy hills and snow-capped pines (no image file). */
function createXmasNightTexture(): THREE.CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const w = c.width;
  const h = c.height;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0d1850');
  sky.addColorStop(0.5, '#0a1238');
  sky.addColorStop(1, '#070d24');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  // moon halo + disc
  const mx = w * 0.82;
  const my = h * 0.16;
  const halo = ctx.createRadialGradient(mx, my, 0, mx, my, 130);
  halo.addColorStop(0, 'rgba(255,244,214,0.55)');
  halo.addColorStop(0.25, 'rgba(255,236,190,0.18)');
  halo.addColorStop(1, 'rgba(255,236,190,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff4d6';
  ctx.beginPath();
  ctx.arc(mx, my, 24, 0, Math.PI * 2);
  ctx.fill();
  // stars
  for (let i = 0; i < 170; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h * 0.62;
    ctx.fillStyle = `rgba(255,${240 + Math.floor(Math.random() * 15)},${210 + Math.floor(Math.random() * 45)},${0.25 + Math.random() * 0.7})`;
    ctx.fillRect(x, y, Math.random() < 0.12 ? 2 : 1, Math.random() < 0.12 ? 2 : 1);
  }
  // distant snowy hills
  const hill = (base: number, amp: number, phase: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, base + Math.sin(x / 120 + phase) * amp + Math.sin(x / 47 + phase * 2) * amp * 0.25);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };
  hill(h * 0.8, 14, 0.6, '#1a2a66');
  // snow-capped pines on the far ridge
  for (let i = 0; i < 26; i++) {
    const x = (i / 26) * w + Math.random() * 20;
    const th = 26 + Math.random() * 34;
    const base = h * 0.82 + Math.sin(x / 120 + 0.6) * 14;
    ctx.fillStyle = '#0b1b3f';
    ctx.beginPath();
    ctx.moveTo(x, base - th);
    ctx.lineTo(x - th * 0.28, base);
    ctx.lineTo(x + th * 0.28, base);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(214,228,255,0.8)';
    ctx.beginPath();
    ctx.moveTo(x, base - th);
    ctx.lineTo(x - th * 0.12, base - th * 0.6);
    ctx.lineTo(x + th * 0.12, base - th * 0.6);
    ctx.closePath();
    ctx.fill();
  }
  hill(h * 0.9, 10, 2.4, '#8ea6d8');
  hill(h * 0.96, 8, 4.1, '#d6e4ff');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNebulaTexture(): THREE.CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const w = c.width;
  const h = c.height;
  const base = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.4, Math.hypot(w, h) * 0.55);
  base.addColorStop(0, '#161032');
  base.addColorStop(0.46, '#0b1128');
  base.addColorStop(1, '#02040a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const cloud = (x: number, y: number, r: number, rgb: string, a: number) => {
    const g = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * w);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  cloud(0.74, 0.28, 0.34, '56,189,248', 0.07);
  cloud(0.24, 0.66, 0.4, '129,140,248', 0.09);
  cloud(0.56, 0.86, 0.3, '168,85,247', 0.05);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 2.4;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const STAR_VERT = `
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;
attribute vec3 aTint;
uniform float uTime;
uniform float uPx;
uniform float uAmp;
varying vec3 vTint;
varying float vTw;
void main() {
  vTint = aTint;
  float s = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
  vTw = 1.0 - uAmp * (1.0 - s) * 0.75;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w * 0.9999; // pinned to the far plane: always behind the engine, never clipped
  gl_PointSize = aSize * uPx * (0.8 + 0.2 * vTw);
}`;
const STAR_FRAG = `
varying vec3 vTint;
varying float vTw;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  float a = core * core * (0.35 + 0.65 * core);
  gl_FragColor = vec4(vTint * (0.55 + 0.9 * core), a * vTw);
}`;

/** Subtle star tints: mostly white / blue, some gold, a few indigo. [r, g, b, weight] */
const STAR_TINTS: [number, number, number, number][] = [
  [0.88, 0.93, 1.0, 0.5],
  [0.55, 0.78, 1.0, 0.28],
  [1.0, 0.86, 0.58, 0.14],
  [0.64, 0.64, 1.0, 0.08],
];

interface StarLayer {
  points: THREE.Points;
  /** How much of the camera position the layer follows: 1 = glued to the camera (no parallax), 0 = fixed in the world. */
  follow: number;
  /** Slow drift, rad/s */
  spin: number;
}

function createStarLayer(count: number, rMin: number, rMax: number, sizeMin: number, sizeMax: number, follow: number, spin: number, px: number, twinkle: number): StarLayer {
  const pos = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  const speed = new Float32Array(count);
  const tint = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = rMin + Math.random() * (rMax - rMin);
    const q = Math.sqrt(1 - u * u);
    pos[i * 3] = r * q * Math.cos(a);
    pos[i * 3 + 1] = r * u;
    pos[i * 3 + 2] = r * q * Math.sin(a);
    size[i] = sizeMin + (sizeMax - sizeMin) * Math.pow(Math.random(), 2.2); // mostly small, a few bright giants
    phase[i] = Math.random() * Math.PI * 2;
    speed[i] = 0.6 + Math.random() * 2.2;
    let pick = Math.random();
    let c = STAR_TINTS[0];
    for (const t of STAR_TINTS) {
      if (pick < t[3]) {
        c = t;
        break;
      }
      pick -= t[3];
    }
    const lum = 0.55 + 0.45 * ((size[i] - sizeMin) / Math.max(0.001, sizeMax - sizeMin)) + Math.random() * 0.15;
    tint[i * 3] = c[0] * lum;
    tint[i * 3 + 1] = c[1] * lum;
    tint[i * 3 + 2] = c[2] * lum;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: px }, uAmp: { value: twinkle } },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = -10;
  return { points, follow, spin };
}

interface CamTween {
  fromP: THREE.Vector3;
  fromT: THREE.Vector3;
  toP: THREE.Vector3;
  toT: THREE.Vector3;
  start: number;
}

/** Keep the engine fully in frame on narrow (portrait) canvases by widening the vertical field of view. */
const BASE_FOV = 45;
const MIN_HORIZONTAL_ASPECT = 1.15;
function fovForAspect(aspect: number): number {
  if (aspect >= MIN_HORIZONTAL_ASPECT) return BASE_FOV;
  const half = Math.tan((BASE_FOV * Math.PI) / 360);
  const fov = (2 * Math.atan((half * MIN_HORIZONTAL_ASPECT) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return Math.min(fov, 95);
}

/** Radians of camera rotation per full-frame hand sweep (hand-gesture orbit). */
const ORBIT_YAW_GAIN = 4.5;
const ORBIT_PITCH_GAIN = 3.0;

/** Imperative API used by the hand-gesture mode. */
export interface EngineCanvasHandle {
  /** Orbit the camera by a screen-space drag (fractions of the view: +x right, +y down). Smoothed per frame. */
  orbit: (dx: number, dy: number) => void;
  /** Fly the camera to one of the named angles (Isometric, Piston & Spark, Crankshaft, Valve Train). */
  setCameraPreset: (id: CameraPresetId) => void;
}

interface EngineCanvasProps {
  telemetryList: CylinderTelemetry[];
  crankAngle: number;
  viewMode: ViewMode;
  explodedProgress: number;
  engineParams: EngineParams;
  theme?: Theme;
  /** Clear (alpha) background so a live camera feed behind the canvas shows through (AR backdrop mode). */
  transparent?: boolean;
  /** Easter egg: the user clicked / tapped the Deep Space Earth or Moon */
  onEasterEgg?: () => void;
}

/** 3D view of the V8: scene, camera, lights, the engine itself, combustion effects and the heat map. */
export const EngineCanvas = forwardRef<EngineCanvasHandle, EngineCanvasProps>(function EngineCanvas(
  { telemetryList, crankAngle, viewMode, explodedProgress, engineParams, theme = 'dark', transparent = false, onEasterEgg },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const assemblyRef = useRef<V8Assembly | null>(null);
  const visualizerRef = useRef<FlowVisualizer | null>(null);
  const materialsRef = useRef<EngineMaterialPalette | null>(null);
  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster());
  const mouseRef = useRef<THREE.Vector2>(new THREE.Vector2());
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const floorMatRef = useRef<THREE.ShadowMaterial | null>(null);
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;
  const controlsRef = useRef<OrbitControls | null>(null);
  const tweenRef = useRef<CamTween | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPresetId | null>('iso');
  const lightsRef = useRef<{
    ambient: THREE.AmbientLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    rimA: THREE.DirectionalLight;
    rimB: THREE.DirectionalLight;
    under: THREE.PointLight;
  } | null>(null);
  const starsRef = useRef<THREE.Group | null>(null);
  const spaceRef = useRef<THREE.Group | null>(null);
  const eggCbRef = useRef(onEasterEgg);
  eggCbRef.current = onEasterEgg;
  const [eggHover, setEggHover] = useState<boolean>(false);
  const nebulaRef = useRef<THREE.CanvasTexture | null>(null);
  const mossBackdropRef = useRef<THREE.CanvasTexture | null>(null);
  const xmasBackdropRef = useRef<THREE.CanvasTexture | null>(null);
  const snowRef = useRef<THREE.Points | null>(null);
  const decorRef = useRef<THREE.Group | null>(null);
  const lookTargetRef = useRef<LightLook | null>(null);
  const lookSnapRef = useRef<boolean>(true);
  // Auto-Orbit showcase: the camera slowly circles the engine until the user takes over
  const [autoOrbit, setAutoOrbitState] = useState<boolean>(false);
  const autoOrbitRef = useRef<boolean>(false);
  const setAutoOrbit = useCallback((on: boolean) => {
    autoOrbitRef.current = on;
    setAutoOrbitState(on);
  }, []);
  const embersRef = useRef<THREE.Points | null>(null);
  const pendingOrbit = useRef({ theta: 0, phi: 0 });


  // Hover tooltip: name and material of the part under the mouse
  const [hoveredComponent, setHoveredComponent] = useState<{
    name: string;
    category: string;
    material: string;
    tempK?: number;
  } | null>(null);

  // Click-to-inspect: the part the user tapped (the card below reads live telemetry for it)
  const [inspected, setInspected] = useState<{ componentId: string; cylId?: number } | null>(null);

  // The render loop reads the latest props from this ref (no re-subscribing every frame)
  const latestProps = useRef({ telemetryList, crankAngle, viewMode, explodedProgress, engineParams });
  latestProps.current = { telemetryList, crankAngle, viewMode, explodedProgress, engineParams };
  const appliedParamsRef = useRef<EngineParams | null>(null);
  const appliedMaterialRef = useRef<CylinderMaterialId | null>(null);

  const goToPreset = useCallback((id: CameraPresetId) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!camera || !controls || !preset) return;
    pendingOrbit.current.theta = 0;
    pendingOrbit.current.phi = 0;
    setAutoOrbit(false); // picking a preset is an explicit camera choice
    tweenRef.current = {
      fromP: camera.position.clone(),
      fromT: controls.target.clone(),
      toP: new THREE.Vector3(...preset.pos),
      toT: new THREE.Vector3(...preset.target),
      start: performance.now(),
    };
    setActivePreset(id);
  }, [setAutoOrbit]);

  useImperativeHandle(
    ref,
    () => ({
      orbit: (dx, dy) => {
        tweenRef.current = null;
        setAutoOrbit(false); // a hand sweep is manual control
        pendingOrbit.current.theta -= dx * ORBIT_YAW_GAIN;
        pendingOrbit.current.phi -= dy * ORBIT_PITCH_GAIN;
      },
      setCameraPreset: goToPreset,
    }),
    [setAutoOrbit, goToPreset]
  );

  const toggleAutoOrbit = useCallback(() => {
    const next = !autoOrbitRef.current;
    setAutoOrbit(next);
    if (next) {
      tweenRef.current = null;
      setActivePreset(null);
    }
  }, [setAutoOrbit]);

  // Save the current 3D view as a PNG (used for the figures in the technical binder)
  const handleCaptureScreenshot = useCallback(() => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;
    rendererRef.current.render(sceneRef.current, cameraRef.current);
    const link = document.createElement('a');
    link.download = `Physics_Engine_Lab_${Date.now()}.png`;
    link.href = rendererRef.current.domElement.toDataURL('image/png');
    link.click();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const initial = SCENE_THEME[themeRef.current];
    scene.background = new THREE.Color(initial.bg);
    scene.fog = new THREE.FogExp2(initial.bg, 0.006);

    // Camera
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.fov = fovForAspect(container.clientWidth / Math.max(1, container.clientHeight));
    camera.updateProjectionMatrix();
    // The model is ~25 x 20 x 27 units: start far enough back to show all of it (also in the exploded view)
    camera.position.set(23, 21, 29);
    cameraRef.current = camera;

    // Cheaper render budget on phones / tablets (see deviceProfile.ts)
    const profile = getRenderProfile();

    // Renderer with Soft Shadows and High Dynamic Range Exposure
    const renderer = new THREE.WebGLRenderer({
      antialias: profile.antialias,
      alpha: true,
      powerPreference: 'high-performance',
      // Desktop keeps the buffer; on mobile it is skipped (the screenshot button renders and reads in the same tick)
      preserveDrawingBuffer: !profile.isMobile,
    });
    const initW = Math.max(10, container.clientWidth || window.innerWidth);
    const initH = Math.max(10, container.clientHeight || window.innerHeight);
    renderer.setSize(initW, initH, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.maxPixelRatio));
    renderer.domElement.className = 'w-full h-full block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = initial.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // HDR Environment Reflections via PMREMGenerator & RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.5;
    controls.maxDistance = 80;
    controls.target.set(0, 3, 0);
    controls.maxPolarAngle = Math.PI * 0.95;
    controlsRef.current = controls;
    // Grabbing the view with the mouse / finger takes over from a running preset move
    controls.addEventListener('start', () => {
      tweenRef.current = null;
      setActivePreset(null);
      setAutoOrbit(false); // drag / pinch / wheel = manual control: stop the showcase orbit
    });
    const orbitOffset = new THREE.Vector3();
    const orbitSph = new THREE.Spherical();

    // Studio Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambientLight);

    // Warm Key Light (Casts soft shadows)
    const keyLight = new THREE.DirectionalLight(0xfffaed, 2.0);
    keyLight.position.set(14, 22, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 50;
    keyLight.shadow.camera.left = -15;
    keyLight.shadow.camera.right = 15;
    keyLight.shadow.camera.top = 15;
    keyLight.shadow.camera.bottom = -15;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    // Cool Fill Light
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 1.3);
    fillLight.position.set(-16, 14, -12);
    scene.add(fillLight);

    // Cyan Rim Back-Light
    const rimLight = new THREE.DirectionalLight(0x0ea5e9, 1.5);
    rimLight.position.set(0, -12, -18);
    scene.add(rimLight);

    // Deep Space rim lights: cyan + indigo edge light on the metallic V8 parts (intensity 0 outside the dark theme)
    const rimA = new THREE.DirectionalLight(0x38bdf8, 0);
    rimA.position.set(-20, 11, -17);
    scene.add(rimA);
    const rimB = new THREE.DirectionalLight(0x818cf8, 0);
    rimB.position.set(19, 7, -21);
    scene.add(rimB);

    // Red Room: warm red underglow (off in the other themes)
    const underGlow = new THREE.PointLight(0xff1030, 0, 45, 2);
    underGlow.position.set(0, -3.4, 0);
    scene.add(underGlow);
    lightsRef.current = { ambient: ambientLight, key: keyLight, fill: fillLight, rim: rimLight, rimA, rimB, under: underGlow };

    // Deep Space: nebula backdrop + three twinkling, drifting, parallaxing star layers (shown only in the dark theme)
    nebulaRef.current = createNebulaTexture();
    mossBackdropRef.current = createMossBackdropTexture();
    xmasBackdropRef.current = createXmasNightTexture(); // Christmas: moonlit snowy night sky
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const starPx = Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
    const starLight = profile.isMobile ? 0.5 : 1;
    const starGroup = new THREE.Group();
    starGroup.name = 'DeepSpaceStars';
    starGroup.visible = false;
    const starLayers: StarLayer[] = [
      createStarLayer(Math.round(950 * starLight), 170, 240, 1.0, 2.3, 0.92, 0.004, starPx, reduceMotion ? 0 : 1),
      createStarLayer(Math.round(480 * starLight), 110, 165, 1.6, 3.4, 0.78, 0.008, starPx, reduceMotion ? 0 : 1),
      createStarLayer(Math.round(150 * starLight), 70, 105, 2.4, 5.2, 0.55, 0.014, starPx, reduceMotion ? 0 : 1),
    ];
    starLayers.forEach((l) => starGroup.add(l.points));
    scene.add(starGroup);
    starsRef.current = starGroup;

    // Deep Space Easter egg: textured Earth + orbiting Moon (hidden in every other theme and over the AR webcam)
    const space = createEarthMoon(profile.isMobile);
    space.group.visible = false;
    scene.add(space.group);
    spaceRef.current = space.group;
    const spaceOffset = new THREE.Vector3();
    const pickSpace = () =>
      space.group.visible ? raycasterRef.current.intersectObjects([space.earth, space.moon], false)[0] : undefined;

    // Red Room: slow floating embers / dust (visible only in that theme)
    const emberCount = profile.isMobile ? 70 : 160;
    const emberPos = new Float32Array(emberCount * 3);
    const emberSpeed = new Float32Array(emberCount);
    const emberPhase = new Float32Array(emberCount);
    const spawnEmber = (i: number, anywhere: boolean) => {
      emberPos[i * 3] = (Math.random() - 0.5) * 48;
      emberPos[i * 3 + 1] = anywhere ? -5 + Math.random() * 32 : -5 + Math.random() * 2;
      emberPos[i * 3 + 2] = (Math.random() - 0.5) * 48;
      emberSpeed[i] = 0.35 + Math.random() * 0.9;
      emberPhase[i] = Math.random() * Math.PI * 2;
    };
    for (let i = 0; i < emberCount; i++) spawnEmber(i, true);
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    emberGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(emberCount * 3).fill(1), 3));
    const spriteCanvas = document.createElement('canvas');
    spriteCanvas.width = spriteCanvas.height = 32;
    const sctx = spriteCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 32, 32);
    }
    const emberTex = new THREE.CanvasTexture(spriteCanvas);
    const emberMat = new THREE.PointsMaterial({
      map: emberTex,
      color: 0xff4a5a,
      vertexColors: true,
      size: 0.38,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    embers.frustumCulled = false;
    embers.visible = false;
    scene.add(embers);
    embersRef.current = embers;

    // Christmas: gently falling 3D snowflakes drifting down around the engine
    const snowCount = profile.isMobile ? 220 : 520;
    const snowPos = new Float32Array(snowCount * 3);
    const snowSpeed = new Float32Array(snowCount);
    const snowPhase = new Float32Array(snowCount);
    const spawnFlake = (i: number, anywhere: boolean) => {
      snowPos[i * 3] = (Math.random() - 0.5) * 44;
      snowPos[i * 3 + 1] = anywhere ? -4.5 + Math.random() * 31 : 25 + Math.random() * 3;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
      snowSpeed[i] = 0.9 + Math.random() * 1.5;
      snowPhase[i] = Math.random() * Math.PI * 2;
    };
    for (let i = 0; i < snowCount; i++) spawnFlake(i, true);
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      map: emberTex,
      color: 0xffffff,
      size: 0.4,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      fog: false,
    });
    const snow = new THREE.Points(snowGeo, snowMat);
    snow.frustumCulled = false;
    snow.visible = false;
    scene.add(snow);
    snowRef.current = snow;

    // Christmas set dressing: snowy ground disc, snow-capped pines and twinkling string lights / tree stars
    const decor = new THREE.Group();
    decor.name = 'ChristmasDecor';
    decor.visible = false;
    const decorGeos: THREE.BufferGeometry[] = [];
    const decorMats: THREE.Material[] = [];
    const groundCv = document.createElement('canvas');
    groundCv.width = groundCv.height = 256;
    const gctx = groundCv.getContext('2d');
    if (gctx) {
      const gg = gctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      gg.addColorStop(0, 'rgba(236,243,255,1)');
      gg.addColorStop(0.6, 'rgba(214,228,255,0.9)');
      gg.addColorStop(1, 'rgba(214,228,255,0)');
      gctx.fillStyle = gg;
      gctx.fillRect(0, 0, 256, 256);
    }
    const groundTex = new THREE.CanvasTexture(groundCv);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    const groundGeo = new THREE.CircleGeometry(34, 48);
    const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, transparent: true, roughness: 1, metalness: 0, depthWrite: false });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4.52;
    ground.receiveShadow = true;
    decor.add(ground);
    decorGeos.push(groundGeo);
    decorMats.push(groundMat);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x0f4a32, roughness: 0.9, flatShading: true });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xeaf2ff, roughness: 0.95, flatShading: true });
    decorMats.push(treeMat, capMat);
    const lightPos: number[] = [];
    const lightCol: number[] = [];
    const starPos: number[] = [];
    const treeSpots = profile.isMobile ? 6 : 10;
    for (let n = 0; n < treeSpots; n++) {
      // spread around the engine but keep the default camera quadrant (about 10..100 degrees) clear
      const ang = ((10 + (n + 0.5) * (350 / treeSpots) + 90) * Math.PI) / 180;
      const r = 24 + (n % 3) * 3.2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const th = 10 + (n % 4) * 2.2;
      const tier = (k: number) => {
        const f = 1 - k * 0.27;
        const rad = 3.3 * (th / 12) * f;
        const hh = th * 0.42;
        const y = -4.5 + th * 0.18 + k * th * 0.26;
        const cone = new THREE.ConeGeometry(rad, hh, 9);
        const cap = new THREE.ConeGeometry(rad * 0.62, hh * 0.52, 9);
        decorGeos.push(cone, cap);
        const m1 = new THREE.Mesh(cone, treeMat);
        m1.position.set(x, y + hh / 2, z);
        const m2 = new THREE.Mesh(cap, capMat);
        m2.position.set(x, y + hh * 0.74, z);
        m1.castShadow = false;
        decor.add(m1, m2);
      };
      tier(0);
      tier(1);
      tier(2);
      // spiral of warm gold / ruby string lights up the tree
      for (let i = 0; i < 22; i++) {
        const t = i / 21;
        const a = t * Math.PI * 7 + n;
        const rr = 3.2 * (th / 12) * (1 - t * 0.9) + 0.25;
        lightPos.push(x + Math.cos(a) * rr, -4.0 + t * th * 0.9, z + Math.sin(a) * rr);
        if (i % 3 === 0) lightCol.push(1, 0.25, 0.28);
        else lightCol.push(1, 0.78, 0.25);
      }
      starPos.push(x, -4.4 + th * 1.0, z);
    }
    const lightsGeo = new THREE.BufferGeometry();
    lightsGeo.setAttribute('position', new THREE.Float32BufferAttribute(lightPos, 3));
    lightsGeo.setAttribute('color', new THREE.Float32BufferAttribute(lightCol, 3));
    const lightsMat = new THREE.PointsMaterial({ map: emberTex, vertexColors: true, size: 0.55, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ map: emberTex, color: 0xffd36b, size: 1.7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const lightsPts = new THREE.Points(lightsGeo, lightsMat);
    const starPts = new THREE.Points(starGeo, starMat);
    lightsPts.frustumCulled = false;
    starPts.frustumCulled = false;
    decor.add(lightsPts, starPts);
    decorGeos.push(lightsGeo, starGeo);
    decorMats.push(lightsMat, starMat);
    scene.add(decor);
    decorRef.current = decor;
    let lastFrame = performance.now();

    // Reflective Metallic Ground Grid & Shadow Receiver
    const floorGeo = new THREE.PlaneGeometry(60, 60);
    const floorMat = new THREE.ShadowMaterial({ opacity: initial.floorOpacity });
    floorMatRef.current = floorMat;
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.5;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(36, 36, initial.grid, initial.gridFaint);
    grid.position.y = -4.49;
    gridRef.current = grid;
    scene.add(grid);

    // Procedural materials, the V8 and the combustion effects
    const materials = createEngineMaterials();
    materialsRef.current = materials;

    const assembly = new V8Assembly(materials);
    assemblyRef.current = assembly;
    scene.add(assembly.root);

    const visualizer = new FlowVisualizer();
    visualizerRef.current = visualizer;
    scene.add(visualizer.root);

    // Responsive Resize Handler with ResizeObserver (Buffered into RAF to prevent canvas blanking)
    let lastW = initW;
    let lastH = initH;
    let pendingResize = false;
    let targetW = initW;
    let targetH = initH;

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      // Guard against zero/collapsed states (e.g. during layout reflows or tab switching)
      if (w < 10 || h < 10) return;
      // Avoid micro-jitter triggers (sub-pixel oscillation)
      if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 2) return;
      targetW = w;
      targetH = h;
      pendingResize = true;
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // WebGL Context Lost / Restored Protection
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      console.warn('WebGL context lost, awaiting restoration...');
    };
    const handleContextRestored = () => {
      console.info('WebGL context restored');
      if (container) {
        targetW = container.clientWidth;
        targetH = container.clientHeight;
        pendingResize = true;
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Hover tooltip (raycast against the engine meshes)
    const handlePointerMove = (e: MouseEvent) => {
      if (!container || !cameraRef.current || !assemblyRef.current) return;
      const rect = container.getBoundingClientRect();
      mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current);
      const intersects = raycasterRef.current.intersectObjects(assemblyRef.current.root.children, true);

      const spaceHit = pickSpace();
      if (spaceHit && (intersects.length === 0 || spaceHit.distance < intersects[0].distance)) {
        container.style.cursor = 'pointer';
        setEggHover(true);
        setHoveredComponent(null);
        return;
      }
      if (container.style.cursor) container.style.cursor = '';
      setEggHover(false);

      if (intersects.length > 0) {
        let current: THREE.Object3D | null = intersects[0].object;
        while (current && !current.userData?.componentId && current.parent) {
          current = current.parent;
        }
        if (current && current.userData?.componentId) {
          const spec = ENGINE_COMPONENTS[current.userData.componentId as string];
          const cylId = current.userData.cylId as number | undefined;
          const cylTelem = cylId ? latestProps.current.telemetryList.find((c) => c.id === cylId) : undefined;
          if (spec) {
            setHoveredComponent({
              name: cylId ? `${spec.name} (Cyl #${cylId})` : spec.name,
              category: spec.category,
              material: spec.material,
              tempK: cylTelem ? cylTelem.tempKelvin : undefined,
            });
            return;
          }
        }
      }
      setHoveredComponent(null);
    };
    container.addEventListener('mousemove', handlePointerMove);

    // Click / tap to inspect: a press-release that did not drag (so it was not an orbit) picks a part
    const PICK_ROOTS = ['Piston_', 'ConRod_', 'IntakeValves_', 'ExhaustValves_', 'SparkPlug_', 'HeaderBank_'];
    let overlays: THREE.Mesh[] = [];
    let highlightTimer = 0;
    const clearHighlight = () => {
      window.clearTimeout(highlightTimer);
      for (const o of overlays) {
        o.parent?.remove(o);
        (o.material as THREE.Material).dispose();
      }
      overlays = [];
    };
    const highlight = (root: THREE.Object3D, onlyComponent?: string) => {
      clearHighlight();
      const rgb = getComputedStyle(document.documentElement).getPropertyValue('--c-accent').trim().split(/\s+/).map(Number);
      const color = new THREE.Color(rgb.length === 3 && rgb.every(Number.isFinite) ? `rgb(${rgb.join(',')})` : '#38bdf8');
      const meshes: THREE.Mesh[] = [];
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.visible && !m.userData.inspectOverlay && (!onlyComponent || m.userData.componentId === onlyComponent)) meshes.push(m);
      });
      for (const m of meshes) {
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.5,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const ov = new THREE.Mesh(m.geometry, mat);
        ov.userData.inspectOverlay = true;
        ov.raycast = () => {}; // the glow must never be picked or hovered itself
        m.add(ov);
        overlays.push(ov);
      }
      highlightTimer = window.setTimeout(clearHighlight, 2200);
    };

    let down: { id: number; x: number; y: number; t: number } | null = null;
    const handleDown = (e: PointerEvent) => {
      // a second finger means pinch-zoom / two-finger orbit, never a click
      down = down ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const handleUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      if (!d || d.id !== e.pointerId || !cameraRef.current || !assemblyRef.current) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 600) return; // it was a drag / long press
      const rect = container.getBoundingClientRect();
      mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycasterRef.current.setFromCamera(mouseRef.current, cameraRef.current);
      const hit = raycasterRef.current.intersectObjects(assemblyRef.current.root.children, true)[0];
      const spaceHit = pickSpace();
      if (spaceHit && (!hit || spaceHit.distance < hit.distance)) {
        clearHighlight();
        eggCbRef.current?.();
        return;
      }
      if (!hit) {
        clearHighlight();
        return;
      }
      let comp: THREE.Object3D | null = hit.object;
      while (comp && !comp.userData?.componentId && comp.parent) comp = comp.parent;
      const componentId = comp?.userData?.componentId as string | undefined;
      if (!comp || !componentId || !ENGINE_COMPONENTS[componentId]) {
        clearHighlight();
        return;
      }
      // Highlight the whole part: its named group (a piston, a rod, a valve pair...) or every crankshaft piece
      let root: THREE.Object3D = comp;
      for (let n: THREE.Object3D | null = hit.object; n; n = n.parent) {
        if (PICK_ROOTS.some((r) => n!.name.startsWith(r))) {
          root = n;
          break;
        }
      }
      if (componentId === 'crankshaft') highlight(assemblyRef.current.root, 'crankshaft');
      else highlight(root);
      setInspected({ componentId, cylId: comp.userData.cylId as number | undefined });
    };
    container.addEventListener('pointerdown', handleDown);
    container.addEventListener('pointerup', handleUp);
    container.addEventListener('pointercancel', () => {
      down = null;
    });

    // Render loop. It is stopped completely (not just throttled) while the page / app is in the
    // background and restarted when it comes back, so the GPU and CPU stay idle in the meantime.
    let animId = 0;
    let running = false;
    // Wall thermal state only changes with the params object: compute it once per change, not per frame
    let wallParams: EngineParams | null = null;
    let wall = getWallThermalState(latestProps.current.engineParams);
    let headerTempK = wall.wallTempK; // eased, so the headers heat up and cool down smoothly
    const animate = () => {
      animId = requestAnimationFrame(animate);
      const nowMs = performance.now();
      const frameDt = Math.min(0.1, (nowMs - lastFrame) / 1000);
      lastFrame = nowMs;

      // Camera preset move (ease in-out)
      const tw = tweenRef.current;
      if (tw) {
        const k = Math.min(1, (nowMs - tw.start) / PRESET_MS);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        camera.position.lerpVectors(tw.fromP, tw.toP, e);
        controls.target.lerpVectors(tw.fromT, tw.toT, e);
        if (k >= 1) tweenRef.current = null;
      }

      // Red Room embers drift upwards and sway, then respawn near the floor
      if (embers.visible) {
        const t = nowMs / 1000;
        for (let i = 0; i < emberCount; i++) {
          emberPos[i * 3 + 1] += emberSpeed[i] * frameDt;
          emberPos[i * 3] += Math.sin(t * 0.6 + emberPhase[i]) * 0.25 * frameDt;
          emberPos[i * 3 + 2] += Math.cos(t * 0.5 + emberPhase[i]) * 0.25 * frameDt;
          if (emberPos[i * 3 + 1] > 27) spawnEmber(i, false);
        }
        emberGeo.attributes.position.needsUpdate = true;
      }

      // Christmas snowflakes: fall slowly with a gentle sideways drift, respawn above the engine
      if (snow.visible) {
        const t = nowMs / 1000;
        for (let i = 0; i < snowCount; i++) {
          snowPos[i * 3 + 1] -= snowSpeed[i] * frameDt;
          snowPos[i * 3] += Math.sin(t * 0.5 + snowPhase[i]) * 0.45 * frameDt;
          snowPos[i * 3 + 2] += Math.cos(t * 0.4 + snowPhase[i]) * 0.35 * frameDt;
          if (snowPos[i * 3 + 1] < -4.5) spawnFlake(i, false);
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      // Christmas string lights and tree stars twinkle
      if (decor.visible) {
        const tt = nowMs / 1000;
        lightsMat.opacity = 0.72 + 0.28 * Math.sin(tt * 2.6);
        starMat.opacity = 0.7 + 0.3 * Math.sin(tt * 1.7 + 1.3);
      }

      // Studio lights glide toward the current theme's look (Ultra: green -> amber -> crimson)
      const lookT = lookTargetRef.current;
      const lt = lightsRef.current;
      if (lookT && lt) {
        const k = 1 - Math.exp(-frameDt * 6);
        easeLight(lt.ambient, lookT.ambient, k);
        easeLight(lt.key, lookT.key, k);
        easeLight(lt.fill, lookT.fill, k);
        easeLight(lt.rim, lookT.rim, k);
        easeLight(lt.rimA, lookT.rimA, k);
        easeLight(lt.rimB, lookT.rimB, k);
        easeLight(lt.under, [lookT.underColor, lookT.under], k);
      }

      // Hand-gesture orbit: ease towards the requested rotation so ~30 Hz tracking looks smooth at 60 Hz
      const po = pendingOrbit.current;
      if (Math.abs(po.theta) > 1e-4 || Math.abs(po.phi) > 1e-4) {
        const k = 0.3;
        orbitOffset.copy(camera.position).sub(controls.target);
        orbitSph.setFromVector3(orbitOffset);
        orbitSph.theta += po.theta * k;
        orbitSph.phi = Math.min(controls.maxPolarAngle, Math.max(0.05, orbitSph.phi + po.phi * k));
        orbitSph.makeSafe();
        orbitOffset.setFromSpherical(orbitSph);
        camera.position.copy(controls.target).add(orbitOffset);
        camera.lookAt(controls.target);
        po.theta *= 1 - k;
        po.phi *= 1 - k;
      }
      // Star layers follow the camera by different amounts (parallax) and drift slowly; they twinkle in the shader
      if (starGroup.visible) {
        const ts = nowMs / 1000;
        for (const l of starLayers) {
          l.points.position.copy(camera.position).multiplyScalar(l.follow);
          if (!reduceMotion) l.points.rotation.y += frameDt * l.spin;
          (l.points.material as THREE.ShaderMaterial).uniforms.uTime.value = ts;
        }
      }

      // Earth + Moon sit in the upper-right of the view whatever the camera does (never in front of the engine)
      if (space.group.visible) {
        const halfH = SPACE_DIST * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const asp = Math.min(1.8, Math.max(0.6, camera.aspect));
        spaceOffset.set(0.62 * halfH * asp, 0.6 * halfH, -SPACE_DIST).applyQuaternion(camera.quaternion);
        space.group.position.copy(camera.position).add(spaceOffset);
        if (!reduceMotion) {
          space.earth.rotation.y += frameDt * 0.05;
          space.moonPivot.rotation.y += frameDt * 0.12;
        }
      }

      // Auto-Orbit: gentle lap around the engine (paused while a preset move or a hand sweep is running)
      controls.autoRotate = autoOrbitRef.current && !tweenRef.current;
      controls.autoRotateSpeed = AUTO_ORBIT_SPEED;
      controls.update(frameDt);

      if (pendingResize) {
        lastW = targetW;
        lastH = targetH;
        camera.aspect = targetW / targetH;
        camera.fov = fovForAspect(camera.aspect);
        camera.updateProjectionMatrix();
        renderer.setSize(targetW, targetH, false);
        pendingResize = false;
      }

      const p = latestProps.current;
      const palette = materialsRef.current;
      const asm = assemblyRef.current;
      const viz = visualizerRef.current;
      if (asm && viz && palette) {
        // Control 3: re-skin block / pistons / sleeves when the material changes
        if (appliedMaterialRef.current !== p.engineParams.material) {
          applyCylinderMaterial(palette, p.engineParams.material);
          appliedMaterialRef.current = p.engineParams.material;
        }
        // Wall-temperature heat map: blue at coolant temperature, red at the material limit
        if (wallParams !== p.engineParams) {
          wall = getWallThermalState(p.engineParams);
          wallParams = p.engineParams;
        }
        applyHeatMap(
          palette,
          (wall.wallTempK - WALL_MODEL.coolantTempK) / (wall.maxServiceTempK - WALL_MODEL.coolantTempK)
        );

        // Exhaust headers glow with the wall temperature: cold metal -> cherry red -> orange-amber
        headerTempK += (wall.wallTempK - headerTempK) * (1 - Math.exp(-frameDt * 2.5));
        applyHeaderThermalGlow(palette, headerTempK);

        // Control 2: push bore / stroke into the meshes only when they changed (no rebuild)
        if (appliedParamsRef.current !== p.engineParams) {
          asm.setEngineParams(p.engineParams);
          appliedParamsRef.current = p.engineParams;
        }

        asm.updateKinematics(
          p.telemetryList,
          100,
          p.explodedProgress,
          'translucent',
          p.viewMode === 'cutaway',
          null,
          null,
          p.crankAngle
        );

        // Control 1: flame colour / brightness follow heat input
        viz.setHeatInput(p.engineParams.heatInputPct);
        viz.update(p.telemetryList);
      }

      renderer.render(scene, camera);
    };
    const startLoop = () => {
      if (running) return;
      running = true;
      animId = requestAnimationFrame(animate);
    };
    const stopLoop = () => {
      running = false;
      cancelAnimationFrame(animId);
    };
    // visibilitychange also fires when the Android activity is paused / resumed (Capacitor WebView)
    const handleVisibility = () => (document.hidden ? stopLoop() : startLoop());
    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) startLoop();

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      container.removeEventListener('mousemove', handlePointerMove);
      container.removeEventListener('pointerdown', handleDown);
      container.removeEventListener('pointerup', handleUp);
      clearHighlight();
      controlsRef.current = null;
      lightsRef.current = null;
      embersRef.current = null;
      starsRef.current = null;
      spaceRef.current = null;
      scene.remove(space.group);
      space.dispose();
      starLayers.forEach((l) => {
        l.points.geometry.dispose();
        (l.points.material as THREE.ShaderMaterial).dispose();
      });
      nebulaRef.current?.dispose();
      nebulaRef.current = null;
      mossBackdropRef.current?.dispose();
      mossBackdropRef.current = null;
      xmasBackdropRef.current?.dispose();
      xmasBackdropRef.current = null;
      snowRef.current = null;
      decorRef.current = null;
      decorGeos.forEach((g) => g.dispose());
      decorMats.forEach((m) => m.dispose());
      groundTex.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
      emberTex.dispose();
      renderer.dispose();
      pmremGenerator.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Switch the scene between the dark and light theme (and the transparent AR backdrop) without rebuilding it
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;
    const t = SCENE_THEME[theme];
    const space = theme === 'dark' && !transparent; // Deep Space backdrop: not over the AR webcam feed
    if (spaceRef.current) spaceRef.current.visible = space;
    if (transparent) {
      scene.background = null;
      scene.fog = null;
      renderer.setClearColor(0x000000, 0);
    } else {
      scene.background =
        space && nebulaRef.current
          ? nebulaRef.current
          : theme === 'moss' && mossBackdropRef.current
            ? mossBackdropRef.current
            : theme === 'christmas' && xmasBackdropRef.current
              ? xmasBackdropRef.current
              : new THREE.Color(t.bg);
      if (scene.fog) (scene.fog as THREE.FogExp2).color.setHex(t.bg);
      else scene.fog = new THREE.FogExp2(t.bg, 0.006);
    }
    if (gridRef.current) gridRef.current.visible = !transparent && theme !== 'christmas'; // Christmas: snowy ground instead of the grid

    // Studio lights, image-based lighting, embers, exhaust-header glow and flame palette follow the theme
    const look = LIGHT_LOOK[theme];
    lookTargetRef.current = look;
    const lights = lightsRef.current;
    if (lights && lookSnapRef.current) {
      lookSnapRef.current = false; // first application snaps; later theme / thermal-stage changes glide in the render loop
      easeLight(lights.ambient, look.ambient, 1);
      easeLight(lights.key, look.key, 1);
      easeLight(lights.fill, look.fill, 1);
      easeLight(lights.rim, look.rim, 1);
      easeLight(lights.rimA, look.rimA, 1);
      easeLight(lights.rimB, look.rimB, 1);
      easeLight(lights.under, [look.underColor, look.under], 1);
    }
    scene.environmentIntensity = look.env;
    const motes = embersRef.current;
    if (motes) {
      motes.visible = theme === 'red' || theme === 'moss' || theme === 'amber';
      // Red Room: crimson embers. Moss Green: floating emerald + golden dust motes (per-mote vertex tint).
      const mat = motes.material as THREE.PointsMaterial;
      mat.color.setHex(theme === 'moss' || theme === 'amber' ? 0xffffff : 0xff4a5a);
      const col = motes.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < col.count; i++) {
        if (theme === 'moss') {
          const gold = i % 3 === 0;
          col.setXYZ(i, gold ? 0.98 : 0.29, gold ? 0.75 : 0.87, gold ? 0.14 : 0.5);
        } else if (theme === 'amber') {
          const pale = i % 3 === 0;
          col.setXYZ(i, pale ? 0.99 : 0.96, pale ? 0.83 : 0.62, pale ? 0.3 : 0.04);
        } else {
          col.setXYZ(i, 1, 1, 1);
        }
      }
      col.needsUpdate = true;
    }
    if (materialsRef.current) applyRedRoomMaterials(materialsRef.current, theme === 'red', theme === 'moss', theme === 'amber', theme === 'christmas');
    visualizerRef.current?.setRedRoom(theme === 'red');
    visualizerRef.current?.setMoss(theme === 'moss'); // emerald-gold combustion
    visualizerRef.current?.setSpace(theme === 'dark'); // ion-blue plasma combustion
    visualizerRef.current?.setAmber(theme === 'amber'); // Ultra caution: amber-gold combustion
    visualizerRef.current?.setChristmas(theme === 'christmas'); // golden-red combustion
    if (snowRef.current) snowRef.current.visible = theme === 'christmas';
    if (decorRef.current) decorRef.current.visible = theme === 'christmas' && !transparent;
    if (starsRef.current) starsRef.current.visible = space;
    renderer.toneMappingExposure = t.exposure;
    if (floorMatRef.current) floorMatRef.current.opacity = t.floorOpacity;
    const grid = gridRef.current;
    if (grid) {
      const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
      (mats[0] as THREE.LineBasicMaterial).color.setHex(t.grid);
      if (mats[1]) (mats[1] as THREE.LineBasicMaterial).color.setHex(t.gridFaint);
    }
  }, [theme, transparent]);

  return (
    <div className="relative z-[1] w-full h-full overflow-hidden">
      <div
        ref={containerRef}
        role="img"
        aria-label="Interactive 3D model of a four-stroke V8 engine. Drag to rotate, pinch or scroll to zoom."
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing overflow-hidden"
      />

      {/* Hover badge: what is this part? */}
      {hoveredComponent && (
        <div className="absolute top-3 left-3 z-10 pointer-events-none bg-panel/95 border border-accent/60 rounded-lg p-2.5 shadow-xl max-w-[min(20rem,calc(100%-5.5rem))] text-xs font-sans">
          <span className="font-mono text-[10px] text-accent uppercase tracking-wider block">{hoveredComponent.category}</span>
          <span className="font-bold text-fg block mt-0.5">{hoveredComponent.name}</span>
          <span className="text-[11px] text-fg-muted block mt-0.5">{hoveredComponent.material}</span>
          {hoveredComponent.tempK !== undefined && (
            <span className="text-[11px] font-mono text-warm font-semibold block mt-0.5">
              Gas temperature: {(hoveredComponent.tempK - 273.15).toFixed(0)} °C
            </span>
          )}
        </div>
      )}

      {eggHover && !hoveredComponent && (
        <div className="absolute top-3 left-3 z-10 pointer-events-none bg-panel/95 border border-accent/60 rounded-lg px-2.5 py-1.5 shadow-xl text-xs font-semibold text-fg">
          ✨ Secret Easter Egg: Click Earth or Moon
        </div>
      )}

      {/* Click-to-inspect card (live values for the part the user tapped) */}
      {inspected && (() => {
        const spec = ENGINE_COMPONENTS[inspected.componentId];
        if (!spec) return null;
        const th = getPartThermal(inspected.componentId, engineParams);
        const cyl = inspected.cylId ? telemetryList.find((c) => c.id === inspected.cylId) : undefined;
        const um = Math.abs(th.dLum) >= 100 ? th.dLum.toFixed(0) : th.dLum.toFixed(1);
        return (
          <div
            role="region"
            aria-label="Inspected engine part"
            className="absolute bottom-16 left-3 z-20 w-[min(21rem,calc(100%-1.5rem))] max-h-[55%] overflow-y-auto bg-panel/95 border border-accent/60 rounded-xl p-3 shadow-2xl backdrop-blur text-xs font-sans"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-[10px] text-accent uppercase tracking-wider block">{spec.category}</span>
                <span className="font-bold text-fg text-sm block leading-tight">
                  {spec.name}
                  {inspected.cylId ? ` (Cyl #${inspected.cylId})` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspected(null)}
                aria-label="Close part info"
                className="shrink-0 -mt-1 -mr-1 inline-flex items-center justify-center w-8 h-8 rounded-lg text-fg-muted hover:text-fg hover:bg-raised-hover"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-fg-soft leading-snug">
              <span className="font-semibold text-fg">4-stroke role: </span>
              {PART_ROLES[inspected.componentId] ?? spec.kinematicRole}
            </p>
            {cyl && (
              <p className="mt-1.5 font-mono text-[11px] text-fg-soft">
                Cyl #{cyl.id} now: <span className="text-accent font-semibold">{cyl.stroke}</span> stroke
              </p>
            )}
            <div className="mt-2 space-y-0.5 font-mono text-[11px]">
              {cyl && (
                <div className="flex justify-between gap-2">
                  <span className="text-fg-muted">Gas T (live)</span>
                  <span className="text-warm font-semibold">
                    {cyl.tempKelvin.toFixed(0)} K · {(cyl.tempKelvin - 273.15).toFixed(0)} °C
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-fg-muted">T ({th.tempBasisLabel})</span>
                <span className="text-warm font-semibold">
                  {th.tempK.toFixed(0)} K · {(th.tempK - 273.15).toFixed(0)} °C
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-fg-muted">ΔL = α L₀ ΔT</span>
                <span className="text-good font-semibold">{um} µm</span>
              </div>
            </div>
            <p className="mt-1.5 text-[10px] text-fg-muted leading-snug">
              α = {(th.alphaPerK * 1e6).toFixed(1)}×10⁻⁶ /K ({th.materialLabel}), L₀ = {th.l0Mm.toFixed(0)} mm ({th.l0Label}), ΔT = {th.dTK.toFixed(0)} K above 298 K.
            </p>
          </div>
        );
      })()}

      <button
        type="button"
        onClick={handleCaptureScreenshot}
        className="absolute bottom-3 right-3 z-10 min-h-[44px] bg-panel/90 hover:bg-raised-hover text-fg-soft hover:text-fg border border-line-strong rounded-lg px-3 py-1.5 shadow-lg backdrop-blur flex items-center gap-1.5 text-xs font-sans"
        title="Save the current 3D view as a PNG image"
        aria-label="Save image"
      >
        <Camera className="w-4 h-4 text-accent" aria-hidden="true" />
        <span className="hidden md:inline">Save image</span>
      </button>

      <div
        role="group"
        aria-label="Camera angle"
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex max-w-[calc(100%-6.5rem)] md:max-w-[calc(100%-15rem)] overflow-x-auto no-scrollbar rounded-full border border-line-strong bg-panel/80 backdrop-blur p-0.5 shadow-lg font-sans"
      >
        {CAMERA_PRESETS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => goToPreset(c.id)}
            aria-pressed={activePreset === c.id}
            title={`Camera: ${c.label}`}
            className={`shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition ${
              activePreset === c.id ? 'bg-accent text-app' : 'text-fg-soft hover:text-fg'
            }`}
          >
            <span className="md:hidden">{c.short}</span>
            <span className="hidden md:inline">{c.label}</span>
          </button>
        ))}
        <span aria-hidden="true" className="shrink-0 self-stretch w-px my-1.5 mx-0.5 bg-line-strong/70" />
        <button
          type="button"
          onClick={toggleAutoOrbit}
          aria-pressed={autoOrbit}
          title="Auto-Orbit: slowly circle the engine (drag or pinch to take over)"
          className={`shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition ${
            autoOrbit ? 'bg-accent text-app' : 'text-fg-soft hover:text-fg'
          }`}
        >
          <Orbit className={`w-3.5 h-3.5 ${autoOrbit ? 'animate-spin [animation-duration:6s]' : ''}`} aria-hidden="true" />
          <span className="md:hidden">Orbit</span>
          <span className="hidden md:inline">Auto-Orbit</span>
        </button>
      </div>

      <div className="hidden lg:block absolute bottom-3 left-3 z-10 pointer-events-none text-[11px] text-fg-soft font-sans max-w-[45%] bg-panel/75 rounded-md px-2 py-1">
        Drag to rotate · pinch or scroll to zoom · click a part to inspect
      </div>
    </div>
  );
});
