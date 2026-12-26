import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '../src/core/rng';
import { DAY, HOUR, type Morph, type Rat, type Sex } from '../src/core/types';
import { advance } from '../src/sim/care';
import { conceive, giveBirth, inSeason } from '../src/sim/family';
import { founderGenome } from '../src/sim/genetics';
import {
  ageDays,
  doeFertility,
  drawLitter,
  frameWeight,
  gestation,
  lifespanOf,
  litterWeight,
  meanLitter,
  menopauseDay,
  MONTH,
  morphOf,
  receptive,
  stageOf,
  idealWeight,
} from '../src/sim/lifecycle';
import { createRat } from '../src/sim/rats';
import { kit } from './simkit';

// Whole lives are lived here, often on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / a.length;

describe('growth', () => {
  it('follows published weights for an average doe and buck', () => {
    const at = (sex: Sex, d: number) => frameWeight(sex, sex === 'f' ? 0.32 : 0.49, d) * 1000;
    for (const [d, lo, hi] of [
      [0, 5, 6.5],
      [7, 12, 18],
      [21, 38, 50],
      [42, 100, 168],
      [56, 140, 200],
      [84, 200, 260],
      [365, 300, 340],
    ] as const) {
      expect(at('f', d)).toBeGreaterThan(lo);
      expect(at('f', d)).toBeLessThan(hi);
    }
    for (const [d, lo, hi] of [
      [0, 5, 6.5],
      [21, 40, 52],
      [42, 130, 230],
      [56, 200, 285],
      [84, 300, 425],
      [365, 460, 520],
    ] as const) {
      expect(at('m', d)).toBeGreaterThan(lo);
      expect(at('m', d)).toBeLessThan(hi);
    }
  });
  it('never shrinks and has no steps', () => {
    for (const sex of ['f', 'm'] as const)
      for (const aw of [0.25, 0.32, 0.5, 0.65]) {
        let last = 0;
        for (let d = 0; d < 700; d += 0.1) {
          const w = frameWeight(sex, aw, d);
          expect(w).toBeGreaterThanOrEqual(last - 1e-12);
          if (last) expect(w - last).toBeLessThan(0.0011);
          last = w;
        }
      }
  });
  it('adults weigh 250-650 g, bucks heavier', () => {
    const rng = makeRng(1),
      f: number[] = [],
      m: number[] = [];
    for (let i = 0; i < 600; i++) {
      const g = founderGenome(rng);
      f.push(createRat({ id: 'a', name: 'a', sex: 'f', genome: g, born: 0, source: 'bred' }, 1, rng).adultWeight);
      m.push(createRat({ id: 'a', name: 'a', sex: 'm', genome: g, born: 0, source: 'bred' }, 1, rng).adultWeight);
    }
    expect(Math.min(...f, ...m)).toBeGreaterThanOrEqual(0.25);
    expect(Math.max(...f, ...m)).toBeLessThanOrEqual(0.65);
    expect(mean(m) / mean(f)).toBeGreaterThan(1.35);
  });
});

describe('lifespan', () => {
  it('is two to three years for most, shorter when inbred', () => {
    const rng = makeRng(2),
      draw = (coi: number) => Array.from({ length: 1500 }, (_, i) => lifespanOf(founderGenome(rng), i % 2 ? 'f' : 'm', coi, rng) / MONTH);
    const out = draw(0),
      near = out.filter(x => x >= 24 && x <= 36).length / out.length;
    expect(near).toBeGreaterThan(0.9);
    expect(mean(out)).toBeGreaterThan(28);
    expect(mean(out)).toBeLessThan(31);
    expect(mean(out) - mean(draw(0.25))).toBeGreaterThan(2);
  });
});

describe('breeding biology', () => {
  it('gestation is 21 to 23 days, always', () => {
    const rng = makeRng(3);
    for (let i = 0; i < 2000; i++) {
      const c = rng.range(0, 1e8),
        d = (gestation(rng.int(1, 16), c, rng) - c) / DAY;
      expect(d).toBeGreaterThanOrEqual(21);
      expect(d).toBeLessThanOrEqual(23);
    }
  });
  it('litters are usually six to twelve, and smaller with inbreeding and age', () => {
    const rng = makeRng(4),
      k = kit(),
      doe = k.add('f', 160),
      now = k.s.time.bio;
    const draw = (coi: number, r = doe) => Array.from({ length: 1000 }, () => drawLitter(meanLitter(r, coi, now), rng));
    const n = draw(0);
    expect(n.filter(x => x >= 6 && x <= 12).length / n.length).toBeGreaterThan(0.85);
    expect(mean(n) - mean(draw(0.25))).toBeGreaterThan(1.5);
    expect(mean(n) - mean(draw(0, k.add('f', 430)))).toBeGreaterThan(2);
    expect(mean(n) - mean(draw(0, k.add('f', 50)))).toBeGreaterThan(2);
  });
  it('comes into season every four to five days for about half a day', () => {
    const k = kit(),
      doe = k.add('f', 120),
      starts: number[] = [];
    let on = 0,
      was = false;
    for (let h = 0; h < 100 * 24; h++) {
      const x = receptive(doe, h * HOUR);
      if (x) on++;
      if (x && !was) starts.push(h / 24);
      was = x;
    }
    const gaps = starts.slice(1).map((x, i) => x - starts[i]!);
    expect(Math.min(...gaps)).toBeGreaterThan(4);
    expect(Math.max(...gaps)).toBeLessThan(5.1);
    expect(on / starts.length).toBeGreaterThan(10);
  });
  it('ends between 15 and 18 months', () => {
    for (let i = 0; i < 50; i++) {
      const m = menopauseDay(`r${i}`);
      expect(m).toBeGreaterThanOrEqual(450);
      expect(m).toBeLessThanOrEqual(548);
      expect(doeFertility(`r${i}`, m + 1)).toBe(0);
    }
    expect(doeFertility('r1', 30)).toBe(0);
    expect(doeFertility('r1', 150)).toBeGreaterThan(0.95);
  });
});

describe('a pregnancy lived through', () => {
  const k = kit(6),
    { s, rng, bus } = k;
  for (const id of Object.keys(s.rats)) delete s.rats[id];
  const doe = k.add('f', 150, { name: 'Doe' }),
    buck = k.add('m', 170, { name: 'Buck' }),
    box = s.items.find(i => i.kind === 'nestBox')!;
  doe.pos = [box.x, box.y, box.z]; // (nobody moves here, and births wait for her to be in the nest)
  it('starts by itself when a pair shares the cage, only while she is in season', () => {
    let days = 0;
    while (!doe.pregnancy && days < 40) {
      advance(s, HOUR, rng, bus, true);
      days += 1 / 24;
      if (!doe.pregnancy) continue;
    }
    expect(doe.pregnancy).not.toBeNull();
    expect(days).toBeLessThan(25);
    expect(doe.pregnancy!.fatherId).toBe(buck.id);
  });
  it('shows a belly only in the second half and adds the right weight', () => {
    const p = doe.pregnancy!,
      start = doe.weight,
      len = p.due - p.conceived;
    expect(morphOf(doe, p.conceived + 0.4 * len).belly).toBeLessThan(0.02);
    expect(morphOf(doe, p.conceived + 0.9 * len).belly).toBeGreaterThan(0.5);
    advance(s, p.due - s.time.bio - 5 * HOUR, rng, bus, true);
    const gain = doe.weight - start;
    expect(gain).toBeGreaterThan(0.005 * p.litter);
    expect(gain).toBeLessThan(0.17);
  });
  it('ends in a litter of the size carried, with parents, bonds and separate genes', () => {
    const p = doe.pregnancy!,
      before = Object.keys(s.rats).length;
    advance(s, 6 * HOUR, rng, bus, true);
    const pups = Object.values(s.rats).filter(r => r.motherId === doe.id);
    expect(pups.length).toBe(p.litter);
    expect(Object.keys(s.rats).length).toBe(before + p.litter);
    expect(new Set(pups.map(r => r.name)).size).toBe(pups.length);
    for (const r of pups) {
      expect(r.fatherId).toBe(buck.id);
      expect(r.source).toBe('bred');
      expect(r.weight).toBeGreaterThan(0.005);
      expect(r.weight).toBeLessThan(0.0068);
      expect(r.bonds[doe.id]!.affinity).toBeGreaterThan(0.5);
      const m = morphOf(r, s.time.bio);
      expect(m.fur).toBe(0);
      expect(m.pink).toBe(1);
      expect(m.eyesOpen).toBe(0);
      expect(m.scale).toBeLessThan(0.3);
    }
    expect(k.heard.some(a => a.kind === 'birth')).toBe(true);
  });
  it('nursing pauses her cycle after the first day', () => {
    buck.neutered = true;
    doe.pregnancy = null;
    advance(s, 2 * DAY, rng, bus, true);
    for (let i = 0; i < 24 * 12; i++) {
      advance(s, HOUR, rng, bus, true);
      expect(inSeason(s, doe)).toBe(false);
    }
  });
  it('pups reach their milestones on time', () => {
    const pup = Object.values(s.rats).find(r => r.motherId === doe.id)!,
      at = (d: number) => morphOf(pup, pup.born + d * DAY);
    expect(at(4).fur).toBeLessThan(0.05);
    expect(at(8).fur).toBeGreaterThan(0.15);
    expect(at(12).pink).toBe(0);
    expect(at(12).eyesOpen).toBe(0);
    expect(at(16.5).eyesOpen).toBe(1);
    expect(at(1).coordination).toBeLessThan(0.1);
    expect(at(40).coordination).toBeGreaterThan(0.95);
    expect(at(1).head).toBeGreaterThan(1.3);
    expect(at(150).head).toBeCloseTo(1, 1);
    expect(at(0).ears).toBeCloseTo(0.3, 5);
    expect(at(60).ears).toBeCloseTo(1, 5);
    expect([10, 30, 60, 300].map(d => stageOf(pup, pup.born + d * DAY))).toEqual(['pup', 'juvenile', 'adolescent', 'adult']);
  });
  it('a father who has left still passes on his genes', () => {
    const k2 = kit(7),
      a = k2.add('f', 150),
      b = k2.add('m', 150, { fix: { D: ['d', 'd'] } });
    conceive(k2.s, a, b, k2.rng);
    delete k2.s.rats[b.id];
    for (const id of giveBirth(k2.s, a, k2.rng, k2.bus)) expect(k2.s.rats[id]!.genome.loci.D[1]).toBe('d');
  });
});

describe('the visible body never jumps', () => {
  const steps: [keyof Morph, number][] = [
    ['scale', 0.004],
    ['head', 0.004],
    ['ears', 0.006],
    ['legs', 0.004],
    ['tail', 0.004],
    ['pup', 0.006],
    ['fat', 0.03],
    ['belly', 0.02],
    ['fur', 0.012],
    ['pink', 0.012],
    ['grey', 0.004],
    ['eyesOpen', 0.035],
    ['coordination', 0.02],
    ['energy', 0.04],
  ];
  const check = (r: Rat, from: number, to: number, seen: Record<string, number>, get: (bio: number) => Rat) => {
    let last: Morph | null = null;
    for (let t = from; t <= to; t += HOUR) {
      const m = morphOf(get(t), t);
      for (const [k] of steps) {
        const v = m[k] as number;
        expect(Number.isFinite(v), `${k} of ${r.name}`).toBe(true);
        if (last) seen[k] = Math.max(seen[k] ?? 0, Math.abs(v - (last[k] as number)));
      }
      last = m;
    }
  };
  it('over whole simulated lives with pregnancy, illness and hunger', () => {
    const seen: Record<string, number> = {};
    for (const [seed, sex] of [
      [1, 'f'],
      [2, 'm'],
      [3, 'f'],
    ] as const) {
      const k = kit(seed),
        s = k.s;
      for (const id of Object.keys(s.rats)) delete s.rats[id];
      const r = k.add(sex, 0, { name: 'Life', fix: seed === 3 ? { Re: ['Re', 'Re'] } : {} }),
        mate = k.add(sex === 'f' ? 'm' : 'f', 150);
      let last: Morph | null = null;
      while (s.rats[r.id]) {
        advance(s, HOUR, k.rng, k.bus, false);
        s.economy.stock['food'] = 3000;
        s.economy.stock['beddingPaper'] = 3;
        for (const id of Object.keys(s.rats)) if (id !== r.id && id !== mate.id) delete s.rats[id];
        if (!s.rats[r.id]) break;
        const m = morphOf(r, s.time.bio);
        // Labour is the one quick change: three hours, checked minute by minute below.
        const labour = (r.pregnancy !== null && r.pregnancy.due - s.time.bio < 4 * HOUR) || s.time.bio - r.lastLitter < 2 * HOUR;
        for (const [key] of steps) {
          const v = m[key] as number;
          expect(Number.isFinite(v)).toBe(true);
          if (last && !labour) seen[key] = Math.max(seen[key] ?? 0, Math.abs(v - (last[key] as number)));
        }
        last = m;
      }
      expect(ageDays(r, s.time.bio)).toBeGreaterThan(600);
    }
    for (const [k, max] of steps) expect(seen[k], `${k} per hour`).toBeLessThan(max);
  }, 120_000);
  it('and between the hours, right through a birth', () => {
    const k = kit(4),
      a = k.add('f', 150),
      b = k.add('m', 150);
    conceive(k.s, a, b, k.rng);
    const p = a.pregnancy!,
      before: Rat = { ...a },
      after: Rat = { ...a, pregnancy: null, lastLitter: p.due };
    const v = (bio: number) => {
      const r = bio < p.due ? before : after;
      return { b: morphOf({ ...r, weight: 0.3 + litterWeight(r.pregnancy, bio) }, bio), w: litterWeight(r.pregnancy, bio) };
    };
    let last = v(p.due - 6 * HOUR);
    for (let t = p.due - 6 * HOUR; t < p.due + 6 * HOUR; t += 60) {
      const n = v(t);
      expect(Math.abs(n.b.belly - last.b.belly)).toBeLessThan(0.008);
      expect(Math.abs(n.w - last.w)).toBeLessThan(0.002);
      last = n;
    }
    const seen: Record<string, number> = {};
    check(a, a.born, a.born + a.lifespan, seen, bio => ({ ...a, pregnancy: null, lastLitter: -1e12, weight: idealWeight(a, bio, true) }));
    expect(seen['scale']).toBeLessThan(0.004);
  });
  it('old rats thin out, slow down and grey', () => {
    const k = kit(5),
      r = k.add('f', 300),
      old = r.born + 0.99 * r.lifespan,
      prime = r.born + 0.5 * r.lifespan;
    const o = morphOf({ ...r, weight: idealWeight(r, old, true) }, old),
      y = morphOf({ ...r, weight: idealWeight(r, prime, true) }, prime);
    expect(o.stage).toBe('senior');
    expect(o.fat).toBeLessThan(y.fat - 0.4);
    expect(o.energy).toBeLessThan(0.65 * y.energy);
    expect(o.coordination).toBeLessThan(0.7);
    expect(o.grey).toBeGreaterThan(0.9);
    expect(o.scale).toBeCloseTo(y.scale, 2);
  });
});
