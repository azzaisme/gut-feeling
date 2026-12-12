/**
 * Test-only command bridge (spec §18.3: "a test-only command bridge or seeded fixture … disabled in
 * production"). Compiled in only when VITE_TEST_BRIDGE=1 (the e2e build); the production build's
 * `import.meta.env` check removes the call site. Aiming helpers drive the real tools: the test
 * points the camera at a port and clicks, exactly like a player.
 */
import { NICHE } from '../data/niche';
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
    /** Stress layout through real commands: relays/vacuoles/colonies/distributors with links. */
    stress(target = 40) {
      const s = need();
      earnBiomass(s.sim.state, 'event', 2000);
      const defs = ['vacuole', 'distributor', 'relay', 'starterColony'];
      let placed = 0;
      for (const pad of NICHE.pads) {
        for (let x = pad.minX + 1.5; x <= pad.maxX - 1.5 && placed < target; x += 3) {
          for (let z = pad.minZ + 1.5; z <= pad.maxZ - 1.5 && placed < target; z += 3) {
            const defId = defs[placed % defs.length]!;
            const r = s.gameplay.command({ type: 'PlaceMachine', defId, position: [Math.round(x * 2) / 2, pad.y, Math.round(z * 2) / 2], yaw: 0 }, true);
            if (r[0]?.ok) placed++;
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
        const ao = getDef(a).ports.find((p) => p.direction === 'out');
        const bi = getDef(b).ports.find((p) => p.direction === 'in' && (p.resource === 'config' || p.resource === 'water'));
        if (!ao || !bi) continue;
        if (a.settings.resource === null && getDef(a).configurable) s.gameplay.command({ type: 'SetMachineConfig', id: a.id, resource: 'water' }, true);
        const r = s.gameplay.command({ type: 'ConnectPorts', source: a.id, sourcePort: ao.id, target: b.id, targetPort: bi.id }, true);
        if (r[0]?.ok) links++;
      }
      // Feed the chain from the collector water so packets flow.
      const first = ms.find((m) => getDef(m).id === 'vacuole');
      if (first) {
        const old = Object.values(s.sim.state.links).find((l) => l.source === 'start-collector' && l.sourcePort === 'waterOut');
        if (old) s.gameplay.command({ type: 'RemoveLink', id: old.id }, true);
        s.gameplay.command({ type: 'ConnectPorts', source: 'start-collector', sourcePort: 'waterOut', target: first.id, targetPort: 'in' }, true);
      }
      resync();
      return { machines: Object.keys(s.sim.state.machines).length, placed, links: Object.keys(s.sim.state.links).length, newLinks: links };
    },
  };
}
