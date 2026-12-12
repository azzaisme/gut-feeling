/**
 * Test-only scripted reference factory for Stage 5 (spec §18.2 step 5), continuing the Stage 1–4
 * reference run with real player commands only. Times are relative to the Stage 4 gate. A first-time
 * but competent player: walks to the Waste Outlet to read the newly woken console, reads the three
 * new machines, then builds out symbiosis region by region —
 *
 *   niche: water reserve vault between the collector and the starter water line (reserve 30 kept
 *   back, priority fill), a nutrient mixer fed by the digester's surplus (sugar/amino/fibre splitters
 *   that overflow to the old sinks) and the vault's water, mixed nutrient → a second vault → a routing
 *   valve → the starter colony's mixed-nutrient port, governed by a regulator ("Fill reserve first");
 *   basin: a valve on the fermenter's gas line governed by a regulator ("Divert gas to vent");
 *   AP spent on adaptations (Permeable membranes, Deep vacuoles, Hardy symbionts, Biofilm matrix).
 *
 * Positions are found on authored pads by a legal-spot search near a hint point, so the script never
 * assumes IDs; links are made from machines looked up by type and position.
 */
import type { GameCommand } from '../sim/Commands';
import type { Simulation } from '../sim/Simulation';
import type { Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { ALL_PADS } from '../data/world';
import { validatePlacement } from '../sim/Placement';
import { machineAt, runScript, type ScriptStep } from './referenceStage1';
import { D, runReferenceCampaign4, stage4Habits } from './referenceStage4';
import type { RunLogLine } from './referenceStage2';

/** First legal grid spot on a pad, nearest to a hint point (ignores Biomass). */
export function findSpot(s: WorldState, defId: string, padId: string, hint: readonly [number, number], yaw = 0): Vec3 | null {
  const pad = ALL_PADS.find((p) => p.id === padId);
  if (!pad) return null;
  const cands: [number, number][] = [];
  for (let x = Math.ceil(pad.minX * 2) / 2; x <= pad.maxX; x += 0.5) for (let z = Math.ceil(pad.minZ * 2) / 2; z <= pad.maxZ; z += 0.5) cands.push([x, z]);
  cands.sort((a, b) => Math.hypot(a[0] - hint[0], a[1] - hint[1]) - Math.hypot(b[0] - hint[0], b[1] - hint[1]));
  const rich = { ...s, biomass: Infinity };
  for (const [x, z] of cands) {
    if (validatePlacement(rich, defId, [x, pad.y, z], yaw).ok) return [x, pad.y, z];
  }
  return null;
}

interface RelStep {
  after: number;
  label: string;
  when?: (s: WorldState) => boolean;
  commands: (s: WorldState) => GameCommand[];
}

const enough = (n: number) => (s: WorldState) => s.biomass >= n;
const link = (source: string, sourcePort: string, target: string, targetPort: string, reinforced = false): GameCommand => ({ type: 'ConnectPorts', source, sourcePort, target, targetPort, ...(reinforced ? { reinforced: true } : {}) });
const linkFrom = (s: WorldState, id: string, port: string) => Object.values(s.links).find((l) => l.source === id && l.sourcePort === port);
const unlink = (s: WorldState, id: string, port: string): GameCommand[] => {
  const l = linkFrom(s, id, port);
  return l ? [{ type: 'RemoveLink', id: l.id }] : [];
};

/** Stage 5 steps; `spots` remembers where each named structure was grown in this run. */
function relSteps(): RelStep[] {
  const spots: Record<string, { defId: string; p: Vec3 }> = {};
  const grow = (s: WorldState, key: string, defId: string, padId: string, hint: [number, number]): GameCommand[] => {
    const p = findSpot(s, defId, padId, hint);
    if (!p) return [];
    spots[key] = { defId, p };
    return [{ type: 'PlaceMachine', defId, position: p, yaw: 0 }];
  };
  const id = (s: WorldState, key: string) => {
    const k = spots[key];
    if (!k) throw new Error(`reference stage 5: ${key} was never grown`);
    return machineAt(s, k.defId, k.p[0], k.p[2]);
  };
  const steps: RelStep[] = [
    // The console in the Waste Outlet wakes at the Stage 4 gate: walk down and read it.
    { after: 40, label: 'walk to the Waste Outlet and read the woken console', commands: () => [{ type: 'DiscoverNode', node: 'node-outlet' }] },
    // Spend the AP saved so far on adaptations that suit a sprawling factory (spec §6.4, optional).
    { after: 70, label: 'Neural Adaptations: Permeable membranes, Deep vacuoles, Hardy symbionts', commands: () => [{ type: 'PurchaseAdaptation', id: 'permeableMembranes' }, { type: 'PurchaseAdaptation', id: 'deepVacuoles' }, { type: 'PurchaseAdaptation', id: 'hardySymbionts' }] },
    // Fast travel home to the niche, where the digester sheds surplus into tissue sockets.
    { after: 95, label: 'fast travel to the Safe Niche', commands: () => [{ type: 'FastTravel', node: 'node-niche' }] },
    { after: 130, label: 'niche: grow a water reserve vault beside the collector', when: enough(15), commands: (s) => grow(s, 'waterVault', 'reserveVault', 'pad-central', [6.5, -8.5]) },
    {
      after: 145,
      label: 'niche: collector water → vault (reserve 30, fill first below 30) → starter water line',
      when: enough(4),
      commands: (s) => {
        const v = id(s, 'waterVault');
        const old = Object.values(s.links).find((l) => l.source === 'start-collector' && l.sourcePort === 'waterOut');
        return [...(old ? [{ type: 'RemoveLink', id: old.id } as GameCommand] : []), link('start-collector', 'waterOut', v, 'in'), link(v, 'out', 'start-distributor', 'in'), { type: 'SetMachineConfig', id: v, reserve: 30, fillBelow: 30 }];
      },
    },
    { after: 185, label: 'niche: read the mixer, grow it by the drain (+ water distributor)', when: enough(17), commands: (s) => [...grow(s, 'mixer', 'nutrientMixer', 'pad-central', [8.5, -2.5]), ...grow(s, 'waterSplit', 'distributor', 'pad-central', [6, -5.5])] },
    {
      after: 205,
      label: 'niche: vault Emergency out → distributor → mixer water (the rest back to the vault line); mixer waste → drain',
      when: enough(6),
      commands: (s) => {
        const v = id(s, 'waterVault');
        const d = id(s, 'waterSplit');
        const m = id(s, 'mixer');
        return [link(v, 'reserveOut', d, 'in'), link(d, 'outA', m, 'waterIn'), link(m, 'wasteOut', 'sock-drain', 'in')];
      },
    },
    { after: 240, label: 'niche: sugar, amino and fibre splitters (overflow keeps the old sinks)', when: enough(12), commands: (s) => [...grow(s, 'sugarSplit', 'splitter', 'pad-central', [6.5, 2]), ...grow(s, 'aminoSplit', 'splitter', 'pad-central', [-6, -1.5]), ...grow(s, 'fibreSplit', 'splitter', 'pad-central', [-6, -9.5])] },
    {
      after: 265,
      label: 'niche: digester surplus → mixer (sugar via the old splitter’s uptake branch)',
      when: enough(14),
      commands: (s) => {
        const m = id(s, 'mixer');
        const ss = id(s, 'sugarSplit');
        const as = id(s, 'aminoSplit');
        const fs = id(s, 'fibreSplit');
        const oldSugar = Object.values(s.links).find((l) => l.target === 'sock-host-uptake');
        const sugarFrom = oldSugar ? { id: oldSugar.source, port: oldSugar.sourcePort } : null;
        const cmds: GameCommand[] = [];
        if (oldSugar && sugarFrom) cmds.push({ type: 'RemoveLink', id: oldSugar.id }, link(sugarFrom.id, sugarFrom.port, ss, 'in'));
        cmds.push(link(ss, 'outA', m, 'sugarIn'), link(ss, 'outB', 'sock-host-uptake', 'in'), { type: 'SetMachineConfig', id: ss, ratio: 1, overflow: true });
        cmds.push(...unlink(s, 'start-digester', 'aminoOut'), link('start-digester', 'aminoOut', as, 'in'), link(as, 'outA', m, 'aminoIn'), link(as, 'outB', 'sock-uptake-a', 'in'), { type: 'SetMachineConfig', id: as, ratio: 1, overflow: true });
        cmds.push(...unlink(s, 'start-digester', 'fibreOut'), link('start-digester', 'fibreOut', fs, 'in'), link(fs, 'outA', m, 'fibreIn'), link(fs, 'outB', 'sock-fibre', 'in'), { type: 'SetMachineConfig', id: fs, ratio: 1, overflow: true });
        return cmds;
      },
    },
    { after: 330, label: 'niche: a mixed-nutrient vault and a routing valve for the colony', when: enough(20), commands: (s) => [...grow(s, 'mixedVault', 'reserveVault', 'pad-central', [1.5, 4.5]), ...grow(s, 'mixedValve', 'routingValve', 'pad-central', [4, 0.5])] },
    {
      after: 350,
      label: 'niche: mixer → vault (reinforced) → valve → starter colony’s mixed port',
      when: enough(8),
      commands: (s) => {
        const mv = id(s, 'mixedVault');
        const vv = id(s, 'mixedValve');
        return [link(id(s, 'mixer'), 'mixedOut', mv, 'in', true), link(mv, 'out', vv, 'in'), link(vv, 'out', 'start-colony', 'mixedIn'), { type: 'SetMachineConfig', id: mv, fillBelow: 40 }];
      },
    },
    // The regulator preset tutorial (spec §8.3 Stage 5): pick "Fill reserve first" in the inspector.
    { after: 390, label: 'niche: grow a regulator', when: enough(12), commands: (s) => grow(s, 'regulator', 'regulator', 'pad-central', [1, 8]) },
    {
      after: 405,
      label: 'niche: regulator preset “Fill reserve first” (watch the mixed vault, drive the colony valve)',
      commands: (s) => [{ type: 'SetRegulatorRule', id: id(s, 'regulator'), rule: { name: 'Fill reserve until 30, then open normal branch', watch: { machine: id(s, 'mixedVault'), pool: 'store' }, valve: id(s, 'mixedValve'), compare: 'above', threshold: 30, action: 'open' } }],
    },
    // Basin: a valve before the vent, taught to open on a gas buffer above 6.
    { after: 500, label: 'basin: a valve before the vent and a second regulator', when: enough(17), commands: (s) => [...grow(s, 'gasValve', 'routingValve', 'pad-b-east', [135, 6]), ...grow(s, 'basinReg', 'regulator', 'pad-b-east', [143, -5])] },
    {
      after: 520,
      label: 'basin: fermenter gas → valve → vent; regulator preset “Divert gas to vent”',
      when: enough(4),
      commands: (s) => {
        const fer = Object.values(s.machines).find((m) => m.region === 'basin' && m.defId === 'fermenter');
        const vent = Object.values(s.machines).find((m) => m.region === 'basin' && m.defId === 'gasVent');
        if (!fer || !vent) return [];
        const gv = id(s, 'gasValve');
        return [
          ...unlink(s, fer.id, 'gasOut'),
          link(fer.id, 'gasOut', gv, 'in'),
          link(gv, 'out', vent.id, 'gasIn'),
          { type: 'SetRegulatorRule', id: id(s, 'basinReg'), rule: { name: 'Divert gas to vent when buffer > 6', watch: { machine: fer.id, pool: 'gas' }, valve: gv, compare: 'above', threshold: 6, action: 'open' } },
        ];
      },
    },
    { after: 560, label: 'Neural Adaptations: Biofilm matrix', commands: () => [{ type: 'PurchaseAdaptation', id: 'biofilmMatrix' }] },
    // Distal colon: the console's checklist shows its recovery capped at 55 — only a defensive
    // colony lives there. Walk south and grow a beneficial community on the south-west shelf, sharing
    // the defensive colony's sugar and water lines.
    { after: 640, label: 'distal: grow a generalist colony on the SW shelf (+ water distributor, sugar splitter)', when: enough(19), commands: (s) => [...grow(s, 'dColony', 'generalistColony', 'pad-d-sw-shelf', [108, 74]), ...grow(s, 'dWater', 'distributor', 'pad-d-west', [109.5, 62]), ...grow(s, 'dSugar', 'splitter', 'pad-d-west', [113, 60])] },
    {
      after: 665,
      label: 'distal: share the defensive colony’s water and sugar with the new colony',
      when: enough(8),
      commands: (s) => {
        const at = (defId: string, p: readonly [number, number, number]) => machineAt(s, defId, p[0], p[2]);
        const w3 = at('distributor', D.water3);
        const ss = at('splitter', D.sugarSplit);
        const def = at('defensiveColony', D.defence);
        const col = id(s, 'dColony');
        const dw = id(s, 'dWater');
        const ds = id(s, 'dSugar');
        return [
          ...unlink(s, w3, 'outB'),
          link(w3, 'outB', dw, 'in'),
          link(dw, 'outA', def, 'waterIn'),
          link(dw, 'outB', col, 'waterIn'),
          ...unlink(s, ss, 'outA'),
          link(ss, 'outA', ds, 'in'),
          link(ds, 'outA', def, 'sugarIn'),
          link(ds, 'outB', col, 'sugarIn'),
          { type: 'SetMachineConfig', id: ds, ratio: 0.45, overflow: true },
        ];
      },
    },
  ];
  return steps;
}

export function stage5Script(gateAt: number): ScriptStep[] {
  return relSteps().map((r) => ({ at: gateAt + r.after, label: r.label, ...(r.when ? { when: r.when } : {}), commands: r.commands }));
}

/** Run the Stage 1–5 reference scripts (real commands) on a simulation. */
export function runReferenceCampaign5(sim: Simulation, maxSeconds = 3600, onTick?: (s: WorldState) => void): { gate1: number | null; gate2: number | null; gate3: number | null; gate4: number | null; gate5: number | null; log: RunLogLine[] } {
  const r4 = runReferenceCampaign4(sim, 2400, onTick);
  if (r4.gate4 === null) return { ...r4, gate5: null };
  const steps = stage5Script(r4.gate4);
  let lastHabit = -Infinity;
  const habitTick = (s: WorldState) => {
    onTick?.(s);
    if (s.time - lastHabit < 5 - 1e-9) return;
    lastHabit = s.time;
    for (const c of stage4Habits(s)) sim.enqueue(c);
  };
  const log5 = runScript(sim, steps, maxSeconds - sim.state.time, (s, done) => s.progress.gatesCompleted.includes(5) && done, habitTick);
  return { ...r4, gate5: sim.state.progress.gateTimes['gate-5'] ?? null, log: [...r4.log, ...log5] };
}
