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
    expect(canTransition('MENU', 'FINALE')).toBe(false);
    expect(canTransition('PAUSED', 'MENU')).toBe(true);
    expect(canTransition('ERROR', 'BOOT')).toBe(true);
  });
});
