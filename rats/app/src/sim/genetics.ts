import type { Allele, Genome, Genotype, Locus, Personality, Polygenes, Rng, Sex } from '../core/types';

export const LOCI: readonly Locus[] = ['A', 'B', 'D', 'P', 'C', 'H', 'Re', 'Du'];
/** Every allele, most dominant first. */
export const ALLELES: Record<Locus, readonly Allele[]> = {
  A: ['A', 'a'],
  B: ['B', 'b'],
  D: ['D', 'd'],
  P: ['P', 'p'],
  C: ['C', 'ch', 'c'],
  H: ['H', 'h'],
  Re: ['Re', 're'],
  Du: ['Du', 'du'],
};
/** Allele frequencies in the wider pet population the breeders and rescues draw from (same order as ALLELES). */
const FREQUENCY: Record<Locus, readonly number[]> = {
  A: [0.36, 0.64],
  B: [0.8, 0.2],
  D: [0.7, 0.3],
  P: [0.76, 0.24],
  C: [0.74, 0.1, 0.16],
  H: [0.42, 0.58],
  Re: [0.13, 0.87],
  Du: [0.55, 0.45],
};

export type Trait = keyof Polygenes;
export const TRAITS: readonly Trait[] = ['size', 'bold', 'curious', 'social', 'food', 'calm', 'hardy'];
/** Loci per polygenic trait. Each list holds [mother's, father's] effects locus by locus, so 2 x LOCI_PER_TRAIT numbers. */
export const LOCI_PER_TRAIT = 6;
const EFFECT_SD = 1 / Math.sqrt(2 * LOCI_PER_TRAIT);
/** Share of the variation that is inherited. Body size in rats is about half to two thirds heritable, temperament about 0.3-0.5. */
export const HERITABILITY: Record<Trait, number> = { size: 0.6, bold: 0.45, curious: 0.4, social: 0.4, food: 0.45, calm: 0.45, hardy: 0.4 };

/** Three decimals, and never -0, which JSON cannot carry. */
const round3 = (x: number) => Math.round(x * 1000) / 1000 || 0;

function drawAllele(locus: Locus, rng: Rng): Allele {
  let x = rng();
  const f = FREQUENCY[locus];
  for (let i = 0; i < f.length; i++) {
    x -= f[i]!;
    if (x < 0) return ALLELES[locus][i]!;
  }
  return ALLELES[locus][f.length - 1]!;
}

/** A founder with unknown parents. `fix` pins chosen loci (a breeder's variety). */
export function founderGenome(rng: Rng, fix: Partial<Genotype> = {}): Genome {
  const loci = {} as Genotype,
    poly = {} as Polygenes;
  for (const l of LOCI) {
    const f = fix[l];
    loci[l] = f ? [f[0], f[1]] : [drawAllele(l, rng), drawAllele(l, rng)];
  }
  for (const t of TRAITS) poly[t] = Array.from({ length: 2 * LOCI_PER_TRAIT }, () => round3(rng.gauss(0, EFFECT_SD)));
  return { loci, poly };
}

/** Meiosis and fertilisation: one allele of every pair from each parent, unlinked loci sorted independently. */
export function cross(mother: Genome, father: Genome, rng: Rng): Genome {
  const loci = {} as Genotype,
    poly = {} as Polygenes;
  for (const l of LOCI) loci[l] = [mother.loci[l][rng() < 0.5 ? 0 : 1], father.loci[l][rng() < 0.5 ? 0 : 1]];
  for (const t of TRAITS) {
    const m = mother.poly[t],
      f = father.poly[t],
      out = new Array<number>(2 * LOCI_PER_TRAIT);
    for (let i = 0; i < LOCI_PER_TRAIT; i++) {
      out[2 * i] = m[2 * i + (rng() < 0.5 ? 0 : 1)]!;
      out[2 * i + 1] = f[2 * i + (rng() < 0.5 ? 0 : 1)]!;
    }
    poly[t] = out;
  }
  return { loci, poly };
}

export const copies = (g: Genotype, l: Locus, a: Allele): number => (g[l][0] === a ? 1 : 0) + (g[l][1] === a ? 1 : 0);
export const has = (g: Genotype, l: Locus, a: Allele): boolean => g[l][0] === a || g[l][1] === a;

/** What the pairs of alleles show, before any locus hides another. */
export interface Phenotype {
  agouti: boolean;
  chocolate: boolean;
  blue: boolean;
  pinkEyed: boolean;
  /** Two himalayan alleles make a shaded siamese; one over albino makes a true himalayan; two albino alleles hide all colour. */
  points: 'none' | 'siamese' | 'himalayan';
  albino: boolean;
  marking: 'self' | 'berkshire' | 'hooded';
  /** 0 none, 1 rex, 2 double rex (sparse, patchy coat). */
  rex: 0 | 1 | 2;
  dumbo: boolean;
}
export function phenotype(g: Genotype): Phenotype {
  const full = has(g, 'C', 'C'),
    himal = copies(g, 'C', 'ch');
  return {
    agouti: has(g, 'A', 'A'),
    chocolate: !has(g, 'B', 'B'),
    blue: !has(g, 'D', 'D'),
    pinkEyed: !has(g, 'P', 'P'),
    points: full || himal === 0 ? 'none' : himal === 2 ? 'siamese' : 'himalayan',
    albino: !full && himal === 0,
    marking: copies(g, 'H', 'h') === 2 ? 'hooded' : copies(g, 'H', 'h') === 1 ? 'berkshire' : 'self',
    rex: copies(g, 'Re', 'Re') as 0 | 1 | 2,
    dumbo: !has(g, 'Du', 'Du'),
  };
}

/** Sum of a rat's additive effects for one trait, ~N(0,1) across the population. */
export function breedingValue(g: Genome, t: Trait): number {
  let s = 0;
  for (const x of g.poly[t]) s += x;
  return s;
}
/** Genes plus the luck of upbringing, ~N(0,1). */
export function traitScore(g: Genome, t: Trait, rng: Rng): number {
  const h2 = HERITABILITY[t];
  return Math.sqrt(h2) * breedingValue(g, t) + Math.sqrt(1 - h2) * rng.gauss();
}

const unit = (z: number) => round3(Math.min(0.97, Math.max(0.03, 0.5 + 0.17 * z)));
export function personalityOf(g: Genome, sex: Sex, rng: Rng): Personality {
  // Does are on average busier and more curious, bucks calmer and more sedentary.
  const s = sex === 'f' ? 1 : -1;
  return {
    bold: unit(traitScore(g, 'bold', rng)),
    curious: unit(traitScore(g, 'curious', rng) + 0.3 * s),
    social: unit(traitScore(g, 'social', rng)),
    food: unit(traitScore(g, 'food', rng) - 0.15 * s),
    calm: unit(traitScore(g, 'calm', rng) - 0.35 * s),
  };
}

/** Chance of each genotype from a pair at one locus, as `allele/allele` with the dominant one first. */
export function punnett(mother: [Allele, Allele], father: [Allele, Allele], locus: Locus): { pair: [Allele, Allele]; p: number }[] {
  const order = ALLELES[locus],
    out: { pair: [Allele, Allele]; p: number }[] = [];
  for (const m of mother)
    for (const f of father) {
      const pair: [Allele, Allele] = order.indexOf(m) <= order.indexOf(f) ? [m, f] : [f, m];
      const seen = out.find(o => o.pair[0] === pair[0] && o.pair[1] === pair[1]);
      if (seen) seen.p += 0.25;
      else out.push({ pair, p: 0.25 });
    }
  return out;
}
