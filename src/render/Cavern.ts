/**
 * Cavern dressing (M10 art fidelity pass, owner reference `docs/reference/art-target.png`): turns
 * each round hall into a lush, enclosed organic cavern without touching collision, pads or paths.
 *
 * - **Arched alcove tunnels** cut into the hall wall: real recessed tissue vaults with nested rib
 *   arches that narrow with depth and end in a glowing peach/gold haze (background arches with depth
 *   haze); their tissue is merged into the region's tissue mesh (zero extra draws).
 * - **Coral villi** packed on the wall and along the wall band (and inside the alcoves): one
 *   instanced batch per LOD on the shared villus-sway program; density follows the quality tier,
 *   colour and posture follow regional healing (dull, drooping mauve → upright saturated coral).
 * - **Tissue mounds** and **red vessel networks** on the floor band (merged into the tissue mesh).
 * - **Backlight**: haze cards in every alcove and golden light shafts slanting from them (one
 *   additive draw shared with nothing else; same program as the regions' other additive meshes).
 * Purely decorative: the walls' collision is unchanged (the alcoves sit behind it).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DataTexture,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Points,
  PointsMaterial,
  Quaternion,
  Sphere,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Group,
} from 'three';
import { Random } from '../sim/Random';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOD_VIEW, REPACK_TURN_COS, inLodCone } from './LodView';
import { gradientCapsule, mergeParts, wobble, type Part, smoothNormals } from './GeometryKit';
import { villusSwayMaterial, type SharedUniforms } from './Materials';
import type { QualityPreset } from './QualityPresets';

export interface CavernArea {
  readonly name: string;
  readonly cx: number;
  readonly cz: number;
  /** Hall wall radius. */
  readonly R: number;
  readonly wallH: number;
  /** True where nothing may stand on the floor (paths, pads, sockets, mouths). */
  readonly blocked: (x: number, z: number) => boolean;
  /** Wall openings that must stay clear (corridor mouths, gates), angle ± half (radians). */
  readonly mouths: readonly { angle: number; half: number }[];
  /** Angles (radians) of the arched alcoves; omitted = chosen evenly away from the mouths. */
  readonly windows?: readonly number[];
  /** Coral villi totals at detail 1 (wall layer, floor band). */
  readonly wallVilli?: number;
  readonly bandVilli?: number;
  /** Floor band depth from the wall (m). */
  readonly band?: number;
  /** Haze tint for the alcove depths and shafts. */
  readonly haze?: [number, number, number];
}

export interface Window {
  angle: number;
  /** Half-width at the mouth (m). */
  w: number;
  /** Opening height (m). */
  top: number;
  depth: number;
}

const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function cavernWindows(area: CavernArea): Window[] {
  const top = area.wallH + 0.8;
  const make = (angle: number, i: number): Window => ({ angle, w: 3.4 + (i % 3) * 0.55, top: top - (i % 2) * 1.4, depth: 12 + (i % 3) * 3 });
  if (area.windows) return area.windows.map(make);
  const out: Window[] = [];
  const n = 7;
  for (let i = 0; i < n * 3 && out.length < n; i++) {
    const a = (i / (n * 3)) * Math.PI * 2 + 0.13;
    if (area.mouths.some((m) => angDiff(a, m.angle) < m.half + 0.42)) continue;
    if (out.some((o) => angDiff(a, o.angle) < 0.78)) continue;
    out.push(make(a, out.length));
  }
  return out;
}

/** Remove the wall triangles in front of each alcove (centroid inside the opening). */
export function cutWindows(g: BufferGeometry, area: CavernArea, windows: readonly Window[]): BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const keep: number[] = [];
  const pos = src.getAttribute('position');
  for (let t = 0; t < pos.count; t += 3) {
    const x = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3;
    const y = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3;
    const z = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    const r = Math.hypot(x - area.cx, z - area.cz);
    const a = Math.atan2(z - area.cz, x - area.cx);
    const cut = y > 0.02 && r > area.R - 1.6 && r < area.R + 3.6 && windows.some((w) => angDiff(a, w.angle) * area.R < w.w + 0.15 && y < w.top + archRise(w, Math.max(0, w.w - angDiff(a, w.angle) * area.R)) - 0.1);
    if (!cut) keep.push(t);
  }
  const out = new BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.getAttribute(name);
    const arr = new Float32Array(keep.length * 3 * a.itemSize);
    let o = 0;
    for (const t of keep) for (let k = 0; k < 3; k++) for (let c = 0; c < a.itemSize; c++) arr[o++] = a.getComponent(t + k, c);
    out.setAttribute(name, new BufferAttribute(arr, a.itemSize));
  }
  if (src !== g) src.dispose();
  g.dispose();
  return out;
}

/** The opening is a rectangle up to `top − w·0.55` with a round arch above it. */
function archRise(w: Window, fromEdge: number): number {
  // fromEdge 0 at the side wall → w at the centre; the arch crown is at `top`.
  const shoulder = w.top - w.w * 0.75;
  const t = Math.min(1, fromEdge / w.w);
  return shoulder - w.top + Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))) * w.w * 0.75;
}

/** Profile of the alcove cross-section (local x across, y up), `k` 0..1 from side to side. */
function profile(w: number, top: number, k: number): [number, number] {
  // Left wall (0..0.25), arch (0.25..0.75), right wall (0.75..1).
  const shoulder = top - w * 0.75;
  if (k < 0.25) return [-w, (k / 0.25) * shoulder];
  if (k > 0.75) return [w, ((1 - k) / 0.25) * shoulder];
  const t = (k - 0.25) / 0.5;
  const ang = Math.PI * (1 - t);
  return [Math.cos(ang) * w, shoulder + Math.sin(ang) * w * 0.75];
}

const _q = new Quaternion();
const _m = new Matrix4();
const _up = new Vector3(0, 1, 0);

/** Orient every triangle so its normal points at the alcove's axis (seen from inside). */
function orientInward(g: BufferGeometry, axis: (p: Vector3) => Vector3): void {
  const pos = g.getAttribute('position') as BufferAttribute;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), m = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(m.subVectors(c, a));
    m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    const toAxis = axis(m.clone()).sub(m);
    if (n.dot(toAxis) < 0) {
      pos.setXYZ(i + 1, c.x, c.y, c.z);
      pos.setXYZ(i + 2, b.x, b.y, b.z);
    }
  }
  smoothNormals(g);
}

/** Alcove tissue (local frame: z = depth outward from the wall, x across, y up). */
function alcoveGeometry(w: Window): BufferGeometry {
  const across = 18;
  const along = 8;
  const pos: number[] = [];
  const P = (k: number, d: number): [number, number, number] => {
    const t = d / w.depth;
    const s = 1 - 0.38 * t;
    const [x, y] = profile(w.w * s, w.top * (1 - 0.25 * t), k);
    // Organic folds: the vault breathes in and out along its depth.
    const fold = 1 + 0.06 * Math.sin(d * 1.7 + k * 9);
    return [x * fold, y * fold, d];
  };
  for (let j = 0; j < along; j++) {
    const d0 = (j / along) * w.depth;
    const d1 = ((j + 1) / along) * w.depth;
    for (let i = 0; i < across; i++) {
      const k0 = i / across, k1 = (i + 1) / across;
      const p00 = P(k0, d0), p10 = P(k1, d0), p01 = P(k0, d1), p11 = P(k1, d1);
      pos.push(...p00, ...p01, ...p10, ...p10, ...p01, ...p11);
    }
  }
  // Alcove floor and end wall.
  const fw = w.w;
  const fwEnd = w.w * 0.62;
  pos.push(-fw, 0, 0, fw, 0, 0, -fwEnd, 0, w.depth, fw, 0, 0, fwEnd, 0, w.depth, -fwEnd, 0, w.depth);
  const endTop = w.top * 0.75;
  for (let i = 0; i < across; i++) {
    const [x0, y0] = profile(fwEnd, endTop, i / across);
    const [x1, y1] = profile(fwEnd, endTop, (i + 1) / across);
    pos.push(0, endTop * 0.4, w.depth, x0, y0, w.depth, x1, y1, w.depth);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  orientInward(g, (p) => p.set(0, Math.max(0.5, w.top * 0.45 * (1 - 0.25 * (p.z / w.depth))), p.z - (p.z > w.depth - 0.01 ? 1 : 0)));
  return g;
}

function placeLocal(g: BufferGeometry, area: CavernArea, w: Window, inset: number): BufferGeometry {
  // Local z points outward along the window's angle; origin on the wall at y = 0.
  const dir = new Vector3(Math.cos(w.angle), 0, Math.sin(w.angle));
  _q.setFromUnitVectors(new Vector3(0, 0, 1), dir);
  _m.compose(new Vector3(area.cx + dir.x * (area.R - inset), 0, area.cz + dir.z * (area.R - inset)), _q, new Vector3(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

/** Tissue parts for the cavern (merged into the region's tissue mesh by the caller). */
export function cavernTissueParts(area: CavernArea, windows: readonly Window[]): Part[] {
  const rng = new Random(`cavern-${area.name}`);
  const parts: Part[] = [];
  for (const w of windows) {
    parts.push({ geometry: placeLocal(alcoveGeometry(w), area, w, 1.2), color: '#e0707a', color2: '#b8486a', glow: 0.3 });
    // Nested rib arches receding into the haze (thick at the mouth, thinner deeper in).
    for (let i = 0; i < 5; i++) {
      const d = 0.2 + i * (w.depth / 5.2);
      const t = d / w.depth;
      const s = 1 - 0.38 * t;
      const ww = w.w * s;
      const top = w.top * (1 - 0.25 * t);
      const shoulder = top - ww * 0.75;
      const tube = i === 0 ? 0.75 : 0.32 - i * 0.03;
      const arch = new TorusGeometry(ww, tube, 16, 44, Math.PI);
      arch.scale(1, 0.75, 1);
      arch.translate(0, shoulder, d);
      parts.push({ geometry: placeLocal(wobble(arch, 0.08, 2.1, i), area, w, 1.2), color: i === 0 ? '#e66a78' : '#ff9a88', color2: '#c04a66', glow: i === 0 ? 0.25 : 0.55 });
      for (const side of [-1, 1]) {
        const leg = new SphereGeometry(1, 16, 12);
        leg.scale(tube * 1.2, shoulder / 2 + 0.2, tube * 1.2);
        leg.translate(side * ww, shoulder / 2, d);
        parts.push({ geometry: placeLocal(leg, area, w, 1.2), color: i === 0 ? '#d85a70' : '#ff8a80', color2: '#a83a5a', glow: i === 0 ? 0.2 : 0.4 });
      }
    }
  }
  // Rounded tissue mounds and shelves along the wall band.
  const band = area.band ?? 7;
  let guard = 0;
  let mounds = 0;
  while (mounds < 26 && guard++ < 3000) {
    const a = rng.range(0, Math.PI * 2);
    const r = area.R - rng.range(0.8, band + 1);
    const x = area.cx + Math.cos(a) * r;
    const z = area.cz + Math.sin(a) * r;
    const rad = rng.range(1.1, 3.0);
    if (area.blocked(x, z) || area.blocked(x + rad * 0.7, z) || area.blocked(x - rad * 0.7, z) || area.blocked(x, z + rad * 0.7) || area.blocked(x, z - rad * 0.7)) continue;
    if (area.mouths.some((m) => angDiff(a, m.angle) < m.half + 0.1)) continue;
    const g = new SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2);
    wobble(g, 0.1, 3.1, mounds);
    parts.push({ geometry: g, color: rng.next() < 0.5 ? '#f08a8a' : '#e46e86', color2: '#c4506e', glow: 0.18, position: [x, -0.05, z], scale: [rad, rng.range(0.45, 1.3), rad * rng.range(0.7, 1.1)], rotation: [0, rng.range(0, 6.28), 0] });
    mounds++;
  }
  // Branching red vessels on the floor band and up the wall foot.
  const vessel = (start: Vector3, heading: number, len: number, radius: number, depth: number) => {
    const pts: Vector3[] = [start.clone()];
    let h = heading;
    const p = start.clone();
    for (let i = 0; i < len; i++) {
      h += rng.range(-0.45, 0.45);
      p.x += Math.cos(h) * 0.9;
      p.z += Math.sin(h) * 0.9;
      if (area.blocked(p.x, p.z) || Math.hypot(p.x - area.cx, p.z - area.cz) > area.R + 0.3) break;
      pts.push(new Vector3(p.x, 0.03, p.z));
    }
    if (pts.length < 3) return;
    const curve = new CatmullRomCurve3(pts);
    const tube = new TubeGeometry(curve, pts.length * 3, radius, 10, false);
    tube.scale(1, 0.55, 1);
    tube.translate(0, 0.0, 0);
    parts.push({ geometry: tube, color: '#9a1426', color2: '#c42a3a', glow: 0.6 });
    if (depth < 2) {
      const n = 1 + Math.floor(rng.next() * 2);
      for (let b = 0; b < n; b++) {
        const at = pts[1 + Math.floor(rng.next() * (pts.length - 2))]!;
        vessel(at, h + rng.range(-1.3, 1.3), Math.floor(len * 0.6), radius * 0.62, depth + 1);
      }
    }
  };
  for (let i = 0; i < 12; i++) {
    const a = rng.range(0, Math.PI * 2);
    if (area.mouths.some((m) => angDiff(a, m.angle) < m.half + 0.1)) continue;
    const r = area.R - 0.4;
    const s = new Vector3(area.cx + Math.cos(a) * r, 0.03, area.cz + Math.sin(a) * r);
    vessel(s, a + Math.PI + rng.range(-0.6, 0.6), 9, rng.range(0.14, 0.24), 0);
  }
  return parts;
}

/** Cut the alcove openings out of the region's merged tissue and merge the cavern tissue in. */
export function cavernTissue(base: BufferGeometry, area: CavernArea, windows: readonly Window[]): BufferGeometry {
  const cut = cutWindows(base, area, windows);
  const extra = mergeParts(cavernTissueParts(area, windows));
  const merged = mergeGeometries([cut, extra], false);
  cut.dispose();
  extra.dispose();
  if (!merged) throw new Error('cavernTissue merge failed');
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

export interface CavernView {
  update(heal: number): void;
  /** Per frame while the region is drawn: drifting bubbles and spores. */
  animate(seconds: number, dt: number, reducedMotion: boolean): void;
  /** Partition the villi between the near and far LOD around the camera. */
  setCamera(p: Vector3): void;
  applyQuality(p: QualityPreset): void;
  primeForWarmup(on: boolean): void;
  dispose(): void;
}

interface Villus {
  m: Matrix4;
  p: Vector3;
  hue: number;
  sat: number;
  lit: number;
}

const LOD_NEAR = 12;

/** Soft bubble sprite: clear centre, bright rim, a small highlight (procedural, 32×32). */
function bubbleSprite(): DataTexture {
  const n = 32;
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n * 2 - 1;
      const dy = (y + 0.5) / n * 2 - 1;
      const r = Math.hypot(dx, dy);
      const rim = Math.exp(-((r - 0.78) ** 2) / 0.012);
      const core = Math.max(0, 1 - r) * 0.35;
      const hl = Math.exp(-((dx + 0.32) ** 2 + (dy - 0.32) ** 2) / 0.02);
      const a = Math.min(1, (rim + core + hl) * (r < 1 ? 1 : 0));
      const i = (y * n + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.round(a * 255);
    }
  }
  const t = new DataTexture(d, n, n);
  t.needsUpdate = true;
  return t;
}

/** Instanced coral villi + the alcove haze/backlight mesh. */
export function buildCavern(group: Group, uniforms: SharedUniforms, area: CavernArea, windows: readonly Window[], preset: QualityPreset): CavernView {
  const rng = new Random(`cavern-villi-${area.name}`);
  const disposables: { dispose(): void }[] = [];
  const dummy = new Object3D();
  const villi: Villus[] = [];
  const inWindow = (a: number, y: number) => windows.some((w) => angDiff(a, w.angle) * area.R < w.w + 0.6 && y < w.top + 0.6);
  const push = (x: number, y: number, z: number, h: number, w: number, tiltAxis: Vector3 | null, tilt: number, warm: boolean) => {
    dummy.position.set(x, y, z);
    dummy.quaternion.identity();
    if (tiltAxis) dummy.quaternion.setFromAxisAngle(tiltAxis, tilt);
    dummy.rotateY(rng.range(0, Math.PI * 2));
    dummy.scale.set(w, h / 3.0, w);
    dummy.updateMatrix();
    // Coral palette: red-coral ↔ salmon ↔ peach-orange, a few rose-pink.
    const hue = warm ? rng.range(0.0, 0.07) : rng.range(0.95, 1.0);
    villi.push({ m: dummy.matrix.clone(), p: new Vector3(x, y + h * 0.4, z), hue, sat: rng.range(0.55, 0.8), lit: rng.range(0.52, 0.68) });
  };
  const band = area.band ?? 7;
  const wallN = area.wallVilli ?? 520;
  const bandN = area.bandVilli ?? 380;
  // Wall layer: villi growing out of the wall, leaning inward more the higher they sit.
  let guard = 0;
  let placed = 0;
  while (placed < wallN && guard++ < wallN * 30) {
    const a = rng.range(0, Math.PI * 2);
    const y = Math.pow(rng.next(), 0.7) * area.wallH * 1.1;
    if (area.mouths.some((m) => angDiff(a, m.angle) < m.half + 0.05)) continue;
    if (inWindow(a, y)) continue;
    const r = area.R + 0.3 - y * 0.05;
    const tangent = new Vector3(-Math.sin(a), 0, Math.cos(a));
    // Mostly upright fingers stacked up the wall (coral terraces), leaning in a little.
    const tilt = 0.04 + 0.16 * (y / area.wallH) + rng.range(-0.14, 0.14);
    const rr = r - 0.4 - y * 0.12;
    push(area.cx + Math.cos(a) * rr, y * 0.85, area.cz + Math.sin(a) * rr, rng.range(3.0, 6.5) * (1 + 0.3 * (y / area.wallH)), rng.range(1.0, 1.7), tangent, tilt, rng.next() < 0.6);
    placed++;
  }
  // Floor band: tall near the wall, short at the front; dense clusters framing every edge.
  guard = 0;
  placed = 0;
  while (placed < bandN && guard++ < bandN * 40) {
    // Clusters: pick a seed, then several villi around it.
    const a = rng.range(0, Math.PI * 2);
    const d = Math.pow(rng.next(), 1.4) * band;
    const r0 = area.R - 0.3 - d;
    const cxs = area.cx + Math.cos(a) * r0;
    const czs = area.cz + Math.sin(a) * r0;
    const k = 3 + Math.floor(rng.next() * 6);
    for (let i = 0; i < k && placed < bandN; i++) {
      const x = cxs + rng.range(-0.9, 0.9);
      const z = czs + rng.range(-0.9, 0.9);
      const aa = Math.atan2(z - area.cz, x - area.cx);
      if (area.blocked(x, z) || area.mouths.some((m) => angDiff(aa, m.angle) < m.half + 0.05)) continue;
      const near = 1 - d / band;
      const tangent = new Vector3(-Math.sin(aa), 0, Math.cos(aa));
      const front = windows.some((w) => angDiff(aa, w.angle) * area.R < w.w + 0.5) ? 0.25 : 1;
      push(x, 0, z, rng.range(0.9, 2.4) + near * near * rng.range(2, 6.5) * front, rng.range(0.7, 1.35), tangent, rng.range(-0.2, 0.25), rng.next() < 0.6);
      placed++;
    }
  }
  // Alcove floors: villi lining the sides of each tunnel (depth layers in the haze).
  for (const w of windows) {
    const dir = new Vector3(Math.cos(w.angle), 0, Math.sin(w.angle));
    const side = new Vector3(-dir.z, 0, dir.x);
    for (let i = 0; i < 16; i++) {
      const d = rng.range(0.5, w.depth - 1);
      const s = 1 - 0.38 * (d / w.depth);
      const off = (rng.next() < 0.5 ? -1 : 1) * w.w * s * rng.range(0.55, 0.95);
      const base = new Vector3(area.cx, 0, area.cz).addScaledVector(dir, area.R - 1.2 + d).addScaledVector(side, off);
      push(base.x, 0, base.z, rng.range(1.5, 4.5) * s, rng.range(0.35, 0.7), dir.clone().cross(_up).normalize(), rng.range(-0.15, 0.15), true);
    }
  }
  // Nearest-first stable order so the quality limit drops the far, small ones evenly: shuffle.
  for (let i = villi.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [villi[i], villi[j]] = [villi[j]!, villi[i]!];
  }

  const droop = { value: 0 };
  const hiGeo = wobble(gradientCapsule(0.5, 2.0, 8, 22, '#ffffff', '#ffd2b0', 18), 0.035, 7);
  // M13: a middle LOD (12 radial × 8 height, wobbled, smooth normals) between the 1 496-tri near
  // villus and the 112-tri far capsule, so the switch is never a 13 : 1 jump (no popping).
  const midGeo = wobble(gradientCapsule(0.5, 2.0, 4, 12, '#ffffff', '#ffd2b0', 8), 0.035, 7);
  const loGeo = smoothNormals(gradientCapsule(0.5, 2.0, 3, 8, '#ffffff', '#ffd2b0'));
  const mat = villusSwayMaterial(uniforms, droop);
  const near = new InstancedMesh(hiGeo, mat, villi.length);
  const mid = new InstancedMesh(midGeo, mat, villi.length);
  const far = new InstancedMesh(loGeo, mat, villi.length);
  near.name = `${area.name}-coral-near`;
  mid.name = `${area.name}-coral-mid`;
  far.name = `${area.name}-coral-far`;
  const bounds = new Sphere(new Vector3(area.cx, area.wallH / 2, area.cz), area.R + 12);
  for (const m of [near, mid, far]) {
    m.boundingSphere = bounds.clone();
    m.matrixAutoUpdate = false;
    m.setColorAt(0, new Color(1, 1, 1));
    group.add(m);
  }
  disposables.push(hiGeo, midGeo, loGeo, mat);

  const colors: Color[] = villi.map(() => new Color());
  const lushC = new Color();
  const dullC = new Color();
  let heal = -1;
  let limit = Math.round(villi.length * Math.max(0.25, preset.detail));
  // M13 LOD radii by tier [near, mid] (m): near = full ridged villus, mid = 12×8, beyond = capsule.
  const lodFor = (p: QualityPreset): readonly [number, number] => (p.level === 'low' ? [3, 10] : p.level === 'medium' ? [7, 20] : [LOD_NEAR, 34]);
  let lodNear = lodFor(preset);
  let level = preset.level;
  const cam = new Vector3(area.cx, 0, area.cz);
  const lastDir = new Vector3();
  const recolor = (h: number) => {
    for (let i = 0; i < villi.length; i++) {
      const v = villi[i]!;
      lushC.setHSL(v.hue, v.sat, v.lit);
      dullC.setHSL(0.92, 0.16, v.lit * 0.62);
      colors[i]!.copy(dullC).lerp(lushC, h);
    }
  };
  const partition = () => {
    const counts = [0, 0, 0];
    const buckets = [near, mid, far];
    const [r0, r1] = lodNear;
    for (let i = 0; i < limit; i++) {
      const v = villi[i]!;
      const dx = v.p.x - cam.x;
      const dz = v.p.z - cam.z;
      const d2 = dx * dx + dz * dz;
      // M13: villi well behind the camera are not drawn (widened horizontal view cone).
      if (!inLodCone(cam.x, cam.z, v.p.x, v.p.z, d2)) continue;
      const b = d2 < r0 * r0 ? 0 : d2 < r1 * r1 ? 1 : 2;
      const k = counts[b]!++;
      buckets[b]!.setMatrixAt(k, v.m);
      buckets[b]!.setColorAt(k, colors[i]!);
    }
    buckets.forEach((m, b) => {
      m.count = counts[b]!;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  };
  recolor(0);
  partition();

  // Haze cards in each alcove + golden shafts slanting out of them (one additive draw).
  const hz = area.haze ?? [1, 0.72, 0.5];
  const pos: number[] = [];
  const col: number[] = [];
  const quad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, ca: number[], cb: number[], cc: number[], cd: number[]) => {
    pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...c.toArray(), ...b.toArray(), ...d.toArray());
    col.push(...ca, ...cb, ...cc, ...cc, ...cb, ...cd);
  };
  for (const w of windows) {
    const dir = new Vector3(Math.cos(w.angle), 0, Math.sin(w.angle));
    const side = new Vector3(-dir.z, 0, dir.x);
    // Layered haze cards (deeper = brighter, like light at the end of the tunnel).
    for (let i = 0; i < 4; i++) {
      const d = w.depth * (0.35 + i * 0.2);
      const s = 1 - 0.38 * (d / w.depth);
      const ww = w.w * s * 1.02;
      const top = w.top * (1 - 0.25 * (d / w.depth));
      const o = new Vector3(area.cx, 0, area.cz).addScaledVector(dir, area.R - 1.2 + d);
      const alpha = 0.12 + i * 0.09;
      const lo = [hz[0], hz[1] * 0.85, hz[2] * 0.8, alpha * 0.5];
      const hi = [hz[0], hz[1], hz[2] * 0.95, alpha];
      quad(o.clone().addScaledVector(side, -ww), o.clone().addScaledVector(side, ww), o.clone().addScaledVector(side, -ww).setY(top), o.clone().addScaledVector(side, ww).setY(top), lo, lo, hi, hi);
    }
    // Two slanting shafts from the alcove's crown down onto the floor band.
    for (const k of [-0.45, 0.4]) {
      const src = new Vector3(area.cx, 0, area.cz).addScaledVector(dir, area.R + 2).addScaledVector(side, k * w.w).setY(w.top * 0.95);
      const dst = new Vector3(area.cx, 0, area.cz).addScaledVector(dir, area.R - 9 - Math.abs(k) * 4).addScaledVector(side, k * w.w * 2.2).setY(0);
      const wid0 = 0.5;
      const wid1 = 2.2;
      const across = side.clone();
      const c0 = [hz[0], hz[1], hz[2] * 0.85, 0.2];
      const c1 = [hz[0], hz[1] * 0.9, hz[2] * 0.75, 0.0];
      quad(src.clone().addScaledVector(across, -wid0), src.clone().addScaledVector(across, wid0), dst.clone().addScaledVector(across, -wid1), dst.clone().addScaledVector(across, wid1), c0, c0, c1, c1);
    }
  }
  const hazeGeo = new BufferGeometry();
  hazeGeo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  hazeGeo.setAttribute('color', new BufferAttribute(new Float32Array(col), 4));
  hazeGeo.computeBoundingSphere();
  const hazeMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  const hazeMesh = new Mesh(hazeGeo, hazeMat);
  hazeMesh.name = `${area.name}-cavern-haze`;
  hazeMesh.renderOrder = 3;
  group.add(hazeMesh);
  disposables.push(hazeGeo, hazeMat);

  // Floating bubbles and glowing spores (one Points draw; count follows the tier).
  const MAX_FLOAT = 260;
  const fPos = new Float32Array(MAX_FLOAT * 3);
  const fCol = new Float32Array(MAX_FLOAT * 3);
  const fSeed = new Float32Array(MAX_FLOAT * 4);
  const palette = [[1, 0.95, 0.9], [0.75, 1, 0.92], [1, 0.75, 0.85], [1, 0.86, 0.55], [0.85, 0.78, 1]];
  for (let i = 0; i < MAX_FLOAT; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * (area.R - 2);
    fSeed.set([area.cx + Math.cos(a) * r, area.cz + Math.sin(a) * r, rng.range(0, 1), rng.range(0.15, 0.6)], i * 4);
    const c = palette[i % palette.length]!;
    fCol.set(c, i * 3);
  }
  const floatGeo = new BufferGeometry();
  floatGeo.setAttribute('position', new BufferAttribute(fPos, 3));
  floatGeo.setAttribute('color', new BufferAttribute(fCol, 3));
  floatGeo.boundingSphere = new Sphere(new Vector3(area.cx, area.wallH / 2, area.cz), area.R + 4);
  const bubbleTex = bubbleSprite();
  const floatMat = new PointsMaterial({ map: bubbleTex, vertexColors: true, size: 0.34, transparent: true, opacity: 0.85, depthWrite: false, blending: AdditiveBlending });
  const floats = new Points(floatGeo, floatMat);
  floats.name = `${area.name}-floaters`;
  group.add(floats);
  disposables.push(floatGeo, floatMat, bubbleTex);
  let floatCount = Math.round(MAX_FLOAT * Math.max(0.3, preset.detail));
  floatGeo.setDrawRange(0, floatCount);
  const H = area.wallH + 4;
  const placeFloats = (seconds: number) => {
    for (let i = 0; i < floatCount; i++) {
      const sp = fSeed[i * 4 + 3]!;
      const y = ((fSeed[i * 4 + 2]! + seconds * sp * 0.08) % 1) * H + 0.3;
      fPos[i * 3] = fSeed[i * 4]! + Math.sin(seconds * 0.4 * sp + i) * 0.6;
      fPos[i * 3 + 1] = y;
      fPos[i * 3 + 2] = fSeed[i * 4 + 1]! + Math.cos(seconds * 0.33 * sp + i * 1.3) * 0.6;
    }
    (floatGeo.getAttribute('position') as BufferAttribute).needsUpdate = true;
  };
  placeFloats(0);
  floats.visible = preset.level !== 'low';

  let priming = false;
  return {
    animate(seconds, _dt, reducedMotion) {
      if (!reducedMotion) placeFloats(seconds);
    },
    update(h) {
      if (priming) return;
      droop.value = (1 - h) * 0.55;
      hazeMat.opacity = 0.45 + 0.55 * h;
      floatMat.opacity = 0.35 + 0.55 * h;
      if (Math.abs(h - heal) < 0.04) return;
      heal = h;
      recolor(h);
      partition();
    },
    setCamera(p) {
      if (priming) return;
      const turned = lastDir.dot(LOD_VIEW.dir) < REPACK_TURN_COS || (lastDir.lengthSq() === 0) !== (LOD_VIEW.dir.lengthSq() === 0);
      if ((p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 < 4 && !turned) return;
      cam.copy(p);
      lastDir.copy(LOD_VIEW.dir);
      partition();
    },
    applyQuality(p) {
      floatCount = Math.round(MAX_FLOAT * Math.max(0.3, p.detail));
      floatGeo.setDrawRange(0, floatCount);
      // Floating bubbles/spores are a Medium/High nicety (no draw on Low).
      level = p.level;
      floats.visible = p.level !== 'low';
      const l = Math.round(villi.length * Math.max(0.25, p.detail));
      const ln = lodFor(p);
      if (l !== limit || ln[0] !== lodNear[0] || ln[1] !== lodNear[1]) {
        limit = l;
        lodNear = ln;
        partition();
      }
    },
    primeForWarmup(on) {
      priming = on;
      if (on) {
        near.count = Math.max(1, near.count);
        mid.count = Math.max(1, mid.count);
        far.count = Math.max(1, far.count);
        floats.visible = true;
      } else {
        floats.visible = level !== 'low';
        partition();
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
      for (const m of [near, mid, far]) {
        m.dispose();
        m.removeFromParent();
      }
      hazeMesh.removeFromParent();
      floats.removeFromParent();
    },
  };
}

/**
 * A landmark drawn with the shared glass-organism program (the machines' glass shells): an
 * InstancedMesh of one, so it reuses the exact machine-glass program (no new shader), with a live
 * liquid level/colour and activity like a machine's.
 */
export interface GlassLandmark {
  readonly mesh: InstancedMesh;
  set(level: number, color: Color, activity: number, sleeping?: boolean): void;
  dispose(): void;
}

export function glassLandmark(geometry: BufferGeometry, material: import('three').Material, name: string, position: Vector3, tint = 1): GlassLandmark {
  const anim = new InstancedBufferAttribute(new Float32Array([0.7, 0.5, 1, 0]), 4);
  const fill = new InstancedBufferAttribute(new Float32Array([-100, 1, 1, 1]), 4);
  geometry.setAttribute('aAnim', anim);
  geometry.setAttribute('aFill', fill);
  const mesh = new InstancedMesh(geometry, material, 1);
  mesh.name = name;
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(position.x, position.y, position.z));
  mesh.setColorAt(0, new Color(tint, tint, tint));
  mesh.renderOrder = 2;
  geometry.computeBoundingSphere();
  mesh.boundingSphere = geometry.boundingSphere!.clone();
  mesh.boundingSphere.center.add(position);
  return {
    mesh,
    set(level, color, activity, sleeping = false) {
      fill.setXYZW(0, level, color.r, color.g, color.b);
      fill.needsUpdate = true;
      anim.setY(0, activity);
      anim.setW(0, sleeping ? 2 : 0);
      anim.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      mesh.dispose();
      mesh.removeFromParent();
    },
  };
}
