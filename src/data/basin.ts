/**
 * Fermentation Basin layout (spec §4, §7.3, §11, §12.1): the third region (proximal colon), reached
 * from the villus east ring through an 11 m tissue corridor. Pure data shared by the simulation
 * (pads, inflow socket, gas-vent pockets, fixed tissue sockets, patches) and the world builder
 * (collision proxies, procedural scenery). Same world frame as the niche (metres, y up, north = −z).
 *
 * A broad ~54 m round basin centred at x = 125: deep plum shadows, muted teal and honey amber.
 * The central domed fermentation chamber stands in the middle (solid landmark); two floor pads lie
 * west and east of it, a raised build shelf to the north and another to the south-west, each with a
 * ramp. Bubble pools ring the chamber — they are the valid gas-vent pockets. The sealed gate to the
 * distal colon is in the south wall, in sight from the west mouth (the distal colon is M4).
 */
import type { Vec3 } from '../sim/types';
import type { BuildPad, FixedSocket, RampSpec, ShelfBlock } from './niche';

export interface GasPocket {
  readonly id: string;
  readonly position: Vec3;
  /** Placement snap radius (vents centre on the pocket). */
  readonly radius: number;
  readonly label: string;
}

export const BASIN = {
  region: 'basin' as const,
  center: [125, 0, 0] as Vec3,
  radius: 27,
  wallHeight: 9,
  domeHeight: 19,
  /** Corridor from the villus east ring to the basin west mouth (floor y = 0). */
  corridor: { x0: 88, x1: 99, halfWidth: 3.2, height: 6.5 },
  /** Region boundary: everything east of this x belongs to the basin. */
  boundaryX: 93.5,
  arrival: [101.5, 0, 0] as Vec3,
  /** Host food inlet overhead and the basin collector inflow socket below it (its own site). */
  inlet: [142, 17, -12] as Vec3,
  inflowSockets: [{ id: 'inflow-basin', position: [142, 0, -12] as Vec3, yaw: 0, radius: 1.2 }],
  /** Central domed fermentation chamber (landmark, solid). */
  chamber: { center: [125, 0, 0] as Vec3, radius: 5.5, height: 7.5 },
  /** Sealed gate to the distal colon in the south wall; opens with the Stage 3 gate (tease, M4). */
  gate: { center: [125, 4.6, 27] as Vec3, ringRadius: 4.2, tunnelDepth: 6, tunnelHalfWidth: 3.2, tunnelHeight: 6.5 },
  pads: [
    { id: 'pad-b-west', region: 'basin', minX: 103, maxX: 117, minZ: -7, maxZ: 6, y: 0 },
    { id: 'pad-b-east', region: 'basin', minX: 133, maxX: 146, minZ: -6, maxZ: 7, y: 0 },
    { id: 'pad-b-north-shelf', region: 'basin', minX: 117.5, maxX: 132.5, minZ: -22.5, maxZ: -14.5, y: 1.5 },
    { id: 'pad-b-sw-shelf', region: 'basin', minX: 109.5, maxX: 120, minZ: 12.5, maxZ: 20.5, y: 1.5 },
  ] satisfies BuildPad[] as readonly BuildPad[],
  shelves: [
    { kind: 'shelf', size: [16, 1.5, 9], position: [125, 0.75, -18.5] },
    { kind: 'shelf', size: [11.5, 1.5, 9], position: [114.75, 0.75, 16.5] },
    // Knee-high crypt folds framing the floor (solid).
    { kind: 'fold', size: [0.9, 0.7, 4.5], position: [149.5, 0.35, -2] },
    { kind: 'fold', size: [4.5, 0.7, 0.9], position: [139, 0.35, 16.5] },
  ] satisfies ShelfBlock[] as readonly ShelfBlock[],
  ramps: [
    // East-facing ramp onto the north shelf (from the walkway north of the west pad).
    { from: [110.5, 0, -18.5], to: [116.5, 1.5, -18.5], width: 3 },
    // South-facing ramp from the west pad onto the south-west shelf.
    { from: [113, 0, 6.5], to: [113, 1.5, 12], width: 3 },
  ] satisfies RampSpec[] as readonly RampSpec[],
  /**
   * Bubble pools around the chamber: the only valid outlets for gas vents (spec §6.2 "outlet at
   * valid gas pocket", §7.3). A vent grows centred on a pocket, like a collector on an inflow.
   */
  pockets: [
    { id: 'pocket-b-1', position: [120, 0, 10.5], radius: 1.2, label: 'South-west bubble pool' },
    { id: 'pocket-b-2', position: [131, 0, 10.5], radius: 1.2, label: 'South-east bubble pool' },
    { id: 'pocket-b-3', position: [119.5, 0, -10], radius: 1.2, label: 'North-west bubble pool' },
  ] satisfies GasPocket[] as readonly GasPocket[],
  /**
   * Fixed tissue sockets (spec §7.3): two nutrient uptake sockets, the SCFA uptake socket (Stage 3)
   * and a low-capacity waste drain.
   */
  sockets: [
    { id: 'b-sock-uptake-a', defId: 'uptakeSocket', position: [133.5, 0, -10], yaw: Math.PI, label: 'Basin uptake socket A' },
    { id: 'b-sock-uptake-b', defId: 'uptakeSocket', position: [137, 0, -10], yaw: Math.PI, label: 'Basin uptake socket B' },
    { id: 'b-sock-scfa', defId: 'scfaSocket', position: [140, 0, 10.5], yaw: 0, resource: 'scfa', label: 'Basin SCFA uptake' },
    { id: 'b-sock-drain', defId: 'wasteDrain', position: [145, 0, 10.5], yaw: 0, label: 'Basin waste drain' },
  ] satisfies FixedSocket[] as readonly FixedSocket[],
  /** Honey/teal light shafts from the dome (x, z, radius). */
  shafts: [
    [112, -4, 2.6],
    [138, 4, 2.4],
    [125, -18, 2.2],
    [109, 17, 2.0],
  ] as readonly [number, number, number][],
} as const;

/** Walkable rectangles the decorative crypt pillars must keep clear (pads, ramps, paths, sockets). */
export const BASIN_CLEAR: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
  { minX: 96, maxX: 152, minZ: -8, maxZ: 8 }, // west mouth → chamber → east pad
  { minX: 100, maxX: 150, minZ: -14, maxZ: 14 }, // ring walkway around the chamber, pockets, sockets
  { minX: 108, maxX: 135, minZ: -24, maxZ: -13 }, // north shelf + ramp
  { minX: 108, maxX: 122, minZ: 5, maxZ: 22 }, // south-west shelf + ramp
  { minX: 120, maxX: 130, minZ: 10, maxZ: 30 }, // path to the distal gate
  { minX: 136, maxX: 148, minZ: -16, maxZ: 13 }, // collector site and drain
];
