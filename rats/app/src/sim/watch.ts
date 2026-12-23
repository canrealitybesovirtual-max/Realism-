import { DAY, type Bus, type GameState, type Rat } from '../core/types';
import { again, firstTime, nag, say, turn } from './alerts';
import { BEDDING_STOCK, BOTTLE_ML, BOWL_G } from './catalog';
import { supplies } from './feeding';
import { signOf, words } from './health';
import { crowding, residents, type Fittings } from './housing';
import { ageDays, idealWeight, lifeFraction, MONTH, ownWeight, SEPARATE_DAY, WEANED_DAY, WEEK } from './lifecycle';
import { slow, type Mode } from './mode';

/** Speaks up before something runs out. Each warning waits twice as long as the last before it is said again, in other words. */
export function watch(s: GameState, f: Fittings, foodDay: number, clock: number, bus: Bus, mode: Mode): void {
  if (mode.safe) return;
  larder(s, f, foodDay, bus, mode);
  if (clock === 18) enough(s, f, foodDay, bus);
  home(s, f, bus);
  if (clock % 6 !== 3) return;       // each rat is looked over four times a day
  for (const id in s.rats) { lookOver(s, s.rats[id]!, f, bus, mode); growingUp(s, s.rats[id]!, bus); }
  mixedSexes(s, bus, mode);
}

/** Food and water. On the daily round the cupboard is what counts; otherwise the bowl itself. */
function larder(s: GameState, f: Fittings, foodDay: number, bus: Bus, mode: Mode): void {
  const u = supplies(s, f, foodDay), stock = s.economy.stock['food'] ?? 0;
  if (u.foodDay <= 0) return;
  const days = (stock + u.bowls) / u.foodDay, empty = u.bowls < 1, dry = u.bottles < 1;
  if (mode.routine) {
    if (firstTime(s, 'food-low', days < 8 && !empty)) say(bus, 'care', `About ${daysOf(days)} of food left in the house. Time to order more.`);
    if (firstTime(s, 'food-last', days < 2 && !empty)) {
      say(bus, 'care', `The last of the food is in the bowl: ${daysOf(days)} at most.`);
      slow(s, bus, mode);
    }
  } else if (u.bowls < Math.min(0.75 * u.foodDay, 0.4 * BOWL_G * f.bowls.length) && !empty && again(s, 'bowl-low', 1.5 * DAY)) {
    say(bus, 'care', stock < u.foodDay ? 'The food bowl is nearly empty and so is the cupboard. Order pellets.' : 'The food bowl is nearly empty.');
  }
  if (nag(s, 'food-out', empty, DAY, 3 * DAY)) {
    say(bus, 'care', !f.bowls.length ? 'There is no food bowl in the cage.' : stock > 0 ? 'The food bowl is empty.' : 'The food bowl is empty and so is the cupboard. Order pellets.');
    slow(s, bus, mode);
  }
  const low = u.bottles < Math.min(0.75 * u.waterDay, 0.4 * BOTTLE_ML * f.bottles.length);
  if (low && !dry && !mode.routine && again(s, 'water-low', 1.5 * DAY)) say(bus, 'care', 'The water bottle is running low.');
  if (nag(s, 'water-out', dry, DAY / 2, 2 * DAY)) {
    say(bus, 'care', `${f.bottles.length ? 'The water bottle is empty.' : 'There is no water bottle in the cage.'} Rats cannot go long without water.`);
    slow(s, bus, mode);
  }
}

/** What a full round of bowls and bottles should last: a day at least. */
function enough(s: GameState, f: Fittings, foodDay: number, bus: Bus): void {
  const u = supplies(s, f, foodDay), n = residents(s);
  const thirsty = f.bottles.length > 0 && u.waterDay > BOTTLE_ML * f.bottles.length, hungry = f.bowls.length > 0 && u.foodDay > BOWL_G * f.bowls.length;
  if (!nag(s, 'fittings', thirsty || hungry, 14 * DAY)) return;
  const what = thirsty && hungry ? 'The bowl and the bottle do' : thirsty ? 'The water bottle does' : 'The food bowl does';
  say(bus, 'care', `${what} not last ${n} rats a day any more. Add another${thirsty && hungry ? ' of each' : ''}.`);
}

/** The cage itself. */
function home(s: GameState, f: Fittings, bus: Bus): void {
  const h = s.housing;
  let stale = false;
  for (const b of f.bowls) if (b.wear > 0.9 && b.amount > 5) stale = true;
  if (nag(s, 'food-stale', stale, 4 * DAY)) say(bus, 'care', 'The pellets in the bowl have gone stale. Refill it with fresh ones.');

  let n = nag(s, 'bedding', h.beddingClean < 0.25, 4 * DAY);
  if (n && h.bedding === 'none') say(bus, 'care', 'The cage tray is dirty and there is no bedding in it.');
  else if (n) {
    const none = h.bedding !== 'none' && (s.economy.stock[BEDDING_STOCK[h.bedding]] ?? 0) < 1 ? ' There is none left in the cupboard.' : '';
    say(bus, 'care', turn(n, [
      'The bedding is due for a change. Old bedding smells of ammonia, and that hurts lungs.',
      'The cage still needs fresh bedding. You can smell it from the door.',
      'The bedding is long overdue. Sneezing often starts this way.',
    ]) + none);
  }
  if (nag(s, 'chew', !f.chew, 30 * DAY, 60 * DAY))
    say(bus, 'care', 'There is nothing to gnaw in the cage. Teeth never stop growing, so hang or lay out a chew block.');
  if ((n = nag(s, 'crowded', crowding(s) > 1, 14 * DAY, 56 * DAY))) {
    const way = h.cage === 'standard' ? 'A second storey or a few good homes would help.' : 'Look for a few good homes.';
    say(bus, 'social', turn(n, [
      `${residents(s)} rats is more than this cage suits. ${way}`,
      `It is still a squeeze with ${residents(s)} in the cage, and squabbles come easily. ${way}`,
    ]));
  }
}

/** Why this rat goes short: nothing is there, or the others never let it have a turn. */
function cannotGet(r: Rat, thirsty: boolean, f: Fittings): string {
  const from = thirsty ? f.bottles : f.bowls;
  if (!from.some((i) => i.amount > 5)) return `${r.name} is ${thirsty ? 'badly thirsty' : 'very hungry'} and searching the cage.`;
  return thirsty
    ? `${r.name} cannot get a turn at the bottle and is badly thirsty. Hang another one well away from the first.`
    : `${r.name} is pushed away from the bowl and is very hungry. Put another one down well away from the first.`;
}

/** One rat: is it fed, well and in company? */
function lookOver(s: GameState, r: Rat, f: Fittings, bus: Bus, mode: Mode): void {
  const now = s.time.bio, id = r.id, d = ageDays(r, now), w = words(r);
  const thirsty = r.needs.thirst > 0.93, starving = r.needs.hunger > 0.93;
  if (nag(s, `starving:${id}`, d >= WEANED_DAY && (thirsty || starving), DAY, 4 * DAY))
    say(bus, 'care', cannotGet(r, thirsty, f), id);
  if (nag(s, `thin:${id}`, d > 30 && ownWeight(r, now) < 0.8 * idealWeight(r, now, true), 5 * DAY))
    say(bus, 'health', `${r.name} is getting thin. You can feel ${w.their} backbone.`, id);

  const weak = nag(s, `weak:${id}`, r.health < 0.35, 3 * DAY);
  if (weak) {
    say(bus, 'health', turn(weak, [
      `${r.name} is very weak, sits hunched and ${w.their} coat is rough. ${w.They} needs help today.`,
      `${r.name} is no better and hardly leaves the nest.${r.illness && !r.illness.treated ? ` The vet will see ${w.them} whatever is in your purse.` : ' Food, water and quiet matter most now.'}`,
      `Every day counts for ${r.name} now. With care it can still turn round.`,
    ]), id);
    if (weak < 3) slow(s, bus, mode);
  }
  const i = r.illness, long = !!i && !i.treated && i.severity > 0.2 && now - i.since > 8 * DAY;
  const ill = nag(s, `ill:${id}`, long, 14 * DAY, 28 * DAY);
  if (ill) say(bus, 'health', turn(ill, [
    `${signOf(r)} It is not clearing up by itself.`,
    `${r.name} has been unwell for ${Math.round((now - i!.since) / WEEK)} weeks. ${w.They} needs the vet.`,
  ]), id);

  if (firstTime(s, `old:${id}`, lifeFraction(r, now) > 0.93)) {
    say(bus, 'info', `${r.name} is ${Math.round((now - r.born) / MONTH)} months old and slowing down. ${w.They} sleeps a lot and is wobbly behind. Low, soft beds and your company help most.`, id);
  }
  const alone = nag(s, `alone:${id}`, r.needs.company > 0.85 && d > WEANED_DAY, 14 * DAY, 56 * DAY);
  if (alone) {
    say(bus, 'social', turn(alone, [
      `${r.name} is lonely. ${w.They} sits hunched and has stopped playing. Rats need other rats.`,
      `${r.name} is still on ${w.their} own. Another rat would warm, groom and talk to ${w.them} in ways we cannot.`,
    ]), id);
  }
  if (r.pregnancy && firstTime(s, `due:${id}`, r.pregnancy.due - now < 2 * DAY))
    say(bus, 'info', `${r.name} is carrying paper to the nest. The pups will come in a day or two.`, id);
  else if (!r.pregnancy) firstTime(s, `due:${id}`, false);
}

/** Milestones worth a word: eyes open, weaned, birthdays. */
function growingUp(s: GameState, r: Rat, bus: Bus): void {
  const now = s.time.bio, d = ageDays(r, now), year = Math.floor(d / 365);
  if (year > 0 && d - 365 * year < 1 && firstTime(s, `birthday${year}:${r.id}`, true)) {
    const w = words(r);
    say(bus, 'info', year === 1
      ? `${r.name} is one year old today, and in ${w.their} prime.`
      : year === 2 ? `${r.name} is two today. That is a fine age for a rat.` : `${r.name} is three today. Very few rats see that birthday.`, r.id);
  }
  if (r.source !== 'bred' || d < 14.5 || d >= WEANED_DAY + 2) return;
  const eyes = d < 16 && firstTime(s, `eyes:${r.motherId}`, true, 10 * DAY), weaned = d >= WEANED_DAY && firstTime(s, `weaned:${r.motherId}`, true, 10 * DAY);
  if (!eyes && !weaned) return;
  let boys = 0, girls = 0;
  for (const id in s.rats) { const o = s.rats[id]!; if (o.motherId === r.motherId && o.born === r.born) { if (o.sex === 'm') boys++; else girls++; } }
  const mother = r.motherId ? s.rats[r.motherId] : undefined, one = boys + girls === 1, whose = mother ? `${mother.name}'s` : 'The';
  if (eyes) say(bus, 'info', one
    ? `${whose} pup has opened ${words(r).their} eyes.`
    : `${whose} pups have opened their eyes. The world is suddenly very interesting.`, r.motherId);
  if (weaned) say(bus, 'info', `${whose} ${one ? 'pup is' : 'pups are'} weaned.${boys && girls ? ' Boys and girls must be apart by five weeks.' : ''}`, r.motherId);
}

/** Young of both sexes under one roof, about to be old enough. A grown pair kept together is a choice, and needs no reminder. */
function mixedSexes(s: GameState, bus: Bus, mode: Mode): void {
  let does = false, bucks = false, young = false;
  for (const id in s.rats) {
    const r = s.rats[id]!, d = ageDays(r, s.time.bio);
    if (r.neutered || d < SEPARATE_DAY - 5) continue;
    if (r.sex === 'f') does = true; else bucks = true;
    if (d < SEPARATE_DAY + 14) young = true;
  }
  const n = nag(s, 'mixed', does && bucks && young && !s.housing.divider, WEEK);
  if (!n) return;
  say(bus, 'social', turn(n, [
    'Young boys and girls are sharing a cage and can already breed. Fit the divider, or have the boys neutered.',
    'Boys and girls are still together. Brothers do not know their sisters, and there may be pups on the way already.',
  ]));
  if (n === 1) slow(s, bus, mode);
}
const daysOf = (d: number): string => (d < 1.5 ? 'a day' : `${Math.round(d)} days`);
