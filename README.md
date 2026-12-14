# Gut Feeling · campaign edition

You are rebuilding the host's microbiome after antibiotics. A healthy factory must survive a meal, sleep, a dry spell and morning. Save files are local to your browser and origin. Use the title screen to export a campaign or import it into another slot. Classic saves opens the previous edition with its original economy.

## Run locally

Use Node 24 and Python 3. Run the following from the source folder.

```sh
npm ci
npm test
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8080/ in a recent desktop browser. The standalone web ZIP already contains the built files. To use that ZIP, extract it and run the server command from its root without the final two arguments.

## First factory

Press F and click Collector then Digester. The starter water and sugar lines already exist. Route amino and lipid to different tissue sockets and fibre to overflow. Tab opens a paused diagram where you can select a machine, inspect buffers and choose the exact resource for a line. Watch the orange warnings for clogged outputs. Click green buds with the scanner to earn six biomass each.

For a quick playtest choose B → Field plans → Starter overflow. Review the cost and grow it. Follow with Forest nursery, Basin fermenter, Basin lining, Distal restoration and Dinner reserves in their listed districts as chapters unlock. Charge a beacon, then select a patch from M → Immune targets in the same district. Plans fit the starting layout and need free ports. You can also design the whole network yourself. Each district starts on its first visit and continues to run when you leave.

## Live management

Press Q to see the active district from above. The factory keeps running while you inspect. Pause to plan without consuming supplies. Click a bud to harvest, choose Grow to place an organism or choose Link and pick two machines. The menu lists compatible resources and their costs. Choose Inspect to trace the supply chain, suspend a machine or enter its management screen. The chart shows the last 90 simulated seconds. Link rates average up to ten seconds.

Press N for ten optional requests. Accept one at a time. Only new production after acceptance counts. Dinner freezes the timer. Each first success earns 18 biomass and one adaptation point. An expired request can be retried without a penalty.

## Default keys

- WASD moves, Shift sprints, Space jumps. Mouse look starts automatically. L toggles the free cursor for HUD buttons. Click or E uses the centre target in mouse look. Escape or P pauses and releases capture. Resume restores your chosen mode. Touch uses drag and tap.
- Hold the right mouse button in scanner mode (1) to focus. Trace live routes, check integrity, read individual buffers and locate the source of a stoppage. Aim at a harvested bud for its regrowth time.
- In mouse look, aim at an organism and press F, then aim at its partner. Scroll to cycle matching resources. Click or press F to confirm. Selecting an existing connection opens a removal prompt.
- B builds, R rotates, F selects the link tool, X reclaims. Right click cancels building or wiring. Middle click copies settings. Ctrl+Z undoes the latest eligible construction action within ten simulation seconds.
- Tab opens production, Alt labels flows, M opens the atlas, J opens the voice log, U spends adaptation points. T cycles 1×, 2× and 4×. V tours and H hides the interface.
- Inspect a regulator to set a sensor, threshold and valve. Rules run once per second. The five-unit hysteresis and three-second delay prevent chatter. Manual override takes precedence.
- Dinner starts from the atlas after chapter five. Failure allows either a checkpoint retry or continued repairs. Success keeps the factory playable.

## Reflexes and routing

Three green buds in one district charge a reflex. Press G in first person or the microscope. Rush adds 10 pressure immediately and gives processors, sinks and membrane lines up to 50% more capacity for 15 simulated seconds. It cannot create food, override a valve or feed a starving colony. Mend immediately removes up to 20 pressure and restores up to 25 integrity per machine. For 15 seconds it supports the lining and slows bloom growth. You can bank another charge during either effect. Each activation during dinner counts as one intervention.

In the microscope, select a machine and choose Link. Highlighted partners have a compatible free port. The shortlist shows up to six nearby options. Pick a partner to review all matching materials, then confirm the direction and price. In first person, hold the pointer over a compatible machine after selecting the first end with the link tool to preview flow direction.
