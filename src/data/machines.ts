/**
 * Machine, fitting and tissue-socket definitions (spec §6.2, §7.3, §18.2). All rates are units per
 * second at 100 % operational health; capacities are units. Ports, pools and recipes are explicit
 * data — nothing is inferred from meshes. Only Stage 1 content exists in M1.
 */
import type { ResourceId, Vec3 } from '../sim/types';

/** A pool is a machine's internal buffer. Ports map onto pools; storage is never doubled by ports. */
export interface PoolDef {
  readonly id: string;
  /** Fixed resource, or 'config' = the machine's configured resource (settings.resource). */
  readonly resource: ResourceId | 'config';
  readonly capacity: number;
}

export interface PortDef {
  readonly id: string;
  readonly label: string;
  readonly direction: 'in' | 'out';
  readonly resource: ResourceId | 'config';
  readonly pool: string;
  /** Max transfer through this port in units/s. */
  readonly maxRate: number;
  /** Port position relative to the machine origin before yaw rotation (metres). */
  readonly localPosition: Vec3;
}

export interface RecipeIO {
  readonly pool: string;
  readonly rate: number;
}

export type RecipeDef =
  /** Atomic conversion: inputs → outputs at one fractional batch size. */
  | { readonly kind: 'convert'; readonly id: string; readonly inputs: readonly RecipeIO[]; readonly outputs: readonly RecipeIO[] }
  /**
   * Digestion: consume `rate` food/s (+ side inputs) and emit each component of the actual food
   * composition into the pool named after it. Total output equals food consumed.
   */
  | { readonly kind: 'separate'; readonly id: string; readonly foodPool: string; readonly rate: number; readonly sideInputs: readonly RecipeIO[] }
  /**
   * Colony metabolism: inputs → Biomass currency (and growth handled by Colonies), plus optional
   * real by-products (SCFA, waste) that need a legal sink. The input whose pool holds water is the
   * hydration input; every other input is primary feed. The batch is atomic across all of them.
   */
  | { readonly kind: 'colony'; readonly id: string; readonly inputs: readonly RecipeIO[]; readonly outputs?: readonly RecipeIO[]; readonly biomass: number }
  /** Explicit sink (tissue uptake, overflow, drain): removes real resource at a per-resource rate. */
  | { readonly kind: 'sink'; readonly id: string; readonly pool: string; readonly rates: Readonly<Partial<Record<ResourceId, number>>>; readonly sinkKind: SinkKind };

export type SinkKind = 'uptake' | 'absorption' | 'overflow' | 'drain';

/**
 * Hook for the Stage 5 mixed-nutrient alternate feed (spec §6.2): when a colony definition names a
 * `mixedPool`, the colony may run the alternate recipe (0.45 mixed + 0.08 water/s) as a mutually
 * exclusive batch instead of its primary feed. No Stage 1–2 colony has one yet; the selection code
 * in sim/Recipes.ts (`colonyRecipeChoice`) already routes it.
 */
export const MIXED_FEED = { rate: 0.45, water: 0.08 } as const;

export type MachineCategory = 'Growth' | 'Processing' | 'Transport' | 'Storage' | 'Defence' | 'Automation' | 'Tissue';

export interface MachineDef {
  readonly id: string;
  readonly name: string;
  readonly stage: number;
  /** Biomass construction cost (0 for fixed sockets). */
  readonly cost: number;
  readonly maturationSeconds: number;
  /** Footprint width (x) × depth (z) in metres, before rotation. */
  readonly footprint: readonly [number, number];
  /** Visual / hit height in metres. */
  readonly height: number;
  readonly category: MachineCategory;
  readonly modelKey: string;
  readonly description: string;
  readonly pools: readonly PoolDef[];
  readonly ports: readonly PortDef[];
  readonly recipes: readonly RecipeDef[];
  /** Resources a 'config' machine may be set to; set by the first link or the inspector. */
  readonly configurable?: readonly ResourceId[];
  /** Storage with a player-set reserve threshold (units kept back from outgoing links). */
  readonly reserve?: { readonly pool: string; readonly max: number };
  /** Where it can be grown: build pads, or only on a host inflow socket. */
  readonly placement: 'pad' | 'inflow' | 'fixed';
  /** Player can build it from the catalogue. Fixed tissue sockets are not buildable. */
  readonly buildable: boolean;
  readonly colony?: { readonly guild: GuildId; readonly mixedPool?: string };
  /**
   * Splitting fitting: `ratio` (settings, share to `outA`) divides at most `total` units/s of
   * throughput between the two outputs; `adjustable` exposes ratio + overflow in the inspector.
   * A fixed fitting (two-way distributor) splits equally and always spills a blocked share.
   */
  readonly split?: { readonly outA: string; readonly outB: string; readonly adjustable: boolean; readonly total: number | null };
  /** Host source socket (tissue seep): receives part of its site's host water share. */
  readonly hostSeep?: { readonly pool: string };
  /** Groups catalogue entries that are variants of one structure (breeding colony guilds). */
  readonly family?: string;
  /** Host intake site: receives authored pulses (collector). */
  readonly hostIntake?: { readonly foodPool: string; readonly waterPool: string };
}

export type GuildId = 'generalist' | 'fibre' | 'protein' | 'defensive';

const STAGE1_BUFFER = 12;
const BUFFER = 12;

/** Resources a utility fitting (relay, distributor, splitter, merger, vacuole) can carry. */
const TRANSPORTABLE: readonly ResourceId[] = ['food', 'sugar', 'amino', 'lipid', 'fibre', 'water', 'waste', 'residualWaste', 'scfa'];

export const MACHINES: Readonly<Record<string, MachineDef>> = {
  collector: {
    id: 'collector',
    name: 'Collector',
    stage: 1,
    cost: 8,
    maturationSeconds: 3,
    footprint: [3, 3],
    height: 2.6,
    category: 'Processing',
    modelKey: 'collector',
    description: 'A flared living funnel that catches host meals at an inflow socket. Separate Food and Water outputs. Excess food spills to waste once full.',
    pools: [
      { id: 'food', resource: 'food', capacity: 60 },
      { id: 'water', resource: 'water', capacity: 40 },
    ],
    ports: [
      { id: 'foodOut', label: 'Food out', direction: 'out', resource: 'food', pool: 'food', maxRate: 2, localPosition: [-1.25, 0.6, 0.6] },
      { id: 'waterOut', label: 'Water out', direction: 'out', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.6, 0.6] },
    ],
    recipes: [],
    placement: 'inflow',
    buildable: true,
    hostIntake: { foodPool: 'food', waterPool: 'water' },
  },
  digester: {
    id: 'digester',
    name: 'Digester',
    stage: 1,
    cost: 12,
    maturationSeconds: 4,
    footprint: [3, 2.5],
    height: 2.2,
    category: 'Processing',
    modelKey: 'digester',
    description: 'A segmented stomach-pod. Splits each unit of Complex Food into its real sugar, amino, lipid and fibre content. Needs a little water. Stops if any output lobe is full.',
    pools: [
      { id: 'food', resource: 'food', capacity: STAGE1_BUFFER },
      { id: 'water', resource: 'water', capacity: STAGE1_BUFFER },
      { id: 'sugar', resource: 'sugar', capacity: STAGE1_BUFFER },
      { id: 'amino', resource: 'amino', capacity: STAGE1_BUFFER },
      { id: 'lipid', resource: 'lipid', capacity: STAGE1_BUFFER },
      { id: 'fibre', resource: 'fibre', capacity: STAGE1_BUFFER },
    ],
    ports: [
      { id: 'foodIn', label: 'Food in', direction: 'in', resource: 'food', pool: 'food', maxRate: 2, localPosition: [0, 0.7, -1.35] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [-1.1, 0.5, -1.0] },
      { id: 'sugarOut', label: 'Sugar out', direction: 'out', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [1.6, 0.6, 0.3] },
      { id: 'aminoOut', label: 'Amino out', direction: 'out', resource: 'amino', pool: 'amino', maxRate: 2, localPosition: [0.8, 0.5, 1.3] },
      { id: 'lipidOut', label: 'Lipid out', direction: 'out', resource: 'lipid', pool: 'lipid', maxRate: 2, localPosition: [-0.4, 0.5, 1.35] },
      { id: 'fibreOut', label: 'Fibre out', direction: 'out', resource: 'fibre', pool: 'fibre', maxRate: 2, localPosition: [-1.6, 0.6, 0.3] },
    ],
    recipes: [{ kind: 'separate', id: 'digest', foodPool: 'food', rate: 1.2, sideInputs: [{ pool: 'water', rate: 0.05 }] }],
    placement: 'pad',
    buildable: true,
  },
  vacuole: {
    id: 'vacuole',
    name: 'Vacuole',
    stage: 1,
    cost: 6,
    maturationSeconds: 2.5,
    footprint: [2, 2],
    height: 2,
    category: 'Storage',
    modelKey: 'vacuole',
    description: 'A transparent storage bladder for one resource (set by its first link). Passes flow through, and can hold back a reserve for later.',
    pools: [{ id: 'store', resource: 'config', capacity: 40 }],
    ports: [
      { id: 'in', label: 'In', direction: 'in', resource: 'config', pool: 'store', maxRate: 2, localPosition: [0, 0.45, -1.05] },
      { id: 'out', label: 'Out', direction: 'out', resource: 'config', pool: 'store', maxRate: 2, localPosition: [0, 0.45, 1.05] },
    ],
    recipes: [],
    configurable: TRANSPORTABLE,
    reserve: { pool: 'store', max: 40 },
    placement: 'pad',
    buildable: true,
  },
  starterColony: {
    id: 'starterColony',
    name: 'Starter Colony',
    stage: 1,
    cost: 10,
    maturationSeconds: 4,
    footprint: [2.5, 2.5],
    height: 1.4,
    category: 'Growth',
    modelKey: 'starterColony',
    description: 'A drought-tolerant generalist colony. Sugar 0.25 + Water 0.12/s → Biomass 0.12/s once vitality ≥ 45. Grows while fed, starves without.',
    pools: [
      { id: 'sugar', resource: 'sugar', capacity: STAGE1_BUFFER },
      { id: 'water', resource: 'water', capacity: STAGE1_BUFFER },
    ],
    ports: [
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.25, 0.25, 0] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, 0] },
    ],
    recipes: [{ kind: 'colony', id: 'generalist', inputs: [{ pool: 'sugar', rate: 0.25 }, { pool: 'water', rate: 0.12 }], biomass: 0.12 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'generalist' },
  },
  relay: {
    id: 'relay',
    name: 'Universal Relay',
    stage: 1,
    cost: 2,
    maturationSeconds: 1,
    footprint: [1, 1],
    height: 0.9,
    category: 'Transport',
    modelKey: 'relay',
    description: 'A small membrane knot: one input, one output, any single resource. Extends a link beyond 18 m.',
    pools: [{ id: 'pass', resource: 'config', capacity: 2 }],
    ports: [
      { id: 'in', label: 'In', direction: 'in', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0, 0.45, -0.45] },
      { id: 'out', label: 'Out', direction: 'out', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0, 0.45, 0.45] },
    ],
    recipes: [],
    configurable: TRANSPORTABLE,
    placement: 'pad',
    buildable: true,
  },
  distributor: {
    id: 'distributor',
    name: 'Two-way Distributor',
    stage: 1,
    cost: 3,
    maturationSeconds: 1.5,
    footprint: [1.5, 1.5],
    height: 1.1,
    category: 'Transport',
    modelKey: 'distributor',
    description: 'A Y-shaped node: one input, two equal-rate outputs. If one branch is blocked, its share spills to the other.',
    pools: [{ id: 'pass', resource: 'config', capacity: 4 }],
    ports: [
      { id: 'in', label: 'In', direction: 'in', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0, 0.4, -0.7] },
      { id: 'outA', label: 'Out A', direction: 'out', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [-0.55, 0.4, 0.55] },
      { id: 'outB', label: 'Out B', direction: 'out', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0.55, 0.4, 0.55] },
    ],
    recipes: [],
    configurable: TRANSPORTABLE,
    placement: 'pad',
    buildable: true,
    split: { outA: 'outA', outB: 'outB', adjustable: false, total: null },
  },

  // ---- Stage 2 (spec §6.2, §6.3, §7.3): utility fittings, absorption, recycling, breeding colonies ----
  splitter: {
    id: 'splitter',
    name: 'Adjustable Splitter',
    stage: 2,
    cost: 4,
    maturationSeconds: 1.5,
    footprint: [1.5, 1.5],
    height: 1.2,
    category: 'Transport',
    modelKey: 'splitter',
    description: 'A Y-shaped living node: one input, two outputs. Set the share sent to Out A (0–100 %). With overflow on, whatever a blocked branch cannot take goes to the other; with it off, the blocked share waits.',
    pools: [{ id: 'pass', resource: 'config', capacity: 4 }],
    ports: [
      { id: 'in', label: 'In', direction: 'in', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0, 0.45, -0.75] },
      { id: 'outA', label: 'Out A', direction: 'out', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [-0.6, 0.45, 0.6] },
      { id: 'outB', label: 'Out B', direction: 'out', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0.6, 0.45, 0.6] },
    ],
    recipes: [],
    configurable: TRANSPORTABLE,
    placement: 'pad',
    buildable: true,
    split: { outA: 'outA', outB: 'outB', adjustable: true, total: 2 },
  },
  merger: {
    id: 'merger',
    name: 'Merger',
    stage: 2,
    cost: 4,
    maturationSeconds: 1.5,
    footprint: [1.5, 1.5],
    height: 1.2,
    category: 'Transport',
    modelKey: 'merger',
    description: 'An inverted Y with two inlet sacs: two same-resource inputs share one 2/s output fairly (equal shares; a quiet input’s share goes to the busy one).',
    pools: [{ id: 'pass', resource: 'config', capacity: 4 }],
    ports: [
      { id: 'inA', label: 'In A', direction: 'in', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [-0.6, 0.45, -0.6] },
      { id: 'inB', label: 'In B', direction: 'in', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0.6, 0.45, -0.6] },
      { id: 'out', label: 'Out', direction: 'out', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0, 0.45, 0.75] },
    ],
    recipes: [],
    configurable: TRANSPORTABLE,
    placement: 'pad',
    buildable: true,
  },
  absorptionNode: {
    id: 'absorptionNode',
    name: 'Absorption Node',
    stage: 2,
    cost: 8,
    maturationSeconds: 3,
    footprint: [2, 2],
    height: 1.3,
    category: 'Processing',
    modelKey: 'absorptionNode',
    description: 'A brush-like villus cup that hands one selected nutrient (sugar, amino or lipid) to the host at 0.35/s. An explicit sink: the nutrient is consumed, the region’s nutrients and (for sugar) barrier recover.',
    pools: [{ id: 'in', resource: 'config', capacity: 4 }],
    ports: [{ id: 'in', label: 'Absorb', direction: 'in', resource: 'config', pool: 'in', maxRate: 2, localPosition: [0, 0.4, -1.0] }],
    recipes: [{ kind: 'sink', id: 'absorb', pool: 'in', rates: { sugar: 0.35, amino: 0.35, lipid: 0.35 }, sinkKind: 'absorption' }],
    configurable: ['sugar', 'amino', 'lipid'],
    placement: 'pad',
    buildable: true,
  },
  waterRecycler: {
    id: 'waterRecycler',
    name: 'Water Recycler',
    stage: 2,
    cost: 10,
    maturationSeconds: 3.5,
    footprint: [2.5, 2],
    height: 2.2,
    category: 'Processing',
    modelKey: 'waterRecycler',
    description: 'A layered filtering organ. Waste 0.4/s → clean Water 0.25/s + Residual Waste 0.15/s on a separate port. Residual cannot be recycled again: give it a drain or the recycler stops.',
    pools: [
      { id: 'waste', resource: 'waste', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'residual', resource: 'residualWaste', capacity: BUFFER },
    ],
    ports: [
      { id: 'wasteIn', label: 'Waste in', direction: 'in', resource: 'waste', pool: 'waste', maxRate: 2, localPosition: [0, 0.5, -1.1] },
      { id: 'waterOut', label: 'Water out', direction: 'out', resource: 'water', pool: 'water', maxRate: 2, localPosition: [-1.35, 0.6, 0.4] },
      { id: 'residualOut', label: 'Residual out', direction: 'out', resource: 'residualWaste', pool: 'residual', maxRate: 2, localPosition: [1.35, 0.4, 0.4] },
    ],
    recipes: [{ kind: 'convert', id: 'recycle', inputs: [{ pool: 'waste', rate: 0.4 }], outputs: [{ pool: 'water', rate: 0.25 }, { pool: 'residual', rate: 0.15 }] }],
    placement: 'pad',
    buildable: true,
  },
  generalistColony: {
    id: 'generalistColony',
    name: 'Breeding Colony · Generalist',
    stage: 2,
    cost: 12,
    maturationSeconds: 4,
    footprint: [2.5, 2.5],
    height: 1.4,
    category: 'Growth',
    modelKey: 'generalistColony',
    family: 'Breeding Colony',
    description: 'Rounded buds of the robust generalist guild. Sugar 0.25 + Water 0.12/s → Biomass 0.12/s once vitality ≥ 45. Copes with meal variability; best in the safe niche.',
    pools: [
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
    ],
    ports: [
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.25, 0.25, 0] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, 0] },
    ],
    recipes: [{ kind: 'colony', id: 'generalist', inputs: [{ pool: 'sugar', rate: 0.25 }, { pool: 'water', rate: 0.12 }], biomass: 0.12 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'generalist' },
  },
  fibreColony: {
    id: 'fibreColony',
    name: 'Breeding Colony · Fibre guild',
    stage: 2,
    cost: 12,
    maturationSeconds: 4,
    footprint: [2.5, 2.5],
    height: 1.8,
    category: 'Growth',
    modelKey: 'fibreColony',
    family: 'Breeding Colony',
    description: 'A swaying filament forest that breaks down fibre. Fibre 0.24 + Water 0.12/s → Biomass 0.10 + SCFA 0.10/s (SCFA heals the barrier at an uptake socket). Thrives in the colon; slower here.',
    pools: [
      { id: 'fibre', resource: 'fibre', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'scfa', resource: 'scfa', capacity: BUFFER },
    ],
    ports: [
      { id: 'fibreIn', label: 'Fibre in', direction: 'in', resource: 'fibre', pool: 'fibre', maxRate: 2, localPosition: [-1.25, 0.25, -0.4] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, -0.4] },
      { id: 'scfaOut', label: 'SCFA out', direction: 'out', resource: 'scfa', pool: 'scfa', maxRate: 2, localPosition: [0, 0.3, 1.25] },
    ],
    recipes: [{ kind: 'colony', id: 'fibre', inputs: [{ pool: 'fibre', rate: 0.24 }, { pool: 'water', rate: 0.12 }], outputs: [{ pool: 'scfa', rate: 0.1 }], biomass: 0.1 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'fibre' },
  },
  proteinColony: {
    id: 'proteinColony',
    name: 'Breeding Colony · Protein guild',
    stage: 2,
    cost: 12,
    maturationSeconds: 4,
    footprint: [2.5, 2.5],
    height: 1.7,
    category: 'Growth',
    modelKey: 'proteinColony',
    family: 'Breeding Colony',
    description: 'Stacked capsule cells that thrive on villus shelves. Amino 0.22 + Sugar 0.08 + Water 0.12/s → Biomass 0.12 + Waste 0.10/s. Route the waste to a recycler or drain, or the colony stops.',
    pools: [
      { id: 'amino', resource: 'amino', capacity: BUFFER },
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'waste', resource: 'waste', capacity: BUFFER },
    ],
    ports: [
      { id: 'aminoIn', label: 'Amino in', direction: 'in', resource: 'amino', pool: 'amino', maxRate: 2, localPosition: [-1.25, 0.25, -0.5] },
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.25, 0.25, 0.5] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, -0.5] },
      { id: 'wasteOut', label: 'Waste out', direction: 'out', resource: 'waste', pool: 'waste', maxRate: 2, localPosition: [1.25, 0.3, 0.6] },
    ],
    recipes: [{ kind: 'colony', id: 'protein', inputs: [{ pool: 'amino', rate: 0.22 }, { pool: 'sugar', rate: 0.08 }, { pool: 'water', rate: 0.12 }], outputs: [{ pool: 'waste', rate: 0.1 }], biomass: 0.12 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'protein' },
  },
  // ---- Fixed tissue sockets (spec §7.3, §18.2): free, not buildable, not demolishable ----
  uptakeSocket: {
    id: 'uptakeSocket',
    name: 'Nutrient Uptake Socket',
    stage: 1,
    cost: 0,
    maturationSeconds: 0,
    footprint: [1.6, 1.6],
    height: 0.6,
    category: 'Tissue',
    modelKey: 'uptakeSocket',
    description: 'Host tissue that absorbs one selected nutrient (sugar 0.35/s, amino or lipid 0.6/s, SCFA 0.3/s). Feeds regional recovery; sugar and SCFA also heal the barrier. The nutrient is consumed.',
    pools: [{ id: 'in', resource: 'config', capacity: 4 }],
    ports: [{ id: 'in', label: 'Uptake', direction: 'in', resource: 'config', pool: 'in', maxRate: 2, localPosition: [0, 0.35, -0.8] }],
    recipes: [{ kind: 'sink', id: 'uptake', pool: 'in', rates: { sugar: 0.35, amino: 0.6, lipid: 0.6, scfa: 0.3 }, sinkKind: 'uptake' }],
    configurable: ['sugar', 'amino', 'lipid', 'scfa'],
    placement: 'fixed',
    buildable: false,
  },
  fibreOverflow: {
    id: 'fibreOverflow',
    name: 'Fibre Overflow',
    stage: 1,
    cost: 0,
    maturationSeconds: 0,
    footprint: [1.6, 1.6],
    height: 0.6,
    category: 'Tissue',
    modelKey: 'fibreOverflow',
    description: 'A starter-niche sink that sheds unused fibre (0.6/s). The fibre is lost, but the digester keeps running.',
    pools: [{ id: 'in', resource: 'fibre', capacity: 4 }],
    ports: [{ id: 'in', label: 'Fibre in', direction: 'in', resource: 'fibre', pool: 'in', maxRate: 2, localPosition: [0, 0.35, -0.8] }],
    recipes: [{ kind: 'sink', id: 'overflow', pool: 'in', rates: { fibre: 0.6 }, sinkKind: 'overflow' }],
    placement: 'fixed',
    buildable: false,
  },
  wasteDrain: {
    id: 'wasteDrain',
    name: 'Waste Drain',
    stage: 1,
    cost: 0,
    maturationSeconds: 0,
    footprint: [1.6, 1.6],
    height: 0.5,
    category: 'Tissue',
    modelKey: 'wasteDrain',
    description: 'A low-capacity tissue drain for ordinary or residual waste (0.30/s).',
    pools: [{ id: 'in', resource: 'config', capacity: 4 }],
    ports: [{ id: 'in', label: 'Drain', direction: 'in', resource: 'config', pool: 'in', maxRate: 2, localPosition: [0, 0.3, -0.8] }],
    recipes: [{ kind: 'sink', id: 'drain', pool: 'in', rates: { waste: 0.3, residualWaste: 0.3 }, sinkKind: 'drain' }],
    configurable: ['waste', 'residualWaste'],
    placement: 'fixed',
    buildable: false,
  },
  waterSeep: {
    id: 'waterSeep',
    name: 'Tissue Seep',
    stage: 2,
    cost: 0,
    maturationSeconds: 0,
    footprint: [1.6, 1.6],
    height: 0.7,
    category: 'Tissue',
    modelKey: 'waterSeep',
    description: 'A host water source in the villus forest: part of this site’s host water share (0.12/s of 0.40/s) seeps out here even before a collector grows. Holds 6.',
    pools: [{ id: 'water', resource: 'water', capacity: 6 }],
    ports: [{ id: 'waterOut', label: 'Water out', direction: 'out', resource: 'water', pool: 'water', maxRate: 2, localPosition: [0, 0.35, -0.8] }],
    recipes: [],
    placement: 'fixed',
    buildable: false,
    hostSeep: { pool: 'water' },
  },
};

/** Membrane link rules (spec §5 Connect, §6.2). */
export const LINK_RULES = {
  /** Base throughput of a membrane link, units/s. */
  rate: 2,
  maxLength: 18,
  /** Biomass per started `costStep` metres. */
  costPerStep: 1,
  costStep: 5,
  /** Rendered membrane sags along a gentle arc; length is the polyline through waypoints. */
} as const;

/** Hotbar order for Stage 1 (spec §13.1 quick slots 1–8). */
export const STAGE1_HOTBAR: readonly string[] = ['relay', 'distributor', 'vacuole', 'starterColony', 'digester', 'collector'];

/** Structures dropped into empty quick slots when a stage unlocks (the catalogue lists the rest). */
export const STAGE_HOTBAR_ADDITIONS: Readonly<Record<number, readonly string[]>> = {
  2: ['proteinColony', 'waterRecycler', 'splitter', 'merger', 'absorptionNode', 'fibreColony', 'generalistColony'],
};

/** Why a locked catalogue entry is locked (spec §13.1 "locked icons explain stage"). */
export const STAGE_UNLOCK_REASON: Readonly<Record<number, string>> = {
  1: 'Available from the start',
  2: 'Unlocks with the villus forest — complete Stage 1 (deliver 25 Sugar, colony vitality 60)',
  3: 'Unlocks with the fermentation basin — complete Stage 2 (two guilds viable for 60 s); the basin arrives in a later build',
  4: 'Unlocks at Stage 4 (distal colon) — not in this build yet',
  5: 'Unlocks at Stage 5 — not in this build yet',
  6: 'Unlocks at Stage 6 — not in this build yet',
};

export function machineDef(id: string): MachineDef {
  const def = MACHINES[id];
  if (!def) throw new Error(`unknown machine ${id}`);
  return def;
}

export function linkCost(length: number): number {
  return Math.max(1, Math.ceil(length / LINK_RULES.costStep - 1e-9)) * LINK_RULES.costPerStep;
}
