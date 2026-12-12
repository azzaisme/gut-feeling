// Captures docs/screenshots/m5-*.png from the e2e build: the scripted Stage 1–5 reference player
// (real commands) builds vaults, a mixer and regulators; then the niche automation cluster, the
// regulator inspector, Tab diagnostics with the dotted neural lines, the Neural Adaptations menu,
// the zoomed map with storage overlay and the woken final-test console. Usage:
//   npm run build:e2e && npm run preview:e2e   (other shell)
//   node scripts/screenshot-m5.mjs [baseUrl]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:4173/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${base}?debug&adaptive=0&quality=high`);
await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
await page.click('#btn-new-game');
await page.click('#btn-skip');
await page.click('#btn-enter');
await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
await page.keyboard.press('F3');
mkdirSync('docs/screenshots', { recursive: true });
const save = async (name) => {
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
  console.log(`saved docs/screenshots/${name}.png`);
};
const resume = async () => {
  if ((await page.evaluate(() => window.__gf.state())) === 'PAUSED') {
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Resume' }).click();
  }
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
};
const view = async (p, l, wait = 3000) => {
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], p[1], p[2]);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, [p, l]);
  await page.waitForTimeout(wait);
};
const r5 = await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600));
console.log('gates 4/5 at', r5.gate4, r5.gate5);
await page.evaluate(() => window.__gf.test.runTicks(40));
const near = await page.evaluate(() => window.__gf.test.machinesNear(3, -2, 14));
const reg = near.find((m) => m.defId === 'regulator');
const mixer = near.find((m) => m.defId === 'nutrientMixer');
console.log('regulator', reg, 'mixer', mixer);
// Stage 5 automation in the niche: vaults, the mixer with its orbs, the regulator's signal.
await view([-4, 0, 9], [4.5, 0.8, -3], 4000);
await save('m5-niche-automation');
// Tab: diagnostics overlay plus the dotted neural lines regulator → valve.
await view([-5, 0, 2], [3, 0.6, 3], 1500);
await page.keyboard.press('Tab');
await page.waitForTimeout(1200);
await save('m5-diagnostics-neural-lines');
await page.keyboard.press('Tab');
// The regulator inspector: programme preview, rules and the preset form.
if (reg) {
  await view([reg.x - 1.8, 0, reg.z - 1.8], [reg.x, 1.1, reg.z], 800);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(800);
  await save('m5-regulator-inspector');
  await page.keyboard.press('Escape');
  await resume();
}
// Neural Adaptations menu.
await page.keyboard.press('KeyN');
await page.waitForTimeout(800);
await save('m5-adaptations');
await page.keyboard.press('Escape');
await resume();
// Map zoomed onto the niche with the storage overlay.
await page.keyboard.press('KeyM');
await page.waitForTimeout(500);
await page.click('#btn-map-zoom-in');
await page.waitForTimeout(300);
await page.click('#btn-map-zoom-in');
await page.waitForTimeout(300);
for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
await page.waitForTimeout(600);
await save('m5-map');
await page.keyboard.press('Escape');
await resume();
// The final-test console in the Waste Outlet, awake after Stage 5.
await view([126, 0, 95.5], [130, 1.8, 100.5], 5000);
await save('m5-final-console');
console.log('errors', errors);
await browser.close();
