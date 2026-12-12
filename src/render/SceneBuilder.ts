import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  Scene,
  type Material,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Random } from '../sim/Random';
import { ARENA_HALF, arenaBlocks, blockMatrix, type BlockKind } from '../world/TestArena';
import type { QualityPreset } from './QualityPresets';

/** Palette for the safe niche (spec §12.1: warm peach/coral, pale amber lumen). */
const PALETTE: Record<BlockKind, [Color, Color]> = {
  floor: [new Color('#c9705f'), new Color('#e8a48a')],
  fold: [new Color('#9c4a55'), new Color('#d47f74')],
  shelf: [new Color('#d98d6c'), new Color('#f2c19b')],
};

export interface WorldView {
  scene: Scene;
  /** Uniform shared by animated materials; advanced by the app clock. */
  time: { value: number };
  sun: DirectionalLight;
  beacon: Mesh;
  /** Applies quality-dependent decoration (shadows, decor density). */
  applyQuality(preset: QualityPreset): void;
  /** Per-frame cosmetic animation; does not allocate. */
  animate(seconds: number, reducedMotion: boolean): void;
  dispose(): void;
}

/** Cheap value noise from a seeded hash (cosmetic only; separate from the simulation RNG). */
function hashNoise(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

function colouredBlockGeometry(kind: BlockKind, m: Matrix4, size: [number, number, number]): BufferGeometry {
  // Subdivide large faces a little so vertex colour variation reads as organic mottling.
  const seg = (n: number) => Math.max(1, Math.min(24, Math.round(n / 2)));
  const g = new BoxGeometry(size[0], size[1], size[2], seg(size[0]), seg(size[1]), seg(size[2])).toNonIndexed();
  g.applyMatrix4(m);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const [a, b] = PALETTE[kind];
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.55 * hashNoise(Math.floor(x * 0.7), Math.floor(y * 0.7), Math.floor(z * 0.7)) + 0.45 * hashNoise(x * 0.13, y * 0.13, z * 0.13);
    c.copy(a).lerp(b, n);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

/** Vertex sway for villi driven by one shared time uniform (no per-frame instance uploads). */
function addSway(material: MeshStandardMaterial, time: { value: number }): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        #else
          float phase = 0.0;
        #endif
        float bend = max(0.0, position.y) * 0.06;
        transformed.x += sin(uTime * 0.9 + phase) * bend;
        transformed.z += cos(uTime * 0.7 + phase * 1.3) * bend;`,
      );
  };
  material.customProgramCacheKey = () => 'villus-sway-v1';
}

export function buildWorldView(preset: QualityPreset): WorldView {
  const scene = new Scene();
  scene.name = 'world';
  const background = new Color('#2a1420');
  scene.background = background;
  scene.fog = new FogExp2('#3a1a26', 0.026);
  const time = { value: 0 };
  const disposables: { dispose(): void }[] = [];

  // Fixed light set, created once at boot (the light set is part of the shader key).
  const hemi = new HemisphereLight('#ffd9b8', '#5a2333', 1.6);
  scene.add(hemi);
  const sun = new DirectionalLight('#ffe2b0', 2.2);
  sun.position.set(14, 26, 10);
  sun.target.position.set(0, 0, 0);
  sun.shadow.camera.left = -ARENA_HALF;
  sun.shadow.camera.right = ARENA_HALF;
  sun.shadow.camera.top = ARENA_HALF;
  sun.shadow.camera.bottom = -ARENA_HALF;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // Static structure: one merged mesh per material (draw calls scale with materials, not objects).
  const blocks = arenaBlocks();
  const m = new Matrix4();
  const geoms = blocks.map((b) => colouredBlockGeometry(b.kind, blockMatrix(b, m), b.size));
  const merged = mergeGeometries(geoms, false);
  for (const g of geoms) g.dispose();
  if (!merged) throw new Error('Failed to merge arena geometry');
  merged.computeBoundingSphere();
  const tissue = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, envMapIntensity: 0 });
  const structure = new Mesh(merged, tissue);
  structure.name = 'arena-structure';
  structure.receiveShadow = true;
  structure.castShadow = true;
  structure.matrixAutoUpdate = false;
  structure.updateMatrix();
  scene.add(structure);
  disposables.push(merged, tissue);

  // Villus forest ring outside the boundary (decorative, no collision, instanced, swaying).
  const villusGeo = new CapsuleGeometry(0.45, 1, 4, 8);
  villusGeo.translate(0, 0.95, 0);
  const villusMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, emissive: '#3d0d1a', emissiveIntensity: 0.6 });
  addSway(villusMat, time);
  const maxVilli = 260;
  const villi = new InstancedMesh(villusGeo, villusMat, maxVilli);
  villi.name = 'villi';
  const rng = new Random('villi-cosmetic');
  const dummy = new Object3D();
  const tint = new Color();
  const base = new Color('#e58a7a');
  const tip = new Color('#7fd8c4');
  for (let i = 0; i < maxVilli; i++) {
    const side = rng.int(0, 3);
    const along = rng.range(-ARENA_HALF - 4, ARENA_HALF + 4);
    const out = ARENA_HALF + 1.6 + rng.range(0, 6);
    const x = side === 0 ? along : side === 1 ? along : side === 2 ? -out : out;
    const z = side === 0 ? -out : side === 1 ? out : along;
    const h = rng.range(2.5, 7.5);
    dummy.position.set(x, 0, z);
    dummy.rotation.set(rng.range(-0.12, 0.12), rng.range(0, Math.PI * 2), rng.range(-0.12, 0.12));
    dummy.scale.set(rng.range(0.7, 1.3), h / 1.9, rng.range(0.7, 1.3));
    dummy.updateMatrix();
    villi.setMatrixAt(i, dummy.matrix);
    villi.setColorAt(i, tint.copy(base).lerp(tip, rng.range(0, 0.35)));
  }
  villi.instanceMatrix.needsUpdate = true;
  if (villi.instanceColor) villi.instanceColor.needsUpdate = true;
  villi.computeBoundingSphere();
  villi.matrixAutoUpdate = false;
  villi.castShadow = false;
  villi.receiveShadow = false;
  scene.add(villi);
  disposables.push(villusGeo, villusMat);

  // Drifting motes (one Points draw, rotated as a whole: a single matrix update per frame).
  const maxMotes = 600;
  const motePos = new Float32Array(maxMotes * 3);
  for (let i = 0; i < maxMotes; i++) {
    motePos[i * 3] = rng.range(-ARENA_HALF, ARENA_HALF);
    motePos[i * 3 + 1] = rng.range(0.3, 9);
    motePos[i * 3 + 2] = rng.range(-ARENA_HALF, ARENA_HALF);
  }
  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', new BufferAttribute(motePos, 3));
  moteGeo.computeBoundingSphere();
  // Soft round sprite generated in code (no texture download).
  const spriteSize = 16;
  const sprite = new Uint8Array(spriteSize * spriteSize * 4);
  for (let y = 0; y < spriteSize; y++) {
    for (let x = 0; x < spriteSize; x++) {
      const d = Math.hypot(x + 0.5 - spriteSize / 2, y + 0.5 - spriteSize / 2) / (spriteSize / 2);
      const a = Math.max(0, 1 - d);
      const i = (y * spriteSize + x) * 4;
      sprite[i] = sprite[i + 1] = sprite[i + 2] = 255;
      sprite[i + 3] = Math.round(a * a * 255);
    }
  }
  const moteTex = new DataTexture(sprite, spriteSize, spriteSize);
  moteTex.needsUpdate = true;
  const moteMat = new PointsMaterial({
    map: moteTex,
    color: '#ffd49a',
    size: 0.14,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const motes = new Points(moteGeo, moteMat);
  motes.name = 'motes';
  scene.add(motes);
  disposables.push(moteGeo, moteMat, moteTex);

  // The surviving glowing microbe from the opening (§2): emissive, unlit glow, no extra light.
  const beaconGeo = new IcosahedronGeometry(0.35, 2);
  const beaconMat = new MeshStandardMaterial({ color: '#fff2c4', emissive: '#ffb347', emissiveIntensity: 2.2, roughness: 0.3 });
  const beacon = new Mesh(beaconGeo, beaconMat);
  beacon.name = 'beacon';
  beacon.position.set(0, 1.6, 2);
  scene.add(beacon);
  disposables.push(beaconGeo, beaconMat);

  const beaconBaseY = beacon.position.y;

  const view: WorldView = {
    scene,
    time,
    sun,
    beacon,
    applyQuality(p: QualityPreset) {
      const castShadow = p.shadows;
      if (sun.castShadow !== castShadow) sun.castShadow = castShadow;
      if (p.shadowMapSize > 0 && sun.shadow.mapSize.x !== p.shadowMapSize) {
        sun.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
        if (sun.shadow.map) {
          sun.shadow.map.dispose();
          sun.shadow.map = null;
        }
      }
      const villiCount = Math.round(maxVilli * p.detail);
      if (villi.count !== villiCount) villi.count = villiCount;
      const moteCount = Math.round(maxMotes * p.detail);
      if (moteGeo.drawRange.count !== moteCount) moteGeo.setDrawRange(0, moteCount);
    },
    animate(seconds: number, reducedMotion: boolean) {
      if (!reducedMotion) {
        time.value = seconds;
        motes.rotation.y = seconds * 0.01;
        beacon.position.y = beaconBaseY + Math.sin(seconds * 1.3) * 0.15;
      }
      const pulse = 1.8 + Math.sin(seconds * 2.1) * (reducedMotion ? 0 : 0.6);
      if (beaconMat.emissiveIntensity !== pulse) beaconMat.emissiveIntensity = pulse;
    },
    dispose() {
      for (const d of disposables) d.dispose();
      villi.dispose();
      scene.clear();
    },
  };
  view.applyQuality(preset);
  return view;
}

/** Utility for diagnostics: count materials in a scene. */
export function countMaterials(root: Object3D): number {
  const set = new Set<Material>();
  root.traverse((o) => {
    const mat = (o as Mesh).material as Material | Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => set.add(m));
    else if (mat) set.add(mat);
  });
  return set.size;
}

