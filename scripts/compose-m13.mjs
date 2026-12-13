// Composes the M13 comparison sheets from captured screenshots (no game needed):
//  - docs/screenshots/m13-compare-<name>.jpg: M12 (before) | M13 side by side
//  - docs/screenshots/m13-hero-vs-reference.jpg: the reference-framed hero views next to the target
//  - docs/screenshots/m13-vs-m12.jpg, m13-tiers.jpg: M12 vs M13 hero views; the basin hero per tier
// Usage: node scripts/compose-m13.mjs   (after screenshot-m12.mjs --prefix=m13-)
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
  const before = `${dir}/m12-${name}.png`;
  const after = `${dir}/m13-${name}.png`;
  if (!existsSync(before) || !existsSync(after)) continue;
  await page.setContent(`<style>${css}</style><div class="row"><div class="cell"><div class="cap">Before (M12) — ${name}</div><img src="${uri(before)}"></div><div class="cell"><div class="cap">After (M13 render audit, High) — ${name}</div><img src="${uri(after)}"></div></div>`);
  await page.waitForLoadState('load');
  const el = await page.$('.row');
  await el.screenshot({ path: `${dir}/m13-compare-${name}.jpg`, type: 'jpeg', quality: 85 });
  console.log(`saved ${dir}/m13-compare-${name}.jpg`);
}

const ref = 'docs/reference/art-target.png';
const sheet = async (out, cells) => {
  await page.setViewportSize({ width: 2600, height: 1400 });
  await page.setContent(`<style>${css}</style><div class="row">${cells.map((c) => `<div class="cell">${c.map(([cap, p]) => `<div class="cap">${cap}</div><img src="${uri(p)}">`).join('')}</div>`).join('')}</div>`);
  await page.waitForLoadState('load');
  await (await page.$('.row')).screenshot({ path: `${dir}/${out}`, type: 'jpeg', quality: 88 });
  console.log(`saved ${dir}/${out}`);
};
await sheet('m13-hero-vs-reference.jpg', [[['Owner art target (reference)', ref]], [['M13 — basin, framed like the target (High)', `${dir}/m13-basin-hero.png`], ['M13 — distal colon, framed like the target (High)', `${dir}/m13-distal-hero.png`]]]);
await sheet('m13-vs-m12.jpg', [
  [['M12 — basin hero', `${dir}/m12-basin-hero.png`], ['M12 — distal hero', `${dir}/m12-distal-hero.png`], ['M12 — microbes', `${dir}/m12-microbes.png`]],
  [['M13 — basin hero', `${dir}/m13-basin-hero.png`], ['M13 — distal hero', `${dir}/m13-distal-hero.png`], ['M13 — microbes', `${dir}/m13-microbes.png`]],
]);
// Tier sheet: the basin hero on Low / Medium / High (M13 tiers share one look; AA on every tier).
const tiers = ['low', 'medium', 'high'].map((t) => [`M13 ${t} — basin hero`, `${dir}/m13-tier-${t}-basin-hero.png`]).filter(([, p]) => existsSync(p));
if (tiers.length) await sheet('m13-tiers.jpg', [tiers]);
await browser.close();
