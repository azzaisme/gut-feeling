import { describe, expect, it } from 'vitest';
import { SETTINGS_KEY, SettingsStore, defaultSettings, sanitizeSettings } from '../app/Settings';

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
