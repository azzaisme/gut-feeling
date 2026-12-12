import { expect, test, type Page } from '@playwright/test';

/**
 * M3 biological industry browser tests: walk from the villus forest into the fermentation basin
 * once Stage 2 opens it, grow a fermenter and a gas vent with the real build tool (hotbar), link the
 * gas with the real link tool, seal/unseal the vent in the inspector and watch pressure and status
 * follow, open the Tab diagnostics overlay and hold Alt for flow labels; then complete Stage 3 from
 * gameplay predicates. The test bridge (e2e build only) fast-forwards the scripted reference player,
 * grows the collector/digester feed and aims the camera like a player would.
 */
import './hook';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

const game = (page: Page) => page.evaluate(() => window.__gf.game()!);

async function click(page: Page): Promise<void> {
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(150);
}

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

test('fermentation basin: walk in after Stage 2, grow a fermenter chain, vent it, diagnostics and flows', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await newGame(page);
  const programsAtPlay = await page.evaluate(() => window.__gf.perf().programs);
  expect((await game(page)).basinVisible).toBe(false);
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign(900));
  expect(run.gate2).not.toBeNull();
  const g0 = await game(page);
  expect(g0.unlocked).toEqual(['niche', 'villus', 'basin']);
  expect(g0.stage).toBe(3);
  // Stage 3 hotbar layout: the fermentation chain on 1–4.
  expect(g0.slots.slice(0, 4)).toEqual(['fermenter', 'gasVent', 'routingValve', 'enzymeGland']);

  // Walk (sprint) east from the villus through the open east ring and the corridor into the basin.
  await page.evaluate(() => window.__gf.test.teleport(80, 0, 0, -Math.PI / 2));
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__gf.player()!.x > 103, null, { timeout: 60_000, polling: 100 });
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  const here = await game(page);
  expect(here.region).toBe('basin');
  expect(here.basinVisible).toBe(true);
  await expect(page.locator('.region-title')).toContainText('Fermentation Basin');

  // Feed: a collector + digester through the real command path (bridge), Biomass granted.
  await page.evaluate(() => {
    window.__gf.test.grantBiomass(200);
    window.__gf.test.command({ type: 'PlaceMachine', defId: 'collector', position: [142, 0, -12], yaw: 0 });
    window.__gf.test.command({ type: 'PlaceMachine', defId: 'digester', position: [137.5, 0, -3.5], yaw: 0 });
    window.__gf.test.runTicks(20);
  });
  const col = (await page.evaluate(() => window.__gf.test.machinesNear(142, -12, 0.5)))[0]!;
  const dig = (await page.evaluate(() => window.__gf.test.machinesNear(137.5, -3.5, 0.5))).find((m) => m.defId === 'digester')!;

  // Grow the fermenter with the real build tool: hotbar slot 1, aim at the east pad, click.
  await page.keyboard.press('Digit1');
  expect((await game(page)).mode).toBe('build');
  await page.evaluate(() => {
    window.__gf.test.teleport(141, 0, 9, 0);
    window.__gf.test.lookAt(138, 0, 3.5);
  });
  await page.waitForTimeout(300);
  await expect(page.locator('#hud-prompt')).toContainText('Grow Fermenter');
  await click(page);
  await page.waitForFunction(() => window.__gf.game()!.structures.some((m) => m.defId === 'fermenter'));
  // Grow the gas vent: slot 2, aim near a bubble pool — it snaps onto the pocket.
  await page.keyboard.press('Digit2');
  await page.evaluate(() => {
    window.__gf.test.teleport(131, 0, 15, 0);
    window.__gf.test.lookAt(131.3, 0, 10.2);
  });
  await page.waitForTimeout(300);
  await expect(page.locator('#hud-prompt')).toContainText('Grow Gas Vent');
  await click(page);
  await page.waitForFunction(() => window.__gf.game()!.structures.some((m) => m.defId === 'gasVent'));
  await page.keyboard.press('Digit2'); // leave build mode
  expect((await game(page)).mode).toBe('none');
  await page.evaluate(() => window.__gf.test.runTicks(20)); // germination
  const s1 = await game(page);
  const fer = s1.structures.find((m) => m.defId === 'fermenter')!;
  const vent = s1.structures.find((m) => m.defId === 'gasVent')!;
  expect(fer.mature && vent.mature).toBe(true);

  // Link the fermenter's gas to the vent with the real link tool (F, output, input).
  await page.keyboard.press('KeyF');
  await expect.poll(async () => (await game(page)).mode).toBe('link');
  await page.evaluate((id) => window.__gf.test.approachPort(id, 'gasOut'), fer.id);
  await page.waitForTimeout(250);
  await expect(page.locator('#hud-prompt')).toContainText('Gas out');
  await click(page);
  await page.evaluate((id) => window.__gf.test.lookAtPort(id, 'gasIn'), vent.id);
  await page.waitForTimeout(250);
  await click(page);
  await page.waitForFunction(([f, v]) => window.__gf.game()!.links.some((l) => l.source === f && l.target === v && l.resource === 'gas'), [fer.id, vent.id]);
  await page.keyboard.press('KeyF');

  // The rest of the chain through real commands: food, fibre, water, SCFA and waste sinks.
  const results = await page.evaluate(([c, d, f]) => {
    const out: { ok: boolean }[] = [];
    const cmd = (x: Record<string, unknown>) => out.push(...window.__gf.test.command(x));
    cmd({ type: 'ConnectPorts', source: c, sourcePort: 'foodOut', target: d, targetPort: 'foodIn' });
    cmd({ type: 'PlaceMachine', defId: 'distributor', position: [144.5, 0, -4.5], yaw: 0 });
    cmd({ type: 'PlaceMachine', defId: 'absorptionNode', position: [134, 0, -0.5], yaw: 0 });
    window.__gf.test.runTicks(16);
    const node = window.__gf.test.machinesNear(134, -0.5, 0.5)[0]!.id;
    cmd({ type: 'ConnectPorts', source: d, sourcePort: 'lipidOut', target: node, targetPort: 'in' });
    const dist = window.__gf.test.machinesNear(144.5, -4.5, 0.5)[0]!.id;
    cmd({ type: 'ConnectPorts', source: c, sourcePort: 'waterOut', target: dist, targetPort: 'in' });
    cmd({ type: 'ConnectPorts', source: dist, sourcePort: 'outA', target: f, targetPort: 'waterIn' });
    cmd({ type: 'ConnectPorts', source: dist, sourcePort: 'outB', target: d, targetPort: 'waterIn' });
    cmd({ type: 'ConnectPorts', source: d, sourcePort: 'fibreOut', target: f, targetPort: 'fibreIn' });
    cmd({ type: 'ConnectPorts', source: f, sourcePort: 'scfaOut', target: 'b-sock-scfa', targetPort: 'in' });
    cmd({ type: 'ConnectPorts', source: f, sourcePort: 'wasteOut', target: 'b-sock-drain', targetPort: 'in' });
    cmd({ type: 'ConnectPorts', source: d, sourcePort: 'sugarOut', target: 'b-sock-uptake-a', targetPort: 'in' });
    cmd({ type: 'ConnectPorts', source: d, sourcePort: 'aminoOut', target: 'b-sock-uptake-b', targetPort: 'in' });
    return out;
  }, [col.id, dig.id, fer.id]);
  expect(results.every((r) => r.ok)).toBe(true);
  await page.evaluate(() => window.__gf.test.runTicks(4 * 60));
  const s2 = await game(page);
  // Quiet supply limits the fibre, so the fermenter runs (working or briefly waiting), never blocked.
  expect(['working', 'waiting']).toContain(s2.structures.find((m) => m.id === fer.id)!.status);
  expect(s2.structures.find((m) => m.id === vent.id)!.status).toBe('working');
  expect(s2.links.find((l) => l.source === fer.id && l.sourcePort === 'gasOut')!.flow).toBeGreaterThan(0);

  // Inspector on the vent: seal it — status and pressure follow; unseal — they recover.
  await page.evaluate((id) => {
    const p = window.__gf.test.portPosition(id, 'gasIn');
    window.__gf.test.teleport(p[0] + 2.5, 0, p[2] + 3.5, 0);
    window.__gf.test.lookAt(p[0], 1.6, p[2] + 1);
  }, vent.id);
  await page.waitForTimeout(250);
  await page.keyboard.press('KeyE');
  await expect(page.locator('#inspector')).toContainText('Gas Vent');
  await expect(page.locator('#insp-status')).toContainText('outlet clear');
  await page.locator('#insp-vent-open').uncheck();
  await expect(page.locator('#insp-status')).toContainText('Outlet sealed');
  await page.getByRole('button', { name: 'Close (E)' }).click();
  await resume(page);
  const p0 = (await game(page)).pressure.basin;
  await page.evaluate(() => window.__gf.test.runTicks(4 * 240)); // the gas buffer fills, then leaks
  const sealed = await game(page);
  expect(sealed.structures.find((m) => m.id === vent.id)!.status).toBe('blocked');
  expect(sealed.pressure.basin).toBeGreaterThan(p0 + 20);
  // Tab: diagnostics overlay names the sealed vent and the leaking fermenter, stays in-world.
  await page.keyboard.press('Tab');
  await expect(page.locator('#hud-diagnostics')).toBeVisible();
  await expect(page.locator('#hud-diagnostics')).toContainText('Pressure');
  await expect(page.locator('#hud-diagnostics')).toContainText('outlet sealed');
  await expect(page.locator('#diag-recommendation')).toContainText('Open the sealed Gas Vent');
  expect(await page.evaluate(() => window.__gf.state())).toBe('PLAYING');
  await page.keyboard.press('Tab');
  await expect(page.locator('#hud-diagnostics')).toBeHidden();
  // Unseal through the inspector again: pressure falls, the vent works.
  await page.keyboard.press('KeyE');
  await page.locator('#insp-vent-open').check();
  await expect(page.locator('#insp-status')).not.toContainText('sealed');
  await page.getByRole('button', { name: 'Close (E)' }).click();
  await resume(page);
  await page.evaluate(() => window.__gf.test.runTicks(4 * 20));
  const open = await game(page);
  expect(open.structures.find((m) => m.id === vent.id)!.status).toBe('working');
  expect(open.pressure.basin).toBeLessThan(sealed.pressure.basin - 20);

  // Alt held: flow labels on nearby links.
  await page.evaluate((id) => {
    const p = window.__gf.test.portPosition(id, 'gasOut');
    window.__gf.test.teleport(p[0] + 1, 0, p[2] + 6, 0);
    window.__gf.test.lookAt(p[0], 1.5, p[2]);
  }, fer.id);
  await page.keyboard.down('AltLeft');
  await expect.poll(async () => page.locator('.flow-label:not([hidden])').count()).toBeGreaterThan(0);
  await expect(page.locator('.flow-label:not([hidden])').first()).toContainText('/s');
  await page.keyboard.up('AltLeft');
  await expect.poll(async () => page.locator('.flow-label:not([hidden])').count()).toBe(0);

  // Map: basin row, bubble pools and the bottleneck list.
  await page.keyboard.press('KeyM');
  await expect(page.locator('#map-table')).toContainText('Fermentation Basin');
  // Basin bubble pools (3), plus the distal pool once Stage 3 has opened the distal colon (M4).
  const distalOpen = (await game(page)).unlocked.includes('distal');
  await expect(page.locator('#region-map svg [data-pocket]')).toHaveCount(distalOpen ? 4 : 3);
  await expect(page.locator('#map-bottlenecks')).toContainText('Fermenter');
  await page.keyboard.press('KeyM');
  await resume(page);

  expect(await page.evaluate(() => window.__gf.perf().programs)).toBe(programsAtPlay);
  expect(errors).toEqual([]);
});

test('Stage 3 completes from gameplay predicates (35 SCFA, basin pressure < 60 held 90 s)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await newGame(page);
  const run = await page.evaluate(() => window.__gf.test.runReferenceCampaign3(1500));
  expect(run.gate3).not.toBeNull();
  expect(run.gate3!).toBeGreaterThanOrEqual(720);
  expect(run.log.every((l) => l.results.every((r) => !r.startsWith('REJECTED')))).toBe(true);
  const g = await game(page);
  expect(g.gates).toEqual([1, 2, 3]);
  expect(g.stage).toBe(4);
  expect(g.openGates).toContain('basin-south');
  expect(g.director).toEqual(expect.arrayContaining(['basinArrival', 'fermenterLeaking', 'stage3Complete']));
  await page.evaluate(() => window.__gf.test.runTicks(8));
  // After Stage 3 the objective panel shows the Stage 4 gate (M4).
  await expect(page.locator('.obj-title')).toContainText('Stage 4 — Intestinal engineering');
  expect(errors).toEqual([]);
});
