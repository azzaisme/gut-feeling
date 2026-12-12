/**
 * World composition (spec §4): the authored regions in one frame. Aggregates the per-region layout
 * data so placement, host supply and the map never special-case a region.
 */
import type { RegionId, Vec3 } from '../sim/types';
import { NICHE, type BuildPad, type FixedSocket } from './niche';
import { VILLUS } from './villus';
import { BASIN, type GasPocket } from './basin';
import { DISTAL, OUTLET_SOCKETS } from './distal';

export { OUTLET_SOCKETS };

export interface InflowSite {
  readonly id: string;
  readonly region: RegionId;
  readonly position: Vec3;
  readonly yaw: number;
  readonly radius: number;
}

export const INFLOW_SITES: readonly InflowSite[] = [
  ...NICHE.inflowSockets.map((s) => ({ ...s, region: 'niche' as RegionId })),
  ...VILLUS.inflowSockets.map((s) => ({ ...s, region: 'villus' as RegionId })),
  ...BASIN.inflowSockets.map((s) => ({ ...s, region: 'basin' as RegionId })),
  ...DISTAL.inflowSockets.map((s) => ({ ...s, region: 'distal' as RegionId })),
];

/** Valid gas-vent pockets (spec §6.2 "outlet at valid gas pocket"), by region. */
export const GAS_POCKETS: readonly (GasPocket & { readonly region: RegionId })[] = [
  ...BASIN.pockets.map((p) => ({ ...p, region: 'basin' as RegionId })),
  ...DISTAL.pockets.map((p) => ({ ...p, region: 'distal' as RegionId })),
];

export const ALL_PADS: readonly BuildPad[] = [...NICHE.pads, ...VILLUS.pads, ...BASIN.pads, ...DISTAL.pads];

/** Fixed tissue sockets created when a region unlocks (the niche's exist from New Game). */
export const REGION_SOCKETS: Readonly<Partial<Record<RegionId, readonly FixedSocket[]>>> = {
  niche: NICHE.sockets,
  villus: VILLUS.sockets,
  basin: BASIN.sockets,
  distal: DISTAL.sockets,
};

/**
 * Gifted structures that appear when a region unlocks (spec §11 Stage 4 immune tutorial: one
 * precharged demo beacon at an authored spot). Zero refund value; demolishing it never re-gifts.
 */
export const REGION_PREBUILT: Readonly<Partial<Record<RegionId, readonly { id: string; defId: string; position: Vec3; yaw: number; charge?: number }[]>>> = {
  distal: [{ id: 'd-demo-beacon', defId: 'immuneBeacon', position: [138, 0, 55.5], yaw: 0, charge: 100 }],
};

/**
 * Fixed sockets that appear in already-open regions when a stage begins (spec §7.3: "one SCFA
 * uptake socket from Stage 3" in every region). Regions unlocked later get theirs on unlock.
 */
export const STAGE_SOCKETS: Readonly<Record<number, readonly (FixedSocket & { readonly region: RegionId })[]>> = {
  3: [
    { id: 'sock-scfa', defId: 'scfaSocket', region: 'niche', position: [12.5, 0, 3], yaw: Math.PI / 2, resource: 'scfa', label: 'Niche SCFA uptake' },
    { id: 'v-sock-scfa', defId: 'scfaSocket', region: 'villus', position: [55, 0, 9.5], yaw: 0, resource: 'scfa', label: 'Villus SCFA uptake' },
  ],
  // Spec §7.3: "one mucus repair socket from Stage 4" in every region (the distal one is authored with the hall).
  4: [
    { id: 'sock-mucus', defId: 'mucusSocket', region: 'niche', position: [14.5, 0, -2], yaw: Math.PI / 2, resource: 'mucus', label: 'Niche mucus repair socket' },
    { id: 'v-sock-mucus', defId: 'mucusSocket', region: 'villus', position: [50.5, 0, 9.5], yaw: 0, resource: 'mucus', label: 'Villus mucus repair socket' },
    { id: 'b-sock-mucus', defId: 'mucusSocket', region: 'basin', position: [135.5, 0, 12.5], yaw: 0, resource: 'mucus', label: 'Basin mucus repair socket' },
  ],
};

/**
 * Peristaltic bands (spec §8.2 Peristaltic pulse: "mark one corridor; selected links in corridor
 * run ×.5"): one authored band per region over its busiest floor. A link with any route point in
 * the marked band is throttled while the pulse is active.
 */
export interface PeristalticBand {
  readonly id: string;
  readonly region: RegionId;
  readonly label: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export const PERISTALTIC_BANDS: readonly PeristalticBand[] = [
  { id: 'band-niche', region: 'niche', label: 'the niche’s central fold', minX: -9, maxX: 12, minZ: -14, maxZ: 4 },
  { id: 'band-villus', region: 'villus', label: 'the villus floor', minX: 44, maxX: 82, minZ: -8, maxZ: 8 },
  { id: 'band-basin', region: 'basin', label: 'the basin’s west floor', minX: 100, maxX: 122, minZ: -12, maxZ: 12 },
  { id: 'band-distal', region: 'distal', label: 'the distal colon’s north floor', minX: 101, maxX: 149, minZ: 44, maxZ: 64 },
];

/**
 * Fast-travel nodes (spec §5): safe landing nodes discovered on foot. The niche node is the spawn
 * and the acid-exposure fallback. Never a teleport into a locked region.
 */
export interface TravelNode {
  readonly id: string;
  readonly region: RegionId;
  readonly label: string;
  readonly position: Vec3;
  readonly yaw: number;
}

export const TRAVEL_NODES: readonly TravelNode[] = [
  { id: 'node-niche', region: 'niche', label: 'Safe Niche landing', position: [...NICHE.spawn] as Vec3, yaw: 0 },
  { id: 'node-villus', region: 'villus', label: 'Villus west mouth', position: [44, 0, 0], yaw: -Math.PI / 2 },
  { id: 'node-basin', region: 'basin', label: 'Basin west mouth', position: [101.5, 0, -2], yaw: -Math.PI / 2 },
  { id: 'node-distal', region: 'distal', label: 'Distal north mouth', position: [125, 0, 42], yaw: Math.PI },
  { id: 'node-outlet', region: 'distal', label: 'Waste Outlet', position: [125, 0, 95], yaw: Math.PI },
];

/**
 * Acid floods (spec §4 Stage 1 “acid hazards”, §5, §7.2): a clearly marked stomach-acid seep in the
 * niche that floods during the active phase of a meal (not the opening First meal). Machines inside
 * lose 0.25 integrity/s while flooded; a player who wanders in gets a warning and is returned to the
 * last safe node. It never covers an essential route.
 */
export interface AcidZone {
  readonly id: string;
  readonly region: RegionId;
  readonly label: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export const ACID_ZONES: readonly AcidZone[] = [{ id: 'acid-niche', region: 'niche', label: 'stomach-acid seep', minX: -12, maxX: -4.5, minZ: 8.5, maxZ: 14.5 }];

export function inAcidZone(z: AcidZone, x: number, zz: number): boolean {
  return x >= z.minX && x <= z.maxX && zz >= z.minZ && zz <= z.maxZ;
}

/** Which region a world position belongs to (regions are laid out west → east). */
export function regionAtPoint(x: number, z: number): RegionId {
  if (x > BASIN.boundaryX) return z > DISTAL.boundaryZ ? 'distal' : 'basin';
  return x > VILLUS.boundaryX ? 'villus' : 'niche';
}

/** Display names and map geometry for each region (map panel, HUD). */
export const REGION_MAP: Readonly<Record<RegionId, { name: string; center: [number, number]; radius: number }>> = {
  niche: { name: 'Safe Niche', center: [0, 0], radius: NICHE.radius },
  villus: { name: 'Villus Forest', center: [VILLUS.center[0], VILLUS.center[2]], radius: VILLUS.radius },
  basin: { name: 'Fermentation Basin', center: [BASIN.center[0], BASIN.center[2]], radius: BASIN.radius },
  distal: { name: 'Distal Colon', center: [DISTAL.center[0], DISTAL.center[2]], radius: DISTAL.radius },
};
