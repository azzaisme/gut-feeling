/**
 * The Fermentation Basin region (spec §4, §11, §12.1): deep plum shadows, muted teal and honey
 * amber. Landmarks: the central domed fermentation chamber (translucent, liquid glowing inside,
 * bubbles rising), the bubble pools that ring it (the gas-vent pockets, with bubble columns), a
 * colonnade of crypt columns along the walls (instanced, two LOD levels), honey light shafts and the
 * sealed south gate to the distal colon, in sight from the west mouth.
 *
 * Performance first (docs/DECISIONS.md): static structure is one merged tissue mesh, repeated
 * scenery instanced, shafts + pools one additive mesh, bubbles and motes one Points draw each;
 * every material reuses a program the niche/villus already compile (the chamber sac uses the same
 * MeshStandard transparent variant as the villus membrane). No shadows.
 *
 * Healing payoff (spec §11 Stage 3): the basin starts stagnant and dull; with recovery the tissue
 * warms, the veins glow, bubbles rise faster and the chamber liquid turns from murky plum to teal.
 */
import { updateHealSeeds } from './HealSeeds';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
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
  Vector2,
  Vector3,
  type Scene,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BASIN, BASIN_CLEAR } from '../data/basin';
import { Random } from '../sim/Random';
import type { WorldState } from '../sim/WorldState';
import { rampBox } from '../world/NicheLayout';
import { mouthHalfAngle } from '../world/WorldLayout';
import { flipFaces, gradientCapsule, hash3, mergeParts, wobble, type Part } from './GeometryKit';
import { tissueMaterial, villusSwayMaterial, type SharedUniforms } from './Materials';
import { softSprite } from './NicheScene';
import type { QualityPreset } from './QualityPresets';
import { buildScatter, regionBlocked, streamParts } from './Scatter';

const LOD_NEAR = 24;
const MAX_COLUMNS = 150;
const MAX_BUBBLES = 360;

/** Inner wall of the round basin with openings at given angles (faces the centre). */
function hallWall(cx: number, cz: number, R: number, H: number, gaps: readonly { angle: number; half: number }[]): BufferGeometry {
  const cols = 140;
  const rows = 10;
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
    // Haustra: broad rounded pouches separated by deep folds (colon wall, not villi).
    const pouch = 0.9 * Math.abs(Math.sin(a * 9)) + 0.25 * Math.sin(a * 31 + y * 0.6);
    const lean = Math.sin(v * Math.PI * 0.5) * 1.1;
    const r = R + 0.4 + pouch - lean * 0.5 + (j === 0 ? 0.3 : 0);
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
  g.computeVertexNormals();
  return g;
}

const lathe = (pts: [number, number][], seg = 32) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), seg);

function tissueParts(): Part[] {
  const [cx, , cz] = BASIN.center;
  const R = BASIN.radius;

  const c = BASIN.corridor;
  const g = BASIN.gate;
  const ch = BASIN.chamber;
  const parts: Part[] = [];
  const floor = new CircleGeometry(R + 1.4, 96);
  floor.rotateX(-Math.PI / 2);
  parts.push({ geometry: floor, color: '#b45a74', color2: '#5a9490', position: [cx, 0, cz] });
  const cfloor = new PlaneGeometry(c.x1 - c.x0 + 2, c.halfWidth * 2 + 1.6, 6, 2);
  cfloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: cfloor, color: '#a85270', color2: '#8a4266', position: [(c.x0 + c.x1) / 2, 0.005, 0] });
  const west = mouthHalfAngle(R, c.halfWidth);
  const south = mouthHalfAngle(R, g.tunnelHalfWidth);
  parts.push({ geometry: hallWall(cx, cz, R, BASIN.wallHeight, [{ angle: Math.PI, half: west }, { angle: Math.PI / 2, half: south }]), color: '#a84a6c', color2: '#4a7e7a', glow: 0.35 });
  const dome = new SphereGeometry(R + 1.8, 72, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, (BASIN.domeHeight - BASIN.wallHeight + 1) / (R + 1.8), 1);
  dome.translate(cx, BASIN.wallHeight - 0.6, cz);
  wobble(dome, 0.7, 0.25);
  parts.push({ geometry: flipFaces(dome), color: '#7a3a62', color2: '#34505a', glow: 0.3 });
  for (const s of BASIN.shelves) {
    const geo = new RoundedBoxGeometry(s.size[0], s.size[1], s.size[2], 3, Math.min(0.4, s.size[1] / 2.2));
    parts.push({ geometry: geo, color: s.kind === 'shelf' ? '#6e4a6e' : '#4a2c4c', color2: s.kind === 'shelf' ? '#4a7a74' : '#2e4a4c', position: [...s.position] });
  }
  for (const r of BASIN.ramps) {
    const b = rampBox(r);
    parts.push({ geometry: new RoundedBoxGeometry(b.size[0], b.size[1], b.size[2], 2, 0.12), color: '#c07090', color2: '#6a9a92', position: [...b.position], rotation: [b.pitch, b.yaw, 0] });
  }
  // The first stretch of the south corridor (the distal view draws the rest down to its mouth).
  const tube = new CylinderGeometry(g.tunnelHalfWidth + 0.6, g.tunnelHalfWidth + 0.6, 4.5, 24, 2, true);
  tube.rotateX(Math.PI / 2);
  parts.push({ geometry: flipFaces(tube), color: '#9a4a6e', color2: '#6a3458', glow: 0.5, position: [cx, g.center[1] - 0.4, cz + R + 2.25] });
  const sfloor = new PlaneGeometry(g.tunnelHalfWidth * 2 + 1.6, 5, 2, 2);
  sfloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: sfloor, color: '#a85270', color2: '#8a4266', position: [cx, 0.005, cz + R + 2] });
  // Central fermentation chamber: a ribbed, muscular plinth that carries the translucent dome.
  parts.push({ geometry: wobble(lathe([[ch.radius + 0.8, 0], [ch.radius + 0.6, 0.6], [ch.radius + 0.1, 1.2], [ch.radius - 0.2, 1.35], [0, 1.3]], 48), 0.08, 2.2), color: '#8e5a52', color2: '#6a4040', glow: 0.25, position: [ch.center[0], 0, ch.center[2]] });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    // Honey-amber ribs arching over the dome (the chamber's living frame).
    const rib = new TorusGeometry(ch.radius + 0.15, 0.16, 6, 24, Math.PI);
    rib.rotateY(a);
    parts.push({ geometry: rib, color: '#ffc468', color2: '#d98a3a', glow: 0.55, position: [ch.center[0], 1.2, ch.center[2]], scale: [1, (ch.height - 1.2) / (ch.radius + 0.15), 1] });
  }
  parts.push({ geometry: new TorusGeometry(ch.radius + 0.35, 0.3, 8, 48), color: '#ffcf7a', glow: 0.8, position: [ch.center[0], 1.25, ch.center[2]], rotation: [Math.PI / 2, 0, 0] });
  // Gas chimney at the chamber crown (the chamber's own vent, decorative).
  parts.push({ geometry: lathe([[0.6, 0], [0.45, 0.8], [0.7, 1.6], [0.9, 1.9]], 20), color: '#c08a6a', color2: '#9a6852', glow: 0.4, position: [ch.center[0], ch.height - 0.2, ch.center[2]] });
  // Bubble pool rims (the gas pockets): low lips around each pool.
  for (const pk of BASIN.pockets) parts.push({ geometry: new TorusGeometry(1.35, 0.22, 8, 28), color: '#5fb8a8', color2: '#3e8a80', glow: 0.7, position: [pk.position[0], 0.08, pk.position[2]], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 0.5] });
  // Food inlet orifice in the dome above the basin collector site.
  parts.push({ geometry: new TorusGeometry(2.0, 0.55, 10, 32), color: '#ffc070', glow: 0.8, position: [BASIN.inlet[0], BASIN.domeHeight - 2.2, BASIN.inlet[2]], rotation: [Math.PI / 2, 0, 0] });
  // M9: luminous stream round the wall band (merged into the tissue mesh).
  const blockedB = regionBlocked(cx, cz, BASIN_CLEAR, [{ angle: Math.PI, half: west + 0.15 }, { angle: Math.PI / 2, half: south + 0.15 }]);
  parts.push(...streamParts(cx, cz, R - 4.2, [[0, Math.PI * 2]], blockedB));
  return parts;
}

/** Veins: thin bright filaments along noise ridges on walls and dome (aGlow mask). */
function paintVeins(g: BufferGeometry): void {
  const pos = g.getAttribute('position');
  const glow = g.getAttribute('aGlow') as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const v = glow.getX(i) ?? 0;
    if (v <= 0 || v >= 0.52) continue; // keep ribs, rims and orifice fully lit
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.abs(Math.sin(x * 0.33 + Math.cos(z * 0.21) * 2.1 + y * 0.42));
    glow.setX(i, v * Math.max(0, (n - 0.86) / 0.14) * 2.2 + hash3(x, y, z) * 0.02);
  }
}

export interface BasinView {
  readonly group: Group;
  readonly uniforms: SharedUniforms;
  setBuildMode(on: boolean): void;
  sync(state: Readonly<WorldState>): void;
  /** Set by the app's region culler; partitions the column LOD around the camera when drawn. */
  setVisible(visible: boolean, cameraPosition: Vector3): void;
  animate(seconds: number, dt: number, reducedMotion: boolean): void;
  applyQuality(p: QualityPreset): void;
  primeForWarmup(on: boolean): void;
  dispose(): void;
}

export function buildBasinView(scene: Scene, niche: SharedUniforms, preset: QualityPreset): BasinView {
  const group = new Group();
  group.name = 'basin-region';
  group.visible = false;
  scene.add(group);
  const uniforms: SharedUniforms = { time: niche.time, heal: { value: 0 } };
  const sway = { value: 0 };
  const disposables: { dispose(): void }[] = [];
  const rng = new Random('basin-cosmetic');
  const [cx, , cz] = BASIN.center;
  const R = BASIN.radius;
  const scatter = buildScatter(group, uniforms, { name: 'basin', cx, cz, R, blocked: regionBlocked(cx, cz, BASIN_CLEAR, [{ angle: Math.PI, half: mouthHalfAngle(R, BASIN.corridor.halfWidth) + 0.15 }, { angle: Math.PI / 2, half: mouthHalfAngle(R, BASIN.gate.tunnelHalfWidth) + 0.15 }]), tufts: 40, crystals: 30 }, preset);
  const ch = BASIN.chamber;

  const tissueGeo = mergeParts(tissueParts());
  paintVeins(tissueGeo);
  const tissueMat = tissueMaterial(uniforms);
  const tissue = new Mesh(tissueGeo, tissueMat);
  tissue.name = 'basin-tissue';
  tissue.matrixAutoUpdate = false;
  tissue.updateMatrix();
  group.add(tissue);
  disposables.push(tissueGeo, tissueMat);

  // Build pads (same look/program as the other regions' pads).
  const padGeo = mergeParts(
    BASIN.pads.map((p) => {
      const w = p.maxX - p.minX;
      const d = p.maxZ - p.minZ;
      const geo = new PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d));
      geo.rotateX(-Math.PI / 2);
      return { geometry: geo, color: '#a88aa8', color2: '#8aa8a4', position: [(p.minX + p.maxX) / 2, p.y + 0.015, (p.minZ + p.maxZ) / 2] as [number, number, number] };
    }),
  );
  const padMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: new Color('#ffb070'), emissiveIntensity: 0.03, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const pads = new Mesh(padGeo, padMat);
  pads.renderOrder = 1;
  group.add(pads);
  disposables.push(padGeo, padMat);

  // The chamber dome: translucent sac over glowing liquid (one transparent draw).
  const domeGeo = mergeParts([
    { geometry: new SphereGeometry(ch.radius, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), color: '#ffe2c0', glow: 0.2, position: [ch.center[0], 1.2, ch.center[2]], scale: [1, (ch.height - 1.2) / ch.radius, 1] },
    { geometry: new CircleGeometry(ch.radius - 0.3, 40).rotateX(-Math.PI / 2), color: '#ffffff', glow: 1, position: [ch.center[0], 2.4, ch.center[2]] },
  ]);
  const domeMat = new MeshStandardMaterial({ vertexColors: true, color: '#ffffff', roughness: 0.2, transparent: true, opacity: 0.42, depthWrite: false, emissive: new Color('#6a3a5c'), emissiveIntensity: 0.5, side: DoubleSide });
  const dome = new Mesh(domeGeo, domeMat);
  dome.renderOrder = 2;
  group.add(dome);
  disposables.push(domeGeo, domeMat);

  // South gate ring (sightline from the west mouth) and its sealed membrane.
  const g = BASIN.gate;
  const ringGeo = mergeParts([
    { geometry: new TorusGeometry(g.ringRadius, 0.8, 14, 48), color: '#e0a8c0', color2: '#b8809c', glow: 1 },
    ...Array.from({ length: 12 }, (_, i): Part => ({ geometry: new SphereGeometry(0.4, 10, 8), color: '#ffe0f0', glow: 1, position: [Math.cos(i * 0.5236) * g.ringRadius, Math.sin(i * 0.5236) * g.ringRadius, 0.6] })),
  ]);
  const ringMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: new Color('#ff9ac8'), emissiveIntensity: 0.12 });
  const ring = new Mesh(ringGeo, ringMat);
  ring.position.set(cx, g.center[1], cz + R - 0.1);
  ring.rotation.y = Math.PI;
  group.add(ring);
  const memGeo = new CircleGeometry(g.ringRadius - 0.2, 40);
  const memMat = new MeshStandardMaterial({ color: '#3a2448', emissive: new Color('#a05080'), emissiveIntensity: 0.25, roughness: 0.3, transparent: true, opacity: 0.82, side: DoubleSide, depthWrite: false });
  const membrane = new Mesh(memGeo, memMat);
  membrane.position.set(cx, g.center[1], cz + R - 0.15);
  group.add(membrane);
  disposables.push(ringGeo, ringMat, memGeo, memMat);

  // Light shafts + inlet beam + glowing bubble pools: one additive draw (vertex colours + alpha).
  const parts: BufferGeometry[] = [];
  const cone = (x: number, z: number, top: number, bottom: number, h: number, alpha: number, tint: [number, number, number]) => {
    const geo = new CylinderGeometry(top, bottom, h, 20, 6, true);
    const p = geo.getAttribute('position');
    const col = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const v = (p.getY(i) + h / 2) / h;
      col.set([tint[0], tint[1], tint[2], Math.sin(v * Math.PI) * alpha * (0.4 + 0.6 * v)], i * 4);
    }
    geo.setAttribute('color', new BufferAttribute(col, 4));
    geo.translate(x, h / 2, z);
    const ni = geo.toNonIndexed();
    geo.dispose();
    ni.deleteAttribute('normal');
    ni.deleteAttribute('uv');
    parts.push(ni);
  };
  const disc = (x: number, z: number, r: number, alpha: number, tint: [number, number, number]) => {
    const geo = new CircleGeometry(r, 28);
    geo.rotateX(-Math.PI / 2);
    const p = geo.getAttribute('position');
    const col = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i), p.getZ(i)) / r;
      col.set([tint[0], tint[1], tint[2], alpha * (1 - d * d * 0.7)], i * 4);
    }
    geo.setAttribute('color', new BufferAttribute(col, 4));
    geo.translate(x, 0.04, z);
    const ni = geo.toNonIndexed();
    geo.dispose();
    ni.deleteAttribute('normal');
    ni.deleteAttribute('uv');
    parts.push(ni);
  };
  cone(BASIN.inlet[0], BASIN.inlet[2], 1.5, 2.6, BASIN.domeHeight - 2.5, 0.6, [1, 0.74, 0.36]);
  for (const [x, z, r] of BASIN.shafts) cone(x, z, r * 0.45, r, BASIN.domeHeight - 1, 0.3, [1, 0.82, 0.5]);
  for (const pk of BASIN.pockets) {
    disc(pk.position[0], pk.position[2], 1.25, 0.85, [0.45, 1, 0.85]);
    cone(pk.position[0], pk.position[2], 0.25, 0.9, 5, 0.22, [0.5, 1, 0.9]);
  }
  const fxGeo = new BufferGeometry();
  {
    let n = 0;
    for (const p of parts) n += p.getAttribute('position').count;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 4);
    let o = 0;
    for (const p of parts) {
      pos.set(p.getAttribute('position').array as Float32Array, o * 3);
      col.set(p.getAttribute('color').array as Float32Array, o * 4);
      o += p.getAttribute('position').count;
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

  // Crypt columns along the walls (decorative, no collision; instanced near/far LOD).
  const clear = (x: number, z: number) => BASIN_CLEAR.some((r) => x > r.minX - 0.8 && x < r.maxX + 0.8 && z > r.minZ - 0.8 && z < r.maxZ + 0.8);
  const westHalf = mouthHalfAngle(R, BASIN.corridor.halfWidth) + 0.12;
  const southHalf = mouthHalfAngle(R, g.tunnelHalfWidth) + 0.12;
  const matrices: Matrix4[] = [];
  const colors: Color[] = [];
  const positions: Vector3[] = [];
  const dummy = new Object3D();
  let guard = 0;
  while (matrices.length < MAX_COLUMNS && guard++ < 20000) {
    const a = rng.range(0, Math.PI * 2);
    let dW = a - Math.PI;
    let dS = a - Math.PI / 2;
    dW = Math.atan2(Math.sin(dW), Math.cos(dW));
    dS = Math.atan2(Math.sin(dS), Math.cos(dS));
    if (Math.abs(dW) < westHalf || Math.abs(dS) < southHalf) continue;
    const r = R - rng.range(0.6, 5);
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    if (clear(x, z)) continue;
    const h = rng.range(3.5, 9.5);
    const w = rng.range(0.9, 1.6);
    dummy.position.set(x, 0, z);
    dummy.rotation.set(rng.range(-0.06, 0.06), rng.range(0, Math.PI * 2), rng.range(-0.06, 0.06));
    dummy.scale.set(w, h / 3.1, w);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
    positions.push(new Vector3(x, h * 0.5, z));
    // Teal-tipped crypts, a third of them honey-tipped.
    colors.push(new Color().setHSL(rng.next() < 0.33 ? 0.1 + rng.range(-0.02, 0.02) : 0.47 + rng.range(-0.04, 0.04), rng.range(0.45, 0.65), rng.range(0.66, 0.86)));
  }
  const hiGeo = gradientCapsule(0.6, 2.0, 4, 8, '#b84a6e', '#8fe0c8');
  const loGeo = gradientCapsule(0.6, 2.0, 2, 6, '#b84a6e', '#8fe0c8');
  const colMat = villusSwayMaterial(uniforms, sway);
  const near = new InstancedMesh(hiGeo, colMat, matrices.length);
  const far = new InstancedMesh(loGeo, colMat, matrices.length);
  near.name = 'basin-columns-near';
  far.name = 'basin-columns-far';
  const bounds = new Sphere(new Vector3(cx, 6, cz), R + 2);
  for (const m of [near, far]) {
    m.boundingSphere = bounds.clone();
    m.matrixAutoUpdate = false;
    m.setColorAt(0, new Color(1, 1, 1));
    group.add(m);
  }
  disposables.push(hiGeo, loGeo, colMat);
  let columnLimit = Math.round(matrices.length * preset.detail);
  const lastLod = new Vector3(1e9, 0, 0);
  const partition = (from: Vector3) => {
    let n = 0;
    let f = 0;
    for (let i = 0; i < columnLimit; i++) {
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
    lastLod.copy(from);
  };
  partition(new Vector3(cx, 0, cz));

  // Rising bubbles: inside the chamber and above each bubble pool (one Points draw, CPU-looped).
  const sprite = softSprite();
  disposables.push(sprite);
  const bubblePos = new Float32Array(MAX_BUBBLES * 3);
  const bubbleBase = new Float32Array(MAX_BUBBLES * 4); // x, z, height range, speed
  const sources: [number, number, number, number][] = [[ch.center[0], ch.center[2], ch.radius - 0.8, ch.height - 0.6], ...BASIN.pockets.map((p): [number, number, number, number] => [p.position[0], p.position[2], 0.9, 6])];
  for (let i = 0; i < MAX_BUBBLES; i++) {
    const src = sources[i % 5 === 0 ? 1 + (i % BASIN.pockets.length) : 0]!;
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * src[2];
    bubbleBase[i * 4] = src[0] + Math.cos(a) * r;
    bubbleBase[i * 4 + 1] = src[1] + Math.sin(a) * r;
    bubbleBase[i * 4 + 2] = src[3];
    bubbleBase[i * 4 + 3] = rng.range(0.35, 1);
    bubblePos[i * 3 + 1] = rng.range(0, src[3]);
  }
  const bubbleGeo = new BufferGeometry();
  bubbleGeo.setAttribute('position', new BufferAttribute(bubblePos, 3));
  bubbleGeo.boundingSphere = new Sphere(new Vector3(cx, 4, cz), R);
  const bubbleMat = new PointsMaterial({ map: sprite, color: '#c8fff0', size: 0.26, transparent: true, opacity: 0.8, depthWrite: false, blending: AdditiveBlending });
  const bubbles = new Points(bubbleGeo, bubbleMat);
  group.add(bubbles);
  disposables.push(bubbleGeo, bubbleMat);

  // Drifting motes (one Points draw; same program as the other regions' motes).
  const maxMotes = 360;
  const motePos = new Float32Array(maxMotes * 3);
  for (let i = 0; i < maxMotes; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * (R - 1);
    motePos.set([Math.cos(a) * r, rng.range(0.3, 15), Math.sin(a) * r], i * 3);
  }
  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', new BufferAttribute(motePos, 3));
  moteGeo.computeBoundingSphere();
  const moteMat = new PointsMaterial({ map: sprite, color: '#ffd8a0', size: 0.13, transparent: true, opacity: 0.6, depthWrite: false, blending: AdditiveBlending });
  const motes = new Points(moteGeo, moteMat);
  motes.position.set(cx, 0, cz);
  group.add(motes);
  disposables.push(moteGeo, moteMat);

  let unlocked = false;
  let gateOpen = 0;
  let gateTarget = 0;
  let healTarget = 0;
  let fermentTarget = 0.1;
  let ferment = 0.1;
  let mealTarget = 0.1;
  let mealLevel = 0.1;
  let priming = false;
  let bubbleCount = MAX_BUBBLES;
  const murky = new Color('#5a2a50');
  const teal = new Color('#2a9a8a');
  const view: BasinView = {
    group,
    uniforms,
    setBuildMode(on) {
      padMat.emissiveIntensity = on ? 0.3 : 0.03;
      padMat.opacity = on ? 0.9 : 0.55;
    },
    sync(state) {
      updateHealSeeds(uniforms, state, 'basin');
      unlocked = state.regions.basin.unlocked;
      gateTarget = state.progress.openGates.includes('basin-south') ? 1 : 0;
      const r = state.regions.basin;
      healTarget = Math.max(0, Math.min(1, (r.recovery - 40) / 45));
      // Bubbling follows real fermentation in the basin (fermenter activity) plus healing.
      let act = 0;
      for (const m of Object.values(state.machines)) if (m.region === 'basin' && m.defId === 'fermenter') act += m.activity;
      fermentTarget = Math.min(1, 0.12 + act * 0.45 + healTarget * 0.35 + (state.progress.gatesCompleted.includes(3) ? 0.3 : 0));
      const ev = state.host.event;
      mealTarget = ev?.phase === 'active' && ev.id !== 'firstMeal' ? 1 : ev?.phase === 'forecast' ? 0.35 : 0.12;
    },
    setVisible(visible, cam) {
      if (priming) return;
      const v = unlocked && visible;
      if (group.visible !== v) group.visible = v;
      if (v && cam.distanceToSquared(lastLod) > 4) partition(cam);
    },
    animate(seconds, dt, reducedMotion) {
      if (!group.visible) return;
      uniforms.heal.value += (healTarget - uniforms.heal.value) * Math.min(1, dt * 0.5);
      scatter.update(uniforms.heal.value);
      ferment += (fermentTarget - ferment) * Math.min(1, dt * 0.8);
      domeMat.emissive.copy(murky).lerp(teal, uniforms.heal.value);
      domeMat.emissiveIntensity = 0.35 + ferment * 0.6;
      if (!reducedMotion) {
        motes.rotation.y = seconds * 0.006;
        const speed = 0.4 + ferment * 1.6;
        for (let i = 0; i < bubbleCount; i++) {
          const top = bubbleBase[i * 4 + 2]!;
          let y = (bubblePos[i * 3 + 1] ?? 0) + dt * speed * (bubbleBase[i * 4 + 3] ?? 1);
          if (y > top) y -= top;
          bubblePos[i * 3] = (bubbleBase[i * 4] ?? 0) + Math.sin(seconds * 1.7 + i) * 0.08;
          bubblePos[i * 3 + 1] = y + (i % 5 === 0 ? 0 : 1.3);
          bubblePos[i * 3 + 2] = bubbleBase[i * 4 + 1] ?? 0;
        }
        (bubbleGeo.getAttribute('position') as BufferAttribute).needsUpdate = true;
      }
      bubbleMat.opacity = 0.35 + ferment * 0.55;
      if (gateOpen !== gateTarget) {
        gateOpen += Math.sign(gateTarget - gateOpen) * Math.min(Math.abs(gateTarget - gateOpen), reducedMotion ? 1 : dt * 0.35);
        const s = Math.max(0.001, 1 - gateOpen);
        membrane.scale.set(s, s, 1);
        membrane.visible = gateOpen < 0.999;
        ringMat.emissiveIntensity = 0.12 + gateOpen;
      }
      mealLevel += (mealTarget - mealLevel) * Math.min(1, dt * 1.2);
      fxMat.opacity = 0.22 + mealLevel * 0.25 + ferment * 0.12 + (reducedMotion ? 0 : Math.sin(seconds * 1.1) * 0.03);
    },
    applyQuality(p) {
      scatter.applyQuality(p);
      const limit = Math.round(matrices.length * p.detail);
      if (limit !== columnLimit) {
        columnLimit = limit;
        partition(lastLod.x > 1e8 ? new Vector3(cx, 0, cz) : lastLod.clone());
      }
      const moteCount = Math.round(maxMotes * p.detail);
      if (moteGeo.drawRange.count !== moteCount) moteGeo.setDrawRange(0, moteCount);
      bubbleCount = Math.round(MAX_BUBBLES * Math.max(0.5, p.detail));
      bubbleGeo.setDrawRange(0, bubbleCount);
    },
    primeForWarmup(on) {
      scatter.primeForWarmup(on);
      priming = on;
      group.visible = on || (group.visible && unlocked);
      if (on) {
        near.count = Math.max(1, near.count);
        far.count = Math.max(1, far.count);
      }
    },
    dispose() {
      scatter.dispose();
      for (const d of disposables) d.dispose();
      near.dispose();
      far.dispose();
      group.removeFromParent();
    },
  };
  view.applyQuality(preset);
  return view;
}
