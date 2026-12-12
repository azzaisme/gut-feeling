import { expect, test, type Page } from '@playwright/test';

type Hook = {
  state(): string;
  perf(): { programs: number; drawCalls: number; ticks: number; simTime: number };
  sim(): { tick: number } | null;
  player(): { x: number; y: number; z: number; grounded: boolean } | null;
  pointerLocked(): boolean;
  samplePixels(): Promise<{ distinct: number; width: number; height: number }>;
};

declare global {
  interface Window {
    __gf: Hook;
  }
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

async function toMenu(page: Page): Promise<void> {
  await page.goto('/?debug');
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
}

async function startGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New Game' }).click();
  await expect(page.locator('[data-screen="intro"]')).toBeVisible();
  await page.getByRole('button', { name: 'Skip story' }).click();
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
}

test('menu loads, game starts, canvas renders, no console errors', async ({ page }) => {
  const errors = collectErrors(page);
  await toMenu(page);
  await expect(page.getByRole('heading', { name: 'GUT FEELING' })).toBeVisible();
  for (const name of ['New Game', 'Settings', 'Credits']) await expect(page.getByRole('button', { name })).toBeVisible();

  const menuPixels = await page.evaluate(() => window.__gf.samplePixels());
  expect(menuPixels.distinct).toBeGreaterThan(50); // a lit 3D scene, not a cleared colour
  const programsAtMenu = await page.evaluate(() => window.__gf.perf().programs);
  expect(programsAtMenu).toBeGreaterThan(0);

  await startGame(page);
  expect(await page.evaluate(() => window.__gf.pointerLocked())).toBe(true);
  await expect(page.locator('#hud')).toBeVisible();

  // Walk forward: the controller moves the player and the simulation ticks at 4 Hz.
  const before = await page.evaluate(() => window.__gf.player());
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => window.__gf.player());
  expect(before && after).toBeTruthy();
  expect(before!.z - after!.z).toBeGreaterThan(1);
  expect(after!.grounded).toBe(true);
  expect(await page.evaluate(() => window.__gf.sim()?.tick ?? 0)).toBeGreaterThan(0);

  const playPixels = await page.evaluate(() => window.__gf.samplePixels());
  expect(playPixels.distinct).toBeGreaterThan(50);
  // Every program was compiled before the menu appeared: none compiled during play.
  expect(await page.evaluate(() => window.__gf.perf().programs)).toBe(programsAtMenu);

  expect(errors).toEqual([]);
});

test('losing pointer lock pauses and freezes the simulation; Resume re-locks', async ({ page }) => {
  const errors = collectErrors(page);
  await toMenu(page);
  await startGame(page);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  expect(await page.evaluate(() => window.__gf.pointerLocked())).toBe(false);

  const t0 = await page.evaluate(() => window.__gf.sim()!.tick);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__gf.sim()!.tick)).toBe(t0);

  // Keys held while paused never leak into play.
  await page.keyboard.down('KeyW');
  await page.keyboard.up('KeyW');
  const p0 = await page.evaluate(() => window.__gf.player());

  // Chrome refuses re-locking for ~1 s after an exit; the UI must stay recoverable either way.
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  expect(await page.evaluate(() => window.__gf.pointerLocked())).toBe(true);
  const p1 = await page.evaluate(() => window.__gf.player());
  expect(Math.abs(p1!.z - p0!.z)).toBeLessThan(0.05);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__gf.sim()!.tick)).toBeGreaterThan(t0);

  // Main menu from pause asks for confirmation and stops the run.
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await page.getByRole('button', { name: 'Main menu' }).click();
  await page.getByRole('button', { name: 'Yes, main menu' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'MENU');
  expect(await page.evaluate(() => window.__gf.sim())).toBeNull();
  expect(errors).toEqual([]);
});

test('window blur pauses play', async ({ page }) => {
  await toMenu(page);
  await startGame(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
});

test('WebGL context loss pauses with a notice and recovers on restore', async ({ page }) => {
  await toMenu(page);
  await startGame(page);
  await page.evaluate(() => {
    const gl = (document.getElementById('game-canvas') as HTMLCanvasElement).getContext('webgl2')!;
    (window as unknown as { __lose: WEBGL_lose_context }).__lose = gl.getExtension('WEBGL_lose_context')!;
    (window as unknown as { __lose: WEBGL_lose_context }).__lose.loseContext();
  });
  await expect(page.locator('#context-lost')).toBeVisible();
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
  await expect(page.locator('#context-lost')).toBeHidden();
  const px = await page.evaluate(() => window.__gf.samplePixels());
  expect(px.distinct).toBeGreaterThan(50);
});

test('settings persist across reload and Esc navigates back', async ({ page }) => {
  await toMenu(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('#set-quality').selectOption('low');
  await page.locator('#set-fov').fill('90');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => window.__gf?.state() === 'MENU');
  expect(await page.evaluate(() => window.__gf.perf())).toMatchObject({ tier: 'low' });
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#set-quality')).toHaveValue('low');
  await expect(page.locator('#set-fov')).toHaveValue('90');
});

test('keyboard can drive the menus (no mouse)', async ({ page }) => {
  await toMenu(page);
  await expect(page.getByRole('button', { name: 'New Game' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Credits' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'GUT FEELING' })).toBeVisible();
});
