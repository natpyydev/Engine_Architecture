import * as THREE from 'three';
import { CylinderTelemetry } from '../engine/types';
import { CYLINDERS } from '../engine/firingOrder';
import { getPeakCombustionTempK } from '../engine/thermodynamics';
import { SparkFlashTracker } from './sparkFlash';

/**
 * Combustion effects drawn on top of the V8: spark, flame, chamber light and exhaust puffs.
 * The flame colour, width and brightness follow the peak gas temperature set by Control 1 (Heat Input).
 */

// Flame colour vs. peak combustion temperature (K). The 2700 K stops are the baseline look.
const FLAME_OUTER_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x7a1010)], // dim deep red
  [1800, new THREE.Color(0xc2290a)],
  [2700, new THREE.Color(0xff4500)], // baseline orange-red
  [3200, new THREE.Color(0xffa030)],
  [3650, new THREE.Color(0xffe08a)], // very hot: yellow-white
];
const FLAME_CORE_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0xff7a3d)],
  [2700, new THREE.Color(0xfffbeb)], // baseline white-hot core
  [3650, new THREE.Color(0xd6e6ff)], // blue-white
];
const FLAME_LIGHT_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0xb91c1c)],
  [2700, new THREE.Color(0xff6a00)], // baseline chamber flash light
  [3650, new THREE.Color(0xffd9a0)],
];

// Red Room palette: ruby / neon-crimson combustion
const RED_FLAME_OUTER_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x3a0010)],
  [1800, new THREE.Color(0x8a0a22)],
  [2700, new THREE.Color(0xff1e42)],
  [3200, new THREE.Color(0xff3a6a)],
  [3650, new THREE.Color(0xff8aa0)],
];
const RED_FLAME_CORE_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0xff4060)],
  [2700, new THREE.Color(0xffd0d8)],
  [3650, new THREE.Color(0xffe8ee)],
];
const RED_FLAME_LIGHT_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x7a0018)],
  [2700, new THREE.Color(0xff1e42)],
  [3650, new THREE.Color(0xff6b81)],
];

// Ultra caution palette: warm amber / gold combustion
const AMBER_FLAME_OUTER_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x4a2a02)],
  [1800, new THREE.Color(0xb45309)],
  [2700, new THREE.Color(0xf59e0b)],
  [3200, new THREE.Color(0xfbbf24)],
  [3650, new THREE.Color(0xfef3c7)],
];
const AMBER_FLAME_CORE_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0xfbbf24)],
  [2700, new THREE.Color(0xfff1c2)],
  [3650, new THREE.Color(0xfffbeb)],
];
const AMBER_FLAME_LIGHT_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x92400e)],
  [2700, new THREE.Color(0xf59e0b)],
  [3650, new THREE.Color(0xfde68a)],
];

// Christmas palette: warm golden-red combustion
const XMAS_FLAME_OUTER_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x4a0a10)],
  [1800, new THREE.Color(0xb91c1c)],
  [2700, new THREE.Color(0xef4444)],
  [3200, new THREE.Color(0xfbbf24)],
  [3650, new THREE.Color(0xfef3c7)],
];
const XMAS_FLAME_CORE_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0xfbbf24)],
  [2700, new THREE.Color(0xfff1c2)],
  [3650, new THREE.Color(0xffffff)],
];
const XMAS_FLAME_LIGHT_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x7f1d1d)],
  [2700, new THREE.Color(0xef4444)],
  [3650, new THREE.Color(0xfbbf24)],
];

// Deep Space palette (Night/Dark theme): ion-blue plasma combustion
const SPACE_FLAME_OUTER_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x0b2a66)],
  [1800, new THREE.Color(0x1e5bd8)],
  [2700, new THREE.Color(0x38bdf8)], // baseline ion-blue plasma
  [3200, new THREE.Color(0x7dd3fc)],
  [3650, new THREE.Color(0xcffafe)],
];
const SPACE_FLAME_CORE_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x60a5fa)],
  [2700, new THREE.Color(0xe0f7ff)],
  [3650, new THREE.Color(0xffffff)],
];
const SPACE_FLAME_LIGHT_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x1d4ed8)],
  [2700, new THREE.Color(0x38bdf8)],
  [3650, new THREE.Color(0xbae6fd)],
];

// Moss Green palette: vibrant emerald flames with warm golden cores
const MOSS_FLAME_OUTER_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x053b1c)],
  [1800, new THREE.Color(0x15803d)],
  [2700, new THREE.Color(0x4ade80)], // baseline emerald glow
  [3200, new THREE.Color(0xa3e635)],
  [3650, new THREE.Color(0xfde68a)],
];
const MOSS_FLAME_CORE_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x86efac)],
  [2700, new THREE.Color(0xfef3c7)],
  [3650, new THREE.Color(0xfffbeb)],
];
const MOSS_FLAME_LIGHT_STOPS: [number, THREE.Color][] = [
  [1200, new THREE.Color(0x14532d)],
  [2700, new THREE.Color(0x4ade80)],
  [3650, new THREE.Color(0xfbbf24)],
];

function gradientColor(stops: [number, THREE.Color][], tempK: number, out: THREE.Color): THREE.Color {
  if (tempK <= stops[0][0]) return out.copy(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (tempK <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      return out.lerpColors(c0, c1, (tempK - t0) / (t1 - t0));
    }
  }
  return out.copy(stops[stops.length - 1][1]);
}

export class FlowVisualizer {
  public root: THREE.Group;

  private sparkMeshes: THREE.Mesh[] = [];
  private sparkFlash = new SparkFlashTracker();
  private exhaustPuffMeshes: THREE.Mesh[] = [];
  private flameCoreMeshes: THREE.Mesh[] = [];
  private flameOuterMeshes: THREE.Mesh[] = [];
  private chamberLights: THREE.PointLight[] = [];

  private redRoom = false;
  private space = false;
  private moss = false;
  private amber = false;
  private christmas = false;
  private heatInputPct: number = 100;
  private flameBrightness: number = 1;
  private flameWidth: number = 1;
  private readonly tmpColor = new THREE.Color();

  // 1 mm = 0.05 scene units. Reference V8 dimensions (the deck height is fixed by the block).
  private readonly scale: number = 0.05;
  private readonly crankRadius: number = 44.75 * 0.05;
  private readonly conRodLength: number = 151.0 * 0.05;
  private readonly boreRadius: number = 47.0 * 0.05;
  private readonly cylinderSpacingZ: number = 116.0 * 0.05;
  private readonly zStart: number = 1.5 * 116.0 * 0.05;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'FlowVisualizer_Root';
    this.buildEffects();
    this.applyHeatVisuals();
  }

  /** Heat input (% of baseline fuel energy) -> flame colour, brightness and width. Cheap; call every frame. */
  public setHeatInput(heatInputPct: number) {
    if (heatInputPct === this.heatInputPct) return;
    this.heatInputPct = heatInputPct;
    this.applyHeatVisuals();
  }

  /** Red Room theme: ruby / neon-crimson flames, chamber flashes, sparks and exhaust puffs. */
  public setRedRoom(on: boolean) {
    if (on === this.redRoom) return;
    this.redRoom = on;
    this.applyHeatVisuals();
  }

  /** Deep Space (Night/Dark) theme: bright ion-blue plasma flames, chamber flashes and sparks. */
  public setSpace(on: boolean) {
    if (on === this.space) return;
    this.space = on;
    this.applyHeatVisuals();
  }

  /** Moss Green theme: emerald flames with golden cores, emerald-gold sparks and exhaust puffs. */
  public setMoss(on: boolean) {
    if (on === this.moss) return;
    this.moss = on;
    this.applyHeatVisuals();
  }

  /** Ultra caution: warm amber / gold flames, sparks and exhaust puffs. */
  public setAmber(on: boolean) {
    if (on === this.amber) return;
    this.amber = on;
    this.applyHeatVisuals();
  }

  /** Christmas theme: warm golden-red combustion glow. */
  public setChristmas(on: boolean) {
    if (on === this.christmas) return;
    this.christmas = on;
    this.applyHeatVisuals();
  }

  private applyHeatVisuals() {
    const h = this.heatInputPct / 100;
    const peakK = getPeakCombustionTempK(this.heatInputPct);
    this.flameBrightness = Math.min(1.2, Math.max(0.25, 0.35 + 0.65 * h));
    this.flameWidth = 0.8 + 0.2 * h;

    const red = this.redRoom;
    const moss = !red && this.moss;
    const amber = !red && !moss && this.amber;
    const xmas = !red && !moss && !amber && this.christmas;
    const space = !red && !moss && !amber && !xmas && this.space;
    const outerStops = red ? RED_FLAME_OUTER_STOPS : moss ? MOSS_FLAME_OUTER_STOPS : amber ? AMBER_FLAME_OUTER_STOPS : xmas ? XMAS_FLAME_OUTER_STOPS : space ? SPACE_FLAME_OUTER_STOPS : FLAME_OUTER_STOPS;
    const coreStops = red ? RED_FLAME_CORE_STOPS : moss ? MOSS_FLAME_CORE_STOPS : amber ? AMBER_FLAME_CORE_STOPS : xmas ? XMAS_FLAME_CORE_STOPS : space ? SPACE_FLAME_CORE_STOPS : FLAME_CORE_STOPS;
    const lightStops = red ? RED_FLAME_LIGHT_STOPS : moss ? MOSS_FLAME_LIGHT_STOPS : amber ? AMBER_FLAME_LIGHT_STOPS : xmas ? XMAS_FLAME_LIGHT_STOPS : space ? SPACE_FLAME_LIGHT_STOPS : FLAME_LIGHT_STOPS;
    this.flameOuterMeshes.forEach((m) => (m.material as THREE.MeshBasicMaterial).color.copy(gradientColor(outerStops, peakK, this.tmpColor)));
    this.flameCoreMeshes.forEach((m) => (m.material as THREE.MeshBasicMaterial).color.copy(gradientColor(coreStops, peakK, this.tmpColor)));
    this.chamberLights.forEach((l) => l.color.copy(gradientColor(lightStops, peakK, this.tmpColor)));
    this.sparkMeshes.forEach((m) => (m.material as THREE.MeshBasicMaterial).color.setHex(red ? 0xff6b81 : moss ? 0xfde68a : amber ? 0xfcd34d : xmas ? 0xfde68a : space ? 0x9be7ff : 0xa5b4fc));
    this.exhaustPuffMeshes.forEach((m) => (m.material as THREE.MeshBasicMaterial).color.setHex(red ? 0xff1e42 : moss ? 0x34d399 : amber ? 0xf59e0b : xmas ? 0xef4444 : space ? 0x6d8dff : 0xb91c1c));
  }

  /** Position of the cylinder head, spark plug and bank angle for one cylinder. */
  private cylinderFrame(bank: 1 | 2, bankIndex: number, bankTiltDeg: number) {
    const zStagger = bank === 1 ? 0.23 : -0.23;
    const zPos = this.zStart - bankIndex * this.cylinderSpacingZ + zStagger;
    const bankAngleRad = (bankTiltDeg * Math.PI) / 180;
    const pistonCrownTopOffset = this.boreRadius * 1.35 * 0.475;
    const deckHeight = this.conRodLength + this.crankRadius + pistonCrownTopOffset;
    const headDist = deckHeight + 0.95;
    return {
      zPos,
      bankAngleRad,
      deckHeight,
      headX: Math.sin(bankAngleRad) * headDist,
      headY: Math.cos(bankAngleRad) * headDist,
    };
  }

  private buildEffects() {
    CYLINDERS.forEach((cfg) => {
      const f = this.cylinderFrame(cfg.bank, cfg.bankIndex, cfg.bankTiltDeg);

      // 1. Spark at the plug
      const sparkMat = new THREE.MeshBasicMaterial({
        color: 0xa5b4fc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      // A small bright core plus a thin jagged bolt (rotated every frame) reads as a crisp electric spark
      const sparkMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), sparkMat);
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.1, 0.035), sparkMat);
      bolt.name = 'SparkBolt';
      sparkMesh.add(bolt);
      sparkMesh.visible = false;
      sparkMesh.position.set(f.headX, f.headY + 0.3, f.zPos);
      this.root.add(sparkMesh);
      this.sparkMeshes.push(sparkMesh);

      // 2. Combustion flame (core + outer)
      const flameCoreMat = new THREE.MeshBasicMaterial({
        color: 0xfffbeb,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flameCore = new THREE.Mesh(
        new THREE.CylinderGeometry(this.boreRadius * 0.7, this.boreRadius * 0.82, 1.0, 18, 1, false),
        flameCoreMat
      );
      flameCore.rotation.z = -f.bankAngleRad;
      flameCore.visible = false;
      this.root.add(flameCore);
      this.flameCoreMeshes.push(flameCore);

      const flameOuterMat = new THREE.MeshBasicMaterial({
        color: 0xff4500,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flameOuter = new THREE.Mesh(
        new THREE.CylinderGeometry(this.boreRadius * 0.94, this.boreRadius * 0.98, 1.2, 20, 1, false),
        flameOuterMat
      );
      flameOuter.rotation.z = -f.bankAngleRad;
      flameOuter.visible = false;
      this.root.add(flameOuter);
      this.flameOuterMeshes.push(flameOuter);

      // 3. Chamber light flash
      const chamberLight = new THREE.PointLight(0xff6a00, 0, 5.5);
      chamberLight.position.set(f.headX, f.headY, f.zPos);
      this.root.add(chamberLight);
      this.chamberLights.push(chamberLight);

      // 4. Exhaust gas puff
      const exhaustMat = new THREE.MeshBasicMaterial({
        color: 0xb91c1c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const exhaustMesh = new THREE.Mesh(new THREE.SphereGeometry(this.boreRadius * 0.52, 14, 14), exhaustMat);
      const sgn = cfg.bank === 1 ? 1 : -1;
      exhaustMesh.position.set(sgn * 10.4, 6.4, f.zPos);
      this.root.add(exhaustMesh);
      this.exhaustPuffMeshes.push(exhaustMesh);
    });
  }

  public update(telemetryList: CylinderTelemetry[]) {
    CYLINDERS.forEach((cfg, idx) => {
      const telem = telemetryList[idx];
      if (!telem) return;

      const f = this.cylinderFrame(cfg.bank, cfg.bankIndex, cfg.bankTiltDeg);
      // Telemetry displacement already follows the live stroke; 1 mm = this.scale scene units.
      const distFromCrankCenter = f.deckHeight - telem.pistonDisplacementMm * this.scale;
      const pistonX = Math.sin(f.bankAngleRad) * distFromCrankCenter;
      const pistonY = Math.cos(f.bankAngleRad) * distFromCrankCenter;

      // Spark
      const spark = this.sparkMeshes[idx];
      if (spark) {
        // Crisp flash at TDC of the power stroke (held for a few frames so it is visible at any rpm / time scale)
        const flash = this.sparkFlash.update(idx, telem.crankAngle);
        spark.visible = flash > 0;
        (spark.material as THREE.MeshBasicMaterial).opacity = flash;
        if (flash > 0) {
          const sparkScale = (0.7 + 0.9 * flash) * (0.85 + Math.random() * 0.3);
          spark.scale.set(sparkScale, sparkScale, sparkScale);
          const bolt = spark.children[0];
          if (bolt) bolt.rotation.set((Math.random() - 0.5) * 1.4, 0, (Math.random() - 0.5) * 1.4);
        }
      }

      // Flame between the piston crown and the head during the power stroke
      const flameCore = this.flameCoreMeshes[idx];
      const flameOuter = this.flameOuterMeshes[idx];
      const chLight = this.chamberLights[idx];

      if (telem.stroke === 'Power' && telem.flameIntensity > 0.05) {
        const fi = telem.flameIntensity;
        const midX = (f.headX + pistonX) * 0.5;
        const midY = (f.headY + pistonY) * 0.5;
        const flameLength = Math.max(0.6, Math.hypot(f.headX - pistonX, f.headY - pistonY));

        flameCore.visible = true;
        flameCore.position.set(midX, midY, f.zPos);
        flameCore.scale.set(
          (1.0 + Math.random() * 0.1) * this.flameWidth,
          flameLength,
          (1.0 + Math.random() * 0.1) * this.flameWidth
        );
        (flameCore.material as THREE.MeshBasicMaterial).opacity = Math.min(1, fi * 0.92 * this.flameBrightness);

        flameOuter.visible = true;
        flameOuter.position.set(midX, midY, f.zPos);
        flameOuter.scale.set(1.05 * this.flameWidth, flameLength * 1.15, 1.05 * this.flameWidth);
        (flameOuter.material as THREE.MeshBasicMaterial).opacity = Math.min(1, fi * 0.8 * this.flameBrightness);

        chLight.position.set(midX, midY, f.zPos);
        chLight.intensity = fi * 3.5 * Math.pow(this.heatInputPct / 100, 1.5);
      } else {
        flameCore.visible = false;
        (flameCore.material as THREE.MeshBasicMaterial).opacity = 0;
        flameOuter.visible = false;
        (flameOuter.material as THREE.MeshBasicMaterial).opacity = 0;
        chLight.intensity = 0;
      }

      // Exhaust puff while the exhaust valve is open
      const exh = this.exhaustPuffMeshes[idx];
      const mat = exh.material as THREE.MeshBasicMaterial;
      if (telem.stroke === 'Exhaust' && telem.exhaustValveLiftMm > 0.5) {
        exh.visible = true;
        mat.opacity = 0.45 * (telem.exhaustValveLiftMm / 11.5);
        const exhScale = 0.6 + (telem.exhaustValveLiftMm / 11.5) * 0.4;
        exh.scale.set(exhScale, exhScale, exhScale);
      } else {
        exh.visible = false;
        mat.opacity = 0;
      }
    });
  }
}
