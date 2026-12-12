/**
 * Fixed-step accumulator for the authoritative simulation (spec §7.1).
 * - dt = 0.25 s (4 Hz).
 * - At most `maxTicksPerFrame` ticks per render frame. Excess accumulated time is
 *   discarded (simulation slows down) rather than silently skipping economy ticks.
 * - Long frames are clamped so a background interval is never fast-forwarded.
 * - `reset()` clears the accumulator on resume to avoid a catch-up spike.
 */
export interface FixedClockOptions {
  stepSeconds?: number;
  maxTicksPerFrame?: number;
  /** Largest real frame delta accepted, in seconds. */
  maxFrameSeconds?: number;
}

export class FixedClock {
  readonly stepSeconds: number;
  readonly maxTicksPerFrame: number;
  readonly maxFrameSeconds: number;
  private accumulator = 0;
  /** Total real time thrown away because of clamping or the tick cap (diagnostics). */
  droppedSeconds = 0;
  /** Total ticks granted since construction. */
  totalTicks = 0;

  constructor(opts: FixedClockOptions = {}) {
    this.stepSeconds = opts.stepSeconds ?? 0.25;
    this.maxTicksPerFrame = opts.maxTicksPerFrame ?? 8;
    this.maxFrameSeconds = opts.maxFrameSeconds ?? this.stepSeconds * this.maxTicksPerFrame;
    if (!(this.stepSeconds > 0) || !(this.maxTicksPerFrame >= 1)) {
      throw new RangeError('FixedClock: invalid options');
    }
  }

  /** Feed a real frame delta; returns how many fixed ticks to run this frame. */
  advance(frameSeconds: number): number {
    let dt = Number.isFinite(frameSeconds) && frameSeconds > 0 ? frameSeconds : 0;
    if (dt > this.maxFrameSeconds) {
      this.droppedSeconds += dt - this.maxFrameSeconds;
      dt = this.maxFrameSeconds;
    }
    this.accumulator += dt;
    let ticks = Math.floor(this.accumulator / this.stepSeconds + 1e-9);
    if (ticks > this.maxTicksPerFrame) {
      this.droppedSeconds += (ticks - this.maxTicksPerFrame) * this.stepSeconds;
      ticks = this.maxTicksPerFrame;
      // Keep only the fractional remainder: slow the simulation, never queue a backlog.
      this.accumulator = this.accumulator % this.stepSeconds;
    } else {
      this.accumulator -= ticks * this.stepSeconds;
    }
    if (this.accumulator < 0) this.accumulator = 0;
    this.totalTicks += ticks;
    return ticks;
  }

  /** Interpolation factor in [0, 1) between the previous and current tick. */
  get alpha(): number {
    return Math.min(1, Math.max(0, this.accumulator / this.stepSeconds));
  }

  get pendingSeconds(): number {
    return this.accumulator;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
