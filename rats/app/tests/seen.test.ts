/** Life and time as somebody sees them who looks: what comes, goes and changes does so where one can follow it. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import { DAY, HOUR, type Rat, type RatId, type RatView } from '../src/core/types';
import { Leaving } from '../src/game/leaving';
import { advance, timeAway } from '../src/sim/care';
import { nestling } from '../src/sim/diary';
import { createCommands } from '../src/sim/commands';
import { conceive, giveBirth, inSeason } from '../src/sim/family';
import { idealWeight } from '../src/sim/lifecycle';
import { homesick } from '../src/sim/nest';
import { Around } from '../src/rig/anim/around';
import { Doll } from './bodykit';
import { at, clear, friends, house, type House } from './mindkit';
import { play, type Play } from './playkit';
import { kit } from './simkit';

/** A game with a trusting rat in your hands, before the open cage. */
async function inHands(): Promise<[Play, RatId]> {
  const g = await play({ change: s => Object.values(s.rats).forEach(r => (r.trust = 0.9)) }),
    id = [...g.minds.runtimes.keys()][0]!;
  g.player.enter('lean');
  g.run(1);
  g.press('Open the door');
  g.run(2);
  for (let i = 0; i < 40 && g.player.holding !== id; i++) {
    g.player.select(id);
    g.run(0.3);
    g.press(/^Pick up/);
    g.run(4);
  }
  // (It comes through the door on one hand; out here the other one joins it.)
  g.run(3);
  expect(g.player.holding).toBe(id);
  return [g, id];
}
/** Seconds go by while the page is out of sight, as `Game.keepTime` lives through them. */
function away(g: Play, seconds: number): ReturnType<typeof timeAway> {
  g.s.time.savedAt = 0;
  const a = timeAway(g.s, seconds * 1000, makeRng(3), g.bus);
  if (a.moved) {
    g.minds.sync({ ...g.s, rats: {} });
    g.minds.sync(g.s);
  }
  return a;
}

describe('time away', () => {
  it('hands that held a rat go down when it went home meanwhile', async () => {
    const [g] = await inHands();
    /** Hands in the picture; one that hangs down is half a metre under the eyes. */
    const up = (): number => g.arms.filter(a => a.root.visible && a.at.y > g.camera.position.y - 0.36).length;
    expect(up()).toBe(2);
    away(g, 3000);
    g.run(0.7);
    expect(g.player.holding).toBeNull();
    expect(up()).toBe(0);
  }, 30000);

  it('hands that were lifting a rat are free again when it has been to the show meanwhile', async () => {
    for (const after of [0.1, 1]) {
      const g = await play({ change: s => Object.values(s.rats).forEach(r => (r.trust = 0.9)) }),
        id = [...g.minds.runtimes.keys()][0]!;
      g.player.enter('lean');
      g.run(1);
      g.press('Open the door');
      g.run(2);
      g.player.select(id);
      g.run(0.3);
      g.press(/^Pick up/);
      for (let i = 0; i < 300 && g.s.rats[id]!.where !== 'hand'; i++) g.run(1 / 60);
      g.run(after);
      expect(g.s.rats[id]!.where).toBe('hand');
      g.player.outing([id]);
      g.run(4);
      expect(g.s.rats[id]!.where).toBe('cage');
      expect(g.arms.some(a => a.root.visible)).toBe(false);
      expect(g.prompts.map(p => p.text)).toContain('Step back');
    }
  }, 30000);

  it('says where the rat is that sat in your hands', () => {
    const k = kit(),
      r = k.add('f', 200, { name: 'Moss' });
    r.where = 'hand';
    k.s.time.savedAt = 0;
    const { lines } = timeAway(k.s, 20 * 60_000, makeRng(3), k.bus);
    expect(r.where).toBe('cage');
    expect(lines).toEqual(['Moss is back in the cage. Nobody stays out alone for long.']);
  });
});

/** A doe that will have her pups in `hours`. */
function expecting(h: House, hours: number): Rat {
  clear(h.s);
  const doe = h.add('f', 200, { trust: 0.8 }),
    buck = h.add('m', 220);
  conceive(h.s, doe, buck, h.rng);
  delete h.s.rats[buck.id];
  const on = doe.pregnancy!.due - h.s.time.bio - hours * HOUR;
  h.s.time.bio += on;
  doe.born += on;
  return doe;
}

describe('a birth', () => {
  for (const [speed, seed] of [
    [10, 1],
    [60, 2],
    [60, 3],
    [1440, 1],
    [10080, 2],
  ] as const)
    it(`comes to her in the nest, and she stays (${speed}x, ${seed})`, () => {
      const h = house(seed),
        doe = expecting(h, speed > 60 ? speed / 72 : speed === 60 ? 5 : 1.2),
        due = doe.pregnancy!.due,
        was = new Map<RatId, number[]>();
      let belly = -1,
        since = -1,
        far = 0,
        up = 0;
      h.s.time.speed = speed;
      h.run(
        (due - h.s.time.bio) / speed + 75,
        () => {
          const m = h.rt(doe),
            here = m.body.pos;
          if (belly >= 0 && speed <= 60) expect(Math.abs(m.morph.belly - belly)).toBeLessThan(0.02);
          belly = m.morph.belly;
          if (doe.pregnancy) return;
          if (since < 0) expect(nestling(h.s, doe.pos, doe.where)).toBe('nest box');
          since += 1 / 60;
          if (since > 50) return;
          far = Math.max(far, here.distanceTo(h.rt(Object.values(h.s.rats)[1]!).body.pos));
          if (!['nurse', 'groomFlank', 'allogroom', 'sniff', 'rest', 'idle'].includes(m.act.id)) up++;
          for (const [id, r] of h.minds.runtimes) {
            const q = r.body.pos,
              w = was.get(id);
            // Newborn as they are they do not get about: nobody jumps, and nobody turns up beside her.
            if (id !== doe.id && !w) expect(q.distanceTo(here)).toBeLessThan(0.05);
            if (w) expect(Math.hypot(q.x - w[0]!, q.z - w[1]!)).toBeLessThan(0.0025);
            was.set(id, [q.x, q.z]);
          }
        },
        speed,
      );
      expect(since).toBeGreaterThan(50);
      expect(was.size).toBeGreaterThan(5);
      expect(far).toBeLessThan(0.12);
      expect(up).toBe(0);
    }, 60000);

  it('goes well in a cage without any bed: under her where she is, and she nurses them there', () => {
    const h = house(6, s => (s.items = s.items.filter(i => i.kind !== 'nestBox' && i.kind !== 'hammock'))),
      doe = expecting(h, 1.5);
    let milk = 0;
    h.run(
      220,
      () => {
        if (!doe.pregnancy && h.rt(doe).act.id === 'nurse') milk++;
      },
      60,
    );
    const pup = h.rt(Object.values(h.s.rats).find(r => r.motherId === doe.id)!);
    expect(milk).toBeGreaterThan(60 * 40);
    expect(pup.rat.needs.hunger).toBeLessThan(0.6);
  }, 60000);

  it('is made ready for: she really carries paper to the nest when the news says so', () => {
    for (const [seed, bedding] of [
      [1, 'paper'],
      [2, 'paper'],
      [3, 'aspen'],
    ] as const) {
      const h = house(seed, s => (s.housing.bedding = bedding)),
        doe = expecting(h, 50);
      let news = '',
        trips = 0,
        was = '',
        nest = 0;
      h.bus.on('alert', e => (news += e.text));
      h.run(1);
      // On to the evening after the news.
      do advance(h.s, HOUR, h.rng, h.bus, true);
      while (!news.includes('nest') || Math.floor(h.s.time.bio / HOUR) % 24 !== 21);
      Object.assign(doe.needs, { hunger: 0.1, thirst: 0.1, sleep: 0.1 });
      h.run(150, () => {
        const { act } = h.rt(doe);
        if (act.id !== was && act.id === 'carry' && act.holding === 'paper') trips++;
        if (act.id === 'nest') nest++;
        was = act.id;
      });
      expect(news).toContain(bedding === 'paper' ? 'is carrying paper to the nest' : 'is busy with her nest');
      if (bedding === 'paper') expect(trips).toBeGreaterThan(0);
      expect(nest).toBeGreaterThan(180);
    }
  }, 60000);

  it('waits a while for a mother who is in your hands, and she is brought home for it', () => {
    const k = kit(),
      doe = k.add('f', 200, { name: 'Moss' }),
      buck = k.add('m', 200);
    conceive(k.s, doe, buck, k.rng);
    const { due } = doe.pregnancy!,
      on = due - k.s.time.bio - 6 * HOUR;
    k.s.time.bio += on;
    doe.where = 'hand';
    expect(homesick(doe, k.s.time.bio)).toBeNull();
    advance(k.s, 4 * HOUR, k.rng, k.bus, true);
    expect(homesick(doe, k.s.time.bio)).toBe('Moss is back home. Her pups are on their way, and she wants her nest.');
    advance(k.s, 3 * HOUR, k.rng, k.bus, true);
    expect(doe.pregnancy).not.toBeNull();
    const box = k.s.items.find(i => i.kind === 'nestBox')!;
    doe.where = 'cage';
    doe.pos = [box.x, box.y, box.z];
    advance(k.s, HOUR, k.rng, k.bus, true);
    expect(doe.pregnancy).toBeNull();
  });
});

describe('a stray pup', () => {
  it("hangs from its mother's teeth all the way home, wherever she turns her head, and comes and goes there without a jump", () => {
    const h = house(4);
    clear(h.s);
    const doe = expecting(h, 1.2);
    h.run(100, undefined, 60);
    const pup = Object.values(h.s.rats).find(r => r.motherId === doe.id)!,
      hit = { pos: new Vector3(), normal: new Vector3(), surface: 'floor' as const },
      around = new Around(h.s, h.w),
      body = h.rt(pup).body;
    h.w.project(new Vector3(-2.6, 0.84, 0.05), 'cage', hit, 0.3);
    body.pos.copy(hit.pos);
    body.prevPos.copy(hit.pos);
    const [m, p] = [doe, pup].map(r => {
      const rt = h.rt(r);
      rt.around = around;
      return new Doll(rt.morph, 7, rt);
    }) as [Doll, Doll];
    const a = new Vector3(),
      b = new Vector3(),
      last = body.pos.clone();
    let hung = 0,
      off = 0,
      leap = 0;
    h.run(70, () => {
      m.tick(p.view);
      p.tick(m.view);
      for (const d of [m, p]) d.root.updateMatrixWorld(true);
      const step = last.distanceTo(p.root.position);
      last.copy(p.root.position);
      if (h.rt(pup).teeth !== 1) {
        leap = Math.max(leap, step);
        return;
      }
      hung++;
      off = Math.max(off, p.view.backPos(b).distanceTo(m.view.mouthPos(a)));
    });
    expect(hung).toBeGreaterThan(60);
    expect(off).toBeLessThan(0.03);
    expect(leap).toBeLessThan(0.008);
  }, 60_000);
});

/** A doe in the nest box with a hungry litter of so many days. */
function litter(seed: number, days: number): [House, Rat, RatId[]] {
  const h = house(seed);
  clear(h.s);
  h.s.time.bio += 20 * DAY;
  const doe = h.add('f', 200, { trust: 0.8 }),
    buck = h.add('m', 220),
    box = h.s.items.find(i => i.kind === 'nestBox')!;
  conceive(h.s, doe, buck, h.rng);
  delete h.s.rats[buck.id];
  doe.pos = [box.x, box.y, box.z];
  const ids = giveBirth(h.s, doe, h.rng, h.bus);
  for (const id of ids) {
    const p = h.s.rats[id]!;
    p.born = p.acquired = h.s.time.bio - days * DAY;
    p.weight = idealWeight(p, h.s.time.bio, false);
    p.needs.hunger = 0.75;
  }
  doe.lastLitter = h.s.time.bio - days * DAY;
  Object.assign(doe.needs, { hunger: 0.1, thirst: 0.1 });
  return [h, doe, ids];
}
describe('a day in a minute', () => {
  it('finds them in bed by day and up at night, and so does whoever stops it there', () => {
    const asleep = { day: [0, 0], night: [0, 0] };
    for (const seed of [3, 4]) {
      const h = house(seed),
        rats = Object.values(h.s.rats);
      at(h.s, 12);
      h.run(60, () => undefined, 1440);
      h.run(
        180,
        () => {
          const hour = (h.s.time.bio / HOUR) % 24,
            part = hour > 14.5 && hour < 17 ? asleep.day : hour > 21 || hour < 5 ? asleep.night : null;
          if (part) for (const r of rats) part[/^sleep/.test(h.rt(r).act.id) ? 0 : 1]!++;
        },
        1440,
      );
    }
    const share = ([down, up]: number[]): number => down! / (down! + up!);
    expect(share(asleep.day)).toBeGreaterThan(0.6);
    expect(share(asleep.night)).toBeLessThan(0.1);
  }, 60000);
});
describe('what is said of a rat', () => {
  it('is true of a pup that neither sees nor hears yet, and of a tired one that walks', () => {
    for (const days of [4, 17]) {
      const [h, , ids] = litter(5, days),
        said = new Set<string>();
      for (const id of ids) h.s.rats[id]!.needs.sleep = 0.8;
      h.run(60, () => {
        for (const id of ids) said.add(`${h.rt(h.s.rats[id]!).act.id}: ${h.minds.describe(id)}`);
      });
      for (const words of said)
        expect(words).not.toMatch(days < 13 ? /listening|ears|has caught/i : /^(walk|squeeze|sniff): (Taking it easy|Lying about|Resting)/);
      expect(said.size).toBeGreaterThan(2);
    }
  }, 60000);
});
describe('a litter that walks', () => {
  it('is washed where it lies and never where it was: her tongue follows nobody through the cage', () => {
    let washed = 0;
    for (const [seed, days] of [
      [3, 16],
      [5, 18],
      [8, 17],
    ] as const) {
      const [h, doe] = litter(seed, days);
      h.run(100, () => {
        const m = h.rt(doe);
        if (m.act.id !== 'allogroom' || !m.act.partner) return;
        washed++;
        expect(h.rt(h.s.rats[m.act.partner]!).body.pos.distanceTo(m.body.pos)).toBeLessThan(0.17);
      });
    }
    expect(washed).toBeGreaterThan(0);
  }, 60000);
});

describe('mites', () => {
  it('are seen as they are told: "keeps stopping to scratch"', () => {
    const scratches = (severity: number): number => {
      let n = 0;
      for (const seed of [3, 4]) {
        const h = house(seed);
        clear(h.s);
        h.s.time.bio += 20 * DAY + 2.5 * HOUR;
        const r = h.add('f', 200, { trust: 0.8 });
        if (severity) r.illness = { kind: 'mites', since: h.s.time.bio, severity, treated: false };
        let was = '';
        h.run(300, () => {
          const { id } = h.rt(r).act;
          if (id === 'scratch' && was !== id) n++;
          was = id;
        });
      }
      return n;
    };
    expect(scratches(0.4)).toBeGreaterThan(7);
    expect(scratches(0)).toBeLessThan(4);
  }, 60000);
});

describe('a cold', () => {
  it('is heard as it is told, and seen: the head goes up with the breath and down with the sneeze', () => {
    const sneezes = (severity: number): number => {
      let n = 0;
      for (const seed of [3, 4]) {
        const h = house(seed);
        clear(h.s);
        h.s.time.bio += 20 * DAY + 2.5 * HOUR;
        const r = h.add('f', 200, { trust: 0.8 });
        if (severity) r.illness = { kind: 'respiratory', since: h.s.time.bio, severity, treated: false };
        h.run(300);
        n += h.heard.sneeze ?? 0;
      }
      return n;
    };
    expect(sneezes(0.2)).toBeGreaterThan(3);
    expect(sneezes(0)).toBeLessThan(3);

    // Two of the same seed do the same to the last hair, but for the sneeze.
    const one = new Doll(),
      other = new Doll(),
      up: number[] = [];
    for (let i = -60; i < 40; i++) {
      one.rt.sneeze = i < 0 ? 9 : i / 60;
      for (const d of [one, other]) d.tick();
      if (i >= 0) up.push(one.world('nose').y - other.world('nose').y);
    }
    expect(Math.max(...up.slice(0, 10))).toBeGreaterThan(0.001);
    expect(Math.min(...up.slice(11, 20))).toBeLessThan(-0.005);
    expect(Math.abs(up[39]!)).toBeLessThan(0.001);
  }, 60000);
});

describe('newcomers', () => {
  for (const divider of [false, true])
    it(`have a place of their own from the first moment${divider ? ', on their side of the divider' : ''}`, () => {
      const h = house(4),
        c = createCommands(
          () => h.s,
          h.bus,
          h.rng,
          () => 0,
        );
      h.s.economy.money = 5000;
      h.s.economy.stock['foodBowl'] = h.s.economy.stock['waterBottle'] = 2;
      if (divider) {
        h.s.economy.stock['divider'] = 1;
        expect(c.setDivider(true)).toBeNull();
      }
      at(h.s, 13);
      h.run(60); // the two of the house have gone to bed
      for (const l of h.s.economy.listings.slice(0, 3)) expect(c.adopt(l.id)).toBeNull();
      h.minds.sync(h.s);
      const all = [...h.minds.runtimes.values()];
      expect(all.length).toBe(5);
      for (const a of all)
        for (const b of all)
          if (a !== b && a.rat.acquired === h.s.time.bio)
            expect(a.body.pos.distanceTo(b.body.pos)).toBeGreaterThan(0.07 * (a.morph.scale + b.morph.scale) * 0.7);
    });
});

describe('courting', () => {
  it('is there to be seen in the nights that end in "very close tonight"', () => {
    let nights = 0;
    for (const seed of [1, 2, 3]) {
      const h = house(seed);
      clear(h.s);
      at(h.s, 20.1);
      const doe = h.add('f', 200),
        buck = h.add('m', 220);
      friends(h.s, doe, buck);
      for (let i = 0; i < 400 && !inSeason(h.s, doe); i++) doe.born -= HOUR / 2;
      for (const r of [doe, buck]) Object.assign(r.needs, { hunger: 0.1, thirst: 0.1, sleep: 0.1 });
      let said = false;
      h.run(60, () => (said ||= h.minds.describe(doe.id) === 'In season tonight: she darts off, stops, and waits for him.'));
      if (said) nights++;
    }
    expect(nights).toBeGreaterThan(1);
  }, 60000);
});

describe('a goodbye', () => {
  it('is not missed: hours before one hears that it sleeps very deeply, and days that fly past stop flying', () => {
    const k = kit(),
      old = k.add('f', 900, { name: 'Moss' });
    k.s.time.speed = 1440;
    old.lifespan = k.s.time.bio + 10 * HOUR - old.born;
    for (let i = 0; i < 8; i++) advance(k.s, HOUR, k.rng, k.bus, false);
    expect(k.s.rats[old.id]).toBeDefined();
    expect(k.heard.map(a => a.text)).toContain(
      'Moss has gone to bed and sleeps very deeply. She is very old now. Sit with her for a while, if you can.',
    );
    expect(k.s.time.speed).toBe(60);
  });

  for (const [speed, seed] of [
    [10, 1],
    [60, 1],
    [60, 2],
    [1440, 3],
    [10080, 1],
  ] as const)
    it(`finds it asleep in bed (${speed}x, ${seed})`, () => {
      const h = house(seed);
      clear(h.s);
      const old = h.add('f', 900),
        mate = h.add('m', 300);
      const wait = speed > 60 ? speed / 72 : speed === 60 ? 4 : 1.2;
      old.lifespan = h.s.time.bio + wait * HOUR - old.born;
      old.illness = mate.illness = null;
      h.s.time.speed = speed;
      let how = '';
      h.run(
        ((wait + 1) * HOUR) / speed + 30,
        () => {
          if (h.s.rats[old.id]) how = `${h.rt(old).act.id} in the ${nestling(h.s, old.pos, old.where)}`;
        },
        speed,
      );
      expect(h.s.rats[old.id]).toBeUndefined();
      expect(how).toMatch(/^sleepCurl in the (nest box|hammock)$/);
    }, 60000);

  it('leaves the sleeper where it lies until it is said, and then only shut eyes see it go', () => {
    const removed: string[] = [];
    let seen = true,
      shut: (() => void) | null = null;
    const l = new Leaving({ remove: v => removed.push(v as unknown as string), seen: () => seen, blink: what => (shut = what) }),
      body = (name: string): RatView => name as unknown as RatView;
    l.gone('r1', body('Moss'), true);
    expect(removed).toEqual([]);
    l.goodbye('r1');
    expect(removed).toEqual([]);
    shut!();
    expect(removed).toEqual(['Moss']);
    // Two that leave together, before your eyes: behind the same closed eyes.
    l.gone('r2', body('Pip'), false);
    l.gone('r3', body('Fern'), false);
    expect(removed.length).toBe(1);
    shut!();
    expect(removed).toEqual(['Moss', 'Pip', 'Fern']);
    seen = false;
    l.gone('r4', body('Ash'), false);
    expect(removed.length).toBe(4);
  });
});
