/**
 * Tool visuals: the build ghost (living silhouette, green/blue when valid, red when not), its
 * footprint outline, the link preview membrane, port highlight rings and the guided-step beacon.
 * All materials exist from boot so nothing compiles during play.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  TorusGeometry,
  TubeGeometry,
  CylinderGeometry,
  type Scene,
} from 'three';
import { machineDef } from '../data/machines';
import { footprintCorners } from '../sim/Placement';
import type { Vec3 } from '../sim/types';
import { ghostGeometry } from './MachineViews';
import { membraneCurve } from './MembraneViews';

const VALID = new Color('#7dffb0');
const INVALID = new Color('#ff6a5a');

export class ToolViews {
  private readonly ghost: Mesh;
  private readonly ghostMat: MeshBasicMaterial;
  private readonly outline: Line;
  private readonly outlineMat: LineBasicMaterial;
  private readonly preview: Mesh;
  private readonly previewMat: MeshBasicMaterial;
  private readonly ring: Mesh;
  private readonly ringMat: MeshBasicMaterial;
  private readonly beacon: Mesh;
  private readonly beaconMat: MeshBasicMaterial;
  private readonly target: Mesh;
  private readonly targetMat: MeshBasicMaterial;
  private readonly ghostCache = new Map<string, BufferGeometry>();
  private previewKey = '';
  /** Blueprint stamp ghosts (≤ 8) and selection marks (≤ 8): fixed pools, no per-frame allocation. */
  private readonly ghostPool: Mesh[] = [];
  private readonly ghostPoolMat: MeshBasicMaterial;
  private readonly marks: Mesh[] = [];
  private readonly markMat: MeshBasicMaterial;
  /**
   * Regulator → valve control links (spec §10): a thin dotted neural line, shown only with the Tab
   * diagnostics overlay. One LineSegments draw with a fixed capacity; no per-frame allocation.
   */
  private readonly neural: LineSegments;
  private readonly neuralMat: LineDashedMaterial;
  private neuralKey = '';
  static readonly NEURAL_MAX = 64;

  constructor(private readonly scene: Scene) {
    this.ghostMat = new MeshBasicMaterial({ color: VALID, transparent: true, opacity: 0.4, depthWrite: false });
    this.ghost = new Mesh(new BufferGeometry(), this.ghostMat);
    this.ghost.visible = false;
    this.ghost.renderOrder = 6;
    this.outlineMat = new LineBasicMaterial({ color: VALID, transparent: true, opacity: 0.9 });
    const og = new BufferGeometry();
    og.setAttribute('position', new BufferAttribute(new Float32Array(5 * 3), 3));
    this.outline = new Line(og, this.outlineMat);
    this.outline.visible = false;
    this.outline.frustumCulled = false;
    this.previewMat = new MeshBasicMaterial({ color: VALID, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending });
    this.preview = new Mesh(new BufferGeometry(), this.previewMat);
    this.preview.visible = false;
    this.preview.frustumCulled = false;
    this.ringMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false, blending: AdditiveBlending });
    this.ring = new Mesh(new TorusGeometry(0.34, 0.035, 16, 56), this.ringMat);
    this.ring.visible = false;
    this.beaconMat = new MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.5, depthWrite: false, blending: AdditiveBlending });
    this.beacon = new Mesh(new CylinderGeometry(0.06, 0.22, 3.2, 20, 1, true), this.beaconMat);
    this.beacon.visible = false;
    this.targetMat = new MeshBasicMaterial({ color: INVALID, transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending });
    this.target = new Mesh(new TorusGeometry(1, 0.05, 12, 80), this.targetMat);
    this.target.rotation.x = Math.PI / 2;
    this.target.visible = false;
    scene.add(this.ghost, this.outline, this.preview, this.ring, this.beacon, this.target);
    this.ghostPoolMat = new MeshBasicMaterial({ color: VALID, transparent: true, opacity: 0.35, depthWrite: false });
    this.markMat = new MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.8, depthWrite: false, blending: AdditiveBlending });
    this.neuralMat = new LineDashedMaterial({ color: '#f6e6ff', dashSize: 0.4, gapSize: 0.25, transparent: true, opacity: 1, depthWrite: false, depthTest: false });
    const ng = new BufferGeometry();
    ng.setAttribute('position', new BufferAttribute(new Float32Array(ToolViews.NEURAL_MAX * 2 * 3), 3));
    ng.setAttribute('lineDistance', new BufferAttribute(new Float32Array(ToolViews.NEURAL_MAX * 2), 1));
    ng.setDrawRange(0, 0);
    this.neural = new LineSegments(ng, this.neuralMat);
    this.neural.frustumCulled = false;
    this.neural.visible = false;
    this.neural.renderOrder = 7;
    scene.add(this.neural);
    const markGeo = new TorusGeometry(1, 0.05, 12, 64);
    for (let i = 0; i < 8; i++) {
      const g = new Mesh(new BufferGeometry(), this.ghostPoolMat);
      g.visible = false;
      g.renderOrder = 6;
      this.ghostPool.push(g);
      const m = new Mesh(markGeo, this.markMat);
      m.rotation.x = Math.PI / 2;
      m.visible = false;
      this.marks.push(m);
      scene.add(g, m);
    }
  }

  private ghostGeo(defId: string): BufferGeometry {
    let g = this.ghostCache.get(defId);
    if (!g) {
      g = ghostGeometry(defId);
      this.ghostCache.set(defId, g);
    }
    return g;
  }

  /** Blueprint stamp preview: one translucent ghost per structure (green valid, red invalid). */
  showGhosts(items: readonly { defId: string; position: Vec3; yaw: number }[], valid: boolean): void {
    this.ghostPoolMat.color.copy(valid ? VALID : INVALID);
    for (let i = 0; i < this.ghostPool.length; i++) {
      const g = this.ghostPool[i]!;
      const it = items[i];
      if (!it) {
        g.visible = false;
        continue;
      }
      const geo = this.ghostGeo(it.defId);
      if (g.geometry !== geo) g.geometry = geo;
      g.position.set(it.position[0], it.position[1], it.position[2]);
      g.rotation.set(0, it.yaw, 0);
      g.visible = true;
    }
  }

  hideGhosts(): void {
    for (const g of this.ghostPool) g.visible = false;
  }

  /** Rings at the base of the structures selected for a blueprint. */
  showMarks(positions: readonly Vec3[], seconds: number): void {
    const s = 1.3 + Math.sin(seconds * 5) * 0.08;
    for (let i = 0; i < this.marks.length; i++) {
      const m = this.marks[i]!;
      const p = positions[i];
      if (!p) {
        m.visible = false;
        continue;
      }
      m.position.set(p[0], p[1] + 0.1, p[2]);
      m.scale.set(s, s, s);
      m.visible = true;
    }
  }

  /** Dotted neural line segments drawn now (0 when hidden). */
  get neuralCount(): number {
    return this.neural.visible ? this.neural.geometry.drawRange.count / 2 : 0;
  }

  /** Dotted regulator → valve lines (diagnostics only). `null` hides them. */
  showNeuralLines(segments: readonly (readonly [Vec3, Vec3])[] | null): void {
    if (!segments || segments.length === 0) {
      this.neural.visible = false;
      this.neuralKey = '';
      return;
    }
    const n = Math.min(segments.length, ToolViews.NEURAL_MAX);
    const key = segments.slice(0, n).map(([a, b]) => `${a[0]},${a[2]},${b[0]},${b[2]}`).join(';');
    this.neural.visible = true;
    if (key === this.neuralKey) return;
    this.neuralKey = key;
    const pos = this.neural.geometry.getAttribute('position') as BufferAttribute;
    const dist = this.neural.geometry.getAttribute('lineDistance') as BufferAttribute;
    for (let i = 0; i < n; i++) {
      const [a, b] = segments[i]!;
      pos.setXYZ(i * 2, a[0], a[1], a[2]);
      pos.setXYZ(i * 2 + 1, b[0], b[1], b[2]);
      dist.setX(i * 2, 0);
      dist.setX(i * 2 + 1, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    pos.needsUpdate = true;
    dist.needsUpdate = true;
    this.neural.geometry.setDrawRange(0, n * 2);
  }

  /** Make every tool object drawable for the warm-up compile. */
  primeForWarmup(on: boolean): void {
    if (on) this.showGhost('relay', [0, -50, 0], 0, true);
    else this.hideGhost();
    if (on) this.showGhosts([{ defId: 'relay', position: [0, -50, 0], yaw: 0 }], true);
    else this.hideGhosts();
    this.showMarks(on ? [[0, -50, 0]] : [], 0);
    this.ring.visible = on;
    this.beacon.visible = on;
    this.target.visible = on;
    if (on) this.showPreview([[0, -50, 0], [1, -50, 0]], true);
    else this.hidePreview();
    this.showNeuralLines(on ? [[[0, -50, 0], [1, -50, 0]]] : null);
  }

  showGhost(defId: string, pos: Vec3, yaw: number, valid: boolean): void {
    const g = this.ghostGeo(defId);
    if (this.ghost.geometry !== g) this.ghost.geometry = g;
    this.ghost.position.set(pos[0], pos[1], pos[2]);
    this.ghost.rotation.set(0, yaw, 0);
    this.ghost.visible = true;
    this.ghostMat.color.copy(valid ? VALID : INVALID);
    this.outlineMat.color.copy(valid ? VALID : INVALID);
    const corners = footprintCorners(machineDef(defId), pos[0], pos[2], yaw);
    const attr = this.outline.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < 5; i++) {
      const c = corners[i % 4]!;
      attr.setXYZ(i, c[0], pos[1] + 0.04, c[1]);
    }
    attr.needsUpdate = true;
    this.outline.visible = true;
  }

  hideGhost(): void {
    this.ghost.visible = false;
    this.outline.visible = false;
  }

  showPreview(route: Vec3[], valid: boolean): void {
    const key = route.map((p) => p.map((v) => v.toFixed(2)).join(',')).join(';');
    if (key !== this.previewKey) {
      this.previewKey = key;
      this.preview.geometry.dispose();
      this.preview.geometry = new TubeGeometry(membraneCurve(route), 30, 0.07, 12, false);
    }
    this.previewMat.color.copy(valid ? VALID : INVALID);
    this.preview.visible = true;
  }

  hidePreview(): void {
    this.preview.visible = false;
  }

  /** Highlight ring around a port (aimed or selected). */
  showRing(p: Vec3 | null, seconds: number, color = '#ffffff'): void {
    if (!p) {
      this.ring.visible = false;
      return;
    }
    this.ring.position.set(p[0], p[1], p[2]);
    const s = 1 + Math.sin(seconds * 6) * 0.12;
    this.ring.scale.set(s, s, s);
    this.ring.rotation.set(Math.PI / 2, 0, 0);
    this.ringMat.color.set(color);
    this.ring.visible = true;
  }

  /** Guided-step beacon above the port the opening wants connected next. */
  showBeacon(p: Vec3 | null, seconds: number): void {
    if (!p) {
      this.beacon.visible = false;
      return;
    }
    this.beacon.position.set(p[0], p[1] + 1.8, p[2]);
    this.beaconMat.opacity = 0.35 + 0.25 * Math.sin(seconds * 4);
    this.beacon.visible = true;
  }

  /** Red ring at a demolish target's base. */
  showTarget(x: number, y: number, z: number, r: number, color: string): void {
    this.target.position.set(x, y + 0.08, z);
    this.target.scale.set(r, r, r);
    this.targetMat.color.set(color);
    this.target.visible = true;
  }

  hideTarget(): void {
    this.target.visible = false;
  }

  hideAll(): void {
    this.hideGhost();
    this.hidePreview();
    this.ring.visible = false;
    this.beacon.visible = false;
    this.target.visible = false;
    this.hideGhosts();
    this.showMarks([], 0);
    this.showNeuralLines(null);
  }

  dispose(): void {
    this.marks[0]?.geometry.dispose();
    this.ghostPoolMat.dispose();
    this.markMat.dispose();
    for (const m of [...this.ghostPool, ...this.marks]) this.scene.remove(m);
    for (const g of this.ghostCache.values()) g.dispose();
    this.outline.geometry.dispose();
    this.preview.geometry.dispose();
    this.ring.geometry.dispose();
    this.beacon.geometry.dispose();
    this.target.geometry.dispose();
    for (const m of [this.ghostMat, this.outlineMat, this.previewMat, this.ringMat, this.beaconMat, this.targetMat, this.neuralMat]) m.dispose();
    this.neural.geometry.dispose();
    this.scene.remove(this.neural);
    this.scene.remove(this.ghost, this.outline, this.preview, this.ring, this.beacon, this.target);
  }
}
