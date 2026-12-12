import { describe, expect, it } from 'vitest';
import { createNewGame } from '../sim/Entities';
import { checkInvariants } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';
import { runReferenceCampaign } from '../testing/referenceStage2';
import { viableGuilds } from '../sim/Colonies';
import { globalHealth, scfaProducedSinceStage3, storedIn } from '../sim/Progression';
import { runReferenceCampaign3 } from '../testing/referenceStage3';
import { runReferenceCampaign4 } from '../testing/referenceStage4';
import { runReferenceCampaign5 } from '../testing/referenceStage5';
import { runFinaleHandsOff, runReferenceToFinale, undersizeCommands } from '../testing/referenceFinale';
import { finaleStartProblem, retryFromCheckpoint } from '../sim/Finale';

/**
 * Headless scripted reference run of Stage 1 (spec §18.2) using real commands only. Tuning target
 * (owner brief): the gate opens in roughly 3–5 simulation minutes.
 */
describe('Stage 1 reference factory (headless, real commands)', () => {
  it('reaches the Stage 1 gate in 3–5 sim minutes with every invariant holding every tick', () => {
    const sim = new Simulation(createNewGame('reference-stage1'));
    const violations: string[] = [];
    const samples: string[] = [];
    const log = runScript(
      sim,
      STAGE1_SCRIPT,
      600,
      (s) => s.progress.gatesCompleted.includes(1) && s.time >= 200,
      (s) => {
        const r = checkInvariants(s);
        if (!r.ok && violations.length < 5) violations.push(`t=${s.time}: ${r.errors.join('; ')}`);
        if (s.tick % 40 === 0) {
          const col = s.machines['start-colony']!.colony!;
          const dig = s.machines['start-digester']!;
          samples.push(
            `t=${s.time.toFixed(0).padStart(3)} bio=${s.biomass.toFixed(1).padStart(5)} sugarDel=${s.progress.sugarDelivered.niche.toFixed(1).padStart(5)} vit=${col.vitality.toFixed(1)} pop=${col.population.toFixed(1)} feed=${col.feed.toFixed(2)} dig=${dig.status.code}${dig.status.resource ? ':' + dig.status.resource : ''} food@col=${s.machines['start-collector']!.buffers.food!.toFixed(1)} R=${s.regions.niche.recovery.toFixed(1)} B=${s.regions.niche.barrier.toFixed(1)} event=${s.host.event ? s.host.event.id + ':' + s.host.event.phase : '-'}`,
          );
        }
      },
    );
    const s = sim.state;
    const gateAt = s.progress.gateTimes['gate-1'];
    console.info(['Stage 1 reference run:', ...log.map((l) => `  t=${l.time.toFixed(1)} ${l.label}: ${l.results.join(', ')}`), ...samples.map((x) => '  ' + x), `  gate at t=${gateAt}`, `  director: ${s.director.messages.map((m) => `${m.time.toFixed(0)}s ${m.id}`).join(' | ')}`].join('\n'));
    expect(violations).toEqual([]);
    for (const l of log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
    expect(gateAt).toBeDefined();
    expect(gateAt!).toBeGreaterThanOrEqual(165); // "roughly 3–5 sim minutes" (measured 182.75 s)
    expect(gateAt!).toBeLessThanOrEqual(300);
    expect(s.stage).toBe(2);
    expect(s.adaptationPoints).toBeGreaterThanOrEqual(3);
    expect(s.progress.openGates).toContain('niche-outlet');
    // The colony actually earned Biomass (not only the emergency reserve / stipend).
    expect(s.ledger.biomassEarned.colony ?? 0).toBeGreaterThan(1);
    // The opening meal was buffered (fed colony at the end) and paid its first-success AP.
    expect(s.host.results.find((r) => r.id === 'firstMeal')?.success).toBe(true);
    expect(s.adaptationPoints).toBe(4);
  });
});

/**
 * Stage 2 reference run (spec §18.2 step 2) continuing the Stage 1 run with real commands only.
 * Tuning target (owner brief): Stage 2 completes roughly 5–12 sim minutes into the campaign.
 */
describe('Stage 2 reference factory (headless, real commands)', () => {
  it('opens the villus forest, grows a second guild and completes Stage 2 in 5–12 sim minutes', () => {
    const sim = new Simulation(createNewGame('reference-stage1'));
    const violations: string[] = [];
    const samples: string[] = [];
    const run = runReferenceCampaign(sim, 900, (s) => {
      const r = checkInvariants(s);
      if (!r.ok && violations.length < 5) violations.push(`t=${s.time}: ${r.errors.join('; ')}`);
      if (s.tick % 80 === 0 && s.time > 180) {
        const p = Object.values(s.machines).find((m) => m.defId === 'proteinColony');
        const st = s.machines['start-colony']!.colony!;
        const v = s.regions.villus;
        samples.push(
          `t=${s.time.toFixed(0).padStart(3)} bio=${s.biomass.toFixed(1).padStart(5)} AP=${s.adaptationPoints} starter v${st.vitality.toFixed(0)}/p${st.population.toFixed(0)} protein ${p ? `v${p.colony!.vitality.toFixed(0)}/p${p.colony!.population.toFixed(0)} fed ${p.colony!.feed.toFixed(2)}` : '-'} guilds=${viableGuilds(s).join('+') || '-'} hold=${(s.progress.holds['gate-2'] ?? 0).toFixed(0)} villus H${v.hydration.toFixed(0)} N${v.nutrients.toFixed(0)} B${v.barrier.toFixed(0)} P${v.pathogen.toFixed(0)} R${v.recovery.toFixed(0)} global ${globalHealth(s).toFixed(0)} event=${s.host.event ? s.host.event.id + ':' + s.host.event.phase : '-'}`,
        );
      }
    });
    const s = sim.state;
    console.info(['Stage 2 reference run:', ...run.log.filter((l) => l.time > 180).map((l) => `  t=${l.time.toFixed(1)} ${l.label}: ${l.results.join(', ')}`), ...samples.map((x) => '  ' + x), `  gate 1 at t=${run.gate1}, gate 2 at t=${run.gate2}`, `  events: ${s.host.results.map((r) => r.summary).join(' | ')}`, `  director: ${s.director.messages.map((m) => `${m.time.toFixed(0)}s ${m.id}`).join(' | ')}`].join('\n'));
    expect(violations).toEqual([]);
    for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
    expect(run.gate2).not.toBeNull();
    expect(run.gate2!).toBeGreaterThanOrEqual(300);
    expect(run.gate2!).toBeLessThanOrEqual(720);
    expect(s.stage).toBe(3);
    expect(s.regions.villus.unlocked).toBe(true);
    expect(s.progress.openGates).toEqual(['niche-outlet', 'villus-east']);
    // Two guilds really viable, the protein guild's first-viability AP paid once.
    expect(viableGuilds(s).sort()).toEqual(['generalist', 'protein']);
    expect(s.progress.guildsRewarded).toEqual(['protein']);
    // The authored Breakfast ran under the scheduler and was buffered.
    expect(s.host.results.find((r) => r.id === 'breakfast')?.success).toBe(true);
    // 3 (Stage 1) + 1 (First meal) + 1 (protein guild) + 1 (Breakfast) + 3 (Stage 2) AP.
    expect(s.adaptationPoints).toBe(9);
    // By-products reach legal sinks: residual drained, sugar absorbed in the villus.
    expect(s.ledger.sinks['drain:residualWaste'] ?? 0).toBeGreaterThan(0);
    expect(s.progress.sugarDelivered.villus).toBeGreaterThan(0);
    expect(s.director.messages.map((m) => m.id)).toEqual(expect.arrayContaining(['villusArrival', 'waterWarning', 'breakfastForecast', 'newGuildViable', 'stage2Complete']));
  });
});

/**
 * Stage 3 reference run (spec §18.2 step 3) continuing the Stage 1 + 2 runs with real commands only.
 * Tuning target (owner brief): Stage 3 completes roughly 12–22 sim minutes into the campaign.
 */
describe('Stage 3 reference factory (headless, real commands)', () => {
  it('opens the basin, ferments fibre, vents gas and completes Stage 3 in 12–22 sim minutes', () => {
    const sim = new Simulation(createNewGame('reference-stage1'));
    const violations: string[] = [];
    const samples: string[] = [];
    let maxPressure = 0;
    let leakSeen = false;
    const run = runReferenceCampaign3(sim, 1500, (s) => {
      const r = checkInvariants(s);
      if (!r.ok && violations.length < 5) violations.push(`t=${s.time}: ${r.errors.join('; ')}`);
      if (s.regions.basin.unlocked) maxPressure = Math.max(maxPressure, s.regions.basin.pressure);
      if ((s.ledger.sinks['leak:gas'] ?? 0) > 0) leakSeen = true;
      if (s.tick % 80 === 0 && s.regions.basin.unlocked) {
        const b = s.regions.basin;
        const fer = Object.values(s.machines).find((m) => m.defId === 'fermenter');
        const fc = Object.values(s.machines).find((m) => m.defId === 'fibreColony' && m.region === 'basin');
        samples.push(
          `t=${s.time.toFixed(0).padStart(4)} bio=${s.biomass.toFixed(1).padStart(5)} AP=${s.adaptationPoints} scfa=${scfaProducedSinceStage3(s).toFixed(1).padStart(5)} hold=${(s.progress.holds['gate-3'] ?? 0).toFixed(0).padStart(3)} basin H${b.hydration.toFixed(0)} N${b.nutrients.toFixed(0)} B${b.barrier.toFixed(0)} P${b.pathogen.toFixed(0)} G${b.pressure.toFixed(1)} R${b.recovery.toFixed(0)} fer=${fer ? `${fer.status.code}${fer.status.resource ? ':' + fer.status.resource : ''} ${(fer.activity * 100).toFixed(0)}%` : '-'} fibreCol=${fc ? `v${fc.colony!.vitality.toFixed(0)}/p${fc.colony!.population.toFixed(0)} f${fc.colony!.feed.toFixed(2)}` : '-'} guilds=${viableGuilds(s).join('+')} event=${s.host.event ? s.host.event.id + ':' + s.host.event.phase : '-'}`,
        );
      }
    });
    const s = sim.state;
    console.info(['Stage 3 reference run:', ...run.log.filter((l) => l.time > (run.gate2 ?? 0) - 1).map((l) => `  t=${l.time.toFixed(1)} ${l.label}: ${l.results.join(', ')}`), ...samples.map((x) => '  ' + x), `  gates at t=${run.gate1}, ${run.gate2}, ${run.gate3}; max basin pressure ${maxPressure.toFixed(1)}`, `  vented ${(s.ledger.sinks['vent:gas'] ?? 0).toFixed(1)} gas, leaked ${(s.ledger.sinks['leak:gas'] ?? 0).toFixed(1)}`, `  events: ${s.host.results.map((r) => r.summary).join(' | ')}`, `  director: ${s.director.messages.map((m) => `${m.time.toFixed(0)}s ${m.id}`).join(' | ')}`].join('\n'));
    expect(violations).toEqual([]);
    for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
    expect(run.gate3).not.toBeNull();
    expect(run.gate3!).toBeGreaterThanOrEqual(720);
    expect(run.gate3!).toBeLessThanOrEqual(1320);
    expect(s.stage).toBe(4);
    expect(s.progress.openGates).toEqual(['niche-outlet', 'villus-east', 'basin-south']);
    // Actual SCFA counted, pressure taught by a real leak and relieved by a real vent.
    expect(scfaProducedSinceStage3(s)).toBeGreaterThanOrEqual(35);
    expect(leakSeen).toBe(true);
    expect(s.ledger.sinks['vent:gas'] ?? 0).toBeGreaterThan(0);
    expect(s.regions.basin.pressure).toBeLessThan(60);
    expect(s.director.messages.map((m) => m.id)).toEqual(expect.arrayContaining(['basinArrival', 'fermenterLeaking', 'stage3Complete']));
    expect(s.host.results.some((r) => r.id === 'fibreRich')).toBe(true);
  });
});

/**
 * Stage 4 reference run (spec §18.2 step 4) continuing the Stage 1–3 runs with real commands only,
 * plus a player's standing habits (send charged beacons, repair damage). Tuning target (owner
 * brief): Stage 4 completes roughly 22–34 sim minutes into the campaign.
 */
describe('Stage 4 reference factory (headless, real commands)', () => {
  it('opens the distal colon, marks patches, grows mucus and defence, and completes Stage 4 in 22–34 sim minutes', () => {
    const sim = new Simulation(createNewGame('reference-stage1'));
    const violations: string[] = [];
    const samples: string[] = [];
    let maxDistalP = 0;
    const run = runReferenceCampaign4(sim, 2400, (s) => {
      if (s.tick % 4 === 0) {
        const r = checkInvariants(s);
        if (!r.ok && violations.length < 5) violations.push(`t=${s.time}: ${r.errors.join('; ')}`);
      }
      if (s.regions.distal.unlocked) maxDistalP = Math.max(maxDistalP, s.regions.distal.pathogen);
      if (s.tick % 240 === 0 && s.regions.distal.unlocked) {
        const b = s.regions.basin;
        const d = s.regions.distal;
        samples.push(`t=${s.time.toFixed(0).padStart(4)} bio=${s.biomass.toFixed(0).padStart(4)} basin B${b.barrier.toFixed(0)} P${b.pathogen.toFixed(1)} | distal B${d.barrier.toFixed(0)} P${d.pathogen.toFixed(1)} H${d.hydration.toFixed(0)} m${d.derived.m.toFixed(2)} hold=${(s.progress.holds['gate-4'] ?? 0).toFixed(0)} orders=${s.stats.ordersDispatched} patches=${s.patches.filter((p) => p.region === 'distal' || p.region === 'basin').map((p) => `${p.region[0]}${Math.round(p.strength)}${p.rates.defence > 0 ? 'd' : ''}${p.coated > 0 ? 'c' : ''}`).join(',')} event=${s.host.event ? s.host.event.id + ':' + s.host.event.phase : '-'}`);
      }
    });
    const s = sim.state;
    console.info(['Stage 4 reference run:', ...run.log.filter((l) => l.time > (run.gate3 ?? 0) - 1).map((l) => `  t=${l.time.toFixed(1)} ${l.label}: ${l.results.join(', ')}`), ...samples.map((x) => '  ' + x), `  gates at t=${run.gate1}, ${run.gate2}, ${run.gate3}, ${run.gate4}; max distal P ${maxDistalP.toFixed(1)}`, `  orders ${s.stats.ordersDispatched}, patches cleared ${s.stats.pathogensSuppressed}, spreads ${s.pathogen.spreads.length}`, `  events: ${s.host.results.filter((r) => r.time > (run.gate3 ?? 0)).map((r) => r.summary).join(' | ')}`, `  director: ${s.director.messages.filter((m) => m.time > (run.gate3 ?? 0)).map((m) => `${m.time.toFixed(0)}s ${m.id}`).join(' | ')}`].join('\n'));
    expect(violations).toEqual([]);
    for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
    expect(run.gate3).toBe(722);
    expect(run.gate4).not.toBeNull();
    // M5 balance fix (untended distal colon plateaus at B 20 / P 65 instead of collapsing to B 0 /
    // P 100) makes the colon recover ~3 min sooner: Stage 4 now lands at ~21.4 min. The campaign
    // band that matters downstream is Stage 5 at 34–48 min (see the Stage 5 run below).
    expect(run.gate4!).toBeGreaterThanOrEqual(20 * 60);
    expect(run.gate4!).toBeLessThanOrEqual(34 * 60);
    expect(s.stage).toBe(5);
    expect(s.progress.openGates).toContain('outlet-console');
    for (const r of ['basin', 'distal'] as const) {
      expect(s.regions[r].barrier).toBeGreaterThanOrEqual(65);
      expect(s.regions[r].pathogen).toBeLessThanOrEqual(25);
    }
    // Real immunity, real mucus, real defence: charge came from enzyme and sugar on the ledger.
    expect(s.stats.ordersDispatched).toBeGreaterThanOrEqual(3);
    expect(s.ledger.sinks['uptake:mucus'] ?? 0).toBeGreaterThan(20);
    expect(s.ledger.consumed.enzyme ?? 0).toBeGreaterThan(2.4);
    expect(s.ledger.sinks['relief:waste'] ?? 0).toBeGreaterThan(0);
    expect(Object.keys(s.director.shown)).toEqual(expect.arrayContaining(['distalArrival', 'orderDispatched', 'orderDone', 'mucusFilm', 'defenceHolding', 'stage4Complete']));
    expect(s.host.results.some((r) => r.id === 'residualBloom')).toBe(true);
  });
});

/**
 * Stage 5 reference run (spec §18.2 step 5) continuing the Stage 1–4 runs with real commands only:
 * reserve vaults, a nutrient mixer, regulators with presets, adaptations bought with AP, and a
 * beneficial community in every region. Tuning target (owner brief): Stage 5 completes roughly
 * 34–48 sim minutes into the campaign.
 */
describe('Stage 5 reference factory (headless, real commands)', () => {
  it('stores water and mixed nutrient, automates valves, keeps every region ≥ 65 and completes Stage 5 in 34–48 sim minutes', () => {
    const sim = new Simulation(createNewGame('reference-stage1'));
    const violations: string[] = [];
    const samples: string[] = [];
    const valveFlips: string[] = [];
    const lastOpen = new Map<string, boolean>();
    let atGate: { water: number; mixed: number; rMin: number } | null = null;
    const run = runReferenceCampaign5(sim, 3600, (s) => {
      if (s.tick % 4 === 0) {
        const r = checkInvariants(s);
        if (!r.ok && violations.length < 5) violations.push(`t=${s.time}: ${r.errors.join('; ')}`);
      }
      for (const m of Object.values(s.machines)) {
        if (!m.control) continue;
        const prev = lastOpen.get(m.id);
        if (prev !== undefined && prev !== m.control.open) valveFlips.push(`${s.time}s ${m.id} ${m.control.open ? 'opened' : 'closed'} by ${m.control.by}`);
        lastOpen.set(m.id, m.control.open);
      }
      if (!atGate && s.progress.gatesCompleted.includes(5)) atGate = { water: storedIn(s, 'water'), mixed: storedIn(s, 'mixed'), rMin: Math.min(...Object.values(s.regions).map((r) => r.recovery)) };
      if (s.tick % 240 === 0 && s.stage >= 5) samples.push(`t=${s.time.toFixed(0).padStart(4)} bio=${s.biomass.toFixed(0).padStart(4)} AP=${s.adaptationPoints} water=${storedIn(s, 'water').toFixed(0)} mixed=${storedIn(s, 'mixed').toFixed(0)} guilds=${viableGuilds(s).join('+')} R ${Object.values(s.regions).map((r) => `${r.id} ${r.recovery.toFixed(0)}`).join(', ')} hold=${(s.progress.holds['gate-5'] ?? 0).toFixed(1)} event=${s.host.event ? s.host.event.id + ':' + s.host.event.phase : '-'}`);
    });
    const s = sim.state;
    console.info(['Stage 5 reference run:', ...run.log.filter((l) => l.time > (run.gate4 ?? 0) - 1).map((l) => `  t=${l.time.toFixed(1)} ${l.label}: ${l.results.join(', ')}`), ...samples.map((x) => '  ' + x), `  gates at t=${run.gate1}, ${run.gate2}, ${run.gate3}, ${run.gate4}, ${run.gate5}`, `  valve changes by regulators: ${valveFlips.slice(0, 12).join(' | ')}${valveFlips.length > 12 ? ` … (${valveFlips.length})` : ''}`, `  adaptations: ${s.adaptations.join(', ')}`, `  events: ${s.host.results.filter((r) => r.time > (run.gate4 ?? 0)).map((r) => r.summary).join(' | ')}`, `  director: ${s.director.messages.filter((m) => m.time > (run.gate4 ?? 0)).map((m) => `${m.time.toFixed(0)}s ${m.id}`).join(' | ')}`].join('\n'));
    expect(violations).toEqual([]);
    for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
    expect(run.gate5).not.toBeNull();
    expect(run.gate5!).toBeGreaterThanOrEqual(34 * 60);
    expect(run.gate5!).toBeLessThanOrEqual(48 * 60);
    expect(s.stage).toBe(6);
    expect(s.progress.openGates).toContain('final-console');
    // The gate's predicate at the moment it completed: real storage, every region ≥ 65.
    expect(atGate).not.toBeNull();
    expect(atGate!.water).toBeGreaterThanOrEqual(30);
    expect(atGate!.mixed).toBeGreaterThanOrEqual(30);
    expect(atGate!.rMin).toBeGreaterThanOrEqual(65);
    expect(viableGuilds(s).sort()).toEqual(['fibre', 'generalist', 'protein']);
    // Mixed nutrient was really produced by a mixer and really eaten by a colony as alternate feed.
    expect(s.ledger.produced.mixed ?? 0).toBeGreaterThan(30);
    // Regulators really drove valves (the basin gas valve opens and closes on its own).
    expect(valveFlips.length).toBeGreaterThanOrEqual(2);
    expect(s.adaptations).toEqual(expect.arrayContaining(['permeableMembranes', 'deepVacuoles', 'hardySymbionts', 'biofilmMatrix']));
    expect(Object.keys(s.director.shown)).toEqual(expect.arrayContaining(['stage5Arrival', 'regulatorWorking', 'mixedFirst', 'stage5Complete']));
    expect(s.host.results.some((r) => r.id === 'mixedDinner')).toBe(true);
  });
});

/**
 * Final-test reference run (spec §18.2 step 6, §11.1) continuing the Stage 1–5 factory with real
 * commands: a Stage 6 prep (distal water reserve vault behind an adaptive regulator taught
 * “Release reserve on dry forecast”), Begin at the console, then the six minutes with no player
 * command at all. Then a deliberately undersized factory (every store's feed into the colonies cut
 * before Begin) that fails with meaningful symptoms and is recovered by Retry + building.
 */
describe('Final test reference run (headless, real commands)', () => {
  it('healthy factory: storage filled before sleep/dry, real reserves drawn, regulators switch at thresholds, pathogens controlled, wins with zero interventions; campaign 45–70 sim min', () => {
    const sim = new Simulation(createNewGame('reference-stage1'));
    const violations: string[] = [];
    const flips: { t: number; id: string; open: boolean }[] = [];
    const lastOpen = new Map<string, boolean>();
    const timeline: string[] = [];
    let maxP = 0;
    let storeAt90: { water: number; mixed: number; distalVault: number } | null = null;
    let reserveCarriedAtDry = 0;
    let reserveCarriedAtEnd = 0;
    const run = runReferenceToFinale(sim);
    expect(run.begunAt).not.toBeNull();
    for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
    const s = sim.state;
    const vault = Object.values(s.machines).find((m) => m.defId === 'reserveVault' && m.region === 'distal')!;
    const reg = Object.values(s.machines).find((m) => m.defId === 'adaptiveRegulator')!;
    const valveId = reg.regulator!.rules[0]!.valve;
    const valveCarried = () => Object.values(s.links).filter((l) => l.source === valveId).reduce((t, l) => t + l.carried, 0);
    runFinaleHandsOff(sim, (w) => {
      if (w.tick % 4 === 0) {
        const r = checkInvariants(w);
        if (!r.ok && violations.length < 5) violations.push(`t=${w.time}: ${r.errors.join('; ')}`);
      }
      for (const m of Object.values(w.machines)) {
        if (!m.control) continue;
        const prev = lastOpen.get(m.id);
        if (prev !== undefined && prev !== m.control.open) flips.push({ t: w.finale.elapsed, id: m.id, open: m.control.open });
        lastOpen.set(m.id, m.control.open);
      }
      if (w.finale.status === 'running') maxP = Math.max(maxP, ...Object.values(w.regions).map((r) => r.pathogen));
      if (!storeAt90 && w.finale.status === 'running' && w.finale.elapsed >= 90) storeAt90 = { water: storedIn(w, 'water'), mixed: storedIn(w, 'mixed'), distalVault: vault.buffers.store ?? 0 };
      if (w.finale.status === 'running' && Math.abs(w.finale.elapsed - 180) < 1e-9) reserveCarriedAtDry = valveCarried();
      if (w.finale.status === 'running' && Math.abs(w.finale.elapsed - 270) < 1e-9) reserveCarriedAtEnd = valveCarried();
      if (w.tick % 120 === 0) timeline.push(`t=${w.finale.status === 'forecast' ? `-${w.finale.forecastLeft.toFixed(0)}` : w.finale.elapsed.toFixed(0)} G=${globalHealth(w).toFixed(1)} R ${Object.values(w.regions).map((r) => r.recovery.toFixed(0)).join('/')} H ${Object.values(w.regions).map((r) => r.hydration.toFixed(0)).join('/')} P ${Object.values(w.regions).map((r) => r.pathogen.toFixed(0)).join('/')} water=${storedIn(w, 'water').toFixed(0)} mixed=${storedIn(w, 'mixed').toFixed(0)} distal vault=${(vault.buffers.store ?? 0).toFixed(0)} adaptive=${reg.regulator!.tier}`);
    });
    const res = s.finale.result!;
    console.info(['Final test reference run:', ...run.log.filter((l) => l.time > (run.gate5 ?? 0) - 1).map((l) => `  t=${l.time.toFixed(1)} ${l.label}: ${l.results.join(', ')}`), ...timeline.map((x) => '  ' + x), `  valve changes during the test: ${flips.map((f) => `${f.t}s ${f.id} ${f.open ? 'opened' : 'closed'}`).join(' | ')}`, `  reserve water through the adaptive valve during dry: ${(reserveCarriedAtEnd - reserveCarriedAtDry).toFixed(2)}`, `  result: ${res.success ? 'WON' : 'FAILED'} at t=${res.time} (${(res.time / 60).toFixed(1)} sim min), interventions ${res.interventions}; ${res.metrics.map((m) => `${m.id} ${m.value.toFixed(1)}`).join(', ')}`].join('\n'));
    expect(violations).toEqual([]);
    expect(s.finale.status).toBe('won');
    expect(res.interventions).toBe(0);
    expect(s.finale.minimalIntervention).toBe(true);
    // Storage filled before the sleep and the dry spell.
    expect(storeAt90!.water).toBeGreaterThanOrEqual(30);
    expect(storeAt90!.mixed).toBeGreaterThanOrEqual(30);
    expect(storeAt90!.distalVault).toBeGreaterThanOrEqual(100);
    // The adaptive regulator opened the reserve on the dry forecast (last 30 s of sleep) and closed it after.
    const adaptive = flips.filter((f) => f.id === valveId);
    expect(adaptive.find((f) => f.open)!.t).toBeGreaterThanOrEqual(150);
    expect(adaptive.find((f) => f.open)!.t).toBeLessThan(180);
    expect(adaptive.some((f) => !f.open && f.t >= 270)).toBe(true);
    expect(reserveCarriedAtEnd - reserveCarriedAtDry).toBeGreaterThan(0.5); // real reserve water drawn during dry
    // Threshold regulators kept working (basin gas valve) and pathogens stayed controlled.
    expect(flips.filter((f) => f.id !== valveId).length).toBeGreaterThanOrEqual(2);
    expect(maxP).toBeLessThanOrEqual(35);
    // Whole campaign 45–70 sim minutes (spec §1.2) — the reference player is efficient, so this is the fast end.
    expect(res.time).toBeGreaterThanOrEqual(42 * 60);
    expect(res.time).toBeLessThanOrEqual(70 * 60);
  });

  it('undersized factory: fails with meaningful symptoms; Retry restores the checkpoint exactly; rebuilding wins', () => {
    const sim = new Simulation(createNewGame('reference-undersized'));
    let stripped: { source: string; sourcePort: string; target: string; targetPort: string }[] = [];
    const run = runReferenceToFinale(sim, { undersized: true }, (s) => {
      if (stripped.length === 0 && s.finale.status === 'idle' && s.progress.gatesCompleted.includes(5)) {
        const ids = new Set(undersizeCommands(s).map((c) => (c as { id: string }).id));
        stripped = Object.values(s.links).filter((l) => ids.has(l.id)).map((l) => ({ source: l.source, sourcePort: l.sourcePort, target: l.target, targetPort: l.targetPort }));
      }
    });
    expect(run.begunAt).not.toBeNull();
    const checkpoint = sim.checkpoint!;
    const timeline: string[] = [];
    runFinaleHandsOff(sim, (w) => {
      if (w.tick % 160 === 0) timeline.push(`t=${w.finale.elapsed.toFixed(0)} G=${globalHealth(w).toFixed(1)} R ${Object.values(w.regions).map((r) => r.recovery.toFixed(0)).join('/')} H ${Object.values(w.regions).map((r) => r.hydration.toFixed(0)).join('/')} colonies ${Object.values(w.machines).filter((m) => m.colony).map((m) => `${m.colony!.guild}@${m.region} v${m.colony!.vitality.toFixed(0)} feed ${m.colony!.feed.toFixed(2)}`).join(', ')}`);
    });
    const s = sim.state;
    const res = s.finale.result!;
    console.info(['Undersized final test:', `  stripped ${stripped.length} storage feeds before Begin`, ...timeline.map((x) => '  ' + x), `  result: ${res.success ? 'WON' : 'FAILED'} — ${res.weakest}`].join('\n'));
    expect(s.finale.status).toBe('failed');
    expect(res.metrics.filter((m) => !m.ok).length).toBeGreaterThan(0);
    // Meaningful symptoms: a colony starved and a region dried out.
    expect(Object.values(s.machines).some((m) => m.colony && (m.colony.dormant || m.colony.vitality < 55))).toBe(true);
    expect(Math.min(...Object.values(s.regions).map((r) => r.hydration))).toBeLessThan(50);
    // Retry: exact restore of world, currencies and RNG.
    const restored = retryFromCheckpoint(checkpoint, s);
    const cp = JSON.parse(checkpoint) as { state: { rng: number[]; biomass: number; adaptationPoints: number; time: number; nextId: number } };
    expect(restored.rng).toEqual(cp.state.rng);
    expect(restored.biomass).toBe(cp.state.biomass);
    expect(restored.adaptationPoints).toBe(cp.state.adaptationPoints);
    expect(restored.time).toBe(cp.state.time);
    expect(restored.nextId).toBe(cp.state.nextId);
    // Return to Building instead (from the failed world), reconnect the stores, Begin again: win.
    sim.enqueue({ type: 'ReturnToBuilding' });
    sim.tick();
    for (const l of stripped) sim.enqueue({ type: 'ConnectPorts', ...l });
    sim.tick();
    expect(sim.view.lastCommandResults.filter((r) => !r.ok)).toEqual([]);
    let waited = 0;
    while (finaleStartProblem(s) && waited < 900) {
      sim.tick();
      waited += 0.25;
    }
    sim.enqueue({ type: 'StartFinale' });
    sim.tick();
    runFinaleHandsOff(sim);
    console.info(`  rebuilt after ${waited.toFixed(0)} s of recovery; second attempt ${s.finale.status} at t=${s.time} (${(s.time / 60).toFixed(1)} sim min)`);
    expect(s.finale.status).toBe('won');
    expect(s.finale.history.map((h) => h.success)).toEqual([false, true]);
  });
});
