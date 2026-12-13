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

---

# Run 2: M12 on the RTX 4060 (2026-12-13)

This run measured `main` @ `f8d3d3c` (M12 art pass 4 plus the DECISIONS update). The method, launch args, viewpoints and campaign state are the same as Run 1. Windows graphics settings were changed to set Chrome to "High performance" before this run.

| | |
|---|---|
| GPU (WebGL `UNMASKED_RENDERER_WEBGL`) | **ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x000028A0) Direct3D11 vs_5_0 ps_5_0, D3D11)** |
| GPU vendor (unmasked) | Google Inc. (NVIDIA) |
| Browser | Google Chrome 158.0.8127.108 (`channel: 'chrome'`, headed) |
| Build | `npm run build:e2e` from `f8d3d3c`, Node v22.24.0 |
| Viewport / buffer | 1920×1080, DPR 1, buffer 1920×1080 at every tier, `adaptive=0` |
| State | `runReferenceCampaign4(2400)`: gate 4 opened at t≈1290 (t=1284 on the Medium run), 73 machines |
| Checks | 0 hidden / 0 unfocused samples out of 79 per view. In each view only the intended region was drawn; 38 programs throughout |

| Tier | View | Frames | FPS mean | p50 ms | p95 ms | p99 ms | Max ms | Draw calls | Triangles (mean) | CPU p95 ms | Tick p95 ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Low | basin | 2161 | **108.1** | 7.0 | 14.0 | 14.1 | 48.6 | 60 | 401,701 | 2.9 | 1.9 |
| Low | distal | 2168 | **108.3** | 7.0 | 14.0 | 14.1 | 20.8 | 76 | 625,335 | 2.9 | 1.7 |
| Medium | basin | 2162 | **108.1** | 7.0 | 14.0 | 14.1 | 34.8 | 69 | 818,025 | 3.1 | 1.6 |
| Medium | distal | 2157 | **107.9** | 7.0 | 14.0 | 14.2 | 20.8 | 84 | 935,852 | 3.0 | 1.6 |
| High | basin | 2157 | **107.9** | 7.0 | 14.0 | 14.1 | 34.7 | 71 | 1,215,726 | 3.1 | 1.9 |
| High | distal | 2151 | **107.6** | 7.0 | 14.0 | 14.1 | 21.0 | 87 | 1,453,958 | 3.5 | 1.7 |

## Reading (Run 2)

- **Well clear of the targets on a discrete GPU.** Every tier and view, including High, is above 100 fps at 1080p, more than the 60 fps spec target and the 45 fps platform median. Draw calls peak at 87, inside the ≤ 150 budget.
- **The ~108 fps ceiling is not set by the game.** The results are the same across all six rows (107.6–108.3 fps) even though triangles grow 3.6× (0.40 M → 1.45 M). Frames are either 1 vsync interval (6.94 ms) or 2 (13.9 ms). A mean of 9.25 ms means about a third of frames miss a vsync. CPU p95 is ≤ 3.5 ms. That pattern points to frame pacing and presentation on this hybrid laptop rather than render cost: the dGPU renders, and the frame is likely copied to a panel driven by the iGPU. A panel wired directly to the dGPU, or an external monitor on the NVIDIA output, would probably reach 144 fps. This was not tested.
- **M12 raised triangles a lot.** For the same views, compared with Run 1 (M11): Low basin went from 180 k to 402 k (×2.2), Low distal from 230 k to 625 k (×2.7), Medium basin from 325 k to 818 k (×2.5), Medium distal from 345 k to 936 k (×2.7), High basin from 437 k to 1.22 M (×2.8) and High distal from 479 k to 1.45 M (×3.0). Draw calls are unchanged (±1). The RTX 4060 absorbs this. Run 1's GPU-bound Iris Xe figures (33–49 fps) were measured on M11 and would likely drop on M12; M12 has not been measured on the iGPU.
- The isolated long frames (max 48.6 ms on Low/basin, about 35 ms on two others) are single spikes; p99 stays at 14.1–14.2 ms.
