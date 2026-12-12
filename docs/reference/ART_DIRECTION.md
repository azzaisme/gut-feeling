# Art direction reference (owner-supplied, 2026-12-12)

`art-target.png` is the owner's target look (top: fermentation basin; bottom: distal colon hub).
Owner priorities, in order: **glassy glowing machines**, **palette & lighting**, **cute microbes**.
HUD restyle is lower priority. Do NOT add a player health bar (spec §5: no combat health).

Hard constraint: 30 fps floor on average integrated-GPU laptops (docs/DECISIONS.md). Approximate
the look cheaply — fresnel/rim + emissive inner liquid instead of refraction/transmission; fog, gradient
sky and rim light instead of volumetrics/DOF; instanced decorations; no new programs compiled in play.

Key traits to match:
- Saturated coral/pink tissue, warm amber backlight, mint/violet/teal accents, soft haze, glowing cyan streams.
- Machines as translucent glass-like organic domes/bladders with lattice ribs, glowing liquid fill, bubbles, bead-chain flows in clear tubes.
- Cute rounded colony microbes with simple faces; fluffy white immune cells with faces; shield-crest defensive colonies.
- Ground scatter: glowing bulb sprouts, moss clumps, violet crystal clusters, coral villi.
