/**
 * Regional state H/N/B/P/G/R (spec §7.2) and machine integrity (incl. acid floods). Patch dynamics
 * live in sim/Pathogens.ts and run first; P here is the capped sum of the updated patch strengths.
 * Inputs are the actual feed delivered and the actual tissue sink amounts of this tick, kept in
 * persisted rolling windows. All regional updates are computed first and committed together.
 */
import { ECONOMY, ENVIRONMENT, INTEGRITY, SIM } from '../data/balance';
import { EVENTS } from '../data/events';
import { ACID_ZONES, inAcidZone, type AcidZone } from '../data/world';
import { regionalP } from './Pathogens';
import { DIVERSITY_GUILDS, isFedViable } from './Colonies';
import { activeModifiers } from './EventModifiers';
import type { ColonyFeed, RecipeTickResult } from './Recipes';
import { REGION_IDS, type RegionId, type RegionState } from './types';
import type { WorldState } from './WorldState';
import { ADAPTATION_EFFECTS } from '../data/upgrades';

function sum(a: readonly number[]): number {
  let t = 0;
  for (const v of a) t += v;
  return t;
}

const clamp = (v: number, lo = 0, hi = 100) => (v < lo ? lo : v > hi ? hi : v);

export function runEnvironment(state: WorldState, recipes: RecipeTickResult): void {
  const dt = SIM.dt;
  const E = ENVIRONMENT;
  const mods = activeModifiers(state);
  // Biofilm matrix (spec §6.4): mucus barrier repair +25 %.
  const mucusK = state.adaptations.includes('biofilmMatrix') ? ADAPTATION_EFFECTS.biofilmMatrix : 1;
  const feedsByRegion = new Map<RegionId, ColonyFeed[]>();
  for (const f of recipes.colonies) {
    const list = feedsByRegion.get(f.machine.region);
    if (list) list.push(f);
    else feedsByRegion.set(f.machine.region, [f]);
  }
  const next: Partial<Record<RegionId, Omit<RegionState, 'windows' | 'derived' | 'id' | 'unlocked'>>> = {};
  for (const id of REGION_IDS) {
    const r = state.regions[id];
    if (!r.unlocked) continue;
    const feeds = feedsByRegion.get(id) ?? [];
    const w = r.windows;
    const i = w.cursor;
    let fd = 0, fq = 0, wd = 0, wq = 0;
    for (const f of feeds) {
      fd += f.deliveredFeed;
      fq += f.desiredFeed;
      wd += f.deliveredWater;
      wq += f.desiredWater;
    }
    w.feedDelivered[i % w.feedDelivered.length] = fd;
    w.feedDesired[i % w.feedDesired.length] = fq;
    w.waterDelivered[i % w.waterDelivered.length] = wd;
    w.waterDesired[i % w.waterDesired.length] = wq;
    const sinks = recipes.absorbed.get(id);
    w.absorb[i % w.absorb.length] = sinks?.absorb ?? 0;
    w.heal[i % w.heal.length] = (sinks?.heal ?? 0) * E.sugarHealingWeight;
    w.mucus[i % w.mucus.length] = sinks?.mucus ?? 0;
    w.cursor = i + 1;

    const active = feeds.length > 0;
    const desired = sum(w.feedDesired);
    const wDesired = sum(w.waterDesired);
    const F = active && desired > 0 ? Math.min(1, sum(w.feedDelivered) / desired) : 0;
    const W = active && wDesired > 0 ? Math.min(1, sum(w.waterDelivered) / wDesired) : 0;
    const a = sum(w.absorb) / E.sinkWindowSeconds;
    const s = sum(w.heal) / E.sinkWindowSeconds;
    const m = sum(w.mucus) / E.sinkWindowSeconds;
    const viable = feeds.filter((f) => f.machine.colony && isFedViable(f.machine.colony));
    const V = viable.length ? viable.reduce((t, f) => t + (f.machine.colony?.vitality ?? 0), 0) / viable.length : 0;
    // Pressure terms (spec §7.2): actual gas leaked / vented this tick as per-second rates.
    const gas = recipes.gas?.get(id);
    const leak = (gas?.leak ?? 0) / dt;
    const vent = (gas?.vent ?? 0) / dt;
    const relief = (gas?.clearVents ?? 0) > 0 ? E.pressurePassiveRelief : 0;
    r.derived = { F, W, a, s, m, V, leak, vent, relief, host: mods.pressure };

    // Event hydration modifier (spec §8.2 Dry afternoon −0.15/s) on top of the W target.
    const H = r.hydration + ((E.hydrationBase + E.hydrationScale * W - r.hydration) * dt) / E.hydrationTau + mods.hydration * dt;
    const N = r.nutrients + ((E.nutrientBase + E.nutrientScale * F + Math.min(E.nutrientAbsorbCap, E.nutrientAbsorbCap * a) - r.nutrients) * dt) / E.nutrientTau;
    let heal = E.barrierBase + E.barrierMucus * mucusK * Math.min(1, m / E.barrierMucusRef) + E.barrierScfa * Math.min(E.barrierScfaMax, s / E.barrierScfaRef);
    if (F > E.starterBonusFeed && r.pathogen < E.starterBonusPathogen) heal += E.starterBonus;
    const drag = E.barrierPathogen * r.pathogen + E.barrierPressure * Math.max(0, r.pressure - E.barrierPressureFree);
    const dB = heal - drag;
    const bCap = m > 0 ? 100 : E.barrierNaturalCap;
    let B = r.barrier + dB * dt;
    if (dB > 0 && B > bCap) B = Math.max(r.barrier, bCap);
    // Scar floor (tuning M5): drag alone never pulls the barrier below it (healing still raises it).
    if (dB < 0 && B < E.barrierScarFloor) B = Math.min(r.barrier, E.barrierScarFloor);
    const G = r.pressure + (E.pressureLeak * leak - E.pressureVent * vent - E.pressureDecay * r.pressure + mods.pressure - relief) * dt;
    const P = regionalP(state, id);
    // A deserted region cannot look recovered (spec §7.2). Tuning (M5, spec §4 Stage 5 "diverse
    // colonies", §6.3 "defensive guild is not one of the three diversity guilds"): only a beneficial
    // community lifts the cap — a lone defensive colony guards tissue but is not a living ecosystem.
    const hasFedViable = viable.some((f) => DIVERSITY_GUILDS.includes(f.machine.colony!.guild));
    let R = E.recovery.h * H + E.recovery.n * N + E.recovery.b * B + E.recovery.p * (100 - P) + E.recovery.g * (100 - G) + E.recovery.v * V;
    if (!hasFedViable) R = Math.min(R, E.desertedCap);
    next[id] = { hydration: clamp(H), nutrients: clamp(N), barrier: clamp(B), pressure: clamp(G), pathogen: clamp(P), recovery: clamp(R), recoveryTrend: r.recoveryTrend, prev: r.prev };
  }
  // Commit simultaneously.
  for (const id of REGION_IDS) {
    const n = next[id];
    if (!n) continue;
    const r = state.regions[id];
    if (state.tick % 20 === 0) {
      r.recoveryTrend = r.recovery;
      r.prev = { hydration: r.hydration, nutrients: r.nutrients, barrier: r.barrier, pathogen: r.pathogen, pressure: r.pressure };
    }
    r.hydration = n.hydration;
    r.nutrients = n.nutrients;
    r.barrier = n.barrier;
    r.pressure = n.pressure;
    r.pathogen = n.pathogen;
    r.recovery = n.recovery;
  }
}

/** Whether an acid zone is flooded now: during the active phase of a meal after the opening (spec §4, §7.2). */
export function acidFlooded(state: Readonly<WorldState>, zone: AcidZone): boolean {
  const ev = state.host.event;
  if (!ev || ev.phase !== 'active' || ev.id === 'firstMeal') return false;
  if ((EVENTS[ev.id]?.foodRate ?? 0) <= 0) return false;
  return state.regions[zone.region].unlocked;
}

/** The flooded acid zone at a point, if any. */
export function floodedAcidAt(state: Readonly<WorldState>, x: number, z: number): AcidZone | null {
  for (const a of ACID_ZONES) if (inAcidZone(a, x, z) && acidFlooded(state, a)) return a;
  return null;
}

/** Why a machine is losing integrity right now, or null (spec §7.2: G > 75, P > 70, acid flood). */
export function integrityStress(state: Readonly<WorldState>, m: { region: RegionState['id']; position: readonly number[] }): { rate: number; cause: string } | null {
  const r = state.regions[m.region];
  const acid = floodedAcidAt(state, m.position[0] ?? 0, m.position[2] ?? 0);
  if (acid) return { rate: INTEGRITY.damageAcid, cause: `acid flood (${acid.label})` };
  if (r.pressure > INTEGRITY.stressPressure) return { rate: INTEGRITY.damageHighStress, cause: `pressure ${Math.round(r.pressure)} > ${INTEGRITY.stressPressure}` };
  if (r.pathogen > INTEGRITY.stressPathogen) return { rate: INTEGRITY.damageHighStress, cause: `pathogens ${Math.round(r.pathogen)} > ${INTEGRITY.stressPathogen}` };
  return null;
}

/**
 * Integrity damage/recovery from the previous tick's conditions (spec §7.2): −0.10/s while G > 75
 * or P > 70, −0.25/s in a flooded acid zone; +0.12/s under safe conditions if fed (a machine that
 * is starved recovers nothing, but idleness alone never damages it). Below 20 a machine is dormant.
 */
export function runIntegrity(state: WorldState): void {
  const dt = SIM.dt;
  // Thick cuticle (spec §6.4): 30 % less environmental damage.
  const cuticle = state.adaptations.includes('thickCuticle') ? ADAPTATION_EFFECTS.thickCuticle : 1;
  for (const m of Object.values(state.machines)) {
    if (m.fixed || m.maturation < 1) continue;
    const stress = integrityStress(state, m);
    if (stress) m.integrity = Math.max(0, m.integrity - stress.rate * cuticle * dt);
    else if (m.integrity < 100 && m.status.code !== 'waiting') m.integrity = Math.min(100, m.integrity + INTEGRITY.recover * dt);
  }
}

/** Host emergency construction reserve (spec §6.2). */
export function emergencyReserveActive(state: WorldState): boolean {
  return state.biomass < ECONOMY.emergencyCap;
}
