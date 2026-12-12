/**
 * Conservation counters and checks (spec §7.1, §18.1). Every unit that enters or leaves the
 * network goes through one of these functions, so the identity
 *   stock(r) = sources(r) − sinks(r) + produced(r) − consumed(r)
 * holds for every resource, and food composition is conserved through digestion.
 */
import { FOOD_COMPONENTS } from '../data/resources';
import { MACHINES } from '../data/machines';
import { RESOURCE_IDS } from '../data/resources';
import { foodTotal, poolResource } from './Pools';
import type { FoodLedger, ResourceId } from './types';
import type { WorldState } from './WorldState';

function bump(rec: Record<string, number>, key: string, v: number): void {
  rec[key] = (rec[key] ?? 0) + v;
}

export type SourceKind = 'host' | 'gift';
/** `vent` = gas released safely through a vent; `leak` = gas leaked from a full buffer as pressure. */
export type SinkKindAll = 'uptake' | 'absorption' | 'overflow' | 'drain' | 'relief' | 'spill' | 'dismantle' | 'vent' | 'leak';

export function recordSource(s: WorldState, kind: SourceKind, r: ResourceId, qty: number, comp: FoodLedger | null): void {
  bump(s.ledger.sources, `${kind}:${r}`, qty);
  if (comp) for (const c of FOOD_COMPONENTS) s.ledger.foodIn[c] += comp[c];
}

export function recordSink(s: WorldState, kind: SinkKindAll, r: ResourceId, qty: number, comp: FoodLedger | null): void {
  bump(s.ledger.sinks, `${kind}:${r}`, qty);
  if (comp) for (const c of FOOD_COMPONENTS) s.ledger.foodOut[c] += comp[c];
}

/** Undo of a dismantle restores exactly what was discarded. */
export function unrecordSink(s: WorldState, kind: SinkKindAll, r: ResourceId, qty: number, comp: FoodLedger | null): void {
  bump(s.ledger.sinks, `${kind}:${r}`, -qty);
  if (comp) for (const c of FOOD_COMPONENTS) s.ledger.foodOut[c] -= comp[c];
}

export function recordConsumed(s: WorldState, r: ResourceId, qty: number): void {
  bump(s.ledger.consumed, r, qty);
}

export function recordProduced(s: WorldState, r: ResourceId, qty: number): void {
  bump(s.ledger.produced, r, qty);
}

export function recordDigested(s: WorldState, comp: FoodLedger): void {
  for (const c of FOOD_COMPONENTS) s.ledger.foodDigested[c] += comp[c];
}

export type BiomassSource = 'colony' | 'emergency' | 'stipend' | 'event';
export type BiomassSpend = 'build' | 'link' | 'repair';

export function earnBiomass(s: WorldState, src: BiomassSource, qty: number): void {
  if (!(qty >= 0)) return;
  s.biomass += qty;
  bump(s.ledger.biomassEarned, src, qty);
}

export function spendBiomass(s: WorldState, kind: BiomassSpend, qty: number): void {
  s.biomass -= qty;
  if (s.biomass < 0 && s.biomass > -1e-6) s.biomass = 0;
  bump(s.ledger.biomassSpent, kind, qty);
}

export function refundBiomass(s: WorldState, qty: number): void {
  s.biomass += qty;
  s.ledger.biomassRefunded += qty;
}

/** Undo of a refunded action takes the refund back without counting it as new spending. */
export function unrefundBiomass(s: WorldState, qty: number): void {
  s.biomass -= qty;
  s.ledger.biomassRefunded -= qty;
}

const sumBy = (rec: Record<string, number>, suffix: string) => {
  let t = 0;
  for (const [k, v] of Object.entries(rec)) if (k.endsWith(`:${suffix}`)) t += v;
  return t;
};

/** Current stock of each resource across all machine pools. */
export function stockByResource(s: WorldState): Record<ResourceId, number> {
  const out = {} as Record<ResourceId, number>;
  for (const r of RESOURCE_IDS) out[r] = 0;
  for (const m of Object.values(s.machines)) {
    const def = MACHINES[m.defId];
    if (!def) continue;
    for (const p of def.pools) {
      const amt = m.buffers[p.id] ?? 0;
      if (amt === 0) continue;
      const r = poolResource(m, p);
      if (r) out[r] += amt;
    }
  }
  return out;
}

export interface ConservationReport {
  ok: boolean;
  errors: string[];
  stock: Record<ResourceId, number>;
}

/** Full invariant check: conservation, food composition, bounds, NaN/negatives, biomass identity. */
export function checkInvariants(s: WorldState, tol = 1e-6): ConservationReport {
  const errors: string[] = [];
  const stock = stockByResource(s);
  const L = s.ledger;
  for (const r of RESOURCE_IDS) {
    const expected = sumBy(L.sources, r) - sumBy(L.sinks, r) + (L.produced[r] ?? 0) - (L.consumed[r] ?? 0);
    const scale = Math.max(1, Math.abs(expected));
    if (Math.abs(stock[r] - expected) > tol * scale * 10) errors.push(`conservation ${r}: stock ${stock[r]} ≠ expected ${expected}`);
  }
  // Food composition: what's held in food ledgers = in − out − digested, per component.
  const held = { sugar: 0, amino: 0, lipid: 0, fibre: 0 };
  for (const m of Object.values(s.machines)) {
    const def = MACHINES[m.defId];
    if (!def) {
      errors.push(`unknown machine def ${m.defId}`);
      continue;
    }
    for (const p of def.pools) {
      const amt = m.buffers[p.id] ?? 0;
      if (!Number.isFinite(amt)) errors.push(`${m.id}.${p.id} not finite`);
      if (amt < 0) errors.push(`${m.id}.${p.id} negative ${amt}`);
      if (amt > p.capacity * (m.capScale ?? 1) + tol) errors.push(`${m.id}.${p.id} over capacity ${amt} > ${p.capacity * (m.capScale ?? 1)}`);
      const r = poolResource(m, p);
      if (amt > tol && r === null) errors.push(`${m.id}.${p.id} holds ${amt} with no resource`);
      const led = m.food[p.id];
      if (r === 'food') {
        const t = led ? foodTotal(led) : 0;
        if (Math.abs(t - amt) > 1e-5 * Math.max(1, amt)) errors.push(`${m.id}.${p.id} food ledger ${t} ≠ buffer ${amt}`);
        if (led) for (const c of FOOD_COMPONENTS) {
          if (led[c] < -tol) errors.push(`${m.id}.${p.id} food.${c} negative`);
          held[c] += led[c];
        }
      }
    }
    if (m.colony) {
      for (const k of ['vitality', 'population'] as const) {
        const v = m.colony[k];
        if (!Number.isFinite(v) || v < 0 || v > 100) errors.push(`${m.id}.colony.${k} out of range ${v}`);
      }
    }
    if (m.beacon) {
      if (!Number.isFinite(m.beacon.charge) || m.beacon.charge < 0 || m.beacon.charge > 100 + tol) errors.push(`${m.id}.beacon.charge out of range ${m.beacon.charge}`);
      if (!Number.isFinite(m.beacon.cooldown) || m.beacon.cooldown < 0) errors.push(`${m.id}.beacon.cooldown invalid ${m.beacon.cooldown}`);
    }
  }
  // Pathogen patches (spec §9.1): finite strength 0–100, at most 8 per region, one per anchor.
  const perRegion: Record<string, number> = {};
  const anchors = new Set<string>();
  for (const p of s.patches) {
    if (!Number.isFinite(p.strength) || p.strength < 0 || p.strength > 100 + tol) errors.push(`patch ${p.id} strength out of range ${p.strength}`);
    perRegion[p.region] = (perRegion[p.region] ?? 0) + 1;
    if (anchors.has(p.anchor)) errors.push(`two patches on anchor ${p.anchor}`);
    anchors.add(p.anchor);
  }
  for (const [r, n] of Object.entries(perRegion)) if (n > 8) errors.push(`${n} patches in ${r} (cap 8)`);
  for (const c of FOOD_COMPONENTS) {
    const exp = L.foodIn[c] - L.foodOut[c] - L.foodDigested[c];
    if (Math.abs(held[c] - exp) > 1e-5 * Math.max(1, Math.abs(exp))) errors.push(`food component ${c}: held ${held[c]} ≠ ${exp}`);
    // Digested components became real resources one-for-one.
    if (Math.abs((L.produced[c] ?? 0) - L.foodDigested[c]) > 1e-6 * Math.max(1, L.foodDigested[c])) errors.push(`digestion ${c}: produced ${L.produced[c] ?? 0} ≠ digested ${L.foodDigested[c]}`);
  }
  // Biomass currency identity.
  const earned = Object.values(L.biomassEarned).reduce((a, b) => a + b, 0);
  const spent = Object.values(L.biomassSpent).reduce((a, b) => a + b, 0);
  const expectedBiomass = L.biomassStart + earned - spent + L.biomassRefunded;
  if (Math.abs(s.biomass - expectedBiomass) > 1e-6 * Math.max(1, expectedBiomass)) errors.push(`biomass ${s.biomass} ≠ ${expectedBiomass}`);
  if (!Number.isFinite(s.biomass) || s.biomass < -1e-9) errors.push(`biomass invalid ${s.biomass}`);
  for (const l of Object.values(s.links)) {
    if (!Number.isFinite(l.flow) || l.flow < 0) errors.push(`link ${l.id} flow ${l.flow}`);
    if (!s.machines[l.source] || !s.machines[l.target]) errors.push(`link ${l.id} dangling`);
  }
  for (const r of Object.values(s.regions)) {
    for (const k of ['hydration', 'nutrients', 'barrier', 'pressure', 'pathogen', 'recovery'] as const) {
      const v = r[k];
      if (!Number.isFinite(v) || v < 0 || v > 100) errors.push(`region ${r.id}.${k} out of range ${v}`);
    }
  }
  return { ok: errors.length === 0, errors, stock };
}
