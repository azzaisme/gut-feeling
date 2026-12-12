/**
 * Neural log (J, spec §13.1): current and previous forecasts, objective history, actionable
 * warnings, tutorial reminders, recent director lines and lore snippets unlocked by progress.
 * Read-only view of canonical state.
 */
import { EVENTS } from '../data/events';
import { STAGE_GATES, conditionTarget } from '../data/objectives';
import { REGIONS } from '../data/regions';
import { conditionValue, currentGuideStep, gateFor, guideStepDef } from '../sim/Progression';
import { statusSentence } from './StatusText';
import { MACHINES } from '../data/machines';
import { LORE } from '../data/lore';
import { GUIDE_STEPS } from '../data/objectives';
import { finaleReadiness } from '../sim/Progression';
import type { WorldState } from '../sim/WorldState';
import { button, el } from './dom';

export interface NeuralLogCallbacks {
  onClose(): void;
}

function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class NeuralLog {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;

  constructor(parent: HTMLElement, private readonly cb: NeuralLogCallbacks) {
    this.body = el('div', { class: 'log-body' });
    this.root = el(
      'section',
      { class: 'side-panel neural-log', id: 'neural-log', 'aria-label': 'Neural log' },
      el('header', { class: 'side-head' }, el('h2', {}, 'Neural log'), button('Close (J)', () => this.cb.onClose(), { id: 'btn-log-close' })),
      this.body,
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(state: Readonly<WorldState>): void {
    this.root.hidden = false;
    this.render(state);
    this.root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }

  render(s: Readonly<WorldState>): void {
    const parts: HTMLElement[] = [];
    // Forecast: the running event, or when the scheduler expects the next one.
    parts.push(el('h3', {}, 'Host forecast'));
    const ev = s.host.event;
    if (ev) {
      const def = EVENTS[ev.id];
      const phase = ev.phase === 'forecast' ? `arrives in ${clock(ev.remaining)}` : ev.phase === 'active' ? `active · ${clock(ev.remaining)} left` : `recovering · ${clock(ev.remaining)}`;
      parts.push(el('p', { id: 'log-forecast' }, `${def?.name ?? ev.id}: ${phase}. ${def?.description ?? ''}`));
    } else if (s.host.scheduler.nextAt !== null) {
      parts.push(el('p', { id: 'log-forecast' }, `Quiet. The next host event is expected in about ${clock(s.host.scheduler.nextAt - s.time)}.`));
    } else {
      parts.push(el('p', { id: 'log-forecast' }, s.host.quiet ? 'Quiet supply: a steady trickle of food and water at every collector site.' : 'The host has not eaten yet.'));
    }
    if (s.host.results.length) {
      const ul = el('ul', { class: 'log-list', id: 'log-results' });
      for (const r of [...s.host.results].reverse().slice(0, 8)) ul.append(el('li', { class: r.success ? 'ok' : 'warn' }, `${clock(r.time)} ${r.success ? '✓' : '✗'} ${r.summary}`));
      parts.push(el('h4', {}, 'Previous events'), ul);
    }
    // Objectives.
    parts.push(el('h3', {}, 'Objectives'));
    const ol = el('ul', { class: 'log-list', id: 'log-objectives' });
    for (const g of STAGE_GATES) {
      const done = s.progress.gateTimes[`gate-${g.stage}`];
      if (done !== undefined) ol.append(el('li', { class: 'ok' }, `${clock(done)} ✓ ${g.title} — ${g.payoff}`));
    }
    const gate = gateFor(s.stage);
    if (gate) {
      const prog = gate.conditions.map((c) => `${c.label} ${conditionValue(s as WorldState, c).toFixed(0)}${'lt' in c ? ' ' : '/'}${conditionTarget(c)}`).join(' · ');
      const hold = gate.holdSeconds > 0 ? ` · held ${(s.progress.holds[`gate-${gate.stage}`] ?? 0).toFixed(0)}/${gate.holdSeconds} s` : '';
      ol.append(el('li', {}, `▸ ${gate.title}: ${gate.summary} (${prog}${hold})`));
    }
    const step = guideStepDef(currentGuideStep(s as WorldState));
    ol.append(el('li', {}, `Next: ${step.text}. ${step.hint}`));
    parts.push(ol);
    // Final-test readiness (Stage 6): the console's checklist, live.
    if (s.progress.openGates.includes('final-console')) {
      const rl = el('ul', { class: 'log-list', id: 'log-readiness' });
      for (const r of finaleReadiness(s as WorldState)) rl.append(el('li', { class: r.ok ? 'ok' : 'warn' }, `${r.ok ? '✓' : '✗'} ${r.label}: ${r.value.toFixed(0)} (${r.target})`));
      parts.push(el('h4', {}, 'Final-test readiness (console in the Waste Outlet)'), rl);
    }
    // Tutorial reminders: steps already passed, for players who skipped a hint.
    const idx = GUIDE_STEPS.findIndex((g) => g.id === step.id);
    const past = GUIDE_STEPS.slice(Math.max(0, idx - 4), idx);
    if (past.length) {
      const tl = el('ul', { class: 'log-list', id: 'log-reminders' });
      for (const g of past) tl.append(el('li', {}, `${g.text} — ${g.hint}`));
      parts.push(el('h4', {}, 'Tutorial reminders'), tl);
    }
    // Actionable warnings: what is stuck right now, by region (starvation first, then blocked).
    const warnings: string[] = [];
    for (const m of Object.values(s.machines)) {
      if (m.fixed || m.maturation < 1) continue;
      const code = m.status.code;
      if (code === 'blocked' || (code === 'waiting' && m.colony) || m.colony?.dormant) {
        warnings.push(`${REGIONS[m.region].name}: ${MACHINES[m.defId]?.name ?? m.defId} — ${statusSentence(m)}`);
      }
    }
    for (const r of Object.values(s.regions)) {
      if (!r.unlocked) continue;
      if (r.hydration < 45) warnings.push(`${REGIONS[r.id].name}: hydration ${Math.round(r.hydration)} — route more water to its colonies`);
    }
    parts.push(el('h3', {}, 'Warnings'));
    if (warnings.length) {
      const wl = el('ul', { class: 'log-list', id: 'log-warnings' });
      for (const w of warnings.slice(0, 10)) wl.append(el('li', { class: 'warn' }, w));
      parts.push(wl);
    } else parts.push(el('p', { class: 'fineprint', id: 'log-warnings' }, 'Nothing is stuck right now.'));
    // Director lines, newest first.
    parts.push(el('h3', {}, 'Neural signals'));
    const dl = el('ul', { class: 'log-list', id: 'log-signals' });
    for (const m of [...s.director.messages].reverse()) dl.append(el('li', {}, `${clock(m.time)} “${m.text}”`));
    parts.push(dl);
    // Lore snippets unlocked so far (fictional; not medical advice).
    const lore = el('div', { id: 'log-lore' });
    for (const l of LORE.filter((x) => x.stage <= s.stage)) lore.append(el('details', { class: 'log-lore' }, el('summary', {}, l.title), el('p', {}, l.text)));
    parts.push(el('h3', {}, 'Memories'), lore, el('p', { class: 'fineprint' }, 'A stylised fictional digestive ecosystem; not medical advice.'));
    this.body.replaceChildren(...parts);
  }
}
