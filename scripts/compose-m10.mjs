// Composes the M10 comparison sheets from captured screenshots (no game needed):
//  - docs/screenshots/m10-compare-<name>.jpg: M9 (before) | M10 side by side
//  - docs/screenshots/m10-vs-reference.jpg: the owner's art target next to the M10 basin + distal +
//    machines (same composition as m9-vs-reference.jpg)
//  - docs/screenshots/m10-hero-vs-reference.jpg: the reference-framed hero views next to the target
// Usage: node scripts/compose-m10.mjs   (after screenshot-m10.mjs)
import { chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const dir = 'docs/screenshots';
const uri = (p) => `data:image/png;base64,${readFileSync(p).toString('base64')}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2600, height: 800 }, deviceScaleFactor: 1 });
const css = `body{margin:0;background:#1b0f16;font:600 28px system-ui,sans-serif;color:#ffe6ee}
.row{display:flex;gap:16px;padding:16px}.cell{flex:1;display:flex;flex-direction:column;gap:8px}
img{width:100%;display:block;border-radius:8px}.cap{opacity:.85}`;

const pairs = ['basin-hero', 'distal-hero', 'niche-unhealthy', 'niche-healthy', 'villus-unhealthy', 'villus-healthy', 'basin-unhealthy', 'basin-healthy', 'distal-unhealthy', 'distal-healthy', 'machines-west', 'machines-east', 'machines-lineup', 'immune-cells', 'microbes'];
for (const name of pairs) {
  const before = `${dir}/m9-${name}.png`;
  const after = `${dir}/m10-${name}.png`;
  if (!existsSync(before) || !existsSync(after)) continue;
  await page.setContent(`<style>${css}</style><div class="row"><div class="cell"><div class="cap">Before (M9) — ${name}</div><img src="${uri(before)}"></div><div class="cell"><div class="cap">After (M10 art fidelity, High) — ${name}</div><img src="${uri(after)}"></div></div>`);
  await page.waitForLoadState('load');
  const el = await page.$('.row');
  await el.screenshot({ path: `${dir}/m10-compare-${name}.jpg`, type: 'jpeg', quality: 85 });
  console.log(`saved ${dir}/m10-compare-${name}.jpg`);
}

const ref = 'docs/reference/art-target.png';
const basin = `${dir}/m10-basin-healthy.png`;
const distal = `${dir}/m10-distal-healthy.png`;
const lineup = `${dir}/m10-machines-west.png`;
if (existsSync(ref) && existsSync(basin) && existsSync(distal)) {
  await page.setViewportSize({ width: 2600, height: 1400 });
  await page.setContent(`<style>${css}</style><div class="row"><div class="cell"><div class="cap">Owner art target (reference, top: basin · bottom: distal)</div><img src="${uri(ref)}"></div><div class="cell"><div class="cap">M10 in game — fermentation basin (healthy)</div><img src="${uri(basin)}"><div class="cap">M10 in game — distal colon (healthy)</div><img src="${uri(distal)}">${existsSync(lineup) ? `<div class="cap">M10 glass machines (line-up)</div><img src="${uri(lineup)}">` : ''}</div></div>`);
  await page.waitForLoadState('load');
  const el = await page.$('.row');
  await el.screenshot({ path: `${dir}/m10-vs-reference.jpg`, type: 'jpeg', quality: 88 });
  console.log(`saved ${dir}/m10-vs-reference.jpg`);
}
const hb = `${dir}/m10-basin-hero.png`;
const hd = `${dir}/m10-distal-hero.png`;
if (existsSync(ref) && existsSync(hb) && existsSync(hd)) {
  await page.setViewportSize({ width: 2600, height: 1400 });
  await page.setContent(`<style>${css}</style><div class="row"><div class="cell"><div class="cap">Owner art target (reference)</div><img src="${uri(ref)}"></div><div class="cell"><div class="cap">M10 — basin, framed like the target (High)</div><img src="${uri(hb)}"><div class="cap">M10 — distal colon, framed like the target (High)</div><img src="${uri(hd)}"></div></div>`);
  await page.waitForLoadState('load');
  const el = await page.$('.row');
  await el.screenshot({ path: `${dir}/m10-hero-vs-reference.jpg`, type: 'jpeg', quality: 88 });
  console.log(`saved ${dir}/m10-hero-vs-reference.jpg`);
}
await browser.close();
