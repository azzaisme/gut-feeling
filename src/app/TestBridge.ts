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
import { BASIN } from '../data/basin';
import { GAS_POCKETS } from '../data/world';
import { getDef, portDef, portWorld } from '../sim/Pools';
import type { GameCommand } from '../sim/Commands';
import { earnBiomass } from '../sim/ResourceLedger';
import type { Vec3 } from '../sim/types';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';
import { Vector3 } from 'three';
import type { Session } from './GameApp';

const _v = new Vector3();

export function installTestBridge(hook: Record<string, unknown>, session: () => Session | null): void {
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
      const defs = basinOpen
        ? ['vacuole', 'fermenter', 'splitter', 'routingValve', 'proteinColony', 'enzymeGland', 'relay', 'fibreColony', 'merger', 'distributor', 'waterRecycler', 'absorptionNode', 'generalistColony']
        : villusOpen
          ? ['vacuole', 'splitter', 'merger', 'proteinColony', 'relay', 'fibreColony', 'distributor', 'waterRecycler', 'absorptionNode', 'generalistColony']
          : ['vacuole', 'distributor', 'relay', 'starterColony'];
      let placed = 0;
      const pads = basinOpen ? [...NICHE.pads, ...VILLUS.pads, ...BASIN.pads] : villusOpen ? [...NICHE.pads, ...VILLUS.pads] : NICHE.pads;
      // Interleave regions so all fill even when the target is reached early.
      const rank: Record<string, number> = { basin: 0, villus: 1, niche: 2 };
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
