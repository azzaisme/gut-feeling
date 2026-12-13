/**
 * The Safe Niche environment (spec §4, §12.1): warm peach/coral chamber, smooth folds, pale amber
 * lumen, the giant outlet ring landmark (sealed until Stage 1) and the gold food-inlet beam.
 * Static structure is merged into one tissue mesh; repeated scenery is instanced; no shadows.
 */
import { updateHealSeeds } from './HealSeeds';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  
  DataTexture,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  
  
  Vector3,
  BoxGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { NICHE } from '../data/niche';
import { Random } from '../sim/Random';
import type { WorldState } from '../sim/WorldState';
import { gateGapHalfAngle, rampBox } from '../world/NicheLayout';
import { flipFaces, gradientCapsule, hash3, mergeParts, wobble, type Part, smoothNormals, cylinder, sphere, torus } from './GeometryKit';
import { ACID_ZONES } from '../data/world';
import { acidFlooded } from '../sim/Environment';
import { tissueMaterial, villusSwayMaterial, type SharedUniforms } from './Materials';
import type { QualityPreset } from './QualityPresets';
import { buildScatter, layoutBlocked, poolParts, regionBlocked, streamParts } from './Scatter';
import { buildCavern, cavernTissue, cavernWindows, type CavernArea } from './Cavern';

export interface NicheView {
  readonly scene: Scene;
  /** Everything that belongs to the niche region (lights and patches stay at scene root). */
  readonly region: Group;
  readonly uniforms: SharedUniforms;
  /** Mutable visual state read by animate(). */
  setBuildMode(on: boolean): void;
  /** Sync slow-changing visuals from the simulation (4 Hz). */
  sync(state: Readonly<WorldState>): void;
  animate(seconds: number, dt: number, reducedMotion: boolean): void;
  applyQuality(p: QualityPreset): void;
  dispose(): void;
}

export function softSprite(size = 32): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const a = Math.max(0, 1 - d);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * a * 255);
    }
  }
  const t = new DataTexture(data, size, size);
  t.needsUpdate = true;
  return t;
}

/** Wall ring with organic vertical folds and an opening for the outlet tunnel. */
function wallGeometry(): BufferGeometry {
  const R = NICHE.radius + 0.4;
  const H = NICHE.wallHeight;
  const gap = gateGapHalfAngle() + 0.02;
  const cols = 120;
  const rows = 10;
  const pos: number[] = [];
  const uv: number[] = [];
  const a0 = gap;
  const a1 = Math.PI * 2 - gap;
  const P = (i: number, j: number): [number, number, number] => {
    const a = a0 + ((a1 - a0) * i) / cols;
    const v = j / rows;
    const y = v * H;
    const fold = 0.55 * Math.abs(Math.sin(a * 11)) + 0.25 * Math.sin(a * 23 + y * 0.6);
    const lean = Math.sin(v * Math.PI * 0.5) * 0.8;
    const r = R + fold - lean * 0.4 + (j === 0 ? 0.3 : 0);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const p00 = P(i, j), p10 = P(i + 1, j), p01 = P(i, j + 1), p11 = P(i + 1, j + 1);
      // Wound to face the centre.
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

function domeGeometry(): BufferGeometry {
  const R = NICHE.radius + 1.6;
  const g = sphere(R, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, (NICHE.domeHeight - NICHE.wallHeight + 1) / R, 1);
  g.translate(0, NICHE.wallHeight - 0.6, 0);
  wobble(g, 0.5, 0.35);
  return flipFaces(g);
}


/** Niche clearances for decoration (M9): build pads, ramps, the inflow site and the outlet mouth. */
function nicheBlocked(): (x: number, z: number) => boolean {
  const rects: { minX: number; maxX: number; minZ: number; maxZ: number }[] = NICHE.pads.map((p) => ({ minX: p.minX, maxX: p.maxX, minZ: p.minZ, maxZ: p.maxZ }));
  for (const r of NICHE.ramps) rects.push({ minX: Math.min(r.from[0], r.to[0]) - r.width, maxX: Math.max(r.from[0], r.to[0]) + r.width, minZ: Math.min(r.from[2], r.to[2]) - r.width, maxZ: Math.max(r.from[2], r.to[2]) + r.width });
  rects.push({ minX: NICHE.inlet[0] - 4, maxX: NICHE.inlet[0] + 4, minZ: NICHE.inlet[2] - 4, maxZ: NICHE.inlet[2] + 4 });
  return regionBlocked(0, 0, rects, [{ angle: 0, half: gateGapHalfAngle() + 0.2 }]);
}

/** M11 mid-ground keep-clear: pads, shelves, ramps, sockets, prebuilt starter machines, spawn, gate path. */
function nicheFloorBlocked(): (x: number, z: number) => boolean {
  const base = nicheBlocked();
  const fine = layoutBlocked(0, 0, NICHE, [{ minX: 8, maxX: 25, minZ: -3.5, maxZ: 3.5 }], [{ x: NICHE.spawn[0], z: NICHE.spawn[2], r: 3 }, ...NICHE.prebuilt.map((p) => ({ x: p.position[0], z: p.position[2], r: 2.6 }))], [{ angle: 0, half: gateGapHalfAngle() + 0.2 }]);
  return (x, z) => base(x, z) || fine(x, z);
}

function tissueParts(): Part[] {
  const parts: Part[] = [];
  const floor = new CircleGeometry(NICHE.radius + 1.2, 192, 0, Math.PI * 2);
  floor.rotateX(-Math.PI / 2);
  parts.push({ geometry: floor, color: '#d87484', color2: '#b45474' });
  parts.push({ geometry: wallGeometry(), color: '#e2737e', color2: '#b04868', glow: 0.35 });
  parts.push({ geometry: domeGeometry(), color: '#c05a72', color2: '#8a3a58', glow: 0.25 });
  for (const s of NICHE.shelves) {
    const g = new RoundedBoxGeometry(s.size[0], s.size[1], s.size[2], 3, Math.min(0.35, s.size[1] / 2.2));
    parts.push({ geometry: g, color: s.kind === 'shelf' ? '#e6a184' : '#b75d63', color2: s.kind === 'shelf' ? '#cf8172' : '#94485a', position: [...s.position] });
  }
  for (const r of NICHE.ramps) {
    const b = rampBox(r);
    parts.push({ geometry: new RoundedBoxGeometry(b.size[0], b.size[1], b.size[2], 2, 0.12), color: '#e09a80', color2: '#c97a6d', position: [...b.position], rotation: [b.pitch, b.yaw, 0] });
  }
  // Outlet tunnel (seen from inside) and its back membrane.
  const g = NICHE.gate;
  const tunnel = cylinder(g.tunnelHalfWidth + 0.6, g.tunnelHalfWidth + 0.6, g.tunnelDepth + 1, 48, 4, true);
  tunnel.rotateZ(Math.PI / 2);
  parts.push({ geometry: flipFaces(tunnel), color: '#b2606a', color2: '#8a4357', glow: 0.5, position: [NICHE.radius + g.tunnelDepth / 2, g.center[1] - 0.4, 0] });
  // Food inlet orifice in the dome.
  parts.push({ geometry: torus(2.0, 0.55, 20, 64), color: '#f2b27c', glow: 0.8, position: [NICHE.inlet[0], NICHE.domeHeight - 0.8, NICHE.inlet[2]], rotation: [Math.PI / 2, 0, 0] });
  // M9: a shallow luminous stream round the wall band (merged into the tissue mesh).
  parts.push(...streamParts(0, 0, NICHE.radius - 3.6, [[0, Math.PI * 2]], nicheBlocked(), 1.3, 0.045, true));
  parts.push(...poolParts('niche', 0, 0, NICHE.radius, nicheFloorBlocked(), 4));
  return parts;
}

/** Vein glow mask for walls/dome: thin bright filaments along noise ridges. */
function paintVeins(g: BufferGeometry): void {
  const pos = g.getAttribute('position');
  const glow = g.getAttribute('aGlow') as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if ((glow.getX(i) ?? 0) <= 0) continue;
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.abs(Math.sin(x * 0.45 + Math.sin(z * 0.3) * 2.2 + y * 0.35));
    glow.setX(i, glow.getX(i) * Math.max(0, (n - 0.86) / 0.14) * 2.2 + hash3(x, y, z) * 0.02);
  }
}

export function buildNicheView(preset: QualityPreset): NicheView {
  const scene = new Scene();
  scene.name = 'niche';
  scene.background = new Color('#481a2c');
  scene.fog = new FogExp2('#64243c', 0.018);
  const uniforms: SharedUniforms = { time: { value: 0 }, heal: { value: 0 } };
  const disposables: { dispose(): void }[] = [];
  const region = new Group();
  region.name = 'niche-region';
  scene.add(region);
  const scatter = buildScatter(region, uniforms, { name: 'niche', cx: 0, cz: 0, R: NICHE.radius, band: 6.5, blocked: nicheBlocked(), tufts: 34, crystals: 18, floor: { blocked: nicheFloorBlocked(), moss: 14, sprouts: 18, mushrooms: 8, pebbles: 6, tufts: 8, crystals: 4 } }, preset);

  // Fixed light set (part of every shader key): one hemisphere + one directional, no shadows.
  // M9: warmer, more saturated key (amber backlight) and a rose ground bounce.
  // M13: the hemisphere fill is lowered (0.95 → 0.8) by roughly the share the IBL environment now
  // supplies to the machine/glass/jelly/villus families (tissue has no IBL) — same ambient level,
  // but directional and reflected (RENDER_AUDIT F7, "no extra light").
  scene.add(new HemisphereLight('#ffc0b0', '#7a2440', 0.8));
  const sun = new DirectionalLight('#ffc894', 1.8);
  sun.position.set(-6, 26, -14);
  scene.add(sun, sun.target);

  const cavernArea: CavernArea = {
    name: 'niche', cx: 0, cz: 0, R: NICHE.radius + 0.4, wallH: NICHE.wallHeight,
    blocked: nicheBlocked(),
    mouths: [{ angle: 0, half: gateGapHalfAngle() + 0.3 }],
    haze: [1, 0.72, 0.52],
    wallVilli: 420,
    bandVilli: 260,
    band: 6,
  };
  const windows = cavernWindows(cavernArea);
  const tissueGeo = cavernTissue(mergeParts(tissueParts()), cavernArea, windows);
  paintVeins(tissueGeo);
  const cavern = buildCavern(region, uniforms, cavernArea, windows, preset);
  cavern.setCamera(new Vector3(0, 0, 8));
  const tissueMat = tissueMaterial(uniforms);
  const tissue = new Mesh(tissueGeo, tissueMat);
  tissue.name = 'niche-tissue';
  tissue.matrixAutoUpdate = false;
  tissue.updateMatrix();
  region.add(tissue);
  disposables.push(tissueGeo, tissueMat);

  // Build pads: paler, softly lit tissue mats; brighter in build mode.
  const padParts: Part[] = NICHE.pads.map((p) => {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const g = new PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d));
    g.rotateX(-Math.PI / 2);
    return { geometry: g, color: '#eaa58c', color2: '#d98e7c', position: [(p.minX + p.maxX) / 2, p.y + 0.015, (p.minZ + p.maxZ) / 2] };
  });
  const padGeo = mergeParts(padParts);
  const padMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: new Color('#ffb070'), emissiveIntensity: 0.03, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const pads = new Mesh(padGeo, padMat);
  pads.name = 'build-pads';
  pads.renderOrder = 1;
  region.add(pads);
  disposables.push(padGeo, padMat);

  // Outlet ring landmark + sealed membrane.
  const g = NICHE.gate;
  const ringGeo = mergeParts([
    { geometry: torus(g.ringRadius, 0.75, 24, 96), color: '#f0a08a', color2: '#d77f7c', glow: 1 },
    ...Array.from({ length: 10 }, (_, i): Part => ({ geometry: sphere(0.42, 20, 16), color: '#ffd2a0', glow: 1, position: [Math.cos(i * 0.628) * g.ringRadius, Math.sin(i * 0.628) * g.ringRadius, 0.55] })),
  ]);
  const ringMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: new Color('#ff9a5a'), emissiveIntensity: 0.15 });
  const ring = new Mesh(ringGeo, ringMat);
  ring.position.set(NICHE.radius - 0.1, g.center[1], 0);
  ring.rotation.y = -Math.PI / 2;
  region.add(ring);
  const memGeo = new CircleGeometry(g.ringRadius - 0.2, 80);
  const memMat = new MeshStandardMaterial({ color: '#7a3048', emissive: new Color('#c0506a'), emissiveIntensity: 0.25, roughness: 0.3, transparent: true, opacity: 0.82, side: DoubleSide, depthWrite: false });
  const membrane = new Mesh(memGeo, memMat);
  membrane.position.set(NICHE.radius - 0.15, g.center[1], 0);
  membrane.rotation.y = -Math.PI / 2;
  region.add(membrane);
  disposables.push(ringGeo, ringMat, memGeo, memMat);

  // Gold inlet beam (vertex alpha fades at both ends) and meal fragments.
  const beamH = NICHE.domeHeight - 1;
  const beamGeo = cylinder(1.5, 2.6, beamH, 48, 6, true);
  const bpos = beamGeo.getAttribute('position');
  const bcol = new Float32Array(bpos.count * 4);
  for (let i = 0; i < bpos.count; i++) {
    const v = (bpos.getY(i) + beamH / 2) / beamH;
    bcol[i * 4] = 1;
    bcol[i * 4 + 1] = 0.78;
    bcol[i * 4 + 2] = 0.42;
    bcol[i * 4 + 3] = Math.sin(v * Math.PI) * 0.6 * (0.5 + 0.5 * v);
  }
  beamGeo.setAttribute('color', new BufferAttribute(bcol, 4));
  const beamMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const beam = new Mesh(beamGeo, beamMat);
  beam.position.set(NICHE.inlet[0], beamH / 2, NICHE.inlet[2]);
  region.add(beam);
  disposables.push(beamGeo, beamMat);

  const sprite = softSprite();
  disposables.push(sprite);
  const fragCount = 90;
  const fragPos = new Float32Array(fragCount * 3);
  const fragSeed = new Float32Array(fragCount * 3);
  const rng = new Random('niche-cosmetic');
  for (let i = 0; i < fragCount; i++) {
    fragSeed[i * 3] = rng.range(0, 1);
    fragSeed[i * 3 + 1] = rng.range(-1.8, 1.8);
    fragSeed[i * 3 + 2] = rng.range(-1.8, 1.8);
  }
  const fragGeo = new BufferGeometry();
  fragGeo.setAttribute('position', new BufferAttribute(fragPos, 3));
  fragGeo.boundingSphere = null;
  fragGeo.computeBoundingSphere();
  const fragMat = new PointsMaterial({ map: sprite, color: '#ffd28a', size: 0.45, transparent: true, opacity: 0.0, depthWrite: false, blending: AdditiveBlending });
  const frags = new Points(fragGeo, fragMat);
  frags.frustumCulled = false;
  region.add(frags);
  disposables.push(fragGeo, fragMat);

  // Villus fringe along the wall foot (instanced, swaying in the vertex shader, no collision).
  const villusGeo = gradientCapsule(0.42, 1.2, 8, 16, '#e58a7a', '#8fe0c8');
  villusGeo.translate(0, -0.02, 0);
  // The fringe wilts in the damaged niche and stands up, denser, as it heals (spec §12.1).
  const fringeDroop = { value: 0.75 };
  const villusMat = villusSwayMaterial(uniforms, fringeDroop);
  const maxVilli = 220;
  const villi = new InstancedMesh(villusGeo, villusMat, maxVilli);
  const dummy = new Object3D();
  const tint = new Color();
  const gap = gateGapHalfAngle() + 0.08;
  let vi = 0;
  while (vi < maxVilli) {
    const a = rng.range(0, Math.PI * 2);
    const signed = a > Math.PI ? a - Math.PI * 2 : a;
    if (Math.abs(signed) < gap) continue;
    const r = NICHE.radius - rng.range(0.1, 1.4);
    const h = rng.range(1.6, 5.5);
    dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    dummy.rotation.set(rng.range(-0.15, 0.15), rng.range(0, Math.PI * 2), rng.range(-0.15, 0.15));
    dummy.scale.set(rng.range(0.6, 1.1), h / 2.2, rng.range(0.6, 1.1));
    dummy.updateMatrix();
    villi.setMatrixAt(vi, dummy.matrix);
    villi.setColorAt(vi, tint.setHSL(0.98 + rng.range(-0.02, 0.06), 0.5, rng.range(0.72, 0.92)));
    vi++;
  }
  villi.instanceMatrix.needsUpdate = true;
  if (villi.instanceColor) villi.instanceColor.needsUpdate = true;
  villi.computeBoundingSphere();
  villi.matrixAutoUpdate = false;
  region.add(villi);
  disposables.push(villusGeo, villusMat);

  // Drifting motes (one Points draw, rotated as a whole).
  const maxMotes = 500;
  const motePos = new Float32Array(maxMotes * 3);
  for (let i = 0; i < maxMotes; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * (NICHE.radius - 1);
    motePos[i * 3] = Math.cos(a) * r;
    motePos[i * 3 + 1] = rng.range(0.3, 11);
    motePos[i * 3 + 2] = Math.sin(a) * r;
  }
  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', new BufferAttribute(motePos, 3));
  moteGeo.computeBoundingSphere();
  const moteMat = new PointsMaterial({ map: sprite, color: '#ffd49a', size: 0.13, transparent: true, opacity: 0.7, depthWrite: false, blending: AdditiveBlending });
  const motes = new Points(moteGeo, moteMat);
  region.add(motes);
  disposables.push(moteGeo, moteMat);

  // Pathogen patches are drawn by render/PathogenViews (all regions, instanced by kind).
  // The marked stomach-acid seep (spec §4 Stage 1 acid hazards): a hatched rim and a pool that
  // rises and glows while it floods during a meal (same MeshStandard program as the pads).
  const acidParts: Part[] = [];
  for (const z of ACID_ZONES) {
    const w = z.maxX - z.minX;
    const d = z.maxZ - z.minZ;
    const pool = new PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d));
    pool.rotateX(-Math.PI / 2);
    acidParts.push({ geometry: pool, color: '#c8e85a', color2: '#9ac83a', glow: 0.6, position: [(z.minX + z.maxX) / 2, 0.03, (z.minZ + z.maxZ) / 2] });
    // Hatched warning rim: alternating short bars along the edge.
    const per = 2 * (w + d);
    for (let t = 0; t < per; t += 0.9) {
      const along = t < w ? [z.minX + t, z.minZ, 0] : t < w + d ? [z.maxX, z.minZ + (t - w), Math.PI / 2] : t < 2 * w + d ? [z.maxX - (t - w - d), z.maxZ, 0] : [z.minX, z.maxZ - (t - 2 * w - d), Math.PI / 2];
      const bar = new PlaneGeometry(0.45, 0.22);
      bar.rotateX(-Math.PI / 2);
      acidParts.push({ geometry: bar, color: '#ffd23a', glow: 1, position: [along[0]!, 0.05, along[1]!], rotation: [0, (along[2] ?? 0) + Math.PI / 4, 0] });
    }
  }
  const acidGeo = mergeParts(acidParts);
  const acidMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: new Color('#b8ff3a'), emissiveIntensity: 0.1, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const acid = new Mesh(acidGeo, acidMat);
  acid.renderOrder = 1;
  region.add(acid);
  disposables.push(acidGeo, acidMat);
  let acidTarget = 0;
  let acidLevel = 0;

  // A hidden full-size box keeps the scene bounds sane for the fog/camera (no draw: not added).
  disposables.push(new BoxGeometry(1, 1, 1));

  let gateOpen = 0;
  let gateTarget = 0;
  let mealLevel = 0;
  let mealTarget = 0;
  let healTarget = 0;
  let buildMode = false;
  let fringeDetail = preset.detail;

  const view: NicheView = {
    scene,
    region,
    uniforms,
    setBuildMode(on: boolean) {
      if (buildMode === on) return;
      buildMode = on;
      padMat.emissiveIntensity = on ? 0.3 : 0.03;
      padMat.opacity = on ? 0.9 : 0.28;
    },
    sync(state) {
      updateHealSeeds(uniforms, state, 'niche');
      gateTarget = state.progress.openGates.includes('niche-outlet') ? 1 : 0;
      const ev = state.host.event;
      mealTarget = ev?.phase === 'active' ? 1 : ev?.phase === 'forecast' ? 0.35 : state.host.quiet ? 0.15 : 0.05;
      const r = state.regions.niche;
      healTarget = Math.max(0, Math.min(1, (r.recovery - 45) / 45));
      acidTarget = ACID_ZONES.some((z) => acidFlooded(state, z)) ? 1 : 0;
    },
    animate(seconds, dt, reducedMotion) {
      const k = Math.min(1, dt * (reducedMotion ? 10 : 1.2));
      acidLevel += (acidTarget - acidLevel) * Math.min(1, dt * 1.5);
      acid.position.y = acidLevel * 0.12;
      acidMat.opacity = 0.3 + acidLevel * (0.35 + (reducedMotion ? 0 : 0.08 * Math.sin(seconds * 3)));
      acidMat.emissiveIntensity = 0.1 + acidLevel * 0.6;
      if (!reducedMotion) {
        uniforms.time.value = seconds;
        motes.rotation.y = seconds * 0.01;
      }
      uniforms.heal.value += (healTarget - uniforms.heal.value) * Math.min(1, dt * 0.5);
      scatter.update(uniforms.heal.value);
      cavern.update(uniforms.heal.value);
      cavern.animate(seconds, dt, reducedMotion);
      fringeDroop.value = 0.75 * (1 - uniforms.heal.value);
      const vc = Math.round(maxVilli * fringeDetail * (0.55 + 0.45 * uniforms.heal.value));
      if (villi.count !== vc) villi.count = vc;
      if (gateOpen !== gateTarget) {
        gateOpen += Math.sign(gateTarget - gateOpen) * Math.min(Math.abs(gateTarget - gateOpen), reducedMotion ? 1 : dt * 0.35);
        const s = Math.max(0.001, 1 - gateOpen);
        membrane.scale.set(s, s, 1);
        membrane.visible = gateOpen < 0.999;
        ringMat.emissiveIntensity = 0.15 + gateOpen * 1.1;
      }
      mealLevel += (mealTarget - mealLevel) * k;
      beamMat.opacity = 0.18 + mealLevel * 0.55 + (reducedMotion ? 0 : Math.sin(seconds * 1.7) * 0.04);
      fragMat.opacity = mealLevel > 0.5 ? (mealLevel - 0.5) * 1.6 : 0;
      if (fragMat.opacity > 0) {
        const top = NICHE.domeHeight - 1;
        for (let i = 0; i < fragCount; i++) {
          const ph = ((fragSeed[i * 3] ?? 0) + seconds * 0.12) % 1;
          fragPos[i * 3] = NICHE.inlet[0] + (fragSeed[i * 3 + 1] ?? 0) * (0.5 + ph * 0.6);
          fragPos[i * 3 + 1] = top - ph * (top - 2.4);
          fragPos[i * 3 + 2] = NICHE.inlet[2] + (fragSeed[i * 3 + 2] ?? 0) * (0.5 + ph * 0.6);
        }
        fragGeo.getAttribute('position').needsUpdate = true;
      }
    },
    applyQuality(p) {
      scatter.applyQuality(p);
      cavern.applyQuality(p);
      fringeDetail = p.detail;
      const villiCount = Math.round(maxVilli * p.detail * (0.55 + 0.45 * uniforms.heal.value));
      if (villi.count !== villiCount) villi.count = villiCount;
      const moteCount = Math.round(maxMotes * p.detail);
      if (moteGeo.drawRange.count !== moteCount) moteGeo.setDrawRange(0, moteCount);
    },
    dispose() {
      scatter.dispose();
      cavern.dispose();
      for (const d of disposables) d.dispose();
      villi.dispose();
      scene.clear();
    },
  };
  view.applyQuality(preset);
  return view;
}
