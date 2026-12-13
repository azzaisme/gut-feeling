/**
 * The Distal Colon region and the Waste Outlet (spec §4, §11, §12.1): dark mauve damaged tissue
 * that heals to rose and green. Landmarks: the massive healing membrane arch spanning the hall with
 * a visible neural pulse travelling along it, three ivory immune-entry crypts in the walls (where
 * white blood cells emerge), a rose bubble pool, and — through the south mouth — the Waste Outlet
 * (“Point of No Return”): desaturated earth/plum, smooth downward channels and a clearly signposted
 * drain with non-graphic dark particles sinking into it.
 *
 * Performance first (docs/DECISIONS.md): static structure is one merged tissue mesh, the healthy
 * palette is one transparent overlay whose opacity follows healing, repeated flora is one
 * InstancedMesh, the arch's pulse beads one InstancedMesh, shafts + pools + chevrons one additive
 * mesh, motes and drain particles one Points draw each. Every material reuses a program the other
 * regions already compile (tissue, MeshStandard transparent, MeshBasic additive/transparent, Points,
 * villus sway). No shadows.
 */
import { updateHealSeeds } from './HealSeeds';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  TubeGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RingGeometry,
  Sphere,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DISTAL, DISTAL_CLEAR, DISTAL_DECOR_CLEAR, OUTLET_SOCKETS } from '../data/distal';
import { REGIONS } from '../data/regions';
import { Random } from '../sim/Random';
import type { WorldState } from '../sim/WorldState';
import { rampBox } from '../world/NicheLayout';
import { distalNorthMouthZ, mouthHalfAngle } from '../world/WorldLayout';
import { flipFaces, gradientCapsule, hash3, mergeParts, wobble, type Part, smoothNormals } from './GeometryKit';
import { machineBodyMaterial, machineSacMaterial, tissueMaterial, villusSwayMaterial, type SharedUniforms } from './Materials';
import { softSprite } from './NicheScene';
import type { QualityPreset } from './QualityPresets';
import { buildScatter, decorBlocked, poolParts, regionBlocked, streamParts } from './Scatter';
import { FRAME } from './MachineModels';
import { buildCavern, cavernTissue, cavernWindows, glassLandmark, type CavernArea } from './Cavern';

const MAX_FLORA = 140;
const PULSE_BEADS = 7;
const DRAIN_PARTICLES = 90;

const lathe = (pts: [number, number][], seg = 64) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), seg);

/** Inner wall of a round hall with openings (faces the centre); haustral pouches like the basin. */
function hallWall(cx: number, cz: number, R: number, H: number, gaps: readonly { angle: number; half: number }[], cols = 140, pouch = 1): BufferGeometry {
  const rows = 9;
  const pos: number[] = [];
  const inGap = (a: number) =>
    gaps.some((g) => {
      let d = a - g.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return Math.abs(d) < g.half + 0.02;
    });
  const P = (a: number, j: number): [number, number, number] => {
    const v = j / rows;
    const y = v * H;
    const p = pouch * (0.8 * Math.abs(Math.sin(a * 11)) + 0.3 * Math.sin(a * 37 + y * 0.5));
    const lean = Math.sin(v * Math.PI * 0.5) * 1.2;
    const r = R + 0.4 + p - lean * 0.5 + (j === 0 ? 0.3 : 0);
    return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  };
  for (let i = 0; i < cols; i++) {
    const a0 = (i / cols) * Math.PI * 2;
    const a1 = ((i + 1) / cols) * Math.PI * 2;
    if (inGap((a0 + a1) / 2)) continue;
    for (let j = 0; j < rows; j++) {
      const p00 = P(a0, j), p10 = P(a1, j), p01 = P(a0, j + 1), p11 = P(a1, j + 1);
      pos.push(...p00, ...p01, ...p10, ...p10, ...p01, ...p11);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  smoothNormals(g);
  return g;
}

const ARCH_DAMAGED = new Color('#7a5a6a');
const ARCH_HEALED = new Color('#6ad82a');
const _archLiq = new Color();
const ARCH_TINT_DAMAGED = new Color(0.55, 0.45, 0.5);
const ARCH_TINT_HEALED = new Color(0.62, 1.0, 0.5);
const _archTint = new Color();

/**
 * The healing arch as a hero landmark (M10, art target bottom): a fat translucent glass tube glowing
 * lime from within (the machines' glass program, instanced ×1) wrapped in a pearly organic cell
 * lattice (the machines' body program, instanced ×1). Damaged: dull mauve; healed: lush lime glow.
 */
function buildArch(uniforms: SharedUniforms) {
  const a = DISTAL.arch;
  const pts: Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = 0.035 + (i / 40) * 0.93;
    const p = archPoint(t, new Vector3());
    pts.push(p.sub(new Vector3(a.center[0], 0, a.center[2])));
  }
  const curve = new CatmullRomCurve3(pts);
  const R0 = 2.0;
  const ZS = 1.45;
  const tubeGeo = new TubeGeometry(curve, 144, R0, 18, false);
  tubeGeo.scale(1, 1, ZS);
  tubeGeo.setAttribute('color', new BufferAttribute(new Float32Array(tubeGeo.getAttribute('position').count * 3).fill(1), 3));
  const lattice: Part[] = [];
  const frames = curve.computeFrenetFrames(60, false);
  // M11: an irregular pearl-glass cell lattice (organic-frame look): weaving longitudinal ribs and
  // staggered cross-struts between neighbouring ribs, so the openings read as rounded cells
  // (honeycomb-like) instead of a ring grid; blobby joints.
  const K = 9;
  const N = 60;
  const ribPt = (k: number, i: number): Vector3 => {
    const ii = Math.max(0, Math.min(N, i));
    const p = curve.getPointAt(ii / N);
    const n = frames.normals[ii]!;
    const b = frames.binormals[ii]!;
    const th = (k / K) * Math.PI * 2 + Math.sin(ii * 0.42 + k * 1.9) * 0.22;
    const wob = 1.03 * (1 + 0.05 * Math.sin(ii * 0.9 + k * 2.1));
    return p.clone().addScaledVector(n, Math.cos(th) * R0 * wob).addScaledVector(b, Math.sin(th) * R0 * wob);
  };
  for (let k = 0; k < K; k++) {
    const rp: Vector3[] = [];
    for (let i = 0; i <= N; i++) rp.push(ribPt(k, i));
    lattice.push({ geometry: new TubeGeometry(new CatmullRomCurve3(rp), 180, 0.1, 10, false), color: '#ffe6e0', color2: '#f4c4c8', glow: FRAME + 0.3 });
  }
  for (let k = 0; k < K; k++) {
    for (let i = 2 + (k % 2) * 2; i < N - 1; i += 4) {
      const a = ribPt(k, i);
      const b = ribPt((k + 1) % K, i + 1);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const c = curve.getPointAt(Math.min(1, (i + 0.5) / N));
      mid.add(mid.clone().sub(c).multiplyScalar(0.04));
      lattice.push({ geometry: new TubeGeometry(new CatmullRomCurve3([a, mid, b]), 9, 0.075 + ((i + k) % 3) * 0.015, 10, false), color: '#ffe0dc', color2: '#f0bcc4', glow: FRAME + 0.25 });
      lattice.push({ geometry: new SphereGeometry(0.15, 14, 10), color: '#fff0ec', glow: FRAME + 0.3, position: [a.x, a.y, a.z] });
    }
  }
  // M12 (art target: the arch is packed with bulbous glowing green cells): plump wobbly lime cells
  // bulging through the glass wall, in the lattice's draw (body program, not
  // frame-marked, so they glow from the machine emissive and get the glossy rim + glint).
  const rnd = new Random('distal-arch-cells');
  for (let i = 0; i < 120; i++) {
    const t = 0.02 + (i / 120) * 0.96 + (rnd.next() - 0.5) * 0.012;
    const ii = Math.round(t * 60);
    const p = curve.getPointAt(t);
    const n = frames.normals[ii]!;
    const b = frames.binormals[ii]!;
    const th = rnd.next() * Math.PI * 2;
    const r = 0.4 + rnd.next() * 0.36;
    const d = R0 - r * 0.5;
    const c = p.clone().addScaledVector(n, Math.cos(th) * d).addScaledVector(b, Math.sin(th) * d);
    const lime = ['#9cf53e', '#b4ff5a', '#7ee83a', '#c8ff7a'][i % 4]!;
    lattice.push({ geometry: wobble(new SphereGeometry(r, 24, 18), r * 0.09, 3.2, i), color: lime, color2: '#5cc82a', glow: 0.55 + rnd.next() * 0.25, position: [c.x, c.y, c.z], scale: [1, 0.92, 1.05] });
  }
  const latticeGeo = mergeParts(lattice);
  latticeGeo.scale(1, 1, ZS);
  const centre = new Vector3(a.center[0], 0, a.center[2]);
  const tubeMat = machineSacMaterial(uniforms);
  const latticeMat = machineBodyMaterial(uniforms);
  return {
    tube: glassLandmark(tubeGeo, tubeMat, 'distal-arch-glass', centre, 0.5),
    lattice: glassLandmark(latticeGeo, latticeMat, 'distal-arch-lattice', centre),
    tubeMat,
    latticeMat,
  };
}

/** Points along the healing arch (a flattened semicircle across the hall, in the x–y plane). */
function archPoint(t: number, out: Vector3): Vector3 {
  const a = DISTAL.arch;
  const ang = Math.PI * (1 - t);
  return out.set(a.center[0] + Math.cos(ang) * a.span, Math.sin(ang) * a.height, a.center[2]);
}

function tissueParts(): Part[] {
  const [cx, , cz] = DISTAL.center;
  const R = DISTAL.radius;

  const hw = DISTAL.corridor.halfWidth;
  const o = DISTAL.outlet;
  const parts: Part[] = [];
  // Floor: dark mauve with sickly patches (the healthy overlay is a separate transparent mesh).
  const floor = new CircleGeometry(R + 1.4, 192);
  floor.rotateX(-Math.PI / 2);
  parts.push({ geometry: floor, color: '#b8587a', color2: '#7a3e6e', position: [cx, 0, cz] });
  const north = mouthHalfAngle(R, hw);
  const south = mouthHalfAngle(R, o.corridor.halfWidth);
  parts.push({ geometry: hallWall(cx, cz, R, DISTAL.wallHeight, [{ angle: -Math.PI / 2, half: north }, { angle: Math.PI / 2, half: south }]), color: '#a8486e', color2: '#6a3060', glow: 0.32 });
  const dome = new SphereGeometry(R + 1.8, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, (DISTAL.domeHeight - DISTAL.wallHeight + 1) / (R + 1.8), 1);
  dome.translate(cx, DISTAL.wallHeight - 0.6, cz);
  wobble(dome, 0.7, 0.25);
  parts.push({ geometry: flipFaces(dome), color: '#7a3458', color2: '#4a3044', glow: 0.28 });
  // Corridor from the basin's south ring: a tube with a floor strip.
  const z0 = DISTAL.corridor.z0 + 3;
  const z1 = distalNorthMouthZ() + 1;
  const tube = new CylinderGeometry(hw + 0.6, hw + 0.6, z1 - z0, 48, 4, true);
  tube.rotateX(Math.PI / 2);
  parts.push({ geometry: flipFaces(tube), color: '#5a3050', color2: '#3e2440', glow: 0.5, position: [cx, 4.2, (z0 + z1) / 2] });
  const cfloor = new PlaneGeometry(hw * 2 + 1.6, z1 - z0 + 2, 2, 6);
  cfloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: cfloor, color: '#9a4a6a', color2: '#7a3a5e', position: [cx, 0.005, (z0 + z1) / 2] });
  for (const s of DISTAL.shelves) {
    const geo = new RoundedBoxGeometry(s.size[0], s.size[1], s.size[2], 3, Math.min(0.4, s.size[1] / 2.2));
    parts.push({ geometry: geo, color: s.kind === 'shelf' ? '#6a3e62' : '#462640', color2: s.kind === 'shelf' ? '#5a7a5c' : '#2e3a30', position: [...s.position] });
  }
  for (const r of DISTAL.ramps) {
    const b = rampBox(r);
    parts.push({ geometry: new RoundedBoxGeometry(b.size[0], b.size[1], b.size[2], 2, 0.12), color: '#62405e', color2: '#4e6a52', position: [...b.position], rotation: [b.pitch, b.yaw, 0] });
  }
  // Healing membrane arch (M10): the glass tube and its lattice are drawn by buildArch(); the
  // tissue keeps the two rooted legs.
  const a = DISTAL.arch;
  for (const side of [-1, 1]) {
    parts.push({ geometry: wobble(lathe([[a.legRadius + 1.1, 0], [a.legRadius + 0.6, 0.8], [a.legRadius, 2.2], [a.legRadius * 0.85, 5], [a.thickness * 1.1, 7.5]], 40), 0.1, 2), color: '#d87a8a', color2: '#b0506a', glow: 0.35, position: [a.center[0] + side * a.span, 0, a.center[2]] });
  }
  // Immune-entry crypts: ivory pore lips in the walls (white blood cells leave from here).
  for (const e of REGIONS.distal.immuneEntries) {
    const ang = Math.atan2(e[2] - cz, e[0] - cx);
    parts.push({ geometry: new TorusGeometry(1.25, 0.35, 20, 56), color: '#fff2e6', color2: '#e8d4c8', glow: 0.9, position: [e[0], 1.6, e[2]], rotation: [0, -ang + Math.PI / 2, 0] });
    parts.push({ geometry: new CircleGeometry(1.15, 40), color: '#3a1c2a', glow: 0.2, position: [e[0] + Math.cos(ang) * 0.25, 1.6, e[2] + Math.sin(ang) * 0.25], rotation: [0, -ang - Math.PI / 2, 0] });
  }
  // Bubble pool rims (the distal gas pocket).
  for (const pk of DISTAL.pockets) parts.push({ geometry: new TorusGeometry(1.35, 0.22, 16, 56), color: '#e07aa0', color2: '#b05a80', glow: 0.7, position: [pk.position[0], 0.08, pk.position[2]], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 0.5] });
  // Food inlet orifice above the distal collector site.
  parts.push({ geometry: new TorusGeometry(1.8, 0.5, 20, 64), color: '#ffb0c8', glow: 0.8, position: [DISTAL.inlet[0], DISTAL.domeHeight - 3, DISTAL.inlet[2]], rotation: [Math.PI / 2, 0, 0] });
  // ---- The Waste Outlet alcove (desaturated earth / plum, smooth downward channels) ----
  const [ox, , oz] = o.center;
  const s0 = cz + R * Math.cos(south) - 1;
  const s1 = oz - o.radius + 1;
  const sfloor = new PlaneGeometry(o.corridor.halfWidth * 2 + 1.6, s1 - s0 + 2, 2, 4);
  sfloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: sfloor, color: '#4e3a3a', color2: '#3a2a30', position: [ox, 0.004, (s0 + s1) / 2] });
  const stube = new CylinderGeometry(o.corridor.halfWidth + 0.6, o.corridor.halfWidth + 0.6, s1 - s0, 40, 2, true);
  stube.rotateX(Math.PI / 2);
  parts.push({ geometry: flipFaces(stube), color: '#5a4440', color2: '#3e2e32', glow: 0.3, position: [ox, 4.4, (s0 + s1) / 2] });
  const ofloor = new CircleGeometry(o.radius + 1, 96);
  ofloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: ofloor, color: '#54423c', color2: '#3a2c30', position: [ox, 0.003, oz] });
  parts.push({ geometry: hallWall(ox, oz, o.radius, 7, [{ angle: -Math.PI / 2, half: mouthHalfAngle(o.radius, o.corridor.halfWidth) }], 56, 0.5), color: '#4e3a3a', color2: '#2e2228', glow: 0.18 });
  const odome = new SphereGeometry(o.radius + 1.2, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  odome.scale(1, 0.55, 1);
  odome.translate(ox, 6.4, oz);
  parts.push({ geometry: flipFaces(odome), color: '#30222a', color2: '#221a20', glow: 0.1 });
  // The drain: a smooth funnel seen from inside, sinking to a dark pit (the floor is not cut; the
  // pit is a dark disc and the rim keeps the player out — a service endpoint, not a jump).
  const [dx, , dz] = o.drain;
  parts.push({ geometry: flipFaces(lathe([[2.55, 0.9], [2.3, 0.72], [1.8, 0.4], [1.35, 0.12], [1.1, 0.03]], 72)), color: '#3a2a2c', color2: '#22161a', glow: 0.05, position: [dx, 0, dz] });
  parts.push({ geometry: new CircleGeometry(1.15, 64).rotateX(-Math.PI / 2), color: '#0a0507', position: [dx, 0.035, dz] });
  parts.push({ geometry: new TorusGeometry(2.55, 0.28, 20, 80), color: '#c8a08a', color2: '#9a7a6a', glow: 0.55, position: [dx, 0.85, dz], rotation: [Math.PI / 2, 0, 0] });
  for (const os of OUTLET_SOCKETS.filter((x) => x.region === 'distal' && Math.hypot(x.position[0] - ox, x.position[2] - oz) < o.radius)) {
    const len = Math.hypot(os.position[0] - dx, os.position[2] - dz);
    const groove = new PlaneGeometry(0.9, len, 1, 4);
    groove.rotateX(-Math.PI / 2);
    parts.push({ geometry: groove, color: '#3a2a2e', glow: 0.25, position: [(os.position[0] + dx) / 2, 0.012, (os.position[2] + dz) / 2], rotation: [0, Math.atan2(os.position[0] - dx, os.position[2] - dz), 0] });
  }
  // Signpost: a tall stalk with a round sign bearing a downward-arrow glyph (geometry, not text).
  // The sign faces the corridor (−z), so it reads from the distal colon's south mouth.
  const sp: [number, number, number] = [ox - 3.4, 0, oz - 5.2];
  parts.push({ geometry: new CylinderGeometry(0.16, 0.22, 2.6, 20), color: '#8a6a60', position: [sp[0], 1.3, sp[2]] });
  parts.push({ geometry: new CylinderGeometry(1.0, 1.0, 0.16, 56), color: '#efe2c8', glow: 0.7, position: [sp[0], 2.9, sp[2]], rotation: [Math.PI / 2, 0, 0] });
  parts.push({ geometry: new TorusGeometry(1.0, 0.09, 12, 56), color: '#ff9a6a', glow: 1, position: [sp[0], 2.9, sp[2] - 0.05] });
  parts.push({ geometry: new RoundedBoxGeometry(0.24, 0.85, 0.1, 1, 0.05), color: '#3a1e1a', position: [sp[0], 3.05, sp[2] - 0.12] });
  parts.push({ geometry: new ConeGeometry(0.42, 0.48, 6), color: '#3a1e1a', position: [sp[0], 2.5, sp[2] - 0.12], rotation: [Math.PI, 0, 0] });
  // Stage 5 tease: the neural console pedestal beside the drain (wakes with the Stage 4 gate).
  parts.push({ geometry: wobble(lathe([[0.9, 0], [0.7, 0.4], [0.45, 1.0], [0.6, 1.25], [0.75, 1.3]], 40), 0.05, 3), color: '#7a5a72', color2: '#5a3e56', glow: 0.2, position: [ox + 5, 0, oz - 2.5] });
  // M9: luminous stream round the wall band (merged into the tissue mesh).
  const blockedD = regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, [{ angle: -Math.PI / 2, half: north + 0.15 }, { angle: Math.PI / 2, half: south + 0.15 }]);
  // M12: moved in from R − 4.4 (hidden under the M10 floor villi band) onto the open floor.
  parts.push(...streamParts(cx, cz, R - 10.5, [[0, Math.PI * 2]], blockedD, 1.3, 0.045, true));
  parts.push(...poolParts('distal', cx, cz, R, distalFloorBlocked(), 10));
  return parts;
}

/** M11 mid-ground keep-clear (the distal decor clearance is already path/pad/socket-fine). */
function distalFloorBlocked(): (x: number, z: number) => boolean {
  const [cx, , cz] = DISTAL.center;
  const R = DISTAL.radius;
  return decorBlocked(cx, cz, DISTAL_DECOR_CLEAR, [], [{ angle: -Math.PI / 2, half: mouthHalfAngle(R, DISTAL.corridor.halfWidth) + 0.15 }, { angle: Math.PI / 2, half: mouthHalfAngle(R, DISTAL.outlet.corridor.halfWidth) + 0.15 }], 0.4);
}

/** Veins: thin bright filaments along noise ridges on walls and dome (aGlow mask). */
function paintVeins(g: BufferGeometry): void {
  const pos = g.getAttribute('position');
  const glow = g.getAttribute('aGlow') as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const v = glow.getX(i) ?? 0;
    if (v <= 0 || v >= 0.45) continue;
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.abs(Math.sin(x * 0.29 + Math.cos(z * 0.23) * 2.3 + y * 0.4));
    glow.setX(i, v * Math.max(0, (n - 0.87) / 0.13) * 2.2 + hash3(x, y, z) * 0.02);
  }
}

export interface DistalView {
  readonly group: Group;
  readonly uniforms: SharedUniforms;
  setBuildMode(on: boolean): void;
  sync(state: Readonly<WorldState>): void;
  setVisible(visible: boolean, cameraPosition: Vector3): void;
  animate(seconds: number, dt: number, reducedMotion: boolean): void;
  applyQuality(p: QualityPreset): void;
  primeForWarmup(on: boolean): void;
  dispose(): void;
}

export function buildDistalView(scene: Scene, niche: SharedUniforms, preset: QualityPreset): DistalView {
  const group = new Group();
  group.name = 'distal-region';
  group.visible = false;
  scene.add(group);
  const uniforms: SharedUniforms = { time: niche.time, heal: { value: 0 } };
  const droop = { value: 1 };
  const disposables: { dispose(): void }[] = [];
  const rng = new Random('distal-cosmetic');
  const [cx, , cz] = DISTAL.center;
  const R = DISTAL.radius;
  const scatter = buildScatter(group, uniforms, { name: 'distal', cx, cz, R, blocked: regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, [{ angle: -Math.PI / 2, half: mouthHalfAngle(R, DISTAL.corridor.halfWidth) + 0.15 }, { angle: Math.PI / 2, half: mouthHalfAngle(R, DISTAL.outlet.corridor.halfWidth) + 0.15 }]), tufts: 44, crystals: 34, floor: { blocked: distalFloorBlocked(), moss: 34, sprouts: 44, mushrooms: 22, pebbles: 20, tufts: 22, crystals: 12 } }, preset);
  const o = DISTAL.outlet;

  const cavernArea: CavernArea = {
    name: 'distal', cx, cz, R, wallH: DISTAL.wallHeight,
    blocked: regionBlocked(cx, cz, DISTAL_DECOR_CLEAR, []),
    mouths: [{ angle: -Math.PI / 2, half: mouthHalfAngle(R, DISTAL.corridor.halfWidth) + 0.12 }, { angle: Math.PI / 2, half: mouthHalfAngle(R, DISTAL.outlet.corridor.halfWidth) + 0.15 }],
    haze: [1, 0.66, 0.62],
  };
  const windows = cavernWindows(cavernArea);
  const tissueGeo = cavernTissue(mergeParts(tissueParts()), cavernArea, windows);
  paintVeins(tissueGeo);
  const cavern = buildCavern(group, uniforms, cavernArea, windows, preset);
  const tissueMat = tissueMaterial(uniforms);
  const tissue = new Mesh(tissueGeo, tissueMat);
  tissue.name = 'distal-tissue';
  tissue.matrixAutoUpdate = false;
  tissue.updateMatrix();
  group.add(tissue);
  disposables.push(tissueGeo, tissueMat);

  // Healthy palette overlay: rose and green mottling over floor and lower walls, faded in by healing
  // (one transparent draw; collision never changes — spec §12.1).
  const healParts: Part[] = [];
  const hf = new CircleGeometry(R + 0.8, 128);
  hf.rotateX(-Math.PI / 2);
  healParts.push({ geometry: hf, color: '#e88aa6', color2: '#7ac88a', position: [cx, 0.02, cz] });
  const hw = hallWall(cx, cz, R - 0.15, DISTAL.wallHeight * 0.55, [{ angle: -Math.PI / 2, half: mouthHalfAngle(R, DISTAL.corridor.halfWidth) }, { angle: Math.PI / 2, half: mouthHalfAngle(R, o.corridor.halfWidth) }], 96);
  healParts.push({ geometry: hw, color: '#f0a0b8', color2: '#8ad89a' });
  const healGeo = mergeParts(healParts);
  const healMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const heal = new Mesh(healGeo, healMat);
  heal.renderOrder = 1;
  heal.visible = false;
  group.add(heal);
  disposables.push(healGeo, healMat);

  // Build pads (same look/program as the other regions' pads).
  const padGeo = mergeParts(
    DISTAL.pads.map((p) => {
      const w = p.maxX - p.minX;
      const d = p.maxZ - p.minZ;
      const geo = new PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d));
      geo.rotateX(-Math.PI / 2);
      return { geometry: geo, color: '#b08aa8', color2: '#8ab09a', position: [(p.minX + p.maxX) / 2, p.y + 0.015, (p.minZ + p.maxZ) / 2] as [number, number, number] };
    }),
  );
  const padMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: new Color('#ffb0c8'), emissiveIntensity: 0.03, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const pads = new Mesh(padGeo, padMat);
  pads.renderOrder = 1;
  group.add(pads);
  disposables.push(padGeo, padMat);

  // The arch's membrane: a translucent sheet hanging under the arch (one transparent draw).
  const a = DISTAL.arch;
  const sheetGeo = new CircleGeometry(a.span - a.thickness * 0.6, 96, 0, Math.PI);
  sheetGeo.scale(1, (a.height - a.thickness * 0.6) / (a.span - a.thickness * 0.6), 1);
  const sheetMat = new MeshStandardMaterial({ color: '#ffd8e8', roughness: 0.25, transparent: true, opacity: 0.16, depthWrite: false, emissive: new Color('#a04a78'), emissiveIntensity: 0.4, side: DoubleSide });
  const sheet = new Mesh(sheetGeo, sheetMat);
  sheet.position.set(a.center[0], 0, a.center[2]);
  sheet.renderOrder = 2;
  group.add(sheet);
  disposables.push(sheetGeo, sheetMat);
  const arch = buildArch(uniforms);
  let archTintAt = -1;
  group.add(arch.tube.mesh, arch.lattice.mesh);
  disposables.push(arch.tube, arch.lattice, arch.tubeMat, arch.latticeMat);

  // Neural pulse: bright beads running along the arch (one instanced additive draw).
  const beadGeo = new SphereGeometry(0.55, 24, 16);
  const beadMat = new MeshBasicMaterial({ color: '#ffe0f2', transparent: true, opacity: 0.9, depthWrite: false, blending: AdditiveBlending });
  const beads = new InstancedMesh(beadGeo, beadMat, PULSE_BEADS);
  beads.frustumCulled = false;
  group.add(beads);
  // Final-test neural console (spec §11 Stage 5 payoff): a crown of light over the outlet pedestal
  // that wakes dimly with the Stage 4 gate and blazes once Stage 5 completes. Additive, one draw,
  // only while the console is awake.
  const oc = DISTAL.outlet.center;
  const crownMat = new MeshBasicMaterial({ color: '#f0d8ff', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
  const crownGeo = mergeParts([
    { geometry: new TorusGeometry(0.7, 0.05, 12, 64), color: '#ffffff', position: [0, 1.75, 0], rotation: [Math.PI / 2, 0, 0] },
    { geometry: new TorusGeometry(0.45, 0.04, 12, 48), color: '#ffffff', position: [0, 2.15, 0], rotation: [Math.PI / 2, 0, 0] },
    { geometry: new SphereGeometry(0.22, 28, 20), color: '#ffffff', position: [0, 2.55, 0] },
    { geometry: new CylinderGeometry(0.03, 0.03, 1.2, 12), color: '#ffffff', position: [0, 2.0, 0] },
  ]);
  const crown = new Mesh(crownGeo, crownMat);
  crown.position.set(oc[0] + 5, 0, oc[2] - 2.5);
  crown.visible = false;
  crown.name = 'final-console';
  group.add(crown);
  disposables.push(crownGeo, crownMat);
  disposables.push(beadGeo, beadMat);
  const _bp = new Vector3();
  const _bo = new Object3D();

  // Shafts + inlet beam + pool glow + floor chevrons toward the drain: one additive draw.
  const fxParts: BufferGeometry[] = [];
  const colorize = (geo: BufferGeometry, fn: (x: number, y: number, z: number) => [number, number, number, number]) => {
    const p = geo.getAttribute('position');
    const col = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) col.set(fn(p.getX(i), p.getY(i), p.getZ(i)), i * 4);
    geo.setAttribute('color', new BufferAttribute(col, 4));
    const ni = geo.index ? geo.toNonIndexed() : geo;
    if (ni !== geo) geo.dispose();
    ni.deleteAttribute('normal');
    ni.deleteAttribute('uv');
    fxParts.push(ni);
  };
  const cone = (x: number, z: number, top: number, bottom: number, h: number, alpha: number, tint: [number, number, number]) => {
    const geo = new CylinderGeometry(top, bottom, h, 40, 6, true);
    colorize(geo, (_x, y) => {
      const v = (y + h / 2) / h;
      return [tint[0], tint[1], tint[2], Math.sin(v * Math.PI) * alpha * (0.4 + 0.6 * v)];
    });
    fxParts[fxParts.length - 1]!.translate(x, h / 2, z);
  };
  const disc = (x: number, z: number, r: number, alpha: number, tint: [number, number, number], y = 0.04) => {
    const geo = new CircleGeometry(r, 56);
    geo.rotateX(-Math.PI / 2);
    colorize(geo, (px, _y, pz) => {
      const d = Math.hypot(px, pz) / r;
      return [tint[0], tint[1], tint[2], alpha * (1 - d * d * 0.7)];
    });
    fxParts[fxParts.length - 1]!.translate(x, y, z);
  };
  cone(DISTAL.inlet[0], DISTAL.inlet[2], 1.4, 2.4, DISTAL.domeHeight - 3, 0.55, [1, 0.72, 0.8]);
  for (const [x, z, r] of DISTAL.shafts) cone(x, z, r * 0.45, r, DISTAL.domeHeight - 1, 0.28, [1, 0.78, 0.86]);
  for (const pk of DISTAL.pockets) {
    disc(pk.position[0], pk.position[2], 1.25, 0.85, [1, 0.55, 0.75]);
    cone(pk.position[0], pk.position[2], 0.25, 0.9, 5, 0.2, [1, 0.6, 0.8]);
  }
  // Glow in each immune crypt.
  for (const e of REGIONS.distal.immuneEntries) disc(e[0] + (cx - e[0]) * 0.04, e[2] + (cz - e[2]) * 0.04, 1.6, 0.35, [1, 0.95, 0.85], 0.05);
  // Chevrons on the floor pointing from the south mouth to the drain (signposting, not text).
  for (let i = 0; i < 4; i++) {
    const z = o.center[2] - o.radius + 1.2 + i * 1.6;
    const chev = new RingGeometry(0.6, 1.0, 3, 1, Math.PI / 2 - 0.9, 1.8);
    chev.rotateX(-Math.PI / 2);
    colorize(chev, () => [1, 0.62, 0.4, 0.7 - i * 0.1]);
    fxParts[fxParts.length - 1]!.translate(o.center[0], 0.03, z);
  }
  disc(o.drain[0], o.drain[2], 2.4, 0.35, [1, 0.55, 0.35], 0.95);
  const fxGeo = new BufferGeometry();
  {
    let n = 0;
    for (const p of fxParts) n += p.getAttribute('position').count;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 4);
    let off = 0;
    for (const p of fxParts) {
      pos.set(p.getAttribute('position').array as Float32Array, off * 3);
      col.set(p.getAttribute('color').array as Float32Array, off * 4);
      off += p.getAttribute('position').count;
      p.dispose();
    }
    fxGeo.setAttribute('position', new BufferAttribute(pos, 3));
    fxGeo.setAttribute('color', new BufferAttribute(col, 4));
    fxGeo.computeBoundingSphere();
  }
  const fxMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const fx = new Mesh(fxGeo, fxMat);
  group.add(fx);
  disposables.push(fxGeo, fxMat);

  // Rose/green flora fronds along the walls: droop and dull while damaged, stand up as the colon
  // heals (shares the villus sway program; single LOD at low triangle count).
  const clear = (x: number, z: number) => DISTAL_CLEAR.some((r) => x > r.minX - 0.8 && x < r.maxX + 0.8 && z > r.minZ - 0.8 && z < r.maxZ + 0.8);
  const nHalf = mouthHalfAngle(R, DISTAL.corridor.halfWidth) + 0.12;
  const sHalf = mouthHalfAngle(R, o.corridor.halfWidth) + 0.12;
  const flora = new InstancedMesh(gradientCapsule(0.45, 1.6, 4, 12, '#b04a70', '#9ae0a8'), villusSwayMaterial(uniforms, droop), MAX_FLORA);
  flora.name = 'distal-flora';
  flora.boundingSphere = new Sphere(new Vector3(cx, 4, cz), R + 2);
  flora.matrixAutoUpdate = false;
  const dummy = new Object3D();
  const fcol = new Color();
  let nf = 0;
  let guard = 0;
  while (nf < MAX_FLORA && guard++ < 20000) {
    const ang = rng.range(0, Math.PI * 2);
    let dN = ang + Math.PI / 2;
    let dS = ang - Math.PI / 2;
    dN = Math.atan2(Math.sin(dN), Math.cos(dN));
    dS = Math.atan2(Math.sin(dS), Math.cos(dS));
    if (Math.abs(dN) < nHalf || Math.abs(dS) < sHalf) continue;
    const r = R - rng.range(0.5, 4.5);
    const x = cx + Math.cos(ang) * r;
    const z = cz + Math.sin(ang) * r;
    if (clear(x, z)) continue;
    const h = rng.range(2.2, 6.5);
    const w = rng.range(0.7, 1.3);
    dummy.position.set(x, 0, z);
    dummy.rotation.set(rng.range(-0.08, 0.08), rng.range(0, Math.PI * 2), rng.range(-0.08, 0.08));
    dummy.scale.set(w, h / 2.5, w);
    dummy.updateMatrix();
    flora.setMatrixAt(nf, dummy.matrix);
    flora.setColorAt(nf, fcol.setHSL(rng.next() < 0.45 ? 0.36 + rng.range(-0.04, 0.04) : 0.93 + rng.range(-0.03, 0.03), rng.range(0.5, 0.7), rng.range(0.62, 0.82)));
    nf++;
  }
  flora.count = nf;
  const floraTotal = nf;
  let floraDetail = 1;
  group.add(flora);
  disposables.push(flora.geometry, flora.material as MeshStandardMaterial);

  // Drifting motes and dark drain particles (one Points draw each).
  const sprite = softSprite();
  disposables.push(sprite);
  const maxMotes = 320;
  const motePos = new Float32Array(maxMotes * 3);
  for (let i = 0; i < maxMotes; i++) {
    const ang = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * (R - 1);
    motePos.set([Math.cos(ang) * r, rng.range(0.3, 14), Math.sin(ang) * r], i * 3);
  }
  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', new BufferAttribute(motePos, 3));
  moteGeo.computeBoundingSphere();
  const moteMat = new PointsMaterial({ map: sprite, color: '#ffc8dc', size: 0.13, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending });
  const motes = new Points(moteGeo, moteMat);
  motes.position.set(cx, 0, cz);
  group.add(motes);
  disposables.push(moteGeo, moteMat);
  const dpPos = new Float32Array(DRAIN_PARTICLES * 3);
  const dpBase = new Float32Array(DRAIN_PARTICLES * 2);
  for (let i = 0; i < DRAIN_PARTICLES; i++) {
    dpBase[i * 2] = rng.range(0, Math.PI * 2);
    dpBase[i * 2 + 1] = rng.range(0, 1);
  }
  const dpGeo = new BufferGeometry();
  dpGeo.setAttribute('position', new BufferAttribute(dpPos, 3));
  dpGeo.boundingSphere = new Sphere(new Vector3(o.drain[0], 0, o.drain[2]), 6);
  const dpMat = new PointsMaterial({ map: sprite, color: '#2a1416', size: 0.24, transparent: true, opacity: 0.85, depthWrite: false });
  const drainParticles = new Points(dpGeo, dpMat);
  group.add(drainParticles);
  disposables.push(dpGeo, dpMat);

  let unlocked = false;
  let healTarget = 0;
  let consoleTarget = 0;
  let consoleLevel = 0;
  let consoleReady = 0;
  let mealTarget = 0.1;
  let mealLevel = 0.1;
  let drainFlow = 0.2;
  let drainTarget = 0.2;
  let priming = false;
  const damagedEmissive = new Color('#a04a78');
  const healedEmissive = new Color('#ff9ac0');
  const view: DistalView = {
    group,
    uniforms,
    setBuildMode(on) {
      padMat.emissiveIntensity = on ? 0.3 : 0.03;
      padMat.opacity = on ? 0.9 : 0.28;
    },
    sync(state) {
      updateHealSeeds(uniforms, state, 'distal');
      unlocked = state.regions.distal.unlocked;
      const r = state.regions.distal;
      healTarget = Math.max(0, Math.min(1, (r.barrier - 25) / 55)) * Math.max(0.25, 1 - r.pathogen / 100);
      consoleTarget = state.progress.openGates.includes('outlet-console') ? 1 : 0;
      consoleReady = state.progress.openGates.includes('final-console') ? 1 : 0;
      const ev = state.host.event;
      mealTarget = ev?.phase === 'active' && ev.id !== 'firstMeal' ? 1 : ev?.phase === 'forecast' ? 0.35 : 0.12;
      // Dark particles follow the real relief / drain flow at the Waste Outlet.
      let flow = 0;
      for (const m of Object.values(state.machines)) if (m.region === 'distal' && (m.defId === 'reliefOutlet' || m.defId === 'wasteDrain')) flow += m.activity;
      drainTarget = 0.2 + Math.min(1, flow) * 0.8;
    },
    setVisible(visible, cam) {
      if (priming) return;
      const v = unlocked && visible;
      if (group.visible !== v) group.visible = v;
      if (v) cavern.setCamera(cam);
    },
    animate(seconds, dt, reducedMotion) {
      if (!group.visible) return;
      uniforms.heal.value += (healTarget - uniforms.heal.value) * Math.min(1, dt * 0.5);
      scatter.update(uniforms.heal.value);
      cavern.update(uniforms.heal.value);
      cavern.animate(seconds, dt, reducedMotion);
      const h = uniforms.heal.value;
      droop.value = 1 - h;
      // Foliage density follows healing (spec §12.1): sparse wilted flora → a lush border.
      const fc = Math.round(floraTotal * floraDetail * (0.35 + 0.65 * h));
      if (flora.count !== fc) flora.count = fc;
      healMat.opacity = h * 0.5;
      heal.visible = h > 0.02;
      sheetMat.emissive.copy(damagedEmissive).lerp(healedEmissive, h);
      _archLiq.copy(ARCH_DAMAGED).lerp(ARCH_HEALED, h);
      // M12: green-tinted glass full of lime liquid with bulbous cells bulging through it; the
      // cells dim and the glass dulls while the region is damaged.
      arch.tube.set(100, _archLiq, 0.1 + 0.45 * h, false);
      arch.lattice.set(-100, _archLiq, 0.15 + 0.85 * h, h < 0.2);
      if (Math.abs(archTintAt - h) > 0.02) {
        archTintAt = h;
        _archTint.copy(ARCH_TINT_DAMAGED).lerp(ARCH_TINT_HEALED, h);
        arch.tube.mesh.setColorAt(0, _archTint);
        arch.tube.mesh.instanceColor!.needsUpdate = true;
      }
      consoleLevel += (consoleTarget - consoleLevel) * Math.min(1, dt * 0.6);
      crown.visible = consoleLevel > 0.02;
      if (crown.visible) {
        crownMat.opacity = consoleLevel * (0.25 + 0.6 * consoleReady) * (reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(seconds * 2.2));
        if (!reducedMotion) crown.rotation.y = seconds * (0.2 + 0.5 * consoleReady);
      }
      mealLevel += (mealTarget - mealLevel) * Math.min(1, dt * 1.2);
      drainFlow += (drainTarget - drainFlow) * Math.min(1, dt);
      // Neural pulse: beads travel the arch; healthier tissue pulses faster and brighter.
      const speed = reducedMotion ? 0 : 0.08 + h * 0.14;
      for (let i = 0; i < PULSE_BEADS; i++) {
        const t = (seconds * speed + i / PULSE_BEADS) % 1;
        archPoint(t, _bp);
        const sc = 0.6 + 0.6 * Math.sin(t * Math.PI) * (0.5 + h);
        _bo.position.copy(_bp);
        _bo.scale.setScalar(sc);
        _bo.updateMatrix();
        beads.setMatrixAt(i, _bo.matrix);
      }
      beads.instanceMatrix.needsUpdate = true;
      beadMat.opacity = 0.45 + h * 0.5 + consoleLevel * 0.05;
      const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(seconds * (1.1 + h * 1.4));
      sheetMat.emissiveIntensity = 0.25 + h * 0.5 + pulse * 0.25;
      sheetMat.opacity = 0.12 + h * 0.12;
      if (!reducedMotion) {
        motes.rotation.y = seconds * 0.005;
        // Dark particles spiral down into the drain (non-graphic, they just vanish below the rim).
        for (let i = 0; i < DRAIN_PARTICLES; i++) {
          let k = (dpBase[i * 2 + 1] ?? 0) + dt * (0.12 + drainFlow * 0.25);
          if (k > 1) k -= 1;
          dpBase[i * 2 + 1] = k;
          const ang = (dpBase[i * 2] ?? 0) + k * 4;
          const rad = 2.4 * (1 - k) + 0.3;
          dpPos[i * 3] = o.drain[0] + Math.cos(ang) * rad;
          dpPos[i * 3 + 1] = 0.95 - k * 2.2;
          dpPos[i * 3 + 2] = o.drain[2] + Math.sin(ang) * rad;
        }
        (dpGeo.getAttribute('position') as BufferAttribute).needsUpdate = true;
      }
      dpMat.opacity = 0.45 + drainFlow * 0.45;
      fxMat.opacity = 0.2 + mealLevel * 0.22 + h * 0.1 + consoleLevel * 0.08 + (reducedMotion ? 0 : Math.sin(seconds * 1.1) * 0.03);
    },
    applyQuality(p) {
      scatter.applyQuality(p);
      cavern.applyQuality(p);
      floraDetail = Math.max(0.4, p.detail);
      flora.count = Math.round(floraTotal * floraDetail * (0.35 + 0.65 * uniforms.heal.value));
      const moteCount = Math.round(maxMotes * p.detail);
      if (moteGeo.drawRange.count !== moteCount) moteGeo.setDrawRange(0, moteCount);
    },
    primeForWarmup(on) {
      scatter.primeForWarmup(on);
      cavern.primeForWarmup(on);
      priming = on;
      group.visible = on || (group.visible && unlocked);
      heal.visible = on || heal.visible;
      crown.visible = on || crown.visible;
    },
    dispose() {
      scatter.dispose();
      cavern.dispose();
      for (const d of disposables) d.dispose();
      beads.dispose();
      flora.dispose();
      group.removeFromParent();
    },
  };
  view.applyQuality(preset);
  return view;
}
