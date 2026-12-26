import { describe, expect, it } from 'vitest';
import { DAY, HOUR, type HomeRequest, type SoundEvent } from '../src/core/types';
import { advance } from '../src/sim/care';
import { conceive } from '../src/sim/family';
import { fallIll } from '../src/sim/health';
import { sideOf } from '../src/sim/housing';
import { Layout, type Grounds } from '../src/world/layout';
import { kit, type Kit } from './simkit';

const item = (k: Kit, kind: string) => k.s.items.find(i => i.kind === kind)!;
const home = (k: Kit, o: Partial<HomeRequest['wants']> = {}, good = true): string => {
  const id = `q${k.s.next++}`;
  k.s.economy.requests.push({
    id,
    home: 'Test home',
    about: 'x',
    good,
    pays: 25,
    until: k.s.time.bio + 9 * DAY,
    wants: { sex: null, maxAgeDays: 400, minTrust: 0, trick: null, pairs: false, ...o },
  });
  return id;
};

describe('adopting', () => {
  it('moves the rat in, takes the money and says so', () => {
    const k = kit(1),
      l = k.s.economy.listings[0]!,
      m = k.s.economy.money,
      told: string[] = [];
    k.bus.on('adopted', e => told.push(e.id));
    expect(k.cmd.adopt(l.id)).toBeNull();
    expect(k.s.rats[l.rat.id]).toBe(l.rat);
    expect(k.s.economy.money).toBe(m - l.price);
    expect(told).toEqual([l.rat.id]);
    expect(k.cmd.adopt(l.id)).toMatch(/already found a home/);
  });
  it('refuses without money or room', () => {
    const k = kit(1),
      l = k.s.economy.listings[0]!;
    k.s.economy.money = 3;
    expect(k.cmd.adopt(l.id)).toMatch(/costs/);
    expect(k.s.economy.money).toBe(3);
    k.s.economy.money = 500;
    for (let i = 0; i < 4; i++) k.add('f', 100);
    expect(k.cmd.adopt(l.id)).toMatch(/full/);
    expect(k.cmd.upgradeCage()).toBeNull();
    expect(k.cmd.adopt(l.id)).toBeNull();
    expect(k.cmd.upgradeCage()).toMatch(/already/);
  });
});

describe('the shop and the cupboard', () => {
  it('buys, and never goes into debt', () => {
    const k = kit(2),
      food = k.s.economy.stock['food']!;
    expect(k.cmd.buy('food')).toBeNull();
    expect(k.s.economy.stock['food']).toBe(food + 1500);
    expect(k.cmd.buy('gold')).toMatch(/does not sell/);
    expect(k.cmd.buy('food', 0)).toMatch(/between/);
    expect(k.cmd.buy('food', NaN)).toMatch(/between/);
    for (let i = 0; i < 40; i++) k.cmd.buy('wheel');
    expect(k.s.economy.money).toBeGreaterThanOrEqual(0);
    expect(k.cmd.buy('wheel')).toMatch(/costs/);
  });
  it('the food bank makes sure rats can always be fed', () => {
    const k = kit(2);
    k.s.economy.money = 2;
    expect(k.cmd.buy('food')).toMatch(/costs/); // still food in the house
    k.s.economy.stock['food'] = 0;
    item(k, 'foodBowl').amount = 10;
    expect(k.cmd.buy('food')).toBeNull();
    expect(k.s.economy.stock['food']).toBe(1500);
    expect(k.s.economy.money).toBe(0);
    expect(k.cmd.refill(item(k, 'foodBowl').id)).toBeNull();
    expect(item(k, 'foodBowl').amount).toBe(150);
  });
  it('places, moves and puts away without losing or making things', () => {
    const k = kit(3);
    expect(k.cmd.place('rope', 'cage', -2.5, 0.82, -0.15, 0)).toMatch(/none of those/);
    k.cmd.buy('chewBlock', 2);
    expect(k.s.economy.stock['chewBlock']).toBe(2);
    expect(k.cmd.place('chewBlock', 'cage', -2.5, 0.824, 0.15, 0)).toBeNull();
    expect(k.s.economy.stock['chewBlock']).toBe(1);
    const it = k.s.items[k.s.items.length - 1]!;
    expect(k.cmd.move(it.id, -2.45, 0.824, -0.05, 1)).toBeNull();
    expect(k.cmd.move('nope', 0, 0, 0, 0)).toMatch(/not there/);
    expect(k.cmd.move(it.id, NaN, 0, 0, 0)).toMatch(/not a place/);
    expect(k.cmd.store(it.id)).toBeNull();
    expect(k.s.economy.stock['chewBlock']).toBe(2);
    expect(k.cmd.place('chewBlock', 'maze', 0, 0, 0, 0)).toMatch(/does not belong/);
    k.s.economy.money = 100;
    k.cmd.buy('maze');
    expect(k.cmd.place('mazeStart', 'maze', -0.8, 0, 0.3, 0)).toBeNull();
    expect(k.cmd.place('mazeWall', 'maze', -0.4, 0, 0.6, 0)).toBeNull();
    expect(k.s.economy.stock['mazeWall']).toBe(29);
  });
  it('keeps the last bowl and bottle where they are, and gives the food back', () => {
    const k = kit(3),
      bowl = item(k, 'foodBowl'),
      food = k.s.economy.stock['food']!,
      amount = bowl.amount;
    expect(k.cmd.store(bowl.id)).toMatch(/need a food bowl/);
    expect(k.cmd.store(item(k, 'waterBottle').id)).toMatch(/need water/);
    k.cmd.buy('bowl');
    expect(k.cmd.place('foodBowl', 'cage', -2.5, 0.824, -0.12, 0)).toBeNull();
    expect(item(k, 'foodBowl').amount).toBe(amount);
    expect(k.cmd.store(bowl.id)).toBeNull();
    expect(k.s.economy.stock['food']! + k.s.items.find(i => i.kind === 'foodBowl')!.amount).toBeCloseTo(food + amount, 6);
  });
  it('refills, with the sound of it', () => {
    const k = kit(4),
      sounds: SoundEvent[] = [];
    k.bus.on('sound', e => sounds.push(e));
    const b = item(k, 'waterBottle');
    b.amount = 3;
    b.wear = 0.8;
    expect(k.cmd.refill(b.id)).toBeNull();
    expect(b.amount).toBe(250);
    expect(b.wear).toBe(0);
    expect(sounds[0]!.id).toBe('water');
    k.s.economy.stock['food'] = 0;
    item(k, 'foodBowl').amount = 0;
    expect(k.cmd.refill(item(k, 'foodBowl').id)).toMatch(/empty/);
    expect(k.cmd.refill(item(k, 'wheel').id)).toMatch(/does not need/);
  });
  it('cleans with fresh bedding only', () => {
    const k = kit(4);
    k.s.housing.beddingClean = 0.1;
    expect(k.cmd.cleanCage()).toBeNull();
    expect(k.s.housing.beddingClean).toBe(1);
    expect(k.s.economy.stock['beddingPaper']).toBe(1);
    k.cmd.cleanCage();
    expect(k.cmd.cleanCage()).toMatch(/no fresh paper/);
    expect(k.cmd.setBedding('hemp')).toMatch(/no hemp/);
    k.cmd.buy('bedding-hemp');
    expect(k.cmd.setBedding('hemp')).toBeNull();
    expect(k.s.housing.bedding).toBe('hemp');
    expect(k.cmd.setBedding('hemp')).toMatch(/already/);
  });
});

describe('the divider', () => {
  it('keeps grown boys and girls apart, and stops pregnancies', () => {
    const k = kit(5),
      b = k.add('m', 120),
      pup = k.add('m', 20),
      n = k.add('m', 200);
    n.neutered = true;
    expect(k.cmd.setDivider(true)).toBeNull();
    expect(k.cmd.setDivider(true)).toMatch(/already/);
    expect([sideOf(k.s, b), sideOf(k.s, pup), sideOf(k.s, n)]).toEqual([1, 0, 0]);
    for (const r of Object.values(k.s.rats)) if (r.sex === 'f') r.born -= 60 * DAY;
    k.s.economy.stock['food'] = 9000;
    advance(k.s, 30 * DAY, k.rng, k.bus, false);
    expect(Object.values(k.s.rats).some(r => r.pregnancy)).toBe(false);
    k.cmd.setDivider(false);
    k.s.economy.stock['food'] = 9000;
    advance(k.s, 20 * DAY, k.rng, k.bus, false);
    expect(Object.values(k.s.rats).some(r => r.pregnancy) || Object.keys(k.s.rats).length > 5).toBe(true);
  });
});

describe('the vet', () => {
  it('finds, treats and neuters, with reasons when it cannot', () => {
    const k = kit(6),
      r = k.add('m', 150, { name: 'Moss' });
    k.s.economy.money = 200;
    expect(k.cmd.vet('x', 'checkup')).toMatch(/does not live here/);
    expect(k.cmd.vet(r.id, 'treat')).toMatch(/nothing that needs/);
    fallIll(r, 'mites', k.s.time.bio, 0.05);
    expect(k.cmd.vet(r.id, 'checkup')).toBeNull();
    expect(k.heard[k.heard.length - 1]!.text).toMatch(/weighs \d+ g.*scratch/);
    expect(k.cmd.vet(r.id, 'neuter')).toMatch(/must be well/);
    expect(k.cmd.vet(r.id, 'treat')).toBeNull();
    r.illness = null;
    expect(k.cmd.vet(r.id, 'neuter')).toBeNull();
    expect(r.neutered).toBe(true);
    expect(r.illness!.treated).toBe(true);
    expect(k.cmd.vet(r.id, 'neuter')).toMatch(/had that done/);
    expect(k.cmd.vet(k.add('m', 40).id, 'neuter')).toMatch(/too small/);
    expect(k.cmd.vet(k.add('m', 700).id, 'neuter')).toMatch(/risk/);
    const doe = k.add('f', 150);
    conceive(k.s, doe, r, k.rng);
    expect(k.cmd.vet(doe.id, 'neuter')).toMatch(/expecting/);
    for (let i = 0; i < 12; i++) advance(k.s, DAY, k.rng, k.bus, true);
    expect(r.illness).toBeNull();
  });
  it('sees a sick rat even when you are broke, but not every week', () => {
    const k = kit(6),
      a = k.add('f', 150),
      b = k.add('f', 150);
    k.s.economy.money = 5;
    fallIll(a, 'respiratory', 0, 0.6);
    fallIll(b, 'respiratory', 0, 0.6);
    expect(k.cmd.vet(a.id, 'treat')).toBeNull();
    expect(k.s.economy.money).toBe(0);
    expect(a.illness!.treated).toBe(true);
    expect(k.cmd.vet(b.id, 'treat')).toMatch(/costs/);
  });
});

describe('new homes', () => {
  it('checks every wish', () => {
    const k = kit(7),
      r = k.add('f', 100, { trust: 0.5, name: 'Wren' });
    expect(k.cmd.rehome(r.id, 'gone')).toMatch(/elsewhere/);
    expect(k.cmd.rehome(r.id, home(k, { sex: 'm' }))).toMatch(/looking for a male/);
    expect(k.cmd.rehome(r.id, home(k, { maxAgeDays: 90 }))).toMatch(/younger/);
    expect(k.cmd.rehome(r.id, home(k, { minTrust: 0.8 }))).toMatch(/easier with people/);
    expect(k.cmd.rehome(r.id, home(k, { trick: 'spin' }))).toMatch(/spin/);
    expect(k.cmd.rehome(k.add('f', 30).id, home(k))).toMatch(/too young/);
    fallIll(r, 'mites', 0, 0.4);
    expect(k.cmd.rehome(r.id, home(k))).toMatch(/not well/);
    r.illness = null;
    const m = k.s.economy.money,
      rep = k.s.economy.reputation,
      q = home(k);
    expect(k.cmd.rehome(r.id, q)).toBeNull();
    expect(k.s.rats[r.id]).toBeUndefined();
    expect(k.s.gone[r.id]!.how).toBe('rehomed');
    expect(k.s.economy.money).toBe(m + 25);
    expect(k.s.economy.reputation).toBeGreaterThan(rep);
    expect(k.s.economy.requests.some(x => x.id === q)).toBe(false);
  });
  it('says at the door what happens at the door: how it settled in comes in a letter, days later', () => {
    for (let seed = 1; seed < 13; seed++) {
      const k = kit(seed);
      k.cmd.rehome(k.add('f', 100, { trust: 0.5 }).id, home(k));
      const said = k.heard.find(a => / moved in with /.test(a.text))!.text;
      expect(said).not.toMatch(/rang|write that|sent|asleep|by now|the same night/);
    }
  });
  it('sends friends together, and a poor home costs your good name', () => {
    const k = kit(7),
      a = k.add('m', 100),
      b = k.add('m', 100);
    a.bonds[b.id] = { affinity: 0.9, dominance: 0, met: 0 };
    expect(k.cmd.rehome(a.id, home(k, { pairs: true }))).toBeNull();
    expect(k.s.rats[b.id]).toBeUndefined();
    const rep = k.s.economy.reputation,
      c = k.add('f', 100);
    expect(k.cmd.rehome(c.id, home(k, {}, false))).toBeNull();
    expect(k.s.economy.reputation).toBeLessThan(rep - 0.1);
  });
});

describe('small things', () => {
  it('renames, sets time, lamps, curtains, reads alerts', () => {
    const k = kit(8),
      id = Object.keys(k.s.rats)[0]!,
      what: string[] = [];
    k.bus.on('changed', e => what.push(e.what));
    expect(k.cmd.rename(id, '  Dame Judi ')).toBeNull();
    expect(k.s.rats[id]!.name).toBe('Dame Judi');
    expect(k.cmd.rename(id, '   ')).toMatch(/needs a name/);
    k.cmd.setSpeed(1440);
    expect(k.s.time.speed).toBe(1440);
    k.cmd.setSpeed(7 as never);
    expect(k.s.time.speed).toBe(1440);
    k.cmd.setLamp('ceiling', true);
    expect(k.s.room.lamps.ceiling).toBe(true);
    k.cmd.setCurtains(4);
    expect(k.s.room.curtains).toBe(1);
    k.cmd.setCurtains(NaN);
    expect(k.s.room.curtains).toBe(1);
    k.bus.emit('alert', { kind: 'info', text: 'hello', ratId: null });
    expect(k.s.alerts[0]).toMatchObject({ text: 'hello', read: false, bio: k.s.time.bio });
    k.cmd.readAlerts();
    expect(k.s.alerts.every(a => a.read)).toBe(true);
    expect(what).toContain('rats');
    expect(what).toContain('time');
  });
  it('shows need a rat that can be shown', () => {
    const k = kit(8);
    expect(k.cmd.enterShow(k.add('f', 40).id)).toMatch(/too young/);
    expect(k.cmd.enterShow(k.add('f', 100, { trust: 0.1 }).id)).toMatch(/trust/);
    for (let i = 0; i < 3; i++) expect(k.cmd.enterShow(k.add('f', 100, { trust: 0.8 }).id)).toBeNull();
    expect(k.cmd.enterShow(k.add('f', 100, { trust: 0.8 }).id)).toMatch(/three/);
    advance(k.s, HOUR, k.rng, k.bus, true);
  });
});

describe('the first evening', () => {
  it('two sisters nine weeks old, a cage where everything fits as placed, half past five', () => {
    for (let seed = 1; seed < 30; seed++) {
      const { s } = kit(seed),
        [a, b] = Object.values(s.rats),
        items = s.items.map(i => ({ ...i }));
      expect(Object.keys(s.rats).length).toBe(2);
      expect((s.time.bio / HOUR) % 24).toBe(17.5);
      expect([a!.sex, b!.sex, a!.source, a!.motherId]).toEqual(['f', 'f', 'rescue', b!.motherId]);
      expect((s.time.bio - a!.born) / DAY).toBeCloseTo(63, 5);
      expect(a!.bonds[b!.id]!.affinity).toBeGreaterThan(0.7);
      expect(a!.coat.name).not.toBe(b!.coat.name);
      expect(a!.name).not.toBe(b!.name);
      expect(a!.weight).toBeGreaterThan(0.14);
      expect(a!.weight).toBeLessThan(0.27);
      expect(new Layout({} as Grounds).all(s.items, s.housing).length).toBe(s.items.length);
      s.items.forEach((i, k) => expect(Math.hypot(i.x - items[k]!.x, i.z - items[k]!.z), i.kind).toBeLessThan(0.005));
    }
  });
});
