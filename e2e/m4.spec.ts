import { expect, test, type Page } from '@playwright/test';

/**
 * M4 recovery and immunity browser tests: once Stage 3 opens the basin's south ring, sprint into the
 * distal colon (real controller + collision), find its landing node, select the precharged demo
 * beacon by aiming at it and pick a ✹ patch on the map (M) — a real immune order with 3 white blood
 * cells; the inspector (E) then shows the charge spent, the cooldown and the target list with ETA and
 * expected reduction; a second order is rejected before any charge is debited. The second test grows
 * the reference distal factory (real commands), whose enzyme gland and sugar line *charge* the beacon
 * from real resources, dispatches orders, and completes Stage 4 from gameplay predicates. The test
 * bridge exists only in the e2e build.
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

const game = (page: Page) => page.evaluate(() => window.__gf.game()!);

async function newGame(page: Page): Promise<void> {
  await page.goto('/?debug&adaptive=0&quality=low');
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await page.getByRole('button', { name: 'New Game' }).click();
  await page.getByRole('button', { name: 'Skip story' }).click();
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.mouse.move(640, 360);
}

async function resume(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING' || window.__gf.state() === 'PAUSED');
  if ((await page.evaluate(() => window.__gf.state())) === 'PAUSED') {
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  }
  await page.mouse.move(640, 360);
}

test('distal colon: walk in after Stage 3, select the demo beacon, target a patch on the map, cells dispatched; inspector shows charge, cooldown and ETA', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await newGame(page);
  const programsAtPlay = await page.evaluate(() => window.__gf.perf().programs);
  expect((await game(page)).distalVisible).toBe(false);
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
  expect(run.gate3).not.toBeNull();
  const g0 = await game(page);
  expect(g0.unlocked).toEqual(['niche', 'villus', 'basin', 'distal']);
  expect(g0.stage).toBe(4);
  expect(g0.slots.slice(0, 4)).toEqual(['mucusGland', 'defensiveColony', 'immuneBeacon', 'reliefOutlet']);
  expect(g0.beacons).toEqual([expect.objectContaining({ id: 'd-demo-beacon', charge: 100, gifted: true })]);

  // Sprint south from the domed chamber through the open south ring and the corridor.
  await page.evaluate(() => window.__gf.test.teleport(125, 0, 12, Math.PI));
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__gf.player()!.z > 42.5, null, { timeout: 60_000, polling: 100 });
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  await page.waitForFunction(() => {
    const g = window.__gf.game()!;
    return g.region === 'distal' && g.distalVisible && g.discoveredNodes.includes('node-distal') && (g.pathogenViews?.patches ?? 0) >= 4;
  }, null, { timeout: 30_000, polling: 100 });
  const here = await game(page);
  expect(here.region).toBe('distal');
  expect(here.distalVisible).toBe(true);
  expect(here.discoveredNodes).toContain('node-distal');
  await expect(page.locator('.region-title')).toContainText('Distal Colon');
  // Patches are drawn (instanced, by kind) with their halos.
  expect(here.pathogenViews!.patches).toBeGreaterThanOrEqual(4);

  // Aim at the demo beacon (selects it), open the map and click the strongest distal patch.
  await page.evaluate(() => {
    window.__gf.test.teleport(138, 0, 50.5, 0);
    window.__gf.test.lookAt(138, 1.6, 55.5);
  });
  await settle(page);
  await expect(page.locator('#hud-prompt')).toContainText('charge 100%');
  await page.keyboard.press('KeyM');
  await expect(page.locator('#region-map')).toBeVisible();
  await expect(page.locator('#map-targeting')).toContainText('Immune support');
  const target = (await game(page)).patches.filter((p) => p.region === 'distal').sort((a, b) => b.strength - a.strength)[0]!;
  const before = target.strength;
  await page.locator(`svg g[data-patch="${target.id}"]`).click();
  await resume(page);
  const g1 = await game(page);
  expect(g1.orders).toHaveLength(1);
  expect(g1.orders[0]).toMatchObject({ beacon: 'd-demo-beacon', patch: target.id, region: 'distal', emergency: false });
  // M13: on software GL a frame can take 0.3–0.8 s, so the 3–6 s trip may already be over by the
  // time the test reads it back; the ETA is checked whenever the cells are still travelling.
  expect(['travel', 'suppress']).toContain(g1.orders[0]!.phase);
  if (g1.orders[0]!.phase === 'travel') {
    expect(g1.orders[0]!.eta).toBeGreaterThanOrEqual(3);
    expect(g1.orders[0]!.eta).toBeLessThanOrEqual(6);
  }
  expect(g1.beacons[0]!.charge).toBe(0);
  expect(g1.beacons[0]!.cooldown).toBeGreaterThan(40);
  await expect(page.locator('#hud-immune')).toContainText(/3 white blood cells, ETA|surrounding the patch/);
  // The cells travel, surround the patch and suppress it (2/s).
  await page.waitForFunction(() => window.__gf.game()!.orders[0]?.phase === 'suppress', null, { timeout: 20_000, polling: 100 });
  expect((await game(page)).pathogenViews!.cells).toBe(3);
  // Suppression is 2/s of simulation time: wait on the patch itself, not on the wall clock.
  await page.waitForFunction(([id, b]) => {
    const p = window.__gf.game()!.patches.find((x) => x.id === id);
    return (p ? p.strength : 0) < b - 4;
  }, [target.id, before] as [string, number], { timeout: 60_000, polling: 100 });
  const g2 = await game(page);
  const now = g2.patches.find((p) => p.id === target.id);
  expect(now ? now.strength : 0).toBeLessThan(before - 4);

  // Inspector (E): charge spent, cooldown, target list with ETA / expected reduction; a second order
  // is rejected before any charge is debited.
  await page.evaluate(() => window.__gf.test.lookAt(138, 1.6, 55.5));
  await page.keyboard.press('KeyE');
  await expect(page.locator('#inspector')).toBeVisible();
  await expect(page.locator('#insp-beacon-charge')).toContainText('cooling down');
  await expect(page.locator('#insp-targets')).toContainText('cooling down');
  const other = (await game(page)).patches.find((p) => p.region === 'basin')!;
  const rejected = await page.evaluate((pid) => window.__gf.test.command({ type: 'SendImmuneOrder', beacon: 'd-demo-beacon', patch: pid }), other.id);
  expect(rejected[0]!.ok).toBe(false);
  expect(rejected[0]!.reason).toMatch(/cooling down/);
  expect((await game(page)).beacons[0]!.charge).toBe(0);
  await page.keyboard.press('Escape');
  await resume(page);
  // No shader compiled during play (patches, halos, cells, films and the distal hall were warmed).
  expect(await page.evaluate(() => window.__gf.perf().programs)).toBe(programsAtPlay);
  expect(errors).toEqual([]);
});

test('Stage 4 completes from gameplay predicates: the distal factory charges the beacon from real enzyme and sugar and dispatches orders', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await newGame(page);
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign4(2400));
  for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
  expect(run.gate3).not.toBeNull();
  expect(run.gate4).not.toBeNull();
  expect(run.gate4!).toBeGreaterThanOrEqual(20 * 60); // M5 balance fix: the untended distal colon plateaus instead of collapsing
  expect(run.gate4!).toBeLessThanOrEqual(34 * 60);
  const g = await game(page);
  expect(g.gates).toEqual([1, 2, 3, 4]);
  expect(g.stage).toBe(5);
  expect(g.openGates).toContain('outlet-console');
  // The beacon was recharged from real enzyme and sugar (beyond the one gifted demo charge) and
  // several orders went out; both colon regions are healed.
  expect(g.consumed.enzyme).toBeGreaterThan(2.4);
  expect(g.ordersDispatched).toBeGreaterThanOrEqual(3);
  for (const r of ['basin', 'distal']) {
    expect(g.regions[r]!.B).toBeGreaterThanOrEqual(65);
    expect(g.regions[r]!.P).toBeLessThanOrEqual(25);
  }
  await page.evaluate(() => window.__gf.test.runTicks(4));
  await expect(page.locator('.obj-title')).toContainText('Stage 5 — Symbiosis') // M5: after Stage 4 the panel shows the Stage 5 gate;
  // The mucus film and a defensive colony's halo are drawn in the distal colon.
  await page.evaluate(() => {
    window.__gf.test.teleport(125, 0, 58, 0);
    window.__gf.test.lookAt(110, 0.5, 62);
  });
  await page.waitForFunction(() => {
    const v = window.__gf.game()!.pathogenViews!;
    return v.films >= 1 && v.defence >= 1;
  }, null, { timeout: 30_000, polling: 100 });
  const v = (await game(page)).pathogenViews!;
  expect(v.films).toBeGreaterThanOrEqual(1);
  expect(v.defence).toBeGreaterThanOrEqual(1);
  expect(errors).toEqual([]);
});
