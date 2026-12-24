import { DAY, HOUR, type GameState, type Housing, type PlacedItem, type Rat } from '../core/types';
import { halfOf } from '../world/divide';
import { ageDays, SEPARATE_DAY } from './lifecycle';

/** Grown rats a cage suits (about 0.05 cubic metres each); pups count once they leave their mother at four weeks. */
export const CAGE_LIMIT: Record<Housing['cage'], number> = { standard: 6, tall: 12 };
export function residents(s: GameState): number {
  let n = 0;
  for (const id in s.rats) if (ageDays(s.rats[id]!, s.time.bio) >= 28) n++;
  return n;
}
/** Does stop coming into season once this many live here or are on the way, so a house left to itself never fills beyond one more litter. */
export const breedingStops = (s: GameState): boolean => {
  let n = 0;
  for (const id in s.rats) n += 1 + (s.rats[id]!.pregnancy?.litter ?? 0);
  return n >= 1.5 * CAGE_LIMIT[s.housing.cage];
};
/** 1 = just full. */
export const crowding = (s: GameState): number => residents(s) / CAGE_LIMIT[s.housing.cage];

/**
 * Which half of a divided cage a rat lives in: 0 females, neutered males and pups with their mother, 1 grown males.
 * Without the divider everybody shares one home.
 */
export function sideOf(s: GameState, r: Rat): 0 | 1 {
  return s.housing.divider && r.sex === 'm' && !r.neutered && ageDays(r, s.time.bio) >= SEPARATE_DAY - 7 ? 1 : 0;
}
export const liveTogether = (s: GameState, a: Rat, b: Rat): boolean => sideOf(s, a) === sideOf(s, b);

/** Days a cage-load of bedding would stay decent for a single rat in the standard cage. */
const BEDDING_DAYS: Record<Housing['bedding'], number> = { none: 9, paper: 24, hemp: 30, aspen: 20 };
/**
 * Loss of freshness over an hour. Comes to a change every ten days or so for a pair and about weekly for four, as the RSPCA
 * and most keepers advise (weekly to fortnightly). Rats keep a toilet corner that is picked over daily, so many soil less each.
 */
export function soiling(s: GameState): number {
  let load = 0;
  for (const id in s.rats) {
    const d = ageDays(s.rats[id]!, s.time.bio);
    load += d < 14 ? 0.05 : d < 35 ? 0.4 : 1;
  }
  return (load ** 0.7 / BEDDING_DAYS[s.housing.bedding]) * (s.housing.cage === 'tall' ? 0.62 : 1) * (HOUR / DAY);
}

/** The bowls and bottles one group of rats can get at. */
export interface Larder {
  bowls: PlacedItem[];
  bottles: PlacedItem[];
}
export interface Fittings extends Larder {
  /** What each side of the cage has, by `sideOf`. Without the divider both are the whole cage. */
  sides: readonly [Larder, Larder];
  wheel: boolean;
  chew: boolean;
  nest: boolean;
}
export function fittings(s: GameState): Fittings {
  const all: Larder = { bowls: [], bottles: [] };
  const split = s.housing.divider;
  const sides: [Larder, Larder] = split
    ? [
        { bowls: [], bottles: [] },
        { bowls: [], bottles: [] },
      ]
    : [all, all];
  const f: Fittings = { ...all, sides, wheel: false, chew: false, nest: false };
  for (const i of s.items) {
    if (i.zone !== 'cage') continue;
    if (i.kind === 'foodBowl' || i.kind === 'waterBottle') {
      const what = i.kind === 'foodBowl' ? 'bowls' : 'bottles';
      all[what].push(i);
      // Grown males have the smaller half.
      if (split) sides[halfOf(i.z) ? 0 : 1][what].push(i);
    } else if (i.kind === 'wheel') f.wheel = true;
    else if (i.kind === 'chewBlock') f.chew ||= i.wear < 1;
    else if (i.kind === 'nestBox' || i.kind === 'hammock') f.nest = true;
  }
  return f;
}
