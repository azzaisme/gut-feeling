/**
 * Final six-minute resilience test (spec §11.1), ending (§11.2) and post-game sandbox goals.
 * Pure data: the simulation (sim/Finale.ts) reads these, the HUD and console render them.
 * Meals and conditions are fictional balance presets, not health or nutrition recommendations.
 */
import type { FoodComponent } from './resources';
import type { EventCategory } from '../sim/types';

export interface FinalePhaseDef {
  readonly id: 'dinner' | 'sleep' | 'dry' | 'normal';
  readonly name: string;
  /** Test time the phase starts / ends (seconds since the test began). */
  readonly from: number;
  readonly to: number;
  /** Goal line shown in the HUD while the phase runs. */
  readonly goal: string;
  /** Extra intake per accessible collector site per second (on top of quiet supply). */
  readonly foodRate: number;
  readonly waterRate: number;
  readonly composition: Readonly<Record<FoodComponent, number>>;
  /** Extra water only during the first `waterBoostSeconds` of the phase (Return to normal: +.5 for 30 s). */
  readonly waterBoost?: { readonly rate: number; readonly seconds: number };
  /** Quiet-supply multipliers and other modifiers in force for the whole phase (§11.1 table). */
  readonly quietFood: number;
  readonly quietWater: number;
  readonly pathogenGrowth: number;
  readonly hydration: number;
  readonly demand: number;
  readonly pressure: number;
  /** Forecast category adaptive regulators key their presets to (spec §10). */
  readonly category: EventCategory | null;
}

const MIXED: Readonly<Record<FoodComponent, number>> = { sugar: 0.35, amino: 0.2, lipid: 0.15, fibre: 0.3 };

/** The four phases, exactly as spec §11.1 (no secret debuffs). */
export const FINALE_PHASES: readonly FinalePhaseDef[] = [
  {
    id: 'dinner',
    name: 'Dinner',
    from: 0,
    to: 90,
    goal: 'Digest and store the big mixed dinner — fill vaults and vacuoles before the host sleeps.',
    foodRate: 2.5,
    waterRate: 0.35,
    composition: MIXED,
    quietFood: 1,
    quietWater: 1,
    pathogenGrowth: 1,
    hydration: 0,
    demand: 1,
    pressure: 0,
    category: 'meal',
  },
  {
    id: 'sleep',
    name: 'Quiet sleep',
    from: 90,
    to: 180,
    goal: 'The host sleeps: supply drops to a trickle. Colonies live on what you stored.',
    foodRate: 0,
    waterRate: 0,
    composition: MIXED,
    quietFood: 0.35,
    quietWater: 0.65,
    pathogenGrowth: 0.75,
    hydration: 0,
    demand: 1,
    pressure: 0,
    category: 'sleep',
  },
  {
    id: 'dry',
    name: 'Dry, stressful afternoon',
    from: 180,
    to: 270,
    goal: 'Dry and stressed: water ×0.35, hydration falling, colonies hungrier, pathogens bolder. Let reserves and regulators carry it.',
    foodRate: 0,
    waterRate: 0,
    composition: MIXED,
    quietFood: 1,
    quietWater: 0.35,
    pathogenGrowth: 1.25,
    hydration: -0.15,
    demand: 1.1,
    pressure: 0,
    category: 'dry',
  },
  {
    id: 'normal',
    name: 'Return to normal',
    from: 270,
    to: 360,
    goal: 'Normal life returns (+0.5 water/s per site for 30 s). Recover: the final check looks at the last 30 seconds.',
    foodRate: 0,
    waterRate: 0,
    composition: MIXED,
    waterBoost: { rate: 0.5, seconds: 30 },
    quietFood: 1,
    quietWater: 1,
    pathogenGrowth: 1,
    hydration: 0,
    demand: 1,
    pressure: 0,
    category: null,
  },
];

export const FINALE = {
  /** Clear forecast between Begin and test time 0 (spec §11.1 "clear 30s forecast (outside test)"). */
  forecastSeconds: 30,
  /** Test length; the evaluation runs at this test time. */
  duration: 360,
  /** Evaluation window: average global recovery over the previous 30 s. */
  windowSeconds: 30,
  /** Pass criteria (spec §11.1). */
  minGlobalRecovery: 75,
  maxPathogen: 35,
  minRegionRecovery: 55,
  guilds: ['generalist', 'fibre', 'protein'] as readonly string[],
  /** Optional achievement (spec §11.1): at most this many player interventions during the test. */
  minimalInterventions: 3,
  /** Attempt results kept in the log. */
  historyCap: 12,
  /** Console reach: E within this many metres of the console starts the readiness panel. */
  consoleReach: 6,
  /** Console position (the crown over the Waste Outlet pedestal, spec §11 Stage 5 payoff). */
  consolePosition: [130, 0, 100.5] as const,
} as const;

/** Commands that count as a player intervention during the final test (results stat, achievement). */
export const INTERVENTION_COMMANDS: ReadonlySet<string> = new Set([
  'PlaceMachine',
  'DemolishMachine',
  'ConnectPorts',
  'RemoveLink',
  'SetMachineConfig',
  'Repair',
  'Undo',
  'ApplyBlueprint',
  'CancelStamp',
  'SendImmuneOrder',
  'AcceptEmergencyDispatch',
  'SetRegulatorRule',
  'RemoveRegulatorRule',
  'ResumeValveControl',
  'PurchaseAdaptation',
  'ResetAdaptations',
]);

/** Ending sequence timing (spec §11.2: 25–40 s real time). Seconds since the ending began. */
export const ENDING = {
  /** Camera follows a nutrient droplet along a real membrane into a thriving colony. */
  dropletEnd: 9,
  /** Pull back through recovered tissue, lighting brightens. */
  pullbackEnd: 21,
  /** Abstract host silhouette, director line. */
  silhouetteEnd: 29,
  /** Title returns with a recovery pulse; then the results screen. */
  titleEnd: 33,
  line: 'Stable. The system can take it from here.',
} as const;

/**
 * Optional rotating sandbox goals (spec §11.2: "e.g. keep one region stable through sleep, expand
 * diversity"). No compulsory unlocks; completing one pays a small Biomass bonus and rotates to the
 * next. `hold` goals need their predicate to hold for `seconds` without a break (1 s grace);
 * `event` goals are judged at the result of the next host event of `category`.
 */
export type SandboxGoalDef =
  | { readonly id: string; readonly kind: 'hold'; readonly text: string; readonly seconds: number; readonly metric: SandboxMetric; readonly gte?: number; readonly lte?: number }
  | { readonly id: string; readonly kind: 'event'; readonly text: string; readonly category: EventCategory; readonly metric: SandboxMetric; readonly gte?: number; readonly lte?: number };

export type SandboxMetric = 'minRecovery' | 'maxPathogen' | 'viableColonies' | 'storedWater' | 'storedMixed' | 'globalRecovery' | 'minHydration';

export const SANDBOX_GOALS: readonly SandboxGoalDef[] = [
  { id: 'sleepStable', kind: 'event', category: 'sleep', text: 'Keep every region at recovery ≥ 70 through the next Quiet sleep.', metric: 'minRecovery', gte: 70 },
  { id: 'diversity', kind: 'hold', seconds: 60, text: 'Expand diversity: 8 viable colonies at once for 60 s.', metric: 'viableColonies', gte: 8 },
  { id: 'cleanColon', kind: 'hold', seconds: 120, text: 'Keep every region’s pathogen load ≤ 15 for 2 minutes.', metric: 'maxPathogen', lte: 15 },
  { id: 'deepReserves', kind: 'hold', seconds: 30, text: 'Hold 120 water in storage for 30 s.', metric: 'storedWater', gte: 120 },
  { id: 'dryHydrated', kind: 'event', category: 'dry', text: 'Keep every region’s hydration ≥ 60 through the next dry afternoon.', metric: 'minHydration', gte: 60 },
  { id: 'thriving', kind: 'hold', seconds: 180, text: 'Keep global health ≥ 85 for 3 minutes.', metric: 'globalRecovery', gte: 85 },
];

export const SANDBOX = {
  /** Biomass bonus for completing an optional goal (no AP, no unlocks). */
  goalBiomass: 10,
} as const;
