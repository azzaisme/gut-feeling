import { expect, test, type Page } from '@playwright/test';

/**
 * M6 full-campaign browser tests (spec §11.1, §11.2, §18.3 "Full campaign" and "Failure/recovery").
 * The scripted reference player (real commands, test bridge — e2e build only) builds the Stage 1–5
 * factory and its Stage 6 preparation; the test then uses the real UI: walks to the neural console,
 * presses E, confirms Begin, and the simulation is accelerated with runTicks while the wall-clock
 * simulation is frozen (setAutoTick(false)), so every assertion waits on simulation time, never on
 * how fast software rendering happens to be.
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
const appState = (page: Page) => page.evaluate(() => window.__gf.state());

async function newGame(page: Page): Promise<void> {
  await page.goto('/?debug&adaptive=0&quality=low');
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await page.getByRole('button', { name: 'New Game' }).click();
  await page.getByRole('button', { name: 'Skip story' }).click();
  // Freeze before entering: no wall-clock tick runs, so the scripted factory is identical on any machine.
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.mouse.move(640, 360);
}

async function resumeTo(page: Page, target: string): Promise<void> {
  await page.waitForFunction((t) => window.__gf.state() === t || window.__gf.state() === 'PAUSED', target);
  if ((await appState(page)) === 'PAUSED') {
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction((t) => window.__gf.state() === t, target);
  }
  await page.mouse.move(640, 360);
}

/** Walk up to the neural console in the Waste Outlet, press E, confirm Begin. Returns the state right after Begin. */
async function beginAtConsole(page: Page) {
  await page.evaluate(() => {
    window.__gf.test.teleport(127, 0, 97.5, 0);
    window.__gf.test.lookAt(130, 2.6, 100.5);
  });
  await settle(page);
  await expect(page.locator('#hud-prompt')).toContainText('Neural console');
  await page.keyboard.press('KeyE');
  await expect(page.locator('#finale-console')).toBeVisible();
  await expect(page.locator('#console-readiness li.warn')).toHaveCount(0);
  await expect(page.locator('#console-readiness li.ok')).toHaveCount(5);
  await page.locator('#btn-finale-begin').click();
  await expect(page.locator('#btn-finale-begin')).toHaveText('Confirm: begin the final test');
  const before = await game(page);
  expect(before.finale.status).toBe('idle');
  await page.locator('#btn-finale-begin').click();
  await page.waitForFunction(() => window.__gf.game()!.finale.status === 'forecast');
  const at = await game(page);
  await resumeTo(page, 'FINALE');
  return at;
}

test('final test: console Begin → accelerated six minutes → ending tour → results with real stats → credits → sandbox → menu Continue', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await newGame(page);
  const prep = await page.evaluate(() => window.__gf.test.runReferenceFinalePrep(false));
  for (const l of prep.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
  expect(prep.gate5).not.toBeNull();
  await resumeTo(page, 'PLAYING');
  const at = await beginAtConsole(page);
  const programsAtTest = await page.evaluate(() => window.__gf.perf().programs);
  expect(at.checkpoint).toBeGreaterThan(1000);
  expect(at.finale.attempt).toBe(1);
  // Forecast HUD, then the timeline with the current goal and live final-window readiness.
  await expect(page.locator('#hud-finale')).toBeVisible();
  await expect(page.locator('#hud-finale-title')).toContainText('forecast: Dinner in');
  await page.evaluate(() => window.__gf.test.runTicks(4 * (30 + 100)));
  await expect(page.locator('#hud-finale-title')).toContainText('Quiet sleep');
  await expect(page.locator('#hud-finale-goal')).toContainText('sleeps');
  await expect(page.locator('#hud-finale-readiness li')).toHaveCount(4);
  await expect(page.locator('#hud-finale-readiness')).toContainText('Global recovery');
  expect(await appState(page)).toBe('FINALE');
  // Finish the test: a win locks once and the ending tour starts (state ENDING, sim not ticking).
  await page.evaluate(() => window.__gf.test.runTicks(4 * 262));
  await page.waitForFunction(() => window.__gf.state() === 'ENDING', null, { timeout: 30_000 });
  let g = await game(page);
  expect(g.finale).toMatchObject({ status: 'won', success: true, interventions: 0 });
  expect(g.gates).toEqual([1, 2, 3, 4, 5, 6]);
  const tickAtEnding = g.time;
  await expect(page.locator('#ending')).toBeVisible();
  await page.waitForFunction(() => (window.__gf.game()!.endingT ?? 0) > 1.5, null, { timeout: 30_000 });
  expect((await game(page)).time).toBe(tickAtEnding); // nothing ticks behind the ending
  await page.locator('#btn-skip-ending').click();
  await page.waitForFunction(() => window.__gf.state() === 'RESULTS');
  await expect(page.locator('#results-title')).toHaveText('The ecosystem held');
  const stats = page.locator('#results-stats');
  for (const label of ['Playtime', 'Recovered regions', 'Viable guilds', 'Material delivered', 'Pathogen patches suppressed', 'Structures grown', 'Host events buffered', 'Interventions during the final test']) await expect(stats).toContainText(label);
  await expect(stats).toContainText('4 of 4');
  await expect(stats).toContainText('3 of 3');
  await expect(page.locator('#results-achievement')).toContainText('Hands off');
  // The ending compiled nothing new (its droplet program is warmed at boot).
  expect(await page.evaluate(() => window.__gf.perf().programs)).toBe(programsAtTest);
  // Credits from the results screen, and back.
  await page.locator('#btn-results-credits').click();
  await expect(page.locator('#credits-disclaimer')).toHaveText('A stylised fictional digestive ecosystem; not medical advice.');
  await page.locator('#btn-credits-back').click();
  await expect(page.locator('#results-title')).toBeVisible();
  // Continue ecosystem: the sandbox from the winning state, optional goals in the HUD.
  await page.locator('#btn-continue-ecosystem').click();
  await resumeTo(page, 'SANDBOX');
  g = await game(page);
  expect(g.sandbox.active).toBe(true);
  expect(g.time).toBeGreaterThanOrEqual(tickAtEnding);
  await expect(page.locator('.hud-objective .obj-title').first()).toContainText('Sandbox');
  await page.evaluate(() => window.__gf.test.runTicks(4 * 60));
  expect((await game(page)).stage).toBe(6);
  // Main menu (confirm), then Continue rebuilds the session from the saved winning state.
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await page.locator('#btn-main-menu').click();
  await page.locator('#btn-confirm-menu').click();
  await page.waitForFunction(() => window.__gf.state() === 'MENU');
  expect(await page.evaluate(() => window.__gf.game())).toBeNull(); // no session ticking behind the menu
  await expect(page.locator('#btn-continue')).toBeVisible();
  await page.locator('#btn-continue').click();
  await resumeTo(page, 'SANDBOX');
  g = await game(page);
  expect(g.finale.status).toBe('won');
  expect(g.sandbox.active).toBe(true);
  expect(g.gates).toEqual([1, 2, 3, 4, 5, 6]);
  expect(errors).toEqual([]);
});

test('failed final test (undersized factory): specific failed metrics → Retry restores the checkpoint exactly → Return to Building', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await newGame(page);
  const prep = await page.evaluate(() => window.__gf.test.runReferenceFinalePrep(true));
  expect(prep.gate5).not.toBeNull();
  await resumeTo(page, 'PLAYING');
  const at = await beginAtConsole(page);
  await page.evaluate(() => window.__gf.test.runTicks(4 * 392));
  await page.waitForFunction(() => window.__gf.state() === 'RESULTS', null, { timeout: 30_000 });
  await expect(page.locator('#results-title')).toHaveText('The ecosystem gave way');
  await expect(page.locator('#results-metrics li[data-ok="0"]').first()).toBeVisible();
  const failed = await page.locator('#results-metrics li[data-ok="0"]').allTextContents();
  expect(failed.join(' ')).toMatch(/needs/);
  let g = await game(page);
  expect(g.finale).toMatchObject({ status: 'failed', success: false, attempt: 1 });
  expect(g.gates).not.toContain(6);
  // Retry: the exact pre-test checkpoint (world, currencies, RNG), attempt 2.
  await page.locator('#btn-retry-finale').click();
  await resumeTo(page, 'FINALE');
  g = await game(page);
  expect(g.time).toBe(at.time);
  expect(g.biomass).toBe(at.biomass);
  expect(g.ap).toBe(at.ap);
  expect(g.rng).toEqual(at.rng);
  expect(g.finale).toMatchObject({ status: 'forecast', attempt: 2, history: 1 });
  expect(g.machines).toBe(at.machines);
  // It fails again the same way (same world, same RNG); this time go back to building.
  await page.evaluate(() => window.__gf.test.runTicks(4 * 392));
  await page.waitForFunction(() => window.__gf.state() === 'RESULTS', null, { timeout: 30_000 });
  expect((await game(page)).finale).toMatchObject({ status: 'failed', attempt: 2, history: 2 });
  await page.locator('#btn-return-building').click();
  await resumeTo(page, 'PLAYING');
  g = await game(page);
  expect(g.finale.status).toBe('idle');
  expect(g.time).toBeGreaterThan(at.time + 390); // the actual post-test world, not a restore
  await expect(page.locator('#hud-finale')).toBeHidden();
  await expect(page.locator('#hud-objective')).toContainText('Begin again at the console');
  // The ordinary scheduler is back.
  await page.evaluate(() => window.__gf.test.runTicks(4 * 240));
  expect((await game(page)).event ?? (await game(page)).results.length).toBeTruthy();
  expect(errors).toEqual([]);
});
