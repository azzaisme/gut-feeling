// Captures docs/screenshots/m2-villus-factory.png and m2-villus-arrival.png from the e2e build
// (test bridge needed to fast-forward the scripted Stage 1 + Stage 2 reference player). Usage:
//   npm run build:e2e && npm run preview:e2e   (other shell)
//   node scripts/screenshot-m2.mjs [baseUrl]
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
const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
console.log('gates at', run.gate1, run.gate2);
await page.evaluate(() => window.__gf.test.runTicks(80));
await page.keyboard.press('F3'); // hide the perf overlay for the pictures
// Take a step so the controls hint fades, then let toasts and the event banner clear.
await page.keyboard.down('KeyW');
await page.waitForTimeout(300);
await page.keyboard.up('KeyW');
await page.waitForTimeout(9000);
mkdirSync('docs/screenshots', { recursive: true });
const shots = [
  ['m2-villus-factory', [58, 1.5, 14.5], [66, 0.2, -2.5]],
  ['m2-villus-arrival', [40.5, 0, 1.5], [72, 4.5, -1]],
];
for (const [name, p, l] of shots) {
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], p[1], p[2]);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, [p, l]);
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
  console.log(`saved docs/screenshots/${name}.png`);
}
await browser.close();
