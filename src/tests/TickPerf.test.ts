import { runReferenceCampaign4 } from '../testing/referenceStage4';
import { runReferenceCampaign5 } from '../testing/referenceStage5';
import { DISTAL } from '../data/distal';
import { REGIONS } from '../data/regions';
import { seedPatch } from '../sim/Pathogens';
import { describe, expect, it } from 'vitest';
import { runReferenceToFinale } from '../testing/referenceFinale';
import { decodeSave, encodeSave } from '../sim/SaveCodec';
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
import { runReferenceCampaign3 } from '../testing/referenceStage3';
import { BASIN } from '../data/basin';
import { GAS_POCKETS } from '../data/world';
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

/** M3: three regions populated (~120 structures) after the Stage 1–3 reference campaign. */
describe('tick cost with three regions populated (M3)', () => {
  it('stays far below the 8 ms p95 budget with ~120 structures across niche, villus and basin', () => {
    const sim = new Simulation(createNewGame('tick-perf-m3'));
    runReferenceCampaign3(sim, 1500);
    earnBiomass(sim.state, 'event', 5000);
    const defs = ['vacuole', 'fermenter', 'splitter', 'routingValve', 'proteinColony', 'enzymeGland', 'relay', 'fibreColony', 'merger', 'distributor', 'waterRecycler', 'absorptionNode', 'generalistColony'];
    let placed = 0;
    for (const pk of GAS_POCKETS) {
      sim.enqueue({ type: 'PlaceMachine', defId: 'gasVent', position: [...pk.position], yaw: 0 });
      if (sim.applyPending()[0]?.ok) placed++;
    }
    for (const pad of [...BASIN.pads, ...VILLUS.pads, ...NICHE.pads]) {
      let onPad = 0;
      for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < 76 && onPad < 9; x += 3) {
        for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < 76 && onPad < 9; z += 3) {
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
    const by = (r: string) => Object.values(sim.state.machines).filter((m) => m.region === r).length;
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
    console.info(`tick cost (M3): ${machines} structures (niche ${by('niche')}, villus ${by('villus')}, basin ${by('basin')}), ${links} links → p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, p99 ${p99.toFixed(3)} ms`);
    expect(machines).toBeGreaterThanOrEqual(115);
    expect(by('basin')).toBeGreaterThanOrEqual(30);
    expect(p95).toBeLessThan(8);
  });
});

describe('tick cost with four regions populated (M4 stress scene)', () => {
  it('stays far below the 8 ms p95 budget with ~150 structures, ≥ 12 patches and two immune orders', () => {
    const sim = new Simulation(createNewGame('tick-perf-m4'));
    runReferenceCampaign4(sim, 2400);
    earnBiomass(sim.state, 'event', 5000);
    const defs = ['vacuole', 'mucusGland', 'defensiveColony', 'immuneBeacon', 'fermenter', 'splitter', 'routingValve', 'proteinColony', 'enzymeGland', 'relay', 'fibreColony', 'merger', 'distributor', 'waterRecycler', 'absorptionNode', 'generalistColony'];
    let placed = 0;
    for (const pk of GAS_POCKETS) {
      sim.enqueue({ type: 'PlaceMachine', defId: 'gasVent', position: [...pk.position], yaw: 0 });
      if (sim.applyPending()[0]?.ok) placed++;
    }
    for (const pad of [...DISTAL.pads, ...BASIN.pads, ...VILLUS.pads, ...NICHE.pads]) {
      let onPad = 0;
      for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < 100 && onPad < 9; x += 3) {
        for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < 100 && onPad < 9; z += 3) {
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
    const by = (r: string) => Object.values(sim.state.machines).filter((m) => m.region === r).length;
    for (let i = 0; i < 200; i++) sim.tick();
    // ≥ 12 patches (seeded on free anchors) and two orders kept going through the measurement.
    for (const r of ['distal', 'basin', 'villus'] as const) for (const a of REGIONS[r].anchors) if (sim.state.patches.length < 12) seedPatch(sim.state, a.id, 40);
    const beacons = Object.values(sim.state.machines).filter((m) => m.beacon && m.maturation >= 1);
    const reissue = () => {
      // Keep the stress scene's ≥ 12 patches alive (the healed colon clears them otherwise).
      for (const r of ['distal', 'basin', 'villus'] as const) for (const a of REGIONS[r].anchors) if (sim.state.patches.length < 12) seedPatch(sim.state, a.id, 60);
      (['distal', 'basin'] as const).forEach((r, i) => {
        const b = beacons[i];
        if (!b || sim.state.immune.orders.some((o) => o.region === r)) return;
        const p = sim.state.patches.filter((x) => x.region === r).sort((a, c) => c.strength - a.strength)[0];
        if (!p) return;
        b.beacon!.charge = 100;
        b.beacon!.cooldown = 0;
        sim.enqueue({ type: 'SendImmuneOrder', beacon: b.id, patch: p.id });
      });
    };
    let orderTicks = 0;
    const samples: number[] = [];
    for (let i = 0; i < 1200; i++) {
      reissue();
      const t0 = performance.now();
      sim.tick();
      if (sim.state.immune.orders.length >= 2) orderTicks++;
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const p50 = samples[Math.floor(samples.length * 0.5)]!;
    const p95 = samples[Math.floor(samples.length * 0.95)]!;
    const p99 = samples[Math.floor(samples.length * 0.99)]!;
    console.info(`tick cost (M4): ${machines} structures (niche ${by('niche')}, villus ${by('villus')}, basin ${by('basin')}, distal ${by('distal')}), ${links} links, ≥ 12 patches (now ${sim.state.patches.length}), two orders on ${orderTicks}/1200 ticks → p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, p99 ${p99.toFixed(3)} ms`);
    expect(machines).toBeGreaterThanOrEqual(145);
    expect(by('distal')).toBeGreaterThanOrEqual(25);
    expect(orderTicks).toBeGreaterThan(900);
    expect(p95).toBeLessThan(8);
  });
});

describe('tick cost at the full §15.4 stress scale (M5: 150+ structures, 250 links, ≥ 12 patches, 2 orders, regulators)', () => {
  it('stays below the 8 ms p95 budget', () => {
    const sim = new Simulation(createNewGame('tick-perf-m5'));
    runReferenceCampaign5(sim, 3600);
    expect(sim.state.stage).toBe(6);
    earnBiomass(sim.state, 'event', 8000);
    const defs = ['vacuole', 'distributor', 'merger', 'relay', 'splitter', 'reserveVault', 'routingValve', 'generalistColony', 'immuneBeacon', 'merger', 'fibreColony', 'distributor', 'proteinColony', 'vacuole', 'nutrientMixer', 'regulator'];
    let placed = 0;
    for (const pad of [...DISTAL.pads, ...BASIN.pads, ...VILLUS.pads, ...NICHE.pads]) {
      let onPad = 0;
      for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < 140 && onPad < 16; x += 2.5) {
        for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < 140 && onPad < 16; z += 2.5) {
          sim.enqueue({ type: 'PlaceMachine', defId: defs[placed % defs.length]!, position: [Math.round(x * 2) / 2, pad.y, Math.round(z * 2) / 2], yaw: 0 });
          if (sim.applyPending()[0]?.ok) {
            placed++;
            onPad++;
          }
        }
      }
    }
    // Small relays (membrane knots) in the gaps: more ports for the dense 250-link network.
    let relays = 0;
    for (const pad of [...DISTAL.pads, ...BASIN.pads, ...VILLUS.pads, ...NICHE.pads]) {
      let onPad = 0;
      for (let x = pad.minX + 0.75; x <= pad.maxX - 0.75 && onPad < 4 && relays < 48; x += 1.5) {
        for (let z = pad.minZ + 0.75; z <= pad.maxZ - 0.75 && onPad < 4 && relays < 48; z += 1.5) {
          sim.enqueue({ type: 'PlaceMachine', defId: 'relay', position: [Math.round(x * 2) / 2, pad.y, Math.round(z * 2) / 2], yaw: 0 });
          if (sim.applyPending()[0]?.ok) {
            onPad++;
            relays++;
          }
        }
      }
    }
    for (let i = 0; i < 40; i++) sim.tick();
    // Dense water network: every free water-capable output to the nearest free water-capable input.
    const st = sim.state;
    const used = new Set<string>();
    for (const l of Object.values(st.links)) {
      used.add(`${l.source}/${l.sourcePort}`);
      used.add(`${l.target}/${l.targetPort}`);
    }
    const ms = Object.values(st.machines).filter((m) => !m.fixed && m.maturation >= 1);
    const waterish = (m: (typeof ms)[number], res: string) => res === 'water' || (res === 'config' && (m.settings.resource === 'water' || (m.settings.resource === null && !!MACHINES[m.defId]!.configurable?.includes('water'))));
    for (const a of ms) {
      if (Object.keys(st.links).length >= 250) break;
      for (const ap of MACHINES[a.defId]!.ports) {
        if (ap.direction !== 'out' || used.has(`${a.id}/${ap.id}`) || !waterish(a, ap.resource)) continue;
        const cands = ms.filter((b) => b.id !== a.id && b.region === a.region).sort((b, c) => Math.hypot(b.position[0] - a.position[0], b.position[2] - a.position[2]) - Math.hypot(c.position[0] - a.position[0], c.position[2] - a.position[2]));
        for (const b of cands.slice(0, 40)) {
          const bp = MACHINES[b.defId]!.ports.find((p) => p.direction === 'in' && !used.has(`${b.id}/${p.id}`) && waterish(b, p.resource));
          if (!bp) continue;
          if (a.settings.resource === null && MACHINES[a.defId]!.configurable) sim.enqueue({ type: 'SetMachineConfig', id: a.id, resource: 'water' });
          sim.enqueue({ type: 'ConnectPorts', source: a.id, sourcePort: ap.id, target: b.id, targetPort: bp.id });
          if (sim.applyPending().some((r) => r.type === 'ConnectPorts' && r.ok)) {
            used.add(`${a.id}/${ap.id}`);
            used.add(`${b.id}/${bp.id}`);
            break;
          }
        }
      }
    }
    // Regulators on valves in their regions (control signals evaluated every second).
    for (const reg of Object.values(st.machines).filter((m) => m.regulator)) {
      const valves = Object.values(st.machines).filter((v) => v.defId === 'routingValve' && v.region === reg.region && !v.control && !Object.values(st.machines).some((r) => r.regulator?.rules.some((q) => q.valve === v.id)));
      const watch = Object.values(st.machines).find((w) => w.region === reg.region && MACHINES[w.defId]!.storage);
      for (const v of valves.slice(0, 4)) if (watch) sim.enqueue({ type: 'SetRegulatorRule', id: reg.id, rule: { watch: { machine: watch.id, pool: 'store' }, valve: v.id, compare: 'above', threshold: 5, action: 'open' } });
      sim.applyPending();
    }
    const machines = Object.keys(st.machines).length;
    const links = Object.keys(st.links).length;
    const by = (r: string) => Object.values(st.machines).filter((m) => m.region === r).length;
    for (let i = 0; i < 200; i++) sim.tick();
    const beacons = Object.values(st.machines).filter((m) => m.beacon && m.maturation >= 1);
    const reissue = () => {
      for (const r of ['distal', 'basin', 'villus'] as const) for (const a of REGIONS[r].anchors) if (st.patches.length < 12) seedPatch(st, a.id, 60);
      (['distal', 'basin'] as const).forEach((r, i) => {
        const b = beacons[i];
        if (!b || st.immune.orders.some((o) => o.region === r)) return;
        const p = st.patches.filter((x) => x.region === r).sort((a, c) => c.strength - a.strength)[0];
        if (!p) return;
        b.beacon!.charge = 100;
        b.beacon!.cooldown = 0;
        sim.enqueue({ type: 'SendImmuneOrder', beacon: b.id, patch: p.id });
      });
    };
    let orderTicks = 0;
    const samples: number[] = [];
    for (let i = 0; i < 1200; i++) {
      reissue();
      const t0 = performance.now();
      sim.tick();
      if (st.immune.orders.length >= 2) orderTicks++;
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const p50 = samples[Math.floor(samples.length * 0.5)]!;
    const p95 = samples[Math.floor(samples.length * 0.95)]!;
    const p99 = samples[Math.floor(samples.length * 0.99)]!;
    const controlled = Object.values(st.machines).filter((m) => m.control).length;
    console.info(`tick cost (M5): ${machines} structures (niche ${by('niche')}, villus ${by('villus')}, basin ${by('basin')}, distal ${by('distal')}), ${links} links, ${controlled} regulated valves, ≥ 12 patches (now ${st.patches.length}), two orders on ${orderTicks}/1200 ticks → p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, p99 ${p99.toFixed(3)} ms`);
    expect(machines - Object.values(st.machines).filter((m) => m.fixed).length).toBeGreaterThanOrEqual(150);
    expect(links).toBeGreaterThanOrEqual(250);
    expect(orderTicks).toBeGreaterThan(900);
    expect(p95).toBeLessThan(8);
  });
});

describe('tick cost during the final test (M6: reference factory + Stage 6 prep, all four phases)', () => {
  it('stays far below the 8 ms p95 budget, and a checkpoint encode/decode costs milliseconds', () => {
    const sim = new Simulation(createNewGame('perf-finale'));
    const run = runReferenceToFinale(sim);
    expect(run.begunAt).not.toBeNull();
    const samples: number[] = [];
    while (sim.state.finale.status === 'forecast' || sim.state.finale.status === 'running') {
      const t0 = performance.now();
      sim.tick();
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const p50 = samples[Math.floor(samples.length * 0.5)]!;
    const p95 = samples[Math.floor(samples.length * 0.95)]!;
    const t1 = performance.now();
    const text = encodeSave(sim.state);
    const t2 = performance.now();
    const back = decodeSave(text);
    const t3 = performance.now();
    console.info(`tick cost (M6 final test): ${Object.keys(sim.state.machines).length} structures, ${Object.keys(sim.state.links).length} links, ${samples.length} ticks → p50 ${p50.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms; save ${(text.length / 1024).toFixed(0)} KiB, encode ${(t2 - t1).toFixed(1)} ms, decode+validate ${(t3 - t2).toFixed(1)} ms`);
    expect(back.ok).toBe(true);
    expect(sim.state.finale.status).toBe('won');
    expect(p95).toBeLessThan(8);
  });
});
