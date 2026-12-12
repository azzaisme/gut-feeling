/**
 * Turns canonical simulation changes into sound cues (spec §14). Runs at simulation rate (only
 * when the tick changed), diffing a tiny snapshot — it never reads views or the DOM, and it never
 * influences the simulation. Pure: unit-testable without Web Audio.
 */
import { DIRECTOR_LINES } from '../data/dialogue';
import { MACHINES } from '../data/machines';
import type { WorldState } from '../sim/WorldState';
import type { Mood, MusicInput } from './Music';
import type { CueId } from './Synth';
import type { Emitter, MachineFamily, RegionKey } from './AudioDirector';

export interface CueEvent {
  cue: CueId;
  pos?: { x: number; y: number; z: number };
  variant?: number;
  gain?: number;
}

interface Snapshot {
  tick: number;
  machines: Map<string, { mature: boolean; passing: boolean; charged: boolean; harvested: number; x: number; y: number; z: number }>;
  links: Set<string>;
  orders: Map<string, string>;
  patches: Map<string, { x: number; y: number; z: number }>;
  seq: number;
  stage: number;
}

const FAMILY: Record<string, MachineFamily> = {
  collector: 'pump',
  digester: 'pump',
  distributor: 'pump',
  splitter: 'pump',
  merger: 'pump',
  fermenter: 'bubble',
  gasVent: 'bubble',
  reliefOutlet: 'bubble',
  enzymeGland: 'hum',
  waterRecycler: 'hum',
  absorptionNode: 'hum',
  nutrientMixer: 'hum',
  mucusGland: 'hum',
  regulator: 'chime',
  adaptiveRegulator: 'chime',
  immuneBeacon: 'chime',
};

/** The loop family a machine definition sounds like (undefined = silent: colonies, storage, relays). */
export function machineFamily(defId: string): MachineFamily | undefined {
  return FAMILY[defId];
}

export class AudioObserver {
  private snap: Snapshot | null = null;

  /** Forget the previous state (new session / checkpoint restore): no burst of cues. */
  reset(): void {
    this.snap = null;
  }

  /** Cues for what changed since the last call (empty on the first call after a reset). */
  observe(s: Readonly<WorldState>): CueEvent[] {
    const prev = this.snap;
    if (prev && prev.tick === s.tick) return [];
    const next: Snapshot = { tick: s.tick, machines: new Map(), links: new Set(Object.keys(s.links)), orders: new Map(), patches: new Map(), seq: s.director.seq, stage: s.stage };
    const out: CueEvent[] = [];
    for (const m of Object.values(s.machines)) {
      const pos = { x: m.position[0], y: m.position[1] + 0.8, z: m.position[2] };
      const rec = { mature: m.maturation >= 1, passing: m.passing, charged: (m.beacon?.charge ?? 0) >= 100, harvested: m.colony?.harvested ?? 0, ...pos };
      next.machines.set(m.id, rec);
      if (!prev) continue;
      const was = prev.machines.get(m.id);
      if (!was) {
        if (!m.gifted && !m.fixed) out.push({ cue: 'germinate', pos });
        continue;
      }
      if (!was.mature && rec.mature) out.push({ cue: 'tick', pos, variant: 2, gain: 1.4 });
      if (MACHINES[m.defId]?.valve && was.passing !== rec.passing) out.push({ cue: 'valve', pos, variant: rec.passing ? 0 : 1 });
      if (!was.charged && rec.charged) out.push({ cue: 'beaconCharge', pos });
      // A nutrient tick each time a colony banks another whole unit of Biomass (rate-limited by
      // the limiter's minimum gap and spatial distance, so many colonies never chatter).
      if (Math.floor(rec.harvested) > Math.floor(was.harvested)) out.push({ cue: 'tick', pos });
    }
    for (const o of s.immune.orders) {
      next.orders.set(o.id, o.phase);
      if (!prev) continue;
      const was = prev.orders.get(o.id);
      const beacon = o.beacon ? s.machines[o.beacon] : undefined;
      const patch = s.patches.find((p) => p.id === o.patch);
      if (!was) out.push({ cue: 'dispatch', ...(beacon ? { pos: { x: beacon.position[0], y: beacon.position[1] + 2, z: beacon.position[2] } } : {}) });
      else if (was !== 'suppress' && o.phase === 'suppress' && patch) out.push({ cue: 'engulf', pos: { x: patch.position[0], y: patch.position[1] + 0.5, z: patch.position[2] } });
    }
    for (const p of s.patches) next.patches.set(p.id, { x: p.position[0], y: p.position[1] + 0.5, z: p.position[2] });
    if (prev) {
      for (const [id, m] of prev.machines) if (!next.machines.has(id)) out.push({ cue: 'demolish', pos: { x: m.x, y: m.y, z: m.z } });
      let newLinks = 0;
      for (const id of next.links) {
        if (!prev.links.has(id) && !s.links[id]?.gifted) newLinks++;
      }
      if (newLinks > 0) {
        out.push({ cue: 'stretch' });
        out.push({ cue: 'chime' });
      }
      for (const [id, pos] of prev.patches) if (!next.patches.has(id)) out.push({ cue: 'healed', pos });
      if (s.director.seq > prev.seq) {
        const last = s.director.messages[s.director.messages.length - 1];
        const kind = last ? DIRECTOR_LINES[last.id]?.kind : undefined;
        out.push({ cue: kind === 'alert' || kind === 'urgent' ? 'alert' : 'chirp', variant: last ? last.seq % 6 : 0 });
      }
      if (s.stage > prev.stage) out.push({ cue: 'motif', variant: Math.max(0, s.stage - 2) });
    }
    this.snap = next;
    return out;
  }
}

/** Music state from the world: stage layers, host forecast/active/recovery, final-test tension. */
export function musicFor(s: Readonly<WorldState> | null, scene: 'menu' | 'game' | 'paused' | 'ending' | 'results'): MusicInput {
  if (!s || scene === 'menu') return { mood: 'menu', stage: 1, finale: 0 };
  if (scene === 'ending') return { mood: 'ending', stage: 6, finale: 1 };
  const f = s.finale;
  if (f.status === 'forecast') return { mood: 'finale', stage: s.stage, finale: 0 };
  if (f.status === 'running') return { mood: 'finale', stage: s.stage, finale: Math.min(1, f.elapsed / 360) };
  if (f.status === 'won') return { mood: 'recovery', stage: 6, finale: 0 };
  const e = s.host.event;
  let mood: Mood = 'calm';
  if (e) mood = e.phase === 'forecast' ? 'forecast' : e.phase === 'active' ? 'active' : 'recovery';
  return { mood, stage: s.stage, finale: 0 };
}

/** Regions' recovery for the ambient layers. */
export function recoveryOf(s: Readonly<WorldState> | null): Record<RegionKey, number> {
  if (!s) return { niche: 20, villus: 20, basin: 20, distal: 20 };
  return { niche: s.regions.niche.recovery, villus: s.regions.villus.recovery, basin: s.regions.basin.recovery, distal: s.regions.distal.recovery };
}

/**
 * The nearest working machines that make a sound (≤ 18 m), nearest first. Reused output array;
 * allocation is a few small objects at 4 Hz.
 */
export function nearbyEmitters(s: Readonly<WorldState>, x: number, z: number, out: Emitter[], radius = 18): Emitter[] {
  out.length = 0;
  for (const m of Object.values(s.machines)) {
    if (m.maturation < 1 || m.status.code !== 'working') continue;
    const family = FAMILY[m.defId];
    if (!family) continue;
    const d = Math.hypot(m.position[0] - x, m.position[2] - z);
    if (d > radius) continue;
    out.push({ id: m.id, family, x: m.position[0], y: m.position[1] + 0.6, z: m.position[2], level: Math.max(0.25, Math.min(1, m.activity)) });
  }
  out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  if (out.length > 4) out.length = 4;
  return out;
}
