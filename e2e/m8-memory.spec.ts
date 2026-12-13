import { expect, test, type Page } from '@playwright/test';

/**
 * M8 memory (spec §15.4 "test memory after repeated new game/load cycles", §18.3 Stress): ten
 * New Game → play → Main menu → Continue → Main menu cycles; GPU geometries, textures, programs and
 * the JS heap (after a forced GC) must not grow from cycle 2 to cycle 10.
 */
import { settle } from './hook';

test.use({ launchOptions: { args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] } });

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

const appState = (page: Page) => page.evaluate(() => window.__gf.state());

async function toMenu(page: Page): Promise<void> {
  await page.goto('/?debug&adaptive=0&quality=low');
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
}

async function enterFromIntro(page: Page): Promise<void> {
  await expect(page.locator('[data-screen="intro"]')).toBeVisible();
  await page.getByRole('button', { name: 'Skip story' }).click();
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
}

async function pause(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
}

async function savesIdle(page: Page): Promise<void> {
  await page.waitForFunction(() => !(window.__gf as unknown as { saves(): { busy: boolean } }).saves().busy);
}

test('10 new game / load cycles: GPU geometries/textures and JS heap do not grow', async ({ page }) => {
  test.setTimeout(420_000); // 10 full boot/load cycles on software GL (was 4.8–4.9 of 5 min)
  const errors = collectErrors(page);
  await toMenu(page);
  const sample = async () => {
    await page.evaluate(() => (window as unknown as { gc?: () => void }).gc?.());
    await settle(page, 2);
    return page.evaluate(() => {
      const gpu = (window.__gf as unknown as { gpu(): { geometries: number; textures: number; programs: number } }).gpu();
      const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
      return { ...gpu, heapMB: heap / 1048576 };
    });
  };
  const samples: Awaited<ReturnType<typeof sample>>[] = [];
  for (let i = 0; i < 10; i++) {
    // New game (slot 1, overwrite confirmed after the first cycle) …
    await page.getByRole('button', { name: 'New Game' }).click();
    if (i > 0) {
      await page.locator('#slot-new-slot1').click();
      await page.locator('#btn-slot-confirm').click();
    }
    await enterFromIntro(page);
    await page.evaluate(() => window.__gf.test.runTicks(4 * 30));
    await settle(page, 3);
    await pause(page);
    await page.locator('#btn-main-menu').click();
    await page.locator('#btn-confirm-menu').click();
    await page.waitForFunction(() => window.__gf.state() === 'MENU');
    await savesIdle(page);
    // … then load it back from the menu.
    await page.locator('#btn-continue').click();
    await page.waitForFunction(() => window.__gf.state() === 'PLAYING' || window.__gf.state() === 'PAUSED');
    await settle(page, 3);
    if ((await appState(page)) === 'PLAYING') await pause(page);
    await page.locator('#btn-main-menu').click();
    await page.locator('#btn-confirm-menu').click();
    await page.waitForFunction(() => window.__gf.state() === 'MENU');
    await savesIdle(page);
    samples.push(await sample());
  }
  console.info('[m8 memory] per cycle:', samples.map((s) => `geo ${s.geometries} tex ${s.textures} prog ${s.programs} heap ${s.heapMB.toFixed(1)} MB`).join(' | '));
  const first = samples[1]!;
  const last = samples[samples.length - 1]!;
  expect(last.geometries).toBeLessThanOrEqual(first.geometries);
  expect(last.textures).toBeLessThanOrEqual(first.textures);
  expect(last.programs).toBeLessThanOrEqual(first.programs);
  expect(last.heapMB).toBeLessThan(first.heapMB * 1.15 + 4);
  expect(errors).toEqual([]);
});
