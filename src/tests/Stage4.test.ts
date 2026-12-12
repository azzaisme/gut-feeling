import { describe, expect, it } from 'vitest';
import { IMMUNITY, INTEGRITY, PATHOGENS, SIM } from '../data/balance';
import { DISTAL, OUTLET_SOCKETS } from '../data/distal';
import { EVENTS } from '../data/events';
import { MACHINES } from '../data/machines';
import { STAGE_GATES } from '../data/objectives';
import { REGIONS } from '../data/regions';
import { ACID_ZONES, ALL_PADS, REGION_PREBUILT, STAGE_SOCKETS, TRAVEL_NODES, regionAtPoint } from '../data/world';
import { createNewGame, makeLink, makeMachine, makePatch, unlockRegion } from '../sim/Entities';
import { activeModifiers } from '../sim/EventModifiers';
import { scheduleEvent } from '../sim/HostDirector';
import { etaFor, immunePath, previewOrder } from '../sim/Immunity';
import { regionalP, seedPatch } from '../sim/Pathogens';
import { padAt, validatePlacement } from '../sim/Placement';
import { put } from '../sim/Pools';
import { operationalMultiplier } from '../sim/Recipes';
import { checkInvariants, recordSource } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import type { MachineState, PathogenPatch, RegionId, ResourceId, Vec3 } from '../sim/types';
import { createWorldState, type WorldState } from '../sim/WorldState';
import { diagnoseRegion } from '../sim/Diagnostics';

/** A bare Stage 4 world: all four regions open, fixed sockets created, no patches, no host supply. */
function bare(opts: { distal?: boolean } = {}): WorldState {
  const s = createWorldState('m4-unit');
  s.biomass = 1000;
  s.ledger.biomassStart = 1000;
  s.stage = 4;
  unlockRegion(s, 'villus');
  unlockRegion(s, 'basin');
  if (opts.distal !== false) unlockRegion(s, 'distal');
  // No opening and no scheduler: events only when a test starts one.
  s.opening = { arrived: true, dropletDone: true, guidedSugarDone: true, mealScheduled: true };
  return s;
}

function add(s: WorldState, id: string, defId: string, pos: Vec3, region: RegionId = 'distal', resource: ResourceId | null = null): MachineState {
  const m = makeMachine(id, defId, region, pos, 0, { paidCost: 0, gifted: true, fixed: MACHINES[defId]!.placement === 'fixed', mature: true, resource });
  m.awake = true;
  s.machines[id] = m;
  return m;
}

function gift(s: WorldState, m: MachineState, pool: string, r: ResourceId, q: number): void {
  put(m, pool, q, null);
  recordSource(s, 'gift', r, q, null);
}

function patch(s: WorldState, id: string, region: RegionId, pos: Vec3, strength: number, anchor = id): PathogenPatch {
  const p = makePatch(id, region, anchor, 'opportunist', pos, strength);
  s.patches.push(p);
  return p;
}

function run(sim: Simulation, seconds: number, each?: (s: WorldState) => void): void {
  for (let i = 0; i < Math.round(seconds / SIM.dt); i++) {
    sim.tick();
    each?.(sim.state);
  }
}

/** A fed defensive colony (refilled every tick so it never starves). */
function defensive(s: WorldState, id: string, pos: Vec3, region: RegionId = 'distal'): MachineState {
  const m = add(s, id, 'defensiveColony', pos, region);
  m.colony!.vitality = 80;
  m.colony!.population = 60;
  return m;
}

function feedDefensive(s: WorldState, m: MachineState): void {
  for (const [pool, r] of [['sugar', 'sugar'], ['mucus', 'mucus'], ['water', 'water']] as const) {
    const need = 6 - (m.buffers[pool] ?? 0);
    if (need > 0) gift(s, m, pool, r, need);
  }
}

describe('Stage 4 data and the distal colon layout (spec §4, §6.2, §7.3, §12.1)', () => {
  it('ships the Stage 4 machines with explicit ports and the spec recipes', () => {
    const g = MACHINES.mucusGland!;
    expect([g.stage, g.cost]).toEqual([4, 14]);
    const gr = g.recipes[0]!;
    expect(gr.kind === 'convert' && [gr.inputs.map((i) => i.rate), gr.outputs.map((o) => o.rate)]).toEqual([[0.2, 0.2, 0.15], [0.4, 0.15]]);
    const d = MACHINES.defensiveColony!;
    expect([d.stage, d.cost, d.colony?.guild]).toEqual([4, 16, 'defensive']);
    const dr = d.recipes[0]!;
    expect(dr.kind === 'colony' && [dr.inputs.map((i) => i.rate), dr.biomass]).toEqual([[0.2, 0.1, 0.1], 0]);
    const b = MACHINES.immuneBeacon!;
    expect([b.stage, b.cost, b.beacon]).toEqual([4, 10, true]);
    const br = b.recipes[0]!;
    expect(br.kind === 'charge' && [br.inputs.map((i) => i.rate), br.chargeRate, br.maxCharge]).toEqual([[0.12, 0.15], 5, 100]);
    const r = MACHINES.reliefOutlet!;
    expect([r.stage, r.cost, r.placement]).toEqual([4, 8, 'outlet']);
    const rr = r.recipes[0]!;
    expect(rr.kind === 'sink' && rr.rates).toEqual({ waste: 1.5, residualWaste: 1.5 });
    expect(MACHINES.mucusSocket!.placement).toBe('fixed');
  });

  it('lays out the distal colon: pads inside the hall, its own collector site, sockets, landmarks and a mucus repair socket in every region', () => {
    const [cx, , cz] = DISTAL.center;
    for (const p of DISTAL.pads) {
      for (const [x, z] of [[p.minX, p.minZ], [p.maxX, p.minZ], [p.minX, p.maxZ], [p.maxX, p.maxZ]] as const) expect(Math.hypot(x - cx, z - cz), p.id).toBeLessThan(DISTAL.radius);
      expect(p.maxX - p.minX).toBeGreaterThanOrEqual(8);
      expect(p.maxZ - p.minZ).toBeGreaterThanOrEqual(8);
    }
    expect(DISTAL.pads.filter((p) => p.y > 0).length).toBe(2); // two build shelves
    expect(regionAtPoint(125, 66)).toBe('distal');
    expect(regionAtPoint(125, 103)).toBe('distal'); // the Waste Outlet service area
    expect(regionAtPoint(125, 20)).toBe('basin');
    const s = bare();
    for (const sock of DISTAL.sockets) expect(s.machines[sock.id]?.region).toBe('distal');
    for (const sock of STAGE_SOCKETS[4]!) expect(s.machines[sock.id]?.defId).toBe('mucusSocket');
    expect(['niche', 'villus', 'basin', 'distal'].every((r) => Object.values(s.machines).some((m) => m.region === r && m.defId === 'mucusSocket'))).toBe(true);
    // Sockets never sit on top of each other or on a pad edge.
    const fixed = Object.values(s.machines).filter((m) => m.fixed);
    for (const a of fixed) for (const b of fixed) if (a !== b) expect(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]), `${a.id}/${b.id}`).toBeGreaterThan(2);
    // Approved outlet channels are off the build pads.
    for (const o of OUTLET_SOCKETS) expect(padAt(o.position[0], o.position[2], 0), o.id).toBeNull();
  });

  it('initial distal patches reproduce the table P (48) and every patch can be reached by a defensive colony on a legal pad within 10 m', () => {
    const s = createNewGame('m4-layout');
    expect(regionalP(s, 'distal')).toBeCloseTo(48, 9);
    expect(regionalP(s, 'basin')).toBeCloseTo(30, 9);
    for (const r of ['basin', 'distal'] as const) {
      for (const p of REGIONS[r].patches) {
        // Some grid point on a pad of the same region, with a defensive colony's footprint inside the pad.
        const ok = ALL_PADS.filter((pad) => pad.region === r).some((pad) => {
          for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5; x += 0.5) for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5; z += 0.5) if (Math.hypot(x - p.position[0], z - p.position[2]) <= PATHOGENS.defenceRadius) return true;
          return false;
        });
        expect(ok, p.id).toBe(true);
      }
      expect(REGIONS[r].anchors.length).toBeLessThanOrEqual(PATHOGENS.maxPerRegion + 2);
    }
  });
});

describe('pathogen patches (spec §9.1)', () => {
  it('grows by 0.12·(1−B/110)·(1−s/110) per second and decays at 0.06/s once B > 65', () => {
    const s = bare();
    const p = patch(s, 'p', 'distal', [102, 0, 68], 40, 'distal-p1');
    s.regions.distal.barrier = 30;
    const sim = new Simulation(s);
    sim.tick();
    const g = 0.12 * (1 - 30 / 110) * (1 - 40 / 110);
    expect(p.strength).toBeCloseTo(40 + g * SIM.dt, 9);
    expect(p.rates.growth).toBeCloseTo(g, 9);
    s.regions.distal.barrier = 80;
    const before = p.strength;
    sim.tick();
    const g2 = 0.12 * (1 - s.regions.distal.barrier / 110) * (1 - before / 110);
    expect(p.strength).toBeLessThan(before);
    expect(p.rates.decay).toBeCloseTo(0.06, 9);
    expect(p.strength).toBeGreaterThan(before - 0.06 * SIM.dt - 1e-9 + 0);
    void g2;
  });

  it('grows +0.04/s faster beside a waste buffer over 90 % full', () => {
    const s = bare();
    const p = patch(s, 'p', 'distal', [102, 0, 68], 30, 'distal-p1');
    s.regions.distal.barrier = 40;
    const gl = add(s, 'gl', 'mucusGland', [108, 0, 61]);
    gift(s, gl, 'waste', 'waste', 11.5); // 95 %
    new Simulation(s).tick();
    expect(p.rates.growth).toBeCloseTo(0.12 * (1 - 40 / 110) * (1 - 30 / 110) + 0.04, 9);
  });

  it('caps strength at 100 and regional P at 100; a region holds at most 8 patches', () => {
    const s = bare();
    const anchors = REGIONS.distal.anchors;
    for (const a of anchors) seedPatch(s, a.id, 100);
    expect(s.patches.filter((p) => p.region === 'distal').length).toBe(PATHOGENS.maxPerRegion);
    expect(regionalP(s, 'distal')).toBe(100);
    s.regions.distal.barrier = 0;
    const sim = new Simulation(s);
    run(sim, 5);
    for (const p of s.patches) expect(p.strength).toBeLessThanOrEqual(100);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('a fed defensive colony within 10 m suppresses 0.28/s; several are capped at 0.56/s; out of reach or unfed does nothing', () => {
    const s = bare();
    const p = patch(s, 'p', 'distal', [102, 0, 68], 50, 'distal-p1');
    s.regions.distal.barrier = 65; // no growth term worth noting, no passive decay (needs > 65)
    const c1 = defensive(s, 'c1', [106, 0, 61]); // 8.06 m
    const sim = new Simulation(s);
    feedDefensive(s, c1);
    sim.tick();
    expect(p.rates.defence).toBeCloseTo(0.28, 9);
    const c2 = defensive(s, 'c2', [109, 0, 63]); // 8.6 m
    const c3 = defensive(s, 'c3', [110, 0, 62]); // 10.0 m
    for (let i = 0; i < 3; i++) {
      for (const c of [c1, c2, c3]) feedDefensive(s, c);
      sim.tick();
    }
    expect(p.rates.defence).toBeCloseTo(PATHOGENS.defenceCap, 9);
    // Out of reach (10.6 m) and unfed colonies do nothing.
    const s2 = bare();
    const q = patch(s2, 'q', 'distal', [102, 0, 68], 50, 'distal-p1');
    defensive(s2, 'far', [111, 0, 62.5]);
    const unfed = defensive(s2, 'unfed', [106, 0, 61]);
    unfed.colony!.feed = 0;
    new Simulation(s2).tick();
    expect(q.rates.defence).toBe(0);
  });

  it('mucus at the repair socket coats a patch for 30 s (−0.12/s); the coat lapses afterwards', () => {
    const s = bare();
    const p = patch(s, 'p', 'distal', [102, 0, 68], 40, 'distal-p1');
    s.regions.distal.barrier = 65;
    const sock = s.machines['d-sock-mucus']!;
    gift(s, sock, 'in', 'mucus', 2.4);
    const sim = new Simulation(s);
    let coatedAt: number | null = null;
    run(sim, 12, (w) => {
      if (coatedAt === null && w.patches[0]!.coated > 0) coatedAt = w.time;
    });
    expect(coatedAt).not.toBeNull();
    expect(p.rates.coat).toBeCloseTo(0.12, 9);
    expect(s.regions.distal.derived.m).toBeGreaterThan(0);
    run(sim, 30);
    expect(p.coated).toBe(0);
    expect(p.rates.coat).toBe(0);
    expect(s.ledger.sinks['uptake:mucus']).toBeCloseTo(2.4, 6);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('spreads after P > 50 for 30 s: a patch of 8 at the nearest free anchor, 8 taken from the source, 60 s cooldown per region', () => {
    const s = bare();
    s.regions.distal.barrier = 60;
    const a = patch(s, 'a', 'distal', REGIONS.distal.anchors[0]!.position as Vec3, 100, REGIONS.distal.anchors[0]!.id);
    patch(s, 'b', 'distal', REGIONS.distal.anchors[1]!.position as Vec3, 30, REGIONS.distal.anchors[1]!.id);
    s.regions.distal.pathogen = regionalP(s, 'distal');
    const sim = new Simulation(s);
    const spreads: number[] = [];
    let n = 0;
    run(sim, 200, (w) => {
      if (w.pathogen.spreads.length > n) {
        n = w.pathogen.spreads.length;
        spreads.push(w.pathogen.spreads[n - 1]!.time);
      }
    });
    expect(spreads.length).toBeGreaterThanOrEqual(2);
    expect(spreads[0]!).toBeGreaterThanOrEqual(30 - SIM.dt - 1e-9);
    for (let i = 1; i < spreads.length; i++) expect(spreads[i]! - spreads[i - 1]!).toBeGreaterThanOrEqual(PATHOGENS.spreadCooldown - 1e-9);
    const seeded = s.patches.filter((p) => !['a', 'b'].includes(p.id));
    expect(seeded.length).toBe(spreads.length);
    expect(a.strength).toBeLessThan(100);
    expect(s.patches.filter((p) => p.region === 'distal').length).toBeLessThanOrEqual(8);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('never spreads into a locked region, and across a shared gate only while both barriers are below 50', () => {
    // Basin overwhelmed next to the sealed distal gate: the distal colon is locked.
    const s = bare({ distal: false });
    s.regions.basin.barrier = 20;
    const gateAnchor = REGIONS.basin.anchors.find((a) => a.gate === 'bd')!;
    patch(s, 'g', 'basin', gateAnchor.position as Vec3, 100, gateAnchor.id);
    // Fill every other basin anchor so only cross-gate spread could happen.
    for (const an of REGIONS.basin.anchors) if (an.id !== gateAnchor.id) patch(s, `f-${an.id}`, 'basin', an.position as Vec3, 60, an.id);
    s.regions.basin.pathogen = regionalP(s, 'basin');
    // Keep the villus (other shared gate) healthy so only the basin ↔ distal gate is in play.
    const sim = new Simulation(s);
    run(sim, 120, (w) => (w.regions.villus.barrier = 60));
    expect(s.patches.some((p) => p.region === 'distal')).toBe(false);
    // Unlocked distal with a healthy barrier (≥ 50): still no spread across the gate.
    unlockRegion(s, 'distal');
    s.regions.distal.barrier = 60;
    run(sim, 100, (w) => {
      w.regions.distal.barrier = 60;
      w.regions.villus.barrier = 60;
    });
    expect(s.patches.some((p) => p.region === 'distal')).toBe(false);
    // Both weak: the distal gate anchor is seeded from the basin.
    run(sim, 100, (w) => {
      w.regions.distal.barrier = 30;
      w.regions.villus.barrier = 60;
    });
    const crossed = s.patches.filter((p) => p.region === 'distal');
    expect(crossed.length).toBe(1);
    expect(crossed[0]!.anchor).toBe('distal-gate-n');
    expect(crossed[0]!.strength).toBeGreaterThan(0);
  });
});

describe('immune beacons and orders (spec §9.2)', () => {
  function charged(s: WorldState, id = 'beacon', pos: Vec3 = [110, 0, 58]): MachineState {
    const b = add(s, id, 'immuneBeacon', pos);
    b.beacon!.charge = 100;
    return b;
  }

  it('charges from real enzyme and sugar (+5/s), stops eating when full, and conserves every unit', () => {
    const s = bare();
    const b = add(s, 'b', 'immuneBeacon', [110, 0, 58]);
    gift(s, b, 'enzyme', 'enzyme', 12);
    gift(s, b, 'sugar', 'sugar', 12);
    const sim = new Simulation(s);
    run(sim, 10);
    expect(b.beacon!.charge).toBeCloseTo(50, 6);
    expect(s.ledger.consumed.enzyme).toBeCloseTo(1.2, 6);
    expect(s.ledger.consumed.sugar).toBeCloseTo(1.5, 6);
    run(sim, 15);
    expect(b.beacon!.charge).toBe(100);
    expect(s.ledger.consumed.enzyme).toBeCloseTo(2.4, 6);
    expect(b.status.code).toBe('idle');
    // Without sugar it cannot charge at all (atomic batch).
    const s2 = bare();
    const b2 = add(s2, 'b', 'immuneBeacon', [110, 0, 58]);
    gift(s2, b2, 'enzyme', 'enzyme', 12);
    run(new Simulation(s2), 5);
    expect(b2.beacon!.charge).toBe(0);
    expect(s2.ledger.consumed.enzyme ?? 0).toBe(0);
    expect(b2.status).toMatchObject({ code: 'waiting', resource: 'sugar' });
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('rejects invalid or unreachable targets before debiting charge', () => {
    const s = bare({ distal: false });
    const b = charged(s, 'beacon', [137.5, 0, -3.5]);
    b.region = 'basin';
    // A distal patch exists while the distal colon is still sealed.
    patch(s, 'locked', 'distal', [102, 0, 68], 20, 'distal-p1');
    const sim = new Simulation(s);
    for (const [patchId, why] of [['locked', /sealed/], ['nope', /gone/]] as const) {
      sim.enqueue({ type: 'SendImmuneOrder', beacon: b.id, patch: patchId });
      sim.tick();
      const r = sim.view.lastCommandResults[0]!;
      expect(r.ok).toBe(false);
      expect(!r.ok && r.reason).toMatch(why);
      expect(b.beacon!.charge).toBe(100);
    }
    // Uncharged and cooling-down beacons are rejected too.
    unlockRegion(s, 'distal');
    b.beacon!.charge = 60;
    expect(previewOrder(s, b.id, 'locked')).toMatchObject({ ok: false });
    expect(previewOrder(s, b.id, 'locked').reason).toMatch(/Not charged/);
    b.beacon!.charge = 100;
    b.beacon!.cooldown = 10;
    expect(previewOrder(s, b.id, 'locked').reason).toMatch(/cooling down/);
    expect(s.immune.orders.length).toBe(0);
  });

  it('dispatches 3 cells along a walkable path (ETA 3–6 s), suppresses 2/s for up to 15 s, retracts; 45 s cooldown', () => {
    const s = bare();
    const b = charged(s);
    const p = patch(s, 'p', 'distal', [102, 0, 68], 60, 'distal-p1');
    s.regions.distal.barrier = 65;
    const sim = new Simulation(s);
    const pv = previewOrder(s, b.id, 'p');
    expect(pv.ok).toBe(true);
    expect(pv.eta).toBeGreaterThanOrEqual(IMMUNITY.etaMin);
    expect(pv.eta).toBeLessThanOrEqual(IMMUNITY.etaMax);
    expect(pv.expected).toBe(30);
    sim.enqueue({ type: 'SendImmuneOrder', beacon: b.id, patch: 'p' });
    sim.tick();
    expect(sim.view.lastCommandResults[0]!.ok).toBe(true);
    expect(b.beacon!.charge).toBe(0);
    expect(b.beacon!.cooldown).toBeCloseTo(IMMUNITY.cooldown - SIM.dt, 9);
    const o = s.immune.orders[0]!;
    expect(o.path.length).toBeGreaterThanOrEqual(2);
    // Before arrival nothing changes; then 2/s.
    const start = p.strength;
    run(sim, o.eta - 0.5);
    expect(p.strength).toBeCloseTo(start, 0);
    run(sim, 0.75 + 15);
    expect(start - p.strength).toBeGreaterThan(29);
    expect(start - p.strength).toBeLessThan(31.5);
    expect(['retract', undefined]).toContain(s.immune.orders[0]?.phase);
    run(sim, 4);
    expect(s.immune.orders.length).toBe(0);
    expect(s.immune.completed).toBe(1);
    // Cooldown still running (45 s from dispatch).
    b.beacon!.charge = 100;
    expect(previewOrder(s, b.id, 'p').reason).toMatch(/cooling down/);
    run(sim, 30);
    expect(previewOrder(s, b.id, 'p').ok).toBe(true);
  });

  it('allows one active order per region and two worldwide', () => {
    const s = bare();
    const b1 = charged(s, 'b1', [110, 0, 58]);
    const b2 = charged(s, 'b2', [114, 0, 58]);
    const b3 = charged(s, 'b3', [106, 0, 58]);
    patch(s, 'd1', 'distal', [102, 0, 68], 60, 'distal-p1');
    patch(s, 'd2', 'distal', [144, 0, 48], 60, 'distal-p2');
    patch(s, 'b', 'basin', [103.5, 0, 10], 60, 'basin-p1');
    patch(s, 'v', 'villus', [47.5, 0, 16], 60, 'villus-p1');
    const sim = new Simulation(s);
    sim.enqueue({ type: 'SendImmuneOrder', beacon: b1.id, patch: 'd1' });
    sim.enqueue({ type: 'SendImmuneOrder', beacon: b2.id, patch: 'd2' });
    sim.tick();
    const [r1, r2] = sim.view.lastCommandResults;
    expect(r1!.ok).toBe(true);
    expect(!r2!.ok && r2!.reason).toMatch(/One order per region/);
    expect(b2.beacon!.charge).toBe(100);
    sim.enqueue({ type: 'SendImmuneOrder', beacon: b2.id, patch: 'b' });
    sim.enqueue({ type: 'SendImmuneOrder', beacon: b3.id, patch: 'v' });
    sim.tick();
    const [r3, r4] = sim.view.lastCommandResults;
    expect(r3!.ok).toBe(true);
    expect(!r4!.ok && r4!.reason).toMatch(/At most 2/);
    expect(b3.beacon!.charge).toBe(100);
  });

  it('paths bend around the basin chamber and ETA is clamped to 3–6 s', () => {
    const { path, length } = immunePath('basin', [103.5, 0, 0]);
    for (const p of path) expect(Math.hypot(p[0] - 125, p[2] - 0)).toBeGreaterThan(5.5);
    expect(etaFor(length)).toBeGreaterThanOrEqual(3);
    expect(etaFor(1)).toBe(3);
    expect(etaFor(1000)).toBe(6);
  });

  it('offers an emergency director-assisted dispatch (P > 75 for 20 s, no working beacon) at most once per 180 s, only when accepted, −15', () => {
    const s = bare();
    delete s.machines['d-demo-beacon'];
    s.regions.distal.barrier = 0;
    for (const a of REGIONS.distal.anchors.slice(0, 5)) patch(s, `x-${a.id}`, 'distal', a.position as Vec3, 40, a.id);
    s.regions.distal.pathogen = regionalP(s, 'distal');
    const sim = new Simulation(s);
    let offeredAt: number | null = null;
    run(sim, 25, (w) => {
      if (offeredAt === null && w.immune.offer) offeredAt = w.immune.offer.offeredAt;
    });
    expect(offeredAt).not.toBeNull();
    expect(offeredAt!).toBeGreaterThanOrEqual(20 - SIM.dt - 1e-9);
    expect(s.director.messages.some((m) => m.id === 'emergencyOffer')).toBe(true);
    // Never fires on its own.
    expect(s.immune.orders.length).toBe(0);
    const target = s.patches.find((p) => p.id === s.immune.offer!.patch)!;
    const before = target.strength;
    sim.enqueue({ type: 'AcceptEmergencyDispatch' });
    run(sim, 12);
    expect(s.immune.orders.length + s.immune.completed).toBeGreaterThan(0);
    const removed = before - target.strength;
    expect(removed).toBeGreaterThan(13.5);
    expect(removed).toBeLessThan(16.5); // −15 minus a little regrowth
    // Still overwhelmed, but no new offer within 180 s of the last.
    run(sim, 150);
    expect(s.immune.offer).toBeNull();
    expect(s.immune.lastOfferAt).toBe(offeredAt);
    run(sim, 60);
    expect(s.immune.lastOfferAt!).toBeGreaterThanOrEqual(offeredAt! + 180 - 1e-9);
    // A second accept without an offer is rejected.
    s.immune.offer = null;
    sim.enqueue({ type: 'AcceptEmergencyDispatch' });
    sim.tick();
    expect(sim.view.lastCommandResults[0]!.ok).toBe(false);
  });

  it('makes no emergency offer while a working beacon is accessible', () => {
    const s = bare();
    charged(s);
    s.regions.distal.barrier = 0;
    for (const a of REGIONS.distal.anchors.slice(0, 5)) patch(s, `x-${a.id}`, 'distal', a.position as Vec3, 40, a.id);
    s.regions.distal.pathogen = regionalP(s, 'distal');
    run(new Simulation(s), 40);
    expect(s.immune.offer).toBeNull();
  });

  it('the precharged demo beacon is a gift: zero refund, never re-gifted, its charge cannot be duplicated', () => {
    const s = createNewGame('m4-gift');
    s.stage = 4;
    unlockRegion(s, 'villus');
    unlockRegion(s, 'basin');
    unlockRegion(s, 'distal');
    const demo = s.machines['d-demo-beacon']!;
    expect(REGION_PREBUILT.distal![0]!.id).toBe('d-demo-beacon');
    expect([demo.gifted, demo.paidCost, demo.beacon!.charge]).toEqual([true, 0, 100]);
    const sim = new Simulation(s);
    const bio = s.biomass;
    sim.enqueue({ type: 'DemolishMachine', id: demo.id });
    sim.tick();
    expect(sim.view.lastCommandResults[0]!.ok).toBe(true);
    expect(s.biomass).toBeCloseTo(bio, 0);
    expect(s.ledger.biomassRefunded).toBe(0);
    unlockRegion(s, 'distal'); // idempotent: no new gift
    expect(s.machines['d-demo-beacon']).toBeUndefined();
    // A player-built beacon refunds exactly its cost and starts empty.
    sim.enqueue({ type: 'PlaceMachine', defId: 'immuneBeacon', position: [110, 0, 58], yaw: 0 });
    sim.tick();
    const id = sim.view.lastCommandResults[0]!.ok ? (sim.view.lastCommandResults[0] as { entity: string }).entity : '';
    expect(s.machines[id]!.beacon!.charge).toBe(0);
    run(sim, 4);
    const before = s.biomass;
    sim.enqueue({ type: 'DemolishMachine', id });
    sim.tick();
    expect(s.biomass - before).toBeCloseTo(10, 0);
  });
});

describe('machine integrity, dormancy and repair (spec §7.2)', () => {
  it('loses 0.10/s while G > 75 or P > 70, recovers 0.12/s when safe and fed, and is dormant below 20', () => {
    const s = bare();
    const v = add(s, 'v', 'vacuole', [110, 0, 58], 'distal', 'water');
    gift(s, v, 'store', 'water', 10);
    s.regions.distal.pressure = 90;
    const sim = new Simulation(s);
    sim.tick();
    expect(v.integrity).toBeCloseTo(100 - 0.1 * SIM.dt, 9);
    s.regions.distal.pressure = 0;
    for (const a of REGIONS.distal.anchors.slice(0, 8)) patch(s, `x-${a.id}`, 'distal', a.position as Vec3, 20, a.id); // P 80
    s.regions.distal.pathogen = 80;
    sim.tick();
    expect(v.integrity).toBeCloseTo(100 - 0.2 * SIM.dt, 9);
    s.patches = [];
    s.regions.distal.pathogen = 0;
    v.integrity = 50;
    sim.tick();
    sim.tick();
    expect(v.integrity).toBeGreaterThan(50);
    // Starved machines recover nothing (but take no damage for being idle).
    const g = add(s, 'g', 'mucusGland', [114, 0, 58]);
    sim.tick();
    g.integrity = 50;
    run(sim, 2);
    expect(g.status.code).toBe('waiting');
    expect(g.integrity).toBe(50);
    g.integrity = 19;
    expect(operationalMultiplier(g)).toBe(0);
    sim.tick();
    expect(g.status.code).toBe('damaged');
  });

  it('acid floods (meals after the opening) eat machines inside the marked zone at 0.25/s; repair costs 2 Biomass for +30', () => {
    const s = createNewGame('m4-acid');
    const zone = ACID_ZONES[0]!;
    const m = makeMachine('acid-v', 'vacuole', 'niche', [-6, 0, 11], 0, { paidCost: 6, gifted: false, fixed: false, mature: true, resource: 'water' });
    s.machines[m.id] = m;
    expect(zone.minX <= -6 && zone.maxX >= -6).toBe(true);
    scheduleEvent(s, 'breakfast');
    s.host.event!.phase = 'active';
    s.host.event!.remaining = 60;
    const sim = new Simulation(s);
    run(sim, 4);
    expect(m.integrity).toBeCloseTo(100 - 0.25 * 4, 6);
    expect(s.director.messages.some((d) => d.id === 'acidFlood')).toBe(true);
    m.integrity = 40;
    const bio = s.biomass;
    sim.enqueue({ type: 'Repair', id: m.id });
    sim.tick();
    expect(m.integrity).toBeCloseTo(70 - 0.25 * SIM.dt, 6);
    expect(s.ledger.biomassSpent.repair).toBe(2);
    expect(s.biomass).toBeLessThan(bio);
    expect(INTEGRITY.damageAcid).toBe(0.25);
  });
});

describe('Stage 4 events (spec §8.2)', () => {
  it('Residual bloom seeds one visible nest in the weakest open colon region and restores the growth modifier', () => {
    const s = bare();
    s.regions.basin.barrier = 70;
    s.regions.distal.barrier = 35;
    expect(scheduleEvent(s, 'residualBloom')).toBe(true);
    const sim = new Simulation(s);
    run(sim, 30.25);
    expect(s.host.event?.phase).toBe('active');
    const nest = s.patches.find((p) => p.nest)!;
    expect(nest.region).toBe('distal');
    expect(nest.strength).toBeCloseTo(20, 0);
    expect(activeModifiers(s).pathogenGrowth).toBe(1.25);
    run(sim, 60);
    expect(activeModifiers(s).pathogenGrowth).toBe(1);
    run(sim, 31);
    const r = s.host.results.find((x) => x.id === 'residualBloom')!;
    expect(r.success).toBe(false); // nothing answered it
    expect(r.summary).toMatch(/nest/);
  });

  it('Dry afternoon cuts quiet water to ×0.35 and hydration −0.15/s only while active, then restores', () => {
    const s = bare();
    expect(EVENTS.dryAfternoon!.modifiers).toEqual({ quietWater: 0.35, hydration: -0.15 });
    scheduleEvent(s, 'dryAfternoon');
    const sim = new Simulation(s);
    run(sim, 30.25);
    expect(activeModifiers(s)).toMatchObject({ quietWater: 0.35, hydration: -0.15 });
    const h0 = s.regions.distal.hydration;
    run(sim, 10);
    expect(s.regions.distal.hydration).toBeLessThan(h0 - 1);
    run(sim, 85);
    expect(activeModifiers(s)).toMatchObject({ quietWater: 1, hydration: 0, pathogenGrowth: 1 });
  });
});

describe('Stage 4 gate and fast travel (spec §5, §11)', () => {
  it('needs both colon regions at barrier ≥ 65 and P ≤ 25 for 90 s; rewards once; wakes the outlet console', () => {
    const gate = STAGE_GATES.find((g) => g.stage === 4)!;
    expect(gate.holdSeconds).toBe(90);
    const s = bare();
    s.progress.gatesCompleted = [1, 2, 3];
    const sim = new Simulation(s);
    const hold = (w: WorldState, b: number, p: number) => {
      for (const r of ['basin', 'distal'] as const) {
        w.regions[r].barrier = b;
        w.patches = [];
      }
      void p;
    };
    // P ≤ 25 is met with no patches; barrier 64.9 is not.
    run(sim, 30, (w) => hold(w, 64.9, 0));
    expect(s.progress.holds['gate-4'] ?? 0).toBe(0);
    const ap = s.adaptationPoints;
    run(sim, 92, (w) => hold(w, 70, 0));
    expect(s.progress.gatesCompleted).toContain(4);
    expect(s.stage).toBe(5);
    expect(s.adaptationPoints).toBe(ap + 3);
    expect(s.progress.openGates).toContain('outlet-console');
    expect(s.director.messages.some((m) => m.id === 'stage4Complete')).toBe(true);
    run(sim, 10, (w) => hold(w, 70, 0));
    expect(s.adaptationPoints).toBe(ap + 3);
  });

  it('fast travel needs a node discovered on foot in an open region', () => {
    const s = createNewGame('m4-travel');
    const sim = new Simulation(s);
    expect(TRAVEL_NODES.map((n) => n.id)).toEqual(['node-niche', 'node-villus', 'node-basin', 'node-distal', 'node-outlet']);
    sim.enqueue({ type: 'FastTravel', node: 'node-villus' });
    sim.enqueue({ type: 'DiscoverNode', node: 'node-villus' });
    sim.tick();
    const [a, b] = sim.view.lastCommandResults;
    expect(!a!.ok && a!.reason).toMatch(/Locked/);
    expect(b!.ok).toBe(false);
    unlockRegion(s, 'villus');
    sim.enqueue({ type: 'FastTravel', node: 'node-villus' });
    sim.enqueue({ type: 'DiscoverNode', node: 'node-villus' });
    sim.enqueue({ type: 'FastTravel', node: 'node-niche' });
    sim.tick();
    const [c, d, e] = sim.view.lastCommandResults;
    expect(!c!.ok && c!.reason).toMatch(/Undiscovered/);
    expect(d!.ok).toBe(true);
    expect(e!.ok).toBe(true);
    expect(s.progress.lastSafeNode).toBe('node-niche');
  });

  it('relief outlets grow only on approved outlet channels and drain waste at 1.5/s (never nutrients)', () => {
    const s = bare();
    const o = OUTLET_SOCKETS[0]!;
    expect(validatePlacement(s, 'reliefOutlet', [110, 0, 58], 0)).toMatchObject({ ok: false });
    expect(validatePlacement(s, 'reliefOutlet', [...o.position] as Vec3, 0)).toMatchObject({ ok: true, region: 'distal' });
    const r = add(s, 'r', 'reliefOutlet', [...o.position] as Vec3, 'distal', 'waste');
    gift(s, r, 'in', 'waste', 6);
    run(new Simulation(s), 2);
    expect(s.ledger.sinks['relief:waste']).toBeCloseTo(3, 6);
    expect(MACHINES.reliefOutlet!.configurable).toEqual(['waste', 'residualWaste']);
    const gl = add(s, 'gl', 'mucusGland', [110, 0, 58]);
    const r2 = add(s, 'r2', 'reliefOutlet', [...OUTLET_SOCKETS[1]!.position] as Vec3);
    s.links.l = makeLink(s, 'l', gl.id, 'mucusOut', r2.id, 'in', 'mucus', [], 0, true);
    void s.links.l;
    // ConnectPorts validation refuses nutrients/mucus into an outlet.
    delete s.links.l;
    const sim = new Simulation(s);
    sim.enqueue({ type: 'ConnectPorts', source: gl.id, sourcePort: 'mucusOut', target: r2.id, targetPort: 'in' });
    sim.tick();
    expect(sim.view.lastCommandResults[0]!.ok).toBe(false);
  });

  it('diagnostics name the pathogen causes (defence, coats, orders, spread)', () => {
    const s = bare();
    patch(s, 'p', 'distal', [102, 0, 68], 40, 'distal-p1');
    const c = defensive(s, 'c', [106, 0, 61]);
    feedDefensive(s, c);
    new Simulation(s).tick();
    const d = diagnoseRegion(s, 'distal');
    const P = d.metrics.find((m) => m.key === 'P')!;
    expect(P.causes.join(' ')).toMatch(/defensive/i);
  });
});
