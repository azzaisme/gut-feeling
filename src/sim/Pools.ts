/**
 * Machine pool helpers: typed buffers with capacity, plus food composition sub-ledgers so that
 * Complex Food keeps its constituent amounts through every transfer (spec §6.1, §15.2).
 */
import { FOOD_COMPONENTS } from '../data/resources';
import { machineDef, type MachineDef, type PoolDef, type PortDef } from '../data/machines';
import { EPSILON, type FoodLedger, type MachineState, type ResourceId, type Vec3 } from './types';
import { emptyFood } from './WorldState';

export function getDef(m: MachineState): MachineDef {
  return machineDef(m.defId);
}

export function poolDef(def: MachineDef, poolId: string): PoolDef {
  const p = def.pools.find((x) => x.id === poolId);
  if (!p) throw new Error(`${def.id} has no pool ${poolId}`);
  return p;
}

export function portDef(def: MachineDef, portId: string): PortDef | undefined {
  return def.ports.find((p) => p.id === portId);
}

/** Resolved resource held by a pool, or null when a configurable pool is still unset. */
export function poolResource(m: MachineState, pool: PoolDef): ResourceId | null {
  return pool.resource === 'config' ? m.settings.resource : pool.resource;
}

export function portResource(m: MachineState, port: PortDef): ResourceId | null {
  return port.resource === 'config' ? m.settings.resource : port.resource;
}

export function amount(m: MachineState, poolId: string): number {
  return m.buffers[poolId] ?? 0;
}

export function capacity(def: MachineDef, poolId: string): number {
  return poolDef(def, poolId).capacity;
}

/** Capacity of one machine's pool, including its storage scale (Deep vacuoles, spec §6.4). */
export function poolCapacity(m: MachineState, def: MachineDef, poolId: string): number {
  return capacity(def, poolId) * (m.capScale ?? 1);
}

export function room(m: MachineState, def: MachineDef, poolId: string): number {
  return Math.max(0, poolCapacity(m, def, poolId) - amount(m, poolId));
}

function scaleFood(f: FoodLedger, k: number): FoodLedger {
  return { sugar: f.sugar * k, amino: f.amino * k, lipid: f.lipid * k, fibre: f.fibre * k };
}

export function foodTotal(f: FoodLedger): number {
  return f.sugar + f.amino + f.lipid + f.fibre;
}

/**
 * Remove `qty` from a pool. Returns the composition removed when the pool holds food.
 * Never goes below zero: tiny residues are clamped, larger requests are a bug and throw.
 */
export function take(m: MachineState, poolId: string, qty: number): FoodLedger | null {
  if (!(qty >= 0) || !Number.isFinite(qty)) throw new RangeError(`take ${qty} from ${m.id}.${poolId}`);
  const have = amount(m, poolId);
  if (qty > have + EPSILON) throw new RangeError(`take ${qty} > ${have} from ${m.id}.${poolId}`);
  const q = Math.min(qty, have);
  let removed: FoodLedger | null = null;
  const led = m.food[poolId];
  if (led) {
    const total = foodTotal(led);
    const k = total > 0 ? q / total : 0;
    removed = scaleFood(led, k);
    for (const c of FOOD_COMPONENTS) {
      led[c] -= removed[c];
      if (led[c] < EPSILON) led[c] = 0;
    }
  }
  let next = have - q;
  if (next < EPSILON) next = 0;
  m.buffers[poolId] = next;
  if (led && next === 0) for (const c of FOOD_COMPONENTS) led[c] = 0;
  return removed;
}

/** Add `qty` to a pool; food must carry its composition (which must total `qty`). */
export function put(m: MachineState, poolId: string, qty: number, comp: FoodLedger | null): void {
  if (!(qty >= 0) || !Number.isFinite(qty)) throw new RangeError(`put ${qty} into ${m.id}.${poolId}`);
  m.buffers[poolId] = amount(m, poolId) + qty;
  if (comp) {
    const led = m.food[poolId] ?? (m.food[poolId] = emptyFood());
    for (const c of FOOD_COMPONENTS) led[c] += comp[c];
  }
}

/** Composition of `qty` food drawn from a mix (used for host inputs). */
export function foodFromMix(qty: number, mix: Readonly<FoodLedger>): FoodLedger {
  const t = foodTotal(mix);
  return scaleFood(mix, t > 0 ? qty / t : 0);
}

/** World position of a port (machine yaw rotates the local offset about +Y). */
export function portWorld(m: MachineState, port: PortDef, out: Vec3 = [0, 0, 0]): Vec3 {
  const [lx, ly, lz] = port.localPosition;
  const c = Math.cos(m.yaw);
  const s = Math.sin(m.yaw);
  out[0] = m.position[0] + lx * c + lz * s;
  out[1] = m.position[1] + ly;
  out[2] = m.position[2] - lx * s + lz * c;
  return out;
}
