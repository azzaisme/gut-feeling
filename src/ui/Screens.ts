import type { Settings, SubtitleSize } from '../app/Settings';
import { QUALITY_PRESETS, type QualityLevel } from '../render/QualityPresets';
import { ACTIONS, ACTION_LABELS, keyLabel, type RebindResult } from '../player/Keybinds';
import type { Action } from '../player/Input';
import { button, el, setText, focusSafely } from './dom';
import { SlotsScreen, STORAGE_NOTICE, describeMeta, type SlotAction, type SlotsMode, type SlotsView } from './SlotsScreen';
import type { SlotId } from '../persistence/SaveStore';
import type { SlotMeta } from '../persistence/Backends';

export type ScreenId = 'boot' | 'menu' | 'intro' | 'pause' | 'settings' | 'credits' | 'error' | 'results' | 'ending' | 'slots' | 'none';

export interface ScreenCallbacks {
  onNewGame(): void;
  onStory(): void;
  onEnterWorld(): void;
  onIntroBack(): void;
  onResume(): void;
  onOpenSettings(): void;
  onCloseSettings(): void;
  onSettingsChange(patch: Partial<Settings>): void;
  onSettingsReset(): void;
  /** Rebind an action's primary key (swap = take it from the action that has it). */
  onRebind(action: Action, code: string, swap: boolean): RebindResult;
  onResetKeys(): void;
  onToggleFullscreen(): void;
  onCredits(): void;
  onCloseCredits(): void;
  onMainMenu(): void;
  onRetryBoot(): void;
  onReload(): void;
  /** Menu: resume the newest valid save (only shown when one exists). */
  onContinue(): void;
  /** Open the slots screen (menu Load, pause Save / Load). */
  onOpenSlots(mode: SlotsMode): void;
  onSlotAction(mode: SlotsMode, action: SlotAction, slot: SlotId, file?: File): void;
  onCloseSlots(): void;
  /** Results: Retry from checkpoint / Return to Building (failure), Continue ecosystem (success). */
  onRetryFinale(): void;
  onReturnToBuilding(): void;
  onContinueEcosystem(): void;
  onSkipEnding(): void;
}

/** Everything the results screen shows (spec §11.2: real stats; §11.1: specific failed metrics). */
export interface ResultsData {
  success: boolean;
  attempt: number;
  weakest: string;
  metrics: { label: string; value: number; target: string; ok: boolean }[];
  stats: { label: string; value: string }[];
  achievement: string | null;
  /** False when the pre-test checkpoint is not in this browser (e.g. an imported mid-test save). */
  canRetry: boolean;
}

/** Abstract host silhouettes for the ending's final shot (spec §11.2): walking outside, sharing a meal. Original SVG. */
const ENDING_ART = `<svg viewBox="0 0 640 260" role="img" aria-label="Abstract silhouettes: the host walks outside in the sun, then shares a meal with a friend">
<defs><radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffe9b8"/><stop offset="1" stop-color="#ffb86b" stop-opacity="0"/></radialGradient></defs>
<circle cx="520" cy="70" r="70" fill="url(#sun)"/>
<path d="M0 214q160-26 320-6t320-10v62H0z" fill="#3a1a28"/>
<g fill="#ffe4cf" opacity=".92"><circle cx="150" cy="118" r="11"/><path d="M140 132h20l6 38-8 2-4-22-2 28 10 38h-9l-10-32-8 32h-9l8-40 2-30-6 22-7-2z"/></g>
<g fill="#ffe4cf" opacity=".85"><circle cx="420" cy="138" r="10"/><path d="M410 150h20l4 30h-28z"/><circle cx="492" cy="136" r="10"/><path d="M482 148h20l4 32h-28z"/><rect x="398" y="180" width="118" height="8" rx="4"/><path d="M404 188h6v26h-6zM504 188h6v26h-6z"/><circle cx="456" cy="176" r="7" fill="#9dffcf"/></g>
<g fill="#9dffcf" opacity=".75"><circle cx="150" cy="150" r="3"><animate attributeName="opacity" values="1;.4;1" dur="2s" repeatCount="indefinite"/></circle><circle cx="420" cy="166" r="2.5"/><circle cx="492" cy="164" r="2.5"/></g>
</svg>`;

/**
 * Stylised pre-story silhouettes (spec §2): host illness, treatment, microbial lights fading, the
 * tiny engineer. Original inline SVG (trusted constants), no graphic illness.
 */
const HOST = '<path d="M150 40a18 18 0 1 1 0 .1M122 72q28-14 56 0l8 70h-14l-4 68h-16l-2-50h-8l-2 50h-16l-4-68h-14z" fill="#3a1a28" stroke="#ffb86b" stroke-opacity=".35"/>';
const lights = (n: number, dim: number) =>
  Array.from({ length: 14 }, (_, i) => {
    const x = 128 + ((i * 37) % 46);
    const y = 98 + ((i * 23) % 40);
    const on = i < n;
    return `<circle cx="${x}" cy="${y}" r="${on ? 3.2 : 2}" fill="${on ? '#9dffcf' : '#6b4a55'}" opacity="${on ? 1 - dim * (i / 14) : 0.5}"><animate attributeName="opacity" values="${on ? '1;.5;1' : '.5;.3;.5'}" dur="${2 + (i % 5) * 0.4}s" repeatCount="indefinite"/></circle>`;
  }).join('');
const INTRO_ART = [
  `<svg viewBox="0 0 300 220" role="img" aria-label="A host silhouette with an unsettled, glowing gut">${HOST}<ellipse cx="150" cy="118" rx="26" ry="22" fill="#ff6a5a" opacity=".35"><animate attributeName="opacity" values=".2;.5;.2" dur="1.6s" repeatCount="indefinite"/></ellipse>${lights(14, 0)}</svg>`,
  `<svg viewBox="0 0 300 220" role="img" aria-label="Treatment washes through and the microbial lights fade">${HOST}<rect x="206" y="82" width="34" height="14" rx="7" fill="#f4efe6" opacity=".8"/><path d="M206 89h34" stroke="#c9b2ff"/>${lights(5, 0.6)}</svg>`,
  `<svg viewBox="0 0 300 220" role="img" aria-label="Only a few microbes still glow">${HOST}${lights(2, 0.2)}</svg>`,
  `<svg viewBox="0 0 300 220" role="img" aria-label="A tiny engineer beside a single surviving glowing microbe"><circle cx="150" cy="110" r="70" fill="#2a1420" stroke="#ffb86b" stroke-opacity=".3"/><circle cx="128" cy="120" r="9" fill="#ffd27a"><animate attributeName="r" values="8;11;8" dur="2.4s" repeatCount="indefinite"/></circle><path d="M168 98a7 7 0 1 1 0 .1M160 108h16l-2 22h-4l-1 18h-3l-1-18h-4z" fill="#ffe4cf"/><path d="M118 150q30-12 64 0" stroke="#9dffcf" stroke-width="3" fill="none" opacity=".6"/></svg>`,
];

const INTRO_LINES = [
  'A human host has just fought off a nasty gut infection.',
  'The treatment knocked back the invaders — and most of the friendly microbes with them.',
  'The infection is fading. The ecosystem isn’t recovering on its own.',
  'You are the body’s tiny repair engineer. Grow it back.',
];

/** All full-screen HTML panels over the WebGL canvas (spec §13.1). */
export class Screens {
  readonly root: HTMLElement;
  private readonly panels = new Map<ScreenId, HTMLElement>();
  private current: ScreenId = 'none';
  private bootBar!: HTMLElement;
  private bootStatus!: HTMLElement;
  private errorText!: HTMLElement;
  private pauseNotice!: HTMLElement;
  private confirmRow!: HTMLElement;
  private introLine!: HTMLElement;
  private introStep = 0;
  private introTimer: number | null = null;
  private introEnter!: HTMLButtonElement;
  private introNext!: HTMLButtonElement;
  private introNotice!: HTMLElement;
  private introArt!: HTMLElement;
  private introStoryBack!: HTMLButtonElement;
  private introBack!: HTMLButtonElement;
  private introSkip!: HTMLButtonElement;
  private introKeys!: HTMLElement;
  /** Story replay from the main menu: no session is started; ends with "Back to menu". */
  storyOnly = false;
  private settingsForm!: HTMLFormElement;
  private settingsError!: HTMLElement;
  private readonly contextOverlay: HTMLElement;
  reducedMotion = false;
  private continueBtn!: HTMLButtonElement;
  private resultsBody!: HTMLElement;
  private endingLine!: HTMLElement;
  private endingArt!: HTMLElement;
  private endingTitle!: HTMLElement;
  private endingSkip!: HTMLButtonElement;
  private endingPanel!: HTMLElement;
  private continueInfo!: HTMLElement;
  private pauseSaved!: HTMLElement;
  private confirmText!: HTMLElement;
  private contextText!: HTMLElement;
  readonly slots: SlotsScreen;

  constructor(parent: HTMLElement, private readonly cb: ScreenCallbacks) {
    this.root = el('div', { id: 'screens' });
    parent.append(this.root);
    this.add('boot', this.buildBoot());
    this.add('menu', this.buildMenu());
    this.add('intro', this.buildIntro());
    this.add('pause', this.buildPause());
    this.add('settings', this.buildSettings());
    this.add('credits', this.buildCredits());
    this.add('error', this.buildError());
    this.add('results', this.buildResults());
    this.add('ending', this.buildEnding());
    this.slots = new SlotsScreen({ onSlotAction: (m, a, sl, f) => this.cb.onSlotAction(m, a, sl, f), onCloseSlots: () => this.cb.onCloseSlots() });
    this.add('slots', this.slots.root);
    this.contextOverlay = this.buildContextLost();
    parent.append(this.contextOverlay);
  }

  private add(id: ScreenId, panel: HTMLElement): void {
    panel.hidden = true;
    panel.dataset.screen = id;
    this.panels.set(id, panel);
    this.root.append(panel);
  }

  get visible(): ScreenId {
    return this.current;
  }

  show(id: ScreenId): void {
    if (this.current === 'intro' && id !== 'intro') this.stopIntroTimer();
    if (id !== 'settings') this.endCapture();
    this.current = id;
    for (const [pid, p] of this.panels) {
      const on = pid === id;
      if (p.hidden === on) p.hidden = !on;
    }
    this.root.classList.toggle('has-panel', id !== 'none');
    if (id === 'intro') this.startIntro();
    if (id === 'pause') this.confirmRow.hidden = true;
    // Keyboard focus lands on the first control of the panel (keyboard-navigable menus).
    const panel = this.panels.get(id);
    const first = panel?.querySelector<HTMLElement>('button:not([hidden]), select, input');
    focusSafely(first);
  }

  // ---------- boot ----------
  private buildBoot(): HTMLElement {
    this.bootBar = el('div', { class: 'progress-fill' });
    this.bootStatus = el('p', { class: 'boot-status', role: 'status', 'aria-live': 'polite' }, 'Starting…');
    return el(
      'section',
      { class: 'panel panel-center', 'aria-label': 'Loading' },
      el('h1', { class: 'title' }, 'GUT FEELING'),
      el('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Loading progress' }, this.bootBar),
      this.bootStatus,
    );
  }

  setBootProgress(fraction: number, status: string): void {
    this.bootBar.style.width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
    setText(this.bootStatus, status);
  }

  // ---------- main menu ----------
  private buildMenu(): HTMLElement {
    return el(
      'section',
      { class: 'panel panel-menu', 'aria-label': 'Main menu' },
      el('h1', { class: 'title' }, 'GUT FEELING'),
      el('p', { class: 'tagline' }, 'Regrow a tiny living world.'),
      el(
        'nav',
        { class: 'menu-buttons' },
        (this.continueBtn = button('Continue', () => this.cb.onContinue(), { id: 'btn-continue', class: 'btn btn-primary', hidden: true })),
        button('New Game', () => this.cb.onNewGame(), { id: 'btn-new-game' }),
        button('Load', () => this.cb.onOpenSlots('load'), { id: 'btn-load' }),
        button('Settings', () => this.cb.onOpenSettings(), { id: 'btn-settings' }),
        button('Credits', () => this.cb.onCredits(), { id: 'btn-credits' }),
        button('Story', () => this.cb.onStory(), { id: 'btn-story' }),
      ),
      (this.continueInfo = el('p', { class: 'fineprint continue-info', id: 'continue-info', hidden: true })),
      el('p', { class: 'fineprint', id: 'menu-storage-notice' }, STORAGE_NOTICE),
    );
  }

  /** Show Continue only for a valid save (spec §13.1), with what it resumes. */
  setContinue(info: { label: string; meta: SlotMeta } | null): void {
    const focusNew = this.current === 'menu' && document.activeElement === this.continueBtn && !info;
    this.continueBtn.hidden = !info;
    this.continueInfo.hidden = !info;
    setText(this.continueInfo, info ? `Continue: ${info.label} — ${describeMeta(info.meta)}` : '');
    if (this.current === 'menu' && info && document.activeElement?.id === 'btn-new-game') focusSafely(this.continueBtn);
    if (focusNew) focusSafely(document.getElementById('btn-new-game'));
  }

  /** Render the slots screen (it stays the visible screen; call show('slots') to open it). */
  renderSlots(v: SlotsView): void {
    this.slots.render(v);
  }

  // ---------- intro ----------
  private buildIntro(): HTMLElement {
    this.introLine = el('p', { class: 'intro-line', 'aria-live': 'polite' });
    this.introArt = el('div', { class: 'intro-art', 'aria-hidden': 'false' });
    this.introStoryBack = button('Back to menu', () => this.cb.onIntroBack(), { id: 'btn-story-back', class: 'btn btn-primary' });
    this.introNext = button('Next', () => this.advanceIntro(), { id: 'btn-intro-next' });
    this.introEnter = button('Click to enter the niche', () => this.cb.onEnterWorld(), { id: 'btn-enter', class: 'btn btn-primary' });
    this.introNotice = el('p', { class: 'notice', role: 'alert' });
    this.introNotice.hidden = true;
    this.introSkip = button('Skip story', () => this.setIntroStep(INTRO_LINES.length - 1), { id: 'btn-skip' });
    this.introBack = button('Back', () => this.cb.onIntroBack(), { id: 'btn-intro-back' });
    return el(
      'section',
      { class: 'panel panel-intro', 'aria-label': 'Opening' },
      this.introArt,
      this.introLine,
      el('div', { class: 'intro-buttons' }, this.introNext, this.introSkip, this.introEnter, this.introStoryBack, this.introBack),
      this.introNotice,
      (this.introKeys = el('p', { class: 'fineprint', id: 'intro-keys' }, 'Mouse look · WASD move · Shift sprint · Space jump · F link · B grow · E inspect · Esc pause and release the cursor')),
    );
  }

  private startIntro(): void {
    this.introNotice.hidden = true;
    this.setIntroStep(0);
  }

  private stopIntroTimer(): void {
    if (this.introTimer !== null) {
      window.clearTimeout(this.introTimer);
      this.introTimer = null;
    }
  }

  private advanceIntro(): void {
    this.setIntroStep(Math.min(INTRO_LINES.length - 1, this.introStep + 1));
  }

  private setIntroStep(step: number): void {
    this.stopIntroTimer();
    this.introStep = step;
    const last = step >= INTRO_LINES.length - 1;
    setText(this.introLine, INTRO_LINES[step] ?? '');
    this.introArt.innerHTML = INTRO_ART[step] ?? '';
    if (!this.reducedMotion) {
      this.introLine.classList.remove('fade-in');
      void this.introLine.offsetWidth;
      this.introLine.classList.add('fade-in');
    }
    this.introNext.hidden = last;
    this.introEnter.hidden = !last || this.storyOnly;
    this.introStoryBack.hidden = !this.storyOnly || !last;
    this.introBack.hidden = this.storyOnly && last;
    this.introSkip.hidden = last;
    if (last) focusSafely((this.storyOnly ? this.introStoryBack : this.introEnter));
    else this.introTimer = window.setTimeout(() => this.advanceIntro(), 4500);
  }

  /** Controls line on the opening screen, from the current (remappable) bindings. */
  setControlsHint(text: string): void {
    setText(this.introKeys, text);
  }

  /** Pointer-lock denial must show a recoverable instruction (spec §13.3). */
  showIntroNotice(text: string): void {
    setText(this.introNotice, text);
    this.introNotice.hidden = false;
  }

  // ---------- pause ----------
  private buildPause(): HTMLElement {
    this.pauseNotice = el('p', { class: 'notice', role: 'alert' });
    this.pauseNotice.hidden = true;
    this.confirmRow = el(
      'div',
      { class: 'confirm-row' },
      (this.confirmText = el('p', { id: 'confirm-menu-text' }, 'Return to the main menu?')),
      button('Yes, main menu', () => this.cb.onMainMenu(), { id: 'btn-confirm-menu' }),
      button('Cancel', () => {
        this.confirmRow.hidden = true;
      }),
    );
    this.confirmRow.hidden = true;
    return el(
      'section',
      { class: 'panel panel-center', 'aria-label': 'Paused' },
      el('h2', {}, 'Paused'),
      el(
        'nav',
        { class: 'menu-buttons' },
        button('Resume', () => this.cb.onResume(), { id: 'btn-resume', class: 'btn btn-primary' }),
        button('Save', () => this.cb.onOpenSlots('save'), { id: 'btn-pause-save' }),
        button('Load', () => this.cb.onOpenSlots('load'), { id: 'btn-pause-load' }),
        button('Settings', () => this.cb.onOpenSettings(), { id: 'btn-pause-settings' }),
        button('Main menu', () => {
          this.confirmRow.hidden = false;
          focusSafely(this.confirmRow.querySelector('button'));
        }, { id: 'btn-main-menu' }),
      ),
      this.confirmRow,
      this.pauseNotice,
      (this.pauseSaved = el('p', { class: 'fineprint', id: 'pause-saved', role: 'status' }, '')),
      el('p', { class: 'fineprint' }, 'The simulation is frozen while paused.'),
    );
  }

  /** "Last saved …" line on the pause screen. */
  setPauseSaved(text: string): void {
    setText(this.pauseSaved, text);
  }

  /** Text of the Main menu confirmation (unsaved-progress warning). */
  setMenuConfirm(text: string): void {
    setText(this.confirmText, text);
  }

  setPauseNotice(text: string | null): void {
    if (text) setText(this.pauseNotice, text);
    this.pauseNotice.hidden = !text;
  }

  // ---------- settings ----------
  private buildSettings(): HTMLElement {
    this.settingsForm = el('form', { class: 'settings-form', id: 'settings-form' });
    this.settingsForm.addEventListener('submit', (e) => e.preventDefault());
    this.settingsError = el('p', { class: 'notice', role: 'alert' });
    this.settingsError.hidden = true;
    return el(
      'section',
      { class: 'panel panel-center panel-settings', 'aria-label': 'Settings' },
      el('h2', {}, 'Settings'),
      this.settingsForm,
      this.settingsError,
      el(
        'div',
        { class: 'menu-row' },
        button('Reset to defaults', () => this.cb.onSettingsReset(), { id: 'btn-settings-reset' }),
        button('Back', () => this.cb.onCloseSettings(), { id: 'btn-settings-back', class: 'btn btn-primary' }),
      ),
    );
  }

  /** Rebuild the settings form from current values (called when the panel opens or values reset). */
  renderSettings(s: Readonly<Settings>, storageError: string | null): void {
    this.lastSettings = s;
    const f = this.settingsForm;
    const focusedId = (document.activeElement as HTMLElement | null)?.id ?? '';
    f.replaceChildren();
    const row = (label: string, control: HTMLElement, hint?: string) =>
      el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, label), control, hint ? el('small', {}, hint) : null);
    const section = (title: string) => el('h3', { class: 'settings-section' }, title);

    const select = <T extends string>(id: string, options: readonly (readonly [T, string])[], value: T, key: keyof Settings) => {
      const sel = el('select', { id });
      for (const [v, label] of options) {
        const o = el('option', { value: v }, label);
        if (v === value) o.selected = true;
        sel.append(o);
      }
      sel.addEventListener('change', () => this.cb.onSettingsChange({ [key]: sel.value } as Partial<Settings>));
      return sel;
    };
    const quality = select<QualityLevel>('set-quality', Object.values(QUALITY_PRESETS).map((p) => [p.level, `${p.label} (pixel ratio ≤ ${p.dprCap}${p.bloom ? ', soft bloom' : ''})`] as const), s.quality, 'quality');

    const range = (id: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string, key: keyof Settings) => {
      const input = el('input', { id, type: 'range', min, max, step, value });
      const out = el('output', { for: id }, fmt(value));
      input.addEventListener('input', () => {
        const v = Number(input.value);
        setText(out, fmt(v));
        this.cb.onSettingsChange({ [key]: v } as Partial<Settings>);
      });
      return el('span', { class: 'range' }, input, out);
    };
    const check = (id: string, value: boolean, key: keyof Settings) => {
      const input = el('input', { id, type: 'checkbox' });
      input.checked = value;
      input.addEventListener('change', () => this.cb.onSettingsChange({ [key]: input.checked } as Partial<Settings>));
      return input;
    };
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const fsOn = typeof document !== 'undefined' && !!document.fullscreenElement;
    const fsBtn = button(fsOn ? 'Leave fullscreen' : 'Enter fullscreen', () => this.cb.onToggleFullscreen(), { id: 'set-fullscreen', class: 'btn btn-mini' });

    f.append(
      section('Graphics'),
      row('Quality', quality, 'Low: thinner decoration, pixel ratio 1. High adds a soft bloom. Simulation is identical on every tier.'),
      row('Resolution scale', range('set-res', 0.5, 1, 0.05, s.resolutionScale, pct, 'resolutionScale')),
      row('Adaptive resolution', check('set-adaptive', s.adaptiveResolution, 'adaptiveResolution'), 'Lowers render scale to hold 30 fps.'),
      row('Show performance', check('set-show-perf', s.showPerformance, 'showPerformance'), 'Corner panel with fps, frame times, tier, draw calls and GPU, plus a Copy stats button for reports.'),
      row('Fullscreen', fsBtn, 'Browsers only allow fullscreen from a click; Esc leaves it.'),
      section('Audio'),
      row('Mute all', check('set-mute', s.muted, 'muted'), 'Genuine silence on every bus. All alerts are also shown on screen.'),
      row('Master volume', range('set-vol-master', 0, 1, 0.05, s.masterVolume, pct, 'masterVolume')),
      row('Music', range('set-vol-music', 0, 1, 0.05, s.musicVolume, pct, 'musicVolume')),
      row('Effects', range('set-vol-sfx', 0, 1, 0.05, s.sfxVolume, pct, 'sfxVolume')),
      row('Neural voice', range('set-vol-neural', 0, 1, 0.05, s.neuralVolume, pct, 'neuralVolume')),
      row('Ambience', range('set-vol-ambient', 0, 1, 0.05, s.ambientVolume, pct, 'ambientVolume')),
      section('Controls'),
      row('Mouse sensitivity', range('set-sens', 0.1, 5, 0.05, s.sensitivity, (v) => v.toFixed(2), 'sensitivity')),
      row('Invert Y', check('set-invert', s.invertY, 'invertY')),
      row('Field of view', range('set-fov', 65, 100, 1, s.fov, (v) => `${v}°`, 'fov')),
      row('Toggle sprint', check('set-toggle-sprint', s.toggleSprint, 'toggleSprint'), 'Press sprint once to run, again (or stop) to walk.'),
      section('Accessibility'),
      row('Reduced motion', check('set-motion', s.reducedMotion, 'reducedMotion'), 'Disables bob, sway, particles, flashes, fades and camera sweeps.'),
      row('Camera bob', check('set-bob', s.headBob, 'headBob')),
      row('Held link tool', check('set-viewmodel', s.toolViewModel, 'toolViewModel'), 'Shows the glowing organic link tool in your hand (visual only).'),
      row('Subtitle size', select<SubtitleSize>('set-subtitles', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], s.subtitleSize, 'subtitleSize')),
      row('High-contrast labels', check('set-contrast', s.highContrast, 'highContrast'), 'Port, flow and status labels on solid dark plates with bright text.'),
      row('Colour-blind-safe patterns', check('set-patterns', s.patterns, 'patterns'), 'Membranes carry a stripe pattern per resource; port labels always show a shape glyph.'),
      row('UI scale', range('set-ui-scale', 0.85, 1.25, 0.05, s.uiScale, pct, 'uiScale')),
      section('Keys'),
      this.keyTable(s),
    );
    this.settingsError.hidden = !storageError;
    if (storageError) setText(this.settingsError, `Settings could not be stored: ${storageError}`);
    if (focusedId) focusSafely(document.getElementById(focusedId));
  }

  private keyNotice!: HTMLElement;
  private lastSettings: Readonly<Settings> | null = null;
  private capture: { action: Action; button: HTMLButtonElement } | null = null;

  /** Remappable keys: click a key, press the new one; conflicts offer Swap / Cancel (spec §13.3). */
  private keyTable(s: Readonly<Settings>): HTMLElement {
    this.keyNotice = el('p', { class: 'notice key-notice', id: 'key-notice', role: 'status', 'aria-live': 'polite' });
    this.keyNotice.hidden = true;
    const table = el('div', { class: 'key-table', id: 'key-table', role: 'group', 'aria-label': 'Key bindings' });
    for (const a of ACTIONS) {
      const keys = s.bindings[a];
      const b = button(keyLabel(keys[0]), () => this.beginCapture(a, b), { id: `key-${a}`, class: 'btn btn-mini key-btn', 'aria-label': `${ACTION_LABELS[a]}: ${keyLabel(keys[0])}. Activate to change.` });
      table.append(el('div', { class: 'key-row' }, el('span', { class: 'key-action' }, ACTION_LABELS[a]), b, el('span', { class: 'key-alt' }, keys[1] ? `or ${keyLabel(keys[1])}` : '')));
    }
    table.append(el('div', { class: 'key-row' }, el('span', { class: 'key-action' }, 'Quick slots / pause'), el('span', { class: 'key-fixed' }, '1–8 · Esc (fixed)'), el('span', {})));
    return el('div', { class: 'keys' }, table, this.keyNotice, button('Reset keys', () => this.cb.onResetKeys(), { id: 'btn-reset-keys', class: 'btn btn-mini' }));
  }

  private beginCapture(action: Action, b: HTMLButtonElement): void {
    this.endCapture();
    this.capture = { action, button: b };
    b.classList.add('capturing');
    setText(b, 'Press a key…');
    this.showKeyNotice(`Press the new key for “${ACTION_LABELS[action]}” — Esc cancels.`);
    window.addEventListener('keydown', this.onCaptureKey, true);
  }

  private endCapture(): void {
    window.removeEventListener('keydown', this.onCaptureKey, true);
    const c = this.capture;
    if (c) {
      c.button.classList.remove('capturing');
      setText(c.button, keyLabel(this.lastSettings?.bindings[c.action][0]));
    }
    this.capture = null;
  }

  /** True while the settings panel is waiting for a key (Esc then cancels the capture only). */
  get capturingKey(): boolean {
    return this.capture !== null;
  }

  private readonly onCaptureKey = (e: KeyboardEvent): void => {
    const c = this.capture;
    if (!c) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.code === 'Escape') {
      this.endCapture();
      this.showKeyNotice('Unchanged.');
      return;
    }
    const action = c.action;
    this.endCapture();
    const r = this.cb.onRebind(action, e.code, false);
    if (r.ok) {
      this.showKeyNotice(`${ACTION_LABELS[action]}: ${keyLabel(e.code)}.`);
      return;
    }
    if (r.reason === 'reserved') {
      this.showKeyNotice(r.message);
      return;
    }
    // Conflict: offer Swap / Cancel; nothing changes until the player chooses.
    const code = e.code;
    const swap = button(`Swap with “${ACTION_LABELS[r.other]}”`, () => {
      this.cb.onRebind(action, code, true);
      this.showKeyNotice(`${ACTION_LABELS[action]}: ${keyLabel(code)} · ${ACTION_LABELS[r.other]} took the old key.`);
    }, { id: 'btn-key-swap', class: 'btn btn-mini' });
    const cancel = button('Cancel', () => {
      this.showKeyNotice('Unchanged.');
      focusSafely(document.getElementById(`key-${action}`));
    }, { id: 'btn-key-cancel', class: 'btn btn-mini' });
    this.keyNotice.replaceChildren(el('span', { id: 'key-conflict' }, r.message), ' ', swap, ' ', cancel);
    this.keyNotice.hidden = false;
    focusSafely(swap);
  };

  private showKeyNotice(text: string): void {
    // The table is re-rendered by the settings change; re-find the notice after it.
    queueMicrotask(() => {
      const n = document.getElementById('key-notice');
      if (!n) return;
      n.textContent = text;
      n.hidden = false;
    });
  }

  // ---------- credits ----------
  private buildCredits(): HTMLElement {
    return el(
      'section',
      { class: 'panel panel-center panel-credits', 'aria-label': 'Credits' },
      el('h2', {}, 'Credits'),
      el('p', {}, 'GUT FEELING — an original first-person biological factory game.'),
      el('p', {}, 'Design, code, procedural art and audio: the Gut Feeling team.'),
      el('h3', {}, 'Assets'),
      el('p', {}, 'Every model, texture, shader, icon, silhouette, scene, sound and piece of music is original and generated in code (procedural geometry, canvas-drawn glyphs, inline SVG, Web Audio synthesis). No third-party art, fonts or audio are bundled; resource glyphs use system fonts. The full register is in ASSETS.md.'),
      el('h3', {}, 'Software'),
      el('p', {}, 'three.js (MIT licence), Vite (MIT), TypeScript (Apache 2.0).'),
      el('p', { class: 'disclaimer', id: 'credits-disclaimer' }, 'A stylised fictional digestive ecosystem; not medical advice.'),
      el('p', { class: 'fineprint' }, 'Meals, events and recovery numbers are game balance, not health or nutrition guidance. If you are unwell, talk to a medical professional.'),
      button('Back', () => this.cb.onCloseCredits(), { id: 'btn-credits-back', class: 'btn btn-primary' }),
    );
  }

  // ---------- results (spec §11.1 failure, §11.2 victory stats) ----------
  private buildResults(): HTMLElement {
    this.resultsBody = el('div', { class: 'results-body', id: 'results-body' });
    return el('section', { class: 'panel panel-center panel-results', 'aria-label': 'Results', id: 'results' }, this.resultsBody);
  }

  renderResults(d: ResultsData): void {
    const parts: HTMLElement[] = [];
    parts.push(el('h2', { id: 'results-title' }, d.success ? 'The ecosystem held' : 'The ecosystem gave way'));
    parts.push(el('p', { class: 'tagline' }, d.success ? `Final test passed on attempt ${d.attempt}.` : `Attempt ${d.attempt}: ${d.weakest}.`));
    const list = el('ul', { class: 'readiness results-metrics', id: 'results-metrics' });
    for (const m of d.metrics) list.append(el('li', { class: m.ok ? 'ok' : 'warn', 'data-ok': m.ok ? '1' : '0' }, `${m.ok ? '✓' : '✗'} ${m.label}: ${m.value.toFixed(0)} (needs ${m.target})`));
    parts.push(list);
    if (d.success) {
      const stats = el('dl', { class: 'results-stats', id: 'results-stats' });
      for (const s of d.stats) stats.append(el('dt', {}, s.label), el('dd', {}, s.value));
      parts.push(stats);
      if (d.achievement) parts.push(el('p', { class: 'achievement', id: 'results-achievement' }, `✶ ${d.achievement}`));
      parts.push(
        el(
          'nav',
          { class: 'menu-row' },
          button('Continue ecosystem', () => this.cb.onContinueEcosystem(), { id: 'btn-continue-ecosystem', class: 'btn btn-primary' }),
          button('Main menu', () => this.cb.onMainMenu(), { id: 'btn-results-menu' }),
          button('Credits', () => this.cb.onCredits(), { id: 'btn-results-credits' }),
        ),
      );
    } else {
      parts.push(el('p', { class: 'fineprint' }, d.canRetry ? 'Retry restores the exact moment you pressed Begin (world, Biomass, AP and the host’s rhythm). Return to Building keeps the world as it is now, ends the test’s conditions and lets you strengthen the factory before trying again — as often as you like.' : 'The pre-test checkpoint for this run is not stored in this browser (it is kept per browser, not inside save files), so Retry is unavailable. Return to Building keeps the world as it is now; strengthen the factory and Begin again at the console.'));
      const retry = button('Retry from checkpoint', () => this.cb.onRetryFinale(), { id: 'btn-retry-finale', class: 'btn btn-primary' });
      retry.hidden = !d.canRetry;
      parts.push(
        el(
          'nav',
          { class: 'menu-row' },
          retry,
          button('Return to Building', () => this.cb.onReturnToBuilding(), { id: 'btn-return-building' }),
          button('Main menu', () => this.cb.onMainMenu(), { id: 'btn-results-menu' }),
        ),
      );
    }
    this.resultsBody.replaceChildren(...parts);
  }

  // ---------- ending (spec §11.2) ----------
  private buildEnding(): HTMLElement {
    this.endingLine = el('p', { class: 'ending-line', id: 'ending-line', 'aria-live': 'polite' });
    this.endingArt = el('div', { class: 'ending-art' });
    this.endingArt.innerHTML = ENDING_ART;
    this.endingTitle = el('h1', { class: 'title ending-title' }, 'GUT FEELING');
    this.endingSkip = button('Skip', () => this.cb.onSkipEnding(), { id: 'btn-skip-ending', class: 'btn ending-skip' });
    this.endingPanel = el('section', { class: 'panel panel-ending', 'aria-label': 'Ending', id: 'ending' }, this.endingArt, this.endingTitle, this.endingLine, this.endingSkip);
    return this.endingPanel;
  }

  /** Ending overlay beats, driven by the app's real-time ending director. */
  setEnding(beat: 'tour' | 'silhouette' | 'title', line: string | null, fade: number): void {
    this.endingPanel.dataset.beat = beat;
    this.endingPanel.style.setProperty('--fade', fade.toFixed(3));
    setText(this.endingLine, line ?? '');
    this.endingPanel.classList.toggle('reduced', this.reducedMotion);
  }

  // ---------- error ----------
  private buildError(): HTMLElement {
    this.errorText = el('p', { class: 'error-text', role: 'alert' });
    return el(
      'section',
      { class: 'panel panel-center', 'aria-label': 'Error' },
      el('h2', {}, 'Something went wrong'),
      this.errorText,
      el('div', { class: 'menu-row' }, button('Retry', () => this.cb.onRetryBoot(), { id: 'btn-retry', class: 'btn btn-primary' }), button('Reload page', () => this.cb.onReload())),
    );
  }

  showError(message: string): void {
    setText(this.errorText, message);
    this.show('error');
  }

  // ---------- context lost ----------
  private buildContextLost(): HTMLElement {
    const o = el(
      'section',
      { id: 'context-lost', class: 'overlay', role: 'alertdialog', 'aria-label': 'Graphics context lost' },
      el('h2', {}, 'Graphics paused'),
      (this.contextText = el('p', { id: 'context-lost-text' }, 'The browser reset the graphics context. The game is paused; waiting for it to come back…')),
      el('p', { class: 'fineprint' }, 'If the picture does not return in a few seconds, reload the page and choose Continue.'),
      button('Reload page', () => this.cb.onReload(), { id: 'btn-context-reload' }),
    );
    o.hidden = true;
    return o;
  }

  setContextText(text: string): void {
    setText(this.contextText, text);
  }

  setContextLost(lost: boolean): void {
    if (this.contextOverlay.hidden === lost) this.contextOverlay.hidden = !lost;
  }
}
