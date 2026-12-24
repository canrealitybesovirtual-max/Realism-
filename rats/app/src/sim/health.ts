import { DAY, HOUR, type Bus, type GameState, type Rat, type Rng } from '../core/types';
import { say } from './alerts';
import type { Fittings } from './housing';
import { ageDays, clamp, frailty, lifeFraction, MONTH, own, ramp } from './lifecycle';

export type Illness = NonNullable<Rat['illness']>;
export type IllnessKind = Illness['kind'];

/**
 * How each illness runs: days to grow to its worst untreated, how bad that is, days to clear once treated (a mild case takes
 * about half as long as the worst), weight on health, and hours of life lost for every hour spent at its worst.
 */
const COURSE: Record<IllnessKind, { days: number; worst: number; cure: number; burden: number; toll: number }> = {
  respiratory: { days: 30, worst: 1, cure: 12, burden: 0.7, toll: 5 },
  mites: { days: 30, worst: 0.7, cure: 10, burden: 0.35, toll: 0 },
  'overgrown-teeth': { days: 28, worst: 0.85, cure: 3, burden: 0.55, toll: 0 },
  lump: { days: 100, worst: 1, cure: 10, burden: 0.5, toll: 2 },
  injury: { days: 1, worst: 0.4, cure: 9, burden: 0.3, toll: 0 },
};
/** An illness is over at this severity; it fades from its worst to here in `cure` days. */
const GONE = 0.015,
  FADE = Math.log(1 / GONE);
/** What a watchful keeper would notice first, and what it looks like once it is serious. */
const SIGNS: Record<IllnessKind, { early: (r: Rat, x: Words) => string; late: (r: Rat, x: Words) => string; well: (r: Rat, x: Words) => string }> = {
  respiratory: {
    early: (r, x) => `${r.name} is sneezing more than usual and has a little red staining at ${x.their} nose.`,
    late: (r, x) => `${r.name}'s breathing clicks and ${x.their} sides are working hard. ${x.They} needs the vet.`,
    well: r => `${r.name} is breathing quietly again.`,
  },
  mites: {
    early: (r, x) => `${r.name} keeps stopping to scratch. There are tiny scabs on ${x.their} shoulders.`,
    late: r => `${r.name} is scratching ${r.sex === 'f' ? 'herself' : 'himself'} raw. The vet can clear mites with a few drops.`,
    well: r => `${r.name} has stopped scratching and the fur is growing back.`,
  },
  'overgrown-teeth': {
    early: (r, x) => `${r.name} picks pellets up and drops them again. ${x.Their} front teeth look long.`,
    late: (r, x) => `${r.name} can hardly eat with teeth that long. ${x.They} is losing weight and needs the vet.`,
    well: r => `${r.name} is eating properly again.`,
  },
  lump: {
    early: (r, x) => `There is a small soft lump under ${r.name}'s skin. ${x.They} does not seem to mind it, but the vet should.`,
    late: (r, x) => `${r.name}'s lump has grown and gets in ${x.their} way. It can still be taken off.`,
    well: r => `${r.name}'s stitches are out and all is well.`,
  },
  injury: {
    early: r => `${r.name} has a sore spot and is taking it easy.`,
    late: r => `${r.name} is limping.`,
    well: r => `${r.name} is moving freely again.`,
  },
};
interface Words {
  they: string;
  They: string;
  them: string;
  their: string;
  Their: string;
}
const F: Words = { they: 'she', They: 'She', them: 'her', their: 'her', Their: 'Her' },
  M: Words = { they: 'he', They: 'He', them: 'him', their: 'his', Their: 'His' };
export const words = (r: { sex: Rat['sex'] }): Words => (r.sex === 'f' ? F : M);
/** What can be seen of an illness now. */
export const signOf = (r: Rat): string | null =>
  r.illness ? SIGNS[r.illness.kind][r.illness.severity < SERIOUS ? 'early' : 'late'](r, words(r)) : null;

export const NOTICE = 0.12,
  SERIOUS = 0.55;

export function fallIll(r: Rat, kind: IllnessKind, bio: number, severity = 0.01): void {
  if (!r.illness) r.illness = { kind, since: bio, severity, treated: false };
}

/** About a third to a half of sniffles pass by themselves in a well-kept rat. Fixed when it starts. */
const passes = (r: Rat, i: Illness): boolean =>
  i.kind === 'injury' || (i.kind === 'respiratory' && r.health > 0.6 && own(r.id, `mild${i.since}`) < 0.42 / frailty(r.genome, r.coi));

/** One hour of an illness. */
export function illnessHour(r: Rat, bio: number, bus: Bus): void {
  const i = r.illness;
  if (!i) return;
  const c = COURSE[i.kind],
    was = i.severity;
  if (i.treated || (passes(r, i) && (i.kind === 'injury' || bio - i.since > 7 * DAY))) i.severity = was * Math.exp((-FADE * HOUR) / (c.cure * DAY));
  else i.severity = Math.min(c.worst, was + (c.worst * HOUR) / (c.days * DAY));
  if (i.severity <= GONE && i.severity < was) {
    r.illness = null;
    if (i.treated || was >= NOTICE || bio - i.since > 7 * DAY) say(bus, 'health', SIGNS[i.kind].well(r, words(r)), r.id);
    return;
  }
  if (i.treated) return;
  if (was < NOTICE && i.severity >= NOTICE) say(bus, 'health', SIGNS[i.kind].early(r, words(r)), r.id);
  else if (was < SERIOUS && i.severity >= SERIOUS) say(bus, 'health', SIGNS[i.kind].late(r, words(r)), r.id);
  // Left alone at its worst, a serious illness shortens a life rather than ending it at once.
  if (i.severity > 0.8) r.lifespan -= c.toll * HOUR;
}
export const burden = (i: Rat['illness']): number => (i ? COURSE[i.kind].burden * i.severity : 0);

/**
 * Daily chance of something starting. Most pet rats carry Mycoplasma pulmonis; ammonia, crowding, age and inbreeding let it
 * flare (RSPCA, RVC). Mammary lumps are common in unspayed does past a year and rare after an early spay (JAVMA 2016;249:1170).
 * Teeth only overgrow when there is nothing to gnaw.
 */
export function dailyRisk(s: GameState, r: Rat, f: Fittings, crowd: number, rng: Rng): IllnessKind | null {
  const bio = s.time.bio,
    d = ageDays(r, bio),
    life = lifeFraction(r, bio),
    frail = frailty(r.genome, r.coi);
  const dirty = 1 + 4 * (1 - ramp(s.housing.beddingClean, 0.05, 0.35)),
    packed = 1 + 1.5 * ramp(crowd, 1, 1.8),
    weak = 1 + 2 * (1 - clamp(r.health));
  let x = rng();
  if (d < 21) return null;
  if ((x -= 0.0009 * frail * dirty * packed * weak * (1 + 1.6 * ramp(life, 0.5, 1))) < 0) return 'respiratory';
  if ((x -= 0.0003 * frail * weak * (dirty > 2 ? 2 : 1) * (d < 120 ? 1.6 : 1)) < 0) return 'mites';
  if ((x -= f.chew ? 0.00004 : 0.004 * ramp(d, 40, 90)) < 0) return 'overgrown-teeth';
  const months = (bio - r.born) / MONTH,
    lump = r.sex === 'm' ? 0.08 : r.neutered ? 0.08 : 1;
  if ((x -= 0.0021 * lump * ramp(months, 11, 22) * (0.7 + 0.3 * frail)) < 0) return 'lump';
  return null;
}
/** Mites walk from rat to rat. */
export function catchMites(s: GameState, rng: Rng): void {
  let carriers = 0;
  for (const id in s.rats) {
    const i = s.rats[id]!.illness;
    if (i?.kind === 'mites' && !i.treated && i.severity > 0.2) carriers++;
  }
  if (!carriers) return;
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (!r.illness && rng.chance(0.03 * carriers)) fallIll(r, 'mites', s.time.bio);
  }
}
