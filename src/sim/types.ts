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
  | 'socket'
  | 'closed';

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
  /** Routing valve: manually open (true) or closed; gas vent: outlet open (true) or sealed. */
  open: boolean;
  /** Routing valve: output rate cap, units/s (0–2). */
  rateCap: number;
  /** Routing valve: its input link is served first on a shared source (spec §6.2 priority). */
  priority: ValvePriority;
  /** Routing valve: manual, or open only while its source pool holds above / below `threshold`. */
  mode: ValveMode;
  threshold: number;
  /**
   * Priority fill threshold (spec §6.2 reserve vault "priority threshold"; vacuoles with the
   * Symbiotic reserve adaptation): while the store holds less than this, its input link is served
   * before other links drawing on the same source. 0 = off.
   */
  fillBelow: number;
}

export type ValvePriority = 'normal' | 'high';
export type ValveMode = 'manual' | 'above' | 'below';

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
  /** Total seconds spent blocked (output full) — diagnostics "top bottlenecks" (spec §10). */
  blockedTime: number;
  /** Merger round-robin pointer: index of the input served first next contended tick (spec §7.1). */
  rr: number;
  /** Routing valve: whether it is passing flow this tick (manual / threshold evaluation). */
  passing: boolean;
  /** Blueprint stamp that grew this machine (for cancel-with-refund), or null. */
  stamp: string | null;
  colony?: ColonyState;
  /** Immune beacon state (spec §9.2): charge 0–100 and seconds of cooldown left. */
  beacon?: { charge: number; cooldown: number };
  /** Storage capacity multiplier (Deep vacuoles adaptation, spec §6.4); 1 when absent. */
  capScale?: number;
  /** Routing valve under regulator control (spec §10). Manual settings are never overwritten. */
  control?: ValveControl;
  /** Regulator / adaptive regulator programme (spec §10). */
  regulator?: RegulatorState;
}

export type RuleCompare = 'below' | 'above';
export type RuleAction = 'open' | 'close' | 'rate';
/** Adaptive regulator tiers: always-on normal rules, emergency rules, or an event-forecast category. */
export type RuleTier = 'normal' | 'emergency' | EventCategory;
export type EventCategory = 'meal' | 'water' | 'dry' | 'sleep' | 'stress' | 'pulse' | 'bloom';

/**
 * One regulator rule (spec §10): watch a buffer in the same region, compare it with a threshold
 * (hysteresis default 5) and act on one routing valve. While the condition holds the action
 * applies; otherwise its inverse (open ↔ closed; a set rate ↔ the valve's own manual rate cap).
 */
export interface RegulatorRule {
  id: string;
  /** Preset / display name (editable). */
  name: string;
  watch: { machine: EntityId; pool: string };
  valve: EntityId;
  compare: RuleCompare;
  threshold: number;
  action: RuleAction;
  /** Rate for action 'rate', units/s. */
  rate: number;
  hysteresis: number;
  tier: RuleTier;
  /** Condition state after the last evaluation (persisted: hysteresis needs it). */
  active: boolean;
}

export interface RegulatorState {
  rules: RegulatorRule[];
  nextRule: number;
  /** Tier the adaptive regulator selected at the last evaluation ('normal' for a plain regulator). */
  tier: RuleTier;
  /** Why that tier was chosen (plain language). */
  tierReason: string;
}

/** A regulator's hold on one valve (spec §10: one controlling regulator per valve). */
export interface ValveControl {
  by: EntityId;
  rule: string;
  open: boolean;
  /** Rate cap the regulator set, or null = the valve's manual rate cap. */
  rate: number | null;
  /** Simulation time of the last change (minimum 3 s between changes). */
  changedAt: number;
  /** Manual override (player touched the valve): regulator ignored until resumed. */
  override: boolean;
  reason: string;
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
  /** Reinforced membrane (spec §6.2, Stage 5): 3/s, +1 Biomass per started 5 m. */
  reinforced: boolean;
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
  /** Authored anchor the patch lives on (spec §9.1); at most one patch per anchor. */
  anchor: string;
  /** Seconds of mucus coating left (spec §9.1: −0.12/s for 30 s). */
  coated: number;
  /** Seeded by a Residual bloom (the event's visible nest). */
  nest: boolean;
  /**
   * Derived each tick for UI/diagnostics (never inputs): growth and the defensive, mucus and immune
   * suppression actually applied this tick, per second.
   */
  rates: { growth: number; defence: number; coat: number; immune: number; decay: number };
}

/** A targeted immune support order (spec §9.2), persisted while its cells are out. */
export interface ImmuneOrder {
  id: string;
  /** Dispatching beacon, or null for the director-assisted emergency dispatch. */
  beacon: string | null;
  patch: string;
  region: RegionId;
  /** Walkable spline from the nearest immune entry to the patch (world points). */
  path: Vec3[];
  phase: 'travel' | 'suppress' | 'retract';
  /** Seconds spent in the current phase. */
  t: number;
  /** Travel time (3–6 s). */
  eta: number;
  /** Strength still to remove (2/s for up to 15 s, or the emergency's flat 15). */
  remaining: number;
  /** Strength actually removed so far. */
  removed: number;
  emergency: boolean;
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
  /** The other components 5 s ago (diagnostics trend arrows). */
  prev: { hydration: number; nutrients: number; barrier: number; pathogen: number; pressure: number };
  windows: RegionWindows;
  /**
   * Derived each tick for UI/diagnostics: F, W, a, s, m, V (spec §7.2), and the pressure terms of
   * this tick — gas leaked and vented (units/s), passive relief and host modifier (G/s).
   */
  derived: { F: number; W: number; a: number; s: number; m: number; V: number; leak: number; vent: number; relief: number; host: number };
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
