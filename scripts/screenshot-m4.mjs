// Captures docs/screenshots/m4-distal-factory.png, m4-immune-dispatch.png, m4-map-patches.png,
// m4-distal-arrival.png and m4-waste-outlet.png from the e2e build (the test bridge fast-forwards the
// scripted Stage 1–3 reference player, then real commands grow and use the distal factory). Usage:
//   npm run build:e2e && npm run preview:e2e   (other shell)
//   node scripts/screenshot-m4.mjs [baseUrl] [--only=name]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:4173/';
const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: only ? 1 : 2 });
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
await page.keyboard.press('F3');
mkdirSync('docs/screenshots', { recursive: true });
const shoot = async (name, p, l, wait = 3500) => {
  if (only && name !== only) return;
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], p[1], p[2]);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, [p, l]);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
  console.log(`saved docs/screenshots/${name}.png`);
};
const r3 = await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
console.log('gates at', r3.gate1, r3.gate2, r3.gate3);
// Distal arrival: the damaged colon, healing arch ahead, patches with their halos.
await page.evaluate(() => window.__gf.test.runTicks(160));
await page.keyboard.down('KeyW');
await page.waitForTimeout(200);
await page.keyboard.up('KeyW');
await page.waitForTimeout(8000);
await shoot('m4-distal-arrival', [125, 0, 41], [125, 6, 70]);
// Map with patches: aim at the demo beacon (selects it), open the map, then target the strongest
// distal patch by clicking it on the map (the real UI path) and watch the white blood cells.
await page.evaluate(() => {
  window.__gf.test.teleport(138, 0, 50.5, 0);
  window.__gf.test.lookAt(138, 1.6, 55.5);
});
await page.waitForTimeout(500);
await page.keyboard.press('KeyM');
await page.waitForTimeout(800);
if (!only || only === 'm4-map-patches') {
  await page.screenshot({ path: 'docs/screenshots/m4-map-patches.png' });
  console.log('saved docs/screenshots/m4-map-patches.png');
}
const target = await page.evaluate(() => window.__gf.game().patches.filter((p) => p.region === 'distal').sort((a, b) => b.strength - a.strength)[0]);
await page.locator(`svg g[data-patch="${target.id}"]`).click();
await page.waitForTimeout(1200);
if ((await page.evaluate(() => window.__gf.state())) === 'PAUSED') await page.getByRole('button', { name: 'Resume' }).click();
await page.waitForFunction(() => window.__gf.game().orders[0]?.phase === 'suppress', null, { timeout: 20000 });
await page.waitForTimeout(1500);
const tp = await page.evaluate((id) => {
  const s = window.__gf.game();
  return s.patches.find((p) => p.id === id) ? id : null;
}, target.id);
const pos = { 'distal-p1': [102, 68], 'distal-p2': [144, 48], 'distal-p3': [119.5, 75], 'distal-p4': [131, 82] }[target.id] ?? [119.5, 75];
console.log('dispatched at', target.id, tp);
const cam = [pos[0] + (125 - pos[0]) * 0.5, 2.6, pos[1] + (58 - pos[1]) * 0.5];
await shoot('m4-immune-dispatch', cam, [pos[0], 0.4, pos[1]], 600);
// Continue to the Stage 4 gate with the reference distal factory.
const r4 = await page.evaluate(() => window.__gf.test.runReferenceCampaign4(2400));
console.log('gate 4 at', r4.gate4);
await page.waitForTimeout(6000);
await shoot('m4-distal-factory', [128.5, 3.2, 46], [110, 0.3, 60]);
await shoot('m4-waste-outlet', [127, 1.7, 93.5], [124, 0.6, 105]);
console.log('page errors:', errors.length ? errors : 'none');
await browser.close();
