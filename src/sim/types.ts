/** Canonical simulation data contracts (spec §15.2). Pure data: no Three.js / DOM types. */
export type ResourceId =
  | 'food' | 'sugar' | 'amino' | 'lipid' | 'fibre' | 'water'
  | 'enzyme' | 'scfa' | 'mucus' | 'gas' | 'waste' | 'residualWaste' | 'mixed';
export type EntityId = string;
export type RegionId = 'niche' | 'villus' | 'basin' | 'distal';
export type Vec3 = [number, number, number];

export const REGION_IDS: readonly RegionId[] = ['niche', 'villus', 'basin', 'distal'];

/** Food composition sub-ledger: the constituent amounts of the food held in one pool. */
export interface FoodLedger {
  sugar: number;
  amino: number;
  lipid: number;
  fibre: number;
}

export type StatusCode =
  | 'building'
  | 'working'
  | 'idle'
  | 'waiting'
  | 'blocked'
  | 'reserved'
  | 'dormant'
  | 'damaged'
  | 'socket';

/** What a machine did last tick, in the language of spec §13.2. */
export interface MachineStatus {
  code: StatusCode;
  /** Missing input or full output resource, when relevant. */
  resource: ResourceId | null;
  /** Pool that is blocked / starved (for port highlighting). */
  pool: string | null;
}

export interface MachineSettings {
  /** Configured resource for 'config' pools (vacuole, relay, distributor, sockets). */
  resource: ResourceId | null;
  /** Reserve threshold for storage (units held back from outgoing links). */
  reserve: number;
  /** Splitter: share of throughput sent to Out A, 0–1 (spec §6.2 ratio 0–100 %). */
  ratio: number;
  /** Splitter: a blocked branch's share reroutes to the other branch (spec §6.2 overflow mode). */
  overflow: boolean;
}

export interface ColonyState {
  guild: string;
  vitality: number;
  population: number;
  dormant: boolean;
  /** Feed fraction received last tick (0–1). */
  feed: number;
  /** Total Biomass harvested by this colony. */
  harvested: number;
  /** Local suitability multiplier (0.75–1.0) of this guild in this region (spec §6.3). */
  suitability: number;
}

export interface MachineState {
  id: EntityId;
  defId: string;
  region: RegionId;
  position: Vec3;
  yaw: number;
  integrity: number;
  /** 0 → 1 germination progress. */
  maturation: number;
  /** Biomass actually paid; this is the refund value (0 for gifts and sockets). */
  paidCost: number;
  /** Gifted by the opening (zero refund), tracked separately from player construction. */
  gifted: boolean;
  /** Fixed tissue socket: cannot be demolished. */
  fixed: boolean;
  /** Woken by the opening / first feed (visual and director state). */
  awake: boolean;
  /** Amount held in each pool. */
  buffers: Record<string, number>;
  /** Composition sub-ledgers for pools that hold Complex Food. */
  food: Record<string, FoodLedger>;
  settings: MachineSettings;
  status: MachineStatus;
  /** Last recipe batch fraction 0–1 (actual throughput / nominal). */
  activity: number;
  /** Seconds the current status has persisted (diagnostics, teaching triggers). */
  statusFor: number;
  colony?: ColonyState;
}

export interface LinkState {
  id: EntityId;
  source: EntityId;
  sourcePort: string;
  target: EntityId;
  targetPort: string;
  resource: ResourceId;
  waypoints: Vec3[];
  length: number;
  maxRate: number;
  paidCost: number;
  gifted: boolean;
  /** Actual transfer last tick, units per second. */
  flow: number;
  /** Total units carried. */
  carried: number;
}

export interface PathogenPatch {
  id: string;
  region: RegionId;
  kind: 'opportunist' | 'filament' | 'biofilm';
  position: Vec3;
  strength: number;
}

/** Fixed-length per-tick sample windows for the rolling averages of spec §7.2 (persisted). */
export interface RegionWindows {
  cursor: number;
  feedDelivered: number[];
  feedDesired: number[];
  waterDelivered: number[];
  waterDesired: number[];
  /** Host absorption (uptake sockets), SCFA/sugar healing and mucus sink amounts per tick. */
  absorb: number[];
  heal: number[];
  mucus: number[];
}

export interface RegionState {
  id: RegionId;
  unlocked: boolean;
  hydration: number;
  nutrients: number;
  barrier: number;
  pressure: number;
  pathogen: number;
  recovery: number;
  /** Recovery 5 s ago, for the trend arrow. */
  recoveryTrend: number;
  windows: RegionWindows;
  /** Derived each tick for UI: F, W, a, s, m, V. */
  derived: { F: number; W: number; a: number; s: number; m: number; V: number };
}

/** Quantities below this are rounding residue (spec §7.1). */
export const EPSILON = 1e-6;

/** Clamp tiny negative rounding residue to zero; reject substantial negatives / non-finite values. */
export function clampResidue(value: number, label = 'quantity'): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} is not finite: ${value}`);
  if (value < 0) {
    if (value > -EPSILON) return 0;
    throw new RangeError(`${label} is negative: ${value}`);
  }
  return value;
}
