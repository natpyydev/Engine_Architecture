import { EngineParams, DEFAULT_ENGINE_PARAMS, getDerivedGeometry } from './engineParams';
import { getCylinderMaterial, CYLINDER_MATERIALS } from './cylinderMaterials';
import { calculateCylinderVolume } from './kinematics';

/**
 * Thermodynamics of the simulated four-stroke V8 at full load (wide-open throttle).
 *
 * The three user controls enter like this:
 *   Control 1  heatInputPct  -> fuel energy per cycle Q_in, peak gas temperature and pressure, efficiency
 *   Control 2  boreMm/stroke -> cylinder volumes V_d and V_c, air mass, Q_in, net work, power
 *   Control 3  material      -> wall conductivity k -> wall temperature, heat loss, thermal expansion
 */

export const GAMMA = 1.35; // ratio of specific heats used for compression / expansion

export const COMBUSTION = {
  intakePressureBar: 1.02, // manifold pressure at full load
  intakeTempK: 310, // intake air temperature
  startTempK: 800, // gas temperature at the end of compression (assumed, includes hot residual gas)
  baselinePeakTempK: 2700, // peak gas temperature at 100 % heat input
  gasConstant: 287, // J/(kg*K), air
  afrStoich: 14.7, // stoichiometric air-fuel ratio of gasoline
  fuelLhvJPerKg: 44e6, // lower heating value of gasoline
  combustionEfficiency: 0.95,
  wallTempK: 450, // reference wall temperature of the heat-loss model
  lossFixed: 0.2, // fraction of ideal work lost regardless of heat input
  lossVariable: 0.15, // extra heat-loss fraction at the baseline peak temperature
} as const;

/** Fuel price assumptions used for the peso (PHP) analysis. */
export const FUEL = {
  pricePhpPerLiter: 65.0,
  densityKgPerLiter: 0.74,
} as const;

/**
 * Wall heat transfer, gas -> wall -> coolant (series thermal resistances):
 *   q'' = (T_gas,eff - T_coolant) / (1/h_g + t/k + 1/h_c)        [the t/k term is Q/t = k A dT / d per unit area]
 *   T_wall = T_gas,eff - q'' / h_g
 */
export const WALL_MODEL = {
  gasEffectiveFactor: 0.45, // cycle-averaged gas temperature / peak combustion temperature
  gasSideH: 800, // W/(m^2*K)
  wallThicknessM: 0.008,
  coolantH: 4000, // W/(m^2*K)
  coolantTempK: 363,
  hotMarginK: 30, // within this many K of the service limit -> "near limit"
  ambientRefK: 298, // reference temperature for thermal expansion
} as const;

/** Peak gas temperature (K) for a heat input given in percent of baseline: T = 800 + 1900 h. */
export function getPeakCombustionTempK(heatInputPct: number): number {
  const h = heatInputPct / 100;
  return COMBUSTION.startTempK + (COMBUSTION.baselinePeakTempK - COMBUSTION.startTempK) * h;
}

/** State at the end of compression and at the end of constant-volume heat release. */
export function getCombustionState(params: EngineParams = DEFAULT_ENGINE_PARAMS) {
  const geo = getDerivedGeometry(params);
  const compressionPressureBar = COMBUSTION.intakePressureBar * Math.pow(geo.compressionRatio, GAMMA);
  const peakTempK = getPeakCombustionTempK(params.heatInputPct);
  // Constant volume (ideal gas): P / T stays constant, so P_peak = P_comp x T_peak / T_start
  const peakPressureBar = (compressionPressureBar * peakTempK) / COMBUSTION.startTempK;
  return { compressionPressureBar, startTempK: COMBUSTION.startTempK, peakTempK, peakPressureBar };
}

export type WallThermalStatus = 'ok' | 'hot' | 'overheat';

export interface WallThermalState {
  conductivityWmK: number;
  maxServiceTempK: number;
  gasEffectiveTempK: number;
  heatFluxKWm2: number;
  wallTempK: number;
  /** maxServiceTempK - wallTempK (negative = over the limit) */
  marginK: number;
  status: WallThermalStatus;
  /** Wall-loss multiplier relative to aluminum (series-resistance ratio) */
  lossScale: number;
  /** Growth of the bore diameter, dL = alpha x L0 x dT, from 298 K to the wall temperature, mm */
  boreGrowthMm: number;
}

function wallResistance(conductivityWmK: number): number {
  return 1 / WALL_MODEL.gasSideH + WALL_MODEL.wallThicknessM / conductivityWmK + 1 / WALL_MODEL.coolantH;
}

export function getWallThermalState(params: EngineParams = DEFAULT_ENGINE_PARAMS): WallThermalState {
  const mat = getCylinderMaterial(params.material);
  const gasEff = WALL_MODEL.gasEffectiveFactor * getPeakCombustionTempK(params.heatInputPct);
  const R = wallResistance(mat.conductivityWmK);
  const flux = Math.max(0, (gasEff - WALL_MODEL.coolantTempK) / R); // W/m^2
  const wallTempK = gasEff - flux / WALL_MODEL.gasSideH;
  const marginK = mat.maxServiceTempK - wallTempK;
  const status: WallThermalStatus = marginK < 0 ? 'overheat' : marginK < WALL_MODEL.hotMarginK ? 'hot' : 'ok';
  return {
    conductivityWmK: mat.conductivityWmK,
    maxServiceTempK: mat.maxServiceTempK,
    gasEffectiveTempK: gasEff,
    heatFluxKWm2: flux / 1000,
    wallTempK,
    marginK,
    status,
    lossScale: wallResistance(CYLINDER_MATERIALS.aluminum_alloy.conductivityWmK) / R,
    boreGrowthMm: mat.expansionPerK * params.boreMm * (wallTempK - WALL_MODEL.ambientRefK),
  };
}

export interface CycleSummary {
  airMassKg: number; // per cylinder per cycle
  fuelMassKg: number; // per cylinder per cycle
  qInJ: number; // heat input per cylinder per cycle
  qOutJ: number; // heat rejected per cylinder per cycle (Q_in - W_net)
  compressionPressureBar: number;
  peakPressureBar: number;
  peakTempK: number;
  etaOtto: number; // ideal Otto efficiency 1 - r^(1-gamma)
  lossFraction: number;
  etaIndicated: number; // eta_Otto x (1 - loss)
  netWorkJ: number; // W_net per cylinder per cycle
  indicatedTorqueNm: number; // W_net x cylinders / (4 pi)
  wall: WallThermalState;
}

/** All headline numbers for the current settings (per cylinder, per cycle, full load). */
export function getCycleSummary(params: EngineParams = DEFAULT_ENGINE_PARAMS): CycleSummary {
  const geo = getDerivedGeometry(params);
  const h = params.heatInputPct / 100;

  // Air mass in the full cylinder volume (ideal gas), fuel at stoichiometric air-fuel ratio
  const vMaxM3 = (geo.clearanceVolumeCc + geo.displacementPerCylCc) * 1e-6;
  const airMassKg =
    (COMBUSTION.intakePressureBar * 1e5 * vMaxM3) / (COMBUSTION.gasConstant * COMBUSTION.intakeTempK);
  const baseFuelMassKg = airMassKg / COMBUSTION.afrStoich;
  const fuelMassKg = baseFuelMassKg * h;
  const qInJ = fuelMassKg * COMBUSTION.fuelLhvJPerKg * COMBUSTION.combustionEfficiency;

  const comb = getCombustionState(params);
  const etaOtto = 1 - Math.pow(geo.compressionRatio, 1 - GAMMA);
  const wall = getWallThermalState(params);
  const theta =
    ((comb.peakTempK - COMBUSTION.wallTempK) / (COMBUSTION.baselinePeakTempK - COMBUSTION.wallTempK)) *
    wall.lossScale;
  const lossFraction = Math.min(0.9, Math.max(0, COMBUSTION.lossFixed + COMBUSTION.lossVariable * theta));
  const etaIndicated = etaOtto * (1 - lossFraction);
  const netWorkJ = etaIndicated * qInJ;

  return {
    airMassKg,
    fuelMassKg,
    qInJ,
    qOutJ: qInJ - netWorkJ,
    compressionPressureBar: comb.compressionPressureBar,
    peakPressureBar: comb.peakPressureBar,
    peakTempK: comb.peakTempK,
    etaOtto,
    lossFraction,
    etaIndicated,
    netWorkJ,
    indicatedTorqueNm: (netWorkJ * geo.numCylinders) / (4 * Math.PI),
    wall,
  };
}

export interface OperatingPoint {
  rpm: number;
  indicatedPowerKw: number;
  fuelKgPerHour: number;
  fuelLitersPerHour: number;
  costPhpPerHour: number;
  costPhpPerKwh: number;
}

/** Power and fuel cost at a given engine speed: every cylinder fires once every 2 revolutions. */
export function getOperatingPoint(params: EngineParams, rpm: number): OperatingPoint {
  const geo = getDerivedGeometry(params);
  const s = getCycleSummary(params);
  const cyclesPerSecondPerCylinder = rpm / 120;
  const indicatedPowerKw = (s.netWorkJ * geo.numCylinders * cyclesPerSecondPerCylinder) / 1000;
  const fuelKgPerHour = s.fuelMassKg * geo.numCylinders * cyclesPerSecondPerCylinder * 3600;
  const fuelLitersPerHour = fuelKgPerHour / FUEL.densityKgPerLiter;
  const costPhpPerHour = fuelLitersPerHour * FUEL.pricePhpPerLiter;
  return {
    rpm,
    indicatedPowerKw,
    fuelKgPerHour,
    fuelLitersPerHour,
    costPhpPerHour,
    costPhpPerKwh: indicatedPowerKw > 0 ? costPhpPerHour / indicatedPowerKw : 0,
  };
}

export interface ThermoResult {
  pressureBar: number;
  tempKelvin: number;
}

const EXPANSION_REF_DEG = 375; // end of heat release (crank degrees of the 720-degree cycle)
const expansionExponentCache = new Map<string, number>();

/** Pressure and temperature of one cylinder for a given point of its cycle (shared by the live model and the solver). */
function stageModel(
  normDeg: number,
  volumeCc: number,
  params: EngineParams,
  expansionExponent: number
): ThermoResult {
  const geo = getDerivedGeometry(params);
  const V_c = geo.clearanceVolumeCc;
  const V_max = V_c + geo.displacementPerCylCc;
  const comb = getCombustionState(params);

  let pressure: number;
  let tempK: number;

  if (normDeg < 180) {
    pressure = COMBUSTION.intakePressureBar;
    tempK = COMBUSTION.intakeTempK;
  } else if (normDeg < 360) {
    const volRatio = V_max / Math.max(V_c, volumeCc);
    // Charge temperature chosen so the gas reaches startTempK exactly at TDC
    const chargeTempK = comb.startTempK / Math.pow(geo.compressionRatio, GAMMA - 1);
    pressure = COMBUSTION.intakePressureBar * Math.pow(volRatio, GAMMA);
    tempK = chargeTempK * Math.pow(volRatio, GAMMA - 1);
  } else if (normDeg < 540) {
    if (normDeg <= EXPANSION_REF_DEG) {
      const rise = (normDeg - 360) / (EXPANSION_REF_DEG - 360);
      pressure = comb.compressionPressureBar + (comb.peakPressureBar - comb.compressionPressureBar) * rise;
      tempK = comb.startTempK + (comb.peakTempK - comb.startTempK) * rise;
    } else {
      // Expansion starts from the state at the end of heat release (no jump in P or T)
      const vRef = calculateCylinderVolume((EXPANSION_REF_DEG * Math.PI) / 180, params);
      const ratio = vRef / Math.max(vRef, volumeCc);
      pressure = comb.peakPressureBar * Math.pow(ratio, expansionExponent);
      tempK = comb.peakTempK * Math.pow(ratio, expansionExponent - 1);
    }
  } else {
    const exhProgress = (normDeg - 540) / 180;
    if (exhProgress < 0.2) {
      pressure = 3.5 - 2.2 * (exhProgress / 0.2);
      tempK = 950 - 200 * (exhProgress / 0.2);
    } else {
      pressure = 1.15;
      tempK = 720;
    }
    // Exhaust gas temperature scales with how hot the combustion was
    const exhaustHeatScale = (comb.peakTempK - 300) / (COMBUSTION.baselinePeakTempK - 300);
    tempK = 300 + (tempK - 300) * exhaustHeatScale;
  }

  return { pressureBar: Math.max(0.1, pressure), tempKelvin: Math.max(280, tempK) };
}

/** Everything about the loop that does not depend on the expansion exponent, computed once per setting. */
function buildLoopCache(params: EngineParams) {
  const stepDeg = 0.5;
  const count = Math.round(720 / stepDeg) + 1;
  const volumes: number[] = new Array(count);
  const pressures: number[] = new Array(count);
  const comb = getCombustionState(params);
  const vRef = calculateCylinderVolume((EXPANSION_REF_DEG * Math.PI) / 180, params);
  const expansionFlags: boolean[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const deg = i * stepDeg;
    volumes[i] = calculateCylinderVolume((deg * Math.PI) / 180, params);
    const inExpansion = deg > EXPANSION_REF_DEG && deg < 540;
    expansionFlags[i] = inExpansion;
    pressures[i] = inExpansion ? 0 : stageModel(deg % 720, volumes[i], params, 1).pressureBar;
  }
  return { count, volumes, pressures, expansionFlags, vRef, peakPressureBar: comb.peakPressureBar };
}

/** Area enclosed by the P-V loop in joules (1 bar x 1 cc = 0.1 J) for a given expansion exponent. */
function loopWorkFromCache(cache: ReturnType<typeof buildLoopCache>, expansionExponent: number): number {
  let work = 0;
  let prevV = 0;
  let prevP = 0;
  for (let i = 0; i < cache.count; i++) {
    const v = cache.volumes[i];
    const p = cache.expansionFlags[i]
      ? Math.max(0.1, cache.peakPressureBar * Math.pow(cache.vRef / Math.max(cache.vRef, v), expansionExponent))
      : cache.pressures[i];
    if (i > 0) work += ((p + prevP) / 2) * (v - prevV) * 0.1;
    prevV = v;
    prevP = p;
  }
  return work;
}

/**
 * Expansion exponent n of the plotted cycle. It is solved so that the area enclosed by the P-V loop equals
 * the net work W_net of the energy balance (W_net = eta x Q_in). Heat lost to the cylinder wall during
 * expansion (the f_loss of the efficiency model) makes the pressure fall faster than the adiabatic value,
 * so n comes out slightly above gamma.
 */
export function getExpansionExponent(params: EngineParams = DEFAULT_ENGINE_PARAMS): number {
  const key = `${params.boreMm}|${params.strokeMm}|${params.heatInputPct}|${params.material}`;
  const cached = expansionExponentCache.get(key);
  if (cached !== undefined) return cached;

  const target = getCycleSummary(params).netWorkJ;
  const cache = buildLoopCache(params);
  let lo = 1.05; // flatter expansion = more work
  let hi = 1.9; // steeper expansion = less work
  let n: number;
  if (loopWorkFromCache(cache, hi) >= target) n = hi;
  else if (loopWorkFromCache(cache, lo) <= target) n = lo;
  else {
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (loopWorkFromCache(cache, mid) > target) lo = mid;
      else hi = mid;
    }
    n = (lo + hi) / 2;
  }
  if (expansionExponentCache.size > 400) expansionExponentCache.clear();
  expansionExponentCache.set(key, n);
  return n;
}

/**
 * Gas pressure and temperature of one cylinder at one point of its 720-degree cycle.
 *   Intake      (0-180)   constant pressure
 *   Compression (180-360) polytropic: P = P_int (V_max/V)^gamma
 *   Combustion  (360-375) constant volume heat release: P and T rise together (P/T constant)
 *   Expansion   (375-540) polytropic: P = P_peak (V_ref/V)^n, n solved so the loop area equals W_net
 *   Exhaust     (540-720) blow-down, then constant pressure
 */
export function calculateThermodynamics(
  cylCycleDeg: number,
  volumeCc: number,
  params: EngineParams = DEFAULT_ENGINE_PARAMS
): ThermoResult {
  const normDeg = ((cylCycleDeg % 720) + 720) % 720;
  return stageModel(normDeg, volumeCc, params, getExpansionExponent(params));
}

/** Net indicated work from integrating the plotted P-V loop (should equal W_net). */
export function getLoopAreaJ(params: EngineParams = DEFAULT_ENGINE_PARAMS): number {
  return loopWorkFromCache(buildLoopCache(params), getExpansionExponent(params));
}

export interface CyclePoint {
  crankDeg: number;
  volumeCc: number;
  pressureBar: number;
  tempKelvin: number;
}

/** One full cycle of cylinder 1, used for the P-V diagram. */
export function generateReferenceOttoCycle(
  params: EngineParams = DEFAULT_ENGINE_PARAMS,
  stepDeg: number = 2
): CyclePoint[] {
  const points: CyclePoint[] = [];
  for (let deg = 0; deg <= 720; deg += stepDeg) {
    const volCc = calculateCylinderVolume((deg * Math.PI) / 180, params);
    const thermo = calculateThermodynamics(deg, volCc, params);
    points.push({ crankDeg: deg, volumeCc: volCc, pressureBar: thermo.pressureBar, tempKelvin: thermo.tempKelvin });
  }
  return points;
}
