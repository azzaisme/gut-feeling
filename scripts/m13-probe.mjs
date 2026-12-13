// M13 render audit probe: for each tier, plays the Stage 1–5 reference campaign (real commands via
// the e2e test bridge), then visits fixed views and records renderer.info + the debug renderAudit()
// breakdown (config, render targets, per-mesh triangles/materials) and a screenshot per view.
// Usage: npm run build:e2e && npm run preview:e2e (other shell);
//   node scripts/m13-probe.mjs [baseUrl] [--tiers=low,medium,high] [--out=dir] [--tag=before]
//        [--views=basin,distal,basinHero,distalHero,villi,microbes,fermenter] [--scale=1] [--no-shots]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const base = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:4173/';
const tiers = arg('tiers', 'low,medium,high').split(',');
const out = arg('out', 'docs/screenshots/m13-audit');
const tag = arg('tag', 'probe');
const scale = Number(arg('scale', '1'));
const shots = !process.argv.includes('--no-shots');
const campaign = arg('campaign', '5');
const VIEWS = {
  // measure-perf.mjs --campaign4 viewpoints (the owner's real-GPU table).
  basin: [[146, 12], [130, 1, -2]],
  distal: [[128.5, 46], [110, 0.5, 62]],
  // Reference-framed hero views (screenshot-m12.mjs).
  basinHero: [[109, -8.5], [125, 3.2, 0]],
  distalHero: [[125.5, 45], [125, 5.5, 66]],
  villi: [[66, -6], [72, 2.2, -16]],
};
const want = arg('views', 'basin,distal,basinHero,distalHero,villi,microbes,fermenter').split(',');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const report = { tag, when: new Date().toISOString(), tiers: {} };
for (const q of tiers) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}?debug&adaptive=0&quality=${q}`);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 90000 });
  await page.addStyleTag({ content: '.perf-overlay, #perf-overlay { display: none !important; }' });
  await page.click('#btn-new-game');
  await page.click('#btn-skip');
  await page.click('#btn-enter');
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  if (campaign === '4') await page.evaluate(() => window.__gf.test.runReferenceCampaign4(2400));
  else await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600));
  await page.evaluate(() => window.__gf.test.runTicks(120));
  const frames = async (n) => {
    const f0 = await page.evaluate(() => window.__gf.frames());
    await page.waitForFunction(([f, k]) => window.__gf.frames() >= f + k, [f0, n], { timeout: 180000 });
  };
  const views = { ...VIEWS };
  const extra = await page.evaluate(() => {
    const g = window.__gf.game();
    const near = (id) => window.__gf.test.machinesNear(0, 0, 400).find((x) => x.id === id);
    const f = g.structures.find((s) => s.defId === 'fermenter' && s.mature);
    const c = g.structures.find((m) => /Colony$/.test(m.defId) && m.region === 'villus' && m.mature);
    const fa = f ? near(f.id) : null;
    const ca = c ? near(c.id) : null;
    return { fermenter: fa ? [[fa.x + 3.2, fa.z + 4.2], [fa.x, 1.4, fa.z]] : null, microbes: ca ? [[ca.x + 1.6, ca.z + 2.4], [ca.x, 0.35, ca.z]] : null };
  });
  if (extra.fermenter) views.fermenter = extra.fermenter;
  if (extra.microbes) views.microbes = extra.microbes;
  report.tiers[q] = {};
  for (const name of want) {
    const v = views[name];
    if (!v) continue;
    await page.evaluate(([p, l]) => {
      window.__gf.test.teleport(p[0], 0, p[1], 0);
      window.__gf.test.lookAt(l[0], l[1], l[2]);
    }, v);
    await page.evaluate(() => window.__gf.test.runTicks(2));
    await frames(8);
    const audit = await page.evaluate(() => window.__gf.renderAudit());
    report.tiers[q][name] = audit;
    if (shots) await page.screenshot({ path: `${out}/${tag}-${q}-${name}.png` });
    console.log(`${q} ${name}: calls ${audit.info.calls} tris ${audit.info.triangles} programs ${audit.info.programs} (scene rows ${audit.totals.meshes}, transparent ${audit.totals.transparentMeshes})`);
  }
  report.tiers[q].errors = errors;
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/${tag}.json`, JSON.stringify(report, null, 1));
console.log(`wrote ${out}/${tag}.json`);
