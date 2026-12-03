import { CylinderMaterialId, EngineParams, DEFAULT_ENGINE_PARAMS, withDisplacement } from './engineParams';
import { CYLINDER_MATERIALS, CYLINDER_MATERIAL_ORDER } from './cylinderMaterials';

/** One-click "Physics Experiment": engine speed + heat input + displacement + cylinder material. */
export interface ExperimentPreset {
  id: string;
  label: string;
  /** One-line physics idea shown as the button tooltip */
  hint: string;
  rpm: number;
  heatInputPct: number;
  displacementL: number;
  material: CylinderMaterialId;
}

/** The material with the highest thermal conductivity k in cylinderMaterials.ts (aluminum alloy today). */
const HIGHEST_K_MATERIAL: CylinderMaterialId = CYLINDER_MATERIAL_ORDER.reduce((best, id) =>
  CYLINDER_MATERIALS[id].conductivityWmK > CYLINDER_MATERIALS[best].conductivityWmK ? id : best
);

/** All values sit inside ENGINE_PARAM_LIMITS (heat 20-150 %, displacement 3.5-6.5 L) and RPM_RANGE (500-7000). */
export const EXPERIMENT_PRESETS: ExperimentPreset[] = [
  {
    id: 'cold-idle',
    label: 'Cold Idle',
    hint: 'Low rpm, 40 % heat input, 3.5 L, heavy cast iron: a cool wall with lots of thermal mass.',
    rpm: 900,
    heatInputPct: 40,
    displacementL: 3.5,
    material: 'cast_iron',
  },
  {
    id: 'peak-efficiency',
    label: 'Peak Efficiency',
    hint: '3500 rpm, 100 % heat input, 5.0 L, aluminum alloy: a balanced, healthy operating point.',
    rpm: 3500,
    heatInputPct: 100,
    displacementL: 5.0,
    material: 'aluminum_alloy',
  },
  {
    id: 'thermal-overheat',
    label: 'Thermal Overheat',
    hint: '6500 rpm, 150 % heat input, 6.5 L, titanium (poor conductor): the wall passes its service limit.',
    rpm: 6500,
    heatInputPct: 150,
    displacementL: 6.5,
    material: 'titanium',
  },
  {
    id: 'high-conduction',
    label: 'High Conduction',
    hint: '2800 rpm, 120 % heat input, 4.97 L, highest-k material: heat flows through the wall fast.',
    rpm: 2800,
    heatInputPct: 120,
    displacementL: 4.97,
    material: HIGHEST_K_MATERIAL,
  },
];

/** Bore / stroke / heat / material for a preset (displacement is reached by scaling the default bore and stroke together). */
export function presetEngineParams(preset: ExperimentPreset): EngineParams {
  const geo = withDisplacement(DEFAULT_ENGINE_PARAMS, preset.displacementL);
  return { ...DEFAULT_ENGINE_PARAMS, ...geo, heatInputPct: preset.heatInputPct, material: preset.material };
}
