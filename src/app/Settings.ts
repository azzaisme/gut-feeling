import { isQualityLevel, type QualityLevel } from '../render/QualityPresets';
import { defaultBindings, sanitizeBindings, type Bindings } from '../player/Keybinds';

export type SubtitleSize = 'small' | 'medium' | 'large';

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
  /** M11: show the held organic link tool in the lower right (visual only). */
  toolViewModel: boolean;
  /** M12: corner panel with fps, frame times, tier, draws, triangles and GPU (release builds too). */
  showPerformance: boolean;
  reducedMotion: boolean;
  /** Volumes 0–1 per bus (spec §13.3 master/music/SFX/neural; §14 ambient bus). */
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  neuralVolume: number;
  ambientVolume: number;
  /** Genuine full mute (every bus silent, audio thread suspended). */
  muted: boolean;
  /** Sprint key toggles instead of hold. */
  toggleSprint: boolean;
  /** Director caption (subtitle) size. */
  subtitleSize: SubtitleSize;
  /** High-contrast port and flow labels. */
  highContrast: boolean;
  /** Colour-blind-safe patterns on membranes and ports (stripes per resource, shape-coded glyphs). */
  patterns: boolean;
  /** HTML UI scale 0.85–1.25. */
  uiScale: number;
  /** Remappable keys (spec §13.3). */
  bindings: Bindings;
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
    toolViewModel: true,
    showPerformance: false,
    reducedMotion: prefersReducedMotion,
    masterVolume: 0.8,
    musicVolume: 0.6,
    sfxVolume: 0.8,
    neuralVolume: 0.8,
    ambientVolume: 0.7,
    muted: false,
    toggleSprint: false,
    subtitleSize: 'medium',
    highContrast: false,
    patterns: false,
    uiScale: 1,
    bindings: defaultBindings(),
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
    toolViewModel: bool(r.toolViewModel, defaults.toolViewModel),
    showPerformance: bool(r.showPerformance, defaults.showPerformance),
    reducedMotion: bool(r.reducedMotion, defaults.reducedMotion),
    masterVolume: num(r.masterVolume, 0, 1, defaults.masterVolume),
    musicVolume: num(r.musicVolume, 0, 1, defaults.musicVolume),
    sfxVolume: num(r.sfxVolume, 0, 1, defaults.sfxVolume),
    neuralVolume: num(r.neuralVolume, 0, 1, defaults.neuralVolume),
    ambientVolume: num(r.ambientVolume, 0, 1, defaults.ambientVolume),
    muted: bool(r.muted, defaults.muted),
    toggleSprint: bool(r.toggleSprint, defaults.toggleSprint),
    subtitleSize: r.subtitleSize === 'small' || r.subtitleSize === 'medium' || r.subtitleSize === 'large' ? r.subtitleSize : defaults.subtitleSize,
    highContrast: bool(r.highContrast, defaults.highContrast),
    patterns: bool(r.patterns, defaults.patterns),
    uiScale: num(r.uiScale, 0.85, 1.25, defaults.uiScale),
    bindings: r.bindings === undefined ? defaults.bindings : sanitizeBindings(r.bindings),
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

  /** True when nothing was stored yet (first launch, or storage unavailable). */
  readonly firstLaunch: boolean;

  constructor(private readonly storage: KeyValueStore | null, private defaults: Settings) {
    this.firstLaunch = this.stored() === null;
    this.value = this.load();
  }

  /**
   * M13: a hardware-detected default quality tier. It becomes the default (also for "Reset to
   * defaults"); on first launch it is applied and persisted; a stored choice is never overridden.
   */
  setDetectedQuality(q: QualityLevel): void {
    this.defaults = { ...this.defaults, quality: q };
    if (this.firstLaunch && this.value.quality !== q) this.update({ quality: q });
  }

  private stored(): string | null {
    try {
      return this.storage?.getItem(SETTINGS_KEY) ?? null;
    } catch {
      return null;
    }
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
