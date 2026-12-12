/**
 * Final-test neural console (spec §8.3 "Before finale … show checklist and player-triggered start",
 * §11.1, §13.1 "Final readiness, final test timeline"). Opened with E at the console in the Waste
 * Outlet. Begin is a command (StartFinale) validated by the simulation; the panel only asks.
 */
import { FINALE, FINALE_PHASES } from '../data/finale';
import { DIRECTOR_LINES } from '../data/dialogue';
import { finaleReadinessRows, finaleStartProblem } from '../sim/Finale';
import type { WorldState } from '../sim/WorldState';
import { button, el } from './dom';

export interface FinaleConsoleCallbacks {
  onBegin(): void;
  onClose(): void;
}

export class FinaleConsole {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private confirming = false;

  constructor(parent: HTMLElement, private readonly cb: FinaleConsoleCallbacks) {
    this.body = el('div', { class: 'log-body' });
    this.root = el(
      'section',
      { class: 'side-panel finale-console', id: 'finale-console', 'aria-label': 'Final test console' },
      el('header', { class: 'side-head' }, el('h2', {}, 'Neural console'), button('Close (E)', () => this.cb.onClose(), { id: 'btn-console-close' })),
      this.body,
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(state: Readonly<WorldState>): void {
    this.confirming = false;
    this.root.hidden = false;
    this.render(state);
    this.root.querySelector<HTMLElement>('#btn-finale-begin:not([disabled]), button')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
    this.confirming = false;
  }

  render(s: Readonly<WorldState>): void {
    const parts: HTMLElement[] = [];
    parts.push(el('p', { class: 'console-line' }, `“${DIRECTOR_LINES.beforeFinale!.text}”`));
    parts.push(el('h3', {}, 'Readiness (the Stage 5 conditions, again)'));
    const list = el('ul', { class: 'readiness', id: 'console-readiness' });
    for (const r of finaleReadinessRows(s as WorldState)) list.append(el('li', { class: r.ok ? 'ok' : 'warn' }, `${r.ok ? '✓' : '✗'} ${r.label}: ${r.value}`));
    parts.push(list);
    parts.push(el('h3', {}, 'The six minutes'));
    const tl = el('ol', { class: 'finale-table' });
    for (const p of FINALE_PHASES) {
      const mods: string[] = [];
      if (p.foodRate > 0) mods.push(`+${p.foodRate} food/s per site (mixed)`);
      if (p.waterRate > 0) mods.push(`+${p.waterRate} water/s`);
      if (p.waterBoost) mods.push(`+${p.waterBoost.rate} water/s per site for ${p.waterBoost.seconds} s`);
      if (p.quietFood !== 1) mods.push(`food ×${p.quietFood}`);
      if (p.quietWater !== 1) mods.push(`water ×${p.quietWater}`);
      if (p.hydration !== 0) mods.push(`hydration ${p.hydration}/s`);
      if (p.demand !== 1) mods.push(`demand ×${p.demand}`);
      if (p.pathogenGrowth !== 1) mods.push(`pathogen growth ×${p.pathogenGrowth}`);
      if (p.id === 'normal') mods.push('all temporary stress ends');
      tl.append(el('li', {}, el('strong', {}, `${fmt(p.from)}–${fmt(p.to)} ${p.name}`), ` — ${mods.join(', ')}`));
    }
    parts.push(tl);
    parts.push(
      el(
        'p',
        { class: 'fineprint' },
        `At 6:00 the last ${FINALE.windowSeconds} s are judged: average global recovery ≥ ${FINALE.minGlobalRecovery}, a viable fed colony of each of the three guilds, every region’s pathogen load ≤ ${FINALE.maxPathogen} and no region below recovery ${FINALE.minRegionRecovery}. A ${FINALE.forecastSeconds} s forecast comes first. Building, inspecting and immune support stay available; the host’s ordinary events pause. A checkpoint is kept: if it goes wrong you can retry from here exactly, or go back to building. No secret debuffs.`,
      ),
    );
    const last = s.finale.result;
    if (last) parts.push(el('p', { class: last.success ? 'ok' : 'warn' }, `Last attempt (#${last.attempt}): ${last.success ? 'passed' : 'failed'} — ${last.weakest}.`));
    const why = finaleStartProblem(s);
    const begin = button(this.confirming ? 'Confirm: begin the final test' : 'Begin the final test', () => {
      if (!this.confirming) {
        this.confirming = true;
        this.render(s);
        this.root.querySelector<HTMLElement>('#btn-finale-begin')?.focus({ preventScroll: true });
        return;
      }
      this.confirming = false;
      this.cb.onBegin();
    }, { id: 'btn-finale-begin', class: 'btn btn-primary' });
    if (why) begin.setAttribute('disabled', '');
    parts.push(el('div', { class: 'menu-row' }, begin));
    parts.push(el('p', { class: why ? 'warn' : 'fineprint', id: 'console-status' }, why ?? (this.confirming ? 'The pre-test checkpoint is saved the moment you confirm.' : 'Ready when you are.')));
    this.body.replaceChildren(...parts);
  }
}

function fmt(t: number): string {
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
