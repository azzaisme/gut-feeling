import { describe, expect, it } from 'vitest';
import { CommandQueue } from '../sim/CommandQueue';

type Cmd = { type: string; n?: number };

describe('CommandQueue', () => {
  it('drains in FIFO order with increasing sequence numbers', () => {
    const q = new CommandQueue<Cmd>();
    q.enqueue({ type: 'A', n: 1 });
    q.enqueue({ type: 'B', n: 2 });
    q.enqueue({ type: 'C', n: 3 });
    const out = q.drain();
    expect(out.map((c) => c.command.type)).toEqual(['A', 'B', 'C']);
    expect(out.map((c) => c.seq)).toEqual([1, 2, 3]);
    expect(q.size).toBe(0);
    expect(q.drain()).toEqual([]);
  });

  it('keeps sequence numbers increasing across drains', () => {
    const q = new CommandQueue<Cmd>();
    q.enqueue({ type: 'A' });
    q.drain();
    const r = q.enqueue({ type: 'B' });
    expect(r).toEqual({ ok: true, seq: 2 });
    expect(q.nextSequence).toBe(3);
  });

  it('is bounded and reports a full queue instead of dropping silently', () => {
    const q = new CommandQueue<Cmd>(2);
    expect(q.enqueue({ type: 'A' }).ok).toBe(true);
    expect(q.enqueue({ type: 'B' }).ok).toBe(true);
    expect(q.enqueue({ type: 'C' })).toEqual({ ok: false, reason: 'queue_full' });
    expect(q.size).toBe(2);
  });

  it('rejects malformed commands', () => {
    const q = new CommandQueue<Cmd>();
    expect(q.enqueue({ type: '' })).toEqual({ ok: false, reason: 'invalid' });
    expect(q.enqueue(null as unknown as Cmd)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('snapshots commands so later UI mutation cannot alter a queued command', () => {
    const q = new CommandQueue<Cmd>();
    const cmd = { type: 'A', n: 1 };
    q.enqueue(cmd);
    cmd.n = 99;
    const [first] = q.drain();
    expect(first?.command.n).toBe(1);
    expect(Object.isFrozen(first?.command)).toBe(true);
  });

  it('clear() empties the queue', () => {
    const q = new CommandQueue<Cmd>();
    q.enqueue({ type: 'A' });
    q.clear();
    expect(q.size).toBe(0);
  });
});
