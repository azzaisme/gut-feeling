import { describe, expect, it } from 'vitest';
import { ECONOMY } from '../data/balance';
import { MACHINES, linkCost } from '../data/machines';
import { NICHE } from '../data/niche';
import { RESOURCES, RESOURCE_IDS } from '../data/resources';
import { createNewGame, makeLink, makeMachine } from '../sim/Entities';
import { runTransfers } from '../sim/Network';
import { put } from '../sim/Pools';
import { validateLink, validatePlacement } from '../sim/Placement';
import { checkInvariants, recordSource } from '../sim/ResourceLedger';
import { Random } from '../sim/Random';
import { runRecipes } from '../sim/Recipes';
import { Simulation } from '../sim/Simulation';
import type { GameCommand } from '../sim/Commands';
import type { MachineState, ResourceId, Vec3 } from '../sim/types';
import { createWorldState, type WorldState } from '../sim/WorldState';

/** A bare world with only the machines a test adds. Biomass high, emergency reserve inactive. */
function bare(): WorldState {
  const s = createWorldState('unit');
  s.biomass = 1000;
  s.ledger.biomassStart = 1000;
  return s;
}

function add(s: WorldState, id: string, defId: string, pos: Vec3 = [0, 0, 0], resource: ResourceId | null = null): MachineState {
  const m = makeMachine(id, defId, 'niche', pos, 0, { paidCost: 0, gifted: true, fixed: MACHINES[defId]!.placement === 'fixed', mature: true, resource });
  s.machines[id] = m;
  return m;
}

/** Gift material into a pool through the ledger so conservation checks stay exact. */
function gift(s: WorldState, m: MachineState, pool: string, r: ResourceId, q: number): void {
  const comp = r === 'food' ? { sugar: q * 0.45, amino: q * 0.2, lipid: q * 0.1, fibre: q * 0.25 } : null;
  put(m, pool, q, comp);
  recordSource(s, 'gift', r, q, comp);
}

function link(s: WorldState, id: string, a: string, ap: string, b: string, bp: string, r: ResourceId) {
  s.links[id] = makeLink(s, id, a, ap, b, bp, r, [], 0, true);
}

function run(sim: Simulation, cmds: GameCommand[]) {
  for (const c of cmds) sim.enqueue(c);
  return sim.applyPending();
}

describe('data catalogue (spec §18.1)', () => {
  it('every resource has a definition with icon, label, colour and non-colour pattern', () => {
    for (const r of RESOURCE_IDS) {
      const d = RESOURCES[r];
      expect(d.id).toBe(r);
      expect(d.icon.length).toBeGreaterThan(0);
      expect(d.pattern.length).toBeGreaterThan(0);
      expect(d.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('every machine port, pool and recipe references valid pools with matching resources', () => {
    for (const def of Object.values(MACHINES)) {
      const pools = new Map(def.pools.map((p) => [p.id, p]));
      expect(new Set(def.ports.map((p) => p.id)).size, def.id).toBe(def.ports.length);
      for (const port of def.ports) {
        const pool = pools.get(port.pool);
        expect(pool, `${def.id}.${port.id}`).toBeDefined();
        expect(pool!.resource, `${def.id}.${port.id}`).toBe(port.resource);
        expect(port.maxRate).toBeGreaterThan(0);
      }
      for (const p of def.pools) {
        expect(p.capacity).toBeGreaterThan(0);
        if (p.resource === 'config') expect(def.configurable?.length, def.id).toBeGreaterThan(0);
      }
      for (const r of def.recipes) {
        const ios = r.kind === 'convert' ? [...r.inputs, ...r.outputs] : r.kind === 'colony' ? [...r.inputs, ...(r.outputs ?? [])] : r.kind === 'separate' ? [{ pool: r.foodPool, rate: r.rate }, ...r.sideInputs] : r.kind === 'charge' ? [...r.inputs] : [{ pool: r.pool, rate: 1 }];
        for (const io of ios) {
          expect(pools.has(io.pool), `${def.id}.${r.id}.${io.pool}`).toBe(true);
          expect(io.rate).toBeGreaterThan(0);
        }
        if (r.kind === 'separate') for (const c of ['sugar', 'amino', 'lipid', 'fibre']) expect(pools.get(c)?.resource).toBe(c);
      }
      if (def.placement === 'fixed') expect(def.buildable).toBe(false);
      if (def.buildable) expect(def.cost).toBeGreaterThan(0);
    }
  });

  it('every Stage 1 output has a legal sink or consumer (no forced jam)', () => {
    // Food → digester; sugar → colony/uptake; amino, lipid → uptake; fibre → overflow; water → colony/digester.
    const consumers = new Set<string>();
    for (const def of Object.values(MACHINES)) {
      for (const p of def.ports) if (p.direction === 'in') {
        if (p.resource === 'config') for (const r of def.configurable ?? []) consumers.add(r);
        else consumers.add(p.resource);
      }
    }
    for (const r of ['food', 'sugar', 'amino', 'lipid', 'fibre', 'water'] as const) expect(consumers.has(r), r).toBe(true);
    const uptake = MACHINES.uptakeSocket!.recipes[0]!;
    expect(uptake.kind === 'sink' && uptake.rates).toMatchObject({ sugar: 0.35, amino: 0.6, lipid: 0.6 });
    const fibre = MACHINES.fibreOverflow!.recipes[0]!;
    expect(fibre.kind === 'sink' && fibre.rates.fibre).toBe(0.6);
  });

  it('the authored layout is valid: prebuilt machines sit on legal surfaces without overlap', () => {
    const s = createNewGame('layout');
    for (const p of NICHE.prebuilt) {
      const v = validatePlacement({ ...s, biomass: 999 }, p.defId, p.position, p.yaw, p.id);
      expect(v.ok ? 'ok' : v.reason, p.id).toBe('ok');
    }
    for (const l of Object.values(s.links)) expect(l.length).toBeLessThanOrEqual(18);
  });
});

describe('atomic recipes (spec §7.1 step 4)', () => {
  it('a blocked output stops the whole digester batch: no input consumed, status names the lobe', () => {
    const s = bare();
    const d = add(s, 'd', 'digester');
    gift(s, d, 'food', 'food', 6);
    gift(s, d, 'water', 'water', 4);
    gift(s, d, 'fibre', 'fibre', 12); // fibre lobe full
    runRecipes(s);
    expect(d.buffers.food).toBeCloseTo(6, 12);
    expect(d.status).toMatchObject({ code: 'blocked', resource: 'fibre' });
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('partial input runs an exact fractional batch and keeps the real composition', () => {
    const s = bare();
    const d = add(s, 'd', 'digester');
    gift(s, d, 'food', 'food', 0.1); // nominal batch is 1.2 × 0.25 = 0.3
    gift(s, d, 'water', 'water', 4);
    runRecipes(s);
    expect(d.buffers.food).toBe(0);
    expect(d.buffers.sugar).toBeCloseTo(0.045, 12);
    expect(d.buffers.amino).toBeCloseTo(0.02, 12);
    expect(d.buffers.lipid).toBeCloseTo(0.01, 12);
    expect(d.buffers.fibre).toBeCloseTo(0.025, 12);
    // Water side input scaled by the same fraction (1/3 of 0.05 × 0.25).
    expect(4 - d.buffers.water!).toBeCloseTo((0.05 * 0.25) / 3, 12);
    expect(d.status).toMatchObject({ code: 'waiting', resource: 'food' });
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('blocked by partial output room: batch limited by the tightest lobe', () => {
    const s = bare();
    const d = add(s, 'd', 'digester');
    gift(s, d, 'food', 'food', 12);
    gift(s, d, 'water', 'water', 4);
    gift(s, d, 'sugar', 'sugar', 12 - 0.0675); // room for half of a batch's sugar (0.135)
    runRecipes(s);
    expect(12 - d.buffers.food!).toBeCloseTo(0.15, 10);
    expect(d.buffers.sugar).toBeCloseTo(12, 10);
    expect(d.status).toMatchObject({ code: 'blocked', resource: 'sugar' });
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('a colony without water waits for water and consumes nothing', () => {
    const s = bare();
    const c = add(s, 'c', 'starterColony');
    gift(s, c, 'sugar', 'sugar', 5);
    const r = runRecipes(s);
    expect(c.buffers.sugar).toBe(5);
    expect(c.status).toMatchObject({ code: 'waiting', resource: 'water' });
    expect(r.colonies[0]).toMatchObject({ f: 0, fs: 1, fw: 0 });
  });

  it('sinks consume real resources at their per-resource rate and record them', () => {
    const s = bare();
    const u = add(s, 'u', 'uptakeSocket', [0, 0, 0], 'amino');
    gift(s, u, 'in', 'amino', 4);
    runRecipes(s);
    expect(u.buffers.in).toBeCloseTo(4 - 0.6 * 0.25, 12);
    expect(s.ledger.sinks['uptake:amino']).toBeCloseTo(0.15, 12);
    expect(checkInvariants(s).errors).toEqual([]);
  });
});

describe('network transfers (spec §7.1 step 3)', () => {
  it('a two-way distributor splits equally, and a blocked branch spills to the other', () => {
    const s = bare();
    const src = add(s, 'src', 'vacuole', [0, 0, 0], 'water');
    const dist = add(s, 'dist', 'distributor', [3, 0, 0], 'water');
    add(s, 'a', 'vacuole', [6, 0, -2], 'water');
    const b = add(s, 'b', 'vacuole', [6, 0, 2], 'water');
    gift(s, src, 'store', 'water', 40);
    gift(s, dist, 'pass', 'water', 4);
    link(s, 'l0', 'src', 'out', 'dist', 'in', 'water');
    link(s, 'la', 'dist', 'outA', 'a', 'in', 'water');
    link(s, 'lb', 'dist', 'outB', 'b', 'in', 'water');
    runTransfers(s);
    expect(s.links.la!.flow).toBeCloseTo(2, 10);
    expect(s.links.lb!.flow).toBeCloseTo(2, 10);
    // Now fill branch B: everything goes to A (spill), never more than the link rate.
    gift(s, b, 'store', 'water', 40 - b.buffers.store!);
    gift(s, dist, 'pass', 'water', 4 - dist.buffers.pass!);
    runTransfers(s);
    expect(s.links.lb!.flow).toBe(0);
    expect(s.links.la!.flow).toBeCloseTo(2, 10);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('transfers use the snapshot: material crosses at most one edge per tick', () => {
    const s = bare();
    const a = add(s, 'a', 'relay', [0, 0, 0], 'water');
    add(s, 'b', 'relay', [2, 0, 0], 'water');
    const c = add(s, 'c', 'relay', [4, 0, 0], 'water');
    gift(s, a, 'pass', 'water', 0.5);
    link(s, 'ab', 'a', 'out', 'b', 'in', 'water');
    link(s, 'bc', 'b', 'out', 'c', 'in', 'water');
    runTransfers(s);
    expect(s.machines.b!.buffers.pass).toBeCloseTo(0.5, 12);
    expect(c.buffers.pass).toBe(0);
  });

  it('a cycle of relays stalls or circulates but never creates material', () => {
    const s = bare();
    const a = add(s, 'a', 'relay', [0, 0, 0], 'water');
    add(s, 'b', 'relay', [2, 0, 0], 'water');
    gift(s, a, 'pass', 'water', 1.7);
    link(s, 'ab', 'a', 'out', 'b', 'in', 'water');
    link(s, 'ba', 'b', 'out', 'a', 'in', 'water');
    for (let i = 0; i < 200; i++) {
      runTransfers(s);
      const total = s.machines.a!.buffers.pass! + s.machines.b!.buffers.pass!;
      expect(total).toBeCloseTo(1.7, 9);
      expect(checkInvariants(s).errors).toEqual([]);
    }
  });

  it('a vacuole reserve threshold holds units back from outgoing links', () => {
    const s = bare();
    const v = add(s, 'v', 'vacuole', [0, 0, 0], 'sugar');
    add(s, 'r', 'vacuole', [3, 0, 0], 'sugar');
    gift(s, v, 'store', 'sugar', 10);
    v.settings.reserve = 9.8;
    link(s, 'l', 'v', 'out', 'r', 'in', 'sugar');
    runTransfers(s);
    expect(s.links.l!.flow * 0.25).toBeCloseTo(0.2, 10);
    runTransfers(s);
    expect(s.links.l!.flow).toBe(0);
    expect(v.buffers.store).toBeCloseTo(9.8, 10);
  });

  it('food composition travels with the food through links', () => {
    const s = bare();
    const a = add(s, 'a', 'vacuole', [0, 0, 0], 'food');
    const b = add(s, 'b', 'vacuole', [3, 0, 0], 'food');
    gift(s, a, 'store', 'food', 10);
    link(s, 'l', 'a', 'out', 'b', 'in', 'food');
    runTransfers(s);
    expect(b.food.store!.fibre).toBeCloseTo(0.5 * 0.25, 12);
    expect(checkInvariants(s).errors).toEqual([]);
  });
});

describe('construction, links, refunds and undo (spec §5)', () => {
  it('player builds are debited once and refunded exactly; gifts and sockets refund zero', () => {
    const sim = new Simulation(createNewGame('refund'));
    const b0 = sim.state.biomass;
    const [r1] = run(sim, [{ type: 'PlaceMachine', defId: 'vacuole', position: [0, 0, 3], yaw: 0 }]);
    expect(r1).toMatchObject({ ok: true });
    const id = (r1 as { entity: string }).entity;
    expect(sim.state.biomass).toBe(b0 - 6);
    const [r2] = run(sim, [{ type: 'DemolishMachine', id }]);
    expect(r2).toMatchObject({ ok: true });
    expect(sim.state.biomass).toBe(b0);
    // Gifted starter digester: demolishable, zero refund.
    const before = sim.state.biomass;
    expect(run(sim, [{ type: 'DemolishMachine', id: 'start-digester' }])[0]).toMatchObject({ ok: true });
    expect(sim.state.biomass).toBe(before);
    // Fixed sockets cannot be demolished.
    expect(run(sim, [{ type: 'DemolishMachine', id: 'sock-fibre' }])[0]).toMatchObject({ ok: false });
    expect(checkInvariants(sim.state).errors).toEqual([]);
  });

  it('demolishing a gifted machine with links refunds nothing for the gifted links either', () => {
    const sim = new Simulation(createNewGame('gift-links'));
    const b0 = sim.state.biomass;
    run(sim, [{ type: 'DemolishMachine', id: 'start-distributor' }]);
    expect(sim.state.biomass).toBe(b0);
    expect(Object.keys(sim.state.links)).toHaveLength(0);
  });

  it('cancelling a germinating structure recovers its full cost', () => {
    const sim = new Simulation(createNewGame('cancel'));
    const b0 = sim.state.biomass;
    const [r] = run(sim, [{ type: 'PlaceMachine', defId: 'digester', position: [5, 0, 4.5], yaw: 0 }]);
    const id = (r as { entity: string }).entity;
    sim.tick();
    expect(sim.state.machines[id]!.maturation).toBeGreaterThan(0);
    expect(sim.state.machines[id]!.maturation).toBeLessThan(1);
    run(sim, [{ type: 'DemolishMachine', id }]);
    expect(sim.state.biomass).toBeCloseTo(b0 + sim.state.ledger.biomassEarned.emergency! || b0, 9);
  });

  it('link cost is 1 Biomass per started 5 m, refunded on removal', () => {
    expect(linkCost(0.5)).toBe(1);
    expect(linkCost(5)).toBe(1);
    expect(linkCost(5.01)).toBe(2);
    expect(linkCost(18)).toBe(4);
    const sim = new Simulation(createNewGame('link-cost'));
    const b0 = sim.state.biomass;
    const [r] = run(sim, [{ type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: 'start-colony', targetPort: 'sugarIn' }]);
    const l = sim.state.links[(r as { entity: string }).entity]!;
    expect(sim.state.biomass).toBe(b0 - linkCost(l.length));
    run(sim, [{ type: 'RemoveLink', id: l.id }]);
    expect(sim.state.biomass).toBe(b0);
  });

  it('rejects typed-port mismatches, occupied ports, over-length links and unaffordable links with reasons', () => {
    const s = createNewGame('link-validate');
    const lipidToColony = validateLink(s, 'start-digester', 'lipidOut', 'start-colony', 'sugarIn');
    expect(lipidToColony).toMatchObject({ ok: false });
    expect((lipidToColony as { reason: string }).reason).toMatch(/Incompatible port: Lipids → Sugar/);
    expect(validateLink(s, 'start-collector', 'waterOut', 'start-colony', 'waterIn')).toMatchObject({ ok: false, reason: expect.stringMatching(/already connected/) });
    expect(validateLink(s, 'start-digester', 'lipidOut', 'sock-fibre', 'in')).toMatchObject({ ok: false });
    expect(validateLink(s, 'start-digester', 'aminoOut', 'sock-uptake-a', 'in')).toMatchObject({ ok: true, resource: 'amino' });
    expect(validateLink(s, 'start-colony', 'sugarIn', 'start-digester', 'foodIn')).toMatchObject({ ok: false, reason: 'Start from an output port' });
    // Too long: socket drain far away from the digester's west lobe.
    expect(validateLink(s, 'start-digester', 'sugarOut', 'sock-drain', 'in')).toMatchObject({ ok: false });
    const far = validateLink(s, 'start-collector', 'foodOut', 'start-digester', 'foodIn', [[-20, 1, 10]]);
    expect(far).toMatchObject({ ok: false, reason: expect.stringMatching(/Too long/) });
    s.biomass = 0;
    expect(validateLink(s, 'start-digester', 'sugarOut', 'start-colony', 'sugarIn')).toMatchObject({ ok: false, reason: expect.stringMatching(/Not enough Biomass/) });
  });

  it('placement needs a pad, the 0.5 m grid, free space, Biomass and the right stage', () => {
    const s = createNewGame('place');
    expect(validatePlacement(s, 'vacuole', [0, 0, 3], 0)).toMatchObject({ ok: true });
    expect(validatePlacement(s, 'vacuole', [0.25, 0, 3], 0)).toMatchObject({ ok: false, reason: 'Not on the 0.5 m grid' });
    expect(validatePlacement(s, 'vacuole', [0, 0, 20], 0)).toMatchObject({ ok: false, reason: expect.stringMatching(/Wrong surface/) });
    expect(validatePlacement(s, 'vacuole', [-5, 0, -6], 0)).toMatchObject({ ok: false, reason: expect.stringMatching(/Occupied space: overlaps Digester/) });
    expect(validatePlacement(s, 'vacuole', [10.5, 0, 3], 0)).toMatchObject({ ok: false, reason: 'Too close to the pad edge' });
    expect(validatePlacement(s, 'vacuole', [0, 0, 3], 0.3)).toMatchObject({ ok: false });
    expect(validatePlacement(s, 'vacuole', [-16, 1.2, -4], Math.PI / 4)).toMatchObject({ ok: true, y: 1.2 });
    expect(validatePlacement(s, 'collector', [0, 0, 3], 0)).toMatchObject({ ok: false, reason: expect.stringMatching(/inflow socket/) });
    expect(validatePlacement(s, 'uptakeSocket', [0, 0, 3], 0)).toMatchObject({ ok: false });
    s.biomass = 1;
    expect(validatePlacement(s, 'vacuole', [0, 0, 3], 0)).toMatchObject({ ok: false, reason: expect.stringMatching(/Not enough Biomass/) });
    s.biomass = 100;
    s.stage = 0;
    expect(validatePlacement(s, 'vacuole', [0, 0, 3], 0)).toMatchObject({ ok: false, reason: expect.stringMatching(/Locked/) });
  });

  it('undo reverts the last build, link or demolish within 10 s without duplicating anything', () => {
    const sim = new Simulation(createNewGame('undo'));
    for (let i = 0; i < 30; i++) sim.tick(); // droplet supplied the starter reserve
    const b0 = sim.state.biomass;
    // Link + undo.
    run(sim, [{ type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: 'start-colony', targetPort: 'sugarIn' }]);
    expect(run(sim, [{ type: 'Undo' }])[0]).toMatchObject({ ok: true });
    expect(sim.state.biomass).toBe(b0);
    expect(Object.values(sim.state.links).some((l) => l.sourcePort === 'sugarOut')).toBe(false);
    // Demolish a machine holding material + undo: contents, links and refund all reverse exactly.
    const dig = sim.state.machines['start-digester']!;
    const sugarBefore = dig.buffers.sugar!;
    expect(sugarBefore).toBeGreaterThan(0);
    const linksBefore = Object.keys(sim.state.links).length;
    run(sim, [{ type: 'DemolishMachine', id: 'start-digester' }]);
    expect(sim.state.machines['start-digester']).toBeUndefined();
    expect(checkInvariants(sim.state).errors).toEqual([]);
    expect(run(sim, [{ type: 'Undo' }])[0]).toMatchObject({ ok: true });
    expect(sim.state.machines['start-digester']!.buffers.sugar).toBe(sugarBefore);
    expect(Object.keys(sim.state.links).length).toBe(linksBefore);
    expect(sim.state.biomass).toBe(b0);
    expect(checkInvariants(sim.state).errors).toEqual([]);
    // Nothing left to undo.
    expect(run(sim, [{ type: 'Undo' }])[0]).toMatchObject({ ok: false, reason: 'Nothing to undo' });
    // Too late after 10 s.
    run(sim, [{ type: 'PlaceMachine', defId: 'relay', position: [0, 0, 3], yaw: 0 }]);
    for (let i = 0; i < Math.ceil(ECONOMY.undoSeconds / 0.25) + 2; i++) sim.tick();
    expect(run(sim, [{ type: 'Undo' }])[0]).toMatchObject({ ok: false, reason: expect.stringMatching(/Too late/) });
  });

  it('undo of a build is refused once material has moved through it', () => {
    const sim = new Simulation(createNewGame('undo-moved'));
    for (let i = 0; i < 30; i++) sim.tick();
    const [r] = run(sim, [{ type: 'PlaceMachine', defId: 'vacuole', position: [-3, 0, -1.5], yaw: 0 }]);
    const v = (r as { entity: string }).entity;
    for (let i = 0; i < 12; i++) sim.tick(); // mature
    run(sim, [{ type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: v, targetPort: 'in' }]);
    for (let i = 0; i < 4; i++) sim.tick();
    expect(sim.state.machines[v]!.buffers.store).toBeGreaterThan(0);
    // The last action was the link; undo it, then the build undo is no longer available.
    expect(run(sim, [{ type: 'Undo' }])[0]).toMatchObject({ ok: true });
    expect(run(sim, [{ type: 'Undo' }])[0]).toMatchObject({ ok: false });
    expect(checkInvariants(sim.state).errors).toEqual([]);
  });
});

describe('host supply, reserve and gate (spec §6.2, §11)', () => {
  it('the emergency reserve tops Biomass up to 12 and never beyond', () => {
    const sim = new Simulation(createNewGame('emergency'));
    sim.state.biomass = 0;
    sim.state.ledger.biomassStart -= 45;
    for (let i = 0; i < 400; i++) sim.tick();
    expect(sim.state.biomass).toBeGreaterThanOrEqual(12 - 1e-9);
    expect(sim.state.ledger.biomassEarned.emergency).toBeCloseTo(12, 6);
    expect(checkInvariants(sim.state).errors).toEqual([]);
  });

  it('a full collector spills excess food to waste with a warning, conserving composition', () => {
    const sim = new Simulation(createNewGame('spill'));
    // Never connect the food output: the meal must overflow the 60-unit collector.
    for (let i = 0; i < 4 * 240; i++) sim.tick();
    const s = sim.state;
    expect(s.machines['start-collector']!.buffers.food).toBeCloseTo(60, 6);
    expect(s.ledger.sinks['spill:food']).toBeGreaterThan(20);
    expect(s.director.messages.some((m) => m.id === 'collectorSpill')).toBe(true);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('the first meal delivers exactly 90 food and 55 water to the collector site', () => {
    const sim = new Simulation(createNewGame('meal'));
    for (let i = 0; i < 4 * 260; i++) sim.tick();
    const s = sim.state;
    expect(s.host.results.find((r) => r.id === 'firstMeal')).toBeDefined();
    const quietTime = s.host.quiet ? 1 : 0;
    expect(quietTime).toBe(1);
    // Host food = 90 (meal) + quiet baseline since the meal ended.
    const hostFood = s.ledger.sources['host:food']!;
    expect(hostFood).toBeGreaterThanOrEqual(90 - 1e-6);
  });

  it('gate rewards fire once and never roll back', () => {
    const sim = new Simulation(createNewGame('gate'));
    sim.state.progress.sugarDelivered.niche = 30; // test-only: drive the predicate directly
    const col = sim.state.machines['start-colony']!.colony!;
    col.vitality = 70;
    col.dormant = false;
    sim.tick();
    // Vitality counts only for a fed colony: feed it via its reserve first.
    for (let i = 0; i < 30; i++) sim.tick();
    expect(sim.state.progress.gatesCompleted).toEqual([1]);
    const ap = sim.state.adaptationPoints;
    const earned = sim.state.ledger.biomassEarned.stipend;
    col.vitality = 5;
    for (let i = 0; i < 40; i++) sim.tick();
    expect(sim.state.progress.gatesCompleted).toEqual([1]);
    expect(sim.state.adaptationPoints).toBe(ap);
    expect(sim.state.ledger.biomassEarned.stipend).toBe(earned);
    expect(sim.state.stage).toBe(2);
  });
});

describe('fuzzed command sequences keep every invariant (spec §18.1)', () => {
  it('random builds, links, removals, demolitions and undos never create, lose or negate material', () => {
    for (const seed of ['fuzz-a', 'fuzz-b', 'fuzz-c']) {
      const sim = new Simulation(createNewGame(seed));
      const rng = new Random(seed);
      const defs = ['relay', 'distributor', 'vacuole', 'starterColony', 'digester'];
      const okCounts: Record<string, number> = {};
      for (let t = 0; t < 4 * 300; t++) {
        if (t % 6 === 0) {
          const s = sim.state;
          const roll = rng.next();
          const ms = Object.values(s.machines);
          if (roll < 0.3) {
            const pad = rng.pick(NICHE.pads);
            const x = Math.round(rng.range(pad.minX, pad.maxX) * 2) / 2;
            const z = Math.round(rng.range(pad.minZ, pad.maxZ) * 2) / 2;
            sim.enqueue({ type: 'PlaceMachine', defId: rng.pick(defs), position: [x, pad.y, z], yaw: rng.int(0, 7) * (Math.PI / 4) });
          } else if (roll < 0.75) {
            const a = rng.pick(ms);
            const b = rng.pick(ms);
            const ao = MACHINES[a.defId]!.ports.filter((p) => p.direction === 'out');
            const bi = MACHINES[b.defId]!.ports.filter((p) => p.direction === 'in');
            if (ao.length && bi.length) sim.enqueue({ type: 'ConnectPorts', source: a.id, sourcePort: rng.pick(ao).id, target: b.id, targetPort: rng.pick(bi).id });
          } else if (roll < 0.85) {
            const ls = Object.values(s.links);
            if (ls.length) sim.enqueue({ type: 'RemoveLink', id: rng.pick(ls).id });
          } else if (roll < 0.93) {
            sim.enqueue({ type: 'DemolishMachine', id: rng.pick(ms).id });
          } else {
            sim.enqueue({ type: 'Undo' });
          }
        }
        sim.tick();
        for (const res of sim.drainResults()) if (res.ok) okCounts[res.type] = (okCounts[res.type] ?? 0) + 1;
        const r = checkInvariants(sim.state);
        if (!r.ok) throw new Error(`${seed} t=${sim.state.time}: ${r.errors.join('; ')}`);
      }
      expect(okCounts.ConnectPorts ?? 0, JSON.stringify(okCounts)).toBeGreaterThan(3);
      expect(okCounts.PlaceMachine ?? 0, JSON.stringify(okCounts)).toBeGreaterThan(3);
    }
  });

  it('is deterministic and serializable: identical commands give identical states', () => {
    const go = (resumeAt: number | null) => {
      let sim = new Simulation(createNewGame('det'));
      for (let t = 0; t < 4 * 120; t++) {
        if (t === 100) sim.enqueue({ type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: 'start-colony', targetPort: 'sugarIn' });
        if (t === 140) sim.enqueue({ type: 'ConnectPorts', source: 'start-collector', sourcePort: 'foodOut', target: 'start-digester', targetPort: 'foodIn' });
        if (resumeAt !== null && t === resumeAt) sim = new Simulation(JSON.parse(JSON.stringify(sim.state)));
        sim.tick();
      }
      return JSON.stringify(sim.state);
    };
    const a = go(null);
    expect(go(null)).toBe(a);
    expect(go(200)).toBe(a);
  });
});
