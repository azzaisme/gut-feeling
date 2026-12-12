/**
 * Bounded FIFO of player commands. Commands are queued by UI/tools and applied by the
 * simulation at the start of the next tick (spec §7.1 step 1, §15.2). Never mutates state itself.
 */
export interface QueuedCommand<C> {
  readonly seq: number;
  readonly command: C;
}

export type EnqueueResult = { ok: true; seq: number } | { ok: false; reason: 'queue_full' | 'invalid' };

export class CommandQueue<C extends { type: string }> {
  private items: QueuedCommand<C>[] = [];
  private nextSeq = 1;

  constructor(readonly capacity = 256) {
    if (!(capacity >= 1)) throw new RangeError('CommandQueue: capacity must be >= 1');
  }

  enqueue(command: C): EnqueueResult {
    if (command === null || typeof command !== 'object' || typeof command.type !== 'string' || command.type === '') {
      return { ok: false, reason: 'invalid' };
    }
    if (this.items.length >= this.capacity) return { ok: false, reason: 'queue_full' };
    const seq = this.nextSeq++;
    // Freeze a shallow copy so later UI mutation cannot change a queued command.
    this.items.push({ seq, command: Object.freeze({ ...command }) });
    return { ok: true, seq };
  }

  /** Remove and return all queued commands in submission order. */
  drain(): QueuedCommand<C>[] {
    const out = this.items;
    this.items = [];
    return out;
  }

  clear(): void {
    this.items = [];
  }

  get size(): number {
    return this.items.length;
  }

  /** Sequence number for the next enqueued command (persisted with saves later). */
  get nextSequence(): number {
    return this.nextSeq;
  }
}
