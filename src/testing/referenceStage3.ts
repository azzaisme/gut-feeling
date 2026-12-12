/**
 * Test-only scripted reference factory for Stage 3 (spec §18.2 step 3), continuing the Stage 1 + 2
 * reference run. Real player commands only (no health or currency writes). Times are relative to
 * the Stage 2 gate (when the basin opens). The player walks through the villus east ring into the
 * fermentation basin and grows the east-pad factory:
 *
 *   basin collector → digester; collector water → distributor → digester + distributor → fermenter
 *   + fibre colony; digester fibre → splitter → fermenter (55 %) + fibre colony (overflow);
 *   fermenter SCFA → SCFA uptake socket; fermenter waste + gland waste → merger → waste drain;
 *   fermenter gas → gas vent over a bubble pool (after the leak warning — the pressure lesson);
 *   digester amino → enzyme gland / uptake (overflow), sugar → gland / uptake, lipid → absorption;
 *   enzyme gland → digester's optional enzyme input (1.8 food/s).
 *
 * Stage 3 completes when 35 SCFA have been produced since Stage 3 began and the basin's pressure
 * has stayed below 60 for 90 s.
 */
import type { GameCommand } from '../sim/Commands';
import type { Simulation } from '../sim/Simulation';
import type { WorldState } from '../sim/WorldState';
import { STAGE1_SCRIPT, machineAt, runScript, type ScriptStep } from './referenceStage1';
import { stage2Script, type RunLogLine } from './referenceStage2';

interface RelStep {
  after: number;
  label: string;
  when?: (s: WorldState) => boolean;
  commands: (s: WorldState) => GameCommand[];
}

/** Basin east-pad layout used by the reference factory (pad x 133–146, z −6…7). */
export const B = {
  collector: [142, 0, -12],
  digester: [137.5, 0, -3.5],
  waterA: [144.5, 0, -4.5],
  waterB: [141, 0, 0],
  fermenter: [138, 0, 3.5],
  fibreSplit: [134.5, 0, -3.5],
  fibreColony: [143.5, 0, 3.5],
  vent: [131, 0, 10.5],
  scfaMerge: [141, 0, 5.5],
  wasteMerge: [145, 0, 6],
  absorb: [134, 0, -0.5],
  gland: [134.5, 0, 4],
  aminoSplit: [145, 0, -0.5],
  sugarSplit: [136.5, 0, -0.5],
} as const;

const at = (s: WorldState, defId: string, p: readonly [number, number, number]) => machineAt(s, defId, p[0], p[2]);

function linkOut(s: WorldState, source: string, port: string): string | null {
  return Object.values(s.links).find((l) => l.source === source && l.sourcePort === port)?.id ?? null;
}

const enough = (n: number) => (s: WorldState) => s.biomass >= n;

const REL_STEPS: readonly RelStep[] = [
  // Walk east through the villus east ring and the 11 m corridor, then look around the basin (~60 s).
  { after: 60, label: 'basin: grow a collector on the basin inflow socket', when: enough(8), commands: () => [{ type: 'PlaceMachine', defId: 'collector', position: [...B.collector], yaw: 0 }] },
  { after: 67, label: 'basin: grow a digester on the east pad', when: enough(12), commands: () => [{ type: 'PlaceMachine', defId: 'digester', position: [...B.digester], yaw: 0 }] },
  {
    after: 75,
    label: 'basin: collector Food → digester',
    when: enough(2),
    commands: (s) => [{ type: 'ConnectPorts', source: at(s, 'collector', B.collector), sourcePort: 'foodOut', target: at(s, 'digester', B.digester), targetPort: 'foodIn' }],
  },
  {
    after: 81,
    label: 'basin: water distributors (collector → digester / fermenter / colony)',
    when: enough(6),
    commands: () => [
      { type: 'PlaceMachine', defId: 'distributor', position: [...B.waterA], yaw: 0 },
      { type: 'PlaceMachine', defId: 'distributor', position: [...B.waterB], yaw: 0 },
    ],
  },
  {
    after: 87,
    label: 'basin: link the water line',
    when: enough(4),
    commands: (s) => [
      { type: 'ConnectPorts', source: at(s, 'collector', B.collector), sourcePort: 'waterOut', target: at(s, 'distributor', B.waterA), targetPort: 'in' },
      { type: 'ConnectPorts', source: at(s, 'distributor', B.waterA), sourcePort: 'outB', target: at(s, 'distributor', B.waterB), targetPort: 'in' },
      { type: 'ConnectPorts', source: at(s, 'distributor', B.waterB), sourcePort: 'outA', target: at(s, 'digester', B.digester), targetPort: 'waterIn' },
    ],
  },
  // Reads the new fermenter entry in the catalogue (B) first.
  { after: 105, label: 'basin: grow a fermenter', when: enough(15), commands: () => [{ type: 'PlaceMachine', defId: 'fermenter', position: [...B.fermenter], yaw: 0 }] },
  {
    after: 113,
    label: 'basin: digester Fibre → fermenter, water → fermenter',
    when: enough(4),
    commands: (s) => [
      { type: 'ConnectPorts', source: at(s, 'digester', B.digester), sourcePort: 'fibreOut', target: at(s, 'fermenter', B.fermenter), targetPort: 'fibreIn' },
      { type: 'ConnectPorts', source: at(s, 'distributor', B.waterA), sourcePort: 'outA', target: at(s, 'fermenter', B.fermenter), targetPort: 'waterIn' },
    ],
  },
  {
    after: 111,
    label: 'basin: SCFA → SCFA uptake socket; sugar and amino → uptake sockets',
    when: enough(6),
    commands: (s) => {
      const dig = at(s, 'digester', B.digester);
      return [
        { type: 'ConnectPorts', source: at(s, 'fermenter', B.fermenter), sourcePort: 'scfaOut', target: 'b-sock-scfa', targetPort: 'in' },
        { type: 'ConnectPorts', source: dig, sourcePort: 'sugarOut', target: 'b-sock-uptake-a', targetPort: 'in' },
        { type: 'ConnectPorts', source: dig, sourcePort: 'aminoOut', target: 'b-sock-uptake-b', targetPort: 'in' },
      ];
    },
  },
  {
    after: 119,
    label: 'basin: fermenter waste → waste drain',
    when: enough(2),
    commands: (s) => [{ type: 'ConnectPorts', source: at(s, 'fermenter', B.fermenter), sourcePort: 'wasteOut', target: 'b-sock-drain', targetPort: 'in' }],
  },
  { after: 125, label: 'basin: grow an absorption node for lipids', when: enough(8), commands: () => [{ type: 'PlaceMachine', defId: 'absorptionNode', position: [...B.absorb], yaw: 0 }] },
  {
    after: 133,
    label: 'basin: digester Lipid → absorption node',
    when: enough(2),
    commands: (s) => [{ type: 'ConnectPorts', source: at(s, 'digester', B.digester), sourcePort: 'lipidOut', target: at(s, 'absorptionNode', B.absorb), targetPort: 'in' }],
  },
  // The gas buffer fills, the fermenter starts leaking and the director warns: grow a vent.
  {
    after: 140,
    label: 'basin: (leak warning) grow a gas vent over the south-east bubble pool',
    // A first-time player reads the warning, walks to a bubble pool and learns vents grow only there.
    when: (s) => s.biomass >= 6 && s.director.shown.fermenterLeaking !== undefined && s.time - s.director.shown.fermenterLeaking >= 40,
    commands: () => [{ type: 'PlaceMachine', defId: 'gasVent', position: [...B.vent], yaw: 0 }],
  },
  {
    after: 146,
    label: 'basin: fermenter Gas → vent',
    when: enough(3),
    commands: (s) => [{ type: 'ConnectPorts', source: at(s, 'fermenter', B.fermenter), sourcePort: 'gasOut', target: at(s, 'gasVent', B.vent), targetPort: 'gasIn' }],
  },
  // Back in the villus: Stage 3's larger quiet supply (0.9 food/s per site) fills its fibre vacuole
  // and amino lobe, and the villus digester jams (Tab diagnostics: "Output full: Fibre / Amino").
  // A fibre colony drains the vacuole (seep water; its SCFA heals the villus at the new SCFA
  // socket) and an amino splitter overflows the surplus into an absorption node.
  { after: 152, label: 'villus: grow a fibre colony to drain the full fibre vacuole', when: enough(12), commands: () => [{ type: 'PlaceMachine', defId: 'fibreColony', position: [57.5, 0, 3.5], yaw: 0 }] },
  {
    after: 158,
    label: 'villus: fibre vacuole → fibre colony, seep water → colony, SCFA → villus SCFA socket',
    when: enough(8),
    commands: (s) => {
      const col = machineAt(s, 'fibreColony', 57.5, 3.5);
      return [
        { type: 'ConnectPorts', source: machineAt(s, 'vacuole', 69.5, 6), sourcePort: 'out', target: col, targetPort: 'fibreIn' },
        { type: 'ConnectPorts', source: 'v-sock-seep', sourcePort: 'waterOut', target: col, targetPort: 'waterIn' },
        { type: 'ConnectPorts', source: col, sourcePort: 'scfaOut', target: 'v-sock-scfa', targetPort: 'in' },
      ];
    },
  },
  {
    after: 164,
    label: 'villus: amino splitter + absorption node for the surplus',
    when: enough(12),
    commands: () => [
      { type: 'PlaceMachine', defId: 'splitter', position: [64.5, 0, -2.5], yaw: 0 },
      { type: 'PlaceMachine', defId: 'absorptionNode', position: [52, 0, -3], yaw: 0 },
    ],
  },
  {
    after: 170,
    label: 'villus: digester amino → splitter → protein colony (70 %, overflow → absorption node)',
    when: enough(8),
    commands: (s) => {
      const dig = machineAt(s, 'digester', 68, -4);
      const sp = machineAt(s, 'splitter', 64.5, -2.5);
      const old = linkOut(s, dig, 'aminoOut');
      return [
        ...(old ? [{ type: 'RemoveLink', id: old } as GameCommand] : []),
        { type: 'ConnectPorts', source: dig, sourcePort: 'aminoOut', target: sp, targetPort: 'in' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outA', target: machineAt(s, 'proteinColony', 61, -3), targetPort: 'aminoIn' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outB', target: machineAt(s, 'absorptionNode', 52, -3), targetPort: 'in' },
        { type: 'SetMachineConfig', id: sp, ratio: 0.7, overflow: true },
      ];
    },
  },
  // A local fibre colony keeps the basin populated (recovery cap) and adds its own SCFA.
  { after: 210, label: 'basin: grow a fibre breeding colony', when: enough(12), commands: () => [{ type: 'PlaceMachine', defId: 'fibreColony', position: [...B.fibreColony], yaw: 0 }] },
  { after: 216, label: 'basin: fibre splitter (55 % fermenter, overflow → colony)', when: enough(4), commands: () => [{ type: 'PlaceMachine', defId: 'splitter', position: [...B.fibreSplit], yaw: 0 }] },
  {
    after: 222,
    label: 'basin: reroute fibre through the splitter; water and SCFA for the colony',
    when: enough(8),
    commands: (s) => {
      const dig = at(s, 'digester', B.digester);
      const sp = at(s, 'splitter', B.fibreSplit);
      const old = linkOut(s, dig, 'fibreOut');
      const col = at(s, 'fibreColony', B.fibreColony);
      return [
        ...(old ? [{ type: 'RemoveLink', id: old } as GameCommand] : []),
        { type: 'ConnectPorts', source: dig, sourcePort: 'fibreOut', target: sp, targetPort: 'in' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outA', target: at(s, 'fermenter', B.fermenter), targetPort: 'fibreIn' },
        { type: 'ConnectPorts', source: sp, sourcePort: 'outB', target: col, targetPort: 'fibreIn' },
        { type: 'SetMachineConfig', id: sp, ratio: 0.55, overflow: true },
        { type: 'ConnectPorts', source: at(s, 'distributor', B.waterB), sourcePort: 'outB', target: col, targetPort: 'waterIn' },
      ];
    },
  },
  {
    after: 230,
    label: 'basin: merge colony SCFA with the fermenter’s (merger → SCFA uptake)',
    when: enough(8),
    commands: () => [{ type: 'PlaceMachine', defId: 'merger', position: [...B.scfaMerge], yaw: 0 }],
  },
  {
    after: 236,
    label: 'basin: fermenter SCFA + colony SCFA → merger → SCFA uptake',
    when: enough(5),
    commands: (s) => {
      const fer = at(s, 'fermenter', B.fermenter);
      const mg = at(s, 'merger', B.scfaMerge);
      const old = linkOut(s, fer, 'scfaOut');
      return [
        ...(old ? [{ type: 'RemoveLink', id: old } as GameCommand] : []),
        { type: 'ConnectPorts', source: fer, sourcePort: 'scfaOut', target: mg, targetPort: 'inA' },
        { type: 'ConnectPorts', source: at(s, 'fibreColony', B.fibreColony), sourcePort: 'scfaOut', target: mg, targetPort: 'inB' },
        { type: 'ConnectPorts', source: mg, sourcePort: 'out', target: 'b-sock-scfa', targetPort: 'in' },
      ];
    },
  },
  // Enzymes: amino + sugar → gland → the digester's optional enzyme input (spec §18.2 step 3).
  { after: 250, label: 'basin: grow an enzyme gland', when: enough(10), commands: () => [{ type: 'PlaceMachine', defId: 'enzymeGland', position: [...B.gland], yaw: 0 }] },
  {
    after: 256,
    label: 'basin: amino / sugar splitters → gland (overflow to the uptake sockets)',
    when: enough(8),
    commands: () => [
      { type: 'PlaceMachine', defId: 'splitter', position: [...B.aminoSplit], yaw: 0 },
      { type: 'PlaceMachine', defId: 'splitter', position: [...B.sugarSplit], yaw: 0 },
    ],
  },
  {
    after: 264,
    label: 'basin: link amino and sugar through the splitters; enzyme → digester',
    when: enough(16),
    commands: (s) => {
      const dig = at(s, 'digester', B.digester);
      const gl = at(s, 'enzymeGland', B.gland);
      const as = at(s, 'splitter', B.aminoSplit);
      const ss = at(s, 'splitter', B.sugarSplit);
      const oldA = linkOut(s, dig, 'aminoOut');
      const oldS = linkOut(s, dig, 'sugarOut');
      return [
        ...[oldA, oldS].filter((x): x is string => !!x).map((id) => ({ type: 'RemoveLink', id }) as GameCommand),
        { type: 'ConnectPorts', source: dig, sourcePort: 'aminoOut', target: as, targetPort: 'in' },
        { type: 'ConnectPorts', source: as, sourcePort: 'outA', target: gl, targetPort: 'aminoIn' },
        { type: 'ConnectPorts', source: as, sourcePort: 'outB', target: 'b-sock-uptake-b', targetPort: 'in' },
        { type: 'SetMachineConfig', id: as, ratio: 0.8, overflow: true },
        { type: 'ConnectPorts', source: dig, sourcePort: 'sugarOut', target: ss, targetPort: 'in' },
        { type: 'ConnectPorts', source: ss, sourcePort: 'outA', target: gl, targetPort: 'sugarIn' },
        { type: 'ConnectPorts', source: ss, sourcePort: 'outB', target: 'b-sock-uptake-a', targetPort: 'in' },
        { type: 'SetMachineConfig', id: ss, ratio: 0.4, overflow: true },
        { type: 'ConnectPorts', source: gl, sourcePort: 'enzymeOut', target: dig, targetPort: 'enzymeIn' },
      ];
    },
  },
  {
    after: 272,
    label: 'basin: the drain input is taken — grow a second merger for the wastes',
    when: enough(4),
    commands: () => [{ type: 'PlaceMachine', defId: 'merger', position: [...B.wasteMerge], yaw: 0 }],
  },
  {
    after: 278,
    label: 'basin: fermenter waste + gland waste → merger → drain',
    when: enough(6),
    commands: (s) => {
      const fer = at(s, 'fermenter', B.fermenter);
      const mg = at(s, 'merger', B.wasteMerge);
      const old = linkOut(s, fer, 'wasteOut');
      return [
        ...(old ? [{ type: 'RemoveLink', id: old } as GameCommand] : []),
        { type: 'ConnectPorts', source: fer, sourcePort: 'wasteOut', target: mg, targetPort: 'inA' },
        { type: 'ConnectPorts', source: at(s, 'enzymeGland', B.gland), sourcePort: 'wasteOut', target: mg, targetPort: 'inB' },
        { type: 'ConnectPorts', source: mg, sourcePort: 'out', target: 'b-sock-drain', targetPort: 'in' },
      ];
    },
  },
];

/** Stage 3 script steps, anchored at the Stage 2 gate time (when the basin opens). */
export function stage3Script(gateAt: number): ScriptStep[] {
  return REL_STEPS.map((r) => ({ at: gateAt + r.after, label: r.label, ...(r.when ? { when: r.when } : {}), commands: r.commands }));
}

/** Run the Stage 1, 2 and 3 reference scripts (real commands) on a simulation. */
export function runReferenceCampaign3(sim: Simulation, maxSeconds = 1500, onTick?: (s: WorldState) => void): { gate1: number | null; gate2: number | null; gate3: number | null; log: RunLogLine[] } {
  const log1 = runScript(sim, STAGE1_SCRIPT, 400, (s) => s.progress.gatesCompleted.includes(1), onTick);
  const gate1 = sim.state.progress.gateTimes['gate-1'] ?? null;
  if (gate1 === null) return { gate1, gate2: null, gate3: null, log: log1 };
  const log2 = runScript(sim, stage2Script(gate1), 900 - sim.state.time, (s) => s.progress.gatesCompleted.includes(2), onTick);
  const gate2 = sim.state.progress.gateTimes['gate-2'] ?? null;
  if (gate2 === null) return { gate1, gate2, gate3: null, log: [...log1, ...log2] };
  // Runs until the gate has opened and the whole script has played (the last steps finish the
  // enzyme loop and waste merger, which the gate itself does not need).
  const log3 = runScript(sim, stage3Script(gate2), maxSeconds - sim.state.time, (s, done) => s.progress.gatesCompleted.includes(3) && done, onTick);
  return { gate1, gate2, gate3: sim.state.progress.gateTimes['gate-3'] ?? null, log: [...log1, ...log2, ...log3] };
}
