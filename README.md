# GUT FEELING

A first-person biological factory game built with Three.js (WebGL 2) and TypeScript. A tiny
repair engineer regrows a devastated gut microbiome with living machines. Design spec:
[`docs/SPEC.md`](docs/SPEC.md); owner decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md);
progress and evidence: [`STATUS.md`](STATUS.md); performance rules: [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md).

**Current milestone: M8 Ship** — the complete game, packaged for itch.io. All six stages, the
final six-minute test with checkpoint retry, the ending, results, credits and the endless sandbox;
procedural audio and visuals; full settings and accessibility options (M0–M7). M8 adds
**persistence** — three manual save slots, an autosave (every 60 simulated seconds, at every stage,
when the final test starts and ends, when you leave to the menu, and when the graphics context is
lost) and an independent **pre-final-test checkpoint** that survives a reload, stored in IndexedDB
(with a size-bounded localStorage fallback and an honest "not kept after this tab" mode when the
browser denies both). Writes are atomic (validate → commit → read back; the previous save is kept on
any failure), quota/denied errors are reported, saves resume the exact moment (including a final test
mid-phase and where you stood), **Export** downloads a JSON save and **Import** validates file type,
size, schema, version (older saves are migrated), numbers, IDs, references and ranges before
touching a slot. Main menu: **Continue** (newest valid save), **New Game** (choose a slot, confirm
overwrite), **Load**; pause: **Save**, **Load**, Settings, Main menu (says what is kept). M8 also
adds the release checks: the itch ZIP is extracted and served over HTTP for a smoke test, network
requests are proven absent, an itch-like cross-origin sandboxed iframe is tested (pointer lock,
fullscreen, saves), plus context-loss, lifecycle, memory and a 10-minute stress soak.
See [`RELEASE.md`](RELEASE.md) for the itch.io page.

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
npm run zip:check      # extract the ZIP to a temp dir and validate its layout (index.html at root, relative URLs)
npm run test:release   # build + zip, then serve the EXTRACTED ZIP over HTTP and run the release smoke
                       # (Chromium; add Firefox with RELEASE_FIREFOX=1 after `npx playwright install firefox`)
node scripts/serve-zip.mjs --port 4180   # serve the extracted ZIP yourself at http://127.0.0.1:4180/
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
# M7: menu, settings (+ key conflict), every region unhealthy/healthy, Stage 5 world pulse, machine states
node scripts/screenshot-m7.mjs     # [--only=menu,unhealthy,healthy,states] [--quality=medium]
# M7 perf: same stress scene on Low and Medium (bloom only on Medium/High)
node scripts/measure-perf.mjs http://127.0.0.1:4173/ low 10 --stress=150 --campaign5 --links=250 --view=distal
# M8: 10-minute stress soak (281 structures, 247 links, 12 patches, 2 orders; real-time sim; save/load every 2 min)
node scripts/soak.mjs http://127.0.0.1:4173/ low 600 --json=soak.json
# M8 screenshot set on the RELEASE build: fixtures from the e2e build (4173), pictures from the
# extracted ZIP (node scripts/serve-zip.mjs, 4180) loaded through Load → Import…
node scripts/screenshot-m8.mjs     # m8-menu, starter-factory, villus, basin, diagnostics, distal, immune-dispatch, final-test, results, slots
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
| Pause / release cursor (then Save, Load, Settings, Main menu) | Esc |

Every key above except Esc and 1–8 can be remapped in **Settings → Keys** (click a key, press the new
one; if another action uses it you can Swap or Cancel). Settings also offer toggle sprint.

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
console in the Waste Outlet wakes (readiness checklist, then Begin the final test) and the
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

`.github/workflows/ci.yml` runs typecheck, unit tests, build, ZIP, the Playwright e2e suite and the
release smoke on the extracted ZIP (Chromium + Firefox) on pull requests and on pushes to every
other branch.

Manual upload alternative: `npm run build && npm run zip`, then upload `Gut_Feeling_itch.zip` as an
HTML game on itch.io (“This file will be played in the browser”). Page setup, description, controls,
disclaimer and credits text: [`RELEASE.md`](RELEASE.md).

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
  player/            Input, Keybinds (remap rules), Controller, Interactor (aim), BuildTool, LinkTool
  world/             CollisionWorld (Octree), NicheLayout (niche collision), WorldLayout (corridors,
                     villus + basin collision), TestArena (controller tests)
  render/            GameRenderer, QualityPresets, AdaptiveResolution, PostFX (bloom), WorldPulse,
                     HealSeeds, NicheScene, VillusScene, BasinScene, DistalScene, MachineModels,
                     MachineViews (instanced), MembraneViews (links + packets), ToolViews, Materials,
                     GeometryKit
  audio/             AudioDirector (Web Audio graph, buses, voices, emitters), Synth (procedural
                     sounds), Music (adaptive score), VoiceLimiter, AudioObserver (sim → cues)
  ui/                Screens (menu, intro, pause, settings, credits, results, ending), SlotsScreen
                     (New Game slot choice, Save, Load, Export/Import/Delete), Hud (incl. the
                     final-test timeline), Catalogue, Inspector, StatusText, PerfOverlay, NeuralLog (J),
                     RegionMap (M), Adaptations (N), FinaleConsole (E at the Waste Outlet console)
  testing/           referenceStage1–5.ts, referenceFinale.ts — scripted reference player (real commands)
  tests/             Vitest unit, invariant, reference-run and tick-cost tests
  persistence/       SaveStore (slots, autosave, checkpoint, atomic writes, import/export, legacy
                     migration), Backends (IndexedDB, size-bounded localStorage, memory), Autosave
                     (cadence policy)
e2e/                 Playwright e2e tests (e2e build with the test bridge)
e2e-release/         release smoke against the extracted production ZIP (playwright.release.config.ts)
scripts/             zip.mjs (itch ZIP), serve-zip.mjs (extract + serve), measure-perf.mjs, soak.mjs,
                     screenshot-m1…m8.mjs
public/assets/       bundled local assets (none yet; everything is procedural)
```

`src/sim/` never imports Three.js, the DOM or audio (enforced by a unit test).

## Saves

- Three manual slots, an Autosave slot and a pre-final-test checkpoint slot, in **this browser's
  IndexedDB for this site** (fallback: localStorage, max 1.5 MB per slot / 4.2 MB total; if both are
  denied the game says so and keeps saves only until the tab closes). Settings are stored separately.
- Saves are per browser and per site: clearing site data, private windows, another browser or
  computer will not have them. **Export** (Esc → Save or Load → Export) downloads a `.json` file;
  **Import…** (Load screen) validates it fully and only then replaces the chosen slot.
- The pre-test checkpoint is kept per browser, not inside exported files: a mid-test save imported
  into another browser resumes the test, but Retry is then unavailable (Return to Building works).
- Older save files (format v7, written by the M6/M7 builds for a won ecosystem) are migrated on load;
  the old won-ecosystem entry is moved into the Autosave slot automatically.

## Browser support and known limitations

Tested (automated, 2026-12-12): in this repository's container **Google Chrome for Testing 158.0.8127.88**
(Chromium, Playwright 1.63.0, headless, SwiftShader software WebGL 2) — full e2e suite, the release
smoke on the extracted ZIP, a cross-origin sandboxed iframe like itch's player (pointer lock,
fullscreen, IndexedDB saves), and a 10-minute stress soak. See `STATUS.md` for the evidence.

- **Firefox 155 (Playwright build): release smoke passed in CI** (GitHub Actions `release` job:
  extracted ZIP over HTTP → boot, play, IndexedDB save, reload, Continue; no console errors, no
  external requests). It runs headed under Xvfb there, because headless Firefox on a GPU-less runner
  gets no WebGL context (the game then shows its “WebGL 2 is not available” screen). Firefox cannot be
  installed in this container (network policy), so the 36-test e2e suite runs on Chromium only.
- **Safari / other browsers:** best effort, untested.
- **Real-GPU frame rates are not measured** (no GPU in the container; SwiftShader numbers prove
  function and relative cost only). The 30 fps floor on integrated-GPU laptops (Low/Medium) is a
  target that needs a measurement on real hardware.
- No human playtest has been run (spec §18.3 asks for one; none was available).
- Audio needs one click or key press first (browser autoplay rules); the menu starts silent.
- Pointer lock: browsers refuse to re-capture the mouse for about a second after Esc; the pause
  screen says so and Resume works on the next click.
- Fullscreen is a live toggle (Settings) and is not remembered (browsers only allow it from a click).
- Mouse and keyboard only; no gamepad or touch controls; minimum usable window 1280 × 720.
- Offline: after the page has loaded, the game makes no network requests (tested with the network
  blocked); reloading while offline needs the browser cache (there is no service worker).
