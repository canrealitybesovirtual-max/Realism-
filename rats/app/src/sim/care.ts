import { DAY, HOUR, LIVE_SPEED, type Bus, type GameState, type PlacedItem, type Rat, type Rng } from '../core/types';
import { firstTime, say } from './alerts';
import { BEDDING_STOCK, BOTTLE_ML, BOWL_G } from './catalog';
import { addReputation, economyTick } from './economy';
import { die, giveBirth, matingHour, nursing } from './family';
import { burden, catchMites, dailyRisk, signOf, fallIll, illnessHour, words } from './health';
import { crowding, fittings, residents, sideOf, soiling, type Fittings } from './housing';
import { ageDays, clamp, frameWeight, lifeFraction, litterWeight, MONTH, ownWeight, ramp, seniorThinning, SEPARATE_DAY, SOLID_FOOD_DAY, WEANED_DAY, WEEK } from './lifecycle';
import { bond } from './rats';

/** Longest absence that is lived through, in seconds. */
export const AWAY_CAP = 3 * DAY;

interface Mode {
  /** Needs come from behaviour (minds); care only runs the body clock. */
  live: boolean;
  /** You are at home while days fly past: bowls are topped up from the cupboard and the cage is cleaned when due. */
  routine: boolean;
  /** Time away: nobody falls ill, dies, or gets worse than hungry. */
  safe: boolean;
}
const LIVE: Mode = { live: true, routine: false, safe: false };
const FAST: Mode = { live: false, routine: true, safe: false };
const AWAY: Mode = { live: false, routine: false, safe: true };

/**
 * Moves the clock and everything biological forward by `bioDt` seconds. This is the only place `state.time.bio` changes.
 *
 * All of it happens on the hour (needs, weight, illness, births) or once a day at nine, so the result does not depend on
 * how the time was sliced, and long stretches cost the same per hour as short ones.
 */
export function advance(state: GameState, bioDt: number, rng: Rng, bus: Bus, live: boolean): void {
  run(state, bioDt, rng, bus, live ? LIVE : FAST);
}

export interface Away { seconds: number; lines: string[] }
/** Live through the time since the last save (at most three days, at real pace). Nobody dies, falls ill or conceives. */
export function timeAway(state: GameState, nowMs: number, rng: Rng, bus: Bus): Away {
  const seconds = state.time.speed === 0 ? 0 : clamp((nowMs - state.time.savedAt) / 1000, 0, AWAY_CAP);
  state.time.savedAt = nowMs;
  if (!(seconds > 60)) return { seconds: 0, lines: [] };
  // Whoever was out on the bed or the floor went to bed when you left.
  const nest = state.items.find((i) => i.kind === 'nestBox' && i.zone === 'cage') ?? state.items.find((i) => i.zone === 'cage');
  for (const id in state.rats) { const r = state.rats[id]!; if (r.where !== 'cage') { r.where = 'cage'; if (nest) r.pos = [nest.x, nest.y, nest.z]; } }
  const seen = state.alerts.length ? state.alerts[state.alerts.length - 1]!.id : 0;
  run(state, seconds, rng, bus, AWAY);
  const lines = state.alerts.filter((a) => a.id > seen && a.kind === 'birth').map((a) => a.text);
  const rats = Object.values(state.rats), hungry = rats.filter((r) => r.needs.hunger > 0.6), dry = rats.filter((r) => r.needs.thirst > 0.6);
  if (hungry.length || dry.length) lines.push(`${hungry.length ? 'The food bowl is empty' : 'The water bottle is empty'}. ${rats.length === 1 ? `${rats[0]!.name} is` : 'Everyone is'} hungry and very glad to see you.`);
  else if (rats.length && seconds > 3 * HOUR) lines.push(`${rats.length === 1 ? rats[0]!.name : 'Everyone'} did fine without you.`);
  if (state.housing.beddingClean < 0.3 && rats.length) lines.push('The cage could do with a clean.');
  return { seconds, lines };
}

function run(s: GameState, bioDt: number, rng: Rng, bus: Bus, mode: Mode): void {
  if (!(bioDt > 0) || !Number.isFinite(bioDt)) return;
  const end = s.time.bio + bioDt;
  for (let next = (Math.floor(s.time.bio / HOUR) + 1) * HOUR; next <= end; next += HOUR) { s.time.bio = next; hour(s, rng, bus, mode); }
  s.time.bio = end;
}

// ─────────────────────────────── eating and drinking
/** Pellets (g) a rat needs in a day: about 16 g for a 330 g adult, by metabolic size; nursing roughly doubles it. */
export function foodPerDay(s: GameState, r: Rat): number {
  const d = ageDays(r, s.time.bio);
  if (d < SOLID_FOOD_DAY - 2) return 0;
  const g = 16 * Math.pow(r.weight / 0.33, 0.7) * ramp(d, SOLID_FOOD_DAY - 2, WEANED_DAY + 4) * (d < 70 ? 1.35 - 0.35 * ramp(d, 40, 70) : 1);
  return g * (r.pregnancy ? 1.15 : nursing(s, r) ? 1.9 : 1);
}
/** Water runs at about 10-12 ml per 100 g of rat, roughly twice the weight of dry food. */
export const waterPerDay = (food: number): number => food * 2;

const total = (items: readonly PlacedItem[]): number => { let n = 0; for (const i of items) n += i.amount; return n; };
/** Take up to `want` from several bowls or bottles; returns the share of it that was there. */
function take(items: readonly PlacedItem[], want: number): number {
  if (want <= 0) return 1;
  let left = want;
  for (const i of items) { const x = Math.min(i.amount, left); i.amount -= x; left -= x; if (left <= 0) break; }
  return 1 - Math.max(0, left) / want;
}

/** Topping up from the cupboard. Shared by the refill command and the daily routine. */
export function fillBowl(s: GameState, bowl: PlacedItem): number {
  const stock = s.economy.stock['food'] ?? 0;
  if (stock <= 0) return 0;
  // Pellets that have sat for days are thrown out rather than buried, once there are fresh ones to replace them.
  if (bowl.wear > 0.6) bowl.amount = 0;
  const add = Math.min(BOWL_G - bowl.amount, stock);
  if (add > 0) { bowl.wear *= bowl.amount / (bowl.amount + add); bowl.amount += add; s.economy.stock['food'] = stock - add; }
  return add;
}
export function fillBottle(bottle: PlacedItem): void { bottle.amount = BOTTLE_ML; bottle.wear = 0; }

export interface Supplies { foodDay: number; waterDay: number; bowls: number; bottles: number }
/** What the cage gets through in a day, and what stands ready. */
export function supplies(s: GameState, f: Fittings = fittings(s), foodDay = 0): Supplies {
  if (!foodDay) for (const id in s.rats) foodDay += foodPerDay(s, s.rats[id]!);
  return { foodDay, waterDay: waterPerDay(foodDay), bowls: total(f.bowls), bottles: total(f.bottles) };
}

// ─────────────────────────────── one hour
function hour(s: GameState, rng: Rng, bus: Bus, mode: Mode): void {
  const bio = s.time.bio, clock = Math.round(bio / HOUR) % 24, f = fittings(s);
  let any = false;
  for (const _ in s.rats) { any = true; break; }
  if (any) {
    if (mode.routine) routine(s, f, bus);
    s.housing.beddingClean = Math.max(0, s.housing.beddingClean - soiling(s));
    for (const b of f.bowls) b.wear = Math.min(1, b.wear + HOUR / (8 * DAY));      // pellets go stale in about a week
    for (const b of f.bottles) b.wear = Math.min(1, b.wear + HOUR / (12 * DAY));    // algae in the bottle
    const foodDay = mode.live ? 0 : feedHour(s, f, mode, clock);
    for (const id in s.rats) {
      const r = s.rats[id];
      if (r) ratHour(s, r, f, rng, bus, mode);
    }
    if (!mode.safe && (clock >= 20 || clock < 8)) matingHour(s, rng, bus);
    if (clock === 9) daily(s, f, rng, bus, mode);
    watch(s, f, foodDay, clock, bus, mode);
  }
  economyTick(s, rng, bus);
}

/** The keeper's round when days are flying past: top up, change bedding. Uses the real cupboard, so it can run out. */
function routine(s: GameState, f: Fittings, bus: Bus): void {
  for (const b of f.bowls) if (b.amount < BOWL_G * 0.4 || b.wear > 0.6) fillBowl(s, b);
  for (const b of f.bottles) if (b.amount < BOTTLE_ML * 0.4 || b.wear > 0.5) fillBottle(b);
  const h = s.housing;
  if (h.beddingClean < 0.3 && h.bedding !== 'none') {
    const key = BEDDING_STOCK[h.bedding], have = s.economy.stock[key] ?? 0;
    if (have >= 1) { s.economy.stock[key] = have - 1; h.beddingClean = 1; bus.emit('changed', { what: 'housing' }); }
  }
}

/** Rats eat most of their food in the dark, with a snack or two by day. */
const appetite = (clock: number): number => (clock >= 19 || clock < 7 ? 1.55 : 0.45);

/** Statistical living: eat and drink from the real bowls, and let the other needs settle where a healthy life keeps them. Returns the day's food for all. */
function feedHour(s: GameState, f: Fittings, mode: Mode, clock: number): number {
  const hungerCap = mode.safe ? 0.85 : 1, night = clock >= 19 || clock < 7;
  const company: [number, number] = [0, 0];
  let foodDay = 0;
  for (const id in s.rats) { const r = s.rats[id]!; if (ageDays(r, s.time.bio) > 14) company[sideOf(s, r)]++; }
  for (const id in s.rats) {
    const r = s.rats[id]!, n = r.needs, food = foodPerDay(s, r), share = appetite(clock) / 24, friends = company[sideOf(s, r)] > 1;
    foodDay += food;
    const ate = take(f.bowls, food * share), drank = take(f.bottles, waterPerDay(food) * share);
    // An empty bowl takes about two and a half days to become desperate, an empty bottle a day and a half.
    n.hunger = ate > 0.99 ? settle(n.hunger, 0.28, 0.25) : Math.min(Math.max(n.hunger, hungerCap), n.hunger + (1 - ate) / 60);
    n.thirst = drank > 0.99 ? settle(n.thirst, 0.25, 0.3) : Math.min(Math.max(n.thirst, hungerCap), n.thirst + (1 - drank) / 36);
    n.sleep = settle(n.sleep, night ? 0.3 : 0.45, 0.2);
    n.warmth = settle(n.warmth, f.nest ? 0.15 : 0.35, 0.2);
    n.safety = settle(n.safety, f.nest ? 0.25 : 0.45, 0.1);
    n.company = settle(n.company, friends ? 0.2 : 0.95, friends ? 0.15 : 0.012);
    n.play = settle(n.play, 0.4, 0.1);
    n.curiosity = settle(n.curiosity, 0.45, 0.1);
  }
  return foodDay;
}
const settle = (x: number, to: number, k: number): number => x + (to - x) * k;

function ratHour(s: GameState, r: Rat, f: Fittings, rng: Rng, bus: Bus, mode: Mode): void {
  const bio = s.time.bio, d = ageDays(r, bio);
  let body = r.weight - litterWeight(r.pregnancy, bio - HOUR);      // what is her own of last hour's weight
  if (r.pregnancy && bio >= r.pregnancy.due) { giveBirth(s, r, rng, bus); slow(s, bus, mode); }

  // Hunger that lasts is what thins a rat; a late supper is not.
  const hunger = ramp(r.needs.hunger, 0.7, 0.98), thirst = ramp(r.needs.thirst, 0.75, 0.98);
  const teeth = r.illness?.kind === 'overgrown-teeth' ? 0.8 * r.illness.severity : 0;
  let starving = Math.max(hunger, 0.8 * thirst, teeth);
  // Pups are fed first, by their mother or by hand; and an absence never does more than make a rat hungry.
  if (d < WEANED_DAY || mode.safe) starving = Math.min(starving, 0.35);
  const target = idealWeight(r, bio, f.wheel);
  if (d < 520 || lifeFraction(r, bio) > 0.75) body += (target - idealWeight(r, bio - HOUR, f.wheel)) * (1 - starving);      // still changing
  body += (target - body) * (1 - starving) * (HOUR / (6 * DAY)) - starving * body * 0.022 * (HOUR / DAY) * (body > 0.62 * target ? 1 : 0);
  r.weight = body + litterWeight(r.pregnancy, bio);

  if (!mode.safe) illnessHour(r, bio, bus);
  const parched = !mode.safe && d >= WEANED_DAY && Math.max(r.needs.hunger, r.needs.thirst) > 0.985;
  const life = lifeFraction(r, bio), well = clamp(1 - burden(r.illness) - 0.45 * starving - 0.22 * ramp(life, 0.8, 1.02) - (s.housing.beddingClean < 0.05 ? 0.12 : 0) - 0.3 * r.coi);
  r.health = clamp(parched ? r.health * (1 - HOUR / (9 * DAY)) : settle(r.health, well, HOUR / (4 * DAY)));
  if (mode.safe) return;

  if (r.health < 0.1 && d >= WEANED_DAY) {
    // Somebody who cares steps in once. After that it is up to the keeper.
    if (firstTime(s, `rescued:${r.id}`, true)) rescue(s, r, f, bus);
    else if (r.health < 0.03) { die(s, r, r.illness && r.illness.severity > 0.5 ? 'illness' : 'neglect', bus); slow(s, bus, mode); return; }
  }
  if (bio - r.born >= r.lifespan) {
    die(s, r, r.illness && !r.illness.treated && r.illness.severity > 0.6 ? 'illness' : 'old age', bus);
    slow(s, bus, mode);
  }
}

/** Weight (kg, without a litter) a rat holds with enough to eat: its frame, thinner when old, rounder for the greedy and the idle. */
export function idealWeight(r: Rat, bio: number, wheel: boolean): number {
  const d = ageDays(r, bio);
  const round = 1 + (0.14 * (r.personality.food - 0.5) + (wheel ? 0 : 0.05)) * ramp(d, 60, 200);
  return frameWeight(r.sex, r.adultWeight, d) * seniorThinning(lifeFraction(r, bio)) * round;
}

function rescue(s: GameState, r: Rat, f: Fittings, bus: Bus): void {
  for (const b of f.bowls) b.amount = Math.max(b.amount, BOWL_G * 0.5);
  for (const b of f.bottles) fillBottle(b);
  r.health = 0.18; r.needs.hunger = 0.4; r.needs.thirst = 0.3;
  if (r.illness) r.illness.treated = true;
  addReputation(s, -0.12);
  say(bus, 'health', `A neighbour heard how weak ${r.name} was and took ${r.sex === 'f' ? 'her' : 'him'} to the emergency vet. ${words(r).They} is home, but must eat, drink and rest now.`, r.id);
}

/** Important moments bring fast time back to a pace you can act in. */
function slow(s: GameState, bus: Bus, mode: Mode): void {
  if (mode.live || mode.safe || s.time.speed <= LIVE_SPEED) return;
  s.time.speed = LIVE_SPEED;
  bus.emit('changed', { what: 'time' });
}

// ─────────────────────────────── once a day
function daily(s: GameState, f: Fittings, rng: Rng, bus: Bus, mode: Mode): void {
  const bio = s.time.bio, crowd = crowding(s);
  for (const id in s.rats) {
    const r = s.rats[id]!;
    weigh(r, bio);
    if (mode.safe) continue;
    if (!r.illness) {
      const kind = dailyRisk(s, r, f, crowd, rng);
      if (kind) fallIll(r, kind, bio);
    }
    // While days fly past you still sit with them a little. That earns a nodding trust, never a close one.
    if (!mode.live && r.trust < 0.45) r.trust = Math.min(0.45, r.trust + 0.004);
  }
  if (!mode.safe) catchMites(s, rng);
  if (!mode.live) {
    socialise(s);
    // Everybody gnaws a little each night: a block lasts a pair most of a year.
    const block = mode.safe ? undefined : s.items.find((i) => i.kind === 'chewBlock' && i.zone === 'cage' && i.wear < 1);
    if (block) block.wear = Math.min(1, block.wear + 0.0015 * residents(s));
  }
}

/** Weight book: every three days while growing, every ten when grown. */
function weigh(r: Rat, bio: number): void {
  const last = r.weights[r.weights.length - 1], gap = ageDays(r, bio) < 120 ? 3 : 10;
  if (!last || bio - last.bio >= gap * DAY - HOUR) r.weights.push({ bio: Math.round(bio), g: Math.round(r.weight * 10000) / 10 });
}

/** Rats that live together slowly become friends, faster the more social they are. */
function socialise(s: GameState): void {
  const ids = Object.keys(s.rats);
  for (let i = 0; i < ids.length; i++) for (let j = 0; j < i; j++) {
    const a = s.rats[ids[i]!]!, b = s.rats[ids[j]!]!;
    if (a.where !== 'cage' || b.where !== 'cage' || sideOf(s, a) !== sideOf(s, b)) continue;
    const ab = a.bonds[b.id], ba = b.bonds[a.id];
    if (!ab || !ba) { bond(a, b, 0, s.time.bio); continue; }
    const to = 0.35 + 0.5 * ((a.personality.social + b.personality.social) / 2);
    ab.affinity += (to - ab.affinity) * 0.05; ba.affinity += (to - ba.affinity) * 0.05;
  }
}

// ─────────────────────────────── warnings
/** Speaks up before something runs out, once per occasion, and again every day or so while it stays urgent. */
function watch(s: GameState, f: Fittings, foodDay: number, clock: number, bus: Bus, mode: Mode): void {
  if (mode.safe) return;
  const u = supplies(s, f, foodDay), stock = s.economy.stock['food'] ?? 0, now = s.time.bio;
  if (u.foodDay > 0) {
    const bowlDays = u.bowls / u.foodDay, bottleDays = u.bottles / u.waterDay, cupboardDays = (stock + u.bowls) / u.foodDay;
    // On the daily round the cupboard is what counts; otherwise the bowl itself.
    const foodLow = mode.routine ? cupboardDays < 4 : bowlDays < 0.75;
    if (firstTime(s, 'food-low', foodLow && u.bowls > 0, 3 * DAY)) {
      say(bus, 'care', mode.routine || stock < u.foodDay ? `Only ${daysOf(cupboardDays)} of food left in the house. Time to order more.` : 'The food bowl is nearly empty.');
      slow(s, bus, mode);
    }
    if (firstTime(s, 'food-out', u.bowls < 1, DAY)) { say(bus, 'care', !f.bowls.length ? 'There is no food bowl in the cage.' : stock > 0 ? 'The food bowl is empty.' : 'The food bowl is empty and so is the cupboard. Order pellets.'); slow(s, bus, mode); }
    if (firstTime(s, 'water-low', bottleDays < 0.75 && u.bottles > 0 && !mode.routine, 3 * DAY)) say(bus, 'care', 'The water bottle is running low.');
    if (firstTime(s, 'water-out', u.bottles < 1, DAY / 2)) { say(bus, 'care', f.bottles.length ? 'The water bottle is empty. Rats cannot go long without water.' : 'There is no water bottle in the cage. Rats cannot go long without water.'); slow(s, bus, mode); }
  }
  let stale = false;
  for (const b of f.bowls) if (b.wear > 0.9 && b.amount > 5) stale = true;
  if (firstTime(s, 'food-stale', stale, 4 * DAY)) say(bus, 'care', 'The pellets in the bowl have gone stale. Refill it with fresh ones.');
  if (firstTime(s, 'bedding', s.housing.beddingClean < 0.25, 3 * DAY)) {
    say(bus, 'care', s.housing.bedding === 'none' ? 'The cage tray is dirty and there is no bedding in it.' : 'The bedding is due for a change. Old bedding smells of ammonia, and that hurts lungs.');
  }
  if (firstTime(s, 'chew', !f.chew, 30 * DAY)) say(bus, 'care', 'There is nothing to gnaw in the cage. Teeth never stop growing, so hang or lay out a chew block.');
  if (firstTime(s, 'crowded', crowding(s) > 1, 14 * DAY)) say(bus, 'social', `${residents(s)} rats is more than this cage suits. ${s.housing.cage === 'standard' ? 'A second storey or a few good homes would help.' : 'Look for a few good homes.'}`);

  if (clock % 6 !== 3) return;       // each rat is looked over four times a day
  let does = false, bucks = false, young = false;
  for (const id in s.rats) {
    const r = s.rats[id]!, d = ageDays(r, now), w = words(r);
    if (!r.neutered && d >= SEPARATE_DAY - 5) { if (r.sex === 'f') does = true; else bucks = true; if (d < SEPARATE_DAY + 14) young = true; }
    const thirsty = r.needs.thirst > 0.93, starving = r.needs.hunger > 0.93;
    if (firstTime(s, `starving:${id}`, d >= WEANED_DAY && (thirsty || starving), DAY)) say(bus, 'care', `${r.name} is ${thirsty ? 'badly thirsty' : 'very hungry'} and searching the cage.`, id);
    if (firstTime(s, `thin:${id}`, d > 30 && ownWeight(r, now) < 0.8 * idealWeight(r, now, true), 5 * DAY)) say(bus, 'health', `${r.name} is getting thin. You can feel ${w.their} backbone.`, id);
    if (firstTime(s, `weak:${id}`, r.health < 0.35, 3 * DAY)) { say(bus, 'health', `${r.name} is very weak, sits hunched and ${w.their} coat is rough. ${w.They} needs help today.`, id); slow(s, bus, mode); }
    if (firstTime(s, `ill:${id}`, !!r.illness && !r.illness.treated && r.illness.severity > 0.3, 14 * DAY) && now - r.illness!.since > 7 * DAY) say(bus, 'health', `${signOf(r)} It is not clearing up by itself.`, id);
    if (firstTime(s, `old:${id}`, lifeFraction(r, now) > 0.93)) say(bus, 'info', `${r.name} is ${Math.round((now - r.born) / MONTH)} months old and slowing down. ${w.They} sleeps a lot and is wobbly behind. Low, soft beds and your company help most.`, id);
    if (firstTime(s, `alone:${id}`, r.needs.company > 0.85 && d > WEANED_DAY, 14 * DAY)) say(bus, 'social', `${r.name} is lonely. ${w.They} sits hunched and has stopped playing. Rats need other rats.`, id);
    if (r.pregnancy && firstTime(s, `due:${id}`, r.pregnancy.due - now < 2 * DAY)) say(bus, 'info', `${r.name} is carrying paper to the nest. The pups will come in a day or two.`, id);
    else if (!r.pregnancy) firstTime(s, `due:${id}`, false);
    if (r.source === 'bred' && d >= 14.5 && d < 16 && firstTime(s, `eyes:${r.motherId}`, true, 10 * DAY)) say(bus, 'info', `${litterOf(s, r)} have opened their eyes. The world is suddenly very interesting.`, r.motherId);
    if (r.source === 'bred' && d >= WEANED_DAY && d < WEANED_DAY + 2 && firstTime(s, `weaned:${r.motherId}`, true, 10 * DAY)) say(bus, 'info', `${litterOf(s, r)} are weaned. Boys and girls must be apart by five weeks.`, r.motherId);
  }
  if (firstTime(s, 'mixed', does && bucks && young && !s.housing.divider, WEEK)) { say(bus, 'social', 'Young boys and girls are sharing a cage and can already breed. Fit the divider, or have the boys neutered.'); slow(s, bus, mode); }
}
const litterOf = (s: GameState, r: Rat): string => { const m = r.motherId ? s.rats[r.motherId] : undefined; return m ? `${m.name}'s pups` : 'The pups'; };
const daysOf = (d: number): string => (d < 1.5 ? 'a day' : `${Math.round(d)} days`);
