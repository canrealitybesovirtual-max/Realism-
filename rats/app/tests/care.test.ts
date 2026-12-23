import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import { DAY, HOUR, SPEEDS } from '../src/core/types';
import { advance, foodPerDay, timeAway } from '../src/sim/care';
import { fallIll } from '../src/sim/health';
import { ageDays, MONTH } from '../src/sim/lifecycle';
import { badNumbers, kit, type Kit } from './simkit';

const keepStocked = (k: Kit) => { k.s.economy.stock['food'] = 4000; k.s.economy.stock['beddingPaper'] = 3; for (const i of k.s.items) if (i.kind === 'chewBlock') i.wear = 0; };
const item = (k: Kit, kind: string) => k.s.items.find((i) => i.kind === kind)!;
const refill = (k: Kit) => { item(k, 'foodBowl').amount = 150; item(k, 'foodBowl').wear = 0; item(k, 'waterBottle').amount = 250; k.s.housing.beddingClean = 1; };

describe('the clock', () => {
  it('gives the same result however time is sliced', () => {
    const run = (dt: number) => { const k = kit(3); keepStocked(k); const n = Math.round((20 * DAY) / dt); for (let i = 0; i < n; i++) advance(k.s, dt, k.rng, k.bus, false); return k.s; };
    const a = run(20 * DAY), b = run(HOUR), c = run(160);
    // Alert and other ids are made in the same order, so whole saves can be compared apart from the last fraction of the clock.
    for (const s of [b, c]) { expect(s.time.bio).toBeCloseTo(a.time.bio, 3); s.time = a.time; expect(JSON.stringify(s)).toBe(JSON.stringify(a)); }
  });
  it('ignores nonsense', () => {
    const k = kit(), t = k.s.time.bio;
    for (const x of [0, -5, NaN, Infinity]) advance(k.s, x, k.rng, k.bus, false);
    expect(k.s.time.bio).toBe(t);
  });
  it('runs a week for twelve rats in under 5 ms', () => {
    const k = kit(9); k.s.housing.cage = 'tall';
    while (Object.keys(k.s.rats).length < 12) k.add('f', 100 + Object.keys(k.s.rats).length * 20);
    keepStocked(k);
    for (let i = 0; i < 12; i++) { keepStocked(k); advance(k.s, 7 * DAY, k.rng, k.bus, false); }
    const times: number[] = [];
    for (let i = 0; i < 12; i++) { keepStocked(k); const t = performance.now(); advance(k.s, 7 * DAY, k.rng, k.bus, false); times.push(performance.now() - t); }
    expect(Object.keys(k.s.rats).length).toBeGreaterThan(9);
    expect(Math.min(...times)).toBeLessThan(5);      // the best run: other work on the machine is not ours
  });
});

describe('everyday care', () => {
  it('live time leaves needs to behaviour but keeps the body growing', () => {
    const k = kit(2), r = Object.values(k.s.rats)[0]!, needs = { ...r.needs }, w = r.weight, food = item(k, 'foodBowl').amount;
    advance(k.s, 10 * DAY, k.rng, k.bus, true);
    expect(r.needs).toEqual(needs); expect(r.weight).toBeGreaterThan(w * 1.05); expect(item(k, 'foodBowl').amount).toBe(food);
    expect(k.s.housing.beddingClean).toBeLessThan(0.2); expect(item(k, 'foodBowl').wear).toBe(1);
  });
  it('rats eat 12-25 g a day, more when nursing or growing', () => {
    const k = kit(2), doe = k.add('f', 300), buck = k.add('m', 300), pup = k.add('f', 10);
    expect(foodPerDay(k.s, doe)).toBeGreaterThan(12); expect(foodPerDay(k.s, buck)).toBeLessThan(26); expect(foodPerDay(k.s, pup)).toBe(0);
  });
  it('fast time eats the real food and says so before it runs out', () => {
    const k = kit(4);
    k.s.economy.stock['food'] = 300; item(k, 'foodBowl').amount = 150;
    let warned = -1, empty = -1;
    for (let d = 0; d < 30 && empty < 0; d++) {
      advance(k.s, DAY, k.rng, k.bus, false);
      if (warned < 0 && k.heard.some((a) => /food left/.test(a.text))) warned = d;
      if (item(k, 'foodBowl').amount < 1) empty = d;
    }
    expect(warned).toBeGreaterThan(0); expect(empty - warned).toBeGreaterThanOrEqual(2);
    expect(k.heard.some((a) => /so is the cupboard/.test(a.text))).toBe(true);
  });
  it('an important moment slows very fast time down', () => {
    const k = kit(4); k.s.time.speed = 10080; k.s.economy.stock['food'] = 100;
    advance(k.s, 12 * DAY, k.rng, k.bus, false);
    expect(k.s.time.speed).toBe(60);
  });
  it('a lone rat becomes withdrawn, and is noticed', () => {
    const k = kit(5), [a, b] = Object.values(k.s.rats); delete k.s.rats[b!.id]; keepStocked(k);
    advance(k.s, 20 * DAY, k.rng, k.bus, false); keepStocked(k);
    expect(a!.needs.company).toBeGreaterThan(0.85); expect(k.heard.some((x) => /lonely/.test(x.text))).toBe(true);
  });
  it('friendship and a nodding trust grow slowly in fast time', () => {
    const k = kit(5), [a, b] = Object.values(k.s.rats); a!.bonds[b!.id]!.affinity = 0;
    const t = a!.trust; keepStocked(k); advance(k.s, 30 * DAY, k.rng, k.bus, false);
    expect(a!.bonds[b!.id]!.affinity).toBeGreaterThan(0.3); expect(a!.trust).toBeGreaterThan(t); expect(a!.trust).toBeLessThanOrEqual(0.45);
  });
  it('overeating: greedy idle rats get round, not huge', () => {
    const k = kit(5), a = k.add('m', 200); a.personality.food = 0.95; k.s.items = k.s.items.filter((i) => i.kind !== 'wheel'); k.s.housing.cage = 'tall';
    for (let i = 0; i < 20; i++) { keepStocked(k); advance(k.s, 10 * DAY, k.rng, k.bus, false); }
    expect(a.weight / a.adultWeight).toBeGreaterThan(1.05); expect(a.weight / a.adultWeight).toBeLessThan(1.2);
  });
});

describe('time away', () => {
  it('rats left on the bed are back in the cage', () => {
    const k = kit(1), r = Object.values(k.s.rats)[0]!; r.where = 'bed'; r.pos = [0, 0.5, -1];
    timeAway(k.s, k.s.time.savedAt + 3600e3, k.rng, k.bus); expect(r.where).toBe('cage'); expect(r.pos[0]).toBeLessThan(-2);
  });
  it('counts at real pace, at most three days, and never while paused', () => {
    const k = kit(1), t = k.s.time.bio, at = k.s.time.savedAt;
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
      const k = kit(seed), old = k.add('f', 900); old.lifespan = 900 * DAY + 3600;
      item(k, 'foodBowl').amount = 0; item(k, 'waterBottle').amount = 0; k.s.economy.stock = {}; k.s.housing.beddingClean = 0;
      const n = Object.keys(k.s.rats).length;
      for (let i = 0; i < 10; i++) { k.s.time.speed = 1; timeAway(k.s, k.s.time.savedAt + 9 * 86400e3, k.rng, k.bus); }
      expect(Object.keys(k.s.rats).length).toBe(n);
      for (const r of Object.values(k.s.rats)) { expect(r.needs.hunger).toBeLessThanOrEqual(0.85); expect(r.needs.thirst).toBeLessThanOrEqual(0.85); expect(r.illness).toBeNull(); expect(r.health).toBeGreaterThan(0.45); }
    }
  });
  it('tells you how they are', () => {
    const k = kit(1); item(k, 'foodBowl').amount = 5; item(k, 'waterBottle').amount = 5;
    expect(timeAway(k.s, k.s.time.savedAt + 3 * 86400e3, k.rng, k.bus).lines.join(' ')).toMatch(/hungry and very glad to see you/);
    const j = kit(1);
    expect(timeAway(j.s, j.s.time.savedAt + 8 * 3600e3, j.rng, j.bus).lines.join(' ')).toMatch(/did fine without you/);
  });
});

describe('neglect', () => {
  it('thins and weakens slowly, warns many times, and is very hard to die from', () => {
    const k = kit(6), rats = Object.values(k.s.rats); let firstDeath = 0;
    k.s.economy.stock = {}; item(k, 'foodBowl').amount = 0; item(k, 'waterBottle').amount = 0;
    const heavy = rats.map((r) => r.weight); let d = 0;
    for (; d < 120; d++) {
      for (const r of Object.values(k.s.rats)) { r.needs.hunger = 1; r.needs.thirst = 1; }
      item(k, 'foodBowl').amount = 0; item(k, 'waterBottle').amount = 0;
      advance(k.s, DAY, k.rng, k.bus, true);
      if (d === 7) { rats.forEach((r, i) => { expect(r.weight).toBeLessThan(heavy[i]! * 1.02); expect(r.health).toBeGreaterThan(0.3); }); }
      if (Object.keys(k.s.rats).length < 2) { firstDeath = d; break; }
    }
    expect(firstDeath).toBeGreaterThan(35);
    expect(k.heard.some((a) => /neighbour/.test(a.text))).toBe(true);
    expect(k.heard.filter((a) => a.kind === 'care' || a.kind === 'health').length).toBeGreaterThan(20);
  });
  it('a fed rat recovers', () => {
    const k = kit(6), r = Object.values(k.s.rats)[0]!; r.health = 0.3; r.weight *= 0.75; keepStocked(k); refill(k);
    advance(k.s, 25 * DAY, k.rng, k.bus, false);
    expect(r.health).toBeGreaterThan(0.85); expect(r.weight / (r.adultWeight)).toBeGreaterThan(0.65);
  });
});

describe('illness', () => {
  it('shows early signs first, worsens untreated, heals when treated', () => {
    const k = kit(7), r = k.add('f', 200); r.health = 0.55; keepStocked(k); fallIll(r, 'respiratory', k.s.time.bio);
    for (let i = 0; i < 25; i++) { refill(k); advance(k.s, DAY, k.rng, k.bus, true); }
    const mine = k.heard.filter((a) => a.ratId === r.id).map((a) => a.text);
    expect(mine[0]).toMatch(/sneezing/); expect(mine.some((t) => /clicks/.test(t))).toBe(true); expect(r.illness!.severity).toBeGreaterThan(0.6); expect(r.health).toBeLessThan(0.7);
    expect(k.cmd.vet(r.id, 'treat')).toBeNull(); expect(k.cmd.vet(r.id, 'treat')).toMatch(/already/);
    for (let i = 0; i < 20; i++) { refill(k); advance(k.s, DAY, k.rng, k.bus, true); }
    expect(r.illness).toBeNull(); expect(r.health).toBeGreaterThan(0.85); expect(k.heard.some((a) => /breathing quietly/.test(a.text))).toBe(true);
  });
  const rate = (setup: (k: Kit) => void, kind: string, days: number, age: number, sex: 'f' | 'm' = 'f') => {
    let n = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const k = kit(seed); k.s.rats = {}; k.s.housing.cage = 'tall'; setup(k);
      for (let i = 0; i < 12; i++) k.add(sex, age);
      if (kind === 'spayed') for (const r of Object.values(k.s.rats)) r.neutered = true;
      for (let d = 0; d < days; d++) {
        keepStocked(k); refill(k); setup(k); advance(k.s, DAY, k.rng, k.bus, false);
        for (const r of Object.values(k.s.rats)) if (r.illness) { if (r.illness.since > k.s.time.bio - DAY && (kind === 'spayed' ? r.illness.kind === 'lump' : r.illness.kind === kind)) n++; r.illness = null; }
      }
    }
    return n / 72;
  };
  it('teeth overgrow without anything to gnaw', () => {
    expect(rate((k) => { k.s.items = k.s.items.filter((i) => i.kind !== 'chewBlock'); }, 'overgrown-teeth', 150, 120)).toBeGreaterThan(0.3);
    expect(rate(() => undefined, 'overgrown-teeth', 150, 120)).toBeLessThan(0.08);
  });
  it('lumps are common in old unspayed does, rare after a spay', () => {
    const intact = rate(() => undefined, 'lump', 300, 500), spayed = rate(() => undefined, 'spayed', 300, 500);
    expect(intact).toBeGreaterThan(0.3); expect(spayed).toBeLessThan(intact / 3);
  });
  it('dirty bedding hurts lungs', () => {
    const clean = rate(() => undefined, 'respiratory', 200, 200), dirty = rate((k) => { k.s.housing.beddingClean = 0; k.s.economy.stock['beddingPaper'] = 0; }, 'respiratory', 200, 200);
    expect(dirty).toBeGreaterThan(clean * 2);
  });
});

describe('whole lives', () => {
  it('good care leads to a gentle death of old age at two to three years, with a memorial', () => {
    const ages: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const k = kit(seed);
      for (let w = 0; w < 170 && Object.keys(k.s.rats).length; w++) { keepStocked(k); advance(k.s, 7 * DAY, k.rng, k.bus, false); for (const r of Object.values(k.s.rats)) if (r.illness && !r.illness.treated) r.illness.treated = true; }
      expect(k.s.memorials.length).toBe(2);
      for (const m of k.s.memorials) { ages.push((m.died - m.rat.born) / MONTH); expect(m.cause).toBe('old age'); expect(m.words.length).toBeGreaterThan(60); expect(k.s.gone[m.rat.id]!.how).toBe('died'); }
    }
    const mid = ages.sort((a, b) => a - b)[ages.length >> 1]!;
    expect(mid).toBeGreaterThan(26); expect(mid).toBeLessThan(33); expect(ages.filter((a) => a > 23 && a < 37).length / ages.length).toBeGreaterThan(0.9);
  });
  it('three years with a breeding pair stay sane at every speed', () => {
    for (const speed of SPEEDS.filter((v) => v > 0)) {
      const k = kit(speed), dt = speed === 1 ? HOUR : speed / 60 < 60 ? HOUR : speed * 5;
      k.add('m', 120); keepStocked(k);
      let most = 0;
      for (let t = 0; t < 3 * 365 * DAY; t += dt) {
        advance(k.s, dt, k.rng, k.bus, speed <= 60);
        if (speed <= 60) refill(k); else keepStocked(k);
        most = Math.max(most, Object.keys(k.s.rats).length);
      }
      expect(badNumbers(k.s)).toEqual([]);
      expect(most).toBeGreaterThan(5); expect(most).toBeLessThan(32);
      for (const r of Object.values(k.s.rats)) { expect(ageDays(r, k.s.time.bio)).toBeLessThan(1200); expect(r.coi).toBeLessThanOrEqual(1); }
      const text = JSON.stringify(k.s);
      expect(text.length).toBeLessThan(900_000);
      expect(JSON.parse(text)).toEqual(k.s);
      expect(k.s.alerts.length).toBeLessThanOrEqual(120);
    }
  }, 60_000);
  it('a new save is small', () => { expect(JSON.stringify(kit().s).length).toBeLessThan(45_000); });
  it('same seed, same game', () => { const a = kit(12).s, b = kit(12).s; b.time.savedAt = a.time.savedAt; expect(b).toEqual(a); });
  it('newborns through a rng of zeroes and ones are still rats', () => {
    for (const v of [0, 0.9999999]) { const rng = Object.assign(() => v, makeRng(1)); const k = kit(1); advance(k.s, 40 * DAY, rng, k.bus, false); expect(badNumbers(k.s)).toEqual([]); }
  });
});
