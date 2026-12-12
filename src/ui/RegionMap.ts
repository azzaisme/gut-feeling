/**
 * Regional map (M, spec §13.1): unlocked regions and routes, collector sites, local host supply
 * (§7.3 "disclose each region's local supply in the map"), regional health components with the
 * recovery trend, storage status and pathogen patches, plus the player's position. Inline SVG,
 * colour plus text/hatching so nothing relies on colour alone. Fast travel, overlay filters,
 * zoom/pan (wheel, drag, buttons, +/− keys) and a free waypoint (click empty map) — M5.
 */
import { HOST } from '../data/balance';
import { EVENTS } from '../data/events';
import { MACHINES } from '../data/machines';
import { REGIONS } from '../data/regions';
import { GAS_POCKETS, INFLOW_SITES, OUTLET_SOCKETS, REGION_MAP, TRAVEL_NODES } from '../data/world';
import { DISTAL } from '../data/distal';
import { PATHOGENS } from '../data/balance';
import { previewOrder } from '../sim/Immunity';
import { travelProblem } from '../sim/Commands';
import { PATCH_KIND_NAME } from './Inspector';
import { topBottlenecks } from '../sim/Diagnostics';
import { quietSupply, seepsIn, intakeSites } from '../sim/HostDirector';
import { globalHealth, storedIn } from '../sim/Progression';
import { REGION_IDS, type RegionId } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { button, el } from './dom';

export interface RegionMapCallbacks {
  onClose(): void;
  /** With a beacon selected: send an immune order at a patch (spec §9.2 “choose a marked patch in map”). */
  onTarget?(beaconId: string, patchId: string): void;
  /** Fast travel to a discovered node (spec §5). */
  onTravel?(nodeId: string): void;
  /** Accept the director-assisted emergency dispatch (safety net). */
  onAcceptEmergency?(): void;
  /** Set a waypoint beacon at a world position (bottleneck list, spec §10). */
  onWaypoint?(position: [number, number, number], label: string): void;
}

const NS = 'http://www.w3.org/2000/svg';

/** Overlay filters (spec §13.1 "filter overlays"). */
export type MapLayer = 'structures' | 'storage' | 'patches' | 'defence' | 'bottlenecks' | 'nodes' | 'sites';
export const MAP_LAYERS: readonly { id: MapLayer; label: string }[] = [
  { id: 'structures', label: 'Structures' },
  { id: 'storage', label: 'Storage' },
  { id: 'patches', label: 'Pathogens' },
  { id: 'defence', label: 'Defence reach' },
  { id: 'bottlenecks', label: 'Bottlenecks' },
  { id: 'nodes', label: 'Landing nodes' },
  { id: 'sites', label: 'Collector sites & pools' },
];

/** Full map extent in world x/z (niche … Waste Outlet). */
const EXTENT = { minX: -30, minZ: -32, w: 190, h: 150 } as const;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, ...children: (Node | string)[]): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  for (const c of children) n.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return n;
}

export class RegionMap {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;

  constructor(parent: HTMLElement, private readonly cb: RegionMapCallbacks) {
    this.body = el('div', { class: 'map-body' });
    this.root = el(
      'section',
      { class: 'side-panel region-map', id: 'region-map', 'aria-label': 'Regional map' },
      el('header', { class: 'side-head' }, el('h2', {}, 'Regional map'), button('Close (M)', () => this.cb.onClose(), { id: 'btn-map-close' })),
      this.body,
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** View: zoom factor (1 = whole world) and centre in world x/z. */
  zoom = 1;
  center: [number, number] = [EXTENT.minX + EXTENT.w / 2, EXTENT.minZ + EXTENT.h / 2];
  readonly layers = new Set<MapLayer>(MAP_LAYERS.map((l) => l.id));
  /** Free waypoint set by clicking empty map (world x/z), shown as a flag. */
  waypoint: [number, number] | null = null;
  private last: { s: Readonly<WorldState>; player: [number, number]; yaw: number } | null = null;
  private drag: { x: number; y: number; cx: number; cz: number; moved: boolean } | null = null;

  /** Zoom by a factor around a world point (keeps that point under the cursor). */
  zoomBy(k: number, about?: [number, number]): void {
    const z = Math.max(1, Math.min(6, this.zoom * k));
    if (about) {
      const f = this.zoom / z;
      this.center = [about[0] + (this.center[0] - about[0]) * f, about[1] + (this.center[1] - about[1]) * f];
    }
    this.zoom = z;
    this.clampCenter();
    this.rerender();
  }

  resetView(): void {
    this.zoom = 1;
    this.center = [EXTENT.minX + EXTENT.w / 2, EXTENT.minZ + EXTENT.h / 2];
    this.rerender();
  }

  pan(dx: number, dz: number): void {
    this.center = [this.center[0] + dx, this.center[1] + dz];
    this.clampCenter();
    this.rerender();
  }

  private clampCenter(): void {
    const w = EXTENT.w / this.zoom / 2;
    const h = EXTENT.h / this.zoom / 2;
    this.center = [Math.max(EXTENT.minX + w, Math.min(EXTENT.minX + EXTENT.w - w, this.center[0])), Math.max(EXTENT.minZ + h, Math.min(EXTENT.minZ + EXTENT.h - h, this.center[1]))];
  }

  private rerender(): void {
    if (this.last && this.isOpen) this.render(this.last.s, this.last.player, this.last.yaw);
  }

  /** Keyboard alternatives for map actions (spec §13.3): + / − zoom, arrows pan, 0 resets. */
  handleKey(code: string): boolean {
    const step = 20 / this.zoom;
    if (code === 'Equal' || code === 'NumpadAdd') this.zoomBy(1.5);
    else if (code === 'Minus' || code === 'NumpadSubtract') this.zoomBy(1 / 1.5);
    else if (code === 'Digit0' || code === 'Numpad0') this.resetView();
    else if (code === 'ArrowLeft') this.pan(-step, 0);
    else if (code === 'ArrowRight') this.pan(step, 0);
    else if (code === 'ArrowUp') this.pan(0, -step);
    else if (code === 'ArrowDown') this.pan(0, step);
    else return false;
    return true;
  }

  /** Beacon selected for map targeting (opened from the inspector or with a beacon in reach). */
  targetBeacon: string | null = null;

  open(state: Readonly<WorldState>, player: [number, number], yaw: number, targetBeacon: string | null = null): void {
    this.root.hidden = false;
    this.targetBeacon = targetBeacon;
    this.render(state, player, yaw);
    this.root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }

  render(s: Readonly<WorldState>, player: [number, number], yaw: number): void {
    const st = s as WorldState;
    this.last = { s, player, yaw };
    const L = this.layers;
    // World x −30…160, z −32…118 → SVG (niche, villus, basin, the distal colon and the Waste Outlet),
    // shown through the current zoom/pan window.
    const w = EXTENT.w / this.zoom;
    const h = EXTENT.h / this.zoom;
    const minX = this.center[0] - w / 2;
    const minZ = this.center[1] - h / 2;
    const root = svg('svg', { viewBox: `${minX} ${minZ} ${w} ${h}`, class: 'map-svg', role: 'img', 'aria-label': 'Map of the regions', id: 'map-svg', 'data-zoom': this.zoom.toFixed(2), style: `--map-zoom:${this.zoom}` });
    const toWorld = (ev: MouseEvent): [number, number] => {
      const r = root.getBoundingClientRect();
      return [minX + ((ev.clientX - r.left) / Math.max(1, r.width)) * w, minZ + ((ev.clientY - r.top) / Math.max(1, r.height)) * h];
    };
    root.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      this.zoomBy(ev.deltaY < 0 ? 1.25 : 0.8, toWorld(ev));
    }, { passive: false });
    root.addEventListener('pointerdown', (ev) => {
      this.drag = { x: ev.clientX, y: ev.clientY, cx: this.center[0], cz: this.center[1], moved: false };
    });
    root.addEventListener('pointermove', (ev) => {
      const d = this.drag;
      if (!d || (ev.buttons & 1) === 0) return;
      const r = root.getBoundingClientRect();
      const dx = ((ev.clientX - d.x) / Math.max(1, r.width)) * w;
      const dz = ((ev.clientY - d.y) / Math.max(1, r.height)) * h;
      if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 4) d.moved = true;
      if (!d.moved) return;
      this.center = [d.cx - dx, d.cz - dz];
      this.clampCenter();
      root.setAttribute('viewBox', `${this.center[0] - w / 2} ${this.center[1] - h / 2} ${w} ${h}`);
    });
    root.addEventListener('pointerup', (ev) => {
      const d = this.drag;
      this.drag = null;
      if (d?.moved) {
        this.rerender();
        return;
      }
      // A click on empty map (not on a patch / button) drops a free waypoint there.
      const t = ev.target as Element | null;
      if (t && t.closest('[data-patch]')) return;
      const [x, z] = toWorld(ev);
      this.waypoint = [x, z];
      this.cb.onWaypoint?.([x, 1, z], 'Map waypoint');
      this.rerender();
    });
    root.append(
      svg(
        'defs',
        {},
        svg('pattern', { id: 'hatch', width: 4, height: 4, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('line', { x1: 0, y1: 0, x2: 0, y2: 4, stroke: '#9a7a8a', 'stroke-width': 1.2 })),
        // Hatched danger fill for pathogen patches (spec §9.3: hatched danger + orange spore icon).
        svg('pattern', { id: 'danger', width: 1.6, height: 1.6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-45)' }, svg('rect', { width: 1.6, height: 1.6, fill: 'rgba(120,40,30,0.35)' }), svg('line', { x1: 0, y1: 0, x2: 0, y2: 1.6, stroke: '#ff8a3a', 'stroke-width': 0.6 })),
      ),
    );
    // Routes between regions (open = solid, sealed = dashed).
    const route = (x1: number, x2: number, open: boolean) => root.append(svg('line', { x1, y1: 0, x2, y2: 0, stroke: open ? '#ffd2a0' : '#7a5a6a', 'stroke-width': 5, 'stroke-dasharray': open ? '0' : '3 2', 'stroke-linecap': 'round' }));
    route(REGION_MAP.niche.radius - 1, REGION_MAP.villus.center[0] - REGION_MAP.villus.radius + 1, s.progress.openGates.includes('niche-outlet'));
    route(REGION_MAP.villus.center[0] + REGION_MAP.villus.radius - 1, REGION_MAP.basin.center[0] - REGION_MAP.basin.radius + 1, s.progress.openGates.includes('villus-east'));
    const south = s.progress.openGates.includes('basin-south');
    root.append(svg('line', { x1: REGION_MAP.basin.center[0], y1: REGION_MAP.basin.center[1] + REGION_MAP.basin.radius - 1, x2: REGION_MAP.distal.center[0], y2: REGION_MAP.distal.center[1] - REGION_MAP.distal.radius + 1, stroke: south ? '#ffd2a0' : '#7a5a6a', 'stroke-width': 5, 'stroke-dasharray': south ? '0' : '3 2', 'stroke-linecap': 'round' }));
    // The Waste Outlet alcove beyond the distal colon's south mouth.
    if (s.regions.distal.unlocked) {
      const o = DISTAL.outlet;
      root.append(svg('line', { x1: o.center[0], y1: DISTAL.center[2] + DISTAL.radius - 1, x2: o.center[0], y2: o.center[2] - o.radius + 1, stroke: '#ffd2a0', 'stroke-width': 4, 'stroke-linecap': 'round' }));
      root.append(svg('circle', { cx: o.center[0], cy: o.center[2], r: o.radius, fill: '#4e3a3a', stroke: '#c8a08a', 'stroke-width': 0.6 }));
      root.append(svg('text', { x: o.center[0], y: o.center[2] + o.radius + 4, 'text-anchor': 'middle', class: 'map-label' }, 'Waste Outlet · Point of No Return'));
      root.append(svg('text', { x: o.drain[0], y: o.drain[2] + 1.2, 'text-anchor': 'middle', class: 'map-label' }, '⇣ drain'));
      for (const os of OUTLET_SOCKETS) if (s.regions[os.region].unlocked) root.append(svg('rect', { x: os.position[0] - 0.9, y: os.position[2] - 0.9, width: 1.8, height: 1.8, fill: 'none', stroke: '#c8a08a', 'stroke-width': 0.5, 'data-outlet': os.id }));
    }
    for (const id of REGION_IDS) {
      const m = REGION_MAP[id];
      const r = s.regions[id];
      const fill = r.unlocked ? `hsl(${Math.round(10 + r.recovery * 1.1)}, 55%, ${28 + r.recovery * 0.18}%)` : 'url(#hatch)';
      root.append(svg('circle', { cx: m.center[0], cy: m.center[1], r: m.radius, fill, stroke: r.unlocked ? '#ffe0c8' : '#7a5a6a', 'stroke-width': 0.8, 'data-region': id }));
      root.append(svg('text', { x: m.center[0], y: m.center[1] - m.radius + 6, 'text-anchor': 'middle', class: 'map-label' }, r.unlocked ? `${m.name} · R ${Math.round(r.recovery)}` : `${m.name} (locked)`));
    }
    // Collector sites (diamond: built collector, ring: empty site).
    for (const site of L.has('sites') ? INFLOW_SITES : []) {
      if (!s.regions[site.region].unlocked) continue;
      const built = Object.values(s.machines).some((m) => MACHINES[m.defId]?.hostIntake && Math.hypot(m.position[0] - site.position[0], m.position[2] - site.position[2]) < 0.1);
      const [x, , z] = site.position;
      root.append(built ? svg('rect', { x: x - 1.6, y: z - 1.6, width: 3.2, height: 3.2, transform: `rotate(45 ${x} ${z})`, fill: '#ffd27a', 'data-site': site.id }) : svg('circle', { cx: x, cy: z, r: 1.8, fill: 'none', stroke: '#ffd27a', 'stroke-width': 0.7, 'data-site': site.id }));
    }
    // Structures as small dots; storage drawn larger with its fill fraction.
    for (const m of Object.values(s.machines)) {
      if (m.fixed) continue;
      const def = MACHINES[m.defId];
      if (!def) continue;
      if (def.storage) {
        if (!L.has('storage')) continue;
        // Storage: square with a fill bar proportional to what it holds (status at a glance).
        const cap = def.pools[0]!.capacity * (m.capScale ?? 1);
        const frac = Math.min(1, (m.buffers[def.pools[0]!.id] ?? 0) / cap);
        const sz = def.id === 'reserveVault' ? 2.4 : 1.6;
        root.append(svg('rect', { x: m.position[0] - sz / 2, y: m.position[2] - sz / 2, width: sz, height: sz, fill: 'none', stroke: '#7fd8ff', 'stroke-width': 0.35, 'data-storage': m.id }));
        root.append(svg('rect', { x: m.position[0] - sz / 2, y: m.position[2] + sz / 2 - sz * frac, width: sz, height: sz * frac, fill: '#7fd8ff', opacity: 0.8 }));
        continue;
      }
      if (!L.has('structures')) continue;
      const colour = m.colony ? '#9dff8a' : def.regulator ? '#e8c8ff' : '#f2c0b0';
      root.append(svg('circle', { cx: m.position[0], cy: m.position[2], r: 0.7, fill: colour, opacity: 0.9 }));
    }
    // Gas-vent pockets (bubble pools): teal rings.
    for (const pk of L.has('sites') ? GAS_POCKETS : []) {
      if (!s.regions[pk.region].unlocked) continue;
      root.append(svg('circle', { cx: pk.position[0], cy: pk.position[2], r: 1.4, fill: 'none', stroke: '#7dffc8', 'stroke-width': 0.6, 'data-pocket': pk.id }));
    }
    // Defensive colonies' reach (10 m) — where patches are being crowded out.
    for (const m of Object.values(s.machines)) {
      if (!L.has('defence') || m.colony?.guild !== 'defensive' || !s.regions[m.region].unlocked) continue;
      root.append(svg('circle', { cx: m.position[0], cy: m.position[2], r: PATHOGENS.defenceRadius, fill: 'none', stroke: '#b8f0a0', 'stroke-width': 0.4, 'stroke-dasharray': '1.5 1' }));
    }
    // Pathogen patches: hatched danger discs sized by strength, orange spore icon; clickable to
    // target with a selected beacon (spec §9.2/§9.3).
    const beacon = this.targetBeacon ? s.machines[this.targetBeacon] : undefined;
    for (const p of s.patches) {
      if (!s.regions[p.region].unlocked || (!L.has('patches') && !beacon)) continue;
      const r = 1.2 + Math.sqrt(p.strength) * 0.35;
      const g = svg('g', { class: beacon ? 'map-patch-btn' : '', 'data-patch': p.id, role: beacon ? 'button' : 'img', 'aria-label': `${PATCH_KIND_NAME[p.kind]} strength ${Math.round(p.strength)}` });
      g.append(svg('circle', { cx: p.position[0], cy: p.position[2], r, fill: 'url(#danger)', stroke: p.coated > 0 ? '#f2ecff' : '#ff8a3a', 'stroke-width': p.coated > 0 ? 0.6 : 0.35 }));
      g.append(svg('text', { x: p.position[0], y: p.position[2] + 1.2, 'text-anchor': 'middle', class: 'map-patch' }, '✹'));
      if (beacon) g.addEventListener('click', () => this.cb.onTarget?.(beacon.id, p.id));
      root.append(g);
    }
    // Active immune orders: the path the cells take.
    for (const o of s.immune.orders) root.append(svg('polyline', { points: o.path.map((q) => `${q[0]},${q[2]}`).join(' '), fill: 'none', stroke: '#fff4e0', 'stroke-width': 0.6, 'stroke-dasharray': '1 0.8' }));
    // Fast-travel nodes (discovered: filled; undiscovered in open regions: hollow).
    for (const n of L.has('nodes') ? TRAVEL_NODES : []) {
      if (!s.regions[n.region].unlocked) continue;
      const found = s.progress.discoveredNodes.includes(n.id);
      root.append(svg('circle', { cx: n.position[0], cy: n.position[2], r: 1.5, fill: found ? '#9fe8ff' : 'none', stroke: '#9fe8ff', 'stroke-width': 0.5, 'data-node': n.id }));
    }
    // Final-test neural console (Stage 6): its readiness lives at the console in the Waste Outlet.
    if (s.progress.openGates.includes('outlet-console')) {
      const c = DISTAL.outlet.center;
      const ready = s.progress.openGates.includes('final-console');
      root.append(svg('text', { x: c[0] + 5.5, y: c[2] - 2, 'text-anchor': 'middle', class: 'map-label', 'data-console': ready ? 'awake' : 'waking' }, ready ? '✦ final-test console' : '✧ console (waking)'));
    }
    if (this.waypoint) {
      const [wx, wz] = this.waypoint;
      root.append(svg('path', { d: `M ${wx} ${wz} l 0 -4 l 2.6 1 l -2.6 1`, fill: '#ffe066', stroke: '#2a1018', 'stroke-width': 0.3, id: 'map-waypoint' }));
    }
    // Player arrow.
    const [px, pz] = player;
    const ang = (-yaw * 180) / Math.PI;
    root.append(svg('path', { d: 'M 0 -3 L 2 2 L 0 1 L -2 2 Z', transform: `translate(${px} ${pz}) rotate(${ang})`, fill: '#ffffff', stroke: '#2a1018', 'stroke-width': 0.4, id: 'map-player' }));

    // Region table: health components, trend, local supply, storage.
    const q = quietSupply(s.stage);
    const table = el('table', { class: 'map-table', id: 'map-table' });
    table.append(el('tr', {}, ...['Region', 'R', 'H', 'N', 'B', 'P', 'G', 'Local supply (quiet)', 'Storage'].map((h) => el('th', {}, h))));
    for (const id of REGION_IDS) {
      const r = s.regions[id];
      if (!r.unlocked) continue;
      const arrow = r.recovery > r.recoveryTrend + 0.3 ? '▲' : r.recovery < r.recoveryTrend - 0.3 ? '▼' : '▶';
      const hasSite = INFLOW_SITES.some((x) => x.region === id);
      const seeps = seepsIn(st, id as RegionId).length;
      const collectors = intakeSites(st, id as RegionId).length;
      const supply = !hasSite
        ? '—'
        : `${q.food.toFixed(2)} food + ${(q.water - (seeps ? HOST.seepWater : 0)).toFixed(2)} water/s at the collector${collectors ? '' : ' (no collector yet: not received)'}${seeps ? ` · seep ${HOST.seepWater.toFixed(2)} water/s` : ''}`;
      let stored = 0;
      let cap = 0;
      for (const m of Object.values(s.machines)) {
        const def = MACHINES[m.defId];
        if (m.region !== id || !def?.reserve) continue;
        stored += m.buffers[def.reserve.pool] ?? 0;
        cap += (def.pools.find((p) => p.id === def.reserve!.pool)?.capacity ?? 0) * (m.capScale ?? 1);
      }
      table.append(
        el(
          'tr',
          { 'data-region': id },
          el('td', {}, REGIONS[id].name),
          el('td', {}, `${Math.round(r.recovery)} ${arrow}`),
          ...[r.hydration, r.nutrients, r.barrier, r.pathogen, r.pressure].map((v) => el('td', {}, String(Math.round(v)))),
          el('td', {}, supply),
          el('td', {}, cap ? `${stored.toFixed(0)} / ${cap}` : '—'),
        ),
      );
    }
    const ev = s.host.event;
    const evText = ev ? `${EVENTS[ev.id]?.name ?? ev.id} (${ev.phase}): ${EVENTS[ev.id]?.description ?? ''}` : 'No host event right now.';
    // Diagnostics map: top five bottlenecks by time blocked, click to set a waypoint (spec §10).
    const bn = topBottlenecks(st);
    for (const b of L.has('bottlenecks') ? bn : []) {
      const m = s.machines[b.machineId];
      if (m) root.append(svg('circle', { cx: m.position[0], cy: m.position[2], r: 2.2, fill: 'none', stroke: b.blockedNow ? '#ff6a5a' : '#ffd27a', 'stroke-width': 0.7, 'data-bottleneck': b.machineId }));
    }
    const list = el('ol', { class: 'log-list', id: 'map-bottlenecks' });
    for (const b of bn) {
      const m = s.machines[b.machineId];
      const go = button('Waypoint', () => m && this.cb.onWaypoint?.([m.position[0], m.position[1] + 1, m.position[2]], b.name), { class: 'btn btn-mini' });
      list.append(el('li', {}, `${b.name} — ${REGIONS[b.region].name} · blocked ${Math.round(b.blockedSeconds)} s · ${b.now} `, go));
    }
    if (bn.length === 0) list.append(el('li', {}, 'Nothing has been blocked yet.'));
    // Immune targeting list (with a beacon selected) and fast travel.
    const targeting = el('div', { id: 'map-targeting' });
    if (beacon) {
      targeting.append(el('h3', {}, `Immune support from ${MACHINES[beacon.defId]?.name ?? 'beacon'} — click a ✹ patch or pick below`));
      const tl = el('ul', { class: 'insp-targets' });
      for (const p of s.patches.filter((x) => s.regions[x.region].unlocked).sort((a, b) => b.strength - a.strength).slice(0, 10)) {
        const pv = previewOrder(st, beacon.id, p.id);
        const b = button(pv.ok ? 'Send' : 'Unavailable', () => this.cb.onTarget?.(beacon.id, p.id), { class: 'btn btn-mini', 'data-patch': p.id, title: pv.reason });
        if (!pv.ok) b.setAttribute('aria-disabled', 'true');
        tl.append(el('li', {}, el('span', {}, `✹ ${PATCH_KIND_NAME[p.kind]} · ${REGIONS[p.region].name} · ${Math.round(p.strength)} — ${pv.reason}`), b));
      }
      targeting.append(tl);
    }
    if (s.immune.offer) {
      const off = s.immune.offer;
      targeting.append(el('p', { class: 'hud-emergency-inline' }, `Safety net: the director offers a free, weaker emergency dispatch (−15 on one patch) in the ${REGIONS[off.region].name}. `, button('Accept emergency dispatch', () => this.cb.onAcceptEmergency?.(), { class: 'btn btn-mini', id: 'btn-map-emergency' })));
    }
    const travel = el('ul', { class: 'insp-targets', id: 'map-travel' });
    for (const n of TRAVEL_NODES) {
      if (!s.regions[n.region].unlocked) continue;
      const why = travelProblem(st, n.id);
      const b = button(why ? 'Not yet' : 'Travel', () => this.cb.onTravel?.(n.id), { class: 'btn btn-mini', 'data-node': n.id, title: why ?? `Fast travel to ${n.label}` });
      if (why) b.setAttribute('aria-disabled', 'true');
      travel.append(el('li', {}, el('span', {}, `${n.label}${why ? ` — ${why}` : ''}`), b));
    }
    // View controls and overlay filters.
    const controls = el(
      'div',
      { class: 'menu-row map-controls' },
      button('＋', () => this.zoomBy(1.5), { class: 'btn btn-mini', id: 'btn-map-zoom-in', title: 'Zoom in (+)' }),
      button('−', () => this.zoomBy(1 / 1.5), { class: 'btn btn-mini', id: 'btn-map-zoom-out', title: 'Zoom out (−)' }),
      button('Whole world', () => this.resetView(), { class: 'btn btn-mini', id: 'btn-map-reset', title: 'Reset view (0)' }),
      ...(this.waypoint ? [button('Clear waypoint', () => {
        this.waypoint = null;
        this.cb.onWaypoint?.(null as unknown as [number, number, number], '');
        this.rerender();
      }, { class: 'btn btn-mini', id: 'btn-map-clear-waypoint' })] : []),
    );
    const filters = el('div', { class: 'map-filters', id: 'map-filters' });
    for (const layer of MAP_LAYERS) {
      const box = el('input', { type: 'checkbox', 'data-layer': layer.id });
      box.checked = L.has(layer.id);
      box.addEventListener('change', () => {
        if (box.checked) L.add(layer.id);
        else L.delete(layer.id);
        this.rerender();
      });
      filters.append(el('label', { class: 'map-filter' }, box, ` ${layer.label}`));
    }
    const storage = el('p', { class: 'fineprint', id: 'map-storage' }, `In storage (vacuoles + vaults): 💧 ${storedIn(s, 'water').toFixed(0)} water · ✺ ${storedIn(s, 'mixed').toFixed(0)} mixed nutrient. Wheel or +/− to zoom, drag or arrows to pan, click empty map for a waypoint.`);
    this.body.replaceChildren(
      controls,
      filters,
      root,
      storage,
      targeting,
      el('h3', {}, 'Fast travel (landing nodes found on foot)'),
      travel,
      el('p', { class: 'fineprint' }, `Global health ${Math.round(globalHealth(s))} (mean recovery of open regions). Diamonds: collectors · rings: empty collector sites · teal rings: bubble pools (gas-vent pockets) · ✹ hatched orange discs: pathogen patches (size = strength, pearl rim = mucus-coated) · dashed green rings: defensive colony reach · blue dots: landing nodes · circled: bottlenecks · hatched grey: locked. Recovery R ▲ rising ▼ falling.`),
      table,
      el('h3', {}, 'Top bottlenecks (time blocked)'),
      list,
      el('p', { class: 'fineprint', id: 'map-event' }, evText),
    );
  }
}
