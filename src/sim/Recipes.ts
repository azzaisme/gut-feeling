/**
 * Atomic recipes (spec §7.1 step 4). For each recipe the batch fraction is the minimum of input
 * availability ratios, output room ratios and the operational multiplier; inputs are debited and
 * outputs credited at that same fraction. Digestion keeps the real food composition. Sinks
 * consume real resources at fixed tissue sockets. Every movement is recorded in the ledger.
 */
import { FOOD_COMPONENTS, type FoodComponent } from '../data/resources';
import { SIM } from '../data/balance';
import type { MachineDef, RecipeDef } from '../data/machines';
import { amount, capacity, foodTotal, getDef, poolDef, poolResource, put, room, take } from './Pools';
import { recordConsumed, recordDigested, recordProduced, recordSink } from './ResourceLedger';
import type { MachineState, MachineStatus, ResourceId, StatusCode } from './types';
import type { WorldState } from './WorldState';

/** Per-tick results handed from step 4 to step 5 (not persisted: recomputed every tick). */
export interface ColonyFeed {
  machine: MachineState;
  /** Atomic batch fraction actually consumed. */
  f: number;
  /** Availability fractions of the primary feed and of water. */
  fs: number;
  fw: number;
  /** Nominal demand this tick (for regional F/W windows). */
  desiredFeed: number;
  desiredWater: number;
  deliveredFeed: number;
  deliveredWater: number;
  biomassRate: number;
}

export interface RecipeTickResult {
  colonies: ColonyFeed[];
  /** Per region: host absorption, healing (sugar/SCFA) and mucus amounts this tick. */
  absorbed: Map<string, { absorb: number; heal: number; mucus: number }>;
}

/** Operational multiplier (spec §7.2): 0.4 + 0.6·integrity/100; below 20 integrity dormant (0). */
export function operationalMultiplier(m: MachineState): number {
  if (m.maturation < 1) return 0;
  if (m.integrity < 20) return 0;
  return 0.4 + (0.6 * m.integrity) / 100;
}

function setStatus(m: MachineState, code: StatusCode, resource: ResourceId | null, pool: string | null): void {
  const s: MachineStatus = m.status;
  if (s.code === code && s.resource === resource && s.pool === pool) {
    m.statusFor += SIM.dt;
    return;
  }
  s.code = code;
  s.resource = resource;
  s.pool = pool;
  m.statusFor = SIM.dt;
}

function regionBucket(res: RecipeTickResult, region: string) {
  let b = res.absorbed.get(region);
  if (!b) res.absorbed.set(region, (b = { absorb: 0, heal: 0, mucus: 0 }));
  return b;
}

export function runRecipes(state: WorldState): RecipeTickResult {
  const dt = SIM.dt;
  const result: RecipeTickResult = { colonies: [], absorbed: new Map() };
  for (const m of Object.values(state.machines)) {
    const def = getDef(m);
    if (m.maturation < 1) {
      m.activity = 0;
      setStatus(m, 'building', null, null);
      continue;
    }
    const op = def.placement === 'fixed' ? 1 : operationalMultiplier(m);
    if (def.recipes.length === 0) {
      transportStatus(state, m, def);
      continue;
    }
    for (const recipe of def.recipes) runRecipe(state, m, def, recipe, op, dt, result);
  }
  return result;
}

function transportStatus(state: WorldState, m: MachineState, def: MachineDef): void {
  let outFlow = 0;
  for (const l of Object.values(state.links)) if (l.source === m.id) outFlow += l.flow;
  m.activity = Math.min(1, outFlow / 2);
  if (def.hostIntake) {
    const food = amount(m, def.hostIntake.foodPool);
    if (food >= capacity(def, def.hostIntake.foodPool) - 1e-6 && state.host.spilling) return setStatus(m, 'blocked', 'food', def.hostIntake.foodPool);
  }
  if (def.reserve) {
    const amt = amount(m, def.reserve.pool);
    if (m.settings.reserve > 0 && amt > 0 && amt <= m.settings.reserve + 1e-9) return setStatus(m, 'reserved', m.settings.resource, def.reserve.pool);
  }
  setStatus(m, outFlow > 1e-9 ? 'working' : 'idle', null, null);
}

function runRecipe(state: WorldState, m: MachineState, def: MachineDef, recipe: RecipeDef, op: number, dt: number, result: RecipeTickResult): void {
  switch (recipe.kind) {
    case 'sink': {
      const pd = poolDef(def, recipe.pool);
      const r = poolResource(m, pd);
      const have = amount(m, recipe.pool);
      const rate = r ? recipe.rates[r] ?? 0 : 0;
      const q = Math.min(have, rate * dt * op);
      m.activity = rate > 0 ? q / (rate * dt) : 0;
      setStatus(m, 'socket', r, null);
      if (!r || q <= 0) return;
      const comp = take(m, recipe.pool, q);
      recordSink(state, recipe.sinkKind, r, q, comp);
      if (recipe.sinkKind === 'uptake') {
        const b = regionBucket(result, m.region);
        b.absorb += q;
        if (r === 'sugar') {
          state.progress.sugarDelivered[m.region] += q;
          b.heal += q;
        }
      }
      return;
    }
    case 'convert': {
      let f = op;
      let limit: { code: StatusCode; res: ResourceId | null; pool: string } | null = null;
      for (const io of recipe.inputs) {
        const ratio = amount(m, io.pool) / (io.rate * dt);
        if (ratio < f) {
          f = ratio;
          limit = { code: 'waiting', res: poolResource(m, poolDef(def, io.pool)), pool: io.pool };
        }
      }
      for (const io of recipe.outputs) {
        const ratio = room(m, def, io.pool) / (io.rate * dt);
        if (ratio < f) {
          f = ratio;
          limit = { code: 'blocked', res: poolResource(m, poolDef(def, io.pool)), pool: io.pool };
        }
      }
      f = Math.max(0, Math.min(1, f));
      for (const io of recipe.inputs) {
        const q = io.rate * dt * f;
        if (q <= 0) continue;
        take(m, io.pool, q);
        const r = poolResource(m, poolDef(def, io.pool));
        if (r) recordConsumed(state, r, q);
      }
      for (const io of recipe.outputs) {
        const q = io.rate * dt * f;
        if (q <= 0) continue;
        put(m, io.pool, q, null);
        const r = poolResource(m, poolDef(def, io.pool));
        if (r) recordProduced(state, r, q);
      }
      m.activity = op > 0 ? f / op : 0;
      if (op === 0) setStatus(m, 'damaged', null, null);
      else if (limit && f < op - 1e-9) setStatus(m, limit.code, limit.res, limit.pool);
      else setStatus(m, 'working', null, null);
      return;
    }
    case 'separate': {
      const led = m.food[recipe.foodPool];
      const foodHave = amount(m, recipe.foodPool);
      const nominal = recipe.rate * dt;
      let f = op;
      let limit: { code: StatusCode; res: ResourceId | null; pool: string } | null = null;
      const inRatio = foodHave / nominal;
      if (inRatio < f) {
        f = inRatio;
        limit = { code: 'waiting', res: 'food', pool: recipe.foodPool };
      }
      for (const io of recipe.sideInputs) {
        const ratio = amount(m, io.pool) / (io.rate * dt);
        if (ratio < f) {
          f = ratio;
          limit = { code: 'waiting', res: poolResource(m, poolDef(def, io.pool)), pool: io.pool };
        }
      }
      const total = led ? foodTotal(led) : 0;
      if (led && total > 0) {
        for (const c of FOOD_COMPONENTS) {
          const frac = led[c] / total;
          if (frac <= 0) continue;
          const ratio = room(m, def, c) / (nominal * frac);
          if (ratio < f) {
            f = ratio;
            limit = { code: 'blocked', res: c, pool: c };
          }
        }
      }
      f = Math.max(0, Math.min(1, f));
      const x = nominal * f;
      if (x > 0 && led) {
        const comp = take(m, recipe.foodPool, x);
        if (comp) {
          recordConsumed(state, 'food', x);
          recordDigested(state, comp);
          for (const c of FOOD_COMPONENTS) {
            const q = comp[c as FoodComponent];
            if (q <= 0) continue;
            put(m, c, q, null);
            recordProduced(state, c, q);
          }
        }
        for (const io of recipe.sideInputs) {
          const q = io.rate * dt * f;
          take(m, io.pool, q);
          const r = poolResource(m, poolDef(def, io.pool));
          if (r) recordConsumed(state, r, q);
        }
      }
      m.activity = op > 0 ? f / op : 0;
      if (op === 0) setStatus(m, 'damaged', null, null);
      else if (limit && f < op - 1e-9) setStatus(m, limit.code, limit.res, limit.pool);
      else setStatus(m, 'working', null, null);
      if (f > 0) m.awake = true;
      return;
    }
    case 'colony': {
      const col = m.colony;
      if (!col) return;
      const [feed, water] = recipe.inputs;
      if (!feed || !water) return;
      const fs = Math.min(1, amount(m, feed.pool) / (feed.rate * dt));
      const fw = Math.min(1, amount(m, water.pool) / (water.rate * dt));
      // Colonies eat at nominal rate whatever their vitality (they still accept recovery feed
      // while dormant); the batch is atomic across both inputs.
      const f = Math.max(0, Math.min(fs, fw, op > 0 ? 1 : 0));
      const qf = feed.rate * dt * f;
      const qw = water.rate * dt * f;
      const feedRes = poolResource(m, poolDef(def, feed.pool));
      if (qf > 0) {
        take(m, feed.pool, qf);
        if (feedRes) recordConsumed(state, feedRes, qf);
        if (feedRes === 'sugar') state.progress.sugarDelivered[m.region] += qf;
      }
      if (qw > 0) {
        take(m, water.pool, qw);
        recordConsumed(state, 'water', qw);
      }
      col.feed = f;
      m.activity = f;
      if (f > 0) m.awake = true;
      result.colonies.push({
        machine: m,
        f,
        fs,
        fw,
        desiredFeed: feed.rate * dt,
        desiredWater: water.rate * dt,
        deliveredFeed: qf,
        deliveredWater: qw,
        biomassRate: recipe.biomass,
      });
      if (col.dormant) setStatus(m, 'dormant', null, null);
      else if (f >= 1 - 1e-9) setStatus(m, 'working', null, null);
      else if (fw < fs) setStatus(m, 'waiting', 'water', water.pool);
      else setStatus(m, 'waiting', feedRes, feed.pool);
      return;
    }
  }
}
