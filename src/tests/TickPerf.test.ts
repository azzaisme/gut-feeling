import { describe, expect, it } from 'vitest';
import { MACHINES } from '../data/machines';
import { NICHE } from '../data/niche';
import { createNewGame } from '../sim/Entities';
import { earnBiomass } from '../sim/ResourceLedger';
import { Simulation } from '../sim/Simulation';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';
import { runReferenceCampaign } from '../testing/referenceStage2';
import { VILLUS } from '../data/villus';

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

/** M2: both regions populated (~80 structures) after the Stage 1 + 2 reference campaign. */
describe('tick cost with both regions populated (M2)', () => {
  it('stays far below the 8 ms p95 budget with ~80 structures across niche and villus', () => {
    const sim = new Simulation(createNewGame('tick-perf-m2'));
    runReferenceCampaign(sim, 900);
    earnBiomass(sim.state, 'event', 4000);
    const defs = ['vacuole', 'splitter', 'merger', 'proteinColony', 'relay', 'fibreColony', 'distributor', 'waterRecycler', 'absorptionNode', 'generalistColony'];
    let placed = 0;
    for (const pad of [...VILLUS.pads, ...NICHE.pads]) {
      let onPad = 0;
      for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < 56 && onPad < 9; x += 3) {
        for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < 56 && onPad < 9; z += 3) {
          sim.enqueue({ type: 'PlaceMachine', defId: defs[placed % defs.length]!, position: [Math.round(x * 2) / 2, pad.y, Math.round(z * 2) / 2], yaw: 0 });
          if (sim.applyPending()[0]?.ok) {
            placed++;
            onPad++;
          }
        }
      }
    }
    for (let i = 0; i < 20; i++) sim.tick();
    const ms = Object.values(sim.state.machines).filter((m) => !m.fixed && !m.gifted);
    for (let i = 0; i + 1 < ms.length; i++) {
      const a = ms[i]!;
      const b = ms[i + 1]!;
      if (a.region !== b.region) continue;
      const ao = MACHINES[a.defId]!.ports.find((p) => p.direction === 'out' && (p.resource === 'config' || p.resource === 'water'));
      const bi = MACHINES[b.defId]!.ports.find((p) => p.direction === 'in' && (p.resource === 'config' || p.resource === 'water'));
      if (!ao || !bi) continue;
      if (a.settings.resource === null && MACHINES[a.defId]!.configurable) sim.enqueue({ type: 'SetMachineConfig', id: a.id, resource: 'water' });
      sim.enqueue({ type: 'ConnectPorts', source: a.id, sourcePort: ao.id, target: b.id, targetPort: bi.id });
      sim.applyPending();
    }
    const machines = Object.keys(sim.state.machines).length;
    const links = Object.keys(sim.state.links).length;
    const villus = Object.values(sim.state.machines).filter((m) => m.region === 'villus').length;
    for (let i = 0; i < 200; i++) sim.tick();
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
    console.info(`tick cost (M2): ${machines} structures (${villus} in the villus), ${links} links → p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, p99 ${p99.toFixed(3)} ms`);
    expect(machines).toBeGreaterThanOrEqual(75);
    expect(villus).toBeGreaterThanOrEqual(25);
    expect(p95).toBeLessThan(8);
  });
});
