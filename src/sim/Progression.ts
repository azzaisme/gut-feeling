/**
 * Objectives, stage gates and neural-director teaching triggers (spec §8.3, §11, §7.1 step 6).
 * Gates are explicit predicates over authoritative counters; rewards fire once and are idempotent;
 * completed stages never roll back. Director lines fire from observed, persisting conditions.
 */
import { ECONOMY, PROGRESSION, SIM } from '../data/balance';
import { ALERT_RULES, DIRECTOR_LINES } from '../data/dialogue';
import { runFinale, runSandbox } from './Finale';
import { FINALE, FINALE_PHASES } from '../data/finale';
import { GATE_OPENS, GUIDE_STEPS, STAGE_GATES, conditionHolds, type GateCondition, type GuideStepId, type StageGateDef } from '../data/objectives';
import { viableGuilds } from './Colonies';
import { addStageSockets, unlockRegion } from './Entities';
import { intakeSites } from './HostDirector';
import { earnBiomass } from './ResourceLedger';
import { getDef } from './Pools';
import { defenceActive } from './Pathogens';
import { integrityStress, acidFlooded } from './Environment';
import { ACID_ZONES } from '../data/world';
import { REGION_IDS, type MachineState } from './types';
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
    case 'guildsViable':
      return viableGuilds(state).length;
    case 'scfaProduced':
      return scfaProducedSinceStage3(state);
    case 'pressure':
      return state.regions[c.region].pressure;
    case 'barrier':
      return state.regions[c.region].barrier;
    case 'pathogen':
      return state.regions[c.region].pathogen;
    case 'recoveryMin': {
      let min = Infinity;
      for (const id of REGION_IDS) {
        const r = state.regions[id];
        if (!r.unlocked) return 0;
        min = Math.min(min, r.recovery);
      }
      return min;
    }
    case 'stored':
      return storedIn(state, c.resource);
  }
}

/**
 * Units of a resource held in actual operational storage buffers (spec §7.3): grown vacuoles and
 * reserve vaults in open regions — not link packets, machine port buffers or currency.
 */
export function storedIn(state: Readonly<WorldState>, resource: string): number {
  let t = 0;
  for (const m of Object.values(state.machines)) {
    const def = getDef(m);
    if (!def.storage || m.maturation < 1 || !state.regions[m.region].unlocked) continue;
    if (m.settings.resource !== resource) continue;
    for (const p of def.pools) t += m.buffers[p.id] ?? 0;
  }
  return t;
}

/** Final-test readiness checklist (spec §8.3, §11.1): the Stage 5 conditions, live. */
export function finaleReadiness(state: WorldState): { label: string; value: number; target: string; ok: boolean }[] {
  const gate = gateFor(5)!;
  return gate.conditions.map((c) => {
    const v = conditionValue(state, c);
    return { label: c.label, value: v, target: 'lt' in c ? `< ${c.lt}` : 'lte' in c ? `≤ ${c.lte}` : `≥ ${c.gte}`, ok: conditionHolds(c, v) };
  });
}

/** SCFA actually produced (ledger, all regions) since Stage 3 began (spec §11: "in Stage 3 or later"). */
export function scfaProducedSinceStage3(state: Readonly<WorldState>): number {
  const base = state.progress.scfaBaseline;
  if (base === null) return 0;
  return Math.max(0, (state.ledger.produced.scfa ?? 0) - base);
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
  // Alerts are spaced ≥ 8 s apart (spec §8.2); a later one waits its turn instead of stacking.
  if (line.kind === 'alert') {
    if (d.lastAlertAt !== null && state.time - d.lastAlertAt < ALERT_RULES.gap - 1e-9) {
      if (!d.pending.includes(id)) d.pending.push(id);
      return;
    }
    d.lastAlertAt = state.time;
    const i = d.pending.indexOf(id);
    if (i >= 0) d.pending.splice(i, 1);
  }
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
    // Solved before its turn came: drop it (spec §8.3 never lecture about a solved problem).
    const i = d.pending.indexOf(id);
    if (i >= 0) d.pending.splice(i, 1);
    return;
  }
  const since = d.since[id] ?? (d.since[id] = state.time);
  const line = DIRECTOR_LINES[id];
  if (line && state.time - since >= line.persist - 1e-9) say(state, id);
}

/** Release the oldest waiting alert once the spacing allows (one per tick at most). */
function flushPendingAlerts(state: WorldState): void {
  const d = state.director;
  if (d.pending.length === 0) return;
  if (d.lastAlertAt !== null && state.time - d.lastAlertAt < ALERT_RULES.gap - 1e-9) return;
  const id = d.pending.shift()!;
  say(state, id);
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
  if (state.progress.gatesCompleted.includes(5)) return 'ready';
  if (state.progress.gatesCompleted.includes(4)) return stage5Step(state);
  if (state.progress.gatesCompleted.includes(3)) return stage4Step(state);
  if (state.progress.gatesCompleted.includes(2)) return stage3Step(state);
  if (state.progress.gatesCompleted.includes(1)) return stage2Step(state);
  if (!hasLinkInto(state, 'sugar', isColony)) return 'connectSugar';
  if (!hasLinkInto(state, 'food', (m) => getDef(m).id === 'digester')) return 'feedDigester';
  if (!digesterOutputsClear(state)) return 'clearOutputs';
  return 'stage1';
}

function stage2Step(state: WorldState): GuideStepId {
  const villus = Object.values(state.machines).filter((m) => m.region === 'villus');
  if (intakeSites(state, 'villus').length === 0 && !villus.some((m) => m.defId === 'collector')) {
    return villus.some((m) => !m.fixed) || state.time - (state.progress.regionUnlockedAt.villus ?? state.time) > 45 ? 'villusCollector' : 'reachVillus';
  }
  if (!hasLinkInto(state, 'food', (m) => m.region === 'villus' && m.defId === 'digester')) return 'villusDigester';
  const guilds = new Set(Object.values(state.machines).filter((m) => m.colony && m.colony.guild !== 'generalist').map((m) => m.colony!.guild));
  if (guilds.size === 0) return 'newGuild';
  const needsSink = Object.values(state.machines).some((m) => m.colony && getDef(m).ports.some((p) => p.direction === 'out' && !Object.values(state.links).some((l) => l.source === m.id && l.sourcePort === p.id)));
  if (needsSink) return 'byproducts';
  return 'stage2';
}

const linkedOut = (state: WorldState, id: string, port: string) => Object.values(state.links).some((l) => l.source === id && l.sourcePort === port);

function stage3Step(state: WorldState): GuideStepId {
  const basin = Object.values(state.machines).filter((m) => m.region === 'basin');
  const fermenters = basin.filter((m) => m.defId === 'fermenter');
  if (intakeSites(state, 'basin').length === 0 && !basin.some((m) => m.defId === 'collector')) {
    return basin.some((m) => !m.fixed) || state.time - (state.progress.regionUnlockedAt.basin ?? state.time) > 45 ? 'basinCollector' : 'reachBasin';
  }
  if (fermenters.length === 0) {
    return hasLinkInto(state, 'food', (m) => m.region === 'basin' && m.defId === 'digester') ? 'fermenter' : 'basinDigester';
  }
  if (!fermenters.some((f) => hasLinkFrom(state, f.id, 'fibreIn', 'in') && hasLinkFrom(state, f.id, 'waterIn', 'in'))) return 'fermenter';
  if (!fermenters.every((f) => linkedOut(state, f.id, 'gasOut'))) return 'ventGas';
  if (!fermenters.every((f) => linkedOut(state, f.id, 'scfaOut') && linkedOut(state, f.id, 'wasteOut'))) return 'scfaUptake';
  return 'stage3';
}

function stage4Step(state: WorldState): GuideStepId {
  const distal = Object.values(state.machines).filter((m) => m.region === 'distal');
  if (intakeSites(state, 'distal').length === 0 && !distal.some((m) => m.defId === 'collector')) {
    return distal.some((m) => !m.fixed && !m.gifted) || state.time - (state.progress.regionUnlockedAt.distal ?? state.time) > 45 ? 'distalCollector' : 'reachDistal';
  }
  if (state.stats.ordersDispatched === 0) return 'markPatch';
  const machines = Object.values(state.machines);
  if (!machines.some((m) => m.defId === 'mucusGland' && linkedOut(state, m.id, 'mucusOut'))) return 'mucusGland';
  if (!machines.some((m) => defenceActive(m))) return 'defensiveColony';
  return 'stage4';
}

function stage5Step(state: WorldState): GuideStepId {
  const machines = Object.values(state.machines);
  if (!machines.some((m) => m.defId === 'reserveVault')) return 'vault';
  if (!machines.some((m) => m.defId === 'nutrientMixer')) return 'mixer';
  if (!hasLinkInto(state, 'mixed', (m) => !!getDef(m).storage)) return 'mixedFeed';
  if (!machines.some((m) => m.regulator && m.regulator.rules.length > 0)) return 'regulator';
  return 'stage5';
}

function hasLinkFrom(state: WorldState, id: string, port: string, _dir: 'in'): boolean {
  return Object.values(state.links).some((l) => l.target === id && l.targetPort === port);
}

export function guideStepDef(id: GuideStepId) {
  return GUIDE_STEPS.find((g) => g.id === id) ?? GUIDE_STEPS[0]!;
}

export function runProgression(state: WorldState): void {
  // Host emergency construction reserve (spec §6.2): explicit, capped, shown in the HUD.
  if (state.biomass < ECONOMY.emergencyCap) {
    earnBiomass(state, 'emergency', Math.min(ECONOMY.emergencyRate * SIM.dt, ECONOMY.emergencyCap - state.biomass));
  }

  flushPendingAlerts(state);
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
  // First water deficit in any accessible region with colonies (spec §8.3).
  const thirsty = REGION_IDS.some((id) => {
    const r = state.regions[id];
    return r.unlocked && r.derived.W < 0.6 && machines.some((m) => m.region === id && m.colony && m.maturation >= 1);
  });
  when(state, 'waterDeficit', state.host.quiet && thirsty);
  if (state.progress.firstBiomassAt !== null) say(state, 'firstBiomass');
  when(state, 'colonyStarving', state.host.quiet && machines.some((m) => m.colony && m.maturation >= 1 && m.colony.feed < 0.3 && m.status.code !== 'blocked'));
  when(state, 'byproductBlocked', machines.some((m) => m.colony && m.status.code === 'blocked'));
  when(state, 'recyclerResidual', machines.some((m) => m.defId === 'waterRecycler' && m.status.code === 'blocked' && m.status.resource === 'residualWaste'));

  // Villus forest arrival and its water warning (spec §11 Stage 2 sequence).
  const vAt = state.progress.regionUnlockedAt.villus;
  if (vAt !== undefined) {
    if (state.time - vAt >= 8) say(state, 'villusArrival');
    when(state, 'waterWarning', state.time - vAt >= 30 && (intakeSites(state, 'villus').length === 0 || state.regions.villus.hydration < 45));
  }
  // Fermentation basin (spec §8.3 Stage 3 line; pressure and leakage warnings).
  const bAt = state.progress.regionUnlockedAt.basin;
  if (bAt !== undefined && state.time - bAt >= 6) say(state, 'basinArrival');
  when(state, 'fermenterLeaking', machines.some((m) => m.defId === 'fermenter' && m.status.code === 'blocked' && m.status.resource === 'gas'));
  when(state, 'pressureHigh', REGION_IDS.some((id) => state.regions[id].unlocked && state.regions[id].pressure > 50));
  when(state, 'ventSealed', machines.some((m) => m.defId === 'gasVent' && !m.settings.open && (m.buffers.gas ?? 0) > 0.5));
  // Distal colon, pathogens and immunity (spec §8.3 Stage 4 line, §9).
  const dAt = state.progress.regionUnlockedAt.distal;
  if (dAt !== undefined && state.time - dAt >= 6) say(state, 'distalArrival');
  if (machines.some((m) => m.beacon && !m.gifted && m.beacon.charge >= 100 - 1e-9)) say(state, 'beaconReady');
  if (state.immune.orders.some((o) => o.phase === 'travel' && o.t <= SIM.dt + 1e-9)) say(state, 'orderDispatched');
  if (state.immune.completed > 0) say(state, 'orderDone');
  const lastSpread = state.pathogen.spreads[state.pathogen.spreads.length - 1];
  if (lastSpread && Math.abs(lastSpread.time - state.time) < 1e-9) say(state, 'patchSpread');
  if (state.immune.offer && Math.abs(state.immune.offer.offeredAt - state.time) < 1e-9) say(state, 'emergencyOffer');
  when(state, 'integrityLow', machines.some((m) => !m.fixed && m.maturation >= 1 && m.integrity < 50 && integrityStress(state, m) !== null));
  if (ACID_ZONES.some((z) => acidFlooded(state, z))) say(state, 'acidFlood');
  if (REGION_IDS.some((id) => state.regions[id].unlocked && state.regions[id].derived.m > 0)) say(state, 'mucusFilm');
  if (state.patches.some((p) => p.rates.defence > 0)) say(state, 'defenceHolding');
  if (state.progress.discoveredNodes.includes('node-outlet')) say(state, 'outletReached');
  // Stage 5 (spec §8.3): the line, and the regulator preset tutorial offered in the inspector.
  const g4 = state.progress.gateTimes['gate-4'];
  if (g4 !== undefined && state.time - g4 >= 8) say(state, 'stage5Arrival');
  if (machines.some((m) => m.regulator && m.maturation >= 1 && m.regulator.rules.length === 0)) say(state, 'regulatorTutorial');
  if (machines.some((m) => m.control && !m.control.override)) say(state, 'regulatorWorking');
  when(state, 'valveOverride', machines.some((m) => m.control?.override));
  if (machines.some((m) => m.defId === 'nutrientMixer' && (m.buffers.mixed ?? 0) > 0.5)) say(state, 'mixedFirst');
  // Event forecasts and results (spec §8.2 HUD + director).
  if (ev && ev.id !== 'firstMeal' && ev.phase === 'forecast') {
    const specific = `${ev.id}Forecast`;
    if (DIRECTOR_LINES[specific]) say(state, specific);
    else say(state, 'eventForecast');
  }
  const last = state.host.results[state.host.results.length - 1];
  if (last && last.id !== 'firstMeal' && Math.abs(last.time - state.time) < 1e-9) say(state, last.success ? 'eventBuffered' : 'eventStruggled');

  // First viability of each new guild pays AP once (spec §6.4).
  for (const g of viableGuilds(state)) {
    if (g === 'generalist' || state.progress.guildsRewarded.includes(g)) continue;
    state.progress.guildsRewarded.push(g);
    state.adaptationPoints += PROGRESSION.firstGuildAP;
    say(state, 'newGuildViable');
  }

  // Recovery payoff moments (spec §11 table).
  if (machines.some((m) => m.region === 'niche' && m.colony && m.maturation >= 1 && m.colony.vitality >= 60 && m.colony.feed > 0)) say(state, 'firstColonyGlow');
  if (state.regions.villus.unlocked && state.regions.villus.recovery >= 65 && machines.some((m) => m.region === 'villus' && m.colony && m.colony.feed > 0.5)) say(state, 'villiUpright');
  if (state.regions.basin.unlocked && state.regions.basin.recovery >= 65 && machines.some((m) => m.region === 'basin' && m.defId === 'fermenter' && m.activity > 0.2)) say(state, 'basinBubbling');

  // Final test (spec §8.3 before finale, §11.1 phases and result) and the sandbox (§11.2).
  const g5 = state.progress.gateTimes['gate-5'];
  if (g5 !== undefined && state.time - g5 >= 12) say(state, 'beforeFinale');
  const fin = state.finale;
  const prevStatus = fin.status;
  const prevElapsed = fin.elapsed;
  runFinale(state);
  if (fin.status === 'forecast' && Math.abs(fin.forecastLeft - (FINALE.forecastSeconds - SIM.dt)) < 1e-6) say(state, 'finaleForecast');
  if (fin.status === 'running') {
    for (const ph of FINALE_PHASES) {
      const startedNow = prevStatus === 'forecast' ? ph.from === 0 : prevElapsed < ph.from - 1e-9 && fin.elapsed >= ph.from - 1e-9;
      if (startedNow) say(state, ph.id === 'dinner' ? 'finaleDinner' : ph.id === 'sleep' ? 'finaleSleep' : ph.id === 'dry' ? 'finaleDry' : 'finaleNormal');
    }
  }
  if (prevStatus === 'running' && fin.status === 'won') say(state, 'finaleWon');
  if (prevStatus === 'running' && fin.status === 'failed') say(state, 'finaleFailed');
  if (state.sandbox.active) {
    say(state, 'sandboxStart');
    const before = state.sandbox.completed.length;
    runSandbox(state);
    if (state.sandbox.completed.length > before) say(state, 'sandboxGoalDone');
  }

  // Stage gates: hold counters with a 1 s grace for harmless flicker (spec §11); idempotent.
  const gate = gateFor(state.stage);
  if (gate && !state.progress.gatesCompleted.includes(gate.stage)) {
    const met = gate.conditions.every((c) => conditionHolds(c, conditionValue(state, c)));
    const key = `gate-${gate.stage}`;
    const p = state.progress;
    if (met) {
      p.holds[key] = (p.holds[key] ?? 0) + SIM.dt;
      p.graces[key] = 0;
    } else if ((p.holds[key] ?? 0) > 0) {
      p.graces[key] = (p.graces[key] ?? 0) + SIM.dt;
      if (p.graces[key]! > PROGRESSION.holdGrace + 1e-9) {
        p.holds[key] = 0;
        p.graces[key] = 0;
      }
    }
    if (met && (p.holds[key] ?? 0) >= gate.holdSeconds - 1e-9) completeGate(state, gate);
  }
}

function completeGate(state: WorldState, gate: StageGateDef): void {
  if (state.progress.gatesCompleted.includes(gate.stage)) return;
  state.progress.gatesCompleted.push(gate.stage);
  state.progress.gateTimes[`gate-${gate.stage}`] = state.time;
  state.adaptationPoints += gate.reward.ap;
  state.stage = gate.stage + 1;
  if (gate.reward.stipend > 0) earnBiomass(state, 'stipend', gate.reward.stipend);
  const opens = GATE_OPENS[gate.stage];
  if (opens) {
    if (!state.progress.openGates.includes(opens.gate)) state.progress.openGates.push(opens.gate);
    if (opens.unlocks) unlockRegion(state, opens.unlocks);
  }
  addStageSockets(state, state.stage);
  // Stage 3 counts only SCFA produced from now on (spec §11 "in Stage 3 or later").
  if (state.stage === 3 && state.progress.scfaBaseline === null) state.progress.scfaBaseline = state.ledger.produced.scfa ?? 0;
  // The new stage's authored first event is timed from its region's opening, not a stale gap.
  if (!state.host.event) state.host.scheduler.nextAt = null;
  if (gate.stage === 1) say(state, 'stage1Complete');
  if (gate.stage === 2) say(state, 'stage2Complete');
  if (gate.stage === 3) say(state, 'stage3Complete');
  if (gate.stage === 4) say(state, 'stage4Complete');
  if (gate.stage === 5) say(state, 'stage5Complete');
}

/** Global health (spec §7.2): mean recovery over accessible regions. */
export function globalHealth(state: Readonly<WorldState>): number {
  let t = 0;
  let n = 0;
  for (const id of REGION_IDS) {
    const r = state.regions[id];
    if (!r.unlocked) continue;
    t += r.recovery;
    n++;
  }
  return n ? t / n : 0;
}
