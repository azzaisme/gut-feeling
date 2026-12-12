# Asset register

Every bundled asset, its origin and licence. Policy (docs/DECISIONS.md): original/procedural by
default; CC0 assets allowed if reachable, each logged here. No external requests at runtime.

## Shipped content (M0)

| Asset | Where | Origin | Licence |
|---|---|---|---|
| Test-arena geometry (floor, folds, steps, stair, ramps, ledges) | `src/world/TestArena.ts`, `src/render/SceneBuilder.ts` | Original, generated in code at runtime | Project's own |
| Tissue vertex colouring (peach/coral mottling) | `src/render/SceneBuilder.ts` | Original, procedural hash noise | Project's own |
| Villus forest (instanced capsules with vertex-shader sway) | `src/render/SceneBuilder.ts` | Original, procedural | Project's own |
| Drifting motes and their round sprite (16×16 `DataTexture`) | `src/render/SceneBuilder.ts` | Original, generated in code | Project's own |
| Glowing microbe beacon | `src/render/SceneBuilder.ts` | Original, procedural | Project's own |
| UI styling | `src/ui/styles.css` | Original | Project's own |
| Fonts | — | System font stack only (no font files shipped or fetched) | n/a |

There are no image, model, audio or font files in `public/assets/` yet.

## Third-party code bundled in the build

| Package | Version | Licence |
|---|---|---|
| three (incl. `examples/jsm` Octree, Capsule, BufferGeometryUtils) | 0.187.0 | MIT |

Development-only tools (not shipped): Vite, TypeScript, Vitest, Playwright, @types/*.
Agent tooling committed for later sessions: `.agents/skills/opengame-performance` (OpenGame skill,
see its own headers), not part of the build.
