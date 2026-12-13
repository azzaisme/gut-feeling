// Composes the M9 comparison sheets from captured screenshots (no game needed):
//  - docs/screenshots/m9-compare-<name>.jpg: "before" (pre-M9 build) | "after" side by side
//  - docs/screenshots/m9-vs-reference.jpg: the owner's art target next to the M9 basin + distal
// Usage: node scripts/compose-m9.mjs   (after screenshot-m9.mjs ran with both prefixes)
import { chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const dir = 'docs/screenshots';
const uri = (p) => `data:image/png;base64,${readFileSync(p).toString('base64')}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2600, height: 800 }, deviceScaleFactor: 1 });
const css = `body{margin:0;background:#1b0f16;font:600 28px system-ui,sans-serif;color:#ffe6ee}
.row{display:flex;gap:16px;padding:16px}.cell{flex:1;display:flex;flex-direction:column;gap:8px}
img{width:100%;display:block;border-radius:8px}.cap{opacity:.85}`;

const pairs = ['niche-unhealthy', 'niche-healthy', 'villus-unhealthy', 'villus-healthy', 'basin-unhealthy', 'basin-healthy', 'distal-unhealthy', 'distal-healthy', 'machines-west', 'machines-east', 'machines-lineup', 'immune-cells', 'microbes'];
for (const name of pairs) {
  const before = `${dir}/m9-before-${name}.png`;
  const after = `${dir}/m9-${name}.png`;
  if (!existsSync(before) || !existsSync(after)) continue;
  await page.setContent(`<style>${css}</style><div class="row"><div class="cell"><div class="cap">Before (M8) — ${name}</div><img src="${uri(before)}"></div><div class="cell"><div class="cap">After (M9 art pass) — ${name}</div><img src="${uri(after)}"></div></div>`);
  await page.waitForLoadState('load');
  const el = await page.$('.row');
  await el.screenshot({ path: `${dir}/m9-compare-${name}.jpg`, type: 'jpeg', quality: 85 });
  console.log(`saved ${dir}/m9-compare-${name}.jpg`);
}

const ref = 'docs/reference/art-target.png';
const basin = `${dir}/m9-basin-healthy.png`;
const distal = `${dir}/m9-distal-healthy.png`;
const lineup = `${dir}/m9-machines-west.png`;
if (existsSync(ref) && existsSync(basin) && existsSync(distal)) {
  await page.setViewportSize({ width: 2600, height: 1400 });
  await page.setContent(`<style>${css}</style><div class="row"><div class="cell"><div class="cap">Owner art target (reference, top: basin · bottom: distal)</div><img src="${uri(ref)}"></div><div class="cell"><div class="cap">M9 in game — fermentation basin (healthy)</div><img src="${uri(basin)}"><div class="cap">M9 in game — distal colon (healthy)</div><img src="${uri(distal)}">${existsSync(lineup) ? `<div class="cap">M9 glass machines (line-up)</div><img src="${uri(lineup)}">` : ''}</div></div>`);
  await page.waitForLoadState('load');
  const el = await page.$('.row');
  await el.screenshot({ path: `${dir}/m9-vs-reference.jpg`, type: 'jpeg', quality: 88 });
  console.log(`saved ${dir}/m9-vs-reference.jpg`);
}
await browser.close();
