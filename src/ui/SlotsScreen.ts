/**
 * Save slots screen (spec §13.1, §16): New Game slot choice, Load (main menu and pause) and Save
 * (pause). Shows slot metadata (stage, play time, last saved), success/failure feedback, Export /
 * Import / Delete, and says plainly that saves live in this browser only.
 */
import type { SlotMeta } from '../persistence/Backends';
import type { SlotId, SlotInfo } from '../persistence/SaveStore';
import { button, el, setText, focusSafely } from './dom';

export type SlotsMode = 'new' | 'load' | 'save';
export type SlotAction = 'new' | 'load' | 'save' | 'export' | 'import' | 'delete';

export interface SlotsCallbacks {
  onSlotAction(mode: SlotsMode, action: SlotAction, slot: SlotId, file?: File): void;
  onCloseSlots(): void;
}

export interface SlotsView {
  mode: SlotsMode;
  slots: SlotInfo[];
  /** The manual slot the running session belongs to (pause), if any. */
  current: SlotId | null;
  persistent: boolean;
  note: string | null;
  /** Loading replaces a running session: ask first. */
  inRun: boolean;
}

const TITLES: Record<SlotsMode, string> = { new: 'New game — choose a slot', load: 'Load a save', save: 'Save the game' };

export function playtime(t: number): string {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min ${s} s`;
}

export function ago(iso: string, now = Date.now()): string {
  const d = Math.max(0, now - Date.parse(iso)) / 1000;
  if (d < 45) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function describeMeta(m: SlotMeta): string {
  const status = m.sandbox ? 'sandbox' : m.finale === 'forecast' || m.finale === 'running' ? 'final test in progress' : m.finale === 'won' ? 'final test passed' : m.finale === 'failed' ? 'final test failed' : `Stage ${m.stage}`;
  const when = new Date(m.savedAt);
  const stamp = Number.isNaN(when.getTime()) ? '' : when.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `${m.sandbox || m.finale !== 'idle' ? `Stage ${m.stage} · ${status}` : status} · ${playtime(m.playtime)} played · saved ${stamp} (${ago(m.savedAt)})`;
}

export const STORAGE_NOTICE = 'Saves are stored in this browser only, for this site. Clearing site data, private browsing or a different browser/computer will not have them — use Export to keep a copy.';

export class SlotsScreen {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly list: HTMLElement;
  private readonly status: HTMLElement;
  private readonly note: HTMLElement;
  private readonly confirm: HTMLElement;
  private readonly file: HTMLInputElement;
  private importTarget: SlotId | null = null;
  private view: SlotsView | null = null;

  constructor(private readonly cb: SlotsCallbacks) {
    this.title = el('h2', { id: 'slots-title' }, 'Saves');
    this.list = el('ul', { class: 'slot-list', id: 'slot-list' });
    this.status = el('p', { class: 'slot-status', id: 'slot-status', role: 'status', 'aria-live': 'polite' });
    this.note = el('p', { class: 'notice', id: 'slot-note' });
    this.note.hidden = true;
    this.confirm = el('div', { class: 'confirm-row', id: 'slot-confirm' });
    this.confirm.hidden = true;
    this.file = el('input', { type: 'file', accept: '.json,application/json', id: 'slot-import-file', class: 'visually-hidden', tabindex: -1, 'aria-hidden': 'true' });
    this.file.addEventListener('change', () => {
      const f = this.file.files?.[0];
      const slot = this.importTarget;
      this.file.value = '';
      if (f && slot && this.view) this.cb.onSlotAction(this.view.mode, 'import', slot, f);
    });
    this.root = el(
      'section',
      { class: 'panel panel-center panel-slots', 'aria-label': 'Save slots', id: 'slots' },
      this.title,
      el('p', { class: 'fineprint', id: 'slot-storage-notice' }, STORAGE_NOTICE),
      this.note,
      this.list,
      this.confirm,
      this.status,
      this.file,
      el('div', { class: 'menu-row' }, button('Back', () => this.cb.onCloseSlots(), { id: 'btn-slots-back', class: 'btn btn-primary' })),
    );
  }

  get mode(): SlotsMode | null {
    return this.view?.mode ?? null;
  }

  render(v: SlotsView): void {
    const focused = (document.activeElement as HTMLElement | null)?.id ?? '';
    this.view = v;
    setText(this.title, TITLES[v.mode]);
    if (v.note || !v.persistent) {
      setText(this.note, v.note ?? 'Saving to disk is unavailable in this browser: saves last until this tab closes. Use Export to keep a copy.');
      this.note.hidden = false;
    } else this.note.hidden = true;
    this.confirm.hidden = true;
    const rows: HTMLElement[] = [];
    for (const s of v.slots) {
      if (v.mode === 'new' && (s.slot === 'autosave' || s.slot === 'checkpoint')) continue;
      if (v.mode === 'save' && s.slot === 'checkpoint') continue;
      const manual = s.slot === 'slot1' || s.slot === 'slot2' || s.slot === 'slot3';
      const desc = s.meta ? describeMeta(s.meta) : 'Empty';
      const label = `${s.label}${v.current === s.slot ? ' · this run' : ''}`;
      const actions: HTMLElement[] = [];
      if (v.mode === 'new' && manual) {
        actions.push(button(s.meta ? 'Start here (overwrite)' : 'Start here', () => this.ask(s, 'new', s.meta ? `Start a new game in ${s.label}? This replaces “${desc}”.` : null, 'Yes, start here'), { class: 'btn btn-primary', id: `slot-new-${s.slot}` }));
      }
      if (v.mode === 'save' && manual) {
        const overwrite = !!s.meta && v.current !== s.slot;
        actions.push(button(s.meta ? 'Save here' : 'Save here', () => this.ask(s, 'save', overwrite ? `Overwrite ${s.label}? It holds “${desc}”.` : null, 'Yes, overwrite'), { class: 'btn btn-primary', id: `slot-save-${s.slot}` }));
      }
      if (v.mode === 'load' && s.slot !== 'checkpoint') {
        const b = button('Load', () => this.ask(s, 'load', v.inRun ? `Load ${s.label} (“${desc}”)? Progress in this run since your last save will be lost.` : null, 'Yes, load'), { class: 'btn btn-primary', id: `slot-load-${s.slot}` });
        b.disabled = !s.meta;
        actions.push(b);
      }
      if (v.mode !== 'new') {
        const ex = button('Export', () => this.cb.onSlotAction(v.mode, 'export', s.slot), { class: 'btn btn-mini', id: `slot-export-${s.slot}`, title: 'Download this save as a JSON file' });
        ex.disabled = !s.meta;
        actions.push(ex);
      }
      if (v.mode === 'load' && manual) {
        actions.push(button('Import…', () => this.ask(s, 'import', s.meta ? `Import a file into ${s.label}? A valid file replaces “${desc}”; an invalid one changes nothing.` : null, 'Choose file…'), { class: 'btn btn-mini', id: `slot-import-${s.slot}`, title: 'Load a JSON save file into this slot' }));
        const del = button('Delete', () => this.ask(s, 'delete', `Delete ${s.label} (“${desc}”)? This cannot be undone.`, 'Yes, delete'), { class: 'btn btn-mini', id: `slot-delete-${s.slot}` });
        del.disabled = !s.meta;
        actions.push(del);
      }
      if (s.slot === 'checkpoint') {
        rows.push(el('li', { class: 'slot-row slot-info', 'data-slot': s.slot }, el('div', { class: 'slot-text' }, el('strong', {}, label), el('span', { class: 'slot-meta' }, s.meta ? `${describeMeta(s.meta)} — used by Retry` : 'Empty — taken when you Begin the final test')), el('div', { class: 'slot-actions' }, ...actions)));
        continue;
      }
      rows.push(el('li', { class: `slot-row${s.meta ? '' : ' empty'}`, 'data-slot': s.slot }, el('div', { class: 'slot-text' }, el('strong', {}, label), el('span', { class: 'slot-meta', id: `slot-meta-${s.slot}` }, desc)), el('div', { class: 'slot-actions' }, ...actions)));
    }
    this.list.replaceChildren(...rows);
    const again = focused ? document.getElementById(focused) : null;
    if (again && this.root.contains(again) && !(again as HTMLButtonElement).disabled) focusSafely(again);
  }

  /** Inline confirmation (no modal dialogs); `question` null = act immediately. */
  private ask(s: SlotInfo, action: SlotAction, question: string | null, yes: string): void {
    const mode = this.view?.mode;
    if (!mode) return;
    const go = () => {
      this.confirm.hidden = true;
      if (action === 'import') {
        this.importTarget = s.slot;
        this.file.click();
      } else this.cb.onSlotAction(mode, action, s.slot);
    };
    if (!question) {
      go();
      return;
    }
    const yesBtn = button(yes, go, { id: 'btn-slot-confirm', class: action === 'delete' ? 'btn btn-danger' : 'btn btn-primary' });
    this.confirm.replaceChildren(
      el('p', { id: 'slot-confirm-text' }, question),
      el('div', { class: 'menu-row' }, yesBtn, button('Cancel', () => {
        this.confirm.hidden = true;
      }, { id: 'btn-slot-cancel' })),
    );
    this.confirm.hidden = false;
    focusSafely(yesBtn);
  }

  /** Success/failure feedback (role=status; failures also styled as warnings). */
  setStatus(text: string | null, bad = false): void {
    setText(this.status, text ?? '');
    this.status.classList.toggle('bad', bad);
    this.status.dataset.result = text ? (bad ? 'fail' : 'ok') : '';
  }
}
