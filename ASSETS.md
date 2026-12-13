# Asset register

Every bundled asset, its origin and licence. Policy (docs/DECISIONS.md): original/procedural by
default; CC0 assets allowed if reachable, each logged here. No external requests at runtime.

## Shipped content (M0–M8)

| Asset | Where | Origin | Licence |
|---|---|---|---|
| Controller test-arena geometry (test fixture only, not rendered in the game since M1) | `src/world/TestArena.ts` | Original, generated in code | Project's own |
| Safe Niche chamber: floor, folded wall ring, dome, shelves, ramps, outlet tunnel, inlet orifice, vein glow mask, healing tint shader | `src/data/niche.ts`, `src/render/NicheScene.ts`, `src/render/Materials.ts` | Original, procedural geometry + hash noise | Project's own |
| Outlet ring landmark and sealed membrane, gold inlet beam, meal fragments | `src/render/NicheScene.ts` | Original, procedural | Project's own |
| Villus fringe (instanced capsules, vertex-shader sway), drifting motes, soft sprite (`DataTexture`) | `src/render/NicheScene.ts` | Original, procedural | Project's own |
| Living machine models: collector, digester, vacuole, starter colony, relay, distributor, uptake socket, fibre overflow, waste drain; port buds/collars; bacteria; vacuole fill; pathogen blob | `src/render/MachineModels.ts`, `src/render/GeometryKit.ts` | Original, procedural lathe/sphere/capsule/torus composites | Project's own |
| Machine breathing/peristalsis/germination shader, status icon atlas (canvas-drawn glyphs), contact-shadow disc, biomass motes | `src/render/Materials.ts`, `src/render/MachineViews.ts` | Original, procedural | Project's own |
| Membrane tubes with flow bands, packets, first-connection pulse; tool ghosts and highlights | `src/render/MembraneViews.ts`, `src/render/ToolViews.ts` | Original, procedural | Project's own |
| Villus Forest hall (M2): floor, folded wall ring with two mouths, dome, shelves, ramps, corridor and basin tunnels, inlet orifice, branching capillary arch with nodules, vein glow mask | `src/data/villus.ts`, `src/render/VillusScene.ts` | Original, procedural geometry (lathe/tube/sphere/rounded boxes) + hash noise | Project's own |
| Giant villus forest (two-LOD instanced gradient capsules, shared sway/droop shader), light shafts, basin gate ring and membrane, villus motes | `src/render/VillusScene.ts`, `src/render/GeometryKit.ts gradientCapsule`, `src/render/Materials.ts villusSwayMaterial` | Original, procedural | Project's own |
| Stage 2 machine models: adjustable splitter, merger, absorption node, water recycler, generalist / fibre / protein breeding colonies, tissue seep; guild-shaped bacteria | `src/render/MachineModels.ts`, `src/render/MachineViews.ts` | Original, procedural composites | Project's own |
| Fermentation Basin hall (M3): floor, haustra wall ring with west mouth and south gate, dome, shelves, ramps, crypt folds, south tease tunnel, domed fermentation chamber (plinth, honey ribs, crown chimney, translucent dome with glowing liquid), bubble-pool rims, inlet orifice, vein glow mask | `src/data/basin.ts`, `src/render/BasinScene.ts` | Original, procedural geometry (lathe/torus/sphere/rounded boxes) + hash noise | Project's own |
| Basin crypt columns (two-LOD instanced gradient capsules sharing the villus sway program), honey light shafts + teal bubble-pool glow (one additive mesh), rising bubbles and motes (Points), south gate ring and membrane | `src/render/BasinScene.ts` | Original, procedural | Project's own |
| Stage 3 machine models: fermenter (bell chamber with liquid, SCFA spout, gas chimney), enzyme gland (violet vesicle pods), gas vent (fluted chimney), routing valve (sphincter) with a live per-instance aperture ring (valves and vents), SCFA uptake socket | `src/render/MachineModels.ts`, `src/render/MachineViews.ts` | Original, procedural composites | Project's own |
| Peristaltic tissue squeeze (vertex shader branch of the shared tissue material) | `src/render/Materials.ts` | Original | Project's own |
| Regional map (inline SVG) and neural log panels | `src/ui/RegionMap.ts`, `src/ui/NeuralLog.ts` | Original | Project's own |
| Pre-story silhouettes (host, treatment, fading microbe lights, engineer) | `src/ui/Screens.ts` (inline SVG) | Original | Project's own |
| Resource glyphs (Unicode symbols ⬢ ▲ ● ≋ 💧 ❖ …) | `src/data/resources.ts` | System fonts, no font files | n/a |
| Distal colon + Waste Outlet scenery (healing arch, neural pulse beads, crypts, flora, drain, signpost glyph geometry), pathogen silhouettes, mucus films/coats, white blood cells, Stage 4 machine models, acid seep (M4) | `src/render/DistalScene.ts`, `src/render/PathogenViews.ts`, `src/render/MachineModels.ts`, `src/render/NicheScene.ts` | Original procedural geometry (three.js primitives, lathes, merged parts) | Project's own |
| Stage 5 machine models (M5): reserve vault (multi-lobed bladder, fill marks, live fill column and reserve band), nutrient mixer (interleaved lobes, orbiting pale-rainbow orbs), regulator (synapse cluster with a directional light signal), adaptive regulator (branching crown with a forecast indicator); reinforced membranes; dotted neural lines; final-test console crown | `src/render/MachineModels.ts`, `src/render/MachineViews.ts`, `src/render/MembraneViews.ts`, `src/render/ToolViews.ts`, `src/render/DistalScene.ts` | Original, procedural composites | Project's own |
| Neural Adaptations panel, regulator rule editor, lore snippets text | `src/ui/Adaptations.ts`, `src/ui/Inspector.ts`, `src/data/lore.ts` | Original | Project's own |
| UI styling | `src/ui/styles.css` | Original | Project's own |
| Ending (M6): abstract host silhouettes (walking outside, sharing a meal) and sun glow, inline SVG; nutrient droplet (one sphere mesh); recovery-pulse title animation (CSS); final-test timeline, console and results panels | `src/ui/Screens.ts`, `src/app/Ending.ts`, `src/ui/Hud.ts`, `src/ui/FinaleConsole.ts`, `src/ui/styles.css` | Original | Project's own |
| **Audio (M7): every sound** — one-shots (germination swell, first-connection glass chime, nutrient ticks, bubble plops, membrane stretch, valve squish, beacon charge shimmer, immune dispatch, engulf gloop, patch-healed bells, UI click, gentle “invalid” two-note, demolish sigh, neural chirps, soft alert bells, six stage motifs, heartbeat), loops (fluid rush, flora shimmer, four region textures, four machine-family loops) and the adaptive generative score (pad, bass pulse, arpeggio, bell melody, high line, final-test drone and pulse) | `src/audio/Synth.ts`, `src/audio/Music.ts`, `src/audio/AudioDirector.ts` | Original, synthesised in code at runtime (additive bells, recursive sines, filtered seeded noise, oscillators) — no sample files | Project's own |
| M7 visuals: soft bloom post pass, world-pulse ring (menu living pulse, gate pulses, Stage 5 whole-world neural pulse), healing roots around colonies, tissue/machine rim translucency, empty-link dashes, colour-blind stripe patterns, demolition shrink, menu microbe | `src/render/PostFX.ts`, `src/render/WorldPulse.ts`, `src/render/HealSeeds.ts`, `src/render/Materials.ts`, `src/render/MembraneViews.ts`, `src/render/MachineViews.ts`, `src/app/GameApp.ts` | Original, procedural shaders/geometry | Project's own |
| M8 save-slot screen (slot list, confirmations, storage notice), pause save info, context-loss text | `src/ui/SlotsScreen.ts`, `src/ui/Screens.ts`, `src/ui/styles.css` | Original | Project's own |
| M9 art pass: glass-organism machine shells (fresnel glass, glint, live emissive liquid + bubbles shader), lattice arches and root legs, enzyme crystals, shield crest with clover emblem, stacked beacon lobes in a cage, cute microbe faces (shader-drawn eyes/mouth/blush, no textures), fluffy white blood cells, glass link tubes with bead chains, ground scatter (moss tufts with glowing bulb sprouts, violet crystal clusters), luminous cyan floor streams, warmer palette/fog/exposure | `src/render/Materials.ts`, `src/render/MachineModels.ts`, `src/render/MachineViews.ts`, `src/render/MembraneViews.ts`, `src/render/PathogenViews.ts`, `src/render/Scatter.ts`, region scenes, `src/app/GameApp.ts` | Original, procedural geometry and shaders (no image, model or texture files) | Project's own |
| M10 art fidelity pass: cavern dressing (arched alcove tunnels cut into each hall wall with nested rib arches, coral villi on walls/floor band/alcoves, tissue mounds, branching floor vessels, alcove haze cards and slanting backlight shafts, bubble sprite and floating bubbles/spores), wet-floor/vessel/haze tissue shading (value noise), luminous coral villus shading, glass-liquid basin chamber and distal healing arch (glass tube + cell lattice), deeper glowing liquids, gentler status tints, glowing root pads, bigger microbes, spiky white blood cells, post grade (saturation, warm lift, vignette), hotbar machine glyphs (inline SVG) and checklist ticks | `src/render/Cavern.ts`, `src/render/Materials.ts`, `src/render/PostFX.ts`, region scenes, `src/render/MachineModels.ts`, `src/render/MachineViews.ts`, `src/render/MembraneViews.ts`, `src/render/PathogenViews.ts`, `src/ui/MachineIcons.ts`, `src/ui/Hud.ts`, `src/ui/styles.css` | Original, procedural geometry, shaders, `DataTexture` sprite and inline SVG (no image, model or texture files) | Project's own |
| Fonts | — | System font stack only (no font files shipped or fetched) | n/a |

There are no image, model, audio or font files in `public/assets/`: all audio is synthesised at runtime from code (no CC0 files were needed).

M8, M9 and M10 added no bundled asset files (the M9/M10 art passes are procedural geometry, shader code and inline SVG only; `docs/reference/art-target.png` is the owner's reference image, repository-only, not shipped).
M8 note: Repository-only test data (not shipped): `src/tests/fixtures/save-v7-stage2.json`
— a v7 save file generated by this game's own Stage 1 reference run (migration fixture, project's own).
Screenshots in `docs/screenshots/` are captures of this game.

## Third-party code bundled in the build

| Package | Version | Licence |
|---|---|---|
| three (incl. `examples/jsm` Octree, Capsule, BufferGeometryUtils, RoundedBoxGeometry) | 0.187.0 | MIT |

Development-only tools (not shipped): Vite, TypeScript, Vitest, Playwright, @types/*.
Agent tooling committed for later sessions: `.agents/skills/opengame-performance` (OpenGame skill,
see its own headers), not part of the build.
