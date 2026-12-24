import type { GameState, Rat } from '../core/types';
import { breedingStops, crowding } from './housing';
import { coatName } from './coat';
import { breedingValue, LOCI, phenotype, punnett } from './genetics';
import {
  ageDays,
  BREED_FROM_DAY,
  clamp,
  doeFertility,
  FIRST_LITTER_BY_DAY,
  meanLitter,
  MEAN_G,
  menopauseDay,
  PUBERTY_F,
  PUBERTY_M,
} from './lifecycle';
import { litterCoi, relatedness } from './pedigree';

export interface Chance {
  name: string;
  p: number;
}
export interface ExpectedLitter {
  /** Could this pair have pups at all right now? If not, `advice` says why. */
  possible: boolean;
  pups: { mean: number; low: number; high: number };
  coi: number;
  related: string;
  /** Finished coats, likeliest first. */
  coats: Chance[];
  /** Single features: chance that any one pup shows it. */
  traits: {
    agouti: number;
    chocolate: number;
    blue: number;
    pinkEyed: number;
    albino: number;
    points: number;
    berkshire: number;
    hooded: number;
    rex: number;
    doubleRex: number;
    dumbo: number;
  };
  /** Expected grown weight in grams. */
  size: { f: number; m: number };
  advice: string[];
}

/** Works out a litter before it is made: every combination of the parents' alleles, weighted by its chance. */
export function expectedLitter(mother: Rat, father: Rat, state: GameState): ExpectedLitter {
  const bio = state.time.bio,
    coi = litterCoi(state, mother.id, father.id);
  const traits: ExpectedLitter['traits'] = {
    agouti: 0,
    chocolate: 0,
    blue: 0,
    pinkEyed: 0,
    albino: 0,
    points: 0,
    berkshire: 0,
    hooded: 0,
    rex: 0,
    doubleRex: 0,
    dumbo: 0,
  };
  const coats = new Map<string, number>(),
    squares = LOCI.map(l => punnett(mother.genome.loci[l], father.genome.loci[l], l));
  const g = structuredClone(mother.genome);
  const visit = (i: number, p: number): void => {
    if (i < LOCI.length) {
      for (const o of squares[i]!) {
        g.loci[LOCI[i]!] = o.pair;
        visit(i + 1, p * o.p);
      }
      return;
    }
    const name = coatName(g),
      f = phenotype(g.loci),
      seen = !f.albino,
      body = seen && f.points === 'none';
    coats.set(name, (coats.get(name) ?? 0) + p);
    if (f.albino) traits.albino += p;
    if (seen && f.points !== 'none') traits.points += p;
    if (body && f.agouti) traits.agouti += p;
    if (body && f.chocolate) traits.chocolate += p;
    if (body && f.blue) traits.blue += p;
    if (body && f.pinkEyed) traits.pinkEyed += p;
    if (seen && f.points !== 'himalayan') {
      if (f.marking === 'hooded') traits.hooded += p;
      else if (f.marking === 'berkshire') traits.berkshire += p;
    }
    if (f.rex === 1) traits.rex += p;
    else if (f.rex === 2) traits.doubleRex += p;
    if (f.dumbo) traits.dumbo += p;
  };
  visit(0, 1);

  const mean = meanLitter(mother, coi, bio),
    z = Math.sqrt(0.6) * 0.5 * (breedingValue(mother.genome, 'size') + breedingValue(father.genome, 'size'));
  const size = (sex: 'f' | 'm') => Math.round(MEAN_G[sex] * Math.exp(0.115 * z) * (1 - 0.2 * coi));
  const { possible, advice } = advise(mother, father, coi, traits.doubleRex, mean, state);
  return {
    possible,
    coi,
    related: relatedness(coi),
    traits,
    advice,
    size: { f: size('f'), m: size('m') },
    pups: { mean: Math.round(mean * 10) / 10, low: Math.max(1, Math.round(mean - 2.5)), high: Math.min(16, Math.round(mean + 2.5)) },
    coats: [...coats].map(([name, p]) => ({ name, p })).sort((a, b) => b.p - a.p),
  };
}

function advise(m: Rat, f: Rat, coi: number, doubleRex: number, mean: number, s: GameState): { possible: boolean; advice: string[] } {
  const bio = s.time.bio,
    dm = ageDays(m, bio),
    df = ageDays(f, bio),
    a: string[] = [];
  let possible = true;
  const no = (t: string) => {
    possible = false;
    a.push(t);
  };
  if (m.sex !== 'f' || f.sex !== 'm') no('A litter needs a female and a male.');
  if (m.neutered) no(`${m.name} is spayed.`);
  if (f.neutered) no(`${f.name} is neutered.`);
  if (m.pregnancy) no(`${m.name} is already expecting.`);
  if (dm < PUBERTY_F) no(`${m.name} is still a child.`);
  if (df < PUBERTY_M) no(`${f.name} is still a child.`);
  if ((possible && doeFertility(m.id, dm) < 0.02) || dm > menopauseDay(m.id)) no(`${m.name} is past having pups.`);
  if (possible && breedingStops(s)) no('The house is far too full. Does do not come into season in a crowd, so find homes first.');
  if (!possible) return { possible, advice: a };
  if (coi >= 0.12) a.push(`They are ${relatedness(coi)}. Expect fewer pups, and more of them ill later. Better not.`);
  else if (coi >= 0.05) a.push(`They share recent ancestors. Look for an outside partner if you can.`);
  if (dm < BREED_FROM_DAY) a.push(`${m.name} is too young to do this safely. Wait until she is four to six months old.`);
  if (df < BREED_FROM_DAY) a.push(`${f.name} is young. Waiting shows you what temper he passes on.`);
  if (dm > FIRST_LITTER_BY_DAY && m.lastLitter < m.born)
    a.push(`A first litter after about eight months is hard on a doe. ${m.name} is better left a pet.`);
  if (bio - m.lastLitter < 60 * 86400) a.push(`${m.name} had pups lately and needs two months to recover.`);
  if (m.illness || m.health < 0.75) a.push(`${m.name} should be in full health first.`);
  if (f.illness) a.push(`${f.name} should be well first.`);
  if (doubleRex > 0) a.push('Two rex parents give some double rex pups, who lose most of their coat and chill easily.');
  if (Math.min(m.personality.calm, f.personality.calm) < 0.25 || Math.min(m.trust, f.trust) < 0.3)
    a.push('Nervous parents tend to raise nervous pups.');
  if (crowding(s) + mean / 6 > 1) a.push(`Have homes ready: the cage will not hold about ${Math.round(clamp(mean, 1, 16))} more grown rats.`);
  if (!a.length) a.push('A sound match: grown, healthy and unrelated.');
  return { possible, advice: a };
}
