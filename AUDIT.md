# Gut Feeling · OpenGame review

## Blind playtest follow-up

Two local passes ran OpenGame verification followed by the scene audit. The first release digest was `0311a461ce93d6c331b6a6b340cab229d845b789459cdc1c12004b742dcbd090` and the second was `17ad424fc9ad1aed3107550ce964cca499e597d289123849bb249cf00cc5e8ac`.

- **First Shift.** The look lesson checks the Digester’s position after deliberate camera input. Locate turns the camera without moving the worker. The final inspection offers a sugar split that preserves the lipid tank. Optional nursery, fermentation and restoration plans reserve a connection for the player. The preview separates its cost, and reloading preserves the unfinished connection.
- **Forest.** The water hint requires a protein guild that still needs a water line. The health panel shows the guild, supply, rate, viability thresholds and last timer reset. A browser run played all eleven steps, travelled to the Forest, grew the nursery, connected water and opened the panel.
- **First pass.** At 320×568 a notification occupied the bottom 18 pixels of a caption. Moving it under Actions separated the two. Travel prompts now stay out of the lesson. The initial boundary check mistook a slide around a circular wall for crossing it. Measuring distance from the centre showed both attempts stopped at 11.34 m. The repeated run moved 2.79 m on D with a 49.9 ms P95 over 40 frame intervals in Chromium compatibility mode.
- **Scene coverage.** Both passes caught six categories of planted defects, sampled 34,872 camera positions across 12 districts, checked the two pipe collars up close and at a distance, and compiled and linked 11 shader variants. Captures covered the WebGL opening and a 24-frame walking and turning sequence in compatibility mode. A black frame and a frozen sequence both failed the motion probe. The short sequence checks for large discontinuities and cannot exclude every local shimmer.
- **Second pass.** A real canvas click on the Salt spring helix collected the sample. The player icon in the microscope measured 0×0, and the Digester map label wrapped vertically. The final patch sizes the icon independently of the map layer and keeps the label on one line.

The final build passed the release check with SHA-256 `8c058874d043626e34355de1be8bf76c1cbe170ff5a4495996266f718a6758d3`. All 107 Node tests passed, including the starter tank through the Basin unlock, saved guild reset reasons and the three assisted layouts. The final checks repeated the microscope and sample interaction, tutorial through Forest, scene geometry and shaders. The 320×568 Production map was rechecked after moving the single-line label above the Digester.

To repeat the browser regressions after building, run `python3 scripts/browser-check.py` separately with `--shift-input`, `--shift`, `--objects` and `--forest`.

These were local Chromium runs with software graphics, simulated touch sizes and an emulated controller. All 126 recordings decoded. No physical phone, hardware GPU, listening session, full campaign or hosted itch.io run was verified here.

## First Shift fixes · local verification

Release SHA-256 `0043131ce1d98f942e7622a4f377179073a36e1f7ed2e3ebfd00d14ff1b7a85c`. The build and release check passed, along with 100 Node tests, the 12-district scene check and 11 Mesa shader checks. After building, use `python3 scripts/browser-check.py` with each of `--front`, `--shift-input`, `--shift`, `--jelly` and `--profiles` separately.

- All 12 alternating taps immediately after closing Save files moved the worker in the expected direction. Input resets synchronously when closing a dialog. Selecting a link source also retires its old hit targets immediately.
- The first two tutorial steps fit at 320×568, 375×667, 390×844 and 844×390. Both step-two buttons were at least 44 CSS pixels tall and reachable without scrolling. The Digester marker cleared Actions.
- After a quick harvest and food link, the 17.6-second playback probe and history both showed intro followed by link. Stale prompts no longer occupy queue space. No recordings changed.
- A standard emulated controller showed A to gather and X for Link. The guide now follows input changes. The progress meter made zero attribute writes in 750 ms while idle.
- Reduced-motion Canvas 2D reuses the stationary view between simulation updates. The distant backdrop also reuses projected pixels while walking at a fixed viewing angle. At 844×390 the stationary 1×, 2× and 4× CPU samples measured 58.0, 58.0 and 52.6 FPS respectively, with p95 intervals of 16.8, 16.7 and 33.3 ms. At 1280×720 the two 550 ms walks plus settling time measured p95 of 33.3 and 33.4 ms over 122 and 101 intervals. Travel was 2.70 and 2.71 m. These are Chromium animation callback measurements. Physical device performance remains untested.

## Front end and look

### Visual targets for the Cradle

At the default 75° vertical field of view, the warm ceiling opening should light the working area without turning the sky purple. The orange digester should retain its ribs and the green bud should stand out against the darker tissue. The cyan stream and food lines must be distinguishable. The brain's eyes, title and start control must remain readable with movement disabled. Menu controls should keep their positions from the first displayed frame.

### Matched captures

These are 960×540 Chromium title frames with reduced motion, using the local pre-change build as the numeric baseline. Luma uses display RGB weighted by 0.213, 0.715 and 0.072 on a 0–255 scale. The desktop title and the first playable frame were also compared visually in each renderer.

| Sample | Before | After |
| --- | ---: | ---: |
| WebGL ceiling, x 460–759, y 0–123, 95th percentile | 177 | 216 |
| WebGL work area, x 320–733, y 159–364, share at or above 249 | 0.82% | 0.15% |
| Compatibility floor, x 466–682, y 396–501, median | 129 | 99 |
| Compatibility work area, share at or above 249 | 0.88% | 0.60% |

The panorama skips the bank haze, while distant tissue keeps the district palette. The WebGL title compresses the brightest highlights in the existing display-space composite. The compatibility renderer grades the floor once and draws translucent pipes at their midpoint depth. The renderers still use different materials. The custom shaders remain display-referred. This pass did not convert the pipeline to linear HDR.

### Front-end checks

The loader waits for the first rendered frame and counts decoded compatibility assets. The title uses a rendered still on Canvas 2D. WebGL holds its frame while dialogs are open or when the live title misses 30 FPS over a 12-frame sample. The mascot and menu feedback remain active unless reduced motion is enabled. Sound, caption and render settings explicitly changed on this device take precedence over older slot values. The settings panel reports storage failures.

At 1280×720 with normal motion, the 2.5-second Chromium compatibility samples changed from 24.6 to 60.0 FPS on the title, 19.9 to 50.9 in Settings and 24.5 to 57.6 in Save files. The first dialog button moved 15.1 and 7.6 pixels during the old entrances and zero in both new samples. Reload retained sound, ambience, field of view and the FPS setting. A separate WebGL run restored 125% scale with a 1000-pixel canvas at 800 CSS pixels wide.

## First Shift and John · original OpenGame rerun before fixes

Local build on base `ba7bbce`, including the uncommitted tutorial and new voice tracks. Release fingerprint `c10893574b0e7c4f3b0e1ba0d5f5ad27145ebc97934031570264d19c16327bdd`. This review records findings without changing the game.

### Findings in priority order

1. **Movement immediately after a menu closes can be lost.** In Chromium compatibility mode with reduced motion, open Pause → Save files and close it. Immediately tap D or A, wait 350 ms, then reopen Save files to read the saved position. Alternate directions for 12 trials. Seven taps produced zero displacement. Waiting 350 ms *before* each tap gave 12 movements in the expected direction. Check event ordering in `src/main.ts` around `resumeView`, `panel.onclose` and `clearInput`. The delayed close handler can clear a fresh pulse. Confirm the cause with event timestamps before changing input handling. Regression target is 12/12 with no delay.
2. **First Shift hides actions on small screens.** Gather a bud using touch. On step two, the guide needed 138 px of scrolling at 320×568, 61 px at 375×667 and 64 px at 844×390. At 320×568 the instruction cut off after “then select” and both Link by list and Skip tutorial were below the fold. The Digester label also overlapped Actions. At 390×844 everything fit. Keep the action row visible, shorten the prompt and check marker positions against the HUD. The compact skip target measured 34 px tall on the two smaller portrait screens.
3. **Fast players hear stale coaching.** Start a new reduced-motion game, release the cursor, press E then F, and click Collector and Digester immediately. The objective advanced to Walk a metre. Over the next 17.6 s the player heard intro, brief and bud. The brief still asked for a bud, and the link confirmation was absent from playback and history. `src/voice.ts` allows two queued lines. Give brief and bud relevance checks and drop stale entries before rejecting a newer cue. The normal WebGL opening did show the link caption.
4. **Gamepad prompts use keyboard and mouse labels.** With a standard emulated controller, A harvested, X selected Link, and Start opened Pause with Skip tutorial available. The guide still said “Aim and click” and “Press F”. Use the most recent input device for coaching in `src/shift.ts`.
5. **The step meter updates while idle.** A MutationObserver counted 43 attribute writes on `#shiftMeter` in 750 ms on step one. Guard the value assignment in `src/main.ts` as with text updates. The probe ran separately from timing samples. No frame-time cost was attributed to this observation.

### Five audit results

| OpenGame skill | Evidence |
| --- | --- |
| Scene audit | Passed the automated checks. All six planted geometry fault classes were caught, 34,872 camera positions sampled, 29 models per district checked across 12 districts and all 11 Mesa shader variants linked. Tool transitions, resident occupancy and wet-floor alignment passed. |
| Quality bar | Compared 1280×720 WebGL title, Cradle, linking and post-link frames side by side with pre-tutorial captures. The brain, primary action, bud and machine labels remained visible. The compact layout and fast-start coaching need work. This was an internal comparison. |
| Performance | The 4× CPU slowdown missed 30 FPS. The stationary Cradle results are below. Two 1280×720 movement runs using D for 550 ms travelled 2.62 and 2.70 m. Both measured p95 of 33.4 ms over 104 and 102 animation intervals. |
| Accessibility | Keyboard navigation, remapping, title sizing at nine viewports, reduced-motion idle, joystick ownership, cancellation, reload, slot protection and skip passed. The compact and controller issues above remain. |
| Game feel | The 11-step browser route, incorrect diagnosis and retry, actual building, mid-lesson reload and protected replay passed. Unit probes for hitches and wall contact passed. Actual rapid input after a dialog exposed the gap above. |

Cloud Linux Chromium, Canvas 2D, 844×390 touch emulation, reduced motion, stationary Cradle, five seconds per throttle setting. These are animation callback intervals. Each comparison is one short sample from each run, insufficient to establish a trend or physical device performance.

| CPU slowdown | Previous FPS | Current FPS | Current median ms | Previous p95 ms | Current p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1× | 56.4 | 60.0 | 16.7 | 16.8 | 16.7 |
| 2× | 50.4 | 49.0 | 16.7 | 33.4 | 33.4 |
| 4× | 23.3 | 21.7 | 50.0 | 50.1 | 66.6 |

Reproduction uses the scene and shader commands below, `scripts/browser-check.py` with `--opening` and an output directory, then separate `--profiles`, `--jelly` and `--shift` runs. The additional interaction probes are described above. All 96 Node tests passed, the release check verified 235 files and all 126 MP3s decoded (366.9 seconds, peak −0.34 dBFS). Browser playback probes tracked media events and captions. Independent player review, listening for delivery, physical devices and in-motion flicker review remain open.

## Nine-stage follow-up

These checks cover a local distribution. No publication, asset purchases or voice generation were part of the run.

1. **Gameplay and return visits.** Save slots show the outstanding task, trip or timed request. The board compares committed output per second to the remaining target. A player can open production from the current district's request. Rates are the last simulation tick and may change with each transfer.
2. **Economy and pacing.** Opening the frontier no longer breaks the four-district contract. Reclaiming an empty machine leaves no phantom inventory. Undo restores dependent rules and refuses a conflict with a reassigned valve. A regression test runs 100 reclaim/undo cycles. All ten orders paid once in the controlled recipe check. Nine used continuously supplied inputs with outputs emptied, and the last used healthy districts. Fastest was venting at 7 of 95 seconds. The four-district order used 60 of 90 seconds. Routing, production interruptions and planning are outside this measurement.
3. **Durability and scale.** Reject out-of-range refund values and duplicate lines on load. The synthetic network kept 1,097 organisms and 992 links across 12 districts, 600 ticks and five reloads. Largest serialized save was 809,114 bytes. The separate endurance run used prepared layouts, auto-harvesting and direct decisions. Core dinner finished at 1,158.25 simulated seconds. First projects in all eight frontiers finished by 1,816.25. With eight relays the run passed two and eight further simulated hours, 48 reloads and minute-by-minute inventory checks. Maximum sampled save was 372,310 bytes. The run provides no evidence for a 15–20 hour campaign. No timers were lengthened.
4. **Exploration.** The full map has a separate header for explored tiles and the local terrain clue. A sonar pulse reports the next walkable direction relative to the camera. Tested all 40 cache routes at four starting headings. The existing layouts and save coordinates stay intact.
5. **Characters.** Each request has a written line from Gary. Harvesting sends a short reaction through nearby residents. The response falls off with distance, skips reduced motion and does not survive reload. Both renderers use the same timing.
6. **Lighting and materials.** Frontier colours carry into glints and bubbles. Close circular glows in compatibility graphics have a screen-space cap. Reduced motion suppresses ambient drift and particles there. Scene checks passed for all 12 districts, including planted geometry faults, held tool transitions and wet-floor alignment. Shader variants compiled and linked on Mesa.
7. **Sound.** Queued warnings check that the situation still applies. Travel clears old district speech. Zero voice volume releases ducking. FFmpeg decoded 126 clips totalling 386.3 s. The maximum decoded sample was −0.48 dBFS after mono conversion to 44.1 kHz. The script and take manifest match. This checks files and callback behaviour. Listening is needed to judge the mix and delivery.
8. **Interaction.** One finger owns the movement pad until release or cancellation. A second touch cannot steal it. The request cards passed overflow checks at 320×568, 390×844, 844×390 and 1024×768. Chromium touch injection verified ownership and cancellation. The title keyboard, slot and recovery tests passed.
9. **Release checks.** The loader watches for stalled steps and falls back to a timer when a pending paint is suspended. The browser exercised worker selection, gathering and linking, frontier travel, underground resume, slot transfer, stale-tab protection, controller input, script and panorama failure, WebGL loss, fallback and both finale fixtures. All 93 Node tests passed. The distribution check counted 235 files and 27,303,402 bytes, verified the public copies, checked local HTML links and rejected unexpected files.

### Frame timing

Cloud Chromium, touch emulation, compatibility graphics, stationary Cradle, reduced motion, 844×390, five seconds per setting. This samples animation frame intervals. CPU throttling does not model a particular GPU or phone.

| CPU slowdown | Average FPS | Median ms | p95 ms |
| --- | ---: | ---: | ---: |
| 1× | 56.4 | 16.7 | 16.8 |
| 2× | 50.4 | 16.7 | 33.4 |
| 4× | 23.3 | 33.4 | 50.1 |

The 4× run falls below 30 fps. Profile a real budget device before changing default quality settings.

### Repeat the added checks

Run from the repository root after installing dependencies. Browser tests use Python Playwright and Chromium. The audio check requires FFmpeg.

```sh
npm run build
npm test
node scripts/orders-check.mjs
node scripts/scale-check.mjs
node scripts/soak.mjs 8 --relays
node scripts/release-check.mjs
python3 scripts/voice-check.py
python3 scripts/browser-check.py --jelly
python3 scripts/browser-check.py --profiles
python3 scripts/browser-check.py --opening /tmp/gut-opening
```

### Independent review still needed

Use a fresh profile and a player who has never seen the game. Give them ten minutes without instructions. Record time to first successful gather, link and independent decision, missed prompts, repeated failed actions, pauses and the first point at which they would quit. At minute ten ask what Gary needs, what changed after their last action and what they plan to do next. Have them resume the following day without coaching. Record whether they recover their plan from the slot and whether they choose to keep playing. Compare these observations with a second player who uses touch controls. Keep unprompted responses separate from suggestions given after the session.

For physical testing, log the build fingerprint, browser, GPU, display resolution, graphics settings, FPS overlay and frame-time spikes on budget, midrange and high-end devices. Repeat the same walk and camera turn before and after dense construction. Inspect seams, hand contact, shimmer and dialogue audibility on moving footage. Leave the rendered game running for two and eight hours, repeating the same route and recording memory, frame time, load time and save integrity at both checkpoints. The simulated soak above covers game logic only.

## Jelly Pop follow-up

Base revision `ba7bbce`. The reference is the approved Jelly Pop composition. The acceptance checks keep the factory visible between the controls and brain, show one clear starting action, and leave the first two machine labels readable during linking.

| Check | Observed result | Evidence and limits |
| --- | --- | --- |
| Scene | Passed after a fix. A legal digester placement enclosed the old menu camera. Menu and tour views now lift above the machine. | `scripts/factory-audit.ts` samples 34,872 camera positions across 12 initial districts and another 1,200 around the obstructed menu. The six applicable OpenGame geometry checks caught their planted faults. They use model bounds, a floor slab and horizontal collision probes. Animated triangles and flicker still need review in motion. The factory floors have no stair routes. |
| Quality | The title, first objective and linking screens met the checks above at 1280 × 720 in Chromium. | Inspected the WebGL opening captures. Independent first-time player review remains open. |
| Performance | With reduced motion, the idle title went from 87 repeated draws to zero over 1.8 seconds in compatibility mode. Resizing still repaints the scene. | Counted calls to clear the atmosphere canvas separately from timing. The game continues polling controls. |
| Accessibility | Swapping Build and Link persisted across reload. F opened construction and B selected the link tool. The HUD and pause help now use the bindings. | `python3 scripts/browser-check.py --jelly` also checks keyboard navigation, overwrite cancellation, recovery and title sizes. Physical controllers remain unverified. |
| Game feel | Brief movement taps retain 55 ms of input at 30, 60 and 144 Hz and across a 100 ms hitch. Sprinting into a wall stops footfalls and settles the lens. | `tests/audio-motion.test.mjs`. Gathering now sends one reward trail to the biomass counter. Reduced motion preserves the amount and suppresses decorative bursts. |

**Frame timing** — Headless Chromium at 1280 × 720, Canvas 2D compatibility mode, reduced motion enabled, default scale, no CPU throttling. After a one-second warmup each fresh run held D for 550 ms and settled for 1.8 seconds. The previous, updated, updated and previous builds recorded 95th-percentile animation frame intervals of 50.0, 50.0, 33.4 and 50.0 ms across 87, 92, 97 and 91 intervals respectively. All moved more than 2 m with zero page errors. This short sample does not establish a gameplay speedup or desktop GPU performance.

## Earlier review

This pass covered the campaign, starting at revision `58fd594`. It uses the installed OpenGame review guides as checklists. The evidence below comes from running the game, generated scenes and test fixtures. Nothing was submitted to OpenGame. No trailer or montage cut was present to review.

## First minute

A fresh reviewer scored the original title and biome art 8/10 each and the opening HUD 5/10 at 1280 × 720. These are subjective baseline scores. The biggest obstacle was selecting the Collector behind the Distributor. The wrong click opened a prompt to disconnect a working water line. The original objective also conflicted with the narrator's request to gather a bud.

The revised opening gives a skippable gathering prompt and places clickable labels on the first two machines. The reviewer gathered and connected on the first attempt. The browser regression checks the same sequence, including biomass changing from 45 to 51 to 49 and the next goal becoming Route amino. Two further changes remove the cursor toast over the Digester and suppress stale link prompts while pointing at labels.

## Findings and verification

| Priority | OpenGame areas | Changes and evidence |
| --- | --- | --- |
| High | Verification, stability | Damaged slot data is rejected before loading. A stale tab can download current progress without overwriting newer data. The browser check reloads underground, surfaces, copies to slot 2, exports, imports into slot 3 and forces a stale write. The graphics recovery check forces WebGL context loss and reopens in compatibility mode. |
| High | Depth, maps | Eight district layouts open alternate paths. All 40 route checks cover connected cells, objectives, cache reachability and recall. A comparison with the original maps retained all 7,840 walkable cells and added 696. Players can spend a cache locally or permanently boost a partner district. Supply hints identify producers, tank status, missing links and reserves. |
| High | Scene audit, world physics, characters, assets | The scene check covers 29 models and all 12 districts plus a return visit. Scenery previously reached inside the walkable radius. The sampled minimum moved from 10.08 to 11.61 units against a walk limit of 11.34. Checks include planted geometry faults, collision at a machine centre, narrow gaps, gate travel and shared mesh disposal. |
| High | Front end, accessibility, mobile | Keyboard focus survives replacement of settings controls. Tab navigates the production dialog. The compatibility renderer was inspected at eight viewport sizes. Eleven dialogs at six sizes showed no root horizontal overflow. Touch controls support surfacing, recall and cache decisions. Standard gamepad tests cover dead zones, menu navigation, disconnect and action mapping. |
| High | Audio, game feel | Narration can recover through local speech or readable captions. Chromium played sample lines and replayed dialogue. A forced missing MP3 showed captions with normal captions disabled. Tests exercise late audio errors, pointer lock that never answers, motion reduction and sprint recovery. The game credits Tom. |
| Medium | Look, lighting, performance | Elevated drips follow their lines. Lighting isolates bright wet highlights. Repeated shader samples and static gel work were reduced. At the same view in district 0, factory draws went from 200 to 191. In a separate 38-node fixture, mean submitted gel triangles over 120 samples went from 631,540 to 356,201. These are workload measurements. Hardware frame times remain unknown. |
| Medium | Loading | The first panorama now uses 515,752 bytes versus 2,580,555. Originals remain available for fallback, so the installed package grows. Blocked WebP and missing bundle tests exercise the PNG retry and recovery screen. |

## Pacing and stability

The scripted run completed the core dinner at 1,156.5 simulated seconds. It uses prepared layouts, automated harvesting and immediate decisions. It completed the first project in each frontier by 1,784.5 seconds. An isolated starter test at each unlocking chapter took 60, 240, 80, 70, 60, 60, 110 and 60 seconds respectively for the eight supply goals. The longer Dewdrop Delta result warrants human testing.

Afterward, the endurance run advanced all 12 districts through 15 more simulated hours. It checked inventories every simulated minute and reloaded 90 times. The largest sampled save was 375,820 bytes. Eight districts had bloom above 35 at the end. This is a simulation endurance result. It does not measure player engagement or establish 15–20 hours of content.

## Reproduce from the repository root

Use Node 24 and install dependencies with `npm ci`. The optional browser test uses Python Playwright with Chromium. The shader check requires Linux EGL and GLES or GLVND.

```sh
npm test
npm run build
node_modules/.bin/esbuild scripts/scene-check.ts --bundle --platform=node --outfile=/tmp/gut-scene.cjs
node /tmp/gut-scene.cjs
python3 scripts/shader-check.py
python3 scripts/browser-check.py
node scripts/soak.mjs 15
```

## Remaining validation

- Measure frame-time spikes and memory over a long rendered session on a desktop GPU. Inspect moving reflections and flicker on all routes. Geometry checks sample poses.
- Test physical controllers, keyboard remaps, real phone touch input and Safari. Emulated controls cannot establish native input timing or device memory limits.
- Listen to the complete narration mix under heavy production, bloom and the dinner event. Automated playback verifies delivery and recovery.
- Play through all later orders without injected stocks or work. The first eight supply goals were exercised with production, while later completion fixtures isolate rules. A human campaign remains the test for pacing and repetition. Four base panorama images still serve twelve districts.
