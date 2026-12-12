// Captures docs/screenshots/m3-basin-factory.png, m3-diagnostics.png and m3-basin-arrival.png from
// the e2e build (test bridge needed to fast-forward the scripted Stage 1–3 reference player). Usage:
//   npm run build:e2e && npm run preview:e2e   (other shell)
//   node scripts/screenshot-m3.mjs [baseUrl]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${base}?debug&adaptive=0&quality=high`);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
await page.click('#btn-new-game');
await page.click('#btn-skip');
await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
console.log('gates at', run.gate1, run.gate2, run.gate3);
await page.evaluate(() => window.__gf.test.runTicks(120));
await page.keyboard.press('F3'); // hide the perf overlay for the pictures
await page.keyboard.down('KeyW');
await page.waitForTimeout(300);
await page.keyboard.up('KeyW');
await page.waitForTimeout(9000); // toasts, captions and the event banner clear
mkdirSync('docs/screenshots', { recursive: true });
const shots = [
  ['m3-basin-factory', [147, 1.2, 14], [134, 0.6, -2], false],
  ['m3-diagnostics', [147, 1.2, 14], [134, 0.6, -2], true],
  ['m3-basin-arrival', [100.5, 0, 1], [128, 3.5, 2], false],
];
for (const [name, p, l, diag] of shots) {
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], p[1], p[2]);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, [p, l]);
  if (diag) await page.keyboard.press('Tab');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
  if (diag) await page.keyboard.press('Tab');
  console.log(`saved docs/screenshots/${name}.png`);
}
console.log('page errors:', errors.length ? errors : 'none');
await browser.close();
