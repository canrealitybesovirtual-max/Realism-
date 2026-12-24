import type { GameState } from '../core/types';
import type { Graph } from './graph';
import { bedOf, bedWeights, dbGain, type BedName, type BedWeights } from './mix';

const NAMES: readonly BedName[] = ['day', 'evening', 'street', 'rain'];
/** Level of each recording in the room with the curtains open, dB full scale. */
const LEVEL: Record<BedName, number> = { day: -40, evening: -47, street: -40, rain: -39 };
const PAD = 0.3; // each file carries this much of its own loop on both ends, so any decoder delay still loops cleanly
/** Stretches of a recording follow each other in no order, each melting into the next, so that no bird ever sings on the minute. */
const MELT = 4,
  SHORTEST = 13,
  LONGEST = 27,
  AHEAD = 6;
const RISE = Float32Array.from({ length: 33 }, (_, i) => Math.sin(((i / 32) * Math.PI) / 2)),
  FALL = RISE.slice().reverse();
interface Bed {
  gain: GainNode;
  buffer: AudioBuffer | null;
  loading: boolean;
  now: number;
  retryAt: number;
  quietSince: number;
  /** when the next stretch begins */ next: number;
}

/** The quiet room, and the world behind the glass: heard mostly from the window, duller with the curtains drawn. */
export class Ambience {
  private readonly beds = {} as Record<BedName, Bed>;
  private readonly weights: BedWeights = { day: 0, evening: 0, street: 0, rain: 0 };
  private readonly tone: BiquadFilterNode;
  private readonly outside: GainNode;
  private curtain = -1;
  private next = 0;

  constructor(
    private readonly g: Graph,
    private readonly fetchBed: (name: BedName) => Promise<AudioBuffer>,
  ) {
    const { ctx } = g;
    this.outside = new GainNode(ctx, { gain: 1 });
    this.tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4200, Q: 0.4 });
    // About half arrives from the window, the rest already spread round the room.
    const win = new PannerNode(ctx, {
      panningModel: g.hrtf ? 'HRTF' : 'equalpower',
      distanceModel: 'inverse',
      refDistance: 2,
      rolloffFactor: 0.5,
      positionX: 1.75,
      positionY: 1.5,
      positionZ: 0.15,
    });
    this.outside.connect(this.tone);
    this.tone
      .connect(new GainNode(ctx, { gain: 0.9 }))
      .connect(win)
      .connect(g.bed);
    this.tone.connect(new GainNode(ctx, { gain: 0.5 })).connect(g.bed);
    for (const n of NAMES) {
      const gain = new GainNode(ctx, { gain: 0 });
      gain.connect(this.outside);
      this.beds[n] = { gain, buffer: null, loading: false, now: 0, retryAt: 0, quietSince: 0, next: 0 };
    }
    this.room();
  }

  /** The sound of nothing much: air, very low and soft. */
  private room(): void {
    const { ctx } = this.g,
      sr = ctx.sampleRate,
      n = Math.floor(7.3 * sr),
      over = Math.floor(0.5 * sr),
      buf = ctx.createBuffer(2, n, sr);
    let seed = 99;
    for (let c = 0; c < 2; c++) {
      const x = new Float32Array(n + over);
      let a = 0,
        b = 0,
        e = 0;
      for (let i = 0; i < x.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        a += 0.028 * (seed / 2147483648 - 1 - a);
        b += 0.004 * (a - b);
        x[i] = a - b; // roughly 30-200 Hz falling gently above
      }
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) {
        const k = i < over ? i / over : 1;
        d[i] = x[i]! * Math.sin((k * Math.PI) / 2) + (i < over ? x[n + i]! * Math.cos((k * Math.PI) / 2) : 0);
        e += d[i]! * d[i]!;
      }
      const k = dbGain(-20) / Math.sqrt(e / n);
      for (let i = 0; i < n; i++) d[i]! *= k;
    }
    const src = new AudioBufferSourceNode(ctx, { buffer: buf, loop: true }),
      gain = new GainNode(ctx, { gain: dbGain(-25) });
    src.connect(gain).connect(this.g.bed);
    src.start();
  }

  update(state: GameState): void {
    const now = this.g.ctx.currentTime;
    if (now < this.next) return;
    this.next = now + 0.5;
    const open = Math.min(1, Math.max(0, state.room.curtains));
    if (Math.abs(open - this.curtain) > 0.02) {
      const t = this.curtain < 0 ? 0.01 : 0.3;
      this.curtain = open;
      this.tone.frequency.setTargetAtTime(1500 + 2900 * open, now, t);
      this.outside.gain.setTargetAtTime(dbGain(-5 * (1 - open)), now, t);
    }
    bedWeights(state.seed, state.time.bio, state.time.speed, this.weights);
    for (const n of NAMES) {
      const b = this.beds[n],
        w = this.weights[n];
      if (w > 0.01) b.quietSince = now;
      else if (b.buffer && now - b.quietSince > 90) b.buffer = null; // hours until it is needed again: give the memory back
      if (!b.buffer) {
        if (w > 0.01 && !b.loading && now >= b.retryAt) this.start(n, b);
        continue;
      }
      while (w > 0.01 && b.next < now + AHEAD) this.stretch(n, b, now);
      if (Math.abs(w - b.now) > 0.01) {
        b.now = w;
        b.gain.gain.setTargetAtTime(w * dbGain(LEVEL[n] - bedOf(n).db), now, 2.5);
      }
    }
  }

  private start(name: BedName, b: Bed): void {
    b.loading = true;
    this.fetchBed(name)
      .then(buffer => {
        b.buffer = buffer;
        b.next = 0;
        b.now = -1;
      })
      .catch(() => {
        b.retryAt = this.g.ctx.currentTime + 60;
      })
      .finally(() => {
        b.loading = false;
      });
  }

  private stretch(name: BedName, b: Bed, now: number): void {
    const { ctx } = this.g,
      s = bedOf(name).s,
      at = Math.max(now + 0.02, b.next),
      len = SHORTEST + (LONGEST - SHORTEST) * Math.random();
    const src = new AudioBufferSourceNode(ctx, {
      buffer: b.buffer,
      loop: true,
      loopStart: PAD,
      loopEnd: PAD + s,
      playbackRate: 0.97 + 0.06 * Math.random(),
    });
    const env = new GainNode(ctx, { gain: 0 });
    env.gain.setValueCurveAtTime(RISE, at, MELT);
    env.gain.setValueCurveAtTime(FALL, at + len, MELT);
    src.connect(env).connect(b.gain);
    src.start(at, PAD + Math.random() * s);
    src.stop(at + len + MELT);
    src.onended = () => env.disconnect();
    b.next = at + len;
  }
}
