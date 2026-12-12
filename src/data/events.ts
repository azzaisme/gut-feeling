/**
 * Host event catalogue (spec §8.2). Each event runs forecast → active → recovery → result under the
 * seeded EventScheduler (sim/HostDirector.ts). Stage 1 ships the authored First meal; Stage 2 adds
 * Breakfast and Water break. Later events arrive with their stages.
 */
import type { FoodComponent } from './resources';

/**
 * Result predicates (spec §8.2 "evaluate relevant state"):
 * - colonyFed: a colony in the Safe Niche is fed (≥ 50 %) and not dormant at the end.
 * - mealBuffered: every accessible region with a collector ends with a fed, awake colony and the
 *   collectors spilled at most `spillLimit` of the event's food.
 * - hydrated: every accessible region with colonies ends with hydration ≥ `hydration` and a fed colony.
 */
export type EventSuccess =
  | { readonly kind: 'colonyFed' }
  | { readonly kind: 'mealBuffered'; readonly spillLimit: number }
  | { readonly kind: 'hydrated'; readonly hydration: number };

export interface HostEventDef {
  readonly id: string;
  readonly name: string;
  readonly stage: number;
  readonly major: boolean;
  readonly forecastSeconds: number;
  readonly activeSeconds: number;
  readonly recoverySeconds: number;
  /** 'niche' = the authored opening site only; 'allSites' = every accessible collector site. */
  readonly scope: 'niche' | 'allSites';
  /** Extra food and water per site per second during the active phase (on top of quiet supply). */
  readonly foodRate: number;
  readonly waterRate: number;
  readonly composition: Readonly<Record<FoodComponent, number>>;
  /** Weight in seeded selection (0 = authored only). */
  readonly weight: number;
  readonly forecastText: string;
  readonly description: string;
  readonly success: EventSuccess;
  /** Neural log tip shown with a failed result. */
  readonly tip: string;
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
    scope: 'niche',
    // 90 food and 55 water over 60 s (spec §6.2).
    foodRate: 1.5,
    waterRate: 55 / 60,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    weight: 0,
    forecastText: 'First meal incoming',
    description: 'The host eats again: 90 food and 55 water reach the collector over 60 seconds. Digest it and keep the colony fed.',
    success: { kind: 'colonyFed' },
    tip: 'Store food during meals.',
  },
  breakfast: {
    id: 'breakfast',
    name: 'Breakfast',
    stage: 2,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 60,
    recoverySeconds: 30,
    scope: 'allSites',
    foodRate: 1.5,
    waterRate: 0.6,
    composition: { sugar: 0.4, amino: 0.25, lipid: 0.12, fibre: 0.23 },
    weight: 3,
    forecastText: 'Breakfast incoming',
    description: 'A mixed breakfast: +1.5 food/s and +0.6 water/s at every collector site for 60 s. Buffer it — vacuoles keep the colonies fed afterwards.',
    success: { kind: 'mealBuffered', spillLimit: 0.25 },
    tip: 'Give each collector a digester that keeps up, and a vacuole for the surplus.',
  },
  waterBreak: {
    id: 'waterBreak',
    name: 'Water break',
    stage: 2,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 45,
    recoverySeconds: 25,
    scope: 'allSites',
    foodRate: 0,
    waterRate: 1.0,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    weight: 2,
    forecastText: 'Water break incoming',
    description: 'The host drinks: +1.0 water/s at every collector site for 45 s, no extra food. Fill water vacuoles for the dry quiet afterwards.',
    success: { kind: 'hydrated', hydration: 50 },
    tip: 'Route collector water into a vacuole so colonies stay hydrated.',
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
