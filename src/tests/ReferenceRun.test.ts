import { describe, expect, it } from 'vitest';
import { createNewGame } from '../sim/Entities';
import { checkInvariants } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';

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
