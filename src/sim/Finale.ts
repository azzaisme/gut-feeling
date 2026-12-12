/**
 * Final six-minute resilience test (spec §11.1) and the post-game sandbox (§11.2). Pure TypeScript.
 *
 * Lifecycle: idle → (StartFinale at the console, readiness = the Stage 5 criteria again) → forecast
 * (30 s, outside the test) → running (Dinner 0–90, Quiet sleep 90–180, Dry/stress 180–270, Return to
 * normal 270–360) → evaluation at t = 360 over the previous 30 s → won (locked once, Stage 6 gate)
 * or failed (Retry restores the immutable pre-test checkpoint exactly; Return to Building keeps the
 * post-test state, ends the modifiers and restores the ordinary scheduler, with no repeat rewards).
 *
 * The regular event scheduler is suspended from Begin until the result. Phase modifiers are derived
 * from `finale.elapsed` every tick (never stored), so they end exactly when the test ends.
 */
import { FINALE, FINALE_PHASES, INTERVENTION_COMMANDS, SANDBOX, SANDBOX_GOALS, type FinalePhaseDef, type SandboxGoalDef } from '../data/finale';
import { SIM } from '../data/balance';
import { EVENTS } from '../data/events';
import { REGIONS } from '../data/regions';
import { conditionHolds } from '../data/objectives';
import { isFedViable } from './Colonies';
import { conditionValue, gateFor, globalHealth, storedIn } from './Progression';
import { earnBiomass } from './ResourceLedger';
import { decodeSave } from './SaveCodec';
import { REGION_IDS, type RegionId } from './types';
import type { FinaleAttempt, FinaleMetric, WorldState } from './WorldState';
import type { EventCategory } from './types';

const SAMPLE_COUNT = Math.round(FINALE.windowSeconds / SIM.dt);

export function finaleActive(state: Readonly<WorldState>): boolean {
  return state.finale.status === 'forecast' || state.finale.status === 'running';
}

/** The phase in force at the current test time (null outside the running test). */
export function currentPhase(state: Readonly<WorldState>): { def: FinalePhaseDef; index: number; left: number } | null {
  const f = state.finale;
  if (f.status !== 'running') return null;
  const t = Math.min(f.elapsed, FINALE.duration - 1e-9);
  const index = FINALE_PHASES.findIndex((p) => t >= p.from - 1e-9 && t < p.to - 1e-9);
  const def = FINALE_PHASES[index] ?? FINALE_PHASES[FINALE_PHASES.length - 1]!;
  return { def, index: Math.max(0, index), left: def.to - f.elapsed };
}

/** Readiness rows for the console (spec §11.1 "readiness requires Stage 5 criteria again"). */
export function finaleReadinessRows(state: Readonly<WorldState>): { label: string; value: string; ok: boolean }[] {
  const rows: { label: string; value: string; ok: boolean }[] = [];
  rows.push({ label: 'Stage 5 complete (console awake)', value: state.progress.gatesCompleted.includes(5) ? 'yes' : 'no', ok: state.progress.gatesCompleted.includes(5) });
  const gate = gateFor(5);
  if (gate) {
    for (const c of gate.conditions) {
      const v = conditionValue(state as WorldState, c);
      const target = 'lt' in c ? `< ${c.lt}` : 'lte' in c ? `≤ ${c.lte}` : `≥ ${c.gte}`;
      rows.push({ label: c.label, value: `${v.toFixed(0)} (${target})`, ok: conditionHolds(c, v) });
    }
  }
  return rows;
}

/** Why Begin is refused right now, or null. */
export function finaleStartProblem(state: Readonly<WorldState>): string | null {
  const f = state.finale;
  if (!state.progress.gatesCompleted.includes(5)) return 'The final test opens when Stage 5 is complete.';
  if (f.status === 'won' || f.wonAt !== null) return 'The final test is already won — the ecosystem runs itself now.';
  if (f.status === 'forecast' || f.status === 'running') return 'The final test is already under way.';
  if (f.status === 'failed') return 'Choose Retry or Return to Building first.';
  const missing = finaleReadinessRows(state).filter((r) => !r.ok);
  if (missing.length) return `Not ready: ${missing.map((r) => r.label).join(', ')}.`;
  return null;
}

/** StartFinale command (validated, atomic). The caller saves the immutable checkpoint right after. */
export function startFinale(state: WorldState): string | null {
  const why = finaleStartProblem(state);
  if (why) return why;
  const f = state.finale;
  // The ordinary host day gives way to the test: a pending or running event is set aside without a
  // result (no reward, no penalty) and the scheduler stays suspended until the test is decided.
  state.host.event = null;
  state.host.scheduler.nextAt = null;
  f.status = 'forecast';
  f.forecastLeft = FINALE.forecastSeconds;
  f.elapsed = 0;
  f.attempt += 1;
  f.samples = [];
  f.sampleCursor = 0;
  f.sampleCount = 0;
  f.interventions = 0;
  f.result = null;
  return null;
}

/** ReturnToBuilding command: keep the post-test state, end modifiers, restore the scheduler. */
export function returnToBuilding(state: WorldState): string | null {
  if (state.finale.status !== 'failed') return 'There is no failed test to return from.';
  state.finale.status = 'idle';
  state.finale.elapsed = 0;
  state.finale.forecastLeft = 0;
  state.host.scheduler.nextAt = null;
  return null;
}

/** BeginSandbox command: continue the ecosystem from the winning state (spec §11.2). */
export function beginSandbox(state: WorldState): string | null {
  if (state.finale.wonAt === null) return 'The sandbox opens after the final test is won.';
  if (state.sandbox.active) return null;
  state.sandbox.active = true;
  state.sandbox.startedAt = state.time;
  state.sandbox.held = 0;
  state.sandbox.grace = 0;
  state.sandbox.lastResultAt = state.time;
  state.host.scheduler.nextAt = null;
  return null;
}

/** Count a successful player command as an intervention while the test runs (results, achievement). */
export function noteCommand(state: WorldState, type: string): void {
  if (state.finale.status === 'running' && INTERVENTION_COMMANDS.has(type)) state.finale.interventions += 1;
}

/** Host supply of the running phase (called from the host step, before the tick's transfers). */
export function finaleSupply(state: Readonly<WorldState>): { food: number; water: number; composition: FinalePhaseDef['composition'] } | null {
  const ph = currentPhase(state);
  if (!ph) return null;
  let water = ph.def.waterRate;
  if (ph.def.waterBoost && state.finale.elapsed - ph.def.from < ph.def.waterBoost.seconds - 1e-9) water += ph.def.waterBoost.rate;
  if (ph.def.foodRate <= 0 && water <= 0) return null;
  return { food: ph.def.foodRate, water, composition: ph.def.composition };
}

/** Adaptive-regulator category (spec §10): the next phase is "forecast" in the last 30 s of a phase. */
export function finaleCategory(state: Readonly<WorldState>): { category: EventCategory; name: string; phase: string } | null {
  const f = state.finale;
  if (f.status === 'forecast') return { category: 'meal', name: 'Final test: Dinner', phase: 'forecast' };
  const ph = currentPhase(state);
  if (!ph) return null;
  const next = FINALE_PHASES[ph.index + 1];
  if (next && ph.left <= FINALE.forecastSeconds + 1e-9 && next.category) return { category: next.category, name: `Final test: ${next.name}`, phase: 'forecast' };
  if (ph.def.category) return { category: ph.def.category, name: `Final test: ${ph.def.name}`, phase: 'active' };
  return null;
}

function guildColonies(state: Readonly<WorldState>, guild: string): number {
  let n = 0;
  for (const m of Object.values(state.machines)) {
    if (!m.colony || m.colony.guild !== guild || m.maturation < 1 || !state.regions[m.region].unlocked) continue;
    if (isFedViable(m.colony)) n++;
  }
  return n;
}

function sampleAverage(state: Readonly<WorldState>): number | null {
  const f = state.finale;
  if (f.sampleCount === 0) return null;
  let t = 0;
  for (let i = 0; i < f.sampleCount; i++) t += f.samples[i] ?? 0;
  return t / f.sampleCount;
}

/**
 * The final check's criteria (spec §11.1), evaluated live (HUD readiness) or at t = 360.
 * Global recovery uses the average over the last 30 s once the last-30-s samples exist.
 */
export function finaleMetrics(state: Readonly<WorldState>): FinaleMetric[] {
  const avg = sampleAverage(state);
  const g = avg ?? globalHealth(state);
  const out: FinaleMetric[] = [];
  out.push({ id: 'globalRecovery', label: avg === null ? 'Global recovery (now)' : 'Global recovery (last 30 s avg)', value: g, target: `≥ ${FINALE.minGlobalRecovery}`, ok: g >= FINALE.minGlobalRecovery - 1e-9 });
  for (const guild of FINALE.guilds) {
    const n = guildColonies(state, guild);
    out.push({ id: `guild-${guild}`, label: `${guild[0]!.toUpperCase()}${guild.slice(1)} guild: viable fed colonies`, value: n, target: '≥ 1', ok: n >= 1 });
  }
  for (const r of REGION_IDS) {
    const p = state.regions[r].pathogen;
    out.push({ id: `pathogen-${r}`, label: `${REGIONS[r].name} pathogen load`, value: p, target: `≤ ${FINALE.maxPathogen}`, ok: p <= FINALE.maxPathogen + 1e-9 });
  }
  for (const r of REGION_IDS) {
    const rv = state.regions[r].recovery;
    out.push({ id: `recovery-${r}`, label: `${REGIONS[r].name} recovery`, value: rv, target: `≥ ${FINALE.minRegionRecovery}`, ok: rv >= FINALE.minRegionRecovery - 1e-9 });
  }
  return out;
}

function weakestSystem(state: Readonly<WorldState>, metrics: readonly FinaleMetric[]): string {
  const bad = metrics.filter((m) => !m.ok);
  if (bad.length) return bad.map((m) => `${m.label} ${m.value.toFixed(0)} (needs ${m.target})`).join('; ');
  let worst: RegionId = 'niche';
  for (const r of REGION_IDS) if (state.regions[r].recovery < state.regions[worst].recovery) worst = r;
  return `${REGIONS[worst].name} (recovery ${Math.round(state.regions[worst].recovery)}) was the tightest`;
}

/**
 * Advance the test clock and evaluate (called at the end of each tick, step 6). Result locks once
 * per attempt; the win locks once per save (Stage 6 gate, idempotent).
 */
export function runFinale(state: WorldState): void {
  const f = state.finale;
  if (f.status === 'forecast') {
    f.forecastLeft = Math.max(0, f.forecastLeft - SIM.dt);
    if (f.forecastLeft <= 1e-9) {
      f.status = 'running';
      f.elapsed = 0;
    }
    return;
  }
  if (f.status !== 'running') return;
  f.elapsed = Math.min(FINALE.duration, f.elapsed + SIM.dt);
  if (f.elapsed > FINALE.duration - FINALE.windowSeconds + 1e-9) {
    if (f.samples.length < SAMPLE_COUNT) f.samples.push(globalHealth(state));
    else f.samples[f.sampleCursor] = globalHealth(state);
    f.sampleCursor = (f.sampleCursor + 1) % SAMPLE_COUNT;
    f.sampleCount = Math.min(SAMPLE_COUNT, f.sampleCount + 1);
  }
  if (f.elapsed >= FINALE.duration - 1e-9) evaluate(state);
}

function evaluate(state: WorldState): void {
  const f = state.finale;
  if (f.result && f.result.attempt === f.attempt) return; // exactly once per attempt
  const metrics = finaleMetrics(state);
  const success = metrics.every((m) => m.ok);
  const result: FinaleAttempt = { attempt: f.attempt, success, time: state.time, metrics, interventions: f.interventions, weakest: weakestSystem(state, metrics) };
  f.result = result;
  f.history.push(result);
  if (f.history.length > FINALE.historyCap) f.history.splice(0, f.history.length - FINALE.historyCap);
  if (success) {
    f.status = 'won';
    if (f.wonAt === null) {
      f.wonAt = state.time;
      f.minimalIntervention = f.interventions <= FINALE.minimalInterventions;
      // Stage 6 (Bioengineering) completes once; the stage stays 6 (spec §11 table).
      if (!state.progress.gatesCompleted.includes(6)) state.progress.gatesCompleted.push(6);
      state.progress.gateTimes['gate-6'] = state.time;
    }
  } else {
    f.status = 'failed';
  }
}

/**
 * Retry from checkpoint (spec §11.1): the pre-test checkpoint is restored exactly — world,
 * currencies and RNG — and only the attempt bookkeeping (attempt count and history, which describe
 * the player's tries rather than the world) carries over. The test starts again from its forecast.
 */
export function retryFromCheckpoint(checkpoint: string, current: Readonly<WorldState>): WorldState {
  const r = decodeSave(checkpoint);
  if (!r.ok) throw new Error(`checkpoint unusable: ${r.error}`);
  const s = r.state;
  if (s.finale.status !== 'forecast') throw new Error('checkpoint is not a pre-test checkpoint');
  s.finale.attempt = current.finale.attempt + 1;
  s.finale.history = current.finale.history.map((h) => ({ ...h, metrics: h.metrics.map((m) => ({ ...m })) }));
  return s;
}

// ------------------------------------------------------------------ sandbox goals

export function sandboxGoal(state: Readonly<WorldState>): SandboxGoalDef {
  return SANDBOX_GOALS[state.sandbox.goal % SANDBOX_GOALS.length]!;
}

export function sandboxMetric(state: Readonly<WorldState>, g: SandboxGoalDef): number {
  switch (g.metric) {
    case 'minRecovery':
      return Math.min(...REGION_IDS.map((r) => state.regions[r].recovery));
    case 'maxPathogen':
      return Math.max(...REGION_IDS.map((r) => state.regions[r].pathogen));
    case 'minHydration':
      return Math.min(...REGION_IDS.map((r) => state.regions[r].hydration));
    case 'viableColonies': {
      let n = 0;
      for (const m of Object.values(state.machines)) if (m.colony && m.maturation >= 1 && isFedViable(m.colony)) n++;
      return n;
    }
    case 'storedWater':
      return storedIn(state, 'water');
    case 'storedMixed':
      return storedIn(state, 'mixed');
    case 'globalRecovery':
      return globalHealth(state);
  }
}

export function sandboxHolds(state: Readonly<WorldState>, g: SandboxGoalDef): boolean {
  const v = sandboxMetric(state, g);
  if (g.gte !== undefined && v < g.gte - 1e-9) return false;
  if (g.lte !== undefined && v > g.lte + 1e-9) return false;
  return true;
}

function completeGoal(state: WorldState, g: SandboxGoalDef): void {
  const sb = state.sandbox;
  sb.completed.push(g.id);
  earnBiomass(state, 'event', SANDBOX.goalBiomass);
  sb.goal = (sb.goal + 1) % SANDBOX_GOALS.length;
  sb.held = 0;
  sb.grace = 0;
  sb.lastResultAt = state.time;
}

/** SkipSandboxGoal command: rotate to the next optional goal (nothing is compulsory). */
export function skipSandboxGoal(state: WorldState): string | null {
  if (!state.sandbox.active) return 'Sandbox goals appear after the final test.';
  const sb = state.sandbox;
  sb.goal = (sb.goal + 1) % SANDBOX_GOALS.length;
  sb.held = 0;
  sb.grace = 0;
  sb.lastResultAt = state.time;
  return null;
}

/** Optional rotating goals (spec §11.2); no compulsory unlocks. Called at step 6. */
export function runSandbox(state: WorldState): void {
  const sb = state.sandbox;
  if (!sb.active) return;
  const g = sandboxGoal(state);
  if (g.kind === 'hold') {
    if (sandboxHolds(state, g)) {
      sb.held += SIM.dt;
      sb.grace = 0;
    } else if (sb.held > 0) {
      sb.grace += SIM.dt;
      if (sb.grace > 1 + 1e-9) {
        sb.held = 0;
        sb.grace = 0;
      }
    }
    if (sb.held >= g.seconds - 1e-9) completeGoal(state, g);
    return;
  }
  // Event goal: while an event of the category is active the predicate must hold; judged at its result.
  const ev = state.host.event;
  if (ev && ev.phase === 'active') {
    const cat = eventCategoryOf(ev.id);
    if (cat === g.category && !sandboxHolds(state, g)) sb.grace = 1; // broken during the event
  }
  const newer = state.host.results.filter((r) => r.time > sb.lastResultAt + 1e-9);
  if (newer.length) {
    sb.lastResultAt = state.time;
    for (const r of newer) {
      if (eventCategoryOf(r.id) !== g.category) continue;
      if (sb.grace === 0 && sandboxHolds(state, g)) completeGoal(state, g);
      else sb.grace = 0; // try again at the next one
      break;
    }
  }
}

function eventCategoryOf(id: string): EventCategory | null {
  return EVENTS[id]?.category ?? null;
}
