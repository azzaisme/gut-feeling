/**
 * Ending sequence (spec §11.2): a 33 s real-time tour of the player's *actual* network — the camera
 * traces a nutrient droplet along a real membrane into the most thriving colony, then pulls back
 * through recovered tissue while the light brightens; the final shot is an abstract host silhouette
 * with the director line, then the title returns with a recovery pulse. Reduced motion: no camera
 * travel, three still shots joined by fades. Skippable at any time (and never forced on repeats).
 *
 * Render-side only: reads the winning WorldState, never writes it. One extra mesh (the droplet),
 * disposed when the sequence ends.
 */
import { Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { ENDING } from '../data/finale';
import { RESOURCES } from '../data/resources';
import { linkRoute } from '../sim/Placement';
import type { MachineState, Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { REGION_MAP, regionAtPoint } from '../data/world';
import { NICHE } from '../data/niche';
import { VILLUS } from '../data/villus';
import { BASIN } from '../data/basin';
import { DISTAL } from '../data/distal';

const DOME_HEIGHT = { niche: NICHE.domeHeight, villus: VILLUS.domeHeight, basin: BASIN.domeHeight, distal: DISTAL.domeHeight } as const;

/**
 * Keep a camera inside its region's chamber (an ellipsoid of the hall's radius and dome height,
 * shrunk to 80 %) so a pull-back never leaves the hall and shows the outside of walls (the
 * one-sided tissue shell reads as jagged shards from outside — M6 screenshot defect).
 */
export function clampInsideChamber(p: Vector3, minY = 1.4): Vector3 {
  const region = regionAtPoint(p.x, p.z);
  const m = REGION_MAP[region];
  const R = m.radius * 0.8;
  const H = DOME_HEIGHT[region] * 0.8;
  const dx = p.x - m.center[0];
  const dz = p.z - m.center[1];
  const y = Math.max(minY, p.y);
  const s = Math.sqrt((dx * dx + dz * dz) / (R * R) + (y * y) / (H * H));
  if (s > 1) {
    p.x = m.center[0] + dx / s;
    p.z = m.center[1] + dz / s;
    p.y = Math.max(minY, y / s);
  } else p.y = y;
  return p;
}

export interface EndingFrame {
  beat: 'tour' | 'silhouette' | 'title';
  line: string | null;
  /** Overlay opacity 0–1 (silhouette / title / reduced-motion fades). */
  fade: number;
  done: boolean;
}

/**
 * Shared droplet geometry/material: created once and warmed at boot with every other program
 * (performance rule: nothing compiles during play), never disposed while the app runs.
 */
const DROPLET_GEO = new SphereGeometry(0.16, 16, 12);
const DROPLET_MAT = new MeshBasicMaterial({ color: '#ffd27a' });

/** A throwaway mesh for the boot warm-up (shares the material, so the program stays cached). */
export function endingWarmupMesh(): Mesh {
  const m = new Mesh(DROPLET_GEO, DROPLET_MAT);
  m.frustumCulled = false;
  return m;
}

const _a = new Vector3();
const _b = new Vector3();
const _look = new Vector3();

function smooth(k: number): number {
  const x = Math.max(0, Math.min(1, k));
  return x * x * (3 - 2 * x);
}

/** The most thriving colony (fed, vital, populous) and the busiest membrane feeding it. */
export function pickEndingRoute(state: Readonly<WorldState>): { colony: MachineState; route: Vec3[]; color: string } | null {
  let best: MachineState | null = null;
  let score = -1;
  for (const m of Object.values(state.machines)) {
    const c = m.colony;
    if (!c || c.dormant || m.maturation < 1 || c.guild === 'defensive') continue;
    const sc = c.vitality * c.population * (0.5 + c.feed);
    if (sc > score) {
      score = sc;
      best = m;
    }
  }
  if (!best) return null;
  const feeds = Object.values(state.links).filter((l) => l.target === best!.id && state.machines[l.source]);
  feeds.sort((a, b) => b.carried - a.carried);
  const l = feeds[0];
  if (!l) return { colony: best, route: [[best.position[0] + 6, best.position[1] + 1.2, best.position[2] + 6], [best.position[0], best.position[1] + 0.8, best.position[2]]], color: '#ffd27a' };
  const route = linkRoute(state.machines[l.source]!, l.sourcePort, best, l.targetPort, l.waypoints);
  return { colony: best, route, color: RESOURCES[l.resource]?.color ?? '#ffd27a' };
}

export class EndingDirector {
  t = 0;
  private readonly droplet: Mesh;
  private readonly route: Vec3[];
  private readonly lengths: number[] = [0];
  private readonly colonyPos = new Vector3();
  private readonly startExposure: number;
  private readonly startCam = new Vector3();
  private orbit0 = 0;

  constructor(
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
    private readonly renderer: WebGLRenderer,
    state: Readonly<WorldState>,
    private readonly reducedMotion: boolean,
  ) {
    const pick = pickEndingRoute(state);
    this.route = pick?.route ?? [[0, 1, 0], [0, 1, -1]];
    const c = pick?.colony.position ?? [0, 0, 0];
    this.colonyPos.set(c[0], c[1] + 0.8, c[2]);
    for (let i = 1; i < this.route.length; i++) {
      const p = this.route[i - 1]!;
      const q = this.route[i]!;
      this.lengths.push(this.lengths[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
    }
    DROPLET_MAT.color.set(pick?.color ?? '#ffd27a');
    this.droplet = new Mesh(DROPLET_GEO, DROPLET_MAT);
    this.droplet.renderOrder = 3;
    scene.add(this.droplet);
    this.startExposure = renderer.toneMappingExposure;
    this.startCam.copy(camera.position);
    this.orbit0 = Math.atan2(camera.position.x - this.colonyPos.x, camera.position.z - this.colonyPos.z);
  }

  private pointAt(u: number, out: Vector3): Vector3 {
    const total = this.lengths[this.lengths.length - 1]!;
    const d = Math.max(0, Math.min(1, u)) * total;
    let i = 1;
    while (i < this.lengths.length - 1 && this.lengths[i]! < d) i++;
    const l0 = this.lengths[i - 1]!;
    const l1 = this.lengths[i]!;
    const k = l1 > l0 ? (d - l0) / (l1 - l0) : 1;
    const p = this.route[i - 1]!;
    const q = this.route[i] ?? p;
    return out.set(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k + 0.35, p[2] + (q[2] - p[2]) * k);
  }

  /** Advance by real seconds; positions the camera; returns the overlay state. */
  update(dt: number): EndingFrame {
    this.t += dt;
    const t = this.t;
    const cam = this.camera;
    // Lighting brightens through the tour (tone-mapping exposure; restored on dispose).
    this.renderer.toneMappingExposure = this.startExposure * (1 + 0.4 * smooth(t / ENDING.pullbackEnd));
    if (this.reducedMotion) return this.updateStill(t);
    if (t < ENDING.dropletEnd) {
      const u = smooth(t / ENDING.dropletEnd);
      this.pointAt(u, _a);
      this.droplet.position.copy(_a);
      this.droplet.visible = true;
      // Chase: behind the droplet along the route, a little above.
      this.pointAt(Math.max(0, u - 0.08), _b);
      _look.subVectors(_a, _b);
      if (_look.lengthSq() < 1e-6) _look.set(0, 0, -1);
      _look.normalize();
      cam.position.copy(_a).addScaledVector(_look, -2.4);
      cam.position.y += 0.9;
      cam.lookAt(_a);
      return { beat: 'tour', line: null, fade: 0, done: false };
    }
    if (t < ENDING.pullbackEnd) {
      // The droplet reaches the colony; the camera rises and pulls back in a slow orbit.
      this.droplet.visible = t < ENDING.dropletEnd + 1.2;
      const k = smooth((t - ENDING.dropletEnd) / (ENDING.pullbackEnd - ENDING.dropletEnd));
      const r = 3 + 24 * k;
      const ang = this.orbit0 + 0.9 * k;
      cam.position.set(this.colonyPos.x + Math.sin(ang) * r, this.colonyPos.y + 1.2 + 15 * k, this.colonyPos.z + Math.cos(ang) * r);
      clampInsideChamber(cam.position);
      cam.lookAt(this.colonyPos);
      return { beat: 'tour', line: null, fade: 0, done: false };
    }
    this.droplet.visible = false;
    if (t < ENDING.silhouetteEnd) return { beat: 'silhouette', line: ENDING.line, fade: smooth((t - ENDING.pullbackEnd) / 1.5), done: false };
    return { beat: 'title', line: ENDING.line, fade: 1, done: t >= ENDING.titleEnd };
  }

  /** Reduced motion: three still shots (route start, colony, overview) joined by fades. */
  private updateStill(t: number): EndingFrame {
    const cam = this.camera;
    const shot = t < ENDING.dropletEnd ? 0 : t < ENDING.pullbackEnd ? 1 : 2;
    const start = shot === 0 ? 0 : shot === 1 ? ENDING.dropletEnd : ENDING.pullbackEnd;
    const end = shot === 0 ? ENDING.dropletEnd : shot === 1 ? ENDING.pullbackEnd : ENDING.silhouetteEnd;
    if (shot === 0) {
      this.pointAt(0.5, _a);
      cam.position.copy(_a).add(_b.set(2.5, 1.6, 2.5));
      cam.lookAt(_a);
      this.droplet.position.copy(_a);
      this.droplet.visible = true;
    } else if (shot === 1) {
      this.droplet.visible = false;
      cam.position.set(this.colonyPos.x + 4, this.colonyPos.y + 2.5, this.colonyPos.z + 4);
      cam.lookAt(this.colonyPos);
    } else {
      cam.position.set(this.colonyPos.x + 18, this.colonyPos.y + 14, this.colonyPos.z + 18);
      clampInsideChamber(cam.position);
      cam.lookAt(this.colonyPos);
    }
    // Fade to black and back between still shots (overlay opacity), then the silhouette and title.
    if (t >= ENDING.pullbackEnd) {
      if (t < ENDING.silhouetteEnd) return { beat: 'silhouette', line: ENDING.line, fade: smooth((t - ENDING.pullbackEnd) / 1.5), done: false };
      return { beat: 'title', line: ENDING.line, fade: 1, done: t >= ENDING.titleEnd };
    }
    const edge = Math.min(t - start, end - t);
    return { beat: 'tour', line: null, fade: 1 - smooth(edge / 0.8), done: false };
  }

  dispose(): void {
    this.scene.remove(this.droplet);
    this.renderer.toneMappingExposure = this.startExposure;
  }
}
