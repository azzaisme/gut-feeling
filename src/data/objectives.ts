/**
 * Stage gates and guided objectives as explicit predicates (spec §11): no timers disguised as
 * progress, no dependence on particular machine IDs or coordinates.
 */
import type { RegionId } from '../sim/types';

export type GateCondition =
  /** Actual sugar consumed by colonies + tissue uptake in the region (spec §7.3). */
  | { readonly metric: 'sugarDelivered'; readonly region: RegionId; readonly gte: number; readonly label: string }
  /** Highest vitality among fed, non-dormant colonies in the region. */
  | { readonly metric: 'colonyVitality'; readonly region: RegionId; readonly gte: number; readonly label: string };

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
];

/** Guided opening steps (spec §2 step 4–5). Each completes from observed network state. */
export type GuideStepId = 'connectSugar' | 'feedDigester' | 'clearOutputs' | 'stage1' | 'expand';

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
  { id: 'expand', text: 'Keep the niche thriving', hint: 'The villus forest beyond the outlet is still swelling open. Grow more colonies and buffers meanwhile.' },
];
