/**
 * Whole-world collision proxies (spec §4, §15.3): the Safe Niche, the outlet corridor and the
 * Villus Forest hall, built from the shared layout data. Gates never relock; the sealed membranes
 * are the only solids that change (rebuilt on a gate event, never per frame).
 */
import type { Group } from 'three';
import { VILLUS } from '../data/villus';
import { BASIN } from '../data/basin';
import { DISTAL } from '../data/distal';
import type { Vec3 } from '../sim/types';
import { chamberWallSolids, nicheSolids, rampBox, solidsToGroup, type SolidBox } from './NicheLayout';

export interface WorldGates {
  /** Stage 1 gate: the niche outlet membrane is gone and the corridor leads to the villus forest. */
  nicheOpen: boolean;
  /** Stage 2 gate: the villus east ring opens onto the corridor to the fermentation basin. */
  villusEastOpen: boolean;
  /** Stage 3 gate: the basin's south ring opens onto the corridor to the distal colon. */
  basinSouthOpen: boolean;
}

/** Half-angle of a chamber wall opening wide enough for a corridor of `halfWidth`. */
export function mouthHalfAngle(radius: number, halfWidth: number): number {
  return Math.asin((halfWidth + 0.4) / radius);
}

export function villusSolids(eastOpen: boolean): SolidBox[] {
  const out: SolidBox[] = [];
  const [cx, , cz] = VILLUS.center;
  const R = VILLUS.radius;
  const H = VILLUS.wallHeight + 2;
  const c = VILLUS.corridor;
  const g = VILLUS.gate;
  out.push({ size: [62, 1, 62], position: [cx, -0.5, cz], yaw: 0, pitch: 0 });
  const half = mouthHalfAngle(R, c.halfWidth);
  out.push(...chamberWallSolids(cx, cz, R, H, [{ angle: Math.PI, halfAngle: half }, { angle: 0, halfAngle: mouthHalfAngle(R, g.tunnelHalfWidth) }]));
  // Corridor from the niche outlet to the villus west mouth.
  const x0 = c.x0;
  const x1 = cx - R * Math.cos(half) + 1.5;
  for (const side of [-1, 1]) out.push({ size: [x1 - x0, H, 1], position: [(x0 + x1) / 2, H / 2, side * (c.halfWidth + 0.5)], yaw: 0, pitch: 0 });
  // East corridor behind the ring, all the way to the basin's west mouth.
  const t0 = cx + R * Math.cos(mouthHalfAngle(R, g.tunnelHalfWidth)) - 1.5;
  const t1 = BASIN.center[0] - BASIN.radius * Math.cos(mouthHalfAngle(BASIN.radius, BASIN.corridor.halfWidth)) + 1.5;
  for (const side of [-1, 1]) out.push({ size: [t1 - t0, H, 1], position: [(t0 + t1) / 2, H / 2, side * (g.tunnelHalfWidth + 0.5)], yaw: 0, pitch: 0 });
  if (!eastOpen) out.push({ size: [0.5, H, g.tunnelHalfWidth * 2 + 0.4], position: [cx + R + 0.2, H / 2, 0], yaw: 0, pitch: 0 });
  for (const s of VILLUS.shelves) out.push({ size: [...s.size] as Vec3, position: [...s.position] as Vec3, yaw: 0, pitch: 0 });
  for (const r of VILLUS.ramps) out.push(rampBox(r));
  return out;
}

/**
 * The fermentation basin (spec §4): floor, round wall with the west mouth and the south gate, the
 * solid central chamber (an octagon of boxes around the dome plinth), shelves, ramps, folds and the
 * short south tunnel (sealed membrane until Stage 3; a soft end wall — the distal colon is M4).
 */
export function basinSolids(southOpen: boolean): SolidBox[] {
  const out: SolidBox[] = [];
  const [cx, , cz] = BASIN.center;
  const R = BASIN.radius;
  const H = BASIN.wallHeight + 2;
  const g = BASIN.gate;
  out.push({ size: [64, 1, 64], position: [cx, -0.5, cz], yaw: 0, pitch: 0 });
  out.push(...chamberWallSolids(cx, cz, R, H, [{ angle: Math.PI, halfAngle: mouthHalfAngle(R, BASIN.corridor.halfWidth) }, { angle: Math.PI / 2, halfAngle: mouthHalfAngle(R, g.tunnelHalfWidth) }]));
  const ch = BASIN.chamber;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const chord = 2 * ch.radius * Math.tan(Math.PI / 8) + 0.3;
    out.push({ size: [chord, ch.height, 1.2], position: [ch.center[0] + Math.cos(a) * (ch.radius - 0.2), ch.height / 2, ch.center[2] + Math.sin(a) * (ch.radius - 0.2)], yaw: -a + Math.PI / 2, pitch: 0 });
  }
  out.push({ size: [ch.radius * 1.4, ch.height, ch.radius * 1.4], position: [ch.center[0], ch.height / 2, ch.center[2]], yaw: Math.PI / 8, pitch: 0 });
  // South corridor: from the basin's ring all the way to the distal colon's north mouth.
  const t0 = cz + R * Math.cos(mouthHalfAngle(R, g.tunnelHalfWidth)) - 1.5;
  const t1 = distalNorthMouthZ() + 1.5;
  for (const side of [-1, 1]) out.push({ size: [1, H, t1 - t0], position: [cx + side * (g.tunnelHalfWidth + 0.5), H / 2, (t0 + t1) / 2], yaw: 0, pitch: 0 });
  // Corridor floor beyond the hall's floor slab.
  out.push({ size: [g.tunnelHalfWidth * 2 + 2, 1, t1 - cz - R + 4], position: [cx, -0.5, (cz + R - 2 + t1 + 2) / 2], yaw: 0, pitch: 0 });
  if (!southOpen) out.push({ size: [g.tunnelHalfWidth * 2 + 0.4, H, 0.5], position: [cx, H / 2, cz + R + 0.2], yaw: 0, pitch: 0 });
  for (const s of BASIN.shelves) out.push({ size: [...s.size] as Vec3, position: [...s.position] as Vec3, yaw: 0, pitch: 0 });
  for (const r of BASIN.ramps) out.push(rampBox(r));
  return out;
}

/** z of the distal colon's north mouth (where the corridor from the basin meets the hall wall). */
export function distalNorthMouthZ(): number {
  return DISTAL.center[2] - DISTAL.radius * Math.cos(mouthHalfAngle(DISTAL.radius, DISTAL.corridor.halfWidth));
}

/**
 * The distal colon (spec §4, §12.1): floor, round wall with the north mouth (from the basin) and the
 * south mouth to the Waste Outlet, the solid legs of the healing arch, shelves, ramps, folds, and
 * the Waste Outlet alcove with its corridor and the raised rim of the signposted drain.
 */
export function distalSolids(): SolidBox[] {
  const out: SolidBox[] = [];
  const [cx, , cz] = DISTAL.center;
  const R = DISTAL.radius;
  const H = DISTAL.wallHeight + 2;
  const hw = DISTAL.corridor.halfWidth;
  const o = DISTAL.outlet;
  out.push({ size: [64, 1, 64], position: [cx, -0.5, cz], yaw: 0, pitch: 0 });
  out.push(...chamberWallSolids(cx, cz, R, H, [{ angle: -Math.PI / 2, halfAngle: mouthHalfAngle(R, hw) }, { angle: Math.PI / 2, halfAngle: mouthHalfAngle(R, o.corridor.halfWidth) }]));
  const a = DISTAL.arch;
  for (const side of [-1, 1]) out.push({ size: [a.legRadius * 2, a.height * 0.6, a.legRadius * 2], position: [a.center[0] + side * a.span, a.height * 0.3, a.center[2]], yaw: 0, pitch: 0 });
  for (const sh of DISTAL.shelves) out.push({ size: [...sh.size] as Vec3, position: [...sh.position] as Vec3, yaw: 0, pitch: 0 });
  for (const r of DISTAL.ramps) out.push(rampBox(r));
  // South corridor to the Waste Outlet alcove.
  const s0 = cz + R * Math.cos(mouthHalfAngle(R, o.corridor.halfWidth)) - 1.5;
  const [ox, , oz] = o.center;
  const s1 = oz - o.radius * Math.cos(mouthHalfAngle(o.radius, o.corridor.halfWidth)) + 1.5;
  for (const side of [-1, 1]) out.push({ size: [1, H, s1 - s0], position: [ox + side * (o.corridor.halfWidth + 0.5), H / 2, (s0 + s1) / 2], yaw: 0, pitch: 0 });
  out.push({ size: [o.corridor.halfWidth * 2 + 2, 1, s1 - s0 + 4], position: [ox, -0.5, (s0 + s1) / 2], yaw: 0, pitch: 0 });
  out.push({ size: [o.radius * 2 + 4, 1, o.radius * 2 + 4], position: [ox, -0.5, oz], yaw: 0, pitch: 0 });
  out.push(...chamberWallSolids(ox, oz, o.radius, H, [{ angle: -Math.PI / 2, halfAngle: mouthHalfAngle(o.radius, o.corridor.halfWidth) }], 28));
  // The drain itself: a raised rim the player cannot step into (it is a service endpoint, not a jump).
  out.push({ size: [3.6, 0.9, 3.6], position: [o.drain[0], 0.45, o.drain[2]], yaw: Math.PI / 4, pitch: 0 });
  return out;
}

/** All solids for the current gate state. Before Stage 1 this is exactly the M1 niche. */
export function worldSolids(g: WorldGates): SolidBox[] {
  if (!g.nicheOpen) return nicheSolids(false);
  return [...nicheSolids(true, true), ...villusSolids(g.villusEastOpen), ...basinSolids(g.basinSouthOpen), ...distalSolids()];
}

export function buildWorldCollision(g: WorldGates): Group {
  return solidsToGroup(worldSolids(g), 'world-collision');
}
