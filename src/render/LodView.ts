/**
 * M13 shared LOD view: where the camera looks, for instanced LOD buckets (villi, ground scatter).
 * InstancedMesh draws every instance (three.js culls the whole batch only), so the buckets are
 * re-packed around the camera — by distance (LOD level) and by a widened horizontal view cone
 * (instances well behind the camera are left out). Re-packing happens only when the camera moved
 * ≥ 2 m or turned ≥ REPACK_TURN, so the cone carries a margin larger than that turn.
 */
import { Vector3 } from 'three';

export const LOD_VIEW = {
  /** Horizontal view direction (unit, y = 0); zero length = no cone culling (looking straight down/up). */
  dir: new Vector3(0, 0, 0),
  /** cos of (horizontal half-FOV + margin); instances outside are not drawn. */
  cosCone: -1,
  /** Always keep instances within this radius (m), whatever the direction. */
  keepRadius: 4,
};

/** Turn (cos of ~15°) after which the buckets re-pack. */
export const REPACK_TURN_COS = Math.cos((15 * Math.PI) / 180);
const MARGIN = (28 * Math.PI) / 180;

/** Update from the camera (call once per frame; allocation-free). */
export function setLodView(forward: Vector3, fovDeg: number, aspect: number): void {
  const hx = forward.x, hz = forward.z;
  const l = Math.hypot(hx, hz);
  if (l < 0.35) {
    LOD_VIEW.dir.set(0, 0, 0);
    LOD_VIEW.cosCone = -1;
    return;
  }
  LOD_VIEW.dir.set(hx / l, 0, hz / l);
  const halfH = Math.atan(Math.tan((fovDeg * Math.PI) / 360) * aspect);
  LOD_VIEW.cosCone = Math.cos(Math.min(Math.PI, halfH + MARGIN));
}

/** True when an instance at (x, z) seen from (cx, cz) is inside the widened view cone. */
export function inLodCone(cx: number, cz: number, x: number, z: number, d2: number): boolean {
  if (LOD_VIEW.cosCone <= -1 || d2 < LOD_VIEW.keepRadius * LOD_VIEW.keepRadius) return true;
  const inv = 1 / Math.sqrt(d2);
  return ((x - cx) * LOD_VIEW.dir.x + (z - cz) * LOD_VIEW.dir.z) * inv >= LOD_VIEW.cosCone;
}
