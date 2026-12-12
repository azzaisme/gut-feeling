/**
 * Keyboard + mouse input for first-person control (spec §5, §15.3).
 * - Key state by `KeyboardEvent.code` (layout independent).
 * - Mouse deltas accumulate only while pointer lock is held and input is enabled.
 * - All key state is cleared on blur, visibility change and pointer-lock loss, so no key sticks.
 * - When a UI panel has focus (`enabled = false`), nothing leaks into gameplay.
 */
export type Action = 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'jump' | 'interact' | 'link' | 'catalogue' | 'rotate' | 'demolish' | 'undo' | 'journal' | 'map' | 'diagnostics' | 'flows' | 'blueprint' | 'emergency' | 'adaptations';

export const DEFAULT_BINDINGS: Readonly<Record<Action, readonly string[]>> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  interact: ['KeyE'],
  link: ['KeyF'],
  catalogue: ['KeyB'],
  rotate: ['KeyR'],
  demolish: ['KeyX'],
  undo: ['KeyZ'],
  journal: ['KeyJ'],
  map: ['KeyM'],
  /** Light diagnostics overlay (spec §5 Tab). Stays in-world: the pointer is not released. */
  diagnostics: ['Tab'],
  /** Hold to show flows on nearby links (spec §10 "hold Alt (remappable)"). */
  flows: ['AltLeft', 'AltRight'],
  /** Blueprint tool: select up to 8 structures, save, then stamp (spec §10, Stage 3). */
  blueprint: ['KeyV'],
  /** Accept the director-assisted emergency dispatch while it is on offer (spec §9.2 safety net). */
  emergency: ['KeyH'],
  /** Neural Adaptations menu (spec §6.4, §13.1). */
  adaptations: ['KeyN'],
};

export const SLOT_KEYS: readonly string[] = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'];

const GAME_KEYS = new Set([...Object.values(DEFAULT_BINDINGS).flat(), ...SLOT_KEYS]);

export class Input {
  private readonly down = new Set<string>();
  private pressedThisFrame = new Set<string>();
  private mouseDx = 0;
  private mouseDy = 0;
  private buttonsPressed = 0;
  private wheel = 0;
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
    this.listen(doc, 'mousedown', (e) => {
      if (!this.locked || !this.enabled) return;
      const b = (e as MouseEvent).button;
      if (b === 0) this.buttonsPressed |= 1;
      else if (b === 2) this.buttonsPressed |= 2;
      else if (b === 1) this.buttonsPressed |= 4;
    });
    this.listen(doc, 'wheel', (e) => {
      if (!this.locked || !this.enabled) return;
      this.wheel += Math.sign((e as WheelEvent).deltaY);
    });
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

  /** A physical key (by code) went down this frame. */
  wasCodePressed(code: string): boolean {
    return this.enabled && this.pressedThisFrame.has(code);
  }

  isCodeDown(code: string): boolean {
    return this.enabled && this.down.has(code);
  }

  /** Mouse button pressed this frame: 0 left, 2 right, 1 middle. */
  wasButtonPressed(button: 0 | 1 | 2): boolean {
    const bit = button === 0 ? 1 : button === 2 ? 2 : 4;
    return this.enabled && (this.buttonsPressed & bit) !== 0;
  }

  /** Wheel steps since last call (+1 = down). */
  consumeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return this.enabled ? w : 0;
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
    this.buttonsPressed = 0;
  }

  clear(): void {
    this.down.clear();
    this.pressedThisFrame.clear();
    this.buttonsPressed = 0;
    this.wheel = 0;
    this.mouseDx = 0;
    this.mouseDy = 0;
  }

  dispose(): void {
    for (const d of this.disposers.splice(0)) d();
    this.clear();
  }
}
