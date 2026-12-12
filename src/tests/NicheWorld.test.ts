import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { NICHE } from '../data/niche';
import { PlayerController, type MoveIntent } from '../player/Controller';
import { CollisionWorld } from '../world/CollisionWorld';
import { buildNicheCollision } from '../world/NicheLayout';
import { buildWorldCollision } from '../world/WorldLayout';
import { VILLUS } from '../data/villus';
import { BASIN } from '../data/basin';
import { DISTAL } from '../data/distal';
import { regionAtPoint } from '../data/world';

function world(gateOpen: boolean): CollisionWorld {
  const w = new CollisionWorld();
  w.build(buildNicheCollision(gateOpen));
  return w;
}

function walk(c: PlayerController, seconds: number, intent: Partial<MoveIntent>): void {
  const it: MoveIntent = { moveX: 0, moveZ: 1, sprint: false, jump: false, ...intent };
  for (let i = 0; i < Math.round(seconds * 60); i++) c.update(1 / 60, it);
}

const feet = (c: PlayerController) => c.getFeet(new Vector3());

describe('Safe Niche layout collision (spec §4, §5)', () => {
  it('the player lands grounded at the spawn point', () => {
    const c = new PlayerController(world(false), new Vector3(...NICHE.spawn), NICHE.spawnYaw);
    walk(c, 0.5, { moveZ: 0 });
    expect(c.grounded).toBe(true);
    expect(feet(c).y).toBeCloseTo(0, 2);
  });

  it('both ramps lead up onto the raised build shelves', () => {
    for (const r of NICHE.ramps) {
      const w = world(false);
      const yaw = Math.atan2(-(r.to[0] - r.from[0]), -(r.to[2] - r.from[2]));
      const start = new Vector3(r.from[0] + (r.from[0] - r.to[0]) * 0.3, 0, r.from[2] + (r.from[2] - r.to[2]) * 0.3);
      const c = new PlayerController(w, start, yaw);
      walk(c, 2.6, {});
      expect(feet(c).y, `ramp to ${r.to.join(',')}`).toBeGreaterThan(1.1);
      expect(c.grounded).toBe(true);
    }
  });

  it('the chamber wall holds the player inside', () => {
    const c = new PlayerController(world(false), new Vector3(0, 0, 18), Math.PI); // face +z (south wall)
    walk(c, 4, { sprint: true });
    const f = feet(c);
    expect(Math.hypot(f.x, f.z)).toBeLessThan(NICHE.radius);
  });

  it('the sealed outlet membrane blocks the tunnel until the Stage 1 gate opens', () => {
    const eastYaw = -Math.PI / 2; // facing +x
    const sealed = new PlayerController(world(false), new Vector3(18, 0, 0), eastYaw);
    walk(sealed, 3, { sprint: true });
    expect(feet(sealed).x).toBeLessThan(NICHE.radius);
    const open = new PlayerController(world(true), new Vector3(18, 0, 0), eastYaw);
    walk(open, 3, { sprint: true });
    expect(feet(open).x).toBeGreaterThan(NICHE.radius + 1);
    expect(feet(open).x).toBeLessThan(NICHE.radius + NICHE.gate.tunnelDepth + 0.1);
  });
});

describe('World layout: outlet corridor and Villus Forest (spec §4, M2)', () => {
  const worldOf = (nicheOpen: boolean, villusEastOpen = false, basinSouthOpen = false) => {
    const w = new CollisionWorld();
    w.build(buildWorldCollision({ nicheOpen, villusEastOpen, basinSouthOpen }));
    return w;
  };

  it('once the outlet opens, the player walks from the niche through the corridor into the villus hall', () => {
    const c = new PlayerController(worldOf(true), new Vector3(18, 0, 0), -Math.PI / 2);
    walk(c, 6, { sprint: true });
    const f = feet(c);
    expect(f.x).toBeGreaterThan(VILLUS.boundaryX + 10);
    expect(c.grounded).toBe(true);
    expect(f.y).toBeCloseTo(0, 1);
  });

  it('before Stage 1 the world is exactly the sealed niche', () => {
    const c = new PlayerController(worldOf(false), new Vector3(18, 0, 0), -Math.PI / 2);
    walk(c, 4, { sprint: true });
    expect(feet(c).x).toBeLessThan(NICHE.radius);
  });

  it('both villus ramps climb onto the build shelves; the hall wall holds; the basin gate is sealed until Stage 2', () => {
    for (const r of VILLUS.ramps) {
      const yaw = Math.atan2(-(r.to[0] - r.from[0]), -(r.to[2] - r.from[2]));
      const start = new Vector3(r.from[0] + (r.from[0] - r.to[0]) * 0.3, 0, r.from[2] + (r.from[2] - r.to[2]) * 0.3);
      const c = new PlayerController(worldOf(true), start, yaw);
      walk(c, 2.8, {});
      expect(feet(c).y, `ramp to ${r.to.join(',')}`).toBeGreaterThan(1.4);
    }
    const wall = new PlayerController(worldOf(true), new Vector3(63, 0, 15), Math.PI); // face +z
    walk(wall, 5, { sprint: true });
    expect(Math.hypot(feet(wall).x - 63, feet(wall).z)).toBeLessThan(VILLUS.radius);
    const sealed = new PlayerController(worldOf(true, false), new Vector3(80, 0, 0), -Math.PI / 2);
    walk(sealed, 4, { sprint: true });
    expect(feet(sealed).x).toBeLessThan(VILLUS.center[0] + VILLUS.radius);
    const open = new PlayerController(worldOf(true, true), new Vector3(80, 0, 0), -Math.PI / 2);
    walk(open, 4, { sprint: true });
    expect(feet(open).x).toBeGreaterThan(VILLUS.center[0] + VILLUS.radius + 1);
  });
});

describe('World layout: fermentation basin (spec §4, M3)', () => {
  const worldOf = (basinSouthOpen = false) => {
    const w = new CollisionWorld();
    w.build(buildWorldCollision({ nicheOpen: true, villusEastOpen: true, basinSouthOpen }));
    return w;
  };
  const yawTo = (from: readonly number[], to: readonly number[]) => Math.atan2(-(to[0]! - from[0]!), -(to[2]! - from[2]!));

  it('once the villus east ring opens, the player walks the corridor into the basin', () => {
    const c = new PlayerController(worldOf(), new Vector3(80, 0, 0), -Math.PI / 2);
    walk(c, 5, { sprint: true });
    const f = feet(c);
    expect(f.x).toBeGreaterThan(BASIN.boundaryX + 5);
    expect(c.grounded).toBe(true);
    expect(f.y).toBeCloseTo(0, 1);
  });

  it('both basin ramps climb onto their build shelves; the chamber and the hall wall are solid', () => {
    for (const r of BASIN.ramps) {
      const start = new Vector3(r.from[0] + (r.from[0] - r.to[0]) * 0.3, 0, r.from[2] + (r.from[2] - r.to[2]) * 0.3);
      const c = new PlayerController(worldOf(), start, yawTo(r.from, r.to));
      walk(c, 2.8, {});
      expect(feet(c).y, `ramp to ${r.to.join(',')}`).toBeGreaterThan(1.4);
    }
    // Walking east from the west pad runs into the domed chamber, never through it.
    const ch = new PlayerController(worldOf(), new Vector3(112, 0, 0), -Math.PI / 2);
    walk(ch, 4, { sprint: true });
    expect(feet(ch).x).toBeLessThan(BASIN.chamber.center[0] - BASIN.chamber.radius + 0.6);
    const wall = new PlayerController(worldOf(), new Vector3(140, 0, -5), 0); // face −z (north)
    walk(wall, 5, { sprint: true });
    expect(Math.hypot(feet(wall).x - BASIN.center[0], feet(wall).z)).toBeLessThan(BASIN.radius);
  });

  it('the south gate to the distal colon is sealed until Stage 3, then opens onto the corridor into the distal colon', () => {
    const start = new Vector3(125, 0, 12);
    const sealed = new PlayerController(worldOf(false), start.clone(), Math.PI); // face +z (south)
    walk(sealed, 4, { sprint: true });
    expect(feet(sealed).z).toBeLessThan(BASIN.radius);
    const open = new PlayerController(worldOf(true), start.clone(), Math.PI);
    walk(open, 4, { sprint: true });
    expect(feet(open).z).toBeGreaterThan(DISTAL.boundaryZ + 5);
    expect(regionAtPoint(feet(open).x, feet(open).z)).toBe('distal');
    // On through the hall, under the healing arch and the south mouth to the Waste Outlet, where
    // the drain's raised rim stops the walk (a service endpoint, not a jump).
    walk(open, 10, { sprint: true });
    const f = feet(open);
    expect(f.z).toBeGreaterThan(DISTAL.outlet.center[2] - 2);
    expect(f.z).toBeLessThan(DISTAL.outlet.drain[2]);
    expect(f.y).toBeLessThan(0.5);
  });

  it('distal shelves are reachable by their ramps and the arch legs are solid', () => {
    const w = worldOf(true);
    const up = new PlayerController(w, new Vector3(111.5, 0, 64), Math.PI);
    walk(up, 3, {});
    expect(feet(up).y).toBeGreaterThan(1.3);
    const leg = new PlayerController(w, new Vector3(108, 0, 58), Math.PI);
    walk(leg, 3, {});
    expect(feet(leg).z).toBeLessThan(DISTAL.arch.center[2] - 1);
  });
});
