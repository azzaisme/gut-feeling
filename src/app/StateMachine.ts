/**
 * Top-level screen/state machine (spec §15.1):
 * BOOT → MENU → INTRO → PLAYING; PLAYING ↔ PAUSED/PANEL; PLAYING → FINALE → (ENDING →) RESULTS →
 * SANDBOX or MENU; a failed final test's RESULTS → FINALE (retry from checkpoint) or PLAYING
 * (return to building). FINALE and SANDBOX pause and open panels like PLAYING and return to
 * themselves. ENDING is the real-time tour after a win (not ticking, no player control).
 */
export type AppState =
  | 'BOOT'
  | 'MENU'
  | 'INTRO'
  | 'PLAYING'
  | 'PAUSED'
  | 'PANEL'
  | 'FINALE'
  | 'RESULTS'
  | 'SANDBOX'
  | 'ENDING'
  | 'ERROR';

const TRANSITIONS: Readonly<Record<AppState, readonly AppState[]>> = {
  BOOT: ['MENU', 'ERROR'],
  // A loaded save resumes in the state it was saved in: play, a running final test, its results.
  MENU: ['INTRO', 'PLAYING', 'FINALE', 'SANDBOX', 'RESULTS', 'ERROR'],
  INTRO: ['PLAYING', 'MENU', 'ERROR'],
  PLAYING: ['PAUSED', 'PANEL', 'FINALE', 'ERROR'],
  PAUSED: ['PLAYING', 'FINALE', 'SANDBOX', 'PANEL', 'MENU', 'RESULTS', 'ERROR'],
  PANEL: ['PLAYING', 'FINALE', 'SANDBOX', 'PAUSED', 'ERROR'],
  FINALE: ['PAUSED', 'PANEL', 'RESULTS', 'ENDING', 'ERROR'],
  ENDING: ['RESULTS', 'ERROR'],
  RESULTS: ['SANDBOX', 'MENU', 'PLAYING', 'FINALE', 'ERROR'],
  SANDBOX: ['PAUSED', 'PANEL', 'MENU', 'ERROR'],
  ERROR: ['BOOT', 'MENU'],
};

/** States in which the fixed simulation clock advances. */
export const TICKING_STATES: ReadonlySet<AppState> = new Set<AppState>(['PLAYING', 'FINALE', 'SANDBOX']);
/** States in which first-person input drives the player. */
export const CONTROL_STATES: ReadonlySet<AppState> = new Set<AppState>(['PLAYING', 'FINALE', 'SANDBOX']);

export function canTransition(from: AppState, to: AppState): boolean {
  return TRANSITIONS[from].includes(to);
}

export type StateListener = (to: AppState, from: AppState) => void;

export class StateMachine {
  private current: AppState = 'BOOT';
  private previousState: AppState = 'BOOT';
  private listeners = new Set<StateListener>();

  get state(): AppState {
    return this.current;
  }

  get previous(): AppState {
    return this.previousState;
  }

  /** Returns false (and changes nothing) for an illegal transition. */
  go(to: AppState): boolean {
    const from = this.current;
    if (from === to) return true;
    if (!canTransition(from, to)) return false;
    this.previousState = from;
    this.current = to;
    for (const l of this.listeners) l(to, from);
    return true;
  }

  onChange(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get ticking(): boolean {
    return TICKING_STATES.has(this.current);
  }
}
