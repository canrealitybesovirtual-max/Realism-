import { DAY, type Bus, type GameState } from '../core/types';
import { say, together } from './alerts';
import { addReputation } from './economy';
import { depart } from './family';
import { fillBottle, fillBowl, type Table } from './feeding';
import { slow, type Mode } from './mode';
import { shareOut } from './shares';

/** Days a bowl or bottle may stand empty before somebody who cares steps in. */
const FOOD = 3 * DAY,
  WATER = 1.5 * DAY;
/** The second time it is the rescue that comes, after twice as long, having rung first. */
const TWICE = 2;
/** After half a year without trouble the neighbour is ready to help again. */
const FORGIVEN = 180 * DAY;
const BAG = 1500;

/**
 * Rats without food are gone within about two weeks, without water within one. Nobody lets it come to that here: the
 * first time a neighbour fills the bowl, and says so; if it happens again soon the rescue takes the rats in. Called on
 * the hour with the tables of the house. True when somebody did something about it.
 */
export function neighbour(s: GameState, at: readonly Table[], bus: Bus, mode: Mode): boolean {
  const food =
    since(
      s,
      'no-food',
      at.some(t => t.bowls < 1),
    ) / FOOD;
  const water =
    since(
      s,
      'no-water',
      at.some(t => t.bottles < 1),
    ) / WATER;
  const worst = Math.max(food, water);
  if (worst < 1) return false;
  const helped = s.marks['neighbour'];
  if (helped === undefined || s.time.bio - helped > FORGIVEN) {
    help(s, at, bus);
    slow(s, bus, mode);
  } else if (worst >= TWICE) {
    takeIn(s, bus);
    slow(s, bus, mode);
  } else if (s.marks['rang'] === undefined) {
    s.marks['rang'] = s.time.bio;
    const what = food >= water ? 'food' : 'water';
    say(
      bus,
      'health',
      `Ruth from the rescue rang: she hears that your rats have no ${what}. If that is still so in ${worst < 1.5 ? 'a few days' : 'a day or two'} she will come and take them in.`,
    );
    slow(s, bus, mode);
  } else return false;
  return true;
}

/** How long something has been so, in seconds. */
function since(s: GameState, key: string, on: boolean): number {
  if (!on) {
    delete s.marks[key];
    if (s.marks['no-food'] === undefined && s.marks['no-water'] === undefined) delete s.marks['rang'];
    return 0;
  }
  return s.time.bio - (s.marks[key] ??= s.time.bio);
}

function help(s: GameState, at: readonly Table[], bus: Bus): void {
  const { stock } = s.economy;
  const hungry = at.some(t => t.bowls < 1);
  const dry = at.some(t => t.bottles < 1);
  s.marks['neighbour'] = s.time.bio;
  const bare = hungry && (stock['food'] ?? 0) < 100;
  if (bare) stock['food'] = (stock['food'] ?? 0) + BAG;
  const lent = lend(s, at);
  for (const i of s.items) {
    if (i.zone !== 'cage') continue;
    if (hungry && i.kind === 'foodBowl') fillBowl(s, i);
    if (dry && i.kind === 'waterBottle') fillBottle(i);
  }
  delete s.marks['no-food'];
  delete s.marks['no-water'];
  addReputation(s, -0.08);
  const did = bare
    ? 'brought a bag of pellets and filled the bowl'
    : hungry
      ? 'filled the food bowl from the bag in your cupboard'
      : 'filled the water bottle';
  const more = hungry && dry ? ' and the water bottle too' : '';
  const own = lent ? ` There was no ${lent} for all of them, so she lent you hers.` : '';
  say(
    bus,
    'health',
    `Your neighbour heard the rats rattling at the bars, ${did}${more}.${own} She wants no money for it, only a promise that it was the last time.`,
  );
  bus.emit('changed', { what: 'items' });
  bus.emit('changed', { what: 'economy' });
}

/** A bowl or a bottle for whoever has none. Returns what she lent. */
function lend(s: GameState, at: readonly Table[]): string {
  const lent: string[] = [];
  for (const [kind, name] of [
    ['foodBowl', 'bowl'],
    ['waterBottle', 'water bottle'],
  ] as const) {
    if (!at.some(t => !(kind === 'foodBowl' ? t.larder.bowls : t.larder.bottles).length)) continue;
    s.economy.stock[kind] = (s.economy.stock[kind] ?? 0) + 1;
    lent.push(name);
  }
  if (lent.length) shareOut(s);
  return lent.join(' or ');
}

function takeIn(s: GameState, bus: Bus): void {
  const all = Object.values(s.rats);
  const who = together(all.map(r => r.name));
  for (const r of all) {
    depart(s, r, 'rehomed');
    bus.emit('rehomed', { id: r.id });
  }
  for (const k of ['no-food', 'no-water', 'rang']) delete s.marks[k];
  addReputation(s, -0.25);
  say(
    bus,
    'health',
    `Ruth from the rescue came and took ${who} with her, where the bowls are full. They will soon be well again. ` +
      'When your cupboard is full too, there are always rats who need a home.',
  );
  bus.emit('changed', { what: 'rats' });
}
