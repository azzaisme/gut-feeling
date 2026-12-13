// Captures docs/screenshots/m12-*.png (M12 art pass 4, High tier by default) from an e2e build
// (test bridge, real commands). Same moments as the M9 set so the sheets compare 1:1:
//  - every region unhealthy (the moment it opens) and healthy (after the Stage 1–5 reference campaign)
//  - a machines line-up (every Stage 1–5 machine grown on the distal pads with real commands; the
//    `fillMachine` screenshot fixture gives idle display machines a liquid level — e2e build only)
//  - a close-up of colony microbes and a distal immune dispatch (white blood cells)
// Plus reference-framed views (`basin-hero`, `distal-hero`) matching the owner's art target.
// Usage: npm run build:e2e && npm run preview:e2e (other shell);
//        node scripts/screenshot-m12.mjs [baseUrl] [--quality=high] [--prefix=m12-] [--only=a,b]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:4173/';
const qArg = process.argv.find((a) => a.startsWith('--quality='));
const quality = qArg ? qArg.split('=')[1] : 'high';
const prefix = process.argv.find((a) => a.startsWith('--prefix='))?.split('=')[1] ?? 'm12-';
const outDir = process.argv.find((a) => a.startsWith('--out='))?.split('=')[1] ?? 'docs/screenshots';
const scale = Number(process.argv.find((a) => a.startsWith('--scale='))?.split('=')[1] ?? 2);
const only = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1]?.split(',') ?? null;
const want = (k) => !only || only.includes(k);
const browser = await chromium.launch();
const errors = [];
let ctx = null;
let page = null;
// A fresh context (empty IndexedDB) per game, so New Game never meets the save-slot prompt.
const freshPage = async () => {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: scale });
  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
};
mkdirSync(outDir, { recursive: true });
const save = async (name) => {
  await page.screenshot({ path: `${outDir}/${prefix}${name}.png` });
  console.log(`saved ${outDir}/${prefix}${name}.png`);
};
const frames = async (n = 6) => {
  const f0 = await page.evaluate(() => window.__gf.frames());
  await page.waitForFunction(([f, k]) => window.__gf.frames() >= f + k, [f0, n], { timeout: 120000 });
};
const toMenu = async () => {
  await freshPage();
  await page.goto(`${base}?debug&adaptive=0&quality=${quality}`);
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 60000 });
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
const view = async (pos, look, n = 10, ticks = 2) => {
  await page.evaluate(([p, l]) => {
    window.__gf.test.teleport(p[0], 0, p[1], 0);
    window.__gf.test.lookAt(l[0], l[1], l[2]);
  }, [pos, look]);
  if (ticks) await page.evaluate((t) => window.__gf.test.runTicks(t), ticks);
  await frames(n);
};
const VIEWS = {
  niche: [[2, 13], [-2, 1.2, -6]],
  villus: [[52, 10], [66, 2, -4]],
  basin: [[146, 12], [128, 2, -2]],
  distal: [[128.5, 46], [112, 2, 64]],
};
// Reference-framed hero views (art target: the amber fermentation dome; the lime healing arch).
const HERO = {
  basin: [[109, -8.5], [125, 3.2, 0]],
  distal: [[125.5, 45], [125, 5.5, 66]],
};

if (want('unhealthy')) {
  await newGame();
  await view(...VIEWS.niche);
  await save('niche-unhealthy');
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceStage1(400));
  await view(...VIEWS.villus);
  await save('villus-unhealthy');
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
  await view(...VIEWS.basin);
  await save('basin-unhealthy');
  await view(...HERO.basin);
  await save('basin-hero-unhealthy');
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
  await view(...VIEWS.distal);
  await save('distal-unhealthy');
  await view(...HERO.distal);
  await save('distal-hero-unhealthy');
}

if (want('healthy') || want('fermenter') || want('lineup') || want('microbes') || want('hud') || want('villi') || want('midground')) {
  await newGame();
  await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600));
  await page.evaluate(() => window.__gf.test.runTicks(120));
  if (want('healthy')) {
    for (const r of ['niche', 'villus', 'basin', 'distal']) {
      await view(...VIEWS[r]);
      await save(`${r}-healthy`);
    }
    await view(...HERO.basin);
    await save('basin-hero');
    await view(...HERO.distal);
    await save('distal-hero');
  }
  if (want('fermenter')) {
    // M12: a grown fermenter close up (glass dome full of glowing amber liquid in its caramel cage).
    const f = await page.evaluate(() => {
      const g = window.__gf.game();
      const m = g.structures.find((s) => s.defId === 'fermenter' && s.mature);
      return m ? window.__gf.test.machinesNear(0, 0, 400).find((x) => x.id === m.id) ?? null : null;
    });
    if (f) {
      await view([f.x + 3.2, f.z + 4.2], [f.x, 1.4, f.z], 10);
      await save('fermenter');
    }
  }
  if (want('hud')) {
    // HUD close-up (M11 compact HUD) and the same moment with Tab (expanded panels + diagnostics).
    await view(...HERO.basin);
    await page.keyboard.press('Digit2');
    await page.evaluate(() => window.__gf.test.runTicks(2));
    await frames(4);
    await save('hud');
    await page.keyboard.press('Tab');
    await page.evaluate(() => window.__gf.test.runTicks(4));
    await frames(6);
    await save('hud-expanded');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Digit2');
  }
  if (want('villi')) {
    // Coral villi close up (M11 segmented, translucent fingers with luminous tips).
    await view([66, -6], [72, 2.2, -16], 10);
    await save('villi');
  }
  if (want('midground')) {
    // Mid-ground floor dressing between machines and paths (healthy distal and basin).
    await view([128, 52], [112, 0.4, 62], 10);
    await save('midground-distal');
    await view([132, -12], [146, 0.4, -2], 10);
    await save('midground-basin');
    // M12: a glowing channel with its raised fleshy banks and glossy reflection strip.
    await view([117.9, -12.1], [108.2, 0, -15.4], 10);
    await save('channel');
  }
  if (want('microbes')) {
    // Colony microbes close up (the reference factory's colonies in the villus forest).
    const col = await page.evaluate(() => window.__gf.game().structures.find((m) => /Colony$/.test(m.defId) && m.region === 'villus' && m.mature) ?? null);
    if (col) {
      const at = await page.evaluate((id) => window.__gf.test.machinesNear(0, 0, 400).find((m) => m.id === id), col.id);
      if (at) {
        await view([at.x + 1.6, at.z + 2.4], [at.x, 0.35, at.z], 8);
        await save('microbes');
      }
    }
    // Immune dispatch: white blood cells on a distal patch.
    await page.evaluate(() => window.__gf.test.pathogenStress(12));
    await page.evaluate(() => window.__gf.test.runTicks(60));
    const cells = await page.evaluate(() => {
      const g = window.__gf.game();
      const o = g.orders?.find((x) => x.region === 'distal') ?? g.orders?.[0];
      const p = o ? g.patches.find((x) => x.id === o.patch) : null;
      return p ? p.position : null;
    });
    if (cells) {
      await view([cells[0] + 2.5, cells[2] + 3.5], [cells[0], 0.4, cells[2]], 12);
      await save('immune-cells');
    }
  }
  if (want('lineup')) {
    // Clear the distal pads (real Demolish commands), then grow one of each machine.
    await page.evaluate(() => {
      const g = window.__gf.game();
      for (const m of g.structures) if (m.region === 'distal' && !m.gifted) window.__gf.test.command({ type: 'DemolishMachine', id: m.id });
      window.__gf.test.runTicks(8);
      window.__gf.test.grantBiomass(2000);
    });
    const rows = [
      ['pad-d-west', 54.6, ['fermenter', 'reserveVault', 'vacuole', 'enzymeGland']],
      ['pad-d-west', 60.6, ['immuneBeacon', 'mucusGland', 'defensiveColony', 'nutrientMixer']],
      ['pad-d-east', 54.6, ['digester', 'waterRecycler', 'splitter', 'merger', 'routingValve']],
      ['pad-d-east', 60.6, ['generalistColony', 'fibreColony', 'proteinColony', 'regulator', 'adaptiveRegulator']],
    ];
    const placed = await page.evaluate((rowsIn) => {
      const out = [];
      for (const [pad, z, defs] of rowsIn) {
        const x0 = pad === 'pad-d-west' ? 105 : 134.5;
        const step = pad === 'pad-d-west' ? 3.6 : 2.9;
        defs.forEach((d, i) => {
          const p = window.__gf.test.findSpot(d, pad, x0 + i * step, z);
          const r = p ? window.__gf.test.command({ type: 'PlaceMachine', defId: d, position: p, yaw: 0 }) : null;
          out.push({ d, ok: !!p, r: JSON.stringify(r)?.slice(0, 80) });
        });
      }
      window.__gf.test.runTicks(480);
      return out;
    }, rows);
    console.log(JSON.stringify(placed));
    await page.evaluate(() => {
      const g = window.__gf.game();
      if (!window.__gf.test.fillMachine) return;
      let k = 0;
      for (const m of g.structures) if (m.region === 'distal' && !m.gifted) window.__gf.test.fillMachine(m.id, 0.35 + 0.5 * ((k++ * 0.37) % 1), 0.85);
    });
    await view([110.5, 46.2], [110.5, 1.6, 58], 10, 0);
    await save('machines-west');
    await view([139.5, 49.5], [139.5, 1.6, 60], 10, 0);
    await save('machines-east');
    await view([125, 43.5], [125, 1.2, 58], 10, 0);
    await save('machines-lineup');
  }
}

console.log(errors.length ? `errors: ${errors.join('\n')}` : 'no console errors');
await browser.close();
