import { el } from './dom';

/** Minimal in-world HUD: crosshair and a controls hint that fades after first movement. */
export class Hud {
  readonly root: HTMLElement;
  private readonly hint: HTMLElement;
  private hintHidden = false;

  constructor(parent: HTMLElement) {
    this.hint = el('p', { class: 'hud-hint' }, 'WASD move · Shift sprint · Space jump · Esc pause');
    this.root = el('div', { id: 'hud', 'aria-hidden': 'true' }, el('div', { class: 'crosshair' }), this.hint);
    this.root.hidden = true;
    parent.append(this.root);
  }

  setVisible(v: boolean): void {
    if (this.root.hidden === v) this.root.hidden = !v;
  }

  resetHint(): void {
    this.hintHidden = false;
    this.hint.classList.remove('faded');
  }

  fadeHint(): void {
    if (this.hintHidden) return;
    this.hintHidden = true;
    this.hint.classList.add('faded');
  }
}
