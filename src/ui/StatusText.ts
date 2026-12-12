/** Plain-language machine status (spec §13.2): Working, Waiting for input: Water, Output full: Lipid … */
import { MACHINES } from '../data/machines';
import { RESOURCES } from '../data/resources';
import type { MachineState } from '../sim/types';

export function statusSentence(m: MachineState): string {
  const def = MACHINES[m.defId];
  const res = m.status.resource ? RESOURCES[m.status.resource].label : '';
  if (m.maturation < 1) return `Germinating ${Math.round(m.maturation * 100)}%`;
  // Sealed vents and hand-closed valves say so at once (even before the next tick runs).
  if (def?.sealable && !m.settings.open) return 'Outlet sealed — gas is backing up (open it in the inspector)';
  if (def?.valve && !m.settings.open) return 'Paused by valve — closed by hand';
  if (m.colony?.dormant) return m.colony.feed > 0 ? 'Dormant — reviving on feed' : 'Dormant — needs Sugar and Water';
  switch (m.status.code) {
    case 'working':
      if (def?.sealable) return `Venting ${(m.activity * 1).toFixed(2)} gas/s — outlet clear`;
      if (def?.valve) return `Open — passing up to ${m.settings.rateCap.toFixed(1)}/s${m.settings.priority === 'high' ? ' (priority)' : ''}`;
      return m.colony ? 'Working — fed and growing' : 'Working';
    case 'idle':
      if (def?.valve) return 'Open — nothing flowing';
      return def?.recipes.length ? 'Idle' : 'Idle — nothing flowing';
    case 'waiting':
      if (def?.sealable) return 'Outlet clear — waiting for gas';
      return `Waiting for input: ${res}`;
    case 'blocked':
      if (def?.sealable && !m.settings.open) return 'Outlet sealed — gas is backing up (open it in the inspector)';
      if (def?.gasLeak && m.status.resource === 'gas') return `Output full: Gas — leaking up to ${def.gasLeak.rate}/s into the region as pressure`;
      return `Output full: ${res}`;
    case 'closed':
      return m.settings.open ? `Paused by valve — threshold ${m.settings.mode === 'above' ? 'not reached' : 'exceeded'} (${m.settings.mode} ${m.settings.threshold})` : 'Paused by valve — closed by hand';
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
  const def = MACHINES[m.defId];
  if ((def?.sealable || def?.valve) && !m.settings.open) return 'st-blocked';
  if (m.colony?.dormant) return 'st-dormant';
  return `st-${m.status.code}`;
}
