/**
 * Regional map (M, spec §13.1): unlocked regions and routes, collector sites, local host supply
 * (§7.3 "disclose each region's local supply in the map"), regional health components with the
 * recovery trend, storage status and pathogen patches, plus the player's position. Inline SVG,
 * colour plus text/hatching so nothing relies on colour alone. Grows in later milestones
 * (fast travel, overlays, waypoints).
 */
import { HOST } from '../data/balance';
import { EVENTS } from '../data/events';
import { MACHINES } from '../data/machines';
import { REGIONS } from '../data/regions';
import { GAS_POCKETS, INFLOW_SITES, REGION_MAP } from '../data/world';
import { topBottlenecks } from '../sim/Diagnostics';
import { quietSupply, seepsIn, intakeSites } from '../sim/HostDirector';
import { globalHealth } from '../sim/Progression';
import { REGION_IDS, type RegionId } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { button, el } from './dom';

export interface RegionMapCallbacks {
  onClose(): void;
  /** Set a waypoint beacon at a world position (bottleneck list, spec §10). */
  onWaypoint?(position: [number, number, number], label: string): void;
}

const NS = 'http://www.w3.org/2000/svg';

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

  open(state: Readonly<WorldState>, player: [number, number], yaw: number): void {
    this.root.hidden = false;
    this.render(state, player, yaw);
    this.root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }

  render(s: Readonly<WorldState>, player: [number, number], yaw: number): void {
    const st = s as WorldState;
    // World x −30…160, z −32…88 → SVG (niche, villus, basin and the distal colon to the south).
    const minX = -30, minZ = -32, w = 190, h = 120;
    const root = svg('svg', { viewBox: `${minX} ${minZ} ${w} ${h}`, class: 'map-svg', role: 'img', 'aria-label': 'Map of the regions' });
    root.append(
      svg('defs', {}, svg('pattern', { id: 'hatch', width: 4, height: 4, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('line', { x1: 0, y1: 0, x2: 0, y2: 4, stroke: '#9a7a8a', 'stroke-width': 1.2 }))),
    );
    // Routes between regions (open = solid, sealed = dashed).
    const route = (x1: number, x2: number, open: boolean) => root.append(svg('line', { x1, y1: 0, x2, y2: 0, stroke: open ? '#ffd2a0' : '#7a5a6a', 'stroke-width': 5, 'stroke-dasharray': open ? '0' : '3 2', 'stroke-linecap': 'round' }));
    route(REGION_MAP.niche.radius - 1, REGION_MAP.villus.center[0] - REGION_MAP.villus.radius + 1, s.progress.openGates.includes('niche-outlet'));
    route(REGION_MAP.villus.center[0] + REGION_MAP.villus.radius - 1, REGION_MAP.basin.center[0] - REGION_MAP.basin.radius + 1, s.progress.openGates.includes('villus-east'));
    const south = s.progress.openGates.includes('basin-south');
    root.append(svg('line', { x1: REGION_MAP.basin.center[0], y1: REGION_MAP.basin.center[1] + REGION_MAP.basin.radius - 1, x2: REGION_MAP.distal.center[0], y2: REGION_MAP.distal.center[1] - REGION_MAP.distal.radius + 1, stroke: south ? '#ffd2a0' : '#7a5a6a', 'stroke-width': 5, 'stroke-dasharray': south ? '0' : '3 2', 'stroke-linecap': 'round' }));
    for (const id of REGION_IDS) {
      const m = REGION_MAP[id];
      const r = s.regions[id];
      const fill = r.unlocked ? `hsl(${Math.round(10 + r.recovery * 1.1)}, 55%, ${28 + r.recovery * 0.18}%)` : 'url(#hatch)';
      root.append(svg('circle', { cx: m.center[0], cy: m.center[1], r: m.radius, fill, stroke: r.unlocked ? '#ffe0c8' : '#7a5a6a', 'stroke-width': 0.8, 'data-region': id }));
      root.append(svg('text', { x: m.center[0], y: m.center[1] - m.radius + 6, 'text-anchor': 'middle', class: 'map-label' }, r.unlocked ? `${m.name} · R ${Math.round(r.recovery)}` : `${m.name} (locked)`));
    }
    // Collector sites (diamond: built collector, ring: empty site).
    for (const site of INFLOW_SITES) {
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
      const colour = m.colony ? '#9dff8a' : def.reserve ? '#7fd8ff' : '#f2c0b0';
      root.append(svg('circle', { cx: m.position[0], cy: m.position[2], r: def.reserve ? 1.1 : 0.7, fill: colour, opacity: 0.9 }));
    }
    // Gas-vent pockets (bubble pools): teal rings.
    for (const pk of GAS_POCKETS) {
      if (!s.regions[pk.region].unlocked) continue;
      root.append(svg('circle', { cx: pk.position[0], cy: pk.position[2], r: 1.4, fill: 'none', stroke: '#7dffc8', 'stroke-width': 0.6, 'data-pocket': pk.id }));
    }
    for (const p of s.patches) {
      if (!s.regions[p.region].unlocked) continue;
      root.append(svg('text', { x: p.position[0], y: p.position[2] + 1.2, 'text-anchor': 'middle', class: 'map-patch' }, '✹'));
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
        cap += def.pools.find((p) => p.id === def.reserve!.pool)?.capacity ?? 0;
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
    for (const b of bn) {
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
    this.body.replaceChildren(
      root,
      el('p', { class: 'fineprint' }, `Global health ${Math.round(globalHealth(s))} (mean recovery of open regions). Diamonds: collectors · rings: empty collector sites · teal rings: bubble pools (gas-vent pockets) · ✹ pathogen patches · circled: bottlenecks · hatched: locked. Recovery R ▲ rising ▼ falling.`),
      table,
      el('h3', {}, 'Top bottlenecks (time blocked)'),
      list,
      el('p', { class: 'fineprint', id: 'map-event' }, evText),
    );
  }
}
