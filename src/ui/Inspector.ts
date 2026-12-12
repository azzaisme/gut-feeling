/**
 * Machine inspector (spec §13.1): name, status in plain language, integrity, actual vs maximum
 * rate, buffer bars, colony growth, link list, configuration (resource, reserve), repair and
 * dismantle with an exact refund preview. Requests commands only; never mutates state.
 */
import { COLONY, ECONOMY } from '../data/balance';
import { MACHINES } from '../data/machines';
import { RESOURCES } from '../data/resources';
import { harvestFactor } from '../sim/Colonies';
import { demolishPreview } from '../sim/Commands';
import { poolResource } from '../sim/Pools';
import type { ResourceId } from '../sim/types';
import type { WorldState } from '../sim/WorldState';
import { recipeText } from './Catalogue';
import { statusClass, statusSentence } from './StatusText';
import { button, el } from './dom';

const GUILD_NAME: Record<string, string> = { generalist: 'Generalist', fibre: 'Fibre', protein: 'Protein', defensive: 'Defensive' };

export interface InspectorCallbacks {
  onRemoveLink(id: string): void;
  onSetResource(id: string, resource: ResourceId | null): void;
  onSetReserve(id: string, reserve: number): void;
  onSetSplit(id: string, ratio?: number, overflow?: boolean): void;
  onRepair(id: string): void;
  onDemolish(id: string): void;
  onPin(id: string | null): void;
  onClose(): void;
}

export class Inspector {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly title: HTMLElement;
  machineId: string | null = null;
  private confirmDemolish = false;

  constructor(parent: HTMLElement, private readonly cb: InspectorCallbacks) {
    this.title = el('h2', {});
    this.body = el('div', { class: 'insp-body' });
    this.root = el('section', { class: 'side-panel inspector', id: 'inspector', 'aria-label': 'Inspector' }, el('header', { class: 'side-head' }, this.title, button('Close (E)', () => this.cb.onClose(), { id: 'btn-insp-close' })), this.body);
    this.root.hidden = true;
    parent.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(id: string, state: Readonly<WorldState>): void {
    this.machineId = id;
    this.confirmDemolish = false;
    this.root.hidden = false;
    this.render(state);
    this.root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
    this.machineId = null;
  }

  render(s: Readonly<WorldState>): void {
    const id = this.machineId;
    const m = id ? s.machines[id] : undefined;
    if (!m) {
      this.title.textContent = 'Removed';
      this.body.replaceChildren(el('p', {}, 'This structure no longer exists.'));
      return;
    }
    const def = MACHINES[m.defId]!;
    this.title.textContent = def.name + (m.fixed ? ' (host tissue)' : m.gifted ? ' (gift)' : '');
    const parts: HTMLElement[] = [];
    parts.push(el('p', { class: `insp-status ${statusClass(m)}`, id: 'insp-status' }, statusSentence(m)));
    parts.push(el('p', { class: 'fineprint' }, def.description));
    if (!m.fixed) parts.push(el('p', {}, `Integrity ${Math.round(m.integrity)}% · operating at ${Math.round(m.activity * 100)}% of its maximum rate`));
    for (const r of def.recipes) parts.push(el('p', { class: 'cat-recipe' }, recipeText(def, r)));
    // Buffers.
    const bars = el('div', { class: 'insp-pools' });
    for (const p of def.pools) {
      const r = poolResource(m, p);
      const amt = m.buffers[p.id] ?? 0;
      const label = r ? `${RESOURCES[r].icon} ${RESOURCES[r].label}` : 'unset';
      const fill = el('span', { class: 'bar-fill', style: `width:${Math.round((amt / p.capacity) * 100)}%;background:${r ? RESOURCES[r].color : '#888'}` });
      const extra = m.food[p.id] && amt > 0 ? ` (sugar ${m.food[p.id]!.sugar.toFixed(1)} · amino ${m.food[p.id]!.amino.toFixed(1)} · lipid ${m.food[p.id]!.lipid.toFixed(1)} · fibre ${m.food[p.id]!.fibre.toFixed(1)})` : '';
      bars.append(el('div', { class: 'insp-pool' }, el('span', { class: 'insp-pool-label' }, label), el('span', { class: 'bar' }, fill), el('span', { class: 'insp-pool-val' }, `${amt.toFixed(1)} / ${p.capacity}${extra}`)));
    }
    parts.push(bars);
    if (m.colony) {
      const c = m.colony;
      const recipe = def.recipes.find((r) => r.kind === 'colony');
      const base = recipe && recipe.kind === 'colony' ? recipe.biomass : 0.12;
      const rate = base * c.feed * harvestFactor(c) * (c.suitability ?? 1);
      const viable = !c.dormant && c.vitality >= COLONY.viableVitality && c.population >= COLONY.viablePopulation && c.feed >= 0.5;
      parts.push(el('p', { id: 'insp-colony' }, `${GUILD_NAME[c.guild] ?? c.guild} guild · Vitality ${c.vitality.toFixed(1)} · Population ${c.population.toFixed(1)} · Fed ${Math.round(c.feed * 100)}% · ${c.dormant ? 'Dormant' : 'Active'} · Biomass ${rate.toFixed(3)}/s · harvested ${c.harvested.toFixed(1)}`));
      parts.push(el('p', { class: 'fineprint' }, `Suitability here ${Math.round((c.suitability ?? 1) * 100)}% · ${viable ? 'Viable: counts toward guild diversity' : `Counts toward diversity when fed with vitality ≥ ${COLONY.viableVitality} and population ≥ ${COLONY.viablePopulation}`}`));
    }
    // Links.
    const links = Object.values(s.links).filter((l) => l.source === m.id || l.target === m.id);
    const ll = el('ul', { class: 'insp-links' });
    for (const l of links) {
      const other = s.machines[l.source === m.id ? l.target : l.source];
      const dir = l.source === m.id ? '→' : '←';
      const otherName = other ? MACHINES[other.defId]!.name : '?';
      const rm = button(l.gifted ? 'Remove' : `Remove (+${l.paidCost} ❀)`, () => this.cb.onRemoveLink(l.id), { class: 'btn btn-mini' });
      ll.append(el('li', {}, `${dir} ${otherName} · ${RESOURCES[l.resource].icon} ${RESOURCES[l.resource].label} · ${l.flow.toFixed(2)}/s of ${l.maxRate}/s · ${l.length.toFixed(1)} m `, rm));
    }
    if (links.length) parts.push(el('h3', {}, 'Links'), ll);
    else if (def.ports.length) parts.push(el('p', { class: 'fineprint' }, 'No links yet. Press F and click an output, then an input.'));
    // Config.
    if (def.configurable) {
      const sel = el('select', { id: 'insp-resource', 'aria-label': 'Configured resource' });
      sel.append(el('option', { value: '' }, '— unset (first link decides) —'));
      for (const r of def.configurable) {
        const o = el('option', { value: r }, `${RESOURCES[r].icon} ${RESOURCES[r].label}`);
        if (m.settings.resource === r) o.selected = true;
        sel.append(o);
      }
      sel.addEventListener('change', () => this.cb.onSetResource(m.id, (sel.value || null) as ResourceId | null));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Resource'), sel, el('small', {}, 'Change only when empty and unlinked.')));
    }
    if (def.reserve) {
      const input = el('input', { type: 'range', min: 0, max: def.reserve.max, step: 1, value: m.settings.reserve, id: 'insp-reserve' });
      const out = el('output', {}, String(m.settings.reserve));
      input.addEventListener('input', () => (out.textContent = input.value));
      input.addEventListener('change', () => this.cb.onSetReserve(m.id, Number(input.value)));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Reserve'), el('span', { class: 'range' }, input, out), el('small', {}, 'Units kept back from the output link for later (e.g. after a meal).')));
    }
    if (def.split?.adjustable) {
      const pct = Math.round(m.settings.ratio * 100);
      const input = el('input', { type: 'range', min: 0, max: 100, step: 5, value: pct, id: 'insp-ratio' });
      const out = el('output', {}, `${pct}% A · ${100 - pct}% B`);
      input.addEventListener('input', () => (out.textContent = `${input.value}% A · ${100 - Number(input.value)}% B`));
      input.addEventListener('change', () => this.cb.onSetSplit(m.id, Number(input.value) / 100, undefined));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Split'), el('span', { class: 'range' }, input, out), el('small', {}, 'Share of up to 2/s sent to Out A; the rest goes to Out B.')));
      const box = el('input', { type: 'checkbox', id: 'insp-overflow' });
      box.checked = m.settings.overflow;
      box.addEventListener('change', () => this.cb.onSetSplit(m.id, undefined, box.checked));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Overflow'), box, el('small', {}, 'On: a blocked branch’s share reroutes to the other. Off: it waits in the splitter.')));
    }
    // Actions.
    const actions = el('div', { class: 'menu-row' });
    if (!m.fixed) {
      if (m.integrity < 100) actions.append(button(`Repair (${ECONOMY.repairCost} ❀)`, () => this.cb.onRepair(m.id), { class: 'btn' }));
      const pv = demolishPreview(s as WorldState, m.id);
      const label = this.confirmDemolish
        ? `Confirm: remove ${pv.links} link(s)${pv.contents > 0.05 ? `, lose ${pv.contents.toFixed(1)} stored` : ''}, refund ${pv.refund} ❀`
        : m.maturation < 1
          ? `Cancel growth (refund ${pv.refund} ❀)`
          : `Dismantle (refund ${pv.refund} ❀${m.gifted ? ', gift' : ''})`;
      actions.append(
        button(label, () => {
          if (!this.confirmDemolish && (pv.links > 0 || pv.contents > 0.05)) {
            this.confirmDemolish = true;
            this.render(s);
            return;
          }
          this.cb.onDemolish(m.id);
        }, { class: this.confirmDemolish ? 'btn btn-danger' : 'btn', id: 'btn-insp-demolish' }),
      );
    }
    actions.append(button('Pin compact view', () => this.cb.onPin(m.id), { class: 'btn' }));
    parts.push(actions);
    this.body.replaceChildren(...parts);
  }
}

/** One-line compact summary for the pinned inspector. */
export function compactSummary(s: Readonly<WorldState>, id: string): string | null {
  const m = s.machines[id];
  if (!m) return null;
  const def = MACHINES[m.defId]!;
  const pools = def.pools.map((p) => {
    const r = poolResource(m, p);
    return `${r ? RESOURCES[r].icon : '·'}${(m.buffers[p.id] ?? 0).toFixed(0)}/${p.capacity}`;
  });
  const col = m.colony ? ` · vit ${m.colony.vitality.toFixed(0)} pop ${m.colony.population.toFixed(0)}` : '';
  return `📌 ${def.name}: ${statusSentence(m)}${col}\n${pools.join('  ')}`;
}
