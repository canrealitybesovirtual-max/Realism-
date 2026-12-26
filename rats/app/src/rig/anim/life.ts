import { makeRng } from '../../core/rng';
import { SNEEZE, type Morph, type RatRuntime, type Rng } from '../../core/types';
import { clamp, frac, lerp, noise, spring, ss, TAU } from './math';
import { C, type Pose } from './pose';

/** A sneeze: the head goes up with the breath, is thrown down with it, and comes back; -0.3..1, `t` seconds after the breath was drawn. */
export const sneeze = (t: number): number =>
  t < SNEEZE ? -0.3 * ss(t, 0, SNEEZE) : t < SNEEZE + 0.07 ? lerp(-0.3, 1, ss(t, SNEEZE, SNEEZE + 0.07)) : 1 - ss(t, SNEEZE + 0.07, SNEEZE + 0.4);

/** What never stops in a living rat: breath, sniffing and whisking in step, blinks, ear turns, glances, small shifts of weight. */
export class Life {
  private readonly rng: Rng;
  private readonly seed: number;
  t = 0;
  /** 0..1 chest fill, sniff cycle -1..1 and its strength. */
  breath = 0;
  sniff = 0;
  sniffAmp = 0;
  whisk = 0;
  blinkL = 0;
  blinkR = 0;
  /** Glance direction added to the look, spring driven: [yaw, v, pitch, v]. */
  readonly glance = new Float64Array(4);
  readonly ear = new Float64Array(4);
  private breathAt = 0;
  private sniffAt = 0;
  private bout = 0;
  private boutOn = true;
  private blinkIn: number;
  private blinkT = -1;
  private blinkSide = 0;
  private blinkLen = 0.16;
  private readonly earIn = new Float64Array(2);
  private readonly earTo = new Float64Array(2);
  private glanceIn = 0.5;
  private glanceY = 0;
  private glanceP = 0;
  constructor(seed: number) {
    this.rng = makeRng(seed ^ 0x51f3);
    this.seed = seed & 1023;
    this.blinkIn = this.rng.range(3, 12);
    this.breathAt = this.rng();
    this.sniffAt = this.rng();
    this.t = this.rng() * 100;
  }

  update(dt: number, p: Pose, mood: RatRuntime['mood'], m: Morph, moving: number, asleep: number): void {
    const r = this.rng;
    this.t += dt;
    const awake = 1 - asleep,
      arousal = mood.arousal;
    // Sniffing comes in bouts; breath and sniff are the same air, so the slow breath shrinks while it sniffs.
    this.bout -= dt;
    if (this.bout < 0) {
      this.boutOn = !this.boutOn;
      this.bout = this.boutOn ? r.range(0.7, 3.2) * (1 + arousal) : r.range(0.25, 2.2) * (1.3 - arousal);
    }
    const want = clamp(p[C.sniff]! * (this.boutOn ? 1 : 0.18)) * awake;
    this.sniffAmp += (want - this.sniffAmp) * (1 - Math.exp(-dt * 9));
    const hz = clamp(6.4 + 1.5 * p[C.sniff]! + 3.2 * arousal * arousal + 0.8 * noise(this.t * 0.7, this.seed), 5.5, 12);
    this.sniffAt = frac(this.sniffAt + dt * hz);
    const s = Math.sin(TAU * this.sniffAt);
    this.sniff = s;
    // Whiskers sweep forward fast and drift back slower, with the inhalation.
    this.whisk = (0.62 * s + 0.2 * Math.sin(2 * TAU * this.sniffAt + 0.7)) * this.sniffAmp;
    const bhz = (1.15 + 0.55 * awake + 0.6 * arousal * awake + 0.5 * moving) * Math.pow(m.scale, -0.35);
    this.breathAt = frac(this.breathAt + dt * bhz);
    const b = this.breathAt,
      slow = b < 0.42 ? ss(b, 0, 0.42) : 1 - ss(b, 0.42, 0.95);
    this.breath = clamp(slow * (0.55 + 0.45 * asleep) * (1 - 0.6 * this.sniffAmp) + (0.5 + 0.5 * s) * 0.32 * this.sniffAmp) * p[C.breath]!;

    this.blinkIn -= dt;
    if (this.blinkIn < 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.blinkLen = r.range(0.12, 0.22);
      this.blinkSide = r.chance(0.12) ? (r.chance(0.5) ? 1 : 2) : 0;
      this.blinkIn = r.range(7, 26) * (1 - 0.5 * mood.sleepiness);
    }
    let bl = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const x = this.blinkT / this.blinkLen;
      bl = x < 0.35 ? ss(x, 0, 0.35) : 1 - ss(x, 0.45, 1);
      if (x >= 1) this.blinkT = -1;
    }
    const lids = clamp(Math.max(p[C.lid]!, 1 - m.eyesOpen, 0.38 * ss(mood.sleepiness, 0.55, 1) * awake));
    this.blinkL = Math.max(lids, this.blinkSide === 2 ? 0 : bl);
    this.blinkR = Math.max(lids, this.blinkSide === 1 ? 0 : bl);

    // Each ear turns on its own in quick flicks; now and then both go together.
    for (let e = 0; e < 2; e++) {
      this.earIn[e]! -= dt;
      if (this.earIn[e]! < 0) {
        this.earIn[e] = r.range(0.35, 3.8) * (1.5 - arousal) + asleep * r.range(3, 14);
        const to = r.gauss(0.05, 0.24) * (awake * 0.85 + 0.15);
        this.earTo[e] = to;
        if (r.chance(0.3)) {
          this.earTo[1 - e] = to;
          this.earIn[1 - e] = r.range(0.6, 2.5);
        }
      }
      spring(this.ear, e * 2, this.earTo[e]!, 34, dt);
    }
    this.glanceIn -= dt;
    if (this.glanceIn < 0) {
      this.glanceIn = r.range(0.35, 2.4) * (1.45 - arousal);
      this.glanceY = clamp(r.gauss(0, 0.36), -0.9, 0.9);
      this.glanceP = clamp(r.gauss(-0.02, 0.15), -0.4, 0.35);
    }
    const k = p[C.idle]! * awake * (1 - 0.65 * moving);
    spring(this.glance, 0, this.glanceY * k, 17, dt);
    spring(this.glance, 2, this.glanceP * k, 17, dt);
  }
  /** Slow drift of the standing body, -1..1. */
  drift(channel: number, hz: number): number {
    return noise(this.t * hz, this.seed + channel * 17);
  }
}
