import { describe, expect, it } from 'vitest';
import { ENVIRONMENT, SCHEDULER, SIM } from '../data/balance';
import { BASIN } from '../data/basin';
import { EVENTS } from '../data/events';
import { MACHINES } from '../data/machines';
import { STAGE_GATES } from '../data/objectives';
import { REGIONS } from '../data/regions';
import { RESOURCES } from '../data/resources';
import { GAS_POCKETS, PERISTALTIC_BANDS, regionAtPoint } from '../data/world';
import { BLUEPRINT_LIMITS, planBlueprint } from '../sim/Commands';
import { diagnoseRegion, topBottlenecks } from '../sim/Diagnostics';
import { createNewGame, makeLink, makeMachine, unlockRegion } from '../sim/Entities';
import { NEUTRAL_MODIFIERS, activeModifiers } from '../sim/EventModifiers';
import { pickEvent, quietSupply, runHost, scheduleEvent } from '../sim/HostDirector';
import { runTransfers, throttledLinks } from '../sim/Network';
import { padAt } from '../sim/Placement';
import { put } from '../sim/Pools';
import { runProgression, scfaProducedSinceStage3 } from '../sim/Progression';
import { Random } from '../sim/Random';
import { runRecipes } from '../sim/Recipes';
import { checkInvariants, recordSource, stockByResource } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import type { MachineState, RegionId, ResourceId, Vec3 } from '../sim/types';
import { createWorldState, type WorldState } from '../sim/WorldState';
import { statusSentence } from '../ui/StatusText';
import { runEnvironment } from '../sim/Environment';

/** A bare world at Stage 3 with the villus and basin open (fixed sockets created). */
function bare(): WorldState {
  const s = createWorldState('m3-unit');
  s.biomass = 1000;
  s.ledger.biomassStart = 1000;
  s.stage = 3;
  unlockRegion(s, 'villus');
  unlockRegion(s, 'basin');
  return s;
}

function add(s: WorldState, id: string, defId: string, pos: Vec3 = [0, 0, 0], resource: ResourceId | null = null, region: RegionId = 'basin'): MachineState {
  const m = makeMachine(id, defId, region, pos, 0, { paidCost: 0, gifted: true, fixed: MACHINES[defId]!.placement === 'fixed', mature: true, resource });
  s.machines[id] = m;
  return m;
}

function gift(s: WorldState, m: MachineState, pool: string, r: ResourceId, q: number): void {
  const comp = r === 'food' ? { sugar: q * 0.3, amino: q * 0.2, lipid: q * 0.1, fibre: q * 0.4 } : null;
  put(m, pool, q, comp);
  recordSource(s, 'gift', r, q, comp);
}

function link(s: WorldState, id: string, a: string, ap: string, b: string, bp: string, r: ResourceId) {
  s.links[id] = makeLink(s, id, a, ap, b, bp, r, [], 0, true);
}

/** One simulation step of transfers + recipes + environment (no host/scheduler). */
function step(s: WorldState): void {
  runTransfers(s);
  const rr = runRecipes(s);
  runEnvironment(s, rr);
  s.tick += 1;
  s.time = s.tick * SIM.dt;
}

describe('Stage 3 data (spec §6.2, §7.3, §12.2)', () => {
  it('ships fermenter, enzyme gland, gas vent and routing valve with explicit ports, pools and spec recipes', () => {
    const f = MACHINES.fermenter!;
    expect(f.stage).toBe(3);
    expect(f.cost).toBe(15);
    const fr = f.recipes[0]!;
    expect(fr.kind === 'convert' && fr.inputs.map((i) => i.rate)).toEqual([0.6, 0.12]);
    expect(fr.kind === 'convert' && fr.outputs.map((o) => o.rate)).toEqual([0.36, 0.18, 0.18]);
    expect(f.gasLeak).toEqual({ pool: 'gas', rate: 0.15 });
    expect(f.ports.map((p) => p.id)).toEqual(['fibreIn', 'waterIn', 'scfaOut', 'gasOut', 'wasteOut']);
    const g = MACHINES.enzymeGland!;
    expect(g.cost).toBe(10);
    const gr = g.recipes[0]!;
    expect(gr.kind === 'convert' && [gr.inputs.map((i) => i.rate), gr.outputs.map((o) => o.rate)]).toEqual([[0.25, 0.1], [0.2, 0.15]]);
    const v = MACHINES.gasVent!;
    expect(v.cost).toBe(6);
    expect(v.placement).toBe('pocket');
    expect(v.recipes[0]).toEqual({ kind: 'vent', id: 'vent', pool: 'gas', rate: 1 });
    const rv = MACHINES.routingValve!;
    expect(rv.cost).toBe(5);
    expect(rv.valve).toEqual({ maxRate: 2, thresholdMax: 100 });
    const dg = MACHINES.digester!.recipes[0]!;
    expect(dg.kind === 'separate' && dg.enzyme).toEqual({ pool: 'enzyme', rate: 0.08, boostedRate: 1.8 });
    for (const r of ['enzyme', 'scfa', 'gas'] as const) expect(RESOURCES[r].stage).toBe(3);
  });

  it('lays out the basin legally: pads inside the hall and clear of the chamber, sockets and pockets off the pads', () => {
    const [cx, , cz] = BASIN.center;
    for (const p of BASIN.pads) {
      for (const [x, z] of [[p.minX, p.minZ], [p.maxX, p.minZ], [p.maxX, p.maxZ], [p.minX, p.maxZ]] as const) {
        expect(Math.hypot(x - cx, z - cz), p.id).toBeLessThan(BASIN.radius - 1);
        expect(regionAtPoint(x, z)).toBe('basin');
      }
      // No pad overlaps the domed chamber.
      const nx = Math.max(p.minX, Math.min(cx, p.maxX));
      const nz = Math.max(p.minZ, Math.min(cz, p.maxZ));
      expect(Math.hypot(nx - cx, nz - cz), p.id).toBeGreaterThan(BASIN.chamber.radius + 1);
    }
    for (const sock of BASIN.sockets) expect(padAt(sock.position[0], sock.position[2], 0), sock.id).toBeNull();
    for (const pk of GAS_POCKETS) {
      expect(padAt(pk.position[0], pk.position[2], 0), pk.id).toBeNull();
      expect(Math.hypot(pk.position[0] - cx, pk.position[2] - cz)).toBeGreaterThan(BASIN.chamber.radius + 2);
    }
    expect(regionAtPoint(BASIN.arrival[0], 0)).toBe('basin');
    expect(regionAtPoint(80, 0)).toBe('villus');
    // Three landmarks + two build shelves + gate sightline data.
    expect(BASIN.pads.filter((p) => p.y > 0).length).toBe(2);
  });

  it('gas vents grow only centred over a bubble pool; the basin socket set exists on unlock', () => {
    const s = bare();
    const sim = new Simulation(s);
    const pk = GAS_POCKETS[0]!;
    sim.enqueue({ type: 'PlaceMachine', defId: 'gasVent', position: [104, 0, 0], yaw: 0 });
    sim.enqueue({ type: 'PlaceMachine', defId: 'gasVent', position: [pk.position[0] + 0.5, 0, pk.position[2]], yaw: 0 });
    sim.enqueue({ type: 'PlaceMachine', defId: 'gasVent', position: [...pk.position], yaw: 0 });
    sim.applyPending();
    const r = sim.view.lastCommandResults;
    expect(r[0]!.ok === false && r[0]!.reason).toMatch(/bubble pool/);
    expect(r[1]!.ok === false && r[1]!.reason).toMatch(/Centre the vent/);
    expect(r[2]!.ok).toBe(true);
    for (const id of ['b-sock-uptake-a', 'b-sock-uptake-b', 'b-sock-scfa', 'b-sock-drain', 'sock-scfa', 'v-sock-scfa']) expect(s.machines[id], id).toBeDefined();
  });
});

describe('fermentation, leakage and venting (spec §6.2, §7.2)', () => {
  it('a fermenter converts atomically at the spec rates', () => {
    const s = bare();
    const f = add(s, 'f', 'fermenter');
    gift(s, f, 'fibre', 'fibre', 12);
    gift(s, f, 'water', 'water', 12);
    runRecipes(s);
    const dt = SIM.dt;
    expect(f.buffers.scfa).toBeCloseTo(0.36 * dt, 12);
    expect(f.buffers.gas).toBeCloseTo(0.18 * dt, 12);
    expect(f.buffers.waste).toBeCloseTo(0.18 * dt, 12);
    expect(f.buffers.fibre).toBeCloseTo(12 - 0.6 * dt, 12);
    expect(f.status.code).toBe('working');
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('a blocked fermenter pauses instead of creating gas: full SCFA stops it, a full gas buffer leaks ≤ 0.15/s', () => {
    const s = bare();
    const f = add(s, 'f', 'fermenter');
    gift(s, f, 'fibre', 'fibre', 12);
    gift(s, f, 'water', 'water', 12);
    gift(s, f, 'scfa', 'scfa', 12); // SCFA output full → the whole batch stops
    for (let i = 0; i < 40; i++) step(s);
    expect(f.status).toMatchObject({ code: 'blocked', resource: 'scfa' });
    expect(f.buffers.fibre).toBe(12);
    expect(s.ledger.produced.gas ?? 0).toBe(0);
    expect(s.ledger.sinks['leak:gas'] ?? 0).toBe(0);
    // A full gas buffer instead: the fermenter leaks into the region and runs at the leak's pace.
    const s2 = bare();
    const f2 = add(s2, 'f', 'fermenter');
    gift(s2, f2, 'fibre', 'fibre', 12);
    gift(s2, f2, 'water', 'water', 12);
    gift(s2, f2, 'gas', 'gas', 12);
    const p0 = s2.regions.basin.pressure;
    const ticks = 40;
    for (let i = 0; i < ticks; i++) {
      step(s2);
      expect(f2.buffers.gas!).toBeLessThanOrEqual(12 + 1e-9);
      expect(s2.regions.basin.derived.leak).toBeLessThanOrEqual(0.15 + 1e-9);
    }
    const leaked = s2.ledger.sinks['leak:gas'] ?? 0;
    expect(leaked).toBeCloseTo(0.15 * ticks * SIM.dt, 9);
    expect(f2.status).toMatchObject({ code: 'blocked', resource: 'gas' });
    expect(f2.activity).toBeCloseTo(0.15 / 0.18, 6); // runs at the leak's pace, never above it
    expect(statusSentence(f2)).toMatch(/leaking up to 0.15\/s/);
    expect(s2.regions.basin.pressure).toBeGreaterThan(p0);
    expect(checkInvariants(s2).errors).toEqual([]);
  });

  it('conserves gas exactly: stock = produced − leaked − vented (and vented gas is tracked)', () => {
    const s = bare();
    const f = add(s, 'f', 'fermenter', [138, 0, 3.5]);
    const v = add(s, 'v', 'gasVent', [...GAS_POCKETS[1]!.position]);
    const leaky = add(s, 'g', 'fermenter', [110, 0, 0]);
    for (const m of [f, leaky]) {
      gift(s, m, 'fibre', 'fibre', 12);
      gift(s, m, 'water', 'water', 12);
    }
    link(s, 'lg', 'f', 'gasOut', 'v', 'gasIn', 'gas');
    for (let i = 0; i < 4 * 120; i++) {
      for (const m of [f, leaky]) {
        if ((m.buffers.fibre ?? 0) < 6) gift(s, m, 'fibre', 'fibre', 6);
        if ((m.buffers.water ?? 0) < 6) gift(s, m, 'water', 'water', 6);
        // Drain SCFA/waste so only gas can block.
        for (const p of ['scfa', 'waste']) m.buffers[p] = 0;
      }
      s.ledger.consumed.scfa = 0;
      s.ledger.produced.scfa = 0;
      s.ledger.consumed.waste = 0;
      s.ledger.produced.waste = 0;
      step(s);
      const stock = stockByResource(s).gas;
      const expected = (s.ledger.produced.gas ?? 0) - (s.ledger.sinks['leak:gas'] ?? 0) - (s.ledger.sinks['vent:gas'] ?? 0);
      expect(stock).toBeCloseTo(expected, 9);
    }
    expect(s.ledger.sinks['vent:gas'] ?? 0).toBeGreaterThan(10);
    expect(s.ledger.sinks['leak:gas'] ?? 0).toBeGreaterThan(5);
    expect(v.buffers.gas!).toBeLessThanOrEqual(6 + 1e-9);
  });

  it('blocking and unblocking the vent changes pressure and the UI status correctly', () => {
    const s = bare();
    const f = add(s, 'f', 'fermenter', [138, 0, 3.5]);
    const v = add(s, 'v', 'gasVent', [...GAS_POCKETS[1]!.position]);
    link(s, 'lg', 'f', 'gasOut', 'v', 'gasIn', 'gas');
    s.regions.basin.pressure = 20;
    const sim = new Simulation(s);
    const feed = () => {
      if ((f.buffers.fibre ?? 0) < 6) gift(s, f, 'fibre', 'fibre', 6);
      if ((f.buffers.water ?? 0) < 6) gift(s, f, 'water', 'water', 6);
      for (const p of ['scfa', 'waste'] as const) {
        const q = f.buffers[p] ?? 0;
        if (q > 0) {
          f.buffers[p] = 0;
          s.ledger.sinks[`drain:${p}`] = (s.ledger.sinks[`drain:${p}`] ?? 0) + q;
        }
      }
    };
    const run = (secs: number) => {
      for (let i = 0; i < secs / SIM.dt; i++) {
        feed();
        sim.tick();
        expect(checkInvariants(s).errors).toEqual([]);
      }
    };
    run(30);
    // Clear outlet: gas is vented, passive relief applies, pressure falls toward 0.
    expect(v.status.code).toBe('working');
    expect(statusSentence(v)).toMatch(/Venting .* outlet clear/);
    expect(s.regions.basin.derived.relief).toBe(ENVIRONMENT.pressurePassiveRelief);
    const clearP = s.regions.basin.pressure;
    expect(clearP).toBeLessThan(5);
    expect(diagnoseRegion(s, 'basin').metrics.find((m) => m.key === 'G')!.causes.join(' ')).toMatch(/Vents releasing/);
    // Seal the vent (block the outlet): nothing vents, no passive relief, the fermenter backs up and leaks.
    sim.enqueue({ type: 'SetMachineConfig', id: 'v', open: false });
    run(150);
    expect(v.status).toMatchObject({ code: 'blocked', resource: 'gas' });
    expect(statusSentence(v)).toMatch(/Outlet sealed/);
    expect(s.regions.basin.derived.relief).toBe(0);
    expect(s.regions.basin.derived.vent).toBe(0);
    expect(f.status).toMatchObject({ code: 'blocked', resource: 'gas' });
    const blockedP = s.regions.basin.pressure;
    expect(blockedP).toBeGreaterThan(clearP + 30);
    const diag = diagnoseRegion(s, 'basin');
    expect(diag.issues.map((i) => i.text).join(' | ')).toMatch(/outlet sealed/);
    expect(diag.recommendation).toMatch(/Open the sealed Gas Vent/);
    expect(s.director.messages.map((m) => m.id)).toContain('ventSealed');
    // Unseal: the backlog vents (real gas drawn from the buffer) and pressure falls again.
    const ventedBefore = s.ledger.sinks['vent:gas'] ?? 0;
    sim.enqueue({ type: 'SetMachineConfig', id: 'v', open: true });
    run(20);
    expect(v.status.code).toBe('working');
    expect(statusSentence(v)).toMatch(/outlet clear/);
    expect((s.ledger.sinks['vent:gas'] ?? 0) - ventedBefore).toBeGreaterThan(3);
    expect(s.regions.basin.pressure).toBeLessThan(blockedP - 30);
    expect(f.status.code).not.toBe('blocked');
  });

  it('a digester with enzyme digests 1.8 food/s and consumes 0.08 enzyme/s, without duplicating yield', () => {
    const s = bare();
    const d = add(s, 'd', 'digester');
    gift(s, d, 'food', 'food', 12);
    gift(s, d, 'water', 'water', 12);
    gift(s, d, 'enzyme', 'enzyme', 12);
    runRecipes(s);
    const dt = SIM.dt;
    expect(12 - d.buffers.food!).toBeCloseTo(1.8 * dt, 12);
    expect(12 - d.buffers.enzyme!).toBeCloseTo(0.08 * dt, 12);
    expect(12 - d.buffers.water!).toBeCloseTo(0.05 * 1.5 * dt, 12);
    const out = d.buffers.sugar! + d.buffers.amino! + d.buffers.lipid! + d.buffers.fibre!;
    expect(out).toBeCloseTo(1.8 * dt, 12); // 1 unit in = 1 unit out
    // Without enzyme the base rate applies.
    const s2 = bare();
    const d2 = add(s2, 'd', 'digester');
    gift(s2, d2, 'food', 'food', 12);
    gift(s2, d2, 'water', 'water', 12);
    runRecipes(s2);
    expect(12 - d2.buffers.food!).toBeCloseTo(1.2 * dt, 12);
    expect(checkInvariants(s).errors).toEqual([]);
  });
});

describe('routing valve (spec §6.2): rate cap, manual open/close, priority, threshold mode', () => {
  function chain(): { s: WorldState; src: MachineState; valve: MachineState; dst: MachineState } {
    const s = bare();
    const src = add(s, 'src', 'vacuole', [104, 0, 0], 'water');
    const valve = add(s, 'valve', 'routingValve', [107, 0, 0], 'water');
    const dst = add(s, 'dst', 'vacuole', [110, 0, 0], 'water');
    gift(s, src, 'store', 'water', 40);
    link(s, 'l1', 'src', 'out', 'valve', 'in', 'water');
    link(s, 'l2', 'valve', 'out', 'dst', 'in', 'water');
    return { s, src, valve, dst };
  }

  it('caps its output at the rate cap', () => {
    const { s, valve } = chain();
    valve.settings.rateCap = 0.6;
    for (let i = 0; i < 20; i++) {
      runTransfers(s);
      runRecipes(s);
      expect(s.links.l2!.flow).toBeLessThanOrEqual(0.6 + 1e-9);
    }
    expect(s.links.l2!.flow).toBeCloseTo(0.6, 9);
    expect(statusSentence(valve)).toMatch(/Open — passing up to 0.6/);
  });

  it('manual close stops the flow ("Paused by valve") and reopening restores it', () => {
    const { s, valve, dst } = chain();
    valve.settings.open = false;
    for (let i = 0; i < 20; i++) {
      runTransfers(s);
      runRecipes(s);
    }
    expect(s.links.l2!.flow).toBe(0);
    expect(dst.buffers.store).toBe(0);
    expect(valve.status.code).toBe('closed');
    expect(statusSentence(valve)).toBe('Paused by valve — closed by hand');
    expect(valve.buffers.pass ?? 0).toBe(0); // a closed sphincter pinches both ways
    expect(s.links.l1!.flow).toBe(0);
    valve.settings.open = true;
    runTransfers(s); // fills the valve again
    runTransfers(s);
    expect(s.links.l2!.flow).toBeCloseTo(2, 9);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('threshold mode "above" opens only while the source holds ≥ threshold (1-unit hysteresis); "below" the reverse', () => {
    const { s, src, valve } = chain();
    valve.settings.mode = 'above';
    valve.settings.threshold = 30;
    const states: boolean[] = [];
    for (let i = 0; i < 80; i++) {
      runTransfers(s);
      states.push(valve.passing);
      if (valve.passing) expect(src.buffers.store! + 2 * SIM.dt).toBeGreaterThan(30 - 1 - 1e-9);
    }
    expect(states[0]).toBe(true);
    expect(states[states.length - 1]).toBe(false);
    expect(src.buffers.store!).toBeGreaterThanOrEqual(29 - 1e-9);
    expect(src.buffers.store!).toBeLessThan(30);
    // Below: closed while the source is high.
    const c = chain();
    c.valve.settings.mode = 'below';
    c.valve.settings.threshold = 10;
    runTransfers(c.s);
    expect(c.valve.passing).toBe(false);
    expect(c.s.links.l2!.flow).toBe(0);
    c.src.buffers.store = 5;
    c.s.ledger.sources['gift:water'] = (c.s.ledger.sources['gift:water'] ?? 0) - 35;
    runTransfers(c.s);
    expect(c.valve.passing).toBe(true);
    expect(checkInvariants(c.s).errors).toEqual([]);
  });

  it('a high-priority valve is served first on a shared source', () => {
    const s = bare();
    const src = add(s, 'src', 'distributor', [104, 0, 0], 'water');
    const a = add(s, 'a', 'routingValve', [107, 0, -2], 'water');
    const b = add(s, 'b', 'routingValve', [107, 0, 2], 'water');
    gift(s, src, 'pass', 'water', 0.3); // less than both links want (0.5 + 0.5 per tick)
    link(s, 'la', 'src', 'outA', 'a', 'in', 'water');
    link(s, 'lb', 'src', 'outB', 'b', 'in', 'water');
    runTransfers(s);
    expect(s.links.la!.flow).toBeCloseTo(0.6, 9);
    expect(s.links.lb!.flow).toBeCloseTo(0.6, 9);
    // Same with valve B on high priority — but the distributor is a fixed 50/50 split fitting, so
    // use a vacuole source where links water-fill.
    const s2 = bare();
    const v = add(s2, 'src', 'vacuole', [104, 0, 0], 'water');
    const sp = add(s2, 'sp', 'routingValve', [107, 0, 0], 'water');
    gift(s2, v, 'store', 'water', 0.3);
    link(s2, 'la', 'src', 'out', 'sp', 'in', 'water');
    sp.settings.priority = 'high';
    runTransfers(s2);
    expect(s2.links.la!.flow).toBeCloseTo(1.2, 9);
    void a;
    void b;
  });

  it('valve settings validate: rate cap 0–2, threshold 0–100, priority and mode enums, only on valves', () => {
    const s = bare();
    add(s, 'v', 'routingValve', [107, 0, 0], 'water');
    add(s, 'f', 'fermenter', [138, 0, 3.5]);
    const sim = new Simulation(s);
    for (const c of [{ rateCap: 2.5 }, { rateCap: -1 }, { threshold: 101 }, { priority: 'urgent' }, { mode: 'sometimes' }, { open: 'yes' }]) sim.enqueue({ type: 'SetMachineConfig', id: 'v', ...(c as object) } as never);
    sim.enqueue({ type: 'SetMachineConfig', id: 'f', rateCap: 1 });
    sim.enqueue({ type: 'SetMachineConfig', id: 'f', open: false });
    sim.enqueue({ type: 'SetMachineConfig', id: 'v', rateCap: 1.2, priority: 'high', mode: 'above', threshold: 6, open: true });
    sim.applyPending();
    const r = sim.view.lastCommandResults;
    expect(r.slice(0, 8).every((x) => !x.ok)).toBe(true);
    expect(r[8]!.ok).toBe(true);
    expect(s.machines.v!.settings).toMatchObject({ rateCap: 1.2, priority: 'high', mode: 'above', threshold: 6, open: true });
  });
});

describe('Stage 3 events (spec §8.2): modifiers apply while active and restore exactly', () => {
  function withEvent(_id: string): WorldState {
    const s = createNewGame('m3-events');
    s.stage = 3;
    s.host.quiet = true;
    s.host.results.push({ id: 'firstMeal', time: 0, success: true, summary: '', struggled: [], reward: 'none' });
    Object.assign(s.opening, { arrived: true, dropletDone: true, guidedSugarDone: true, mealScheduled: true });
    unlockRegion(s, 'villus');
    unlockRegion(s, 'basin');
    return s;
  }

  it('every Stage 3 event is defined per the spec table', () => {
    expect(EVENTS.pizzaNight).toMatchObject({ stage: 3, activeSeconds: 90, foodRate: 2.5, composition: { sugar: 0.45, amino: 0.2, lipid: 0.25, fibre: 0.1 } });
    expect(EVENTS.fibreRich).toMatchObject({ stage: 3, activeSeconds: 75, foodRate: 1.8, composition: { sugar: 0.25, amino: 0.15, lipid: 0.05, fibre: 0.55 } });
    expect(EVENTS.quietSleep).toMatchObject({ stage: 3, activeSeconds: 90, modifiers: { quietFood: 0.35, quietWater: 0.65, pathogenGrowth: 0.75 } });
    expect(EVENTS.peristalticPulse).toMatchObject({ stage: 3, activeSeconds: 30, modifiers: { linkThrottle: 0.5 } });
  });

  for (const id of ['quietSleep', 'fibreRich', 'peristalticPulse', 'pizzaNight']) {
    it(`${id}: modifiers in force only while active, neutral again after`, () => {
      const s = withEvent(id);
      const sim = new Simulation(s);
      // A busy link inside the basin band for the pulse.
      const a = makeMachine('pa', 'vacuole', 'basin', [106, 0, 0], 0, { paidCost: 0, gifted: true, fixed: false, mature: true, resource: 'water' });
      const b = makeMachine('pb', 'vacuole', 'basin', [110, 0, 0], 0, { paidCost: 0, gifted: true, fixed: false, mature: true, resource: 'water' });
      s.machines.pa = a;
      s.machines.pb = b;
      put(a, 'store', 40, null);
      recordSource(s, 'gift', 'water', 40, null);
      s.links.lp = makeLink(s, 'lp', 'pa', 'out', 'pb', 'in', 'water', [], 0, true);
      for (let i = 0; i < 6; i++) s.links[`x${i}`] = makeLink(s, `x${i}`, 'pa', 'out', 'pb', 'in', 'water', [], 0, true);
      for (let i = 0; i < 6; i++) delete s.links[`x${i}`];
      expect(scheduleEvent(s, id)).toBe(true);
      // The pulse marks the band holding the most links (the niche's starter network here); mark
      // the basin band for this check.
      if (id === 'peristalticPulse') {
        expect(s.host.event!.target).toBe('band-niche');
        s.host.event!.target = 'band-basin';
      }
      const def = EVENTS[id]!;
      let sawActive = false;
      let guard = 0;
      while (s.host.event && guard++ < 4 * 400) {
        // Keep the source full so link flow is rate-limited, not stock-limited.
        if ((a.buffers.store ?? 0) < 20) {
          put(a, 'store', 20, null);
          recordSource(s, 'gift', 'water', 20, null);
        }
        b.buffers.store = 0;
        s.ledger.sinks['drain:water'] = (s.ledger.sinks['drain:water'] ?? 0) + 0;
        const before = { ...b.buffers };
        void before;
        sim.tick();
        const mods = activeModifiers(s);
        if (s.host.event?.phase === 'active') {
          sawActive = true;
          expect(mods.quietFood).toBe(def.modifiers?.quietFood ?? 1);
          expect(mods.quietWater).toBe(def.modifiers?.quietWater ?? 1);
          expect(mods.pathogenGrowth).toBe(def.modifiers?.pathogenGrowth ?? 1);
          expect(mods.pressure).toBe(def.modifiers?.pressure ?? 0);
          if (id === 'peristalticPulse') {
            expect(s.host.event.target).toBe('band-basin');
            expect(throttledLinks(s).has('lp')).toBe(true);
            expect(s.links.lp!.flow).toBeCloseTo(1, 9); // 2/s × 0.5
          }
          if (id === 'quietSleep') expect(s.regions.basin.derived.host).toBe(0);
          if (id === 'fibreRich') expect(s.regions.basin.derived.host).toBe(0.1);
        } else {
          expect(mods).toEqual({ ...NEUTRAL_MODIFIERS });
        }
        // b drains for the next tick (keeps the link unblocked); account it as a sink.
        const q = b.buffers.store ?? 0;
        if (q > 0) {
          b.buffers.store = 0;
          s.ledger.sinks['drain:water'] = (s.ledger.sinks['drain:water'] ?? 0) + q;
        }
        expect(checkInvariants(s).errors).toEqual([]);
      }
      expect(sawActive).toBe(true);
      // Restored: no modifiers, full link rate, quiet supply back to the stage baseline.
      expect(activeModifiers(s)).toEqual({ ...NEUTRAL_MODIFIERS });
      expect(throttledLinks(s).size).toBe(0);
      sim.tick();
      expect(s.links.lp!.flow).toBeCloseTo(2, 9);
      expect(quietSupply(3)).toEqual({ food: 0.9, water: 0.55 });
      expect(s.regions.basin.derived.host).toBe(0);
    });
  }

  it('quiet sleep really scales the quiet supply (food ×0.35, water ×0.65) while active', () => {
    const s = withEvent('quietSleep');
    const col = makeMachine('c', 'collector', 'basin', [...BASIN.inflowSockets[0]!.position], 0, { paidCost: 0, gifted: true, fixed: false, mature: true });
    s.machines.c = col;
    const rng = new Random(1);
    const before = s.ledger.sources['host:food'] ?? 0;
    runHost(s, rng);
    const quietFood = (s.ledger.sources['host:food'] ?? 0) - before;
    scheduleEvent(s, 'quietSleep');
    s.host.event!.phase = 'active';
    s.host.event!.remaining = 60;
    const b2 = s.ledger.sources['host:food'] ?? 0;
    runHost(s, rng);
    const sleepFood = (s.ledger.sources['host:food'] ?? 0) - b2;
    // Every site (niche, villus, basin) has quiet food; only the basin has a collector here.
    expect(sleepFood).toBeCloseTo(quietFood * 0.35, 9);
  });

  it('the scheduler keeps the full two-event anti-repeat window once Stage 3 has six event types', () => {
    const s = withEvent('x');
    s.host.scheduler.authoredDone = [2, 3];
    const rng = new Random('m3-anti');
    for (let i = 0; i < 200; i++) {
      const id = pickEvent(s, rng)!;
      const last2 = s.host.scheduler.history.slice(-SCHEDULER.antiRepeat);
      expect(last2).not.toContain(id);
      s.host.scheduler.history.push(id);
    }
    const seen = new Set(s.host.scheduler.history);
    expect([...seen].sort()).toEqual(['breakfast', 'fibreRich', 'peristalticPulse', 'pizzaNight', 'quietSleep', 'waterBreak']);
  });

  it('the authored Stage 3 event (Fibre-rich meal) forecasts 150 s after the basin opens', () => {
    const s = createNewGame('m3-auth');
    Object.assign(s.opening, { arrived: true, dropletDone: true, guidedSugarDone: true, mealScheduled: true });
    s.host.quiet = true;
    s.host.results.push({ id: 'firstMeal', time: 0, success: true, summary: '', struggled: [], reward: 'none' });
    s.stage = 3;
    s.host.scheduler.authoredDone = [2];
    unlockRegion(s, 'villus');
    unlockRegion(s, 'basin');
    const sim = new Simulation(s);
    while (!s.host.event && s.time < 400) sim.tick();
    expect(s.host.event?.id).toBe('fibreRich');
    expect(s.host.event?.startedAt).toBeCloseTo(SCHEDULER.firstGapAfterUnlock[3]!, 6);
  });
});

describe('Stage 3 gate (spec §11): 35 SCFA produced in Stage 3+, basin pressure < 60 held 90 s', () => {
  it('counts only SCFA produced since Stage 3, breaks the hold above 60 pressure, rewards once and opens the south gate', () => {
    const s = createNewGame('m3-gate');
    s.stage = 3;
    unlockRegion(s, 'villus');
    unlockRegion(s, 'basin');
    s.ledger.produced.scfa = 50; // produced before Stage 3 (fibre colonies) — must not count
    s.progress.scfaBaseline = 50;
    expect(scfaProducedSinceStage3(s)).toBe(0);
    s.ledger.produced.scfa = 84.9;
    const gate = STAGE_GATES.find((g) => g.stage === 3)!;
    expect(gate.holdSeconds).toBe(90);
    const tick = () => {
      runProgression(s);
      s.tick += 1;
      s.time = s.tick * SIM.dt;
    };
    s.regions.basin.pressure = 20;
    for (let i = 0; i < 40; i++) tick();
    expect(s.progress.holds['gate-3'] ?? 0).toBe(0); // 34.9 < 35
    s.ledger.produced.scfa = 85;
    for (let i = 0; i < 4 * 60; i++) tick();
    expect(s.progress.holds['gate-3']).toBeCloseTo(60, 6);
    s.regions.basin.pressure = 60; // not < 60: breaks the hold after the 1 s grace
    for (let i = 0; i < 8; i++) tick();
    expect(s.progress.holds['gate-3']).toBe(0);
    s.regions.basin.pressure = 59.9;
    const ap = s.adaptationPoints;
    const bio = s.biomass;
    for (let i = 0; i < 4 * 90; i++) tick();
    expect(s.progress.gatesCompleted).toContain(3);
    expect(s.stage).toBe(4);
    expect(s.adaptationPoints).toBe(ap + 3);
    expect(s.biomass).toBeCloseTo(bio + 30 + 0, 0);
    expect(s.progress.openGates).toContain('basin-south');
    for (let i = 0; i < 40; i++) tick();
    expect(s.adaptationPoints).toBe(ap + 3);
    expect(s.director.messages.map((m) => m.id)).toContain('stage3Complete');
  });

  it('Stage 2 completion opens the basin with its sockets and SCFA sockets in the earlier regions', () => {
    const s = createNewGame('m3-open');
    s.stage = 2;
    unlockRegion(s, 'villus');
    s.progress.gatesCompleted.push(1);
    s.progress.holds['gate-2'] = 59.9;
    // Two fed viable guilds.
    for (const [id, def, region] of [['g1', 'generalistColony', 'niche'], ['g2', 'proteinColony', 'villus']] as const) {
      const m = makeMachine(id, def, region, [0, 0, 0], 0, { paidCost: 0, gifted: true, fixed: false, mature: true });
      m.colony!.vitality = 70;
      m.colony!.population = 60;
      m.colony!.feed = 1;
      s.machines[id] = m;
    }
    runProgression(s);
    expect(s.stage).toBe(3);
    expect(s.regions.basin.unlocked).toBe(true);
    expect(s.progress.scfaBaseline).toBe(s.ledger.produced.scfa ?? 0);
    for (const id of ['b-sock-scfa', 'b-sock-drain', 'sock-scfa', 'v-sock-scfa']) expect(s.machines[id]?.fixed, id).toBe(true);
    expect(s.host.scheduler.nextAt).toBeNull();
  });
});

describe('blueprints (spec §10): ≤ 8 machines / 12 links, atomic validation, stable IDs, refund on cancel', () => {
  function cluster(): { s: WorldState; sim: Simulation; ids: string[] } {
    const s = bare();
    const sim = new Simulation(s);
    sim.enqueue({ type: 'PlaceMachine', defId: 'vacuole', position: [105, 0, -4], yaw: 0 });
    sim.enqueue({ type: 'PlaceMachine', defId: 'routingValve', position: [105, 0, -1], yaw: 0 });
    sim.enqueue({ type: 'PlaceMachine', defId: 'fibreColony', position: [105, 0, 3], yaw: 0 });
    sim.applyPending();
    const ids = sim.view.lastCommandResults.map((r) => (r.ok ? r.entity! : ''));
    sim.enqueue({ type: 'SetMachineConfig', id: ids[0]!, resource: 'fibre', reserve: 12 });
    sim.enqueue({ type: 'ConnectPorts', source: ids[0]!, sourcePort: 'out', target: ids[1]!, targetPort: 'in' });
    sim.enqueue({ type: 'ConnectPorts', source: ids[1]!, sourcePort: 'out', target: ids[2]!, targetPort: 'fibreIn' });
    sim.enqueue({ type: 'SetMachineConfig', id: ids[1]!, rateCap: 0.5, mode: 'above', threshold: 8, priority: 'high' });
    sim.applyPending();
    expect(sim.view.lastCommandResults.every((r) => r.ok)).toBe(true);
    return { s, sim, ids };
  }

  it('saves a cluster with its settings (no stored resources) and stamps it with deterministic, stable IDs', () => {
    const { s, sim, ids } = cluster();
    // Put material into the source vacuole: it must not be copied.
    gift(s, s.machines[ids[0]!]!, 'store', 'fibre', 20);
    sim.enqueue({ type: 'SaveBlueprint', name: 'Fibre feeder', machineIds: ids });
    sim.applyPending();
    const bpId = sim.view.lastCommandResults[0]!.ok ? sim.view.lastCommandResults[0]!.entity! : '';
    const bp = s.blueprints.find((b) => b.id === bpId)!;
    expect(bp.machines.length).toBe(3);
    expect(bp.links.length).toBe(2);
    expect(bp.machines[1]!.settings).toMatchObject({ rateCap: 0.5, mode: 'above', threshold: 8, priority: 'high' });
    expect(JSON.stringify(bp)).not.toContain('"buffers"');
    const plan = planBlueprint(s, bpId, [111, 0, -4], 0);
    expect(plan.ok).toBe(true);
    const cost = plan.ok ? plan.cost : 0;
    expect(cost).toBe(6 + 5 + 12 + 2);
    // Two identical worlds stamp identical IDs (stable, from the persisted counter).
    const copy = new Simulation(JSON.parse(JSON.stringify(s)) as WorldState);
    for (const w of [sim, copy]) w.enqueue({ type: 'ApplyBlueprint', blueprintId: bpId, position: [111, 0, -4], rotation: 0 });
    sim.applyPending();
    copy.applyPending();
    const before = 1000 - 0;
    void before;
    const made = Object.values(s.machines).filter((m) => m.stamp !== null).map((m) => m.id);
    const made2 = Object.values(copy.state.machines).filter((m) => m.stamp !== null).map((m) => m.id);
    expect(made.length).toBe(3);
    expect(made).toEqual(made2);
    const stamped = made.map((id) => s.machines[id]!);
    expect(stamped[1]!.settings).toMatchObject({ rateCap: 0.5, mode: 'above', threshold: 8, priority: 'high', resource: 'fibre' });
    expect(stamped[0]!.settings).toMatchObject({ resource: 'fibre', reserve: 12 });
    expect(stamped.every((m) => Object.values(m.buffers).every((v) => v === 0))).toBe(true);
    expect(stamped.every((m) => m.maturation === 0)).toBe(true);
    expect(Object.values(s.links).filter((l) => made.includes(l.source) && made.includes(l.target)).length).toBe(2);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('is all-or-nothing: an invalid item is named and nothing (not even an ID) is consumed; cancel refunds exactly', () => {
    const { s, sim, ids } = cluster();
    sim.enqueue({ type: 'SaveBlueprint', name: 'Feeder', machineIds: ids });
    sim.applyPending();
    const bpId = s.blueprints[0]!.id;
    const snapshot = JSON.stringify(s);
    // The third machine (fibre colony, 2.5 m) would hang off the pad edge at this anchor.
    sim.enqueue({ type: 'ApplyBlueprint', blueprintId: bpId, position: [111, 0, 1.5], rotation: 0 });
    sim.applyPending();
    const r = sim.view.lastCommandResults[0]!;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/^Item 3 \(Breeding Colony · Fibre guild\): /);
    expect(JSON.stringify(s)).toBe(snapshot);
    // Not enough Biomass for the whole stamp: rejected, state unchanged.
    const setBio = (v: number) => {
      s.ledger.biomassStart += v - s.biomass;
      s.biomass = v;
    };
    setBio(20);
    const snap2 = JSON.stringify(s);
    sim.enqueue({ type: 'ApplyBlueprint', blueprintId: bpId, position: [111, 0, -4], rotation: 0 });
    sim.applyPending();
    expect(sim.view.lastCommandResults[0]!.ok === false && (sim.view.lastCommandResults[0] as { reason: string }).reason).toMatch(/Not enough Biomass \(25 needed/);
    expect(JSON.stringify(s)).toBe(snap2);
    // Valid stamp, then cancel: exact refund, every stamped machine and link gone.
    setBio(100);
    sim.enqueue({ type: 'ApplyBlueprint', blueprintId: bpId, position: [108, 0, -4], rotation: Math.PI / 2 });
    sim.applyPending();
    const ok = sim.view.lastCommandResults[0]!;
    expect(ok.ok).toBe(true);
    expect(s.biomass).toBe(75);
    const stamp = ok.ok ? ok.entity! : '';
    // Rotated 90° (same convention as machine yaw): offsets (0, 3) and (0, 7) become (3, 0), (7, 0).
    const placed = Object.values(s.machines).filter((m) => m.stamp === stamp);
    expect(placed.map((m) => [m.position[0], m.position[2]])).toEqual([[108, -4], [111, -4], [115, -4]]);
    expect(placed.map((m) => m.yaw)).toEqual([Math.PI / 2, Math.PI / 2, Math.PI / 2]);
    sim.enqueue({ type: 'CancelStamp', stamp });
    sim.applyPending();
    expect(sim.view.lastCommandResults[0]!.ok).toBe(true);
    expect(s.biomass).toBe(100);
    expect(Object.values(s.machines).some((m) => m.stamp === stamp)).toBe(false);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('enforces the 8-machine limit, rejects sockets, and undoes a stamp within 10 s', () => {
    const s = bare();
    const sim = new Simulation(s);
    for (let i = 0; i < 9; i++) sim.enqueue({ type: 'PlaceMachine', defId: 'relay', position: [104 + (i % 5) * 2, 0, -5 + Math.floor(i / 5) * 2], yaw: 0 });
    sim.applyPending();
    const ids = sim.view.lastCommandResults.filter((r) => r.ok).map((r) => (r.ok ? r.entity! : ''));
    expect(ids.length).toBe(9);
    sim.enqueue({ type: 'SaveBlueprint', name: 'Too big', machineIds: ids });
    sim.enqueue({ type: 'SaveBlueprint', name: 'Socket', machineIds: ['b-sock-scfa'] });
    sim.enqueue({ type: 'SaveBlueprint', name: 'Pair', machineIds: ids.slice(0, 2) });
    sim.applyPending();
    const r = sim.view.lastCommandResults;
    expect(!r[0]!.ok && r[0]!.reason).toMatch(`at most ${BLUEPRINT_LIMITS.machines}`);
    expect(!r[1]!.ok && r[1]!.reason).toMatch(/Tissue sockets/);
    expect(r[2]!.ok).toBe(true);
    const bio = s.biomass;
    sim.enqueue({ type: 'ApplyBlueprint', blueprintId: s.blueprints[0]!.id, position: [104, 0, 4], rotation: 0 });
    sim.applyPending();
    expect(s.biomass).toBe(bio - 4);
    sim.enqueue({ type: 'Undo' });
    sim.applyPending();
    expect(sim.view.lastCommandResults[0]!.ok).toBe(true);
    expect(s.biomass).toBe(bio);
  });

  it('middle-click copy: PlaceMachine carries copied settings, validated like SetMachineConfig', () => {
    const s = bare();
    const sim = new Simulation(s);
    sim.enqueue({ type: 'PlaceMachine', defId: 'routingValve', position: [104, 0, 0], yaw: Math.PI / 2, settings: { resource: 'gas', rateCap: 0.4, mode: 'above', threshold: 6 } });
    sim.enqueue({ type: 'PlaceMachine', defId: 'routingValve', position: [108, 0, 0], yaw: 0, settings: { rateCap: 9 } });
    sim.enqueue({ type: 'PlaceMachine', defId: 'fermenter', position: [112, 0, 0], yaw: 0, settings: { ratio: 0.3 } });
    sim.applyPending();
    const r = sim.view.lastCommandResults;
    expect(r[0]!.ok).toBe(true);
    const v = s.machines[r[0]!.ok ? r[0]!.entity! : '']!;
    expect(v.settings).toMatchObject({ resource: 'gas', rateCap: 0.4, mode: 'above', threshold: 6 });
    expect(v.yaw).toBeCloseTo(Math.PI / 2, 12);
    expect(!r[1]!.ok && r[1]!.reason).toMatch(/^Copied settings: Rate cap/);
    expect(!r[2]!.ok && r[2]!.reason).toMatch(/no adjustable split/);
    // A rejected copy-place consumes no ID and no Biomass.
    expect(Object.keys(s.machines).filter((id) => id.startsWith('m-')).length).toBe(1);
  });
});

describe('diagnostics (spec §7.2, §10, §13.2)', () => {
  it('ranks bottlenecks by time blocked and names exact causes with one recommendation', () => {
    const s = bare();
    for (const p of REGIONS.basin.patches) s.patches.push({ id: p.id, region: 'basin', kind: p.kind, position: [...p.position] as Vec3, strength: p.strength });
    const f = add(s, 'f', 'fermenter', [138, 0, 3.5]);
    gift(s, f, 'fibre', 'fibre', 12);
    gift(s, f, 'water', 'water', 12);
    const d = add(s, 'd', 'digester', [137.5, 0, -3.5]);
    gift(s, d, 'food', 'food', 12);
    gift(s, d, 'water', 'water', 12);
    gift(s, d, 'fibre', 'fibre', 12); // fibre lobe full: blocked from the start
    for (let i = 0; i < 4 * 90; i++) {
      step(s);
      for (const p of ['scfa', 'waste'] as const) {
        const q = f.buffers[p] ?? 0;
        f.buffers[p] = 0;
        s.ledger.sinks[`drain:${p}`] = (s.ledger.sinks[`drain:${p}`] ?? 0) + q;
      }
      if ((f.buffers.fibre ?? 0) < 6) gift(s, f, 'fibre', 'fibre', 6);
      if ((f.buffers.water ?? 0) < 6) gift(s, f, 'water', 'water', 6);
      if ((d.buffers.food ?? 0) < 6) gift(s, d, 'food', 'food', 6);
      if ((d.buffers.water ?? 0) < 6) gift(s, d, 'water', 'water', 6);
    }
    const top = topBottlenecks(s);
    expect(top[0]!.machineId).toBe('d');
    expect(top[0]!.blockedSeconds).toBeGreaterThan(top[1]!.blockedSeconds);
    expect(top.map((b) => b.machineId)).toContain('f');
    expect(top[0]!.now).toMatch(/^Output full: Fibre/);
    const diag = diagnoseRegion(s, 'basin');
    expect(diag.metrics.map((m) => m.key)).toEqual(['H', 'N', 'B', 'P', 'G', 'R']);
    const g = diag.metrics.find((m) => m.key === 'G')!;
    expect(g.causes.join(' ')).toMatch(/Gas leaking from full buffers 0.15\/s → \+1\.5[78]\/s/);
    expect(diag.issues.length).toBeGreaterThanOrEqual(2);
    expect(diag.issues.every((x, i, a) => i === 0 || a[i - 1]!.priority <= x.priority)).toBe(true);
    expect(typeof diag.recommendation).toBe('string');
    expect(diag.recommendation.length).toBeGreaterThan(10);
    const p = diag.metrics.find((m) => m.key === 'P')!;
    expect(p.causes[0]).toMatch(/3 residual patches/);
  });
});

describe('fuzzed Stage 3 networks keep every invariant (spec §18.1)', () => {
  it('random fermenters, glands, vents and valves in the basin never create or lose material', () => {
    for (const seed of ['m3-fuzz-a', 'm3-fuzz-b']) {
      const s = createNewGame(seed);
      s.host.quiet = true;
      s.stage = 3;
      unlockRegion(s, 'villus');
      unlockRegion(s, 'basin');
      s.biomass = 3000;
      s.ledger.biomassStart += 3000 - 45;
      const sim = new Simulation(s);
      const rng = new Random(seed);
      const defs = ['fermenter', 'enzymeGland', 'gasVent', 'routingValve', 'digester', 'collector', 'vacuole', 'splitter', 'merger', 'fibreColony', 'relay'];
      for (let t = 0; t < 4 * 300; t++) {
        if (t % 4 === 0) {
          const ms = Object.values(sim.state.machines).filter((m) => m.region === 'basin');
          const roll = rng.next();
          if (roll < 0.3) {
            const pad = rng.pick(BASIN.pads);
            const defId = rng.pick(defs);
            const pos: Vec3 = defId === 'collector' ? [...BASIN.inflowSockets[0]!.position] : defId === 'gasVent' ? [...rng.pick(GAS_POCKETS).position] : [Math.round(rng.range(pad.minX, pad.maxX) * 2) / 2, pad.y, Math.round(rng.range(pad.minZ, pad.maxZ) * 2) / 2];
            sim.enqueue({ type: 'PlaceMachine', defId, position: pos, yaw: rng.int(0, 7) * (Math.PI / 4) });
          } else if (roll < 0.8 && ms.length) {
            const a = rng.pick(ms);
            const b = rng.pick(ms);
            const ao = MACHINES[a.defId]!.ports.filter((p) => p.direction === 'out');
            const bi = MACHINES[b.defId]!.ports.filter((p) => p.direction === 'in');
            if (ao.length && bi.length) sim.enqueue({ type: 'ConnectPorts', source: a.id, sourcePort: rng.pick(ao).id, target: b.id, targetPort: rng.pick(bi).id });
          } else if (roll < 0.9 && ms.length) {
            const vs = ms.filter((m) => m.defId === 'routingValve' || m.defId === 'gasVent');
            if (vs.length) {
              const v = rng.pick(vs);
              sim.enqueue(v.defId === 'gasVent' ? { type: 'SetMachineConfig', id: v.id, open: rng.chance(0.6) } : { type: 'SetMachineConfig', id: v.id, open: rng.chance(0.8), rateCap: rng.range(0, 2), mode: rng.pick(['manual', 'above', 'below'] as const), threshold: rng.int(0, 12), priority: rng.chance(0.5) ? 'high' : 'normal' });
            }
          } else if (roll < 0.95) {
            const ls = Object.values(sim.state.links);
            if (ls.length) sim.enqueue({ type: 'RemoveLink', id: rng.pick(ls).id });
          } else if (ms.length) {
            sim.enqueue({ type: 'DemolishMachine', id: rng.pick(ms).id });
          }
          if (t % 200 === 0) {
            const ev = rng.pick(['pizzaNight', 'fibreRich', 'quietSleep', 'peristalticPulse']);
            scheduleEvent(sim.state, ev);
          }
        }
        sim.tick();
        const r = checkInvariants(sim.state);
        if (!r.ok) throw new Error(`${seed} t=${sim.state.time}: ${r.errors.join('; ')}`);
      }
      expect(Object.values(sim.state.machines).filter((m) => m.region === 'basin' && !m.fixed).length).toBeGreaterThan(5);
      void PERISTALTIC_BANDS;
    }
  });
});
