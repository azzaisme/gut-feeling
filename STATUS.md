# STATUS

Current milestone: **M0 Foundation** (branch `claude/m0-foundation`). Evidence below is from
commands actually executed on 2026-12-12 in the development container (Linux, Node 22.23.5,
Chromium 158.0.8127.88 headless via Playwright 1.63.0, SwiftShader WebGL — no GPU).

## Milestone overview (spec §17)

| Milestone | Status |
|---|---|
| M0 Foundation | **Implemented and tested** (open items listed below) |
| M1 First playable | Not started |
| M2 Network and expansion | Not started |
| M3 Biological industry | Not started |
| M4 Recovery and immunity | Not started |
| M5 Automation | Not started |
| M6 Full campaign | Not started |
| M7 Presentation | Not started |
| M8 Ship | Not started |

## M0 acceptance criteria (spec §17)

| Criterion | Evidence | Status |
|---|---|---|
| Clean install/build | `rm -rf node_modules dist && npm ci` → 0 vulnerabilities; `npm run typecheck` exit 0; `npm run build` → `dist/index.html` 0.64 kB, CSS 4.89 kB, JS 600.97 kB (153.99 kB gzip) | Pass |
| Pointer lock / release | e2e `menu loads, game starts…` asserts lock held in PLAYING; e2e `losing pointer lock pauses…` exits lock → PAUSED, Resume re-locks | Pass (Chromium) |
| Pause / resume | Same e2e: sim tick count frozen for 1.5 s while paused, advances after Resume; player does not move from keys pressed while paused; blur pauses (e2e `window blur pauses play`) | Pass (Chromium) |
| Test runner executes | `npm test` → 8 files, 58 tests passed; `npm run test:e2e` → 6 passed (29.6 s) | Pass |
| Assets folders | `public/assets/` exists (bundled, relative paths); register in `ASSETS.md` | Pass |

## Requirement matrix (M0 scope)

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 15.1 | Three.js WebGL 2 + TS strict + Vite + Vitest + Playwright, pinned versions, lockfile | `package.json` (exact: three 0.187.0, vite 8.4.2, typescript 7.0.2, vitest 5.1.2, @playwright/test 1.63.0), `package-lock.json`, `tsconfig.json` (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes) | typecheck/build/test runs above | Done |
| 15.1 | Folder separation per §15.1 | `src/app`, `sim`, `player`, `world`, `render`, `ui`, `tests` | `sim/` isolation unit test | Done for M0 (data/audio/persistence come later) |
| 16 | Scripts dev/typecheck/test/test:e2e/build/preview (+zip) | `package.json` scripts | All executed except `dev` interactively (dev server started during development) | Done |
| 16 | Vite `base: './'`, `dist/index.html` at root, relative URLs | `vite.config.ts` | `dist/index.html` references `./assets/...` | Done |
| 16 | ZIP of dist contents at archive root; verify by serving the extracted ZIP over HTTP | `scripts/zip.mjs` → `Gut_Feeling_itch.zip` (4 files, 151.3 KiB) | `unzip -l` shows `index.html` at root; extracted copy `diff -r` identical to `dist/`; served with `python3 -m http.server`, Playwright reached PLAYING with 0 console errors and 0 external requests | Done |
| 7.1 | Fixed step 4 Hz (dt 0.25 s) | `src/sim/FixedClock.ts`, `src/sim/Simulation.ts` | `FixedClock.test.ts` (exact tick counts at 30/60/144 fps), `Simulation.test.ts` (400 ticks = 100 s) | Done |
| 7.1 | ≤ 8 ticks per frame; slow rather than skip; never fast-forward background time | `FixedClock.advance` | `FixedClock.test.ts` (5 s stall → 8 ticks, 3 s dropped, no backlog; 3600 s → 8) | Done |
| 7.1 / 15.3 | Pause on blur, visibility change, pointer-lock loss; accumulator reset on resume | `GameApp.pauseIfPlaying`, `onStateChange('PLAYING')` → `clock.reset()` | e2e pause tests; `FixedClock.test.ts` reset case | Done (visibility path covered by code review only; headless cannot hide a tab) |
| 7.1 | Simulation in plain TS independent of Three/DOM/audio | `src/sim/*` | `Simulation.test.ts` scans imports: only relative `./` imports, no `document/window/rAF/Math.random` | Done |
| 7.1 | Tick order steps 1–6 | `TICK_ORDER` in `Simulation.ts` (commands → maturation → transfers → recipes → ecology → objectives); steps 2–6 are empty stubs in M0 | `Simulation.test.ts` order test | Skeleton done; phase logic is M1+ |
| 15.2 | Seeded PRNG, state persisted, cosmetic randomness separate | `src/sim/Random.ts` (sfc32 + cyrb128), `WorldState.rng`; cosmetic RNG instance in `SceneBuilder` | `Random.test.ts` (determinism, state round-trip, uniformity, bounds); `Simulation.test.ts` serialized-resume reproduces future | Done |
| 15.2 | Command queue applied next tick, validated, structured results, atomic | `src/sim/CommandQueue.ts`, `Simulation.applyCommands` (handler validates then mutates; throw → rejection) | `CommandQueue.test.ts`, `Simulation.test.ts` | Done (no gameplay commands registered until M1) |
| 15.2 | Stable IDs with persisted next ID | `allocateId` in `WorldState.ts` | `Simulation.test.ts` | Done |
| 15.1 | GameApp state machine BOOT→MENU→INTRO→PLAYING↔PAUSED/PANEL; FINALE/RESULTS/SANDBOX | `src/app/StateMachine.ts`, `src/app/GameApp.ts` | `StateMachine.test.ts`; e2e flows | Done; PANEL/FINALE/RESULTS/SANDBOX states exist but no screens use them yet |
| 15.1 | Menu does not leave a previous simulation ticking; sessions clean up | `onStateChange('MENU')` drops the session; teardown disposes renderer, scene, input listeners | e2e: after Main menu, `__gf.sim()` is null | Done |
| 13.1 | Boot screen with real progress, recoverable error + Retry | `Screens` boot/error panels; `GameApp.boot/retry/fatal` | Boot progress observed in e2e runs; error path by code review | Done (no asset loading yet, progress = real boot steps) |
| 13.1 | Main menu: New Game, Settings, Credits; Continue only with a valid save | `Screens.buildMenu` (Continue hidden: no saves exist in M0) | e2e menu test | Done for M0 |
| 13.1 / 2 | Opening: short skippable story, caption, explicit click to enter pointer lock | `Screens.buildIntro` (4 lines incl. spec caption, Next/Skip/Back, enter button), camera sweep (fade-free cut with reduced motion) | e2e uses Skip + enter | Done (story silhouettes art is M7) |
| 13.1 | Pause: Resume, Settings, Main menu (confirm); pointer released | `Screens.buildPause` | e2e pause test incl. confirm | Done (Save/Load arrive with persistence) |
| 13.3 | Pointer-lock denial shows recoverable instruction and retry | `GameApp.enterWorld` → notice on intro/pause | Code review; Chromium granted lock in all runs | Implemented, not exercised by a test |
| 13.3 | Settings persisted separately from saves | `src/app/Settings.ts` (localStorage, validated, write errors surfaced) | `Settings.test.ts`; e2e reload test | Partial: quality, resolution scale, adaptive, sensitivity, invert Y, FOV, camera bob, reduced motion. Missing: volumes, keybind remap, toggle sprint, subtitles, high contrast, colour-blind patterns, UI scale, fullscreen |
| 13.1 | Keyboard-navigable HTML menus, Esc always gives control back | Semantic buttons, autofocus, Esc navigates back; browser Esc exits lock → pause (no double handling) | e2e keyboard test | Done |
| 5 | Capsule controller: walk 5, sprint 8, jump 1.1 m, r 0.35, h 1.7, step 0.3, g 18, slope 45°, ground snap, no tunnelling, pitch ±85°, FOV 75 (65–100) | `src/player/Controller.ts` (1/144 s substeps, ray-probed step-up, average-velocity vertical integration) | `Controller.test.ts`: speeds, jump apex 1.03–1.12 m, steps 0.15/0.30 climb and 0.45 blocks, 25° ramp walkable/55° not, no slide when idle on slope, no airborne frames walking downhill, no tunnelling with 0.5 s frames, pitch clamp, kill-plane respawn | Done |
| 5 | Subtle, toggleable head bob | `GameApp.placePlayerCamera`; setting + reduced motion | Manual only | Done |
| 15.1 / 15.3 | Three Octree/Capsule collision on separate collision proxies | `src/world/CollisionWorld.ts`, `TestArena.ts` | Controller tests run against the real Octree | Done. Note: works around a three r187 Octree bug (root box padded only at min, so triangles on the top boundary vanished — caught by the step test) |
| 15.3 | Input: key state cleared on blur/visibility/lock loss; context menu suppressed only in play; panels don't leak input | `src/player/Input.ts` | e2e: keys pressed while paused don't move the player | Done |
| 15.3 | Resize updates camera and render size | `GameRenderer.resize` | Manual | Done |
| 15.3 | Context loss: pause, notice, restore | `GameRenderer` listeners, `#context-lost` overlay | e2e `WEBGL_lose_context` lose/restore test | Done |
| 15.4 | Quality presets Low/Medium/High with DPR caps 1.0/1.25/1.75 and a pixel budget | `src/render/QualityPresets.ts` | `Rendering.test.ts` | Done |
| 15.4 / DECISIONS | Adaptive resolution to hold ≥ 30 fps, never trading pixels when CPU-bound, logged | `src/render/AdaptiveResolution.ts`, `GameRenderer.sampleFrame` | `Rendering.test.ts`; observed live 1.0 → 0.9 → 0.8 with profile lines logged | Done |
| 15.4 | Debug perf overlay: fps, frame ms, draw calls, tick p95 (dev builds) | `src/ui/PerfOverlay.ts` (dev or `?debug`, F3 toggles) | Screenshots during development | Done |
| 15.4 | No shader compiles during play | `GameRenderer.warm` before menu; fixed light set | e2e asserts program count unchanged menu → play | Done |
| 15.4 | Measured fps/frame timings/tick p95/draw calls on actual hardware | `scripts/measure-perf.mjs` | See below | **Open**: only software-GL numbers so far |
| DECISIONS | itch.io deploy via GitHub Actions on push to `main` + manual dispatch, butler → `ITCH_URL:html5` with `ITCH_KEY` | `.github/workflows/deploy.yml` | Not executed (runs only on `main`; secrets live in GitHub) | Written, unverified |
| DECISIONS | CI on PRs/other branches | `.github/workflows/ci.yml` (typecheck, test, build, zip, e2e) | Run 48982843893: both jobs success | Done |
| DECISIONS | OpenGame quality gate | `opengame.json` (created with `opengame init`, no login) | `opengame check . --build --json` → `ok: true`, 0 findings, 3 files / 606,512 bytes, notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest) | Pass |

## Measured performance (M0)

Software rendering only (SwiftShader on 4 Xeon cores, 1280×720, DPR 1, adaptive pinned off;
details in `docs/PERFORMANCE.md`):

| Tier | Draw calls | Triangles | CPU p95 (frame fn) | Tick p95 | Median frame | Heap |
|---|---|---|---|---|---|---|
| Low | 3 | 19,380 | 2.1 ms | 0.1 ms | 66.7 ms | 10.7 MB |
| Medium | 4 | 35,016 | 2.5 ms | 0.2 ms | 116.7 ms | 9.5 MB |
| High | 4 | 46,248 | 2.8 ms | 0.2 ms | 133.5 ms | 10.7 MB |

Frame times here measure a CPU rasteriser, not a GPU. **The 30 fps floor on an integrated-GPU
laptop has not been verified yet**; run `node scripts/measure-perf.mjs <url> low 10 --headed` on
such a machine and record the result here.

## CI

GitHub Actions run 48982843893 (`CI`, commit 506b853, branch `claude/m0-foundation`): job `check`
(npm ci, typecheck, unit tests, build, zip) **success**; job `e2e` (Playwright smoke tests on the
runner's own Chromium) **success**. <https://github.com/azzaisme/gut-feeling/actions/runs/48982843893>

## Known gaps / not done in M0

- Real-hardware fps measurement (no GPU reachable from the dev container).
- Firefox/Safari not tested; only Chromium.
- Visibility-change pause is implemented but not covered by an automated test (headless tabs
  cannot be hidden); pointer-lock denial message path not exercised by a test.
- Settings subset only (see matrix). No audio, no saves (later milestones).
- `deploy.yml` has not run (it only runs on `main`, which this session must not touch).
- The M0 test arena is a functional test floor, not final art; the Safe Niche replaces it in M1.
