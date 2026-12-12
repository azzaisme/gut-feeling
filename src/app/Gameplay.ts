/**
 * Per-session gameplay glue: tool modes (build / link / demolish), hotbar, aim, prompts, guided
 * highlights, command feedback and view syncing. UI and tools only *request* commands; the
 * simulation validates and applies them at the next tick (or at a paused transaction boundary).
 */
import { FINALE } from '../data/finale';
import { Vector3 } from 'three';
import { MACHINES, STAGE1_HOTBAR, STAGE_HOTBAR_ADDITIONS, STAGE_HOTBAR_LAYOUT } from '../data/machines';
import { GAS_POCKETS, regionAtPoint } from '../data/world';
import { BASIN } from '../data/basin';
import { ECONOMY } from '../data/balance';
import { snap } from '../player/BuildTool';
import { planBlueprint, settingsPatchFor, type ConfigPatch } from '../sim/Commands';
import { diagnoseRegion, topBottlenecks } from '../sim/Diagnostics';
import type { BasinView } from '../render/BasinScene';
import type { DistalView } from '../render/DistalScene';
import type { PathogenViews } from '../render/PathogenViews';
import { DISTAL } from '../data/distal';
import { REGIONS } from '../data/regions';
import { ECONOMY as ECO } from '../data/balance';
import { ACID_ZONES, TRAVEL_NODES, inAcidZone } from '../data/world';
import { acidFlooded } from '../sim/Environment';
import { suitabilityOf } from '../sim/Entities';
import { RESOURCES } from '../data/resources';
import { NICHE } from '../data/niche';
import { VILLUS } from '../data/villus';
import { BuildTool } from '../player/BuildTool';
import { resolveAim, type Aim } from '../player/Interactor';
import { SLOT_KEYS, type Input } from '../player/Input';
import { LinkTool, portLabel } from '../player/LinkTool';
import type { PlayerController } from '../player/Controller';
import type { MachineViews } from '../render/MachineViews';
import type { MembraneViews } from '../render/MembraneViews';
import type { NicheView } from '../render/NicheScene';
import type { VillusView } from '../render/VillusScene';
import type { ToolViews } from '../render/ToolViews';
import type { GameCommand } from '../sim/Commands';
import { demolishPreview } from '../sim/Commands';
import { getDef, portDef, portWorld } from '../sim/Pools';
import { currentGuideStep } from '../sim/Progression';
import type { CommandResult, Simulation } from '../sim/Simulation';
import type { Vec3 } from '../sim/types';
import type { Hud } from '../ui/Hud';
import { compactSummary } from '../ui/Inspector';
import { statusSentence } from '../ui/StatusText';
import type { CollisionWorld } from '../world/CollisionWorld';

export type ToolMode = 'none' | 'build' | 'link' | 'demolish' | 'blueprint';

/** Blueprint tool state: select up to 8 structures, then stamp the saved blueprint (spec §10). */
interface BlueprintTool {
  phase: 'select' | 'stamp';
  selection: string[];
  blueprintId: string | null;
  rotation: number;
  /** Cached plan for the current anchor/rotation (validation runs on a copy, not every frame). */
  planKey: string;
  plan: ReturnType<typeof planBlueprint> | null;
}

export interface GameplayDeps {
  sim: Simulation;
  controller: PlayerController;
  hud: Hud;
  machines: MachineViews;
  membranes: MembraneViews;
  tools: ToolViews;
  niche: NicheView;
  villus: VillusView;
  basin: BasinView;
  distal: DistalView;
  pathogens: PathogenViews;
  collision: CollisionWorld;
  openCatalogue(): void;
  openInspector(id: string): void;
  openJournal(): void;
  openMap(beacon?: string): void;
  openAdaptations(): void;
  /** Final-test console (spec §11.1): E at the console in the Waste Outlet. */
  openConsole(): void;
}

const _eye = new Vector3();
const _dir = new Vector3();
const _feet = new Vector3();

const COMMAND_LABEL: Record<string, string> = {
  PlaceMachine: 'Germinating',
  ConnectPorts: 'Membrane grown',
  RemoveLink: 'Link removed — Biomass refunded',
  DemolishMachine: 'Dismantled — Biomass refunded',
  Undo: 'Undone',
  SetMachineConfig: 'Settings changed',
  SendImmuneOrder: 'Immune support dispatched — white blood cells on their way',
  AcceptEmergencyDispatch: 'Emergency dispatch accepted (director-assisted safety net)',
  FastTravel: 'Travelled',
  Repair: 'Repaired',
  SaveBlueprint: 'Blueprint saved',
  ApplyBlueprint: 'Blueprint stamped — germinating',
  CancelStamp: 'Stamp cancelled — Biomass refunded',
  RenameBlueprint: 'Blueprint renamed',
  DeleteBlueprint: 'Blueprint deleted',
  SetRegulatorRule: 'Rule taught — the regulator watches it once a second',
  RemoveRegulatorRule: 'Rule removed — the valve returns to its manual setting',
  ResumeValveControl: 'Regulator control resumed',
  PurchaseAdaptation: 'Adapted',
  ResetAdaptations: 'Adaptations reset — every AP refunded',
};

export class Gameplay {
  readonly slots: (string | null)[] = [...STAGE1_HOTBAR, null, null].slice(0, 8);
  selected = -1;
  mode: ToolMode = 'none';
  readonly build = new BuildTool();
  readonly link = new LinkTool();
  pinned: string | null = null;
  aim: Aim = { kind: 'none', point: null, distance: Infinity };
  private demolishPending: { key: string; until: number } | null = null;
  private lastSyncedTick = -1;
  private hudTimer = 0;
  private realTime = 0;
  private gatesApplied = '';
  private stageSeen = 1;
  /** The player assigned a quick slot by hand (then stage layouts only fill empty slots). */
  private hotbarCustomized = false;
  /** Raised when a sealed gate opens so the app rebuilds collision (gates never relock). */
  onGatesChanged: ((open: readonly string[]) => void) | null = null;
  /** Tab diagnostics overlay (stays in-world; spec §13.1 light overlay). */
  diagnosticsOpen = false;
  /** Alt held: flow labels on nearby links (spec §10). */
  flowsHeld = false;
  /** Middle-click copy: settings + rotation applied to the next structure of the same kind (spec §10). */
  copied: { defId: string; yaw: number; settings: ConfigPatch } | null = null;
  readonly bp: BlueprintTool = { phase: 'select', selection: [], blueprintId: null, rotation: 0, planKey: '', plan: null };
  /** Waypoint set from the map (bottleneck list): the beacon points there until reached. */
  waypoint: Vec3 | null = null;
  private diagTimer = 0;
  /** Beacon last inspected or aimed at (map targeting, spec §9.2). */
  private lastBeacon: string | null = null;
  /** Acid exposure (spec §5): seconds spent in a flooded zone, and nodes already reported. */
  private acidFor = 0;
  private nodeCheck = 0;
  /** Label of an action's current key (remappable keys, spec §13.3) for prompts. */
  keyName: (a: 'interact' | 'link') => string = (a) => (a === 'interact' ? 'E' : 'F');

  constructor(readonly d: GameplayDeps) {
    d.membranes.reset();
    this.syncViews(true);
  }

  get state() {
    return this.d.sim.state;
  }

  /** Enqueue a command; when `now` the sim applies it immediately (paused panels). */
  command(c: GameCommand, now = false): readonly CommandResult[] {
    const r = this.d.sim.enqueue(c);
    if (!r.ok) {
      this.d.hud.showToast('Too many requests — try again', true, this.realTime);
      return [];
    }
    if (now) {
      const res = this.d.sim.applyPending();
      this.syncViews(true);
      this.flushResults();
      return res;
    }
    return [];
  }

  private flushResults(): void {
    for (const r of this.d.sim.drainResults()) {
      // Node discovery is silent (footChecks announces a newly found node itself).
      if (r.type === 'DiscoverNode') continue;
      if (r.ok) {
        let label = COMMAND_LABEL[r.type] ?? r.type;
        if (r.type === 'PlaceMachine' && r.entity) {
          const m = this.state.machines[r.entity];
          if (m) label = `Germinating ${MACHINES[m.defId]?.name ?? ''} — ${MACHINES[m.defId]?.maturationSeconds ?? 0}s`;
        }
        if (r.type === 'ConnectPorts' && r.entity) {
          const l = this.state.links[r.entity];
          if (l) label = `Membrane grown: ${RESOURCES[l.resource].label} · ${l.length.toFixed(1)} m · −${l.paidCost} ❀`;
        }
        this.d.hud.showToast(label, false, this.realTime);
      } else {
        this.d.hud.showToast(r.reason, true, this.realTime);
      }
    }
  }

  syncViews(force = false): void {
    const s = this.state;
    if (!force && s.tick === this.lastSyncedTick) return;
    this.lastSyncedTick = s.tick;
    this.d.machines.sync(s);
    this.d.membranes.sync(s);
    this.d.niche.sync(s);
    this.d.villus.sync(s);
    this.d.basin.sync(s);
    this.d.distal.sync(s);
    this.d.pathogens.sync(s);
    const gates = s.progress.openGates.join(',');
    if (gates !== this.gatesApplied) {
      this.gatesApplied = gates;
      this.onGatesChanged?.(s.progress.openGates);
    }
    if (s.stage !== this.stageSeen) {
      const unlocked: string[] = [];
      for (let st = this.stageSeen + 1; st <= s.stage; st++) {
        const layout = STAGE_HOTBAR_LAYOUT[st];
        if (layout && !this.hotbarCustomized) {
          // A fresh stage layout puts the new chain on 1–4 (never overrides hand-assigned slots).
          for (const id of STAGE_HOTBAR_ADDITIONS[st] ?? []) unlocked.push(MACHINES[id]?.name ?? id);
          layout.forEach((id, i) => (this.slots[i] = id));
          continue;
        }
        for (const id of STAGE_HOTBAR_ADDITIONS[st] ?? []) {
          if (this.slots.includes(id)) continue;
          const free = this.slots.indexOf(null);
          if (free >= 0) this.slots[free] = id;
          unlocked.push(MACHINES[id]?.name ?? id);
        }
      }
      this.stageSeen = s.stage;
      if (unlocked.length) this.d.hud.showToast(`New structures unlocked (B): ${unlocked.join(', ')}`, false, this.realTime);
    }
  }

  /** Region the player stands in (for HUD and map). */
  /** The final-test console is awake (Stage 4 gate) and within reach (spec §11.1 "Begin at neural console"). */
  nearConsole(): boolean {
    const s = this.d.sim.state;
    if (!s.progress.openGates.includes('outlet-console') && !s.progress.openGates.includes('final-console')) return false;
    const f = this.d.controller.getFeet(_feet);
    const c = FINALE.consolePosition;
    return Math.hypot(f.x - c[0], f.z - c[2]) <= FINALE.consoleReach;
  }

  get playerRegion() {
    const f = this.d.controller.getFeet(_feet);
    return regionAtPoint(f.x, f.z);
  }

  setMode(mode: ToolMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode !== 'build') {
      this.selected = -1;
      this.build.select(null);
    }
    if (mode !== 'link') this.link.cancel();
    this.demolishPending = null;
    if (mode !== 'blueprint') {
      this.bp.phase = 'select';
      this.bp.selection = [];
      this.bp.plan = null;
      this.bp.planKey = '';
    }
    if (mode !== 'build') this.copied = null;
    this.d.niche.setBuildMode(mode === 'build' || mode === 'blueprint');
    this.d.villus.setBuildMode(mode === 'build' || mode === 'blueprint');
    this.d.basin.setBuildMode(mode === 'build' || mode === 'blueprint');
    this.d.distal.setBuildMode(mode === 'build' || mode === 'blueprint');
    this.d.tools.hideAll();
  }

  /** Start stamping a saved blueprint (catalogue "Stamp" button or right after saving). */
  startStamp(blueprintId: string): void {
    this.setMode('blueprint');
    this.bp.phase = 'stamp';
    this.bp.blueprintId = blueprintId;
    this.bp.rotation = 0;
  }

  setWaypoint(p: Vec3 | null): void {
    this.waypoint = p;
  }

  /** The beacon map targeting uses: aimed, else last inspected, else the nearest in this region. */
  nearestBeacon(): string | null {
    const s = this.state;
    const aimed = this.aim.kind === 'machine' || this.aim.kind === 'port' ? s.machines[this.aim.machineId] : undefined;
    if (aimed?.beacon) return aimed.id;
    if (this.lastBeacon && s.machines[this.lastBeacon]) return this.lastBeacon;
    const f = this.d.controller.getFeet(_feet);
    let best: string | null = null;
    let bd = Infinity;
    for (const m of Object.values(s.machines)) {
      if (!m.beacon) continue;
      const d = Math.hypot(m.position[0] - f.x, m.position[2] - f.z);
      if (d < bd) {
        bd = d;
        best = m.id;
      }
    }
    return best;
  }

  /** Fast travel (spec §5): validated by the sim, then the controller moves; never into a locked region. */
  travel(nodeId: string): boolean {
    const r = this.command({ type: 'FastTravel', node: nodeId }, true)[0];
    if (!r?.ok) return false;
    const n = TRAVEL_NODES.find((x) => x.id === nodeId);
    if (!n) return false;
    this.d.controller.teleport(new Vector3(n.position[0], n.position[1], n.position[2]), n.yaw);
    this.d.hud.showToast(`Travelled to ${n.label}`, false, this.realTime);
    return true;
  }

  /** Where the player stands, for the HUD (the Waste Outlet is part of the distal colon). */
  placeLabel(): string | null {
    const f = this.d.controller.getFeet(_feet);
    if (this.playerRegion === 'distal' && f.z > DISTAL.outlet.corridor.z0) return 'Waste Outlet · Point of No Return';
    return null;
  }

  /** Nodes are discovered on foot; acid exposure returns the player to the last safe node (spec §5). */
  private footChecks(dt: number, seconds: number): void {
    const s = this.state;
    const f = this.d.controller.getFeet(_feet);
    this.nodeCheck += dt;
    if (this.nodeCheck >= 0.5) {
      this.nodeCheck = 0;
      for (const n of TRAVEL_NODES) {
        if (!s.regions[n.region].unlocked) continue;
        if (Math.hypot(f.x - n.position[0], f.z - n.position[2]) > ECO.nodeRadius) continue;
        const known = s.progress.discoveredNodes.includes(n.id);
        if (!known || s.progress.lastSafeNode !== n.id) {
          this.command({ type: 'DiscoverNode', node: n.id });
          if (!known) this.d.hud.showToast(`Landing node found: ${n.label} — fast travel from the map (M)`, false, seconds);
        }
      }
    }
    const zone = ACID_ZONES.find((z) => inAcidZone(z, f.x, f.z) && acidFlooded(s, z));
    if (!zone) {
      this.acidFor = 0;
      return;
    }
    this.acidFor += dt;
    this.d.hud.setPrompt(`⚠ Acid flood: the ${zone.label} — step out now`, 'You will be carried back to the last safe landing node; nothing is lost', 'bad');
    if (this.acidFor >= 1.5) {
      this.acidFor = 0;
      const node = TRAVEL_NODES.find((n) => n.id === s.progress.lastSafeNode && s.regions[n.region].unlocked) ?? TRAVEL_NODES[0]!;
      this.d.controller.teleport(new Vector3(node.position[0], node.position[1], node.position[2]), node.yaw);
      this.d.hud.showToast(`Acid exposure — carried back to ${node.label}. Nothing was lost.`, true, seconds);
    }
  }

  selectSlot(i: number): void {
    const defId = this.slots[i] ?? null;
    if (!defId || (this.selected === i && this.mode === 'build')) {
      this.setMode('none');
      return;
    }
    this.setMode('build');
    this.selected = i;
    this.build.select(defId);
  }

  assignSlot(defId: string, slot: number): void {
    this.slots[slot] = defId;
    this.hotbarCustomized = true;
  }

  /** Per-frame input handling while playing (pointer locked, no panel). */
  frame(input: Input, _dt: number, seconds: number): void {
    this.realTime = seconds;
    const s = this.state;
    const c = this.d.controller;
    c.getEye(_eye);
    _dir.set(-Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), -Math.cos(c.yaw) * Math.cos(c.pitch)).normalize();

    // Mode keys.
    for (let i = 0; i < SLOT_KEYS.length; i++) if (input.wasCodePressed(SLOT_KEYS[i]!)) this.selectSlot(i);
    const wheel = input.consumeWheel();
    if (wheel !== 0) {
      const start = this.selected < 0 ? (wheel > 0 ? -1 : 0) : this.selected;
      let next = start;
      for (let k = 0; k < 8; k++) {
        next = (next + (wheel > 0 ? 1 : -1) + 8) % 8;
        if (this.slots[next]) break;
      }
      if (this.slots[next]) {
        this.setMode('build');
        this.selected = next;
        this.build.select(this.slots[next] ?? null);
      }
    }
    if (input.wasPressed('diagnostics')) this.diagnosticsOpen = !this.diagnosticsOpen;
    this.flowsHeld = input.isDown('flows');
    if (input.wasPressed('blueprint')) this.blueprintKey(seconds);
    if (input.wasPressed('link')) this.setMode(this.mode === 'link' ? 'none' : 'link');
    if (input.wasPressed('demolish')) this.setMode(this.mode === 'demolish' ? 'none' : 'demolish');
    if (input.wasPressed('rotate') && this.mode === 'build') this.build.rotate();
    if (input.wasPressed('rotate') && this.mode === 'link' && s.stage >= 5) {
      this.link.reinforced = !this.link.reinforced;
      this.d.hud.showToast(this.link.reinforced ? 'Reinforced membranes: 3/s, +1 Biomass per 5 m' : 'Plain membranes', false, seconds);
    }
    if (input.wasPressed('undo')) this.command({ type: 'Undo' });
    if (input.wasPressed('catalogue')) {
      this.d.openCatalogue();
      return;
    }
    if (input.wasPressed('journal')) {
      this.d.openJournal();
      return;
    }
    if (input.wasPressed('map')) {
      this.d.openMap();
      return;
    }
    if (input.wasPressed('adaptations')) {
      this.d.openAdaptations();
      return;
    }
    if (input.wasPressed('emergency') && s.immune.offer) this.command({ type: 'AcceptEmergencyDispatch' });

    this.aim = resolveAim(s, _eye, _dir, this.d.collision, this.d.membranes.linkSamples(), {
      preferPorts: this.mode === 'link' || this.mode === 'none',
      wantPads: this.mode === 'build' || (this.mode === 'blueprint' && this.bp.phase === 'stamp'),
      wantLinks: this.mode === 'demolish' || this.mode === 'none',
    });
    const aim = this.aim;
    const left = input.wasButtonPressed(0);
    const right = input.wasButtonPressed(2);
    // Middle click: copy a structure's kind, rotation and settings into the build tool (spec §10).
    if (input.wasButtonPressed(1) && (aim.kind === 'machine' || aim.kind === 'port')) {
      const m = s.machines[aim.machineId];
      const def = m ? MACHINES[m.defId] : undefined;
      if (m && def) {
        if (!def.buildable) this.d.hud.showToast(`${def.name} is host tissue — nothing to copy`, true, seconds);
        else if (def.stage > s.stage) this.d.hud.showToast(`Locked: unlocks at Stage ${def.stage}`, true, seconds);
        else {
          this.setMode('build');
          const slot = this.slots.indexOf(m.defId);
          this.selected = slot;
          this.build.select(m.defId);
          this.build.yaw = m.yaw;
          this.copied = { defId: m.defId, yaw: m.yaw, settings: settingsPatchFor(m.defId, m.settings) };
          this.d.hud.showToast(`Copied ${def.name}: rotation and settings`, false, seconds);
        }
      }
    }
    const nearConsole = this.nearConsole();
    if (input.wasPressed('interact')) {
      const id = aim.kind === 'machine' || aim.kind === 'port' ? aim.machineId : null;
      if (id) {
        if (s.machines[id]?.beacon) this.lastBeacon = id;
        this.d.openInspector(id);
        return;
      }
      if (nearConsole) {
        this.d.openConsole();
        return;
      }
    }

    const tools = this.d.tools;
    switch (this.mode) {
      case 'build': {
        const p = this.build.preview(s, aim.point);
        if (p) {
          tools.showGhost(p.defId, p.position, p.yaw, p.ok);
          const guild = MACHINES[p.defId]?.colony?.guild;
          const suit = guild ? ` · suitability here ${Math.round(suitabilityOf(guild, regionAtPoint(p.position[0], p.position[2])) * 100)}%` : '';
          this.d.hud.setPrompt(p.reason + (p.ok ? suit : ''), 'R rotate 45° · click to grow · right-click cancel', p.ok ? 'ok' : 'bad');
          if (left) {
            const copied = this.copied && this.copied.defId === p.defId ? this.copied.settings : undefined;
            if (p.ok) this.command({ type: 'PlaceMachine', defId: p.defId, position: p.position, yaw: p.yaw, ...(copied ? { settings: copied } : {}) });
            else this.d.hud.showToast(p.reason, true, seconds);
          }
        } else {
          tools.hideGhost();
          this.d.hud.setPrompt('Aim at a build pad within reach', 'Pale tissue mats are build pads', '');
        }
        if (right) this.setMode('none');
        break;
      }
      case 'link': {
        if (!this.link.source) {
          tools.hidePreview();
          if (aim.kind === 'port') {
            tools.showRing(aim.point, seconds, aim.direction === 'out' ? '#7dffb0' : '#ffd27a');
            this.d.hud.setPrompt(portLabel(s, aim.machineId, aim.portId), aim.direction === 'out' ? 'Click to start a membrane here' : 'Start from an output (bud-shaped port)', aim.direction === 'out' ? 'ok' : '');
          } else {
            tools.showRing(null, seconds);
            this.d.hud.setPrompt('Link tool: click an output port', 'Outputs are buds, inputs are collars · right-click to exit', '');
          }
          if (left) {
            const why = this.link.pick(s, aim);
            if (why) this.d.hud.showToast(why, true, seconds);
          }
          if (right) this.setMode('none');
        } else {
          const fallback: Vec3 = [_eye.x + _dir.x * 6, _eye.y + _dir.y * 6, _eye.z + _dir.z * 6];
          const pv = this.link.preview(s, aim, fallback);
          if (pv) {
            tools.showPreview(pv.route, pv.ok);
            tools.showRing(aim.kind === 'port' ? aim.point : null, seconds, pv.ok ? '#7dffb0' : '#ff6a5a');
            this.d.hud.setPrompt(pv.text, 'Click a matching input · right-click to cancel', pv.ok ? 'ok' : 'bad');
            if (left) {
              if (pv.command) {
                this.command({ type: 'ConnectPorts', ...pv.command });
                this.link.cancel();
              } else if (aim.kind === 'port') {
                this.d.hud.showToast(pv.text, true, seconds);
              }
            }
          }
          if (right) this.link.cancel();
        }
        break;
      }
      case 'demolish': {
        let key = '';
        if (aim.kind === 'machine' || aim.kind === 'port') {
          const m = s.machines[aim.machineId];
          if (m) {
            const def = getDef(m);
            key = `m:${m.id}`;
            const pv = demolishPreview(s, m.id);
            const pending = this.demolishPending?.key === key && this.demolishPending.until > seconds;
            tools.showTarget(m.position[0], m.position[1], m.position[2], Math.max(def.footprint[0], def.footprint[1]) * 0.75, m.fixed ? '#888888' : '#ff6a5a');
            if (m.fixed) this.d.hud.setPrompt(`${def.name} is host tissue`, 'Tissue sockets cannot be removed', 'bad');
            else this.d.hud.setPrompt(pending ? `Click again to confirm: ${pv.links} link(s) removed, refund ${pv.refund} ❀` : `${m.maturation < 1 ? 'Cancel' : 'Dismantle'} ${def.name} — refund ${pv.refund} ❀${m.gifted ? ' (gift: no refund)' : ''}`, pv.contents > 0.05 ? `Stored material (${pv.contents.toFixed(1)}) is lost` : 'Z undoes within 10 s', 'bad');
            if (left && !m.fixed) {
              const needsConfirm = pv.links > 0 || pv.contents > 0.05;
              if (!needsConfirm || pending) {
                this.command({ type: 'DemolishMachine', id: m.id });
                this.demolishPending = null;
              } else {
                this.demolishPending = { key, until: seconds + 3 };
              }
            }
          }
        } else if (aim.kind === 'link') {
          const l = s.links[aim.linkId];
          tools.hideTarget();
          if (l) {
            this.d.hud.setPrompt(`Remove ${RESOURCES[l.resource].label} membrane — refund ${l.paidCost} ❀`, 'Click to remove', 'bad');
            if (left) this.command({ type: 'RemoveLink', id: l.id });
          }
        } else {
          tools.hideTarget();
          this.d.hud.setPrompt('Remove tool: aim at a structure or membrane', 'Right-click to exit', '');
        }
        if (right) this.setMode('none');
        break;
      }
      case 'blueprint':
        this.blueprintFrame(left, right, input.wasPressed('rotate'), seconds);
        break;
      case 'none': {
        if (aim.kind === 'port') {
          tools.showRing(aim.point, seconds, aim.direction === 'out' ? '#7dffb0' : '#ffd27a');
          this.d.hud.setPrompt(portLabel(s, aim.machineId, aim.portId), aim.direction === 'out' ? `Click (or ${this.keyName('link')}) to link from here · ${this.keyName('interact')} inspect` : `${this.keyName('interact')} inspect`, '');
          if (left && aim.direction === 'out') {
            this.setMode('link');
            const why = this.link.pick(s, aim);
            if (why) {
              this.d.hud.showToast(why, true, seconds);
              this.setMode('none');
            }
          }
        } else if (aim.kind === 'machine') {
          tools.showRing(null, seconds);
          const m = s.machines[aim.machineId];
          if (m?.beacon) this.d.hud.setPrompt(`${MACHINES[m.defId]?.name ?? ''}: charge ${Math.floor(m.beacon.charge)}%${m.beacon.cooldown > 0 ? ` · cooling ${Math.ceil(m.beacon.cooldown)} s` : ''}`, 'E: choose a patch for immune support · M: pick on the map', m.beacon.charge >= 100 ? 'ok' : '');
          else if (m) this.d.hud.setPrompt(`${MACHINES[m.defId]?.name ?? ''}: ${statusSentence(m)}`, `${this.keyName('interact')} inspect`, m.status.code === 'blocked' ? 'bad' : '');
        } else if (aim.kind === 'link') {
          tools.showRing(null, seconds);
          const l = s.links[aim.linkId];
          if (l) this.d.hud.setPrompt(`Membrane · ${RESOURCES[l.resource].icon} ${RESOURCES[l.resource].label} · ${l.flow.toFixed(2)}/s of ${l.maxRate}/s`, l.flow > 0 ? 'Packets show the real flow' : 'Empty: nothing to carry right now', '');
        } else if (nearConsole) {
          tools.showRing(null, seconds);
          const f = s.finale;
          this.d.hud.setPrompt(f.wonAt !== null ? 'Neural console: the final test is passed' : f.status === 'idle' && s.progress.gatesCompleted.includes(5) ? 'Neural console: the final test' : 'Neural console', 'E: open the console (readiness checklist, Begin)', s.progress.gatesCompleted.includes(5) && f.status === 'idle' ? 'ok' : '');
        } else {
          tools.showRing(null, seconds);
          this.d.hud.setPrompt('', '', '');
        }
        break;
      }
    }
    this.footChecks(_dt, seconds);
    this.guidedBeacon(seconds);
  }

  /** Point at the port the current guided step needs (never moves the camera). */
  private guidedBeacon(seconds: number): void {
    const s = this.state;
    const step = currentGuideStep(s);
    let target: Vec3 | null = null;
    const dig = Object.values(s.machines).find((m) => m.defId === 'digester');
    const linked = (id: string, port: string) => Object.values(s.links).some((l) => (l.source === id && l.sourcePort === port) || (l.target === id && l.targetPort === port));
    const at = (id: string | undefined, port: string): Vec3 | null => {
      const m = id ? s.machines[id] : undefined;
      if (!m) return null;
      const p = portDef(getDef(m), port);
      return p ? portWorld(m, p) : null;
    };
    if (step === 'connectSugar' && dig && s.opening.dropletDone) target = this.link.source ? at(Object.values(s.machines).find((m) => m.colony)?.id, 'sugarIn') : at(dig.id, 'sugarOut');
    else if (step === 'feedDigester') {
      const col = Object.values(s.machines).find((m) => m.defId === 'collector');
      target = this.link.source && dig ? at(dig.id, 'foodIn') : at(col?.id, 'foodOut');
    } else if (step === 'clearOutputs' && dig) {
      const port = ['fibreOut', 'aminoOut', 'lipidOut'].find((p) => !linked(dig.id, p));
      if (port) target = at(dig.id, port);
    } else if (step === 'reachVillus' || step === 'villusCollector') {
      target = step === 'reachVillus' && this.playerRegion === 'niche' ? [NICHE.gate.center[0], 1.6, 0] : [VILLUS.inflowSockets[0]!.position[0], 1.2, VILLUS.inflowSockets[0]!.position[2]];
    } else if (step === 'villusDigester') {
      const vc = Object.values(s.machines).find((m) => m.region === 'villus' && m.defId === 'collector');
      const vd = Object.values(s.machines).find((m) => m.region === 'villus' && m.defId === 'digester');
      target = vd && this.link.source ? at(vd.id, 'foodIn') : at(vc?.id, 'foodOut');
    } else if (step === 'byproducts') {
      const col = Object.values(s.machines).find((m) => m.colony && getDef(m).ports.some((p) => p.direction === 'out' && !linked(m.id, p.id)));
      const port = col ? getDef(col).ports.find((p) => p.direction === 'out' && !linked(col.id, p.id)) : undefined;
      if (col && port) target = at(col.id, port.id);
    } else if (step === 'reachBasin' || step === 'basinCollector') {
      target = step === 'reachBasin' && this.playerRegion !== 'basin' ? [VILLUS.gate.center[0] - 1, 1.6, 0] : [BASIN.inflowSockets[0]!.position[0], 1.2, BASIN.inflowSockets[0]!.position[2]];
    } else if (step === 'basinDigester') {
      const bc = Object.values(s.machines).find((m) => m.region === 'basin' && m.defId === 'collector');
      const bd = Object.values(s.machines).find((m) => m.region === 'basin' && m.defId === 'digester');
      target = bd && this.link.source ? at(bd.id, 'foodIn') : at(bc?.id, 'foodOut');
    } else if (step === 'fermenter') {
      const bd = Object.values(s.machines).find((m) => m.region === 'basin' && m.defId === 'digester');
      const f = Object.values(s.machines).find((m) => m.region === 'basin' && m.defId === 'fermenter');
      target = f && this.link.source ? at(f.id, 'fibreIn') : at(bd?.id, 'fibreOut');
    } else if (step === 'ventGas') {
      // Spec §8.3 Stage 3: highlight the gas vent socket (the nearest free bubble pool), not a modal.
      const f = Object.values(s.machines).find((m) => m.defId === 'fermenter' && !linked(m.id, 'gasOut'));
      const vent = Object.values(s.machines).find((m) => m.defId === 'gasVent' && !linked(m.id, 'gasIn'));
      if (this.link.source && vent) target = at(vent.id, 'gasIn');
      else if (vent && f) target = at(f.id, 'gasOut');
      else {
        const free = GAS_POCKETS.filter((p) => !Object.values(s.machines).some((m) => m.defId === 'gasVent' && Math.hypot(m.position[0] - p.position[0], m.position[2] - p.position[2]) < 0.5));
        const from = f?.position ?? BASIN.center;
        free.sort((a, b) => Math.hypot(a.position[0] - from[0], a.position[2] - from[2]) - Math.hypot(b.position[0] - from[0], b.position[2] - from[2]));
        const pk = free[0];
        if (pk) target = [pk.position[0], 0.6, pk.position[2]];
      }
    } else if (step === 'scfaUptake') {
      const f = Object.values(s.machines).find((m) => m.defId === 'fermenter' && (!linked(m.id, 'scfaOut') || !linked(m.id, 'wasteOut')));
      if (f) target = this.link.source ? at(linked(f.id, 'scfaOut') ? 'b-sock-drain' : 'b-sock-scfa', 'in') : at(f.id, linked(f.id, 'scfaOut') ? 'wasteOut' : 'scfaOut');
    } else if (step === 'reachDistal' || step === 'distalCollector') {
      target = step === 'reachDistal' && this.playerRegion !== 'distal' ? [BASIN.gate.center[0], 1.6, BASIN.gate.center[2] + 1] : [DISTAL.inflowSockets[0]!.position[0], 1.2, DISTAL.inflowSockets[0]!.position[2]];
    } else if (step === 'markPatch') {
      // Spec §8.3 Stage 4: highlight the beacon (and the map marker), never a modal.
      const b = Object.values(s.machines).find((m) => m.beacon && m.region === 'distal') ?? Object.values(s.machines).find((m) => m.beacon);
      if (b) target = [b.position[0], b.position[1] + 3.6, b.position[2]];
    } else if (step === 'mucusGland') {
      const g = Object.values(s.machines).find((m) => m.defId === 'mucusGland' && !linked(m.id, 'mucusOut'));
      const sock = s.machines['d-sock-mucus'];
      if (g && this.link.source && sock) target = at(sock.id, 'in');
      else if (g) target = at(g.id, 'mucusOut');
      else if (sock) target = [sock.position[0], 0.8, sock.position[2]];
    } else if (step === 'defensiveColony') {
      const p = s.patches.filter((x) => x.region === 'distal').sort((a, b) => b.strength - a.strength)[0];
      if (p) target = [p.position[0], 1.2, p.position[2]];
    } else if (s.director.shown.waterDeficit !== undefined && s.time - (s.director.shown.waterDeficit ?? 0) < 20) {
      // First water deficit (§8.3): point at the region's collector water output.
      const vc = Object.values(s.machines).find((m) => m.region === this.playerRegion && m.defId === 'collector');
      if (vc) target = at(vc.id, 'waterOut');
    }
    // First blocked digester (spec §8.3): highlight the actual blocked port while the line is fresh.
    const fb = s.director.shown.firstBlocked;
    if (!target && fb !== undefined && s.time - fb < 30) {
      const blocked = Object.values(s.machines).find((m) => m.defId === 'digester' && m.status.code === 'blocked' && m.status.pool);
      const port = blocked ? getDef(blocked).ports.find((p) => p.pool === blocked.status.pool && p.direction === 'out') : undefined;
      if (blocked && port) target = at(blocked.id, port.id);
    }
    // A map waypoint wins over guidance until the player reaches it.
    if (this.waypoint) {
      const f = this.d.controller.getFeet(_feet);
      if (Math.hypot(f.x - this.waypoint[0], f.z - this.waypoint[2]) < 3) this.waypoint = null;
      else target = this.waypoint;
    }
    this.d.tools.showBeacon(target, seconds);
  }

  /** V: enter the blueprint tool; in select mode with a selection, save it and start stamping. */
  private blueprintKey(seconds: number): void {
    if (this.state.stage < 3) {
      this.d.hud.showToast('Blueprints unlock at Stage 3', true, seconds);
      return;
    }
    if (this.mode !== 'blueprint') {
      this.setMode('blueprint');
      return;
    }
    if (this.bp.phase === 'select' && this.bp.selection.length > 0) {
      const name = `Blueprint ${this.state.blueprints.length + 1}`;
      const res = this.command({ type: 'SaveBlueprint', name, machineIds: this.bp.selection.slice() }, true);
      const r = res[0];
      if (r?.ok && r.entity) this.startStamp(r.entity);
      return;
    }
    this.setMode('none');
  }

  /** Blueprint tool per frame: select (click toggles) or stamp (ghosts, validation, click applies). */
  private blueprintFrame(left: boolean, right: boolean, rotate: boolean, seconds: number): void {
    const s = this.state;
    const tools = this.d.tools;
    const aim = this.aim;
    if (this.bp.phase === 'select') {
      tools.hideGhosts();
      const marks: Vec3[] = this.bp.selection.map((id) => s.machines[id]?.position).filter((p): p is Vec3 => !!p);
      tools.showMarks(marks, seconds);
      const id = aim.kind === 'machine' || aim.kind === 'port' ? aim.machineId : null;
      const m = id ? s.machines[id] : undefined;
      const n = this.bp.selection.length;
      if (m) {
        const def = getDef(m);
        const picked = this.bp.selection.includes(m.id);
        this.d.hud.setPrompt(m.fixed ? `${def.name} is host tissue (not copied)` : `${picked ? 'Remove' : 'Add'} ${def.name} ${picked ? 'from' : 'to'} the blueprint (${n}/8)`, n ? 'V saves the selection and starts stamping · right-click exits' : 'Click structures to select up to 8 · right-click exits', m.fixed ? 'bad' : 'ok');
        if (left && !m.fixed) {
          if (picked) this.bp.selection = this.bp.selection.filter((x) => x !== m.id);
          else if (n < 8) this.bp.selection.push(m.id);
          else this.d.hud.showToast('A blueprint holds at most 8 structures', true, seconds);
        }
      } else {
        this.d.hud.setPrompt(`Blueprint: click structures to select (${n}/8)`, n ? 'V saves and starts stamping · right-click exits' : 'Saved blueprints are in the catalogue (B) · right-click exits', '');
      }
      if (right) this.setMode('none');
      return;
    }
    // Stamp phase.
    tools.showMarks([], seconds);
    const bpId = this.bp.blueprintId;
    const bp = bpId ? s.blueprints.find((b) => b.id === bpId) : undefined;
    if (!bp) {
      this.setMode('none');
      return;
    }
    if (rotate) this.bp.rotation = (this.bp.rotation + Math.PI / 2) % (Math.PI * 2);
    const point = aim.point;
    if (!point || aim.kind !== 'pad') {
      tools.hideGhosts();
      this.d.hud.setPrompt(`Stamp “${bp.name}”: aim at a build pad`, 'R rotates 90° · right-click cancels (nothing is charged)', '');
      if (right) this.setMode('none');
      return;
    }
    const anchor: Vec3 = [snap(point[0]), point[1], snap(point[2])];
    const key = `${bp.id}|${anchor.join(',')}|${this.bp.rotation.toFixed(3)}|${s.biomass.toFixed(0)}|${Object.keys(s.machines).length}`;
    if (key !== this.bp.planKey) {
      this.bp.planKey = key;
      this.bp.plan = planBlueprint(s, bp.id, anchor, this.bp.rotation);
    }
    const plan = this.bp.plan;
    if (plan?.ok) {
      tools.showGhosts(plan.machines, true);
      this.d.hud.setPrompt(`Stamp “${bp.name}”: ${bp.machines.length} structures, ${bp.links.length} links — ${plan.cost} Biomass`, 'Click to grow all · R rotates 90° · right-click cancels', 'ok');
      if (left) this.command({ type: 'ApplyBlueprint', blueprintId: bp.id, position: anchor, rotation: this.bp.rotation });
    } else {
      // Ghost the blueprint at its rotated offsets (red) so the invalid item can be found.
      const turns = Math.round(this.bp.rotation / (Math.PI / 2));
      const ghosts = bp.machines.map((m) => {
        let [x, , z] = m.offset;
        for (let i = 0; i < turns; i++) [x, z] = [z, -x];
        return { defId: m.defId, position: [anchor[0] + x, anchor[1] + m.offset[1], anchor[2] + z] as Vec3, yaw: m.yaw + this.bp.rotation };
      });
      tools.showGhosts(ghosts, false);
      this.d.hud.setPrompt(plan ? plan.reason : 'Invalid', 'Nothing is placed unless every item fits · right-click cancels', 'bad');
      if (left && plan && !plan.ok) this.d.hud.showToast(plan.reason, true, seconds);
    }
    if (right) this.setMode('none');
    void ECONOMY;
  }

  /** After simulation ticks: sync views at sim rate, feedback, HUD at ~8 Hz. */
  afterTicks(dt: number, seconds: number): void {
    this.realTime = seconds;
    this.syncViews();
    this.flushResults();
    this.hudTimer += dt;
    if (this.hudTimer >= 0.125) {
      this.hudTimer = 0;
      const s = this.state;
      this.d.hud.update(s, seconds, this.playerRegion, this.placeLabel());
      // Immune orders under way and the emergency offer (spec §9.2; the offer is clearly labelled).
      const orders = s.immune.orders;
      this.d.hud.setImmune(
        orders.length
          ? orders.map((o) => `${o.emergency ? '⚕ Emergency dispatch' : '✚ Immune order'} → ${REGIONS[o.region].name}: ${o.phase === 'travel' ? `3 white blood cells, ETA ${Math.max(0, o.eta - o.t).toFixed(1)} s, expected −${Math.min(o.remaining, s.patches.find((p) => p.id === o.patch)?.strength ?? 0).toFixed(0)}` : o.phase === 'suppress' ? `surrounding the patch, −${o.removed.toFixed(0)} so far` : 'retracting into the tissue'}`).join('\n')
          : null,
      );
      const off = s.immune.offer;
      this.d.hud.setEmergency(off ? `⚕ Safety net — director-assisted emergency dispatch for the ${REGIONS[off.region].name} (free, weaker: −15 on one patch). Press H to accept, or M for the map.` : null);
      this.d.hud.setHotbar(this.slots, this.selected, s.biomass, s.stage);
      this.d.hud.setTool(
        this.mode === 'build'
          ? `Grow: ${MACHINES[this.build.defId ?? '']?.name ?? ''}${this.copied && this.copied.defId === this.build.defId ? ' (copied settings)' : ''}`
          : this.mode === 'link'
            ? `Link tool (F)${s.stage >= 5 ? (this.link.reinforced ? ' · reinforced 3/s (R)' : ' · R: reinforce') : ''}`
            : this.mode === 'demolish'
              ? 'Remove tool (X)'
              : this.mode === 'blueprint'
                ? this.bp.phase === 'select'
                  ? `Blueprint: select (${this.bp.selection.length}/8) · V save`
                  : `Blueprint: stamp “${s.blueprints.find((b) => b.id === this.bp.blueprintId)?.name ?? ''}”`
                : this.waypoint
                  ? 'Waypoint set (beacon)'
                  : '',
      );
      // Diagnostics overlay for the region the player stands in (~4 Hz).
      this.diagTimer += 0.125;
      if (this.diagnosticsOpen) {
        if (this.diagTimer >= 0.25) {
          this.diagTimer = 0;
          const region = s.regions[this.playerRegion].unlocked ? this.playerRegion : 'niche';
          this.d.hud.setDiagnostics(diagnoseRegion(s, region), topBottlenecks(s));
          // Dotted neural lines regulator → valve, only in diagnostics (spec §10).
          const segs: [Vec3, Vec3][] = [];
          for (const v of Object.values(s.machines)) {
            const r = v.control ? s.machines[v.control.by] : undefined;
            if (!r) continue;
            segs.push([[r.position[0], r.position[1] + 1.4, r.position[2]], [v.position[0], v.position[1] + 0.9, v.position[2]]]);
          }
          this.d.tools.showNeuralLines(segs);
        }
      } else {
        this.d.hud.setDiagnostics(null);
        this.d.tools.showNeuralLines(null);
      }
      this.d.hud.setPinned(this.pinned ? compactSummary(s, this.pinned) : null);
      if (this.pinned && !s.machines[this.pinned]) this.pinned = null;
    }
  }
}
