import { EngineParams, getDerivedGeometry } from './engineParams';
import { getCylinderMaterial } from './cylinderMaterials';
import { getWallThermalState, WALL_MODEL } from './thermodynamics';

/** Short "what does this part do in the four-stroke cycle" text for the click-to-inspect card. */
export const PART_ROLES: Record<string, string> = {
  piston: 'Moving wall of the combustion chamber: draws the charge in (intake), squeezes it (compression), takes the combustion push (power), then sweeps out the exhaust.',
  connecting_rod: 'Links piston to crank on all four strokes, turning the up-down piston motion into rotation.',
  crankshaft: 'Turns piston force into torque. One cycle = 720° (2 turns), with a power stroke every 90° across the 8 cylinders.',
  spark_plug: 'Fires at the end of compression and ignites the charge, starting the power stroke.',
  valves: 'Intake valve opens during intake; exhaust valve opens during exhaust. Both stay closed for compression and power.',
  engine_block: 'Cylinder block and walls: hold the gas pressure and conduct combustion heat to the coolant, q = k ΔT / d.',
  exhaust_headers: 'Collect the hot burnt gas pushed out during the exhaust stroke.',
  camshaft: 'Opens and closes the valves at the right crank angle for intake and exhaust.',
  flywheel: 'Stores rotational energy to carry the crank through the three non-power strokes.',
  intake_manifold: 'Feeds air to the cylinders for the intake stroke.',
};

/** Which temperature a solid part follows, and its reference length L₀ for ΔL = α L₀ ΔT. */
type TempBasis = 'wall' | 'coolant';
const PART_THERMAL: Record<string, { basis: TempBasis; l0: (p: EngineParams) => number; l0Label: string }> = {
  piston: { basis: 'wall', l0: (p) => p.boreMm, l0Label: 'bore diameter' },
  engine_block: { basis: 'wall', l0: (p) => p.boreMm, l0Label: 'bore diameter' },
  valves: { basis: 'wall', l0: () => 100, l0Label: 'valve stem (assumed 100 mm)' },
  spark_plug: { basis: 'wall', l0: () => 60, l0Label: 'plug body (assumed 60 mm)' },
  exhaust_headers: { basis: 'wall', l0: () => 600, l0Label: 'header tube (assumed 600 mm)' },
  connecting_rod: { basis: 'coolant', l0: (p) => getDerivedGeometry(p).conRodLengthMm, l0Label: 'rod length' },
  crankshaft: { basis: 'coolant', l0: () => 464, l0Label: 'crank length (4 × 116 mm)' },
  camshaft: { basis: 'coolant', l0: () => 464, l0Label: 'cam length (4 × 116 mm)' },
  flywheel: { basis: 'coolant', l0: () => 300, l0Label: 'flywheel diameter (assumed 300 mm)' },
  intake_manifold: { basis: 'coolant', l0: () => 400, l0Label: 'manifold length (assumed 400 mm)' },
};

export interface PartThermalReadout {
  /** Temperature the solid part follows, K */
  tempK: number;
  tempBasisLabel: string;
  alphaPerK: number;
  l0Mm: number;
  l0Label: string;
  dTK: number;
  /** Linear thermal expansion ΔL = α L₀ ΔT, in micrometres */
  dLum: number;
  materialLabel: string;
}

/** Wall (or coolant-side) temperature and thermal expansion of a part, with the active cylinder material's α. */
export function getPartThermal(componentId: string, params: EngineParams): PartThermalReadout {
  const cfg = PART_THERMAL[componentId] ?? PART_THERMAL.engine_block;
  const mat = getCylinderMaterial(params.material);
  const wall = getWallThermalState(params);
  const tempK = cfg.basis === 'wall' ? wall.wallTempK : WALL_MODEL.coolantTempK;
  const l0Mm = cfg.l0(params);
  const dTK = tempK - WALL_MODEL.ambientRefK;
  return {
    tempK,
    tempBasisLabel: cfg.basis === 'wall' ? 'wall temperature (model)' : 'oil / coolant-side temperature',
    alphaPerK: mat.expansionPerK,
    l0Mm,
    l0Label: cfg.l0Label,
    dTK,
    dLum: mat.expansionPerK * l0Mm * dTK * 1000,
    materialLabel: mat.label,
  };
}
