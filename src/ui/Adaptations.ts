/**
 * Neural Adaptations menu (N, spec §6.4, §13.1): AP balance, every upgrade's benefit, cost and
 * stage prerequisite, a purchase confirmation step, and the one-time stage-6 reset/refund. Requests
 * commands only (validated by the simulation); never mutates state.
 */
import { ADAPTATIONS, ADAPTATION_RESET_STAGE } from '../data/upgrades';
import { purchaseProblem, resetProblem, resetRefund } from '../sim/Adaptations';
import type { WorldState } from '../sim/WorldState';
import { button, el } from './dom';

export interface AdaptationsCallbacks {
  onPurchase(id: string): void;
  onReset(): void;
  onClose(): void;
}

export class AdaptationsPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  /** Adaptation awaiting confirmation (two-step purchase), or 'reset'. */
  confirming: string | null = null;

  constructor(parent: HTMLElement, private readonly cb: AdaptationsCallbacks) {
    this.body = el('div', { class: 'adapt-body' });
    this.root = el(
      'section',
      { class: 'side-panel adaptations', id: 'adaptations', 'aria-label': 'Neural Adaptations' },
      el('header', { class: 'side-head' }, el('h2', {}, 'Neural Adaptations'), button('Close (N)', () => this.cb.onClose(), { id: 'btn-adapt-close' })),
      this.body,
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(s: Readonly<WorldState>): void {
    this.confirming = null;
    this.root.hidden = false;
    this.render(s);
    this.root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
    this.confirming = null;
  }

  render(s: Readonly<WorldState>): void {
    const parts: HTMLElement[] = [];
    parts.push(el('p', { class: 'adapt-ap', id: 'adapt-ap' }, `★ ${s.adaptationPoints} Adaptation Point${s.adaptationPoints === 1 ? '' : 's'}`));
    parts.push(el('p', { class: 'fineprint' }, 'The nervous system can adapt how your structures grow and behave. Adaptations are optional and permanent in this save; none is needed to finish the campaign. AP come from stage milestones (3), each new viable guild (1) and the first success of each host event (1).'));
    const list = el('ul', { class: 'adapt-list', id: 'adapt-list' });
    for (const a of ADAPTATIONS) {
      const owned = s.adaptations.includes(a.id);
      const why = owned ? null : purchaseProblem(s as WorldState, a.id);
      const locked = !owned && s.stage < a.stage;
      const row = el('li', { class: `adapt-row${owned ? ' owned' : locked ? ' locked' : ''}`, 'data-adaptation': a.id });
      row.append(
        el('div', { class: 'adapt-head' }, el('strong', {}, `${owned ? '✓ ' : locked ? '🔒 ' : ''}${a.name}`), el('span', { class: 'adapt-cost' }, `${a.cost} AP`)),
        el('p', {}, a.effect),
        el('p', { class: 'fineprint' }, owned ? 'Adapted.' : locked ? `Needs Stage ${a.stage} — follows the ${a.relates}.` : `Prerequisite met (${a.relates}).`),
      );
      if (!owned) {
        if (this.confirming === a.id) {
          row.append(
            el(
              'div',
              { class: 'menu-row' },
              button(`Confirm: spend ${a.cost} AP on ${a.name}`, () => {
                this.confirming = null;
                this.cb.onPurchase(a.id);
              }, { class: 'btn btn-primary', id: `btn-adapt-confirm-${a.id}` }),
              button('Cancel', () => {
                this.confirming = null;
                this.render(s);
              }, { class: 'btn' }),
            ),
          );
        } else {
          const b = button(why ? 'Unavailable' : 'Adapt…', () => {
            if (why) return;
            this.confirming = a.id;
            this.render(s);
          }, { class: 'btn btn-mini', id: `btn-adapt-${a.id}`, title: why ?? `Spend ${a.cost} AP` });
          if (why) {
            b.setAttribute('aria-disabled', 'true');
            row.append(el('p', { class: 'fineprint warn' }, why));
          }
          row.append(b);
        }
      }
      list.append(row);
    }
    parts.push(list);
    // One-time reset/refund before the finale (spec §6.4).
    const rp = resetProblem(s as WorldState);
    const refund = resetRefund(s as WorldState);
    const reset = el('div', { class: 'adapt-reset', id: 'adapt-reset' });
    reset.append(el('h3', {}, 'Rethink (one-time reset)'));
    reset.append(el('p', { class: 'fineprint' }, `Once, from Stage ${ADAPTATION_RESET_STAGE} (before the final test), you can undo every adaptation and get all ${refund} AP back to try a different combination. ${s.progress.apResetUsed ? 'Already used.' : ''}`));
    if (this.confirming === 'reset') {
      reset.append(el('div', { class: 'menu-row' }, button(`Confirm: reset all and refund ${refund} AP (only once)`, () => {
        this.confirming = null;
        this.cb.onReset();
      }, { class: 'btn btn-danger', id: 'btn-adapt-reset-confirm' }), button('Cancel', () => {
        this.confirming = null;
        this.render(s);
      }, { class: 'btn' })));
    } else {
      const b = button(rp ? 'Not available' : `Reset and refund ${refund} AP…`, () => {
        if (rp) return;
        this.confirming = 'reset';
        this.render(s);
      }, { class: 'btn', id: 'btn-adapt-reset', title: rp ?? '' });
      if (rp) b.setAttribute('aria-disabled', 'true');
      reset.append(b);
      if (rp) reset.append(el('p', { class: 'fineprint' }, rp));
    }
    parts.push(reset);
    this.body.replaceChildren(...parts);
  }
}
