# Performance rules and platform limits

Binding decision (docs/DECISIONS.md): **performance beats visuals**. Hard floor **30 fps** on an
average laptop with an integrated GPU at Low/Medium. Spec §15.4 targets otherwise apply
(60 fps at 1080p Medium on a discrete GPU; fixed tick < 8 ms p95 in the stress scene).

Sources read for this summary (2026-12-12):

- `opengame-performance` skill v1.1.2 (installed in `.agents/skills/opengame-performance`, symlinked
  into `.claude/skills`), with its `references/measuring.md` and `references/webgpu.md`.
- `@opengamehq/cli` 0.13.19 `AGENTS.md`.
- <https://docs.opengame.io/reference/limits> (limits file version `2026-10`),
  <https://opengame.io/for-agents.md>, <https://docs.opengame.io/llms.txt>.

OpenGame is a **quality gate only** for this project. We run `opengame check`; we never run
`opengame deploy`, `publish` or `login`. Releases go to itch.io through GitHub Actions.

## 1. Platform limits we design against

| Limit (OpenGame `2026-10`) | Value | Our budget |
|---|---|---|
| Initial download before first playable frame | 50 MiB (warning) | Spec: < 50 MB, prefer < 25 MB. M0: 151 KiB zipped |
| Time to playable (page load → playable) | 10 s, includes getting past the menu | Menu must be ready in < 3 s on a laptop; no network fetch after boot |
| First frame | 30 s (hard fail at submit) | Boot screen is HTML and paints immediately |
| Median frame rate | 45 fps at 1080p on their test GPU | Our floor is 30 fps on integrated GPUs; aim ≥ 45 at 1080p Medium |
| Peak memory (heap) | 1.2 GiB | Budget 400 MB JS heap; M0 uses ~10 MB |
| Desktop sizes tested | 1920×1080, 1366×768, 2560×1440, 3440×1440, 1024×640, one resize without reload | Layout and pixel budget must handle all; resize handled live |
| Entry point | `index.html` at the root of the output | Vite `base: './'`, `dist/index.html` |
| Files / one file / unpacked | 25,000 / 1 GiB / 5 GiB | Far below |
| Forbidden content | executables/installers, `.psd/.heic/.heif/.jxl`, KTX1 ETC/PVRTC; payments, crypto, account sign-in, ads, tracking | None used |
| Network | game may call only allowed hosts | We make **no** network requests at runtime (spec §15.1) |

## 2. Rules we follow (from `opengame-performance`, applied to this game)

1. **Low variance beats a high average.** Report median, p95, p99, 1 % low and the count of
   frames over 2× median — never an average alone. `scripts/measure-perf.mjs` prints these.
2. **Budgets are tails on frames the engine ran.** We time frames inside the
   `setAnimationLoop` callback and count only presented frames. Budgets (per frame, 1080p Medium):
   - draw calls ≤ 150 in the stress scene (M0: 3–5), shadow casters few and large;
   - main-thread script ≤ 4 ms p95 excluding `render()` submission;
   - simulation tick ≤ 8 ms p95 (spec), checked separately via `tick p95`;
   - JS heap ≤ 400 MB, flat over a 10-minute soak.
3. **Every slow frame has an owner.** The perf overlay splits frame time, CPU time and tick time;
   later milestones add per-system timers (sim, controller, views, UI) before optimising anything.
4. **Timings come from a bare run.** Screenshot/read-back hooks (`__gf.samplePixels`) are for
   function tests only and are never active in a timing run. The debug hook is read-only and only
   exists with `?debug` (or in dev builds).
5. **A verdict needs paired runs on a quiet machine.** A/B runs alternate on the same route with
   the machine load printed beside each result (the script prints `os.loadavg()`).
6. **Every number names the quality it ran at.** The renderer logs a profile line
   (`tier`, `dpr`, `adaptiveScale`, `userScale`, drawing-buffer size) at boot, on every settings
   change and on every adaptive step. Benchmarks pin tier and scale with `?quality=…&adaptive=0`.
7. **State is written only when it changes.** HUD/overlay text uses `setText` (compare first),
   `visible`/counts/uniform writes are guarded, static meshes use `matrixAutoUpdate = false`.
8. **Menus cost what their motion needs.** The menu draws the same small scene as play with a
   slowly orbiting camera; nothing is rebuilt per frame; it holds the play floor.
9. **Pixel ratio is capped by a pixel budget** applied before the first frame:
   `min(devicePixelRatio, preset cap, sqrt(pixelBudget / cssArea)) × adaptiveScale × userScale`.
   Caps: Low 1.0, Medium 1.25, High 1.75 (spec §15.4); budgets 1920×1080, 2560×1440, 3840×2160
   device pixels.
10. **Nothing compiles during play.** The light set (one hemisphere + one directional) is created
    at boot and never changes; `renderer.compile()` + one render warm every program before the
    menu appears. The e2e smoke test asserts the program count after play equals the count at
    the menu. A quality change that toggles shadows recompiles in the settings screen, not in play.
11. **Draw calls scale with materials, not objects.** Static structure is merged per material,
    repeated scenery is instanced (villi: one `InstancedMesh`), motes are one `Points` draw.
12. **Quality steps down the world first.** Adaptive resolution lowers render scale in 0.1 steps
    (floor 0.5) after 3 agreeing slow 1 s windows, climbs by 0.05 only after 8 fast windows and a
    15 s dwell, ignores stalls > 250 ms, and **does not trade pixels when the CPU is the bottleneck**
    (CPU median > 75 % of the frame budget). HTML UI and HUD stay at native resolution. Quality
    tiers drop shadows and decoration density, never simulation, collision or input.
13. **Nothing allocates per frame** in our code (scratch vectors in the controller and app loop).
    Known exception: three's `Octree.capsuleIntersect` allocates a small array per call; revisit
    if allocation profiling shows GC sawtooth.
14. **Memory stays flat.** GPU resources are disposed on teardown/retry; repeated New Game cycles
    must not grow the heap (checked from M8 soak tests).
15. **Play downloads nothing.** Everything ships in the bundle; no CDN, fonts or runtime fetches.

Not applicable / deferred: WebGPU-specific rules (we use WebGL 2 only), the landing pacer
(`fenceSync`-based frame holding — evaluate in M7 if recording/streaming lag is reported),
KTX2 texture rules (no image textures yet), GPU timestamp queries (add with
`EXT_disjoint_timer_query_webgl2` when GPU-bound passes appear).

## 3. Measurement protocol

```bash
npm run build && npm run preview          # terminal 1
node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10   # terminal 2
node scripts/measure-perf.mjs http://127.0.0.1:4173/ low 10 --headed   # real GPU, visible window
```

The script boots the production build with the read-only debug hook, enters play, walks forward
for a 3 s warm-up, then records every presented frame for N seconds and prints frame-time tails,
CPU p95, tick p95, draw calls, triangles, programs, heap and the renderer profile line.

In the cloud container used for development WebGL runs on **SwiftShader (CPU rasteriser)**, so
frame times there prove function only, never cost. Real FPS must be recorded on target hardware
(integrated-GPU laptop, Low and Medium) and added to `STATUS.md` with the machine description.

## 4. M0 measurements (2026-12-12)

Environment: Linux container, Intel Xeon @ 2.30 GHz ×4, no GPU, Chromium 158.0.8127.88 headless,
WebGL renderer `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))`, 1280×720, DPR 1,
adaptive resolution pinned off, walking forward through the M0 test arena.

| Tier | Draw calls | Triangles | Programs | CPU p95 (our frame fn) | Tick p95 | Median frame | 1 % low | Heap |
|---|---|---|---|---|---|---|---|---|
| Low | 3 | 19,380 | 4 | 2.1 ms | 0.1 ms | 66.7 ms* | 1.5 fps* | 10.7 MB |
| Medium | 4 | 35,016 | 5 | 2.5 ms | 0.2 ms | 116.7 ms* | 0.9 fps* | 9.5 MB |
| High | 4 | 46,248 | 5 | 2.8 ms | 0.2 ms | 133.5 ms* | 1.2 fps* | 10.7 MB |

\* Frame times are dominated by software rasterisation of 1280×720 on 4 shared CPU cores; they
are **not** representative of any GPU. What these numbers do show: our main-thread cost is
~2–3 ms p95, the (M0 skeleton) tick is ≤ 0.2 ms p95, and the scene is 3–5 draw calls. Adaptive
resolution was observed stepping 1.0 → 0.9 → 0.8 under this load and logging each step.

**Not yet measured:** frame rate on a real integrated-GPU laptop (no such hardware is reachable
from the development container). This is an open item in `STATUS.md`.

## 5. M1 measurements (2026-12-12)

Same container (Intel Xeon @ 2.10 GHz ×4, no GPU, SwiftShader). Stress-ish case: Stage 1 reference
factory plus 40 player structures grown through real commands (`--stress=40`, e2e build):
50 structures incl. sockets, 38 membrane links, packets flowing. 1280×720, DPR 1, adaptive off.

| Tier | Draw calls | Triangles | Programs | CPU p95 (frame fn incl. render submit) | Tick p95 (browser) | Median frame* | Heap |
|---|---|---|---|---|---|---|---|
| Low | 34 | 132,652 | 19 | 6.7 ms | 2.9 ms | 150 ms* | 22.0 MB |
| Medium | 34 | 142,156 | 19 | 7.9 ms | 2.0 ms | 183 ms* | 29.8 MB |

Headless tick (Vitest `TickPerf.test.ts`, same layout, no rendering): p50 0.20 ms, p95 0.43 ms,
p99 0.90 ms. \* Software rasteriser frame times, not GPU numbers.

How M1 keeps the frame cheap:

- **Draw calls by type, not by count:** one InstancedMesh per machine model (body + optional sac),
  shared ones for port buds/collars, colony bacteria, vacuole fills, contact shadows and status
  icons; all links are one merged tube mesh rebuilt only when the link set changes; packets are one
  InstancedMesh whose matrices are written directly (no allocation).
- **Simulation-rate updates:** instance matrices/colours/`aAnim` attributes are rewritten at 4 Hz
  from canonical state; per frame only germinating instances, packets and motes move. Breathing,
  peristalsis and blocked/dormant patterns run in the vertex/fragment shader from one time uniform.
- **No realtime shadows** at any tier (binding decision); soft contact-shadow decals instead.
- **No compiles during play:** every material (machines, sacs, membranes, packets, ghosts, icons,
  highlights) is made drawable once and compiled in the boot warm-up; e2e asserts the program
  count at play equals the menu.
- HUD text is written compare-first at ~8 Hz; panels pause the simulation.

## 6. M2 measurements (2026-12-12)

Same container (Intel Xeon @ 2.30 GHz ×4, no GPU, SwiftShader). Both regions populated: the Stage
1 + Stage 2 reference campaign (real commands), then 55 Stage 1–2 structures grown on every pad of
both regions and chained by links (`--stress=55 --campaign`): **77 structures (41 niche, 36 villus),
47 links**. 1280×720, DPR 1, adaptive off.

| Viewpoint | Tier | Draw calls | Triangles | Programs | CPU p95 | Tick p95 (browser) | Median frame* | Heap |
|---|---|---|---|---|---|---|---|---|
| Villus factory (niche culled) | Low | 48 | 214,836 | 21 | 6.5 ms | 1.3 ms | 200 ms* | 42.6 MB |
| Villus factory (niche culled) | Medium | 48 | 230,844 | 21 | 8.9 ms | 1.2 ms | 200 ms* | 40.1 MB |
| Niche → corridor (both drawn) | Low | 53 | 230,144 | 21 | 6.7 ms | 1.5 ms | 83 ms* | 42.6 MB |
| Niche → corridor (both drawn) | Medium | 53 | 247,508 | 21 | 11.9 ms | 3.2 ms | 167 ms* | 40.1 MB |

Headless tick (Vitest, 75 structures / 45 links across both regions): p50 0.254 ms, p95 0.389 ms,
p99 0.577 ms. \* Software-rasteriser frame times, not GPU numbers.

What M2 added to keep the frame cheap:

- **Region visibility culling:** each region’s scenery is one group; a region is drawn only when
  unlocked and the camera is inside it or can see it through the corridor portal (frustum test
  against a sphere at the corridor). The perf script reports which regions were drawn.
- **Instanced LOD for repeated scenery:** the giant villus forest is two InstancedMeshes (near 264 /
  far 70 triangles per villus), re-partitioned only when the camera moves more than 2 m; decorative
  density follows the tier (`detail`).
- **No new shader programs:** the villus hall reuses the tissue, pad, ring, membrane, beam, mote and
  villus-sway programs of the niche (uniforms differ per material, programs are shared); 21 programs
  at the menu and in play.
- **Triangle trims after measuring:** colony bacteria (112 → 60 triangles; count per colony scaled
  by tier) and port buds/collars (−35 %) — ~13–15 % fewer triangles in the populated scene.

## 7. M3 measurements (2026-12-12)

Three regions populated: 120 structures (niche 41, villus 37, basin 42), 81 links, after the
Stage 1–3 reference campaign (`measure-perf.mjs … --stress=75 --campaign3 --view=basin|basin-gate`,
SwiftShader, 1280×720, DPR 1, adaptive off). Full table in `STATUS.md`.

| Viewpoint | Draw calls | Triangles (Low / Medium) | Programs | Machines instanced |
|---|---|---|---|---|
| Basin factory (niche + villus culled) | 56 | 147k / 152k | 23 | 42 of 120 |
| Villus looking into the basin (both drawn) | 67 | 274k / 295k | 23 | 79 of 120 |

Headless tick p95 with 121 structures: 0.735 ms (budget 8 ms).

What M3 added to keep the frame cheap:
- Machine instances, ports, bacteria, icons, shadows and link packets are region-culled with the
  same visible-region set as the scenery (the M2 gap). The set changes only at portal crossings, so
  instance buffers are rebuilt at simulation rate, never per frame.
- Portals count only within 40 m: a distant corridor is a fogged slit, not worth its region
  (−11 draws, −100k triangles from the basin’s east pad).
- The basin reuses existing programs (tissue, sway, additive, points, transparent standard) and adds
  only the aperture batch + basin column batches, all compiled in the boot warm-up (21 → 23 programs,
  constant during play — asserted by e2e).
- The peristaltic squeeze is a uniform-gated vertex branch in the shared tissue program; bubbles are a
  CPU loop over ≤ 360 points scaled by tier.


## 8. M4 measurements (2026-12-12)

Stress scene per spec §15.4 (`node scripts/measure-perf.mjs http://127.0.0.1:4173/ <tier> 10 --stress=80 --campaign4 --view=<v>`,
e2e build): Stage 1–4 reference campaign (real commands), 80 extra structures through real commands on
the pads of all four regions — **153 structures (niche 35, villus 35, basin 41, distal 42), 105 links**
— then the perf fixture `pathogenStress(12)` seeds patches to **12** and sends **two immune orders**
(distal + basin, both still suppressing at the end of the window). 1280×720, DPR 1, adaptive off,
SwiftShader on 4 Xeon cores (function only — frame intervals say nothing about GPU cost).

| Viewpoint | Tier | Draw calls | Triangles | Programs | CPU p95 | Tick p95 (browser) | Heap |
|---|---|---|---|---|---|---|---|
| Distal factory (basin culled) | Low | 84 | 177,774 | 30 | 7.3 ms | 2.3 ms | 57.5 MB |
| Distal factory (basin culled) | Medium | 84 | 180,570 | 30 | 8.6 ms | 2.2 ms | 54.2 MB |
| Basin looking down the south corridor (basin + distal drawn) | Low | 93 | 312,216 | 30 | 11.6 ms | 2.6 ms | 51.0 MB |
| Basin looking down the south corridor (basin + distal drawn) | Medium | 93 | 321,216 | 30 | 7.2 ms | 2.4 ms | 57.5 MB |

Headless tick (Vitest `TickPerf` M4 case: 173 structures, 109 links, ≥ 12 patches, two orders on
1173/1200 ticks): p50 1.37 ms, **p95 2.22 ms**, p99 2.42 ms (budget 8 ms).

Draw budget (bookmarks above): ≤ 100 draws at the two M4 bookmarks, well under the ~150-draw
main-thread budget the skill cites; triangles ≤ 330k. What M4 added and how it stays bounded:
- The distal hall is ~9 draws (merged tissue, healthy overlay, pads, arch sheet, pulse beads, additive
  fx, flora, motes, drain particles); the Waste Outlet is part of the same merged meshes.
- Pathogens/immunity are ≤ 9 instanced batches (3 silhouettes, halos, coats, films, defence halos,
  cells, pulses), each hidden when empty, region-culled, rebuilt at sim rate and animated per frame.
- Every new material reuses an existing shader family; the 7 new programs (23 → 30) are compiled in
  the boot warm-up (`primeForWarmup`) and e2e asserts the count is unchanged after a distal visit with
  orders, halos and cells on screen.
- Region culling gained the basin↔distal portal (40 m range like the others).
**Not measured:** real integrated-GPU frame rate (no GPU in the container).

## 9. M5 measurements (2026-12-12)

Stress scene at the full spec §15.4 scale (`node scripts/measure-perf.mjs http://127.0.0.1:4173/ medium 10 --stress=150 --campaign5 --links=250 --view=<v>`,
e2e build): Stage 1–5 reference campaign (real commands: vaults, mixer, two regulators), stress
structures through real commands on every pad, then the dense-link fixture (`densify`: small relays in
the gaps and real water links between free compatible ports ≤ 17 m apart) → **281 structures (niche 74,
villus 70, basin 80, distal 57 incl. fixed sockets), 247 links**, then `pathogenStress(12)` → **12
patches, two immune orders** (both suppressing at the end). 1280×720, DPR 1, adaptive off, SwiftShader on
4 Xeon cores (function only).

| Viewpoint | Draw calls | Triangles | Programs | CPU p95 | Tick p95 (browser) | Heap | Machines drawn | Membrane meshes drawn |
|---|---|---|---|---|---|---|---|---|
| Distal factory | 94 | 189,618 | 31 | 26.4 ms | 7.9 ms | 57.5 MB | 57 | 1 / 4 |
| Niche automation cluster | 74 | 201,598 | 31 | 18.0 ms | 5.3 ms | 57.5 MB | 74 | 1 / 4 |
| Basin factory | 83 | 214,336 | 31 | 37.8 ms | 8.9 ms | 57.5 MB | 80 | 1 / 4 |

Headless tick (Vitest `TickPerf` M5 case — the budget measurement: 259 structures, 250 links, 10
regulated valves, ≥ 12 patches, two orders on 1174/1200 ticks): p50 2.84 ms, **p95 3.93 ms**, p99
4.64 ms (budget 8 ms). In the same session the unmodified M4 commit measured p95 3.37 ms for its M4
case (vs 2.22 ms during M4), i.e. the container was ~1.5× slower; the browser tick and CPU columns are
wall-clock inside 200–900 ms software-rasterised frames on the same cores and overstate both.

What M5 changed to keep the frame bounded:
- **Links: one merged membrane mesh per region** (was one mesh for the whole world, always drawn and
  never frustum-culled). Each region mesh has a bounding sphere for frustum culling and follows region
  culling; only a region whose link set changed is rebuilt; tube segments scale with length (8–24), so
  short links cost a third of the vertices. Same material/program as before. At every bookmark 1 of 4
  membrane meshes is drawn.
- Sim hot paths found while scaling: transport status no longer scans every link per machine (one
  outflow map per tick), valve threshold evaluation no longer scans every link per valve.
- New Stage 5 models are 4 more instanced body/sac batches (drawn only when present); live fills,
  orbs, signals and the forecast indicator reuse the existing shared fill batch (no new draw).
- Dotted neural lines (diagnostics only): one `LineSegments` with a fixed 64-segment buffer, hidden
  unless Tab is open. It is the only new program (30 → 31), compiled in the boot warm-up; e2e asserts
  the program count after a full regulator session equals the count at play start.
- The final-test console crown is one additive mesh in the distal group, visible only once the
  console is awake.
**Not measured:** real integrated-GPU frame rate (no GPU in the container).

## 10. M6 measurements (2026-12-12)

The final test, results, ending and sandbox add no steady per-frame cost to play:
- **Final-test HUD**: one more HUD panel, refreshed inside the existing ~8 Hz HUD update; every DOM
  write is compare-first (the four readiness rows are rebuilt only when their text changes).
- **Simulation**: phase modifiers are derived from `finale.elapsed` every tick (never stored); the
  30 s evaluation window is a fixed 120-sample ring. Headless tick during the whole test on the
  reference factory (Vitest `TickPerf` M6 case: 91 structures incl. sockets, 107 links, 1559 ticks):
  p50 0.445 ms, **p95 0.571 ms** (budget 8 ms). Same session: M5 stress case p95 2.02 ms.
- **Checkpoint / SaveCodec**: the reference factory's state encodes to 114 KiB in 0.8 ms;
  decode + full validation 4.7 ms. The checkpoint is encoded once, when Begin commits (not per frame).
- **Ending tour**: one sphere mesh (shared geometry/material, warmed at boot with every other program,
  so the tour compiles nothing — e2e asserts the program count after the ending equals the count when
  the test began) and a tone-mapping exposure ramp (uniform only). Region culling keeps working: the
  camera stays in the colony's region. SwiftShader (High, 1280×720 @2×): 61–68 draw calls, 32
  programs, heap 37.8 MB (perf overlay visible in `docs/screenshots/m6-*.png`).
- The menu → Continue path rebuilds views and collision from the decoded state (no serialized meshes).

**Not measured:** real integrated-GPU frame rate (no GPU in the container).

## 11. M7 measurements (2026-12-12)

Same stress scene as §9 (`node scripts/measure-perf.mjs <url> <tier> 10 --stress=150 --campaign5 --links=250 --view=<v>`,
e2e build): 281 structures, 247 links, 12 patches, two immune orders suppressing. The M6 commit
(`75421d5`) was rebuilt and measured **in the same session** (served on another port) so the
container's load is comparable. 1280×720, DPR 1, adaptive off, SwiftShader on 4 Xeon cores (function
only — real integrated-GPU numbers still need hardware). Audio was running in M7 (the perf script
clicks New Game, which unlocks the AudioContext).

| Tier · view | Build | Draw calls | Triangles | Programs | CPU p95 | Tick p95 | Frame median / p95 | Heap |
|---|---|---|---|---|---|---|---|---|
| Low · distal | M6 | 94 | 186,418 | 32 | 15.6 ms | 5.4 ms | 150 / 350 ms | 57.5 MB |
| Low · distal | **M7** | **94** | 185,182 | 35 | 16.1 ms | 7.4 ms | 150 / 250 ms | 45.2 MB |
| Low · niche | M6 | 74 | 191,734 | 32 | 13.5 ms | 5.5 ms | 167 / 567 ms | 57.5 MB |
| Low · niche | **M7** | **74** | 190,102 | 35 | 16.3 ms | 2.9 ms | 200 / 933 ms | 48.1 MB |
| Medium · distal | M6 | 94 | 189,540 | 32 | 15.2 ms | 4.0 ms | 133 / 333 ms | 51.0 MB |
| Medium · distal | M7 with bloom (cut) | 96 | 186,284 | 35 | 25.3 ms | 6.0 ms | 250 / 383 ms | 45.2 MB |
| Medium · distal | **M7 final** | **94** | 187,042 | 35 | 14.2 ms | 3.8 ms | 183 / 333 ms | 64.8 MB |
| Medium · niche | M6 | 74 | 201,598 | 32 | 11.7 ms | 4.5 ms | 217 / 367 ms | 61.0 MB |
| Medium · niche | M7 with bloom (cut) | 78 | 199,590 | 35 | 26.4 ms | 4.8 ms | 283 / 533 ms | 51.0 MB |
| Medium · niche | **M7 final** | **74** | 199,582 | 35 | 11.0 ms | 4.5 ms | 217 / 467 ms | 48.1 MB |

Reading: draw calls are **unchanged on Low and Medium** (0 % vs the ≤ 10 % budget); triangles
within 1 %. Programs 32 → 35: the three bloom post programs, compiled in the boot warm-up on every
tier (e2e asserts that no program compiles during play). Frame-time tails in SwiftShader swing by
±50 % between identical runs (see the Low rows, where nothing render-side changed), so they are not
a regression signal; CPU p95 and tick p95 are within that noise.

**Cut after measuring:** the soft bloom was first enabled on Medium. On Medium it added 2–4 draw
calls (+2–5 %, inside budget) but roughly doubled software-rendered frame time and CPU p95 (the
full-resolution scene target plus composite). Performance beats visuals (docs/DECISIONS.md), so
bloom is now **High only**; the Medium path renders straight to the canvas exactly as in M6.

What M7 adds per frame and why it stays cheap:
- **Bloom (High only)**: scene into one RGBA8 target flagged like an XR target so the scene's
  materials keep tone mapping + sRGB output (identical program keys on every tier — switching
  Low ↔ High compiles nothing); bright pass, two blur passes at ¼ resolution and a composite: +4 draws.
- **Shader additions** (same programs, uniform-driven): tissue heal roots (6 seeds, one distance each),
  a world-pulse ring (one distance, branch skipped when strength is 0), a cubic rim term on tissue
  and machines, empty-link dashes and optional colour-blind stripes on membranes.
- **Foliage density follows healing**: instance counts only (no new meshes).
- **Demolition shrink**: reuses the machine's own instance batch (no new draw).
- **Menu microbe**: two tiny meshes on existing MeshBasic programs, visible in the menu only.
- **Audio**: all PCM is rendered once (≈ 240 ms of work, spread over menu frames one cue at a time,
  so neither boot nor play hitches); a one-shot is one BufferSource + Gain (+ an equal-power
  Panner when positioned); ≤ 24 voices globally, per-cue caps and minimum gaps; four pooled machine
  emitters re-assigned at 4 Hz; the score is a few short oscillators per bar; gain automation is
  scheduled only when a target changes; mute suspends the AudioContext (zero audio-thread work).
  The simulation never reads audio (the observer diffs a small snapshot at sim rate).

Bundle: JS 1,113.96 kB (312.76 kB gzip), +49 kB over M6 (audio synthesis, music, settings/keybinds,
post FX). ZIP 308.3 KiB.

**Not measured:** real integrated-GPU frame rate (no GPU in the container); High tier with bloom on
real hardware.

## 12. M8 measurements (2026-12-12)

Environment: container, Intel Xeon ×4, Chromium 158 headless, **SwiftShader** (no GPU) — frame times
show relative cost only; **real integrated-GPU frame rates remain unmeasured**.

**10-minute stress soak** (`node scripts/soak.mjs http://127.0.0.1:4173/ low 600`, e2e build, Low,
1280×720): Stage 1–5 reference campaign, stress layout + densify → 281 structures, 247 links,
12 patches, 2 immune orders; real-time play across five viewpoints in all four regions; a Save →
Load cycle every 2 min.

| Measure | Result |
|---|---|
| Console errors | 0 |
| Tick p95 (rolling, all regions simulated) | 4.1–7.6 ms (budget 8 ms) |
| Draw calls | 72–102 by viewpoint (M7 stress: 74–94) |
| Programs | 35 throughout (no compile during play or after loads) |
| Geometries / textures | 100 → 119 / 8 → 10 during the first tour of viewpoints, then flat |
| JS heap after GC | 55.2–56.7 MB from the first load on (no trend) |
| Save / load | 4/4 exact; 3.3–4.9 s per cycle through the UI incl. a 1.1 s pointer-lock wait |

**Repeated new game / load** (`e2e/m8-memory.spec.ts`, 10 cycles of New Game → 30 sim s → Main menu
→ Continue → Main menu, forced GC): geometries 90, textures 7, programs 35 in every cycle; heap
49.0 → 49.9 MB (plateau).

**Save cost**: a Stage 5 factory encodes to ~115 KiB; a stress-scene save (281 structures) writes,
reads back and validates within the cycle times above. Autosave encodes synchronously at a tick
boundary (SaveCodec: 0.8 ms encode / 4.7 ms decode+validate for the reference Stage 5 state, M6).

**Bundle**: JS 1,138.97 kB (321.04 kB gzip, +25 kB over M7 for persistence + slot UI), CSS 21.21 kB;
ZIP 316.5 KiB.

## 13. M9 art pass measurements (2026-12-13)

Same stress scene as §11 (`node scripts/measure-perf.mjs <url> <tier> 10 --stress=150 --campaign5 --links=250 --view=<v>`,
e2e build): 281 structures, 247 links, 12 patches, two immune orders. The pre-M9 commit (`e2a9831`, M8) was
built and served on another port **in the same session**, so both builds ran on the same container.
1280×720, DPR 1, adaptive off, **SwiftShader on 4 Xeon cores** — frame times are function-only evidence;
real integrated-GPU frame rates remain unmeasured (no GPU in the container).

| Tier · view | Build | Draw calls | Triangles | Programs | CPU p95 | Tick p95 | Frame median / p95 | Heap |
|---|---|---|---|---|---|---|---|---|
| Low · basin | M8 | 85 | 209,308 | 35 | 18.6 ms | 6.4 ms | 150 / 333 ms | 48.1 MB |
| Low · basin | **M9** | **87 (+2.4 %)** | 221,314 (+5.7 %) | 36 | 14.1 ms | 3.7 ms | 167 / 433 ms | 54.2 MB |
| Low · distal | M8 | 94 | 184,858 | 35 | 14.6 ms | 5.4 ms | 150 / 633 ms | 48.1 MB |
| Low · distal | **M9** | **92 (−2.1 %)** | 197,702 (+7.0 %) | 36 | 18.8 ms | 5.4 ms | 150 / 350 ms | 54.2 MB |
| Low · niche | M8 | 74 | 190,102 | 35 | 11.8 ms | 5.3 ms | 167 / 650 ms | 45.2 MB |
| Low · niche | **M9** | **76 (+2.7 %)** | 203,998 (+7.3 %) | 36 | see A/B below | | | |
| Medium · basin | M8 | 83 | 214,336 | 35 | 10.6 ms | 4.4 ms | 150 / 317 ms | 64.8 MB |
| Medium · basin | **M9** | **87 (+4.8 %)** | 228,322 (+6.5 %) | 36 | 19.3 ms | 4.5 ms | 167 / 267 ms | 68.9 MB |
| Medium · distal | M8 | 94 | 187,042 | 35 | 18.9 ms | 4.3 ms | 200 / 1200 ms | 61.0 MB |
| Medium · distal | **M9** | **94 (0 %)** | 202,758 (+8.4 %) | 36 | 26.3 ms | 7.1 ms | 167 / 400 ms | 68.9 MB |
| Medium · niche | M8 | 74 | 199,582 | 35 | 12.5 ms | 6.3 ms | 183 / 433 ms | 64.8 MB |
| Medium · niche | **M9** | **76 (+2.7 %)** | 215,890 (+8.2 %) | 36 | 13.2 ms | 3.4 ms | 250 / 850 ms | 42.6 MB |

Budgets from the brief: draw calls ≤ +10 % (worst M9: +4.8 %), triangles ≤ +20 % (worst: +8.4 %),
programs only by what boot compiles (35 → 36: the shared microbe-face program, warmed before the menu;
the e2e "no compile during play" checks still hold). One Low · niche run in the batch was disturbed by a
typecheck running alongside, so that view was re-measured as **three alternating A/B pairs** on a quiet container:

| Pair | M8 median / p95 / CPU p95 | M9 median / p95 / CPU p95 |
|---|---|---|
| 1 | 150 / 217 / 8.4 ms | 183 / 400 / 11.4 ms |
| 2 | 200 / 1050 / 13.8 ms | 183 / 1033 / 23.3 ms |
| 3 | 200 / 483 / 13.6 ms | 383 / 733 / 16.6 ms |

Reading: the software-rasterised medians overlap (M8 150–200 ms, M9 183–383 ms with one outlier); CPU p95 is
a few ms higher in all three M9 runs, inside the ±50 % SwiftShader noise noted in §11 but recorded here as a
possible small cost (more transparent fragment work is drawn on the CPU rasteriser). It needs a real
integrated-GPU run to settle; nothing in M9 adds per-frame JavaScript beyond a uniform write.

What the art pass costs and why it stays cheap:
- **Glass machine shells**: same instanced sac batches as M8 (one draw per model type), new program body only:
  fresnel rim, a fixed-direction glint, and a liquid level/colour from a per-instance `aFill` attribute written
  at 4 Hz from real buffers. No transmission, refraction targets or extra passes. Bubbles are computed only
  below the liquid line. Three small fittings (relief outlet, distributor, splitter) deliberately have **no**
  glass batch so draws stay within budget (an earlier variant with glass on distributor/splitter measured
  Medium · basin at +9.6 % draws and was cut).
- **Lattice**: real geometry (thin tube arches and root legs merged into each body); per-model triangle totals
  went 49.7 k → 55.4 k across all 31 models (unit test caps the total).
- **Microbe faces**: drawn in the fragment shader from the view-space offset to the instance centre — no face
  meshes or textures; bacteria keep the M8 60-triangle geometry. Colony bacteria and white blood cells share the
  one new program.
- **Ground scatter**: per region two InstancedMeshes (moss tufts with glowing bulb sprouts ≈ 230 triangles,
  crystal clusters ≈ 50) on the existing machine-body program; count scales with the quality tier's detail and
  the region's healing; hidden with its region.
- **Streams**: flat ribbons merged into each region's tissue mesh (zero draws), marked by a negative `aGlow`
  and shaded by the tissue program.
- **Links**: same merged tube per region; the bead chain is a shader band, packets unchanged in number.
- **Lighting**: the fixed light set is unchanged (intensities/colours only); fog colour and tone-mapping
  exposure ease per region as uniforms (exposure is left to the ending tour while it runs). Bloom stays High-only.

## 14. M10 art fidelity measurements (2026-12-13)

Owner decision (DECISIONS.md, 2026-12-13): art fidelity first; the M7/M9 draw-call/triangle budgets are
suspended for **High**. Recorded here for later tuning. Same stress scene and script as §11/§13
(`node scripts/measure-perf.mjs http://127.0.0.1:4173/ <tier> 10 --stress=150 --campaign5 --links=250 --view=<v>`,
e2e build): 281 structures, 247 links. 1280×720, DPR 1, adaptive off, **SwiftShader on 4 Xeon cores, no GPU** —
frame times prove function only; real integrated-GPU frame rates remain unmeasured.

| Tier · view | Draw calls | Triangles | Programs | CPU p95 | Tick p95 | Frame median / p95 | Heap |
|---|---|---|---|---|---|---|---|
| Low · basin | 89 | 289,655 | 38 | 18.5 ms | 3.9 ms | 200 / 1150 ms | 73.1 MB |
| Medium · basin | 88 | 367,207 | 38 | 18.8 ms | 3.7 ms | 217 / 1267 ms | 68.9 MB |
| High · basin | 92 | 434,201 | 38 | 36.3 ms | 6.0 ms | 317 / 1083 ms | 64.8 MB |
| Low · distal | 99 | 283,965 | 38 | 16.2 ms | 5.1 ms | 333 / 1183 ms | 64.8 MB |
| Medium · distal | 102 | 342,737 | 38 | 8.8 ms | 3.3 ms | 183 / 467 ms | 64.8 MB |
| High · distal | 106 | 420,755 | 38 | 14.3 ms | 3.1 ms | 300 / 1133 ms | 68.9 MB |

Against §13 (M9, an earlier session — not a same-session A/B): Low · basin draws 87 → 89, triangles 221 k → 290 k
(+31 %); Medium · basin 228 k → 367 k; Low · distal draws 92 → 99, triangles 198 k → 284 k. Programs 36 → 38, all
compiled in the boot warm-up (e2e "no compile during play" checks and `m8-memory` prog 38 flat over 10 cycles).
SwiftShader medians overlap M9's range (150–383 ms); High's CPU p95 in the basin is the highest sample.

Where the cost is and how the tiers keep it down (levers for later tuning):
- **Coral villi** (`src/render/Cavern.ts`): ~900–1,000 instanced villi per hall (wall layer, floor band, alcoves),
  two LODs on the shared villus-sway program, +2 draws per drawn hall. Count × quality detail (Low 0.4, Medium 0.7,
  High 1); near-LOD radius by tier (Low 7 m, Medium 14 m, High 22 m) so Low draws almost all with the ~100-triangle
  capsule. Main triangle source; first thing to trim if Low/Medium need it (density or LOD radius).
- **Alcove tunnels, mounds, vessels, chamber lattice**: merged into each hall's tissue mesh — zero extra draws,
  ~10–20 k triangles per hall.
- **Haze cards + shafts**: one additive draw per hall. **Floating bubbles/spores**: one Points draw per hall on
  Medium/High, hidden on Low (CPU loop of ≤ 260 points only while the hall is drawn).
- **Glass landmarks** (basin chamber, distal arch tube + lattice): instanced ×1 on the existing machine glass/body
  programs (+1 draw basin, +2 distal).
- **Microbes**: smoother blob (60 → 180 triangles) but half as many per colony.
- **Tissue shader**: value-noise mottling, vessel ridges and wet-floor terms add fragment ALU on every tier (no
  branches by tier); the biggest per-pixel addition of M10.
- **Post**: High-only (unchanged policy): bloom intensity 0.32 → 0.55, lower threshold, plus a grade (saturation,
  warm lift, vignette) in the existing composite pass — no extra passes. Medium still has no bloom (M7 measured it
  doubling software frame time); a cheap Medium bloom was not added.

## 15. M11 art pass 3 measurements (2026-12-13)

Same stress scene, script and container as §14 (`node scripts/measure-perf.mjs http://127.0.0.1:4173/ <tier> 10
--stress=150 --campaign5 --links=250 --view=<v>`, e2e build, 281 structures, 247 links, 1280×720, DPR 1, adaptive
off, **SwiftShader on 4 Xeon cores, no GPU** — frame times prove function only; real integrated-GPU frame rates
remain unmeasured). DECISIONS.md (2026-12-13): High budgets suspended; Low must stay reasonably cheap.

Final M11 build (art changes + item 6: Medium eighth-res bloom, High depth haze, held link tool):

| Tier · view | Draw calls | Triangles | Programs | CPU p95 | Tick p95 | Frame median / p95 | Heap |
|---|---|---|---|---|---|---|---|
| Low · basin | 94 | 344,639 | 38 | 15.6 ms | 4.0 ms | 233 / 633 ms | 64.8 MB |
| Medium · basin | 102 | 476,117 | 38 | 28.1 ms | 7.5 ms | 383 / 617 ms | 87.5 MB |
| High · basin | 105 | 580,747 | 38 | 27.3 ms | 6.0 ms | 417 / 567 ms | 64.8 MB |
| Low · distal | 105 | 334,235 | 38 | 22.4 ms | 6.0 ms | 267 / 533 ms | 87.5 MB |
| Medium · distal | 113 | 425,951 | 38 | 27.8 ms | 6.3 ms | 367 / 550 ms | 64.8 MB |
| High · distal | 116 | 546,665 | 38 | 27.2 ms | 4.1 ms | 400 / 550 ms | 68.9 MB |

Intermediate M11 run (same session, before item 6 — art only): Low 91/102 draws, 341 k/332 k tris; Medium 93/106,
473 k/425 k; High 99/110, 581 k/545 k; medians 233–433 ms. So item 6 costs: the held tool +2 draws (~1 k tris) on
every tier; the Medium bloom +4 post draws and, on SwiftShader, median 267 → 383 ms (basin) / 283 → 367 ms
(distal) — the same "full-screen copy" cost M7 measured (on a GPU this is one RGBA8 target + a 1/8-res chain);
the High depth haze +3 quarter-res passes (High medians within noise of the art-only run). If Medium must be
cheaper on real laptops, `QUALITY_PRESETS.medium.bloom = false` restores M10 exactly (no programs change).

Against §14 (M10, different session): triangles Low +19 % (basin 290 k → 345 k, distal 284 k → 334 k), Medium
+30 %/+24 %, High +34 %/+30 %. **Programs stay 38** — every M11 look is a branch of an existing program (organic
frames = `aGlow ≥ 2` in the machine body program; floor pools = the tissue stream branch; villi segments in the
villus program; link near-fade in the membrane program; the held tool uses the machine body + glass programs;
depth haze/Medium bloom reuse the three post programs, compiled in the boot warm-up on every tier). `m8-memory`
e2e: prog 38 flat.

Where the new cost is and the levers:
- **Organic filigree frames** (fermenter, beacon, mucus gland froth, vacuole/vault cradles, vent flutes; basin
  chamber frame +1 draw; distal arch lattice rebuilt as staggered cells): vertex cost on every tier (models are
  shared). Model triangle ceiling raised in `ArtPass.test.ts` (hero frame models < 8,000, others < 5,000, total
  < 72,000). Lever: fewer cage rows / strut segments per tier.
- **Mid-ground floor dressing** (`Scatter.ts` floor layers: moss carpets, bulb sprouts, mushrooms, pebble cells +
  extra tufts/crystals): +4 instanced draws per drawn hall on Medium/High; Low keeps only the moss carpets (+1)
  at 0.4 density; all counts follow healing. Floor pools are merged into the tissue mesh (0 draws).
- **Villi**: near LOD 6 → 14 height segments (segment ridges displaced in the vertex shader); far LOD unchanged.
- **Post**: Medium bloom (eighth-res chain, 0.75 strength); High bloom (quarter-res) + depth haze (depth texture on
  the existing scene target, quarter-res whole-scene blur mixed in beyond ~24–70 m). Low: none.

## 16. M12 art pass 4 measurements (2026-12-13)

Same stress scene, script and container as §14/§15 (`node scripts/measure-perf.mjs http://127.0.0.1:4173/ <tier> 10
--stress=150 --campaign5 --links=250 --view=<v>`, e2e build, 281 structures, 247 links, 1280×720, DPR 1, adaptive
off, **SwiftShader on 4 Xeon cores, no GPU** — frame times prove function only). Real-GPU numbers can now be
reported by players with **Settings → Show performance → Copy stats** (one line: fps, frame p50/p95, tier, render
scale/DPR, draws, triangles, GPU renderer string).

| Tier · view | Draw calls | Triangles | Programs | CPU p95 | Tick p95 | Frame median / p95 | Heap |
|---|---|---|---|---|---|---|---|
| Low · basin | 94 | 662,006 | 38 | 21.3 ms | 3.7 ms | 300 / 583 ms | 202.2 MB |
| Medium · basin | 100 | 1,008,474 | 38 | 25.7 ms | 5.3 ms | 500 / 933 ms | 179.3 MB |
| High · basin | 103 | 1,658,268 | 38 | 50.3 ms | 5.0 ms | 950 / 1,167 ms | 189.8 MB |
| Low · distal | 105 | 777,808 | 38 | 16.2 ms | 3.1 ms | 317 / 817 ms | 202.2 MB |
| Medium · distal | 111 | 1,008,828 | 38 | 21.8 ms | 5.0 ms | 533 / 783 ms | 202.2 MB |
| High · distal | 114 | 1,671,350 | 38 | 20.8 ms | 4.3 ms | 967 / 1,433 ms | 179.3 MB |

Against §15 (M11): draws unchanged (±2); **triangles** Low ×1.9/×2.3 (345 k → 662 k basin, 334 k → 778 k distal),
Medium ×2.1/×2.4, High ×2.9/×3.1. (Medium rows are the final build — M11 machine models, no MSAA; with dense
models + MSAA ×2 Medium measured 1.38 M/1.36 M triangles and 917/800 ms medians, which pushed two M7 e2e tests past
their 60 s timeout on SwiftShader.) **Programs stay 38.** Heap 65–88 MB → 179–202 MB (the dense geometry plus the Low
twins of every machine model; still under the 400 MB budget, §2).

What changed and where the cost is:
- **Tessellation roughly doubled everywhere** (owner, 2026-12-13: "increase the polygon count for everything"):
  every sphere/torus/cylinder/capsule/lathe/tube segment count in the render code ×2 (tube lengths ×1.5, capped),
  struts 20 × 12, lathes 40/64 segments. Machine models total ≈ 241 k triangles (M11 ≈ 70 k); ceilings in
  `ArtPass.test.ts` raised (heroes < 30 k, others < 20 k, total < 260 k, bacterium ≤ 800).
- **Low and Medium keep the M11 machine tessellation**: `MachineModelsLow.ts` is the M11 model set;
  `MachineViews.setDetail` swaps each instanced batch's geometry by tier (High = dense models) (same attributes and programs, swap happens in the settings
  screen). Villus far LODs keep their M11 segment counts on every tier; near LODs are denser (wobbled 8 × 22 × 18).
  Remaining Low growth is landmarks, scatter and cavern geometry (shared across tiers). Lever if Low must drop:
  give `Scatter.ts`/`Cavern.ts` the same lo/hi swap.
- **MSAA** on the post scene target: ×4 on High only (`PostFX.configure`; Medium has no MSAA, Low renders straight
  to the canvas without AA, as before). The target is allocated un-flagged so the multisampled colour renderbuffer and the
  resolve texture are both sRGB (three.js otherwise allocates a linear renderbuffer for XR-flagged targets and the
  resolve blit fails). No program changes.
- **High DOF**: four-tap widened sample of the existing quarter-res blur (no new pass), range 22–62 m, strength
  0.72; bloom 0.55 → 0.62, knee 0.58 → 0.55; warm pink/peach grade — all in the existing post programs.
- Art changes in existing program branches (glass liquid, organic frames, microbe jelly + eyes, villus shading,
  tissue stream mirror strip and wetter floor): no new programs and no new draws (arch cells merge into the
  arch lattice draw, channel banks into the tissue mesh, the held tool keeps its 2 draws).

## 17. M13 render audit measurements (2026-12-13)

Full findings, root causes and per-fix costs: `docs/RENDER_AUDIT.md`. All numbers below come from this container
(SwiftShader on 4 Xeon cores, no GPU, 1280×720, DPR 1, adaptive off): draws/triangles/programs/passes are exact;
frame times prove function only. **The owner's Iris Xe numbers (`docs/perf-real-gpu.md`) must be re-taken** with
`node scripts/measure-perf.mjs <url> <tier> 20 --campaign4 --view=basin|distal` (or Settings → Show performance →
Copy stats) — nothing here can promise the ≥ 45 fps Medium target.

**A. The owner's real-GPU viewpoints** (`scripts/m13-probe.mjs`, Stage 1–5 reference campaign, `renderAudit()`):

| Tier · view | M12 draws / tris | M13 draws / tris | Δ tris |
|---|---|---|---|
| Low · basin | 62 / 407 k | 64 / **272 k** | −33 % |
| Low · distal | 77 / 639 k | 78 / **367 k** | −43 % |
| Medium · basin | 70 / 820 k | 77 / **502 k** | −39 % |
| Medium · distal | 85 / 956 k | 89 / **623 k** | −35 % |
| High · basin | 73 / 1.22 M | 80 / 999 k | −18 % |
| High · distal | 88 / 1.48 M | 94 / 1.26 M | −15 % |
| Low · basin hero / distal hero | 61 / 373 k · 77 / 640 k | 62 / 261 k · 77 / 386 k | −30 % · −40 % |
| Medium · basin hero / distal hero | 70 / 620 k · 85 / 949 k | 73 / 432 k · 89 / 662 k | −30 % · −30 % |
| High · basin hero / distal hero | 73 / 1.08 M · 88 / 1.50 M | 79 / 882 k · 94 / 1.34 M | −18 % · −10 % |

Programs **38** on every tier and view (no compile during play; e2e asserts it). Draws +1 (Low: composite) and +4–7
(Medium/High: the villus mid LOD and the scatter far buckets) — far below the 150 budget.

**B. Stress scene** (same command as §16: `--stress=150 --campaign5 --links=250`, 281 structures, 247 links):

| Tier · view | Draws | Triangles (M12 → M13) | Programs | CPU p95 | Frame median / p95 (SwiftShader) |
|---|---|---|---|---|---|
| Low · basin | 96 | 662 k → **530 k** | 38 | 18.9 ms | 400 / 567 ms |
| Low · distal | 104 | 778 k → **508 k** | 38 | 23.0 ms | 383 / 1,950 ms |
| Medium · basin | 107 | 1.01 M → **847 k** | 38 | 56.5 ms | 633 / 1,933 ms |
| Medium · distal | 115 | 1.01 M → **815 k** | 38 | 73.5 ms | 650 / 1,500 ms |
| High · basin | 110 | 1.66 M → 1.63 M | 38 | 39.2 ms | 983 / 1,200 ms |
| High · distal | 122 | 1.67 M → 1.66 M | 38 | 44.3 ms | 967 / 1,167 ms |

In the stress scene Medium's 281 machines are now drawn at ¾ tessellation (M12 Medium used the halved M11 copies),
which eats part of the villus/scatter savings; High spends its savings on ×1.25 machines and landmarks.

**C. Full-screen passes and render targets per tier** (drawing buffer = CSS × ratio; DPR 1 → native 1080p):

| Tier | M12 | M13 |
|---|---|---|
| Low | scene → canvas, 0 post passes, **no AA** | scene → RGBA8 target → composite (**FXAA** + grade): +1 full-res pass |
| Medium | scene → RGBA8 (sRGB-format) target, bright/blur/blur at ⅛, composite, **no AA** | same passes; target single-encoded RGBA8; **FXAA folded into the composite** (no extra pass) |
| High | scene → MSAA ×4 target, bloom ¼ ×3, haze ¼ ×3, composite; DPR cap 1.75 | same passes; DPR cap **2** (2× displays now native: 1.31× pixels there, unchanged at DPR 1) |

On SwiftShader the Low composite costs ~100 ms per frame (median 217 → 317 ms in a plain niche walk) because the CPU
rasterises the full-screen pass; on an Iris-Xe-class GPU a 1080p pass with ≤ 9 bilinear taps is ≈ 0.3–0.5 ms
(estimate, to be confirmed by the owner's re-measure).

**D. Expected effect on the Iris Xe** (estimates, not measurements): the owner's run was GPU-bound with draws ≤ 87.
M13 removes 33–43 % of Low and 35–39 % of Medium triangles at those viewpoints versus M12 (the build the owner
expected to be slower than the measured M11), removes the M12 milky bloom lift (cheaper bloom threshold, same pass
count) and adds one cheap pass on Low only. Whether Medium clears 45 fps at 1080p depends on fill rate (transparent
layers are unchanged: 20–28 per view — see RENDER_AUDIT F11) and must be measured.

**E. Memory**: the per-tier machine sets are built on demand; only the boot tier's set exists unless the player
switches tier (M12 kept the dense set and the Low copy alive on every tier). One 256-px PMREM (≈ 6 MB) for IBL. JS
heap in the stress scene after that change (final build): **Low 141 MB** (M12 202), **Medium 190 / 159 MB** (M12
179 / 202); High 228–257 MB (×1.25 machine/landmark tessellation; under the 400 MB budget). The final-build Medium
re-run measured SwiftShader medians 483 / 600 ms and Low 367 ms (rows in B are the pre-change run; draws/triangles
identical). m8-memory e2e: geometries 101 / textures 9 / programs 38 flat over 10 new-game/load cycles.
