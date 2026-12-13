// Stress-scene soak (spec §15.4, §18.3 "Stress/performance: … repeated save/load, 10-minute soak").
// Needs the e2e build (test bridge): npm run build:e2e && npm run preview:e2e, then
//   node scripts/soak.mjs [baseUrl] [quality] [seconds=600] [--json=out.json]
// Builds the Stage 1–5 reference campaign, the ~150-structure / ~250-link stress layout, 12 pathogen
// patches and two immune orders, then lets the game run in real time (wall-clock simulation and
// rendering) for `seconds`, moving between viewpoints. Every 30 s it samples frame/CPU/tick
// percentiles, draw calls, GPU geometries/textures/programs and the JS heap (after a forced GC);
// every 120 s it saves to Slot 2 through the pause menu and loads it back (Load → Slot 2).
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import os from 'node:os';

const pos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [base = 'http://127.0.0.1:4173/', quality = 'low', secondsArg = '600'] = pos;
const seconds = Number(secondsArg);
const jsonArg = process.argv.find((a) => a.startsWith('--json='));
const url = `${base}?debug&quality=${quality}&adaptive=0`;

const browser = await chromium.launch({ args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

const state = () => page.evaluate(() => window.__gf.state());
async function resume() {
  await page.waitForTimeout(1100);
  if (!(await page.isVisible('#btn-resume'))) {
    const why = await page.evaluate(() => ({ state: window.__gf.state(), screens: [...document.querySelectorAll('[data-screen]')].filter((e) => !e.hidden).map((e) => e.dataset.screen), ctx: !document.getElementById('context-lost')?.hidden }));
    console.log('[soak] Resume not visible:', JSON.stringify(why));
    errors.push(`resume not visible: ${JSON.stringify(why)}`);
  }
  await page.click('#btn-resume');
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
}

await page.goto(url);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
await page.click('#btn-new-game');
await page.click('#btn-skip');
await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
const t0 = Date.now();
const setup = await page.evaluate(() => {
  const c = window.__gf.test.runReferenceCampaign5(3600);
  const s = window.__gf.test.stress(150);
  const d = window.__gf.test.densify(250);
  const p = window.__gf.test.pathogenStress(12);
  window.__gf.test.runTicks(40);
  const g = window.__gf.game();
  return { gate5: c.gate5, stress: s, densify: d, patches: p.patches, orders: p.orders, machines: g.machines, links: g.links.length };
});
console.log(`[soak] setup ${(Date.now() - t0) / 1000}s:`, JSON.stringify(setup));
if ((await state()) !== 'PLAYING') await resume();

const VIEWS = [
  [128.5, 0, 46, 110, 0.5, 62],
  [146, 0, 12, 130, 1, -2],
  [52, 0, 10, 64, 0, -4],
  [2, 0, 13, 0, 1, -5],
  [125, 0, 14, 125, 2, 50],
];
const samples = [];
const cycles = [];
const start = Date.now();
let nextSample = 0;
const CYCLE = Number(process.env.SOAK_CYCLE ?? 120);
let nextCycle = CYCLE;
let view = 0;
while ((Date.now() - start) / 1000 < seconds) {
  const el = (Date.now() - start) / 1000;
  if (el >= nextSample) {
    nextSample += 30;
    const v = VIEWS[view++ % VIEWS.length];
    await page.evaluate((v) => {
      window.__gf.test.teleport(v[0], v[1], v[2]);
      window.__gf.test.lookAt(v[3], v[4], v[5]);
    }, v);
    await page.waitForTimeout(250);
    const s = await page.evaluate(() => {
      window.gc?.();
      const p = window.__gf.perf();
      const gpu = window.__gf.gpu();
      const g = window.__gf.game();
      return { state: window.__gf.state(), sim: g?.time ?? 0, fps: p.fps, frameP50: p.frameP50, frameP95: p.frameP95, cpuP95: p.cpuP95, tickP95: p.tickP95, draws: p.drawCalls, tris: p.triangles, programs: gpu.programs, geometries: gpu.geometries, textures: gpu.textures, heapMB: p.heapMB, machines: g?.machines ?? 0, links: g?.links.length ?? 0, patches: g?.patches.length ?? 0 };
    });
    s.wall = Math.round(el);
    samples.push(s);
    console.log(`[soak] t=${s.wall}s sim=${s.sim.toFixed(0)} ${s.state} fps=${s.fps.toFixed(1)} frame p50/p95=${s.frameP50.toFixed(0)}/${s.frameP95.toFixed(0)}ms cpu p95=${s.cpuP95.toFixed(1)} tick p95=${s.tickP95.toFixed(2)}ms draws=${s.draws} geo=${s.geometries} tex=${s.textures} prog=${s.programs} heap=${s.heapMB?.toFixed(1)}MB m=${s.machines} l=${s.links}`);
    if (s.state === 'PAUSED') await resume();
  }
  if (el >= nextCycle) {
    nextCycle += CYCLE;
    // Save to Slot 2 via the pause menu, then load it back.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__gf.state() === 'PAUSED');
    await page.click('#btn-pause-save');
    await page.click('#slot-save-slot2');
    if (await page.isVisible('#btn-slot-confirm')) await page.click('#btn-slot-confirm');
    await page.waitForSelector('#slot-status[data-result]:not([data-result=""])');
    const result = await page.getAttribute('#slot-status', 'data-result');
    const savedAt = await page.evaluate(() => window.__gf.game().time);
    const tl = Date.now();
    await page.keyboard.press('Escape'); // back to the pause menu
    await page.click('#btn-pause-load');
    await page.waitForTimeout(1100); // Chrome refuses pointer lock for ~1 s after an exit
    await page.click('#slot-load-slot2');
    await page.click('#btn-slot-confirm');
    // Settled: playing, or paused with the pause screen up (pointer lock refused). While the lock
    // request is pending the state is still PAUSED with the slot list showing.
    await page.waitForFunction(() => window.__gf.state() === 'PLAYING' || (window.__gf.state() === 'PAUSED' && !document.querySelector('[data-screen="pause"]').hidden));
    const loadedAt = await page.evaluate(() => window.__gf.game().time);
    cycles.push({ wall: Math.round(el), save: result, savedAt, loadedAt, loadMs: Date.now() - tl - 1100 });
    console.log(`[soak] save/load cycle at ${Math.round(el)}s: save=${result} sim ${savedAt} → loaded ${loadedAt} (${Date.now() - tl - 1100} ms)`);
    if ((await state()) === 'PAUSED') await resume();
  }
  await page.waitForTimeout(1000);
}

const first = samples[1] ?? samples[0];
const last = samples[samples.length - 1];
const summary = {
  env: `${os.cpus()[0]?.model ?? 'cpu'} ×${os.cpus().length}, ${os.platform()}, Chromium headless (SwiftShader WebGL, no GPU)`,
  quality,
  seconds,
  setup,
  samples,
  cycles,
  growth: first && last ? { geometries: last.geometries - first.geometries, textures: last.textures - first.textures, programs: last.programs - first.programs, heapMB: (last.heapMB ?? 0) - (first.heapMB ?? 0) } : null,
  tickP95Max: Math.max(...samples.map((s) => s.tickP95)),
  errors,
};
console.log('[soak] summary', JSON.stringify({ ...summary, samples: samples.length }, null, 1));
if (jsonArg) writeFileSync(jsonArg.split('=')[1], JSON.stringify(summary, null, 1));
await browser.close();
