/**
 * Storage backends for the SaveStore (spec §16): IndexedDB (preferred), a size-bounded
 * localStorage fallback, and an in-memory store used when the browser denies both (the UI then
 * says plainly that nothing outlives the tab). Each `put` is atomic per key: it either replaces
 * the whole record or leaves the previous one untouched and throws.
 */

/** One stored save: the encoded SaveCodec text plus display metadata (never trusted on load). */
export interface StoredRecord {
  slot: string;
  text: string;
  meta: SlotMeta;
}

/** What a slot list shows without decoding the whole save. */
export interface SlotMeta {
  /** Wall-clock ISO time of the write. */
  savedAt: string;
  stage: number;
  /** Simulated play time in seconds. */
  playtime: number;
  biomass: number;
  finale: string;
  sandbox: boolean;
  /** Run identifier (the world seed): ties the pre-test checkpoint to its run. */
  seed: string;
  bytes: number;
}

export type BackendKind = 'indexeddb' | 'localstorage' | 'memory';

export interface StorageBackend {
  readonly kind: BackendKind;
  get(slot: string): Promise<StoredRecord | null>;
  put(record: StoredRecord): Promise<void>;
  remove(slot: string): Promise<void>;
  /** Every stored slot id. */
  keys(): Promise<string[]>;
}

/** A write failed because the browser has no room (or refuses more). */
export class QuotaError extends Error {
  readonly kind = 'quota';
}

export function isQuotaError(err: unknown): boolean {
  if (err instanceof QuotaError) return true;
  const name = (err as { name?: string } | null)?.name ?? '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || (err as { code?: number } | null)?.code === 22;
}

function isRecord(v: unknown): v is StoredRecord {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.slot === 'string' && typeof r.text === 'string' && typeof r.meta === 'object' && r.meta !== null;
}

// ------------------------------------------------------------------ memory

export class MemoryBackend implements StorageBackend {
  readonly kind: BackendKind = 'memory';
  private readonly map = new Map<string, StoredRecord>();
  /** Test hook: throw this on the next put (quota/denied simulation). */
  failNextPut: Error | null = null;
  /** Test hook: corrupt what the next put stores (read-back verification). */
  corruptNextPut = false;

  async get(slot: string): Promise<StoredRecord | null> {
    const r = this.map.get(slot);
    return r ? { ...r, meta: { ...r.meta } } : null;
  }

  async put(record: StoredRecord): Promise<void> {
    if (this.failNextPut) {
      const e = this.failNextPut;
      this.failNextPut = null;
      throw e;
    }
    const copy = { ...record, meta: { ...record.meta } };
    if (this.corruptNextPut) {
      this.corruptNextPut = false;
      copy.text = copy.text.slice(0, Math.floor(copy.text.length / 2));
    }
    this.map.set(record.slot, copy);
  }

  async remove(slot: string): Promise<void> {
    this.map.delete(slot);
  }

  async keys(): Promise<string[]> {
    return [...this.map.keys()];
  }
}

// ------------------------------------------------------------------ localStorage (size-bounded)

/** Per-record and total budgets: well inside the ~5 MB most browsers allow per origin. */
export const LOCAL_RECORD_MAX = 1_500_000;
export const LOCAL_TOTAL_MAX = 4_200_000;
const LS_PREFIX = 'gut-feeling.save.';

export class LocalStorageBackend implements StorageBackend {
  readonly kind: BackendKind = 'localstorage';
  constructor(private readonly ls: Storage) {}

  /** Throws if the storage cannot be written at all (denied, disabled). */
  static probe(ls: Storage): void {
    const k = `${LS_PREFIX}__probe`;
    ls.setItem(k, '1');
    ls.removeItem(k);
  }

  async get(slot: string): Promise<StoredRecord | null> {
    const raw = this.ls.getItem(LS_PREFIX + slot);
    if (!raw) return null;
    try {
      const v: unknown = JSON.parse(raw);
      return isRecord(v) ? v : null;
    } catch {
      return null;
    }
  }

  private usedBytes(except: string): number {
    let n = 0;
    for (let i = 0; i < this.ls.length; i++) {
      const k = this.ls.key(i);
      if (!k || !k.startsWith(LS_PREFIX) || k === LS_PREFIX + except) continue;
      n += (this.ls.getItem(k)?.length ?? 0) + k.length;
    }
    return n;
  }

  async put(record: StoredRecord): Promise<void> {
    const raw = JSON.stringify(record);
    if (raw.length > LOCAL_RECORD_MAX) throw new QuotaError(`save is ${Math.round(raw.length / 1024)} KB; this browser's fallback storage allows ${Math.round(LOCAL_RECORD_MAX / 1024)} KB per slot`);
    if (this.usedBytes(record.slot) + raw.length > LOCAL_TOTAL_MAX) throw new QuotaError('browser storage for saves is full — delete a slot first');
    // setItem replaces the value atomically or throws (QuotaExceededError) leaving the old one.
    this.ls.setItem(LS_PREFIX + record.slot, raw);
  }

  async remove(slot: string): Promise<void> {
    this.ls.removeItem(LS_PREFIX + slot);
  }

  async keys(): Promise<string[]> {
    const out: string[] = [];
    for (let i = 0; i < this.ls.length; i++) {
      const k = this.ls.key(i);
      if (k && k.startsWith(LS_PREFIX) && !k.endsWith('__probe')) out.push(k.slice(LS_PREFIX.length));
    }
    return out;
  }
}

// ------------------------------------------------------------------ IndexedDB

const DB_NAME = 'gut-feeling';
const DB_VERSION = 1;
const STORE = 'saves';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'));
  });
}

export class IndexedDbBackend implements StorageBackend {
  readonly kind: BackendKind = 'indexeddb';
  private constructor(private readonly db: IDBDatabase) {}

  /** Open (or create) the database; rejects when IndexedDB is unavailable or denied. */
  static open(factory: IDBFactory, timeoutMs = 4000): Promise<IndexedDbBackend> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('IndexedDB did not open in time'));
        }
      }, timeoutMs);
      let open: IDBOpenDBRequest;
      try {
        open = factory.open(DB_NAME, DB_VERSION);
      } catch (err) {
        clearTimeout(timer);
        reject(err);
        return;
      }
      open.onupgradeneeded = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'slot' });
      };
      open.onsuccess = () => {
        clearTimeout(timer);
        if (settled) {
          open.result.close();
          return;
        }
        settled = true;
        const db = open.result;
        db.onversionchange = () => db.close();
        resolve(new IndexedDbBackend(db));
      };
      open.onerror = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(open.error ?? new Error('IndexedDB open failed'));
        }
      };
      open.onblocked = () => {
        /* another tab holds an older version; wait for the timeout */
      };
    });
  }

  async get(slot: string): Promise<StoredRecord | null> {
    const tx = this.db.transaction(STORE, 'readonly');
    const v: unknown = await req(tx.objectStore(STORE).get(slot));
    return isRecord(v) ? v : null;
  }

  /** One readwrite transaction: committed as a whole or aborted (previous record kept). */
  put(record: StoredRecord): Promise<void> {
    return new Promise((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = this.db.transaction(STORE, 'readwrite', { durability: 'strict' } as IDBTransactionOptions);
        tx.objectStore(STORE).put(record);
      } catch (err) {
        reject(err);
        return;
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('save transaction aborted'));
      tx.onerror = () => {
        /* abort follows */
      };
    });
  }

  remove(slot: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(slot);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('delete aborted'));
    });
  }

  async keys(): Promise<string[]> {
    const tx = this.db.transaction(STORE, 'readonly');
    const k = await req(tx.objectStore(STORE).getAllKeys());
    return k.filter((x): x is string => typeof x === 'string');
  }

  close(): void {
    this.db.close();
  }
}
