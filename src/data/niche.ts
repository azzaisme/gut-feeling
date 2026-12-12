/**
 * Safe Niche layout (spec §4, §12.1): the protected landing niche near the stomach outlet.
 * Pure data shared by the simulation (build pads, sockets, prebuilt starter network) and the
 * world builder (collision proxies and procedural render geometry). Coordinates in metres,
 * y up, north = −z. The niche is a ~48 m round chamber with the food inlet overhead to the north,
 * two raised shelves reached by ramps, and the giant outlet ring (sealed until Stage 1) in the
 * east wall.
 */
import type { RegionId, Vec3 } from '../sim/types';

export interface BuildPad {
  readonly id: string;
  readonly region: RegionId;
  /** Axis-aligned rectangle on the walkable surface. */
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Surface height. */
  readonly y: number;
}

/** Solid block (collision + render). */
export interface ShelfBlock {
  readonly kind: 'shelf' | 'fold';
  readonly size: Vec3;
  readonly position: Vec3;
}

/** Walkable ramp from (x0,z0) at y0 to (x1,z1) at y1. */
export interface RampSpec {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly width: number;
}

export interface FixedSocket {
  readonly id: string;
  readonly defId: 'uptakeSocket' | 'fibreOverflow' | 'wasteDrain' | 'waterSeep' | 'scfaSocket' | 'mucusSocket';
  readonly position: Vec3;
  readonly yaw: number;
  /** Preconfigured resource, if any. */
  readonly resource?: 'sugar' | 'amino' | 'lipid' | 'waste' | 'residualWaste' | 'scfa' | 'mucus';
  readonly label: string;
}

export interface PrebuiltMachine {
  readonly id: string;
  readonly defId: string;
  readonly position: Vec3;
  readonly yaw: number;
  readonly resource?: 'water';
  /** Withered starting colony frame (spec §2: “a withered colony”), overriding §6.3 start values. */
  readonly colony?: { readonly vitality: number; readonly population: number };
}

export interface PrebuiltLink {
  readonly id: string;
  readonly source: string;
  readonly sourcePort: string;
  readonly target: string;
  readonly targetPort: string;
}

export const NICHE = {
  region: 'niche' as RegionId,
  radius: 24,
  wallHeight: 7,
  domeHeight: 15,
  spawn: [0, 0, 15] as Vec3,
  spawnYaw: 0,
  /** Host food inlet overhead (gold beam) and the collector inflow socket below it. */
  inlet: [0, 15, -13] as Vec3,
  inflowSockets: [{ id: 'inflow-1', position: [0, 0, -13] as Vec3, yaw: 0, radius: 1.2 }],
  /** Outlet ring landmark in the east wall; sealed until the Stage 1 gate. */
  gate: { center: [23.6, 4.6, 0] as Vec3, ringRadius: 4.2, tunnelDepth: 6, tunnelHalfWidth: 3.2, tunnelHeight: 6.5 },
  pads: [
    { id: 'pad-central', region: 'niche', minX: -7.5, maxX: 11, minZ: -11, maxZ: 7, y: 0 },
    { id: 'pad-south', region: 'niche', minX: -8, maxX: 8, minZ: 8.5, maxZ: 13, y: 0 },
    { id: 'pad-west-shelf', region: 'niche', minX: -20, maxX: -12.5, minZ: -11, maxZ: 3, y: 1.2 },
    { id: 'pad-ne-shelf', region: 'niche', minX: 3.5, maxX: 11.5, minZ: -19.5, maxZ: -13, y: 1.2 },
  ] satisfies BuildPad[] as readonly BuildPad[],
  shelves: [
    // West shelf (top at y 1.2).
    { kind: 'shelf', size: [8.5, 1.2, 15], position: [-16.25, 0.6, -4] },
    // North-east shelf (top at y 1.2).
    { kind: 'shelf', size: [9, 1.2, 8], position: [7.5, 0.6, -16.5] },
    // Low tissue folds that frame the central floor (decorative but solid, knee height).
    { kind: 'fold', size: [0.9, 0.7, 5], position: [-11.4, 0.35, 8.5] },
    { kind: 'fold', size: [5, 0.7, 0.9], position: [15, 0.35, 9.5] },
  ] satisfies ShelfBlock[] as readonly ShelfBlock[],
  ramps: [
    // East-facing ramp onto the west shelf.
    { from: [-8, 0, -9.5], to: [-12, 1.2, -9.5], width: 3 },
    // West-facing ramp onto the north-east shelf.
    { from: [16, 0, -16], to: [12, 1.2, -16], width: 3 },
  ] satisfies RampSpec[] as readonly RampSpec[],
  sockets: [
    { id: 'sock-uptake-a', defId: 'uptakeSocket', position: [-8, 0, 1.5], yaw: 0, label: 'Uptake socket A' },
    { id: 'sock-uptake-b', defId: 'uptakeSocket', position: [-4.5, 0, 3], yaw: 0, label: 'Uptake socket B' },
    { id: 'sock-host-uptake', defId: 'uptakeSocket', position: [8.5, 0, 0.5], yaw: Math.PI / 2, label: 'Host nutrient uptake' },
    { id: 'sock-fibre', defId: 'fibreOverflow', position: [-10.5, 0, -6.5], yaw: -Math.PI / 2, label: 'Fibre overflow' },
    { id: 'sock-drain', defId: 'wasteDrain', position: [9.5, 0, -11], yaw: 0, resource: 'waste', label: 'Waste drain' },
  ] satisfies FixedSocket[] as readonly FixedSocket[],
  /** Gifted starter network (spec §6.2, §11): zero refund value. */
  prebuilt: [
    { id: 'start-collector', defId: 'collector', position: [0, 0, -13], yaw: 0 },
    { id: 'start-digester', defId: 'digester', position: [-5, 0, -6], yaw: 0 },
    { id: 'start-colony', defId: 'starterColony', position: [4, 0, -3.5], yaw: 0, colony: { vitality: 8, population: 12 } },
    { id: 'start-distributor', defId: 'distributor', position: [3.5, 0, -10], yaw: 0, resource: 'water' },
  ] satisfies PrebuiltMachine[] as readonly PrebuiltMachine[],
  prebuiltLinks: [
    { id: 'start-link-water', source: 'start-collector', sourcePort: 'waterOut', target: 'start-distributor', targetPort: 'in' },
    { id: 'start-link-water-digester', source: 'start-distributor', sourcePort: 'outA', target: 'start-digester', targetPort: 'waterIn' },
    { id: 'start-link-water-colony', source: 'start-distributor', sourcePort: 'outB', target: 'start-colony', targetPort: 'waterIn' },
  ] satisfies PrebuiltLink[] as readonly PrebuiltLink[],
} as const;
