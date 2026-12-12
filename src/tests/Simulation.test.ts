import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Simulation, TICK_ORDER, type CommandHandler, type TickPhase } from '../sim/Simulation';
import { allocateId, createWorldState } from '../sim/WorldState';
import { clampResidue } from '../sim/types';

describe('Simulation skeleton', () => {
  it('runs the six phases in spec §7.1 order every tick', () => {
    const seen: TickPhase[] = [];
    const sim = new Simulation(createWorldState('order'), { onPhase: (p) => seen.push(p) });
    sim.tick();
    sim.tick();
    expect(TICK_ORDER).toEqual(['commands', 'maturation', 'transfers', 'recipes', 'ecology', 'objectives']);
    expect(seen).toEqual([...TICK_ORDER, ...TICK_ORDER]);
  });

  it('advances simulation time by exactly 0.25 s per tick', () => {
    const sim = new Simulation(createWorldState());
    for (let i = 0; i < 400; i++) sim.tick();
    expect(sim.state.tick).toBe(400);
    expect(sim.state.time).toBe(100);
    expect(sim.view.time).toBe(100);
  });

  it('applies queued commands at the next tick, in order, with structured results', () => {
    const applied: number[] = [];
    const handlers: Record<string, CommandHandler> = {
      Add: (state, cmd) => {
        const n = (cmd as unknown as { n: number }).n;
        if (n < 0) return 'negative amounts are rejected';
        state.biomass += n;
        applied.push(n);
        return null;
      },
    };
    const st = createWorldState();
    st.biomass = 100; // above the emergency-reserve cap so only the handler changes it
    const sim = new Simulation(st, { handlers });
    sim.enqueue({ type: 'Add', n: 2 } as never);
    sim.enqueue({ type: 'Add', n: -5 } as never);
    sim.enqueue({ type: 'Nope' });
    sim.enqueue({ type: 'Add', n: 3 } as never);
    expect(sim.state.biomass).toBe(100); // not applied until the tick
    const view = sim.tick();
    expect(applied).toEqual([2, 3]);
    expect(sim.state.biomass).toBe(105);
    expect(view.lastCommandResults).toEqual([
      { seq: 1, type: 'Add', ok: true },
      { seq: 2, type: 'Add', ok: false, reason: 'negative amounts are rejected' },
      { seq: 3, type: 'Nope', ok: false, reason: 'unknown command Nope' },
      { seq: 4, type: 'Add', ok: true },
    ]);
    expect(sim.tick().lastCommandResults).toEqual([]);
  });

  it('turns a throwing handler into a rejected result instead of crashing the tick', () => {
    const sim = new Simulation(createWorldState(), {
      handlers: {
        Boom: () => {
          throw new Error('bad reference');
        },
      },
    });
    sim.enqueue({ type: 'Boom' });
    expect(sim.tick().lastCommandResults[0]).toMatchObject({ ok: false, reason: 'bad reference' });
  });

  it('is deterministic: same seed + same commands => identical state, RNG persisted in state', () => {
    const run = () => {
      const sim = new Simulation(createWorldState('replay'), {
        handlers: {
          Roll: (state, _c, rng) => {
            state.biomass += rng.int(1, 6);
            return null;
          },
        },
      });
      for (let i = 0; i < 50; i++) {
        if (i % 3 === 0) sim.enqueue({ type: 'Roll' });
        sim.tick();
      }
      return JSON.stringify(sim.state);
    };
    expect(run()).toEqual(run());
  });

  it('resuming from a serialized state reproduces the same future', () => {
    const handlers: Record<string, CommandHandler> = {
      Roll: (state, _c, rng) => {
        state.biomass += rng.next();
        return null;
      },
    };
    const a = new Simulation(createWorldState('resume'), { handlers });
    for (let i = 0; i < 10; i++) {
      a.enqueue({ type: 'Roll' });
      a.tick();
    }
    const b = new Simulation(JSON.parse(JSON.stringify(a.state)), { handlers });
    for (let i = 0; i < 10; i++) {
      a.enqueue({ type: 'Roll' });
      b.enqueue({ type: 'Roll' });
      a.tick();
      b.tick();
    }
    expect(b.state).toEqual(a.state);
  });

  it('allocates stable, persisted IDs', () => {
    const s = createWorldState();
    expect(allocateId(s, 'm')).toBe('m-1');
    expect(allocateId(s, 'l')).toBe('l-2');
    expect(s.nextId).toBe(3);
  });

  it('starts with only the niche region unlocked', () => {
    const s = createWorldState();
    expect(Object.values(s.regions).filter((r) => r.unlocked).map((r) => r.id)).toEqual(['niche']);
  });

  it('clamps tiny negative residue and rejects real negatives / non-finite values', () => {
    expect(clampResidue(-1e-9)).toBe(0);
    expect(clampResidue(2)).toBe(2);
    expect(() => clampResidue(-0.01)).toThrow(RangeError);
    expect(() => clampResidue(Number.NaN)).toThrow(RangeError);
  });
});

describe('sim/ independence (spec §7.1)', () => {
  it('imports nothing from three, the DOM layer, audio or rendering (sim/ and data/)', () => {
    for (const sub of ['sim', 'data']) {
    const dir = join(__dirname, '..', sub);
    for (const file of readdirSync(dir)) {
      // Strip comments so documentation may mention what the code must not use.
      const src = readFileSync(join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
      for (const spec of imports) {
        const allowed = spec.startsWith('./') || (sub === 'sim' && spec.startsWith('../data/')) || (sub === 'data' && spec === '../sim/types');
        expect(allowed, `${sub}/${file} imports ${spec}`).toBe(true);
      }
      expect(src, file).not.toMatch(/\b(document|window|requestAnimationFrame|Math\.random)\b/);
    }
    }
  });
});
