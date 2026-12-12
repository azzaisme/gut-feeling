import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { NICHE } from '../data/niche';
import { PlayerController, type MoveIntent } from '../player/Controller';
import { CollisionWorld } from '../world/CollisionWorld';
import { buildNicheCollision } from '../world/NicheLayout';
import { buildWorldCollision } from '../world/WorldLayout';
import { VILLUS } from '../data/villus';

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
  const worldOf = (nicheOpen: boolean, villusEastOpen = false) => {
    const w = new CollisionWorld();
    w.build(buildWorldCollision({ nicheOpen, villusEastOpen }));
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
    expect(feet(open).x).toBeLessThan(VILLUS.center[0] + VILLUS.radius + VILLUS.gate.tunnelDepth + 0.1);
  });
});
