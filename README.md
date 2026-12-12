# GUT FEELING

A first-person biological factory game built with Three.js (WebGL 2) and TypeScript. A tiny
repair engineer regrows a devastated gut microbiome with living machines. Design spec:
[`docs/SPEC.md`](docs/SPEC.md); owner decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md);
progress and evidence: [`STATUS.md`](STATUS.md); performance rules: [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md).

**Current milestone: M2 Network and expansion** — after the Safe Niche (M1: land, wake the starter
digester, link membranes, feed the starter colony through the First meal, open the Stage 1 gate),
the outlet corridor leads into the **Villus Forest**: its own collector site and tissue seep, Stage 2
machines (adjustable splitter, merger, absorption node, water recycler, breeding colonies of the
generalist / fibre / protein guilds), seeded host events (Breakfast, Water break) and the Stage 2
gate (two guilds viable for 60 s). The basin beyond the forest’s east gate arrives in M3.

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
node scripts/screenshot-m1.mjs     # docs/screenshots/m1-starter-factory.png
node scripts/screenshot-m2.mjs     # docs/screenshots/m2-villus-factory.png, m2-villus-arrival.png
```

OpenGame quality gate (no login, no deploy):

```bash
npm i -g @opengamehq/cli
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
| Link / membrane tool | F (then click an output port, then a matching input; right-click cancels) — clicking an output port also starts a link |
| Grow (quick slots) | 1–8 or mouse wheel; R rotates 45°; left click grows; right click cancels (new structures join empty slots when a stage unlocks) |
| Build catalogue | B |
| Inspect | E (aim at a structure or port) |
| Remove (demolish / unlink) | X, then click; linked or storing structures ask for a second click |
| Undo last build / link / removal (10 s) | Z |
| Neural log (forecast, past events, objectives, warnings, signals) | J |
| Regional map (regions, collector sites, local supply, recovery) | M |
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
  app/TestBridge.ts  test-only command bridge (compiled into the e2e build only)
  data/              all tuning and content: resources, machines (ports/pools/recipes), balance,
                     regions, events, objectives, dialogue, niche + villus (layouts), world (composition)
  sim/               pure TypeScript simulation: WorldState, Simulation (tick order), Network
                     (snapshot transfers), Recipes (atomic batches), Colonies, Environment (H/N/B/P/G/R),
                     HostDirector (opening, events, supply), Progression (gates, director lines),
                     Commands, Placement (shared validation), Pools (food sub-ledgers), ResourceLedger
                     (conservation), Entities (New Game), FixedClock, Random, CommandQueue, types
  player/            Input, Controller, Interactor (aim), BuildTool, LinkTool
  world/             CollisionWorld (Octree), NicheLayout (niche collision), WorldLayout (corridor +
                     villus collision), TestArena (controller tests)
  render/            GameRenderer, QualityPresets, AdaptiveResolution, NicheScene, VillusScene, MachineModels,
                     MachineViews (instanced), MembraneViews (links + packets), ToolViews, Materials,
                     GeometryKit
  ui/                Screens, Hud, Catalogue, Inspector, StatusText, PerfOverlay, NeuralLog (J), RegionMap (M)
  testing/           referenceStage1.ts, referenceStage2.ts — scripted reference player (real commands)
  tests/             Vitest unit, invariant, reference-run and tick-cost tests
  (audio/, persistence/ are added by later milestones, spec §15.1)
e2e/                 Playwright smoke tests
scripts/             zip.mjs (itch ZIP), measure-perf.mjs, screenshot-m1.mjs, screenshot-m2.mjs
public/assets/       bundled local assets (none yet; everything is procedural)
```

`src/sim/` never imports Three.js, the DOM or audio (enforced by a unit test).

## Browser support and known limitations

- Verified: Chromium 158 (Playwright, headless, SwiftShader WebGL). Firefox and Safari not yet
  verified. Real-GPU frame rates not yet measured (see `STATUS.md`).
- No saves yet (persistence is milestone M8 scope per spec §16); there is no Continue button.
- No audio yet (M7).
- Two regions exist (Safe Niche, Villus Forest; Stages 1–2). The villus east gate opens onto a short
  sealed tunnel: the fermentation basin is M3.
