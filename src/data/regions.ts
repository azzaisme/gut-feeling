/** Regional defaults (spec §7.2) and per-region authored pathogen patches (spec §9.1). */
import type { RegionId, Vec3 } from '../sim/types';

export interface RegionDef {
  readonly id: RegionId;
  readonly name: string;
  readonly stage: number;
  readonly initial: { readonly hydration: number; readonly nutrients: number; readonly barrier: number; readonly pathogen: number; readonly pressure: number };
  /** Authored residual patches: strength sums / 2 reproduce the table's initial P. */
  readonly patches: readonly { readonly id: string; readonly kind: 'opportunist' | 'filament' | 'biofilm'; readonly position: Vec3; readonly strength: number }[];
}

export const REGIONS: Readonly<Record<RegionId, RegionDef>> = {
  niche: {
    id: 'niche',
    name: 'Safe Niche',
    stage: 1,
    initial: { hydration: 65, nutrients: 35, barrier: 55, pathogen: 8, pressure: 10 },
    patches: [{ id: 'niche-p1', kind: 'opportunist', position: [-15, 0, 12], strength: 16 }],
  },
  villus: {
    id: 'villus',
    name: 'Villus Forest',
    stage: 2,
    initial: { hydration: 48, nutrients: 35, barrier: 45, pathogen: 15, pressure: 10 },
    // Two small residual patches among the villi (strength sum / 2 = 15 = table P).
    patches: [
      { id: 'villus-p1', kind: 'opportunist', position: [47.5, 0, 16], strength: 16 },
      { id: 'villus-p2', kind: 'filament', position: [83, 0, -15], strength: 14 },
    ],
  },
  basin: {
    id: 'basin',
    name: 'Fermentation Basin',
    stage: 3,
    initial: { hydration: 50, nutrients: 30, barrier: 40, pathogen: 30, pressure: 25 },
    // Three residual patches in the stagnant basin (strength sum / 2 = 30 = table P). Growth/decay
    // only in M3 (spec §9.1); spread, defence and immune orders arrive with Stage 4.
    patches: [
      { id: 'basin-p1', kind: 'opportunist', position: [103.5, 0, 10], strength: 22 },
      { id: 'basin-p2', kind: 'biofilm', position: [133, 0, 20.5], strength: 20 },
      { id: 'basin-p3', kind: 'filament', position: [105, 0, -13.5], strength: 18 },
    ],
  },
  distal: {
    id: 'distal',
    name: 'Distal Colon',
    stage: 4,
    initial: { hydration: 45, nutrients: 30, barrier: 30, pathogen: 48, pressure: 20 },
    patches: [],
  },
};
