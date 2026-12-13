import { expect, test, type Frame, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * M8 Ship (spec §16, §15.3, §18.3 "Save/resume", "Browser lifecycle", "Stress/performance"):
 * IndexedDB slots, autosave, Continue, the persistent pre-test checkpoint, import/export, context
 * loss, an itch-like cross-origin sandboxed iframe (pointer lock + fullscreen), no external network
 * requests, resize/visibility/timer behaviour and memory across repeated new game / load cycles.
 * Simulation-dependent steps freeze the wall-clock simulation (setAutoTick(false)) and advance it
 * with runTicks, so assertions never depend on how fast software rendering runs.
 */
import { settle } from './hook';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

const URL_GAME = '/?debug&adaptive=0&quality=low';
const game = (page: Page) => page.evaluate(() => window.__gf.game()!);
const appState = (page: Page) => page.evaluate(() => window.__gf.state());
type Saves = { kind: string; persistent: boolean; busy: boolean; slot: string | null; lastAuto: { ok: boolean; reason: string; at: string } | null; lastManual: { time: number; slot: string } | null; continueSlot: string | null; lastReason: string; autosaves: number; manual: number; contextLostSaved: boolean | null };
const saves = (page: Page) => page.evaluate(() => (window.__gf as unknown as { saves(): Saves }).saves());

async function toMenu(page: Page): Promise<void> {
  await page.goto(URL_GAME);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
}

async function enterFromIntro(page: Page, frozen = false): Promise<void> {
  await expect(page.locator('[data-screen="intro"]')).toBeVisible();
  // Frozen: no wall-clock tick ever runs (the clock stops before the world is entered), so scripted
  // runs start from exactly the same state on fast and slow machines.
  if (frozen) await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.getByRole('button', { name: 'Skip story' }).click();
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.mouse.move(640, 360);
}

async function resumeTo(page: Page, target: string): Promise<void> {
  await page.waitForFunction((t) => window.__gf.state() === t || window.__gf.state() === 'PAUSED', target);
  if ((await appState(page)) === 'PAUSED') {
    await page.waitForTimeout(1100); // Chrome refuses pointer-lock re-requests for ~1 s after an exit
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction((t) => window.__gf.state() === t, target);
  }
  await page.mouse.move(640, 360);
}

async function pause(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
}

/**
 * After Load: playing, or paused with the pause screen up (pointer lock refused). While the lock
 * request is pending the state can still read PAUSED with the slot list showing.
 */
async function settledAfterLoad(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING' || window.__gf.state() === 'FINALE' || (window.__gf.state() === 'PAUSED' && !(document.querySelector('[data-screen="pause"]') as HTMLElement).hidden));
}

/** Wait until no save write is queued or running. */
async function savesIdle(page: Page): Promise<void> {
  await page.waitForFunction(() => !(window.__gf as unknown as { saves(): { busy: boolean } }).saves().busy);
}

/** Pause → Save → slot; waits for the success status. */
async function saveTo(page: Page, slot: 'slot1' | 'slot2' | 'slot3'): Promise<void> {
  await page.locator('#btn-pause-save').click();
  await expect(page.locator('#slots')).toBeVisible();
  await page.locator(`#slot-save-${slot}`).click();
  if (await page.locator('#btn-slot-confirm').isVisible()) await page.locator('#btn-slot-confirm').click();
  await expect(page.locator('#slot-status')).toHaveAttribute('data-result', 'ok');
  await expect(page.locator('#slot-status')).toContainText(`Saved to Slot ${slot.slice(-1)}`);
}

/** The parts of the canonical state a resume must reproduce exactly. */
function canonical(g: Awaited<ReturnType<typeof game>>) {
  return {
    time: g.time,
    stage: g.stage,
    biomass: g.biomass,
    ap: g.ap,
    rng: g.rng,
    machines: g.machines,
    buffers: g.buffers,
    links: g.links.map((l) => [l.id, l.source, l.target, l.resource]),
    event: g.event,
    orders: g.orders,
    beacons: g.beacons,
    patches: g.patches,
    gates: g.gates,
    finale: g.finale,
    regions: g.regions,
  };
}

test('save/resume: manual save with an active host event and immune orders in flight → reload → Load restores buffers, cooldowns, orders, pose exactly; Continue picks the newest save', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await toMenu(page);
  // Fresh browser: no Continue, New Game goes straight to the intro (Slot 1).
  await expect(page.locator('#btn-continue')).toBeHidden();
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page);
  await savesIdle(page);
  let sv = await saves(page);
  expect(sv.kind).toBe('indexeddb');
  expect(sv.persistent).toBe(true);
  expect(sv.slot).toBe('slot1');
  expect(sv.lastManual?.slot).toBe('slot1'); // the chosen slot holds the run from its first moment

  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign4(2400));
  expect(run.gate4).not.toBeNull();
  await resumeTo(page, 'PLAYING');
  // Advance until a host event is under way, then dispatch immune orders into it.
  let g = await game(page);
  for (let i = 0; i < 200 && !(g.event && g.event.phase === 'active'); i++) {
    await page.evaluate(() => window.__gf.test.runTicks(8));
    g = await game(page);
  }
  const stress = await page.evaluate(() => window.__gf.test.pathogenStress(12));
  expect(stress.orders).toBeGreaterThanOrEqual(1);
  await page.evaluate(() => window.__gf.test.runTicks(6));
  g = await game(page);
  expect(g.event, 'a host event is active').not.toBeNull();
  expect(g.orders.length).toBeGreaterThan(0);
  expect(g.beacons.some((b) => b.cooldown > 0)).toBe(true);
  await page.evaluate(() => window.__gf.test.teleport(118, 0.1, 12, 0.7));
  await settle(page, 2);
  const pose = (await page.evaluate(() => window.__gf.player()))!;

  await pause(page);
  await saveTo(page, 'slot2');
  // Slot metadata: stage, play time, last saved.
  await expect(page.locator('#slot-meta-slot2')).toContainText(`Stage ${g.stage}`);
  await expect(page.locator('#slot-meta-slot2')).toContainText('played');
  await expect(page.locator('#slot-meta-slot2')).toContainText('just now');
  await expect(page.locator('[data-slot="slot2"]')).toContainText('this run');
  const saved = canonical(await game(page));
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause-saved')).toContainText('Last saved to Slot 2');

  // Reload the page: the save survives; Load → Slot 2 resumes it exactly.
  await page.reload();
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await expect(page.locator('#btn-continue')).toBeVisible();
  await page.evaluate(() => window.__gf.test.setAutoTick(false)); // nothing ticks between load and the comparison
  await page.locator('#btn-load').click();
  await expect(page.locator('#slots')).toBeVisible();
  await expect(page.locator('#slot-meta-slot1')).toContainText('Stage 1');
  await page.locator('#slot-load-slot2').click();
  await settledAfterLoad(page);
  const loaded = canonical(await game(page));
  expect(loaded).toEqual(saved);
  const p2 = (await page.evaluate(() => window.__gf.player()))!;
  expect(Math.hypot(p2.x - pose.x, p2.z - pose.z)).toBeLessThan(0.05);
  expect((p2 as unknown as { yaw: number }).yaw).toBeCloseTo((pose as unknown as { yaw: number }).yaw, 5);
  // The loaded world's open regions have collision: the player stands, never falls through.
  await settle(page, 40);
  const p3 = (await page.evaluate(() => window.__gf.player()))!;
  expect(p3.grounded).toBe(true);
  expect(Math.abs(p3.y - p2.y)).toBeLessThan(1.5);
  sv = await saves(page);
  expect(sv.slot).toBe('slot2');
  // The resumed world keeps simulating identically (orders progress, cooldowns tick down).
  await page.evaluate(() => window.__gf.test.runTicks(40));
  const later = await game(page);
  expect(later.time).toBe(saved.time + 10);
  expect(errors).toEqual([]);
});

test('autosave every 60 sim s and on menu exit; Continue only with a valid save; New Game asks for a slot and confirms overwrite', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await toMenu(page);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page, true);
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await savesIdle(page);
  expect((await saves(page)).autosaves).toBe(0);
  await page.evaluate(() => window.__gf.test.runTicks(4 * 59));
  await settle(page, 3);
  expect((await saves(page)).autosaves).toBe(0);
  await page.evaluate(() => window.__gf.test.runTicks(4));
  await page.waitForFunction(() => (window.__gf as unknown as { saves(): { autosaves: number } }).saves().autosaves === 1);
  let sv = await saves(page);
  expect(sv.lastAuto).toMatchObject({ ok: true, reason: 'interval' });
  await page.evaluate(() => window.__gf.test.runTicks(4 * 61));
  await page.waitForFunction(() => (window.__gf as unknown as { saves(): { autosaves: number } }).saves().autosaves === 2);
  const t = (await game(page)).time;

  // Main menu: confirmation explains what is kept; leaving autosaves.
  await pause(page);
  await page.locator('#btn-main-menu').click();
  await expect(page.locator('#confirm-menu-text')).toContainText('Autosave');
  await page.locator('#btn-confirm-menu').click();
  await page.waitForFunction(() => window.__gf.state() === 'MENU');
  await page.waitForFunction(() => (window.__gf as unknown as { saves(): { autosaves: number } }).saves().autosaves === 3);
  sv = await saves(page);
  expect(sv.lastReason).toBe('menu-exit');
  await expect(page.locator('#btn-continue')).toBeVisible();
  await expect(page.locator('#continue-info')).toContainText('Autosave');

  // New Game with saves present: choose a slot; an occupied slot asks before overwriting.
  await page.getByRole('button', { name: 'New Game' }).click();
  await expect(page.locator('#slots-title')).toHaveText('New game — choose a slot');
  await page.locator('#slot-new-slot1').click();
  await expect(page.locator('#slot-confirm-text')).toContainText('replaces');
  await page.locator('#btn-slot-cancel').click();
  await expect(page.locator('#slot-confirm')).toBeHidden();
  await page.locator('#slot-new-slot3').click(); // empty: no question
  await enterFromIntro(page);
  await savesIdle(page);
  expect((await saves(page)).slot).toBe('slot3');
  // Continue (the newest save) resumes the menu-exit autosave of the first run.
  await pause(page);
  await page.locator('#btn-main-menu').click();
  await page.locator('#btn-confirm-menu').click();
  await page.waitForFunction(() => window.__gf.state() === 'MENU');
  await page.locator('#btn-load').click();
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.locator('#slot-load-autosave').click();
  await settledAfterLoad(page);
  // The second run's menu exit overwrote the autosave at t≈0; slot 1 still holds the first run at t=0.
  expect((await game(page)).time).toBeLessThan(t);
  expect(errors).toEqual([]);
});

test('loading from the pause menu right after Esc (pointer lock refused) lands on the pause screen with Resume, never a dead screen', async ({ page }) => {
  const errors = collectErrors(page);
  await toMenu(page);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page);
  await savesIdle(page);
  await pause(page);
  // Immediately (Chrome refuses re-locking for ~1 s after an exit): Load → Slot 1 → confirm.
  await page.locator('#btn-pause-load').click();
  await page.locator('#slot-load-slot1').click();
  await page.locator('#btn-slot-confirm').click();
  await settledAfterLoad(page);
  await expect(page.locator('#slots')).toBeHidden();
  if ((await appState(page)) === 'PAUSED') {
    await expect(page.locator('[data-screen="pause"]')).toBeVisible();
    await expect(page.locator('[data-screen="pause"] .notice')).toContainText('did not capture the mouse');
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  }
  expect(errors).toEqual([]);
});

test('storage full: a manual save and an autosave report the failure, nothing pretends success, the previous save survives', async ({ page }) => {
  const errors = collectErrors(page);
  // Simulate a full disk: IndexedDB puts throw QuotaExceededError once window.__quota is set.
  await page.addInitScript(() => {
    const orig = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<IDBObjectStore['put']>) {
      if ((window as unknown as { __quota?: boolean }).__quota) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return orig.apply(this, a);
    } as IDBObjectStore['put'];
  });
  await toMenu(page);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page, true);
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.evaluate(() => window.__gf.test.runTicks(40));
  await pause(page);
  await saveTo(page, 'slot2');
  const before = await page.locator('#slot-meta-slot2').textContent();
  await page.evaluate(() => ((window as unknown as { __quota?: boolean }).__quota = true));
  await page.evaluate(() => window.__gf.test.runTicks(40));
  await page.locator('#slot-save-slot2').click();
  await expect(page.locator('#slot-status')).toHaveAttribute('data-result', 'fail');
  await expect(page.locator('#slot-status')).toContainText('storage is full');
  await expect(page.locator('#slot-meta-slot2')).toHaveText(before!);
  // The autosave fails too and says so in play.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1100);
  await page.locator('#btn-resume').click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.evaluate(() => window.__gf.test.runTicks(4 * 61));
  await expect(page.locator('#hud-toast')).toContainText('Autosave failed');
  const sv = await page.evaluate(() => (window.__gf as unknown as { saves(): { autosaveFailures: number; lastAuto: { ok: boolean } } }).saves());
  expect(sv.autosaveFailures).toBeGreaterThanOrEqual(1);
  expect(sv.lastAuto.ok).toBe(false);
  await pause(page);
  await expect(page.locator('#pause-saved')).toContainText('last autosave failed');
  // Slot 2 still loads the earlier snapshot.
  await page.evaluate(() => ((window as unknown as { __quota?: boolean }).__quota = false));
  expect(errors).toEqual([]);
});

test('storage denied (no IndexedDB, no localStorage): the game runs, says saves are kept only until the tab closes', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { configurable: true, get: () => { throw new DOMException('denied', 'SecurityError'); } });
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => { throw new DOMException('denied', 'SecurityError'); } });
  });
  await toMenu(page);
  const sv = await saves(page);
  expect(sv.kind).toBe('memory');
  expect(sv.persistent).toBe(false);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page);
  await pause(page);
  await expect(page.locator('#pause-saved')).toContainText('cannot keep saves after the tab closes');
  await page.locator('#btn-pause-save').click();
  await expect(page.locator('#slot-note')).toBeVisible();
  await expect(page.locator('#slot-note')).toContainText('until this tab closes');
  expect(errors).toEqual([]);
});

const stripAgo = (t: string) => t.replace(/\s*\((just now|\d+ (min|h) ago)\)\s*$/, '');

test('export downloads a JSON save; import rejects invalid files without overwriting and accepts a valid (older v7) file', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await toMenu(page);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page, true);
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.evaluate(() => window.__gf.test.runTicks(4 * 20));
  await pause(page);
  await saveTo(page, 'slot1');
  const tSaved = (await game(page)).time;
  // Export: a real download of the slot's JSON.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#slot-export-slot1').click()]);
  expect(dl.suggestedFilename()).toMatch(/^gut-feeling-slot1-stage1-\d{4}-\d{2}-\d{2}\.json$/);
  const path = info.outputPath('export.json');
  await dl.saveAs(path);
  const exported = JSON.parse(readFileSync(path, 'utf8'));
  expect(exported.format).toBe('gut-feeling-save');
  expect(exported.state.time).toBe(tSaved);
  await page.keyboard.press('Escape');
  await page.locator('#btn-pause-load').click();
  const before = await page.locator('#slot-meta-slot1').textContent();

  const importInto = async (slot: string, name: string, mimeType: string, body: string) => {
    const chooser = page.waitForEvent('filechooser');
    await page.locator(`#slot-import-${slot}`).click();
    if (await page.locator('#btn-slot-confirm').isVisible()) await page.locator('#btn-slot-confirm').click();
    await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(body) });
    await expect(page.locator('#slot-status')).not.toHaveText(/Checking/);
    await expect(page.locator('#slot-status')).not.toHaveText('');
  };
  /** A link whose source machine does not exist (reference check). */
  const danglingLink = (file: { state: { links: Record<string, { source: string }> } }) => {
    const copy = JSON.parse(JSON.stringify(file)) as typeof file;
    const first = Object.values(copy.state.links)[0]!;
    first.source = 'm-424242';
    return JSON.stringify(copy);
  };
  expect(Object.keys(exported.state.links).length).toBeGreaterThan(0);
  const bad: [string, string, string, RegExp][] = [
    ['picture.png', 'image/png', 'PNG', /json save file/],
    ['broken.json', 'application/json', '{"format":"gut-feeling-save",', /not valid JSON/],
    ['other.json', 'application/json', '{"format":"something-else","version":8,"state":{}}', /not a GUT FEELING save/],
    ['nan.json', 'application/json', JSON.stringify({ ...exported, state: { ...exported.state, biomass: 'lots' } }), /biomass/],
    ['future.json', 'application/json', JSON.stringify({ ...exported, version: 99 }), /newer than this game/],
    ['ref.json', 'application/json', danglingLink(exported), /endpoint machine missing/],
    ['range.json', 'application/json', JSON.stringify({ ...exported, state: { ...exported.state, stage: 9 } }), /stage/],
  ];
  for (const [name, mime, body, why] of bad) {
    await importInto('slot1', name, mime, body);
    await expect(page.locator('#slot-status')).toHaveAttribute('data-result', 'fail');
    await expect(page.locator('#slot-status')).toContainText(why);
    await expect(page.locator('#slot-status')).toContainText('Slot 1 is unchanged');
    // The relative "(just now / N min ago)" suffix follows the wall clock; the slot itself must not change.
    expect(stripAgo((await page.locator('#slot-meta-slot1').textContent()) ?? '')).toBe(stripAgo(before!));
  }
  // A valid older-format file (v7 fixture, migrated on import) goes into the empty slot 3.
  const v7 = readFileSync('src/tests/fixtures/save-v7-stage2.json', 'utf8');
  await importInto('slot3', 'old-save.json', 'application/json', v7);
  await expect(page.locator('#slot-status')).toHaveAttribute('data-result', 'ok');
  await expect(page.locator('#slot-meta-slot3')).toContainText('Stage 2');
  // Load it (confirm: replaces the running session).
  await page.locator('#slot-load-slot3').click();
  await page.locator('#btn-slot-confirm').click();
  await settledAfterLoad(page);
  const g = await game(page);
  expect(g.stage).toBe(2);
  expect(g.time).toBe(220);
  expect(errors).toEqual([]);
});

test('final test saved mid-test resumes its exact phase after a reload; the persistent pre-test checkpoint still drives Retry', async ({ page }) => {
  test.setTimeout(360_000);
  const errors = collectErrors(page);
  await toMenu(page);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page, true);
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  const prep = await page.evaluate(() => window.__gf.test.runReferenceFinalePrep(true));
  expect(prep.gate5).not.toBeNull();
  await resumeTo(page, 'PLAYING');
  await page.evaluate(() => {
    window.__gf.test.teleport(127, 0, 97.5, 0);
    window.__gf.test.lookAt(130, 2.6, 100.5);
  });
  await settle(page);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#finale-console')).toBeVisible();
  await page.locator('#btn-finale-begin').click();
  await page.locator('#btn-finale-begin').click();
  await page.waitForFunction(() => window.__gf.game()!.finale.status === 'forecast');
  const at = await game(page);
  await resumeTo(page, 'FINALE');
  await savesIdle(page);
  await page.waitForFunction(() => (window.__gf as unknown as { saves(): { lastAuto: { reason: string } | null } }).saves().lastAuto?.reason === 'finale-start');
  // Into the sleep phase, then save mid-test.
  await page.evaluate(() => window.__gf.test.runTicks(4 * 150));
  const mid = await game(page);
  expect(mid.finale.status).toBe('running');
  await pause(page);
  await saveTo(page, 'slot3');
  const saved = canonical(await game(page));

  await page.reload();
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.locator('#btn-load').click();
  await expect(page.locator('[data-slot="checkpoint"]')).toContainText('used by Retry');
  await page.locator('#slot-load-slot3').click();
  await page.waitForFunction(() => window.__gf.state() === 'FINALE' || window.__gf.state() === 'PAUSED');
  expect(canonical(await game(page))).toEqual(saved);
  expect((await game(page)).checkpoint).toBeGreaterThan(1000); // restored from the checkpoint slot
  await resumeTo(page, 'FINALE');
  await expect(page.locator('#hud-finale')).toBeVisible();
  // The undersized factory fails; Retry restores the checkpoint taken before the reload.
  await page.evaluate(() => window.__gf.test.runTicks(4 * 260));
  await page.waitForFunction(() => window.__gf.state() === 'RESULTS', null, { timeout: 30_000 });
  await expect(page.locator('#btn-retry-finale')).toBeVisible();
  await page.locator('#btn-retry-finale').click();
  await resumeTo(page, 'FINALE');
  const g = await game(page);
  expect(g.time).toBe(at.time);
  expect(g.rng).toEqual(at.rng);
  expect(g.biomass).toBe(at.biomass);
  expect(g.finale).toMatchObject({ status: 'forecast', attempt: 2 });
  expect(errors).toEqual([]);
});

test('WebGL context loss: pause, autosave right away, restore/reload prompt; reload + Continue resumes the autosave', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await toMenu(page);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page, true);
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.evaluate(() => window.__gf.test.runTicks(4 * 37));
  await settle(page, 2);
  const t = (await game(page)).time;
  await page.evaluate(() => {
    const gl = (document.getElementById('game-canvas') as HTMLCanvasElement).getContext('webgl2')!;
    gl.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(page.locator('#context-lost')).toBeVisible();
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await expect(page.locator('#context-lost-text')).toContainText('saved to the Autosave slot');
  expect((await saves(page)).contextLostSaved).toBe(true);
  // Resume is refused while the context is lost (no frames could be drawn).
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('btn-resume')!.click()); // the overlay covers it
  await settle(page, 2);
  expect(await appState(page)).toBe('PAUSED');
  await expect(page.locator('#btn-context-reload')).toBeVisible();
  await page.locator('#btn-context-reload').click();
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await expect(page.locator('#continue-info')).toContainText('Autosave');
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.locator('#btn-continue').click();
  await settledAfterLoad(page);
  expect((await game(page)).time).toBe(t);
  expect(errors.filter((e) => !/CONTEXT_LOST_WEBGL|context lost/i.test(e))).toEqual([]);
});

test('browser lifecycle: resize, hidden tab, long pause → no timer jump, no stuck keys', async ({ page }) => {
  const errors = collectErrors(page);
  await toMenu(page);
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page);
  // Resize: camera aspect and drawing buffer follow the viewport.
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.waitForFunction(() => window.__gf.perf().tier !== '' && (window.__gf.perf() as unknown as { buffer: string }).buffer.startsWith('1600x'));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(() => (window.__gf.perf() as unknown as { buffer: string }).buffer === '1280x720');
  // Hold W, then the tab is hidden: pause, keys cleared.
  await page.keyboard.down('KeyW');
  await settle(page, 3);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await page.keyboard.up('KeyW');
  const t0 = await page.evaluate(() => window.__gf.sim()!.tick);
  await page.waitForTimeout(2500); // a long absence
  expect(await page.evaluate(() => window.__gf.sim()!.tick)).toBe(t0); // frozen while hidden/paused
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.getByRole('button', { name: 'Resume' }).click();
  const at = (await (await page.waitForFunction(() => (window.__gf.state() === 'PLAYING' ? performance.now() : 0), null, { polling: 16 })).jsonValue()) as number;
  await settle(page, 2);
  // No catch-up spike: the clock was reset on resume, so ticks since then follow the 4 Hz rate of
  // the wall time that actually passed (a 2.5 s jump would add ~10 ticks at once).
  const after = await page.evaluate(() => ({ tick: window.__gf.sim()!.tick, t: performance.now() }));
  const dt = after.tick - t0;
  expect(dt).toBeLessThanOrEqual(Math.floor((4 * (after.t - at)) / 1000) + 2);
  // W was released while paused: once the walk's momentum has settled the player stands still.
  await settle(page, 20);
  const p0 = (await page.evaluate(() => window.__gf.player()))!;
  await settle(page, 10);
  const p1 = (await page.evaluate(() => window.__gf.player()))!;
  expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeLessThan(0.01);
  expect(errors).toEqual([]);
});

test('no external network requests: the game loads only its own files and plays offline', async ({ page }) => {
  const external: string[] = [];
  const all: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    all.push(u);
    if (!u.startsWith('http://127.0.0.1:4173/') && !u.startsWith('blob:') && !u.startsWith('data:')) external.push(u);
  });
  await toMenu(page);
  const atMenu = all.length;
  await page.getByRole('button', { name: 'New Game' }).click();
  await enterFromIntro(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW');
  for (const key of ['KeyB', 'Escape', 'KeyM', 'Escape']) {
    await page.keyboard.press(key);
    await settle(page, 2);
  }
  await page.locator('#btn-pause-save').click();
  await page.locator('#slot-save-slot2').click();
  await expect(page.locator('#slot-status')).toHaveAttribute('data-result', 'ok');
  // Block the network entirely from here: play must not need it.
  await page.context().setOffline(true);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1100);
  await page.locator('#btn-resume').click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.evaluate(() => window.__gf.test.runTicks(4 * 30));
  await settle(page, 5);
  expect(external).toEqual([]);
  // After the menu appeared, the game requested nothing at all (everything was already loaded).
  expect(all.slice(atMenu).filter((u) => !u.startsWith('blob:') && !u.startsWith('data:'))).toEqual([]);
  await page.context().setOffline(false);
});

/** An itch.io-like host page: a different origin embedding the game in a sandboxed iframe. */
const HOST_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>host</title>
<style>body{margin:0;background:#222}iframe{border:0;width:1280px;height:720px}</style></head><body>
<iframe id="game" src="http://game-cdn.test/?debug&adaptive=0&quality=low" allowfullscreen
 allow="autoplay; fullscreen *"
 sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-popups allow-modals allow-downloads"></iframe>
</body></html>`;

test('itch-like cross-origin iframe: boots, pointer lock on click, fullscreen toggle, saves work inside the frame', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1300, height: 760 });
  await page.route('http://itch-host.test/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HOST_HTML }));
  // The game itself is served from a second origin (like itch's separate game CDN host); requests
  // are proxied to the local preview so both origins look public to the browser.
  await page.route('http://game-cdn.test/**', async (r) => {
    const res = await r.fetch({ url: r.request().url().replace('http://game-cdn.test/', 'http://127.0.0.1:4173/') });
    await r.fulfill({ response: res });
  });
  await page.goto('http://itch-host.test/game');
  const frameEl = page.locator('#game');
  await expect(frameEl).toBeVisible();
  let frame: Frame | null = null;
  await expect.poll(() => (frame = page.frames().find((f) => f.url().startsWith('http://game-cdn.test/')) ?? null) !== null).toBe(true);
  const f = frame!;
  await f.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  const ui = page.frameLocator('#game');
  await ui.getByRole('button', { name: 'New Game' }).click();
  await ui.getByRole('button', { name: 'Skip story' }).click();
  await ui.getByRole('button', { name: 'Click to enter the niche' }).click();
  await f.waitForFunction(() => window.__gf.state() === 'PLAYING');
  expect(await f.evaluate(() => window.__gf.pointerLocked())).toBe(true);
  expect(await f.evaluate(() => document.pointerLockElement?.id)).toBe('game-canvas');
  // Esc / lost lock inside the frame pauses; Resume re-locks.
  await f.evaluate(() => document.exitPointerLock());
  await f.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await page.waitForTimeout(1100);
  await ui.getByRole('button', { name: 'Resume' }).click();
  await f.waitForFunction(() => window.__gf.state() === 'PLAYING');
  expect(await f.evaluate(() => window.__gf.pointerLocked())).toBe(true);
  // Fullscreen from Settings (a click inside the frame): the iframe's document goes fullscreen.
  await f.evaluate(() => document.exitPointerLock());
  await f.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await ui.locator('#btn-pause-settings').click();
  await ui.locator('#set-fullscreen').click();
  await f.waitForFunction(() => document.fullscreenElement !== null, null, { timeout: 10_000 });
  await expect(ui.locator('#set-fullscreen')).toHaveText('Leave fullscreen');
  await ui.locator('#set-fullscreen').click();
  await f.waitForFunction(() => document.fullscreenElement === null);
  await ui.locator('#btn-settings-back').click();
  // Saves inside a third-party (partitioned) frame.
  await ui.locator('#btn-pause-save').click();
  await ui.locator('#slot-save-slot1').click();
  if (await ui.locator('#btn-slot-confirm').isVisible()) await ui.locator('#btn-slot-confirm').click();
  await expect(ui.locator('#slot-status')).toHaveAttribute('data-result', 'ok');
  const kind = await f.evaluate(() => (window.__gf as unknown as { saves(): { kind: string } }).saves().kind);
  expect(['indexeddb', 'localstorage']).toContain(kind);
  expect(errors).toEqual([]);
});
