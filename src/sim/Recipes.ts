/**
 * Atomic recipes (spec §7.1 step 4). For each recipe the batch fraction is the minimum of input
 * availability ratios, output room ratios and the operational multiplier; inputs are debited and
 * outputs credited at that same fraction. Digestion keeps the real food composition. Sinks
 * consume real resources at fixed tissue sockets. Every movement is recorded in the ledger.
 */
import { FOOD_COMPONENTS, type FoodComponent } from '../data/resources';
import { SIM } from '../data/balance';
import { MIXED_FEED, type MachineDef, type RecipeDef, type RecipeIO } from '../data/machines';
import { amount, capacity, foodTotal, getDef, poolDef, poolResource, put, room, take } from './Pools';
import { recordConsumed, recordDigested, recordProduced, recordSink } from './ResourceLedger';
import type { MachineState, MachineStatus, ResourceId, StatusCode } from './types';
import type { WorldState } from './WorldState';
import { ADAPTATION_EFFECTS, type AdaptationId } from '../data/upgrades';
import { activeModifiers } from './EventModifiers';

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
  /** Per region: gas leaked into the region and vented safely this tick (units), clear vents. */
  gas: Map<string, { leak: number; vent: number; clearVents: number }>;
}

/** A vent's outlet is clear when it is grown, not sealed and not dormant (spec §7.2). */
export function ventOutletClear(m: MachineState): boolean {
  return m.maturation >= 1 && m.settings.open && operationalMultiplier(m) > 0;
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

/**
 * Mixed-nutrient alternate feed hook (spec §6.2): a colony whose definition names a `mixedPool`
 * runs 0.45 mixed + 0.08 water/s *instead of* its primary feed when the primary feed is short and
 * the mixed buffer can fill a whole batch. The two recipes are mutually exclusive per tick.
 */
export function colonyRecipeChoice(m: MachineState, def: MachineDef, recipe: Extract<RecipeDef, { kind: 'colony' }>, dt: number): { alternate: boolean; inputs: readonly RecipeIO[] } {
  const mixedPool = def.colony?.mixedPool;
  if (mixedPool) {
    let primaryShort = false;
    for (const io of recipe.inputs) if (amount(m, io.pool) < io.rate * dt - 1e-12) primaryShort = true;
    const waterIO = recipe.inputs.find((io) => poolResource(m, poolDef(def, io.pool)) === 'water');
    if (primaryShort && waterIO && amount(m, mixedPool) >= MIXED_FEED.rate * dt - 1e-12) {
      return { alternate: true, inputs: [{ pool: mixedPool, rate: MIXED_FEED.rate }, { pool: waterIO.pool, rate: MIXED_FEED.water }] };
    }
  }
  return { alternate: false, inputs: recipe.inputs };
}

function gasBucket(res: RecipeTickResult, region: string) {
  let b = res.gas.get(region);
  if (!b) res.gas.set(region, (b = { leak: 0, vent: 0, clearVents: 0 }));
  return b;
}

function regionBucket(res: RecipeTickResult, region: string) {
  let b = res.absorbed.get(region);
  if (!b) res.absorbed.set(region, (b = { absorb: 0, heal: 0, mucus: 0 }));
  return b;
}

const owns = (state: WorldState, id: AdaptationId) => state.adaptations.includes(id);
const outFlowBy = new Map<string, number>();
/** Valves held per regulator this tick (filled lazily on the first regulator). */
const controlledBy = new Map<string, number>();

/** Colony feed demand multiplier this tick (Stress signal ×1.10, spec §8.2). */
let tickDemand = 1;

export function runRecipes(state: WorldState): RecipeTickResult {
  const dt = SIM.dt;
  const result: RecipeTickResult = { colonies: [], absorbed: new Map(), gas: new Map() };
  tickDemand = activeModifiers(state).demand;
  // Outgoing flow per machine, computed once (transport status used to scan every link per machine).
  outFlowBy.clear();
  for (const l of Object.values(state.links)) outFlowBy.set(l.source, (outFlowBy.get(l.source) ?? 0) + l.flow);
  controlledBy.clear();
  for (const m of Object.values(state.machines)) {
    const def = getDef(m);
    if (m.maturation < 1) {
      m.activity = 0;
      setStatus(m, 'building', null, null);
      continue;
    }
    const op = def.placement === 'fixed' ? 1 : operationalMultiplier(m);
    if (def.regulator) {
      regulatorStatus(state, m, op);
    } else if (def.recipes.length === 0) {
      transportStatus(state, m, def);
    } else {
      for (const recipe of def.recipes) runRecipe(state, m, def, recipe, op, dt, result);
    }
    if (def.gasLeak) leakGas(state, m, def.gasLeak, dt, result);
    if (m.status.code === 'blocked') m.blockedTime += dt;
  }
  return result;
}

/**
 * Regional leakage (spec §6.2, §7.2): a machine whose gas buffer is full (so its recipe is
 * blocked) leaks at most `rate` gas/s from that actual buffer into its region. The leaked gas is a
 * tracked sink (`leak:gas`) and becomes pressure; it frees room, so the machine keeps working at
 * a reduced rate instead of creating gas from nothing.
 */
function leakGas(state: WorldState, m: MachineState, leak: { pool: string; rate: number }, dt: number, result: RecipeTickResult): void {
  const def = getDef(m);
  const have = amount(m, leak.pool);
  if (have < capacity(def, leak.pool) - 1e-6) return;
  const q = Math.min(have, leak.rate * dt);
  if (q <= 0) return;
  take(m, leak.pool, q);
  recordSink(state, 'leak', 'gas', q, null);
  gasBucket(result, m.region).leak += q;
}

/** A regulator has no recipe: it is working while it holds at least one valve, idle otherwise. */
function regulatorStatus(state: WorldState, m: MachineState, op: number): void {
  if (op === 0) return setStatus(m, 'damaged', null, null);
  if (controlledBy.size === 0) {
    controlledBy.set('', 0);
    for (const v of Object.values(state.machines)) if (v.control) controlledBy.set(v.control.by, (controlledBy.get(v.control.by) ?? 0) + 1);
  }
  const holds = controlledBy.get(m.id) ?? 0;
  m.activity = holds > 0 ? 1 : 0;
  setStatus(m, holds > 0 ? 'working' : 'idle', null, null);
}

function transportStatus(state: WorldState, m: MachineState, def: MachineDef): void {
  const outFlow = outFlowBy.get(m.id) ?? 0;
  m.activity = Math.min(1, outFlow / 2);
  if (def.hostIntake) {
    const food = amount(m, def.hostIntake.foodPool);
    if (food >= capacity(def, def.hostIntake.foodPool) - 1e-6 && state.host.spilling) return setStatus(m, 'blocked', 'food', def.hostIntake.foodPool);
  }
  if (def.valve && !m.passing) return setStatus(m, 'closed', m.settings.resource, 'pass');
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
      if (recipe.sinkKind === 'uptake' || recipe.sinkKind === 'absorption') {
        const b = regionBucket(result, m.region);
        if (r === 'scfa') {
          // SCFA incorporation heals the barrier (spec §7.2 term s); it is not nutrient absorption.
          b.heal += q;
        } else if (r === 'mucus') {
          // Mucus delivery at the repair socket (spec §7.2 term m; §9.1 coats in sim/Pathogens.ts).
          b.mucus += q;
        } else {
          b.absorb += q;
          if (r === 'sugar') {
            state.progress.sugarDelivered[m.region] += q;
            b.heal += q;
          }
        }
      }
      return;
    }
    case 'vent': {
      const have = amount(m, recipe.pool);
      const clear = ventOutletClear(m);
      if (clear) gasBucket(result, m.region).clearVents += 1;
      if (!clear) {
        m.activity = 0;
        if (op === 0) setStatus(m, 'damaged', null, null);
        else setStatus(m, 'blocked', 'gas', recipe.pool);
        return;
      }
      const q = Math.min(have, recipe.rate * dt * op);
      m.activity = q / (recipe.rate * dt);
      if (q > 0) {
        take(m, recipe.pool, q);
        recordSink(state, 'vent', 'gas', q, null);
        gasBucket(result, m.region).vent += q;
        setStatus(m, 'working', null, null);
      } else setStatus(m, 'waiting', 'gas', recipe.pool);
      return;
    }
    case 'charge': {
      // Immune beacon (spec §9.2): consume real enzyme + sugar while below full charge.
      const bs = m.beacon;
      if (!bs) return;
      const roomCharge = Math.max(0, recipe.maxCharge - bs.charge);
      let f = Math.min(op, roomCharge / (recipe.chargeRate * dt));
      let limit: { res: ResourceId | null; pool: string } | null = null;
      for (const io of recipe.inputs) {
        const ratio = amount(m, io.pool) / (io.rate * dt);
        if (ratio < f) {
          f = ratio;
          limit = { res: poolResource(m, poolDef(def, io.pool)), pool: io.pool };
        }
      }
      f = Math.max(0, Math.min(1, f));
      if (f > 0) {
        for (const io of recipe.inputs) {
          const q = io.rate * dt * f;
          take(m, io.pool, q);
          const r = poolResource(m, poolDef(def, io.pool));
          if (r) recordConsumed(state, r, q);
        }
        bs.charge = Math.min(recipe.maxCharge, bs.charge + recipe.chargeRate * dt * f);
      }
      m.activity = op > 0 ? f / op : 0;
      if (op === 0) setStatus(m, 'damaged', null, null);
      else if (roomCharge <= 1e-9) setStatus(m, 'idle', null, null);
      else if (f > 1e-9 && (!limit || f >= op - 1e-9)) setStatus(m, 'working', null, null);
      else if (f > 1e-9) setStatus(m, 'working', limit?.res ?? null, limit?.pool ?? null);
      else setStatus(m, 'waiting', limit?.res ?? null, limit?.pool ?? null);
      return;
    }
    case 'convert': {
      // Balanced fermentation (spec §6.4): conserved gas → SCFA outputs while the adaptation is owned.
      const outputs = recipe.adapted && owns(state, recipe.adapted.adaptation as AdaptationId) ? recipe.adapted.outputs : recipe.outputs;
      let f = op;
      let limit: { code: StatusCode; res: ResourceId | null; pool: string } | null = null;
      for (const io of recipe.inputs) {
        const ratio = amount(m, io.pool) / (io.rate * dt);
        if (ratio < f) {
          f = ratio;
          limit = { code: 'waiting', res: poolResource(m, poolDef(def, io.pool)), pool: io.pool };
        }
      }
      for (const io of outputs) {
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
      for (const io of outputs) {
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
      // Optional enzyme boost (spec §6.2): e = share of a full enzyme dose available this tick.
      const enz = recipe.enzyme;
      const e = enz ? Math.max(0, Math.min(1, amount(m, enz.pool) / (enz.rate * dt))) : 0;
      // Efficient enzymes (spec §6.4): the enzyme-boosted rate is 15 % higher; yields still follow the food.
      const boosted = enz ? enz.boostedRate * (owns(state, 'efficientEnzymes') ? ADAPTATION_EFFECTS.efficientEnzymes : 1) : 0;
      const rate = enz ? recipe.rate + e * (boosted - recipe.rate) : recipe.rate;
      const nominal = rate * dt;
      // Side inputs (water) are per unit of food: they scale with the boosted food rate.
      const sideScale = rate / recipe.rate;
      let f = op;
      let limit: { code: StatusCode; res: ResourceId | null; pool: string } | null = null;
      const inRatio = foodHave / nominal;
      if (inRatio < f) {
        f = inRatio;
        limit = { code: 'waiting', res: 'food', pool: recipe.foodPool };
      }
      for (const io of recipe.sideInputs) {
        const ratio = amount(m, io.pool) / (io.rate * sideScale * dt);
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
          const q = io.rate * sideScale * dt * f;
          take(m, io.pool, q);
          const r = poolResource(m, poolDef(def, io.pool));
          if (r) recordConsumed(state, r, q);
        }
        if (enz && e > 0) {
          const q = Math.min(amount(m, enz.pool), enz.rate * dt * e * f);
          if (q > 0) {
            take(m, enz.pool, q);
            recordConsumed(state, 'enzyme', q);
          }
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
      const choice = colonyRecipeChoice(m, def, recipe, dt * tickDemand);
      // Stress signal (spec §8.2): colonies eat ×demand for the same yield.
      const inputs = tickDemand === 1 ? choice.inputs : choice.inputs.map((io) => ({ pool: io.pool, rate: io.rate * tickDemand }));
      const outputs = choice.alternate ? [] : recipe.outputs ?? [];
      let waterIO: (typeof inputs)[number] | null = null;
      for (const io of inputs) if (poolResource(m, poolDef(def, io.pool)) === 'water') waterIO = io;
      // Availability of the primary feed (the scarcest non-water input) and of water.
      let fs = Infinity;
      let feedLimit: { res: ResourceId | null; pool: string } | null = null;
      let desiredFeed = 0;
      for (const io of inputs) {
        if (io === waterIO) continue;
        desiredFeed += io.rate * dt;
        const ratio = Math.min(1, amount(m, io.pool) / (io.rate * dt));
        if (ratio < fs) {
          fs = ratio;
          feedLimit = { res: poolResource(m, poolDef(def, io.pool)), pool: io.pool };
        }
      }
      if (fs === Infinity) fs = 1;
      const fw = waterIO ? Math.min(1, amount(m, waterIO.pool) / (waterIO.rate * dt)) : 1;
      // By-products need room (spec §6.3 protein waste, fibre SCFA): a full output stops the batch.
      let fo = 1;
      let outLimit: { res: ResourceId | null; pool: string } | null = null;
      for (const io of outputs) {
        const ratio = room(m, def, io.pool) / (io.rate * dt);
        if (ratio < fo) {
          fo = ratio;
          outLimit = { res: poolResource(m, poolDef(def, io.pool)), pool: io.pool };
        }
      }
      // Colonies eat at nominal rate whatever their vitality (they still accept recovery feed
      // while dormant); the batch is atomic across every input and output.
      const f = Math.max(0, Math.min(fs, fw, fo, op > 0 ? 1 : 0));
      let deliveredFeed = 0;
      let deliveredWater = 0;
      if (f > 0) {
        for (const io of inputs) {
          const q = io.rate * dt * f;
          if (q <= 0) continue;
          take(m, io.pool, q);
          const r = poolResource(m, poolDef(def, io.pool));
          if (r) recordConsumed(state, r, q);
          if (io === waterIO) deliveredWater += q;
          else {
            deliveredFeed += q;
            if (r === 'sugar') state.progress.sugarDelivered[m.region] += q;
          }
        }
        for (const io of outputs) {
          const q = io.rate * dt * f;
          if (q <= 0) continue;
          put(m, io.pool, q, null);
          const r = poolResource(m, poolDef(def, io.pool));
          if (r) recordProduced(state, r, q);
        }
      }
      const feedRes = feedLimit?.res ?? null;
      col.feed = f;
      m.activity = f;
      if (f > 0) m.awake = true;
      result.colonies.push({
        machine: m,
        f,
        fs,
        fw,
        desiredFeed,
        desiredWater: waterIO ? waterIO.rate * dt : 0,
        deliveredFeed,
        deliveredWater,
        biomassRate: recipe.biomass,
      });
      if (col.dormant) setStatus(m, 'dormant', null, null);
      else if (f >= 1 - 1e-9) setStatus(m, 'working', null, null);
      else if (outLimit && fo <= Math.min(fs, fw) + 1e-9) setStatus(m, 'blocked', outLimit.res, outLimit.pool);
      else if (fw < fs && waterIO) setStatus(m, 'waiting', 'water', waterIO.pool);
      else setStatus(m, 'waiting', feedRes, feedLimit?.pool ?? null);
      return;
    }
  }
}
