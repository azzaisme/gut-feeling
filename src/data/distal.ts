/**
 * Distal colon layout (spec §4, §7.3, §9, §11, §12.1): the fourth region, reached from the basin's
 * south ring through a 10 m tissue corridor, plus the Waste Outlet (“Point of No Return”) service
 * alcove beyond its south mouth. Pure data shared by the simulation (pads, inflow socket, fixed
 * sockets, approved outlet sockets, immune entries, pathogen anchors) and the world builder
 * (collision proxies, procedural scenery). Same world frame as the niche (metres, y up, north = −z).
 *
 * A broad ~56 m round hall centred at z = 66 south of the basin: dark mauve damaged tissue that
 * heals to rose and green. Landmarks: the massive healing membrane arch spanning the hall east–west
 * (a translucent sheet with a travelling neural pulse), three ivory immune-entry crypts in the walls,
 * and the signposted drain of the Waste Outlet in sight from the north mouth. Two floor pads, two
 * raised build shelves with ramps, a collector site under its own inlet beam.
 */
import type { Vec3 } from '../sim/types';
import type { GasPocket } from './basin';
import type { BuildPad, FixedSocket, RampSpec, ShelfBlock } from './niche';

/** Approved outlet socket for relief outlets (spec §6.2 “at approved outlet socket”). */
export interface OutletSocket {
  readonly id: string;
  readonly position: Vec3;
  readonly radius: number;
  readonly label: string;
}

export const DISTAL = {
  region: 'distal' as const,
  center: [125, 0, 66] as Vec3,
  radius: 28,
  wallHeight: 9,
  domeHeight: 18,
  /** Corridor from the basin's south ring to the distal north mouth (floor y = 0), along +z. */
  corridor: { z0: 27, z1: 39.5, halfWidth: 3.2, height: 6.5 },
  /** Region boundary: south of this z (and east of the villus) belongs to the distal colon. */
  boundaryZ: 31,
  arrival: [125, 0, 42] as Vec3,
  /** Host food inlet overhead and the distal collector inflow socket below it (its own site). */
  inlet: [113, 16, 47] as Vec3,
  inflowSockets: [{ id: 'inflow-distal', position: [113, 0, 47] as Vec3, yaw: 0, radius: 1.2 }],
  /** Healing membrane arch spanning the hall east–west (landmark; legs are solid). */
  arch: { center: [125, 0, 66] as Vec3, span: 17, height: 15, thickness: 1.1, legRadius: 1.6 },
  pads: [
    { id: 'pad-d-west', region: 'distal', minX: 103, maxX: 117.5, minZ: 52, maxZ: 63, y: 0 },
    { id: 'pad-d-east', region: 'distal', minX: 132.5, maxX: 147, minZ: 52, maxZ: 63, y: 0 },
    { id: 'pad-d-sw-shelf', region: 'distal', minX: 103, maxX: 114, minZ: 72, maxZ: 81, y: 1.5 },
    { id: 'pad-d-se-shelf', region: 'distal', minX: 136, maxX: 147, minZ: 72, maxZ: 81, y: 1.5 },
  ] satisfies BuildPad[] as readonly BuildPad[],
  shelves: [
    { kind: 'shelf', size: [11, 1.5, 9], position: [108.5, 0.75, 76.5] },
    { kind: 'shelf', size: [11, 1.5, 9], position: [141.5, 0.75, 76.5] },
    // Knee-high haustral folds framing the floor (solid).
    { kind: 'fold', size: [0.9, 0.7, 4.5], position: [149.5, 0.35, 68] },
    { kind: 'fold', size: [0.9, 0.7, 4.5], position: [100.5, 0.35, 58] },
  ] satisfies ShelfBlock[] as readonly ShelfBlock[],
  ramps: [
    // North-facing ramps from the floor onto both shelves (towards the arch).
    { from: [111.5, 0, 67], to: [111.5, 1.5, 72], width: 3 },
    { from: [138.5, 0, 67], to: [138.5, 1.5, 72], width: 3 },
  ] satisfies RampSpec[] as readonly RampSpec[],
  /**
   * Fixed tissue sockets (spec §7.3): two nutrient uptake sockets, the SCFA uptake socket, the mucus
   * repair socket (Stage 4, under the healing arch) and a low-capacity waste drain.
   */
  sockets: [
    { id: 'd-sock-uptake-a', defId: 'uptakeSocket', position: [119.5, 0, 46.5], yaw: Math.PI, label: 'Distal uptake socket A' },
    { id: 'd-sock-uptake-b', defId: 'uptakeSocket', position: [127, 0, 47], yaw: Math.PI, label: 'Distal uptake socket B' },
    { id: 'd-sock-scfa', defId: 'scfaSocket', position: [129.5, 0, 66], yaw: -Math.PI / 2, resource: 'scfa', label: 'Distal SCFA uptake' },
    { id: 'd-sock-mucus', defId: 'mucusSocket', position: [120.5, 0, 66], yaw: Math.PI / 2, resource: 'mucus', label: 'Distal mucus repair socket' },
    { id: 'd-sock-drain', defId: 'wasteDrain', position: [125, 0, 50.5], yaw: 0, label: 'Distal waste drain' },
  ] satisfies FixedSocket[] as readonly FixedSocket[],
  /** One bubble pool between the pads: a valid gas-vent pocket for fermenters grown here. */
  pockets: [{ id: 'pocket-d-1', position: [121, 0, 53], radius: 1.2, label: 'Distal bubble pool' }] satisfies GasPocket[] as readonly GasPocket[],
  /** Waste Outlet (“Point of No Return”) service alcove beyond the south mouth. */
  outlet: { center: [125, 0, 103] as Vec3, radius: 9, corridor: { z0: 92, z1: 96, halfWidth: 3.6 }, drain: [125, 0, 106] as Vec3 },
  /** Shafts of rose light through the dome (x, z, radius). */
  shafts: [
    [110, 56, 2.4],
    [141, 58, 2.4],
    [125, 78, 2.2],
    [108, 79, 2.0],
  ] as readonly [number, number, number][],
} as const;

/** Approved outlet sockets for relief outlets: the Waste Outlet alcove, the distal floor and the basin. */
export const OUTLET_SOCKETS: readonly (OutletSocket & { readonly region: 'distal' | 'basin' })[] = [
  { id: 'outlet-1', region: 'distal', position: [119.5, 0, 101], radius: 1.2, label: 'Waste Outlet channel 1' },
  { id: 'outlet-2', region: 'distal', position: [125, 0, 99], radius: 1.2, label: 'Waste Outlet channel 2' },
  { id: 'outlet-3', region: 'distal', position: [130.5, 0, 101], radius: 1.2, label: 'Waste Outlet channel 3' },
  { id: 'outlet-d-floor', region: 'distal', position: [125, 0, 58.5], radius: 1.2, label: 'Distal outlet channel' },
  { id: 'outlet-b-east', region: 'basin', position: [149, 0, 8], radius: 1.2, label: 'Basin outlet channel' },
];

/** Walkable rectangles the decorative folds must keep clear (pads, ramps, paths, sockets). */
export const DISTAL_CLEAR: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
  { minX: 119, maxX: 131, minZ: 36, maxZ: 96 }, // north mouth → arch → south mouth
  { minX: 101, maxX: 149, minZ: 44, maxZ: 68 }, // floor pads, collector site, sockets
  { minX: 101, maxX: 149, minZ: 64, maxZ: 90 }, // ramps, shelves, drain, outlet channel
];

/**
 * Finer clearances for flat floor decoration (M9 streams and ground scatter, no collision): the
 * walkway, build pads and shelves, ramps, the collector site, sockets, arch legs and the bubble
 * pool. DISTAL_CLEAR (above) is deliberately coarse for the tall wall folds and flora.
 */
export const DISTAL_DECOR_CLEAR: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
  { minX: 119, maxX: 131, minZ: 36, maxZ: 96 }, // north mouth → arch → south mouth walkway
  ...DISTAL.pads.map((p) => ({ minX: p.minX - 0.6, maxX: p.maxX + 0.6, minZ: p.minZ - 0.6, maxZ: p.maxZ + 0.6 })),
  { minX: 108.5, maxX: 114.5, minZ: 65, maxZ: 73 }, // ramp onto the south-west shelf
  { minX: 135.5, maxX: 141.5, minZ: 65, maxZ: 73 }, // ramp onto the south-east shelf
  { minX: 109, maxX: 117, minZ: 43, maxZ: 51 }, // collector site under the inlet
  { minX: 105, maxX: 111, minZ: 63, maxZ: 69 }, // west arch leg
  { minX: 139, maxX: 145, minZ: 63, maxZ: 69 }, // east arch leg
  ...DISTAL.sockets.map((s) => ({ minX: s.position[0] - 2.2, maxX: s.position[0] + 2.2, minZ: s.position[2] - 2.2, maxZ: s.position[2] + 2.2 })),
];
