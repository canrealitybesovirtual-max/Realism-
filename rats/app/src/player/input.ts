/**
 * Keyboard, mouse and touch, turned into a few plain numbers. What a press means is the player module's business: it says through `grab` whether a drag
 * belongs to the hand or to the view. The pointer is only ever captured after a click on the room, and one press of Escape gives it back.
 */
import type { StickVisual } from '../ui/ui';

const TAP_MS = 280,
  TAP_PX = 11,
  /** The same for the mouse, which is steadier. */
  TAP_WAY = 6;
interface Finger {
  id: number;
  role: 'stick' | 'look' | 'hand' | 'pair';
  x: number;
  y: number;
  x0: number;
  y0: number;
  at: number;
  moved: number;
}

export interface InputHandlers {
  /** A finger or button went down on the room; true when the hand takes it, so that dragging no longer turns the view. */
  grab(touch: boolean): boolean;
  release(): void;
  tap(touch: boolean): void;
  key(code: string): void;
  /** Whether a click would do something where the mouse is, while that is still free. */
  answers(): boolean;
  /** Such a click: does it. */
  press(): void;
  /** Whether the mouse should be captured by a click now. */
  captures(): boolean;
  /** Keys and drags are somebody else's while a dialog or the laptop is open. */
  busy(): boolean;
  /** Whether a thumb on the lower part of the screen walks. */
  walks(): boolean;
}

export class Input {
  /** Right and forward, -1..1. */
  x = 0;
  z = 0;
  hurry = false;
  /** Pointer in normalised device coordinates; the middle of the view while the mouse is captured. */
  px = 0;
  py = 0;
  touch = false;
  pressed = false;
  /** The mouse is over a button or outside the window, not on the room. */
  away = false;
  /** Gathered since the last `take`: view drag in pixels, wheel or pinch steps, two-finger drag in pixels. */
  readonly drag = { x: 0, y: 0 };
  readonly pan = { x: 0, y: 0 };
  zoom = 0;
  locked = false;
  private readonly down = new Set<string>();
  private readonly fingers = new Map<number, Finger>();
  private readonly off = new AbortController();
  private gap = 0;
  private midX = 0;
  private midY = 0;
  private mouse: 0 | 1 | 2 = 0;
  private mouseHand = false;
  /** The mouse went down, still free, on something that answers a click. Drawn away from there it looks round instead. */
  private waits = false;
  private mouseAt = 0;
  private mouseWay = 0;
  private capturing = false;
  /** The browser would not give the mouse; it is asked again at the next click, and until then pressing and dragging do everything. */
  private refused = false;

  constructor(
    private readonly dom: HTMLElement,
    private readonly stick: StickVisual,
    private readonly on: InputHandlers,
    private readonly lefty: () => boolean,
  ) {
    const s = { signal: this.off.signal },
      slow = { signal: this.off.signal, passive: false };
    dom.style.touchAction = 'none';
    dom.style.userSelect = 'none';
    dom.style.setProperty('-webkit-user-select', 'none');
    addEventListener('keydown', e => this.keyDown(e), s);
    addEventListener(
      'keyup',
      e => {
        this.down.delete(e.code);
        this.axes();
      },
      s,
    );
    addEventListener('blur', () => this.letGo(), s);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.letGo();
      },
      s,
    );
    dom.addEventListener('pointerdown', e => this.pointerDown(e), s);
    dom.addEventListener('pointermove', e => this.pointerMove(e), s);
    dom.addEventListener('pointerup', e => this.pointerUp(e, false), s);
    dom.addEventListener('pointercancel', e => this.pointerUp(e, true), s);
    dom.addEventListener(
      'pointerleave',
      () => {
        this.away = true;
      },
      s,
    );
    dom.addEventListener('contextmenu', e => e.preventDefault(), slow);
    dom.addEventListener(
      'wheel',
      e => {
        if (on.busy()) return;
        e.preventDefault();
        this.zoom -= Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) / 100) * 0.12;
      },
      slow,
    );
    document.addEventListener(
      'pointerlockchange',
      () => {
        this.locked = document.pointerLockElement === dom;
        // The browser may take its time to hand the mouse over. When it is no longer wanted by then, every button would be out of reach.
        if (this.locked && !this.on.captures()) this.free();
        if (this.locked) this.px = this.py = 0;
        else if (this.mouse) {
          this.mouse = 0;
          this.endPress();
        }
      },
      s,
    );
  }

  dispose(): void {
    this.off.abort();
    this.letGo();
    this.free();
  }
  /** Ask for the mouse; browsers may refuse right after Escape, then dragging looks around instead. */
  capture(): void {
    if (this.locked || this.capturing || this.touch) return;
    this.capturing = true;
    const p = this.dom.requestPointerLock() as unknown as Promise<void> | undefined;
    if (p && 'then' in p)
      p.then(
        () => {
          this.capturing = this.refused = false;
        },
        () => {
          this.capturing = false;
          this.refused = true;
        },
      );
    else this.capturing = false;
  }
  free(): void {
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }
  letGo(): void {
    this.down.clear();
    this.axes();
    if (this.pressed) this.endPress();
    this.mouse = 0;
    this.waits = false;
    this.fingers.clear();
    this.stick.hide();
  }
  /** Call at the end of a frame. */
  take(): void {
    this.drag.x = this.drag.y = this.pan.x = this.pan.y = this.zoom = 0;
  }

  private keyDown(e: KeyboardEvent): void {
    const t = e.target as HTMLElement | null;
    if (
      e.defaultPrevented ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) ||
      this.on.busy()
    )
      return;
    if (/^(Arrow|Space)/.test(e.code) && t && t.tagName !== 'BODY' && t !== this.dom) return;
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    if (this.down.has(e.code)) return;
    this.down.add(e.code);
    this.axes();
    if (!e.repeat) this.on.key(e.code);
  }
  private axes(): void {
    const d = this.down,
      k = (a: string, b: string): number => (d.has(a) || d.has(b) ? 1 : 0);
    this.x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    this.z = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    this.hurry = d.has('ShiftLeft') || d.has('ShiftRight');
  }

  private aim(e: PointerEvent): void {
    this.away = false;
    const r = this.dom.getBoundingClientRect();
    this.px = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.py = 1 - ((e.clientY - r.top) / r.height) * 2;
  }
  /**
   * A finger points at things only by tapping them. On one's feet, or sitting, what one has to do with is what one looks at: the middle of the
   * picture, not the place where the thumb that turned the view happened to come off the glass.
   */
  private ahead(): void {
    this.px = this.py = 0;
  }
  /** Keeps the drag when it leaves the canvas; a pointer that is already gone cannot be held. */
  private hold(id: number): void {
    try {
      this.dom.setPointerCapture(id);
    } catch {
      /* lifted again already */
    }
  }
  private startPress(touch: boolean): boolean {
    this.pressed = true;
    return this.on.grab(touch);
  }
  private endPress(): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.on.release();
  }

  private pointerDown(e: PointerEvent): void {
    if (this.on.busy()) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.touch = e.pointerType === 'touch';
    if (!this.touch) {
      if (this.mouse) return;
      if (!this.locked) {
        this.aim(e);
        if (this.on.captures()) {
          this.waits = e.button === 0 && this.on.answers();
          if (this.waits) {
            this.hold(e.pointerId);
            this.mouse = 1;
            this.mouseAt = e.timeStamp;
            this.mouseWay = 0;
            this.mouseHand = false;
            return;
          }
          this.capture();
          if (!this.refused) {
            this.mouse = 1;
            this.mouseAt = -1e9;
            this.mouseWay = 0;
            this.mouseHand = false;
            return;
          }
        }
      }
      this.hold(e.pointerId);
      this.mouse = e.button === 0 ? 1 : 2;
      this.mouseAt = e.timeStamp;
      this.mouseWay = 0;
      this.mouseHand = this.mouse === 1 && this.startPress(false);
      return;
    }
    e.preventDefault();
    this.hold(e.pointerId);
    const f: Finger = { id: e.pointerId, role: 'look', x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: e.timeStamp, moved: 0 };
    const others = [...this.fingers.values()].filter(o => o.role !== 'stick'),
      r = this.dom.getBoundingClientRect(),
      fx = (e.clientX - r.left) / r.width,
      side = this.lefty() ? fx > 0.55 : fx < 0.45;
    if (this.on.walks() && side && e.clientY - r.top > r.height * 0.38 && ![...this.fingers.values()].some(o => o.role === 'stick')) {
      f.role = 'stick';
      this.stick.show(f.x, f.y);
    } else if (others.length && !this.on.walks()) {
      f.role = 'pair';
      others[0]!.role = 'pair';
      if (this.pressed) this.endPress();
      this.fingers.set(f.id, f);
      this.pair(true);
      return;
    } else if (others.length) return;
    else {
      this.aim(e);
      if (this.startPress(true)) f.role = 'hand';
    }
    this.fingers.set(f.id, f);
  }

  private pointerMove(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      this.touch = false;
      if (this.locked) {
        if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) {
          this.drag.x += e.movementX;
          this.drag.y += e.movementY;
        }
        return;
      }
      this.aim(e);
      if (this.mouse) {
        this.mouseWay += Math.abs(e.movementX) + Math.abs(e.movementY);
        if (!this.mouseHand && this.mouseWay > 4) {
          this.drag.x += e.movementX;
          this.drag.y += e.movementY;
        }
        if (this.waits && this.mouseWay >= TAP_WAY) {
          this.waits = false;
          this.capture();
        }
      }
      return;
    }
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x,
      dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
    f.moved = Math.max(f.moved, Math.hypot(f.x - f.x0, f.y - f.y0));
    if (f.role === 'stick') {
      const R = this.stick.radius,
        a = f.x - f.x0,
        b = f.y - f.y0,
        d = Math.hypot(a, b),
        k = d > R ? R / d : 1;
      this.stick.knob(a * k, b * k);
      const m = Math.max(0, Math.min(1, (d / R - 0.12) / 0.8));
      this.x = d ? (a / d) * m : 0;
      this.z = d ? (-b / d) * m : 0;
      this.hurry = d > R * 1.7;
      if (m && this.fingers.size === 1) this.ahead();
    } else if (f.role === 'pair') this.pair(false);
    else {
      this.aim(e);
      if (f.role === 'look' && f.moved > 5) {
        this.drag.x += dx * 1.5;
        this.drag.y += dy * 1.5;
        if (this.on.captures()) this.ahead();
      }
    }
  }

  private pointerUp(e: PointerEvent, broken: boolean): void {
    if (e.pointerType !== 'touch') {
      const b = e.button === 0 ? 1 : 2;
      if (this.mouse !== b) return;
      this.mouse = 0;
      const quick = e.timeStamp - this.mouseAt < TAP_MS && this.mouseWay < TAP_WAY;
      if (this.waits) {
        this.waits = false;
        // (However long it was held: it has not moved, so it means the thing.)
        if (!broken) this.on.press();
        return;
      }
      if (b === 1) {
        this.endPress();
        if (quick && !broken) this.on.tap(false);
      }
      return;
    }
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(f.id);
    const tapped = !broken && e.timeStamp - f.at < TAP_MS && f.moved < TAP_PX;
    if (f.role === 'stick') {
      this.hurry = false;
      this.stick.hide();
      this.axes();
      // A quick tap where the thumb stick lives means the thing under it, like anywhere else.
      if (tapped) {
        this.aim(e);
        this.on.tap(true);
      }
      return;
    }
    if (f.role === 'pair') {
      for (const o of this.fingers.values())
        if (o.role === 'pair') {
          o.role = 'look';
          o.moved = 99;
        }
      return;
    }
    this.aim(e);
    this.endPress();
    if (tapped) this.on.tap(true);
    else if (this.on.captures()) this.ahead();
  }
  /** Two fingers: spreading zooms, moving together pans. */
  private pair(start: boolean): void {
    const [a, b] = [...this.fingers.values()].filter(f => f.role === 'pair');
    if (!a || !b) return;
    const g = Math.hypot(a.x - b.x, a.y - b.y),
      x = (a.x + b.x) / 2,
      y = (a.y + b.y) / 2;
    if (!start) {
      this.zoom += Math.log(Math.max(20, g) / Math.max(20, this.gap)) * 0.75;
      this.pan.x += x - this.midX;
      this.pan.y += y - this.midY;
    }
    this.gap = g;
    this.midX = x;
    this.midY = y;
  }
}
