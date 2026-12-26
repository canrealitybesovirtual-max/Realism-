import { DAY, HOUR, TRICKS, type Bus, type GameState, type HomeRequest, type Rat, type Rng, type TxKind } from '../core/types';
import { again, say } from './alerts';
import { phenotype } from './genetics';
import { CAGE_LIMIT, crowding, residents } from './housing';
import { ageDays, clamp, frameWeight, ownWeight, ramp, WEEK } from './lifecycle';
import { post } from './letters';
import { dailyListings, newRequest, refreshListings } from './market';
import type { Mode } from './mode';

export const ALLOWANCE = 10,
  MAX_LEDGER = 200,
  MAX_REQUESTS = 4,
  SHOW_EVERY = 28 * DAY;
export const SHOW_PRIZES = [20, 12, 7] as const,
  SHOW_FIELD = 12;
/** Paid once per rat and trick by the local club when a trick is reliable. */
export const BADGE_PAY = 7,
  BADGE_LEVEL = 0.75,
  BADGE_TRIALS = 15;

export function pay(s: GameState, bus: Bus, kind: TxKind, label: string, amount: number): void {
  const e = s.economy;
  e.money = Math.round((e.money + amount) * 100) / 100;
  e.ledger.push({ bio: s.time.bio, kind, label, amount });
  if (e.ledger.length > MAX_LEDGER) e.ledger.splice(0, e.ledger.length - MAX_LEDGER);
  bus.emit('changed', { what: 'economy' });
}
export const addReputation = (s: GameState, by: number): void => {
  s.economy.reputation = Math.round(clamp(s.economy.reputation + by) * 1000) / 1000;
};

/** Everything with a date in the diary. Called on the hour. */
export function economyTick(s: GameState, rng: Rng, bus: Bus, mode: Mode): void {
  const e = s.economy,
    now = s.time.bio;
  while (now >= e.nextAllowance) {
    e.nextAllowance += WEEK;
    pay(s, bus, 'allowance', 'Weekly allowance', ALLOWANCE);
  }
  if (now >= e.listingsUntil) {
    refreshListings(s, rng);
    bus.emit('changed', { what: 'economy' });
  }
  const clock = Math.round(now / HOUR) % 24;
  if (clock === 9) daily(s, rng, bus);
  if (mode.safe) {
    // The club waits for whoever is entered; news and invitations keep until somebody is home to read them.
    if (now >= e.shows.nextBio && !e.shows.entered.length) runShow(s, rng, bus);
    return;
  }
  if (clock === 10) post(s, rng, bus);
  if (clock === 18) invitation(s, bus);
  if (now >= e.shows.nextBio) runShow(s, rng, bus);
}

/** Is the player likely to be looking for homes: pups growing up here, or more rats than the cage suits? */
function rehoming(s: GameState): boolean {
  if (crowding(s) > 1) return true;
  for (const id in s.rats) {
    const r = s.rats[id]!,
      d = ageDays(r, s.time.bio);
    if (r.source === 'bred' && d > 28 && d < 150) return true;
  }
  return false;
}

function daily(s: GameState, rng: Rng, bus: Bus): void {
  const e = s.economy,
    now = s.time.bio,
    had = e.requests.length,
    placing = rehoming(s);
  e.requests = e.requests.filter(r => r.until > now);
  let changed = e.requests.length !== had;
  // Word gets round when there are young rats to place.
  if (e.requests.length < MAX_REQUESTS && rng.chance(placing ? 0.3 : 0.15)) {
    const r = newRequest(s, rng);
    if (r) {
      e.requests.push(r);
      changed = true;
      if (placing) say(bus, 'info', `${r.home} would like ${wish(r)}. Read what they say before you answer.`);
    }
  }
  const known = new Set(e.listings.map(l => l.id));
  if (dailyListings(s, rng)) {
    changed = true;
    newPair(s, known, bus);
  }
  badges(s, bus);
  if (changed) bus.emit('changed', { what: 'economy' });
}
/** Two who belong together have come to a rescue, and there would be room for them here. */
function newPair(s: GameState, known: ReadonlySet<string>, bus: Bus): void {
  const { listings } = s.economy;
  const a = listings.find(l => l.from === 'rescue' && l.bondedWith && !known.has(l.id));
  const b = a && listings.find(l => l.id === a.bondedWith);
  if (!a || !b || residents(s) + 2 > CAGE_LIMIT[s.housing.cage] || !again(s, 'new-pair', 28 * DAY)) return;
  say(
    bus,
    'info',
    `Two ${a.rat.sex === 'f' ? 'sisters' : 'brothers'}, ${a.rat.name} and ${b.rat.name}, have come to ${a.seller} and hope for a home together.`,
  );
}
function wish(r: HomeRequest): string {
  const w = r.wants,
    rat = w.sex === 'f' ? 'a female' : w.sex === 'm' ? 'a male' : 'a rat';
  if (w.pairs) return 'two friends who can stay together';
  return w.trick ? `${rat} who knows “${w.trick}”` : w.maxAgeDays < 160 ? `${rat}, still young` : rat;
}

/** One badge per rat and trick. Several earned on one day are handed over together. */
function badges(s: GameState, bus: Bus): void {
  for (const t of TRICKS) {
    let names: string[] | null = null,
      last = '';
    for (const id in s.rats) {
      const r = s.rats[id]!,
        k = r.skills[t];
      if (!k || k.level < BADGE_LEVEL || k.trials < BADGE_TRIALS || s.marks[`badge:${id}:${t}`] !== undefined) continue;
      s.marks[`badge:${id}:${t}`] = s.time.bio;
      pay(s, bus, 'training', `Training club badge: ${r.name}, ${t}`, BADGE_PAY);
      (names ??= []).push(r.name);
      last = id;
    }
    if (!names) continue;
    const n = names.length,
      all = n > 1 ? `${names.slice(0, -1).join(', ')} and ${names[n - 1]}` : names[0]!;
    say(
      bus,
      'training',
      `The training club gave ${all} ${n > 1 ? 'badges' : 'a badge'} for “${t}” and $${BADGE_PAY * n} toward treats.`,
      n > 1 ? null : last,
    );
  }
}

// ─────────────────────────────── shows
/** The three things a judge looks at, each 0..1. */
export interface Judging {
  condition: number;
  handling: number;
  type: number;
  total: number;
}
export function judge(r: Rat, bio: number): Judging {
  const fit = ownWeight(r, bio) / frameWeight(r.sex, r.adultWeight, ageDays(r, bio)) - 1;
  // Best a touch over lean; ribs or a wobble both lose marks.
  const condition = clamp(r.health * (1 - 5 * Math.max(0, Math.abs(fit - 0.03) - 0.05)) * (1 - 0.7 * (r.illness?.severity ?? 0)));
  const handling = clamp(0.15 + 0.7 * r.trust + 0.15 * r.personality.calm);
  const p = phenotype(r.genome.loci);
  const size = 1 - ramp(Math.abs((r.adultWeight * 1000) / (r.sex === 'f' ? 335 : 510) - 1), 0.05, 0.4);
  const type = clamp(0.32 + 0.4 * size + 0.28 * r.coat.seed - (p.rex === 2 ? 0.25 : 0) - 0.5 * r.coi);
  return { condition, handling, type, total: 0.4 * condition + 0.35 * handling + 0.25 * type };
}
/** Why a rat cannot be shown now, or null. */
export function showBar(r: Rat, bio: number): string | null {
  if (ageDays(r, bio) < 56) return `${r.name} is too young. Rats can be shown from eight weeks.`;
  if (r.pregnancy) return `${r.name} is expecting and should stay at home.`;
  if (r.illness) return `${r.name} is not well. Shows only take healthy rats.`;
  if (r.trust < 0.3 || r.handled < 2)
    return `${r.name} does not trust hands enough yet. A strange judge would frighten ${r.sex === 'f' ? 'her' : 'him'}.`;
  return null;
}

/** Three days before a show, for those who have somebody to bring and have not said so yet. */
function invitation(s: GameState, bus: Bus): void {
  const show = s.economy.shows;
  const now = s.time.bio;
  const near = show.nextBio - now < 3 * DAY;
  if (!near || show.entered.length || s.marks['invited'] === show.nextBio) return;
  s.marks['invited'] = show.nextBio;
  let best: Rat | null = null;
  let shy: Rat | null = null;
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (!showBar(r, now)) best = !best || judge(r, now).total > judge(best, now).total ? r : best;
    else if (!showBar({ ...r, trust: 1, handled: 9 }, now)) shy = !shy || r.trust > shy.trust ? r : shy;
  }
  // Whoever lets two invitations pass gets one only now and then.
  const unanswered = (s.marks['unanswered'] = (s.marks['unanswered'] ?? 0) + 1);
  if (unanswered > 2 && unanswered % 4) return;
  const said = 'The rat club holds its friendly show in the village hall in three days.';
  if (best) say(bus, 'info', `${said} ${best.name} is ready to be shown, if you like. Enter on the laptop, under Homes and shows.`, best.id);
  else if (shy && again(s, 'shy', 80 * DAY))
    say(bus, 'info', `${said} ${shy.name} does not trust hands enough yet to go, but there is one every four weeks.`, shy.id);
}

type Side = keyof Omit<Judging, 'total'>;
const SIDES: readonly Side[] = ['condition', 'handling', 'type'];
/** What a judge says about the strongest and the weakest side of a rat. */
const PRAISE: Record<Side, readonly string[]> = {
  condition: ['had a coat that shone', 'was in lovely firm condition', 'had the brightest eyes in the row'],
  handling: ['sat calmly on the judge\u2019s hand', 'walked up the judge\u2019s arm to say hello', 'yawned through the whole thing'],
  type: ['has a long, well-made body', 'carries a fine head', 'was the best marked in the row'],
};
const CRITIQUE: Record<Side, readonly string[]> = {
  condition: ['Could be in better condition.', 'A little out of shape today.', 'Feed well and come back.'],
  handling: ['Needs more gentle handling at home.', 'Tense in the hand. Lovely when settled, I am sure.', 'Shy of strangers still.'],
  type: [
    'A sound pet, plain for the ring.',
    'Honest and healthy, but others were better built.',
    'Good company. Not quite a show body.',
    'Stands well, a little light in bone.',
    'A kind eye and ordinary markings.',
  ],
};
const ORDINAL = ['First', 'Second', 'Third'] as const;
/** Marks of the usual rivals. The club puts a winner among stronger company the next time. */
const RIVAL = 0.785,
  RIVAL_PER_WIN = 0.015,
  RIVAL_SD = 0.05,
  LUCK = 0.035;

function runShow(s: GameState, rng: Rng, bus: Bus): void {
  const show = s.economy.shows,
    mine: { r: Rat; j: Judging; mark: number }[] = [];
  let wins = 0;
  for (const id of show.entered) {
    const r = s.rats[id];
    if (!r) continue;
    if (showBar(r, s.time.bio)) {
      say(bus, 'info', `${r.name} missed the show and stayed home to rest.`, id);
      continue;
    }
    const j = judge(r, s.time.bio);
    mine.push({ r, j, mark: j.total + rng.gauss(0, LUCK) });
    wins = Math.max(wins, r.showWins);
  }
  show.nextBio += SHOW_EVERY * Math.max(1, Math.ceil((s.time.bio - show.nextBio + 1) / SHOW_EVERY));
  show.entered = [];
  if (mine.length) {
    bus.emit('show', { ids: mine.map(m => m.r.id) });
    judgeRow(s, mine, wins, rng, bus);
  }
  bus.emit('changed', { what: 'economy' });
}

/** Everybody stands in one row, yours beside the rivals, so there is only ever one winner. */
function judgeRow(s: GameState, mine: { r: Rat; j: Judging; mark: number }[], wins: number, rng: Rng, bus: Bus): void {
  const row = mine.map(m => m.mark),
    placed: string[] = [];
  while (row.length < SHOW_FIELD) row.push(rng.gauss(RIVAL + RIVAL_PER_WIN * Math.min(5, wins), RIVAL_SD));
  mine.sort((a, b) => b.mark - a.mark);
  let prize = 0;
  for (const { r, j, mark } of mine) {
    let place = 0;
    for (const m of row) if (m > mark) place++;
    const sides = [...SIDES].sort((a, b) => j[b] - j[a]);
    if (place >= SHOW_PRIZES.length) {
      say(bus, 'info', `${r.name} came ${place + 1}th of ${SHOW_FIELD}. The judge wrote: “${rng.pick(CRITIQUE[sides[2]!])}”`, r.id);
      continue;
    }
    if (place === 0) r.showWins++;
    prize += SHOW_PRIZES[place]!;
    pay(s, bus, 'show', `${ORDINAL[place]} at the show: ${r.name}`, SHOW_PRIZES[place]!);
    addReputation(s, 0.05 - 0.012 * place);
    placed.push(`${ORDINAL[place]} place for ${r.name}, who ${rng.pick(PRAISE[sides[0]!])}.`);
  }
  if (placed.length) say(bus, 'money', `${placed.join(' ')} Prize money: $${prize}.`, placed.length > 1 ? null : mine[0]!.r.id);
}
