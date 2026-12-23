import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '../src/core/rng';
import { DAY } from '../src/core/types';
import { ACTIONS, freshMemory, FULL, isTrick, Learner, readMemory, type ActionId, type CueTrick } from '../src/mind/learning';

// (These play out long stretches of life; a busy machine needs its time.)
vi.setConfig({ testTimeout: 120000 });

const value = (l: Learner, t: CueTrick, a: ActionId): number => l.mem.q[t][ACTIONS.indexOf(a)]!;
/** Click-and-treat pairs with nothing asked. */
function charge(l: Learner, n: number, from = 0): number {
  let t = from;
  for (let i = 0; i < n; i++) {
    l.click(t);
    t += 1;
    l.reward(0.9, t);
    t += 12;
    l.tick(t);
  }
  return t;
}

/** The same number of tries, but a dozen a day. */
function daily(l: Learner, t: CueTrick, seed: number, o: Session, from = 0): number {
  let now = from;
  for (let left = o.trials, n = 0; left > 0; left -= 12, n++) {
    now = train(l, t, seed + 1000 * n, { ...o, trials: Math.min(12, left) }, now).t;
    l.forget(l.mem.bio + DAY);
  }
  return now;
}
interface Session {
  trials: number;
  treatAfter: number;
  clicker?: boolean;
  pay?: boolean;
  lure?: number;
}
/**
 * A trainer and a rat, with the timing of the real game: the rat performs, looks up for a moment, then finds something else to do.
 * The trainer pays whatever goes at least as far as the rat usually does.
 */
function train(l: Learner, t: CueTrick, seed: number, o: Session, from = 0): { t: number; right: boolean[] } {
  const rng = makeRng(seed),
    right: boolean[] = [];
  let now = from;
  for (let i = 0; i < o.trials; i++) {
    const a = l.choose(t, o.lure ? { [t]: o.lure } : {}, 1, rng),
      x = isTrick(a) ? l.reach(a, rng) : 0.5,
      k = l.begin(t, a, now);
    now += 1.2;
    l.finish(k, x, now);
    const good = a === t && x >= Math.min(FULL, l.mem.form[t]);
    right.push(a === t && x >= FULL);
    const done = now;
    let paid = !good || o.pay === false;
    if (!paid && o.clicker) l.click(done + 0.25);
    let filler = done + 1.4;
    while (now < done + 9) {
      if (!paid && now >= done + o.treatAfter) {
        l.reward(0.9, now);
        paid = true;
      }
      if (now >= filler) {
        const b = l.choose(t, { come: -9, spin: -9, fetch: -9, jump: -9, lever: -9, stand: t === 'stand' ? -9 : 0 }, 1, rng),
          h = l.begin(t, b, now);
        const until = now + rng.range(0.9, 1.8);
        while (now < until) {
          now += 0.1;
          if (!paid && now >= done + o.treatAfter) {
            l.reward(0.9, now);
            paid = true;
          }
        }
        l.finish(h, 0.5, now);
        filler = now + 0.1;
      }
      now += 0.1;
      l.tick(now);
    }
  }
  return { t: now, right };
}
const mean = (f: (seed: number) => number, n = 24): number => {
  let s = 0;
  for (let i = 0; i < n; i++) s += f(i + 1);
  return s / n;
};
const rat = (): Learner => new Learner(freshMemory(0));

/** Forty tries with the nose led by a treat, then the sign alone. */
function course(l: Learner, t: CueTrick, seed: number, o: Omit<Session, 'trials' | 'lure'>, from = 0, plain = 80): number {
  const now = daily(l, t, seed, { ...o, trials: 40, lure: 0.3 }, from);
  return daily(l, t, seed + 500, { ...o, trials: plain }, now);
}
/** How far the best wrong answer is ahead of the right one. */
const lead = (l: Learner, t: CueTrick): number => Math.max(...ACTIONS.filter((a) => a !== t).map((a) => value(l, t, a))) - value(l, t, t);

describe('learning', () => {
  it('a cue means little at first and much after some prompt practice, on a curve that climbs', () => {
    expect(rat().level('spin')).toBeLessThan(0.05);
    const after = (n: number): number =>
        mean((s) => {
          const l = rat();
          daily(l, 'spin', s, { trials: n, treatAfter: 0.5, lure: 0.3 });
          return l.level('spin');
        }),
      curve = [10, 25, 60].map(after);
    console.log('prompt', curve.map((x) => x.toFixed(2)).join(' '));
    for (let i = 1; i < curve.length; i++) expect(curve[i]!).toBeGreaterThan(curve[i - 1]!);
    expect(curve[0]!).toBeLessThan(0.2);
    expect(curve[1]!).toBeLessThan(0.75);
    expect(curve[2]!).toBeGreaterThan(0.85);
  });
  it('a treat three seconds late teaches something else', () => {
    // The nose is led by hand all the way through, so that the rat does spin and does get paid.
    const run = (s: number, treatAfter: number): Learner => {
      const l = rat();
      daily(l, 'spin', s, { trials: 48, treatAfter, lure: 0.3 });
      return l;
    };
    const late = mean((s) => run(s, 3).level('spin')),
      prompt = mean((s) => run(s, 0.5).level('spin')),
      wrong = mean((s) => lead(run(s, 3), 'spin')),
      right = mean((s) => lead(run(s, 0.5), 'spin'));
    console.log(
      'late',
      late.toFixed(2),
      'prompt',
      prompt.toFixed(2),
      'lead of the best wrong answer',
      wrong.toFixed(2),
      'against',
      right.toFixed(2),
    );
    expect(prompt).toBeGreaterThan(0.8);
    expect(late).toBeLessThan(0.15);
    expect(wrong).toBeGreaterThan(0.02);
    expect(right).toBeLessThan(-0.3);
  });
  it('a charged clicker bridges the same three seconds, an uncharged one does not at first', () => {
    const l0 = rat();
    charge(l0, 15);
    console.log('click worth', l0.mem.click.toFixed(2));
    expect(l0.mem.click).toBeGreaterThan(0.5);
    const lv = mean((s) => {
      const l = rat(),
        t = charge(l, 15);
      course(l, 'spin', s, { treatAfter: 3, clicker: true }, t);
      return l.level('spin');
    });
    console.log('clicker', lv.toFixed(2));
    expect(lv).toBeGreaterThan(0.6);
    const l = rat();
    l.click(0);
    expect(l.mem.q.free.every((q) => q === 0)).toBe(true);
    for (let i = 0; i < 40; i++) {
      l0.click(1000 + i * 20);
      l0.tick(1015 + i * 20);
    }
    expect(l0.mem.click).toBeLessThan(0.1);
  });
  it('shaping: paying small beginnings and then asking for more gets the whole trick; the same treats for anything it does get less far', () => {
    const form = (raise: boolean) =>
      mean((s) => {
        const l = rat(),
          rng = makeRng(s);
        let t = 0;
        for (let treats = 0; treats < 7;) {
          const x = l.reach('lever', rng),
            k = l.begin('lever', 'lever', t);
          l.finish(k, x, t + 1);
          if (!raise || x >= l.mem.form.lever) {
            l.reward(0.9, t + 1.4);
            treats++;
          }
          l.tick(t + 12);
          t += 13;
        }
        return l.mem.form.lever;
      });
    const up = form(true),
      flat = form(false);
    console.log('shaped', up.toFixed(2), 'anything goes', flat.toFixed(2));
    expect(up).toBeGreaterThan(flat + 0.06);
    expect(up).toBeGreaterThan(0.6);
  });
  it('unpaid tricks die out, and come back faster than they were learned', () => {
    let start = 0,
      dead = 0,
      back = 0;
    const n = 16;
    for (let s = 1; s <= n; s++) {
      const l = rat();
      let t = course(l, 'stand', s, { treatAfter: 0.5 });
      start += l.level('stand') / n;
      t = daily(l, 'stand', s + 50, { trials: 144, treatAfter: 0.5, pay: false }, t);
      dead += l.level('stand') / n;
      daily(l, 'stand', s + 90, { trials: 24, treatAfter: 0.5, lure: 0.3 }, t);
      back += l.level('stand') / n;
    }
    const fresh = mean((s) => {
      const l = rat();
      daily(l, 'stand', s + 90, { trials: 24, treatAfter: 0.5, lure: 0.3 });
      return l.level('stand');
    }, n);
    console.log('extinction', start.toFixed(2), dead.toFixed(2), 'again', back.toFixed(2), 'first time', fresh.toFixed(2));
    expect(dead).toBeLessThan(start * 0.65);
    expect(back).toBeGreaterThan(fresh);
  });
  it('practice wears thin: a dozen tries a day do more than all at once, and paying every half-hearted try holds it back', () => {
    const tries = 24,
      lesson = (split: boolean, picky: boolean): number =>
        mean((s) => {
          const l = rat(),
            rng = makeRng(s);
          for (let i = 0; i < tries; i++) {
            if (split && i && i % 12 === 0) l.forget(l.mem.bio + DAY);
            const x = l.reach('spin', rng),
              k = l.begin('spin', 'spin', i * 20);
            l.finish(k, x, i * 20 + 1);
            if (!picky || x >= Math.min(FULL, l.mem.form.spin)) l.reward(0.9, i * 20 + 1.4);
            l.tick(i * 20 + 12);
          }
          return l.level('spin');
        }),
      spread = lesson(true, true),
      massed = lesson(false, true),
      soft = lesson(true, false);
    console.log('24 tries: a dozen a day', spread.toFixed(2), 'at one go', massed.toFixed(2), 'everything paid', soft.toFixed(2));
    expect(spread).toBeGreaterThan(massed + 0.15);
    expect(spread).toBeGreaterThan(soft + 0.1);
  });
  it('forgets over weeks without practice, slower what was practised more', () => {
    const l = rat();
    course(l, 'come', 3, { treatAfter: 0.5 });
    const a = l.level('come'),
      q = value(l, 'come', 'come');
    l.forget(3 * DAY);
    const b = l.level('come');
    l.forget(60 * DAY);
    const c = l.level('come');
    console.log('forget', a.toFixed(2), b.toFixed(2), c.toFixed(2));
    expect(b).toBeGreaterThan(a * 0.85);
    expect(c).toBeLessThan(a * 0.95);
    expect(value(l, 'come', 'come')).toBeGreaterThan(q * 0.3);
    const few = rat();
    course(few, 'come', 3, { treatAfter: 0.5 }, 0, 0);
    const q1 = value(few, 'come', 'come');
    few.forget(60 * DAY);
    expect(value(few, 'come', 'come') / q1).toBeLessThan(value(l, 'come', 'come') / q);
  });
  it('quick rats learn quicker, small rewards teach less, and onlookers pick some of it up', () => {
    const with_ = (quick: number, v: number) =>
      mean((s) => {
        const l = rat(),
          rng = makeRng(s);
        l.quick = quick;
        for (let i = 0; i < 25; i++) {
          const x = l.reach('spin', rng),
            k = l.begin('spin', 'spin', i * 20);
          l.finish(k, x, i * 20 + 1);
          l.reward(v, i * 20 + 1.4);
          l.tick(i * 20 + 12);
        }
        return value(l, 'spin', 'spin');
      });
    expect(with_(1.3, 0.9)).toBeGreaterThan(with_(0.7, 0.9) + 0.05);
    expect(with_(1, 0.35)).toBeLessThan(with_(1, 0.9) - 0.15);
    const l = rat();
    for (let i = 0; i < 25; i++) l.observe('lever', 'lever', 0.9, 0.8, 1);
    const seen = value(l, 'lever', 'lever');
    expect(seen).toBeGreaterThan(0.2);
    expect(l.level('lever')).toBeGreaterThan(rat().level('lever'));
    expect(l.level('lever')).toBeLessThan(0.7);
  });
  it('gets used to harmless things and reads back only sound memories', () => {
    const l = rat();
    for (let i = 0; i < 6; i++) l.habituate('door', 0.3);
    expect(l.usedTo('door')).toBeGreaterThan(0.85);
    l.sensitise('door', 0.7);
    expect(l.usedTo('door')).toBeLessThan(0.35);
    course(l, 'spin', 2, { treatAfter: 0.5 });
    const saved = JSON.parse(JSON.stringify(l.mem)) as unknown;
    expect(new Learner(readMemory(saved, 1e9)).level('spin')).toBeCloseTo(l.level('spin'), 9);
    for (const junk of [null, 3, 'x', {}, { v: 1, q: { spin: [NaN, 'a'] }, form: 7, click: Infinity }])
      expect(readMemory(junk, 0)).toEqual(freshMemory(0));
  });
});
