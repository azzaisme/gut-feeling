/**
 * Link transfers (spec §7.1 step 3). All transfers are decided against one snapshot of pool
 * amounts and rooms, reserved, then committed together, so material crosses at most one edge per
 * tick and cycles can stall but never create resources.
 *
 * - Each link wants min(link rate, port rates) × dt, limited by the target pool's snapshot room.
 * - Links sharing one source pool split its snapshot availability by water-filling: equal shares,
 *   and any share a branch cannot take (blocked) spills to the others (two-way distributor rule).
 * - Splitting fittings (spec §6.2, §7.3) divide their throughput by ratio: the adjustable splitter
 *   sends `ratio` of at most 2/s to Out A and the rest to Out B; with overflow on, a share a blocked
 *   branch cannot take goes to the other branch, with it off the share stays in the buffer.
 *   The two-way distributor is the fixed 50/50 always-overflow case (= water-filling).
 * - Links sharing one target pool (merger inlets) share its snapshot room by round-robin priority
 *   (spec §7.1): the inlet at the merger's persisted pointer is served first, the other gets what
 *   is left, and the pointer advances after every contended tick — so busy inputs alternate and
 *   a quiet input's share goes to the busy one. Other shared targets water-fill fairly.
 * - Storage reserve thresholds hold units back from outgoing links ("Reserved").
 * - Routing valves (spec §6.2): a closed valve (manual, or its threshold rule) passes nothing; an
 *   open one caps its output link at its rate cap; a high-priority valve's input link is served
 *   before the other links drawing on the same source pool.
 * - Peristaltic pulse (spec §8.2): links with route points inside the marked band run ×0.5.
 */
import { SIM } from '../data/balance';
import { ADAPTATION_EFFECTS } from '../data/upgrades';
import { LINK_RULES } from '../data/machines';
import { hasAdaptation } from './Adaptations';
import { effectiveValve } from './Automation';
import { activeModifiers, linkInBand } from './EventModifiers';
import { linkRoute } from './Placement';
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
export function availableForLinks(m: MachineState, poolId: string, port?: string): number {
  const def = getDef(m);
  let avail = amount(m, poolId);
  // The vault's emergency port may draw the reserve the ordinary output keeps back (spec §6.2).
  if (def.reserve && def.reserve.pool === poolId && !(port && port === def.reserveOut)) avail -= m.settings.reserve;
  return Math.max(0, avail);
}

/** Whether a store's priority-fill threshold puts its input first right now (spec §6.2, §6.4). */
export function fillPriority(state: WorldState, m: MachineState): boolean {
  const def = getDef(m);
  if (!def.fill || m.settings.fillBelow <= 0 || !def.reserve) return false;
  if (def.fill === 'adaptation' && !hasAdaptation(state, 'symbioticReserve')) return false;
  return amount(m, def.reserve.pool) < m.settings.fillBelow - 1e-9;
}

/** Nominal rate of a link: reinforced 3/s, else the base membrane (and port) rate, ×1.25 with Permeable membranes. */
export function linkRate(state: WorldState, link: LinkState, srcPortRate: number, dstPortRate: number): number {
  if (link.reinforced) return LINK_RULES.reinforcedRate;
  const base = Math.min(link.maxRate, srcPortRate, dstPortRate);
  return hasAdaptation(state, 'permeableMembranes') ? base * ADAPTATION_EFFECTS.permeableMembranes : base;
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

/** Hysteresis of valve threshold mode, units (spec §10 uses 5 for regulators; valves are local). */
export const VALVE_HYSTERESIS = 1;

/** The amount a valve's threshold rule watches: the pool feeding its input, else its own buffer. */
export function valveWatched(state: WorldState, valve: MachineState): number {
  for (const l of Object.values(state.links)) {
    if (l.target !== valve.id) continue;
    const src = state.machines[l.source];
    const sp = src ? portDef(getDef(src), l.sourcePort) : undefined;
    if (src && sp) return amount(src, sp.pool);
  }
  return amount(valve, 'pass');
}

/** Evaluate every routing valve's open state for this tick (manual, above or below threshold). */
export function evaluateValves(state: WorldState): void {
  let inbound: Map<string, LinkState> | null = null;
  for (const m of Object.values(state.machines)) {
    if (!getDef(m).valve) continue;
    const st = m.settings;
    const eff = effectiveValve(m);
    if (!eff.open || m.maturation < 1) {
      m.passing = false;
      continue;
    }
    // Under regulator control the regulator's open/close decides (the valve's own threshold rule rests).
    if (eff.controlled || st.mode === 'manual') {
      m.passing = true;
      continue;
    }
    if (!inbound) {
      inbound = new Map();
      for (const l of Object.values(state.links)) inbound.set(l.target, l);
    }
    const inl = inbound.get(m.id);
    const src = inl ? state.machines[inl.source] : undefined;
    const sp = src && inl ? portDef(getDef(src), inl.sourcePort) : undefined;
    const v = src && sp ? amount(src, sp.pool) : amount(m, 'pass');
    if (st.mode === 'above') m.passing = m.passing ? v > st.threshold - VALVE_HYSTERESIS : v >= st.threshold;
    else m.passing = m.passing ? v < st.threshold + VALVE_HYSTERESIS : v <= st.threshold;
  }
}

/**
 * Ratio split of a splitting fitting's snapshot availability between its two output links.
 * Returns grants for (A, B); either cap may be 0 (unlinked or blocked branch).
 */
export function splitGrants(avail: number, total: number, ratio: number, overflow: boolean, capA: number, capB: number): [number, number] {
  const T = Math.max(0, Math.min(avail, total));
  const r = Math.max(0, Math.min(1, ratio));
  let a = Math.min(capA, T * r);
  let b = Math.min(capB, T * (1 - r));
  if (overflow) {
    let left = T - a - b;
    const addA = Math.min(capA - a, left);
    a += addA;
    left -= addA;
    b += Math.min(capB - b, left);
  }
  return [Math.max(0, a), Math.max(0, b)];
}

/** Per-link rate multiplier from event modifiers (peristaltic band) this tick. */
function throttles(state: WorldState): Map<string, number> | null {
  const mods = activeModifiers(state);
  if (!mods.band || mods.linkThrottle >= 1) return null;
  const out = new Map<string, number>();
  for (const l of Object.values(state.links)) {
    const a = state.machines[l.source];
    const b = state.machines[l.target];
    if (!a || !b || a.region !== mods.band.region) continue;
    if (linkInBand(mods.band, l, linkRoute(a, l.sourcePort, b, l.targetPort, l.waypoints))) out.set(l.id, mods.linkThrottle);
  }
  return out;
}

/** Links throttled right now (UI: membranes pulse, diagnostics). */
export function throttledLinks(state: WorldState): Set<string> {
  return new Set((throttles(state) ?? new Map()).keys());
}

function rank(inlets: readonly { id: string }[], port: string, pointer: number): number {
  const i = inlets.findIndex((p) => p.id === port);
  const n = Math.max(1, inlets.length);
  return (((i - pointer) % n) + n) % n;
}

export function runTransfers(state: WorldState, rateMultiplier: (link: LinkState) => number = () => 1): void {
  const dt = SIM.dt;
  const plans: Plan[] = [];
  evaluateValves(state);
  const throttle = throttles(state);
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
    let rate = linkRate(state, link, sp.maxRate, dp.maxRate) * rateMultiplier(link) * (throttle?.get(link.id) ?? 1);
    if (sDef.valve) rate = src.passing ? Math.min(rate, Math.max(0, effectiveValve(src).rateCap)) : 0;
    // A closed sphincter pinches both ways: nothing enters it either.
    if (dDef.valve && !dst.passing) rate = 0;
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
    const sDef0 = getDef(first.src);
    // Vault: emergency-out links may draw the reserve; they are served first, then the ordinary
    // output shares what is left above the reserve.
    if (sDef0.reserveOut && group.some((p) => p.link.sourcePort === sDef0.reserveOut)) {
      const all = availableForLinks(first.src, first.srcPool, sDef0.reserveOut);
      const em = group.filter((p) => p.link.sourcePort === sDef0.reserveOut);
      const normal = group.filter((p) => p.link.sourcePort !== sDef0.reserveOut);
      let used = 0;
      _caps.length = 0;
      for (const p of em) _caps.push(p.cap);
      waterFill(_caps, all, _grants);
      em.forEach((p, i) => {
        p.grant = _grants[i] ?? 0;
        used += p.grant;
      });
      const rest = Math.max(0, Math.min(all - used, availableForLinks(first.src, first.srcPool)));
      _caps.length = 0;
      for (const p of normal) _caps.push(p.cap);
      waterFill(_caps, rest, _grants);
      normal.forEach((p, i) => (p.grant = _grants[i] ?? 0));
      continue;
    }
    const avail = availableForLinks(first.src, first.srcPool);
    const split = sDef0.split;
    if (split) {
      const pa = group.find((p) => p.link.sourcePort === split.outA);
      const pb = group.find((p) => p.link.sourcePort === split.outB);
      let ratio = split.adjustable ? first.src.settings.ratio : 0.5;
      let overflow = split.adjustable ? first.src.settings.overflow : true;
      // A branch feeding a store below its priority-fill threshold (or a high-priority valve) is
      // served first; the other branch gets what it cannot take (spec §6.2 vault priority).
      const firstA = pa && (fillPriority(state, pa.dst) || (getDef(pa.dst).valve && pa.dst.settings.priority === 'high'));
      const firstB = pb && (fillPriority(state, pb.dst) || (getDef(pb.dst).valve && pb.dst.settings.priority === 'high'));
      if (firstA && !firstB) [ratio, overflow] = [1, true];
      else if (firstB && !firstA) [ratio, overflow] = [0, true];
      const total = split.total === null ? avail : split.total * dt;
      const [ga, gb] = splitGrants(avail, total, ratio, overflow, pa?.cap ?? 0, pb?.cap ?? 0);
      if (pa) pa.grant = ga;
      if (pb) pb.grant = gb;
      continue;
    }
    // High-priority valves on a shared source are served first; the rest share what is left.
    // Stores below their priority-fill threshold are also served first (spec §6.2 vault policy).
    const high = group.filter((p) => (getDef(p.dst).valve && p.dst.settings.priority === 'high') || fillPriority(state, p.dst));
    let left = avail;
    for (const tier of high.length ? [high, group.filter((p) => !high.includes(p))] : [group]) {
      _caps.length = 0;
      for (const p of tier) _caps.push(p.cap);
      waterFill(_caps, left, _grants);
      tier.forEach((p, i) => {
        p.grant = _grants[i] ?? 0;
        left -= p.grant;
      });
      left = Math.max(0, left);
    }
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
    if (total <= r) continue;
    const dDef = getDef(first.dst);
    if (dDef.id === 'merger' && group.length > 1) {
      // Round-robin priority (spec §7.1): inlets in port order, starting at the stored pointer.
      const inlets = dDef.ports.filter((p) => p.direction === 'in');
      const order = group.slice().sort((a, b) => rank(inlets, a.link.targetPort, first.dst.rr) - rank(inlets, b.link.targetPort, first.dst.rr));
      let rest = r;
      for (const p of order) {
        p.grant = Math.min(p.grant, rest);
        rest -= p.grant;
      }
      first.dst.rr = (first.dst.rr + 1) % Math.max(1, inlets.length);
    } else {
      // Fair arbitration of the room: water-fill with each link's grant as its cap.
      _caps.length = 0;
      for (const p of group) _caps.push(p.grant);
      waterFill(_caps, r, _grants);
      group.forEach((p, i) => (p.grant = Math.min(p.grant, _grants[i] ?? 0)));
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
