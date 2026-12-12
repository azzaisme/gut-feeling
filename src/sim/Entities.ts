/** Construction of canonical entities and the New Game state (spec §6.2, §11). */
import { COLONY, ECONOMY, INTEGRITY, SUITABILITY } from '../data/balance';
import { LINK_RULES, machineDef } from '../data/machines';
import { NICHE } from '../data/niche';
import { REGIONS } from '../data/regions';
import { REGION_PREBUILT, REGION_SOCKETS, STAGE_SOCKETS } from '../data/world';
import { linkRoute, routeLength } from './Placement';
import type { EntityId, LinkState, MachineSettings, MachineState, PathogenPatch, RegionId, ResourceId, Vec3 } from './types';
import { createWorldState, type WorldState } from './WorldState';

export function makeMachine(id: EntityId, defId: string, region: RegionId, position: Vec3, yaw: number, opts: { paidCost: number; gifted: boolean; fixed: boolean; mature: boolean; resource?: ResourceId | null }): MachineState {
  const def = machineDef(defId);
  const buffers: Record<string, number> = {};
  for (const p of def.pools) buffers[p.id] = 0;
  const m: MachineState = {
    id,
    defId,
    region,
    position: [position[0], position[1], position[2]],
    yaw,
    integrity: INTEGRITY.start,
    maturation: opts.mature || def.maturationSeconds <= 0 ? 1 : 0,
    paidCost: opts.paidCost,
    gifted: opts.gifted,
    fixed: opts.fixed,
    awake: opts.fixed,
    buffers,
    food: {},
    settings: defaultSettings(opts.resource ?? null),
    status: { code: opts.mature ? 'idle' : 'building', resource: null, pool: null },
    activity: 0,
    statusFor: 0,
    blockedTime: 0,
    rr: 0,
    passing: true,
    stamp: null,
  };
  if (def.beacon) m.beacon = { charge: 0, cooldown: 0 };
  if (def.regulator) m.regulator = { rules: [], nextRule: 1, tier: 'normal', tierReason: 'normal operation' };
  if (def.colony) {
    m.colony = { guild: def.colony.guild, vitality: COLONY.startVitality, population: COLONY.startPopulation, dormant: false, feed: 0, harvested: 0, suitability: suitabilityOf(def.colony.guild, region) };
  }
  return m;
}

/** Default per-machine settings (discriminated by the machine's definition when applied). */
export function defaultSettings(resource: ResourceId | null = null): MachineSettings {
  return { resource, reserve: 0, ratio: 0.5, overflow: true, open: true, rateCap: 2, priority: 'normal', mode: 'manual', threshold: 6, fillBelow: 0 };
}

/** Local suitability (0.75–1.0) of a guild in a region (spec §6.3), shown before building. */
export function suitabilityOf(guild: string, region: RegionId): number {
  return SUITABILITY[guild]?.[region] ?? 1;
}

/**
 * Unlock a region (spec §7.2 "locked regions start simulating on unlock", §7.3 fixed sockets):
 * mark it accessible and create its authored tissue sockets once. Idempotent; gates never relock.
 */
export function unlockRegion(s: WorldState, region: RegionId): void {
  const r = s.regions[region];
  if (r.unlocked) return;
  r.unlocked = true;
  s.progress.regionUnlockedAt[region] = s.time;
  for (const sock of REGION_SOCKETS[region] ?? []) {
    if (s.machines[sock.id]) continue;
    s.machines[sock.id] = makeMachine(sock.id, sock.defId, region, sock.position, sock.yaw, { paidCost: 0, gifted: true, fixed: true, mature: true, resource: sock.resource ?? null });
  }
  // Stage sockets of stages already begun (spec §7.3 "one SCFA uptake socket from Stage 3").
  for (let st = 1; st <= s.stage; st++) addStageSockets(s, st);
  // Gifted structures (zero refund), e.g. the precharged Stage 4 demo beacon (spec §11).
  for (const g of REGION_PREBUILT[region] ?? []) {
    if (s.machines[g.id]) continue;
    const m = makeMachine(g.id, g.defId, region, g.position, g.yaw, { paidCost: 0, gifted: true, fixed: false, mature: true });
    m.awake = true;
    if (m.beacon && g.charge !== undefined) m.beacon.charge = g.charge;
    s.machines[g.id] = m;
  }
}

/** A pathogen patch on an authored anchor (spec §9.1). */
export function makePatch(id: string, region: RegionId, anchor: string, kind: PathogenPatch['kind'], position: Vec3, strength: number, nest = false): PathogenPatch {
  return { id, region, kind, position: [position[0], position[1], position[2]], strength, anchor, coated: 0, nest, rates: { growth: 0, defence: 0, coat: 0, immune: 0, decay: 0 } };
}

/** Create the fixed sockets a stage adds to every already-open region (idempotent). */
export function addStageSockets(s: WorldState, stage: number): void {
  for (const sock of STAGE_SOCKETS[stage] ?? []) {
    if (s.machines[sock.id] || !s.regions[sock.region].unlocked) continue;
    s.machines[sock.id] = makeMachine(sock.id, sock.defId, sock.region, sock.position, sock.yaw, { paidCost: 0, gifted: true, fixed: true, mature: true, resource: sock.resource ?? null });
  }
}

export function makeLink(state: WorldState, id: EntityId, source: EntityId, sourcePort: string, target: EntityId, targetPort: string, resource: ResourceId, waypoints: Vec3[], paidCost: number, gifted: boolean, reinforced = false): LinkState {
  const src = state.machines[source];
  const dst = state.machines[target];
  if (!src || !dst) throw new Error(`link ${id}: missing endpoint`);
  const length = routeLength(linkRoute(src, sourcePort, dst, targetPort, waypoints));
  return { id, source, sourcePort, target, targetPort, resource, waypoints, length, maxRate: reinforced ? LINK_RULES.reinforcedRate : LINK_RULES.rate, paidCost, gifted, reinforced, flow: 0, carried: 0 };
}

/** New Game: Safe Niche with fixed sockets, the gifted starter network and starting currency. */
export function createNewGame(seed = 'gut-feeling'): WorldState {
  const s = createWorldState(seed);
  s.biomass = ECONOMY.startingBiomass;
  s.ledger.biomassStart = ECONOMY.startingBiomass;
  s.adaptationPoints = ECONOMY.startingAP;
  for (const sock of NICHE.sockets) {
    s.machines[sock.id] = makeMachine(sock.id, sock.defId, 'niche', sock.position, sock.yaw, { paidCost: 0, gifted: true, fixed: true, mature: true, resource: sock.resource ?? null });
  }
  for (const p of NICHE.prebuilt) {
    const m = makeMachine(p.id, p.defId, 'niche', p.position, p.yaw, { paidCost: 0, gifted: true, fixed: false, mature: true, resource: p.resource ?? null });
    // The starter colony frame and digester start dormant-looking until the opening wakes them.
    m.awake = false;
    if (m.colony && p.colony) {
      m.colony.vitality = p.colony.vitality;
      m.colony.population = p.colony.population;
      m.colony.dormant = p.colony.vitality < COLONY.dormantBelow;
    }
    s.machines[p.id] = m;
  }
  for (const l of NICHE.prebuiltLinks) {
    s.links[l.id] = makeLink(s, l.id, l.source, l.sourcePort, l.target, l.targetPort, 'water', [], 0, true);
  }
  for (const r of Object.values(REGIONS)) {
    for (const p of r.patches) s.patches.push(makePatch(p.id, r.id, p.id, p.kind, p.position, p.strength));
  }
  return s;
}
