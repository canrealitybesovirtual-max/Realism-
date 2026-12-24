import { describe, expect, it, vi } from 'vitest';
import { DAY, type GameState, type Rat } from '../src/core/types';
import { CAGE } from '../src/world/kinds';
import { at, clear, friends, house, type House } from './mindkit';

// (These play out long stretches of life; a busy machine needs its time.)
vi.setConfig({ testTimeout: 120000 });

type Peek = { goal: string; asleep: boolean };
const agent = (h: House, r: Rat): Peek => (h.minds as unknown as { hub: { agents: Map<string, Peek> } }).hub.agents.get(r.id)!;
const full = (s: GameState): void => {
  clear(s);
  for (const i of s.items) if (i.kind === 'foodBowl' || i.kind === 'waterBottle') i.amount = 900;
};
/** Counts how often a rat set out on each thing. */
const starts = (h: House, rats: Rat[], seconds: number): Record<string, number> => {
  const n: Record<string, number> = {},
    was = new Map<string, string>();
  h.run(
    seconds,
    () => {
      for (const r of rats) {
        const g = agent(h, r).goal;
        if (was.get(r.id) !== g) {
          was.set(r.id, g);
          if (g) n[g] = (n[g] ?? 0) + 1;
        }
      }
    },
    60,
  );
  return n;
};

describe('living together', () => {
  it('scuffles settle who gives way: an order appears, it holds, and size and nerve decide it more often than not', () => {
    let right = 0,
      pairs = 0,
      firm = 0,
      sum = 0;
    const n: Record<string, number> = {};
    for (const seed of [1, 2, 3, 4]) {
      const h = house(seed, full);
      at(h.s, 18);
      const rats = [0, 1, 2, 3].map((i) => h.add('m', 70 + i * 5, { bold: 0.15 + 0.23 * i }));
      for (const a of rats) for (const b of rats) if (a !== b) friends(h.s, a, b, 0.6);
      h.run(1);
      const c = starts(h, rats, 1440);
      for (const k in c) n[k] = (n[k] ?? 0) + c[k]!;
      const half = rats.map((a) => rats.map((b) => a.bonds[b.id]?.dominance ?? 0));
      h.run(600, undefined, 60);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < i; j++) {
          const a = rats[i]!,
            b = rats[j]!,
            d = a.bonds[b.id]!.dominance;
          expect(b.bonds[a.id]!.dominance).toBeCloseTo(-d, 9);
          pairs++;
          sum += Math.abs(d);
          if (Math.abs(half[i]![j]!) > 0.1) {
            firm += Math.sign(half[i]![j]!) === Math.sign(d) ? 1 : -1;
          }
          const strength = (5 * (a.weight - b.weight)) / (a.weight + b.weight) + 1.4 * (a.personality.bold - b.personality.bold);
          if (Math.sign(d) === Math.sign(strength)) right++;
        }
    }
    console.log(`order follows size and nerve in ${right} of ${pairs} pairs, mean firmness ${(sum / pairs).toFixed(2)};`, n);
    expect(right / pairs).toBeGreaterThan(0.6);
    expect(sum / pairs).toBeGreaterThan(0.12);
    expect(firm).toBeGreaterThan(5);
    expect(n['playFight'] ?? 0).toBeGreaterThan(20);
    expect((n['allogroom'] ?? 0) + (n['greet'] ?? 0)).toBeGreaterThan(4);
  }, 60000);
  it('friends sleep in a heap, strangers do not at first', () => {
    // (The share of the time both are asleep. In a few homes they start out in two beds, or at two ends of one, and find together in the course of the day.)
    const heap = (affinity: number, seeds: readonly number[]): number => {
      let together = 0,
        asleep = 0;
      for (const seed of seeds) {
        const h = house(seed, full);
        at(h.s, 9);
        const a = h.add('f', 100),
          b = h.add('f', 105);
        if (affinity > 0) friends(h.s, a, b, affinity);
        h.run(
          360,
          () => {
            if (!agent(h, a).asleep || !agent(h, b).asleep) return;
            asleep++;
            if (h.rt(a).body.pos.distanceTo(h.rt(b).body.pos) < 0.15) together++;
          },
          60,
        );
      }
      return together / Math.max(1, asleep);
    };
    const known = heap(0.9, [1, 3, 5, 8, 10, 11]),
      new_ = heap(0, [2, 11]);
    expect(known).toBeGreaterThan(0.75);
    expect(new_).toBeLessThan(0.2);
  });
  it('two young sisters romp a few times every evening, hardly by day, and old ones no more', () => {
    /** Romps of the two rats of a new game in `minutes` from `hour` on. */
    const romps = (seed: number, hour: number, minutes: number, older = 0): number => {
      const h = house(seed);
      for (const r of Object.values(h.s.rats)) r.born -= older * DAY;
      at(h.s, hour);
      let n = 0,
        last = -9;
      h.run(minutes * 60, (t) => {
        for (const rt of h.minds.runtimes.values())
          if (/^(chase|pounce|wrestle|pinned)$/.test(rt.act.id)) {
            if (t - last > 4) n++;
            last = t;
          }
      });
      return n;
    };
    const dusk = [3, 7, 23, 34].map((s) => romps(s, 18.5, 25));
    console.log('romps in 25 min at dusk', dusk);
    for (const n of dusk) {
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(9);
    }
    expect(romps(3, 11, 25)).toBeLessThanOrEqual(1);
    expect(romps(7, 18.5, 25, 700)).toBe(0);
  });
  it('strangers meet stiffly, again and again, and are friends within days', () => {
    const h = house(4, full);
    at(h.s, 18);
    const a = h.add('f', 100),
      b = h.add('f', 110);
    h.run(1);
    const first = starts(h, [a, b], 240),
      day0 = a.bonds[b.id]!.affinity;
    h.run(1440 * 3, undefined, 60);
    const day3 = a.bonds[b.id]!.affinity;
    h.run(1440 * 2, undefined, 60);
    const later = starts(h, [a, b], 2 * 1440);
    console.log(`liking after four hours ${day0.toFixed(2)}, after three days ${day3.toFixed(2)}; then`, later);
    expect(first['meet'] ?? 0).toBeGreaterThan(1);
    expect(day0).toBeLessThan(0.15);
    expect(day3).toBeGreaterThan(day0 + 0.12);
    expect(day3).toBeGreaterThan(0.2);
    expect((later['playFight'] ?? 0) + (later['allogroom'] ?? 0) + (later['greet'] ?? 0)).toBeGreaterThan(2);
  });
  it('a mother fetches the stray, feeds the litter and they grow up to eat for themselves', () => {
    const h = house(2, full);
    at(h.s, 10);
    const m = h.add('f', 150, { trust: 0.6 });
    m.lastLitter = h.s.time.bio - 3 * DAY;
    const nest = h.s.items.find((i) => i.kind === 'nestBox')!,
      pups = Array.from({ length: 6 }, (_, i) => {
        const p = h.add(i % 2 ? 'f' : 'm', 3);
        p.motherId = m.id;
        p.pos = [nest.x + 0.01, nest.y + 0.03, nest.z];
        return p;
      }),
      lost = pups[5]!;
    lost.pos = [-2.5, 0.83, CAGE.z + 0.3];
    h.run(1);
    let back = -1;
    h.run(120, (t) => {
      if (back < 0 && h.rt(lost).body.pos.distanceTo(h.rt(pups[0]!).body.pos) < 0.15 && h.rt(lost).body.mode === 'ground') back = t;
    });
    expect(back).toBeGreaterThan(0);
    const n = starts(h, [m], 1440 * 2);
    expect(n['nurse'] ?? 0).toBeGreaterThan(10);
    for (const p of pups) {
      expect(p.needs.hunger).toBeLessThan(0.8);
      expect(p.health).toBeGreaterThan(0.95);
      expect(h.rt(p).body.pos.distanceTo(h.rt(pups[0]!).body.pos)).toBeLessThan(0.25);
    }
    const w0 = pups[0]!.weight;
    for (const p of pups) p.born -= 19 * DAY;
    m.lastLitter -= 19 * DAY;
    h.run(5, undefined, 60);
    const c = starts(h, pups, 1440);
    console.log(`stray home after ${back.toFixed(0)} s; nursed ${n['nurse']} times in two days; at 24 days:`, c);
    expect(pups[0]!.weight).toBeGreaterThan(w0);
    expect(c['eat'] ?? 0).toBeGreaterThan(6);
    expect(c['playFight'] ?? 0).toBeGreaterThan(8);
    expect(c['explore'] ?? 0).toBeGreaterThan(1);
  }, 60000);
});
