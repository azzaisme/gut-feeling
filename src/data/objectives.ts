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
  | { readonly metric: 'pressure'; readonly region: RegionId; readonly lt: number; readonly label: string }
  /** A region's barrier integrity B (spec §11 Stage 4: both colon regions B ≥ 65). */
  | { readonly metric: 'barrier'; readonly region: RegionId; readonly gte: number; readonly label: string }
  /** A region's pathogen load P must be at most `lte` (spec §11 Stage 4: P ≤ 25). */
  | { readonly metric: 'pathogen'; readonly region: RegionId; readonly lte: number; readonly label: string }
  /** Lowest recovery score R over all four regions (spec §4 Stage 5: all zones health ≥ 65; 0 while any is locked). */
  | { readonly metric: 'recoveryMin'; readonly gte: number; readonly label: string }
  /** Units of a resource held in actual operational storage buffers — vacuoles and reserve vaults (spec §7.3). */
  | { readonly metric: 'stored'; readonly resource: 'water' | 'mixed'; readonly gte: number; readonly label: string };

/** Target text for a condition: "35" for at-least goals, "< 60" for limits. */
export function conditionTarget(c: GateCondition): string {
  return 'lt' in c ? `< ${c.lt}` : 'lte' in c ? `≤ ${c.lte}` : String(c.gte);
}

/** Whether a gate condition holds for a measured value. */
export function conditionHolds(c: GateCondition, value: number): boolean {
  return 'lt' in c ? value < c.lt : 'lte' in c ? value <= c.lte + 1e-9 : value >= c.gte - 1e-9;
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
  {
    stage: 4,
    title: 'Stage 4 — Intestinal engineering',
    summary: 'Heal the colon: in both the fermentation basin and the distal colon, barrier ≥ 65 and pathogen load ≤ 25, held together for 90 s.',
    conditions: [
      { metric: 'barrier', region: 'basin', gte: 65, label: 'Basin barrier' },
      { metric: 'pathogen', region: 'basin', lte: 25, label: 'Basin pathogens' },
      { metric: 'barrier', region: 'distal', gte: 65, label: 'Distal barrier' },
      { metric: 'pathogen', region: 'distal', lte: 25, label: 'Distal pathogens' },
    ],
    holdSeconds: 90,
    reward: { ap: 3, stipend: 30 },
    payoff: 'Damaged tissue closes, surviving flora return and immune cells patrol peacefully; the Waste Outlet’s neural console wakes (Stage 5 forming).',
  },
  {
    stage: 5,
    title: 'Stage 5 — Symbiosis',
    summary: 'All four regions recovery ≥ 65, all three guilds viable, and 30 Water and 30 Mixed Nutrient held in storage (vacuoles or reserve vaults) — together for 15 s.',
    conditions: [
      { metric: 'recoveryMin', gte: 65, label: 'Weakest region R' },
      { metric: 'guildsViable', gte: 3, label: 'Viable guilds' },
      { metric: 'stored', resource: 'water', gte: 30, label: 'Water in storage' },
      { metric: 'stored', resource: 'mixed', gte: 30, label: 'Mixed nutrient in storage' },
    ],
    holdSeconds: 15,
    reward: { ap: 3, stipend: 30 },
    payoff: 'A whole-world neural pulse reveals the connected regions; the final-test console in the Waste Outlet comes alive and the adaptive regulator unlocks.',
  },
];

/** Sealed gates opened by each stage gate (gates never relock). */
export const GATE_OPENS: Readonly<Record<number, { readonly gate: string; readonly unlocks: RegionId | null }>> = {
  1: { gate: 'niche-outlet', unlocks: 'villus' },
  2: { gate: 'villus-east', unlocks: 'basin' },
  3: { gate: 'basin-south', unlocks: 'distal' },
  // Stage 5 readiness tease: the neural console in the Waste Outlet lights up (Stage 5 is M5).
  4: { gate: 'outlet-console', unlocks: null },
  // Stage 6 (spec §11): the final-test neural console wakes; the finale itself is M6.
  5: { gate: 'final-console', unlocks: null },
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
  | 'reachDistal'
  | 'distalCollector'
  | 'markPatch'
  | 'mucusGland'
  | 'defensiveColony'
  | 'stage4'
  | 'vault'
  | 'mixer'
  | 'mixedFeed'
  | 'regulator'
  | 'stage5'
  | 'ready';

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
  { id: 'reachDistal', text: 'Walk through the south ring into the distal colon', hint: 'South from the basin’s domed chamber. The distal colon is the most damaged region yet.' },
  { id: 'distalCollector', text: 'Grow a collector on the distal inflow socket', hint: 'Under the rose beam by the north mouth. Every site now gets 1.2 food and 0.75 water per second.' },
  { id: 'markPatch', text: 'Mark a pathogen patch for immune support', hint: 'Press E on the precharged gifted beacon (west pad) and pick a ✹ patch — or select it on the map (M). Recharge it with Enzyme + Sugar.' },
  { id: 'mucusGland', text: 'Grow a mucus gland and feed the mucus repair socket', hint: 'Lipid + SCFA + Water → Mucus. The socket under the healing arch spreads a protective film and coats patches.' },
  { id: 'defensiveColony', text: 'Grow a fed defensive colony within 10 m of a patch', hint: 'Sugar + Mucus + Water. While fed it crowds out every patch within 10 m of its root — the long-term answer.' },
  { id: 'stage4', text: 'Both colon regions: barrier ≥ 65 and pathogens ≤ 25 for 90 s', hint: 'Mucus and SCFA heal the barrier; defensive colonies, coats and immune orders shrink patches. Tab shows every cause.' },
  { id: 'vault', text: 'Grow a reserve vault and fill it with water', hint: 'Reserve vaults hold 100. Set a priority threshold so it fills first, and keep an emergency reserve for dry spells.' },
  { id: 'mixer', text: 'Grow a nutrient mixer: sugar, amino, fibre and water → mixed nutrient', hint: 'Mixed nutrient (pale rainbow) is a new resource every guild can eat when its own feed runs short.' },
  { id: 'mixedFeed', text: 'Store mixed nutrient: mixer → vault (or vacuole)', hint: 'Stage 5 needs 30 water and 30 mixed nutrient held in storage at once.' },
  { id: 'regulator', text: 'Teach a valve when to open: grow a regulator and pick a preset', hint: 'Regulators watch a buffer and open or close routing valves in their region — “Fill reserve first” is a good start. Tab shows the dotted neural lines.' },
  { id: 'stage5', text: 'All regions R ≥ 65, three guilds viable, 30 water + 30 mixed stored — 15 s', hint: 'Every region needs a fed, viable colony. A fibre, a protein and a generalist colony must each be viable somewhere.' },
  { id: 'ready', text: 'Begin the final test at the neural console in the Waste Outlet', hint: 'Press E at the crown of light in the Waste Outlet. Fill your vaults and vacuoles first, and teach an adaptive regulator to release reserves on a dry forecast. A healthy factory passes the six minutes without clicks.' },
];
