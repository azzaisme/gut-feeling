/**
 * Per-session gameplay glue: tool modes (build / link / demolish), hotbar, aim, prompts, guided
 * highlights, command feedback and view syncing. UI and tools only *request* commands; the
 * simulation validates and applies them at the next tick (or at a paused transaction boundary).
 */
import { Vector3 } from 'three';
import { MACHINES, STAGE1_HOTBAR, STAGE_HOTBAR_ADDITIONS } from '../data/machines';
import { regionAtPoint } from '../data/world';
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

export type ToolMode = 'none' | 'build' | 'link' | 'demolish';

export interface GameplayDeps {
  sim: Simulation;
  controller: PlayerController;
  hud: Hud;
  machines: MachineViews;
  membranes: MembraneViews;
  tools: ToolViews;
  niche: NicheView;
  villus: VillusView;
  collision: CollisionWorld;
  openCatalogue(): void;
  openInspector(id: string): void;
  openJournal(): void;
  openMap(): void;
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
  Repair: 'Repaired',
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
  /** Raised when a sealed gate opens so the app rebuilds collision (gates never relock). */
  onGatesChanged: ((open: readonly string[]) => void) | null = null;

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
    const gates = s.progress.openGates.join(',');
    if (gates !== this.gatesApplied) {
      this.gatesApplied = gates;
      this.onGatesChanged?.(s.progress.openGates);
    }
    if (s.stage !== this.stageSeen) {
      const unlocked: string[] = [];
      for (let st = this.stageSeen + 1; st <= s.stage; st++) {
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
    this.d.niche.setBuildMode(mode === 'build');
    this.d.villus.setBuildMode(mode === 'build');
    this.d.tools.hideAll();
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
    if (input.wasPressed('link')) this.setMode(this.mode === 'link' ? 'none' : 'link');
    if (input.wasPressed('demolish')) this.setMode(this.mode === 'demolish' ? 'none' : 'demolish');
    if (input.wasPressed('rotate') && this.mode === 'build') this.build.rotate();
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

    this.aim = resolveAim(s, _eye, _dir, this.d.collision, this.d.membranes.linkSamples(), {
      preferPorts: this.mode === 'link' || this.mode === 'none',
      wantPads: this.mode === 'build',
      wantLinks: this.mode === 'demolish' || this.mode === 'none',
    });
    const aim = this.aim;
    const left = input.wasButtonPressed(0);
    const right = input.wasButtonPressed(2);
    if (input.wasPressed('interact')) {
      const id = aim.kind === 'machine' || aim.kind === 'port' ? aim.machineId : null;
      if (id) {
        this.d.openInspector(id);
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
            if (p.ok) this.command({ type: 'PlaceMachine', defId: p.defId, position: p.position, yaw: p.yaw });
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
      case 'none': {
        if (aim.kind === 'port') {
          tools.showRing(aim.point, seconds, aim.direction === 'out' ? '#7dffb0' : '#ffd27a');
          this.d.hud.setPrompt(portLabel(s, aim.machineId, aim.portId), aim.direction === 'out' ? 'Click (or F) to link from here · E inspect' : 'E inspect', '');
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
          if (m) this.d.hud.setPrompt(`${MACHINES[m.defId]?.name ?? ''}: ${statusSentence(m)}`, 'E inspect', m.status.code === 'blocked' ? 'bad' : '');
        } else if (aim.kind === 'link') {
          tools.showRing(null, seconds);
          const l = s.links[aim.linkId];
          if (l) this.d.hud.setPrompt(`Membrane · ${RESOURCES[l.resource].icon} ${RESOURCES[l.resource].label} · ${l.flow.toFixed(2)}/s of ${l.maxRate}/s`, l.flow > 0 ? 'Packets show the real flow' : 'Empty: nothing to carry right now', '');
        } else {
          tools.showRing(null, seconds);
          this.d.hud.setPrompt('', '', '');
        }
        break;
      }
    }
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
    } else if (s.director.shown.waterDeficit !== undefined && s.time - (s.director.shown.waterDeficit ?? 0) < 20) {
      // First water deficit (§8.3): point at the region's collector water output.
      const vc = Object.values(s.machines).find((m) => m.region === this.playerRegion && m.defId === 'collector');
      if (vc) target = at(vc.id, 'waterOut');
    }
    this.d.tools.showBeacon(target, seconds);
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
      this.d.hud.update(s, seconds, this.playerRegion);
      this.d.hud.setHotbar(this.slots, this.selected, s.biomass, s.stage);
      this.d.hud.setTool(this.mode === 'build' ? `Grow: ${MACHINES[this.build.defId ?? '']?.name ?? ''}` : this.mode === 'link' ? 'Link tool (F)' : this.mode === 'demolish' ? 'Remove tool (X)' : '');
      this.d.hud.setPinned(this.pinned ? compactSummary(s, this.pinned) : null);
      if (this.pinned && !s.machines[this.pinned]) this.pinned = null;
    }
  }
}
