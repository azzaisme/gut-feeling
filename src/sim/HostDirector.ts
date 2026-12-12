/**
 * Host director (spec §2, §6.2, §8): the opening timeline, the seeded event schedule (the authored
 * First meal in Stage 1) and host supply to collectors at designated inflow sockets. Each packet
 * is allocated exactly once; what a full collector cannot hold spills to waste with a warning.
 */
import { ECONOMY, HOST, SIM } from '../data/balance';
import { EVENTS, OPENING } from '../data/events';
import { NICHE } from '../data/niche';
import { earnBiomass, recordSink, recordSource } from './ResourceLedger';
import { foodFromMix, getDef, put, room } from './Pools';
import type { FoodLedger, MachineState, RegionId } from './types';
import { isFedViable } from './Colonies';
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

function deliver(state: WorldState, region: RegionId, food: number, water: number, mix: Readonly<FoodLedger>): void {
  const sites = intakeSites(state, region);
  if (sites.length === 0) return;
  const perFood = food / sites.length;
  const perWater = water / sites.length;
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
      }
    }
    if (perWater > 0) {
      recordSource(state, 'host', 'water', perWater, null);
      const fit = Math.min(perWater, room(c, def, intake.waterPool));
      put(c, intake.waterPool, fit, null);
      if (perWater - fit > 1e-9) recordSink(state, 'spill', 'water', perWater - fit, null);
    }
  }
}

/** Starts the forecast of an event (no overlap with another major event). */
export function scheduleEvent(state: WorldState, id: string): boolean {
  const def = EVENTS[id];
  if (!def || state.host.event) return false;
  state.host.event = { id, phase: 'forecast', remaining: def.forecastSeconds, deliveredFood: 0, deliveredWater: 0 };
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

export function runHost(state: WorldState): void {
  const dt = SIM.dt;
  state.host.spilling = false;
  runOpening(state);
  for (const region of ['niche'] as RegionId[]) {
    if (!state.regions[region].unlocked) continue;
    if (state.host.quiet) deliver(state, region, HOST.quietFood * dt, HOST.quietWater * dt, HOST.quietMix);
  }
  const ev = state.host.event;
  if (!ev) return;
  const def = EVENTS[ev.id];
  if (!def) {
    state.host.event = null;
    return;
  }
  if (ev.phase === 'active') {
    const food = (def.foodTotal / def.activeSeconds) * dt;
    const water = (def.waterTotal / def.activeSeconds) * dt;
    deliver(state, 'niche', food, water, def.composition);
    ev.deliveredFood += food;
    ev.deliveredWater += water;
  }
  ev.remaining -= dt;
  if (ev.remaining > 1e-9) return;
  if (ev.phase === 'forecast') {
    ev.phase = 'active';
    ev.remaining = def.activeSeconds;
  } else if (ev.phase === 'active') {
    ev.phase = 'recovery';
    ev.remaining = def.recoverySeconds;
    // Quiet baseline supply continues after the opening meal (spec §6.2).
    state.host.quiet = true;
  } else {
    // Result: the ecosystem buffered the event if a colony in the region is fed and viable.
    const ok = Object.values(state.machines).some((m) => m.region === 'niche' && m.colony && (def.success === 'colonyViable' ? isFedViable(m.colony) : !m.colony.dormant && m.colony.feed >= 0.5));
    const first = ok && !state.host.succeeded.includes(ev.id);
    if (first) {
      state.host.succeeded.push(ev.id);
      state.adaptationPoints += ECONOMY.firstEventAP;
    } else if (ok) {
      earnBiomass(state, 'event', ECONOMY.repeatEventBiomass);
    }
    state.host.results.push({
      id: ev.id,
      time: state.time,
      success: ok,
      summary: ok ? `${def.name} buffered: the colony stayed fed${first ? ' (+1 AP)' : ''}.` : `${def.name}: no colony was fed at the end. No penalty — store food during meals.`,
    });
    state.host.event = null;
  }
}

export function inflowSocketAt(x: number, z: number): (typeof NICHE.inflowSockets)[number] | null {
  for (const s of NICHE.inflowSockets) {
    if (Math.hypot(s.position[0] - x, s.position[2] - z) <= 0.01) return s;
  }
  return null;
}
