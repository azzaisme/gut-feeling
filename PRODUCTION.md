# Gut Feeling production review

This development pass starts at revision 926ddf1. It is a playable milestone. No release or human quality rating has been approved.

## The Cradle benchmark

The first view should read as a nursery. Preserve a warm amber Digester on the left and a turquoise colony on the right. Keep vessels above the machines, the foreground harvest path clear, and soft plum shadows under the moving assemblies. A new player should collect a bud, find the Collector and link it to the Digester without accidentally disconnecting a working line.

The 960 × 540 WebGL comparison uses a fixed camera and initial factory. Counts include render passes. The fixture omits the hand, HUD and some transient actors. The luma column measures the share of pixels brighter than 246 out of 255. Hardware frame time is still unmeasured.

| Cradle view | Draw calls | Triangles | High luma |
| --- | ---: | ---: | ---: |
| Before circulation | 191 | 1,189,936 | 0.52% |
| Circulation, machinery and light shafts | 199 | 1,216,444 | 0.54% |
| Amber passage, seed lamps and articulated residents | 201 | 1,238,116 | 0.34% |

The north passage curves away from the exit. A closed end keeps the panorama from showing through. Eight pearls mark relay completion and lights run between paired districts. The chamber cools towards violet in the distance, leaving the brighter amber machinery in the foreground. The same panorama asset is still shared with other districts. The sculpted entrance and lamps are unique to the Cradle.

The residents use one draw per character. A near ring starts a short wave and a wider exit ring resets it. The mesh updates only the arm and eyelid vertices. The scene check covers this motion, returning to neutral with reduced motion, the sealed tunnel, camera clearance, occupancy under construction, and empty, partial and full relay states. The WebGL opening check records the title, bud prompt, machine selection and first route using the real HUD.

## District landmarks and tides

The eleven districts after the Cradle have separate north-bank meshes. The atlas, expeditions, ecology and saves use 480 × 270 views of the game. Compatibility mode loads a transparent 1024 × 512 projection of each landmark on arrival, including the Cradle passage. It projects vertical strips in depth order, so structures appear behind nearer machines. These projections lack the full 3D parallax of WebGL. Both paths use the same district palette and growth inputs. The horizons still draw on four shared panoramas.

Across the eleven other entry views, the WebGL fixture recorded 135–139 draw calls and 827,058–1,025,202 triangles. The fraction above 246 luma ranged from 0.15% to 0.62%. Both quality settings passed the image checks in software Chromium. A lower internal resolution does not reduce triangle counts. Test the busiest views on real mobile GPUs before setting frame targets.

The tide, tissue monitor and active flow effects use district simulation time. The expedition chart compares gross incoming supply at the two local tide levels under current host conditions. Regression tests compare it to actual inlet totals across both boundaries with grafts and the water relic enabled. The first meal allows a tide countdown. Safety alerts retain priority.

## Roadmap in production order

| Area | Implemented in this pass | Still needed for sign-off |
| --- | --- | --- |
| Art direction | Twelve landmarks, matching atlas views, district palettes and compatibility projections | Review approaches on hardware, add side and rear landmarks and commission the remaining panorama art. |
| Living tissue | Twelve vascular profiles, biconcave cells, pulse tint, breathing and ground cover responding to movement | Flow around obstacles, continuous wall deformation and deeper independent creature behaviour |
| Machinery | Distinct work-driven mechanisms inside the Collector, Digester, colony, fermenter and vent | Bespoke animated interiors for the other machines |
| Lighting | Depth-based light shafts in the reduced-resolution bloom pass | Hardware profiling, temporal stability, calibrated surface materials and motion review |
| Factory | Automated local repairs with a shared biomass floor, heat, acid and toxin loads | More production chains, player-authored network blueprints and sustained balance tests |
| Events | Seven new incidents use the forecast system. Water, SCFA, defenders and waste handling mitigate the effects. | Test interactions across human play styles and mastery runs |
| Interface | Tissue monitor with thresholds, alerts, countermeasures and saved controls | Full anatomical atlas, icon and accessibility reviews on physical devices |
| Audio | Panned machine voices, obstruction filtering, ambient bed and dialogue ducking | Headphone and speaker listening, music transitions and district-specific field recordings |
| Campaign | Two post-dinner chapters use the existing 40 orders, eight paired relays and two permanent ending choices | Complete every later supply order with real production. Measure human playtime before setting a campaign length. |
| Narration | John voices the 126 Gary campaign lines. Fifteen dispatches remain written. Classic checks its 41 lines against the same recordings. | Review the new takes for delivery and confirm distribution rights before release. |
| Cinematics | Narrated worker selection and landing on both renderers, journal replay, reduced-motion bypass and dinner camera paths | District arrival and emergency sequences and authored ending films |
| Optimisation | Performance preset, mobile pixel cap, reduced reflection buffers, save checks and browser regression coverage | Real desktop and mobile GPU sessions, physical controller, Safari, memory and frame-time measurements. No WebGPU backend, worker migration, KTX2 or glTF pipeline yet. |
| Trailer and release | Private 15-second teaser with five shots rendered from game scenes and a synthesised stereo score | Editorial and mix approval, final gameplay trailer, store materials, rights review and release decision |

## What the simulations establish

The scripted core win took 1,158.25 simulation seconds using prepared layouts and automated harvesting. The first project in each of eight northern districts and all eight relay orders used produced inventory. Without pairing, eight districts exceeded 35 bloom at hour 15. With pairing, all 15 hourly samples had zero districts above 35. This run checked inventory bounds every simulated minute and reloaded the campaign 90 times. Peak sampled save size was 372,310 bytes. A single strategy and seed cannot establish overall difficulty. The 40-route tests supply later inventory and work progress to isolate the rules. The browser finale test starts from a completed-campaign fixture.

## Repeat locally

Use Node 24 and the repository build. The visual scripts require Python Playwright, Chromium, Pillow and NumPy. The private teaser also requires FFmpeg with drawtext and H.264. Run from the repository root.

```sh
npm run build
npm test
python3 scripts/browser-check.py
python3 scripts/browser-check.py --fps
python3 scripts/browser-check.py --opening /tmp/gut-opening
node_modules/.bin/esbuild scripts/scene-check.ts --bundle --platform=node --outfile=/tmp/gut-scene.cjs
node /tmp/gut-scene.cjs
python3 scripts/shader-check.py
python3 scripts/views.py /tmp/gut-views
python3 scripts/views.py /tmp/gut-cradle 0 0/resident 0/threshold 0/bank 0/west 0/reverse 0/relays/95
python3 scripts/views.py /tmp/gut-performance --performance
python3 scripts/views.py /tmp/gut-districts --districts
node scripts/soak.mjs 15 --relays
python3 scripts/views.py /tmp/gut-capture --reel
python3 scripts/teaser.py /tmp/gut-capture /tmp/gut-teaser.mp4
```

Inspect the generated atlas and transparent bank views together. To refresh the shipped set after art changes, copy only the 24 WebP files from the district output into `public/districts/`, then rebuild and run the browser checks. The generated JavaScript stays in the temporary directory.

Keep the private cut outside the published game directory. The reel uses the production scene renderer with staged layouts, offline timing and no HUD. Its score contains no voice recordings.
