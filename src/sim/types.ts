/** Canonical simulation data contracts (spec §15.2). Pure data: no Three.js / DOM types. */
export type ResourceId =
  | 'food' | 'sugar' | 'amino' | 'lipid' | 'fibre' | 'water'
  | 'enzyme' | 'scfa' | 'mucus' | 'gas' | 'waste' | 'residualWaste' | 'mixed';
export type EntityId = string;
export type RegionId = 'niche' | 'villus' | 'basin' | 'distal';
export type Vec3 = [number, number, number];

export const REGION_IDS: readonly RegionId[] = ['niche', 'villus', 'basin', 'distal'];

export interface MachineState {
  id: EntityId;
  defId: string;
  region: RegionId;
  position: Vec3;
  yaw: number;
  integrity: number;
  maturation: number;
  paidCost: number;
  buffers: Record<string, number>;
  settings: Record<string, unknown>;
  colony?: { guild: string; vitality: number; population: number; dormant: boolean };
}

export interface LinkState {
  id: EntityId;
  source: EntityId;
  sourcePort: string;
  target: EntityId;
  targetPort: string;
  resource: ResourceId;
  waypoints: Vec3[];
  length: number;
  maxRate: number;
  paidCost: number;
}

export interface RegionState {
  id: RegionId;
  unlocked: boolean;
  hydration: number;
  nutrients: number;
  barrier: number;
  pressure: number;
  pathogen: number;
  recovery: number;
}

/** Quantities below this are rounding residue (spec §7.1). */
export const EPSILON = 1e-6;

/** Clamp tiny negative rounding residue to zero; reject substantial negatives / non-finite values. */
export function clampResidue(value: number, label = 'quantity'): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} is not finite: ${value}`);
  if (value < 0) {
    if (value > -EPSILON) return 0;
    throw new RangeError(`${label} is negative: ${value}`);
  }
  return value;
}
