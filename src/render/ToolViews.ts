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
    this.ring = new Mesh(new TorusGeometry(0.34, 0.035, 8, 28), this.ringMat);
    this.ring.visible = false;
    this.beaconMat = new MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.5, depthWrite: false, blending: AdditiveBlending });
    this.beacon = new Mesh(new CylinderGeometry(0.06, 0.22, 3.2, 10, 1, true), this.beaconMat);
    this.beacon.visible = false;
    this.targetMat = new MeshBasicMaterial({ color: INVALID, transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending });
    this.target = new Mesh(new TorusGeometry(1, 0.05, 6, 40), this.targetMat);
    this.target.rotation.x = Math.PI / 2;
    this.target.visible = false;
    scene.add(this.ghost, this.outline, this.preview, this.ring, this.beacon, this.target);
  }

  /** Make every tool object drawable for the warm-up compile. */
  primeForWarmup(on: boolean): void {
    if (on) this.showGhost('relay', [0, -50, 0], 0, true);
    else this.hideGhost();
    this.ring.visible = on;
    this.beacon.visible = on;
    this.target.visible = on;
    if (on) this.showPreview([[0, -50, 0], [1, -50, 0]], true);
    else this.hidePreview();
  }

  showGhost(defId: string, pos: Vec3, yaw: number, valid: boolean): void {
    let g = this.ghostCache.get(defId);
    if (!g) {
      g = ghostGeometry(defId);
      this.ghostCache.set(defId, g);
    }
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
      this.preview.geometry = new TubeGeometry(membraneCurve(route), 20, 0.07, 6, false);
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
  }

  dispose(): void {
    for (const g of this.ghostCache.values()) g.dispose();
    this.outline.geometry.dispose();
    this.preview.geometry.dispose();
    this.ring.geometry.dispose();
    this.beacon.geometry.dispose();
    this.target.geometry.dispose();
    for (const m of [this.ghostMat, this.outlineMat, this.previewMat, this.ringMat, this.beaconMat, this.targetMat]) m.dispose();
    this.scene.remove(this.ghost, this.outline, this.preview, this.ring, this.beacon, this.target);
  }
}
