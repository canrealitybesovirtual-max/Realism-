/** Plain-word formatting shared by every screen. Pure functions, no DOM. */
import {
  DAY,
  HOUR,
  type LifeStage,
  type NeedId,
  type Rat,
  type RatId,
  type Settings,
  type Sex,
  type Speed,
  type TrickId,
  type GameState,
} from '../core/types';

const MONTH = 30.44;

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** "Pip, Juniper and Moss" */
export function listWords(a: readonly string[]): string {
  if (a.length < 2) return a[0] ?? '';
  return `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
}

export function clock(bio: number): string {
  const m = Math.floor(bio / 60) % 1440,
    h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
/** The hour alone: "9 pm". */
export function hourWord(bio: number): string {
  const h = Math.floor(hourOf(bio));
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;
}
export const dayNumber = (bio: number) => Math.floor(bio / DAY) + 1;
export const hourOf = (bio: number) => (((bio / HOUR) % 24) + 24) % 24;

/** How long a span is, in the largest sensible unit. */
export function span(sec: number): string {
  const s = Math.max(0, sec),
    d = s / DAY;
  if (s < HOUR) return plural(Math.max(1, Math.round(s / 60)), 'minute');
  if (d < 1) return plural(Math.round(s / HOUR), 'hour');
  if (d < 21) return plural(Math.round(d), 'day');
  if (d < 70) return plural(Math.round(d / 7), 'week');
  const mo = Math.floor(d / MONTH);
  if (mo < 24) return plural(mo, 'month');
  const y = Math.floor(mo / 12),
    r = mo % 12;
  return r ? `${plural(y, 'year')} ${plural(r, 'month')}` : plural(y, 'year');
}
export const ago = (bio: number, now: number) => (now - bio < 90 ? 'just now' : `${span(now - bio)} ago`);
/** "in 3 days", "any moment" */
export const until = (bio: number, now: number) => (bio - now < 600 ? 'any moment' : `in ${span(bio - now)}`);

export const ageOf = (r: { born: number }, now: number) => span(now - r.born);
export const ageDays = (r: { born: number }, now: number) => (now - r.born) / DAY;
export const sexWord = (s: Sex) => (s === 'f' ? 'Female' : 'Male');
export const they = (s: Sex) => (s === 'f' ? 'she' : 'he');
export const their = (s: Sex) => (s === 'f' ? 'her' : 'his');
export const them = (s: Sex) => (s === 'f' ? 'her' : 'him');

export function grams(kg: number, units: Settings['units']): string {
  return units === 'metric' ? `${Math.round(kg * 1000)} g` : `${((kg * 1000) / 28.3495).toFixed(1)} oz`;
}

export const STAGE_WORD: Record<LifeStage, string> = {
  pup: 'Pup',
  juvenile: 'Young',
  adolescent: 'Adolescent',
  adult: 'Adult',
  senior: 'Elderly',
};

export const NEED_LABEL: Record<NeedId, string> = {
  hunger: 'Food',
  thirst: 'Water',
  sleep: 'Sleep',
  warmth: 'Warmth',
  safety: 'Safety',
  company: 'Company',
  play: 'Play',
  curiosity: 'Curiosity',
};
const NEED_WORDS: Record<NeedId, readonly [string, string, string, string]> = {
  hunger: ['Full', 'Peckish', 'Hungry', 'Very hungry'],
  thirst: ['Not thirsty', 'Could drink', 'Thirsty', 'Parched'],
  sleep: ['Rested', 'A little drowsy', 'Tired', 'Exhausted'],
  warmth: ['Warm', 'Cool', 'Cold', 'Very cold'],
  safety: ['At ease', 'Watchful', 'Uneasy', 'On edge'],
  company: ['Content', 'Seeking friends', 'Lonely', 'Withdrawn'],
  play: ['Played out', 'Playful', 'Restless', 'Bored'],
  curiosity: ['Satisfied', 'Interested', 'Wants to explore', 'Understimulated'],
};
export const needWord = (id: NeedId, v: number) => NEED_WORDS[id][v < 0.3 ? 0 : v < 0.55 ? 1 : v < 0.8 ? 2 : 3];

export const trustWord = (v: number) =>
  v < 0.12
    ? 'Hides from you'
    : v < 0.3
      ? 'Wary of you'
      : v < 0.5
        ? 'Getting used to you'
        : v < 0.7
          ? 'Comfortable with you'
          : v < 0.88
            ? 'Trusts you'
            : 'Seeks you out';
export const healthWord = (v: number) => (v > 0.85 ? 'In fine health' : v > 0.65 ? 'In fair health' : v > 0.4 ? 'Poorly' : 'Very unwell');
export const ILLNESS: Record<NonNullable<Rat['illness']>['kind'], string> = {
  respiratory: 'Respiratory infection',
  mites: 'Mites',
  'overgrown-teeth': 'Overgrown teeth',
  lump: 'A lump',
  injury: 'A wound',
};
/** An illness as it stands today. */
export const illnessNow = (ill: NonNullable<Rat['illness']>): string =>
  !ill.treated ? ILLNESS[ill.kind] : ill.kind === 'injury' ? 'A wound, healing' : `${ILLNESS[ill.kind]}, being treated`;

export const TRICK_LABEL: Record<TrickId, string> = {
  come: 'Come when called',
  spin: 'Spin',
  stand: 'Stand up',
  fetch: 'Fetch',
  jump: 'Jump a gap',
  lever: 'Press the lever',
  maze: 'Run a maze',
};
export const TRICK_SHORT: Record<TrickId, string> = {
  come: 'Come',
  spin: 'Spin',
  stand: 'Stand',
  fetch: 'Fetch',
  jump: 'Jump',
  lever: 'Lever',
  maze: 'Maze',
};
export const skillWord = (v: number) =>
  v < 0.15 ? 'Just starting' : v < 0.35 ? 'Guessing' : v < 0.6 ? 'Getting the idea' : v < 0.82 ? 'Mostly sure' : 'Knows it well';

export const SPEED_WORD: Record<Speed, string> = {
  0: 'Paused',
  1: 'Real time',
  10: 'Ten minutes a minute',
  60: 'An hour a minute',
  1440: 'A day a minute',
  10080: 'A week a minute',
};
/** The same on a small screen. */
export const SPEED_SHORT: Record<Speed, string> = {
  0: 'Paused',
  1: 'Real time',
  10: '10 min',
  60: '1 hour',
  1440: '1 day',
  10080: '1 week',
};
/** What each pace is good for. */
export const SPEED_NOTE: Record<Speed, string> = {
  0: 'Look as long as you like',
  1: 'Life size',
  10: 'An evening in half an hour',
  60: 'Round the clock in 24 minutes',
  1440: 'To see a litter grow up',
  10080: 'A year in under an hour',
};

/** Traits run 0..1 round 0.5; the words name both ends so a low score is a character, not a fault. */
export const TRAITS: readonly { id: keyof Rat['personality']; low: string; high: string }[] = [
  { id: 'bold', low: 'Shy', high: 'Bold' },
  { id: 'curious', low: 'Settled', high: 'Curious' },
  { id: 'social', low: 'Independent', high: 'Sociable' },
  { id: 'food', low: 'Picky', high: 'Food lover' },
  { id: 'calm', low: 'Lively', high: 'Calm' },
];
/** The two traits that stand out most: "Bold and food loving". */
export function temperament(p: Rat['personality']): string {
  const word = {
    bold: ['shy', 'bold'],
    curious: ['settled', 'curious'],
    social: ['independent', 'sociable'],
    food: ['picky with food', 'food loving'],
    calm: ['lively', 'calm'],
  } as const;
  const top = TRAITS.map(t => ({ id: t.id, d: p[t.id] - 0.5 })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  if (Math.abs(top[0]!.d) < 0.08) return 'Even tempered';
  const words = top
    .slice(0, 2)
    .filter(t => Math.abs(t.d) >= 0.08)
    .map(t => word[t.id][t.d > 0 ? 1 : 0]);
  return cap(words.join(' and '));
}

export const nameOf = (s: GameState, id: RatId | null) => (id && (s.rats[id]?.name ?? s.gone[id]?.name)) || 'Unknown';

export const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
export const signed = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
