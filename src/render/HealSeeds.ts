/**
 * Healing roots (spec §12.3 "healing spreads from root along tissue"): the region's most thriving
 * beneficial colonies become the tissue shader's heal seeds, so recovery visibly radiates from the
 * colonies the player fed before the regional average catches up. Written at simulation rate.
 */
import type { RegionId } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { HEAL_SEEDS, type SharedUniforms } from './Materials';

const scratch: { x: number; y: number; z: number; w: number }[] = [];

export function updateHealSeeds(u: SharedUniforms, state: Readonly<WorldState>, region: RegionId): void {
  const seeds = u.seeds?.value;
  if (!seeds) return;
  scratch.length = 0;
  for (const m of Object.values(state.machines)) {
    const c = m.colony;
    if (!c || m.region !== region || c.dormant || m.maturation <= 0) continue;
    const w = Math.max(0, Math.min(1, ((c.vitality - 30) / 70) * Math.min(1, c.population / 60) * (0.4 + 0.6 * Math.min(1, c.feed * 1.5)) * m.maturation));
    if (w <= 0.02) continue;
    scratch.push({ x: m.position[0], y: m.position[1], z: m.position[2], w });
  }
  scratch.sort((a, b) => b.w - a.w);
  for (let i = 0; i < HEAL_SEEDS; i++) {
    const s = scratch[i];
    const v = seeds[i]!;
    if (s) v.set(s.x, s.y, s.z, s.w);
    else v.set(0, -100, 0, 0);
  }
}
