import { expect, test } from '@playwright/test';

/**
 * M12 "Show performance": a Settings toggle (off by default, persisted with the other settings)
 * shows a corner panel with fps, frame p50/p95, tier, render scale/DPR, draws, triangles and the GPU
 * renderer string, plus a "Copy stats" button. Runs without ?debug, like a release build.
 */
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('Show performance: off by default, toggles the stats panel, copies one line, persists across a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?adaptive=0');
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible({ timeout: 30_000 });
  const panel = page.locator('#stats-panel');
  await expect(panel).toBeHidden();

  await page.getByRole('button', { name: 'Settings' }).click();
  const toggle = page.locator('#set-show-perf');
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(panel).toBeVisible();
  // Values fill in within a few 250 ms refreshes.
  await expect(page.locator('#stats-tier')).toHaveText(/^(low|medium|high)$/);
  await expect(page.locator('#stats-fps')).toHaveText(/^\d+$/);
  await expect(page.locator('#stats-frame')).toHaveText(/p50 [\d.]+ · p95 [\d.]+ ms/);
  await expect(page.locator('#stats-scale')).toHaveText(/[\d.]+ · dpr [\d.]+/);
  await expect(page.locator('#stats-draws')).toHaveText(/^[1-9]\d*$/);
  await expect(page.locator('#stats-tris')).toHaveText(/\d/);
  await expect(page.locator('#stats-gpu')).not.toHaveText('');

  await page.locator('#stats-copy').click();
  await expect(panel.getByRole('status')).toHaveText('Copied');
  const line = await page.evaluate(() => navigator.clipboard.readText());
  expect(line).not.toContain('\n');
  for (const key of ['fps', 'p50', 'p95', 'tier', 'scale', 'dpr', 'draws', 'tris', 'gpu']) expect(line).toContain(key);

  // Persisted: still on after a reload.
  await page.reload();
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible({ timeout: 30_000 });
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#set-show-perf')).toBeChecked();
  await page.locator('#set-show-perf').uncheck();
  await expect(panel).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible({ timeout: 30_000 });
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});
