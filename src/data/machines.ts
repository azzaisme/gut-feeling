/**
 * Machine, fitting and tissue-socket definitions (spec §6.2, §7.3, §18.2). All rates are units per
 * second at 100 % operational health; capacities are units. Ports, pools and recipes are explicit
 * data — nothing is inferred from meshes. Stages 1–6 are defined (M5).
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
  | {
      readonly kind: 'convert';
      readonly id: string;
      readonly inputs: readonly RecipeIO[];
      readonly outputs: readonly RecipeIO[];
      /** Outputs used instead while an adaptation is owned (Balanced fermentation, spec §6.4). */
      readonly adapted?: { readonly adaptation: string; readonly outputs: readonly RecipeIO[] };
    }
  /**
   * Digestion: consume `rate` food/s (+ side inputs) and emit each component of the actual food
   * composition into the pool named after it. Total output equals food consumed.
   */
  | {
      readonly kind: 'separate';
      readonly id: string;
      readonly foodPool: string;
      readonly rate: number;
      readonly sideInputs: readonly RecipeIO[];
      /**
       * Optional enzyme input (spec §6.2 digester: "optional enzyme 0.08/s raises food throughput to
       * 1.8/s"). The share of a full enzyme dose available this tick, e ∈ [0,1], raises the food
       * rate to `rate + e·(boostedRate − rate)`; enzyme is consumed at `rate` per second of batch.
       * Side inputs (water) scale with the food actually digested, so no yield is duplicated.
       */
      readonly enzyme?: { readonly pool: string; readonly rate: number; readonly boostedRate: number };
    }
  /**
   * Colony metabolism: inputs → Biomass currency (and growth handled by Colonies), plus optional
   * real by-products (SCFA, waste) that need a legal sink. The input whose pool holds water is the
   * hydration input; every other input is primary feed. The batch is atomic across all of them.
   */
  | { readonly kind: 'colony'; readonly id: string; readonly inputs: readonly RecipeIO[]; readonly outputs?: readonly RecipeIO[]; readonly biomass: number }
  /** Explicit sink (tissue uptake, overflow, drain): removes real resource at a per-resource rate. */
  | { readonly kind: 'sink'; readonly id: string; readonly pool: string; readonly rates: Readonly<Partial<Record<ResourceId, number>>>; readonly sinkKind: SinkKind }
  /**
   * Gas vent (spec §6.2, §7.2): draws real gas from its buffer at `rate` while its outlet is clear
   * (mature, not sealed, not dormant) and releases it into its safe pocket. Vented gas is an
   * explicit, tracked sink (`vent:gas`).
   */
  | { readonly kind: 'vent'; readonly id: string; readonly pool: string; readonly rate: number }
  /**
   * Immune beacon charging (spec §9.2): while below full charge, consume real inputs at their rates
   * and gain `chargeRate` charge per second at one atomic batch fraction; a full beacon stops
   * consuming. Charge is machine state (`beacon.charge`), never a resource.
   */
  | { readonly kind: 'charge'; readonly id: string; readonly inputs: readonly RecipeIO[]; readonly chargeRate: number; readonly maxCharge: number };

export type SinkKind = 'uptake' | 'absorption' | 'overflow' | 'drain' | 'relief';

/**
 * Mixed-nutrient alternate feed (spec §6.2): every beneficial guild names a `mixedPool` (its
 * "Mixed nutrient in" port), and runs the alternate recipe (0.45 mixed + 0.08 water/s) as a mutually
 * exclusive batch instead of its primary feed whenever the primary feed is short and a whole mixed
 * batch is available (sim/Recipes.ts `colonyRecipeChoice`). The defensive guild keeps its own recipe.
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
  /** Where it can be grown: build pads, only on a host inflow socket, or only on a gas pocket. */
  readonly placement: 'pad' | 'inflow' | 'pocket' | 'outlet' | 'fixed';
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
  /**
   * Regional gas leakage (spec §6.2, §7.2): when this gas pool is full the machine is blocked; at
   * most `rate` gas/s then leaks from the actual buffer into the region as pressure.
   */
  readonly gasLeak?: { readonly pool: string; readonly rate: number };
  /**
   * Routing valve (spec §6.2): its output link is capped at settings.rateCap (0–`maxRate`/s),
   * paused while closed (manual) or while the threshold rule says closed, and its input link can
   * claim priority on a shared source.
   */
  readonly valve?: { readonly maxRate: number; readonly thresholdMax: number };
  /** Gas vent: can be sealed in the inspector (outlet blocked) — spec §7.2 "outlet clear". */
  readonly sealable?: boolean;
  /** Immune beacon: holds charge and dispatches targeted immune support orders (spec §9.2). */
  readonly beacon?: boolean;
  /** Storage whose capacity the Deep vacuoles adaptation enlarges (vacuole, reserve vault). */
  readonly storage?: boolean;
  /**
   * Priority fill threshold support (spec §6.2 reserve vault): `always` for the vault; vacuoles
   * only with the Symbiotic reserve adaptation (spec §6.4).
   */
  readonly fill?: 'always' | 'adaptation';
  /** Output port that may draw the reserve held back from ordinary outputs (vault emergency out). */
  readonly reserveOut?: string;
  /** Regulator (spec §10): control links to valves only, never resources. */
  readonly regulator?: { readonly maxValves: number; readonly maxRules: number; readonly adaptive: boolean };
}

export type GuildId = 'generalist' | 'fibre' | 'protein' | 'defensive';

const STAGE1_BUFFER = 12;
const BUFFER = 12;

/** Resources a utility fitting (relay, distributor, splitter, merger, vacuole) can carry. */
const TRANSPORTABLE: readonly ResourceId[] = ['food', 'sugar', 'amino', 'lipid', 'fibre', 'water', 'waste', 'residualWaste', 'scfa', 'enzyme', 'gas', 'mucus', 'mixed'];

/** Mixed-nutrient alternate feed input (spec §6.2): every beneficial guild accepts it. */
const MIXED_POOL = { id: 'mixed', resource: 'mixed', capacity: BUFFER } as const;
const mixedPort = (x: number, z: number): PortDef => ({ id: 'mixedIn', label: 'Mixed nutrient in (alternate feed)', direction: 'in', resource: 'mixed', pool: 'mixed', maxRate: 2, localPosition: [x, 0.25, z] });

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
    description: 'A segmented stomach-pod. Splits each unit of Complex Food into its real sugar, amino, lipid and fibre content. Needs a little water. Stops if any output lobe is full. From Stage 3 an optional Enzyme input (0.08/s) raises food throughput from 1.2 to 1.8/s.',
    pools: [
      { id: 'food', resource: 'food', capacity: STAGE1_BUFFER },
      { id: 'water', resource: 'water', capacity: STAGE1_BUFFER },
      { id: 'sugar', resource: 'sugar', capacity: STAGE1_BUFFER },
      { id: 'amino', resource: 'amino', capacity: STAGE1_BUFFER },
      { id: 'lipid', resource: 'lipid', capacity: STAGE1_BUFFER },
      { id: 'fibre', resource: 'fibre', capacity: STAGE1_BUFFER },
      { id: 'enzyme', resource: 'enzyme', capacity: STAGE1_BUFFER },
    ],
    ports: [
      { id: 'foodIn', label: 'Food in', direction: 'in', resource: 'food', pool: 'food', maxRate: 2, localPosition: [0, 0.7, -1.35] },
      { id: 'enzymeIn', label: 'Enzyme in (optional)', direction: 'in', resource: 'enzyme', pool: 'enzyme', maxRate: 2, localPosition: [1.1, 0.5, -1.0] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [-1.1, 0.5, -1.0] },
      { id: 'sugarOut', label: 'Sugar out', direction: 'out', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [1.6, 0.6, 0.3] },
      { id: 'aminoOut', label: 'Amino out', direction: 'out', resource: 'amino', pool: 'amino', maxRate: 2, localPosition: [0.8, 0.5, 1.3] },
      { id: 'lipidOut', label: 'Lipid out', direction: 'out', resource: 'lipid', pool: 'lipid', maxRate: 2, localPosition: [-0.4, 0.5, 1.35] },
      { id: 'fibreOut', label: 'Fibre out', direction: 'out', resource: 'fibre', pool: 'fibre', maxRate: 2, localPosition: [-1.6, 0.6, 0.3] },
    ],
    recipes: [{ kind: 'separate', id: 'digest', foodPool: 'food', rate: 1.2, sideInputs: [{ pool: 'water', rate: 0.05 }], enzyme: { pool: 'enzyme', rate: 0.08, boostedRate: 1.8 } }],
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
    storage: true,
    fill: 'adaptation',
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
      MIXED_POOL,
      { id: 'sugar', resource: 'sugar', capacity: STAGE1_BUFFER },
      { id: 'water', resource: 'water', capacity: STAGE1_BUFFER },
    ],
    ports: [
      mixedPort(0, 1.25),
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.25, 0.25, 0] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, 0] },
    ],
    recipes: [{ kind: 'colony', id: 'generalist', inputs: [{ pool: 'sugar', rate: 0.25 }, { pool: 'water', rate: 0.12 }], biomass: 0.12 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'generalist', mixedPool: 'mixed' },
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
      MIXED_POOL,
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
    ],
    ports: [
      mixedPort(0, 1.25),
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.25, 0.25, 0] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, 0] },
    ],
    recipes: [{ kind: 'colony', id: 'generalist', inputs: [{ pool: 'sugar', rate: 0.25 }, { pool: 'water', rate: 0.12 }], biomass: 0.12 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'generalist', mixedPool: 'mixed' },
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
      MIXED_POOL,
      { id: 'fibre', resource: 'fibre', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'scfa', resource: 'scfa', capacity: BUFFER },
    ],
    ports: [
      mixedPort(-1.25, 0.6),
      { id: 'fibreIn', label: 'Fibre in', direction: 'in', resource: 'fibre', pool: 'fibre', maxRate: 2, localPosition: [-1.25, 0.25, -0.4] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, -0.4] },
      { id: 'scfaOut', label: 'SCFA out', direction: 'out', resource: 'scfa', pool: 'scfa', maxRate: 2, localPosition: [0, 0.3, 1.25] },
    ],
    recipes: [{ kind: 'colony', id: 'fibre', inputs: [{ pool: 'fibre', rate: 0.24 }, { pool: 'water', rate: 0.12 }], outputs: [{ pool: 'scfa', rate: 0.1 }], biomass: 0.1 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'fibre', mixedPool: 'mixed' },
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
      MIXED_POOL,
      { id: 'amino', resource: 'amino', capacity: BUFFER },
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'waste', resource: 'waste', capacity: BUFFER },
    ],
    ports: [
      mixedPort(0, -1.25),
      { id: 'aminoIn', label: 'Amino in', direction: 'in', resource: 'amino', pool: 'amino', maxRate: 2, localPosition: [-1.25, 0.25, -0.5] },
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.25, 0.25, 0.5] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, -0.5] },
      { id: 'wasteOut', label: 'Waste out', direction: 'out', resource: 'waste', pool: 'waste', maxRate: 2, localPosition: [1.25, 0.3, 0.6] },
    ],
    recipes: [{ kind: 'colony', id: 'protein', inputs: [{ pool: 'amino', rate: 0.22 }, { pool: 'sugar', rate: 0.08 }, { pool: 'water', rate: 0.12 }], outputs: [{ pool: 'waste', rate: 0.1 }], biomass: 0.12 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'protein', mixedPool: 'mixed' },
  },
  // ---- Stage 3 (spec §6.2, §7.2, §12.2): fermentation, enzymes, pressure relief, flow control ----
  fermenter: {
    id: 'fermenter',
    name: 'Fermenter',
    stage: 3,
    cost: 15,
    maturationSeconds: 4,
    footprint: [3, 3],
    height: 3,
    category: 'Processing',
    modelKey: 'fermenter',
    description: 'A bell-shaped bubble chamber that ferments fibre. Fibre 0.60 + Water 0.12/s → SCFA 0.36 + Gas 0.18 + Waste 0.18/s. Give the gas a vent: a full gas buffer pauses the fermenter and leaks up to 0.15 gas/s into the region as pressure.',
    pools: [
      { id: 'fibre', resource: 'fibre', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'scfa', resource: 'scfa', capacity: BUFFER },
      { id: 'gas', resource: 'gas', capacity: BUFFER },
      { id: 'waste', resource: 'waste', capacity: BUFFER },
    ],
    ports: [
      { id: 'fibreIn', label: 'Fibre in', direction: 'in', resource: 'fibre', pool: 'fibre', maxRate: 2, localPosition: [-1.2, 0.45, -1.3] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.2, 0.45, -1.3] },
      { id: 'scfaOut', label: 'SCFA out (liquid)', direction: 'out', resource: 'scfa', pool: 'scfa', maxRate: 2, localPosition: [-1.6, 0.55, 0.6] },
      { id: 'gasOut', label: 'Gas out', direction: 'out', resource: 'gas', pool: 'gas', maxRate: 2, localPosition: [0, 2.75, 0.55] },
      { id: 'wasteOut', label: 'Waste out', direction: 'out', resource: 'waste', pool: 'waste', maxRate: 2, localPosition: [1.6, 0.4, 0.6] },
    ],
    recipes: [{ kind: 'convert', id: 'ferment', inputs: [{ pool: 'fibre', rate: 0.6 }, { pool: 'water', rate: 0.12 }], outputs: [{ pool: 'scfa', rate: 0.36 }, { pool: 'gas', rate: 0.18 }, { pool: 'waste', rate: 0.18 }], adapted: { adaptation: 'balancedFermentation', outputs: [{ pool: 'scfa', rate: 0.4 }, { pool: 'gas', rate: 0.14 }, { pool: 'waste', rate: 0.18 }] } }],
    placement: 'pad',
    buildable: true,
    gasLeak: { pool: 'gas', rate: 0.15 },
  },
  enzymeGland: {
    id: 'enzymeGland',
    name: 'Enzyme Gland',
    stage: 3,
    cost: 10,
    maturationSeconds: 3.5,
    footprint: [2.5, 2.5],
    height: 2,
    category: 'Processing',
    modelKey: 'enzymeGland',
    description: 'A violet vesicle organ with rippling secretory pods. Amino 0.25 + Sugar 0.10/s → Enzyme 0.20 + Waste 0.15/s. Enzymes speed a digester up to 1.8 food/s and later charge immune beacons.',
    pools: [
      { id: 'amino', resource: 'amino', capacity: BUFFER },
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
      { id: 'enzyme', resource: 'enzyme', capacity: BUFFER },
      { id: 'waste', resource: 'waste', capacity: BUFFER },
    ],
    ports: [
      { id: 'aminoIn', label: 'Amino in', direction: 'in', resource: 'amino', pool: 'amino', maxRate: 2, localPosition: [-1.15, 0.35, -0.6] },
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [1.15, 0.35, -0.6] },
      { id: 'enzymeOut', label: 'Enzyme out', direction: 'out', resource: 'enzyme', pool: 'enzyme', maxRate: 2, localPosition: [0, 0.5, 1.25] },
      { id: 'wasteOut', label: 'Waste out', direction: 'out', resource: 'waste', pool: 'waste', maxRate: 2, localPosition: [1.15, 0.3, 0.7] },
    ],
    recipes: [{ kind: 'convert', id: 'secrete', inputs: [{ pool: 'amino', rate: 0.25 }, { pool: 'sugar', rate: 0.1 }], outputs: [{ pool: 'enzyme', rate: 0.2 }, { pool: 'waste', rate: 0.15 }] }],
    placement: 'pad',
    buildable: true,
  },
  gasVent: {
    id: 'gasVent',
    name: 'Gas Vent',
    stage: 3,
    cost: 6,
    maturationSeconds: 2.5,
    footprint: [1.8, 1.8],
    height: 2.6,
    category: 'Processing',
    modelKey: 'gasVent',
    description: 'A fluted breathing chimney that grows only over a bubble pool (gas pocket). Draws up to 1 gas/s from its buffer and lets it escape safely — vented gas never becomes pressure. While its outlet is clear it also relieves 0.15 pressure/s in its region. Seal it in the inspector to block the outlet.',
    pools: [{ id: 'gas', resource: 'gas', capacity: 6 }],
    ports: [{ id: 'gasIn', label: 'Gas in', direction: 'in', resource: 'gas', pool: 'gas', maxRate: 2, localPosition: [0, 0.4, -1.0] }],
    recipes: [{ kind: 'vent', id: 'vent', pool: 'gas', rate: 1 }],
    placement: 'pocket',
    buildable: true,
    sealable: true,
  },
  routingValve: {
    id: 'routingValve',
    name: 'Routing Valve',
    stage: 3,
    cost: 5,
    maturationSeconds: 1.5,
    footprint: [1.4, 1.4],
    height: 1.2,
    category: 'Automation',
    modelKey: 'routingValve',
    description: 'A pinching muscular sphincter: one input, one output, any single resource. Caps its output at 0–2/s, can be opened or closed by hand, can claim priority on a shared source, and in threshold mode opens only while its source holds more (or less) than a set amount.',
    pools: [{ id: 'pass', resource: 'config', capacity: 4 }],
    ports: [
      { id: 'in', label: 'In', direction: 'in', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0, 0.45, -0.7] },
      { id: 'out', label: 'Out', direction: 'out', resource: 'config', pool: 'pass', maxRate: 2, localPosition: [0, 0.45, 0.7] },
    ],
    recipes: [],
    configurable: TRANSPORTABLE,
    placement: 'pad',
    buildable: true,
    valve: { maxRate: 2, thresholdMax: 100 },
  },
  // ---- Stage 4 (spec §6.2, §9, §12.2): mucus repair, defence, immunity, relief ----
  mucusGland: {
    id: 'mucusGland',
    name: 'Mucus Gland',
    stage: 4,
    cost: 14,
    maturationSeconds: 4,
    footprint: [2.5, 2.5],
    height: 2.2,
    category: 'Defence',
    modelKey: 'mucusGland',
    description: 'A pearl-white gland with a slow translucent extrusion. Lipid 0.20 + SCFA 0.20 + Water 0.15/s → Mucus 0.40 + Waste 0.15/s. Mucus at a mucus repair socket spreads a protective film: it heals the barrier and coats nearby pathogen patches; defensive colonies eat it too.',
    pools: [
      { id: 'lipid', resource: 'lipid', capacity: BUFFER },
      { id: 'scfa', resource: 'scfa', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'mucus', resource: 'mucus', capacity: BUFFER },
      { id: 'waste', resource: 'waste', capacity: BUFFER },
    ],
    ports: [
      { id: 'lipidIn', label: 'Lipid in', direction: 'in', resource: 'lipid', pool: 'lipid', maxRate: 2, localPosition: [-1.2, 0.35, -0.7] },
      { id: 'scfaIn', label: 'SCFA in', direction: 'in', resource: 'scfa', pool: 'scfa', maxRate: 2, localPosition: [0, 0.35, -1.25] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.2, 0.35, -0.7] },
      { id: 'mucusOut', label: 'Mucus out', direction: 'out', resource: 'mucus', pool: 'mucus', maxRate: 2, localPosition: [-0.6, 0.45, 1.2] },
      { id: 'wasteOut', label: 'Waste out', direction: 'out', resource: 'waste', pool: 'waste', maxRate: 2, localPosition: [0.8, 0.3, 1.1] },
    ],
    recipes: [{ kind: 'convert', id: 'secreteMucus', inputs: [{ pool: 'lipid', rate: 0.2 }, { pool: 'scfa', rate: 0.2 }, { pool: 'water', rate: 0.15 }], outputs: [{ pool: 'mucus', rate: 0.4 }, { pool: 'waste', rate: 0.15 }] }],
    placement: 'pad',
    buildable: true,
  },
  defensiveColony: {
    id: 'defensiveColony',
    name: 'Defensive Colony',
    stage: 4,
    cost: 16,
    maturationSeconds: 4,
    footprint: [2.5, 2.5],
    height: 1.2,
    category: 'Defence',
    modelKey: 'defensiveColony',
    description: 'Dense, low shield-shaped buds that crowd pathogens out — not a turret. Sugar 0.20 + Mucus 0.10 + Water 0.10/s. While fed it suppresses pathogen patches within 10 m of its root (−0.28 strength/s each; at most −0.56/s on one patch from all colonies). Produces no harvest Biomass and is not one of the three diversity guilds.',
    pools: [
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
      { id: 'mucus', resource: 'mucus', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
    ],
    ports: [
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.25, 0.25, -0.4] },
      { id: 'mucusIn', label: 'Mucus in', direction: 'in', resource: 'mucus', pool: 'mucus', maxRate: 2, localPosition: [0, 0.25, -1.25] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.25, 0.25, -0.4] },
    ],
    recipes: [{ kind: 'colony', id: 'defensive', inputs: [{ pool: 'sugar', rate: 0.2 }, { pool: 'mucus', rate: 0.1 }, { pool: 'water', rate: 0.1 }], biomass: 0 }],
    placement: 'pad',
    buildable: true,
    colony: { guild: 'defensive' },
  },
  immuneBeacon: {
    id: 'immuneBeacon',
    name: 'Immune Beacon',
    stage: 4,
    cost: 10,
    maturationSeconds: 3,
    footprint: [2, 2],
    height: 3.4,
    category: 'Defence',
    modelKey: 'immuneBeacon',
    description: 'A tall neural receptor with three charge lobes. While charging it consumes Enzyme 0.12 + Sugar 0.15/s (+5 charge/s, 20 s to full); a full beacon stops eating. Press E on it (or pick a ✹ patch on the map) to send an immune support order: 100 charge, 3 white blood cells, −2 strength/s for up to 15 s. Cooldown 45 s; one order per region, two at once.',
    pools: [
      { id: 'enzyme', resource: 'enzyme', capacity: BUFFER },
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
    ],
    ports: [
      { id: 'enzymeIn', label: 'Enzyme in', direction: 'in', resource: 'enzyme', pool: 'enzyme', maxRate: 2, localPosition: [-0.85, 0.35, -0.6] },
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [0.85, 0.35, -0.6] },
    ],
    recipes: [{ kind: 'charge', id: 'charge', inputs: [{ pool: 'enzyme', rate: 0.12 }, { pool: 'sugar', rate: 0.15 }], chargeRate: 5, maxCharge: 100 }],
    placement: 'pad',
    buildable: true,
    beacon: true,
  },
  reliefOutlet: {
    id: 'reliefOutlet',
    name: 'Relief Outlet',
    stage: 4,
    cost: 8,
    maturationSeconds: 2.5,
    footprint: [1.8, 1.8],
    height: 0.9,
    category: 'Processing',
    modelKey: 'reliefOutlet',
    description: 'A low gilled drain that grows only on an approved outlet channel (the Waste Outlet, the distal floor channel, the basin’s east channel). Sinks waste or residual waste at 1.5/s — it cannot drain nutrients. Use it when the small tissue drains saturate.',
    pools: [{ id: 'in', resource: 'config', capacity: 6 }],
    ports: [{ id: 'in', label: 'Waste in', direction: 'in', resource: 'config', pool: 'in', maxRate: 2, localPosition: [0, 0.35, -1.0] }],
    recipes: [{ kind: 'sink', id: 'relief', pool: 'in', rates: { waste: 1.5, residualWaste: 1.5 }, sinkKind: 'relief' }],
    configurable: ['waste', 'residualWaste'],
    placement: 'outlet',
    buildable: true,
  },
  // ---- Stage 5 (spec §6.2, §10, §12.2): storage, mixing, automation ----
  reserveVault: {
    id: 'reserveVault',
    name: 'Reserve Vault',
    stage: 5,
    cost: 15,
    maturationSeconds: 4,
    footprint: [3, 3],
    height: 2.6,
    category: 'Storage',
    modelKey: 'reserveVault',
    description: 'A large multi-lobed bladder for one resource (set by its first link), 100 capacity. Out keeps an emergency reserve back; Emergency out can draw it (route it through a valve a regulator opens). While it holds less than its priority threshold, its input is fed before anything else on the same source. Reinforced links move 3/s through its ports.',
    pools: [{ id: 'store', resource: 'config', capacity: 100 }],
    ports: [
      { id: 'in', label: 'In', direction: 'in', resource: 'config', pool: 'store', maxRate: 3, localPosition: [0, 0.5, -1.55] },
      { id: 'out', label: 'Out (keeps the reserve)', direction: 'out', resource: 'config', pool: 'store', maxRate: 3, localPosition: [-0.9, 0.5, 1.55] },
      { id: 'reserveOut', label: 'Emergency out (draws the reserve)', direction: 'out', resource: 'config', pool: 'store', maxRate: 3, localPosition: [0.9, 0.5, 1.55] },
    ],
    recipes: [],
    configurable: TRANSPORTABLE,
    reserve: { pool: 'store', max: 100 },
    placement: 'pad',
    buildable: true,
    storage: true,
    fill: 'always',
    reserveOut: 'reserveOut',
  },
  nutrientMixer: {
    id: 'nutrientMixer',
    name: 'Nutrient Mixer',
    stage: 5,
    cost: 14,
    maturationSeconds: 4,
    footprint: [3, 3],
    height: 2.3,
    category: 'Processing',
    modelKey: 'nutrientMixer',
    description: 'Rotating interleaved lobes that blend Sugar 0.25 + Amino 0.15 + Fibre 0.15 + Water 0.15/s → Mixed Nutrient 0.60 + Waste 0.10/s. Every beneficial guild accepts mixed nutrient (0.45/s + water 0.08/s) instead of its own feed when that runs short.',
    pools: [
      { id: 'sugar', resource: 'sugar', capacity: BUFFER },
      { id: 'amino', resource: 'amino', capacity: BUFFER },
      { id: 'fibre', resource: 'fibre', capacity: BUFFER },
      { id: 'water', resource: 'water', capacity: BUFFER },
      { id: 'mixed', resource: 'mixed', capacity: BUFFER },
      { id: 'waste', resource: 'waste', capacity: BUFFER },
    ],
    ports: [
      { id: 'sugarIn', label: 'Sugar in', direction: 'in', resource: 'sugar', pool: 'sugar', maxRate: 2, localPosition: [-1.5, 0.4, -0.6] },
      { id: 'aminoIn', label: 'Amino in', direction: 'in', resource: 'amino', pool: 'amino', maxRate: 2, localPosition: [-0.5, 0.4, -1.5] },
      { id: 'fibreIn', label: 'Fibre in', direction: 'in', resource: 'fibre', pool: 'fibre', maxRate: 2, localPosition: [0.5, 0.4, -1.5] },
      { id: 'waterIn', label: 'Water in', direction: 'in', resource: 'water', pool: 'water', maxRate: 2, localPosition: [1.5, 0.4, -0.6] },
      { id: 'mixedOut', label: 'Mixed nutrient out', direction: 'out', resource: 'mixed', pool: 'mixed', maxRate: 2, localPosition: [-0.6, 0.5, 1.5] },
      { id: 'wasteOut', label: 'Waste out', direction: 'out', resource: 'waste', pool: 'waste', maxRate: 2, localPosition: [1.0, 0.35, 1.3] },
    ],
    recipes: [{ kind: 'convert', id: 'mix', inputs: [{ pool: 'sugar', rate: 0.25 }, { pool: 'amino', rate: 0.15 }, { pool: 'fibre', rate: 0.15 }, { pool: 'water', rate: 0.15 }], outputs: [{ pool: 'mixed', rate: 0.6 }, { pool: 'waste', rate: 0.1 }] }],
    placement: 'pad',
    buildable: true,
  },
  regulator: {
    id: 'regulator',
    name: 'Regulator',
    stage: 5,
    cost: 12,
    maturationSeconds: 3,
    footprint: [1.6, 1.6],
    height: 1.6,
    category: 'Automation',
    modelKey: 'regulator',
    description: 'A small synapse cluster that teaches routing valves when to open. Watches a buffer in its region and opens, closes or sets the rate of up to 4 valves there (threshold, hysteresis 5, checked once a second, at most one change per valve every 3 s). Sends signals only — it never moves or makes resources. Pick a preset and edit it in the inspector.',
    pools: [],
    ports: [],
    recipes: [],
    placement: 'pad',
    buildable: true,
    regulator: { maxValves: 4, maxRules: 8, adaptive: false },
  },
  adaptiveRegulator: {
    id: 'adaptiveRegulator',
    name: 'Adaptive Regulator',
    stage: 6,
    cost: 20,
    maturationSeconds: 4,
    footprint: [2.2, 2.2],
    height: 2.4,
    category: 'Automation',
    modelKey: 'adaptiveRegulator',
    description: 'A branching synapse crown that reads the host’s forecasts. Rules belong to a preset — normal, emergency, or one per kind of host event — and it switches presets on its own: manual override > emergency > forecast > normal. Up to 8 valves in its region. Signals only.',
    pools: [],
    ports: [],
    recipes: [],
    placement: 'pad',
    buildable: true,
    regulator: { maxValves: 8, maxRules: 16, adaptive: true },
  },
  // ---- Fixed tissue sockets (spec §7.3, §18.2): free, not buildable, not demolishable ----
  mucusSocket: {
    id: 'mucusSocket',
    name: 'Mucus Repair Socket',
    stage: 4,
    cost: 0,
    maturationSeconds: 0,
    footprint: [1.6, 1.6],
    height: 0.5,
    category: 'Tissue',
    modelKey: 'mucusSocket',
    description: 'Damaged tissue that takes up mucus (0.30/s) and spreads it as a pearly film: it heals the barrier strongly (spec term m) and every 2 mucus coats a pathogen patch in this region for 30 s (−0.12 strength/s).',
    pools: [{ id: 'in', resource: 'mucus', capacity: 4 }],
    ports: [{ id: 'in', label: 'Mucus in', direction: 'in', resource: 'mucus', pool: 'in', maxRate: 2, localPosition: [0, 0.3, -0.8] }],
    recipes: [{ kind: 'sink', id: 'film', pool: 'in', rates: { mucus: 0.3 }, sinkKind: 'uptake' }],
    placement: 'fixed',
    buildable: false,
  },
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
  scfaSocket: {
    id: 'scfaSocket',
    name: 'SCFA Uptake Socket',
    stage: 3,
    cost: 0,
    maturationSeconds: 0,
    footprint: [1.6, 1.6],
    height: 0.6,
    category: 'Tissue',
    modelKey: 'scfaSocket',
    description: 'Host tissue that incorporates short-chain fatty acids (0.40/s). SCFA heals the barrier (spec §7.2 term s): the main way to recover a damaged basin.',
    pools: [{ id: 'in', resource: 'scfa', capacity: 4 }],
    ports: [{ id: 'in', label: 'SCFA in', direction: 'in', resource: 'scfa', pool: 'in', maxRate: 2, localPosition: [0, 0.35, -0.8] }],
    recipes: [{ kind: 'sink', id: 'incorporate', pool: 'in', rates: { scfa: 0.4 }, sinkKind: 'uptake' }],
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
  /** Reinforced membranes (spec §6.2): unlock at Stage 5, 3/s, +1 Biomass per started 5 m. */
  reinforcedStage: 5,
  reinforcedRate: 3,
  reinforcedExtraPerStep: 1,
  /** Elastic membranes adaptation: +5 m length cap (spec §6.4). */
  elasticBonus: 5,
  /** Rendered membrane sags along a gentle arc; length is the polyline through waypoints. */
} as const;

/** Hotbar order for Stage 1 (spec §13.1 quick slots 1–8). */
export const STAGE1_HOTBAR: readonly string[] = ['relay', 'distributor', 'vacuole', 'starterColony', 'digester', 'collector'];

/** Structures dropped into empty quick slots when a stage unlocks (the catalogue lists the rest). */
export const STAGE_HOTBAR_ADDITIONS: Readonly<Record<number, readonly string[]>> = {
  2: ['proteinColony', 'waterRecycler', 'splitter', 'merger', 'absorptionNode', 'fibreColony', 'generalistColony'],
  3: ['fermenter', 'gasVent', 'routingValve', 'enzymeGland'],
  4: ['mucusGland', 'defensiveColony', 'immuneBeacon', 'reliefOutlet'],
  5: ['reserveVault', 'nutrientMixer', 'regulator'],
  6: ['adaptiveRegulator'],
};

/**
 * Full hotbar layout offered when a stage unlocks, used only while the player has never assigned a
 * slot by hand (otherwise new structures only fill empty slots). Stage 3 puts the fermentation
 * chain on 1–4 and keeps the most-used earlier structures.
 */
export const STAGE_HOTBAR_LAYOUT: Readonly<Record<number, readonly string[]>> = {
  3: ['fermenter', 'gasVent', 'routingValve', 'enzymeGland', 'digester', 'collector', 'vacuole', 'splitter'],
  4: ['mucusGland', 'defensiveColony', 'immuneBeacon', 'reliefOutlet', 'fermenter', 'digester', 'collector', 'splitter'],
  5: ['reserveVault', 'nutrientMixer', 'regulator', 'routingValve', 'vacuole', 'splitter', 'digester', 'collector'],
};

/** Why a locked catalogue entry is locked (spec §13.1 "locked icons explain stage"). */
export const STAGE_UNLOCK_REASON: Readonly<Record<number, string>> = {
  1: 'Available from the start',
  2: 'Unlocks with the villus forest — complete Stage 1 (deliver 25 Sugar, colony vitality 60)',
  3: 'Unlocks with the fermentation basin — complete Stage 2 (two guilds viable for 60 s)',
  4: 'Unlocks with the distal colon — complete Stage 3 (35 SCFA, basin pressure below 60 for 90 s)',
  5: 'Unlocks at Stage 5 — complete Stage 4 (both colon regions barrier ≥ 65, pathogens ≤ 25 for 90 s)',
  6: 'Unlocks at Stage 6 — complete Stage 5 (all regions R ≥ 65, three guilds, 30 water + 30 mixed stored, 15 s)',
};

export function machineDef(id: string): MachineDef {
  const def = MACHINES[id];
  if (!def) throw new Error(`unknown machine ${id}`);
  return def;
}

export function linkCost(length: number, reinforced = false): number {
  const steps = Math.max(1, Math.ceil(length / LINK_RULES.costStep - 1e-9));
  return steps * (LINK_RULES.costPerStep + (reinforced ? LINK_RULES.reinforcedExtraPerStep : 0));
}
