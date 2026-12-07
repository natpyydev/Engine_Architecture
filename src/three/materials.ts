import * as THREE from 'three';
import { CylinderMaterialId } from '../engine/engineParams';
import { getCylinderMaterial, PartLook } from '../engine/cylinderMaterials';

export interface EngineMaterialPalette {
  block: THREE.MeshStandardMaterial;
  blockCutaway: THREE.MeshStandardMaterial;
  crankshaft: THREE.MeshStandardMaterial;
  crankCounterweight: THREE.MeshStandardMaterial;
  flywheel: THREE.MeshStandardMaterial;
  piston: THREE.MeshStandardMaterial;
  pistonSkirt: THREE.MeshStandardMaterial;
  wristPin: THREE.MeshStandardMaterial;
  conRod: THREE.MeshStandardMaterial;
  conRodCap: THREE.MeshStandardMaterial;
  camshaft: THREE.MeshStandardMaterial;
  valveIntake: THREE.MeshStandardMaterial;
  valveExhaust: THREE.MeshStandardMaterial;
  valveSpring: THREE.MeshStandardMaterial;
  cylinderLiner: THREE.MeshStandardMaterial;
  intakeManifold: THREE.MeshStandardMaterial;
  exhaustHeaders: THREE.MeshStandardMaterial;
  sparkPlugCeramic: THREE.MeshStandardMaterial;
  sparkPlugMetal: THREE.MeshStandardMaterial;
  timingChain: THREE.MeshStandardMaterial;
  starterMotor: THREE.MeshStandardMaterial;
  mainCap: THREE.MeshStandardMaterial;
  gasket: THREE.MeshStandardMaterial;
  oilFilter: THREE.MeshStandardMaterial;
  boltMetal: THREE.MeshStandardMaterial;
  brassPlug: THREE.MeshStandardMaterial;
  highlighted: THREE.MeshStandardMaterial;
  combustionFlameCore: THREE.MeshBasicMaterial;
  combustionFlameOuter: THREE.MeshBasicMaterial;
  sparkArc: THREE.MeshBasicMaterial;
}

export function createEngineMaterials(): EngineMaterialPalette {
  return {
    block: new THREE.MeshStandardMaterial({
      color: 0x334155, // Automotive die-cast aluminum block
      metalness: 0.72,
      roughness: 0.36,
      envMapIntensity: 1.5,
      side: THREE.DoubleSide,
    }),
    blockCutaway: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.85,
      roughness: 0.20,
      transparent: true,
      opacity: 0.20,
      depthWrite: false,
      envMapIntensity: 1.8,
      side: THREE.DoubleSide,
    }),
    crankshaft: new THREE.MeshStandardMaterial({
      color: 0xf8fafc, // Mirror-polished induction-hardened steel
      metalness: 0.98,
      roughness: 0.05,
      envMapIntensity: 3.2,
    }),
    crankCounterweight: new THREE.MeshStandardMaterial({
      color: 0x475569, // Forged micro-alloy steel with machined chamfers
      metalness: 0.88,
      roughness: 0.32,
      envMapIntensity: 1.8,
    }),
    flywheel: new THREE.MeshStandardMaterial({
      color: 0x64748b, // Forged 1045 high-carbon steel
      metalness: 0.92,
      roughness: 0.20,
      envMapIntensity: 1.8,
    }),
    piston: new THREE.MeshStandardMaterial({
      color: 0xe2e8f0, // Precision CNC machined forged aluminum crown
      metalness: 0.94,
      roughness: 0.12,
      envMapIntensity: 2.4,
    }),
    pistonSkirt: new THREE.MeshStandardMaterial({
      color: 0x1e293b, // Low-friction MoS2 / resin skirt coating
      metalness: 0.50,
      roughness: 0.55,
      envMapIntensity: 0.9,
    }),
    wristPin: new THREE.MeshStandardMaterial({
      color: 0xf8fafc, // DLC-coated mirror steel wrist pin
      metalness: 0.98,
      roughness: 0.04,
      envMapIntensity: 3.0,
    }),
    conRod: new THREE.MeshStandardMaterial({
      color: 0xc4d1de, // Sinter-forged H-beam alloy steel
      metalness: 0.95,
      roughness: 0.16,
      envMapIntensity: 2.4,
    }),
    conRodCap: new THREE.MeshStandardMaterial({
      color: 0xa9bac9,
      metalness: 0.95,
      roughness: 0.18,
      envMapIntensity: 2.2,
    }),
    camshaft: new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.95,
      roughness: 0.14,
      envMapIntensity: 2.2,
    }),
    valveIntake: new THREE.MeshStandardMaterial({
      color: 0x38bdf8, // Lightweight aerospace titanium alloy (cyan anodized badge)
      metalness: 0.88,
      roughness: 0.15,
      envMapIntensity: 2.2,
    }),
    valveExhaust: new THREE.MeshStandardMaterial({
      color: 0xf97316, // Heat-treated sodium-cooled Inconel 751
      metalness: 0.90,
      roughness: 0.20,
      envMapIntensity: 2.0,
    }),
    valveSpring: new THREE.MeshStandardMaterial({
      color: 0x0f172a, // High-tensile shot-peened spring wire
      metalness: 0.96,
      roughness: 0.15,
      envMapIntensity: 2.0,
    }),
    cylinderLiner: new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Precision cross-hatch honed ductile cast iron
      metalness: 0.90,
      roughness: 0.14,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      envMapIntensity: 2.6,
      side: THREE.DoubleSide,
    }),
    intakeManifold: new THREE.MeshStandardMaterial({
      color: 0x1e293b, // Cast aluminum tuned plenum
      metalness: 0.84,
      roughness: 0.25,
      envMapIntensity: 1.6,
    }),
    exhaustHeaders: new THREE.MeshStandardMaterial({
      color: 0xc07a4a, // Beautiful heat-tempered bronze-purple 304 stainless steel
      metalness: 0.96,
      roughness: 0.18,
      envMapIntensity: 2.8,
    }),
    sparkPlugCeramic: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.05,
      roughness: 0.10,
      envMapIntensity: 1.2,
    }),
    sparkPlugMetal: new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.10,
      envMapIntensity: 2.5,
    }),
    timingChain: new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.94,
      roughness: 0.18,
      envMapIntensity: 1.8,
    }),
    starterMotor: new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.85,
      roughness: 0.32,
      envMapIntensity: 1.3,
    }),
    mainCap: new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.90,
      roughness: 0.25,
      envMapIntensity: 1.8,
    }),
    gasket: new THREE.MeshStandardMaterial({
      color: 0xd97736, // Multi-layer steel with embossed copper sealing beads
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 2.2,
    }),
    oilFilter: new THREE.MeshStandardMaterial({
      color: 0x0284c7, // Glossy blue filter canister
      metalness: 0.65,
      roughness: 0.18,
      envMapIntensity: 2.2,
    }),
    boltMetal: new THREE.MeshStandardMaterial({
      color: 0xf1f5f9, // Cadmium / zinc-plated 12-point bolts
      metalness: 0.98,
      roughness: 0.08,
      envMapIntensity: 2.8,
    }),
    brassPlug: new THREE.MeshStandardMaterial({
      color: 0xd4af37, // Golden brass expansion freeze plugs
      metalness: 0.96,
      roughness: 0.20,
      envMapIntensity: 2.4,
    }),
    highlighted: new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00d4ff,
      emissiveIntensity: 0.95,
      metalness: 0.85,
      roughness: 0.15,
      envMapIntensity: 2.8,
    }),
    combustionFlameCore: new THREE.MeshBasicMaterial({
      color: 0xfffbeb,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    combustionFlameOuter: new THREE.MeshBasicMaterial({
      color: 0xff4500,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    sparkArc: new THREE.MeshBasicMaterial({
      color: 0xa5b4fc,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
    }),
  };
}
// ---------------------------------------------------------------------------------------------
// Cylinder material selector (block / piston crowns / cylinder sleeves)
// ---------------------------------------------------------------------------------------------

const grainCache: Partial<Record<'sand' | 'brushed', THREE.Texture>> = {};

/** Small procedural bump texture drawn on a canvas (no image files, fully offline). */
function getGrainTexture(kind: 'sand' | 'brushed'): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cached = grainCache[kind];
  if (cached) return cached;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  if (kind === 'sand') {
    for (let i = 0; i < 9000; i++) {
      const v = 70 + Math.floor(Math.random() * 150);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      const w = 1 + Math.floor(Math.random() * 3);
      ctx.fillRect(Math.random() * size, Math.random() * size, w, w);
    }
  } else {
    for (let y = 0; y < size; y++) {
      const v = 110 + Math.floor(Math.random() * 60);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  grainCache[kind] = tex;
  return tex;
}

function applyLook(mat: THREE.MeshStandardMaterial, look: PartLook) {
  mat.color.setHex(look.color);
  mat.metalness = look.metalness;
  mat.roughness = look.roughness;
  mat.envMapIntensity = look.envMapIntensity;
  const grain = look.grain === 'none' ? null : getGrainTexture(look.grain);
  if (mat.bumpMap !== grain) {
    mat.bumpMap = grain;
    mat.bumpScale = look.grain === 'sand' ? 1.5 : 0.8;
    mat.needsUpdate = true; // shader variant changes when a map is added / removed
  }
}

/** Re-skin the engine block, piston crowns and cylinder sleeves for the chosen material. */
export function applyCylinderMaterial(palette: EngineMaterialPalette, id: CylinderMaterialId) {
  const spec = getCylinderMaterial(id);
  applyLook(palette.block, spec.look.block);
  applyLook(palette.piston, spec.look.piston);
  applyLook(palette.cylinderLiner, spec.look.liner);
}

// Wall-temperature heat map colours: cool blue -> cyan -> amber -> red
const HEAT_MAP_STOPS: [number, THREE.Color][] = [
  [0.0, new THREE.Color(0x2563eb)], // coolant temperature: blue
  [0.35, new THREE.Color(0x06b6d4)], // cyan
  [0.7, new THREE.Color(0xf59e0b)], // amber
  [1.0, new THREE.Color(0xef4444)], // at the material limit: red
];
const heatTmp = new THREE.Color();

/** Heat-map colour for a position 0 (cool) .. 1 (at the service-temperature limit). */
export function getHeatMapColor(position01: number, out: THREE.Color = heatTmp): THREE.Color {
  const t = Math.max(0, Math.min(1, position01));
  for (let i = 1; i < HEAT_MAP_STOPS.length; i++) {
    if (t <= HEAT_MAP_STOPS[i][0]) {
      const [t0, c0] = HEAT_MAP_STOPS[i - 1];
      const [t1, c1] = HEAT_MAP_STOPS[i];
      return out.lerpColors(c0, c1, (t - t0) / (t1 - t0));
    }
  }
  return out.copy(HEAT_MAP_STOPS[HEAT_MAP_STOPS.length - 1][1]);
}

/**
 * Wall-temperature heat map on the block, piston crowns and cylinder sleeves.
 * position = (T_wall - T_coolant) / (T_limit - T_coolant): 0 = cool blue, 1 = red at the limit, >1 = glowing red.
 * Cheap enough to call every frame.
 */
export function applyHeatMap(palette: EngineMaterialPalette, position: number) {
  const color = getHeatMapColor(position);
  const over = Math.max(0, Math.min(1, position - 1)); // extra glow once the limit is exceeded
  const set = (m: THREE.MeshStandardMaterial, base: number) => {
    m.emissive.copy(color);
    m.emissiveIntensity = base + over * 0.6;
  };
  set(palette.piston, 0.45);
  set(palette.cylinderLiner, 0.4);
  set(palette.block, 0.18);
}

const HEADER_BRONZE = new THREE.Color(0xc07a4a);
const HEADER_RUBY = new THREE.Color(0x8a0b22);
const HEADER_GLOW = new THREE.Color(0xff1030);
const HEADER_MOSS = new THREE.Color(0x4a5a1e);
const HEADER_MOSS_GLOW = new THREE.Color(0xd4a017);
const HEADER_AMBER = new THREE.Color(0x7a4a0a);
const HEADER_AMBER_GLOW = new THREE.Color(0xf59e0b);
const HEADER_XMAS = new THREE.Color(0x7a1020);
const HEADER_XMAS_GLOW = new THREE.Color(0xfbbf24);

/** Red Room: the exhaust headers glow like deep ruby / neon-crimson hot metal; off = the normal bronze steel. */
export function applyRedRoomMaterials(palette: EngineMaterialPalette, on: boolean, moss = false, amber = false, christmas = false) {
  const m = palette.exhaustHeaders;
  if (amber || christmas) {
    // Ultra caution: warm amber hot metal. Christmas: ruby headers with a golden glow.
    m.color.copy(amber ? HEADER_AMBER : HEADER_XMAS);
    m.emissive.copy(amber ? HEADER_AMBER_GLOW : HEADER_XMAS_GLOW);
    m.emissiveIntensity = amber ? 0.55 : 0.45;
    return;
  }
  if (moss) {
    // Moss Green: headers glow like warm emerald-gold hot metal
    m.color.copy(HEADER_MOSS);
    m.emissive.copy(HEADER_MOSS_GLOW);
    m.emissiveIntensity = 0.5;
    return;
  }
  m.color.copy(on ? HEADER_RUBY : HEADER_BRONZE);
  m.emissive.copy(on ? HEADER_GLOW : new THREE.Color(0x000000));
  m.emissiveIntensity = on ? 0.55 : 0;
}

const GLOW_CHERRY = new THREE.Color(0xe01a2a);
const GLOW_ORANGE = new THREE.Color(0xff9a1c);
const smooth01 = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * Exhaust header glow from the cylinder wall temperature: cold metal below 450 K, cherry red at about
 * 550 K, bright orange-amber from 800 K up. It sets only the emissive part, so the theme keeps its metal colour.
 */
export function applyHeaderThermalGlow(palette: EngineMaterialPalette, wallTempK: number) {
  const m = palette.exhaustHeaders;
  const heat = smooth01((wallTempK - 450) / 100); // 0 at 450 K, 1 at 550 K
  const toOrange = smooth01((wallTempK - 550) / 250); // 0 at 550 K, 1 at 800 K
  m.emissive.copy(GLOW_CHERRY).lerp(GLOW_ORANGE, toOrange);
  m.emissiveIntensity = heat * (0.9 + 0.9 * toOrange);
}
