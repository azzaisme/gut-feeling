import { expect, test, type Page } from '@playwright/test';

/**
 * M5 automation browser tests. (1) After the Stage 1–4 reference campaign, grow a water vault, a
 * routing valve, a target vacuole and a regulator in the Safe Niche with real commands, then teach
 * the regulator through the real inspector UI (preset “Fill reserve first”, watched buffer, valve,
 * threshold) and watch it actually control the flow: the valve stays shut while the vault holds less
 * than the threshold, opens on its own once it is above, and hand-touching the valve is a manual
 * override until Resume. (2) Buy an adaptation in the Neural Adaptations menu (N) with the
 * confirmation step. (3) Stage 5 completes from gameplay predicates (reference run, real commands).
 * The test bridge exists only in the e2e build.
 */
import { settle } from './hook';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

const game = (page: Page) => page.evaluate(() => window.__gf.game()!);

async function newGame(page: Page): Promise<void> {
  await page.goto('/?debug&adaptive=0&quality=low');
  await page.waitForFunction(() => window.__gf?.state() === 'MENU', null, { timeout: 30_000 });
  await page.getByRole('button', { name: 'New Game' }).click();
  await page.getByRole('button', { name: 'Skip story' }).click();
  await page.getByRole('button', { name: 'Click to enter the niche' }).click();
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  await page.mouse.move(640, 360);
}

async function resume(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__gf.state() === 'PLAYING' || window.__gf.state() === 'PAUSED');
  if ((await page.evaluate(() => window.__gf.state())) === 'PAUSED') {
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Resume' }).click();
    await page.waitForFunction(() => window.__gf.state() === 'PLAYING');
  }
  await page.mouse.move(640, 360);
}

const cmd = (page: Page, c: Record<string, unknown>) => page.evaluate((x) => window.__gf.test.command(x), c);

test('a regulator configured in the inspector actually controls a flow; manual override until Resume; dotted neural line only with Tab', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await newGame(page);
  // Deterministic: freeze the wall-clock simulation so only runTicks advances it. Before this the
  // vault could fill past the threshold in real time between two assertions when software
  // rendering was slow under the full suite (the one observed flake).
  await page.evaluate(() => window.__gf.test.setAutoTick(false));
  const programsAtPlay = await page.evaluate(() => window.__gf.perf().programs);
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign4(2400));
  expect(run.gate4).not.toBeNull();
  expect((await game(page)).stage).toBe(5);
  expect((await game(page)).slots.slice(0, 3)).toEqual(['reserveVault', 'nutrientMixer', 'regulator']);
  await page.evaluate(() => window.__gf.test.grantBiomass(200));
  // Grow the hardware with real commands: vault on the collector's water, vault → valve → vacuole.
  const spot = (defId: string, hx: number, hz: number) => page.evaluate(([d, x, z]) => window.__gf.test.findSpot(d as string, 'pad-central', x as number, z as number), [defId, hx, hz] as const);
  const vSpot = (await spot('reserveVault', 6.5, -8.5))!;
  const r1 = await cmd(page, { type: 'PlaceMachine', defId: 'reserveVault', position: vSpot, yaw: 0 });
  const vault = r1[0]!.entity!;
  const valve = (await cmd(page, { type: 'PlaceMachine', defId: 'routingValve', position: (await spot('routingValve', 4, 4))!, yaw: 0 }))[0]!.entity!;
  const sink = (await cmd(page, { type: 'PlaceMachine', defId: 'vacuole', position: (await spot('vacuole', 1, 6))!, yaw: 0 }))[0]!.entity!;
  const reg = (await cmd(page, { type: 'PlaceMachine', defId: 'regulator', position: (await spot('regulator', 7, 5))!, yaw: 0 }))[0]!.entity!;
  await page.evaluate(() => window.__gf.test.runTicks(24));
  const old = (await game(page)).links.find((l) => l.source === 'start-collector' && l.sourcePort === 'waterOut')!;
  for (const c of [
    { type: 'RemoveLink', id: old.id },
    { type: 'ConnectPorts', source: 'start-collector', sourcePort: 'waterOut', target: vault, targetPort: 'in' },
    { type: 'ConnectPorts', source: vault, sourcePort: 'out', target: 'start-distributor', targetPort: 'in' },
    { type: 'ConnectPorts', source: vault, sourcePort: 'reserveOut', target: valve, targetPort: 'in' },
    { type: 'ConnectPorts', source: valve, sourcePort: 'out', target: sink, targetPort: 'in' },
    { type: 'SetMachineConfig', id: vault, reserve: 100 },
  ]) {
    const r = await cmd(page, c);
    expect(r[0]!.ok, JSON.stringify(c) + ' ' + r[0]!.reason).toBe(true);
  }
  // Teach the regulator through the real inspector: aim at it, press E, pick the preset and targets.
  const rp = (await page.evaluate((id) => window.__gf.test.machinesNear(0, 0, 200).find((m) => m.id === id)!, reg))!;
  await page.evaluate(([x, z]) => {
    window.__gf.test.teleport(x, 0, z + 3.5, 0);
    window.__gf.test.lookAt(x, 1.0, z);
  }, [rp.x, rp.z] as [number, number]);
  await settle(page);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#inspector')).toBeVisible();
  await expect(page.locator('#insp-rule-form')).toBeVisible();
  await expect(page.locator('#insp-reg-preview')).toContainText('No rules yet');
  await page.locator('#insp-rule-preset').selectOption('fillReserve');
  await page.locator('#insp-rule-watch').selectOption(`${vault}|store`);
  await page.locator('#insp-rule-valve').selectOption(valve);
  await page.locator('#insp-rule-threshold').fill('30');
  await page.locator('#insp-rule-threshold').dispatchEvent('change');
  await page.locator('#btn-insp-add-rule').click();
  await expect(page.locator('#insp-rules li')).toHaveCount(1);
  await expect(page.locator('#insp-reg-preview')).toContainText('Fill reserve until 30');
  await page.keyboard.press('Escape');
  await resume(page);
  // Vault below 30: the regulator keeps the valve closed — nothing more reaches the target vacuole
  // (before the rule existed the valve was open by hand, so some water got through then).
  await page.evaluate(() => window.__gf.test.runTicks(8));
  const sink0 = (await game(page)).buffers[sink]!.store ?? 0;
  await page.evaluate(() => window.__gf.test.runTicks(8));
  let g = await game(page);
  const vaultNow = g.buffers[vault]!.store!;
  expect(vaultNow).toBeLessThan(30);
  expect(g.valves.find((v) => v.id === valve)).toMatchObject({ by: reg, open: false, override: false });
  expect(g.buffers[sink]!.store ?? 0).toBeCloseTo(sink0, 6);
  // Fill past 30 on real host water: it opens on its own and water reaches the target.
  // (Simulation-time predicate: how many wall-clock ticks ran before the clock was frozen varies,
  // so advance until the vault has passed the threshold instead of a fixed tick count.)
  await page.evaluate(() => window.__gf.test.runTicks(240));
  g = await game(page);
  for (let i = 0; i < 30 && g.buffers[vault]!.store! < 31; i++) {
    await page.evaluate(() => window.__gf.test.runTicks(20));
    g = await game(page);
  }
  // One more regulator evaluation (1 Hz, ≥ 3 s between changes) after the threshold was crossed.
  await page.evaluate(() => window.__gf.test.runTicks(16));
  g = await game(page);
  expect(g.buffers[vault]!.store!).toBeGreaterThan(25);
  expect(g.valves.find((v) => v.id === valve)!.open).toBe(true);
  expect(g.buffers[sink]!.store!).toBeGreaterThan(sink0 + 0.5);
  // The preview explains the live evaluation in plain language.
  await page.evaluate(([x, z]) => window.__gf.test.lookAt(x, 1.0, z), [rp.x, rp.z] as [number, number]);
  await settle(page);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#insp-reg-preview')).toContainText(/Reserve Vault water holds \d+\.\d — is above 30/);
  await page.keyboard.press('Escape');
  await resume(page);
  // Manual override: close the valve by hand in its inspector; it stays closed until Resume.
  const vp = (await page.evaluate((id) => window.__gf.test.machinesNear(0, 0, 200).find((m) => m.id === id)!, valve))!;
  await page.evaluate(([x, z]) => {
    window.__gf.test.teleport(x, 0, z + 3, 0);
    window.__gf.test.lookAt(x, 0.6, z);
  }, [vp.x, vp.z] as [number, number]);
  await settle(page);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#insp-control')).toContainText('Controlled by Regulator');
  await page.locator('#insp-valve-open').uncheck();
  await expect(page.locator('#insp-control')).toContainText('Manual override');
  await page.keyboard.press('Escape');
  await resume(page);
  await page.evaluate(() => window.__gf.test.runTicks(40));
  g = await game(page);
  expect(g.valves.find((v) => v.id === valve)).toMatchObject({ override: true, passing: false });
  await page.evaluate(([x, z]) => window.__gf.test.lookAt(x, 0.6, z), [vp.x, vp.z] as [number, number]);
  await settle(page);
  await page.keyboard.press('KeyE');
  await page.locator('#btn-insp-resume').click();
  await page.keyboard.press('Escape');
  await resume(page);
  await page.evaluate(() => window.__gf.test.runTicks(8));
  g = await game(page);
  expect(g.valves.find((v) => v.id === valve)).toMatchObject({ override: false, open: true, passing: true });
  // Tab diagnostics shows the overlay (the dotted neural lines are drawn only then).
  expect((await game(page)).neuralLines).toBe(0);
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => window.__gf.game()!.diagnosticsOpen && window.__gf.game()!.neuralLines >= 1, null, { timeout: 30_000, polling: 50 });
  expect((await game(page)).diagnosticsOpen).toBe(true);
  expect((await game(page)).neuralLines).toBeGreaterThanOrEqual(1);
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => window.__gf.game()!.neuralLines === 0, null, { timeout: 30_000, polling: 50 });
  expect((await game(page)).neuralLines).toBe(0);
  // Map: zoom in and toggle an overlay filter (keyboard + buttons).
  await page.keyboard.press('KeyM');
  await expect(page.locator('#region-map')).toBeVisible();
  await page.locator('#btn-map-zoom-in').click();
  await expect(page.locator('#map-svg')).toHaveAttribute('data-zoom', '1.50');
  await page.locator('#map-filters input[data-layer="storage"]').uncheck();
  await expect(page.locator('#map-svg [data-storage]')).toHaveCount(0);
  await page.locator('#map-filters input[data-layer="storage"]').check();
  await expect(page.locator(`#map-svg [data-storage="${vault}"]`)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await resume(page);
  expect(await page.evaluate(() => window.__gf.perf().programs)).toBe(programsAtPlay);
  expect(errors).toEqual([]);
});

test('Neural Adaptations: N opens the menu, a purchase needs confirmation, AP are spent once and the effect is owned', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await newGame(page);
  await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
  const before = await game(page);
  expect(before.ap).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('KeyN');
  await expect(page.locator('#adaptations')).toBeVisible();
  await expect(page.locator('#adapt-ap')).toContainText(`${before.ap} Adaptation Points`);
  // Locked by stage: Thick cuticle needs Stage 4.
  await expect(page.locator('[data-adaptation="thickCuticle"]')).toContainText('Needs Stage 4');
  await page.locator('#btn-adapt-permeableMembranes').click();
  await expect(page.locator('#btn-adapt-confirm-permeableMembranes')).toBeVisible();
  expect((await game(page)).adaptations).toEqual([]);
  await page.locator('#btn-adapt-confirm-permeableMembranes').click();
  await expect(page.locator('[data-adaptation="permeableMembranes"]')).toContainText('Adapted');
  const after = await game(page);
  expect(after.adaptations).toEqual(['permeableMembranes']);
  expect(after.ap).toBe(before.ap - 1);
  // The reset is a one-time, pre-finale option.
  await expect(page.locator('#adapt-reset')).toContainText('Stage 6');
  await page.keyboard.press('KeyN');
  await resume(page);
  // Permeable membranes: a saturated base link now carries up to 2.5/s.
  await page.evaluate(() => window.__gf.test.runTicks(40));
  const flows = (await game(page)).links.map((l) => l.flow);
  expect(Math.max(...flows)).toBeLessThanOrEqual(2.5 + 1e-6);
  expect(errors).toEqual([]);
});

test('Stage 5 completes from gameplay predicates: vaults, a mixer and regulators; every region ≥ 65; the final-test console wakes', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = collectErrors(page);
  await newGame(page);
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign5(3600));
  for (const l of run.log) for (const r of l.results) expect(r, l.label).not.toMatch(/REJECTED/);
  expect(run.gate5).not.toBeNull();
  expect(run.gate5!).toBeGreaterThanOrEqual(34 * 60);
  expect(run.gate5!).toBeLessThanOrEqual(48 * 60);
  const g = await game(page);
  expect(g.gates).toEqual([1, 2, 3, 4, 5]);
  expect(g.stage).toBe(6);
  expect(g.openGates).toContain('final-console');
  expect(g.regulators.length).toBeGreaterThanOrEqual(2);
  expect(g.valves.length).toBeGreaterThanOrEqual(2);
  for (const r of Object.values(g.regions)) expect(r.R).toBeGreaterThanOrEqual(60);
  await resume(page);
  await expect(page.locator('.hud-objective')).toContainText('Stage 5 complete');
  // Neural log: readiness checklist and lore.
  await page.keyboard.press('KeyJ');
  await expect(page.locator('#log-readiness')).toBeVisible();
  await expect(page.locator('#log-lore')).toContainText('Symbiosis');
  await page.keyboard.press('KeyJ');
  expect(errors).toEqual([]);
});
