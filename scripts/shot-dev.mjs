// Dev helper (M10 art iteration): one campaign, many views, HUD optional.
// node scripts/shot-dev.mjs <outDir> [--quality=high] [--hud] [--state=healthy|basin|distal|fresh] [--views=name:x,z,lx,ly,lz;...]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=') ?? d;
const out = process.argv[2];
const quality = arg('quality', 'high');
const state = arg('state', 'healthy');
const hud = process.argv.includes('--hud');
const scale = Number(arg('scale', 1));
const base = arg('base', 'http://127.0.0.1:4173/');
const DEF = {
  niche: [2, 13, -2, 1.2, -6], villus: [52, 10, 66, 2, -4], basin: [146, 12, 128, 2, -2], distal: [128.5, 46, 112, 2, 64],
  basinref: [108, 10, 125, 3, 0], distalref: [133, 50, 120, 3, 70],
};
const views = arg('views', 'basin,distal').split(';').flatMap((v) => v.split(',').length === 1 ? v.split(',') : [v]).map((v) => {
  if (v.includes(':')) { const [n, c] = v.split(':'); return [n, c.split(',').map(Number)]; }
  return [v, DEF[v]];
});
mkdirSync(out, { recursive: true });
const t0 = Date.now();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${base}?debug&adaptive=0&quality=${quality}`);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
await page.addStyleTag({ content: '.perf-overlay, #perf-overlay { display: none !important; }' });
await page.click('#btn-new-game'); await page.click('#btn-skip'); await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
await page.evaluate(() => window.__gf.test.setAutoTick(false));
if (!hud) await page.addStyleTag({ content: 'body *:not(canvas) { visibility: hidden !important; } #app, canvas { visibility: visible !important; }' });
if (state === 'healthy') { await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600)); await page.evaluate(() => window.__gf.test.runTicks(120)); }
if (state === 'basin') await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
if (state === 'distal') await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
console.log('state ready', ((Date.now() - t0) / 1000).toFixed(1), 's');
const frames = async (n) => { const f0 = await page.evaluate(() => window.__gf.frames()); await page.waitForFunction(([f, k]) => window.__gf.frames() >= f + k, [f0, n], { timeout: 120000 }); };
for (const [name, c] of views) {
  await page.evaluate((c) => { window.__gf.test.teleport(c[0], 0, c[1], 0); window.__gf.test.lookAt(c[2], c[3], c[4]); }, c);
  await page.evaluate(() => window.__gf.test.runTicks(2));
  await frames(8);
  await page.screenshot({ path: `${out}/${name}.png` });
  const info = await page.evaluate(() => window.__gf.perf?.() ?? null).catch(() => null);
  console.log('saved', name, info ? JSON.stringify(info).slice(0, 200) : '');
}
console.log(errors.length ? 'errors:\n' + errors.join('\n') : 'no console errors', ((Date.now() - t0) / 1000).toFixed(1), 's');
await browser.close();
