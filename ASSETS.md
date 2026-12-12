# Asset register

Every bundled asset, its origin and licence. Policy (docs/DECISIONS.md): original/procedural by
default; CC0 assets allowed if reachable, each logged here. No external requests at runtime.

## Shipped content (M0–M1)

| Asset | Where | Origin | Licence |
|---|---|---|---|
| Controller test-arena geometry (test fixture only, not rendered in the game since M1) | `src/world/TestArena.ts` | Original, generated in code | Project's own |
| Safe Niche chamber: floor, folded wall ring, dome, shelves, ramps, outlet tunnel, inlet orifice, vein glow mask, healing tint shader | `src/data/niche.ts`, `src/render/NicheScene.ts`, `src/render/Materials.ts` | Original, procedural geometry + hash noise | Project's own |
| Outlet ring landmark and sealed membrane, gold inlet beam, meal fragments | `src/render/NicheScene.ts` | Original, procedural | Project's own |
| Villus fringe (instanced capsules, vertex-shader sway), drifting motes, soft sprite (`DataTexture`) | `src/render/NicheScene.ts` | Original, procedural | Project's own |
| Living machine models: collector, digester, vacuole, starter colony, relay, distributor, uptake socket, fibre overflow, waste drain; port buds/collars; bacteria; vacuole fill; pathogen blob | `src/render/MachineModels.ts`, `src/render/GeometryKit.ts` | Original, procedural lathe/sphere/capsule/torus composites | Project's own |
| Machine breathing/peristalsis/germination shader, status icon atlas (canvas-drawn glyphs), contact-shadow disc, biomass motes | `src/render/Materials.ts`, `src/render/MachineViews.ts` | Original, procedural | Project's own |
| Membrane tubes with flow bands, packets, first-connection pulse; tool ghosts and highlights | `src/render/MembraneViews.ts`, `src/render/ToolViews.ts` | Original, procedural | Project's own |
| Pre-story silhouettes (host, treatment, fading microbe lights, engineer) | `src/ui/Screens.ts` (inline SVG) | Original | Project's own |
| Resource glyphs (Unicode symbols ⬢ ▲ ● ≋ 💧 ❖ …) | `src/data/resources.ts` | System fonts, no font files | n/a |
| UI styling | `src/ui/styles.css` | Original | Project's own |
| Fonts | — | System font stack only (no font files shipped or fetched) | n/a |

There are no image, model, audio or font files in `public/assets/` yet.

## Third-party code bundled in the build

| Package | Version | Licence |
|---|---|---|
| three (incl. `examples/jsm` Octree, Capsule, BufferGeometryUtils, RoundedBoxGeometry) | 0.187.0 | MIT |

Development-only tools (not shipped): Vite, TypeScript, Vitest, Playwright, @types/*.
Agent tooling committed for later sessions: `.agents/skills/opengame-performance` (OpenGame skill,
see its own headers), not part of the build.
