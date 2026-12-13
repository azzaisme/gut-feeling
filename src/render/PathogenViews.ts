/**
 * Residual pathogens and immunity in the world (spec §9.1, §9.3, §12.2):
 * - three distinct patch silhouettes — opportunist blobs (spiky plum balls), invasive filaments
 *   (writhing orange-tipped strands), resilient biofilm islands (flat crusted mats with spines) —
 *   scaled by strength, each with a pulsing hatched danger halo on the ground;
 * - mucus: a pearly film spreading from each region's mucus repair socket while it takes up mucus,
 *   and a translucent pearl coating over coated patches;
 * - defensive colonies: a soft 10 m suppression halo while fed;
 * - immune orders: 3 soft ivory white blood cells per order that travel the walkable spline from the
 *   immune entry, surround the patch with a squishy engulf motion, then retract into the tissue;
 * - cleared patches fade with a small confirmation pulse; immune hits emit gentle pulses.
 * Everything is instanced (≤ 9 draws, only those with instances are drawn) and pooled; the instance
 * buffers are rebuilt at sim rate (4 Hz) and animated per frame from the last snapshot.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Euler,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three';
import { PATHOGENS } from '../data/balance';
import { defenceActive } from '../sim/Pathogens';
import type { ImmuneOrder, PathogenPatch, RegionId } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { mergeParts, wobble, type Part } from './GeometryKit';
import { microbeMaterial, type SharedUniforms } from './Materials';

const MAX_PATCHES = 48;
const MAX_CELLS = 3 * 4;
const MAX_PULSES = 24;
const MAX_HALOS = 64;

function opportunist(): BufferGeometry {
  const parts: Part[] = [{ geometry: wobble(new IcosahedronGeometry(0.62, 3), 0.14, 5), color: '#4a1f3a', color2: '#2e1426', glow: 0.12 }];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.399;
    const y = 0.15 + (i % 3) * 0.14;
    parts.push({ geometry: new ConeGeometry(0.07, 0.6, 10), color: '#e07a2a', glow: 0.85, position: [Math.cos(a) * 0.52, y, Math.sin(a) * 0.52], rotation: [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1] });
  }
  return mergeParts(parts);
}

function filament(): BufferGeometry {
  const parts: Part[] = [{ geometry: wobble(new SphereGeometry(0.45, 28, 20), 0.1, 4), color: '#552244', color2: '#341530', glow: 0.1, scale: [1, 0.55, 1] }];
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + (i % 2) * 0.3;
    const len = 0.9 + (i % 4) * 0.25;
    const tilt = 0.45 + (i % 3) * 0.18;
    parts.push({ geometry: new CapsuleGeometry(0.045, len, 4, 10), color: '#7a2a5a', glow: 0.25, position: [Math.cos(a) * 0.35, 0.25 + len * 0.35, Math.sin(a) * 0.35], rotation: [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt] });
    parts.push({ geometry: new SphereGeometry(0.08, 12, 8), color: '#ff8a3a', glow: 1, position: [Math.cos(a) * (0.35 + Math.sin(tilt) * len * 0.9), 0.25 + len * 0.82, Math.sin(a) * (0.35 + Math.sin(tilt) * len * 0.9)] });
  }
  return mergeParts(parts);
}

function biofilm(): BufferGeometry {
  const mat = new CircleGeometry(1.1, 36);
  mat.rotateX(-Math.PI / 2);
  const parts: Part[] = [
    { geometry: wobble(new SphereGeometry(1.0, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.16, 3), color: '#3e1a34', color2: '#5a3020', glow: 0.08, scale: [1.2, 0.28, 1] },
    { geometry: mat, color: '#2e1426', position: [0, 0.02, 0], scale: [1.25, 1, 1.05] },
  ];
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.2;
    const r = 0.25 + (i % 3) * 0.28;
    parts.push({ geometry: wobble(new SphereGeometry(0.16, 16, 12), 0.05, 6, i), color: '#6a3a2a', glow: 0.2, position: [Math.cos(a) * r, 0.22, Math.sin(a) * r * 0.85] });
    parts.push({ geometry: new ConeGeometry(0.05, 0.32, 8), color: '#ffa04a', glow: 0.9, position: [Math.cos(a) * r, 0.42, Math.sin(a) * r * 0.85] });
  }
  return mergeParts(parts);
}

/** Hatched danger halo: a ring of alternating wedges (hatching without a texture). */
function hatchRing(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const n = 14;
  for (let i = 0; i < n; i++) {
    const g = new RingGeometry(0.86, 1.0, 2, 1, (i / n) * Math.PI * 2, (Math.PI * 2) / n / 2.6);
    g.rotateX(-Math.PI / 2);
    parts.push(g);
  }
  const inner = new RingGeometry(0.55, 0.62, 28);
  inner.rotateX(-Math.PI / 2);
  parts.push(inner);
  let count = 0;
  for (const p of parts) count += (p.index ? p.index.count : p.getAttribute('position').count);
  const pos = new Float32Array(count * 3);
  let o = 0;
  for (const p of parts) {
    const ni = p.index ? p.toNonIndexed() : p;
    pos.set(ni.getAttribute('position').array as Float32Array, o * 3);
    o += ni.getAttribute('position').count;
    if (ni !== p) ni.dispose();
    p.dispose();
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  return g;
}

function softRing(inner: number): BufferGeometry {
  const g = new RingGeometry(inner, 1, 48, 2);
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const k = Math.max(0, 1 - Math.abs(r - (inner + 1) / 2) / ((1 - inner) / 2));
    col.set([k, k, k], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}

function filmDisc(): BufferGeometry {
  const g = new CircleGeometry(1, 80, 0, Math.PI * 2);
  g.rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    // Lobed edge so the film looks like it is spreading over folds, not a perfect circle.
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = Math.max(0, 1 - r * (0.85 + 0.15 * Math.sin(a * 5)));
    col.set([k, k, k], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}

/** White blood cell (M9): a fluffy ivory puffball; the friendly face is drawn by the microbe shader. */
function cellGeometry(): BufferGeometry {
  const parts: Part[] = [{ geometry: wobble(new IcosahedronGeometry(0.3, 3), 0.035, 6), color: '#fffaf4', color2: '#f4ece6', glow: 0.3 }];
  // Soft fluffy tufts all round (squishy, friendly — not weapons).
  for (let i = 0; i < 14; i++) {
    const y = 1 - ((i + 0.5) / 14) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399;
    parts.push({ geometry: new IcosahedronGeometry(0.1 + (i % 3) * 0.015, 0), color: '#ffffff', color2: '#f6f0ff', glow: 0.35, position: [Math.cos(a) * r * 0.3, y * 0.3, Math.sin(a) * r * 0.3] });
  }
  // M10: a halo of soft little spikes (the art target's fluffy puffball immune cells).
  for (let i = 0; i < 30; i++) {
    const y = 1 - ((i + 0.5) / 30) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399 + 0.4;
    const dir = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir);
    const e = new Euler().setFromQuaternion(q);
    parts.push({ geometry: new ConeGeometry(0.035, 0.16, 10), color: '#ffffff', color2: '#fff4fa', glow: 0.5, position: [dir.x * 0.36, dir.y * 0.36, dir.z * 0.36], rotation: [e.x, e.y, e.z] });
  }
  return mergeParts(parts);
}

const _o = new Object3D();
const _c = new Color();
const _v = new Vector3();
const KIND_INDEX: Record<PathogenPatch['kind'], number> = { opportunist: 0, filament: 1, biofilm: 2 };

interface PatchSnap {
  id: string;
  region: RegionId;
  kind: number;
  x: number;
  y: number;
  z: number;
  strength: number;
  coated: boolean;
  immune: boolean;
  phase: number;
}

interface CellOrder {
  order: ImmuneOrder;
  /** Real seconds since the snapshot. */
  age: number;
  target: PatchSnap | null;
}

interface Pulse {
  x: number;
  y: number;
  z: number;
  t: number;
  life: number;
  size: number;
  color: Color;
}

export class PathogenViews {
  private readonly kinds: InstancedMesh[];
  private readonly halos: InstancedMesh;
  private readonly coats: InstancedMesh;
  private readonly films: InstancedMesh;
  private readonly defence: InstancedMesh;
  private readonly cells: InstancedMesh;
  private readonly pulses: InstancedMesh;
  private readonly disposables: { dispose(): void }[] = [];
  private visible: ReadonlySet<string> | null = null;
  private patches: PatchSnap[] = [];
  private orders: CellOrder[] = [];
  private films_: { x: number; z: number; target: number; r: number; region: RegionId }[] = [];
  private defence_: { x: number; y: number; z: number; region: RegionId }[] = [];
  private readonly pulseList: Pulse[] = [];
  private readonly known = new Map<string, PatchSnap>();
  private readonly lastRemoved = new Map<string, number>();
  private priming = false;

  constructor(scene: Scene, uniforms: SharedUniforms = { time: { value: 0 }, heal: { value: 1 } }) {
    const bodyMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: new Color('#ff7a2a'), emissiveIntensity: 0.28 });
    this.kinds = [opportunist(), filament(), biofilm()].map((g, i) => {
      const m = new InstancedMesh(g, bodyMat, MAX_PATCHES);
      m.name = `pathogen-${['opportunist', 'filament', 'biofilm'][i]}`;
      m.frustumCulled = false;
      m.count = 0;
      m.setColorAt(0, new Color(1, 1, 1));
      scene.add(m);
      this.disposables.push(g);
      return m;
    });
    this.disposables.push(bodyMat);
    const ringMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
    const mk = (g: BufferGeometry, mat: MeshBasicMaterial | MeshStandardMaterial, cap: number, name: string) => {
      const m = new InstancedMesh(g, mat, cap);
      m.name = name;
      m.frustumCulled = false;
      m.count = 0;
      m.setColorAt(0, new Color(1, 1, 1));
      scene.add(m);
      this.disposables.push(g);
      return m;
    };
    this.halos = mk(hatchRing(), ringMat, MAX_PATCHES, 'pathogen-halos');
    const coatMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.15, transparent: true, opacity: 0.38, depthWrite: false, emissive: new Color('#ffffff'), emissiveIntensity: 0.15 });
    this.coats = mk(mergeParts([{ geometry: new SphereGeometry(1, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), color: '#f4f0ff', glow: 0.4 }]), coatMat, MAX_PATCHES, 'mucus-coats');
    const filmMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    this.films = mk(filmDisc(), filmMat, 8, 'mucus-films');
    this.defence = mk(softRing(0.9), ringMat, MAX_HALOS, 'defence-halos');
    // Fluffy white blood cells with cute faces (M9): the shared microbe program (boot-compiled).
    const cellMat = microbeMaterial(uniforms, 0.34, { roughness: 0.55, emissive: '#fff0e0', emissiveIntensity: 0.2 });
    this.disposables.push(cellMat);
    const cellGeo = cellGeometry();
    const cellAnim = new InstancedBufferAttribute(new Float32Array(MAX_CELLS * 4), 4);
    for (let i = 0; i < MAX_CELLS; i++) cellAnim.setXYZW(i, i * 1.7, 0.9, 1, 0);
    cellGeo.setAttribute('aAnim', cellAnim);
    this.cells = mk(cellGeo, cellMat, MAX_CELLS, 'immune-cells');
    this.pulses = mk(softRing(0.82), ringMat, MAX_PULSES, 'recovery-pulses');
    this.disposables.push(ringMat, coatMat, filmMat);
  }

  setVisibleRegions(regions: ReadonlySet<string>): void {
    this.visible = regions;
  }

  private shown(region: RegionId): boolean {
    return !this.visible || this.visible.has(region);
  }

  /** Rebuild snapshots from canonical state (sim rate). */
  sync(state: Readonly<WorldState>): void {
    const now = new Set<string>();
    const snaps: PatchSnap[] = [];
    const immuneTargets = new Set(state.immune.orders.filter((o) => o.phase === 'suppress').map((o) => o.patch));
    for (const p of state.patches) {
      if (!state.regions[p.region].unlocked) continue;
      now.add(p.id);
      const snap: PatchSnap = { id: p.id, region: p.region, kind: KIND_INDEX[p.kind], x: p.position[0], y: p.position[1], z: p.position[2], strength: p.strength, coated: p.coated > 0, immune: immuneTargets.has(p.id), phase: (p.id.length * 1.7 + p.position[0] * 0.31) % 6.28 };
      snaps.push(snap);
    }
    // Cleared patches: a small confirmation pulse where they were (spec §9.3).
    for (const [id, old] of this.known) {
      if (now.has(id) || this.lastRemoved.has(id)) continue;
      this.lastRemoved.set(id, 1);
      this.pushPulse(old.x, 0.05, old.z, 1.6, 3.2, '#9dffb0');
    }
    this.known.clear();
    for (const s of snaps) this.known.set(s.id, s);
    this.patches = snaps;
    this.orders = state.immune.orders.map((order) => ({ order: { ...order, path: order.path }, age: 0, target: snaps.find((s) => s.id === order.patch) ?? null }));
    // Mucus films around each repair socket, radius following the region's mucus delivery.
    const films: typeof this.films_ = [];
    for (const m of Object.values(state.machines)) {
      if (m.defId !== 'mucusSocket') continue;
      const r = state.regions[m.region];
      if (!r.unlocked) continue;
      const target = r.derived.m > 0 ? 3 + Math.min(1, r.derived.m / 0.25) * 6 + Math.max(0, r.barrier - 60) * 0.08 : 0;
      const prev = this.films_.find((f) => f.x === m.position[0] && f.z === m.position[2]);
      films.push({ x: m.position[0], z: m.position[2], target, r: prev?.r ?? 0, region: m.region });
    }
    this.films_ = films;
    this.defence_ = [];
    for (const m of Object.values(state.machines)) if (defenceActive(m)) this.defence_.push({ x: m.position[0], y: m.position[1], z: m.position[2], region: m.region });
  }

  private pushPulse(x: number, y: number, z: number, life: number, size: number, color: string): void {
    if (this.pulseList.length >= MAX_PULSES) this.pulseList.shift();
    this.pulseList.push({ x, y, z, t: 0, life, size, color: new Color(color) });
  }

  /** Position of the k-th cell of an order (spline travel, surround, retract). */
  private cellPosition(co: CellOrder, k: number, seconds: number, reducedMotion: boolean, out: Vector3): number {
    const o = co.order;
    const t = o.t + co.age;
    const path = o.path;
    const spread = (k - 1) * 0.9;
    if (o.phase === 'travel') {
      const f = Math.min(1, Math.max(0, t / o.eta - k * 0.06));
      // Catmull-Rom-ish walk along the polyline (smoothed by easing between points).
      const segs = path.length - 1;
      const u = f * segs;
      const i = Math.min(segs - 1, Math.floor(u));
      const a = path[i]!;
      const b = path[i + 1]!;
      const w = u - i;
      const e = w * w * (3 - 2 * w);
      out.set(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e);
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const len = Math.hypot(dx, dz) || 1;
      out.x += (-dz / len) * spread;
      out.z += (dx / len) * spread;
      out.y += reducedMotion ? 0 : Math.abs(Math.sin(seconds * 7 + k)) * 0.25;
      return 1;
    }
    const tgt = co.target;
    const [px, , pz] = path[path.length - 1]!;
    const cx = tgt?.x ?? px;
    const cz = tgt?.z ?? pz;
    if (o.phase === 'suppress') {
      // Surround: orbit and press in (engulf), squishing as they close.
      const ang = (k / 3) * Math.PI * 2 + (reducedMotion ? 0 : seconds * 0.9);
      const press = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(seconds * 3.2 + k * 2.1);
      const r = 0.9 + (tgt ? Math.sqrt(tgt.strength) * 0.12 : 0.4) - press * 0.35;
      out.set(cx + Math.cos(ang) * r, 0.45 + press * 0.1, cz + Math.sin(ang) * r);
      return 1 + press * 0.18;
    }
    // Retract: sink back into the tissue and dissolve.
    const f = Math.min(1, t / 3);
    const ang = (k / 3) * Math.PI * 2;
    out.set(cx + Math.cos(ang) * (1.1 + f * 0.6), 0.45 - f * 0.6, cz + Math.sin(ang) * (1.1 + f * 0.6));
    return Math.max(0.05, 1 - f);
  }

  animate(seconds: number, dt: number, reducedMotion: boolean): void {
    // Patches: bodies (by kind), halos, coats.
    const counts = [0, 0, 0];
    let halos = 0;
    let coats = 0;
    for (const p of this.patches) {
      if (!this.shown(p.region)) continue;
      const s = 0.55 + Math.sqrt(Math.max(0, p.strength)) * 0.16;
      const writhe = reducedMotion ? 0 : Math.sin(seconds * (p.kind === 1 ? 2.6 : 1.3) + p.phase);
      const squash = p.immune && !reducedMotion ? 0.85 + 0.1 * Math.sin(seconds * 6 + p.phase) : 1;
      const mesh = this.kinds[p.kind]!;
      const i = counts[p.kind]!++;
      _o.position.set(p.x, p.y, p.z);
      _o.rotation.set(p.kind === 1 ? writhe * 0.08 : 0, p.phase + (reducedMotion ? 0 : seconds * (p.kind === 1 ? 0.25 : 0.06)), p.kind === 1 ? writhe * 0.06 : 0);
      _o.scale.set(s * squash, s * (p.kind === 0 ? 0.8 + writhe * 0.04 : 1) * squash, s * squash);
      _o.updateMatrix();
      mesh.setMatrixAt(i, _o.matrix);
      mesh.setColorAt(i, _c.setRGB(1, 1, 1).multiplyScalar(p.coated ? 0.8 : 1));
      if (halos < MAX_PATCHES) {
        const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(seconds * 2.2 + p.phase);
        _o.position.set(p.x, p.y + 0.04, p.z);
        _o.rotation.set(0, reducedMotion ? 0 : seconds * 0.15 + p.phase, 0);
        const hs = s * 1.55 + pulse * 0.2;
        _o.scale.set(hs, 1, hs);
        _o.updateMatrix();
        this.halos.setMatrixAt(halos, _o.matrix);
        this.halos.setColorAt(halos, _c.setRGB(1, 0.42 + pulse * 0.1, 0.12).multiplyScalar(0.3 + 0.3 * pulse));
        halos++;
      }
      if (p.coated && coats < MAX_PATCHES) {
        _o.position.set(p.x, p.y, p.z);
        _o.rotation.set(0, 0, 0);
        const cs = s * 1.25;
        _o.scale.set(cs, cs * 0.7, cs);
        _o.updateMatrix();
        this.coats.setMatrixAt(coats++, _o.matrix);
      }
    }
    for (let k = 0; k < 3; k++) this.finish(this.kinds[k]!, counts[k]!);
    this.finish(this.halos, halos);
    this.finish(this.coats, coats);

    // Mucus films spreading from repair sockets.
    let films = 0;
    for (const f of this.films_) {
      f.r += (f.target - f.r) * Math.min(1, dt * 0.25);
      if (f.r < 0.2 || !this.shown(f.region)) continue;
      _o.position.set(f.x, 0.03, f.z);
      _o.rotation.set(0, reducedMotion ? 0 : seconds * 0.02, 0);
      _o.scale.set(f.r, 1, f.r);
      _o.updateMatrix();
      this.films.setMatrixAt(films, _o.matrix);
      this.films.setColorAt(films, _c.set('#f2ecff'));
      films++;
    }
    this.finish(this.films, films);

    // Defensive colonies' 10 m suppression halos.
    let def = 0;
    for (const d of this.defence_) {
      if (!this.shown(d.region) || def >= MAX_HALOS) continue;
      const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(seconds * 1.4 + d.x);
      _o.position.set(d.x, d.y + 0.05, d.z);
      _o.rotation.set(0, 0, 0);
      _o.scale.set(PATHOGENS.defenceRadius, 1, PATHOGENS.defenceRadius);
      _o.updateMatrix();
      this.defence.setMatrixAt(def, _o.matrix);
      this.defence.setColorAt(def, _c.setRGB(0.55, 1, 0.6).multiplyScalar(0.18 + pulse * 0.12));
      def++;
    }
    this.finish(this.defence, def);

    // White blood cells.
    let cells = 0;
    for (const co of this.orders) {
      co.age += dt;
      if (!this.shown(co.order.region)) continue;
      for (let k = 0; k < 3 && cells < MAX_CELLS; k++) {
        const sc = this.cellPosition(co, k, seconds, reducedMotion, _v);
        _o.position.copy(_v);
        _o.rotation.set(0, seconds * 0.7 + k, 0);
        const squish = reducedMotion ? 1 : 1 + 0.12 * Math.sin(seconds * 5 + k * 1.7);
        _o.scale.set(sc * squish * 1.4, (sc / squish) * 0.9 * 1.4, sc * squish * 1.4);
        _o.position.y += 0.14;
        _o.updateMatrix();
        this.cells.setMatrixAt(cells, _o.matrix);
        this.cells.setColorAt(cells, _c.setRGB(1, 1, 1));
        cells++;
      }
      // Gentle engulf pulses while suppressing (non-gory, soft).
      if (co.order.phase === 'suppress' && co.target && !reducedMotion && Math.floor((seconds + dt) * 1.5) !== Math.floor(seconds * 1.5)) this.pushPulse(co.target.x, 0.06, co.target.z, 0.9, 2.2, '#fff4e0');
    }
    this.finish(this.cells, cells);

    // Pulses.
    let pn = 0;
    for (let i = this.pulseList.length - 1; i >= 0; i--) {
      const p = this.pulseList[i]!;
      p.t += dt;
      if (p.t >= p.life) {
        this.pulseList.splice(i, 1);
        continue;
      }
    }
    for (const p of this.pulseList) {
      const f = p.t / p.life;
      _o.position.set(p.x, p.y, p.z);
      _o.rotation.set(0, 0, 0);
      const sc = 0.4 + f * p.size;
      _o.scale.set(sc, 1, sc);
      _o.updateMatrix();
      this.pulses.setMatrixAt(pn, _o.matrix);
      this.pulses.setColorAt(pn, _c.copy(p.color).multiplyScalar(1 - f));
      pn++;
    }
    this.finish(this.pulses, pn);
    if (this.lastRemoved.size > 64) this.lastRemoved.clear();
  }

  private finish(m: InstancedMesh, n: number): void {
    if (this.priming) n = Math.max(1, n);
    m.count = n;
    m.visible = n > 0;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /** Make every batch drawable once so the boot warm-up compiles its program. */
  primeForWarmup(on: boolean): void {
    this.priming = on;
    for (const m of [...this.kinds, this.halos, this.coats, this.films, this.defence, this.cells, this.pulses]) {
      m.count = on ? 1 : 0;
      m.visible = on;
      if (on) {
        _o.position.set(0, -50, 0);
        _o.scale.set(1, 1, 1);
        _o.rotation.set(0, 0, 0);
        _o.updateMatrix();
        m.setMatrixAt(0, _o.matrix);
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const m of [...this.kinds, this.halos, this.coats, this.films, this.defence, this.cells, this.pulses]) {
      m.removeFromParent();
      m.dispose();
    }
    for (const d of this.disposables) d.dispose();
  }

  /** Counts for tests / perf overlay. */
  get stats(): { patches: number; cells: number; films: number; defence: number } {
    return { patches: this.kinds.reduce((t, m) => t + (m.visible ? m.count : 0), 0), cells: this.cells.visible ? this.cells.count : 0, films: this.films.visible ? this.films.count : 0, defence: this.defence.visible ? this.defence.count : 0 };
  }
}
