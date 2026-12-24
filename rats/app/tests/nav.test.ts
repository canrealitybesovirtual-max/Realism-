import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '../src/core/rng';
import type { GameState, NavHit, PathStep, Where } from '../src/core/types';
import { openSpot, roomFor } from '../src/mind/crowd';
import type { Hub } from '../src/mind/hub';
import { CAGE, D, DECK, DIVIDER_Z, HEADROOM, MAZE, MAZE_X0, MAZE_Z0, cageTop } from '../src/world/kinds';
import type { WorldModel } from '../src/world/model';
import { distXZ, type Box } from '../src/world/shapes';
import { ADULT, PUP, item, setup, wall } from './worldkit';

// (These play out long stretches of life; a busy machine needs its time.)
vi.setConfig({ testTimeout: 120000 });

const distXZ2 = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
const hit = (): NavHit => ({ pos: new Vector3(), normal: new Vector3(), surface: 'floor' });
const copy = (p: PathStep[]): PathStep[] => p.map((s) => ({ ...s, pos: s.pos.clone(), normal: s.normal.clone() }));
const length = (p: PathStep[]): number => p.reduce((n, s, i) => (i ? n + s.pos.distanceTo(p[i - 1]!.pos) : 0), 0);
/** Points every 5 mm along the steps a rat walks (links between patches jump, squeeze or climb and are checked on their own). */
function* along(p: PathStep[]): Generator<{ p: Vector3; how: string }> {
  const q = new Vector3();
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!,
      b = p[i]!,
      n = Math.max(1, Math.ceil(a.pos.distanceTo(b.pos) / 0.005));
    for (let k = 0; k <= n; k++) yield { p: q.lerpVectors(a.pos, b.pos, k / n), how: b.how };
  }
}
const solid = (m: WorldModel, zone: Where): Box[] => m.placed.filter((p) => p.item.zone === zone).flatMap((p) => p.boxes);
const furnish = (s: GameState): void => {
  item(s, 'shelf', 'cage', CAGE.x0, CAGE.y + 0.2, CAGE.z - 0.15);
  item(s, 'ramp', 'cage', -2.6, 0, CAGE.z - 0.15);
  item(s, 'rope', 'cage', -2.5, 0, CAGE.z + 0.05);
  item(s, 'tunnel', 'cage', -2.4, 0, CAGE.z + 0.15, 0, 2);
};

describe('the furnished cage', () => {
  for (const [name, change] of [
    ['new game', undefined],
    ['crowded', furnish],
    [
      'tall',
      (s: GameState) => {
        s.housing.cage = 'tall';
        furnish(s);
      },
    ],
  ] as const) {
    it(`${name}: every affordance can be reached from everywhere`, () => {
      const { m, s } = setup(change),
        rng = makeRng(3),
        a = hit(),
        all = m.affordances('cage');
      expect(all.length).toBeGreaterThan(15);
      expect(s.items.filter((i) => !m.get(i.id)).map((i) => i.kind)).toEqual([]);
      for (let i = 0; i < 120; i++) {
        expect(m.randomPoint('cage', rng, a)).toBe(true);
        for (const f of all)
          if (!m.path(a.pos, f.pos, 'cage', ADULT)) throw new Error(`${f.id} not reachable from ${a.pos.toArray().join()}`);
      }
    }, 120_000);
  }
  it('who eats or chews has floor under its whole body', () => {
    const { m } = setup(),
      p = new Vector3(),
      h = hit();
    const meals = m.affordances('cage').filter((a) => a.kind === 'food' || a.kind === 'chew');
    expect(meals.filter((a) => a.kind === 'food').length).toBeGreaterThanOrEqual(3);
    for (const a of meals) {
      p.set(a.pos.x - Math.sin(a.yaw) * 0.06, a.pos.y, a.pos.z - Math.cos(a.yaw) * 0.06);
      expect(m.project(p, 'cage', h, 0.05), a.id).toBe(true);
      expect(distXZ2(p, h.pos), a.id).toBeLessThan(0.012);
    }
  });
  it('finds floor with room to romp, and says where there is none', () => {
    const { m, s } = setup(),
      hub = { world: m, hit: hit() } as unknown as Hub,
      out = new Vector3(),
      nest = s.items.find((i) => i.kind === 'nestBox')!,
      inNest = m.affordances('cage').find((a) => a.itemId === nest.id && a.kind === 'sleep')!.pos;
    expect(roomFor(hub, 'cage', inNest, 0.12)).toBe(false);
    expect(openSpot(hub, 'floor', new Vector3(0, 0, 0.3), 0.12, out)).toBe(true);
    expect(roomFor(hub, 'floor', out, 0.12)).toBe(true);
    const middle = new Vector3(CAGE.x, CAGE.y, CAGE.z + 0.05);
    expect(openSpot(hub, 'cage', middle, 0.09, out)).toBe(true);
    expect(roomFor(hub, 'cage', out, 0.09)).toBe(true);
    expect(out.distanceTo(middle)).toBeLessThan(0.42);
  });
  it('pups that cannot climb or jump still reach food, water, nest and tunnel', () => {
    const { m } = setup(),
      a = hit(),
      nest = m.affordances('cage').find((f) => f.kind === 'sleep' && m.get(f.itemId!)?.kind === 'nestBox')!;
    for (const f of m.affordances('cage'))
      if (f.kind === 'food' || f.kind === 'water' || (f.kind === 'hide' && m.get(f.itemId!)?.kind === 'tunnel')) {
        const p = m.path(nest.pos, f.pos, 'cage', PUP);
        expect(p, f.id).not.toBeNull();
        expect(p!.every((q) => q.how === 'walk' || q.how === 'squeeze')).toBe(true);
      }
    expect(m.project(new Vector3(-2.5, 0.85, CAGE.z + 0.05), 'cage', a)).toBe(true);
  });
  it('a closed cage holds every one of 10,000 random paths, and none cuts through a thing', () => {
    let longest = 0;
    for (const tall of [false, true]) {
      const { m, s } = setup((g) => {
          if (tall) g.housing.cage = 'tall';
          furnish(g);
        }),
        rng = makeRng(11),
        a = hit(),
        b = hit(),
        boxes = solid(m, 'cage'),
        top = cageTop(s.housing) + 0.001;
      let found = 0;
      for (let i = 0; i < 5000; i++) {
        m.randomPoint('cage', rng, a);
        m.randomPoint('cage', rng, b);
        const radius = rng.range(0.02, 0.036),
          p = m.path(a.pos, b.pos, 'cage', { climb: rng() < 0.8, jump: rng.range(0, 0.4), radius });
        if (!p) continue;
        found++;
        longest = Math.max(longest, length(p));
        for (const q of along(p)) {
          const { x, y, z } = q.p;
          if (x < CAGE.x0 - 1e-3 || x > CAGE.x1 + 1e-3 || z < CAGE.z0 - 1e-3 || z > CAGE.z1 + 1e-3 || y < CAGE.y || y > top)
            throw new Error(`left the cage at ${x},${y},${z}`);
          if (q.how === 'walk' && y < CAGE.y + 0.05)
            for (const o of boxes)
              if (
                o.y - o.hy < y + HEADROOM - 0.012 &&
                o.y + o.hy > y + 0.012 &&
                distXZ(o, x, z) < 0.006 &&
                !(m.get(o.id)!.kind === 'nestBox' && distXZ(o, x, z) < -0.012)
              ) {
                const it = m.get(o.id)!;
                if (it.kind !== 'ramp') throw new Error(`walked through ${it.kind} at ${x},${y},${z}`);
              }
        }
      }
      expect(found).toBeGreaterThan(4000);
    }
    expect(longest).toBeLessThan(6);
  }, 60000);
  it('keeps half a body away from things on open floor', () => {
    const { m } = setup(),
      rng = makeRng(5),
      a = hit(),
      b = hit(),
      boxes = solid(m, 'cage').filter((o) => o.y - o.hy < CAGE.y + 0.05),
      r = 0.034;
    for (let i = 0; i < 1500; i++) {
      do m.randomPoint('cage', rng, a);
      while (a.pos.y > 0.84);
      do m.randomPoint('cage', rng, b);
      while (b.pos.y > 0.84);
      const p = m.path(a.pos, b.pos, 'cage', { climb: false, jump: 0, radius: r });
      if (!p || p.some((q) => q.how !== 'walk')) continue;
      for (const q of along(p))
        if (q.p.distanceTo(p[0]!.pos) > 0.03 && q.p.distanceTo(p[p.length - 1]!.pos) > 0.03)
          for (const o of boxes) {
            const d = distXZ(o, q.p.x, q.p.z);
            if (o.y + o.hy > q.p.y + 0.01 && d < r - 0.004 && d > -0.012) throw new Error(`${m.get(o.id)!.kind} ${d}`);
          }
    }
  });
  it('never jumps further than a rat can', () => {
    const { m } = setup(furnish),
      rng = makeRng(9),
      a = hit(),
      b = hit();
    let jumps = 0;
    for (const jump of [0.1, 0.2, 0.3])
      for (let i = 0; i < 1200; i++) {
        m.randomPoint('cage', rng, a);
        m.randomPoint('cage', rng, b);
        const p = m.path(a.pos, b.pos, 'cage', { climb: true, jump, radius: 0.03 });
        if (!p) continue;
        for (let k = 1; k < p.length; k++) {
          if (p[k]!.how === 'jump') {
            jumps++;
            expect(p[k]!.pos.distanceTo(p[k - 1]!.pos)).toBeLessThanOrEqual(jump + 1e-4);
          }
          if (p[k]!.how === 'drop') expect(p[k]!.pos.distanceTo(p[k - 1]!.pos)).toBeLessThanOrEqual(Math.max(jump * 1.5, 0.16) + 1e-4);
        }
      }
    expect(jumps).toBeGreaterThan(50);
  });
  it('the divider keeps two groups apart, on the wire as well', () => {
    const { m } = setup((s) => {
        s.housing.divider = true;
      }),
      rng = makeRng(2),
      a = hit(),
      b = hit();
    let same = 0;
    for (let i = 0; i < 1500; i++) {
      m.randomPoint('cage', rng, a);
      m.randomPoint('cage', rng, b);
      const p = m.path(a.pos, b.pos, 'cage', ADULT),
        apart = a.pos.z < DIVIDER_Z !== b.pos.z < DIVIDER_Z;
      if (apart) expect(p).toBeNull();
      else if (p) {
        same++;
        for (const q of along(p)) expect(q.p.z < DIVIDER_Z).toBe(a.pos.z < DIVIDER_Z);
      }
    }
    expect(same).toBeGreaterThan(500);
  });
});

describe('the open door', () => {
  const ledge = new Vector3(CAGE.x1 + 0.026, CAGE.y, CAGE.z - 0.25),
    inside = new Vector3(-2.45, CAGE.y + 0.02, CAGE.z);
  it('lets a rat out onto the table ledge only while open', () => {
    const { m, s } = setup();
    expect(m.path(inside, ledge, 'cage', ADULT)).toBeNull();
    m.setDoor(true, s);
    const p = m.path(inside, ledge, 'cage', ADULT);
    expect(p).not.toBeNull();
    for (const q of along(copy(p!))) {
      expect(q.p.x).toBeLessThan(CAGE.table.x1);
      expect(q.p.x).toBeGreaterThan(CAGE.table.x0);
      expect(q.p.z).toBeGreaterThan(CAGE.table.z0);
      expect(q.p.z).toBeLessThan(CAGE.table.z1);
      expect(q.p.y).toBeGreaterThan(CAGE.y - 1e-3);
    }
    expect(m.path(ledge, inside, 'cage', ADULT)).not.toBeNull();
    expect(m.path(inside, ledge, 'cage', PUP)).toBeNull();
    m.setDoor(false, s);
    expect(m.path(inside, ledge, 'cage', ADULT)).toBeNull();
  });
  it('never offers the ledge as a place to stop', () => {
    const { m, s } = setup(),
      rng = makeRng(1),
      a = hit();
    m.setDoor(true, s);
    for (let i = 0; i < 3000; i++) {
      m.randomPoint('cage', rng, a);
      expect(a.pos.x).toBeLessThan(CAGE.x1);
    }
  });
});

describe('the rest of the room', () => {
  it('floor paths stay on free floor and rats can hide under furniture', () => {
    const { m } = setup(),
      g = m.ground('floor')!,
      rng = makeRng(4),
      a = hit(),
      b = hit();
    let n = 0;
    for (let i = 0; i < 800; i++) {
      m.randomPoint('floor', rng, a);
      m.randomPoint('floor', rng, b);
      const p = m.path(a.pos, b.pos, 'floor', ADULT);
      if (!p) continue;
      n++;
      for (const q of along(p)) expect(g.clear(q.p.x, q.p.z)).toBeGreaterThan(0.012);
    }
    expect(n).toBeGreaterThan(780);
    const hides = m.affordances('floor').filter((f) => f.kind === 'hide');
    expect(hides.length).toBeGreaterThan(3);
    for (const h of hides) expect(m.cover(h.pos, 'floor')).toBeGreaterThan(0.6);
  });
  it('bed and desk have edges no path crosses', () => {
    const { m } = setup(),
      rng = makeRng(6),
      a = hit(),
      b = hit();
    for (const zone of ['bed', 'desk'] as const) {
      const g = m.ground(zone)!;
      let n = 0;
      for (let i = 0; i < 500; i++) {
        m.randomPoint(zone, rng, a);
        m.randomPoint(zone, rng, b);
        const p = m.path(a.pos, b.pos, zone, ADULT);
        if (!p) continue;
        n++;
        for (const q of along(p)) expect(g.clear(q.p.x, q.p.z)).toBeGreaterThan(0.008);
      }
      expect(n).toBeGreaterThan(430);
    }
  });
  it('jump platforms ask for a jump of about their gap', () => {
    for (const v of [0, 1, 2]) {
      const { m } = setup((s) => {
          item(s, 'gap', 'floor', -1.6, 0, 0.7, 0, v);
        }),
        [p, q] = m.affordances('floor').filter((f) => f.kind === 'perch');
      expect(q).toBeDefined();
      const path = m.path(p!.pos, q!.pos, 'floor', { climb: false, jump: 0.45, radius: 0.03 })!,
        i = path.findIndex((s) => s.how === 'jump'),
        leap = path[i]!.pos.distanceTo(path[i - 1]!.pos);
      expect(leap).toBeGreaterThan(D.gap.gaps[v]!);
      expect(leap).toBeLessThan(D.gap.gaps[v]! + 0.09);
    }
  });
});

describe('the maze', () => {
  const C = MAZE.cell,
    at = (i: number, j: number): Vector3 => new Vector3(MAZE_X0 + (i + 0.5) * C, MAZE.y, MAZE_Z0 + (j + 0.5) * C),
    corridor = { climb: true, jump: 0.4, radius: 0.034 };
  /** Cell-to-cell shortest route by breadth first search, for comparison. */
  const cells = (walls: Set<string>, from: [number, number], to: [number, number]): number => {
    const seen = new Map([[from.join(), 0]]),
      q = [from];
    while (q.length) {
      const [i, j] = q.shift()!,
        d = seen.get([i, j].join())!;
      if (i === to[0] && j === to[1]) return d;
      for (const [a, b, w] of [
        [i + 1, j, `v${i + 1},${j}`],
        [i - 1, j, `v${i},${j}`],
        [i, j + 1, `h${i},${j + 1}`],
        [i, j - 1, `h${i},${j}`],
      ] as const)
        if (a >= 0 && b >= 0 && a < 8 && b < 8 && !walls.has(w) && !seen.has(`${a},${b}`)) {
          seen.set(`${a},${b}`, d + 1);
          q.push([a, b]);
        }
    }
    return -1;
  };
  it('open board: straight to the goal', () => {
    const { m } = setup((s) => {
        item(s, 'mazeStart', 'maze', MAZE_X0 + 0.07, 0, MAZE_Z0 + 0.07);
      }),
      p = m.path(at(0, 0), at(7, 7), 'maze', corridor)!;
    expect(length(p)).toBeCloseTo(Math.hypot(7, 7) * C, 2);
  });
  it('random mazes: finds a route whenever there is one, no longer than the shortest walk through the cells, and never through a wall', () => {
    const rng = makeRng(21);
    let solved = 0;
    for (let k = 0; k < 25; k++) {
      const walls = new Set<string>(),
        { m } = setup((s) => {
          for (let i = 0; i < 8; i++)
            for (let j = 0; j < 8; j++) {
              if (i && rng() < 0.4) {
                walls.add(`v${i},${j}`);
                wall(s, i, j, true, MAZE_X0, MAZE_Z0, C);
              }
              if (j && rng() < 0.32) {
                walls.add(`h${i},${j}`);
                wall(s, i, j, false, MAZE_X0, MAZE_Z0, C);
              }
            }
        });
      const n = cells(walls, [0, 0], [7, 7]),
        p = m.path(at(0, 0), at(7, 7), 'maze', corridor);
      expect(p === null).toBe(n < 0);
      if (!p) continue;
      solved++;
      expect(length(p)).toBeLessThanOrEqual(n * C + 1e-3);
      const boxes = solid(m, 'maze');
      for (const q of along(p)) for (const b of boxes) expect(distXZ(b, q.p.x, q.p.z)).toBeGreaterThan(0.028);
    }
    expect(solved).toBeGreaterThan(5);
  });
});

it('path finding is quick', () => {
  const { m } = setup(furnish),
    rng = makeRng(8),
    a = hit(),
    b = hit(),
    t: number[] = [];
  for (let i = 0; i < 3000; i++) {
    m.randomPoint('cage', rng, a);
    m.randomPoint('cage', rng, b);
    const s = performance.now();
    m.path(a.pos, b.pos, 'cage', ADULT);
    t.push(performance.now() - s);
  }
  const s = t.slice(500).sort((x, y) => x - y),
    q = (f: number): number => s[Math.floor(s.length * f)]!;
  console.log(`cage path ms: median ${q(0.5).toFixed(3)} p90 ${q(0.9).toFixed(3)} p99 ${q(0.99).toFixed(3)}`);
  expect(q(0.5)).toBeLessThan(1);
  expect(DECK.thick).toBeGreaterThan(0);
});

describe('a search spread over steps', () => {
  it('finds the same way as one in one go, and never looks at more than it may', () => {
    const { m } = setup(furnish),
      rng = makeRng(12),
      a = hit(),
      b = hit();
    let long = 0;
    for (let i = 0; i < 150; i++) {
      m.randomPoint('cage', rng, a);
      m.randomPoint('cage', rng, b);
      const whole = m.path(a.pos, b.pos, 'cage', ADULT),
        want = whole && copy(whole),
        job = { waiting: false },
        work = { left: 0 };
      let got: PathStep[] | null = null,
        steps = 0;
      do {
        work.left = 200;
        got = m.path(a.pos, b.pos, 'cage', { ...ADULT, job, work });
        expect(work.left).toBeGreaterThanOrEqual(0);
        steps++;
      } while (job.waiting && steps < 200);
      if (steps > 1) long++;
      expect(got?.length).toBe(want?.length);
      if (got && want) expect(length(got)).toBeCloseTo(length(want), 6);
    }
    expect(long).toBeGreaterThan(20);
  });
  it('one at a time: the next has to wait, and gets its turn when the first gives up or is done', () => {
    const { m } = setup(furnish),
      first = { waiting: false },
      second = { waiting: false },
      from = new Vector3(-2.75, 0.82, CAGE.z - 0.4),
      to = new Vector3(-2.3, 0.82, CAGE.z + 0.45),
      ask = (job: { waiting: boolean }, left: number): PathStep[] | null => m.path(from, to, 'cage', { ...ADULT, job, work: { left } });
    expect(ask(first, 70)).toBeNull();
    expect(first.waiting).toBe(true);
    expect(ask(second, 1e6)).toBeNull();
    expect(second.waiting).toBe(true);
    first.waiting = false;
    expect(ask(second, 1e6)).not.toBeNull();
    expect(second.waiting).toBe(false);
  });
});
