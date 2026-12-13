/**
 * M11 art pass 3: mid-ground floor dressing stays off pads, paths, ramps, sockets and pockets,
 * grows with healing and the quality tier (Low drops the costlier layers); floor pools are tissue
 * stream geometry; organic frames are marked for the caramel shading; link tubes fade near the eye.
 */
import { describe, expect, it } from 'vitest';
import { Group, InstancedMesh } from 'three';
import { BASIN } from '../data/basin';
import { DISTAL, DISTAL_DECOR_CLEAR } from '../data/distal';
import { FRAME, MODEL_BUILDERS, filigreeCage } from '../render/MachineModels';
import { mergeParts } from '../render/GeometryKit';
import { QUALITY_PRESETS } from '../render/QualityPresets';
import { buildScatter, decorBlocked, layoutBlocked, poolParts, regionBlocked } from '../render/Scatter';

const uniforms = () => ({ time: { value: 0 }, heal: { value: 0 } });
const [bx, , bz] = BASIN.center;
const basinFloor = layoutBlocked(bx, bz, BASIN, [{ minX: 121, maxX: 129, minZ: 8, maxZ: 30 }], [{ x: bx, z: bz, r: BASIN.chamber.radius + 3.6 }], []);
const inRect = (x: number, z: number, r: { minX: number; maxX: number; minZ: number; maxZ: number }) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
const forbidden = (x: number, z: number) =>
  BASIN.pads.some((p) => inRect(x, z, p)) ||
  [...BASIN.sockets, ...BASIN.pockets, ...BASIN.inflowSockets].some((s) => Math.hypot(s.position[0] - x, s.position[2] - z) < 2.3) ||
  Math.hypot(x - bx, z - bz) < BASIN.chamber.radius + 3.5 ||
  BASIN.shelves.some((s) => Math.abs(x - s.position[0]) < s.size[0] / 2 && Math.abs(z - s.position[2]) < s.size[2] / 2);

const build = (preset = QUALITY_PRESETS.high) => {
  const group = new Group();
  const view = buildScatter(group, uniforms(), { name: 'basin', cx: bx, cz: bz, R: BASIN.radius, blocked: regionBlocked(bx, bz, [], []), tufts: 10, crystals: 6, floor: { blocked: basinFloor, moss: 30, sprouts: 40, mushrooms: 20, pebbles: 18, tufts: 20, crystals: 10 } }, preset);
  const all = group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh);
  // M13: layer order by near bucket; far LOD buckets (Medium/High) counted in `all`.
  const meshes = all.filter((m) => !m.name.endsWith('-far'));
  return { view, meshes, all };
};

describe('Mid-ground floor dressing (M11)', () => {
  it('adds four floor layers (+4 draws) whose instances avoid pads, shelves, sockets, pockets and the chamber', () => {
    const { view, meshes, all } = build();
    view.update(1);
    expect(meshes).toHaveLength(7); // + mucus slicks (owner: covered in mucus, like the reference)
    let n = 0;
    for (const m of all.filter((x) => !/tuft|crystal/.test(x.name))) {
      const a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        n++;
        expect(forbidden(a[i * 16 + 12]!, a[i * 16 + 14]!), `${m.name} ${a[i * 16 + 12]},${a[i * 16 + 14]}`).toBe(false);
      }
    }
    expect(n).toBeGreaterThan(60);
  });
  it('is denser on healthy tissue, thinner on Low (sprouts, mushrooms and pebbles off)', () => {
    const { view, all } = build();
    view.update(0);
    const sick = all.reduce((s, m) => s + m.count, 0);
    view.update(1);
    const lush = all.reduce((s, m) => s + m.count, 0);
    expect(lush).toBeGreaterThan(sick * 2);
    const low = build(QUALITY_PRESETS.low);
    low.view.update(1);
    expect(low.meshes.slice(3, 6).every((m) => m.count === 0)).toBe(true);
    expect(low.meshes[6]!.count).toBeGreaterThan(0); // mucus slicks stay on Low
    expect(low.meshes[2]!.count).toBeGreaterThan(0); // moss carpets stay on Low
    expect(low.meshes.reduce((s, m) => s + m.count, 0)).toBeLessThan(lush * 0.5);
  });
  it('floor pools are luminous stream geometry off pads and paths', () => {
    const [cx, , cz] = DISTAL.center;
    const blocked = decorBlocked(cx, cz, DISTAL_DECOR_CLEAR, [], []);
    const g = mergeParts(poolParts('t', cx, cz, DISTAL.radius, blocked, 8));
    const p = g.getAttribute('position');
    const glow = g.getAttribute('aGlow');
    for (let i = 0; i < p.count; i++) {
      expect([-2, -3]).toContain(glow.getX(i));
      expect(DISTAL.pads.some((r) => inRect(p.getX(i), p.getZ(i), r))).toBe(false);
      expect(inRect(p.getX(i), p.getZ(i), { minX: 119, maxX: 131, minZ: 36, maxZ: 96 })).toBe(false);
    }
    expect(p.count).toBeGreaterThan(0);
  });
});

describe('Organic frames (M11)', () => {
  it('filigree cages are marked as frames (aGlow ≥ 2) and the hero machines carry them', () => {
    const g = mergeParts(filigreeCage(6, [[1, 0], [1.1, 0.8], [0.6, 1.6], [0.1, 2]], 0.1, 0.04, '#e8a05e'));
    const a = g.getAttribute('aGlow');
    for (let i = 0; i < a.count; i++) expect(a.getX(i)).toBeGreaterThanOrEqual(FRAME);
    for (const key of ['fermenter', 'immuneBeacon', 'mucusGland']) {
      const body = MODEL_BUILDERS[key]!().body.getAttribute('aGlow');
      let frames = 0;
      for (let i = 0; i < body.count; i++) if (body.getX(i) >= FRAME) frames++;
      expect(frames, key).toBeGreaterThan(body.count * 0.3);
    }
  });
});

describe('Item 6: post per tier and the held link tool (M11)', async () => {
  const { QUALITY_PRESETS: Q } = await import('../render/QualityPresets');
  const { PostFX } = await import('../render/PostFX');
  const { ToolViewModel } = await import('../render/ToolViewModel');
  const { PerspectiveCamera } = await import('three');
  const { defaultSettings, sanitizeSettings } = await import('../app/Settings');
  it('Low has no bloom, Medium a cheap bloom without haze, High bloom + depth haze', () => {
    expect(Q.low.bloom).toBe(false);
    expect(Q.medium.bloom).toBe(true);
    const p = new PostFX();
    p.configure('medium');
    expect(p.dof).toBe(false);
    expect(p.tierIntensity).toBeLessThan(1);
    p.configure('high');
    expect(p.dof).toBe(true);
    p.dispose();
  });
  it('the held tool is a camera child on the shared programs, hidden off-play and when disabled', () => {
    const cam = new PerspectiveCamera();
    const vm = new ToolViewModel(cam, uniforms());
    expect(cam.children).toContain(vm.group);
    expect(vm.group.visible).toBe(false);
    vm.update(0.016, 1, { visible: true, linking: true, moving: true, motion: true });
    expect(vm.group.visible).toBe(true);
    vm.setEnabled(false);
    vm.update(0.016, 1, { visible: true, linking: false, moving: false, motion: false });
    expect(vm.group.visible).toBe(false);
    const keys = new Set<string>();
    vm.group.traverse((o) => {
      const m = (o as { material?: { customProgramCacheKey?: () => string } }).material;
      if (m?.customProgramCacheKey) keys.add(m.customProgramCacheKey());
    });
    expect([...keys].sort()).toEqual(['machine-body-v4', 'machine-glass-v4']);
    vm.dispose();
  });
  it('the setting defaults on and survives sanitising', () => {
    const d = defaultSettings();
    expect(d.toolViewModel).toBe(true);
    expect(sanitizeSettings({ toolViewModel: false }, d).toolViewModel).toBe(false);
    expect(sanitizeSettings({ toolViewModel: 'x' }, d).toolViewModel).toBe(true);
  });
});
