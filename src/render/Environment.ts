/**
 * M13 (RENDER_AUDIT F7): a small procedural environment for image-based lighting — no external
 * assets. A gradient cavern sphere (warm rose vault, deep red floor) with a few soft glowing
 * patches in the game's light colours (amber fermentation glow, teal streams, lavender haze) is
 * pre-filtered once into a PMREM at boot. Glass, wet tissue, jelly and the bronze tool then get real
 * fresnel reflections and roughness-correct highlights instead of fake white emissive glints.
 * Generated again after a WebGL context restore (render-target contents are lost).
 */
import { BackSide, BufferAttribute, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, SphereGeometry, type Texture, type WebGLRenderer } from 'three';

const HOTSPOTS: [number, number, number, number][] = [
  [-0.35, 0.75, 0.55, 9],
  [0.6, 0.55, 0.55, 6],
  [0.1, 0.85, -0.5, 7],
  [-0.75, 0.45, -0.3, 5],
];

export function buildCavernEnvironment(renderer: WebGLRenderer): { texture: Texture; dispose(): void } {
  const scene = new Scene();
  const geo = new SphereGeometry(50, 192, 96); // fine enough to hold the small light windows
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const top = new Color('#ffc4ae');
  const mid = new Color('#c25a6c');
  const low = new Color('#3c0e1e');
  const c = new Color();
  const patches: [number, number, number, Color, number][] = [
    // direction (x, y, z), colour, strength — warm key glow high in front, cool fills.
    [-0.3, 0.6, 0.75, new Color('#ffb060'), 2.2],
    [0.8, 0.2, -0.4, new Color('#64f0e4'), 0.9],
    [-0.7, 0.15, -0.6, new Color('#c8a0ff'), 0.7],
    [0.2, 0.9, -0.3, new Color('#ffe2c8'), 1.2],
  ];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / 50, y = pos.getY(i) / 50, z = pos.getZ(i) / 50;
    if (y >= 0) c.copy(mid).lerp(top, Math.pow(y, 0.7));
    else c.copy(mid).lerp(low, Math.pow(-y, 0.6));
    for (const [px, py, pz, pc, k] of patches) {
      const l = Math.hypot(px, py, pz);
      const d = (x * px + y * py + z * pz) / l;
      const w = Math.pow(Math.max(0, d), 24) * k;
      c.r += pc.r * w;
      c.g += pc.g * w;
      c.b += pc.b * w;
    }
    // Overall radiance ×0.55: the env replaces part of the hemisphere fill, it must not add light.
    c.multiplyScalar(0.55);
    // Gloop: a few small, very bright "light windows" (tight specular sources). Their irradiance is
    // tiny (small solid angle), but the wet clearcoat reflects them as crisp glints on every slick
    // surface — the main visual cue of gloop.
    for (const [px, py, pz, k] of HOTSPOTS) {
      const l = Math.hypot(px, py, pz);
      const d = (x * px + y * py + z * pz) / l;
      const w = Math.pow(Math.max(0, d), 900) * k;
      c.r += w;
      c.g += w * 0.96;
      c.b += w * 0.9;
    }
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new BufferAttribute(col, 3));
  const mat = new MeshBasicMaterial({ vertexColors: true, side: BackSide, toneMapped: false, fog: false });
  scene.add(new Mesh(geo, mat));
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.02, 0.1, 100);
  pmrem.dispose();
  geo.dispose();
  mat.dispose();
  return { texture: rt.texture, dispose: () => rt.dispose() };
}
