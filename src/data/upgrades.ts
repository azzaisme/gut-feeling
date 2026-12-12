/**
 * Neural Adaptations (spec §6.4, §13.1): twelve optional, permanent-within-save upgrades bought with
 * Adaptation Points. None is on the critical path. Each effect is a named multiplier or bonus read
 * by the simulation through `adaptationValue` — never a scattered constant. Prerequisite stage
 * follows the associated machine unlock.
 */
export type AdaptationId =
  | 'permeableMembranes'
  | 'thickCuticle'
  | 'efficientEnzymes'
  | 'deepVacuoles'
  | 'hardySymbionts'
  | 'rapidGermination'
  | 'biofilmMatrix'
  | 'immuneMemory'
  | 'balancedFermentation'
  | 'neuralAnticipation'
  | 'elasticMembranes'
  | 'symbioticReserve';

export interface AdaptationDef {
  readonly id: AdaptationId;
  readonly name: string;
  readonly cost: number;
  /** Campaign stage at which it can be bought (follows the associated unlock). */
  readonly stage: number;
  readonly effect: string;
  /** Why the prerequisite stage (what it relates to). */
  readonly relates: string;
}

export const ADAPTATIONS: readonly AdaptationDef[] = [
  { id: 'permeableMembranes', name: 'Permeable membranes', cost: 1, stage: 1, effect: 'Base membrane links carry 25 % more (2 → 2.5/s). Reinforced links stay at 3/s.', relates: 'membranes (Stage 1)' },
  { id: 'rapidGermination', name: 'Rapid germination', cost: 1, stage: 1, effect: 'Structures mature 30 % faster.', relates: 'construction (Stage 1)' },
  { id: 'deepVacuoles', name: 'Deep vacuoles', cost: 2, stage: 1, effect: 'Vacuole and reserve vault capacity +25 % (40 → 50, 100 → 125).', relates: 'vacuoles (Stage 1)' },
  { id: 'hardySymbionts', name: 'Hardy symbionts', cost: 2, stage: 2, effect: 'Colonies lose 25 % less vitality while starving or thirsty.', relates: 'breeding colonies (Stage 2)' },
  { id: 'elasticMembranes', name: 'Elastic membranes', cost: 2, stage: 2, effect: 'Links may be 5 m longer (18 → 23 m). Cost per 5 m is unchanged.', relates: 'splitters and mergers (Stage 2)' },
  { id: 'neuralAnticipation', name: 'Neural anticipation', cost: 2, stage: 2, effect: 'Host event forecasts arrive 20 s earlier.', relates: 'host events (Stage 2)' },
  { id: 'efficientEnzymes', name: 'Efficient enzymes', cost: 2, stage: 3, effect: 'A digester fed enzyme processes 15 % more food per second (1.8 → 2.07). Yields are not duplicated: every unit still splits into its real composition.', relates: 'enzyme gland (Stage 3)' },
  { id: 'balancedFermentation', name: 'Balanced fermentation', cost: 2, stage: 3, effect: 'Fermenters turn 0.04/s of their gas into SCFA (gas 0.18 → 0.14, SCFA 0.36 → 0.40; mass conserved).', relates: 'fermenter (Stage 3)' },
  { id: 'thickCuticle', name: 'Thick cuticle', cost: 2, stage: 4, effect: 'Structures take 30 % less environmental damage (pressure, pathogens, acid).', relates: 'integrity hazards (Stage 4)' },
  { id: 'biofilmMatrix', name: 'Biofilm matrix', cost: 2, stage: 4, effect: 'Mucus repairs the barrier 25 % more effectively.', relates: 'mucus gland (Stage 4)' },
  { id: 'immuneMemory', name: 'Immune memory', cost: 2, stage: 4, effect: 'Immune beacon cooldown −20 % (45 → 36 s).', relates: 'immune beacon (Stage 4)' },
  { id: 'symbioticReserve', name: 'Symbiotic reserve', cost: 2, stage: 5, effect: 'Ordinary vacuoles gain the reserve vault’s priority-fill threshold policy.', relates: 'reserve vault (Stage 5)' },
];

/** Numbers behind each effect (spec §6.4), read by the simulation. */
export const ADAPTATION_EFFECTS = {
  permeableMembranes: 1.25,
  thickCuticle: 0.7,
  efficientEnzymes: 1.15,
  deepVacuoles: 1.25,
  hardySymbionts: 0.75,
  rapidGermination: 0.7,
  biofilmMatrix: 1.25,
  immuneMemory: 0.8,
  /** Gas → SCFA per second (the recipe's `adapted` outputs encode it). */
  balancedFermentation: 0.04,
  neuralAnticipation: 20,
  elasticMembranes: 5,
} as const;

/** One-time AP reset/refund (spec §6.4: "at pre-finale checkpoint once"): available from this stage. */
export const ADAPTATION_RESET_STAGE = 6;

export function adaptationDef(id: string): AdaptationDef | undefined {
  return ADAPTATIONS.find((a) => a.id === id);
}
