/**
 * Player commands (spec §15.2). Each handler validates completely, then commits atomically, and
 * returns a structured result. Costs are debited once; refunds are exact (gifts refund zero).
 */
import { ECONOMY } from '../data/balance';
import { MACHINES, machineDef, type MachineDef } from '../data/machines';
import { RESOURCES } from '../data/resources';
import { makeLink, makeMachine } from './Entities';
import { getDef, take } from './Pools';
import { validateLink, validatePlacement } from './Placement';
import { recordSink, refundBiomass, spendBiomass, unrecordSink, unrefundBiomass } from './ResourceLedger';
import type { HandlerResult } from './Simulation';
import type { FoodLedger, LinkState, MachineSettings, MachineState, ResourceId, ValveMode, ValvePriority, Vec3 } from './types';
import { allocateId, type Blueprint, type WorldState } from './WorldState';
import { acceptEmergency, sendOrder } from './Immunity';
import { TRAVEL_NODES } from '../data/world';
import { purchaseAdaptation, resetAdaptations, storageScale } from './Adaptations';
import { forgetMachine, removeRule, setRule, type RuleInput } from './Automation';
import { beginSandbox, returnToBuilding, skipSandboxGoal, startFinale } from './Finale';

/** Configuration fields a player can set (all optional; validated per machine definition). */
export interface ConfigPatch {
  resource?: ResourceId | null;
  reserve?: number;
  ratio?: number;
  overflow?: boolean;
  open?: boolean;
  rateCap?: number;
  priority?: ValvePriority;
  mode?: ValveMode;
  threshold?: number;
  fillBelow?: number;
}

export type GameCommand =
  | { type: 'PlaceMachine'; defId: string; position: Vec3; yaw: number; settings?: ConfigPatch }
  | { type: 'DemolishMachine'; id: string }
  | { type: 'ConnectPorts'; source: string; sourcePort: string; target: string; targetPort: string; waypoints?: Vec3[]; reinforced?: boolean }
  | { type: 'RemoveLink'; id: string }
  | ({ type: 'SetMachineConfig'; id: string } & ConfigPatch)
  | { type: 'Repair'; id: string }
  | { type: 'Undo' }
  | { type: 'SaveBlueprint'; name: string; machineIds: string[] }
  | { type: 'RenameBlueprint'; id: string; name: string }
  | { type: 'DeleteBlueprint'; id: string }
  | { type: 'ApplyBlueprint'; blueprintId: string; position: Vec3; rotation: number }
  | { type: 'CancelStamp'; stamp: string }
  | { type: 'SendImmuneOrder'; beacon: string; patch: string }
  | { type: 'AcceptEmergencyDispatch' }
  | { type: 'DiscoverNode'; node: string }
  | { type: 'FastTravel'; node: string }
  | { type: 'SetRegulatorRule'; id: string; rule: RuleInput; ruleId?: string }
  | { type: 'RemoveRegulatorRule'; id: string; ruleId: string }
  | { type: 'ResumeValveControl'; id: string }
  | { type: 'PurchaseAdaptation'; id: string }
  | { type: 'ResetAdaptations' }
  | { type: 'StartFinale' }
  | { type: 'ReturnToBuilding' }
  | { type: 'BeginSandbox' }
  | { type: 'SkipSandboxGoal' };

/** Blueprint limits (spec §10: a local cluster of up to 8 machines and 12 links). */
export const BLUEPRINT_LIMITS = { machines: 8, links: 12, nameLength: 32, saved: 12 } as const;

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

/** Validate a fast-travel request (spec §5): discovered on foot, region open. */
export function travelProblem(state: Readonly<WorldState>, nodeId: string): string | null {
  const n = TRAVEL_NODES.find((x) => x.id === nodeId);
  if (!n) return 'Unknown landing node';
  if (!state.regions[n.region].unlocked) return 'Locked: no travel into a sealed region';
  if (!state.progress.discoveredNodes.includes(n.id)) return 'Undiscovered: reach this node on foot first';
  return null;
}

export const COMMAND_HANDLERS: Record<string, (state: WorldState, cmd: GameCommand) => HandlerResult> = {
  // Final test and post-game (spec §11.1, §11.2): validated transitions of canonical state only.
  StartFinale(state, c) {
    if (c.type !== 'StartFinale') return 'bad command';
    return startFinale(state);
  },

  ReturnToBuilding(state, c) {
    if (c.type !== 'ReturnToBuilding') return 'bad command';
    return returnToBuilding(state);
  },

  BeginSandbox(state, c) {
    if (c.type !== 'BeginSandbox') return 'bad command';
    return beginSandbox(state);
  },

  SkipSandboxGoal(state, c) {
    if (c.type !== 'SkipSandboxGoal') return 'bad command';
    return skipSandboxGoal(state);
  },

  SetRegulatorRule(state, c) {
    if (c.type !== 'SetRegulatorRule') return 'bad command';
    const r = setRule(state, c.id, c.rule, c.ruleId);
    return typeof r === 'string' ? r : { entity: r.id };
  },

  RemoveRegulatorRule(state, c) {
    if (c.type !== 'RemoveRegulatorRule') return 'bad command';
    return removeRule(state, c.id, c.ruleId);
  },

  ResumeValveControl(state, c) {
    if (c.type !== 'ResumeValveControl') return 'bad command';
    const v = state.machines[c.id];
    if (!v) return 'That valve no longer exists';
    if (!v.control) return 'No regulator controls this valve';
    if (!v.control.override) return 'The regulator is already in control';
    v.control.override = false;
    // The regulator re-applies its command at the next evaluation (no 3 s wait after a resume).
    v.control.changedAt = -Infinity;
    return null;
  },

  PurchaseAdaptation(state, c) {
    if (c.type !== 'PurchaseAdaptation') return 'bad command';
    const r = purchaseAdaptation(state, c.id);
    return r ?? { entity: c.id };
  },

  ResetAdaptations(state, c) {
    if (c.type !== 'ResetAdaptations') return 'bad command';
    return resetAdaptations(state);
  },

  SendImmuneOrder(state, c) {
    if (c.type !== 'SendImmuneOrder') return 'bad command';
    const r = sendOrder(state, c.beacon, c.patch);
    return typeof r === 'string' ? r : { entity: r.id };
  },

  AcceptEmergencyDispatch(state, c) {
    if (c.type !== 'AcceptEmergencyDispatch') return 'bad command';
    const r = acceptEmergency(state);
    return typeof r === 'string' ? r : { entity: r.id };
  },

  DiscoverNode(state, c) {
    if (c.type !== 'DiscoverNode') return 'bad command';
    const n = TRAVEL_NODES.find((x) => x.id === c.node);
    if (!n) return 'Unknown landing node';
    if (!state.regions[n.region].unlocked) return 'Locked region';
    if (!state.progress.discoveredNodes.includes(n.id)) state.progress.discoveredNodes.push(n.id);
    state.progress.lastSafeNode = n.id;
    return { entity: n.id };
  },

  FastTravel(state, c) {
    if (c.type !== 'FastTravel') return 'bad command';
    const why = travelProblem(state, c.node);
    if (why) return why;
    state.progress.lastSafeNode = c.node;
    return { entity: c.node };
  },

  PlaceMachine(state, c) {
    if (c.type !== 'PlaceMachine') return 'bad command';
    const v = validatePlacement(state, c.defId, c.position, c.yaw);
    if (!v.ok) return v.reason;
    const def = machineDef(c.defId);
    const pos: Vec3 = [c.position[0], v.y, c.position[2]];
    const m = makeMachine('pending', c.defId, v.region, pos, c.yaw, { paidCost: def.cost, gifted: false, fixed: false, mature: false });
    // Copied settings (spec §10 middle click) are validated like SetMachineConfig before anything commits.
    if (c.settings) {
      const cfg = validateConfig(state, m, c.settings, true);
      if (typeof cfg === 'string') return `Copied settings: ${cfg}`;
      m.settings = cfg;
    }
    const id = allocateId(state, 'm');
    m.id = id;
    const scale = storageScale(state, m);
    if (scale !== 1) m.capScale = scale;
    state.machines[id] = m;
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
    // Rules that watched or drove it go; valves it controlled revert to their manual settings.
    forgetMachine(state, m.id);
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
    const reinforced = c.reinforced === true;
    const v = validateLink(state, c.source, c.sourcePort, c.target, c.targetPort, waypoints, reinforced);
    if (!v.ok) return v.reason;
    for (const id of v.configures) {
      const m = state.machines[id];
      if (m) m.settings.resource = v.resource;
    }
    const id = allocateId(state, 'l');
    state.links[id] = makeLink(state, id, c.source, c.sourcePort, c.target, c.targetPort, v.resource, waypoints, v.cost, false, reinforced);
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
    const { type: _t, id: _id, ...patch } = c;
    const v = validateConfig(state, m, patch);
    if (typeof v === 'string') return v;
    m.settings = v;
    // Touching a regulated valve by hand is a manual override until resumed (spec §10).
    if (m.control && (patch.open !== undefined || patch.rateCap !== undefined || patch.mode !== undefined)) m.control.override = true;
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
    } else if (u.kind === 'stamp') {
      const why = cancelStampCheck(state, u.machineIds);
      if (why) return why;
      removeStamp(state, u.machineIds);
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
  SaveBlueprint(state, c) {
    if (c.type !== 'SaveBlueprint') return 'bad command';
    const name = sanitizeName(c.name);
    if (!name) return 'Name the blueprint';
    const ids = [...new Set(c.machineIds)];
    if (ids.length === 0) return 'Select at least one structure';
    if (ids.length > BLUEPRINT_LIMITS.machines) return `A blueprint holds at most ${BLUEPRINT_LIMITS.machines} structures`;
    if (state.blueprints.length >= BLUEPRINT_LIMITS.saved) return `At most ${BLUEPRINT_LIMITS.saved} blueprints — delete one first`;
    const ms: MachineState[] = [];
    for (const id of ids) {
      const m = state.machines[id];
      if (!m) return 'That structure no longer exists';
      if (m.fixed) return 'Tissue sockets are part of the host and cannot be copied';
      if (!getDef(m).buildable) return `${getDef(m).name} cannot be grown`;
      ms.push(m);
    }
    const inside = Object.values(state.links).filter((l) => ids.includes(l.source) && ids.includes(l.target));
    if (inside.length > BLUEPRINT_LIMITS.links) return `A blueprint holds at most ${BLUEPRINT_LIMITS.links} links (this cluster has ${inside.length})`;
    const anchor = ms[0]!;
    const bp: Blueprint = {
      id: allocateId(state, 'bp'),
      name,
      // Settings are copied; stored resources, cooldowns and progression never are (spec §10).
      machines: ms.map((m) => ({ defId: m.defId, offset: [m.position[0] - anchor.position[0], m.position[1] - anchor.position[1], m.position[2] - anchor.position[2]] as Vec3, yaw: m.yaw, settings: { ...m.settings } })),
      links: inside.map((l) => ({ from: ids.indexOf(l.source), fromPort: l.sourcePort, to: ids.indexOf(l.target), toPort: l.targetPort, waypoints: l.waypoints.map((w) => [w[0] - anchor.position[0], w[1] - anchor.position[1], w[2] - anchor.position[2]] as Vec3) })),
    };
    state.blueprints.push(bp);
    return { entity: bp.id };
  },

  RenameBlueprint(state, c) {
    if (c.type !== 'RenameBlueprint') return 'bad command';
    const bp = state.blueprints.find((b) => b.id === c.id);
    if (!bp) return 'That blueprint no longer exists';
    const name = sanitizeName(c.name);
    if (!name) return 'Name the blueprint';
    bp.name = name;
    return null;
  },

  DeleteBlueprint(state, c) {
    if (c.type !== 'DeleteBlueprint') return 'bad command';
    const i = state.blueprints.findIndex((b) => b.id === c.id);
    if (i < 0) return 'That blueprint no longer exists';
    state.blueprints.splice(i, 1);
    return null;
  },

  ApplyBlueprint(state, c) {
    if (c.type !== 'ApplyBlueprint') return 'bad command';
    const plan = planBlueprint(state, c.blueprintId, c.position, c.rotation);
    if (!plan.ok) return plan.reason;
    // Validated in full on a copy; replaying the same commands here cannot fail and allocates the
    // same stable IDs, so the stamp is all-or-nothing (spec §10 "do not partially place").
    const r = stampInto(state, plan.blueprint, c.position, c.rotation);
    if (typeof r === 'string') return `Blueprint failed: ${r}`;
    state.undo = { kind: 'stamp', time: state.time, stamp: r.stamp, machineIds: r.machineIds, linkIds: r.linkIds, cost: r.cost };
    return { entity: r.stamp };
  },

  CancelStamp(state, c) {
    if (c.type !== 'CancelStamp') return 'bad command';
    const ids = Object.values(state.machines).filter((m) => m.stamp === c.stamp).map((m) => m.id);
    if (ids.length === 0) return 'That stamp no longer exists';
    const why = cancelStampCheck(state, ids);
    if (why) return why;
    removeStamp(state, ids);
    if (state.undo?.kind === 'stamp' && state.undo.stamp === c.stamp) state.undo = null;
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

function sanitizeName(n: unknown): string {
  if (typeof n !== 'string') return '';
  return n.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, BLUEPRINT_LIMITS.nameLength);
}

/**
 * Validate a configuration patch against a machine's definition and current state; returns the
 * new settings or a reason (spec §15.2: configs are discriminated by machine type, not arbitrary
 * objects). `fresh` = a machine about to be placed (empty and unlinked).
 */
export function validateConfig(state: WorldState, m: MachineState, c: ConfigPatch, fresh = false): MachineSettings | string {
  const def: MachineDef = getDef(m);
  const next: MachineSettings = { ...m.settings };
  if (c.resource !== undefined) {
    if (!def.configurable) return `${def.name} has a fixed resource`;
    if (c.resource !== null && !def.configurable.includes(c.resource)) return `${def.name} cannot hold ${RESOURCES[c.resource]?.label ?? c.resource}`;
    if (!fresh && c.resource !== m.settings.resource) {
      const empty = def.pools.every((p) => (m.buffers[p.id] ?? 0) <= 1e-9);
      if (!empty) return 'Empty it first: it still holds material';
      if (linksOf(state, m.id).length > 0) return 'Remove its links before changing the resource';
    }
    next.resource = c.resource;
  }
  if (c.reserve !== undefined) {
    if (!def.reserve) return `${def.name} has no reserve threshold`;
    if (!Number.isFinite(c.reserve) || c.reserve < 0 || c.reserve > def.reserve.max) return `Reserve must be 0–${def.reserve.max}`;
    next.reserve = c.reserve;
  }
  if (c.ratio !== undefined || c.overflow !== undefined) {
    if (!def.split?.adjustable) return `${def.name} has no adjustable split`;
    if (c.ratio !== undefined) {
      if (!Number.isFinite(c.ratio) || c.ratio < 0 || c.ratio > 1) return 'Split ratio must be 0–100 %';
      next.ratio = c.ratio;
    }
    if (c.overflow !== undefined) {
      if (typeof c.overflow !== 'boolean') return 'Overflow must be on or off';
      next.overflow = c.overflow;
    }
  }
  if (c.open !== undefined) {
    if (!def.valve && !def.sealable) return `${def.name} cannot be opened or closed`;
    if (typeof c.open !== 'boolean') return 'Open must be on or off';
    next.open = c.open;
  }
  if (c.rateCap !== undefined || c.priority !== undefined || c.mode !== undefined || c.threshold !== undefined) {
    const valve = def.valve;
    if (!valve) return `${def.name} is not a valve`;
    if (c.rateCap !== undefined) {
      if (!Number.isFinite(c.rateCap) || c.rateCap < 0 || c.rateCap > valve.maxRate) return `Rate cap must be 0–${valve.maxRate}/s`;
      next.rateCap = c.rateCap;
    }
    if (c.priority !== undefined) {
      if (c.priority !== 'normal' && c.priority !== 'high') return 'Priority must be normal or high';
      next.priority = c.priority;
    }
    if (c.mode !== undefined) {
      if (c.mode !== 'manual' && c.mode !== 'above' && c.mode !== 'below') return 'Mode must be manual, above or below';
      next.mode = c.mode;
    }
    if (c.threshold !== undefined) {
      if (!Number.isFinite(c.threshold) || c.threshold < 0 || c.threshold > valve.thresholdMax) return `Threshold must be 0–${valve.thresholdMax}`;
      next.threshold = c.threshold;
    }
  }
  if (c.fillBelow !== undefined) {
    const fill = def.fill;
    if (!fill || !def.reserve) return `${def.name} has no priority threshold`;
    if (fill === 'adaptation' && !state.adaptations.includes('symbioticReserve')) return 'Vacuole fill policies need the Symbiotic reserve adaptation';
    if (!Number.isFinite(c.fillBelow) || c.fillBelow < 0 || c.fillBelow > def.reserve.max * 1.25) return `Priority threshold must be 0–${def.reserve.max * 1.25}`;
    next.fillBelow = c.fillBelow;
  }
  return next;
}

/** Only the fields of a settings object this machine type actually uses (blueprint / copy). */
export function settingsPatchFor(defId: string, st: MachineSettings): ConfigPatch {
  const def = MACHINES[defId];
  if (!def) return {};
  const p: ConfigPatch = {};
  if (def.configurable) p.resource = st.resource;
  if (def.reserve) p.reserve = st.reserve;
  if (def.fill === 'always' && st.fillBelow > 0) p.fillBelow = st.fillBelow;
  if (def.split?.adjustable) {
    p.ratio = st.ratio;
    p.overflow = st.overflow;
  }
  if (def.valve || def.sealable) p.open = st.open;
  if (def.valve) {
    p.rateCap = st.rateCap;
    p.priority = st.priority;
    p.mode = st.mode;
    p.threshold = st.threshold;
  }
  return p;
}

/** Blueprint rotation must be a quarter turn so offsets stay on the 0.5 m grid. */
function quarterTurns(rotation: number): number | null {
  const k = rotation / (Math.PI / 2);
  if (!Number.isFinite(k) || Math.abs(k - Math.round(k)) > 1e-6) return null;
  return ((Math.round(k) % 4) + 4) % 4;
}

function rotateOffset(o: Vec3, turns: number): Vec3 {
  // Same convention as machine yaw: rotation about +Y by turns·90°.
  let [x, y, z] = o;
  for (let i = 0; i < turns; i++) [x, z] = [z, -x];
  return [x + 0, y, z + 0];
}

interface StampResult {
  stamp: string;
  machineIds: string[];
  linkIds: string[];
  cost: number;
}

/**
 * Place every blueprint machine (with its settings) and link, in order, through the normal
 * handlers. Returns the first failure as "Item n (Name): reason" — callers run this on a copy first.
 */
function stampInto(state: WorldState, bp: Blueprint, position: Vec3, rotation: number): StampResult | string {
  const turns = quarterTurns(rotation);
  if (turns === null) return 'Blueprints rotate in 90° steps';
  let cost = 0;
  const stamp = allocateId(state, 'stamp');
  const machineIds: string[] = [];
  for (let i = 0; i < bp.machines.length; i++) {
    const bm = bp.machines[i]!;
    const def = MACHINES[bm.defId];
    if (!def) return `Item ${i + 1}: unknown structure`;
    const o = rotateOffset(bm.offset, turns);
    const pos: Vec3 = [position[0] + o[0], position[1] + o[1], position[2] + o[2]];
    const yaw = (((bm.yaw + turns * (Math.PI / 2)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const yawSnapped = Math.round(yaw / ECONOMY.rotationStep) * ECONOMY.rotationStep;
    const r = COMMAND_HANDLERS.PlaceMachine!(state, { type: 'PlaceMachine', defId: bm.defId, position: pos, yaw: yawSnapped, settings: settingsPatchFor(bm.defId, bm.settings) });
    if (typeof r === 'string') return `Item ${i + 1} (${def.name}): ${r}`;
    if (r === null) return `Item ${i + 1} (${def.name}): not placed`;
    state.machines[r.entity]!.stamp = stamp;
    cost += state.machines[r.entity]!.paidCost;
    machineIds.push(r.entity);
  }
  const linkIds: string[] = [];
  for (let j = 0; j < bp.links.length; j++) {
    const bl = bp.links[j]!;
    const a = machineIds[bl.from];
    const b = machineIds[bl.to];
    if (!a || !b) return `Link ${j + 1}: missing endpoint`;
    const waypoints = bl.waypoints.map((w) => {
      const o = rotateOffset(w, turns);
      return [position[0] + o[0], position[1] + o[1], position[2] + o[2]] as Vec3;
    });
    const r = COMMAND_HANDLERS.ConnectPorts!(state, { type: 'ConnectPorts', source: a, sourcePort: bl.fromPort, target: b, targetPort: bl.toPort, waypoints });
    if (typeof r === 'string') return `Link ${j + 1} (${bl.fromPort} → ${bl.toPort}): ${r}`;
    if (r === null) return `Link ${j + 1}: not grown`;
    cost += state.links[r.entity]!.paidCost;
    linkIds.push(r.entity);
  }
  return { stamp, machineIds, linkIds, cost };
}

/**
 * Validate a blueprint stamp atomically on a copy of the world (spec §10): every placement, every
 * link and the total cost. Reports the exact invalid item; never touches the real state.
 */
export function planBlueprint(state: WorldState, blueprintId: string, position: Vec3, rotation: number): { ok: true; blueprint: Blueprint; cost: number; machines: { defId: string; position: Vec3; yaw: number }[] } | { ok: false; reason: string } {
  const bp = state.blueprints.find((b) => b.id === blueprintId);
  if (!bp) return { ok: false, reason: 'That blueprint no longer exists' };
  if (!position.every(Number.isFinite)) return { ok: false, reason: 'Invalid position' };
  const copy = clone(state);
  // First pass with unlimited Biomass: geometry and ports only, so the cost can be totalled.
  copy.biomass = Infinity;
  const r = stampInto(copy, bp, position, rotation);
  if (typeof r === 'string') return { ok: false, reason: r };
  const cost = r.cost;
  if (state.biomass + 1e-9 < cost) return { ok: false, reason: `Not enough Biomass (${cost} needed for the whole blueprint)` };
  // Second pass with the real balance, so the real stamp below cannot fail halfway.
  const exact = stampInto(clone(state), bp, position, rotation);
  if (typeof exact === 'string') return { ok: false, reason: exact };
  const machines = r.machineIds.map((id) => {
    const m = copy.machines[id]!;
    return { defId: m.defId, position: [...m.position] as Vec3, yaw: m.yaw };
  });
  return { ok: true, blueprint: bp, cost, machines };
}

/** A stamp can be cancelled (full refund) while nothing has flowed through any of its machines. */
function cancelStampCheck(state: WorldState, ids: readonly string[]): string | null {
  for (const id of ids) {
    const m = state.machines[id];
    if (!m) return 'Part of that stamp is already gone — demolish the rest instead';
    if (getDef(m).pools.some((p) => (m.buffers[p.id] ?? 0) > 1e-9)) return 'Material has moved through it — demolish instead';
    for (const l of linksOf(state, id)) if (!ids.includes(l.source) || !ids.includes(l.target)) return 'It is linked to other structures now — remove those links first';
  }
  return null;
}

/** Remove a stamp's machines and links, refunding exactly what was paid. */
function removeStamp(state: WorldState, ids: readonly string[]): void {
  let refund = 0;
  for (const id of ids) for (const l of linksOf(state, id)) refund += removeLink(state, l);
  for (const id of ids) {
    const m = state.machines[id];
    if (!m) continue;
    refund += m.paidCost;
    delete state.machines[id];
  }
  if (refund > 0) refundBiomass(state, refund);
}
