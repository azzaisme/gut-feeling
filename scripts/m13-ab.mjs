// M13 A/B on identical content: one game (reference campaign), fixed views, then each named
// `renderTweak` variant (tone mapping / exposure / bloom / knee / fxaa) captured on the same frame.
// Usage (e2e build + preview running):
//   node scripts/m13-ab.mjs --quality=high --views=basinHero,distalHero --out=dir \
//     --variants='{"current":{},"nobloom":{"bloom":0}}'
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const base = arg('base', 'http://127.0.0.1:4173/');
const settle = Number(arg('settle', '24'));
const quality = arg('quality', 'high');
const out = arg('out', 'docs/screenshots/m13-audit');
const scale = Number(arg('scale', '1'));
const variants = JSON.parse(arg('variants', '{"current":{}}'));
// Tweaks are stateful: every variant is applied on top of this reset (the build's defaults).
const reset = JSON.parse(arg('reset', '{"exposureScale":1}'));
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
const dyn = await page.evaluate(() => {
  const g = window.__gf.game();
  const near = (id) => window.__gf.test.machinesNear(0, 0, 400).find((x) => x.id === id);
  const f = g.structures.find((s) => s.defId === 'fermenter' && s.mature);
  const c = g.structures.find((m) => /Colony$/.test(m.defId) && m.region === 'villus' && m.mature);
  const fa = f ? near(f.id) : null;
  const ca = c ? near(c.id) : null;
  return { fermenter: fa ? [[fa.x + 3.2, fa.z + 4.2], [fa.x, 1.4, fa.z]] : null, microbes: ca ? [[ca.x + 1.6, ca.z + 2.4], [ca.x, 0.35, ca.z]] : null };
});
Object.assign(VIEWS, Object.fromEntries(Object.entries(dyn).filter(([, v]) => v)));
for (const v of views) {
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], 0, p[1], 0);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, VIEWS[v]);
  // Transient arrival effects (discovery beams, region fades) must settle before A/B captures.
  await frames(settle);
  const list = Object.entries(variants);
  // The first variant is captured again at the end to show the content did not drift meanwhile.
  if (list.length > 1) list.push([`${list[0][0]}-again`, list[0][1]]);
  for (const [name, tw] of list) {
    await page.evaluate((t) => window.__gf.renderTweak(t), { ...reset, ...tw });
    await frames(6);
    await page.screenshot({ path: `${out}/${quality}-${v}-${name}.png` });
    console.log(`saved ${out}/${quality}-${v}-${name}.png`);
  }
}
await browser.close();
