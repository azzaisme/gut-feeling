# GUT FEELING

A first-person biological factory game built with Three.js (WebGL 2) and TypeScript. A tiny
repair engineer regrows a devastated gut microbiome with living machines. Design spec:
[`docs/SPEC.md`](docs/SPEC.md); owner decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md);
progress and evidence: [`STATUS.md`](STATUS.md); performance rules: [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md).

**Current milestone: M0 Foundation** — engine, input, state machine, fixed simulation clock,
tests and deploy pipeline, with a small test arena to walk around. Gameplay arrives in M1+.

## Requirements

- Node.js 22.12+ (CI uses Node 22) and npm 10+.
- A desktop browser with WebGL 2 (current Chrome/Edge/Firefox).

## Commands

```bash
npm ci                 # install exact locked dependencies
npm run dev            # dev server at http://localhost:5173 (perf overlay on; F3 toggles it)
npm run typecheck      # TypeScript strict, no emit
npm test               # Vitest unit tests (headless, no GPU needed)
npm run test:e2e       # Playwright smoke tests against the production build (builds + serves it)
npm run build          # production build into dist/ (relative paths, index.html at root)
npm run preview        # serve dist/ at http://localhost:4173
npm run zip            # package dist/ into Gut_Feeling_itch.zip (dist contents at archive root)
```

First-time Playwright setup on a fresh machine: `npx playwright install chromium`
(the project pins `@playwright/test` 1.63.0).

Perf measurement of the production build (see `docs/PERFORMANCE.md`):

```bash
npm run build && npm run preview
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 [--headed]
```

OpenGame quality gate (no login, no deploy):

```bash
npm i -g @opengamehq/cli
opengame check . --build --json
```

## URL flags (read-only diagnostics)

| Flag | Effect |
|---|---|
| `?debug` | Shows the performance overlay (fps, frame ms p50/p95/p99, CPU p95, draw calls, triangles, programs, tick p95, tier/scale) and exposes a read-only `window.__gf` inspection hook used by the e2e tests. Always on in `npm run dev`. |
| `?quality=low\|medium\|high` | Pins the quality tier for benchmarking (not saved). |
| `?adaptive=0` | Pins adaptive resolution off for benchmarking (not saved). |

## Controls

| Action | Default |
|---|---|
| Move | WASD / arrow keys |
| Look | Mouse (sensitivity, invert Y and FOV in Settings) |
| Sprint | Shift |
| Jump | Space |
| Pause / release cursor | Esc |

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
  sim/               pure TypeScript simulation: WorldState, Simulation (tick order),
                     FixedClock (4 Hz), Random (seeded sfc32), CommandQueue, types
  player/            Input (pointer lock, key state), Controller (capsule FPS controller)
  world/             CollisionWorld (Octree), TestArena (M0 test floor layout)
  render/            GameRenderer (WebGL2, DPR caps, context loss), QualityPresets,
                     AdaptiveResolution, SceneBuilder (procedural scene)
  ui/                Screens (boot/menu/intro/pause/settings/credits/error), Hud, PerfOverlay
  tests/             Vitest unit tests
  (data/, audio/, persistence/ are added by later milestones, spec §15.1)
e2e/                 Playwright smoke tests
scripts/             zip.mjs (itch ZIP), measure-perf.mjs
public/assets/       bundled local assets (none yet; everything is procedural)
```

`src/sim/` never imports Three.js, the DOM or audio (enforced by a unit test).

## Browser support and known limitations

- Verified: Chromium 158 (Playwright, headless, SwiftShader WebGL). Firefox and Safari not yet
  verified. Real-GPU frame rates not yet measured (see `STATUS.md`).
- No saves yet (persistence is milestone M8 scope per spec §16); there is no Continue button.
- No audio yet.
