/**
 * Neural log lore snippets (spec §13.1 "lore snippets"). Short, fictional, non-clinical notes the
 * nervous system "remembers", unlocked by progress. A stylised fictional ecosystem; not medical advice.
 */
export interface LoreDef {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  /** Unlocks once this stage has begun (or a region has been opened / a gate completed). */
  readonly stage: number;
}

export const LORE: readonly LoreDef[] = [
  { id: 'arrival', stage: 1, title: 'After the fever', text: 'The infection is fading. The treatment cleared the invaders — and most of the friends. You are the body’s answer: a tiny engineer who can grow what it cannot.' },
  { id: 'niche', stage: 1, title: 'A protected corner', text: 'The safe niche near the stomach outlet is not where flora are meant to live. It is just the one place calm enough to start.' },
  { id: 'villus', stage: 2, title: 'The forest of fingers', text: 'Each villus reaches into the stream to catch what the host eats. When the forest stands upright again, nutrients go where they should.' },
  { id: 'guilds', stage: 2, title: 'Guilds, not monocultures', text: 'A single kind of colony thrives until the meal changes. Two kinds lean on each other. Three survive almost anything.' },
  { id: 'basin', stage: 3, title: 'The fermentation basin', text: 'Fibre the host cannot digest becomes fuel here. Fermentation feeds the barrier — and fills the gut with gas that has to go somewhere.' },
  { id: 'pressure', stage: 3, title: 'Breathing room', text: 'Gas held in a buffer is safe. Gas leaking into tissue is pressure. A vent is not a luxury; it is a lung.' },
  { id: 'distal', stage: 4, title: 'The last pocket', text: 'The infection retreated to the far colon. It is not an army, just competitors that never left. Heal the tissue and they lose their footing.' },
  { id: 'immunity', stage: 4, title: 'Asking for help', text: 'The brain cannot build colonies, but it can send white blood cells where you point. A beacon is a voice the immune system understands.' },
  { id: 'symbiosis', stage: 5, title: 'Symbiosis', text: 'Every region now answers every other. A full stomach in the niche becomes stored water in the basin hours later. Nothing works alone any more.' },
  { id: 'regulators', stage: 5, title: 'Teaching the valves', text: 'You cannot stand at every valve. Regulators are reflexes: tiny synapses that remember what you would have done.' },
  { id: 'mixed', stage: 5, title: 'Pale rainbow', text: 'Mixed nutrient is a compromise food — nobody’s favourite, everybody’s fallback. On a bad day it is the difference between hungry and dormant.' },
  { id: 'finale', stage: 6, title: 'A full day', text: 'Dinner, sleep, a dry and stressful afternoon. If the ecosystem can carry the host through that without you, it can carry them through anything ordinary.' },
];
