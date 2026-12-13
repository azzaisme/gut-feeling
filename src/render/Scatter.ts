/**
 * Ground scatter and luminous streams (M9 art pass, spec §12.1 "lush alien ecology"):
 * - glowing bulb sprouts on moss tufts and violet crystal clusters, two InstancedMeshes per region
 *   drawn with the shared machine-body program (no new shader program, +2 draws per drawn region);
 *   density follows the quality tier and the region's healing (sparse and dim while damaged, lush
 *   and glowing when healed — gameplay feedback), placed only in the wall band outside paths/pads;
 * - shallow cyan streams: flat ribbons merged into the region's tissue mesh (zero extra draws),
 *   marked by a negative aGlow that the tissue shader turns into flowing luminous water.
 * Purely decorative: no collision, never on build pads or walkways.
 */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, Matrix4, TubeGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Object3D, OctahedronGeometry, Sphere, Vector3, type Group, type Material } from 'three';
import { FRAME } from './MachineModels';
import { Random } from '../sim/Random';
import { LOD_VIEW, REPACK_TURN_COS, inLodCone } from './LodView';
import { MUCUS_DRIP, MUCUS_GLOW, mound, mushroomCap, teardrop, withTessellation, mergeParts, wobble, type Part, smoothNormals, cylinder } from './GeometryKit';
import { machineBodyMaterial, type SharedUniforms } from './Materials';
import type { QualityPreset } from './QualityPresets';

export interface ScatterArea {
  /** Region name (mesh names / seed). */
  readonly name: string;
  readonly cx: number;
  readonly cz: number;
  /** Wall radius; scatter lives in the band [R − band, R − 1.2]. */
  readonly R: number;
  readonly band?: number;
  /** True where nothing may be scattered (paths, pads, sockets, mouths). */
  readonly blocked: (x: number, z: number) => boolean;
  readonly tufts: number;
  readonly crystals: number;
  /**
   * M11 mid-ground: floor dressing between machines and paths (anywhere inside the hall, not only
   * the wall band), kept off a finer `blocked` test (pads, ramps, paths, sockets, pockets,
   * landmarks). Counts at detail 1, fully healed.
   */
  readonly floor?: { readonly blocked: (x: number, z: number) => boolean; readonly moss: number; readonly sprouts: number; readonly mushrooms: number; readonly pebbles: number; readonly tufts?: number; readonly crystals?: number };
}

/** Moss carpet: a low, lumpy green mat with a few glowing dots (≈ 200 triangles). */
function mossGeometry(): BufferGeometry {
  // M13: a grown cushion (lathe mound with a rolled edge) instead of a sphere squashed to 20 %.
  const parts: Part[] = [{ geometry: mound(0.91, 0.1, { rz: 0.7, bump: 0.025, freq: 5.2, segments: 40 }), color: '#6a8e46', color2: '#4a7240', glow: 0.08 }];
  const bumps: [number, number, number][] = [[0.42, 0.18, 0.22], [-0.48, -0.22, 0.2], [0.08, -0.4, 0.18], [-0.18, 0.38, 0.19], [0.78, -0.12, 0.15], [-0.75, 0.1, 0.14], [0.25, 0.45, 0.13], [-0.05, 0.02, 0.24]];
  for (const [x, z, r] of bumps) parts.push({ geometry: mound(r, r * 0.62, { bump: r * 0.1, freq: 14, seed: x * 7, segments: 16 }), color: '#94b856', color2: '#628c46', glow: 0.08, position: [x, 0.07, z] });
  for (const [x, z, c] of [[0.3, -0.1, '#8ff8ff'], [-0.35, 0.15, '#d8ff8a'], [0.6, 0.35, '#ffb8f0']] as const) parts.push({ geometry: new OctahedronGeometry(0.05, 0), color: c, glow: 1, position: [x, 0.16, z] });
  return mergeParts(parts, { ao: { strength: 0.4 }, goop: 0.12 });
}

/** Mucus slick: a thin translucent jelly sheet with a lobed, rolled edge and a few thicker blobs. */
function slimeSheetGeometry(): BufferGeometry {
  const g = mound(1, 0.06, { edge: 1.8, bump: 0.012, freq: 4, segments: 40 });
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.22 * Math.sin(a * 3 + 0.4) + 0.12 * Math.sin(a * 5 + 1.9) + 0.06 * Math.sin(a * 11);
    pos.setXYZ(i, x * k * 1.3, pos.getY(i), z * k);
  }
  smoothNormals(g);
  const parts: Part[] = [{ geometry: g, color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW }];
  for (const [x, z, r] of [[0.35, 0.2, 0.16], [-0.5, -0.1, 0.12], [0.1, -0.45, 0.1]] as const) parts.push({ geometry: mound(r, r * 0.7, { segments: 16 }), color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW, position: [x, 0.03, z] });
  return mergeParts(parts);
}

/** Glowing bulb sprouts: five thin stalks of different heights with luminous bulbs (≈ 110 triangles). */
function sproutGeometry(): BufferGeometry {
  const parts: Part[] = [];
  const stalks: [number, number, number, string][] = [[0, 0.95, 0, '#38e8ff'], [0.16, 0.7, 0.1, '#ff7ad8'], [-0.14, 0.62, 0.12, '#a8ff4a'], [0.08, 0.5, -0.16, '#38e8ff'], [-0.18, 0.42, -0.1, '#ffb050']];
  for (const [x, h, z, c] of stalks) {
    parts.push({ geometry: cylinder(0.012, 0.022, h, 8, 1), color: '#d8f2c8', glow: 0.15, position: [x, h / 2, z], rotation: [z * 0.5, 0, -x * 0.5] });
    parts.push({ geometry: teardrop(0.048, 0.13, 12), color: c, glow: 0.6, position: [x * (1 + h * 0.5), h - 0.03, z * (1 + h * 0.5)] });
  }
  return mergeParts(parts, { ao: { strength: 0.4 }, goop: 0.12 });
}

/** Small glowing mushrooms (three caps on pale stems, ≈ 130 triangles). */
function mushroomGeometry(): BufferGeometry {
  const parts: Part[] = [];
  const caps: [number, number, number, number, string][] = [[0, 0, 0.32, 0.16, '#ff9ec8'], [0.2, 0.12, 0.22, 0.11, '#ffc0a0'], [-0.16, 0.1, 0.17, 0.09, '#b8a0ff']];
  for (const [x, z, h, r, c] of caps) {
    parts.push({ geometry: cylinder(r * 0.22, r * 0.3, h, 10, 1), color: '#fff0e4', glow: 0.2, position: [x, h / 2, z] });
    parts.push({ geometry: mushroomCap(r, r * 0.72, 18), color: c, color2: '#ffffff', glow: 0.75, position: [x, h - r * 0.1, z] });
  }
  return mergeParts(parts, { ao: { strength: 0.4 }, goop: 0.12 });
}

/** Pebble cells: a cluster of glossy rounded cells (organic-frame look, ≈ 450 triangles). */
function pebbleGeometry(): BufferGeometry {
  const parts: Part[] = [];
  const cells: [number, number, number, string][] = [[0, 0, 0.26, '#f4d0b8'], [0.36, 0.1, 0.2, '#f0b8b0'], [-0.3, 0.16, 0.22, '#f8dcc4'], [0.1, -0.34, 0.18, '#eec0b8'], [-0.18, -0.26, 0.15, '#f6e0cc'], [0.42, -0.26, 0.13, '#e8b0a8'], [-0.46, -0.08, 0.12, '#f0c8b8']];
  for (const [x, z, r, c] of cells) parts.push({ geometry: mound(r, r * 0.95, { edge: 1.4, bump: r * 0.05, freq: 9, seed: z * 5, segments: 18 }), color: c, glow: FRAME + 0.06, position: [x, 0, z] });
  return mergeParts(parts, { ao: { strength: 0.4 }, goop: 0.12 });
}

/**
 * Small shallow glowing pools on the floor (M11 mid-ground): fan discs merged into the tissue mesh
 * and drawn by the tissue's luminous-stream branch (aGlow −2 centre, −3 rim). Off `blocked`.
 */
export function poolParts(name: string, cx: number, cz: number, R: number, blocked: (x: number, z: number) => boolean, n: number): Part[] {
  const rng = new Random(`pools-${name}`);
  const parts: Part[] = [];
  let guard = 0;
  while (parts.length < n && guard++ < n * 80) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * (R - 3);
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    const rad = rng.range(0.7, 1.5);
    if (blocked(x, z) || blocked(x + rad, z) || blocked(x - rad, z) || blocked(x, z + rad) || blocked(x, z - rad)) continue;
    const seg = 14;
    const pos: number[] = [];
    const glow: number[] = [];
    const rim = (k: number): [number, number] => {
      const t = (k / seg) * Math.PI * 2;
      const w = rad * (1 + 0.22 * Math.sin(t * 3 + a) + 0.1 * Math.sin(t * 5 + r));
      return [x + Math.cos(t) * w * 1.3, z + Math.sin(t) * w];
    };
    for (let k = 0; k < seg; k++) {
      const [x0, z0] = rim(k);
      const [x1, z1] = rim(k + 1);
      pos.push(x, 0.04, z, x1, 0.04, z1, x0, 0.04, z0);
      glow.push(-2, -3, -3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aGlow', new BufferAttribute(new Float32Array(glow), 1));
    smoothNormals(g);
    parts.push({ geometry: g, color: '#ffffff' });
  }
  return parts;
}

/** Fine keep-clear test for floor dressing: rectangles (+margin), discs and wall mouths. */
export function decorBlocked(cx: number, cz: number, rects: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[], discs: readonly { x: number; z: number; r: number }[], mouths: readonly { angle: number; half: number }[], margin = 0.6): (x: number, z: number) => boolean {
  const base = regionBlocked(cx, cz, rects, mouths, margin);
  return (x, z) => base(x, z) || discs.some((d) => (d.x - x) ** 2 + (d.z - z) ** 2 < d.r * d.r);
}

/** Moss tuft with three glowing bulb sprouts (≈ 230 triangles). */
function tuftGeometry(): BufferGeometry {
  const parts: Part[] = [
    // M11: smooth (indexed) spheres — the faceted icosahedra read as flat green slabs up close.
    { geometry: mound(0.52, 0.26, { rz: 0.42, bump: 0.04, freq: 7, segments: 28 }), color: '#74ac50', color2: '#4f8a46', glow: 0.1 },
    { geometry: mound(0.3, 0.19, { bump: 0.03, freq: 8, seed: 2, segments: 22 }), color: '#98c458', color2: '#64984a', glow: 0.1, position: [0.42, 0, 0.18] },
  ];
  const bulbs: [number, number, number, string][] = [
    [-0.15, 0.62, 0.05, '#7ff6ff'],
    [0.22, 0.48, -0.12, '#ffb0f0'],
    [0.5, 0.36, 0.25, '#c8ff8a'],
  ];
  for (const [x, h, z, c] of bulbs) {
    parts.push({ geometry: cylinder(0.018, 0.028, h, 8, 1), color: '#cfeec0', position: [x, h / 2, z] });
    parts.push({ geometry: new OctahedronGeometry(0.075, 1), color: c, glow: 1, position: [x, h + 0.04, z], scale: [1, 1.2, 1] });
  }
  return mergeParts(parts, { ao: { strength: 0.4 }, goop: 0.12 });
}

/** Violet crystal cluster (≈ 50 triangles). */
function crystalGeometry(): BufferGeometry {
  const parts: Part[] = [];
  const shards: [number, number, number, number, number][] = [
    [0, 0, 0.9, 0, 0],
    [0.18, 0.08, 0.6, 0.4, 0.3],
    [-0.16, 0.1, 0.55, -0.35, -0.2],
    [0.05, -0.18, 0.5, 0.15, -0.45],
    [-0.08, -0.14, 0.38, -0.2, 0.5],
  ];
  for (const [x, z, h, rx, rz] of shards) {
    parts.push({ geometry: new OctahedronGeometry(0.12, 0), color: '#c9a0ff', color2: '#8a5cf0', glow: 0.85, position: [x, h * 0.42, z], rotation: [rx, 0, rz], scale: [1, h / 0.24, 1] });
  }
  parts.push({ geometry: wobble(new IcosahedronGeometry(0.28, 0), 0.03, 6), color: '#7a4a8a', position: [0, 0.02, 0], scale: [1.2, 0.35, 1.2] });
  return mergeParts(parts, { ao: { strength: 0.4 }, goop: 0.12 });
}

interface Layer {
  /** Near bucket (full geometry) and, on Medium/High, a far bucket (Low-tier tessellation). */
  mesh: InstancedMesh;
  far: InstancedMesh | null;
  anim: InstancedBufferAttribute;
  animFar: InstancedBufferAttribute | null;
  total: number;
  /** Per spot: placement matrix, colour and phase (re-packed into the buckets on partition). */
  mats: Matrix4[];
  cols: Color[];
  phase: Float32Array;
  /** Tiny layers are culled beyond the tier's draw distance; the rest switch to the far LOD. */
  small: boolean;
}

export interface ScatterView {
  /** Per frame (cheap: count and a glow write only when healing moved). */
  update(heal: number): void;
  /** M13 LOD: re-bucket instances around the camera (call when it moved a couple of metres). */
  setCamera(p: Vector3): void;
  applyQuality(p: QualityPreset): void;
  primeForWarmup(on: boolean): void;
  dispose(): void;
}

function sample(area: ScatterArea, rng: Random, n: number, minGap: number, taken: { x: number; z: number }[], floor?: (x: number, z: number) => boolean): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const band = area.band ?? 7;
  let guard = 0;
  while (out.length < n && guard++ < n * 60) {
    const a = rng.range(0, Math.PI * 2);
    // Wall band, or (M11 floor dressing) anywhere in the hall, uniform by area.
    const r = floor ? Math.sqrt(rng.next()) * (area.R - 1.6) : area.R - rng.range(1.2, band);
    const x = area.cx + Math.cos(a) * r;
    const z = area.cz + Math.sin(a) * r;
    if (floor ? floor(x, z) : area.blocked(x, z)) continue;
    if (taken.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < minGap * minGap)) continue;
    const p = { x, z };
    out.push(p);
    taken.push(p);
  }
  return out;
}

export function buildScatter(group: Group, uniforms: SharedUniforms, area: ScatterArea, preset: QualityPreset): ScatterView {
  const rng = new Random(`scatter-${area.name}`);
  const mat: Material = machineBodyMaterial(uniforms);
  const taken: { x: number; z: number }[] = [];
  const dummy = new Object3D();
  const col = new Color();
  type Kind = 'tuft' | 'crystal' | 'moss' | 'sprout' | 'mushroom' | 'pebble' | 'slime';
  const SCALE: Record<Kind, [number, number]> = { tuft: [1.4, 2.5], crystal: [1.2, 2.3], moss: [0.8, 1.6], sprout: [0.7, 1.25], mushroom: [0.9, 1.8], pebble: [0.8, 1.6], slime: [1.2, 2.6] };
  const HUE: Record<Kind, [number, number]> = { tuft: [0.2, 0.42], crystal: [0.72, 0.84], moss: [0.22, 0.4], sprout: [0.3, 0.55], mushroom: [0.85, 1.05], pebble: [0.02, 0.08], slime: [0.1, 0.14] };
  /** Build a layer from its geometry builder: near = current tessellation, far = Low tier. */
  const make = (build: () => BufferGeometry, spots: { x: number; z: number }[], kind: Kind, material: Material = mat): Layer => {
    const n = Math.max(1, spots.length);
    const inst = (geo: BufferGeometry, suffix: string) => {
      const anim = new InstancedBufferAttribute(new Float32Array(n * 4), 4);
      geo.setAttribute('aAnim', anim);
      const mesh = new InstancedMesh(geo, material, n);
      mesh.name = `${area.name}-scatter-${kind}${suffix}`;
      mesh.matrixAutoUpdate = false;
      mesh.boundingSphere = new Sphere(new Vector3(area.cx, 1, area.cz), area.R + 2);
      mesh.count = 0;
      // Instance colours exist from the start so the warm-up compiles the same program play uses.
      mesh.setColorAt(0, _white);
      group.add(mesh);
      return { mesh, anim };
    };
    const near = inst(build(), '');
    const farGeo = preset.level === 'low' ? null : withTessellation('low', build);
    const far = farGeo ? inst(farGeo, '-far') : null;
    const mats: Matrix4[] = [];
    const cols: Color[] = [];
    const phase = new Float32Array(n);
    spots.forEach((p, i) => {
      // M12: every instance differs — a skewed size distribution (many small, few large), separate
      // width/height/depth stretch, a slight lean and a stronger tint/brightness spread — so the
      // layers read as grown, not stamped.
      const u = rng.next();
      const s = SCALE[kind][0] + (SCALE[kind][1] - SCALE[kind][0]) * u * u;
      const sy = s * rng.range(0.72, 1.3);
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(rng.range(-0.12, 0.12), rng.range(0, Math.PI * 2), rng.range(-0.12, 0.12));
      dummy.scale.set(s * rng.range(0.8, 1.2), sy, s * rng.range(0.8, 1.2));
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());
      // Hue variety: tufts mint↔lime, crystals violet↔orchid; floor layers keep their authored
      // vertex colours with a visible hue/brightness spread.
      col.setHSL(rng.range(HUE[kind][0], HUE[kind][1]) % 1, rng.range(0.3, 0.6), rng.range(0.7, 1));
      cols.push(col.clone().lerp(_white, kind === 'tuft' || kind === 'crystal' ? 0.45 : 0.62));
      phase[i] = rng.range(0, 6.28);
    });
    // Placement written once up front (count 0 until healing shows the layer); partition re-packs.
    mats.forEach((m, i) => {
      near.mesh.setMatrixAt(i, m);
      near.mesh.setColorAt(i, cols[i]!);
    });
    return { mesh: near.mesh, anim: near.anim, far: far?.mesh ?? null, animFar: far?.anim ?? null, total: spots.length, mats, cols, phase, small: kind === 'sprout' || kind === 'mushroom' };
  };
  // Crystals first (they like the wall foot), tufts fill the band.
  const crystalSpots = sample(area, rng, area.crystals, 2.2, taken);
  const tuftSpots = sample(area, rng, area.tufts, 1.5, taken);
  const f = area.floor;
  // M11 mid-ground: extra tufts/crystals and the new floor layers between machines and paths.
  if (f) {
    crystalSpots.push(...sample(area, rng, f.crystals ?? 0, 2.0, taken, f.blocked));
    tuftSpots.push(...sample(area, rng, f.tufts ?? 0, 1.4, taken, f.blocked));
  }
  const crystals = make(crystalGeometry, crystalSpots, 'crystal');
  const tufts = make(tuftGeometry, tuftSpots, 'tuft');
  const layers: Layer[] = [tufts, crystals];
  /** Floor layers hidden on Low (min detail) — moss carpets stay (one cheap draw). */
  const extra: { layer: Layer; minDetail: number }[] = [];
  if (f) {
    const moss = make(mossGeometry, sample(area, rng, f.moss, 1.6, taken, f.blocked), 'moss');
    const sprouts = make(sproutGeometry, sample(area, rng, f.sprouts, 0.9, taken, f.blocked), 'sprout');
    const mushrooms = make(mushroomGeometry, sample(area, rng, f.mushrooms, 1.1, taken, f.blocked), 'mushroom');
    const pebbles = make(pebbleGeometry, sample(area, rng, f.pebbles, 1.3, taken, f.blocked), 'pebble');
    // Mucus slicks (owner: "things need to be covered in mucus", like the reference): translucent
    // pearly goo slicks pooled across the floor between machines and paths (mucus family, +1 draw).
    const slime = make(slimeSheetGeometry, sample(area, rng, Math.round(f.moss * 1.3), 2.2, taken, f.blocked), 'slime');
    layers.push(moss, sprouts, mushrooms, pebbles, slime);
    extra.push({ layer: sprouts, minDetail: 0.5 }, { layer: mushrooms, minDetail: 0.5 }, { layer: pebbles, minDetail: 0.5 });
  }
  let detail = preset.detail;
  let level = preset.level;
  let lastHeal = -1;
  let heal = 0;
  let priming = false;
  const cam = new Vector3(area.cx, 0, area.cz);
  const lastDir = new Vector3();
  /** M13 LOD distances per tier: near bucket radius, draw distance of tiny layers (m). */
  const LOD = { low: { near: 0, cull: 22 }, medium: { near: 14, cull: 32 }, high: { near: 22, cull: 46 } } as const;
  const partition = () => {
    const lod = LOD[level];
    for (const l of layers) {
      // Sparse while damaged → lush when healed; the quality tier scales the whole layer. The
      // eligible set is a stable prefix of the spots, so healing grows, never reshuffles.
      const off = extra.some((e) => e.layer === l && detail < e.minDetail);
      const n = off ? 0 : Math.round(l.total * Math.max(0.3, detail) * (0.3 + 0.7 * heal));
      let a = 0;
      let b = 0;
      for (let i = 0; i < n; i++) {
        const m = l.mats[i]!.elements;
        const d2 = (m[12]! - cam.x) ** 2 + (m[14]! - cam.z) ** 2;
        if (l.small && d2 > lod.cull * lod.cull) continue;
        if (!inLodCone(cam.x, cam.z, m[12]!, m[14]!, d2)) continue;
        const toFar = l.far !== null && d2 > lod.near * lod.near;
        const mesh = toFar ? l.far! : l.mesh;
        const anim = toFar ? l.animFar! : l.anim;
        const k = toFar ? b++ : a++;
        mesh.setMatrixAt(k, l.mats[i]!);
        mesh.setColorAt(k, l.cols[i]!);
        // Glow follows health (aAnim.y = activity in the shared body shader).
        anim.setXYZW(k, l.phase[i]!, 0.1 + 0.9 * heal, 1, 0);
      }
      for (const [mesh, anim, c] of [[l.mesh, l.anim, a], [l.far, l.animFar, b]] as const) {
        if (!mesh || !anim) continue;
        mesh.count = c;
        mesh.visible = c > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        anim.needsUpdate = true;
      }
    }
  };
  return {
    update(h) {
      if (priming) return;
      if (Math.abs(h - lastHeal) < 0.03) return;
      lastHeal = h;
      heal = h;
      partition();
    },
    setCamera(p) {
      if (priming) return;
      const turned = lastDir.dot(LOD_VIEW.dir) < REPACK_TURN_COS || (lastDir.lengthSq() === 0) !== (LOD_VIEW.dir.lengthSq() === 0);
      if ((p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 < 4 && !turned) return;
      cam.set(p.x, 0, p.z);
      lastDir.copy(LOD_VIEW.dir);
      partition();
    },
    applyQuality(p) {
      detail = p.detail;
      // The far bucket exists only when built on Medium/High; on Low everything is "near".
      level = p.level;
      lastHeal = -1;
    },
    primeForWarmup(on) {
      priming = on;
      if (on) for (const l of layers) for (const m of [l.mesh, l.far]) {
        if (!m) continue;
        m.count = Math.min(1, l.total);
        m.visible = l.total > 0;
      }
      else lastHeal = -1;
    },
    dispose() {
      for (const l of layers) for (const m of [l.mesh, l.far]) {
        if (!m) continue;
        m.geometry.dispose();
        m.dispose();
        m.removeFromParent();
      }
      mat.dispose();
    },
  };
}
const _white = new Color(1, 1, 1);

/**
 * A meandering stream ribbon in the wall band of a round region: arcs between `a0` and `a1`
 * (radians), broken wherever `blocked` is true. Returns tissue parts (aGlow −2 centre, −3 edges).
 */
export function streamParts(cx: number, cz: number, radius: number, arcs: readonly [number, number][], blocked: (x: number, z: number) => boolean, width = 1.3, y = 0.045, banks = false): Part[] {
  const parts: Part[] = [];
  for (const [a0, a1] of arcs) {
    const steps = Math.max(4, Math.ceil((Math.abs(a1 - a0) * radius) / 0.7));
    let run: Vector3[] = [];
    const flush = () => {
      if (run.length >= 3) {
        parts.push({ geometry: ribbon(run, width, y), color: '#ffffff' });
        // M12: raised, rounded fleshy banks on both sides of the channel (merged tissue, 0 draws).
        if (banks && run.length >= 4) for (const sgn of [-1, 1]) parts.push({ geometry: bank(run, width, sgn), color: '#f09aa0', color2: '#d06a7a', glow: 0.04 });
      }
      run = [];
    };
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const r = radius + Math.sin(a * 5.3) * 0.9 + Math.sin(a * 11.7 + 1.3) * 0.35;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (blocked(x, z)) flush();
      else run.push(new Vector3(x, y, z));
    }
    flush();
  }
  return parts;
}

/**
 * M12: a soft, rounded, half-sunk flesh rim along one side of a channel (a flattened tube following
 * the ribbon's edge, thicker in the middle of the run, tapering into the floor at both ends).
 */
function bank(pts: Vector3[], width: number, sgn: number): BufferGeometry {
  const side = new Vector3();
  const off: Vector3[] = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    side.set(-(b.z - a.z), 0, b.x - a.x).normalize();
    const t = i / (pts.length - 1);
    const w = (width / 2) * Math.min(1, Math.sin(t * Math.PI) * 2.5 + 0.15) + 0.2;
    return new Vector3(p.x + side.x * w * sgn, 0, p.z + side.z * w * sgn);
  });
  const curve = new CatmullRomCurve3(off);
  const segs = Math.max(4, pts.length * 2);
  const radial = 8;
  const g = new TubeGeometry(curve, segs, 0.26, radial, false);
  const pos = g.getAttribute('position');
  const c = new Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, c);
    const k = Math.min(1, Math.sin(t * Math.PI) * 3);
    for (let j = 0; j <= radial; j++) {
      const v = i * (radial + 1) + j;
      const x = c.x + (pos.getX(v) - c.x) * (0.6 + 0.4 * k);
      const z = c.z + (pos.getZ(v) - c.z) * (0.6 + 0.4 * k);
      // Flatten into a low, rounded lip whose crown sits ~0.14 m above the floor.
      const yy = pos.getY(v) * 0.55 * k - 0.01;
      pos.setXYZ(v, x, yy, z);
    }
  }
  smoothNormals(g);
  return g;
}

/** Flat ribbon along a polyline: 3 vertices across (edge, centre, edge) for soft glowing edges. */
function ribbon(pts: Vector3[], width: number, y: number): BufferGeometry {
  const pos: number[] = [];
  const glow: number[] = [];
  const side = new Vector3();
  const across = (i: number): [Vector3, Vector3, Vector3] => {
    const p = pts[i]!;
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    side.set(-(b.z - a.z), 0, b.x - a.x).normalize();
    // Taper at both ends.
    const t = i / (pts.length - 1);
    const w = (width / 2) * Math.min(1, Math.sin(t * Math.PI) * 2.5 + 0.15) * (0.85 + 0.15 * Math.sin(i * 0.9));
    return [new Vector3(p.x - side.x * w, y, p.z - side.z * w), new Vector3(p.x, y, p.z), new Vector3(p.x + side.x * w, y, p.z + side.z * w)];
  };
  const G = [-3, -2, -3];
  for (let i = 0; i < pts.length - 1; i++) {
    const A = across(i);
    const B = across(i + 1);
    for (let k = 0; k < 2; k++) {
      const quad: [Vector3, number][] = [
        [A[k]!, G[k]!], [B[k]!, G[k]!], [A[k + 1]!, G[k + 1]!],
        [A[k + 1]!, G[k + 1]!], [B[k]!, G[k]!], [B[k + 1]!, G[k + 1]!],
      ];
      // Wind so the face points up (+y).
      for (const [v, gl] of quad) {
        pos.push(v.x, v.y, v.z);
        glow.push(gl);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aGlow', new BufferAttribute(new Float32Array(glow), 1));
  smoothNormals(g);
  // Make sure normals face up whatever the winding came out as.
  const nor = g.getAttribute('normal');
  let flip = false;
  for (let i = 0; i < nor.count; i++) if (nor.getY(i) < 0) flip = true;
  if (flip) {
    const p = g.getAttribute('position') as BufferAttribute;
    const gl = g.getAttribute('aGlow') as BufferAttribute;
    for (let i = 0; i < p.count; i += 3) {
      for (const a of [p, gl]) {
        for (let k = 0; k < a.itemSize; k++) {
          const t = a.getComponent(i + 1, k);
          a.setComponent(i + 1, k, a.getComponent(i + 2, k));
          a.setComponent(i + 2, k, t);
        }
      }
    }
    smoothNormals(g);
  }
  return g;
}



/** Blocked test for a round region: clearance rectangles (+margin) and wall mouths (angle ± half). */
export function regionBlocked(cx: number, cz: number, rects: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[], mouths: readonly { angle: number; half: number }[], margin = 0.9): (x: number, z: number) => boolean {
  return (x, z) => {
    if (rects.some((r) => x > r.minX - margin && x < r.maxX + margin && z > r.minZ - margin && z < r.maxZ + margin)) return true;
    const a = Math.atan2(z - cz, x - cx);
    return mouths.some((m) => Math.abs(Math.atan2(Math.sin(a - m.angle), Math.cos(a - m.angle))) < m.half);
  };
}

type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
/**
 * M11 mid-ground keep-clear test built from a region's layout data: build pads (all heights),
 * shelves (solid), ramps, fixed sockets / inflow sockets / gas pockets (discs), plus extra path
 * strips, landmark discs and the wall mouths.
 */
export function layoutBlocked(
  cx: number,
  cz: number,
  layout: {
    readonly pads: readonly Rect[];
    readonly ramps?: readonly { readonly from: readonly number[]; readonly to: readonly number[]; readonly width: number }[];
    readonly shelves?: readonly { readonly size: readonly number[]; readonly position: readonly number[] }[];
    readonly sockets?: readonly { readonly position: readonly number[] }[];
    readonly inflowSockets?: readonly { readonly position: readonly number[] }[];
    readonly pockets?: readonly { readonly position: readonly number[] }[];
  },
  paths: readonly Rect[],
  discs: readonly { x: number; z: number; r: number }[],
  mouths: readonly { angle: number; half: number }[],
): (x: number, z: number) => boolean {
  const rects: Rect[] = [...layout.pads.map((p) => ({ minX: p.minX, maxX: p.maxX, minZ: p.minZ, maxZ: p.maxZ })), ...paths];
  for (const r of layout.ramps ?? []) rects.push({ minX: Math.min(r.from[0]!, r.to[0]!) - r.width * 0.7, maxX: Math.max(r.from[0]!, r.to[0]!) + r.width * 0.7, minZ: Math.min(r.from[2]!, r.to[2]!) - r.width * 0.7, maxZ: Math.max(r.from[2]!, r.to[2]!) + r.width * 0.7 });
  for (const s of layout.shelves ?? []) rects.push({ minX: s.position[0]! - s.size[0]! / 2, maxX: s.position[0]! + s.size[0]! / 2, minZ: s.position[2]! - s.size[2]! / 2, maxZ: s.position[2]! + s.size[2]! / 2 });
  const d = [...discs];
  for (const s of [...(layout.sockets ?? []), ...(layout.inflowSockets ?? []), ...(layout.pockets ?? [])]) d.push({ x: s.position[0]!, z: s.position[2]!, r: 2.4 });
  return decorBlocked(cx, cz, rects, d, mouths, 0.7);
}
