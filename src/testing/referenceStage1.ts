/**
 * Test-only scripted reference factory for Stage 1 (spec §18.2 step 1). Uses only real player
 * commands through the command queue — no direct health or currency writes. Pacing models a
 * first-time but competent player (walking between machines and reading prompts between actions).
 * Shared by the Vitest reference run and the e2e/screenshot test bridge.
 */
import type { GameCommand } from '../sim/Commands';
import type { Simulation } from '../sim/Simulation';
import type { WorldState } from '../sim/WorldState';

export interface ScriptStep {
  /** Earliest simulation time for this step. */
  at: number;
  label: string;
  /** Optional readiness predicate (e.g. "the Biomass is there"). */
  when?: (s: WorldState) => boolean;
  commands: (s: WorldState) => GameCommand[];
}

/** Find the machine a previous step created at a position (scripts never assume IDs). */
export function machineAt(s: WorldState, defId: string, x: number, z: number): string {
  for (const m of Object.values(s.machines)) {
    if (m.defId === defId && Math.abs(m.position[0] - x) < 1e-6 && Math.abs(m.position[2] - z) < 1e-6) return m.id;
  }
  throw new Error(`no ${defId} at ${x},${z}`);
}

const SUGAR_SPLIT: [number, number] = [-1, -5];

export const STAGE1_SCRIPT: readonly ScriptStep[] = [
  // Landing, reading captions, finding the link tool and walking to the digester the droplet woke.
  {
    at: 35,
    label: 'guided link: digester Sugar → colony',
    commands: () => [{ type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: 'start-colony', targetPort: 'sugarIn' }],
  },
  {
    at: 60,
    label: 'feed the digester: collector Food → digester',
    commands: () => [{ type: 'ConnectPorts', source: 'start-collector', sourcePort: 'foodOut', target: 'start-digester', targetPort: 'foodIn' }],
  },
  // The meal arrives and the fibre lobe jams first; the director points at it.
  {
    at: 115,
    label: 'clear the fibre lobe: digester Fibre → fibre overflow',
    commands: () => [{ type: 'ConnectPorts', source: 'start-digester', sourcePort: 'fibreOut', target: 'sock-fibre', targetPort: 'in' }],
  },
  {
    at: 135,
    label: 'dispose amino and lipid at the uptake sockets',
    commands: () => [
      { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'aminoOut', target: 'sock-uptake-a', targetPort: 'in' },
      { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'lipidOut', target: 'sock-uptake-b', targetPort: 'in' },
    ],
  },
  // Sugar piles up faster than one colony eats: split it so the surplus heals the tissue.
  {
    at: 160,
    label: 'grow a sugar distributor',
    commands: () => [{ type: 'PlaceMachine', defId: 'distributor', position: [SUGAR_SPLIT[0], 0, SUGAR_SPLIT[1]], yaw: 0 }],
  },
  {
    at: 172,
    label: 'reroute sugar: digester → distributor → colony + host uptake',
    commands: (s) => {
      const dist = machineAt(s, 'distributor', SUGAR_SPLIT[0], SUGAR_SPLIT[1]);
      const guided = Object.values(s.links).find((l) => l.source === 'start-digester' && l.sourcePort === 'sugarOut');
      return [
        ...(guided ? [{ type: 'RemoveLink', id: guided.id } as GameCommand] : []),
        { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: dist, targetPort: 'in' },
        { type: 'ConnectPorts', source: dist, sourcePort: 'outA', target: 'start-colony', targetPort: 'sugarIn' },
        { type: 'ConnectPorts', source: dist, sourcePort: 'outB', target: 'sock-host-uptake', targetPort: 'in' },
      ];
    },
  },
  // A buffer for the quiet period after the meal: store spare food beside the collector.
  {
    at: 200,
    label: 'grow a vacuole on the north-east shelf for later',
    when: (s) => s.biomass >= 6,
    commands: () => [{ type: 'PlaceMachine', defId: 'vacuole', position: [6, 1.2, -15], yaw: 0 }],
  },
];

export interface RunLog {
  time: number;
  label: string;
  results: string[];
}

/** Run a script against a simulation until `until` returns true (it also learns whether every step has played) or `maxSeconds` elapse. */
export function runScript(sim: Simulation, steps: readonly ScriptStep[], maxSeconds: number, until: (s: WorldState, scriptDone: boolean) => boolean, onTick?: (s: WorldState) => void): RunLog[] {
  const log: RunLog[] = [];
  let next = 0;
  const maxTicks = Math.round(maxSeconds / 0.25);
  for (let t = 0; t < maxTicks; t++) {
    const s = sim.state;
    while (next < steps.length) {
      const step = steps[next]!;
      if (s.time < step.at || (step.when && !step.when(s))) break;
      for (const c of step.commands(s)) sim.enqueue(c);
      sim.tick();
      const results = sim.view.lastCommandResults.map((r) => (r.ok ? `ok ${r.type}${r.entity ? ' ' + r.entity : ''}` : `REJECTED ${r.type}: ${r.reason}`));
      log.push({ time: s.time, label: step.label, results });
      onTick?.(s);
      next++;
      if (until(s, next >= steps.length)) return log;
    }
    sim.tick();
    onTick?.(sim.state);
    if (until(sim.state, next >= steps.length)) return log;
  }
  return log;
}
