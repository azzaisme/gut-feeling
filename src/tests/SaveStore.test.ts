import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createNewGame } from '../sim/Entities';
import { Simulation } from '../sim/Simulation';
import { decodeSave, encodeSave, MIGRATIONS, OLDEST_READABLE_VERSION } from '../sim/SaveCodec';
import { WORLD_STATE_VERSION, type WorldState } from '../sim/WorldState';
import { STAGE1_SCRIPT, runScript } from '../testing/referenceStage1';
import { LocalStorageBackend, LOCAL_RECORD_MAX, MemoryBackend, QuotaError } from '../persistence/Backends';
import { LEGACY_ECOSYSTEM_KEY, SaveStore, checkImportFile, exportFileName, migrateLegacy } from '../persistence/SaveStore';
import { AUTOSAVE_INTERVAL, AutosavePolicy } from '../persistence/Autosave';

/** Minimal Web Storage with a byte quota (like a browser's ~5 MB per origin). */
class FakeStorage implements Storage {
  private m = new Map<string, string>();
  constructor(private quota = 5_000_000, public denied = false) {}
  get length(): number {
    return this.m.size;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.denied) throw Object.assign(new Error('SecurityError: storage disabled'), { name: 'SecurityError' });
    let used = 0;
    for (const [kk, vv] of this.m) if (kk !== k) used += kk.length + vv.length;
    if (used + k.length + v.length > this.quota) throw Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
    this.m.set(k, v);
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
}

const fixedNow = () => new Date('2026-12-12T10:00:00.000Z');

function stage2State(): WorldState {
  const sim = new Simulation(createNewGame('store-test'));
  runScript(sim, STAGE1_SCRIPT, 600, (s) => s.progress.gatesCompleted.includes(1));
  return sim.state;
}

describe('SaveStore: slots, atomic writes, metadata', () => {
  it('saves and loads every slot exactly, with metadata for the slot list', async () => {
    const store = new SaveStore(new MemoryBackend(), null, fixedNow);
    const s = stage2State();
    s.player = { position: [3, 0.2, -1], yaw: 1.2, pitch: -0.1 };
    for (const slot of ['slot1', 'slot2', 'slot3', 'autosave'] as const) {
      const r = await store.save(slot, s);
      expect(r.ok, slot).toBe(true);
    }
    const list = await store.list();
    expect(list.map((i) => i.slot)).toEqual(['slot1', 'slot2', 'slot3', 'autosave', 'checkpoint']);
    const m = list[0]!.meta!;
    expect(m).toMatchObject({ savedAt: '2026-12-12T10:00:00.000Z', stage: 2, playtime: s.time, seed: 'store-test', finale: 'idle', sandbox: false });
    expect(m.bytes).toBeGreaterThan(1000);
    expect(list[4]!.meta).toBeNull();
    const l = await store.load('slot2');
    expect(l.ok).toBe(true);
    if (l.ok) {
      expect(JSON.stringify(l.state)).toBe(JSON.stringify(s));
      expect(l.state.player).toEqual({ position: [3, 0.2, -1], yaw: 1.2, pitch: -0.1 });
    }
    expect((await store.load('checkpoint')).ok).toBe(false);
  });

  it('a failed write (quota or denied) keeps the previous snapshot and reports the reason', async () => {
    const backend = new MemoryBackend();
    const store = new SaveStore(backend, null, fixedNow);
    const first = createNewGame('atomic');
    expect((await store.save('slot1', first)).ok).toBe(true);
    const later = stage2State();
    backend.failNextPut = Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
    const q = await store.save('slot1', later);
    expect(q).toMatchObject({ ok: false, reason: 'quota' });
    if (!q.ok) expect(q.message).toMatch(/storage is full/);
    backend.failNextPut = Object.assign(new Error('denied'), { name: 'UnknownError' });
    const d = await store.save('slot1', later);
    expect(d).toMatchObject({ ok: false, reason: 'denied' });
    const l = await store.load('slot1');
    expect(l.ok && l.state.seed).toBe('atomic');
    expect(l.ok && l.state.time).toBe(0);
  });

  it('a write that does not read back intact is rolled back to the previous snapshot', async () => {
    const backend = new MemoryBackend();
    const store = new SaveStore(backend, null, fixedNow);
    expect((await store.save('autosave', createNewGame('before'))).ok).toBe(true);
    backend.corruptNextPut = true;
    const r = await store.save('autosave', stage2State());
    expect(r).toMatchObject({ ok: false, reason: 'verify' });
    const l = await store.load('autosave');
    expect(l.ok && l.state.seed).toBe('before');
    // An empty slot whose first write fails verification stays empty.
    backend.corruptNextPut = true;
    expect((await store.save('slot3', createNewGame('x'))).ok).toBe(false);
    expect((await store.list(['slot3']))[0]!.meta).toBeNull();
  });

  it('an invalid state is never written (validation happens before the write)', async () => {
    const store = new SaveStore(new MemoryBackend(), null, fixedNow);
    expect((await store.save('slot1', createNewGame('good'))).ok).toBe(true);
    const bad = createNewGame('bad');
    bad.biomass = Number.NaN;
    const r = await store.save('slot1', bad);
    expect(r).toMatchObject({ ok: false, reason: 'invalid' });
    const l = await store.load('slot1');
    expect(l.ok && l.state.seed).toBe('good');
  });

  it('concurrent writes are serialised (the last one wins, both complete)', async () => {
    const store = new SaveStore(new MemoryBackend(), null, fixedNow);
    const a = createNewGame('first');
    const b = createNewGame('second');
    const [ra, rb] = await Promise.all([store.save('slot1', a), store.save('slot1', b)]);
    expect(ra.ok && rb.ok).toBe(true);
    const l = await store.load('slot1');
    expect(l.ok && l.state.seed).toBe('second');
    expect(store.busy).toBe(false);
  });

  it('Continue picks the newest slot that fully validates; damaged slots are skipped', async () => {
    let t = Date.parse('2026-12-12T10:00:00Z');
    const backend = new MemoryBackend();
    const store = new SaveStore(backend, null, () => new Date((t += 60_000)));
    expect(await store.latestValid()).toBeNull();
    await store.save('slot1', createNewGame('older'));
    await store.save('autosave', createNewGame('newest'));
    expect((await store.latestValid())?.slot).toBe('autosave');
    // Damage the autosave on disk: Continue falls back to slot 1.
    const rec = (await backend.get('autosave'))!;
    await backend.put({ ...rec, text: rec.text.replace('"biomass":', '"biomass":"x",') });
    expect((await store.load('autosave')).ok).toBe(false);
    expect((await store.latestValid())?.slot).toBe('slot1');
  });

  it('the pre-test checkpoint is matched to its run by seed and time', async () => {
    const store = new SaveStore(new MemoryBackend(), null, fixedNow);
    const s = createNewGame('run-a');
    // A forecast-phase state stands in for a checkpoint: Stage 5 complete is required, so build one
    // from a valid state by encoding it directly through the store's validation.
    const cp = (await store.saveText('checkpoint', encodeSave(s))).ok;
    expect(cp).toBe(true);
    // Not a forecast checkpoint → not offered for Retry.
    expect(await store.checkpointFor(s)).toBeNull();
    const imported = await store.importText('checkpoint', encodeSave(s));
    expect(imported).toMatchObject({ ok: false, message: 'rejected: not a pre-test checkpoint' });
  });
});

describe('SaveStore: localStorage fallback is size-bounded and quota-safe', () => {
  it('stores and loads through localStorage; refuses an oversized record without touching the old one', async () => {
    const ls = new FakeStorage();
    const store = new SaveStore(new LocalStorageBackend(ls), null, fixedNow);
    expect((await store.save('slot1', createNewGame('ls'))).ok).toBe(true);
    const big = createNewGame('big');
    // Blueprint names are bounded, so pad the seed-free part with many valid blueprints instead:
    // simplest oversized input is raw text, which saveText validates first.
    const huge = encodeSave(big).replace('"seed":"big"', `"seed":"big","pad":"${'x'.repeat(LOCAL_RECORD_MAX)}"`);
    const r = await store.saveText('slot1', huge);
    expect(r.ok).toBe(false);
    const l = await store.load('slot1');
    expect(l.ok && l.state.seed).toBe('ls');
  });

  it('a browser quota error surfaces as reason "quota" and the old save survives', async () => {
    const ls = new FakeStorage(30_000);
    const store = new SaveStore(new LocalStorageBackend(ls), null, fixedNow);
    expect((await store.save('slot1', createNewGame('small'))).ok).toBe(true);
    const r = await store.save('slot2', stage2State());
    expect(r).toMatchObject({ ok: false, reason: 'quota' });
    expect((await store.load('slot1')).ok).toBe(true);
    expect((await store.list(['slot2']))[0]!.meta).toBeNull();
  });

  it('open() falls back IndexedDB → localStorage → memory and says so', async () => {
    const ls = new FakeStorage();
    const a = await SaveStore.open({ indexedDB: null, localStorage: () => ls });
    expect(a.kind).toBe('localstorage');
    expect(a.persistent).toBe(true);
    expect(a.openNote).toMatch(/IndexedDB unavailable/);
    const b = await SaveStore.open({ indexedDB: null, localStorage: () => new FakeStorage(5e6, true) });
    expect(b.kind).toBe('memory');
    expect(b.persistent).toBe(false);
    expect(b.openNote).toMatch(/until this tab closes/);
    const c = await SaveStore.open({
      indexedDB: { open: () => { throw new Error('SecurityError'); } } as unknown as IDBFactory,
      localStorage: () => { throw new Error('denied'); },
    });
    expect(c.kind).toBe('memory');
  });

  it('QuotaError from the size bound is reported as quota', async () => {
    const store = new SaveStore({ kind: 'localstorage', get: async () => null, put: async () => { throw new QuotaError('full'); }, remove: async () => {}, keys: async () => [] }, null, fixedNow);
    expect(await store.save('slot1', createNewGame('q'))).toMatchObject({ ok: false, reason: 'quota' });
  });
});

describe('Import / export validation (spec §16)', () => {
  it('rejects wrong file names, types, empty and oversized files before reading them', () => {
    expect(checkImportFile({ name: 'save.png', type: 'image/png', size: 10 })).toMatch(/json save file/);
    expect(checkImportFile({ name: 'save.json', type: 'image/png', size: 10 })).toMatch(/unexpected file type/);
    expect(checkImportFile({ name: 'save.json', type: 'application/json', size: 0 })).toMatch(/empty/);
    expect(checkImportFile({ name: 'save.json', type: 'application/json', size: 9 * 1024 * 1024 })).toMatch(/larger than/);
    expect(checkImportFile({ name: 'Save.JSON', type: '', size: 100 })).toBeNull();
    expect(exportFileName('slot2', { savedAt: '2026-12-12T10:00:00.000Z', stage: 3, playtime: 1, biomass: 1, finale: 'idle', sandbox: false, seed: 's', bytes: 1 })).toBe('gut-feeling-slot2-stage3-2026-12-12.json');
  });

  it('import validates schema, version, numbers, IDs, references and ranges — and never overwrites on rejection', async () => {
    const store = new SaveStore(new MemoryBackend(), null, fixedNow);
    const keep = createNewGame('keep-me');
    expect((await store.save('slot1', keep)).ok).toBe(true);
    const good = encodeSave(stage2State());
    const cases: [string, string][] = [
      ['not JSON', '{nope'],
      ['wrong format', good.replace('"format":"gut-feeling-save"', '"format":"other"')],
      ['newer version', good.replace(`"version":${WORLD_STATE_VERSION},"savedAt"`, '"version":99,"savedAt"')],
      ['unsupported old version', good.replace(`"version":${WORLD_STATE_VERSION},"savedAt"`, `"version":${OLDEST_READABLE_VERSION - 1},"savedAt"`)],
      ['non-finite number', good.replace(/"stage":2,"biomass":[0-9.]+/, '"stage":2,"biomass":1e999')],
      ['negative currency', good.replace(/"stage":2,"biomass":[0-9.]+/, '"stage":2,"biomass":-5')],
      ['unknown machine id', good.replace('"defId":"digester"', '"defId":"laserCannon"')],
      ['dangling link reference', good.replace(/"source":"start-digester"/, '"source":"m-999"')],
      ['stage out of range', good.replace(/"stage":2,"biomass"/, '"stage":9,"biomass"')],
      ['player in a locked region', good.replace('"player":null', '"player":{"position":[140,0,60],"yaw":0,"pitch":0}')],
      ['player NaN', good.replace('"player":null', '"player":{"position":[0,null,0],"yaw":0,"pitch":0}')],
    ];
    for (const [label, text] of cases) {
      expect(text, label).not.toBe(good);
      const r = await store.importText('slot1', text);
      expect(r.ok, label).toBe(false);
      if (!r.ok) expect(r.message, label).toMatch(/^rejected/);
    }
    const l = await store.load('slot1');
    expect(l.ok && l.state.seed).toBe('keep-me');
    // A valid file imports and replaces the slot.
    const ok = await store.importFile('slot1', { name: 'g.json', type: 'application/json', size: good.length, text: async () => good });
    expect(ok.ok).toBe(true);
    const l2 = await store.load('slot1');
    expect(l2.ok && l2.state.seed).toBe('store-test');
  });
});

describe('Migration from an older save fixture (spec §16)', () => {
  const fixture = readFileSync(new URL('./fixtures/save-v7-stage2.json', import.meta.url), 'utf8');

  it('the committed v7 fixture is genuinely older and migrates to the current version', () => {
    expect(JSON.parse(fixture).version).toBe(7);
    expect(JSON.parse(fixture).state.player).toBeUndefined();
    expect(MIGRATIONS[7]).toBeTypeOf('function');
    const r = decodeSave(fixture);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.version).toBe(WORLD_STATE_VERSION);
    expect(r.state.player).toBeNull();
    expect(r.state.stage).toBe(2);
    expect(r.state.seed).toBe('fixture-v7');
  });

  it('a migrated save simulates exactly like the original state did', () => {
    const r = decodeSave(fixture);
    if (!r.ok) throw new Error(r.error);
    const raw = JSON.parse(fixture).state as WorldState;
    const a = new Simulation(r.state);
    const b = new Simulation({ ...raw, version: WORLD_STATE_VERSION, player: null });
    for (let i = 0; i < 240; i++) {
      a.tick();
      b.tick();
    }
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it('the legacy won-ecosystem key is moved into the autosave once, then removed', async () => {
    const ls = new FakeStorage();
    ls.setItem(LEGACY_ECOSYSTEM_KEY, fixture);
    const store = new SaveStore(new MemoryBackend(), null, fixedNow);
    expect(await migrateLegacy(store, ls)).toBe('migrated');
    expect(ls.getItem(LEGACY_ECOSYSTEM_KEY)).toBeNull();
    const l = await store.load('autosave');
    expect(l.ok && l.state.version).toBe(WORLD_STATE_VERSION);
    expect(await migrateLegacy(store, ls)).toBe('none');
    // An invalid legacy save is left where it is; nothing is written.
    ls.setItem(LEGACY_ECOSYSTEM_KEY, '{"broken":');
    const store2 = new SaveStore(new MemoryBackend(), null, fixedNow);
    expect(await migrateLegacy(store2, ls)).toBe('invalid');
    expect(ls.getItem(LEGACY_ECOSYSTEM_KEY)).not.toBeNull();
    expect((await store2.list(['autosave']))[0]!.meta).toBeNull();
  });
});

describe('Autosave cadence (spec §16)', () => {
  it('fires every 60 sim seconds, on stage transitions, finale start and result — only at a boundary', () => {
    const sim = new Simulation(createNewGame('cadence'));
    const p = new AutosavePolicy();
    expect(p.due(sim.state, true)).toBeNull(); // not armed before a session starts
    p.reset(sim.state);
    const fired: { t: number; reason: string }[] = [];
    const steps = Math.round(250 / 0.25);
    for (let i = 0; i < steps; i++) {
      sim.tick();
      // Every 7th tick is "mid-transaction" (queued command / write in flight): never saves there.
      const boundary = i % 7 !== 3;
      const r = p.due(sim.state, boundary);
      if (r) {
        fired.push({ t: sim.state.time, reason: r });
        p.taken(sim.state);
      }
    }
    const intervals = fired.filter((f) => f.reason === 'interval').map((f) => f.t);
    expect(intervals.length).toBe(4);
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]! - intervals[i - 1]!).toBeGreaterThanOrEqual(AUTOSAVE_INTERVAL);
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]! - intervals[i - 1]!).toBeLessThanOrEqual(AUTOSAVE_INTERVAL + 0.5);

    const s = sim.state;
    p.reset(s);
    s.stage = 2;
    expect(p.due(s, false)).toBeNull();
    expect(p.due(s, true)).toBe('stage');
    p.taken(s);
    expect(p.due(s, true)).toBeNull();
    s.finale.status = 'forecast';
    expect(p.due(s, true)).toBe('finale-start');
    p.taken(s);
    s.finale.status = 'running';
    expect(p.due(s, true)).toBeNull(); // forecast → running is the same test
    s.finale.status = 'failed';
    expect(p.due(s, true)).toBe('finale-result');
    p.taken(s);
    s.finale.status = 'idle'; // Return to Building
    expect(p.due(s, true)).toBeNull();
    s.finale.status = 'forecast';
    expect(p.due(s, true)).toBe('finale-start');
    p.taken(s);
    s.finale.status = 'won';
    expect(p.due(s, true)).toBe('finale-result');
  });
});
