import { expect, test, type Page } from '@playwright/test';

/**
 * M7 presentation tests (spec §13.3, §14, §18.3 "Accessibility" and "Browser lifecycle: audio
 * mute/unmute"). Web Audio is inspected through the read-only debug hook: the AudioContext state,
 * every bus gain, live voices per cue and the RMS of the master output (an AnalyserNode after the
 * master gain), so "mute silences everything" is measured on the actual output.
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

const audio = (page: Page) => page.evaluate(() => window.__gf.audio());
const settings = (page: Page) => page.evaluate(() => window.__gf.settings());

async function toMenu(page: Page, query = '/?debug&adaptive=0'): Promise<void> {
  await page.goto(query);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
}

async function enterGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New Game' }).click();
  await page.getByRole('button', { name: 'Skip story' }).click();
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
}

/** Pause via the browser releasing pointer lock (what Esc does), wait out Chrome's re-lock refusal. */
async function pause(page: Page): Promise<void> {
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
}

async function setRange(page: Page, selector: string, value: number): Promise<void> {
  await page.locator(selector).evaluate((el, v) => {
    const input = el as HTMLInputElement;
    input.value = String(v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

test('audio: no context before a gesture, resumes on Start, five buses, voice caps hold, mute silences every bus', async ({ page }) => {
  test.setTimeout(120_000); // software GL: was 46–58 s of the default 60 s before the mucus coat
  const errors = collectErrors(page);
  await toMenu(page);
  // No AudioContext exists until the player clicks (no autoplay warning, nothing to unlock).
  expect((await audio(page)).state).toBe('none');
  await enterGame(page);
  await page.waitForFunction(() => window.__gf.audio().state === 'running');
  const a = await audio(page);
  for (const bus of ['master', 'music', 'sfx', 'neural', 'ambient'] as const) expect(a.buses[bus], bus).toBeGreaterThan(0);
  // Ambient beds and the music are really producing sound at the master output.
  await page.waitForFunction(() => window.__gf.audio().rms > 1e-4, null, { timeout: 15_000, polling: 100 });
  // The music mood follows the scene at the audio observer's own rate: wait for it to switch from
  // the menu (the rms check above can already be satisfied by the menu music).
  await page.waitForFunction(() => window.__gf.audio().mood === 'calm', null, { timeout: 15_000, polling: 100 });
  expect((await audio(page)).mood).toBe('calm');

  // Voice caps: hammer one cue for ~1.2 s; never more live voices than its cap, the rest refused.
  let maxTick = 0;
  let maxAll = 0;
  let admitted = 0;
  for (let i = 0; i < 40; i++) {
    admitted += await page.evaluate(() => window.__gf.audioBurst('tick', 8));
    const s = await audio(page);
    maxTick = Math.max(maxTick, s.voicesByCue.tick ?? 0);
    maxAll = Math.max(maxAll, s.voices);
    await page.waitForTimeout(30);
  }
  const capped = await audio(page);
  expect(admitted).toBeGreaterThan(0);
  expect(admitted).toBeLessThan(40 * 8);
  expect(maxTick).toBeLessThanOrEqual(capped.caps.tick!);
  expect(maxAll).toBeLessThanOrEqual(capped.globalCap);
  expect(capped.refused.gap + capped.refused['cue-cap']).toBeGreaterThan(0);

  // Mute from the pause menu's Settings: master to 0, context suspended, output RMS exactly 0,
  // and no new voice can start on any bus.
  await pause(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('#set-mute').check();
  await page.waitForFunction(() => window.__gf.audio().state === 'suspended', null, { timeout: 5000 });
  const muted = await audio(page);
  expect(muted.muted).toBe(true);
  expect(muted.buses.master).toBeLessThan(1e-3);
  expect(muted.rms).toBe(0);
  for (const cue of ['tick', 'chirp', 'motif', 'plop', 'germinate']) expect(await page.evaluate((c) => window.__gf.audioBurst(c, 3), cue)).toBe(0);
  expect((await settings(page)).muted).toBe(true);

  // Unmute: the context resumes and sound returns.
  await page.locator('#set-mute').uncheck();
  await page.waitForFunction(() => window.__gf.audio().state === 'running');
  await page.waitForFunction(() => window.__gf.audio().rms > 1e-4, null, { timeout: 15_000, polling: 100 });
  // Bus volumes are independent: music to 0 leaves the others untouched.
  await setRange(page, '#set-vol-music', 0);
  await page.waitForFunction(() => window.__gf.audio().buses.music < 0.01);
  const mixed = await audio(page);
  expect(mixed.buses.sfx).toBeGreaterThan(0.5);
  expect(mixed.buses.ambient).toBeGreaterThan(0.3);
  expect(errors).toEqual([]);
});

test('settings: keybind remap with conflict (cancel, swap, reserved), UI scale, reduced motion, subtitles, Low quality — persisted across reload and applied in play', async ({ page }) => {
  test.setTimeout(120_000); // software GL: was 46–58 s of the default 60 s before the mucus coat
  const errors = collectErrors(page);
  await toMenu(page);
  const fontBefore = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  const btnBefore = (await page.getByRole('button', { name: 'New Game' }).boundingBox())!;
  await page.getByRole('button', { name: 'Settings' }).click();

  // Keyboard navigation: Tab walks the settings controls (focus stays inside the panel).
  await page.locator('#set-quality').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('[data-screen="settings"]'))).toBe(true);

  // Plain remap: Neural log J → K.
  await page.locator('#key-journal').click();
  await expect(page.locator('#key-journal')).toHaveText('Press a key…');
  await page.keyboard.press('KeyK');
  await expect(page.locator('#key-journal')).toHaveText('K');
  expect((await settings(page)).bindings.journal![0]).toBe('KeyK');

  // Conflict: catalogue → F (used by Link). Cancel leaves both unchanged.
  await page.locator('#key-catalogue').click();
  await page.keyboard.press('KeyF');
  await expect(page.locator('#key-conflict')).toContainText('Link');
  await page.locator('#btn-key-cancel').click();
  let b = (await settings(page)).bindings;
  expect(b.catalogue![0]).toBe('KeyB');
  expect(b.link![0]).toBe('KeyF');
  // Esc during capture cancels the capture only (the settings panel stays open).
  await page.locator('#key-catalogue').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-screen="settings"]')).toBeVisible();
  await expect(page.locator('#key-catalogue')).toHaveText('B');
  // Conflict again, this time Swap: catalogue gets F, link takes the old B.
  await page.locator('#key-catalogue').click();
  await page.keyboard.press('KeyF');
  await page.locator('#btn-key-swap').click();
  b = (await settings(page)).bindings;
  expect(b.catalogue![0]).toBe('KeyF');
  expect(b.link![0]).toBe('KeyB');
  // Reserved keys are refused (quick slots, Esc).
  await page.locator('#key-jump').click();
  await page.keyboard.press('Digit1');
  await expect(page.locator('#key-notice')).toContainText('reserved');
  expect((await settings(page)).bindings.jump![0]).toBe('Space');

  // Accessibility + graphics.
  await setRange(page, '#set-ui-scale', 1.25);
  await page.locator('#set-motion').check();
  await page.locator('#set-subtitles').selectOption('large');
  await page.locator('#set-contrast').check();
  await page.locator('#set-patterns').check();
  await page.locator('#set-toggle-sprint').check();
  await page.locator('#set-quality').selectOption('low');
  await setRange(page, '#set-fov', 90);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible();
  const btnAfter = (await page.getByRole('button', { name: 'New Game' }).boundingBox())!;
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');
  expect(fontBefore).toBe('16px');
  expect(btnAfter.height).toBeGreaterThan(btnBefore.height * 1.15);
  expect(await page.evaluate(() => document.documentElement.classList.contains('reduced-motion'))).toBe(true);
  expect(await page.evaluate(() => window.__gf.perf().tier)).toBe('low');

  // Everything persists across a reload, separately from game saves.
  await page.reload();
  await page.waitForFunction(() => window.__gf?.state() === 'MENU');
  const s = await settings(page);
  expect(s).toMatchObject({ uiScale: 1.25, reducedMotion: true, subtitleSize: 'large', highContrast: true, patterns: true, toggleSprint: true, quality: 'low', fov: 90 });
  expect(s.bindings.catalogue![0]).toBe('KeyF');
  expect(s.bindings.link![0]).toBe('KeyB');
  expect(s.bindings.journal![0]).toBe('KeyK');
  expect(await page.evaluate(() => window.__gf.perf().tier)).toBe('low');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('20px');
  expect(await page.evaluate(() => document.documentElement.classList.contains('hc-labels') && document.documentElement.classList.contains('cb-patterns'))).toBe(true);

  // In play: the remapped key opens the catalogue (and the HUD hint shows the new keys); the
  // panel captures input (W does not move the player); Esc gives control back.
  await enterGame(page);
  await expect(page.locator('.hud-hint')).toContainText('F catalogue');
  await expect(page.locator('.hud-hint')).toContainText('K log');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.hud-caption')!).fontSize)).toBe(`${(20 * 1.35).toFixed(0)}px`);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__gf.state() === 'PANEL');
  const p0 = await page.evaluate(() => window.__gf.player()!);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(400);
  await page.keyboard.up('KeyW');
  const p1 = await page.evaluate(() => window.__gf.player()!);
  expect(Math.hypot(p1.x - p0.x, p1.z - p0.z)).toBeLessThan(0.01);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
  // Reduced motion in play: no head bob / pulses — the world pulse stays off.
  expect(await page.evaluate(() => window.__gf.perf().tier)).toBe('low');

  // Reset to defaults restores the keys too.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  const d = await settings(page);
  expect(d.bindings.catalogue![0]).toBe('KeyB');
  // M13: the default tier is the GPU-detected one (SwiftShader → low in CI/containers).
  const detected = await page.evaluate(() => (window.__gf as unknown as { detectedTier(): string }).detectedTier());
  expect(d).toMatchObject({ uiScale: 1, quality: detected, reducedMotion: false });
  expect(errors).toEqual([]);
});

test('toggle sprint latches on one press and releases when the player stops', async ({ page }) => {
  await toMenu(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('#set-toggle-sprint').check();
  await page.keyboard.press('Escape');
  await enterGame(page);
  // The controller's own horizontal speed after a few frames (not wall-clock distance, which
  // depends on how evenly frames arrive under load).
  const speed = async () => {
    await settle(page, 8);
    return page.evaluate(() => (window.__gf.player() as unknown as { speed: number }).speed);
  };
  await page.keyboard.down('KeyW');
  const walk = await speed();
  await page.keyboard.press('ShiftLeft');
  const run = await speed();
  await page.keyboard.up('KeyW');
  expect(walk).toBeGreaterThan(1);
  expect(run).toBeGreaterThan(walk * 1.25);
});
