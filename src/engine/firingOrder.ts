import { StrokeStage, CylinderTelemetry } from './types';
import {
  calculatePistonDisplacement,
  calculateCylinderVolume,
  calculateIntakeValveLift,
  calculateExhaustValveLift,
} from './kinematics';
import { calculateThermodynamics } from './thermodynamics';
import { EngineParams, DEFAULT_ENGINE_PARAMS } from './engineParams';

export interface CylinderConfig {
  id: number;
  bank: 1 | 2; // 1: left bank (+45 deg), 2: right bank (-45 deg)
  bankName: string;
  bankIndex: number; // 0 (front) to 3 (rear) along the bank
  crankpinIndex: number;
  crankpinAngleDeg: number;
  bankTiltDeg: number;
  /** Offset of this cylinder's cycle from the master 720-degree cycle (sets the firing order) */
  firingCycleDeg: number;
}

/** 90-degree crossplane V8, firing order 1-5-6-3-4-2-7-8. */
export const CYLINDERS: CylinderConfig[] = [
  { id: 1, bank: 1, bankName: 'Bank 1 (Left)', bankIndex: 0, crankpinIndex: 0, crankpinAngleDeg: 0, bankTiltDeg: 45, firingCycleDeg: 45 },
  { id: 3, bank: 1, bankName: 'Bank 1 (Left)', bankIndex: 1, crankpinIndex: 1, crankpinAngleDeg: 90, bankTiltDeg: 45, firingCycleDeg: 315 },
  { id: 5, bank: 1, bankName: 'Bank 1 (Left)', bankIndex: 2, crankpinIndex: 2, crankpinAngleDeg: 270, bankTiltDeg: 45, firingCycleDeg: 135 },
  { id: 7, bank: 1, bankName: 'Bank 1 (Left)', bankIndex: 3, crankpinIndex: 3, crankpinAngleDeg: 180, bankTiltDeg: 45, firingCycleDeg: 585 },
  { id: 2, bank: 2, bankName: 'Bank 2 (Right)', bankIndex: 0, crankpinIndex: 0, crankpinAngleDeg: 0, bankTiltDeg: -45, firingCycleDeg: 495 },
  { id: 4, bank: 2, bankName: 'Bank 2 (Right)', bankIndex: 1, crankpinIndex: 1, crankpinAngleDeg: 90, bankTiltDeg: -45, firingCycleDeg: 405 },
  { id: 6, bank: 2, bankName: 'Bank 2 (Right)', bankIndex: 2, crankpinIndex: 2, crankpinAngleDeg: 270, bankTiltDeg: -45, firingCycleDeg: 225 },
  { id: 8, bank: 2, bankName: 'Bank 2 (Right)', bankIndex: 3, crankpinIndex: 3, crankpinAngleDeg: 180, bankTiltDeg: -45, firingCycleDeg: 675 },
];

export function getStrokeStage(cycleDeg: number): StrokeStage {
  const norm = ((cycleDeg % 720) + 720) % 720;
  if (norm < 180) return 'Intake';
  if (norm < 360) return 'Compression';
  if (norm < 540) return 'Power';
  return 'Exhaust';
}

/** State of all 8 cylinders for a master crank angle (0 to 720 degrees = one full four-stroke cycle). */
export function computeAllCylindersTelemetry(
  masterCrankAngleDeg: number,
  params: EngineParams = DEFAULT_ENGINE_PARAMS
): CylinderTelemetry[] {
  const normMaster = ((masterCrankAngleDeg % 720) + 720) % 720;

  return CYLINDERS.map((cfg) => {
    const cylCycleDeg = (((normMaster - cfg.firingCycleDeg + 360) % 720) + 720) % 720;
    const stroke = getStrokeStage(cylCycleDeg);

    const phiRad = (cylCycleDeg * Math.PI) / 180;
    const dispMm = calculatePistonDisplacement(phiRad, params);
    const volumeCc = calculateCylinderVolume(phiRad, params);
    const thermo = calculateThermodynamics(cylCycleDeg, volumeCc, params);

    // Spark fires just before TDC of the compression stroke; the flame is a visual effect only.
    const isSparking = cylCycleDeg >= 345 && cylCycleDeg <= 365;
    let flameIntensity = 0;
    if (stroke === 'Power') {
      const powerProgress = (cylCycleDeg - 360) / 180;
      flameIntensity =
        powerProgress < 0.3
          ? Math.sin((powerProgress / 0.3) * (Math.PI / 2))
          : Math.max(0, 1 - (powerProgress - 0.3) / 0.7);
    }

    return {
      id: cfg.id,
      bank: cfg.bank,
      bankName: cfg.bankName,
      bankPos: cfg.bankIndex,
      crankAngle: cylCycleDeg,
      stroke,
      pistonDisplacementMm: dispMm,
      normalizedPistonPos: Math.min(1, Math.max(0, dispMm / params.strokeMm)),
      cylinderVolumeCc: volumeCc,
      pressureBar: thermo.pressureBar,
      tempKelvin: thermo.tempKelvin,
      intakeValveLiftMm: calculateIntakeValveLift(cylCycleDeg) * 11.5,
      exhaustValveLiftMm: calculateExhaustValveLift(cylCycleDeg) * 11.5,
      isSparking,
      flameIntensity,
    };
  });
}
