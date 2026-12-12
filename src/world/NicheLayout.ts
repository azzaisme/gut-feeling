/**
 * Collision proxies for the Safe Niche (spec §4, §15.3), built from the shared layout data. These
 * are dedicated proxies (floor, wall ring, shelves, ramps, outlet tunnel, sealed gate) — decorative
 * render meshes never collide.
 */
import { BoxGeometry, Group, Mesh, Object3D } from 'three';
import { NICHE, type RampSpec } from '../data/niche';
import type { Vec3 } from '../sim/types';

export interface SolidBox {
  size: Vec3;
  position: Vec3;
  /** Rotation about Y then X (radians), applied as Euler 'YXZ'. */
  yaw: number;
  pitch: number;
}

const WALL_SEGMENTS = 44;

export function gateGapHalfAngle(): number {
  return Math.asin((NICHE.gate.tunnelHalfWidth + 0.4) / NICHE.radius);
}

/** Ramp slab whose top surface runs from `from` to `to`. */
export function rampBox(r: RampSpec, thickness = 0.6): SolidBox {
  const dx = r.to[0] - r.from[0];
  const dz = r.to[2] - r.from[2];
  const rise = r.to[1] - r.from[1];
  const run = Math.hypot(dx, dz);
  const angle = Math.atan2(rise, run);
  const length = Math.hypot(run, rise);
  const yaw = Math.atan2(dx, dz);
  // Local normal after yaw then pitch(−angle): (0, cos a, −sin a) in the yawed frame.
  const nx = -Math.sin(angle) * Math.sin(yaw);
  const ny = Math.cos(angle);
  const nz = -Math.sin(angle) * Math.cos(yaw);
  const mx = (r.from[0] + r.to[0]) / 2;
  const my = (r.from[1] + r.to[1]) / 2;
  const mz = (r.from[2] + r.to[2]) / 2;
  return {
    size: [r.width, thickness, length + 0.3],
    position: [mx - (nx * thickness) / 2, my - (ny * thickness) / 2, mz - (nz * thickness) / 2],
    yaw,
    pitch: -angle,
  };
}

/**
 * Every solid in the niche. `gateOpen` removes the sealed membrane across the outlet ring;
 * `throughToVillus` replaces the short outlet tunnel with the corridor of the world layout.
 */
export function nicheSolids(gateOpen: boolean, throughToVillus = false): SolidBox[] {
  const out: SolidBox[] = [];
  const R = NICHE.radius;
  const H = NICHE.wallHeight + 2;
  out.push({ size: [80, 1, 80], position: [0, -0.5, 0], yaw: 0, pitch: 0 });
  const gap = gateGapHalfAngle();
  const seg = (Math.PI * 2) / WALL_SEGMENTS;
  const chord = 2 * (R + 0.5) * Math.sin(seg / 2) + 0.4;
  for (let i = 0; i < WALL_SEGMENTS; i++) {
    const a = i * seg;
    const signed = a > Math.PI ? a - Math.PI * 2 : a;
    if (Math.abs(signed) - seg / 2 < gap) continue;
    const x = Math.cos(a) * (R + 0.5);
    const z = Math.sin(a) * (R + 0.5);
    // Box local x runs along the wall tangent.
    out.push({ size: [chord, H, 1], position: [x, H / 2, z], yaw: -a + Math.PI / 2, pitch: 0 });
  }
  // Outlet tunnel behind the ring: side walls, end wall, and fillers back to the ring opening.
  const g = NICHE.gate;
  const hw = g.tunnelHalfWidth;
  const x0 = R * Math.cos(gap + seg) - 1.5;
  const x1 = R + g.tunnelDepth;
  if (!throughToVillus) {
    for (const side of [-1, 1]) {
      out.push({ size: [x1 - x0, H, 1], position: [(x0 + x1) / 2, H / 2, side * (hw + 0.5)], yaw: 0, pitch: 0 });
    }
    out.push({ size: [1, H, hw * 2 + 2], position: [x1 + 0.5, H / 2, 0], yaw: 0, pitch: 0 });
  }
  if (!gateOpen) out.push({ size: [0.5, H, hw * 2 + 0.4], position: [R - 0.2, H / 2, 0], yaw: 0, pitch: 0 });
  for (const s of NICHE.shelves) out.push({ size: [...s.size] as Vec3, position: [...s.position] as Vec3, yaw: 0, pitch: 0 });
  for (const r of NICHE.ramps) out.push(rampBox(r));
  return out;
}

/** Ring wall of a round chamber as tangent boxes, leaving openings at the given angles. */
export function chamberWallSolids(cx: number, cz: number, radius: number, height: number, gaps: readonly { angle: number; halfAngle: number }[], segments = 48): SolidBox[] {
  const out: SolidBox[] = [];
  const seg = (Math.PI * 2) / segments;
  const chord = 2 * (radius + 0.5) * Math.sin(seg / 2) + 0.4;
  for (let i = 0; i < segments; i++) {
    const a = i * seg;
    let blocked = false;
    for (const g of gaps) {
      let d = a - g.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) - seg / 2 < g.halfAngle) blocked = true;
    }
    if (blocked) continue;
    out.push({ size: [chord, height, 1], position: [cx + Math.cos(a) * (radius + 0.5), height / 2, cz + Math.sin(a) * (radius + 0.5)], yaw: -a + Math.PI / 2, pitch: 0 });
  }
  return out;
}

const _o = new Object3D();

/** Collision group from solid boxes (dedicated proxies, never render meshes). */
export function solidsToGroup(solids: readonly SolidBox[], name: string): Group {
  const group = new Group();
  group.name = name;
  for (const b of solids) {
    const mesh = new Mesh(new BoxGeometry(...b.size));
    _o.position.set(...b.position);
    _o.rotation.set(b.pitch, b.yaw, 0, 'YXZ');
    _o.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(_o.matrix);
    group.add(mesh);
  }
  group.updateMatrixWorld(true);
  return group;
}

export function buildNicheCollision(gateOpen: boolean): Group {
  const group = new Group();
  group.name = 'niche-collision';
  for (const b of nicheSolids(gateOpen)) {
    const mesh = new Mesh(new BoxGeometry(...b.size));
    _o.position.set(...b.position);
    _o.rotation.set(b.pitch, b.yaw, 0, 'YXZ');
    _o.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(_o.matrix);
    group.add(mesh);
  }
  group.updateMatrixWorld(true);
  return group;
}
