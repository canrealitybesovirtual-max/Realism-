import type { PlacedItem, SoundEvent } from '../core/types';
import { REF, type Graph } from './graph';
import { dbGain, isLoop, LOOP_LEVEL, loopOf, OPEN, shellAt, shotFor, type LoopName, type Shot } from './mix';

type OneShotId = Parameters<typeof shotFor>[0];
interface Voice {
  gain: GainNode;
  wall: BiquadFilterNode | null;
  pan: PannerNode | null;
  src: AudioBufferSourceNode | null;
  until: number;
  score: number;
}
interface Loop extends Voice {
  name: LoopName;
  x: number;
  y: number;
  z: number;
  from: number;
  dur: number;
  gainNow: number;
  rateNow: number;
  target: number;
  rate: number;
  last: number;
  hold: number;
  born: number;
  cut: number;
}

const DROP_DB = -72; // quieter than this at the listener is not worth a voice
const STEAL = 0.007; // seconds to duck a voice that is taken over
/** How long a sound that goes on lasts when it is reported only once: a groomed rat grinds its teeth for a moment, not for one tick. */
const ONCE = 0.55,
  ONCE_BRUX = 1.5;

/** A fixed set of voices. Nothing is created per sound except the source node Web Audio insists on. */
export class Voices {
  private readonly shots: Voice[] = [];
  private readonly flats: Voice[] = [];
  private readonly loops: Loop[] = [];
  private readonly lastAt = new Map<string, number>();
  private readonly lastTake = new Map<unknown, number>();
  private readonly shot: Shot = { takes: [], db: 0, rate: 1, vary: 0, priority: 0, gap: 0, delay: 0 };
  private seed = 0x2f6e2b1;
  /** Listener position, kept by the owner. */
  lx = 0;
  ly = 1.6;
  lz = 0;
  /** What stands about, kept by the owner: a rat in the nest box is heard through its wood. */
  items: readonly PlacedItem[] = [];

  constructor(
    private readonly g: Graph,
    private readonly buffer: AudioBuffer,
    private readonly shift: number,
    shots: number,
    loops: number,
  ) {
    for (let i = 0; i < shots; i++) this.shots.push(this.voice(true));
    for (let i = 0; i < 4; i++) this.flats.push(this.voice(false));
    for (let i = 0; i < loops; i++) {
      const rest = { x: 0, y: 0, z: 0, from: 0, dur: 1, gainNow: 0, rateNow: 1, target: 0, rate: 1, last: 0, hold: 0.5, born: 0, cut: OPEN.cut };
      this.loops.push({ ...this.voice(true), name: 'sniff', ...rest });
    }
  }

  /** Voices sounding now, for the lab page. */
  get active(): number {
    const t = this.g.ctx.currentTime;
    return this.shots.filter(v => v.until > t).length + this.loops.filter(l => l.src).length;
  }

  private voice(positioned: boolean): Voice {
    const gain = new GainNode(this.g.ctx, { gain: 0 });
    let pan: PannerNode | null = null,
      wall: BiquadFilterNode | null = null;
    if (positioned) {
      pan = new PannerNode(this.g.ctx, {
        panningModel: this.g.hrtf ? 'HRTF' : 'equalpower',
        distanceModel: 'inverse',
        refDistance: REF,
        rolloffFactor: 1,
        maxDistance: 50,
      });
      wall = new BiquadFilterNode(this.g.ctx, { type: 'lowpass', frequency: OPEN.cut, Q: -3 });
      gain.connect(wall);
      wall.connect(pan).connect(this.g.dry);
      wall.connect(this.g.wet);
    } else gain.connect(this.g.flat);
    return { gain, wall, pan, src: null, until: 0, score: -999 };
  }

  private rnd(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private distance(x: number, y: number, z: number): number {
    return Math.max(REF, Math.hypot(x - this.lx, y - this.ly, z - this.lz));
  }

  play(e: SoundEvent): void {
    if (e.gain <= 0) return;
    if (isLoop(e.id)) {
      if (e.pos) this.sustain(e.id, e.pos, e.gain, e.pitch);
      return;
    }
    const s = shotFor(e.id as OneShotId, e.pitch, e.surface, this.shot),
      now = this.g.ctx.currentTime;
    const since = now - (this.lastAt.get(e.id) ?? -9);
    if (since < s.gap) return;
    const p = e.pos,
      near = p ? REF / this.distance(p[0], p[1], p[2]) : REF,
      shell = p ? shellAt(this.items, p[0], p[1], p[2]) : OPEN,
      db = s.db + shell.db + 20 * Math.log10(e.gain);
    const here = db + 20 * Math.log10(near / REF);
    if (here < DROP_DB - s.priority * 2) return;
    const v = this.take(p ? this.shots : this.flats, now, s.priority * 12 + here);
    if (!v) return;
    this.lastAt.set(e.id, now);
    // Never the same take twice running, and never quite the same pitch or level.
    let i = Math.floor(this.rnd() * s.takes.length);
    if (i === this.lastTake.get(s.takes)) i = (i + 1) % s.takes.length;
    this.lastTake.set(s.takes, i);
    const [at, dur] = s.takes[i] as [number, number];
    const rate = Math.min(2.5, Math.max(0.4, s.rate * (1 + s.vary * (this.rnd() - 0.5)))),
      level = dbGain(db + (s.vary ? 3 : 0) * (this.rnd() - 0.5)) / (p ? REF : 1);
    const src = new AudioBufferSourceNode(this.g.ctx, { buffer: this.buffer, playbackRate: rate }),
      busy = v.until > now,
      t = now + Math.max(busy ? STEAL : 0, s.delay);
    const a = v.gain.gain;
    a.cancelScheduledValues(now);
    if (busy) {
      a.setTargetAtTime(0, now, STEAL / 4);
      v.src?.stop(now + STEAL);
    }
    a.setValueAtTime(level, t);
    if (p) {
      place(v.pan!, p[0], p[1], p[2]);
      v.wall!.frequency.setValueAtTime(shell.cut, t);
    }
    v.src?.disconnect();
    src.connect(v.gain);
    src.start(t, at + this.shift, dur);
    v.src = src;
    v.until = t + dur / rate;
    v.score = s.priority * 12 + here;
  }

  /** A free voice, else the least important one if this sound matters more. */
  private take(pool: Voice[], now: number, score: number): Voice | null {
    let low: Voice | null = null;
    for (const v of pool) {
      if (v.until <= now) return v;
      if (!low || v.score < low.score) low = v;
    }
    return low && low.score < score ? low : null;
  }

  /** Sounds that go on: the same one near the same place is the same rat, so it is kept going rather than started again. */
  private sustain(name: LoopName, p: readonly [number, number, number], gain: number, pitch: number): void {
    const now = this.g.ctx.currentTime;
    let l: Loop | null = null,
      free: Loop | null = null,
      best = 0.3;
    for (const o of this.loops) {
      if (!o.src) {
        free ??= o;
        continue;
      }
      if (o.name !== name) continue;
      const d = Math.hypot(o.x - p[0], o.y - p[1], o.z - p[2]);
      if (d < best) {
        best = d;
        l = o;
      }
    }
    const near = REF / this.distance(p[0], p[1], p[2]),
      shell = shellAt(this.items, p[0], p[1], p[2]);
    // The wheel reports metres a second; the recording is of one metre a second.
    const rate = name === 'wheel' ? Math.min(2.4, Math.max(0.3, pitch)) ** 0.8 : Math.min(1.7, Math.max(0.6, pitch));
    const at = loopOf(name),
      full = (dbGain(LOOP_LEVEL[name] + shell.db - at.db) * Math.min(gain, 2)) / REF;
    let t = now;
    if (l) l.hold = Math.min(1, Math.max(0.28, 0.6 * l.hold + 0.4 * 2.4 * (now - l.last), (now - l.last) * 1.5));
    else {
      if (20 * Math.log10(full * near) + at.db < DROP_DB) return;
      if (!free) {
        for (const o of this.loops) if (!free || o.score < free.score) free = o;
        if (!free || free.score >= full * near) return;
        this.end(free, now);
        t = now + 0.02;
      }
      l = free;
      l.name = name;
      l.born = t;
      l.hold = name === 'brux' ? ONCE_BRUX : ONCE;
      l.gainNow = 0;
      l.from = at.at[0]! + this.shift;
      l.dur = at.at[1]!;
      l.rateNow = rate * (0.94 + 0.12 * this.rnd());
      if (t === now) l.gain.gain.cancelScheduledValues(now);
      l.gain.gain.setValueAtTime(0, t);
      const src = new AudioBufferSourceNode(this.g.ctx, {
        buffer: this.buffer,
        loop: true,
        loopStart: l.from,
        loopEnd: l.from + l.dur,
        playbackRate: l.rateNow,
      });
      src.connect(l.gain);
      src.start(t, l.from + this.rnd() * l.dur);
      l.src = src;
    }
    if (shell.cut !== l.cut) {
      l.wall!.frequency.setTargetAtTime(shell.cut, t, l.target === 0 ? 0.001 : 0.08);
      l.cut = shell.cut;
    }
    // Glide to where it is now; two heads close together share one sound between them.
    const k = l.target === 0 ? 1 : 0.35;
    if (Math.abs(l.x - p[0]) + Math.abs(l.y - p[1]) + Math.abs(l.z - p[2]) > 0.002 || k === 1) {
      l.x += k * (p[0] - l.x);
      l.y += k * (p[1] - l.y);
      l.z += k * (p[2] - l.z);
      place(l.pan!, l.x, l.y, l.z);
    }
    l.last = now;
    l.target = full;
    l.rate = rate;
    l.score = full * near;
  }

  private end(l: Loop, now: number): void {
    l.gain.gain.cancelScheduledValues(now);
    l.gain.gain.setTargetAtTime(0, now, 0.004);
    l.src!.stop(now + 0.03);
    l.src = null;
    l.target = 0;
  }

  /** Follow the targets and let loops nobody reports any more fade out. */
  update(): void {
    const now = this.g.ctx.currentTime;
    for (const l of this.loops) {
      if (!l.src) continue;
      const silent = now - l.last,
        target = silent > l.hold ? 0 : l.target;
      if (now >= l.born && target !== l.gainNow && (target === 0 || Math.abs(target - l.gainNow) > 0.06 * target)) {
        l.gainNow = target;
        l.gain.gain.setTargetAtTime(target, now, target === 0 ? 0.06 : 0.05);
      }
      if (Math.abs(l.rate - l.rateNow) > 0.05 * l.rateNow && l.name === 'wheel') {
        l.rateNow = l.rate;
        l.src.playbackRate.setTargetAtTime(l.rate, now, 0.12);
      }
      if (silent > l.hold + 0.4) this.end(l, now);
    }
  }
}

function place(pan: PannerNode, x: number, y: number, z: number): void {
  pan.positionX.value = x;
  pan.positionY.value = y;
  pan.positionZ.value = z;
}

/** Decoders put a little silence in front of an MP3 (or not). The file begins with a mark at 0.1 s that says how much. */
export function leadIn(buffer: AudioBuffer): number {
  const d = buffer.getChannelData(0),
    n = Math.min(d.length, Math.floor(0.22 * buffer.sampleRate));
  let k = 0,
    m = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(d[i]!);
    if (a > m) {
      m = a;
      k = i;
    }
  }
  return m > 0.1 ? k / buffer.sampleRate - 0.1 : 0;
}
