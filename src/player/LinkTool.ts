/**
 * Link / membrane tool (spec §5 Connect interaction): select a typed output port, then a
 * compatible input port. The preview uses the ConnectPorts validation, so the feedback names the
 * exact reason (type mismatch, occupied input, too long, cost).
 */
import { MACHINES, linkCost } from '../data/machines';
import { RESOURCES } from '../data/resources';
import { getDef, portDef, portResource, portWorld } from '../sim/Pools';
import { linkRoute, maxLinkLength, routeLength, validateLink } from '../sim/Placement';
import { LINK_RULES } from '../data/machines';
import type { Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import type { Aim } from './Interactor';

export interface LinkPreview {
  route: Vec3[];
  ok: boolean;
  text: string;
  /** Command ready to enqueue when ok and aimed at an input. */
  command: { source: string; sourcePort: string; target: string; targetPort: string; reinforced?: boolean } | null;
}

export function portLabel(state: Readonly<WorldState>, machineId: string, portId: string): string {
  const m = state.machines[machineId];
  if (!m) return '';
  const def = getDef(m);
  const p = portDef(def, portId);
  if (!p) return '';
  const r = portResource(m, p);
  const res = r ? `${RESOURCES[r].icon} ${RESOURCES[r].label}` : 'any resource (set by first link)';
  const arrow = p.direction === 'out' ? 'output →' : '→ input';
  return `${def.name} · ${p.label} · ${res} ${arrow} · ${p.maxRate}/s`;
}

export class LinkTool {
  source: { machineId: string; portId: string } | null = null;
  /** Grow a reinforced membrane (Stage 5: 3/s, +1 Biomass per 5 m). Toggled with R while linking. */
  reinforced = false;

  /** Try to start from an aimed port; returns a reason when it cannot. */
  pick(state: Readonly<WorldState>, aim: Aim): string | null {
    if (aim.kind !== 'port') return 'Aim at a glowing output port';
    if (aim.direction !== 'out') return 'That is an input — start from an output port (bud-shaped)';
    const taken = Object.values(state.links).some((l) => l.source === aim.machineId && l.sourcePort === aim.portId);
    if (taken) return 'Output already connected — remove its link first (inspect with E)';
    this.source = { machineId: aim.machineId, portId: aim.portId };
    return null;
  }

  cancel(): void {
    this.source = null;
  }

  preview(state: Readonly<WorldState>, aim: Aim, fallbackPoint: Vec3): LinkPreview | null {
    const src = this.source;
    if (!src) return null;
    const sm = state.machines[src.machineId];
    if (!sm) {
      this.source = null;
      return null;
    }
    const sp = portDef(getDef(sm), src.portId);
    if (!sp) return null;
    const start = portWorld(sm, sp);
    if (aim.kind === 'port' && aim.direction === 'in') {
      const reinforced = this.reinforced && state.stage >= LINK_RULES.reinforcedStage;
      const v = validateLink(state as WorldState, src.machineId, src.portId, aim.machineId, aim.portId, [], reinforced);
      const dm = state.machines[aim.machineId];
      const route = dm ? linkRoute(sm, src.portId, dm, aim.portId, []) : [start, aim.point];
      if (v.ok) {
        const r = RESOURCES[v.resource];
        return { route, ok: true, text: `${reinforced ? 'Reinforced link (3/s)' : 'Link'} ${r.icon} ${r.label} · ${v.length.toFixed(1)} m · ${v.cost} Biomass${state.stage >= LINK_RULES.reinforcedStage ? ` · R: ${reinforced ? 'plain' : 'reinforce'}` : ''}`, command: { source: src.machineId, sourcePort: src.portId, target: aim.machineId, targetPort: aim.portId, ...(reinforced ? { reinforced: true } : {}) } };
      }
      return { route, ok: false, text: v.reason, command: null };
    }
    const end = aim.point ?? fallbackPoint;
    const route: Vec3[] = [start, end];
    const len = routeLength(route);
    const res = portResource(sm, sp);
    const label = res ? RESOURCES[res].label : 'resource';
    const max = maxLinkLength(state);
    const reinforced = this.reinforced && state.stage >= LINK_RULES.reinforcedStage;
    return { route, ok: len <= max, text: len > max ? `Too long: ${len.toFixed(1)} m > ${max} m — add a relay` : `Carrying ${label}${reinforced ? ' (reinforced, 3/s)' : ''} · ~${len.toFixed(1)} m · ~${linkCost(len, reinforced)} Biomass — click an input`, command: null };
  }
}

export function isFixedSocket(defId: string): boolean {
  return MACHINES[defId]?.placement === 'fixed';
}
