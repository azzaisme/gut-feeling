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
import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Object3D, OctahedronGeometry, Sphere, Vector3, type Group, type Material } from 'three';
import { Random } from '../sim/Random';
import { mergeParts, wobble, type Part } from './GeometryKit';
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
}

/** Moss tuft with three glowing bulb sprouts (≈ 230 triangles). */
function tuftGeometry(): BufferGeometry {
  const parts: Part[] = [
    { geometry: wobble(new IcosahedronGeometry(0.42, 1), 0.06, 7), color: '#7fc25a', color2: '#4f9a48', glow: 0.12, position: [0, 0.05, 0], scale: [1.25, 0.45, 1] },
    { geometry: wobble(new IcosahedronGeometry(0.3, 1), 0.05, 8, 2), color: '#a8d860', color2: '#6aa84a', glow: 0.12, position: [0.42, 0.04, 0.18], scale: [1, 0.5, 1] },
  ];
  const bulbs: [number, number, number, string][] = [
    [-0.15, 0.62, 0.05, '#7ff6ff'],
    [0.22, 0.48, -0.12, '#ffb0f0'],
    [0.5, 0.36, 0.25, '#c8ff8a'],
  ];
  for (const [x, h, z, c] of bulbs) {
    parts.push({ geometry: new CylinderGeometry(0.018, 0.028, h, 4, 1), color: '#cfeec0', position: [x, h / 2, z] });
    parts.push({ geometry: new OctahedronGeometry(0.075, 1), color: c, glow: 1, position: [x, h + 0.04, z], scale: [1, 1.2, 1] });
  }
  return mergeParts(parts);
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
  return mergeParts(parts);
}

interface Layer {
  mesh: InstancedMesh;
  anim: InstancedBufferAttribute;
  total: number;
}

export interface ScatterView {
  /** Per frame (cheap: count and a glow write only when healing moved). */
  update(heal: number): void;
  applyQuality(p: QualityPreset): void;
  primeForWarmup(on: boolean): void;
  dispose(): void;
}

function sample(area: ScatterArea, rng: Random, n: number, minGap: number, taken: { x: number; z: number }[]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const band = area.band ?? 7;
  let guard = 0;
  while (out.length < n && guard++ < n * 60) {
    const a = rng.range(0, Math.PI * 2);
    const r = area.R - rng.range(1.2, band);
    const x = area.cx + Math.cos(a) * r;
    const z = area.cz + Math.sin(a) * r;
    if (area.blocked(x, z)) continue;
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
  const make = (geo: BufferGeometry, spots: { x: number; z: number }[], kind: 'tuft' | 'crystal'): Layer => {
    const anim = new InstancedBufferAttribute(new Float32Array(Math.max(1, spots.length) * 4), 4);
    geo.setAttribute('aAnim', anim);
    const mesh = new InstancedMesh(geo, mat, Math.max(1, spots.length));
    mesh.name = `${area.name}-scatter-${kind}`;
    mesh.matrixAutoUpdate = false;
    mesh.boundingSphere = new Sphere(new Vector3(area.cx, 1, area.cz), area.R + 2);
    spots.forEach((p, i) => {
      const s = kind === 'tuft' ? rng.range(1.4, 2.5) : rng.range(1.2, 2.3);
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      // Hue variety: tufts mint↔lime, crystals violet↔orchid.
      col.setHSL(kind === 'tuft' ? rng.range(0.2, 0.42) : rng.range(0.72, 0.84), 0.35, rng.range(0.82, 1));
      mesh.setColorAt(i, col.lerp(_white, 0.55));
      anim.setXYZW(i, rng.range(0, 6.28), 0.2, 1, 0);
    });
    mesh.count = 0;
    group.add(mesh);
    return { mesh, anim, total: spots.length };
  };
  // Crystals first (they like the wall foot), tufts fill the band.
  const crystalSpots = sample(area, rng, area.crystals, 2.2, taken);
  const tuftSpots = sample(area, rng, area.tufts, 1.5, taken);
  const crystals = make(crystalGeometry(), crystalSpots, 'crystal');
  const tufts = make(tuftGeometry(), tuftSpots, 'tuft');
  let detail = preset.detail;
  let lastHeal = -1;
  let priming = false;
  const apply = (heal: number) => {
    for (const l of [tufts, crystals]) {
      // Sparse while damaged → lush when healed; the quality tier scales the whole layer.
      const n = Math.round(l.total * Math.max(0.3, detail) * (0.3 + 0.7 * heal));
      if (l.mesh.count !== n) l.mesh.count = n;
      l.mesh.visible = n > 0;
      // Glow follows health (aAnim.y = activity in the shared body shader).
      for (let i = 0; i < l.total; i++) l.anim.setY(i, 0.1 + 0.9 * heal);
      l.anim.needsUpdate = true;
    }
  };
  return {
    update(heal) {
      if (priming) return;
      if (Math.abs(heal - lastHeal) < 0.03) return;
      lastHeal = heal;
      apply(heal);
    },
    applyQuality(p) {
      detail = p.detail;
      lastHeal = -1;
    },
    primeForWarmup(on) {
      priming = on;
      if (on) for (const l of [tufts, crystals]) {
        l.mesh.count = Math.min(1, l.total);
        l.mesh.visible = l.total > 0;
      }
      else lastHeal = -1;
    },
    dispose() {
      for (const l of [tufts, crystals]) {
        l.mesh.geometry.dispose();
        l.mesh.dispose();
        l.mesh.removeFromParent();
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
export function streamParts(cx: number, cz: number, radius: number, arcs: readonly [number, number][], blocked: (x: number, z: number) => boolean, width = 1.3, y = 0.045): Part[] {
  const parts: Part[] = [];
  for (const [a0, a1] of arcs) {
    const steps = Math.max(4, Math.ceil((Math.abs(a1 - a0) * radius) / 0.7));
    let run: Vector3[] = [];
    const flush = () => {
      if (run.length >= 3) parts.push({ geometry: ribbon(run, width, y), color: '#ffffff' });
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
  g.computeVertexNormals();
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
    g.computeVertexNormals();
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
