import { DAY, HOUR, LIVE_SPEED, type Bus, type GameState, type Rat, type RatId, type Rng } from '../core/types';
import { CAGE } from '../world/kinds';
import { firstTime, say, together } from './alerts';
import { BEDDING_STOCK, BOTTLE_ML, BOWL_G, EMERGENCY } from './catalog';
import { diary } from './diary';
import { addReputation, economyTick, pay } from './economy';
import { die, giveBirth, matingHour, OLD } from './family';
import { fillBottle, fillBowl, foodPerDay, foodPerSide, tables, take, waterPerDay } from './feeding';
import { burden, catchMites, dailyRisk, fallIll, illnessHour, words } from './health';
import { crowding, fittings, residents, sideOf, soiling, type Fittings } from './housing';
import { ageDays, clamp, idealWeight, lifeFraction, litterWeight, ramp, WEANED_DAY, WEEK } from './lifecycle';
import { AWAY, FAST, LIVE, slow, type Mode } from './mode';
import { neighbour } from './neighbour';
import { bornNow, endsNow, FADING } from './nest';
import { bond } from './rats';
import { visits } from './visits';
import { place, watch } from './watch';

export { foodPerDay, waterPerDay } from './feeding';

/** Longest absence that is lived through, in seconds. */
export const AWAY_CAP = 3 * DAY;

/**
 * Moves the clock and everything biological forward by `bioDt` seconds. This is the only place `state.time.bio` changes.
 *
 * All of it happens on the hour (needs, weight, illness, births) or once a day at nine, so the result does not depend on
 * how the time was sliced, and long stretches cost the same per hour as short ones.
 */
export function advance(state: GameState, bioDt: number, rng: Rng, bus: Bus, live: boolean): void {
  run(state, bioDt, rng, bus, live ? LIVE : FAST);
}

export interface Away {
  seconds: number;
  lines: string[];
  /** Whom the lines are most about. */
  ratId: RatId | null;
  /** The rats are not where they were: whoever was out has gone to bed. */
  moved: boolean;
}
/** Gone for longer than this, whoever was out on the bed or the floor went home to the nest. */
const TO_BED = 600;
/** Live through the time since `savedAt` (at most three days, at real pace). Nobody dies, falls ill or conceives. */
export function timeAway(state: GameState, nowMs: number, rng: Rng, bus: Bus): Away {
  const { time } = state;
  const gone = (nowMs - time.savedAt) / 1000;
  const paused = time.speed === 0;
  const seconds = paused ? 0 : clamp(gone, 0, AWAY_CAP);
  time.savedAt = nowMs;
  const any = Object.keys(state.rats).length > 0;
  if (!(seconds > 60)) {
    const still = paused && any && gone > 3 * HOUR;
    return { seconds: 0, lines: still ? ['You had stopped the clock, so nothing has changed for them.'] : [], ratId: null, moved: false };
  }
  const moved = seconds > TO_BED;
  const out = moved ? toBed(state) : [];
  const seen = state.alerts.length ? state.alerts[state.alerts.length - 1]!.id : 0;
  run(state, seconds, rng, bus, AWAY);
  const lines = state.alerts
    .filter(a => a.id > seen && (a.kind === 'birth' || a.kind === 'money'))
    .map(a => a.text)
    .slice(-2);
  // Whoever sat in your hands or on the bed is not there any more.
  if (out.length) lines.push(`${together(out)} ${out.length > 1 ? 'are' : 'is'} back in the cage. Nobody stays out alone for long.`);
  if (gone > AWAY_CAP + DAY) lines.push(`You were away ${Math.round(gone / DAY)} days. For the rats it has only been three.`);
  if (any && seconds > HOUR) lines.push(...greeting(state));
  // Days that flew past when you left should not fly past while you take your coat off.
  if (seconds > HOUR / 4 && time.speed > LIVE_SPEED) time.speed = 10;
  return { seconds, lines: lines.slice(0, 3), ratId: spokesman(state), moved };
}
/** Returns the names of those who were out. */
function toBed(s: GameState): string[] {
  const out: string[] = [];
  const nest = s.items.find(i => i.kind === 'nestBox' && i.zone === 'cage') ?? s.items.find(i => i.zone === 'cage');
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (r.where === 'cage') continue;
    r.where = 'cage';
    if (nest) r.pos = [nest.x, nest.y, nest.z];
    out.push(r.name);
  }
  return out;
}
/** Whoever trusts you most speaks for the rest. */
function spokesman(s: GameState): RatId | null {
  let best: Rat | null = null;
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (ageDays(r, s.time.bio) >= WEANED_DAY && (!best || r.trust > best.trust)) best = r;
  }
  return best?.id ?? null;
}

/** How you find them: whoever trusts you most speaks for the rest. */
function greeting(s: GameState): string[] {
  const rats = Object.values(s.rats).filter(r => ageDays(r, s.time.bio) >= WEANED_DAY);
  if (!rats.length) return [];
  const lines: string[] = [];
  const hungry = rats.filter(r => r.needs.hunger > 0.6);
  const dry = rats.filter(r => r.needs.thirst > 0.6);
  const one = rats.length === 1 ? rats[0]!.name : null;
  if (hungry.length || dry.length) {
    const low = tables(s, fittings(s)).filter(t => t.rats.some(r => hungry.includes(r) || dry.includes(r)));
    // Behind a divider only one side may have run out.
    const where = low.length === 1 && s.housing.divider ? place(s, low[0]!) : '';
    const both = hungry.length > 0 && dry.length > 0;
    const what = both ? 'The food bowl and the water bottle' : hungry.length ? 'The food bowl' : 'The water bottle';
    const all = rats.every(r => hungry.includes(r) || dry.includes(r));
    const short = rats.filter(r => hungry.includes(r) || dry.includes(r)).map(r => r.name);
    const who = one ? `${one} is` : all ? 'Everyone is' : `${together(short)} ${short.length > 1 ? 'are' : 'is'}`;
    lines.push(`${what}${where} ${both ? 'are' : 'is'} empty. ${who} ${hungry.length ? 'hungry' : 'thirsty'} and very glad to see you.`);
  } else {
    const best = rats.reduce((a, b) => (b.trust > a.trust ? b : a));
    if (best.trust > 0.7) {
      atTheBars(best);
      lines.push(`${best.name} heard the door and is waiting at the bars.${one ? '' : ' Everyone did fine without you.'}`);
    } else if (best.trust > 0.4) lines.push(`${best.name} looks up as you come in. ${one ? 'All is' : 'Everyone is'} well.`);
    else lines.push(`${one ?? 'Everyone'} did fine without you.`);
  }
  if (s.housing.beddingClean < 0.3) lines.push('The cage could do with a clean.');
  return lines;
}

/** Up, and at the front of the cage with its nose to the room. */
function atTheBars(r: Rat): void {
  r.pos = [CAGE.x1 - 0.09, CAGE.y + CAGE.bed, CAGE.z + 0.08];
  r.yaw = Math.PI / 2;
  r.needs.sleep = Math.min(r.needs.sleep, 0.2);
}

function run(s: GameState, bioDt: number, rng: Rng, bus: Bus, mode: Mode): void {
  if (!(bioDt > 0) || !Number.isFinite(bioDt)) return;
  const end = s.time.bio + bioDt;
  for (let next = (Math.floor(s.time.bio / HOUR) + 1) * HOUR; next <= end; next += HOUR) {
    s.time.bio = next;
    hour(s, rng, bus, mode);
  }
  s.time.bio = end;
}

// ─────────────────────────────── one hour
function hour(s: GameState, rng: Rng, bus: Bus, mode: Mode): void {
  const bio = s.time.bio,
    clock = Math.round(bio / HOUR) % 24,
    f = fittings(s);
  let any = false;
  for (const _ in s.rats) {
    any = true;
    break;
  }
  if (any) {
    if (mode.routine) routine(s, f, bus);
    s.housing.beddingClean = Math.max(0, s.housing.beddingClean - soiling(s));
    for (const b of f.bowls) b.wear = Math.min(1, b.wear + HOUR / (8 * DAY)); // pellets go stale in about a week
    for (const b of f.bottles) b.wear = Math.min(1, b.wear + HOUR / (12 * DAY)); // algae in the bottle
    const food = mode.live ? foodPerSide(s) : feedHour(s, f, mode, clock);
    for (const id in s.rats) {
      const r = s.rats[id];
      if (r) ratHour(s, r, f, rng, bus, mode);
    }
    if (!mode.safe && (clock >= 20 || clock < 8)) matingHour(s, rng, bus);
    if (clock === 9) daily(s, f, rng, bus, mode);
    let at = tables(s, f, food);
    if (!mode.safe && neighbour(s, at, bus, mode)) at = tables(s, fittings(s));
    watch(s, f, at, clock, bus, mode);
    visits(s, f, at, clock, rng, bus, mode);
    if (!mode.safe) diary(s, clock, bus);
  }
  economyTick(s, rng, bus, mode);
}

/** The keeper's round when days are flying past: top up, change bedding. Uses the real cupboard, so it can run out. */
function routine(s: GameState, f: Fittings, bus: Bus): void {
  for (const b of f.bowls) if (b.amount < BOWL_G * 0.4 || b.wear > 0.6) fillBowl(s, b);
  for (const b of f.bottles) if (b.amount < BOTTLE_ML * 0.4 || b.wear > 0.5) fillBottle(b);
  const h = s.housing;
  if (h.beddingClean < 0.3 && h.bedding !== 'none') {
    const key = BEDDING_STOCK[h.bedding],
      have = s.economy.stock[key] ?? 0;
    if (have >= 1) {
      s.economy.stock[key] = have - 1;
      h.beddingClean = 1;
      bus.emit('changed', { what: 'housing' });
    }
  }
}

/** Rats eat most of their food in the dark, with a snack or two by day. */
const appetite = (clock: number): number => (clock >= 19 || clock < 7 ? 1.55 : 0.45);

/**
 * Statistical living: eat and drink from the real bowls on one's own side of the cage, and let the other needs settle where a healthy life
 * keeps them. Returns the day's food for each side.
 */
function feedHour(s: GameState, f: Fittings, mode: Mode, clock: number): [number, number] {
  const hungerCap = mode.safe ? 0.85 : 1,
    night = clock >= 19 || clock < 7;
  const company: [number, number] = [0, 0];
  const foodDay: [number, number] = [0, 0];
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (ageDays(r, s.time.bio) > 14) company[sideOf(s, r)]++;
  }
  for (const id in s.rats) {
    const r = s.rats[id]!,
      n = r.needs,
      side = sideOf(s, r),
      food = foodPerDay(s, r),
      share = appetite(clock) / 24,
      friends = company[side] > 1;
    foodDay[side] += food;
    const ate = take(f.sides[side].bowls, food * share),
      drank = take(f.sides[side].bottles, waterPerDay(food) * share);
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
  const bio = s.time.bio,
    d = ageDays(r, bio);
  let body = r.weight - litterWeight(r.pregnancy, bio - HOUR); // what is her own of last hour's weight
  if (r.pregnancy && bio >= r.pregnancy.due && (mode.safe || bornNow(s, r, bio))) {
    giveBirth(s, r, rng, bus);
    slow(s, bus, mode);
  }

  // Hunger that lasts is what thins a rat; a late supper is not.
  const hunger = ramp(r.needs.hunger, 0.7, 0.98),
    thirst = ramp(r.needs.thirst, 0.75, 0.98);
  const teeth = r.illness?.kind === 'overgrown-teeth' ? 0.8 * r.illness.severity : 0;
  let starving = Math.max(hunger, 0.8 * thirst, teeth);
  // Pups are fed first, by their mother or by hand; and an absence never does more than make a rat hungry.
  if (d < WEANED_DAY || mode.safe) starving = Math.min(starving, 0.35);
  const target = idealWeight(r, bio, f.wheel);
  if (d < 520 || lifeFraction(r, bio) > 0.75) body += (target - idealWeight(r, bio - HOUR, f.wheel)) * (1 - starving); // still changing
  body += (target - body) * (1 - starving) * (HOUR / (6 * DAY)) - starving * body * 0.034 * (HOUR / DAY) * (body > 0.6 * target ? 1 : 0);
  r.weight = body + litterWeight(r.pregnancy, bio);

  if (r.illness && !mode.safe) {
    illnessHour(r, bio, bus);
    if (!r.illness) s.marks[`well:${r.id}`] = bio;
  }
  // Nothing at all to drink ends a rat in about a week, nothing to eat in about two.
  const grown = !mode.safe && d >= WEANED_DAY,
    failing = grown && r.needs.thirst > 0.985 ? 2.6 : grown && r.needs.hunger > 0.985 ? 4.6 : 0;
  const life = lifeFraction(r, bio),
    well = clamp(1 - burden(r.illness) - 0.45 * starving - 0.22 * ramp(life, 0.8, 1.02) - (s.housing.beddingClean < 0.05 ? 0.12 : 0) - 0.3 * r.coi);
  r.health = clamp(failing ? r.health * (1 - HOUR / (failing * DAY)) : settle(r.health, well, HOUR / (4 * DAY)));
  if (mode.safe) return;

  // Somebody who cares steps in once: when a rat is nearly gone, or has been left weak and ill for six weeks.
  const left = r.health < 0.35 && !!r.illness && !r.illness.treated && bio - r.illness.since > 6 * WEEK;
  if (d >= WEANED_DAY && (r.health < 0.1 || left)) {
    if (firstTime(s, `rescued:${r.id}`, true)) rescue(s, r, f, bus);
    else if (r.health < FADING && endsNow(s, r, bio)) {
      die(s, r, r.illness && r.illness.severity > 0.5 ? 'illness' : 'neglect', bus);
      slow(s, bus, mode);
      return;
    }
  }
  if (bio - r.born >= r.lifespan && endsNow(s, r, bio)) {
    const ill = !!r.illness && !r.illness.treated && r.illness.severity > 0.6;
    die(s, r, ill || bio - r.born < OLD ? 'illness' : 'old age', bus);
    slow(s, bus, mode);
  }
}

function rescue(s: GameState, r: Rat, f: Fittings, bus: Bus): void {
  for (const b of f.bowls) b.amount = Math.max(b.amount, BOWL_G * 0.5);
  for (const b of f.bottles) fillBottle(b);
  r.health = 0.18;
  r.needs.hunger = 0.4;
  r.needs.thirst = 0.3;
  if (r.illness) r.illness.treated = true;
  addReputation(s, -0.12);
  const w = words(r),
    bill = Math.min(EMERGENCY, Math.max(0, Math.floor(s.economy.money)));
  if (bill) pay(s, bus, 'vet', `Emergency vet for ${r.name}`, -bill);
  const vet = `the emergency vet${bill ? `, who sent a bill for $${bill}` : ''}`;
  say(
    bus,
    'health',
    `A neighbour heard how weak ${r.name} was and took ${w.them} to ${vet}. ${w.They} is home, but must eat, drink and rest now.`,
    r.id,
  );
}

// ─────────────────────────────── once a day
/** As far as trust goes in a rat that has only ever seen and heard you: not quite far enough to come and smell a hand. */
export const SIGHT = 0.16;
function daily(s: GameState, f: Fittings, rng: Rng, bus: Bus, mode: Mode): void {
  const bio = s.time.bio,
    crowd = crowding(s);
  for (const id in s.rats) {
    const r = s.rats[id]!;
    weigh(r, bio);
    if (mode.safe) continue;
    // Nothing new starts in the three weeks after a recovery.
    if (!r.illness && !(bio - s.marks[`well:${id}`]! < 3 * WEEK)) {
      const kind = dailyRisk(s, r, f, crowd, rng);
      if (kind) fallIll(r, kind, bio);
    }
    // While days fly past you still sit with them a little: they get used to the sight of you, and no more.
    if (!mode.live && r.trust < SIGHT) r.trust = Math.min(SIGHT, r.trust + 0.004);
  }
  if (!mode.safe) catchMites(s, rng);
  if (!mode.live) {
    socialise(s);
    // Everybody gnaws a little each night: a block lasts a pair most of a year.
    const block = mode.safe ? undefined : s.items.find(i => i.kind === 'chewBlock' && i.zone === 'cage' && i.wear < 1);
    if (block) block.wear = Math.min(1, block.wear + 0.0015 * residents(s));
  }
}

/** Weight book: every three days while growing, every ten when grown. */
function weigh(r: Rat, bio: number): void {
  const last = r.weights[r.weights.length - 1],
    gap = ageDays(r, bio) < 120 ? 3 : 10;
  if (!last || bio - last.bio >= gap * DAY - HOUR) r.weights.push({ bio: Math.round(bio), g: Math.round(r.weight * 10000) / 10 });
}

/** Rats that live together slowly become friends, faster the more social they are. */
function socialise(s: GameState): void {
  const ids = Object.keys(s.rats);
  for (let i = 0; i < ids.length; i++)
    for (let j = 0; j < i; j++) {
      const a = s.rats[ids[i]!]!,
        b = s.rats[ids[j]!]!;
      if (a.where !== 'cage' || b.where !== 'cage' || sideOf(s, a) !== sideOf(s, b)) continue;
      const ab = a.bonds[b.id],
        ba = b.bonds[a.id];
      if (!ab || !ba) {
        bond(a, b, 0, s.time.bio);
        continue;
      }
      const to = 0.35 + 0.5 * ((a.personality.social + b.personality.social) / 2);
      ab.affinity += (to - ab.affinity) * 0.05;
      ba.affinity += (to - ba.affinity) * 0.05;
    }
}
