/** What stands in the cage goes from one place to another in a hand, and nowhere else. */
// (First, for the stand-in of the hands.)
import { play, type Play } from './playkit';
import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { GameState, ItemKind, PlacedItem } from '../src/core/types';
import { CageSpace } from '../src/player/reach';
import { Shape } from '../src/player/route';
import { aboard } from '../src/world/aboard';
import type { Placed } from '../src/world/layout';
import { CAGE } from '../src/world/kinds';

const v = new Vector3();
/** Where it is now: on its place, or in the hand. */
const now = (g: Play, i: PlacedItem): Placed => (g.world as unknown as { m: { held: Placed | null } }).m.held ?? g.world.standing(i.id)!;
const thing = (g: Play, kind: ItemKind): PlacedItem => g.s.items.find(i => i.kind === kind)!;
async function leaning(change?: (s: GameState) => void, seed = 3, first = 0.5): Promise<Play> {
  const g = await play({
    seed,
    change: s => {
      s.housing.doorOpen = true;
      change?.(s);
    },
  });
  g.run(first);
  g.player.enter('lean');
  g.run(1.5);
  return g;
}
/** Points at it, says that it is to be moved, and points at where to. */
function choose(g: Play, i: PlacedItem, x: number, z: number, high = 0.03): void {
  const p = g.shows(v.set(i.x, i.y + high, i.z));
  g.pointer('move', p.x, p.y);
  g.run(0.2);
  if (!g.press(/^Move the/)) {
    g.pointer('down', p.x, p.y);
    g.run(0.05);
    g.pointer('up', p.x, p.y);
    g.run(0.3);
    expect(g.press(/^Move the/)).toBe(true);
  }
  // (The view follows a little, so it is pointed at again.)
  for (let n = 0; n < 8; n++) {
    const q = g.shows(v.set(x, CAGE.y + 0.01, z));
    g.pointer('move', q.x, q.y);
    g.run(0.2);
  }
}
/** What the animator notes of a rat for others to keep out of: four balls from rump to nose, and where and how it lies. */
function bodies(g: Play): void {
  for (const rt of g.minds.runtimes.values()) {
    const { body, rat } = rt,
      w = (rt.flesh ??= new Float64Array(22)),
      s = Math.cbrt(rat.weight / 0.3);
    [
      [-0.05, 0.028],
      [0, 0.03],
      [0.05, 0.026],
      [0.09, 0.016],
    ].forEach(([along, r], i) => {
      v.copy(body.pos)
        .addScaledVector(body.fwd, along! * s)
        .setY(body.pos.y + 0.028 * s)
        .toArray(w, i * 4);
      w[i * 4 + 3] = r! * s;
    });
    body.pos.toArray(w, 16);
    body.fwd.toArray(w, 19);
  }
}
/** Watches one thing and the hands for a while. */
function watch(g: Play, i: PlacedItem, seconds: number, each?: (held: boolean, t: number) => void) {
  const at = new Vector3(),
    was = new Vector3(i.x, i.y, i.z),
    inHand = new Vector3(),
    first = new Vector3(),
    q = new Quaternion(),
    home = { x: i.x, y: i.y, z: i.z },
    space = new CageSpace();
  space.sync(g.world.version, g.s);
  const solid = new Shape(space, g.world.standing(i.id)!),
    seen = { step: 0, slip: 0, alone: 0, held: 0, through: 0, early: false };
  let n = 0,
    before = false;
  bodies(g);
  g.run(seconds, t => {
    bodies(g);
    const p = now(g, i);
    if (!p) return;
    const held = !!i.held,
      arm = g.arms.find(a => a.root.visible),
      step = was.distanceTo(at.set(p.x, p.y, p.z));
    was.copy(at);
    seen.step = Math.max(seen.step, step);
    // (As it is let go it goes down the last millimetre onto the bedding.)
    if (step > (before && !held ? 1.5e-3 : 5e-4) && !(held && (arm || p.y < CAGE.y))) seen.alone++;
    before = held;
    if (held) {
      seen.held++;
      if (i.x !== home.x || i.z !== home.z) seen.early = true;
      if (arm) {
        // Where it lies in the hand, once that has closed.
        inHand.subVectors(at, arm.at).applyQuaternion(q.copy(arm.turn).invert());
        if (n++ === 40) first.copy(inHand);
        if (n > 40) seen.slip = Math.max(seen.slip, Math.abs(inHand.length() - first.length()));
      }
      if (p.x < CAGE.x1 - 0.12 && !solid.fits(p.x, p.y, p.z, p.yaw, -0.006)) seen.through++;
    }
    each?.(held, t);
  });
  return seen;
}
// (The seeds are ones in which no rat stands in the way for longer than this takes: then the hand waits, and says so.)
it.each([
  ['foodBowl', -2.4, -0.1, 3],
  ['chewBlock', -2.45, -0.2, 2],
  ['ball', -2.5, 0.02, 3],
] as const)(
  'a hand brings the %s where it is to stand',
  async (kind, x, z, seed) => {
    const g = await leaning(undefined, seed),
      i = thing(g, kind),
      from = { x: i.x, z: i.z };
    choose(g, i, x, z);
    expect(g.press(/^Put the/)).toBe(true);
    const seen = watch(g, i, 8);
    expect(Math.hypot(i.x - from.x, i.z - from.z)).toBeGreaterThan(0.08);
    expect(i.held).toBeUndefined();
    expect(seen.held).toBeGreaterThan(40);
    // Never faster than a hand carries it, never by itself, and not a finger's breadth to and fro in the hand.
    expect(seen.step).toBeLessThan(0.009);
    expect(seen.alone).toBe(0);
    expect(seen.slip).toBeLessThan(0.012);
    expect(seen.early).toBe(false);
    expect(seen.through).toBe(0);
  },
  30_000,
);

it('a ball that was nudged away while the hand came for it is taken from where it lies now', async () => {
  for (const after of [0.7, 1.5]) {
    const g = await leaning(),
      i = thing(g, 'ball');
    choose(g, i, -2.5, 0.02);
    expect(g.press(/^Put the/)).toBe(true);
    g.run(after);
    i.x -= 0.04;
    i.z += 0.04;
    g.bus.emit('changed', { what: 'items' });
    const was = new Vector3(i.x, i.y, i.z),
      at = new Vector3();
    let step = 0;
    g.run(8, () => {
      const p = now(g, i);
      step = Math.max(step, was.distanceTo(at.set(p.x, p.y, p.z)));
      was.copy(at);
    });
    expect(Math.hypot(i.x + 2.5, i.z - 0.02)).toBeLessThan(0.05);
    expect(step).toBeLessThan(0.009);
  }
}, 30_000);

it('what is taken out is in the hand until it is out of sight, and then once in the cupboard', async () => {
  const g = await leaning(),
    i = thing(g, 'chewBlock'),
    stock = g.s.economy.stock.chewBlock ?? 0;
  choose(g, i, -2.45, -0.2);
  expect(g.press('Take it out')).toBe(true);
  let low = 9;
  const seen = watch(g, i, 14, () => {
    if (!g.s.items.includes(i)) return;
    low = now(g, i).y;
    expect(g.s.economy.stock.chewBlock ?? 0).toBe(stock);
  });
  expect(g.s.items.includes(i)).toBe(false);
  expect(g.s.economy.stock.chewBlock).toBe(stock + 1);
  expect(seen.alone).toBe(0);
  expect(low).toBeLessThan(CAGE.y);
}, 30_000);

it.each(['called off', 'left for the laptop'])(
  '%s on the way, it comes back to where it was',
  async how => {
    const g = await leaning(),
      i = thing(g, 'foodBowl'),
      from = { ...i };
    choose(g, i, -2.5, -0.2);
    g.press(/^Put the/);
    let called = false;
    const seen = watch(g, i, 9, held => {
      const p = now(g, i);
      if (held && !called && Math.hypot(p.x - from.x, p.z - from.z) > 0.12) {
        called = true;
        if (how === 'called off') {
          g.key('KeyX');
          g.key('KeyX', true);
        } else expect(g.player.enter('laptop')).toBe(true);
      }
      if (held) expect(g.player.mode).toBe('lean');
    });
    expect(called).toBe(true);
    expect(seen.alone).toBe(0);
    expect(seen.step).toBeLessThan(0.009);
    expect(i).toEqual(from);
    expect(g.player.mode).toBe(how === 'called off' ? 'lean' : 'laptop');
  },
  30_000,
);

it('whoever is in the tunnel is let out before it is moved', async () => {
  const g = await leaning(),
    i = thing(g, 'tunnel'),
    inside = () => aboard(g.world.standing(i.id)!, g.s)[0];
  for (let n = 0; n < 200 && !inside(); n++) g.run(0.5);
  const { body } = g.minds.runtimes.get(inside()!.id)!;
  choose(g, i, -2.5, -0.12, 0.1);
  g.press(/^Put the/);
  const was = body.pos.clone();
  let jump = 0,
    carried = 0;
  watch(g, i, 26, held => {
    jump = Math.max(jump, was.distanceTo(body.pos));
    was.copy(body.pos);
    if (held) carried += aboard(now(g, i), g.s).length;
  });
  expect(g.said.join()).toMatch(/is in the tunnel. You tap it and wait/);
  expect(i.held).toBeUndefined();
  expect(carried).toBe(0);
  expect(jump).toBeLessThan(0.03);
}, 30_000);

it('hungry friends round the bowl do not keep it from being moved', async () => {
  for (const seed of [2, 7]) {
    const g = await leaning(
        s => {
          for (const r of Object.values(s.rats)) {
            r.trust = 0.85;
            r.needs.hunger = 0.9;
          }
        },
        seed,
        4,
      ),
      i = thing(g, 'foodBowl');
    choose(g, i, -2.46, 0.02);
    g.press(/^Put the/);
    const seen = watch(g, i, 20);
    expect(seen.held).toBeGreaterThan(40);
    expect(seen.alone).toBe(0);
    expect(i.held).toBeUndefined();
    expect(Math.abs(i.z - 0.02)).toBeLessThan(0.08);
  }
}, 60_000);

it.each(['hung at the other end', 'called off', 'put away'])(
  'the bottle on the wire goes there in the hand, too: %s',
  async how => {
    const g = await leaning(s => {
        // (The last one stays.)
        s.items.push({ ...s.items.find(i => i.kind === 'waterBottle')!, id: 'other', x: CAGE.x1, z: -0.3, yaw: -Math.PI / 2 });
      }),
      i = thing(g, 'waterBottle'),
      from = { ...i },
      { m } = g.world as unknown as { m: { held: Placed | null } },
      at = new Vector3(i.x, i.y, i.z);
    choose(g, i, -2.5, -0.47, 0.12);
    expect(g.press(how === 'put away' ? 'Take it out' : /^Put the/)).toBe(true);
    let step = 0,
      alone = 0,
      crossed = 0,
      called = false;
    g.run(14, () => {
      const now = m.held ?? i,
        hand = g.arms.some(a => a.root.visible);
      if (!g.s.items.includes(i)) return;
      const d = at.distanceTo(v.set(now.x, now.y, now.z));
      at.copy(v);
      if (hand && now.y > CAGE.y) step = Math.max(step, d);
      if (d > 5e-4 && !(m.held && hand)) alone++;
      // It never passes through the cage.
      if (now.x < CAGE.x1 && now.z < CAGE.z1 - 0.01 && now.z > CAGE.z0 + 0.01 && now.y > CAGE.y) crossed++;
      if (how === 'called off' && !called && now.z < -0.1 && now.y > CAGE.y) {
        called = true;
        g.key('KeyX');
        g.key('KeyX', true);
      }
    });
    expect(step).toBeLessThan(0.025);
    expect(alone).toBe(0);
    expect(crossed).toBe(0);
    expect(m.held).toBeNull();
    if (how === 'put away') return void expect(g.s.items.includes(i)).toBe(false);
    if (how === 'called off') {
      expect(called).toBe(true);
      return void expect(i).toEqual(from);
    }
    expect(i.z).toBeCloseTo(CAGE.z0, 1);
    expect(i.held).toBeUndefined();
  },
  30_000,
);

it('a hand that has just put a thing down behind the wire beside the door comes out of there without a jerk', async () => {
  const g = await leaning(),
    i = thing(g, 'foodBowl'),
    last = [new Vector3(), new Vector3()],
    pace = [new Vector3(), new Vector3()],
    up = [0, 0];
  choose(g, i, -2.42, -0.25);
  g.press(/^Put the/);
  g.run(2.4);
  expect(i.held).toBe(true);
  g.key('Escape');
  let kick = 0,
    closed = false;
  g.run(9, () => {
    g.arms.forEach((arm, k) => {
      if (!arm.root.visible) return void (up[k] = 0);
      v.subVectors(arm.at, last[k]!);
      if (up[k]!++ > 1) kick = Math.max(kick, 60 * v.distanceTo(pace[k]!));
      pace[k]!.copy(v);
      last[k]!.copy(arm.at);
    });
    // Off to the next thing at once.
    if (!i.held && !closed) closed = g.press('Close the door');
  });
  expect(closed).toBe(true);
  expect(g.s.housing.doorOpen).toBe(false);
  expect(kick, 'm/s from one step to the next').toBeLessThan(0.6);
}, 30_000);
