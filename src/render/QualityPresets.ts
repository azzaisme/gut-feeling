/** Quality presets (spec §13.3, §15.4) and pixel-ratio policy. Pure: no Three.js import. */
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  readonly level: QualityLevel;
  readonly label: string;
  /** Hard cap on devicePixelRatio (spec §15.4). */
  readonly dprCap: number;
  /** Device-pixel budget so a 4K/Retina display does not multiply GPU cost. */
  readonly maxDevicePixels: number;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  /** Scales decorative density (vegetation, motes). Never affects simulation. */
  readonly detail: number;
  /** Restrained soft bloom (High quarter-res + depth haze, Medium eighth-res); never on Low (spec §12.3). */
  readonly bloom: boolean;
}

export const QUALITY_PRESETS: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: { level: 'low', label: 'Low', dprCap: 1.0, maxDevicePixels: 1920 * 1080, shadows: false, shadowMapSize: 0, detail: 0.4, bloom: false },
  // Binding decision (M1 brief): no realtime shadows at any tier; contact-shadow decals instead.
  // M7: bloom was High-only (it doubled software-rendered frame time on Medium, §11). M11 (owner:
  // art fidelity first): Medium gets a cheap eighth-resolution bloom (PostFX.configure); Low none.
  medium: { level: 'medium', label: 'Medium', dprCap: 1.25, maxDevicePixels: 2560 * 1440, shadows: false, shadowMapSize: 0, detail: 0.7, bloom: true },
  high: { level: 'high', label: 'High', dprCap: 2, maxDevicePixels: 3840 * 2160, shadows: false, shadowMapSize: 0, detail: 1.0, bloom: true },
};

export function isQualityLevel(v: unknown): v is QualityLevel {
  return v === 'low' || v === 'medium' || v === 'high';
}

/**
 * Effective pixel ratio = min(devicePixelRatio, preset cap, pixel-budget ratio) × adaptive scale.
 * `userScale` is the manual resolution-scale setting (0.5–1).
 */
export function effectivePixelRatio(
  preset: QualityPreset,
  devicePixelRatio: number,
  cssWidth: number,
  cssHeight: number,
  adaptiveScale = 1,
  userScale = 1,
): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const area = Math.max(1, cssWidth * cssHeight);
  const budgetRatio = Math.sqrt(preset.maxDevicePixels / area);
  const base = Math.min(dpr, preset.dprCap, budgetRatio);
  const ratio = base * clamp(adaptiveScale, 0.25, 1) * clamp(userScale, 0.25, 1);
  return Math.max(0.25, Math.round(ratio * 1000) / 1000);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : hi));
}

/**
 * M13 first-launch tier from the WebGL renderer string (UNMASKED_RENDERER_WEBGL, e.g. "ANGLE (Intel,
 * Intel(R) Iris(R) Xe Graphics …)"): software rasterisers → Low, integrated GPUs → Medium, discrete
 * GPUs → High, unknown → Medium. Only a default: the player's choice in Settings wins and persists.
 */
export function tierForGpu(rendererString: string | null | undefined): QualityLevel {
  const r = (rendererString ?? '').toLowerCase();
  if (!r || r === 'unknown') return 'medium';
  if (/swiftshader|llvmpipe|softpipe|software|microsoft basic render|mesa offscreen/.test(r)) return 'low';
  // Phones/tablets: integrated and power-limited.
  if (/adreno|mali|powervr|apple a\d|videocore/.test(r)) return 'low';
  if (/nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|radeon r9|radeon hd [6-9]\d{3}|\brx ?\d{3,4}|arc\(tm\) a\d|intel\(r\) arc a|arc a\d/.test(r)) return 'high';
  if (/intel|iris|uhd|hd graphics|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|apple m\d|apple gpu/.test(r)) return 'medium';
  return 'medium';
}
