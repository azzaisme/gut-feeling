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
  | { readonly metric: 'guildsViable'; readonly gte: number; readonly label: string }
  /** SCFA actually produced (ledger) since Stage 3 began — fermenters and fibre colonies (spec §11). */
  | { readonly metric: 'scfaProduced'; readonly gte: number; readonly label: string }
  /** A region's pressure G must stay strictly below `lt` (spec §11 Stage 3: pressure < 60). */
  | { readonly metric: 'pressure'; readonly region: RegionId; readonly lt: number; readonly label: string };

/** Target text for a condition: "35" for at-least goals, "< 60" for limits. */
export function conditionTarget(c: GateCondition): string {
  return 'lt' in c ? `< ${c.lt}` : String(c.gte);
}

/** Whether a gate condition holds for a measured value. */
export function conditionHolds(c: GateCondition, value: number): boolean {
  return 'lt' in c ? value < c.lt : value >= c.gte - 1e-9;
}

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
  {
    stage: 3,
    title: 'Stage 3 — Biological industry',
    summary: 'Ferment fibre: produce 35 SCFA from Stage 3 on, and hold the basin’s pressure below 60 for 90 s.',
    conditions: [
      { metric: 'scfaProduced', gte: 35, label: 'SCFA produced' },
      { metric: 'pressure', region: 'basin', lt: 60, label: 'Basin pressure' },
    ],
    holdSeconds: 90,
    reward: { ap: 3, stipend: 30 },
    payoff: 'The basin turns from stagnant tissue to a bubbling teal and amber ecosystem; the south gate opens.',
  },
];

/** Sealed gates opened by each stage gate (gates never relock). */
export const GATE_OPENS: Readonly<Record<number, { readonly gate: string; readonly unlocks: RegionId | null }>> = {
  1: { gate: 'niche-outlet', unlocks: 'villus' },
  2: { gate: 'villus-east', unlocks: 'basin' },
  // The distal colon arrives in M4: the basin's south ring opens onto a short tunnel with a soft membrane.
  3: { gate: 'basin-south', unlocks: null },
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
  | 'reachBasin'
  | 'basinCollector'
  | 'basinDigester'
  | 'fermenter'
  | 'ventGas'
  | 'scfaUptake'
  | 'stage3'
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
  { id: 'reachBasin', text: 'Walk through the east ring into the fermentation basin', hint: 'East from the villus forest, through the open ring. The basin has its own collector site, rich in fibre.' },
  { id: 'basinCollector', text: 'Grow a collector on the basin inflow socket', hint: 'Under the honey-coloured beam, east of the domed chamber.' },
  { id: 'basinDigester', text: 'Digest the basin share: collector Food → a digester', hint: 'Half of the basin’s food is fibre. Water from the collector’s Water output.' },
  { id: 'fermenter', text: 'Grow a fermenter and feed it Fibre and Water', hint: 'Fermenter: fibre 0.60 + water 0.12/s → SCFA, gas and waste. Its gas needs a safe route.' },
  { id: 'ventGas', text: 'Give the fermenter’s gas a vent over a bubble pool', hint: 'Gas vents grow only over the bubble pools around the chamber. A full gas buffer leaks into the basin as pressure.' },
  { id: 'scfaUptake', text: 'Route SCFA to the SCFA uptake socket and waste to a drain', hint: 'SCFA heals the barrier. Waste → the basin waste drain (or a recycler).' },
  { id: 'stage3', text: 'Produce 35 SCFA and hold basin pressure below 60 for 90 s', hint: 'Keep the vents clear. Tab shows exactly what raises or relieves the pressure.' },
  { id: 'expand', text: 'Keep all three regions thriving', hint: 'The south gate is open but the distal colon is still forming. Buffer events with vacuoles meanwhile.' },
];
