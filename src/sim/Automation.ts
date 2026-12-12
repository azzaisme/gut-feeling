/**
 * Regulator evaluation (spec §10). Regulators send control signals only — they never move, make or
 * destroy resources and never touch health. Each rule watches one buffer in the regulator's region,
 * compares it with a threshold (with hysteresis), and opens, closes or sets the rate of one routing
 * valve in that region. Evaluation runs once per simulation second; a valve changes at most once
 * every 3 s; each valve has only one controlling regulator; a manual override (the player touching
 * the valve) holds until explicitly resumed; removing a rule (or the regulator) reverts the valve to
 * its saved manual settings, which the regulator never overwrites.
 *
 * Adaptive regulators (Stage 6) group rules into presets — normal, emergency and one per host
 * event category — and pick the preset per valve by precedence manual > emergency > forecast >
 * normal, from the current forecast/active event and a plain emergency policy for their region.
 */
import { finaleCategory } from './Finale';
import { AUTOMATION, SIM } from '../data/balance';
import { EVENTS } from '../data/events';
import { RESOURCES } from '../data/resources';
import { REGIONS } from '../data/regions';
import { amount, getDef, poolDef, poolResource } from './Pools';
import { operationalMultiplier } from './Recipes';
import type { EntityId, EventCategory, MachineState, RegulatorRule, RuleAction, RuleCompare, RuleTier } from './types';
import type { WorldState } from './WorldState';

export const TIER_LABEL: Readonly<Record<RuleTier, string>> = {
  normal: 'Normal',
  emergency: 'Emergency',
  meal: 'Meal forecast',
  water: 'Water break forecast',
  dry: 'Dry forecast',
  sleep: 'Sleep forecast',
  stress: 'Stress forecast',
  pulse: 'Peristaltic forecast',
  bloom: 'Bloom forecast',
};

export const FORECAST_TIERS: readonly EventCategory[] = ['meal', 'water', 'dry', 'sleep', 'stress', 'pulse', 'bloom'];

/** Fields a player supplies for a rule (validated by `validateRule`). */
export interface RuleInput {
  name?: string;
  watch: { machine: EntityId; pool: string };
  valve: EntityId;
  compare: RuleCompare;
  threshold: number;
  action: RuleAction;
  rate?: number;
  hysteresis?: number;
  tier?: RuleTier;
}

const isValve = (m: MachineState | undefined): m is MachineState => !!m && !!getDef(m).valve;

/** Distinct valves a regulator's rules control. */
export function controlledValves(reg: MachineState): EntityId[] {
  const out: EntityId[] = [];
  for (const r of reg.regulator?.rules ?? []) if (!out.includes(r.valve)) out.push(r.valve);
  return out;
}

/** The regulator (other than `except`) that already has a rule on this valve, if any. */
export function valveOwner(state: Readonly<WorldState>, valveId: EntityId, except?: EntityId): MachineState | null {
  for (const m of Object.values(state.machines)) {
    if (m.id === except || !m.regulator) continue;
    if (m.regulator.rules.some((r) => r.valve === valveId)) return m;
  }
  return null;
}

/** Validate a rule for a regulator (spec §10: same region, existing valve, one controller per valve). */
export function validateRule(state: Readonly<WorldState>, regId: EntityId, input: RuleInput, replacing?: string): RegulatorRule | string {
  const reg = state.machines[regId];
  if (!reg || !reg.regulator) return 'That regulator no longer exists';
  const rdef = getDef(reg).regulator!;
  if (!input || typeof input !== 'object') return 'Invalid rule';
  const valve = state.machines[input.valve];
  if (!valve) return 'Missing valve: that valve no longer exists';
  if (!isValve(valve)) return `${getDef(valve).name} is not a routing valve — regulators only signal valves`;
  if (valve.region !== reg.region) return `Invalid target: that valve is in the ${REGIONS[valve.region].name}; a regulator controls valves in its own region (${REGIONS[reg.region].name})`;
  const owner = valveOwner(state, valve.id, reg.id);
  if (owner) return `That valve already answers to ${getDef(owner).name} ${owner.id} — one controller per valve`;
  const w = input.watch;
  const watched = w ? state.machines[w.machine] : undefined;
  if (!watched) return 'Missing buffer: the watched structure no longer exists';
  if (watched.region !== reg.region) return `Invalid target: the watched buffer is in the ${REGIONS[watched.region].name}, not this region`;
  const wdef = getDef(watched);
  if (!wdef.pools.some((p) => p.id === w.pool)) return 'That structure has no such buffer';
  if (input.compare !== 'below' && input.compare !== 'above') return 'Comparison must be below or above';
  if (input.action !== 'open' && input.action !== 'close' && input.action !== 'rate') return 'Action must be open, close or set rate';
  if (!Number.isFinite(input.threshold) || input.threshold < 0 || input.threshold > 200) return 'Threshold must be 0–200';
  const hyst = input.hysteresis ?? AUTOMATION.hysteresis;
  if (!Number.isFinite(hyst) || hyst < 0 || hyst > 50) return 'Hysteresis must be 0–50';
  const maxRate = getDef(valve).valve!.maxRate;
  const rate = input.rate ?? maxRate / 2;
  if (input.action === 'rate' && (!Number.isFinite(rate) || rate < 0 || rate > maxRate)) return `Rate must be 0–${maxRate}/s`;
  const tier: RuleTier = input.tier ?? 'normal';
  if (tier !== 'normal' && !rdef.adaptive) return 'Only an adaptive regulator (Stage 6) switches presets on forecasts and emergencies';
  if (tier !== 'normal' && tier !== 'emergency' && !FORECAST_TIERS.includes(tier)) return 'Unknown preset';
  const rules = reg.regulator.rules.filter((r) => r.id !== replacing);
  if (rules.length >= rdef.maxRules) return `At most ${rdef.maxRules} rules`;
  const valves = new Set(rules.map((r) => r.valve));
  valves.add(valve.id);
  if (valves.size > rdef.maxValves) return `A ${getDef(reg).name.toLowerCase()} links to at most ${rdef.maxValves} valves`;
  const name = typeof input.name === 'string' ? input.name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) : '';
  return {
    id: replacing ?? '',
    name: name || defaultRuleName(input.compare, input.threshold, input.action),
    watch: { machine: watched.id, pool: w.pool },
    valve: valve.id,
    compare: input.compare,
    threshold: input.threshold,
    action: input.action,
    rate: input.action === 'rate' ? rate : 0,
    hysteresis: hyst,
    tier,
    active: false,
  };
}

function defaultRuleName(c: RuleCompare, t: number, a: RuleAction): string {
  return `${c === 'below' ? 'Below' : 'Above'} ${t} → ${a === 'rate' ? 'set rate' : a}`;
}

/** Release a valve from regulator control (reverts to its manual settings). */
export function releaseValve(state: WorldState, valveId: EntityId): void {
  const v = state.machines[valveId];
  if (v) delete v.control;
}

/** Release every valve a regulator no longer has a rule for. */
export function releaseOrphans(state: WorldState, reg: MachineState): void {
  for (const v of Object.values(state.machines)) {
    if (v.control?.by === reg.id && !(reg.regulator?.rules ?? []).some((r) => r.valve === v.id)) delete v.control;
  }
}

export function setRule(state: WorldState, regId: EntityId, input: RuleInput, ruleId?: string): { id: string } | string {
  const reg = state.machines[regId];
  if (!reg?.regulator) return 'That regulator no longer exists';
  if (ruleId !== undefined && !reg.regulator.rules.some((r) => r.id === ruleId)) return 'That rule no longer exists';
  const v = validateRule(state, regId, input, ruleId);
  if (typeof v === 'string') return v;
  if (ruleId !== undefined) {
    const i = reg.regulator.rules.findIndex((r) => r.id === ruleId);
    reg.regulator.rules[i] = { ...v, id: ruleId };
  } else {
    v.id = `r${reg.regulator.nextRule++}`;
    reg.regulator.rules.push(v);
  }
  releaseOrphans(state, reg);
  return { id: ruleId ?? v.id };
}

export function removeRule(state: WorldState, regId: EntityId, ruleId: string): string | null {
  const reg = state.machines[regId];
  if (!reg?.regulator) return 'That regulator no longer exists';
  const i = reg.regulator.rules.findIndex((r) => r.id === ruleId);
  if (i < 0) return 'That rule no longer exists';
  reg.regulator.rules.splice(i, 1);
  releaseOrphans(state, reg);
  return null;
}

/** Called when a machine is demolished: drop rules that reference it, release its valves. */
export function forgetMachine(state: WorldState, id: EntityId): void {
  for (const m of Object.values(state.machines)) {
    if (m.control?.by === id) delete m.control;
    const reg = m.regulator;
    if (!reg) continue;
    const before = reg.rules.length;
    reg.rules = reg.rules.filter((r) => r.valve !== id && r.watch.machine !== id);
    if (reg.rules.length !== before) releaseOrphans(state, m);
  }
}

/** Value of a watched buffer, or null when it no longer exists. */
export function watchedValue(state: Readonly<WorldState>, rule: RegulatorRule): number | null {
  const m = state.machines[rule.watch.machine];
  if (!m || !getDef(m).pools.some((p) => p.id === rule.watch.pool)) return null;
  return amount(m, rule.watch.pool);
}

/** Condition with hysteresis: enters at the threshold, leaves only `hysteresis` units past it. */
export function ruleCondition(rule: Readonly<RegulatorRule>, v: number): boolean {
  if (rule.compare === 'below') return rule.active ? v < rule.threshold + rule.hysteresis : v < rule.threshold;
  return rule.active ? v > rule.threshold - rule.hysteresis : v > rule.threshold;
}

/** What a rule wants the valve to do, given whether its condition holds. */
export function ruleCommand(rule: Readonly<RegulatorRule>, active: boolean): { open: boolean; rate: number | null } {
  if (rule.action === 'open') return { open: active, rate: null };
  if (rule.action === 'close') return { open: !active, rate: null };
  return { open: true, rate: active ? rule.rate : null };
}

/** Adaptive emergency policy (plain, visible): weak tissue or a failing colony in its region. */
export function emergencyIn(state: Readonly<WorldState>, reg: MachineState): string | null {
  const r = state.regions[reg.region];
  if (r.pathogen > AUTOMATION.emergencyP) return `pathogens ${Math.round(r.pathogen)} > ${AUTOMATION.emergencyP}`;
  if (r.hydration < AUTOMATION.emergencyH) return `hydration ${Math.round(r.hydration)} < ${AUTOMATION.emergencyH}`;
  for (const m of Object.values(state.machines)) {
    const c = m.colony;
    if (m.region !== reg.region || !c || m.maturation < 1 || c.guild === 'defensive') continue;
    if (c.vitality < AUTOMATION.emergencyVitality) return `a colony at vitality ${Math.round(c.vitality)}`;
  }
  return null;
}

/** Forecast category of the current host event (forecast or active phase), or null. */
export function forecastCategory(state: Readonly<WorldState>): { category: EventCategory; name: string; phase: string } | null {
  // Final test phases forecast like host events (spec §10 adaptive regulator, §11.1).
  const fin = finaleCategory(state);
  if (fin) return fin;
  const ev = state.host.event;
  if (!ev || ev.phase === 'recovery') return null;
  const def = EVENTS[ev.id];
  if (!def) return null;
  return { category: def.category, name: def.name, phase: ev.phase };
}

/**
 * The tier a regulator applies to one valve now: emergency > forecast > normal, each only if the
 * regulator has a rule for that valve in that tier (plain regulators: normal only).
 */
export function tierFor(state: Readonly<WorldState>, reg: MachineState, valveId: EntityId): { tier: RuleTier; reason: string } {
  const rules = (reg.regulator?.rules ?? []).filter((r) => r.valve === valveId);
  const adaptive = !!getDef(reg).regulator?.adaptive;
  if (adaptive) {
    const em = emergencyIn(state, reg);
    if (em && rules.some((r) => r.tier === 'emergency')) return { tier: 'emergency', reason: `emergency: ${em}` };
    const fc = forecastCategory(state);
    if (fc && rules.some((r) => r.tier === fc.category)) return { tier: fc.category, reason: `${fc.name} ${fc.phase === 'forecast' ? 'forecast' : 'under way'}` };
  }
  return { tier: 'normal', reason: 'normal operation' };
}

/** A regulator works while grown and not dormant. */
export function regulatorWorking(m: MachineState): boolean {
  return m.maturation >= 1 && operationalMultiplier(m) > 0;
}

/** Step: evaluate every regulator (once per simulation second). Never moves resources. */
export function runAutomation(state: WorldState): void {
  const every = Math.round(AUTOMATION.evalSeconds / SIM.dt);
  if (state.tick % every !== 0) return;
  for (const reg of Object.values(state.machines)) {
    const rs = reg.regulator;
    if (!rs || !regulatorWorking(reg)) continue;
    // Conditions (with hysteresis) for every rule; a missing buffer leaves the rule inactive.
    for (const rule of rs.rules) {
      const v = watchedValue(state, rule);
      rule.active = v === null ? false : ruleCondition(rule, v);
    }
    let shownTier: RuleTier = 'normal';
    let shownReason = 'normal operation';
    for (const valveId of controlledValves(reg)) {
      const valve = state.machines[valveId];
      if (!isValve(valve)) continue;
      const { tier, reason } = tierFor(state, reg, valveId);
      if (tier !== 'normal') {
        shownTier = tier;
        shownReason = reason;
      }
      const candidates = rs.rules.filter((r) => r.valve === valveId && r.tier === tier);
      const winner = candidates.find((r) => r.active) ?? candidates[0];
      if (!winner) continue;
      const cmd = ruleCommand(winner, winner.active);
      const why = explainRule(state, winner);
      const c = valve.control;
      if (!c || c.by !== reg.id) {
        valve.control = { by: reg.id, rule: winner.id, open: cmd.open, rate: cmd.rate, changedAt: state.time, override: false, reason: why };
        continue;
      }
      c.rule = winner.id;
      c.reason = why;
      if (c.override) continue;
      const changed = c.open !== cmd.open || c.rate !== cmd.rate;
      if (changed && state.time - c.changedAt >= AUTOMATION.minChangeSeconds - 1e-9) {
        c.open = cmd.open;
        c.rate = cmd.rate;
        c.changedAt = state.time;
      }
    }
    rs.tier = shownTier;
    rs.tierReason = shownReason;
  }
}

/** Effective valve settings this tick: regulator command unless manually overridden. */
export function effectiveValve(valve: MachineState): { open: boolean; rateCap: number; controlled: boolean } {
  const c = valve.control;
  if (c && !c.override) return { open: c.open, rateCap: c.rate ?? valve.settings.rateCap, controlled: true };
  return { open: valve.settings.open, rateCap: valve.settings.rateCap, controlled: false };
}

function machineLabel(state: Readonly<WorldState>, id: EntityId): string {
  const m = state.machines[id];
  return m ? `${getDef(m).name} ${m.id}` : id;
}

/** Plain-language preview of a rule's current evaluation (spec §10 "simulation preview"). */
export function explainRule(state: Readonly<WorldState>, rule: Readonly<RegulatorRule>): string {
  const v = watchedValue(state, rule);
  const w = state.machines[rule.watch.machine];
  const res = w ? poolResource(w, poolDef(getDef(w), rule.watch.pool)) : null;
  const what = `${w ? getDef(w).name : 'missing buffer'} ${res ? RESOURCES[res].label.toLowerCase() : rule.watch.pool}`;
  const valve = machineLabel(state, rule.valve);
  if (v === null) return `${what} is gone — ${valve} keeps its last setting`;
  const active = ruleCondition(rule, v);
  const cmp = rule.compare === 'below' ? 'below' : 'above';
  const edge = rule.active ? (rule.compare === 'below' ? rule.threshold + rule.hysteresis : rule.threshold - rule.hysteresis) : rule.threshold;
  const state1 = active ? `is ${cmp} ${rule.threshold}` : `is not ${cmp} ${rule.threshold}`;
  const cmd = ruleCommand(rule, active);
  const doing = cmd.rate !== null ? `limit ${valve} to ${cmd.rate.toFixed(1)}/s` : cmd.open ? `open ${valve}` : `close ${valve}`;
  const hyst = rule.active && active ? ` (stays until it passes ${edge})` : '';
  return `${what} holds ${v.toFixed(1)} — ${state1}${hyst} → ${doing}`;
}

/** Lines for the inspector preview: tier in use and each rule's evaluation. */
export function regulatorPreview(state: Readonly<WorldState>, regId: EntityId): string[] {
  const reg = state.machines[regId];
  if (!reg?.regulator) return [];
  const out: string[] = [];
  if (!regulatorWorking(reg)) out.push(reg.maturation < 1 ? 'Still growing — not evaluating yet.' : 'Dormant — valves hold their last setting.');
  if (getDef(reg).regulator?.adaptive) out.push(`Preset in use: ${TIER_LABEL[reg.regulator.tier]} (${reg.regulator.tierReason})`);
  for (const r of reg.regulator.rules) {
    const valve = state.machines[r.valve];
    const ov = valve?.control?.by === reg.id && valve.control.override ? ' [manual override — resume in the valve inspector]' : '';
    out.push(`${r.tier !== 'normal' ? `[${TIER_LABEL[r.tier]}] ` : ''}${r.name}: ${explainRule(state, r)}${ov}`);
  }
  if (reg.regulator.rules.length === 0) out.push('No rules yet — pick a preset.');
  return out;
}
