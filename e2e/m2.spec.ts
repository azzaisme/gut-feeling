import { expect, test, type Page } from '@playwright/test';

/**
 * M2 network and expansion browser tests: walk from the niche into the Villus Forest once the
 * outlet opens, grow and link a Stage 2 machine with the real tools, configure it, open the neural
 * log and the regional map, and complete Stage 2 from gameplay predicates. The test bridge (e2e
 * build only) fast-forwards the scripted reference player and aims the camera like a player would.
 */
import './hook';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

const game = (page: Page) => page.evaluate(() => window.__gf.game()!);

async function click(page: Page): Promise<void> {
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(150);
}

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

test('villus forest: walk in after Stage 1, grow and link a Stage 2 splitter, log and map', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await newGame(page);
  const programsAtPlay = await page.evaluate(() => window.__gf.perf().programs);
  // Before Stage 1 the forest is locked and culled.
  expect((await game(page)).unlocked).toEqual(['niche']);
  expect((await game(page)).villusVisible).toBe(false);
  const run = await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
  expect(run.gate).not.toBeNull();
  const g0 = await game(page);
  expect(g0.unlocked).toEqual(['niche', 'villus']);
  // Stage 2 structures joined the empty quick slots.
  expect(g0.slots).toEqual(expect.arrayContaining(['proteinColony', 'waterRecycler']));

  // Walk (sprint) east through the open outlet ring and the corridor into the forest.
  await page.evaluate(() => window.__gf.test.teleport(16, 0, 0, -Math.PI / 2));
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__gf.player()!.x > 44, null, { timeout: 60_000, polling: 100 });
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  const here = await game(page);
  expect(here.region).toBe('villus');
  expect(here.villusVisible).toBe(true);
  await expect(page.locator('.region-title')).toContainText('Villus Forest');

  // Catalogue: the adjustable splitter is unlocked now; grow it from the catalogue.
  await page.keyboard.press('KeyB');
  await expect(page.locator('#catalogue')).toBeVisible();
  await expect(page.locator('#catalogue')).toContainText('Water Recycler');
  const growSplitter = page.locator('.cat-build[data-def="splitter"]');
  await expect(growSplitter).toBeEnabled();
  await growSplitter.click();
  await resume(page);
  expect((await game(page)).mode).toBe('build');
  await page.evaluate(() => {
    window.__gf.test.teleport(44, 0, 1, 0);
    window.__gf.test.lookAt(48, 0, -3.5);
  });
  await page.waitForTimeout(300);
  await expect(page.locator('#hud-prompt')).toContainText('Grow Adjustable Splitter');
  const before = (await game(page)).structures.length;
  await click(page);
  await page.waitForFunction((n) => window.__gf.game()!.structures.length === n + 1, before);
  const splitter = (await game(page)).structures.find((m) => m.defId === 'splitter' && m.region === 'villus')!;
  expect(splitter).toBeTruthy();
  await page.evaluate(() => window.__gf.test.runTicks(8)); // germination (1.5 s)
  await page.keyboard.press('Digit2'); // leave build mode (slot 2 is not the splitter's slot)
  await page.keyboard.press('Digit2');
  expect((await game(page)).mode).toBe('none');

  // Link the tissue seep's water output into the splitter with the real link tool.
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await game(page)).mode).toBe('link');
  await page.evaluate(() => window.__gf.test.approachPort('v-sock-seep', 'waterOut'));
  await page.waitForTimeout(250);
  await expect(page.locator('#hud-prompt')).toContainText('Water out');
  await click(page);
  await page.evaluate((id) => window.__gf.test.lookAtPort(id, 'in'), splitter.id);
  await page.waitForTimeout(250);
  await click(page);
  await page.waitForFunction((id) => window.__gf.game()!.links.some((l) => l.source === 'v-sock-seep' && l.target === id && l.resource === 'water'), splitter.id);
  expect((await game(page)).structures.find((m) => m.id === splitter.id)!.resource).toBe('water');
  await page.keyboard.press('KeyF');

  // Inspector: the splitter exposes its ratio and overflow mode.
  await page.evaluate((id) => {
    const p = window.__gf.test.portPosition(id, 'in');
    window.__gf.test.teleport(p[0] - 3, 0, p[2] + 2.5, 0);
    window.__gf.test.lookAt(p[0] + 0.6, 0.6, p[2] + 0.6);
  }, splitter.id);
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#inspector')).toBeVisible();
  await expect(page.locator('#inspector')).toContainText('Adjustable Splitter');
  await page.locator('#insp-ratio').fill('80');
  await page.locator('#insp-ratio').dispatchEvent('change');
  await expect(page.locator('#inspector output').first()).toContainText('80% A');
  await expect(page.locator('#insp-overflow')).toBeChecked();
  await page.getByRole('button', { name: 'Close (E)' }).click();
  await resume(page);

  // Neural log (J) and regional map (M) open as panels and close with their key.
  await page.keyboard.press('KeyJ');
  await expect(page.locator('#neural-log')).toBeVisible();
  await expect(page.locator('#log-objectives')).toContainText('Stage 1 — Primitive');
  await expect(page.locator('#log-objectives')).toContainText('Stage 2 — Colonisation');
  await expect(page.locator('#log-signals')).toContainText('outlet is opening');
  await page.keyboard.press('KeyJ');
  await resume(page);
  await page.keyboard.press('KeyM');
  await expect(page.locator('#region-map')).toBeVisible();
  await expect(page.locator('#map-table')).toContainText('Villus Forest');
  await expect(page.locator('#map-table')).toContainText('seep 0.12 water/s');
  await expect(page.locator('#region-map svg [data-site="inflow-villus"]')).toHaveCount(1);
  await page.keyboard.press('KeyM');
  await resume(page);

  expect(await page.evaluate(() => window.__gf.perf().programs)).toBe(programsAtPlay);
  expect(errors).toEqual([]);
});

test('Stage 2 completes from gameplay predicates; villus factory screenshot', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await newGame(page);
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
  expect(run.gate1).not.toBeNull();
  expect(run.gate2).not.toBeNull();
  expect(run.gate2!).toBeGreaterThan(300);
  expect(run.gate2!).toBeLessThan(720);
  for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
  const g = await game(page);
  expect(g.stage).toBe(3);
  expect(g.gates).toEqual([1, 2]);
  expect(g.openGates).toEqual(['niche-outlet', 'villus-east']);
  expect(g.results.find((r) => r.id === 'breakfast')?.success).toBe(true);
  const villus = g.structures.filter((m) => m.region === 'villus' && !m.gifted);
  expect(villus.map((m) => m.defId)).toEqual(expect.arrayContaining(['collector', 'digester', 'proteinColony', 'splitter', 'merger', 'waterRecycler', 'vacuole']));
  await page.waitForTimeout(400);
  // M3: once Stage 2 completes the objective panel moves on to the Stage 3 gate.
  await expect(page.locator('.obj-title')).toContainText('Stage 3 — Biological industry');
  await page.evaluate(() => {
    window.__gf.test.teleport(55, 0, 9.5);
    window.__gf.test.lookAt(68, 0.5, -2);
  });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'test-results/m2-villus-factory-1x.png' });
  expect(errors).toEqual([]);
});
