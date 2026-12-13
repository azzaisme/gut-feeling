# M13 render & geometry audit

Owner request (M13): polished, smooth, tactile stylised 3D — believable lighting, clean silhouettes, rich colours,
clearly distinguishable materials; not "a collection of shiny procedural primitives"; do **not** just raise bloom or
add lights. Method: investigate the pipeline first (this section was written before any fix), then fix through the
shared factories / materials / render systems, one commit per fix area, each with a before/after crop in
`docs/screenshots/m13-audit/` and a line in the *Fix log* below.

All numbers in this document come from this container (SwiftShader software WebGL, 1280×720, DPR 1, three.js
0.187.0) unless marked as the owner's real-GPU run (`docs/perf-real-gpu.md`, Intel Iris Xe, 1920×1080). SwiftShader
proves function and counts (draws, triangles, passes, programs), not frame rate.

## Evidence tools (added for this audit)

| Tool | What it gives |
|---|---|
| `__gf.renderAudit()` (debug hook, `src/render/RenderAudit.ts`) | renderer config (tone mapping, exposure, output colour space, pixel ratio, drawing buffer vs CSS size, context `antialias`, `MAX_SAMPLES`, environment, fog), every post render target (size, MSAA samples, colour space, type), `renderer.info` and a per-mesh breakdown of what the current camera draws (triangles × instances, material type/key, transparency, roughness/metalness/emissive/envMap) |
| `__gf.renderTweak({...})` (debug hook) | A/B on the *same frame*: tone mapping (aces/neutral/agx/none), exposure scale, bloom strength/knee, FXAA amount |
| `scripts/m13-probe.mjs` | per tier: reference campaign 5 → fixed views (owner's `--campaign4` basin/distal viewpoints, the two reference-framed hero views, villi, microbes, fermenter) → `renderAudit()` JSON + screenshot |
| `scripts/m13-ab.mjs` | one game, several `renderTweak` variants captured on identical content |
| `scripts/m13-imgstats.py` | luma, mean saturation, clipped share (any channel ≥ 0.98), near-white share, hard-edge share (aliasing proxy: luma steps that happen in a single pixel) |
| `scripts/m13-crop.py` | same-rectangle crops side by side (nearest upscale so aliasing stays visible) |
| `seamStats()` (`src/render/GeometryKit.ts`) | shading-seam count (vertices at one position whose normals disagree by 8°–60°) and flat-shaded triangle share, per geometry |

Baseline captures: `docs/screenshots/m13-audit/before-*.jpg`, `before-high.json`, `before-low-medium.json`.

## Baseline numbers (M12 head, before any fix)

`renderer.info` per frame at the owner's measurement viewpoints after the Stage 1–5 reference campaign (1280×720):

| Tier | View | Draws | Triangles | Programs | Biggest triangle consumers (per view) |
|---|---|---:|---:|---:|---|
| Low | basin | 62 | 407 k | 38 | tissue 86 k, moss 50 k, villi near 49 k, villi far 39 k, chamber frame 29 k |
| Low | distal | 77 | 639 k | 38 | **arch lattice 187 k**, tissue 114 k, moss 50 k, villi far 43 k, tufts 41 k |
| Medium | basin | 70 | 820 k | 38 | **villi near 302 k**, moss 92 k, tissue 86 k, villi far 52 k |
| Medium | distal | 85 | 956 k | 38 | arch lattice 187 k, villi near 142 k, tissue 114 k, moss 92 k |
| High | basin | 73 | 1.22 M | 38 | **villi near 492 k**, moss 127 k, tissue 86 k, villi far 69 k, tufts 65 k |
| High | distal | 88 | 1.48 M | 38 | villi near 378 k, arch lattice 187 k, moss 127 k, tissue 114 k, tufts 108 k |

Every machine model together is < 120 k triangles in any view: **the triangle budget is spent on villi, ground
scatter and the arch lattice, not on machines.** 20–28 transparent meshes are drawn per view.

## Findings

### F1 Renderer setup
- `WebGLRenderer({ antialias: false })`, `outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping`,
  exposure eased per region by `GameApp.updateFog` (niche 0.92, villus 0.95, basin 0.98, distal 0.95).
- Pixel ratio = min(devicePixelRatio, tier cap 1.0 / 1.25 / 1.75, pixel budget) × adaptive scale × user scale.
  Drawing buffer = CSS size × ratio (`renderAudit`: 1280×720 buffer for a 1280×720 canvas at DPR 1 on every tier).
- Lights: one hemisphere (0.95) + one directional key (1.8), no shadows, **no environment map** (`scene.environment = null`).
- Fog: `FogExp2` with a bright rose colour (#a04c60–#b0605e), applied in the material shaders.

### F2 Post chain and antialiasing
| Tier | Path | Scene target | AA | Extra full-screen-ish passes |
|---|---|---|---|---|
| Low | scene → **canvas directly** | none | **none** (canvas `antialias:false`) | 0 |
| Medium | scene → RT → bright (⅛) → blur H → blur V → composite | 1× RGBA8 | **none** (samples 0) | 1 full + 3 at ⅛ res |
| High | as Medium at ¼ res + haze downsample/blur H/V (¼) + composite with depth haze | 4× MSAA | MSAA ×4 | 1 full + 6 at ¼ res |

Because the scene is drawn into a render target on Medium/High, the canvas `antialias` flag cannot help there; on
Low it is simply off. **Low and Medium have no antialiasing at all** — hard-edge share (single-pixel luma steps on
edges) 0.13–0.19 in every baseline view. The bloom/haze passes run on the already tone-mapped image, so they do
not add aliasing, but they do not remove it either. There is no FXAA/SMAA pass.

### F3 Colour space of the scene target (double sRGB encoding)
The scene RT is flagged like an XR target so the scene's programs keep tone mapping + sRGB output in-shader (same
program keys as drawing to the canvas — good, no per-tier recompiles). But its texture is `SRGBColorSpace`, so three
allocates it as `SRGB8_ALPHA8`: the hardware sRGB-encodes the already sRGB-encoded shader output a second time on
write and decodes once on read. The composite therefore sees correct display values, but they were stored with
8 bits after a *second* sRGB curve: near white the storage step is ≈ 2.2/255 of display value instead of 1/255 —
**half the precision exactly where the glowing liquids and highlights live (banding in bright gradients)**. The
same mismatch is why M12 had to toggle the XR flag around `initRenderTarget` (the MSAA renderbuffer was RGBA8 while
the resolve texture was SRGB8_ALPHA8). No pass applies tone mapping twice (the post ShaderMaterials contain no
`tonemapping_fragment`/`colorspace_fragment`; the composite writes display values straight to the canvas).

### F4 Bloom threshold sits inside the fog/haze range (correction made during the audit)
The bloom threshold is a soft knee from **0.55 to 0.93 of display luma** on the tone-mapped image. The rose fog,
the haze band, the wet-floor grazing reflection and the pink walls sit at display luma ≈ 0.5–0.7, so large areas of
*non-emissive* surface pass the threshold and are screen-blended back at 0.62 (High) / 0.47 (Medium): a uniform
milky lift. Settled-frame A/B on the real M12 build (`m13-ab.mjs --settle=24` against a worktree build of the audit
commit): distal hero mean saturation **0.54 without bloom → 0.50 with it**, mean luma +0.07. M12 raised the High
bloom to 0.62 to make glows "read" — the symptom (emissives look weak) actually comes from F5/F6.
*Correction:* the first A/B (`audit-bloom-tonemap-basin.jpg`) attributed the violet column and pink wash over the
basin dome to bloom. Repeated captures showed that column in M12 **with bloom off** too and in ≈ 40 % of frames
with the simulation paused: it is a time-animated additive effect in the basin view (F11), not bloom. All later
A/Bs wait 24 frames after a teleport and capture the first variant again at the end to detect drift.

### F5 Tone mapping desaturates and hue-shifts emissives
three.js `ACESFilmicToneMapping` (fitted RRT+ODT with a 1/0.6 pre-exposure) pushes bright saturated colours toward
yellow/white: the amber liquid reads pale yellow, lime cells read pastel. Same frame, no bloom: ACES saturation 0.49,
**Neutral (Khronos PBR Neutral) 0.57**, AgX 0.41 (AgX desaturates even more). Neutral keeps base colours below
≈ 0.8 untouched and compresses only highlights, preserving hue. Available in the installed three 0.187.

### F6 Emissive terms clip to white
In `Materials.ts` the machine/glass/microbe shaders add many **pure-white** emissive terms: fixed-direction `glint`
(×1.2 glass, ×1.4 frames, ×0.35 bodies, ×0.6 microbes), a window `streak` (×0.5), near-white fresnel rims
(`mix(shell, white, 0.5) · rim³`), the meniscus `(liqCol + 0.45) · 1.7` (adds white to every channel), bubbles mixed
with white. Nothing limits the total, so overlapping terms clip channels to 1.0 and lose hue and surface detail
(clipped share 3–8 % per baseline view). The emissive is already modulated by patterns (bubbles, depth, fresnel),
which is good; the problem is additive white and no hue-preserving limit.

### F7 PBR / material families
| Family | Material today | Problem |
|---|---|---|
| Flesh / machine bodies | `MeshStandardMaterial` roughness 0.36, metalness 0 | plastic-glossy; same roughness as caramel frames, pebbles and moss (all share the body program) |
| Tissue floor/walls | roughness 0.6 (0.2 on wet floor), `envMapIntensity 0` | ok; wet floor gloss faked by emissive haze reflection |
| Glass shells | roughness **0.12**, transparent, DoubleSide | under a 1.8 key light GGX gives hot specular spots; plus emissive glint ×1.2 + streak → blow-out |
| Caramel frames | body program with aGlow ≥ 2 | look made only of emissive (honey edges, glint ×1.4); no own roughness |
| Liquid | glass program, emissive only | fine pattern work, but clipped (F6) |
| Microbe jelly | roughness 0.32 | ok; white glint and rim clip |
| "Metal" tool (bronze barrel, brass rings) | body program, **metalness 0** | there is no metal anywhere: no metalness and no environment to reflect, so bronze is orange plastic |

No organic material is metallic (good). The real gap is **no environment lighting**: without an env map, specular
can only come from the two analytic lights, so glass/metal/wet looks are all faked with additive white emissive.

### F8 Normals and shading seams (`seamStats`, built in Node from the real scene builders)
| Geometry | Seam positions | Flat-shaded tris | Root cause |
|---|---:|---:|---|
| Region tissue (walls+floor), per region | 2 455–3 450 | 3–4 % | wall/alcove builders emit **non-indexed triangle soups** then call `computeVertexNormals` → facet normals (faceted walls) |
| Villus near LOD (×330 instances in view) | 31 / 728 | 0 | `wobble()` displaces then `computeVertexNormals` on an indexed capsule: the UV seam column is split → hard vertical seam on every villus |
| Distal arch lattice | 1 124 | 0 | wobbled spheres/tubes (same as above) |
| Basin chamber frame | 113 | 0 | same |
| Machine models (fermenter 88, enzymeGland 158, defensiveColony 165, mucusGland 91, nutrientMixer 75 …) | 1–165 | 0–18 % | wobbled lathe/sphere seams; octahedron gems are intentional facets |
| Ground scatter moss / tufts | 3 / 16 | ≈ 0 | wobbled spheres |
| Crystals | 28 / 58 | 100 % | intentional faceted crystals (kept) |
No `flatShading` flag is set anywhere; no negative scales are used; `flipFaces` flips normals consistently.

### F9 Tessellation is not a per-tier parameter
- Machines: High uses `MachineModels.ts`; Low and Medium use **`MachineModelsLow.ts`, a 787-line copy** with every
  segment count halved (swapped per tier). Medium therefore draws the Low machine silhouettes.
- Landmarks (arch lattice 187 k tris, chamber frame 29 k), scatter, cavern and the held tool use one fixed
  tessellation on every tier — Low draws the 187 k-triangle arch lattice.
- Counts are not tied to size: scatter sprout bulbs (4.5 cm) are 12×8 spheres, the moss carpet a 40×20 sphere.

### F10 LOD
- Villi: two instanced buckets split at 7 / 14 / 22 m (Low / Medium / High): near capsule **1 496 tris**, far
  capsule **112 tris** (13 : 1, no middle step) → visible popping at the split and 300–490 k triangles in the near
  bucket on Medium/High.
- Ground scatter: no LOD and no culling (bounding sphere = whole region): every instance of every layer is drawn
  at full detail wherever the camera looks (moss alone 3 848 tris × instances).
- Machines: no distance LOD (small share, see baseline table).

### F11 Transparent overdraw
20–28 transparent meshes per view: additive haze cards and shafts, motes/bubbles (points), mucus films, glass shells
(DoubleSide), pads. In the basin hero view a time-animated additive effect periodically draws a violet column over the dome and
washes the lower-right third (`before-high-basinHero.jpg`; present with bloom off, not driven by simulation time;
not yet attributed to a single mesh — listed as a remaining gap).

### F12 Ambient occlusion / contact
No AO of any kind. Machines get one soft contact disc each (`MachineViews`); colonies' microbes, scatter and
landmark roots have no contact darkening, so parts read as floating primitives where they meet.

### F13 Stretched primitives
Scatter: moss carpet = sphere scaled to 20 % height (pinched poles), moss bumps / tufts / pebbles = squashed UV
spheres; sprout bulbs = stretched spheres. Machines use many non-uniformly scaled spheres for lobes/segments.

### F14 Resolution / DPR
- Native resolution on every tier at DPR 1 (buffer = CSS size). On a DPR 2 display High is capped at 1.75 →
  the browser upsamples 1.75 → 2 (slightly soft) although the pixel budget would allow 2.
- A DPR change without a window resize (moving the window to another monitor, browser zoom) is not observed.
- Post targets follow the drawing buffer every frame (correct); bloom/haze targets are ¼ / ⅛ res by design.

### F15 Tier default
Settings default to Medium for everyone; the GPU string is read only for the stats panel.

## Fix plan (one commit per area; costs re-measured after each)
1. Normals → `smoothNormals()` (weld by position, crease angle) in the shared kit, used by `wobble` and every wall builder.
2. Tessellation → `withTessellation(scale)` + `sphere/torus/capsule/cylinder/lathe/tube` factories in GeometryKit;
   tier scales Low 0.5 / Medium 0.75 / High 1.25; `MachineModelsLow.ts` deleted.
3. LOD → three-bucket villi LOD with a middle mesh; distance buckets for ground scatter.
4. Organic shapes → lathe-profile cushions/pebbles/bulbs from the factories instead of squashed spheres.
5. Colour pipeline + tone mapping + bloom → RGBA8 scene target (single encode), Neutral tone mapping, bloom threshold
   above the fog/haze range and lower strength.
6. Emissive → hue-preserving emissive limiter and tinted (not white) highlight terms.
7. PBR → small procedural PMREM environment, per-family roughness/metalness inside the shared programs, glints
   replaced by real env specular.
8. AA → FXAA folded into the composite for Low/Medium (Low goes through the cheap composite), MSAA ×4 on High.
9. DPR → High cap 2, DPR-change listener; first-launch tier from the GPU string.
10. AO → baked vertex AO in `mergeParts` (ground + part-proximity occlusion), contact discs under colonies.

## Fix log
(root cause → fix → evidence → cost; filled per commit)

**Fix 1 — normals (F8).** Root cause: wall/alcove builders emitted triangle soups and `wobble()` recomputed
normals per index, so soups got facet normals and every UV-seam column became a hard seam. Fix: `smoothNormals()`
in `GeometryKit` (welds by quantised position, area-weighted, 60° crease so real rims stay sharp) replaces
`computeVertexNormals` in `wobble` and in every wall/alcove/stream/bank builder (Niche/Villus/Basin/Distal scenes,
Cavern, Scatter). Evidence (`seamStats`, unit test `RenderQuality.test.ts`): region tissue seams 2 455–3 450 → 4–16
positions (merged-part contacts), flat-shaded share 3–4 % → 0.6–0.9 %; villus near LOD 31 → 0; arch lattice 1 124 → 0;
chamber frame 113 → 0; fermenter 88 → 0, enzymeGland 158 → 36 (octahedron gems, intentional), moss 3 → 0; crops
`fix1-normals-villi.jpg`, `fix1-normals-wall.jpg`. Cost: 0 draws, 0 triangles, 0 programs; boot +≈ 0.3 s CPU in
Node for all four regions (one Map pass per mesh).

**Fix 2 — tessellation per tier (F9).** Root cause: segment counts were literals in each file and Low/Medium
read a 787-line halved copy (`MachineModelsLow.ts`), so Medium drew Low silhouettes while landmarks/scatter were
fixed for every tier (Low drew the 187 k-tri arch lattice). Fix: `GeometryKit` factories `sphere/torus/capsule/
cylinder/cone/latheOf/tube` + `strut` take authored (High-reference) counts × the tier scale (Low 0.5, Medium 0.75,
High 1.25) with a size cap (no edge shorter than 5 / 3 / 1.8 cm), set by `withTessellation(tier)`; every machine,
landmark, scatter and pathogen file uses them; `MachineModelsLow.ts` deleted; `MachineViews.setTier()` builds a
tier's machine set once and swaps geometries (same attributes/programs). Landmark/scatter tessellation follows the
tier chosen at boot. Evidence: `fix2-tessellation-fermenter.jpg` (Medium struts lose their polygonal outline);
unit tests `RenderQuality.test.ts` (per-tier counts, size caps, Low < Medium < High). Cost (`m13-probe`, after
campaign 5, 1280×720): **Low** basin 407 k → **288 k** tris, distal 639 k → **376 k**; **Medium** 820 k → **720 k**,
956 k → **799 k**; **High** 1.22 M → 1.49 M, 1.48 M → 1.93 M (High spends the headroom; villi LOD in fix 3 takes most of
it back). Draws and programs unchanged (62/77, 70/85, 73/88; 38).

**Fix 3 — LOD (F10).** Root cause: villi had two buckets 13 : 1 apart in triangles (popping, and up to 490 k tris in
the near bucket), scatter had no LOD at all, and an `InstancedMesh` draws every instance including those behind
the camera. Fix: three villus buckets (near 1 496 / **mid 384** / far 112 tris, radii Low 3/10, Medium 7/20,
High 12/34 m); scatter layers get a far bucket built from the same builder at Low tessellation (Medium/High) and
tiny layers (sprouts, mushrooms) a draw distance (22 / 32 / 46 m); both re-pack when the camera moved ≥ 2 m or
turned ≥ 15°, skipping instances outside a widened horizontal view cone (`LodView.ts`: half-FOV + 28°, always keep
< 4 m). Far buckets get instance colours at creation so the warm-up compiles the play program (the first build
showed 39 programs; fixed → 38). Evidence: `fix3-lod-villi.jpg` (same look, Medium). Cost (1280×720, campaign 5,
after fix 2): **Low** basin 288 k → **251 k**, distal 376 k → **350 k**; **Medium** 720 k → **435 k**, 799 k → **578 k**;
**High** 1.49 M → **926 k**, 1.93 M → **1.19 M**. Draws +1 (Low) / +4–7 (Medium/High: mid + far buckets); programs 38.
Re-pack CPU: one loop over ≤ 1 000 villi + scatter spots per 2 m / 15°, no per-frame cost.

**Fix 4 — tone mapping, exposure, bloom, scene-target colour space (F3, F4, F5).** Root causes: ACES (with its
1/0.6 pre-gain) desaturated/hue-shifted bright emissives; the bloom knee (0.55–0.93 display luma) included the
fog/haze/walls, lifting the whole image; the sRGB-format scene target double-encoded and lost highlight precision.
Fix: `NeutralToneMapping` (three 0.187) with region exposures ×1.15 to match mid-tones (A/B 1.0/1.15/1.25 →
1.15); bloom threshold on the **brightest channel** with knee 0.82–1.0 (squared), so only genuinely bright
emissives bloom and in their own hue; strength 0.62 → **0.34** (Medium ×0.75); scene target `internalFormat =
'RGBA8'` (single encode, same program keys, M12's MSAA re-init workaround removed). No pass applies tone mapping
or colour conversion twice (post shaders are raw `ShaderMaterial`s writing display values). Evidence (settled
frames, M12 worktree build vs this build, High): `fix4-tonemap-bloom-basin.jpg`, `fix4-tonemap-bloom-distal.jpg`;
basin hero saturation 0.49 → **0.56**, distal hero 0.50 → **0.53**, mean luma −0.04 (less milky lift). Cost: 0
draws, 0 triangles, programs 38 (tone mapping is part of every program key; all compiled at boot as before).

**Fix 5 — emissive colour (F6).** Root cause: pure-white emissive terms (glints ×0.35–1.4, window streak, white
fresnel rims, `(liqCol + 0.45)` meniscus, white bubbles) added on top of each other with no limit, clipping channels
to white and erasing hue and pattern. Fix (shared programs, no new variants): highlight terms take the hue of what
they sit on (liquid, honey frame, jelly, body colour) and are 45–55 % weaker; the meniscus/bubbles glow in the
liquid's own colour; a hue-preserving soft limiter (`KEEP_HUE_GLSL`: knee 0.9 → ceiling 1.7 on the brightest
channel, whole vector scaled) runs last in the machine/glass/microbe, tissue and villus emissive. Evidence (settled
A/B, fix-4 worktree build vs this build, High): `fix5-emissive-fermenter.jpg` (amber meniscus instead of a white
band, frame highlights honey instead of white plastic), `fix5-emissive-microbes.jpg`; fermenter view saturation 0.61
→ **0.65**, clipped share 4.6 % → **3.8 %**. Cost: a few ALU per fragment in existing programs; 0 draws/tris/programs.

**Fix 6 — PBR / material families (F7).** Root causes: no environment lighting at all (specular only from the two
analytic lights, so glass/metal/wet looks were faked with white emissive), one roughness (0.36) for flesh, caramel
frames, pebbles and moss, and no metal anywhere (the "bronze" tool was orange plastic). Fix: `Environment.ts` builds
a procedural cavern environment (gradient vault + four soft glow patches in the game's light colours, radiance
×0.55) and pre-filters it once into a PMREM at boot (and after a context restore). Families inside the shared body
program by the aGlow band each part already carries (`FAMILY` in Materials.ts): flesh 0.55 rough, caramel/pearl
frames 0.30, **metal (new band ≥ 4, used by the tool's bronze barrel and brass rings) metalness 0.92 / roughness
0.34**, glass 0.08, microbe jelly 0.40; IBL per family (glass 1.0, jelly 0.7, flesh/frames 0.45, villi 0.25, tissue
0). Found on the way: three 0.187 ignores `material.envMapIntensity` for materials lit through
`scene.environment` (it applies `scene.environmentIntensity` to all) — the first attempt lit the tissue floor with
the full env and washed it pink (clipped share 29–50 %); the env is therefore assigned per material
(`setSharedEnvironment`), tissue opts out. Hemisphere fill 0.95 → 0.8 so the ambient total stays put ("no extra
light"). Evidence: `fix6-pbr-tool-glass.jpg` (metal tool with env reflections, glass reflecting the vault, frames
less plastic), `fix6-pbr-microbes.jpg`; unit tests for family ranges and the tool's metal parts. Cost: one
256-px PMREM (≈ 6 MB VRAM incl. mips) generated once at boot; one extra `textureLod` pair per fragment on IBL
materials; 0 draws/tris; programs unchanged in play (all compiled at boot).

**Fix 7 — antialiasing across the pipeline (F2).** Root cause: the scene renders into a target on Medium/High, so
the canvas `antialias` flag cannot apply; Medium's target had 0 samples and Low drew straight to an
`antialias:false` canvas — no AA at all on the two tiers the average laptop uses. Fix: FXAA (3.11 console variant,
early-out on low contrast) folded into the existing composite pass, sampling the tone-mapped display image (after
tone mapping, before bloom/grade, so the blurred bloom/haze layers cannot re-alias it): on for Low and Medium; High
keeps MSAA ×4 on the scene target. Low now goes scene → composite (FXAA + the shared grade/vignette; no bloom passes),
so all tiers share one look. Evidence (settled A/B vs the fix-6 build, distal hero): hard-edge share **Low 0.41 →
0.13, Medium 0.37 → 0.13** (High MSAA ≈ 0.15–0.19); `fix7-aa-low.jpg`, `fix7-aa-medium.jpg`. Cost: Medium +9 texture
taps in the composite on edge pixels only (early-out elsewhere), no extra pass; **Low +1 full-screen pass** (scene
target write + one composite read: at 1080p ≈ 2 × 8 MB of bandwidth per frame) and +1 draw; programs unchanged (the
composite program existed on every tier and is warmed at boot).

**Fix 8 — resolution / DPR and first-launch tier (F14, F15).** Root causes: High was capped at 1.75 so a 2× display
was upsampled 1.75 → 2 by the browser (a fine resampling grid over the whole image); a DPR change without a resize
was not observed; every player started on Medium. Fix: High cap 2 (the 3840×2160 device-pixel budget still
applies; Medium 1.25 and Low 1.0 unchanged — Low/Medium stay cheap); a `matchMedia('(resolution: …dppx)')` watcher
re-runs `resize()` on DPR changes; `tierForGpu()` maps the unmasked renderer string to a default (software → Low,
phone GPUs → Low, integrated Intel/AMD-APU/Apple-M → Medium, discrete NVIDIA/AMD RX/Intel Arc → High, unknown →
Medium), applied and persisted on first launch only (`SettingsStore.setDetectedQuality`; a stored choice always
wins; "Reset to defaults" returns to the detected tier). Evidence: `fix8-dpr-high-2x.jpg`;
`fix8-dpr-check.jsonl` (`scripts/m13-dpr-check.mjs`): drawing buffer = CSS × ratio on every tier (Low 1280×720 @1,
Medium 1600×900 @1.25 on 2×, High 2560×1440 @2 on 2×), scene/bloom targets follow a resize (High 2000×1200 + 500×300
after 1000×600), High scene target 4 samples; detected tier in this container = low (SwiftShader). Unit tests:
GPU strings, persistence rules, DPR policy. Cost: High on 2× displays renders 1.31× the pixels it did (2.0² vs 1.75²)
— High only; Iris-Xe laptops at DPR 1 are unaffected.

**Fix 9 — ambient occlusion and contact (F12).** Root cause: no occlusion term anywhere, so parts that meet
(lobes on a body, roots in the floor, moss bumps) read as separate primitives floating on each other. Fix (cheap,
all tiers, no shadow maps): `mergeParts(parts, { ao })` bakes a sphere-occluder AO (each part's bounding sphere
occludes the other parts' vertices, normal-weighted solid angle; overlaps count as half-covered; max −60 %) plus a
ground-contact term near y = 0 into the vertex colours. Used by every machine body (`mergeBody`), every ground
scatter layer and the basin chamber frame (no ground term there); the machine contact discs (M7) remain. Evidence:
`fix9-ao-basin.jpg`, `fix9-ao-fermenter.jpg` (darker joints and floor contact, open tops unchanged); unit test
"darkens vertices near the floor and between parts". Cost: 0 at runtime (colours only); boot +≈ 0.1–0.2 s CPU per
machine tier build (Node: all models Low 151 → 224 ms, High 243 → 435 ms). SSAO/GTAO was not added: on the Iris
Xe the frame is GPU-bound and a depth-normal pass plus a full-res AO pass would cost more than the whole bloom chain.

**Fix 10 — organic shapes instead of stretched primitives (F13).** Root cause: ground scatter was built from UV
spheres squashed to 20–60 % height (pinched poles, perfect elliptical outlines, the moss carpet a 40×20 sphere).
Fix: new factories in `GeometryKit` — `mound()` (lathe cushion: flat underside, rolled edge, domed top, footprint
stretch that keeps a round section, smooth lumpiness), `teardrop()` (rounded at both poles, cosine-spaced rings),
`mushroomCap()` (rolled rim, gill-side underside) — all tier-tessellated with welded normals; moss carpets + bumps,
tuft bases, pebble cells, sprout buds and mushroom caps now use them. The smoothing crease angle moved 60° → 70° so
6-sided Low/far LODs stay smooth. Evidence: `fix10-organic-scatter.jpg` (lumpy grown carpet with a rolled edge,
teardrop buds); seam test still passes for every scatter layer incl. far buckets. Cost: moss near geometry
3 848 → ≈ 2 600 tris per instance at High (the lathe needs no wasted pole rows); other layers ±10 %; 0 draws/programs.
Not converted (remaining gap): non-uniformly scaled spheres inside some machine models (lobes, segments) — they are
smaller on screen and share their silhouettes with the M12 art; converting them is per-model art work.

## Gloop pass (owner, after M13: "make things look better and gloopier")

Read as: wet, slick, gummy, softly melting — through the shared systems again, no per-object edits.
- **Wet film**: organic programs moved to `MeshPhysicalMaterial` with a real clearcoat (`GLOOP` in Materials.ts:
  flesh 1.0 / 0.10, microbe jelly 1.0 / 0.06, villi 0.9 / 0.12), flesh base roughness 0.55 → 0.45; the cavern
  environment gained four small, very bright "light windows" so every coated surface catches crisp glints.
- **Gummy body**: stronger light-through-the-edges term on flesh (rim² × 0.42 plus a faint inner fill).
- **Melty blobs**: `mergeParts(…, { goop })` bakes low-frequency swelling (bulges out more than in) and a melted
  base flare into machine bodies (0.18 of part radius) and scatter (0.12). Displacement runs along fully welded
  normals so creases never crack; faceted gems, thin stalks, caramel/pearl frames and metal stay crisp (the honey
  cage needs clean edge normals — goopifying it turned it chocolate in the A/B).
- **Goo puddles**: a deep-wine jelly pool with a lobed outline under every machine (one instanced draw, body program).
- **Wet floor**: noise-driven slick patches on the tissue floor (darker, more saturated, mirror-glossy).
- `smoothNormals` now clusters per position (greedy + merge pass) so displaced fans can never half-merge into seams;
  `seamStats`' flat metric only counts triangles whose normal *is* the face normal.
Evidence: `gloop-basin.jpg`, `gloop-microbes.jpg`, `gloop-distal-hero.jpg`, `gloop-villi.jpg`. Cost: +1 draw (puddles,
≈ 1.9 k tris each instance at High); clearcoat adds one specular lobe per light + one env lookup on organic materials
(GPU ALU, no extra pass); programs unchanged in count (physical replaces standard for those materials, compiled at
boot); boot +≈ 0.1 s CPU for the goop bake.

Gloop follow-up: the clearcoat lobe is part of the program key, so it follows the tier chosen at boot
(`setGloopTier`): **Low keeps the single-lobe programs** (coat 0; the goop shapes, puddles, gummy rim and wet
floor still apply), Medium/High get the wet coat. With the coat on Low, m8-memory ran past its 5-minute budget on
SwiftShader; without it, 4.8 min with programs flat at 38. The m7 audio test raced the music-mood switch (it read
the mood as soon as any sound played, menu music included); it now waits for the mood.

## Mucus pass (owner: "cover everything in mucus, I want it to feel kind of gross")

- **Shared mucus coat** (`mucusGlsl` in Materials.ts) in every organic program — tissue walls/floor, machine bodies
  and frames, glass shells (milky smears raise their opacity), microbes (half strength, faces stay readable), villi,
  the held tool (half strength on metal): a clear glossy film everywhere (roughness → 0.05), yellow-green semi-opaque
  slime where it is thick (noise blotches, pooled on downward faces, drip trails), glistening highlights from a light
  above the viewer's shoulder plus a tinted slimy fresnel. Drip trails slide slowly down steep faces on two fixed
  world-axis lane sets (a first version derived lanes from the surface tangent, which spun around thin struts and
  aliased into scratches; a trapped-bubble speckle was dropped for the same reason). Runs at the emissive stage,
  before lighting, so colour and roughness change for real. Floor wet patches became yellow-green mucus pools.
- **Hanging drips and strings** (`mergeParts(…, { drips })`): slime teardrops hanging from overhangs of every machine
  body (7 each), the basin chamber cage (28) and the distal arch lattice (48); about a third stretch into strings
  down to the floor with a splat. Same program and draw as the model.
Evidence: `mucus-basin.jpg`, `mucus-fermenter.jpg`, `mucus-distal-hero.jpg`, `mucus-villi.jpg`. Cost: one shader
block (two noise lookups + a small loop) in existing programs; drips ≈ +1 k triangles per machine model (model
triangle ceiling in `ArtPass.test.ts` 260 k → 300 k at authored detail), +≈ 8 k on the cage, +≈ 14 k on the arch;
0 draws; program count unchanged.
Mucus cost note: on Low the coat is the "lite" variant (`GF_MUCUS_LITE`, chosen at boot with the clearcoat: no
animated drip-trail loop). On SwiftShader Low frames are still ≈ 11 % slower (median 300 → 333 ms in the niche
walk; boot unchanged at ≈ 4.2 s). Tests that were already at 75–98 % of their time limits on software GL got more
headroom (m7 audio/settings 60 → 120 s, m8-memory 300 → 420 s), and the m8 import test no longer compares the
wall-clock "(just now / 1 min ago)" suffix of the slot label.

## Mucus mass pass (owner: "I didn't mean a texture or shader … things need to be covered in mucus", like the reference)

Mucus is now **geometry**, built through the shared kit and merged into each machine's own draw:
- **Pours** (`addMucusPours`): thick, bulging flows of goo, flattened against the body (1.7× wide, 0.6× deep),
  that emerge from the surface 55–85 % up, follow the model's real silhouette (angle × height bins), fall straight
  off overhangs and spread into a fat puddle on the floor. Glass machines keep their domes clean (as in the
  reference): a lumpy **goo collar** oozes out where the dome sits and the flows run from there to the floor. The
  mucus gland pours a curtain (9 flows, 1.5× thick). Counts follow the tier: Low 2 pours / 4 drips, Medium 3 / 5,
  High 4 / 7 (+ the gland's curtain).
- **Mucus family** in the shared body program (aGlow band 6–7, `FAMILY.mucus`): creamy-ivory goo, warm light
  soaking through the thin edges, slow flow streaks, wet glints from any angle, roughness 0.04 — opaque because it is
  thick. No new shader program (38 stay). Hanging drips/strings and the floor **slime slicks** (a scatter layer, +1
  draw per region) use it too.
- The painted shader slime from the previous pass is toned back to a faint wet film; the old flat goo-puddle batch is
  removed (−1 draw; every pour lands in its own puddle). A first try with a thin translucent mantle read as a
  plastic bag and was dropped; pours sampled from the glass dome showed through it as white spikes and were moved
  to the collar; arch pours produced a mid-air spike (the arch is not centred on its own axis) and were removed.
Evidence: `mucus-mass-basin.jpg`, `mucus-mass-distal-hero.jpg`, `mucus-mass-fermenter.jpg`; unit test "every
machine model carries real mucus geometry reaching the floor". Cost vs the M13 final build at the owner's
viewpoints: Low 272 k / 367 k → **313 k / 421 k** triangles, Medium 502 k / 623 k → **585 k / 721 k**, High 999 k /
1.26 M → 1.19 M / 1.51 M (≈ 3–4 k triangles per machine at Medium); draws ±1; programs 38. Model budget test:
heroes < 42 k, others < 26 k, total < 450 k at authored detail.
