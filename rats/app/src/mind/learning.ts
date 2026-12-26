import { DAY, type Rng, type TrickId } from '../core/types';
import { clamp } from './util';

/**
 * How a rat learns what a signal means. Plain reinforcement learning on cue-action pairs, with no knowledge of which one is "right":
 *
 * - Everything the rat does within earshot of you goes on a short trace that fades with a time constant of 1.2 s. A reward teaches
 *   each trace at a pace set by how fresh it is, so it teaches whatever came just before it. (Grice 1948: rats needed 20 trials
 *   with food at once, 290 with food 2 s late, 580 with food 5 s late.)
 * - A click is worth what it has come to promise. Once paired with treats it pays on the spot, and the treat that follows is no
 *   surprise, so it teaches nothing more. That is how the clicker bridges the walk to the treat.
 * - How far the rat takes a trick is a number with spread that drifts toward what paid better than usual and away from what paid
 *   nothing (policy gradient). So rewarding small beginnings and then asking for more shapes the full trick, and paying every
 *   half-hearted try only confirms it.
 * - What stops paying fades, and so does what is not practised, soonest what was only just begun.
 * - The mind tires of drill: the tenth try in a row teaches much less than the first, and a few hours of other things make it keen
 *   again. So several short lessons beat one long one.
 */
export const ACTIONS = ['come', 'spin', 'stand', 'fetch', 'jump', 'lever', 'beg', 'sniff', 'groom', 'wander', 'watch'] as const;
export type ActionId = (typeof ACTIONS)[number];
export type CueTrick = Exclude<TrickId, 'maze'>;
/** What was signalled, or 'free' when the rat acted of its own accord. */
export type Context = CueTrick | 'free';
export const CUE_TRICKS: readonly CueTrick[] = ['come', 'spin', 'stand', 'fetch', 'jump', 'lever'];
const CONTEXTS: readonly Context[] = [...CUE_TRICKS, 'free'];
export const isTrick = (a: ActionId): a is CueTrick => (CUE_TRICKS as readonly string[]).includes(a);

/** Trace time constant (s), and how long a promise made by a click is remembered. */
export const TRACE = 1.2;
/** Up to this long after the act (s) a reward still belongs to it for the most part. */
export const IN_TIME = 0.9;
const PROMISE = 12,
  EXPIRE = 8,
  TEMPERATURE = 0.13;
/** Share of the gap to a treat's worth that one prompt treat closes, and how readily the usual reach moves to what was paid. */
const RATE = 0.07,
  SHAPING = 0.9;
/** How much of its keenness one try costs, what share of the learning goes with it, and how fast it comes back (per day). */
const DRILL = 0.045,
  STALE = 0.85,
  REFRESH = 6;
/** How far the trick has to be carried to count. */
export const FULL = 0.8;
/** What a rat is inclined to do anyway when somebody makes a sign at it. */
const INNATE: Record<ActionId, number> = {
  come: 0.16,
  spin: 0.02,
  stand: 0.16,
  fetch: 0.02,
  jump: 0.04,
  lever: 0.04,
  beg: 0.2,
  sniff: 0.3,
  groom: 0.1,
  wander: 0.27,
  watch: 0.24,
};
/** The sign itself (a hand leading the nose, a call) already points toward the trick a little. */
const SIGN = 0.42;
/** What a thing comes to be worth that never pays when signalled: less than nothing, so the rat turns to trying something else. */
const DULL = -0.16;
/** How far an untrained rat takes each trick by itself: half a turn, a nudge at the ball. */
const FORM: Record<CueTrick, number> = { come: 0.4, spin: 0.36, stand: 0.45, fetch: 0.28, jump: 0.3, lever: 0.32 };

/** The part that is saved with the rat. */
export interface LearnMemory {
  v: 1;
  /** Value of each action per context, in the order of ACTIONS. */
  q: Record<Context, number[]>;
  /** How far each trick is usually carried, 0..1, and the reward that has come to be expected for it. */
  form: Record<CueTrick, number>;
  usual: Record<CueTrick, number>;
  trials: Record<CueTrick, number>;
  /** What a click promises, 0..1. */
  click: number;
  /** Tired of practice, 0..1. */
  drill: number;
  /** Getting used to things that turned out harmless: 0 new .. 1 ignored. */
  used: Record<string, number>;
  /** Biological time this was last brought up to date. */
  bio: number;
}
export function freshMemory(bio: number): LearnMemory {
  const q = {} as LearnMemory['q'],
    zero = { come: 0, spin: 0, stand: 0, fetch: 0, jump: 0, lever: 0 };
  for (const c of CONTEXTS) q[c] = ACTIONS.map(() => 0);
  return { v: 1, q, form: { ...FORM }, usual: { ...zero }, trials: { ...zero }, click: 0, drill: 0, used: {}, bio };
}
/** Take up a saved memory; anything that is not one is replaced by a blank one. */
export function readMemory(x: unknown, bio: number): LearnMemory {
  const f = freshMemory(bio),
    m = x as Partial<LearnMemory> | null,
    num = (v: unknown, d: number, hi = 1, lo = 0): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
  if (!m || typeof m !== 'object' || m.v !== 1) return f;
  for (const c of CONTEXTS) {
    const row = m.q?.[c];
    if (Array.isArray(row))
      f.q[c].forEach((_, i) => {
        f.q[c][i] = num(row[i], 0, 1, DULL);
      });
  }
  for (const t of CUE_TRICKS) {
    f.form[t] = num(m.form?.[t], f.form[t]);
    f.usual[t] = num(m.usual?.[t], 0);
    f.trials[t] = num(m.trials?.[t], 0, 1e9);
  }
  f.click = num(m.click, 0);
  f.drill = num(m.drill, 0);
  if (m.used && typeof m.used === 'object') for (const k in m.used) f.used[k] = num(m.used[k], 0);
  if (typeof m.bio === 'number' && Number.isFinite(m.bio)) f.bio = Math.min(m.bio, bio);
  return f;
}

interface Trace {
  on: boolean;
  ctx: Context;
  a: number;
  trick: CueTrick | null;
  /** How far it went. */ x: number;
  from: number;
  end: number;
  open: boolean;
  paid: boolean;
}

export class Learner {
  private readonly traces: Trace[] = [];
  private next = 0;
  private readonly p = new Float64Array(ACTIONS.length);
  private promised = 0;
  private promisedAt = -1e9;
  private clicked = false;
  /** How far it had got with what it was doing at the last click (1: it was not in the middle of anything). */
  heardAt = 1;
  quick = 1;
  constructor(readonly mem: LearnMemory) {
    for (let i = 0; i < 10; i++) this.traces.push({ on: false, ctx: 'free', a: 0, trick: null, x: 0, from: 0, end: 0, open: false, paid: false });
  }

  /** How much of a lesson still goes in, 1 fresh. */
  get keen(): number {
    return 1 - STALE * this.mem.drill;
  }
  private get rate(): number {
    return RATE * this.quick * this.keen;
  }

  // ─────────────────────────────── choosing
  /**
   * What to do about a signal. `bias` adds to the value of single actions (a treat held out, an action that is impossible here = -9);
   * `noise` >= 1 blurs the choice (fear, distraction, sleepiness).
   */
  choose(ctx: Context, bias: Partial<Record<ActionId, number>>, noise: number, rng: Rng): ActionId {
    const n = this.weigh(ctx, bias, noise);
    let r = rng() * n;
    for (let i = 0; i < ACTIONS.length; i++) if ((r -= this.p[i]!) <= 0) return ACTIONS[i]!;
    return 'watch';
  }
  private weigh(ctx: Context, bias: Partial<Record<ActionId, number>>, noise: number): number {
    const q = this.mem.q[ctx],
      T = TEMPERATURE * noise;
    let sum = 0;
    for (let i = 0; i < ACTIONS.length; i++) {
      const a = ACTIONS[i]!;
      if ((bias[a] ?? 0) < -5) {
        this.p[i] = 0;
        continue;
      }
      sum += this.p[i] = Math.exp((q[i]! + INNATE[a] + (a === ctx ? SIGN : 0) + (bias[a] ?? 0)) / T);
    }
    return sum;
  }
  /** Chance of the asked action when nothing distracts. */
  sure(t: CueTrick): number {
    const n = this.weigh(t, NO_BIAS, 1);
    return this.p[ACTIONS.indexOf(t)]! / n;
  }
  /** Spread of how far a trick is carried; practice makes it even. */
  private spread(t: CueTrick): number {
    return 0.07 + 0.1 / (1 + this.mem.trials[t] / 25);
  }
  private usualReach(t: CueTrick): number {
    return this.mem.form[t] + 0.12 * this.mem.q[t][ACTIONS.indexOf(t)]!;
  }
  /** How far it will take the trick this time, 0..1. Wanting it more carries it further. */
  reach(t: CueTrick, rng: Rng): number {
    return clamp(this.usualReach(t) + rng.gauss(0, this.spread(t)), 0.05, 1);
  }
  /** Chance of doing the right thing all the way: the number behind the records page. */
  level(t: CueTrick): number {
    const z = (this.usualReach(t) - FULL) / this.spread(t);
    return this.sure(t) / (1 + Math.exp(-1.7 * z));
  }

  // ─────────────────────────────── doing
  /** Something was begun. Returns a handle for `carry` and `finish`. */
  begin(ctx: Context, a: ActionId, now: number, trick: CueTrick | null = isTrick(a) ? a : null): number {
    const k = this.next;
    this.next = (k + 1) % this.traces.length;
    const e = this.traces[k]!;
    if (e.on) this.settle(e);
    e.on = true;
    e.ctx = ctx;
    e.a = ACTIONS.indexOf(a);
    e.trick = trick;
    e.x = 0;
    e.from = e.end = now;
    e.open = true;
    e.paid = false;
    if (trick && ctx === trick) this.mem.trials[trick]++;
    if (ctx !== 'free' && isTrick(a)) this.mem.drill += DRILL * (1 - this.mem.drill);
    return k;
  }
  /** How far it has got (0..1 of the full trick). */
  carry(k: number, x: number): void {
    const e = this.traces[k];
    if (e?.open) e.x = x;
  }
  finish(k: number, x: number, now: number): void {
    const e = this.traces[k];
    if (e?.open) {
      e.x = x;
      e.end = now;
      e.open = false;
    }
  }

  /** Not getting anything for this one says nothing (somebody else was asked). */
  excuse(k: number): void {
    const e = this.traces[k];
    if (e?.on) e.paid = true;
  }

  /** Food (or something as good) worth `value` 0..1. */
  reward(value: number, now: number): void {
    const left = this.clicked ? this.promised * Math.exp(-(now - this.promisedAt) / PROMISE) : 0;
    if (this.clicked) {
      this.mem.click += 0.24 * this.quick * (value * Math.exp(-(now - this.promisedAt) / PROMISE) - this.mem.click);
      this.clicked = false;
    }
    this.credit(Math.max(0, value - left), now);
  }
  /** The clicker: pays what clicks have come to be worth. */
  click(now: number): void {
    this.settleClick();
    this.heardAt = this.traces.find(e => e.on && e.open)?.x ?? 1;
    this.credit(this.mem.click, now);
    this.promised = this.mem.click;
    this.promisedAt = now;
    this.clicked = true;
  }
  /** The sight of a treat coming is a promise by itself, a weaker one. */
  glimpse(now: number, value: number): void {
    if (!this.clicked) this.credit(value * 0.65, now);
  }

  private freshness(e: Trace, now: number): number {
    // Something only just begun has hardly left a trace yet.
    return e.open ? 1 - Math.exp(-(now - e.from) / 0.5) : Math.exp(-(now - e.end) / TRACE);
  }
  /**
   * What is on the trace shares one surprise (Rescorla and Wagner 1972): a treat that the last thing done already explains
   * teaches nothing about the things before it. So a late treat goes to whatever the rat turned to in the meantime.
   */
  private credit(value: number, now: number): void {
    if (value < 0.01) return;
    let known = 0;
    for (const e of this.traces) if (e.on) known += this.freshness(e, now) * Math.max(0, this.mem.q[e.ctx][e.a]!);
    for (const e of this.traces) {
      if (!e.on) continue;
      const fresh = this.freshness(e, now);
      if (fresh > 0.01) this.learn(e, value, fresh, e.paid ? value : Math.max(0, value - known));
    }
  }
  private learn(e: Trace, value: number, fresh: number, surprise: number): void {
    const row = this.mem.q[e.ctx],
      r = fresh * (e.ctx === 'free' ? this.rate * 0.5 : this.rate);
    if (e.trick) this.shape(e.trick, e.x, value, fresh, e.paid);
    // (A second payment for the same act, the treat after the click, adds to the first.)
    row[e.a] = clamp(row[e.a]! + r * surprise, DULL, 1);
    if (value * fresh > 0.06) e.paid = true;
  }
  private shape(t: CueTrick, x: number, value: number, fresh: number, more = false): void {
    const m = this.mem,
      gain = fresh * (value - (more ? 0 : 0.5 * m.usual[t]));
    m.form[t] = clamp(m.form[t] + SHAPING * this.quick * this.keen * gain * (x - m.form[t]), 0.05, 1);
    if (!more) m.usual[t] += 0.12 * fresh * (value - m.usual[t]);
  }
  /** A trace has gone cold: what never paid loses value. */
  private settle(e: Trace): void {
    e.on = e.open = false;
    if (e.paid) return;
    // (Going unpaid sinks in however tired the mind is of practice.)
    const row = this.mem.q[e.ctx],
      q = row[e.a]!,
      rate = RATE * this.quick;
    // Something that has paid is missed when it does not; something that never did just grows dull, slowly.
    row[e.a] = e.ctx === 'free' ? q * (1 - rate * 0.08) : q + rate * (q > 0.05 ? 0.6 : 0.2) * (DULL - q);
    if (e.trick && e.ctx === e.trick) this.shape(e.trick, e.x, 0, 1);
  }
  private settleClick(): void {
    if (this.clicked) {
      this.clicked = false;
      this.mem.click *= 1 - 0.1 * this.quick;
    }
  }
  /** Call now and then (several times a second is plenty). */
  tick(now: number): void {
    // Whatever was broken off half way counts as over.
    for (const e of this.traces)
      if (e.open && now - e.from > 14) {
        e.open = false;
        e.end = now;
      }
    for (const e of this.traces) if (e.on && !e.open && now - e.end > EXPIRE) this.settle(e);
    if (this.clicked && now - this.promisedAt > EXPIRE + 2) this.settleClick();
  }

  // ─────────────────────────────── other sources
  /** Watching somebody else be paid for something, at a fraction of the rate. `share` 0..1: attention, kinship, age. */
  observe(ctx: Context, a: ActionId, x: number, g: number, share: number): void {
    const i = ACTIONS.indexOf(a),
      row = this.mem.q[ctx];
    if (g > row[i]!) row[i] = row[i]! + this.rate * 0.5 * share * (g - row[i]!);
    if (isTrick(a) && x > this.mem.form[a]) this.mem.form[a] += 0.05 * share * (x - this.mem.form[a]);
  }
  /** The freshest trick this rat tried, for onlookers. */
  latest(now: number): { ctx: Context; a: ActionId; x: number } | null {
    let best: Trace | null = null;
    for (const e of this.traces) if (e.on && e.trick && now - e.end < 4 && (!best || e.end > best.end)) best = e;
    return best && { ctx: best.ctx, a: ACTIONS[best.a]!, x: best.x };
  }

  /** Days without practice. The better rehearsed, the longer it lasts. */
  forget(bio: number): void {
    const m = this.mem,
      days = (bio - m.bio) / DAY;
    if (days <= 0) return;
    m.bio = bio;
    for (const c of CONTEXTS) {
      const n = c === 'free' ? 20 : m.trials[c],
        k = Math.exp(-days / (9 + 0.55 * Math.min(n, 120)));
      for (let i = 0; i < ACTIONS.length; i++) m.q[c][i] = m.q[c][i]! * k;
    }
    for (const t of CUE_TRICKS) {
      const k = Math.exp(-days / (60 + Math.min(m.trials[t], 120)));
      m.form[t] = FORM[t] + (m.form[t] - FORM[t]) * k;
      m.usual[t] *= k;
    }
    m.click *= Math.exp(-days / 60);
    m.drill *= Math.exp(-days * REFRESH);
    for (const w in m.used) {
      const v = m.used[w]! * Math.exp(-days / 5);
      if (v < 0.01) delete m.used[w];
      else m.used[w] = v;
    }
  }
  /** How familiar something has become, and one more harmless encounter with it. */
  usedTo(what: string): number {
    return this.mem.used[what] ?? 0;
  }
  habituate(what: string, by: number): void {
    const u = this.mem.used[what] ?? 0;
    this.mem.used[what] = u + by * (1 - u);
  }
  sensitise(what: string, by: number): void {
    this.mem.used[what] = (this.mem.used[what] ?? 0) * (1 - by);
  }
}
const NO_BIAS: Partial<Record<ActionId, number>> = {};
