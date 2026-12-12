/** Plain-language machine status (spec §13.2): Working, Waiting for input: Water, Output full: Lipid … */
import { MACHINES } from '../data/machines';
import { RESOURCES } from '../data/resources';
import type { MachineState } from '../sim/types';

export function statusSentence(m: MachineState): string {
  const def = MACHINES[m.defId];
  const res = m.status.resource ? RESOURCES[m.status.resource].label : '';
  if (m.maturation < 1) return `Germinating ${Math.round(m.maturation * 100)}%`;
  if (m.colony?.dormant) return m.colony.feed > 0 ? 'Dormant — reviving on feed' : 'Dormant — needs Sugar and Water';
  switch (m.status.code) {
    case 'working':
      return m.colony ? 'Working — fed and growing' : 'Working';
    case 'idle':
      return def?.recipes.length ? 'Idle' : 'Idle — nothing flowing';
    case 'waiting':
      return `Waiting for input: ${res}`;
    case 'blocked':
      return `Output full: ${res}`;
    case 'reserved':
      return 'Reserved — holding its reserve';
    case 'dormant':
      return 'Dormant';
    case 'damaged':
      return 'Damaged — repair it';
    case 'building':
      return 'Germinating';
    case 'socket': {
      if (!m.settings.resource) return 'Tissue socket — link a nutrient to it';
      return m.activity > 0.01 ? `Absorbing ${RESOURCES[m.settings.resource].label}` : `Waiting for ${RESOURCES[m.settings.resource].label}`;
    }
  }
}

export function statusClass(m: MachineState): string {
  if (m.maturation < 1) return 'st-building';
  if (m.colony?.dormant) return 'st-dormant';
  return `st-${m.status.code}`;
}
