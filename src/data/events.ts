/** Host event catalogue (spec §8.2). M1 ships the authored opening event; the rest arrive with their stages. */
import type { FoodComponent } from './resources';

export interface HostEventDef {
  readonly id: string;
  readonly name: string;
  readonly stage: number;
  readonly major: boolean;
  readonly forecastSeconds: number;
  readonly activeSeconds: number;
  readonly recoverySeconds: number;
  /** Total food and water delivered per collector site over the active phase. */
  readonly foodTotal: number;
  readonly waterTotal: number;
  readonly composition: Readonly<Record<FoodComponent, number>>;
  readonly forecastText: string;
  readonly description: string;
  /**
   * Result predicate (spec §8.2 "evaluate relevant state"): 'colonyFed' = a colony in the region
   * is fed (≥ 50 %) and not dormant at the end; 'colonyViable' additionally needs viability.
   */
  readonly success: 'colonyFed' | 'colonyViable';
}

export const EVENTS: Readonly<Record<string, HostEventDef>> = {
  firstMeal: {
    id: 'firstMeal',
    name: 'First meal',
    stage: 1,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 60,
    recoverySeconds: 20,
    foodTotal: 90,
    waterTotal: 55,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    forecastText: 'First meal incoming',
    description: 'The host eats again: 90 food and 55 water reach the collector over 60 seconds. Digest it and keep the colony fed.',
    success: 'colonyFed',
  },
};

/** Opening timeline (spec §2 step 3–4), simulation seconds after landing. */
export const OPENING = {
  arrivalLineAt: 1.5,
  /** A natural nutrient droplet wakes the dormant digester and supplies the starter reserve once. */
  dropletAt: 5,
  /** Starter reserve supplied by the droplet (spec §6.2): 20 Sugar and 20 Water. */
  reserve: {
    sugar: [
      { machine: 'start-digester', pool: 'sugar', amount: 12 },
      { machine: 'start-colony', pool: 'sugar', amount: 8 },
    ],
    water: [
      { machine: 'start-colony', pool: 'water', amount: 12 },
      { machine: 'start-digester', pool: 'water', amount: 8 },
    ],
  },
  /** If the player never makes the guided connection the meal still arrives (never a softlock). */
  mealFallbackAt: 150,
} as const;
