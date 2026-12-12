/**
 * Neural Adaptations (spec §6.4): purchase with AP (validated, atomic), effects read through
 * `hasAdaptation`, and the one-time AP reset/refund before the finale. Pure; no Three.js / DOM.
 */
import { ADAPTATIONS, ADAPTATION_EFFECTS, ADAPTATION_RESET_STAGE, adaptationDef, type AdaptationId } from '../data/upgrades';
import { machineDef } from '../data/machines';
import type { MachineState } from './types';
import type { WorldState } from './WorldState';

export function hasAdaptation(state: Readonly<WorldState>, id: AdaptationId): boolean {
  return state.adaptations.includes(id);
}

/** Why an adaptation cannot be bought now, or null. */
export function purchaseProblem(state: Readonly<WorldState>, id: string): string | null {
  const def = adaptationDef(id);
  if (!def) return 'Unknown adaptation';
  if (state.adaptations.includes(id)) return `${def.name} is already part of you`;
  if (state.stage < def.stage) return `Locked: needs Stage ${def.stage} (${def.relates})`;
  if (state.adaptationPoints + 1e-9 < def.cost) return `Not enough Adaptation Points (${def.cost} needed, ${state.adaptationPoints} held)`;
  return null;
}

/** Storage capacity multiplier a machine should have now (Deep vacuoles). */
export function storageScale(state: Readonly<WorldState>, m: MachineState): number {
  if (!machineDef(m.defId).storage) return 1;
  return hasAdaptation(state, 'deepVacuoles') ? ADAPTATION_EFFECTS.deepVacuoles : 1;
}

/**
 * Apply the storage scale to every storage machine. When it shrinks (reset), a store holding more
 * than the smaller capacity keeps just enough room for what it holds — nothing is destroyed.
 */
export function applyStorageScale(state: WorldState): void {
  for (const m of Object.values(state.machines)) {
    const def = machineDef(m.defId);
    if (!def.storage) continue;
    let k = storageScale(state, m);
    for (const p of def.pools) k = Math.max(k, (m.buffers[p.id] ?? 0) / p.capacity);
    m.capScale = k;
  }
}

export function purchaseAdaptation(state: WorldState, id: string): string | null {
  const why = purchaseProblem(state, id);
  if (why) return why;
  const def = adaptationDef(id)!;
  state.adaptationPoints -= def.cost;
  state.adaptations.push(id);
  if (id === 'deepVacuoles') applyStorageScale(state);
  return null;
}

/** AP the one-time reset would refund now. */
export function resetRefund(state: Readonly<WorldState>): number {
  let t = 0;
  for (const id of state.adaptations) t += adaptationDef(id)?.cost ?? 0;
  return t;
}

export function resetProblem(state: Readonly<WorldState>): string | null {
  if (state.progress.apResetUsed) return 'The one-time reset has already been used';
  if (state.stage < ADAPTATION_RESET_STAGE) return `The reset opens before the final test (Stage ${ADAPTATION_RESET_STAGE})`;
  if (state.adaptations.length === 0) return 'Nothing to reset';
  return null;
}

/** One-time reset/refund (spec §6.4, §13.1 stage-6 respec): every AP spent comes back. */
export function resetAdaptations(state: WorldState): string | null {
  const why = resetProblem(state);
  if (why) return why;
  state.adaptationPoints += resetRefund(state);
  state.adaptations = [];
  state.progress.apResetUsed = true;
  applyStorageScale(state);
  return null;
}

export { ADAPTATIONS };
