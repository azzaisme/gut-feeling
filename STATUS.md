# STATUS

> **M13 report for the parent session** (send_message was refused: the parent session requires a trusted device).
> Branch `claude/m13-render-audit`, pushed, no PR. Method: `docs/RENDER_AUDIT.md` *Findings* written before any fix
> (debug hooks `renderAudit()`/`renderTweak()`, `scripts/m13-probe.mjs`, `m13-ab.mjs`, `m13-imgstats.py`,
> `m13-crop.py`, `m13-dpr-check.mjs`, `seamStats()`), then **10 fix commits**, each with a before/after crop in
> `docs/screenshots/m13-audit/` and a *Fix log* entry (root cause → fix → evidence → cost):
> 1 normals (`smoothNormals` weld; walls were triangle soups, `wobble` left UV seams: 2.4–3.4 k seam positions →
> ≤ 16 per region) · 2 per-tier tessellation factories (Low 0.5 / Medium 0.75 / High 1.25 + size cap;
> `MachineModelsLow.ts` deleted) · 3 LOD (3-bucket villi, scatter near/far, view-cone re-packing) · 4 Neutral tone
> mapping, exposure ×1.15, bloom on the brightest channel (knee 0.82–1.0) at 0.34 instead of 0.62, RGBA8 scene target
> (was double sRGB-encoded) · 5 tinted highlights + hue-preserving emissive limiter · 6 procedural PMREM IBL per
> material family (three 0.187 ignores `material.envMapIntensity` under `scene.environment`, so it is assigned per
> material), flesh/frame/metal/glass/jelly ranges, real metal tool · 7 FXAA in the composite for Low/Medium (Low had no
> AA at all), MSAA ×4 High · 8 High native to DPR 2, DPR watcher, first-launch tier from the GPU string (persisted,
> overridable) · 9 baked sphere-occluder + ground AO in `mergeParts` · 10 `mound/teardrop/mushroomCap` replace
> squashed spheres in scatter.
> **Numbers** (owner's viewpoints, 1280×720): Low 272 k / 367 k triangles (M12 407 k / 639 k), Medium 502 k / 623 k
> (820 k / 956 k), High 999 k / 1.26 M (1.22 M / 1.48 M); draws 64–94; programs 38; Low +1 composite pass.
> **Gates**: typecheck ok · 328 unit tests · **37/37 e2e** (m4 phase check made frame-rate independent, m1 timeout
> 180 s — the Low FXAA pass is slow on SwiftShader) · build ok · `opengame check` ok, 0 findings.
> **Honest gaps**: Iris Xe fps not measured (re-run `measure-perf.mjs --campaign4`); transparent overdraw unchanged; an
> animated violet column in the basin hero view is not attributed to a mesh (first misattributed to bloom —
> corrected in the audit); machine-model squashed spheres not converted; landmark tessellation follows the boot tier.
> Details below (*M13 render audit*) and in `docs/PERFORMANCE.md` §17.
>
> **Follow-up (owner: "look better and gloopier")** — gloop pass through the shared systems: wet clearcoat film on
> flesh/villi/microbes (Medium/High; Low keeps cheaper programs) with small bright env light windows for crisp
> glints, gummy light-through-edges, baked blobby swelling + melted base flare on machine bodies and scatter, a
> deep-wine goo puddle under every machine (+1 draw), slick wet patches on the floor. Crops:
> `docs/screenshots/m13-audit/gloop-*.jpg`; notes at the end of `docs/RENDER_AUDIT.md`.
>
> **Follow-up 2 (owner: "cover everything in mucus … kind of gross")** — shared mucus coat in every organic
> program (glossy film everywhere, thick yellow-green slime blotches, pooled undersides, slow drip trails, glistening
> highlights, milky smears on glass), mucus pools on the floor, slime drips and floor-reaching strings baked into
> machines, the chamber cage and the arch. Crops: `docs/screenshots/m13-audit/mucus-*.jpg`.
>
> **Follow-up 3 (owner: "not a texture or shader … covered in mucus" like the reference)** — mucus as geometry:
> thick goo pours following each machine's silhouette into floor puddles, goo collars under glass domes, a pouring
> curtain on the mucus gland, pearly floor slicks; a mucus material family in the shared program (no new shader).
> Medium triangles +16 % vs M13 (585 k / 721 k). Crops: `docs/screenshots/m13-audit/mucus-mass-*.jpg`.

Current milestone: **M13 Global render & geometry audit** (branch `claude/m13-render-audit`, built on M12). M12, M11, M10, M9 and M8 evidence follow the M13 section.
Evidence below is from commands actually executed on 2026-12-12 in the development container
(Linux, Intel Xeon ×4, Node 22, Google Chrome for Testing 158.0.8127.88 headless via Playwright
1.63.0, SwiftShader software WebGL — no GPU, null audio sink), plus GitHub Actions CI runs where
named. M7 … M0 sections further down are kept as history.

## Milestone overview (spec §17)

| Milestone | Status |
|---|---|
| M0 Foundation | **Implemented and tested** |
| M1 First playable | **Implemented and tested** |
| M2 Network and expansion | **Implemented and tested** |
| M3 Biological industry | **Implemented and tested** |
| M4 Recovery and immunity | **Implemented and tested** |
| M5 Automation | **Implemented and tested** |
| M6 Full campaign | **Implemented and tested** |
| M7 Presentation | **Implemented and tested** |
| M13 Render & geometry audit (owner-requested, after M12) | **Implemented and tested in this container** (see *M13 render audit*); real-GPU re-measure needed (`docs/PERFORMANCE.md` §17) |
| M12 Art pass 4 (owner-requested, after M11) | **Implemented and tested in this container** (see *M12 art pass 4*); real-GPU numbers can now be reported with Settings → Show performance |
| M11 Art pass 3 (owner-requested, after M10) | **Implemented and tested in this container** (see *M11 art pass 3*); real-GPU frame rate not measured |
| M10 Art fidelity (owner-requested, after M9) | **Implemented and tested in this container** (see *M10 art fidelity*); real-GPU frame rate not measured |
| M9 Art pass (owner-requested, after M8) | **Implemented and tested in this container** (see *M9 art pass*); real-GPU frame rate not measured |
| M8 Ship | **Implemented and tested in this container**; items that need hardware, people or browsers this container does not have are listed under *Not verifiable here* |

## M13 render audit (2026-12-13)

Global rendering and geometry quality audit, done the way the owner asked: the pipeline was investigated first
(`docs/RENDER_AUDIT.md` *Findings*, written before any fix, with evidence tools: `__gf.renderAudit()`,
`__gf.renderTweak()`, `scripts/m13-probe.mjs`, `m13-ab.mjs`, `m13-imgstats.py`, `m13-crop.py`, `m13-dpr-check.mjs`,
`seamStats()`), then fixed through shared factories / materials / render systems, **one commit per fix area**, each
with a before/after crop in `docs/screenshots/m13-audit/` and a *Fix log* entry (root cause → fix → evidence → cost).
No per-object overrides, no extra lights, bloom *reduced*. Programs stay **38** (nothing compiles during play).

| # | Area | Root cause found | Fix (shared system) |
|---|---|---|---|
| 1 | Normals | wall builders emitted triangle soups (facet normals); `wobble()` left UV-seam creases | `smoothNormals()` (weld by position, 70° crease) in GeometryKit; seams 2 455–3 450 → ≤ 16 per region |
| 2 | Tessellation | literal segment counts; Medium/Low read a 787-line halved copy; landmarks fixed per tier | factories `sphere/torus/capsule/cylinder/cone/latheOf/tube/strut` × tier scale (0.5/0.75/1.25) + size cap; `MachineModelsLow.ts` deleted |
| 3 | LOD | villi 2 LODs 13:1 apart (popping, 490 k tris), no scatter LOD, instanced batches drew everything behind the camera | 3-bucket villi (mid LOD), scatter near/far + draw distance, view-cone re-packing |
| 4 | Tone mapping / bloom / colour space | ACES desaturated emissives; bloom knee inside the fog range; sRGB target double-encoded | Neutral tone mapping, exposure ×1.15, bloom on max channel at 0.82–1.0 and 0.34 strength, RGBA8 target |
| 5 | Emissive | white additive glints/rims/meniscus clipping to white | tinted highlights + hue-preserving soft limiter in all organic programs |
| 6 | PBR | no environment, one roughness for all, no metal | procedural PMREM IBL per material family; flesh/frame/metal/glass/jelly ranges; metal tool |
| 7 | AA | Low and Medium had none (RT path ignores canvas AA) | FXAA in the composite after tone mapping (Low/Medium), MSAA ×4 High |
| 8 | Resolution / DPR | High capped 1.75 (upscaled on 2×), DPR changes ignored, everyone on Medium | High native to 2×, DPR watcher, first-launch tier from the GPU string (persisted, overridable) |
| 9 | AO | none | baked sphere-occluder + ground-contact AO in `mergeParts` (0 runtime cost) |
| 10 | Organic shapes | squashed UV spheres in scatter | `mound/teardrop/mushroomCap` lathe factories |

**Audit correction (honest):** the first bloom A/B blamed bloom for a violet column + pink wash over the basin dome;
repeated settled captures showed that column with bloom off — it is a time-animated additive effect (F11, not yet
attributed to one mesh). All later A/Bs settle 24 frames and capture the first variant again.

**Screenshots**: `docs/screenshots/m13-audit/*` (per-fix crops, baseline captures, JSON audits),
`docs/screenshots/m13-*.png` (High, 2× DPR, same moments as M12), **`m13-hero-vs-reference.jpg`**, `m13-vs-m12.jpg`,
`m13-tiers.jpg`, `m13-compare-*.jpg`.

**Performance** — `docs/PERFORMANCE.md` §17. At the owner's real-GPU viewpoints: Low 272 k/367 k triangles (M12
407 k/639 k), Medium 502 k/623 k (820 k/956 k), High 999 k/1.26 M (1.22 M/1.48 M); draws 64–94; programs 38.
Low gains one full-screen composite (FXAA + grade). Frame rate on the Iris Xe is **not measured** here.

| Command (2026-12-13, final build) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **26 files, 328 tests passed** (new `RenderQuality.test.ts` 14: smooth normals/no seams on every scene mesh and machine model, per-tier segment counts and size caps, Low < Medium < High models, PBR family ranges + per-family IBL, metal tool parts, baked AO, GPU-string tier pick + persistence, DPR policy; scatter/cavern/tier tests updated for LOD buckets and `setTier`) |
| `npm run test:e2e` | **37 passed** (28.8 min); m8-memory geo 101 / tex 9 / prog 38 flat over 10 cycles, heap 110.6 → 111.1 MB. First full run: 35/37 — m4 asserted the order was still `travel` right after dispatch (Low on SwiftShader is slower per frame, so the 3–6 s trip can be over) and m1 hit 120 s under load; m4's check made frame-rate independent, m1 given 180 s |
| `npm run build` | JS **1,234.83 kB (355.45 kB gzip)**; test bridge absent (`grep -c runReferenceCampaign` → 0) |
| `opengame check . --build --json` (`@opengamehq/cli@0.13.19` via npx, no login/deploy) | `ok: true`, **0 findings** |

**Remaining gaps (honest)**
- **Real-GPU numbers**: the ≥ 45 fps Medium / ≥ 30 fps High targets on Iris Xe are unverified; triangles fell 35–43 %
  on Low/Medium at the owner's viewpoints but the transparent layers (20–28 per view: haze cards, shafts, motes,
  films, glass) are unchanged and are the likely fill-rate cost. Re-measure with `measure-perf.mjs --campaign4`.
- The time-animated violet column / pink wash in the basin hero view (F11) is not yet attributed to a mesh.
- Squashed spheres inside machine models (lobes, segments) were not converted to organic factories (scatter only).
- Landmark / scatter / cavern tessellation follows the tier chosen at boot (machines and LOD distances switch live).
- No real transmission/refraction: glass is fresnel + env reflection + emissive liquid; no SSAO (baked AO only);
  DOF is still the M11 distance blur.
- Low on SwiftShader is ~45 % slower per frame (the composite pass on a CPU rasteriser); two e2e assertions were made
  frame-rate independent / given more time because of it (m4 order phase, m1 tools test 180 s).
- Deferred-from-M12 items not covered by this audit (honey glass thickness, carved filigree, walkway edges, river,
  vistas, teal gumdrop microbes, held-tool hand) remain open art work.

## M12 art pass 4 (2026-12-13, owner reference `docs/reference/art-target.png`)

Fourth art pass against the reference, driven by the M11 remaining gaps, plus a release performance overlay so the
owner can report real-GPU numbers. DECISIONS.md (2026-12-13) applies: High budgets suspended, Low must stay working
and reasonably cheap, no shader compiles during play (programs stay **38**), no runtime external assets,
readability kept, no player health bar. Mid-pass the owner asked to "increase the polygon count for everything",
which is done (see 9). All evidence was produced in this container on 2026-12-13 (SwiftShader, no GPU).

**Part A — Show performance (release builds)**: Settings → *Show performance* (off by default, persisted with the
other settings) shows a corner panel: fps, frame ms p50/p95 (rolling window), quality tier, render scale and DPR,
draw calls, triangles and the GPU renderer string (`WEBGL_debug_renderer_info`, else "unknown"). *Copy stats* copies
one line with every value (clipboard API, `execCommand` fallback). The panel refreshes at most 4 Hz into a reused
values object, each value its own text node written only on change; nothing is allocated per frame
(`src/ui/StatsPanel.ts`). e2e `e2e/m12.spec.ts`: off by default, toggle shows it, values fill, Copy stats puts one
line with all keys on the clipboard, persists on → reload → on, off → reload → off.

**Part B — what changed**
1. *Fermenter / basin chamber* — one glass dome full of bright amber liquid: the caramel filigree cage now hugs the
   glass (fewer, thicker meridians and rows → big rounded openings), clearer glass above the liquid (less milky
   alpha and rim), a brighter, more saturated liquid with a hot gold core, a narrower window streak; the chamber
   liquid sits at 56–70 % of the dome, the fermenter machine always reads 45–85 % full (still following its real
   contents). Dormant frames are less chocolate-dark.
2. *Distal arch* — ~120 bulbous, wobbly lime cells bulge through a green-tinted glass tube (merged into the lattice
   draw), the tube's own liquid is dimmer and deeper green so the cells read; cells dim and the glass dulls while
   the region is damaged.
3. *Held link tool* — rebuilt after the reference: a chunky bronze barrel with brass ring bands, a raised cradle
   holding a glowing teal glass capsule (rolled toward the eye), root-like veins and a glowing front lens.
4. *Ground* — raised, rounded fleshy banks along the glowing channels (merged tissue), a glossy mirror strip and
   ripple sparkles on the water, a wetter/glossier rose floor reflection. Basin/distal channels moved from the wall
   band (where M10's floor villi hid them) onto the open floor.
5. *Scatter* — per-instance skewed size distribution, separate width/height/depth stretch, slight lean and a
   stronger tint/brightness spread.
6. *Villi* — segment ridges, grooves and displacement much fainter (smooth sausage fingers with soft bumps).
7. *Microbes* — jelly bodies (soft inner glow, pastel rim light, glint), big glossy oval eyes with two highlights,
   blush and a small smile; white blood cells share it.
8. *Post / palette* — High: MSAA ×4 (Medium/Low none), a wider four-tap far blur (22–62 m), bloom 0.62 with a lower knee,
   warm pink/peach grade.
9. *Polygon count (owner request mid-pass)* — tessellation roughly doubled in every render file (models, scatter,
   villi near LOD, cells, tool, landmarks, cavern); Low and Medium keep the M11 machine models via
   `MachineModelsLow.ts` (geometry swap by tier, same programs) and far villi keep the M11 LOD. (Medium MSAA ×2 and
   dense Medium machines were tried first; on SwiftShader they pushed two M7 e2e tests past their 60 s timeout, so
   they were dropped — M13 revisits AA and LOD globally.)

**Screenshots** (`node scripts/screenshot-m12.mjs` on the e2e build, High, 2× DPR; `node scripts/compose-m12.mjs`):
`docs/screenshots/m12-{niche,villus,basin,distal}-{unhealthy,healthy}.png`, `m12-basin-hero(.png|-unhealthy)`,
`m12-distal-hero(.png|-unhealthy)`, `m12-fermenter.png`, `m12-channel.png`, `m12-machines-{west,east,lineup}.png`,
`m12-hud(-expanded).png`, `m12-villi.png`, `m12-midground-{basin,distal}.png`, `m12-microbes.png`,
`m12-immune-cells.png`; sheets **`m12-hero-vs-reference.jpg`**, `m12-vs-m11.jpg`, `m12-compare-*.jpg` (M11 → M12).

**Performance** — docs/PERFORMANCE.md §16: draws Low 94/105, Medium 100/111, High 103/114 (basin/distal);
triangles Low 662 k/778 k, Medium 1.01 M/1.01 M, High 1.66 M/1.67 M; programs 38; heap 179–202 MB; SwiftShader
frame medians Low 300–317 ms, Medium 500–533 ms, High 950–967 ms (function only).

| Command (2026-12-13, final build d70c43f + docs) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **25 files, 317 tests passed** (M11 308 + `StatsPanel.test.ts` 3 + `ArtPass4.test.ts` 6: channel banks, scatter variation, held tool, arch cells, Low model twins + geometry swap; model triangle ceilings raised in `ArtPass.test.ts`, program keys bumped) |
| `npm run test:e2e` | **37 passed** (21.7 min) incl. new `m12.spec.ts` (Show performance toggle, Copy stats, persistence across reload) and the smoke program-count (no compile in play) check; `m8-memory` geo 100 / tex 8 / prog 38 flat over 10 cycles, heap 182.9 → 183.5 MB. An earlier full run with MSAA ×2 + dense models on Medium had 3 failures (two M7 timeouts, one M6 flake that passed on re-run) — fixed by keeping Medium on M11 models without MSAA |
| `npm run build` | JS **1,241.18 kB (351.08 kB gzip)**; test bridge absent (`grep -c runReferenceCampaign` → 0) |
| `opengame check . --build --json` (`@opengamehq/cli@0.13.19` via npx, no login/deploy) | `ok: true`, **0 findings** |

**Deferred to M13** (global rendering/geometry quality audit via shared factories and materials — the parent
session stopped M12 here; no further per-object tweaks): thick refractive "honey" glass and real transmission;
carved/pitted filigree cages; walkway raised edges and a visible river (the channels exist but floor dressing covers
them); deeper background silhouettes/vistas; teal gumdrop microbe shapes; true lens DOF; held-tool hand, wear and
metal reflections; PBR materials, AO, tone-mapping review; AA on Medium/Low and a proper LOD system (Low/Medium
currently keep M11 machine models by a geometry swap); Low triangle growth from shared landmarks/scatter/cavern.

**Remaining gaps vs the reference (honest)** — the M12 hero shots are clearly closer than M11 but still read as
a stylised low-detail game next to a painted render: no real refraction/transmission, so the domes are glowing
glass shells rather than thick sculpted honey glass; the basin cage is smoother tubes, not the reference's carved,
pitted filigree; the fermenter machine in the stress save sits dormant during events, so its frame/liquid look
dull there; the arch cells are bright but their glass is still pale; the held tool is chunkier but has no hand,
wear or metal reflections; the glowing channels exist but floor dressing still covers most of them, so the
reference's big river with raised banks is not on screen in the hero frames; walkways have no raised edges of
their own (only channel banks); background silhouettes are the M10 cavern (no deep arched vistas); microbes are cute
but not the reference's teal gumdrops; DOF is a distance blur, not a lens. Low grew to ~1.9–2.3× M11's triangles
(landmarks/scatter/cavern are shared across tiers). Real integrated-GPU frame rates remain unmeasured — the new
Show performance panel is the way to collect them.

## M11 art pass 3 (2026-12-13, owner reference `docs/reference/art-target.png`)

Third art pass against the reference, fixing the gaps from the M10 review in priority order. DECISIONS.md
(2026-12-13) applies: High budgets suspended, tiers keep working (Low cheap), no shader compiles during play
(programs stay **38**), no runtime external assets, readability kept, no player health bar. All evidence below was
produced in this container on 2026-12-13 (SwiftShader software WebGL, no GPU).

**What changed**
1. *Fermenter dome & glass* — new **organic-frame** look in the existing machine body program (parts with
   `aGlow ≥ 2`): honey/caramel colour, lighter glowing thin edges (fake transmission), warm inner light that follows
   activity, sharp wet highlights — instead of orange plastic. New **filigree cage** geometry (weaving meridians,
   bowed staggered cross-struts with rounded openings, blobby joints, thick at the base, fine at the crown) and
   tapered splayed **root legs**. Applied to the fermenter, the basin's central chamber (frame moved out of the
   tissue mesh into its own instanced frame, +1 draw; darker plinth), the immune beacon (pearl-glass cage pinched
   between bigger stacked lobes, nine roots), vacuole/vault cradles, gas-vent flutes and the distal arch lattice
   (staggered honeycomb-like cells). Mucus gland: glossy pearl bulbs on a porous, frothy base (foam bubbles and
   dark pores). Glass shell: glassy ring-rimmed bubbles in two sizes scaled in metres (no more huge bands on the
   big dome), a hot golden core in amber liquids, a tall window streak + glint highlight, sharper rim.
2. *Screen clutter* — compact HUD: objective = title + ≤ 3 checkbox rows + the current step on one line
   (`+N more · Tab`); regional health = name + one recovery bar + % (H/N/B/P/G rows, recovery/global line expand
   with **Tab**, together with the full objective hint); Biomass/AP moved to a small bottom-left pill; **icon
   hotbar** (2.7 rem icons with number badges; the selected slot's name · cost (· locked / need more Biomass)
   shows above the bar; every slot keeps name and cost in its title and aria-label; unaffordable = dimmed icon +
   dot); director captions = one short line (ellipsis, full text in the tooltip and the J log) that fades in/out
   (no animation with reduced motion); keys hint smaller (still fades on first move); smaller event result/toast.
   Nothing removed; UI scale and subtitle scale still apply. No e2e selector had to change.
3. *Mid-ground richness* — `Scatter.ts` floor layers between machines and paths: moss carpets, glowing bulb
   sprouts, small glowing mushrooms, glossy pebble cells, extra moss tufts and violet crystals, plus small glowing
   cyan **pools** merged into the tissue (stream branch, 0 draws). A finer keep-clear test (`layoutBlocked`: pads,
   shelves, ramps, sockets, inflow sockets, gas pockets, main paths, the basin chamber ring, niche spawn/starter
   machines) keeps build pads, paths and sockets clear; density follows healing; Low keeps only the moss carpets.
4. *Villi/coral* — segmented, bumpy fingers: vertex-displaced segment ridges and bumps (near LOD now 14 height
   segments, still instanced), ridge normals tilted along the axis, darker grooves, a lighter subsurface rim and
   luminous tips (no white wash).
5. *Link tube near the camera* — membrane tubes fade out within ~0.7–2.6 m of the eye (alpha, stripes included),
   so a tube passing the camera no longer fills the view with a lavender band.
6. *Item 6 (made required by the owner mid-pass)* — **Medium bloom** (cheap: eighth-resolution chain, 0.75
   strength; Low still none); **High depth haze / fake DOF** (the scene target now carries a depth texture; a
   quarter-res whole-scene blur is mixed in from ~24 m to ~70 m, so distant arches and coral soften like the
   reference); **held organic link tool** (`src/render/ToolViewModel.ts`: a caramel grip with ring bands and ribs,
   a glass chamber of glowing mint liquid with bubbles streaming to a glowing nozzle; brighter and raised while the
   link tool is active, gentle bob when walking unless reduced motion/bob is off; not a gun; Settings → *Held link
   tool* toggle, default on; hidden in menus and the ending). All on existing programs (38).

**Screenshots** (`node scripts/screenshot-m11.mjs` on the e2e build, High, 2× DPR; `node scripts/compose-m11.mjs`):
`docs/screenshots/m11-{niche,villus,basin,distal}-{unhealthy,healthy}.png`, reference-framed `m11-basin-hero.png`,
`m11-distal-hero.png` (+ `-unhealthy`), `m11-machines-{west,east,lineup}.png` (east camera moved: M10's east framing
sat inside wall villi), `m11-hud.png` + `m11-hud-expanded.png` (Tab), `m11-villi.png`, `m11-midground-{basin,distal}.png`,
`m11-microbes.png`, `m11-immune-cells.png`; sheets `m11-hero-vs-reference.jpg`, `m11-vs-m10.jpg`, `m11-compare-*.jpg`
(M10 → M11 per shot).

**Performance** — docs/PERFORMANCE.md §15 (final build): draws Low 94/105, Medium 102/113, High 105/116
(basin/distal); triangles Low 345 k/334 k (+19 % over M10), Medium 476 k/426 k, High 581 k/547 k; programs 38; heap
65–88 MB; SwiftShader frame medians Low 233–267 ms, Medium 367–383 ms (the new bloom), High 400–417 ms (function
only; real-GPU frame rates unmeasured).

| Command (2026-12-13) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **23 files, 308 tests passed** (M10 301 + `ArtPass3.test.ts` 7: post per tier (Low none, Medium cheap bloom, High bloom + haze), held tool is a camera child on the two shared programs and hides off-play/when disabled, the setting defaults on and sanitises; floor layers off pads/shelves/sockets/pockets/chamber, denser with healing and Low drops sprouts/mushrooms/pebbles, floor pools are stream geometry off pads/paths, frames marked and present on the hero machines; `ArtPass` model ceilings raised for the frame models and program keys bumped) |
| `npm run test:e2e` | **36 passed** (17.9 min) on the final e2e build (and 36 passed, 17.0 min, on the build before item 6); no behaviour assertion or selector changed; `m8-memory` geo 100 / tex 8 / prog 38 flat over 10 cycles, heap 72.1 → 72.8 MB |
| `npm run build` | JS **1,211.49 kB (346.71 kB gzip)** (+17 kB over M10), CSS 25.65 kB; test bridge absent (`grep -c runReferenceCampaign` → 0) |
| `npm run zip` / `zip:check` | `Gut_Feeling_itch.zip` 4 files, **342.2 KiB**, check exit 0 |
| `opengame check . --build --json` (`@opengamehq/cli@0.13.19` via npx, no login/deploy) | `ok: true`, **0 findings** |

**Remaining gaps vs the reference (honest)** — the frame is caramel and filigree but still reads as smooth tubes
over a dome rather than one sculpted, partly see-through honey shell (no real transmission/refraction); the basin
dome's liquid is golden but paler and less "full" than the painted one, and the glass top still slightly milky; the
distal arch reads well (lime glass + pearl cells) but its cells are less bulbous; the held tool is simpler than the
reference's (no hand, fewer details); mid-ground is much denser but the
scatter is visibly instanced and some tufts/bulbs are large close to the camera; villi segmentation is subtle at
distance; floors still lack raised path edges and strong glossy reflections; the depth haze is a blur, not a true lens DOF;
microbes/immune cells unchanged from M10. Real integrated-GPU frame rates remain unmeasured.

## M10 art fidelity (2026-12-13, owner reference `docs/reference/art-target.png`)

Second art pass, aiming to match the owner's reference as closely as possible. Per DECISIONS.md (2026-12-13) the
M7/M9 draw/triangle budgets are suspended for High; tiers still work (Low reduced), no shader compiles during play,
no runtime external assets, readability kept, no player health bar. All evidence below was produced in this
container on 2026-12-13 (SwiftShader software WebGL, no GPU).

**What changed (gap list from the M9 comparison)**
1. *Environment density and enclosure* — new `src/render/Cavern.ts` for every hall: arched **alcove tunnels** cut
   into the hall wall (real recessed vaults with nested rib arches that narrow into a glowing peach/gold haze),
   ~900–1,000 instanced **coral villi** packed on the walls, along the floor band and inside the alcoves (healthy:
   upright saturated coral/salmon with luminous rims and tips; damaged: drooping dull mauve), rounded **tissue
   mounds**, branching **red vessels** on the floor band, haze cards and slanting **backlight shafts**, floating
   **bubbles/spores**. The old dull basin crypt columns were replaced. Tissue shading: value-noise mottling (the
   stripy ceiling is gone; the vault fades into a warm haze band), a **wet rose floor** with a procedural vessel
   network and fake haze reflections at grazing angles. Collision, pads, sockets and routes untouched (decor is
   placed with the same clearance rectangles; unit tests check it).
2. *Hero machines and glow* — decorative per-model **visual scale** (fermenter ×1.32/1.6, beacon ×1.25/1.5, mucus
   gland, enzyme gland, vacuole, vault, digester, …; footprints/ports/collision unchanged, overlays scaled to
   match); deeper saturated **emissive liquids** (no longer washing out under ACES), stronger fresnel rims; thicker
   glowing lattice and root legs; **glowing root pads** instead of dark bases (dark mauve socket bases brightened;
   the contact-shadow decal no longer overdraws low bases); brighter round **bead chains**. Gentler status tints
   (dormant/damaged/asleep no longer turn machines brown) — icons, motion, red flash and closed eyes unchanged.
   The basin's central chamber is now a **glass dome with glowing amber liquid** (machine glass program, instanced
   ×1; murky when stagnant), thick lattice and root legs; the distal healing arch is a **lime-glowing glass tube
   wrapped in a cell lattice** (dull mauve when damaged).
3. *Lighting and atmosphere* — brighter rose/peach fog so distant arches glow, stronger key light for form, alcove
   haze and shafts, High bloom 0.32 → 0.55 with a lower threshold plus a grade (saturation, warm lift, vignette) in
   the existing composite pass. Medium still has no bloom (M7 measurement); Low unchanged policy.
4. *Cute microbes and scatter* — colony microbes ~2× bigger and smooth (half as many per colony), mint/lime/pink
   guild hues with faces; white blood cells are spiky fluffy puffballs ×1.4 with faces. M9 scatter kept (denser
   with healing).
5. *HUD polish (optional)* — hotbar slots carry inline-SVG machine glyphs, objective rows show ☐/☑ ticks (symbol +
   colour), rounded translucent glass panels. No information removed; no health bar.

**Screenshots** (`node scripts/screenshot-m10.mjs` on the e2e build, High, 2× DPR; `node scripts/compose-m10.mjs`):
`docs/screenshots/m10-{niche,villus,basin,distal}-{unhealthy,healthy}.png`, reference-framed
`m10-basin-hero.png`, `m10-distal-hero.png` (+ `-unhealthy`), `m10-machines-{west,east,lineup}.png`,
`m10-microbes.png`, `m10-immune-cells.png`; M9 → M10 sheets `m10-compare-*.jpg`; `m10-vs-reference.jpg` (same
composition as M9's) and `m10-hero-vs-reference.jpg`.

**Performance** — docs/PERFORMANCE.md §14 (Low/Medium/High × basin/distal stress scene): draws 88–106, triangles
284 k (Low) – 434 k (High), programs 38 (both new ones boot-compiled), heap 65–73 MB; SwiftShader frame medians
183–333 ms (function only).

| Command (2026-12-13) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **22 files, 301 tests passed** (M9 297 + `Cavern.test.ts` 4: alcoves avoid mouths, floor villi off paths/pads/mouths, tier scaling + draw count, window cut never removes floor; `ArtPass` microbe triangle cap 60 → 200, glass key v2) |
| `npm run test:e2e` | **36 passed** (16.8 min) on the final e2e build (and 36 passed, 18.1 min, on an earlier M10 build); no behaviour assertion changed; `m8-memory` geo 94 / tex 7 / prog 38 flat over 10 cycles, heap 67.0 → 67.8 MB |
| `npm run build` | JS **1,194.26 kB (340.68 kB gzip)** (+22 kB over M9), CSS 21.94 kB; test bridge absent (`grep -c runReferenceCampaign` → 0) |
| `npm run zip` / `zip:check` | `Gut_Feeling_itch.zip` 4 files, **335.7 KiB** (1,188.3 KiB extracted), check ok |
| `opengame check . --build --json` (`@opengamehq/cli@0.13.19` via npx, no login/deploy) | `ok: true`, **0 findings**; notices only (`.gitkeep` excluded, browser compatibility needs a hosted playtest, optional account integration, skills installed into `~/.claude/skills` as a CLI side effect) |

**Remaining gaps vs the reference** — no real refraction/caustics/volumetric light or depth of field (approximated);
the basin dome's liquid reads flatter and its lattice more orange than the reference's translucent caramel frame;
coral villi are smooth capsules rather than the reference's bumpy, translucent fingers; floors lack the
reference's raised path edges and strong glossy reflections; machines are scaled up but not as large as the
painted hero props; no held tool/viewmodel like the reference's gun; Medium has no bloom; Low is ~30 % more
triangles than M9 (tunable, §14). Real integrated-GPU frame rates remain unmeasured.

## M9 art pass (2026-12-13, owner reference `docs/reference/art-target.png`)

Restyle toward the owner's art target in their priority order, under the hard rule that performance beats
visuals. All evidence below is from commands run in this container on 2026-12-13 (same tools as M8;
SwiftShader software WebGL — no GPU).

**What changed**
1. *Glassy glowing machines* — the translucent sac batches are now one shared glass-organism program:
   fresnel rim, a wet glint, and an emissive inner liquid whose **level comes from the machine's real stored
   contents** and whose colour comes from its product/resource (per-instance `aFill`, written at 4 Hz), with
   rising bubbles (faster when working, dim when dormant). Empty machines show an empty glass. Fermenter = big
   amber glass dome under a 7-arch lattice on root legs; vacuole/reserve vault = clear bladders with cyan (or
   resource-coloured) liquid, cradle ribs, the vault's fill marks and reserve band kept; enzyme gland = violet
   crystal crown in a glass vesicle over coral pods; immune beacon = three charge lobes **stacked** in a glass
   envelope and lattice cage (each lights with real charge, amber while cooling down); mucus gland = pearly
   glossy lobe cluster; defensive colony = glass shield crest with a clover emblem; digester = three glass
   stomach segments in muscular rings; gas vent = glass fountain stem with ribs; collector, merger, recycler,
   mixer, regulators keep their glass sacs. Opaque bodies are glossier and more saturated with a warm rim.
   Links are clear glass tubes with a glowing **bead chain** travelling with the real flow (empty links still
   dashed, colour-blind stripes unchanged). Silhouettes, ports, status icons, germination/working/blocked
   (red flash)/dormant/demolition animations are unchanged.
2. *Palette & lighting* — tissue shader: damaged tissue dull mauve-brown, healed tissue saturated coral/rose
   (healthy/unhealthy contrast kept), large soft mottling, wetter sheen, warm amber rim/vein glow; basin and
   distal base colours moved from near-black plum to rose/coral; warmer hemisphere + amber key (same fixed
   light set); rose haze fog per region; tone-mapping exposure eases per region (no jumps; left to the ending
   tour while it runs); glowing cyan streams in every region's wall band; coral villi with mint tips.
3. *Cute microbes* — colony bacteria are chubby blobs with shader-drawn faces (eyes with highlights, blush,
   a mouth that smiles with feed and goes flat when hungry, **closed eyes when dormant**); guild hues
   mint/lime/pink/ivory; white blood cells are fluffy puffballs with faces; pathogens stay spiky plum/orange
   with no faces. Ground scatter: moss tufts with glowing bulb sprouts and violet crystal clusters (instanced,
   density by tier and by regional healing: sparse and dim when damaged, lush when healed).
HUD restyle: not done (optional). No player health bar.

**Screenshots** (`node scripts/screenshot-m9.mjs` on the M9 e2e build and, with `--prefix=m9-before-`, on the
M8 commit's e2e build; `node scripts/compose-m9.mjs`): per region unhealthy + healthy
`docs/screenshots/m9-{niche,villus,basin,distal}-{unhealthy,healthy}.png` and `m9-before-…` pairs; machines
line-up `m9-machines-{west,east,lineup}.png` (+ before); `m9-microbes.png` (+ before), `m9-immune-cells.png`;
side-by-side sheets `m9-compare-*.jpg`; reference comparison `m9-vs-reference.jpg`. The line-up uses a
screenshot-only e2e fixture (`fillMachine`) to give idle display machines a liquid level; the M8 build has no
such hook, so its line-up shows empty machines. The before set has no immune-cell shot (the M8 debug hook
does not expose patch positions; `m8-immune-dispatch.png` is the M8 equivalent).

**Performance (docs/PERFORMANCE.md §13)** — stress scene (281 structures, 247 links), M8 vs M9 same session:
draw calls Low 85/94/74 → 87/92/76, Medium 83/94/74 → 87/94/76 (worst +4.8 %, budget +10 %); triangles
+5.7 … +8.4 % (budget +20 %); programs 35 → 36 (the microbe-face program, compiled in the boot warm-up; every
e2e "no compile during play" check passes). SwiftShader frame times overlap within noise (Low · niche paired
A/B medians M8 150/200/200 ms vs M9 183/183/383 ms; CPU p95 a few ms higher in M9 runs). Cut after
measuring: glass shells on the distributor and splitter (+2 draws, Medium · basin was +9.6 %).

| Command (2026-12-13) | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **21 files, 297 tests passed** (M8 290 + `ArtPass.test.ts` 7: streams marked and off paths/pads, scatter two draws off paths and pads, denser with healing, thinner on Low, model triangle caps, glass `aFill` on every shell, three fixed program keys) |
| `npm run test:e2e` | **36 passed** (13.4 min), no assertion changed; `m8-memory` geo 91 / tex 7 / prog 36 flat over 10 cycles, heap 50.8 → 51.4 MB |
| `npm run build` | JS **1,171.87 kB (332.57 kB gzip)** (+33 kB over M8), CSS 21.21 kB; test bridge absent (`grep -c runReferenceCampaign` → 0) |
| `npm run zip` / `zip:check` | `Gut_Feeling_itch.zip` 4 files, **327.6 KiB** (1,165.8 KiB extracted), check ok |
| `opengame check . --build --json` (CLI 0.13.19 via npx, no login/deploy) | `ok: true`, **0 findings**, 3 files / 1,193,733 bytes |

**Not achieved / not verifiable here**: real integrated-GPU frame rate (needs hardware — the 30 fps floor is
still unproven on a real laptop, as in M8); the HUD icon hotbar (optional) was not done; the art is an
approximation of the reference (no refraction, volumetric light or depth of field, by design).

## M8 acceptance (spec §17 M8: “Extracted ZIP launches, no fatal console errors, complete gameplay test, all known defects and test evidence documented”)

| Criterion | Evidence | Status |
|---|---|---|
| Extracted ZIP launches (served over HTTP, not file://) | `npm run test:release`: build → `Gut_Feeling_itch.zip` → `scripts/serve-zip.mjs` extracts it into a fresh temp dir (own ZIP reader: CRC/size checked, `index.html` at the root, only relative URLs, no paths outside the root) and serves it on :4180 → `e2e-release/release.spec.ts`: menu renders (> 50 distinct colours), no test bridge, New Game → pointer lock → walk → Save Slot 2 (IndexedDB) → reload → Continue resumes. **Local Chromium: passed.** **GitHub Actions `release` job (run on commit 6112ecc and later): Chromium passed, Firefox 155 passed** (headed under Xvfb; headless Firefox on the GPU-less runner creates no WebGL context — the game then shows its “WebGL 2 is not available” error screen, recorded by the same test before the fix to the CI setup) | Pass |
| No fatal console errors | Every e2e test asserts an empty console-error list; release smoke on both browsers; screenshot run on the release build: “no console errors” | Pass |
| No external network requests | e2e `m8` “no external network requests”: all requests during load and play are same-origin, **zero requests after the menu appears**, play continues with the network switched off (`setOffline(true)`); release smoke asserts the same on the extracted ZIP; screenshot run: “no external requests” | Pass |
| Complete gameplay test | Full campaign in the browser through the stage gates (m1–m5), final test win → ending → results → credits → sandbox → menu Continue (m6), failed test → Retry → Return to Building (m6, and m8 after a reload); headless reference run Stages 1–6 | Pass (automated; no human playtest) |
| Persistence (spec §16) | `src/persistence/` + `SaveStore.test.ts` (17) + e2e `m8` (11) + `m8-memory` — see the requirement matrix | Pass |
| All known defects and test evidence documented | This section, *Release-blocking defects*, *Known issues*, *Not verifiable here* | Pass |
| Full e2e suite green 3× in a row | @@E2E3@@ | @@E2E3S@@ |

## M8 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **20 files, 290 tests passed** (M7 273 + `SaveStore.test.ts` 17: slots + metadata, quota/denied keep the previous snapshot, read-back rollback, validation before write, serialised concurrent writes, Continue skips a damaged slot, checkpoint matching, localStorage size bound + browser quota, open() fallback chain, import file checks, 11 forged imports rejected without overwrite, v7 fixture migration, migrated save simulates identically for 60 s, legacy key moved once, autosave cadence; `StateMachine` updated) |
| `npm run test:e2e` | **36 tests** (24 M1–M7 + 11 `m8.spec.ts` + 1 `m8-memory.spec.ts`). @@E2ERUNS@@ |
| `npm run test:release` (local, Chromium) | 1 passed (extracted ZIP on :4180) |
| CI `release` job (GitHub Actions, ubuntu-latest) | Chromium + **Firefox 155.0** passed (commit 6112ecc; Firefox headed under Xvfb) |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 21.21 kB (5.57 kB gzip), JS **1,138.97 kB (321.04 kB gzip)** (+25 kB over M7); test bridge absent (`grep -c runReferenceCampaign dist/assets/*.js` → 0) |
| `npm run zip` / `npm run zip:check` | `Gut_Feeling_itch.zip` **4 files, 316.5 KiB** (1,133.5 KiB extracted): `index.html`, `assets/index-*.js`, `assets/index-*.css`, `assets/.gitkeep` |
| `opengame check . --build --json` (CLI 0.13.19 via npx, no login/deploy) | `ok: true`, **0 findings**, 3 files / 1,160,929 bytes; notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest; optional account integration). Note: the CLI also installs its skills into `~/.claude/skills` as a side effect |
| `node scripts/soak.mjs … low 600` | 10 min, 0 errors, 4 save/load cycles exact (below) |
| `node scripts/screenshot-m8.mjs` | 10 screenshots from the release build, no console errors, no external requests |

## §18.3 browser end-to-end scenarios (M8 sign-off)

| Scenario | Must verify | Evidence (test / script, all executed) | Status |
|---|---|---|---|
| Fresh player | Menu → intro → pointer lock → first connection → growth → Stage 1 gate; no external instructions | e2e `m1` “fresh player…” (real clicks/keys, guided beacon, captions) and “Stage 1 gate opens from gameplay predicates”; m8 “save/resume” starts from a fresh browser (no Continue, New Game → intro). No external instructions are needed in the UI; a *human* first-time player was not available (see below) | Pass (automated); human test not done |
| Tool interaction | Build ghost, rotate, valid/invalid place, link typed ports, cancel, inspect, demolish, refund, hotbar, keyboard focus | e2e `m1` “tools: build ghost, rotate, invalid/valid place, catalogue, inspector, demolish refund, undo”, `m2` splitter link, `m3` fermenter chain + vent, `m5` regulator inspector form, `m7` Tab walk through settings, `smoke` keyboard-only menus | Pass |
| Full campaign | All stage unlocks via gameplay predicates, final test win, ending and sandbox; no debug shortcuts in production | e2e `m1`–`m5` stage gates from predicates; `m6` console Begin → six minutes → ending → results → credits → sandbox → menu Continue; headless `ReferenceRun` Stages 1–6 (gate 5 at 35.7 sim min, final test won 44.8 sim min, 0 interventions). Production build: `grep -c runReferenceCampaign dist/assets/*.js` → 0; release smoke asserts `__gf.test === undefined` | Pass |
| Failure/recovery | Starve colony, block outputs, overload pressure, pathogen bloom, recover; fail finale and retry from checkpoint | `m3` vent sealed → gas buffer fills, pressure rises, diagnostics names it, reopening recovers; `m4` patch suppression/emergency dispatch; unit `Economy`/`Stage2–5` (starvation → dormancy → recovery, blocked outputs, pressure, bloom); `m6` undersized factory fails → specific metrics → Retry (exact checkpoint) → Return to Building; **m8** the same Retry after a page reload, driven by the persisted checkpoint slot | Pass |
| Save/resume | Save with active event/order, reload, buffers/cooldowns preserved; import/export; invalid save rejected | **m8** “save/resume…”: Stage 4 factory with an *active* host event and immune orders travelling, beacon cooldowns running, player moved → Save Slot 2 → page reload → Load Slot 2 → time, RNG, Biomass, AP, every buffer, links, event phase, orders (phase/eta/t), beacons (charge/cooldown), patches, gates, finale, regional H/N/B/P/G/R **identical**, pose restored (< 5 cm, yaw exact), then 10 s more simulate on; “export…/import…” (real download; 7 invalid files rejected with the slot unchanged; a v7 file migrated and loaded); “final test saved mid-test…”; “autosave…”; “storage full…”; “storage denied…”; unit `SaveStore.test.ts` (17) | Pass |
| Browser lifecycle | Escape, alt-tab, resize, fullscreen, iframe, lost pointer lock, audio mute/unmute, reload; no stuck input or timer jumps | `smoke` lost pointer lock / blur / Esc / reload settings; **m8** “browser lifecycle” (resize 1600×900 ↔ 1280×720 buffer follows; hidden tab pauses, 2.5 s absence freezes ticks, resume adds ≤ 3 ticks, held W released while paused → player still), “itch-like cross-origin iframe” (pointer lock, Esc/Resume, fullscreen on/off, saves), “WebGL context loss” (pause + autosave + reload + Continue), “loading from the pause menu right after Esc”; `m7` audio mute/unmute (RMS 0) | Pass |
| Accessibility | Colour-independent port patterns, remap, reduced motion, keyboard panels, UI scale, subtitles, Low quality | `m7` settings test (remap with conflict, UI scale 125 %, reduced motion, large subtitles, high contrast, patterns, toggle sprint, Low — persisted and applied), `smoke` keyboard menus; M8 slot screen is buttons only (Tab/Enter, Esc = Back) | Pass (no certification claimed) |
| Stress/performance | 150 machines/250 links, many effects, all regions simulated, repeated save/load, 10-minute soak | `scripts/soak.mjs` 10 min real time (below); `m8-memory` 10 new game/load cycles; M7 Low/Medium stress measurements (PERFORMANCE.md §11) | Pass (software GPU only) |

Screenshots (spec §18.3), refreshed on the **release build** (the extracted ZIP served over HTTP; each
moment produced as a save file by the scripted reference player in the e2e build, then imported and
loaded through the release build's own Load → Import… UI — `node scripts/screenshot-m8.mjs`):
`docs/screenshots/m8-menu.png` (menu, Continue hidden in a fresh browser, storage notice),
`m8-starter-factory.png`, `m8-villus.png`, `m8-basin.png`, `m8-diagnostics.png` (Tab overlay in the
basin), `m8-distal.png`, `m8-immune-dispatch.png` (white blood cells on a distal patch, order toast),
`m8-final-test.png` (dry phase, timeline, live readiness), `m8-results.png` (passed, real stats,
“Hands off”), `m8-slots.png` (Load screen with slot metadata, Export/Import/Delete).
The first capture showed most regions black: loading a save left the player without floor collision
in later regions — a real defect, fixed (see *Defects found and fixed in M8*).

## 10-minute stress soak (spec §15.4, §18.3)

`node scripts/soak.mjs http://127.0.0.1:4173/ low 600` (e2e build, Low, 1280×720, SwiftShader).
Setup through real commands: Stage 1–5 reference campaign (gate 5 at 2145 s), stress layout and
`densify` → **281 structures, 247 links**, 12 pathogen patches, 2 immune orders. Then 600 s of
real-time play (simulation on the wall clock), the camera moved between five viewpoints in all four
regions, a sample every 30 s and a Save Slot 2 → Load Slot 2 cycle through the pause menu every 120 s.

| Measure | Result |
|---|---|
| Duration / simulated time | 600 s wall; sim 2173.75 → 2663.75 s (490 s: SwiftShader frames up to ~0.7 s, the fixed clock drops excess catch-up by design) |
| Console errors | **0** |
| Save/load cycles | 4 of 4 ok, loaded time == saved time exactly (2288.75, 2401.25, 2477.5, 2584.5 s), 3.3–4.9 s per cycle incl. the 1.1 s pointer-lock wait |
| Tick p95 (rolling, 281 structures) | 4.1–7.6 ms (max 7.6 ms; budget 8 ms) |
| Frame time (software GPU) | median of samples p50 133 ms, p95 550 ms; CPU p95 ≤ 22.7 ms |
| Draw calls | 72–102 (by viewpoint) |
| GPU resources | geometries 100 → 118/119 after the first visit to each viewpoint, then flat; textures 8 → 10, flat; programs 35 throughout |
| JS heap (after forced GC) | 101 MB at setup (reference-campaign scratch), **55.2–56.7 MB** from the first load on, no upward trend |

## Definition of done (spec §19) — content checklist

Ticked only with evidence; the spec's wording is kept.

- [x] **Title screen, opening story, skippable intro, working Continue/New Game/Settings/Credits.** — m1 fresh player + story replay; m8 Continue/New Game slot choice; m7 settings; m6 credits.
- [x] **Four distinct playable regions and waste outlet, connected gates, safe navigation and fast travel.** — m2–m4 walk-ins, m4 fast travel, screenshots `m8-villus/basin/distal`.
- [x] **All 21 catalogue machine/link entries from §6.2 plus basic distributor/relay fittings and authored tissue sockets; working recipes, ports, models, state animations and inspector information. Mixed and residual resources included.** — unit `Economy`/`Stage2–5` data and recipe tests; M7 state screenshots.
- [x] **Three beneficial guilds, defensive guild, actual growth/decline/recovery, visible ecosystem transformation.** — unit colonies/guilds; M7 unhealthy/healthy screenshots.
- [x] **All 11 host event types in §8, forecast, recovery, results and neural dialogue.** — `Stage5.test.ts` (11 events), `Finale.test.ts` dialogue.
- [x] **Residual pathogen patches, mucus defence, white blood cell targeting, charge/cooldown, emergency recovery.** — `Stage4.test.ts`, m4 e2e, `m8-immune-dispatch.png`.
- [x] **AP upgrades, all six stage gates, objective holds, automation presets, blueprint, map and diagnostics.** — `Stage3/5.test.ts`, m3/m5 e2e, `m8-diagnostics.png`.
- [x] **Final six-minute test, fail/retry/build options, real ending, results, credits and sandbox.** — `Finale.test.ts`, m6 + m8 e2e, `m8-final-test.png`, `m8-results.png`.
- [x] **Finished visual assets, lighting, materials, particles, original/licensed audio and all settings.** — M7 evidence; ASSETS.md (everything procedural/original). *Not verified:* real-GPU look/fps and a human listening pass.
- [x] **Local save slots, autosave, checkpoint, export/import, settings persistence and graceful error handling.** — M8 matrix below.
- [x] **Three.js static build with no missing assets or mandatory external services, production ZIP at archive root, README, STATUS, ASSETS, RELEASE.** — zip:check, release smoke (local + CI Chromium/Firefox), no-network test; docs present.
- [~] **Typecheck, unit tests, production build, browser smoke tests, full campaign proof, stress test and documented limitations.** — all executed and passing (above); the stress test ran on a software GPU only, so the *performance* half of it (30 fps on integrated laptops) is **not proven** — see *Not verifiable here*.

## Release-blocking defects (spec §19)

Checked against the §19 list; **none open in this container**:

| §19 blocking class | Result |
|---|---|
| Inability to start or resume | None: boot → menu on Chromium (local + CI) and Firefox (CI); resume via Continue/Load tested after reloads, context loss, mid-test. Without WebGL 2 the game shows a clear error screen with Retry/Reload instead of starting (headless Firefox on a GPU-less CI runner showed exactly that). |
| Inaccessible critical machine | None found (m1–m5 reach and use every stage's machines through real commands/UI). |
| Stage progression impossible under a sane factory | None: reference run + a non-reference Stage 1 layout pass all gates. |
| Negative/duplicated resources | None: ledger invariants every tick in the reference runs; save/load reproduces outcomes exactly. |
| Irreversible softlock in normal campaign | None known; finale failure always offers Return to Building (and Retry when the checkpoint exists). |
| Broken pointer lock | None: lock/release/refusal paths tested in page and in a cross-origin sandboxed iframe; a refused lock after Load now lands on the pause screen (fixed in M8). |
| Unhandled fatal runtime error | None observed in any test, the soak or the screenshot runs (console-error assertions everywhere). |
| Missing ending or victory condition | None (m6). |
| Save corrupting otherwise valid state | None: validate-before-write, read-back with rollback, import rejects without overwriting (unit + e2e). |
| Unlicensed bundled assets | None: all original/procedural (ASSETS.md). |
| Inaccessible mandatory input at supported resolution | None at 1280×720 (all e2e run there). |

**Not ready to call “verified for release” without the owner:** real integrated-GPU frame rate and a
human playtest have not been done (below). They are not defects found, but they are unproven.

## Not verifiable here (explicitly not claimed)

- **Real-GPU frame rate** (the binding 30 fps floor on integrated-GPU laptops, 60 fps Medium target):
  no GPU in the container; all frame numbers are SwiftShader (CPU) and only show relative cost.
  Simulation tick cost is real (p95 well under the 8 ms budget).
- **Human playtest** (spec §18.3 “test one new player”): none available; the game was played only by
  automated scripts and the reference player.
- **Firefox**: Playwright's Firefox cannot be downloaded here (network policy: `cdn.playwright.dev` →
  403). CI covers it instead: the `release` job installs Playwright's Firefox 155.0 and the release smoke
  **passed** on the extracted ZIP (boot, play, IndexedDB save, reload, Continue, no errors, no
  external requests), headed under Xvfb because headless Firefox on a GPU-less runner gets no WebGL
  context. The full 36-test e2e suite runs on Chromium only.
- **Safari / Edge / other**: untested (best effort per spec §16).
- **itch.io itself**: not uploaded (owner's Action deploys on merge to `main`; agents never publish).
  The itch player was approximated by a cross-origin, sandboxed iframe (`allow-scripts
  allow-same-origin allow-pointer-lock allow-downloads …`, `allowfullscreen`).
- **Listening test** of the audio by a person (verified by graph inspection/RMS only).

## M8 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 16 | Local save via IndexedDB (preferred) or size-bounded localStorage, versioned schema | `persistence/Backends.ts` (`IndexedDbBackend` one readwrite transaction per put, durability strict; `LocalStorageBackend` 1.5 MB/slot, 4.2 MB total; `MemoryBackend`), `SaveStore.open` fallback chain; SaveCodec v8 | unit open()/size bound/quota; e2e `kind: 'indexeddb'`; storage-denied e2e (memory mode announced) | Done |
| 16 | Three manual slots + autosave + independent pre-finale checkpoint | `SaveStore` slots `slot1–3`, `autosave`, `checkpoint`; `GameApp.captureCheckpoint` writes the checkpoint slot; `checkpointFor` matches seed/forecast/time on load | unit; e2e mid-test save → reload → Retry uses the persisted checkpoint | Done |
| 16 | Atomic write: keep last valid snapshot until the new one validates and commits | `SaveStore.saveText`: full decode → put → read back byte-identical + decodable → else restore previous/remove | unit quota/denied/verify/invalid; e2e storage full | Done |
| 16 | Autosave every 60 sim s, stage transition, finale start/result, manual menu exit; never mid-transaction | `persistence/Autosave.ts AutosavePolicy` (pure), `GameApp.maybeAutosave` (after the tick loop, i.e. between ticks — commands are atomic and applied at tick start — and no write in flight), `autosaveNow` on finale result / menu exit / context loss | unit cadence (incl. non-boundary frames); e2e 59 s → none, 60 s → 1, 121 s → 2, menu exit → 3; finale-start reason observed | Done |
| 16 | Settings stored independently | `app/Settings.ts` (own localStorage key, unchanged) | M7 e2e | Done |
| 16, 13.1 | Last saved time, success/failure feedback, slot metadata | `SlotsScreen` (stage/status, play time, saved time + “x min ago”, status line `data-result`), pause line “Last saved to Slot n … · autosave …”, HUD toasts for autosave failure/stage autosaves | e2e metadata/status assertions | Done |
| 16 | Storage denial/quota must not crash or pretend success | Results with `reason` quota/denied/invalid/verify; UI shows the message; memory mode says saves end with the tab | unit; e2e storage full (manual + autosave fail visibly, previous slot intact), storage denied | Done |
| 16 | Export Save (JSON) / Import Save (type, size, schema, version, finite numbers, IDs, references, ranges; reject without overwriting) | `SaveStore.importFile/checkImportFile/importText` → `decodeSave`; re-encoded at the current version; `GameApp.download` (Blob link) | unit 11 forged cases; e2e real download + 7 invalid files (png, broken JSON, wrong format, non-number, newer version, dangling reference, range) rejected with the slot unchanged | Done |
| 16 | Per-browser storage communicated | Menu, slot screen, RELEASE.md, README | e2e/release smoke check the notice text | Done |
| 16 | Migration test from an older fixture | `MIGRATIONS[7]` (v7 → v8 adds `player`), `src/tests/fixtures/save-v7-stage2.json` (committed, generated by the v7 build), `migrateLegacy` (old won-ecosystem key → autosave) | unit (migrates, simulates identically, legacy key moved once, invalid legacy kept); e2e imports the v7 file and loads it | Done |
| 16 | Save/load reproduces outcomes; views/collision rebuilt from canonical state | `startSession` rebuilds views and now **collision from the save's open gates**; player pose stored in the state (never read by the sim) | unit (migrated run identical 240 ticks; M6 10-min reproduction); e2e canonical-state equality + player stays grounded after load | Done |
| 13.1 | Main menu: Continue (only with a valid save), New Game (confirm overwrite / choose slot), Load | `Screens.buildMenu`, `GameApp.refreshContinue` (`latestValid` decodes), `newGame` (fresh browser → Slot 1 straight away, otherwise slot choice with inline overwrite confirmation) | e2e (Continue hidden fresh, visible after a save, picks newest; overwrite confirm/cancel) | Done |
| 13.1 | Pause: Resume, Save, Load/slots, Settings, Main menu (confirm unsaved) | `Screens.buildPause`, `updatePauseSaveInfo` (confirmation says how long since the last manual save and that the autosave keeps the run) | e2e | Done |
| 15.3 | Context loss: pause, restore/reload prompt, preserve latest save | `onContextLost` → pause + immediate autosave, overlay reports the result, Reload button; Resume refused while lost | e2e context loss → autosave → reload → Continue at the same sim time; smoke restore path | Done |
| 15.3, 18.3 | Resize, alt-tab/visibility, lost pointer lock, no stuck input or timer jumps | Existing handlers (M0–M7); verified | e2e lifecycle (rate-bounded ticks after resume, held key released) | Done |
| 16, 18.3 | iframe pointer lock/fullscreen; audio gesture | `focusSafely` (no programmatic focus inside an untouched cross-origin frame — it logged a permissions-policy error); existing lock/fullscreen/audio code | e2e cross-origin sandboxed iframe (lock, Esc/Resume, fullscreen on/off, saves); m7 audio | Done |
| 15.4 | Dispose GPU resources; memory after repeated new game/load | Existing disposal; verified | `m8-memory`: 10 cycles, geometries 90 / textures 7 / programs 35 constant, heap 49.0 → 49.9 MB; soak flat | Done |
| 16, 19 | ZIP of dist contents at root, verified by serving the extracted ZIP; no file:// | `scripts/zip.mjs`, `scripts/serve-zip.mjs`, `playwright.release.config.ts`, `e2e-release/` | local + CI (Chromium, Firefox) | Done |
| 16 | No external network dependencies during gameplay | — | e2e (offline play, zero requests after menu); release smoke | Done |
| 16 | Test Chrome and Firefox desktop; record versions, limitations, known issues | README “Browser support”, this file | Chromium 158 (local), Chromium 153 + Firefox 155 (CI release smoke) | Done for Chromium; Firefox: release smoke only |
| 16 | RELEASE.md: title, short description, controls, disclaimer, credits, itch page setup | `RELEASE.md` | — | Done |
| 0, 19 | No stale player-facing text about builds/milestones | Removed: menu “Save slots arrive in a later build…”, Stage 6 objective hint “…arrives in the next build…”, “demo beacon” in an objective hint; audit by grep of data/UI/dialogue/lore/log strings (“build”, “milestone”, “later”, “arrive”, “M[0-9]”, “demo”, “placeholder”, “TODO”) | grep audit (only code comments remain) | Done |

## Known issues / gaps after M8

- Real-GPU performance and a human playtest: see *Not verifiable here*.
- The pre-test checkpoint lives per browser and is not part of exported files: an imported mid-test
  save resumes the test, but Retry is then hidden (Return to Building still works) — stated on the
  results screen and in README.
- Saves are per browser/site; no cloud sync (by design: no accounts or servers).
- Export uses a Blob download link; a host page whose iframe sandbox lacks `allow-downloads` would
  block it (the slot screen then reports “Export failed”). itch.io's player was not tested live.
- Simulated play time is shown in slot metadata (pauses excluded); wall-clock play time is not tracked.
- In software rendering the simulation runs slower than real time when frames take > 0.25 s (the
  fixed clock drops catch-up beyond its cap by design — no spiral, no timer jump).
- Firefox is covered by the release smoke in CI only; the long e2e suite runs on Chromium.
- `opengame check` installs OpenGame skills into `~/.claude/skills` as a CLI side effect.

### Defects found and fixed in M8

1. **Loading a save in a later region dropped the player through the floor** (collision was always
   rebuilt with every gate closed): `startSession` now builds collision from the state's open gates;
   e2e asserts the player stays grounded after a load.
2. **Load from the pause menu while the browser refused pointer lock left the slot list up in the
   PAUSED state with no Resume button**: the pause screen (with the retry notice) is now shown; e2e.
3. **Inside a cross-origin iframe, menu focus logged a permissions-policy violation** before the
   player had clicked the frame: focus is skipped there until the frame has focus; iframe e2e asserts
   no console errors.
4. **The autosave could starve while commands were queued**: the first boundary rule also required an
   empty command queue; with the e2e clock frozen a queued command never drained, so the finale-start
   autosave never came (seen on the CI runner). Queued commands are not part of the state and are
   applied atomically at tick start, so the rule is now “between ticks, no write in flight”.
5. Stale player-facing text (three strings) removed.

### Test robustness fixed in M8 (CI runner is slower than the container)

- Scripted e2e runs now freeze the simulation clock *before* entering the world (m6, m8), so no
  wall-clock tick runs first and the scripted factory is identical on any machine (the undersized
  final-test prep once arrived with readiness not green on CI).
- m5 regulator test waits on a simulation-time predicate (vault past the threshold) instead of a
  fixed tick count; m7 toggle-sprint compares the controller's own speed instead of wall-clock
  distance; the lifecycle timer-jump check is rate-based.
- CI e2e job limit 20 → 40 min (the suite grew from 24 to 36 tests; ~36 min on the runner).

---

# History (M7 … M0)

## M7 acceptance (spec §17 M7 “Presentation”: audio, visual polish, settings/accessibility)

| Criterion (M7 brief) | Evidence | Status |
|---|---|---|
| Audio buses exist; mute silences all; AudioContext resumes on gesture; voice caps hold | e2e `m7.spec.ts` “audio: …”: before any click `__gf.audio().state === 'none'` (no context, no autoplay warning); New Game → `running`; master/music/SFX/neural/ambient gains all > 0; master-output RMS (AnalyserNode after the master gain) > 0; 40 bursts × 8 `tick` voices → live `tick` voices never above its cap (3), total never above the global cap (24), gap/cap refusals counted; Settings → Mute → context `suspended`, master gain < 0.001, **output RMS exactly 0**, `tick`/`chirp`/`motif`/`plop`/`germinate` all refused; unmute → `running`, sound returns; music volume 0 leaves SFX/ambient gains untouched. Unit `Audio.test.ts` (13): every cue finite/audible/≤ 0.91 peak/click-free; variants differ, generation deterministic; loops bounded; full set renders < 2.5 s (measured 242 ms); limiter per-cue cap, gap, global cap + priority stealing; music layers per stage, mood shifts, finale tension, varied melody, no failure sting; observer cues growth/links/lines/motifs from a real Stage 1 run and is silent after a reset; emitters nearest-first ≤ 4 | Pass |
| Settings persistence, keybind remap with conflict, reduced motion, UI scale, Low quality | e2e `m7.spec.ts` “settings: …”: Tab walks the settings panel; J → K remap; B → F conflict shows “already used by Link” — Cancel leaves both, Esc during capture cancels only the capture, Swap gives catalogue F and link B; Digit1 refused as reserved; UI scale 125 % (root font 16 → 20 px, menu button > 15 % taller), reduced motion, large subtitles, high contrast, patterns, toggle sprint, Low, FOV 90 → **all persist across reload**; in play the HUD hint shows “F catalogue · K log”, the caption is 27 px, F opens the catalogue (PANEL), W does not move the player behind it, Esc pauses; Reset to defaults restores keys. “toggle sprint …”: one Shift press latches the run (speed > 1.25× walk). Unit `Settings.test.ts` (+7): ranges, persistence of a rebind, conflict/swap/reserved/secondary rules, untrusted stored bindings, key labels | Pass |
| Full e2e suite ≥ 3 runs, all green | Final code, three consecutive full runs: **24 passed (6.9 min), 24 passed (7.4 min), 24 passed (7.1 min)** — 0 failed, 0 flaky, 0 retries (21 M1–M6 + 3 M7). An earlier full run on the build before the last tweaks: 24 passed (8.1 min) | Pass |
| Screenshots: every region healthy + unhealthy, machine states, menu, settings | `docs/screenshots/m7-menu.png`, `m7-settings.png`, `m7-settings-keys-conflict.png`, `m7-{niche,villus,basin,distal}-{unhealthy,healthy}.png`, `m7-stage5-world-pulse.png`, `m7-state-{dormant,working,blocked-waiting,germination,demolition}.png`, `m7-ending-pullback.png` (`node scripts/screenshot-m7.mjs`, real commands; captured on Medium while bloom was still enabled there — bloom is now High-only) | Pass |
| Perf: draw calls/triangles/programs/frame & tick p95 on Low and Medium in the stress scene vs M5/M6, ≤ 10 % draw-call regression; cut what got heavier | `docs/PERFORMANCE.md` §11: M6 commit rebuilt and measured in the same session. Draw calls **unchanged** on Low (94 / 74) and Medium (94 / 74); triangles within 1 %; programs 32 → 35 (bloom post, warmed at boot). Bloom on Medium measured +2–5 % draws but ~2× software frame time → **cut to High only** | Pass |
| Bundle size recorded; `opengame check . --build --json` | JS 1,113.96 kB (312.76 kB gzip, +49 kB over M6), CSS 20.12 kB, ZIP 308.3 KiB; OpenGame CLI 0.13.19: `ok: true`, **0 findings**, 3 files / 1,134,737 bytes | Pass |

## M7 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **19 files, 273 tests passed** (M6 253 + `Audio.test.ts` 13 + `Settings.test.ts` +7) |
| `npm run test:e2e` (full suite ×3, final code) | **24 passed (6.9 min) · 24 passed (7.4 min) · 24 passed (7.1 min)**; 3 new M7 tests (audio; settings/keybinds/accessibility/persistence; toggle sprint) |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 20.12 kB (5.35 kB gzip), JS **1,113.96 kB (312.76 kB gzip)**; test bridge absent (`grep -c runReferenceCampaign dist/assets/*.js` → 0) |
| `npm run zip` | `Gut_Feeling_itch.zip` 4 files, **308.3 KiB** |
| `opengame check . --build --json` (CLI 0.13.19 via npx, no login/deploy) | `ok: true`, **0 findings**; notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest; optional account integration) |

## M7 e2e robustness (the intermittent failure seen after M6)

Every fixed wall-clock sleep that preceded a simulation- or frame-dependent assertion was replaced
(the culprit pattern: aim with `lookAt`, sleep 250–300 ms, press E — under load no frame had run, the
aim was stale and E did nothing):
- `__gf.frames()` (frames rendered) and `settle(page, n)` in `e2e/hook.ts`: wait until *n* frames have
  run (aim, prompts, view syncs and input are processed once per frame). Used for every
  aim-then-act step in m1–m6 and for the click helper.
- Simulation-time predicates instead of sleeps: m1 growth waits for 6 s of **sim** time; m4 waits on
  the patch strength (2/s suppression), the distal arrival flags and the film/defence views; m5 waits
  on `diagnosticsOpen && neuralLines ≥ 1` / `neuralLines === 0`.
- Remaining sleeps are only Chrome's ~1 s pointer-lock re-request refusal (browser policy) and
  settling before screenshots (no assertion depends on them).

## M7 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 14 | Web Audio; unlock on Start/Resume gesture | `audio/AudioDirector.ts` (context created and resumed only inside a gesture; any pointerdown/keydown unlocks; hidden tab suspends) | e2e state `none` → `running` | Done |
| 14, 13.3 | Buses master/music/SFX/neural (+ ambient) with independent gain; genuine full mute | Bus gains → master → soft limiter → analyser → destination; mute ramps master to 0 and suspends the context | e2e RMS 0, refusals; independent bus check | Done |
| 14 | Original/licensed audio, logged | All sounds synthesised in code (`audio/Synth.ts`, `Music.ts`); ASSETS.md | `Audio.test.ts` | Done |
| 14 | Ambient: heartbeat-like rhythm, distant fluid rush, region textures, healthy flora shimmer | Heartbeat scheduled at audio time (~62 bpm, faster in the final test); fluid loop; four region loops cross-faded by the listener's region; shimmer gain from the region's recovery; basin bubble plops | unit (loops), live RMS | Done |
| 14 | Adaptive music: sparse and warm, layers at milestones, forecast/active/recovery shifts, stage motifs, final-test tension, warm ending, no failure sting | `Music.ts barNotes/tempoFor/cutoffFor/layerCount`, `AudioObserver.musicFor`; six motifs on stage unlock | `Audio.test.ts` music cases | Done |
| 14 | SFX: germination, first-connection chime, nutrient ticks, bubble plops, membrane stretch, valve, beacon charge/dispatch, engulf, UI clicks, build invalid, demolish, Biomass motes; optional neural chirps | `Synth.CUES`; `AudioObserver` diffs canonical state at sim rate (new structure, maturation, links, valve flips, beacon full, orders, suppression, patch cleared, harvest ticks, director lines, stage); UI clicks delegated on `#ui`; invalid on every rejected-action toast | observer unit test on a real Stage 1 run | Done |
| 14 | Spatialise nearby machines, distance fade, occlusion approximation, limited identical voices | Equal-power panners (inverse distance), four pooled machine emitters (nearest working, 4 Hz), −70 % gain behind region walls; `VoiceLimiter` per-cue caps/gaps + global 24 | e2e caps; unit limiter | Done |
| 12.2 | Machine states distinguishable by pattern/motion/icon/colour; blocked emits no fake production; demolition effect | Existing tint/motion/icon atlas (… ! z ✿ ▣) verified; production motes only from fed colonies, packets only from real flow; **new** demolition: the structure shrinks back into the tissue on its own instance batch | `m7-state-*.png` | Done |
| 12.2 | Empty link rendered differently from disconnected | Empty links: translucent and dashed, no packets; unlinked ports: larger dim buds/collars | screenshots | Done |
| 12.1 | Unhealthy → healthy blending per region: vertex colour/masks, foliage density, material params | Heal uniform per region (existing) + **heal roots** (6 thriving colonies per region heal the tissue around them first) + **foliage density/droop** following healing (niche fringe, distal flora; villus droop and basin bubbling existed) | `m7-*-unhealthy/healthy.png` | Done |
| 11, 12.3 | Stage 5 whole-world neural pulse | `render/WorldPulse.ts` + shared ring in tissue/villus/machine shaders: three sweeps from the healing arch through all regions at Stage 5, then a slow pulse every 24 s; a pulse from the player at every other gate | `m7-stage5-world-pulse.png` | Done |
| 12.3 | Hemispheric ambient, few key lights, ACES, rim/wrap translucency, restrained bloom Medium/High only | Existing hemisphere + one directional, ACES; **rim translucency** on tissue and machines; **bloom** (`PostFX.ts`) **High only** after measuring Medium | PERFORMANCE.md §11 | Done (bloom High-only by measurement) |
| 2, 13.1 | Menu has the living scene behind it | Withered starter niche + the last glowing microbe floating by the colony + a living pulse across the tissue every ~6.5 s | `m7-menu.png` | Done |
| 11.2 | Ending pull-back never leaves the hall (M6 shards) | `Ending.clampInsideChamber` keeps the camera inside 80 % of the region's chamber ellipsoid | `m7-ending-pullback.png` (same moment as `m6-ending-pullback.png`, t > 17 s: walls seen from inside, no shards; Medium, 44 draws, 35 programs) | Done |
| 13.3 | Volumes, sensitivity, invert Y, FOV, remappable keys with conflicts, toggle sprint, reduced motion, head bob, subtitle size, high-contrast port labels, colour-blind patterns, UI scale 85–125 %, quality, resolution scale, fullscreen; persisted separately | `app/Settings.ts`, `player/Keybinds.ts`, `ui/Screens.renderSettings` | e2e + unit | Done (fullscreen is a live toggle, not persisted: browsers allow it only from a click) |
| 13.1, 13.3 | Keyboard navigation, non-colour indicators, readable HUD at 1280×720, Esc returns control, no input leaks through panels, pointer-lock denial recovery | Panels are HTML buttons/inputs; status glyphs and resource glyphs; e2e at 1280×720; Esc paths; Input disabled outside play | e2e (m7 Tab walk, W behind catalogue, smoke keyboard menus, pointer-lock tests) | Done |
| 18.3 | E2E deterministic under load | Frame/sim-time predicates (above) | 3 full runs | Done |

## Known gaps / not done in M7

- Real integrated-GPU frame rate still not measured (SwiftShader only); bloom cost on real High-tier
  hardware unmeasured. No human listening pass yet (audio was verified by graph inspection and
  output RMS, not by ear).
- The M7 region/menu/state screenshots were captured on Medium before bloom was restricted to High
  (so they show the soft bloom); `m7-ending-pullback.png` was captured afterwards (no bloom).
- Wrap-lighting translucency is approximated with a rim term only (no wrap diffuse in the light loop).
- Fullscreen is a toggle in Settings, not a persisted preference (browsers require a click).
- Persistence (slots, autosave, import/export) remains M8.

## M6 acceptance (spec §17: “One successful and one failed/retried test on real factory; game can be played through credits and continued”)

| Criterion | Evidence | Status |
|---|---|---|
| One successful final test on a real factory | Headless `ReferenceRun.test.ts` “Final test reference run”: the Stage 1–5 reference factory (real commands) plus a Stage 6 prep (distal water reserve vault behind an **adaptive regulator** taught “Release reserve on dry forecast”), Begin at the console at t = 2298.75 s, then **no player command at all**: **won at t = 2688.25 s (44.8 sim min), 0 interventions**, last-30-s global recovery 90.7, guilds 2/2/1, every P = 0, lowest R 86.5. e2e `m6.spec.ts` repeats it in the browser through the real console UI (E, Begin, confirm). | Pass |
| One failed and retried test | Headless “undersized factory”: the same Stage 5 factory with every store's feed into the colonies cut before Begin (readiness still green) **fails**: niche hydration 95 → 26, the starter generalist and the villus fibre colony starve to vitality 0–5, protein colony unfed → *Global recovery (last 30 s avg) 71 (needs ≥ 75); Protein guild: viable fed colonies 0*. Retry restores the checkpoint exactly (time, Biomass, AP, nextId, RNG); Return to Building + reconnecting the 4 stripped links + 189 s of recovery → Begin → **won** at 54.8 sim min. e2e: fail → specific failed metrics → Retry (world/currencies/RNG equal to the moment of Begin, attempt 2) → fails identically → Return to Building (post-test world kept, scheduler back). | Pass |
| Played through credits and continued | e2e: win → ending tour (state ENDING, sim frozen) → Skip → results with real stats + achievement → Credits (disclaimer) → Back → **Continue ecosystem** (SANDBOX, optional goal in the HUD) → Esc → Main menu (no session ticking) → **Continue ecosystem** from the menu rebuilds the session from the saved winning state (SaveCodec) | Pass |

## M6 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **18 files, 253 tests passed** (M5 231 + M6 22: `SaveCodec.test.ts` 6 — exact round trip of a fresh game and the full Stage 5 factory; every 10 s of a Stage 1–4 campaign validates; a reload mid-Stage 4 reproduces 10 sim minutes exactly under the same commands/RNG; a live sim and its reloaded copy stay identical; corrupt input (not text/JSON, wrong format, > 8 MB, newer/unsupported version, missing state); 25 forged cases (currencies, buffers over/under capacity, unknown pool/machine/field, dangling link, port type, colony on a non-colony, wrong guild, rule on a non-valve, settings range, stage vs gates, gate order, forged win/sandbox, time vs tick, RNG, nextId, duplicate adaptation, bad anchor, locked region, food composition, duplicate input link) rejected · `Finale.test.ts` 12 — Begin rules, checkpoint + scheduler suspension, phase boundaries/modifiers/intake/adaptive categories, evaluation predicate, success exactly once + interventions, failure once, Retry ×3 exact, Return to Building + rebuild + win, mid-test save resumes identically, sandbox, dialogue pacing + payoff lines · `ReferenceRun` +2 · `StateMachine` +1 · `TickPerf` +1 M6) **** |
| `npm run test:reference` | Stage gates t = 182.75 / 404.25 / 722 / 1285.75 / 2144.25 s; final test (Stage 6 prep, Begin 2298.75 s) **won 2688.25 s (44.8 sim min), 0 interventions**; undersized factory fails (global 71, protein 0), rebuilt → won 3288.25 s |
| `npm run test:e2e` (full suite, run 1) | **21 passed (5.6 min) — on the build just before the droplet warm-up change; 2 new M6 tests + the 19 earlier** |
| `npm run test:e2e` (full suite, run 2) | **21 passed (5.5 min), final code** |
| `npm run test:e2e` (full suite, run 3) | **21 passed (5.6 min), final code** — the M5 regulator test passed in all three full-suite runs (it is now frozen to simulation time) |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 18.61 kB (5.05 kB gzip), JS **1,064.52 kB (294.91 kB gzip)**, +60 kB over M5; test bridge absent (`grep -c runReferenceCampaign dist/assets/*.js` → 0) |
| `npm run zip` | `Gut_Feeling_itch.zip` 4 files, **290.7 KiB** |
| `opengame check . --build --json` (CLI 0.13.19 via npx, no login/deploy) | `ok: true`, **0 findings**, 3 files / 1,083,781 bytes; notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest; optional account integration) |

## M6 performance

Headless tick during the whole final test on the reference factory (`TickPerf` M6 case): 91 structures incl. sockets, 107 links, 1559 ticks → p50 0.445 ms, **p95 0.571 ms** (budget 8 ms); the state encodes to 114 KiB in 0.8 ms and decodes + validates in 4.7 ms.
The finale adds no per-frame render cost during play (HUD panel updates at the existing ~8 Hz,
DOM writes compare-first). The ending tour adds one sphere mesh (disposed after) and raises
tone-mapping exposure; browser (SwiftShader, High, 1280×720 @2×) during the tour: 61–68 draw calls,
32 programs, heap 37.8 MB (perf overlay in `docs/screenshots/m6-ending-*.png`). **Real
integrated-GPU fps still not measured** (no GPU in the container).

## M6 tuning log (spec §18.2 step 6)

No balance value was changed for M6: the four phases use exactly the §11.1 values (Dinner +2.5
food/s per site with the 35/20/15/30 mix and +0.35 water/s; Quiet sleep food ×0.35 / water ×0.65 /
pathogen growth ×0.75; Dry/stress water ×0.35, hydration −0.15/s, demand ×1.10, pathogen growth
×1.25; Return to normal +0.5 water/s per site for 30 s) and the §11.1 pass criteria. Rationale: the
first headless measurement already met every §18.2 step 6 goal without tuning —

1. **A healthy factory wins without emergency clicks**: the reference factory passes with **0
   interventions** and a wide margin (last-30-s global recovery 90.7 vs 75; lowest region 86.5 vs 55).
2. **Storage filled before sleep/dry**: total stored water 193 → 250 and the new distal vault 68 →
   125 during Dinner (full by t = 72 s); mixed nutrient 125 throughout.
3. **Real demand consumes real buffers**: the adaptive regulator opens the distal reserve valve at
   t = 150.75 s (the dry forecast in the last 30 s of sleep) and closes it at 270.75 s; 3.16 units of
   reserve water actually flow through it during the dry spell (the vault refills behind it). The
   villus fibre vacuole is drawn down by its colony. Hydration still dips (distal 69 → 61, basin 76 → 67).
4. **Threshold regulators keep switching**: the basin gas regulator opens/closes its valve at the
   threshold four times during the test.
5. **Pathogens controlled**: max P during the test 0 (the defensive colonies and Stage 4 habits had
   cleared every patch; the scheduler — and therefore Residual bloom — is suspended).
6. **An undersized factory fails meaningfully and recovers** (see acceptance).

Campaign length: the efficient scripted player finishes at **44.8 sim min** (gate 5 at 35.7 + ~2.5 min
prep + 6.5 min test); a first-time player is slower, so the 45–70 min target is met at its low end.
Considered and rejected: making the test harsher (e.g. stronger dry modifiers) — the spec fixes the
modifiers, and the undersized run already shows the test bites when a factory has no buffers.

## M6 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 11.1 | Entry: all Stage 5 gates met again; Begin at the neural console; clear 30 s forecast outside the test | `sim/Finale.ts finaleReadinessRows/finaleStartProblem/startFinale`, `ui/FinaleConsole.ts` (checklist, six-minute table, Begin + confirm), `Gameplay.nearConsole` (E within 6 m of the console crown), `Commands StartFinale` | `Finale.test.ts` Begin rules; e2e console flow; `m6-console-readiness.png` | Done |
| 11.1 | Immutable pre-test checkpoint (world, currencies, RNG) saved after confirm | `Simulation.applyCommands` encodes the state (with the live RNG folded in) the moment StartFinale commits; `GameApp.captureCheckpoint` keeps it for the session across retries | `Finale.test.ts` checkpoint test; e2e checkpoint size | Done (in memory; M8 adds the separate persistent pre-test slot) |
| 11.1 | Regular scheduler suspended; any host event set aside without result | `HostDirector.runScheduler` (`finaleActive`), `startFinale` | `Finale.test.ts` (no event during the whole test) | Done |
| 11.1 | Four phases with exact modifiers; no secret debuffs | `data/finale.ts FINALE_PHASES`, `EventModifiers.activeModifiers` (phase-derived, never stored), `HostDirector.runFinaleSupply` | `Finale.test.ts` phase boundaries 0/90/180/270, every modifier, intake incl. the 30 s water boost, modifiers end | Done |
| 11.1, 10 | Adaptive regulators read the phases (next phase is a forecast in the last 30 s) | `Finale.finaleCategory`, `Automation.forecastCategory` | `Finale.test.ts` categories; reference run (dry preset opens at 150.75 s) | Done |
| 11.1, 13.1 | Timeline + current goal + live final-window readiness HUD | `ui/Hud.ts updateFinale` (4-segment track with marker, phase time left, goal, 4 live criteria rows, interventions) | e2e; `m6-final-test-hud.png` | Done |
| 11.1 | Evaluation at t = 360 over the previous 30 s: avg global ≥ 75, three guilds each with a viable fed colony, all P ≤ 35, no R < 55 | `Finale.runFinale` (120-sample ring), `finaleMetrics`, `evaluate` | `Finale.test.ts` predicate (each criterion flips it alone; boundary values pass) | Done |
| 11.1 | Success locks once, saves the winning state, runs the ending | `evaluate` (once per attempt; Stage 6 gate once), `GameApp.saveWinningState` (SaveCodec → localStorage, failure logged, never pretended) | `Finale.test.ts` exactly-once; e2e menu Continue | Done |
| 11.1 | Failure: specific failed metrics; Retry from checkpoint (exact restore); Return to Building (keep state, end modifiers, restore scheduler, no repeat rewards); unlimited retries | `Finale.retryFromCheckpoint` (only attempt count/history carry over), `returnToBuilding`, `Screens.renderResults` | `Finale.test.ts` retry ×3, return + rebuild + win; e2e fail → retry → return | Done |
| 11.1 | Mid-test state resumable | Finale state is canonical (`status/forecastLeft/elapsed/samples/interventions`); `SaveCodec` | `Finale.test.ts` save at t = 200 s → identical result | Done |
| 11.1 | No unskippable cinematic on repeats; optional minimal-intervention achievement | Ending Skip button / Esc always; `INTERVENTION_COMMANDS`, `minimalIntervention` (≤ 3) | e2e skip; results “Hands off” | Done |
| 11.2 | 25–40 s real-time tour of the player's actual network, brightening, host silhouette, director line, title with recovery pulse; reduced motion uses fades | `app/Ending.ts` (droplet along the busiest real membrane into the most thriving colony, orbit pull-back, exposure ramp; reduced motion: three still shots with fades), `Screens` ending overlay (SVG silhouettes, line, pulsing title) — 33 s | e2e (ENDING state, sim frozen); `m6-ending-droplet/pullback/silhouette.png` | Done (reduced-motion path not screenshotted) |
| 11.2 | Results with real stats; Continue ecosystem / Main menu / Credits | `GameApp.showResults` (simulated playtime, regions ≥ 65, viable guilds, material delivered, patches suppressed, structures grown, host events buffered, interventions) | e2e; `m6-results.png` | Done |
| 2, 13.1 | Credits incl. “A stylised fictional digestive ecosystem; not medical advice.” and asset credits | `Screens.buildCredits` | e2e (exact text) | Done |
| 11.2 | Sandbox: continues from the winning state, seeded host events, optional rotating goals, no new compulsory unlocks | `Finale.beginSandbox/runSandbox/skipSandboxGoal`, `data/finale.ts SANDBOX_GOALS` (6 goals, +10 Biomass each), HUD goal panel | `Finale.test.ts` sandbox; e2e SANDBOX state + HUD | Done |
| 15.1 | GameApp FINALE → (ENDING →) RESULTS → SANDBOX/MENU; pause/panels return to the right variant; nothing ticks behind menus/results/ending | `StateMachine` (ENDING added; PAUSED/PANEL ↔ FINALE/SANDBOX; RESULTS → FINALE/PLAYING), `GameApp.playState/watchFinale/enterWorld` | `StateMachine.test.ts` (ticking only in PLAYING/FINALE/SANDBOX); e2e (sim time unchanged during ENDING; `game()` null in MENU) | Done |
| 15.2, 16 | SaveCodec: full canonical state, runtime validation (exact key sets, finite ranges, references, discriminated machine config by definition, progression consistency), migrations hook, size bound | `sim/SaveCodec.ts` (`encodeSave/decodeSave/validateState/cloneState/MIGRATIONS`) | `SaveCodec.test.ts`: exact round trip; every 10 s of a Stage 1–4 campaign validates; reload reproduces 10 sim minutes exactly under the same commands/RNG; 25 forged/corrupt cases rejected | Done (slots/IndexedDB/autosave/import-export are M8) |
| 8.2, 8.3 | Dialogue: §8.3 lines present; before-finale line + checklist; phase lines; win/fail lines; §11 payoff moments (first glowing colony, villi upright, basin bubbling) | `data/dialogue.ts`, `Progression` | `Finale.test.ts` dialogue tests | Done |
| 8.2, 8.3 | Non-urgent warnings persist ≥ 5 s, repeats suppressed 60 s, ≥ 8 s between alerts (a waiting alert is dropped once solved) | `dialogue.ts kind` + `ALERT_RULES`, `Progression.say/when/flushPendingAlerts` | `Finale.test.ts` (all alert defs; gaps ≥ 8 s across a whole campaign) | Done |
| 18.2 | Reference run through a successful final test + an undersized factory that fails and recovers | `testing/referenceFinale.ts`, `ReferenceRun.test.ts` | numbers above | Done |
| 18.3 | Flaky e2e “a regulator configured in the inspector actually controls a flow” made deterministic | Bridge `setAutoTick(false)`: the wall-clock simulation is frozen, only `runTicks` advances it, so the vault can no longer cross the threshold between two assertions in slow software rendering | full suite twice (above) | Done |

## Known gaps / not done in M6

- Real integrated-GPU frame rate still not measured (SwiftShader only).
- Persistence beyond the win: no save slots, autosave, pre-test slot on disk, import/export (M8). The
  pre-test checkpoint lives in memory for the session; the won ecosystem is written to
  `localStorage` (key `gut-feeling.ecosystem.v7`) and offered as *Continue ecosystem*.
- No audio (M7): the ending's “music brightens” is visual only (exposure ramp, recovery pulse).
- The §11 table's *visual* payoffs for Stages 1–4 exist from earlier milestones (healing shaders,
  villus droop, basin bubbling, distal healing); M6 adds their director lines. Stage 5's
  “whole-world neural pulse” remains the console crown blaze — a world-wide pulse effect is M7 polish.
- Playtime on the results screen is simulated time (pauses excluded); wall-clock playtime is not tracked.
- The reduced-motion ending (still shots + fades) is implemented but only checked by code review.
- The efficient scripted player finishes at 44.8 sim min, just under the 45 min estimate; human
  first-time playtests are still outstanding.

## M5 acceptance (spec §17: “Rule presets actually control flows, resources conserved, all four regions meet Stage 5 readiness simultaneously”)

| Criterion | Evidence | Status |
|---|---|---|
| Rule presets actually control flows | e2e `a regulator configured in the inspector actually controls a flow…`: after the Stage 1–4 campaign, real commands grow a water vault on the niche collector, vault Emergency out → routing valve → vacuole, and a regulator; the test then uses the **real inspector form** (preset “Fill reserve first”, watched buffer, valve, threshold 30, Add rule). While the vault holds < 30 the valve is closed by the regulator and the target receives nothing; once host water lifts the vault past 30 it opens on its own and water arrives; unticking *Open* in the valve inspector is a manual override (valve stays shut, regulator waiting) until **Resume**; Tab shows the dotted neural line (≥ 1 segment) and hides it again. Headless: the Stage 5 reference run's basin regulator (“Divert gas to vent when buffer > 6”) opens and closes the gas valve repeatedly on its own (`valveFlips ≥ 2`, e.g. opened 1903.25 s / closed 1906.25 s …) | Pass |
| Resources conserved | `Stage5.test.ts`: a regulator only moves water through a valve (total unchanged, `checkInvariants` clean); mixer atomic batch, mixed alternate feed for all four beneficial colony types, Balanced fermentation (gas → SCFA, mass conserved), Efficient enzymes (yields = food digested), vault reserve/emergency out, Deep vacuoles reset never destroys contents; `checkInvariants` every 4th tick of the full Stage 1–5 reference run → no violation | Pass |
| All four regions meet Stage 5 readiness simultaneously | Headless `ReferenceRun.test.ts` Stage 5: gates t = 182.75 / 404.25 / 722 / 1285.75 / **2144.25 s (35.7 sim min, target 34–48)**; at the gate: water in storage ≥ 30, mixed nutrient in storage ≥ 30, weakest region R ≥ 65, guilds generalist + fibre + protein viable, held 15 s; stage → 6, `final-console` open; no rejected command. e2e `Stage 5 completes from gameplay predicates…` repeats it in the browser (HUD “Stage 5 complete”, neural log readiness checklist + lore) | Pass |

## M5 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **16 files, 231 tests passed** (M4 190 + M5: `Stage5.test.ts` 39 — data (machines, mixed ports, 11 events, 12 adaptations, §10 presets), vault reserve/emergency out/priority fill, reinforced links (Stage 5 lock, 3/s, cost), mixer + mixed feed in every guild, regulator thresholds + hysteresis + 1 Hz, 3 s minimum, set-rate, invalid targets (other region, missing valve, not a valve, second controller, 4-valve cap), manual override + resume + unlink revert + demolish release, preview text, adaptive forecast selection + refill, precedence manual > emergency > forecast > normal, 8-valve cap, every adaptation effect, purchase validation, one-time AP reset, Stage 5 gate predicate + hold + idempotent reward, R cap without a beneficial colony, Stress signal modifiers, distal neglect plateau, non-reference Stage 1 layout; `ReferenceRun` +1 Stage 5; `TickPerf` +1 M5; `Stage2` mixed-hook test now uses the real port) |
| `npm run test:reference` | Stage gates t = 182.75 / 404.25 / 722 / **1285.75** / **2144.25 s** |
| `npm run test:e2e` | **19 passed** (5.5 min): 3 M5 (regulator configured in the real inspector controls a flow, manual override + Resume, Tab neural lines, map zoom + filter, no new programs; Neural Adaptations purchase with confirmation; Stage 5 from gameplay predicates + readiness + lore) + 2 M4 (Stage 4 lower bound 20 min and post-Stage-4 objective title updated for M5) + 2 M3 + 2 M2 + 4 M1 + 6 smoke |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 15.42 kB (4.30 kB gzip), JS **1,004.80 kB (276.11 kB gzip)**, +57 kB over M4; test bridge absent (`grep -c runReferenceCampaign dist/assets/*.js` → 0) |
| `npm run zip` | `Gut_Feeling_itch.zip` 4 files, **271.8 KiB** |
| `opengame check . --build --json` (CLI 0.13.19 via npx, no login/deploy) | `ok: true`, **0 findings**, 3 files / 1,020,877 bytes; notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest; optional account integration) |

## M5 performance (spec §15.4 stress scene at full scale)

See `docs/PERFORMANCE.md` §9. Browser (e2e build, SwiftShader, Medium, 1280×720): Stage 1–5 reference
campaign + stress structures + the dense-link fixture = **281 structures (≈ 250 player-grown), 247
links, 12 patches, 2 immune orders** (both suppressing at the end of the window):

| Viewpoint | Draw calls | Triangles | Programs | CPU p95 | Tick p95 (browser) | Heap | Membrane meshes drawn |
|---|---|---|---|---|---|---|---|
| Distal factory | 94 | 189,618 | 31 | 26.4 ms | 7.9 ms | 57.5 MB | 1 of 4 |
| Niche automation cluster | 74 | 201,598 | 31 | 18.0 ms | 5.3 ms | 57.5 MB | 1 of 4 |
| Basin factory | 83 | 214,336 | 31 | 37.8 ms | 8.9 ms | 57.5 MB | 1 of 4 |

Headless tick (Vitest `TickPerf` M5 case: Stage 1–5 campaign + stress = **259 structures, 250 links,
10 regulated valves, ≥ 12 patches, two orders on 1174/1200 ticks**): p50 2.84 ms, **p95 3.93 ms**,
p99 4.64 ms (budget 8 ms). Same container, same session: M4 case p95 2.64 ms, M3 1.78, M1 0.96 (the
container was ~1.5× slower than during M4 — the unmodified M4 commit measured p95 3.37 ms for its own
M4 case in a side-by-side worktree run). The browser tick column is wall-clock inside SwiftShader
frames that take 200–900 ms of CPU rasterisation on the same 4 cores, so it overstates the tick;
the headless figure is the budget measurement. CPU p95 likewise includes software rasterisation
submit. **Real integrated-GPU fps still not measured.**

Link rendering (closes the M4 gap “links not measured / one merged mesh for all regions”):
membranes are now one merged mesh **per region**, frustum-culled by bounding sphere and hidden with
region culling (1 of 4 drawn at every bookmark above); only a region whose link set changed is
rebuilt; tube segments scale with length (8–24, short links far fewer vertices); reinforced links are
thicker (7 sides) and paler. Packets were already region-culled.

## Stage 5 tuning log (spec §18.2)

Reference run (`src/testing/referenceStage5.ts`, real commands, relative to the Stage 4 gate): walk to
the Waste Outlet console (+40 s); buy Permeable membranes, Deep vacuoles, Hardy symbionts; fast travel
home; niche: water reserve vault between the collector and the starter water line (reserve 30, priority
fill 30); nutrient mixer beside the drain fed by the digester's surplus through three overflow
splitters (the old sinks keep the rest) and the vault's Emergency out; mixed nutrient → a second vault
(reinforced link) → routing valve → starter colony's mixed port under a regulator (“Fill reserve
first”, above 30 → open); basin: fermenter gas → valve → vent under a second regulator (“Divert gas
to vent”, above 6 → open); Biofilm matrix; distal: a generalist colony on the SW shelf sharing the
defensive colony's sugar and water lines (spec: every region needs a living community). Habits as in
Stage 4 (beacons, repairs).

1. **Balance fix — the distal colon no longer collapses when untended** (spec §1.1 fun first /
   readable emergencies, §7.3 no forced circular dependency). Before: B 0 / P 100 about 4 min after
   opening. Now (`balance.ts`): `PATHOGENS.carryingP = 65` — natural patch growth (incl. the waste
   bonus) rests while the region's P ≥ 65, so neglect plateaus *below* the P > 70 integrity-damage line;
   `ENVIRONMENT.barrierScarFloor = 20` — pathogen/pressure drag never pulls B below 20 (healing still
   raises it). Unit test: a new game with the distal colon opened and nothing built for 900 s ends at
   50 < P ≤ 67, B ≥ 20, and mucus healing raises B from there. Spread and Residual bloom nests still
   happen; every suppression tool works as before. Consequence: the Stage 4 reference now completes at
   **1285.75 s (21.4 min)** instead of 24.6 min, because the colon recovers ~3 min sooner; the Stage 4
   reference/e2e lower bound was relaxed from 22 to 20 min (tried and rejected: plateau 70 + floor 15
   → 21.7 min, mucus coat cost 6 → 21.9 min, later authored bloom → 21.7 min — none reached 22 without
   making neglect harsher again, which is what the fix removes).
2. **R cap needs a beneficial community** (`Environment.ts`; spec §7.2 “prevent a deserted region
   looking recovered”, §6.3 “defensive guild is not one of the three diversity guilds”, §4 Stage 5
   “diverse colonies”): a region whose only fed viable colony is defensive is capped at R 55. Before
   this, the Stage 4 factory already met R ≥ 65 everywhere, guild diversity and (with one mixer) the
   storage in under a minute, so Stage 5 completed at 28.5 sim min (first measurement). With the rule
   the distal colon needs a generalist/fibre/protein colony → 35.7 min.
3. **Stage 5 authored first event: Mixed dinner** 90 s after the Stage 4 gate (`SCHEDULER`); its result
   tolerates 85 % spill (900 food per site in 90 s is beyond any digester; judged on fed colonies).
4. **Spec values kept:** vault 15 / 100 cap / 3/s ports, mixer 14 and its recipe, regulator 12 (4 valves,
   hysteresis 5, 1 Hz, 3 s), adaptive 20 (8 valves), mixed alternate 0.45 + 0.08 water, reinforced
   3/s +1 per 5 m, all 12 adaptation costs/effects, Stress signal (×1.10 demand, ×1.25 growth, +0.1/s
   pressure, 60 s), Mixed dinner (+2.5 food, +0.35 water, 35/20/15/30, 90 s), Stage 5 gate (R ≥ 65 all
   four, three guilds, 30 water + 30 mixed in storage, 15 s), +3 AP / +30 stipend.

## M5 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 6.2, 12.2 | Reserve vault: one configured resource, 100 cap, emergency reserve (Out keeps it, Emergency out draws it), priority threshold (input served first below it, also through splitters), 3/s ports; multi-lobed bladder with fill marks, live fill column and reserve band | `data/machines.ts reserveVault`, `sim/Network.ts availableForLinks/fillPriority/split`, `render/MachineModels.ts`, `MachineViews` | `Stage5.test.ts` vault tests; screenshots `m5-niche-automation.png`, `m5-regulator-inspector.png` | Done |
| 6.2, 6.1 | Nutrient mixer (0.25/0.15/0.15/0.15 → 0.60 mixed + 0.10 waste); mixed nutrient a first-class resource with pale-rainbow icon/pattern; orbiting pale-rainbow orbs while it works | `machines.ts nutrientMixer`, `resources.ts`, `MachineViews` | Mixer batch test; ledger `produced.mixed` in the reference run | Done |
| 6.2, 6.3, 7.1 | Mixed alternate feed for every beneficial guild (0.45 mixed + 0.08 water, replaces primary, mutually exclusive) via a real “Mixed nutrient in” port | `machines.ts` MIXED_POOL/mixedPort, `Recipes.colonyRecipeChoice` | Mixed feed test for starter/generalist/fibre/protein; Stage 2 test | Done |
| 6.2, 5 | Reinforced links: Stage 5 unlock, 3/s, +1 Biomass per started 5 m; R toggles in the link tool; thicker paler membrane | `Placement.validateLink`, `linkCost`, `Network.linkRate`, `LinkTool`, `MembraneViews` | Reinforced test; reference run uses one | Done |
| 10 | Regulator: watch a buffer in its region, ≤ 4 valves, below/above, threshold, open/close/set-rate, hysteresis 5, 1 Hz, ≥ 3 s between changes, one controller per valve, manual override until resumed, unlink/demolish revert to saved manual setting, control signals only | `sim/Automation.ts`, `Commands` SetRegulatorRule/RemoveRegulatorRule/ResumeValveControl, `Network.evaluateValves` | `Stage5.test.ts` regulator block; e2e M5 regulator test | Done |
| 10 | Plain-language preview of the current evaluation; editable presets incl. the §10 examples (fill reserve until 30; feed colony first when water < 8; divert gas when > 6; release reserve on dry forecast and refill) + throttle + emergency release | `Automation.explainRule/regulatorPreview`, `data/automation.ts`, `ui/Inspector.ts regulatorSection` | Preview test; e2e preview text; `m5-regulator-inspector.png` | Done |
| 10 | Dotted neural line regulator → valve in diagnostics only | `ToolViews.showNeuralLines` (one dashed LineSegments draw), `Gameplay` Tab branch | e2e: 0 segments without Tab, ≥ 1 with Tab; `m5-diagnostics-neural-lines.png` | Done |
| 10, 6.2 | Adaptive regulator (Stage 6): forecast-triggered preset switching by event category, ≤ 8 valves, emergency policy, precedence manual > emergency > forecast > normal; branching crown with forecast indicator | `Automation.tierFor/emergencyIn/forecastCategory`, `machines.ts adaptiveRegulator`, models | Adaptive tests (dry forecast releases the reserve, falls back, precedence, 8-valve cap) | Done (finale use is M6) |
| 6.4, 13.1 | Neural Adaptations menu (N): AP balance, 12 upgrades with real effects from balance data, stage prerequisites, purchase confirmation, one-time stage-6 reset/refund | `data/upgrades.ts`, `sim/Adaptations.ts`, effects in Network/Environment/Colonies/Recipes/Immunity/HostDirector/Placement/Simulation/Pools, `ui/Adaptations.ts` | One test per effect + purchase + reset; e2e purchase with confirmation; `m5-adaptations.png` | Done |
| 8.2, 8.3 | Stress signal and Mixed dinner → all 11 event types; Stage 5 line “You don't need to be everywhere at once…”, regulator preset tutorial (line + inspector form + guide steps), override/working/mixed lines, forecasts | `data/events.ts`, `EventModifiers.demand`, `data/dialogue.ts`, `Progression`, `objectives.ts` guide steps vault → mixer → mixedFeed → regulator → stage5 | Event tests; reference director keys | Done |
| 4, 7.3, 11 | Stage 5 gate: all four R ≥ 65, three guilds viable, 30 water + 30 mixed in actual storage buffers (vacuoles/vaults only), simultaneous, 15 s hold with 1 s grace; +3 AP +30; Stage 6 unlock (adaptive regulator) and the final-test console wakes with a live readiness checklist | `objectives.ts`, `Progression.storedIn/finaleReadiness`, `DistalScene` console crown, `NeuralLog` readiness | Gate tests; reference run; e2e; `m5-final-console.png` | Done (finale itself M6) |
| 13.1 | Map: zoom/pan (wheel, drag, ＋/−, arrows, 0), overlay filters (structures, storage, pathogens, defence, bottlenecks, nodes, sites), free waypoint by clicking empty map, storage fill squares and totals | `ui/RegionMap.ts` | e2e zoom + filter; `m5-map.png` | Done |
| 13.1 | Neural log: objective history, final-test readiness, tutorial reminders, lore snippets | `ui/NeuralLog.ts`, `data/lore.ts` | e2e Stage 5 test (readiness + “Symbiosis” lore) | Done |
| 18.2 | Reference run through Stage 5 with real commands, tuned to 34–48 sim min | `testing/referenceStage5.ts` | 2144.25 s | Done |
| 18.3 | One non-reference factory layout proving objectives don't depend on coordinates/IDs | `Stage5.test.ts` mirrored Stage 1 factory (other pads, swapped sockets, shifted IDs) | Stage 1 gate opens | Done |
| 15.4 | Stress scene 150 machines / 250 links / 12 patches / 2 orders; cheap link rendering | `MembraneViews` per-region meshes, `TestBridge.densify`, `TickPerf` M5 | Table above | Done (SwiftShader only) |

## Known gaps / not done in M5

- Real integrated-GPU frame rate still not measured (SwiftShader only).
- Browser stress scene reached **247** links (headless 250): the dense-link fixture runs out of free
  compatible ports within 17 m on some pads.
- The six-minute final test, checkpoint, results and ending are M6; the console shows the readiness
  checklist and says so. The adaptive regulator is unlocked and tested but nothing in the campaign
  requires it yet.
- Regulator rules are not copied by blueprints or middle-click (they reference machine IDs); valves
  and vaults copy their own settings.
- Symbiotic reserve gives vacuoles the vault's *priority-fill* policy (vacuoles already had a reserve
  threshold since M1); documented interpretation.
- Stage 4 now completes at 21.4 sim min (below the 22-minute estimate) as a consequence of the
  untended-colon plateau; spec §4 times are estimates, not timers.
- Stage 6+ meals (e.g. Breakfast) spill most food at a site whose digester already runs at the quiet
  rate (1.2 food/s per site from Stage 4) — event results report it honestly; a food vault helps.
- Save/load of the new state (regulator programmes, valve control, adaptations, reset flag) is M8; the
  state is plain serialisable data (version 6).

## M4 acceptance (spec §17: “Stage 4 completes; target selection, charge, cooldown and spread/suppression all work; emergency recovery verified”)

| Criterion | Evidence | Status |
|---|---|---|
| Stage 4 completes from gameplay predicates | Headless `ReferenceRun.test.ts` Stage 4 (real commands + a player's standing habits: dispatch charged beacons, repair damage; §18.2 step 4): gates at t = 182.75 / 404.25 / 722 / **1477.5 s (24.6 sim min, target 22–34)**; both colon regions B ≥ 65 and P ≤ 25 held 90 s; stage → 5, +3 AP, +30 stipend, `outlet-console` (Stage 5 tease) wakes; invariants every 4th tick; no rejected command. e2e `Stage 4 completes from gameplay predicates…` repeats it in the browser (gate at 1491.5 s there: the bridge run starts a few seconds later) | Pass |
| Target selection | e2e: aiming at the demo beacon selects it, M opens the map in targeting mode, clicking a ✹ patch sends a real `SendImmuneOrder` (3 cells, ETA 3–6 s, HUD “3 white blood cells, ETA …”), the cells reach the patch (`suppress`, 3 cell instances) and its strength falls; E on the beacon lists targets with ETA / expected reduction / reason. `Stage4.test.ts`: invalid (gone) and unreachable (sealed region) targets rejected with the charge untouched | Pass |
| Charge consumes real resources; cooldown; caps | `Stage4.test.ts`: +5 charge/s from enzyme 0.12 + sugar 0.15/s on the ledger, stops eating at 100, atomic (no sugar → no charge, no enzyme used); order debits 100 charge, 45 s cooldown blocks the next; one order per region, two worldwide (third rejected, its beacon keeps its charge). e2e: second order “cooling down” rejected with charge still 0; reference run: enzyme consumed > 2.4 (the demo beacon was recharged by the enzyme gland), ≥ 3 orders | Pass |
| Spread / suppression | `Stage4.test.ts`: growth `0.12(1−B/110)(1−s/110)` exact, +0.04 beside a > 90 % waste buffer, −0.06 decay at B > 65, strength ≤ 100, ≤ 8 patches per region, one per anchor; spread after P > 50 for 30 s (8 seeded, 8 taken), ≥ 60 s between spreads; never into a locked region, across a shared gate only while both barriers < 50; defensive colony −0.28/s within 10 m, capped −0.56/s, nothing at 10.6 m or unfed; mucus coat −0.12/s for 30 s then lapses | Pass |
| Emergency recovery | `Stage4.test.ts`: P > 75 for 20 s with no working beacon → director *offers* (line `emergencyOffer`, HUD “Safety net…”); never fires on its own; accepted → −15 on one patch; no new offer within 180 s; no offer while a working beacon exists | Pass |
| Integrity / repair, gift refund zero, events restore | `Stage4.test.ts`: −0.10/s at G > 75 or P > 70, −0.25/s in a flooded acid seep, +0.12/s only when not starved, dormant < 20 (status damaged), Repair 2 Biomass +30; precharged demo beacon refunds 0 and is never re-gifted, a player beacon starts empty and refunds exactly 10; Residual bloom seeds one nest in the weakest open colon region and its ×1.25 growth ends with the active phase; Dry afternoon water ×0.35 / H −0.15/s only while active | Pass |

## M4 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **15 files, 190 tests passed** (M3 161 + M4: `Stage4.test.ts` 26 — data, distal layout, defence reach, growth/decay/waste bonus/caps, defensive suppression + cap, mucus coat, spread + cooldown, locked/shared-gate rules, beacon charging, invalid targets, dispatch/suppress/retract/cooldown, caps, paths, emergency offer ×2, demo-beacon gift, integrity/dormancy/repair, acid flood, Residual bloom, Dry afternoon, Stage 4 gate, fast travel, relief outlet, diagnostics; `NicheWorld` +2 distal collision; `ReferenceRun` +1 Stage 4; `TickPerf` +1 M4) |
| `npm run test:reference` | Stage gates t = 182.75 / 404.25 / 722 (unchanged) / **1477.5 s** |
| `npm run test:e2e` | **16 passed** (3.2 min): 2 M4 (distal walk-in, map targeting, cells, inspector, rejection-before-debit, no new programs; Stage 4 from gameplay predicates with real charging) + 2 M3 (two assertions updated for M4: the distal bubble pool on the map, the Stage 4 objective title) + 2 M2 + 4 M1 + 6 smoke |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 14.50 kB (4.09 kB gzip), JS **947.79 kB (258.90 kB gzip)**, +75 kB over M3; test bridge absent (`grep runReferenceCampaign dist/assets/*.js` → 0) |
| `npm run zip` | `Gut_Feeling_itch.zip` 4 files, **255.0 KiB** |
| `opengame check . --build --json` (CLI 0.13.19, no login/deploy) | `ok: true`, **0 findings**, 3 files / 962,942 bytes; notices only |

Code splitting: not done. Every module is needed before the first playable frame (all regions are
built at boot so their programs warm up), the gzip transfer is 259 kB and the zip 255 KiB, far below
the platform limit; a split would add a request wave without shortening time to menu.

## M4 performance (spec §15.4 stress scene: four regions, 153 structures, 12 patches, 2 orders)

See `docs/PERFORMANCE.md` §8. Distal factory: **84 draws**, 178–181k triangles, CPU p95 7.3–8.6 ms,
browser tick p95 2.2–2.3 ms; basin looking into the distal colon: **93 draws**, 312–321k triangles.
**30 programs**, constant during play (e2e). Headless tick (173 structures, ≥ 12 patches, two orders):
**p95 2.22 ms**. Links in the stress scene: 105 (spec reference scene 250 — not reached by the stress
chainer; not measured). SwiftShader only: real integrated-GPU fps not measured.

## Stage 4 tuning log (spec §18.2)

Reference run (`src/testing/referenceStage4.ts`, real commands, relative to the Stage 3 gate): walk
south (~45 s), mark the strongest distal patch with the precharged demo beacon; west pad: collector →
digester (sugar/amino to the uptake sockets until their users exist), fermenter + vent over the distal
bubble pool, three water distributors, mucus gland (lipid overflow → absorption node) → mucus splitter
→ repair socket + defensive colony beside the west patch, wastes → merger → relief outlet; east pad:
enzyme gland + amino splitter (overflow → uptake A) + sugar splitters (overflow → uptake B) recharging
the demo beacon. Habits every 5 s: send any charged ready beacon at the strongest patch of the worse
colon region; repair structures below 45. The distal colon degrades to B 0 / P 100 within ~4 min of
opening (spec drag −0.003P and spread) before the factory is up; mucus (+0.30/s), sugar healing and
orders then bring it to B 100 / P 0 in ~7 min.

1. **Distal quiet composition authored 37/20/16/27** sugar/amino/lipid/fibre: lipid ≈ 0.6 × fibre so one
   fermenter's SCFA and the lipid feed one mucus gland in balance; amino just below one enzyme gland.
   Spec §7.3 allows authored composition per site. (0.30/0.20/0.15/0.35 jammed digester lobes.)
2. **A mucus coat costs 4 mucus incorporated** at the region's repair socket (spec gives the −0.12/s ×
   30 s effect but no cost): at 2 the run finished at 23.1 min with every patch permanently coated.
3. **Distal sockets and anchors placed for reach** (§18.2 step 4 “move patch anchors or provide legal
   root pads”): every initial distal/basin patch has a legal defensive spot within 10 m (unit test);
   `basin-p2` moved from z 20.5 to 14; uptake/drain/outlet sockets sit between the pads so links stay
   ≤ 18 m.
4. **One gas pocket in the distal colon** (so a fermenter there has a vent), one approved outlet
   channel on the distal floor and one in the basin besides the three in the Waste Outlet.
5. Authored first Stage 4 event: **Residual bloom 120 s after the distal colon opens** (§11 “first
   residual bloom”), nest strength 20 in the weaker colon region, contained at ≤ 50 %.

Result: Stage 4 gate at **1477.5 s = 24.6 sim minutes** (target 22–34). Unchanged from the spec: all
Stage 4 recipes and costs, beacon 0.12/0.15 → +5/s, 100 per order, 45 s cooldown, one per region / two
total, 2/s × 15 s, ETA 3–6 s, emergency P > 75 for 20 s / once per 180 s / −15, growth/decay/spread
numbers, defence 0.28 capped 0.56 within 10 m, integrity rates, quiet 1.2/0.75 per site from Stage 4,
gate B ≥ 65 & P ≤ 25 for 90 s, +3 AP/+30.

## M4 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 4, 12.1 | Distal colon: dark mauve damaged / rose-green healthy palette (healing overlay), massive healing membrane arch with travelling neural pulse, immune-entry crypts, bubble pool, flora; ≥ 3 landmarks, 2 floor pads + 2 shelves with ramps, corridor from the basin, own collector site | `data/distal.ts`, `render/DistalScene.ts`, `world/WorldLayout.distalSolids` | `Stage4.test.ts` layout; `NicheWorld.test.ts` corridor → hall → outlet walk, ramp, arch legs solid; `docs/screenshots/m4-distal-arrival.png`, `m4-distal-factory.png` | Done |
| 4, 12.1 | Waste Outlet “Point of No Return”: desaturated alcove, signposted drain (sign glyph, floor chevrons, dark particles following real drain/relief flow), raised rim, approved outlet channels, HUD place name | `DistalScene`, `DISTAL.outlet`, `OUTLET_SOCKETS`, `Gameplay.placeLabel` | `m4-waste-outlet.png`; collision test | Done |
| 7.3 | Quiet supply 1.2/0.75 per site from Stage 4; distal site authored composition; fixed sockets incl. a mucus repair socket in every region from Stage 4 | `balance.ts`, `world.ts STAGE_SOCKETS[4]`, `distal.ts sockets` | `Stage4.test.ts` sockets | Done |
| 9.1 | Patches: 3 kinds, stable id/anchor/strength/coat; growth, waste bonus, passive + early decay, defence, coats; P = capped sum/2; spread with hold, cooldown, caps, shared-gate and locked rules | `sim/Pathogens.ts`, `data/regions.ts` anchors/gates | `Stage4.test.ts` pathogen block | Done |
| 9.2 | Beacon charging from real enzyme + sugar, orders (validation before debit, cooldown, per-region and global caps, walkable spline from nearest entry, ETA 3–6 s, 2/s × 15 s, retract), emergency director-assisted dispatch (offered, labelled, once per 180 s, −15) | `sim/Immunity.ts`, `Recipes` `charge`, `Commands` | `Stage4.test.ts` immunity block; e2e M4 | Done |
| 9.3, 12.2 | Visuals: distinct opportunist/filament/biofilm silhouettes with plum bodies, orange spines and pulsing hatched halos; pearly mucus film spreading from repair sockets; pearl coats; defensive 10 m halos; ivory white blood cells (travel, squishy engulf, retract) with soft pulses; cleared patches emit a confirmation pulse | `render/PathogenViews.ts` | `m4-immune-dispatch.png`; e2e cell/film/halo counts | Done |
| 6.2, 12.2 | Mucus gland, defensive colony, immune beacon (three live charge lobes, amber while cooling), relief outlet (outlet channels only, waste/residual 1.5/s), mucus socket — real sim + models | `data/machines.ts`, `render/MachineModels.ts`, `MachineViews` | Data + relief tests | Done |
| 7.2, 5 | Integrity: G > 75 / P > 70 −0.10/s, acid flood −0.25/s (marked niche seep flooding in meals after the opening), recovery only when not starved, dormancy < 20, manual repair; acid exposure warns then returns the player to the last safe node | `Environment.runIntegrity/integrityStress/acidFlooded`, `NicheScene` acid pool, `Gameplay.footChecks` | `Stage4.test.ts` integrity + acid; diagnostics names the cause | Done |
| 8.2, 8.3 | Residual bloom (authored first Stage 4 event) and Dry afternoon in the seeded scheduler; Stage 4 director lines (arrival line of §8.3, beacon ready, order dispatched/done, spread, safety net, integrity, acid, film, defence, outlet, forecasts, stage complete) | `data/events.ts`, `HostDirector.seedBloom`, `data/dialogue.ts`, `Progression` | Event tests; reference run director keys | Done |
| 11 | Stage 4 immune tutorial: precharged demo beacon (gift, zero refund, never re-gifted, charge never duplicated); guided steps reachDistal → collector → markPatch → mucusGland → defensiveColony | `world.ts REGION_PREBUILT`, `Entities.unlockRegion`, `objectives.ts`, `Gameplay.guidedBeacon` | Gift test; e2e | Done |
| 11 | Stage 4 gate: basin + distal B ≥ 65 and P ≤ 25 held 90 s; +3 AP +30; Stage 5 tease (outlet console wakes, objective text) | `objectives.ts`, `Progression`, `Hud` (5 objective rows, ≤ limits) | Gate test; reference run; e2e | Done |
| 13.1 | Map: distal + Waste Outlet, hatched danger patch discs with orange spore icon, coat rims, defensive reach rings, order paths, beacon targeting (click patch or list with ETA/expected), safety-net accept, fast travel list; inspector beacon section with target list | `ui/RegionMap.ts`, `ui/Inspector.ts` | e2e map + inspector; `m4-map-patches.png` | Done |
| 5 | Fast-travel nodes discovered on foot in every region (incl. Waste Outlet), travel validated by the sim (no locked regions), last safe node | `world.ts TRAVEL_NODES`, `Commands DiscoverNode/FastTravel`, `Gameplay` | Travel test; e2e node discovery | Done |
| 15.4 | Stress scene with four regions, ~150 machines, 12 patches, 2 orders measured; region culling incl. basin↔distal portal; no programs compiled in play | `GameApp.cullRegions`, warm-up | Perf table above; e2e program count | Done (SwiftShader only) |
| 18.2 | Reference run through Stage 4 with real commands, tuned to 22–34 sim min | `testing/referenceStage4.ts` | 1477.5 s | Done |

## Known gaps / not done in M4

- Real integrated-GPU frame rate still not measured (SwiftShader only).
- The stress scene reaches 105 links, not the spec's 250 (the stress chainer links neighbours only).
- The reference run's immune dispatch is a scripted habit (every 5 s); patch targeting in the
  reference is “strongest patch of the worse colon region”.
- No separate “Thick cuticle” / “Immune memory” effects yet (AP upgrades are M5).
- Waste Outlet drain is a visual pit behind a raised rim (no collision hole by design).
- Pathogen kinds share one simulation (spec); kinds differ only in look.
- Fast travel is via the map list (no on-node menu); the emergency offer is accepted with H or the map.
- Save/load of the new state (orders, patches, nodes) is part of M8 persistence; the state is plain
  serialisable data (version 5).

## M3 acceptance (spec §17: “Stage 3 completes; blocking/unblocking vent changes pressure and UI correctly; actual SCFA counted”)

| Criterion | Evidence | Status |
|---|---|---|
| Stage 3 completes from gameplay predicates | Headless `ReferenceRun.test.ts` Stage 3 (real commands only, §18.2 step 3): gates at t = 182.75 / 404.25 / **722 s (12.0 sim min)**; stage → 4, +3 AP, +30 stipend, `basin-south` gate opens; no rejected command; every invariant every tick. e2e `Stage 3 completes from gameplay predicates…` repeats it in the browser (gates [1, 2, 3], HUD “Stage 3 complete ✓”) | Pass |
| Actual SCFA counted | Gate metric `scfaProduced` = ledger-produced SCFA minus the baseline recorded when Stage 3 began (`Progression.scfaProducedSinceStage3`); `Stage3.test.ts` proves 50 pre-Stage-3 SCFA do not count, 34.9 does not open the hold and 35 does | Pass |
| Pressure < 60 held 90 s with 1 s grace | `Stage3.test.ts` gate test: hold reaches 60 s, G = 60 (not < 60) breaks it after the grace, then 90 s at 59.9 completes the gate once (AP/stipend idempotent) | Pass |
| Blocking / unblocking the vent changes pressure and UI status | `Stage3.test.ts` “blocking and unblocking the vent…”: clear outlet → vent status `working`, sentence “Venting … outlet clear”, passive relief 0.15 counted, G < 5; seal (`SetMachineConfig open:false`) → vent `blocked:gas`, “Outlet sealed …”, no relief, fermenter `blocked:gas` and leaking, G rises by > 30, diagnostics names “outlet sealed” and recommends “Open the sealed Gas Vent”, director line `ventSealed`; unseal → backlog really vented (> 3 gas), G falls by > 30. e2e repeats it with the real inspector checkbox (`#insp-vent-open`), HUD Tab overlay and pressure | Pass |
| Gas conservation incl. leakage and venting | `Stage3.test.ts`: stock(gas) = produced − `leak:gas` − `vent:gas` every tick for 120 s with one vented and one leaking fermenter; `checkInvariants` (all resources) every tick of the reference run, the 2 Stage 3 fuzz seeds and the event tests | Pass |
| Blocked fermenter pauses | Full SCFA output → batch stops entirely (no gas produced, no leak); full gas buffer → leaks exactly 0.15/s and runs at the leak’s pace (activity 0.15/0.18) | Pass |
| Valve modes | Rate cap (flow ≤ cap), manual close (“Paused by valve — closed by hand”, pinches both ways) and reopen, threshold `above` with 1-unit hysteresis, `below`, high priority served first on a shared source, settings validation | Pass |
| Blueprint atomicity and stable IDs | Save copies settings but no stored resources; a failed stamp names the exact item (“Item 3 (Breeding Colony · Fibre guild): …”) and leaves the world byte-identical (no ID consumed); “not enough Biomass for the whole blueprint” likewise; two identical worlds stamp identical IDs; 90° rotation keeps the grid; CancelStamp and Undo refund exactly; 8-machine limit, sockets rejected | Pass |
| Peristaltic throttle restore and all event modifiers restore | Per Stage 3 event: modifiers in force only while active (`quietFood/quietWater/pathogenGrowth/pressure/linkThrottle`), a link in the marked band carries 1/s (×0.5) during the pulse and 2/s after, `throttledLinks` empty and quiet supply back to 0.9/0.55 afterwards; Quiet sleep supply ×0.35 measured on the ledger | Pass |
| Playwright e2e reaching the basin and building a fermenter chain | e2e `fermentation basin: walk in…`: sprint from the villus through the east ring into the basin (real controller + collision); grow a fermenter (hotbar slot 1 + click) and a gas vent over a bubble pool (slot 2, snaps to the pocket) with the real build tool; link fermenter Gas out → vent with the real link tool; feed the rest through the real command path (bridge, e2e build only); vent and fermenter working, gas flowing; inspector seal/unseal; Tab overlay; Alt flow labels; map pockets + bottlenecks; no new shader programs, no console errors | Pass |

## M3 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **14 files, 161 tests passed** (M2 127 + M3: `Stage3.test.ts` 29 — data, basin layout legality, vent placement, fermenter atomics, blocked fermenter pauses, gas conservation incl. leakage + venting, vent block/unblock pressure + UI, enzyme digester, valve rate cap / close / threshold / priority / validation, 4 event modifier-restore tests + quiet-sleep supply + scheduler full anti-repeat window + authored Fibre-rich timing, Stage 3 gate + basin unlock, blueprints ×4 incl. copy settings, diagnostics, fuzz ×2 seeds; `NicheWorld` +3 basin collision; `ReferenceRun` +1 Stage 3; `TickPerf` +1 M3) |
| `npm run test:reference` | Stage 1 gate t = 182.75 s, Stage 2 t = 404.25 s (both unchanged), **Stage 3 t = 722 s (12.0 sim min)**; every invariant every tick; no rejected command |
| `npm run test:e2e` | **14 passed** (2.9 min): 2 M3 (walk into the basin + grow fermenter and vent with the real tools + link gas + inspector seal/unseal + Tab + Alt + map, no new programs; Stage 3 from gameplay predicates) + 2 M2 (objective-title assertion updated: after Stage 2 the panel shows the Stage 3 gate) + 4 M1 + 6 M0 smoke |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 13.67 kB (3.89 kB gzip), JS **872.61 kB (237.15 kB gzip)**; `grep runReferenceCampaign dist/assets/*.js` → 0 matches (test bridge only in `dist-e2e`) |
| `npm run zip` | `Gut_Feeling_itch.zip` 4 files, **233.7 KiB** |
| `opengame check . --build --json` (CLI 0.13.19, no login/deploy) | `ok: true`, **0 findings**, 3 files / 886,928 bytes; notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest; optional account integration) |

## M3 performance (three regions populated: 120 structures, 81 links)

`node scripts/measure-perf.mjs http://127.0.0.1:4173/ <tier> 10 --stress=75 --campaign3 --view=<v>`
against the e2e build: the Stage 1–3 reference campaign (real commands), then Stage 1–3 structures
grown through real commands on the pads of all three regions (gas vents on every bubble pool) and
chained by water links: **120 structures (niche 41, villus 37, basin 42), 81 links**. 1280×720,
DPR 1, adaptive off. SwiftShader on 4 Xeon cores — frame intervals measure a CPU rasteriser, not a GPU.

| Viewpoint | Tier | Draw calls | Triangles | Programs | Machines drawn | CPU p95 (frame fn incl. submit) | Tick p95 (browser) | Median frame* | p95 frame* | Heap |
|---|---|---|---|---|---|---|---|---|---|---|
| Basin factory (niche + villus culled) | Low | **56** | 147,108 | 23 | 42 / 120 | 14.1 ms | 1.9 ms | 233 ms* | 1083 ms* | 42.6 MB |
| Basin factory (niche + villus culled) | Medium | **56** | 152,160 | 23 | 42 / 120 | 10.0 ms | 1.2 ms | 400 ms* | 1000 ms* | 42.6 MB |
| Villus looking down the corridor into the basin (both drawn) | Low | **67** | 273,818 | 23 | 79 / 120 | 12.1 ms | 1.3 ms | 250 ms* | 1083 ms* | 42.6 MB |
| Villus looking down the corridor into the basin (both drawn) | Medium | **67** | 294,808 | 23 | 79 / 120 | 11.2 ms | 1.5 ms | 183 ms* | 1117 ms* | 45.2 MB |

Headless tick cost (Vitest `TickPerf.test.ts`, M3 case: Stage 1–3 reference campaign + Stage 1–3
structures in all three regions = **121 structures (niche 33, villus 43, basin 45), 80 links**,
1,200 ticks after warm-up): **p50 0.536 ms, p95 0.735 ms, p99 0.811 ms** (budget < 8 ms p95).
M2 case 81 structures p95 0.424 ms; M1 case 54 structures p95 0.267 ms (same run).

How M3 keeps the frame bounded:
- **Machine instances are now region-culled** (closes the M2 gap): `MachineViews.sync` skips machines
  in regions that are not drawn (bodies, sacs, ports, bacteria, icons, shadows), `MembraneViews`
  skips their packets; the visible set changes only when the camera crosses a portal. From the basin
  factory 42 of 120 machines are instanced.
- Region culling generalised to three regions with two portals, plus a **40 m portal range**: from the
  basin’s east pad the villus corridor was in the frustum 52 m away behind the chamber and cost
  ~100k triangles and 11 draws for a fogged slit; with the range rule the villus is culled there
  (first measurement 67 draws / 246k tris → 56 / 147k).
- The basin is ~10 draws: one merged tissue mesh, pads, the chamber dome (one transparent draw),
  gate ring + membrane, one additive mesh for shafts + pool glows, two crypt-column LOD batches
  (sharing the villus sway program), bubbles and motes as one Points draw each. New Stage 3 machine
  models add one InstancedMesh each only when present, plus one aperture batch for valves/vents.
- **No new shader programs during play:** 23 programs (was 21) — the basin column batches, the
  aperture batch and the tissue pulse branch are compiled in the boot warm-up; e2e asserts the
  program count at play start equals the count after the whole basin test.
- Bubbles are CPU-looped (≤ 360 points, scaled by tier); the peristaltic squeeze is a uniform-driven
  vertex branch (no geometry rebuild).
**Not measured:** real integrated-GPU frame rate (no GPU reachable from the container); the frame
columns above are software-rasteriser time and say nothing about GPU cost.

## Stage 3 tuning log (spec §18.2)

Reference run (`src/testing/referenceStage3.ts`, real commands, relative to the Stage 2 gate): walk
into the basin (~60 s), collector → digester, water distributors, fermenter (after reading the
catalogue), fibre/water in, SCFA → SCFA socket, sugar/amino → uptake sockets, waste → drain, lipid →
absorption node; the gas buffer fills, the director warns, and ~40 s later (a first-time player finds
that vents only grow over bubble pools) a vent is grown and linked — max basin pressure 46.5, 7.0 gas
leaked, 25+ vented. Then villus maintenance, a basin fibre colony (fibre splitter 55/45, SCFA merger),
an enzyme gland closing the enzyme loop into the digester and a waste merger.

1. **Pressure coefficients ×30** (`balance.ts pressureLeak 10.5, pressureVent 19.5`, spec 0.35/0.65,
   ratio kept): at the spec values the largest possible leak (0.15 gas/s from one blocked fermenter)
   settles G at 2.1, so pressure could never matter. Scaled, one leaking fermenter settles at ≈ 63
   (just above the gate’s 60) and two push towards 100. Decay 0.025 and passive relief 0.15 unchanged.
2. **SCFA healing counts up to 2× its reference** (`barrierScfaMax 2`; spec `min(1, s/0.20)`): at the
   spec cap the basin’s best Stage 3 healing (+0.20/s) is outpaced by its pathogen drag once P > 67,
   so it would spiral down until Stage 4 tools (spec §7.3 forbids that circular dependency). With 2×,
   the reference basin reaches B 90 and its three residual patches decay to P 0 (~15 min after the gate).
3. **Basin quiet composition authored 32/20/16/32** sugar/amino/lipid/fibre (spec §7.3 allows authored
   per-site composition): with 50 % fibre Stage 3 finished at 11.3 sim min, below the 12–22 band.
4. **Authored first Stage 3 event = Fibre-rich meal, 150 s after the basin opens** (§11 “Fibre meal,
   fermenter tutorial”); mild by design (+0.1 pressure/s alone settles at G 4), judged on pressure and
   fed colonies only (it spills at small collectors anyway). Pizza night spill limit 0.5.
5. Quiet supply per site 0.9 food / 0.55 water from Stage 3 exactly as §7.3. This 50 % jump jams the
   M2 villus digester on fibre and amino (Tab diagnostics names it); the reference player answers with
   a villus fibre colony (fed from the full fibre vacuole, seep water, SCFA to the new villus SCFA
   socket) and an amino splitter overflowing into an absorption node. Afterwards all three guilds stay
   viable and Quiet sleep / Peristaltic pulse / Water break are buffered.

Result: Stage 3 gate at **722 s = 12.0 sim minutes** into the campaign (target 12–22). Unchanged from
the spec: every Stage 3 recipe and cost (fermenter 15, gland 10, vent 6, valve 5, digester enzyme
0.08 → 1.8/s), leak cap 0.15, vent 1/s, SCFA 35, pressure 60, 90 s hold, +3 AP/+30 stipend, all event
rates/durations/compositions from §8.2.

## M3 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 4, 12.1 | Fermentation basin: plum/teal/honey palette, central domed fermentation chamber, bubble pools, ≥ 3 landmarks, 2 build shelves (+2 floor pads), gate sightline from the west mouth, its own collector site | `src/data/basin.ts`, `src/render/BasinScene.ts`, `src/world/WorldLayout.basinSolids` | `Stage3.test.ts` layout legality; `NicheWorld.test.ts` corridor walk, both ramps, chamber + wall solid, sealed/open south gate; screenshots `m3-basin-arrival.png`, `m3-basin-factory.png` | Done |
| 7.3 | Quiet supply 0.9/0.55 per site from Stage 3; basin site authored composition; allocated once | `balance.ts HOST.quietByStage/siteMix`, `HostDirector` | `Stage3.test.ts` quiet supply after events; reference run | Done |
| 7.3 | Fixed sockets: basin uptake ×2, SCFA uptake, waste drain; SCFA uptake in niche + villus from Stage 3; valid gas-vent pockets | `basin.ts sockets/pockets`, `world.ts STAGE_SOCKETS/GAS_POCKETS`, `Entities.addStageSockets`, `Placement` (`pocket` placement), `BuildTool` snap | `Stage3.test.ts` vent placement + socket presence + unlock test | Done |
| 9.1 | Basin residual patches (P 30 = 3 patches) with growth/decay only; event growth multiplier | `regions.ts`, `Environment.ts` | Diagnostics P causes; long run P → 0 after healing | Done (spread/defence/immunity are M4) |
| 6.2 | Fermenter (fibre .6 + water .12 → SCFA .36 + gas .18 + waste .18); blocked fermenter pauses; gas buffer leakage ≤ 0.15/s | `machines.ts fermenter`, `Recipes.leakGas` | Fermenter tests above | Done |
| 6.2 | Enzyme gland (amino .25 + sugar .10 → enzyme .20 + waste .15) | `machines.ts enzymeGland` | Data test; reference run enzyme loop | Done |
| 6.2, 7.2 | Gas vent: real gas draw ≤ 1/s at a valid pocket, vented gas tracked (`vent:gas`), passive relief 0.15/s while its outlet is clear, sealable outlet | `machines.ts gasVent`, `Recipes` `vent` recipe, `Environment` | Vent block/unblock test; gas conservation test | Done |
| 6.2 | Routing valve: rate cap 0–2, priority, manual open/close, threshold mode | `machines.ts routingValve`, `Network.evaluateValves` + priority tiers, `Commands.validateConfig`, inspector controls | Valve tests; fuzz | Done |
| 6.2 | Digester optional enzyme input (1.8/s, 0.08 enzyme/s, water per unit of food) | `machines.ts digester`, `Recipes` `separate` | Enzyme digester test | Done |
| 7.2 | Pressure G dynamics (leak, vent, decay, host modifier, passive relief) and SCFA incorporation | `Environment.ts`, `balance.ts ENVIRONMENT` (tuning above) | Vent test, diagnostics G causes, reference run | Done (tuned, documented) |
| 7.1 | Merger stored round-robin pointer | `MachineState.rr`, `Network` target arbitration | `Stage2.test.ts` merger test: pointers alternate, equal totals, pointer survives JSON round trip | Done (M2 gap closed) |
| 8.2 | Pizza night, Fibre-rich meal, Quiet sleep, Peristaltic pulse (marked band ×0.5, visual-only tissue squeeze) in the seeded scheduler; full two-event anti-repeat window; authored Stage 3 first event | `data/events.ts`, `sim/EventModifiers.ts`, `HostDirector` (band target, generalised authored timing), `Materials.PERISTALSIS` | Event tests above; anti-repeat test | Done |
| 8.3 | Director lines for Stage 3 (“The new community can break down fibre…” + beacon on the nearest free bubble pool), fermenter leaking, pressure high, vent sealed, event forecasts, Stage 3 complete; first blocked digester highlights its actual blocked port | `data/dialogue.ts`, `Progression.ts`, `Gameplay.guidedBeacon` | Reference run director log (`basinArrival`, `fermenterLeaking`, `stage3Complete`); vent test (`ventSealed`) | Done |
| 7.2, 13.2 | Diagnostics overlay (Tab): per-region H/N/B/P/G/R with exact causes and numbers, trend arrows, problems in spec priority order, one recommendation; stays in-world | `sim/Diagnostics.ts`, `Hud.setDiagnostics`, `Gameplay` | Diagnostics test; e2e Tab; `docs/screenshots/m3-diagnostics.png` | Done |
| 10 | Alt shows flows on nearby links (≤ 12 labels, real flow, ×0.5 marker during a pulse) | `MembraneViews.nearbyLinks`, `GameApp.updateFlowLabels`, `Hud.setFlowLabels` | e2e Alt labels | Done |
| 10 | Diagnostics map: top five bottlenecks by time blocked, click to waypoint | `MachineState.blockedTime`, `Diagnostics.topBottlenecks`, `RegionMap`, `Gameplay.setWaypoint` | Diagnostics test; e2e map list | Done |
| 10 | Blueprint stamp (≤ 8 machines / 12 links, settings only, total cost, atomic validation naming the invalid item, refund on cancel, names local to the save, Stage 3) | `Commands` Save/Rename/Delete/Apply/CancelStamp + `planBlueprint`, `Gameplay` blueprint tool (V), `ToolViews` ghosts/marks, catalogue list, inspector cancel | Blueprint tests | Done |
| 10 | Middle click copies kind, rotation and settings | `Gameplay` (button 1), `PlaceMachine.settings` validated like `SetMachineConfig` | Copy-settings test | Done |
| 11 | Stage 3 gate: 35 SCFA produced in Stage 3+, basin pressure < 60 held 90 s; +3 AP, +30 stipend; opens the south gate (distal tease) | `objectives.ts`, `Progression.ts` | Gate test; reference run; e2e | Done |
| 12.2 | Stage 3 machine visuals and state animation: fermenter bell (liquid + chimney), enzyme gland pods, fluted vent chimney, sphincter valve whose aperture follows actual openness (closed/sealed pinch shut and turn red) | `MachineModels.ts`, `MachineViews.ts` aperture batch | Screenshots | Done |
| 13.1 | HUD bar value labels no longer overlap the bar ends (own grid column); pressure row G; limit bars for “< 60” | `Hud.ts`, `styles.css` | Screenshots `m3-*.png` vs `m2-villus-factory.png` | Done (M2 defect fixed) |
| 15.4 | Region culling of machine instances; ≤ 67 draw calls with 120 structures; no new programs during play | `GameApp.cullRegions`, `MachineViews/MembraneViews.setVisibleRegions` | Perf table; e2e program count | Done |
| 18.2 | Reference run through Stage 3 with real commands, tuned to 12–22 sim min | `src/testing/referenceStage3.ts`, `ReferenceRun.test.ts` | 722 s | Done |
| 18.3 | Playwright e2e reaching the basin and building a fermenter chain; bridge only in build:e2e | `e2e/m3.spec.ts`, `TestBridge.runReferenceCampaign3/command/grantBiomass` | e2e results; production bundle grep | Done |

## Known gaps / not done in M3

- Real-hardware fps (integrated-GPU laptop) still not measured; SwiftShader only.
- Blueprints: no waypoint editing for links (links stamp with their saved waypoints); rotation is in
  90° steps (45° offsets would leave the 0.5 m grid). Undo/cancel works only while no material has
  moved through any stamped structure (then demolish refunds per structure).
- Basin pathogens grow/decay only (spec §9.1 subset); spread, defensive colonies, mucus and immune
  orders are M4. With no SCFA healing the basin’s P climbs slowly (> 70 damages machines after many
  minutes); diagnostics say so and recommend SCFA.
- Peristaltic band choice is deterministic (the accessible band with most links), not seeded.
- The pulse visual is a vertex squeeze of the tissue; machines and membranes do not deform.
- Pressure dynamics are tuned (×30 coefficients, see tuning log); M4 should revisit with the distal
  colon’s own fermentation.
- Merged membrane tubes are still one mesh for all regions (packets are culled, tube vertices not).
- HUD timers still use the frame-clamped real clock on a software rasteriser (see M2 note).
- Production JS grew to 873 kB (237 kB gzip); no code splitting yet.
- The basin’s south gate opens onto a short sealed tunnel: the distal colon is M4.

## M2 acceptance (spec §17: “Two distinct guilds viable for 60 s; resource ledger passes; all required outputs have legal sinks”)

| Criterion | Evidence | Status |
|---|---|---|
| Villus forest reached on foot when the Stage 1 outlet opens | e2e `villus forest: walk in after Stage 1…`: region locked and culled before the gate; after the Stage 1 reference run the player sprints from x 16 through the outlet ring and the 16 m corridor to x > 44 with held W/Shift (real controller + collision), HUD reads “Villus Forest”. `NicheWorld.test.ts`: corridor walk, both villus ramps, hall wall, sealed basin gate | Pass |
| Build and link a Stage 2 machine with the real tools | Same e2e: catalogue (B) → Grow Adjustable Splitter → ghost prompt → click places it on a villus pad; F + click the tissue seep’s Water out + click the splitter’s In → a water link exists and the splitter is typed Water; inspector (E) shows ratio slider (set to 80 % A) and overflow checkbox | Pass |
| Two distinct guilds viable 60 s (1 s grace), from gameplay predicates | Headless `ReferenceRun.test.ts` Stage 2 (real commands only, §18.2 step 2): Stage 2 gate at **t = 404.25 s (6.7 sim min)** with generalist (niche starter colony) + protein (villus breeding colony) fed and viable; hold counter ran 60 s; `Stage2.test.ts` gate test proves a 0.75 s flicker is forgiven and a > 1 s break resets the hold. e2e `Stage 2 completes from gameplay predicates…` repeats it in the browser (gates [1, 2], stage 3, HUD “Stage 2 complete ✓”) | Pass |
| Rewards fire once | Reference run: AP = 3 (S1) + 1 (First meal) + 1 (first protein guild) + 1 (Breakfast first success) + 3 (S2) = **9**, +30 Biomass stipend per stage; `Stage2.test.ts`: first-guild AP once, event AP once then +8 Biomass on repeat, nothing on failure, gate idempotent | Pass |
| Resource ledger passes | `checkInvariants` every tick of the Stage 1+2 reference run, 3 M1 fuzz seeds, 2 M2 fuzz seeds (random splitters/mergers/recyclers/colonies/absorption nodes in both regions, ratio/overflow changes, removals, demolitions) and the scheduler runs; splitter↔merger loop test (stock constant for 400 ticks) | Pass |
| All required outputs have legal sinks | `Stage2.test.ts` “every Stage 2 output has a legal sink or consumer”; protein waste → recycler or drain, residual waste → drains only (recycler input typed `waste`, link rejected “Residual Waste → Waste input”), fibre SCFA → uptake sockets (heals barrier), lipid/amino/sugar → uptake sockets or absorption node; reference run drains residual (`drain:residualWaste` > 0) | Pass |
| Gate to the next region opens | Stage 2 gate opens `villus-east`: ring glows, membrane shrinks, collision membrane removed; beyond is a short tunnel ending in a soft membrane (basin is M3) | Pass (tease, as agreed) |

## M2 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **13 files, 127 tests passed** (M1 92 + M2 35: Stage 2 data and legal sinks, villus layout legality, region unlock/locked placement/cross-region links, global health, splitGrants, splitter 70/30, overflow on/off, merger fair share, splitter↔merger loops, ratio validation, recycler conversion + residual rule, protein waste blocking, suitability, crowding, diversity, first-guild AP, mixed-feed hook, absorption node, seep allocation exactly once, scheduler determinism / anti-repeat / pause freeze / opening freeze / rewards once, Stage 2 hold with grace, accessible sites, M2 fuzz ×2, world collision ×3, Stage 2 reference run, M2 tick cost) |
| `npm run test:reference` | Stage 1 gate t = 182.75 s (unchanged); **Stage 2 gate t = 404.25 s** (6.7 sim min); every invariant every tick; no rejected command |
| `npm run test:e2e` | **12 passed** (2.2 min): 2 M2 (walk into the villus forest + grow/link/configure a splitter + neural log + map, no new shader programs; Stage 2 from gameplay predicates + villus factory screenshot) + 4 M1 (Stage 1 test now also checks the villus unlock) + 6 M0 smoke |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 12.12 kB (3.56 kB gzip), JS **796.42 kB (215.65 kB gzip)**; `grep runReferenceCampaign dist/assets/*.js` → 0 matches (test bridge only in `dist-e2e`, 1 match) |
| `npm run zip` | `Gut_Feeling_itch.zip` 4 files, **212.7 KiB** |
| `opengame check . --build --json` (CLI 0.13.19, no login/deploy) | `ok: true`, **0 findings**, 3 files / 809,192 bytes; notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest; optional account integration) |

## M2 performance (both regions populated: 77 structures, 47 links)

`node scripts/measure-perf.mjs http://127.0.0.1:4173/ <tier> 10 --stress=55 --campaign --view=<v>`
against the e2e build: the Stage 1 + Stage 2 reference campaign (real commands), then 55 Stage 1–2
structures grown on the pads of both regions through real commands and chained by water links
(41 structures in the niche, 36 in the villus, incl. fixed sockets). 1280×720, DPR 1, adaptive off.
SwiftShader on 4 Xeon cores — frame intervals measure a CPU rasteriser, not a GPU.

| Viewpoint | Tier | Draw calls | Triangles | Programs | CPU p95 (frame fn incl. submit) | Tick p95 (browser) | Median frame* | p95 frame* | Heap |
|---|---|---|---|---|---|---|---|---|---|
| Villus factory (niche culled) | Low | **48** | 214,836 | 21 | 6.5 ms | 1.3 ms | 200 ms* | 917 ms* | 42.6 MB |
| Villus factory (niche culled) | Medium | **48** | 230,844 | 21 | 8.9 ms | 1.2 ms | 200 ms* | 717 ms* | 40.1 MB |
| Niche looking down the corridor (both drawn) | Low | **53** | 230,144 | 21 | 6.7 ms | 1.5 ms | 83 ms* | 617 ms* | 42.6 MB |
| Niche looking down the corridor (both drawn) | Medium | **53** | 247,508 | 21 | 11.9 ms | 3.2 ms | 167 ms* | 433 ms* | 40.1 MB |

Headless tick cost (Vitest `TickPerf.test.ts`, M2 case: reference campaign + Stage 2 structures in
both regions = **75 structures (39 in the villus), 45 links**, 1,200 ticks after warm-up):
**p50 0.254 ms, p95 0.389 ms, p99 0.577 ms** (budget < 8 ms p95). M1 case unchanged (54 structures:
p95 0.386 ms).

How M2 keeps draw calls bounded (48–53 with ~80 structures, vs 34 at 50 structures in M1):
- One InstancedMesh per machine model (8 new Stage 2 models → only drawn when at least one exists).
- The giant villus forest is two InstancedMeshes (near/far LOD, 264 vs 70 triangles per villus,
  re-partitioned only when the camera moves > 2 m); its vertex-colour gradient and sway share the
  niche fringe’s program (`villus-sway-v2`), so **no new shader program**: 21 programs at the menu
  and in play (e2e asserts it).
- The whole villus hall (floor, walls, dome, shelves, ramps, corridor, basin tunnel, capillary arch,
  inlet orifice) is one merged tissue mesh; light shafts + inlet beam are one additive mesh; motes
  one Points draw.
- **Region visibility culling:** the villus group is hidden while locked and while the camera is
  in the niche without the corridor portal in its frustum; the niche group is hidden from inside
  the villus the same way (perf runs above report which regions were drawn).
- Trimmed after the first measurement (performance beats visuals): colony bacteria 112 → 60
  triangles and their count per colony scales with the tier’s detail (Low 64 %); port buds/collars
  re-tessellated (−35 %). Triangles fell ~13–15 % (e.g. corridor/Low 265k → 230k).
**Not measured:** real integrated-GPU frame rate (no GPU reachable from the container); the p95
frame column above is software-rasteriser time and says nothing about GPU cost.

## Stage 2 tuning log (spec §18.2)

Reference run (`src/testing/referenceStage2.ts`, real commands, relative to the Stage 1 gate): the
player walks the corridor (~40 s), gives the starter colony 70 % of the niche sugar with an
adjustable splitter, then grows the villus site: collector → digester → protein colony (amino +
split sugar), water collector + recycler → merger → splitter → digester/colony, waste → recycler →
residual → drain, lipid → uptake, surplus sugar → uptake, fibre → vacuole. Biomass is tight (it
dips to ~2 while building; the emergency reserve helps), which is intended.

1. **Villus site quiet composition authored protein-rich: 36 % sugar / 37 % amino / 10 % lipid /
   17 % fibre** (spec baseline mix 45/20/10/25; §7.3 allows an authored composition per site). At
   0.6 food/s this gives amino ≈ 0.222/s for the protein guild’s 0.22/s. A first try at 35/40/10/15
   jammed the villus digester’s amino lobe during Breakfast.
2. **Tissue seep = 0.12 of the villus site’s 0.40 water/s** (the rest goes to its collector), so the
   §11 “mandatory early water source” exists before a collector is grown and host water is still
   allocated exactly once (unit test).
3. **Scheduler:** first Stage 2 event is the authored Breakfast at unlock + 75 s; later gaps are
   seeded 70–130 s; with only two Stage 2 event types the two-event anti-repeat window relaxes to
   “never the same event twice in a row” (otherwise nothing would be eligible).
4. Quiet supply per site scales by stage exactly as §7.3 (0.3/0.25 in Stage 1, 0.6/0.40 from Stage 2).
5. Local suitability table (0.75–1.0, `balance.ts SUITABILITY`): protein 100 % in the villus,
   generalist 90 %, fibre 85 %; it scales vitality gain and Biomass yield, never starvation.

Result: Stage 2 gate at **404.25 s = 6.7 sim minutes** into the campaign (target 5–12); protein
guild viable at ~345 s; Breakfast buffered (10.7 of 180 food spilled). Unchanged from the spec: all
Stage 2 costs and recipe rates (splitter/merger 2/s, absorption 0.35/s, recycler 0.4 → 0.25 +
0.15, guild recipes §6.3), 60 s hold, +3 AP/+30 stipend, first-guild 1 AP, event AP/8 Biomass.

## M2 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 4, 12.1 | Villus forest region: walkable floor, two build shelves (16×9 m) with ramps, corridor from the niche outlet, basin gate in the east wall with a sightline from the arrival mouth | `src/data/villus.ts`, `src/data/world.ts`, `src/world/WorldLayout.ts` (collision), `src/render/VillusScene.ts` | `NicheWorld.test.ts` (corridor walk, ramps, wall, sealed/open basin gate); e2e walk-in; `docs/screenshots/m2-villus-arrival.png` | Done |
| 12.1, 12.2 | ≥ 3 landmarks via instancing with LOD | Giant villus forest (300 instanced villi, near/far LOD), branching capillary arch with glowing nodules, basin gate ring, layered light shafts + gold inlet beam | Screenshots; perf table (programs unchanged) | Done |
| 7.3 | Villus collector site with its own quiet supply (0.6 food / 0.40 water per site from Stage 2), authored composition, allocated once | `HostDirector.ts` (`deliverQuiet`, `quietSupply`, `siteMix`, `accessibleSites`), `balance.ts HOST` | `Stage2.test.ts` seep/collector split exactly once; map shows local supply | Done |
| 7.3, 11 | Fixed villus tissue sockets incl. mandatory early water source and drain: tissue seep (water source), 2 uptake sockets, waste drain (waste/residual), created once on unlock | `villus.ts sockets`, `Entities.unlockRegion`, `machines.ts waterSeep` | `Stage2.test.ts` unlock test; layout legality | Done |
| 7.2 | Villus regional state (H48 N35 B45 P15 G10) simulated from unlock; global health = mean R of unlocked regions | `Environment.ts` (unchanged formulas), `regions.ts` villus patches (16 + 14 → P 15), `Progression.globalHealth` | `Stage2.test.ts` global health; reference run villus R 48 → 80 | Done |
| 6.2, 7.3 | Adjustable splitter: ratio 0–100 %, overflow reroute on/off, 2/s | `machines.ts splitter`, `Network.splitGrants` | 4 splitter tests + loop test + fuzz | Done |
| 6.2, 7.1 | Merger: two same-resource inputs, fair arbitration, 2/s out | `machines.ts merger`, `Network` target-group water-filling (max-min fair) | Merger fairness test, loop test | Done (fair share per tick; see gaps) |
| 6.2 | Absorption node: sugar/amino/lipid 0.35/s to host, explicit sink, feeds N (and barrier for sugar) | `machines.ts absorptionNode`, `Recipes` sink `absorption` | Absorption test (ledger sink + regional absorb) | Done |
| 6.2, 7.3 | Water recycler: waste 0.4 → water 0.25 + residual 0.15 on a separate port; residual cannot be recycled; needs a safe outlet | `machines.ts waterRecycler`, `resources.ts residualWaste` | Recycler conversion + residual rule tests; reference run residual drained | Done |
| 6.3 | Breeding colony with fibre / protein / generalist guilds (§6.3 recipes, by-products need sinks), local suitability shown before building, crowding > 6 viable per region, diversity counts fed viable guilds only | `machines.ts generalistColony/fibreColony/proteinColony` (catalogue family “Breeding Colony”), `Recipes` colony multi-input/outputs, `Colonies.viableGuilds/crowdingMultiplier`, suitability in `Entities.suitabilityOf`; build prompt, catalogue and inspector show suitability | Protein waste, suitability, crowding, diversity, first-guild AP tests | Done |
| 6.2 | Mixed-feed support hook | `MIXED_FEED`, `colony.mixedPool`, `Recipes.colonyRecipeChoice` (mutually exclusive alternate batch) | Test with an injected colony definition | Hook done (no mixed producer until Stage 5) |
| 6.2 | Storage policies: vacuole reserve threshold | `Network.availableForLinks`, inspector slider (M1) | `Economy.test.ts` reserve test | Done (unchanged from M1) |
| 8.2 | Seeded EventScheduler: forecast → active → recovery → result; authored first, weighted seeded selection, anti-repeat, no overlapping majors, freeze during opening/pause | `HostDirector.ts runScheduler/pickEvent/scheduleEvent`, `WorldState.host.scheduler` (persisted) | Determinism, anti-repeat, pause-freeze, opening-freeze tests | Done |
| 8.2 | Breakfast (+1.5 food, +0.6 water /s/site, 60 s) and Water break (+1.0 water /s/site, 45 s) with results naming what buffered / which region struggled; first success AP once, repeat 8 Biomass, failure no penalty | `data/events.ts`, `HostDirector.evaluateEvent` | Rewards-once test; reference run Breakfast result | Done |
| 8.3 | Director lines: first water deficit (any region), villus arrival and water warning, by-product blocked, recycler residual, forecasts, results, new guild, Stage 2 complete; guided beacon points at the region’s collector water | `data/dialogue.ts`, `Progression.ts`, `Gameplay.guidedBeacon` | Reference run director log (`waterDeficit`, `waterWarning`, `breakfastForecast`, `newGuildViable`, `stage2Complete`) | Done |
| 11 | Stage 2 gate: any two guilds viable (vit ≥ 55, pop ≥ 40, fed) held 60 s with 1 s grace; +3 AP, +30 stipend, first-guild AP; opens the next gate (basin tease) | `data/objectives.ts` (`guildsViable`, `GATE_OPENS`), `Progression.ts` hold + grace | Gate test; reference run; e2e | Done |
| 13.1 | Catalogue/hotbar unlocks by stage with locked-item reasons | `STAGE_HOTBAR_ADDITIONS`, `STAGE_UNLOCK_REASON`, `Catalogue` lock line, hotbar tooltips, toast on unlock | e2e: slots gain protein colony + recycler; catalogue lists Water Recycler; splitter enabled | Done |
| 13.1 | Neural log (J): forecast + previous events, objective history, actionable warnings, director lines | `src/ui/NeuralLog.ts` | e2e opens/closes, checks objectives and signals | Minimal (grows later) |
| 13.1, 7.3 | Regional map (M): unlocked regions/routes, collector sites, local supply, recovery components + trend, storage, patches, player arrow | `src/ui/RegionMap.ts` | e2e opens/closes, checks villus row, seep supply and site marker | Minimal (no zoom/pan/waypoints yet) |
| 12.2 | Stage 2 machines with procedural visuals and state animation: splitter (lobes follow ratio), merger (inlet sacs), absorption node (brush cup), water recycler (layered filter, cyan sac), breeding colonies (round buds / filament forest / stacked capsules + guild-shaped bacteria), tissue seep | `src/render/MachineModels.ts`, `MachineViews.ts` (shared breathing/peristalsis/blocked/dormant shader, guild bacteria, ratio-scaled port buds) | Screenshot `docs/screenshots/m2-villus-factory.png` | Done |
| 15.4 | Region visibility culling, instancing, shared materials, no new programs, no realtime shadows | `VillusScene.updateVisibility`, `GameApp` niche culling | Perf table; e2e programs menu = play | Done |
| 18.2 | Reference run extended through Stage 2 with real commands; tuned to 5–12 sim minutes | `src/testing/referenceStage2.ts`, `ReferenceRun.test.ts` | 404.25 s | Done |
| 18.3 | Playwright e2e: reach the villus forest, build/link a Stage 2 machine; test bridge only in build:e2e | `e2e/m2.spec.ts`, `TestBridge.runReferenceCampaign/machinesNear/stress` | e2e results above; production bundle grep | Done |

## Known gaps / not done in M2

- Real-hardware fps (integrated-GPU laptop) still not measured; SwiftShader only.
- Merger arbitration is max-min fair sharing per tick (water-filling the room; a quiet input’s
  share goes to the busy one). There is no persisted round-robin pointer: with equal demand it is
  exactly even, which is the observable effect of round-robin at 4 Hz.
- Links cannot cross regions (each region grows its own network; only Biomass/AP are global, §6.1
  “no global magic transfers between zones”). Relay chains through the corridor are not offered.
- The basin is a sealed tease beyond the opened east ring (M3).
- Map: no zoom/pan, overlay filters, waypoints or fast travel; Neural log: no lore snippets or
  tutorial reminders yet (both grow in later milestones).
- Machine instanced batches are shared across regions and are not region-culled (draw calls do not
  depend on it; vertex work does).
- Villus pathogen patches grow slowly while the villus barrier is below 65 (P 15 → 27 by t ≈ 400 s
  in the reference run); far below the P > 70 damage threshold. Mucus/immunity arrive in M4.
- Fibre-guild SCFA can only go to uptake sockets (0.3/s, heals the barrier) until the Stage 3
  SCFA uptake socket and fermentation exist.
- The villus inlet has no falling meal fragments (its beam brightens during events); no audio (M7).
- HUD timers use the frame-clamped real clock (≤ 0.1 s per frame), so on a software rasteriser at
  ~5 fps banners linger longer than their nominal seconds; on real hardware they are exact.
- Production JS grew to 796 kB (216 kB gzip); no code splitting yet.

## M1 acceptance (spec §17: “From New Game, player connects real resources, sees growth, earns Biomass, Stage 1 gate opens without debug commands”)

| Criterion | Evidence | Status |
|---|---|---|
| New Game → intro → landing | e2e `fresh player: menu → intro → landing → guided first connection → growth`: New Game, story text + Skip, explicit click to enter, pointer lock, director caption “Digestive activity is returning…”, HUD Biomass 45.0 and objective | Pass |
| Player connects real resources | Same e2e: aims at the digester’s Sugar output, presses **F**, clicks, aims at the colony’s Sugar input, clicks → a non-gifted `ConnectPorts` link exists and Biomass dropped by the link cost; then collector Food → digester Food by clicking an output in normal mode | Pass |
| Sees growth | Same e2e, 6 s real time later: colony feed > 0.9, vitality and population both rose, sugar delivered rose | Pass |
| Earns Biomass | Headless reference run: colony harvest Biomass > 1 (ledger `biomassEarned.colony`); e2e `Stage 1 gate…`: `biomassFromColonies > 0` | Pass |
| Stage 1 gate opens with no debug commands | Headless reference run (real commands only, §18.2): gate at **t = 182.75 s (3.0 sim min)**; stage → 2, +3 AP, +30 Biomass stipend, outlet gate opens (collision membrane removed, ring animates). e2e repeats the same scripted player in the browser and checks HUD “Stage 1 complete ✓”. Gate predicate is data (`src/data/objectives.ts`), no timers | Pass |
| No debug commands in production | The test bridge (`window.__gf.test`) is compiled only with `--mode e2e` (`VITE_TEST_BRIDGE=1`); `grep runReferenceStage1 dist/assets/*.js` → 0 matches in `npm run build` output, 1 in `dist-e2e` | Pass |

## M1 test and build results (2026-12-12)

| Command | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test` | **12 files, 92 tests passed** (M0 58 + M1 34: data catalogue, atomic recipes, network/distributor/cycles/reserve, construction/refunds/gift-refund-zero/undo, placement & link validation, host supply/spill/emergency reserve/gate idempotence, fuzzed invariants ×3 seeds, determinism/serialization, niche collision, Stage 1 reference run, tick cost) |
| `npm run test:reference` | Stage 1 reference run passes; gate at t = 182.75 s; every invariant checked every tick |
| `npm run test:e2e` | **10 passed** (1.4 min): 4 M1 (fresh player first connection + growth; Stage 1 gate in browser; tools: ghost/rotate/invalid-valid place/catalogue/inspector/demolish refund/undo; story replay) + 6 M0 smoke (still green, incl. “no shader compiles during play” and context loss) |
| `npm run build` | `dist/index.html` 0.64 kB, CSS 11.11 kB (3.31 kB gzip), JS **743.14 kB (199.26 kB gzip)** |
| `npm run zip` | `Gut_Feeling_itch.zip` 4 files, **196.5 KiB** |
| `opengame check . --build --json` (CLI 0.13.19, no login/deploy) | `ok: true`, **0 findings**, 3 files / 754,907 bytes; notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest) |

## M1 performance (stress-ish case: Stage 1 reference factory + 40 player structures = 50 structures, 38 links)

`node scripts/measure-perf.mjs http://127.0.0.1:4173/ <tier> 10 --stress=40` against the e2e
build (bridge needed to grow the layout through real commands), 1280×720, DPR 1, adaptive off,
standing over the factory. SwiftShader on 4 Xeon cores — frame times are a CPU rasteriser, not a GPU.

| Tier | Draw calls | Triangles | Programs | CPU p95 (frame fn incl. render submit) | Tick p95 (in browser) | Median frame* | Heap |
|---|---|---|---|---|---|---|---|
| Low | **34** | 132,652 | 19 | 6.7 ms | 2.9 ms | 150 ms* | 22.0 MB |
| Medium | **34** | 142,156 | 19 | 7.9 ms | 2.0 ms | 183 ms* | 29.8 MB |

Headless tick cost (Vitest `TickPerf.test.ts`, same 50 structures / 38 links, 1,200 ticks after
warm-up, no rendering): **p50 0.20 ms, p95 0.43 ms, p99 0.90 ms** (budget < 8 ms p95). The in-browser
tick p95 is inflated because SwiftShader rasterisation competes for the same 4 cores.

Draw calls scale with model types, not machine count (one InstancedMesh per model body/sac, one
for ports in/out, bacteria, fills, contact shadows, icons, one merged membrane mesh, one packet
mesh). No realtime shadows at any tier (binding decision); contact-shadow decals instead.
**Not measured:** real integrated-GPU laptop frame rate (no GPU reachable from the container).

## M1 requirement matrix

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 4, 12.1 | Safe niche layout: walkable shelves, ramps, outlet ring landmark, build pads, food inlet, collision | `src/data/niche.ts` (layout data), `src/world/NicheLayout.ts` (collision proxies), `src/render/NicheScene.ts` (merged tissue mesh, pads, ring + sealed membrane, gold beam, meal fragments, villus fringe, motes) | `NicheWorld.test.ts`: spawn grounded, both ramps climb to y 1.2, wall holds, sealed gate blocks then opens; screenshot | Done |
| 6.2 | Collector (60 food/40 water, food+water outputs, inflow socket only, spill to waste with warning) | `data/machines.ts`, `sim/HostDirector.ts` | `Economy.test.ts` spill test (composition conserved, `collectorSpill` line) | Done |
| 6.2 | Digester 1.2 food/s + 0.05 water/s → real composition into 4 lobes; atomic; blocked lobe stops batch | `Recipes.ts` `separate` | Economy: blocked batch, exact fractional batch, partial output room | Done (enzyme input is Stage 3) |
| 6.2 | Membrane link 2/s, one resource, directional, packets | `Network.ts`, `MembraneViews.ts` | Economy network tests; e2e flow | Done |
| 6.2 | Vacuole 40, configured resource, pass-through, reserve 0–40, 2/s | `machines.ts`, `Network.availableForLinks`, Inspector reserve slider | Economy reserve test | Done |
| 6.2, 6.3 | Starter colony sugar .25 + water .12 → biomass .12 ≥ 45 vitality; vitality/population/dormancy hysteresis; harvest factor; crowding | `Colonies.ts`, `data/balance.ts` | Reference run timeline; Economy colony-wait test | Done |
| 7.3 | Universal relay (2) and two-way distributor (3, blocked branch spills) | `machines.ts`, `Network.waterFill` | Economy distributor spill + snapshot + cycle tests | Done |
| 7.3, 18.2 | Fixed tissue sockets: 3 nutrient uptake (sugar .35, amino/lipid .6), fibre overflow .6, waste drain .3; free, not demolishable | `machines.ts`, `niche.ts`, `Recipes.ts` `sink` | Economy sink + “sockets cannot be demolished” | Done |
| 7.1 | Tick order 1–6, snapshot transfers, atomic recipes, food composition sub-ledgers, conservation counters | `Simulation.ts`, `Network.ts`, `Recipes.ts`, `Pools.ts`, `ResourceLedger.ts` | `checkInvariants` every tick in reference run + 3 fuzz seeds (stock = sources − sinks + produced − consumed per resource; food components; digested = produced; biomass identity; bounds; no NaN/negatives) | Done |
| 7.2 | Regional state H/N/B/P/G/R for the niche with persisted rolling windows, R cap 55 without fed viable colony; pathogen patch subset (growth/decay) | `Environment.ts`, `data/regions.ts` | Reference run (R 55 → 88.6 once viable); region bounds in invariants | Done for Stage 1 (full §9 pathogen/immune is M4) |
| 6.2 | Host emergency Biomass reserve +0.15/s below 12, capped, labelled in HUD | `Progression.ts`, `Hud.ts` | Economy emergency test | Done |
| 5 | Build tool: ghost, validation reasons, 0.5 m snap, R 45°, germination 1–4 s, cancel/refund, demolish (confirm if linked/storing), 10 s undo | `player/BuildTool.ts`, `sim/Placement.ts` (shared validation), `Commands.ts`, `ToolViews.ts` | Economy placement/refund/undo tests; e2e tools test | Done |
| 5 | Link tool: typed ports, organic spline membrane, length cost 1/5 m, 18 m cap, specific rejection reasons, one edge per port, remove/refund | `player/LinkTool.ts`, `Placement.validateLink`, `MembraneViews.ts` | Economy link tests; e2e first connection | Done (manual waypoint editing not yet; auto arc only) |
| 12.2 | Packets reflect real transfers (0–8 per link from actual flow), empty link dim, first-connection pulse | `MembraneViews.ts` | Visual (screenshot) | Done |
| 13.1 | Inspector (E): status sentence, integrity, actual vs max, buffers incl. food composition, colony stats, links with remove, resource/reserve config, repair, dismantle with refund preview, pin | `ui/Inspector.ts`, `ui/StatusText.ts` | e2e tools test | Done |
| 13.1 | Catalogue (B) + hotbar 1–8 / wheel; recipes and ports generated from data; slot assignment | `ui/Catalogue.ts`, `Hud.setHotbar`, `Gameplay.ts` | e2e tools test | Done |
| 13.1 | HUD: Biomass/AP, objective + gate progress bars, event forecast countdown, regional recovery + trend, director captions, prompts, toasts | `ui/Hud.ts` | e2e asserts caption, Biomass, objective, “Stage 1 complete” | Done |
| 2, 8.3 | Opening: skippable/replayable pre-story with silhouettes, landing, droplet wakes digester + starter reserve (20 sugar/20 water, once), First meal (90 food/55 water/60 s, 30 s forecast), guided connections with a beacon over the next port, teaching lines (first blocked, water deficit, spill, first Biomass, starving, stage complete) with persist/cooldown | `data/events.ts`, `data/dialogue.ts`, `HostDirector.ts`, `Progression.ts`, `Screens.ts`, `Gameplay.guidedBeacon` | Reference run director log; e2e captions; story replay e2e | Done (audio chirps are M7) |
| 11 | Stage 1 gate: 25 Sugar to colonies/uptake + colony vitality ≥ 60; +3 AP; +30 stipend; gate opens; idempotent | `data/objectives.ts`, `Progression.ts` | Economy gate idempotence; reference run; e2e | Done |
| 6.4, 8.2 | First-meal result (+1 AP first success, no penalty on failure) | `HostDirector.ts` | Reference run (AP 4 after gate+meal) | Done |
| 15.1 | All tuning in `src/data/*` | `resources.ts machines.ts balance.ts regions.ts events.ts objectives.ts dialogue.ts niche.ts` | `Simulation.test.ts` import scan: sim/ imports only `./` and `../data/`; data/ only `../sim/types` | Done |
| 18.3 | Playwright e2e menu→intro→first connection→growth with a test-only bridge disabled in production | `e2e/m1.spec.ts`, `src/app/TestBridge.ts`, `.env.e2e`, `npm run build:e2e` | 10/10 e2e | Done |
| 15.4 | Few draw calls, no per-frame allocation in views, no compiles during play | Instanced views, warm-up of every program before the menu | 34 draws at 50 structures; programs 19 menu = play | Done (see perf) |

## Stage 1 tuning log (spec §18.2: record final tuned changes)

Reference run before tuning reached the gate at t = 104.75 s (1.7 min) — too fast for the owner’s
3–5 minute target. Changes (all in `src/data/*`, documented inline):

1. **Withered starter colony frame** (`niche.ts` `colony: { vitality: 8, population: 12 }`, starts
   dormant) instead of §6.3’s 35/20 — §2 describes “a withered colony” that the first connection
   must wake.
2. **Dormant revival at half gain** (`balance.ts` `COLONY.dormantGainFactor = 0.5`): reviving to
   the 30-vitality resume threshold is a visible effort, then normal 0.45/s growth.
3. **First meal forecast 30 s** (was 20 s; §8.2 “forecast usually 30 s”).
4. Reference pacing models a first-time competent player (guided link at 35 s, food link at 60 s,
   clearing the jammed fibre lobe at 115 s, …), see `src/testing/referenceStage1.ts`.

Result: gate at **182.75 s**; first colony Biomass at ~150 s; first meal buffered (+1 AP).
Unchanged from the spec: all recipe rates, capacities, link rate/cost/cap, quiet supply, meal
size, gate thresholds, emergency reserve.

## Known gaps / not done in M1

- Real-hardware fps (integrated-GPU laptop) not measured; only SwiftShader numbers above.
- Firefox/Safari not tested; only Chromium.
- Link waypoint editing (dragging optional waypoints) is not implemented; links auto-route along
  a lifted arc. Link routes are not tested against terrain (sim validates length, type, ports,
  region/gate; the arc rises over the floor).
- Neural log (J), map (M), diagnostics overlay (Tab), audio, saves, settings for keybinds/volume
  are later milestones (M2–M8) and absent.
- The Stage 1 gate opens the outlet, but beyond it is a short tunnel ending in a soft membrane:
  the villus forest region is M2. HUD says so in-world (“still swelling open”).
- Pathogens: only the §9.1 patch growth/decay subset for the niche’s one small patch; no spread,
  immune orders or defensive colonies (M4).
- Machine integrity damage paths exist (G > 75 or P > 70) but cannot trigger in the niche.
- Middle-click copy, blueprint, fast travel: later milestones.
- In-browser CPU p95 (~7–8 ms) includes `render()` submission on a software rasteriser; a per-system
  split (sim / views / UI / submit) is not yet instrumented.

## M0 acceptance criteria (spec §17)

| Criterion | Evidence | Status |
|---|---|---|
| Clean install/build | `rm -rf node_modules dist && npm ci` → 0 vulnerabilities; `npm run typecheck` exit 0; `npm run build` → `dist/index.html` 0.64 kB, CSS 4.89 kB, JS 600.97 kB (153.99 kB gzip) | Pass |
| Pointer lock / release | e2e `menu loads, game starts…` asserts lock held in PLAYING; e2e `losing pointer lock pauses…` exits lock → PAUSED, Resume re-locks | Pass (Chromium) |
| Pause / resume | Same e2e: sim tick count frozen for 1.5 s while paused, advances after Resume; player does not move from keys pressed while paused; blur pauses (e2e `window blur pauses play`) | Pass (Chromium) |
| Test runner executes | M0: `npm test` → 8 files, 58 tests passed; `npm run test:e2e` → 6 passed (29.6 s) (M1 totals above) | Pass |
| Assets folders | `public/assets/` exists (bundled, relative paths); register in `ASSETS.md` | Pass |

## Requirement matrix (M0 scope, unchanged unless noted)

| § | Requirement | Implementation | Test / evidence | Status |
|---|---|---|---|---|
| 15.1 | Three.js WebGL 2 + TS strict + Vite + Vitest + Playwright, pinned versions, lockfile | `package.json` (exact: three 0.187.0, vite 8.4.2, typescript 7.0.2, vitest 5.1.2, @playwright/test 1.63.0), `package-lock.json`, `tsconfig.json` (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes) | typecheck/build/test runs above | Done |
| 15.1 | Folder separation per §15.1 | `src/app`, `sim`, `player`, `world`, `render`, `ui`, `tests` | `sim/` isolation unit test | Done for M0 (data/audio/persistence come later) |
| 16 | Scripts dev/typecheck/test/test:e2e/build/preview (+zip) | `package.json` scripts | All executed except `dev` interactively (dev server started during development) | Done |
| 16 | Vite `base: './'`, `dist/index.html` at root, relative URLs | `vite.config.ts` | `dist/index.html` references `./assets/...` | Done |
| 16 | ZIP of dist contents at archive root; verify by serving the extracted ZIP over HTTP | `scripts/zip.mjs` → `Gut_Feeling_itch.zip` (4 files, 151.3 KiB) | `unzip -l` shows `index.html` at root; extracted copy `diff -r` identical to `dist/`; served with `python3 -m http.server`, Playwright reached PLAYING with 0 console errors and 0 external requests | Done |
| 7.1 | Fixed step 4 Hz (dt 0.25 s) | `src/sim/FixedClock.ts`, `src/sim/Simulation.ts` | `FixedClock.test.ts` (exact tick counts at 30/60/144 fps), `Simulation.test.ts` (400 ticks = 100 s) | Done |
| 7.1 | ≤ 8 ticks per frame; slow rather than skip; never fast-forward background time | `FixedClock.advance` | `FixedClock.test.ts` (5 s stall → 8 ticks, 3 s dropped, no backlog; 3600 s → 8) | Done |
| 7.1 / 15.3 | Pause on blur, visibility change, pointer-lock loss; accumulator reset on resume | `GameApp.pauseIfPlaying`, `onStateChange('PLAYING')` → `clock.reset()` | e2e pause tests; `FixedClock.test.ts` reset case | Done (visibility path covered by code review only; headless cannot hide a tab) |
| 7.1 | Simulation in plain TS independent of Three/DOM/audio | `src/sim/*` | `Simulation.test.ts` scans imports: only relative `./` imports, no `document/window/rAF/Math.random` | Done |
| 7.1 | Tick order steps 1–6 | `TICK_ORDER` in `Simulation.ts` (commands → maturation → transfers → recipes → ecology → objectives); steps 2–6 are empty stubs in M0 | `Simulation.test.ts` order test | Skeleton done; phase logic is M1+ |
| 15.2 | Seeded PRNG, state persisted, cosmetic randomness separate | `src/sim/Random.ts` (sfc32 + cyrb128), `WorldState.rng`; cosmetic RNG instance in `SceneBuilder` | `Random.test.ts` (determinism, state round-trip, uniformity, bounds); `Simulation.test.ts` serialized-resume reproduces future | Done |
| 15.2 | Command queue applied next tick, validated, structured results, atomic | `src/sim/CommandQueue.ts`, `Simulation.applyCommands` (handler validates then mutates; throw → rejection) | `CommandQueue.test.ts`, `Simulation.test.ts` | Done (no gameplay commands registered until M1) |
| 15.2 | Stable IDs with persisted next ID | `allocateId` in `WorldState.ts` | `Simulation.test.ts` | Done |
| 15.1 | GameApp state machine BOOT→MENU→INTRO→PLAYING↔PAUSED/PANEL; FINALE/RESULTS/SANDBOX | `src/app/StateMachine.ts`, `src/app/GameApp.ts` | `StateMachine.test.ts`; e2e flows | Done; PANEL/FINALE/RESULTS/SANDBOX states exist but no screens use them yet |
| 15.1 | Menu does not leave a previous simulation ticking; sessions clean up | `onStateChange('MENU')` drops the session; teardown disposes renderer, scene, input listeners | e2e: after Main menu, `__gf.sim()` is null | Done |
| 13.1 | Boot screen with real progress, recoverable error + Retry | `Screens` boot/error panels; `GameApp.boot/retry/fatal` | Boot progress observed in e2e runs; error path by code review | Done (no asset loading yet, progress = real boot steps) |
| 13.1 | Main menu: New Game, Settings, Credits; Continue only with a valid save | `Screens.buildMenu` (Continue hidden: no saves exist in M0) | e2e menu test | Done for M0 |
| 13.1 / 2 | Opening: short skippable story, caption, explicit click to enter pointer lock | `Screens.buildIntro` (4 lines incl. spec caption, Next/Skip/Back, enter button), camera sweep (fade-free cut with reduced motion) | e2e uses Skip + enter | Done (story silhouettes art is M7) |
| 13.1 | Pause: Resume, Settings, Main menu (confirm); pointer released | `Screens.buildPause` | e2e pause test incl. confirm | Done (Save/Load arrive with persistence) |
| 13.3 | Pointer-lock denial shows recoverable instruction and retry | `GameApp.enterWorld` → notice on intro/pause | Code review; Chromium granted lock in all runs | Implemented, not exercised by a test |
| 13.3 | Settings persisted separately from saves | `src/app/Settings.ts` (localStorage, validated, write errors surfaced) | `Settings.test.ts`; e2e reload test | Partial: quality, resolution scale, adaptive, sensitivity, invert Y, FOV, camera bob, reduced motion. Missing: volumes, keybind remap, toggle sprint, subtitles, high contrast, colour-blind patterns, UI scale, fullscreen |
| 13.1 | Keyboard-navigable HTML menus, Esc always gives control back | Semantic buttons, autofocus, Esc navigates back; browser Esc exits lock → pause (no double handling) | e2e keyboard test | Done |
| 5 | Capsule controller: walk 5, sprint 8, jump 1.1 m, r 0.35, h 1.7, step 0.3, g 18, slope 45°, ground snap, no tunnelling, pitch ±85°, FOV 75 (65–100) | `src/player/Controller.ts` (1/144 s substeps, ray-probed step-up, average-velocity vertical integration) | `Controller.test.ts`: speeds, jump apex 1.03–1.12 m, steps 0.15/0.30 climb and 0.45 blocks, 25° ramp walkable/55° not, no slide when idle on slope, no airborne frames walking downhill, no tunnelling with 0.5 s frames, pitch clamp, kill-plane respawn | Done |
| 5 | Subtle, toggleable head bob | `GameApp.placePlayerCamera`; setting + reduced motion | Manual only | Done |
| 15.1 / 15.3 | Three Octree/Capsule collision on separate collision proxies | `src/world/CollisionWorld.ts`, `TestArena.ts` | Controller tests run against the real Octree | Done. Note: works around a three r187 Octree bug (root box padded only at min, so triangles on the top boundary vanished — caught by the step test) |
| 15.3 | Input: key state cleared on blur/visibility/lock loss; context menu suppressed only in play; panels don't leak input | `src/player/Input.ts` | e2e: keys pressed while paused don't move the player | Done |
| 15.3 | Resize updates camera and render size | `GameRenderer.resize` | Manual | Done |
| 15.3 | Context loss: pause, notice, restore | `GameRenderer` listeners, `#context-lost` overlay | e2e `WEBGL_lose_context` lose/restore test | Done |
| 15.4 | Quality presets Low/Medium/High with DPR caps 1.0/1.25/1.75 and a pixel budget | `src/render/QualityPresets.ts` (M1: shadows off at every tier per binding decision) | `Rendering.test.ts` | Done |
| 15.4 / DECISIONS | Adaptive resolution to hold ≥ 30 fps, never trading pixels when CPU-bound, logged | `src/render/AdaptiveResolution.ts`, `GameRenderer.sampleFrame` | `Rendering.test.ts`; observed live 1.0 → 0.9 → 0.8 with profile lines logged | Done |
| 15.4 | Debug perf overlay: fps, frame ms, draw calls, tick p95 (dev builds) | `src/ui/PerfOverlay.ts` (dev or `?debug`, F3 toggles) | Screenshots during development | Done |
| 15.4 | No shader compiles during play | `GameRenderer.warm` before menu; fixed light set | e2e asserts program count unchanged menu → play | Done |
| 15.4 | Measured fps/frame timings/tick p95/draw calls on actual hardware | `scripts/measure-perf.mjs` | See below | **Open**: only software-GL numbers so far |
| DECISIONS | itch.io deploy via GitHub Actions on push to `main` + manual dispatch, butler → `ITCH_URL:html5` with `ITCH_KEY` | `.github/workflows/deploy.yml` | Not executed (runs only on `main`; secrets live in GitHub) | Written, unverified |
| DECISIONS | CI on PRs/other branches | `.github/workflows/ci.yml` (typecheck, test, build, zip, e2e) | Run 48982843893: both jobs success | Done |
| DECISIONS | OpenGame quality gate | `opengame.json` (created with `opengame init`, no login) | `opengame check . --build --json` → `ok: true`, 0 findings, 3 files / 606,512 bytes, notices only (`.gitkeep` excluded; browser compatibility needs a hosted playtest) | Pass |

## Measured performance (M0, historical)

Software rendering only (SwiftShader on 4 Xeon cores, 1280×720, DPR 1, adaptive pinned off;
details in `docs/PERFORMANCE.md`):

| Tier | Draw calls | Triangles | CPU p95 (frame fn) | Tick p95 | Median frame | Heap |
|---|---|---|---|---|---|---|
| Low | 3 | 19,380 | 2.1 ms | 0.1 ms | 66.7 ms | 10.7 MB |
| Medium | 4 | 35,016 | 2.5 ms | 0.2 ms | 116.7 ms | 9.5 MB |
| High | 4 | 46,248 | 2.8 ms | 0.2 ms | 133.5 ms | 10.7 MB |

Frame times here measure a CPU rasteriser, not a GPU. **The 30 fps floor on an integrated-GPU
laptop has not been verified yet**; run `node scripts/measure-perf.mjs <url> low 10 --headed` on
such a machine and record the result here.

## CI

GitHub Actions run 48987202487 (`CI`, commit 7e66480, branch `claude/m1-first-playable`): job `check` (npm ci, typecheck, unit tests, build, zip) **success**; job `e2e` (all 10 Playwright tests on the e2e build) **success**. <https://github.com/azzaisme/gut-feeling/actions/runs/48987202487>

M0:

GitHub Actions run 48982843893 (`CI`, commit 506b853, branch `claude/m0-foundation`): job `check`
(npm ci, typecheck, unit tests, build, zip) **success**; job `e2e` (Playwright smoke tests on the
runner's own Chromium) **success**. <https://github.com/azzaisme/gut-feeling/actions/runs/48982843893>

## Known gaps / not done in M0 (historical)

- Real-hardware fps measurement (no GPU reachable from the dev container).
- Firefox/Safari not tested; only Chromium.
- Visibility-change pause is implemented but not covered by an automated test (headless tabs
  cannot be hidden); pointer-lock denial message path not exercised by a test.
- Settings subset only (see matrix). No audio, no saves (later milestones).
- `deploy.yml` has not run (it only runs on `main`, which this session must not touch).
- The M0 test arena is a functional test floor, not final art; the Safe Niche replaced it in M1 (the arena remains only as a controller test fixture).
