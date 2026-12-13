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

describe('M13 material families (PBR ranges)', async () => {
  const M = await import('../render/Materials');
  const u = () => ({ time: { value: 0 }, heal: { value: 0 } });
  it('organic families are dielectric; only metal is metallic; glass is glossy, flesh is not', () => {
    const F = M.FAMILY;
    for (const k of ['flesh', 'frame', 'glass', 'jelly'] as const) expect(F[k].metalness).toBe(0);
    expect(F.metal.metalness).toBeGreaterThanOrEqual(0.8);
    expect(F.flesh.roughness).toBeGreaterThanOrEqual(0.45);
    expect(F.frame.roughness).toBeLessThan(F.flesh.roughness);
    expect(F.glass.roughness).toBeLessThanOrEqual(0.15);
    expect(F.metal.roughness).toBeGreaterThan(0.2);
  });
  it('shared materials stay in range and IBL strength is per family (tissue none)', () => {
    const body = M.machineBodyMaterial(u());
    const glass = M.machineSacMaterial(u());
    const jelly = M.microbeMaterial(u(), 0.1);
    const tissue = M.tissueMaterial(u());
    expect(body.metalness).toBe(0);
    expect(body.roughness).toBeGreaterThanOrEqual(0.45);
    expect(glass.roughness).toBeLessThanOrEqual(0.15);
    expect(tissue.envMapIntensity).toBe(0);
    for (const m of [body, glass, jelly]) {
      expect(m.envMapIntensity).toBeGreaterThan(0);
      expect(m.envMapIntensity).toBeLessThanOrEqual(1);
      expect(m.emissiveIntensity).toBeLessThanOrEqual(1);
    }
    expect(glass.envMapIntensity).toBeGreaterThan(body.envMapIntensity);
  });
  it('the held tool carries metal parts (aGlow ≥ 4) and organic parts', async () => {
    const { ToolViewModel } = await import('../render/ToolViewModel');
    const { PerspectiveCamera, Mesh } = await import('three');
    const vm = new ToolViewModel(new PerspectiveCamera(), u());
    let metal = 0, organic = 0;
    vm.group.traverse((o) => {
      const g = (o as InstanceType<typeof Mesh>).geometry?.getAttribute('aGlow');
      if (!g) return;
      for (let i = 0; i < g.count; i++) (g.getX(i) >= 3.5 ? metal++ : organic++);
    });
    expect(metal).toBeGreaterThan(100);
    expect(organic).toBeGreaterThan(100);
  });
});

describe('M13 first-launch tier and DPR policy', async () => {
  const { tierForGpu, QUALITY_PRESETS: P, effectivePixelRatio } = await import('../render/QualityPresets');
  const { SettingsStore, defaultSettings, SETTINGS_KEY } = await import('../app/Settings');
  it('picks Low for software, Medium for integrated, High for discrete GPUs', () => {
    expect(tierForGpu('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe('low');
    expect(tierForGpu('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe('low');
    expect(tierForGpu('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('medium');
    expect(tierForGpu('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('medium');
    expect(tierForGpu('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('medium');
    expect(tierForGpu('Apple M2')).toBe('medium');
    expect(tierForGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('high');
    expect(tierForGpu('ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('high');
    expect(tierForGpu('unknown')).toBe('medium');
    expect(tierForGpu(null)).toBe('medium');
  });
  it('applies and persists the detected tier only on first launch; a stored choice wins', () => {
    const mem = new Map<string, string>();
    const kv = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const a = new SettingsStore(kv, defaultSettings(false));
    a.setDetectedQuality('high');
    expect(a.get().quality).toBe('high');
    expect(JSON.parse(mem.get(SETTINGS_KEY)!).quality).toBe('high');
    a.update({ quality: 'low' });
    const b = new SettingsStore(kv, defaultSettings(false));
    b.setDetectedQuality('high');
    expect(b.get().quality).toBe('low');
    b.reset();
    expect(b.get().quality).toBe('high');
  });
  it('High renders at native DPR up to 2 (no upscale blur on a 2× display); Low stays at 1', () => {
    expect(effectivePixelRatio(P.high, 2, 1440, 900)).toBe(2);
    expect(effectivePixelRatio(P.low, 2, 1440, 900)).toBe(1);
    expect(effectivePixelRatio(P.high, 1, 1920, 1080)).toBe(1);
  });
});

describe('M13 baked AO', async () => {
  const { mergeParts, sphere: sph } = await import('../render/GeometryKit');
  it('darkens vertices near the floor and between parts, leaves open tops lit', () => {
    const parts = () => [
      { geometry: sph(0.5, 24, 16), color: '#ffffff', position: [0, 0.5, 0] as [number, number, number] },
      { geometry: sph(0.3, 16, 12), color: '#ffffff', position: [0.75, 0.3, 0] as [number, number, number] },
    ];
    const plain = mergeParts(parts());
    const ao = mergeParts(parts(), { ao: {} });
    const pos = ao.getAttribute('position');
    const c0 = plain.getAttribute('color');
    const c1 = ao.getAttribute('color');
    let bottom = 1, top = 0, between = 1;
    for (let i = 0; i < pos.count; i++) {
      const k = c1.getX(i) / c0.getX(i);
      expect(k).toBeGreaterThan(0.3);
      expect(k).toBeLessThanOrEqual(1);
      if (pos.getY(i) < 0.05) bottom = Math.min(bottom, k);
      if (pos.getY(i) > 0.98) top = Math.max(top, k);
      if (Math.abs(pos.getX(i) - 0.5) < 0.04 && pos.getY(i) > 0.3 && pos.getY(i) < 0.6) between = Math.min(between, k);
    }
    expect(bottom).toBeLessThan(0.8);
    expect(between).toBeLessThan(0.9);
    expect(top).toBeGreaterThan(0.95);
  });
});

describe('Mucus mass (owner: covered in mucus, like the reference)', async () => {
  const { MODEL_BUILDERS: MB } = await import('../render/MachineModels');
  it('every machine model carries real mucus geometry (pours/drips/collar in the mucus aGlow band) reaching the floor', () => {
    for (const [k, b] of Object.entries(MB)) {
      const body = b().body;
      body.computeBoundingBox();
      if (body.boundingBox!.max.y < 0.3) continue; // flat floor fittings (drains): nothing to pour from
      const glow = body.getAttribute('aGlow');
      const pos = body.getAttribute('position');
      let mucus = 0, onFloor = 0;
      for (let i = 0; i < glow.count; i++) {
        if (glow.getX(i) < 5.5) continue;
        mucus++;
        if (pos.getY(i) < 0.06) onFloor++;
      }
      expect(mucus, k).toBeGreaterThan(300);
      expect(onFloor, k).toBeGreaterThan(20);
    }
  });
});
