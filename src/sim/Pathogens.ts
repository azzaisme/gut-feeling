/**
 * Residual pathogen patches (spec §9.1). A compact patch model — no individual agents. Each active
 * patch grows with a weak barrier (plus a bonus beside a nearly full waste buffer), decays once the
 * barrier is healthy, and is suppressed by fed defensive colonies within 10 m (capped), mucus coats
 * and immune orders (sim/Immunity.ts). Regional P = capped sum of strengths / 2. Spread: P > 50 for
 * 30 s seeds one patch of 8 at the nearest free susceptible anchor (taking 8 from the source), with a
 * 60 s cooldown per region; across a shared gate only while both barriers are below 50, never into
 * a locked region; at most 8 patches per region. Pure TypeScript, deterministic, no RNG.
 */
import { PATHOGENS, SIM } from '../data/balance';
import { REGIONS, SHARED_GATES, anchorById, type PatchAnchor } from '../data/regions';
import { activeModifiers } from './EventModifiers';
import { getDef, poolResource, capacity } from './Pools';
import type { ColonyFeed, RecipeTickResult } from './Recipes';
import { operationalMultiplier } from './Recipes';
import { REGION_IDS, type MachineState, type PathogenPatch, type RegionId, type Vec3 } from './types';
import { makePatch } from './Entities';
import type { WorldState } from './WorldState';

const dist2 = (a: readonly number[], b: readonly number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

/** A defensive colony suppresses while it is mature, awake (not dormant), operational and fed ≥ 50 %. */
export function defenceActive(m: MachineState): boolean {
  const c = m.colony;
  return !!c && c.guild === 'defensive' && m.maturation >= 1 && !c.dormant && c.feed >= 0.5 && operationalMultiplier(m) > 0;
}

/** Defensive suppression on a patch (per second): 0.28 per fed colony within 10 m, capped at 0.56. */
export function defenceOn(state: Readonly<WorldState>, p: Readonly<PathogenPatch>): { rate: number; colonies: number } {
  let n = 0;
  for (const m of Object.values(state.machines)) {
    if (m.region !== p.region || !defenceActive(m)) continue;
    if (dist2(m.position, p.position) <= PATHOGENS.defenceRadius + 1e-9) n++;
  }
  return { rate: Math.min(PATHOGENS.defenceCap, n * PATHOGENS.defencePerColony), colonies: n };
}

/** Machines holding a waste / residual waste pool over 90 % full (spec §9.1 growth bonus). */
function wasteFullPoints(state: WorldState): { region: RegionId; position: Vec3 }[] {
  const out: { region: RegionId; position: Vec3 }[] = [];
  for (const m of Object.values(state.machines)) {
    const def = getDef(m);
    for (const pd of def.pools) {
      const r = poolResource(m, pd);
      if (r !== 'waste' && r !== 'residualWaste') continue;
      if ((m.buffers[pd.id] ?? 0) > PATHOGENS.wasteFull * capacity(def, pd.id)) {
        out.push({ region: m.region, position: m.position });
        break;
      }
    }
  }
  return out;
}

export function patchesIn(state: Readonly<WorldState>, region: RegionId): PathogenPatch[] {
  return state.patches.filter((p) => p.region === region);
}

/** Regional P from the patches (spec §9.1: capped sum of strengths / 2). */
export function regionalP(state: Readonly<WorldState>, region: RegionId): number {
  let t = 0;
  for (const p of state.patches) if (p.region === region) t += p.strength;
  return Math.min(100, t / PATHOGENS.pDivisor);
}

/** Free anchors (no patch on them) of a region, authored order. */
function freeAnchors(state: WorldState, region: RegionId): PatchAnchor[] {
  const used = new Set(state.patches.map((p) => p.anchor));
  return REGIONS[region].anchors.filter((a) => !used.has(a.id));
}

/**
 * Seed a new patch on an anchor (spread or a Residual bloom nest). Returns the new patch, or null
 * when the anchor is taken, the region is locked or already holds the maximum number of patches.
 */
export function seedPatch(state: WorldState, anchorId: string, strength: number, nest = false): PathogenPatch | null {
  const a = anchorById(anchorId);
  if (!a || !state.regions[a.region].unlocked) return null;
  if (state.patches.some((p) => p.anchor === anchorId)) return null;
  if (patchesIn(state, a.region).length >= PATHOGENS.maxPerRegion) return null;
  const id = `patch-${state.pathogen.nextPatch++}`;
  const p = makePatch(id, a.region, a.id, a.kind, a.position, Math.min(PATHOGENS.maxStrength, strength), nest);
  state.patches.push(p);
  return p;
}

/**
 * Spread target for a region (spec §9.1): the nearest free susceptible anchor to the strongest
 * patch, within 25 m — in the region itself, or across a shared gate (only to an unlocked
 * neighbour, only while both barriers are below 50). Null when nothing qualifies.
 */
export function spreadTarget(state: WorldState, region: RegionId): { source: PathogenPatch; anchor: PatchAnchor; region: RegionId } | null {
  const own = patchesIn(state, region);
  let source: PathogenPatch | null = null;
  for (const p of own) if (p.strength > PATHOGENS.spreadStrength && (!source || p.strength > source.strength + 1e-9)) source = p;
  if (!source) return null;
  let best: { anchor: PatchAnchor; region: RegionId; d: number } | null = null;
  const consider = (anchor: PatchAnchor, r: RegionId, d: number) => {
    if (d > 25 + 1e-9) return;
    if (!best || d < best.d - 1e-9) best = { anchor, region: r, d };
  };
  if (own.length < PATHOGENS.maxPerRegion) for (const a of freeAnchors(state, region)) consider(a, region, dist2(a.position, source.position));
  const B = state.regions[region].barrier;
  for (const [gate, pair] of Object.entries(SHARED_GATES) as [keyof typeof SHARED_GATES, readonly [RegionId, RegionId]][]) {
    if (!pair.includes(region)) continue;
    const other = pair[0] === region ? pair[1] : pair[0];
    const o = state.regions[other];
    // Locked regions never receive spread; both barriers must be weak.
    if (!o.unlocked || B >= PATHOGENS.gateBarrier || o.barrier >= PATHOGENS.gateBarrier) continue;
    if (patchesIn(state, other).length >= PATHOGENS.maxPerRegion) continue;
    const mine = REGIONS[region].anchors.find((a) => a.gate === gate);
    if (!mine) continue;
    for (const a of freeAnchors(state, other)) if (a.gate === gate) consider(a, other, dist2(mine.position, source.position) + 8);
  }
  const b = best as { anchor: PatchAnchor; region: RegionId; d: number } | null;
  return b ? { source, anchor: b.anchor, region: b.region } : null;
}

/** Remove cleared patches (strength 0) and count them (spec §11.2 results). */
export function clearPatches(state: WorldState): void {
  const before = state.patches.length;
  state.patches = state.patches.filter((p) => p.strength > 1e-9);
  state.stats.pathogensSuppressed += before - state.patches.length;
}

/** Step 5 of the tick (spec §7.1): patch growth/decay/suppression, mucus coats and spread. */
export function runPathogens(state: WorldState, recipes: RecipeTickResult): void {
  const dt = SIM.dt;
  const P = PATHOGENS;
  const mods = activeModifiers(state);
  const wasteFull = state.patches.length ? wasteFullPoints(state) : [];
  const feedsByRegion = new Map<RegionId, ColonyFeed[]>();
  for (const f of recipes.colonies) {
    const list = feedsByRegion.get(f.machine.region);
    if (list) list.push(f);
    else feedsByRegion.set(f.machine.region, [f]);
  }
  const ps = state.pathogen;
  for (const id of REGION_IDS) {
    const r = state.regions[id];
    if (!r.unlocked) continue;
    const feeds = feedsByRegion.get(id) ?? [];
    // Mucus incorporated at this region's repair socket becomes coats (spec §9.1, §9.3).
    const mucus = recipes.absorbed.get(id)?.mucus ?? 0;
    ps.coatBudget[id] = Math.min(P.coatMucus * 2, ps.coatBudget[id] + mucus);
    const own = patchesIn(state, id);
    while (ps.coatBudget[id] >= P.coatMucus - 1e-9 && own.length) {
      const pick = own.slice().sort((a, b) => a.coated - b.coated || b.strength - a.strength || (a.id < b.id ? -1 : 1))[0]!;
      if (pick.coated > P.coatSeconds / 2) break;
      pick.coated = P.coatSeconds;
      ps.coatBudget[id] -= P.coatMucus;
    }
    const starterViable = feeds.some((f) => f.machine.colony && f.machine.colony.guild === 'generalist' && !f.machine.colony.dormant && f.f > 0);
    // Carrying capacity (tuning M5): natural growth rests while the region's P is at the plateau.
    const atPlateau = r.pathogen >= P.carryingP - 1e-9;
    for (const p of own) {
      let growth = P.growth * (1 - r.barrier / P.barrierRef) * mods.pathogenGrowth * (1 - p.strength / P.strengthRef);
      if (wasteFull.some((w) => w.region === id && dist2(w.position, p.position) <= P.wasteRadius)) growth += P.wasteBonus;
      if (atPlateau) growth = 0;
      let decay = 0;
      if (r.barrier > P.passiveDecayBarrier) decay += P.passiveDecay;
      if (r.pathogen < P.earlyDecayBelowP && starterViable) decay += P.earlyDecay;
      const defence = defenceOn(state, p).rate;
      const coat = p.coated > 0 ? P.coatRate : 0;
      p.strength = Math.max(0, Math.min(P.maxStrength, p.strength + (growth - decay - defence - coat) * dt));
      p.coated = Math.max(0, p.coated - dt);
      p.rates = { growth, defence, coat, immune: 0, decay };
    }
    // Spread (uses the committed P of the previous tick).
    ps.cooldown[id] = Math.max(0, ps.cooldown[id] - dt);
    ps.highFor[id] = r.pathogen > P.spreadP ? ps.highFor[id] + dt : 0;
    if (ps.highFor[id] >= P.spreadHold - 1e-9 && ps.cooldown[id] <= 0) {
      const t = spreadTarget(state, id);
      if (t) {
        const seeded = seedPatch(state, t.anchor.id, P.spreadStrength);
        if (seeded) {
          t.source.strength = Math.max(0, t.source.strength - P.spreadStrength);
          ps.cooldown[id] = P.spreadCooldown;
          ps.spreads.push({ time: state.time, from: t.source.id, to: seeded.id, region: t.region });
          if (ps.spreads.length > 20) ps.spreads.splice(0, ps.spreads.length - 20);
        }
      }
    }
  }
}
