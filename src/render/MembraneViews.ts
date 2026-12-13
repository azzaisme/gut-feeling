/**
 * Membrane links (spec §5, §12.2): organic spline tubes with visible inner flow, merged into one
 * geometry per region (M5: region-culled and frustum-culled; only a region whose link set changed
 * is rebuilt; tube segments scale with length; reinforced links are thicker and brighter). Packets (0–8 per link) are derived from
 * the real transferred rate, not one per unit; an empty link shows no packets. A new player-made
 * link sends one bright pulse source → destination.
 */
import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  TubeGeometry,
  Vector3,
  AdditiveBlending,
  type Scene,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RESOURCES } from '../data/resources';
import { linkRoute } from '../sim/Placement';
import type { LinkState, Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import type { SharedUniforms } from './Materials';

const SAMPLES = 24;
/** Stable per-resource index for the colour-blind stripe patterns. */
const RESOURCE_INDEX = new Map(Object.keys(RESOURCES).map((id, i) => [id, i] as const));
const MAX_PACKETS = 3200;
const PACKETS_PER_LINK = 8;

/** Organic curve through the route: lifted in the middle so membranes arc over the floor. */
export function membraneCurve(route: readonly Vec3[]): CatmullRomCurve3 {
  const pts: Vector3[] = [];
  const first = route[0];
  const last = route[route.length - 1];
  if (!first || !last) return new CatmullRomCurve3([new Vector3(), new Vector3(0, 0.01, 0)]);
  for (let i = 0; i < route.length; i++) {
    const p = route[i]!;
    pts.push(new Vector3(p[0], p[1], p[2]));
    const q = route[i + 1];
    if (q) {
      const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const lift = 0.25 + Math.min(1.4, len * 0.08);
      pts.push(new Vector3((p[0] + q[0]) / 2, Math.max(p[1], q[1]) + lift, (p[2] + q[2]) / 2));
    }
  }
  return new CatmullRomCurve3(pts, false, 'centripetal');
}

interface LinkVisual {
  id: string;
  samples: Float32Array;
  /** Cumulative length at each sample, metres. */
  length: number;
  color: Color;
  vStart: number;
  vCount: number;
  flow: number;
  phase: number;
  /** Region of the link (both ends share it); packets in culled regions are skipped. */
  region: string;
}

/** Tube segments along a link: ~1 per 0.8 m, 8–24 (short links need far fewer vertices). */
export function tubeSegments(length: number): number {
  return Math.max(8, Math.min(SAMPLES, Math.ceil(length / 0.8)));
}

interface RegionMesh {
  mesh: Mesh;
  signature: string;
  visuals: LinkVisual[];
}

export class MembraneViews {
  /** Placeholder mesh used only for the warm-up compile. */
  private mesh: Mesh;
  /** One merged membrane mesh per region (spec §15.4 region culling, cached link meshes). */
  private readonly regionMeshes = new Map<string, RegionMesh>();
  private readonly material: MeshStandardMaterial;
  private readonly packets: InstancedMesh;
  private readonly pulseMesh: Mesh;
  private readonly pulseMat: MeshBasicMaterial;
  private visuals: LinkVisual[] = [];
  private knownLinks = new Set<string>();
  private pulses: { samples: Float32Array; t: number }[] = [];
  private readonly matrixArray: Float32Array;
  private firstSync = true;
  /** Regions currently drawn (spec §15.4 region culling): packets elsewhere are not animated. */
  private visibleRegions: ReadonlySet<string> | null = null;
  private lastState: Readonly<WorldState> | null = null;

  /** Colour-blind-safe stripe patterns (spec §13.3): a uniform toggle, same program. */
  private readonly patternsU = { value: 0 };

  constructor(private readonly scene: Scene, uniforms: SharedUniforms) {
    this.material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.15, transparent: true, opacity: 1, depthWrite: false });
    this.material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uTime = uniforms.time;
      shader.uniforms.uPatterns = this.patternsU;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aU;\nattribute float aFlow;\nattribute float aPat;\nvarying float vU;\nvarying float vFlow;\nvarying float vPat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = aU;\nvFlow = aFlow;\nvPat = aPat;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uPatterns;\nvarying float vU;\nvarying float vFlow;\nvarying float vPat;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          // M9: a clear glass tube with a glowing bead chain inside. Beads travel with the real
          // flow (spacing/speed from aFlow); the tube itself is mostly transparent with a fresnel rim.
          float facingT = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float rimT = 1.0 - facingT;
          float beadU = fract(vU * 2.0 - uTime * (0.9 + vFlow * 2.6));
          float bead = (1.0 - smoothstep(0.1, 0.24, abs(beadU - 0.5) / max(0.35, pow(facingT, 0.7)))) * step(0.004, vFlow);
          float glintT = pow(max(dot(normal, normalize(vec3(-0.35, 0.62, 0.7))), 0.0), 30.0);
          totalEmissiveRadiance += diffuseColor.rgb * (0.12 + 0.4 * rimT * rimT + bead * (2.4 + 1.8 * vFlow)) + vec3(1.0, 0.95, 0.85) * bead * pow(facingT, 3.0) * 0.6 + vec3(1.0) * glintT * 0.5;
          diffuseColor.a = clamp(0.16 + 0.6 * rimT * rimT + bead * 0.8 + glintT * 0.4, 0.0, 0.95);
          // Empty link (no transfer): fainter and dashed, so it reads differently from a
          // flowing link and from an unlinked port (spec §12.2).
          float empty = 1.0 - step(0.004, vFlow);
          diffuseColor.a *= (0.7 + 0.3 * vFlow) * mix(1.0, 0.45 + 0.55 * step(0.45, fract(vU * 1.4)), empty);
          // M11: near-camera fade — a tube passing right by the eye no longer fills the view with
          // a lavender band (its grazing fresnel rim); fully clear inside ~0.7 m, normal from ~2.6 m.
          float nearT = smoothstep(0.7, 2.6, length(vViewPosition));
          diffuseColor.a *= nearT;
          if (uPatterns > 0.5) {
            // Resource-coded stripes: 1–4 dark bands per 0.9 m, thin or thick by resource group.
            float n = 1.0 + mod(vPat, 4.0);
            float w = vPat < 3.5 ? 0.18 : vPat < 7.5 ? 0.32 : 0.1;
            float f = fract(vU / 0.9);
            float stripe = 0.0;
            for (int i = 0; i < 4; i++) { if (float(i) < n) stripe = max(stripe, step(abs(f - (float(i) + 0.5) / 4.5), w * 0.25)); }
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.03, 0.05), stripe * 0.75);
            totalEmissiveRadiance *= 1.0 - stripe * 0.8;
            diffuseColor.a = max(diffuseColor.a, stripe * 0.9 * nearT);
          }`,
        );
    };
    this.material.customProgramCacheKey = () => 'membrane-glass-v4';
    this.mesh = new Mesh(new BufferGeometry(), this.material);
    this.mesh.name = 'membranes';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    scene.add(this.mesh);

    const pg = new IcosahedronGeometry(0.085, 1);
    const pm = new MeshBasicMaterial({ color: '#ffffff' });
    this.packets = new InstancedMesh(pg, pm, MAX_PACKETS);
    this.packets.name = 'packets';
    this.packets.count = 0;
    this.packets.frustumCulled = false;
    this.packets.setColorAt(0, new Color(1, 1, 1));
    this.matrixArray = this.packets.instanceMatrix.array as Float32Array;
    scene.add(this.packets);

    this.pulseMat = new MeshBasicMaterial({ color: '#fff2c8', transparent: true, opacity: 0.9, depthWrite: false, blending: AdditiveBlending });
    this.pulseMesh = new Mesh(new IcosahedronGeometry(0.28, 2), this.pulseMat);
    this.pulseMesh.visible = false;
    scene.add(this.pulseMesh);
  }

  setPatterns(on: boolean): void {
    this.patternsU.value = on ? 1 : 0;
  }

  primeForWarmup(on: boolean): void {
    this.packets.count = on ? 1 : 0;
    // The placeholder exists only so the membrane program compiles in the boot warm-up.
    this.mesh.visible = on;
    this.pulseMesh.visible = on;
    if (on && this.mesh.geometry.getAttribute('position') === undefined) {
      // A tiny placeholder tube so the membrane program compiles during warm-up.
      this.mesh.geometry.dispose();
      this.mesh.geometry = this.buildGeometry([{ id: 'warm', route: [[0, -50, 0], [0.5, -50, 0]], resource: 'water', flow: 0 }]);
    }
  }

  /** Region culling: only links in drawn regions get packets (re-colours packet slots). */
  setVisibleRegions(regions: ReadonlySet<string>): void {
    this.visibleRegions = regions;
    for (const [r, rm] of this.regionMeshes) rm.mesh.visible = regions.has(r) && rm.visuals.length > 0;
    if (this.lastState) this.recolourPackets();
  }

  /** Membrane meshes drawn now (diagnostics / perf reports). */
  get drawnMeshes(): number {
    let n = 0;
    for (const rm of this.regionMeshes.values()) if (rm.mesh.visible) n++;
    return n;
  }

  private shown(vis: LinkVisual): boolean {
    return !this.visibleRegions || this.visibleRegions.has(vis.region);
  }

  private recolourPackets(): void {
    const colors = this.packets.instanceColor;
    let n = 0;
    for (const vis of this.visuals) {
      if (!this.shown(vis)) continue;
      const k = this.packetCount(vis.flow);
      for (let j = 0; j < k && n < MAX_PACKETS; j++) this.packets.setColorAt(n++, vis.color);
    }
    if (colors) colors.needsUpdate = true;
  }

  /** Midpoints and flow of links within `radius` of a point (Alt flow labels, spec §10). */
  nearbyLinks(x: number, y: number, z: number, radius: number, out: { id: string; x: number; y: number; z: number; d: number }[]): void {
    out.length = 0;
    const r2 = radius * radius;
    for (const vis of this.visuals) {
      if (!this.shown(vis)) continue;
      const m = (SAMPLES >> 1) * 3;
      const mx = vis.samples[m] ?? 0;
      const my = vis.samples[m + 1] ?? 0;
      const mz = vis.samples[m + 2] ?? 0;
      const d = (mx - x) ** 2 + (my - y) ** 2 + (mz - z) ** 2;
      if (d <= r2) out.push({ id: vis.id, x: mx, y: my, z: mz, d });
    }
    out.sort((a, b) => a.d - b.d);
  }

  private buildGeometry(items: { id: string; route: Vec3[]; resource: LinkState['resource']; flow: number; region?: string; reinforced?: boolean }[], out: LinkVisual[] = []): BufferGeometry {
    const geos: BufferGeometry[] = [];
    out.length = 0;
    let vStart = 0;
    for (const it of items) {
      const curve = membraneCurve(it.route);
      const len0 = curve.getLength();
      // Reinforced membranes (3/s) are thicker with a pale banded sheen; plain ones stay slim.
      const tube = new TubeGeometry(curve, tubeSegments(len0), it.reinforced ? 0.15 : 0.1, it.reinforced ? 7 : 6, false).toNonIndexed();
      const uvSrc = tube.getAttribute('uv');
      for (const name of Object.keys(tube.attributes)) if (name !== 'position' && name !== 'normal') tube.deleteAttribute(name);
      const count = tube.getAttribute('position').count;
      const col = new Color(RESOURCES[it.resource].color).lerp(new Color('#fff4f0'), it.reinforced ? 0.35 : 0.12);
      const colors = new Float32Array(count * 3);
      const us = new Float32Array(count);
      const flows = new Float32Array(count);
      const pats = new Float32Array(count).fill(RESOURCE_INDEX.get(it.resource) ?? 0);
      const len = curve.getLength();
      for (let i = 0; i < count; i++) {
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
        us[i] = (uvSrc.getX(i) ?? 0) * len;
        flows[i] = Math.min(1, it.flow / 2);
      }
      tube.setAttribute('color', new BufferAttribute(colors, 3));
      tube.setAttribute('aU', new BufferAttribute(us, 1));
      tube.setAttribute('aFlow', new BufferAttribute(flows, 1));
      tube.setAttribute('aPat', new BufferAttribute(pats, 1));
      geos.push(tube);
      const samples = new Float32Array((SAMPLES + 1) * 3);
      for (let k = 0; k <= SAMPLES; k++) {
        const p = curve.getPointAt(k / SAMPLES);
        samples[k * 3] = p.x;
        samples[k * 3 + 1] = p.y;
        samples[k * 3 + 2] = p.z;
      }
      out.push({ id: it.id, samples, length: len, color: new Color(RESOURCES[it.resource].color), vStart, vCount: count, flow: it.flow, phase: (vStart % 97) / 97, region: it.region ?? '' });
      vStart += count;
    }
    const merged = geos.length ? mergeGeometries(geos, false) : new BufferGeometry();
    for (const g of geos) g.dispose();
    return merged ?? new BufferGeometry();
  }

  private regionMesh(region: string): RegionMesh {
    let rm = this.regionMeshes.get(region);
    if (!rm) {
      const mesh = new Mesh(new BufferGeometry(), this.material);
      mesh.name = `membranes-${region}`;
      mesh.renderOrder = 3;
      mesh.visible = false;
      this.scene.add(mesh);
      rm = { mesh, signature: '', visuals: [] };
      this.regionMeshes.set(region, rm);
    }
    return rm;
  }

  /** Rebuild a region's tubes when its links change; otherwise only refresh per-link flow (4 Hz). */
  sync(state: Readonly<WorldState>): void {
    const byRegion = new Map<string, LinkState[]>();
    for (const l of Object.values(state.links)) {
      const a = state.machines[l.source];
      if (!a) continue;
      let list = byRegion.get(a.region);
      if (!list) byRegion.set(a.region, (list = []));
      list.push(l);
    }
    for (const r of this.regionMeshes.keys()) if (!byRegion.has(r)) byRegion.set(r, []);
    let rebuilt = false;
    for (const [region, links] of byRegion) {
      let sig = '';
      for (const l of links) {
        const a = state.machines[l.source];
        const b = state.machines[l.target];
        sig += `${l.id}:${l.reinforced ? 'R' : ''}${a ? a.position.join(',') : ''}${b ? b.position.join(',') : ''}|`;
      }
      const rm = this.regionMesh(region);
      if (sig === rm.signature) continue;
      rm.signature = sig;
      rebuilt = true;
      const items: { id: string; route: Vec3[]; resource: LinkState['resource']; flow: number; region: string; reinforced: boolean }[] = [];
      for (const l of links) {
        const a = state.machines[l.source];
        const b = state.machines[l.target];
        if (!a || !b) continue;
        items.push({ id: l.id, route: linkRoute(a, l.sourcePort, b, l.targetPort, l.waypoints), resource: l.resource, flow: l.flow, region, reinforced: l.reinforced });
        if (!this.firstSync && !this.knownLinks.has(l.id) && !l.gifted) this.pendingPulse.add(l.id);
      }
      rm.mesh.geometry.dispose();
      rm.mesh.geometry = this.buildGeometry(items, rm.visuals);
      // Bounds for frustum culling of the whole region's membranes.
      rm.mesh.geometry.computeBoundingSphere();
      rm.mesh.visible = rm.visuals.length > 0 && (!this.visibleRegions || this.visibleRegions.has(region));
      for (const vis of rm.visuals) if (this.pendingPulse.has(vis.id)) this.pulses.push({ samples: vis.samples, t: 0 });
    }
    if (rebuilt) {
      this.visuals = [];
      for (const rm of this.regionMeshes.values()) this.visuals.push(...rm.visuals);
      this.knownLinks = new Set(Object.keys(state.links));
      this.pendingPulse.clear();
    }
    this.firstSync = false;
    // Flow refresh (per region geometry).
    for (const rm of this.regionMeshes.values()) {
      const flowAttr = rm.mesh.geometry.getAttribute('aFlow') as BufferAttribute | undefined;
      let dirty = false;
      for (const vis of rm.visuals) {
        const l = state.links[vis.id];
        const f = l ? l.flow : 0;
        if (Math.abs(f - vis.flow) > 0.02 && flowAttr) {
          const v = Math.min(1, f / 2);
          for (let i = vis.vStart; i < vis.vStart + vis.vCount; i++) flowAttr.setX(i, v);
          dirty = true;
        }
        vis.flow = f;
      }
      if (dirty && flowAttr) flowAttr.needsUpdate = true;
    }
    this.lastState = state;
    this.recolourPackets();
  }

  private readonly pendingPulse = new Set<string>();

  private packetCount(flow: number): number {
    if (flow <= 1e-4) return 0;
    return Math.max(1, Math.min(PACKETS_PER_LINK, Math.ceil((flow / 2) * PACKETS_PER_LINK)));
  }

  /** Sampled curves for aim picking (read-only). */
  linkSamples(): readonly { id: string; samples: Float32Array }[] {
    return this.visuals;
  }

  /** Reset for a new session (no pulses for the starting network). */
  reset(): void {
    this.firstSync = true;
    for (const rm of this.regionMeshes.values()) rm.signature = '\u0000';
    this.knownLinks.clear();
    this.pulses = [];
  }

  /** Per-frame packet motion along the sampled curves; writes matrices directly (no allocation). */
  animate(seconds: number, dt: number, reducedMotion: boolean): void {
    const arr = this.matrixArray;
    let n = 0;
    for (const vis of this.visuals) {
      const k = this.packetCount(vis.flow);
      if (k === 0 || !this.shown(vis)) continue;
      const speed = 1.0 + vis.flow * 0.8;
      const base = reducedMotion ? 0 : (seconds * speed) / Math.max(0.5, vis.length);
      for (let j = 0; j < k && n < MAX_PACKETS; j++) {
        const u = (base + vis.phase + j / k) % 1;
        const f = u * SAMPLES;
        const i0 = Math.floor(f);
        const t = f - i0;
        const s = vis.samples;
        const a = i0 * 3;
        const b = Math.min(SAMPLES, i0 + 1) * 3;
        const o = n * 16;
        arr[o] = 1; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0;
        arr[o + 4] = 0; arr[o + 5] = 1; arr[o + 6] = 0; arr[o + 7] = 0;
        arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = 1; arr[o + 11] = 0;
        arr[o + 12] = (s[a] ?? 0) + ((s[b] ?? 0) - (s[a] ?? 0)) * t;
        arr[o + 13] = (s[a + 1] ?? 0) + ((s[b + 1] ?? 0) - (s[a + 1] ?? 0)) * t;
        arr[o + 14] = (s[a + 2] ?? 0) + ((s[b + 2] ?? 0) - (s[a + 2] ?? 0)) * t;
        arr[o + 15] = 1;
        n++;
      }
    }
    if (this.packets.count !== n) this.packets.count = n;
    if (n > 0) this.packets.instanceMatrix.needsUpdate = true;
    // First-connection pulse.
    const p = this.pulses[0];
    if (p) {
      p.t += dt / 1.4;
      const u = Math.min(1, p.t);
      const f = u * SAMPLES;
      const i0 = Math.min(SAMPLES, Math.floor(f));
      this.pulseMesh.position.set(p.samples[i0 * 3] ?? 0, p.samples[i0 * 3 + 1] ?? 0, p.samples[i0 * 3 + 2] ?? 0);
      this.pulseMesh.visible = true;
      this.pulseMat.opacity = 0.9 * (1 - u * 0.5);
      if (p.t >= 1) this.pulses.shift();
    } else if (this.pulseMesh.visible) {
      this.pulseMesh.visible = false;
    }
  }

  dispose(): void {
    for (const rm of this.regionMeshes.values()) {
      rm.mesh.geometry.dispose();
      this.scene.remove(rm.mesh);
    }
    this.regionMeshes.clear();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.packets.geometry.dispose();
    (this.packets.material as MeshBasicMaterial).dispose();
    this.packets.dispose();
    this.pulseMesh.geometry.dispose();
    this.pulseMat.dispose();
    this.scene.remove(this.mesh, this.packets, this.pulseMesh);
  }
}

