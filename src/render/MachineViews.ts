/**
 * Machine views (spec §12.2): every structure of one model shares an InstancedMesh, so the draw
 * count depends on model types, not on how many machines exist. Per-instance state (activity,
 * germination, blocked/dormant mode) lives in an `aAnim` attribute written at simulation rate;
 * the vertex shader animates breathing/peristalsis from one shared time uniform.
 * State is shown by motion, colour tint and a floating status icon (not colour alone).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Material,
  type Scene,
} from 'three';
import { MACHINES, machineDef } from '../data/machines';
import { RESOURCES } from '../data/resources';
import { portResource, portWorld } from '../sim/Pools';
import type { MachineState, Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { mergeParts } from './GeometryKit';
import { effectiveValve } from '../sim/Automation';
import { MODEL_BUILDERS, gooPuddleGeometry, apertureGeometry, bacteriumGeometry, portGeometries } from './MachineModels';
import { withTessellation, type TessTier } from './GeometryKit';
import { machineBodyMaterial, machineSacMaterial, microbeMaterial, type SharedUniforms } from './Materials';

export const MAX_PER_MODEL = 160;
const MAX_BACTERIA = 1600;
const MAX_PORTS = 900;
const BACTERIA_PER_COLONY = 30;

interface Batch {
  mesh: InstancedMesh;
  anim: InstancedBufferAttribute;
  /** Glass shells only: live liquid (x = level in model metres, < -50 = none; yzw = colour). */
  fill?: InstancedBufferAttribute;
  /** Glass shells only: model-space height range of the shell. */
  minY?: number;
  maxY?: number;
}

/**
 * Liquid colour per model (M9 glass organisms). `null` = the configured/handled resource colour.
 * Models without an entry show no liquid.
 */
const LIQUID: Readonly<Record<string, string | null>> = {
  fermenter: '#ffb024',
  vacuole: null,
  reserveVault: null,
  collector: '#ffb890',
  digester: '#ffa868',
  enzymeGland: '#b98aff',
  gasVent: '#c4f7ea',
  mucusGland: '#fff4fc',
  defensiveColony: '#b8ffb0',
  nutrientMixer: '#f3e9ff',
  merger: null,
  waterRecycler: '#5fe8ff',
  regulator: '#d8b8ff',
  adaptiveRegulator: '#d8b8ff',
  waterSeep: '#5fe8ff',
  mucusSocket: '#fff4fc',
};
const NO_LIQUID = -100;
/** Beacon lobes, bottom → top (lit colours); amber while cooling down. */
const BEACON_LOBES = [new Color('#b8ff5a'), new Color('#5fe8ff'), new Color('#c58aff')];

function makeBatch(geometry: BufferGeometry, material: Material, capacity: number, name: string, glass = false): Batch {
  const anim = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  geometry.setAttribute('aAnim', anim);
  let fill: InstancedBufferAttribute | undefined;
  if (glass) {
    fill = new InstancedBufferAttribute(new Float32Array(capacity * 4).fill(NO_LIQUID), 4);
    geometry.setAttribute('aFill', fill);
    geometry.computeBoundingBox();
  }
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.count = 0;
  // Create instanceColor up front: its presence is part of the shader key (warm-up compiles it).
  mesh.setColorAt(0, new Color(1, 1, 1));
  const bb = geometry.boundingBox;
  return glass && bb && fill ? { mesh, anim, fill, minY: bb.min.y, maxY: bb.max.y } : { mesh, anim };
}

const STATUS_TINT: Record<string, Color> = {
  working: new Color(1, 1, 1),
  idle: new Color(0.92, 0.9, 0.92),
  socket: new Color(1, 1, 1),
  waiting: new Color(0.78, 0.8, 0.9),
  blocked: new Color(1, 0.72, 0.66),
  reserved: new Color(0.9, 0.95, 1),
  dormant: new Color(0.62, 0.6, 0.68),
  damaged: new Color(0.84, 0.66, 0.62),
  building: new Color(0.85, 1, 0.85),
};

/** Status icon atlas column: 0 none, 1 waiting, 2 blocked, 3 dormant, 4 building, 5 reserved. */
function iconIndex(m: MachineState): number {
  switch (m.status.code) {
    case 'waiting':
      return m.colony && m.colony.feed > 0.2 ? 0 : 1;
    case 'blocked':
      return 2;
    case 'dormant':
      return 3;
    case 'building':
      return 4;
    case 'reserved':
      return 5;
    default:
      return m.colony?.dormant ? 3 : 0;
  }
}

function modeOf(m: MachineState): number {
  if (m.status.code === 'blocked') return 1;
  if (m.status.code === 'dormant' || m.colony?.dormant || (!m.awake && !m.fixed)) return 2;
  return 0;
}

function iconAtlas(): CanvasTexture | DataTexture {
  if (typeof document === 'undefined') return new DataTexture(new Uint8Array(4), 1, 1);
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const glyphs = ['', '…', '!', 'z', '✿', '▣'];
    const fills = ['', '#ffd27a', '#ff6a5a', '#b8c4ff', '#8dffb0', '#9fe8ff'];
    for (let i = 1; i < glyphs.length; i++) {
      const x = i * 64 + 32;
      ctx.fillStyle = 'rgba(20,8,14,0.8)';
      ctx.beginPath();
      ctx.arc(x, 32, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = fills[i] ?? '#fff';
      ctx.stroke();
      ctx.fillStyle = fills[i] ?? '#fff';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyphs[i] ?? '', x, 34);
    }
  }
  const t = new CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

function iconMaterial(map: CanvasTexture | DataTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float aIcon;
      varying vec2 vUv;
      void main() {
        vUv = vec2((uv.x + aIcon) / 6.0, uv.y);
        vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float size = aIcon < 0.5 ? 0.0 : 0.55;
        vec3 p = center + (position.x * right + position.y * up) * size;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D map;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(map, vUv);
        if (c.a < 0.05) discard;
        gl_FragColor = c;
      }`,
  });
}

function softDisc(): DataTexture {
  const n = 32;
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      const i = (y * n + x) * 4;
      // alphaMap samples the green channel; map/points use alpha — fill both.
      const v = Math.round(Math.max(0, 1 - r) ** 1.5 * 255);
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = v;
    }
  }
  const t = new DataTexture(d, n, n);
  t.needsUpdate = true;
  return t;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _qTilt = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _up = new Vector3(0, 1, 0);
const _dir = new Vector3();
const _c = new Color();
const _pw: Vec3 = [0, 0, 0];
const COL_DORMANT = new Color('#8c8590');
const COL_HEALTHY = new Color('#7dffc8');
const COL_RECOVERING = new Color('#ffd27a');
const GUILD_LOOK: Readonly<Record<string, { tint: Color; scale: [number, number, number] }>> = {
  generalist: { tint: new Color('#8ff0dc'), scale: [1.1, 1.1, 1.1] },
  fibre: { tint: new Color('#b4f07a'), scale: [0.8, 1.7, 0.8] },
  protein: { tint: new Color('#ff9cd0'), scale: [1.3, 0.95, 1.3] },
  defensive: { tint: new Color('#f2ffe0'), scale: [1.3, 0.8, 1.1] },
};

const BEACON_COOL = new Color('#ffcf8a');

/**
 * M10 hero presence: decorative visual scale per model (x/z, y). Footprints, ports, collision and
 * interaction bounds are unchanged — only the drawn organism is bigger, so hero machines read big
 * and luminous like the art target. Overlays that sit on a model (vault reserve band, beacon lobes,
 * vent aperture) use the same scale.
 */
export const VISUAL_SCALE: Readonly<Record<string, readonly [number, number]>> = {
  fermenter: [1.32, 1.6],
  immuneBeacon: [1.25, 1.5],
  vacuole: [1.18, 1.3],
  reserveVault: [1.12, 1.25],
  mucusGland: [1.3, 1.45],
  enzymeGland: [1.2, 1.35],
  digester: [1.1, 1.3],
  defensiveColony: [1.15, 1.35],
  gasVent: [1.12, 1.35],
  collector: [1.12, 1.2],
  waterRecycler: [1.12, 1.25],
  nutrientMixer: [1.1, 1.2],
};
const NO_SCALE: readonly [number, number] = [1, 1];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}


const _liq = new Color();
/** Liquid fill fraction (0–1, real stored contents) and colour for a glass shell. */
function liquidOf(m: MachineState, def: (typeof MACHINES)[string], key: string, time: number): { f: number; color: Color } {
  const spec = LIQUID[key];
  if (spec === undefined || m.maturation <= 0) return { f: 0, color: _liq };
  let f = 0;
  if (def.reserve) {
    const pool = def.reserve.pool;
    const cap = (def.pools.find((p) => p.id === pool)?.capacity ?? 1) * (m.capScale ?? 1);
    f = (m.buffers[pool] ?? 0) / cap;
  } else if (def.pools.length === 0) {
    f = 0.55;
  } else {
    let amt = 0;
    let cap = 0;
    for (const p of def.pools) {
      amt += m.buffers[p.id] ?? 0;
      cap += p.capacity * (m.capScale ?? 1);
    }
    // Sublinear so a working machine with modest buffers still reads as "has liquid".
    f = cap > 0 ? Math.pow(amt / cap, 0.6) : 0;
  }
  if (spec === null) {
    const r = m.settings.resource ?? def.ports.find((p) => p.resource !== 'config')?.resource;
    _liq.set(r && r !== 'config' ? RESOURCES[r].color : '#5fe8ff');
  } else if (key === 'nutrientMixer') {
    _liq.setHSL((((time * 0.05) % 1) + 1) % 1, 0.6, 0.78);
  } else _liq.set(spec);
  return { f: Math.max(0, Math.min(1, f)), color: _liq };
}

/** A demolished structure shrinking back into the tissue (spec §12.2 demolition effect). */
interface Dying {
  key: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  /** 1 → 0 over DYING_SECONDS. */
  t: number;
  index: number;
}

const DYING_SECONDS = 0.9;

interface Growing {
  key: string;
  index: number;
  maturation: number;
  rate: number;
  phase: number;
  activity: number;
  mode: number;
}

/** Instanced views for all machines, their ports, colony bacteria, fills, shadows and icons. */
export class MachineViews {
  readonly group = new Group();
  private readonly body = new Map<string, Batch>();
  private readonly sac = new Map<string, Batch>();
  private readonly bodyMat: Material;
  private readonly sacMat: Material;
  private readonly microbeMat: Material;
  private readonly bacteria: Batch;
  private readonly fill: Batch;
  /** Gloop: a glossy jelly puddle under every structure (one instanced draw, body program). */
  private readonly puddles: Batch;
  private readonly aperture: Batch;
  private readonly portsOut: Batch;
  private readonly portsIn: Batch;
  private readonly shadows: InstancedMesh;
  private readonly icons: InstancedMesh;
  private readonly iconAttr: InstancedBufferAttribute;
  private readonly motes: Points;
  private readonly motePos: Float32Array;
  private readonly moteLife: Float32Array;
  private moteNext = 0;
  private readonly disposables: { dispose(): void }[] = [];
  private growing: Growing[] = [];
  private dying: Dying[] = [];
  /** Last synced placement of every drawn, demolishable machine (to animate its removal). */
  private readonly last = new Map<string, { key: string; x: number; y: number; z: number; yaw: number; phase: number; seen: number }>();
  private syncCount = 0;
  /**
   * M13: per-tier machine tessellation from the shared factories (GeometryKit TESS_SCALE), built
   * lazily per tier and swapped by setTier — same attributes and programs on every tier.
   */
  private readonly tierGeo = new Map<TessTier, Map<string, { body: BufferGeometry; sac: BufferGeometry | null }>>();
  private tier: TessTier = 'high';
  private sinceSync = 0;
  private harvestSources: { x: number; y: number; z: number; rate: number }[] = [];
  private moteAccum = 0;
  /** Collision-free bounding info for interaction (id → centre/radius/height). */
  readonly bounds = new Map<string, { x: number; y: number; z: number; r: number; h: number }>();

  constructor(scene: Scene, uniforms: SharedUniforms, tier: TessTier = 'high') {
    this.group.name = 'machine-views';
    this.bodyMat = machineBodyMaterial(uniforms);
    this.sacMat = machineSacMaterial(uniforms);
    this.disposables.push(this.bodyMat, this.sacMat);
    const built = new Map<string, { body: BufferGeometry; sac: BufferGeometry | null }>();
    // M13: the boot tier's machine set only (other tiers are built on demand by setTier).
    this.tier = tier;
    withTessellation(tier, () => {
      for (const [key, build] of Object.entries(MODEL_BUILDERS)) {
        const model = build();
        built.set(key, model);
        const b = makeBatch(model.body, this.bodyMat, MAX_PER_MODEL, `machine-${key}`);
        this.body.set(key, b);
        this.group.add(b.mesh);
        if (model.sac) {
          const s = makeBatch(model.sac, this.sacMat, MAX_PER_MODEL, `machine-${key}-sac`, true);
          s.mesh.renderOrder = 2;
          this.sac.set(key, s);
          this.group.add(s.mesh);
        }
      }
    });
    this.tierGeo.set(tier, built);
    const bact = bacteriumGeometry();
    // Cute colony microbes (M9): their own small face program, compiled in the boot warm-up.
    this.microbeMat = microbeMaterial(uniforms, 0.1);
    this.disposables.push(this.microbeMat);
    this.bacteria = makeBatch(bact, this.microbeMat, MAX_BACTERIA, 'colony-bacteria');
    this.group.add(this.bacteria.mesh);
    const fillGeo = mergeParts([{ geometry: new SphereGeometry(1, 32, 24), color: '#ffffff', glow: 0.5 }]);
    this.fill = makeBatch(fillGeo, this.bodyMat, MAX_PER_MODEL, 'vacuole-fill');
    this.group.add(this.fill.mesh);
    const apGeo = apertureGeometry();
    this.aperture = makeBatch(apGeo, this.bodyMat, MAX_PER_MODEL, 'valve-aperture');
    this.group.add(this.aperture.mesh);
    this.disposables.push(apGeo);
    const pg = portGeometries();
    this.portsOut = makeBatch(pg.out, this.bodyMat, MAX_PORTS, 'ports-out');
    this.portsIn = makeBatch(pg.in, this.bodyMat, MAX_PORTS, 'ports-in');
    this.group.add(this.portsOut.mesh, this.portsIn.mesh);
    this.disposables.push(bact, fillGeo, pg.out, pg.in);

    // Contact shadows: one instanced soft dark disc per structure (no realtime shadows).
    const disc = softDisc();
    const shadowGeo = new PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new MeshBasicMaterial({ color: '#3a0a16', alphaMap: disc, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -2 });
    this.shadows = new InstancedMesh(shadowGeo, shadowMat, MAX_PER_MODEL * 4);
    this.shadows.count = 0;
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.group.add(this.shadows);
    const puddleGeo = gooPuddleGeometry();
    this.puddles = makeBatch(puddleGeo, this.bodyMat, MAX_PER_MODEL * 4, 'goo-puddles');
    this.group.add(this.puddles.mesh);
    this.disposables.push(puddleGeo);
    this.disposables.push(disc, shadowGeo, shadowMat);

    // Status icons (billboards).
    const atlas = iconAtlas();
    const iconGeo = new PlaneGeometry(1, 1);
    this.iconAttr = new InstancedBufferAttribute(new Float32Array(MAX_PER_MODEL * 4), 1);
    iconGeo.setAttribute('aIcon', this.iconAttr);
    const iconMat = iconMaterial(atlas);
    this.icons = new InstancedMesh(iconGeo, iconMat, MAX_PER_MODEL * 4);
    this.icons.count = 0;
    this.icons.frustumCulled = false;
    this.icons.renderOrder = 5;
    this.group.add(this.icons);
    this.disposables.push(atlas, iconGeo, iconMat);

    // Biomass motes rising from harvesting colonies.
    const moteCount = 120;
    this.motePos = new Float32Array(moteCount * 3).fill(-999);
    this.moteLife = new Float32Array(moteCount);
    const moteGeo = new BufferGeometry();
    moteGeo.setAttribute('position', new BufferAttribute(this.motePos, 3));
    const moteMat = new PointsMaterial({ map: disc, color: '#9dff8a', size: 0.22, transparent: true, opacity: 0.9, depthWrite: false, blending: AdditiveBlending });
    this.motes = new Points(moteGeo, moteMat);
    this.motes.frustumCulled = false;
    this.group.add(this.motes);
    this.disposables.push(moteGeo, moteMat);

    scene.add(this.group);
  }

  /** Decorative density from the quality tier: bacteria per colony (population still readable). */
  private bacteriaScale = 1;
  setDetail(detail: number): void {
    this.bacteriaScale = Math.max(0.4, Math.min(1, 0.4 + 0.6 * detail));
  }

  /** M13: machine tessellation for the quality tier (built once per tier, then swapped). */
  setTier(tier: TessTier): void {
    if (tier === this.tier) return;
    this.tier = tier;
    let set = this.tierGeo.get(tier);
    if (!set) {
      const s = new Map<string, { body: BufferGeometry; sac: BufferGeometry | null }>();
      withTessellation(tier, () => {
        for (const [key, build] of Object.entries(MODEL_BUILDERS)) {
          const m = build();
          const b = this.body.get(key)!;
          m.body.setAttribute('aAnim', b.anim);
          const sb = this.sac.get(key);
          if (m.sac && sb) {
            m.sac.setAttribute('aAnim', sb.anim);
            if (sb.fill) m.sac.setAttribute('aFill', sb.fill);
          }
          s.set(key, m);
        }
      });
      this.tierGeo.set(tier, s);
      set = s;
    }
    for (const [key, m] of set) {
      const b = this.body.get(key)!;
      if (b.mesh.geometry !== m.body) b.mesh.geometry = m.body;
      const sb = this.sac.get(key);
      if (sb && m.sac && sb.mesh.geometry !== m.sac) sb.mesh.geometry = m.sac;
    }
  }

  /** Triangles of one machine model at the current tier (tests / audit). */
  modelTriangles(key: string): number {
    const g = this.body.get(key)?.mesh.geometry;
    return g ? g.getAttribute('position').count / 3 : 0;
  }

  /** Make every batch drawable once so the warm-up compiles all programs, then clear. */
  primeForWarmup(on: boolean): void {
    const all = [...this.body.values(), ...this.sac.values(), this.bacteria, this.fill, this.puddles, this.aperture, this.portsOut, this.portsIn];
    for (const b of all) b.mesh.count = on ? 1 : 0;
    this.shadows.count = on ? 1 : 0;
    this.icons.count = on ? 1 : 0;
  }

  /**
   * Region culling (spec §15.4, M2 gap closed in M3): machines in regions that are not drawn are
   * left out of the instance batches, so their vertices, ports, bacteria and icons cost nothing.
   * Interaction bounds are kept for every machine (aiming never reaches a culled region anyway).
   */
  private visibleRegions: ReadonlySet<string> | null = null;
  setVisibleRegions(regions: ReadonlySet<string>): void {
    this.visibleRegions = regions;
  }

  /** Instances drawn after the last sync (perf evidence). */
  drawnMachines = 0;

  /** Rebuild all instance data from canonical state (called at simulation rate). */
  sync(state: Readonly<WorldState>): void {
    this.sinceSync = 0;
    this.growing = [];
    this.harvestSources = [];
    const counts = new Map<string, number>();
    let bacteria = 0;
    let fills = 0;
    let apertures = 0;
    let outs = 0;
    let ins = 0;
    let shadows = 0;
    let puddles = 0;
    let icons = 0;
    this.bounds.clear();
    const connected = new Set<string>();
    for (const l of Object.values(state.links)) {
      connected.add(`${l.source}/${l.sourcePort}`);
      connected.add(`${l.target}/${l.targetPort}`);
    }
    let drawn = 0;
    for (const m of Object.values(state.machines)) {
      const def = MACHINES[m.defId];
      if (!def) continue;
      if (this.visibleRegions && !this.visibleRegions.has(m.region)) {
        this.bounds.set(m.id, { x: m.position[0], y: m.position[1], z: m.position[2], r: Math.max(def.footprint[0], def.footprint[1]) * 0.5, h: def.height });
        continue;
      }
      const key = def.modelKey;
      const batch = this.body.get(key);
      if (!batch) continue;
      drawn++;
      const i = counts.get(key) ?? 0;
      if (i >= MAX_PER_MODEL) continue;
      counts.set(key, i + 1);
      const phase = hash(m.id) * 6.283;
      const mode = modeOf(m);
      const activity = m.maturation < 1 ? 0.3 : Math.max(0, Math.min(1, m.activity));
      _q.setFromAxisAngle(_up, m.yaw);
      _p.set(m.position[0], m.position[1], m.position[2]);
      const vs = VISUAL_SCALE[key] ?? NO_SCALE;
      _m.compose(_p, _q, _s.set(vs[0], vs[1], vs[0]));
      const tint = STATUS_TINT[m.status.code] ?? STATUS_TINT.working!;
      const awakeTint = !m.awake && !m.fixed ? 0.84 : 1;
      _c.copy(tint).multiplyScalar(awakeTint);
      for (const b of [batch, this.sac.get(key)]) {
        if (!b) continue;
        b.mesh.setMatrixAt(i, _m);
        b.mesh.setColorAt(i, _c);
        b.anim.setXYZW(i, phase, activity, m.maturation, mode);
      }
      // Glass shell liquid: level from the machine's real stored contents, colour from its
      // product/resource (M9). Empty machines show an empty glass.
      const sacB = this.sac.get(key);
      if (sacB?.fill) {
        const lf = liquidOf(m, def, key, state.time);
        if (lf.f > 0.01) {
          const lo = sacB.minY ?? 0;
          const hi = sacB.maxY ?? 1;
          // M12: the fermenter always reads as a dome full of glowing liquid (45–85 %, still rising
          // and falling with its real contents).
          const frac = key === 'fermenter' ? 0.45 + 0.4 * lf.f : 0.06 + 0.9 * lf.f;
          const level = key === 'reserveVault' ? 0.35 + 1.9 * lf.f : lo + (hi - lo) * frac;
          sacB.fill.setXYZW(i, level, lf.color.r, lf.color.g, lf.color.b);
        } else sacB.fill.setX(i, NO_LIQUID);
      }
      if (m.maturation < 1) {
        this.growing.push({ key, index: i, maturation: m.maturation, rate: 1 / Math.max(0.25, def.maturationSeconds), phase, activity, mode });
      }
      if (!m.fixed) {
        const l = this.last.get(m.id);
        if (l) {
          l.key = key;
          l.x = m.position[0];
          l.y = m.position[1];
          l.z = m.position[2];
          l.yaw = m.yaw;
          l.seen = this.syncCount + 1;
        } else this.last.set(m.id, { key, x: m.position[0], y: m.position[1], z: m.position[2], yaw: m.yaw, phase, seen: this.syncCount + 1 });
      }
      this.bounds.set(m.id, { x: m.position[0], y: m.position[1], z: m.position[2], r: Math.max(def.footprint[0], def.footprint[1]) * 0.5, h: def.height });
      // Contact shadow.
      if (shadows < this.shadows.instanceMatrix.count) {
        const r = Math.max(def.footprint[0], def.footprint[1]) * 1.25;
        _m.compose(_p.set(m.position[0], m.position[1] + 0.02, m.position[2]), _q.identity(), _s.set(r, 1, r));
        this.shadows.setMatrixAt(shadows++, _m);
        // Gloop puddle: a little smaller than the shadow, rotated per machine so outlines differ.
        if (puddles < this.puddles.mesh.instanceMatrix.count && !m.fixed) {
          const ph = hash(`${m.id}:goo`);
          _m.compose(_p.set(m.position[0], m.position[1] + 0.004, m.position[2]), _q.setFromAxisAngle(_up, ph * 6.283), _s.set(r * 0.56, 1, r * 0.52));
          this.puddles.mesh.setMatrixAt(puddles, _m);
          this.puddles.anim.setXYZW(puddles, ph * 6.283, 0.25, 1, 0);
          puddles++;
        }
      }
      // Status icon.
      const icon = m.fixed ? 0 : iconIndex(m);
      if (icon > 0 && icons < this.icons.instanceMatrix.count) {
        _m.compose(_p.set(m.position[0], m.position[1] + def.height * vs[1] + 0.55, m.position[2]), _q.identity(), _s.set(1, 1, 1));
        this.icons.setMatrixAt(icons, _m);
        this.iconAttr.setX(icons, icon);
        icons++;
      }
      // Colony bacteria: count follows population, glow follows vitality.
      if (m.colony && m.maturation > 0) {
        const c = m.colony;
        const perColony = Math.round(BACTERIA_PER_COLONY * this.bacteriaScale);
        const n = Math.min(Math.ceil(perColony * 0.5), Math.round(3 + (c.population / 100) * (perColony * 0.5 - 3)));
        const vit = c.vitality / 100;
        // Distinct guild silhouettes and hues (spec §6.3, §12.2); vitality shifts them toward
        // healthy mint / recovering amber, dormant colonies go grey (plus sleeping faces).
        const guild = GUILD_LOOK[c.guild] ?? GUILD_LOOK.generalist!;
        _c.copy(guild.tint).lerp(c.dormant ? COL_DORMANT : vit > 0.55 ? COL_HEALTHY : COL_RECOVERING, c.dormant ? 0.75 : 0.15 + (1 - vit) * 0.35);
        for (let k = 0; k < n && bacteria < MAX_BACTERIA; k++) {
          const a = hash(`${m.id}:${k}`) * 6.283;
          const rr = 0.25 + hash(`${m.id}:r${k}`) * 0.85;
          const tilt = (hash(`${m.id}:t${k}`) - 0.5) * 0.6;
          // M10: big, chubby, prominent microbes (the art target's teal/mint blobs with faces).
          const sc = 2.05 * (0.8 + hash(`${m.id}:s${k}`) * 0.6) * (0.6 + 0.4 * m.maturation) * (0.75 + vit * 0.5);
          _p.set(m.position[0] + Math.cos(a) * rr * 1.1, m.position[1] + 0.42 + (k % 3) * 0.2, m.position[2] + Math.sin(a) * rr * 1.1);
          _q.setFromAxisAngle(_dir.set(Math.sin(a), 0, -Math.cos(a)), tilt);
          _m.compose(_p, _q, _s.set(sc * guild.scale[0], sc * guild.scale[1], sc * guild.scale[2]));
          this.bacteria.mesh.setMatrixAt(bacteria, _m);
          this.bacteria.mesh.setColorAt(bacteria, _c);
          this.bacteria.anim.setXYZW(bacteria, phase + k, c.dormant ? 0 : c.feed, 1, c.dormant ? 2 : 0);
          bacteria++;
        }
        if (c.feed > 0 && c.vitality >= 45 && !c.dormant) this.harvestSources.push({ x: m.position[0], y: m.position[1] + 0.8, z: m.position[2], rate: c.feed * Math.min(1, c.population / 65) });
      }
      // Reserve vault: the stored liquid is drawn by the glass shell shader (aFill, level on the
      // same 0.35 + 1.9·f scale as the fill marks); here only the pale band at the
      // emergency-reserve level (spec §12.2 "clear fill marks, reserve level band").
      if (def.id === 'reserveVault' && fills + 1 <= MAX_PER_MODEL && m.maturation > 0) {
        const cap = (def.pools[0]?.capacity ?? 100) * (m.capScale ?? 1);
        if (m.settings.reserve > 0) {
          const rf = Math.min(1, m.settings.reserve / cap);
          _m.compose(_p.set(m.position[0], m.position[1] + (0.35 + 1.9 * rf) * vs[1], m.position[2]), _q.identity(), _s.set(1.36 * vs[0], 0.025, 1.36 * vs[0]));
          this.fill.mesh.setMatrixAt(fills, _m);
          this.fill.mesh.setColorAt(fills, _c.set('#fff4e0'));
          this.fill.anim.setXYZW(fills, phase, 1, m.maturation, 0);
          fills++;
        }
      }
      // Nutrient mixer: three pale-rainbow orbs orbit the core while it blends (spec §12.2).
      if (def.id === 'nutrientMixer' && m.maturation > 0) {
        const spin = state.time * (0.4 + 1.4 * m.activity) + phase;
        for (let k = 0; k < 3 && fills < MAX_PER_MODEL; k++) {
          const a = spin + k * 2.0944;
          _m.compose(_p.set(m.position[0] + Math.cos(a) * 0.75, m.position[1] + 1.45 + 0.12 * Math.sin(a * 2), m.position[2] + Math.sin(a) * 0.75), _q.identity(), _s.setScalar(0.16 + 0.1 * m.activity));
          this.fill.mesh.setMatrixAt(fills, _m);
          this.fill.mesh.setColorAt(fills, _c.setHSL(((state.time * 0.05 + k / 3) % 1 + 1) % 1, 0.55, 0.82));
          this.fill.anim.setXYZW(fills, phase + k, m.activity, m.maturation, 0);
          fills++;
        }
      }
      // Regulators: a directional light signal leans toward each controlled valve, gold when it
      // holds it open, red when closed; the adaptive crown's indicator shows the preset in use.
      if (def.regulator && m.regulator && m.maturation > 0) {
        for (const v of Object.values(state.machines)) {
          if (v.control?.by !== m.id || fills >= MAX_PER_MODEL) continue;
          _dir.set(v.position[0] - m.position[0], 0, v.position[2] - m.position[2]);
          if (_dir.lengthSq() > 1e-6) _dir.normalize();
          const reach = 0.45 + 0.25 * ((state.time * 1.5 + phase) % 1);
          _m.compose(_p.set(m.position[0] + _dir.x * reach, m.position[1] + 1.25, m.position[2] + _dir.z * reach), _q.identity(), _s.setScalar(0.11));
          this.fill.mesh.setMatrixAt(fills, _m);
          this.fill.mesh.setColorAt(fills, _c.set(v.control.override ? '#9a8aa8' : v.control.open ? '#ffd27a' : '#ff6a5a'));
          this.fill.anim.setXYZW(fills, phase, 1, m.maturation, 0);
          fills++;
        }
        if (def.regulator.adaptive && fills < MAX_PER_MODEL) {
          const t = m.regulator.tier;
          _m.compose(_p.set(m.position[0], m.position[1] + 2.55, m.position[2]), _q.identity(), _s.setScalar(0.2));
          this.fill.mesh.setMatrixAt(fills, _m);
          this.fill.mesh.setColorAt(fills, _c.set(t === 'normal' ? '#9fe8ff' : t === 'emergency' ? '#ff6a5a' : '#ffd27a'));
          this.fill.anim.setXYZW(fills, phase, 1, m.maturation, 0);
          fills++;
        }
      }
      // Vacuole fill proportional to actual storage: drawn as the glass shell's liquid (aFill).
      // Immune beacon: three charge lobes light one by one with the real charge (spec §12.2);
      // amber while cooling down after an order.
      if (def.beacon && m.beacon && m.maturation > 0) {
        for (let k = 0; k < 3 && fills < MAX_PER_MODEL; k++) {
          const seg = Math.max(0, Math.min(1, (m.beacon.charge - k * 33.34) / 33.33));
          // Stacked inside the glass envelope and lattice cage, bottom → top (M9).
          _p.set(m.position[0], m.position[1] + (1.3 + k * 0.72) * vs[1], m.position[2]);
          const sc = (0.26 + 0.14 * seg) * Math.max(0.3, m.maturation) * vs[0];
          _m.compose(_p, _q.identity(), _s.set(sc * 1.25, sc * 1.05, sc * 1.25));
          this.fill.mesh.setMatrixAt(fills, _m);
          this.fill.mesh.setColorAt(fills, _c.set('#4a3a5a').lerp(m.beacon.cooldown > 0 ? BEACON_COOL : BEACON_LOBES[k]!, seg));
          this.fill.anim.setXYZW(fills, phase + k, seg, m.maturation, 0);
          fills++;
        }
      }
      // Valve / vent aperture: the sphincter ring opens with the actual openness (spec §12.2):
      // a closed valve or sealed vent pinches shut; an open valve dilates with its rate cap.
      if ((def.valve || def.sealable) && apertures < MAX_PER_MODEL && m.maturation > 0) {
        const open = def.valve ? (m.passing ? 0.35 + 0.65 * Math.min(1, effectiveValve(m).rateCap / def.valve.maxRate) : 0.12) : m.settings.open ? 1 : 0.15;
        const y = def.valve ? 0.5 : 2.45 * vs[1];
        _q.setFromAxisAngle(_up, m.yaw);
        const tilt = def.valve ? _dir.set(1, 0, 0) : null;
        if (tilt) _q.multiply(_qTilt.setFromAxisAngle(tilt, 0));
        else _q.multiply(_qTilt.setFromAxisAngle(_dir.set(1, 0, 0), Math.PI / 2));
        _m.compose(_p.set(m.position[0], m.position[1] + y, m.position[2]), _q, _s.set(open * (def.valve ? 1 : 1.8 * vs[0]), open * (def.valve ? 1 : 1.8 * vs[0]), 1));
        this.aperture.mesh.setMatrixAt(apertures, _m);
        this.aperture.mesh.setColorAt(apertures, _c.set(def.valve ? (m.passing ? '#ffd27a' : '#ff6a5a') : m.settings.open ? '#c9f5ea' : '#ff6a5a'));
        this.aperture.anim.setXYZW(apertures, phase, m.activity, m.maturation, 0);
        apertures++;
      }
      // Ports: buds for outputs, collars for inputs, tinted by resource (grey when unset).
      for (const port of def.ports) {
        const r = portResource(m, port);
        portWorld(m, port, _pw);
        const isOut = port.direction === 'out';
        const b = isOut ? this.portsOut : this.portsIn;
        const idx = isOut ? outs : ins;
        if (idx >= MAX_PORTS) continue;
        _dir.set(_pw[0] - m.position[0], 0, _pw[2] - m.position[2]).normalize();
        _q.setFromUnitVectors(_up, _dir.lengthSq() > 0 ? _dir.set(_dir.x * 0.85, 0.5, _dir.z * 0.85).normalize() : _up);
        const linked = connected.has(`${m.id}/${port.id}`);
        // Splitter lobes visibly follow the output ratio (spec §12.2).
        const share = def.split?.adjustable ? (port.id === def.split.outA ? m.settings.ratio : port.id === def.split.outB ? 1 - m.settings.ratio : 0.5) : 0.5;
        const sc = (linked ? 0.9 : 1.15) * Math.max(0.2, m.maturation) * (0.7 + share * 0.6);
        _m.compose(_p.set(_pw[0], _pw[1], _pw[2]), _q, _s.set(sc, sc, sc));
        b.mesh.setMatrixAt(idx, _m);
        b.mesh.setColorAt(idx, _c.set(r ? RESOURCES[r].color : '#9c8a90'));
        b.anim.setXYZW(idx, phase, linked ? 0.9 : 0.35, 1, 0);
        if (isOut) outs++;
        else ins++;
      }
    }
    this.drawnMachines = drawn;
    // Demolished structures: shrink back into the tissue (reverse germination, dimmed) instead of
    // vanishing — the same instance batches, no extra draw.
    this.syncCount++;
    for (const [id, l] of this.last) {
      if (state.machines[id]) continue;
      this.last.delete(id);
      if (l.seen === this.syncCount - 1) this.dying.push({ key: l.key, x: l.x, y: l.y, z: l.z, yaw: l.yaw, phase: l.phase, t: 1, index: -1 });
    }
    this.dying = this.dying.filter((d) => d.t > 0.01);
    for (const d of this.dying) {
      const b = this.body.get(d.key);
      const i = counts.get(d.key) ?? 0;
      if (!b || i >= MAX_PER_MODEL) {
        d.index = -1;
        continue;
      }
      counts.set(d.key, i + 1);
      d.index = i;
      _q.setFromAxisAngle(_up, d.yaw);
      _m.compose(_p.set(d.x, d.y, d.z), _q, _s.set(1, 1, 1));
      _c.copy(STATUS_TINT.dormant!);
      for (const bb of [b, this.sac.get(d.key)]) {
        if (!bb) continue;
        bb.mesh.setMatrixAt(i, _m);
        bb.mesh.setColorAt(i, _c);
        bb.anim.setXYZW(i, d.phase, 0, d.t, 2);
      }
    }
    for (const [key, b] of this.body) {
      const n = counts.get(key) ?? 0;
      this.finish(b, n);
      const s = this.sac.get(key);
      if (s) this.finish(s, n);
    }
    this.finish(this.bacteria, bacteria);
    this.finish(this.fill, fills);
    this.finish(this.aperture, apertures);
    this.finish(this.portsOut, outs);
    this.finish(this.portsIn, ins);
    this.finish(this.puddles, puddles);
    this.shadows.count = shadows;
    this.shadows.instanceMatrix.needsUpdate = true;
    this.icons.count = icons;
    this.icons.instanceMatrix.needsUpdate = true;
    this.iconAttr.needsUpdate = true;
  }

  private finish(b: Batch, n: number): void {
    b.mesh.count = n;
    b.mesh.visible = n > 0;
    b.mesh.instanceMatrix.needsUpdate = true;
    if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    b.anim.needsUpdate = true;
    if (b.fill) b.fill.needsUpdate = true;
  }

  /** Forget demolition state (new session / menu): nothing shrinks on a scene rebuild. */
  resetTransitions(): void {
    this.last.clear();
    this.dying = [];
  }

  /** Per-frame: smooth germination between ticks and biomass motes. Allocation-free. */
  animate(dt: number, reducedMotion: boolean): void {
    this.sinceSync += dt;
    for (const d of this.dying) {
      d.t = Math.max(0, d.t - dt / (reducedMotion ? 0.3 : DYING_SECONDS));
      if (d.index < 0) continue;
      for (const b of [this.body.get(d.key), this.sac.get(d.key)]) {
        if (!b) continue;
        b.anim.setZ(d.index, d.t);
        b.anim.needsUpdate = true;
      }
    }
    for (const g of this.growing) {
      const grown = Math.min(1, g.maturation + g.rate * this.sinceSync);
      for (const b of [this.body.get(g.key), this.sac.get(g.key)]) {
        if (!b) continue;
        b.anim.setZ(g.index, grown);
        b.anim.needsUpdate = true;
      }
    }
    // Biomass motes: spawn at harvesting colonies, rise and fade out.
    const pos = this.motePos;
    const n = this.moteLife.length;
    if (!reducedMotion) {
      for (const h of this.harvestSources) {
        this.moteAccum += h.rate * dt * 3;
        while (this.moteAccum >= 1) {
          this.moteAccum -= 1;
          const i = this.moteNext;
          this.moteNext = (this.moteNext + 1) % n;
          pos[i * 3] = h.x + (Math.random() - 0.5) * 1.6;
          pos[i * 3 + 1] = h.y;
          pos[i * 3 + 2] = h.z + (Math.random() - 0.5) * 1.6;
          this.moteLife[i] = 1;
        }
      }
    }
    let any = false;
    for (let i = 0; i < n; i++) {
      const life = this.moteLife[i] ?? 0;
      if (life <= 0) continue;
      any = true;
      const nl = life - dt * 0.6;
      this.moteLife[i] = nl;
      pos[i * 3 + 1] = (pos[i * 3 + 1] ?? 0) + dt * 1.1;
      if (nl <= 0) pos[i * 3 + 1] = -999;
    }
    if (any) (this.motes.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    for (const b of [...this.body.values(), ...this.sac.values(), this.bacteria, this.fill, this.puddles, this.aperture, this.portsOut, this.portsIn]) b.mesh.dispose();
    this.shadows.dispose();
    this.icons.dispose();
    for (const d of this.disposables) d.dispose();
    for (const set of this.tierGeo.values()) for (const m of set.values()) {
      m.body.dispose();
      m.sac?.dispose();
    }
    this.group.removeFromParent();
  }
}

/** Geometry of a model's body for the build ghost. */
export function ghostGeometry(defId: string): BufferGeometry {
  const def = machineDef(defId);
  const build = MODEL_BUILDERS[def.modelKey];
  if (!build) throw new Error(`no model for ${defId}`);
  const m = build();
  if (m.sac) {
    const merged = mergeParts([
      { geometry: m.body, color: '#ffffff' },
      { geometry: m.sac, color: '#ffffff' },
    ]);
    return merged;
  }
  return m.body;
}
