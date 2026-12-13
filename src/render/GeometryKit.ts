/**
 * Small procedural-geometry kit: paint vertex colours, add the `aGlow` emissive mask, transform
 * and merge parts into one non-indexed geometry (one draw per material), flip faces.
 */
import { BufferAttribute, BufferGeometry, CapsuleGeometry, Color, Matrix4, Euler, Quaternion, Vector3 } from 'three';

const THREE_GEOMS = { CapsuleGeometry };
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface Part {
  geometry: BufferGeometry;
  color: Color | string;
  /** Secondary colour for noise mottling (optional). */
  color2?: Color | string;
  /** Emissive mask 0–1 (multiplied by activity/pulse in the shader). */
  glow?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number] | number;
}

export function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();
const _c = new Color();
const _c2 = new Color();

/** Prepare one part: transform, ensure non-indexed, add colour + aGlow attributes. */
export function preparePart(part: Part): BufferGeometry {
  let g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
  // A per-vertex aGlow already on the geometry (e.g. stream ribbons with soft edges) is kept.
  const preGlow = g.getAttribute('aGlow');
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'aGlow') g.deleteAttribute(name);
  if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  const sc = part.scale ?? 1;
  _s.set(...(typeof sc === 'number' ? ([sc, sc, sc] as [number, number, number]) : sc));
  _e.set(...(part.rotation ?? [0, 0, 0]));
  _q.setFromEuler(_e);
  _p.set(...(part.position ?? [0, 0, 0]));
  g.applyMatrix4(_m.compose(_p, _q, _s));
  const pos = g.getAttribute('position');
  const n = pos.count;
  const colors = new Float32Array(n * 3);
  const glow = new Float32Array(n);
  _c.set(part.color);
  _c2.set(part.color2 ?? part.color);
  for (let i = 0; i < n; i++) {
    const t = part.color2 ? 0.6 * hash3(Math.floor(pos.getX(i) * 4), Math.floor(pos.getY(i) * 4), Math.floor(pos.getZ(i) * 4)) + 0.4 * hash3(pos.getX(i), pos.getY(i), pos.getZ(i)) : 0;
    const c = _c.clone().lerp(_c2, t);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
    glow[i] = preGlow ? preGlow.getX(i) : (part.glow ?? 0);
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setAttribute('aGlow', new BufferAttribute(glow, 1));
  if (g !== part.geometry) part.geometry.dispose();
  return g;
}

export function mergeParts(parts: Part[]): BufferGeometry {
  const prepared = parts.map(preparePart);
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) throw new Error('mergeParts failed');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/** Reverse triangle winding and normals so a surface is seen from inside with FrontSide. */
export function flipFaces(g: BufferGeometry): BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  const pos = ng.getAttribute('position');
  const nor = ng.getAttribute('normal');
  const uv = ng.getAttribute('uv');
  for (let i = 0; i < pos.count; i += 3) {
    for (const a of [pos, nor, uv]) {
      if (!a) continue;
      for (let k = 0; k < a.itemSize; k++) {
        const t = a.getComponent(i + 1, k);
        a.setComponent(i + 1, k, a.getComponent(i + 2, k));
        a.setComponent(i + 2, k, t);
      }
    }
  }
  if (nor) for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  if (ng !== g) g.dispose();
  return ng;
}

/** Push vertices outward along their normals by a smooth organic noise (bumpiness in metres). */
export function wobble(g: BufferGeometry, amount: number, freq = 1.3, seed = 0): BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  if (!nor) return g;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * freq + seed) * Math.cos(z * freq * 1.3 - seed) * Math.sin(y * freq * 0.8 + seed * 0.5);
    pos.setXYZ(i, x + nor.getX(i) * n * amount, y + nor.getY(i) * n * amount, z + nor.getZ(i) * n * amount);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Capsule (base at y = 0) with a vertex-colour gradient from `base` to `tip` over its height —
 * the instance colour then only varies health/hue, so one material draws every villus.
 */
export function gradientCapsule(radius: number, length: number, capSegments: number, radial: number, base: string, tip: string, heightSegments = 1): BufferGeometry {
  const { CapsuleGeometry } = THREE_GEOMS;
  const g = new CapsuleGeometry(radius, length, capSegments, radial, heightSegments);
  const h = length + radius * 2;
  g.translate(0, h / 2, 0);
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const a = new Color(base);
  const b = new Color(tip);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / h));
    // M9: keep the coral body and blend into the glowing tip over the top ~40 % (no grey middle).
    const k = Math.max(0, Math.min(1, (t - 0.55) / 0.45));
    c.copy(a).lerp(b, k * k * (3 - 2 * k) * 0.9);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}
