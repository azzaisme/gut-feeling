/**
 * Link transfers (spec §7.1 step 3). All transfers are decided against one snapshot of pool
 * amounts and rooms, reserved, then committed together, so material crosses at most one edge per
 * tick and cycles can stall but never create resources.
 *
 * - Each link wants min(link rate, port rates) × dt, limited by the target pool's snapshot room.
 * - Links sharing one source pool split its snapshot availability by water-filling: equal shares,
 *   and any share a branch cannot take (blocked) spills to the others (two-way distributor rule).
 * - Links sharing one target pool are scaled down together if they would overfill it.
 * - Storage reserve thresholds hold units back from outgoing links ("Reserved").
 */
import { SIM } from '../data/balance';
import { amount, getDef, portDef, put, room, take } from './Pools';
import type { LinkState, MachineState } from './types';
import type { WorldState } from './WorldState';

interface Plan {
  link: LinkState;
  src: MachineState;
  srcPool: string;
  dst: MachineState;
  dstPool: string;
  cap: number;
  grant: number;
}

/** Units the pool can give to links this tick (stock above the reserve threshold). */
export function availableForLinks(m: MachineState, poolId: string): number {
  const def = getDef(m);
  let avail = amount(m, poolId);
  if (def.reserve && def.reserve.pool === poolId) avail -= m.settings.reserve;
  return Math.max(0, avail);
}

/** Water-filling split of `total` among `caps` (each grant ≤ its cap, equal shares otherwise). */
export function waterFill(caps: readonly number[], total: number, out: number[]): void {
  const n = caps.length;
  out.length = n;
  for (let i = 0; i < n; i++) out[i] = 0;
  let remaining = total;
  let open = 0;
  for (let i = 0; i < n; i++) if ((caps[i] ?? 0) > 0) open++;
  // At most n rounds: each round either satisfies all open links or saturates at least one.
  for (let round = 0; round < n && remaining > 1e-12 && open > 0; round++) {
    const share = remaining / open;
    let used = 0;
    let nextOpen = 0;
    for (let i = 0; i < n; i++) {
      const cap = caps[i] ?? 0;
      const g = out[i] ?? 0;
      if (g >= cap) continue;
      const add = Math.min(share, cap - g);
      out[i] = g + add;
      used += add;
      if ((out[i] ?? 0) < cap - 1e-12) nextOpen++;
    }
    remaining -= used;
    open = nextOpen;
  }
}

const _caps: number[] = [];
const _grants: number[] = [];

export function runTransfers(state: WorldState, rateMultiplier: (link: LinkState) => number = () => 1): void {
  const dt = SIM.dt;
  const plans: Plan[] = [];
  for (const link of Object.values(state.links)) {
    link.flow = 0;
    const src = state.machines[link.source];
    const dst = state.machines[link.target];
    if (!src || !dst) continue;
    if (src.maturation < 1 || dst.maturation < 1) continue;
    const sDef = getDef(src);
    const dDef = getDef(dst);
    const sp = portDef(sDef, link.sourcePort);
    const dp = portDef(dDef, link.targetPort);
    if (!sp || !dp) continue;
    const rate = Math.min(link.maxRate, sp.maxRate, dp.maxRate) * rateMultiplier(link);
    const cap = Math.min(rate * dt, room(dst, dDef, dp.pool));
    plans.push({ link, src, srcPool: sp.pool, dst, dstPool: dp.pool, cap: Math.max(0, cap), grant: 0 });
  }
  // Group by source pool (snapshot availability).
  const bySource = new Map<string, Plan[]>();
  for (const p of plans) {
    const key = `${p.src.id}\u0000${p.srcPool}`;
    let g = bySource.get(key);
    if (!g) bySource.set(key, (g = []));
    g.push(p);
  }
  for (const group of bySource.values()) {
    const first = group[0];
    if (!first) continue;
    const avail = availableForLinks(first.src, first.srcPool);
    _caps.length = 0;
    for (const p of group) _caps.push(p.cap);
    waterFill(_caps, avail, _grants);
    group.forEach((p, i) => (p.grant = _grants[i] ?? 0));
  }
  // Group by target pool (snapshot room).
  const byTarget = new Map<string, Plan[]>();
  for (const p of plans) {
    if (p.grant <= 0) continue;
    const key = `${p.dst.id}\u0000${p.dstPool}`;
    let g = byTarget.get(key);
    if (!g) byTarget.set(key, (g = []));
    g.push(p);
  }
  for (const group of byTarget.values()) {
    const first = group[0];
    if (!first) continue;
    const r = room(first.dst, getDef(first.dst), first.dstPool);
    let total = 0;
    for (const p of group) total += p.grant;
    if (total > r) {
      const k = r / total;
      for (const p of group) p.grant *= k;
    }
  }
  // Commit together. Sources only lose ≤ their snapshot availability and targets only gain ≤
  // their snapshot room, so ordering within the commit cannot cause negatives or overflow.
  for (const p of plans) {
    const q = p.grant;
    if (q <= 1e-12) continue;
    const comp = take(p.src, p.srcPool, q);
    put(p.dst, p.dstPool, q, comp);
    p.link.flow = q / dt;
    p.link.carried += q;
    state.stats.materialDelivered += q;
  }
}
