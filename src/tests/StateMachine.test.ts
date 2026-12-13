import { describe, expect, it } from 'vitest';
import { StateMachine, canTransition } from '../app/StateMachine';

describe('StateMachine', () => {
  it('follows BOOT → MENU → INTRO → PLAYING ↔ PAUSED/PANEL', () => {
    const sm = new StateMachine();
    const log: string[] = [];
    sm.onChange((to, from) => log.push(`${from}>${to}`));
    expect(sm.go('MENU')).toBe(true);
    expect(sm.go('INTRO')).toBe(true);
    expect(sm.go('PLAYING')).toBe(true);
    expect(sm.ticking).toBe(true);
    expect(sm.go('PAUSED')).toBe(true);
    expect(sm.ticking).toBe(false);
    expect(sm.go('PLAYING')).toBe(true);
    expect(sm.go('PANEL')).toBe(true);
    expect(sm.ticking).toBe(false);
    expect(sm.go('PLAYING')).toBe(true);
    expect(log).toEqual(['BOOT>MENU', 'MENU>INTRO', 'INTRO>PLAYING', 'PLAYING>PAUSED', 'PAUSED>PLAYING', 'PLAYING>PANEL', 'PANEL>PLAYING']);
  });

  it('rejects illegal transitions without side effects', () => {
    const sm = new StateMachine();
    let calls = 0;
    sm.onChange(() => calls++);
    expect(sm.go('PLAYING')).toBe(false);
    expect(sm.state).toBe('BOOT');
    expect(calls).toBe(0);
  });

  it('models the campaign end states', () => {
    expect(canTransition('PLAYING', 'FINALE')).toBe(true);
    expect(canTransition('FINALE', 'RESULTS')).toBe(true);
    expect(canTransition('RESULTS', 'SANDBOX')).toBe(true);
    expect(canTransition('RESULTS', 'MENU')).toBe(true);
    // M8: a loaded save resumes a running final test or its results directly from the menu.
    expect(canTransition('MENU', 'FINALE')).toBe(true);
    expect(canTransition('MENU', 'RESULTS')).toBe(true);
    expect(canTransition('MENU', 'ENDING')).toBe(false);
    expect(canTransition('PAUSED', 'MENU')).toBe(true);
    expect(canTransition('ERROR', 'BOOT')).toBe(true);
    // M6: win → ending tour → results; failure → retry (FINALE) or return to building (PLAYING).
    expect(canTransition('FINALE', 'ENDING')).toBe(true);
    expect(canTransition('ENDING', 'RESULTS')).toBe(true);
    expect(canTransition('ENDING', 'PLAYING')).toBe(false);
    expect(canTransition('RESULTS', 'FINALE')).toBe(true);
    expect(canTransition('RESULTS', 'PLAYING')).toBe(true);
    // Pause and panels return to the variant they came from.
    expect(canTransition('PAUSED', 'FINALE')).toBe(true);
    expect(canTransition('PANEL', 'SANDBOX')).toBe(true);
    expect(canTransition('FINALE', 'PANEL')).toBe(true);
    // A saved post-game ecosystem continues from the menu.
    expect(canTransition('MENU', 'SANDBOX')).toBe(true);
  });

  it('only PLAYING, FINALE and SANDBOX tick the simulation (menus, results and the ending never do)', () => {
    const sm = new StateMachine();
    sm.go('MENU');
    expect(sm.ticking).toBe(false);
    for (const st of ['INTRO', 'PLAYING', 'FINALE', 'ENDING', 'RESULTS', 'SANDBOX', 'PAUSED', 'MENU'] as const) {
      expect(sm.go(st)).toBe(true);
      expect(sm.ticking).toBe(st === 'PLAYING' || st === 'FINALE' || st === 'SANDBOX');
    }
  });
});
