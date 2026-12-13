/**
 * Procedural living-organism models for every Stage 1 structure (spec §12.2 machine bible).
 * Each model is one merged opaque "body" geometry plus an optional translucent "sac", built once
 * and drawn with InstancedMesh. Origin = ground centre; local −z is the machine's back.
 */
import {
  BufferGeometry,
  
  CircleGeometry,
  
  
  IcosahedronGeometry,
  
  
  
  OctahedronGeometry,
  Shape,
  ExtrudeGeometry,
  TorusKnotGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector2,
  Vector3,
} from 'three';
import { RESOURCES } from '../data/resources';
import { addMucusPours, tessellationScale, seg, mergeParts, wobble, type Part, capsule, cone, cylinder, latheOf, sphere, torus, tube } from './GeometryKit';

export interface MachineModel {
  body: BufferGeometry;
  sac: BufferGeometry | null;
}

const lathe = (pts: [number, number][], seg = 40) => latheOf(pts.map(([x, y]) => new Vector2(x, y)), seg);


/** Organic lattice rib: a thin tube along a smooth curve through `pts` (M9 glass-organism frames). */
function rib(pts: [number, number, number][], radius: number, color: string, glow = 0, segments = 24): Part {
  const curve = new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal');
  return { geometry: tube(curve, segments, radius, 10, false), color, glow };
}

/** aGlow offset marking organic-frame parts (caramel/pearl translucent look in the body shader, M11). */
/** M13: opaque machine bodies get baked sphere-occluder AO + ground contact; gloop: blobby swell + melted base. */
// Mucus amount follows the tier tessellation: Low 2 pours / 4 drips, Medium 3 / 5, High 4 / 7.
const tierCount = (n: number) => Math.max(1, Math.round(n * Math.min(1, tessellationScale() / 1.25 + 0.15)));
const mergeBody = (parts: Part[]) => mergeParts(parts, { ao: {}, goop: GOOP, drips: tierCount(DRIPS) });
/** Thick mucus pours per machine (reference: things covered in goo); the mucus gland pours a curtain. */
export const POURS = 4;
const POUR_OVERRIDES: Record<string, { count: number; thickness: number }> = { mucusGland: { count: 9, thickness: 1.5 } };
/** Wraps a model builder: pours sampled from body + glass shell, merged into the body. */
function withMucus(key: string, build: () => MachineModel): () => MachineModel {
  return () => {
    const m = build();
    const o = POUR_OVERRIDES[key] ?? { count: POURS, thickness: 1 };
    // Glass machines keep their domes clean (like the reference): a goo collar oozes out where the
    // dome sits and runs from there down the body to the floor. Opaque machines pour from high up.
    let collar: { y: number; r: number } | undefined;
    if (m.sac) {
      m.sac.computeBoundingBox();
      const yb = m.sac.boundingBox!.min.y + 0.04;
      const pos = m.sac.getAttribute('position');
      let r = 0;
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - yb) < 0.08) r = Math.max(r, Math.hypot(pos.getX(i), pos.getZ(i)));
      if (yb > 0.15 && r > 0.15) collar = { y: yb, r };
    }
    m.body = addMucusPours(m.body, [m.body], tierCount(o.count), o.thickness, collar);
    return m;
  };
}
/** Mucus drips per machine body (hanging from overhangs; some string down to the floor). */
export const DRIPS = 7;
/** Gloop amount for machine bodies (fraction of each part's radius). */
export const GOOP = 0.18;

export const FRAME = 2;
/** aGlow offset marking metal parts (M13 material family: metalness 0.92, roughness 0.34). */
export const METAL = 4;

/**
 * Tapered organic strut (M11 filigree frames): a tube along a smooth curve whose radius eases from
 * `r0` (start) to `r1` (end) with a slight swelling in the middle — thicker at the root, like the
 * art target's honey lattice. Marked as an organic frame (see FRAME).
 */
export function strut(pts: [number, number, number][], r0: number, r1: number, color: string, glow = 0.2, segments = 20, radial = 12, color2?: string): Part {
  const curve = new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal');
  // M13: per-tier tessellation (authored counts × tier scale, capped by size).
  segments = seg(segments, 3, curve.getLength());
  radial = seg(radial, 4, Math.PI * 2 * Math.max(r0, r1) * 1.18);
  const g = new TubeGeometry(curve, segments, 1, radial, false);
  const pos = g.getAttribute('position');
  const p = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, p);
    const r = (r0 + (r1 - r0) * t) * (1 + 0.18 * Math.sin(t * Math.PI));
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      pos.setXYZ(k, p.x + (pos.getX(k) - p.x) * r, p.y + (pos.getY(k) - p.y) * r, p.z + (pos.getZ(k) - p.z) * r);
    }
  }
  return color2 ? { geometry: g, color, color2, glow: FRAME + glow } : { geometry: g, color, glow: FRAME + glow };
}

/** A small rounded joint blob where struts meet (organic frame). */
function node(p: [number, number, number], r: number, color: string, glow = 0.2): Part {
  return { geometry: sphere(r, 16, 12), color, glow: FRAME + glow, position: p };
}

/**
 * Filigree cage over a lathe-like profile (M11, art target honey frame): `n` meridians that weave
 * left/right, joined by bowed cross-struts at the given profile rows so the openings read as
 * rounded organic holes rather than a grid; thick at the base, fine near the crown, with blobby
 * joints. Profile = [radius, y] from base to crown.
 */
export function filigreeCage(n: number, profile: [number, number][], rBase: number, rTop: number, color: string, opts: { rows?: number[]; weave?: number; glow?: number; offset?: number; color2?: string } = {}): Part[] {
  const out: Part[] = [];
  const rows = opts.rows ?? [1, 2];
  const weave = opts.weave ?? 0.18;
  const glow = opts.glow ?? 0.2;
  const off = opts.offset ?? 0;
  const last = profile.length - 1;
  const at = (i: number, k: number): [number, number, number] => {
    const [r, y] = profile[k]!;
    const a = (i / n) * Math.PI * 2 + off + weave * Math.sin(k * 1.7 + i * 2.3) * (k > 0 && k < last ? 1 : 0.3);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  for (let i = 0; i < n; i++) {
    const pts = profile.map((_, k) => at(i, k));
    // Meridians stop just short of the crown on alternate ribs (fewer converging struts).
    const end = i % 2 === 1 ? pts.slice(0, -1) : pts;
    out.push(strut(end, rBase, rTop, color, glow, 29, 12, opts.color2));
  }
  rows.forEach((k, ri) => {
    const rad = rBase + (rTop - rBase) * (k / last);
    for (let i = 0; i < n; i++) {
      // Alternate rows skip alternate cells, so openings vary in size (filigree, not a grid).
      if ((i + ri) % 3 === 2 && ri > 0) continue;
      const a = at(i, k);
      const b = at(i + 1, k);
      const bow = (ri % 2 === 0 ? 1 : -1) * (0.1 + 0.05 * Math.sin(i * 3.1)) * (profile[k]![0] * 0.35 + 0.2);
      const mid: [number, number, number] = [(a[0] + b[0]) * 0.53, (a[1] + b[1]) / 2 + bow, (a[2] + b[2]) * 0.53];
      out.push(strut([a, mid, b], rad * 0.72, rad * 0.72, color, glow, 13, 10, opts.color2));
      out.push(node(a, rad * 1.25, color, glow));
    }
  });
  return out;
}

/** Splayed tapered root legs (organic frame), planting a frame into the tissue. */
export function frameRoots(n: number, r0: number, r1: number, y0: number, thick: number, color: string, offset = 0, color2?: string): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + offset;
    const c = Math.cos(a), s = Math.sin(a);
    const rr = r1 * (0.85 + 0.3 * ((i * 7) % 3) / 2);
    out.push(strut([[c * r0, y0, s * r0], [c * (r0 * 0.6 + rr * 0.4), y0 * 0.5, s * (r0 * 0.6 + rr * 0.4)], [c * rr, 0.12, s * rr], [c * (rr + 0.25), 0.02, s * (rr + 0.25)]], thick, thick * 0.35, color, 0.15, 16, 12, color2));
  }
  return out;
}

/** `n` arches over a lathe-like dome: each follows (r(t), y(t)) at angle a, bowing slightly. */
function domeArches(n: number, profile: [number, number][], radius: number, color: string, twist = 0.25, offset = 0): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + offset;
    const pts = profile.map(([r, y], k): [number, number, number] => {
      const a = a0 + twist * Math.sin((k / Math.max(1, profile.length - 1)) * Math.PI);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
    out.push(strut(pts, radius * 1.9, radius * 1.1, color, 0.35, 26));
  }
  return out;
}

function rootPad(radius: number, color = '#f08a8a'): Part {
  // M10: a glowing organic root pad (warm, lit from within) instead of a dark base.
  return { geometry: wobble(cylinder(radius, radius * 1.15, 0.18, 40, 1), 0.05, 2.2), color, color2: '#ffb090', glow: 0.35, position: [0, 0.07, 0] };
}

function collector(): MachineModel {
  const funnel = lathe([[0.5, 0], [0.55, 0.3], [0.5, 0.8], [0.62, 1.3], [0.95, 1.85], [1.4, 2.35], [1.5, 2.45], [1.38, 2.5]], 56);
  return {
    body: mergeBody([
      rootPad(1.35),
      { geometry: wobble(funnel, 0.04, 3), color: '#f59a92', color2: '#d8687e' },
      { geometry: torus(1.42, 0.09, 16, 72), color: '#ffcf8a', glow: 0.9, position: [0, 2.47, 0], rotation: [Math.PI / 2, 0, 0] },
      // Root tendrils.
      ...[0, 1, 2, 3, 4].map((i): Part => ({ geometry: capsule(0.1, 0.9, 6, 12), color: '#c8546c', position: [Math.cos(i * 1.256) * 0.9, 0.18, Math.sin(i * 1.256) * 0.9], rotation: [Math.PI / 2, 0, i * 1.256 + Math.PI / 2] })),
    ]),
    // Glass capture sac (live liquid = the food it holds).
    sac: mergeParts([{ geometry: sphere(0.85, 44, 32), color: '#ffe0e8', position: [0, 1.05, 0], scale: [1, 0.85, 1] }]),
  };
}

function digester(): MachineModel {
  const seg = (x: number, r: number): Part => ({ geometry: sphere(r, 40, 28), color: '#ffe2ea', position: [x, 0.95, 0], scale: [1, 0.85, 0.9] });
  const lobe = (res: 'sugar' | 'amino' | 'lipid' | 'fibre', p: [number, number, number]): Part => ({ geometry: sphere(0.28, 24, 20), color: RESOURCES[res].color, glow: 0.8, position: p });
  return {
    body: mergeBody([
      rootPad(1.5),
      // Muscular segment rings and a cradle hold three glass stomach segments (live liquid).
      { geometry: torus(0.66, 0.07, 12, 48), color: '#e0708a', glow: 0.1, position: [-0.42, 0.95, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 0.86, 1] },
      { geometry: torus(0.66, 0.07, 12, 48), color: '#e0708a', glow: 0.1, position: [0.42, 0.95, 0], rotation: [0, Math.PI / 2, 0], scale: [1, 0.86, 1] },
      { geometry: torus(0.6, 0.05, 12, 48), color: '#f4a0b0', position: [-1.2, 0.95, 0], rotation: [0, Math.PI / 2, 0], scale: [0.85, 0.72, 1] },
      { geometry: torus(0.6, 0.05, 12, 48), color: '#f4a0b0', position: [1.2, 0.95, 0], rotation: [0, Math.PI / 2, 0], scale: [0.85, 0.72, 1] },
      rib([[-1.5, 0.1, 0], [-0.9, 0.45, 0.45], [0, 0.35, 0.62], [0.9, 0.45, 0.45], [1.5, 0.1, 0]], 0.07, '#d85a78'),
      rib([[-1.5, 0.1, 0], [-0.9, 0.45, -0.45], [0, 0.35, -0.62], [0.9, 0.45, -0.45], [1.5, 0.1, 0]], 0.07, '#d85a78'),
      lobe('sugar', [1.45, 0.62, 0.3]),
      lobe('amino', [0.8, 0.52, 1.15]),
      lobe('lipid', [-0.4, 0.52, 1.2]),
      lobe('fibre', [-1.45, 0.62, 0.3]),
      { geometry: lathe([[0.35, 0], [0.3, 0.3], [0.42, 0.55]], 28), color: '#e8848a', position: [0, 0.55, -1.0], rotation: [-Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([seg(-0.85, 0.72), seg(0, 0.86), seg(0.85, 0.72)]),
  };
}

function vacuole(): MachineModel {
  return {
    body: mergeBody([
      rootPad(0.95),
      { geometry: lathe([[0.75, 0], [0.8, 0.15], [0.55, 0.4], [0.35, 0.5]], 40), color: '#ee8a8e', color2: '#c85a72' },
      { geometry: torus(0.62, 0.05, 12, 48), color: '#fff0f4', glow: 0.6, position: [0, 1.0, 0], rotation: [Math.PI / 2, 0, 0] },
      // Cradle ribs and a crown nub on the clear bladder.
      ...domeArches(4, [[0.6, 0.35], [0.88, 0.85], [0.82, 1.45], [0.42, 1.92], [0.0, 2.02]], 0.035, '#f8c8d4', 0.2, 0.4),
      { geometry: sphere(0.1, 16, 12), color: '#bff8ff', glow: 1, position: [0, 2.04, 0] },
    ]),
    sac: mergeParts([{ geometry: sphere(0.92, 52, 36), color: '#eafcff', position: [0, 1.1, 0], scale: [1, 0.95, 1] }]),
  };
}

function starterColony(): MachineModel {
  return {
    body: mergeBody([
      { geometry: wobble(cylinder(1.15, 1.3, 0.24, 48, 1), 0.06, 2.6), color: '#c86070', color2: '#a04860', position: [0, 0.1, 0] },
      { geometry: wobble(sphere(0.75, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), 0.05, 3), color: '#a8c070', color2: '#7aa050', glow: 0.25, position: [0, 0.18, 0], scale: [1.2, 0.35, 1.2] },
    ]),
    sac: null,
  };
}

function relay(): MachineModel {
  return {
    body: mergeBody([
      rootPad(0.45),
      { geometry: cylinder(0.12, 0.2, 0.45, 16), color: '#c9706a', position: [0, 0.3, 0] },
      { geometry: new TorusKnotGeometry(0.22, 0.07, 48, 8, 2, 3), color: '#f0a08c', glow: 0.5, position: [0, 0.55, 0] },
    ]),
    sac: null,
  };
}

function distributor(): MachineModel {
  return {
    body: mergeBody([
      rootPad(0.75),
      { geometry: capsule(0.2, 0.5, 8, 20), color: '#f09a96', color2: '#d26c80', position: [0, 0.4, -0.25], rotation: [Math.PI / 2.6, 0, 0] },
      { geometry: capsule(0.16, 0.5, 8, 20), color: '#f09a96', color2: '#d26c80', position: [-0.3, 0.42, 0.3], rotation: [-Math.PI / 2.8, 0, Math.PI / 5] },
      { geometry: capsule(0.16, 0.5, 8, 20), color: '#f09a96', color2: '#d26c80', position: [0.3, 0.42, 0.3], rotation: [-Math.PI / 2.8, 0, -Math.PI / 5] },
      // Glossy pearl node (opaque: small fittings stay one draw per model — performance budget).
      { geometry: sphere(0.3, 28, 20), color: '#ffe8e0', glow: 0.55, position: [0, 0.52, 0] },
    ]),
    sac: null,
  };
}

function uptakeSocket(): MachineModel {
  const bristles: Part[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    bristles.push({ geometry: capsule(0.06, 0.32, 4, 12), color: '#ffb1a0', glow: 0.5, position: [Math.cos(a) * 0.62, 0.38, Math.sin(a) * 0.62], rotation: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] });
  }
  return {
    body: mergeBody([
      { geometry: lathe([[0.85, 0], [0.8, 0.2], [0.55, 0.32], [0.25, 0.12], [0.0, 0.08]], 44), color: '#f0909a', color2: '#ffb4a0', glow: 0.2 },
      ...bristles,
    ]),
    sac: null,
  };
}

function fibreOverflow(): MachineModel {
  const fringe: Part[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    fringe.push({ geometry: cone(0.08, 0.55, 10), color: RESOURCES.fibre.color, glow: 0.4, position: [Math.cos(a) * 0.55, 0.42, Math.sin(a) * 0.55], rotation: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
  }
  return {
    body: mergeBody([{ geometry: lathe([[0.8, 0], [0.75, 0.22], [0.45, 0.3], [0.2, 0.05], [0, 0.02]], 40), color: '#e89a80', color2: '#c87060', glow: 0.2 }, ...fringe]),
    sac: null,
  };
}

function wasteDrain(): MachineModel {
  const gills: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    gills.push({ geometry: sphere(0.16, 16, 12), color: '#6d4a4f', position: [Math.cos(a) * 0.62, 0.18, Math.sin(a) * 0.62], scale: [1.6, 0.6, 0.6], rotation: [0, -a, 0] });
  }
  return {
    body: mergeBody([
      { geometry: lathe([[0.85, 0], [0.82, 0.2], [0.5, 0.26], [0.3, 0.0]], 44), color: '#8a5a5a', color2: '#5f3d44' },
      { geometry: cylinder(0.32, 0.32, 0.02, 32), color: '#24141a', position: [0, 0.03, 0] },
      ...gills,
    ]),
    sac: null,
  };
}

// ---- Stage 2 models (spec §12.2 machine bible) ----

/** Y-shaped living node whose two outlet lobes contract with the output ratio (port buds scale). */
function splitter(): MachineModel {
  return {
    body: mergeBody([
      rootPad(0.8),
      { geometry: capsule(0.24, 0.55, 8, 24), color: '#f3a49a', color2: '#d4707e', position: [0, 0.45, -0.3], rotation: [Math.PI / 2.4, 0, 0] },
      { geometry: wobble(sphere(0.3, 28, 20), 0.03, 6), color: '#ffb8a8', color2: '#e88a90', glow: 0.4, position: [-0.42, 0.5, 0.35], scale: [1, 0.9, 1.25] },
      { geometry: wobble(sphere(0.3, 28, 20), 0.03, 6, 2), color: '#ffb8a8', color2: '#e88a90', glow: 0.4, position: [0.42, 0.5, 0.35], scale: [1, 0.9, 1.25] },
      // Muscular ring that sets the ratio.
      { geometry: sphere(0.33, 28, 20), color: '#ffe4d4', glow: 0.6, position: [0, 0.58, 0] },
      { geometry: torus(0.3, 0.06, 12, 40), color: '#c8506e', position: [0, 0.58, 0.1], rotation: [Math.PI / 2.4, 0, 0] },
    ]),
    sac: null,
  };
}

/** Inverted Y: two translucent inlet sacs and a single rhythmic outlet. */
function merger(): MachineModel {
  return {
    body: mergeBody([
      rootPad(0.8),
      { geometry: capsule(0.2, 0.45, 8, 24), color: '#e39383', color2: '#c66e6e', position: [-0.35, 0.42, -0.3], rotation: [-Math.PI / 2.6, 0, -Math.PI / 6] },
      { geometry: capsule(0.2, 0.45, 8, 24), color: '#e39383', color2: '#c66e6e', position: [0.35, 0.42, -0.3], rotation: [-Math.PI / 2.6, 0, Math.PI / 6] },
      { geometry: lathe([[0.32, 0], [0.26, 0.25], [0.2, 0.45], [0.26, 0.6]], 32), color: '#f0a890', glow: 0.55, position: [0, 0.5, 0.35], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      { geometry: sphere(0.3, 28, 20), color: '#ffe0cc', glow: 0.3, position: [-0.5, 0.55, -0.45] },
      { geometry: sphere(0.3, 28, 20), color: '#ffe0cc', glow: 0.3, position: [0.5, 0.55, -0.45] },
    ]),
  };
}

/** Brush-like villus cup that draws particles into the tissue beneath. */
function absorptionNode(): MachineModel {
  const brush: Part[] = [];
  for (let ring = 0; ring < 2; ring++) {
    const n = ring === 0 ? 14 : 8;
    const r = ring === 0 ? 0.72 : 0.38;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.2;
      const h = 0.55 + ring * 0.25;
      brush.push({ geometry: capsule(0.07, h, 4, 12), color: ring === 0 ? '#ffb3a0' : '#9ff0d8', glow: 0.6, position: [Math.cos(a) * r, 0.35 + h / 2, Math.sin(a) * r], rotation: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3] });
    }
  }
  return {
    body: mergeBody([
      { geometry: lathe([[0.95, 0], [0.9, 0.22], [0.7, 0.38], [0.3, 0.3], [0, 0.22]], 48), color: '#f0909a', color2: '#ffb4a0', glow: 0.2 },
      ...brush,
    ]),
    sac: null,
  };
}

/** Layered translucent filtering organ with a cyan clean-water sac and a separate waste port. */
function waterRecycler(): MachineModel {
  const layers: Part[] = [];
  for (let i = 0; i < 4; i++) {
    layers.push({ geometry: wobble(cylinder(0.75 - i * 0.08, 0.8 - i * 0.08, 0.22, 44, 1), 0.03, 5, i), color: i % 2 ? '#c98a8a' : '#e3a69a', color2: '#b07074', glow: 0.25, position: [0.25, 0.35 + i * 0.3, -0.1] });
  }
  return {
    body: mergeBody([
      rootPad(1.25),
      ...layers,
      { geometry: lathe([[0.18, 0], [0.24, 0.3], [0.16, 0.5]], 24), color: '#6d4a4f', position: [1.1, 0.2, 0.4], rotation: [0, 0, -Math.PI / 2] },
      { geometry: torus(0.5, 0.05, 12, 40), color: '#9ff5ff', glow: 0.9, position: [-0.75, 1.0, 0.2], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      { geometry: sphere(0.55, 36, 28), color: '#7fe8ff', glow: 0.55, position: [-0.75, 0.95, 0.2], scale: [1, 1.15, 1] },
      { geometry: sphere(0.7, 36, 24), color: '#ffd9cc', glow: 0.15, position: [0.25, 1.55, -0.1], scale: [1, 0.45, 1] },
    ]),
  };
}

function colonyPad(color: string, color2: string): Part[] {
  return [
    { geometry: wobble(cylinder(1.15, 1.3, 0.24, 48, 1), 0.06, 2.6), color: '#c86070', color2: '#a04860', position: [0, 0.1, 0] },
    { geometry: wobble(sphere(0.75, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), 0.05, 3), color, color2, glow: 0.2, position: [0, 0.18, 0], scale: [1.2, 0.32, 1.2] },
  ];
}

/** Generalist guild: rounded buds on a root pad. */
function generalistColony(): MachineModel {
  const buds: Part[] = [];
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    buds.push({ geometry: sphere(0.22 + (i % 3) * 0.05, 24, 16), color: '#f6c48a', color2: '#e8a070', glow: 0.35, position: [Math.cos(a) * 0.6, 0.32, Math.sin(a) * 0.6] });
  }
  return { body: mergeBody([...colonyPad('#b8c878', '#88a858'), ...buds]), sac: null };
}

/** Fibre guild: a forest of thin swaying filaments. */
function fibreColony(): MachineModel {
  const fil: Part[] = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.399;
    const r = 0.25 + (i % 4) * 0.22;
    const h = 0.8 + (i % 5) * 0.22;
    fil.push({ geometry: capsule(0.045, h, 4, 10), color: '#8fe07a', color2: '#5fae54', glow: 0.5, position: [Math.cos(a) * r, 0.3 + h / 2, Math.sin(a) * r], rotation: [Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18] });
  }
  return { body: mergeBody([...colonyPad('#8cbc60', '#5f9a48'), ...fil]), sac: null };
}

/** Protein guild: stacked capsule cells. */
function proteinColony(): MachineModel {
  const caps: Part[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257;
    for (let k = 0; k < 3; k++) {
      caps.push({ geometry: capsule(0.15, 0.22, 6, 16), color: '#f08ab8', color2: '#c65a8c', glow: 0.4, position: [Math.cos(a) * 0.62, 0.34 + k * 0.34, Math.sin(a) * 0.62], rotation: [0, 0, Math.PI / 2 + k * 0.4] });
    }
  }
  return { body: mergeBody([...colonyPad('#e890b0', '#c06890'), ...caps]), sac: null };
}

/** Tissue seep: a wet cleft in the floor that wells clean water. */
function waterSeep(): MachineModel {
  const lips: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    lips.push({ geometry: sphere(0.2, 20, 16), color: '#d98a80', position: [Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6], scale: [1.4, 0.6, 0.8], rotation: [0, -a, 0] });
  }
  return {
    body: mergeBody([{ geometry: lathe([[0.85, 0], [0.8, 0.18], [0.45, 0.22], [0.25, 0.06], [0, 0.04]], 44), color: '#c9776e', color2: '#a65a5c' }, ...lips]),
    sac: mergeParts([{ geometry: sphere(0.4, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), color: '#7fe8ff', glow: 0.6, position: [0, 0.05, 0], scale: [1, 0.5, 1] }]),
  };
}

// ---- Stage 3 models (spec §12.2 machine bible) ----

/** Fermenter: a big glowing amber glass dome (bubble chamber) in a rooted lattice, with a liquid (SCFA) spout and a gas chimney. */
function fermenter(): MachineModel {
  const prof: [number, number][] = [[1.3, 0], [1.35, 0.25], [1.25, 0.6], [1.05, 1.4], [0.85, 2.0], [0.55, 2.4], [0.3, 2.55]];
  const bell = lathe(prof, 60);
  // M11: a honey/caramel filigree frame over the glass (weaving meridians, bowed cross-struts,
  // blobby joints; thick at the base, fine at the crown) on splayed root legs.
  // M12: the cage hugs the glass so the dome reads as one glowing vessel.
  const archProf: [number, number][] = [[1.42, 0.42], [1.43, 0.95], [1.3, 1.6], [1.08, 2.2], [0.75, 2.64], [0.34, 2.96]];
  const caramel = '#e8a070';
  const caramel2 = '#d88472';
  return {
    body: mergeBody([
      rootPad(1.5),
      { geometry: wobble(lathe([[1.45, 0], [1.42, 0.3], [1.3, 0.45], [0, 0.45]], 56), 0.04, 2.5), color: '#d86a7e', color2: '#b04a66', position: [0, 0.05, 0] },
      ...filigreeCage(7, archProf, 0.1, 0.04, caramel, { rows: [1, 4], weave: 0.22, color2: caramel2 }),
      ...frameRoots(9, 1.45, 2.25, 0.7, 0.16, caramel, 0.2, caramel2),
      // Gas chimney on the crown (distinct silver outlet).
      { geometry: lathe([[0.32, 0], [0.22, 0.25], [0.18, 0.45], [0.26, 0.6]], 28), color: RESOURCES.gas.color, glow: 0.6, position: [0, 2.85, 0] },
      // Liquid (SCFA) spout low on the side.
      { geometry: lathe([[0.22, 0], [0.18, 0.3], [0.24, 0.5]], 24), color: RESOURCES.scfa.color, glow: 0.7, position: [-1.35, 0.55, 0.55], rotation: [0, 0, Math.PI / 2] },
      { geometry: wobble(torus(1.4, 0.16, 16, 72), 0.04, 5), color: caramel, color2: caramel2, glow: FRAME + 0.4, position: [0, 0.46, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: bell, color: '#fff0dc', position: [0, 0.45, 0], scale: [1.02, 1.08, 1.02] }]),
  };
}

/** Enzyme gland: a violet vesicle organ crowned with glowing violet crystals and rippling secretory pods. */
function enzymeGland(): MachineModel {
  const pods: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    pods.push({ geometry: wobble(sphere(0.34, 24, 20), 0.04, 5, i), color: '#ffb08a', color2: '#f08a7a', glow: 0.35, position: [Math.cos(a) * 0.95, 0.45, Math.sin(a) * 0.95], scale: [1, 1.2, 1] });
  }
  const crystals: Part[] = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.399;
    const r = i === 0 ? 0 : 0.2 + (i % 3) * 0.16;
    const h = 0.55 + ((i * 7) % 5) * 0.12;
    const tilt = r * 0.9;
    crystals.push({ geometry: new OctahedronGeometry(0.16, 0), color: '#c49aff', color2: '#9a6aff', glow: 0.95, position: [Math.cos(a) * r, 1.15 + h * 0.4, Math.sin(a) * r], scale: [1, h / 0.16 * 0.5, 1], rotation: [Math.sin(a) * tilt, a, -Math.cos(a) * tilt] });
  }
  return {
    body: mergeBody([
      rootPad(1.25, '#e07a86'),
      { geometry: wobble(lathe([[1.15, 0], [1.12, 0.3], [0.95, 0.75], [0.6, 1.05], [0, 1.1]], 48), 0.05, 3), color: '#f08e92', color2: '#c8607a', glow: 0.1 },
      ...pods,
      ...crystals,
      { geometry: lathe([[0.2, 0], [0.16, 0.3], [0.22, 0.45]], 24), color: RESOURCES.enzyme.color, glow: 0.9, position: [0, 0.45, 1.05], rotation: [Math.PI / 2, 0, 0] },
    ]),
    // Glass vesicle bowl around the crystal crown (violet enzyme liquid).
    sac: mergeParts([{ geometry: sphere(0.78, 36, 24), color: '#f2e8ff', position: [0, 1.3, 0], scale: [1, 0.62, 1] }]),
  };
}

/** Gas vent: a fluted glass fountain chimney over its bubble pool. */
function gasVent(): MachineModel {
  const flutes: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const c = Math.cos(a), s2 = Math.sin(a);
    flutes.push(strut([[c * 0.62, 0.3, s2 * 0.62], [c * 0.32, 1.0, s2 * 0.32], [c * 0.3, 1.7, s2 * 0.3], [c * 0.66, 2.35, s2 * 0.66], [c * 0.78, 2.5, s2 * 0.78]], 0.09, 0.05, '#f4e8f0', 0.2, 19));
  }
  return {
    body: mergeBody([
      { geometry: wobble(lathe([[0.95, 0], [0.9, 0.2], [0.62, 0.35], [0.5, 0.6]], 44), 0.04, 3), color: '#d87a8c', color2: '#b05a72' },
      ...flutes,
      { geometry: torus(0.76, 0.07, 12, 56), color: '#c9f5ea', glow: 0.8, position: [0, 2.48, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      // Glass fountain stem (live liquid = gas buffer, silver-mint).
      { geometry: lathe([[0.5, 0.3], [0.32, 1.0], [0.28, 1.7], [0.6, 2.3], [0.72, 2.45]], 40), color: '#ecfff8' },
      { geometry: sphere(0.4, 28, 20), color: '#e8fbff', position: [0, 2.65, 0], scale: [1, 0.55, 1] },
    ]),
  };
}

/** Routing valve: a pinching muscular sphincter (its aperture is a live per-instance ring). */
function routingValve(): MachineModel {
  return {
    body: mergeBody([
      rootPad(0.7),
      { geometry: capsule(0.22, 0.9, 8, 24), color: '#d98a8a', color2: '#b0606a', position: [0, 0.45, 0], rotation: [Math.PI / 2, 0, 0] },
      { geometry: wobble(torus(0.38, 0.17, 20, 48), 0.03, 6), color: '#c0606e', color2: '#983e52', glow: 0.2, position: [0, 0.5, 0] },
      { geometry: sphere(0.1, 16, 12), color: '#ffd27a', glow: 1, position: [0, 0.95, 0] },
    ]),
    sac: null,
  };
}

/** SCFA uptake socket: tissue cup with mint bristles. */
function scfaSocket(): MachineModel {
  const bristles: Part[] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    bristles.push({ geometry: capsule(0.06, 0.4, 4, 12), color: '#7dffc8', glow: 0.6, position: [Math.cos(a) * 0.6, 0.4, Math.sin(a) * 0.6], rotation: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3] });
  }
  return {
    body: mergeBody([{ geometry: lathe([[0.85, 0], [0.8, 0.2], [0.55, 0.32], [0.25, 0.12], [0.0, 0.08]], 44), color: '#e8909c', color2: '#ffb4a0', glow: 0.25 }, ...bristles]),
    sac: null,
  };
}

// ---- Stage 4 models (spec §12.2 machine bible) ----

/** Mucus gland: a pearly white glossy cluster with a translucent slow extrusion and a protective film skirt. */
function mucusGland(): MachineModel {
  const lobes: Part[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    lobes.push({ geometry: wobble(sphere(0.46, 28, 20), 0.03, 4, i), color: '#fff6fa', color2: '#f4e4ee', glow: FRAME + 0.15, position: [Math.cos(a) * 0.66, 0.92 + (i % 2) * 0.12, Math.sin(a) * 0.66], scale: [1, 0.9, 1] });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.8;
    lobes.push({ geometry: sphere(0.42, 28, 20), color: '#fffaf6', color2: '#f2e6f0', glow: FRAME + 0.15, position: [Math.cos(a) * 0.42, 1.7, Math.sin(a) * 0.42] });
  }
  // M11: a porous, frothy base (foam bubbles and dark pores) under the pearl bulbs.
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399;
    const r = 0.55 + (i % 4) * 0.16;
    const rr = 0.09 + ((i * 5) % 4) * 0.035;
    lobes.push({ geometry: sphere(rr, 14, 8), color: '#fbeef0', color2: '#eedce6', glow: FRAME + 0.1, position: [Math.cos(a) * r, 0.42 + (i % 3) * 0.08 - r * 0.12, Math.sin(a) * r] });
  }
  for (let i = 0; i < 10; i++) {
    const a = i * 0.628 + 0.2;
    lobes.push({ geometry: torus(0.07, 0.035, 8, 16), color: '#e8d4e0', glow: FRAME, position: [Math.cos(a) * 0.98, 0.38, Math.sin(a) * 0.98], rotation: [0, -a + Math.PI / 2, 0] });
    lobes.push({ geometry: new CircleGeometry(0.06, 16), color: '#6a3a50', position: [Math.cos(a) * 0.99, 0.38, Math.sin(a) * 0.99], rotation: [0, -a + Math.PI / 2, 0] });
  }
  return {
    body: mergeBody([
      rootPad(1.25, '#e8a0b8'),
      { geometry: wobble(lathe([[1.1, 0], [1.08, 0.3], [0.98, 0.55], [0.7, 0.75], [0, 0.8]], 48), 0.07, 4), color: '#f6e2ea', color2: '#e2c4d4', glow: FRAME },
      ...lobes,
      { geometry: wobble(sphere(0.62, 40, 28), 0.04, 3), color: '#fffaf6', color2: '#f4eaf2', glow: FRAME + 0.2, position: [0, 1.35, 0], scale: [1, 1.15, 1] },
      // Extrusion nozzle (pearl) and its glossy collar.
      { geometry: lathe([[0.28, 0], [0.2, 0.35], [0.26, 0.55]], 28), color: RESOURCES.mucus.color, glow: 0.9, position: [0, 2.0, 0] },
      { geometry: torus(1.08, 0.07, 12, 60), color: '#ffffff', glow: 0.6, position: [0, 0.3, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      // The slow translucent extrusion: a pearly bead hanging from the nozzle, and the film skirt.
      { geometry: sphere(0.32, 28, 20), color: '#f8f4ff', position: [0, 2.55, 0], scale: [1, 1.35, 1] },
      { geometry: sphere(1.25, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), color: '#fbf8ff', position: [0, 0.05, 0], scale: [1, 0.22, 1] },
    ]),
  };
}

/** Defensive colony: dense low buds on a mat under a glass shield crest with a clover emblem — protective, not a turret. */
function defensiveColony(): MachineModel {
  const buds: Part[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 2.399;
    const r = 0.35 + (i % 5) * 0.16;
    buds.push({ geometry: wobble(sphere(0.26, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0.03, 5, i), color: '#e4f6c0', color2: '#b4dc90', glow: 0.35, position: [Math.cos(a) * r, 0.16, Math.sin(a) * r], scale: [1.3, 0.75, 1] });
  }
  // Shield crest outline (a heater shield), thin extrusion, standing behind the mat facing +z.
  const sh = new Shape();
  sh.moveTo(0, -0.62);
  sh.quadraticCurveTo(0.5, -0.32, 0.52, 0.32);
  sh.lineTo(0.42, 0.42);
  sh.quadraticCurveTo(0, 0.38, 0, 0.5);
  sh.quadraticCurveTo(0, 0.38, -0.42, 0.42);
  sh.lineTo(-0.52, 0.32);
  sh.quadraticCurveTo(-0.5, -0.32, 0, -0.62);
  const shieldGlass = new ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false, curveSegments: 5 });
  const shieldRim = new ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false, curveSegments: 5 });
  const emblem: Part[] = [{ geometry: sphere(0.075, 16, 12), color: '#d8ffd0', glow: 1, position: [0, 1.62, -0.28] }];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    emblem.push({ geometry: sphere(0.085, 16, 12), color: '#8dffb0', glow: 1, position: [Math.cos(a) * 0.15, 1.62 + Math.sin(a) * 0.15, -0.28], scale: [1, 1, 0.6] });
  }
  return {
    body: mergeBody([
      ...colonyPad('#a8c070', '#7a9a50'),
      ...buds,
      // A low shield-like dome at the root (protective, not offensive).
      { geometry: wobble(sphere(0.62, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2), 0.04, 3), color: '#f2fadc', color2: '#cce0a8', glow: 0.4, position: [0, 0.18, 0], scale: [1.4, 0.7, 1] },
      { geometry: torus(1.15, 0.06, 12, 72), color: '#fff2b0', glow: 0.9, position: [0, 0.2, 0], rotation: [Math.PI / 2, 0, 0] },
      // Crest stalk and gold rim behind the glass shield.
      rib([[0, 0.3, -0.42], [0, 0.7, -0.4], [0, 1.0, -0.36]], 0.06, '#f0d8a0', 0.2, 6),
      { geometry: shieldRim, color: '#ffe6a0', glow: 0.5, position: [0, 1.58, -0.42], scale: [1.08, 1.08, 1] },
      ...emblem,
    ]),
    sac: mergeParts([
      { geometry: sphere(1.2, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), color: '#f0ffe0', position: [0, 0.1, 0], scale: [1, 0.55, 1] },
      { geometry: shieldGlass, color: '#eaffe8', position: [0, 1.58, -0.37] },
    ]),
  };
}

/** Immune beacon: three stacked charge lobes (live instances, MachineViews) inside a glass envelope and lattice cage. */
function immuneBeacon(): MachineModel {
  const cage: [number, number][] = [[0.3, 0.4], [0.68, 1.3], [0.46, 1.68], [0.66, 2.05], [0.44, 2.4], [0.62, 2.78], [0.36, 3.2], [0.1, 3.45]];
  const dendrites: Part[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    dendrites.push({ geometry: capsule(0.04, 0.5, 4, 10), color: '#f0e0ff', glow: 0.6, position: [Math.cos(a) * 0.22, 3.55, Math.sin(a) * 0.22], rotation: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
  }
  return {
    body: mergeBody([
      rootPad(1.0, '#d87a9a'),
      { geometry: wobble(lathe([[0.55, 0], [0.42, 0.25], [0.2, 0.55], [0.14, 0.75]], 32), 0.03, 3), color: '#e8a8c8', color2: '#c07aa8', glow: 0.2 },
      // M11: pale pearl-glass filigree cage pinched between the lobes, on many splayed roots.
      ...filigreeCage(7, cage, 0.075, 0.035, '#f8e2f4', { rows: [1, 2, 3, 4], weave: 0.28, color2: '#e8c8f0' }),
      ...frameRoots(9, 0.42, 1.35, 0.55, 0.085, '#f0c8e0', 0.3, '#e0a8cc'),
      ...dendrites,
      { geometry: sphere(0.14, 20, 16), color: '#ffffff', glow: 1, position: [0, 3.72, 0] },
    ]),
    sac: mergeParts([{ geometry: lathe([[0.2, 0.45], [0.5, 1.0], [0.42, 1.75], [0.55, 2.45], [0.4, 3.1], [0.08, 3.38]], 36), color: '#f8eeff' }]),
  };
}

/** Relief outlet: a low gilled drain over its outlet channel. */
function reliefOutlet(): MachineModel {
  const gills: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    gills.push({ geometry: torus(0.5, 0.06, 8, 20, Math.PI * 0.7), color: '#a08070', color2: '#806050', glow: 0.2, position: [Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55], rotation: [Math.PI / 2, 0, a] });
  }
  return {
    body: mergeBody([
      { geometry: wobble(lathe([[0.9, 0], [0.86, 0.3], [0.66, 0.6], [0.42, 0.66], [0.3, 0.2], [0.0, 0.05]], 48), 0.04, 3), color: '#dc9488', color2: '#b8706a', glow: 0.2 },
      ...gills,
      { geometry: torus(0.44, 0.07, 12, 44), color: '#ffb07a', glow: 0.8, position: [0, 0.66, 0], rotation: [Math.PI / 2, 0, 0] },
      // The dark drain throat (opaque: the glass shell shader would make it see-through).
      { geometry: new CircleGeometry(0.36, 40).rotateX(-Math.PI / 2), color: '#1a1014', glow: 0, position: [0, 0.3, 0] },
    ]),
    sac: null,
  };
}

/** Mucus repair socket: a raw damaged-tissue cup with a pearl rim that the film spreads from. */
function mucusSocket(): MachineModel {
  const nubs: Part[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    nubs.push({ geometry: sphere(0.1, 16, 12), color: '#f2ecff', glow: 0.7, position: [Math.cos(a) * 0.68, 0.26, Math.sin(a) * 0.68] });
  }
  return {
    body: mergeBody([{ geometry: lathe([[0.85, 0], [0.8, 0.2], [0.55, 0.3], [0.25, 0.1], [0.0, 0.06]], 44), color: '#ec92ac', color2: '#ffbcc8', glow: 0.25 }, ...nubs]),
    sac: mergeParts([{ geometry: sphere(0.45, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), color: '#f6f2ff', glow: 0.5, position: [0, 0.06, 0], scale: [1, 0.4, 1] }]),
  };
}

/** Reserve vault: large multi-lobed clear bladder with fill marks; live liquid + reserve level band in MachineViews. */
function reserveVault(): MachineModel {
  const lobes: Part[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    lobes.push({ geometry: wobble(lathe([[0.62, 0], [0.7, 0.25], [0.5, 0.55], [0.0, 0.6]], 32), 0.03, 3, i), color: '#ec8e94', color2: '#c85e78', position: [Math.cos(a) * 0.95, 0.05, Math.sin(a) * 0.95] });
  }
  const marks: Part[] = [0.25, 0.5, 0.75].map((f): Part => ({ geometry: torus(1.32, 0.035, 8, 64), color: '#fff0e4', glow: 0.55, position: [0, 0.35 + 1.9 * f, 0], rotation: [Math.PI / 2, 0, 0] }));
  return {
    body: mergeBody([
      rootPad(1.55),
      ...lobes,
      { geometry: lathe([[1.1, 0], [1.2, 0.2], [0.9, 0.45], [0.6, 0.5]], 48), color: '#f0908e', color2: '#cc6478' },
      ...marks,
      ...domeArches(5, [[0.95, 0.4], [1.32, 1.0], [1.3, 1.7], [0.9, 2.35], [0.42, 2.5]], 0.04, '#fbd4dc', 0.25),
      { geometry: torus(0.42, 0.07, 12, 40), color: '#ffd8b8', glow: 0.7, position: [0, 2.45, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([
      { geometry: sphere(1.3, 56, 40), color: '#eefcff', position: [0, 1.3, 0], scale: [1, 0.95, 1] },
      { geometry: sphere(0.7, 36, 24), color: '#eefcff', position: [0.95, 0.75, 0.55] },
      { geometry: sphere(0.7, 36, 24), color: '#eefcff', position: [-0.95, 0.75, 0.55] },
    ]),
  };
}

/** Nutrient mixer: interleaved glowing lobes around a churning core; pale-rainbow orbs orbit while it works (MachineViews). */
function nutrientMixer(): MachineModel {
  const lobes: Part[] = [];
  const tints = ['#ffb52e', '#ff4fa8', '#6fd36a', '#4fd8ff'];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    lobes.push({ geometry: wobble(sphere(0.62, 32, 24), 0.04, 3, i), color: '#f5b0b0', color2: tints[i]!, glow: 0.3, position: [Math.cos(a) * 0.85, 0.85, Math.sin(a) * 0.85], scale: [0.85, 1.25, 0.85], rotation: [0, -a, 0.35] });
  }
  return {
    body: mergeBody([
      rootPad(1.5),
      ...lobes,
      { geometry: wobble(lathe([[0.55, 0], [0.6, 0.5], [0.45, 1.4], [0.25, 1.9], [0.32, 2.05]], 36), 0.03, 3), color: '#f4b0aa', color2: '#d07890' },
      { geometry: torus(0.4, 0.07, 12, 44), color: '#f3e9ff', glow: 0.9, position: [0, 2.05, 0], rotation: [Math.PI / 2, 0, 0] },
    ]),
    sac: mergeParts([{ geometry: sphere(0.62, 36, 24), color: '#fbf4ff', position: [0, 1.65, 0], scale: [1, 0.82, 1] }]),
  };
}

/** Regulator: a small synapse cluster; its directional light signal is a live orb (MachineViews). */
function regulator(): MachineModel {
  const parts: Part[] = [rootPad(0.75, '#8a6a8a')];
  parts.push({ geometry: wobble(lathe([[0.32, 0], [0.26, 0.4], [0.16, 0.9], [0.22, 1.05]], 28), 0.03, 3), color: '#c8a8d8', color2: '#8a6aa8', glow: 0.25 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push({ geometry: capsule(0.04, 0.55, 4, 10), color: '#e0c8ff', glow: 0.5, position: [Math.cos(a) * 0.28, 1.15, Math.sin(a) * 0.28], rotation: [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1] });
    parts.push({ geometry: sphere(0.09, 16, 12), color: '#f4e8ff', glow: 0.9, position: [Math.cos(a) * 0.55, 1.38, Math.sin(a) * 0.55] });
  }
  return { body: mergeBody(parts), sac: mergeParts([{ geometry: sphere(0.3, 28, 20), color: '#efe0ff', glow: 0.5, position: [0, 1.15, 0] }]) };
}

/** Adaptive regulator: a larger branching synapse crown; the forecast indicator is live (MachineViews). */
function adaptiveRegulator(): MachineModel {
  const parts: Part[] = [rootPad(1.0, '#7a5a86')];
  parts.push({ geometry: wobble(lathe([[0.45, 0], [0.36, 0.5], [0.22, 1.3], [0.3, 1.6]], 32), 0.03, 3), color: '#c0a0e0', color2: '#7a5aa8', glow: 0.25 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push({ geometry: capsule(0.05, 0.85, 4, 10), color: '#e4d0ff', glow: 0.5, position: [Math.cos(a) * 0.4, 1.85, Math.sin(a) * 0.4], rotation: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
    for (const k of [-0.35, 0.35]) parts.push({ geometry: capsule(0.03, 0.35, 4, 8), color: '#f0e4ff', glow: 0.6, position: [Math.cos(a + k * 0.4) * 0.78, 2.25, Math.sin(a + k * 0.4) * 0.78], rotation: [Math.sin(a + k) * 1.2, 0, -Math.cos(a + k) * 1.2] });
    parts.push({ geometry: sphere(0.08, 16, 12), color: '#ffffff', glow: 1, position: [Math.cos(a) * 0.86, 2.4, Math.sin(a) * 0.86] });
  }
  return { body: mergeBody(parts), sac: mergeParts([{ geometry: sphere(0.42, 32, 20), color: '#efe0ff', glow: 0.5, position: [0, 1.75, 0], scale: [1, 0.8, 1] }]) };
}

/** Aperture ring for valves and vents: scaled per instance by actual openness (spec §12.2). */
export function apertureGeometry(): BufferGeometry {
  return mergeParts([{ geometry: torus(0.3, 0.09, 16, 40), color: '#ffffff', glow: 0.7 }]);
}

const RAW_BUILDERS: Readonly<Record<string, () => MachineModel>> = {
  reserveVault,
  nutrientMixer,
  regulator,
  adaptiveRegulator,
  mucusGland,
  defensiveColony,
  immuneBeacon,
  reliefOutlet,
  mucusSocket,
  fermenter,
  enzymeGland,
  gasVent,
  routingValve,
  scfaSocket,
  collector,
  digester,
  vacuole,
  starterColony,
  relay,
  distributor,
  uptakeSocket,
  fibreOverflow,
  wasteDrain,
  splitter,
  merger,
  absorptionNode,
  waterRecycler,
  generalistColony,
  fibreColony,
  proteinColony,
  waterSeep,
};

export const MODEL_BUILDERS: Readonly<Record<string, () => MachineModel>> = Object.fromEntries(Object.entries(RAW_BUILDERS).map(([k, b]) => [k, withMucus(k, b)]));

/** A single cute rounded bacterium for colony clusters (instanced). */
export function bacteriumGeometry(): BufferGeometry {
  // Kept low-poly (performance beats visuals): hundreds of these are drawn at once.
  // Chubby rounded blob (same 60 triangles as M8); the face is drawn by the microbe shader.
  // M10: microbes are drawn big now, so the blob is smooth (≈ 180 triangles, fewer drawn per colony).
  return mergeParts([{ geometry: capsule(0.1, 0.08, 8, 20), color: '#ffffff', glow: 0.45 }]);
}

/** Output port bud and input port collar (instanced, tinted by resource). */
export function portGeometries(): { out: BufferGeometry; in: BufferGeometry } {
  return {
    out: mergeParts([
      { geometry: sphere(0.16, 20, 12), color: '#ffffff', glow: 0.7 },
      { geometry: cone(0.11, 0.22, 16), color: '#ffffff', glow: 0.7, position: [0, 0.17, 0] },
    ]),
    in: mergeParts([
      { geometry: torus(0.15, 0.06, 12, 24), color: '#ffffff', glow: 0.7, rotation: [Math.PI / 2, 0, 0] },
      { geometry: sphere(0.08, 12, 8), color: '#2a1018' },
    ]),
  };
}

/** Pathogen patch: dark plum spiky opportunist blob (spec §9.1 visual). */
export function pathogenGeometry(): BufferGeometry {
  const parts: Part[] = [{ geometry: wobble(new IcosahedronGeometry(0.6, 3), 0.12, 5), color: '#4a1f3a', color2: '#2e1426', glow: 0.1 }];
  for (let i = 0; i < 10; i++) {
    const a = i * 2.399;
    const y = 0.2 + (i % 3) * 0.12;
    parts.push({ geometry: cone(0.07, 0.55, 10), color: '#d9792f', glow: 0.8, position: [Math.cos(a) * 0.5, y, Math.sin(a) * 0.5], rotation: [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1] });
  }
  return mergeParts(parts);
}
