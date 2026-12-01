import { EngineParams, DEFAULT_ENGINE_PARAMS, getDerivedGeometry } from './engineParams';

/**
 * Slider-crank kinematics (piston, connecting rod, crankshaft).
 * r = crank radius = stroke / 2, l = connecting-rod length, lambda = r / l.
 */

/**
 * Piston displacement from TDC in millimetres.
 *   s = r (1 - cos(phi)) + l (1 - sqrt(1 - lambda^2 sin^2(phi)))
 * @param phiRad crank angle measured from this cylinder's TDC, radians
 */
export function calculatePistonDisplacement(phiRad: number, params: EngineParams = DEFAULT_ENGINE_PARAMS): number {
  const { crankRadiusMm: r, conRodLengthMm: l } = getDerivedGeometry(params);
  const lambda = r / l;
  const sinPhi = Math.sin(phiRad);
  const underRadical = Math.max(0, 1 - lambda * lambda * sinPhi * sinPhi);
  return r * (1 - Math.cos(phiRad)) + l * (1 - Math.sqrt(underRadical));
}

/** Connecting-rod tilt angle beta = asin(lambda sin(phi)), radians. */
export function calculateConRodAngle(phiRad: number, params: EngineParams = DEFAULT_ENGINE_PARAMS): number {
  const lambda = getDerivedGeometry(params).rodToCrankRatio;
  return Math.asin(lambda * Math.sin(phiRad));
}

/** Instantaneous cylinder volume in cc: V = V_clearance + (piston area) x (displacement from TDC). */
export function calculateCylinderVolume(phiRad: number, params: EngineParams = DEFAULT_ENGINE_PARAMS): number {
  const geo = getDerivedGeometry(params);
  const dispMm = calculatePistonDisplacement(phiRad, params);
  return geo.clearanceVolumeCc + (dispMm / 10) * geo.pistonAreaCm2;
}

/** Normalised valve lift (0..1) from a sinusoidal cam profile over a 250-degree opening window. */
function sinusoidalLift(windowDeg: number): number {
  if (windowDeg < 0 || windowDeg > 250) return 0;
  return Math.min(1, Math.max(0, Math.sin((windowDeg / 250) * Math.PI)));
}

/** Intake valve: opens 15 deg before TDC (705 deg), closes 55 deg after BDC (235 deg). */
export function calculateIntakeValveLift(cycleDeg: number): number {
  const deg = ((cycleDeg % 720) + 720) % 720;
  if (deg >= 705) return sinusoidalLift(deg - 705);
  if (deg <= 235) return sinusoidalLift(deg + 15);
  return 0;
}

/** Exhaust valve: opens 55 deg before BDC (485 deg), closes 15 deg after TDC (15 deg). */
export function calculateExhaustValveLift(cycleDeg: number): number {
  const deg = ((cycleDeg % 720) + 720) % 720;
  if (deg >= 485) return sinusoidalLift(deg - 485);
  if (deg <= 15) return sinusoidalLift(deg + (720 - 485));
  return 0;
}
