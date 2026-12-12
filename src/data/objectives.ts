/**
 * Stage gates and guided objectives as explicit predicates (spec §11): no timers disguised as
 * progress, no dependence on particular machine IDs or coordinates.
 */
import type { RegionId } from '../sim/types';

export type GateCondition =
  /** Actual sugar consumed by colonies + tissue uptake in the region (spec §7.3). */
  | { readonly metric: 'sugarDelivered'; readonly region: RegionId; readonly gte: number; readonly label: string }
  /** Highest vitality among fed, non-dormant colonies in the region. */
  | { readonly metric: 'colonyVitality'; readonly region: RegionId; readonly gte: number; readonly label: string }
  /**
   * Distinct beneficial guilds (generalist / fibre / protein) that each have at least one fed
   * colony with vitality ≥ 55 and population ≥ 40, anywhere in the accessible world (spec §6.3).
   */
  | { readonly metric: 'guildsViable'; readonly gte: number; readonly label: string };

export interface StageGateDef {
  readonly stage: number;
  readonly title: string;
  readonly summary: string;
  readonly conditions: readonly GateCondition[];
  /** Simultaneous hold required, seconds (0 = instantaneous). */
  readonly holdSeconds: number;
  readonly reward: { readonly ap: number; readonly stipend: number };
  readonly payoff: string;
}

export const STAGE_GATES: readonly StageGateDef[] = [
  {
    stage: 1,
    title: 'Stage 1 — Primitive',
    summary: 'Feed the starter colony: deliver 25 Sugar to colonies or tissue uptake and raise a colony to vitality 60.',
    conditions: [
      { metric: 'sugarDelivered', region: 'niche', gte: 25, label: 'Sugar delivered' },
      { metric: 'colonyVitality', region: 'niche', gte: 60, label: 'Colony vitality' },
    ],
    holdSeconds: 0,
    reward: { ap: 3, stipend: 30 },
    payoff: 'The outlet ring opens and the first colony glows.',
  },
  {
    stage: 2,
    title: 'Stage 2 — Colonisation',
    summary: 'Keep any two colony guilds viable (fed, vitality ≥ 55, population ≥ 40) at the same time for 60 s.',
    conditions: [{ metric: 'guildsViable', gte: 2, label: 'Viable guilds' }],
    holdSeconds: 60,
    reward: { ap: 3, stipend: 30 },
    payoff: 'The villi stand upright, the veins glow, and the basin gate opens.',
  },
];

/** Sealed gates opened by each stage gate (gates never relock). */
export const GATE_OPENS: Readonly<Record<number, { readonly gate: string; readonly unlocks: RegionId | null }>> = {
  1: { gate: 'niche-outlet', unlocks: 'villus' },
  // The basin itself arrives in M3: the villus east ring opens onto a short tunnel with a soft membrane.
  2: { gate: 'villus-east', unlocks: null },
};

/** Guided opening steps (spec §2 step 4–5). Each completes from observed network state. */
export type GuideStepId =
  | 'connectSugar'
  | 'feedDigester'
  | 'clearOutputs'
  | 'stage1'
  | 'reachVillus'
  | 'villusCollector'
  | 'villusDigester'
  | 'newGuild'
  | 'byproducts'
  | 'stage2'
  | 'expand';

export interface GuideStepDef {
  readonly id: GuideStepId;
  readonly text: string;
  readonly hint: string;
}

export const GUIDE_STEPS: readonly GuideStepDef[] = [
  { id: 'connectSugar', text: 'Link the digester’s Sugar output to the colony', hint: 'Press F, click the glowing amber port on the digester, then the colony’s Sugar input.' },
  { id: 'feedDigester', text: 'Feed the digester from the collector', hint: 'F: collector Food output → digester Food input. The meal is on its way.' },
  { id: 'clearOutputs', text: 'Give amino, lipid and fibre somewhere to go', hint: 'Link them to the uptake sockets and the fibre overflow (or a vacuole) so the digester never jams.' },
  { id: 'stage1', text: 'Deliver 25 Sugar and grow a colony to vitality 60', hint: 'Extra sugar can go to the host nutrient uptake. Store spare food or sugar in a vacuole for after the meal.' },
  { id: 'reachVillus', text: 'Walk through the outlet into the villus forest', hint: 'East, through the open ring. The forest has its own collector site and a tissue seep of water.' },
  { id: 'villusCollector', text: 'Grow a collector on the villus inflow socket', hint: 'Under the gold beam. Each region gets its own share of every meal (M shows local supply).' },
  { id: 'villusDigester', text: 'Digest the villus share: collector Food → a new digester', hint: 'Water for it: the seep or the collector’s Water output (split it with a splitter).' },
  { id: 'newGuild', text: 'Grow a second guild: a protein breeding colony', hint: 'Protein guild: amino + a little sugar + water. Suitability is shown on the build ghost.' },
  { id: 'byproducts', text: 'Give the colony’s waste somewhere to go', hint: 'Waste → water recycler (clean water back) → residual to the villus waste drain.' },
  { id: 'stage2', text: 'Keep two guilds viable for 60 s', hint: 'Both colonies need steady feed and water. Keep the starter colony in the niche fed too.' },
  { id: 'expand', text: 'Keep both regions thriving', hint: 'The basin gate is open but the basin is still forming. Buffer events with vacuoles meanwhile.' },
];
