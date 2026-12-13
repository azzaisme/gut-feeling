# GUT FEELING: real-GPU performance (2026-12-13)

This run used real hardware, not SwiftShader. It was taken from `main` @ `86672aa` (M11 art pass 3).

## Setup

| | |
|---|---|
| GPU (WebGL `UNMASKED_RENDERER_WEBGL`) | **ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)** |
| GPU vendor (unmasked) | Google Inc. (Intel) |
| Other GPUs in the machine | NVIDIA GeForce RTX 4060 Laptop GPU. Chrome did not use it; Windows/ANGLE picked the iGPU by default |
| CPU | 12th Gen Intel Core i5-12500H (16 threads) |
| Display | 1920×1080 @ 144 Hz (vsync interval 6.94 ms) |
| Power | AC, battery 100 %, Windows "Balanced" scheme |
| Browser | Google Chrome 158.0.8127.108 (`channel: 'chrome'`, headed). The bundled Playwright Chromium download failed |
| Launch args | `--ignore-gpu-blocklist --enable-gpu-rasterization` and `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling` |
| Viewport | 1920×1080, devicePixelRatio 1. The renderer buffer was 1920×1080 at every tier (profile line `dpr=1.000 adaptiveScale=1 userScale=1`) |
| Build | `npm run build:e2e` (`dist-e2e`, served with `vite preview --port 4173`). The e2e build is needed because the test bridge (`__gf.test.teleport/lookAt/runReferenceCampaign4`) is compiled only into the e2e build. Rendering code is otherwise identical to `dist` |
| URL | `?debug&quality=<low\|medium\|high>&adaptive=0`, so the tier is pinned and adaptive resolution is off |
| Node | v22.24.0 (portable copy kept in the folder). The system Node is v20.12.1, which is below the project's `>=22.12.0` and makes npm skip rolldown's native binding, so `vite build` fails on it |

## Method

The setup follows `scripts/measure-perf.mjs --campaign4`. For each tier, the script launches a fresh browser, does New Game → Skip → Enter, runs `runReferenceCampaign4(2400)` and then `runTicks(40)`. The campaign opened gate 3 at t=722 and gate 4 at t=1289.75, giving 73 machines. Each view then gets teleported to, warmed up for 5 s, and sampled for 20 s:

- **basin**: `teleport(146, 0, 12)`, `lookAt(130, 1, -2)` (east pad basin factory)
- **distal**: `teleport(128.5, 0, 46)`, `lookAt(110, 0.5, 62)` (distal colon factory on the west pad)

Frame intervals come from `requestAnimationFrame` deltas during the 20 s window. Draw calls and triangles are `renderer.info.render.calls/triangles` (via `__gf.perf()`), read every 250 ms (about 75 samples per view). The script also checked `document.visibilityState` and `document.hasFocus()` at each read: all were visible and focused, with 0 hidden samples. The script confirmed that the expected region was the one drawn: in the basin view only the basin was visible, and in the distal view only the distal region was visible.

## Results

| Tier | View | Frames | FPS mean | p50 ms | p95 ms | p99 ms | Max ms | Draw calls | Triangles (mean) | CPU p95 ms | Tick p95 ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Low | basin | 975 | **48.7** | 20.8 | 21.2 | 27.9 | 28.0 | 60 | 180,443 | 3.7 | 1.6 |
| Low | distal | 876 | **43.8** | 20.9 | 27.9 | 28.0 | 28.3 | 76 | 230,045 | 4.1 | 1.7 |
| Medium | basin | 824 | **41.2** | 21.3 | 27.9 | 28.0 | 28.6 | 68 | 325,081 | 4.0 | 1.6 |
| Medium | distal | 731 | **36.5** | 27.8 | 28.2 | 34.8 | 35.2 | 84 | 344,589 | 4.5 | 1.6 |
| High | basin | 751 | **37.6** | 27.7 | 28.0 | 34.5 | 41.7 | 71 | 436,781 | 4.8 | 1.9 |
| High | distal | 659 | **33.0** | 27.9 | 34.9 | 35.0 | 41.6 | 87 | 478,890 | 7.3 | 2.0 |

Draw calls stayed the same for the whole window in every row (min = max). Triangles varied by about 1 % (High distal: 472,077–479,479). Shader programs stayed at 38 throughout. 19 machines were drawn in the basin view and 25 in the distal view.

## Reading

- **GPU-bound on the Iris Xe.** CPU p95 is ≤ 7.3 ms and the sim tick p95 is ≤ 2 ms, while frames take 21–35 ms. Frame times snap to multiples of the 144 Hz vsync interval: 20.8 ms is 3 intervals (48 Hz), 27.8 ms is 4 (36 Hz) and 34.7 ms is 5 (29 Hz). The "fps mean" is therefore a mix of those steps, not a smooth curve.
- **Against PERFORMANCE.md targets:** the integrated-GPU floor of 30 fps holds at every tier and view. The aim of 45 fps at 1080p Medium is **not met** on this iGPU (Medium: 41.2 basin, 36.5 distal), and only Low/basin clears 45. The draw-call budget (≤ 150) has plenty of headroom, peaking at 87.
- Distal costs more than basin at every tier: +16 draw calls, more triangles, and roughly one more vsync step at p50/p95.
- High roughly doubles the triangles over Medium in the basin view (437k vs 325k) for about 4 fps less.
- The RTX 4060 was not measured. To measure it, set Chrome to "High performance" under Windows Settings → System → Display → Graphics and rerun.

## Rejected run

An earlier run in this session is not used. During Low/distal the page stopped producing frames: about 1 s rAF intervals, a stale view and draw calls unchanged, which is the pattern of a throttled or occluded window. Low/basin's p99 of 1000 ms in that run came from the same cause. The rerun above added `bringToFront()` and visibility/focus checks, and was clean.
