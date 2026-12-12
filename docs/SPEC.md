# GUT FEELING
## Complete game design and implementation specification — Three.js

**Document status:** v2 — complete production handover for Claude Code / Codex (sections 0–20). **Target:** Complete playable desktop browser game, packaged for itch.io. **Genre:** First-person biological factory, resource management, ecosystem restoration and survival. **Theme:** Tiny Worlds. **Mode:** Single-player. **Engine:** Three.js + TypeScript, not Godot, not PlayCanvas.

> A tiny engineer inside a recovering human must regrow a devastated microbiome, build living metabolic networks, and keep the ecosystem alive through the chaotic everyday habits of its host.

## 0. Instructions to the implementing agent

Read this entire document before changing code. This is the factory-building version of Gut Feeling, not the later stomach defence FPS. Do not reuse shooter mechanics as the primary loop. The player is an engineer, not a soldier. The human's brain and autonomic nervous system are the director, not a separate robot. The opening explains why the ecosystem collapsed and teaches the player by making them solve an actual problem. The experience must not feel like a reskinned Satisfactory: machines are living organisms, flows are biological, and successful factories are resilient ecosystems, not merely high-throughput production lines.

Deliver the complete game: boot, main menu, opening, six campaign stages, all functional machines and utility fittings, dynamic events, finale, results, settings, saves, credits and a deployable static build. Start with a vertical slice and then implement every stage in this same repository. Do not stop after the vertical slice. Keep a `STATUS.md` with implemented/tested/unimplemented requirements, a `README.md` containing exact run/build/deploy commands, and `ASSETS.md` recording all asset origins/licences. Never claim a test passed unless executed. If an asset is missing, build a finished original procedural alternative; no graybox release, stock cubes as machines, dead menu buttons, TODO gameplay, or dependencies on paid services. Use the values in this document as initial tuning, not medical claims. Sections 7–20 supply binding implementation detail and resolve earlier ambiguous rules; use the more specific later rule if a conflict occurs. Where a specific mechanic has not been decided in earlier discussions, the following spec makes a production default; change only with a documented rationale and preserve the pillars.

## 1. Creative direction and product boundaries

### 1.1 Pillars

- **Grow, don't manufacture:** infrastructure sprouts, pulses, consumes nutrients, matures and can become unhealthy. Pipes are membranes and capillaries, machines are organisms.
- **Living economy:** production is valuable only if it supports healthy colonies, balanced chemistry and barrier function. A system that makes huge amounts of one resource but poisons the biome is a failed factory.
- **The host is the weather:** meals, stress, sleep, dehydration and residual pathogens change supply and operating conditions. The autonomic system issues useful forecasts and signals, not arbitrary quests.
- **Visible restoration:** brown, damaged, sparsely populated surfaces become lush, colourful, animated microcosms. Every successful connection and colony changes the scene.
- **First-person tactile engineering:** place, connect, inspect and troubleshoot while walking through a tiny world. Clear flows and readable status indicators are more important than complex pipe routing.
- **Fun first:** generous refunds, no punishing hunger clock, readable emergencies, snappy controls, discovery and satisfying chain reactions. Biological inspiration, not a medical simulator.

### 1.2 Audience and scope

Target an initial 45–70 minute first campaign, with an optional post-ending sandbox in the same world. A new player sees a functional factory within 3 minutes, the first growing colony within 5, and a meaningful disturbance by 10. Experienced players may finish faster. Design for keyboard/mouse desktop browser, 16:9 preferred, minimum usable 1280×720. Offline after initial load; no servers, accounts, multiplayer, online leaderboard, mobile control scheme or infinite procedural terrain. Four connected regions plus the waste outlet, handcrafted. No need for real-time offline simulation. No conventional guns, shooting waves, crafting inventory micromanagement, or conveyor-belt megafactory progression. No photoreal medical gore. No hard fail because a player spent a minute decorating.

## 2. Story and tutorial without a tutorial screen

A human suffered a nasty gastrointestinal infection. The infection disrupted their microbial ecosystem; a course of treatment knocked back the invaders but also depleted much of the beneficial community. In this fictional setting, the body deploys a tiny repair engineer to help establish a stable symbiotic ecosystem. Some harmful organisms remain. The player starts inside the damaged digestive system. The brain and autonomic system can sense the host and request immune support, but cannot directly rebuild microbial colonies. The player grows the biological infrastructure that makes recovery possible.

### Opening: 0–3 minutes

1. Main menu: a dark, translucent intestinal landscape; a single surviving glowing microbe floats near a withered colony. A living pulse travels across the tissue, the title appears. Start makes the camera travel into the world; reduced-motion option uses fade.
2. Brief pre-story, skippable and replayable: stylised silhouettes of host experiencing illness, treatment and microbial lights fading. No long exposition or graphic illness. Caption: “The infection is fading. The ecosystem isn't recovering on its own.”
3. Player arrives at a safe landing niche near the stomach outlet. First neural signal: “Digestive activity is returning. The next meal is on its way. We need somewhere for its nutrients to go.” Camera does not seize control after spawn.
4. A natural nutrient droplet hits a dormant starter digester. The player approaches, sees a clear interaction prompt and activates the tool. The machine has its starter resources supplied once. Connect the highlighted output to a starter colony using one guided connection. Both visibly awaken. Director: “That helped. The barrier is responding.”
5. Player is free to move immediately; tooltips appear on first use, not modal instruction pages. A short optional objectives panel records the next practical need. Never require reading a codex before building.

### Story arc

The human resumes eating. Host routines shift from cautious meals to normal life. Recovery uncovers residual pathogen niches and exposes the challenge of keeping multiple communities alive in changing environments. The final test is not a boss fight: the host eats a substantial mixed meal, sleeps, then goes through a dry/stressful interval. A good ecosystem buffers this without the engineer constantly intervening. The closing pulls back through the recovered microcosms to a stylised host returning to everyday life. Neural signal: “Stable. The system can take it from here.” Continue button enters an endless maintenance sandbox with optional goals, not a compulsory grind.

All neuroscience/microbiology here is fictionalised. Do not imply antibiotics are always needed for gastroenteritis, that gut flora should be established in the stomach in reality, or that players should change medical treatment. Credits include “A stylised fictional digestive ecosystem; not medical advice.”

## 3. Core loop

Every 30–90 seconds: see a biological need → choose a living structure → place it → connect it → watch nutrient flow and growth → diagnose the next bottleneck → reap a visible improvement or respond to an event.

Every 5–10 minutes: establish a new regional function → earn Adaptation Points → unlock a qualitatively new organism or defensive tool → extend a network into another niche → face a new host condition that rewards the previous upgrade.

The player plays for longer than five minutes because each expansion changes what the system can do. A simple nutrient chain is replaced by water recovery, fermentation, diversity, pressure relief and finally autonomous resilience. Supply arrives in pulses; the player must design buffers and alternatives rather than optimise an infinite ore stream. Examples: store water before a dry period; change fermentation ratio when pizza arrives; use local mucus to stop pathogen spread; maintain a backup feed route when motility interrupts another route. Choices should be understandable, with recovery paths.

### Win and failure

Win requires meeting all regional recovery gates, then surviving the scripted final 6-minute sequence with global health ≥ 75, all three key colony groups viable, and no uncontrolled pathogen region at the final check. No requirement to maximise throughput. A failed final test reports the weakest system, restores a pre-test checkpoint on Retry, and allows further building before retrying. Normal campaign cannot permanently softlock: the starter niche always offers a slow emergency feed, building refunds are generous, essential structures can be repaired, and the director can provide limited immune support. Optional challenge mode is not required.

## 4. World layout and progression

The world is a stylised continuous digestive microcosm with walkable mucosal shelves, wide curved tissue tunnels, villus forests, luminous streams, chambers and peristaltic gates. These are local authored spaces, not an anatomically scaled replica. Gravity is normal world-down for predictable first-person controls; walkable ledges are stable during tissue animation. Each zone roughly 45–65 m across in game units; corridors 10–25 m long. Use streaming/visibility groups but simulate all built zones. Once opened, zones remain accessible; fast-travel nodes unlock after reaching them on foot. No loading screen between adjacent zones on desktop if avoidable.

| Stage | Region | Theme / problem | Unlock and objective |
|---|---|---|---|
| 1 Primitive (0–5m) | Stomach outlet / safe repair niche | Supply arrives in bursts; acid hazards | Starter digester, collector, membrane, colony, vacuole; establish 1 colony vitality ≥ 60 and deliver 25 Sugar |
| 2 Colonisation (5–12m) | Small intestine, villus forest | Separate nutrient channels; shortage of water | Splitter, absorption node, water recycler, breeding colony; maintain two distinct colony groups at vitality ≥ 55 for 60s |
| 3 Biological industry (12–22m) | Proximal colon, broad fermentation basin | Fibre, byproducts, pressure | Fermenter, enzyme gland, gas vent, routing valve; produce 35 SCFA, hold pressure < 60 for 90s |
| 4 Intestinal engineering (22–34m) | Distal colon / central hub | Weak barrier, residual pathogens | Mucus gland, defensive colony, immune beacon, relief outlet; barrier ≥ 65 and pathogen load ≤ 25 in colon for 90s |
| 5 Symbiosis (34–48m) | All regions and waste outlet | Coupled demands, diverse colonies, host shifts | Regulator, reserve vault, nutrient mixer; all four zones health ≥ 65, three colony groups viable, store 30 water and 30 mixed nutrients distributed across the network |
| 6 Bioengineering (48–60m+) | All regions | Full mixed-meal/dry/stress recovery test | Unlock adaptive regulator; complete final six-minute sequence and global health criteria |

Stage time estimates are not timers; gate conditions determine progression. The large intestine is the primary factory hub, not the stomach. The stomach outlet is a protected early engineering niche rather than a claim that the stomach is a suitable real-life fermentation centre. Waste outlet (“Point of No Return”) is a service endpoint for waste removal. It is not a required jump hazard. Introduce each new resource using a visible demand and unlock only relevant build choices. Place terrain and unlock gates so required build pads are always available, with duplicate pad capacity for experimentation.

## 5. First-person player, tools and interactions

### Controls

| Action | Default |
|---|---|
| Move | WASD / arrows |
| Look | Mouse, adjustable sensitivity, invert Y option |
| Sprint | Shift; no stamina meter |
| Jump | Space |
| Interact / inspect | E |
| Build / place / confirm connection | Left click |
| Cancel / back | Right click or Esc |
| Build catalogue | B |
| Quick slots | 1–8 / mouse wheel |
| Rotate build ghost | R (45° increments) |
| Demolish | X, click target, confirm if network-critical |
| Link / membrane tool | F |
| Diagnostic overlay | Tab |
| Regional map | M |
| Neural log | J |
| Pause | Esc; release pointer lock |

Walking speed 5 m/s, sprint 8, jump 1.1 m, capsule radius .35 m, height 1.7 m, step .3 m, gravity 18 m/s². Implement slope limit 45°, ground snap and collision, no tunnelling at frame spikes. Mouse look yaw/pitch clamp ±85°, FOV default 75° (adjust 65–100). Head bob very subtle and toggleable. No combat health bar: optional temporary acid exposure knocks the player to last safe landing node with no inventory loss. Build and inspect reach 12 m, extend 20 m in accessibility mode. Safe fast travel via discovered nodes outside active emergency UI; no teleport directly into locked zone.

### Build interaction

Catalogue has category, cost, inputs/outputs, unlock reason, preview, tooltip. Building uses a translucent living silhouette aligned to a valid build surface. Green/blue outline + check icon when valid; red outline + reason when invalid. Snap to 0.5 m surface grid, free-rotate within supported increments, clearance and port checks. Construction completes over 1–4 s with visible germination, not an unexplained instant mesh. Player can cancel and recover full cost before maturity. Mature demolition returns 100% base construction cost in campaign (no refund for consumed feed, storage returned to local emergency stash or dropped as reclaimable packets). Show a preview of dependent connections before demolition. Undo last build/link/demolish for 10 s where resource accounting permits.

### Connect interaction

Select visible output port then compatible input port. Preview an organic spline following surfaces; max link length 18 m; allow relay junctions for longer spans. Ports are typed and display icons, direction, rate, and resource. A connection is a directed logical edge with a rendered flexible membrane; no rigid conveyor grids. Connections avoid terrain using a few snapped waypoints and cannot pass through sealed gates; do not require full 3D fluid simulation. Crossings are allowed with visible height separation; collision disabled for decorative membranes. Drag optional waypoints or auto-route direct safe curve. Link cost 1 Biomass per started 5 m. Refund on delete. Reject invalid type or occupied input with specific feedback. One edge per port except explicit splitters/collectors. Cycles are allowed where ports are compatible; they may stall under backpressure but must never generate free resources.

## 6. Economy and living infrastructure

### 6.1 Resource catalogue

Units are abstract game units. No global teleporting inventory for operational resources. Biomass and Adaptation Points are player-wide construction and unlock currencies; other resources physically flow in a network. Pickups and starter reserves are explicitly labelled sources. Each unit is conserved except documented recipe transformations or sinks.

| Resource | Icon/visual | Source | Use |
|---|---|---|---|
| Complex Food | multicolour packet | meal collector | digester |
| Sugar | amber hex | digester | energy/feed, mixing |
| Amino Acids | magenta triangle | digester | biomass, protein group |
| Lipids | gold droplet | digester | membrane and mucus feed |
| Fibre | green strand | collector/digester | fermenter, fibre group |
| Water | cyan drop | collector, recycler | colony hydration, barrier |
| Enzymes | violet spark | enzyme gland | efficient digestion |
| SCFA (short-chain fatty acids) | mint ring | fermenter | barrier, symbiosis |
| Mucus | pearl shield | mucus gland | barrier repair, defence |
| Gas | silver bubbles | fermentation | pressure, safe vent |
| Waste | dark packet | reactions, damaged colonies | waste outlet |
| Biomass | green growth bud | colony harvest, milestones, emergency feed | build/repair |
| Adaptation Points (AP) | neural star | stage goals, diversity milestones | unlocks |

Resource icons and labels, not colour alone. Food composition is represented by meal packets whose contents (sugar, amino, lipid, fibre) total one unit. The collector exposes each composition before a meal and routes Complex Food to digester. Water arrives independently. Every buffer has capacity; backpressure slows upstream; excess food stays at collector until full, then spills to waste with a visible warning. No global magic transfers between zones other than Biomass/AP.

### 6.2 Starting economy and basic rates

Start: 45 Biomass, 0 AP, preplaced collector (empty before opening pulse), digester and colony frame, reserve 20 Sugar and 20 Water supplied by opening event. Starter safe niche gives 0.15 Biomass/s while player balance < 12, caps at 12; disabled above threshold, explicitly shown as host emergency reserve. Initial meal supplies ~90 food units over 60 seconds and 55 water units. Normal quiet-period input 0.3 food/s and 0.25 water/s. Meals add 1–4 food/s plus water, scaled by stage. Starting colony is drought-tolerant. Normal campaign provides enough food over each event cycle to support intended colonies when storage is used; tune in simulation tests.

All rates below are units per second at 100% operational health. Recipes use atomic input/output batches on a 0.25 s simulation tick, limited by input availability and output capacity. Machine power is metabolic: no electricity network, no separate ATP resource. Nutrients and water are the operating cost. Health multiplier varies from 0.4 to 1.0 for damaged machines; severe damage pauses production. Buffer ports typically 12 units, exceptions below. Operational recipe throughput must not be multiplied independently on outputs only. Machine capacity is per resource where specified; show this in inspector.

| ID / machine | Stage | Biomass | Ports / recipe / behavior |
|---|---:|---:|---|
| collector | 1 | 8 | Host input at designated inflow sockets only; 60 food, 40 water buffer; 2 output ports; receives authored pulses. No passive duplication from multiple collectors. |
| digester | 1 | 12 | Food in 1.2/s; separates each unit into its actual components, total 1.0 output/unit; 4 typed nutrient outputs; water 0.05/s; optional enzyme 0.08/s raises food throughput to 1.8/s. |
| membrane | 1 | length-based | 2 units/s per link shared by allowed resource; single resource, directional; visible packets. |
| vacuole | 1 | 6 | One configured resource; 40 capacity; pass-through plus reserve threshold 0–40; 2/s. |
| starter colony | 1 | 10 | Sugar .25 + water .12/s → biomass .12/s; consumes nutrients while recovering vitality; produces biomass only above 45 vitality. |
| splitter | 2 | 4 | One input, two outputs; ratio 0–100%, blocked branch reroutes excess if mode enabled. |
| merger | 2 | 4 | Two same-resource inputs, one output; fair arbitration, 2/s total. |
| absorption node | 2 | 8 | Sugar/amino/lipid selected, .35/s to host; benefits local recovery, explicit sink. |
| water recycler | 2 | 10 | Waste .4/s → water .25/s + residual waste .15/s on separate output; residual type cannot be fed back into recycler; requires safe outlet. |
| breeding colony | 2 | 12 | Choose fibre, protein, or generalist guild; see 6.3; growth and Biomass output. |
| fermenter | 3 | 15 | Fibre .60 + water .12/s → SCFA .36 + gas .18 + waste .18/s; efficiency can improve but yields remain bounded. |
| enzyme gland | 3 | 10 | Amino .25 + sugar .10/s → enzyme .20 + waste .15/s. |
| gas vent | 3 | 6 | Gas input 1/s; outlet at valid gas pocket; vents safely; decreases regional pressure. |
| routing valve | 3 | 5 | One in/out; rate cap 0–2/s; priority, manual open/close, threshold mode. |
| mucus gland | 4 | 14 | Lipid .20 + SCFA .20 + water .15/s → mucus .40 + waste .15/s. |
| defensive colony | 4 | 16 | Sugar .20 + mucus .10 + water .10/s; suppresses pathogen growth within 10 m of root; produces no harvest Biomass. |
| immune beacon | 4 | 10 | Enzyme .12/s + Sugar .15/s while charged; grants targeted immune support orders subject to cooldown; see section 9. |
| relief outlet | 4 | 8 | Waste/residual sink 1.5/s, at approved outlet socket; cannot drain nutrients. |
| reserve vault | 5 | 15 | Configure one resource; 100 capacity; emergency reserve and priority threshold; 3/s with reinforced link ports. |
| nutrient mixer | 5 | 14 | Sugar .25 + amino .15 + fibre .15 + water .15/s → mixed nutrient .60 + waste .10/s; mixed nutrient is distinct resource. |
| regulator | 5 | 12 | Links to up to 4 valves in same region, programmable threshold presets, hysteresis; no resource generation. |
| adaptive regulator | 6 | 20 | Forecast-triggered preset switching, up to 8 valves, emergency reserve policy; inherits regulator behavior. |

For mixed nutrient, add a visible pale rainbow icon and support it in all guilds as alternate feed (0.45 mixed/s plus .08 water/s; replaces primary feed inputs, not additive). Reinforced ports/link throughput 3/s unlock stage 5 and cost +1 Biomass per 5 m. Port capacities, number of ports, input alternatives, and output directions must be specified in machine data, not inferred from mesh. Gas has both a transport buffer and regional leakage when overflow persists; a blocked fermenter pauses rather than creating infinite gas. All non-storage structures can hold short port buffers. Operational currencies cannot be purchased with AP or duplicated by dismantling. Absorption and relief sinks are scored, not harvested.

### 6.3 Colony guilds and diversity

- Generalist: starter colony, sugar .25 + water .12 → biomass .12/s; robust during meal variability.
- Fibre guild: fibre .24 + water .12 → biomass .10 and SCFA .10/s; thrives in colon.
- Protein guild: amino .22 + sugar .08 + water .12 → biomass .12 + waste .10/s; thrives in villus/colon shelves.
- Defensive guild: defensive colony recipe, not counted as one of the three diversity guilds.

Each has vitality 0–100, population proxy 0–100, distinct appearance, local suitability multiplier shown before building. Start at 35 vitality, 20 population; fed colonies gain .45 vitality/s and .30 population/s until cap. Starvation reduces vitality .35/s (water absence .6/s); below 20, dormant, no production, but can be revived with feed. Biomass output depends on vitality and population: factor min(1,vitality/70,population/65) when vitality ≥45. Biomass is collected automatically into construction balance with visible motes and small sound, no running around to click it. Diversity contributes when each guild has at least one fed colony vitality ≥55 and population ≥40, not simply from placing empty machines. Local crowding beyond six viable colonies per region reduces per-colony yield by 10% per extra colony to minimum 50%; no hard cap except placement/performance budget. Encourage mixed ecosystems rather than one efficient machine spam.

### 6.4 Upgrades and progression economy

Essential structures unlock automatically at stage transitions; do not require AP for critical path. Stage milestones award 3 AP each, first viable new guild 1 AP, first successful major event 1 AP (once per event type). Optional upgrades are permanent within save, not repeatable; costs and effects visible. Spend at Neural Adaptations menu, not an external robot shop.

| Adaptation | AP | Effect |
|---|---:|---|
| Permeable membranes | 1 | Base link rate +25%; reinforced remains separate |
| Thick cuticle | 2 | Machines take 30% less environmental damage |
| Efficient enzymes | 2 | Digester with enzyme processes 15% more food per second, no yield duplication |
| Deep vacuoles | 2 | Storage capacities +25% |
| Hardy symbionts | 2 | Starvation vitality loss −25% |
| Rapid germination | 1 | Maturation time −30% |
| Biofilm matrix | 2 | Mucus barrier repair effectiveness +25% |
| Immune memory | 2 | Immune cooldown −20% |
| Balanced fermentation | 2 | Convert .04/s gas output to .04/s SCFA (conserved) |
| Neural anticipation | 2 | Host forecast +20s |
| Elastic membranes | 2 | Link length cap +5m, not free construction |
| Symbiotic reserve | 2 | Reserve threshold policies available on regular vacuoles |

Prerequisite stage follows associated machine unlock; optional upgrades never block victory. Include reset/refund AP at pre-finale checkpoint once, to avoid punishing experimentation.

## 7. Simulation, regional health and network rules

### 7.1 Authoritative simulation

Run a deterministic fixed-step simulation at 4 Hz (dt = 0.25 seconds). Rendering interpolates independently. All production, decay, host events, construction, cooldowns and objectives use simulation time, not frame count or wall clock. Pause stops simulation, including when the browser loses pointer lock or visibility. Never fast-forward a long background interval. Process at most eight fixed ticks per render frame; if the budget is exceeded, slow simulation rather than silently skip economy ticks. Keep the simulation in plain TypeScript, independent of Three.js, DOM, audio and asset loading so headless tests can run without a GPU.

Tick order:

1. Apply validated player commands, update event state and apply host inputs to designated collectors.
2. Update machine maturation and calculate operational rate multipliers from the previous tick's regional conditions.
3. Snapshot machine buffers. Determine all link transfers against that snapshot, respecting source availability, destination room, resource type, rate and valve policy. Reserve amounts before committing. Splitters divide their available throughput according to policy; mergers use round-robin priority. Commit transfers together. Resources cannot cross arbitrarily many edges in a tick.
4. Process all recipes atomically. For each recipe calculate the minimum of input availability ratios, output room ratios and operational throughput multiplier. Debit inputs and credit outputs at the same fractional batch size. For mixed food keep constituent amounts, not an average that loses mass. Route alternative feed as a mutually exclusive recipe; never run both recipes at once. Record actual production, uptake and sinks in counters.
5. Calculate colony feed fraction, growth, Biomass earnings, regional environment changes, pathogen spread and immune actions. Commit the new regional state simultaneously.
6. Update objectives, event results, director messages and autosave requests. Publish a compact read-only view for rendering and UI.

All quantities use floating-point units with epsilon 1e-6. Clamp tiny negative rounding residues to zero; reject substantial negatives. Conservation tests account separately for intentional biological conversions, colony growth, explicit sinks and host inputs. The Biomass currency is a documented yield, not an independently conserved chemical. Reserve capacity cannot hide or duplicate resources. No producer can create material without feed except the named host sources and emergency construction reserve. Show blocked output separately from missing input. Use the actual delivered throughput, not nominal recipe speed, for objectives.

### 7.2 Regional state and recovery

Each of the four regions has hydration H, nutrient adequacy N, barrier integrity B, pathogen load P, pressure G, and recovery score R, all 0–100. Each region tracks individual colony vitality and population; colony health is not replaced by a single global number. Initial defaults by region (locked regions start simulating on unlock):

| Region | H | N | B | P | G |
|---|---:|---:|---:|---:|---:|
| Safe niche | 65 | 35 | 55 | 8 | 10 |
| Villus forest | 48 | 35 | 45 | 15 | 10 |
| Fermentation basin | 50 | 30 | 40 | 30 | 25 |
| Distal colon | 45 | 30 | 30 | 48 | 20 |

Implement the following baseline tuning; expose it in balance data, not scattered constants. Let F be delivered feed divided by desired feed over the previous 15 seconds, W the equivalent water ratio, both capped at 1; if no active colonies, both are zero. Let V be the mean of viable colony vitality (zero if none). A region's host absorption, SCFA incorporation and mucus delivery are real resource sinks on designated tissue sockets, not counters that tick when a machine merely exists. Let a, s, m be actual per-second sink rates averaged over 10 seconds. Use these formulas per second, then multiply by dt:

- H approaches `30 + 65*W` with time constant 35 seconds, plus event modifier (e.g. dry period -0.25/s). No separate drain that double-charges the actual water resource.
- N approaches `20 + 65*F + min(15, 15*a)` with time constant 30 seconds.
- B changes by `0.04 + 0.30*min(1,m/0.25) + 0.16*min(1,s/0.20) - 0.003*P - 0.002*max(0,G-45)`. Early starter recovery bonus +0.12/s while F > .8 and P < 15; stages 1–2 tissue healing sockets accept sugar/SCFA as unlocked. Barrier growth stops at 90 naturally, 100 with healthy mucus support.
- G changes by `0.35*gasLeakRate - 0.65*gasVentRate - 0.025*G + hostPressureModifier`. Gas stored safely in a buffer is not pressure. When a blocked fermenter has a full gas buffer, transfer at most .15 gas/s from that actual buffer into the region as leakage; venting draws real gas from its connected buffer and may also passively reduce environmental pressure by .15/s when a vent is present and its outlet clear. Track vented gas explicitly.
- P uses the pathogen model in section 9. No direct player damage from high P except a warning and poor machine conditions.
- `R = .20*H + .20*N + .25*B + .20*(100-P) + .10*(100-G) + .05*V`. To prevent a deserted region looking recovered, cap R at 55 if it has no fed viable colony. Global health is the arithmetic mean of four regional scores after all unlock; before that use only accessible regions. All finale checks include all four.

Machines below 20 integrity are dormant, not deleted. Integrity begins at 100; lose .10/s when G > 75 or P > 70, .25/s in a clearly marked acid flood. Recover .12/s under safe conditions if fed; manual repair costs 2 Biomass for +30 integrity. A machine with no feed reports starvation rather than taking structural damage solely for being idle. Integrity multiplier is `0.4 + 0.6*integrity/100` when operational; multiply by local suitability (0.75–1.0) where appropriate. Colony vitality changes specified in section 6.3 scale with fraction of feed received; full feed grows, no feed starves, partial feed interpolates. No Biomass harvest from a dormant or below-threshold colony. Dormancy hysteresis: enter below 20, resume above 30 after feed. A dormant colony must still accept recovery feed.

Show regional health breakdown with exact causes, a recent trend arrow and one actionable recommendation. Never make players guess why a machine is failing. Diagnostics prioritize starvation, blocked outputs, structural damage and event effects in that order, with all causes accessible.

### 7.3 Network affordances and critical-path clarifications

The following are binding clarifications to sections 4–6. They resolve cases where the initial recipe table alone would make the campaign impossible.

- At Stage 1, unlock a basic universal relay (2 Biomass, one typed input/output, 2/s) and a small two-way distributor (3 Biomass, one input, two equal-rate outputs, blocked branch spills to the other). These allow starter feed, water and storage simultaneously. Stage 2 unlocks adjustable splitter and merger. Both are utility fittings, not additional major production machines.
- Every collector has separate food and water outputs. Digester has separate nutrient outputs and a dedicated water input; water can be supplied through a distributor from the same collector. Add an optional enzyme input. No machine requires routing two resource types through a single typed port.
- Every region has fixed, free-to-use tissue sockets (not buildable machines): two temporary nutrient uptake sockets, one SCFA uptake socket from Stage 3, one mucus repair socket from Stage 4, and a low-capacity waste drain (.30/s, accepts ordinary/residual waste). Unlock buildable absorption nodes and relief outlets as planned. Tissue sinks consume actual resources and expose throughput. For Stage 1's 25 Sugar objective, count actual sugar delivered to starter colony or tissue uptake, not repeated transfer through storage.
- Collector food components use a non-blocking digester policy only when explicitly set by the player: surplus nutrient output can be diverted to an appropriate tissue uptake socket at the cost of losing that resource for production. Default behavior is backpressure. Make excess-lipid and amino disposal possible during Stage 1. Add a clearly labelled basic host nutrient uptake socket accepting any selected sugar/amino/lipid, with enough capacity for the starter recipe; never silently destroy excess food.
- Water recycler has distinct residual-waste type; residual cannot be recycled again. Waste/residual ports have separate compatible inputs at drains. Mixed nutrient, residual waste and standard food packet compositions are first-class resource IDs in the data catalogue.
- At Stage 2 and every later region unlock, activate one new collector site with its own share of host intake. Director meal volume scales with accessible regions: allocate each packet exactly once, and disclose each region's local supply in the map. Each accessible collector site receives at least the baseline quiet supply in section 6.2, with an authored schedule of composition and water. Start with quiet food mix 45% sugar, 20% amino, 10% lipid, 25% fibre; scale quiet food/water to 0.6/0.40 per site from Stage 2, 0.9/0.55 from Stage 3, 1.2/0.75 from Stage 4 onward. Event intake adds to this baseline unless explicitly suspended. These are starting values; verify against the reference factory in section 18.
- Stage 2 guild objective counts any two of the three guilds; Stage 5 requires all three. Guild-specific population and feed conditions still apply. All unlocked stages grant a one-time 30 Biomass expansion stipend in addition to AP, except the starting stage.
- A region's basic healing and defensive suppression must be sufficient to recover early areas before late machines unlock; no forced circular dependency. Locked regions do not contaminate the player until unlock. Gates never relock.
- Store 30 Water and 30 Mixed Nutrient for Stage 5 in actual operational storage buffers, not transient link packets or unused currency. Hold this condition for 15 seconds. Stage 5 recovery gates are simultaneous. Stage 6 finale may only start when these criteria are again satisfied.

## 8. The host as a living game director

### 8.1 Design principle

The host is a person living their life, not an antagonist intentionally sabotaging the player. Digestion is the game's weather system. The neural director announces predictions, explains causal changes, and enables immune response. It does not place machines, secretly change resource counts or act as a talking AI robot. Show a small waveform, soft directional neural sound and short captions; optional original synthesised nonverbal chirps. No reliance on external voice services. The director can be muted without losing information.

### 8.2 Event scheduling and catalogue

A single seeded EventScheduler controls campaign events. Each event is forecast → active → recovery → result. Forecast usually 30s, active 30–120s, recovery 20–45s. Display remaining time in the HUD and a regional forecast panel. A major event cannot overlap another major event outside the finale. Minor variations can coexist only when their combined modifiers are tested and visible. First event is authored, later events use weighted seeded selection with a two-event anti-repeat window. No surprise run-ending disasters.

| Event | Earliest stage | Duration | Effect and response |
|---|---:|---:|---|
| First meal | 1 | 60s | Opening 90 food, 55 water; connect digester and establish colony |
| Breakfast | 2 | 60s | +1.5 food/s, +0.6 water/s/site; mixed composition, learn buffers |
| Water break | 2 | 45s | +1.0 water/s/site, no extra food; fill vacuoles |
| Pizza night | 3 | 90s | +2.5 food/s/site, composition 45/20/25/10 sugar/amino/lipid/fibre; high input may back up digester; route lipids, store excess |
| Fibre-rich meal | 3 | 75s | +1.8 food/s/site, composition 25/15/5/55; fermentation and vent demand increase |
| Quiet sleep | 3 | 90s | Food supply ×.35, water ×.65; pathogen growth ×.75; reserve management |
| Peristaltic pulse | 3 | 30s | Mark one corridor; selected links in corridor run ×.5 during pulse; no destruction; alternate routes or stored feed |
| Residual bloom | 4 | 60s | Add a single visible pathogen nest in a valid weak colon patch; respond with mucus/immune support |
| Dry afternoon | 4 | 90s | Water supply ×.35, H modifier -.15/s; reservoirs and recycling |
| Stress signal | 5 | 60s | Colony feed demand ×1.10, pathogen growth ×1.25, pressure +.10/s; regulator response |
| Mixed dinner | 5 | 90s | +2.5 food/s/site; composition 35/20/15/30, water +.35/s; multi-channel capacity test |

All meals are fictional balance presets, not health or nutrition recommendations. Do not portray particular foods as inherently harmful; large pulses stress an undersized factory regardless of food type. Event result evaluates relevant state (e.g. during dry event keep colonies viable and H above 50, not arbitrary construction count). First success yields AP once per event type; repeat success yields 8 Biomass, failure no currency penalty. Result displays what buffered the event and which machine or region struggled. Avoid alerts more often than every 8s, except immediate user-action feedback. Freeze scheduler while opening, paused or final results are visible.

### 8.3 Neural dialogue and teaching triggers

Use authored short lines tied to observed conditions, never randomly lecture:

- First blocked digester: “Nutrients are piling up. Give the output somewhere to go.” Highlight the actual blocked port and open recipe on click.
- First water deficit: “Hydration is falling. Save some of the next water pulse.” Point to vacuole and existing collector.
- Stage 3: “The new community can break down fibre. We need a safe route for what it releases.” Highlight gas vent socket, not a modal tutorial.
- Stage 4: “There is still a pocket of infection. Mark it and I'll send immune support.” Highlight beacon and map marker.
- Stage 5: “You don't need to be everywhere at once. Teach the valves when to open.” Offer the regulator preset tutorial.
- Before finale: “A full day is coming. Let's see what your ecosystem can do without constant intervention.” Show checklist and player-triggered start.

Condition must persist 5s before nonurgent warning. Once solved, suppress repeats for 60s. Optional guidance may be disabled, but objective and event forecasts remain available. Clicking an objective pans map or sets waypoint; never forcibly rotates the player.

## 9. Residual pathogens, immunity and survival

### 9.1 Pathogen system

Pathogens are competing organisms in an ecosystem, not a conventional enemy wave shooter. Use stylised irregular dark plum/orange microbial clusters with visibly distinct spines, moving filaments and pulsing halos. Three visual variants: opportunist blobs, invasive filaments and resilient biofilm islands. All share a compact patch-based simulation; do not model thousands of individual agents. A patch stores stable ID, region, anchor position, strength 0–100, kind and suppression state. Start with 2–3 patches in the basin and 3–4 in distal colon, no more than 8 per region. Model visible patch strength as regional P = capped sum of patch strengths / 2 (initial strengths selected to match table). For an active patch, per-second growth is `0.12 * (1-B/110) * eventGrowthMultiplier * (1-strength/110)` plus `0.04` when nearby waste buffer >90%; passive decay `0.06` when B >65. A fed defensive colony within 10m subtracts .28/s per colony, capped at .56/s. Mucus-coated patch subtracts .12/s for 30 seconds. Early P below 15 decays .10/s per patch while starter guild is viable. Remove patches at zero. Growth has a cap; no exponential infinite spawning. At P >50 for 30s, one nearby susceptible authored anchor may seed a patch strength 8, consuming 8 strength from the source patch; cooldown 60s per region. Adjacent unlocked regions can receive spread only at their shared gate and when both barriers <50. Locked regions never spread. There is no instant death, no pathogen spawning on top of player, no permanent structure loss.

### 9.2 Immune support orders

Beacon is a living communication organ. While charging, consume real enzyme .12/s and sugar .15/s to accumulate charge 0–100 at +5/s; full beacon stops consuming. E on a beacon opens target selection, or choose a marked patch in map with beacon selected. Cost 100 charge; cooldown 45s per beacon; one active order per region, with global cap two. Reject invalid or unreachable target before debiting charge. Dispatch 3 stylised white blood cells from the nearest authored immune entry, arriving after 3–6s along walkable spline paths; they surround the patch and reduce strength by 2/s total for up to 15s. They retract and dissolve into tissue after suppression or expiry. Show expected strength reduction and ETA. High-strength patches can require repeated orders; the player must fix barrier health to prevent regrowth. Defensive colonies remain the autonomous long-term solution. No player guns or combat controls.

Emergency support: if regional P >75 for 20s and no working beacon is accessible, offer a director-assisted dispatch once per 180s, free, weaker (-15 strength on one patch). Explicitly label this safety net. Do not automatically fire it repeatedly. If no viable colony and no construction funds, the starter reserve still enables recovery. No game-over screen during normal play. Cosmetic acid exposure returns player to safe node after a readable warning, as section 5; acid does not cover essential routes indefinitely.

### 9.3 Visual and audio feedback

Pathogen spread is readable on ground and map (hatched danger, orange spore icon). Mucus visibly spreads a translucent pearly film over damaged tissue. Immune cells have soft ivory bodies, squishy motion and a short satisfying engulf animation with non-gory particle burst. Recovered patches fade into healthy tissue and emit a small confirmation pulse. Avoid floating combat damage numbers; use suppression status and strength in inspector. Healthy flora are different in silhouette, not merely recoloured pathogens.

## 10. Automation and factory quality of life

Regulators send control signals only, not resources. Every linked valve still has its physical resource path. Stage 5 regulator configuration: choose observed resource buffer in same region, target valve, comparison (`below`/`above`), threshold and action (`open`, `close`, `set rate`). Hysteresis default 5 units; evaluate once per second; minimum 3s between changes. Reject invalid cross-region target or missing valve. Each valve has only one active controlling regulator; manual override lasts until explicitly resumed. Unlink reverts to saved manual setting. Display a thin dotted neural line in diagnostics only; do not clutter normal view.

Preset examples: fill reserve until 30 units, then open normal branch; feed colony first when its water <8; divert gas to vent when buffer >6; release reserve during dry forecast and refill afterwards. Stage 6 adaptive regulator selects named presets from event forecasts and active event type, with normal fallback and explicit precedence (manual override > emergency > forecast > normal). Provide editable defaults and a simulation preview showing current evaluation with plain-language reason. Do not require scripting or a node editor. Never let a regulator directly modify health or material balances.

Factory tools: inspect port by aim; hold Alt (remappable) to show flows on nearby links; copy machine settings and rotation with middle click; blueprint stamp for a local cluster up to 8 machines and 12 links, unlocked at Stage 3, optional but fully functional. Blueprint excludes stored resources, cooldowns and earned progression; calculates total cost, validates all placements/links atomically, and refunds on cancel. If geometry does not fit, show exact invalid item and do not partially place. Blueprint names local to save. Undo must restore buffer state only when no intervening resource movement would duplicate material; otherwise offer safe dismantle. Diagnostics map lists top five bottlenecks by time blocked; click to waypoint. Fast travel is useful but not required for final test.

## 11. Campaign content, objective scripting and ending

Every stage has an authored entrance landmark, a functional starting socket layout, a safe navigation route, a distinct problem and a visually satisfying recovery moment. Objectives are explicit predicates in data, not timers disguised as progress. Do not hard-code a particular arrangement of player machines. Gate completion checks authoritative counters; progress persists across saves. Hold counters reset when predicate breaks (allow 1s grace for harmless flicker). Milestone rewards fire once and are idempotent. A completed stage never rolls back if the ecosystem later becomes unstable.

| Stage | Mandatory authored sequence | Recovery payoff |
|---|---|---|
| 1 | Pre-story, starter connect, expand digestion, deliver 25 Sugar, colony vitality ≥60 | First glowing colony forest, sealed outlet opens; new food routes light up |
| 2 | Villus forest arrival, water warning, split food/water, establish two viable guilds for 60s | Villi stand upright; veins become luminous; host uptake animation |
| 3 | Fibre meal, fermenter tutorial, produce 35 SCFA in Stage 3 or later, pressure <60 for 90s | Basin changes from stagnant dull tissue to bubbling teal/amber ecosystem |
| 4 | First residual bloom, charge beacon, targeted immunity, mucus gland, safe drainage; both colon regions barrier ≥65 and P≤25 for 90s | Damaged tissue closes, surviving flora return; immune cells peacefully patrol |
| 5 | Mixed meal/dry forecast, storage/regulator tutorial, all regional recovery ≥65, three guilds viable, reserves as section 7 | Whole-world neural pulse reveals connected regions and final-test console |
| 6 | Player confirms readiness, adaptive automation, final sequence, ending | Living world visibly sustains itself; results, credits and sandbox |

For Stage 1 opening, reserve a prebuilt water link from collector to starter colony, via distributor; guide digester food input and sugar output. Supply initial reserve once, not every load. Player may skip guided highlights, but not required progression. Starter digester has no required outputs attached initially except sugar; provide two nearby nutrient uptake sockets and fibre storage prompt so the initial recipe does not immediately jam. Ensure the first colony can reach vitality 60 without needing a locked machine. Stage 2 early water drain and source are mandatory authored sockets. Stage 3 pressure teaching event must be mild enough to survive while building first vent. Stage 4 immune tutorial permits one precharged demo beacon at an authored spot or player-built beacon with a one-time starter enzyme packet; never duplicate free charges by demolishing it. Any gifted structures have zero refund value, tracked separately from player construction cost.

### 11.1 Final six-minute resilience test

Entry: all Stage 5 gates met, player clicks Begin at neural console, clear 30s forecast (outside test). Save immutable pre-test checkpoint after the player confirms. Suspend regular event scheduler. No secret debuffs. Display timeline and current goal. Normal building, inspection and support remain available; optional achievement for minimal intervention, not mandatory.

| Test time | Phase | Conditions |
|---|---|---|
| 0–90s | Dinner | +2.5 food/s/site, mixed composition; water +.35/s |
| 90–180s | Quiet sleep | Food ×.35, water ×.65, pathogen growth ×.75 |
| 180–270s | Dry/stress interval | Water ×.35, hydration -.15/s, demand ×1.10, pathogen growth ×1.25 |
| 270–360s | Return to normal | Normal intake; +.5 water/s/site for first 30s; all temporary stress modifiers end |

At t=360 evaluate average global recovery over previous 30s ≥75, all three guilds each with at least one viable fed colony, all four regions P≤35, no region R<55. These strengthen section 3's general final criteria into measurable predicates. Show live final-window readiness. If success, lock result once, save winning state, run ending. If failure, show specific failed metrics, Retry from checkpoint (with restore of world, currencies and RNG), or Return to Building (keep actual post-test state, end event modifiers, restore ordinary scheduler, earn no repeat rewards). Player can retry without limit. Save during test includes elapsed time and state; on load resume exact phase; separate pre-test slot survives. Avoid unskippable cinematic on repeated attempts.

### 11.2 Ending and post-game

A 25–40s real-time sequence tours the player's actual machine network, not a pre-rendered ideal factory. Organic lighting and music brighten; the camera traces a nutrient droplet into a thriving colony and pulls back through recovered tissue. Final shot is an abstract silhouette of the host walking outside or sharing a meal; no clinical claims. Director: “Stable. The system can take it from here.” Title returns with recovery pulse. Results display real stats: playtime, recovered regions, viable guilds, material delivered, pathogens suppressed, structures grown, host events buffered, total interventions during final test. Options Continue ecosystem / Main menu / Credits. Sandbox continues from winning state with seeded host events, optional rotating goals (e.g. keep one region stable through sleep, expand diversity), no new compulsory unlocks and no fake promise of endless new content.

## 12. Visual direction and world art

### 12.1 Art target

Make a tiny world that feels beautiful to inhabit, not a realistic medical endoscopy or industrial factory wearing a pink material. Stylised cinematic macro photography meets friendly science-fiction biology: soft translucent membranes, layered pastel/mid-saturated organic forms, enormous villi like a forest, drifting motes, shallow luminous streams, soft wet highlights and rich depth. Player scale is communicated by food fragments, bubbles, huge cells and distant tissue curvature. Keep the gameplay plane readable, with strong silhouettes and a relatively quiet background. No gore, generic cube meshes, conveyor belts, metallic industrial machines or neon cyberpunk grid as final art. Use roughness variation and restrained emissive accents. Think lush alien ecology, not a corridor of identical red blobs.

| Region | Palette / geometry | Landmark and lighting |
|---|---|---|
| Safe niche | warm peach/coral, smooth folds, pale amber lumen | Giant circular outlet ring, gentle gold beam from food inlet |
| Villus forest | salmon base, mint/cyan healthy tips, rounded tall villi | Branching capillary arch, layered light shafts |
| Fermentation basin | deep plum shadows, muted teal, honey amber, bubble pools | Central domed fermentation chamber, rising bubbles |
| Distal colon | dark mauve damaged patches, healthy rose/green contrast | Massive healing membrane arch with visible neural pulse |
| Waste outlet | desaturated earth/plum, smooth downward channels | Clearly signposted drain with non-graphic dark particles |

Blend unhealthy → healthy through vertex colours/region masks, gradual foliage density, material parameters and distinct healed decals. Do not replace collision meshes during healing. Every new region has at least three recognisable landmarks, two alternate build shelves and sightlines to a gate. Use anchored props so players can orient themselves. Paths 3–5m wide, build shelves at least 8×10m, no compulsory platforming. Add authored safe stairs and ramps where appropriate. Keep far clipping/fog calibrated so distant landmarks remain legible. Food entrance should feel massive and active during meals without obstructing construction.

### 12.2 Asset production requirements

Create actual finished assets using original procedural geometry/materials and/or locally bundled, legally licensed glTF assets. The game must run without an external asset service. Reuse a material library, but every machine needs its own silhouette and visible ports. Use mesh generators (lathe, bevelled custom profile, tube, instanced nodules, deformable shader) rather than primitive cubes. Provide LOD for large repeated scenery. Avoid runtime generation of unnecessarily high-resolution textures.

Machine appearance bible:

| Machine | Required visual identity and animation |
|---|---|
| Collector | Flared mouth/funnel, translucent capture sac, pulses as food enters |
| Digester | Segmented stomach-like pod, four coloured outlet lobes, peristaltic squeeze |
| Membrane/relay | Flexible tube with visible inner flow; relay is a small knot |
| Vacuole | Round transparent bladder; liquid/fill indicator proportional to actual storage |
| Starter colony | Cluster of cute small rounded bacteria sprouting around a root pad |
| Distributor/splitter | Y-shaped living node, lobes visibly contract with output ratio |
| Merger | Inverted Y with two inlet sacs and single rhythmic outlet |
| Absorption node | Brush-like villus cup that draws particles into underlying tissue |
| Water recycler | Layered translucent filtering organ with cyan clean-water sac and separate waste port |
| Breeding colony | Fibre: filament forest; protein: stacked capsules; generalist: rounded buds |
| Fermenter | Bell-shaped bubble chamber, distinct liquid and gas outlets |
| Enzyme gland | Violet vesicle organ with rippling secretory pods |
| Gas vent | Fluted breathing chimney, bubbles escape into a safe pocket |
| Routing valve | Pinching muscular sphincter, animated aperture reflects actual openness |
| Mucus gland | Pearl-white gland with translucent slow extrusion and protective film |
| Defensive colony | Dense low shield-shaped buds and protective halo, not a turret |
| Immune beacon | Tall neural receptor with three illuminated charge lobes |
| Relief outlet | Low gilled drain, waste disappears visibly into authored channel |
| Reserve vault | Large multi-lobed bladder, clear fill marks, reserve level band |
| Nutrient mixer | Rotating/pulsing interleaved lobes, mixed nutrient output glows pale rainbow |
| Regulator | Small synapse cluster with directional light signals |
| Adaptive regulator | Larger branching synapse crown, changing forecast indicator |

Use scale 0.7–3.5m per machine, all ports reachable/inspectable. Each structure has germination, idle, working, blocked/starved, dormant and demolition effects. Distinguish state by pattern, motion, icon and colour. A blocked machine does not keep emitting fake production particles. Links show packet direction and rate; display 0–8 visible pulses per link, with representative particles derived from real transfer, not one particle per simulation unit. Render an empty link differently from a disconnected link. Include connector caps at ports. Use surface-attached roots, subtle ambient contact shadows and occlusion shading to make objects feel planted rather than hovering.

### 12.3 Lighting, shaders, camera and effects

Three.js physically plausible lighting with soft hemispheric ambient, a small number of region key lights, baked/procedural AO detail, selective emissive flow and restrained bloom. ACES filmic tone mapping or equivalent, sRGB output, exposure tuned per region without abrupt jumps. Use fog and depth layers for macro scale. Simulate soft tissue translucency through thickness/rim tint and diffuse wrap approximation; do not require expensive true subsurface scattering. Keep bloom from washing out port labels. Wet surfaces use restrained specular, not mirror reflections. No screen-wide heavy motion blur. Camera movement smooth but input response immediate.

VFX: first nutrient connection triggers a bright pulse travelling source→destination, with soft growth chime; regular flow is quieter. Germination grows from base outward, settles into subtle breathing. Host meal introduces large fragments and drifting particles at collector inlet, separate from collision. Peristalsis is visual deformation plus explicit link throttle, not moving the player through walls. Healing spreads from root along tissue, with a clear before/after. Use pooled billboards/instanced particles; limit simultaneous bursts. Low-quality and reduced-motion settings disable distortion, extra particles, bob, flashes and camera sweep without changing game logic. No flashing beyond safe thresholds; warnings use stable icons.

## 13. UX, menus, accessibility and feedback

### 13.1 Screen inventory

- Boot/loading: local assets with real progress, recoverable error and retry; no pointer lock during loading.
- Main menu: Continue (only if valid save), New Game (confirm overwrite/choose slot), Settings, Credits. Living scene behind text, title legible. Resume last save, not an empty level.
- Opening: short skippable story and caption options, explicit click to enter pointer lock.
- Gameplay: crosshair, hotbar 1–8, Biomass/AP, current objective and event forecast, subtle regional recovery indicator. Keep world visible; avoid giant permanent graphs.
- Build catalogue: categorized Growth, Processing, Transport, Storage, Defence, Automation; locked icons explain stage; filter/search, cost and real recipes; assign hotbar.
- Machine inspector: name, integrity, status, actual vs maximum rate, input/output bars, reserve/threshold controls, link list, repair/dismantle. Pin up to one compact inspector while moving; clear when object deleted.
- Map: four regions, unlocked routes, fast travel nodes, local health components, host collector sites, storage status, pathogen patches, flow bottlenecks; filter overlays, zoom/pan, waypoint.
- Neural log: current/previous forecasts, objective history, actionable warnings, lore snippets, tutorial reminders.
- Adaptations: AP balance, upgrade benefits and prerequisites, purchase confirmation, stage-6 respec option.
- Pause: Resume, Save, Load/slots, Settings, Main menu (confirm unsaved changes). Pointer lock released and cursor restored.
- Final readiness, final test timeline, results, credits and sandbox goals.

Use HTML/CSS UI with semantic buttons, keyboard focus and responsive layout, over WebGL canvas. Do not render text into low-resolution textures. When a UI panel captures keyboard/mouse, gameplay commands must not leak through. Opening panel exits pointer lock and pauses by default; light diagnostic overlay and hotbar selection can stay in world. On closing panels, show Resume click if browser requires a user gesture for pointer lock. Esc must always give control back. Do not double-handle Escape from browser pointer lock change. Never trap user input.

### 13.2 Information hierarchy

Status language: Working, Waiting for input: Water, Output full: Lipid, Reserved, Dormant, Damaged, Building, Paused by valve. Show exactly where the supply stopped. Every build invalidity has reason (not enough Biomass, occupied space, wrong surface, incompatible port, blocked route, locked stage). Use short audio cues plus on-screen confirmation. Hovering a resource icon explains what produces/consumes it and current unlocked machines. Forecast countdown uses text and icon. Player should not need to alt-tab to this document to understand mechanics.

### 13.3 Settings

Volume master/music/SFX/neural, sensitivity, invert Y, FOV, remappable keybinds with conflict handling, toggle sprint, reduced motion, camera bob toggle, subtitle size, high contrast port labels, colour-blind-safe patterns, larger UI scale (85–125%), quality Low/Medium/High, resolution scale, fullscreen. Defaults usable. All settings persist separately from game save. Pointer lock denial shows recoverable instruction and retry. Add keyboard alternatives for catalog/map actions. No claims of full accessibility certification; verify keyboard navigation and non-colour indicators.

## 14. Audio and music

Original or appropriately licensed local loops and one-shots, recorded in ASSETS.md. Use Web Audio or local HTMLAudio where appropriate; unlock AudioContext on Start/Resume user gesture. Mix ambient, music, machine, UI and director buses with independent gain. Spatialize nearby machines, limit concurrent identical voices, fade by distance and occlusion approximation. No incessant squelching, high-volume alarms, or fatiguing repetitive clicks. Biological sound can be musical: soft bubble plops, warm glassy nutrient ticks, airy membrane stretch, gentle rhythmic machinery.

Ambient layers: low heartbeat-like rhythm (not literal medical monitor), distant fluid rush, region-specific texture, healthy flora shimmer. Music begins sparse and warm, adds melodic layers at major recovery milestones, subtly changes during host forecast/active/recovery. No punitive failure sting. Each stage unlock has an authored short motif. Final test builds tension through pulse and texture; ending resolves warmly. Mute should genuinely silence every bus. All critical alerts are visual as well as audible. Generate a complete original procedural score/SFX if licensed assets cannot be obtained; no placeholder beeps or missing sound references in release.

## 15. Three.js implementation architecture

### 15.1 Stack and deployment constraints

Use Three.js with WebGLRenderer (WebGL 2) and TypeScript strict mode, Vite for local development/static production build, HTML/CSS for UI, Vitest for pure simulation and Playwright for browser integration/smoke tests. Pin compatible dependency versions in package.json and commit the lockfile. Choose current stable versions at implementation time; do not rely on experimental WebGPU features or CDN imports. Use a fixed-step capsule character controller with static collision geometry and a spatial index; Three.js Octree/Capsule addons or a well-tested local equivalent are appropriate. Physics engine optional only if justified; do not turn factory machinery into dynamic rigid bodies. No server, authentication, backend DB, paid API, runtime LLM or external asset loading. Use relative asset paths for itch.io nested/iframe hosting. Prefer build-time asset processing. All content ships in the ZIP.

Project structure (adjust names only if maintaining equivalent separation):

```text
src/
  main.ts                 # boot, services, lifecycle
  app/GameApp.ts           # screen/state transitions, fixed tick accumulator
  sim/
    WorldState.ts          # serializable canonical state
    Simulation.ts          # tick ordering and commands
    ResourceLedger.ts      # counters and conservation checks
    Network.ts             # port graph, transfers, split/merge
    Recipes.ts             # atomic production
    Colonies.ts            # vitality, growth, guilds
    Environment.ts         # regional recovery and hazards
    Pathogens.ts           # patch dynamics
    Immunity.ts            # beacon orders
    HostDirector.ts        # seeded forecast and events
    Automation.ts          # regulator evaluation
    Progression.ts         # stage gates, final test
    SaveCodec.ts           # validate, migrate, serialize
  data/
    resources.ts machines.ts upgrades.ts events.ts regions.ts objectives.ts
  player/
    Controller.ts Input.ts Interactor.ts BuildTool.ts LinkTool.ts
  world/
    RegionBuilder.ts CollisionWorld.ts Layout.ts Navigation.ts
  render/
    Scene.ts Materials.ts MachineViews.ts MembraneViews.ts
    Effects.ts Lighting.ts Quality.ts
  ui/
    Screens.ts Hud.ts Catalogue.ts Inspector.ts Map.ts Settings.ts
  audio/AudioDirector.ts
  persistence/SaveStore.ts
  tests/                   # simulation and scenario tests
public/assets/             # local bundled assets
index.html
vite.config.ts
README.md STATUS.md ASSETS.md
```

Do not embed simulation logic into Three.js mesh userData or UI event handlers. IDs map simulation entities to render views. Geometry, materials, textures, sound and DOM nodes are non-serializable projections. UI requests commands, never directly mutates canonical state. GameApp state machine: BOOT → MENU → INTRO → PLAYING; PLAYING ↔ PAUSED/PANEL; PLAYING → FINALE → RESULTS → SANDBOX or MENU; failure results → checkpoint restore/building. Render menu background independently; don't leave an active previous simulation ticking behind it. Multiple game sessions clean up event listeners, disposables and audio sources.

### 15.2 Data contracts

Use stable string IDs and explicit schemas (interfaces plus runtime validation for saves). These illustrative contracts describe minimum fields; split types as necessary.

```ts
type ResourceId = 'food' | 'sugar' | 'amino' | 'lipid' | 'fibre' | 'water'
  | 'enzyme' | 'scfa' | 'mucus' | 'gas' | 'waste' | 'residualWaste' | 'mixed';
type EntityId = string;
type RegionId = 'niche' | 'villus' | 'basin' | 'distal';
type Vec3 = [number, number, number];
interface PortDef {
  id: string; direction: 'in' | 'out'; resource: ResourceId;
  capacity: number; maxRate: number; localPosition: Vec3;
}
interface MachineDef {
  id: string; stage: number; cost: number; maturationSeconds: number;
  footprint: [number, number]; ports: PortDef[]; recipeIds: string[];
  category: string; modelKey: string;
}
interface MachineState {
  id: EntityId; defId: string; region: RegionId; position: Vec3;
  yaw: number; integrity: number; maturation: number; paidCost: number;
  buffers: Record<string, number>; settings: Record<string, unknown>;
  colony?: { guild: string; vitality: number; population: number; dormant: boolean };
}
interface LinkState {
  id: EntityId; source: EntityId; sourcePort: string;
  target: EntityId; targetPort: string; resource: ResourceId;
  waypoints: Vec3[]; length: number; maxRate: number; paidCost: number;
}
interface RegionState {
  id: RegionId; unlocked: boolean; hydration: number; nutrients: number;
  barrier: number; pressure: number; pathogen: number; recovery: number;
}
```

Food buffers require composition sub-ledgers or FIFO batches with component quantities; scalar `buffers.food` alone is insufficient. Validate consistency of total food quantity. Fixed sockets share typed port interface but cannot be demolished. Storage capacity maps to internal resource pool, not doubled by input and output port buffers. Machine config schemas are discriminated by machine ID, not arbitrary objects accepted from a save. Persist simulation time, seeded RNG state, stage flags, milestone counters, event phase, regulator policies, active immune orders, rolling averages and test progress. IDs must remain stable on restore; next ID is persisted. Use seeded PRNG for simulation decisions; cosmetic randomness separate.

Commands include PlaceMachine, DemolishMachine, ConnectPorts, RemoveLink, SetMachineConfig, Repair, PurchaseAdaptation, SendImmuneOrder, FastTravel, StartFinale, ApplyBlueprint. Every command validates stage, resource balance, geometry, port compatibility, references and permissions; atomic commit or no change; returns structured result for feedback. Construction and link costs debited once. Stage/reward state must not be forgeable by UI actions. Queue commands at next tick while playing; pause-menu operations explicitly run through validation at an allowed transaction boundary without advancing simulation. Use command replay in tests to diagnose bugs.

### 15.3 Rendering, collision and input

Use separate collision proxies for walkable shelves, ramps, boundaries and solid structures. Decorative villi and membrane lines should not trap player. Raycast layers: interactable ports, build surfaces, machine hitboxes, world occluders; prioritize visible compatible ports while linking; never select through walls. Place machine only if surface normal, footprint, collision volume, distance and region permit. Show ghost using same validation code, with cheap preview. Spline route checks samples against static geometry and closed gates; allow a waypoint editor with snap. No resource transport is driven by animation position.

Pointer Lock API on user gesture, mouse delta accumulation, keyboard key state cleared on blur, visibility change and lock loss. Frame-rate independent movement with collision substeps; cap large dt. Build UI and mouse-wheel hotbar must not accidentally fire repeated commands. Left/right mouse prevent context menu only while game input active. Use accessible HTML inputs in panels. Resize camera aspect and render targets on viewport change. Handle context loss gracefully: pause, display restore/reload prompt, preserve latest save. After resume, reset accumulator to avoid catch-up spike.

### 15.4 Performance budget

Target stable 60 FPS at 1080p Medium on a typical desktop with discrete GPU; usable 30 FPS Low on supported integrated graphics. This is a target to benchmark, not a guaranteed result. Reference stress scene 150 machines, 250 links, four regions unlocked, at least 12 pathogen patches and two immune orders. Design build capacity of at least 200 machines/400 links overall; if a hard cap is required for browser reliability, disclose it in UI and leave ample room for a winning factory. Cap visual particles separately from logical simulation. Use InstancedMesh for repeated scenery, pooled particles, shared materials/geometries, region visibility culling, spatial query grid, cached link meshes, and event-driven UI updates at 4–10 Hz. Avoid DOM update per frame for all machines. Limit expensive transparent layers and shadow casters. Low mode reduces shadows, postprocessing, render scale, vegetation and particle density; does not reduce machine logic or region simulation. Cap devicePixelRatio (High 1.75, Medium 1.25, Low 1.0 or lower via resolution setting). Dispose GPU resources when removing views or exiting game. Test memory after repeated new game/load cycles. Measure FPS/frame timings, tick p95, draw calls and heap on actual hardware; report measured environment. Target fixed tick under 8ms p95 in stress scenario. Initial compressed package target <50 MB (prefer <25 MB); avoid giant assets and external requests.

## 16. Persistence, reliability and release packaging

Local save via IndexedDB (preferred) or a carefully size-bounded localStorage store with versioned schema. Three manual slots plus autosave and independent pre-finale checkpoint. Atomic write: keep last valid snapshot until new snapshot successfully validates and commits. Autosave every 60 simulation seconds and on stage transition, finale start/result, manual menu exit; never save an in-progress half-transaction. Store settings independently. Display last saved time, save success/failure and slot metadata. Browser storage denial/quota errors must not crash or pretend success. Include Export Save (JSON file) and Import Save (validate file type/size, schema, version, finite numbers, IDs, references, allowed ranges; reject invalid without overwriting current). Local saves are per browser/origin and may be erased; communicate this clearly. Migration tests at least cover current version and one intentionally older fixture if migration path exists. Never persist personal identifiers. Save/load should reproduce simulation outcomes under the same commands/RNG, within float tolerance. Rebuild collision and render views from canonical state, not serialized meshes.

Build scripts: `npm ci`, `npm run dev`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, `npm run preview`. Supply all scripts or document equivalent names. Vite base './'; output `dist/` with index.html at root and relative asset URLs. ZIP contents of dist, not its parent folder, for itch.io HTML upload. Include actual playable production build and `Gut_Feeling_itch.zip`; verify by serving the extracted ZIP over a static HTTP server, not by double-clicking file://. Test iframe pointer lock/fullscreen and browser audio gesture constraints; provide an explicit Start/Resume click and fullscreen suggestion. No reliance on cross-origin isolation unless itch setup verified; avoid SharedArrayBuffer requirement. Ensure offline operation after assets loaded; do not claim offline reload without a service worker. No external network dependencies during gameplay. Test Chrome and Firefox desktop; Safari/other support best-effort unless verified. Record browser versions, limitations and known issues in README. itch submission title, short description, controls, content disclaimer and credits text included in `RELEASE.md`. Do not upload/publish without user's authorization.

## 17. Implementation milestones — complete all, not just the prototype

The implementation agent must work in dependency order. Every milestone ends with a playable build and recorded evidence. No phase-gating excuse to stop early. If time or environment prevents a task, explicitly mark incomplete and provide the best working state; never label an incomplete game finished.

| Milestone | Required work | Acceptance criteria |
|---|---|---|
| M0 Foundation | Vite/TS, renderer, input, state machine, fixed clock, tests, assets folders | Clean install/build, pointer lock/release, pause/resume, test runner executes |
| M1 First playable | Safe niche layout, collector, digestion, starter colony, distributor/relay, vacuole, tools, opening | From New Game, player connects real resources, sees growth, earns Biomass, Stage 1 gate opens without debug commands |
| M2 Network and expansion | Stage 2 region, typed ports, storage policies, splitter/merger, recycler, guilds, absorption, progression | Two distinct guilds viable for 60s; resource ledger passes; all required outputs have legal sinks |
| M3 Biological industry | Basin, fibre fermentation, enzymes, pressure, vent, events and diagnostics | Stage 3 completes; blocking/unblocking vent changes pressure and UI correctly; actual SCFA counted |
| M4 Recovery and immunity | Distal colon, mucus repair, residual pathogens, defence, beacon, immune dispatch, relief outlet | Stage 4 completes; target selection, charge, cooldown and spread/suppression all work; emergency recovery verified |
| M5 Automation | Vault, mixer, regulator, adaptive controls, map, blueprint, upgrades | Rule presets actually control flows, resources conserved, all four regions meet Stage 5 readiness simultaneously |
| M6 Full campaign | Finale timeline, checkpoint retry, results, actual ending, sandbox, all dialogue | One successful and one failed/retried test on real factory; game can be played through credits and continued |
| M7 Presentation | Final assets for every machine, region restoration, VFX, audio, menu/settings/accessibility | No graybox placeholders, every machine legible and animated correctly, complete audio, readable HUD at 1280×720 |
| M8 Ship | Persistence, import/export, QA, profiling, cross-browser, production build, itch ZIP, docs | Extracted ZIP launches, no fatal console errors, complete gameplay test, all known defects and test evidence documented |

Maintain a requirement matrix in STATUS.md (section number, requirement, implementation files, test/evidence, status). A milestone is not “done” because a class exists; acceptance test must exercise behavior. Prioritize completing the actual end-to-end loop over optional embellishment, but do not drop required content silently. If optional feature conflicts with performance, document the change. Keep original design invariants: first-person engineer, no gun-centric combat, brain director, resource network, living biological machines, host disruptions, visible recovery, definitive ending.

## 18. Test plan, balance and reference factory

### 18.1 Unit and invariant tests

- Each resource/port ID has definition, icon, valid references and producer/consumer path by unlock stage. Every machine recipe validates rates, capacity, input/output and alternative feed. Test all machine definitions, including utility fittings.
- Exact fractional batch consumption under blocked input/output; no negative buffers, capacity overflow, NaN or Infinity; no creation via loops, relay, splitter, merger, reserve or duplicate collectors. Ledger counts explicit sources/sinks/conversions, including food composition and gas leakage.
- Construction invalid placement, affordability, maturation/cancel, gift refund zero, player-built refund exact, storage disposal, link cost and undo no duplication. Blueprint atomicity and stable IDs.
- Vitality thresholds, dormant recovery, population and diversity; crowding and starvation; integrity damage/repair; H/N/B/P/G formulas, cap and recovery score. Early regional recovery achievable without locked technology.
- Event forecast/phase boundaries, RNG repeatability, modifiers restore, event rewards only once; pause freezes every timer; host source split exactly once.
- Pathogen growth/spread cooldown and cap, targeted immunity validation, charge/cooldown, suppression, defensive colony and recovery. No locked-region spread.
- Regulator thresholds/hysteresis, control priority, invalid targets, manual override and adaptive forecast selection. No control action creates resources.
- Stage gates and hold counters, idempotent rewards, progression persists, finale fail/success exactly once, retry restores RNG/currencies/world, no repeated payout. Save roundtrip and corrupt import rejection.

### 18.2 Reference factory and tuning procedure

Author a test-only deterministic scripted build using real commands, no direct health or currency writes except normal starting state. It should demonstrate the following feasible progression (not a compulsory player layout):

1. Niche collector → food digester → sugar distributor → starter colony + sugar tissue sink; water distributor → digester + colony + vacuole; amino/lipid outputs → uptake sockets; fibre → vacuole or designated fibre uptake/waste sink. Establish starter colony and harvest construction Biomass.
2. Villus collector → digester → protein/generalist feed, absorption and local water reserve; route actual byproducts to recycler and residual drain. Use local distributor/merger so all essential inputs have separate ports. Build at least one other viable guild before Stage 2 completion (fibre or protein).
3. Basin collector → fibre storage → fermenter; SCFA → fixed uptake; gas → vent; waste → recycler/drain; enzyme gland from amino/sugar → optional enhanced digester and later beacon. Keep a fed local colony and additional buffer capacity. Stage 3 production requires real input.
4. Distal colony and basin/distal mucus gland supply separate local tissue repair sockets; maintain at least one fed defensive colony near each major patch; dispatch real charged beacons as needed. Build relief outlets when ordinary drains saturate. If terrain makes 10m defence reach impossible, move patch anchors or provide legal root pads; don't increase range invisibly.
5. In all regions, maintain fed guilds, capacity for 30 stored water and 30 stored mixed nutrient (e.g. one vault each plus smaller buffers), configured reserves and appropriate normal/emergency flow paths. Stage 5–6 supply schedules must support this load; optimize network and optionally purchase AP upgrades.
6. During finale, verify food/water storage is filled before dry/sleep, real event demand consumes real buffers, automated valves change at thresholds and remaining pathogens stay controlled. A healthy well-designed factory can win without constant emergency clicks. A deliberately undersized factory must show meaningful failure symptoms yet remain recoverable.

For Stage 1, add a fixed fibre overflow sink at the starter niche (capacity .6/s, explicit loss) so early unused fibre cannot deadlock the digester. Temporary uptake sockets must support simultaneous amino/lipid disposal at the baseline recipe throughput (each up to .6/s; sugar uptake .35/s). Later players can reroute this valuable material to production. Use initial recipes and rates as tuning baseline; do not treat them as already proven. Run headless accelerated simulations of full stages and adjust documented balance data to achieve a successful reference run, then play through manually to confirm it feels good. If reference factory fails, inspect actual deficit and correct supply, sink capacity, costs, region healing or threshold tuning; do not add invisible free production or set objectives complete from a timer. Record final tuned recipe/supply changes in STATUS.md and update in-game tooltips automatically from definitions. Aim first-time campaign 45–70 minutes, first satisfying growth in 3–5 minutes, active decision every 30–90 seconds. Avoid waiting for an idle bar for several minutes: offer next actionable preparation and generous early resources.

### 18.3 Browser end-to-end test scenarios

| Scenario | Must verify |
|---|---|
| Fresh player | Menu → intro → pointer lock → first connection → growth → Stage 1 gate; no external instructions needed |
| Tool interaction | Build ghost, rotate, valid/invalid place, link typed ports, cancel, inspect, demolish, refund, hotbar, keyboard focus |
| Full campaign | All stage unlocks via gameplay predicates, final test win, ending and sandbox; no debug shortcuts in production |
| Failure/recovery | Starve colony, block outputs, overload pressure, pathogen bloom, recover; fail finale and retry from checkpoint |
| Save/resume | Save with active event/order, reload, buffers/cooldowns preserved; import/export; invalid save rejected |
| Browser lifecycle | Escape, alt-tab, resize, fullscreen, iframe, lost pointer lock, audio mute/unmute, reload; no stuck input or timer jumps |
| Accessibility | Colour-independent port patterns, remap, reduced motion, keyboard panels, UI scale, subtitles, Low quality |
| Stress/performance | 150 machines/250 links, many visible effects, all regions simulated, repeated save/load, 10-minute soak |

Automated browser test can use a test-only command bridge or seeded fixture to exercise large setups, disabled in production. It does not replace a real manual start-to-finish playthrough. Capture screenshots for menu, starter factory, each later region, diagnostics, immune dispatch, final test and results. Record actual evidence in release checklist. Test at least one non-reference factory layout to ensure objectives do not depend on exact coordinates or item IDs. Test one new player without telling them controls beyond game UI if available; otherwise document absence of external playtest.

## 19. Content checklist and definition of done

Required content inventory:

- [ ] Title screen, opening story, skippable intro, working Continue/New Game/Settings/Credits.
- [ ] Four distinct playable regions and waste outlet, connected gates, safe navigation and fast travel.
- [ ] All 21 catalogue machine/link entries from section 6.2 plus basic distributor/relay fittings and authored tissue sockets; working recipes, ports, models, state animations and inspector information. Mixed and residual resources included.
- [ ] Three beneficial guilds, defensive guild, actual growth/decline/recovery, visible ecosystem transformation.
- [ ] All 11 host event types in section 8, forecast, recovery, results and neural dialogue.
- [ ] Residual pathogen patches, mucus defence, white blood cell targeting, charge/cooldown, emergency recovery.
- [ ] AP upgrades, all six stage gates, objective holds, automation presets, blueprint, map and diagnostics.
- [ ] Final six-minute test, fail/retry/build options, real ending, results, credits and sandbox.
- [ ] Finished visual assets, lighting, materials, particles, original/licensed audio and all settings.
- [ ] Local save slots, autosave, checkpoint, export/import, settings persistence and graceful error handling.
- [ ] Three.js static build with no missing assets or mandatory external services, production ZIP at archive root, README, STATUS, ASSETS, RELEASE.
- [ ] Typecheck, unit tests, production build, browser smoke tests, full campaign proof, stress test and documented limitations.

Release blocking defects: inability to start or resume; inaccessible critical machine; stage progression impossible under sane factory; negative/duplicated resources; irreversible softlock in normal campaign; broken pointer lock; unhandled fatal runtime error; missing ending or victory condition; save corrupting otherwise valid state; unlicensed bundled assets; inaccessible mandatory input at supported resolution. Resolve or explicitly mark not ready for release. Do not disguise a partial build as a completed game.

Nonblocking polish can be triaged transparently (e.g. more scenery variants or optional ambient animation) only after all required systems and content pass. Return to user with source repo, working dist and ZIP, exact commands, actual test results, screenshots or video evidence if available, and remaining issues. The finished game should make players feel that they nurtured an entire tiny living world and that it can now survive on its own.

## 20. Handover prompt for Claude Code / Codex

Copy the following instruction into the coding agent along with this entire Markdown file. This is a build order, not a request for another design proposal.

> Build GUT FEELING as the complete first-person Three.js biological factory game specified in this document. Read sections 0–20, including the critical-path clarifications in section 7, before implementing. Inspect the existing repository first; preserve working compatible code and assets, but do not carry forward an unrelated shooter or Godot architecture. Create an implementation checklist linked to every requirement. Implement all milestones from foundation to final shipping, not only the first playable. Use real, deterministic resource networks, biological colony growth, host events directed by the human brain/autonomic system, targeted immune support, resilient automation, and a six-stage campaign with an actual ending. No conventional shooting loop. Build all assets and audio as finished originals or properly licensed local resources. Run tests and a production build; play through the game and fix the issues discovered. Do not claim finished until the definition of done is satisfied. Deliver the complete source, a runnable static build, itch.io ZIP, run instructions, asset attribution and verifiable QA results. If anything cannot be completed or tested, state precisely what remains. Do not stop to ask about ordinary design defaults; use the decisions in this specification and document any necessary adjustments.

---

**End of complete specification — sections 0–20.**
