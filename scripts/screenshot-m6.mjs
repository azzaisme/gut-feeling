// Captures docs/screenshots/m6-*.png from the e2e build: the scripted reference player (real
// commands) builds the Stage 1–5 factory and its Stage 6 prep; then the neural console with the
// readiness checklist, the final-test HUD (timeline, goal, live readiness) during the dry phase, the
// ending tour (droplet chase, pull-back, host silhouette + line, title) and the results screen. The
// wall-clock simulation is frozen (bridge setAutoTick) and the test is accelerated with runTicks.
// Usage:
//   npm run build:e2e && npm run preview:e2e   (other shell)
//   node scripts/screenshot-m6.mjs [baseUrl]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:4173/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${base}?debug&adaptive=0&quality=high`);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
await page.click('#btn-new-game');
await page.click('#btn-skip');
await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
await page.evaluate(() => window.__gf.test.setAutoTick(false));
mkdirSync('docs/screenshots', { recursive: true });
const save = async (name) => {
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
  console.log(`saved docs/screenshots/${name}.png`);
};
const resumeTo = async (target) => {
  await page.waitForFunction((t) => window.__gf.state() === t || window.__gf.state() === 'PAUSED', target);
  if ((await page.evaluate(() => window.__gf.state())) === 'PAUSED') {
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Resume' }).click();
  }
  await page.waitForFunction((t) => window.__gf.state() === t, target);
};
const prep = await page.evaluate(() => window.__gf.test.runReferenceFinalePrep(false));
console.log('gate 5 at', prep.gate5);
await resumeTo('PLAYING');
await page.evaluate(() => {
  window.__gf.test.teleport(127, 0, 97.5, 0);
  window.__gf.test.lookAt(130, 2.6, 100.5);
});
await page.waitForTimeout(1500);
await page.keyboard.press('KeyE');
await page.waitForSelector('#finale-console:not([hidden])');
await page.waitForTimeout(400);
await save('m6-console-readiness');
await page.click('#btn-finale-begin');
await page.click('#btn-finale-begin');
await page.waitForFunction(() => window.__gf.game().finale.status === 'forecast');
await resumeTo('FINALE');
// Dry phase in the distal colon: the adaptive regulator has opened the reserve.
await page.evaluate(() => window.__gf.test.runTicks(4 * (30 + 200)));
await page.evaluate(() => {
  window.__gf.test.teleport(104, 1.5, 84, 0);
  window.__gf.test.lookAt(107, 1.2, 75);
});
await page.waitForTimeout(2500);
await save('m6-final-test-hud');
await page.evaluate(() => window.__gf.test.runTicks(4 * 162));
await page.waitForFunction(() => window.__gf.state() === 'ENDING', null, { timeout: 30000 });
await page.waitForFunction(() => (window.__gf.game().endingT ?? 0) > 5);
await save('m6-ending-droplet');
await page.waitForFunction(() => (window.__gf.game().endingT ?? 0) > 17);
await save('m6-ending-pullback');
await page.waitForFunction(() => (window.__gf.game().endingT ?? 0) > 25);
await save('m6-ending-silhouette');
await page.waitForFunction(() => window.__gf.state() === 'RESULTS', null, { timeout: 30000 });
await page.waitForTimeout(400);
await save('m6-results');
console.log(errors.length ? `console errors: ${errors.join(' | ')}` : 'no console errors');
await browser.close();
