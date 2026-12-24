import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import type { Genome, Genotype, Rat, Sex } from '../src/core/types';
import { expectedLitter } from '../src/sim/breeding';
import { coatName, coatOf } from '../src/sim/coat';
import { breedingValue, copies, cross, founderGenome, LOCI, phenotype, punnett, TRAITS } from '../src/sim/genetics';
import { kinship, litterCoi } from '../src/sim/pedigree';
import { createRat } from '../src/sim/rats';

const WILD: Genotype = {
  A: ['A', 'A'],
  B: ['B', 'B'],
  D: ['D', 'D'],
  P: ['P', 'P'],
  C: ['C', 'C'],
  H: ['H', 'H'],
  Re: ['re', 're'],
  Du: ['Du', 'Du'],
};
const make = (over: Partial<Genotype>): Genome => founderGenome(makeRng(1), { ...WILD, ...over });
const share = (a: Genome, b: Genome, test: (g: Genome) => boolean, n = 6000, seed = 7): number => {
  const rng = makeRng(seed);
  let k = 0;
  for (let i = 0; i < n; i++) if (test(cross(a, b, rng))) k++;
  return k / n;
};

describe('Mendelian inheritance', () => {
  it('splits 3:1 for a recessive and 1:2:1 by genotype', () => {
    const het = make({ A: ['A', 'a'] });
    expect(share(het, het, g => !phenotype(g.loci).agouti)).toBeCloseTo(0.25, 1);
    expect(share(het, het, g => copies(g.loci, 'A', 'a') === 1)).toBeCloseTo(0.5, 1);
    for (const l of ['B', 'D', 'P', 'Du'] as const) {
      const rec = { B: 'b', D: 'd', P: 'p', Du: 'du' }[l],
        h = make({ [l]: [WILD[l][0], rec] });
      expect(Math.abs(share(h, h, g => copies(g.loci, l, rec) === 2) - 0.25)).toBeLessThan(0.02);
    }
  });
  it('assorts two loci independently 9:3:3:1', () => {
    const d = make({ A: ['A', 'a'], P: ['P', 'p'] }),
      n = 16000,
      rng = makeRng(3),
      c = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const p = phenotype(cross(d, d, rng).loci);
      c[+!p.agouti * 2 + +p.pinkEyed]!++;
    }
    [9, 3, 3, 1].forEach((k, i) => expect(Math.abs(c[i]! / n - k / 16)).toBeLessThan(0.015));
  });
  it('keeps the mother first and never invents an allele', () => {
    const rng = makeRng(5),
      m = founderGenome(rng),
      f = founderGenome(rng);
    for (let i = 0; i < 200; i++) {
      const g = cross(m, f, rng);
      for (const l of LOCI) {
        expect(m.loci[l]).toContain(g.loci[l][0]);
        expect(f.loci[l]).toContain(g.loci[l][1]);
      }
    }
  });
  it('backcross to a recessive gives half', () => {
    expect(share(make({ D: ['D', 'd'] }), make({ D: ['d', 'd'] }), g => phenotype(g.loci).blue)).toBeCloseTo(0.5, 1);
  });
  it('dominant rex: one copy curls, two copies thin the coat', () => {
    const r = make({ Re: ['Re', 're'] });
    expect(share(r, r, g => phenotype(g.loci).rex === 1)).toBeCloseTo(0.5, 1);
    expect(share(r, r, g => phenotype(g.loci).rex === 2)).toBeCloseTo(0.25, 1);
  });
  it('punnett squares add up', () => {
    const rng = makeRng(9);
    for (let i = 0; i < 100; i++) {
      const a = founderGenome(rng),
        b = founderGenome(rng);
      for (const l of LOCI) expect(punnett(a.loci[l], b.loci[l], l).reduce((n, o) => n + o.p, 0)).toBe(1);
    }
  });
});

describe('epistasis and names', () => {
  const name = (o: Partial<Genotype>) => coatName(make(o));
  it('names the varieties breeders know', () => {
    expect(name({})).toBe('Agouti');
    expect(name({ A: ['a', 'a'] })).toBe('Black');
    expect(name({ A: ['a', 'a'], P: ['p', 'p'] })).toBe('Champagne');
    expect(name({ P: ['p', 'p'] })).toBe('Silver fawn');
    expect(name({ A: ['a', 'a'], D: ['d', 'd'] })).toBe('Blue');
    expect(name({ D: ['d', 'd'] })).toBe('Blue agouti');
    expect(name({ A: ['a', 'a'], B: ['b', 'b'] })).toBe('Chocolate');
    expect(name({ A: ['a', 'a'], H: ['h', 'h'], Re: ['re', 'Re'], Du: ['du', 'du'] })).toBe('Black hooded rex dumbo');
    expect(name({ A: ['a', 'a'], H: ['H', 'h'] })).toBe('Black berkshire');
    expect(name({ A: ['a', 'a'], C: ['ch', 'c'] })).toBe('Himalayan');
    expect(name({ A: ['a', 'a'], C: ['ch', 'ch'], D: ['d', 'd'] })).toBe('Blue-point siamese');
  });
  it('albino hides colour and marking; full colour hides himalayan and albino', () => {
    for (const o of [{}, { A: ['a', 'a'], H: ['h', 'h'] }, { P: ['p', 'p'], D: ['d', 'd'] }] as Partial<Genotype>[]) {
      const c = coatOf(make({ ...o, C: ['c', 'c'] }), 'f', 'x');
      expect(c.name).toBe('Albino');
      expect(c.albino).toBe(true);
      expect(c.hooded).toBe(0);
      expect(c.berkshire).toBe(0);
      expect(Math.min(...c.base)).toBeGreaterThan(0.6);
    }
    expect(name({ C: ['C', 'c'] })).toBe('Agouti');
    expect(name({ C: ['C', 'ch'] })).toBe('Agouti');
  });
  it('two colours can come out of white parents only by the rules', () => {
    const a = make({ C: ['c', 'c'], A: ['a', 'a'] }),
      b = make({ C: ['C', 'c'], A: ['a', 'a'] });
    expect(share(a, a, g => phenotype(g.loci).albino)).toBe(1);
    expect(share(a, b, g => phenotype(g.loci).albino)).toBeCloseTo(0.5, 1);
  });
  it('gives eyes, points and belly the right colour', () => {
    const black = coatOf(make({ A: ['a', 'a'] }), 'f', 'a'),
      fawn = coatOf(make({ P: ['p', 'p'] }), 'f', 'a'),
      him = coatOf(make({ C: ['ch', 'c'] }), 'f', 'a'),
      ag = coatOf(make({}), 'f', 'a');
    expect(Math.max(...black.eye)).toBeLessThan(0.01);
    expect(fawn.eye[0]).toBeGreaterThan(0.4);
    expect(him.points).toBe(1);
    expect(him.hooded).toBe(0);
    expect(ag.tick).toBeGreaterThan(0.4);
    expect(ag.under[0]).toBeGreaterThan(ag.base[0] * 2);
    expect(coatOf(make({ H: ['h', 'h'] }), 'f', 'a').hooded).toBe(1);
  });
  it('is the same every time for the same rat, and all numbers are colours', () => {
    const rng = makeRng(11);
    for (let i = 0; i < 400; i++) {
      const g = founderGenome(rng),
        c = coatOf(g, i % 2 ? 'f' : 'm', `r${i}`);
      expect(coatOf(g, i % 2 ? 'f' : 'm', `r${i}`)).toEqual(c);
      for (const v of [...c.base, ...c.under, ...c.tickColor, ...c.eye, ...c.skin, c.seed, c.tick, c.rex, c.berkshire]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('polygenic traits', () => {
  it('founders are N(0,1) and litters centre on the parents with half the variance left', () => {
    const rng = makeRng(21),
      xs = Array.from({ length: 4000 }, () => breedingValue(founderGenome(rng), 'size'));
    const mean = (a: number[]) => a.reduce((n, x) => n + x, 0) / a.length,
      sd = (a: number[]) => Math.sqrt(mean(a.map(x => (x - mean(a)) ** 2)));
    expect(Math.abs(mean(xs))).toBeLessThan(0.06);
    expect(sd(xs)).toBeGreaterThan(0.93);
    expect(sd(xs)).toBeLessThan(1.07);
    for (const t of TRAITS) {
      const m = founderGenome(rng),
        f = founderGenome(rng),
        kids = Array.from({ length: 1500 }, () => breedingValue(cross(m, f, rng), t));
      expect(Math.abs(mean(kids) - (breedingValue(m, t) + breedingValue(f, t)) / 2)).toBeLessThan(0.1);
      expect(sd(kids)).toBeGreaterThan(0.25);
      expect(sd(kids)).toBeLessThan(1.1);
    }
  });
  it('selection works: big parents have bigger pups', () => {
    const rng = makeRng(31),
      pool = Array.from({ length: 200 }, () => founderGenome(rng)).sort((a, b) => breedingValue(b, 'size') - breedingValue(a, 'size'));
    const w = (a: Genome, b: Genome) => {
      let s = 0;
      for (let i = 0; i < 300; i++)
        s += createRat({ id: `k${i}`, name: 'k', sex: 'f', genome: cross(a, b, rng), born: 0, source: 'bred' }, 1, rng).adultWeight;
      return s / 300;
    };
    expect(w(pool[0]!, pool[1]!)).toBeGreaterThan(w(pool[198]!, pool[199]!) + 0.05);
  });
});

describe('inbreeding', () => {
  const s = newGame(1),
    rng = makeRng(2);
  let born = 0;
  const add = (id: string, sex: Sex, motherId: string | null = null, fatherId: string | null = null): Rat =>
    (s.rats[id] = createRat(
      {
        id,
        name: id,
        sex,
        genome: founderGenome(rng),
        born: ++born,
        source: 'bred',
        motherId,
        fatherId,
        coi: motherId && fatherId ? litterCoi(s, motherId, fatherId) : 0,
      },
      1e6,
      rng,
    ));
  add('gm', 'f');
  add('gf', 'm');
  add('x', 'f');
  add('y', 'm');
  add('z', 'f');
  add('a', 'f', 'gm', 'gf');
  add('b', 'm', 'gm', 'gf');
  add('h', 'f', 'z', 'gf');
  add('c1', 'f', 'a', 'y');
  add('c2', 'm', 'x', 'b');
  it('matches Wright for known pedigrees', () => {
    expect(litterCoi(s, 'a', 'b')).toBe(0.25); // full siblings
    expect(litterCoi(s, 'a', 'gf')).toBe(0.25); // daughter to father
    expect(litterCoi(s, 'h', 'b')).toBe(0.125); // half siblings
    expect(litterCoi(s, 'c1', 'c2')).toBe(0.0625); // first cousins
    expect(litterCoi(s, 'c1', 'b')).toBe(0.125); // niece to uncle
    expect(litterCoi(s, 'x', 'y')).toBe(0);
    expect(kinship(s, 'a', 'a')).toBe(0.5);
  });
  it('builds up over sibling matings: 0.25, 0.375, 0.5', () => {
    add('i1', 'f', 'a', 'b');
    add('i2', 'm', 'a', 'b');
    expect(litterCoi(s, 'i1', 'i2')).toBe(0.375);
    add('j1', 'f', 'i1', 'i2');
    add('j2', 'm', 'i1', 'i2');
    expect(litterCoi(s, 'j1', 'j2')).toBe(0.5);
  });
  it('still works when the ancestors have died', () => {
    for (const id of ['gm', 'gf']) {
      const r = s.rats[id]!;
      delete s.rats[id];
      s.gone[id] = { ...r, left: 0, how: 'died' };
    }
    expect(litterCoi(s, 'a', 'b')).toBe(0.25);
  });
  it('knows the first two rats are sisters', () => {
    const g = newGame(5),
      [p, q] = Object.keys(g.rats);
    expect(kinship(g, p!, q!)).toBe(0.25);
  });
  it('survives a pedigree loop in a damaged save', () => {
    s.rats['a']!.motherId = 'c1';
    expect(Number.isFinite(litterCoi(s, 'c1', 'c2'))).toBe(true);
  });
});

describe('expected litter', () => {
  it('agrees with thousands of real litters', () => {
    const s = newGame(3),
      rng = makeRng(4),
      bio = s.time.bio;
    const mk = (id: string, sex: Sex, o: Partial<Genotype>) =>
      (s.rats[id] = createRat(
        { id, name: id, sex, genome: founderGenome(rng, { ...WILD, ...o }), born: bio - 150 * 86400, source: 'breeder', trust: 0.6 },
        bio,
        rng,
      ));
    const m = mk('m', 'f', { A: ['A', 'a'], P: ['P', 'p'], C: ['C', 'c'], H: ['H', 'h'] }),
      f = mk('f', 'm', { A: ['a', 'a'], P: ['P', 'p'], C: ['C', 'c'], H: ['h', 'h'], Re: ['Re', 're'] });
    const e = expectedLitter(m, f, s),
      n = 8000,
      seen = new Map<string, number>();
    expect(e.possible).toBe(true);
    expect(e.coats.reduce((a, c) => a + c.p, 0)).toBeCloseTo(1, 10);
    expect(e.traits.albino).toBe(0.25);
    expect(e.traits.rex).toBe(0.5);
    expect(e.traits.hooded).toBe(0.375);
    for (let i = 0; i < n; i++) {
      const k = coatName(cross(m.genome, f.genome, rng));
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    for (const c of e.coats) expect(Math.abs((seen.get(c.name) ?? 0) / n - c.p)).toBeLessThan(0.02);
    expect(seen.size).toBe(e.coats.length);
  });
  it('advises against brother and sister, and says why a pair cannot', () => {
    const g = newGame(8),
      [a, b] = Object.values(g.rats);
    b!.sex = 'm';
    g.time.bio += 90 * 86400;
    const e = expectedLitter(a!, b!, g);
    expect(e.coi).toBe(0.25);
    expect(e.advice.join(' ')).toMatch(/Better not/);
    b!.neutered = true;
    expect(expectedLitter(a!, b!, g).possible).toBe(false);
  });
});
