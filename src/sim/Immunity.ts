/**
 * Immune support orders (spec §9.2). A charged beacon (100 charge from real enzyme + sugar) sends 3
 * white blood cells from the nearest authored immune entry of the target's region along a walkable
 * spline; they arrive after 3–6 s, surround the patch and remove 2 strength/s for up to 15 s, then
 * retract. Cooldown 45 s per beacon, one active order per region, two at once worldwide; an invalid
 * or unreachable target is rejected before any charge is debited.
 *
 * Emergency director-assisted dispatch: if a region's P stays above 75 for 20 s and no working beacon
 * is accessible, the director *offers* a free, weaker dispatch (−15 on one patch) at most once per
 * 180 s. It never fires on its own; the player accepts it. Pure TypeScript, deterministic.
 */
import { IMMUNITY, SIM } from '../data/balance';
import { ADAPTATION_EFFECTS } from '../data/upgrades';
import { REGIONS } from '../data/regions';
import { getDef } from './Pools';
import { operationalMultiplier } from './Recipes';
import { clearPatches, patchesIn } from './Pathogens';
import { REGION_IDS, type ImmuneOrder, type MachineState, type PathogenPatch, type RegionId, type Vec3 } from './types';
import { allocateId, type WorldState } from './WorldState';

const d2 = (a: readonly number[], b: readonly number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

/** Walkable spline from the nearest immune entry of a region to a point, bent around obstacles. */
export function immunePath(region: RegionId, target: Vec3): { path: Vec3[]; length: number } {
  const def = REGIONS[region];
  let entry = def.immuneEntries[0] ?? target;
  for (const e of def.immuneEntries) if (d2(e, target) < d2(entry, target)) entry = e;
  const path: Vec3[] = [[entry[0], 0.6, entry[2]]];
  // One detour waypoint per obstacle the straight segment passes too close to.
  for (const [ox, oz, or] of def.obstacles) {
    const ax = entry[0], az = entry[2];
    const bx = target[0] - ax, bz = target[2] - az;
    const len2 = bx * bx + bz * bz || 1;
    const t = Math.max(0, Math.min(1, ((ox - ax) * bx + (oz - az) * bz) / len2));
    const cx = ax + bx * t, cz = az + bz * t;
    const dd = Math.hypot(cx - ox, cz - oz);
    if (dd < or + 1 && t > 0.05 && t < 0.95) {
      const nx = dd > 1e-6 ? (cx - ox) / dd : -bz / Math.sqrt(len2);
      const nz = dd > 1e-6 ? (cz - oz) / dd : bx / Math.sqrt(len2);
      path.push([ox + nx * (or + 2), 0.6, oz + nz * (or + 2)]);
    }
  }
  // A gentle bend half way so the cells weave rather than fly straight.
  const last = path[path.length - 1]!;
  const mx = (last[0] + target[0]) / 2, mz = (last[2] + target[2]) / 2;
  const sx = target[0] - last[0], sz = target[2] - last[2];
  const sl = Math.hypot(sx, sz) || 1;
  path.push([mx - (sz / sl) * 1.5, 0.7, mz + (sx / sl) * 1.5]);
  path.push([target[0], target[1] + 0.5, target[2]]);
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![2] - path[i - 1]![2]);
  return { path, length };
}

export function etaFor(length: number): number {
  return Math.max(IMMUNITY.etaMin, Math.min(IMMUNITY.etaMax, length / IMMUNITY.cellSpeed));
}

/** A beacon that could charge or dispatch: mature and not dormant (integrity ≥ 20). */
export function beaconOperational(m: MachineState): boolean {
  return !!getDef(m).beacon && m.maturation >= 1 && operationalMultiplier(m) > 0;
}

/** A working beacon is operational and either full or actually charging (spec §9.2 safety-net test). */
export function beaconWorking(state: Readonly<WorldState>, m: MachineState): boolean {
  return beaconOperational(m) && state.regions[m.region].unlocked && ((m.beacon?.charge ?? 0) >= IMMUNITY.orderCost - 1e-9 || m.status.code === 'working');
}

export function activeOrderIn(state: Readonly<WorldState>, region: RegionId): ImmuneOrder | undefined {
  return state.immune.orders.find((o) => o.region === region && o.phase !== 'retract');
}

/** Expected strength reduction of an order on a patch (shown before dispatch). */
export function expectedReduction(p: Readonly<PathogenPatch>, emergency = false): number {
  return Math.min(p.strength, emergency ? IMMUNITY.emergencyStrength : IMMUNITY.suppressRate * IMMUNITY.suppressSeconds);
}

/** Whether a target is reachable at all (region open and has an immune entry). */
function targetProblem(state: Readonly<WorldState>, patchId: string): string | PathogenPatch {
  const p = state.patches.find((x) => x.id === patchId);
  if (!p) return 'That patch is gone — nothing to target';
  if (!state.regions[p.region].unlocked) return 'Unreachable: that region is still sealed';
  if (REGIONS[p.region].immuneEntries.length === 0) return 'Unreachable: no immune entry reaches that patch';
  const busy = activeOrderIn(state, p.region);
  if (busy) return `One order per region: cells are already working in the ${REGIONS[p.region].name}`;
  const live = state.immune.orders.filter((o) => o.phase !== 'retract').length;
  if (live >= IMMUNITY.globalCap) return `At most ${IMMUNITY.globalCap} immune orders at once — wait for one to finish`;
  return p;
}

export interface OrderPreview {
  ok: boolean;
  reason: string;
  eta: number;
  expected: number;
}

/** Validation shared by the inspector/map preview and the SendImmuneOrder command. */
export function previewOrder(state: Readonly<WorldState>, beaconId: string, patchId: string): OrderPreview {
  const b = state.machines[beaconId];
  const fail = (reason: string): OrderPreview => ({ ok: false, reason, eta: 0, expected: 0 });
  if (!b || !getDef(b).beacon || !b.beacon) return fail('Select an immune beacon first');
  if (b.maturation < 1) return fail('The beacon is still germinating');
  if (!beaconOperational(b)) return fail('The beacon is dormant (integrity below 20) — repair it');
  if (b.beacon.cooldown > 1e-9) return fail(`Beacon cooling down: ${Math.ceil(b.beacon.cooldown)} s`);
  if (b.beacon.charge < IMMUNITY.orderCost - 1e-9) return fail(`Not charged: ${Math.floor(b.beacon.charge)}% — feed it Enzyme and Sugar`);
  const t = targetProblem(state, patchId);
  if (typeof t === 'string') return fail(t);
  const { length } = immunePath(t.region, t.position);
  const eta = etaFor(length);
  return { ok: true, reason: `ETA ${eta.toFixed(1)} s · expected −${expectedReduction(t).toFixed(0)} strength`, eta, expected: expectedReduction(t) };
}

function createOrder(state: WorldState, beacon: string | null, p: PathogenPatch, emergency: boolean): ImmuneOrder {
  const { path, length } = immunePath(p.region, p.position);
  const o: ImmuneOrder = {
    id: allocateId(state, 'order'),
    beacon,
    patch: p.id,
    region: p.region,
    path,
    phase: 'travel',
    t: 0,
    eta: etaFor(length),
    remaining: emergency ? IMMUNITY.emergencyStrength : IMMUNITY.suppressRate * IMMUNITY.suppressSeconds,
    removed: 0,
    emergency,
  };
  state.immune.orders.push(o);
  state.stats.ordersDispatched += 1;
  return o;
}

/** SendImmuneOrder (validated first; charge is debited only on success). */
export function sendOrder(state: WorldState, beaconId: string, patchId: string): string | ImmuneOrder {
  const v = previewOrder(state, beaconId, patchId);
  if (!v.ok) return v.reason;
  const b = state.machines[beaconId]!;
  const p = state.patches.find((x) => x.id === patchId)!;
  b.beacon!.charge -= IMMUNITY.orderCost;
  if (b.beacon!.charge < 1e-9) b.beacon!.charge = 0;
  // Immune memory (spec §6.4): cooldown −20 %.
  b.beacon!.cooldown = IMMUNITY.cooldown * (state.adaptations.includes('immuneMemory') ? ADAPTATION_EFFECTS.immuneMemory : 1);
  return createOrder(state, beaconId, p, false);
}

/** Accept the director's emergency offer (free, −15 on one patch). */
export function acceptEmergency(state: WorldState): string | ImmuneOrder {
  const offer = state.immune.offer;
  if (!offer) return 'No emergency dispatch is on offer';
  let p = state.patches.find((x) => x.id === offer.patch);
  if (!p) {
    // The offered patch cleared meanwhile: take the region's strongest instead.
    p = patchesIn(state, offer.region).sort((a, b) => b.strength - a.strength)[0];
    if (!p) {
      state.immune.offer = null;
      return 'The region cleared on its own — no dispatch needed';
    }
  }
  const t = targetProblem(state, p.id);
  if (typeof t === 'string') return t;
  state.immune.offer = null;
  return createOrder(state, null, p, true);
}

/** Step 5 (spec §7.1): beacon cooldowns, order travel/suppression/retraction, emergency offers. */
export function runImmunity(state: WorldState): void {
  const dt = SIM.dt;
  const I = IMMUNITY;
  for (const m of Object.values(state.machines)) if (m.beacon && m.beacon.cooldown > 0) m.beacon.cooldown = Math.max(0, m.beacon.cooldown - dt);
  const keep: ImmuneOrder[] = [];
  for (const o of state.immune.orders) {
    o.t += dt;
    const p = state.patches.find((x) => x.id === o.patch);
    if (o.phase === 'travel') {
      if (!p) {
        o.phase = 'retract';
        o.t = 0;
      } else if (o.t >= o.eta - 1e-9) {
        o.phase = 'suppress';
        o.t = 0;
      }
    } else if (o.phase === 'suppress') {
      if (p) {
        // The emergency dispatch is weaker in total but lands quickly (5/s for 3 s).
        const rate = o.emergency ? I.emergencyStrength / 3 : I.suppressRate;
        const q = Math.min(o.remaining, rate * dt, p.strength);
        p.strength -= q;
        if (p.strength < 1e-9) p.strength = 0;
        o.remaining -= q;
        o.removed += q;
        p.rates.immune = rate;
      }
      if (!p || p.strength <= 1e-9 || o.remaining <= 1e-9 || o.t >= I.suppressSeconds - 1e-9) {
        o.phase = 'retract';
        o.t = 0;
      }
    } else if (o.t >= I.retractSeconds - 1e-9) {
      state.immune.completed += 1;
      continue;
    }
    keep.push(o);
  }
  state.immune.orders = keep;
  clearPatches(state);

  // Emergency safety net (spec §9.2): offered, never fired automatically; once per 180 s.
  const im = state.immune;
  if (im.offer && state.time - im.offer.offeredAt >= I.emergencyOfferSeconds - 1e-9) im.offer = null;
  const anyWorking = Object.values(state.machines).some((m) => beaconWorking(state, m));
  for (const id of REGION_IDS) {
    const r = state.regions[id];
    im.emergencyHigh[id] = r.unlocked && r.pathogen > I.emergencyP ? im.emergencyHigh[id] + dt : 0;
    if (im.offer || anyWorking) continue;
    if (im.emergencyHigh[id] < I.emergencyHold - 1e-9) continue;
    if (im.lastOfferAt !== null && state.time - im.lastOfferAt < I.emergencyEvery - 1e-9) continue;
    if (activeOrderIn(state, id)) continue;
    const strongest = patchesIn(state, id).sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1))[0];
    if (!strongest) continue;
    im.offer = { region: id, patch: strongest.id, offeredAt: state.time };
    im.lastOfferAt = state.time;
  }
}
