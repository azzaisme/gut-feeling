import { describe, expect, it } from 'vitest';
import { AdaptiveResolution } from '../render/AdaptiveResolution';
import { QUALITY_PRESETS, effectivePixelRatio } from '../render/QualityPresets';
import { RollingSamples } from '../app/PerfStats';

const feed = (a: AdaptiveResolution, frameMs: number, seconds: number, cpuMs = 2) => {
  const changes = [];
  const n = Math.round((seconds * 1000) / frameMs);
  for (let i = 0; i < n; i++) {
    const c = a.push({ frameMs, cpuMs });
    if (c) changes.push(c);
  }
  return changes;
};

describe('Quality presets', () => {
  it('caps devicePixelRatio at 1.0 / 1.25 / 2 (M13: High native up to 2×)', () => {
    expect(QUALITY_PRESETS.low.dprCap).toBe(1);
    expect(QUALITY_PRESETS.medium.dprCap).toBe(1.25);
    expect(QUALITY_PRESETS.high.dprCap).toBe(2);
    expect(effectivePixelRatio(QUALITY_PRESETS.low, 2, 1280, 720)).toBe(1);
    expect(effectivePixelRatio(QUALITY_PRESETS.medium, 2, 1280, 720)).toBe(1.25);
    expect(effectivePixelRatio(QUALITY_PRESETS.high, 3, 1280, 720)).toBe(2);
    expect(effectivePixelRatio(QUALITY_PRESETS.high, 1, 1280, 720)).toBe(1);
  });

  it('applies a device-pixel budget on large displays', () => {
    // 4K CSS viewport on High: the budget (3840×2160 device px) forces ratio 1.
    expect(effectivePixelRatio(QUALITY_PRESETS.high, 2, 3840, 2160)).toBe(1);
    const r = effectivePixelRatio(QUALITY_PRESETS.low, 2, 2560, 1440);
    expect(2560 * 1440 * r * r).toBeLessThanOrEqual(1920 * 1080 + 1e3);
  });

  it('multiplies adaptive and user scale and never goes below 0.25', () => {
    expect(effectivePixelRatio(QUALITY_PRESETS.low, 1, 1280, 720, 0.5, 0.5)).toBe(0.25);
    expect(effectivePixelRatio(QUALITY_PRESETS.medium, 1, 1280, 720, 0.8)).toBe(0.8);
  });
});

describe('AdaptiveResolution', () => {
  it('holds scale when frames are at the floor target or better', () => {
    const a = new AdaptiveResolution();
    expect(feed(a, 16.7, 30)).toEqual([]);
    expect(a.scale).toBe(1);
  });

  it('steps down after several agreeing slow windows when GPU-bound', () => {
    const a = new AdaptiveResolution();
    const changes = feed(a, 45, 4);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ previous: 1, scale: 0.9, reason: 'slow-frames' });
  });

  it('does not trade pixels when the CPU is the bottleneck', () => {
    const a = new AdaptiveResolution();
    expect(feed(a, 45, 10, 40)).toEqual([]);
    expect(a.scale).toBe(1);
  });

  it('respects the floor and cooldown, then climbs back slowly without oscillating', () => {
    const a = new AdaptiveResolution({ minScale: 0.5 });
    feed(a, 60, 60);
    expect(a.scale).toBe(0.5);
    // Fast frames: climb only after the dwell, by half steps.
    const up = feed(a, 10, 40);
    expect(up.length).toBeGreaterThan(0);
    for (const c of up) expect(c.scale - c.previous).toBeCloseTo(0.05, 6);
    expect(a.scale).toBeLessThanOrEqual(1);
  });

  it('ignores stalls longer than 250 ms (tab switches, loading)', () => {
    const a = new AdaptiveResolution();
    for (let i = 0; i < 50; i++) expect(a.push({ frameMs: 2000, cpuMs: 1 })).toBeNull();
    expect(a.scale).toBe(1);
  });

  it('does nothing when disabled', () => {
    const a = new AdaptiveResolution();
    a.enabled = false;
    expect(feed(a, 80, 10)).toEqual([]);
  });
});

describe('RollingSamples', () => {
  it('computes nearest-rank percentiles over a ring buffer', () => {
    const s = new RollingSamples(100);
    for (let i = 1; i <= 100; i++) s.push(i);
    expect(s.percentile(50)).toBe(50);
    expect(s.percentile(95)).toBe(95);
    expect(s.percentile(100)).toBe(100);
    for (let i = 0; i < 100; i++) s.push(1000); // overwrite everything
    expect(s.percentile(50)).toBe(1000);
    expect(s.size).toBe(100);
    s.clear();
    expect(s.percentile(95)).toBe(0);
  });
});
