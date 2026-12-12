/**
 * In-world HUD (spec §13.1, §8.3): crosshair, Biomass/AP with the labelled host emergency reserve,
 * current objective with real gate progress, host event forecast, a subtle regional recovery
 * indicator, neural-director captions, hotbar 1–8, aim prompt and command feedback. Text is
 * written only when it changes; the HUD refreshes at ~8 Hz, the prompt per frame (compare-first).
 */
import { ECONOMY } from '../data/balance';
import { EVENTS } from '../data/events';
import { MACHINES } from '../data/machines';
import { RESOURCES } from '../data/resources';
import { conditionValue, currentGuideStep, gateFor, guideStepDef } from '../sim/Progression';
import type { DirectorMessage, WorldState } from '../sim/WorldState';
import { el, setText } from './dom';

const CAPTION_SECONDS = 7;

function fmtTime(s: number): string {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function bar(): { root: HTMLElement; fill: HTMLElement; label: HTMLElement } {
  const fill = el('span', { class: 'bar-fill' });
  const label = el('span', { class: 'bar-label' });
  return { root: el('span', { class: 'bar' }, fill, label), fill, label };
}

export interface HotbarSlot {
  defId: string | null;
}

export class Hud {
  readonly root: HTMLElement;
  private readonly hint: HTMLElement;
  private hintHidden = false;
  private readonly biomass: HTMLElement;
  private readonly ap: HTMLElement;
  private readonly reserve: HTMLElement;
  private readonly objTitle: HTMLElement;
  private readonly objStep: HTMLElement;
  private readonly objHint: HTMLElement;
  private readonly objBars: { label: HTMLElement; fill: HTMLElement; text: HTMLElement }[] = [];
  private readonly forecast: HTMLElement;
  private readonly forecastText: HTMLElement;
  private readonly region: HTMLElement;
  private readonly regionBars: Record<string, ReturnType<typeof bar>> = {};
  private readonly caption: HTMLElement;
  private readonly captionText: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly promptSub: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly tool: HTMLElement;
  private readonly hotbar: HTMLElement;
  private readonly slots: HTMLElement[] = [];
  private readonly pinned: HTMLElement;
  private readonly result: HTMLElement;
  private captionQueue: DirectorMessage[] = [];
  private lastSeq = 0;
  private captionUntil = 0;
  private toastUntil = 0;
  private resultUntil = 0;
  private lastResults = 0;

  constructor(parent: HTMLElement) {
    this.hint = el('p', { class: 'hud-hint' }, 'WASD move · F link · B catalogue · 1–6 grow · E inspect · X remove · Z undo · Esc pause');
    this.biomass = el('span', { class: 'res-value', id: 'hud-biomass' });
    this.ap = el('span', { class: 'res-value', id: 'hud-ap' });
    this.reserve = el('span', { class: 'res-reserve', title: 'Host emergency reserve: +0.15 Biomass/s while you have less than 12' }, '⚕ host emergency reserve active');
    this.reserve.hidden = true;
    const resources = el(
      'div',
      { class: 'hud-panel hud-resources' },
      el('span', { class: 'res' }, el('span', { class: 'res-icon bio', 'aria-hidden': 'true' }, '❀'), el('span', { class: 'res-name' }, 'Biomass'), this.biomass),
      el('span', { class: 'res' }, el('span', { class: 'res-icon ap', 'aria-hidden': 'true' }, '✶'), el('span', { class: 'res-name' }, 'AP'), this.ap),
      this.reserve,
    );
    this.objTitle = el('div', { class: 'obj-title' });
    this.objStep = el('div', { class: 'obj-step', id: 'hud-objective' });
    this.objHint = el('div', { class: 'obj-hint' });
    const objBarsEl = el('div', { class: 'obj-bars' });
    for (let i = 0; i < 2; i++) {
      const b = bar();
      const label = el('span', { class: 'obj-label' });
      const text = el('span', { class: 'obj-val' });
      objBarsEl.append(el('div', { class: 'obj-row' }, label, b.root, text));
      this.objBars.push({ label, fill: b.fill, text });
    }
    const objective = el('div', { class: 'hud-panel hud-objective' }, this.objTitle, objBarsEl, this.objStep, this.objHint);
    this.forecastText = el('span', { id: 'hud-forecast' });
    this.forecast = el('div', { class: 'hud-panel hud-forecast' }, el('span', { class: 'fc-icon', 'aria-hidden': 'true' }, '◔'), this.forecastText);
    this.forecast.hidden = true;
    this.region = el('div', { class: 'region-title' });
    const regionPanel = el('div', { class: 'hud-panel hud-region' }, this.region);
    for (const [k, name] of [['H', 'Hydration'], ['N', 'Nutrients'], ['B', 'Barrier'], ['P', 'Pathogens']] as const) {
      const b = bar();
      this.regionBars[k] = b;
      regionPanel.append(el('div', { class: 'region-row', title: name }, el('span', { class: 'region-k' }, k), b.root));
    }
    this.captionText = el('span', { class: 'caption-text', id: 'hud-caption' });
    this.caption = el('div', { class: 'hud-caption', role: 'status', 'aria-live': 'polite' }, el('span', { class: 'wave', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i')), this.captionText);
    this.caption.hidden = true;
    this.prompt = el('div', { class: 'hud-prompt', id: 'hud-prompt' });
    this.promptSub = el('div', { class: 'hud-prompt-sub' });
    this.toast = el('div', { class: 'hud-toast', id: 'hud-toast', role: 'status' });
    this.toast.hidden = true;
    this.result = el('div', { class: 'hud-result' });
    this.result.hidden = true;
    this.tool = el('div', { class: 'hud-tool', id: 'hud-tool' });
    this.hotbar = el('div', { class: 'hotbar', id: 'hotbar' });
    for (let i = 0; i < 8; i++) {
      const s = el('div', { class: 'slot' });
      this.slots.push(s);
      this.hotbar.append(s);
    }
    this.pinned = el('div', { class: 'hud-panel hud-pinned' });
    this.pinned.hidden = true;
    this.root = el(
      'div',
      { id: 'hud' },
      el('div', { class: 'crosshair' }),
      resources,
      objective,
      this.forecast,
      regionPanel,
      this.pinned,
      el('div', { class: 'hud-center' }, this.prompt, this.promptSub),
      this.toast,
      this.result,
      this.caption,
      this.tool,
      this.hotbar,
      this.hint,
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  setVisible(v: boolean): void {
    if (this.root.hidden === v) this.root.hidden = !v;
  }

  resetHint(): void {
    this.hintHidden = false;
    this.hint.classList.remove('faded');
    this.captionQueue = [];
    this.lastSeq = 0;
    this.lastResults = 0;
    this.captionUntil = 0;
    this.caption.hidden = true;
  }

  fadeHint(): void {
    if (this.hintHidden) return;
    this.hintHidden = true;
    this.hint.classList.add('faded');
  }

  setHotbar(slots: readonly (string | null)[], selected: number, biomass: number, stage: number): void {
    slots.forEach((defId, i) => {
      const s = this.slots[i];
      if (!s) return;
      const def = defId ? MACHINES[defId] : null;
      const text = def ? `${i + 1}\n${def.name}\n${def.cost} ❀` : `${i + 1}\n—`;
      if (s.dataset.text !== text) {
        s.dataset.text = text;
        s.replaceChildren(el('span', { class: 'slot-key' }, String(i + 1)), el('span', { class: 'slot-name' }, def ? def.name : '—'), el('span', { class: 'slot-cost' }, def ? `${def.cost} ❀` : ''));
      }
      s.classList.toggle('selected', i === selected);
      s.classList.toggle('unaffordable', !!def && (biomass < def.cost || def.stage > stage));
    });
  }

  setTool(text: string): void {
    setText(this.tool, text);
    this.tool.hidden = text === '';
  }

  setPrompt(main: string, sub = '', tone: 'ok' | 'bad' | '' = ''): void {
    setText(this.prompt, main);
    setText(this.promptSub, sub);
    const cls = `hud-prompt${tone ? ' ' + tone : ''}`;
    if (this.prompt.className !== cls) this.prompt.className = cls;
  }

  showToast(text: string, bad: boolean, now: number): void {
    setText(this.toast, text);
    this.toast.className = `hud-toast${bad ? ' bad' : ''}`;
    this.toast.hidden = false;
    this.toastUntil = now + (bad ? 3.2 : 2.2);
  }

  setPinned(text: string | null): void {
    if (text === null) {
      if (!this.pinned.hidden) this.pinned.hidden = true;
      return;
    }
    this.pinned.hidden = false;
    setText(this.pinned, text);
  }

  /** Refresh from canonical state (called ~8 Hz). `now` is real seconds for caption timing. */
  update(s: Readonly<WorldState>, now: number): void {
    setText(this.biomass, s.biomass.toFixed(1));
    setText(this.ap, String(s.adaptationPoints));
    const emergency = s.biomass < ECONOMY.emergencyCap;
    if (this.reserve.hidden === emergency) this.reserve.hidden = !emergency;

    // Objective: stage gate progress + current guided step.
    const gate = gateFor(s.stage);
    const step = guideStepDef(currentGuideStep(s as WorldState));
    if (gate) {
      setText(this.objTitle, gate.title);
      gate.conditions.forEach((c, i) => {
        const row = this.objBars[i];
        if (!row) return;
        const v = conditionValue(s as WorldState, c);
        setText(row.label, c.label);
        setText(row.text, `${Math.min(v, c.gte).toFixed(c.metric === 'sugarDelivered' ? 1 : 0)} / ${c.gte}`);
        const w = `${Math.round(Math.min(1, v / c.gte) * 100)}%`;
        if (row.fill.style.width !== w) row.fill.style.width = w;
      });
    } else {
      setText(this.objTitle, 'Stage 1 complete ✓');
      for (const row of this.objBars) {
        setText(row.label, '');
        setText(row.text, '');
        if (row.fill.style.width !== '0%') row.fill.style.width = '0%';
      }
    }
    setText(this.objStep, `▸ ${step.text}`);
    setText(this.objHint, step.hint);

    // Forecast.
    const ev = s.host.event;
    if (ev) {
      const def = EVENTS[ev.id];
      const name = def?.name ?? ev.id;
      const text = ev.phase === 'forecast' ? `${def?.forecastText ?? name} in ${fmtTime(ev.remaining)}` : ev.phase === 'active' ? `${name}: food arriving · ${fmtTime(ev.remaining)} left` : `${name}: settling · ${fmtTime(ev.remaining)}`;
      setText(this.forecastText, text);
      this.forecast.hidden = false;
    } else if (!this.forecast.hidden) {
      this.forecast.hidden = true;
    }
    const lastResult = s.host.results[s.host.results.length - 1];
    if (s.host.results.length !== this.lastResults) {
      this.lastResults = s.host.results.length;
      if (lastResult) {
        setText(this.result, lastResult.summary);
        this.result.hidden = false;
        this.resultUntil = now + 7;
      }
    }
    if (!this.result.hidden && now > this.resultUntil) this.result.hidden = true;

    // Region indicator.
    const r = s.regions.niche;
    const arrow = r.recovery > r.recoveryTrend + 0.3 ? '▲' : r.recovery < r.recoveryTrend - 0.3 ? '▼' : '▶';
    setText(this.region, `Safe Niche · Recovery ${Math.round(r.recovery)} ${arrow}`);
    const vals: Record<string, number> = { H: r.hydration, N: r.nutrients, B: r.barrier, P: r.pathogen };
    for (const [k, b] of Object.entries(this.regionBars)) {
      const v = vals[k] ?? 0;
      const w = `${Math.round(v)}%`;
      if (b.fill.style.width !== w) b.fill.style.width = w;
      setText(b.label, String(Math.round(v)));
    }

    // Director captions: queue new messages, show each for a few seconds.
    for (const m of s.director.messages) {
      if (m.seq > this.lastSeq) {
        this.captionQueue.push(m);
        this.lastSeq = m.seq;
      }
    }
    // Never replay stale lines (e.g. after a long pause or a fast-forward); the neural log keeps them.
    while (this.captionQueue.length > 1 && (this.captionQueue[0]?.time ?? 0) < s.time - 12) this.captionQueue.shift();
    if (now >= this.captionUntil) {
      const next = this.captionQueue.shift();
      if (next) {
        setText(this.captionText, next.text);
        this.caption.hidden = false;
        this.captionUntil = now + CAPTION_SECONDS;
      } else if (!this.caption.hidden) {
        this.caption.hidden = true;
      }
    }
    if (!this.toast.hidden && now > this.toastUntil) this.toast.hidden = true;
  }

  /** For tests: the caption currently shown. */
  get captionShown(): string {
    return this.caption.hidden ? '' : this.captionText.textContent ?? '';
  }
}

export function resourceChip(id: keyof typeof RESOURCES): HTMLElement {
  const r = RESOURCES[id];
  return el('span', { class: 'chip', style: `--chip:${r.color}`, title: r.description }, `${r.icon} ${r.label}`);
}
