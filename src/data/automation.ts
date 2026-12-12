/**
 * Regulator presets (spec §10): editable defaults, including the four examples of the spec. A preset
 * fills in comparison, threshold and action; the player picks the watched buffer and the valve, and
 * can edit every field afterwards. No scripting, no node editor.
 */
import type { RuleAction, RuleCompare, RuleTier } from '../sim/types';

export interface PresetRule {
  readonly name: string;
  readonly compare: RuleCompare;
  readonly threshold: number;
  readonly action: RuleAction;
  readonly rate?: number;
  readonly tier: RuleTier;
}

export interface RegulatorPreset {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** What to watch / which valve, in words (inspector guidance). */
  readonly watchHint: string;
  readonly valveHint: string;
  /** Rules this preset adds (same watched buffer and valve). */
  readonly rules: readonly PresetRule[];
  /** Needs forecast-triggered switching (Stage 6 adaptive regulator). */
  readonly adaptiveOnly: boolean;
}

export const REGULATOR_PRESETS: readonly RegulatorPreset[] = [
  {
    id: 'fillReserve',
    name: 'Fill reserve first',
    description: 'Keep the normal branch closed until the reserve holds 30, then open it (closes again below 25).',
    watchHint: 'the reserve vault (or vacuole) being filled',
    valveHint: 'the valve on the normal branch',
    rules: [{ name: 'Fill reserve until 30, then open normal branch', compare: 'above', threshold: 30, action: 'open', tier: 'normal' }],
    adaptiveOnly: false,
  },
  {
    id: 'colonyFirst',
    name: 'Feed colony first',
    description: 'When a colony’s water falls below 8, open its feed valve (closes again above 13).',
    watchHint: 'the colony’s water buffer',
    valveHint: 'the valve feeding that colony',
    rules: [{ name: 'Feed colony first when its water < 8', compare: 'below', threshold: 8, action: 'open', tier: 'normal' }],
    adaptiveOnly: false,
  },
  {
    id: 'ventGas',
    name: 'Divert gas to vent',
    description: 'Open the vent valve when a gas buffer holds more than 6 (closes again below 1).',
    watchHint: 'the fermenter’s gas buffer',
    valveHint: 'the valve before the gas vent',
    rules: [{ name: 'Divert gas to vent when buffer > 6', compare: 'above', threshold: 6, action: 'open', tier: 'normal' }],
    adaptiveOnly: false,
  },
  {
    id: 'throttleOverflow',
    name: 'Throttle when full',
    description: 'Limit a valve to 0.5/s while the downstream store holds more than 80.',
    watchHint: 'the store downstream',
    valveHint: 'the valve feeding it',
    rules: [{ name: 'Slow to 0.5/s above 80', compare: 'above', threshold: 80, action: 'rate', rate: 0.5, tier: 'normal' }],
    adaptiveOnly: false,
  },
  {
    id: 'dryRelease',
    name: 'Release reserve on dry forecast',
    description: 'During a dry forecast (and the dry spell) open the reserve valve; otherwise keep it closed so the reserve refills afterwards.',
    watchHint: 'the reserve vault',
    valveHint: 'the valve on the vault’s Emergency out',
    rules: [
      { name: 'Dry forecast: release the reserve', compare: 'above', threshold: 0, action: 'open', tier: 'dry' },
      { name: 'Otherwise: keep the reserve closed (refill)', compare: 'below', threshold: 200, action: 'close', tier: 'normal' },
    ],
    adaptiveOnly: true,
  },
  {
    id: 'emergencyRelease',
    name: 'Emergency release',
    description: 'If the region is in trouble (pathogens > 60, hydration < 35 or a colony below vitality 30), open the reserve valve.',
    watchHint: 'the reserve vault',
    valveHint: 'the valve on the vault’s Emergency out',
    rules: [{ name: 'Emergency: open the reserve', compare: 'above', threshold: 0, action: 'open', tier: 'emergency' }],
    adaptiveOnly: true,
  },
];

export function presetById(id: string): RegulatorPreset | undefined {
  return REGULATOR_PRESETS.find((p) => p.id === id);
}
