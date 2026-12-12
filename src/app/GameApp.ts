import { Quaternion, Vector3 } from 'three';
import { PlayerController, type MoveIntent } from '../player/Controller';
import { Input } from '../player/Input';
import { GameRenderer } from '../render/GameRenderer';
import { isQualityLevel, type QualityLevel } from '../render/QualityPresets';
import { buildWorldView, type WorldView } from '../render/SceneBuilder';
import { FixedClock } from '../sim/FixedClock';
import { Simulation } from '../sim/Simulation';
import { createWorldState } from '../sim/WorldState';
import { Hud } from '../ui/Hud';
import { PerfOverlay, type PerfSnapshot } from '../ui/PerfOverlay';
import { Screens } from '../ui/Screens';
import { CollisionWorld } from '../world/CollisionWorld';
import { ARENA_SPAWN, ARENA_SPAWN_YAW, buildArenaCollision } from '../world/TestArena';
import { RollingSamples } from './PerfStats';
import { SettingsStore, defaultSettings, type Settings } from './Settings';
import { CONTROL_STATES, StateMachine, type AppState } from './StateMachine';

export interface GameAppOptions {
  debug: boolean;
  /** Benchmark pinning from the URL (`?quality=low&adaptive=0`); not persisted. */
  pinnedQuality: QualityLevel | null;
  pinnedAdaptive: boolean | null;
}

interface Session {
  sim: Simulation;
  controller: PlayerController;
}

/** Radians of look per pixel of mouse movement at sensitivity 1. */
const BASE_LOOK = 0.0022;
const INTRO_SWEEP_SECONDS = 2.8;

const _eye = new Vector3();
const _q = new Quaternion();
const _lookTarget = new Vector3(0, 1.5, 0);

/**
 * Owns the screen/state machine, the fixed simulation clock, the render loop and the lifecycle
 * (blur/visibility/pointer-lock pauses, context loss, teardown). Simulation logic lives in sim/.
 */
export class GameApp {
  readonly sm = new StateMachine();
  readonly settings: SettingsStore;
  readonly clock = new FixedClock();
  private renderer: GameRenderer | null = null;
  private world: WorldView | null = null;
  private readonly collision = new CollisionWorld();
  private input: Input | null = null;
  private readonly screens: Screens;
  private readonly hud: Hud;
  private readonly perfOverlay: PerfOverlay | null;
  private session: Session | null = null;
  private settingsReturn: 'menu' | 'pause' = 'menu';
  private readonly frameTimes = new RollingSamples(600);
  private readonly cpuTimes = new RollingSamples(600);
  private readonly tickTimes = new RollingSamples(600);
  private lastFrame = 0;
  private fpsFrames = 0;
  private fpsWindowStart = 0;
  private fps = 0;
  private lastOverlay = 0;
  private elapsed = 0;
  private bobPhase = 0;
  private intro = { t: 0, from: new Vector3(), fromQ: new Quaternion() };
  private readonly intent: MoveIntent = { moveX: 0, moveZ: 0, sprint: false, jump: false };
  private readonly mouse = { x: 0, y: 0 };
  private lockPending = false;
  private pendingPixelSample: ((r: { distinct: number; width: number; height: number }) => void) | null = null;
  private readonly disposers: (() => void)[] = [];

  constructor(private readonly root: HTMLElement, private readonly opts: GameAppOptions) {
    const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    this.settings = new SettingsStore(storage, defaultSettings(prefersReduced));
    const uiLayer = document.createElement('div');
    uiLayer.id = 'ui';
    root.append(uiLayer);
    this.hud = new Hud(uiLayer);
    this.screens = new Screens(uiLayer, {
      onNewGame: () => this.go('INTRO'),
      onEnterWorld: () => void this.enterWorld(),
      onIntroBack: () => this.go('MENU'),
      onResume: () => void this.enterWorld(),
      onOpenSettings: () => this.openSettings(),
      onCloseSettings: () => this.closeSettings(),
      onSettingsChange: (patch) => this.settings.update(patch),
      onSettingsReset: () => {
        this.settings.reset();
        this.screens.renderSettings(this.settings.get(), this.settings.lastError);
      },
      onCredits: () => this.screens.show('credits'),
      onCloseCredits: () => this.screens.show('menu'),
      onMainMenu: () => this.go('MENU'),
      onRetryBoot: () => void this.retry(),
      onReload: () => window.location.reload(),
    });
    this.screens.reducedMotion = this.settings.get().reducedMotion;
    this.perfOverlay = opts.debug ? new PerfOverlay(uiLayer) : null;
    this.sm.onChange((to, from) => this.onStateChange(to, from));
    this.settings.onChange((s) => this.applySettings(s));

    this.listen(window, 'keydown', (e) => this.onKeyDown(e as KeyboardEvent));
    this.listen(window, 'blur', () => this.pauseIfPlaying());
    this.listen(document, 'visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.pauseIfPlaying();
      this.lastFrame = 0;
    });
    // Errors thrown inside the frame loop or boot are handled as fatal there (with Retry);
    // other stray errors are logged so they show up in the console and in smoke tests.
    this.listen(window, 'unhandledrejection', (e) => console.error('[gut-feeling] unhandled rejection:', (e as PromiseRejectionEvent).reason));
  }

  private listen(t: EventTarget, type: string, fn: (e: Event) => void): void {
    t.addEventListener(type, fn);
    this.disposers.push(() => t.removeEventListener(type, fn));
  }

  get state(): AppState {
    return this.sm.state;
  }

  // ---------------------------------------------------------------- boot
  async boot(): Promise<void> {
    const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    try {
      this.screens.show('boot');
      this.screens.setBootProgress(0.05, 'Starting renderer…');
      await nextFrame();
      const renderer = new GameRenderer(this.root, {
        onContextLost: () => this.onContextLost(),
        onContextRestored: () => this.onContextRestored(),
        onScaleChange: (_c, line) => console.info(line),
      });
      this.renderer = renderer;
      const s = this.settings.get();
      renderer.setQuality(this.qualityLevel(s), s.resolutionScale, this.adaptiveEnabled(s));
      renderer.camera.fov = s.fov;
      renderer.camera.updateProjectionMatrix();

      this.screens.setBootProgress(0.35, 'Growing the landing niche…');
      await nextFrame();
      this.world = buildWorldView(renderer.preset);
      this.collision.build(buildArenaCollision());

      this.screens.setBootProgress(0.7, 'Preparing shaders…');
      await nextFrame();
      this.input = new Input(renderer.canvas);
      this.input.onPointerLockChange = (locked) => {
        if (!locked) this.pauseIfPlaying();
      };
      this.placeMenuCamera(0);
      renderer.warm(this.world.scene);

      this.screens.setBootProgress(1, 'Ready');
      console.info(renderer.profileLine('boot'));
      this.lastFrame = 0;
      renderer.renderer.setAnimationLoop((t) => this.frame(t));
      this.go('MENU');
      this.installDebugHook();
    } catch (err) {
      this.fatal(err);
    }
  }

  private async retry(): Promise<void> {
    this.teardownRuntime();
    if (this.sm.state === 'ERROR') this.sm.go('BOOT');
    await this.boot();
  }

  private fatal(err: unknown): void {
    const message = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    console.error('[gut-feeling] fatal:', err);
    this.renderer?.renderer.setAnimationLoop(null);
    this.input?.releaseLock();
    this.hud.setVisible(false);
    this.sm.go('ERROR');
    this.screens.showError(message);
  }

  private teardownRuntime(): void {
    this.session = null;
    this.input?.dispose();
    this.input = null;
    this.world?.dispose();
    this.world = null;
    this.collision.clear();
    this.renderer?.dispose();
    this.renderer = null;
  }

  // ---------------------------------------------------------------- states
  private go(to: AppState): void {
    if (!this.sm.go(to)) console.warn(`[gut-feeling] ignored illegal transition ${this.sm.state} → ${to}`);
  }

  private onStateChange(to: AppState, from: AppState): void {
    const input = this.input;
    const controlling = CONTROL_STATES.has(to);
    if (input) {
      input.enabled = controlling;
      if (!controlling) {
        input.clear();
        input.releaseLock();
      }
    }
    this.hud.setVisible(controlling);
    switch (to) {
      case 'MENU':
        this.session = null; // the previous run stops ticking and is released
        this.screens.show('menu');
        break;
      case 'INTRO':
        this.startSession();
        this.intro.t = 0;
        if (this.renderer) {
          this.intro.from.copy(this.renderer.camera.position);
          this.intro.fromQ.copy(this.renderer.camera.quaternion);
        }
        this.screens.show('intro');
        break;
      case 'PLAYING':
        this.screens.show('none');
        this.screens.setPauseNotice(null);
        if (from === 'INTRO') this.hud.resetHint();
        this.clock.reset(); // no catch-up spike after resume
        this.lastFrame = 0;
        this.renderer?.adaptive.resetWindow();
        break;
      case 'PAUSED':
        this.screens.show('pause');
        break;
      default:
        break;
    }
  }

  private startSession(): void {
    const state = createWorldState(`run-${Date.now().toString(36)}`);
    const sim = new Simulation(state);
    const controller = new PlayerController(this.collision, ARENA_SPAWN, ARENA_SPAWN_YAW);
    this.session = { sim, controller };
    this.clock.reset();
    this.tickTimes.clear();
  }

  private pauseIfPlaying(): void {
    if (CONTROL_STATES.has(this.sm.state)) this.go('PAUSED');
  }

  /** Called from a click (user gesture): acquire pointer lock and enter play. */
  private async enterWorld(): Promise<void> {
    const input = this.input;
    if (!input || this.lockPending) return;
    if (this.renderer?.contextLost) return;
    const from = this.sm.state;
    if (from !== 'INTRO' && from !== 'PAUSED') return;
    this.lockPending = true;
    const ok = await input.requestLock();
    this.lockPending = false;
    if (this.sm.state !== from) return;
    if (ok) {
      this.go('PLAYING');
    } else {
      const msg = 'The browser did not capture the mouse. Click again — browsers refuse for about a second after Esc.';
      if (from === 'INTRO') this.screens.showIntroNotice(msg);
      else this.screens.setPauseNotice(msg);
    }
  }

  private openSettings(): void {
    this.settingsReturn = this.sm.state === 'PAUSED' ? 'pause' : 'menu';
    this.screens.renderSettings(this.settings.get(), this.settings.lastError);
    this.screens.show('settings');
  }

  private closeSettings(): void {
    this.screens.show(this.settingsReturn);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.code === 'F3' && this.perfOverlay) {
      e.preventDefault();
      this.perfOverlay.toggle();
      return;
    }
    if (e.code !== 'Escape') return;
    // The browser itself releases pointer lock on Esc; pointerlockchange drives the pause.
    // Here Esc only navigates back inside menus, so it is never handled twice.
    const screen = this.screens.visible;
    if (screen === 'settings') this.closeSettings();
    else if (screen === 'credits') this.screens.show('menu');
    else if (screen === 'intro') this.go('MENU');
    else if (CONTROL_STATES.has(this.sm.state)) this.go('PAUSED');
  }

  // ---------------------------------------------------------------- settings
  private qualityLevel(s: Settings): QualityLevel {
    return this.opts.pinnedQuality ?? s.quality;
  }

  private adaptiveEnabled(s: Settings): boolean {
    return this.opts.pinnedAdaptive ?? s.adaptiveResolution;
  }

  private applySettings(s: Settings): void {
    this.screens.reducedMotion = s.reducedMotion;
    const r = this.renderer;
    if (!r) return;
    const level = this.qualityLevel(s);
    const prevShadows = r.preset.shadows;
    r.setQuality(level, s.resolutionScale, this.adaptiveEnabled(s));
    if (r.camera.fov !== s.fov) {
      r.camera.fov = s.fov;
      r.camera.updateProjectionMatrix();
    }
    if (this.world) {
      this.world.applyQuality(r.preset);
      if (prevShadows !== r.preset.shadows) {
        // Shadow state is part of the program key: recompile now, in the menu, not during play.
        this.world.scene.traverse((o) => {
          const m = (o as { material?: { needsUpdate: boolean } }).material;
          if (m) m.needsUpdate = true;
        });
        r.warm(this.world.scene);
      }
    }
    console.info(r.profileLine('settings'));
  }

  // ---------------------------------------------------------------- context loss
  private onContextLost(): void {
    this.pauseIfPlaying();
    this.screens.setContextLost(true);
  }

  private onContextRestored(): void {
    this.screens.setContextLost(false);
    if (this.world && this.renderer) this.renderer.warm(this.world.scene);
  }

  // ---------------------------------------------------------------- frame loop
  private frame(now: number): void {
    const renderer = this.renderer;
    const world = this.world;
    if (!renderer || !world) return;
    try {
      const t0 = performance.now();
      const dt = this.lastFrame === 0 ? 0 : Math.max(0, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.elapsed += Math.min(dt, 0.1);
      const state = this.sm.state;
      const s = this.settings.get();
      const reducedMotion = s.reducedMotion;
      const session = this.session;

      // Fixed-step simulation (only in ticking states).
      if (session && this.sm.ticking) {
        const ticks = this.clock.advance(dt);
        for (let i = 0; i < ticks; i++) {
          const ts = performance.now();
          session.sim.tick();
          this.tickTimes.push(performance.now() - ts);
        }
      }

      const cam = renderer.camera;
      if (session && CONTROL_STATES.has(state) && this.input) {
        const input = this.input;
        input.consumeMouse(this.mouse);
        session.controller.look(this.mouse.x, this.mouse.y, BASE_LOOK * s.sensitivity, s.invertY);
        const it = this.intent;
        it.moveZ = (input.isDown('forward') ? 1 : 0) - (input.isDown('back') ? 1 : 0);
        it.moveX = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);
        it.sprint = input.isDown('sprint');
        it.jump = input.wasPressed('jump');
        session.controller.update(dt, it);
        if (it.moveX !== 0 || it.moveZ !== 0) this.hud.fadeHint();
        this.placePlayerCamera(session.controller, dt, s.headBob && !reducedMotion);
        input.endFrame();
      } else if (state === 'MENU' || state === 'BOOT') {
        this.placeMenuCamera(reducedMotion ? 0 : this.elapsed);
      } else if (state === 'INTRO' && session) {
        this.intro.t += dt;
        const k = reducedMotion ? 1 : Math.min(1, this.intro.t / INTRO_SWEEP_SECONDS);
        const e = k * k * (3 - 2 * k);
        session.controller.getEye(_eye);
        cam.position.lerpVectors(this.intro.from, _eye, e);
        _q.setFromEuler(cam.rotation.set(session.controller.pitch, session.controller.yaw, 0, 'YXZ'));
        cam.quaternion.slerpQuaternions(this.intro.fromQ, _q, e);
      }

      world.animate(this.elapsed, reducedMotion);
      renderer.render(world.scene);

      if (this.pendingPixelSample) this.samplePixelsNow();

      const cpuMs = performance.now() - t0;
      if (dt > 0) {
        const frameMs = dt * 1000;
        this.frameTimes.push(frameMs);
        this.cpuTimes.push(cpuMs);
        if (state !== 'BOOT') renderer.sampleFrame(frameMs, cpuMs);
      }
      this.updateFps(now);
    } catch (err) {
      this.fatal(err);
    }
  }

  private placeMenuCamera(t: number): void {
    const cam = this.renderer?.camera;
    if (!cam) return;
    const a = 0.6 + t * 0.05;
    cam.position.set(Math.cos(a) * 15, 5.2 + Math.sin(t * 0.21) * 0.4, Math.sin(a) * 15);
    cam.lookAt(_lookTarget);
  }

  private placePlayerCamera(c: PlayerController, dt: number, bob: boolean): void {
    const cam = this.renderer?.camera;
    if (!cam) return;
    c.getEye(cam.position);
    if (bob && c.grounded) {
      const speed = c.horizontalSpeed;
      this.bobPhase += speed * dt * 1.7;
      cam.position.y += Math.sin(this.bobPhase * 2) * 0.03 * Math.min(1, speed / 5);
    }
    cam.rotation.set(c.pitch, c.yaw, 0, 'YXZ');
  }

  private updateFps(now: number): void {
    this.fpsFrames++;
    if (this.fpsWindowStart === 0) this.fpsWindowStart = now;
    const span = now - this.fpsWindowStart;
    if (span >= 1000) {
      this.fps = (this.fpsFrames * 1000) / span;
      this.fpsFrames = 0;
      this.fpsWindowStart = now;
    }
    if (this.perfOverlay && now - this.lastOverlay >= 250) {
      this.lastOverlay = now;
      this.perfOverlay.update(this.perfSnapshot());
    }
  }

  perfSnapshot(): PerfSnapshot {
    const r = this.renderer;
    const info = r?.renderer.info;
    const gl = r?.renderer.getContext();
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return {
      state: this.sm.state,
      fps: this.fps,
      frameP50: this.frameTimes.percentile(50),
      frameP95: this.frameTimes.percentile(95),
      frameP99: this.frameTimes.percentile(99),
      cpuP95: this.cpuTimes.percentile(95),
      drawCalls: info?.render.calls ?? 0,
      triangles: info?.render.triangles ?? 0,
      programs: info?.programs?.length ?? 0,
      tickP95: this.tickTimes.percentile(95),
      ticks: this.session?.sim.state.tick ?? 0,
      simTime: this.session?.sim.state.time ?? 0,
      tier: r?.preset.level ?? '-',
      pixelRatio: r?.renderer.getPixelRatio() ?? 0,
      adaptiveScale: r?.adaptive.scale ?? 1,
      buffer: gl ? `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}` : '-',
      heapMB: mem ? mem.usedJSHeapSize / 1048576 : null,
    };
  }

  // ---------------------------------------------------------------- debug hook (read-only)
  private samplePixelsNow(): void {
    const resolve = this.pendingPixelSample;
    this.pendingPixelSample = null;
    if (!resolve || !this.renderer) return;
    const src = this.renderer.canvas;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 36;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return resolve({ distinct: 0, width: src.width, height: src.height });
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4) seen.add(((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0));
    resolve({ distinct: seen.size, width: src.width, height: src.height });
  }

  private installDebugHook(): void {
    if (!this.opts.debug) return;
    const hook = {
      state: () => this.sm.state,
      perf: () => this.perfSnapshot(),
      profile: () => this.renderer?.profileLine() ?? '',
      sim: () => this.session?.sim.view ?? null,
      player: () => {
        const c = this.session?.controller;
        if (!c) return null;
        const f = c.getFeet(new Vector3());
        return { x: f.x, y: f.y, z: f.z, grounded: c.grounded, yaw: c.yaw, pitch: c.pitch };
      },
      pointerLocked: () => this.input?.isLocked ?? false,
      /** Samples the canvas right after the next render (test read-back; not for timing runs). */
      samplePixels: () => new Promise<{ distinct: number; width: number; height: number }>((resolve) => (this.pendingPixelSample = resolve)),
      clockStats: () => ({ totalTicks: this.clock.totalTicks, droppedSeconds: this.clock.droppedSeconds }),
      /** Clears the rolling frame stats so a measurement window starts clean. */
      resetFrameStats: () => {
        this.frameTimes.clear();
        this.cpuTimes.clear();
      },
    };
    (window as unknown as { __gf: typeof hook }).__gf = hook;
  }

  dispose(): void {
    for (const d of this.disposers.splice(0)) d();
    this.teardownRuntime();
  }
}

export function readUrlOptions(search: string, dev: boolean): GameAppOptions {
  const p = new URLSearchParams(search);
  const q = p.get('quality');
  const a = p.get('adaptive');
  return {
    debug: dev || p.has('debug'),
    pinnedQuality: isQualityLevel(q) ? q : null,
    pinnedAdaptive: a === '0' ? false : a === '1' ? true : null,
  };
}
