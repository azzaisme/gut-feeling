/**
 * Voice accounting (spec §14 "limit concurrent identical voices", §15.4 low CPU): a per-cue cap,
 * a per-cue minimum gap between starts (no machine-gun repetition) and a global cap. Pure logic —
 * no Web Audio — so it is unit-testable; the AudioDirector asks before creating any node.
 */
export interface VoiceRules {
  maxVoices: number;
  minGap: number;
}

export interface Voice {
  cue: string;
  started: number;
  ends: number;
  /** Lower = steal first when the global cap is reached. */
  priority: number;
}

export type Admission = { ok: true; steal: Voice | null } | { ok: false; reason: 'gap' | 'cue-cap' | 'global-cap' };

export class VoiceLimiter {
  private readonly voices: Voice[] = [];
  private readonly lastStart = new Map<string, number>();
  /** Starts refused since boot, by reason (evidence for tests and the perf overlay). */
  readonly refused = { gap: 0, 'cue-cap': 0, 'global-cap': 0 };
  peak = 0;

  constructor(readonly globalCap = 24) {}

  /** Forget voices whose end time has passed. */
  prune(now: number): void {
    for (let i = this.voices.length - 1; i >= 0; i--) if (this.voices[i]!.ends <= now) this.voices.splice(i, 1);
  }

  count(cue?: string): number {
    if (!cue) return this.voices.length;
    let n = 0;
    for (const v of this.voices) if (v.cue === cue) n++;
    return n;
  }

  byCue(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const v of this.voices) out[v.cue] = (out[v.cue] ?? 0) + 1;
    return out;
  }

  /**
   * May a new voice of `cue` start at `now`? When the global cap is full, a lower-priority voice is
   * offered for stealing (the caller stops it); a cue's own cap and gap are never exceeded.
   */
  admit(cue: string, rules: VoiceRules, now: number, priority = 1): Admission {
    this.prune(now);
    const last = this.lastStart.get(cue);
    if (last !== undefined && now - last < rules.minGap) {
      this.refused.gap++;
      return { ok: false, reason: 'gap' };
    }
    if (this.count(cue) >= rules.maxVoices) {
      this.refused['cue-cap']++;
      return { ok: false, reason: 'cue-cap' };
    }
    if (this.voices.length >= this.globalCap) {
      let victim: Voice | null = null;
      for (const v of this.voices) if (v.priority < priority && (!victim || v.priority < victim.priority || v.started < victim.started)) victim = v;
      if (!victim) {
        this.refused['global-cap']++;
        return { ok: false, reason: 'global-cap' };
      }
      return { ok: true, steal: victim };
    }
    return { ok: true, steal: null };
  }

  /** Record a started voice (after a successful admit). */
  start(cue: string, now: number, duration: number, priority = 1): Voice {
    const v: Voice = { cue, started: now, ends: now + duration, priority };
    this.voices.push(v);
    this.lastStart.set(cue, now);
    this.peak = Math.max(this.peak, this.voices.length);
    return v;
  }

  release(v: Voice): void {
    const i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
  }

  clear(): void {
    this.voices.length = 0;
    this.lastStart.clear();
  }
}
