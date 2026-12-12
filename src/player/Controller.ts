import { Ray, Vector3, type Triangle } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';

/** Player tuning from spec §5. */
export const PLAYER_TUNING = {
  walkSpeed: 5,
  sprintSpeed: 8,
  jumpHeight: 1.1,
  radius: 0.35,
  height: 1.7,
  stepHeight: 0.3,
  gravity: 18,
  maxSlopeDeg: 45,
  eyeHeight: 1.55,
  groundAccel: 60,
  airAccel: 14,
  maxFallSpeed: 40,
  pitchLimitDeg: 85,
  /** Largest frame delta integrated; longer stalls are clamped (no tunnelling, no launch). */
  maxFrameSeconds: 0.1,
  /** Fixed physics substep. */
  substepSeconds: 1 / 144,
  /** Below this height the player is returned to the last safe spawn. */
  killPlaneY: -30,
} as const;

/** Anything that can resolve capsule penetration (three's Octree satisfies this). */
export interface CapsuleCollider {
  capsuleIntersect(capsule: Capsule): { normal: Vector3; depth: number } | false;
  rayIntersect(ray: Ray): { distance: number; triangle: Triangle; position: Vector3 } | false;
}

export interface MoveIntent {
  /** -1..1 strafe (right positive). */
  moveX: number;
  /** -1..1 forward (forward positive). */
  moveZ: number;
  sprint: boolean;
  /** Jump requested this frame (edge-triggered). */
  jump: boolean;
}

interface ResolveFlags {
  floor: boolean;
  wall: boolean;
  ceiling: boolean;
}

const COS_MAX_SLOPE = Math.cos((PLAYER_TUNING.maxSlopeDeg * Math.PI) / 180) - 1e-4;
const PITCH_LIMIT = (PLAYER_TUNING.pitchLimitDeg * Math.PI) / 180;

// Scratch objects: the controller allocates nothing of its own per frame.
const _wish = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _delta = new Vector3();
const _start = new Vector3();
const _end = new Vector3();
const _aStart = new Vector3();
const _aEnd = new Vector3();
const _push = new Vector3();
const _dir = new Vector3();
const _n = new Vector3();
const _ray = new Ray();
const _vSave = new Vector3();

/**
 * Capsule first-person controller with fixed substeps, slope limit, step-up and ground snap.
 * Collision uses static geometry only; no rigid-body physics.
 */
export class PlayerController {
  readonly capsule: Capsule;
  readonly velocity = new Vector3();
  yaw = 0;
  pitch = 0;
  grounded = false;
  /** Feet position of the last place the player stood safely (respawn target). */
  readonly safePosition = new Vector3();
  private jumpQueued = false;
  private verticalStep = 0;
  private accumulator = 0;
  private readonly flags: ResolveFlags = { floor: false, wall: false, ceiling: false };

  constructor(private readonly world: CapsuleCollider, spawnFeet: Vector3, yaw = 0) {
    const r = PLAYER_TUNING.radius;
    this.capsule = new Capsule(new Vector3(0, r, 0), new Vector3(0, PLAYER_TUNING.height - r, 0), r);
    this.teleport(spawnFeet, yaw);
  }

  teleport(feet: Vector3, yaw = this.yaw): void {
    const r = PLAYER_TUNING.radius;
    this.capsule.start.set(feet.x, feet.y + r, feet.z);
    this.capsule.end.set(feet.x, feet.y + PLAYER_TUNING.height - r, feet.z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.grounded = false;
    this.accumulator = 0;
    this.safePosition.copy(feet);
  }

  /** Mouse look in radians-per-pixel × pixels. Pitch is clamped to ±85°. */
  look(dxPixels: number, dyPixels: number, radiansPerPixel: number, invertY: boolean): void {
    this.yaw -= dxPixels * radiansPerPixel;
    this.pitch -= dyPixels * radiansPerPixel * (invertY ? -1 : 1);
    if (this.pitch > PITCH_LIMIT) this.pitch = PITCH_LIMIT;
    if (this.pitch < -PITCH_LIMIT) this.pitch = -PITCH_LIMIT;
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
  }

  getFeet(out: Vector3): Vector3 {
    return out.set(this.capsule.start.x, this.capsule.start.y - PLAYER_TUNING.radius, this.capsule.start.z);
  }

  getEye(out: Vector3): Vector3 {
    return this.getFeet(out).setY(out.y + PLAYER_TUNING.eyeHeight);
  }

  get horizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  update(frameSeconds: number, intent: MoveIntent): void {
    if (intent.jump) this.jumpQueued = true;
    const dt = Math.min(Math.max(frameSeconds, 0), PLAYER_TUNING.maxFrameSeconds);
    this.accumulator += dt;
    const h = PLAYER_TUNING.substepSeconds;
    while (this.accumulator >= h) {
      this.accumulator -= h;
      this.substep(h, intent);
    }
    if (this.capsule.start.y - PLAYER_TUNING.radius < PLAYER_TUNING.killPlaneY) {
      this.teleport(this.safePosition);
    }
  }

  private substep(h: number, intent: MoveIntent): void {
    const T = PLAYER_TUNING;
    // Desired horizontal velocity from yaw.
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _wish.set(0, 0, 0).addScaledVector(_fwd, intent.moveZ).addScaledVector(_right, intent.moveX);
    const len = _wish.length();
    if (len > 1) _wish.divideScalar(len);
    _wish.multiplyScalar(intent.sprint ? T.sprintSpeed : T.walkSpeed);

    const accel = (this.grounded ? T.groundAccel : T.airAccel) * h;
    const dx = _wish.x - this.velocity.x;
    const dz = _wish.z - this.velocity.z;
    const dl = Math.hypot(dx, dz);
    if (dl <= accel) {
      this.velocity.x = _wish.x;
      this.velocity.z = _wish.z;
    } else if (dl > 0) {
      this.velocity.x += (dx / dl) * accel;
      this.velocity.z += (dz / dl) * accel;
    }

    let jumped = false;
    if (this.grounded) {
      if (this.velocity.y < 0) this.velocity.y = 0;
      if (this.jumpQueued) {
        this.velocity.y = Math.sqrt(2 * T.gravity * T.jumpHeight);
        this.grounded = false;
        jumped = true;
      }
    }
    this.jumpQueued = false;
    // Integrate vertical motion with the average of start/end velocity so the jump apex is
    // exactly v²/2g (= 1.1 m) independent of the substep size.
    const vy0 = this.velocity.y;
    this.velocity.y -= T.gravity * h;
    if (this.velocity.y < -T.maxFallSpeed) this.velocity.y = -T.maxFallSpeed;
    this.verticalStep = ((vy0 + this.velocity.y) / 2) * h;

    this.move(h, jumped);
  }

  private move(h: number, jumped: boolean): void {
    const T = PLAYER_TUNING;
    const wasGrounded = this.grounded;
    _start.copy(this.capsule.start);
    _end.copy(this.capsule.end);
    _delta.copy(this.velocity).multiplyScalar(h);
    _delta.y = this.verticalStep;
    _vSave.copy(this.velocity);

    // Attempt A: plain move.
    this.capsule.translate(_delta);
    const f = this.resolve();
    let floor = f.floor;

    // Attempt B: step up onto a low ledge when a grounded horizontal move was blocked.
    // A downward ray just ahead of the capsule finds the ledge height; the capsule is lifted
    // onto it only if the ledge is walkable, within the step height and has head room.
    if (wasGrounded && !jumped && f.wall) {
      const wantH = Math.hypot(_delta.x, _delta.z);
      const gotA = Math.hypot(this.capsule.start.x - _start.x, this.capsule.start.z - _start.z);
      if (wantH > 1e-6 && gotA < wantH * 0.8) {
        _aStart.copy(this.capsule.start);
        _aEnd.copy(this.capsule.end);
        const feetY = _start.y - T.radius;
        const top = T.stepHeight + 0.02;
        _dir.set(_delta.x / wantH, 0, _delta.z / wantH);
        _ray.origin.set(_start.x, feetY + top, _start.z).addScaledVector(_dir, T.radius + 0.12);
        _ray.direction.set(0, -1, 0);
        const hit = this.world.rayIntersect(_ray);
        let ok = false;
        if (hit && hit.distance <= top) {
          const rise = top - hit.distance;
          hit.triangle.getNormal(_n);
          if (rise > 0.005 && Math.abs(_n.y) >= COS_MAX_SLOPE) {
            this.capsule.start.copy(_start);
            this.capsule.end.copy(_end);
            this.capsule.translate(_push.set(0, rise + 0.01, 0));
            const up = this.resolve();
            if (!up.ceiling && !up.wall) {
              this.capsule.translate(_push.set(_delta.x, 0, _delta.z));
              this.resolve();
              const gotB = Math.hypot(this.capsule.start.x - _start.x, this.capsule.start.z - _start.z);
              ok = gotB > gotA + 1e-5 && this.capsule.start.y - _start.y <= T.stepHeight + 0.03;
            }
          }
        }
        if (ok) {
          floor = true;
          // The ledge edge was not a wall: keep the speed the blocked attempt projected away.
          this.velocity.copy(_vSave);
        } else {
          this.capsule.start.copy(_aStart);
          this.capsule.end.copy(_aEnd);
        }
      }
    }

    // Ground snap: stay glued to ramps and step-downs instead of launching off them.
    if (!floor && wasGrounded && !jumped && this.velocity.y <= 0) {
      _aStart.copy(this.capsule.start);
      _aEnd.copy(this.capsule.end);
      this.capsule.translate(_push.set(0, -T.stepHeight, 0));
      const snap = this.resolve();
      if (snap.floor) {
        floor = true;
      } else {
        this.capsule.start.copy(_aStart);
        this.capsule.end.copy(_aEnd);
      }
    }

    this.grounded = floor;
    if (floor) {
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.getFeet(this.safePosition);
    }
  }

  /** Push the capsule out of geometry; walkable floors push straight up (no sliding on slopes). */
  private resolve(): ResolveFlags {
    const flags = this.flags;
    flags.floor = false;
    flags.wall = false;
    flags.ceiling = false;
    for (let i = 0; i < 4; i++) {
      const hit = this.world.capsuleIntersect(this.capsule);
      if (!hit || hit.depth < 1e-7) break;
      const n = hit.normal;
      if (n.y >= COS_MAX_SLOPE) {
        flags.floor = true;
        this.capsule.translate(_push.set(0, hit.depth / n.y, 0));
      } else {
        if (n.y <= -0.3) flags.ceiling = true;
        else flags.wall = true;
        this.capsule.translate(_push.copy(n).multiplyScalar(hit.depth));
        const vn = this.velocity.dot(n);
        if (vn < 0) {
          // Slide along the surface, but never gain upward speed from running into an edge.
          const vy = this.velocity.y;
          this.velocity.addScaledVector(n, -vn);
          const cap = Math.max(vy, 0);
          if (this.velocity.y > cap) this.velocity.y = cap;
        }
      }
    }
    if (flags.ceiling && this.velocity.y > 0) this.velocity.y = 0;
    return flags;
  }
}
