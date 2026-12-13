/**
 * Autosave cadence (spec §16): every 60 simulated seconds, on every stage transition, when the
 * final test starts and when it ends (won or failed), and on a manual exit to the menu. The app
 * asks only at a transaction boundary — between ticks (commands are atomic and applied at the start
 * of a tick) and with no write already running — so a half-applied command is never saved. Pure: no
 * storage, no DOM.
 */
import type { WorldState } from '../sim/WorldState';

export const AUTOSAVE_INTERVAL = 60;

export type AutosaveReason = 'interval' | 'stage' | 'finale-start' | 'finale-result' | 'menu-exit' | 'context-lost';

export class AutosavePolicy {
  private lastTime = 0;
  private lastStage = 1;
  private lastFinale = 'idle';
  private armed = false;

  constructor(readonly interval = AUTOSAVE_INTERVAL) {}

  /** Start counting from this state (new game, load, retry). */
  reset(state: Readonly<WorldState>): void {
    this.lastTime = state.time;
    this.lastStage = state.stage;
    this.lastFinale = state.finale.status;
    this.armed = true;
  }

  /**
   * The reason an autosave is due now, or null. `boundary` must be true only between ticks with
   * no write in flight; otherwise nothing is due (it is retried on
   * the next boundary, so no trigger is lost).
   */
  due(state: Readonly<WorldState>, boundary: boolean): AutosaveReason | null {
    if (!this.armed || !boundary) return null;
    const f = state.finale.status;
    if (f !== this.lastFinale) {
      const prev = this.lastFinale;
      if ((f === 'forecast' || f === 'running') && prev !== 'forecast' && prev !== 'running') return 'finale-start';
      if (f === 'won' || f === 'failed') return 'finale-result';
      // forecast → running and failed → idle (Return to Building) are not save points of their own.
      this.lastFinale = f;
    }
    if (state.stage !== this.lastStage) return 'stage';
    if (state.time - this.lastTime >= this.interval - 1e-9) return 'interval';
    return null;
  }

  /** Record that a save for `state` was taken (successful or not: failures are not retried every tick). */
  taken(state: Readonly<WorldState>): void {
    this.lastTime = state.time;
    this.lastStage = state.stage;
    this.lastFinale = state.finale.status;
  }
}
