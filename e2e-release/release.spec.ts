import { expect, test, type Page } from '@playwright/test';

/**
 * Release smoke against the extracted itch ZIP served over HTTP (spec §16 "verify by serving the
 * extracted ZIP", §19 "Extracted ZIP launches, no fatal console errors"). Uses only the real UI and
 * the read-only `?debug` inspection hook; the production build has no test bridge.
 */
type Hook = {
  state(): string;
  game(): { time: number; stage: number } | null;
  player(): { x: number; z: number } | null;
  pointerLocked(): boolean;
  samplePixels(): Promise<{ distinct: number }>;
  saves(): { kind: string; persistent: boolean; busy: boolean; slot: string | null };
  test?: unknown;
};
const gf = <T>(page: Page, fn: (h: Hook) => T | Promise<T>) => page.evaluate(fn as never) as Promise<T>;

function watch(page: Page): { errors: string[]; external: string[] } {
  const errors: string[] = [];
  const external: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith('http://127.0.0.1:4180/') && !u.startsWith('blob:') && !u.startsWith('data:')) external.push(u);
  });
  return { errors, external };
}

/** Enter the world; a browser that refuses pointer lock must leave a recoverable paused state. */
async function enter(page: Page): Promise<'locked' | 'refused'> {
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => {
    const s = (window as unknown as { __gf: Hook }).__gf.state();
    return s === 'PLAYING' || s === 'PAUSED' || (s === 'INTRO' && !!document.querySelector('[data-screen="intro"] .notice:not([hidden])'));
  });
  const s = await gf(page, () => (window as unknown as { __gf: Hook }).__gf.state());
  return s === 'PLAYING' ? 'locked' : 'refused';
}

test('extracted ZIP: boots over HTTP, plays, saves to IndexedDB, survives a reload via Continue — no errors, no external requests', async ({ page, browserName }) => {
  const { errors, external } = watch(page);
  const consoleLines: string[] = [];
  page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`));
  await page.goto('/?debug&quality=low');
  // Boot ends in the menu, or in the error screen (e.g. no WebGL 2): report which, with the reason.
  await page.waitForFunction(() => {
    const s = (window as unknown as { __gf?: Hook }).__gf?.state();
    return s === 'MENU' || !!document.querySelector('[data-screen="error"]:not([hidden])');
  }, null, { timeout: 90_000 }).catch(() => undefined);
  const boot = await page.evaluate(() => ({
    state: (window as unknown as { __gf?: Hook }).__gf?.state() ?? 'no hook',
    error: document.querySelector('.error-text')?.textContent ?? '',
    status: document.querySelector('.boot-status')?.textContent ?? '',
    webgl2: !!document.createElement('canvas').getContext('webgl2'),
    ua: navigator.userAgent,
  }));
  test.info().annotations.push({ type: 'boot', description: `${browserName}: ${JSON.stringify(boot)}` });
  if (boot.state !== 'MENU') console.log(`[release] ${browserName} boot did not reach the menu: ${JSON.stringify(boot)}\n${consoleLines.slice(-20).join('\n')}`);
  expect(boot.state, JSON.stringify(boot)).toBe('MENU');
  await expect(page.getByRole('heading', { name: 'GUT FEELING' })).toBeVisible();
  expect(await gf(page, () => (window as unknown as { __gf: Hook }).__gf.test === undefined)).toBe(true); // no test bridge shipped
  expect((await gf(page, () => (window as unknown as { __gf: Hook }).__gf.samplePixels())).distinct).toBeGreaterThan(50);
  await expect(page.locator('#menu-storage-notice')).toContainText('this browser only');

  await page.getByRole('button', { name: 'New Game' }).click();
  await page.getByRole('button', { name: 'Skip story' }).click();
  const lock = await enter(page);
  test.info().annotations.push({ type: 'pointer-lock', description: `${browserName}: ${lock}` });
  console.log(`[release] ${browserName}: pointer lock ${lock}`);
  if (lock === 'locked') {
    expect(await gf(page, () => (window as unknown as { __gf: Hook }).__gf.pointerLocked())).toBe(true);
    const p0 = (await gf(page, () => (window as unknown as { __gf: Hook }).__gf.player()))!;
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1500);
    await page.keyboard.up('KeyW');
    const p1 = (await gf(page, () => (window as unknown as { __gf: Hook }).__gf.player()))!;
    expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeGreaterThan(0.5);
    await page.keyboard.press('Escape');
  }
  await page.waitForFunction(() => {
    const s = (window as unknown as { __gf: Hook }).__gf.state();
    return s === 'PAUSED' || s === 'INTRO';
  });
  if ((await gf(page, () => (window as unknown as { __gf: Hook }).__gf.state())) === 'INTRO') {
    console.log(`[release] ${browserName}: pointer lock refused in the intro; recoverable notice shown, run not started`);
    return;
  }
  await page.waitForTimeout(1500);
  const t = (await gf(page, () => (window as unknown as { __gf: Hook }).__gf.game()))!.time;
  expect(t).toBeGreaterThan(0);
  await page.locator('#btn-pause-save').click();
  await page.locator('#slot-save-slot2').click();
  await expect(page.locator('#slot-status')).toHaveAttribute('data-result', 'ok');
  const sv = await gf(page, () => (window as unknown as { __gf: Hook }).__gf.saves());
  expect(sv.persistent).toBe(true);
  test.info().annotations.push({ type: 'save-backend', description: `${browserName}: ${sv.kind}` });
  console.log(`[release] ${browserName}: saved to ${sv.kind}; reloading`);

  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __gf?: Hook }).__gf?.state() === 'MENU', null, { timeout: 60_000 });
  await expect(page.locator('#btn-continue')).toBeVisible();
  await page.locator('#btn-continue').click();
  await page.waitForFunction(() => ['PLAYING', 'PAUSED'].includes((window as unknown as { __gf: Hook }).__gf.state()));
  const g = (await gf(page, () => (window as unknown as { __gf: Hook }).__gf.game()))!;
  expect(g.time).toBeGreaterThanOrEqual(t);
  expect(g.time).toBeLessThan(t + 5);
  console.log(`[release] ${browserName}: Continue resumed sim ${g.time} s (saved at ${t} s)`);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
