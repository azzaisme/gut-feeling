import { beforeAll, describe, expect, it } from 'vitest';
import { createNewGame } from '../sim/Entities';
import { Simulation } from '../sim/Simulation';
import { decodeSave, encodeSave } from '../sim/SaveCodec';
import { activeModifiers } from '../sim/EventModifiers';
import { forecastCategory } from '../sim/Automation';
import { currentPhase, finaleMetrics, finaleStartProblem, finaleSupply, retryFromCheckpoint, sandboxGoal } from '../sim/Finale';
import { FINALE, FINALE_PHASES, SANDBOX, SANDBOX_GOALS } from '../data/finale';
import { DIRECTOR_LINES, ALERT_RULES } from '../data/dialogue';
import { runFinaleHandsOff, runReferenceToFinale, undersizeCommands } from '../testing/referenceFinale';
import { checkInvariants } from '../sim/ResourceLedger';
import type { WorldState } from '../sim/WorldState';
import type { LinkState } from '../sim/types';

const load = (text: string): Simulation => {
  const r = decodeSave(text);
  if (!r.ok) throw new Error(r.error);
  return new Simulation(r.state);
};
const strip = (s: WorldState) => {
  const c = JSON.parse(encodeSave(s)) as { state: WorldState };
  c.state.finale.attempt = 0;
  c.state.finale.history = [];
  return JSON.stringify(c.state);
};

describe('Final six-minute resilience test (spec §11.1)', () => {
  /** Healthy reference factory, a tick after Begin (forecast running), plus its checkpoint. */
  let healthy: { at: string; checkpoint: string };
  /** Undersized factory, a tick after Begin, its checkpoint and the storage links it stripped. */
  let small: { at: string; checkpoint: string; stripped: LinkState[] };

  beforeAll(() => {
    const a = new Simulation(createNewGame('finale-healthy'));
    const ra = runReferenceToFinale(a);
    expect(ra.begunAt).not.toBeNull();
    healthy = { at: encodeSave(a.state), checkpoint: a.checkpoint! };
    const b = new Simulation(createNewGame('finale-small'));
    let stripped: LinkState[] = [];
    const rb = runReferenceToFinale(b, { undersized: true }, (s) => {
      if (stripped.length === 0 && s.finale.status === 'idle' && s.progress.gatesCompleted.includes(5)) {
        const ids = new Set(undersizeCommands(s).map((c) => (c as { id: string }).id));
        stripped = Object.values(s.links).filter((l) => ids.has(l.id)).map((l) => ({ ...l }));
      }
    });
    expect(rb.begunAt).not.toBeNull();
    small = { at: encodeSave(b.state), checkpoint: b.checkpoint!, stripped };
  }, 120_000);

  it('Begin needs Stage 5 complete and its criteria met again; cannot start twice', () => {
    const fresh = createNewGame('early');
    expect(finaleStartProblem(fresh)).toMatch(/Stage 5/);
    const sim = new Simulation(fresh);
    sim.enqueue({ type: 'StartFinale' });
    sim.tick();
    expect(sim.view.lastCommandResults[0]).toMatchObject({ ok: false });
    expect(sim.checkpoint).toBeNull();
    const run = load(healthy.at);
    expect(run.state.finale.status).toBe('forecast');
    run.enqueue({ type: 'StartFinale' });
    run.tick();
    expect(run.view.lastCommandResults[0]).toMatchObject({ ok: false, reason: expect.stringMatching(/under way/) });
    // Readiness is the Stage 5 criteria: break storage and Begin is refused with the reason.
    const cp = decodeSave(healthy.checkpoint);
    if (!cp.ok) throw new Error(cp.error);
    const w = cp.state;
    w.finale.status = 'idle';
    w.finale.attempt = 0;
    for (const m of Object.values(w.machines)) if (m.defId === 'reserveVault' && m.settings.resource === 'mixed') m.buffers.store = 0;
    expect(finaleStartProblem(w)).toMatch(/Not ready: .*mixed/i);
  });

  it('the checkpoint is the exact pre-test state at Begin, with the scheduler suspended and any host event set aside', () => {
    const cp = decodeSave(healthy.checkpoint);
    expect(cp.ok).toBe(true);
    if (!cp.ok) return;
    expect(cp.state.finale.status).toBe('forecast');
    expect(cp.state.finale.forecastLeft).toBe(FINALE.forecastSeconds);
    expect(cp.state.host.event).toBeNull();
    const sim = load(healthy.checkpoint);
    const events = new Set<string>();
    for (let i = 0; i < (FINALE.forecastSeconds + FINALE.duration) * 4 + 4; i++) {
      sim.tick();
      if (sim.state.host.event) events.add(sim.state.host.event.id);
    }
    expect([...events]).toEqual([]); // regular scheduler suspended for the whole test
  });

  it('phase boundaries, exact modifiers and intake follow the §11.1 table; adaptive regulators see the phases as forecasts', () => {
    const sim = load(healthy.checkpoint);
    const seen: Record<string, { at: number; mods: ReturnType<typeof activeModifiers>; supply: ReturnType<typeof finaleSupply> }> = {};
    const boostEnds: number[] = [];
    let lastWater = -1;
    const cats: Record<string, string> = {};
    while (sim.state.finale.status === 'forecast' || sim.state.finale.status === 'running') {
      const s = sim.state;
      expect(activeModifiers(s).demand).toBe(s.finale.status === 'running' && currentPhase(s)?.def.id === 'dry' ? 1.1 : 1);
      const ph = currentPhase(s);
      if (ph && !seen[ph.def.id]) seen[ph.def.id] = { at: s.finale.elapsed, mods: activeModifiers(s), supply: finaleSupply(s) };
      const w = finaleSupply(s)?.water ?? 0;
      if (lastWater > 0 && w === 0) boostEnds.push(s.finale.elapsed);
      lastWater = w;
      const fc = forecastCategory(s);
      cats[`${s.finale.status}:${Math.floor(s.finale.elapsed)}`] = fc ? `${fc.category}/${fc.phase}` : 'none';
      sim.tick();
    }
    expect(Object.keys(seen)).toEqual(['dinner', 'sleep', 'dry', 'normal']);
    expect(seen.dinner!.at).toBe(0);
    expect(seen.sleep!.at).toBe(90);
    expect(seen.dry!.at).toBe(180);
    expect(seen.normal!.at).toBe(270);
    expect(seen.dinner!.supply).toMatchObject({ food: 2.5, water: 0.35 });
    expect(seen.dinner!.supply!.composition).toEqual({ sugar: 0.35, amino: 0.2, lipid: 0.15, fibre: 0.3 });
    expect(seen.sleep!.mods).toMatchObject({ quietFood: 0.35, quietWater: 0.65, pathogenGrowth: 0.75, hydration: 0, demand: 1 });
    expect(seen.sleep!.supply).toBeNull();
    expect(seen.dry!.mods).toMatchObject({ quietFood: 1, quietWater: 0.35, hydration: -0.15, demand: 1.1, pathogenGrowth: 1.25 });
    expect(seen.normal!.mods).toMatchObject({ quietFood: 1, quietWater: 1, pathogenGrowth: 1, hydration: 0, demand: 1 });
    expect(seen.normal!.supply).toMatchObject({ food: 0, water: 0.5 });
    // Dinner's water stops at 90; the Return-to-normal +0.5 water ends after its first 30 s.
    expect(boostEnds).toEqual([90, 300]);
    // Forecast lookahead for adaptive regulators: the last 30 s of a phase forecast the next one.
    expect(cats['forecast:0']).toBe('meal/forecast');
    expect(cats['running:10']).toBe('meal/active');
    expect(cats['running:70']).toBe('sleep/forecast');
    expect(cats['running:150']).toBe('dry/forecast');
    expect(cats['running:200']).toBe('dry/active');
    expect(cats['running:300']).toBe('none');
    // All temporary modifiers end with the test.
    expect(activeModifiers(sim.state)).toMatchObject({ quietFood: 1, quietWater: 1, pathogenGrowth: 1, hydration: 0, demand: 1, pressure: 0 });
    expect(FINALE_PHASES.map((p) => [p.from, p.to])).toEqual([[0, 90], [90, 180], [180, 270], [270, 360]]);
  });

  it('evaluation predicate: average global recovery over the last 30 s ≥ 75, three guilds, every P ≤ 35, no R < 55', () => {
    const sim = load(healthy.checkpoint);
    runFinaleHandsOff(sim);
    const s = sim.state;
    const ids = finaleMetrics(s).map((m) => m.id);
    expect(ids).toEqual(['globalRecovery', 'guild-generalist', 'guild-fibre', 'guild-protein', 'pathogen-niche', 'pathogen-villus', 'pathogen-basin', 'pathogen-distal', 'recovery-niche', 'recovery-villus', 'recovery-basin', 'recovery-distal']);
    expect(s.finale.sampleCount).toBe(FINALE.windowSeconds * 4);
    const avg = s.finale.samples.reduce((a, b) => a + b, 0) / s.finale.samples.length;
    expect(s.finale.result!.metrics[0]!.value).toBeCloseTo(avg, 9);
    // Each criterion flips the predicate on its own.
    const probe = (mutate: (w: WorldState) => void, id: string) => {
      const w = decodeSave(encodeSave(s));
      if (!w.ok) throw new Error(w.error);
      mutate(w.state);
      const m = finaleMetrics(w.state).find((x) => x.id === id)!;
      expect(m.ok, id).toBe(false);
    };
    probe((w) => (w.finale.samples = w.finale.samples.map(() => 74.9)), 'globalRecovery');
    probe((w) => {
      for (const m of Object.values(w.machines)) if (m.colony?.guild === 'protein') m.colony.feed = 0.4;
    }, 'guild-protein');
    probe((w) => (w.regions.basin.pathogen = 35.5), 'pathogen-basin');
    probe((w) => (w.regions.villus.recovery = 54.9), 'recovery-villus');
    const ok = decodeSave(encodeSave(s));
    if (!ok.ok) throw new Error(ok.error);
    ok.state.regions.basin.pathogen = 35;
    ok.state.regions.villus.recovery = 55;
    expect(finaleMetrics(ok.state).find((m) => m.id === 'pathogen-basin')!.ok).toBe(true);
    expect(finaleMetrics(ok.state).find((m) => m.id === 'recovery-villus')!.ok).toBe(true);
  });

  it('success locks exactly once: Stage 6 gate once, result never re-evaluated, interventions counted', () => {
    const sim = load(healthy.checkpoint);
    runFinaleHandsOff(sim);
    const s = sim.state;
    expect(s.finale.status).toBe('won');
    expect(s.finale.result!.success).toBe(true);
    expect(s.finale.wonAt).toBe(s.time - 0.25); // evaluated inside the tick that reached t = 360
    expect(s.progress.gatesCompleted).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s.finale.minimalIntervention).toBe(true);
    const result = JSON.stringify(s.finale.result);
    const ap = s.adaptationPoints;
    for (let i = 0; i < 400; i++) sim.tick();
    expect(JSON.stringify(s.finale.result)).toBe(result);
    expect(s.finale.history).toHaveLength(1);
    expect(s.progress.gatesCompleted.filter((g) => g === 6)).toHaveLength(1);
    expect(s.adaptationPoints).toBe(ap);
    sim.enqueue({ type: 'StartFinale' });
    sim.tick();
    expect(sim.view.lastCommandResults[0]).toMatchObject({ ok: false });
    expect(s.director.messages.some((m) => m.id === 'finaleWon' && m.text === DIRECTOR_LINES.finaleWon!.text)).toBe(true);
    // Interventions: commands that change the factory during the running test are counted.
    const t = load(healthy.checkpoint);
    while (t.state.finale.status !== 'running') t.tick();
    t.enqueue({ type: 'FastTravel', node: 'node-niche' }); // walking about is not an intervention
    t.enqueue({ type: 'PlaceMachine', defId: 'vacuole', position: [6.5, 0, 4.5], yaw: 0 });
    t.tick();
    expect(t.state.finale.interventions).toBe(1);
  });

  it('failure (undersized factory) reports specific failed metrics; exactly once per attempt', () => {
    const sim = load(small.at);
    runFinaleHandsOff(sim);
    const s = sim.state;
    expect(s.finale.status).toBe('failed');
    const failed = s.finale.result!.metrics.filter((m) => !m.ok);
    expect(failed.length).toBeGreaterThan(0);
    expect(s.finale.result!.weakest).toContain(failed[0]!.label);
    expect(s.progress.gatesCompleted).not.toContain(6);
    expect(s.finale.wonAt).toBeNull();
    const before = JSON.stringify(s.finale);
    for (let i = 0; i < 200; i++) sim.tick();
    expect(JSON.stringify(s.finale)).toBe(before);
    expect(s.director.messages.some((m) => m.id === 'finaleFailed')).toBe(true);
  });

  it('Retry restores the checkpoint exactly (world, currencies, RNG) with no repeated payout, unlimited times', () => {
    const sim = load(small.at);
    runFinaleHandsOff(sim);
    const failedState = sim.state;
    const restored = retryFromCheckpoint(small.checkpoint, failedState);
    expect(restored.finale.attempt).toBe(failedState.finale.attempt + 1);
    expect(restored.finale.history).toHaveLength(1);
    expect(strip(restored)).toBe(strip(decodeSave(small.checkpoint).ok ? (decodeSave(small.checkpoint) as { state: WorldState }).state : restored));
    const cp = (decodeSave(small.checkpoint) as { state: WorldState }).state;
    expect(restored.rng).toEqual(cp.rng);
    expect(restored.biomass).toBe(cp.biomass);
    expect(restored.adaptationPoints).toBe(cp.adaptationPoints);
    expect(restored.time).toBe(cp.time);
    // The retried test replays the same world deterministically (same RNG) to the same result.
    const again = new Simulation(restored);
    runFinaleHandsOff(again);
    expect(again.state.finale.status).toBe('failed');
    expect(again.state.finale.result!.metrics).toEqual(failedState.finale.result!.metrics);
    expect(again.state.finale.history).toHaveLength(2);
    // Third attempt: still allowed.
    const third = retryFromCheckpoint(small.checkpoint, again.state);
    expect(third.finale.attempt).toBe(3);
    expect(third.finale.history).toHaveLength(2);
    expect(() => retryFromCheckpoint('{"broken":', again.state)).toThrow();
  });

  it('Return to Building keeps the post-test state, ends modifiers, restores the scheduler, pays nothing; rebuild → Begin → win', () => {
    const sim = load(small.at);
    runFinaleHandsOff(sim);
    const s = sim.state;
    const ap = s.adaptationPoints;
    const time = s.time;
    const machines = Object.keys(s.machines).length;
    sim.enqueue({ type: 'ReturnToBuilding' });
    sim.tick();
    expect(sim.view.lastCommandResults[0]).toMatchObject({ ok: true });
    expect(s.finale.status).toBe('idle');
    expect(s.time).toBe(time + 0.25); // the actual post-test world continues, nothing restored
    expect(Object.keys(s.machines)).toHaveLength(machines);
    expect(activeModifiers(s)).toMatchObject({ quietFood: 1, quietWater: 1, demand: 1, hydration: 0, pathogenGrowth: 1 });
    expect(s.adaptationPoints).toBe(ap);
    sim.enqueue({ type: 'ReturnToBuilding' });
    sim.tick();
    expect(sim.view.lastCommandResults[0]).toMatchObject({ ok: false });
    // The ordinary scheduler is back: a host event arrives within a few minutes.
    let event = false;
    for (let i = 0; i < 4 * 240 && !event; i++) {
      sim.tick();
      event = !!s.host.event;
    }
    expect(event).toBe(true);
    // Rebuild what was stripped (real commands), wait for readiness, Begin again and win.
    for (const l of small.stripped) sim.enqueue({ type: 'ConnectPorts', source: l.source, sourcePort: l.sourcePort, target: l.target, targetPort: l.targetPort });
    sim.tick();
    expect(sim.view.lastCommandResults.filter((r) => !r.ok)).toEqual([]);
    let waited = 0;
    while (finaleStartProblem(s) && waited < 900) {
      sim.tick();
      waited += 0.25;
    }
    expect(finaleStartProblem(s)).toBeNull();
    sim.enqueue({ type: 'StartFinale' });
    sim.tick();
    expect(sim.checkpoint).not.toBeNull();
    runFinaleHandsOff(sim);
    expect(s.finale.status).toBe('won');
    expect(s.finale.history.map((h) => h.success)).toEqual([false, true]);
    expect(checkInvariants(s).ok).toBe(true);
  });

  it('a save taken mid-test resumes at the exact phase and reaches the same result', () => {
    const sim = load(healthy.checkpoint);
    while (sim.state.finale.status !== 'running' || sim.state.finale.elapsed < 200) sim.tick();
    const mid = encodeSave(sim.state);
    const resumed = load(mid);
    expect(currentPhase(resumed.state)!.def.id).toBe('dry');
    expect(resumed.state.finale.elapsed).toBe(200);
    runFinaleHandsOff(sim);
    runFinaleHandsOff(resumed);
    expect(encodeSave(resumed.state)).toBe(encodeSave(sim.state));
  });

  it('sandbox: only after the win; seeded host events return; optional goals rotate, pay a little and never unlock anything', () => {
    const early = load(small.at);
    early.enqueue({ type: 'BeginSandbox' });
    early.tick();
    expect(early.view.lastCommandResults[0]).toMatchObject({ ok: false });
    const sim = load(healthy.checkpoint);
    runFinaleHandsOff(sim);
    const s = sim.state;
    sim.enqueue({ type: 'BeginSandbox' });
    sim.tick();
    expect(s.sandbox.active).toBe(true);
    expect(sandboxGoal(s).id).toBe(SANDBOX_GOALS[0]!.id);
    sim.enqueue({ type: 'SkipSandboxGoal' });
    sim.tick();
    expect(sandboxGoal(s).id).toBe(SANDBOX_GOALS[1]!.id);
    sim.enqueue({ type: 'SkipSandboxGoal' });
    sim.tick();
    expect(sandboxGoal(s).id).toBe('cleanColon');
    const stage = s.stage;
    const gates = s.progress.gatesCompleted.slice();
    const bio0 = s.biomass;
    const events = new Set<string>();
    for (let i = 0; i < 4 * 900; i++) {
      sim.tick();
      if (s.host.event) events.add(s.host.event.id);
    }
    expect(events.size).toBeGreaterThan(0);
    expect(s.stage).toBe(stage);
    expect(s.progress.gatesCompleted).toEqual(gates);
    // The healthy factory completes at least one optional goal in 15 minutes (each pays a little Biomass).
    expect(s.sandbox.completed.length).toBeGreaterThan(0);
    expect(s.ledger.biomassEarned.event ?? 0).toBeGreaterThanOrEqual(SANDBOX.goalBiomass);
    expect(s.biomass).toBeGreaterThan(bio0 - 1);
    expect(decodeSave(encodeSave(s)).ok).toBe(true);
  });
});

describe('Neural dialogue pacing (spec §8.2, §8.3)', () => {
  it('non-urgent warnings persist ≥ 5 s, repeat at most every 60 s; urgent hazards are immediate', () => {
    for (const l of Object.values(DIRECTOR_LINES)) {
      if (l.kind === 'alert') {
        expect(l.persist, l.id).toBeGreaterThanOrEqual(ALERT_RULES.persist);
        expect(l.cooldown, l.id).toBeGreaterThanOrEqual(ALERT_RULES.repeatSuppress);
      }
    }
    expect(DIRECTOR_LINES.acidFlood!.kind).toBe('urgent');
    expect(DIRECTOR_LINES.collectorSpill!.kind).toBe('alert');
    // Every §8.3 authored line exists verbatim in spirit.
    expect(DIRECTOR_LINES.firstBlocked!.text).toBe('Nutrients are piling up. Give the output somewhere to go.');
    expect(DIRECTOR_LINES.waterDeficit!.text).toBe('Hydration is falling. Save some of the next water pulse.');
    expect(DIRECTOR_LINES.basinArrival!.text).toBe('The new community can break down fibre. We need a safe route for what it releases.');
    expect(DIRECTOR_LINES.distalArrival!.text).toMatch(/There is still a pocket of infection. Mark it and I.ll send immune support./);
    expect(DIRECTOR_LINES.stage5Arrival!.text).toMatch(/You don.t need to be everywhere at once. Teach the valves when to open./);
    expect(DIRECTOR_LINES.beforeFinale!.text).toMatch(/A full day is coming. Let.s see what your ecosystem can do without constant intervention./);
    expect(DIRECTOR_LINES.finaleWon!.text).toBe('Stable. The system can take it from here.');
  });

  it('alerts are spaced ≥ 8 s apart across a whole campaign, and a solved warning that was waiting is dropped', () => {
    const a = new Simulation(createNewGame('pacing'));
    const r = runReferenceToFinale(a);
    expect(r.begunAt).not.toBeNull();
    const alerts = a.state.director.messages.filter((m) => DIRECTOR_LINES[m.id]?.kind === 'alert');
    for (let i = 1; i < alerts.length; i++) expect(alerts[i]!.time - alerts[i - 1]!.time).toBeGreaterThanOrEqual(ALERT_RULES.gap - 1e-9);
    // Payoff moments of the §11 table were voiced.
    expect(Object.keys(a.state.director.shown)).toEqual(expect.arrayContaining(['firstColonyGlow', 'villiUpright', 'basinBubbling', 'stage5Complete', 'beforeFinale', 'finaleForecast']));
  }, 60_000);
});
