import { NeutralToneMapping, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Vector2, WebGLRenderer, type Scene } from 'three';
import { AdaptiveResolution, type ScaleChange } from './AdaptiveResolution';
import { QUALITY_PRESETS, effectivePixelRatio, type QualityLevel, type QualityPreset } from './QualityPresets';
import { PostFX } from './PostFX';

export interface RendererEvents {
  onContextLost(): void;
  onContextRestored(): void;
  onScaleChange(change: ScaleChange, line: string): void;
}

/**
 * WebGL2 renderer wrapper: quality presets, DPR cap + pixel budget, adaptive resolution,
 * resize handling and context-loss handling.
 */
export class GameRenderer {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  readonly adaptive = new AdaptiveResolution();
  preset: QualityPreset = QUALITY_PRESETS.medium;
  userScale = 1;
  /** Multiplier on the per-region exposure (M13 A/B tweaks; 1 in play). */
  exposureScale = 1;
  contextLost = false;
  /** Soft bloom (Medium/High only). */
  readonly post = new PostFX();
  private cssWidth = 1;
  private cssHeight = 1;
  private readonly onResize = () => this.resize();
  /** M13: a devicePixelRatio change without a window resize (monitor move, zoom) also resizes. */
  private dprQuery: MediaQueryList | null = null;
  private readonly onDpr = () => {
    this.resize();
    this.watchDpr();
  };
  private readonly onLost: (e: Event) => void;
  private readonly onRestored: () => void;

  constructor(private readonly container: HTMLElement, private readonly events: RendererEvents) {
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        antialias: false,
        powerPreference: 'high-performance',
        stencil: false,
        depth: true,
        alpha: false,
        preserveDrawingBuffer: false,
      });
    } catch (err) {
      throw new Error(
        `WebGL 2 is not available in this browser (${err instanceof Error ? err.message : String(err)}). ` +
          'Enable hardware acceleration or try a current Chrome/Firefox.',
        { cause: err },
      );
    }
    this.renderer = renderer;
    renderer.outputColorSpace = SRGBColorSpace;
    // M13 (RENDER_AUDIT F5): Khronos PBR Neutral keeps base colours below ~0.8 as authored and
    // compresses only highlights, preserving hue (ACES pushed amber/lime emissives to pale yellow).
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.type = PCFShadowMap;
    // Counted per frame (scene + post passes), reset in render().
    renderer.info.autoReset = false;
    const canvas = renderer.domElement;
    canvas.id = 'game-canvas';
    canvas.tabIndex = -1;
    container.appendChild(canvas);

    this.camera = new PerspectiveCamera(75, 16 / 9, 0.05, 220);

    this.onLost = (e: Event) => {
      e.preventDefault(); // allow restoration
      this.contextLost = true;
      this.events.onContextLost();
    };
    this.onRestored = () => {
      this.contextLost = false;
      this.applyPixelRatio();
      this.events.onContextRestored();
    };
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    window.addEventListener('resize', this.onResize);
    this.watchDpr();
    this.resize();
  }

  private watchDpr(): void {
    this.dprQuery?.removeEventListener('change', this.onDpr);
    this.dprQuery = typeof window.matchMedia === 'function' ? window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`) : null;
    this.dprQuery?.addEventListener('change', this.onDpr);
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setQuality(level: QualityLevel, userScale: number, adaptive: boolean): void {
    const next = QUALITY_PRESETS[level];
    const shadowChange = next.shadows !== this.preset.shadows;
    this.preset = next;
    this.post.configure(next.level);
    this.userScale = userScale;
    this.adaptive.enabled = adaptive;
    if (!adaptive) this.adaptive.setScale(1);
    if (this.renderer.shadowMap.enabled !== next.shadows) this.renderer.shadowMap.enabled = next.shadows;
    if (shadowChange) this.renderer.shadowMap.needsUpdate = true;
    this.applyPixelRatio();
    this.adaptive.resetWindow();
  }

  /** Feed a presented frame to the adaptive controller. */
  sampleFrame(frameMs: number, cpuMs: number): void {
    const change = this.adaptive.push({ frameMs, cpuMs });
    if (change) {
      this.applyPixelRatio();
      this.events.onScaleChange(change, this.profileLine(`scale ${change.previous}→${change.scale} (${change.reason}, median ${change.windowMedianMs.toFixed(1)} ms)`));
    }
  }

  /** One line naming the mode a measurement ran at (tier, scale, buffer size). */
  profileLine(note = ''): string {
    const gl = this.renderer.getContext();
    return `[gut-feeling] renderer=WebGL2 tier=${this.preset.level} dpr=${this.renderer.getPixelRatio().toFixed(3)} adaptiveScale=${this.adaptive.scale} userScale=${this.userScale} buffer=${gl.drawingBufferWidth}x${gl.drawingBufferHeight}${note ? ' ' + note : ''}`;
  }

  resize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.cssWidth = w;
    this.cssHeight = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyPixelRatio();
    this.adaptive.resetWindow();
  }

  private applyPixelRatio(): void {
    const ratio = effectivePixelRatio(this.preset, window.devicePixelRatio, this.cssWidth, this.cssHeight, this.adaptive.scale, this.userScale);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    const size = this.renderer.getSize(_size);
    if (size.x !== this.cssWidth || size.y !== this.cssHeight) this.renderer.setSize(this.cssWidth, this.cssHeight, true);
  }

  /** Compile all programs for the scene before it is shown (no compile during play). */
  warm(scene: Scene): void {
    this.renderer.compile(scene, this.camera);
    this.renderer.render(scene, this.camera);
    // The bloom path's three post programs are compiled on every tier (a later switch to Medium
    // must not compile during play); the scene programs are identical on both paths.
    this.post.forceAll = true;
    this.post.render(this.renderer, scene, this.camera);
    this.post.forceAll = false;
    this.renderer.info.reset();
  }

  render(scene: Scene): void {
    if (this.contextLost) return;
    this.renderer.info.reset();
    // M13: every tier goes through the post chain (Low: scene → FXAA/grade composite only).
    this.post.render(this.renderer, scene, this.camera);
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.dprQuery?.removeEventListener('change', this.onDpr);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.renderer.setAnimationLoop(null);
    this.post.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

const _size = new Vector2();
