/**
 * World composition (spec §4): the authored regions in one frame. Aggregates the per-region layout
 * data so placement, host supply and the map never special-case a region.
 */
import type { RegionId, Vec3 } from '../sim/types';
import { NICHE, type BuildPad, type FixedSocket } from './niche';
import { VILLUS } from './villus';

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
];

export const ALL_PADS: readonly BuildPad[] = [...NICHE.pads, ...VILLUS.pads];

/** Fixed tissue sockets created when a region unlocks (the niche's exist from New Game). */
export const REGION_SOCKETS: Readonly<Partial<Record<RegionId, readonly FixedSocket[]>>> = {
  niche: NICHE.sockets,
  villus: VILLUS.sockets,
};

/** Which region a world position belongs to (regions are laid out west → east). */
export function regionAtPoint(x: number, _z: number): RegionId {
  return x > VILLUS.boundaryX ? 'villus' : 'niche';
}

/** Display names and map geometry for each region (map panel, HUD). */
export const REGION_MAP: Readonly<Record<RegionId, { name: string; center: [number, number]; radius: number }>> = {
  niche: { name: 'Safe Niche', center: [0, 0], radius: NICHE.radius },
  villus: { name: 'Villus Forest', center: [VILLUS.center[0], VILLUS.center[2]], radius: VILLUS.radius },
  basin: { name: 'Fermentation Basin', center: [VILLUS.center[0] + 62, 0], radius: 27 },
  distal: { name: 'Distal Colon', center: [VILLUS.center[0] + 62, 58], radius: 25 },
};
