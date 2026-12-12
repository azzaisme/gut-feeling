import { describe, expect, it } from 'vitest';
import { createNewGame } from '../sim/Entities';
import { checkInvariants } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';
import { runReferenceCampaign } from '../testing/referenceStage2';
import { viableGuilds } from '../sim/Colonies';
import { globalHealth } from '../sim/Progression';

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
