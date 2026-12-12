import { describe, expect, it } from 'vitest';
import { FixedClock } from '../sim/FixedClock';

describe('FixedClock (4 Hz, ≤8 ticks/frame)', () => {
  it('uses dt = 0.25 s and 8 ticks per frame by default', () => {
    const c = new FixedClock();
    expect(c.stepSeconds).toBe(0.25);
    expect(c.maxTicksPerFrame).toBe(8);
  });

  it('accumulates sub-step frames and emits exactly one tick per 0.25 s', () => {
    const c = new FixedClock();
    let ticks = 0;
    for (let i = 0; i < 60; i++) ticks += c.advance(1 / 60); // one second at 60 fps
    expect(ticks).toBe(4);
    for (let i = 0; i < 600; i++) ticks += c.advance(1 / 60); // ten more seconds
    expect(ticks).toBe(44);
  });

  it('is frame-rate independent across 30/60/144 fps', () => {
    for (const fps of [30, 60, 144]) {
      const c = new FixedClock();
      let ticks = 0;
      for (let i = 0; i < fps * 20; i++) ticks += c.advance(1 / fps);
      expect(ticks).toBe(80);
    }
  });

  it('never runs more than 8 ticks in a frame and slows (drops time) instead of queueing a backlog', () => {
    const c = new FixedClock();
    const n = c.advance(5); // a 5 s stall
    expect(n).toBe(8);
    expect(c.droppedSeconds).toBeCloseTo(3, 6);
    expect(c.pendingSeconds).toBeLessThan(0.25);
    // The next normal frame does not try to catch up.
    expect(c.advance(1 / 60)).toBe(0);
  });

  it('never fast-forwards a long background interval', () => {
    const c = new FixedClock();
    expect(c.advance(3600)).toBe(8);
    expect(c.advance(0.25)).toBe(1);
  });

  it('reset() clears the accumulator to avoid a catch-up spike on resume', () => {
    const c = new FixedClock();
    c.advance(0.24);
    expect(c.pendingSeconds).toBeCloseTo(0.24, 9);
    c.reset();
    expect(c.pendingSeconds).toBe(0);
    expect(c.advance(0.01)).toBe(0);
  });

  it('ignores invalid deltas and exposes an interpolation alpha in [0, 1)', () => {
    const c = new FixedClock();
    expect(c.advance(Number.NaN)).toBe(0);
    expect(c.advance(-1)).toBe(0);
    expect(c.advance(Number.POSITIVE_INFINITY)).toBe(0);
    c.advance(0.125);
    expect(c.alpha).toBeCloseTo(0.5, 9);
  });
});
