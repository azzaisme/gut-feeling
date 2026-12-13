import { hashSeed, type RngState } from './Random';
import { REGION_IDS, type EntityId, type FoodLedger, type ImmuneOrder, type LinkState, type MachineSettings, type MachineState, type PathogenPatch, type RegionId, type RegionState, type Vec3 } from './types';
import { ENVIRONMENT, SIM } from '../data/balance';
import { REGIONS } from '../data/regions';

export const WORLD_STATE_VERSION = 8;

/**
 * Where the engineer stood when the state was saved (v8, spec §16 "resume"): written by the app
 * right before a save is encoded and used only to place the player on load. The simulation never
 * reads it, so it cannot change any outcome. `null` = spawn at the last safe travel node.
 */
export interface PlayerPose {
  position: [number, number, number];
  yaw: number;
  pitch: number;
}

/**
 * Conservation counters (spec §7.1, §18.1). For every resource r at all times:
 *   stock(r) = sources(r) − sinks(r) + produced(r) − consumed(r)
 * Food additionally keeps per-component counters so composition is conserved through digestion.
 * Biomass is a documented currency yield with its own identity.
 */
export interface Ledger {
  /** `${kind}:${resource}` — host inputs and gifts. */
  sources: Record<string, number>;
  /** `${kind}:${resource}` — uptake, overflow, drain, spill, dismantle. */
  sinks: Record<string, number>;
  consumed: Record<string, number>;
  produced: Record<string, number>;
  foodIn: FoodLedger;
  foodOut: FoodLedger;
  foodDigested: FoodLedger;
  biomassStart: number;
  biomassEarned: Record<string, number>;
  biomassSpent: Record<string, number>;
  biomassRefunded: number;
}

export type EventPhase = 'forecast' | 'active' | 'recovery';

export interface ActiveEvent {
  id: string;
  phase: EventPhase;
  /** Simulation seconds remaining in the current phase. */
  remaining: number;
  deliveredFood: number;
  deliveredWater: number;
  /** Food the collectors could not hold during this event (spilled to waste). */
  spilledFood: number;
  /** Time the forecast began. */
  startedAt: number;
  /** Marked target of a targeted event (Peristaltic pulse: the band id), shown in the forecast. */
  target: string | null;
}

export interface EventResult {
  id: string;
  time: number;
  success: boolean;
  summary: string;
  /** Regions that struggled (empty on success). */
  struggled: RegionId[];
  /** Reward actually granted: 'ap', 'biomass' or 'none'. */
  reward: 'ap' | 'biomass' | 'none';
}

/** Seeded event scheduler state (spec §8.2), persisted with the world. */
export interface SchedulerState {
  /** Simulation time of the next forecast, or null when it has not been drawn yet. */
  nextAt: number | null;
  /** Event ids started by the scheduler, oldest first (anti-repeat window). */
  history: string[];
  /** Stages whose authored first event has been started. */
  authoredDone: number[];
}

export interface HostState {
  event: ActiveEvent | null;
  /** Quiet baseline supply runs once the opening meal has begun. */
  quiet: boolean;
  /** Event types that have been succeeded at least once (first-success AP). */
  succeeded: string[];
  results: EventResult[];
  /** Food spilled from full collectors during the last tick (for warnings). */
  spilling: boolean;
  scheduler: SchedulerState;
}

export interface OpeningState {
  arrived: boolean;
  dropletDone: boolean;
  guidedSugarDone: boolean;
  mealScheduled: boolean;
}

export interface DirectorMessage {
  seq: number;
  id: string;
  text: string;
  time: number;
}

export interface DirectorState {
  /** Last time each line was shown. */
  shown: Record<string, number>;
  /** When each line's condition started holding (persist timer). */
  since: Record<string, number>;
  messages: DirectorMessage[];
  seq: number;
  /** Simulation time of the last non-urgent alert line (spec §8.2: ≥ 8 s between alerts). */
  lastAlertAt: number | null;
  /** Alert lines waiting for the alert gap (fired once their gap has passed), oldest first. */
  pending: string[];
}

export interface ProgressState {
  /** Actual sugar consumed by colonies + tissue uptake per region (spec §7.3). */
  sugarDelivered: Record<RegionId, number>;
  /** Highest stage gate completed (0 = none). */
  gatesCompleted: number[];
  gateTimes: Record<string, number>;
  holds: Record<string, number>;
  firstBiomassAt: number | null;
  /** Sealed gates that have opened (never relock). */
  openGates: string[];
  /** Seconds a broken hold predicate has been forgiven (spec §11: 1 s grace). */
  graces: Record<string, number>;
  /** Guilds whose first viability already paid its AP (spec §6.4). */
  guildsRewarded: string[];
  /** When each region unlocked. */
  regionUnlockedAt: Record<string, number>;
  /** Total SCFA produced (ledger) when Stage 3 began: the Stage 3 gate counts production since. */
  scfaBaseline: number | null;
  /** Fast-travel nodes discovered on foot (spec §5), in discovery order. */
  discoveredNodes: string[];
  /** Last safe landing node the player stood at or travelled to (acid exposure returns here). */
  lastSafeNode: string;
  /** The one-time AP reset/refund of Neural Adaptations has been used (spec §6.4). */
  apResetUsed: boolean;
}

/** Pathogen dynamics bookkeeping (spec §9.1), per region. */
export interface PathogenState {
  /** Seconds regional P has been above the spread threshold. */
  highFor: Record<RegionId, number>;
  /** Spread cooldown left, seconds. */
  cooldown: Record<RegionId, number>;
  /** Mucus incorporated at the region's repair socket not yet spent on coats. */
  coatBudget: Record<RegionId, number>;
  /** Next stable patch id suffix. */
  nextPatch: number;
  /** Spread events so far (diagnostics, log). */
  spreads: { time: number; from: string; to: string; region: RegionId }[];
}

/** Emergency director-assisted dispatch offer (spec §9.2 safety net). */
export interface EmergencyOffer {
  region: RegionId;
  patch: string;
  offeredAt: number;
}

export interface ImmuneState {
  orders: ImmuneOrder[];
  /** Seconds each region's P has been above the emergency threshold. */
  emergencyHigh: Record<RegionId, number>;
  offer: EmergencyOffer | null;
  lastOfferAt: number | null;
  /** Completed orders (for the log and results). */
  completed: number;
}

/** One machine of a saved blueprint, relative to the anchor (first machine). */
export interface BlueprintMachine {
  defId: string;
  offset: Vec3;
  yaw: number;
  settings: MachineSettings;
}

/** A link between two blueprint machines (indices into `machines`). */
export interface BlueprintLink {
  from: number;
  fromPort: string;
  to: number;
  toPort: string;
  /** Waypoints relative to the anchor. */
  waypoints: Vec3[];
}

/**
 * Saved blueprint (spec §10): a local cluster of ≤ 8 machines and ≤ 12 links. Excludes stored
 * resources, cooldowns and earned progression; names are local to the save.
 */
export interface Blueprint {
  id: string;
  name: string;
  machines: BlueprintMachine[];
  links: BlueprintLink[];
}

export type UndoEntry =
  | { kind: 'place'; time: number; machineId: EntityId; cost: number }
  | { kind: 'link'; time: number; linkId: EntityId; cost: number }
  | { kind: 'demolish'; time: number; machine: MachineState; links: LinkState[]; refund: number }
  | { kind: 'stamp'; time: number; stamp: string; machineIds: EntityId[]; linkIds: EntityId[]; cost: number };

export interface Stats {
  structuresGrown: number;
  linksGrown: number;
  materialDelivered: number;
  /** Pathogen patches cleared to zero (spec §11.2 results “pathogens suppressed”). */
  pathogensSuppressed: number;
  ordersDispatched: number;
  /** Host events whose result was a success (spec §11.2 results “host events buffered”). */
  eventsBuffered: number;
}

export type FinaleStatus = 'idle' | 'forecast' | 'running' | 'won' | 'failed';

/** One evaluated criterion of the final check (spec §11.1), as shown on the results screen. */
export interface FinaleMetric {
  id: string;
  label: string;
  value: number;
  target: string;
  ok: boolean;
}

export interface FinaleAttempt {
  attempt: number;
  success: boolean;
  /** Simulation time of the evaluation. */
  time: number;
  metrics: FinaleMetric[];
  interventions: number;
  /** Plain-language weakest system (spec §3 "reports the weakest system"). */
  weakest: string;
}

/**
 * Final six-minute resilience test (spec §11.1). Everything the test needs to resume exactly
 * (phase, elapsed time, rolling window, interventions) is canonical state.
 */
export interface FinaleState {
  status: FinaleStatus;
  /** Seconds of the 30 s forecast left (status 'forecast'). */
  forecastLeft: number;
  /** Test time since dinner began, 0–360 (status 'running'). */
  elapsed: number;
  /** Number of times Begin was confirmed (survives checkpoint restores). */
  attempt: number;
  /** Global recovery sampled every tick over the last 30 s of the test (ring buffer). */
  samples: number[];
  sampleCursor: number;
  sampleCount: number;
  /** Player interventions (commands that change the factory) during this attempt's test. */
  interventions: number;
  /** Result of the last evaluated attempt (locked once per attempt). */
  result: FinaleAttempt | null;
  history: FinaleAttempt[];
  /** First successful evaluation time; never cleared (the win is locked once). */
  wonAt: number | null;
  /** Optional achievement: won with at most FINALE.minimalInterventions interventions. */
  minimalIntervention: boolean;
}

/** Post-game sandbox (spec §11.2): seeded host events and optional rotating goals. */
export interface SandboxState {
  active: boolean;
  /** Index into SANDBOX_GOALS of the current optional goal. */
  goal: number;
  /** Seconds the current hold goal has held. */
  held: number;
  grace: number;
  /** Simulation time of the last host result the current event goal has judged. */
  lastResultAt: number;
  completed: string[];
  startedAt: number | null;
}

/**
 * Serializable canonical game state. Everything the simulation needs to reproduce an outcome
 * lives here (time, RNG state, next ID, rolling windows ...). Render/DOM objects never appear in it.
 */
export interface WorldState {
  version: number;
  seed: string;
  tick: number;
  time: number;
  rng: RngState;
  nextId: number;
  stage: number;
  biomass: number;
  adaptationPoints: number;
  regions: Record<RegionId, RegionState>;
  machines: Record<EntityId, MachineState>;
  links: Record<EntityId, LinkState>;
  patches: PathogenPatch[];
  pathogen: PathogenState;
  immune: ImmuneState;
  ledger: Ledger;
  host: HostState;
  opening: OpeningState;
  director: DirectorState;
  progress: ProgressState;
  undo: UndoEntry | null;
  stats: Stats;
  blueprints: Blueprint[];
  /** Neural Adaptations bought (spec §6.4), in purchase order. */
  adaptations: string[];
  finale: FinaleState;
  sandbox: SandboxState;
  /** Player pose at save time (v8); never read by the simulation. */
  player: PlayerPose | null;
}

export type { ImmuneOrder };

export function emptyFood(): FoodLedger {
  return { sugar: 0, amino: 0, lipid: 0, fibre: 0 };
}

function windowArray(seconds: number): number[] {
  return new Array<number>(Math.round(seconds / SIM.dt)).fill(0);
}

export function initialRegion(id: RegionId): RegionState {
  const d = REGIONS[id].initial;
  return {
    id,
    unlocked: id === 'niche',
    hydration: d.hydration,
    nutrients: d.nutrients,
    barrier: d.barrier,
    pressure: d.pressure,
    pathogen: d.pathogen,
    recovery: 0,
    recoveryTrend: 0,
    prev: { hydration: d.hydration, nutrients: d.nutrients, barrier: d.barrier, pathogen: d.pathogen, pressure: d.pressure },
    windows: {
      cursor: 0,
      feedDelivered: windowArray(ENVIRONMENT.feedWindowSeconds),
      feedDesired: windowArray(ENVIRONMENT.feedWindowSeconds),
      waterDelivered: windowArray(ENVIRONMENT.feedWindowSeconds),
      waterDesired: windowArray(ENVIRONMENT.feedWindowSeconds),
      absorb: windowArray(ENVIRONMENT.sinkWindowSeconds),
      heal: windowArray(ENVIRONMENT.sinkWindowSeconds),
      mucus: windowArray(ENVIRONMENT.sinkWindowSeconds),
    },
    derived: { F: 0, W: 0, a: 0, s: 0, m: 0, V: 0, leak: 0, vent: 0, relief: 0, host: 0 },
  };
}

/** An empty world (no machines). New games are built by `createNewGame` in NewGame.ts. */
export function createWorldState(seed = 'gut-feeling'): WorldState {
  const regions = {} as Record<RegionId, RegionState>;
  for (const id of REGION_IDS) regions[id] = initialRegion(id);
  const sugarDelivered = {} as Record<RegionId, number>;
  for (const id of REGION_IDS) sugarDelivered[id] = 0;
  const perRegion = () => ({ niche: 0, villus: 0, basin: 0, distal: 0 }) as Record<RegionId, number>;
  return {
    version: WORLD_STATE_VERSION,
    seed,
    tick: 0,
    time: 0,
    rng: hashSeed(seed),
    nextId: 1,
    stage: 1,
    biomass: 0,
    adaptationPoints: 0,
    regions,
    machines: {},
    links: {},
    patches: [],
    pathogen: { highFor: perRegion(), cooldown: perRegion(), coatBudget: perRegion(), nextPatch: 1, spreads: [] },
    immune: { orders: [], emergencyHigh: perRegion(), offer: null, lastOfferAt: null, completed: 0 },
    ledger: {
      sources: {},
      sinks: {},
      consumed: {},
      produced: {},
      foodIn: emptyFood(),
      foodOut: emptyFood(),
      foodDigested: emptyFood(),
      biomassStart: 0,
      biomassEarned: {},
      biomassSpent: {},
      biomassRefunded: 0,
    },
    host: { event: null, quiet: false, succeeded: [], results: [], spilling: false, scheduler: { nextAt: null, history: [], authoredDone: [] } },
    opening: { arrived: false, dropletDone: false, guidedSugarDone: false, mealScheduled: false },
    director: { shown: {}, since: {}, messages: [], seq: 0, lastAlertAt: null, pending: [] },
    progress: { sugarDelivered, gatesCompleted: [], gateTimes: {}, holds: {}, firstBiomassAt: null, openGates: [], graces: {}, guildsRewarded: [], regionUnlockedAt: { niche: 0 }, scfaBaseline: null, discoveredNodes: ['node-niche'], lastSafeNode: 'node-niche', apResetUsed: false },
    undo: null,
    stats: { structuresGrown: 0, linksGrown: 0, materialDelivered: 0, pathogensSuppressed: 0, ordersDispatched: 0, eventsBuffered: 0 },
    blueprints: [],
    adaptations: [],
    finale: initialFinale(),
    sandbox: { active: false, goal: 0, held: 0, grace: 0, lastResultAt: 0, completed: [], startedAt: null },
    player: null,
  };
}

export function initialFinale(): FinaleState {
  return { status: 'idle', forecastLeft: 0, elapsed: 0, attempt: 0, samples: [], sampleCursor: 0, sampleCount: 0, interventions: 0, result: null, history: [], wonAt: null, minimalIntervention: false };
}

/** Allocate a stable entity ID; the counter is part of the persisted state. */
export function allocateId(state: WorldState, prefix: string): EntityId {
  const id = `${prefix}-${state.nextId}`;
  state.nextId += 1;
  return id;
}
