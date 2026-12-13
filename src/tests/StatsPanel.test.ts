import { describe, expect, it } from 'vitest';
import { defaultSettings, sanitizeSettings } from '../app/Settings';
import { formatStatsLine, gpuRendererString } from '../ui/StatsPanel';

describe('M12 Show performance', () => {
  it('defaults off and sanitises', () => {
    const d = defaultSettings();
    expect(d.showPerformance).toBe(false);
    expect(sanitizeSettings({ showPerformance: true }, d).showPerformance).toBe(true);
    expect(sanitizeSettings({ showPerformance: 'yes' }, d).showPerformance).toBe(false);
  });

  it('formats every value on one line', () => {
    const line = formatStatsLine({ fps: 59.94, frameP50: 16.7, frameP95: 18.25, tier: 'high', renderScale: 0.9, dpr: 1.5, drawCalls: 120, triangles: 581000, gpu: 'ANGLE (Intel UHD 620)' });
    expect(line).not.toContain('\n');
    expect(line).toContain('fps 59.9');
    expect(line).toContain('p50 16.7 ms p95 18.3 ms');
    expect(line).toContain('tier high');
    expect(line).toContain('scale 0.90 dpr 1.50');
    expect(line).toContain('draws 120');
    expect(line).toContain('tris 581000');
    expect(line).toContain('gpu ANGLE (Intel UHD 620)');
  });

  it('reports "unknown" without a context or the debug extension', () => {
    expect(gpuRendererString(null)).toBe('unknown');
    const gl = { getExtension: () => null, getParameter: () => null } as unknown as WebGL2RenderingContext;
    expect(gpuRendererString(gl)).toBe('unknown');
    const gl2 = { getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => ' Mesa X ' } as unknown as WebGL2RenderingContext;
    expect(gpuRendererString(gl2)).toBe('Mesa X');
  });
});
