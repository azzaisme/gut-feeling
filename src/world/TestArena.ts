import { BoxGeometry, Euler, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';

/**
 * M0 foundation test floor: a landing shelf with authored features that exercise the
 * controller (§5): low steps (climbable 0.15/0.3, blocked 0.45), a stair, a 25° walkable ramp,
 * a 55° slope beyond the 45° limit, a 1.0 m ledge reachable by a 1.1 m jump, a thin wall and
 * boundary folds. The Safe Niche layout replaces this in M1.
 */
export type BlockKind = 'floor' | 'fold' | 'shelf';

export interface BlockSpec {
  kind: BlockKind;
  size: [number, number, number];
  position: [number, number, number];
  /** Rotation about X then Z, degrees. */
  rotation?: [number, number];
}

export const ARENA_HALF = 24;
export const ARENA_SPAWN = new Vector3(0, 0, 8);
export const ARENA_SPAWN_YAW = 0;

function box(kind: BlockKind, size: [number, number, number], position: [number, number, number], rotation?: [number, number]): BlockSpec {
  return rotation ? { kind, size, position, rotation } : { kind, size, position };
}

/** Ramp whose top surface rises `rise` over horizontal run `run` along -Z, starting at z0 on the floor. */
function ramp(x: number, z0: number, run: number, rise: number, width: number): BlockSpec {
  const angle = Math.atan2(rise, run);
  const length = Math.hypot(run, rise);
  const t = 0.6;
  // Centre of the slab so its top face passes through (z0, 0) and (z0 - run, rise).
  const cy = rise / 2 - (t / 2) * Math.cos(angle);
  const cz = z0 - run / 2 - (t / 2) * Math.sin(angle);
  return box('shelf', [width, t, length], [x, cy, cz], [(angle * 180) / Math.PI, 0]);
}

export function arenaBlocks(): BlockSpec[] {
  const H = ARENA_HALF;
  const blocks: BlockSpec[] = [
    // Floor: top surface at y = 0.
    box('floor', [H * 2, 1, H * 2], [0, -0.5, 0]),
    // Boundary folds.
    box('fold', [H * 2 + 2, 5, 1], [0, 2.5, -H - 0.5]),
    box('fold', [H * 2 + 2, 5, 1], [0, 2.5, H + 0.5]),
    box('fold', [1, 5, H * 2], [-H - 0.5, 2.5, 0]),
    box('fold', [1, 5, H * 2], [H + 0.5, 2.5, 0]),
    // Step test row at x = -10: 0.15, 0.30 climbable, 0.45 blocked.
    box('shelf', [2, 0.15, 2], [-10, 0.075, 2]),
    box('shelf', [2, 0.3, 2], [-10, 0.15, -1]),
    box('shelf', [2, 0.45, 2], [-10, 0.225, -4]),
    // Stair of 0.25 m risers up to a 1.0 m shelf.
    box('shelf', [3, 0.25, 0.6], [6, 0.125, 2.0]),
    box('shelf', [3, 0.5, 0.6], [6, 0.25, 1.4]),
    box('shelf', [3, 0.75, 0.6], [6, 0.375, 0.8]),
    box('shelf', [3, 1.0, 4], [6, 0.5, -1.5]),
    // Walkable 25° ramp and a 55° slope that is too steep.
    ramp(12, 4, 4, 4 * Math.tan((25 * Math.PI) / 180), 3),
    ramp(17, 4, 2, 2 * Math.tan((55 * Math.PI) / 180), 3),
    // Jump test ledge, 1.0 m high.
    box('shelf', [3, 1.0, 3], [-4, 0.5, -10]),
    // Thin wall (tunnelling test) and a low arch-like overhang.
    box('fold', [6, 3, 0.2], [0, 1.5, -14]),
    box('shelf', [4, 0.4, 4], [-14, 2.6, -12]),
    box('fold', [0.6, 2.4, 0.6], [-15.7, 1.2, -13.7]),
    box('fold', [0.6, 2.4, 0.6], [-12.3, 1.2, -10.3]),
  ];
  return blocks;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3(1, 1, 1);

export function blockMatrix(b: BlockSpec, out = new Matrix4()): Matrix4 {
  const [rx, rz] = b.rotation ?? [0, 0];
  _e.set((rx * Math.PI) / 180, 0, (rz * Math.PI) / 180);
  _q.setFromEuler(_e);
  _p.set(...b.position);
  return out.compose(_p, _q, _s);
}

/** Collision proxies only (no materials). Used by CollisionWorld and headless tests. */
export function buildArenaCollision(blocks: BlockSpec[] = arenaBlocks()): Group {
  const group = new Group();
  group.name = 'collision-proxies';
  for (const b of blocks) {
    const mesh = new Mesh(new BoxGeometry(...b.size));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(blockMatrix(b, _m));
    group.add(mesh);
  }
  group.updateMatrixWorld(true);
  return group;
}
