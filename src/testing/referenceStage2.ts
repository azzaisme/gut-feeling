/**
 * Test-only scripted reference factory for Stage 2 (spec §18.2 step 2), continuing the Stage 1
 * reference run. Real player commands only (no health or currency writes). Times are relative to
 * the Stage 1 gate: the player walks through the outlet corridor, then builds the villus site:
 *
 *   villus collector → digester → amino + (split) sugar → protein breeding colony
 *   collector water + recycler water → merger → splitter → digester water + colony water
 *   colony waste → water recycler → residual → villus waste drain
 *   surplus sugar → uptake socket (barrier healing), lipid → uptake socket, fibre → vacuole
 *
 * In the niche the starter colony is kept fed by giving it priority over the host uptake with an
 * adjustable splitter (70 % to the colony, overflow on). Stage 2 completes when the generalist
 * (niche) and protein (villus) guilds have both been viable for 60 s.
 */
import type { GameCommand } from '../sim/Commands';
import type { WorldState } from '../sim/WorldState';
import { STAGE1_SCRIPT, machineAt, runScript, type ScriptStep } from './referenceStage1';

/** Seconds after the Stage 1 gate (the script is shifted by the measured gate time). */
interface RelStep {
  after: number;
  label: string;
  when?: (s: WorldState) => boolean;
  commands: (s: WorldState) => GameCommand[];
}

export const V = {
  collector: [77, 0, -3],
  digester: [68, 0, -4],
  colony: [61, 0, -3],
  waterSplit: [65, 0, 2.5],
  merger: [69.5, 0, 3],
  sugarSplit: [64.5, 0, -6.5],
  recycler: [66, 0, 5.5],
  fibreStore: [69.5, 0, 6],
} as const;

const NICHE_SUGAR_SPLIT: [number, number] = [-1, -1];

const at = (s: WorldState, defId: string, p: readonly [number, number, number]) => machineAt(s, defId, p[0], p[2]);

function linkOut(s: WorldState, source: string, port: string): string | null {
  return Object.values(s.links).find((l) => l.source === source && l.sourcePort === port)?.id ?? null;
}

const REL_STEPS: readonly RelStep[] = [
  // Niche: give the starter colony priority over the host uptake (it must stay viable all stage).
  {
    after: 6,
    label: 'niche: grow an adjustable splitter for the sugar line',
    commands: () => [{ type: 'PlaceMachine', defId: 'splitter', position: [NICHE_SUGAR_SPLIT[0], 0, NICHE_SUGAR_SPLIT[1]], yaw: 0 }],
  },
  {
    after: 12,
    label: 'niche: sugar digester → splitter (70 % colony, overflow → host uptake)',
    commands: (s) => {
      const sp = machineAt(s, 'splitter', NICHE_SUGAR_SPLIT[0], NICHE_SUGAR_SPLIT[1]);
      const old = linkOut(s, 'start-digester', 'sugarOut');
      const dist = machineAt(s, 'distributor', -1, -5);
      const toColony = linkOut(s, dist, 'outA');
      const toUptake = linkOut(s, dist, 'outB');
      return [
        ...[old, toColony, toUptake].filter((x): x is string => !!x).map((id) => ({ type: 'RemoveLink', id }) as GameCommand),
        { type: 'DemolishMachine', id: dist },
        { type: 'ConnectPorts', source: 'start-digester', sourcePort: 'sugarOut', target: sp, targetPort: 'in' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outA', target: 'start-colony', targetPort: 'sugarIn' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outB', target: 'sock-host-uptake', targetPort: 'in' },
        { type: 'SetMachineConfig', id: sp, ratio: 0.7, overflow: true },
      ];
    },
  },
  // Walk east through the corridor (~16 m) and look around the forest.
  { after: 40, label: 'villus: grow a collector on the inflow socket', when: (s) => s.biomass >= 8, commands: () => [{ type: 'PlaceMachine', defId: 'collector', position: [...V.collector], yaw: 0 }] },
  { after: 48, label: 'villus: grow a digester', when: (s) => s.biomass >= 12, commands: () => [{ type: 'PlaceMachine', defId: 'digester', position: [...V.digester], yaw: 0 }] },
  {
    after: 56,
    label: 'villus: collector Food → digester',
    commands: (s) => [{ type: 'ConnectPorts', source: at(s, 'collector', V.collector), sourcePort: 'foodOut', target: at(s, 'digester', V.digester), targetPort: 'foodIn' }],
  },
  { after: 60, label: 'villus: grow a protein breeding colony', when: (s) => s.biomass >= 12, commands: () => [{ type: 'PlaceMachine', defId: 'proteinColony', position: [...V.colony], yaw: 0 }] },
  {
    after: 66,
    label: 'villus: water — collector → merger → splitter → digester + colony',
    when: (s) => s.biomass >= 12,
    commands: () => [
      { type: 'PlaceMachine', defId: 'merger', position: [...V.merger], yaw: Math.PI },
      { type: 'PlaceMachine', defId: 'splitter', position: [...V.waterSplit], yaw: -Math.PI / 2 },
    ],
  },
  {
    after: 72,
    label: 'villus: link the water line',
    when: (s) => s.biomass >= 8,
    commands: (s) => {
      const col = at(s, 'collector', V.collector);
      const mg = at(s, 'merger', V.merger);
      const sp = at(s, 'splitter', V.waterSplit);
      return [
        { type: 'ConnectPorts', source: col, sourcePort: 'waterOut', target: mg, targetPort: 'inA' },
        { type: 'ConnectPorts', source: mg, sourcePort: 'out', target: sp, targetPort: 'in' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outA', target: at(s, 'proteinColony', V.colony), targetPort: 'waterIn' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outB', target: at(s, 'digester', V.digester), targetPort: 'waterIn' },
        { type: 'SetMachineConfig', id: sp, ratio: 0.75, overflow: true },
      ];
    },
  },
  {
    after: 80,
    label: 'villus: amino → colony; sugar splitter → colony + uptake',
    when: (s) => s.biomass >= 8,
    commands: (s) => [
      { type: 'ConnectPorts', source: at(s, 'digester', V.digester), sourcePort: 'aminoOut', target: at(s, 'proteinColony', V.colony), targetPort: 'aminoIn' },
      { type: 'PlaceMachine', defId: 'splitter', position: [...V.sugarSplit], yaw: 0 },
    ],
  },
  {
    after: 86,
    label: 'villus: link the sugar split and dispose lipid',
    when: (s) => s.biomass >= 8,
    commands: (s) => {
      const sp = at(s, 'splitter', V.sugarSplit);
      const dig = at(s, 'digester', V.digester);
      return [
        { type: 'ConnectPorts', source: dig, sourcePort: 'sugarOut', target: sp, targetPort: 'in' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outA', target: at(s, 'proteinColony', V.colony), targetPort: 'sugarIn' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outB', target: 'v-sock-uptake-b', targetPort: 'in' },
        { type: 'SetMachineConfig', id: sp, ratio: 0.5, overflow: true },
        { type: 'ConnectPorts', source: dig, sourcePort: 'lipidOut', target: 'v-sock-uptake-a', targetPort: 'in' },
      ];
    },
  },
  {
    after: 100,
    label: 'villus: grow a water recycler for the colony’s waste',
    when: (s) => s.biomass >= 10,
    commands: () => [{ type: 'PlaceMachine', defId: 'waterRecycler', position: [...V.recycler], yaw: Math.PI / 2 }],
  },
  {
    after: 108,
    label: 'villus: waste → recycler → water back (merger) + residual → drain',
    when: (s) => s.biomass >= 7,
    commands: (s) => {
      const rc = at(s, 'waterRecycler', V.recycler);
      return [
        { type: 'ConnectPorts', source: at(s, 'proteinColony', V.colony), sourcePort: 'wasteOut', target: rc, targetPort: 'wasteIn' },
        { type: 'ConnectPorts', source: rc, sourcePort: 'waterOut', target: at(s, 'merger', V.merger), targetPort: 'inB' },
        { type: 'ConnectPorts', source: rc, sourcePort: 'residualOut', target: 'v-sock-drain', targetPort: 'in' },
      ];
    },
  },
  {
    after: 120,
    label: 'villus: store fibre in a vacuole',
    when: (s) => s.biomass >= 8,
    commands: () => [{ type: 'PlaceMachine', defId: 'vacuole', position: [...V.fibreStore], yaw: 0 }],
  },
  {
    after: 126,
    label: 'villus: digester Fibre → vacuole',
    when: (s) => s.biomass >= 2,
    commands: (s) => [{ type: 'ConnectPorts', source: at(s, 'digester', V.digester), sourcePort: 'fibreOut', target: at(s, 'vacuole', V.fibreStore), targetPort: 'in' }],
  },
];

/** Stage 2 script steps, anchored at the Stage 1 gate time. */
export function stage2Script(gateAt: number): ScriptStep[] {
  return REL_STEPS.map((r) => ({ at: gateAt + r.after, label: r.label, ...(r.when ? { when: r.when } : {}), commands: r.commands }));
}

/** Run the Stage 1 then Stage 2 reference scripts (real commands) on a simulation. */
export function runReferenceCampaign(
  sim: import('../sim/Simulation').Simulation,
  maxSeconds = 900,
  onTick?: (s: WorldState) => void,
): { gate1: number | null; gate2: number | null; log: RunLogLine[] } {
  const log1 = runScript(sim, STAGE1_SCRIPT, 400, (s) => s.progress.gatesCompleted.includes(1), onTick);
  const gate1 = sim.state.progress.gateTimes['gate-1'] ?? null;
  if (gate1 === null) return { gate1, gate2: null, log: log1 };
  const log2 = runScript(sim, stage2Script(gate1), maxSeconds - sim.state.time, (s) => s.progress.gatesCompleted.includes(2), onTick);
  return { gate1, gate2: sim.state.progress.gateTimes['gate-2'] ?? null, log: [...log1, ...log2] };
}

export type RunLogLine = ReturnType<typeof runScript>[number];
