// Captures docs/screenshots/m7-*.png from the e2e build (test bridge, real commands):
//  - menu (living scene: surviving microbe + travelling tissue pulse), settings (audio/accessibility,
//    key table with a conflict prompt)
//  - every region unhealthy (the moment it opens) and healthy (after the Stage 1–5 reference
//    campaign, which also fires the Stage 5 whole-world neural pulse)
//  - machine states: germination, working, blocked + waiting, dormant, demolition (mid-shrink)
// Usage: npm run build:e2e && npm run preview:e2e (other shell); node scripts/screenshot-m7.mjs [baseUrl] [--quality=medium]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:4173/';
const qArg = process.argv.find((a) => a.startsWith('--quality='));
const quality = qArg ? qArg.split('=')[1] : 'medium';
const only = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1]?.split(',') ?? null;
const want = (k) => !only || only.includes(k);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
mkdirSync('docs/screenshots', { recursive: true });
const save = async (name) => {
  await page.screenshot({ path: `docs/screenshots/${name}.png` });
  console.log(`saved docs/screenshots/${name}.png`);
};
const frames = async (n = 6) => {
  const f0 = await page.evaluate(() => window.__gf.frames());
  await page.waitForFunction(([f, k]) => window.__gf.frames() >= f + k, [f0, n], { timeout: 60000 });
};
const toMenu = async () => {
  await page.goto(`${base}?debug&adaptive=0&quality=${quality}`);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
  // Hide the perf overlay for person-facing shots.
  await page.addStyleTag({ content: '.perf-overlay, #perf-overlay { display: none !important; }' });
};
const newGame = async () => {
  await toMenu();
  await page.click('#btn-new-game');
  await page.click('#btn-skip');
  await page.click('#btn-enter');
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
};
const view = async (pos, look, n = 10) => {
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], 0, p[1], 0);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, [pos, look]);
  await page.evaluate(() => window.__gf.test.runTicks(2));
  await frames(n);
};
const VIEWS = {
  niche: [[2, 13], [-2, 1.2, -6]],
  villus: [[52, 10], [66, 2, -4]],
  basin: [[146, 12], [128, 2, -2]],
  distal: [[128.5, 46], [112, 2, 64]],
};

// ---- menu + settings
if (want('menu')) {
  await toMenu();
  // Wait for a travelling pulse ring to be mid-way across the tissue.
  await page.waitForFunction(() => true);
  for (let i = 0; i < 400; i++) {
    const ok = await page.evaluate(() => window.__gf.pulse?.() ?? null);
    if (ok && ok.r > 5 && ok.r < 14) break;
    await page.waitForTimeout(50);
  }
  await save('m7-menu');
  await page.click('#btn-settings');
  await frames(4);
  await save('m7-settings');
  await page.locator('#set-vol-master').scrollIntoViewIfNeeded();
  await page.locator('[data-screen="settings"]').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.locator('#key-catalogue').click();
  await page.keyboard.press('KeyF');
  await page.locator('#key-conflict').waitFor();
  await save('m7-settings-keys-conflict');
  await page.locator('#btn-key-cancel').click();
}

// ---- regions unhealthy (the moment each opens) — fresh games
if (want('unhealthy')) {
  await newGame();
  await view(...VIEWS.niche);
  await save('m7-niche-unhealthy');
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
  await view(...VIEWS.villus);
  await save('m7-villus-unhealthy');
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
  await view(...VIEWS.basin);
  await save('m7-basin-unhealthy');
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
  await view(...VIEWS.distal);
  await save('m7-distal-unhealthy');
}

// ---- healthy: the Stage 1–5 reference campaign (Stage 5 fires the whole-world neural pulse)
if (want('healthy')) {
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600));
  await page.evaluate(() => window.__gf.test.runTicks(120));
  // Inside the distal hall facing the healing arch the pulse sweeps out from.
  await view([131, 47], [125, 5, 66], 4);
  for (let i = 0; i < 600; i++) {
    const p = await page.evaluate(() => window.__gf.pulse?.() ?? null);
    if (p && p.r > 7 && p.r < 15) break;
    await page.waitForTimeout(30);
  }
  await save('m7-stage5-world-pulse');
  for (const r of ['niche', 'villus', 'basin', 'distal']) {
    await view(...VIEWS[r]);
    await save(`m7-${r}-healthy`);
  }
}

// ---- machine states (fresh game, Stage 1 factory, real commands; simulation frozen)
if (want('states')) {
  await newGame();
  await save('m7-state-dormant'); // the withered starter colony and sleeping digester (z icons)
  await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
  await page.evaluate(() => window.__gf.test.runTicks(40));
  await view([2, 9], [-3, 0.6, -5]);
  await save('m7-state-working');
  // Blocked + waiting: cut the digester's outputs (output full → blocked "!") and the colony's feed ("…").
  await page.evaluate(() => {
    const g = window.__gf.game();
    for (const l of g.links) if (l.source === 'start-digester') window.__gf.test.command({ type: 'RemoveLink', id: l.id });
    window.__gf.test.runTicks(480);
  });
  await view([2, 9], [-3, 0.6, -5]);
  await save('m7-state-blocked-waiting');
  // Germination: grow three structures and look while they sprout.
  await page.evaluate(() => {
    window.__gf.test.grantBiomass(80);
    const spots = [['vacuole', 'pad-south', -3, 11], ['relay', 'pad-south', 0, 11], ['distributor', 'pad-south', 3, 11]];
    for (const [d, pad, x, z] of spots) {
      const p = window.__gf.test.findSpot(d, pad, x, z);
      if (p) window.__gf.test.command({ type: 'PlaceMachine', defId: d, position: p, yaw: 0 });
    }
    window.__gf.test.runTicks(3);
  });
  const sprout = await page.evaluate(() => window.__gf.game().structures.filter((m) => !m.mature && !m.gifted).map((m) => m.id));
  const near = await page.evaluate((ids) => window.__gf.test.machinesNear(0, 0, 60).filter((m) => ids.includes(m.id)), sprout);
  if (near[0]) await view([near[0].x - 3, near[0].z + 5], [near[0].x, 0.5, near[0].z], 3);
  await save('m7-state-germination');
  // Demolition: dismantle the first sprout and capture it mid-shrink (≈ 0.9 s animation).
  if (near[0]) {
    await page.evaluate(() => window.__gf.test.runTicks(40));
    await frames(4);
    await page.evaluate((id) => {
      window.__gf.test.command({ type: 'DemolishMachine', id });
    }, near[0].id);
    await page.waitForTimeout(250);
    await save('m7-state-demolition');
  }
}

console.log(errors.length ? `errors: ${errors.join('\n')}` : 'no console errors');
await browser.close();
