/**
 * Procedural sound synthesis (spec §14): every one-shot and loop in the game is generated here at
 * boot as plain PCM in a Float32Array — original, no sample files, no external requests. Pure
 * functions (no Web Audio import) so they are unit-testable headless; the AudioDirector copies the
 * results into AudioBuffers once.
 *
 * Sound palette: biological but musical — soft bubble plops, warm glassy ticks, airy membrane
 * stretches, gentle rhythmic machinery. Nothing harsh: every voice has a soft attack/decay and the
 * loudest peak is normalised to ≤ 0.9.
 */

export type Pcm = Float32Array;

/** Deterministic noise (mulberry32) so buffers are identical between runs and testable. */
export function noiseSource(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

const TAU = Math.PI * 2;

function alloc(seconds: number, rate: number): Pcm {
  return new Float32Array(Math.max(1, Math.round(seconds * rate)));
}

/** Attack/decay envelope value at time t (seconds). */
function env(t: number, attack: number, decay: number): number {
  if (t < 0) return 0;
  if (t < attack) return t / attack;
  return Math.exp(-(t - attack) / decay);
}

/** Normalise to a peak of `peak` and fade the last few ms to avoid clicks. */
export function finish(buf: Pcm, peak = 0.85, rate = 44100): Pcm {
  let max = 0;
  for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]!));
  const k = max > 1e-9 ? peak / max : 0;
  const fade = Math.min(buf.length, Math.round(0.006 * rate));
  for (let i = 0; i < buf.length; i++) {
    let g = k;
    if (i < fade) g *= i / fade;
    if (i >= buf.length - fade) g *= (buf.length - 1 - i) / fade;
    buf[i] = buf[i]! * g;
  }
  return buf;
}

/** One-pole low-pass in place (cheap smoothing for noise colour). */
function lowpass(buf: Pcm, cutoff: number, rate: number): Pcm {
  const a = 1 - Math.exp((-TAU * cutoff) / rate);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += a * (buf[i]! - y);
    buf[i] = y;
  }
  return buf;
}

/** Glassy bell: fundamental plus inharmonic partials with fast-decaying highs. */
function bell(buf: Pcm, rate: number, start: number, freq: number, amp: number, decay: number): void {
  const s0 = Math.round(start * rate);
  // Each partial is a recursive (rotation) sine with a multiplicative decay, computed only while
  // audible (≈ 7 time constants): no per-sample sin/exp calls.
  const attackN = Math.max(1, Math.round(0.004 * rate));
  for (const [mul, a, d] of BELL_PARTIALS) {
    const f = freq * mul;
    if (f >= rate * 0.45) continue;
    const w = (TAU * f) / rate;
    const c = Math.cos(w);
    const sn = Math.sin(w);
    let x = 0;
    let y = 1; // (sin, cos) state
    const k = Math.exp(-1 / (decay * d * rate));
    let g = a * amp;
    const end = Math.min(buf.length, s0 + Math.ceil(decay * d * 7 * rate));
    for (let i = s0; i < end; i++) {
      const n = i - s0;
      buf[i] = buf[i]! + x * g * (n < attackN ? n / attackN : 1);
      const nx = x * c + y * sn;
      y = y * c - x * sn;
      x = nx;
      g *= k;
    }
  }
}

const BELL_PARTIALS: readonly (readonly [number, number, number])[] = [
  [1, 1, 1],
  [2.01, 0.35, 0.55],
  [2.76, 0.18, 0.35],
  [4.07, 0.08, 0.2],
];

/** Soft plucked/sine note with a gentle body (used for motifs and the neural chirps). */
function tone(buf: Pcm, rate: number, start: number, f0: number, f1: number, dur: number, amp: number, attack = 0.01): void {
  const s0 = Math.round(start * rate);
  const n = Math.round(dur * rate);
  let ph = 0;
  for (let i = 0; i < n && s0 + i < buf.length; i++) {
    const t = i / rate;
    const k = i / Math.max(1, n - 1);
    const f = f0 * Math.pow(f1 / f0, k);
    ph += (TAU * f) / rate;
    const e = Math.min(1, t / attack) * Math.sin(Math.PI * Math.min(1, k * 1.02)) ** 0.6;
    buf[s0 + i] = buf[s0 + i]! + (Math.sin(ph) + 0.18 * Math.sin(2 * ph)) * e * amp;
  }
}

export interface CueSpec {
  /** Generator for variant `v` at `rate`. */
  make(rate: number, v: number): Pcm;
  variants: number;
  /** Max simultaneous voices of this cue (spec §14 "limit concurrent identical voices"). */
  maxVoices: number;
  /** Minimum seconds between two starts of this cue (anti-fatigue). */
  minGap: number;
  bus: 'sfx' | 'neural' | 'ambient' | 'music';
  gain: number;
}

// ------------------------------------------------------------------ one-shots

/** Germination: a soft rising swell with bubbly grain — something growing. */
export function germinate(rate: number, v: number): Pcm {
  const dur = 0.9;
  const b = alloc(dur, rate);
  const rnd = noiseSource(101 + v);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    const k = t / dur;
    const f = 180 + 260 * k * k + v * 15;
    ph += (TAU * f) / rate;
    const swell = Math.sin(Math.PI * k) ** 1.5;
    const grain = rnd() * (0.35 + 0.65 * Math.max(0, Math.sin(t * 38 + v)));
    b[i] = (Math.sin(ph) * 0.6 + Math.sin(ph * 1.5) * 0.18) * swell + grain * swell * 0.12;
  }
  lowpass(b, 2400, rate);
  return finish(b, 0.7, rate);
}

/** First-connection chime: three warm glassy bell notes rising (spec §12.3 "soft growth chime"). */
export function chime(rate: number, v: number): Pcm {
  const b = alloc(1.6, rate);
  const roots = [523.25, 587.33, 659.25];
  const r = roots[v % roots.length]!;
  bell(b, rate, 0, r, 0.5, 0.55);
  bell(b, rate, 0.11, r * 1.25, 0.42, 0.55);
  bell(b, rate, 0.22, r * 1.5, 0.38, 0.75);
  return finish(b, 0.75, rate);
}

/** Warm glassy nutrient tick (biomass motes, flow arrivals). */
export function tick(rate: number, v: number): Pcm {
  const b = alloc(0.16, rate);
  const f = [1318.5, 1480, 1568, 1760][v % 4]!;
  bell(b, rate, 0, f, 1, 0.045);
  return finish(b, 0.5, rate);
}

/** Bubble plop: a short sine with an upward pitch blip and a soft thump. */
export function plop(rate: number, v: number): Pcm {
  const b = alloc(0.22, rate);
  let ph = 0;
  const base = 260 + v * 70;
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    const f = base * (1 + 2.4 * t * 10 * Math.exp(-t * 24));
    ph += (TAU * f) / rate;
    b[i] = Math.sin(ph) * env(t, 0.004, 0.045);
  }
  return finish(b, 0.6, rate);
}

/** Membrane stretch: airy band-limited noise with a gliding resonance. */
export function stretch(rate: number, v: number): Pcm {
  const dur = 0.55;
  const b = alloc(dur, rate);
  const rnd = noiseSource(303 + v);
  // Two-pole resonator swept upward on noise.
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    const k = t / dur;
    const f = 500 + 900 * k + v * 60;
    const r = 0.985;
    const c = 2 * r * Math.cos((TAU * f) / rate);
    const y = rnd() * 0.08 + c * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    b[i] = y * Math.sin(Math.PI * k) ** 1.2;
  }
  return finish(b, 0.5, rate);
}

/** Valve: a soft muscular squish + low thunk (no metal). v even = open, odd = close. */
export function valve(rate: number, v: number): Pcm {
  const b = alloc(0.3, rate);
  const rnd = noiseSource(404 + v);
  const open = v % 2 === 0;
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    const f = open ? 110 + 140 * t : 190 - 150 * t;
    ph += (TAU * f) / rate;
    b[i] = Math.sin(ph) * env(t, 0.008, 0.07) + rnd() * env(t, 0.002, 0.03) * 0.25;
  }
  lowpass(b, 1400, rate);
  return finish(b, 0.6, rate);
}

/** Beacon charged: a rising shimmer of three bell notes over an airy swell. */
export function beaconCharge(rate: number, v: number): Pcm {
  const b = alloc(1.4, rate);
  const r = 659.25 + v * 0;
  bell(b, rate, 0, r, 0.3, 0.5);
  bell(b, rate, 0.16, r * 1.335, 0.3, 0.5);
  bell(b, rate, 0.32, r * 2, 0.34, 0.7);
  const rnd = noiseSource(505);
  const air = alloc(1.4, rate);
  for (let i = 0; i < air.length; i++) {
    const t = i / rate;
    air[i] = rnd() * Math.sin(Math.PI * Math.min(1, t / 1.2)) * 0.12;
  }
  lowpass(air, 3000, rate);
  for (let i = 0; i < b.length; i++) b[i] = b[i]! + air[i]!;
  return finish(b, 0.65, rate);
}

/** Beacon dispatch: a soft whoosh into a low bell (white blood cells on their way). */
export function dispatch(rate: number, _v: number): Pcm {
  const b = alloc(1.2, rate);
  const rnd = noiseSource(606);
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    b[i] = rnd() * Math.sin(Math.PI * Math.min(1, t / 0.6)) * (t < 0.6 ? 1 : 0) * 0.5;
  }
  lowpass(b, 1800, rate);
  bell(b, rate, 0.45, 392, 0.5, 0.6);
  bell(b, rate, 0.55, 587.33, 0.3, 0.5);
  return finish(b, 0.65, rate);
}

/** Engulf: a soft squishy gloop (wobbling low sine) and a tiny non-gory sparkle. */
export function engulf(rate: number, v: number): Pcm {
  const b = alloc(0.55, rate);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    const f = 140 + 60 * Math.sin(t * 34 + v) * Math.exp(-t * 5) + v * 12;
    ph += (TAU * f) / rate;
    b[i] = Math.sin(ph) * env(t, 0.02, 0.16);
  }
  bell(b, rate, 0.12, 1046.5 + v * 120, 0.12, 0.12);
  return finish(b, 0.6, rate);
}

/** Pathogen patch cleared: a warm two-note confirmation (fade-to-healthy pulse). */
export function healed(rate: number, v: number): Pcm {
  const b = alloc(1.2, rate);
  const r = [392, 440][v % 2]!;
  bell(b, rate, 0, r, 0.45, 0.6);
  bell(b, rate, 0.14, r * 1.5, 0.4, 0.8);
  return finish(b, 0.6, rate);
}

/** UI click: tiny soft wooden-ish tick. */
export function uiClick(rate: number, v: number): Pcm {
  const b = alloc(0.06, rate);
  let ph = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    ph += (TAU * (900 + v * 140)) / rate;
    b[i] = Math.sin(ph) * env(t, 0.001, 0.012);
  }
  return finish(b, 0.35, rate);
}

/** Build invalid: a gentle low descending two-note "mm-mm" (never a harsh buzzer). */
export function invalid(rate: number, _v: number): Pcm {
  const b = alloc(0.38, rate);
  tone(b, rate, 0, 311, 300, 0.15, 0.6, 0.008);
  tone(b, rate, 0.16, 247, 233, 0.2, 0.6, 0.008);
  lowpass(b, 1200, rate);
  return finish(b, 0.45, rate);
}

/** Demolish: a soft deflating sigh (noise falling through a low-pass). */
export function demolish(rate: number, v: number): Pcm {
  const dur = 0.7;
  const b = alloc(dur, rate);
  const rnd = noiseSource(707 + v);
  let y = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    const k = t / dur;
    const cutoff = 1600 * (1 - k) + 120;
    const a = 1 - Math.exp((-TAU * cutoff) / rate);
    y += a * (rnd() - y);
    b[i] = y * env(t, 0.03, 0.25);
  }
  return finish(b, 0.55, rate);
}

/**
 * Neural chirps (optional nonverbal voice of the director, spec §14): 3–5 quick formant-ish
 * glides like a soft curious creature — never words, never a beep.
 */
export function chirp(rate: number, v: number): Pcm {
  const rnd = noiseSource(808 + v * 13);
  const n = 3 + (v % 3);
  const b = alloc(0.12 * n + 0.25, rate);
  let t = 0;
  for (let i = 0; i < n; i++) {
    const f0 = 520 + (rnd() * 0.5 + 0.5) * 360;
    const f1 = f0 * (1 + rnd() * 0.35);
    const d = 0.07 + (rnd() * 0.5 + 0.5) * 0.06;
    tone(b, rate, t, f0, f1, d, 0.5, 0.012);
    t += d + 0.02;
  }
  lowpass(b, 2600, rate);
  return finish(b, 0.4, rate);
}

/** A mild alert (critical warnings are always visual too, spec §14): two soft low bells. */
export function alert(rate: number, _v: number): Pcm {
  const b = alloc(1.0, rate);
  bell(b, rate, 0, 293.66, 0.5, 0.45);
  bell(b, rate, 0.22, 261.63, 0.5, 0.55);
  return finish(b, 0.5, rate);
}

// ------------------------------------------------------------------ loops

/**
 * A seamless loop: render `seconds + xf` of material and cross-fade the tail into the head, so
 * the loop point is inaudible.
 */
function seamless(seconds: number, rate: number, xf: number, gen: (i: number, t: number) => number): Pcm {
  const n = Math.round(seconds * rate);
  const x = Math.round(xf * rate);
  const raw = new Float32Array(n + x);
  for (let i = 0; i < raw.length; i++) raw[i] = gen(i, i / rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (i < x) {
      const k = i / x;
      out[i] = raw[i]! * Math.sqrt(k) + raw[n + i]! * Math.sqrt(1 - k);
    } else out[i] = raw[i]!;
  }
  return out;
}

/** Distant fluid rush: slowly breathing low-passed noise. */
export function fluidLoop(rate: number): Pcm {
  const rnd = noiseSource(9001);
  let y = 0;
  let y2 = 0;
  const b = seamless(6, rate, 0.8, (_i, t) => {
    const a = 1 - Math.exp((-TAU * (260 + 120 * Math.sin(t * 1.05))) / rate);
    y += a * (rnd() - y);
    y2 += a * (y - y2);
    return y2 * (0.75 + 0.25 * Math.sin((t * TAU) / 3));
  });
  return finish(b, 0.6, rate);
}

/** Healthy flora shimmer: a high, glassy cluster of slowly beating sines. */
export function shimmerLoop(rate: number): Pcm {
  const fs = [1567.98, 1975.53, 2349.32, 2637.02];
  const b = seamless(8, rate, 1, (_i, t) => {
    let v = 0;
    for (let k = 0; k < fs.length; k++) v += Math.sin(TAU * fs[k]! * t) * (0.5 + 0.5 * Math.sin(TAU * t * (0.125 * (k + 1)) + k)) ** 2;
    return v;
  });
  return finish(b, 0.4, rate);
}

/**
 * Region textures (spec §14 "region-specific texture"):
 * niche — warm low drone; villus — airy rustle; basin — murmuring bubbly churn; distal — slow
 * hollow wind with a faint neural hum.
 */
export function regionLoop(rate: number, region: 'niche' | 'villus' | 'basin' | 'distal'): Pcm {
  const rnd = noiseSource(region.length * 97 + region.charCodeAt(0));
  let y = 0;
  let y2 = 0;
  let b: Pcm;
  switch (region) {
    case 'niche':
      b = seamless(8, rate, 1, (_i, t) => Math.sin(TAU * 110 * t) * 0.5 + Math.sin(TAU * 165 * t + 1) * 0.25 * (0.6 + 0.4 * Math.sin(TAU * t * 0.25)) + Math.sin(TAU * 220.5 * t) * 0.12);
      lowpass(b, 900, rate);
      break;
    case 'villus':
      b = seamless(8, rate, 1, (_i, t) => {
        const r = rnd();
        y += 0.25 * (r - y);
        return (r - y) * (0.4 + 0.6 * Math.sin(TAU * t * 0.25) ** 2) * 0.6;
      });
      lowpass(b, 5200, rate);
      break;
    case 'basin':
      b = seamless(8, rate, 1, (_i, t) => {
        y += 0.02 * (rnd() - y);
        return y * 3 + Math.sin(TAU * 73.4 * t) * 0.25 * (0.5 + 0.5 * Math.sin(TAU * t * 0.5));
      });
      break;
    case 'distal':
      b = seamless(8, rate, 1, (_i, t) => {
        const a = 1 - Math.exp((-TAU * (380 + 200 * Math.sin(TAU * t * 0.125))) / rate);
        y += a * (rnd() - y);
        y2 += a * (y - y2);
        return y2 * 1.4 + Math.sin(TAU * 98 * t) * 0.08;
      });
      break;
  }
  return finish(b, 0.5, rate);
}

/** Heartbeat-like low rhythm, one beat ("lub-dub", not a medical monitor). */
export function heartbeat(rate: number, _v: number): Pcm {
  const b = alloc(0.7, rate);
  const thump = (start: number, f: number, amp: number) => {
    const s0 = Math.round(start * rate);
    let ph = 0;
    for (let i = s0; i < b.length; i++) {
      const t = (i - s0) / rate;
      ph += (TAU * f * (1 + 0.6 * Math.exp(-t * 30))) / rate;
      b[i] = b[i]! + Math.sin(ph) * env(t, 0.012, 0.09) * amp;
    }
  };
  thump(0, 52, 1);
  thump(0.24, 46, 0.65);
  return finish(b, 0.8, rate);
}

/** Gentle rhythmic machinery for nearby working machines (spatialised loops), by family. */
export function machineLoop(rate: number, family: 'pump' | 'bubble' | 'hum' | 'chime'): Pcm {
  const rnd = noiseSource(family.length * 31 + family.charCodeAt(0));
  switch (family) {
    case 'pump': {
      // Peristaltic squeeze: a soft low pulse twice per second.
      const b = seamless(2, rate, 0.05, (_i, t) => {
        const p = (t * 2) % 1;
        return Math.sin(TAU * 70 * t) * Math.exp(-p * 7) * 0.8 + Math.sin(TAU * 140 * t) * Math.exp(-p * 12) * 0.2;
      });
      return finish(lowpass(b, 600, rate), 0.6, rate);
    }
    case 'bubble': {
      const b = new Float32Array(Math.round(2 * rate));
      for (let k = 0; k < 5; k++) {
        const s = plop(rate, Math.floor((rnd() * 0.5 + 0.5) * 4));
        const at = Math.floor((rnd() * 0.5 + 0.5) * (b.length - s.length));
        for (let i = 0; i < s.length; i++) b[at + i] = b[at + i]! + s[i]! * 0.6;
      }
      return finish(b, 0.6, rate);
    }
    case 'hum': {
      const b = seamless(2, rate, 0.2, (_i, t) => Math.sin(TAU * 196 * t) * 0.4 + Math.sin(TAU * 294 * t) * 0.2 * (0.5 + 0.5 * Math.sin(TAU * t)));
      return finish(lowpass(b, 1200, rate), 0.5, rate);
    }
    case 'chime': {
      const b = new Float32Array(Math.round(2 * rate));
      bell(b, rate, 0.1, 880, 0.4, 0.3);
      bell(b, rate, 1.1, 1174.66, 0.3, 0.3);
      return finish(b, 0.45, rate);
    }
  }
}

/**
 * Short authored stage motifs (spec §14 "each stage unlock has an authored short motif"):
 * five-note bell phrases in a warm major pentatonic, one per stage, rising in register.
 */
export const STAGE_MOTIFS: readonly (readonly number[])[] = [
  [0, 2, 4, 7, 4],
  [0, 4, 7, 9, 7],
  [2, 4, 7, 11, 9],
  [4, 7, 9, 12, 11],
  [0, 4, 7, 12, 16],
  [7, 9, 12, 16, 19],
];

export function motif(rate: number, v: number): Pcm {
  const notes = STAGE_MOTIFS[v % STAGE_MOTIFS.length]!;
  const b = alloc(0.22 * notes.length + 1.4, rate);
  const root = 392; // G4
  notes.forEach((n, i) => bell(b, rate, i * 0.22, root * Math.pow(2, n / 12), i === notes.length - 1 ? 0.55 : 0.4, i === notes.length - 1 ? 0.9 : 0.45));
  return finish(b, 0.7, rate);
}

/** The cue catalogue: generators, voice caps, anti-fatigue gaps and buses. */
export const CUES = {
  germinate: { make: germinate, variants: 3, maxVoices: 3, minGap: 0.12, bus: 'sfx', gain: 0.55 },
  chime: { make: chime, variants: 3, maxVoices: 2, minGap: 0.25, bus: 'sfx', gain: 0.6 },
  tick: { make: tick, variants: 4, maxVoices: 3, minGap: 0.18, bus: 'sfx', gain: 0.22 },
  plop: { make: plop, variants: 4, maxVoices: 4, minGap: 0.08, bus: 'ambient', gain: 0.35 },
  stretch: { make: stretch, variants: 2, maxVoices: 2, minGap: 0.2, bus: 'sfx', gain: 0.4 },
  valve: { make: valve, variants: 2, maxVoices: 2, minGap: 0.15, bus: 'sfx', gain: 0.45 },
  beaconCharge: { make: beaconCharge, variants: 1, maxVoices: 1, minGap: 1, bus: 'sfx', gain: 0.5 },
  dispatch: { make: dispatch, variants: 1, maxVoices: 2, minGap: 0.4, bus: 'sfx', gain: 0.55 },
  engulf: { make: engulf, variants: 3, maxVoices: 3, minGap: 0.2, bus: 'sfx', gain: 0.5 },
  healed: { make: healed, variants: 2, maxVoices: 2, minGap: 0.5, bus: 'sfx', gain: 0.55 },
  ui: { make: uiClick, variants: 2, maxVoices: 2, minGap: 0.04, bus: 'sfx', gain: 0.35 },
  invalid: { make: invalid, variants: 1, maxVoices: 1, minGap: 0.35, bus: 'sfx', gain: 0.45 },
  demolish: { make: demolish, variants: 2, maxVoices: 2, minGap: 0.2, bus: 'sfx', gain: 0.5 },
  chirp: { make: chirp, variants: 6, maxVoices: 1, minGap: 1.2, bus: 'neural', gain: 0.45 },
  alert: { make: alert, variants: 1, maxVoices: 1, minGap: 4, bus: 'neural', gain: 0.4 },
  motif: { make: motif, variants: 6, maxVoices: 1, minGap: 2, bus: 'music', gain: 0.6 },
  heartbeat: { make: heartbeat, variants: 1, maxVoices: 2, minGap: 0.3, bus: 'ambient', gain: 0.55 },
} as const satisfies Record<string, CueSpec>;

export type CueId = keyof typeof CUES;
