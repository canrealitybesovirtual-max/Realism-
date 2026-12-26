import { BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DAY, type BehaviourId, type GameState, type Rat, type TrickId } from '../src/core/types';
import { makeBus } from '../src/core/bus';
import { newGame } from '../src/core/state';
import { createMinds } from '../src/mind/minds';
import { morphOf } from '../src/sim/lifecycle';
import { createWorld } from '../src/world/world';
import { MazeMap } from '../src/mind/maze';
import { makeRng } from '../src/core/rng';
import { CAGE, MAZE, MAZE_X0, MAZE_Z0 } from '../src/world/kinds';
import { advance } from '../src/sim/care';
import { at, clear, friends, house, STEP, type House } from './mindkit';
import { item, map as room } from './worldkit';

// (These play out long stretches of life; a busy machine needs its time.)
vi.setConfig({ testTimeout: 120000 });

const KIND: Record<string, string> = {};
for (const [k, l] of Object.entries({
  sleep: 'sleepCurl sleepPile sleepFlat',
  groom: 'groomFace groomFlank scratch allogroom groomed',
  eat: 'eat carry drink',
  move: 'walk squeeze climb jump',
  play: 'wheel dig chew wrestle pin pinned chase popcorn ball',
}))
  for (const a of l.split(' ')) KIND[a] = k;
interface Day {
  share: Record<string, number>;
  night: number;
  noon: number;
  meals: number;
  drinks: number;
  naps: number;
  kinds: number[];
  lo: Record<string, number>;
  hi: Record<string, number>;
  longest: number;
  acts: Set<string>;
}
/** Live through some hours and keep the books. */
function watch(h: House, windows: readonly [hour: number, wall: number][], speed: number): Day {
  const D: Day = { share: {}, night: 0, noon: 0, meals: 0, drinks: 0, naps: 0, kinds: [], lo: {}, hi: {}, longest: 0, acts: new Set() },
    rats = Object.values(h.s.rats),
    ag = (r: Rat) =>
      (
        h.minds as unknown as {
          hub: { agents: Map<string, { goal: string; asleep: boolean; mover: { busy: boolean; walked: number; phase: string } }> };
        }
      ).hub.agents.get(r.id)!;
  const goal = new Map<string, string>(),
    seen = new Map<string, Set<string>>(),
    awake = new Map<string, number>(),
    still = new Map<string, number>();
  let n = 0,
    nn = 0,
    nd = 0;
  for (const r of rats) {
    seen.set(r.id, new Set());
    awake.set(r.id, 0);
    still.set(r.id, 0);
  }
  for (const [hour, wall] of windows) {
    if (hour >= 0) at(h.s, hour);
    h.run(
      wall,
      t => {
        const clock = (h.s.time.bio / 3600) % 24,
          dark = clock >= 19 || clock < 5,
          mid = clock >= 9 && clock < 15;
        for (const r of rats) {
          const x = h.rt(r),
            a = ag(r),
            B = x.body,
            k = KIND[x.act.id] ?? 'other';
          n++;
          D.share[k] = (D.share[k] ?? 0) + 1;
          D.acts.add(x.act.id);
          if (dark) {
            nn++;
            if (k === 'sleep') D.night++;
          }
          if (mid) {
            nd++;
            if (k === 'sleep') D.noon++;
          }
          if (goal.get(r.id) !== a.goal) {
            goal.set(r.id, a.goal);
            if (a.goal === 'eat') D.meals++;
            if (a.goal === 'drink') D.drinks++;
            if (a.goal === 'sleep') D.naps++;
          }
          if (!Number.isFinite(B.pos.x + B.pos.y + B.pos.z + B.fwd.x + B.fwd.y + B.fwd.z + B.up.y + B.speed))
            throw new Error(`${r.id} is not a number during ${a.goal}`);
          if (
            B.pos.x < CAGE.x0 - 0.01 ||
            B.pos.x > CAGE.x1 + 0.01 ||
            B.pos.z < CAGE.z0 - 0.01 ||
            B.pos.z > CAGE.z1 + 0.01 ||
            B.pos.y < CAGE.y - 0.003 ||
            B.pos.y > CAGE.y + CAGE.storey
          )
            throw new Error(`${r.id} is out during ${a.goal}`);
          still.set(r.id, a.mover.busy && B.speed < 0.004 ? still.get(r.id)! + STEP : 0);
          D.longest = Math.max(D.longest, still.get(r.id)!);
          if (!a.asleep) {
            seen.get(r.id)!.add(x.act.id);
            awake.set(r.id, awake.get(r.id)! + STEP);
          }
          if (Math.floor(t / 60) !== Math.floor((t + STEP) / 60)) {
            if (awake.get(r.id)! > 58) D.kinds.push(seen.get(r.id)!.size);
            seen.get(r.id)!.clear();
            awake.set(r.id, 0);
          }
          for (const q in r.needs) {
            const v = r.needs[q as keyof typeof r.needs];
            D.lo[q] = Math.min(D.lo[q] ?? 1, v);
            D.hi[q] = Math.max(D.hi[q] ?? 0, v);
          }
        }
      },
      speed,
    );
  }
  for (const k in D.share) D.share[k] = D.share[k]! / n;
  D.night /= Math.max(1, nn);
  D.noon /= Math.max(1, nd);
  D.meals /= rats.length;
  D.drinks /= rats.length;
  D.naps /= rats.length;
  D.kinds.sort((a, b) => a - b);
  return D;
}
const show = (D: Day): string =>
  `${Object.entries(D.share)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${(v * 100).toFixed(0)} %`)
    .join(
      ', ',
    )}; asleep at night ${(D.night * 100).toFixed(0)} %, at midday ${(D.noon * 100).toFixed(0)} %; ${D.meals.toFixed(1)} meals, ${D.drinks.toFixed(1)} drinks, ${D.naps.toFixed(1)} sleeps; hunger to ${D.hi['hunger']!.toFixed(2)}`;
const full = (s: GameState): void => {
  for (const i of s.items) if (i.kind === 'foodBowl' || i.kind === 'waterBottle') i.amount = 400;
};

describe('daily life', () => {
  it('runs on the world the game builds, too', async () => {
    const s = newGame(5),
      bus = makeBus(),
      w = await createWorld({
        map: room,
        bus,
        rng: makeRng(5),
        loadModel: async () => {
          const g = new Group();
          for (const n of ['tray', 'cup0', 'cup1', 'perch0', 'perch1', 'handle', 'clips', 'flaps']) {
            const m = new Mesh(new BoxGeometry(0.02, 0.02, 0.02));
            m.name = n;
            g.add(m);
          }
          return g;
        },
      }),
      minds = createMinds({ world: w, bus, rng: makeRng(6), morphOf, playerPos: o => o.set(1, 1.6, 0) });
    w.sync(s);
    minds.sync(s);
    const acts = new Set<string>(),
      r = makeRng(7);
    s.time.bio = 21 * 3600;
    for (let i = 0; i < 60 * 90; i++) {
      advance(s, STEP, r, bus, true);
      w.update(STEP, s);
      minds.step(STEP, STEP, s);
      for (const x of minds.runtimes.values()) acts.add(x.act.id);
    }
    expect(minds.runtimes.size).toBe(Object.keys(s.rats).length);
    expect(acts.size).toBeGreaterThan(6);
  });
  it('a day at an hour a minute: sleeps by day, busy by night, a dozen small meals, everybody well', () => {
    for (const seed of [3, 8]) {
      const h = house(seed, full);
      h.run(1);
      const D = watch(h, [[12, 1440]], 60);
      console.log(show(D));
      // (Half the day on average, by one pair on one day 41 to 54 %; stirring in between is not counted.)
      expect(D.share['sleep']!).toBeGreaterThan(0.38);
      expect(D.share['sleep']!).toBeLessThan(0.66);
      expect(D.noon).toBeGreaterThan(D.night + 0.15);
      expect(D.meals).toBeGreaterThanOrEqual(6);
      expect(D.meals).toBeLessThanOrEqual(15);
      expect(D.drinks).toBeGreaterThanOrEqual(5);
      expect(D.drinks).toBeLessThanOrEqual(20);
      expect(D.share['groom']!).toBeGreaterThan(0.05);
      expect(D.share['groom']!).toBeLessThan(0.25);
      expect(D.share['play']!).toBeGreaterThan(0.012);
      expect(D.hi['hunger']!).toBeLessThan(0.75);
      expect(D.hi['thirst']!).toBeLessThan(0.75);
      expect(D.hi['sleep']!).toBeLessThan(0.95);
      expect(D.longest).toBeLessThan(8);
      expect(D.acts.size).toBeGreaterThan(20);
      for (const r of Object.values(h.s.rats)) expect(r.health).toBeGreaterThan(0.95);
    }
  });
  it('real time through the day: never the same for long, bouts of some length, and a middling waking minute holds several', () => {
    const h = house(12, full);
    h.run(1);
    const D = watch(
      h,
      [
        [20, 600],
        [23, 500],
        [3, 500],
        [6, 400],
        [10, 500],
        [14, 500],
        [17, 500],
      ],
      1,
    );
    console.log(
      show(D),
      `kinds of behaviour in a waking minute: least ${D.kinds[0]}, middle ${D.kinds[D.kinds.length >> 1]}, of ${D.kinds.length} minutes`,
    );
    expect(D.kinds.length).toBeGreaterThan(20);
    expect(D.kinds[Math.floor(D.kinds.length * 0.03)]!).toBeGreaterThanOrEqual(2);
    expect(D.kinds[D.kinds.length >> 1]!).toBeGreaterThanOrEqual(4);
    expect(D.longest).toBeLessThan(8);
    expect(D.acts.size).toBeGreaterThan(22);
  });
  it('above an hour a minute the mind keeps its hands off the needs, and still acts', () => {
    const h = house(5);
    h.run(2);
    h.s.time.speed = 1440;
    const r = Object.values(h.s.rats)[0]!;
    let moved = 0;
    const acts = new Set<BehaviourId>();
    for (let i = 0; i < 60 * 120; i++) {
      const before = JSON.stringify(r.needs);
      h.minds.step(STEP, STEP * 1440, h.s);
      if (JSON.stringify(r.needs) !== before) throw new Error('needs were touched');
      h.w.update(STEP, h.s);
      moved += h.rt(r).body.speed * STEP;
      acts.add(h.rt(r).act.id);
    }
    expect(moved).toBeGreaterThan(0.5);
    expect(moved).toBeLessThan(40);
    expect(acts.size).toBeGreaterThan(5);
  });
  it('an evening beside them: unhurried, mostly in view, nobody drops off straight after a romp, and a nap lasts', () => {
    const naps: number[] = [],
      gaps: number[] = [];
    let acts = 0,
      waking = 0,
      seen = 0,
      total = 0;
    for (const seed of [1, 2, 3]) {
      const h = house(seed, full);
      at(h.s, 17.6);
      const rats = Object.values(h.s.rats),
        agents = (h.minds as unknown as { hub: { agents: Map<string, { asleep: boolean; goal: string }> } }).hub.agents,
        box = h.s.items.find(i => i.kind === 'nestBox')!,
        k = rats.map(() => ({ act: '', slept: -1, played: -1e9 }));
      h.you.set(-1.45, 1.35, CAGE.z + 0.05);
      h.run(
        1500,
        t => {
          let out = false;
          rats.forEach((r, i) => {
            const x = h.rt(r),
              m = k[i]!,
              p = x.body.pos,
              a = agents.get(r.id)!,
              // (It stirs now and then, and sleeps on.)
              asleep = a.asleep || (m.slept >= 0 && a.goal === 'sleep');
            if (Math.abs(p.x - box.x) > 0.1 || Math.abs(p.z - box.z) > 0.13 || p.y > box.y + 0.1) out = true;
            if (KIND[x.act.id] === 'play' && x.act.partner) m.played = t;
            if (asleep && m.slept < 0) {
              m.slept = t;
              gaps.push(t - m.played);
            } else if (!asleep && m.slept >= 0) {
              // (One that has to get up for a mate shut in behind it is not counted: that may come at any time.)
              if (a.goal !== 'makeWay') naps.push(t - m.slept);
              m.slept = -1;
            }
            if (!asleep) {
              waking += STEP / 60;
              // (A romp may be as quick as it likes; it is the rest of the evening that has to be unhurried.)
              if (x.act.id !== m.act && t - m.played > 3) acts++;
            }
            m.act = x.act.id;
          });
          total++;
          if (out) seen++;
        },
        10,
      );
    }
    naps.sort((a, b) => a - b);
    console.log(
      `${(acts / waking).toFixed(1)} changes a waking minute outside romps; somebody outside the box ${((100 * seen) / total).toFixed(0)} % of the time; naps ${naps
        .map(x => x.toFixed(0))
        .join(' ')} s; shortest time from play to sleep ${Math.min(...gaps).toFixed(0)} s`,
    );
    expect(acts / waking).toBeLessThan(17);
    expect(seen / total).toBeGreaterThan(0.8);
    expect(naps.length).toBeGreaterThan(1);
    expect(naps[0]!).toBeGreaterThan(110);
    expect(Math.min(...gaps)).toBeGreaterThan(45);
  });
  it('alone for days a rat pines, moves less and says so; with a friend it does not', () => {
    const run = (n: number): { company: number; moving: number; text: string } => {
      const h = house(6, s => {
        clear(s);
        full(s);
      });
      at(h.s, 18);
      const rats = Array.from({ length: n }, () => h.add('f', 100, { trust: 0.3 }));
      if (n > 1) friends(h.s, rats[0]!, rats[1]!);
      h.run(5);
      rats[0]!.needs.company = n > 1 ? 0.2 : 0.93;
      let m = 0;
      const text: string[] = [];
      h.run(
        1440,
        t => {
          if (h.rt(rats[0]!).body.speed > 0.05) m++;
          if (Math.round(t * 60) % 3000 === 0) text.push(h.minds.describe(rats[0]!.id));
        },
        60,
      );
      return { company: rats[0]!.needs.company, moving: m / 86400, text: text.join(' ') };
    };
    const lone = run(1),
      pair = run(2);
    console.log(`moving ${(lone.moving * 100).toFixed(1)} % alone, ${(pair.moving * 100).toFixed(1)} % in a pair`);
    expect(lone.company).toBeGreaterThan(0.85);
    expect(pair.company).toBeLessThan(0.75);
    expect(lone.moving).toBeLessThan(pair.moving * 0.85);
    expect(lone.text).toMatch(/alone|lonely|company|friend/i);
  });
  it('twelve rats think and move in well under 0.6 ms a step', () => {
    const h = house(5, clear);
    at(h.s, 20);
    const rats = Array.from({ length: 12 }, (_, i) => h.add(i % 3 ? 'f' : 'm', 60 + i * 20));
    for (const a of rats) for (const b of rats) if (a !== b) friends(h.s, a, b, 0.5);
    h.run(5);
    for (const speed of [1, 60]) {
      h.s.time.speed = speed as GameState['time']['speed'];
      let ms = 0;
      const n = 60 * 60;
      for (let i = 0; i < n; i++) {
        advance(h.s, STEP * speed, h.rng, h.bus, true);
        h.w.update(STEP, h.s);
        const t = performance.now();
        h.minds.step(STEP, STEP * speed, h.s);
        ms += performance.now() - t;
      }
      console.log(`${speed}x: ${(ms / n).toFixed(3)} ms a step`);
      expect(ms / n).toBeLessThan(0.6);
    }
  });
});

describe('senses and nerves', () => {
  const alone = (seed: number, o: Parameters<House['add']>[2] = {}): { h: House; r: Rat } => {
    const h = house(seed, clear);
    at(h.s, 20);
    const r = h.add('f', 100, o);
    r.source = 'bred';
    h.run(4);
    return { h, r };
  };
  it('a bang sends it off, it peeps out and goes on; a bang now and then is got used to a little, the door altogether', () => {
    const { h, r } = alone(3, { trust: 0.4, bold: 0.4 }),
      x = h.rt(r),
      seen: string[] = [];
    const bang = (what: 'bang' | 'door' = 'bang'): void =>
      h.minds.stimulus({ kind: 'sound', what, loud: 0.9, pos: new Vector3(-1.9, 1.2, CAGE.z - 0.05), byPlayer: true });
    bang();
    let first = 0;
    h.run(25, () => {
      first = Math.max(first, x.mood.fear);
      if (seen[seen.length - 1] !== x.act.id) seen.push(x.act.id);
    });
    expect(first).toBeGreaterThan(0.4);
    expect(seen).toContain('startle');
    expect(seen.some(k => k === 'peek' || k === 'freeze')).toBe(true);
    expect(x.mood.fear).toBeLessThan(first * 0.6);
    const fright = (what: 'bang' | 'door'): number => {
        let f = 0;
        h.run(20);
        bang(what);
        h.run(3, () => {
          f = Math.max(f, x.mood.fear);
        });
        return f;
      },
      tried = (what: 'bang' | 'door'): [number, number] => {
        const a = fright(what);
        for (let i = 0; i < 12; i++) fright(what);
        return [a, fright(what)];
      };
    const door = tried('door'),
      loud = tried('bang');
    console.log(
      `fear at the first door ${door[0].toFixed(2)}, at the fourteenth ${door[1].toFixed(2)}; bangs ${loud[0].toFixed(2)}, ${loud[1].toFixed(2)}`,
    );
    expect(door[1]).toBeLessThan(door[0] * 0.5);
    expect(loud[1]).toBeLessThan(loud[0] * 0.95);
  });
  it('answers only to what it could notice', () => {
    const { h, r } = alone(4, { trust: 0.7 });
    h.you.set(1.6, 1.6, -1.4);
    const went = new Set<string>(),
      ag = (h.minds as unknown as { hub: { agents: Map<string, { goal: string }> } }).hub.agents.get(r.id)!;
    h.run(20, () => {
      h.minds.stimulus({ kind: 'offer', what: 'treat', pos: new Vector3(1.2, 1.1, -1) });
      went.add(ag.goal);
    });
    expect(went.has('hand')).toBe(false);
    let near = false;
    h.run(20, () => {
      h.minds.stimulus({ kind: 'offer', what: 'treat', pos: new Vector3(-2.35, 0.86, CAGE.z) });
      near ||= ag.goal === 'hand';
    });
    expect(near).toBe(true);
  });
  it('trust: hides, comes to sniff, takes it and runs, eats beside you; and is quickly lost', () => {
    const visit = (trust: number): { reached: boolean; near: number; ate: number; after: number } => {
      let reached = false,
        near = 9,
        ate = -1;
      const { h, r } = alone(7, { trust }),
        hand = new Vector3(-2.33, 0.86, CAGE.z);
      h.you.set(-1.8, 1.4, CAGE.z);
      h.bus.on('reach', e => {
        reached = true;
        if (ate < 0 && e.what === 'treat') {
          ate = 0;
          h.minds.stimulus({ kind: 'treat', ratId: r.id, pos: hand });
        }
      });
      h.run(60, () => {
        h.minds.stimulus({ kind: 'offer', what: 'treat', pos: hand });
        const x = h.rt(r),
          d = x.body.pos.distanceTo(hand);
        near = Math.min(near, d);
        if (ate === 0 && x.act.id === 'eat' && x.act.t > 1) ate = d;
      });
      return { reached, near, ate, after: r.trust };
    };
    const wild = visit(0.02),
      shy = visit(0.3),
      tame = visit(0.6);
    expect(wild.reached).toBe(false);
    expect(shy.reached).toBe(true);
    expect(tame.reached).toBe(true);
    expect(shy.ate).toBeGreaterThan(tame.ate + 0.03);
    for (const v of [wild, shy, tame]) expect(v.after).toBeGreaterThan(0.02);
    const { h, r } = alone(9, { trust: 0.5 });
    h.minds.stimulus({ kind: 'grab', ratId: r.id, gentle: false });
    h.run(1);
    h.minds.stimulus({ kind: 'release', ratId: r.id, zone: 'cage' });
    h.run(3);
    expect(r.trust).toBeLessThan(0.45);
    expect(r.scares).toBeGreaterThan(0);
    const t0 = r.trust;
    h.run(120);
    const x = h.rt(r);
    for (let i = 0; i < 60 * 40; i++) {
      h.minds.stimulus({ kind: 'stroke', ratId: r.id, where: 'back', speed: 0.12 });
      h.run(STEP);
    }
    expect(r.trust).toBeGreaterThan(t0);
    expect(x.mood.fear).toBeLessThan(0.3);
  });
  it('leaning in, one stops to look and the other gets on with things; what is said of them fits how safe they feel', () => {
    for (const seed of [1, 2, 3, 4]) {
      const h = house(seed, full),
        rats = Object.values(h.s.rats);
      let fright = 0;
      h.run(
        90,
        t => {
          const k = Math.min(1, Math.max(0, t - 3));
          h.you.set(-1.35 - 0.5 * k, 1.6 - 0.45 * k, CAGE.z + 0.58 - 0.55 * k);
          for (const r of rats) {
            fright = Math.max(fright, h.rt(r).mood.fear);
            const said = h.minds.describe(r.id);
            if (r.needs.safety > 0.56) expect(said).not.toMatch(/relaxed|comfortable|content|unhurried|tail loose/);
            if (r.needs.safety < 0.29) expect(said).not.toMatch(/nervous|low and careful|not be noticed/);
          }
        },
        10,
      );
      expect(fright).toBeLessThan(0.36);
    }
  });
  it('takes its memory along in the save', () => {
    const h = house(3);
    h.run(120);
    const text = JSON.stringify(h.s);
    expect(text).not.toMatch(/null,null|NaN/);
    const s2 = JSON.parse(text) as GameState;
    for (const id in s2.rats) {
      const a = h.s.rats[id]!,
        b = s2.rats[id]!;
      expect(b.places).toEqual(a.places);
      expect(b.learn).toEqual(a.learn);
      expect(b.learn).toBeTruthy();
    }
    h.minds.sync(s2);
    h.w.sync(s2);
    for (let i = 0; i < 600; i++) h.minds.step(STEP, STEP, s2);
    for (const id in s2.rats) {
      expect(h.minds.runtimes.get(id)!.rat).toBe(s2.rats[id]);
      expect(h.minds.describe(id).length).toBeGreaterThan(8);
    }
  });
});

describe('training in the cage', () => {
  /** Cue, watch, pay; the way the game's trainer panel does it. Returns the share of cues answered in full per session. */
  function course(seed: number, trick: TrickId, late: number, click: boolean, sessions = 7): { curve: number[]; rat: Rat } {
    const h = house(seed, s => {
      clear(s);
      full(s);
    });
    at(h.s, 20);
    const r = h.add('m', 100, { trust: 0.75 }),
      hand = new Vector3(-2.3, 0.86, CAGE.z),
      ag = (
        h.minds as unknown as {
          hub: { clock: number; agents: Map<string, { full: number; learner: { latest(t: number): { a: string; x: number } | null } }> };
        }
      ).hub,
      a = (): ReturnType<typeof ag.agents.get> => ag.agents.get(r.id);
    h.run(5);
    h.you.set(-1.85, 1.3, CAGE.z);
    const pay = (): void => h.minds.stimulus({ kind: 'treat', ratId: r.id, pos: hand }),
      snap = (): void => h.minds.stimulus({ kind: 'click', pos: hand });
    if (click)
      for (let i = 0; i < 15; i++) {
        snap();
        h.run(0.5);
        pay();
        h.run(8);
      }
    const curve: number[] = [];
    for (let n = 0; n < sessions; n++) {
      // A short lesson a day.
      if (n) h.s.time.bio += DAY;
      a()!.full = 0;
      r.needs.sleep = 0.15;
      r.needs.hunger = 0.4;
      let good = 0,
        asked = 0;
      for (let i = 0; i < 12; i++) {
        let heard = false,
          ok = false,
          due = -1,
          paid = false;
        const off = h.bus.on('skill', e => {
          heard = true;
          ok = e.success;
        });
        const B = h.rt(r).body;
        if (n < 2) h.minds.stimulus({ kind: 'offer', what: 'treat', pos: B.pos.clone().addScaledVector(B.fwd, 0.1) });
        h.minds.stimulus({ kind: 'cue', trick, pos: hand });
        h.run(9, t => {
          if (heard && due < 0) {
            due = 1e9;
            const k = a()!.learner.latest(ag.clock);
            if (ok || (k && k.a === trick && k.x >= 0.8 * (r.skills[trick]?.level ?? 0))) {
              if (click) snap();
              due = t + (late || 0.25);
            }
          }
          if (!paid && due >= 0 && t >= due) {
            paid = true;
            pay();
          }
        });
        (off as unknown as () => void)();
        if (heard) {
          asked++;
          if (ok) good++;
        }
      }
      curve.push(asked ? good / asked : 0);
    }
    return { curve, rat: r };
  }
  const avg = (f: (seed: number) => number[]): number[] => {
    const all = [1, 2, 3, 4, 5].map(f);
    return all[0]!.map((_, i) => all.reduce((s, c) => s + c[i]!, 0) / all.length);
  };
  it('spin: grows with treats at once, not with treats 3 s late, and the clicker bridges the gap', () => {
    let lp = 0,
      ll = 0,
      lc = 0;
    const q = (r: Rat): number => (r.learn as { q: Record<string, number[]> }).q['spin']![1]!;
    const prompt = avg(s => {
        const c = course(s, 'spin', 0, false);
        lp += q(c.rat) / 5;
        return c.curve;
      }),
      late = avg(s => {
        const c = course(s, 'spin', 3, false);
        ll += q(c.rat) / 5;
        return c.curve;
      }),
      clicked = avg(s => {
        const c = course(s, 'spin', 3, true);
        lc += q(c.rat) / 5;
        return c.curve;
      });
    console.log(
      'at once',
      prompt.map(x => x.toFixed(2)).join(' '),
      '| late',
      late.map(x => x.toFixed(2)).join(' '),
      '| late with clicker',
      clicked.map(x => x.toFixed(2)).join(' '),
      '| worth of a spin',
      lp.toFixed(2),
      ll.toFixed(2),
      lc.toFixed(2),
    );
    expect(prompt[6]!).toBeGreaterThan(0.55);
    expect(prompt[6]!).toBeGreaterThan(prompt[0]! + 0.4);
    expect(late[6]!).toBeLessThan(0.1);
    expect(ll).toBeLessThan(0.2);
    expect(lc).toBeGreaterThan(ll + 0.2);
    expect(clicked[6]!).toBeGreaterThan(late[6]!);
  }, 60000);
  it('tells the trainer what the rat did about a cue, and whether click and treat came in time', () => {
    const h = house(3, s => {
      clear(s);
      full(s);
    });
    at(h.s, 20);
    const r = h.add('f', 100, { trust: 0.8 }),
      hand = new Vector3(-2.3, 0.86, CAGE.z),
      lesson = () => ({ ...h.minds.lesson!(r.id)! }),
      ask = (after: number): void => {
        let due = -1;
        const off = h.bus.on('skill', () => (due = 0));
        // (It may be dozing, or up on the wheel: call again.)
        for (let i = 0; i < 8 && due < 0; i++) {
          r.needs.sleep = 0.1;
          h.minds.stimulus({ kind: 'cue', trick: 'spin', pos: hand });
          h.run(9, () => {
            if (due < 0 || (due += STEP) <= after || due > 1e6) return;
            h.minds.stimulus({ kind: 'click', pos: hand });
            due = 1e9;
          });
        }
        off();
      };
    h.you.set(-1.85, 1.3, CAGE.z);
    h.run(3);
    expect(lesson().click).toBe(0);
    expect(lesson().did).toBe(null);
    for (let i = 0; i < 12 && !lesson().last?.asked; i++) ask(0.2);
    expect(lesson().did!.length).toBeGreaterThan(8);
    expect(lesson().timing).toMatch(/click came in time/);
    h.minds.stimulus({ kind: 'treat', ratId: r.id, pos: hand });
    expect(lesson().click).toBeGreaterThan(0.02);
    h.run(30);
    ask(2.5);
    expect(lesson().timing).toMatch(/click came too late|something else/);
    const fresh = lesson().keen!;
    for (let i = 0; i < 12; i++) ask(0.2);
    expect(lesson().keen!).toBeLessThan(fresh);
  });
  it('a maze: ten rats, fifteen runs each: the way gets shorter over days, and the shortest way counts no mistakes', () => {
    const RUNS = 15,
      len = new Array<number>(RUNS).fill(0),
      err = new Array<number>(RUNS).fill(0);
    let best = 0,
      clean = 0,
      blamed = 0;
    for (let k = 0; k < 10; k++) {
      const h = house(k + 1, clear),
        g = makeRng(k + 77),
        map = new MazeMap(),
        C = MAZE.cell;
      at(h.s, 20);
      let n = 0;
      for (let t = 0; t < 400 && n < 24; t++) {
        const z = g() < 0.5,
          a = g.int(1, 7),
          b = g.int(0, 7) + 0.5,
          w = item(h.s, 'mazeWall', 'maze', MAZE_X0 + (z ? a : b) * C, 0, MAZE_Z0 + (z ? b : a) * C, z ? Math.PI / 2 : 0);
        if (h.s.items.filter(q => q.kind === 'mazeWall' && q.x === w.x && q.z === w.z).length > 1 || map.read(h.s).far.some(f => f < 0))
          h.s.items.pop();
        else n++;
      }
      h.w.sync(h.s);
      map.read(h.s);
      best += (map.far[map.start]! * C) / 10;
      const r = h.add(k % 2 ? 'f' : 'm', 120, { trust: 0.7 });
      h.run(1);
      let runs = 0;
      h.bus.on('mazeDone', e => {
        len[runs] = len[runs]! + e.length / 10;
        err[runs] = err[runs]! + e.errors / 10;
        if (e.length < e.shortest * 1.03) {
          clean++;
          blamed += e.errors;
        }
        runs++;
        expect(e.no).toBe(runs);
        expect(e.best).toBeLessThanOrEqual(e.first);
        expect(e.length).toBeGreaterThanOrEqual(e.shortest);
      });
      while (runs < RUNS) {
        if (runs && runs % 3 === 0) h.s.time.bio += DAY;
        const was = runs;
        r.needs.sleep = 0.2;
        r.needs.hunger = 0.5;
        expect(h.minds.startMaze(r.id, h.s)).toBe(true);
        expect(h.minds.mazeRat).toBe(r.id);
        for (let t = 0; t < 500 && runs === was; t++) h.run(1);
        expect(runs).toBe(was + 1);
        expect(h.minds.mazeRat).toBe(null);
        h.run(4);
      }
      expect(h.s.maze.runs.length).toBe(RUNS);
      expect(h.s.maze.runs[0]!.path.length).toBeLessThanOrEqual(482);
      expect(r.skills.maze!.trials).toBe(RUNS);
      h.minds.stopMaze(h.s);
      expect(r.where).toBe('cage');
    }
    console.log(
      `shortest ${best.toFixed(1)} m; walked`,
      len.map(x => x.toFixed(1)).join(' '),
      '; wrong turns',
      err.map(x => x.toFixed(1)).join(' '),
      `; ${clean} runs by the shortest way with ${blamed} mistakes`,
    );
    const late = (len[12]! + len[13]! + len[14]!) / 3;
    expect(late).toBeLessThan(len[0]! * 0.6);
    expect((len[1]! + len[2]! + len[3]!) / 3).toBeGreaterThan(late);
    // One lucky run is not knowing the way.
    expect(len[1]!).toBeGreaterThan(late * 1.3);
    expect(err[RUNS - 1]!).toBeLessThan(err[0]! * 0.4);
    expect(clean).toBeGreaterThan(20);
    // (Corners are cut, so now and then one step back hides in a short run.)
    expect(blamed).toBeLessThanOrEqual(2);
  }, 60000);
});
