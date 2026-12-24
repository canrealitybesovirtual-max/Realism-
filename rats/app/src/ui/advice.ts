/** Keeper's advice, worked out from who really lives in the cage. Each line is one plain fact and what to do. */
import { DAY, type GameState, type Rat, type Sex } from '../core/types';
import { BOTTLE_ML } from '../sim/catalog';
import { CAGE_LIMIT, residents } from '../sim/housing';
import { BREED_FROM_DAY, SEPARATE_DAY } from '../sim/lifecycle';
import { ageDays, ageOf, listWords, plural, span, them } from './text';

/** `mix`: grown females and males would share one home. */
export interface Advice {
  mix?: true;
  tone: 'good' | 'warn' | 'plain';
  text: string;
}

const isIntact = (r: Rat, now: number, sex: Sex) => r.sex === sex && !r.neutered && ageDays(r, now) >= SEPARATE_DAY;
/** Females and males who could have pups with each other. */
export const mixed = (s: GameState): boolean => {
  const all = Object.values(s.rats);
  return (['f', 'm'] as const).every(sex => all.some(r => isIntact(r, s.time.bio, sex)));
};
export const cageLimit = (s: GameState) => CAGE_LIMIT[s.housing.cage];

/** Days a full bottle should last when somebody forgets, and grown rats' thirst (ml a day, about a tenth of their weight). */
const DRY = 2,
  THIRST = 32;
/** Many mouths at one bottle: it runs dry in a day or two, and a spout that jams leaves all of them without. Null when there is no worry. */
export function bottleAdvice(s: GameState, coming = 0): Advice | null {
  const many = residents(s) + coming,
    bottles = s.items.filter(i => i.kind === 'waterBottle' && i.zone === 'cage').length;
  if (bottles > 1 || many * THIRST * DRY < BOTTLE_ML) return null;
  const spare = (s.economy.stock.waterBottle ?? 0) >= 1;
  return {
    tone: 'plain',
    text:
      `${plural(many, 'rat')} drink one bottle dry in less than ${DRY} days, and a spout can jam. ` +
      (spare ? 'Hang the second one from your cupboard.' : 'A second bottle is good insurance.'),
  };
}

/** Females who can conceive already but are not ready to carry a litter: who, how young, and how long to wait. Empty when there are none. */
export function tooYoung(rats: readonly Rat[], now: number): string {
  const girls = rats.filter(r => isIntact(r, now, 'f') && ageDays(r, now) < BREED_FROM_DAY).sort((a, b) => b.born - a.born);
  if (!girls.length) return '';
  const [last] = girls,
    many = girls.length > 1,
    age = ageOf(last!, now),
    alike = girls.every(r => ageOf(r, now) === age);
  return (
    `${listWords(girls.map(r => r.name))} ${many ? 'are' : 'is'} only ${alike ? age : `${ageOf(girls[girls.length - 1]!, now)} or less`} old. ` +
    `${many ? 'They' : 'She'} could conceive already, but ${many ? 'are' : 'is'} too young to carry a litter safely: ` +
    `keep ${many ? 'them' : 'her'} apart from males for another ${span(last!.born + BREED_FROM_DAY * DAY - now)}, until ${many ? 'they are' : 'she is'} four months old.`
  );
}

/** What bringing `news` home would mean for the group. */
export function groupAdvice(s: GameState, news: readonly Rat[]): Advice[] {
  const now = s.time.bio,
    home = Object.values(s.rats),
    out: Advice[] = [],
    total = residents(s) + news.length,
    limit = cageLimit(s);
  if (total === 1)
    out.push({ tone: 'warn', text: 'Rats need company. A rat living alone becomes withdrawn, so plan for a second one soon.' });
  else if (home.length === 0)
    out.push({ tone: 'good', text: `${plural(news.length, 'rat')} coming together will keep each other company from the first night.` });
  if (total > limit)
    out.push({ tone: 'warn', text: `Your cage suits ${limit} rats and this would make ${total}. Add the second storey first.` });
  else if (total > 1 && home.length > 0) out.push({ tone: 'good', text: `There is room: this makes ${total} in a cage for ${limit}.` });
  const all = [...home, ...news],
    does = all.filter(r => isIntact(r, now, 'f')),
    bucks = all.filter(r => isIntact(r, now, 'm'));
  const newF = news.some(r => isIntact(r, now, 'f')),
    newM = news.some(r => isIntact(r, now, 'm'));
  if (does.length && bucks.length && (newF || newM)) {
    if (s.housing.divider) out.push({ tone: 'plain', text: 'Your cage divider will keep females and males apart.' });
    else {
      const other = (newF && !newM ? bucks : newM && !newF ? does : [...does, ...bucks])
        .filter(r => !news.includes(r))
        .slice(0, 3)
        .map(r => r.name);
      const withWhom = other.length ? `, and ${listWords(other)} would live with ${news.length > 1 ? 'them' : them(news[0]!.sex)}` : '';
      out.push({
        mix: true,
        tone: 'warn',
        text:
          `Females and males together will have pups within weeks${withWhom}. ` +
          (tooYoung(all, now) || 'Fit the divider or have the males neutered unless you want a litter.'),
      });
    }
  }
  const thirst = bottleAdvice(s, news.length);
  if (thirst) out.push(thirst);
  if (home.length > 0) out.push({ tone: 'plain', text: 'New rats hide at first. Give it a few quiet days before you reach in.' });
  return out;
}
