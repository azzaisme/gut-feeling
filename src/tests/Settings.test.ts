import { describe, expect, it } from 'vitest';
import { SETTINGS_KEY, SettingsStore, defaultSettings, sanitizeSettings } from '../app/Settings';
import { ACTIONS, defaultBindings, keyLabel, rebind, sanitizeBindings } from '../player/Keybinds';

class MemStore {
  data = new Map<string, string>();
  fail = false;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.fail) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
}

describe('Settings', () => {
  it('defaults are usable (FOV 75, medium quality, adaptive on)', () => {
    const d = defaultSettings();
    expect(d).toMatchObject({ fov: 75, quality: 'medium', adaptiveResolution: true, invertY: false });
  });

  it('sanitizes untrusted values field by field', () => {
    const d = defaultSettings();
    const s = sanitizeSettings({ quality: 'ultra', fov: 500, sensitivity: -3, invertY: 'yes', resolutionScale: 0.75 }, d);
    expect(s.quality).toBe('medium');
    expect(s.fov).toBe(100);
    expect(s.sensitivity).toBe(0.1);
    expect(s.invertY).toBe(false);
    expect(s.resolutionScale).toBe(0.75);
    expect(sanitizeSettings('garbage', d)).toEqual(d);
  });

  it('persists and reloads separately from saves', () => {
    const mem = new MemStore();
    const a = new SettingsStore(mem, defaultSettings());
    a.update({ fov: 90, quality: 'low' });
    expect(JSON.parse(mem.data.get(SETTINGS_KEY) ?? '{}')).toMatchObject({ fov: 90, quality: 'low' });
    const b = new SettingsStore(mem, defaultSettings());
    expect(b.get()).toMatchObject({ fov: 90, quality: 'low' });
  });

  it('survives corrupt storage and reports write failures instead of pretending success', () => {
    const mem = new MemStore();
    mem.data.set(SETTINGS_KEY, '{not json');
    const s = new SettingsStore(mem, defaultSettings());
    expect(s.get()).toEqual(defaultSettings());
    mem.fail = true;
    s.update({ fov: 80 });
    expect(s.get().fov).toBe(80);
    expect(s.lastError).toMatch(/Quota/);
    expect(new SettingsStore(null, defaultSettings()).get()).toEqual(defaultSettings());
  });
});

describe('M7 settings: audio, accessibility, keybinds', () => {
  it('new fields have usable defaults and are range-checked', () => {
    const d = defaultSettings();
    expect(d).toMatchObject({ masterVolume: 0.8, muted: false, toggleSprint: false, subtitleSize: 'medium', highContrast: false, patterns: false, uiScale: 1 });
    const s = sanitizeSettings({ masterVolume: 7, musicVolume: -1, uiScale: 3, subtitleSize: 'huge', muted: 'yes', patterns: true }, d);
    expect(s.masterVolume).toBe(1);
    expect(s.musicVolume).toBe(0);
    expect(s.uiScale).toBe(1.25);
    expect(s.subtitleSize).toBe('medium');
    expect(s.muted).toBe(false);
    expect(s.patterns).toBe(true);
    expect(sanitizeSettings({ uiScale: 0.2 }, d).uiScale).toBe(0.85);
  });

  it('a rebind persists with the settings and survives a reload', () => {
    const mem = new MemStore();
    const a = new SettingsStore(mem, defaultSettings());
    const r = rebind(a.get().bindings, 'journal', 'KeyK');
    expect(r.ok).toBe(true);
    if (r.ok) a.update({ bindings: r.bindings });
    expect(new SettingsStore(mem, defaultSettings()).get().bindings.journal[0]).toBe('KeyK');
  });
});

describe('keybinds (spec §13.3 remap with conflict handling)', () => {
  it('a conflicting key changes nothing unless swapped; swap trades keys', () => {
    const b = defaultBindings();
    const c = rebind(b, 'catalogue', 'KeyF');
    expect(c.ok).toBe(false);
    if (!c.ok && c.reason === 'conflict') expect(c.other).toBe('link');
    const s = rebind(b, 'catalogue', 'KeyF', true);
    expect(s.ok).toBe(true);
    if (s.ok) {
      expect(s.bindings.catalogue[0]).toBe('KeyF');
      expect(s.bindings.link).toEqual(['KeyB']);
      // Every code still belongs to exactly one action.
      const seen = new Map<string, string>();
      for (const a of ACTIONS) for (const code of s.bindings[a]) {
        expect(seen.has(code), code).toBe(false);
        seen.set(code, a);
      }
    }
  });

  it('reserved keys (Esc, 1–8, F3) are refused', () => {
    for (const code of ['Escape', 'Digit1', 'Digit8', 'F3']) {
      const r = rebind(defaultBindings(), 'jump', code);
      expect(r.ok, code).toBe(false);
    }
  });

  it('rebinding keeps the secondary key unless it is the new primary', () => {
    const r = rebind(defaultBindings(), 'forward', 'KeyI');
    expect(r.ok && r.bindings.forward).toEqual(['KeyI', 'ArrowUp']);
    const r2 = rebind(defaultBindings(), 'forward', 'ArrowUp');
    expect(r2.ok && r2.bindings.forward).toEqual(['ArrowUp']);
  });

  it('untrusted stored bindings: garbage falls back per action; clashes fall back entirely', () => {
    const s = sanitizeBindings({ jump: ['Escape'], journal: ['KeyK'], nope: ['KeyQ'], link: 'KeyF' });
    expect(s.jump).toEqual(['Space']);
    expect(s.journal).toEqual(['KeyK']);
    expect(s.link).toEqual(['KeyF']);
    const clash = sanitizeBindings({ journal: ['KeyF'] });
    expect(clash).toEqual(defaultBindings());
  });

  it('key labels are human-readable', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('ShiftLeft')).toBe('Left Shift');
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('Digit3')).toBe('3');
  });
});
