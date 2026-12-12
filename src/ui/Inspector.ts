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
import { REGIONS } from '../data/regions';
import { IMMUNITY, PATHOGENS } from '../data/balance';
import { previewOrder } from '../sim/Immunity';
import { defenceOn } from '../sim/Pathogens';

export const PATCH_KIND_NAME: Record<string, string> = { opportunist: 'Opportunist blob', filament: 'Invasive filaments', biofilm: 'Resilient biofilm island' };
import { statusClass, statusSentence } from './StatusText';
import { REGULATOR_PRESETS, presetById } from '../data/automation';
import { FORECAST_TIERS, TIER_LABEL, regulatorPreview, type RuleInput } from '../sim/Automation';
import { poolDef } from '../sim/Pools';
import type { RuleTier } from '../sim/types';
import { button, el } from './dom';

const GUILD_NAME: Record<string, string> = { generalist: 'Generalist', fibre: 'Fibre', protein: 'Protein', defensive: 'Defensive' };

export interface InspectorCallbacks {
  onRemoveLink(id: string): void;
  onSetResource(id: string, resource: ResourceId | null): void;
  onSetReserve(id: string, reserve: number): void;
  onSetSplit(id: string, ratio?: number, overflow?: boolean): void;
  /** Valve / vent configuration (open, rate cap, priority, threshold mode). */
  onSetValve?(id: string, patch: { open?: boolean; rateCap?: number; priority?: 'normal' | 'high'; mode?: 'manual' | 'above' | 'below'; threshold?: number }): void;
  onCancelStamp?(stamp: string): void;
  /** Priority fill threshold of a vault (or a vacuole with Symbiotic reserve). */
  onSetFill?(id: string, fillBelow: number): void;
  /** Regulator programme (spec §10): add/replace a rule, remove a rule, resume a valve. */
  onSetRule?(regId: string, rule: RuleInput, ruleId?: string): void;
  onRemoveRule?(regId: string, ruleId: string): void;
  onResumeValve?(valveId: string): void;
  /** Immune beacon: send an order at a patch (validated by the sim before any charge is debited). */
  onSendOrder?(beaconId: string, patchId: string): void;
  /** Immune beacon: pick the target on the map instead. */
  onPickOnMap?(beaconId: string): void;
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

  /** Public alias of the callbacks for the beacon section helper. */
  get cbRef(): InspectorCallbacks {
    return this.cb;
  }
  declare beaconSection: (s: Readonly<WorldState>, id: string) => HTMLElement[];
  declare regulatorSection: (s: Readonly<WorldState>, id: string) => HTMLElement[];
  /** Draft of the rule form (kept across re-renders while the inspector stays on one regulator). */
  draft: { regId: string; preset: string; watch: string; valve: string; threshold: number; compare: 'below' | 'above'; action: 'open' | 'close' | 'rate'; rate: number; tier: RuleTier; name: string } | null = null;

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
      const cap = p.capacity * (m.capScale ?? 1);
      const fill = el('span', { class: 'bar-fill', style: `width:${Math.round((amt / cap) * 100)}%;background:${r ? RESOURCES[r].color : '#888'}` });
      const extra = m.food[p.id] && amt > 0 ? ` (sugar ${m.food[p.id]!.sugar.toFixed(1)} · amino ${m.food[p.id]!.amino.toFixed(1)} · lipid ${m.food[p.id]!.lipid.toFixed(1)} · fibre ${m.food[p.id]!.fibre.toFixed(1)})` : '';
      bars.append(el('div', { class: 'insp-pool' }, el('span', { class: 'insp-pool-label' }, label), el('span', { class: 'bar' }, fill), el('span', { class: 'insp-pool-val' }, `${amt.toFixed(1)} / ${Math.round(cap)}${extra}`)));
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
      ll.append(el('li', {}, `${dir} ${otherName} · ${RESOURCES[l.resource].icon} ${RESOURCES[l.resource].label} · ${l.flow.toFixed(2)}/s of ${l.maxRate}/s${l.reinforced ? ' (reinforced)' : ''} · ${l.length.toFixed(1)} m `, rm));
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
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Reserve'), el('span', { class: 'range' }, input, out), el('small', {}, def.reserveOut ? 'Emergency reserve: kept back from Out; Emergency out can still draw it.' : 'Units kept back from the output link for later (e.g. after a meal).')));
      const fillOk = def.fill === 'always' || (def.fill === 'adaptation' && s.adaptations.includes('symbioticReserve'));
      if (fillOk) {
        const fi = el('input', { type: 'range', min: 0, max: def.reserve.max, step: 1, value: m.settings.fillBelow, id: 'insp-fill' });
        const fo = el('output', {}, m.settings.fillBelow > 0 ? String(m.settings.fillBelow) : 'off');
        fi.addEventListener('input', () => (fo.textContent = Number(fi.value) > 0 ? fi.value : 'off'));
        fi.addEventListener('change', () => this.cb.onSetFill?.(m.id, Number(fi.value)));
        parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Priority fill'), el('span', { class: 'range' }, fi, fo), el('small', {}, 'While it holds less than this, its input is fed before anything else on the same source.')));
      }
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
    if (def.sealable) {
      const box = el('input', { type: 'checkbox', id: 'insp-vent-open' });
      box.checked = m.settings.open;
      box.addEventListener('change', () => this.cb.onSetValve?.(m.id, { open: box.checked }));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Outlet open'), box, el('small', {}, 'Unticked = sealed: no gas is vented and the region loses the vent’s passive relief (0.15 pressure/s).')));
    }
    if (def.valve && m.control) {
      const ctl = m.control;
      const reg = s.machines[ctl.by];
      const regName = reg ? `${MACHINES[reg.defId]!.name} ${reg.id}` : ctl.by;
      parts.push(el('p', { class: 'insp-control', id: 'insp-control' }, ctl.override ? `⚡ Manual override — ${regName} is waiting. ` : `⚡ Controlled by ${regName}: ${ctl.open ? (ctl.rate !== null ? `open, limited to ${ctl.rate.toFixed(1)}/s` : 'open') : 'closed'}. `, el('small', {}, ctl.reason)));
      if (ctl.override) parts.push(button('Resume regulator control', () => this.cb.onResumeValve?.(m.id), { class: 'btn', id: 'btn-insp-resume' }));
      else parts.push(el('p', { class: 'fineprint' }, 'Changing Open, Rate cap or Mode below takes it over by hand (manual override) until you resume.'));
    }
    if (def.regulator && m.regulator) parts.push(...this.regulatorSection(s, m.id));
    if (def.valve) {
      const v = def.valve;
      const open = el('input', { type: 'checkbox', id: 'insp-valve-open' });
      open.checked = m.settings.open;
      open.addEventListener('change', () => this.cb.onSetValve?.(m.id, { open: open.checked }));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Open'), open, el('small', {}, 'Manual open/close. Closed pinches both ways: nothing enters or leaves.')));
      const cap = el('input', { type: 'range', min: 0, max: v.maxRate, step: 0.1, value: m.settings.rateCap, id: 'insp-valve-cap' });
      const capOut = el('output', {}, `${m.settings.rateCap.toFixed(1)}/s`);
      cap.addEventListener('input', () => (capOut.textContent = `${Number(cap.value).toFixed(1)}/s`));
      cap.addEventListener('change', () => this.cb.onSetValve?.(m.id, { rateCap: Number(cap.value) }));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Rate cap'), el('span', { class: 'range' }, cap, capOut), el('small', {}, `Most it passes per second (0–${v.maxRate}).`)));
      const pri = el('select', { id: 'insp-valve-priority', 'aria-label': 'Priority' });
      for (const [val, label] of [['normal', 'Normal'], ['high', 'High — served first on a shared source']] as const) {
        const o = el('option', { value: val }, label);
        if (m.settings.priority === val) o.selected = true;
        pri.append(o);
      }
      pri.addEventListener('change', () => this.cb.onSetValve?.(m.id, { priority: pri.value as 'normal' | 'high' }));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Priority'), pri));
      const mode = el('select', { id: 'insp-valve-mode', 'aria-label': 'Mode' });
      for (const [val, label] of [['manual', 'Manual'], ['above', 'Open while source ≥ threshold'], ['below', 'Open while source ≤ threshold']] as const) {
        const o = el('option', { value: val }, label);
        if (m.settings.mode === val) o.selected = true;
        mode.append(o);
      }
      mode.addEventListener('change', () => this.cb.onSetValve?.(m.id, { mode: mode.value as 'manual' | 'above' | 'below' }));
      const th = el('input', { type: 'range', min: 0, max: 40, step: 1, value: m.settings.threshold, id: 'insp-valve-threshold' });
      const thOut = el('output', {}, String(m.settings.threshold));
      th.addEventListener('input', () => (thOut.textContent = th.value));
      th.addEventListener('change', () => this.cb.onSetValve?.(m.id, { threshold: Number(th.value) }));
      parts.push(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Mode'), mode), el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Threshold'), el('span', { class: 'range' }, th, thOut), el('small', {}, 'Watches the buffer that feeds the valve (1-unit hysteresis), e.g. divert gas to a vent above 6.')));
    }
    if (def.beacon && m.beacon) parts.push(...this.beaconSection(s, m.id));
    if (m.colony?.guild === 'defensive') {
      const near = s.patches.filter((p) => p.region === m.region && Math.hypot(p.position[0] - m.position[0], p.position[2] - m.position[2]) <= PATHOGENS.defenceRadius);
      parts.push(el('p', { id: 'insp-defence' }, near.length ? `Within ${PATHOGENS.defenceRadius} m: ${near.map((p) => `${PATCH_KIND_NAME[p.kind]} ${Math.round(p.strength)} (−${defenceOn(s, p).rate.toFixed(2)}/s from all colonies)`).join(' · ')}${m.colony.feed < 0.5 ? ' — not suppressing: needs ≥ 50 % feed' : ''}` : `No pathogen patch within ${PATHOGENS.defenceRadius} m of this colony’s root.`));
    }
    // Actions.
    const actions = el('div', { class: 'menu-row' });
    if (m.stamp && !m.fixed) {
      const stamp = m.stamp;
      const n = Object.values(s.machines).filter((x) => x.stamp === stamp).length;
      actions.append(button(`Cancel whole stamp (${n} structures, full refund)`, () => this.cb.onCancelStamp?.(stamp), { class: 'btn', id: 'btn-insp-cancel-stamp' }));
    }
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

/** Charge, cooldown, live orders and the target list with ETA and expected reduction. */
Inspector.prototype.beaconSection = function (this: Inspector, s: Readonly<WorldState>, id: string): HTMLElement[] {
  const m = s.machines[id]!;
  const b = m.beacon!;
  const out: HTMLElement[] = [];
  const dots = el('span', { class: 'beacon-charge', 'aria-hidden': 'true' }, ...[0, 1, 2].map((k) => el('i', { class: b.charge >= (k + 1) * 33.33 - 0.01 ? 'lit' : '' })));
  out.push(el('p', { id: 'insp-beacon-charge' }, dots, ` Charge ${Math.floor(b.charge)}% ${b.charge >= IMMUNITY.orderCost - 1e-9 ? '(ready)' : '— feed Enzyme + Sugar'}${b.cooldown > 0 ? ` · cooling down ${Math.ceil(b.cooldown)} s` : ''}`));
  const live = s.immune.orders.filter((o) => o.beacon === id);
  for (const o of live) out.push(el('p', { class: 'fineprint' }, `Order in the ${REGIONS[o.region].name}: ${o.phase === 'travel' ? `cells arriving in ${Math.max(0, o.eta - o.t).toFixed(1)} s` : o.phase === 'suppress' ? `surrounding the patch (−${o.removed.toFixed(0)} so far)` : 'retracting'}`));
  const patches = s.patches.filter((p) => s.regions[p.region].unlocked).slice().sort((a, c) => (a.region === m.region ? 0 : 1) - (c.region === m.region ? 0 : 1) || c.strength - a.strength);
  const list = el('ul', { class: 'insp-targets', id: 'insp-targets' });
  for (const p of patches.slice(0, 10)) {
    const pv = previewOrder(s as WorldState, id, p.id);
    const btn = button(pv.ok ? 'Send immune support' : 'Unavailable', () => this.cbRef.onSendOrder?.(id, p.id), { class: 'btn btn-mini', 'data-patch': p.id, title: pv.reason });
    if (!pv.ok) btn.setAttribute('aria-disabled', 'true');
    list.append(el('li', {}, el('span', {}, `✹ ${PATCH_KIND_NAME[p.kind]} · ${REGIONS[p.region].name} · strength ${Math.round(p.strength)}${p.coated > 0 ? ' · mucus-coated' : ''} — ${pv.ok ? pv.reason : pv.reason}`), btn));
  }
  if (!patches.length) list.append(el('li', {}, 'No pathogen patches in the open regions.'));
  out.push(el('h3', {}, 'Mark a patch for immune support'), list);
  out.push(button('Choose on the map (M)', () => this.cbRef.onPickOnMap?.(id), { class: 'btn', id: 'btn-insp-pick-map' }));
  out.push(el('p', { class: 'fineprint' }, `An order costs ${IMMUNITY.orderCost} charge: 3 white blood cells, −${IMMUNITY.suppressRate}/s for up to ${IMMUNITY.suppressSeconds} s. Cooldown ${IMMUNITY.cooldown} s; one order per region, ${IMMUNITY.globalCap} at once. Patches grow back unless the barrier heals.`));
  return out;
};

/** Regulator programme: preview of each rule's evaluation, rule list and a preset-driven rule form. */
Inspector.prototype.regulatorSection = function (this: Inspector, s: Readonly<WorldState>, id: string): HTMLElement[] {
  const m = s.machines[id]!;
  const rdef = MACHINES[m.defId]!.regulator!;
  const rs = m.regulator!;
  const out: HTMLElement[] = [];
  out.push(el('h3', {}, 'Programme'));
  const prev = el('ul', { class: 'log-list', id: 'insp-reg-preview' });
  for (const line of regulatorPreview(s as WorldState, id)) prev.append(el('li', {}, line));
  out.push(prev);
  const rules = el('ul', { class: 'insp-links', id: 'insp-rules' });
  for (const r of rs.rules) {
    rules.append(el('li', { 'data-rule': r.id }, `${r.tier !== 'normal' ? `[${TIER_LABEL[r.tier]}] ` : ''}${r.name} · ${r.compare} ${r.threshold} (±${r.hysteresis}) → ${r.action === 'rate' ? `rate ${r.rate.toFixed(1)}/s` : r.action} ${r.valve} `, button('Remove', () => this.cbRef.onRemoveRule?.(id, r.id), { class: 'btn btn-mini' })));
  }
  if (rs.rules.length) out.push(rules);
  // Buffers and valves in this region the rule can use.
  const buffers: { key: string; label: string }[] = [];
  const valves: { id: string; label: string }[] = [];
  for (const x of Object.values(s.machines)) {
    if (x.region !== m.region) continue;
    const xd = MACHINES[x.defId]!;
    if (xd.valve) {
      const owner = Object.values(s.machines).find((r) => r.id !== id && r.regulator?.rules.some((q) => q.valve === x.id));
      if (!owner) valves.push({ id: x.id, label: `${xd.name} ${x.id}${x.settings.resource ? ` (${RESOURCES[x.settings.resource].label})` : ''}` });
    }
    for (const p of xd.pools) {
      const r = poolResource(x, poolDef(xd, p.id));
      if (!r) continue;
      buffers.push({ key: `${x.id}|${p.id}`, label: `${xd.name} ${x.id} · ${RESOURCES[r].label} (${(x.buffers[p.id] ?? 0).toFixed(0)})` });
    }
  }
  const storageFirst = (a: { key: string }) => (MACHINES[s.machines[a.key.split('|')[0]!]!.defId]!.storage ? 0 : 1);
  buffers.sort((a, b) => storageFirst(a) - storageFirst(b));
  const presets = REGULATOR_PRESETS.filter((p) => rdef.adaptive || !p.adaptiveOnly);
  if (!this.draft || this.draft.regId !== id) {
    const p0 = presets[0]!;
    this.draft = { regId: id, preset: p0.id, watch: buffers[0]?.key ?? '', valve: valves[0]?.id ?? '', threshold: p0.rules[0]!.threshold, compare: p0.rules[0]!.compare, action: p0.rules[0]!.action, rate: p0.rules[0]!.rate ?? 1, tier: p0.rules[0]!.tier, name: p0.rules[0]!.name };
  }
  const d = this.draft;
  const form = el('div', { class: 'insp-rule-form', id: 'insp-rule-form' });
  form.append(el('h3', {}, rs.rules.length ? 'Add a rule' : 'Teach a valve: pick a preset'));
  const sel = (idAttr: string, label: string, opts: { value: string; label: string }[], value: string, onChange: (v: string) => void, hint?: string) => {
    const x = el('select', { id: idAttr, 'aria-label': label });
    for (const o of opts) {
      const op = el('option', { value: o.value }, o.label);
      if (o.value === value) op.selected = true;
      x.append(op);
    }
    x.addEventListener('change', () => onChange(x.value));
    return el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, label), x, ...(hint ? [el('small', {}, hint)] : []));
  };
  const preset = presetById(d.preset);
  form.append(sel('insp-rule-preset', 'Preset', presets.map((p) => ({ value: p.id, label: p.name })), d.preset, (v) => {
    const p = presetById(v)!;
    const r0 = p.rules[0]!;
    Object.assign(d, { preset: v, threshold: r0.threshold, compare: r0.compare, action: r0.action, rate: r0.rate ?? 1, tier: r0.tier, name: r0.name });
    this.render(s);
  }, preset?.description));
  form.append(sel('insp-rule-watch', 'Watch', buffers.map((b) => ({ value: b.key, label: b.label })), d.watch, (v) => (d.watch = v), preset ? `Usually ${preset.watchHint}.` : undefined));
  form.append(sel('insp-rule-valve', 'Valve', valves.map((v) => ({ value: v.id, label: v.label })), d.valve, (v) => (d.valve = v), valves.length ? (preset ? `Usually ${preset.valveHint}.` : undefined) : 'Grow a routing valve in this region first.'));
  form.append(sel('insp-rule-compare', 'When', [{ value: 'above', label: 'above' }, { value: 'below', label: 'below' }], d.compare, (v) => (d.compare = v as 'above' | 'below')));
  const th = el('input', { type: 'number', min: 0, max: 200, step: 1, value: d.threshold, id: 'insp-rule-threshold' });
  th.addEventListener('change', () => (d.threshold = Number(th.value)));
  form.append(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Threshold'), th, el('small', {}, `Hysteresis ${5} units: it lets go only ${5} past the threshold.`)));
  form.append(sel('insp-rule-action', 'Then', [{ value: 'open', label: 'open the valve' }, { value: 'close', label: 'close the valve' }, { value: 'rate', label: 'set its rate' }], d.action, (v) => {
    d.action = v as 'open' | 'close' | 'rate';
    this.render(s);
  }, 'Otherwise it does the opposite (a set rate returns to the valve’s own cap).'));
  if (d.action === 'rate') {
    const rt = el('input', { type: 'number', min: 0, max: 2, step: 0.1, value: d.rate, id: 'insp-rule-rate' });
    rt.addEventListener('change', () => (d.rate = Number(rt.value)));
    form.append(el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, 'Rate /s'), rt));
  }
  if (rdef.adaptive) {
    const tiers: RuleTier[] = ['normal', 'emergency', ...FORECAST_TIERS];
    form.append(sel('insp-rule-tier', 'Preset slot', tiers.map((t) => ({ value: t, label: TIER_LABEL[t] })), d.tier, (v) => (d.tier = v as RuleTier), 'Precedence: manual override > emergency > forecast > normal.'));
  }
  const addRule = (tier: RuleTier, name: string, compare: 'below' | 'above', threshold: number, action: 'open' | 'close' | 'rate', rate: number) => {
    const [machine, pool] = d.watch.split('|');
    if (!machine || !pool || !d.valve) return;
    this.cbRef.onSetRule?.(id, { name, watch: { machine, pool }, valve: d.valve, compare, threshold, action, rate, tier });
  };
  form.append(
    el(
      'div',
      { class: 'menu-row' },
      button('Add rule', () => addRule(d.tier, d.name, d.compare, d.threshold, d.action, d.rate), { class: 'btn btn-primary', id: 'btn-insp-add-rule' }),
      ...(preset && preset.rules.length > 1 ? [button(`Add whole preset (${preset.rules.length} rules)`, () => {
        for (const r of preset.rules) addRule(r.tier, r.name, r.compare, r.threshold, r.action, r.rate ?? 1);
      }, { class: 'btn' })] : []),
    ),
  );
  form.append(el('p', { class: 'fineprint' }, `Signals only — a regulator never moves or makes resources. Same region only, up to ${rdef.maxValves} valves, one regulator per valve. Checked once a second; a valve changes at most every 3 s. Tab shows the dotted neural lines.`));
  out.push(form);
  return out;
};

/** One-line compact summary for the pinned inspector. */
export function compactSummary(s: Readonly<WorldState>, id: string): string | null {
  const m = s.machines[id];
  if (!m) return null;
  const def = MACHINES[m.defId]!;
  const pools = def.pools.map((p) => {
    const r = poolResource(m, p);
    return `${r ? RESOURCES[r].icon : '·'}${(m.buffers[p.id] ?? 0).toFixed(0)}/${Math.round(p.capacity * (m.capScale ?? 1))}`;
  });
  const col = m.colony ? ` · vit ${m.colony.vitality.toFixed(0)} pop ${m.colony.population.toFixed(0)}` : '';
  return `📌 ${def.name}: ${statusSentence(m)}${col}\n${pools.join('  ')}`;
}
