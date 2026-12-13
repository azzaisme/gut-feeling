/**
 * The Villus Forest region (spec §4, §11, §12.1): salmon tissue with mint/cyan healthy tips, a
 * forest of giant villi (instanced, two LOD levels), a branching capillary arch, layered light
 * shafts, its own glowing collector inlet and the basin gate ring in the east wall (a sightline
 * from the arrival mouth). Static structure is one merged tissue mesh; repeated scenery is
 * instanced; every material reuses a program the niche already compiles. No shadows.
 *
 * Region visibility culling: the whole group is hidden while the region is locked, and while the
 * camera is in the niche and the corridor portal is outside the view frustum.
 */
import { updateHealSeeds } from './HealSeeds';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Sphere,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { VILLUS, VILLUS_CLEAR } from '../data/villus';
import { BASIN } from '../data/basin';
import { Random } from '../sim/Random';
import type { WorldState } from '../sim/WorldState';
import { rampBox } from '../world/NicheLayout';
import { mouthHalfAngle } from '../world/WorldLayout';
import { flipFaces, gradientCapsule, hash3, mergeParts, wobble, type Part, smoothNormals } from './GeometryKit';
import { tissueMaterial, villusSwayMaterial, type SharedUniforms } from './Materials';
import { softSprite } from './NicheScene';
import type { QualityPreset } from './QualityPresets';
import { buildScatter, layoutBlocked, poolParts, regionBlocked, streamParts } from './Scatter';
import { buildCavern, cavernTissue, cavernWindows, type CavernArea } from './Cavern';

/** Giant villi closer than this use the detailed mesh. */
const LOD_NEAR = 24;
const MAX_FOREST = 300;

export interface RegionGates {
  unlocked: boolean;
  eastOpen: boolean;
}

/** Inner wall of a round hall with openings at given angles (faces the centre). */
function hallWall(cx: number, cz: number, R: number, H: number, gaps: readonly { angle: number; half: number }[]): BufferGeometry {
  const cols = 132;
  const rows = 10;
  const pos: number[] = [];
  const uv: number[] = [];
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
    const fold = 0.6 * Math.abs(Math.sin(a * 13)) + 0.3 * Math.sin(a * 29 + y * 0.5);
    const lean = Math.sin(v * Math.PI * 0.5) * 0.9;
    const r = R + 0.4 + fold - lean * 0.45 + (j === 0 ? 0.3 : 0);
    return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  };
  for (let i = 0; i < cols; i++) {
    const a0 = (i / cols) * Math.PI * 2;
    const a1 = ((i + 1) / cols) * Math.PI * 2;
    if (inGap((a0 + a1) / 2)) continue;
    for (let j = 0; j < rows; j++) {
      const p00 = P(a0, j), p10 = P(a1, j), p01 = P(a0, j + 1), p11 = P(a1, j + 1);
      pos.push(...p00, ...p01, ...p10, ...p10, ...p01, ...p11);
      for (let k = 0; k < 6; k++) uv.push(i / cols, j / rows);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  smoothNormals(g);
  return g;
}

/** Branching capillary arch over the path in front of the basin gate (glowing veins). */
function capillaryArch(): Part[] {
  const a = VILLUS.arch;
  const parts: Part[] = [];
  const tube = (pts: [number, number, number][], r: number, glow: number): Part => ({
    geometry: new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p))), 60, r, 16, false),
    color: '#ff9c8c',
    color2: '#d9606e',
    glow,
  });
  const half = a.span / 2;
  parts.push(tube([[a.x, 0, -half], [a.x - 0.8, a.height * 0.6, -half * 0.75], [a.x, a.height, 0], [a.x + 0.8, a.height * 0.6, half * 0.75], [a.x, 0, half]], 0.55, 0.9));
  // Branches climbing into the dome and down into the forest.
  parts.push(tube([[a.x, a.height * 0.85, -2], [a.x - 4, a.height + 2.5, -5], [a.x - 9, a.height + 3.5, -9]], 0.28, 1));
  parts.push(tube([[a.x, a.height * 0.85, 2], [a.x - 3, a.height + 2, 6], [a.x - 7, a.height + 4, 11]], 0.28, 1));
  parts.push(tube([[a.x, a.height, 0], [a.x + 2.5, a.height + 2.5, 1], [a.x + 4, a.height + 4.5, -1]], 0.22, 1));
  parts.push(tube([[a.x - 0.4, a.height * 0.4, -half * 0.85], [a.x - 4, a.height * 0.3, -half - 2], [a.x - 8, 0.3, -half - 3]], 0.2, 0.8));
  parts.push(tube([[a.x - 0.4, a.height * 0.4, half * 0.85], [a.x - 4, a.height * 0.35, half + 2], [a.x - 7, 0.3, half + 3.5]], 0.2, 0.8));
  // Glowing nodules along the arch.
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const z = -half + t * a.span;
    const y = Math.sin(t * Math.PI) * a.height;
    parts.push({ geometry: new SphereGeometry(0.42, 20, 16), color: '#ffe0b0', glow: 1, position: [a.x, y, z] });
  }
  return parts;
}

function tissueParts(): Part[] {
  const [cx, , cz] = VILLUS.center;
  const R = VILLUS.radius;

  const c = VILLUS.corridor;
  const g = VILLUS.gate;
  const parts: Part[] = [];
  const floor = new CircleGeometry(R + 1.4, 192);
  floor.rotateX(-Math.PI / 2);
  parts.push({ geometry: floor, color: '#dc7a88', color2: '#b85a74', position: [cx, 0, cz] });
  const cfloor = new PlaneGeometry(c.x1 - c.x0 + 2, c.halfWidth * 2 + 1.6, 8, 2);
  cfloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: cfloor, color: '#c97a6c', color2: '#a95a5a', position: [(c.x0 + c.x1) / 2 + 1, 0.005, 0] });
  const west = mouthHalfAngle(R, c.halfWidth);
  const east = mouthHalfAngle(R, g.tunnelHalfWidth);
  parts.push({ geometry: hallWall(cx, cz, R, VILLUS.wallHeight, [{ angle: Math.PI, half: west }, { angle: 0, half: east }]), color: '#e87a80', color2: '#b44a68', glow: 0.35 });
  const dome = new SphereGeometry(R + 1.8, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, (VILLUS.domeHeight - VILLUS.wallHeight + 1) / (R + 1.8), 1);
  dome.translate(cx, VILLUS.wallHeight - 0.6, cz);
  wobble(dome, 0.55, 0.3);
  parts.push({ geometry: flipFaces(dome), color: '#c25a72', color2: '#8a3a5a', glow: 0.3 });
  for (const s of VILLUS.shelves) {
    const geo = new RoundedBoxGeometry(s.size[0], s.size[1], s.size[2], 3, Math.min(0.4, s.size[1] / 2.2));
    parts.push({ geometry: geo, color: s.kind === 'shelf' ? '#eca78c' : '#b9616a', color2: s.kind === 'shelf' ? '#d48474' : '#934659', position: [...s.position] });
  }
  for (const r of VILLUS.ramps) {
    const b = rampBox(r);
    parts.push({ geometry: new RoundedBoxGeometry(b.size[0], b.size[1], b.size[2], 2, 0.12), color: '#e39e84', color2: '#cb7c6e', position: [...b.position], rotation: [b.pitch, b.yaw, 0] });
  }
  // Corridor tube from the niche outlet to the west mouth, and the short basin tease tunnel.
  const corridorLen = c.x1 - 29;
  const tube = new CylinderGeometry(c.halfWidth + 0.6, c.halfWidth + 0.6, corridorLen, 48, 6, true);
  tube.rotateZ(Math.PI / 2);
  wobble(tube, 0.18, 0.8);
  parts.push({ geometry: flipFaces(tube), color: '#b9656c', color2: '#8c4558', glow: 0.55, position: [29 + corridorLen / 2, 4.2, 0] });
  // East corridor: from the basin ring to the fermentation basin's west mouth (M3: no end cap).
  const eastLen = BASIN.corridor.x1 - (cx + R) + 1.5;
  const eastTube = new CylinderGeometry(g.tunnelHalfWidth + 0.6, g.tunnelHalfWidth + 0.6, eastLen, 48, 6, true);
  eastTube.rotateZ(Math.PI / 2);
  wobble(eastTube, 0.18, 0.8);
  parts.push({ geometry: flipFaces(eastTube), color: '#8a5a6e', color2: '#5d3a52', glow: 0.5, position: [cx + R + eastLen / 2 - 0.5, g.center[1] - 0.4, 0] });
  // Food inlet orifice in the dome above the villus collector site.
  parts.push({ geometry: new TorusGeometry(2.0, 0.55, 20, 64), color: '#f2b27c', glow: 0.8, position: [VILLUS.inlet[0], VILLUS.domeHeight - 0.9, VILLUS.inlet[2]], rotation: [Math.PI / 2, 0, 0] });
  parts.push(...capillaryArch());
  // M9: a shallow luminous stream winding round the wall band (merged into the tissue mesh).
  const blockedV = regionBlocked(cx, cz, VILLUS_CLEAR, [{ angle: Math.PI, half: west + 0.15 }, { angle: 0, half: east + 0.15 }]);
  parts.push(...streamParts(cx, cz, R - 4.2, [[0, Math.PI * 2]], blockedV, 1.3, 0.045, true));
  parts.push(...poolParts('villus', cx, cz, R, villusFloorBlocked(), 8));
  return parts;
}

/** M11 mid-ground keep-clear: pads, shelves, ramps, sockets, the inflow site, the main path. */
function villusFloorBlocked(): (x: number, z: number) => boolean {
  const [cx, , cz] = VILLUS.center;
  const R = VILLUS.radius;
  return layoutBlocked(cx, cz, VILLUS, [
    { minX: 36, maxX: 90, minZ: -3, maxZ: 3 }, // main path west mouth → basin gate
    { minX: 41, maxX: 46.5, minZ: -8.5, maxZ: -3.5 }, // tissue seep
    { minX: 75, maxX: 87, minZ: -7, maxZ: 7 }, // capillary arch legs and gate approach
  ], [], [{ angle: Math.PI, half: mouthHalfAngle(R, VILLUS.corridor.halfWidth) + 0.15 }, { angle: 0, half: mouthHalfAngle(R, VILLUS.gate.tunnelHalfWidth) + 0.15 }]);
}

/** Veins on walls/dome/arch: thin bright filaments along noise ridges (aGlow mask). */
function paintVeins(g: BufferGeometry): void {
  const pos = g.getAttribute('position');
  const glow = g.getAttribute('aGlow') as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const v = glow.getX(i) ?? 0;
    if (v <= 0 || v >= 0.85) continue; // keep the arch and orifice fully lit
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.abs(Math.sin(x * 0.4 + Math.sin(z * 0.27) * 2.4 + y * 0.31));
    glow.setX(i, v * Math.max(0, (n - 0.85) / 0.15) * 2.4 + hash3(x, y, z) * 0.02);
  }
}

export interface VillusView {
  readonly group: Group;
  readonly uniforms: SharedUniforms;
  setBuildMode(on: boolean): void;
  sync(state: Readonly<WorldState>): void;
  /** Region visibility (decided by the app's region culler) + forest LOD around the camera. */
  setVisible(visible: boolean, cameraPosition: Vector3): void;
  animate(seconds: number, dt: number, reducedMotion: boolean): void;
  applyQuality(p: QualityPreset): void;
  /** Make every mesh drawable for the boot warm-up (all programs compiled before the menu). */
  primeForWarmup(on: boolean): void;
  readonly forestCounts: { near: number; far: number };
  dispose(): void;
}

export function buildVillusView(scene: Scene, niche: SharedUniforms, preset: QualityPreset): VillusView {
  const group = new Group();
  group.name = 'villus-region';
  scene.add(group);
  const uniforms: SharedUniforms = { time: niche.time, heal: { value: 0 } };
  const droop = { value: 1 };
  const disposables: { dispose(): void }[] = [];
  const rng = new Random('villus-cosmetic');
  const [cx, , cz] = VILLUS.center;
  const R = VILLUS.radius;
  const scatter = buildScatter(group, uniforms, { name: 'villus', cx, cz, R, blocked: regionBlocked(cx, cz, VILLUS_CLEAR, [{ angle: Math.PI, half: mouthHalfAngle(R, VILLUS.corridor.halfWidth) + 0.15 }, { angle: 0, half: mouthHalfAngle(R, VILLUS.gate.tunnelHalfWidth) + 0.15 }]), tufts: 44, crystals: 22, floor: { blocked: villusFloorBlocked(), moss: 28, sprouts: 36, mushrooms: 18, pebbles: 14, tufts: 18, crystals: 10 } }, preset);

  const cavernArea: CavernArea = {
    name: 'villus', cx, cz, R, wallH: VILLUS.wallHeight,
    blocked: regionBlocked(cx, cz, VILLUS_CLEAR, []),
    mouths: [{ angle: Math.PI, half: mouthHalfAngle(R, VILLUS.corridor.halfWidth) + 0.12 }, { angle: 0, half: mouthHalfAngle(R, VILLUS.gate.tunnelHalfWidth) + 0.3 }],
    haze: [1, 0.7, 0.55],
    wallVilli: 460,
    bandVilli: 300,
  };
  const windows = cavernWindows(cavernArea);
  const tissueGeo = cavernTissue(mergeParts(tissueParts()), cavernArea, windows);
  paintVeins(tissueGeo);
  const cavern = buildCavern(group, uniforms, cavernArea, windows, preset);
  const tissueMat = tissueMaterial(uniforms);
  const tissue = new Mesh(tissueGeo, tissueMat);
  tissue.name = 'villus-tissue';
  tissue.matrixAutoUpdate = false;
  tissue.updateMatrix();
  group.add(tissue);
  disposables.push(tissueGeo, tissueMat);

  // Build pads (same look/program as the niche pads).
  const padGeo = mergeParts(
    VILLUS.pads.map((p) => {
      const w = p.maxX - p.minX;
      const d = p.maxZ - p.minZ;
      const geo = new PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d));
      geo.rotateX(-Math.PI / 2);
      return { geometry: geo, color: '#eaa58c', color2: '#d98e7c', position: [(p.minX + p.maxX) / 2, p.y + 0.015, (p.minZ + p.maxZ) / 2] as [number, number, number] };
    }),
  );
  const padMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: new Color('#ffb070'), emissiveIntensity: 0.03, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const pads = new Mesh(padGeo, padMat);
  pads.renderOrder = 1;
  group.add(pads);
  disposables.push(padGeo, padMat);

  // Basin gate ring (landmark, sightline from the arrival mouth) and its sealed membrane.
  const g = VILLUS.gate;
  const ringGeo = mergeParts([
    { geometry: new TorusGeometry(g.ringRadius, 0.8, 24, 96), color: '#9fd8c8', color2: '#7ab8a8', glow: 1 },
    ...Array.from({ length: 12 }, (_, i): Part => ({ geometry: new SphereGeometry(0.4, 20, 16), color: '#d8fff0', glow: 1, position: [Math.cos(i * 0.5236) * g.ringRadius, Math.sin(i * 0.5236) * g.ringRadius, 0.6] })),
  ]);
  const ringMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: new Color('#7affd8'), emissiveIntensity: 0.12 });
  const ring = new Mesh(ringGeo, ringMat);
  ring.position.set(cx + R - 0.1, g.center[1], 0);
  ring.rotation.y = -Math.PI / 2;
  group.add(ring);
  const memGeo = new CircleGeometry(g.ringRadius - 0.2, 80);
  const memMat = new MeshStandardMaterial({ color: '#4a3060', emissive: new Color('#7a50a0'), emissiveIntensity: 0.25, roughness: 0.3, transparent: true, opacity: 0.82, side: DoubleSide, depthWrite: false });
  const membrane = new Mesh(memGeo, memMat);
  membrane.position.set(cx + R - 0.15, g.center[1], 0);
  membrane.rotation.y = -Math.PI / 2;
  group.add(membrane);
  disposables.push(ringGeo, ringMat, memGeo, memMat);

  // Layered light shafts + the villus inlet beam: one additive draw (same program as the niche beam).
  const shaftParts: BufferGeometry[] = [];
  const cone = (x: number, z: number, top: number, bottom: number, h: number, alpha: number, tint: [number, number, number]) => {
    const geo = new CylinderGeometry(top, bottom, h, 40, 6, true);
    const p = geo.getAttribute('position');
    const col = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const v = (p.getY(i) + h / 2) / h;
      col[i * 4] = tint[0];
      col[i * 4 + 1] = tint[1];
      col[i * 4 + 2] = tint[2];
      col[i * 4 + 3] = Math.sin(v * Math.PI) * alpha * (0.4 + 0.6 * v);
    }
    geo.setAttribute('color', new BufferAttribute(col, 4));
    geo.translate(x, h / 2, z);
    const ni = geo.toNonIndexed();
    geo.dispose();
    ni.deleteAttribute('normal');
    ni.deleteAttribute('uv');
    shaftParts.push(ni);
  };
  const domeH = VILLUS.domeHeight;
  cone(VILLUS.inlet[0], VILLUS.inlet[2], 1.5, 2.6, domeH - 1, 0.6, [1, 0.78, 0.42]);
  for (const [x, z, r] of VILLUS.shafts) cone(x, z, r * 0.45, r, domeH - 0.5, 0.32, [0.75, 1, 0.92]);
  const shaftGeo = new BufferGeometry();
  {
    let n = 0;
    for (const p of shaftParts) n += p.getAttribute('position').count;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 4);
    let o = 0;
    for (const p of shaftParts) {
      pos.set(p.getAttribute('position').array as Float32Array, o * 3);
      col.set(p.getAttribute('color').array as Float32Array, o * 4);
      o += p.getAttribute('position').count;
      p.dispose();
    }
    shaftGeo.setAttribute('position', new BufferAttribute(pos, 3));
    shaftGeo.setAttribute('color', new BufferAttribute(col, 4));
    shaftGeo.computeBoundingSphere();
  }
  const shaftMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const shafts = new Mesh(shaftGeo, shaftMat);
  group.add(shafts);
  disposables.push(shaftGeo, shaftMat);

  // Giant villus forest: positions avoid pads, ramps, paths and sockets (decorative, no collision).
  const clear = (x: number, z: number) => VILLUS_CLEAR.some((r) => x > r.minX - 0.8 && x < r.maxX + 0.8 && z > r.minZ - 0.8 && z < r.maxZ + 0.8);
  const westHalf = mouthHalfAngle(R, VILLUS.corridor.halfWidth) + 0.1;
  const eastHalf = mouthHalfAngle(R, g.tunnelHalfWidth) + 0.1;
  const matrices: Matrix4[] = [];
  const colors: Color[] = [];
  const positions: Vector3[] = [];
  const dummy = new Object3D();
  let guard = 0;
  while (matrices.length < MAX_FOREST && guard++ < 20000) {
    // Two thirds hug the wall as a dense forest, the rest stand in clumps across the hall.
    const wallBand = matrices.length % 3 !== 2;
    const a = rng.range(0, Math.PI * 2);
    const signed = a > Math.PI ? a - Math.PI * 2 : a;
    if (Math.abs(signed) < eastHalf || Math.abs(Math.abs(signed) - Math.PI) < westHalf) continue;
    const r = wallBand ? R - rng.range(0.4, 4.5) : rng.range(14, R - 3.5);
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    if (clear(x, z)) continue;
    const h = wallBand ? rng.range(6, 13.5) : rng.range(3.5, 8.5);
    const w = rng.range(0.75, 1.35) * (wallBand ? 1.25 : 1);
    dummy.position.set(x, 0, z);
    dummy.rotation.set(rng.range(-0.1, 0.1), rng.range(0, Math.PI * 2), rng.range(-0.1, 0.1));
    dummy.scale.set(w, h / 3.1, w);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
    positions.push(new Vector3(x, h * 0.5, z));
    colors.push(new Color().setHSL(rng.next() < 0.5 ? 0.02 + rng.range(0, 0.04) : 0.5 + rng.range(-0.04, 0.04), rng.range(0.35, 0.55), rng.range(0.72, 0.92)));
  }
  const hiGeo = gradientCapsule(0.55, 2.0, 10, 24, '#f08080', '#86f0d0');
  const loGeo = gradientCapsule(0.55, 2.0, 2, 8, '#f08080', '#86f0d0');
  const forestMat = villusSwayMaterial(uniforms, droop);
  const near = new InstancedMesh(hiGeo, forestMat, matrices.length);
  const far = new InstancedMesh(loGeo, forestMat, matrices.length);
  near.name = 'villus-forest-near';
  far.name = 'villus-forest-far';
  // Bounds of the whole forest, shared by both LOD meshes (instances move between them).
  const bounds = new Sphere(new Vector3(cx, 6, cz), R + 2);
  for (const m of [near, far]) {
    m.boundingSphere = bounds.clone();
    m.matrixAutoUpdate = false;
    m.setColorAt(0, new Color(1, 1, 1));
    group.add(m);
  }
  disposables.push(hiGeo, loGeo, forestMat);
  let forestLimit = Math.round(matrices.length * preset.detail);
  const forestCounts = { near: 0, far: 0 };
  const lastLod = new Vector3(1e9, 0, 0);
  const partition = (from: Vector3) => {
    let n = 0;
    let f = 0;
    for (let i = 0; i < forestLimit; i++) {
      const p = positions[i]!;
      const dx = p.x - from.x;
      const dz = p.z - from.z;
      const target = dx * dx + dz * dz < LOD_NEAR * LOD_NEAR ? near : far;
      const k = target === near ? n++ : f++;
      target.setMatrixAt(k, matrices[i]!);
      target.setColorAt(k, colors[i]!);
    }
    near.count = n;
    far.count = f;
    near.instanceMatrix.needsUpdate = true;
    far.instanceMatrix.needsUpdate = true;
    if (near.instanceColor) near.instanceColor.needsUpdate = true;
    if (far.instanceColor) far.instanceColor.needsUpdate = true;
    forestCounts.near = n;
    forestCounts.far = f;
    lastLod.copy(from);
  };
  partition(new Vector3(cx, 0, cz));

  // Drifting motes (one Points draw; same program as the niche motes).
  const sprite = softSprite();
  disposables.push(sprite);
  const maxMotes = 420;
  const motePos = new Float32Array(maxMotes * 3);
  for (let i = 0; i < maxMotes; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * (R - 1);
    motePos[i * 3] = Math.cos(a) * r;
    motePos[i * 3 + 1] = rng.range(0.3, 13);
    motePos[i * 3 + 2] = Math.sin(a) * r;
  }
  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', new BufferAttribute(motePos, 3));
  moteGeo.computeBoundingSphere();
  const moteMat = new PointsMaterial({ map: sprite, color: '#c8ffe8', size: 0.13, transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending });
  const motes = new Points(moteGeo, moteMat);
  motes.position.set(cx, 0, cz);
  group.add(motes);
  disposables.push(moteGeo, moteMat);

  let unlocked = false;
  let eastOpen = 0;
  let eastTarget = 0;
  let healTarget = 0;
  let droopTarget = 1;
  let mealTarget = 0.1;
  let mealLevel = 0.1;
  let priming = false;

  const view: VillusView = {
    group,
    uniforms,
    forestCounts,
    setBuildMode(on) {
      padMat.emissiveIntensity = on ? 0.3 : 0.03;
      padMat.opacity = on ? 0.9 : 0.28;
    },
    sync(state) {
      updateHealSeeds(uniforms, state, 'villus');
      unlocked = state.regions.villus.unlocked;
      eastTarget = state.progress.openGates.includes('villus-east') ? 1 : 0;
      const r = state.regions.villus;
      healTarget = Math.max(0, Math.min(1, (r.recovery - 40) / 45));
      // Villi stand upright with healing; fully upright once Stage 2 is complete (§11 payoff).
      droopTarget = state.progress.gatesCompleted.includes(2) ? 0 : Math.max(0.15, Math.min(1, 1 - (r.recovery - 45) / 40));
      const ev = state.host.event;
      mealTarget = ev?.phase === 'active' && ev.id !== 'firstMeal' ? 1 : ev?.phase === 'forecast' ? 0.35 : 0.12;
    },
    setVisible(visible, cam) {
      if (priming) return;
      const v = unlocked && visible;
      if (group.visible !== v) group.visible = v;
      if (v && cam.distanceToSquared(lastLod) > 4) {
        partition(cam);
        cavern.setCamera(cam);
      }
    },
    animate(seconds, dt, reducedMotion) {
      if (!group.visible) return;
      uniforms.heal.value += (healTarget - uniforms.heal.value) * Math.min(1, dt * 0.5);
      scatter.update(uniforms.heal.value);
      cavern.update(uniforms.heal.value);
      cavern.animate(seconds, dt, reducedMotion);
      droop.value += (droopTarget - droop.value) * Math.min(1, dt * (reducedMotion ? 5 : 0.4));
      if (!reducedMotion) motes.rotation.y = seconds * 0.008;
      if (eastOpen !== eastTarget) {
        eastOpen += Math.sign(eastTarget - eastOpen) * Math.min(Math.abs(eastTarget - eastOpen), reducedMotion ? 1 : dt * 0.35);
        const s = Math.max(0.001, 1 - eastOpen);
        membrane.scale.set(s, s, 1);
        membrane.visible = eastOpen < 0.999;
        ringMat.emissiveIntensity = 0.12 + eastOpen * 1.0;
      }
      mealLevel += (mealTarget - mealLevel) * Math.min(1, dt * 1.2);
      shaftMat.opacity = 0.22 + mealLevel * 0.3 + (reducedMotion ? 0 : Math.sin(seconds * 1.3) * 0.03);
    },
    applyQuality(p) {
      scatter.applyQuality(p);
      cavern.applyQuality(p);
      const limit = Math.round(matrices.length * p.detail);
      if (limit !== forestLimit) {
        forestLimit = limit;
        partition(lastLod.x > 1e8 ? new Vector3(cx, 0, cz) : lastLod.clone());
      }
      const moteCount = Math.round(maxMotes * p.detail);
      if (moteGeo.drawRange.count !== moteCount) moteGeo.setDrawRange(0, moteCount);
    },
    primeForWarmup(on) {
      scatter.primeForWarmup(on);
      cavern.primeForWarmup(on);
      priming = on;
      group.visible = on || group.visible;
      if (on) {
        near.count = Math.max(1, near.count);
        far.count = Math.max(1, far.count);
      }
    },
    dispose() {
      scatter.dispose();
      cavern.dispose();
      for (const d of disposables) d.dispose();
      near.dispose();
      far.dispose();
      group.removeFromParent();
    },
  };
  view.applyQuality(preset);
  return view;
}
