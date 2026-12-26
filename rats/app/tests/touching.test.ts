/** Hand and rat, step by step, with their real bodies: what goes from one to the other, and where fingers and fur meet. */
import { type InstancedMesh, Matrix4, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { RatId } from '../src/core/types';
import type { Hub } from '../src/mind/hub';
import { meetHand } from '../src/mind/trust';
import { POINT } from '../src/player/hand/limb';
import { DOOR, WALL } from '../src/player/reach';
import { CAGE } from '../src/world/kinds';
import { against, skins } from './fleshkit';
import { Live } from './livekit';
import { play, STEP, type Play } from './playkit';

const at = (o: Object3D): Vector3 => (o.updateWorldMatrix(true, false), new Vector3().setFromMatrixPosition(o.matrixWorld)),
  mm = (a: Vector3, b: Vector3): number => a.distanceTo(b) * 1000;
/** Where the last treat that lies about is drawn. */
const drawn = (g: Play): Vector3 => {
  const all = g.world.root.getObjectByName('treats') as InstancedMesh,
    m = new Matrix4();
  all.getMatrixAt(all.count - 1, m);
  return new Vector3().setFromMatrixPosition(m);
};

/** Holds a treat out to one after the other until `n` have been taken; `each` sees every step. */
function feed(L: Live, n: number, each: () => void): RatId[] {
  const { stock } = L.g.s.economy,
    who: RatId[] = [];
  let had = stock.treat!;
  L.g.player.setTool('treat');
  for (let k = 0; k < 60 * 90 && who.length < n; k++) {
    const eats = [...L.g.minds.runtimes].find(([, r]) => r.act.holding === 'treat');
    if (k % 120 === 0 && !eats) {
      const id = L.out();
      if (id) L.hover(L.back(id));
    }
    L.step(1, each);
    if (stock.treat === had) continue;
    had = stock.treat!;
    who.push([...L.g.minds.runtimes].find(([, r]) => r.act.holding === 'treat')![0]);
  }
  return who;
}

describe('a treat from hand to mouth', () => {
  for (const [seed, trust] of [
    [5, 0.8],
    [11, 0.35],
  ] as const)
    it(`is taken with the teeth, never leaps and is never nowhere or twice there (${seed})`, async () => {
      const L = await Live.make({ seed, trust }),
        stock = (): number => L.g.s.economy.stock.treat!;
      L.leanIn();
      let last = stock(),
        inHand: Vector3 | null = null,
        aside = 0;
      const mouths = (): Object3D[] =>
        [...L.g.bodies!.dolls.keys()].filter(id => L.g.minds.runtimes.get(id)!.act.holding === 'treat').map(id => L.held(id)!);
      const who = feed(L, 3, () => {
        const taken = last - stock(),
          prop = L.prop();
        last = stock();
        if (taken) {
          // The very step in which the fingers no longer have it, one mouth has, and it lies there as it lay between the fingers.
          expect(taken).toBe(1);
          expect(prop).toBeNull();
          const there = mouths();
          expect(there.some(o => o && mm(at(o), inHand!) < 9)).toBe(true);
          aside++;
        }
        inHand = prop ? at(prop) : null;
      });
      expect(who.length).toBe(3);
      expect(aside).toBe(3);
    }, 60_000);

  it('is got at from where thumb and forefinger open: no face goes through the knuckles for it', async () => {
    const kit = await skins(),
      deep: number[] = [];
    for (const seed of [5, 11, 3, 8]) {
      const L = await Live.make({ seed, skins: kit });
      L.leanIn();
      let most = 0,
        frames = 0;
      feed(L, 4, () => {
        for (const [id, { act }] of L.g.minds.runtimes) {
          if (act.id !== 'take' || !L.hand) continue;
          frames++;
          most = Math.max(most, against(L.hand, L.g.bodies!.dolls.get(id)!)?.deep ?? 0);
        }
        if (!frames || [...L.g.minds.runtimes.values()].some(r => r.act.id === 'take')) return;
        deep.push(most * 1000);
        most = frames = 0;
      });
    }
    deep.sort((x, y) => x - y);
    expect(deep.length).toBeGreaterThan(11);
    // (Lips and whiskers touch the fingertips.)
    expect(deep[deep.length >> 1]!).toBeLessThan(6);
    expect(deep.filter(d => d > 12).length / deep.length).toBeLessThan(0.2);
  }, 120_000);

  it('hangs still while she comes round to it past the bowl, and she keeps her head out of the fingers', async () => {
    const g = await play({
        seed: 3,
        skins: await skins(),
        change: s => {
          for (const r of Object.values(s.rats)) r.trust = 0.92;
        },
      }),
      { hub } = g.minds as unknown as { hub: Hub },
      id = Object.keys(g.s.rats)[0]!,
      a = hub.agents.get(id)!,
      spot = new Vector3(-2.47, CAGE.y + 0.02, 0.06);
    if (hub.world.project(spot, 'cage', hub.hit, 0.3)) spot.copy(hub.hit.pos);
    a.begin(
      'sits',
      2,
      (function* () {
        a.body.fwd.set(Math.sin(1.4), 0, Math.cos(1.4));
        a.place(spot, new Vector3(0, 1, 0));
        a.set('sniff', { dur: 99 });
        yield () => false;
      })(),
    );
    g.player.enter('lean');
    g.run(2.5);
    g.press('Open the door');
    g.run(2);
    g.player.select(id);
    g.player.setTool('treat');
    g.run(1);
    const { x, y } = g.shows(g.views.get(id)!.backPos(new Vector3()));
    for (const how of ['move', 'down', 'up'] as const) g.pointer(how, x, y);
    g.run(2.6);
    const hand = g.arms.find(m => m.root.visible)!,
      held = hand.turn.clone();
    a.begin('hand', 2, meetHand(a));
    a.drive = 1;
    let turned = 0,
      deep = 0;
    for (let k = 0; k < 60 * 4 && a.goal !== 'treated'; k++) {
      g.run(STEP);
      if (a.act.id !== 'take') turned = Math.max(turned, held.angleTo(hand.turn));
      if ((against(hand, g.bodies!.dolls.get(id)!)?.deep ?? 0) > 0.004) deep++;
    }
    expect(a.goal).toBe('treated');
    expect(turned).toBeLessThan(0.05);
    // (Steps with a finger more than 4 mm in the fur: her cheek brushes the thumb as she turns.)
    expect(deep).toBeLessThan(16);
  }, 60_000);

  it('goes from hand to mouth between the bars when the door is shut', async () => {
    const L = await Live.make({ seed: 5 });
    L.g.player.enter('lean');
    L.step(90);
    let deepest = 9,
      wrist = 9;
    const [id] = feed(L, 1, () => {
      const seed = L.prop() && L.point(POINT.seed);
      // (Once it has come up from below the table.)
      if (!seed || seed.y < 0.83) return;
      deepest = Math.min(deepest, seed.x - WALL);
      wrist = Math.min(wrist, L.hand!.at.x - WALL);
    });
    expect(id).toBeDefined();
    expect(deepest).toBeGreaterThan(-0.009);
    expect(wrist).toBeGreaterThan(0.07);
    expect(L.g.s.housing.doorOpen).toBe(false);
  }, 60_000);

  it('gets smaller while it is eaten, and only a crumb is swallowed at the end', async () => {
    const L = await Live.make({ seed: 5 });
    L.leanIn();
    const [id] = feed(L, 1, () => undefined),
      rt = L.g.minds.runtimes.get(id!)!,
      sizes: number[] = [];
    expect(
      L.until(
        () => rt.act.holding !== 'treat',
        20,
        () => sizes.push(L.held(id!)?.scale.x ?? 0),
      ),
    ).toBe(true);
    const seen = sizes.filter(s => s > 0);
    expect(seen.length).toBeGreaterThan(180);
    for (let i = 12; i < seen.length; i++) expect(seen[i]!).toBeLessThanOrEqual(seen[i - 1]! + 1e-6);
    expect(seen.at(-1)! / seen[12]!).toBeLessThan(0.3);
  }, 60_000);
  it('is not lost when the meal is broken off: what is left of it lies there, of its size', async () => {
    const L = await Live.make({ seed: 5 }),
      lying = (): number => L.g.s.items.filter(i => i.kind === 'treat').length;
    L.leanIn();
    const [id] = feed(L, 1, () => undefined),
      rt = L.g.minds.runtimes.get(id!)!;
    expect(L.until(() => rt.act.id === 'eat' && rt.act.t > 1.5, 10)).toBe(true);
    const was = lying();
    L.g.player.setTool('hand');
    L.g.minds.stimulus({ kind: 'sound', what: 'bang', pos: rt.body.pos.clone(), loud: 1, byPlayer: true });
    expect(L.until(() => rt.act.holding !== 'treat', 2)).toBe(true);
    expect(lying()).toBe(was + 1);
  }, 60_000);

  it('falls when it is let go of above the bedding, and is heard when it comes down', async () => {
    const { g } = await Live.make({ seed: 5 }),
      { world, s } = g,
      heard = (): number => g.heard.filter(e => e.id === 'treat').length,
      from = new Vector3(-2.48, 0.9, 0.1),
      to = new Vector3(-2.5, 0.82, 0.1),
      before = heard();
    world.spawn('treat', 'cage', to, s, 0, 1, from);
    let was = drawn(g);
    expect(mm(was, from)).toBeLessThan(1);
    for (let k = 0; k < 20; k++) {
      if (mm(was, to) > 1) expect(heard()).toBe(before);
      g.run(STEP);
      const now = drawn(g);
      expect(now.y).toBeLessThanOrEqual(was.y);
      expect(mm(now, was)).toBeLessThan(25);
      was = now;
    }
    expect(mm(was, to)).toBeLessThan(1);
    expect(heard()).toBe(before + 1);
  }, 60_000);
});

describe('a treat out on the bed', () => {
  it('is held out to the face with the tips of thumb and forefinger, the hand is not over its head', async () => {
    let took = 0,
      off = 0,
      n = 0;
    for (const seed of [5, 7, 9]) {
      const L = await Live.make({ seed, trust: 0.9 }),
        { g } = L,
        id = [...g.minds.runtimes.keys()][0]!,
        { stock } = g.s.economy,
        had = stock.treat!;
      g.minds.stimulus({ kind: 'release', ratId: id, zone: 'bed' });
      g.s.rats[id]!.where = 'bed';
      g.minds.runtimes.get(id)!.body.pos.set(-0.75, 0.56, 0.35);
      L.step(30);
      g.player.enter('sit');
      L.step(160);
      g.player.setTool('treat');
      const given = L.until(
        () => stock.treat! < had,
        20,
        () => {
          const seed = L.point(POINT.seed);
          if (!seed || mm(seed, L.mouth(id)) > 70) return;
          n++;
          off += mm(L.point(POINT.palm)!, g.views.get(id)!.headPos(new Vector3()));
        },
      );
      if (given) took++;
    }
    expect(took).toBe(3);
    expect(off / n).toBeGreaterThan(75);
  }, 60_000);
});

it('an open hand laid out on the bed can be taken back, and a key does what stands beside it', async () => {
  const L = await Live.make({ seed: 5 }),
    { g } = L,
    id = [...g.minds.runtimes.keys()][0]!,
    offers = (text: string): boolean => g.prompts.some(p => p.text === text),
    press = (): void => {
      g.pointer('down', 0.5, 0.5);
      L.step(3);
      g.pointer('up', 0.5, 0.5);
    };
  g.minds.stimulus({ kind: 'release', ratId: id, zone: 'bed' });
  g.s.rats[id]!.where = 'bed';
  const stay = (): void => void g.minds.runtimes.get(id)!.body.pos.set(-0.75, 0.56, 0.35);
  L.step(30, stay);
  g.player.enter('sit');
  L.step(160, stay);
  // (The first press asks for the mouse, which it does not get here.)
  press();
  await Promise.resolve();
  for (let i = 0; i < 9 && !offers('Take your hand back'); i++) {
    g.pointer('down', 0.5, 0.5);
    for (let k = 0; k < 6; k++) (g.pointer('move', 0.5, 0.5, { dx: 20, dy: 10 }), L.step(1, stay));
    g.pointer('up', 0.5, 0.5);
    L.step(20, stay);
    press();
    L.step(20, stay);
  }
  expect(offers('Take your hand back')).toBe(true);
  g.press('Take your hand back');
  L.step(20, stay);
  expect(offers('Take your hand back')).toBe(false);
  press();
  L.step(20, stay);
  expect(offers('Take your hand back')).toBe(true);
  expect(offers('Stand up')).toBe(true);
  g.key('KeyX');
  L.step(3, stay);
  expect(g.player.mode).toBe('walk');
}, 60_000);

it('a hand that holds something ready stays before one, also when one looks down at one’s feet', async () => {
  const L = await Live.make({ seed: 5 }),
    { g } = L;
  g.player.enter('walk');
  L.step(60);
  g.player.setTool('treat');
  g.pointer('down', 0.5, 0.3);
  await Promise.resolve();
  for (let i = 0; i < 60; i++) {
    g.pointer('move', 0.5, 0.3 + i * 0.005, { dy: 25 });
    L.step();
  }
  g.pointer('up', 0.5, 0.6);
  L.step(90);
  expect(g.camera.rotation.x).toBeLessThan(-1.2);
  const hand = L.point(POINT.palm)!;
  expect(hand.distanceTo(g.camera.position)).toBeLessThan(0.7);
  const q = g.shows(hand);
  expect(q.z).toBeLessThan(1);
  expect(q.y).toBeGreaterThan(0.5);
  expect(q.y).toBeLessThan(1.15);
}, 60_000);

describe('a treat left in the cage', () => {
  it('is laid down by the hand and lies where the fingers opened', async () => {
    const L = await Live.make({ seed: 5, trust: 0.02 }),
      { state: s, stock } = { state: L.g.s, stock: L.g.s.economy.stock },
      lying = (): { x: number; y: number; z: number } | undefined => s.items.find(i => i.kind === 'treat');
    L.leanIn();
    s.items = s.items.filter(i => i.kind !== 'treat');
    L.hover(new Vector3(-2.6, 0.82, -0.2));
    L.g.player.setTool('treat');
    L.step(100);
    const had = stock.treat!;
    let seed: Vector3 | null = null;
    expect(L.g.press('Leave the treat here')).toBe(true);
    expect(lying()).toBeUndefined();
    expect(
      L.until(
        () => !!lying(),
        4,
        () => (seed = L.point(POINT.seed)),
      ),
    ).toBe(true);
    const { x, y, z } = lying()!,
      there = new Vector3(x, y, z);
    expect(stock.treat).toBe(had - 1);
    expect(L.prop()).toBeNull();
    expect(mm(drawn(L.g), seed!)).toBeLessThan(12);
    // The next one is not held out over it.
    L.step(150);
    expect(L.g.minds.runtimes.size && L.hand && L.point(POINT.seed)!.distanceTo(there)).toBeGreaterThan(0.15);
  }, 60_000);
});

describe('stroking', () => {
  /** Leaning in with one who sits still under the hand; `strokes`: how often it has felt it. */
  async function one(
    seed: number,
  ): Promise<{ L: Live; id: RatId; along: (k: number) => Vector3; over: (p?: Vector3) => number; strokes: () => number }> {
    const L = await Live.make({ seed, trust: 0.9 }),
      tell = L.g.minds.stimulus.bind(L.g.minds);
    let n = 0;
    L.g.minds.stimulus = s => {
      if (s.kind === 'stroke') n++;
      tell(s);
    };
    L.leanIn();
    let id: RatId | undefined;
    expect(L.until(() => !!(id = L.out()) && L.g.minds.runtimes.get(id)!.body.speed < 0.05, 40)).toBe(true);
    const view = L.g.views.get(id!)!,
      along = (k: number): Vector3 => view.ridge(k, new Vector3());
    // How far along its back a finger is.
    const over = (p = POINT.rests): number => {
      const a = along(0),
        line = along(1).sub(a);
      return L.point(p)!.sub(a).dot(line) / line.lengthSq();
    };
    return { L, id: id!, along, over, strokes: () => n };
  }

  it('lays three fingertips on the fur, and comes down on it from above', async () => {
    const { L, id, along, over, strokes } = await one(5),
      off: number[] = [];
    let felt = 0,
      through = 0,
      pressed = 0,
      up = 0;
    L.press(L.back(id));
    L.step(420, () => {
      const tip = L.point(POINT.rests);
      if (!tip) return;
      const k = over(),
        fur = along(k);
      if (strokes() === felt) {
        if (!felt && k > -0.2 && k < 1.1 && Math.hypot(tip.x - fur.x, tip.z - fur.z) < 0.03 && tip.y < fur.y - 0.006) through++;
        return;
      }
      felt = strokes();
      off.push(mm(tip, fur));
      for (const p of [POINT.index, POINT.ring]) {
        const h = (L.point(p)!.y - along(over(p)).y) * 1000;
        // (Where the back falls away under it, a finger may be a little deeper in the fur for a moment; and the first one that comes down on the
        // neck feels it while the third is still over it.)
        if (h < -9) pressed++;
        if (h > 24) up++;
        expect(h).toBeGreaterThan(-14);
        expect(h).toBeLessThan(42);
      }
    });
    expect(felt).toBeGreaterThan(150);
    expect(through).toBe(0);
    expect(pressed / (2 * off.length)).toBeLessThan(0.05);
    expect(up / (2 * off.length)).toBeLessThan(0.02);
    expect(off.reduce((a, b) => a + b, 0) / off.length).toBeLessThan(7);
    expect(off.filter(d => d > 20).length / off.length).toBeLessThan(0.02);
  }, 60_000);

  it('goes along with a pointer that strokes slowly', async () => {
    const { L, id, along, over, strokes } = await one(5);
    L.press(along(0.15));
    expect(
      L.until(
        () => strokes() > 20,
        8,
        () => L.hover(along(0.15)),
      ),
    ).toBe(true);
    // Two and a half seconds from the neck to the rump.
    let most = 0;
    for (let i = 0; i < 150; i++) {
      const k = 0.15 + (0.75 * i) / 150;
      L.hover(along(k));
      L.step();
      if (i > 30) most = Math.max(most, Math.abs(over() - k));
    }
    expect(L.g.minds.runtimes.get(id)!.body.speed).toBeLessThan(0.05);
    expect(most).toBeLessThan(0.3);
  }, 60_000);

  it('is one long pleasure: from stroke to stroke it stays lying under the hand', async () => {
    let calm = 0,
      all = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { L, id, strokes } = await one(seed),
        doing = (): string => L.g.minds.runtimes.get(id)!.act.id;
      L.press(L.back(id));
      // (One that is busy with something else is not laid down by a hand.)
      if (!L.until(() => strokes() > 40 && doing() === 'rest', 10)) continue;
      L.step(600, () => {
        all++;
        // (It may lift its nose now and then.)
        if (['rest', 'brux', 'flop'].includes(doing())) calm++;
      });
    }
    expect(all).toBeGreaterThan(1800);
    expect(calm / all).toBeGreaterThan(0.75);
  }, 60_000);

  it('gets at one beside the door with the fingers, not with the side of the hand', async () => {
    const { L, id, strokes } = await one(8);
    L.press(L.back(id));
    expect(L.until(() => strokes() > 0, 5)).toBe(true);
    L.step(300);
    // Between the strokes it goes back through the air, a third of the time.
    expect(strokes()).toBeGreaterThan(165);
    expect(L.g.said.join()).not.toContain('out of reach');
  }, 60_000);
});

describe('a hand in the doorway of the cage', () => {
  it('has all its fingers in the opening, not one of them in the frame', async () => {
    const L = await Live.make({ seed: 9, trust: 0.7 }),
      bad: string[] = [];
    let through = 0;
    const look = (): void => {
      const a = L.hand;
      if (!a || a.at.x < WALL) return;
      for (const p of [POINT.index, POINT.ring]) {
        const t = L.point(p)!;
        if (t.x > WALL) continue;
        t.lerp(a.at, (WALL - t.x) / (a.at.x - t.x));
        through++;
        if (t.z < DOOR.z0 || t.z > DOOR.z1 || t.y < DOOR.y0 || t.y > DOOR.y1) bad.push(`${t.z.toFixed(3)} ${t.y.toFixed(3)}`);
      }
    };
    L.leanIn();
    for (let i = 0; i < 3; i++) {
      let id: RatId | undefined;
      expect(L.until(() => !!(id = L.out()), 40, look)).toBe(true);
      const at = L.back(id!);
      L.press(at);
      L.step(240, look);
      L.release(at);
      L.step(20, look);
    }
    L.g.press('Step back');
    L.step(60, look);
    expect(through).toBeGreaterThan(10);
    expect(bad).toEqual([]);
  }, 60_000);
});

describe('an open hand on the bedding', () => {
  it('lies on the bedding wherever it is wanted, beside whoever sits there', async () => {
    const L = await Live.make({ seed: 3, trust: 0.5 });
    L.leanIn();
    let lay = 0;
    for (const [x, z] of [
      [-2.45, 0],
      [-2.6, 0.34],
      [-2.6, -0.4],
      [-2.35, 0.35],
    ] as const) {
      const at = new Vector3(x, 0.824, z);
      L.press(at);
      L.step(2);
      L.release(at);
      L.step(330);
      // (Somebody or something may be in the way of the finger that shows it.)
      if (!L.g.prompts.some(p => p.text === 'Take your hand back')) continue;
      lay++;
      const palm = L.point(POINT.palm)!;
      expect(palm.y).toBeLessThan(0.885);
      expect(Math.hypot(palm.x - x, palm.z - z)).toBeLessThan(0.3);
      L.g.press('Take your hand back');
      L.step(90);
    }
    expect(lay).toBeGreaterThan(1);
  }, 60_000);

  it('has its sleeve over the sill of the door, also when it is wanted right behind it', async () => {
    for (const z of [0.05, -0.17]) {
      const L = await Live.make({ seed: 5 }),
        at = new Vector3(-2.33, 0.82, z);
      L.leanIn();
      for (const { body } of L.g.minds.runtimes.values()) body.pos.set(-2.9, 0.82, 0.4);
      L.press(at);
      L.step(5);
      L.release(at);
      L.step(240);
      const { at: wrist, elbow } = L.hand!,
        sill = wrist.clone().lerp(elbow, (WALL - wrist.x) / (elbow.x - wrist.x));
      expect(sill.y - DOOR.y0).toBeGreaterThan(0.034);
    }
  }, 60_000);

  it('is gone round: nobody eats, washes or sleeps in the middle of it', async () => {
    const g = await play({ seed: 4, change: s => Object.values(s.rats).forEach(r => (r.trust = 0.5)) }),
      hand = new Vector3(-2.52, 0.83, 0.05);
    let settled = 0;
    g.run(150, () => {
      g.minds.stimulus({ kind: 'offer', pos: hand, what: 'hand' });
      for (const { body, act } of g.minds.runtimes.values())
        if (Math.hypot(body.pos.x - hand.x, body.pos.z - hand.z) < 0.055 && body.pos.y < 0.85 && /eat|groom|rest|idle|sleep/.test(act.id)) settled++;
    });
    expect(settled).toBeLessThan(60);
  }, 60_000);
});

describe('things in the hand', () => {
  it('come and go only out of the picture, and the same one is never in both hands', async () => {
    const L = await Live.make({ seed: 5 }),
      { arms, player } = L.g,
      has = (i: number): string => (arms[i]!.root.visible ? arms[i]!.palm.children.map(o => +o.visible).join('') : ''),
      was = [has(0), has(1)],
      seen = new Set<string>(),
      leaps: string[] = [],
      { stock } = L.g.s.economy;
    let left = stock.treat!;
    const go = (what: string, steps: number): void =>
      L.step(steps, () => {
        // (One that a rat has just taken is gone from the fingers, of course.)
        const given = stock.treat! < left;
        left = stock.treat!;
        for (const i of [0, 1]) {
          const now = has(i);
          if (now && was[i] && now !== was[i] && !given) leaps.push(`${what}: ${was[i]} to ${now}`);
          was[i] = now;
          if (now) seen.add(now);
        }
        if (/1/.test(was[0]!) && was[0] === was[1]) leaps.push(`${what}: ${was[0]} twice`);
      });
    L.leanIn();
    L.g.pointer('move', 0.9, 0.95);
    for (const t of ['treat', 'clicker', 'broom', 'treat', 'hand', 'clicker'] as const) {
      player.setTool(t);
      go(t, 80);
    }
    player.setTool('treat');
    go('treat again', 80);
    // Its hands are full: first the treat is put away, then the door is shut.
    L.g.press('Close the door');
    go('door', 12);
    expect(L.g.s.housing.doorOpen).toBe(true);
    go('door', 200);
    expect(L.g.s.housing.doorOpen).toBe(false);
    L.g.key('KeyQ');
    go('click', 150);
    expect(leaps).toEqual([]);
    expect([...seen].sort()).toEqual(['00000', '00100', '01000', '10000']);
  }, 60_000);
});
