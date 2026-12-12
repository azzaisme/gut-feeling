import { SIM } from '../data/balance';
import { machineDef } from '../data/machines';
import { runColonies } from './Colonies';
import { COMMAND_HANDLERS, type GameCommand } from './Commands';
import { CommandQueue, type EnqueueResult } from './CommandQueue';
import { runEnvironment, runIntegrity } from './Environment';
import { runHost } from './HostDirector';
import { runImmunity } from './Immunity';
import { runPathogens } from './Pathogens';
import { runTransfers } from './Network';
import { runAutomation } from './Automation';
import { ADAPTATION_EFFECTS } from '../data/upgrades';
import { hasAdaptation } from './Adaptations';
import { runProgression } from './Progression';
import { noteCommand } from './Finale';
import { encodeSave } from './SaveCodec';
import { Random } from './Random';
import { runRecipes, type RecipeTickResult } from './Recipes';
import type { WorldState } from './WorldState';

/** Base shape of every player command. */
export interface Command {
  type: string;
}

export type CommandResult =
  | { seq: number; type: string; ok: true; entity?: string }
  | { seq: number; type: string; ok: false; reason: string };

/** `null` = success, string = rejection reason, `{ entity }` = success that created an entity. */
export type HandlerResult = string | null | { entity: string };

/**
 * A handler validates first and only then mutates, so a rejected command leaves state unchanged
 * (atomic commit-or-no-change, spec §15.2).
 */
export type CommandHandler = (state: WorldState, command: Command, rng: Random) => HandlerResult;

export type TickPhase = 'commands' | 'maturation' | 'transfers' | 'recipes' | 'ecology' | 'objectives';

/** Tick order from spec §7.1 (steps 1–6). */
export const TICK_ORDER: readonly TickPhase[] = ['commands', 'maturation', 'transfers', 'recipes', 'ecology', 'objectives'];

/** Compact read-only view published to render/UI after every tick. */
export interface SimView {
  readonly tick: number;
  readonly time: number;
  readonly stage: number;
  readonly biomass: number;
  readonly ap: number;
  readonly lastCommandResults: readonly CommandResult[];
}

export interface SimulationOptions {
  /** Defaults to the game's command handlers. */
  handlers?: Readonly<Record<string, CommandHandler>>;
  /** Optional observer for diagnostics/tests; must not mutate state. */
  onPhase?: (phase: TickPhase, state: Readonly<WorldState>) => void;
}

export const GAME_HANDLERS = COMMAND_HANDLERS as unknown as Readonly<Record<string, CommandHandler>>;

export class Simulation {
  static readonly DT = SIM.dt;
  readonly queue = new CommandQueue<Command>();
  private readonly rng: Random;
  private readonly handlers: Readonly<Record<string, CommandHandler>>;
  private readonly onPhase: SimulationOptions['onPhase'];
  private results: CommandResult[] = [];
  private currentView: SimView;
  private recipeResult: RecipeTickResult | null = null;
  /** Every command result since the last drain (UI feedback, including pause-time commands). */
  private resultLog: CommandResult[] = [];
  /**
   * Immutable pre-test checkpoint (spec §11.1), encoded the moment a StartFinale command commits:
   * world, currencies and RNG exactly as the player confirmed. The owner keeps it across retries.
   */
  checkpoint: string | null = null;

  constructor(readonly state: WorldState, opts: SimulationOptions = {}) {
    this.rng = new Random(state.rng);
    this.handlers = opts.handlers ?? GAME_HANDLERS;
    this.onPhase = opts.onPhase;
    this.currentView = this.buildView();
  }

  enqueue(command: Command | GameCommand): EnqueueResult {
    return this.queue.enqueue(command);
  }

  get view(): SimView {
    return this.currentView;
  }

  /** Results produced since the last call (for UI toasts). */
  drainResults(): CommandResult[] {
    const r = this.resultLog;
    this.resultLog = [];
    return r;
  }

  /**
   * Apply queued commands at a transaction boundary without advancing time (spec §15.2: panel
   * operations validate while the simulation is paused).
   */
  applyPending(): readonly CommandResult[] {
    this.applyCommands();
    this.currentView = this.buildView();
    return this.results;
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
    const s = this.state;
    switch (phase) {
      case 'commands':
        // Step 1: commands, event state, host inputs to designated collectors.
        this.applyCommands();
        runHost(s, this.rng);
        return;
      case 'maturation':
        // Step 2: maturation and operational multipliers from last tick's regional conditions.
        const germ = hasAdaptation(s, 'rapidGermination') ? ADAPTATION_EFFECTS.rapidGermination : 1;
        for (const m of Object.values(s.machines)) {
          if (m.maturation < 1) {
            const secs = machineDef(m.defId).maturationSeconds * germ;
            m.maturation = secs <= 0 ? 1 : Math.min(1, m.maturation + Simulation.DT / secs);
          }
        }
        runIntegrity(s);
        return;
      case 'transfers':
        // Regulator control signals (spec §10) decide valve states before the transfer snapshot.
        runAutomation(s);
        runTransfers(s);
        return;
      case 'recipes':
        this.recipeResult = runRecipes(s);
        return;
      case 'ecology': {
        const rr = this.recipeResult ?? { colonies: [], absorbed: new Map(), gas: new Map() };
        runColonies(s, rr.colonies);
        // Patches (growth, suppression, coats, spread) and immune orders, then the regional state
        // whose P is the sum of the updated patches (spec §7.1 step 5, committed together).
        runPathogens(s, rr);
        runImmunity(s);
        runEnvironment(s, rr);
        this.recipeResult = null;
        return;
      }
      case 'objectives':
        runProgression(s);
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
      let r: HandlerResult;
      try {
        r = handler(this.state, command, this.rng);
      } catch (err) {
        r = err instanceof Error ? err.message : String(err);
      }
      if (r === null) results.push({ seq, type: command.type, ok: true });
      else if (typeof r === 'string') results.push({ seq, type: command.type, ok: false, reason: r });
      else results.push({ seq, type: command.type, ok: true, entity: r.entity });
      if (typeof r !== 'string') {
        noteCommand(this.state, command.type);
        if (command.type === 'StartFinale') {
          // The live RNG is folded into the state first so the checkpoint restores it exactly.
          this.state.rng = this.rng.getState();
          this.checkpoint = encodeSave(this.state);
        }
      }
    }
    this.results = results;
    if (results.length) this.resultLog.push(...results);
  }

  private buildView(): SimView {
    return Object.freeze({
      tick: this.state.tick,
      time: this.state.time,
      stage: this.state.stage,
      biomass: this.state.biomass,
      ap: this.state.adaptationPoints,
      lastCommandResults: Object.freeze(this.results.slice()),
    });
  }
}
