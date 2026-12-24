/** What is coming up, worked out from the save: used by the desktop, the breeding page and the idle screen. */
import { DAY, type AlertKind, type GameState, type Rat, type RatId } from '../core/types';
import { EYES_DAY, FUR_DAY, SEPARATE_DAY, WEANED_DAY } from '../sim/lifecycle';
import { ageDays, listWords, nameOf } from './text';

export interface Upcoming {
  bio: number;
  text: string;
  kind: AlertKind;
  ratId: RatId | null;
}

/** The steps of growing up: the name on the calendar, and how it is announced. */
export const MILESTONES: readonly { day: number; text: string; say(whose: string): string }[] = [
  { day: FUR_DAY, text: 'First fur', say: w => `${w} should have fur` },
  { day: EYES_DAY, text: 'Eyes open', say: w => `${w} should open their eyes` },
  { day: WEANED_DAY, text: 'Weaned', say: w => `${w} will be weaned` },
  { day: SEPARATE_DAY, text: 'Boys and girls apart', say: w => `Time to part ${w}, boys from girls` },
];

export interface Litter {
  key: string;
  motherId: RatId | null;
  fatherId: RatId | null;
  born: number;
  pups: Rat[];
}
/** Rats born here and still young, grouped by birth. */
export function littersOf(s: GameState, underDays = 42): Litter[] {
  const by = new Map<string, Litter>();
  for (const r of Object.values(s.rats)) {
    if (r.source !== 'bred' || ageDays(r, s.time.bio) > underDays) continue;
    const key = `${r.motherId}:${Math.round(r.born / DAY)}`;
    const l = by.get(key);
    if (l) l.pups.push(r);
    else by.set(key, { key, motherId: r.motherId, fatherId: r.fatherId, born: r.born, pups: [r] });
  }
  return [...by.values()].sort((a, b) => b.born - a.born);
}
export const litterMixed = (l: Litter) => l.pups.some(p => p.sex === 'f') && l.pups.some(p => p.sex === 'm' && !p.neutered);

export function upcoming(s: GameState): Upcoming[] {
  const now = s.time.bio,
    out: Upcoming[] = [];
  for (const r of Object.values(s.rats))
    if (r.pregnancy) out.push({ bio: r.pregnancy.due, text: `${r.name}'s litter is due`, kind: 'birth', ratId: r.id });
  for (const l of littersOf(s)) {
    const m = MILESTONES.find(k => l.born + k.day * DAY > now && (k.day !== SEPARATE_DAY || litterMixed(l)));
    if (!m) continue;
    const whose = l.motherId ? `${nameOf(s, l.motherId)}'s pups` : listWords(l.pups.slice(0, 3).map(p => p.name));
    const text = m.say(whose);
    out.push({ bio: l.born + m.day * DAY, text, kind: 'care', ratId: l.motherId });
  }
  const e = s.economy;
  if (e.shows.nextBio > now)
    out.push({
      bio: e.shows.nextBio,
      text: e.shows.entered.length ? `Show day for ${listWords(e.shows.entered.map(id => nameOf(s, id)))}` : 'The next rat show',
      kind: 'training',
      ratId: null,
    });
  if (e.visits.nextBio > now && Object.keys(s.rats).length)
    out.push({ bio: e.visits.nextBio, text: 'Ruth from the rescue comes by', kind: 'care', ratId: null });
  if (e.nextAllowance > now) out.push({ bio: e.nextAllowance, text: 'Allowance', kind: 'money', ratId: null });
  return out.sort((a, b) => a.bio - b.bio);
}
