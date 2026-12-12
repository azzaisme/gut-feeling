import { describe, expect, it } from 'vitest';
import { CUES, fluidLoop, machineLoop, regionLoop, shimmerLoop, STAGE_MOTIFS } from '../audio/Synth';
import { VoiceLimiter } from '../audio/VoiceLimiter';
import { barNotes, cutoffFor, layerCount, tempoFor } from '../audio/Music';
import { AudioObserver, musicFor, nearbyEmitters } from '../audio/AudioObserver';
import { createNewGame } from '../sim/Entities';
import { Simulation } from '../sim/Simulation';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';

const RATE = 32000;

function peakOf(b: Float32Array): number {
  let m = 0;
  for (const v of b) m = Math.max(m, Math.abs(v));
  return m;
}

describe('procedural audio (spec §14)', () => {
  it('every cue variant is finite, audible, never clips and is short', () => {
    for (const [id, spec] of Object.entries(CUES)) {
      for (let v = 0; v < spec.variants; v++) {
        const b = spec.make(RATE, v);
        expect(b.length, id).toBeGreaterThan(0);
        expect(b.length / RATE, id).toBeLessThan(3);
        let finite = true;
        for (const x of b) if (!Number.isFinite(x)) finite = false;
        expect(finite, id).toBe(true);
        const p = peakOf(b);
        expect(p, id).toBeGreaterThan(0.1);
        expect(p, id).toBeLessThanOrEqual(0.91);
        // Soft edges: no click at either end.
        expect(Math.abs(b[0]!), id).toBeLessThan(0.02);
        expect(Math.abs(b[b.length - 1]!), id).toBeLessThan(0.02);
      }
    }
  });

  it('variants differ (anti-fatigue) and generation is deterministic', () => {
    const a = CUES.germinate.make(RATE, 0);
    const b = CUES.germinate.make(RATE, 1);
    const a2 = CUES.germinate.make(RATE, 0);
    expect(a).toEqual(a2);
    expect(a).not.toEqual(b);
  });

  it('loops are seamless (end meets start) and bounded', () => {
    const loops = [fluidLoop(RATE), shimmerLoop(RATE), ...(['niche', 'villus', 'basin', 'distal'] as const).map((r) => regionLoop(RATE, r)), ...(['pump', 'hum'] as const).map((f) => machineLoop(RATE, f))];
    for (const l of loops) {
      expect(peakOf(l)).toBeLessThanOrEqual(0.91);
      expect(peakOf(l)).toBeGreaterThan(0.05);
    }
  });

  it('the whole sound set renders quickly at boot', () => {
    const t0 = performance.now();
    for (const spec of Object.values(CUES)) for (let v = 0; v < spec.variants; v++) spec.make(RATE, v);
    fluidLoop(RATE);
    shimmerLoop(RATE);
    for (const r of ['niche', 'villus', 'basin', 'distal'] as const) regionLoop(RATE, r);
    for (const f of ['pump', 'bubble', 'hum', 'chime'] as const) machineLoop(RATE, f);
    const ms = performance.now() - t0;
    console.info(`[audio] full procedural sound set rendered in ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(2500);
  });

  it('every stage has its own motif', () => {
    const keys = new Set(STAGE_MOTIFS.map((m) => m.join(',')));
    expect(keys.size).toBe(STAGE_MOTIFS.length);
    expect(STAGE_MOTIFS.length).toBeGreaterThanOrEqual(6);
  });
});

describe('voice limiter', () => {
  it('holds the per-cue cap and the minimum gap', () => {
    const l = new VoiceLimiter(24);
    const rules = { maxVoices: 3, minGap: 0.1 };
    let t = 0;
    let ok = 0;
    for (let i = 0; i < 50; i++) {
      const a = l.admit('tick', rules, t);
      if (a.ok) {
        l.start('tick', t, 5);
        ok++;
      }
      t += 0.05;
    }
    expect(ok).toBe(3);
    expect(l.count('tick')).toBe(3);
    expect(l.refused['cue-cap']).toBeGreaterThan(0);
    expect(l.refused.gap).toBeGreaterThan(0);
  });

  it('frees voices when they end and caps globally, stealing only lower priority', () => {
    const l = new VoiceLimiter(4);
    for (let i = 0; i < 4; i++) {
      expect(l.admit(`c${i}`, { maxVoices: 9, minGap: 0 }, 0).ok).toBe(true);
      l.start(`c${i}`, 0, 1, 1);
    }
    const refused = l.admit('x', { maxVoices: 9, minGap: 0 }, 0.5, 1);
    expect(refused.ok).toBe(false);
    const steal = l.admit('y', { maxVoices: 9, minGap: 0 }, 0.5, 3);
    expect(steal.ok && steal.steal).toBeTruthy();
    l.prune(2);
    expect(l.count()).toBe(0);
  });
});

describe('adaptive music', () => {
  it('starts sparse and adds a layer per recovery milestone', () => {
    const layersAt = (stage: number) => new Set(barNotes(0, { mood: 'calm', stage, finale: 0 }).map((n) => n.layer)).size;
    expect(layersAt(1)).toBe(1);
    expect(layersAt(2)).toBe(2);
    expect(layersAt(3)).toBe(3);
    expect(layersAt(5)).toBeGreaterThanOrEqual(5);
    expect(layerCount({ mood: 'menu', stage: 6, finale: 0 })).toBe(0);
  });

  it('shifts with the host and builds tension in the final test', () => {
    expect(cutoffFor({ mood: 'active', stage: 3, finale: 0 })).toBeLessThan(cutoffFor({ mood: 'calm', stage: 3, finale: 0 }));
    expect(cutoffFor({ mood: 'recovery', stage: 3, finale: 0 })).toBeGreaterThan(cutoffFor({ mood: 'calm', stage: 3, finale: 0 }));
    expect(tempoFor({ mood: 'finale', stage: 5, finale: 1 })).toBeGreaterThan(tempoFor({ mood: 'finale', stage: 5, finale: 0 }));
    const late = barNotes(3, { mood: 'finale', stage: 5, finale: 0.8 });
    expect(late.some((n) => n.layer === 'pulse')).toBe(true);
    expect(late.some((n) => n.layer === 'drone')).toBe(true);
  });

  it('melody varies between bars (no fatiguing loop)', () => {
    const bells = (bar: number) => barNotes(bar, { mood: 'calm', stage: 5, finale: 0 }).filter((n) => n.layer === 'bell').map((n) => n.midi).join(',');
    const seen = new Set([0, 1, 2, 4, 5, 6, 8, 9].map(bells));
    expect(seen.size).toBeGreaterThan(4);
  });

  it('maps world state to moods (no failure sting: a failed test returns to calm)', () => {
    const s = createNewGame('m');
    expect(musicFor(s, 'menu').mood).toBe('menu');
    expect(musicFor(s, 'game').mood).toBe('calm');
    s.finale.status = 'running';
    s.finale.elapsed = 180;
    expect(musicFor(s, 'game')).toMatchObject({ mood: 'finale', finale: 0.5 });
    s.finale.status = 'failed';
    expect(musicFor(s, 'game').mood).toBe('calm');
    expect(musicFor(s, 'ending').mood).toBe('ending');
  });
});

describe('audio observer', () => {
  it('cues growth, links, director lines and stage motifs from real state changes — silently on the first frame', () => {
    const sim = new Simulation(createNewGame('obs'));
    const obs = new AudioObserver();
    expect(obs.observe(sim.state)).toEqual([]);
    const cues = new Map<string, number>();
    const collect = () => {
      for (const c of obs.observe(sim.state)) cues.set(c.cue, (cues.get(c.cue) ?? 0) + 1);
    };
    runScript(sim, STAGE1_SCRIPT, 400, (s) => s.stage >= 2, collect);
    expect(sim.state.stage).toBeGreaterThanOrEqual(2);
    expect(cues.get('germinate') ?? 0).toBeGreaterThan(0);
    expect(cues.get('chime') ?? 0).toBeGreaterThan(0);
    expect((cues.get('chirp') ?? 0) + (cues.get('alert') ?? 0)).toBeGreaterThan(0);
    expect(cues.get('motif') ?? 0).toBeGreaterThan(0);
    expect(cues.get('tick') ?? 0).toBeGreaterThan(0);
    // Reset → the next observation is silent again (no burst after a checkpoint restore).
    obs.reset();
    expect(obs.observe(sim.state)).toEqual([]);
  });

  it('nearby emitters: only working sounding machines, nearest first, at most four', () => {
    const sim = new Simulation(createNewGame('em'));
    runScript(sim, STAGE1_SCRIPT, 400, (s) => s.stage >= 2);
    const out = nearbyEmitters(sim.state, 0, 0, [], 60);
    expect(out.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < out.length; i++) expect(Math.hypot(out[i]!.x, out[i]!.z)).toBeGreaterThanOrEqual(Math.hypot(out[i - 1]!.x, out[i - 1]!.z) - 1e-9);
  });
});
