import { describe, expect, it } from 'vitest';
import { MACHINES } from '../data/machines';
import { NICHE } from '../data/niche';
import { createNewGame } from '../sim/Entities';
import { earnBiomass } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';

/**
 * Fixed-tick cost in the M1 stress-ish case (~40 player machines + links on every pad, after the
 * reference Stage 1 factory). Budget (spec §15.4): tick < 8 ms p95. Headless Node, no rendering.
 */
describe('tick cost', () => {
  it('stays far below the 8 ms p95 budget with ~50 structures and ~40 links', () => {
    const sim = new Simulation(createNewGame('tick-perf'));
    runScript(sim, STAGE1_SCRIPT, 400, (s) => s.progress.gatesCompleted.includes(1));
    earnBiomass(sim.state, 'event', 2000);
    const defs = ['vacuole', 'distributor', 'relay', 'starterColony'];
    let placed = 0;
    for (const pad of NICHE.pads) {
      for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < 40; x += 3) {
        for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < 40; z += 3) {
          sim.enqueue({ type: 'PlaceMachine', defId: defs[placed % 4]!, position: [Math.round(x * 2) / 2, pad.y, Math.round(z * 2) / 2], yaw: 0 });
          if (sim.applyPending()[0]?.ok) placed++;
        }
      }
    }
    for (let i = 0; i < 20; i++) sim.tick();
    const ms = Object.values(sim.state.machines).filter((m) => !m.fixed && !m.gifted);
    for (let i = 0; i + 1 < ms.length; i++) {
      const a = ms[i]!;
      const b = ms[i + 1]!;
      const ao = MACHINES[a.defId]!.ports.find((p) => p.direction === 'out');
      const bi = MACHINES[b.defId]!.ports.find((p) => p.direction === 'in' && (p.resource === 'config' || p.resource === 'water'));
      if (!ao || !bi) continue;
      if (a.settings.resource === null) sim.enqueue({ type: 'SetMachineConfig', id: a.id, resource: 'water' });
      sim.enqueue({ type: 'ConnectPorts', source: a.id, sourcePort: ao.id, target: b.id, targetPort: bi.id });
      sim.applyPending();
    }
    const machines = Object.keys(sim.state.machines).length;
    const links = Object.keys(sim.state.links).length;
    for (let i = 0; i < 200; i++) sim.tick(); // JIT warm-up
    const samples: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const t0 = performance.now();
      sim.tick();
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const p50 = samples[Math.floor(samples.length * 0.5)]!;
    const p95 = samples[Math.floor(samples.length * 0.95)]!;
    const p99 = samples[Math.floor(samples.length * 0.99)]!;
    console.info(`tick cost: ${machines} structures, ${links} links → p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, p99 ${p99.toFixed(3)} ms`);
    expect(machines).toBeGreaterThanOrEqual(45);
    expect(links).toBeGreaterThanOrEqual(30);
    expect(p95).toBeLessThan(8);
  });
});
