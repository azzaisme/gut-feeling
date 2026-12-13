/**
 * SaveStore (spec §16): three manual slots, an autosave and an independent pre-test checkpoint,
 * built on SaveCodec. Writes are atomic — a new snapshot is encoded, validated by a full decode,
 * written in one backend transaction and read back; until that succeeds the previous snapshot
 * stays in place (and is restored if the read-back disagrees). Storage denial and quota errors
 * come back as results with a reason; nothing here throws at the caller or pretends success.
 * Pure TypeScript apart from the backends it is handed (no DOM, no Three.js).
 */
import { MAX_SAVE_BYTES, decodeSave, encodeSave, type DecodeResult } from '../sim/SaveCodec';
import type { WorldState } from '../sim/WorldState';
import { IndexedDbBackend, LocalStorageBackend, MemoryBackend, isQuotaError, type BackendKind, type SlotMeta, type StorageBackend, type StoredRecord } from './Backends';

export type ManualSlot = 'slot1' | 'slot2' | 'slot3';
export type SlotId = ManualSlot | 'autosave' | 'checkpoint';
export const MANUAL_SLOTS: readonly ManualSlot[] = ['slot1', 'slot2', 'slot3'];
/** Slots Continue / Load may resume from (the checkpoint is only used by Retry). */
export const RESUMABLE_SLOTS: readonly SlotId[] = ['slot1', 'slot2', 'slot3', 'autosave'];
export const ALL_SLOTS: readonly SlotId[] = [...RESUMABLE_SLOTS, 'checkpoint'];

export const SLOT_LABELS: Readonly<Record<SlotId, string>> = {
  slot1: 'Slot 1',
  slot2: 'Slot 2',
  slot3: 'Slot 3',
  autosave: 'Autosave',
  checkpoint: 'Pre-test checkpoint',
};

/** Import limits (spec §16 "validate file type/size"). */
export const IMPORT_MAX_BYTES = MAX_SAVE_BYTES;
const IMPORT_TYPES = new Set(['', 'application/json', 'text/json', 'text/plain']);

export type SaveFailure = 'quota' | 'denied' | 'invalid' | 'verify' | 'busy';
export type SaveResult = { ok: true; meta: SlotMeta } | { ok: false; reason: SaveFailure; message: string };
export type LoadResult = { ok: true; state: WorldState; meta: SlotMeta; text: string } | { ok: false; message: string };

export interface SlotInfo {
  slot: SlotId;
  label: string;
  meta: SlotMeta | null;
}

export function isSlotId(v: unknown): v is SlotId {
  return typeof v === 'string' && (ALL_SLOTS as readonly string[]).includes(v);
}

/** Display metadata for a decoded state (the stored `meta` is never trusted for loading). */
export function metaFor(state: Readonly<WorldState>, savedAt: string, bytes: number): SlotMeta {
  return {
    savedAt,
    stage: state.stage,
    playtime: state.time,
    biomass: Math.round(state.biomass * 10) / 10,
    finale: state.finale.status,
    sandbox: state.sandbox.active,
    seed: state.seed,
    bytes,
  };
}

function sanitizeMeta(m: unknown): SlotMeta | null {
  if (typeof m !== 'object' || m === null) return null;
  const r = m as Record<string, unknown>;
  const n = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (typeof r.savedAt !== 'string' || r.savedAt.length > 64 || Number.isNaN(Date.parse(r.savedAt))) return null;
  if (!n(r.stage, 1, 6) || !n(r.playtime, 0, 1e9) || !n(r.biomass, 0, 1e7) || !n(r.bytes, 0, 1e9)) return null;
  if (typeof r.finale !== 'string' || r.finale.length > 16 || typeof r.sandbox !== 'boolean' || typeof r.seed !== 'string' || r.seed.length > 64) return null;
  return { savedAt: r.savedAt, stage: r.stage as number, playtime: r.playtime as number, biomass: r.biomass as number, finale: r.finale, sandbox: r.sandbox, seed: r.seed, bytes: r.bytes as number };
}

export class SaveStore {
  /** Serialises writes so an autosave and a manual save never interleave. */
  private chain: Promise<unknown> = Promise.resolve();
  private pending = 0;
  /** The last error that prevented opening persistent storage (shown in the save panel). */
  readonly openNote: string | null;

  constructor(readonly backend: StorageBackend, openNote: string | null = null, private readonly now: () => Date = () => new Date()) {
    this.openNote = openNote;
  }

  get kind(): BackendKind {
    return this.backend.kind;
  }

  /** True when saves survive a reload (IndexedDB or localStorage). */
  get persistent(): boolean {
    return this.backend.kind !== 'memory';
  }

  /** Resolves once every queued write has finished. */
  whenIdle(): Promise<void> {
    return this.chain.then(() => undefined);
  }

  /** True while a write is queued or running. */
  get busy(): boolean {
    return this.pending > 0;
  }

  /**
   * Open the best available store: IndexedDB → localStorage (size-bounded) → memory. Denials
   * (private modes, disabled storage, sandboxed iframes) are caught and reported, never thrown.
   */
  static async open(env: { indexedDB?: IDBFactory | null; localStorage?: () => Storage | null } = {}): Promise<SaveStore> {
    const notes: string[] = [];
    if (env.indexedDB) {
      try {
        return new SaveStore(await IndexedDbBackend.open(env.indexedDB));
      } catch (err) {
        notes.push(`IndexedDB unavailable (${err instanceof Error ? err.message : String(err)})`);
      }
    } else notes.push('IndexedDB unavailable');
    try {
      const ls = env.localStorage?.() ?? null;
      if (ls) {
        LocalStorageBackend.probe(ls);
        return new SaveStore(new LocalStorageBackend(ls), `${notes.join('; ')} — using the smaller local storage instead.`);
      }
      notes.push('local storage unavailable');
    } catch (err) {
      notes.push(`local storage denied (${err instanceof Error ? err.message : String(err)})`);
    }
    return new SaveStore(new MemoryBackend(), `${notes.join('; ')}. Saves last only until this tab closes — use Export to keep a copy.`);
  }

  private queue<T>(job: () => Promise<T>): Promise<T> {
    this.pending++;
    const run = this.chain.then(job, job);
    this.chain = run.catch(() => undefined);
    return run.finally(() => {
      this.pending--;
    });
  }

  /** Encode and atomically write a live state (a snapshot is taken synchronously, now). */
  save(slot: SlotId, state: Readonly<WorldState>): Promise<SaveResult> {
    let text: string;
    try {
      text = encodeSave(state, this.now().toISOString());
    } catch (err) {
      return Promise.resolve({ ok: false, reason: 'invalid', message: `could not encode the game: ${err instanceof Error ? err.message : String(err)}` });
    }
    return this.saveText(slot, text);
  }

  /**
   * Atomically write already-encoded save text: validate (full decode) → write in one backend
   * transaction → read back and compare. On any failure the previous snapshot is kept.
   */
  saveText(slot: SlotId, text: string): Promise<SaveResult> {
    return this.queue(async (): Promise<SaveResult> => {
      const decoded = decodeSave(text);
      if (!decoded.ok) return { ok: false, reason: 'invalid', message: `not saved: ${decoded.error}` };
      const meta = metaFor(decoded.state, decoded.savedAt ?? this.now().toISOString(), text.length);
      const record: StoredRecord = { slot, text, meta };
      let previous: StoredRecord | null = null;
      try {
        previous = await this.backend.get(slot);
      } catch {
        previous = null;
      }
      try {
        await this.backend.put(record);
      } catch (err) {
        if (isQuotaError(err)) return { ok: false, reason: 'quota', message: `not saved — browser storage is full (${err instanceof Error ? err.message : 'quota exceeded'}). Delete a slot or export your save.` };
        return { ok: false, reason: 'denied', message: `not saved — the browser refused to store it (${err instanceof Error ? err.message : String(err)}).` };
      }
      // Read back: only a byte-identical, decodable record counts as committed.
      let back: StoredRecord | null = null;
      try {
        back = await this.backend.get(slot);
      } catch {
        back = null;
      }
      if (!back || back.text !== text || !decodeSave(back.text).ok) {
        try {
          if (previous) await this.backend.put(previous);
          else await this.backend.remove(slot);
        } catch {
          /* best effort: the read-back already failed */
        }
        return { ok: false, reason: 'verify', message: 'not saved — the stored copy did not read back correctly; your previous save is kept.' };
      }
      return { ok: true, meta };
    });
  }

  /** Slot list with metadata (sanitised; display only). */
  async list(slots: readonly SlotId[] = ALL_SLOTS): Promise<SlotInfo[]> {
    const out: SlotInfo[] = [];
    for (const slot of slots) {
      let meta: SlotMeta | null = null;
      try {
        const r = await this.backend.get(slot);
        meta = r ? sanitizeMeta(r.meta) : null;
      } catch {
        meta = null;
      }
      out.push({ slot, label: SLOT_LABELS[slot], meta });
    }
    return out;
  }

  /** Fully decode and validate a slot. */
  async load(slot: SlotId): Promise<LoadResult> {
    let r: StoredRecord | null;
    try {
      r = await this.backend.get(slot);
    } catch (err) {
      return { ok: false, message: `could not read ${SLOT_LABELS[slot]}: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (!r) return { ok: false, message: `${SLOT_LABELS[slot]} is empty` };
    const d = decodeSave(r.text);
    if (!d.ok) return { ok: false, message: `${SLOT_LABELS[slot]} is damaged and cannot be loaded (${d.error})` };
    return { ok: true, state: d.state, meta: metaFor(d.state, d.savedAt ?? sanitizeMeta(r.meta)?.savedAt ?? new Date(0).toISOString(), r.text.length), text: r.text };
  }

  /** Raw text of a slot (Export); null when empty. */
  async rawText(slot: SlotId): Promise<string | null> {
    try {
      return (await this.backend.get(slot))?.text ?? null;
    } catch {
      return null;
    }
  }

  /** The newest slot that fully validates (main menu Continue). */
  async latestValid(): Promise<{ slot: SlotId; meta: SlotMeta } | null> {
    const infos = (await this.list(RESUMABLE_SLOTS)).filter((i) => i.meta).sort((a, b) => Date.parse(b.meta!.savedAt) - Date.parse(a.meta!.savedAt));
    for (const i of infos) {
      const l = await this.load(i.slot);
      if (l.ok) return { slot: i.slot, meta: l.meta };
    }
    return null;
  }

  remove(slot: SlotId): Promise<boolean> {
    return this.queue(async () => {
      try {
        await this.backend.remove(slot);
        return true;
      } catch {
        return false;
      }
    });
  }

  /**
   * The pre-test checkpoint of a run, if this browser holds it: same world seed, a forecast-phase
   * checkpoint taken no later than the state being resumed.
   */
  async checkpointFor(state: Readonly<WorldState>): Promise<string | null> {
    const l = await this.load('checkpoint');
    if (!l.ok) return null;
    if (l.state.seed !== state.seed || l.state.finale.status !== 'forecast' || l.state.time > state.time) return null;
    return l.text;
  }

  /**
   * Import a save file (spec §16): file type and size, then the full SaveCodec validation
   * (schema, version/migration, finite numbers, IDs, references, ranges). An invalid file is
   * rejected before anything is written, so the target slot keeps its current save.
   */
  async importFile(slot: SlotId, file: { name: string; type: string; size: number; text(): Promise<string> }): Promise<SaveResult> {
    const problem = checkImportFile(file);
    if (problem) return { ok: false, reason: 'invalid', message: problem };
    let text: string;
    try {
      text = await file.text();
    } catch (err) {
      return { ok: false, reason: 'invalid', message: `could not read the file (${err instanceof Error ? err.message : String(err)})` };
    }
    return this.importText(slot, text);
  }

  async importText(slot: SlotId, text: string): Promise<SaveResult> {
    if (text.length > IMPORT_MAX_BYTES) return { ok: false, reason: 'invalid', message: `rejected: the file is larger than ${Math.round(IMPORT_MAX_BYTES / 1048576)} MB` };
    const d: DecodeResult = decodeSave(text);
    if (!d.ok) return { ok: false, reason: 'invalid', message: `rejected: ${d.error}` };
    if (slot === 'checkpoint' && d.state.finale.status !== 'forecast') return { ok: false, reason: 'invalid', message: 'rejected: not a pre-test checkpoint' };
    // Re-encode the migrated, validated state so the slot always holds the current version.
    return this.saveText(slot, encodeSave(d.state, d.savedAt ?? this.now().toISOString()));
  }
}

/** File-level import checks (before reading the content). */
export function checkImportFile(file: { name: string; type: string; size: number }): string | null {
  if (!/\.json$/i.test(file.name) && !/\.gfsave$/i.test(file.name)) return 'rejected: choose a .json save file exported from GUT FEELING';
  if (!IMPORT_TYPES.has(file.type)) return `rejected: unexpected file type ${file.type}`;
  if (file.size <= 0) return 'rejected: the file is empty';
  if (file.size > IMPORT_MAX_BYTES) return `rejected: the file is larger than ${Math.round(IMPORT_MAX_BYTES / 1048576)} MB`;
  return null;
}

/** Suggested download name for an exported slot. */
export function exportFileName(slot: SlotId, meta: SlotMeta | null): string {
  const date = meta ? meta.savedAt.slice(0, 10) : 'save';
  return `gut-feeling-${slot}-stage${meta?.stage ?? 1}-${date}.json`;
}

/** Legacy key of the M6/M7 won-ecosystem save (format v7), migrated into the autosave once. */
export const LEGACY_ECOSYSTEM_KEY = 'gut-feeling.ecosystem.v7';

/**
 * Move a legacy won-ecosystem save into the autosave slot (through the v7 → v8 migration). The
 * legacy key is removed only after the new copy committed; an invalid legacy save is left alone.
 */
export async function migrateLegacy(store: SaveStore, ls: Storage | null): Promise<'none' | 'migrated' | 'kept' | 'invalid'> {
  if (!ls) return 'none';
  let text: string | null = null;
  try {
    text = ls.getItem(LEGACY_ECOSYSTEM_KEY);
  } catch {
    return 'none';
  }
  if (!text) return 'none';
  const existing = await store.list(['autosave']);
  if (existing[0]?.meta) return 'kept';
  const r = await store.importText('autosave', text);
  if (!r.ok) return 'invalid';
  try {
    ls.removeItem(LEGACY_ECOSYSTEM_KEY);
  } catch {
    /* keep it; the autosave holds the migrated copy */
  }
  return 'migrated';
}
