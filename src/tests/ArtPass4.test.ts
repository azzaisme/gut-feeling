/**
 * M12 art pass 4: channel banks are raised tissue lips beside the stream (off paths/pads, no glow
 * markers of the stream), scatter instances vary per instance, the held tool stays on the two
 * shared programs with a glass capsule, the distal arch carries bulbous glowing cells, the High
 * post keeps its DOF cheap (quarter-res blur, no new targets on Medium/Low).
 */
import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh, Matrix4, PerspectiveCamera, Scene, Vector3, Quaternion } from 'three';
import { DISTAL, DISTAL_DECOR_CLEAR } from '../data/distal';
import { mergeParts } from '../render/GeometryKit';
import { QUALITY_PRESETS } from '../render/QualityPresets';
import { buildScatter, regionBlocked, streamParts } from '../render/Scatter';
import { ToolViewModel } from '../render/ToolViewModel';
import { buildDistalView } from '../render/DistalScene';

const uniforms = () => ({ time: { value: 0 }, heal: { value: 1 } });
const [cx, , cz] = DISTAL.center;
const blocked = regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, [{ angle: Math.PI / 2, half: 0.3 }]);

describe('Channel banks (M12)', () => {
  it('adds raised, rounded lips beside the stream only when asked', () => {
    const plain = mergeParts(streamParts(cx, cz, DISTAL.radius - 10.5, [[0, Math.PI * 2]], blocked));
    const banked = mergeParts(streamParts(cx, cz, DISTAL.radius - 10.5, [[0, Math.PI * 2]], blocked, 1.3, 0.045, true));
    expect(banked.getAttribute('position').count).toBeGreaterThan(plain.getAttribute('position').count);
    const p = banked.getAttribute('position');
    const g = banked.getAttribute('aGlow');
    let maxY = 0;
    for (let i = 0; i < p.count; i++) {
      if (g.getX(i) >= 0) maxY = Math.max(maxY, p.getY(i));
      // Bank vertices are tissue (non-negative glow), never stream-marked.
      if (g.getX(i) < 0) expect(g.getX(i)).toBeLessThanOrEqual(-2);
    }
    expect(maxY).toBeGreaterThan(0.08);
    expect(maxY).toBeLessThan(0.3);
  });
});

describe('Scatter variation (M12)', () => {
  it('varies scale per axis, lean and tint per instance', () => {
    const group = new Group();
    buildScatter(group, uniforms(), { name: 'v', cx, cz, R: DISTAL.radius, blocked: regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, []), tufts: 30, crystals: 20 }, QUALITY_PRESETS.high);
    const mesh = group.children.find((c): c is InstancedMesh => c instanceof InstancedMesh && c.name.endsWith('tuft'))!;
    const m = new Matrix4();
    const pos = new Vector3();
    const q = new Quaternion();
    const s = new Vector3();
    const ratios = new Set<string>();
    let tilted = 0;
    for (let i = 0; i < mesh.instanceMatrix.count; i++) {
      mesh.getMatrixAt(i, m);
      m.decompose(pos, q, s);
      ratios.add((s.y / s.x).toFixed(2));
      if (Math.abs(new Vector3(0, 1, 0).applyQuaternion(q).y) < 0.9995) tilted++;
    }
    expect(ratios.size).toBeGreaterThan(10);
    expect(tilted).toBeGreaterThan(mesh.instanceMatrix.count / 2);
    const c = mesh.instanceColor!.array;
    let spread = 0;
    for (let i = 3; i < mesh.instanceMatrix.count * 3; i += 3) spread = Math.max(spread, Math.abs(c[i]! - c[0]!));
    expect(spread).toBeGreaterThan(0.05);
  });
});

describe('Held tool and arch cells (M12)', () => {
  it('the held tool is a chunky body + glass capsule on the two shared programs', () => {
    const cam = new PerspectiveCamera();
    const vm = new ToolViewModel(cam, uniforms());
    const names: string[] = [];
    vm.group.traverse((o) => o.name && names.push(o.name));
    expect(names).toContain('tool-viewmodel-body');
    expect(names).toContain('tool-viewmodel-glass');
    vm.dispose();
  });
  it('the distal arch lattice includes glowing (non-frame) cells', () => {
    const scene = new Scene();
    buildDistalView(scene, uniforms(), QUALITY_PRESETS.high);
    let lattice: InstancedMesh | null = null;
    scene.traverse((o) => {
      if (o.name === 'distal-arch-lattice') lattice = o as InstancedMesh;
    });
    expect(lattice).not.toBeNull();
    const g = lattice!.geometry.getAttribute('aGlow');
    let cells = 0;
    for (let i = 0; i < g.count; i++) if (g.getX(i) > 0.5 && g.getX(i) < 1.5) cells++;
    expect(cells).toBeGreaterThan(1000);
  });
});

describe('Low keeps the M11 tessellation (M12)', async () => {
  const { MODEL_BUILDERS } = await import('../render/MachineModels');
  const { MODEL_BUILDERS_LOW } = await import('../render/MachineModelsLow');
  const { MachineViews } = await import('../render/MachineViews');
  it('every model has a lighter Low twin', () => {
    let hi = 0;
    let lo = 0;
    for (const [k, b] of Object.entries(MODEL_BUILDERS)) {
      const l = MODEL_BUILDERS_LOW[k];
      expect(l, k).toBeDefined();
      hi += b().body.getAttribute('position').count;
      lo += l!().body.getAttribute('position').count;
    }
    expect(lo).toBeLessThan(hi / 2);
  });
  it('setDetail swaps machine geometries without changing attributes', () => {
    const v = new MachineViews(new Scene(), uniforms());
    const mesh = v.group.children.find((c) => c.name === 'machine-fermenter') as InstancedMesh;
    const hiGeo = mesh.geometry;
    v.setDetail(0.4);
    expect(mesh.geometry).not.toBe(hiGeo);
    expect(mesh.geometry.getAttribute('aAnim')).toBe(hiGeo.getAttribute('aAnim'));
    v.setDetail(1);
    expect(mesh.geometry).toBe(hiGeo);
  });
});
