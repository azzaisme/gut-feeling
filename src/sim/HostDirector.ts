/**
 * Host director (spec §2, §6.2, §7.3, §8): the opening timeline, the seeded EventScheduler and
 * host supply to every accessible collector site. Each packet is allocated exactly once: a site's
 * quiet water is split between its tissue seep (if it has one) and its collectors; what a full
 * buffer cannot hold spills to waste with a warning.
 *
 * EventScheduler (spec §8.2): forecast → active → recovery → result. One event at a time, so a
 * major event never overlaps another. The First meal is authored; from Stage 2 the first event of
 * each stage is authored (Breakfast), later ones use weighted seeded selection with a two-event
 * anti-repeat window. All timing is simulation time, so pausing freezes every timer; the scheduler
 * stays frozen until the opening meal has resolved.
 */
import { ECONOMY, HOST, SCHEDULER, SIM } from '../data/balance';
import { EVENTS, OPENING, type HostEventDef } from '../data/events';
import { INFLOW_SITES, PERISTALTIC_BANDS } from '../data/world';
import { activeModifiers } from './EventModifiers';
import { finaleActive, finaleSupply } from './Finale';
import { seedPatch } from './Pathogens';
import { REGIONS } from '../data/regions';
import { ADAPTATION_EFFECTS } from '../data/upgrades';
import { earnBiomass, recordSink, recordSource } from './ResourceLedger';
import { foodFromMix, getDef, put, room } from './Pools';
import { REGION_IDS, type FoodLedger, type MachineState, type RegionId } from './types';
import type { Random } from './Random';
import type { WorldState } from './WorldState';

/** Collectors sitting on an inflow socket in a region, in stable order. */
export function intakeSites(state: WorldState, region: RegionId): MachineState[] {
  const out: MachineState[] = [];
  for (const m of Object.values(state.machines)) {
    const def = getDef(m);
    if (def.hostIntake && m.region === region && m.maturation >= 1) out.push(m);
  }
  return out;
}

/** Tissue seeps (host water sources) of a region. */
export function seepsIn(state: WorldState, region: RegionId): MachineState[] {
  const out: MachineState[] = [];
  for (const m of Object.values(state.machines)) if (m.region === region && getDef(m).hostSeep) out.push(m);
  return out;
}

/** Quiet supply per site for the current stage (spec §6.2, §7.3). */
export function quietSupply(stage: number): { food: number; water: number } {
  let q: { food: number; water: number } = { food: HOST.quietFood, water: HOST.quietWater };
  for (const row of HOST.quietByStage) if (stage >= row.fromStage) q = { food: row.food, water: row.water };
  return q;
}

/** Authored quiet composition of a region's collector site. */
export function siteMix(region: RegionId): Readonly<FoodLedger> {
  return HOST.siteMix[region];
}

/** Regions with an authored collector site that are accessible now. */
export function accessibleSites(state: WorldState): RegionId[] {
  return REGION_IDS.filter((r) => state.regions[r].unlocked && INFLOW_SITES.some((s) => s.region === r));
}

/** Deliver host food/water to a region's collectors; returns food spilled. */
function deliverToCollectors(state: WorldState, region: RegionId, food: number, water: number, mix: Readonly<FoodLedger>): number {
  const sites = intakeSites(state, region);
  if (sites.length === 0) return 0;
  const perFood = food / sites.length;
  const perWater = water / sites.length;
  let spilled = 0;
  for (const c of sites) {
    const def = getDef(c);
    const intake = def.hostIntake;
    if (!intake) continue;
    if (perFood > 0) {
      const comp = foodFromMix(perFood, mix);
      recordSource(state, 'host', 'food', perFood, comp);
      const fit = Math.min(perFood, room(c, def, intake.foodPool));
      const k = perFood > 0 ? fit / perFood : 0;
      const kept: FoodLedger = { sugar: comp.sugar * k, amino: comp.amino * k, lipid: comp.lipid * k, fibre: comp.fibre * k };
      put(c, intake.foodPool, fit, kept);
      const spill = perFood - fit;
      if (spill > 1e-9) {
        recordSink(state, 'spill', 'food', spill, { sugar: comp.sugar - kept.sugar, amino: comp.amino - kept.amino, lipid: comp.lipid - kept.lipid, fibre: comp.fibre - kept.fibre });
        state.host.spilling = true;
        spilled += spill;
      }
    }
    if (perWater > 0) {
      recordSource(state, 'host', 'water', perWater, null);
      const fit = Math.min(perWater, room(c, def, intake.waterPool));
      put(c, intake.waterPool, fit, null);
      if (perWater - fit > 1e-9) recordSink(state, 'spill', 'water', perWater - fit, null);
    }
  }
  return spilled;
}

/** Quiet supply of one site this tick: seep share first, the rest to its collectors. */
function deliverQuiet(state: WorldState, region: RegionId): void {
  const dt = SIM.dt;
  const q = quietSupply(state.stage);
  // Event supply multipliers (Quiet sleep: food ×.35, water ×.65) apply to the whole site share.
  const mods = activeModifiers(state);
  let water = q.water * mods.quietWater * dt;
  const seeps = seepsIn(state, region);
  if (seeps.length > 0) {
    const share = Math.min(water, HOST.seepWater * dt);
    water -= share;
    const per = share / seeps.length;
    for (const s of seeps) {
      const hs = getDef(s).hostSeep;
      if (!hs) continue;
      recordSource(state, 'host', 'water', per, null);
      const fit = Math.min(per, room(s, getDef(s), hs.pool));
      put(s, hs.pool, fit, null);
      if (per - fit > 1e-9) recordSink(state, 'spill', 'water', per - fit, null);
    }
  }
  deliverToCollectors(state, region, q.food * mods.quietFood * dt, water, siteMix(region));
}

/** Peristaltic band an event would mark: the accessible band holding the most links (stable). */
export function pickBand(state: WorldState): string | null {
  let best: string | null = null;
  let bestN = -1;
  for (const b of PERISTALTIC_BANDS) {
    if (!state.regions[b.region].unlocked) continue;
    let n = 0;
    for (const l of Object.values(state.links)) if (state.machines[l.source]?.region === b.region) n++;
    if (n > bestN) {
      best = b.id;
      bestN = n;
    }
  }
  return best;
}

/** Starts the forecast of an event; refuses while another event runs (majors never overlap). */
export function scheduleEvent(state: WorldState, id: string): boolean {
  const def = EVENTS[id];
  if (!def || state.host.event) return false;
  const target = def.modifiers?.linkThrottle !== undefined ? pickBand(state) : null;
  // Neural anticipation (spec §6.4): forecasts arrive 20 s earlier.
  const forecast = def.forecastSeconds + (state.adaptations.includes('neuralAnticipation') ? ADAPTATION_EFFECTS.neuralAnticipation : 0);
  state.host.event = { id, phase: 'forecast', remaining: forecast, deliveredFood: 0, deliveredWater: 0, spilledFood: 0, startedAt: state.time, target };
  return true;
}

/** Opening (spec §2 step 3–4): one natural droplet wakes the digester and gifts the reserve once. */
function runOpening(state: WorldState): void {
  const o = state.opening;
  if (!o.arrived && state.time >= OPENING.arrivalLineAt) o.arrived = true;
  if (!o.dropletDone && state.time >= OPENING.dropletAt) {
    o.dropletDone = true;
    for (const r of ['sugar', 'water'] as const) {
      for (const g of OPENING.reserve[r]) {
        const m = state.machines[g.machine];
        if (!m) continue;
        const def = getDef(m);
        const q = Math.min(g.amount, room(m, def, g.pool));
        if (q <= 0) continue;
        put(m, g.pool, q, null);
        recordSource(state, 'gift', r, q, null);
      }
    }
    const dig = state.machines['start-digester'];
    if (dig) dig.awake = true;
  }
  if (!o.mealScheduled && (o.guidedSugarDone || state.time >= OPENING.mealFallbackAt)) {
    if (scheduleEvent(state, 'firstMeal')) o.mealScheduled = true;
  }
}

const regionName = (r: RegionId) => REGIONS[r].name;

function listNames(rs: readonly RegionId[]): string {
  const names = rs.map(regionName);
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function fedColonyIn(state: WorldState, region: RegionId): boolean {
  return Object.values(state.machines).some((m) => m.region === region && m.colony && m.maturation >= 1 && !m.colony.dormant && m.colony.feed >= 0.5);
}

function hasColonyIn(state: WorldState, region: RegionId): boolean {
  return Object.values(state.machines).some((m) => m.region === region && !!m.colony && m.maturation >= 1);
}

/** Evaluate an event's result predicate (spec §8.2): which regions struggled. */
export function evaluateEvent(state: WorldState, def: HostEventDef, spilledFood: number, deliveredFood: number, target: string | null = null): { ok: boolean; struggled: RegionId[]; detail: string } {
  const s = def.success;
  if (s.kind === 'bloomContained') {
    const nest = target ? state.patches.find((p) => p.id === target) : undefined;
    const seeded = def.bloom?.strength ?? 20;
    if (!target) return { ok: true, struggled: [], detail: 'the bloom found no weak tissue to settle on' };
    if (!nest) return { ok: true, struggled: [], detail: 'the nest was cleared' };
    const ok = nest.strength <= s.fraction * seeded + 1e-9;
    return { ok, struggled: ok ? [] : [nest.region], detail: ok ? `the nest shrank to ${Math.round(nest.strength)}` : `the nest in the ${REGIONS[nest.region].name} is still at ${Math.round(nest.strength)}` };
  }
  if (s.kind === 'colonyFed') {
    const ok = Object.values(state.machines).some((m) => m.region === 'niche' && m.colony && !m.colony.dormant && m.colony.feed >= 0.5);
    return { ok, struggled: ok ? [] : ['niche'], detail: ok ? 'the colony stayed fed' : 'no colony was fed at the end' };
  }
  const regions = accessibleSites(state);
  const struggled: RegionId[] = [];
  if (s.kind === 'mealBuffered') {
    for (const r of regions) if (intakeSites(state, r).length > 0 && !fedColonyIn(state, r)) struggled.push(r);
    const spillOk = deliveredFood <= 0 || spilledFood <= s.spillLimit * deliveredFood + 1e-9;
    const ok = struggled.length === 0 && spillOk && regions.some((r) => fedColonyIn(state, r));
    const spillText = `${spilledFood.toFixed(1)} of ${deliveredFood.toFixed(0)} food spilled`;
    const detail = ok
      ? `${listNames(regions.filter((r) => fedColonyIn(state, r)))} kept colonies fed (${spillText})`
      : struggled.length
        ? `${listNames(struggled)} had no fed colony at the end (${spillText})`
        : !spillOk
          ? `collectors overflowed: ${spillText}`
          : 'no colony was fed at the end';
    return { ok, struggled, detail };
  }
  if (s.kind === 'coloniesFed' || s.kind === 'pressureHeld') {
    const colonyRegions = regions.filter((r) => hasColonyIn(state, r));
    for (const r of colonyRegions) {
      const tooHigh = s.kind === 'pressureHeld' && state.regions[r].pressure >= s.maxPressure;
      if (!fedColonyIn(state, r) || tooHigh) struggled.push(r);
    }
    // Pressure counts in every accessible region, colonies or not (an empty basin can still bloat).
    if (s.kind === 'pressureHeld') for (const r of regions) if (!struggled.includes(r) && state.regions[r].pressure >= s.maxPressure) struggled.push(r);
    const spillOk = s.kind !== 'pressureHeld' || deliveredFood <= 0 || spilledFood <= s.spillLimit * deliveredFood + 1e-9;
    const ok = struggled.length === 0 && spillOk && colonyRegions.length > 0;
    const press = regions.filter((r) => state.regions[r].pressure > 15).map((r) => `${regionName(r)} G ${Math.round(state.regions[r].pressure)}`).join(', ');
    const pText = s.kind === 'pressureHeld' ? (press ? ` · pressure ${press}` : ' · pressure low everywhere') : '';
    const detail = ok
      ? `${listNames(colonyRegions)} kept colonies fed${pText}`
      : struggled.length
        ? `${listNames(struggled)} ${s.kind === 'pressureHeld' ? 'went hungry or over pressure' : 'ran out of feed'}${pText}`
        : !spillOk
          ? `collectors overflowed: ${spilledFood.toFixed(1)} of ${deliveredFood.toFixed(0)} food spilled`
          : 'no colonies to keep fed';
    return { ok, struggled, detail };
  }
  for (const r of regions) {
    if (!hasColonyIn(state, r)) continue;
    if (state.regions[r].hydration < s.hydration - 1e-9 || !fedColonyIn(state, r)) struggled.push(r);
  }
  const ok = struggled.length === 0 && regions.some((r) => hasColonyIn(state, r));
  const hyd = regions.map((r) => `${regionName(r)} H ${Math.round(state.regions[r].hydration)}`).join(', ');
  return { ok, struggled, detail: ok ? `hydration held (${hyd})` : struggled.length ? `${listNames(struggled)} dried out or went hungry (${hyd})` : 'no colonies to keep hydrated' };
}

function runEvent(state: WorldState): void {
  const dt = SIM.dt;
  const ev = state.host.event;
  if (!ev) return;
  const def = EVENTS[ev.id];
  if (!def) {
    state.host.event = null;
    return;
  }
  if (ev.phase === 'active') {
    const regions: RegionId[] = def.scope === 'niche' ? ['niche'] : accessibleSites(state);
    for (const r of regions) {
      const food = def.foodRate * dt;
      const water = def.waterRate * dt;
      const delivered = intakeSites(state, r).length > 0;
      ev.spilledFood += deliverToCollectors(state, r, food, water, def.composition);
      if (delivered) {
        ev.deliveredFood += food;
        ev.deliveredWater += water;
      }
    }
  }
  ev.remaining -= dt;
  if (ev.remaining > 1e-9) return;
  if (ev.phase === 'forecast') {
    ev.phase = 'active';
    ev.remaining = def.activeSeconds;
    if (def.bloom) ev.target = seedBloom(state, def.bloom.strength);
  } else if (ev.phase === 'active') {
    ev.phase = 'recovery';
    ev.remaining = def.recoverySeconds;
    // Quiet baseline supply continues after the opening meal (spec §6.2).
    state.host.quiet = true;
  } else {
    const res = evaluateEvent(state, def, ev.spilledFood, ev.deliveredFood, ev.target);
    const first = res.ok && !state.host.succeeded.includes(ev.id);
    if (res.ok) state.stats.eventsBuffered += 1;
    let reward: 'ap' | 'biomass' | 'none' = 'none';
    if (first) {
      state.host.succeeded.push(ev.id);
      state.adaptationPoints += ECONOMY.firstEventAP;
      reward = 'ap';
    } else if (res.ok) {
      earnBiomass(state, 'event', ECONOMY.repeatEventBiomass);
      reward = 'biomass';
    }
    const rewardText = reward === 'ap' ? ` (+${ECONOMY.firstEventAP} AP)` : reward === 'biomass' ? ` (+${ECONOMY.repeatEventBiomass} Biomass)` : '';
    state.host.results.push({
      id: ev.id,
      time: state.time,
      success: res.ok,
      summary: res.ok ? `${def.name} buffered: ${res.detail}${rewardText}.` : `${def.name}: ${res.detail}. No penalty — ${def.tip}`,
      struggled: res.struggled,
      reward,
    });
    if (state.host.results.length > 40) state.host.results.splice(0, state.host.results.length - 40);
    state.host.event = null;
  }
}

/**
 * Residual bloom (spec §8.2): one visible nest on a valid weak colon patch — the open colon region
 * (basin or distal) with the lowest barrier, on its first free non-gate anchor. Returns the patch id.
 */
export function seedBloom(state: WorldState, strength: number): string | null {
  const colon = (['distal', 'basin'] as RegionId[]).filter((r) => state.regions[r].unlocked).sort((a, b) => state.regions[a].barrier - state.regions[b].barrier);
  for (const r of colon) {
    for (const a of REGIONS[r].anchors) {
      if (a.gate) continue;
      const p = seedPatch(state, a.id, strength, true);
      if (p) return p.id;
    }
  }
  return null;
}

/** Weighted seeded choice among eligible events with the anti-repeat window (spec §8.2). */
export function pickEvent(state: WorldState, rng: Random): string | null {
  const sch = state.host.scheduler;
  const authored = SCHEDULER.authoredFirst[state.stage];
  if (authored && !sch.authoredDone.includes(state.stage) && EVENTS[authored]) return authored;
  const eligible = Object.values(EVENTS).filter((e) => e.weight > 0 && e.stage <= state.stage);
  if (eligible.length === 0) return null;
  let pool = eligible.filter((e) => !sch.history.slice(-SCHEDULER.antiRepeat).includes(e.id));
  // With few event types the full window would exclude everything: relax to "never twice in a row".
  if (pool.length === 0) pool = eligible.filter((e) => sch.history[sch.history.length - 1] !== e.id);
  if (pool.length === 0) pool = eligible;
  const total = pool.reduce((t, e) => t + e.weight, 0);
  let x = rng.next() * total;
  for (const e of pool) {
    x -= e.weight;
    if (x < 0) return e.id;
  }
  return pool[pool.length - 1]?.id ?? null;
}

/** Seeded scheduler: draws the next gap, then the next event, once the opening has resolved. */
function runScheduler(state: WorldState, rng: Random): void {
  const h = state.host;
  const sch = h.scheduler;
  if (h.event) return;
  // Suspended from Begin until the final test is decided (spec §11.1).
  if (finaleActive(state)) return;
  // Frozen during the opening (until the First meal resolves) and during Stage 1.
  if (!h.results.some((r) => r.id === 'firstMeal')) return;
  if (state.stage < 2) return;
  if (sch.nextAt === null) {
    const authoredPending = !!SCHEDULER.authoredFirst[state.stage] && !sch.authoredDone.includes(state.stage);
    // The authored first event of a stage is timed from when that stage's region opened.
    const region = REGION_IDS.find((r) => REGIONS[r].stage === state.stage);
    const since = (region && state.progress.regionUnlockedAt[region]) ?? state.time;
    const gap = SCHEDULER.firstGapAfterUnlock[state.stage];
    sch.nextAt = authoredPending && gap !== undefined ? Math.max(state.time, since + gap) : state.time + rng.range(SCHEDULER.gapMin, SCHEDULER.gapMax);
    return;
  }
  if (state.time + 1e-9 < sch.nextAt) return;
  const id = pickEvent(state, rng);
  if (!id || !scheduleEvent(state, id)) return;
  if (SCHEDULER.authoredFirst[state.stage] === id && !sch.authoredDone.includes(state.stage)) sch.authoredDone.push(state.stage);
  sch.history.push(id);
  if (sch.history.length > 16) sch.history.splice(0, sch.history.length - 16);
  sch.nextAt = null;
}

export function runHost(state: WorldState, rng: Random): void {
  state.host.spilling = false;
  runOpening(state);
  if (state.host.quiet) for (const region of accessibleSites(state)) deliverQuiet(state, region);
  runEvent(state);
  runFinaleSupply(state);
  runScheduler(state, rng);
}

/** Final-test phase intake (spec §11.1 Dinner, Return to normal): every accessible collector site. */
function runFinaleSupply(state: WorldState): void {
  const sup = finaleSupply(state);
  if (!sup) return;
  const dt = SIM.dt;
  for (const r of accessibleSites(state)) deliverToCollectors(state, r, sup.food * dt, sup.water * dt, sup.composition);
}

export function inflowSocketAt(x: number, z: number): (typeof INFLOW_SITES)[number] | null {
  for (const s of INFLOW_SITES) {
    if (Math.hypot(s.position[0] - x, s.position[2] - z) <= 0.01) return s;
  }
  return null;
}
