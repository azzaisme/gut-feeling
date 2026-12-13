/**
 * Test-only command bridge (spec §18.3: "a test-only command bridge or seeded fixture … disabled in
 * production"). Compiled in only when VITE_TEST_BRIDGE=1 (the e2e build); the production build's
 * `import.meta.env` check removes the call site. Aiming helpers drive the real tools: the test
 * points the camera at a port and clicks, exactly like a player.
 */
import { NICHE } from '../data/niche';
import { VILLUS } from '../data/villus';
import { MACHINES } from '../data/machines';
import { runReferenceCampaign } from '../testing/referenceStage2';
import { runReferenceCampaign3 } from '../testing/referenceStage3';
import { runReferenceCampaign4 } from '../testing/referenceStage4';
import { findSpot, runReferenceCampaign5 } from '../testing/referenceStage5';
import { DISTAL } from '../data/distal';
import { REGIONS } from '../data/regions';
import { seedPatch } from '../sim/Pathogens';
import { BASIN } from '../data/basin';
import { GAS_POCKETS } from '../data/world';
import { getDef, portDef, portWorld } from '../sim/Pools';
import type { GameCommand } from '../sim/Commands';
import { earnBiomass } from '../sim/ResourceLedger';
import type { Vec3 } from '../sim/types';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';
import { runReferenceToFinale } from '../testing/referenceFinale';
import { Vector3 } from 'three';
import { encodeSave } from '../sim/SaveCodec';
import type { Session } from './GameApp';

const _v = new Vector3();

export interface AppControl {
  /** Stop/start the frame loop advancing the simulation (runTicks still advances it). */
  setAutoTick(on: boolean): void;
}

export function installTestBridge(hook: Record<string, unknown>, session: () => Session | null, app: AppControl): void {
  const need = (): Session => {
    const s = session();
    if (!s) throw new Error('no session');
    return s;
  };
  const lookAt = (p: Vec3) => {
    const c = need().controller;
    c.getEye(_v);
    const dx = p[0] - _v.x;
    const dy = p[1] - _v.y;
    const dz = p[2] - _v.z;
    c.yaw = Math.atan2(-dx, -dz);
    c.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  };
  const portPos = (machineId: string, portId: string): Vec3 => {
    const m = need().sim.state.machines[machineId];
    if (!m) throw new Error(`no machine ${machineId}`);
    const p = portDef(getDef(m), portId);
    if (!p) throw new Error(`no port ${portId}`);
    return portWorld(m, p);
  };
  const resync = () => need().gameplay.syncViews(true);
  hook.test = {
    /**
     * Freeze the wall-clock simulation so only runTicks advances it (deterministic e2e: wait on
     * simulation-time predicates, never on how fast software rendering happens to run).
     */
    setAutoTick(on: boolean) {
      app.setAutoTick(on);
    },
    /** Stage 1–5 reference factory, then the Stage 6 prep (no Begin: the test uses the console). */
    runReferenceFinalePrep(undersized = false) {
      const s = need();
      const run = runReferenceToFinale(s.sim, { undersized, begin: false });
      resync();
      return { time: s.sim.state.time, gate5: run.gate5, log: run.log.filter((l) => l.time >= (run.gate5 ?? 0)).map((l) => ({ label: l.label, results: l.results })) };
    },
    /** The current state encoded as a save file, with the player's pose (screenshot fixtures). */
    saveText() {
      const s = need();
      const f = s.controller.getFeet(new Vector3());
      s.sim.state.player = { position: [f.x, f.y, f.z], yaw: s.controller.yaw, pitch: Math.max(-1.55, Math.min(1.55, s.controller.pitch)) };
      return encodeSave(s.sim.state, new Date().toISOString());
    },
    teleport(x: number, y: number, z: number, yaw = 0) {
      need().controller.teleport(new Vector3(x, y, z), yaw);
    },
    lookAt(x: number, y: number, z: number) {
      lookAt([x, y, z]);
    },
    portPosition: portPos,
    /** Stand ~4 m from a port (on the spawn side) and look at it. */
    approachPort(machineId: string, portId: string) {
      const p = portPos(machineId, portId);
      const m = need().sim.state.machines[machineId]!;
      const dx = p[0] - m.position[0];
      const dz = p[2] - m.position[2];
      const len = Math.hypot(dx, dz) || 1;
      need().controller.teleport(new Vector3(p[0] + (dx / len) * 3.5, m.position[1], p[2] + (dz / len) * 3.5), 0);
      lookAt(p);
    },
    lookAtPort(machineId: string, portId: string) {
      lookAt(portPos(machineId, portId));
    },
    command(c: GameCommand) {
      return need().gameplay.command(c, true);
    },
    runTicks(n: number) {
      const s = need();
      for (let i = 0; i < n; i++) s.sim.tick();
      resync();
      return s.sim.state.time;
    },
    grantBiomass(n: number) {
      earnBiomass(need().sim.state, 'event', n);
    },
    /** Fast-forward the scripted Stage 1 reference factory on this session's simulation. */
    runReferenceStage1(maxSeconds = 400) {
      const s = need();
      const log = runScript(s.sim, STAGE1_SCRIPT, maxSeconds, (w) => w.progress.gatesCompleted.includes(1));
      resync();
      return { time: s.sim.state.time, gate: s.sim.state.progress.gateTimes['gate-1'] ?? null, log };
    },
    /** Fast-forward the Stage 1 + Stage 2 reference factory (real commands) on this session. */
    runReferenceCampaign(maxSeconds = 900) {
      const s = need();
      const run = runReferenceCampaign(s.sim, maxSeconds);
      resync();
      return { time: s.sim.state.time, gate1: run.gate1, gate2: run.gate2, log: run.log.map((l) => ({ label: l.label, results: l.results })) };
    },
    /** Fast-forward the Stage 1 + 2 + 3 reference factory (real commands) on this session. */
    runReferenceCampaign3(maxSeconds = 1500) {
      const s = need();
      const run = runReferenceCampaign3(s.sim, maxSeconds);
      resync();
      return { time: s.sim.state.time, gate1: run.gate1, gate2: run.gate2, gate3: run.gate3, log: run.log.map((l) => ({ label: l.label, results: l.results })) };
    },
    /** Fast-forward the Stage 1–4 reference factory (real commands + player habits) on this session. */
    runReferenceCampaign4(maxSeconds = 2400) {
      const s = need();
      const run = runReferenceCampaign4(s.sim, maxSeconds);
      resync();
      return { time: s.sim.state.time, gate1: run.gate1, gate2: run.gate2, gate3: run.gate3, gate4: run.gate4, log: run.log.map((l) => ({ label: l.label, results: l.results })) };
    },
    /** Fast-forward the Stage 1–5 reference factory (real commands + player habits) on this session. */
    runReferenceCampaign5(maxSeconds = 3600) {
      const s = need();
      const run = runReferenceCampaign5(s.sim, maxSeconds);
      resync();
      return { time: s.sim.state.time, gate4: run.gate4, gate5: run.gate5, log: run.log.map((l) => ({ label: l.label, results: l.results })) };
    },
    /**
     * Screenshot fixture only (M9 machines line-up, e2e build): set every buffer of a machine to
     * `frac` of its capacity and its activity, so idle display machines show their liquid level.
     */
    fillMachine(id: string, frac: number, activity = 0.8) {
      const s = need();
      const m = s.sim.state.machines[id];
      const def = m ? MACHINES[m.defId] : undefined;
      if (!m || !def) return false;
      for (const p of def.pools) m.buffers[p.id] = p.capacity * (m.capScale ?? 1) * Math.max(0, Math.min(1, frac));
      if (def.beacon && m.beacon) m.beacon.charge = 100 * frac;
      m.activity = activity;
      m.awake = true;
      resync();
      return true;
    },
    /** A legal build spot on a pad nearest a hint point (the test then grows there with real commands). */
    findSpot(defId: string, padId: string, hx: number, hz: number) {
      return findSpot(need().sim.state, defId, padId, [hx, hz]);
    },
    /**
     * Perf fixture only (spec §15.4 stress scene: ≥ 12 patches and two immune orders): seed patches
     * on free anchors of the open colon regions up to `patches`, then precharge up to two beacons
     * (fixture write, e2e build only) and send them at patches in two regions with real commands.
     */
    pathogenStress(patches = 12) {
      const s = need();
      const st = s.sim.state;
      for (const r of ['distal', 'basin', 'villus'] as const) {
        for (const a of REGIONS[r].anchors) {
          if (st.patches.length >= patches) break;
          seedPatch(st, a.id, 30 + (st.patches.length % 4) * 12);
        }
      }
      const beacons = Object.values(st.machines).filter((m) => m.beacon && m.maturation >= 1).slice(0, 2);
      const regions = ['distal', 'basin'] as const;
      const results: unknown[] = [];
      beacons.forEach((b, i) => {
        b.beacon!.charge = 100;
        b.beacon!.cooldown = 0;
        const p = st.patches.filter((x) => x.region === regions[i]).sort((a, c) => c.strength - a.strength)[0];
        if (p) results.push(...s.gameplay.command({ type: 'SendImmuneOrder', beacon: b.id, patch: p.id }, true));
      });
      resync();
      return { patches: st.patches.length, orders: st.immune.orders.length, results };
    },
    /**
     * Stress fixture (spec §15.4 "250 links"): add real water links between free compatible ports of
     * nearby structures in the same region (through ConnectPorts validation) until `targetLinks`.
     */
    densify(targetLinks = 250) {
      const s = need();
      const st = s.sim.state;
      const used = new Set<string>();
      for (const l of Object.values(st.links)) {
        used.add(`${l.source}/${l.sourcePort}`);
        used.add(`${l.target}/${l.targetPort}`);
      }
      // Small relays in the gaps give the dense network enough ports (≤ 48, ≤ 4 per pad).
      let relays = 0;
      const open = (['niche', 'villus', 'basin', 'distal'] as const).filter((r) => st.regions[r].unlocked);
      for (const pad of [...NICHE.pads, ...VILLUS.pads, ...BASIN.pads, ...DISTAL.pads].filter((p) => open.includes(p.region as (typeof open)[number]))) {
        let onPad = 0;
        for (let x = pad.minX + 0.75; x <= pad.maxX - 0.75 && onPad < 6 && relays < 72; x += 1.5) {
          for (let z = pad.minZ + 0.75; z <= pad.maxZ - 0.75 && onPad < 6 && relays < 72; z += 1.5) {
            if (s.gameplay.command({ type: 'PlaceMachine', defId: 'relay', position: [Math.round(x * 2) / 2, pad.y, Math.round(z * 2) / 2], yaw: 0 }, true)[0]?.ok) {
              onPad++;
              relays++;
            }
          }
        }
      }
      for (let i = 0; i < 12; i++) s.sim.tick();
      const ms = Object.values(st.machines).filter((m) => !m.fixed && m.maturation >= 1);
      const waterish = (m: (typeof ms)[number], res: string) => res === 'water' || (res === 'config' && (m.settings.resource === 'water' || (m.settings.resource === null && !!getDef(m).configurable?.includes('water'))));
      for (const a of ms) {
        if (Object.keys(st.links).length >= targetLinks) break;
        for (const ap of getDef(a).ports) {
          if (ap.direction !== 'out' || used.has(`${a.id}/${ap.id}`) || !waterish(a, ap.resource)) continue;
          const cands = ms
            .filter((b) => b.id !== a.id && b.region === a.region && Math.hypot(b.position[0] - a.position[0], b.position[2] - a.position[2]) < 17)
            .sort((b, c) => Math.hypot(b.position[0] - a.position[0], b.position[2] - a.position[2]) - Math.hypot(c.position[0] - a.position[0], c.position[2] - a.position[2]));
          for (const b of cands) {
            const bp = getDef(b).ports.find((p) => p.direction === 'in' && !used.has(`${b.id}/${p.id}`) && waterish(b, p.resource));
            if (!bp) continue;
            if (a.settings.resource === null && getDef(a).configurable) s.gameplay.command({ type: 'SetMachineConfig', id: a.id, resource: 'water' }, true);
            const r = s.gameplay.command({ type: 'ConnectPorts', source: a.id, sourcePort: ap.id, target: b.id, targetPort: bp.id }, true);
            if (r[0]?.ok) {
              used.add(`${a.id}/${ap.id}`);
              used.add(`${b.id}/${bp.id}`);
              break;
            }
          }
        }
      }
      resync();
      return { links: Object.keys(st.links).length, machines: Object.keys(st.machines).length };
    },
    /** Machines near a world point (for aiming at things the test just grew). */
    machinesNear(x: number, z: number, r = 1) {
      return Object.values(need().sim.state.machines)
        .filter((m) => Math.hypot(m.position[0] - x, m.position[2] - z) <= r)
        .map((m) => ({ id: m.id, defId: m.defId, x: m.position[0], y: m.position[1], z: m.position[2] }));
    },
    /**
     * Stress layout through real commands: Stage 1–2 fittings and colonies on every pad of every
     * open region, chained by links so packets flow (both regions populated when the villus is open).
     */
    stress(target = 40) {
      const s = need();
      earnBiomass(s.sim.state, 'event', 4000);
      const villusOpen = s.sim.state.regions.villus.unlocked;
      const basinOpen = s.sim.state.regions.basin.unlocked;
      const distalOpen = s.sim.state.regions.distal.unlocked;
      const defs = distalOpen
        ? ['vacuole', 'mucusGland', 'splitter', 'defensiveColony', 'fermenter', 'immuneBeacon', 'relay', 'enzymeGland', 'merger', 'proteinColony', 'distributor', 'fibreColony', 'routingValve', 'waterRecycler', 'generalistColony', 'reserveVault', 'nutrientMixer', 'regulator']
        : basinOpen
        ? ['vacuole', 'fermenter', 'splitter', 'routingValve', 'proteinColony', 'enzymeGland', 'relay', 'fibreColony', 'merger', 'distributor', 'waterRecycler', 'absorptionNode', 'generalistColony']
        : villusOpen
          ? ['vacuole', 'splitter', 'merger', 'proteinColony', 'relay', 'fibreColony', 'distributor', 'waterRecycler', 'absorptionNode', 'generalistColony']
          : ['vacuole', 'distributor', 'relay', 'starterColony'];
      let placed = 0;
      const pads = distalOpen ? [...NICHE.pads, ...VILLUS.pads, ...BASIN.pads, ...DISTAL.pads] : basinOpen ? [...NICHE.pads, ...VILLUS.pads, ...BASIN.pads] : villusOpen ? [...NICHE.pads, ...VILLUS.pads] : NICHE.pads;
      // Interleave regions so all fill even when the target is reached early.
      const rank: Record<string, number> = { distal: 0, basin: 1, villus: 2, niche: 3 };
      const order = villusOpen ? pads.slice().sort((a, b) => (rank[a.region] ?? 3) - (rank[b.region] ?? 3)) : pads;
      // Gas vents on every free bubble pool (they only grow there).
      if (basinOpen) for (const pk of GAS_POCKETS) if (s.gameplay.command({ type: 'PlaceMachine', defId: 'gasVent', position: [...pk.position] as Vec3, yaw: 0 }, true)[0]?.ok) placed++;
      const perPad = Math.ceil(target / order.length);
      for (const pad of order) {
        let onPad = 0;
        for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < target && onPad < perPad; x += 3) {
          for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < target && onPad < perPad; z += 3) {
            const defId = defs[placed % defs.length]!;
            if (!MACHINES[defId] || MACHINES[defId]!.stage > s.sim.state.stage) continue;
            const r = s.gameplay.command({ type: 'PlaceMachine', defId, position: [Math.round(x * 2) / 2, pad.y, Math.round(z * 2) / 2], yaw: 0 }, true);
            if (r[0]?.ok) {
              placed++;
              onPad++;
            }
          }
        }
      }
      if (placed < target) {
        for (const pad of pads) {
          for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < target; x += 3) {
            for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < target; z += 3) {
              const defId = defs[placed % defs.length]!;
              const r = s.gameplay.command({ type: 'PlaceMachine', defId, position: [Math.round(x * 2) / 2 + 0.5, pad.y, Math.round(z * 2) / 2 + 0.5], yaw: 0 }, true);
              if (r[0]?.ok) placed++;
            }
          }
        }
      }
      for (let i = 0; i < 20; i++) s.sim.tick();
      // Water chains: link each vacuole/relay/distributor output to the next fitting nearby.
      const ms = Object.values(s.sim.state.machines).filter((m) => !m.fixed && !m.gifted);
      let links = 0;
      for (let i = 0; i + 1 < ms.length; i++) {
        const a = ms[i]!;
        const b = ms[i + 1]!;
        const ao = getDef(a).ports.find((p) => p.direction === 'out' && (p.resource === 'config' || p.resource === 'water'));
        const bi = getDef(b).ports.find((p) => p.direction === 'in' && (p.resource === 'config' || p.resource === 'water'));
        if (!ao || !bi || a.region !== b.region) continue;
        if (a.settings.resource === null && getDef(a).configurable) s.gameplay.command({ type: 'SetMachineConfig', id: a.id, resource: 'water' }, true);
        const r = s.gameplay.command({ type: 'ConnectPorts', source: a.id, sourcePort: ao.id, target: b.id, targetPort: bi.id }, true);
        if (r[0]?.ok) links++;
      }
      // Feed the chain from the collector water so packets flow.
      const first = ms.find((m) => getDef(m).id === 'vacuole' && m.region === 'niche' && !Object.values(s.sim.state.links).some((l) => l.target === m.id));
      if (first && !villusOpen) {
        const old = Object.values(s.sim.state.links).find((l) => l.source === 'start-collector' && l.sourcePort === 'waterOut');
        if (old) s.gameplay.command({ type: 'RemoveLink', id: old.id }, true);
        s.gameplay.command({ type: 'ConnectPorts', source: 'start-collector', sourcePort: 'waterOut', target: first.id, targetPort: 'in' }, true);
      }
      // In the villus, the tissue seep feeds the first free fitting so packets flow there too.
      const vFirst = ms.find((m) => m.region === 'villus' && getDef(m).ports.some((p) => p.id === 'in') && !Object.values(s.sim.state.links).some((l) => l.target === m.id && l.targetPort === 'in'));
      if (villusOpen && vFirst && !Object.values(s.sim.state.links).some((l) => l.source === 'v-sock-seep')) {
        s.gameplay.command({ type: 'ConnectPorts', source: 'v-sock-seep', sourcePort: 'waterOut', target: vFirst.id, targetPort: 'in' }, true);
      }
      resync();
      return { machines: Object.keys(s.sim.state.machines).length, placed, links: Object.keys(s.sim.state.links).length, newLinks: links };
    },
  };
}
