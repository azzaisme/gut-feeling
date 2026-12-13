// M13 A/B on identical content: one game (reference campaign), fixed views, then each named
// `renderTweak` variant (tone mapping / exposure / bloom / knee / fxaa) captured on the same frame.
// Usage (e2e build + preview running):
//   node scripts/m13-ab.mjs --quality=high --views=basinHero,distalHero --out=dir \
//     --variants='{"current":{},"nobloom":{"bloom":0}}'
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const base = 'http://127.0.0.1:4173/';
const quality = arg('quality', 'high');
const out = arg('out', 'docs/screenshots/m13-audit');
const scale = Number(arg('scale', '1'));
const variants = JSON.parse(arg('variants', '{"current":{}}'));
const VIEWS = {
  basin: [[146, 12], [130, 1, -2]],
  distal: [[128.5, 46], [110, 0.5, 62]],
  basinHero: [[109, -8.5], [125, 3.2, 0]],
  distalHero: [[125.5, 45], [125, 5.5, 66]],
  villi: [[66, -6], [72, 2.2, -16]],
  niche: [[2, 13], [-2, 1.2, -6]],
};
const views = arg('views', 'basinHero,distalHero').split(',');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.goto(`${base}?debug&adaptive=0&quality=${quality}`);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 90000 });
await page.addStyleTag({ content: '#hud, .hud, .perf-overlay, #perf-overlay { visibility: hidden !important; }' });
await page.click('#btn-new-game');
await page.click('#btn-skip');
await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
await page.evaluate(() => window.__gf.test.setAutoTick(false));
await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600));
await page.evaluate(() => window.__gf.test.runTicks(120));
const frames = async (n) => {
  const f0 = await page.evaluate(() => window.__gf.frames());
  await page.waitForFunction(([f, k]) => window.__gf.frames() >= f + k, [f0, n], { timeout: 180000 });
};
for (const v of views) {
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], 0, p[1], 0);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, VIEWS[v]);
  await frames(8);
  for (const [name, tw] of Object.entries(variants)) {
    await page.evaluate((t) => window.__gf.renderTweak(t), tw);
    await frames(6);
    await page.screenshot({ path: `${out}/${quality}-${v}-${name}.png` });
    console.log(`saved ${out}/${quality}-${v}-${name}.png`);
  }
}
await browser.close();
