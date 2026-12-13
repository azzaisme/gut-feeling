/**
 * Held link tool (M11, reshaped in M12 after the art target: a chunky bronze/organic barrel with
 * brass ring bands and a glowing teal glass capsule window, a lens at the front — a membrane-growing
 * tool, not a gun). Drawn on the machines' existing programs (organic-frame body and glass shell,
 * instanced ×1 each, no new shader program), parented to the camera, toggleable in Settings ("Held
 * link tool"). Its liquid brightens while the link tool is active. Purely visual: no collision, no
 * gameplay effect.
 */
import { BufferAttribute, CapsuleGeometry, Color, Group, LatheGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3, type PerspectiveCamera } from 'three';
import { mergeParts, type Part } from './GeometryKit';

const lathe = (pts: [number, number][], seg = 40) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), seg);
import { FRAME, strut } from './MachineModels';
import { glassLandmark, type GlassLandmark } from './Cavern';
import { machineBodyMaterial, machineSacMaterial, type SharedUniforms } from './Materials';

/** Rest pose in camera space (right, down, forward). */
const REST = new Vector3(0.3, -0.24, -0.46);
const LIQUID = new Color('#00b89a');
const LIQUID_LINK = new Color('#2affd4');

export class ToolViewModel {
  readonly group = new Group();
  private readonly body: GlassLandmark;
  private readonly glass: GlassLandmark;
  private readonly mats: { dispose(): void }[];
  private bob = 0;
  private enabled = true;

  constructor(camera: PerspectiveCamera, uniforms: SharedUniforms) {
    // M12 (art target: a chunky bronze/organic barrel with a glowing teal glass capsule). Built
    // along +y (rear cap at the bottom, lens at the top), then tipped forward by the group; local
    // +z faces up on screen, so the capsule window sits on the +z side of the barrel.
    const bronze = '#c48c68';
    const bronze2 = '#9a6450';
    const brass = '#e6b07a';
    const parts: Part[] = [
      // Rounded rear cap and a chunky barrel (lathe) with a slight waist.
      { geometry: lathe([[0, -0.16], [0.05, -0.155], [0.078, -0.12], [0.088, -0.07], [0.09, 0.05], [0.083, 0.2], [0.086, 0.36], [0.094, 0.46], [0.09, 0.5], [0, 0.5]], 52), color: bronze, color2: bronze2, glow: FRAME + 0.06 },
      // Polished ring bands (bright brass) around the barrel.
      ...[-0.1, 0.0, 0.44, 0.5].map((y, i): Part => ({ geometry: new TorusGeometry(0.09 + (i === 3 ? 0.006 : 0), 0.014, 16, 52), color: brass, color2: '#c48a5e', glow: FRAME + 0.3, position: [0, y, 0], rotation: [Math.PI / 2, 0, 0] })),
      // Capsule cradle: a raised collar frame around the glass window (two rings + side rails).
      { geometry: new TorusGeometry(0.05, 0.013, 16, 40), color: brass, glow: FRAME + 0.35, position: [0, 0.07, 0.072], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 0.6] },
      { geometry: new TorusGeometry(0.05, 0.013, 16, 40), color: brass, glow: FRAME + 0.35, position: [0, 0.39, 0.072], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 0.6] },
      strut([[0.052, 0.07, 0.07], [0.056, 0.23, 0.08], [0.052, 0.39, 0.07]], 0.012, 0.012, brass, 0.3, 16, 12),
      strut([[-0.052, 0.07, 0.07], [-0.056, 0.23, 0.08], [-0.052, 0.39, 0.07]], 0.012, 0.012, brass, 0.3, 16, 12),
      // Organic touches: two root-like veins along the underside.
      strut([[0.04, -0.12, -0.075], [0.07, 0.15, -0.085], [0.05, 0.42, -0.08]], 0.011, 0.007, '#d89a7a', 0.2, 16, 10),
      strut([[-0.04, -0.12, -0.075], [-0.07, 0.15, -0.085], [-0.05, 0.42, -0.08]], 0.011, 0.007, '#d89a7a', 0.2, 16, 10),
      // Front collar and the glowing lens.
      { geometry: lathe([[0.094, 0], [0.1, 0.03], [0.075, 0.07], [0.0, 0.07]], 48), color: brass, color2: '#c48a5e', glow: FRAME + 0.4, position: [0, 0.5, 0] },
      { geometry: new SphereGeometry(0.058, 32, 20), color: '#bffff0', glow: 1, position: [0, 0.565, 0], scale: [1, 0.45, 1] },
    ];
    const bodyGeo = mergeParts(parts);
    // Glass capsule with the live teal liquid (fills the capsule; brighter while linking).
    const glassGeo = new CapsuleGeometry(0.044, 0.26, 12, 36);
    glassGeo.translate(0, 0.23, 0.07);
    glassGeo.setAttribute('color', new BufferAttribute(new Float32Array(glassGeo.getAttribute('position').count * 3).fill(1), 3));
    // Roll the barrel so the capsule window faces up-left, toward the player's eye.
    bodyGeo.rotateY(-0.6);
    glassGeo.rotateY(-0.6);
    const bodyMat = machineBodyMaterial(uniforms);
    const glassMat = machineSacMaterial(uniforms);
    this.body = glassLandmark(bodyGeo, bodyMat, 'tool-viewmodel-body', new Vector3());
    this.glass = glassLandmark(glassGeo, glassMat, 'tool-viewmodel-glass', new Vector3(), 0.3);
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
    this.group.scale.setScalar(0.6);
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
    this.glass.set(0.5, s.linking ? LIQUID_LINK : LIQUID, s.linking ? 1 : 0.6, false);
    this.body.set(-100, LIQUID, s.linking ? 0.9 : 0.45, false);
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
