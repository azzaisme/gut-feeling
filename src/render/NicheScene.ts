/**
 * The Safe Niche environment (spec §4, §12.1): warm peach/coral chamber, smooth folds, pale amber
 * lumen, the giant outlet ring landmark (sealed until Stage 1) and the gold food-inlet beam.
 * Static structure is merged into one tissue mesh; repeated scenery is instanced; no shadows.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  FogExp2,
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
  SphereGeometry,
  TorusGeometry,
  BoxGeometry,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { NICHE } from '../data/niche';
import { Random } from '../sim/Random';
import type { WorldState } from '../sim/WorldState';
import { gateGapHalfAngle, rampBox } from '../world/NicheLayout';
import { flipFaces, hash3, mergeParts, wobble, type Part } from './GeometryKit';
import { pathogenGeometry } from './MachineModels';
import { tissueMaterial, type SharedUniforms } from './Materials';
import type { QualityPreset } from './QualityPresets';

export interface NicheView {
  readonly scene: Scene;
  readonly uniforms: SharedUniforms;
  /** Mutable visual state read by animate(). */
  setBuildMode(on: boolean): void;
  /** Sync slow-changing visuals from the simulation (4 Hz). */
  sync(state: Readonly<WorldState>): void;
  animate(seconds: number, dt: number, reducedMotion: boolean): void;
  applyQuality(p: QualityPreset): void;
  dispose(): void;
}

function softSprite(size = 32): DataTexture {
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
  g.computeVertexNormals();
  return g;
}

function domeGeometry(): BufferGeometry {
  const R = NICHE.radius + 1.6;
  const g = new SphereGeometry(R, 72, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, (NICHE.domeHeight - NICHE.wallHeight + 1) / R, 1);
  g.translate(0, NICHE.wallHeight - 0.6, 0);
  wobble(g, 0.5, 0.35);
  return flipFaces(g);
}

function tissueParts(): Part[] {
  const parts: Part[] = [];
  const floor = new CircleGeometry(NICHE.radius + 1.2, 96, 0, Math.PI * 2);
  floor.rotateX(-Math.PI / 2);
  parts.push({ geometry: floor, color: '#c97563', color2: '#a95a58' });
  parts.push({ geometry: wallGeometry(), color: '#c86f6a', color2: '#9e4c58', glow: 0.35 });
  parts.push({ geometry: domeGeometry(), color: '#a95663', color2: '#7f3a4c', glow: 0.25 });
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
  const tunnel = new CylinderGeometry(g.tunnelHalfWidth + 0.6, g.tunnelHalfWidth + 0.6, g.tunnelDepth + 1, 24, 4, true);
  tunnel.rotateZ(Math.PI / 2);
  parts.push({ geometry: flipFaces(tunnel), color: '#b2606a', color2: '#8a4357', glow: 0.5, position: [NICHE.radius + g.tunnelDepth / 2, g.center[1] - 0.4, 0] });
  // Food inlet orifice in the dome.
  parts.push({ geometry: new TorusGeometry(2.0, 0.55, 10, 32), color: '#f2b27c', glow: 0.8, position: [NICHE.inlet[0], NICHE.domeHeight - 0.8, NICHE.inlet[2]], rotation: [Math.PI / 2, 0, 0] });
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
  scene.background = new Color('#2b1520');
  scene.fog = new FogExp2('#3d1d28', 0.018);
  const uniforms: SharedUniforms = { time: { value: 0 }, heal: { value: 0 } };
  const disposables: { dispose(): void }[] = [];

  // Fixed light set (part of every shader key): one hemisphere + one directional, no shadows.
  scene.add(new HemisphereLight('#ffd9bd', '#5a2333', 1.9));
  const sun = new DirectionalLight('#ffe2b0', 1.6);
  sun.position.set(-6, 26, -14);
  scene.add(sun, sun.target);

  const tissueGeo = mergeParts(tissueParts());
  paintVeins(tissueGeo);
  const tissueMat = tissueMaterial(uniforms);
  const tissue = new Mesh(tissueGeo, tissueMat);
  tissue.name = 'niche-tissue';
  tissue.matrixAutoUpdate = false;
  tissue.updateMatrix();
  scene.add(tissue);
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
  const padMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, emissive: new Color('#ffb070'), emissiveIntensity: 0.03, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const pads = new Mesh(padGeo, padMat);
  pads.name = 'build-pads';
  pads.renderOrder = 1;
  scene.add(pads);
  disposables.push(padGeo, padMat);

  // Outlet ring landmark + sealed membrane.
  const g = NICHE.gate;
  const ringGeo = mergeParts([
    { geometry: new TorusGeometry(g.ringRadius, 0.75, 14, 48), color: '#f0a08a', color2: '#d77f7c', glow: 1 },
    ...Array.from({ length: 10 }, (_, i): Part => ({ geometry: new SphereGeometry(0.42, 10, 8), color: '#ffd2a0', glow: 1, position: [Math.cos(i * 0.628) * g.ringRadius, Math.sin(i * 0.628) * g.ringRadius, 0.55] })),
  ]);
  const ringMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: new Color('#ff9a5a'), emissiveIntensity: 0.15 });
  const ring = new Mesh(ringGeo, ringMat);
  ring.position.set(NICHE.radius - 0.1, g.center[1], 0);
  ring.rotation.y = -Math.PI / 2;
  scene.add(ring);
  const memGeo = new CircleGeometry(g.ringRadius - 0.2, 40);
  const memMat = new MeshStandardMaterial({ color: '#7a3048', emissive: new Color('#c0506a'), emissiveIntensity: 0.25, roughness: 0.3, transparent: true, opacity: 0.82, side: DoubleSide, depthWrite: false });
  const membrane = new Mesh(memGeo, memMat);
  membrane.position.set(NICHE.radius - 0.15, g.center[1], 0);
  membrane.rotation.y = -Math.PI / 2;
  scene.add(membrane);
  disposables.push(ringGeo, ringMat, memGeo, memMat);

  // Gold inlet beam (vertex alpha fades at both ends) and meal fragments.
  const beamH = NICHE.domeHeight - 1;
  const beamGeo = new CylinderGeometry(1.5, 2.6, beamH, 24, 6, true);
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
  scene.add(beam);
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
  scene.add(frags);
  disposables.push(fragGeo, fragMat);

  // Villus fringe along the wall foot (instanced, swaying in the vertex shader, no collision).
  const villusGeo = new CapsuleGeometry(0.42, 1.2, 4, 8);
  villusGeo.translate(0, 1.0, 0);
  const villusMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, emissive: new Color('#3d0d1a'), emissiveIntensity: 0.5 });
  villusMat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = uniforms.time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        float bend = max(0.0, position.y) * 0.07;
        transformed.x += sin(uTime * 0.9 + phase) * bend;
        transformed.z += cos(uTime * 0.7 + phase * 1.3) * bend;`,
      );
  };
  villusMat.customProgramCacheKey = () => 'niche-villus-v1';
  const maxVilli = 220;
  const villi = new InstancedMesh(villusGeo, villusMat, maxVilli);
  const dummy = new Object3D();
  const tint = new Color();
  const base = new Color('#e58a7a');
  const tip = new Color('#7fd8c4');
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
    villi.setColorAt(vi, tint.copy(base).lerp(tip, rng.range(0, 0.4)));
    vi++;
  }
  villi.instanceMatrix.needsUpdate = true;
  if (villi.instanceColor) villi.instanceColor.needsUpdate = true;
  villi.computeBoundingSphere();
  villi.matrixAutoUpdate = false;
  scene.add(villi);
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
  scene.add(motes);
  disposables.push(moteGeo, moteMat);

  // Residual pathogen patches (spec §9.1 subset): scaled by strength.
  const patchGeo = pathogenGeometry();
  const patchMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: new Color('#ff7a2a'), emissiveIntensity: 0.25 });
  const patches = new InstancedMesh(patchGeo, patchMat, 8);
  patches.count = 0;
  patches.frustumCulled = false;
  scene.add(patches);
  disposables.push(patchGeo, patchMat);

  // A hidden full-size box keeps the scene bounds sane for the fog/camera (no draw: not added).
  disposables.push(new BoxGeometry(1, 1, 1));

  let gateOpen = 0;
  let gateTarget = 0;
  let mealLevel = 0;
  let mealTarget = 0;
  let healTarget = 0;
  let buildMode = false;
  const patchDummy = new Object3D();

  const view: NicheView = {
    scene,
    uniforms,
    setBuildMode(on: boolean) {
      if (buildMode === on) return;
      buildMode = on;
      padMat.emissiveIntensity = on ? 0.3 : 0.03;
      padMat.opacity = on ? 0.9 : 0.55;
    },
    sync(state) {
      gateTarget = state.progress.openGates.includes('niche-outlet') ? 1 : 0;
      const ev = state.host.event;
      mealTarget = ev?.phase === 'active' ? 1 : ev?.phase === 'forecast' ? 0.35 : state.host.quiet ? 0.15 : 0.05;
      const r = state.regions.niche;
      healTarget = Math.max(0, Math.min(1, (r.recovery - 45) / 45));
      let n = 0;
      for (const p of state.patches) {
        if (n >= 8) break;
        const s = 0.4 + (p.strength / 100) * 2.2;
        patchDummy.position.set(p.position[0], p.position[1], p.position[2]);
        patchDummy.scale.set(s, s * 0.8, s);
        patchDummy.rotation.set(0, n * 1.7, 0);
        patchDummy.updateMatrix();
        patches.setMatrixAt(n++, patchDummy.matrix);
      }
      if (patches.count !== n) patches.count = n;
      patches.instanceMatrix.needsUpdate = true;
    },
    animate(seconds, dt, reducedMotion) {
      const k = Math.min(1, dt * (reducedMotion ? 10 : 1.2));
      if (!reducedMotion) {
        uniforms.time.value = seconds;
        motes.rotation.y = seconds * 0.01;
      }
      uniforms.heal.value += (healTarget - uniforms.heal.value) * Math.min(1, dt * 0.5);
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
      const villiCount = Math.round(maxVilli * p.detail);
      if (villi.count !== villiCount) villi.count = villiCount;
      const moteCount = Math.round(maxMotes * p.detail);
      if (moteGeo.drawRange.count !== moteCount) moteGeo.setDrawRange(0, moteCount);
    },
    dispose() {
      for (const d of disposables) d.dispose();
      villi.dispose();
      patches.dispose();
      scene.clear();
    },
  };
  view.applyQuality(preset);
  return view;
}
