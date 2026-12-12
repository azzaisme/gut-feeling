import { describe, expect, it } from 'vitest';
import { Random, hashSeed } from '../sim/Random';

describe('Random (seeded sfc32)', () => {
  it('is deterministic for a seed', () => {
    const a = new Random('gut');
    const b = new Random('gut');
    for (let i = 0; i < 1000; i++) expect(a.nextU32()).toBe(b.nextU32());
  });

  it('different seeds give different streams', () => {
    const a = new Random('gut');
    const b = new Random('feeling');
    const sa = Array.from({ length: 8 }, () => a.nextU32());
    const sb = Array.from({ length: 8 }, () => b.nextU32());
    expect(sa).not.toEqual(sb);
  });

  it('state round-trips exactly (save/restore reproduces outcomes)', () => {
    const a = new Random(42);
    for (let i = 0; i < 37; i++) a.next();
    const saved = JSON.parse(JSON.stringify(a.getState())) as [number, number, number, number];
    const expected = Array.from({ length: 100 }, () => a.next());
    const b = new Random(saved);
    expect(Array.from({ length: 100 }, () => b.next())).toEqual(expected);
  });

  it('next() stays in [0,1) and is roughly uniform', () => {
    const r = new Random('uniform');
    const buckets = new Array<number>(10).fill(0);
    const n = 100_000;
    for (let i = 0; i < n; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      buckets[Math.floor(v * 10)]! += 1;
    }
    for (const b of buckets) expect(Math.abs(b - n / 10)).toBeLessThan(n * 0.01);
  });

  it('int() is inclusive and in range; pick() picks members', () => {
    const r = new Random('ints');
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = r.int(-2, 3);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThanOrEqual(3);
      seen.add(v);
    }
    expect(seen.size).toBe(6);
    expect(['a', 'b', 'c']).toContain(r.pick(['a', 'b', 'c']));
    expect(() => r.int(3, 1)).toThrow(RangeError);
    expect(() => r.pick([])).toThrow(RangeError);
  });

  it('rejects invalid state', () => {
    const r = new Random(1);
    expect(() => r.setState([1, 2, 3] as unknown as [number, number, number, number])).toThrow(RangeError);
    expect(() => r.setState([1, 2, 3, -1])).toThrow(RangeError);
  });

  it('clone() forks an independent copy at the same position', () => {
    const a = new Random('fork');
    a.next();
    const b = a.clone();
    expect(b.next()).toBe(a.next());
  });

  it('hashSeed returns four uint32 values', () => {
    const s = hashSeed('x');
    expect(s).toHaveLength(4);
    for (const v of s) expect(v >>> 0).toBe(v);
  });
});
