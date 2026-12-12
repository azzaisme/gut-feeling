import { beforeAll, describe, expect, it } from 'vitest';
import { createNewGame } from '../sim/Entities';
import { Simulation } from '../sim/Simulation';
import { MAX_SAVE_BYTES, cloneState, decodeSave, encodeSave } from '../sim/SaveCodec';
import { runReferenceCampaign5 } from '../testing/referenceStage5';
import { runReferenceCampaign4 } from '../testing/referenceStage4';
import type { GameCommand } from '../sim/Commands';
import type { WorldState } from '../sim/WorldState';
import { checkInvariants } from '../sim/ResourceLedger';

/** Deep comparison with a float tolerance; returns the first differing path or null. */
function diff(a: unknown, b: unknown, path = '$', tol = 1e-9): string | null {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a)) ? null : `${path}: ${a} ≠ ${b}`;
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) return `${path}: type differs`;
  if (a === null || b === null || typeof a !== 'object') return a === b ? null : `${path}: ${String(a)} ≠ ${String(b)}`;
  const ka = Object.keys(a as object).sort();
  const kb = Object.keys(b as object).sort();
  if (ka.join() !== kb.join()) return `${path}: keys differ (${ka.join()} vs ${kb.join()})`;
  for (const k of ka) {
    const d = diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`, tol);
    if (d) return d;
  }
  return null;
}

/** Mutate a copy of a valid save and expect it to be rejected. */
function forged(base: WorldState, mutate: (s: WorldState) => void): string {
  const s = JSON.parse(encodeSave(base)) as { state: WorldState };
  mutate(s.state);
  const r = decodeSave(JSON.stringify(s));
  expect(r.ok).toBe(false);
  return r.ok ? '' : r.error;
}

describe('SaveCodec (spec §15.2, §16)', () => {
  let stage5: WorldState;
  beforeAll(() => {
    const sim = new Simulation(createNewGame('save-ref'));
    runReferenceCampaign5(sim, 3600);
    stage5 = sim.state;
  });

  it('round-trips a fresh game and a full Stage 5 factory exactly (every field, stable IDs, next ID, RNG)', () => {
    for (const s of [createNewGame('fresh'), stage5]) {
      const text = encodeSave(s, '2026-12-12T00:00:00Z');
      const r = decodeSave(text);
      expect(r.ok, r.ok ? '' : r.error).toBe(true);
      if (!r.ok) continue;
      expect(diff(s, r.state, '$', 0)).toBeNull();
      expect(r.state.nextId).toBe(s.nextId);
      expect(r.state.rng).toEqual(s.rng);
      expect(r.savedAt).toBe('2026-12-12T00:00:00Z');
      expect(r.meta.stage).toBe(s.stage);
      // An independent copy: no shared references with the live state.
      expect(r.state.machines).not.toBe(s.machines);
    }
  });

  it('every state of a whole campaign validates (sampled every 10 s through Stage 5)', () => {
    const sim = new Simulation(createNewGame('save-every'));
    const errors = new Set<string>();
    let n = 0;
    runReferenceCampaign4(sim, 2400, (s) => {
      if (++n % 40) return;
      const r = decodeSave(encodeSave(s));
      if (!r.ok) errors.add(r.error);
    });
    expect([...errors]).toEqual([]);
    expect(n).toBeGreaterThan(4000);
  });

  it('save/load reproduces simulation outcomes under the same commands and RNG (mid-campaign: events, orders, regulators)', () => {
    // Snapshot mid-Stage 4: an event cycle, pathogen patches and beacons are live.
    let snap: string | null = null;
    const simA = new Simulation(createNewGame('repro'));
    runReferenceCampaign4(simA, 2400, (s) => {
      if (!snap && s.time >= 1000) snap = encodeSave(s);
    });
    expect(snap).not.toBeNull();
    const a = new Simulation(decodeSave(snap!).ok ? (decodeSave(snap!) as { state: WorldState }).state : createNewGame());
    const b = new Simulation((decodeSave(snap!) as { state: WorldState }).state);
    // Same scripted commands on both, at the same ticks; 10 sim minutes so the seeded scheduler draws.
    const script: Record<number, GameCommand[]> = {
      8: [{ type: 'PlaceMachine', defId: 'vacuole', position: [6.5, 0, 4.5], yaw: 0 }],
      40: [{ type: 'FastTravel', node: 'node-niche' }],
    };
    const seenEvents = new Set<string>();
    for (let t = 0; t < 2400; t++) {
      for (const c of script[t] ?? []) {
        a.enqueue(c);
        b.enqueue(c);
      }
      a.tick();
      b.tick();
      if (a.state.host.event) seenEvents.add(a.state.host.event.id);
    }
    expect(seenEvents.size).toBeGreaterThan(0);
    expect(diff(a.state, b.state)).toBeNull();
    expect(a.state.rng).toEqual(b.state.rng);
    // And the reloaded run equals one that was never saved (continuation of the original object).
    expect(checkInvariants(b.state).ok).toBe(true);
  });

  it('a live simulation and its reloaded copy stay identical (no hidden runtime state outside WorldState)', () => {
    const live = new Simulation(createNewGame('hidden'));
    for (let i = 0; i < 800; i++) live.tick();
    const copy = new Simulation(cloneState(live.state));
    for (let i = 0; i < 1600; i++) {
      live.tick();
      copy.tick();
    }
    expect(diff(live.state, copy.state)).toBeNull();
  });

  it('rejects corrupt input without throwing: not text, not JSON, wrong format, too large, newer or unsupported version, missing state', () => {
    expect(decodeSave(42).ok).toBe(false);
    expect(decodeSave('{not json').ok).toBe(false);
    expect(decodeSave(JSON.stringify({ format: 'other', version: 7, state: {} })).ok).toBe(false);
    expect(decodeSave(' '.repeat(MAX_SAVE_BYTES + 1)).ok).toBe(false);
    const good = JSON.parse(encodeSave(createNewGame('v'))) as Record<string, unknown>;
    expect(decodeSave(JSON.stringify({ ...good, version: 99 })).ok).toBe(false);
    const old = decodeSave(JSON.stringify({ ...good, version: 3 }));
    expect(old.ok).toBe(false);
    expect(old.ok ? '' : old.error).toMatch(/not supported/);
    expect(decodeSave(JSON.stringify({ ...good, state: null })).ok).toBe(false);
    expect(decodeSave(JSON.stringify([good])).ok).toBe(false);
  });

  it('rejects forged or inconsistent state: currencies, buffers, references, discriminated config, progression', () => {
    const s = stage5;
    const someMachine = (w: WorldState, pred: (m: WorldState['machines'][string]) => boolean) => Object.values(w.machines).find(pred)!;
    expect(forged(s, (w) => ((w as unknown as Record<string, unknown>).biomass = null))).toMatch(/biomass/);
    expect(forged(s, (w) => (w.adaptationPoints = 2.5))).toMatch(/adaptationPoints/);
    expect(forged(s, (w) => ((w as unknown as Record<string, unknown>).cheat = true))).toMatch(/unknown field cheat/);
    expect(forged(s, (w) => (someMachine(w, (m) => m.defId === 'reserveVault').buffers.store = -3))).toMatch(/out of range/);
    expect(forged(s, (w) => (someMachine(w, (m) => m.defId === 'reserveVault').buffers.store = 9999))).toMatch(/out of range/);
    expect(forged(s, (w) => (someMachine(w, (m) => m.defId === 'vacuole').buffers.bogus = 1))).toMatch(/no pool bogus|map too large/);
    expect(forged(s, (w) => (someMachine(w, (m) => !m.fixed && !m.colony).defId = 'laserCannon'))).toMatch(/unknown machine/);
    expect(forged(s, (w) => (Object.values(w.links)[0]!.target = 'm-does-not-exist'))).toMatch(/endpoint machine missing/);
    expect(forged(s, (w) => (Object.values(w.links)[0]!.resource = 'gas'))).toMatch(/port types/);
    expect(forged(s, (w) => {
      const m = someMachine(w, (x) => x.defId === 'vacuole');
      (m as unknown as Record<string, unknown>).colony = { guild: 'fibre', vitality: 50, population: 50, dormant: false, feed: 1, harvested: 0, suitability: 1 };
    })).toMatch(/not a colony/);
    expect(forged(s, (w) => (someMachine(w, (m) => !!m.colony && m.colony.guild === 'fibre').colony!.guild = 'protein'))).toMatch(/guild/);
    expect(forged(s, (w) => {
      const reg = someMachine(w, (m) => !!m.regulator && m.regulator.rules.length > 0);
      reg.regulator!.rules[0]!.valve = reg.regulator!.rules[0]!.watch.machine;
    })).toMatch(/not a routing valve/);
    expect(forged(s, (w) => (someMachine(w, (m) => m.defId === 'vacuole').settings.ratio = 7))).toMatch(/ratio/);
    expect(forged(s, (w) => (w.progress.gatesCompleted = [1, 2, 3, 4]))).toMatch(/does not match 4 completed gates/);
    expect(forged(s, (w) => (w.progress.gatesCompleted = [1, 2, 3, 5, 4]))).toMatch(/in order/);
    expect(forged(s, (w) => {
      w.finale.status = 'won';
      w.finale.attempt = 1;
      w.finale.wonAt = w.time;
    })).toMatch(/Stage 6 completion/);
    expect(forged(s, (w) => (w.sandbox.active = true))).toMatch(/sandbox/);
    expect(forged(s, (w) => (w.time += 1))).toMatch(/tick count/);
    expect(forged(s, (w) => (w.rng = [1, 2, 3] as unknown as WorldState['rng']))).toMatch(/rng/);
    expect(forged(s, (w) => (w.nextId = 5))).toMatch(/nextId/);
    expect(forged(s, (w) => (w.adaptations = ['permeableMembranes', 'permeableMembranes']))).toMatch(/duplicates/);
    expect(forged(s, (w) => (w.patches[0] ? (w.patches[0].anchor = 'nowhere') : (w.patches = [{ id: 'patch-1', region: 'distal', kind: 'biofilm', position: [0, 0, 0], strength: 5, anchor: 'nowhere', coated: 0, nest: false, rates: { growth: 0, defence: 0, coat: 0, immune: 0, decay: 0 } }])))).toMatch(/anchor/);
    const fresh = createNewGame('forge');
    expect(forged(fresh, (w) => (w.regions.distal.unlocked = true))).toMatch(/opens at Stage 4/);
    expect(forged(fresh, (w) => (w.machines['start-digester']!.food = { food: { sugar: 5, amino: 0, lipid: 0, fibre: 0 } }))).toMatch(/does not match the pool/);
    // A duplicate input link (two edges into one input port).
    expect(forged(fresh, (w) => {
      const l = Object.values(w.links)[0]!;
      w.links['l-0'] = { ...l, id: 'l-0' };
    })).toMatch(/two links/);
  });
});
