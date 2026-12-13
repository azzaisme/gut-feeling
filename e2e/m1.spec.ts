import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * M1 first-playable browser tests. They drive the real tools: the test-only bridge (e2e build
 * only) points the camera at a port, then the test presses F / clicks like a player would.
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

async function click(page: Page): Promise<void> {
  await page.mouse.down();
  await page.mouse.up();
  await settle(page);
}

async function newGame(page: Page): Promise<void> {
  await page.goto('/?debug&adaptive=0');
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await page.getByRole('button', { name: 'New Game' }).click();
  await expect(page.locator('[data-screen="intro"]')).toBeVisible();
  // The pre-story is readable, skippable and ends with an explicit click to enter.
  await expect(page.locator('.intro-line')).toContainText('nasty gut infection');
  await page.getByRole('button', { name: 'Skip story' }).click();
  await expect(page.locator('.intro-line')).toContainText('repair engineer');
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.mouse.move(640, 360);
}

test('fresh player: menu → intro → landing → guided first connection → growth', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await newGame(page);
  const programsAtPlay = await page.evaluate(() => window.__gf.perf().programs);

  // Landing: the neural director speaks, the HUD shows Biomass, the objective and gate progress.
  await page.waitForFunction(() => window.__gf.game()!.director.includes('arrival'));
  await expect(page.locator('#hud-caption')).toContainText('Digestive activity is returning');
  await expect(page.locator('#hud-biomass')).toHaveText('45.0');
  await expect(page.locator('#hud-objective')).toContainText('Sugar output');
  // First meal event: the droplet wakes the digester and supplies the starter reserve.
  await page.waitForFunction(() => window.__gf.game()!.director.includes('droplet'), null, { timeout: 20_000 });

  // Guided connection with the real link tool: F, click the digester's Sugar output …
  await page.evaluate(() => window.__gf.test.approachPort('start-digester', 'sugarOut'));
  await settle(page);
  await expect(page.locator('#hud-prompt')).toContainText('Sugar out');
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await game(page)).mode).toBe('link');
  await click(page);
  // … then the colony's Sugar input.
  await page.evaluate(() => window.__gf.test.lookAtPort('start-colony', 'sugarIn'));
  await settle(page);
  await expect(page.locator('#hud-prompt')).toContainText('Link');
  const before = await game(page);
  await click(page);
  await page.waitForFunction(() => window.__gf.game()!.links.some((l) => l.sourcePort === 'sugarOut' && l.targetPort === 'sugarIn' && !l.gifted));
  const afterLink = await game(page);
  expect(afterLink.biomass).toBeLessThan(before.biomass); // link cost debited once
  await page.waitForFunction(() => window.__gf.game()!.director.includes('firstConnection'));

  // Second guided link (click an output in normal mode to start linking): collector Food → digester.
  await page.keyboard.press('KeyF'); // leave link mode
  await page.evaluate(() => window.__gf.test.approachPort('start-collector', 'foodOut'));
  await settle(page);
  await click(page);
  await page.evaluate(() => window.__gf.test.lookAtPort('start-digester', 'foodIn'));
  await settle(page);
  await click(page);
  await page.waitForFunction(() => window.__gf.game()!.links.some((l) => l.sourcePort === 'foodOut' && l.targetPort === 'foodIn'));

  // Growth in real time: the colony is fed and its vitality and population rise.
  const g0 = await game(page);
  // Six seconds of *simulation* time (the wall-clock rate varies with software rendering load).
  await page.waitForFunction((t) => window.__gf.game()!.time >= t + 6, g0.time, { timeout: 90_000, polling: 100 });
  const g1 = await game(page);
  expect(g1.colony!.feed).toBeGreaterThan(0.9);
  expect(g1.colony!.vitality).toBeGreaterThan(g0.colony!.vitality + 0.5);
  expect(g1.colony!.population).toBeGreaterThan(g0.colony!.population + 0.5);
  expect(g1.sugarDelivered).toBeGreaterThan(g0.sugarDelivered);
  // Packets on the sugar membrane reflect a real transfer.
  expect(g1.links.find((l) => l.sourcePort === 'sugarOut')!.flow).toBeGreaterThanOrEqual(0);

  // No shader compiled during play (all programs warmed before the menu).
  expect(await page.evaluate(() => window.__gf.perf().programs)).toBe(programsAtPlay);
  expect(errors).toEqual([]);
});

test('Stage 1 gate opens from gameplay predicates; starter factory screenshot', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await newGame(page);
  // Fast-forward the scripted reference player (real commands, same as the headless run).
  const run = await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
  expect(run.gate).not.toBeNull();
  const g = await game(page);
  expect(g.gates).toEqual([1]);
  expect(g.stage).toBe(2);
  expect(g.ap).toBeGreaterThanOrEqual(3);
  expect(g.openGates).toContain('niche-outlet');
  expect(g.biomassFromColonies).toBeGreaterThan(0);
  await settle(page);
  // Stage 1 done: the objective moves on to Stage 2 and the villus forest is open.
  await expect(page.locator('.obj-title')).toContainText('Stage 2');
  expect((await game(page)).unlocked).toContain('villus');
  // Starter factory screenshot (person-facing: deviceScaleFactor 2 context below).
  await page.evaluate(() => {
    window.__gf.test.teleport(9, 0, 9);
    window.__gf.test.lookAt(-2, 0.2, -7);
  });
  await page.waitForTimeout(4000); // let the gate animation and packets settle
  mkdirSync('docs/screenshots', { recursive: true });
  await page.screenshot({ path: 'test-results/m1-starter-factory-1x.png' });
  expect(errors).toEqual([]);
});

test('tools: build ghost, rotate, invalid/valid place, catalogue, inspector, demolish refund, undo', async ({ page }) => {
  test.setTimeout(180_000); // M13: Low (GPU-detected default on software GL) adds an FXAA composite pass — slower on SwiftShader
  const errors = collectErrors(page);
  await newGame(page);
  await page.evaluate(() => {
    window.__gf.test.teleport(0, 0, 9, 0);
    window.__gf.test.lookAt(0, 0, 2);
  });
  // Slot 3 = vacuole: the ghost shows a validation reason; R rotates.
  await page.keyboard.press('Digit3');
  await expect.poll(async () => (await game(page)).mode).toBe('build');
  await expect(page.locator('#hud-prompt')).toContainText('Grow Vacuole');
  await page.keyboard.press('KeyR');
  const b0 = (await game(page)).biomass;
  await click(page);
  await page.waitForFunction((n) => window.__gf.game()!.machines === n + 1, 9);
  expect((await game(page)).biomass).toBeCloseTo(b0 - 6, 5);
  // Invalid: aim at the vacuole just grown (occupied space) — same validation as the command.
  await page.evaluate(() => window.__gf.test.lookAt(0.5, 0, 2.5));
  await settle(page);
  await expect(page.locator('#hud-prompt')).toContainText(/Occupied space/);
  // Catalogue (B) opens as a panel and pauses; closing returns to play.
  await page.keyboard.press('KeyB');
  await expect(page.locator('#catalogue')).toBeVisible();
  expect(await page.evaluate(() => window.__gf.state())).toBe('PANEL');
  await expect(page.locator('#catalogue')).toContainText('Starter Colony');
  await page.getByRole('button', { name: 'Close (B)' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  // Remove tool: X, aim at the new vacuole, click → full refund.
  await page.keyboard.press('Escape').catch(() => undefined);
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.mouse.move(640, 360);
  await page.keyboard.press('Digit3'); // toggle build off
  await page.keyboard.press('KeyX');
  await page.evaluate(() => window.__gf.test.lookAt(0, 0.8, 2));
  await settle(page);
  await expect(page.locator('#hud-prompt')).toContainText('Vacuole');
  const b1 = (await game(page)).biomass;
  await click(page);
  await page.waitForFunction((n) => window.__gf.game()!.machines === n, 9);
  expect((await game(page)).biomass).toBeGreaterThanOrEqual(b1 + 6 - 1e-6);
  // Undo (Z) restores it and takes the refund back.
  await page.keyboard.press('KeyZ');
  await page.waitForFunction((n) => window.__gf.game()!.machines === n + 1, 9);
  // Inspector (E) on the digester shows status in plain language and links.
  await page.keyboard.press('KeyX');
  await page.evaluate(() => {
    window.__gf.test.teleport(-5, 0, -1, 0);
    window.__gf.test.lookAt(-5, 1.2, -6);
  });
  await settle(page);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#inspector')).toBeVisible();
  await expect(page.locator('#insp-status')).not.toBeEmpty();
  await expect(page.locator('#inspector')).toContainText('Digester');
  await page.getByRole('button', { name: 'Close (E)' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  expect(errors).toEqual([]);
});

test('pre-story is replayable from the menu without starting a run', async ({ page }) => {
  await page.goto('/?debug&adaptive=0');
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Story' }).click();
  await expect(page.locator('[data-screen="intro"]')).toBeVisible();
  await expect(page.locator('.intro-art svg')).toBeVisible();
  await page.getByRole('button', { name: 'Skip story' }).click();
  await expect(page.getByRole('button', { name: 'Click to enter the niche' })).toBeHidden();
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible();
  expect(await page.evaluate(() => window.__gf.state())).toBe('MENU');
  expect(await page.evaluate(() => window.__gf.sim())).toBeNull();
});
