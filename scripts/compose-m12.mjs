// Composes the M12 comparison sheets from captured screenshots (no game needed):
//  - docs/screenshots/m12-compare-<name>.jpg: M11 (before) | M12 side by side
//  - docs/screenshots/m12-hero-vs-reference.jpg: the reference-framed hero views next to the target
//  - docs/screenshots/m12-vs-m11.jpg: M11 and M12 hero views and microbes
// Usage: node scripts/compose-m12.mjs   (after screenshot-m12.mjs)
import { chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const dir = 'docs/screenshots';
const uri = (p) => `data:image/png;base64,${readFileSync(p).toString('base64')}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2600, height: 800 }, deviceScaleFactor: 1 });
const css = `body{margin:0;background:#1b0f16;font:600 28px system-ui,sans-serif;color:#ffe6ee}
.row{display:flex;gap:16px;padding:16px}.cell{flex:1;display:flex;flex-direction:column;gap:8px}
img{width:100%;display:block;border-radius:8px}.cap{opacity:.85}`;

const pairs = ['basin-hero', 'distal-hero', 'niche-unhealthy', 'niche-healthy', 'villus-unhealthy', 'villus-healthy', 'basin-unhealthy', 'basin-healthy', 'distal-unhealthy', 'distal-healthy', 'machines-west', 'machines-east', 'machines-lineup', 'immune-cells', 'microbes', 'villi', 'midground-basin', 'midground-distal'];
for (const name of pairs) {
  const before = `${dir}/m11-${name}.png`;
  const after = `${dir}/m12-${name}.png`;
  if (!existsSync(before) || !existsSync(after)) continue;
  await page.setContent(`<style>${css}</style><div class="row"><div class="cell"><div class="cap">Before (M11) — ${name}</div><img src="${uri(before)}"></div><div class="cell"><div class="cap">After (M12 art pass 4, High) — ${name}</div><img src="${uri(after)}"></div></div>`);
  await page.waitForLoadState('load');
  const el = await page.$('.row');
  await el.screenshot({ path: `${dir}/m12-compare-${name}.jpg`, type: 'jpeg', quality: 85 });
  console.log(`saved ${dir}/m12-compare-${name}.jpg`);
}

const ref = 'docs/reference/art-target.png';
const sheet = async (out, cells) => {
  await page.setViewportSize({ width: 2600, height: 1400 });
  await page.setContent(`<style>${css}</style><div class="row">${cells.map((c) => `<div class="cell">${c.map(([cap, p]) => `<div class="cap">${cap}</div><img src="${uri(p)}">`).join('')}</div>`).join('')}</div>`);
  await page.waitForLoadState('load');
  await (await page.$('.row')).screenshot({ path: `${dir}/${out}`, type: 'jpeg', quality: 88 });
  console.log(`saved ${dir}/${out}`);
};
await sheet('m12-hero-vs-reference.jpg', [[['Owner art target (reference)', ref]], [['M12 — basin, framed like the target (High)', `${dir}/m12-basin-hero.png`], ['M12 — distal colon, framed like the target (High)', `${dir}/m12-distal-hero.png`]]]);
await sheet('m12-vs-m11.jpg', [
  [['M11 — basin hero', `${dir}/m11-basin-hero.png`], ['M11 — distal hero', `${dir}/m11-distal-hero.png`], ['M11 — microbes', `${dir}/m11-microbes.png`]],
  [['M12 — basin hero', `${dir}/m12-basin-hero.png`], ['M12 — distal hero', `${dir}/m12-distal-hero.png`], ['M12 — microbes', `${dir}/m12-microbes.png`]],
]);
await browser.close();
