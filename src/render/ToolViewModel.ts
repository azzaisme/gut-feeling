/**
 * Held link tool (M11, art target: the glowing organic glass tube in the player's right hand — a
 * membrane-growing tool, not a gun). Drawn on the machines' existing programs (organic-frame body
 * and glass shell, instanced ×1 each, no new shader program), parented to the camera, toggleable in
 * Settings ("Held link tool"). Its liquid brightens and its bubbles stream toward the nozzle while
 * the link tool is active. Purely visual: no collision, no gameplay effect.
 */
import { BufferAttribute, CylinderGeometry, Color, Group, SphereGeometry, TorusGeometry, Vector3, type PerspectiveCamera } from 'three';
import { mergeParts, wobble, type Part } from './GeometryKit';
import { FRAME, strut } from './MachineModels';
import { glassLandmark, type GlassLandmark } from './Cavern';
import { machineBodyMaterial, machineSacMaterial, type SharedUniforms } from './Materials';

/** Rest pose in camera space (right, down, forward). */
const REST = new Vector3(0.3, -0.27, -0.46);
const LIQUID = new Color('#4ff0c8');
const LIQUID_LINK = new Color('#7dffe0');

export class ToolViewModel {
  readonly group = new Group();
  private readonly body: GlassLandmark;
  private readonly glass: GlassLandmark;
  private readonly mats: { dispose(): void }[];
  private bob = 0;
  private enabled = true;

  constructor(camera: PerspectiveCamera, uniforms: SharedUniforms) {
    // Built along +y (grip at the bottom, nozzle at the top), then tipped forward by the group.
    const caramel = '#c98c62';
    const parts: Part[] = [
      // Grip: a bronze-caramel organic handle with ring bands and two root-like ribs.
      { geometry: wobble(new CylinderGeometry(0.052, 0.06, 0.2, 14, 4), 0.004, 40), color: '#a86a52', color2: '#8a5444', glow: FRAME + 0.05, position: [0, -0.02, 0] },
      ...[0.1, 0.2, 0.31, 0.42].map((y): Part => ({ geometry: new TorusGeometry(0.056, 0.013, 6, 18), color: caramel, color2: '#e0a070', glow: FRAME + 0.2, position: [0, y, 0], rotation: [Math.PI / 2, 0, 0] })),
      strut([[0.05, 0.05, 0.0], [0.062, 0.25, 0.012], [0.05, 0.47, 0.0]], 0.011, 0.008, '#e0a070', 0.25, 10, 5),
      strut([[-0.05, 0.05, 0.0], [-0.062, 0.25, -0.012], [-0.05, 0.47, 0.0]], 0.011, 0.008, '#e0a070', 0.25, 10, 5),
      // Nozzle collar and glowing tip.
      { geometry: new TorusGeometry(0.046, 0.016, 8, 20), color: '#f0c090', glow: FRAME + 0.4, position: [0, 0.5, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: new SphereGeometry(0.026, 10, 8), color: '#bffff0', glow: 1, position: [0, 0.535, 0] },
    ];
    const bodyGeo = mergeParts(parts);
    // Glass chamber with the live liquid (aFill level along the tube = charge).
    const glassGeo = new CylinderGeometry(0.044, 0.044, 0.42, 20, 6, false);
    glassGeo.translate(0, 0.29, 0);
    glassGeo.setAttribute('color', new BufferAttribute(new Float32Array(glassGeo.getAttribute('position').count * 3).fill(1), 3));
    const bodyMat = machineBodyMaterial(uniforms);
    const glassMat = machineSacMaterial(uniforms);
    this.body = glassLandmark(bodyGeo, bodyMat, 'tool-viewmodel-body', new Vector3());
    this.glass = glassLandmark(glassGeo, glassMat, 'tool-viewmodel-glass', new Vector3(), 0.6);
    this.mats = [bodyMat, glassMat];
    for (const m of [this.body.mesh, this.glass.mesh]) {
      m.frustumCulled = false;
      m.renderOrder = 90;
      this.group.add(m);
    }
    this.glass.mesh.renderOrder = 91;
    this.group.position.copy(REST);
    // Tip forward and slightly toward the screen centre.
    this.group.rotation.set(-1.38, 0.2, 0.12, 'YXZ');
    this.group.scale.setScalar(0.72);
    this.group.name = 'tool-viewmodel';
    camera.add(this.group);
    this.update(0, 0, { visible: false, linking: false, moving: false, motion: false });
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  /** Per frame (cheap: a transform and two 4-float attribute writes). */
  update(dt: number, t: number, s: { visible: boolean; linking: boolean; moving: boolean; motion: boolean }): void {
    const v = this.enabled && s.visible;
    if (this.group.visible !== v) this.group.visible = v;
    if (!v) return;
    if (s.motion && s.moving) this.bob += dt * 7.5;
    const by = s.motion ? Math.abs(Math.sin(this.bob)) * 0.008 + Math.sin(t * 1.3) * 0.003 : 0;
    const bx = s.motion ? Math.sin(this.bob * 0.5) * 0.006 : 0;
    const raise = s.linking ? 0.03 : 0;
    this.group.position.set(REST.x + bx, REST.y + by + raise, REST.z + (s.linking ? 0.03 : 0));
    this.glass.set(0.47, s.linking ? LIQUID_LINK : LIQUID, s.linking ? 1 : 0.35, false);
    this.body.set(-100, LIQUID, s.linking ? 0.9 : 0.3, false);
  }

  /** Warm-up: draw it once so both programs (already shared with the machines) are bound. */
  primeForWarmup(on: boolean): void {
    if (on) this.group.visible = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.body.dispose();
    this.glass.dispose();
    for (const m of this.mats) m.dispose();
  }
}
