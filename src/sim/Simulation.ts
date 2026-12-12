import { CommandQueue, type EnqueueResult } from './CommandQueue';
import { Random } from './Random';
import type { WorldState } from './WorldState';

/** Base shape of every player command (PlaceMachine, ConnectPorts, ... arrive in later milestones). */
export interface Command {
  type: string;
}

export type CommandResult =
  | { seq: number; type: string; ok: true }
  | { seq: number; type: string; ok: false; reason: string };

/**
 * A handler validates first and only then mutates, so a rejected command leaves state unchanged
 * (atomic commit-or-no-change, spec §15.2). It returns `null` on success or a rejection reason.
 */
export type CommandHandler = (state: WorldState, command: Command, rng: Random) => string | null;

export type TickPhase =
  | 'commands'
  | 'maturation'
  | 'transfers'
  | 'recipes'
  | 'ecology'
  | 'objectives';

/** Tick order from spec §7.1 (steps 1–6). */
export const TICK_ORDER: readonly TickPhase[] = [
  'commands',
  'maturation',
  'transfers',
  'recipes',
  'ecology',
  'objectives',
];

/** Compact read-only view published to render/UI after every tick. */
export interface SimView {
  readonly tick: number;
  readonly time: number;
  readonly stage: number;
  readonly biomass: number;
  readonly lastCommandResults: readonly CommandResult[];
}

export interface SimulationOptions {
  handlers?: Readonly<Record<string, CommandHandler>>;
  /** Optional observer for diagnostics/tests; must not mutate state. */
  onPhase?: (phase: TickPhase, state: Readonly<WorldState>) => void;
}

export class Simulation {
  static readonly DT = 0.25;
  readonly queue = new CommandQueue<Command>();
  private readonly rng: Random;
  private readonly handlers: Readonly<Record<string, CommandHandler>>;
  private readonly onPhase: SimulationOptions['onPhase'];
  private results: CommandResult[] = [];
  private currentView: SimView;

  constructor(readonly state: WorldState, opts: SimulationOptions = {}) {
    this.rng = new Random(state.rng);
    this.handlers = opts.handlers ?? {};
    this.onPhase = opts.onPhase;
    this.currentView = this.buildView();
  }

  enqueue(command: Command): EnqueueResult {
    return this.queue.enqueue(command);
  }

  get view(): SimView {
    return this.currentView;
  }

  /** Advance exactly one fixed step (dt = 0.25 s). */
  tick(): SimView {
    for (const phase of TICK_ORDER) {
      this.runPhase(phase);
      this.onPhase?.(phase, this.state);
    }
    this.state.tick += 1;
    this.state.time = this.state.tick * Simulation.DT;
    this.state.rng = this.rng.getState();
    this.currentView = this.buildView();
    return this.currentView;
  }

  private runPhase(phase: TickPhase): void {
    switch (phase) {
      case 'commands':
        this.applyCommands();
        return;
      // Phases 2–6 are filled in by later milestones (maturation, network transfers,
      // atomic recipes, colonies/environment, objectives). They are intentionally empty in M0.
      case 'maturation':
      case 'transfers':
      case 'recipes':
      case 'ecology':
      case 'objectives':
        return;
    }
  }

  private applyCommands(): void {
    const results: CommandResult[] = [];
    for (const { seq, command } of this.queue.drain()) {
      const handler = this.handlers[command.type];
      if (!handler) {
        results.push({ seq, type: command.type, ok: false, reason: `unknown command ${command.type}` });
        continue;
      }
      let reason: string | null;
      try {
        reason = handler(this.state, command, this.rng);
      } catch (err) {
        reason = err instanceof Error ? err.message : String(err);
      }
      results.push(reason === null ? { seq, type: command.type, ok: true } : { seq, type: command.type, ok: false, reason });
    }
    this.results = results;
  }

  private buildView(): SimView {
    return Object.freeze({
      tick: this.state.tick,
      time: this.state.time,
      stage: this.state.stage,
      biomass: this.state.biomass,
      lastCommandResults: Object.freeze(this.results.slice()),
    });
  }
}
