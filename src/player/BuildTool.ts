/**
 * Build tool (spec §5 Build interaction): living ghost on a valid surface, 0.5 m snap, R rotates
 * 45°, the same validation code as the PlaceMachine command, left click germinates.
 */
import { ECONOMY } from '../data/balance';
import { machineDef } from '../data/machines';
import { GAS_POCKETS, INFLOW_SITES } from '../data/world';
import { validatePlacement } from '../sim/Placement';
import type { Vec3 } from '../sim/types';
import type { WorldState } from '../sim/WorldState';

export interface BuildPreview {
  defId: string;
  position: Vec3;
  yaw: number;
  ok: boolean;
  reason: string;
}

export function snap(v: number): number {
  return Math.round(v / ECONOMY.snap) * ECONOMY.snap;
}

export class BuildTool {
  defId: string | null = null;
  yaw = 0;

  select(defId: string | null): void {
    this.defId = defId;
  }

  rotate(): void {
    this.yaw = (this.yaw + ECONOMY.rotationStep) % (Math.PI * 2);
    // Keep exact multiples of 45° so validation's step check never sees float drift.
    this.yaw = Math.round(this.yaw / ECONOMY.rotationStep) * ECONOMY.rotationStep;
  }

  /** Ghost placement for an aim point on a surface (or null when aiming at nothing in reach). */
  preview(state: Readonly<WorldState>, point: Vec3 | null): BuildPreview | null {
    if (!this.defId) return null;
    if (!point) return null;
    const def = machineDef(this.defId);
    let pos: Vec3 = [snap(point[0]), point[1], snap(point[2])];
    if (def.placement === 'inflow') {
      // Collectors snap onto the nearest host inflow socket.
      for (const s of INFLOW_SITES) {
        if (Math.hypot(s.position[0] - point[0], s.position[2] - point[2]) < 3) pos = [s.position[0], s.position[1], s.position[2]];
      }
    } else if (def.placement === 'pocket') {
      // Gas vents snap onto the nearest bubble pool.
      for (const p of GAS_POCKETS) {
        if (Math.hypot(p.position[0] - point[0], p.position[2] - point[2]) < 3) pos = [p.position[0], p.position[1], p.position[2]];
      }
    }
    // Snap the surface height to the pad / floor level the point lies on.
    if (Math.abs(pos[1] - Math.round(pos[1] * 10) / 10) < 0.06) pos[1] = Math.round(pos[1] * 10) / 10;
    const v = validatePlacement(state as WorldState, this.defId, pos, this.yaw);
    return { defId: this.defId, position: v.ok ? [pos[0], v.y, pos[2]] : pos, yaw: this.yaw, ok: v.ok, reason: v.ok ? `Grow ${def.name} — ${def.cost} Biomass` : v.reason };
  }
}
