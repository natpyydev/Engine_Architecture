export type StrokeStage = 'Intake' | 'Compression' | 'Power' | 'Exhaust';

/** State of one cylinder at one instant (used by the 3D scene and the P-V diagram). */
export interface CylinderTelemetry {
  id: number; // 1 to 8
  bank: 1 | 2; // 1 = left bank, 2 = right bank
  bankName: string;
  bankPos: number; // 0..3 along the bank
  crankAngle: number; // 0 to 720 degrees of this cylinder's own cycle
  stroke: StrokeStage;
  pistonDisplacementMm: number; // 0 at TDC, stroke length at BDC
  normalizedPistonPos: number; // 0 at TDC, 1 at BDC
  cylinderVolumeCc: number;
  pressureBar: number;
  tempKelvin: number;
  intakeValveLiftMm: number;
  exhaustValveLiftMm: number;
  isSparking: boolean;
  flameIntensity: number; // 0 to 1 (visual only)
}

/** Text shown when hovering a part of the 3D engine. */
export interface ComponentInspectionData {
  id: string;
  name: string;
  category: 'Reciprocating' | 'Rotating' | 'Valvetrain' | 'Structural' | 'Induction & Exhaust';
  material: string;
  massGrams: number;
  criticalTolerance: string;
  kinematicRole: string;
  thermodynamicFunction: string;
  keySpecs: { label: string; value: string }[];
}

export type ViewMode = 'normal' | 'cutaway' | 'exploded';

export type SeeThroughMode = 'solid' | 'translucent' | 'ghost';
