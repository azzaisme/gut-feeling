/**
 * M10 art fidelity: the cavern dressing (alcove arches, coral villi, haze) stays off walkable and
 * build areas and the wall mouths, scales with the quality tier, follows healing, and only cuts
 * wall triangles (never the floor).
 */
import { describe, expect, it } from 'vitest';
import { BufferGeometry, CircleGeometry, Group, InstancedMesh, Points } from 'three';
import { DISTAL, DISTAL_DECOR_CLEAR } from '../data/distal';
import { buildCavern, cavernWindows, cutWindows, type CavernArea } from '../render/Cavern';
import { mergeParts } from '../render/GeometryKit';
import { QUALITY_PRESETS } from '../render/QualityPresets';
import { regionBlocked } from '../render/Scatter';

const uniforms = () => ({ time: { value: 0 }, heal: { value: 0 } });
const [cx, , cz] = DISTAL.center;
const R = DISTAL.radius;
const mouths = [{ angle: -Math.PI / 2, half: 0.25 }, { angle: Math.PI / 2, half: 0.25 }];
const area: CavernArea = { name: 'test', cx, cz, R, wallH: DISTAL.wallHeight, blocked: regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, []), mouths };
const WALKABLE = [{ minX: 119, maxX: 131, minZ: 36, maxZ: 96 }, ...DISTAL.pads];
const inWalkable = (x: number, z: number) => WALKABLE.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('Cavern dressing (M10)', () => {
  it('places alcoves away from the wall mouths', () => {
    const w = cavernWindows(area);
    expect(w.length).toBeGreaterThanOrEqual(4);
    for (const win of w) for (const m of mouths) expect(angDiff(win.angle, m.angle)).toBeGreaterThan(m.half + 0.3);
  });

  it('keeps every floor villus off paths, pads and mouths', () => {
    const group = new Group();
    const view = buildCavern(group, uniforms(), area, cavernWindows(area), QUALITY_PRESETS.high);
    view.update(1);
    const meshes = group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh);
    expect(meshes).toHaveLength(3); // M13: near / mid / far LOD buckets
    let n = 0;
    for (const mesh of meshes) {
      const a = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count; i++) {
        const x = a[i * 16 + 12]!, y = a[i * 16 + 13]!, z = a[i * 16 + 14]!;
        n++;
        if (y < 0.01) expect(inWalkable(x, z), `${x},${z}`).toBe(false);
        const ang = Math.atan2(z - cz, x - cx);
        for (const m of mouths) expect(angDiff(ang, m.angle)).toBeGreaterThan(m.half - 0.01);
      }
    }
    expect(n).toBeGreaterThan(500);
    view.dispose();
  });

  it('scales with the quality tier (Low stays cheap) and adds one haze and one floater draw', () => {
    const count = (q: keyof typeof QUALITY_PRESETS) => {
      const group = new Group();
      const view = buildCavern(group, uniforms(), area, cavernWindows(area), QUALITY_PRESETS[q]);
      view.update(1);
      const villi = group.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh).reduce((s, m) => s + m.count, 0);
      const draws = group.children.length;
      view.dispose();
      return { villi, draws };
    };
    const low = count('low');
    const high = count('high');
    expect(low.villi).toBeLessThan(high.villi * 0.5);
    expect(high.draws).toBe(5); // three villus LOD buckets + haze + floaters
    const g = new Group();
    buildCavern(g, uniforms(), area, cavernWindows(area), QUALITY_PRESETS.low);
    expect(g.children.filter((c) => c instanceof Points)).toHaveLength(1);
  });

  it('cuts only wall triangles in front of the alcoves, never the floor', () => {
    const floor = new CircleGeometry(R + 1.4, 64);
    floor.rotateX(-Math.PI / 2);
    floor.translate(cx, 0, cz);
    const before = (mergeParts([{ geometry: floor, color: '#ffffff' }]) as BufferGeometry);
    const n0 = before.getAttribute('position').count;
    const after = cutWindows(before, area, cavernWindows(area));
    expect(after.getAttribute('position').count).toBe(n0);
  });
});
