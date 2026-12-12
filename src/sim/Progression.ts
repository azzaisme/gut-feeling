/**
 * Objectives, stage gates and neural-director teaching triggers (spec §8.3, §11, §7.1 step 6).
 * Gates are explicit predicates over authoritative counters; rewards fire once and are idempotent;
 * completed stages never roll back. Director lines fire from observed, persisting conditions.
 */
import { ECONOMY, SIM } from '../data/balance';
import { DIRECTOR_LINES } from '../data/dialogue';
import { GUIDE_STEPS, STAGE_GATES, type GateCondition, type GuideStepId, type StageGateDef } from '../data/objectives';
import { earnBiomass } from './ResourceLedger';
import { getDef } from './Pools';
import type { MachineState } from './types';
import type { WorldState } from './WorldState';

export function conditionValue(state: WorldState, c: GateCondition): number {
  switch (c.metric) {
    case 'sugarDelivered':
      return state.progress.sugarDelivered[c.region];
    case 'colonyVitality': {
      let best = 0;
      for (const m of Object.values(state.machines)) {
        if (m.region !== c.region || !m.colony || m.colony.dormant || m.maturation < 1) continue;
        if (m.colony.feed <= 0) continue;
        best = Math.max(best, m.colony.vitality);
      }
      return best;
    }
  }
}

export function gateFor(stage: number): StageGateDef | undefined {
  return STAGE_GATES.find((g) => g.stage === stage);
}

function say(state: WorldState, id: string): void {
  const line = DIRECTOR_LINES[id];
  if (!line) return;
  const d = state.director;
  const last = d.shown[id];
  if (last !== undefined && (line.once || state.time - last < line.cooldown)) return;
  d.shown[id] = state.time;
  d.seq += 1;
  d.messages.push({ seq: d.seq, id, text: line.text, time: state.time });
  if (d.messages.length > 24) d.messages.splice(0, d.messages.length - 24);
}

/** Say `id` once its condition has held for the line's persist time. */
function when(state: WorldState, id: string, condition: boolean): void {
  const d = state.director;
  if (!condition) {
    delete d.since[id];
    return;
  }
  const since = d.since[id] ?? (d.since[id] = state.time);
  const line = DIRECTOR_LINES[id];
  if (line && state.time - since >= line.persist - 1e-9) say(state, id);
}

const isColony = (m: MachineState) => !!m.colony;

export function hasLinkInto(state: WorldState, resource: string, pred: (m: MachineState) => boolean): boolean {
  for (const l of Object.values(state.links)) {
    const t = state.machines[l.target];
    if (l.resource === resource && t && pred(t)) return true;
  }
  return false;
}

/** All of a digester's component outputs have somewhere to go. */
function digesterOutputsClear(state: WorldState): boolean {
  const digesters = Object.values(state.machines).filter((m) => m.defId === 'digester');
  if (digesters.length === 0) return false;
  return digesters.every((d) => ['aminoOut', 'lipidOut', 'fibreOut'].every((p) => Object.values(state.links).some((l) => l.source === d.id && l.sourcePort === p)));
}

/** Current guided step, derived from observed state (never stored, never forgeable). */
export function currentGuideStep(state: WorldState): GuideStepId {
  if (state.progress.gatesCompleted.includes(1)) return 'expand';
  if (!hasLinkInto(state, 'sugar', isColony)) return 'connectSugar';
  if (!hasLinkInto(state, 'food', (m) => getDef(m).id === 'digester')) return 'feedDigester';
  if (!digesterOutputsClear(state)) return 'clearOutputs';
  return 'stage1';
}

export function guideStepDef(id: GuideStepId) {
  return GUIDE_STEPS.find((g) => g.id === id) ?? GUIDE_STEPS[0]!;
}

export function runProgression(state: WorldState): void {
  // Host emergency construction reserve (spec §6.2): explicit, capped, shown in the HUD.
  if (state.biomass < ECONOMY.emergencyCap) {
    earnBiomass(state, 'emergency', Math.min(ECONOMY.emergencyRate * SIM.dt, ECONOMY.emergencyCap - state.biomass));
  }

  const o = state.opening;
  if (o.arrived) say(state, 'arrival');
  if (o.dropletDone) say(state, 'droplet');
  if (!o.guidedSugarDone && hasLinkInto(state, 'sugar', isColony)) {
    o.guidedSugarDone = true;
    for (const m of Object.values(state.machines)) if (m.colony || m.defId === 'digester') m.awake = true;
    say(state, 'firstConnection');
  }
  if (o.guidedSugarDone && !hasLinkInto(state, 'food', (m) => m.defId === 'digester')) when(state, 'feedDigester', state.time - (state.director.shown.firstConnection ?? state.time) > 4);
  const ev = state.host.event;
  if (ev?.id === 'firstMeal' && ev.phase === 'forecast') say(state, 'mealForecast');
  if (ev?.id === 'firstMeal' && ev.phase === 'active') say(state, 'mealActive');
  if (state.host.results.some((r) => r.id === 'firstMeal')) say(state, 'mealOver');

  const machines = Object.values(state.machines);
  when(state, 'firstBlocked', machines.some((m) => m.defId === 'digester' && m.status.code === 'blocked'));
  when(state, 'collectorSpill', state.host.spilling);
  const niche = state.regions.niche;
  when(state, 'waterDeficit', state.host.quiet && niche.derived.W < 0.6 && machines.some((m) => m.colony && m.maturation >= 1));
  if (state.progress.firstBiomassAt !== null) say(state, 'firstBiomass');
  when(state, 'colonyStarving', state.host.quiet && machines.some((m) => m.colony && m.maturation >= 1 && m.colony.feed < 0.3));

  // Stage gates (idempotent; never roll back).
  const gate = gateFor(state.stage);
  if (gate && !state.progress.gatesCompleted.includes(gate.stage)) {
    const met = gate.conditions.every((c) => conditionValue(state, c) >= c.gte - 1e-9);
    const key = `gate-${gate.stage}`;
    const held = met ? (state.progress.holds[key] ?? 0) + SIM.dt : 0;
    state.progress.holds[key] = held;
    if (met && held >= gate.holdSeconds) completeGate(state, gate);
  }
}

function completeGate(state: WorldState, gate: StageGateDef): void {
  if (state.progress.gatesCompleted.includes(gate.stage)) return;
  state.progress.gatesCompleted.push(gate.stage);
  state.progress.gateTimes[`gate-${gate.stage}`] = state.time;
  state.adaptationPoints += gate.reward.ap;
  state.stage = gate.stage + 1;
  if (gate.reward.stipend > 0) earnBiomass(state, 'stipend', gate.reward.stipend);
  if (gate.stage === 1 && !state.progress.openGates.includes('niche-outlet')) state.progress.openGates.push('niche-outlet');
  if (gate.stage === 1) say(state, 'stage1Complete');
}
