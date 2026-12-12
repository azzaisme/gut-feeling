/**
 * Diagnostics (spec §7.2 "regional health breakdown with exact causes, a recent trend arrow and one
 * actionable recommendation", §13.2, §10 "top five bottlenecks by time blocked"). Pure functions of
 * canonical state, shared by the Tab overlay, the map and tests. Machine problems are prioritised
 * starvation → blocked outputs → structural damage → event effects (spec §7.2), and every cause is
 * listed; only the recommendation is singular.
 */
import { COLONY, ENVIRONMENT, PATHOGENS } from '../data/balance';
import { EVENTS } from '../data/events';
import { MACHINES } from '../data/machines';
import { REGIONS } from '../data/regions';
import { RESOURCES } from '../data/resources';
import { activeModifiers } from './EventModifiers';
import { operationalMultiplier } from './Recipes';
import { integrityStress } from './Environment';
import type { MachineState, RegionId, ResourceId } from './types';
import type { WorldState } from './WorldState';

export type MetricKey = 'H' | 'N' | 'B' | 'P' | 'G' | 'R';
export type Trend = -1 | 0 | 1;

export interface MetricLine {
  key: MetricKey;
  label: string;
  value: number;
  trend: Trend;
  /** Exact causes, as short sentences with the numbers that produce the change. */
  causes: string[];
}

export type IssueKind = 'starving' | 'blocked' | 'damaged' | 'event';

export interface Issue {
  /** 1 starvation, 2 blocked output, 3 damage, 4 event effect (spec §7.2 order), 5 supply notes. */
  priority: number;
  /** Within a priority, root causes (a sealed vent, a closed valve) come before their symptoms. */
  root?: boolean;
  kind: IssueKind;
  machineId: string | null;
  text: string;
  /** What to do about it. */
  action: string;
}

export interface RegionDiagnostics {
  region: RegionId;
  name: string;
  metrics: MetricLine[];
  issues: Issue[];
  recommendation: string;
}

export interface Bottleneck {
  machineId: string;
  name: string;
  region: RegionId;
  blockedSeconds: number;
  /** Status right now ("Output full: Gas", or "clear now"). */
  now: string;
  blockedNow: boolean;
}

/** Statuses must hold this long before they count as a problem (spec §8.3 "persist 5 s"). */
export const ISSUE_PERSIST = 5;

const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);
const signed = (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;

function trend(now: number, prev: number, eps = 0.3): Trend {
  return now > prev + eps ? 1 : now < prev - eps ? -1 : 0;
}

export function trendArrow(t: Trend): string {
  return t > 0 ? '▲' : t < 0 ? '▼' : '▶';
}

function name(m: MachineState): string {
  return MACHINES[m.defId]?.name ?? m.defId;
}

function resLabel(r: ResourceId | null): string {
  return r ? RESOURCES[r].label : 'input';
}

/** Where a blocked output resource can legally go (spec §7.3 legal sinks), for recommendations. */
export function sinkSuggestion(r: ResourceId | null): string {
  switch (r) {
    case 'gas':
      return 'a gas vent over a bubble pool (or a valve to one)';
    case 'scfa':
      return 'the SCFA uptake socket (it heals the barrier)';
    case 'waste':
      return 'a waste drain or a water recycler';
    case 'residualWaste':
      return 'a waste drain';
    case 'fibre':
      return 'a fermenter, a fibre colony or a vacuole';
    case 'sugar':
    case 'amino':
    case 'lipid':
      return 'a colony, an enzyme gland, an uptake socket or an absorption node';
    case 'enzyme':
      return 'a digester’s Enzyme input';
    case 'water':
      return 'a colony or a vacuole';
    case 'food':
      return 'a digester or a food vacuole';
    default:
      return 'a matching input';
  }
}

/** Machine problems in a region, highest priority first. */
export function regionIssues(state: Readonly<WorldState>, region: RegionId): Issue[] {
  const out: Issue[] = [];
  for (const m of Object.values(state.machines)) {
    if (m.region !== region || m.fixed || m.maturation < 1) continue;
    const def = MACHINES[m.defId];
    if (!def) continue;
    const persisted = m.statusFor >= ISSUE_PERSIST - 1e-9;
    if (m.colony) {
      const c = m.colony;
      if ((c.dormant || c.feed < 0.5) && (persisted || c.dormant)) {
        const missing = m.status.code === 'waiting' ? resLabel(m.status.resource) : m.status.code === 'blocked' ? null : 'feed';
        if (m.status.code === 'blocked') {
          out.push({ priority: 2, kind: 'blocked', machineId: m.id, text: `${name(m)}: output full (${resLabel(m.status.resource)}) — it stopped eating`, action: `Route ${name(m)}’s ${resLabel(m.status.resource)} to ${sinkSuggestion(m.status.resource)}.` });
        } else {
          out.push({ priority: 1, kind: 'starving', machineId: m.id, text: `${name(m)}: ${c.dormant ? 'dormant' : 'starving'} — fed ${Math.round(c.feed * 100)}%, short of ${missing}`, action: `Link more ${missing} to ${name(m)} (vitality ${f1(c.vitality)}), or store some in a vacuole beside it.` });
        }
        continue;
      }
    }
    if (m.status.code === 'blocked' && persisted) {
      const r = m.status.resource;
      if (def.sealable && !m.settings.open) out.push({ priority: 2, root: true, kind: 'blocked', machineId: m.id, text: `${name(m)}: outlet sealed — gas is backing up`, action: `Open the sealed ${name(m)} (inspector → Outlet).` });
      else if (def.gasLeak && r === 'gas') {
        const line = Object.values(state.links).find((l) => l.source === m.id && l.sourcePort === 'gasOut');
        const down = line ? state.machines[line.target] : undefined;
        const action = !down ? `Link ${name(m)}’s Gas out to ${sinkSuggestion('gas')}.` : `${name(m)}’s gas line is backed up at ${name(down)} — clear it (open it, or add another vent).`;
        out.push({ priority: 2, kind: 'blocked', machineId: m.id, text: `${name(m)}: gas buffer full — leaking up to ${def.gasLeak.rate}/s into ${REGIONS[region].name} as pressure`, action });
      }
      else out.push({ priority: 2, kind: 'blocked', machineId: m.id, text: `${name(m)}: output full (${resLabel(r)}) for ${Math.round(m.statusFor)} s`, action: `Give ${name(m)}’s ${resLabel(r)} somewhere to go: ${sinkSuggestion(r)}.` });
    } else if (m.status.code === 'closed' && persisted) {
      out.push({ priority: 2, root: true, kind: 'blocked', machineId: m.id, text: `${name(m)}: paused by valve (${m.settings.open ? `${m.settings.mode} ${m.settings.threshold}` : 'closed by hand'})`, action: m.settings.open ? `Check ${name(m)}’s threshold (${m.settings.mode} ${m.settings.threshold}).` : `Open ${name(m)} when you want the flow back.` });
    } else if (m.status.code === 'waiting' && persisted && def.recipes.some((r) => r.kind === 'convert')) {
      // A processing machine idling for an input: unlinked is a real starvation; linked but short
      // is an upstream supply limit (listed last, never the headline recommendation).
      const port = def.ports.find((p) => p.direction === 'in' && p.pool === m.status.pool);
      const linked = port ? Object.values(state.links).some((l) => l.target === m.id && l.targetPort === port.id) : false;
      if (!linked) out.push({ priority: 1, kind: 'starving', machineId: m.id, text: `${name(m)}: nothing linked to its ${resLabel(m.status.resource)} input`, action: `Link ${resLabel(m.status.resource)} into ${name(m)}.` });
      else out.push({ priority: 5, kind: 'event', machineId: m.id, text: `${name(m)}: running at ${Math.round(m.activity * 100)}% — its ${resLabel(m.status.resource)} supply is short`, action: `More ${resLabel(m.status.resource)} reaches ${name(m)} with a bigger share at its splitter, or a stored buffer before meals.` });
    }
    if (operationalMultiplier(m) === 0 || m.integrity < 60) {
      const st = integrityStress(state, m);
      out.push({ priority: 3, kind: 'damaged', machineId: m.id, text: `${name(m)}: integrity ${Math.round(m.integrity)}%${operationalMultiplier(m) === 0 ? ' — dormant' : ''}${st ? ` (${st.cause}: −${st.rate}/s)` : ''}`, action: `Repair ${name(m)} (inspector, 2 Biomass for +30) and fix what damages it (pressure > 75, pathogens > 70 or an acid flood).` });
    }
  }
  const ev = state.host.event;
  if (ev && ev.phase === 'active') {
    const def = EVENTS[ev.id];
    const mods = activeModifiers(state);
    if (def && (mods.quietFood < 1 || mods.quietWater < 1)) out.push({ priority: 4, kind: 'event', machineId: null, text: `${def.name}: host supply food ×${mods.quietFood}, water ×${mods.quietWater}`, action: 'Let colonies draw on stored food and water until it passes.' });
    if (def && mods.pressure > 0) out.push({ priority: 4, kind: 'event', machineId: null, text: `${def.name}: host pressure ${signed(mods.pressure)}/s`, action: 'Keep vents clear until the meal passes.' });
    if (def && mods.band && mods.band.region === region) out.push({ priority: 4, kind: 'event', machineId: null, text: `${def.name}: links across ${mods.band.label} run ×${mods.linkThrottle}`, action: 'Stored feed or a route around the band keeps colonies going.' });
  }
  out.sort((a, b) => a.priority - b.priority || (b.root ? 1 : 0) - (a.root ? 1 : 0));
  return out;
}

/** Breakdown of one region's H/N/B/P/G/R with exact causes, trends and one recommendation. */
export function diagnoseRegion(state: Readonly<WorldState>, region: RegionId): RegionDiagnostics {
  const r = state.regions[region];
  const E = ENVIRONMENT;
  const d = r.derived;
  const mods = activeModifiers(state);
  const colonies = Object.values(state.machines).filter((m) => m.region === region && m.colony && m.maturation >= 1);
  const metrics: MetricLine[] = [];

  const hTarget = E.hydrationBase + E.hydrationScale * d.W;
  metrics.push({
    key: 'H',
    label: 'Hydration',
    value: r.hydration,
    trend: trend(r.hydration, r.prev.hydration),
    causes: colonies.length
      ? [`Colonies received ${Math.round(d.W * 100)}% of the water they wanted (last 15 s) → heading for ${Math.round(hTarget)}.`]
      : [`No colonies here yet, so nothing is hydrated → heading for ${E.hydrationBase}.`],
  });
  const nTarget = E.nutrientBase + E.nutrientScale * d.F + Math.min(E.nutrientAbsorbCap, E.nutrientAbsorbCap * d.a);
  metrics.push({
    key: 'N',
    label: 'Nutrients',
    value: r.nutrients,
    trend: trend(r.nutrients, r.prev.nutrients),
    causes: [
      colonies.length ? `Colonies got ${Math.round(d.F * 100)}% of their feed (last 15 s).` : 'No colonies eating here.',
      `Host uptake ${f2(d.a)}/s (adds up to +${E.nutrientAbsorbCap}) → heading for ${Math.round(nTarget)}.`,
    ],
  });
  const mucus = E.barrierMucus * Math.min(1, d.m / E.barrierMucusRef);
  const heal = E.barrierScfa * Math.min(E.barrierScfaMax, d.s / E.barrierScfaRef);
  const pTerm = E.barrierPathogen * r.pathogen;
  const gTerm = E.barrierPressure * Math.max(0, r.pressure - E.barrierPressureFree);
  const bonus = d.F > E.starterBonusFeed && r.pathogen < E.starterBonusPathogen ? E.starterBonus : 0;
  const dB = E.barrierBase + mucus + heal - pTerm - gTerm + bonus;
  const bCauses = [`Natural ${signed(E.barrierBase)}/s.`, `SCFA/sugar healing at uptake sockets ${f2(d.s)}/s → ${signed(heal)}/s (full at ${(E.barrierScfaRef * E.barrierScfaMax).toFixed(2)}/s).`, `Pathogens ${Math.round(r.pathogen)} → ${signed(-pTerm)}/s.`];
  if (gTerm > 0) bCauses.push(`Pressure above ${E.barrierPressureFree} → ${signed(-gTerm)}/s.`);
  if (mucus > 0) bCauses.push(`Mucus ${signed(mucus)}/s.`);
  if (bonus > 0) bCauses.push(`Well-fed starter bonus ${signed(bonus)}/s.`);
  bCauses.push(`Net ${signed(dB)}/s${r.barrier >= E.barrierNaturalCap - 0.5 && d.m <= 0 ? ` (capped at ${E.barrierNaturalCap} without mucus)` : ''}.`);
  metrics.push({ key: 'B', label: 'Barrier', value: r.barrier, trend: trend(r.barrier, r.prev.barrier, 0.1), causes: bCauses });
  const patches = state.patches.filter((p) => p.region === region);
  const growth = PATHOGENS.growth * (1 - r.barrier / PATHOGENS.barrierRef) * mods.pathogenGrowth;
  const pCauses = patches.length
    ? [
        `${patches.length} residual patch${patches.length > 1 ? 'es' : ''}, strongest ${Math.round(Math.max(...patches.map((p) => p.strength)))} (P = strengths ÷ ${PATHOGENS.pDivisor}).`,
        `Growth up to ${signed(growth)}/s per patch at barrier ${Math.round(r.barrier)}${mods.pathogenGrowth !== 1 ? ` (event ×${mods.pathogenGrowth})` : ''}; they decay once barrier > ${PATHOGENS.passiveDecayBarrier}.`,
      ]
    : ['No residual patches.'];
  const defended = patches.filter((p) => p.rates.defence > 0);
  if (defended.length) pCauses.push(`Defensive colonies suppress ${defended.length} patch${defended.length > 1 ? 'es' : ''} (${defended.map((p) => signed(-p.rates.defence)).join(', ')}/s; cap ${PATHOGENS.defenceCap}/s each).`);
  else if (patches.length && state.stage >= 4) pCauses.push(`No fed defensive colony within ${PATHOGENS.defenceRadius} m of a patch.`);
  const coated = patches.filter((p) => p.coated > 0);
  if (coated.length) pCauses.push(`Mucus coats ${coated.length} patch${coated.length > 1 ? 'es' : ''} (${signed(-PATHOGENS.coatRate)}/s each, ${Math.ceil(Math.max(...coated.map((p) => p.coated)))} s left).`);
  const orders = state.immune.orders.filter((o) => o.region === region);
  for (const o of orders) pCauses.push(`Immune order ${o.phase === 'travel' ? `arriving in ${Math.max(0, o.eta - o.t).toFixed(1)} s` : o.phase === 'suppress' ? `suppressing (−${o.removed.toFixed(0)} so far)` : 'retracting'}${o.emergency ? ' (director-assisted emergency dispatch)' : ''}.`);
  const ps = state.pathogen;
  if (r.pathogen > PATHOGENS.spreadP) pCauses.push(`P above ${PATHOGENS.spreadP} for ${Math.round(ps.highFor[region])} s: spreads to new tissue at ${PATHOGENS.spreadHold} s${ps.cooldown[region] > 0 ? ` (cooldown ${Math.ceil(ps.cooldown[region])} s)` : ''}.`);
  metrics.push({ key: 'P', label: 'Pathogens', value: r.pathogen, trend: trend(r.pathogen, r.prev.pathogen, 0.1), causes: pCauses });
  const leakT = E.pressureLeak * d.leak;
  const ventT = E.pressureVent * d.vent;
  const decay = E.pressureDecay * r.pressure;
  const dG = leakT - ventT - decay + d.host - d.relief;
  const gCauses = [
    d.leak > 0 ? `Gas leaking from full buffers ${f2(d.leak)}/s → ${signed(leakT)}/s.` : 'No gas leaking.',
    d.vent > 0 ? `Vents releasing ${f2(d.vent)} gas/s → ${signed(-ventT)}/s.` : 'No gas being vented.',
    `Natural settling ${signed(-decay)}/s.`,
  ];
  if (d.relief > 0) gCauses.push(`A clear vent outlet relieves ${signed(-d.relief)}/s.`);
  if (d.host !== 0) gCauses.push(`Host (event) ${signed(d.host)}/s.`);
  gCauses.push(`Net ${signed(dG)}/s.`);
  metrics.push({ key: 'G', label: 'Pressure', value: r.pressure, trend: trend(r.pressure, r.prev.pressure, 0.1), causes: gCauses });
  const capped = !colonies.some((m) => m.colony && !m.colony.dormant && m.colony.vitality >= COLONY.viableVitality && m.colony.population >= COLONY.viablePopulation && m.colony.feed >= 0.5);
  metrics.push({
    key: 'R',
    label: 'Recovery',
    value: r.recovery,
    trend: trend(r.recovery, r.recoveryTrend),
    causes: [`R = .20 H + .20 N + .25 B + .20 (100−P) + .10 (100−G) + .05 V (V = ${Math.round(d.V)}).`, capped ? `Capped at ${E.desertedCap}: no fed, viable colony here.` : 'Not capped: a fed, viable colony lives here.'],
  });

  const issues = regionIssues(state, region);
  let recommendation: string;
  const top = issues[0];
  if (top && top.priority <= 4) recommendation = top.action;
  else if (r.pressure >= 50) recommendation = 'Pressure is high: vent more gas (another vent over a bubble pool) or slow the fermenters with a valve.';
  else if (r.pathogen > 25 && r.barrier < PATHOGENS.passiveDecayBarrier) recommendation = state.stage >= 4 ? `Heal the barrier above ${PATHOGENS.passiveDecayBarrier} (mucus to the mucus repair socket, SCFA to the SCFA socket) and crowd patches out with a fed defensive colony; a charged beacon can send immune support.` : `Heal the barrier above ${PATHOGENS.passiveDecayBarrier} so the residual patches decay: send SCFA to the SCFA uptake socket.`;
  else if (colonies.length && d.W < 0.8) recommendation = 'Colonies are thirsty: link more water or keep a water vacuole beside them.';
  else if (colonies.length === 0) recommendation = `Grow a colony here: ${REGIONS[region].name} recovery stays capped at ${E.desertedCap} without one.`;
  else if (top) recommendation = top.action;
  else recommendation = 'Stable — nothing urgent. Build buffers for the next event.';
  return { region, name: REGIONS[region].name, metrics, issues, recommendation };
}

/** Top bottlenecks by total time blocked (spec §10), across accessible regions. */
export function topBottlenecks(state: Readonly<WorldState>, n = 5): Bottleneck[] {
  return Object.values(state.machines)
    .filter((m) => !m.fixed && m.blockedTime > 0 && state.regions[m.region].unlocked)
    .sort((a, b) => b.blockedTime - a.blockedTime || a.id.localeCompare(b.id))
    .slice(0, n)
    .map((m) => ({
      machineId: m.id,
      name: name(m),
      region: m.region,
      blockedSeconds: m.blockedTime,
      blockedNow: m.status.code === 'blocked',
      now: m.status.code === 'blocked' ? `Output full: ${resLabel(m.status.resource)}${MACHINES[m.defId]?.sealable && !m.settings.open ? ' (sealed)' : ''}` : 'clear now',
    }));
}
