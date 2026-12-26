import { DAY, HOUR, type Bus, type GameState, type Rat, type RatId, type Rng, type Sex } from '../core/types';
import { say } from './alerts';
import { nestling } from './diary';
import { cross } from './genetics';
import { breedingStops, liveTogether } from './housing';
import {
  ageDays,
  BREED_FROM_DAY,
  buckFertility,
  clamp,
  doeFertility,
  drawLitter,
  gestation,
  meanLitter,
  menopauseDay,
  MONTH,
  PUBERTY_F,
  PUBERTY_M,
  receptive,
  WEANED_DAY,
} from './lifecycle';
import { freshName } from './names';
import { inNest, nestOf } from './nest';
import { litterCoi } from './pedigree';
import { bond, createRat, newId } from './rats';

/** Does a nursing mother still have pups at the teat? */
export function nursing(s: GameState, r: Rat): boolean {
  if (r.sex !== 'f' || s.time.bio - r.lastLitter > WEANED_DAY * DAY) return false;
  for (const id in s.rats) if (s.rats[id]!.motherId === r.id && ageDays(s.rats[id]!, s.time.bio) < WEANED_DAY) return true;
  return false;
}
export const canSire = (r: Rat, bio: number): boolean => r.sex === 'm' && !r.neutered && ageDays(r, bio) >= PUBERTY_M;
export const canConceive = (r: Rat, bio: number): boolean => {
  const d = ageDays(r, bio);
  return r.sex === 'f' && !r.neutered && !r.pregnancy && d >= PUBERTY_F && d < menopauseDay(r.id) && r.health > 0.3;
};
/** Is she in season right now? Also true for about a day after giving birth. Nursing pauses her cycle. */
export function inSeason(s: GameState, r: Rat): boolean {
  const bio = s.time.bio,
    since = bio - r.lastLitter;
  if (!canConceive(r, bio)) return false;
  if (since < 24 * HOUR) return since >= 8 * HOUR;
  return !nursing(s, r) && receptive(r, bio);
}

/**
 * Nature decides, out of sight: a doe in season sharing a home with a grown, intact buck will probably conceive over
 * that night. Does stop cycling when the cage is badly overfull, which also keeps a neglected colony from growing for ever.
 */
export function matingHour(s: GameState, rng: Rng, bus: Bus): void {
  const bio = s.time.bio;
  let bucks = false;
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (r.where === 'cage' && canSire(r, bio)) bucks = true;
  }
  if (!bucks) return;
  for (const id in s.rats) {
    const doe = s.rats[id]!;
    if (breedingStops(s) || doe.where !== 'cage' || !inSeason(s, doe) || rng() > 0.12 * doeFertility(id, ageDays(doe, bio))) continue;
    let mate: Rat | null = null,
      best = 0;
    for (const other in s.rats) {
      const b = s.rats[other]!;
      if (b.where !== 'cage' || !canSire(b, bio) || !liveTogether(s, doe, b)) continue;
      const w = buckFertility(ageDays(b, bio)) * (0.5 + 0.5 * b.health) * (0.4 + b.personality.bold) * rng();
      if (w > best) {
        best = w;
        mate = b;
      }
    }
    if (!mate || rng() > buckFertility(ageDays(mate, bio))) continue;
    conceive(s, doe, mate, rng);
    say(
      bus,
      'info',
      `${doe.name} and ${mate.name} have been very close tonight. There may be pups in about three weeks.${ageDays(doe, bio) < BREED_FROM_DAY ? ` ${doe.name} is very young for it, so see that she eats well and has quiet.` : ''}`,
      id,
    );
  }
}
export function conceive(s: GameState, doe: Rat, buck: Rat, rng: Rng): void {
  const bio = s.time.bio,
    coi = litterCoi(s, doe.id, buck.id),
    litter = drawLitter(meanLitter(doe, coi, bio), rng);
  doe.pregnancy = { fatherId: buck.id, sire: buck.genome, conceived: bio, due: gestation(litter, bio, rng), litter, coi };
}

const NUMBER = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
];

/**
 * The pups arrive in the nest: in two rows under her belly, each with its nose to the middle, so that nobody sees them come out of
 * nothing. (A mother who is elsewhere, while nobody looks, is put there with them.)
 */
export function giveBirth(s: GameState, mother: Rat, rng: Rng, bus: Bus): RatId[] {
  const p = mother.pregnancy!,
    bio = s.time.bio,
    ids: RatId[] = [],
    names: string[] = [];
  const nest = nestOf(s, mother);
  if (nest && !inNest(s, mother)) mother.pos = [nest.x, nest.y, nest.z];
  const [x, y, z] = mother.pos,
    fx = Math.sin(mother.yaw),
    fz = Math.cos(mother.yaw),
    rows = Math.ceil(p.litter / 2);
  for (let i = 0; i < p.litter; i++) {
    const id = newId(s, 'r'),
      sex: Sex = rng.chance(0.5) ? 'f' : 'm',
      name = freshName(s, sex, rng, names);
    names.push(name);
    const side = i % 2 ? 0.003 : -0.003,
      along = 0.025 - (0.065 * ((i >> 1) + 0.5)) / rows;
    const pup = (s.rats[id] = createRat(
      {
        id,
        name,
        sex,
        genome: cross(mother.genome, p.sire, rng),
        born: bio,
        source: 'bred',
        motherId: mother.id,
        fatherId: p.fatherId,
        coi: p.coi,
        // Pups of a mother at ease with people start out braver, and learn the rest from her.
        trust: 0.12 + 0.3 * mother.trust,
        health: clamp(0.98 - 0.4 * p.coi),
        pos: [x + fx * along + fz * side, y, z + fz * along - fx * side],
      },
      bio,
      rng,
    ));
    pup.yaw = mother.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    ids.push(id);
  }
  for (let i = 0; i < ids.length; i++) {
    const pup = s.rats[ids[i]!]!;
    bond(pup, mother, 0.8, bio);
    for (let j = 0; j < i; j++) bond(pup, s.rats[ids[j]!]!, 0.7, bio);
  }
  mother.pregnancy = null;
  mother.lastLitter = bio;
  bus.emit('born', { motherId: mother.id, ids });
  bus.emit('changed', { what: 'rats' });
  say(
    bus,
    'birth',
    `${mother.name} has given birth to ${NUMBER[ids.length] ?? ids.length} ${ids.length === 1 ? 'pup' : 'pups'}. Let her nest be for a few days.`,
    mother.id,
  );
  return ids;
}

// ─────────────────────────────── goodbyes
export type Cause = 'old age' | 'illness' | 'neglect';
/** Nobody younger than this dies of age: then it was illness that took the years. */
export const OLD = 20 * MONTH;

/** Where it fell asleep, as far as that is worth saying. */
function place(s: GameState, r: Rat): string {
  if (r.where !== 'cage') return r.where === 'hand' || r.where === 'shoulder' ? ' in your hands' : ' close to you';
  const bed = nestling(s, r.pos, r.where);
  return bed ? ` in the ${bed === 'hammock' ? bed : 'nest'}` : '';
}
/** How it ended and how long it was: two years are a full life for a rat, one is not. */
function goodbye(s: GameState, r: Rat, months: number, cause: Cause): string {
  const [She, her] = r.sex === 'f' ? ['She', 'her'] : ['He', 'his'];
  const she = She!.toLowerCase();
  if (cause === 'neglect') return `${r.name} grew too weak and died in ${her} sleep. ${She} needed more than ${she} got.`;
  if (cause === 'old age') {
    const slept = `${r.name} went to sleep${place(s, r)} and did not wake up, after ${span(months)}.`;
    if (months >= 32) return `${slept} Few rats see so many seasons.`;
    return `${slept} ${months >= 24 ? 'A full life for a rat.' : 'Not quite a long life, but a whole one.'}`;
  }
  const gone = `${r.name} was tired, and slipped away quietly${place(s, r)} after ${span(months)}.`;
  if (months >= 24) return `${gone} ${She} had been ill, and was old enough to have earned the rest.`;
  if (months >= 12) return `${gone} ${She} never quite got over being ill, and it was too soon.`;
  return `${gone} It was far too soon.`;
}

function memorialWords(s: GameState, r: Rat, cause: Cause): string {
  const [she, her] = r.sex === 'f' ? ['She', 'her'] : ['He', 'his'],
    p = r.personality,
    m = (s.time.bio - r.born) / MONTH;
  const lines: string[] = [];
  lines.push(goodbye(s, r, m, cause));
  const top = (Object.keys(p) as (keyof typeof p)[]).sort((a, b) => Math.abs(p[b] - 0.5) - Math.abs(p[a] - 0.5))[0]!,
    hi = p[top] >= 0.5;
  lines.push(
    {
      bold: hi ? `${she} was always the first to see what the noise was.` : `${she} took ${her} time with everyone, and it was worth the wait.`,
      curious: hi ? `No pocket, sleeve or box went unsearched.` : `${she} liked ${her} own corner and ${her} own ways.`,
      social: hi ? `${she} was never far from the middle of the pile.` : `${she} chose ${her} company with care.`,
      food: hi ? `${she} could hear a seed drop from two rooms away.` : `${she} took treats politely, and only the good ones.`,
      calm: hi ? `${she} made everyone around ${r.sex === 'f' ? 'her' : 'him'} slow down a little.` : `${she} did everything at a run.`,
    }[top],
  );
  const trick = Object.entries(r.skills)
    .filter(([, k]) => k!.level > 0.7)
    .map(([t]) => t);
  if (trick.length)
    lines.push(
      `${she} learned to ${trick.length > 1 ? `${trick.slice(0, -1).map(trickWord).join(', ')} and ${trickWord(trick[trick.length - 1]!)}` : trickWord(trick[0]!)}.`,
    );
  if (r.showWins) lines.push(`${she} won ${r.showWins === 1 ? 'a rosette' : `${r.showWins} rosettes`}.`);
  if (r.trust > 0.7) lines.push(`${she} trusted you completely.`);
  else if (r.trust > 0.4) lines.push(`${she} was glad when you came.`);
  return lines.join(' ');
}
export const trickWord = (t: string) =>
  ({ come: 'come when called', spin: 'spin', stand: 'stand up', fetch: 'fetch', jump: 'jump a gap', lever: 'press the lever', maze: 'run a maze' })[
    t
  ] ?? t;
function span(months: number): string {
  const y = Math.floor(months / 12),
    m = Math.floor(months - 12 * y);
  const part = (n: number, w: string) => `${NUMBER[n]} ${w}${n === 1 ? '' : 's'}`;
  return y && m ? `${part(y, 'year')} and ${part(m, 'month')}` : y ? part(y, 'year') : part(Math.max(1, m), 'month');
}

/** Move a rat out of the living records and into the pedigree. */
export function depart(s: GameState, r: Rat, how: 'died' | 'rehomed'): void {
  delete s.rats[r.id];
  s.gone[r.id] = {
    id: r.id,
    name: r.name,
    sex: r.sex,
    coat: r.coat,
    born: r.born,
    motherId: r.motherId,
    fatherId: r.fatherId,
    source: r.source,
    left: s.time.bio,
    how,
  };
  for (const id in s.rats) delete s.rats[id]!.bonds[r.id];
  const show = s.economy.shows;
  if (show.entered.includes(r.id)) show.entered = show.entered.filter(x => x !== r.id);
  for (const k in s.marks) if (k.split(':')[1] === r.id) delete s.marks[k];
}
export function die(s: GameState, r: Rat, cause: Cause, bus: Bus): void {
  const bio = s.time.bio,
    { id, name, sex, coat, born, motherId, fatherId, source } = r;
  s.memorials.push({
    rat: { id, name, sex, coat, born, motherId, fatherId, source },
    died: bio,
    cause,
    words: memorialWords(s, r, cause),
    photo: null,
  });
  depart(s, r, 'died');
  bus.emit('died', { id, cause });
  say(bus, 'death', cause === 'old age' ? `${name} died in ${sex === 'f' ? 'her' : 'his'} sleep of old age.` : `${name} has died.`, id);
  bus.emit('changed', { what: 'rats' });
  const left = Object.keys(s.rats);
  if (left.some(o => s.rats[o]!.motherId === id && ageDays(s.rats[o]!, bio) < WEANED_DAY))
    say(bus, 'care', `${name}'s pups are being fed by hand every few hours until they are weaned.`);
  if (left.length === 1) say(bus, 'social', `${s.rats[left[0]!]!.name} is alone now. Rats grieve, and need company.`, left[0]!);
}
