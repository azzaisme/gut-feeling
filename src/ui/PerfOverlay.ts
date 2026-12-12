import { el, setText } from './dom';

export interface PerfSnapshot {
  state: string;
  fps: number;
  frameP50: number;
  frameP95: number;
  frameP99: number;
  cpuP95: number;
  drawCalls: number;
  triangles: number;
  programs: number;
  tickP95: number;
  ticks: number;
  simTime: number;
  tier: string;
  pixelRatio: number;
  adaptiveScale: number;
  buffer: string;
  heapMB: number | null;
}

/** Debug performance overlay (dev builds or `?debug`). Updates its DOM at 4 Hz only on change. */
export class PerfOverlay {
  readonly root: HTMLElement;
  private readonly text: HTMLElement;
  visible = true;

  constructor(parent: HTMLElement) {
    this.text = el('pre', {});
    this.root = el('div', { id: 'perf-overlay', 'aria-hidden': 'true' }, this.text);
    parent.append(this.root);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.root.hidden = !this.visible;
  }

  update(s: PerfSnapshot): void {
    if (!this.visible) return;
    const lines = [
      `${s.fps.toFixed(0)} fps  ${s.state}`,
      `frame p50 ${s.frameP50.toFixed(1)}  p95 ${s.frameP95.toFixed(1)}  p99 ${s.frameP99.toFixed(1)} ms`,
      `cpu p95 ${s.cpuP95.toFixed(2)} ms`,
      `draws ${s.drawCalls}  tris ${s.triangles}  programs ${s.programs}`,
      `tick p95 ${s.tickP95.toFixed(3)} ms  ticks ${s.ticks}  sim ${s.simTime.toFixed(2)} s`,
      `${s.tier}  dpr ${s.pixelRatio.toFixed(2)}  scale ${s.adaptiveScale.toFixed(2)}  ${s.buffer}`,
      s.heapMB === null ? '' : `heap ${s.heapMB.toFixed(1)} MB`,
    ];
    setText(this.text, lines.join('\n'));
    this.root.classList.toggle('below-floor', s.fps > 0 && s.fps < 30);
  }
}
