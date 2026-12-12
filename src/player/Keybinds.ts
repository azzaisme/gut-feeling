/**
 * Remappable keybinds (spec §13.3): pure rules for rebinding with conflict handling, validation of
 * stored bindings and human-readable key names. Bindings are `KeyboardEvent.code` values (layout
 * independent). Each action has a primary key (remappable) and an optional secondary key.
 */
import { DEFAULT_BINDINGS, SLOT_KEYS, type Action } from './Input';

export type Bindings = Record<Action, readonly string[]>;

export const ACTIONS = Object.keys(DEFAULT_BINDINGS) as Action[];

export const ACTION_LABELS: Readonly<Record<Action, string>> = {
  forward: 'Move forward',
  back: 'Move back',
  left: 'Move left',
  right: 'Move right',
  sprint: 'Sprint',
  jump: 'Jump',
  interact: 'Interact / inspect',
  link: 'Link / membrane tool',
  catalogue: 'Build catalogue',
  rotate: 'Rotate ghost / reinforced link',
  demolish: 'Demolish',
  undo: 'Undo',
  journal: 'Neural log',
  map: 'Regional map',
  diagnostics: 'Diagnostics overlay',
  flows: 'Show flows (hold)',
  blueprint: 'Blueprint tool',
  emergency: 'Accept emergency dispatch',
  adaptations: 'Neural adaptations',
};

/** Keys that cannot be bound: Esc always gives control back; 1–8 are the quick slots; F3 perf. */
export const RESERVED_CODES: ReadonlySet<string> = new Set(['Escape', 'F3', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ContextMenu', ...SLOT_KEYS]);

const CODE_RE = /^[A-Za-z0-9]{1,24}$/;

export function defaultBindings(): Bindings {
  const out = {} as Record<Action, readonly string[]>;
  for (const a of ACTIONS) out[a] = [...DEFAULT_BINDINGS[a]];
  return out;
}

/** Validate untrusted stored bindings: unknown actions dropped, invalid codes or duplicates → default. */
export function sanitizeBindings(raw: unknown): Bindings {
  const out = defaultBindings();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  const used = new Map<string, Action>();
  const candidate = {} as Record<Action, string[]>;
  for (const a of ACTIONS) {
    const v = r[a];
    const list = Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string' && CODE_RE.test(c) && !RESERVED_CODES.has(c)).slice(0, 2) : null;
    candidate[a] = list && list.length ? list : [...DEFAULT_BINDINGS[a]];
  }
  // A code may belong to one action only; on a clash the stored set is not trusted at all.
  for (const a of ACTIONS) {
    for (const c of candidate[a]) {
      const owner = used.get(c);
      if (owner && owner !== a) return out;
      used.set(c, a);
    }
  }
  for (const a of ACTIONS) out[a] = candidate[a];
  return out;
}

export function actionForCode(b: Bindings, code: string): Action | null {
  for (const a of ACTIONS) if (b[a].includes(code)) return a;
  return null;
}

export type RebindResult =
  | { ok: true; bindings: Bindings }
  | { ok: false; reason: 'reserved'; message: string }
  | { ok: false; reason: 'conflict'; other: Action; message: string };

/**
 * Bind `code` as the primary key of `action`. When another action uses it, nothing changes unless
 * `swap` is set: then the other action takes this action's previous primary key in its place.
 */
export function rebind(b: Bindings, action: Action, code: string, swap = false): RebindResult {
  if (RESERVED_CODES.has(code) || !CODE_RE.test(code)) return { ok: false, reason: 'reserved', message: `${keyLabel(code)} is reserved (Esc always pauses, 1–8 are quick slots).` };
  const other = actionForCode(b, code);
  const next = { ...b } as Record<Action, readonly string[]>;
  const prev = b[action][0];
  if (other && other !== action) {
    if (!swap) return { ok: false, reason: 'conflict', other, message: `${keyLabel(code)} is already used by “${ACTION_LABELS[other]}”.` };
    const replaced = b[other].map((c) => (c === code ? prev : c)).filter((c): c is string => !!c);
    // If our previous key was also our other action's secondary, avoid a duplicate.
    next[other] = Array.from(new Set(replaced));
    if (!next[other].length) next[other] = [prev ?? code];
  }
  const rest = b[action].slice(1).filter((c) => c !== code);
  next[action] = [code, ...rest].slice(0, 2);
  return { ok: true, bindings: next };
}

const NAMED: Record<string, string> = {
  Space: 'Space',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Tab: 'Tab',
  Enter: 'Enter',
  Backspace: 'Backspace',
  CapsLock: 'Caps Lock',
  Escape: 'Esc',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
};

export function keyLabel(code: string | undefined): string {
  if (!code) return '—';
  if (NAMED[code]) return NAMED[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/** Short label of an action's primary key (HUD hints). */
export function primaryLabel(b: Bindings, a: Action): string {
  return keyLabel(b[a][0]);
}
