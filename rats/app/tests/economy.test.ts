import { describe, expect, it, vi } from 'vitest';
import { DAY, HOUR } from '../src/core/types';
import { advance } from '../src/sim/care';
import { CATALOG } from '../src/sim/catalog';
import { ALLOWANCE, BADGE_PAY, judge, SHOW_PRIZES } from '../src/sim/economy';
import { die } from '../src/sim/family';
import { ageDays } from '../src/sim/lifecycle';
import { characterOf } from '../src/sim/adverts';
import { dailyListings, newRequest, refreshListings } from '../src/sim/market';
import { cleanName, freshName } from '../src/sim/names';
import { kinship } from '../src/sim/pedigree';
import { badNumbers, kit } from './simkit';

// Whole lives are lived here, often on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

describe('money', () => {
  it('pays the allowance every seven days, whatever the speed', () => {
    const k = kit(),
      start = k.s.economy.money;
    k.s.economy.stock['food'] = 9000;
    advance(k.s, 28 * DAY, k.rng, k.bus, false);
    const paid = k.s.economy.ledger.filter(t => t.label === 'Weekly allowance');
    expect(paid.length).toBe(4);
    expect(k.s.economy.money).toBe(start + k.s.economy.ledger.reduce((n, t) => n + t.amount, 0));
    expect(paid.every(t => t.amount === ALLOWANCE)).toBe(true);
  });
  it('covers two rats comfortably', () => {
    // Food and bedding for a pair for four weeks, bought from the shop.
    const food = CATALOG.find(c => c.sku === 'food')!,
      bed = CATALOG.find(c => c.sku === 'bedding-paper')!;
    const month = ((28 * 34) / food.gives.food!) * food.price + (28 / 10 / bed.gives.beddingPaper!) * bed.price;
    expect(month).toBeLessThan(0.5 * 4 * ALLOWANCE);
  });
  it('the ledger always adds up', () => {
    const k = kit(3),
      start = k.s.economy.money;
    k.cmd.buy('food');
    k.cmd.buy('treats', 3);
    k.cmd.vet(Object.keys(k.s.rats)[0]!, 'checkup');
    advance(k.s, 21 * DAY, k.rng, k.bus, false);
    expect(k.s.economy.money).toBeCloseTo(start + k.s.economy.ledger.reduce((n, t) => n + t.amount, 0), 6);
  });
});

describe('listings', () => {
  it('are believable, varied and complete', () => {
    const k = kit(2),
      coats = new Set<string>();
    for (let w = 0; w < 30; w++) {
      refreshListings(k.s, k.rng);
      const l = k.s.economy.listings;
      expect(l.length).toBeGreaterThanOrEqual(6);
      expect(l.length).toBeLessThanOrEqual(9);
      expect(l.some(x => x.from === 'rescue')).toBe(true);
      expect(l.some(x => x.from === 'breeder')).toBe(true);
      expect(new Set(l.map(x => x.rat.name)).size).toBe(l.length);
      for (const x of l) {
        coats.add(x.rat.coat.name);
        const d = ageDays(x.rat, k.s.time.bio);
        expect(d).toBeGreaterThan(42);
        expect(d).toBeLessThan(700);
        expect(x.rat.lifespan / DAY).toBeGreaterThan(d + 60);
        expect(x.price).toBeGreaterThanOrEqual(6);
        expect(x.price).toBeLessThanOrEqual(45);
        expect(x.note).toContain(x.rat.name);
        expect(x.note).not.toMatch(/undefined|NaN|He is will|She is will/);
        expect(x.seller.length).toBeGreaterThan(3);
        expect(x.rat.weights.length).toBeGreaterThan(1);
        if (x.bondedWith) {
          const m = l.find(o => o.id === x.bondedWith)!;
          expect(m.bondedWith).toBe(x.id);
          expect(m.rat.sex).toBe(x.rat.sex);
          expect(x.rat.bonds[m.rat.id]!.affinity).toBeGreaterThan(0.5);
        }
      }
      expect(badNumbers(l)).toEqual([]);
    }
    expect(coats.size).toBeGreaterThan(40);
  });
  it("siblings are recorded as siblings, and sellers' rats are not kept for ever", () => {
    const k = kit(4);
    let pair = null;
    for (let i = 0; i < 60; i++) {
      refreshListings(k.s, k.rng);
      pair = k.s.economy.listings.find(l => l.from === 'breeder' && l.bondedWith) ?? pair;
    }
    expect(Object.keys(k.s.gone).length).toBeLessThan(16);
    refreshListings(k.s, k.rng);
    const a = k.s.economy.listings.find(l => l.from === 'breeder' && l.bondedWith)!,
      b = k.s.economy.listings.find(l => l.id === a.bondedWith)!;
    expect(kinship(k.s, a.rat.id, b.rat.id)).toBeGreaterThanOrEqual(0.25);
  });
  it('of a pair belong together: the second is told of the first, and brothers are both neutered or neither', () => {
    const k = kit(11);
    for (let w = 0; w < 60; w++) {
      refreshListings(k.s, k.rng);
      const all = k.s.economy.listings;
      all.forEach((l, i) => {
        const m = all.find(o => o.id === l.bondedWith);
        if (!m) return;
        expect(m.rat.neutered).toBe(l.rat.neutered);
        expect(l.note).toContain(m.rat.name);
        if (all.indexOf(m) < i) expect(l.note).toMatch(/sister|brother/);
      });
    }
  });
  it('never say the same sentence twice on one page', () => {
    const k = kit(12);
    let twice = 0;
    let all = 0;
    for (let w = 0; w < 80; w++) {
      refreshListings(k.s, k.rng);
      const seen = new Set<string>();
      for (const l of k.s.economy.listings)
        for (const t of l.note.split(/(?<=[.”])\s+/)) {
          if (/Already neutered|kept together/.test(t)) continue;
          const bare = t
            .replaceAll(l.rat.name, '#')
            .replace(/\b(she|he|her|him|his|herself|himself|also)\b/gi, '#')
            .replace(/# #/g, '#');
          all++;
          if (seen.has(bare)) twice++;
          seen.add(bare);
        }
    }
    expect(twice / all).toBeLessThan(0.01);
  });
  it('change a little every few days, and always hold a pair of each sex', () => {
    const k = kit(13);
    let moved = 0;
    for (let d = 0; d < 300; d++) {
      const before = k.s.economy.listings.map(l => l.id).join();
      if (dailyListings(k.s, k.rng)) moved++;
      else expect(k.s.economy.listings.map(l => l.id).join()).toBe(before);
      const l = k.s.economy.listings;
      expect(l.length).toBeGreaterThanOrEqual(4);
      expect(l.length).toBeLessThanOrEqual(9);
      for (const sex of ['f', 'm']) expect(l.filter(x => x.bondedWith && x.rat.sex === sex).length).toBeGreaterThanOrEqual(2);
      for (const x of l) if (x.bondedWith) expect(l.some(o => o.id === x.bondedWith)).toBe(true);
    }
    expect(moved).toBeGreaterThan(60);
    expect(moved).toBeLessThan(240);
  });
  it('renew each week', () => {
    const k = kit(),
      old = k.s.economy.listings.map(l => l.id);
    k.s.economy.stock['food'] = 5000;
    advance(k.s, 7 * DAY + HOUR, k.rng, k.bus, false);
    expect(k.s.economy.listings.some(l => old.includes(l.id))).toBe(false);
  });
  it('describes character from the numbers', () => {
    expect(characterOf({ bold: 0.9, curious: 0.5, social: 0.5, food: 0.5, calm: 0.5 }, 'f')).toMatch(/^She is first out/);
    expect(characterOf({ bold: 0.5, curious: 0.5, social: 0.5, food: 0.95, calm: 0.9 }, 'm')).toBe(
      'He will do almost anything for a sunflower heart. He also sits calmly in the hand.',
    );
    expect(characterOf({ bold: 0.5, curious: 0.5, social: 0.5, food: 0.5, calm: 0.5 }, 'm')).toMatch(/even-tempered/);
  });
});

describe('homes', () => {
  it('come good and poor, with real criteria, and a good name brings better ones', () => {
    const k = kit(5),
      count = (rep: number) => {
        k.s.economy.reputation = rep;
        let good = 0;
        for (let i = 0; i < 600; i++) {
          const r = newRequest(k.s, k.rng)!;
          if (r.good) good++;
          expect(r.home).not.toMatch(/\b[FL]\b/);
          expect(r.pays).toBeGreaterThan(5);
          if (!r.good) expect(r.wants.minTrust).toBe(0);
        }
        return good / 600;
      };
    expect(count(1) - count(0)).toBeGreaterThan(0.2);
  });
  it('appear and expire', () => {
    const k = kit(5);
    let most = 0;
    const seen = new Set<string>();
    for (let d = 0; d < 200; d++) {
      k.s.economy.stock['food'] = 3000;
      advance(k.s, DAY, k.rng, k.bus, false);
      most = Math.max(most, k.s.economy.requests.length);
      for (const r of k.s.economy.requests) {
        seen.add(r.id);
        expect(r.until).toBeGreaterThan(k.s.time.bio - DAY);
      }
    }
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(4);
    expect(seen.size).toBeGreaterThan(15);
  });
});

describe('shows and training pay', () => {
  it('judges condition, handling and type', () => {
    const k = kit(6),
      r = k.add('f', 200, { trust: 0.9 }),
      good = judge(r, k.s.time.bio);
    expect(judge({ ...r, trust: 0.3 }, k.s.time.bio).handling).toBeLessThan(good.handling - 0.3);
    expect(judge({ ...r, weight: r.weight * 0.75 }, k.s.time.bio).condition).toBeLessThan(good.condition - 0.4);
    expect(judge({ ...r, health: 0.5 }, k.s.time.bio).total).toBeLessThan(good.total);
  });
  it('a well-handled rat usually wins something, a wary thin one does not', () => {
    let wins = 0,
      poor = 0;
    for (let seed = 1; seed <= 40; seed++)
      for (const fine of [true, false]) {
        const k = kit(seed),
          r = k.add('f', 200, { trust: fine ? 0.92 : 0.32 });
        if (!fine) {
          r.weight *= 0.85;
          r.health = 0.7;
        }
        const now = k.s.time.bio;
        expect(k.cmd.enterShow(r.id)).toBeNull();
        expect(k.cmd.enterShow(r.id)).toMatch(/already/);
        k.s.economy.shows.nextBio = now + HOUR;
        const m = k.s.economy.money;
        advance(k.s, 2 * HOUR, k.rng, k.bus, true);
        expect(k.s.economy.shows.entered).toEqual([]);
        expect(k.s.economy.shows.nextBio).toBeGreaterThan(now + 20 * DAY);
        if (k.s.economy.money > m) {
          expect(SHOW_PRIZES as readonly number[]).toContain(k.s.economy.money - m);
          if (fine) wins++;
          else poor++;
        }
        expect(k.heard.some(a => a.ratId === r.id)).toBe(true);
      }
    expect(wins).toBeGreaterThan(24);
    expect(poor).toBeLessThan(6);
  });
  it('has one winner, however many of yours stand in the row, and says it in one breath', () => {
    let first = 0,
      shows = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const k = kit(seed);
      for (let i = 0; i < 3; i++) expect(k.cmd.enterShow(k.add('f', 200 + i, { trust: 0.95 }).id)).toBeNull();
      k.s.economy.shows.nextBio = k.s.time.bio + HOUR;
      advance(k.s, 2 * HOUR, k.rng, k.bus, true);
      const wins = Object.values(k.s.rats).reduce((n, r) => n + r.showWins, 0),
        prizes = k.s.economy.ledger.filter(t => t.kind === 'show');
      expect(wins).toBeLessThanOrEqual(1);
      expect(new Set(prizes.map(t => t.amount)).size).toBe(prizes.length);
      expect(k.heard.filter(a => a.kind === 'money').length).toBeLessThanOrEqual(1);
      first += wins;
      shows++;
    }
    expect(first / shows).toBeGreaterThan(0.4);
    expect(first / shows).toBeLessThan(0.95);
  });
  it('a winner meets stronger rivals', () => {
    const rate = (wins: number): number => {
      let n = 0;
      for (let seed = 1; seed <= 150; seed++) {
        const k = kit(seed),
          r = k.add('f', 200, { trust: 0.85 });
        r.showWins = wins;
        k.cmd.enterShow(r.id);
        k.s.economy.shows.nextBio = k.s.time.bio + HOUR;
        advance(k.s, 2 * HOUR, k.rng, k.bus, true);
        if (r.showWins > wins) n++;
      }
      return n / 150;
    };
    expect(rate(0)).toBeGreaterThan(rate(5) + 0.1);
  });
  it('pays once for each trick learned', () => {
    const k = kit(7),
      r = Object.values(k.s.rats)[0]!;
    r.skills.spin = { level: 0.9, trials: 40, lastBio: 0 };
    r.skills.come = { level: 0.5, trials: 40, lastBio: 0 };
    advance(k.s, 6 * DAY, k.rng, k.bus, true);
    expect(k.s.economy.ledger.filter(t => t.kind === 'training').map(t => t.amount)).toEqual([BADGE_PAY]);
  });
});

describe('names', () => {
  it('of rats you have known are not handed out again while others are left', () => {
    const k = kit(9),
      [a] = Object.values(k.s.rats);
    a!.name = 'Pepper';
    die(k.s, a!, 'old age', k.bus);
    for (let i = 0; i < 400; i++) expect(freshName(k.s, 'f', k.rng)).not.toBe('Pepper');
  });
  it('are unique in the house and tidy', () => {
    const k = kit(8);
    for (let i = 0; i < 130; i++) {
      const n = freshName(k.s, 'f', k.rng);
      expect(Object.values(k.s.rats).some(r => r.name === n)).toBe(false);
      k.add('f', 30, { name: n });
    }
    expect(cleanName('  Miss   <b>Pepper</b>\n')).toBe('Miss bPepper/b');
    expect(cleanName(' \t ')).toBeNull();
    expect(cleanName('x'.repeat(90))!.length).toBe(24);
  });
  it('shop prices and contents make sense', () => {
    expect(new Set(CATALOG.map(c => c.sku)).size).toBe(CATALOG.length);
    for (const c of CATALOG) {
      expect(c.price).toBeGreaterThan(0);
      expect(c.about.length).toBeGreaterThan(20);
      for (const v of Object.values(c.gives)) expect(v).toBeGreaterThan(0);
    }
  });
});
