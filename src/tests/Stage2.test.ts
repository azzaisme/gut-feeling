import { describe, expect, it } from 'vitest';
import { COLONY, HOST, PROGRESSION, SCHEDULER, SIM } from '../data/balance';
import { EVENTS } from '../data/events';
import { MACHINES, type MachineDef } from '../data/machines';
import { VILLUS } from '../data/villus';
import { crowdingMultiplier, viableGuilds } from '../sim/Colonies';
import { createNewGame, makeLink, makeMachine, suitabilityOf, unlockRegion } from '../sim/Entities';
import { accessibleSites, pickEvent, quietSupply, runHost, scheduleEvent } from '../sim/HostDirector';
import { runTransfers, splitGrants } from '../sim/Network';
import { put, take } from '../sim/Pools';
import { validateLink, validatePlacement } from '../sim/Placement';
import { globalHealth, runProgression } from '../sim/Progression';
import { Random } from '../sim/Random';
import { checkInvariants, recordSink, recordSource, stockByResource } from '../sim/ResourceLedger';
import { runRecipes } from '../sim/Recipes';
import { Simulation } from '../sim/Simulation';
import type { MachineState, RegionId, ResourceId, Vec3 } from '../sim/types';
import { createWorldState, type WorldState } from '../sim/WorldState';

/** A bare world (no prebuilt machines) with the villus unlocked at Stage 2. */
function bare(): WorldState {
  const s = createWorldState('m2-unit');
  s.biomass = 1000;
  s.ledger.biomassStart = 1000;
  s.stage = 2;
  unlockRegion(s, 'villus');
  return s;
}

function add(s: WorldState, id: string, defId: string, pos: Vec3 = [0, 0, 0], resource: ResourceId | null = null, region: RegionId = 'villus'): MachineState {
  const m = makeMachine(id, defId, region, pos, 0, { paidCost: 0, gifted: true, fixed: MACHINES[defId]!.placement === 'fixed', mature: true, resource });
  s.machines[id] = m;
  return m;
}

function gift(s: WorldState, m: MachineState, pool: string, r: ResourceId, q: number): void {
  const comp = r === 'food' ? { sugar: q * 0.45, amino: q * 0.2, lipid: q * 0.1, fibre: q * 0.25 } : null;
  put(m, pool, q, comp);
  recordSource(s, 'gift', r, q, comp);
}

function link(s: WorldState, id: string, a: string, ap: string, b: string, bp: string, r: ResourceId) {
  s.links[id] = makeLink(s, id, a, ap, b, bp, r, [], 0, true);
}

/** A fed, viable colony of the given machine type (its buffers topped up through the ledger). */
function viableColony(s: WorldState, id: string, defId: string, region: RegionId = 'villus'): MachineState {
  const m = add(s, id, defId, [0, 0, 0], null, region);
  m.colony!.vitality = 70;
  m.colony!.population = 60;
  const def = MACHINES[defId]!;
  for (const p of def.ports) if (p.direction === 'in') gift(s, m, p.pool, p.resource as ResourceId, 12);
  return m;
}

describe('Stage 2 data (spec §6.2, §6.3, §7.3)', () => {
  it('ships every Stage 2 machine with explicit ports, pools and recipes, and residual waste as its own resource', () => {
    for (const id of ['splitter', 'merger', 'absorptionNode', 'waterRecycler', 'generalistColony', 'fibreColony', 'proteinColony']) {
      const d = MACHINES[id]!;
      expect(d.stage, id).toBe(2);
      expect(d.buildable, id).toBe(true);
    }
    expect(MACHINES.splitter!.cost).toBe(4);
    expect(MACHINES.merger!.cost).toBe(4);
    expect(MACHINES.absorptionNode!.cost).toBe(8);
    expect(MACHINES.waterRecycler!.cost).toBe(10);
    expect(MACHINES.proteinColony!.cost).toBe(12);
    const rc = MACHINES.waterRecycler!.recipes[0]!;
    expect(rc).toMatchObject({ kind: 'convert', inputs: [{ pool: 'waste', rate: 0.4 }], outputs: [{ pool: 'water', rate: 0.25 }, { pool: 'residual', rate: 0.15 }] });
    expect(MACHINES.waterRecycler!.pools.find((p) => p.id === 'residual')!.resource).toBe('residualWaste');
    // Guild recipes exactly as §6.3.
    expect(MACHINES.fibreColony!.recipes[0]).toMatchObject({ inputs: [{ rate: 0.24 }, { rate: 0.12 }], outputs: [{ rate: 0.1 }], biomass: 0.1 });
    expect(MACHINES.proteinColony!.recipes[0]).toMatchObject({ inputs: [{ rate: 0.22 }, { rate: 0.08 }, { rate: 0.12 }], outputs: [{ rate: 0.1 }], biomass: 0.12 });
  });

  it('every Stage 2 output has a legal sink or consumer in an accessible region', () => {
    const consumers = new Set<string>();
    for (const def of Object.values(MACHINES)) {
      if (def.stage > 2) continue;
      for (const p of def.ports) if (p.direction === 'in') {
        if (p.resource === 'config') for (const r of def.configurable ?? []) consumers.add(r);
        else consumers.add(p.resource);
      }
    }
    for (const def of Object.values(MACHINES)) {
      if (def.stage > 2) continue;
      for (const p of def.ports) if (p.direction === 'out' && p.resource !== 'config') expect(consumers.has(p.resource), `${def.id}.${p.id} → ${p.resource}`).toBe(true);
    }
    // Residual waste can only be drained, never recycled.
    const recyclerInputs = MACHINES.waterRecycler!.ports.filter((p) => p.direction === 'in').map((p) => p.resource);
    expect(recyclerInputs).toEqual(['waste']);
    expect(MACHINES.wasteDrain!.configurable).toContain('residualWaste');
  });

  it('the villus layout is legal: sockets sit off the pads, the collector site and pads are inside the hall', () => {
    const s = bare();
    for (const sock of VILLUS.sockets) expect(s.machines[sock.id]?.fixed, sock.id).toBe(true);
    for (const p of VILLUS.pads) {
      for (const [x, z] of [[p.minX, p.minZ], [p.maxX, p.maxZ], [p.minX, p.maxZ], [p.maxX, p.minZ]] as const) {
        expect(Math.hypot(x - VILLUS.center[0], z - VILLUS.center[2]), p.id).toBeLessThan(VILLUS.radius - 1);
      }
    }
    const v = validatePlacement(s, 'collector', VILLUS.inflowSockets[0]!.position, 0);
    expect(v.ok ? v.region : v.reason).toBe('villus');
  });
});

describe('region unlock (spec §7.2, §7.3)', () => {
  it('the villus forest is locked until the Stage 1 gate, then gets its sockets exactly once', () => {
    const s = createNewGame('unlock');
    expect(s.regions.villus.unlocked).toBe(false);
    expect(s.machines['v-sock-seep']).toBeUndefined();
    s.biomass = 999;
    const locked = validatePlacement(s, 'vacuole', [60, 0, 0], 0);
    expect(locked.ok ? 'ok' : locked.reason).toMatch(/Locked/);
    unlockRegion(s, 'villus');
    unlockRegion(s, 'villus');
    expect(Object.values(s.machines).filter((m) => m.id.startsWith('v-sock')).length).toBe(VILLUS.sockets.length);
    s.stage = 2;
    const ok = validatePlacement(s, 'vacuole', [60, 0, 0], 0);
    expect(ok.ok ? ok.region : ok.reason).toBe('villus');
  });

  it('links never cross regions', () => {
    const s = bare();
    add(s, 'a', 'relay', [0, 0, 0], 'water', 'niche');
    add(s, 'b', 'relay', [33, 0, 0], 'water', 'villus');
    const v = validateLink(s, 'a', 'out', 'b', 'in');
    expect(v.ok ? 'ok' : v.reason).toMatch(/Blocked route/);
  });

  it('global health is the mean recovery of accessible regions only', () => {
    const s = createNewGame('gh');
    s.regions.niche.recovery = 80;
    s.regions.villus.recovery = 40;
    expect(globalHealth(s)).toBe(80);
    unlockRegion(s, 'villus');
    expect(globalHealth(s)).toBe(60);
  });
});

describe('splitter and merger (spec §6.2, §7.1 step 3)', () => {
  it('splitGrants respects the ratio, reroutes a blocked share only in overflow mode', () => {
    expect(splitGrants(0.5, 0.5, 0.7, true, 0.5, 0.5)).toEqual([0.35, expect.closeTo(0.15, 12)]);
    // Out B blocked (cap 0): overflow sends everything to A, no-overflow keeps B's share waiting.
    expect(splitGrants(0.5, 0.5, 0.7, true, 0.5, 0)).toEqual([0.5, 0]);
    expect(splitGrants(0.5, 0.5, 0.7, false, 0.5, 0)).toEqual([0.35, 0]);
    // Ratio 0 and 1 send everything to one branch.
    expect(splitGrants(0.4, 0.5, 0, false, 0.5, 0.5)).toEqual([0, 0.4]);
    expect(splitGrants(0.4, 0.5, 1, false, 0.5, 0.5)).toEqual([0.4, 0]);
  });

  it('an adjustable splitter divides real throughput 70/30 and never exceeds 2/s', () => {
    const s = bare();
    const sp = add(s, 'sp', 'splitter', [0, 0, 0], 'water');
    sp.settings.ratio = 0.7;
    sp.settings.overflow = false;
    add(s, "a", "vacuole", [3, 0, 0], "water");
    add(s, "b", "vacuole", [-3, 0, 0], "water");
    gift(s, sp, 'pass', 'water', 4);
    link(s, 'la', 'sp', 'outA', 'a', 'in', 'water');
    link(s, 'lb', 'sp', 'outB', 'b', 'in', 'water');
    runTransfers(s);
    expect(s.links.la!.flow).toBeCloseTo(1.4, 9);
    expect(s.links.lb!.flow).toBeCloseTo(0.6, 9);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('with overflow off a blocked branch backs the splitter up; with overflow on it reroutes', () => {
    for (const overflow of [false, true]) {
      const s = bare();
      const sp = add(s, 'sp', 'splitter', [0, 0, 0], 'water');
      sp.settings.ratio = 0.5;
      sp.settings.overflow = overflow;
      const a = add(s, 'a', 'vacuole', [3, 0, 0], 'water');
      const b = add(s, 'b', 'relay', [-3, 0, 0], 'water');
      gift(s, b, 'pass', 'water', 2); // relay full: branch B blocked
      gift(s, sp, 'pass', 'water', 4);
      link(s, 'la', 'sp', 'outA', 'a', 'in', 'water');
      link(s, 'lb', 'sp', 'outB', 'b', 'in', 'water');
      runTransfers(s);
      expect(s.links.lb!.flow).toBe(0);
      expect(s.links.la!.flow, `overflow ${overflow}`).toBeCloseTo(overflow ? 2 : 1, 9);
      expect(a.buffers.store).toBeCloseTo(overflow ? 0.5 : 0.25, 9);
      expect(checkInvariants(s).errors).toEqual([]);
    }
  });

  it('a merger shares its output fairly between two busy inputs by round-robin (stored pointer), and gives a quiet input’s share to the other', () => {
    const s = bare();
    const m = add(s, 'm', 'merger', [0, 0, 0], 'water');
    const a = add(s, 'a', 'vacuole', [3, 0, 0], 'water');
    const b = add(s, 'b', 'vacuole', [-3, 0, 0], 'water');
    const sink = add(s, 'k', 'vacuole', [0, 0, 4], 'water');
    gift(s, a, 'store', 'water', 40);
    gift(s, b, 'store', 'water', 40);
    gift(s, m, 'pass', 'water', 3.5); // room 0.5 per tick < 0.5 + 0.5 offered
    link(s, 'la', 'a', 'out', 'm', 'inA', 'water');
    link(s, 'lb', 'b', 'out', 'm', 'inB', 'water');
    link(s, 'lo', 'm', 'out', 'k', 'in', 'water'); // drains 0.5 per tick, so contention every tick
    expect(m.rr).toBe(0);
    let ca = 0;
    let cb = 0;
    const pointers: number[] = [];
    for (let i = 0; i < 8; i++) {
      runTransfers(s);
      ca += s.links.la!.flow;
      cb += s.links.lb!.flow;
      pointers.push(m.rr);
      // The pointer is canonical state: it survives a save/load round trip.
      expect(JSON.parse(JSON.stringify(m)).rr).toBe(m.rr);
    }
    // Inlets alternate (the one at the pointer is served first), so over time they are equal.
    expect(pointers).toEqual([1, 0, 1, 0, 1, 0, 1, 0]);
    expect(ca).toBeCloseTo(cb, 9);
    expect(ca).toBeGreaterThan(0);
    void sink;
    expect(checkInvariants(s).errors).toEqual([]);
    // Quiet input B: A takes all the room.
    const s2 = bare();
    const m2 = add(s2, 'm', 'merger', [0, 0, 0], 'water');
    const a2 = add(s2, 'a', 'vacuole', [3, 0, 0], 'water');
    add(s2, 'b', 'vacuole', [-3, 0, 0], 'water');
    gift(s2, a2, 'store', 'water', 40);
    gift(s2, m2, 'pass', 'water', 3.6);
    link(s2, 'la', 'a', 'out', 'm', 'inA', 'water');
    link(s2, 'lb', 'b', 'out', 'm', 'inB', 'water');
    runTransfers(s2);
    expect(s2.links.la!.flow).toBeCloseTo(1.6, 9);
    expect(checkInvariants(s2).errors).toEqual([]);
  });

  it('splitter ↔ merger loops circulate or stall but never create material', () => {
    const s = bare();
    const sp = add(s, 'sp', 'splitter', [0, 0, 0], 'sugar');
    const mg = add(s, 'mg', 'merger', [4, 0, 0], 'sugar');
    const r = add(s, 'r', 'relay', [8, 0, 0], 'sugar');
    sp.settings.ratio = 0.6;
    gift(s, sp, 'pass', 'sugar', 4);
    gift(s, mg, 'pass', 'sugar', 3);
    gift(s, r, 'pass', 'sugar', 2);
    link(s, 'l1', 'sp', 'outA', 'mg', 'inA', 'sugar');
    link(s, 'l2', 'sp', 'outB', 'r', 'in', 'sugar');
    link(s, 'l3', 'r', 'out', 'mg', 'inB', 'sugar');
    link(s, 'l4', 'mg', 'out', 'sp', 'in', 'sugar');
    const before = stockByResource(s).sugar;
    for (let i = 0; i < 400; i++) {
      runTransfers(s);
      sp.settings.ratio = (i % 7) / 6;
      sp.settings.overflow = i % 3 !== 0;
      expect(checkInvariants(s).errors).toEqual([]);
    }
    expect(stockByResource(s).sugar).toBeCloseTo(before, 9);
    expect(s.links.l4!.carried).toBeGreaterThan(0);
  });

  it('SetMachineConfig validates the split ratio and only for adjustable splitters', () => {
    const sim = new Simulation(bare());
    sim.state.machines.sp = makeMachine('sp', 'splitter', 'villus', [50, 0, 0], 0, { paidCost: 4, gifted: false, fixed: false, mature: true });
    sim.state.machines.d = makeMachine('d', 'distributor', 'villus', [55, 0, 0], 0, { paidCost: 3, gifted: false, fixed: false, mature: true });
    sim.enqueue({ type: 'SetMachineConfig', id: 'sp', ratio: 1.5 });
    sim.enqueue({ type: 'SetMachineConfig', id: 'd', ratio: 0.3 });
    sim.enqueue({ type: 'SetMachineConfig', id: 'sp', ratio: 0.25, overflow: false });
    const r = sim.applyPending();
    expect(r.map((x) => x.ok)).toEqual([false, false, true]);
    expect(sim.state.machines.sp!.settings).toMatchObject({ ratio: 0.25, overflow: false });
  });
});

describe('water recycler (spec §6.2, §7.3)', () => {
  it('converts waste 0.4 → water 0.25 + residual 0.15 atomically and conserves mass', () => {
    const s = bare();
    const rc = add(s, 'rc', 'waterRecycler');
    gift(s, rc, 'waste', 'waste', 10);
    runRecipes(s);
    expect(rc.buffers.waste).toBeCloseTo(10 - 0.1, 12);
    expect(rc.buffers.water).toBeCloseTo(0.0625, 12);
    expect(rc.buffers.residual).toBeCloseTo(0.0375, 12);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('residual waste cannot be fed back into a recycler, and a full residual port stops it', () => {
    const s = bare();
    const rc = add(s, 'rc', 'waterRecycler', [50, 0, 0]);
    add(s, 'rc2', 'waterRecycler', [54, 0, 0]);
    const v = validateLink(s, 'rc', 'residualOut', 'rc2', 'wasteIn');
    expect(v.ok ? 'ok' : v.reason).toMatch(/Incompatible port: Residual Waste → Waste/);
    gift(s, rc, 'waste', 'waste', 10);
    gift(s, rc, 'residual', 'residualWaste', 12);
    runRecipes(s);
    expect(rc.buffers.waste).toBe(10);
    expect(rc.status).toMatchObject({ code: 'blocked', resource: 'residualWaste' });
    // A residual drain accepts it and is an explicit, recorded sink.
    const drain = add(s, 'dr', 'wasteDrain', [58, 0, 0]);
    const lv = validateLink(s, 'rc', 'residualOut', 'dr', 'in');
    expect(lv.ok).toBe(true);
    link(s, 'l', 'rc', 'residualOut', 'dr', 'in', 'residualWaste');
    drain.settings.resource = 'residualWaste';
    for (let i = 0; i < 40; i++) {
      runTransfers(s);
      runRecipes(s);
    }
    expect(s.ledger.sinks['drain:residualWaste']).toBeGreaterThan(0);
    expect(rc.buffers.waste).toBeLessThan(10);
    expect(checkInvariants(s).errors).toEqual([]);
  });
});

describe('breeding colonies, crowding and diversity (spec §6.3)', () => {
  it('a protein colony eats amino + sugar + water and emits real waste; a full waste port stops it', () => {
    const s = bare();
    const c = viableColony(s, 'p', 'proteinColony');
    const r = runRecipes(s);
    expect(r.colonies[0]!.f).toBe(1);
    expect(c.buffers.waste).toBeCloseTo(0.025, 12);
    expect(c.buffers.amino).toBeCloseTo(12 - 0.055, 12);
    put(c, 'waste', 12 - c.buffers.waste!, null);
    recordSource(s, 'gift', 'waste', 12 - 0.025, null);
    const r2 = runRecipes(s);
    expect(r2.colonies[0]!.f).toBe(0);
    expect(c.status).toMatchObject({ code: 'blocked', resource: 'waste' });
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('suitability (0.75–1.0) is fixed by guild and region and scales yield', () => {
    expect(suitabilityOf('protein', 'villus')).toBe(1);
    expect(suitabilityOf('fibre', 'niche')).toBe(0.75);
    const a = bare();
    viableColony(a, 'p', 'proteinColony', 'villus');
    const b = bare();
    viableColony(b, 'p', 'proteinColony', 'niche');
    const sa = new Simulation(a);
    const sb = new Simulation(b);
    sa.tick();
    sb.tick();
    const ya = a.ledger.biomassEarned.colony ?? 0;
    const yb = b.ledger.biomassEarned.colony ?? 0;
    expect(yb / ya).toBeCloseTo(0.8, 6);
  });

  it('crowding beyond six viable colonies per region costs 10 % each, never below 50 %', () => {
    expect(crowdingMultiplier(6)).toBe(1);
    expect(crowdingMultiplier(8)).toBeCloseTo(0.8, 12);
    expect(crowdingMultiplier(20)).toBe(COLONY.crowdingMin);
    const yieldOf = (n: number) => {
      const s = bare();
      for (let i = 0; i < n; i++) viableColony(s, `g${i}`, 'generalistColony');
      new Simulation(s).tick();
      return (s.ledger.biomassEarned.colony ?? 0) / n;
    };
    expect(yieldOf(8) / yieldOf(6)).toBeCloseTo(0.8, 6);
  });

  it('diversity counts guilds with a fed viable colony, not placed machines', () => {
    const s = bare();
    add(s, 'empty', 'fibreColony');
    viableColony(s, 'g', 'generalistColony', 'villus');
    const p = viableColony(s, 'p', 'proteinColony');
    p.colony!.population = 39; // just below viability
    runRecipes(s);
    expect(viableGuilds(s)).toEqual(['generalist']);
    p.colony!.population = 41;
    expect(viableGuilds(s).sort()).toEqual(['generalist', 'protein']);
    p.colony!.feed = 0.4; // not fed
    expect(viableGuilds(s)).toEqual(['generalist']);
  });

  it('the first viable new guild pays 1 AP exactly once', () => {
    const s = bare();
    viableColony(s, 'p', 'proteinColony');
    const sim = new Simulation(s);
    const ap0 = s.adaptationPoints;
    for (let i = 0; i < 20; i++) sim.tick();
    expect(s.adaptationPoints).toBe(ap0 + PROGRESSION.firstGuildAP);
    viableColony(s, 'p2', 'proteinColony');
    for (let i = 0; i < 20; i++) sim.tick();
    expect(s.adaptationPoints).toBe(ap0 + PROGRESSION.firstGuildAP);
  });

  it('the mixed-nutrient hook runs the alternate recipe instead of (never with) the primary feed', () => {
    const def: MachineDef = { ...MACHINES.generalistColony!, id: 'testMixedColony', colony: { guild: 'generalist', mixedPool: 'mixed' }, pools: [...MACHINES.generalistColony!.pools, { id: 'mixed', resource: 'mixed', capacity: 12 }] };
    (MACHINES as Record<string, MachineDef>).testMixedColony = def;
    try {
      const s = bare();
      const m = add(s, 'x', 'testMixedColony');
      gift(s, m, 'water', 'water', 4);
      gift(s, m, 'mixed', 'mixed', 4);
      runRecipes(s);
      expect(m.buffers.mixed).toBeCloseTo(4 - 0.45 * 0.25, 12);
      expect(m.buffers.water).toBeCloseTo(4 - 0.08 * 0.25, 12);
      expect(m.buffers.sugar).toBe(0);
      gift(s, m, 'sugar', 'sugar', 4);
      runRecipes(s);
      expect(m.buffers.mixed).toBeCloseTo(4 - 0.45 * 0.25, 12); // primary feed available: mixed untouched
      expect(m.buffers.sugar).toBeCloseTo(4 - 0.25 * 0.25, 12);
      expect(checkInvariants(s).errors).toEqual([]);
    } finally {
      delete (MACHINES as Record<string, MachineDef>).testMixedColony;
    }
  });
});

describe('absorption node and tissue seep (spec §6.2, §7.3)', () => {
  it('an absorption node is an explicit, recorded sink that feeds regional nutrients', () => {
    const s = bare();
    const a = add(s, 'a', 'absorptionNode', [50, 0, 0], 'amino');
    gift(s, a, 'in', 'amino', 4);
    const r = runRecipes(s);
    expect(s.ledger.sinks['absorption:amino']).toBeCloseTo(0.35 * 0.25, 12);
    expect(r.absorbed.get('villus')!.absorb).toBeCloseTo(0.35 * 0.25, 12);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('the seep and the collector share the site’s quiet water exactly once', () => {
    const s = bare();
    s.host.quiet = true;
    const col = add(s, 'c', 'collector', [...VILLUS.inflowSockets[0]!.position]);
    void col;
    const before = s.ledger.sources['host:water'] ?? 0;
    runHost(s, new Random('x'));
    const got = (s.ledger.sources['host:water'] ?? 0) - before;
    const q = quietSupply(2);
    expect(q).toEqual({ food: 0.6, water: 0.4 });
    // Only the villus has a collector here (the niche has none in this bare world).
    expect(got).toBeCloseTo(q.water * SIM.dt, 12);
    expect(s.machines['v-sock-seep']!.buffers.water).toBeCloseTo(HOST.seepWater * SIM.dt, 12);
    expect(s.machines.c!.buffers.water).toBeCloseTo((q.water - HOST.seepWater) * SIM.dt, 12);
    expect(checkInvariants(s).errors).toEqual([]);
  });
});

/** Run the simulation to a time; returns the event ids started (in order). */
function eventsStarted(seed: string, seconds: number, pause?: { at: number; for: number }) {
  const s = createNewGame(seed);
  s.host.quiet = true;
  s.host.results.push({ id: 'firstMeal', time: 0, success: true, summary: '', struggled: [], reward: 'ap' });
  s.opening = { arrived: true, dropletDone: true, guidedSugarDone: true, mealScheduled: true };
  s.stage = 2;
  unlockRegion(s, 'villus');
  const sim = new Simulation(s);
  const seen: { id: string; at: number }[] = [];
  let last: string | null = null;
  let paused = 0;
  while (sim.state.time < seconds) {
    if (pause && sim.state.time >= pause.at && paused < pause.for / SIM.dt) {
      paused++; // paused: no tick, scheduler frozen
      continue;
    }
    sim.tick();
    const ev = sim.state.host.event;
    const key = ev ? `${ev.id}@${ev.startedAt}` : null;
    if (ev && key !== last) seen.push({ id: ev.id, at: ev.startedAt });
    last = key;
    const r = checkInvariants(sim.state);
    if (!r.ok) throw new Error(r.errors.join('; '));
  }
  return { seen, state: sim.state };
}

describe('event scheduler (spec §8.2)', () => {
  it('is seeded: the same seed gives the same sequence; events never overlap', () => {
    const a = eventsStarted('sched-a', 1800);
    const b = eventsStarted('sched-a', 1800);
    expect(a.seen).toEqual(b.seen);
    expect(a.seen.length).toBeGreaterThanOrEqual(6);
    // Authored first Stage 2 event, at unlock + 75 s.
    expect(a.seen[0]).toEqual({ id: 'breakfast', at: SCHEDULER.firstGapAfterUnlock[2] });
    // Only Stage ≤ 2 events, and the result of each arrives before the next forecast starts.
    for (const e of a.seen) expect(EVENTS[e.id]!.stage).toBeLessThanOrEqual(2);
    for (let i = 1; i < a.seen.length; i++) {
      const prev = EVENTS[a.seen[i - 1]!.id]!;
      const end = a.seen[i - 1]!.at + prev.forecastSeconds + prev.activeSeconds + prev.recoverySeconds;
      expect(a.seen[i]!.at - end).toBeGreaterThanOrEqual(SCHEDULER.gapMin - 1e-9);
      expect(a.seen[i]!.at - end).toBeLessThanOrEqual(SCHEDULER.gapMax + 1);
    }
    // Different seeds draw different gaps.
    const c = eventsStarted('sched-c', 1800);
    expect(c.seen.map((e) => e.at)).not.toEqual(a.seen.map((e) => e.at));
    expect(scheduleEvent(a.state, 'waterBreak') && scheduleEvent(a.state, 'breakfast')).toBe(false);
  });

  it('anti-repeat: never the same event twice in a row while another type is eligible', () => {
    const { seen } = eventsStarted('sched-r', 2400);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!.id, `#${i}`).not.toBe(seen[i - 1]!.id);
    // pickEvent honours the two-event window when more types exist.
    const s = createNewGame('pick');
    s.stage = 2;
    s.host.scheduler.authoredDone.push(2);
    s.host.scheduler.history = ['breakfast'];
    for (let i = 0; i < 20; i++) expect(pickEvent(s, new Random(`p${i}`))).toBe('waterBreak');
  });

  it('pausing freezes every timer: a paused stretch only shifts the schedule', () => {
    const a = eventsStarted('sched-p', 900);
    const b = eventsStarted('sched-p', 900, { at: 50, for: 120 });
    expect(b.seen).toEqual(a.seen);
    // A paused simulation does not advance at all, even when panel commands apply.
    const sim = new Simulation(createNewGame('frozen'));
    for (let i = 0; i < 40; i++) sim.tick();
    const t = sim.state.time;
    const json = JSON.stringify(sim.state.host);
    sim.enqueue({ type: 'Undo' });
    sim.applyPending();
    expect(sim.state.time).toBe(t);
    expect(JSON.stringify(sim.state.host)).toBe(json);
  });

  it('the scheduler stays frozen during the opening and Stage 1', () => {
    const s = createNewGame('opening');
    const sim = new Simulation(s);
    for (let i = 0; i < 4 * 600; i++) sim.tick();
    expect(s.host.scheduler.history).toEqual([]);
    expect(s.host.scheduler.nextAt).toBeNull();
  });

  it('event rewards: first success pays AP once, repeats pay 8 Biomass, failure pays nothing', () => {
    const s = bare();
    s.host.quiet = true;
    s.host.results.push({ id: 'firstMeal', time: 0, success: true, summary: '', struggled: [], reward: 'ap' });
    add(s, 'c', 'collector', [...VILLUS.inflowSockets[0]!.position]);
    const col = viableColony(s, 'p', 'proteinColony');
    const sim = new Simulation(s);
    let feeding = true;
    const runEvent = (id: string) => {
      s.host.scheduler.nextAt = Infinity; // keep the scheduler out of the way
      expect(scheduleEvent(s, id)).toBe(true);
      while (s.host.event) {
        if (feeding) for (const p of ['amino', 'sugar', 'water'] as const) {
          const top = 12 - (col.buffers[p] ?? 0);
          if (top > 0) gift(s, col, p, p, top);
        }
        const w = feeding ? col.buffers.waste ?? 0 : 0;
        if (w > 0) {
          take(col, 'waste', w);
          recordSink(s, 'drain', 'waste', w, null);
        }
        const c = s.machines.c!;
        const f = c.buffers.food ?? 0;
        if (f > 0) recordSink(s, 'uptake', 'food', f, take(c, 'food', f));
        sim.tick();
        expect(checkInvariants(s).errors).toEqual([]);
      }
      return s.host.results[s.host.results.length - 1]!;
    };
    const ap0 = s.adaptationPoints;
    const b0 = s.biomass;
    const r1 = runEvent('breakfast');
    expect(r1.success).toBe(true);
    expect(r1.reward).toBe('ap');
    expect(s.adaptationPoints).toBe(ap0 + 1 + PROGRESSION.firstGuildAP);
    const r2 = runEvent('breakfast');
    expect(r2.reward).toBe('biomass');
    expect(s.adaptationPoints).toBe(ap0 + 1 + PROGRESSION.firstGuildAP);
    expect(s.ledger.biomassEarned.event).toBe(8);
    // Failure: the colony dormant at the end → no reward, no penalty.
    feeding = false;
    sim.enqueue({ type: 'DemolishMachine', id: 'p' });
    sim.applyPending();
    const b1 = s.biomass;
    const r3 = runEvent('waterBreak');
    expect(r3.success).toBe(false);
    expect(r3.reward).toBe('none');
    expect(s.biomass).toBeGreaterThanOrEqual(b1 - 1e-9);
    expect(b1).toBeGreaterThan(b0);
  });
});

describe('Stage 2 gate (spec §11)', () => {
  function gateWorld() {
    const s = bare();
    s.biomass = 10;
    s.ledger.biomassStart = 10;
    const g = viableColony(s, 'g', 'generalistColony', 'niche');
    const p = viableColony(s, 'p', 'proteinColony');
    return { s, g, p };
  }
  const tick = (s: WorldState, feedP: number) => {
    for (const m of Object.values(s.machines)) if (m.colony) m.colony.feed = m.id === 'p' ? feedP : 1;
    runProgression(s);
    s.time += SIM.dt;
  };

  it('needs two viable guilds held 60 s; a ≤ 1 s flicker is forgiven, a longer break resets', () => {
    const { s } = gateWorld();
    for (let i = 0; i < 40 * 4; i++) tick(s, 1);
    for (let i = 0; i < 3; i++) tick(s, 0.2); // 0.75 s flicker
    expect(s.progress.holds['gate-2']).toBeCloseTo(40, 6);
    for (let i = 0; i < 6; i++) tick(s, 0.2); // now > 1 s broken
    expect(s.progress.holds['gate-2']).toBe(0);
    for (let i = 0; i < 59 * 4; i++) tick(s, 1);
    expect(s.progress.gatesCompleted).not.toContain(2);
    for (let i = 0; i < 4; i++) tick(s, 1);
    expect(s.progress.gatesCompleted).toContain(2);
    expect(s.stage).toBe(3);
    expect(s.progress.openGates).toContain('villus-east');
    const ap = s.adaptationPoints;
    const bio = s.biomass;
    for (let i = 0; i < 40; i++) tick(s, 0);
    expect(s.adaptationPoints).toBe(ap);
    expect(s.biomass).toBe(bio);
    expect(s.ledger.biomassEarned.stipend).toBe(30);
  });

  it('accessibleSites lists only unlocked regions with an authored collector site', () => {
    const s = createNewGame('sites');
    expect(accessibleSites(s)).toEqual(['niche']);
    unlockRegion(s, 'villus');
    expect(accessibleSites(s)).toEqual(['niche', 'villus']);
  });
});

describe('fuzzed Stage 2 networks keep every invariant (spec §18.1)', () => {
  it('random splitters, mergers, recyclers and colonies in both regions never create or lose material', () => {
    for (const seed of ['m2-fuzz-a', 'm2-fuzz-b']) {
      const s = createNewGame(seed);
      s.host.quiet = true;
      s.stage = 2;
      unlockRegion(s, 'villus');
      s.biomass = 2000;
      s.ledger.biomassStart += 2000 - 45;
      const sim = new Simulation(s);
      const rng = new Random(seed);
      const defs = ['splitter', 'merger', 'waterRecycler', 'proteinColony', 'fibreColony', 'generalistColony', 'absorptionNode', 'vacuole', 'relay', 'digester', 'collector'];
      const pads = VILLUS.pads;
      for (let t = 0; t < 4 * 300; t++) {
        if (t % 5 === 0) {
          const ms = Object.values(sim.state.machines);
          const roll = rng.next();
          if (roll < 0.3) {
            const pad = rng.pick(pads);
            const defId = rng.pick(defs);
            const pos: Vec3 = defId === 'collector' ? [...VILLUS.inflowSockets[0]!.position] : [Math.round(rng.range(pad.minX, pad.maxX) * 2) / 2, pad.y, Math.round(rng.range(pad.minZ, pad.maxZ) * 2) / 2];
            sim.enqueue({ type: 'PlaceMachine', defId, position: pos, yaw: rng.int(0, 7) * (Math.PI / 4) });
          } else if (roll < 0.8) {
            const a = rng.pick(ms);
            const b = rng.pick(ms);
            const ao = MACHINES[a.defId]!.ports.filter((p) => p.direction === 'out');
            const bi = MACHINES[b.defId]!.ports.filter((p) => p.direction === 'in');
            if (ao.length && bi.length) sim.enqueue({ type: 'ConnectPorts', source: a.id, sourcePort: rng.pick(ao).id, target: b.id, targetPort: rng.pick(bi).id });
          } else if (roll < 0.88) {
            const sp = ms.filter((m) => m.defId === 'splitter');
            if (sp.length) sim.enqueue({ type: 'SetMachineConfig', id: rng.pick(sp).id, ratio: rng.next(), overflow: rng.chance(0.5) });
          } else if (roll < 0.94) {
            const ls = Object.values(sim.state.links);
            if (ls.length) sim.enqueue({ type: 'RemoveLink', id: rng.pick(ls).id });
          } else {
            sim.enqueue({ type: 'DemolishMachine', id: rng.pick(ms).id });
          }
        }
        sim.tick();
        const r = checkInvariants(sim.state);
        if (!r.ok) throw new Error(`${seed} t=${sim.state.time}: ${r.errors.join('; ')}`);
      }
      expect(Object.values(sim.state.machines).filter((m) => m.region === 'villus' && !m.fixed).length).toBeGreaterThan(5);
    }
  });
});
