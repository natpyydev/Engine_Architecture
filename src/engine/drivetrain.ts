/**
 * Simple 6-speed drivetrain that couples vehicle (wheel) speed to engine RPM.
 *
 *   engine rpm = wheel rev/s x 60 x gear ratio x final drive      (clutch closed, in gear)
 *
 * The existing "Engine speed" slider keeps its meaning as the driver's rev DEMAND (like a throttle
 * that asks for a certain rpm). In neutral the engine simply revs to the demand. In gear the engine is
 * locked to the wheels: the car accelerates towards the road speed that matches the demand, and an
 * up-shift drops the rpm into the next gear ratio (then it climbs back towards the demand), while a
 * down-shift raises it. Pure functions, no React / DOM, so it is cheap to call every animation frame.
 */

export type Gear = 'N' | 1 | 2 | 3 | 4 | 5 | 6;
export const GEAR_ORDER: Gear[] = ['N', 1, 2, 3, 4, 5, 6];

export const GEAR_RATIOS: Record<Exclude<Gear, 'N'>, number> = { 1: 3.59, 2: 2.19, 3: 1.54, 4: 1.19, 5: 0.97, 6: 0.8 };
export const FINAL_DRIVE = 4.1;

export const TIRE_RADIUS_M = 0.34;
export const TIRE_CIRCUMFERENCE_M = 2 * Math.PI * TIRE_RADIUS_M;
export const VEHICLE_MASS_KG = 1750;
export const IDLE_RPM = 800;
/** Upper rpm limit (same as the top of the Engine speed slider). Shifts that would exceed it are refused. */
export const REDLINE_RPM = 7000;
/** Clutch-open time of a shift, seconds. */
export const SHIFT_TIME_S = 0.3;

const AIR_DENSITY = 1.225;
const CD_A = 0.3 * 2.2; // drag coefficient x frontal area, m^2
const ROLLING_RESISTANCE = 0.015;
const G = 9.81;
const TRACTION_LIMIT = 8.5; // m/s^2, tyre grip cap
const DRIVELINE_EFFICIENCY = 0.9;
const ENGINE_BRAKING_MAX = 4.0; // m/s^2

export interface DrivetrainState {
  /** Vehicle speed, m/s (never negative) */
  speedMps: number;
  /** Actual engine speed, rpm */
  rpm: number;
  /** Seconds of clutch-open time left after a shift */
  shiftT: number;
  /** 0..1 how hard the engine is working (1 = accelerating, low = coasting / engine braking) */
  load: number;
}

export const INITIAL_DRIVETRAIN: DrivetrainState = { speedMps: 0, rpm: 3000, shiftT: 0, load: 0.6 };

export const gearRatio = (gear: Gear): number => (gear === 'N' ? 0 : GEAR_RATIOS[gear]);
export const totalRatio = (gear: Gear): number => gearRatio(gear) * FINAL_DRIVE;
export const kmh = (mps: number): number => mps * 3.6;

/** Engine rpm the wheels would force in `gear` at `speedMps` (clutch closed). */
export function lockedRpm(speedMps: number, gear: Gear): number {
  if (gear === 'N') return 0;
  return (speedMps / TIRE_CIRCUMFERENCE_M) * 60 * totalRatio(gear);
}

/** A shift is refused when the engine would be forced above the rpm limit (over-rev protection). */
export function canShiftTo(speedMps: number, gear: Gear): boolean {
  return gear === 'N' || lockedRpm(speedMps, gear) <= REDLINE_RPM;
}

const dragDecel = (v: number): number => (0.5 * AIR_DENSITY * CD_A * v * v) / VEHICLE_MASS_KG + ROLLING_RESISTANCE * G;

/** Rough engine torque (N·m): scales with displacement and heat input, like the rest of the lab. */
export function estimateTorqueNm(displacementL: number, heatInputPct: number): number {
  return 100 * displacementL * (heatInputPct / 100);
}

/** Advances the drivetrain by dt seconds (mutates and returns `s`). */
export function stepDrivetrain(s: DrivetrainState, dt: number, gear: Gear, demandRpm: number, torqueNm: number): DrivetrainState {
  const demand = Math.min(REDLINE_RPM, Math.max(IDLE_RPM, demandRpm));
  const drag = dragDecel(s.speedMps);

  if (gear === 'N') {
    // Engine decoupled: free-revs to the demand with flywheel inertia; the car coasts down
    const k = demand > s.rpm ? 6 : 3.5;
    s.rpm += (demand - s.rpm) * (1 - Math.exp(-k * dt));
    s.speedMps = Math.max(0, s.speedMps - drag * dt);
    s.shiftT = Math.max(0, s.shiftT - dt);
    s.load = 0.3 + 0.7 * Math.min(1, Math.max(0, (s.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));
    return s;
  }

  const total = totalRatio(gear);

  if (s.shiftT > 0) {
    // Clutch open during a shift: the engine glides to the rpm of the new gear, the car coasts
    s.shiftT = Math.max(0, s.shiftT - dt);
    const target = Math.max(IDLE_RPM, lockedRpm(s.speedMps, gear));
    s.rpm += (target - s.rpm) * (1 - Math.exp(-14 * dt));
    s.speedMps = Math.max(0, s.speedMps - drag * dt);
    s.load = 0.4;
    return s;
  }

  // Clutch closed: engine rpm follows the wheels (at idle the clutch slips)
  const raw = lockedRpm(s.speedMps, gear);
  s.rpm = Math.min(REDLINE_RPM, Math.max(IDLE_RPM, raw));

  const targetSpeed = ((demand / 60) * TIRE_CIRCUMFERENCE_M) / total; // road speed that matches the demanded rpm
  const err = targetSpeed - s.speedMps;
  let accel: number;
  if (err > 0) {
    const lug = 0.45 + 0.55 * Math.min(1, Math.max(0, (s.rpm - IDLE_RPM) / (2500 - IDLE_RPM)));
    const driveAccel = Math.min(TRACTION_LIMIT, (torqueNm * total * DRIVELINE_EFFICIENCY) / (TIRE_RADIUS_M * VEHICLE_MASS_KG)) * lug;
    accel = Math.min(Math.max(0, driveAccel - drag), err * 1.5);
    s.load = Math.min(1, 0.55 + accel / 3);
  } else {
    // Demand below the current rpm: throttle lifted, engine braking pulls the car down
    accel = -Math.min(ENGINE_BRAKING_MAX, -err * 1.2) - drag;
    s.load = 0.12;
  }
  s.speedMps = Math.max(0, s.speedMps + accel * dt);
  return s;
}
