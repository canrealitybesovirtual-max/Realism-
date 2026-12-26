import { DAY, SPEEDS, type Bus, type Commands, type GameState, type ItemKind, type LampId, type PlacedItem, type Rat, type Rng } from '../core/types';
import { SCREEN } from '../core/tv';
import { CAGE, CAPACITY, ZONES } from '../world/kinds';
import { along, within } from '../world/aboard';
import { halfOf } from '../world/divide';
import { nestDoor } from '../world/lid';
import { again, recordAlerts, say } from './alerts';
import { BEDDING_STOCK, BOWL_G, CATALOG, catalogEntry, VET_CHECKUP, VET_NEUTER, VET_TREAT, type StockKey } from './catalog';
import { fillBottle, fillBowl, supplies, tables } from './feeding';
import { addReputation, pay, showBar } from './economy';
import { depart, nursing, trickWord } from './family';
import { give } from './giving';
import { signOf, fallIll, words } from './health';
import { CAGE_LIMIT, fittings, residents, sideOf } from './housing';
import { ageDays, clamp, EYES_DAY, frameWeight, MONTH, ownWeight, WEEK } from './lifecycle';
import { expectNews } from './letters';
import { cleanName } from './names';
import { newId } from './rats';
import { aboardOf, fits, homeless, shareHalves } from './shares';

/** Things that hold something, and come back to the cupboard as pieces. */
const START_AMOUNT = (kind: ItemKind): number => (kind === 'foodBowl' || kind === 'waterBottle' ? 0 : (CAPACITY[kind] ?? 1));
/** Where each lamp is switched, for the ear. */
const SWITCH_AT: Record<LampId, [number, number, number]> = {
  pendant: [0.9, 1.0, -1.48],
  ceiling: [0.235, 1.1, 1.539],
  vanity: [-2.62, 0.93, -1.66],
};
const NO_RAT = 'That rat does not live here.';
/** At the door, when they come for it. (Letters come later: `letters.ts`.) */
const FAREWELL: readonly ((them: string) => string)[] = [
  () => 'They brought a carrier with a fleece hat in it.',
  () => 'They took a little of your bedding along, so that the nest will smell of home.',
  them => `They wrote down everything you told them about ${them}.`,
  () => 'They promised to send news, and a picture.',
  () => 'A hammock is waiting there, and a bowl of peas.',
  them => `They could not take their eyes off ${them}.`,
];

/**
 * Everything the player can ask for. Installs the listener that writes alerts into the save, so make one per session.
 * `now` is the wall clock in milliseconds.
 */
export function createCommands(getState: () => GameState, bus: Bus, rng: Rng, now: () => number): Commands {
  recordAlerts(getState, bus);
  const changed = (what: 'rats' | 'items' | 'housing' | 'economy' | 'settings' | 'time') => bus.emit('changed', { what });
  const stockOf = (s: GameState, k: StockKey): number => s.economy.stock[k] ?? 0;
  const addStock = (s: GameState, k: StockKey, n: number): void => {
    s.economy.stock[k] = Math.max(0, Math.round((stockOf(s, k) + n) * 100) / 100);
  };
  const short = (s: GameState, price: number): string | null =>
    s.economy.money >= price ? null : `That costs $${price} and you have $${Math.floor(s.economy.money)}.`;
  const item = (s: GameState, id: string): PlacedItem | undefined => s.items.find(i => i.id === id);
  /** Out of the cage and into the cupboard. */
  const putBack = (s: GameState, it: PlacedItem): void => {
    s.items = s.items.filter(i => i !== it);
    if (it.kind === 'foodBowl') {
      if (it.wear <= 0.6) addStock(s, 'food', it.amount);
      addStock(s, 'foodBowl', 1);
    }
    // Half-eaten treats and chewed paper go in the bin.
    else if (it.kind === 'treat' || it.kind === 'nesting' ? it.amount >= 0.95 * START_AMOUNT(it.kind) : it.wear < 1) addStock(s, it.kind, 1);
  };
  /** The cage was fitted out anew: what has no room in it now goes into the cupboard, and the player is told. */
  const clearOut = (s: GameState): void => {
    for (const it of homeless(s)) {
      const name = CATALOG.find(c => c.gives[it.kind])?.name.toLowerCase();
      putBack(s, it);
      if (name) say(bus, 'info', `There is no room left in the cage for the ${name}. It is back in the cupboard.`);
    }
  };

  const commands: Commands = {
    adopt(listingId) {
      const s = getState(),
        e = s.economy,
        l = e.listings.find(x => x.id === listingId);
      if (!l) return 'That rat has already found a home.';
      const poor = short(s, l.price);
      if (poor) return poor;
      const limit = CAGE_LIMIT[s.housing.cage];
      if (residents(s) + 1 > limit) {
        const next = s.housing.cage === 'standard' ? 'Add the second storey first.' : 'Find some of them good homes first.';
        return `Your cage suits ${limit} grown rats and it is full. ${next}`;
      }
      const r = l.rat,
        nest = s.items.find(i => i.zone === 'cage' && i.kind === 'nestBox') ?? s.items.find(i => i.zone === 'cage');
      e.listings = e.listings.filter(x => x !== l);
      for (const x of e.listings) if (x.bondedWith === l.id) x.bondedWith = null;
      // Time passed while the listing was up: the rat grew too, and arrives with today's date.
      r.weight *= frameWeight(r.sex, r.adultWeight, ageDays(r, s.time.bio)) / frameWeight(r.sex, r.adultWeight, ageDays(r, r.acquired));
      r.acquired = s.time.bio;
      r.where = 'cage';
      if (nest) r.pos = [nest.x, nest.y, nest.z];
      r.needs.safety = 0.8;
      s.rats[r.id] = r;
      pay(s, bus, 'adopt', `Adopted ${r.name}`, -l.price);
      bus.emit('adopted', { id: r.id });
      changed('rats');
      return null;
    },

    buy(sku, qty = 1) {
      const s = getState(),
        c = catalogEntry(sku),
        n = Math.floor(qty);
      if (!c) return 'The shop does not sell that.';
      if (!(n >= 1 && n <= 20)) return 'Order between one and twenty at a time.';
      if (sku === 'cage-tall') return commands.upgradeCage();
      let price = c.price * n;
      if (s.economy.money < price) {
        // Nobody's rats go hungry for lack of money: the rescue's food bank covers a bag when the house is empty.
        const u = supplies(s);
        if (sku !== 'food' || stockOf(s, 'food') > 0 || u.bowls > 2 * u.foodDay) return short(s, price);
        price = Math.min(c.price, Math.max(0, Math.floor(s.economy.money)));
        addStock(s, 'food', c.gives.food!);
        pay(s, bus, 'supplies', `${c.name} (rescue food bank)`, -price);
        say(bus, 'money', 'The rescue food bank made up the price of a bag of pellets.');
        return null;
      }
      for (const [k, v] of Object.entries(c.gives) as [StockKey, number][]) addStock(s, k, v * n);
      pay(s, bus, 'supplies', n > 1 ? `${n} x ${c.name}` : c.name, -price);
      return null;
    },

    place(kind, zone, x, y, z, yaw, variant = 0) {
      const s = getState();
      if (!ZONES[kind]?.includes(zone)) return 'It does not belong there.';
      if (![x, y, z, yaw].every(Number.isFinite)) return 'That is not a place.';
      if (stockOf(s, kind) < 1) return 'You have none of those in the cupboard.';
      if (kind === 'mazeStart' || kind === 'mazeGoal') if (s.items.some(i => i.kind === kind)) return 'The maze already has one.';
      const it: PlacedItem = { id: '', kind, zone, x, y, z, yaw, wear: 0, amount: START_AMOUNT(kind), variant };
      if (!fits(s, it)) return 'There is no room for that in the cage.';
      it.id = newId(s, 'i');
      addStock(s, kind, -1);
      if (kind === 'foodBowl') fillBowl(s, it);
      else if (kind === 'waterBottle') fillBottle(it);
      s.items.push(it);
      changed('items');
      return null;
    },

    move(itemId, x, y, z, yaw) {
      const s = getState(),
        it = item(s, itemId);
      if (!it) return GONE;
      const to = spotFor(s, it, { x, y, z, yaw });
      if (typeof to === 'string') return to;
      // What lies in a nest box goes with it.
      for (const i of within(it, s.items)) Object.assign(i, along(it, to, i));
      Object.assign(it, { x: to.x, y: to.y, z: to.z, yaw: to.yaw }, to.rise === undefined ? {} : { rise: to.rise });
      changed('items');
      return null;
    },

    store(itemId) {
      const s = getState(),
        it = item(s, itemId);
      if (!it) return GONE;
      const no = small(s, it) ?? lastOne(s, it);
      if (no) return no;
      for (const i of within(it, s.items)) putBack(s, i);
      putBack(s, it);
      changed('items');
      return null;
    },

    check(itemId, to) {
      const s = getState(),
        it = item(s, itemId);
      if (!it) return GONE;
      if (!to) return small(s, it) ?? lastOne(s, it);
      const spot = spotFor(s, it, to);
      return typeof spot === 'string' ? spot : null;
    },

    refill(itemId, ask = false) {
      const s = getState(),
        it = item(s, itemId);
      if (!it) return 'It is not there any more.';
      if (it.kind === 'waterBottle') {
        if (ask) return null;
        fillBottle(it);
        bus.emit('sound', { id: 'water', pos: [it.x, it.y, it.z], gain: 0.5, pitch: 1 });
      } else if (it.kind === 'foodBowl') {
        if (it.amount > BOWL_G - 1 && it.wear < 0.6) return 'The bowl is already full.';
        if (stockOf(s, 'food') <= 0) return 'The food bag is empty. Order more pellets on the laptop.';
        if (ask) return null;
        fillBowl(s, it);
        bus.emit('sound', { id: 'pour', pos: [it.x, it.y, it.z], gain: 0.6, pitch: 1 });
      } else if (it.kind === 'nestBox') {
        if (stockOf(s, 'nesting') < 1) return 'You have no nesting paper left.';
        if (ask) return null;
        // From above it falls in the middle, else it is pushed in through the doorway.
        const at = it.lid ? it : nestDoor(it);
        return commands.place('nesting', it.zone, (it.x + at.x) / 2, it.y, (it.z + at.z) / 2, it.yaw);
      } else return 'That does not need filling.';
      changed('items');
      return null;
    },

    cleanCage() {
      const s = getState(),
        h = s.housing;
      if (h.bedding !== 'none') {
        const key = BEDDING_STOCK[h.bedding];
        if (stockOf(s, key) < 1) return `You have no fresh ${h.bedding} bedding. Order some first.`;
        addStock(s, key, -1);
      }
      h.beddingClean = 1;
      // Stale pellets and chewed-up paper leave with the bedding.
      for (const i of s.items) if (i.kind === 'foodBowl' && i.wear > 0.6) fillBowl(s, i);
      s.items = s.items.filter(i => !(i.zone === 'cage' && i.kind === 'nesting' && i.amount < 0.25 * START_AMOUNT('nesting')));
      bus.emit('sound', { id: 'rustle', pos: [CAGE.x, CAGE.y + 0.05, CAGE.z], gain: 0.6, pitch: 0.9, surface: 'bedding' });
      changed('housing');
      return null;
    },

    setBedding(kind) {
      const s = getState(),
        h = s.housing;
      if (h.bedding === kind) return 'That is already in the cage.';
      if (kind !== 'none') {
        if (stockOf(s, BEDDING_STOCK[kind]) < 1) return `You have no ${kind} bedding. Order some first.`;
        addStock(s, BEDDING_STOCK[kind], -1);
      }
      h.bedding = kind;
      h.beddingClean = 1;
      clearOut(s);
      bus.emit('sound', { id: 'rustle', pos: [CAGE.x, CAGE.y + 0.05, CAGE.z], gain: 0.6, pitch: 0.9, surface: 'bedding' });
      changed('housing');
      return null;
    },

    upgradeCage() {
      const s = getState(),
        c = catalogEntry('cage-tall')!;
      if (s.housing.cage === 'tall') return 'The second storey is already fitted.';
      const poor = short(s, c.price);
      if (poor) return poor;
      s.housing.cage = 'tall';
      clearOut(s);
      pay(s, bus, 'supplies', c.name, -c.price);
      changed('housing');
      return null;
    },

    setDivider(on) {
      const s = getState();
      if (s.housing.divider === on) return on ? 'The divider is already in.' : 'The divider is already out.';
      const lacking = on ? shareHalves(s) : null;
      if (lacking) return lacking;
      s.housing.divider = on;
      if (on) {
        clearOut(s);
        changed('items');
        const sides: Rat[][] = [[], []];
        for (const id in s.rats) sides[sideOf(s, s.rats[id]!)]!.push(s.rats[id]!);
        for (const side of sides) {
          const one = side[0];
          if (!one || side.length > 1 || Object.keys(s.rats).length < 2 || !again(s, `apart:${one.id}`, 4 * WEEK)) continue;
          say(bus, 'social', `${one.name} is alone on one side of the divider. That is fine for a few weeks, not for good.`, one.id);
        }
      }
      changed('housing');
      return null;
    },

    vet(id, service) {
      const s = getState(),
        r = s.rats[id];
      if (!r) return NO_RAT;
      const w = words(r),
        bio = s.time.bio,
        d = ageDays(r, bio);
      if (service === 'checkup') {
        const poor = short(s, VET_CHECKUP);
        if (poor) return poor;
        pay(s, bus, 'vet', `Check-up for ${r.name}`, -VET_CHECKUP);
        say(bus, 'health', findings(r, bio), id);
        return null;
      }
      if (service === 'treat') {
        const ill = r.illness;
        if (!ill) return `${r.name} has nothing that needs treating.`;
        if (ill.treated) return `${r.name} is already being treated.`;
        const full = VET_TREAT[ill.kind],
          price = Math.min(full, Math.max(0, Math.floor(s.economy.money)));
        // The clinic's hardship fund: a sick rat is always seen, at most once in two weeks for less than the full price.
        if (price < full && bio - (s.marks['hardship'] ?? -Infinity) < 2 * WEEK) return short(s, full);
        if (price < full) {
          s.marks['hardship'] = bio;
          say(bus, 'money', `The clinic's hardship fund paid $${full - price} of the bill.`);
        }
        ill.treated = true;
        pay(s, bus, 'vet', `Treatment for ${r.name}`, -price);
        say(
          bus,
          'health',
          {
            respiratory: `${r.name} has antibiotics for the next two weeks, hidden in banana.`,
            mites: `${r.name} had drops on the back of the neck. The cage-mates were checked too.`,
            'overgrown-teeth': `${r.name}'s teeth are trimmed. A chew block will keep them right.`,
            lump: `The lump came away cleanly. ${r.name} has a few stitches and needs quiet.`,
            injury: `${r.name}'s sore spot is cleaned and covered.`,
          }[ill.kind],
          id,
        );
        if (ill.kind === 'mites') for (const o in s.rats) if (s.rats[o]!.illness?.kind === 'mites') s.rats[o]!.illness!.treated = true;
        changed('rats');
        return null;
      }
      if (r.neutered) return `${r.name} has had that done.`;
      if (d < 90) return `${r.name} is too small for an operation. Three months is the youngest.`;
      if (r.pregnancy) return `${r.name} is expecting.`;
      if (nursing(s, r)) return `${r.name} is feeding pups.`;
      if (r.illness || r.health < 0.6) return `${r.name} must be well before an operation.`;
      if (bio - r.born > 20 * MONTH) return `At ${w.their} age an anaesthetic would be a bigger risk than leaving things be.`;
      const poor = short(s, VET_NEUTER);
      if (poor) return poor;
      r.neutered = true;
      fallIll(r, 'injury', bio, 0.3);
      r.illness!.treated = true;
      pay(s, bus, 'vet', `${r.sex === 'f' ? 'Spay' : 'Neuter'} for ${r.name}`, -VET_NEUTER);
      changed('rats');
      return null;
    },

    rename(id, name) {
      const r = getState().rats[id],
        n = cleanName(name);
      if (!r) return NO_RAT;
      if (!n) return 'Every rat needs a name.';
      r.name = n;
      changed('rats');
      return null;
    },

    rehome(id, requestId) {
      const s = getState(),
        r = s.rats[id],
        q = s.economy.requests.find(x => x.id === requestId);
      if (!r) return NO_RAT;
      if (!q) return 'They have found a rat elsewhere.';
      const bio = s.time.bio,
        w = words(r),
        wants = q.wants;
      const ready = notReady(s, r);
      if (ready) return ready;
      if (wants.sex && wants.sex !== r.sex) return `They are looking for a ${wants.sex === 'f' ? 'female' : 'male'}.`;
      if (ageDays(r, bio) > wants.maxAgeDays) return `They hoped for somebody younger than ${Math.round(wants.maxAgeDays / 30.44)} months.`;
      if (r.trust < wants.minTrust)
        return `They want a rat who is easier with people. Spend more time with ${w.their === 'her' ? 'her' : 'him'} first.`;
      if (wants.trick && (r.skills[wants.trick]?.level ?? 0) < 0.65) return `They hope for a rat who can ${trickWord(wants.trick)} without fail.`;
      const going = [r];
      if (wants.pairs) {
        const friend = Object.values(s.rats)
          .filter(o => o !== r && o.sex === r.sex && !notReady(s, o) && ageDays(o, bio) <= wants.maxAgeDays && o.trust >= wants.minTrust * 0.8)
          .sort((a, b) => (r.bonds[b.id]?.affinity ?? 0) - (r.bonds[a.id]?.affinity ?? 0))[0];
        if (!friend) return `They want two friends of the same sex, and nobody else here is ready to go with ${r.name}.`;
        going.push(friend);
      }
      s.economy.requests = s.economy.requests.filter(x => x !== q);
      const names = going.map(g => g.name).join(' and ');
      for (const g of going) {
        depart(s, g, 'rehomed');
        expectNews(s, g.id, q.good, rng);
        bus.emit('rehomed', { id: g.id });
      }
      pay(s, bus, 'rehome', `${names} to ${q.home}`, q.pays);
      addReputation(s, q.good ? 0.04 + 0.05 * clamp(r.trust) : -0.18);
      const them = going.length > 1 ? 'them' : w.them;
      say(
        bus,
        q.good ? 'info' : 'social',
        q.good
          ? `${names} moved in with ${q.home}. ${rng.pick(FAREWELL)(them)}`
          : `${names} left with ${q.home}. Word gets round about where your rats end up, and it does you no credit.`,
      );
      const left = Object.values(s.rats);
      if (left.length === 1) say(bus, 'social', `${left[0]!.name} is alone now, and needs company.`, left[0]!.id);
      changed('rats');
      return null;
    },

    enterShow(id) {
      const s = getState(),
        r = s.rats[id],
        show = s.economy.shows;
      if (!r) return NO_RAT;
      if (show.entered.includes(id)) return `${r.name} is already entered.`;
      if (show.entered.length >= 3) return 'You can carry three rats to a show, no more.';
      const bar = showBar(r, s.time.bio);
      if (bar) return bar;
      show.entered.push(id);
      delete s.marks['unanswered'];
      changed('economy');
      return null;
    },

    give(dollars) {
      return give(getState(), bus, dollars);
    },

    setSpeed(v) {
      const s = getState();
      if (!SPEEDS.includes(v) || s.time.speed === v) return;
      s.time.speed = v;
      s.time.savedAt = now();
      changed('time');
    },
    setLamp(id, on) {
      const s = getState();
      if (s.room.lamps[id] === on) return;
      s.room.lamps[id] = on;
      bus.emit('sound', { id: 'switch', pos: SWITCH_AT[id], gain: 0.6, pitch: on ? 1.05 : 0.95 });
      changed('settings');
    },
    setTv(on, channel) {
      const { tv } = getState().room;
      if (tv.on === on && (channel ?? tv.channel) === tv.channel) return;
      tv.on = on;
      if (channel !== undefined) tv.channel = channel;
      bus.emit('sound', { id: 'type', pos: [SCREEN.x, SCREEN.y, SCREEN.z], gain: 0.5, pitch: on ? 1.2 : 0.9 });
      changed('settings');
    },
    setCurtains(open) {
      if (Number.isFinite(open)) getState().room.curtains = clamp(open);
    },
    readAlerts() {
      for (const a of getState().alerts) a.read = true;
    },
  };
  return commands;
}

const GONE = 'It is not there any more.';
/** Where a thing ends up that is to go there, or why it may not. */
function spotFor(s: GameState, it: PlacedItem, to: { x: number; y: number; z: number; yaw: number }): PlacedItem | string {
  if (![to.x, to.y, to.z, to.yaw].every(Number.isFinite)) return 'That is not a place.';
  const no = small(s, it);
  if (no) return no;
  const { rise: _rise, held: _held, ...rest } = it,
    trial: PlacedItem = { ...rest, ...to };
  if (!fits(s, trial, within(it, s.items))) return 'It does not fit there.';
  return (s.housing.divider && halfOf(trial.z) !== halfOf(it.z) && lastOne(s, it)) || trial;
}
/** Pups whose eyes are still shut are not carried about in their nest, nor is it taken from over them. */
function small(s: GameState, it: PlacedItem): string | null {
  if (!aboardOf(s, it).some(r => ageDays(r, s.time.bio) < EYES_DAY + 2)) return null;
  return 'There are pups in there, too small yet to be moved about. Leave it as it is until their eyes are open.';
}

/** The last bowl or bottle that somebody eats or drinks from stays where it is. Says why, or null when it may go. */
function lastOne(s: GameState, it: PlacedItem): string | null {
  if (it.zone !== 'cage' || (it.kind !== 'foodBowl' && it.kind !== 'waterBottle')) return null;
  const what = it.kind === 'foodBowl' ? 'bowls' : 'bottles';
  const t = tables(s, fittings(s)).find(x => x.larder[what].includes(it));
  if (!t || t.larder[what].length > 1) return null;
  const who = s.housing.divider ? 'The rats on that side' : 'They';
  return it.kind === 'foodBowl' ? `${who} need a food bowl. Put another in first.` : `${who} need water. Hang another bottle first.`;
}

/** Why a rat should not leave home yet, or null. */
export function notReady(s: GameState, r: Rat): string | null {
  const w = words(r);
  if (ageDays(r, s.time.bio) < 42) return `${r.name} is too young to leave. Six weeks is the earliest.`;
  if (r.pregnancy) return `${r.name} is expecting and must stay until her pups are grown.`;
  if (nursing(s, r)) return `${r.name} is still feeding pups.`;
  if (r.illness || r.health < 0.6) return `${r.name} is not well. ${w.They} should be better before a move.`;
  return null;
}

/** What the vet says at a check-up: body condition, the illness if any (found early), age. */
export function findings(r: Rat, bio: number): string {
  const w = words(r),
    d = ageDays(r, bio),
    fit = ownWeight(r, bio) / frameWeight(r.sex, r.adultWeight, d);
  const out = [
    `${r.name} weighs ${Math.round(r.weight * 1000)} g, ${fit < 0.82 ? 'which is too thin' : fit < 0.92 ? 'a little lean' : fit > 1.14 ? `more than ${w.they} should` : 'just right'}.`,
  ];
  const sign = signOf(r);
  if (sign && !r.illness!.treated) out.push(`${sign} Treatment now would be wise.`);
  else if (r.illness) out.push('Healing as it should.');
  else out.push('Lungs clear, teeth straight, coat clean.');
  if (r.pregnancy && bio - r.pregnancy.conceived > 10 * DAY)
    out.push(
      `She is expecting, about ${r.pregnancy.litter < 7 ? 'a small litter' : r.pregnancy.litter < 12 ? 'a good-sized litter' : 'a very full house'}.`,
    );
  if (bio - r.born > 20 * MONTH) out.push(`An old rat now. Keep ${w.they === 'she' ? 'her' : 'him'} warm and everything within easy reach.`);
  return out.join(' ');
}
