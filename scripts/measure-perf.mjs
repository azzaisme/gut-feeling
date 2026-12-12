// Bare timing run of the production build: boots, enters play, walks a fixed route and reports
// frame-time tails, CPU time, tick p95, draws and the renderer profile line.
// Usage: npm run build && npm run preview  (in another shell), then
//   node scripts/measure-perf.mjs [baseUrl] [quality] [seconds] [--headed]
// Note: in a headless container WebGL runs on SwiftShader (CPU). Such numbers prove function only;
// real FPS must be measured on target hardware (see docs/PERFORMANCE.md).
import { chromium } from '@playwright/test';
import os from 'node:os';

const [base = 'http://127.0.0.1:4173/', quality = 'medium', secondsArg = '10'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const headed = process.argv.includes('--headed');
const seconds = Number(secondsArg);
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
await page.keyboard.down('KeyW');
await page.waitForTimeout(3000); // warm-up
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
await page.keyboard.up('KeyW');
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
};
console.log(JSON.stringify(out, null, 2));
