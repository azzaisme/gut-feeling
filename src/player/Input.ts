/**
 * Keyboard + mouse input for first-person control (spec §5, §15.3).
 * - Key state by `KeyboardEvent.code` (layout independent).
 * - Mouse deltas accumulate only while pointer lock is held and input is enabled.
 * - All key state is cleared on blur, visibility change and pointer-lock loss, so no key sticks.
 * - When a UI panel has focus (`enabled = false`), nothing leaks into gameplay.
 */
export type Action = 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump';

export const DEFAULT_BINDINGS: Readonly<Record<Action, readonly string[]>> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
};

const GAME_KEYS = new Set(Object.values(DEFAULT_BINDINGS).flat());

export class Input {
  private readonly down = new Set<string>();
  private pressedThisFrame = new Set<string>();
  private mouseDx = 0;
  private mouseDy = 0;
  private locked = false;
  private readonly disposers: (() => void)[] = [];
  /** Gameplay input is only read while enabled (PLAYING state, no panel open). */
  enabled = false;
  bindings: Record<Action, readonly string[]> = { ...DEFAULT_BINDINGS };
  onPointerLockChange: ((locked: boolean) => void) | null = null;
  onPointerLockError: (() => void) | null = null;

  constructor(private readonly target: HTMLElement) {
    const doc = target.ownerDocument;
    const win = doc.defaultView ?? window;
    this.listen(win, 'keydown', (e) => this.onKeyDown(e as KeyboardEvent));
    this.listen(win, 'keyup', (e) => this.onKeyUp(e as KeyboardEvent));
    this.listen(win, 'blur', () => this.clear());
    this.listen(doc, 'visibilitychange', () => {
      if (doc.visibilityState !== 'visible') this.clear();
    });
    this.listen(doc, 'mousemove', (e) => this.onMouseMove(e as MouseEvent));
    this.listen(doc, 'pointerlockchange', () => {
      const now = doc.pointerLockElement === this.target;
      if (now === this.locked) return;
      this.locked = now;
      if (!now) this.clear();
      this.onPointerLockChange?.(now);
    });
    this.listen(doc, 'pointerlockerror', () => {
      this.clear();
      this.onPointerLockError?.();
    });
    // Only suppress the context menu while gameplay input is active (right click = cancel).
    this.listen(target, 'contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });
  }

  private listen(t: EventTarget, type: string, fn: (e: Event) => void): void {
    t.addEventListener(type, fn);
    this.disposers.push(() => t.removeEventListener(type, fn));
  }

  get isLocked(): boolean {
    return this.locked;
  }

  /**
   * Request pointer lock. Must be called from a user gesture. Resolves true when lock is held.
   * Browsers reject a request shortly after the user pressed Esc; callers show a retry prompt.
   */
  async requestLock(): Promise<boolean> {
    if (this.locked) return true;
    try {
      const r = this.target.requestPointerLock() as unknown;
      if (r && typeof (r as Promise<void>).then === 'function') await (r as Promise<void>);
    } catch {
      this.onPointerLockError?.();
      return false;
    }
    // Older implementations return void; wait briefly for the change event.
    if (!this.locked) {
      await new Promise<void>((resolve) => setTimeout(resolve, 150));
    }
    return this.locked;
  }

  releaseLock(): void {
    const doc = this.target.ownerDocument;
    if (doc.pointerLockElement) doc.exitPointerLock();
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) this.pressedThisFrame.add(e.code);
    this.down.add(e.code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.down.delete(e.code);
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.locked || !this.enabled) return;
    // Guard against the occasional huge spike some browsers report when lock is (re)acquired.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    this.mouseDx += e.movementX;
    this.mouseDy += e.movementY;
  }

  isDown(action: Action): boolean {
    if (!this.enabled) return false;
    for (const code of this.bindings[action]) if (this.down.has(code)) return true;
    return false;
  }

  /** True once per physical press (no key repeat). Cleared by endFrame(). */
  wasPressed(action: Action): boolean {
    if (!this.enabled) return false;
    for (const code of this.bindings[action]) if (this.pressedThisFrame.has(code)) return true;
    return false;
  }

  /** Read and reset the accumulated mouse delta. */
  consumeMouse(out: { x: number; y: number }): { x: number; y: number } {
    out.x = this.mouseDx;
    out.y = this.mouseDy;
    this.mouseDx = 0;
    this.mouseDy = 0;
    return out;
  }

  endFrame(): void {
    if (this.pressedThisFrame.size) this.pressedThisFrame.clear();
  }

  clear(): void {
    this.down.clear();
    this.pressedThisFrame.clear();
    this.mouseDx = 0;
    this.mouseDy = 0;
  }

  dispose(): void {
    for (const d of this.disposers.splice(0)) d();
    this.clear();
  }
}
