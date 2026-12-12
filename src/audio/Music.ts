/**
 * Adaptive generative score (spec §14): pure sequencing — which notes each layer plays in a bar —
 * so it is testable headless; the AudioDirector renders the notes with a few short-lived
 * oscillators (a handful of nodes per second).
 *
 * - Begins sparse and warm (a soft pad in G major) and adds melodic layers at recovery milestones
 *   (stages): bass pulse, arpeggio, bell melody, high counter-line.
 * - Shifts subtly with the host: a forecast suspends the harmony, an active event darkens the
 *   progression and filter, recovery lifts it.
 * - The final test builds tension through pulse density and a rising drone; the ending resolves
 *   warmly to the tonic. There is no failure sting: a failed test just returns to calm.
 * - Anti-fatigue: the melody is a seeded random walk with rests, and the progression varies.
 */
import { noiseSource } from './Synth';

export type Mood = 'menu' | 'calm' | 'forecast' | 'active' | 'recovery' | 'finale' | 'ending';

export interface MusicInput {
  mood: Mood;
  /** Highest stage reached (1–6): one melodic layer joins per milestone. */
  stage: number;
  /** Final test progress 0–1 (tension build). */
  finale: number;
}

export interface NoteEvent {
  layer: 'pad' | 'bass' | 'arp' | 'bell' | 'high' | 'drone' | 'pulse';
  /** Beat offset inside the bar (0–4). */
  at: number;
  /** MIDI note number. */
  midi: number;
  /** Seconds. */
  dur: number;
  vel: number;
}

/** Chord roots (MIDI, G major) and qualities per mood: [root, third, fifth, colour]. */
const PROGRESSIONS: Record<Mood, readonly (readonly number[])[]> = {
  menu: [
    [55, 59, 62, 69],
    [52, 55, 59, 66],
    [48, 52, 55, 62],
    [50, 55, 57, 62],
  ],
  calm: [
    [55, 59, 62, 66],
    [52, 55, 59, 62],
    [48, 52, 55, 59],
    [50, 54, 57, 64],
  ],
  forecast: [
    [55, 60, 62, 67], // Gsus4
    [48, 52, 55, 62],
    [45, 48, 52, 59],
    [50, 55, 57, 60], // Dsus4
  ],
  active: [
    [52, 55, 59, 62],
    [48, 52, 55, 59],
    [55, 59, 62, 66],
    [50, 54, 57, 60],
  ],
  recovery: [
    [55, 59, 62, 69],
    [50, 54, 57, 64],
    [52, 55, 59, 66],
    [48, 52, 55, 64],
  ],
  finale: [
    [52, 55, 59, 62],
    [48, 52, 55, 62],
    [50, 54, 57, 60],
    [50, 55, 57, 62],
  ],
  ending: [
    [48, 52, 55, 64],
    [50, 54, 57, 66],
    [55, 59, 62, 71],
    [55, 59, 62, 67],
  ],
};

/** G major pentatonic, two octaves from G4. */
const PENTA = [67, 69, 71, 74, 76, 79, 81, 83, 86, 88];

export function tempoFor(input: MusicInput): number {
  switch (input.mood) {
    case 'menu':
      return 60;
    case 'active':
      return 70;
    case 'finale':
      return 68 + Math.round(input.finale * 14);
    case 'ending':
      return 58;
    default:
      return 64;
  }
}

/** Number of layers above the pad (0–4) for a stage; the finale and ending use all of them. */
export function layerCount(input: MusicInput): number {
  if (input.mood === 'ending' || input.mood === 'finale') return 4;
  if (input.mood === 'menu') return 0;
  return Math.max(0, Math.min(4, input.stage - 1));
}

/** Low-pass cutoff of the music bus per mood (darker during active events). */
export function cutoffFor(input: MusicInput): number {
  switch (input.mood) {
    case 'active':
      return 1300;
    case 'forecast':
      return 1900;
    case 'finale':
      return 1500 + input.finale * 2200;
    case 'recovery':
    case 'ending':
      return 4200;
    case 'menu':
      return 1800;
    default:
      return 2600;
  }
}

export function midiToHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/** The notes of bar `bar` (deterministic for a given seed). */
export function barNotes(bar: number, input: MusicInput, seed = 7): NoteEvent[] {
  const prog = PROGRESSIONS[input.mood];
  const chord = prog[bar % prog.length]!;
  const out: NoteEvent[] = [];
  const layers = layerCount(input);
  const rnd = noiseSource(seed * 7919 + bar * 104729 + input.mood.length);
  const r01 = () => rnd() * 0.5 + 0.5;
  const beat = 60 / tempoFor(input);
  const barSec = beat * 4;
  // Pad: the chord, voiced with a gentle inversion that varies per cycle.
  const inv = Math.floor(bar / prog.length) % 3;
  chord.forEach((n, i) => {
    const midi = i < inv ? n + 12 : n;
    out.push({ layer: 'pad', at: 0, midi, dur: barSec * 1.15, vel: i === 3 ? 0.5 : 0.7 });
  });
  if (input.mood === 'menu') {
    // Sparse: one high bell every other bar.
    if (bar % 2 === 1) out.push({ layer: 'bell', at: 1 + Math.floor(r01() * 2), midi: PENTA[2 + Math.floor(r01() * 4)]!, dur: 2.5, vel: 0.45 });
    return out;
  }
  if (layers >= 1) {
    // Bass pulse (heartbeat-like): root on 1 and 3, softer on the off-beat when tense.
    out.push({ layer: 'bass', at: 0, midi: chord[0]! - 12, dur: beat * 1.6, vel: 0.8 });
    out.push({ layer: 'bass', at: 2, midi: chord[0]! - 12, dur: beat * 1.4, vel: 0.6 });
  }
  if (layers >= 2) {
    // Arpeggio: chord tones in eighths, density follows the mood.
    const steps = input.mood === 'finale' ? 8 : input.mood === 'active' ? 6 : 4;
    for (let i = 0; i < steps; i++) {
      const n = chord[(i + (bar % 2)) % chord.length]! + 12;
      out.push({ layer: 'arp', at: (i * 4) / steps, midi: n, dur: beat * 0.9, vel: 0.35 + 0.15 * (i % 2 === 0 ? 1 : 0) });
    }
  }
  if (layers >= 3) {
    // Bell melody: a seeded walk over the pentatonic with rests (phrase every bar, sometimes silent).
    if (bar % 4 !== 3 || input.mood === 'ending') {
      let idx = Math.floor(r01() * 5) + 1;
      const count = 2 + Math.floor(r01() * 2);
      for (let i = 0; i < count; i++) {
        idx = Math.max(0, Math.min(PENTA.length - 1, idx + (r01() < 0.5 ? -1 : 1) * (1 + Math.floor(r01() * 2))));
        out.push({ layer: 'bell', at: i * (4 / count) + (r01() < 0.3 ? 0.5 : 0), midi: PENTA[idx]!, dur: 1.8, vel: 0.5 });
      }
    }
  }
  if (layers >= 4) {
    // High counter-line: long soft notes on the chord colour.
    out.push({ layer: 'high', at: 0.5, midi: chord[3]! + 24, dur: barSec * 0.8, vel: 0.25 });
  }
  if (input.mood === 'finale') {
    // Tension: a drone rising a step per phase and a pulse on every beat late in the test.
    const phase = Math.min(3, Math.floor(input.finale * 4));
    out.push({ layer: 'drone', at: 0, midi: 43 + [0, 2, 3, 5][phase]!, dur: barSec * 1.05, vel: 0.35 + input.finale * 0.3 });
    if (input.finale > 0.5) for (let b = 0; b < 4; b++) out.push({ layer: 'pulse', at: b, midi: 31, dur: 0.3, vel: 0.5 });
  }
  return out;
}
