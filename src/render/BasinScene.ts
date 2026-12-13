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
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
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
import { flipFaces, hash3, mergeParts, wobble, type Part, smoothNormals } from './GeometryKit';
import { machineBodyMaterial, machineSacMaterial, tissueMaterial, type SharedUniforms } from './Materials';
import { FRAME, filigreeCage, frameRoots } from './MachineModels';
import { softSprite } from './NicheScene';
import type { QualityPreset } from './QualityPresets';
import { buildScatter, layoutBlocked, poolParts, regionBlocked, streamParts } from './Scatter';
import { buildCavern, cavernTissue, cavernWindows, glassLandmark, type CavernArea } from './Cavern';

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
  smoothNormals(g);
  return g;
}

const lathe = (pts: [number, number][], seg = 64) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), seg);

function tissueParts(): Part[] {
  const [cx, , cz] = BASIN.center;
  const R = BASIN.radius;

  const c = BASIN.corridor;
  const g = BASIN.gate;
  const ch = BASIN.chamber;
  const parts: Part[] = [];
  const floor = new CircleGeometry(R + 1.4, 192);
  floor.rotateX(-Math.PI / 2);
  parts.push({ geometry: floor, color: '#b45a74', color2: '#5a9490', position: [cx, 0, cz] });
  const cfloor = new PlaneGeometry(c.x1 - c.x0 + 2, c.halfWidth * 2 + 1.6, 6, 2);
  cfloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: cfloor, color: '#a85270', color2: '#8a4266', position: [(c.x0 + c.x1) / 2, 0.005, 0] });
  const west = mouthHalfAngle(R, c.halfWidth);
  const south = mouthHalfAngle(R, g.tunnelHalfWidth);
  parts.push({ geometry: hallWall(cx, cz, R, BASIN.wallHeight, [{ angle: Math.PI, half: west }, { angle: Math.PI / 2, half: south }]), color: '#a84a6c', color2: '#4a7e7a', glow: 0.35 });
  const dome = new SphereGeometry(R + 1.8, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2);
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
  const tube = new CylinderGeometry(g.tunnelHalfWidth + 0.6, g.tunnelHalfWidth + 0.6, 4.5, 48, 2, true);
  tube.rotateX(Math.PI / 2);
  parts.push({ geometry: flipFaces(tube), color: '#9a4a6e', color2: '#6a3458', glow: 0.5, position: [cx, g.center[1] - 0.4, cz + R + 2.25] });
  const sfloor = new PlaneGeometry(g.tunnelHalfWidth * 2 + 1.6, 5, 2, 2);
  sfloor.rotateX(-Math.PI / 2);
  parts.push({ geometry: sfloor, color: '#a85270', color2: '#8a4266', position: [cx, 0.005, cz + R + 2] });
  // Central fermentation chamber (M10 hero landmark): a glowing root plinth, a thick organic lattice
  // over the glass dome (meridian arches + rings) and root legs splaying into the floor.
  parts.push({ geometry: wobble(lathe([[ch.radius + 0.9, 0], [ch.radius + 0.7, 0.6], [ch.radius + 0.2, 1.2], [ch.radius - 0.2, 1.35], [0, 1.3]], 96), 0.08, 2.2), color: '#5e2e40', color2: '#6e3a4a', glow: 0.05, position: [ch.center[0], 0, ch.center[2]] });
  // Gas chimney at the chamber crown (the chamber's own vent, decorative).
  parts.push({ geometry: lathe([[0.6, 0], [0.45, 0.8], [0.7, 1.6], [0.9, 1.9]], 40), color: '#c08a6a', color2: '#9a6852', glow: 0.4, position: [ch.center[0], ch.height - 0.2, ch.center[2]] });
  // Bubble pool rims (the gas pockets): low lips around each pool.
  for (const pk of BASIN.pockets) parts.push({ geometry: new TorusGeometry(1.35, 0.22, 16, 56), color: '#5fb8a8', color2: '#3e8a80', glow: 0.7, position: [pk.position[0], 0.08, pk.position[2]], rotation: [Math.PI / 2, 0, 0], scale: [1, 1, 0.5] });
  // Food inlet orifice in the dome above the basin collector site.
  parts.push({ geometry: new TorusGeometry(2.0, 0.55, 20, 64), color: '#ffc070', glow: 0.8, position: [BASIN.inlet[0], BASIN.domeHeight - 2.2, BASIN.inlet[2]], rotation: [Math.PI / 2, 0, 0] });
  // M9: luminous stream round the wall band (merged into the tissue mesh).
  const blockedB = regionBlocked(cx, cz, BASIN_CLEAR, [{ angle: Math.PI, half: west + 0.15 }, { angle: Math.PI / 2, half: south + 0.15 }]);
  // M12: moved in from R − 4.2 (hidden under the M10 floor villi band) onto the open floor.
  parts.push(...streamParts(cx, cz, R - 10, [[0, Math.PI * 2]], blockedB, 1.3, 0.045, true));
  // M11 mid-ground: small glowing cyan pools between machines and paths.
  parts.push(...poolParts('basin', cx, cz, R, basinFloorBlocked(), 10));
  return parts;
}

/** M11 mid-ground keep-clear: pads, shelves, ramps, sockets, pockets, the chamber and its ring path, paths. */
function basinFloorBlocked(): (x: number, z: number) => boolean {
  const [cx, , cz] = BASIN.center;
  const R = BASIN.radius;
  const ch = BASIN.chamber;
  return layoutBlocked(cx, cz, BASIN, [
    { minX: 95, maxX: 104, minZ: -3.6, maxZ: 3.6 }, // west mouth → west pad
    { minX: 121, maxX: 129, minZ: 8, maxZ: 30 }, // path to the distal gate
    { minX: 117, maxX: 133, minZ: -3, maxZ: 3 }, // pads → chamber
  ], [{ x: ch.center[0], z: ch.center[2], r: ch.radius + 3.6 }], [{ angle: Math.PI, half: mouthHalfAngle(R, BASIN.corridor.halfWidth) + 0.15 }, { angle: Math.PI / 2, half: mouthHalfAngle(R, BASIN.gate.tunnelHalfWidth) + 0.15 }]);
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
  const disposables: { dispose(): void }[] = [];
  const rng = new Random('basin-cosmetic');
  const [cx, , cz] = BASIN.center;
  const R = BASIN.radius;
  const scatter = buildScatter(group, uniforms, { name: 'basin', cx, cz, R, blocked: regionBlocked(cx, cz, BASIN_CLEAR, [{ angle: Math.PI, half: mouthHalfAngle(R, BASIN.corridor.halfWidth) + 0.15 }, { angle: Math.PI / 2, half: mouthHalfAngle(R, BASIN.gate.tunnelHalfWidth) + 0.15 }]), tufts: 40, crystals: 30, floor: { blocked: basinFloorBlocked(), moss: 34, sprouts: 44, mushrooms: 22, pebbles: 20, tufts: 22, crystals: 12 } }, preset);
  const ch = BASIN.chamber;

  const cavernArea: CavernArea = {
    name: 'basin', cx, cz, R, wallH: BASIN.wallHeight,
    blocked: regionBlocked(cx, cz, BASIN_CLEAR, []),
    mouths: [{ angle: Math.PI, half: mouthHalfAngle(R, BASIN.corridor.halfWidth) + 0.12 }, { angle: Math.PI / 2, half: mouthHalfAngle(R, BASIN.gate.tunnelHalfWidth) + 0.3 }],
    haze: [1, 0.74, 0.46],
  };
  const windows = cavernWindows(cavernArea);
  const tissueGeo = cavernTissue(mergeParts(tissueParts()), cavernArea, windows);
  paintVeins(tissueGeo);
  const cavern = buildCavern(group, uniforms, cavernArea, windows, preset);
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
  const padMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: new Color('#ffb070'), emissiveIntensity: 0.03, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const pads = new Mesh(padGeo, padMat);
  pads.renderOrder = 1;
  group.add(pads);
  disposables.push(padGeo, padMat);

  // The chamber dome (M10): the machines' glass-organism program — clear fresnel glass with a live
  // glowing liquid (amber when the basin ferments and heals, murky when stagnant) and bubbles.
  const domeGeo = new SphereGeometry(ch.radius, 64, 40, 0, Math.PI * 2, 0, Math.PI / 2);
  domeGeo.scale(1, (ch.height - 1.2) / ch.radius, 1);
  const domeColors = new Float32Array(domeGeo.getAttribute('position').count * 3).fill(1);
  domeGeo.setAttribute('color', new BufferAttribute(domeColors, 3));
  const domeMat = machineSacMaterial(uniforms);
  const dome = glassLandmark(domeGeo, domeMat, 'basin-chamber-glass', new Vector3(ch.center[0], 1.2, ch.center[2]), 0.42);
  group.add(dome.mesh);
  disposables.push(dome, domeMat);
  // M11: the chamber's honey/caramel filigree frame (organic-frame look of the machines' body
  // program, instanced ×1): weaving meridians, bowed cross-struts with rounded openings, thick at
  // the base and fine at the crown, a thick collar and root legs splaying into the floor.
  const domeH = ch.height - 1.2;
  // M12: the cage hugs the glass (one dome, not tubes over a dome), fewer and finer meridians and
  // fewer rows, so the glowing liquid shows through big rounded openings.
  const prof: [number, number][] = [0, 0.22, 0.45, 0.64, 0.8, 0.92, 0.99].map((fy) => [Math.sqrt(Math.max(0, 1 - fy * fy)) * (ch.radius + 0.16) + 0.04, fy * domeH]);
  const frameGeo = mergeParts([
    ...filigreeCage(9, prof, 0.32, 0.1, '#eeae6c', { rows: [1, 3, 5], weave: 0.2, color2: '#dc8c64', offset: 0.1 }),
    ...frameRoots(14, ch.radius + 0.35, ch.radius + 2.2, 1.5, 0.3, '#e0985e', 0.05, '#c87660').map((pt) => ({ ...pt, position: [0, -1.2, 0] as [number, number, number] })),
    { geometry: wobble(new TorusGeometry(ch.radius + 0.3, 0.34, 20, 112), 0.08, 3), color: '#eaa862', color2: '#d88460', glow: FRAME + 0.45, rotation: [Math.PI / 2, 0, 0] },
  ]);
  const frameMat = machineBodyMaterial(uniforms);
  const frame = glassLandmark(frameGeo, frameMat, 'basin-chamber-frame', new Vector3(ch.center[0], 1.2, ch.center[2]));
  group.add(frame.mesh);
  disposables.push(frame, frameMat);

  // South gate ring (sightline from the west mouth) and its sealed membrane.
  const g = BASIN.gate;
  const ringGeo = mergeParts([
    { geometry: new TorusGeometry(g.ringRadius, 0.8, 24, 96), color: '#e0a8c0', color2: '#b8809c', glow: 1 },
    ...Array.from({ length: 12 }, (_, i): Part => ({ geometry: new SphereGeometry(0.4, 20, 16), color: '#ffe0f0', glow: 1, position: [Math.cos(i * 0.5236) * g.ringRadius, Math.sin(i * 0.5236) * g.ringRadius, 0.6] })),
  ]);
  const ringMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: new Color('#ff9ac8'), emissiveIntensity: 0.12 });
  const ring = new Mesh(ringGeo, ringMat);
  ring.position.set(cx, g.center[1], cz + R - 0.1);
  ring.rotation.y = Math.PI;
  group.add(ring);
  const memGeo = new CircleGeometry(g.ringRadius - 0.2, 80);
  const memMat = new MeshStandardMaterial({ color: '#3a2448', emissive: new Color('#a05080'), emissiveIntensity: 0.25, roughness: 0.3, transparent: true, opacity: 0.82, side: DoubleSide, depthWrite: false });
  const membrane = new Mesh(memGeo, memMat);
  membrane.position.set(cx, g.center[1], cz + R - 0.15);
  group.add(membrane);
  disposables.push(ringGeo, ringMat, memGeo, memMat);

  // Light shafts + inlet beam + glowing bubble pools: one additive draw (vertex colours + alpha).
  const parts: BufferGeometry[] = [];
  const cone = (x: number, z: number, top: number, bottom: number, h: number, alpha: number, tint: [number, number, number]) => {
    const geo = new CylinderGeometry(top, bottom, h, 40, 6, true);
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
    const geo = new CircleGeometry(r, 56);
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
  for (const [x, z, r] of BASIN.shafts) cone(x, z, r * 0.45, r, BASIN.domeHeight - 1, 0.14, [1, 0.8, 0.45]);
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

  const lastLod = new Vector3(1e9, 0, 0);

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
  const murky = new Color('#5a3a3a');
  const amber = new Color('#ffac1e');
  const _liq = new Color();
  const view: BasinView = {
    group,
    uniforms,
    setBuildMode(on) {
      padMat.emissiveIntensity = on ? 0.3 : 0.03;
      padMat.opacity = on ? 0.9 : 0.28;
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
      if (v && cam.distanceToSquared(lastLod) > 4) {
        lastLod.copy(cam);
        cavern.setCamera(cam);
      }
    },
    animate(seconds, dt, reducedMotion) {
      if (!group.visible) return;
      uniforms.heal.value += (healTarget - uniforms.heal.value) * Math.min(1, dt * 0.5);
      scatter.update(uniforms.heal.value);
      cavern.update(uniforms.heal.value);
      cavern.animate(seconds, dt, reducedMotion);
      ferment += (fermentTarget - ferment) * Math.min(1, dt * 0.8);
      _liq.copy(murky).lerp(amber, uniforms.heal.value);
      dome.set((ch.height - 1.2) * (0.56 + 0.14 * ferment), _liq, 0.4 + ferment * 0.5, false);
      frame.set(-100, _liq, 0.3 + ferment * 0.6, uniforms.heal.value < 0.15);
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
      cavern.applyQuality(p);
      const moteCount = Math.round(maxMotes * p.detail);
      if (moteGeo.drawRange.count !== moteCount) moteGeo.setDrawRange(0, moteCount);
      bubbleCount = Math.round(MAX_BUBBLES * Math.max(0.5, p.detail));
      bubbleGeo.setDrawRange(0, bubbleCount);
    },
    primeForWarmup(on) {
      scatter.primeForWarmup(on);
      priming = on;
      group.visible = on || (group.visible && unlocked);
      cavern.primeForWarmup(on);
    },
    dispose() {
      scatter.dispose();
      for (const d of disposables) d.dispose();
      cavern.dispose();
      group.removeFromParent();
    },
  };
  view.applyQuality(preset);
  return view;
}
