import type { Settings } from '../app/Settings';
import { QUALITY_PRESETS, type QualityLevel } from '../render/QualityPresets';
import { button, el, setText } from './dom';

export type ScreenId = 'boot' | 'menu' | 'intro' | 'pause' | 'settings' | 'credits' | 'error' | 'none';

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
  onCredits(): void;
  onCloseCredits(): void;
  onMainMenu(): void;
  onRetryBoot(): void;
  onReload(): void;
}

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
  /** Story replay from the main menu: no session is started; ends with "Back to menu". */
  storyOnly = false;
  private settingsForm!: HTMLFormElement;
  private settingsError!: HTMLElement;
  private readonly contextOverlay: HTMLElement;
  reducedMotion = false;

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
    first?.focus({ preventScroll: true });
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
        button('New Game', () => this.cb.onNewGame(), { id: 'btn-new-game' }),
        button('Settings', () => this.cb.onOpenSettings(), { id: 'btn-settings' }),
        button('Credits', () => this.cb.onCredits(), { id: 'btn-credits' }),
        button('Story', () => this.cb.onStory(), { id: 'btn-story' }),
      ),
      el('p', { class: 'fineprint' }, 'This build has no save slots yet; Continue appears once a valid save exists.'),
    );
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
      el('p', { class: 'fineprint' }, 'Mouse look · WASD move · Shift sprint · Space jump · F link · B grow · E inspect · Esc pause and release the cursor'),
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
    if (last) (this.storyOnly ? this.introStoryBack : this.introEnter).focus({ preventScroll: true });
    else this.introTimer = window.setTimeout(() => this.advanceIntro(), 4500);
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
      el('p', {}, 'Return to the main menu? This run has no save yet and will end.'),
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
        button('Settings', () => this.cb.onOpenSettings(), { id: 'btn-pause-settings' }),
        button('Main menu', () => {
          this.confirmRow.hidden = false;
          this.confirmRow.querySelector('button')?.focus();
        }, { id: 'btn-main-menu' }),
      ),
      this.confirmRow,
      this.pauseNotice,
      el('p', { class: 'fineprint' }, 'The simulation is frozen while paused.'),
    );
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
    const f = this.settingsForm;
    f.replaceChildren();
    const row = (label: string, control: HTMLElement, hint?: string) =>
      el('label', { class: 'setting' }, el('span', { class: 'setting-label' }, label), control, hint ? el('small', {}, hint) : null);

    const quality = el('select', { id: 'set-quality' });
    for (const p of Object.values(QUALITY_PRESETS)) {
      const o = el('option', { value: p.level }, `${p.label} (pixel ratio ≤ ${p.dprCap})`);
      if (p.level === s.quality) o.selected = true;
      quality.append(o);
    }
    quality.addEventListener('change', () => this.cb.onSettingsChange({ quality: quality.value as QualityLevel }));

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

    f.append(
      row('Quality', quality, 'Lower tiers cap pixel density and thin decoration; simulation is unaffected.'),
      row('Resolution scale', range('set-res', 0.5, 1, 0.05, s.resolutionScale, (v) => `${Math.round(v * 100)}%`, 'resolutionScale')),
      row('Adaptive resolution', check('set-adaptive', s.adaptiveResolution, 'adaptiveResolution'), 'Lowers render scale to hold 30 fps.'),
      row('Mouse sensitivity', range('set-sens', 0.1, 5, 0.05, s.sensitivity, (v) => v.toFixed(2), 'sensitivity')),
      row('Invert Y', check('set-invert', s.invertY, 'invertY')),
      row('Field of view', range('set-fov', 65, 100, 1, s.fov, (v) => `${v}°`, 'fov')),
      row('Camera bob', check('set-bob', s.headBob, 'headBob')),
      row('Reduced motion', check('set-motion', s.reducedMotion, 'reducedMotion'), 'Disables bob, sway, fades and camera sweeps.'),
    );
    this.settingsError.hidden = !storageError;
    if (storageError) setText(this.settingsError, `Settings could not be stored: ${storageError}`);
  }

  // ---------- credits ----------
  private buildCredits(): HTMLElement {
    return el(
      'section',
      { class: 'panel panel-center', 'aria-label': 'Credits' },
      el('h2', {}, 'Credits'),
      el('p', {}, 'GUT FEELING — an original first-person biological factory game.'),
      el('p', {}, 'Design, code and procedural art: the Gut Feeling team.'),
      el('p', {}, 'Built with three.js (MIT licence), Vite and TypeScript.'),
      el('p', { class: 'fineprint' }, 'A stylised fictional digestive ecosystem; not medical advice.'),
      button('Back', () => this.cb.onCloseCredits(), { id: 'btn-credits-back', class: 'btn btn-primary' }),
    );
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
      el('p', {}, 'The browser reset the graphics context. The game is paused and nothing was lost; waiting for it to come back…'),
      button('Reload page', () => this.cb.onReload(), { id: 'btn-context-reload' }),
    );
    o.hidden = true;
    return o;
  }

  setContextLost(lost: boolean): void {
    if (this.contextOverlay.hidden === lost) this.contextOverlay.hidden = !lost;
  }
}
