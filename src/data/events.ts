/**
 * Host event catalogue (spec §8.2). Each event runs forecast → active → recovery → result under the
 * seeded EventScheduler (sim/HostDirector.ts). Stage 1 ships the authored First meal; Stage 2 adds
 * Breakfast and Water break; Stage 3 adds Pizza night, the Fibre-rich meal, Quiet sleep and the
 * Peristaltic pulse. Later events arrive with their stages.
 *
 * Modifiers (supply multipliers, pathogen growth, pressure, link throttle) are *derived* from the
 * active event every tick and never written into persistent state, so they restore exactly when
 * the event ends (spec §18.1 "modifiers restore").
 */
import type { FoodComponent } from './resources';
import type { EventCategory } from '../sim/types';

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
  | { readonly kind: 'hydrated'; readonly hydration: number }
  /** Every accessible region with colonies ends with a fed colony and pressure below `maxPressure`. */
  | { readonly kind: 'pressureHeld'; readonly maxPressure: number; readonly spillLimit: number }
  /** Every accessible region with colonies ends with a fed colony (reserves bridged the event). */
  | { readonly kind: 'coloniesFed' }
  /** The Residual bloom's nest is gone or down to `fraction` of its seeded strength at the result. */
  | { readonly kind: 'bloomContained'; readonly fraction: number };

/** Modifiers applied while the event is active (neutral values when omitted). */
export interface EventModifiers {
  /** Quiet supply multipliers (spec §8.2 Quiet sleep: food ×.35, water ×.65). */
  readonly quietFood?: number;
  readonly quietWater?: number;
  /** Pathogen growth multiplier (Quiet sleep ×.75). */
  readonly pathogenGrowth?: number;
  /** Host pressure modifier, per second, in every accessible region (Fibre-rich meal). */
  readonly pressure?: number;
  /** Link rate multiplier inside the marked peristaltic band (Peristaltic pulse ×.5). */
  readonly linkThrottle?: number;
  /** Hydration modifier, H per second, in every accessible region (Dry afternoon −0.15). */
  readonly hydration?: number;
  /** Colony feed demand multiplier (Stress signal ×1.10): colonies eat more for the same yield. */
  readonly demand?: number;
}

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
  readonly modifiers?: EventModifiers;
  /** Residual bloom: seed one visible nest of this strength in the weakest open colon region (spec §8.2). */
  readonly bloom?: { readonly strength: number };
  /** Forecast category an adaptive regulator can key a preset to (spec §10). */
  readonly category: EventCategory;
}

export const EVENTS: Readonly<Record<string, HostEventDef>> = {
  firstMeal: {
    id: 'firstMeal',
    category: 'meal',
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
    category: 'meal',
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
    category: 'water',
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
  // ---- Stage 3 (spec §8.2) ----
  pizzaNight: {
    id: 'pizzaNight',
    category: 'meal',
    name: 'Pizza night',
    stage: 3,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 90,
    recoverySeconds: 30,
    scope: 'allSites',
    foodRate: 2.5,
    waterRate: 0.3,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.25, fibre: 0.1 },
    weight: 2,
    forecastText: 'Pizza night incoming',
    description: 'A big, rich meal: +2.5 food/s at every collector site for 90 s, heavy in sugar and lipids. Digesters back up — route lipids to uptake and store the excess in vacuoles.',
    success: { kind: 'mealBuffered', spillLimit: 0.5 },
    tip: 'Enzymes speed a digester to 1.8 food/s; vacuoles of food hold what the digesters cannot take yet.',
  },
  fibreRich: {
    id: 'fibreRich',
    category: 'meal',
    name: 'Fibre-rich meal',
    stage: 3,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 75,
    recoverySeconds: 30,
    scope: 'allSites',
    foodRate: 1.8,
    waterRate: 0.3,
    composition: { sugar: 0.25, amino: 0.15, lipid: 0.05, fibre: 0.55 },
    weight: 2,
    forecastText: 'Fibre-rich meal incoming',
    description: 'A fibre-rich meal: +1.8 food/s at every site for 75 s, more than half of it fibre, and the gut’s own fermentation raises pressure (+0.1/s). Feed the fermenters and keep the vents clear.',
    // Judged on pressure and fed colonies only: a meal this large spills at small collectors anyway.
    success: { kind: 'pressureHeld', maxPressure: 60, spillLimit: 1 },
    tip: 'Give every fermenter’s gas a vent over a bubble pool; a full gas buffer leaks into the region.',
    // Mild by design (spec §11: the Stage 3 pressure teaching event must be survivable while the
    // first vent grows): +0.1/s alone settles at G = 4.
    modifiers: { pressure: 0.1 },
  },
  quietSleep: {
    id: 'quietSleep',
    category: 'sleep',
    name: 'Quiet sleep',
    stage: 3,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 90,
    recoverySeconds: 25,
    scope: 'allSites',
    foodRate: 0,
    waterRate: 0,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    weight: 2,
    forecastText: 'The host is falling asleep',
    description: 'The host sleeps: quiet food supply ×0.35 and water ×0.65 for 90 s; pathogens grow more slowly (×0.75). Colonies live on what you stored.',
    success: { kind: 'coloniesFed' },
    tip: 'Keep a vacuole of sugar (or food) and one of water beside each colony, with a reserve threshold.',
    modifiers: { quietFood: 0.35, quietWater: 0.65, pathogenGrowth: 0.75 },
  },
  peristalticPulse: {
    id: 'peristalticPulse',
    category: 'pulse',
    name: 'Peristaltic pulse',
    stage: 3,
    major: false,
    forecastSeconds: 20,
    activeSeconds: 30,
    recoverySeconds: 20,
    scope: 'allSites',
    foodRate: 0,
    waterRate: 0,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    weight: 2,
    forecastText: 'Peristaltic pulse coming',
    description: 'A wave of muscle squeezes one marked stretch of tissue for 30 s: links crossing it run at half rate. Nothing is destroyed — stored feed or a route around it keeps colonies going.',
    success: { kind: 'coloniesFed' },
    tip: 'Keep small buffers near colonies, or route a second link around the marked band.',
    modifiers: { linkThrottle: 0.5 },
  },
  // ---- Stage 4 (spec §8.2) ----
  residualBloom: {
    id: 'residualBloom',
    category: 'bloom',
    name: 'Residual bloom',
    stage: 4,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 60,
    recoverySeconds: 30,
    scope: 'allSites',
    foodRate: 0,
    waterRate: 0,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    weight: 2,
    forecastText: 'Residual bloom forming',
    description: 'A residual pocket wakes: one visible pathogen nest (strength 20) appears on a weak patch of colon tissue and grows faster (×1.25) for 60 s. Mark it for immune support, coat it with mucus or crowd it out with a defensive colony.',
    success: { kind: 'bloomContained', fraction: 0.5 },
    tip: 'Charge an immune beacon before the bloom, and keep a fed defensive colony within 10 m of weak tissue.',
    modifiers: { pathogenGrowth: 1.25 },
    bloom: { strength: 20 },
  },
  dryAfternoon: {
    id: 'dryAfternoon',
    category: 'dry',
    name: 'Dry afternoon',
    stage: 4,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 90,
    recoverySeconds: 30,
    scope: 'allSites',
    foodRate: 0,
    waterRate: 0,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    weight: 2,
    forecastText: 'A dry afternoon is coming',
    description: 'The host forgets to drink: quiet water supply ×0.35 and hydration −0.15/s in every region for 90 s. Stored water and recyclers keep the colonies going.',
    success: { kind: 'hydrated', hydration: 50 },
    tip: 'Fill water vacuoles before the forecast ends and recycle waste into water.',
    modifiers: { quietWater: 0.35, hydration: -0.15 },
  },
  // ---- Stage 5 (spec §8.2) ----
  stressSignal: {
    id: 'stressSignal',
    category: 'stress',
    name: 'Stress signal',
    stage: 5,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 60,
    recoverySeconds: 30,
    scope: 'allSites',
    foodRate: 0,
    waterRate: 0,
    composition: { sugar: 0.45, amino: 0.2, lipid: 0.1, fibre: 0.25 },
    weight: 2,
    forecastText: 'A stress signal is coming',
    description: 'The host is stressed: for 60 s every colony eats 10 % more for the same yield, pathogens grow ×1.25 and pressure rises +0.1/s everywhere. Regulators that open reserves and vents on their own carry the factory through.',
    success: { kind: 'pressureHeld', maxPressure: 60, spillLimit: 1 },
    tip: 'Let a regulator open a reserve to the colonies when their buffers fall, and keep vents clear.',
    modifiers: { demand: 1.1, pathogenGrowth: 1.25, pressure: 0.1 },
  },
  mixedDinner: {
    id: 'mixedDinner',
    category: 'meal',
    name: 'Mixed dinner',
    stage: 5,
    major: true,
    forecastSeconds: 30,
    activeSeconds: 90,
    recoverySeconds: 30,
    scope: 'allSites',
    foodRate: 2.5,
    waterRate: 0.35,
    composition: { sugar: 0.35, amino: 0.2, lipid: 0.15, fibre: 0.3 },
    weight: 2,
    forecastText: 'A mixed dinner is coming',
    description: 'A big mixed dinner: +2.5 food/s and +0.35 water/s at every collector site for 90 s, every channel at once (35/20/15/30). A multi-channel capacity test — store the surplus in vaults and mix it.',
    // 900 food per site over 90 s is beyond any digester; judged on fed colonies and at most 85 % spilled.
    success: { kind: 'mealBuffered', spillLimit: 0.85 },
    tip: 'Reserve vaults hold 100; a nutrient mixer turns surplus sugar, amino and fibre into mixed nutrient every guild can eat.',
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
