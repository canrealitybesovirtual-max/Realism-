/**
 * Keeps the screen lit while somebody watches: a phone would dim and lock itself long before a shy rat comes out. It is let go while the
 * clock stands still and when nobody has touched anything for a while, to spare the battery.
 */
const PATIENCE = 600,
  /** Seconds until a browser that said no (a phone saving power) is asked again. */
  AGAIN = 60;

export class Awake {
  private lock: WakeLockSentinel | null = null;
  private quiet = 0;
  private wait = 0;
  constructor() {
    const stir = (): void => {
      this.quiet = 0;
    };
    for (const what of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(what, stir, { passive: true });
  }
  /** Every frame. `on`: the game is being played and time goes on. */
  update(dt: number, on: boolean): void {
    this.quiet += dt;
    this.wait -= dt;
    const want = on && this.quiet < PATIENCE;
    if (!want) {
      void this.lock?.release();
      this.lock = null;
    } else if (!this.lock && this.wait <= 0 && !document.hidden && navigator.wakeLock) {
      this.wait = AGAIN;
      navigator.wakeLock.request('screen').then(
        l => {
          this.lock = l;
          // The browser takes it back by itself when the page is hidden: asked for anew with the next frame that is drawn.
          l.addEventListener('release', () => {
            this.lock = null;
            this.wait = 0;
          });
        },
        () => undefined,
      );
    }
  }
}
