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
import type { Blueprint } from '../sim/WorldState';
import { button, el } from './dom';

export interface CatalogueCallbacks {
  onBuild(defId: string): void;
  onStamp?(blueprintId: string): void;
  onRenameBlueprint?(blueprintId: string, name: string): void;
  onDeleteBlueprint?(blueprintId: string): void;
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
    case 'charge':
      return `While charging: ${recipe.inputs.map((i) => `${res(def.pools.find((p) => p.id === i.pool)?.resource ?? 'config')} ${i.rate}/s`).join(' + ')} → +${recipe.chargeRate} charge/s (full at ${recipe.maxCharge}); an order costs 100 charge`;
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

  private blueprints: readonly Blueprint[] = [];

  open(stage: number, biomass: number, blueprints: readonly Blueprint[] = []): void {
    this.root.hidden = false;
    this.blueprints = blueprints;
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
    // Blueprints (spec §10, Stage 3): stamp, rename, delete. Names are local to this save.
    if (stage >= 3) {
      this.list.append(el('h3', { class: 'cat-cat' }, 'Blueprints'));
      if (this.blueprints.length === 0) this.list.append(el('p', { class: 'fineprint', id: 'cat-blueprints-empty' }, 'None yet. Press V in the world, click up to 8 structures, then V again to save and stamp. Middle-click copies one structure’s settings and rotation.'));
      for (const b of this.blueprints) {
        const name = el('input', { type: 'text', value: b.name, maxlength: 32, 'aria-label': 'Blueprint name' });
        const cost = b.machines.reduce((t, m) => t + (MACHINES[m.defId]?.cost ?? 0), 0);
        this.list.append(
          el(
            'article',
            { class: 'cat-item', 'data-blueprint': b.id },
            el('div', { class: 'cat-row' }, name, el('span', { class: 'cost' }, `${b.machines.length} structures · ${b.links.length} links · from ${cost} ❀ + links`)),
            el('p', { class: 'cat-ports' }, b.machines.map((m) => MACHINES[m.defId]?.name ?? m.defId).join(' · ')),
            el(
              'div',
              { class: 'cat-row' },
              button('Stamp', () => this.cb.onStamp?.(b.id), { class: 'btn btn-primary cat-stamp' }),
              button('Rename', () => this.cb.onRenameBlueprint?.(b.id, name.value), { class: 'btn btn-mini' }),
              button('Delete', () => this.cb.onDeleteBlueprint?.(b.id), { class: 'btn btn-mini btn-danger' }),
            ),
          ),
        );
      }
    }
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
