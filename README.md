# Gut Feeling · campaign edition

You are rebuilding Gary's microbiome after antibiotics. A healthy factory must survive a meal, sleep, a dry spell and morning. Save files are local to your browser and origin. Use the title screen to export a campaign or import it into another slot. Classic saves opens the previous edition with its original economy.

## Run locally

Use Node 24 and Python 3. Run the following from the source folder.

```sh
npm ci
npm test
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8080/ in a recent desktop browser. The standalone web ZIP already contains the built files. To use that ZIP, extract it and run the server command from its root without the final two arguments.

If WebGL is unavailable the game uses compatibility graphics. Append `?compat` to the game URL to choose this renderer manually. If another tab has changed your slot, use Save files → Download current progress to keep a separate copy before reloading.

See [the audit report](AUDIT.md) for measured results, remaining device checks and the extended test commands.

See [the production review](PRODUCTION.md) for the current visual benchmark, private teaser workflow, campaign evidence and open work.

## First factory

The title previews a recovered Cradle. In play, the Cradle stays sparse through 55% recovery. As Gary recovers, flowers spread along the stream, neighbours return and the tissue brightens. The Cradle reaches full growth at 90%. Declining health reverses those changes without removing your machines or collectible buds.

**First shift** starts after worker selection in a new campaign. It takes about five minutes at a relaxed pace. Follow the progress bar to practise movement, turn the camera, trace the Digester’s outputs and grow a lipid tank. You can use **Link by list** to reach a partner outside the camera view. The tank buffers lipid on its way to a tissue socket. The game also recognises a direct route if you built one early.

Choose **Skip tutorial** to keep your factory and return to chapter objectives. Pause with **P** and choose **Replay first shift** for a separate practice run. The campaign stays paused and practice never writes to a save slot. Choose **End practice** or finish the final inspection to return. Campaign lessons resume after reload, while practice runs are temporary.

Living nutrient belts grow directly from the two sockets, using tissue roots to hold the floor-hugging channel in place. The existing raised upgrade grows a ribbed overpass instead. Watch the scalloped lips squeeze behind each nutrient bolus: the exposed wet channel lets you read real flow, and a steady amber band with a parked bolus means the destination is full. Empty belts are idle. While linking, the dashed guide shows the exact route and direction before you spend biomass. On keyboard, hold Shift when confirming a link to retain the original organism for the next route. Use J → Upstairs for the written shift log; the original narration remains available.

Aim at a green bud and click or press E for six biomass. Press F and select Collector then Digester. With the cursor free (L), the two labels are clickable. The starter water and sugar lines already exist. Route amino and lipid to different tissue sockets and fibre to overflow. Tab opens a paused diagram where you can select a machine, inspect buffers and choose the exact resource for a line. Watch the orange warnings for clogged outputs. The opening gathering objective is optional.

For a quick playtest choose B → Field plans → Starter overflow. Review the cost and grow it. Follow with Forest nursery, Basin fermenter, Basin lining, Distal restoration and Dinner reserves in their listed districts as chapters unlock. Charge a beacon, then select a patch from M → Immune targets in the same district. Plans fit the starting layout and need free ports. You can also design the whole network yourself. Each district starts on its first visit and continues to run when you leave.

## Live management

Press **O** for a live 3D factory overview. Use the wheel or plus/minus to zoom. Pick a cargo from the legend to isolate its belts; select a label to see its source, destination, live rate or why it has stopped. Press O or Escape to return to the same spot. The compatibility renderer uses the existing microscope instead.


Press Q to see the active district from above. The factory keeps running while you inspect. Pause to plan without consuming supplies. Click a bud to harvest, choose Grow to place an organism or choose Link and pick two machines. The menu lists compatible resources and their costs. Choose Inspect to trace the supply chain, suspend a machine or enter its management screen. The chart shows the last 90 simulated seconds. Link rates average up to ten seconds.

Press N for ten optional requests. Accept one at a time. Only new production after acceptance counts. Dinner freezes the timer. Each first success earns 18 biomass and one adaptation point. An expired request can be retried without a penalty.

Press **P → Display & sound → FPS overlay** to show the frame rate in the upper left. The setting starts off and stays saved in this browser across campaigns. The counter hides when you pause or hide the interface.

To share performance results, open **P → Display & sound → FPS benchmark → Start sample**. Play for 30 seconds in one district, then reopen **FPS benchmark** and choose **Copy report**. Paste it into a message along with what you were doing. For comparisons, repeat the same route at the same simulation speed.

The last 30 seconds of active surface gameplay stay in memory. Menus, hidden tabs, hidden HUD sessions and hollows are excluded. Changes to the district, simulation speed, render scale, graphics preset, field of view or viewport reset the sample. The report shows frame times in milliseconds. P99 is the time within which 99% of sampled frames finished. Lower frame times are better.

Browser privacy controls can mask the GPU or limit reported logical processors and memory. Compatibility mode uses Canvas 2D and leaves the GPU unavailable. Review the report before sharing. The game never uploads it.

## Default keys

- WASD moves, Shift sprints, Space jumps. Mouse look starts automatically. L toggles the free cursor for HUD buttons. Click or E uses the centre target in mouse look. Escape or P pauses and releases capture. Resume restores your chosen mode. Touch uses drag and tap.
- Hold the right mouse button in scanner mode (1) to focus. Trace live routes, check integrity, read individual buffers and locate the source of a stoppage. Aim at a harvested bud for its regrowth time.
- In mouse look, aim at an organism and press F, then aim at its partner. Scroll to cycle matching resources. Click or press F to confirm. Selecting an existing connection opens a removal prompt.
- B builds, R rotates, F selects the link tool, X reclaims. Right click cancels building or wiring. Middle click copies settings. Ctrl+Z undoes the latest eligible construction action within ten simulation seconds.
- Tab opens production, Alt labels flows, M opens the atlas, J opens the voice log, U spends adaptation points. T cycles 1×, 2× and 4×. V tours and H hides the interface.
- Inspect a regulator to set a sensor, threshold and valve. Rules run once per second. The five-unit hysteresis and three-second delay prevent chatter. Manual override takes precedence.
- Dinner starts from the atlas after chapter five. Failure allows either a checkpoint retry or continued repairs. Success keeps the factory playable.

### Standard gamepad

Use the sticks to move and look, the D-pad and A to navigate menus, B to back out and Start to pause. In the factory, A interacts, X selects Link, Y opens Build, the left bumper opens the atlas and the right bumper jumps. In hollows, A attunes or harvests, Y plants, X locates the cache, D-pad up triggers sonar, the bumpers open the map and recall you respectively, and B surfaces. Desktop keyboard and mouse remain the primary controls.

## Reflexes and routing

Three green buds in one district charge a reflex. Press G in first person or the microscope. Rush adds 10 pressure immediately and gives processors, sinks and membrane lines up to 50% more capacity for 15 simulated seconds. It cannot create food, override a valve or feed a starving colony. Mend immediately removes up to 20 pressure and restores up to 25 integrity per machine. For 15 seconds it supports the lining and slows bloom growth. You can bank another charge during either effect. Each activation during dinner counts as one intervention.

In the microscope, select a machine and choose Link. Highlighted partners have a compatible free port. The shortlist shows up to six nearby options. Pick a partner to review all matching materials, then confirm the direction and price. In first person, hold the pointer over a compatible machine after selecting the first end with the link tool to preview flow direction.

## Living biome

Press C or use the regional atlas. The console pauses the simulation. All six tabs use your existing campaign and save slot.

- **Fieldwork** has three sites per district. Track one, walk within 2.7 m and press E with the scanner. Each site awards two insight and a sample. A pool, spring or repair bed stays behind and supplies one organism within 3.5 m. Hold right click to locate sites. Walking through a district gate brings you out on the adjoining side when the area is clear.
- **Strains** lets you graft traits or cross two different, fed strains after researching Hybridisation. Cultures mature after 120 fed seconds. Iridescence lets a mature hybrid bank the ninth trait. A Scavenger Generalist or Fibre guild accepts waste and produces enzyme. Remove these optional lines before replacing the trait.
- **Host** follows an eight-phase routine from chapter two. A full simulated day lasts 12 minutes. The original event forecast runs alongside it. Dinner has its own schedule. Repeated planting of a single successful guild can drain water and damage tissue as wild colonies expand. Diversify, prune, or bank a wild sample.
- **Research** offers four branches of four tiers each. Tier costs rise from one to four insight. Survey all regions for 24 insight and win mastery rounds to earn more. U still opens the separate neural adaptations.
- **Freight** connects same-resource storage across visited districts. Exports observe reserves, capacity and regional priority. A raised local membrane ignores the centre pulse slowdown. Lifting costs three biomass and is refundable when removing the line.
- **Mastery** unlocks after dinner. Four disruptions last 60 seconds each. Keep all three guilds viable, every bloom at 30% or below and each region above its recovery target for 180 seconds and at the finish. After the first round, rotating contracts test modified colonies, freight, elevated flow, diversity, waste recovery, hybrids and lining health. Every eighth round completes a cycle. The next cycle raises targets up to their caps. Losing preserves the factory and the same challenge is available again.

All biology and rates are fictional gameplay mechanics. Times are simulation time. The normal speed controls still apply.

## Beyond the villi

Press **Y** for the expedition board or walk through the north gate. **M** takes you back to the core atlas. The two routes start at Amber Narrows and Dewdrop Delta. Finish the first restoration in a district and reach the indicated core chapter to open the next stop. Each of the eight districts has five hollows, its own supply conditions and a permanent biome upgrade.

The board compares the two tides in Amber Narrows, Silk Reservoir and the Quiet Heart. The bars show incoming food or water per second before storage limits, assuming Gary keeps eating the same meal. Local grafts and the water relic count. Each district spends 20 simulation seconds in surge and 40 in low tide. Its clock starts on arrival and continues while you work elsewhere.

Watch the countdown above the district name. Warnings and host events can take that space. Open **M → Tissue monitor** to check the local conditions at any time. In Villus Forest, the height of the canopy follows hydration. In the Basin, taller chimneys signal rising pressure. In the Barrier, the folds rise as the lining recovers.

Gather buds, then grow the optional starter network in an empty district or build by hand. Store the two requested products in local vacuoles or vaults. Only stock above the reserve can be delivered. Machines earn work time while processing material. The economy continues while you explore. Dinner and host mastery still evaluate the original four districts.

Walk with WASD, look with the mouse or arrows and sprint with Shift. Tab opens the map. Space traces the route to the next signal, F traces a route to the gold cache and R returns to the last attuned signal or the entrance. Press E or click on the numbered signals in order and then on the diamond. At the optional cache, E collects 16 biomass and 1 insight. Q plants it for a permanent 10% food and water bonus in the district named on the board. Each cache can only be used once. Press Y to surface and resume later. Reloading a save made underground takes you back into the hollow. Claim the restoration on the board. J replays the narrator's memories.

## Tissue monitor and Night shift

Open **M → Tissue monitor** to review the current incident. Keep heat, acid and toxins at or below 60. Water-fed guilds, SCFA deliveries and waste drains help respectively. A repair colony spends one biomass every five seconds to restore 15 integrity to a machine below 75%. All districts share the same ten-biomass reserve. Toggle the colony separately for each district.

After winning dinner, open **Night shift** from the atlas or expedition board. Complete a first restoration in each northern district. Store eight extra units of the first requested product above reserve and connect a relay. Pair neighbouring relays to suppress bloom more strongly. Look above the north gate in the Cradle for a coloured pearl for each connected relay. A ribbon of light joins each finished pair. Finish all 40 restorations to choose one of two permanent endings. Copy the save before choosing to explore both outcomes. Free building remains available.

On a new campaign, Gary’s autonomic nervous system picks a volunteer for the night shift. Watch Worker 02 wake up and drop into the Cradle, or tap the screen, click or press a key to skip straight to the first job. The factory clock waits until you land. Reduced motion skips the film automatically.

Press **J → Replay worker selection** to watch it again from an existing campaign. The film ends where you were standing. Performance graphics cap the pixel count and use smaller reflections. New written transmissions are labelled in the journal and use captions.

## Recording the narrator

Record in advance with the Node SDK. Neither gameplay nor CI contacts ElevenLabs. Until matching MP3s are installed, the game uses local English speech synthesis with a preference for Australian voices, or captions if no local voice is available. The older recordings are ignored for rewritten lines. Running scripts/voice.py locally generates Flite placeholders and overwrites installed tracks.

The current campaign uses John (042yRDN3sgsopkNVGQrM), an American English voice on ElevenLabs Multilingual v2. Keep the tired night-shift delivery. Read the opening like someone genuinely surprised to have company, keep the lift warning matter-of-fact, and let the last line land quietly. The audition covers all three beats.

1. Use Node 24 and run `npm ci`. Run `node scripts/record.mjs plan` for the scripts and character counts. This command works without a key.
2. Run `npx -y @elevenlabs/cli@latest onboard init` locally and follow the secure approval steps. Keep ELEVENLABS_API_KEY in the local environment or the ignored root .env file. Verify with `npx -y @elevenlabs/cli@latest onboard check`. Never place it in public, dist, chat or a git commit.
   With a Codex Cloud HTTP secret named `ELEVENLABS_API_KEY` for `api.elevenlabs.io`, skip browser setup and use the onboarding check directly. In proxied Node 24.5+ shells run `export NODE_USE_ENV_PROXY=1` before recording.
3. Use the voice ID above for John. The optional `npm run voice -- voices` search only lists saved male voices tagged Australian. Confirm usage rights before distribution.
4. Replace VOICE_ID in `npm run voice -- record audition VOICE_ID` with your chosen ID. This spends credits. Run `node scripts/record.mjs review audition VOICE_ID` and open the printed HTML path locally. Review uses cached MP3s only.
5. When satisfied, run `npm run voice -- record remaining VOICE_ID`. This spends credits on the remaining lines and always excludes the three audition lines, even if the cache was lost. Back up .takes privately before replacing your workspace. Use `node scripts/record.mjs review all VOICE_ID` to review the complete set. Successful takes are cached by voice ID, script and delivery settings. Rerun the same command after interruptions.
6. Run `npm run voice -- apply all VOICE_ID` to install the complete recorded set into public/voice, then `npm run build`. Applying only copies local files. Keep recordings private until approved for publication. Include src/recorded.json with any approved track changes.
