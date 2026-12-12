/**
 * Event modifiers (spec §8.2): derived from the active event every tick, never stored, so they
 * restore exactly when the event leaves its active phase. Pure; no Three.js / DOM.
 */
import { EVENTS } from '../data/events';
import { PERISTALTIC_BANDS, type PeristalticBand } from '../data/world';
import type { LinkState, Vec3 } from './types';
import type { WorldState } from './WorldState';
import { currentPhase } from './Finale';

export interface ActiveModifiers {
  quietFood: number;
  quietWater: number;
  pathogenGrowth: number;
  /** Host pressure modifier, G per second. */
  pressure: number;
  /** Throttle for links inside `band` (1 = none). */
  linkThrottle: number;
  /** Hydration modifier, H per second (Dry afternoon −0.15). */
  hydration: number;
  /** Colony feed demand multiplier (Stress signal ×1.10). */
  demand: number;
  band: PeristalticBand | null;
}

export const NEUTRAL_MODIFIERS: Readonly<ActiveModifiers> = Object.freeze({ quietFood: 1, quietWater: 1, pathogenGrowth: 1, pressure: 0, linkThrottle: 1, hydration: 0, demand: 1, band: null });

/** Modifiers in force this tick (only during an event's active phase). */
export function activeModifiers(state: Readonly<WorldState>): ActiveModifiers {
  // Final test (spec §11.1): the running phase's exact modifiers; the scheduler is suspended.
  const ph = currentPhase(state);
  if (ph) {
    const d = ph.def;
    return { quietFood: d.quietFood, quietWater: d.quietWater, pathogenGrowth: d.pathogenGrowth, pressure: d.pressure, linkThrottle: 1, hydration: d.hydration, demand: d.demand, band: null };
  }
  const ev = state.host.event;
  if (!ev || ev.phase !== 'active') return { ...NEUTRAL_MODIFIERS };
  const m = EVENTS[ev.id]?.modifiers;
  if (!m) return { ...NEUTRAL_MODIFIERS };
  const band = m.linkThrottle !== undefined ? PERISTALTIC_BANDS.find((b) => b.id === ev.target) ?? null : null;
  return {
    quietFood: m.quietFood ?? 1,
    quietWater: m.quietWater ?? 1,
    pathogenGrowth: m.pathogenGrowth ?? 1,
    pressure: m.pressure ?? 0,
    linkThrottle: band ? m.linkThrottle ?? 1 : 1,
    hydration: m.hydration ?? 0,
    demand: m.demand ?? 1,
    band,
  };
}

export function pointInBand(b: PeristalticBand, p: Vec3): boolean {
  return p[0] >= b.minX && p[0] <= b.maxX && p[2] >= b.minZ && p[2] <= b.maxZ;
}

/** A link is in the marked band when any point of its route lies inside it. */
export function linkInBand(b: PeristalticBand, link: LinkState, route: readonly Vec3[]): boolean {
  if (route.length === 0) return false;
  for (const p of route) if (pointInBand(b, p)) return true;
  // Also test the midpoints of segments (a straight link can cross a band between its ends).
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const c = route[i]!;
    if (pointInBand(b, [(a[0] + c[0]) / 2, 0, (a[2] + c[2]) / 2])) return true;
  }
  void link;
  return false;
}
