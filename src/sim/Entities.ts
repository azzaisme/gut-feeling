/** Construction of canonical entities and the New Game state (spec §6.2, §11). */
import { COLONY, ECONOMY, INTEGRITY } from '../data/balance';
import { LINK_RULES, machineDef } from '../data/machines';
import { NICHE } from '../data/niche';
import { REGIONS } from '../data/regions';
import { linkRoute, routeLength } from './Placement';
import type { EntityId, LinkState, MachineState, RegionId, ResourceId, Vec3 } from './types';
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
    settings: { resource: opts.resource ?? null, reserve: 0 },
    status: { code: opts.mature ? 'idle' : 'building', resource: null, pool: null },
    activity: 0,
    statusFor: 0,
  };
  if (def.colony) {
    m.colony = { guild: def.colony.guild, vitality: COLONY.startVitality, population: COLONY.startPopulation, dormant: false, feed: 0, harvested: 0 };
  }
  return m;
}

export function makeLink(state: WorldState, id: EntityId, source: EntityId, sourcePort: string, target: EntityId, targetPort: string, resource: ResourceId, waypoints: Vec3[], paidCost: number, gifted: boolean): LinkState {
  const src = state.machines[source];
  const dst = state.machines[target];
  if (!src || !dst) throw new Error(`link ${id}: missing endpoint`);
  const length = routeLength(linkRoute(src, sourcePort, dst, targetPort, waypoints));
  return { id, source, sourcePort, target, targetPort, resource, waypoints, length, maxRate: LINK_RULES.rate, paidCost, gifted, flow: 0, carried: 0 };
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
    for (const p of r.patches) s.patches.push({ id: p.id, region: r.id, kind: p.kind, position: [...p.position] as Vec3, strength: p.strength });
  }
  return s;
}
