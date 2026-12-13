// M13 resolution/DPR evidence: for each (tier, deviceScaleFactor), the drawing buffer vs CSS size,
// the post render targets, and that they follow a window resize. Menu scene only (no game).
// Usage: node scripts/m13-dpr-check.mjs [baseUrl]   (e2e or prod build served)
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch();
for (const [q, dsf] of [['low', 1], ['medium', 2], ['high', 2], ['high', 1]]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dsf });
  const page = await ctx.newPage();
  await page.goto(`${base}?debug&adaptive=0&quality=${q}`);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 90000 });
  const snap = async () => page.evaluate(() => {
    const a = window.__gf.renderAudit();
    return { css: a.renderer.canvasCss, buffer: a.renderer.drawingBuffer, ratio: a.renderer.pixelRatio, scene: a.post.find((p) => p.name === 'scene'), bloom: a.post.find((p) => p.name === 'bloomA'), tier: a.renderer.tier, detected: window.__gf.detectedTier() };
  });
  const f = async (n) => { const f0 = await page.evaluate(() => window.__gf.frames()); await page.waitForFunction(([a, k]) => window.__gf.frames() >= a + k, [f0, n], { timeout: 60000 }); };
  await f(3);
  const a = await snap();
  await page.setViewportSize({ width: 1000, height: 600 });
  await f(3);
  const b = await snap();
  console.log(JSON.stringify({ tier: q, dsf, before: a, afterResize: b }));
  await ctx.close();
}
await browser.close();
