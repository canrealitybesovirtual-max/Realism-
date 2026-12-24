import type { Bus, GameState, SoundEvent } from '../core/types';

/** At most one note about news in this many seconds, however much happens. */
const NEWS_GAP = 40,
  COIN_GAP = 6;
/** Things on the laptop's screen that answer to a finger. */
const PRESSABLE = 'button, a, select, [role="button"], input[type="checkbox"], input[type="range"]';

/** The few sounds that belong to no place in the room: the laptop's trackpad and keys, a soft note for news, money coming in. */
export class Cues {
  private readonly e: SoundEvent = { id: 'key', pos: null, gain: 1, pitch: 1 };
  private quiet = 0;
  private money = NaN;
  private sinceCoin = 0;

  constructor(private readonly bus: Bus) {
    const onLaptop = (t: EventTarget | null): t is Element => t instanceof Element && !!t.closest('.laptop');
    document.addEventListener(
      'pointerdown',
      e => {
        if (onLaptop(e.target) && e.target.closest(PRESSABLE)) this.play('key', 1, 1);
      },
      { passive: true },
    );
    document.addEventListener(
      'keydown',
      e => {
        if (!e.repeat && e.target instanceof HTMLInputElement) this.play('type', 0.6, 1);
      },
      { passive: true },
    );
    // A birth has its own sound, and a death is told in silence.
    bus.on('alert', e => {
      if (e.kind !== 'birth' && e.kind !== 'death' && e.kind !== 'money') this.news();
    });
    bus.on('mazeDone', () => this.news());
  }

  update(dt: number, state: GameState): void {
    const { money } = state.economy;
    this.quiet -= dt;
    this.sinceCoin += dt;
    if (money > this.money + 0.5 && this.sinceCoin > COIN_GAP) {
      this.sinceCoin = 0;
      this.play('coin', 1, 1);
    }
    this.money = money;
  }

  private news(): void {
    if (this.quiet > 0) return;
    this.quiet = NEWS_GAP;
    this.play('chime', 1, 1);
  }

  private play(id: SoundEvent['id'], gain: number, pitch: number): void {
    this.e.id = id;
    this.e.gain = gain;
    this.e.pitch = pitch;
    this.bus.emit('sound', this.e);
  }
}
