# Gut Feeling · OpenGame review

This pass covers the current campaign, starting at revision `58fd594`. It uses the installed OpenGame review guides as checklists. The evidence below comes from running the game, generated scenes and test fixtures. Nothing was submitted to OpenGame. No trailer or montage cut was present to review.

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
