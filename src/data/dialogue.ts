/**
 * Neural director lines (spec §2, §8.3). Short authored captions tied to observed conditions.
 * `persist` = seconds a condition must hold before a non-urgent line; `cooldown` suppresses repeats.
 */
export interface DirectorLineDef {
  readonly id: string;
  readonly text: string;
  readonly persist: number;
  readonly cooldown: number;
  /** Shown at most once per run. */
  readonly once: boolean;
  /**
   * 'alert' = an actionable warning (spec §8.2/§8.3: its condition must persist ≥ 5 s, repeats are
   * suppressed for 60 s, and alerts are spaced ≥ 8 s apart — a later one waits its turn);
   * 'urgent' = an immediate hazard (no persistence wait, not delayed by the spacing);
   * 'story' = authored narration, forecasts and payoffs.
   */
  readonly kind: 'story' | 'alert' | 'urgent';
}

/** Non-urgent warnings (spec §8.3). */
const ALERTS = new Set(['firstBlocked', 'waterDeficit', 'collectorSpill', 'colonyStarving', 'byproductBlocked', 'recyclerResidual', 'waterWarning', 'fermenterLeaking', 'pressureHigh', 'ventSealed', 'integrityLow', 'valveOverride', 'eventStruggled']);
/** Immediate hazards: shown at once. */
const URGENT = new Set(['acidFlood', 'emergencyOffer', 'patchSpread']);

/** Minimum alert persistence and repeat suppression (spec §8.3). */
export const ALERT_RULES = { persist: 5, repeatSuppress: 60, gap: 8 } as const;

const line = (id: string, text: string, persist = 0, once = true, cooldown = 60): DirectorLineDef => {
  const kind = ALERTS.has(id) ? 'alert' : URGENT.has(id) ? 'urgent' : 'story';
  return { id, text, persist: kind === 'alert' ? Math.max(ALERT_RULES.persist, persist) : persist, cooldown: kind === 'alert' ? Math.max(ALERT_RULES.repeatSuppress, cooldown) : cooldown, once, kind };
};

export const DIRECTOR_LINES: Readonly<Record<string, DirectorLineDef>> = {
  arrival: line('arrival', 'Digestive activity is returning. The next meal is on its way. We need somewhere for its nutrients to go.'),
  droplet: line('droplet', 'A nutrient droplet reached the old digester — it’s waking. Link its Sugar output to the colony.'),
  firstConnection: line('firstConnection', 'That helped. The barrier is responding.'),
  feedDigester: line('feedDigester', 'Now the digester needs food. Link the collector’s Food output to it before the meal arrives.'),
  mealForecast: line('mealForecast', 'Meal incoming. Everything the collector can’t hold will be lost.'),
  mealActive: line('mealActive', 'Here it comes. Keep the digester running.'),
  firstBlocked: line('firstBlocked', 'Nutrients are piling up. Give the output somewhere to go.', 5),
  waterDeficit: line('waterDeficit', 'Hydration is falling. Save some of the next water pulse.', 5),
  collectorSpill: line('collectorSpill', 'The collector is overflowing — food is spilling to waste.', 3, false, 60),
  firstBiomass: line('firstBiomass', 'The colony is harvesting Biomass. Spend it to grow the network.'),
  colonyStarving: line('colonyStarving', 'The colony is starving. Store food or sugar during meals to bridge the quiet.', 5, false, 60),
  mealOver: line('mealOver', 'The meal has passed. Quiet supply continues: a trickle of food and water.'),
  stage1Complete: line('stage1Complete', 'Stable for now. The outlet is opening — new routes are lighting up.'),
  villusArrival: line('villusArrival', 'The villus forest. Its own collector site takes a share of every meal — but there is little water here.'),
  waterWarning: line('waterWarning', 'This forest is dry. The seep and the collector’s water are all it gets. Split water before you grow more colonies.', 3),
  newGuildViable: line('newGuildViable', 'A second kind of community is holding on. Diversity makes the system sturdier.'),
  byproductBlocked: line('byproductBlocked', 'A colony is choking on its own waste. Recycle it — and give the residue a drain.', 4, false, 60),
  recyclerResidual: line('recyclerResidual', 'The recycler’s residue has nowhere to go. Residual waste can only be drained.', 4, false, 60),
  eventForecast: line('eventForecast', 'Something is coming — check the forecast. Buffers fill faster than you can build them.', 0, false, 45),
  breakfastForecast: line('breakfastForecast', 'Breakfast soon. Every collector will get a big share; make room for it.', 0, false, 60),
  waterBreakForecast: line('waterBreakForecast', 'The host is about to drink. Save some of that water for later.', 0, false, 60),
  eventBuffered: line('eventBuffered', 'Buffered. That is what a resilient system feels like.', 0, false, 30),
  eventStruggled: line('eventStruggled', 'That one hurt. Look at which region struggled — there is no penalty, only a lesson.', 0, false, 30),
  stage2Complete: line('stage2Complete', 'Two communities, two regions, holding together. The villi are standing up. The east gate is opening onto the basin.'),
  // Stage 3 (spec §8.3): the line, plus a beacon on the gas vent pocket — never a modal tutorial.
  basinArrival: line('basinArrival', 'The new community can break down fibre. We need a safe route for what it releases.'),
  fermenterLeaking: line('fermenterLeaking', 'The fermenter’s gas has nowhere to go — it is leaking into the basin. Grow a vent over a bubble pool.', 4, false, 60),
  pressureHigh: line('pressureHigh', 'Pressure is building in the basin. Open a vent, or slow the fermenters.', 5, false, 60),
  ventSealed: line('ventSealed', 'That vent is sealed — gas is backing up behind it.', 4, false, 60),
  pizzaNightForecast: line('pizzaNightForecast', 'A rich meal is coming — lots of sugar and fat. Make room before the digesters back up.', 0, false, 60),
  fibreRichForecast: line('fibreRichForecast', 'A fibre-rich meal is coming. The fermenters will work hard — keep the vents clear.', 0, false, 60),
  quietSleepForecast: line('quietSleepForecast', 'The host is getting sleepy. Supply will slow to a trickle for a while — reserves matter now.', 0, false, 60),
  peristalticPulseForecast: line('peristalticPulseForecast', 'A peristaltic wave is coming. Links across the marked stretch will slow down for a moment.', 0, false, 60),
  stage3Complete: line('stage3Complete', 'Listen to it bubble. The basin is alive again — and the pressure is ours to steer. The south gate is opening.'),
  // Stage 4 (spec §8.3): the line, plus a beacon on the demo beacon and the patch markers — never a modal.
  distalArrival: line('distalArrival', 'There is still a pocket of infection. Mark it and I’ll send immune support.'),
  beaconReady: line('beaconReady', 'Your beacon is charged. Press E on it and choose a patch — or pick one on the map.'),
  orderDispatched: line('orderDispatched', 'Immune support is on its way.', 0, false, 30),
  orderDone: line('orderDone', 'Suppressed. It will grow back unless the barrier holds — mucus and SCFA heal it.'),
  patchSpread: line('patchSpread', 'The infection has seeded new tissue. Heal the barrier or it will keep spreading.', 0, false, 60),
  emergencyOffer: line('emergencyOffer', 'This region is overwhelmed and no beacon is working. I can send a small emergency response — a safety net, weaker than a beacon.', 0, false, 120),
  integrityLow: line('integrityLow', 'Structures are being damaged. Repair them in the inspector — and fix what is hurting them.', 5, false, 90),
  acidFlood: line('acidFlood', 'Acid is flooding the marked seep in the niche. Keep clear — anything grown inside is being eaten away.', 0, false, 120),
  mucusFilm: line('mucusFilm', 'The film is spreading. The barrier is knitting itself back together.'),
  defenceHolding: line('defenceHolding', 'The defensive colony is crowding the patch out. That is the long-term answer.'),
  outletReached: line('outletReached', 'The Point of No Return. Waste leaves the body here for good — relief outlets can grow on its channels.'),
  residualBloomForecast: line('residualBloomForecast', 'Something is stirring in the colon. A residual bloom is coming — charge a beacon.', 0, false, 60),
  dryAfternoonForecast: line('dryAfternoonForecast', 'A dry afternoon ahead. Fill the water stores now.', 0, false, 60),
  stage5Arrival: line('stage5Arrival', 'You don’t need to be everywhere at once. Teach the valves when to open.'),
  regulatorTutorial: line('regulatorTutorial', 'A regulator needs a rule. Pick a preset in its inspector — “Fill reserve first” is a good start — then point it at a buffer and a valve.'),
  regulatorWorking: line('regulatorWorking', 'The valve is listening. It will open and close on its own now — you can always override it by hand.'),
  valveOverride: line('valveOverride', 'You took a regulated valve into your own hands. It stays yours until you press Resume in its inspector.', 3, false, 90),
  mixedFirst: line('mixedFirst', 'Mixed nutrient — every community can live on it when its own food runs short. Store some.'),
  stressSignalForecast: line('stressSignalForecast', 'Stress is building in the host. Everything will eat more for a minute — let the regulators open the reserves.', 0, false, 60),
  mixedDinnerForecast: line('mixedDinnerForecast', 'A big mixed dinner is coming. Every channel at once — vaults and mixers will earn their keep.', 0, false, 60),
  stage5Complete: line('stage5Complete', 'Feel that? Every region answering every other. The console at the outlet is awake — a full day is coming, when you are ready.'),
  // Final test (spec §8.3 "Before finale", §11.1 phases, §11.2 ending line).
  beforeFinale: line('beforeFinale', 'A full day is coming. Let’s see what your ecosystem can do without constant intervention. The console at the outlet has the checklist — start it when you’re ready.'),
  finaleForecast: line('finaleForecast', 'The host is sitting down to dinner. Thirty seconds. From here on, the ecosystem does the work.', 0, false, 0),
  finaleDinner: line('finaleDinner', 'Dinner is arriving everywhere at once. Store what the colonies can’t eat yet.', 0, false, 0),
  finaleSleep: line('finaleSleep', 'The host is asleep. Supply is a trickle — the reserves you built are all there is.', 0, false, 0),
  finaleDry: line('finaleDry', 'A dry, stressful afternoon. Water is scarce, everything is hungrier, the pathogens are bolder. Hold.', 0, false, 0),
  finaleNormal: line('finaleNormal', 'Back to normal. A good drink of water is coming. Recover — I’m watching the last thirty seconds.', 0, false, 0),
  finaleWon: line('finaleWon', 'Stable. The system can take it from here.', 0, false, 0),
  finaleFailed: line('finaleFailed', 'Not this time — and that’s fine. Look at what gave way. The checkpoint is waiting, or keep building first.', 0, false, 0),
  sandboxStart: line('sandboxStart', 'The host is living an ordinary life again. Nothing more is required of you — but there is always something to tend.'),
  sandboxGoalDone: line('sandboxGoalDone', 'Nicely tended. Here’s another thing worth trying, if you like.', 0, false, 20),
  // Recovery payoff moments (spec §11 table) that had no line yet.
  firstColonyGlow: line('firstColonyGlow', 'Look — it’s glowing. The first colony is properly alive.'),
  villiUpright: line('villiUpright', 'The villi are standing up, and the veins are lighting. The host is absorbing again.'),
  basinBubbling: line('basinBubbling', 'The basin isn’t stagnant any more — teal and amber, bubbling. That’s a working gut.'),
  stage4Complete: line('stage4Complete', 'The colon is closing over. The immune cells are patrolling, not fighting. Something larger is forming at the outlet — symbiosis comes next.'),
};
