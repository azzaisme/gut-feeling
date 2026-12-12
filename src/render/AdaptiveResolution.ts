/**
 * Adaptive render-scale controller that steps resolution down to hold the 30 fps floor
 * (docs/DECISIONS.md) and climbs back slowly without oscillating (opengame-performance:
 * "quality steps down the world first", "every number names the quality").
 *
 * Pure logic. Feed it every presented frame; it returns a new scale when it decides to change.
 */
export interface AdaptiveResolutionOptions {
  /** Frame-time floor target in ms (30 fps = 33.3 ms). */
  floorFrameMs?: number;
  /** Window length in ms over which a vote is taken. */
  windowMs?: number;
  /** Consecutive slow windows needed to drop a step. */
  dropVotes?: number;
  /** Consecutive fast windows needed to raise a step. */
  raiseVotes?: number;
  /** Minimum time after any change before another change. */
  cooldownMs?: number;
  /** Minimum time after a drop before raising again. */
  raiseDwellMs?: number;
  step?: number;
  minScale?: number;
  maxScale?: number;
}

export interface FrameSample {
  /** Wall time between presented frames, ms. */
  frameMs: number;
  /** Main-thread time our frame function spent, ms (update + render submission). */
  cpuMs: number;
}

export type ScaleChangeReason = 'slow-frames' | 'headroom';

export interface ScaleChange {
  scale: number;
  previous: number;
  reason: ScaleChangeReason;
  windowMedianMs: number;
}

export class AdaptiveResolution {
  private readonly o: Required<AdaptiveResolutionOptions>;
  private scaleValue: number;
  private windowFrames: number[] = [];
  private windowCpu: number[] = [];
  private windowElapsed = 0;
  private slowVotes = 0;
  private fastVotes = 0;
  private sinceChangeMs = Number.POSITIVE_INFINITY;
  private sinceDropMs = Number.POSITIVE_INFINITY;
  enabled = true;

  constructor(opts: AdaptiveResolutionOptions = {}) {
    this.o = {
      floorFrameMs: opts.floorFrameMs ?? 1000 / 30,
      windowMs: opts.windowMs ?? 1000,
      dropVotes: opts.dropVotes ?? 3,
      raiseVotes: opts.raiseVotes ?? 8,
      cooldownMs: opts.cooldownMs ?? 3000,
      raiseDwellMs: opts.raiseDwellMs ?? 15000,
      step: opts.step ?? 0.1,
      minScale: opts.minScale ?? 0.5,
      maxScale: opts.maxScale ?? 1,
    };
    this.scaleValue = this.o.maxScale;
  }

  get scale(): number {
    return this.scaleValue;
  }

  /** Clear the current window (call after loading, resume, resize or a stall the player caused). */
  resetWindow(): void {
    this.windowFrames.length = 0;
    this.windowCpu.length = 0;
    this.windowElapsed = 0;
    this.slowVotes = 0;
    this.fastVotes = 0;
  }

  setScale(scale: number): void {
    this.scaleValue = Math.min(this.o.maxScale, Math.max(this.o.minScale, scale));
    this.resetWindow();
  }

  /** Returns a change when the scale moves, otherwise null. */
  push(sample: FrameSample): ScaleChange | null {
    if (!this.enabled) return null;
    // Ignore stalls (tab switch, GC pause, debugger): they are not a steady-state signal.
    if (!(sample.frameMs > 0) || sample.frameMs > 250) return null;
    this.windowFrames.push(sample.frameMs);
    this.windowCpu.push(sample.cpuMs);
    this.windowElapsed += sample.frameMs;
    this.sinceChangeMs += sample.frameMs;
    this.sinceDropMs += sample.frameMs;
    if (this.windowElapsed < this.o.windowMs) return null;

    const median = medianOf(this.windowFrames);
    const p90 = percentileOf(this.windowFrames, 90);
    const cpuMedian = medianOf(this.windowCpu);
    this.windowFrames.length = 0;
    this.windowCpu.length = 0;
    this.windowElapsed = 0;

    const slow = median > this.o.floorFrameMs * 0.92;
    // Lowering pixels cannot fix a CPU-bound frame: only vote to drop when the CPU is not the limit.
    const cpuBound = cpuMedian > this.o.floorFrameMs * 0.75;
    const fast = p90 < this.o.floorFrameMs * 0.6;

    if (slow && !cpuBound) {
      this.slowVotes++;
      this.fastVotes = 0;
    } else if (fast) {
      this.fastVotes++;
      this.slowVotes = 0;
    } else {
      this.slowVotes = 0;
      this.fastVotes = 0;
    }

    if (this.sinceChangeMs < this.o.cooldownMs) return null;

    if (this.slowVotes >= this.o.dropVotes && this.scaleValue > this.o.minScale + 1e-9) {
      return this.change(Math.max(this.o.minScale, this.scaleValue - this.o.step), 'slow-frames', median, true);
    }
    if (
      this.fastVotes >= this.o.raiseVotes &&
      this.sinceDropMs >= this.o.raiseDwellMs &&
      this.scaleValue < this.o.maxScale - 1e-9
    ) {
      return this.change(Math.min(this.o.maxScale, this.scaleValue + this.o.step / 2), 'headroom', median, false);
    }
    return null;
  }

  private change(next: number, reason: ScaleChangeReason, median: number, isDrop: boolean): ScaleChange {
    const previous = this.scaleValue;
    this.scaleValue = Math.round(next * 1000) / 1000;
    this.slowVotes = 0;
    this.fastVotes = 0;
    this.sinceChangeMs = 0;
    if (isDrop) this.sinceDropMs = 0;
    return { scale: this.scaleValue, previous, reason, windowMedianMs: median };
  }
}

function medianOf(values: number[]): number {
  return percentileOf(values, 50);
}

function percentileOf(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const rank = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[rank] ?? 0;
}
