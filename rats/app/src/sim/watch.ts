import { DAY, HOUR, type Bus, type GameState, type Rat, type Where } from '../core/types';
import { again, firstTime, nag, say, together, turn } from './alerts';
import { BEDDING_STOCK, BOTTLE_ML, BOWL_G } from './catalog';
import { OLD } from './family';
import type { Table } from './feeding';
import { NOTICE, signOf, words } from './health';
import { crowding, residents, type Fittings } from './housing';
import { ageDays, idealWeight, lifeFraction, MONTH, ownWeight, SEPARATE_DAY, WEANED_DAY, WEEK } from './lifecycle';
import { slow, type Mode } from './mode';
import { called } from './nest';

/** Speaks up before something runs out. Each warning waits twice as long as the last before it is said again, in other words. */
export function watch(s: GameState, f: Fittings, at: readonly Table[], clock: number, bus: Bus, mode: Mode): void {
  if (mode.safe) return;
  larder(s, at, bus, mode);
  if (clock === 18) for (const t of at) enough(s, t, bus);
  home(s, f, bus);
  for (const id in s.rats) lastEvening(s, s.rats[id]!, bus, mode);
  if (clock % 6 !== 3) return; // each rat is looked over four times a day
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (r.where === 'cage') hungry(s, r, at, bus);
    else left(s, r, bus);
    lookOver(s, r, bus, mode);
    growingUp(s, r, bus);
  }
  mixedSexes(s, bus, mode);
}

/** " on Harvey's side" behind a divider, nothing in an undivided cage. */
export function place(s: GameState, t: Table): string {
  if (!s.housing.divider) return '';
  if (t.rats.length === 1) return ` on ${t.rats[0]!.name}'s side`;
  return t.side ? " on the males' side" : t.rats.every(r => r.sex === 'f') ? " on the females' side" : ' on the larger side';
}

/** Food and water. On the daily round the cupboard is what counts; otherwise the bowl itself. */
function larder(s: GameState, at: readonly Table[], bus: Bus, mode: Mode): void {
  const stock = s.economy.stock['food'] ?? 0;
  if (mode.routine) {
    let days = 0;
    let need = 0;
    for (const t of at) {
      days += t.bowls;
      need += t.foodDay;
    }
    days = need > 0 ? (days + stock) / need : 99;
    const some = at.some(t => t.bowls >= 1);
    if (firstTime(s, 'food-low', days < 8 && some)) say(bus, 'care', `About ${daysOf(days)} of food left in the house. Time to order more.`);
    if (firstTime(s, 'food-last', days < 2 && some)) {
      say(bus, 'care', `The last of the food is in the bowl: ${daysOf(days)} at most.`);
      slow(s, bus, mode);
    }
  }
  for (const side of [0, 1] as const) {
    const key = side ? ':males' : '';
    table(s, at.find(t => t.side === side) ?? null, key, stock, bus, mode);
  }
}

/** One bowl and one bottle: running low, empty, or not there at all. */
function table(s: GameState, t: Table | null, key: string, stock: number, bus: Bus, mode: Mode): void {
  const empty = !!t && t.bowls < 1;
  const dry = !!t && t.bottles < 1;
  const there = t ? place(s, t) : '';
  if (
    t &&
    !empty &&
    !mode.routine &&
    t.bowls < Math.min(0.75 * t.foodDay, 0.4 * BOWL_G * t.larder.bowls.length) &&
    again(s, `bowl-low${key}`, 1.5 * DAY)
  ) {
    const low = `The food bowl${there} is nearly empty`;
    say(bus, 'care', stock < t.foodDay ? `${low} and so is the cupboard. Order pellets.` : `${low}.`);
  }
  const missing = nag(s, `food-out${key}`, empty, DAY, 3 * DAY);
  if (missing) {
    const who = missing > 1 ? searching(t!, 'hunger') : '';
    if (!t!.larder.bowls.length) say(bus, 'care', `There is no food bowl${there || ' in the cage'}. Put one down there today.${who}`);
    else say(bus, 'care', `The food bowl${there} is ${who ? 'still ' : ''}empty${stock > 0 ? '.' : ' and so is the cupboard. Order pellets.'}${who}`);
    slow(s, bus, mode);
  }
  const low = t ? Math.min(0.75 * t.waterDay, 0.4 * BOTTLE_ML * t.larder.bottles.length) : 0;
  if (t && !dry && !mode.routine && t.bottles < low && again(s, `water-low${key}`, 1.5 * DAY)) {
    say(bus, 'care', `The water bottle${there} is running low.`);
  }
  const parched = nag(s, `water-out${key}`, dry, DAY / 2, 2 * DAY);
  if (parched) {
    const who = parched > 1 ? searching(t!, 'thirst') : '';
    const what = t!.larder.bottles.length
      ? `The water bottle${there} is ${who ? 'still ' : ''}empty.`
      : `There is no water bottle${there || ' in the cage'}.`;
    say(bus, 'care', `${what}${who || ' Rats cannot go long without water.'}`);
    slow(s, bus, mode);
  }
}
/** Who suffers from it by now, as a sentence. */
function searching(t: Table, need: 'hunger' | 'thirst'): string {
  const them = t.rats.filter(r => r.where === 'cage' && r.needs[need] > 0.9);
  if (!them.length) return '';
  const how = need === 'thirst' ? 'badly thirsty' : 'very hungry';
  return ` ${together(them.map(r => r.name))} ${them.length > 1 ? 'are' : 'is'} ${how} and searching the cage.`;
}

/** What a full round of bowls and bottles should last: a day at least. */
function enough(s: GameState, t: Table, bus: Bus): void {
  const { bowls, bottles } = t.larder;
  const thirsty = bottles.length > 0 && t.waterDay > BOTTLE_ML * bottles.length;
  const hungry = bowls.length > 0 && t.foodDay > BOWL_G * bowls.length;
  if (!nag(s, `fittings${t.side ? ':males' : ''}`, thirsty || hungry, 14 * DAY)) return;
  const what =
    thirsty && hungry ? 'A full bowl and a full bottle no longer last' : `A full ${thirsty ? 'water bottle' : 'food bowl'} no longer lasts`;
  say(bus, 'care', `${what} everybody${place(s, t)} a day. Add another${thirsty && hungry ? ' of each' : ''}.`);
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
    say(
      bus,
      'care',
      turn(n, [
        'The bedding is due for a change. Old bedding smells of ammonia, and that hurts lungs.',
        'The cage still needs fresh bedding. You can smell it from the door.',
        'The bedding is long overdue. Sneezing often starts this way.',
      ]) + none,
    );
  }
  if (nag(s, 'chew', !f.chew, 30 * DAY, 60 * DAY))
    say(bus, 'care', 'There is nothing to gnaw in the cage. Teeth never stop growing, so hang or lay out a chew block.');
  if ((n = nag(s, 'crowded', crowding(s) > 1, 14 * DAY, 56 * DAY))) {
    const way = h.cage === 'standard' ? 'A second storey or a few good homes would help.' : 'Look for a few good homes.';
    say(
      bus,
      'social',
      turn(n, [
        `${residents(s)} rats is more than this cage suits. ${way}`,
        `It is still a squeeze with ${residents(s)} in the cage, and squabbles come easily. ${way}`,
      ]),
    );
  }
}

/** There is food and water, but does this one get its share? */
function hungry(s: GameState, r: Rat, at: readonly Table[], bus: Bus): void {
  const t = at.find(x => x.rats.includes(r));
  const thirsty = r.needs.thirst > 0.93 && !!t && t.bottles > 5;
  const starving = r.needs.hunger > 0.93 && !!t && t.bowls > 5;
  if (!nag(s, `starving:${r.id}`, thirsty || starving, DAY, 4 * DAY)) return;
  const { name } = r;
  const took = thirsty ? 'drunk' : 'eaten';
  if (t!.rats.length < 2) say(bus, 'care', `${name} has not ${took} for a long time, though ${words(r).they} could. Look what is in the way.`, r.id);
  else if (thirsty)
    say(bus, 'care', `${name} cannot get a turn at the bottle and is badly thirsty. Hang another one well away from the first.`, r.id);
  else say(bus, 'care', `${name} is pushed away from the bowl and is very hungry. Put another one down well away from the first.`, r.id);
}

const OUT: Record<Exclude<Where, 'cage'>, string> = {
  bed: 'on the bed',
  floor: 'out on the floor',
  desk: 'on the desk',
  maze: 'on the maze board',
  hand: 'in your hands',
  shoulder: 'on your shoulder',
};
/** Out of the cage there is nothing to eat or drink: whoever has been out for long asks to go home. */
function left(s: GameState, r: Rat, bus: Bus): void {
  const { hunger, thirst } = r.needs;
  if (r.where === 'cage' || !nag(s, `out:${r.id}`, thirst > 0.7 || hunger > 0.7, DAY / 4, DAY)) return;
  const what = thirst > 0.7 && hunger > 0.7 ? 'hungry and thirsty' : thirst > 0.7 ? 'thirsty' : 'hungry';
  const w = words(r);
  say(bus, 'care', `${r.name} is still ${OUT[r.where]}, and ${what} by now. Carry ${w.them} home to the bowl and the bottle.`, r.id);
}

/** Said a few hours before, and days that fly past stop flying: nobody has to miss the goodbye. */
function lastEvening(s: GameState, r: Rat, bus: Bus, mode: Mode): void {
  const now = s.time.bio;
  if (!firstTime(s, `last:${r.id}`, called(r, now, 3 * HOUR) === 'rest')) return;
  const w = words(r),
    does = r.where === 'cage' ? 'has gone to bed and sleeps very deeply' : 'is very tired and wants to go home to bed';
  say(
    bus,
    'care',
    `${r.name} ${does}. ${w.They} is ${now - r.born > OLD ? 'very old' : 'worn out'} now. Sit with ${w.them} for a while, if you can.`,
    r.id,
  );
  slow(s, bus, mode);
}

/** One rat: is it well and in company? */
function lookOver(s: GameState, r: Rat, bus: Bus, mode: Mode): void {
  const now = s.time.bio,
    id = r.id,
    d = ageDays(r, now),
    w = words(r);
  if (r.where === 'cage') nag(s, `out:${id}`, false, DAY);
  if (nag(s, `thin:${id}`, d > 30 && ownWeight(r, now) < 0.8 * idealWeight(r, now, true), 5 * DAY))
    say(bus, 'health', `${r.name} is getting thin. You can feel ${w.their} backbone.`, id);

  const weak = nag(s, `weak:${id}`, r.health < 0.35, 3 * DAY);
  if (weak) {
    say(
      bus,
      'health',
      turn(weak, [
        `${r.name} is very weak, sits hunched and ${w.their} coat is rough. ${w.They} needs help today.`,
        `${r.name} is no better and hardly leaves the nest.${r.illness && !r.illness.treated ? ` The vet will see ${w.them} whatever is in your purse.` : ' Food, water and quiet matter most now.'}`,
        `Every day counts for ${r.name} now. With care it can still turn round.`,
      ]),
      id,
    );
    if (weak < 3) slow(s, bus, mode);
  }
  const i = r.illness,
    long = !!i && !i.treated && i.severity > 0.2 && now - i.since > 8 * DAY;
  const ill = nag(s, `ill:${id}`, long, 14 * DAY, 28 * DAY);
  if (ill)
    say(
      bus,
      'health',
      turn(ill, [
        `${signOf(r)} It is not clearing up by itself.`,
        `${r.name} has been unwell for ${Math.round((now - i!.since) / WEEK)} weeks. ${w.They} needs the vet.`,
      ]),
      id,
    );

  if (firstTime(s, `old:${id}`, lifeFraction(r, now) > 0.93 && now - r.born > 20 * MONTH)) {
    say(
      bus,
      'info',
      `${r.name} is ${Math.round((now - r.born) / MONTH)} months old and slowing down. ${w.They} sleeps a lot and is wobbly behind. Low, soft beds and your company help most.`,
      id,
    );
  }
  const alone = nag(s, `alone:${id}`, r.needs.company > 0.85 && d > WEANED_DAY, 14 * DAY, 56 * DAY);
  if (alone) {
    say(
      bus,
      'social',
      turn(alone, [
        `${r.name} is lonely. ${w.They} sits hunched and has stopped playing. Rats need other rats.`,
        `${r.name} is still on ${w.their} own. Another rat would warm, groom and talk to ${w.them} in ways we cannot.`,
      ]),
      id,
    );
  }
  if (r.pregnancy && firstTime(s, `due:${id}`, r.pregnancy.due - now < 2 * DAY))
    say(
      bus,
      'info',
      `${r.name} is ${s.housing.bedding === 'paper' ? 'carrying paper to the nest' : 'busy with her nest, tucking it in all round'}. The pups will come in a day or two.`,
      id,
    );
  else if (!r.pregnancy) firstTime(s, `due:${id}`, false);
}

/** Milestones worth a word: eyes open, weaned, birthdays. */
function growingUp(s: GameState, r: Rat, bus: Bus): void {
  const now = s.time.bio,
    d = ageDays(r, now),
    year = Math.floor(d / 365);
  // Nobody sings to a rat that is starving or ill.
  const merry = r.health > 0.65 && r.needs.hunger < 0.9 && r.needs.thirst < 0.9 && !(r.illness && !r.illness.treated && r.illness.severity > NOTICE);
  if (year > 0 && d - 365 * year < 1 && merry && firstTime(s, `birthday${year}:${r.id}`, true)) {
    const w = words(r);
    say(
      bus,
      'info',
      year === 1
        ? `${r.name} is one year old today, and in ${w.their} prime.`
        : year === 2
          ? `${r.name} is two today. That is a fine age for a rat.`
          : `${r.name} is three today. Very few rats see that birthday.`,
      r.id,
    );
  }
  if (r.source !== 'bred' || d < 14.5 || d >= WEANED_DAY + 2) return;
  const eyes = d < 16 && firstTime(s, `eyes:${r.motherId}`, true, 10 * DAY),
    weaned = d >= WEANED_DAY && firstTime(s, `weaned:${r.motherId}`, true, 10 * DAY);
  if (!eyes && !weaned) return;
  let boys = 0,
    girls = 0;
  for (const id in s.rats) {
    const o = s.rats[id]!;
    if (o.motherId === r.motherId && o.born === r.born) {
      if (o.sex === 'm') boys++;
      else girls++;
    }
  }
  const mother = r.motherId ? s.rats[r.motherId] : undefined,
    one = boys + girls === 1,
    whose = mother ? `${mother.name}'s` : 'The';
  if (eyes)
    say(
      bus,
      'info',
      one ? `${whose} pup has opened ${words(r).their} eyes.` : `${whose} pups have opened their eyes. The world is suddenly very interesting.`,
      r.motherId,
    );
  if (weaned)
    say(
      bus,
      'info',
      `${whose} ${one ? 'pup is' : 'pups are'} weaned.${boys && girls ? ' Boys and girls must be apart by five weeks.' : ''}`,
      r.motherId,
    );
}

/** Young of both sexes under one roof, about to be old enough. A grown pair kept together is a choice, and needs no reminder. */
function mixedSexes(s: GameState, bus: Bus, mode: Mode): void {
  let does = false,
    bucks = false,
    young = false;
  for (const id in s.rats) {
    const r = s.rats[id]!,
      d = ageDays(r, s.time.bio);
    if (r.neutered || d < SEPARATE_DAY - 5) continue;
    if (r.sex === 'f') does = true;
    else bucks = true;
    if (d < SEPARATE_DAY + 14) young = true;
  }
  const n = nag(s, 'mixed', does && bucks && young && !s.housing.divider, WEEK);
  if (!n) return;
  say(
    bus,
    'social',
    turn(n, [
      'Young boys and girls are sharing a cage and can already breed. Fit the divider, or have the boys neutered.',
      'Boys and girls are still together. Brothers do not know their sisters, and there may be pups on the way already.',
    ]),
  );
  if (n === 1) slow(s, bus, mode);
}
const daysOf = (d: number): string => (d < 1.5 ? 'a day' : `${Math.round(d)} days`);
