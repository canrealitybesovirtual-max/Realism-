/** What a pair's pups could look like, straight from Mendel: every combination of the parents' alleles, weighed. */
import type { Genome, Genotype, Locus, Rat } from '../core/types';
import { coatName, coatOf } from '../sim/coat';
import { phenotype, punnett } from '../sim/genetics';

export interface Outcome {
  name: string;
  p: number;
  swatch: string;
}
export interface Forecast {
  colour: Outcome[];
  marking: Outcome[];
  coat: Outcome[];
  ears: Outcome[];
}

const HUES: readonly Locus[] = ['A', 'B', 'D', 'P', 'C'];
const srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const css = (c: readonly [number, number, number]) => `rgb(${srgb(c[0])} ${srgb(c[1])} ${srgb(c[2])})`;
/** Swatch of a coat as it looks from the side: banded agouti hair reads between its two colours. */
export function swatchOf(g: Genome, sex: Rat['sex'] = 'f'): string {
  const l = coatOf(g, sex, 'swatch'),
    t = l.tick * 0.5;
  const c = l.points > 0.8 ? l.under : l.base;
  return css([c[0] + (l.tickColor[0] - c[0]) * t, c[1] + (l.tickColor[1] - c[1]) * t, c[2] + (l.tickColor[2] - c[2]) * t]);
}

const sorted = (m: Map<string, Outcome>) => [...m.values()].sort((a, b) => b.p - a.p);
function add(m: Map<string, Outcome>, name: string, p: number, swatch = '') {
  const o = m.get(name);
  if (o) o.p += p;
  else m.set(name, { name, p, swatch });
}

export function forecast(mother: Rat, father: Rat): Forecast {
  const gm = mother.genome.loci,
    gf = father.genome.loci,
    at = (l: Locus) => punnett(gm[l], gf[l], l);
  const colour = new Map<string, Outcome>(),
    marking = new Map<string, Outcome>(),
    coat = new Map<string, Outcome>(),
    ears = new Map<string, Outcome>();
  const plain: Genotype = {
    A: ['a', 'a'],
    B: ['B', 'B'],
    D: ['D', 'D'],
    P: ['P', 'P'],
    C: ['C', 'C'],
    H: ['H', 'H'],
    Re: ['re', 're'],
    Du: ['Du', 'Du'],
  };
  const walk = (i: number, loci: Genotype, p: number) => {
    if (i === HUES.length) {
      const g = { loci, poly: mother.genome.poly };
      add(colour, coatName(g), p, swatchOf(g));
      return;
    }
    for (const o of at(HUES[i]!)) walk(i + 1, { ...loci, [HUES[i]!]: o.pair }, p * o.p);
  };
  walk(0, plain, 1);
  const one = (l: Locus, m: Map<string, Outcome>, name: (f: ReturnType<typeof phenotype>) => string) => {
    for (const o of at(l)) add(m, name(phenotype({ ...plain, [l]: o.pair })), o.p);
  };
  one('H', marking, f => (f.marking === 'self' ? 'All one colour' : f.marking === 'berkshire' ? 'White belly' : 'Hooded'));
  one('Re', coat, f => (f.rex === 0 ? 'Smooth' : f.rex === 1 ? 'Rex, curly' : 'Double rex, patchy'));
  one('Du', ears, f => (f.dumbo ? 'Dumbo ears' : 'Top ears'));
  return { colour: sorted(colour), marking: sorted(marking), coat: sorted(coat), ears: sorted(ears) };
}
