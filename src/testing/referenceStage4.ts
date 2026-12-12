/**
 * Test-only scripted reference factory for Stage 4 (spec §18.2 step 4), continuing the Stage 1–3
 * reference run. Real player commands only (no health or currency writes). Times are relative to the
 * Stage 3 gate (when the distal colon opens). The player walks south through the basin's ring into
 * the distal colon, marks the strongest patch with the precharged demo beacon, then grows a
 * self-contained west-pad factory and an east-pad immune cluster:
 *
 *   distal collector → digester; collector water → three distributors → digester, fermenter, mucus
 *   gland, defensive colony; digester fibre → fermenter (gas → vent over the distal bubble pool);
 *   fermenter SCFA + digester lipid (overflow → uptake A) → mucus gland → mucus splitter → mucus
 *   repair socket + defensive colony (within 10 m of the west patch); digester sugar → splitter →
 *   defensive colony / east sugar line → enzyme gland + beacon (overflow → uptake B); digester
 *   amino → enzyme gland → beacon; wastes → merger → relief outlet / drain.
 *
 * Standing habits of an attentive player, checked every few seconds: send any charged, ready beacon
 * at the strongest patch of the worst colon region, and repair structures that pathogens damaged.
 * Stage 4 completes when both colon regions hold barrier ≥ 65 and pathogens ≤ 25 for 90 s.
 */
import { IMMUNITY } from '../data/balance';
import type { GameCommand } from '../sim/Commands';
import { activeOrderIn, previewOrder } from '../sim/Immunity';
import type { Simulation } from '../sim/Simulation';
import type { WorldState } from '../sim/WorldState';
import { machineAt, runScript, type ScriptStep } from './referenceStage1';
import { runReferenceCampaign3 } from './referenceStage3';
import type { RunLogLine } from './referenceStage2';

/** Distal layout used by the reference factory (west pad x 103–117.5, z 52–63; east pad x 132.5–147). */
export const D = {
  collector: [113, 0, 47],
  digester: [115.5, 0, 54],
  water1: [111, 0, 53],
  water2: [104, 0, 53.5],
  water3: [104, 0, 58],
  fermenter: [107.5, 0, 54],
  vent: [121, 0, 53],
  gland: [111, 0, 58],
  lipidSplit: [106.5, 0, 57.5],
  sugarSplit: [115.5, 0, 58],
  mucusSplit: [115.5, 0, 62],
  defence: [107, 0, 61.5],
  wasteMerge: [111, 0, 62],
  relief: [125, 0, 58.5],
  enzymeGland: [134, 0, 56],
  aminoSplit: [133.5, 0, 53],
  absorb: [104, 0, 62],
  sugarEast: [133.5, 0, 59.5],
  sugarBeacon: [137, 0, 59.5],
  beacon2: [140.5, 0, 59.5],
  defence2: [112, 1.5, 76],
  defence2Sugar: [104, 0, 62],
} as const;

interface RelStep {
  after: number;
  label: string;
  when?: (s: WorldState) => boolean;
  commands: (s: WorldState) => GameCommand[];
}

const at = (s: WorldState, defId: string, p: readonly [number, number, number]) => machineAt(s, defId, p[0], p[2]);
const enough = (n: number) => (s: WorldState) => s.biomass >= n;
const place = (defId: string, p: readonly [number, number, number], yaw = 0): GameCommand => ({ type: 'PlaceMachine', defId, position: [p[0], p[1], p[2]], yaw });
const link = (source: string, sourcePort: string, target: string, targetPort: string): GameCommand => ({ type: 'ConnectPorts', source, sourcePort, target, targetPort });

function strongestPatch(s: WorldState, region: 'distal' | 'basin'): string | null {
  let best: { id: string; strength: number } | null = null;
  for (const p of s.patches) if (p.region === region && (!best || p.strength > best.strength)) best = p;
  return best?.id ?? null;
}

const REL_STEPS: readonly RelStep[] = [
  // Walk south from the basin's east pad, through the south ring and the corridor (~45 s), read the
  // director's line and press E on the demo beacon: the first immune order (spec §11 Stage 4).
  {
    after: 45,
    label: 'distal: mark the strongest patch with the precharged demo beacon',
    commands: (s) => {
      const p = strongestPatch(s, 'distal');
      return p ? [{ type: 'SendImmuneOrder', beacon: 'd-demo-beacon', patch: p }] : [];
    },
  },
  { after: 55, label: 'distal: grow a collector on the distal inflow socket', when: enough(8), commands: () => [place('collector', D.collector)] },
  { after: 62, label: 'distal: grow a digester on the west pad', when: enough(12), commands: () => [place('digester', D.digester)] },
  {
    after: 68,
    label: 'distal: collector Food → digester; sugar and amino to the uptake sockets for now',
    when: enough(8),
    commands: (s) => {
      const d = at(s, 'digester', D.digester);
      return [link(at(s, 'collector', D.collector), 'foodOut', d, 'foodIn'), link(d, 'sugarOut', 'd-sock-uptake-b', 'in'), link(d, 'aminoOut', 'd-sock-uptake-a', 'in')];
    },
  },
  { after: 76, label: 'distal: grow a fermenter and a vent over the bubble pool', when: enough(21), commands: () => [place('fermenter', D.fermenter), place('gasVent', D.vent)] },
  {
    after: 84,
    label: 'distal: fibre and gas for the fermenter',
    when: enough(6),
    commands: (s) => {
      const f = at(s, 'fermenter', D.fermenter);
      return [link(at(s, 'digester', D.digester), 'fibreOut', f, 'fibreIn'), link(f, 'gasOut', at(s, 'gasVent', D.vent), 'gasIn')];
    },
  },
  { after: 92, label: 'distal: water distributors', when: enough(9), commands: () => [place('distributor', D.water1), place('distributor', D.water2), place('distributor', D.water3)] },
  {
    after: 98,
    label: 'distal: water line → digester and fermenter, onwards',
    when: enough(10),
    commands: (s) => [
      link(at(s, 'collector', D.collector), 'waterOut', at(s, 'distributor', D.water1), 'in'),
      link(at(s, 'distributor', D.water1), 'outA', at(s, 'digester', D.digester), 'waterIn'),
      link(at(s, 'distributor', D.water1), 'outB', at(s, 'distributor', D.water2), 'in'),
      link(at(s, 'distributor', D.water2), 'outA', at(s, 'fermenter', D.fermenter), 'waterIn'),
      link(at(s, 'distributor', D.water2), 'outB', at(s, 'distributor', D.water3), 'in'),
    ],
  },
  { after: 110, label: 'distal: grow a mucus gland (+ lipid and mucus splitters, absorption node)', when: enough(30), commands: () => [place('mucusGland', D.gland), place('splitter', D.lipidSplit), place('splitter', D.mucusSplit), place('absorptionNode', D.absorb)] },
  {
    after: 120,
    label: 'distal: lipid (overflow → absorption), SCFA and water into the gland; mucus → repair socket',
    when: enough(18),
    commands: (s) => {
      const g = at(s, 'mucusGland', D.gland);
      const ls = at(s, 'splitter', D.lipidSplit);
      const ms = at(s, 'splitter', D.mucusSplit);
      return [
        link(at(s, 'digester', D.digester), 'lipidOut', ls, 'in'),
        link(ls, 'outA', g, 'lipidIn'),
        link(ls, 'outB', at(s, 'absorptionNode', D.absorb), 'in'),
        { type: 'SetMachineConfig', id: ls, ratio: 1, overflow: true },
        link(at(s, 'fermenter', D.fermenter), 'scfaOut', g, 'scfaIn'),
        link(at(s, 'distributor', D.water3), 'outA', g, 'waterIn'),
        link(g, 'mucusOut', ms, 'in'),
        link(ms, 'outA', 'd-sock-mucus', 'in'),
        { type: 'SetMachineConfig', id: ms, ratio: 0.75, overflow: true },
      ];
    },
  },
  { after: 135, label: 'distal: wastes → merger → relief outlet on the floor channel', when: enough(12), commands: () => [place('merger', D.wasteMerge), place('reliefOutlet', D.relief)] },
  {
    after: 141,
    label: 'distal: fermenter + gland waste → relief outlet',
    when: enough(8),
    commands: (s) => {
      const wm = at(s, 'merger', D.wasteMerge);
      return [link(at(s, 'fermenter', D.fermenter), 'wasteOut', wm, 'inA'), link(at(s, 'mucusGland', D.gland), 'wasteOut', wm, 'inB'), link(wm, 'out', at(s, 'reliefOutlet', D.relief), 'in')];
    },
  },
  { after: 150, label: 'distal: grow a defensive colony beside the west patch (+ sugar splitter)', when: enough(20), commands: () => [place('defensiveColony', D.defence), place('splitter', D.sugarSplit)] },
  {
    after: 158,
    label: 'distal: sugar (surplus → uptake B), mucus and water into the defensive colony',
    when: enough(12),
    commands: (s) => {
      const d = at(s, 'defensiveColony', D.defence);
      const dig = at(s, 'digester', D.digester);
      const ss = at(s, 'splitter', D.sugarSplit);
      const old = Object.values(s.links).find((l) => l.source === dig && l.sourcePort === 'sugarOut');
      return [
        ...(old ? [{ type: 'RemoveLink', id: old.id } as GameCommand] : []),
        link(dig, 'sugarOut', ss, 'in'),
        link(ss, 'outA', d, 'sugarIn'),
        link(ss, 'outB', 'd-sock-uptake-b', 'in'),
        { type: 'SetMachineConfig', id: ss, ratio: 0.6, overflow: true },
        link(at(s, 'splitter', D.mucusSplit), 'outB', d, 'mucusIn'),
        link(at(s, 'distributor', D.water3), 'outB', d, 'waterIn'),
      ];
    },
  },
  // East pad: an enzyme gland recharges the demo beacon (spec §18.2 step 4); spare amino overflows
  // to uptake A so a full beacon never backs amino up into the digester.
  { after: 175, label: 'distal: east immune cluster (enzyme gland, amino and sugar splitters)', when: enough(26), commands: () => [place('enzymeGland', D.enzymeGland), place('splitter', D.aminoSplit), place('splitter', D.sugarEast), place('splitter', D.sugarBeacon)] },
  {
    after: 185,
    label: 'distal: amino + sugar → enzyme gland → beacon (surplus sugar → uptake B); gland waste → drain',
    when: enough(24),
    commands: (s) => {
      const dig = at(s, 'digester', D.digester);
      const eg = at(s, 'enzymeGland', D.enzymeGland);
      const as = at(s, 'splitter', D.aminoSplit);
      const se = at(s, 'splitter', D.sugarEast);
      const ss = at(s, 'splitter', D.sugarSplit);
      const sb = at(s, 'splitter', D.sugarBeacon);
      const oldA = Object.values(s.links).find((l) => l.source === dig && l.sourcePort === 'aminoOut');
      const oldS = Object.values(s.links).find((l) => l.source === ss && l.sourcePort === 'outB');
      return [
        ...[oldA, oldS].filter((l) => !!l).map((l) => ({ type: 'RemoveLink', id: l!.id }) as GameCommand),
        link(dig, 'aminoOut', as, 'in'),
        link(as, 'outA', eg, 'aminoIn'),
        link(as, 'outB', 'd-sock-uptake-a', 'in'),
        { type: 'SetMachineConfig', id: as, ratio: 1, overflow: true },
        link(ss, 'outB', se, 'in'),
        link(se, 'outA', eg, 'sugarIn'),
        link(se, 'outB', sb, 'in'),
        { type: 'SetMachineConfig', id: se, ratio: 0.45, overflow: true },
        link(sb, 'outA', 'd-demo-beacon', 'sugarIn'),
        link(sb, 'outB', 'd-sock-uptake-b', 'in'),
        { type: 'SetMachineConfig', id: sb, ratio: 1, overflow: true },
        link(eg, 'enzymeOut', 'd-demo-beacon', 'enzymeIn'),
        link(eg, 'wasteOut', 'd-sock-drain', 'in'),
      ];
    },
  },
];

/** Stage 4 script steps, anchored at the Stage 3 gate time (when the distal colon opens). */
export function stage4Script(gateAt: number): ScriptStep[] {
  return REL_STEPS.map((r) => ({ at: gateAt + r.after, label: r.label, ...(r.when ? { when: r.when } : {}), commands: r.commands }));
}

/**
 * Standing habits (every 5 s of sim time): dispatch every charged, ready beacon at the strongest
 * patch of the colon region with the higher P (one order per region, two worldwide), and repair
 * structures below 45 integrity. Returns the commands to enqueue (all validated by the sim).
 */
export function stage4Habits(s: WorldState): GameCommand[] {
  const out: GameCommand[] = [];
  const regions = (['distal', 'basin'] as const).filter((r) => s.regions[r].unlocked && s.patches.some((p) => p.region === r)).sort((a, b) => s.regions[b].pathogen - s.regions[a].pathogen);
  const busy = new Set<string>();
  for (const b of Object.values(s.machines)) {
    if (!b.beacon || b.beacon.charge < IMMUNITY.orderCost || b.beacon.cooldown > 0) continue;
    for (const r of regions) {
      if (busy.has(r) || activeOrderIn(s, r)) continue;
      const p = strongestPatch(s, r);
      if (p && previewOrder(s, b.id, p).ok) {
        out.push({ type: 'SendImmuneOrder', beacon: b.id, patch: p });
        busy.add(r);
        break;
      }
    }
  }
  let bio = s.biomass;
  for (const m of Object.values(s.machines)) {
    if (m.fixed || m.maturation < 1 || m.integrity >= 45 || bio < 6) continue;
    out.push({ type: 'Repair', id: m.id });
    bio -= 2;
  }
  return out;
}

/** Run the Stage 1–4 reference scripts (real commands) on a simulation. */
export function runReferenceCampaign4(sim: Simulation, maxSeconds = 2400, onTick?: (s: WorldState) => void): { gate1: number | null; gate2: number | null; gate3: number | null; gate4: number | null; log: RunLogLine[] } {
  const r3 = runReferenceCampaign3(sim, 1500, onTick);
  if (r3.gate3 === null) return { ...r3, gate4: null };
  const steps = stage4Script(r3.gate3);
  let lastHabit = -Infinity;
  const habitTick = (s: WorldState) => {
    onTick?.(s);
    // Habits start once the player has reached the distal colon and used the demo beacon.
    if (s.time < r3.gate3! + 50 || s.time - lastHabit < 5 - 1e-9) return;
    lastHabit = s.time;
    for (const c of stage4Habits(s)) sim.enqueue(c);
  };
  const log4 = runScript(sim, steps, maxSeconds - sim.state.time, (s, done) => s.progress.gatesCompleted.includes(4) && done, habitTick);
  return { ...r3, gate4: sim.state.progress.gateTimes['gate-4'] ?? null, log: [...r3.log, ...log4] };
}
