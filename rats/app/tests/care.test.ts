import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '../src/core/rng';
import { DAY, HOUR, SPEEDS, type Rat } from '../src/core/types';
import { advance, foodPerDay, timeAway } from '../src/sim/care';
import { fallIll } from '../src/sim/health';
import { ageDays, MONTH } from '../src/sim/lifecycle';
import { badNumbers, kit, type Kit } from './simkit';

// Whole lives are lived here, often on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const keepStocked = (k: Kit) => {
  k.s.economy.stock['food'] = 4000;
  k.s.economy.stock['beddingPaper'] = 3;
  for (const i of k.s.items) if (i.kind === 'chewBlock') i.wear = 0;
};
const item = (k: Kit, kind: string) => k.s.items.find(i => i.kind === kind)!;
const treatAll = (k: Kit) => {
  for (const r of Object.values(k.s.rats)) if (r.illness) r.illness.treated = true;
};
const refill = (k: Kit) => {
  item(k, 'foodBowl').amount = 150;
  item(k, 'foodBowl').wear = 0;
  item(k, 'waterBottle').amount = 250;
  k.s.housing.beddingClean = 1;
};

describe('the clock', () => {
  it('gives the same result however time is sliced', () => {
    const run = (dt: number) => {
      const k = kit(3);
      keepStocked(k);
      const n = Math.round((20 * DAY) / dt);
      for (let i = 0; i < n; i++) advance(k.s, dt, k.rng, k.bus, false);
      return k.s;
    };
    const a = run(20 * DAY),
      b = run(HOUR),
      c = run(160);
    // Alert and other ids are made in the same order, so whole saves can be compared apart from the last fraction of the clock.
    for (const s of [b, c]) {
      expect(s.time.bio).toBeCloseTo(a.time.bio, 3);
      s.time = a.time;
      expect(JSON.stringify(s)).toBe(JSON.stringify(a));
    }
  });
  it('ignores nonsense', () => {
    const k = kit(),
      t = k.s.time.bio;
    for (const x of [0, -5, NaN, Infinity]) advance(k.s, x, k.rng, k.bus, false);
    expect(k.s.time.bio).toBe(t);
  });
  it('runs a week for twelve rats inside one frame', () => {
    const k = kit(9);
    k.s.housing.cage = 'tall';
    while (Object.keys(k.s.rats).length < 12) k.add('f', 100 + Object.keys(k.s.rats).length * 20);
    keepStocked(k);
    for (let i = 0; i < 12; i++) {
      keepStocked(k);
      advance(k.s, 7 * DAY, k.rng, k.bus, false);
    }
    const times: number[] = [];
    for (let i = 0; i < 40 && !(Math.min(...times) < 16); i++) {
      keepStocked(k);
      const t = performance.now();
      advance(k.s, 7 * DAY, k.rng, k.bus, false);
      times.push(performance.now() - t);
    }
    expect(Object.keys(k.s.rats).length).toBeGreaterThan(9);
    expect(Math.min(...times)).toBeLessThan(16); // the best run: other work on the machine is not ours
  });
});

describe('everyday care', () => {
  it('live time leaves needs to behaviour but keeps the body growing', () => {
    const k = kit(2),
      r = Object.values(k.s.rats)[0]!,
      needs = { ...r.needs },
      w = r.weight,
      food = item(k, 'foodBowl').amount;
    advance(k.s, 10 * DAY, k.rng, k.bus, true);
    expect(r.needs).toEqual(needs);
    expect(r.weight).toBeGreaterThan(w * 1.05);
    expect(item(k, 'foodBowl').amount).toBe(food);
    expect(k.s.housing.beddingClean).toBeLessThan(0.45);
    expect(item(k, 'foodBowl').wear).toBe(1);
  });
  it('rats eat 12-25 g a day, more when nursing or growing', () => {
    const k = kit(2),
      doe = k.add('f', 300),
      buck = k.add('m', 300),
      pup = k.add('f', 10);
    expect(foodPerDay(k.s, doe)).toBeGreaterThan(12);
    expect(foodPerDay(k.s, buck)).toBeLessThan(26);
    expect(foodPerDay(k.s, pup)).toBe(0);
  });
  it('fast time eats the real food and says so before it runs out', () => {
    const k = kit(4);
    k.s.economy.stock['food'] = 300;
    item(k, 'foodBowl').amount = 150;
    let warned = -1,
      empty = -1;
    for (let d = 0; d < 30 && empty < 0; d++) {
      advance(k.s, DAY, k.rng, k.bus, false);
      if (warned < 0 && k.heard.some(a => /food left/.test(a.text))) warned = d;
      if (item(k, 'foodBowl').amount < 1) empty = d;
    }
    expect(warned).toBeGreaterThan(0);
    expect(empty - warned).toBeGreaterThanOrEqual(2);
    expect(k.heard.some(a => /so is the cupboard/.test(a.text))).toBe(true);
  });
  it('an important moment slows very fast time down', () => {
    const k = kit(4);
    k.s.time.speed = 10080;
    k.s.economy.stock['food'] = 100;
    advance(k.s, 12 * DAY, k.rng, k.bus, false);
    expect(k.s.time.speed).toBe(60);
  });
  it('a lone rat becomes withdrawn, and is noticed', () => {
    const k = kit(5),
      [a, b] = Object.values(k.s.rats);
    delete k.s.rats[b!.id];
    keepStocked(k);
    advance(k.s, 20 * DAY, k.rng, k.bus, false);
    keepStocked(k);
    expect(a!.needs.company).toBeGreaterThan(0.85);
    expect(k.heard.some(x => /lonely/.test(x.text))).toBe(true);
  });
  it('friendship and a nodding trust grow slowly in fast time', () => {
    const k = kit(5),
      [a, b] = Object.values(k.s.rats);
    a!.bonds[b!.id]!.affinity = 0;
    const t = a!.trust;
    keepStocked(k);
    advance(k.s, 30 * DAY, k.rng, k.bus, false);
    expect(a!.bonds[b!.id]!.affinity).toBeGreaterThan(0.3);
    expect(a!.trust).toBeGreaterThan(t);
    expect(a!.trust).toBeLessThanOrEqual(0.45);
  });
  it('overeating: greedy idle rats get round, not huge', () => {
    const k = kit(5),
      a = k.add('m', 200);
    a.personality.food = 0.95;
    k.s.items = k.s.items.filter(i => i.kind !== 'wheel');
    k.s.housing.cage = 'tall';
    for (let i = 0; i < 20; i++) {
      keepStocked(k);
      advance(k.s, 10 * DAY, k.rng, k.bus, false);
    }
    expect(a.weight / a.adultWeight).toBeGreaterThan(1.05);
    expect(a.weight / a.adultWeight).toBeLessThan(1.2);
  });
});

describe('time away', () => {
  it('rats left on the bed are back in the cage', () => {
    const k = kit(1),
      r = Object.values(k.s.rats)[0]!;
    r.where = 'bed';
    r.pos = [0, 0.5, -1];
    timeAway(k.s, k.s.time.savedAt + 3600e3, k.rng, k.bus);
    expect(r.where).toBe('cage');
    expect(r.pos[0]).toBeLessThan(-2);
  });
  it('counts at real pace, at most three days, and never while paused', () => {
    const k = kit(1),
      t = k.s.time.bio,
      at = k.s.time.savedAt;
    expect(timeAway(k.s, at + 5 * 3600e3, k.rng, k.bus).seconds).toBe(5 * HOUR);
    expect(k.s.time.bio - t).toBe(5 * HOUR);
    expect(timeAway(k.s, k.s.time.savedAt + 60 * 86400e3, k.rng, k.bus).seconds).toBe(3 * DAY);
    k.s.time.speed = 0;
    expect(timeAway(k.s, k.s.time.savedAt + 86400e3, k.rng, k.bus).seconds).toBe(0);
    k.s.time.speed = 1;
    expect(timeAway(k.s, k.s.time.savedAt - 5000, k.rng, k.bus).seconds).toBe(0);
  });
  it('never kills, sickens or starves anybody, even old rats with empty bowls, again and again', () => {
    for (let seed = 1; seed < 6; seed++) {
      const k = kit(seed),
        old = k.add('f', 900);
      old.lifespan = 900 * DAY + 3600;
      item(k, 'foodBowl').amount = 0;
      item(k, 'waterBottle').amount = 0;
      k.s.economy.stock = {};
      k.s.housing.beddingClean = 0;
      const n = Object.keys(k.s.rats).length;
      for (let i = 0; i < 10; i++) {
        k.s.time.speed = 1;
        timeAway(k.s, k.s.time.savedAt + 9 * 86400e3, k.rng, k.bus);
      }
      expect(Object.keys(k.s.rats).length).toBe(n);
      for (const r of Object.values(k.s.rats)) {
        expect(r.needs.hunger).toBeLessThanOrEqual(0.85);
        expect(r.needs.thirst).toBeLessThanOrEqual(0.85);
        expect(r.illness).toBeNull();
        expect(r.health).toBeGreaterThan(0.45);
      }
    }
  });
  it('tells you how they are', () => {
    const k = kit(1);
    item(k, 'foodBowl').amount = 5;
    item(k, 'waterBottle').amount = 5;
    expect(timeAway(k.s, k.s.time.savedAt + 3 * 86400e3, k.rng, k.bus).lines.join(' ')).toMatch(/hungry and very glad to see you/);
    const j = kit(1),
      back = (hours: number) => timeAway(j.s, j.s.time.savedAt + hours * 3600e3, j.rng, j.bus).lines;
    expect(back(8).join(' ')).toMatch(/did fine without you/);
    expect(back(5 / 60)).toEqual([]);
    const [a] = Object.values(j.s.rats);
    a!.trust = 0.8;
    refill(j);
    expect(back(8).join(' ')).toMatch(new RegExp(`^${a!.name} heard the door`));
    refill(j);
    expect(back(240).join(' ')).toMatch(/away 10 days. For the rats it has only been three/);
    j.s.time.speed = 10080;
    back(8);
    expect(j.s.time.speed).toBe(10);
    j.s.time.speed = 1440;
    back(0.1);
    expect(j.s.time.speed).toBe(1440);
    j.s.time.speed = 0;
    expect(back(240).join(' ')).toMatch(/stopped the clock/);
  });
  it('never says more than three things, and says thirsty when it is thirst', () => {
    const k = kit(2);
    item(k, 'waterBottle').amount = 0;
    k.s.housing.beddingClean = 0;
    const lines = timeAway(k.s, k.s.time.savedAt + 9 * 86400e3, k.rng, k.bus).lines;
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join(' ')).toMatch(/water bottle is empty. Everyone is thirsty/);
  });
});

describe('neglect', () => {
  it('a fed rat recovers', () => {
    const k = kit(6),
      r = Object.values(k.s.rats)[0]!;
    r.health = 0.3;
    r.weight *= 0.75;
    keepStocked(k);
    refill(k);
    advance(k.s, 25 * DAY, k.rng, k.bus, false);
    expect(r.health).toBeGreaterThan(0.85);
    expect(r.weight / r.adultWeight).toBeGreaterThan(0.65);
  });
});

describe('warnings', () => {
  it('wait longer each time and change their words', () => {
    const k = kit(6);
    k.s.economy.stock['beddingPaper'] = 0;
    const at: number[] = [],
      said = new Set<string>(),
      start = k.s.time.bio;
    k.bus.on('alert', a => {
      if (/bedding/.test(a.text) && !/Ruth/.test(a.text)) {
        at.push((k.s.time.bio - start) / DAY);
        said.add(a.text);
      }
    });
    for (let d = 0; d < 100; d++) {
      refill(k);
      k.s.housing.beddingClean = 0;
      advance(k.s, DAY, k.rng, k.bus, true);
    }
    expect(at.length).toBeGreaterThan(3);
    expect(at.length).toBeLessThan(8);
    expect(said.size).toBeGreaterThan(2);
    for (let i = 2; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(at[i - 1]! - at[i - 2]! - 0.01);
  });
  it('a careful keeper hears from a pair less than once in three days', () => {
    for (const live of [true, false]) {
      const k = kit(8);
      for (let d = 0; d < 180; d++) {
        refill(k);
        keepStocked(k);
        advance(k.s, DAY, k.rng, k.bus, live);
        for (const r of Object.values(k.s.rats)) {
          r.needs.company = 0.2;
          if (r.illness) r.illness.treated = true;
        }
      }
      expect(k.heard.length).toBeLessThan(60);
    }
  });
  it('says why a rat goes thirsty: an empty bottle, or no turn at a full one', () => {
    for (const full of [true, false]) {
      const k = kit(4),
        r = Object.values(k.s.rats)[0]!;
      for (const i of k.s.items) if (i.kind === 'waterBottle') i.amount = full ? 250 : 0;
      r.needs.thirst = 0.98;
      advance(k.s, 8 * HOUR, k.rng, k.bus, true);
      const said = k.heard.find(h => h.ratId === r.id && /badly thirsty/.test(h.text))?.text ?? '';
      if (full) expect(said).toMatch(/cannot get a turn at the bottle/);
      else expect(k.heard.some(h => /water bottle is empty/.test(h.text))).toBe(true);
    }
  });
  it('birthdays are remembered once', () => {
    const k = kit(5);
    for (let w = 0; w < 60; w++) {
      keepStocked(k);
      treatAll(k);
      advance(k.s, 7 * DAY, k.rng, k.bus, false);
    }
    expect(k.heard.filter(a => /one year old today/.test(a.text)).length).toBe(2);
  });
  it('a pair left together never fills the house', () => {
    let most = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const k = kit(seed);
      k.add('m', 120);
      for (let d = 0; d < 400; d += 5) {
        keepStocked(k);
        refill(k);
        advance(k.s, 5 * DAY, k.rng, k.bus, false);
        most = Math.max(most, Object.keys(k.s.rats).length);
      }
    }
    expect(most).toBeGreaterThan(8);
    expect(most).toBeLessThan(25);
  }, 120_000);
});

describe('illness', () => {
  it('shows early signs first, worsens untreated, heals when treated', () => {
    // Now and then a mild one clears up by itself; this is about one that does not.
    const bad = (seed: number): [Kit, Rat] => {
      const k = kit(seed);
      const r = k.add('f', 200);
      r.health = 0.55;
      fallIll(r, 'respiratory', k.s.time.bio);
      for (let i = 0; i < 25; i++) {
        keepStocked(k);
        refill(k);
        advance(k.s, DAY, k.rng, k.bus, true);
      }
      return r.illness ? [k, r] : bad(seed + 1);
    };
    const [k, r] = bad(7);
    const mine = k.heard.filter(a => a.ratId === r.id).map(a => a.text);
    expect(mine[0]).toMatch(/sneezing/);
    expect(mine.some(t => /clicks/.test(t))).toBe(true);
    expect(r.illness!.severity).toBeGreaterThan(0.6);
    expect(r.health).toBeLessThan(0.7);
    expect(k.cmd.vet(r.id, 'treat')).toBeNull();
    expect(k.cmd.vet(r.id, 'treat')).toMatch(/already/);
    for (let i = 0; i < 20; i++) {
      refill(k);
      advance(k.s, DAY, k.rng, k.bus, true);
    }
    expect(r.illness).toBeNull();
    expect(r.health).toBeGreaterThan(0.85);
    expect(k.heard.some(a => /breathing quietly/.test(a.text))).toBe(true);
  });
  const rate = (setup: (k: Kit) => void, kind: string, days: number, age: number, sex: 'f' | 'm' = 'f') => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const k = kit(seed);
      k.s.rats = {};
      k.s.housing.cage = 'tall';
      setup(k);
      for (let i = 0; i < 12; i++) k.add(sex, age);
      if (kind === 'spayed') for (const r of Object.values(k.s.rats)) r.neutered = true;
      for (let d = 0; d < days; d++) {
        keepStocked(k);
        refill(k);
        setup(k);
        advance(k.s, DAY, k.rng, k.bus, false);
        for (const r of Object.values(k.s.rats))
          if (r.illness) {
            if (r.illness.since > k.s.time.bio - DAY && (kind === 'spayed' ? r.illness.kind === 'lump' : r.illness.kind === kind)) n++;
            r.illness = null;
          }
      }
    }
    return n / 72;
  };
  it('teeth overgrow without anything to gnaw', () => {
    expect(
      rate(
        k => {
          k.s.items = k.s.items.filter(i => i.kind !== 'chewBlock');
        },
        'overgrown-teeth',
        150,
        120,
      ),
    ).toBeGreaterThan(0.3);
    expect(rate(() => undefined, 'overgrown-teeth', 150, 120)).toBeLessThan(0.08);
  });
  it('lumps are common in old unspayed does, rare after a spay', () => {
    const intact = rate(() => undefined, 'lump', 300, 500),
      spayed = rate(() => undefined, 'spayed', 300, 500);
    expect(intact).toBeGreaterThan(0.3);
    expect(spayed).toBeLessThan(intact / 3);
  });
  it('dirty bedding hurts lungs', () => {
    const clean = rate(() => undefined, 'respiratory', 200, 200),
      dirty = rate(
        k => {
          k.s.housing.beddingClean = 0;
          k.s.economy.stock['beddingPaper'] = 0;
        },
        'respiratory',
        200,
        200,
      );
    expect(dirty).toBeGreaterThan(clean * 2);
  });
});

describe('whole lives', () => {
  it('good care leads to a gentle death of old age at two to three years, with a memorial', () => {
    const ages: number[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      const k = kit(seed);
      for (let w = 0; w < 170 && Object.keys(k.s.rats).length; w++) {
        keepStocked(k);
        advance(k.s, 7 * DAY, k.rng, k.bus, false);
        for (const r of Object.values(k.s.rats)) if (r.illness && !r.illness.treated) r.illness.treated = true;
      }
      expect(k.s.memorials.length).toBe(2);
      for (const m of k.s.memorials) {
        ages.push((m.died - m.rat.born) / MONTH);
        expect(m.cause).toBe('old age');
        expect(m.words.length).toBeGreaterThan(60);
        expect(k.s.gone[m.rat.id]!.how).toBe('died');
      }
    }
    const mid = ages.sort((a, b) => a - b)[ages.length >> 1]!;
    expect(mid).toBeGreaterThan(26);
    expect(mid).toBeLessThan(33);
    expect(ages.filter(a => a > 23 && a < 37).length / ages.length).toBeGreaterThan(0.9);
  });
  it('three years with a breeding pair stay sane at every speed', () => {
    for (const speed of SPEEDS.filter(v => v > 0)) {
      const k = kit(speed),
        dt = speed === 1 ? HOUR : speed / 60 < 60 ? HOUR : speed * 5;
      k.add('m', 120);
      keepStocked(k);
      let most = 0;
      for (let t = 0; t < 3 * 365 * DAY; t += dt) {
        advance(k.s, dt, k.rng, k.bus, speed <= 60);
        if (speed <= 60) refill(k);
        else keepStocked(k);
        most = Math.max(most, Object.keys(k.s.rats).length);
      }
      expect(badNumbers(k.s)).toEqual([]);
      expect(most).toBeGreaterThan(5);
      expect(most).toBeLessThan(32);
      for (const r of Object.values(k.s.rats)) {
        expect(ageDays(r, k.s.time.bio)).toBeLessThan(1200);
        expect(r.coi).toBeLessThanOrEqual(1);
      }
      const text = JSON.stringify(k.s);
      expect(text.length).toBeLessThan(900_000);
      expect(JSON.parse(text)).toEqual(k.s);
      expect(k.s.alerts.length).toBeLessThanOrEqual(120);
    }
  }, 120_000);
  it('a new save is small', () => {
    expect(JSON.stringify(kit().s).length).toBeLessThan(45_000);
  });
  it('same seed, same game', () => {
    const a = kit(12).s,
      b = kit(12).s;
    b.time.savedAt = a.time.savedAt;
    expect(b).toEqual(a);
  });
  it('newborns through a rng of zeroes and ones are still rats', () => {
    for (const v of [0, 0.9999999]) {
      const rng = Object.assign(() => v, makeRng(1));
      const k = kit(1);
      advance(k.s, 40 * DAY, rng, k.bus, false);
      expect(badNumbers(k.s)).toEqual([]);
    }
  });
});
