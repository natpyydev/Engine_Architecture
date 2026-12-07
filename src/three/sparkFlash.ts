/** Crank angle (of a cylinder's own 720° cycle) of top dead centre at the start of the power stroke. */
const TDC_POWER_DEG = 360;
/** The flash starts this many degrees before / after TDC. */
const HALF_WINDOW_DEG = 7;
/** Real-time fade of the flash, per second (so it stays visible for a few frames at any rpm or time scale). */
const DECAY_PER_S = 13;

/**
 * Turns a cylinder's crank angle into a 0..1 spark flash. The flash jumps to 1 when the piston is
 * within a few degrees of TDC (or steps across it between two frames at high rpm) and then fades quickly.
 */
export class SparkFlashTracker {
  private level: number[] = [];
  private lastAngle: number[] = [];
  private lastTime: number[] = [];

  update(idx: number, crankDeg: number): number {
    const now = performance.now();
    const prevT = this.lastTime[idx];
    const dt = prevT === undefined ? 0 : Math.min(0.1, (now - prevT) / 1000);
    this.lastTime[idx] = now;
    const prev = this.lastAngle[idx];
    this.lastAngle[idx] = crankDeg;

    // Only re-trigger while the crank is actually turning: when paused inside the TDC window the angle is
    // frozen, so the flash must fade out instead of staying lit.
    const moved = prev === undefined || Math.abs(crankDeg - prev) > 1e-6;
    const near = moved && Math.abs(crankDeg - TDC_POWER_DEG) <= HALF_WINDOW_DEG;
    const crossed = prev !== undefined && prev < TDC_POWER_DEG && crankDeg >= TDC_POWER_DEG && crankDeg - prev < 90;
    let v = this.level[idx] ?? 0;
    v = near || crossed ? 1 : v * Math.exp(-dt * DECAY_PER_S);
    if (v < 0.02) v = 0;
    this.level[idx] = v;
    return v;
  }
}
