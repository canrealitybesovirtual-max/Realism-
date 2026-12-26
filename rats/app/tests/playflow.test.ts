/** Eyes and hands in the whole game: what is in the picture, and that neither ever goes where they cannot. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/core/rng';
import { HOUR, type RatId } from '../src/core/types';
import { POINT } from '../src/player/hand/limb';
import { CAGE, cageTop } from '../src/world/kinds';
import { play, type Bones, type Play } from './playkit';
import { map } from './worldkit';

const h = new Vector3(),
  a = new Vector3(),
  b = new Vector3();
const D = CAGE.door;
/** Metres from the camera to the cage; below 0 in it. */
const clear = (g: Play, p = g.camera.position): number =>
  Math.max(CAGE.x0 - p.x, p.x - CAGE.x1, CAGE.z0 - p.z, p.z - CAGE.z1, p.y - cageTop(g.s.housing));
/** How deep a piece of arm lies in the cage without having come through the open door. */
function through(g: Play, from: Vector3, to: Vector3): number {
  const lo = [CAGE.x0, CAGE.y, CAGE.z0],
    hi = [CAGE.x1, cageTop(g.s.housing), CAGE.z1],
    at = (t: number, i: number): number => from.getComponent(i) + (to.getComponent(i) - from.getComponent(i)) * t;
  let t0 = 0,
    t1 = 1,
    f0 = -1,
    f1 = -1;
  for (let i = 0; i < 3; i++) {
    const o = from.getComponent(i),
      d = to.getComponent(i) - o || 1e-12,
      [n, f, x, y] = d > 0 ? [(lo[i]! - o) / d, (hi[i]! - o) / d, i * 2, i * 2 + 1] : [(hi[i]! - o) / d, (lo[i]! - o) / d, i * 2 + 1, i * 2];
    if (n > t0) [t0, f0] = [n, x];
    if (f < t1) [t1, f1] = [f, y];
  }
  if (t0 >= t1) return 0;
  const ok = ([t, f]: [number, number]): boolean => {
    const y = at(t, 1),
      z = at(t, 2);
    return f < 0 || (f === 1 && g.s.housing.doorOpen && z > D.z0 - 0.03 && z < D.z1 + 0.03 && y > D.y0 - 0.03 && y < D.y1 + 0.03);
  };
  if (ok([t0, f0]) && ok([t1, f1])) return 0;
  let deep = 0;
  for (let k = 0; k <= 8; k++) {
    const t = t0 + ((t1 - t0) * k) / 8;
    deep = Math.max(deep, Math.min(...[0, 1, 2].flatMap(i => [at(t, i) - lo[i]!, hi[i]! - at(t, i)])));
  }
  return deep;
}
const pinch = (m: Bones, out: Vector3): Vector3 => {
  out.copy(POINT.pinch).x *= m.side;
  return out.applyQuaternion(m.turn).add(m.at);
};
/** The way a tap or a click on a point of the world is made. */
function tap(g: Play, p: Vector3, touch: boolean): void {
  const { x, y } = g.shows(p);
  g.pointer('move', x, y, { touch });
  g.pointer('down', x, y, { touch });
  g.run(0.06);
  g.pointer('up', x, y, { touch });
}
const first = (g: Play): RatId => [...g.minds.runtimes.keys()][0]!;

describe('looking into the nest box', () => {
  it.each([
    [1100, 700],
    [390, 844],
    [844, 390],
  ])(
    '%i x %i: the lid goes up and one looks down into it, until it is shut',
    async (w, h2) => {
      const g = await play({ w, h: h2 }),
        box = g.s.items.find(i => i.kind === 'nestBox')!,
        last = new Vector3();
      let near = 9,
        fast = 0;
      const watch = (): void => {
        near = Math.min(near, clear(g));
        fast = Math.max(fast, g.camera.position.distanceTo(last) * 60);
        last.copy(g.camera.position);
      };
      g.player.enter('lean');
      g.run(2);
      g.press('Open the door');
      g.run(2);
      tap(g, h.set(box.x, box.y + 0.12, box.z), w < h2 || h2 < 500);
      g.run(0.3);
      last.copy(g.camera.position);
      if (!box.lid) expect(g.press(/^(Lift the lid|Look into the nest box)$/)).toBe(true);
      g.run(5, watch);
      expect(box.lid).toBe(true);
      expect(g.heard.some(e => e.id === 'lidOpen')).toBe(true);
      // Steeply down, over the roof or past the end of the cage, and never in a hurry.
      expect(g.camera.rotation.x).toBeLessThan(-0.6);
      // The box fills the picture and is all in it.
      let x0 = 1,
        x1 = 0,
        y0 = 1,
        y1 = 0;
      for (const u of [-0.12, 0.12])
        for (const v of [-0.085, 0.085]) {
          const q = g.shows(
            h.set(box.x + u * Math.cos(box.yaw) + v * Math.sin(box.yaw), box.y + 0.01, box.z - u * Math.sin(box.yaw) + v * Math.cos(box.yaw)),
          );
          x0 = Math.min(x0, q.x);
          x1 = Math.max(x1, q.x);
          y0 = Math.min(y0, q.y);
          y1 = Math.max(y1, q.y);
        }
      expect(Math.min(x0, y0)).toBeGreaterThan(-0.05);
      expect(Math.max(x1, y1)).toBeLessThan(1.05);
      expect(Math.max(x1 - x0, y1 - y0)).toBeGreaterThan(0.6);
      // It stays as long as the lid is up, and the hand is out of the way.
      const eye = g.camera.position.clone();
      g.run(12, watch);
      expect(g.camera.position.distanceTo(eye)).toBeLessThan(0.02);
      expect(g.arms.some(m => m.root.visible)).toBe(false);
      expect(g.press('Close the lid')).toBe(true);
      g.run(5, watch);
      expect(box.lid).toBeFalsy();
      expect(g.camera.rotation.x).toBeGreaterThan(-1);
      expect(near).toBeGreaterThan(0.015);
      expect(fast).toBeLessThan(2);
    },
    60000,
  );

  it('is offered with the chosen rat that is in there', async () => {
    // (At noon, tired, in bed: it will still be there when one has made up one's mind.)
    const g = await play({
        change: s => {
          const box = s.items.find(i => i.kind === 'nestBox')!;
          s.time.bio += 18.5 * HOUR;
          for (const r of Object.values(s.rats)) {
            r.pos = [box.x, box.y + 0.02, box.z];
            r.needs.sleep = 0.95;
          }
        },
      }),
      box = g.s.items.find(i => i.kind === 'nestBox')!;
    g.player.enter('lean');
    g.run(1);
    g.press('Open the door');
    g.run(1.5);
    const inside = [...g.minds.runtimes].find(([, { body }]) => Math.hypot(body.pos.x - box.x, body.pos.z - box.z) < 0.1);
    expect(inside).toBeTruthy();
    g.player.select(inside![0]);
    g.run(1);
    expect(g.press('Look into the nest box')).toBe(true);
    g.run(3);
    expect(box.lid).toBe(true);
    expect(g.prompts.map(p => p.text)).toContain('Close the lid');
  }, 60000);
});

it('a press on a shut nest box means the box, though rats are at home in it', async () => {
  const g = await play({
      change: s => {
        const box = s.items.find(i => i.kind === 'nestBox')!;
        s.time.bio += 18.5 * HOUR;
        for (const r of Object.values(s.rats)) {
          r.pos = [box.x, box.y + 0.02, box.z];
          r.needs.sleep = 0.95;
        }
      },
    }),
    box = g.s.items.find(i => i.kind === 'nestBox')!;
  g.player.enter('lean');
  g.run(2);
  g.press('Open the door');
  g.run(2);
  tap(g, new Vector3(box.x + 0.03, box.y + 0.1, box.z), true);
  g.run(0.3);
  expect(g.player.selected).toBe(null);
  expect(g.prompts.map(p => p.text)).toContain('Lift the lid');
}, 60000);

describe('a rat card, and something in the hand', () => {
  it.each([
    [1100, 700],
    [900, 560],
    [844, 390],
    [390, 844],
  ])(
    '%i x %i: hand, treat and the chosen rat stay beside the card',
    async (w, h2) => {
      const touch = w < 500 || h2 < 400;
      let all = 0;
      for (const tool of ['treat', 'clicker'] as const)
        for (const open of [true, false]) {
          let n = 0,
            good = 0;
          // (More than one evening: now and then one sits in a corner where neither hand gets to it.)
          for (const seed of [1, 2, 3]) {
            const g = await play({ w, h: h2, seed }),
              id = first(g),
              view = g.views.get(id)!,
              card = w < 500 ? { left: 0, right: w, top: h2 * 0.58, bottom: h2 } : { left: w - 342, right: w - 14, top: 14, bottom: h2 - 104 };
            g.player.enter('lean');
            g.run(2);
            if (open) g.press('Open the door');
            g.run(2);
            g.player.select(id);
            g.card = card;
            g.player.setTool(tool);
            g.run(2);
            const free = (p: Vector3): boolean => {
              const { x, y } = g.shows(p);
              return x > 0 && x < 1 && y > 0 && y < 1.04 && !(x * w > card.left && y * h2 > card.top && y * h2 < card.bottom);
            };
            for (let k = 0; k < 4; k++) {
              if (free(view.headPos(h))) tap(g, h, touch);
              expect(g.player.selected).toBe(id);
              g.run(5, t => {
                const m = g.arms.find(x => x.root.visible);
                if (t < 2.5) return;
                n++;
                // (While it sits there and eats what it got, the hand is out of its way.)
                const eats = g.minds.runtimes.get(id)!.act.holding === 'treat';
                if (free(view.headPos(h)) && (eats || (m && free(pinch(m, a))))) good++;
              });
            }
          }
          // (When the eyes follow it past the open door the hand goes round that, or the other one takes over.)
          expect(good / n, `${tool}, door ${open ? 'open' : 'shut'}`).toBeGreaterThan(0.6);
          all += good / n / 4;
        }
      expect(all).toBeGreaterThan(0.87);
    },
    60000,
  );
});

it('a quick tap on a rat holds the treat out to it, even one that no frame has seen', async () => {
  const g = await play({ w: 390, h: 844 }),
    id = first(g);
  g.player.enter('lean');
  g.run(2);
  g.press('Open the door');
  g.player.select(id);
  g.player.setTool('treat');
  g.run(3);
  const { x, y } = g.shows(g.views.get(id)!.headPos(h));
  g.pointer('down', x, y, { touch: true });
  g.pointer('up', x, y, { touch: true });
  let deep = 9;
  g.run(5, () => {
    const m = g.arms.find(q => q.root.visible);
    if (m) deep = Math.min(deep, pinch(m, a).x);
  });
  expect(deep).toBeLessThan(CAGE.x1 - 0.05);
});

it('a hand is laid down where one taps, also when one sees that place through the open leaf of the door', async () => {
  for (const seed of [1, 5]) {
    const g = await play({ seed });
    g.player.enter('lean');
    g.run(2);
    g.press('Open the door');
    g.run(3);
    tap(g, new Vector3(-2.36, CAGE.y + 0.01, 0.02), false);
    g.run(2.5);
    expect(g.s.housing.doorOpen).toBe(true);
    expect(g.arms.some(m => m.root.visible && m.at.x < CAGE.x1 - 0.03)).toBe(true);
  }
}, 30000);

it('a treat is held out before the nose of the rat that is tapped, however often, by whichever hand gets there', async () => {
  let far = 0,
    n = 0;
  // (Homes in which it goes on looking out of the nest box: deep in there no hand gets to it.)
  for (const seed of [4, 9, 10]) {
    const g = await play({ w: 844, h: 390, seed }),
      id = first(g),
      head = (): Vector3 => g.views.get(id)!.headPos(h);
    g.player.enter('lean');
    g.run(2);
    g.press('Open the door');
    g.run(2);
    g.player.select(id);
    g.player.setTool('treat');
    g.run(2);
    for (let k = 0; k < 3; k++) {
      tap(g, head(), true);
      g.run(5, t => {
        // (For as long as it stays where it was tapped, and the hand is there.)
        const m = g.arms.find(q => q.root.visible),
          rt = g.minds.runtimes.get(id)!;
        if (t < 3.5 || !m || rt.act.holding || rt.body.speed > 0.01) return;
        n++;
        if (pinch(m, a).distanceTo(head()) > 0.12) far++;
      });
    }
  }
  expect(n).toBeGreaterThan(300);
  expect(far / n).toBeLessThan(0.1);
}, 60000);

it('a leap is followed to where it ends', async () => {
  let frames = 0,
    lost = 0;
  for (const seed of [1, 2, 3]) {
    const g = await play({ seed });
    g.player.enter('lean');
    g.run(150, () => {
      const id = g.player.watched,
        rt = id && g.minds.runtimes.get(id);
      if (!rt || !rt.leap) return;
      frames++;
      const q = g.shows(g.views.get(id)!.headPos(h));
      if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) lost++;
    });
  }
  expect(frames).toBeGreaterThan(100);
  expect(lost / frames).toBeLessThan(0.05);
}, 60000);

it('things sound like what they are put on', async () => {
  const g = await play(),
    bowl = g.s.items.find(i => i.kind === 'foodBowl')!;
  g.player.enter('lean');
  g.run(1);
  g.press('Open the door');
  g.run(2);
  tap(g, h.set(bowl.x, bowl.y + 0.03, bowl.z), false);
  g.run(0.3);
  expect(g.press('Move the food bowl')).toBe(true);
  g.run(2);
  g.heard.length = 0;
  for (const x of [-2.4, -2.5, -2.6, -2.7])
    for (const z of [CAGE.z - 0.05, CAGE.z + 0.05, CAGE.z + 0.15, CAGE.z - 0.15]) {
      const q = g.shows(h.set(x, CAGE.y + CAGE.bed, z));
      g.pointer('move', q.x, q.y);
      g.run(0.4);
      if (!g.heard.some(e => e.id === 'place')) g.press('Put the food bowl here');
      g.run(0.2);
    }
  expect(g.heard.find(e => e.id === 'place')?.surface).toBe('bedding');
});

it('whatever one does, in whatever order, eyes and hands stay where they can be', async () => {
  const out: string[] = [];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const [w, h2] = (
        [
          [1100, 700],
          [390, 844],
          [900, 560],
          [844, 390],
          [1600, 900],
          [768, 1024],
        ] as const
      )[seed % 6]!,
      o = { touch: seed % 2 === 0 },
      g = await play({
        seed,
        w,
        h: h2,
        change: s => {
          if (seed % 3 === 0) s.housing.cage = 'tall';
          s.economy.stock.treat = 30;
          for (const r of Object.values(s.rats)) r.trust = [0.05, 0.5, 0.95][seed % 3]!;
        },
      }),
      R = makeRng(seed * 77 + 1),
      did: string[] = [],
      eye = g.camera.position,
      last = eye.clone(),
      v = new Vector3(),
      was = new Vector3();
    let now = 0,
      turned = -9;
    const bad = (what: string, n: number): void => {
      if (out.length < 30) out.push(`${seed} at ${now.toFixed(1)} s ${g.player.mode}: ${what} ${n.toFixed(2)} after ${did.slice(-5).join(', ')}`);
    };
    const check = (): void => {
      now += 1 / 60;
      if (!Number.isFinite(eye.x + eye.y + eye.z + g.camera.fov)) bad('nowhere', 0);
      v.subVectors(eye, last).multiplyScalar(60);
      // (While one drags the view oneself it goes as fast as one drags.)
      if (now - turned > 0.5) {
        if (v.length() > 3.6) bad('too fast', v.length());
        if (v.distanceTo(was) > 1.35) bad('a jolt', v.distanceTo(was));
      }
      was.copy(v);
      last.copy(eye);
      if (clear(g) < 0.015) bad('eye in the wire', clear(g));
      for (const { name, min, max } of map.boxes)
        if (name !== 'cage' && [eye.x, eye.y, eye.z].every((x, i) => x > min[i]! - 0.015 && x < max[i]! + 0.015)) bad(`eye in the ${name}`, 0);
      for (const [id, view] of g.views)
        if (g.s.rats[id]!.where !== 'shoulder' && view.headPos(h).distanceTo(eye) < 0.08) bad('a nose at the eye', h.distanceTo(eye));
      for (const m of g.arms) {
        if (!m.root.visible) continue;
        a.set(0, 0, -0.1).applyQuaternion(m.turn).add(m.at);
        const deep = Math.max(through(g, a, m.at) - 0.015, through(g, m.at, m.elbow));
        if (deep > 0.03) bad('an arm through the wire', deep);
      }
    };
    /** A spot of the picture: a rat, a thing, or anywhere. */
    const spot = (): { x: number; y: number } => {
      const ids = [...g.views.keys()],
        i = R.pick(g.s.items),
        k = R();
      if (k < 0.5) g.views.get(R.pick(ids))!.backPos(b);
      else b.set(i.x, i.y + 0.06, i.z);
      const q = g.shows(b);
      return k < 0.85 && q.z < 1 && q.x > 0 && q.x < 1 && q.y > 0 && q.y < 1 ? q : { x: R(), y: R() };
    };
    const hold = (seconds: number): void => {
      const { x, y } = spot();
      g.pointer('move', x, y, o);
      g.pointer('down', x, y, o);
      g.run(seconds, check);
      g.pointer('up', x, y, o);
    };
    const acts: [number, string, () => void][] = [
      [
        9,
        'button',
        () => {
          const p = R.pick(g.prompts);
          did.push(p.text);
          p.act();
        },
      ],
      [5, 'tap', () => hold(0.08)],
      [3, 'hold', () => hold(1 + 2 * R())],
      [
        2,
        'drag',
        () => {
          const x = R(),
            y = R(),
            dx = (R() - 0.5) * 0.03,
            dy = (R() - 0.5) * 0.025;
          g.pointer('down', x, y, o);
          for (let i = 1; i <= 20; i++) {
            g.pointer('move', x + dx * i, y + dy * i, { ...o, dx: dx * w, dy: dy * h2 });
            g.run(1 / 60, check);
            turned = now;
          }
          g.pointer('up', x + dx * 20, y + dy * 20, o);
        },
      ],
      [2, 'wheel', () => g.wheel(R.int(-4, 4))],
      [2, 'tool', () => g.player.setTool(R.pick(['hand', 'hand', 'treat', 'clicker', 'broom'] as const))],
      [1, 'choose', () => g.player.select(R() < 0.4 ? null : R.pick(Object.keys(g.s.rats)))],
      [1, 'key', () => g.key(R.pick(['KeyE', 'KeyF', 'KeyR', 'KeyC', 'KeyX', 'KeyQ', 'KeyH']))],
      [1, 'go', () => g.player.enter(R.pick(['walk', 'lean', 'lean', 'sit', 'maze'] as const))],
      [
        1,
        'walk',
        () => {
          const k = R.pick(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
          g.key(k, false);
          g.run(R(), check);
          g.key(k);
        },
      ],
    ];
    while (now < 70) {
      let k = R() * acts.reduce((n, x) => n + x[0], 0);
      const [, name, act] = acts.find(x => (k -= x[0]) < 0)!;
      if (name === 'button' && !g.prompts.length) continue;
      if (name !== 'button') did.push(name);
      act();
      g.run(R() < 0.35 ? R() * 0.4 : R() * 3, check);
      if (g.player.mode === 'laptop') {
        g.run(2, check);
        g.shut();
        g.run(2, check);
      }
    }
  }
  expect(out).toEqual([]);
}, 120000);

describe('a rat beside the door', () => {
  it('is out of reach, and one is told so instead of that it does not want to', async () => {
    const g = await play({ change: s => Object.values(s.rats).forEach(r => (r.trust = 0.8)) }),
      id = first(g),
      p = g.minds.runtimes.get(id)!.body.pos,
      still = (): void => void Object.assign(p, { x: -2.3, z: 0.42 });
    g.player.enter('lean');
    g.run(3);
    g.press(/Open the door/);
    g.run(2);
    g.player.select(id);
    g.run(0.5, still);
    expect(g.press(/Pick up/)).toBe(true);
    g.run(3, still);
    expect(g.player.holding).toBeNull();
    expect(g.said.join()).toMatch(/out of reach/);
    g.run(5, still);
    expect(g.said.join()).not.toMatch(/would rather not/);
  });
});
