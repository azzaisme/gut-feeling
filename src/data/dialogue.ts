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
};
