/**
 * Colony growth, starvation, dormancy and Biomass harvest (spec §6.3, §7.2). Changes scale with
 * the feed fraction actually consumed this tick: full feed grows, no feed starves, partial feed
 * interpolates. Biomass is a documented yield, collected automatically into the balance.
 */
import { COLONY, SIM } from '../data/balance';
import { earnBiomass } from './ResourceLedger';
import { ADAPTATION_EFFECTS } from '../data/upgrades';
import type { ColonyFeed } from './Recipes';
import type { ColonyState, RegionId } from './types';
import type { WorldState } from './WorldState';

export function isViable(c: ColonyState): boolean {
  return !c.dormant && c.vitality >= COLONY.viableVitality && c.population >= COLONY.viablePopulation;
}

/** Fed and viable: the predicate used for diversity, R cap and V (spec §6.3, §7.2). */
export function isFedViable(c: ColonyState): boolean {
  return isViable(c) && c.feed >= 0.5;
}

/** Biomass yield factor (spec §6.3). */
export function harvestFactor(c: ColonyState): number {
  if (c.dormant || c.vitality < COLONY.harvestVitality) return 0;
  return Math.min(1, c.vitality / COLONY.vitalityRef, c.population / COLONY.populationRef);
}

export function crowdingMultiplier(viableInRegion: number): number {
  const extra = Math.max(0, viableInRegion - COLONY.crowdingFree);
  return Math.max(COLONY.crowdingMin, 1 - COLONY.crowdingStep * extra);
}

/** Beneficial guilds counted for diversity (spec §6.3: the defensive guild is not one of them). */
export const DIVERSITY_GUILDS: readonly string[] = ['generalist', 'fibre', 'protein'];

/**
 * Guilds that currently have at least one fed, viable colony (vitality ≥ 55, population ≥ 40,
 * fed ≥ 50 %) in an accessible region — not merely placed machines (spec §6.3).
 */
export function viableGuilds(state: Readonly<WorldState>): string[] {
  const out: string[] = [];
  for (const m of Object.values(state.machines)) {
    const c = m.colony;
    if (!c || m.maturation < 1 || !state.regions[m.region].unlocked) continue;
    if (!DIVERSITY_GUILDS.includes(c.guild) || out.includes(c.guild)) continue;
    if (isFedViable(c)) out.push(c.guild);
  }
  return out;
}

/** Number of viable colonies per region (for crowding, spec §6.3). */
export function viableCount(state: Readonly<WorldState>, region: RegionId): number {
  let n = 0;
  for (const m of Object.values(state.machines)) if (m.region === region && m.colony && m.maturation >= 1 && isViable(m.colony)) n++;
  return n;
}

export interface ColonyTickResult {
  harvested: number;
}

export function runColonies(state: WorldState, feeds: readonly ColonyFeed[]): ColonyTickResult {
  const dt = SIM.dt;
  const viable = new Map<RegionId, number>();
  for (const f of feeds) {
    const c = f.machine.colony;
    if (c && isViable(c)) viable.set(f.machine.region, (viable.get(f.machine.region) ?? 0) + 1);
  }
  let harvested = 0;
  // Hardy symbionts (spec §6.4): starvation and thirst vitality loss −25 %.
  const hardy = state.adaptations.includes('hardySymbionts') ? ADAPTATION_EFFECTS.hardySymbionts : 1;
  for (const feed of feeds) {
    const c = feed.machine.colony;
    if (!c) continue;
    const { f, fs, fw } = feed;
    // Vitality: growth proportional to feed; starvation proportional to the missing share,
    // water absence hurting faster than missing food.
    const loss = Math.max(COLONY.thirstLoss * (1 - fw), COLONY.starveLoss * (1 - fs)) * hardy;
    // Local suitability (0.75–1.0) scales growth and yield, never starvation (spec §6.3).
    const suit = c.suitability ?? 1;
    const gain = COLONY.vitalityGain * suit * (c.dormant ? COLONY.dormantGainFactor : 1);
    const dv = gain * f - loss * (1 - f);
    c.vitality = clamp100(c.vitality + dv * dt);
    const dp = f >= 0.5 ? COLONY.populationGain * f : -COLONY.populationLoss * (1 - f);
    c.population = clamp100(c.population + dp * dt);
    if (!c.dormant && c.vitality < COLONY.dormantBelow) c.dormant = true;
    else if (c.dormant && c.vitality > COLONY.resumeAbove && f > 0) c.dormant = false;
    const yieldPerS = feed.biomassRate * f * suit * harvestFactor(c) * crowdingMultiplier(viable.get(feed.machine.region) ?? 0);
    const q = yieldPerS * dt;
    if (q > 0) {
      earnBiomass(state, 'colony', q);
      c.harvested += q;
      harvested += q;
    }
  }
  if (harvested > 0 && state.progress.firstBiomassAt === null) state.progress.firstBiomassAt = state.time;
  return { harvested };
}

function clamp100(v: number): number {
  return v < 0 ? 0 : v > 100 ? 100 : v;
}
