import { hashSeed, type RngState } from './Random';
import { REGION_IDS, type EntityId, type LinkState, type MachineState, type RegionId, type RegionState } from './types';

export const WORLD_STATE_VERSION = 1;

/**
 * Serializable canonical game state. Everything the simulation needs to reproduce an outcome
 * lives here (time, RNG state, next ID, ...). Render/DOM objects never appear in it.
 */
export interface WorldState {
  version: number;
  seed: string;
  /** Number of completed fixed ticks. */
  tick: number;
  /** Simulation seconds elapsed (tick * dt, kept explicitly for clarity in saves). */
  time: number;
  /** Simulation RNG state, persisted so restores reproduce outcomes. */
  rng: RngState;
  /** Next numeric suffix for stable entity IDs. */
  nextId: number;
  stage: number;
  biomass: number;
  adaptationPoints: number;
  regions: Record<RegionId, RegionState>;
  machines: Record<EntityId, MachineState>;
  links: Record<EntityId, LinkState>;
}

function initialRegion(id: RegionId): RegionState {
  return {
    id,
    unlocked: id === 'niche',
    hydration: 0.4,
    nutrients: 0.3,
    barrier: 0.3,
    pressure: 0.2,
    pathogen: 0,
    recovery: 0,
  };
}

export function createWorldState(seed = 'gut-feeling'): WorldState {
  const regions = {} as Record<RegionId, RegionState>;
  for (const id of REGION_IDS) regions[id] = initialRegion(id);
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
  };
}

/** Allocate a stable entity ID; the counter is part of the persisted state. */
export function allocateId(state: WorldState, prefix: string): EntityId {
  const id = `${prefix}-${state.nextId}`;
  state.nextId += 1;
  return id;
}
