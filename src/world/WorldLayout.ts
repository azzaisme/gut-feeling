/**
 * Whole-world collision proxies (spec §4, §15.3): the Safe Niche, the outlet corridor and the
 * Villus Forest hall, built from the shared layout data. Gates never relock; the sealed membranes
 * are the only solids that change (rebuilt on a gate event, never per frame).
 */
import type { Group } from 'three';
import { VILLUS } from '../data/villus';
import type { Vec3 } from '../sim/types';
import { chamberWallSolids, nicheSolids, rampBox, solidsToGroup, type SolidBox } from './NicheLayout';

export interface WorldGates {
  /** Stage 1 gate: the niche outlet membrane is gone and the corridor leads to the villus forest. */
  nicheOpen: boolean;
  /** Stage 2 gate: the villus east (basin) ring opens onto a short tunnel. */
  villusEastOpen: boolean;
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
  // Basin tease tunnel behind the east ring (basin is M3: a soft end membrane closes it).
  const t0 = cx + R * Math.cos(mouthHalfAngle(R, g.tunnelHalfWidth)) - 1.5;
  const t1 = cx + R + g.tunnelDepth;
  for (const side of [-1, 1]) out.push({ size: [t1 - t0, H, 1], position: [(t0 + t1) / 2, H / 2, side * (g.tunnelHalfWidth + 0.5)], yaw: 0, pitch: 0 });
  out.push({ size: [1, H, g.tunnelHalfWidth * 2 + 2], position: [t1 + 0.5, H / 2, 0], yaw: 0, pitch: 0 });
  if (!eastOpen) out.push({ size: [0.5, H, g.tunnelHalfWidth * 2 + 0.4], position: [cx + R + 0.2, H / 2, 0], yaw: 0, pitch: 0 });
  for (const s of VILLUS.shelves) out.push({ size: [...s.size] as Vec3, position: [...s.position] as Vec3, yaw: 0, pitch: 0 });
  for (const r of VILLUS.ramps) out.push(rampBox(r));
  return out;
}

/** All solids for the current gate state. Before Stage 1 this is exactly the M1 niche. */
export function worldSolids(g: WorldGates): SolidBox[] {
  if (!g.nicheOpen) return nicheSolids(false);
  return [...nicheSolids(true, true), ...villusSolids(g.villusEastOpen)];
}

export function buildWorldCollision(g: WorldGates): Group {
  return solidsToGroup(worldSolids(g), 'world-collision');
}
