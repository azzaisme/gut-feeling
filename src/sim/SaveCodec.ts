/**
 * SaveCodec (spec §15.1, §15.2, §16): serialize / validate / migrate / deserialize the canonical
 * WorldState. Pure TypeScript (no DOM, no storage): M8's slots, IndexedDB, autosave and
 * import/export sit on top of `encodeSave` / `decodeSave` / `validateState`.
 *
 * Everything that reproduces a simulation outcome is persisted (sim time, seeded RNG state, next
 * ID, stage flags, milestone counters, event phase, regulator policies, immune orders, rolling
 * windows, final-test progress); views and collision are rebuilt from it. Decoding never trusts
 * input: plain JSON only, a size bound, an exact key set for every structured object, finite
 * numbers within allowed ranges, IDs and references resolved against the data catalogue and the
 * save itself, machine configuration discriminated by machine definition, and progression
 * consistency (stage, gates, finale) so reward state cannot be forged by editing a file.
 */
import { MACHINES, type MachineDef } from '../data/machines';
import { RESOURCES } from '../data/resources';
import { REGIONS, anchorById } from '../data/regions';
import { EVENTS } from '../data/events';
import { ADAPTATIONS } from '../data/upgrades';
import { DIRECTOR_LINES } from '../data/dialogue';
import { TRAVEL_NODES, regionAtPoint } from '../data/world';
import { SANDBOX_GOALS, FINALE } from '../data/finale';
import { SIM, ENVIRONMENT } from '../data/balance';
import { REGION_IDS, type RegionId } from './types';
import { WORLD_STATE_VERSION, type WorldState } from './WorldState';

export const SAVE_FORMAT = 'gut-feeling-save';
/** Hard bound on an encoded save (spec §16 "validate file … size"). */
export const MAX_SAVE_BYTES = 8 * 1024 * 1024;

/** Envelope written to storage / export files. `meta` is display-only (slot lists), never trusted. */
export interface SaveFile {
  format: typeof SAVE_FORMAT;
  version: number;
  /** ISO time the save was written (wall clock, supplied by the caller; never read by the sim). */
  savedAt: string | null;
  meta: SaveMeta;
  state: WorldState;
}

export interface SaveMeta {
  stage: number;
  time: number;
  biomass: number;
  finale: string;
  sandbox: boolean;
}

export type DecodeResult = { ok: true; state: WorldState; meta: SaveMeta; savedAt: string | null } | { ok: false; error: string };

/**
 * Migrations: `MIGRATIONS[v]` upgrades a raw state of version v to v + 1. Version 7 is the first
 * format ever written to disk (the won ecosystem); older in-memory versions were never persisted.
 * v7 → v8 adds the player pose (`player`, null = spawn at the last safe travel node).
 */
export const MIGRATIONS: Readonly<Record<number, (raw: Record<string, unknown>) => Record<string, unknown>>> = {
  7: (raw) => ({ ...raw, player: null }),
};

/** Oldest save version this build can still read (through MIGRATIONS). */
export const OLDEST_READABLE_VERSION = 7;

export function saveMeta(state: Readonly<WorldState>): SaveMeta {
  return { stage: state.stage, time: state.time, biomass: Math.round(state.biomass * 10) / 10, finale: state.finale.status, sandbox: state.sandbox.active };
}

/** Serialize a state (deep copy through JSON: no references to live objects survive). */
export function encodeSave(state: Readonly<WorldState>, savedAt: string | null = null): string {
  const file: SaveFile = { format: SAVE_FORMAT, version: state.version, savedAt, meta: saveMeta(state), state: state as WorldState };
  return JSON.stringify(file);
}

/** Parse, migrate and validate. Never throws; a rejected save changes nothing. */
export function decodeSave(text: unknown): DecodeResult {
  try {
    if (typeof text !== 'string') return { ok: false, error: 'save is not text' };
    if (text.length > MAX_SAVE_BYTES) return { ok: false, error: `save is too large (${text.length} bytes > ${MAX_SAVE_BYTES})` };
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { ok: false, error: 'save is not valid JSON' };
    }
    if (!isPlain(raw)) return { ok: false, error: 'save is not an object' };
    if (raw.format !== SAVE_FORMAT) return { ok: false, error: 'not a GUT FEELING save' };
    let version = raw.version;
    if (typeof version !== 'number' || !Number.isInteger(version)) return { ok: false, error: 'save version missing' };
    if (version > WORLD_STATE_VERSION) return { ok: false, error: `save version ${version} is newer than this game (${WORLD_STATE_VERSION})` };
    let state = raw.state;
    if (!isPlain(state)) return { ok: false, error: 'save has no state' };
    while (version < WORLD_STATE_VERSION) {
      const m = MIGRATIONS[version];
      if (!m) return { ok: false, error: `save version ${version} is not supported` };
      state = m(state as Record<string, unknown>);
      version += 1;
      (state as Record<string, unknown>).version = version;
    }
    const v = validateState(state);
    if (v) return { ok: false, error: v };
    const savedAt = typeof raw.savedAt === 'string' && raw.savedAt.length <= 64 ? raw.savedAt : null;
    const ws = state as unknown as WorldState;
    return { ok: true, state: ws, meta: saveMeta(ws), savedAt };
  } catch (err) {
    return { ok: false, error: `save rejected: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/** Round trip a live state into an independent copy (checkpoints, tests). Throws if invalid. */
export function cloneState(state: Readonly<WorldState>): WorldState {
  const r = decodeSave(encodeSave(state));
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

// ------------------------------------------------------------------ validation primitives

class Invalid extends Error {}

function fail(path: string, msg: string): never {
  throw new Invalid(`${path}: ${msg}`);
}

function isPlain(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
}

function obj(v: unknown, path: string, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (!isPlain(v)) fail(path, 'expected an object');
  for (const k of required) if (!(k in v)) fail(path, `missing ${k}`);
  for (const k of Object.keys(v)) if (!required.includes(k) && !optional.includes(k)) fail(path, `unknown field ${k}`);
  return v;
}

function num(v: unknown, path: string, min = -1e12, max = 1e12): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(path, 'expected a finite number');
  if (v < min - 1e-6 || v > max + 1e-6) fail(path, `${v} out of range ${min}..${max}`);
  return v;
}

function int(v: unknown, path: string, min = 0, max = 1e12): number {
  const n = num(v, path, min, max);
  if (!Number.isInteger(n)) fail(path, 'expected an integer');
  return n;
}

function bool(v: unknown, path: string): boolean {
  if (typeof v !== 'boolean') fail(path, 'expected true/false');
  return v;
}

function str(v: unknown, path: string, max = 128): string {
  if (typeof v !== 'string') fail(path, 'expected text');
  if (v.length > max) fail(path, 'text too long');
  return v;
}

function oneOf<T extends string>(v: unknown, path: string, allowed: readonly T[]): T {
  if (typeof v !== 'string' || !allowed.includes(v as T)) fail(path, `expected one of ${allowed.join('/')}`);
  return v as T;
}

function arr(v: unknown, path: string, max: number, each?: (x: unknown, p: string, i: number) => void): unknown[] {
  if (!Array.isArray(v)) fail(path, 'expected a list');
  if (v.length > max) fail(path, `list too long (${v.length} > ${max})`);
  if (each) v.forEach((x, i) => each(x, `${path}[${i}]`, i));
  return v;
}

function rec(v: unknown, path: string, maxKeys: number, each: (x: unknown, p: string, k: string) => void): Record<string, unknown> {
  if (!isPlain(v)) fail(path, 'expected a map');
  const keys = Object.keys(v);
  if (keys.length > maxKeys) fail(path, 'map too large');
  for (const k of keys) {
    if (k.length > 96) fail(path, 'key too long');
    each(v[k], `${path}.${k}`, k);
  }
  return v;
}

function vec3(v: unknown, path: string, bound = 1000): void {
  arr(v, path, 3, (x, p) => num(x, p, -bound, bound));
  if ((v as unknown[]).length !== 3) fail(path, 'expected [x, y, z]');
}

const nonNeg = (v: unknown, p: string, max = 1e12) => num(v, p, 0, max);
const RESOURCE_IDS = Object.keys(RESOURCES);
const resId = (v: unknown, p: string) => oneOf(v, p, RESOURCE_IDS);
const regionId = (v: unknown, p: string) => oneOf(v, p, REGION_IDS) as RegionId;
const nullable = <T>(v: unknown, p: string, f: (x: unknown, p: string) => T): T | null => (v === null ? null : f(v, p));

function perRegion(v: unknown, path: string, max = 1e9): void {
  obj(v, path, REGION_IDS);
  for (const r of REGION_IDS) num((v as Record<string, unknown>)[r], `${path}.${r}`, 0, max);
}

function foodLedger(v: unknown, path: string): number {
  const o = obj(v, path, ['sugar', 'amino', 'lipid', 'fibre']);
  return nonNeg(o.sugar, `${path}.sugar`) + nonNeg(o.amino, `${path}.amino`) + nonNeg(o.lipid, `${path}.lipid`) + nonNeg(o.fibre, `${path}.fibre`);
}

// ------------------------------------------------------------------ state schema

const SETTINGS_KEYS = ['resource', 'reserve', 'ratio', 'overflow', 'open', 'rateCap', 'priority', 'mode', 'threshold', 'fillBelow'] as const;
const MACHINE_KEYS = ['id', 'defId', 'region', 'position', 'yaw', 'integrity', 'maturation', 'paidCost', 'gifted', 'fixed', 'awake', 'buffers', 'food', 'settings', 'status', 'activity', 'statusFor', 'blockedTime', 'rr', 'passing', 'stamp'] as const;
const MACHINE_OPTIONAL = ['colony', 'beacon', 'capScale', 'control', 'regulator'] as const;
const STATUS_CODES = ['building', 'working', 'idle', 'waiting', 'blocked', 'reserved', 'dormant', 'damaged', 'socket', 'closed'] as const;
const TIERS = ['normal', 'emergency', 'meal', 'water', 'dry', 'sleep', 'stress', 'pulse', 'bloom'] as const;

function settings(v: unknown, path: string, def: MachineDef): void {
  const s = obj(v, path, SETTINGS_KEYS);
  const res = nullable(s.resource, `${path}.resource`, resId);
  if (res !== null && def.configurable && !def.configurable.includes(res as never)) fail(`${path}.resource`, `${def.id} cannot hold ${res}`);
  num(s.reserve, `${path}.reserve`, 0, 250);
  num(s.ratio, `${path}.ratio`, 0, 1);
  bool(s.overflow, `${path}.overflow`);
  bool(s.open, `${path}.open`);
  num(s.rateCap, `${path}.rateCap`, 0, 5);
  oneOf(s.priority, `${path}.priority`, ['normal', 'high']);
  oneOf(s.mode, `${path}.mode`, ['manual', 'above', 'below']);
  num(s.threshold, `${path}.threshold`, 0, 1000);
  num(s.fillBelow, `${path}.fillBelow`, 0, 250);
}

/** Machine shape, discriminated by its definition (pools, colony, beacon, regulator, valve). */
function machine(v: unknown, path: string, time: number): Record<string, unknown> {
  const m = obj(v, path, MACHINE_KEYS, MACHINE_OPTIONAL);
  const id = str(m.id, `${path}.id`, 64);
  const defId = str(m.defId, `${path}.defId`, 64);
  const def = MACHINES[defId];
  if (!def) fail(`${path}.defId`, `unknown machine ${defId}`);
  regionId(m.region, `${path}.region`);
  vec3(m.position, `${path}.position`);
  num(m.yaw, `${path}.yaw`, -100, 100);
  num(m.integrity, `${path}.integrity`, 0, 100);
  num(m.maturation, `${path}.maturation`, 0, 1);
  num(m.paidCost, `${path}.paidCost`, 0, 10_000);
  const gifted = bool(m.gifted, `${path}.gifted`);
  const fixed = bool(m.fixed, `${path}.fixed`);
  if ((gifted || fixed) && (m.paidCost as number) > 0) fail(`${path}.paidCost`, 'gifts and sockets have zero refund value');
  if (fixed && def.buildable) fail(`${path}.fixed`, `${defId} is not host tissue`);
  bool(m.awake, `${path}.awake`);
  settings(m.settings, `${path}.settings`, def);
  const capScale = m.capScale === undefined ? 1 : num(m.capScale, `${path}.capScale`, 1, 2);
  const poolIds = def.pools.map((p) => p.id);
  rec(m.buffers, `${path}.buffers`, poolIds.length, (x, p, k) => {
    const pool = def.pools.find((q) => q.id === k);
    if (!pool) fail(p, `${defId} has no pool ${k}`);
    num(x, p, 0, pool.capacity * capScale);
  });
  const configured = (m.settings as Record<string, unknown>).resource;
  rec(m.food, `${path}.food`, poolIds.length, (x, p, k) => {
    const pool = def.pools.find((q) => q.id === k);
    if (!pool) fail(p, `${defId} has no pool ${k}`);
    if (pool.resource !== 'food' && !(pool.resource === 'config' && configured === 'food')) fail(p, 'composition ledger on a non-food pool');
    const total = foodLedger(x, p);
    const held = ((m.buffers as Record<string, number>)[k] ?? 0) as number;
    if (Math.abs(total - held) > 1e-4 * Math.max(1, held)) fail(p, `food composition ${total} does not match the pool (${held})`);
  });
  const st = obj(m.status, `${path}.status`, ['code', 'resource', 'pool']);
  oneOf(st.code, `${path}.status.code`, STATUS_CODES);
  nullable(st.resource, `${path}.status.resource`, resId);
  nullable(st.pool, `${path}.status.pool`, (x, p) => str(x, p, 32));
  num(m.activity, `${path}.activity`, 0, 10);
  nonNeg(m.statusFor, `${path}.statusFor`);
  nonNeg(m.blockedTime, `${path}.blockedTime`);
  int(m.rr, `${path}.rr`, 0, 64);
  bool(m.passing, `${path}.passing`);
  nullable(m.stamp, `${path}.stamp`, (x, p) => str(x, p, 64));
  // Discriminated optional parts: present exactly when the definition has them.
  if (!!def.colony !== (m.colony !== undefined)) fail(`${path}.colony`, def.colony ? 'missing colony state' : 'not a colony');
  if (def.colony) {
    const c = obj(m.colony, `${path}.colony`, ['guild', 'vitality', 'population', 'dormant', 'feed', 'harvested', 'suitability']);
    if (c.guild !== def.colony.guild) fail(`${path}.colony.guild`, `expected ${def.colony.guild}`);
    num(c.vitality, `${path}.colony.vitality`, 0, 100);
    num(c.population, `${path}.colony.population`, 0, 100);
    bool(c.dormant, `${path}.colony.dormant`);
    num(c.feed, `${path}.colony.feed`, 0, 1);
    nonNeg(c.harvested, `${path}.colony.harvested`);
    num(c.suitability, `${path}.colony.suitability`, 0.5, 1.5);
  }
  if (!!def.beacon !== (m.beacon !== undefined)) fail(`${path}.beacon`, def.beacon ? 'missing beacon state' : 'not a beacon');
  if (def.beacon) {
    const b = obj(m.beacon, `${path}.beacon`, ['charge', 'cooldown']);
    num(b.charge, `${path}.beacon.charge`, 0, 100);
    num(b.cooldown, `${path}.beacon.cooldown`, 0, 600);
  }
  if (!!def.regulator !== (m.regulator !== undefined)) fail(`${path}.regulator`, def.regulator ? 'missing regulator programme' : 'not a regulator');
  if (def.regulator) {
    const r = obj(m.regulator, `${path}.regulator`, ['rules', 'nextRule', 'tier', 'tierReason']);
    arr(r.rules, `${path}.regulator.rules`, def.regulator.maxRules, (x, p) => {
      const ru = obj(x, p, ['id', 'name', 'watch', 'valve', 'compare', 'threshold', 'action', 'rate', 'hysteresis', 'tier', 'active']);
      str(ru.id, `${p}.id`, 16);
      str(ru.name, `${p}.name`, 80);
      const w = obj(ru.watch, `${p}.watch`, ['machine', 'pool']);
      str(w.machine, `${p}.watch.machine`, 64);
      str(w.pool, `${p}.watch.pool`, 32);
      str(ru.valve, `${p}.valve`, 64);
      oneOf(ru.compare, `${p}.compare`, ['below', 'above']);
      num(ru.threshold, `${p}.threshold`, 0, 1000);
      oneOf(ru.action, `${p}.action`, ['open', 'close', 'rate']);
      num(ru.rate, `${p}.rate`, 0, 5);
      num(ru.hysteresis, `${p}.hysteresis`, 0, 100);
      oneOf(ru.tier, `${p}.tier`, TIERS);
      bool(ru.active, `${p}.active`);
    });
    int(r.nextRule, `${path}.regulator.nextRule`, 1, 1e6);
    oneOf(r.tier, `${path}.regulator.tier`, TIERS);
    str(r.tierReason, `${path}.regulator.tierReason`, 200);
  }
  if (m.control !== undefined) {
    if (!def.valve) fail(`${path}.control`, 'only routing valves take regulator control');
    const c = obj(m.control, `${path}.control`, ['by', 'rule', 'open', 'rate', 'changedAt', 'override', 'reason']);
    str(c.by, `${path}.control.by`, 64);
    str(c.rule, `${path}.control.rule`, 16);
    bool(c.open, `${path}.control.open`);
    nullable(c.rate, `${path}.control.rate`, (x, p) => num(x, p, 0, 5));
    num(c.changedAt, `${path}.control.changedAt`, -1e9, time + 1e-6);
    bool(c.override, `${path}.control.override`);
    str(c.reason, `${path}.control.reason`, 200);
  }
  void id;
  return m;
}

const LINK_KEYS = ['id', 'source', 'sourcePort', 'target', 'targetPort', 'resource', 'waypoints', 'length', 'maxRate', 'paidCost', 'gifted', 'reinforced', 'flow', 'carried'] as const;

function linkShape(v: unknown, path: string): Record<string, unknown> {
  const l = obj(v, path, LINK_KEYS);
  str(l.id, `${path}.id`, 64);
  str(l.source, `${path}.source`, 64);
  str(l.sourcePort, `${path}.sourcePort`, 32);
  str(l.target, `${path}.target`, 64);
  str(l.targetPort, `${path}.targetPort`, 32);
  resId(l.resource, `${path}.resource`);
  arr(l.waypoints, `${path}.waypoints`, 16, (x, p) => vec3(x, p));
  num(l.length, `${path}.length`, 0, 200);
  num(l.maxRate, `${path}.maxRate`, 0, 10);
  num(l.paidCost, `${path}.paidCost`, 0, 1000);
  bool(l.gifted, `${path}.gifted`);
  bool(l.reinforced, `${path}.reinforced`);
  num(l.flow, `${path}.flow`, 0, 100);
  nonNeg(l.carried, `${path}.carried`);
  return l;
}

const REGION_KEYS = ['id', 'unlocked', 'hydration', 'nutrients', 'barrier', 'pressure', 'pathogen', 'recovery', 'recoveryTrend', 'prev', 'windows', 'derived'] as const;

function region(v: unknown, path: string, id: RegionId): void {
  const r = obj(v, path, REGION_KEYS);
  if (r.id !== id) fail(`${path}.id`, `expected ${id}`);
  bool(r.unlocked, `${path}.unlocked`);
  for (const k of ['hydration', 'nutrients', 'barrier', 'pressure', 'pathogen', 'recovery', 'recoveryTrend'] as const) num(r[k], `${path}.${k}`, 0, 100);
  const prev = obj(r.prev, `${path}.prev`, ['hydration', 'nutrients', 'barrier', 'pathogen', 'pressure']);
  for (const k of Object.keys(prev)) num(prev[k], `${path}.prev.${k}`, 0, 100);
  const w = obj(r.windows, `${path}.windows`, ['cursor', 'feedDelivered', 'feedDesired', 'waterDelivered', 'waterDesired', 'absorb', 'heal', 'mucus']);
  const feedLen = Math.round(ENVIRONMENT.feedWindowSeconds / SIM.dt);
  const sinkLen = Math.round(ENVIRONMENT.sinkWindowSeconds / SIM.dt);
  for (const k of ['feedDelivered', 'feedDesired', 'waterDelivered', 'waterDesired'] as const) {
    arr(w[k], `${path}.windows.${k}`, feedLen, (x, p) => nonNeg(x, p, 1e6));
    if ((w[k] as unknown[]).length !== feedLen) fail(`${path}.windows.${k}`, `expected ${feedLen} samples`);
  }
  for (const k of ['absorb', 'heal', 'mucus'] as const) {
    arr(w[k], `${path}.windows.${k}`, sinkLen, (x, p) => nonNeg(x, p, 1e6));
    if ((w[k] as unknown[]).length !== sinkLen) fail(`${path}.windows.${k}`, `expected ${sinkLen} samples`);
  }
  int(w.cursor, `${path}.windows.cursor`, 0, Math.max(feedLen, sinkLen) * 1000);
  const d = obj(r.derived, `${path}.derived`, ['F', 'W', 'a', 's', 'm', 'V', 'leak', 'vent', 'relief', 'host']);
  for (const k of Object.keys(d)) num(d[k], `${path}.derived.${k}`, -1e6, 1e6);
}

function ledger(v: unknown, path: string): void {
  const l = obj(v, path, ['sources', 'sinks', 'consumed', 'produced', 'foodIn', 'foodOut', 'foodDigested', 'biomassStart', 'biomassEarned', 'biomassSpent', 'biomassRefunded']);
  for (const k of ['sources', 'sinks', 'consumed', 'produced', 'biomassEarned', 'biomassSpent'] as const) rec(l[k], `${path}.${k}`, 256, (x, p) => nonNeg(x, p));
  for (const k of ['foodIn', 'foodOut', 'foodDigested'] as const) foodLedger(l[k], `${path}.${k}`);
  nonNeg(l.biomassStart, `${path}.biomassStart`);
  nonNeg(l.biomassRefunded, `${path}.biomassRefunded`);
}

function patch(v: unknown, path: string): Record<string, unknown> {
  const p = obj(v, path, ['id', 'region', 'kind', 'position', 'strength', 'anchor', 'coated', 'nest', 'rates']);
  str(p.id, `${path}.id`, 32);
  const r = regionId(p.region, `${path}.region`);
  oneOf(p.kind, `${path}.kind`, ['opportunist', 'filament', 'biofilm']);
  vec3(p.position, `${path}.position`);
  num(p.strength, `${path}.strength`, 0, 100);
  const anchor = anchorById(str(p.anchor, `${path}.anchor`, 64));
  if (!anchor || anchor.region !== r) fail(`${path}.anchor`, 'not an authored anchor of its region');
  num(p.coated, `${path}.coated`, 0, 600);
  bool(p.nest, `${path}.nest`);
  const rates = obj(p.rates, `${path}.rates`, ['growth', 'defence', 'coat', 'immune', 'decay']);
  for (const k of Object.keys(rates)) num(rates[k], `${path}.rates.${k}`, -1e3, 1e3);
  return p;
}

function finaleAttempt(v: unknown, path: string): void {
  const a = obj(v, path, ['attempt', 'success', 'time', 'metrics', 'interventions', 'weakest']);
  int(a.attempt, `${path}.attempt`, 1, 1e6);
  bool(a.success, `${path}.success`);
  nonNeg(a.time, `${path}.time`);
  arr(a.metrics, `${path}.metrics`, 32, (x, p) => {
    const m = obj(x, p, ['id', 'label', 'value', 'target', 'ok']);
    str(m.id, `${p}.id`, 48);
    str(m.label, `${p}.label`, 120);
    num(m.value, `${p}.value`);
    str(m.target, `${p}.target`, 32);
    bool(m.ok, `${p}.ok`);
  });
  int(a.interventions, `${path}.interventions`, 0, 1e6);
  str(a.weakest, `${path}.weakest`, 200);
}

const TOP_KEYS = ['version', 'seed', 'tick', 'time', 'rng', 'nextId', 'stage', 'biomass', 'adaptationPoints', 'regions', 'machines', 'links', 'patches', 'pathogen', 'immune', 'ledger', 'host', 'opening', 'director', 'progress', 'undo', 'stats', 'blueprints', 'adaptations', 'finale', 'sandbox', 'player'] as const;

/** Full validation of a candidate state. Returns null when valid, else the first problem. */
export function validateState(v: unknown): string | null {
  try {
    checkState(v);
    return null;
  } catch (err) {
    if (err instanceof Invalid) return `invalid save: ${err.message}`;
    return `invalid save: ${err instanceof Error ? err.message : String(err)}`;
  }
}

function checkState(v: unknown): void {
  const s = obj(v, 'state', TOP_KEYS);
  if (s.version !== WORLD_STATE_VERSION) fail('state.version', `expected ${WORLD_STATE_VERSION}`);
  str(s.seed, 'state.seed', 64);
  const tick = int(s.tick, 'state.tick', 0, 1e9);
  const time = num(s.time, 'state.time', 0, 1e9);
  if (Math.abs(time - tick * SIM.dt) > 1e-6) fail('state.time', 'does not match the tick count');
  arr(s.rng, 'state.rng', 4, (x, p) => int(x, p, 0, 0xffffffff));
  if ((s.rng as unknown[]).length !== 4) fail('state.rng', 'expected four uint32 words');
  const nextId = int(s.nextId, 'state.nextId', 1, 1e9);
  const stage = int(s.stage, 'state.stage', 1, 6);
  nonNeg(s.biomass, 'state.biomass', 1e7);
  int(s.adaptationPoints, 'state.adaptationPoints', 0, 1000);

  // Regions.
  const regions = obj(s.regions, 'state.regions', REGION_IDS);
  for (const r of REGION_IDS) region(regions[r], `state.regions.${r}`, r);
  const unlocked = (r: RegionId) => (regions[r] as Record<string, unknown>).unlocked === true;
  if (!unlocked('niche')) fail('state.regions.niche', 'the Safe Niche is always open');
  for (const r of REGION_IDS) if (unlocked(r) && REGIONS[r].stage > stage) fail(`state.regions.${r}.unlocked`, `opens at Stage ${REGIONS[r].stage}, save is at Stage ${stage}`);

  // Machines (shape + discriminated config) then references.
  const machines = rec(s.machines, 'state.machines', 2000, (x, p, k) => {
    const m = machine(x, p, time);
    if (m.id !== k) fail(`${p}.id`, 'does not match its key');
    if (!unlocked(m.region as RegionId)) fail(`${p}.region`, 'machine in a locked region');
    const def = MACHINES[m.defId as string]!;
    if (def.stage > stage && !m.gifted) fail(`${p}.defId`, `${def.id} unlocks at Stage ${def.stage}`);
  }) as Record<string, Record<string, unknown>>;
  const idNum = (id: string) => /^(?:m|l|bp|stamp|order)-(\d+)$/.exec(id);
  const checkId = (id: string, p: string) => {
    const mm = idNum(id);
    if (mm && Number(mm[1]) >= nextId) fail(p, `id ${id} is not below nextId ${nextId}`);
  };
  for (const [id, m] of Object.entries(machines)) {
    checkId(id, `state.machines.${id}`);
    const def = MACHINES[m.defId as string]!;
    if (m.regulator) {
      for (const ru of (m.regulator as { rules: { watch: { machine: string; pool: string }; valve: string }[] }).rules) {
        const w = machines[ru.watch.machine];
        if (!w) fail(`state.machines.${id}.regulator`, `watches missing machine ${ru.watch.machine}`);
        if (!MACHINES[w.defId as string]!.pools.some((q) => q.id === ru.watch.pool)) fail(`state.machines.${id}.regulator`, `watched pool ${ru.watch.pool} does not exist`);
        const valve = machines[ru.valve];
        if (!valve || !MACHINES[valve.defId as string]!.valve) fail(`state.machines.${id}.regulator`, `rule targets ${ru.valve}, which is not a routing valve`);
        if (valve.region !== m.region || w.region !== m.region) fail(`state.machines.${id}.regulator`, 'rule crosses regions');
      }
    }
    if (m.control) {
      const by = machines[(m.control as { by: string }).by];
      if (!by || !by.regulator) fail(`state.machines.${id}.control.by`, 'controller is not a regulator');
    }
    void def;
  }

  // Links: endpoints, ports, direction and type.
  const links = rec(s.links, 'state.links', 4000, (x, p, k) => {
    const l = linkShape(x, p);
    if (l.id !== k) fail(`${p}.id`, 'does not match its key');
    checkId(k, p);
    const src = machines[l.source as string];
    const dst = machines[l.target as string];
    if (!src || !dst) fail(p, 'endpoint machine missing');
    const sp = MACHINES[src.defId as string]!.ports.find((q) => q.id === l.sourcePort);
    const tp = MACHINES[dst.defId as string]!.ports.find((q) => q.id === l.targetPort);
    if (!sp || sp.direction !== 'out') fail(`${p}.sourcePort`, 'not an output port');
    if (!tp || tp.direction !== 'in') fail(`${p}.targetPort`, 'not an input port');
    const resOf = (port: { resource: string }, m: Record<string, unknown>) => (port.resource === 'config' ? (m.settings as { resource: string | null }).resource : port.resource);
    if (resOf(sp, src) !== l.resource || resOf(tp, dst) !== l.resource) fail(`${p}.resource`, 'port types do not match the link');
    if (src.region !== dst.region) fail(p, 'links cannot cross regions');
  }) as Record<string, Record<string, unknown>>;
  const inputs = new Set<string>();
  for (const l of Object.values(links)) {
    const key = `${l.target}/${l.targetPort}`;
    if (inputs.has(key)) fail(`state.links.${l.id}`, `input ${key} has two links`);
    inputs.add(key);
  }

  // Pathogens and immunity.
  const patchIds = new Set<string>();
  const perRegionCount: Record<string, number> = {};
  arr(s.patches, 'state.patches', 64, (x, p) => {
    const pt = patch(x, p);
    if (patchIds.has(pt.id as string)) fail(`${p}.id`, 'duplicate patch id');
    patchIds.add(pt.id as string);
    perRegionCount[pt.region as string] = (perRegionCount[pt.region as string] ?? 0) + 1;
    if (perRegionCount[pt.region as string]! > 8) fail(p, 'more than 8 patches in a region');
  });
  const pg = obj(s.pathogen, 'state.pathogen', ['highFor', 'cooldown', 'coatBudget', 'nextPatch', 'spreads']);
  perRegion(pg.highFor, 'state.pathogen.highFor');
  perRegion(pg.cooldown, 'state.pathogen.cooldown');
  perRegion(pg.coatBudget, 'state.pathogen.coatBudget');
  const nextPatch = int(pg.nextPatch, 'state.pathogen.nextPatch', 1, 1e9);
  for (const id of patchIds) {
    const mm = /^patch-(\d+)$/.exec(id);
    if (mm && Number(mm[1]) >= nextPatch) fail('state.patches', `${id} is not below nextPatch`);
  }
  arr(pg.spreads, 'state.pathogen.spreads', 2000, (x, p) => {
    const sp = obj(x, p, ['time', 'from', 'to', 'region']);
    nonNeg(sp.time, `${p}.time`);
    str(sp.from, `${p}.from`, 32);
    str(sp.to, `${p}.to`, 32);
    regionId(sp.region, `${p}.region`);
  });
  const im = obj(s.immune, 'state.immune', ['orders', 'emergencyHigh', 'offer', 'lastOfferAt', 'completed']);
  arr(im.orders, 'state.immune.orders', 8, (x, p) => {
    const o = obj(x, p, ['id', 'beacon', 'patch', 'region', 'path', 'phase', 't', 'eta', 'remaining', 'removed', 'emergency']);
    checkId(str(o.id, `${p}.id`, 32), `${p}.id`);
    nullable(o.beacon, `${p}.beacon`, (y, q) => str(y, q, 64));
    str(o.patch, `${p}.patch`, 32);
    regionId(o.region, `${p}.region`);
    arr(o.path, `${p}.path`, 128, (y, q) => vec3(y, q));
    oneOf(o.phase, `${p}.phase`, ['travel', 'suppress', 'retract']);
    nonNeg(o.t, `${p}.t`, 1000);
    num(o.eta, `${p}.eta`, 0, 60);
    num(o.remaining, `${p}.remaining`, 0, 100);
    num(o.removed, `${p}.removed`, 0, 100);
    bool(o.emergency, `${p}.emergency`);
  });
  perRegion(im.emergencyHigh, 'state.immune.emergencyHigh');
  nullable(im.offer, 'state.immune.offer', (x, p) => {
    const o = obj(x, p, ['region', 'patch', 'offeredAt']);
    regionId(o.region, `${p}.region`);
    str(o.patch, `${p}.patch`, 32);
    nonNeg(o.offeredAt, `${p}.offeredAt`);
  });
  nullable(im.lastOfferAt, 'state.immune.lastOfferAt', (x, p) => nonNeg(x, p));
  int(im.completed, 'state.immune.completed', 0, 1e9);

  ledger(s.ledger, 'state.ledger');

  // Host director and scheduler.
  const host = obj(s.host, 'state.host', ['event', 'quiet', 'succeeded', 'results', 'spilling', 'scheduler']);
  nullable(host.event, 'state.host.event', (x, p) => {
    const e = obj(x, p, ['id', 'phase', 'remaining', 'deliveredFood', 'deliveredWater', 'spilledFood', 'startedAt', 'target']);
    if (!EVENTS[str(e.id, `${p}.id`, 32)]) fail(`${p}.id`, 'unknown host event');
    oneOf(e.phase, `${p}.phase`, ['forecast', 'active', 'recovery']);
    num(e.remaining, `${p}.remaining`, -1, 1000);
    nonNeg(e.deliveredFood, `${p}.deliveredFood`);
    nonNeg(e.deliveredWater, `${p}.deliveredWater`);
    nonNeg(e.spilledFood, `${p}.spilledFood`);
    num(e.startedAt, `${p}.startedAt`, 0, time);
    nullable(e.target, `${p}.target`, (y, q) => str(y, q, 64));
  });
  bool(host.quiet, 'state.host.quiet');
  const succeeded = arr(host.succeeded, 'state.host.succeeded', 32, (x, p) => {
    if (!EVENTS[str(x, p, 32)]) fail(p, 'unknown host event');
  });
  if (new Set(succeeded).size !== succeeded.length) fail('state.host.succeeded', 'duplicates');
  arr(host.results, 'state.host.results', 40, (x, p) => {
    const r = obj(x, p, ['id', 'time', 'success', 'summary', 'struggled', 'reward']);
    str(r.id, `${p}.id`, 32);
    num(r.time, `${p}.time`, 0, time);
    bool(r.success, `${p}.success`);
    str(r.summary, `${p}.summary`, 600);
    arr(r.struggled, `${p}.struggled`, 4, (y, q) => regionId(y, q));
    oneOf(r.reward, `${p}.reward`, ['ap', 'biomass', 'none']);
  });
  bool(host.spilling, 'state.host.spilling');
  const sch = obj(host.scheduler, 'state.host.scheduler', ['nextAt', 'history', 'authoredDone']);
  nullable(sch.nextAt, 'state.host.scheduler.nextAt', (x, p) => nonNeg(x, p));
  arr(sch.history, 'state.host.scheduler.history', 16, (x, p) => {
    if (!EVENTS[str(x, p, 32)]) fail(p, 'unknown host event');
  });
  arr(sch.authoredDone, 'state.host.scheduler.authoredDone', 8, (x, p) => int(x, p, 1, 6));

  const op = obj(s.opening, 'state.opening', ['arrived', 'dropletDone', 'guidedSugarDone', 'mealScheduled']);
  for (const k of Object.keys(op)) bool(op[k], `state.opening.${k}`);

  const dir = obj(s.director, 'state.director', ['shown', 'since', 'messages', 'seq', 'lastAlertAt', 'pending']);
  rec(dir.shown, 'state.director.shown', 256, (x, p) => num(x, p, 0, time));
  rec(dir.since, 'state.director.since', 256, (x, p) => num(x, p, 0, time));
  const seq = int(dir.seq, 'state.director.seq', 0, 1e9);
  arr(dir.messages, 'state.director.messages', 24, (x, p) => {
    const m = obj(x, p, ['seq', 'id', 'text', 'time']);
    int(m.seq, `${p}.seq`, 0, seq);
    str(m.id, `${p}.id`, 48);
    str(m.text, `${p}.text`, 400);
    num(m.time, `${p}.time`, 0, time);
  });
  nullable(dir.lastAlertAt, 'state.director.lastAlertAt', (x, p) => num(x, p, 0, time));
  arr(dir.pending, 'state.director.pending', 64, (x, p) => {
    if (!DIRECTOR_LINES[str(x, p, 48)]) fail(p, 'unknown director line');
  });

  // Progress and progression consistency (reward state cannot be forged).
  const pr = obj(s.progress, 'state.progress', ['sugarDelivered', 'gatesCompleted', 'gateTimes', 'holds', 'firstBiomassAt', 'openGates', 'graces', 'guildsRewarded', 'regionUnlockedAt', 'scfaBaseline', 'discoveredNodes', 'lastSafeNode', 'apResetUsed']);
  perRegion(pr.sugarDelivered, 'state.progress.sugarDelivered');
  const gates = arr(pr.gatesCompleted, 'state.progress.gatesCompleted', 6, (x, p) => int(x, p, 1, 6)) as number[];
  gates.forEach((g, i) => {
    if (g !== i + 1) fail('state.progress.gatesCompleted', 'gates must complete in order 1, 2, 3 …');
  });
  const expectedStage = Math.min(6, gates.length + 1);
  if (stage !== expectedStage) fail('state.stage', `Stage ${stage} does not match ${gates.length} completed gates`);
  rec(pr.gateTimes, 'state.progress.gateTimes', 8, (x, p, k) => {
    const g = /^gate-(\d)$/.exec(k);
    if (!g || !gates.includes(Number(g[1]))) fail(p, 'time recorded for a gate that is not complete');
    num(x, p, 0, time);
  });
  rec(pr.holds, 'state.progress.holds', 16, (x, p) => nonNeg(x, p, 1e6));
  nullable(pr.firstBiomassAt, 'state.progress.firstBiomassAt', (x, p) => num(x, p, 0, time));
  arr(pr.openGates, 'state.progress.openGates', 16, (x, p) => str(x, p, 32));
  rec(pr.graces, 'state.progress.graces', 16, (x, p) => nonNeg(x, p, 1e6));
  arr(pr.guildsRewarded, 'state.progress.guildsRewarded', 4, (x, p) => oneOf(x, p, ['fibre', 'protein', 'defensive', 'generalist']));
  rec(pr.regionUnlockedAt, 'state.progress.regionUnlockedAt', 4, (x, p, k) => {
    regionId(k, p);
    num(x, p, 0, time);
  });
  nullable(pr.scfaBaseline, 'state.progress.scfaBaseline', (x, p) => nonNeg(x, p));
  const nodeIds = TRAVEL_NODES.map((n) => n.id);
  arr(pr.discoveredNodes, 'state.progress.discoveredNodes', nodeIds.length, (x, p) => oneOf(x, p, nodeIds));
  oneOf(pr.lastSafeNode, 'state.progress.lastSafeNode', nodeIds);
  bool(pr.apResetUsed, 'state.progress.apResetUsed');

  // Undo (the 10 s window): structural check only; the referenced entities may be gone.
  nullable(s.undo, 'state.undo', (x, p) => {
    const u = obj(x, p, ['kind', 'time'], ['machineId', 'linkId', 'cost', 'machine', 'links', 'refund', 'stamp', 'machineIds', 'linkIds']);
    const kind = oneOf(u.kind, `${p}.kind`, ['place', 'link', 'demolish', 'stamp']);
    num(u.time, `${p}.time`, 0, time);
    if (kind === 'place') str(u.machineId, `${p}.machineId`, 64);
    if (kind === 'link') str(u.linkId, `${p}.linkId`, 64);
    if (kind === 'place' || kind === 'link' || kind === 'stamp') nonNeg(u.cost, `${p}.cost`, 1e5);
    if (kind === 'demolish') {
      machine(u.machine, `${p}.machine`, time);
      arr(u.links, `${p}.links`, 64, (y, q) => linkShape(y, q));
      nonNeg(u.refund, `${p}.refund`, 1e5);
    }
    if (kind === 'stamp') {
      str(u.stamp, `${p}.stamp`, 64);
      arr(u.machineIds, `${p}.machineIds`, 8, (y, q) => str(y, q, 64));
      arr(u.linkIds, `${p}.linkIds`, 12, (y, q) => str(y, q, 64));
    }
  });

  const stats = obj(s.stats, 'state.stats', ['structuresGrown', 'linksGrown', 'materialDelivered', 'pathogensSuppressed', 'ordersDispatched', 'eventsBuffered']);
  for (const k of Object.keys(stats)) nonNeg(stats[k], `state.stats.${k}`);

  arr(s.blueprints, 'state.blueprints', 12, (x, p) => {
    const b = obj(x, p, ['id', 'name', 'machines', 'links']);
    str(b.id, `${p}.id`, 32);
    str(b.name, `${p}.name`, 32);
    const ms = arr(b.machines, `${p}.machines`, 8, (y, q) => {
      const bm = obj(y, q, ['defId', 'offset', 'yaw', 'settings']);
      const def = MACHINES[str(bm.defId, `${q}.defId`, 64)];
      if (!def || !def.buildable) fail(`${q}.defId`, 'not a buildable machine');
      vec3(bm.offset, `${q}.offset`, 100);
      num(bm.yaw, `${q}.yaw`, -100, 100);
      settings(bm.settings, `${q}.settings`, def);
    });
    arr(b.links, `${p}.links`, 12, (y, q) => {
      const bl = obj(y, q, ['from', 'fromPort', 'to', 'toPort', 'waypoints']);
      int(bl.from, `${q}.from`, 0, ms.length - 1);
      int(bl.to, `${q}.to`, 0, ms.length - 1);
      str(bl.fromPort, `${q}.fromPort`, 32);
      str(bl.toPort, `${q}.toPort`, 32);
      arr(bl.waypoints, `${q}.waypoints`, 16, (z, r) => vec3(z, r, 100));
    });
  });

  const adaptIds = ADAPTATIONS.map((a) => a.id as string);
  const adapts = arr(s.adaptations, 'state.adaptations', adaptIds.length, (x, p) => oneOf(x, p, adaptIds));
  if (new Set(adapts).size !== adapts.length) fail('state.adaptations', 'duplicates');

  // Final test (spec §11.1).
  const f = obj(s.finale, 'state.finale', ['status', 'forecastLeft', 'elapsed', 'attempt', 'samples', 'sampleCursor', 'sampleCount', 'interventions', 'result', 'history', 'wonAt', 'minimalIntervention']);
  const status = oneOf(f.status, 'state.finale.status', ['idle', 'forecast', 'running', 'won', 'failed']);
  num(f.forecastLeft, 'state.finale.forecastLeft', 0, FINALE.forecastSeconds + 60);
  num(f.elapsed, 'state.finale.elapsed', 0, FINALE.duration);
  const attempt = int(f.attempt, 'state.finale.attempt', 0, 1e6);
  const winLen = Math.round(FINALE.windowSeconds / SIM.dt);
  arr(f.samples, 'state.finale.samples', winLen, (x, p) => num(x, p, 0, 100));
  int(f.sampleCursor, 'state.finale.sampleCursor', 0, winLen);
  int(f.sampleCount, 'state.finale.sampleCount', 0, winLen);
  int(f.interventions, 'state.finale.interventions', 0, 1e6);
  nullable(f.result, 'state.finale.result', finaleAttempt);
  arr(f.history, 'state.finale.history', FINALE.historyCap, finaleAttempt);
  const wonAt = nullable(f.wonAt, 'state.finale.wonAt', (x, p) => num(x, p, 0, time));
  bool(f.minimalIntervention, 'state.finale.minimalIntervention');
  if (status !== 'idle' && !gates.includes(5)) fail('state.finale.status', 'the final test needs Stage 5 complete');
  if (status !== 'idle' && attempt < 1) fail('state.finale.attempt', 'a test in progress needs an attempt');
  if ((status === 'won' || wonAt !== null) !== gates.includes(6)) fail('state.finale', 'win state and Stage 6 completion disagree');
  if (status === 'won' && wonAt === null) fail('state.finale.wonAt', 'missing win time');
  if (status === 'failed' && (f.result === null || (f.result as { success: boolean }).success)) fail('state.finale.result', 'failed status needs a failed result');

  const sb = obj(s.sandbox, 'state.sandbox', ['active', 'goal', 'held', 'grace', 'lastResultAt', 'completed', 'startedAt']);
  const active = bool(sb.active, 'state.sandbox.active');
  int(sb.goal, 'state.sandbox.goal', 0, SANDBOX_GOALS.length - 1);
  nonNeg(sb.held, 'state.sandbox.held', 1e6);
  nonNeg(sb.grace, 'state.sandbox.grace', 1e6);
  num(sb.lastResultAt, 'state.sandbox.lastResultAt', 0, time);
  arr(sb.completed, 'state.sandbox.completed', 10_000, (x, p) => oneOf(x, p, SANDBOX_GOALS.map((g) => g.id)));
  nullable(sb.startedAt, 'state.sandbox.startedAt', (x, p) => num(x, p, 0, time));
  if (active && wonAt === null) fail('state.sandbox.active', 'the sandbox opens only after the final test is won');

  // Player pose (v8): finite, inside the world, in an open region.
  nullable(s.player, 'state.player', (x, p) => {
    const pl = obj(x, p, ['position', 'yaw', 'pitch']);
    arr(pl.position, `${p}.position`, 3, (c, cp) => num(c, cp, -400, 400));
    if ((pl.position as unknown[]).length !== 3) fail(`${p}.position`, 'expected [x, y, z]');
    num(pl.yaw, `${p}.yaw`, -1e4, 1e4);
    num(pl.pitch, `${p}.pitch`, -1.6, 1.6);
    const [px, , pz] = pl.position as number[];
    if (!unlocked(regionAtPoint(px!, pz!))) fail(`${p}.position`, 'inside a region that is not open yet');
  });
}
