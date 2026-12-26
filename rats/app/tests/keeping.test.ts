/** Looking after them: both sides of a divided cage, rats left out, hunger and who steps in, visits, letters, coming back. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DAY, HOUR, type Alert, type GameState, type HomeRequest, type Rat } from '../src/core/types';
import { takeOver } from '../src/save/windows';
import { advance, timeAway } from '../src/sim/care';
import { bedOf, deedsOf } from '../src/sim/diary';
import { die } from '../src/sim/family';
import { fallIll } from '../src/sim/health';
import { fittings, sideOf } from '../src/sim/housing';
import { MONTH } from '../src/sim/lifecycle';
import { VISIT_EVERY } from '../src/sim/visits';
import { halfOf } from '../src/world/divide';
import { kit, type Kit } from './simkit';

// Whole lives are lived here, often on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const LONG = 120_000;
const all = (k: Kit, kind: string) => k.s.items.filter(i => i.kind === kind && i.zone === 'cage');
const said = (k: Kit, about: RegExp) => k.heard.filter(a => about.test(a.text));
const refill = (k: Kit): void => {
  for (const i of k.s.items) {
    if (i.kind === 'foodBowl') Object.assign(i, { amount: 150, wear: 0 });
    if (i.kind === 'waterBottle') Object.assign(i, { amount: 250, wear: 0 });
  }
  k.s.housing.beddingClean = 1;
};

describe('a divided cage', () => {
  it('gives each side a bowl and a bottle, from the cupboard', () => {
    const k = kit(5);
    const buck = k.add('m', 200, { name: 'Harvey' });
    expect(k.cmd.setDivider(true)).toBeNull();
    for (const kind of ['foodBowl', 'waterBottle']) {
      expect(
        all(k, kind)
          .map(i => halfOf(i.z))
          .sort(),
      ).toEqual([0, 1]);
      expect(all(k, kind).every(i => i.amount > 50)).toBe(true);
      expect(k.s.economy.stock[kind]).toBe(0);
    }
    const f = fittings(k.s);
    expect(sideOf(k.s, buck)).toBe(1);
    expect(halfOf(f.sides[1].bowls[0]!.z)).toBe(0);
  });
  it('is refused in plain words when one side would go without', () => {
    const k = kit(5);
    k.s.economy.stock['waterBottle'] = 0;
    const items = JSON.stringify(k.s.items);
    expect(k.cmd.setDivider(true)).toMatch(/no water. Get a second bottle first/);
    expect(k.s.housing.divider).toBe(false);
    expect(JSON.stringify(k.s.items)).toBe(items);
  });
  it('keeps the only bottle of a side on that side', () => {
    const k = kit(5);
    k.add('m', 200);
    k.cmd.setDivider(true);
    const mine = all(k, 'waterBottle').find(i => halfOf(i.z) === 0)!;
    expect(k.cmd.store(mine.id)).toMatch(/on that side need water/);
    expect(k.cmd.move(mine.id, mine.x, mine.y, 0.8, mine.yaw)).toMatch(/on that side need water|does not fit/);
    expect(halfOf(mine.z)).toBe(0);
  });
  it('a side with nothing starves the same at every speed, and is spoken of at once', () => {
    for (const live of [false, true]) {
      const k = kit(5);
      const buck = k.add('m', 200, { name: 'Harvey' });
      k.s.housing.divider = true; // an older save, from before both sides were looked after
      const [doe] = Object.values(k.s.rats);
      const was = buck.needs.thirst;
      for (let h = 0; h < 20; h++) advance(k.s, HOUR, k.rng, k.bus, live);
      expect(said(k, /There is no food bowl on Harvey's side/).length).toBe(1);
      expect(said(k, /There is no water bottle on Harvey's side/).length).toBeGreaterThan(0);
      if (live) continue;
      expect(buck.needs.thirst).toBeGreaterThan(was + 0.4);
      expect(doe!.needs.thirst).toBeLessThan(0.4);
    }
  });
  it('without food on one side the neighbour lends what is missing', () => {
    const k = kit(5);
    k.add('m', 200);
    k.s.housing.divider = true;
    k.s.economy.stock['foodBowl'] = 0;
    k.s.economy.stock['waterBottle'] = 0;
    for (let d = 0; d < 4; d++) advance(k.s, DAY, k.rng, k.bus, false);
    expect(said(k, /she lent you hers/).length).toBe(1);
    const f = fittings(k.s);
    for (const side of f.sides) expect([side.bowls.length, side.bottles.length]).toEqual([1, 1]);
  });
});

describe('out of the cage', () => {
  it('nobody on the maze board or the bed is told to hang another bottle', () => {
    for (const where of ['maze', 'bed', 'floor', 'shoulder'] as const) {
      const k = kit(4);
      const [r] = Object.values(k.s.rats);
      r!.where = where;
      r!.needs.thirst = 0.98;
      r!.needs.hunger = 0.98;
      for (let h = 0; h < 12; h++) advance(k.s, HOUR, k.rng, k.bus, true);
      const mine = k.heard.filter(a => a.ratId === r!.id).map(a => a.text);
      expect(mine.some(t => /Carry her home/.test(t))).toBe(true);
      expect(mine.some(t => /turn at the bottle|pushed away/.test(t))).toBe(false);
    }
  });
});

describe('going without', () => {
  const empty = (k: Kit): void => {
    k.s.economy.stock = {};
    for (const i of all(k, 'foodBowl')) i.amount = 0;
  };
  it('a neighbour helps once, the rescue rings, then takes them in: nobody dies of it', () => {
    for (let seed = 1; seed < 7; seed++) {
      const k = kit(seed);
      const ours = Object.keys(k.s.rats);
      let helped = 0;
      let taken = 0;
      for (let d = 1; d < 40 && !taken; d++) {
        advance(k.s, DAY, k.rng, k.bus, false);
        if (!helped || said(k, /Your neighbour/).length) empty(k);
        if (!helped && said(k, /Your neighbour/).length) helped = d;
        if (said(k, /came and took/).length) taken = d;
      }
      expect(helped).toBeGreaterThanOrEqual(3);
      expect(helped).toBeLessThan(6);
      expect(taken - helped).toBeGreaterThan(4);
      expect(taken).toBeLessThan(15);
      expect(said(k, /Ruth from the rescue rang/).length).toBe(1);
      expect(k.s.memorials).toEqual([]);
      expect(Object.keys(k.s.rats)).toEqual([]);
      for (const id of ours) expect(k.s.gone[id]!.how).toBe('rehomed');
      // And the door is open for a new start.
      expect(k.cmd.adopt(k.s.economy.listings[0]!.id)).toBeNull();
    }
  });
  it('the body itself fails within about two weeks without food, a week without water', () => {
    for (const [need, low, high] of [
      ['hunger', 9, 17],
      ['thirst', 4, 11],
    ] as const) {
      const k = kit(3);
      const [r] = Object.values(k.s.rats);
      k.s.marks[`rescued:${r!.id}`] = 0;
      k.s.marks[bedOf(r!.id)] = 0; // (too weak to get up)
      const start = r!.weight;
      let d = 0;
      while (k.s.rats[r!.id] && d < 60) {
        d++;
        refill(k);
        r!.needs[need] = 1;
        advance(k.s, DAY, k.rng, k.bus, true);
      }
      expect(d).toBeGreaterThan(low);
      expect(d).toBeLessThan(high);
      if (need === 'hunger') expect(r!.weight).toBeLessThan(start * 0.8);
    }
  });
  it('nobody sings to a starving rat', () => {
    const k = kit(3);
    const [r] = Object.values(k.s.rats);
    r!.born = k.s.time.bio - 364.5 * DAY;
    r!.needs.hunger = 1;
    refill(k);
    advance(k.s, 2 * DAY, k.rng, k.bus, true);
    expect(said(k, /one year old/)).toEqual([]);
  });
  it('the count in one warning never contradicts another', () => {
    const k = kit(3);
    for (let i = 0; i < 11; i++) k.add('f', 25);
    k.add('f', 200);
    for (let d = 0; d < 6; d++) {
      refill(k);
      advance(k.s, DAY, k.rng, k.bus, true);
    }
    expect(said(k, /no longer lasts? everybody a day/).length).toBe(1);
    expect(said(k, /\d+ rats a day/)).toEqual([]);
  });
});

describe('visits from the rescue', () => {
  const year = (k: Kit, clean: boolean): number => {
    const start = k.s.economy.money;
    for (let d = 0; d < 365; d++) {
      k.s.economy.stock['food'] = 3000;
      k.s.economy.stock['beddingPaper'] = clean ? 2 : 0;
      if (clean) for (const id in k.s.rats) if (k.s.rats[id]!.illness) k.s.rats[id]!.illness!.treated = true;
      for (const i of k.s.items) if (i.kind === 'chewBlock') i.wear = 0;
      advance(k.s, DAY, k.rng, k.bus, false);
    }
    return k.s.economy.money - start;
  };
  it(
    'pay for good care, and cost where things are let go',
    () => {
      for (let seed = 1; seed < 5; seed++) {
        const good = kit(seed);
        const bad = kit(seed);
        const more = year(good, true) - year(bad, false);
        expect(more).toBeGreaterThan(200);
        expect(good.s.economy.reputation).toBeGreaterThan(bad.s.economy.reputation + 0.4);
        expect(said(good, /did not like what she saw/)).toEqual([]);
        expect(said(bad, /did not like what she saw/).length).toBe(1);
      }
    },
    LONG,
  );
  it('come in the first week and then every three weeks, toward evening', () => {
    const k = kit(2);
    const at: number[] = [];
    k.bus.on('alert', a => {
      if (/Ruth from the rescue (looked|came|sat|had)/.test(a.text)) at.push(k.s.time.bio);
    });
    for (let d = 0; d < 70; d++) {
      refill(k);
      k.s.economy.stock['food'] = 3000;
      advance(k.s, DAY, k.rng, k.bus, false);
    }
    expect(at[0]! / DAY).toBeLessThan(5);
    expect(at.length).toBe(4);
    for (const t of at) expect((t / HOUR) % 24).toBe(17);
    expect(at[1]! - at[0]!).toBe(VISIT_EVERY);
  });
  it('do what cannot wait', () => {
    const k = kit(2);
    const [r] = Object.values(k.s.rats);
    fallIll(r!, 'mites', k.s.time.bio, 0.6);
    k.s.housing.beddingClean = 0;
    k.s.economy.visits.kept = 0.2;
    k.s.economy.visits.nextBio = 0;
    k.s.economy.stock['beddingPaper'] = 0;
    advance(k.s, HOUR, k.rng, k.bus, false);
    expect(r!.illness!.treated).toBe(true);
    expect(k.s.housing.beddingClean).toBe(1);
    expect(k.s.economy.ledger.map(t => t.amount)).toEqual([-4, -14]);
  });
  it('no illness goes on for months, however good the house is otherwise', () => {
    const k = kit(2);
    const [r] = Object.values(k.s.rats);
    let longest = 0;
    for (let d = 0; d < 120; d++) {
      refill(k);
      k.s.economy.stock['food'] = 3000;
      if (d === 5) fallIll(r!, 'mites', k.s.time.bio, 0.7);
      if (r!.illness && !r!.illness.treated) longest = k.s.time.bio - r!.illness.since;
      advance(k.s, DAY, k.rng, k.bus, false);
    }
    expect(longest / DAY).toBeLessThan(50);
    expect(r!.illness).toBeNull();
  });
});

describe('news of those who left', () => {
  const send = (good: boolean): Kit => {
    const k = kit(7);
    const r = k.add('f', 100, { trust: 0.9, name: 'Zuleika' });
    const wants: HomeRequest['wants'] = { sex: null, maxAgeDays: 400, minTrust: 0, trick: null, pairs: false };
    k.s.economy.requests = [{ id: 'q', home: 'Test home', about: 'x', good, pays: 20, until: k.s.time.bio + 9 * DAY, wants }];
    expect(k.cmd.rehome(r.id, 'q')).toBeNull();
    for (let d = 0; d < 170; d++) {
      k.s.economy.stock['food'] = 3000;
      advance(k.s, DAY, k.rng, k.bus, false);
    }
    return k;
  };
  it('a good home writes twice, and puts something in the first envelope', () => {
    const k = send(true);
    const letters = k.heard.filter(a => /Zuleika/.test(a.text)).slice(1);
    expect(letters.length).toBe(2);
    expect(letters[0]!.text).toMatch(/There were \$\d in the envelope/);
    expect(k.s.economy.ledger.some(t => /Thank-you/.test(t.label) && t.amount > 0)).toBe(true);
    expect(Object.keys(k.s.marks).some(m => /^(letter|heard)/.test(m))).toBe(false);
  });
  it('a poor one is heard of by chance', () => {
    const heard = send(false).heard.filter(a => /Zuleika/.test(a.text));
    expect(heard[heard.length - 1]!.text).toMatch(/for sale again|by the bins/);
  });
});

describe('the first days', () => {
  it('have something small to look forward to every day or two', () => {
    for (let seed = 1; seed < 8; seed++) {
      const k = kit(seed);
      const days = new Set<number>();
      k.bus.on('alert', () => days.add(Math.floor(k.s.time.bio / DAY)));
      for (let d = 0; d < 14; d++) {
        refill(k);
        for (const r of Object.values(k.s.rats)) {
          // (Handled every evening, that is.)
          r.trust = Math.min(0.9, r.trust + 0.03);
          k.s.marks[deedsOf(r.id)] = 15;
          r.needs.company = 0.2;
        }
        for (let h = 0; h < 24; h++) advance(k.s, HOUR, k.rng, k.bus, true);
      }
      expect(days.has(0) && days.has(1) && days.has(3)).toBe(true);
      expect(days.size).toBeGreaterThanOrEqual(5);
      expect(k.heard.length).toBeLessThan(25);
    }
  });
});

describe('goodbyes', () => {
  const words = (months: number, cause: 'old age' | 'illness' | 'neglect'): string => {
    const k = kit(1);
    const [r] = Object.values(k.s.rats);
    r!.born = k.s.time.bio - months * MONTH;
    die(k.s, r!, cause, k.bus);
    return k.s.memorials[0]!.words;
  };
  it('say what is true of the years a rat had', () => {
    expect(words(27, 'old age')).toMatch(/A full life for a rat/);
    expect(words(34, 'old age')).toMatch(/Few rats see so many seasons/);
    expect(words(21, 'old age')).not.toMatch(/full life/);
    expect(words(13, 'illness')).toMatch(/too soon/);
    expect(words(26, 'illness')).toMatch(/earned the rest/);
    for (const c of ['illness', 'neglect'] as const) expect(words(13, c)).not.toMatch(/full life/);
  });
  it('a young rat worn out by illness did not die of old age', () => {
    const k = kit(1);
    const [r] = Object.values(k.s.rats);
    r!.born = k.s.time.bio - 13 * MONTH;
    r!.lifespan = 13 * MONTH;
    k.s.marks[bedOf(r!.id)] = k.s.time.bio; // (asleep in its bed, where a life ends)
    advance(k.s, HOUR, k.rng, k.bus, true);
    expect(k.s.memorials[0]!.cause).toBe('illness');
  });
});

describe('coming back', () => {
  it('after a minute or two everybody is where they were; after longer they went to bed', () => {
    const k = kit(1);
    const [r] = Object.values(k.s.rats) as [Rat];
    r.where = 'bed';
    r.pos = [0, 0.5, -1];
    const short = timeAway(k.s, k.s.time.savedAt + 120e3, k.rng, k.bus);
    expect([short.moved, r.where, short.seconds]).toEqual([false, 'bed', 120]);
    const long = timeAway(k.s, k.s.time.savedAt + 3 * 3600e3, k.rng, k.bus);
    expect([long.moved, r.where]).toEqual([true, 'cage']);
    expect(long.lines.length).toBeGreaterThan(0);
    expect(k.s.rats[long.ratId!]).toBeDefined();
  });
  it('says which side of a divided cage ran out, and who went short', () => {
    const k = kit(1);
    k.add('m', 200, { name: 'Harvey' });
    k.cmd.setDivider(true);
    refill(k);
    k.s.economy.stock = {};
    for (const i of all(k, 'foodBowl')) if (halfOf(i.z) === 0) i.amount = 0;
    const { lines } = timeAway(k.s, k.s.time.savedAt + 40 * 3600e3, k.rng, k.bus);
    expect(lines.join(' ')).toMatch(/The food bowl on Harvey's side is empty. Harvey is hungry and very glad to see you/);
  });
  it('Ruth never comes to a locked door, and a show waits for whoever is entered', () => {
    const k = kit(1);
    k.s.economy.visits.nextBio = k.s.time.bio;
    const [r] = Object.values(k.s.rats) as [Rat];
    r.trust = 0.8;
    r.handled = 5;
    k.cmd.enterShow(r.id);
    k.s.economy.shows.nextBio = k.s.time.bio + HOUR;
    timeAway(k.s, k.s.time.savedAt + 2 * 86400e3, k.rng, k.bus);
    expect(k.s.economy.shows.entered).toEqual([r.id]);
    expect(said(k, /Ruth/)).toEqual([]);
    advance(k.s, DAY, k.rng, k.bus, true);
    expect(k.s.economy.shows.entered).toEqual([]);
    expect(said(k, /Ruth from the rescue rang/).length).toBe(1);
  });
  it('are not told of as if she had been there while you sat before the cage and saw nobody', () => {
    const k = kit(2),
      keep = (days: number, live: boolean): void => {
        for (let d = 0; d < days; d++) {
          refill(k);
          k.s.economy.stock['food'] = 3000;
          advance(k.s, DAY, k.rng, k.bus, live);
        }
      };
    keep(50, true);
    expect(said(k, /Ruth from the rescue rang to hear/).length).toBeGreaterThan(1);
    expect(said(k, /Ruth from the rescue (looked|came|sat|had)/)).toEqual([]);
    // Where something is wrong she comes when nobody sits there.
    k.s.economy.visits.kept = 0.6;
    k.s.economy.visits.nextBio = k.s.time.bio;
    keep(1, true);
    expect(said(k, /Ruth from the rescue looked in/)).toEqual([]);
    k.s.economy.visits.kept = 0.6;
    keep(1, false);
    expect(said(k, /Ruth from the rescue looked in/).length).toBe(1);
  }, 60000);
});

describe('a second window', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** Locks as the browser keeps them: one holder, who is told when somebody takes it. */
  function browser() {
    let lose: ((e: DOMException) => void) | null = null;
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {
      locks: {
        query: async () => ({ held: lose ? [{ name: 'rats-save' }] : [] }),
        request: (_n: string, _o: object, run: () => Promise<never>) =>
          new Promise((_ok, no) => {
            lose?.(new DOMException('stolen', 'AbortError'));
            lose = no;
            void run();
          }),
      },
    });
  }
  it('waits until the first has written down where it was', async () => {
    browser();
    const log: string[] = [];
    let state: Pick<GameState, 'next'> | null = null;
    await takeOver(
      async () => {
        await new Promise(ok => setTimeout(ok, 30));
        state = { next: 7 };
        log.push('first saved');
      },
      () => log.push('first stopped'),
    );
    await takeOver(
      async () => void log.push('second saved'),
      () => log.push('second stopped'),
    );
    expect(state).toEqual({ next: 7 });
    await new Promise(ok => setTimeout(ok, 5));
    expect(log).toEqual(['first saved', 'first stopped']);
    await takeOver(
      async () => undefined,
      () => undefined,
    );
    await new Promise(ok => setTimeout(ok, 5));
    // The one that had stopped is not asked again.
    expect(log).toEqual(['first saved', 'first stopped', 'second saved', 'second stopped']);
  });
});

it(
  'every alert has something to say',
  () => {
    const k = kit(9);
    const heard: Omit<Alert, 'id' | 'read' | 'bio'>[] = [];
    k.bus.on('alert', a => heard.push(a));
    k.add('m', 120);
    for (let d = 0; d < 400; d++) {
      if (d % 90 < 60) k.s.economy.stock['food'] = 2000;
      advance(k.s, DAY, k.rng, k.bus, d % 3 === 0);
    }
    expect(heard.length).toBeGreaterThan(20);
    for (const a of heard) expect(a.text).not.toMatch(/undefined|NaN|null|\s\s|\.\.|\$0\b/);
  },
  LONG,
);
