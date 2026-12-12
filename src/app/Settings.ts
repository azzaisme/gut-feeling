import { isQualityLevel, type QualityLevel } from '../render/QualityPresets';

/** Player settings, persisted separately from game saves (spec §13.3). */
export interface Settings {
  quality: QualityLevel;
  /** Manual resolution scale 0.5–1 applied on top of the quality preset. */
  resolutionScale: number;
  /** Let the game lower render scale to hold the 30 fps floor. */
  adaptiveResolution: boolean;
  /** Mouse sensitivity multiplier 0.1–5. */
  sensitivity: number;
  invertY: boolean;
  /** Field of view in degrees, 65–100. */
  fov: number;
  headBob: boolean;
  reducedMotion: boolean;
}

export const SETTINGS_KEY = 'gutfeeling.settings.v1';

export function defaultSettings(prefersReducedMotion = false): Settings {
  return {
    quality: 'medium',
    resolutionScale: 1,
    adaptiveResolution: true,
    sensitivity: 1,
    invertY: false,
    fov: 75,
    headBob: true,
    reducedMotion: prefersReducedMotion,
  };
}

function num(v: unknown, lo: number, hi: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/** Validate untrusted stored data field by field; unknown or invalid fields fall back to defaults. */
export function sanitizeSettings(raw: unknown, defaults: Settings): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    quality: isQualityLevel(r.quality) ? r.quality : defaults.quality,
    resolutionScale: num(r.resolutionScale, 0.5, 1, defaults.resolutionScale),
    adaptiveResolution: bool(r.adaptiveResolution, defaults.adaptiveResolution),
    sensitivity: num(r.sensitivity, 0.1, 5, defaults.sensitivity),
    invertY: bool(r.invertY, defaults.invertY),
    fov: num(r.fov, 65, 100, defaults.fov),
    headBob: bool(r.headBob, defaults.headBob),
    reducedMotion: bool(r.reducedMotion, defaults.reducedMotion),
  };
}

/** Minimal storage surface so tests can pass a fake; real code passes window.localStorage. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class SettingsStore {
  private value: Settings;
  private listeners = new Set<(s: Settings) => void>();
  /** Last persistence error, surfaced in the settings screen instead of pretending success. */
  lastError: string | null = null;

  constructor(private readonly storage: KeyValueStore | null, private readonly defaults: Settings) {
    this.value = this.load();
  }

  get(): Readonly<Settings> {
    return this.value;
  }

  update(patch: Partial<Settings>): void {
    this.value = sanitizeSettings({ ...this.value, ...patch }, this.defaults);
    this.save();
    for (const l of this.listeners) l(this.value);
  }

  reset(): void {
    this.update(this.defaults);
  }

  onChange(l: (s: Settings) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private load(): Settings {
    try {
      const text = this.storage?.getItem(SETTINGS_KEY);
      if (!text || text.length > 10_000) return { ...this.defaults };
      return sanitizeSettings(JSON.parse(text), this.defaults);
    } catch {
      return { ...this.defaults };
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.value));
      this.lastError = null;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Settings could not be saved in this browser.';
    }
  }
}
