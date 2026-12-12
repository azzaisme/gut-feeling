/**
 * Aim resolution (spec §15.3): from the camera ray, find the closest interactable among ports,
 * machines, membrane links and build pads, never through walls (the static collision world is the
 * occluder). While linking, ports are prioritised and have a larger pick radius.
 */
import { Ray, Vector3 } from 'three';
import { MACHINES } from '../data/machines';
import { ALL_PADS } from '../data/world';
import { portWorld } from '../sim/Pools';
import type { Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import type { CapsuleCollider } from './Controller';

export const REACH = 12;

export type Aim =
  | { kind: 'none'; point: Vec3 | null; distance: number }
  | { kind: 'port'; machineId: string; portId: string; direction: 'in' | 'out'; point: Vec3; distance: number }
  | { kind: 'machine'; machineId: string; point: Vec3; distance: number }
  | { kind: 'link'; linkId: string; point: Vec3; distance: number }
  | { kind: 'pad'; point: Vec3; distance: number };

const _pw: Vec3 = [0, 0, 0];
const _ray = new Ray();

/** Ray–sphere entry distance or -1. */
function raySphere(o: Vector3, d: Vector3, cx: number, cy: number, cz: number, r: number): number {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : c < 0 ? 0 : -1;
}

/** Ray vs vertical capped cylinder. */
function rayCylinder(o: Vector3, d: Vector3, cx: number, y0: number, cz: number, r: number, h: number): number {
  const ox = o.x - cx, oz = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  let best = -1;
  if (a > 1e-9) {
    const b = ox * d.x + oz * d.z;
    const c = ox * ox + oz * oz - r * r;
    const disc = b * b - a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      const y = o.y + d.y * t;
      if (t >= 0 && y >= y0 && y <= y0 + h) best = t;
    }
  }
  // Top cap.
  if (Math.abs(d.y) > 1e-9) {
    const t = (y0 + h - o.y) / d.y;
    if (t >= 0) {
      const x = o.x + d.x * t - cx;
      const z = o.z + d.z * t - cz;
      if (x * x + z * z <= r * r && (best < 0 || t < best)) best = t;
    }
  }
  return best;
}

/** Distance from a ray to a segment, and the ray parameter at the closest point. */
function raySegment(o: Vector3, d: Vector3, ax: number, ay: number, az: number, bx: number, by: number, bz: number): { dist: number; t: number } {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const wx = o.x - ax, wy = o.y - ay, wz = o.z - az;
  const a = 1;
  const b = d.x * ux + d.y * uy + d.z * uz;
  const c = ux * ux + uy * uy + uz * uz;
  const dd = d.x * wx + d.y * wy + d.z * wz;
  const e = ux * wx + uy * wy + uz * wz;
  const den = a * c - b * b;
  let s = den > 1e-9 ? (b * e - c * dd) / den : 0;
  let u = den > 1e-9 ? (a * e - b * dd) / den : 0;
  u = Math.max(0, Math.min(1, u));
  s = Math.max(0, s);
  const px = o.x + d.x * s - (ax + ux * u);
  const py = o.y + d.y * s - (ay + uy * u);
  const pz = o.z + d.z * s - (az + uz * u);
  return { dist: Math.hypot(px, py, pz), t: s };
}

export interface AimOptions {
  preferPorts: boolean;
  wantPads: boolean;
  wantLinks: boolean;
  reach?: number;
}

export function resolveAim(
  state: Readonly<WorldState>,
  origin: Vector3,
  dir: Vector3,
  world: CapsuleCollider,
  links: readonly { id: string; samples: Float32Array }[],
  opts: AimOptions,
): Aim {
  const reach = opts.reach ?? REACH;
  _ray.origin.copy(origin);
  _ray.direction.copy(dir);
  const hit = world.rayIntersect(_ray);
  const wall = hit ? hit.distance : Infinity;
  const limit = Math.min(reach, wall + 0.35);
  let best: Aim = { kind: 'none', point: hit && hit.distance <= reach ? [hit.position.x, hit.position.y, hit.position.z] : null, distance: Infinity };
  const at = (t: number): Vec3 => [origin.x + dir.x * t, origin.y + dir.y * t, origin.z + dir.z * t];
  const portR = opts.preferPorts ? 0.5 : 0.3;
  let bestPortT = Infinity;
  for (const m of Object.values(state.machines)) {
    const def = MACHINES[m.defId];
    if (!def) continue;
    for (const p of def.ports) {
      portWorld(m, p, _pw);
      const t = raySphere(origin, dir, _pw[0], _pw[1], _pw[2], portR);
      if (t >= 0 && t < limit && t < bestPortT) {
        bestPortT = t;
        best = { kind: 'port', machineId: m.id, portId: p.id, direction: p.direction, point: [_pw[0], _pw[1], _pw[2]], distance: t };
      }
    }
  }
  if (best.kind === 'port' && opts.preferPorts) return best;
  for (const m of Object.values(state.machines)) {
    const def = MACHINES[m.defId];
    if (!def) continue;
    const r = Math.max(def.footprint[0], def.footprint[1]) * 0.42;
    const t = rayCylinder(origin, dir, m.position[0], m.position[1], m.position[2], r, def.height);
    if (t >= 0 && t < limit && t < best.distance - 0.15) best = { kind: 'machine', machineId: m.id, point: at(t), distance: t };
  }
  if (opts.wantLinks) {
    for (const l of links) {
      const s = l.samples;
      for (let i = 0; i + 5 < s.length; i += 3) {
        const r = raySegment(origin, dir, s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!, s[i + 4]!, s[i + 5]!);
        if (r.dist < 0.22 && r.t < limit && r.t < best.distance) best = { kind: 'link', linkId: l.id, point: at(r.t), distance: r.t };
      }
    }
  }
  if (opts.wantPads && best.kind === 'none' && Math.abs(dir.y) > 1e-6) {
    for (const p of ALL_PADS) {
      const t = (p.y - origin.y) / dir.y;
      if (t < 0 || t > limit) continue;
      const x = origin.x + dir.x * t;
      const z = origin.z + dir.z * t;
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && t < best.distance) best = { kind: 'pad', point: [x, p.y, z], distance: t };
    }
  }
  return best;
}
