// Bare timing run of the production build: boots, enters play, walks a fixed route and reports
// frame-time tails, CPU time, tick p95, draws and the renderer profile line.
// Usage: npm run build && npm run preview  (in another shell), then
//   node scripts/measure-perf.mjs [baseUrl] [quality] [seconds] [--headed] [--stress=N]
// --stress=N needs the e2e build (npm run build:e2e && npm run preview:e2e): it grows N machines
// with links through real commands via the test bridge, then measures looking over the factory.
// --campaign (M2) first runs the Stage 1 + Stage 2 reference factory (villus forest open), so the
// stress layout populates both regions; --campaign3 (M3) runs Stages 1–3 (basin open) so all three
// regions are populated; --view=villus|corridor|basin|basin-gate picks the measured viewpoint.
// Note: in a headless container WebGL runs on SwiftShader (CPU). Such numbers prove function only;
// real FPS must be measured on target hardware (see docs/PERFORMANCE.md).
import { chromium } from '@playwright/test';
import os from 'node:os';

const [base = 'http://127.0.0.1:4173/', quality = 'medium', secondsArg = '10'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const headed = process.argv.includes('--headed');
const stressArg = process.argv.find((a) => a.startsWith('--stress'));
const stress = stressArg ? Number(stressArg.split('=')[1] ?? 40) : 0;
const seconds = Number(secondsArg);
const campaign5 = process.argv.includes('--campaign5');
const campaign4 = campaign5 || process.argv.includes('--campaign4');
const linksArg = process.argv.find((a) => a.startsWith('--links='));
const targetLinks = linksArg ? Number(linksArg.split('=')[1]) : 0;
const campaign3 = campaign4 || process.argv.includes('--campaign3');
const campaign = campaign3 || process.argv.includes('--campaign');
const patchArg = process.argv.find((a) => a.startsWith('--patches='));
const stressPatches = patchArg ? Number(patchArg.split('=')[1]) : 12;
const viewArg = process.argv.find((a) => a.startsWith('--view='));
const view = viewArg ? viewArg.split('=')[1] : 'villus';
const url = `${base}?debug&quality=${quality}&adaptive=0`;

const browser = await chromium.launch({ headless: !headed });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const profile = [];
page.on('console', (m) => {
  if (m.text().startsWith('[gut-feeling]')) profile.push(m.text());
});
await page.goto(url);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
await page.click('#btn-new-game');
await page.click('#btn-skip');
await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
let stressInfo = null;
if (stress > 0) {
  // Real gameplay first (reference factory), then the stress layout on every pad.
  if (campaign5) await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600));
  else if (campaign4) await page.evaluate(() => window.__gf.test.runReferenceCampaign4(2400));
  else if (campaign3) await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
  else if (campaign) await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
  else await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
  stressInfo = await page.evaluate((n) => window.__gf.test.stress(n), stress);
  if (targetLinks > 0) stressInfo.densified = await page.evaluate((n) => window.__gf.test.densify(n), targetLinks);
  await page.evaluate(() => window.__gf.test.runTicks(40));
  await page.evaluate((v) => {
    if (v === 'distal') {
      // The distal factory on the west pad, the healing arch behind it (basin culled).
      window.__gf.test.teleport(128.5, 0, 46);
      window.__gf.test.lookAt(110, 0.5, 62);
    } else if (v === 'distal-gate') {
      // In the basin looking south down the corridor into the distal colon: both regions are drawn.
      window.__gf.test.teleport(125, 0, 14);
      window.__gf.test.lookAt(125, 2, 50);
    } else if (v === 'corridor') {
      // In the niche looking east through the outlet: both regions are drawn.
      window.__gf.test.teleport(6, 0, 2);
      window.__gf.test.lookAt(40, 2, 0);
    } else if (v === 'basin') {
      // The basin factory on the east pad, the chamber behind it.
      window.__gf.test.teleport(146, 0, 12);
      window.__gf.test.lookAt(130, 1, -2);
    } else if (v === 'basin-gate') {
      // In the villus looking east down the corridor into the basin: both regions are drawn.
      window.__gf.test.teleport(74, 0, 1);
      window.__gf.test.lookAt(110, 2, 0);
    } else if (v === 'villus') {
      window.__gf.test.teleport(52, 0, 10);
      window.__gf.test.lookAt(64, 0, -4);
    } else {
      window.__gf.test.teleport(2, 0, 13);
      window.__gf.test.lookAt(-2, 0, -6);
    }
  }, campaign ? view : 'niche');
  await page.waitForTimeout(3000); // warm-up, standing still over the factory
  // M4 stress scene (spec §15.4): ≥ 12 pathogen patches and two immune orders under way.
  if (campaign4) {
    stressInfo.pathogens = await page.evaluate((n) => window.__gf.test.pathogenStress(n), stressPatches);
    await page.waitForTimeout(1500);
  }
} else {
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3000); // warm-up
}
await page.evaluate(() => window.__gf.resetFrameStats());
// Collect every presented frame's interval from rAF in the page for the measured window.
const result = await page.evaluate(async (ms) => {
  const frames = [];
  let last = performance.now();
  const start = last;
  await new Promise((resolve) => {
    const step = (t) => {
      frames.push(t - last);
      last = t;
      if (t - start < ms) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
  const p = window.__gf.perf();
  return { frames, perf: p, profile: window.__gf.profile() };
}, seconds * 1000);
if (!stress) await page.keyboard.up('KeyW');
const game = await page.evaluate(() => (window.__gf.game ? window.__gf.game() : null));
await browser.close();

const f = result.frames.slice(1).sort((a, b) => a - b);
const pct = (q) => f[Math.min(f.length - 1, Math.max(0, Math.ceil((q / 100) * f.length) - 1))];
const median = pct(50);
const onePctLow = 1000 / (f.slice(Math.floor(f.length * 0.99)).reduce((a, b) => a + b, 0) / Math.max(1, f.length - Math.floor(f.length * 0.99)));
const out = {
  url,
  machine: `${os.cpus()[0]?.model ?? 'cpu'} x${os.cpus().length}, load ${os.loadavg().map((v) => v.toFixed(2)).join('/')}`,
  frames: f.length,
  avgFps: +(1000 / (f.reduce((a, b) => a + b, 0) / f.length)).toFixed(1),
  medianMs: +median.toFixed(2),
  p95Ms: +pct(95).toFixed(2),
  p99Ms: +pct(99).toFixed(2),
  onePercentLowFps: +onePctLow.toFixed(1),
  over2xMedian: f.filter((v) => v > 2 * median).length,
  cpuP95Ms: +result.perf.cpuP95.toFixed(3),
  tickP95Ms: +result.perf.tickP95.toFixed(3),
  drawCalls: result.perf.drawCalls,
  triangles: result.perf.triangles,
  programs: result.perf.programs,
  heapMB: result.perf.heapMB === null ? null : +result.perf.heapMB.toFixed(1),
  profile: result.profile,
  stress: stressInfo,
  machines: game?.machines ?? null,
  machinesByRegion: game?.structures ? game.structures.reduce((acc, m) => ((acc[m.region] = (acc[m.region] ?? 0) + 1), acc), {}) : null,
  links: game ? game.links.length : null,
  view: campaign ? view : 'niche',
  regionsDrawn: game ? { niche: game.nicheVisible, villus: game.villusVisible, basin: game.basinVisible, distal: game.distalVisible } : null,
  patches: game?.patches ? game.patches.length : null,
  ordersAtEnd: game?.orders ? game.orders.map((o) => `${o.region}:${o.phase}`) : null,
  pathogenViews: game?.pathogenViews ?? null,
  machinesDrawn: game?.drawnMachines ?? null,
  membraneMeshesDrawn: game?.membraneMeshes ?? null,
};
console.log(JSON.stringify(out, null, 2));
