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
}

const line = (id: string, text: string, persist = 0, once = true, cooldown = 60): DirectorLineDef => ({ id, text, persist, cooldown, once });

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
};
