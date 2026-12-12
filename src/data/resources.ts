/**
 * Resource catalogue (spec §6.1). Pure data: labels, icons, colours and non-colour patterns so a
 * resource is never identified by colour alone. Every ResourceId in the simulation has an entry.
 */
import type { ResourceId } from '../sim/types';

/** Constituents of a Complex Food packet; each unit of food is exactly one unit of these. */
export type FoodComponent = 'sugar' | 'amino' | 'lipid' | 'fibre';
export const FOOD_COMPONENTS: readonly FoodComponent[] = ['sugar', 'amino', 'lipid', 'fibre'];

export interface ResourceDef {
  readonly id: ResourceId;
  readonly label: string;
  /** Short glyph shown next to the label in HTML UI. */
  readonly icon: string;
  /** Hex colour for packets, port caps and bars. */
  readonly color: string;
  /** Shape word used in UI so colour-blind players can tell resources apart. */
  readonly pattern: string;
  /** Stage in which the resource first matters to the player. */
  readonly stage: number;
  readonly description: string;
}

export const RESOURCES: Readonly<Record<ResourceId, ResourceDef>> = {
  food: { id: 'food', label: 'Complex Food', icon: '❖', color: '#e9b0ff', pattern: 'multicolour packet', stage: 1, description: 'Meal packets from the host. Each unit splits into sugar, amino acids, lipids and fibre in its actual composition. Collector → digester.' },
  sugar: { id: 'sugar', label: 'Sugar', icon: '⬢', color: '#ffb52e', pattern: 'amber hex', stage: 1, description: 'Energy feed for colonies. Produced by the digester; consumed by colonies and tissue uptake.' },
  amino: { id: 'amino', label: 'Amino Acids', icon: '▲', color: '#ff4fa8', pattern: 'magenta triangle', stage: 1, description: 'Protein building blocks from the digester. In Stage 1, dispose of them at a nutrient uptake socket.' },
  lipid: { id: 'lipid', label: 'Lipids', icon: '●', color: '#ffe066', pattern: 'gold droplet', stage: 1, description: 'Fats from the digester. Later feed membranes and mucus; in Stage 1 send them to an uptake socket.' },
  fibre: { id: 'fibre', label: 'Fibre', icon: '≋', color: '#6fd36a', pattern: 'green strand', stage: 1, description: 'Indigestible strands. Later fermented; in Stage 1 store them or send them to the fibre overflow.' },
  water: { id: 'water', label: 'Water', icon: '💧', color: '#4fd8ff', pattern: 'cyan drop', stage: 1, description: 'Arrives from the host with meals and between them. Colonies and the digester need it.' },
  enzyme: { id: 'enzyme', label: 'Enzymes', icon: '✦', color: '#a77bff', pattern: 'violet spark', stage: 3, description: 'Speeds digestion and charges immune beacons.' },
  scfa: { id: 'scfa', label: 'SCFA', icon: '◎', color: '#7dffc8', pattern: 'mint ring', stage: 3, description: 'Short-chain fatty acids from fermentation; heal the barrier.' },
  mucus: { id: 'mucus', label: 'Mucus', icon: '⛉', color: '#f4efe6', pattern: 'pearl shield', stage: 4, description: 'Barrier repair and defence.' },
  gas: { id: 'gas', label: 'Gas', icon: '○', color: '#c9d1dc', pattern: 'silver bubbles', stage: 3, description: 'Fermentation by-product; vent it safely or pressure rises.' },
  waste: { id: 'waste', label: 'Waste', icon: '■', color: '#6b4a3a', pattern: 'dark packet', stage: 1, description: 'By-product of reactions; send to a drain or outlet.' },
  residualWaste: { id: 'residualWaste', label: 'Residual Waste', icon: '◼', color: '#4a3a44', pattern: 'dark double packet', stage: 2, description: 'What a recycler cannot clean again. Drains only.' },
  mixed: { id: 'mixed', label: 'Mixed Nutrient', icon: '✺', color: '#f3e9ff', pattern: 'pale rainbow', stage: 5, description: 'Balanced feed accepted by every guild.' },
};

export const RESOURCE_IDS = Object.keys(RESOURCES) as ResourceId[];

export function resourceLabel(id: ResourceId): string {
  return RESOURCES[id].label;
}
