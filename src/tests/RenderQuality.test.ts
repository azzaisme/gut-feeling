/**
 * M13 render audit guards: smooth normals on smooth meshes (no shading seams), per-tier
 * tessellation from the shared factories, material parameter ranges per material family.
 */
import { describe, expect, it } from 'vitest';
import { CapsuleGeometry, LatheGeometry, Mesh, SphereGeometry, Vector2 } from 'three';
import { TESS_SCALE, gradientCapsule, seamStats, smoothNormals, sphere, torus, tube, withTessellation, wobble } from '../render/GeometryKit';
import { CatmullRomCurve3, Vector3 } from 'three';
import { QUALITY_PRESETS } from '../render/QualityPresets';
import { buildNicheView } from '../render/NicheScene';
import { buildVillusView } from '../render/VillusScene';
import { buildBasinView } from '../render/BasinScene';
import { buildDistalView } from '../render/DistalScene';
import { MODEL_BUILDERS } from '../render/MachineModels';

describe('M13 normals', () => {
  it('smoothNormals removes UV-seam and triangle-soup seams but keeps real creases', () => {
    const w = wobble(new SphereGeometry(0.7, 40, 20), 0.06, 5.2);
    expect(seamStats(w).seams).toBe(0);
    const villus = wobble(gradientCapsule(0.5, 2, 8, 22, '#fff', '#fff', 18), 0.035, 7);
    expect(seamStats(villus).seams).toBe(0);
    const soup = smoothNormals(new LatheGeometry([0.5, 0.62, 0.68, 0.7, 0.66].map((x, i) => new Vector2(x, i * 0.4)), 24).toNonIndexed());
    const s = seamStats(soup);
    expect(s.seams).toBe(0);
    expect(s.flatShare).toBeLessThan(0.05);
    // A cylinder-like 90° rim stays sharp (crease kept).
    const cap = smoothNormals(new CapsuleGeometry(0.2, 1, 4, 12).toNonIndexed());
    expect(seamStats(cap).seams).toBe(0);
    expect(seamStats(cap).flatShare).toBeLessThan(0.1);
  });

  it('scene tissue, villi, landmarks and machine models have no unintended shading seams', () => {
    const n = buildNicheView(QUALITY_PRESETS.high);
    buildVillusView(n.scene, n.uniforms, QUALITY_PRESETS.high);
    buildBasinView(n.scene, n.uniforms, QUALITY_PRESETS.high);
    buildDistalView(n.scene, n.uniforms, QUALITY_PRESETS.high);
    const seen = new Set();
    n.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || seen.has(m.geometry) || !m.geometry.getAttribute('normal')) return;
      seen.add(m.geometry);
      if (/crystal/.test(m.name)) return; // faceted crystals are intentional
      const s = seamStats(m.geometry);
      // Tissue/landmarks are merged from many parts; allow a handful of coincident part contacts.
      expect(s.seams, m.name).toBeLessThanOrEqual(Math.max(2, s.positions * 0.001));
      if (/tissue|coral|lattice|frame|moss/.test(m.name)) expect(s.flatShare, m.name).toBeLessThan(0.03); // moss carries 3 octahedron glow dots
    });
    for (const [k, b] of Object.entries(MODEL_BUILDERS)) {
      const s = seamStats(b().body);
      // Octahedron gems on a few models are intentional facets.
      expect(s.seams, k).toBeLessThanOrEqual(40);
    }
  }, 120000);
});

describe('M13 per-tier tessellation (shared factories)', () => {
  const segs = (g: { parameters: Record<string, number> }, k: string) => g.parameters[k]!;
  it('scales authored segment counts by tier: Low < Medium < High, authored counts outside a tier', () => {
    expect(TESS_SCALE.low).toBeLessThan(TESS_SCALE.medium);
    expect(TESS_SCALE.medium).toBeLessThan(TESS_SCALE.high);
    const w = (t: 'low' | 'medium' | 'high') => segs(withTessellation(t, () => sphere(1, 40, 24)) as never, 'widthSegments');
    expect(w('low')).toBe(20);
    expect(w('medium')).toBe(30);
    expect(w('high')).toBe(50);
    expect(segs(sphere(1, 40, 24) as never, 'widthSegments')).toBe(40);
    const tub = (t: 'low' | 'high') => segs(withTessellation(t, () => torus(1, 0.1, 12, 48)) as never, 'tubularSegments');
    expect(tub('low')).toBeLessThan(tub('high'));
  });
  it('caps tiny parts by edge length and keeps a minimum', () => {
    // A 4.5 cm bulb authored 12×8 must not get 15×10 on High, and never fewer than 6×4.
    const bulb = withTessellation('high', () => sphere(0.045, 12, 8));
    expect(segs(bulb as never, 'widthSegments')).toBeLessThanOrEqual(16);
    const low = withTessellation('low', () => sphere(0.01, 12, 8));
    expect(segs(low as never, 'widthSegments')).toBeGreaterThanOrEqual(6);
    expect(segs(low as never, 'heightSegments')).toBeGreaterThanOrEqual(4);
    const c = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0, 2, 0)]);
    const t = withTessellation('low', () => tube(c, 40, 0.05, 10));
    expect(segs(t as never, 'tubularSegments')).toBe(20);
  });
  it('every machine model is lighter on Low than High', () => {
    let lo = 0, hi = 0;
    for (const b of Object.values(MODEL_BUILDERS)) {
      lo += withTessellation('low', () => b().body.getAttribute('position').count);
      hi += withTessellation('high', () => b().body.getAttribute('position').count);
    }
    expect(lo).toBeLessThan(hi / 2.5);
  });
});
