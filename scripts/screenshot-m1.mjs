// Captures docs/screenshots/m1-starter-factory.png from the e2e build (test bridge needed to
// fast-forward the scripted Stage 1 reference player). Usage:
//   npm run build:e2e && npm run preview:e2e   (other shell)
//   node scripts/screenshot-m1.mjs [baseUrl]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto(`${base}?debug&adaptive=0&quality=high`);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
await page.click('#btn-new-game');
await page.click('#btn-skip');
await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
const run = await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
console.log('gate at', run.gate);
// Let the next meal-free quiet period run a little so packets and colony glow are visible.
await page.evaluate(() => window.__gf.test.runTicks(60));
await page.evaluate(() => {
  window.__gf.test.teleport(5.5, 0, 4.5);
  window.__gf.test.lookAt(-1.5, 0.2, -7.5);
});
// Hide the perf overlay for the picture.
await page.keyboard.press('F3');
await page.waitForTimeout(5000);
mkdirSync('docs/screenshots', { recursive: true });
await page.screenshot({ path: 'docs/screenshots/m1-starter-factory.png' });
console.log('saved docs/screenshots/m1-starter-factory.png');
await browser.close();
