/**
 * Shared validation for building and linking (spec §5, §15.3). The build ghost and link preview
 * call exactly these functions, so what the player sees is what the command will accept.
 * Pure: no Three.js, no DOM.
 */
import { ECONOMY } from '../data/balance';
import { LINK_RULES, MACHINES, linkCost, type MachineDef } from '../data/machines';
import type { BuildPad } from '../data/niche';
import { ALL_PADS, GAS_POCKETS, INFLOW_SITES, OUTLET_SOCKETS, regionAtPoint } from '../data/world';
import { RESOURCES } from '../data/resources';
import { ADAPTATION_EFFECTS } from '../data/upgrades';
import { getDef, portDef, portResource, portWorld } from './Pools';
import type { MachineState, RegionId, ResourceId, Vec3 } from './types';
import type { WorldState } from './WorldState';

export type Validation<T = object> = ({ ok: true } & T) | { ok: false; reason: string };

/** Rotated footprint corners (x, z) of a machine at position/yaw. */
export function footprintCorners(def: MachineDef, x: number, z: number, yaw: number): [number, number][] {
  const hw = def.footprint[0] / 2;
  const hd = def.footprint[1] / 2;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const out: [number, number][] = [];
  for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as const) {
    out.push([x + lx * c + lz * s, z - lx * s + lz * c]);
  }
  return out;
}

export function footprintRadius(def: MachineDef): number {
  return Math.hypot(def.footprint[0], def.footprint[1]) / 2;
}

export function padAt(x: number, z: number, y: number, pads: readonly BuildPad[] = ALL_PADS): BuildPad | null {
  for (const p of pads) {
    if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && Math.abs(y - p.y) < 0.3) return p;
  }
  return null;
}

function onGrid(v: number): boolean {
  const k = v / ECONOMY.snap;
  return Math.abs(k - Math.round(k)) < 1e-6;
}

/** Oriented-rectangle overlap via separating axes (with clearance). */
function rectsOverlap(a: [number, number][], b: [number, number][], clearance: number): boolean {
  const axes: [number, number][] = [];
  for (const poly of [a, b]) {
    for (let i = 0; i < 2; i++) {
      const p0 = poly[i]!;
      const p1 = poly[i + 1]!;
      const ex = p1[0] - p0[0];
      const ez = p1[1] - p0[1];
      const len = Math.hypot(ex, ez) || 1;
      axes.push([-ez / len, ex / len]);
    }
  }
  for (const [ax, az] of axes) {
    let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
    for (const [x, z] of a) {
      const d = x * ax + z * az;
      aMin = Math.min(aMin, d);
      aMax = Math.max(aMax, d);
    }
    for (const [x, z] of b) {
      const d = x * ax + z * az;
      bMin = Math.min(bMin, d);
      bMax = Math.max(bMax, d);
    }
    if (aMax + clearance <= bMin || bMax + clearance <= aMin) return false;
  }
  return true;
}

export function regionAt(x: number, z: number): RegionId {
  return regionAtPoint(x, z);
}

export interface PlacementInfo {
  region: RegionId;
  y: number;
  cost: number;
}

/** Validate a PlaceMachine request. Reasons use the language of spec §13.2. */
export function validatePlacement(state: WorldState, defId: string, position: Vec3, yaw: number, ignoreId?: string): Validation<PlacementInfo> {
  const def = MACHINES[defId];
  if (!def) return { ok: false, reason: 'Unknown structure' };
  if (!def.buildable) return { ok: false, reason: 'Tissue sockets are part of the host and cannot be grown' };
  if (def.stage > state.stage) return { ok: false, reason: `Locked: unlocks at Stage ${def.stage}` };
  const [x, y, z] = position;
  if (![x, y, z, yaw].every(Number.isFinite)) return { ok: false, reason: 'Invalid position' };
  if (!onGrid(x) || !onGrid(z)) return { ok: false, reason: 'Not on the 0.5 m grid' };
  const stepK = yaw / ECONOMY.rotationStep;
  if (Math.abs(stepK - Math.round(stepK)) > 1e-6) return { ok: false, reason: 'Rotation must be a 45° step' };
  const region = regionAt(x, z);
  if (!state.regions[region].unlocked) return { ok: false, reason: 'Locked: this region opens at a later stage' };
  let surfaceY = y;
  if (def.placement === 'inflow') {
    const site = INFLOW_SITES.find((s) => Math.hypot(s.position[0] - x, s.position[2] - z) <= s.radius);
    if (!site) return { ok: false, reason: 'Wrong surface: collectors grow only on a host inflow socket' };
    if (Math.abs(site.position[0] - x) > 1e-6 || Math.abs(site.position[2] - z) > 1e-6) return { ok: false, reason: 'Centre the collector on the inflow socket' };
    surfaceY = site.position[1];
  } else if (def.placement === 'pocket') {
    const pocket = GAS_POCKETS.find((p) => Math.hypot(p.position[0] - x, p.position[2] - z) <= p.radius);
    if (!pocket) return { ok: false, reason: 'Wrong surface: gas vents grow only over a bubble pool (gas pocket)' };
    if (Math.abs(pocket.position[0] - x) > 1e-6 || Math.abs(pocket.position[2] - z) > 1e-6) return { ok: false, reason: 'Centre the vent on the bubble pool' };
    surfaceY = pocket.position[1];
  } else if (def.placement === 'outlet') {
    const sock = OUTLET_SOCKETS.find((p) => Math.hypot(p.position[0] - x, p.position[2] - z) <= p.radius);
    if (!sock) return { ok: false, reason: 'Wrong surface: relief outlets grow only on an approved outlet channel (Waste Outlet, distal floor channel, basin east channel)' };
    if (Math.abs(sock.position[0] - x) > 1e-6 || Math.abs(sock.position[2] - z) > 1e-6) return { ok: false, reason: 'Centre the outlet on the channel' };
    surfaceY = sock.position[1];
  } else {
    const corners = footprintCorners(def, x, z, yaw);
    const pad = padAt(x, z, y);
    if (!pad) return { ok: false, reason: 'Wrong surface: grow on a build pad' };
    for (const [cx, cz] of corners) {
      if (cx < pad.minX - 1e-6 || cx > pad.maxX + 1e-6 || cz < pad.minZ - 1e-6 || cz > pad.maxZ + 1e-6) return { ok: false, reason: 'Too close to the pad edge' };
    }
    surfaceY = pad.y;
  }
  const mine = footprintCorners(def, x, z, yaw);
  for (const other of Object.values(state.machines)) {
    if (other.id === ignoreId) continue;
    const od = getDef(other);
    if (Math.abs(other.position[1] - surfaceY) > 2) continue;
    if (Math.hypot(other.position[0] - x, other.position[2] - z) > footprintRadius(def) + footprintRadius(od) + ECONOMY.clearance) continue;
    if (rectsOverlap(mine, footprintCorners(od, other.position[0], other.position[2], other.yaw), ECONOMY.clearance)) {
      return { ok: false, reason: `Occupied space: overlaps ${od.name}` };
    }
  }
  if (state.biomass + 1e-9 < def.cost) return { ok: false, reason: `Not enough Biomass (${def.cost} needed)` };
  return { ok: true, region, y: surfaceY, cost: def.cost };
}

export interface LinkInfo {
  resource: ResourceId;
  length: number;
  cost: number;
  /** Configurable endpoints that this link would set (machine id → resource). */
  configures: string[];
}

export function routeLength(points: readonly Vec3[]): number {
  let t = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    t += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return t;
}

export function linkRoute(src: MachineState, srcPort: string, dst: MachineState, dstPort: string, waypoints: readonly Vec3[]): Vec3[] {
  const sp = portDef(getDef(src), srcPort);
  const dp = portDef(getDef(dst), dstPort);
  if (!sp || !dp) return [];
  return [portWorld(src, sp), ...waypoints.map((w) => [w[0], w[1], w[2]] as Vec3), portWorld(dst, dp)];
}

function resName(r: ResourceId): string {
  return RESOURCES[r].label;
}

/** Validate a ConnectPorts request (typed ports, one edge per port, length cap, cost). */
/** Link length cap now (18 m; +5 m with Elastic membranes, spec §6.4). */
export function maxLinkLength(state: Readonly<WorldState>): number {
  return LINK_RULES.maxLength + (state.adaptations.includes('elasticMembranes') ? ADAPTATION_EFFECTS.elasticMembranes : 0);
}

export function validateLink(state: WorldState, sourceId: string, sourcePort: string, targetId: string, targetPort: string, waypoints: readonly Vec3[] = [], reinforced = false): Validation<LinkInfo> {
  const src = state.machines[sourceId];
  const dst = state.machines[targetId];
  if (!src || !dst) return { ok: false, reason: 'That structure no longer exists' };
  if (src.id === dst.id) return { ok: false, reason: 'Cannot link a structure to itself' };
  const sDef = getDef(src);
  const dDef = getDef(dst);
  const sp = portDef(sDef, sourcePort);
  const dp = portDef(dDef, targetPort);
  if (!sp || !dp) return { ok: false, reason: 'Unknown port' };
  if (sp.direction !== 'out') return { ok: false, reason: 'Start from an output port' };
  if (dp.direction !== 'in') return { ok: false, reason: 'Incompatible port: that is an output' };
  if (src.region !== dst.region) return { ok: false, reason: 'Blocked route: each region grows its own network — link structures in the same region' };
  if (waypoints.length > 4) return { ok: false, reason: 'Too many waypoints' };
  if (reinforced && state.stage < LINK_RULES.reinforcedStage) return { ok: false, reason: `Locked: reinforced membranes unlock at Stage ${LINK_RULES.reinforcedStage}` };
  for (const l of Object.values(state.links)) {
    if (l.source === src.id && l.sourcePort === sourcePort) return { ok: false, reason: `Output already connected (${sp.label})` };
    if (l.target === dst.id && l.targetPort === targetPort) return { ok: false, reason: `Input already connected (${dp.label})` };
  }
  const sRes = portResource(src, sp);
  const dRes = portResource(dst, dp);
  const configures: string[] = [];
  let resource: ResourceId;
  if (sRes === null && dRes === null) return { ok: false, reason: 'Set a resource first: link a typed output into this fitting' };
  if (sRes === null) {
    // An unset fitting as source cannot be typed by its outgoing edge if it has nothing to give.
    if (!dRes || !sDef.configurable?.includes(dRes)) return { ok: false, reason: 'Incompatible port' };
    resource = dRes;
    configures.push(src.id);
  } else {
    resource = sRes;
  }
  if (dRes === null) {
    if (!dDef.configurable?.includes(resource)) {
      const allowed = (dDef.configurable ?? []).map(resName).join(', ');
      return { ok: false, reason: `Incompatible port: ${dDef.name} accepts ${allowed || 'nothing'}, not ${resName(resource)}` };
    }
    configures.push(dst.id);
  } else if (dRes !== resource) {
    return { ok: false, reason: `Incompatible port: ${resName(resource)} → ${resName(dRes)} input` };
  }
  const route = linkRoute(src, sourcePort, dst, targetPort, waypoints);
  const length = routeLength(route);
  const maxLen = maxLinkLength(state);
  if (length > maxLen + 1e-9) return { ok: false, reason: `Too long: ${length.toFixed(1)} m > ${maxLen} m — add a relay` };
  const cost = linkCost(length, reinforced);
  if (state.biomass + 1e-9 < cost) return { ok: false, reason: `Not enough Biomass (${cost} needed)` };
  return { ok: true, resource, length, cost, configures };
}
