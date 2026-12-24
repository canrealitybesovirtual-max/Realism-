import { hash32 } from '../core/rng';
import { DAY, HOUR, type LifeStage, type Morph, type Pregnancy, type Rat, type RatId, type Rng, type Sex } from '../core/types';
import { breedingValue, copies, traitScore, type Trait } from './genetics';

export const MONTH = 30.44 * DAY,
  WEEK = 7 * DAY;

// Milestones in days after birth. Sources: Merck Veterinary Manual (Breeding and Reproduction in Rats), Laboratory Animal
// Medicine reference values (PMC7258799: hair coat 7-10 d, eyes 12-15 d, cycle 4-5 d, gestation 21-23 d, birth 4-6 g),
// ratbehavior.org/Stats (puberty 34-47 d, menopause 450-540 d).
export const FUR_DAY = 7,
  EYES_DAY = 14,
  SOLID_FOOD_DAY = 16,
  WEANED_DAY = 24;
/** Move the boys and girls apart by now: the earliest pairs can breed at about five weeks. */
export const SEPARATE_DAY = 35;
export const PUBERTY_F = 38,
  PUBERTY_M = 45;
/** Four months: the youngest a doe should be bred by choice. */
export const BREED_FROM_DAY = 120;
/** First litters after about eight months risk a pelvis that no longer widens. */
export const FIRST_LITTER_BY_DAY = 240;
export const CYCLE = 4.5 * DAY,
  RECEPTIVE = 12 * HOUR;

export const ageDays = (r: { born: number }, bio: number): number => (bio - r.born) / DAY;
/** Stable 0..1 number per rat and purpose. */
export const own = (id: RatId, salt: string): number => hash32(id + salt) / 4294967296;
export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** Smooth 0..1 ramp between a and b. */
export function ramp(x: number, a: number, b: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// ─────────────────────────────── growth
/**
 * Mean body weight (g) by age for an average doe (320 g grown) and buck (490 g). Birth 5-6 g, weaning 40-50 g (CCAC),
 * 42-84 d between the Long-Evans and Sprague-Dawley tables of the Animal Resources Centre, then slowing to about a year.
 */
const AGE = [0, 3, 7, 10, 14, 17, 21, 28, 35, 42, 49, 56, 70, 84, 112, 150, 200, 270, 365, 500];
const DOE = [5.8, 8.5, 15, 21, 29, 35, 44, 70, 100, 131, 156, 176, 208, 232, 262, 286, 302, 313, 320, 320];
const BUCK = [6.2, 9, 16, 22.5, 31, 37.5, 47, 78, 118, 164, 206, 244, 304, 348, 401, 438, 463, 480, 490, 490];
export const MEAN_G: Record<Sex, number> = { f: 320, m: 490 };

/** Monotone cubic (Fritsch-Carlson) samples of a curve, every quarter day up to 500 days. */
function sample(ys: readonly number[]): Float64Array {
  const n = AGE.length,
    d: number[] = [],
    m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1]! - ys[i]!) / (AGE[i + 1]! - AGE[i]!));
  for (let i = 0; i < n; i++) {
    const a = d[Math.max(0, i - 1)]!,
      b = d[Math.min(n - 2, i)]!;
    m.push(a <= 0 || b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  const out = new Float64Array(2001);
  for (let k = 0, i = 0; k <= 2000; k++) {
    const x = k / 4;
    while (i < n - 2 && x > AGE[i + 1]!) i++;
    const h = AGE[i + 1]! - AGE[i]!,
      t = (x - AGE[i]!) / h,
      u = 1 - t;
    out[k] = (1 + 2 * t) * u * u * ys[i]! + t * u * u * h * m[i]! + t * t * (3 - 2 * t) * ys[i + 1]! - t * t * u * h * m[i + 1]!;
  }
  return out;
}
const CURVE: Record<Sex, Float64Array> = { f: sample(DOE), m: sample(BUCK) };
function curve(sex: Sex, days: number): number {
  const c = CURVE[sex],
    x = clamp(days, 0, 500) * 4,
    i = Math.min(1999, x | 0);
  return c[i]! + (c[i + 1]! - c[i]!) * (x - i);
}

/** Lean, well-grown weight (kg) at an age: the frame the skeleton has reached. Never shrinks. */
export function frameWeight(sex: Sex, adultWeight: number, days: number): number {
  // Pups are born much the same size; the genes for size show as they grow.
  const genes = 1 + ((adultWeight * 1000) / MEAN_G[sex] - 1) * ramp(days, 4, 90);
  return (curve(sex, days) * genes) / 1000;
}
/** How far through its natural life, 0..1. */
export const lifeFraction = (r: Pick<Rat, 'born' | 'lifespan'>, bio: number): number => (bio - r.born) / r.lifespan;
/** Old rats lose muscle over the last quarter of life. */
export const seniorThinning = (life: number): number => 1 - 0.2 * ramp(life, 0.76, 1.02);

/** Weight (kg, without a litter) a rat holds with enough to eat: its frame, thinner when old, rounder for the greedy and the idle. */
export function idealWeight(r: Rat, bio: number, wheel: boolean): number {
  const d = ageDays(r, bio);
  const round = 1 + (0.14 * (r.personality.food - 0.5) + (wheel ? 0 : 0.05)) * ramp(d, 60, 200);
  return frameWeight(r.sex, r.adultWeight, d) * seniorThinning(lifeFraction(r, bio)) * round;
}

/** Grown weight (kg): sex, inherited size, upbringing, and a small loss to inbreeding. */
export function adultWeightOf(g: Rat['genome'], sex: Sex, coi: number, rng: Rng): number {
  const z = traitScore(g, 'size', rng),
    w = MEAN_G[sex] * Math.exp(0.115 * z) * (1 - 0.2 * coi);
  return Math.round(sex === 'f' ? clamp(w, 250, 430) : clamp(w, 350, 650)) / 1000;
}

/**
 * Natural length of life drawn at birth. Pet rats live two to three years; hardiness is partly inherited, does live a little
 * longer, and an inbreeding coefficient of 0.25 costs about three months.
 */
export function lifespanOf(g: Rat['genome'], sex: Sex, coi: number, rng: Rng): number {
  const months = 29.5 + (sex === 'f' ? 0.7 : -0.7) + 1.8 * breedingValue(g, 'hardy') + rng.gauss(0, 2.2) - 12 * coi;
  return Math.round(clamp(months, 21, 38) * MONTH);
}
/** Inherited toughness against illness, about 0.5..1.6 as a risk multiplier (1 average, higher = more often ill). */
export const frailty = (g: Rat['genome'], coi: number): number => Math.exp(-0.28 * breedingValue(g, 'hardy' as Trait) + 1.6 * coi);

// ─────────────────────────────── breeding biology
/** Weight (kg) of the pups, water and placentas. Almost all of it comes in the last week; about 9 g a pup at term. */
export function litterWeight(p: Pregnancy | null, bio: number): number {
  if (!p) return 0;
  return 0.009 * p.litter * ramp((bio - p.conceived) / (p.due - p.conceived), 0.42, 1) * labour(p, bio);
}
/** Her own weight (kg) without the litter. `rat.weight` is brought up to date on the hour, so that is the moment to compare. */
export const ownWeight = (r: Pick<Rat, 'weight' | 'pregnancy'>, bio: number): number => r.weight - litterWeight(r.pregnancy, onHour(bio));
const onHour = (bio: number): number => Math.floor(bio / HOUR) * HOUR;
/** The belly of a pregnancy: shows from about day 13-14. */
export function bellyOf(r: Pick<Rat, 'pregnancy' | 'lastLitter'>, bio: number): number {
  const after = POSTPARTUM * Math.exp(-Math.max(0, bio - r.lastLitter) / (20 * HOUR));
  const p = r.pregnancy;
  if (!p || bio < p.conceived) return after;
  const full = clamp(0.62 + 0.032 * p.litter, 0, 1),
    k = ramp((bio - p.conceived) / (p.due - p.conceived), 0.45, 0.97);
  const l = labour(p, bio);
  return Math.max(after, full * k * l + POSTPARTUM * (1 - l));
}
const POSTPARTUM = 0.32;
/** 1 until labour, falling to 0 as the pups arrive over the last three hours (15-30 minutes a pup). */
const labour = (p: Pregnancy, bio: number): number => 1 - ramp(bio, p.due - 3 * HOUR, p.due);

/** Oestrus comes every four to five days and lasts about half a night to a day; each doe keeps her own rhythm. */
export function receptive(r: Pick<Rat, 'id' | 'born'>, bio: number): boolean {
  const len = CYCLE * (0.93 + 0.14 * own(r.id, 'cycle')),
    x = (bio - r.born) / len + own(r.id, 'phase');
  return (x - Math.floor(x)) * len < RECEPTIVE;
}
/** Age (days) her cycles stop: 15 to 18 months. */
export const menopauseDay = (id: RatId): number => 455 + 90 * own(id, 'pause');
/** 0..1 chance factor for a doe of this age. Best from about three to nine months. */
export function doeFertility(id: RatId, days: number): number {
  return 0.35 * ramp(days, PUBERTY_F - 2, PUBERTY_F + 6) * (1 - ramp(days, 60, 95)) + ramp(days, 60, 95) * (1 - ramp(days, 280, menopauseDay(id)));
}
export const buckFertility = (days: number): number => ramp(days, PUBERTY_M - 3, 75) * (1 - 0.7 * ramp(days, 450, 800));

/** Mean pups for a mating: about ten at a doe's best, fewer when she is very young, ageing, thin or ill, and with inbreeding. */
export function meanLitter(mother: Pick<Rat, 'id' | 'born' | 'coi' | 'health'>, coi: number, bio: number): number {
  const d = ageDays(mother, bio),
    age = 0.62 + 0.38 * ramp(d, 60, 110);
  // Inbreeding depression: about 4-5 % fewer pups for each 5 % of inbreeding in the litter, and half that for the dam's own.
  return (
    10.4 * age * (1 - 0.6 * ramp(d, 270, menopauseDay(mother.id))) * (1 - 0.9 * coi) * (1 - 0.45 * mother.coi) * (0.6 + 0.4 * clamp(mother.health))
  );
}
export function drawLitter(mean: number, rng: Rng): number {
  return Math.round(clamp(rng.gauss(mean, 1.9), 1, 16));
}
/** 21 to 23 days, big litters a little sooner. Ends on the hour so the birth and the calendar agree. */
export function gestation(litter: number, conceived: number, rng: Rng): number {
  const len = clamp(22 - 0.06 * (litter - 9) + rng.gauss(0, 0.35), 21, 23) * DAY;
  return clamp(Math.round((conceived + len) / HOUR), Math.ceil((conceived + 21 * DAY) / HOUR), Math.floor((conceived + 23 * DAY) / HOUR)) * HOUR;
}

// ─────────────────────────────── the visible body
export function stageOf(r: Pick<Rat, 'born' | 'lifespan'>, bio: number): LifeStage {
  const d = ageDays(r, bio);
  if (lifeFraction(r, bio) > 0.76) return 'senior';
  return d < WEANED_DAY ? 'pup' : d < 42 ? 'juvenile' : d < BREED_FROM_DAY ? 'adolescent' : 'adult';
}

/** Body shape at a moment. Every number moves smoothly with age, weight and pregnancy. */
export function morphOf(r: Rat, bio: number): Morph {
  const d = Math.max(0, ageDays(r, bio)),
    life = lifeFraction(r, bio),
    old = ramp(life, 0.72, 1);
  const frame = frameWeight(r.sex, r.adultWeight, d);
  const sick = r.illness ? r.illness.severity : 0,
    belly = bellyOf(r, bio);
  const fat = clamp((ownWeight(r, bio) / frameWeight(r.sex, r.adultWeight, Math.max(0, ageDays(r, onHour(bio)))) - 1) * 4, -1, 1);
  const teen = ramp(d, 2, 32),
    youth = 1 - ramp(d, 35, 150);
  // A second Re gene: the first coat sheds at about four weeks and only thin patches grow back.
  const sparse = copies(r.genome.loci, 'Re', 'Re') === 2 ? 1 - 0.72 * ramp(d, 24, 37) + 0.14 * ramp(d, 45, 70) : 1;
  return {
    scale: Math.cbrt(frame / 0.3),
    head: 1 + 0.36 * (1 - ramp(d, 0, 45)) + 0.1 * (1 - ramp(d, 20, 110)),
    ears: 0.3 + 0.38 * ramp(d, 2, 15) + 0.32 * ramp(d, 10, 34),
    legs: 0.62 + 0.38 * ramp(d, 3, 48),
    tail: 0.42 + 0.58 * ramp(d, 2, 52),
    pup: 0.62 * (1 - ramp(d, 4, 34)) + 0.38 * (1 - ramp(d, 14, 85)),
    fat,
    belly,
    fur: (0.3 * ramp(d, 4, 9) + 0.7 * ramp(d, 7, 26)) * sparse * (1 - 0.16 * old),
    pink: 1 - ramp(d, 4, 11),
    grey: old,
    eyesOpen: ramp(d, EYES_DAY - 1 + own(r.id, 'eyes'), EYES_DAY + 1.2 + own(r.id, 'eyes')),
    coordination: clamp(
      (0.05 + 0.25 * ramp(d, 2, 13) + 0.7 * ramp(d, 11, 34)) * (1 - 0.42 * ramp(life, 0.78, 1.02)) * (1 - 0.25 * sick) * (1 - 0.12 * belly),
    ),
    energy: clamp(
      (0.12 + 0.88 * teen) *
        (0.72 + 0.28 * youth) *
        (1 - 0.5 * old) *
        (1 - 0.45 * sick) *
        (0.55 + 0.45 * clamp(r.health * 1.3)) *
        (1 - 0.3 * belly) *
        (1 - 0.12 * Math.max(0, fat)),
    ),
    stage: stageOf(r, bio),
  };
}
