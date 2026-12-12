/**
 * Audio director (spec §14): Web Audio graph, buses, ambient layers, adaptive music, spatial SFX.
 *
 * Graph: cue/loop voices → bus gain (ambient | music | sfx | neural) → master gain → gentle
 * limiter → analyser → destination. Every bus has an independent gain from Settings; Mute ramps
 * the master to 0 *and* suspends the AudioContext (genuine silence, zero audio-thread work).
 *
 * The AudioContext is created and resumed only from a user gesture (Start / Resume / any first
 * click or key in the menu), so browsers never block it and no autoplay warning is printed.
 *
 * Cost (docs/PERFORMANCE.md): all sounds are procedural PCM rendered once (Synth.ts) into shared
 * AudioBuffers; a voice is one BufferSource + Gain (+ an equal-power Panner when positioned).
 * Voices are capped per cue and globally (VoiceLimiter); nearby machine loops use a fixed pool of
 * four spatial emitters; music is a few short oscillators per bar. Nothing runs per frame except a
 * cheap scheduler that early-outs between bars and a listener update.
 */
import { CUES, fluidLoop, machineLoop, regionLoop, shimmerLoop, type CueId, type Pcm } from './Synth';
import { barNotes, cutoffFor, midiToHz, tempoFor, type MusicInput, type NoteEvent } from './Music';
import { VoiceLimiter, type Voice } from './VoiceLimiter';

export type BusId = 'music' | 'sfx' | 'neural' | 'ambient';
export type RegionKey = 'niche' | 'villus' | 'basin' | 'distal';
export type MachineFamily = 'pump' | 'bubble' | 'hum' | 'chime';

export interface AudioMix {
  master: number;
  music: number;
  sfx: number;
  neural: number;
  ambient: number;
  muted: boolean;
}

export interface Emitter {
  id: string;
  family: MachineFamily;
  x: number;
  y: number;
  z: number;
  /** 0–1 loudness from real activity. */
  level: number;
}

/** What the world sounds like this frame (from GameApp). */
export interface Soundscape {
  scene: 'menu' | 'game' | 'paused' | 'ending' | 'results';
  /** Region the listener is in, and each region's recovery 0–100 (flora shimmer, textures). */
  region: RegionKey;
  recovery: Record<RegionKey, number>;
  music: MusicInput;
}

export interface CueOptions {
  pos?: { x: number; y: number; z: number };
  /** Variant index (otherwise random among the cue's variants). */
  variant?: number;
  gain?: number;
  /** Playback-rate detune, ±fraction (default ±4 % for anti-fatigue variety). */
  detune?: number;
  /** Extra attenuation for sounds behind tissue walls (occlusion approximation, 0–1). */
  occlusion?: number;
}

export interface AudioStats {
  state: 'none' | AudioContextState;
  muted: boolean;
  buses: Record<BusId | 'master', number>;
  voices: number;
  voicesByCue: Record<string, number>;
  peakVoices: number;
  refused: { gap: number; 'cue-cap': number; 'global-cap': number };
  started: number;
  emitters: number;
  globalCap: number;
  caps: Record<string, number>;
  bars: number;
  mood: string;
}

const RATE = 32000;
const GLOBAL_CAP = 24;
const EMITTERS = 4;
const LOOKAHEAD = 0.35;

interface LoopVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

interface EmitterSlot {
  id: string | null;
  family: MachineFamily | null;
  src: AudioBufferSourceNode | null;
  gain: GainNode;
  panner: PannerNode;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

export class AudioDirector {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly buses = new Map<BusId, GainNode>();
  private musicFilter: BiquadFilterNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly loopBuffers = new Map<string, AudioBuffer>();
  readonly limiter = new VoiceLimiter(GLOBAL_CAP);
  private readonly live = new Map<Voice, AudioBufferSourceNode>();
  private mix: AudioMix = { master: 0.8, music: 0.6, sfx: 0.8, neural: 0.8, ambient: 0.7, muted: false };
  private started = 0;
  private fluid: LoopVoice | null = null;
  private shimmer: LoopVoice | null = null;
  private readonly regionLoops = new Map<RegionKey, LoopVoice>();
  private readonly slots: EmitterSlot[] = [];
  private nextBeat = 0;
  private nextBar = 0;
  private bar = 0;
  private musicInput: MusicInput = { mood: 'menu', stage: 1, finale: 0 };
  private mood = 'menu';
  private plopAt = 0;
  private unlocking: Promise<void> | null = null;
  private hidden = false;
  private suspendTimer: number | null = null;
  private readonly onVisibility = () => this.visibilityChanged();
  /** Pre-rendered PCM (generated once, lazily on first unlock). */
  private pcm: Map<string, Pcm[]> | null = null;
  private loopPcm: Map<string, Pcm> | null = null;

  constructor() {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
  }

  get available(): boolean {
    return typeof window !== 'undefined' && typeof (window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext) === 'function';
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /**
   * Create (first time) and resume the AudioContext. Call only from a user gesture handler
   * (Start / Resume / menu click). Safe to call repeatedly; never throws.
   */
  unlock(): Promise<void> {
    if (!this.available) return Promise.resolve();
    if (this.unlocking) return this.unlocking;
    this.unlocking = (async () => {
      try {
        if (!this.ctx) {
          this.build();
          // A context created by a gesture starts running; a muted player gets true silence.
          if (this.mix.muted) await this.ctx!.suspend();
        }
        if (this.ctx && this.ctx.state !== 'running' && !this.mix.muted && !this.hidden) await this.ctx.resume();
      } catch (err) {
        console.warn('[gut-feeling] audio could not start:', err);
      } finally {
        this.unlocking = null;
      }
    })();
    return this.unlocking;
  }

  /** Pending generation jobs (spread over menu frames so boot and gameplay never hitch). */
  private jobs: (() => void)[] | null = null;

  private makeJobs(): (() => void)[] {
    const pcm = new Map<string, Pcm[]>();
    const loops = new Map<string, Pcm>();
    this.pcm = pcm;
    this.loopPcm = loops;
    const jobs: (() => void)[] = [];
    for (const [id, spec] of Object.entries(CUES)) {
      jobs.push(() => {
        const list: Pcm[] = [];
        for (let v = 0; v < spec.variants; v++) list.push(spec.make(RATE, v));
        pcm.set(id, list);
      });
    }
    jobs.push(() => loops.set('fluid', fluidLoop(RATE)));
    jobs.push(() => loops.set('shimmer', shimmerLoop(RATE)));
    for (const r of ['niche', 'villus', 'basin', 'distal'] as const) jobs.push(() => loops.set(`region-${r}`, regionLoop(RATE, r)));
    for (const f of ['pump', 'bubble', 'hum', 'chime'] as const) jobs.push(() => loops.set(`machine-${f}`, machineLoop(RATE, f)));
    return jobs;
  }

  /**
   * Render a little of the procedural sound set (≈ one cue or loop, a few ms). Called once per
   * menu frame; returns true when everything is ready.
   */
  prepareStep(): boolean {
    if (!this.jobs) this.jobs = this.makeJobs();
    const job = this.jobs.shift();
    job?.();
    return this.jobs.length === 0;
  }

  /** Render whatever is still pending (first gesture before the menu finished preparing). */
  prepare(): void {
    while (!this.prepareStep()) {
      /* keep going */
    }
  }

  private toBuffer(ctx: AudioContext, data: Pcm): AudioBuffer {
    const b = ctx.createBuffer(1, data.length, RATE);
    b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    return b;
  }

  private build(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.prepare();
    for (const [id, list] of this.pcm!) this.buffers.set(id, list.map((d) => this.toBuffer(ctx, d)));
    for (const [id, d] of this.loopPcm!) this.loopBuffers.set(id, this.toBuffer(ctx, d));

    const master = ctx.createGain();
    master.gain.value = this.mix.muted ? 0 : this.mix.master;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.2;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    master.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(ctx.destination);
    this.master = master;
    this.analyser = analyser;
    for (const id of ['music', 'sfx', 'neural', 'ambient'] as const) {
      const g = ctx.createGain();
      g.gain.value = this.mix[id];
      this.buses.set(id, g);
      if (id === 'music') {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1800;
        f.Q.value = 0.4;
        g.connect(f);
        f.connect(master);
        this.musicFilter = f;
      } else g.connect(master);
    }
    // Ambient beds (always looping; gains follow the soundscape).
    this.fluid = this.loop('fluid', 'ambient', 0);
    this.shimmer = this.loop('shimmer', 'ambient', 0);
    for (const r of ['niche', 'villus', 'basin', 'distal'] as const) this.regionLoops.set(r, this.loop(`region-${r}`, 'ambient', 0)!);
    // Spatial emitter pool for nearby working machines.
    for (let i = 0; i < EMITTERS; i++) {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = this.makePanner(ctx);
      gain.connect(panner);
      panner.connect(this.buses.get('sfx')!);
      this.slots.push({ id: null, family: null, src: null, gain, panner });
    }
    this.nextBeat = ctx.currentTime + 0.1;
    this.nextBar = ctx.currentTime + 0.2;
  }

  private makePanner(ctx: AudioContext): PannerNode {
    const p = ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = 3;
    p.maxDistance = 60;
    p.rolloffFactor = 1.3;
    return p;
  }

  private loop(id: string, bus: BusId, gain: number): LoopVoice | null {
    const ctx = this.ctx;
    const buf = this.loopBuffers.get(id);
    if (!ctx || !buf) return null;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.buses.get(bus)!);
    src.start(ctx.currentTime + Math.random() * 0.05);
    return { src, gain: g };
  }

  // ---------------------------------------------------------------- mix
  setMix(mix: AudioMix): void {
    const wasMuted = this.mix.muted;
    this.mix = { ...mix };
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    for (const [id, g] of this.buses) g.gain.setTargetAtTime(clamp01(mix[id]), t, 0.05);
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(mix.muted ? 0 : clamp01(mix.master), t, 0.03);
    if (mix.muted && !wasMuted) this.scheduleSuspend();
    if (!mix.muted && wasMuted) {
      this.cancelSuspend();
      if (!this.hidden) void ctx.resume().catch(() => undefined);
    }
  }

  private scheduleSuspend(): void {
    this.cancelSuspend();
    // Let the 30 ms ramp reach 0, then stop the audio thread entirely.
    this.suspendTimer = window.setTimeout(() => {
      this.suspendTimer = null;
      if (this.mix.muted || this.hidden) void this.ctx?.suspend().catch(() => undefined);
    }, 250);
  }

  private cancelSuspend(): void {
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
  }

  private visibilityChanged(): void {
    this.hidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.hidden) void ctx.suspend().catch(() => undefined);
    else if (!this.mix.muted) void ctx.resume().catch(() => undefined);
  }

  // ---------------------------------------------------------------- cues
  /** Play a one-shot cue. Returns false when refused (muted, capped, too soon, not unlocked). */
  cue(id: CueId, opts: CueOptions = {}): boolean {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.mix.muted) return false;
    const spec = CUES[id];
    const list = this.buffers.get(id);
    if (!list || !list.length) return false;
    const now = ctx.currentTime;
    const variant = opts.variant !== undefined ? opts.variant % list.length : Math.floor(Math.random() * list.length);
    const buf = list[variant]!;
    const detune = opts.detune ?? 0.04;
    const rate = 1 + (Math.random() * 2 - 1) * detune;
    const duration = buf.duration / rate;
    const priority = spec.bus === 'neural' || id === 'motif' ? 3 : opts.pos ? 1 : 2;
    const adm = this.limiter.admit(id, spec, now, priority);
    if (!adm.ok) return false;
    if (adm.steal) this.stopVoice(adm.steal);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = spec.gain * (opts.gain ?? 1) * (1 - clamp01(opts.occlusion ?? 0) * 0.7);
    src.connect(g);
    let tail: AudioNode = g;
    if (opts.pos) {
      const p = this.makePanner(ctx);
      setPannerPosition(p, opts.pos.x, opts.pos.y, opts.pos.z);
      g.connect(p);
      tail = p;
    }
    tail.connect(this.buses.get(spec.bus)!);
    const voice = this.limiter.start(id, now, duration, priority);
    this.live.set(voice, src);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      if (tail !== g) tail.disconnect();
      this.live.delete(voice);
      this.limiter.release(voice);
    };
    src.start(now);
    this.started++;
    return true;
  }

  private stopVoice(v: Voice): void {
    const src = this.live.get(v);
    this.limiter.release(v);
    if (src) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    }
  }

  // ---------------------------------------------------------------- per frame
  /** Listener follows the camera (position + forward). Cheap: a few AudioParam writes. */
  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const l = ctx.listener;
    if (l.positionX) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = fx;
      l.forwardY.value = fy;
      l.forwardZ.value = fz;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      (l as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(x, y, z);
      (l as unknown as { setOrientation(a: number, b: number, c: number, d: number, e: number, f: number): void }).setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /** Ambient beds, music scheduling and occasional basin plops. Early-outs when silent. */
  update(scape: Soundscape): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.mix.muted) return;
    const t = ctx.currentTime;
    const inWorld = scape.scene !== 'menu';
    const paused = scape.scene === 'paused' || scape.scene === 'results';
    // Fluid rush always; flora shimmer follows the listener region's recovery; region textures
    // cross-fade by region (menu: the niche bed only).
    const rec = scape.recovery[scape.region] ?? 0;
    if (this.fluid) this.ramp(this.fluid.gain.gain, paused ? 0.25 : 0.42, t, 0.6);
    if (this.shimmer) this.ramp(this.shimmer.gain.gain, Math.round(Math.max(0, (rec - 45) / 55) * (paused ? 0.1 : 0.22) * 100) / 100, t, 1.2);
    for (const [r, v] of this.regionLoops) {
      const on = r === scape.region || (!inWorld && r === 'niche');
      this.ramp(v.gain.gain, on ? (paused ? 0.15 : 0.34) : 0, t, 0.9);
    }
    // Heartbeat-like low rhythm under everything (~62 bpm), quieter when paused.
    if (t + LOOKAHEAD >= this.nextBeat) {
      const when = Math.max(this.nextBeat, t);
      this.playScheduled('heartbeat', when, paused ? 0.35 : scape.music.mood === 'finale' ? 0.85 : 0.6);
      this.nextBeat = when + (scape.music.mood === 'finale' ? 60 / (68 + scape.music.finale * 22) : 0.97);
    }
    // Basin texture: occasional bubble plops around the listener.
    if (!paused && scape.region === 'basin' && inWorld && t > this.plopAt) {
      this.plopAt = t + 0.6 + Math.random() * 1.8;
      this.cue('plop', { gain: 0.3 + Math.random() * 0.4 });
    }
    this.scheduleMusic(scape, t);
  }

  /** Last automation target per param: a new ramp is scheduled only when the target changes. */
  private readonly targets = new WeakMap<AudioParam, number>();

  private ramp(p: AudioParam, value: number, t: number, tc: number): void {
    if (this.targets.get(p) === value) return;
    this.targets.set(p, value);
    p.setTargetAtTime(value, t, tc);
  }

  /** A cue at a scheduled audio time (heartbeat), still counted by the limiter. */
  private playScheduled(id: CueId, when: number, gain: number): void {
    const ctx = this.ctx!;
    const spec = CUES[id];
    const buf = this.buffers.get(id)?.[0];
    if (!buf) return;
    const adm = this.limiter.admit(id, spec, ctx.currentTime, 0);
    if (!adm.ok) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = spec.gain * gain;
    src.connect(g);
    g.connect(this.buses.get(spec.bus)!);
    const voice = this.limiter.start(id, ctx.currentTime, when - ctx.currentTime + buf.duration, 0);
    this.live.set(voice, src);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      this.live.delete(voice);
      this.limiter.release(voice);
    };
    src.start(when);
    this.started++;
  }

  private scheduleMusic(scape: Soundscape, t: number): void {
    const input = scape.scene === 'menu' ? { mood: 'menu' as const, stage: 1, finale: 0 } : scape.music;
    this.musicInput = input;
    if (this.mood !== input.mood) this.mood = input.mood;
    if (this.musicFilter) this.ramp(this.musicFilter.frequency, Math.round(cutoffFor(input) / 50) * 50, t, 1.5);
    if (t + LOOKAHEAD < this.nextBar) return;
    const start = Math.max(this.nextBar, t + 0.05);
    const beat = 60 / tempoFor(input);
    const quiet = scape.scene === 'paused' || scape.scene === 'results' ? 0.5 : 1;
    for (const n of barNotes(this.bar, input)) this.note(n, start + n.at * beat, quiet);
    this.bar++;
    this.nextBar = start + beat * 4;
  }

  /** Render one note with one or two short-lived oscillators (or the shared bell buffer). */
  private note(n: NoteEvent, when: number, quiet: number): void {
    const ctx = this.ctx!;
    const bus = this.buses.get('music')!;
    const f = midiToHz(n.midi);
    const g = ctx.createGain();
    g.connect(bus);
    const peak = n.vel * quiet * LAYER_GAIN[n.layer];
    const attack = n.layer === 'pad' || n.layer === 'high' || n.layer === 'drone' ? Math.min(1.2, n.dur * 0.4) : 0.01;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + attack);
    g.gain.setTargetAtTime(0, when + Math.max(attack, n.dur * 0.7), n.layer === 'pulse' ? 0.05 : n.dur * 0.25);
    const end = when + n.dur * 1.6 + 0.2;
    if (n.layer === 'bell') {
      const buf = this.buffers.get('tick')?.[0];
      if (buf) {
        // The glassy tick buffer (E6) re-pitched is the bell voice.
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = f / 1318.5;
        g.gain.cancelScheduledValues(when);
        g.gain.setValueAtTime(peak * 1.6, when);
        src.connect(g);
        src.start(when);
        src.onended = () => g.disconnect();
      }
      return;
    }
    const osc = ctx.createOscillator();
    osc.type = n.layer === 'pad' || n.layer === 'high' ? 'triangle' : 'sine';
    osc.frequency.value = f;
    osc.connect(g);
    osc.start(when);
    osc.stop(end);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    if (n.layer === 'pad') {
      // A second, slightly detuned sine for warmth.
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = f * 1.004;
      o2.connect(g);
      o2.start(when);
      o2.stop(end);
      o2.onended = () => o2.disconnect();
    }
  }

  /**
   * Spatial loops for the nearest working machines (spec §14 "spatialise nearby machines"): a
   * fixed pool of four emitters is re-assigned at ~4 Hz; level follows real activity, distance
   * attenuation comes from the panner, occlusion from `occluded`.
   */
  setEmitters(list: readonly Emitter[], occluded: (e: Emitter) => boolean): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.mix.muted) return;
    const t = ctx.currentTime;
    const wanted = list.slice(0, EMITTERS);
    // Keep slots already playing a wanted emitter; free the rest.
    const keep = new Set<string>();
    for (const s of this.slots) {
      const e = s.id ? wanted.find((w) => w.id === s.id && w.family === s.family) : undefined;
      if (e) {
        keep.add(e.id);
        setPannerPosition(s.panner, e.x, e.y, e.z);
        this.ramp(s.gain.gain, Math.round(0.32 * e.level * (occluded(e) ? 0.3 : 1) * 100) / 100, t, 0.25);
      } else if (s.id) {
        this.ramp(s.gain.gain, 0, t, 0.2);
        const src = s.src;
        s.src = null;
        s.id = null;
        s.family = null;
        if (src) {
          src.stop(t + 1);
          src.onended = () => src.disconnect();
        }
      }
    }
    for (const e of wanted) {
      if (keep.has(e.id)) continue;
      const slot = this.slots.find((s) => !s.id && !s.src);
      const buf = this.loopBuffers.get(`machine-${e.family}`);
      if (!slot || !buf) break;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      src.connect(slot.gain);
      src.start(t, Math.random() * buf.duration);
      slot.src = src;
      slot.id = e.id;
      slot.family = e.family;
      setPannerPosition(slot.panner, e.x, e.y, e.z);
      this.ramp(slot.gain.gain, Math.round(0.32 * e.level * (occluded(e) ? 0.3 : 1) * 100) / 100, t, 0.4);
    }
  }

  /** Silence the machine emitters (menus, ending). */
  clearEmitters(): void {
    this.setEmitters([], () => false);
  }

  // ---------------------------------------------------------------- inspection (tests, overlay)
  /** RMS of the master output right now (0 when muted/suspended). */
  outputRms(): number {
    const a = this.analyser;
    if (!a || this.ctx?.state !== 'running') return 0;
    const data = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(data);
    let s = 0;
    for (let i = 0; i < data.length; i++) s += data[i]! * data[i]!;
    return Math.sqrt(s / data.length);
  }

  stats(): AudioStats {
    const ctx = this.ctx;
    if (ctx) this.limiter.prune(ctx.currentTime);
    const caps: Record<string, number> = {};
    for (const [id, spec] of Object.entries(CUES)) caps[id] = spec.maxVoices;
    return {
      state: ctx ? ctx.state : 'none',
      muted: this.mix.muted,
      buses: {
        master: this.master ? this.master.gain.value : this.mix.muted ? 0 : this.mix.master,
        music: this.buses.get('music')?.gain.value ?? this.mix.music,
        sfx: this.buses.get('sfx')?.gain.value ?? this.mix.sfx,
        neural: this.buses.get('neural')?.gain.value ?? this.mix.neural,
        ambient: this.buses.get('ambient')?.gain.value ?? this.mix.ambient,
      },
      voices: this.limiter.count(),
      voicesByCue: this.limiter.byCue(),
      peakVoices: this.limiter.peak,
      refused: { ...this.limiter.refused },
      started: this.started,
      emitters: this.slots.filter((s) => s.id).length,
      globalCap: this.limiter.globalCap,
      caps,
      bars: this.bar,
      mood: this.musicInput.mood,
    };
  }

  dispose(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    this.cancelSuspend();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.limiter.clear();
    this.live.clear();
  }
}

const LAYER_GAIN: Record<NoteEvent['layer'], number> = {
  pad: 0.07,
  bass: 0.16,
  arp: 0.05,
  bell: 0.22,
  high: 0.04,
  drone: 0.09,
  pulse: 0.12,
};

function setPannerPosition(p: PannerNode, x: number, y: number, z: number): void {
  if (p.positionX) {
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  } else (p as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(x, y, z);
}
