/**
 * World composition (spec §4): the authored regions in one frame. Aggregates the per-region layout
 * data so placement, host supply and the map never special-case a region.
 */
import type { RegionId, Vec3 } from '../sim/types';
import { NICHE, type BuildPad, type FixedSocket } from './niche';
import { VILLUS } from './villus';
import { BASIN, type GasPocket } from './basin';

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
];

/** Valid gas-vent pockets (spec §6.2 "outlet at valid gas pocket"), by region. */
export const GAS_POCKETS: readonly (GasPocket & { readonly region: RegionId })[] = BASIN.pockets.map((p) => ({ ...p, region: 'basin' as RegionId }));

export const ALL_PADS: readonly BuildPad[] = [...NICHE.pads, ...VILLUS.pads, ...BASIN.pads];

/** Fixed tissue sockets created when a region unlocks (the niche's exist from New Game). */
export const REGION_SOCKETS: Readonly<Partial<Record<RegionId, readonly FixedSocket[]>>> = {
  niche: NICHE.sockets,
  villus: VILLUS.sockets,
  basin: BASIN.sockets,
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
];

/** Which region a world position belongs to (regions are laid out west → east). */
export function regionAtPoint(x: number, _z: number): RegionId {
  if (x > BASIN.boundaryX) return 'basin';
  return x > VILLUS.boundaryX ? 'villus' : 'niche';
}

/** Display names and map geometry for each region (map panel, HUD). */
export const REGION_MAP: Readonly<Record<RegionId, { name: string; center: [number, number]; radius: number }>> = {
  niche: { name: 'Safe Niche', center: [0, 0], radius: NICHE.radius },
  villus: { name: 'Villus Forest', center: [VILLUS.center[0], VILLUS.center[2]], radius: VILLUS.radius },
  basin: { name: 'Fermentation Basin', center: [BASIN.center[0], BASIN.center[2]], radius: BASIN.radius },
  distal: { name: 'Distal Colon', center: [VILLUS.center[0] + 62, 58], radius: 25 },
};
