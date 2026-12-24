import { DAY, type GameState, type Genome, type Needs, type Rat, type RatId, type Rng, type Sex } from '../core/types';
import { coatOf } from './coat';
import { personalityOf } from './genetics';
import { adultWeightOf, clamp, frameWeight, lifespanOf, seniorThinning } from './lifecycle';

/** Far enough back that nothing counts it as recent, and still plain JSON. */
export const NEVER = -1e12;
export const newId = (s: GameState, prefix: string): string => `${prefix}${s.next++}`;

export const calmNeeds = (rng: Rng): Needs => ({
  hunger: rng.range(0.15, 0.4),
  thirst: rng.range(0.15, 0.35),
  sleep: rng.range(0.2, 0.45),
  warmth: rng.range(0.1, 0.25),
  safety: rng.range(0.2, 0.4),
  company: rng.range(0.1, 0.3),
  play: rng.range(0.25, 0.55),
  curiosity: rng.range(0.3, 0.6),
});

export interface NewRat {
  id: RatId;
  name: string;
  sex: Sex;
  genome: Genome;
  born: number;
  source: Rat['source'];
  motherId?: RatId | null;
  fatherId?: RatId | null;
  coi?: number;
  trust?: number;
  health?: number;
  condition?: number;
  pos?: [number, number, number];
}
/** A complete rat at `bio`, already grown to its age. */
export function createRat(o: NewRat, bio: number, rng: Rng): Rat {
  const coi = o.coi ?? 0,
    adultWeight = adultWeightOf(o.genome, o.sex, coi, rng),
    days = (bio - o.born) / DAY;
  const lifespan = lifespanOf(o.genome, o.sex, coi, rng);
  const at = (d: number) => frameWeight(o.sex, adultWeight, d) * seniorThinning((d * DAY) / lifespan) * (o.condition ?? 1);
  // The weight book starts with what the breeder or rescue wrote down.
  const weights: Rat['weights'] = [];
  for (let d = Math.max(0, days - 42); d < days - 3; d += 7)
    weights.push({ bio: Math.round(o.born + d * DAY), g: Math.round(at(d) * 1000 * rng.range(0.98, 1.02)) });
  weights.push({ bio: Math.round(bio), g: Math.round(at(days) * 1000) });
  return {
    id: o.id,
    name: o.name,
    sex: o.sex,
    genome: o.genome,
    coat: coatOf(o.genome, o.sex, o.id),
    born: o.born,
    lifespan,
    motherId: o.motherId ?? null,
    fatherId: o.fatherId ?? null,
    coi,
    personality: personalityOf(o.genome, o.sex, rng),
    weight: at(days),
    adultWeight,
    weights,
    needs: calmNeeds(rng),
    health: clamp(o.health ?? rng.range(0.92, 1)),
    illness: null,
    trust: clamp(o.trust ?? 0.1),
    // (One that comes to you tame has known hands elsewhere.)
    handled: o.source !== 'bred' && (o.trust ?? 0) > 0.3 ? 4 : 0,
    scares: 0,
    bonds: {},
    places: [],
    learn: null,
    skills: {},
    pregnancy: null,
    lastLitter: NEVER,
    neutered: false,
    where: 'cage',
    pos: o.pos ?? [0, 0, 0],
    yaw: rng.range(-Math.PI, Math.PI),
    source: o.source,
    acquired: bio,
    showWins: 0,
  };
}

export function bond(a: Rat, b: Rat, affinity: number, bio: number): void {
  // Weight and boldness decide who gives way; both sides remember the same outcome.
  const edge = clamp((a.weight - b.weight) * 1.5 + (a.personality.bold - b.personality.bold) * 0.5, -0.6, 0.6);
  const d = Math.round(edge * 1000) / 1000;
  a.bonds[b.id] = { affinity, dominance: d || 0, met: bio };
  b.bonds[a.id] = { affinity, dominance: -d || 0, met: bio };
}
