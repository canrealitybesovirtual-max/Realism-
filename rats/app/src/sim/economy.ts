import { DAY, HOUR, TRICKS, type Bus, type GameState, type Rat, type Rng, type TxKind } from '../core/types';
import { say } from './alerts';
import { phenotype } from './genetics';
import { crowding } from './housing';
import { ageDays, clamp, frameWeight, ownWeight, ramp, WEEK } from './lifecycle';
import { newRequest, refreshListings } from './market';

export const ALLOWANCE = 20, MAX_LEDGER = 200, MAX_REQUESTS = 4, SHOW_EVERY = 28 * DAY;
export const SHOW_PRIZES = [30, 18, 10] as const, SHOW_FIELD = 8;
/** Paid once per rat and trick by the local club when a trick is reliable. */
export const BADGE_PAY = 9, BADGE_LEVEL = 0.75, BADGE_TRIALS = 15;

export function pay(s: GameState, bus: Bus, kind: TxKind, label: string, amount: number): void {
  const e = s.economy;
  e.money = Math.round((e.money + amount) * 100) / 100;
  e.ledger.push({ bio: s.time.bio, kind, label, amount });
  if (e.ledger.length > MAX_LEDGER) e.ledger.splice(0, e.ledger.length - MAX_LEDGER);
  bus.emit('changed', { what: 'economy' });
}
export const addReputation = (s: GameState, by: number): void => { s.economy.reputation = Math.round(clamp(s.economy.reputation + by) * 1000) / 1000; };

/** Everything with a date in the diary. Called on the hour. */
export function economyTick(s: GameState, rng: Rng, bus: Bus): void {
  const e = s.economy, now = s.time.bio;
  while (now >= e.nextAllowance) { e.nextAllowance += WEEK; pay(s, bus, 'allowance', 'Weekly allowance', ALLOWANCE); }
  if (now >= e.listingsUntil) { refreshListings(s, rng); bus.emit('changed', { what: 'economy' }); }
  if (Math.round(now / HOUR) % 24 === 9) daily(s, rng, bus);
  if (now >= e.shows.nextBio) runShow(s, rng, bus);
}

/** Is the player likely to be looking for homes: grown pups here, or more rats than the cage suits? */
function rehoming(s: GameState): boolean {
  if (crowding(s) > 1) return true;
  for (const id in s.rats) { const r = s.rats[id]!, d = ageDays(r, s.time.bio); if (r.source === 'bred' && d > 35 && d < 150) return true; }
  return false;
}

function daily(s: GameState, rng: Rng, bus: Bus): void {
  const e = s.economy, now = s.time.bio, had = e.requests.length;
  e.requests = e.requests.filter((r) => r.until > now);
  let changed = e.requests.length !== had;
  if (e.requests.length < MAX_REQUESTS && rng.chance(0.17)) {
    const r = newRequest(s, rng);
    if (r) { e.requests.push(r); changed = true; if (rehoming(s)) say(bus, 'info', `${r.home} asked about giving a rat a home. Read what they say before you answer.`); }
  }
  for (const id in s.rats) {
    const r = s.rats[id]!;
    for (const t of TRICKS) {
      const k = r.skills[t], key = `badge:${id}:${t}`;
      if (!k || k.level < BADGE_LEVEL || k.trials < BADGE_TRIALS || s.marks[key] !== undefined) continue;
      s.marks[key] = now;
      pay(s, bus, 'training', `Training club badge: ${r.name}, ${t}`, BADGE_PAY);
      say(bus, 'training', `The training club gave ${r.name} a badge for “${t}” and $${BADGE_PAY} toward treats.`, id);
    }
  }
  if (changed) bus.emit('changed', { what: 'economy' });
}

// ─────────────────────────────── shows
/** The three things a judge looks at, each 0..1. */
export interface Judging { condition: number; handling: number; type: number; total: number }
export function judge(r: Rat, bio: number): Judging {
  const fit = ownWeight(r, bio) / frameWeight(r.sex, r.adultWeight, ageDays(r, bio)) - 1;
  // Best a touch over lean; ribs or a wobble both lose marks.
  const condition = clamp(r.health * (1 - 5 * Math.max(0, Math.abs(fit - 0.03) - 0.05)) * (1 - 0.7 * (r.illness?.severity ?? 0)));
  const handling = clamp(0.15 + 0.7 * r.trust + 0.15 * r.personality.calm);
  const p = phenotype(r.genome.loci);
  const size = 1 - ramp(Math.abs(r.adultWeight * 1000 / (r.sex === 'f' ? 335 : 510) - 1), 0.05, 0.4);
  const type = clamp(0.32 + 0.4 * size + 0.28 * r.coat.seed - (p.rex === 2 ? 0.25 : 0) - 0.5 * r.coi);
  return { condition, handling, type, total: 0.4 * condition + 0.35 * handling + 0.25 * type };
}
/** Why a rat cannot be shown now, or null. */
export function showBar(r: Rat, bio: number): string | null {
  if (ageDays(r, bio) < 56) return `${r.name} is too young. Rats can be shown from eight weeks.`;
  if (r.pregnancy) return `${r.name} is expecting and should stay at home.`;
  if (r.illness) return `${r.name} is not well. Shows only take healthy rats.`;
  if (r.trust < 0.3) return `${r.name} does not trust hands enough yet. A strange judge would frighten ${r.sex === 'f' ? 'her' : 'him'}.`;
  return null;
}

const ORDINAL = ['First', 'Second', 'Third'] as const;
function runShow(s: GameState, rng: Rng, bus: Bus): void {
  const show = s.economy.shows, entered = show.entered;
  show.nextBio += SHOW_EVERY * Math.max(1, Math.ceil((s.time.bio - show.nextBio + 1) / SHOW_EVERY));
  show.entered = [];
  for (const id of entered) {
    const r = s.rats[id];
    if (!r || showBar(r, s.time.bio)) { if (r) say(bus, 'info', `${r.name} missed the show and stayed home to rest.`, id); continue; }
    const j = judge(r, s.time.bio), mine = j.total + rng.gauss(0, 0.03);
    let place = 0;
    for (let i = 1; i < SHOW_FIELD; i++) if (rng.gauss(0.68, 0.09) > mine) place++;
    const weak = j.condition <= j.handling && j.condition <= j.type ? 'condition' : j.handling <= j.type ? 'handling' : 'type';
    const praise = j.handling > 0.75 ? `sat calmly on the judge's hand` : j.condition > 0.85 ? 'had a coat that shone' : 'carried well';
    if (place < 3) {
      if (place === 0) r.showWins++;
      pay(s, bus, 'show', `${ORDINAL[place]} at the show: ${r.name}`, SHOW_PRIZES[place]!);
      addReputation(s, 0.05 - 0.012 * place);
      say(bus, 'money', `${ORDINAL[place]} place for ${r.name}, who ${praise}. Prize $${SHOW_PRIZES[place]}.`, id);
    } else {
      say(bus, 'info', `${r.name} came ${place + 1}th of ${SHOW_FIELD}. The judge wrote: “${{ condition: 'could be in better condition', handling: 'needs more gentle handling at home', type: 'a sound pet, plain for the ring' }[weak]}”.`, id);
    }
  }
  bus.emit('changed', { what: 'economy' });
}
