/**
 * Drives the shared world-pulse ring (Materials.WORLD_PULSE): the opening's "living pulse travels
 * across the tissue" behind the main menu, a celebratory pulse from the player at every stage gate,
 * and the Stage 5 payoff — a whole-world neural pulse that sweeps through all four regions from the
 * healing arch three times, after which the recovered network keeps a slow heartbeat of pulses.
 * One ring at a time (queued); uniforms only, no geometry, no new programs. Reduced motion: off
 * (no travelling flashes, spec §12.3).
 */
import { WORLD_PULSE } from './Materials';

export interface PulseSpec {
  x: number;
  y: number;
  z: number;
  /** Final radius (m) and ring speed (m/s). */
  maxR: number;
  speed: number;
  strength: number;
  color: string;
}

export class WorldPulseDriver {
  private queue: PulseSpec[] = [];
  private current: (PulseSpec & { r: number }) | null = null;
  private idle = 0;
  /** Pulses started since boot (evidence for tests). */
  started = 0;

  trigger(p: PulseSpec, front = false): void {
    if (front) this.queue.unshift(p);
    else this.queue.push(p);
    if (this.queue.length > 4) this.queue.length = 4;
  }

  /** Repeating background pulse (menu, recovered world): started when nothing else is running. */
  ambient(dt: number, every: number, spec: PulseSpec | null): void {
    if (!spec) {
      this.idle = 0;
      return;
    }
    if (this.current || this.queue.length) return;
    this.idle += dt;
    if (this.idle >= every) {
      this.idle = 0;
      this.trigger(spec);
    }
  }

  clear(): void {
    this.queue.length = 0;
    this.current = null;
    WORLD_PULSE.strength.value = 0;
  }

  get active(): boolean {
    return this.current !== null;
  }

  /** The running ring (tests / screenshots), or null. */
  get ring(): { x: number; z: number; r: number; maxR: number } | null {
    const c = this.current;
    return c ? { x: c.x, z: c.z, r: c.r, maxR: c.maxR } : null;
  }

  update(dt: number, reducedMotion: boolean): void {
    if (reducedMotion) {
      if (this.current || this.queue.length) this.clear();
      return;
    }
    if (!this.current) {
      const next = this.queue.shift();
      if (!next) {
        if (WORLD_PULSE.strength.value !== 0) WORLD_PULSE.strength.value = 0;
        return;
      }
      this.current = { ...next, r: 0 };
      WORLD_PULSE.color.value.set(next.color);
      this.started++;
    }
    const c = this.current;
    c.r += c.speed * Math.min(dt, 0.1);
    const k = c.r / c.maxR;
    if (k >= 1) {
      this.current = null;
      WORLD_PULSE.strength.value = 0;
      return;
    }
    WORLD_PULSE.origin.value.set(c.x, c.y, c.z, c.r);
    // Fade in over the first metres, fade out towards the end of its travel.
    WORLD_PULSE.strength.value = c.strength * Math.min(1, c.r / 2) * (1 - k) ** 1.2;
  }
}
