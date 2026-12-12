/**
 * Player commands (spec §15.2). Each handler validates completely, then commits atomically, and
 * returns a structured result. Costs are debited once; refunds are exact (gifts refund zero).
 */
import { ECONOMY } from '../data/balance';
import { machineDef } from '../data/machines';
import { RESOURCES } from '../data/resources';
import { makeLink, makeMachine } from './Entities';
import { getDef, take } from './Pools';
import { validateLink, validatePlacement } from './Placement';
import { recordSink, refundBiomass, spendBiomass, unrecordSink, unrefundBiomass } from './ResourceLedger';
import type { HandlerResult } from './Simulation';
import type { FoodLedger, LinkState, MachineState, ResourceId, Vec3 } from './types';
import { allocateId, type WorldState } from './WorldState';

export type GameCommand =
  | { type: 'PlaceMachine'; defId: string; position: Vec3; yaw: number }
  | { type: 'DemolishMachine'; id: string }
  | { type: 'ConnectPorts'; source: string; sourcePort: string; target: string; targetPort: string; waypoints?: Vec3[] }
  | { type: 'RemoveLink'; id: string }
  | { type: 'SetMachineConfig'; id: string; resource?: ResourceId | null; reserve?: number; ratio?: number; overflow?: boolean }
  | { type: 'Repair'; id: string }
  | { type: 'Undo' };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function linksOf(state: WorldState, id: string): LinkState[] {
  return Object.values(state.links).filter((l) => l.source === id || l.target === id);
}

/** Reset a configurable fitting's resource when it is empty and unlinked. */
function maybeUnconfigure(state: WorldState, m: MachineState | undefined): void {
  if (!m || m.fixed) return;
  const def = getDef(m);
  if (!def.configurable) return;
  const empty = def.pools.every((p) => (m.buffers[p.id] ?? 0) <= 1e-9);
  if (empty && linksOf(state, m.id).length === 0) {
    m.settings.resource = null;
    m.settings.reserve = 0;
    m.food = {};
  }
}

function removeLink(state: WorldState, l: LinkState): number {
  delete state.links[l.id];
  maybeUnconfigure(state, state.machines[l.source]);
  maybeUnconfigure(state, state.machines[l.target]);
  return l.paidCost;
}

/** Discard pool contents into the ledger's dismantle sink; returns what was held (for undo). */
function discardContents(state: WorldState, m: MachineState): { pool: string; qty: number; resource: ResourceId; comp: FoodLedger | null }[] {
  const def = getDef(m);
  const out: { pool: string; qty: number; resource: ResourceId; comp: FoodLedger | null }[] = [];
  for (const p of def.pools) {
    const qty = m.buffers[p.id] ?? 0;
    if (qty <= 0) continue;
    const r = p.resource === 'config' ? m.settings.resource : p.resource;
    if (!r) continue;
    const comp = take(m, p.id, qty);
    recordSink(state, 'dismantle', r, qty, comp);
    out.push({ pool: p.id, qty, resource: r, comp });
  }
  return out;
}

export const COMMAND_HANDLERS: Record<string, (state: WorldState, cmd: GameCommand) => HandlerResult> = {
  PlaceMachine(state, c) {
    if (c.type !== 'PlaceMachine') return 'bad command';
    const v = validatePlacement(state, c.defId, c.position, c.yaw);
    if (!v.ok) return v.reason;
    const def = machineDef(c.defId);
    const id = allocateId(state, 'm');
    const pos: Vec3 = def.placement === 'inflow' ? [c.position[0], v.y, c.position[2]] : [c.position[0], v.y, c.position[2]];
    state.machines[id] = makeMachine(id, c.defId, v.region, pos, c.yaw, { paidCost: def.cost, gifted: false, fixed: false, mature: false });
    spendBiomass(state, 'build', def.cost);
    state.stats.structuresGrown += 1;
    state.undo = { kind: 'place', time: state.time, machineId: id, cost: def.cost };
    return { entity: id };
  },

  DemolishMachine(state, c) {
    if (c.type !== 'DemolishMachine') return 'bad command';
    const m = state.machines[c.id];
    if (!m) return 'That structure no longer exists';
    if (m.fixed) return 'Tissue sockets are part of the host and cannot be removed';
    const links = linksOf(state, m.id);
    const snapshot = clone(m);
    const linkSnap = links.map(clone);
    let refund = 0;
    for (const l of links) refund += removeLink(state, l);
    const contents = discardContents(state, m);
    refund += m.paidCost;
    delete state.machines[m.id];
    for (const l of links) {
      maybeUnconfigure(state, state.machines[l.source]);
      maybeUnconfigure(state, state.machines[l.target]);
    }
    if (refund > 0) refundBiomass(state, refund);
    // Keep the pre-demolish contents in the undo snapshot so undo restores them exactly.
    void contents;
    state.undo = { kind: 'demolish', time: state.time, machine: snapshot, links: linkSnap, refund };
    return null;
  },

  ConnectPorts(state, c) {
    if (c.type !== 'ConnectPorts') return 'bad command';
    const waypoints = (c.waypoints ?? []).map((w) => [w[0], w[1], w[2]] as Vec3);
    if (!waypoints.every((w) => w.every(Number.isFinite))) return 'Invalid waypoint';
    const v = validateLink(state, c.source, c.sourcePort, c.target, c.targetPort, waypoints);
    if (!v.ok) return v.reason;
    for (const id of v.configures) {
      const m = state.machines[id];
      if (m) m.settings.resource = v.resource;
    }
    const id = allocateId(state, 'l');
    state.links[id] = makeLink(state, id, c.source, c.sourcePort, c.target, c.targetPort, v.resource, waypoints, v.cost, false);
    spendBiomass(state, 'link', v.cost);
    state.stats.linksGrown += 1;
    state.undo = { kind: 'link', time: state.time, linkId: id, cost: v.cost };
    return { entity: id };
  },

  RemoveLink(state, c) {
    if (c.type !== 'RemoveLink') return 'bad command';
    const l = state.links[c.id];
    if (!l) return 'That link no longer exists';
    const refund = removeLink(state, l);
    if (refund > 0) refundBiomass(state, refund);
    state.undo = null;
    return null;
  },

  SetMachineConfig(state, c) {
    if (c.type !== 'SetMachineConfig') return 'bad command';
    const m = state.machines[c.id];
    if (!m) return 'That structure no longer exists';
    const def = getDef(m);
    let resource = m.settings.resource;
    let reserve = m.settings.reserve;
    if (c.resource !== undefined) {
      if (!def.configurable) return `${def.name} has a fixed resource`;
      if (c.resource !== null && !def.configurable.includes(c.resource)) return `${def.name} cannot hold ${RESOURCES[c.resource].label}`;
      const empty = def.pools.every((p) => (m.buffers[p.id] ?? 0) <= 1e-9);
      if (c.resource !== m.settings.resource) {
        if (!empty) return 'Empty it first: it still holds material';
        if (linksOf(state, m.id).length > 0) return 'Remove its links before changing the resource';
      }
      resource = c.resource;
    }
    if (c.reserve !== undefined) {
      if (!def.reserve) return `${def.name} has no reserve threshold`;
      if (!Number.isFinite(c.reserve) || c.reserve < 0 || c.reserve > def.reserve.max) return `Reserve must be 0–${def.reserve.max}`;
      reserve = c.reserve;
    }
    let ratio = m.settings.ratio;
    let overflow = m.settings.overflow;
    if (c.ratio !== undefined || c.overflow !== undefined) {
      if (!def.split?.adjustable) return `${def.name} has no adjustable split`;
      if (c.ratio !== undefined) {
        if (!Number.isFinite(c.ratio) || c.ratio < 0 || c.ratio > 1) return 'Split ratio must be 0–100 %';
        ratio = c.ratio;
      }
      if (c.overflow !== undefined) {
        if (typeof c.overflow !== 'boolean') return 'Overflow must be on or off';
        overflow = c.overflow;
      }
    }
    m.settings.resource = resource;
    m.settings.reserve = reserve;
    m.settings.ratio = ratio;
    m.settings.overflow = overflow;
    return null;
  },

  Repair(state, c) {
    if (c.type !== 'Repair') return 'bad command';
    const m = state.machines[c.id];
    if (!m) return 'That structure no longer exists';
    if (m.fixed) return 'Tissue sockets heal with the region';
    if (m.integrity >= 100 - 1e-9) return 'Already at full integrity';
    if (state.biomass + 1e-9 < ECONOMY.repairCost) return `Not enough Biomass (${ECONOMY.repairCost} needed)`;
    spendBiomass(state, 'repair', ECONOMY.repairCost);
    m.integrity = Math.min(100, m.integrity + ECONOMY.repairAmount);
    return null;
  },

  Undo(state, c) {
    if (c.type !== 'Undo') return 'bad command';
    const u = state.undo;
    if (!u) return 'Nothing to undo';
    if (state.time - u.time > ECONOMY.undoSeconds + 1e-9) return `Too late to undo (only within ${ECONOMY.undoSeconds} s)`;
    if (u.kind === 'link') {
      const l = state.links[u.linkId];
      if (!l) return 'That link no longer exists';
      removeLink(state, l);
      refundBiomass(state, l.paidCost);
    } else if (u.kind === 'place') {
      const m = state.machines[u.machineId];
      if (!m) return 'That structure no longer exists';
      const def = getDef(m);
      if (def.pools.some((p) => (m.buffers[p.id] ?? 0) > 1e-9)) return 'Material has moved through it — demolish instead';
      if (linksOf(state, m.id).length > 0) return 'It has links now — remove them first';
      delete state.machines[m.id];
      refundBiomass(state, m.paidCost);
    } else {
      const m = u.machine;
      if (state.machines[m.id]) return 'Something already stands there';
      if (state.biomass + 1e-9 < u.refund) return `Not enough Biomass to restore (${u.refund.toFixed(0)} needed)`;
      const def = getDef(m);
      if (!m.fixed && def.placement !== 'fixed') {
        const v = validatePlacement({ ...state, biomass: Infinity }, m.defId, m.position, m.yaw, m.id);
        if (!v.ok && !v.reason.startsWith('Locked')) return `Cannot restore: ${v.reason}`;
      }
      for (const l of u.links) {
        const other = l.source === m.id ? l.target : l.source;
        if (!state.machines[other]) return 'A linked structure is gone; cannot restore links';
        if (Object.values(state.links).some((x) => (x.source === l.source && x.sourcePort === l.sourcePort) || (x.target === l.target && x.targetPort === l.targetPort))) return 'A port it used is now taken';
      }
      // Restore the machine and its contents exactly (reverse the dismantle sink).
      const restored = clone(m);
      state.machines[m.id] = restored;
      const def2 = getDef(restored);
      for (const p of def2.pools) {
        const qty = restored.buffers[p.id] ?? 0;
        if (qty <= 0) continue;
        const r = p.resource === 'config' ? restored.settings.resource : p.resource;
        if (r) unrecordSink(state, 'dismantle', r, qty, restored.food[p.id] ? { ...restored.food[p.id]! } : null);
      }
      for (const l of u.links) {
        state.links[l.id] = clone(l);
        const other = state.machines[l.source === m.id ? l.target : l.source];
        if (other && getDef(other).configurable && other.settings.resource === null) other.settings.resource = l.resource;
      }
      unrefundBiomass(state, u.refund);
    }
    state.undo = null;
    return null;
  },
};

/** Gifted/player refund value preview for the inspector and demolish confirmation. */
export function demolishPreview(state: WorldState, id: string): { refund: number; links: number; contents: number } {
  const m = state.machines[id];
  if (!m) return { refund: 0, links: 0, contents: 0 };
  const links = linksOf(state, id);
  const contents = Object.values(m.buffers).reduce((a, b) => a + b, 0);
  return { refund: m.paidCost + links.reduce((t, l) => t + l.paidCost, 0), links: links.length, contents };
}

export { makeLink };
