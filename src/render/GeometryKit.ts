/**
 * Small procedural-geometry kit: paint vertex colours, add the `aGlow` emissive mask, transform
 * and merge parts into one non-indexed geometry (one draw per material), flip faces.
 */
import { BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, LatheGeometry, Matrix4, Euler, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type Curve } from 'three';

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

export interface MergeOptions {
  /**
   * M13 baked ambient occlusion (RENDER_AUDIT F12), multiplied into the vertex colours: each part is
   * a sphere occluder for the vertices of the other parts (solid-angle approximation weighted by the
   * normal), plus a ground-contact term near y = 0 for models standing on the floor. Zero runtime cost.
   */
  ao?: { strength?: number; ground?: boolean };
  /**
   * Gloop: soft blobby swelling (low-frequency noise along the normal, scaled by each part's size)
   * and a melted sag where the model meets the floor (the base flares out like settling jelly).
   * Fraction of part radius, e.g. 0.07. Frames and metal (aGlow ≥ 1.5) and faceted parts stay crisp.
   */
  goop?: number;
  /**
   * Mucus drips (owner: "cover everything in mucus"): up to `count` slime teardrops hanging from
   * overhangs (downward-facing surfaces above the floor); about a third stretch into strings that
   * reach the floor and splat into a small blob. Same program and draw as the model.
   */
  drips?: number;
  /** Local y of the floor for drip strands (default 0). */
  dripFloor?: number;
  /**
   * Mucus pours (owner: "covered in mucus" like the reference): thick bulging flows of pearly goo
   * that start high on the model, run down its real surface and pool on the floor. Count, or
   * { count, thickness } (thickness multiplies the flow radius, default 1).
   */
  pours?: number | { count: number; thickness?: number };
}

export function mergeParts(parts: Part[], opts: MergeOptions = {}): BufferGeometry {
  // Faceted parts (gems, crystals, extrusions) keep their crisp facets: no gloop on them.
  const faceted = parts.map((p) => /Octahedron|Icosahedron|Dodecahedron|Tetrahedron|Polyhedron|Box|Extrude/.test(p.geometry.type));
  const prepared = parts.map(preparePart);
  if (opts.goop) goopify(prepared, opts.goop, faceted);
  if (opts.drips) for (const d of mucusDrips(prepared, opts.drips, faceted, opts.dripFloor ?? 0)) prepared.push(preparePart(d));
  if (opts.pours) {
    const p = typeof opts.pours === 'number' ? { count: opts.pours } : opts.pours;
    for (const d of mucusPours(prepared, p.count, p.thickness ?? 1)) prepared.push(preparePart(d));
  }
  if (opts.ao) bakeAo(prepared, opts.ao.strength ?? 0.5, opts.ao.ground ?? true);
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
  smoothNormals(g);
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

/**
 * M13 smooth vertex normals that ignore how the vertices were split. `computeVertexNormals` only
 * averages faces that share an *index*: on a non-indexed triangle soup it returns face normals
 * (flat facets), and on indexed three.js primitives it leaves a hard seam wherever the UV seam
 * duplicates a vertex (sphere/lathe/cylinder u = 0 ↔ 1 column, poles). This welds by position
 * instead: every vertex gets the area-weighted sum of the face normals of all vertices at the same
 * position whose own normal lies within `creaseDeg` of it — UV seams vanish, real creases (a
 * cylinder cap edge, a fold sharper than the crease angle) stay sharp. Index, UVs and every other
 * attribute are kept as they are.
 */
export function smoothNormals(g: BufferGeometry, creaseDeg = 70): BufferGeometry {
  const pos = g.getAttribute('position');
  const n = pos.count;
  const idx = g.index;
  const acc = new Float32Array(n * 3);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), ac = new Vector3();
  const tri = idx ? idx.count : n;
  for (let t = 0; t + 2 < tri; t += 3) {
    const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    ab.cross(ac); // area-weighted face normal
    for (const i of [i0, i1, i2]) {
      acc[i * 3] = acc[i * 3]! + ab.x;
      acc[i * 3 + 1] = acc[i * 3 + 1]! + ab.y;
      acc[i * 3 + 2] = acc[i * 3 + 2]! + ab.z;
    }
  }
  // Group vertices by quantised position.
  const groups = new Map<string, number[]>();
  const q = 1e4;
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos.getX(i) * q)},${Math.round(pos.getY(i) * q)},${Math.round(pos.getZ(i) * q)}`;
    const list = groups.get(key);
    if (list) list.push(i);
    else groups.set(key, [i]);
  }
  const cosC = Math.cos((creaseDeg * Math.PI) / 180);
  const out = new Float32Array(n * 3);
  const unit = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = acc[i * 3]!, y = acc[i * 3 + 1]!, z = acc[i * 3 + 2]!;
    const l = Math.hypot(x, y, z) || 1;
    unit[i * 3] = x / l;
    unit[i * 3 + 1] = y / l;
    unit[i * 3 + 2] = z / l;
  }
  // Cluster the vertices of each position by crease (greedy, against the running cluster normal)
  // and give every member the cluster's averaged normal: members always agree exactly, so a noisy
  // fan (a pole, a displaced rim) can never produce non-transitive half-merges.
  const cx: number[] = [], cy: number[] = [], cz: number[] = [];
  const members: number[][] = [];
  for (const list of groups.values()) {
    cx.length = cy.length = cz.length = members.length = 0;
    for (const i of list) {
      const ux = unit[i * 3]!, uy = unit[i * 3 + 1]!, uz = unit[i * 3 + 2]!;
      let best = -1, bestD = cosC;
      for (let c = 0; c < members.length; c++) {
        const l = Math.hypot(cx[c]!, cy[c]!, cz[c]!) || 1;
        const d = (ux * cx[c]! + uy * cy[c]! + uz * cz[c]!) / l;
        if (d >= bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best < 0) {
        members.push([i]);
        cx.push(acc[i * 3]!);
        cy.push(acc[i * 3 + 1]!);
        cz.push(acc[i * 3 + 2]!);
      } else {
        members[best]!.push(i);
        cx[best] = cx[best]! + acc[i * 3]!;
        cy[best] = cy[best]! + acc[i * 3 + 1]!;
        cz[best] = cz[best]! + acc[i * 3 + 2]!;
      }
    }
    // Merge clusters whose averages ended up within the crease (greedy order effects), so any two
    // distinct normals at one position are always a real crease apart.
    for (let merged = true; merged && members.length > 1; ) {
      merged = false;
      for (let a = 0; a < members.length && !merged; a++)
        for (let b = a + 1; b < members.length; b++) {
          const la = Math.hypot(cx[a]!, cy[a]!, cz[a]!) || 1, lb = Math.hypot(cx[b]!, cy[b]!, cz[b]!) || 1;
          if ((cx[a]! * cx[b]! + cy[a]! * cy[b]! + cz[a]! * cz[b]!) / (la * lb) < cosC) continue;
          cx[a] = cx[a]! + cx[b]!;
          cy[a] = cy[a]! + cy[b]!;
          cz[a] = cz[a]! + cz[b]!;
          members[a]!.push(...members[b]!);
          members.splice(b, 1);
          cx.splice(b, 1);
          cy.splice(b, 1);
          cz.splice(b, 1);
          merged = true;
          break;
        }
    }
    for (let c = 0; c < members.length; c++) {
      const l = Math.hypot(cx[c]!, cy[c]!, cz[c]!) || 1;
      for (const i of members[c]!) {
        out[i * 3] = cx[c]! / l;
        out[i * 3 + 1] = cy[c]! / l;
        out[i * 3 + 2] = cz[c]! / l;
      }
    }
  }
  g.setAttribute('normal', new BufferAttribute(out, 3));
  return g;
}

/**
 * M13 audit/test metric: among vertices that share a position, how many disagree on the normal by
 * more than `minDeg` but less than `creaseDeg` (an unintended shading seam — a real crease is
 * sharper than the crease angle). Also reports the share of triangles that are flat-shaded
 * (all three corners carry the face normal exactly, i.e. computeVertexNormals on a soup).
 */
const _fa = new Vector3(), _fb = new Vector3(), _fc = new Vector3();
export function seamStats(g: BufferGeometry, minDeg = 8, creaseDeg = 60): { positions: number; seams: number; flatShare: number } {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const q = 1e4;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * q)},${Math.round(pos.getY(i) * q)},${Math.round(pos.getZ(i) * q)}`;
    const l = groups.get(key);
    if (l) l.push(i);
    else groups.set(key, [i]);
  }
  const cMin = Math.cos((minDeg * Math.PI) / 180);
  const cMax = Math.cos((creaseDeg * Math.PI) / 180);
  let seams = 0;
  for (const list of groups.values()) {
    let bad = false;
    for (let a = 0; a < list.length && !bad; a++)
      for (let b = a + 1; b < list.length; b++) {
        const i = list[a]!, j = list[b]!;
        const d = nor.getX(i) * nor.getX(j) + nor.getY(i) * nor.getY(j) + nor.getZ(i) * nor.getZ(j);
        if (d < cMin && d > cMax) {
          bad = true;
          break;
        }
      }
    if (bad) seams++;
  }
  // Flat share: triangles whose three normals are identical (and the mesh is a soup).
  let flat = 0;
  let tris = 0;
  const idx = g.index;
  const count = idx ? idx.count : pos.count;
  for (let t = 0; t + 2 < count; t += 3) {
    const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
    tris++;
    const same = (i: number, j: number) => Math.abs(nor.getX(i) - nor.getX(j)) + Math.abs(nor.getY(i) - nor.getY(j)) + Math.abs(nor.getZ(i) - nor.getZ(j)) < 1e-6;
    if (!same(i0, i1) || !same(i1, i2)) continue;
    // Flat only if the shared normal *is* the face normal (a smooth pole cluster is not flat).
    _fa.fromBufferAttribute(pos, i0);
    _fb.fromBufferAttribute(pos, i1).sub(_fa);
    _fc.fromBufferAttribute(pos, i2).sub(_fa);
    _fb.cross(_fc).normalize();
    if (_fb.x * nor.getX(i0) + _fb.y * nor.getY(i0) + _fb.z * nor.getZ(i0) > 0.9995) flat++;
  }
  return { positions: groups.size, seams, flatShare: tris ? flat / tris : 0 };
}

// ---------------------------------------------------------------------------------------------
// M13 tessellation factories. Every curved procedural primitive goes through these so the
// segment counts are one per-tier parameter: authored counts are the High-tier reference ×1, the
// active scale multiplies them (Low 0.5, Medium 0.75, High 1.25), and a size cap stops tiny parts
// (4 cm bulbs) from spending as many segments as a 2 m dome: no edge shorter than `MIN_EDGE` m.
// ---------------------------------------------------------------------------------------------
export type TessTier = 'low' | 'medium' | 'high';
export const TESS_SCALE: Readonly<Record<TessTier, number>> = { low: 0.5, medium: 0.75, high: 1.25 };
const MIN_EDGE: Readonly<Record<TessTier, number>> = { low: 0.05, medium: 0.03, high: 0.018 };
let tessScale = 1;
let minEdge = 0.018;

/** Build with the given tier's tessellation (factories inside `build` read it). */
export function withTessellation<T>(tier: TessTier, build: () => T): T {
  const ps = tessScale, pe = minEdge;
  tessScale = TESS_SCALE[tier];
  minEdge = MIN_EDGE[tier];
  try {
    return build();
  } finally {
    tessScale = ps;
    minEdge = pe;
  }
}

/** Current scale (1 outside withTessellation — the authored counts). */
export function tessellationScale(): number {
  return tessScale;
}

/** Scaled segment count: authored × tier scale, at least `min`, at most one edge per MIN_EDGE of `length` m. */
export function seg(n: number, min = 3, length = Infinity): number {
  const cap = Number.isFinite(length) ? Math.max(min, Math.ceil(length / minEdge)) : Infinity;
  return Math.max(min, Math.min(cap, Math.round(n * tessScale)));
}

const TAU = Math.PI * 2;
export function sphere(r: number, w = 32, h = 16, phiStart?: number, phiLength?: number, thetaStart?: number, thetaLength?: number): SphereGeometry {
  return new SphereGeometry(r, seg(w, 6, TAU * r), seg(h, 4, Math.PI * r), phiStart, phiLength, thetaStart, thetaLength);
}
export function torus(r: number, tube: number, radial = 12, tubular = 48, arc?: number): TorusGeometry {
  return new TorusGeometry(r, tube, seg(radial, 4, TAU * tube), seg(tubular, 8, (arc ?? TAU) * r), arc);
}
export function capsule(r: number, length: number, capSeg = 4, radial = 12, heightSeg = 1): CapsuleGeometry {
  return new CapsuleGeometry(r, length, seg(capSeg, 2, (Math.PI / 2) * r), seg(radial, 6, TAU * r), heightSeg);
}
export function cylinder(rTop: number, rBottom: number, h: number, radial = 32, heightSeg = 1, open = false, thetaStart?: number, thetaLength?: number): CylinderGeometry {
  return new CylinderGeometry(rTop, rBottom, h, seg(radial, 5, TAU * Math.max(rTop, rBottom)), heightSeg, open, thetaStart, thetaLength);
}
export function cone(r: number, h: number, radial = 32, heightSeg = 1, open = false): ConeGeometry {
  return new ConeGeometry(r, h, seg(radial, 5, TAU * r), heightSeg, open);
}
export function latheOf(points: Vector2[], segments = 32): LatheGeometry {
  let rMax = 0;
  for (const p of points) rMax = Math.max(rMax, Math.abs(p.x));
  return new LatheGeometry(points, seg(segments, 6, TAU * rMax));
}
export function tube(curve: Curve<Vector3>, tubular = 32, radius = 0.1, radial = 8, closed = false): TubeGeometry {
  return new TubeGeometry(curve, seg(tubular, 3, curve.getLength()), radius, seg(radial, 4, TAU * radius), closed);
}

/** Sphere-occluder AO baked into each prepared part's colours (see MergeOptions.ao). */
function bakeAo(parts: BufferGeometry[], strength: number, ground: boolean): void {
  const spheres = parts.map((g) => {
    g.computeBoundingSphere();
    return g.boundingSphere!;
  });
  let floorH = 0;
  for (const s of spheres) floorH = Math.max(floorH, s.radius);
  floorH = Math.min(0.6, Math.max(0.15, floorH * 0.25));
  for (let p = 0; p < parts.length; p++) {
    const g = parts[p]!;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const col = g.getAttribute('color');
    if (!nor || !col) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
      let occ = 0;
      for (let j = 0; j < spheres.length; j++) {
        if (j === p) continue;
        const s = spheres[j]!;
        const dx = s.center.x - x, dy = s.center.y - y, dz = s.center.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const r2 = s.radius * s.radius;
        // Inside another part's bound (an overlap/joint) counts as half-covered, not fully dark.
        if (d2 < r2 * 0.25) {
          occ += 0.25;
          continue;
        }
        const d = Math.sqrt(d2);
        const facing = Math.max(0, (dx * nx + dy * ny + dz * nz) / d);
        occ += facing * Math.min(1, r2 / d2) * 0.6;
      }
      let ao = 1 - Math.min(0.6, occ * strength);
      if (ground) {
        // Contact darkening near the floor, strongest on downward/sideways faces.
        const k = Math.min(1, Math.max(0, y / floorH));
        ao *= 1 - (1 - k * k) * (0.38 - 0.18 * Math.max(0, ny));
      }
      col.setXYZ(i, col.getX(i) * ao, col.getY(i) * ao, col.getZ(i) * ao);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// M13 organic shape factories (RENDER_AUDIT F13): grown silhouettes from lathe profiles instead of
// squashed UV spheres (whose poles pinch and whose outline is a perfect ellipse). All go through
// the tier tessellation and come back with welded smooth normals.
// ---------------------------------------------------------------------------------------------

/**
 * A soft mound / cushion: flat underside, a rounded rolled edge and a gently domed top — the shape of
 * moss carpets, pebble cells and tissue lumps. `rx`/`rz` stretch the footprint (the profile stays
 * round in section, unlike a squashed sphere), `bump` adds a smooth organic lumpiness (in metres).
 */
export function mound(radius: number, height: number, opts: { rz?: number; edge?: number; bump?: number; freq?: number; seed?: number; segments?: number } = {}): BufferGeometry {
  const e = Math.min(height * 0.85, radius * 0.45) * (opts.edge ?? 1);
  const pts: Vector2[] = [new Vector2(0, -0.01), new Vector2(radius - e * 0.4, -0.01)];
  // Rolled edge: a quarter ellipse from the floor up to the shoulder.
  for (let i = 0; i <= 6; i++) {
    const t = (i / 6) * (Math.PI / 2);
    pts.push(new Vector2(radius - e + Math.cos(t) * e, Math.sin(t) * e * 0.9));
  }
  // Domed top from the shoulder to the crown.
  const sx = radius - e, sy = e * 0.9;
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    pts.push(new Vector2(sx * (1 - t), sy + (height - sy) * Math.sin((t * Math.PI) / 2)));
  }
  const g = latheOf(pts, opts.segments ?? 32);
  if (opts.rz !== undefined) g.scale(1, 1, opts.rz / radius);
  if (opts.bump) wobble(g, opts.bump, opts.freq ?? 5, opts.seed ?? 0);
  else smoothNormals(g);
  return g;
}

/** A teardrop bulb (rounded bottom, softly pointed tip) standing on y = 0 — glowing sprout buds. */
export function teardrop(r: number, length: number, segments = 16): BufferGeometry {
  const pts: Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    // Cosine spacing: dense rings at both poles so the caps stay round (no pole crease).
    const t = (1 - Math.cos((i / 12) * Math.PI)) / 2;
    const y = t * length;
    // Rounded at both ends (infinite slope at the poles), fuller below: no pointed pole seam.
    const w = r * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.7) * (1 - 0.2 * t);
    pts.push(new Vector2(Math.max(0, w), y));
  }
  return smoothNormals(latheOf(pts, segments));
}

/** A mushroom cap with a rolled rim and a gill-side underside (origin at the stem joint). */
export function mushroomCap(r: number, h: number, segments = 20): BufferGeometry {
  const pts: Vector2[] = [new Vector2(r * 0.18, -h * 0.05), new Vector2(r * 0.75, -h * 0.12), new Vector2(r * 0.97, -h * 0.05)];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const a = (t * Math.PI) / 2;
    pts.push(new Vector2(r * Math.cos(a) * (1 - 0.06 * Math.sin(t * Math.PI)), h * Math.sin(a)));
  }
  pts[pts.length - 1]!.x = 0;
  return smoothNormals(latheOf(pts, segments));
}

/** Smooth 3D noise in [-1, 1] from a few rotated sine octaves (deterministic, cheap). */
function blobNoise(x: number, y: number, z: number, seed: number): number {
  return (
    0.55 * Math.sin(x * 1.7 + seed) * Math.sin(y * 1.3 - seed * 0.7) * Math.sin(z * 1.9 + seed * 1.3) +
    0.3 * Math.sin(x * 3.1 - y * 2.3 + seed * 2.1) * Math.cos(z * 2.7 + x * 0.9) +
    0.15 * Math.sin((x + y + z) * 5.3 + seed)
  ) / 0.9;
}

/** See MergeOptions.goop: blobby swelling + melted base sag, normals re-welded per part. */
function goopify(parts: BufferGeometry[], amount: number, skip: boolean[] = []): void {
  let minY = Infinity, maxY = -Infinity;
  for (const g of parts) {
    g.computeBoundingBox();
    minY = Math.min(minY, g.boundingBox!.min.y);
    maxY = Math.max(maxY, g.boundingBox!.max.y);
  }
  const H = Math.max(0.2, maxY - minY);
  const sagH = Math.min(0.45, H * 0.22);
  parts.forEach((g, pi) => {
    const glow = g.getAttribute('aGlow');
    // Gems, caramel/pearl frames (aGlow 2–3.5: their honey look lives on clean edge normals) and
    // metal stay crisp; the gloop goes on flesh.
    if (skip[pi] || (glow && glow.getX(0) >= 1.5)) return;
    g.computeBoundingSphere();
    const r = Math.min(0.35, g.boundingSphere!.radius);
    const bb = g.boundingBox!;
    // Thin or tiny parts (stalks, buds, fine struts) gain nothing from gloop: skip them.
    if (Math.min(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) < 0.08) return;
    if (!g.getAttribute('normal')) return;
    // Displace along fully welded normals so vertices that share a position (creases, UV seams)
    // move together — no cracks; the crease-aware normals are rebuilt afterwards.
    smoothNormals(g, 180);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const f = 2.2 / Math.max(0.15, r); // ~1–2 bulges across a part
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = blobNoise(x * f * 0.25, y * f * 0.25, z * f * 0.25, pi * 1.37);
      // Bulges outward more than inward: gloop swells.
      const d = (n > 0 ? n : n * 0.4) * amount * r;
      let nx = x + nor.getX(i) * d, ny = y + nor.getY(i) * d, nz = z + nor.getZ(i) * d;
      // Melted sag near the floor: the base spreads outward and settles.
      const k = Math.max(0, 1 - (y - minY) / sagH);
      if (k > 0 && minY < 0.05) {
        const h = Math.hypot(nx, nz) || 1;
        const spread = k * k * amount * 0.9 * Math.min(0.5, h);
        nx += (nx / h) * spread;
        nz += (nz / h) * spread;
      }
      pos.setXYZ(i, nx, ny, nz);
    }
    smoothNormals(g, 60); // thin stalks are skipped above; 90° rims stay crisp away from the threshold
  });
}

/** Slime colours for drips/strands (milky yellow-green, matches the shader's mucus film). */
export const MUCUS_DRIP = { color: '#f6ecd2', color2: '#fff4dc' };
/** aGlow band of the mucus family (pearly goo in the body program: 6 + a faint glow mask). */
export const MUCUS_GLOW = 6.08;

/** See MergeOptions.drips. Deterministic: candidates are hashed from their positions. */
function mucusDrips(parts: BufferGeometry[], count: number, skip: boolean[], floor = 0): Part[] {
  const cand: { x: number; y: number; z: number; h: number }[] = [];
  parts.forEach((g, pi) => {
    const glow = g.getAttribute('aGlow');
    if (skip[pi] || (glow && glow.getX(0) >= 3.5)) return;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    if (!nor) return;
    for (let i = 0; i < pos.count; i += 3) {
      const y = pos.getY(i);
      if (nor.getY(i) > -0.45 || y < floor + 0.22) continue;
      cand.push({ x: pos.getX(i), y, z: pos.getZ(i), h: hash3(pos.getX(i) * 3.1, y * 5.7, pos.getZ(i) * 2.3) });
    }
  });
  cand.sort((a, b) => a.h - b.h);
  const picked: typeof cand = [];
  for (const c of cand) {
    if (picked.length >= count) break;
    if (picked.some((p) => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < 0.09)) continue;
    picked.push(c);
  }
  const out: Part[] = [];
  for (const c of picked) {
    const len = Math.min((c.y - floor) * 0.6, 0.07 + c.h * 0.28);
    const r = 0.022 + 0.03 * hash3(c.z, c.x, c.h);
    out.push({ geometry: teardrop(r, len, 10), color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW, position: [c.x, c.y - len + 0.01, c.z] });
    if (hash3(c.h, c.y, c.x) < 0.38 && c.y - floor < 2.2) {
      // A stretched string of slime down to the floor, sagging slightly outward, with a splat.
      const out2 = Math.hypot(c.x, c.z) || 1;
      const fx = c.x + (c.x / out2) * 0.12, fz = c.z + (c.z / out2) * 0.12;
      const curve = new CatmullRomCurve3([new Vector3(c.x, c.y - len * 0.6, c.z), new Vector3((c.x + fx) / 2, floor + (c.y - floor) * 0.45, (c.z + fz) / 2), new Vector3(fx, floor + 0.03, fz)]);
      out.push({ geometry: tube(curve, 10, 0.007 + r * 0.12, 5), color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW });
      out.push({ geometry: mound(0.05 + r, 0.025, { segments: 10 }), color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW, position: [fx, floor, fz] });
    }
  }
  return out;
}

/**
 * A tube along `pts` whose radius follows `radius(t)` (t 0→1 along the curve); smooth normals.
 */
export function varTube(pts: Vector3[], radius: (t: number) => number, tubular = 32, radial = 10, flatten?: { wide: number; deep: number }): BufferGeometry {
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const sg = seg(tubular, 6, curve.getLength());
  const rd = seg(radial, 6);
  const g = new TubeGeometry(curve, sg, 1, rd, false);
  const pos = g.getAttribute('position');
  const c = new Vector3();
  for (let i = 0; i <= sg; i++) {
    const t = i / sg;
    curve.getPointAt(t, c);
    const r = radius(t);
    // Optional flattening against a body around the y axis: shallow outward, wide sideways.
    const hl = Math.hypot(c.x, c.z) || 1;
    const ox = c.x / hl, oz = c.z / hl;
    for (let j = 0; j <= rd; j++) {
      const k = i * (rd + 1) + j;
      let dx = pos.getX(k) - c.x, dy = pos.getY(k) - c.y, dz = pos.getZ(k) - c.z;
      if (flatten) {
        const along = dx * ox + dz * oz;
        dx = (dx - ox * along) * flatten.wide + ox * along * flatten.deep;
        dz = (dz - oz * along) * flatten.wide + oz * along * flatten.deep;
        dy *= flatten.wide;
      }
      pos.setXYZ(k, c.x + dx * r, c.y + dy * r, c.z + dz * r);
    }
  }
  return smoothNormals(g);
}

/** See MergeOptions.pours. The model's outer silhouette is sampled (angle × height bins) so a
 *  pour hugs the body, falls straight off overhangs, then spreads into a fat puddle on the floor. */
function mucusPours(parts: BufferGeometry[], count: number, thickness: number, maxStartY = Infinity): Part[] {
  const A = 24, Y = 24;
  let H = 0;
  for (const g of parts) {
    g.computeBoundingBox();
    H = Math.max(H, g.boundingBox!.max.y);
  }
  if (H < 0.3) return [];
  const sil = new Float32Array(A * Y);
  for (const g of parts) {
    const glow = g.getAttribute('aGlow');
    if (glow && glow.getX(0) >= 5.5) continue; // not other mucus
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y < 0 || y > H) continue;
      const a = Math.floor(((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * A) % A;
      const yb = Math.min(Y - 1, Math.floor((y / H) * Y));
      const r = Math.hypot(x, z);
      if (r > sil[yb * A + a]!) sil[yb * A + a] = r;
    }
  }
  const radiusAt = (a: number, y: number): number => {
    const ab = Math.floor(((a / (Math.PI * 2) + 1) % 1) * A) % A;
    const yb = Math.min(Y - 1, Math.max(0, Math.floor((y / H) * Y)));
    return Math.max(sil[yb * A + ab]!, sil[yb * A + ((ab + 1) % A)]!, sil[yb * A + ((ab + A - 1) % A)]!);
  };
  const out: Part[] = [];
  const baseR = Math.max(0.06, Math.min(0.2, H * 0.085)) * thickness;
  for (let n = 0; n < count; n++) {
    const h0 = hash3(n * 1.7, H, count);
    let a = (n / count) * Math.PI * 2 + (h0 - 0.5) * 0.9;
    // Start where the body is (high up, 55–85 % of the height).
    let y = Math.min(maxStartY, H * (0.55 + 0.3 * hash3(n, h0, 2.1)));
    let r = radiusAt(a, y);
    for (let tries = 0; r < 0.05 && tries < 8; tries++) {
      y *= 0.85;
      r = radiusAt(a, y);
    }
    if (r < 0.05) continue;
    const thick = baseR * (0.75 + 0.6 * hash3(h0, n, 4.4));
    const pts: Vector3[] = [];
    let lastR = r;
    const steps = 9;
    for (let k = 0; k <= steps; k++) {
      const yy = y * (1 - k / steps);
      a += (hash3(n, k, 7.7) - 0.5) * 0.06;
      const rr = radiusAt(a, yy);
      // Falls straight off an overhang (never tucks back under), hugs the body otherwise.
      lastR = Math.max(rr, k === 0 ? rr : lastR * 0.97);
      const out2 = lastR + thick * 0.35;
      pts.push(new Vector3(Math.cos(a) * out2, Math.max(thick * 0.5, yy), Math.sin(a) * out2));
    }
    // Spread across the floor.
    const spread = 0.25 + 0.4 * hash3(n, 3.3, h0);
    const fr = lastR + thick * 0.35 + spread;
    pts.push(new Vector3(Math.cos(a) * fr, thick * 0.35, Math.sin(a) * fr));
    // Emerges thin from the surface, swells with lumpy bulges as it runs down, fattest at the floor.
    const radius = (t: number) => thick * (0.75 + 0.12 * Math.sin(t * 13 + n) * Math.sin(t * 5 + n * 2.1) + 0.55 * t * t) * Math.min(1, 0.15 + t * 5.5);
    out.push({ geometry: varTube(pts, radius, 24, 10, { wide: 1.7, deep: 0.6 }), color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW });
    // A puddle where it lands.
    out.push({ geometry: mound(thick * 2.8 + 0.1, thick * 0.9, { bump: thick * 0.15, freq: 9, seed: n, segments: 16 }), color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW, position: [pts[pts.length - 1]!.x, 0, pts[pts.length - 1]!.z] });
  }
  return out;
}

/**
 * Add mucus pours to an already merged model: the silhouette is sampled from `surfaces` (e.g. the
 * opaque body *and* its glass shell, so slime runs down a dome, not off sparse cage struts) and the
 * pours are merged into `body` (same attributes, same draw).
 */
export function addMucusPours(body: BufferGeometry, surfaces: BufferGeometry[], count: number, thickness = 1, collar?: { y: number; r: number }): BufferGeometry {
  const raw = mucusPours(surfaces, count, thickness, collar ? collar.y + 0.05 : Infinity);
  if (collar) raw.push(...mucusCollar(collar.y, collar.r, thickness));
  const parts = raw.map(preparePart);
  if (!parts.length) return body;
  const merged = mergeGeometries([body, ...parts], false);
  for (const g of parts) g.dispose();
  if (!merged) return body;
  body.dispose();
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/** A lumpy ring of goo oozing out where a glass dome sits on its body (closed, bulging loop). */
function mucusCollar(y: number, r: number, thickness: number): Part[] {
  const t = Math.max(0.06, Math.min(0.16, r * 0.12)) * thickness;
  const n = 40;
  const pts: Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r + t * (0.3 + 0.25 * Math.sin(a * 5 + 0.7));
    pts.push(new Vector3(Math.cos(a) * rr, y - t * (0.2 + 0.35 * Math.max(0, Math.sin(a * 3 + 1.3))), Math.sin(a) * rr));
  }
  const ring = varTube(pts, (u) => t * (0.9 + 0.15 * Math.sin(u * 31) * Math.sin(u * 11 + 1)), 64, 10);
  return [{ geometry: ring, color: MUCUS_DRIP.color, color2: MUCUS_DRIP.color2, glow: MUCUS_GLOW }];
}
