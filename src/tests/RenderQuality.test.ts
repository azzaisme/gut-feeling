/**
 * M13 render audit guards: smooth normals on smooth meshes (no shading seams), per-tier
 * tessellation from the shared factories, material parameter ranges per material family.
 */
import { describe, expect, it } from 'vitest';
import { CapsuleGeometry, LatheGeometry, Mesh, SphereGeometry, Vector2 } from 'three';
import { gradientCapsule, seamStats, smoothNormals, wobble } from '../render/GeometryKit';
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
      if (/tissue|coral|lattice|frame|moss/.test(m.name)) expect(s.flatShare, m.name).toBeLessThan(0.02);
    });
    for (const [k, b] of Object.entries(MODEL_BUILDERS)) {
      const s = seamStats(b().body);
      // Octahedron gems on a few models are intentional facets.
      expect(s.seams, k).toBeLessThanOrEqual(40);
    }
  }, 120000);
});
