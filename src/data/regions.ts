/**
 * Regional defaults (spec §7.2), per-region authored pathogen patches and susceptible anchors
 * (spec §9.1), and the authored immune entry crypts white blood cells leave from (spec §9.2).
 */
import type { RegionId, Vec3 } from '../sim/types';

export type PatchKind = 'opportunist' | 'filament' | 'biofilm';

/**
 * A susceptible authored anchor where a patch can live (spec §9.1 “one nearby susceptible authored
 * anchor may seed a patch”). `gate` marks an anchor at a shared gate: spread from the neighbouring
 * region may land there only when both barriers are below 50 (and never into a locked region).
 */
export interface PatchAnchor {
  readonly id: string;
  readonly position: Vec3;
  readonly kind: PatchKind;
  readonly gate?: 'nv' | 'vb' | 'bd';
}

export interface RegionDef {
  readonly id: RegionId;
  readonly name: string;
  readonly stage: number;
  readonly initial: { readonly hydration: number; readonly nutrients: number; readonly barrier: number; readonly pathogen: number; readonly pressure: number };
  /** Authored residual patches: strength sums / 2 reproduce the table's initial P. */
  readonly patches: readonly { readonly id: string; readonly kind: PatchKind; readonly position: Vec3; readonly strength: number }[];
  /** Susceptible anchors: the initial patches' anchors (same ids) plus spread targets (≤ 8 per region). */
  readonly anchors: readonly PatchAnchor[];
  /** Immune entry crypts (white blood cells leave from the nearest, spec §9.2). */
  readonly immuneEntries: readonly Vec3[];
  /** Solid obstacles cell paths bend around (x, z, radius). */
  readonly obstacles: readonly (readonly [number, number, number])[];
}

const anchorsFrom = (patches: RegionDef['patches'], extra: PatchAnchor[]): PatchAnchor[] => [...patches.map((p) => ({ id: p.id, position: p.position, kind: p.kind })), ...extra];

const DEFS: Record<RegionId, RegionDef> = {
  niche: {
    id: 'niche',
    name: 'Safe Niche',
    stage: 1,
    initial: { hydration: 65, nutrients: 35, barrier: 55, pathogen: 8, pressure: 10 },
    patches: [{ id: 'niche-p1', kind: 'opportunist', position: [-15, 0, 12], strength: 16 }],
    anchors: [],
    immuneEntries: [[-6, 0, -20]],
    obstacles: [],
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
    anchors: [],
    immuneEntries: [[78, 0, 18]],
    obstacles: [],
  },
  basin: {
    id: 'basin',
    name: 'Fermentation Basin',
    stage: 3,
    initial: { hydration: 50, nutrients: 30, barrier: 40, pathogen: 30, pressure: 25 },
    // Three residual patches in the stagnant basin (strength sum / 2 = 30 = table P).
    patches: [
      { id: 'basin-p1', kind: 'opportunist', position: [103.5, 0, 10], strength: 22 },
      { id: 'basin-p2', kind: 'biofilm', position: [133, 0, 14], strength: 20 },
      { id: 'basin-p3', kind: 'filament', position: [105, 0, -13.5], strength: 18 },
    ],
    anchors: [],
    immuneEntries: [[146, 0, 14]],
    // The domed fermentation chamber.
    obstacles: [[125, 0, 7.5]],
  },
  distal: {
    id: 'distal',
    name: 'Distal Colon',
    stage: 4,
    initial: { hydration: 45, nutrients: 30, barrier: 30, pathogen: 48, pressure: 20 },
    // Four residual patches, each within 10 m of a legal defensive-colony spot on a pad or shelf
    // (spec §18.2 step 4): strength sum / 2 = 48 = table P.
    patches: [
      { id: 'distal-p1', kind: 'opportunist', position: [102, 0, 68], strength: 26 },
      { id: 'distal-p2', kind: 'filament', position: [144, 0, 48], strength: 24 },
      { id: 'distal-p3', kind: 'biofilm', position: [119.5, 0, 75], strength: 26 },
      { id: 'distal-p4', kind: 'opportunist', position: [131, 0, 82], strength: 20 },
    ],
    anchors: [],
    immuneEntries: [
      [100, 0, 66],
      [150, 0, 66],
      [125, 0, 91],
    ],
    // The healing arch's legs.
    obstacles: [
      [108, 66, 2.6],
      [142, 66, 2.6],
    ],
  },
};

/** Extra susceptible anchors per region (spread targets) — the initial patches' anchors come first. */
const EXTRA_ANCHORS: Readonly<Record<RegionId, PatchAnchor[]>> = {
  niche: [
    { id: 'niche-a2', position: [-18, 0, -14], kind: 'filament' },
    { id: 'niche-gate', position: [19.5, 0, 4.5], kind: 'opportunist', gate: 'nv' },
  ],
  villus: [
    { id: 'villus-a3', position: [55, 0, 22], kind: 'biofilm' },
    { id: 'villus-gate-w', position: [42, 0, 5], kind: 'opportunist', gate: 'nv' },
    { id: 'villus-gate-e', position: [84, 0, 5.5], kind: 'filament', gate: 'vb' },
  ],
  basin: [
    { id: 'basin-a4', position: [147, 0, -9], kind: 'opportunist' },
    { id: 'basin-a5', position: [112, 0, 22], kind: 'filament' },
    { id: 'basin-a6', position: [126, 0, 14], kind: 'biofilm' },
    { id: 'basin-gate-w', position: [100.5, 0, 5], kind: 'opportunist', gate: 'vb' },
    { id: 'basin-gate-s', position: [118.5, 0, 23.5], kind: 'filament', gate: 'bd' },
  ],
  distal: [
    { id: 'distal-a5', position: [146, 0, 72], kind: 'filament' },
    { id: 'distal-a6', position: [107, 0, 84], kind: 'biofilm' },
    { id: 'distal-a7', position: [106, 0, 47], kind: 'opportunist' },
    { id: 'distal-gate-n', position: [130.5, 0, 44.5], kind: 'filament', gate: 'bd' },
  ],
};

for (const id of Object.keys(DEFS) as RegionId[]) {
  const d = DEFS[id];
  DEFS[id] = { ...d, anchors: anchorsFrom(d.patches, EXTRA_ANCHORS[id]) };
}

export const REGIONS: Readonly<Record<RegionId, RegionDef>> = DEFS;

/** The two regions joined by each shared gate (spec §9.1 shared-gate spread). */
export const SHARED_GATES: Readonly<Record<'nv' | 'vb' | 'bd', readonly [RegionId, RegionId]>> = {
  nv: ['niche', 'villus'],
  vb: ['villus', 'basin'],
  bd: ['basin', 'distal'],
};

/** Look up an anchor by id in any region. */
export function anchorById(id: string): (PatchAnchor & { region: RegionId }) | null {
  for (const r of Object.values(REGIONS)) {
    const a = r.anchors.find((x) => x.id === id);
    if (a) return { ...a, region: r.id };
  }
  return null;
}
