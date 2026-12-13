import { el, setText } from './dom';

/** Values shown by the release "Show performance" panel (filled in place by the caller). */
export interface StatsValues {
  fps: number;
  frameP50: number;
  frameP95: number;
  tier: string;
  /** adaptive × user resolution scale. */
  renderScale: number;
  dpr: number;
  drawCalls: number;
  triangles: number;
  gpu: string;
}

/** WEBGL_debug_renderer_info unmasked renderer string, else the masked one, else "unknown". */
export function gpuRendererString(gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined): string {
  if (!gl) return 'unknown';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const s = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    if (typeof s === 'string' && s.trim()) return s.trim();
  } catch {
    /* fall through */
  }
  return 'unknown';
}

/** One line with every value, for bug reports ("Copy stats"). */
export function formatStatsLine(v: StatsValues): string {
  return (
    `GUT FEELING perf | fps ${v.fps.toFixed(1)} | frame p50 ${v.frameP50.toFixed(1)} ms p95 ${v.frameP95.toFixed(1)} ms` +
    ` | tier ${v.tier} | scale ${v.renderScale.toFixed(2)} dpr ${v.dpr.toFixed(2)} | draws ${v.drawCalls}` +
    ` | tris ${v.triangles} | gpu ${v.gpu}`
  );
}

/**
 * Release-build performance panel (Settings → Show performance). The caller refreshes it at most
 * 4 Hz; nothing here runs per frame. Each value is its own text node written only on change.
 */
export class StatsPanel {
  readonly root: HTMLElement;
  private readonly fps: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly tier: HTMLElement;
  private readonly scale: HTMLElement;
  private readonly draws: HTMLElement;
  private readonly tris: HTMLElement;
  private readonly gpu: HTMLElement;
  private readonly status: HTMLElement;
  private last: StatsValues | null = null;
  private statusTimer = 0;

  constructor(parent: HTMLElement) {
    const row = (label: string, value: HTMLElement) => el('div', { class: 'stats-row' }, el('span', { class: 'stats-k' }, label), value);
    this.fps = el('span', { class: 'stats-v', id: 'stats-fps' });
    this.frame = el('span', { class: 'stats-v', id: 'stats-frame' });
    this.tier = el('span', { class: 'stats-v', id: 'stats-tier' });
    this.scale = el('span', { class: 'stats-v', id: 'stats-scale' });
    this.draws = el('span', { class: 'stats-v', id: 'stats-draws' });
    this.tris = el('span', { class: 'stats-v', id: 'stats-tris' });
    this.gpu = el('span', { class: 'stats-v stats-gpu', id: 'stats-gpu' });
    this.status = el('span', { class: 'stats-status', role: 'status', 'aria-live': 'polite' });
    const copy = el('button', { type: 'button', class: 'btn btn-mini', id: 'stats-copy' }, 'Copy stats');
    copy.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      void this.copy();
    });
    this.root = el(
      'div',
      { id: 'stats-panel', role: 'region', 'aria-label': 'Performance' },
      row('fps', this.fps),
      row('frame', this.frame),
      row('tier', this.tier),
      row('scale', this.scale),
      row('draws', this.draws),
      row('tris', this.tris),
      row('gpu', this.gpu),
      el('div', { class: 'stats-actions' }, copy, this.status),
    );
    this.root.hidden = true;
    parent.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  setVisible(on: boolean): void {
    if (this.root.hidden === !on) return;
    this.root.hidden = !on;
  }

  update(v: StatsValues): void {
    this.last = v;
    setText(this.fps, v.fps.toFixed(0));
    setText(this.frame, `p50 ${v.frameP50.toFixed(1)} · p95 ${v.frameP95.toFixed(1)} ms`);
    setText(this.tier, v.tier);
    setText(this.scale, `${v.renderScale.toFixed(2)} · dpr ${v.dpr.toFixed(2)}`);
    setText(this.draws, String(v.drawCalls));
    setText(this.tris, v.triangles >= 10000 ? `${(v.triangles / 1000).toFixed(0)} k` : String(v.triangles));
    setText(this.gpu, v.gpu);
    this.root.classList.toggle('below-floor', v.fps > 0 && v.fps < 30);
  }

  /** The line "Copy stats" puts on the clipboard (empty before the first update). */
  line(): string {
    return this.last ? formatStatsLine(this.last) : '';
  }

  private async copy(): Promise<void> {
    const text = this.line();
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) ok = legacyCopy(text);
    setText(this.status, ok ? 'Copied' : 'Copy failed');
    window.clearTimeout(this.statusTimer);
    this.statusTimer = window.setTimeout(() => setText(this.status, ''), 2000);
  }
}

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
