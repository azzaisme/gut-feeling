import { describe, expect, it } from 'vitest';
import { AUTOMATION, COLONY, ENVIRONMENT, INTEGRITY, PATHOGENS, SIM, STAGE5 } from '../data/balance';
import { REGULATOR_PRESETS } from '../data/automation';
import { EVENTS } from '../data/events';
import { LINK_RULES, MACHINES, MIXED_FEED, linkCost } from '../data/machines';
import { STAGE_GATES } from '../data/objectives';
import { ADAPTATIONS, ADAPTATION_EFFECTS } from '../data/upgrades';
import { applyStorageScale, purchaseProblem } from '../sim/Adaptations';
import { regulatorPreview, ruleCondition, tierFor } from '../sim/Automation';
import { COMMAND_HANDLERS, type GameCommand } from '../sim/Commands';
import { createNewGame, makeLink, makeMachine, makePatch, unlockRegion } from '../sim/Entities';
import { activeModifiers } from '../sim/EventModifiers';
import { scheduleEvent } from '../sim/HostDirector';
import { put } from '../sim/Pools';
import { conditionValue, finaleReadiness, storedIn } from '../sim/Progression';
import { checkInvariants, recordSource } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import type { MachineState, RegionId, ResourceId, Vec3 } from '../sim/types';
import { createWorldState, type WorldState } from '../sim/WorldState';
import { runEnvironment } from '../sim/Environment';
import { runPathogens } from '../sim/Pathogens';
import { runRecipes } from '../sim/Recipes';
import { validateLink } from '../sim/Placement';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';
import { findSpot } from '../testing/referenceStage5';

/** A bare Stage 5 world: all four regions open, fixed sockets, no patches, no host supply, no events. */
function bare(stage = 5): WorldState {
  const s = createWorldState('m5-unit');
  s.biomass = 1000;
  s.ledger.biomassStart = 1000;
  s.stage = stage;
  unlockRegion(s, 'villus');
  unlockRegion(s, 'basin');
  unlockRegion(s, 'distal');
  s.opening = { arrived: true, dropletDone: true, guidedSugarDone: true, mealScheduled: true };
  return s;
}

function add(s: WorldState, id: string, defId: string, pos: Vec3 = [0, 0, 0], region: RegionId = 'niche', resource: ResourceId | null = null): MachineState {
  const m = makeMachine(id, defId, region, pos, 0, { paidCost: 0, gifted: true, fixed: MACHINES[defId]!.placement === 'fixed', mature: true, resource });
  m.awake = true;
  s.machines[id] = m;
  return m;
}

function gift(s: WorldState, m: MachineState, pool: string, r: ResourceId, q: number): void {
  put(m, pool, q, null);
  recordSource(s, 'gift', r, q, null);
}

function wire(s: WorldState, id: string, a: string, ap: string, b: string, bp: string, r: ResourceId, reinforced = false): void {
  s.links[id] = makeLink(s, id, a, ap, b, bp, r, [], 0, true, reinforced);
}

function cmd(s: WorldState, c: GameCommand): string | null {
  const r = COMMAND_HANDLERS[c.type]!(s, c);
  return typeof r === 'string' ? r : null;
}

function run(sim: Simulation, seconds: number, each?: (s: WorldState) => void): void {
  for (let i = 0; i < Math.round(seconds / SIM.dt); i++) {
    sim.tick();
    each?.(sim.state);
  }
}

describe('Stage 5 data (spec §6.2, §6.4, §8.2, §10)', () => {
  it('ships vault, mixer, regulator and adaptive regulator with the spec numbers', () => {
    const v = MACHINES.reserveVault!;
    expect([v.stage, v.cost, v.pools[0]!.capacity, v.reserve!.max]).toEqual([5, 15, 100, 100]);
    expect(v.ports.every((p) => p.maxRate === 3)).toBe(true);
    const m = MACHINES.nutrientMixer!;
    expect([m.stage, m.cost]).toEqual([5, 14]);
    const r = m.recipes[0]!;
    expect(r.kind === 'convert' && r.inputs.map((i) => [i.pool, i.rate])).toEqual([['sugar', 0.25], ['amino', 0.15], ['fibre', 0.15], ['water', 0.15]]);
    expect(r.kind === 'convert' && r.outputs.map((i) => [i.pool, i.rate])).toEqual([['mixed', 0.6], ['waste', 0.1]]);
    expect([MACHINES.regulator!.stage, MACHINES.regulator!.cost, MACHINES.regulator!.regulator!.maxValves]).toEqual([5, 12, 4]);
    expect([MACHINES.adaptiveRegulator!.stage, MACHINES.adaptiveRegulator!.cost, MACHINES.adaptiveRegulator!.regulator!.maxValves]).toEqual([6, 20, 8]);
    // Regulators carry no resources at all.
    expect(MACHINES.regulator!.pools.length + MACHINES.regulator!.ports.length).toBe(0);
  });

  it('every beneficial guild accepts mixed nutrient through its own port; the defensive guild keeps its recipe', () => {
    for (const id of ['starterColony', 'generalistColony', 'fibreColony', 'proteinColony']) {
      const d = MACHINES[id]!;
      expect(d.colony!.mixedPool, id).toBe('mixed');
      expect(d.ports.find((p) => p.id === 'mixedIn')?.resource, id).toBe('mixed');
    }
    expect(MACHINES.defensiveColony!.colony!.mixedPool).toBeUndefined();
    expect(MIXED_FEED).toEqual({ rate: 0.45, water: 0.08 });
  });

  it('all 11 event types exist; Stress signal and Mixed dinner follow the spec', () => {
    expect(Object.keys(EVENTS).sort()).toEqual(['breakfast', 'dryAfternoon', 'fibreRich', 'firstMeal', 'mixedDinner', 'peristalticPulse', 'pizzaNight', 'quietSleep', 'residualBloom', 'stressSignal', 'waterBreak']);
    const st = EVENTS.stressSignal!;
    expect([st.stage, st.activeSeconds, st.modifiers]).toEqual([5, 60, { demand: 1.1, pathogenGrowth: 1.25, pressure: 0.1 }]);
    const md = EVENTS.mixedDinner!;
    expect([md.stage, md.activeSeconds, md.foodRate, md.waterRate, md.composition]).toEqual([5, 90, 2.5, 0.35, { sugar: 0.35, amino: 0.2, lipid: 0.15, fibre: 0.3 }]);
  });

  it('twelve adaptations with the spec costs, stage prerequisites following their machine unlocks', () => {
    expect(ADAPTATIONS.map((a) => [a.id, a.cost])).toEqual(expect.arrayContaining([
      ['permeableMembranes', 1], ['thickCuticle', 2], ['efficientEnzymes', 2], ['deepVacuoles', 2], ['hardySymbionts', 2], ['rapidGermination', 1],
      ['biofilmMatrix', 2], ['immuneMemory', 2], ['balancedFermentation', 2], ['neuralAnticipation', 2], ['elasticMembranes', 2], ['symbioticReserve', 2],
    ]));
    expect(ADAPTATIONS).toHaveLength(12);
    for (const a of ADAPTATIONS) expect(a.stage).toBeGreaterThanOrEqual(1);
    expect(ADAPTATIONS.find((a) => a.id === 'symbioticReserve')!.stage).toBe(5);
    expect(ADAPTATIONS.find((a) => a.id === 'efficientEnzymes')!.stage).toBe(3);
  });

  it('presets include the four §10 examples', () => {
    const names = REGULATOR_PRESETS.flatMap((p) => p.rules.map((r) => r.name));
    expect(names).toEqual(expect.arrayContaining(['Fill reserve until 30, then open normal branch', 'Feed colony first when its water < 8', 'Divert gas to vent when buffer > 6', 'Dry forecast: release the reserve', 'Otherwise: keep the reserve closed (refill)']));
  });
});

describe('Reserve vault, reinforced links and nutrient mixer', () => {
  it('holds 100, keeps its emergency reserve from Out, lets Emergency out draw it', () => {
    const s = bare();
    const v = add(s, 'v', 'reserveVault', [0, 0, 0], 'niche', 'water');
    const a = add(s, 'a', 'vacuole', [5, 0, 0], 'niche', 'water');
    const b = add(s, 'b', 'vacuole', [-5, 0, 0], 'niche', 'water');
    gift(s, v, 'store', 'water', 10);
    v.settings.reserve = 8;
    wire(s, 'l1', 'v', 'out', 'a', 'in', 'water');
    const sim = new Simulation(s);
    run(sim, 5);
    expect(v.buffers.store).toBeCloseTo(8, 9); // only the 2 above the reserve left through Out
    wire(s, 'l2', 'v', 'reserveOut', 'b', 'in', 'water');
    run(sim, 6);
    expect(v.buffers.store).toBeCloseTo(0, 9); // Emergency out drew the reserve
    expect(a.buffers.store! + b.buffers.store!).toBeCloseTo(10, 9);
    expect(checkInvariants(s).errors).toEqual([]);
    gift(s, v, 'store', 'water', 100);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('priority threshold: below it the vault’s input is served before other links on the same source', () => {
    const s = bare();
    const src = add(s, 'src', 'vacuole', [0, 0, 0], 'niche', 'water');
    add(s, 'd', 'distributor', [3, 0, 0], 'niche', 'water');
    const v = add(s, 'v', 'reserveVault', [6, 0, 0], 'niche', 'water');
    const o = add(s, 'o', 'vacuole', [9, 0, 0], 'niche', 'water');
    gift(s, src, 'store', 'water', 40);
    wire(s, 'l0', 'src', 'out', 'd', 'in', 'water');
    wire(s, 'l1', 'd', 'outA', 'v', 'in', 'water');
    wire(s, 'l2', 'd', 'outB', 'o', 'in', 'water');
    v.settings.fillBelow = 5;
    const sim = new Simulation(s);
    // Distributor pass-through holds 4: with the vault below 5 it takes everything first.
    run(sim, 1.5);
    expect(o.buffers.store ?? 0).toBe(0);
    expect(v.buffers.store).toBeGreaterThan(0);
    run(sim, 10);
    expect(v.buffers.store).toBeGreaterThanOrEqual(5);
    expect(o.buffers.store).toBeGreaterThan(0); // above the threshold the split is fair again
  });

  it('reinforced links unlock at Stage 5, carry 3/s and cost +1 Biomass per started 5 m', () => {
    expect(linkCost(7, false)).toBe(2);
    expect(linkCost(7, true)).toBe(4);
    const s4 = bare(4);
    add(s4, 'a', 'vacuole', [0, 0, 0], 'niche', 'water');
    add(s4, 'b', 'reserveVault', [5, 0, 0], 'niche', 'water');
    const v4 = validateLink(s4, 'a', 'out', 'b', 'in', [], true);
    expect(v4.ok).toBe(false);
    expect(!v4.ok && v4.reason).toMatch(/Stage 5/);
    const s = bare();
    const a = add(s, 'a', 'reserveVault', [0, 0, 0], 'niche', 'water');
    add(s, 'b', 'reserveVault', [5, 0, 0], 'niche', 'water');
    gift(s, a, 'store', 'water', 60);
    expect(cmd(s, { type: 'ConnectPorts', source: 'a', sourcePort: 'out', target: 'b', targetPort: 'in', reinforced: true })).toBeNull();
    const l = Object.values(s.links)[0]!;
    expect([l.reinforced, l.maxRate, l.paidCost]).toEqual([true, LINK_RULES.reinforcedRate, linkCost(l.length, true)]);
    const sim = new Simulation(s);
    run(sim, 2);
    expect(l.flow).toBeCloseTo(3, 9);
  });

  it('the mixer blends atomically; mixed feed replaces (never adds to) every beneficial guild’s primary feed', () => {
    const s = bare();
    const m = add(s, 'm', 'nutrientMixer');
    for (const [p, r] of [['sugar', 'sugar'], ['amino', 'amino'], ['fibre', 'fibre'], ['water', 'water']] as const) gift(s, m, p, r, 5);
    runRecipes(s);
    expect(m.buffers.mixed).toBeCloseTo(0.6 * 0.25, 12);
    expect(m.buffers.waste).toBeCloseTo(0.1 * 0.25, 12);
    expect(m.buffers.amino).toBeCloseTo(5 - 0.15 * 0.25, 12);
    // Starve one input: the whole batch waits (no partial output).
    const m2 = add(s, 'm2', 'nutrientMixer');
    for (const [p, r] of [['sugar', 'sugar'], ['amino', 'amino'], ['water', 'water']] as const) gift(s, m2, p, r, 5);
    runRecipes(s);
    expect(m2.buffers.mixed ?? 0).toBe(0);
    expect(m2.status.code).toBe('waiting');
    for (const id of ['fibreColony', 'proteinColony', 'generalistColony', 'starterColony']) {
      const c = add(s, `c-${id}`, id);
      gift(s, c, 'water', 'water', 4);
      gift(s, c, 'mixed', 'mixed', 4);
      runRecipes(s);
      expect(c.buffers.mixed, id).toBeCloseTo(4 - MIXED_FEED.rate * 0.25, 12);
      expect(c.buffers.water, id).toBeCloseTo(4 - MIXED_FEED.water * 0.25, 12);
      expect(c.colony!.feed, id).toBeCloseTo(1, 9);
    }
    expect(checkInvariants(s).errors).toEqual([]);
  });
});

/** A niche with a source vacuole → valve → target vacuole and a regulator. */
function regulated(): { s: WorldState; sim: Simulation; src: MachineState; valve: MachineState; dst: MachineState; reg: MachineState } {
  const s = bare();
  const src = add(s, 'src', 'vacuole', [0, 0, 0], 'niche', 'water');
  const valve = add(s, 'valve', 'routingValve', [3, 0, 0], 'niche', 'water');
  const dst = add(s, 'dst', 'vacuole', [6, 0, 0], 'niche', 'water');
  const reg = add(s, 'reg', 'regulator', [3, 0, 4], 'niche');
  wire(s, 'l1', 'src', 'out', 'valve', 'in', 'water');
  wire(s, 'l2', 'valve', 'out', 'dst', 'in', 'water');
  return { s, sim: new Simulation(s), src, valve, dst, reg };
}

describe('Regulator (spec §10)', () => {
  it('opens a valve above a threshold with hysteresis 5, evaluates once per second and never creates resources', () => {
    const { s, sim, src, valve, dst } = regulated();
    gift(s, src, 'store', 'water', 20);
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { watch: { machine: 'src', pool: 'store' }, valve: 'valve', compare: 'above', threshold: 25, action: 'open' } })).toBeNull();
    run(sim, 3);
    expect(valve.control?.open).toBe(false);
    expect(dst.buffers.store ?? 0).toBe(0); // closed by the rule: nothing passes
    gift(s, src, 'store', 'water', 10); // 30 > 25 → opens at the next whole second
    const t0 = s.time;
    run(sim, 1.25);
    expect(valve.control?.open).toBe(true);
    expect(valve.control!.changedAt).toBeGreaterThanOrEqual(t0);
    expect(valve.control!.changedAt % AUTOMATION.evalSeconds).toBeCloseTo(0, 9);
    // Flows while above 25 − 5 = 20, closes below 20 (hysteresis), not at 25.
    let closedAt: number | null = null;
    run(sim, 20, (st) => {
      if (closedAt === null && st.machines.valve!.control?.open === false) closedAt = st.machines.src!.buffers.store!;
    });
    expect(closedAt).not.toBeNull();
    expect(closedAt!).toBeLessThan(20 + 0.6);
    expect(closedAt!).toBeGreaterThan(17);
    expect(checkInvariants(s).errors).toEqual([]);
    // Total water unchanged by control actions (only moved).
    const total = (src.buffers.store ?? 0) + (dst.buffers.store ?? 0) + (valve.buffers.pass ?? 0);
    expect(total).toBeCloseTo(30, 9);
  });

  it('waits at least 3 s between two changes of one valve', () => {
    const { s, sim, src, valve } = regulated();
    cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { watch: { machine: 'src', pool: 'store' }, valve: 'valve', compare: 'above', threshold: 5, action: 'open', hysteresis: 0 } });
    run(sim, 1);
    expect(valve.control?.open).toBe(false);
    gift(s, src, 'store', 'water', 10);
    run(sim, 3);
    const firstChange = valve.control!.changedAt;
    expect(valve.control!.open).toBe(true);
    // Drain the source below the threshold at once: the rule turns false, but the valve holds 3 s.
    const left = src.buffers.store!;
    src.buffers.store = 0;
    recordSource(s, 'gift', 'water', -left, null);
    let reclosed: number | null = null;
    run(sim, 6, (st) => {
      if (reclosed === null && st.machines.valve!.control!.open === false) reclosed = st.machines.valve!.control!.changedAt;
    });
    expect(reclosed).not.toBeNull();
    expect(reclosed! - firstChange).toBeGreaterThanOrEqual(AUTOMATION.minChangeSeconds - 1e-9);
  });

  it('set-rate action caps the valve while the condition holds, then returns to its manual rate', () => {
    const { s, sim, src, valve, dst } = regulated();
    gift(s, src, 'store', 'water', 40);
    cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { watch: { machine: 'dst', pool: 'store' }, valve: 'valve', compare: 'below', threshold: 10, action: 'rate', rate: 0.5 } });
    run(sim, 4);
    expect(valve.control!.rate).toBe(0.5);
    const before = dst.buffers.store ?? 0;
    run(sim, 2);
    expect((dst.buffers.store ?? 0) - before).toBeCloseTo(1, 1);
    void s;
  });

  it('rejects invalid targets before changing anything', () => {
    const { s, reg } = regulated();
    add(s, 'farValve', 'routingValve', [100, 0, 50], 'distal', 'water');
    add(s, 'notValve', 'vacuole', [9, 0, 0], 'niche', 'water');
    const base = { watch: { machine: 'src', pool: 'store' }, compare: 'above' as const, threshold: 5, action: 'open' as const };
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'farValve' } })).toMatch(/Invalid target.*own region/);
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'gone' } })).toMatch(/Missing valve/);
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'notValve' } })).toMatch(/not a routing valve/);
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'valve', watch: { machine: 'farValve', pool: 'pass' } } })).toMatch(/Invalid target/);
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'valve', watch: { machine: 'src', pool: 'nope' } } })).toMatch(/no such buffer/);
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'valve', tier: 'dry' } })).toMatch(/adaptive regulator/);
    expect(reg.regulator!.rules).toHaveLength(0);
    // One controller per valve.
    add(s, 'reg2', 'regulator', [3, 0, 8], 'niche');
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'valve' } })).toBeNull();
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg2', rule: { ...base, valve: 'valve' } })).toMatch(/one controller per valve/);
    // At most 4 valves per regulator.
    for (let i = 0; i < 4; i++) add(s, `v${i}`, 'routingValve', [12 + 2 * i, 0, 0], 'niche', 'water');
    for (let i = 0; i < 3; i++) expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: `v${i}` } })).toBeNull();
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { ...base, valve: 'v3' } })).toMatch(/at most 4 valves/);
  });

  it('manual override lasts until resumed; removing the rule reverts to the saved manual setting', () => {
    const { s, sim, src, valve } = regulated();
    gift(s, src, 'store', 'water', 30);
    valve.settings.rateCap = 1.5;
    cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { watch: { machine: 'src', pool: 'store' }, valve: 'valve', compare: 'above', threshold: 50, action: 'open' } });
    run(sim, 2);
    expect(valve.control!.open).toBe(false);
    expect(valve.passing).toBe(false);
    // The player opens it by hand: override, the regulator keeps evaluating but no longer acts.
    expect(cmd(s, { type: 'SetMachineConfig', id: 'valve', open: true })).toBeNull();
    expect(valve.control!.override).toBe(true);
    run(sim, 10);
    expect(valve.passing).toBe(true);
    expect(regulatorPreview(s, 'reg').join(' ')).toMatch(/manual override/);
    expect(cmd(s, { type: 'ResumeValveControl', id: 'valve' })).toBeNull();
    run(sim, 1.25);
    expect(valve.control!.override).toBe(false);
    expect(valve.passing).toBe(false);
    // Unlink: the valve returns to its manual settings (open, 1.5/s), which were never overwritten.
    expect(cmd(s, { type: 'RemoveRegulatorRule', id: 'reg', ruleId: 'r1' })).toBeNull();
    expect(valve.control).toBeUndefined();
    run(sim, 1);
    expect(valve.passing).toBe(true);
    expect(valve.settings.rateCap).toBe(1.5);
    // Demolishing a regulator releases its valves too.
    cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { watch: { machine: 'src', pool: 'store' }, valve: 'valve', compare: 'above', threshold: 50, action: 'open' } });
    run(sim, 1);
    expect(valve.control).toBeDefined();
    expect(cmd(s, { type: 'DemolishMachine', id: 'reg' })).toBeNull();
    expect(valve.control).toBeUndefined();
  });

  it('plain-language preview explains the current evaluation', () => {
    const { s, sim, src } = regulated();
    gift(s, src, 'store', 'water', 12);
    cmd(s, { type: 'SetRegulatorRule', id: 'reg', rule: { watch: { machine: 'src', pool: 'store' }, valve: 'valve', compare: 'above', threshold: 30, action: 'open' } });
    run(sim, 1);
    expect(regulatorPreview(s, 'reg')[0]).toMatch(/Vacuole water holds 12\.0 — is not above 30 → close Routing Valve valve/);
  });

  it('ruleCondition: hysteresis both ways', () => {
    const r = { compare: 'below' as const, threshold: 8, hysteresis: 5, active: false };
    expect(ruleCondition(r as never, 9)).toBe(false);
    expect(ruleCondition(r as never, 7.9)).toBe(true);
    expect(ruleCondition({ ...r, active: true } as never, 12.9)).toBe(true);
    expect(ruleCondition({ ...r, active: true } as never, 13)).toBe(false);
  });
});

describe('Adaptive regulator (spec §10 Stage 6)', () => {
  function adaptive() {
    const s = bare(6);
    const src = add(s, 'src', 'reserveVault', [0, 0, 0], 'niche', 'water');
    add(s, 'valve', 'routingValve', [3, 0, 0], 'niche', 'water');
    const dst = add(s, 'dst', 'vacuole', [6, 0, 0], 'niche', 'water');
    const reg = add(s, 'ar', 'adaptiveRegulator', [3, 0, 4], 'niche');
    wire(s, 'l1', 'src', 'reserveOut', 'valve', 'in', 'water');
    wire(s, 'l2', 'valve', 'out', 'dst', 'in', 'water');
    gift(s, src, 'store', 'water', 60);
    src.settings.reserve = 60;
    for (const r of REGULATOR_PRESETS.find((p) => p.id === 'dryRelease')!.rules) {
      expect(cmd(s, { type: 'SetRegulatorRule', id: 'ar', rule: { name: r.name, watch: { machine: 'src', pool: 'store' }, valve: 'valve', compare: r.compare, threshold: r.threshold, action: r.action, tier: r.tier } })).toBeNull();
    }
    return { s, sim: new Simulation(s), src, dst, reg };
  }

  it('selects the forecast preset from the event forecast, falls back to normal, and refills afterwards', () => {
    const { s, sim, dst, reg } = adaptive();
    run(sim, 2);
    expect(tierFor(s, reg, 'valve').tier).toBe('normal');
    expect(s.machines.valve!.control!.open).toBe(false); // normal preset: keep the reserve closed
    expect(scheduleEvent(s, 'dryAfternoon')).toBe(true);
    run(sim, 1.25);
    expect(tierFor(s, reg, 'valve')).toEqual({ tier: 'dry', reason: 'Dry afternoon forecast' });
    expect(reg.regulator!.tier).toBe('dry');
    run(sim, 6);
    expect(s.machines.valve!.control!.open).toBe(true);
    expect(dst.buffers.store).toBeGreaterThan(0); // the reserve is released during the forecast
    // A stress forecast is a different category: back to normal unless it has its own preset.
    s.host.event = null;
    expect(scheduleEvent(s, 'stressSignal')).toBe(true);
    expect(tierFor(s, reg, 'valve').tier).toBe('normal');
  });

  it('precedence: manual > emergency > forecast > normal', () => {
    const { s, sim, reg } = adaptive();
    cmd(s, { type: 'SetRegulatorRule', id: 'ar', rule: { name: 'Emergency close', watch: { machine: 'src', pool: 'store' }, valve: 'valve', compare: 'above', threshold: 0, action: 'close', tier: 'emergency' } });
    scheduleEvent(s, 'dryAfternoon');
    run(sim, 1);
    expect(tierFor(s, reg, 'valve').tier).toBe('dry');
    s.regions.niche.hydration = 20; // emergency policy: hydration < 35
    expect(tierFor(s, reg, 'valve').tier).toBe('emergency');
    run(sim, 4);
    expect(s.machines.valve!.control!.open).toBe(false);
    cmd(s, { type: 'SetMachineConfig', id: 'valve', open: true });
    run(sim, 4);
    expect(s.machines.valve!.passing).toBe(true); // manual beats everything
  });

  it('links up to 8 valves', () => {
    const s = bare(6);
    add(s, 'ar', 'adaptiveRegulator', [0, 0, 0], 'niche');
    add(s, 'src', 'vacuole', [0, 0, 5], 'niche', 'water');
    for (let i = 0; i < 9; i++) add(s, `v${i}`, 'routingValve', [2 * i, 0, 10], 'niche', 'water');
    const base = { watch: { machine: 'src', pool: 'store' }, compare: 'above' as const, threshold: 5, action: 'open' as const };
    for (let i = 0; i < 8; i++) expect(cmd(s, { type: 'SetRegulatorRule', id: 'ar', rule: { ...base, valve: `v${i}` } })).toBeNull();
    expect(cmd(s, { type: 'SetRegulatorRule', id: 'ar', rule: { ...base, valve: 'v8' } })).toMatch(/at most 8 valves/);
  });
});

describe('Neural Adaptations (spec §6.4)', () => {
  it('purchase validates stage and AP, is atomic and permanent', () => {
    const s = bare(2);
    s.adaptationPoints = 3;
    expect(purchaseProblem(s, 'thickCuticle')).toMatch(/Stage 4/);
    expect(cmd(s, { type: 'PurchaseAdaptation', id: 'thickCuticle' })).toMatch(/Stage 4/);
    expect(cmd(s, { type: 'PurchaseAdaptation', id: 'hardySymbionts' })).toBeNull();
    expect(s.adaptationPoints).toBe(1);
    expect(cmd(s, { type: 'PurchaseAdaptation', id: 'hardySymbionts' })).toMatch(/already/);
    expect(cmd(s, { type: 'PurchaseAdaptation', id: 'elasticMembranes' })).toMatch(/Not enough Adaptation Points/);
    expect(s.adaptations).toEqual(['hardySymbionts']);
  });

  const owns = (s: WorldState, ...ids: string[]) => (s.adaptations = [...ids]);

  it('Permeable membranes: base links +25 %; reinforced links stay at 3/s', () => {
    for (const has of [false, true]) {
      const s = bare();
      const a = add(s, 'a', 'vacuole', [0, 0, 0], 'niche', 'water');
      add(s, 'b', 'vacuole', [5, 0, 0], 'niche', 'water');
      const c = add(s, 'c', 'reserveVault', [0, 0, 6], 'niche', 'water');
      add(s, 'd', 'reserveVault', [6, 0, 6], 'niche', 'water');
      gift(s, a, 'store', 'water', 20);
      gift(s, c, 'store', 'water', 20);
      wire(s, 'l', 'a', 'out', 'b', 'in', 'water');
      wire(s, 'r', 'c', 'out', 'd', 'in', 'water', true);
      if (has) owns(s, 'permeableMembranes');
      new Simulation(s).tick();
      expect(s.links.l!.flow).toBeCloseTo(has ? 2.5 : 2, 9);
      expect(s.links.r!.flow).toBeCloseTo(3, 9);
    }
  });

  it('Thick cuticle: −30 % environmental damage', () => {
    for (const has of [false, true]) {
      const s = bare();
      const m = add(s, 'm', 'vacuole', [110, 0, 55], 'distal', 'water');
      s.regions.distal.pressure = 90;
      if (has) owns(s, 'thickCuticle');
      const sim = new Simulation(s);
      sim.tick();
      expect(100 - m.integrity).toBeCloseTo(INTEGRITY.damageHighStress * SIM.dt * (has ? 0.7 : 1), 9);
    }
  });

  it('Efficient enzymes: an enzyme-fed digester processes 15 % more food, yields follow the food', () => {
    for (const has of [false, true]) {
      const s = bare();
      const d = add(s, 'd', 'digester');
      put(d, 'food', 10, { sugar: 5, amino: 2, lipid: 1, fibre: 2 });
      recordSource(s, 'gift', 'food', 10, { sugar: 5, amino: 2, lipid: 1, fibre: 2 });
      gift(s, d, 'water', 'water', 5);
      gift(s, d, 'enzyme', 'enzyme', 5);
      if (has) owns(s, 'efficientEnzymes');
      runRecipes(s);
      const eaten = 10 - d.buffers.food!;
      expect(eaten).toBeCloseTo(1.8 * (has ? 1.15 : 1) * 0.25, 9);
      const out = (d.buffers.sugar ?? 0) + (d.buffers.amino ?? 0) + (d.buffers.lipid ?? 0) + (d.buffers.fibre ?? 0);
      expect(out).toBeCloseTo(eaten, 9);
      expect(checkInvariants(s).errors).toEqual([]);
    }
  });

  it('Deep vacuoles: storage +25 %, applied to existing and new storage; reset never destroys contents', () => {
    const s = bare(6);
    const v = add(s, 'v', 'vacuole', [0, 0, 0], 'niche', 'water');
    const rv = add(s, 'rv', 'reserveVault', [5, 0, 0], 'niche', 'water');
    s.adaptationPoints = 4;
    expect(cmd(s, { type: 'PurchaseAdaptation', id: 'deepVacuoles' })).toBeNull();
    expect([v.capScale, rv.capScale]).toEqual([1.25, 1.25]);
    gift(s, v, 'store', 'water', 50);
    gift(s, rv, 'store', 'water', 110);
    expect(checkInvariants(s).errors).toEqual([]);
    expect(cmd(s, { type: 'ResetAdaptations' })).toBeNull();
    expect(v.capScale).toBeCloseTo(50 / 40, 9);
    expect(rv.capScale).toBeCloseTo(1.1, 9);
    expect(checkInvariants(s).errors).toEqual([]);
    rv.buffers.store = 0;
    recordSource(s, 'gift', 'water', -110, null);
    applyStorageScale(s);
    expect(rv.capScale).toBe(1);
  });

  it('Hardy symbionts: starvation vitality loss −25 %', () => {
    for (const has of [false, true]) {
      const s = bare();
      const c = add(s, 'c', 'generalistColony');
      c.colony!.vitality = 50;
      if (has) owns(s, 'hardySymbionts');
      new Simulation(s).tick();
      expect(50 - c.colony!.vitality).toBeCloseTo(COLONY.thirstLoss * SIM.dt * (has ? 0.75 : 1), 9);
    }
  });

  it('Rapid germination: maturation −30 %', () => {
    for (const has of [false, true]) {
      const s = bare();
      const m = makeMachine('m', 'vacuole', 'niche', [0, 0, 0], 0, { paidCost: 6, gifted: false, fixed: false, mature: false });
      s.machines.m = m;
      if (has) owns(s, 'rapidGermination');
      new Simulation(s).tick();
      expect(m.maturation).toBeCloseTo(SIM.dt / (MACHINES.vacuole!.maturationSeconds * (has ? 0.7 : 1)), 9);
    }
  });

  it('Biofilm matrix: mucus barrier repair +25 %', () => {
    const dB: number[] = [];
    for (const has of [false, true]) {
      const s = bare();
      s.regions.distal.windows.mucus.fill(0.3 * SIM.dt);
      s.regions.distal.barrier = 50;
      if (has) owns(s, 'biofilmMatrix');
      runEnvironment(s, { colonies: [], absorbed: new Map(), gas: new Map() });
      dB.push(s.regions.distal.barrier - 50);
    }
    const mucusTerm = ENVIRONMENT.barrierMucus * SIM.dt;
    expect(dB[1]! - dB[0]!).toBeCloseTo(mucusTerm * 0.25 * 0.3 / 0.3, 6);
  });

  it('Immune memory: beacon cooldown −20 %', () => {
    const s = bare();
    s.adaptationPoints = 2;
    cmd(s, { type: 'PurchaseAdaptation', id: 'immuneMemory' });
    const b = add(s, 'b', 'immuneBeacon', [138, 0, 55.5], 'distal');
    b.beacon!.charge = 100;
    s.patches.push(makePatch('p', 'distal', 'distal-p2', 'filament', [144, 0, 48], 30));
    expect(cmd(s, { type: 'SendImmuneOrder', beacon: 'b', patch: 'p' })).toBeNull();
    expect(b.beacon!.cooldown).toBeCloseTo(45 * ADAPTATION_EFFECTS.immuneMemory, 9);
  });

  it('Balanced fermentation: 0.04/s of gas becomes SCFA, mass conserved', () => {
    const s = bare();
    s.adaptations = ['balancedFermentation'];
    const f = add(s, 'f', 'fermenter', [110, 0, 55], 'basin');
    gift(s, f, 'fibre', 'fibre', 5);
    gift(s, f, 'water', 'water', 5);
    runRecipes(s);
    expect(f.buffers.gas).toBeCloseTo(0.14 * 0.25, 12);
    expect(f.buffers.scfa).toBeCloseTo(0.4 * 0.25, 12);
    expect(checkInvariants(s).errors).toEqual([]);
  });

  it('Neural anticipation: forecasts +20 s', () => {
    const s = bare();
    s.adaptations = ['neuralAnticipation'];
    scheduleEvent(s, 'dryAfternoon');
    expect(s.host.event!.remaining).toBe(EVENTS.dryAfternoon!.forecastSeconds + 20);
  });

  it('Elastic membranes: link cap 18 → 23 m, cost per 5 m unchanged', () => {
    const s = bare();
    add(s, 'a', 'vacuole', [-10, 0, 0], 'niche', 'water');
    add(s, 'b', 'vacuole', [10, 0, 0], 'niche', 'water');
    expect(validateLink(s, 'a', 'out', 'b', 'in').ok).toBe(false);
    s.adaptations = ['elasticMembranes'];
    const v = validateLink(s, 'a', 'out', 'b', 'in');
    expect(v.ok && v.cost).toBe(linkCost(v.ok ? v.length : 0));
  });

  it('Symbiotic reserve: vacuoles gain the priority-fill policy only with the adaptation', () => {
    const s = bare();
    add(s, 'v', 'vacuole', [0, 0, 0], 'niche', 'water');
    expect(cmd(s, { type: 'SetMachineConfig', id: 'v', fillBelow: 10 })).toMatch(/Symbiotic reserve/);
    s.adaptations = ['symbioticReserve'];
    expect(cmd(s, { type: 'SetMachineConfig', id: 'v', fillBelow: 10 })).toBeNull();
  });

  it('AP reset/refund: only from Stage 6, exactly once, refunds every AP spent', () => {
    const s = bare(5);
    s.adaptationPoints = 6;
    cmd(s, { type: 'PurchaseAdaptation', id: 'permeableMembranes' });
    cmd(s, { type: 'PurchaseAdaptation', id: 'immuneMemory' });
    expect(s.adaptationPoints).toBe(3);
    expect(cmd(s, { type: 'ResetAdaptations' })).toMatch(/Stage 6/);
    s.stage = 6;
    expect(cmd(s, { type: 'ResetAdaptations' })).toBeNull();
    expect(s.adaptationPoints).toBe(6);
    expect(s.adaptations).toEqual([]);
    cmd(s, { type: 'PurchaseAdaptation', id: 'thickCuticle' });
    expect(cmd(s, { type: 'ResetAdaptations' })).toMatch(/already been used/);
    expect(s.adaptationPoints).toBe(4);
  });
});

describe('Stage 5 gate (spec §4, §7.3, §11)', () => {
  it('is all four regions R ≥ 65, three guilds viable, 30 water and 30 mixed in real storage, held 15 s', () => {
    const g = STAGE_GATES.find((x) => x.stage === 5)!;
    expect(g.holdSeconds).toBe(STAGE5.hold);
    expect(g.conditions.map((c) => c.metric)).toEqual(['recoveryMin', 'guildsViable', 'stored', 'stored']);
  });

  /** A world that meets every Stage 5 condition except storage (filled by the test). */
  function ready(): { s: WorldState; sim: Simulation; water: MachineState; mixed: MachineState } {
    const s = bare();
    const regions: RegionId[] = ['niche', 'villus', 'basin', 'distal'];
    const guilds = ['generalistColony', 'fibreColony', 'proteinColony', 'generalistColony'];
    regions.forEach((r, i) => {
      const c = add(s, `c-${r}`, guilds[i]!, [0, 0, 0], r);
      c.colony!.vitality = 90;
      c.colony!.population = 90;
    });
    const water = add(s, 'wv', 'reserveVault', [0, 0, 0], 'villus', 'water');
    const mixed = add(s, 'mv', 'vacuole', [0, 0, 0], 'distal', 'mixed');
    const sim = new Simulation(s);
    return { s, sim, water, mixed };
  }

  function keepFed(s: WorldState): void {
    for (const m of Object.values(s.machines)) {
      if (!m.colony) continue;
      for (const p of MACHINES[m.defId]!.pools) {
        if (p.id === 'mixed' || p.resource === 'scfa' || p.resource === 'waste') continue;
        const need = 6 - (m.buffers[p.id] ?? 0);
        if (need > 0) gift(s, m, p.id, p.resource as ResourceId, need);
      }
      for (const out of ['scfa', 'waste']) if ((m.buffers[out] ?? 0) > 0) m.buffers[out] = 0, (s.ledger.sinks[`drain:${out}`] = (s.ledger.sinks[`drain:${out}`] ?? 0));
    }
    for (const r of Object.values(s.regions)) {
      r.hydration = 95;
      r.nutrients = 95;
      r.barrier = 90;
    }
  }

  it('counts only storage buffers; completes after 15 s simultaneous, with a 1 s grace; rewards once', () => {
    const { s, sim, water, mixed } = ready();
    run(sim, 3, keepFed);
    expect(conditionValue(s, { metric: 'recoveryMin', gte: 65, label: '' })).toBeGreaterThanOrEqual(65);
    // Water held in a colony port buffer is not storage.
    expect(storedIn(s, 'water')).toBe(0);
    gift(s, water, 'store', 'water', 30);
    gift(s, mixed, 'store', 'mixed', 29.9);
    run(sim, 20, keepFed);
    expect(s.progress.gatesCompleted).not.toContain(5);
    gift(s, mixed, 'store', 'mixed', 0.1);
    const ap = s.adaptationPoints;
    run(sim, 10, keepFed);
    expect(s.progress.holds['gate-5']).toBeGreaterThan(9);
    expect(s.progress.gatesCompleted).not.toContain(5);
    run(sim, 6, keepFed);
    expect(s.progress.gatesCompleted).toContain(5);
    expect(s.stage).toBe(6);
    expect(s.adaptationPoints).toBe(ap + 3);
    expect(s.progress.openGates).toContain('final-console');
    expect(finaleReadiness(s).every((r) => r.ok)).toBe(true);
    run(sim, 5, keepFed);
    expect(s.adaptationPoints).toBe(ap + 3);
  });

  it('a region without a beneficial colony is capped at R 55 (a defensive colony alone does not lift it)', () => {
    const s = bare();
    const d = add(s, 'def', 'defensiveColony', [110, 0, 55], 'distal');
    d.colony!.vitality = 90;
    d.colony!.population = 90;
    for (const r of Object.values(s.regions)) Object.assign(r, { hydration: 95, nutrients: 95, barrier: 95, pathogen: 0, pressure: 0 });
    const sim = new Simulation(s);
    run(sim, 2, (st) => {
      const m = st.machines.def!;
      for (const [p, r] of [['sugar', 'sugar'], ['mucus', 'mucus'], ['water', 'water']] as const) if ((m.buffers[p] ?? 0) < 3) gift(st, m, p, r, 3);
    });
    expect(s.regions.distal.recovery).toBeLessThanOrEqual(ENVIRONMENT.desertedCap + 1e-9);
    expect(conditionValue(s, { metric: 'recoveryMin', gte: 65, label: '' })).toBeLessThanOrEqual(55);
  });
});

describe('Stage 5 events and the distal balance fix', () => {
  it('Stress signal: colonies eat ×1.10 for the same yield, pathogens ×1.25, pressure +0.1/s — only while active', () => {
    const s = bare();
    const c = add(s, 'c', 'generalistColony');
    gift(s, c, 'sugar', 'sugar', 5);
    gift(s, c, 'water', 'water', 5);
    scheduleEvent(s, 'stressSignal');
    s.host.event!.phase = 'active';
    expect(activeModifiers(s)).toMatchObject({ demand: 1.1, pathogenGrowth: 1.25, pressure: 0.1 });
    runRecipes(s);
    expect(5 - c.buffers.sugar!).toBeCloseTo(0.25 * 1.1 * 0.25, 12);
    s.host.event = null;
    expect(activeModifiers(s).demand).toBe(1);
    runRecipes(s);
    expect(5 - c.buffers.sugar!).toBeCloseTo(0.25 * 1.1 * 0.25 + 0.25 * 0.25, 12);
  });

  it('an untended distal colon plateaus (P ≈ 65, B ≥ 20) instead of collapsing to B 0 / P 100', () => {
    const s = createNewGame('m5-neglect');
    unlockRegion(s, 'villus');
    unlockRegion(s, 'basin');
    unlockRegion(s, 'distal');
    const sim = new Simulation(s);
    run(sim, 900);
    const d = s.regions.distal;
    expect(d.pathogen).toBeLessThanOrEqual(PATHOGENS.carryingP + 2);
    expect(d.pathogen).toBeGreaterThan(50);
    expect(d.barrier).toBeGreaterThanOrEqual(ENVIRONMENT.barrierScarFloor - 1e-9);
    // Below the integrity-damage line: neglect alone does not wreck structures.
    expect(d.pathogen).toBeLessThanOrEqual(INTEGRITY.stressPathogen);
    // And it is recoverable: healing terms still raise the barrier from the scar floor.
    d.windows.mucus.fill(0.3 * SIM.dt);
    const b0 = d.barrier;
    runEnvironment(s, { colonies: [], absorbed: new Map(), gas: new Map() });
    expect(d.barrier).toBeGreaterThan(b0);
    void runPathogens;
  });
});

describe('Objectives do not depend on coordinates or IDs (spec §18.3 non-reference layout)', () => {
  it('a mirrored, differently ordered Stage 1 factory on other pads still opens the Stage 1 gate', () => {
    const sim = new Simulation(createNewGame('non-reference'));
    const s = sim.state;
    // Burn some IDs first so nothing matches the reference run's IDs.
    for (let i = 0; i < 7; i++) s.nextId++;
    const vacSpot = findSpot(s, 'vacuole', 'pad-west-shelf', [-16, -4])!;
    const splitSpot = findSpot(s, 'distributor', 'pad-central', [6, 4])!;
    expect(vacSpot).not.toBeNull();
    const steps = [
      // Same first guided link (the opening requires it), then a different arrangement.
      STAGE1_SCRIPT[0]!,
      STAGE1_SCRIPT[1]!,
      { at: 70, label: 'store fibre in a vacuole on the west shelf instead of the overflow', commands: () => [{ type: 'PlaceMachine', defId: 'vacuole', position: vacSpot, yaw: Math.PI / 2 } as GameCommand] },
      {
        at: 80,
        label: 'fibre → vacuole; amino → uptake B; lipid → uptake A (swapped sockets)',
        commands: (st: WorldState) => {
          const v = Object.values(st.machines).find((m) => m.defId === 'vacuole')!.id;
          return [
            { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'fibreOut', target: v, targetPort: 'in' },
            { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'aminoOut', target: 'sock-uptake-b', targetPort: 'in' },
            { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'lipidOut', target: 'sock-uptake-a', targetPort: 'in' },
          ] as GameCommand[];
        },
      },
      { at: 150, label: 'sugar distributor on the east side of the central pad', commands: () => [{ type: 'PlaceMachine', defId: 'distributor', position: splitSpot, yaw: Math.PI } as GameCommand] },
      {
        at: 160,
        label: 'sugar → distributor → colony + host uptake',
        commands: (st: WorldState) => {
          const d = Object.values(st.machines).find((m) => m.defId === 'distributor' && !m.gifted)!.id;
          const guided = Object.values(st.links).find((l) => l.source === 'start-digester' && l.sourcePort === 'sugarOut')!;
          return [
            { type: 'RemoveLink', id: guided.id },
            { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: d, targetPort: 'in' },
            { type: 'ConnectPorts', source: d, sourcePort: 'outB', target: 'start-colony', targetPort: 'sugarIn' },
            { type: 'ConnectPorts', source: d, sourcePort: 'outA', target: 'sock-host-uptake', targetPort: 'in' },
          ] as GameCommand[];
        },
      },
    ];
    const log = runScript(sim, steps, 600, (st) => st.progress.gatesCompleted.includes(1));
    for (const l of log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
    expect(s.progress.gatesCompleted).toContain(1);
    // Different IDs and coordinates from the reference factory.
    const ids = Object.keys(s.machines).filter((id) => id.startsWith('m-'));
    expect(ids).not.toContain('m-5');
    expect(checkInvariants(s).errors).toEqual([]);
  });
});
