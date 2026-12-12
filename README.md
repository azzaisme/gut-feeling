# GUT FEELING

A first-person biological factory game built with Three.js (WebGL 2) and TypeScript. A tiny
repair engineer regrows a devastated gut microbiome with living machines. Design spec:
[`docs/SPEC.md`](docs/SPEC.md); owner decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md);
progress and evidence: [`STATUS.md`](STATUS.md); performance rules: [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md).

**Current milestone: M6 Full campaign** — the campaign now ends. When Stage 5 completes, the neural
console in the Waste Outlet (fast travel: *Waste Outlet*) shows a readiness checklist — the Stage 5
conditions again — and a **Begin** button (confirm twice). Begin saves an immutable pre-test
checkpoint (world, Biomass/AP, the host's random rhythm) and starts the **final six-minute
resilience test**: a 30 s forecast, then Dinner (0–1:30, +2.5 food/s per site, mixed), Quiet sleep
(1:30–3:00, food ×0.35, water ×0.65), a Dry, stressful afternoon (3:00–4:30, water ×0.35, hydration
−0.15/s, demand ×1.10, pathogens ×1.25) and Return to normal (4:30–6:00, +0.5 water/s for 30 s). The
host's ordinary events pause; building, inspecting and immune support stay available. The HUD shows
the timeline, the current goal and the live final-window readiness. At 6:00 the last 30 s are judged:
average global recovery ≥ 75, a viable fed colony of each guild, every region's pathogen load ≤ 35
and none below recovery 55. **Pass** → a 33 s tour of *your* network (a nutrient droplet along a real
membrane into your best colony, a pull-back through recovered tissue, the host silhouette, “Stable.
The system can take it from here.”, the title with a recovery pulse; Skip/Esc skips; reduced motion
uses still shots and fades) → results with real stats → **Continue ecosystem** (post-game sandbox:
seeded host events, optional rotating goals), Main menu or Credits. **Fail** → the specific failed
metrics → **Retry from checkpoint** (exact restore) or **Return to Building** (keep the world, fix it,
Begin again), as often as you like. The won ecosystem is kept in this browser: the main menu then
offers *Continue ecosystem*. `SaveCodec` (strict validation of every field, reference and
progression flag) underpins the checkpoint; save slots, autosave and import/export are M8. M1–M5
content is unchanged.

## Requirements

- Node.js 22.12+ (CI uses Node 22) and npm 10+.
- A desktop browser with WebGL 2 (current Chrome/Edge/Firefox).

## Commands

```bash
npm ci                 # install exact locked dependencies
npm run dev            # dev server at http://localhost:5173 (perf overlay on; F3 toggles it)
npm run typecheck      # TypeScript strict, no emit
npm test               # Vitest unit tests (headless, no GPU needed)
npm run test:e2e       # Playwright e2e against the e2e build (builds dist-e2e/ with the test bridge + serves it)
npm run test:reference # headless Stage 1 + Stage 2 reference factory runs with their timelines printed
npm run build          # production build into dist/ (relative paths, index.html at root, no test bridge)
npm run build:e2e      # production build + test-only command bridge into dist-e2e/ (never shipped)
npm run preview        # serve dist/ at http://localhost:4173
npm run preview:e2e    # serve dist-e2e/ at http://localhost:4173
npm run zip            # package dist/ into Gut_Feeling_itch.zip (dist contents at archive root)
```

First-time Playwright setup on a fresh machine: `npx playwright install chromium`
(the project pins `@playwright/test` 1.63.0).

Perf measurement of the production build (see `docs/PERFORMANCE.md`):

```bash
npm run build && npm run preview
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 [--headed]
# ~40-machine stress layout grown through real commands (needs the e2e build's bridge):
npm run build:e2e && npm run preview:e2e
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 --stress=40
# M2: Stage 1 + 2 reference campaign, then ~80 structures across both regions; viewpoint villus|corridor
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 --stress=55 --campaign --view=corridor
# M3: Stage 1–3 reference campaign, then ~120 structures across three regions; viewpoint basin|basin-gate
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 --stress=62 --campaign3 --view=basin
node scripts/screenshot-m1.mjs     # docs/screenshots/m1-starter-factory.png
node scripts/screenshot-m2.mjs     # docs/screenshots/m2-villus-factory.png, m2-villus-arrival.png
node scripts/screenshot-m3.mjs     # docs/screenshots/m3-basin-factory.png, m3-diagnostics.png, m3-basin-arrival.png
# M4: Stage 1–4 campaign, ~150 structures in four regions, 12 patches, two immune orders; view distal|distal-gate
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 --stress=80 --campaign4 --view=distal
node scripts/screenshot-m4.mjs     # m4-distal-arrival, m4-map-patches, m4-immune-dispatch, m4-distal-factory, m4-waste-outlet
# M5: Stage 1–5 campaign, stress structures, dense links (~250), 12 patches, two orders; view distal|niche|basin
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 --stress=150 --campaign5 --links=250 --view=distal
node scripts/screenshot-m5.mjs     # m5-niche-automation, m5-diagnostics-neural-lines, m5-regulator-inspector, m5-adaptations, m5-map, m5-final-console
# M6: Stage 1–5 campaign + Stage 6 prep, console Begin, accelerated final test, ending tour, results
node scripts/screenshot-m6.mjs     # m6-console-readiness, m6-final-test-hud, m6-ending-droplet/pullback/silhouette, m6-results
```

OpenGame quality gate (no login, no deploy):

```bash
npm i -g @opengamehq/cli          # or: npx -y @opengamehq/cli@0.13.19 check . --build --json
opengame check . --build --json
```

## URL flags (read-only diagnostics)

| Flag | Effect |
|---|---|
| `?debug` | Shows the performance overlay (fps, frame ms p50/p95/p99, CPU p95, draw calls, triangles, programs, tick p95, tier/scale) and exposes a read-only `window.__gf` inspection hook used by the e2e tests. Always on in `npm run dev`. The mutating test bridge `__gf.test` exists only in the e2e build. |
| `?quality=low\|medium\|high` | Pins the quality tier for benchmarking (not saved). |
| `?adaptive=0` | Pins adaptive resolution off for benchmarking (not saved). |

## Controls

| Action | Default |
|---|---|
| Move | WASD / arrow keys |
| Look | Mouse (sensitivity, invert Y and FOV in Settings) |
| Sprint | Shift |
| Jump | Space |
| Link / membrane tool | F (then click an output port, then a matching input; right-click cancels) — clicking an output port also starts a link; from Stage 5, R toggles reinforced membranes (3/s, +1 Biomass per 5 m) |
| Grow (quick slots) | 1–8 or mouse wheel; R rotates 45°; left click grows; right click cancels (new structures join empty slots when a stage unlocks) |
| Build catalogue | B |
| Inspect | E (aim at a structure or port) |
| Remove (demolish / unlink) | X, then click; linked or storing structures ask for a second click |
| Undo last build / link / removal (10 s) | Z |
| Neural log (forecast, past events, objectives, warnings, signals) | J |
| Regional map (regions, collector sites, local supply, recovery, storage, bubble pools, pathogen patches, fast travel, top bottlenecks → waypoint; with a beacon aimed/inspected: click a ✹ patch to send immune support). Wheel / ＋ − / `+` `-` zoom, drag / arrows pan, `0` whole world, overlay filters, click empty map for a waypoint | M |
| Neural Adaptations (spend AP; confirm each purchase; one-time reset from Stage 6) | N |
| Teach a regulator (Stage 5) | E on the regulator → pick a preset, the watched buffer, the valve and the threshold → Add rule. A regulated valve's inspector shows who controls it; changing it by hand is a manual override until **Resume** |
| Immune beacon: choose a patch (inspector target list) | E on the beacon |
| Accept the director-assisted emergency dispatch (safety net, when offered) | H |
| Final-test console (after Stage 4; Begin after Stage 5) | E at the crown of light in the Waste Outlet |
| Skip the ending tour | Skip button or Esc |
| Diagnostics overlay (per-region causes, trends, one recommendation, top bottlenecks) | Tab (stays in the world; Tab again closes) |
| Show flows on nearby links | hold Alt |
| Copy a structure’s kind, rotation and settings into the build tool | Middle click |
| Blueprint (Stage 3): select up to 8 structures, save, stamp | V, click structures, V again; R rotates 90°; left click stamps; right click cancels. Saved blueprints: catalogue (B) → Stamp / Rename / Delete |
| Pause / release cursor | Esc |

### How to play Stage 1

Land, then follow the neural captions and the objective panel: link the digester’s amber **Sugar**
output to the colony (F, click, click), feed the digester from the collector’s **Food** output
before the meal arrives, and give the digester’s amino, lipid and fibre lobes somewhere to go
(uptake sockets and the fibre overflow) so it never jams. Deliver 25 Sugar to colonies/uptake and
raise a colony to vitality 60 to open the outlet gate.

### How to play Stage 2

Walk east through the opened outlet ring and the corridor into the villus forest. Grow a collector
on the inflow socket under the gold beam (each region gets its own share of every meal — press M to
see local supply), feed it into a new digester, and grow a **protein breeding colony** (amino + a
little sugar + water; the build ghost shows its suitability here). The forest is dry: split the
collector’s water (adjustable splitter, E to set its ratio) and recycle the colony’s waste in a
**water recycler** — its residual waste can only go to the villus waste drain. Keep the starter
colony in the niche fed too: Stage 2 completes when any two guilds are viable (fed, vitality ≥ 55,
population ≥ 40) at the same time for 60 s. Host events (Breakfast, Water break) are forecast 30 s
ahead; buffer them with vacuoles.

### How to play Stage 3

Walk east through the villus east ring into the fermentation basin. Grow a collector on the basin
inflow socket (east of the domed chamber, under the honey beam) and a digester — half the basin’s
food is fibre. Grow a **fermenter** (slot 1) and feed it fibre and water; route its SCFA to the
basin’s **SCFA uptake socket** (it heals the barrier) and its waste to the drain. Its gas must go
somewhere: a **gas vent** (slot 2) grows only over one of the glowing bubble pools around the chamber.
Without one, the fermenter’s gas buffer fills, the fermenter slows to its leak and pressure rises
(press **Tab** to see exactly why). A **routing valve** caps, closes or prioritises a flow, or opens
only above/below a threshold (e.g. let gas through only above 6). Enzyme glands turn amino + sugar
into enzymes that speed a digester to 1.8 food/s. Stage 3 completes after 35 SCFA have been produced
from Stage 3 on while the basin’s pressure stays below 60 for 90 s. Stage 3 also raises every site’s
quiet supply (0.9 food / 0.55 water per site), so earlier digesters may need new outlets.

### How to play Stage 6 (the final test)

Fast travel to the Waste Outlet and press E at the neural console. Everything on the checklist must be
green (it is the Stage 5 goal again). Before you Begin, make sure your stores can carry a sleep and a
dry spell: vaults and vacuoles full, and ideally an adaptive regulator (Stage 6) taught “Release
reserve on dry forecast” on a vault's Emergency out — it opens in the last 30 s of the sleep and closes
after the dry spell so the vault refills. A healthy factory wins with no clicks at all; if it doesn't,
the results list exactly what gave way.

### How to play Stage 5

Stage 5 asks the whole body to work together: every region at recovery ≥ 65 (each needs a fed, viable
beneficial colony — a defensive colony alone does not count), a generalist, a fibre and a protein
colony viable somewhere, and 30 water plus 30 mixed nutrient held in vacuoles or reserve vaults, all at
once for 15 s. Grow a **reserve vault** on a water line and give it a reserve; a **nutrient mixer**
fed with surplus sugar, amino and fibre (overflow splitters keep the old sinks) makes mixed nutrient —
store it in a vault. Then teach the valves: a **regulator** (E) with the preset “Fill reserve first”
keeps a branch closed until the vault holds 30. Tab shows its dotted neural line. The Neural
Adaptations menu (N) turns saved AP into optional upgrades. When Stage 5 completes the final-test
console in the Waste Outlet wakes (readiness checklist; the test itself arrives with M6) and the
adaptive regulator unlocks.

The game pauses (and freezes the simulation) whenever the window loses focus, the tab is hidden or
the mouse capture is lost. Click **Resume** to recapture the mouse; browsers refuse recapture for
about a second after Esc, and the game shows a retry hint if that happens.

## Deploying to itch.io

`.github/workflows/deploy.yml` runs on every push to `main` and on manual dispatch: `npm ci`,
typecheck, unit tests, build, ZIP artifact, then `butler push dist "$ITCH_URL:html5"`.
Required repository secrets:

- `ITCH_KEY` — butler API key (used as `BUTLER_API_KEY`).
- `ITCH_URL` — target in `user/game` form.

`.github/workflows/ci.yml` runs typecheck, unit tests, build, ZIP and the Playwright smoke tests on
pull requests and on pushes to every other branch.

Manual upload alternative: `npm run build && npm run zip`, then upload `Gut_Feeling_itch.zip` as an
HTML game on itch.io (“This file will be played in the browser”).

## Project layout

```text
src/
  main.ts            boot
  app/               GameApp (lifecycle, frame loop), StateMachine, Settings, PerfStats
  app/Gameplay.ts    per-session tool modes, hotbar, aim, prompts, guided beacon, view sync
  app/Ending.ts      the ending tour (camera along the player's real network, reduced-motion stills)
  app/TestBridge.ts  test-only command bridge (compiled into the e2e build only)
  data/              all tuning and content: resources, machines (ports/pools/recipes), balance,
                     regions, events, objectives, dialogue, niche + villus + basin (layouts), world
                     (composition: inflow sites, gas pockets, stage sockets, peristaltic bands)
  sim/               pure TypeScript simulation: WorldState, Simulation (tick order), Network
                     (snapshot transfers), Recipes (atomic batches), Colonies, Environment (H/N/B/P/G/R),
                     HostDirector (opening, events, supply), Progression (gates, director lines),
                     Commands (incl. blueprints, copied settings), Placement (shared validation), Pools
                     (food sub-ledgers), ResourceLedger (conservation), Entities (New Game),
                     EventModifiers (derived event effects), Diagnostics (causes, recommendation,
                     bottlenecks), Finale (final test, checkpoint retry, sandbox goals), SaveCodec
                     (serialize / validate / migrate), FixedClock, Random, CommandQueue, types
  player/            Input, Controller, Interactor (aim), BuildTool, LinkTool
  world/             CollisionWorld (Octree), NicheLayout (niche collision), WorldLayout (corridors,
                     villus + basin collision), TestArena (controller tests)
  render/            GameRenderer, QualityPresets, AdaptiveResolution, NicheScene, VillusScene, BasinScene, MachineModels,
                     MachineViews (instanced), MembraneViews (links + packets), ToolViews, Materials,
                     GeometryKit
  ui/                Screens (menu, intro, pause, settings, credits, results, ending), Hud (incl. the
                     final-test timeline), Catalogue, Inspector, StatusText, PerfOverlay, NeuralLog (J),
                     RegionMap (M), Adaptations (N), FinaleConsole (E at the Waste Outlet console)
  testing/           referenceStage1–5.ts, referenceFinale.ts — scripted reference player (real commands)
  tests/             Vitest unit, invariant, reference-run and tick-cost tests
  (audio/, persistence/ are added by later milestones, spec §15.1)
e2e/                 Playwright smoke tests
scripts/             zip.mjs (itch ZIP), measure-perf.mjs, screenshot-m1/m2/m3.mjs
public/assets/       bundled local assets (none yet; everything is procedural)
```

`src/sim/` never imports Three.js, the DOM or audio (enforced by a unit test).

## Browser support and known limitations

- Verified: Chromium 158 (Playwright, headless, SwiftShader WebGL). Firefox and Safari not yet
  verified. Real-GPU frame rates not yet measured (see `STATUS.md`).
- No save slots yet (persistence is milestone M8 scope per spec §16). The won ecosystem is kept in this
  browser's local storage (Continue ecosystem on the main menu); a run before the win is not saved.
- No audio yet (M7).
- Three regions exist (Safe Niche, Villus Forest, Fermentation Basin; Stages 1–3). The basin’s south
  gate opens onto a short sealed tunnel: the distal colon is M4.
