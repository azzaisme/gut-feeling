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
import { conditionValue, currentGuideStep, gateFor, globalHealth, guideStepDef } from '../sim/Progression';
import { REGIONS } from '../data/regions';
import { STAGE_GATES, conditionHolds } from '../data/objectives';
import type { RegionId } from '../sim/types';
import { trendArrow, type RegionDiagnostics } from '../sim/Diagnostics';
import type { DirectorMessage, WorldState } from '../sim/WorldState';
import { machineIconSvg } from './MachineIcons';
import { el, setText } from './dom';
import { FINALE, FINALE_PHASES } from '../data/finale';
import { currentPhase, finaleMetrics, sandboxGoal, sandboxMetric } from '../sim/Finale';

const CAPTION_SECONDS = 7;

function fmtTime(s: number): string {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

function bar(): { root: HTMLElement; fill: HTMLElement; label: HTMLElement } {
  const fill = el('span', { class: 'bar-fill' });
  // The value label sits beside the bar (its own grid column), never over the bar's end.
  const label = el('span', { class: 'bar-value' });
  return { root: el('span', { class: 'bar' }, fill), fill, label };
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
  /** Immune orders under way and the emergency safety-net offer (spec §9.2). */
  private readonly immune: HTMLElement;
  private readonly emergency: HTMLElement;
  private readonly region: HTMLElement;
  private readonly regionSub: HTMLElement;
  private readonly regionBars: Record<string, ReturnType<typeof bar>> = {};
  /** M11 compact HUD: one recovery bar + % (H/N/B/P/G rows expand with Tab). */
  private readonly regionRecovery = bar();
  private readonly objMore: HTMLElement;
  private readonly slotLabel: HTMLElement;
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
  private readonly diag: HTMLElement;
  private readonly diagBody: HTMLElement;
  private diagKey = '';
  private readonly flowLabels: HTMLElement[] = [];
  /** Final-test HUD (spec §11.1): timeline, current goal, live final-window readiness. */
  private readonly objective: HTMLElement;
  private readonly finale: HTMLElement;
  private readonly finTitle: HTMLElement;
  private readonly finMarker: HTMLElement;
  private readonly finSegs: HTMLElement[] = [];
  private readonly finGoal: HTMLElement;
  private readonly finRows: HTMLElement;
  private readonly finFoot: HTMLElement;
  private finKey = '';
  private captionQueue: DirectorMessage[] = [];
  private lastSeq = 0;
  private captionUntil = 0;
  private toastUntil = 0;
  private resultUntil = 0;
  private lastResults = 0;

  constructor(parent: HTMLElement) {
    this.hint = el('p', { class: 'hud-hint' }, 'WASD move · F link · B catalogue · 1–8 grow · E inspect · X remove · Z undo · Tab diagnostics · J log · M map · Esc pause');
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
    for (let i = 0; i < 5; i++) {
      const b = bar();
      const label = el('span', { class: 'obj-label' });
      const text = el('span', { class: 'obj-val' });
      objBarsEl.append(el('div', { class: 'obj-row' }, label, b.root, text));
      this.objBars.push({ label, fill: b.fill, text });
    }
    // M11 compact objective: title + up to three checkbox rows and the current step on one line;
    // further rows and the hint expand with Tab (diagnostics) and are always in the J log.
    this.objMore = el('div', { class: 'obj-more' });
    const objective = el('div', { class: 'hud-panel hud-objective' }, this.objTitle, objBarsEl, this.objMore, this.objStep, this.objHint);
    this.objective = objective;
    this.finTitle = el('div', { class: 'fin-title', id: 'hud-finale-title' });
    const track = el('div', { class: 'fin-track', 'aria-hidden': 'true' });
    for (const p of FINALE_PHASES) {
      const seg = el('span', { class: `fin-seg fin-${p.id}`, title: p.name }, p.name.split(',')[0]!);
      seg.style.flex = String(p.to - p.from);
      this.finSegs.push(seg);
      track.append(seg);
    }
    this.finMarker = el('span', { class: 'fin-marker' });
    track.append(this.finMarker);
    this.finGoal = el('div', { class: 'fin-goal', id: 'hud-finale-goal' });
    this.finRows = el('ul', { class: 'fin-rows', id: 'hud-finale-readiness' });
    this.finFoot = el('div', { class: 'fin-foot', id: 'hud-finale-foot' });
    this.finale = el('section', { class: 'hud-panel hud-finale', id: 'hud-finale', 'aria-label': 'Final test' }, this.finTitle, track, this.finGoal, this.finRows, this.finFoot);
    this.finale.hidden = true;
    this.forecastText = el('span', { id: 'hud-forecast' });
    this.forecast = el('div', { class: 'hud-panel hud-forecast' }, el('span', { class: 'fc-icon', 'aria-hidden': 'true' }, '◔'), this.forecastText);
    this.forecast.hidden = true;
    this.immune = el('div', { class: 'hud-panel hud-immune', id: 'hud-immune', role: 'status' });
    this.immune.hidden = true;
    this.emergency = el('div', { class: 'hud-panel hud-emergency', id: 'hud-emergency', role: 'alert' });
    this.emergency.hidden = true;
    this.region = el('div', { class: 'region-title' });
    this.regionSub = el('div', { class: 'region-sub' });
    const regionPanel = el(
      'div',
      { class: 'hud-panel hud-region' },
      el('div', { class: 'region-head' }, el('span', { class: 'region-icon', 'aria-hidden': 'true' }, '❦'), this.region),
      el('div', { class: 'region-rec', title: 'Regional recovery' }, this.regionRecovery.root, this.regionRecovery.label),
      this.regionSub,
    );
    for (const [k, name] of [['H', 'Hydration'], ['N', 'Nutrients'], ['B', 'Barrier'], ['P', 'Pathogens'], ['G', 'Pressure']] as const) {
      const b = bar();
      this.regionBars[k] = b;
      regionPanel.append(el('div', { class: 'region-row', title: name }, el('span', { class: 'region-k' }, k), b.root, b.label));
    }
    regionPanel.append(el('div', { class: 'region-tip' }, 'Tab: diagnostics'));
    this.regionRecovery.label.id = 'hud-recovery';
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
    // M11 icon hotbar: the selected slot's name and cost show above the bar (every slot keeps its
    // name and cost in its title and accessible text).
    this.slotLabel = el('div', { class: 'hotbar-label', id: 'hotbar-label', 'aria-live': 'polite' });
    for (let i = 0; i < 8; i++) {
      const s = el('div', { class: 'slot' });
      this.slots.push(s);
      this.hotbar.append(s);
    }
    this.pinned = el('div', { class: 'hud-panel hud-pinned' });
    this.pinned.hidden = true;
    // Diagnostics overlay (Tab, spec §7.2/§13.2): a light panel that stays in-world (no pointer release).
    this.diagBody = el('div', { class: 'diag-body' });
    this.diag = el('section', { class: 'hud-panel hud-diag', id: 'hud-diagnostics', 'aria-label': 'Diagnostics' }, this.diagBody);
    this.diag.hidden = true;
    // Alt flow labels on nearby links (spec §10): a small fixed pool positioned in screen space.
    const flowLayer = el('div', { class: 'flow-layer', 'aria-hidden': 'true' });
    for (let i = 0; i < 12; i++) {
      const l = el('span', { class: 'flow-label' });
      l.hidden = true;
      this.flowLabels.push(l);
      flowLayer.append(l);
    }
    this.root = el(
      'div',
      { id: 'hud' },
      el('div', { class: 'crosshair' }),
      resources,
      objective,
      this.finale,
      this.forecast,
      this.immune,
      this.emergency,
      regionPanel,
      this.pinned,
      this.diag,
      flowLayer,
      el('div', { class: 'hud-center' }, this.prompt, this.promptSub),
      this.toast,
      this.result,
      this.caption,
      this.tool,
      this.slotLabel,
      this.hotbar,
      this.hint,
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  /** Immune orders line (null hides it). */
  setImmune(text: string | null): void {
    if (text === null) {
      if (!this.immune.hidden) this.immune.hidden = true;
      return;
    }
    setText(this.immune, text);
    if (this.immune.hidden) this.immune.hidden = false;
  }

  /** Emergency director-assisted dispatch offer, clearly labelled as a safety net (null hides). */
  setEmergency(text: string | null): void {
    if (text === null) {
      if (!this.emergency.hidden) this.emergency.hidden = true;
      return;
    }
    setText(this.emergency, text);
    if (this.emergency.hidden) this.emergency.hidden = false;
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
        const icon = el('span', { class: 'slot-icon', 'aria-hidden': 'true' });
        // Static, module-defined SVG markup (no user data): M10 machine glyph.
        if (def) icon.innerHTML = machineIconSvg(def.modelKey);
        s.replaceChildren(icon, el('span', { class: 'slot-key' }, String(i + 1)), el('span', { class: 'slot-name' }, def ? def.name : '—'), el('span', { class: 'slot-cost' }, def ? `${def.cost} ❀` : ''));
      }
      s.classList.toggle('selected', i === selected);
      s.classList.toggle('unaffordable', !!def && (biomass < def.cost || def.stage > stage));
      const title = def ? (def.stage > stage ? `Locked: unlocks at Stage ${def.stage}` : `${def.name} — ${def.cost} Biomass`) : 'Empty slot (assign one in the catalogue, B)';
      if (s.title !== title) s.title = title;
      if (s.getAttribute('aria-label') !== `${i + 1}: ${title}`) s.setAttribute('aria-label', `${i + 1}: ${title}`);
    });
    const sel = slots[selected];
    const sd = sel ? MACHINES[sel] : null;
    const lbl = sd ? `${sd.name} · ${sd.cost} ❀${sd.stage > stage ? ' · locked' : biomass < sd.cost ? ' · need more Biomass' : ''}` : '';
    setText(this.slotLabel, lbl);
    if (this.slotLabel.hidden !== !lbl) this.slotLabel.hidden = !lbl;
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

  /** Called for every "bad" toast (invalid build, rejected link…): the app plays a gentle cue. */
  onBadToast: (() => void) | null = null;

  /** Rebuild the controls hint from the current key bindings (spec §13.3 remappable keys). */
  setKeyHints(k: (a: 'forward' | 'left' | 'back' | 'right' | 'link' | 'catalogue' | 'interact' | 'demolish' | 'undo' | 'diagnostics' | 'journal' | 'map') => string): void {
    const move = `${k('forward')}${k('left')}${k('back')}${k('right')}`;
    setText(this.hint, `${move.length === 4 ? move : `${k('forward')}/${k('left')}/${k('back')}/${k('right')}`} move · ${k('link')} link · ${k('catalogue')} catalogue · 1–8 grow · ${k('interact')} inspect · ${k('demolish')} remove · ${k('undo')} undo · ${k('diagnostics')} diagnostics · ${k('journal')} log · ${k('map')} map · Esc pause`);
  }

  showToast(text: string, bad: boolean, now: number): void {
    if (bad) this.onBadToast?.();
    setText(this.toast, text);
    this.toast.className = `hud-toast${bad ? ' bad' : ''}`;
    this.toast.hidden = false;
    this.toastUntil = now + (bad ? 3.2 : 2.2);
  }

  /** Show (or hide with null) the diagnostics overlay for a region. Rebuilt only when it changes. */
  setDiagnostics(d: RegionDiagnostics | null, bottlenecks: readonly { name: string; region: string; blockedSeconds: number; now: string }[] = []): void {
    if (!d) {
      if (!this.diag.hidden) this.diag.hidden = true;
      this.root.classList.remove('hud-expanded');
      this.diagKey = '';
      return;
    }
    this.diag.hidden = false;
    this.root.classList.add('hud-expanded');
    const key = JSON.stringify([d.metrics.map((m) => [Math.round(m.value), m.trend, m.causes]), d.issues.map((i) => i.text), d.recommendation, bottlenecks.map((b) => [b.name, Math.round(b.blockedSeconds), b.now])]);
    if (key === this.diagKey) return;
    this.diagKey = key;
    const rows = d.metrics.map((m) =>
      el(
        'div',
        { class: `diag-metric diag-${m.key}` },
        el('div', { class: 'diag-head' }, el('span', { class: 'diag-k' }, m.key), el('span', { class: 'diag-label' }, m.label), el('span', { class: 'diag-val' }, `${Math.round(m.value)} ${trendArrow(m.trend)}`)),
        el('div', { class: 'diag-causes' }, m.causes.join(' ')),
      ),
    );
    const issues = el('ul', { class: 'diag-issues' });
    for (const i of d.issues.slice(0, 5)) issues.append(el('li', { class: `diag-p${i.priority}` }, i.text));
    if (d.issues.length === 0) issues.append(el('li', { class: 'diag-ok' }, 'No machine problems here.'));
    const bn = el('ol', { class: 'diag-bottlenecks' });
    for (const b of bottlenecks) bn.append(el('li', {}, `${b.name} (${REGIONS[b.region as RegionId]?.name ?? b.region}) — blocked ${Math.round(b.blockedSeconds)} s · ${b.now}`));
    this.diagBody.replaceChildren(
      el('h3', { class: 'diag-title' }, `Diagnostics · ${d.name}`),
      el('p', { class: 'diag-rec', id: 'diag-recommendation' }, `▸ ${d.recommendation}`),
      ...rows,
      el('h4', {}, 'Problems (starvation → blocked → damage → events)'),
      issues,
      ...(bottlenecks.length ? [el('h4', {}, 'Top bottlenecks (time blocked) — M map to waypoint'), bn] : []),
      el('p', { class: 'fineprint' }, 'Tab closes · hold Alt to see flows on nearby links'),
    );
  }

  get diagnosticsShown(): boolean {
    return !this.diag.hidden;
  }

  /** Alt flow labels: up to 12 screen-space labels (null hides all). Positions in CSS pixels. */
  setFlowLabels(items: readonly { x: number; y: number; text: string; color: string }[] | null): void {
    for (let i = 0; i < this.flowLabels.length; i++) {
      const l = this.flowLabels[i]!;
      const it = items?.[i];
      if (!it) {
        if (!l.hidden) l.hidden = true;
        continue;
      }
      l.hidden = false;
      setText(l, it.text);
      l.style.transform = `translate(${Math.round(it.x)}px, ${Math.round(it.y)}px) translate(-50%, -50%)`;
      l.style.setProperty('--flow', it.color);
    }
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
  update(s: Readonly<WorldState>, now: number, here: RegionId = 'niche', place: string | null = null): void {
    setText(this.biomass, s.biomass.toFixed(1));
    setText(this.ap, String(s.adaptationPoints));
    const emergency = s.biomass < ECONOMY.emergencyCap;
    if (this.reserve.hidden === emergency) this.reserve.hidden = !emergency;

    // Final test: timeline + goal + live readiness replace the objective panel while it runs.
    const fin = s.finale.status === 'forecast' || s.finale.status === 'running';
    if (this.finale.hidden === fin) this.finale.hidden = !fin;
    if (this.objective.hidden !== fin) this.objective.hidden = fin;
    if (fin) this.updateFinale(s);
    // Objective: stage gate progress + current guided step.
    const gate = gateFor(s.stage);
    const step = guideStepDef(currentGuideStep(s as WorldState));
    const rows: { label: string; value: number; max: number; digits: number; limit: boolean; ok: boolean; op: string }[] = [];
    if (gate) {
      setText(this.objTitle, gate.title);
      for (const c of gate.conditions) {
        const limit = 'lt' in c || 'lte' in c;
        const value = conditionValue(s as WorldState, c);
        const max = 'lt' in c ? c.lt : 'lte' in c ? c.lte : c.gte;
        const ok = conditionHolds(c, value);
        rows.push({ label: c.label, value, max, digits: c.metric === 'sugarDelivered' ? 1 : 0, limit, ok, op: 'lt' in c ? (ok ? '<' : '≥') : ok ? '≤' : '>' });
      }
      if (gate.holdSeconds > 0) rows.push({ label: 'Held (s)', value: s.progress.holds[`gate-${gate.stage}`] ?? 0, max: gate.holdSeconds, digits: 0, limit: false, ok: false, op: '' });
    } else if (s.sandbox.active) {
      const g = sandboxGoal(s);
      setText(this.objTitle, 'Sandbox · optional goal');
      const v = sandboxMetric(s, g);
      const target = g.gte ?? g.lte ?? 0;
      rows.push({ label: g.kind === 'hold' ? 'Now' : 'Now (judged at the event)', value: v, max: target, digits: 0, limit: g.lte !== undefined, ok: g.lte !== undefined ? v <= target : v >= target, op: g.lte !== undefined ? (v <= target ? '≤' : '>') : '' });
      if (g.kind === 'hold') rows.push({ label: 'Held (s)', value: s.sandbox.held, max: g.seconds, digits: 0, limit: false, ok: false, op: '' });
    } else if (s.finale.wonAt !== null) {
      setText(this.objTitle, 'Final test passed ✓');
    } else {
      const last = STAGE_GATES[STAGE_GATES.length - 1];
      setText(this.objTitle, `${last ? `Stage ${last.stage}` : 'Stage'} complete ✓`);
    }
    const more = Math.max(0, rows.length - 3);
    setText(this.objMore, more ? `+${more} more · Tab` : '');
    if (this.objMore.hidden !== !more) this.objMore.hidden = !more;
    this.objBars.forEach((row, i) => {
      const r = rows[i];
      setText(row.label, r ? r.label : '');
      // Limits (e.g. pressure < 60) show the live value against the ceiling; the bar turns warm
      // when the limit is broken (text says so too — never colour alone).
      setText(row.text, r ? (r.limit ? `${r.value.toFixed(0)} ${r.op} ${r.max}` : `${Math.min(r.value, r.max).toFixed(r.digits)} / ${r.max}`) : '');
      const w = `${r ? Math.round(Math.min(1, r.value / r.max) * 100) : 0}%`;
      if (row.fill.style.width !== w) row.fill.style.width = w;
      const cls = `bar-fill${r?.limit ? (r.ok ? ' limit-ok' : ' limit-bad') : ''}`;
      if (row.fill.className !== cls) row.fill.className = cls;
      const hide = !r;
      const parent = row.label.parentElement;
      if (parent && parent.hidden !== hide) parent.hidden = hide;
      // M10 checklist look: a ticked box once a condition holds (symbol + colour, never colour alone).
      const done = r?.ok ? '1' : '0';
      if (parent && parent.dataset.done !== done) parent.dataset.done = done;
    });
    if (s.sandbox.active) {
      const g = sandboxGoal(s);
      setText(this.objStep, `▸ ${g.text}`);
      setText(this.objHint, `Optional — nothing more is required. Completed: ${s.sandbox.completed.length}. Each pays a little Biomass.`);
    } else if (s.finale.status === 'failed' || (s.finale.status === 'idle' && s.finale.result && !s.finale.result.success && s.progress.gatesCompleted.includes(5))) {
      setText(this.objStep, '▸ Strengthen what gave way, then Begin again at the console');
      setText(this.objHint, `Last attempt: ${s.finale.result?.weakest ?? ''}`);
    } else {
      setText(this.objStep, `▸ ${step.text}`);
      setText(this.objHint, step.hint);
    }

    // Forecast.
    const ev = s.host.event;
    if (ev) {
      const def = EVENTS[ev.id];
      const name = def?.name ?? ev.id;
      const what = def && def.foodRate > 0 ? 'food arriving' : def && def.waterRate > 0 ? 'water arriving' : 'in effect';
      const text = ev.phase === 'forecast' ? `${def?.forecastText ?? name} in ${fmtTime(ev.remaining)}` : ev.phase === 'active' ? `${name}: ${what} · ${fmtTime(ev.remaining)} left` : `${name}: settling · ${fmtTime(ev.remaining)}`;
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

    // Region indicator: the region the player stands in, plus global health over open regions.
    const regionId = s.regions[here].unlocked ? here : 'niche';
    const r = s.regions[regionId];
    const arrow = r.recovery > r.recoveryTrend + 0.3 ? '▲' : r.recovery < r.recoveryTrend - 0.3 ? '▼' : '▶';
    const open = Object.values(s.regions).filter((x) => x.unlocked).length;
    setText(this.region, place ?? `${REGIONS[regionId].name}`);
    setText(this.regionSub, `Recovery ${Math.round(r.recovery)} ${arrow}${open > 1 ? ` · Global ${Math.round(globalHealth(s))}` : ''}`);
    const rw = `${Math.round(Math.max(0, Math.min(100, r.recovery)))}%`;
    if (this.regionRecovery.fill.style.width !== rw) this.regionRecovery.fill.style.width = rw;
    setText(this.regionRecovery.label, `${rw} ${arrow}`);
    const vals: Record<string, number> = { H: r.hydration, N: r.nutrients, B: r.barrier, P: r.pathogen, G: r.pressure };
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
        this.caption.title = next.text;
        this.caption.hidden = false;
        // M11: one short line that fades in and out (the full line stays in the J log).
        this.caption.classList.remove('fade');
        void this.caption.offsetWidth;
        this.caption.classList.add('fade');
        this.captionUntil = now + CAPTION_SECONDS;
      } else if (!this.caption.hidden) {
        this.caption.hidden = true;
      }
    }
    if (!this.toast.hidden && now > this.toastUntil) this.toast.hidden = true;
  }

  private updateFinale(s: Readonly<WorldState>): void {
    const f = s.finale;
    const ph = currentPhase(s);
    if (f.status === 'forecast') setText(this.finTitle, `Final test · forecast: Dinner in ${fmtTime(f.forecastLeft)}`);
    else if (ph) setText(this.finTitle, `Final test · ${ph.def.name} · ${fmtTime(ph.left)} left (${fmtTime(f.elapsed)} / ${fmtTime(FINALE.duration)})`);
    const pos = `${(Math.min(FINALE.duration, f.status === 'running' ? f.elapsed : 0) / FINALE.duration) * 100}%`;
    if (this.finMarker.style.left !== pos) this.finMarker.style.left = pos;
    this.finSegs.forEach((seg, i) => {
      const cls = `fin-seg fin-${FINALE_PHASES[i]!.id}${ph?.index === i ? ' now' : ''}${ph && i < ph.index ? ' done' : ''}`;
      if (seg.className !== cls) seg.className = cls;
    });
    setText(this.finGoal, `▸ ${f.status === 'forecast' ? 'Dinner is coming: make sure vaults and vacuoles have room and colonies are fed.' : ph?.def.goal ?? ''}`);
    // Live final-window readiness: the exact criteria of the t = 6:00 check.
    const m = finaleMetrics(s);
    const glob = m[0]!;
    const guilds = m.filter((x) => x.id.startsWith('guild-'));
    const ps = m.filter((x) => x.id.startsWith('pathogen-'));
    const rs = m.filter((x) => x.id.startsWith('recovery-'));
    const worstP = ps.reduce((a, b) => (b.value > a.value ? b : a));
    const worstR = rs.reduce((a, b) => (b.value < a.value ? b : a));
    const rows = [
      `${glob.ok ? '✓' : '✗'} ${glob.label}: ${glob.value.toFixed(0)} (${glob.target})`,
      `${guilds.every((g) => g.ok) ? '✓' : '✗'} Guilds viable: ${guilds.map((g) => `${g.id.slice(6)} ${g.value}`).join(' · ')}`,
      `${worstP.ok ? '✓' : '✗'} Highest pathogen load: ${worstP.value.toFixed(0)} (${worstP.label.replace(' pathogen load', '')}, ${worstP.target})`,
      `${worstR.ok ? '✓' : '✗'} Lowest region: ${worstR.value.toFixed(0)} (${worstR.label.replace(' recovery', '')}, ${worstR.target})`,
    ];
    const key = rows.join('|');
    if (key !== this.finKey) {
      this.finKey = key;
      this.finRows.replaceChildren(...rows.map((r) => el('li', { class: r.startsWith('✓') ? 'ok' : 'warn' }, r)));
    }
    setText(this.finFoot, `Interventions so far: ${f.interventions} (optional achievement: ≤ ${FINALE.minimalInterventions}) · attempt ${f.attempt}`);
  }

  /** New session (new game, checkpoint restore, continue): forget caption sequence numbers. */
  resetSession(s: Readonly<WorldState>): void {
    this.captionQueue = [];
    this.lastSeq = s.director.seq;
    this.lastResults = s.host.results.length;
    this.captionUntil = 0;
    this.finKey = '';
    this.caption.hidden = true;
    this.result.hidden = true;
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
