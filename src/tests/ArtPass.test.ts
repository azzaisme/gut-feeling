/**
 * M9 art pass: decorative geometry stays off paths/pads, follows healing and quality, and the
 * glass machine shells carry the per-instance liquid attribute the shader reads.
 */
import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh, Scene } from 'three';
import { DISTAL, DISTAL_DECOR_CLEAR } from '../data/distal';
import { MODEL_BUILDERS, bacteriumGeometry } from '../render/MachineModels';
import { MachineViews } from '../render/MachineViews';
import { machineSacMaterial, microbeMaterial, machineBodyMaterial } from '../render/Materials';
import { QUALITY_PRESETS } from '../render/QualityPresets';
import { buildScatter, regionBlocked, streamParts } from '../render/Scatter';
import { mergeParts } from '../render/GeometryKit';

const uniforms = () => ({ time: { value: 0 }, heal: { value: 0 } });
// Walkable features decoration must never cover: the walkway and every build pad.
const WALKABLE = [{ minX: 119, maxX: 131, minZ: 36, maxZ: 96 }, ...DISTAL.pads];
const inClear = (x: number, z: number) => WALKABLE.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);

describe('Streams (M9)', () => {
  const [cx, , cz] = DISTAL.center;
  const blocked = regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, [{ angle: Math.PI / 2, half: 0.3 }]);
  const parts = () => streamParts(cx, cz, DISTAL.radius - 4.4, [[0, Math.PI * 2]], blocked);
  it('marks every stream vertex with a negative aGlow (centre −2, edges −3)', () => {
    const g = mergeParts(parts());
    const a = g.getAttribute('aGlow');
    for (let i = 0; i < a.count; i++) expect(a.getX(i)).toBeGreaterThanOrEqual(-3), expect(a.getX(i)).toBeLessThanOrEqual(-2);
    expect(a.count).toBeGreaterThan(0);
  });
  it('never runs through a path or build-pad clearance and faces up', () => {
    const g = mergeParts(parts());
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const glow = g.getAttribute('aGlow');
    for (let i = 0; i < p.count; i++) {
      if (glow.getX(i) === -2) expect(inClear(p.getX(i), p.getZ(i))).toBe(false);
      expect(n.getY(i)).toBeGreaterThan(0.99);
    }
  });
});

describe('Ground scatter (M9)', () => {
  const [cx, , cz] = DISTAL.center;
  const make = (preset = QUALITY_PRESETS.medium) => {
    const group = new Group();
    const view = buildScatter(group, uniforms(), { name: 'test', cx, cz, R: DISTAL.radius, blocked: regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, []), tufts: 40, crystals: 30 }, preset);
    // M13: each layer is a near bucket plus (Medium/High) a far LOD bucket.
    const meshes = group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh);
    return { view, meshes };
  };
  it('is two instanced layers (near + far LOD buckets) placed outside paths and pads', () => {
    const { meshes } = make();
    expect(meshes.filter((m) => !m.name.endsWith('-far'))).toHaveLength(2);
    expect(meshes).toHaveLength(4);
    const m = meshes[0]!.instanceMatrix.array;
    for (const mesh of meshes) {
      const arr = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) expect(inClear(arr[i * 16 + 12]!, arr[i * 16 + 14]!)).toBe(false);
    }
    expect(m.length).toBeGreaterThan(0);
  });
  it('grows denser with healing and scales with the quality tier', () => {
    const { view, meshes } = make();
    view.update(0);
    const sparse = meshes.reduce((n, m) => n + m.count, 0);
    view.update(1);
    const lush = meshes.reduce((n, m) => n + m.count, 0);
    expect(lush).toBeGreaterThan(sparse * 2);
    const low = make(QUALITY_PRESETS.low);
    low.view.update(1);
    const lowLush = low.meshes.reduce((n, m) => n + m.count, 0);
    expect(lowLush).toBeLessThan(lush);
  });
});

describe('Glass machines and microbes (M9)', () => {
  it('every model still builds, with bounded triangle budgets', () => {
    let total = 0;
    for (const [key, build] of Object.entries(MODEL_BUILDERS)) {
      const m = build();
      const tris = (m.body.getAttribute('position').count + (m.sac?.getAttribute('position').count ?? 0)) / 3;
      // M12 (owner: "increase the polygon count for everything"): tessellation roughly doubled;
      // hero glass machines with filigree frames may reach 30,000, every other model < 20,000.
      // Mucus mass: + 4 thick pours (tube, start blob, floor puddle) + 7 drips per model, the mucus
      // gland a 9-pour curtain → heroes < 42,000, others < 26,000.
      expect(tris, key).toBeLessThan(['fermenter', 'immuneBeacon', 'mucusGland'].includes(key) ? 42000 : 26000);
      total += tris;
    }
    // M8 total 49,718; M9 allowed ~15 %; M11 frames raise the ceiling to 72,000 (one instanced
    // draw per model either way — the cost is vertices, recorded in PERFORMANCE.md §15).
    // M12: doubled tessellation → ceiling 260,000 (M12 total ≈ 241 k). Mucus pass: + 7 hanging drips/strings
    // per model (≈ 1 k tris each model) → ceiling 300,000 (total ≈ 292 k at authored detail).
    // Mucus mass pass (pours + drips): total ≈ 433 k at authored detail (Medium ×0.75, Low ×0.5).
    expect(total).toBeLessThan(450000);
    // M10: microbes are drawn big (half as many per colony), so the blob is smooth but still
    // bounded; the face stays a shader.
    expect(bacteriumGeometry().getAttribute('position').count / 3).toBeLessThanOrEqual(800);
  });
  it('glass shells get an aFill liquid attribute; bacteria use the face program', () => {
    const views = new MachineViews(new Scene(), uniforms());
    const shells = views.group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh && c.name.endsWith('-sac'));
    expect(shells.length).toBeGreaterThan(10);
    for (const s of shells) expect(s.geometry.getAttribute('aFill'), s.name).toBeDefined();
    const bact = views.group.children.find((c) => c.name === 'colony-bacteria') as InstancedMesh;
    expect((bact.material as { customProgramCacheKey(): string }).customProgramCacheKey()).toBe('microbe-face-v2');
    views.dispose();
  });
  it('uses three fixed program keys (body, glass, microbe) shared by every instance', () => {
    const u = uniforms();
    expect(machineBodyMaterial(u).customProgramCacheKey()).toBe('machine-body-v4');
    expect(machineSacMaterial(u).customProgramCacheKey()).toBe('machine-glass-v4');
    expect(microbeMaterial(u, 0.1).customProgramCacheKey()).toBe(microbeMaterial(u, 0.34).customProgramCacheKey());
  });
});
