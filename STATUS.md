# Campaign implementation and checks

Private playtest build. The full release checklist remains open.

| Plan area | Implemented | Outstanding or simplified |
|---|---|---|
| 0–5, setting and controls | First-person movement, four districts, gate travel, intro, shortcuts and atlas | Shared floor plan with district-specific landmarks, flat navigation, no acid flood or sloped ground |
| 6–7, economy | 13 materials, constituent tracking, typed ports, recipes, storage, pressure, colonies, integrity, 12 adaptations | Shared fittings and models. No complete per-material accounting report |
| 8–9, events and immunity | Eleven host events, forecasts, immunity orders, emergency dispatch, mucus and spread | Patch variants share art. Immune movement uses arcs. Event scoring uses end-state checks |
| 10, factory tools | Valves, regulators, adaptive forecasts, blueprints, undo, field plans, flow map, live microscope, supply trace and stash | One preset plus manual rules. No complete waypoint or alert cooldown system |
| 11, campaign | Six gates, hold counters, final rolling evaluation, failure summary, retry, ten optional requests, four-district finale and sandbox | Ending uses an in-engine tour. No separate authored ending scene |
| 12–16, presentation and persistence | Local shaders, procedural audio, narration, captions, settings, remaps, three slots and JSON backups | Compatibility uses baked sprites. Hotkey hints show defaults. Full accessibility and quality matrix pending |
| 17–20, handover | Source, web build, credits and tests | No full TypeScript typecheck, GPU profiling, multi-browser certification or complete manual campaign |

## Balance decisions

The first meal supplies 90 food and 55 water over one minute. The opening distributor connects water to the generalist and digester. Twelve sugar in the digester and eight in the colony are a one-time reserve. Basic digestion processes 1.2 food/s with 0.05 water/s. The initial districts suppress growth by 0.10 per patch per second with a feeding colony, including during recovery from high bloom. A second distal sugar outlet avoids backing up the lipid supply. The first targeted order remains available even after passive clearance. Districts wait for first entry before background simulation. Construction plans use normal placement checks with district-wide reach. The scripted run is faster than the 45–70 minute first-player target. That target still needs real playtesting.

## QA

Node 24 ran 21 tests, including 10 legacy and shared checks and eleven campaign checks. The reference factory uses build and link commands with normal harvesting. It opens chapters 2–6 at 56.25, 221, 386.75, 683.75 and 750 simulated seconds. It spends one charged order. With the forest paused during dinner it fails. Restoring the pre-test state and reloading during sleep wins without intervention. The stress fixture runs 2,400 ticks with 150 machines and 250 links, eight save round trips and inventory checks. It bypasses pad geometry to isolate the simulation.

Browser smoke checks covered loading a forest save, production inspection, a fresh second slot, starter layout cost, delivery, time controls and the atlas. Full visual performance on a gaming GPU and actual download/import file-picker behaviour remain unverified. The sign-in screen protects the private hosted build.


## Private playtest 8

Browser checks on the compatibility path covered a third slot, reload, microscope pause, harvest, a paid collector-to-digester link, digestion at 1.2 food/s, request progress and placing a vacuole. The automated run covers the opening request with real production. Other request counters use synthetic rates for boundary checks. Full manual balance testing of all ten remains open.

The scene smoke test constructs and animates 29 organisms, gel, immune patrols and all four environments, then returns to the Cradle. It checks geometry and transforms for non-finite values. The separate Mesa check compiles the terrain, tissue and mucus shaders including instanced variants. This leaves visual verification on a hardware WebGL2 device, the final camera cuts and subjective pacing for desktop playtesting.

```sh
node_modules/.bin/esbuild scripts/scene-check.ts --bundle --platform=node --outfile=/tmp/gut-scene-check.cjs
node /tmp/gut-scene-check.cjs
python3 scripts/shader-check.py
```

## Playtest 9

25 passing tests. The four new checks cover charge, persistence and stacking, production across 60 boosted ticks, repairs and pathogen suppression, and frame interpolation. Browser checks covered both reflexes, carrying a second charge, restoring a slot, and clearing a fibre blockage with the new routing menu. The scene test passed across all four regions. Dedicated GPU performance remains unmeasured.
