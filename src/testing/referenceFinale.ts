/**
 * Test-only reference run through the final six-minute resilience test (spec §18.2 step 6),
 * continuing the Stage 1–5 reference factory with real player commands only.
 *
 * Stage 6 preparation (relative to the Stage 5 gate), as a competent player would after reading
 * the console's checklist and the adaptive regulator unlock:
 *   distal colon (the region that dried out most in earlier dry afternoons): collector water → a
 *   reserve vault (reserve 60 held back) → the old water line; the vault's Emergency out → a routing
 *   valve → a merger in front of the colonies' water distributor; an adaptive regulator taught the
 *   preset “Release reserve on dry forecast” (dry tier: open; otherwise closed so it refills).
 * Then fast travel to the Waste Outlet and Begin at the console. During the test the reference
 * player does nothing at all (zero interventions): the factory must carry itself.
 *
 * `undersized` instead plays a deliberately undersized factory (spec §18.2 "must show meaningful
 * failure symptoms yet remain recoverable"): the same Stage 5 factory, but before Begin the player
 * strips every colony's backup and storage feed (only what is needed to pass the readiness checklist
 * stays), so the colonies live hand-to-mouth on the current supply.
 */
import type { GameCommand } from '../sim/Commands';
import type { Simulation } from '../sim/Simulation';
import type { Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { machineAt, runScript, type ScriptStep } from './referenceStage1';
import { findSpot, runReferenceCampaign5 } from './referenceStage5';
import { finaleStartProblem } from '../sim/Finale';
import { getDef } from '../sim/Pools';
import type { RunLogLine } from './referenceStage2';

const link = (source: string, sourcePort: string, target: string, targetPort: string): GameCommand => ({ type: 'ConnectPorts', source, sourcePort, target, targetPort });

interface RelStep {
  after: number;
  label: string;
  when?: (s: WorldState) => boolean;
  commands: (s: WorldState) => GameCommand[];
}

/** Stage 6 preparation steps (times relative to the Stage 5 gate). */
function prepSteps(): RelStep[] {
  const spots: Record<string, { defId: string; p: Vec3 }> = {};
  const grow = (s: WorldState, key: string, defId: string, padId: string, hint: [number, number]): GameCommand[] => {
    const p = findSpot(s, defId, padId, hint);
    if (!p) return [];
    spots[key] = { defId, p };
    return [{ type: 'PlaceMachine', defId, position: p, yaw: 0 }];
  };
  const id = (s: WorldState, key: string) => {
    const k = spots[key];
    if (!k) throw new Error(`reference finale: ${key} was never grown`);
    return machineAt(s, k.defId, k.p[0], k.p[2]);
  };
  const enough = (n: number) => (s: WorldState) => s.biomass >= n;
  return [
    { after: 20, label: 'Waste Outlet: read the final-test console checklist', commands: () => [{ type: 'FastTravel', node: 'node-outlet' }] },
    { after: 70, label: 'distal SW shelf: a water reserve vault beside the generalist colony', when: enough(15), commands: (s) => grow(s, 'vault', 'reserveVault', 'pad-d-sw-shelf', [105, 73.5]) },
    { after: 78, label: 'distal SW shelf: a routing valve and a merger', when: enough(9), commands: (s) => [...grow(s, 'valve', 'routingValve', 'pad-d-sw-shelf', [104, 77]), ...grow(s, 'merger', 'merger', 'pad-d-sw-shelf', [108, 78.5])] },
    { after: 86, label: 'distal SW shelf: an adaptive regulator', when: enough(20), commands: (s) => grow(s, 'areg', 'adaptiveRegulator', 'pad-d-sw-shelf', [112, 79]) },
    {
      after: 100,
      label: 'distal: colony water line → vault (reserve 60) → merger → colony; Emergency out → valve → merger',
      when: enough(8),
      commands: (s) => {
        const col = Object.values(s.machines).find((m) => m.region === 'distal' && m.defId === 'generalistColony');
        const feed = col ? Object.values(s.links).find((l) => l.target === col.id && l.targetPort === 'waterIn') : undefined;
        if (!col || !feed) return [];
        const v = id(s, 'vault');
        const valve = id(s, 'valve');
        const mg = id(s, 'merger');
        return [
          { type: 'RemoveLink', id: feed.id },
          link(feed.source, feed.sourcePort, v, 'in'),
          { type: 'SetMachineConfig', id: v, reserve: 60 },
          link(v, 'out', mg, 'inA'),
          link(v, 'reserveOut', valve, 'in'),
          link(valve, 'out', mg, 'inB'),
          link(mg, 'out', col.id, 'waterIn'),
        ];
      },
    },
    {
      after: 115,
      label: 'distal: adaptive regulator preset “Release reserve on dry forecast” (dry: open; otherwise closed to refill)',
      commands: (s) => {
        const reg = id(s, 'areg');
        const v = id(s, 'vault');
        const valve = id(s, 'valve');
        return [
          { type: 'SetRegulatorRule', id: reg, rule: { name: 'Dry forecast: release the reserve', watch: { machine: v, pool: 'store' }, valve, compare: 'above', threshold: 0, action: 'open', tier: 'dry' } },
          { type: 'SetRegulatorRule', id: reg, rule: { name: 'Otherwise: keep the reserve closed (refill)', watch: { machine: v, pool: 'store' }, valve, compare: 'below', threshold: 200, action: 'close', tier: 'normal' } },
        ];
      },
    },
    { after: 150, label: 'fast travel to the Waste Outlet console', commands: () => [{ type: 'FastTravel', node: 'node-outlet' }] },
  ];
}

/**
 * Deliberately undersized factory: before Begin, cut every colony's storage/backup feed (vault and
 * vacuole outputs into colonies, the mixed-nutrient line), keeping the stores themselves so the
 * readiness checklist still passes. Colonies then live on the current supply alone.
 */
export function undersizeCommands(s: WorldState): GameCommand[] {
  const out: GameCommand[] = [];
  for (const l of Object.values(s.links)) {
    const src = s.machines[l.source];
    const dst = s.machines[l.target];
    if (!src || !dst) continue;
    const fromStore = !!getDef(src).storage;
    if (fromStore && l.sourcePort !== 'reserveOut') out.push({ type: 'RemoveLink', id: l.id });
    else if (l.resource === 'mixed' && dst.colony) out.push({ type: 'RemoveLink', id: l.id });
  }
  return out;
}

export interface FinaleRun {
  gate5: number | null;
  begunAt: number | null;
  log: RunLogLine[];
}

/** Stage 1–5 reference campaign, then the Stage 6 prep and Begin at the console. */
export function runReferenceToFinale(sim: Simulation, opts: { undersized?: boolean; begin?: boolean } = {}, onTick?: (s: WorldState) => void): FinaleRun {
  const r5 = runReferenceCampaign5(sim, 3600, onTick);
  if (r5.gate5 === null) return { gate5: null, begunAt: null, log: r5.log };
  const steps: ScriptStep[] = (opts.undersized ? prepSteps().filter((p) => p.label.startsWith('Waste Outlet') || p.label.startsWith('fast travel to the Waste')) : prepSteps()).map((r) => ({ at: r5.gate5! + r.after, label: r.label, ...(r.when ? { when: r.when } : {}), commands: r.commands }));
  if (opts.undersized) steps.push({ at: r5.gate5 + 170, label: 'undersized: strip colonies’ storage and backup feeds', commands: undersizeCommands });
  const log = runScript(sim, steps, 600, (_s, done) => done, onTick);
  if (opts.begin === false) return { gate5: r5.gate5, begunAt: null, log: [...r5.log, ...log] };
  // Begin as soon as the readiness checklist is green (it is the Stage 5 criteria again).
  let waited = 0;
  while (finaleStartProblem(sim.state) && waited < 600) {
    sim.tick();
    onTick?.(sim.state);
    waited += 0.25;
  }
  sim.enqueue({ type: 'StartFinale' });
  sim.tick();
  onTick?.(sim.state);
  const ok = sim.view.lastCommandResults.some((r) => r.type === 'StartFinale' && r.ok);
  log.push({ time: sim.state.time, label: 'Begin the final test at the console', results: sim.view.lastCommandResults.map((r) => (r.ok ? `ok ${r.type}` : `REJECTED ${r.type}: ${r.reason}`)) });
  return { gate5: r5.gate5, begunAt: ok ? sim.state.time : null, log: [...r5.log, ...log] };
}

/** Run the test to its result without any player command. Returns ticks run. */
export function runFinaleHandsOff(sim: Simulation, onTick?: (s: WorldState) => void): number {
  let n = 0;
  while ((sim.state.finale.status === 'forecast' || sim.state.finale.status === 'running') && n < 2000) {
    sim.tick();
    onTick?.(sim.state);
    n++;
  }
  return n;
}
