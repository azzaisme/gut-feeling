/**
 * Build catalogue (spec §13.1): categorised entries with cost, real recipe, ports, unlock stage and
 * tooltip text generated from the machine definitions (so tuning changes update the UI).
 */
import { ENVIRONMENT } from '../data/balance';
import { MACHINES, STAGE_UNLOCK_REASON, type MachineDef, type RecipeDef } from '../data/machines';
import { SUITABILITY } from '../data/balance';
import { REGIONS } from '../data/regions';
import { RESOURCES } from '../data/resources';
import type { ResourceId } from '../sim/types';
import { button, el } from './dom';

export interface CatalogueCallbacks {
  onBuild(defId: string): void;
  onAssign(defId: string, slot: number): void;
  onClose(): void;
}

const CATEGORIES = ['Growth', 'Processing', 'Transport', 'Storage', 'Defence', 'Automation'] as const;

function res(r: ResourceId | 'config'): string {
  if (r === 'config') return 'any one resource';
  return `${RESOURCES[r].icon} ${RESOURCES[r].label}`;
}

export function recipeText(def: MachineDef, recipe: RecipeDef): string {
  switch (recipe.kind) {
    case 'convert': {
      const name = (pool: string) => res(def.pools.find((p) => p.id === pool)?.resource ?? 'config');
      return `${recipe.inputs.map((i) => `${name(i.pool)} ${i.rate}/s`).join(' + ')} → ${recipe.outputs.map((o) => `${name(o.pool)} ${o.rate}/s`).join(' + ')}`;
    }
    case 'separate':
      return `Complex Food ${recipe.rate}/s + Water ${recipe.sideInputs.map((s) => s.rate).join('+')}/s → its real sugar / amino / lipid / fibre content (1 unit in = 1 unit out)${recipe.enzyme ? ` · with Enzyme ${recipe.enzyme.rate}/s: food ${recipe.enzyme.boostedRate}/s` : ''}`;
    case 'colony': {
      const by = (recipe.outputs ?? []).map((o) => ` + ${res(def.pools.find((p) => p.id === o.pool)?.resource ?? 'config')} ${o.rate}/s`).join('');
      return `${recipe.inputs.map((i) => `${res(def.pools.find((p) => p.id === i.pool)?.resource ?? 'config')} ${i.rate}/s`).join(' + ')} → ❀ Biomass ${recipe.biomass}/s${by} once vitality ≥ 45`;
    }
    case 'sink':
      return `Absorbs ${Object.entries(recipe.rates).map(([r, v]) => `${RESOURCES[r as ResourceId].label} ${v}/s`).join(', ')}`;
    case 'vent':
      return `Vents ${RESOURCES.gas.icon} Gas up to ${recipe.rate}/s into its bubble pool (safe, tracked); relieves ${ENVIRONMENT.pressurePassiveRelief} pressure/s while its outlet is clear`;
  }
}

export function portsText(def: MachineDef): string {
  return def.ports.map((p) => `${p.direction === 'in' ? '→' : '←'} ${p.label}: ${res(p.resource)} (${p.maxRate}/s)`).join(' · ');
}

export class Catalogue {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly filter: HTMLInputElement;

  constructor(parent: HTMLElement, private readonly cb: CatalogueCallbacks) {
    this.filter = el('input', { type: 'search', placeholder: 'Filter…', id: 'cat-filter', 'aria-label': 'Filter catalogue' });
    this.filter.addEventListener('input', () => this.render(this.lastStage, this.lastBiomass));
    this.list = el('div', { class: 'cat-list' });
    this.root = el(
      'section',
      { class: 'side-panel catalogue', id: 'catalogue', 'aria-label': 'Build catalogue' },
      el('header', { class: 'side-head' }, el('h2', {}, 'Grow'), this.filter, button('Close (B)', () => this.cb.onClose(), { id: 'btn-cat-close' })),
      el('p', { class: 'fineprint' }, 'Structures germinate over a few seconds. Cancel or demolish refunds the full Biomass cost. Assign a structure to a quick slot with the number buttons.'),
      this.list,
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  private lastStage = 1;
  private lastBiomass = 0;

  open(stage: number, biomass: number): void {
    this.root.hidden = false;
    this.render(stage, biomass);
    this.root.querySelector<HTMLElement>('.cat-build:not([disabled])')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  render(stage: number, biomass: number): void {
    this.lastStage = stage;
    this.lastBiomass = biomass;
    const q = this.filter.value.trim().toLowerCase();
    this.list.replaceChildren();
    for (const cat of CATEGORIES) {
      const defs = Object.values(MACHINES).filter((d) => d.buildable && d.category === cat && (!q || d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)));
      if (!defs.length) continue;
      this.list.append(el('h3', { class: 'cat-cat' }, cat));
      for (const d of defs) {
        const locked = d.stage > stage;
        const afford = biomass >= d.cost;
        const build = button(locked ? `Unlocks at Stage ${d.stage}` : `Grow · ${d.cost} ❀`, () => this.cb.onBuild(d.id), { class: 'btn btn-primary cat-build', 'data-def': d.id });
        build.disabled = locked;
        const slots = el('span', { class: 'cat-slots' }, ...Array.from({ length: 8 }, (_, i) => button(String(i + 1), () => this.cb.onAssign(d.id, i), { class: 'btn btn-mini', title: `Assign to quick slot ${i + 1}` })));
        this.list.append(
          el(
            'article',
            { class: `cat-item${locked ? ' locked' : ''}` },
            el('div', { class: 'cat-row' }, el('strong', {}, d.name), el('span', { class: afford ? 'cost' : 'cost short' }, `${d.cost} ❀ · ${d.maturationSeconds}s to grow`)),
            el('p', {}, d.description),
            ...d.recipes.map((r) => el('p', { class: 'cat-recipe' }, recipeText(d, r))),
            el('p', { class: 'cat-ports' }, portsText(d)),
            d.colony ? el('p', { class: 'cat-ports' }, `Local suitability: ${Object.entries(SUITABILITY[d.colony.guild] ?? {}).map(([r, v]) => `${REGIONS[r as keyof typeof REGIONS]?.name ?? r} ${Math.round(v * 100)}%`).join(' · ')}`) : null,
            locked ? el('p', { class: 'cat-lock' }, `🔒 ${STAGE_UNLOCK_REASON[d.stage] ?? `Unlocks at Stage ${d.stage}`}`) : null,
            el('div', { class: 'cat-row' }, build, slots),
          ),
        );
      }
    }
  }
}
