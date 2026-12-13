// M8 screenshot set on the RELEASE build (spec §18.3: menu, starter factory, each later region,
// diagnostics, immune dispatch, final test, results). Two phases:
//  A. The e2e build (test bridge) plays the scripted reference factory with real commands and
//     writes save files at each moment (state + player pose) — no screenshots are taken there.
//  B. The production ZIP, extracted and served over HTTP (scripts/serve-zip.mjs), imports each save
//     file through the real Load → Import… UI, loads it and is photographed. So every picture shows
//     the shipped build, reached through its own save/import path.
// Usage:
//   npm run build:e2e && npm run preview:e2e                       (shell 1, port 4173)
//   npm run build && npm run zip && node scripts/serve-zip.mjs     (shell 2, port 4180)
//   node scripts/screenshot-m8.mjs [--only=name,name]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';

const E2E = 'http://127.0.0.1:4173/';
const RELEASE = 'http://127.0.0.1:4180/';
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const only = onlyArg ? new Set(onlyArg.split('=')[1].split(',')) : null;
const FIX = '/tmp/gut-feeling-m8-shots';
mkdirSync(FIX, { recursive: true });
mkdirSync('docs/screenshots', { recursive: true });
const browser = await chromium.launch();
const errors = [];

// ---------------------------------------------------------------- phase A: fixtures (e2e build)
async function e2ePage() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(`A: ${e.message}`));
  await page.goto(`${E2E}?debug&adaptive=0&quality=low`);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
  await page.click('#btn-new-game');
  await page.click('#btn-skip');
  await page.click('#btn-enter');
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  return page;
}
async function fixture(page, name, p, l) {
  const text = await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], p[1], p[2]);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
    return window.__gf.test.saveText();
  }, [p, l]);
  writeFileSync(`${FIX}/${name}.json`, text);
  console.log(`fixture ${name}: ${(text.length / 1024).toFixed(0)} KiB`);
}
const want = (n) => !only || only.has(n);
if (!existsSync(`${FIX}/results.json`) || process.argv.includes('--fresh')) {
  let page = await e2ePage();
  await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
  await page.evaluate(() => window.__gf.test.runTicks(80));
  await fixture(page, 'starter', [5.5, 0, 4.5], [-1.5, 0.2, -7.5]);
  await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
  await page.evaluate(() => window.__gf.test.runTicks(120));
  await fixture(page, 'villus', [58, 1.5, 14.5], [66, 0.2, -2.5]);
  await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
  await page.evaluate(() => window.__gf.test.runTicks(120));
  await fixture(page, 'basin', [147, 1.2, 14], [134, 0.6, -2]);
  await page.evaluate(() => window.__gf.test.runReferenceCampaign4(2400));
  await page.evaluate(() => window.__gf.test.runTicks(120));
  await fixture(page, 'distal', [128.5, 3.2, 46], [110, 0.3, 60]);
  // Immune dispatch: orders in flight from both beacons onto seeded patches.
  await page.evaluate(() => window.__gf.test.pathogenStress(8));
  await page.evaluate(() => window.__gf.test.runTicks(14));
  const ord = await page.evaluate(() => {
    const g = window.__gf.game();
    const o = g.orders.find((x) => x.region === 'distal') ?? g.orders[0];
    const p = g.patches.find((x) => x.id === o?.patch);
    return { o, p };
  });
  console.log('order', JSON.stringify(ord.o));
  // Camera halfway between the distal centre and the targeted patch (same framing as M4).
  const pos = { 'distal-p1': [102, 68], 'distal-p2': [144, 48], 'distal-p3': [119.5, 75], 'distal-p4': [131, 82] }[ord.p?.id] ?? [119.5, 75];
  await fixture(page, 'immune', [pos[0] + (125 - pos[0]) * 0.5, 2.6, pos[1] + (58 - pos[1]) * 0.5], [pos[0], 0.4, pos[1]]);
  await page.close();
  // Final test: prep, Begin, into the dry phase; then the win.
  page = await e2ePage();
  await page.evaluate(() => window.__gf.test.runReferenceFinalePrep(false));
  await page.evaluate(() => window.__gf.test.command({ type: 'StartFinale' }));
  await page.evaluate(() => window.__gf.test.runTicks(4 * (30 + 200)));
  await fixture(page, 'finale', [104, 1.5, 84], [107, 1.2, 75]);
  await page.evaluate(() => window.__gf.test.runTicks(4 * 162));
  await fixture(page, 'results', [127, 1.7, 93.5], [124, 0.6, 105]);
  await page.close();
}

// ---------------------------------------------------------------- phase B: release ZIP
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`B: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`B: ${m.text()}`));
const external = [];
page.on('request', (r) => !r.url().startsWith(RELEASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:') && external.push(r.url()));
const shot = async (name) => {
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
  console.log(`saved docs/screenshots/${name}.png`);
};
async function menu() {
  await page.goto(`${RELEASE}?debug&adaptive=0&quality=medium`);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
  await page.keyboard.press('F3'); // hide the perf overlay
}
async function loadFixture(name) {
  await menu();
  await page.click('#btn-load');
  const chooser = page.waitForEvent('filechooser');
  await page.click('#slot-import-slot1');
  if (await page.isVisible('#btn-slot-confirm')) await page.click('#btn-slot-confirm');
  await (await chooser).setFiles({ name: `${name}.json`, mimeType: 'application/json', buffer: readFileSync(`${FIX}/${name}.json`) });
  await page.waitForSelector('#slot-status[data-result="ok"]');
  await page.click('#slot-load-slot1');
  await page.waitForFunction(() => ['PLAYING', 'FINALE', 'SANDBOX', 'RESULTS', 'PAUSED'].includes(window.__gf.state()));
  // No mouse movement after this point: with the pointer locked it would turn the camera.
}
if (want('m8-menu')) {
  await menu();
  await page.waitForTimeout(2500);
  await shot('m8-menu');
}
for (const [name, file, extra] of [
  ['m8-starter-factory', 'starter'],
  ['m8-villus', 'villus'],
  ['m8-basin', 'basin'],
  ['m8-diagnostics', 'basin', 'tab'],
  ['m8-distal', 'distal'],
  ['m8-immune-dispatch', 'immune'],
  ['m8-final-test', 'finale'],
  ['m8-results', 'results'],
]) {
  if (!want(name)) continue;
  await loadFixture(file);
  await page.waitForTimeout(3500); // toasts and captions settle
  if (extra === 'tab') {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(1500);
  }
  await shot(name);
}
if (want('m8-slots')) {
  await menu();
  await page.click('#btn-load');
  await page.waitForTimeout(600);
  await shot('m8-slots');
}
console.log(errors.length ? `errors: ${errors.join(' | ')}` : 'no console errors');
console.log(external.length ? `EXTERNAL REQUESTS: ${external.join(' ')}` : 'no external requests');
await browser.close();
