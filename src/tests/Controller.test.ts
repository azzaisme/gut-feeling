import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PLAYER_TUNING, PlayerController, type MoveIntent } from '../player/Controller';
import { CollisionWorld } from '../world/CollisionWorld';
import { buildArenaCollision, type BlockSpec } from '../world/TestArena';

function world(blocks: BlockSpec[]): CollisionWorld {
  const w = new CollisionWorld();
  w.build(buildArenaCollision(blocks));
  return w;
}

const FLOOR: BlockSpec = { kind: 'floor', size: [80, 1, 80], position: [0, -0.5, 0] };
const idle: MoveIntent = { moveX: 0, moveZ: 0, sprint: false, jump: false };
const forward: MoveIntent = { moveX: 0, moveZ: 1, sprint: false, jump: false };

function run(c: PlayerController, seconds: number, intent: MoveIntent, fps = 60): void {
  const frames = Math.round(seconds * fps);
  for (let i = 0; i < frames; i++) c.update(1 / fps, i === 0 ? intent : { ...intent, jump: false });
}

const feet = (c: PlayerController) => c.getFeet(new Vector3());

describe('PlayerController (spec §5 values)', () => {
  it('uses the spec tuning', () => {
    expect(PLAYER_TUNING).toMatchObject({ walkSpeed: 5, sprintSpeed: 8, jumpHeight: 1.1, radius: 0.35, height: 1.7, stepHeight: 0.3, gravity: 18, maxSlopeDeg: 45, pitchLimitDeg: 85 });
  });

  it('falls under 18 m/s² gravity and lands grounded on the floor', () => {
    const c = new PlayerController(world([FLOOR]), new Vector3(0, 3, 0));
    run(c, 2, idle);
    expect(c.grounded).toBe(true);
    expect(feet(c).y).toBeCloseTo(0, 2);
  });

  it('walks at 5 m/s and sprints at 8 m/s', () => {
    const c = new PlayerController(world([FLOOR]), new Vector3(0, 0, 0));
    run(c, 0.5, idle);
    run(c, 1, forward);
    expect(c.horizontalSpeed).toBeCloseTo(5, 3);
    const z0 = feet(c).z;
    run(c, 1, forward);
    expect(z0 - feet(c).z).toBeCloseTo(5, 1); // yaw 0 faces -Z
    run(c, 1, { ...forward, sprint: true });
    expect(c.horizontalSpeed).toBeCloseTo(8, 3);
  });

  it('jumps to ~1.1 m apex', () => {
    const c = new PlayerController(world([FLOOR]), new Vector3(0, 0, 0));
    run(c, 0.3, idle);
    let apex = 0;
    c.update(1 / 120, { ...idle, jump: true });
    for (let i = 0; i < 240; i++) {
      c.update(1 / 120, idle);
      apex = Math.max(apex, feet(c).y);
    }
    expect(apex).toBeGreaterThan(1.03);
    expect(apex).toBeLessThan(1.12);
    expect(c.grounded).toBe(true);
  });

  it('steps up 0.15 m and 0.30 m ledges but is blocked by 0.45 m', () => {
    for (const [h, climbs] of [[0.15, true], [0.3, true], [0.45, false]] as const) {
      const step: BlockSpec = { kind: 'shelf', size: [4, h, 12], position: [0, h / 2, -7] };
      const c = new PlayerController(world([FLOOR, step]), new Vector3(0, 0, 0));
      run(c, 0.2, idle);
      run(c, 1.5, forward);
      if (climbs) {
        expect(feet(c).y, `step ${h}`).toBeCloseTo(h, 2);
        expect(feet(c).z, `step ${h}`).toBeLessThan(-1.5);
      } else {
        expect(feet(c).y, `step ${h}`).toBeCloseTo(0, 2);
        expect(feet(c).z, `step ${h}`).toBeGreaterThan(-1.0 - PLAYER_TUNING.radius - 0.05);
      }
    }
  });

  it('walks up a 25° ramp but cannot walk up a 55° slope', () => {
    const slope = (deg: number): BlockSpec => {
      const a = (deg * Math.PI) / 180;
      const run = 6;
      const rise = run * Math.tan(a);
      const len = Math.hypot(run, rise);
      const t = 0.6;
      return { kind: 'shelf', size: [6, t, len], position: [0, rise / 2 - (t / 2) * Math.cos(a), -2 - run / 2 - (t / 2) * Math.sin(a)], rotation: [deg, 0] };
    };
    const gentle = new PlayerController(world([FLOOR, slope(25)]), new Vector3(0, 0, 0));
    run(gentle, 0.2, idle);
    run(gentle, 1.6, forward);
    expect(feet(gentle).y).toBeGreaterThan(1.5);
    expect(gentle.grounded).toBe(true);

    const steep = new PlayerController(world([FLOOR, slope(55)]), new Vector3(0, 0, 0));
    run(steep, 0.2, idle);
    run(steep, 3, forward);
    expect(feet(steep).y).toBeLessThan(0.6);
  });

  it('stays still on a walkable slope (no sliding) and snaps to ground when walking down', () => {
    const deg = 25;
    const a = (deg * Math.PI) / 180;
    const ramp: BlockSpec = { kind: 'shelf', size: [6, 0.6, 20], position: [0, 0, 0], rotation: [deg, 0] };
    const c = new PlayerController(world([ramp]), new Vector3(0, 2, 0));
    run(c, 1, idle);
    const p0 = feet(c);
    run(c, 2, idle);
    expect(feet(c).distanceTo(p0)).toBeLessThan(0.01);
    // Walk downhill (+Z goes down for a +X rotation): stays grounded the whole way.
    c.yaw = Math.PI;
    let airborneFrames = 0;
    for (let i = 0; i < 60; i++) {
      c.update(1 / 60, forward);
      if (!c.grounded) airborneFrames++;
    }
    expect(airborneFrames).toBe(0);
    expect(Math.tan(a)).toBeGreaterThan(0);
  });

  it('does not tunnel through a thin wall on a long frame spike', () => {
    const wall: BlockSpec = { kind: 'fold', size: [10, 3, 0.2], position: [0, 1.5, -1] };
    const c = new PlayerController(world([FLOOR, wall]), new Vector3(0, 0, 0));
    run(c, 0.2, idle);
    for (let i = 0; i < 20; i++) c.update(0.5, { ...forward, sprint: true }); // 2 fps spikes
    expect(feet(c).z).toBeGreaterThan(-1);
  });

  it('clamps pitch to ±85° and supports invert Y', () => {
    const c = new PlayerController(world([FLOOR]), new Vector3());
    c.look(0, -100000, 0.002, false);
    expect(c.pitch).toBeCloseTo((85 * Math.PI) / 180, 6);
    c.look(0, 100000, 0.002, false);
    expect(c.pitch).toBeCloseTo((-85 * Math.PI) / 180, 6);
    c.pitch = 0;
    c.look(0, 10, 0.01, true);
    expect(c.pitch).toBeCloseTo(0.1, 6);
  });

  it('returns to the last safe position after falling out of the world', () => {
    const c = new PlayerController(world([{ kind: 'floor', size: [4, 1, 4], position: [0, -0.5, 0] }]), new Vector3(0, 0, 0));
    run(c, 0.3, idle);
    run(c, 6, forward);
    expect(feet(c).y).toBeGreaterThan(-31);
  });
});
