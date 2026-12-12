/**
 * Villus Forest layout (spec §4, §7.3, §11, §12.1): the second region, reached from the Safe Niche
 * outlet through a 16 m tissue corridor. Pure data shared by the simulation (pads, inflow socket,
 * fixed tissue sockets, patches) and the world builder (collision proxies, procedural scenery).
 * Coordinates in metres, y up, same world frame as the niche. The chamber is a ~50 m round hall
 * centred at x = 63 with two raised build shelves reached by ramps, a giant villus forest along the
 * walls, a branching capillary arch over the path and the (sealed, M3) basin gate in the east wall.
 */
import type { Vec3 } from '../sim/types';
import type { BuildPad, FixedSocket, RampSpec, ShelfBlock } from './niche';

export interface ChamberSpec {
  readonly center: Vec3;
  readonly radius: number;
  readonly wallHeight: number;
  readonly domeHeight: number;
}

export const VILLUS = {
  region: 'villus' as const,
  center: [63, 0, 0] as Vec3,
  radius: 25,
  wallHeight: 8,
  domeHeight: 17,
  /** Corridor from the niche outlet ring to the villus west mouth (floor y = 0). */
  corridor: { x0: 22, x1: 39.5, halfWidth: 3.2, height: 6.5 },
  /** Region boundary: everything east of this x belongs to the villus forest. */
  boundaryX: 31,
  /** Arrival point just inside the west mouth. */
  arrival: [41.5, 0, 0] as Vec3,
  /** Host food inlet overhead and the collector inflow socket below it (its own collector site). */
  inlet: [77, 17, -3] as Vec3,
  inflowSockets: [{ id: 'inflow-villus', position: [77, 0, -3] as Vec3, yaw: 0, radius: 1.2 }],
  /** Basin gate in the east wall: sealed until Stage 2, then a short tease tunnel (basin is M3). */
  gate: { center: [88, 4.6, 0] as Vec3, ringRadius: 4.2, tunnelDepth: 6, tunnelHalfWidth: 3.2, tunnelHeight: 6.5 },
  pads: [
    { id: 'pad-v-central', region: 'villus', minX: 46.5, maxX: 70.5, minZ: -7.5, maxZ: 7.5, y: 0 },
    { id: 'pad-v-north-shelf', region: 'villus', minX: 52.5, maxX: 67.5, minZ: -20.5, maxZ: -12.5, y: 1.5 },
    { id: 'pad-v-south-shelf', region: 'villus', minX: 56.5, maxX: 71.5, minZ: 12.5, maxZ: 20.5, y: 1.5 },
  ] satisfies BuildPad[] as readonly BuildPad[],
  shelves: [
    { kind: 'shelf', size: [16, 1.5, 9], position: [60, 0.75, -16.5] },
    { kind: 'shelf', size: [16, 1.5, 9], position: [64, 0.75, 16.5] },
    // Knee-high root folds framing the central floor (solid).
    { kind: 'fold', size: [5, 0.7, 0.9], position: [46, 0.35, 10.5] },
    { kind: 'fold', size: [0.9, 0.7, 4.5], position: [82.5, 0.35, -12] },
  ] satisfies ShelfBlock[] as readonly ShelfBlock[],
  ramps: [
    // East-facing ramp onto the north shelf.
    { from: [46.5, 0, -16.5], to: [52, 1.5, -16.5], width: 3 },
    // West-facing ramp onto the south shelf.
    { from: [77.5, 0, 16.5], to: [72, 1.5, 16.5], width: 3 },
  ] satisfies RampSpec[] as readonly RampSpec[],
  /**
   * Fixed tissue sockets (spec §7.3, §11 "Stage 2 early water drain and source are mandatory
   * authored sockets"): the tissue seep (host water source), two nutrient uptake sockets and a
   * low-capacity waste drain that accepts ordinary or residual waste.
   */
  sockets: [
    { id: 'v-sock-seep', defId: 'waterSeep', position: [43.5, 0, -6], yaw: -Math.PI / 2, label: 'Tissue seep (water source)' },
    { id: 'v-sock-uptake-a', defId: 'uptakeSocket', position: [72.5, 0, 6], yaw: Math.PI / 2, label: 'Villus uptake socket A' },
    { id: 'v-sock-uptake-b', defId: 'uptakeSocket', position: [72.5, 0, 10], yaw: Math.PI / 2, label: 'Villus uptake socket B' },
    { id: 'v-sock-drain', defId: 'wasteDrain', position: [81, 0, 6], yaw: Math.PI / 2, label: 'Villus waste drain' },
  ] satisfies FixedSocket[] as readonly FixedSocket[],
  /** Capillary arch landmark spanning the path in front of the basin gate. */
  arch: { x: 81, span: 11, height: 12 },
  /** Light shafts (layered, additive) from the dome. */
  shafts: [
    [55, -4, 3.2],
    [66, 6, 2.6],
    [72, -10, 2.2],
    [49, 12, 2.0],
  ] as readonly [number, number, number][],
} as const;

/** Walkable rectangles the decorative forest must keep clear (pads, ramps, paths, sockets). */
export const VILLUS_CLEAR: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
  { minX: 36, maxX: 90, minZ: -4.5, maxZ: 4.5 }, // main path west mouth → basin gate
  { minX: 44.5, maxX: 74, minZ: -12, maxZ: 12 }, // central pad and the walkways to both shelves
  { minX: 45, maxX: 69, minZ: -22, maxZ: -11 }, // north shelf + ramp
  { minX: 55, maxX: 79, minZ: 11, maxZ: 22 }, // south shelf + ramp
  { minX: 70, maxX: 84, minZ: -7, maxZ: 12 }, // collector site, uptake and drain sockets
  { minX: 41, maxX: 46.5, minZ: -8.5, maxZ: -3.5 }, // tissue seep
];
