import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { GameState, ItemKind } from '../src/core/types';
import type { Agent, Script } from '../src/mind/agent';
import { fetchTreat } from '../src/mind/choice';
import * as daily from '../src/mind/daily';
import * as pastimes from '../src/mind/pastimes';
import * as social from '../src/mind/social';
import { Skin } from './bodykit';
import { D } from '../src/world/kinds';
import { joint, play, type Actor } from './stage';
import { Truth } from './truth';
import { item } from './worldkit';

vi.setConfig({ testTimeout: 120000 });

/** Follows joints from frame to frame: how far one goes in a frame (m), and by how much that changes at a stroke. */
class Trace {
  private readonly was = new Map<string, Vector3[]>();
  step = 0;
  jolt = 0;
  see(w: Actor, name: string, count = true): void {
    const p = joint(w.doll, name),
      k = `${w.a.id} ${name}`,
      [b, a] = this.was.get(k) ?? [];
    if (count && b) this.step = Math.max(this.step, p.distanceTo(b));
    if (count && a) this.jolt = Math.max(this.jolt, p.clone().addScaledVector(b!, -2).add(a).length());
    this.was.set(k, b ? [p, b] : [p]);
  }
}
/** Free floor by the wire, away from everything. */
const OPEN = { x: -2.32, z: 0.05 },
  ROOF = new Vector3(-2.732, 0.964, -0.355);

describe('a thing is always somewhere', () => {
  /** The piece of food as it is drawn: how long it is (m) and where, or null. */
  const piece = (w: Actor): { long: number; at: Vector3 } | null => {
    const m = w.doll.root.getObjectByName('held');
    if (!m?.visible) return null;
    return { long: m.getWorldScale(new Vector3()).x, at: m.getWorldPosition(new Vector3()) };
  };
  it('a pellet is fished out of the bowl with the teeth, and gets smaller until nothing is left', () => {
    let was: ReturnType<typeof piece> = null,
      from = 9,
      end = 9,
      least = 1,
      leap = 0,
      seen = 0;
    play(
      [{ spot: OPEN, does: a => daily.eat(a) }],
      (_, [w], h) => {
        const now = piece(w!),
          bowl = h.s.items.find(i => i.kind === 'foodBowl')!;
        if (now) {
          seen++;
          if (was) {
            leap = Math.max(leap, now.at.distanceTo(was.at));
            expect(now.long).toBeLessThan(was.long + 1e-6);
          } else from = Math.min(from, Math.hypot(now.at.x - bowl.x, now.at.z - bowl.z));
          least = Math.min(least, now.long);
        } else if (was) end = was.long;
        was = now;
      },
      75,
    );
    expect(seen).toBeGreaterThan(600);
    expect(from).toBeLessThan(D.bowl.inner);
    expect(end).toBeLessThan(0.12);
    expect(leap).toBeLessThan(0.02);
  });
  it.each([
    ['ahead of it', 0, 0.2],
    ['at its side', 0.12, 0],
    ['under its chest', 0, 0.02],
  ])('a treat that lies %s is picked up with the teeth where it lies', (_, x, z) => {
    const at = new Vector3(OPEN.x + x, 0.824, OPEN.z + z);
    let was: ReturnType<typeof piece> = null,
      took = 9,
      leap = 0,
      seen = 0;
    play(
      [
        {
          spot: OPEN,
          *does(a) {
            const it = a.hub.world.spawn('treat', a.zone, at, a.hub.state);
            at.set(it.x, it.y, it.z);
            yield* a.pose('idle', 0.5);
            yield* fetchTreat(a);
          },
        },
      ],
      (_, [w], h) => {
        const now = piece(w!),
          lies = h.s.items.some(i => i.kind === 'treat');
        // On the ground or with the rat, never both.
        if (now) expect(lies).toBe(false);
        if (now && w!.a.act.holding) {
          // (Now and then it runs off with it, at a metre a second: that is no leap.)
          if (was) leap = Math.max(leap, w!.a.body.speed < 0.05 ? now.at.distanceTo(was.at) : 0);
          else took = now.at.distanceTo(at);
          seen++;
        }
        was = now;
      },
      20,
    );
    expect(seen).toBeGreaterThan(200);
    // (It was 70 to 100 mm.)
    expect(took).toBeLessThan(0.008);
    expect(leap).toBeLessThan(0.02);
  });
  it('what one snatches from another goes from its paws to the teeth of the thief', () => {
    const robbed = new Set<number>();
    for (const seed of [1, 4, 7]) {
      let was: Vector3 | null = null,
        whose = 0;
      play(
        [
          {
            spot: { ...OPEN, yaw: seed },
            *does(a) {
              a.take('pellet', 1);
              yield* daily.eatHeld(a);
            },
          },
          {
            spot: { x: OPEN.x, z: 0.3, yaw: 3 },
            *does(a, [b]) {
              yield* a.pose('idle', 3);
              for (let i = 0; i < 4 && b!.mouthful > 0; i++) yield* social.steal(a, b!);
            },
          },
        ],
        (_, who) => {
          who.forEach((w, i) => {
            const now = w.a.act.holding && piece(w);
            if (!now || robbed.has(seed)) return;
            if (was && whose !== i) {
              // (It was 50 to 100 mm.)
              expect(now.at.distanceTo(was)).toBeLessThan(0.02);
              robbed.add(seed);
            }
            was = now.at;
            whose = i;
          });
        },
        20,
        seed,
      );
    }
    expect(robbed.size).toBe(3);
  });
  it('what an eater lets go of in a fright falls, and is still there a moment later', () => {
    let up = 9,
      low = 9,
      was = 0,
      gone = false;
    play(
      [
        {
          spot: OPEN,
          *does(a) {
            const meal = daily.eat(a);
            for (let s = meal.next(); !s.done && !(a.act.id === 'eat' && a.act.holding); s = meal.next()) yield s.value;
            yield* a.pose('eat', 2);
            meal.return();
            yield* a.pose('startle', 0.8);
            yield* a.pose('freeze', 5);
          },
        },
      ],
      (_, [w]) => {
        const now = piece(w!);
        if (now && !w!.a.act.holding) {
          // How far it is over whatever is under it: ground, or the bowl it came from.
          up = now.at.y - w!.a.rt.around!.height(now.at.clone().setY(now.at.y + 0.02));
          low = Math.min(low, up);
          was = now.long;
        } else if (!now && was) gone = true;
      },
      20,
    );
    expect(was).toBeGreaterThan(0.5);
    expect(low).toBeLessThan(0);
    expect(low).toBeGreaterThan(-0.03);
    expect(gone).toBe(true);
  });
  it('paper for the nest is never lost on the way', () => {
    let before = -1,
      after = 0,
      carried = 0;
    const build = function* (a: Agent): Script {
      a.hub.world.spawn('nesting', a.zone, new Vector3(OPEN.x, 0.824, OPEN.z + 0.12), a.hub.state);
      yield* pastimes.buildNest(a);
    };
    play([{ spot: OPEN, does: build }], (_, [w], h) => {
      const { a } = w!,
        heap = h.s.items.filter(i => i.kind === 'nesting').reduce((n, i) => n + i.amount, 0);
      if (before < 0) before = heap;
      // Half a second under way with it something else takes its mind.
      if (a.act.holding === 'paper' && ++carried === 30) a.begin('told', 3, a.pose('idle', 9));
      if (!a.act.holding) after = heap;
    });
    expect(carried).toBe(30);
    expect(after).toBeCloseTo(before, 5);
  });
  it('nor is the paper that one near her time has pulled out of the bedding', () => {
    let before = -1,
      after = 0,
      carried = 0;
    play([{ spot: OPEN, does: pastimes.readyNest }], (_, [w], h) => {
      const { a } = w!,
        heap = h.s.items.filter(i => i.kind === 'nesting').reduce((n, i) => n + i.amount, 0);
      if (before < 0) before = heap;
      if (a.act.holding === 'paper' && ++carried === 30) a.begin('told', 3, a.pose('idle', 9));
      if (carried === 30 && !after && !a.act.holding) after = heap;
    });
    expect(carried).toBe(30);
    expect(after).toBeGreaterThan(before + 1);
  });
});

describe('one frame follows from the last', () => {
  it.each([
    [5, 'under the rim of the tunnel'],
    [8, 'with a paw planted far out'],
  ])('a play fight throws nobody about (%i: %s)', seed => {
    const hips = new Trace();
    let fought = 0;
    play(
      [
        {
          spot: { x: -2.32, z: -0.05, yaw: 0 },
          *does(a, [b]) {
            yield* a.pose('idle', 1.5);
            yield* social.playFight(a, b!);
          },
        },
        { spot: { x: -2.32, z: 0.15, yaw: 3 } },
      ],
      (_, who) => {
        for (const w of who) {
          hips.see(w, 'pelvis');
          if (w.a.act.id === 'wrestle') fought++;
        }
      },
      25,
      seed,
    );
    expect(fought).toBeGreaterThan(200);
    expect(hips.jolt).toBeLessThan(0.0145);
  });
  it('leaps up onto the nest box and down again: pushed off, caught by its legs, and never through a corner of it', async () => {
    const skin = await Skin.load(),
      hips = new Trace();
    let deep = 0,
      up = 0,
      n = 0;
    play(
      [
        {
          spot: { x: -2.45, z: -0.25, yaw: -1.57 },
          *does(a) {
            a.setPace('run');
            yield* a.go(ROOF);
            yield* a.pose('sniff', 0.6);
            yield* a.go(new Vector3(OPEN.x, 0.824, OPEN.z));
          },
        },
      ],
      (t, [w], h) => {
        hips.see(w!, 'pelvis');
        up = Math.max(up, w!.a.body.pos.y);
        if (n++ % 2 === 0)
          new Truth(h.w as never, h.s).look(
            w!.doll,
            skin,
            'cage',
            (what, part, d) => /nest/.test(what) && part !== 'tail' && part !== 'legs' && (deep = Math.max(deep, d)),
          );
      },
    );
    expect(up).toBeGreaterThan(0.95);
    // (Half a g on top of the fall would be 3 mm a frame a frame: this leaves room for the push of a leap.)
    expect(hips.jolt).toBeLessThan(0.0135);
    expect(deep).toBeLessThan(0.02);
  });
  it('leaps up beside the hammock where there is room for it, not through the cloth', async () => {
    const skin = await Skin.load();
    let deep = 0,
      up = 0;
    play(
      [
        {
          spot: { x: -2.64, z: 0.13, yaw: 0 },
          *does(a) {
            a.setPace('run');
            yield* a.go(new Vector3(-2.676, 0.995, 0.189));
          },
        },
      ],
      (_, [w], h) => {
        const { a, doll } = w!;
        up = Math.max(up, a.body.pos.y);
        if (a.body.mode === 'air' && a.body.pos.y < 0.99)
          new Truth(h.w as never, h.s).look(
            doll,
            skin,
            'cage',
            (what, part, d) => /hammock/.test(what) && part !== 'tail' && (deep = Math.max(deep, d)),
          );
      },
    );
    expect(up).toBeGreaterThan(0.98);
    expect(deep).toBeLessThan(0.012);
  });
  /** The cage with only its bowl and bottle, and these. */
  const bare =
    (...things: [ItemKind, number, number, number, number][]) =>
    (s: GameState): void => {
      s.items = s.items.filter(i => i.zone !== 'cage' || i.kind === 'foodBowl' || i.kind === 'waterBottle');
      for (const [kind, x, y, z, yaw] of things) item(s, kind, 'cage', x, y, z, yaw);
    };
  /** Goes to use the one thing of this kind, and back to open floor. */
  const thereAndBack = (what: 'dig' | 'climb' | 'perch') =>
    function* (a: Agent): Script {
      const o = a.hub.world.affordances('cage').find(k => k.kind === what && k.itemId)!;
      yield* a.visit(o, { climb: what === 'climb' });
      yield* a.pose(what === 'climb' ? 'climb' : 'sniff', 1);
      yield* a.go(new Vector3(OPEN.x, 0.824, OPEN.z), { climb: what === 'climb' });
    };
  it('hops over the rim of the dig box, in and out, and does not wade through its walls', () => {
    const hips = new Trace(),
      box = { x: -2.6, z: -0.2 };
    let low = 9,
      crossed = 0,
      was = 0;
    play(
      [{ spot: OPEN, does: thereAndBack('dig') }],
      (_, [w]) => {
        const p = w!.a.body.pos,
          out = Math.max(Math.abs(p.x - box.x) - D.dig.x / 2, Math.abs(p.z - box.z) - D.dig.z / 2);
        hips.see(w!, 'pelvis');
        if (was && out * was < 0) {
          crossed++;
          low = Math.min(low, p.y - 0.824 - D.dig.h);
        }
        was = out;
      },
      30,
      5,
      bare(['digBox', box.x, 0.824, box.z, 0]),
    );
    expect(crossed).toBe(2);
    expect(low).toBeGreaterThan(0.005);
    expect(hips.jolt).toBeLessThan(0.0145);
  });
  it('comes head first down the rope: hands to the floor, and its rump after them clear of the rope', () => {
    const hips = new Trace();
    let up = 0;
    play(
      [{ spot: OPEN, does: thereAndBack('climb') }],
      (_, [w]) => {
        hips.see(w!, 'pelvis');
        up = Math.max(up, w!.a.body.pos.y);
      },
      30,
      5,
      bare(['rope', -2.5, 0.824, 0.05, 0]),
    );
    expect(up).toBeGreaterThan(1);
    expect(hips.step).toBeLessThan(0.014);
  });
  it('drops from the shelf into bending legs, not to a dead stop', () => {
    const hips = new Trace();
    let fall = 0;
    play(
      [{ spot: OPEN, does: thereAndBack('perch') }],
      (_, [w]) => {
        hips.see(w!, 'pelvis');
        fall = Math.min(fall, w!.a.body.vy);
      },
      30,
      5,
      bare(['shelf', -2.79, 1, -0.15, 1.57], ['ramp', -2.6, 0.824, -0.15, -1.57]),
    );
    expect(fall).toBeLessThan(-1.8);
    expect(hips.jolt).toBeLessThan(0.021);
  });
  it.each(['walk', 'idle', 'freeze'] as const)('comes down from standing up (to %s) no faster than things fall', next => {
    let up = true,
      most = 0;
    const y: number[] = [],
      // Where the weight of a rat is, roughly.
      WEIGHT = { pelvis: 0.3, spine2: 0.25, spine4: 0.25, head: 0.2 };
    play(
      [
        {
          spot: OPEN,
          *does(a) {
            yield* a.pose('stand', 2, { power: 0.8 });
            up = false;
            yield* a.pose(next, 1);
          },
        },
      ],
      (_, [w]) => {
        y.push(Object.entries(WEIGHT).reduce((sum, [name, m]) => sum + m * joint(w!.doll, name).y, 0));
        const [a, b, c] = y.slice(-3);
        if (!up) most = Math.max(most, (2 * b! - a! - c!) * 3600);
      },
      3,
    );
    // (It was twice that: hands that did not reach the ground yet pulled the body down to them, and it came up again.)
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThan(9.8);
  });
  it('the lever clicks and goes down under its hands, not before they press', () => {
    const p = new Vector3(),
      hands: number[] = [];
    let click = -1;
    play(
      [
        {
          spot: OPEN,
          *does(a) {
            const w = a.hub.world.affordances('cage').find(o => o.kind === 'lever')!;
            yield* a.visit(w);
            yield* pastimes.pressLever(a, w, 0.8);
            yield* a.pose('sniff', 1);
          },
        },
      ],
      (_, [w], h) => {
        hands.push((joint(w!.doll, 'fingers_l', p).y + joint(w!.doll, 'fingers_r', p).y) / 2 - 0.824);
        if (h.heard.lever && click < 0) click = hands.length - 1;
      },
      30,
      5,
      bare(['lever', -2.6, 0.824, -0.05, 1.57]),
    );
    expect(click).toBeGreaterThan(0);
    // On the paddle when it clicks, and down with it in the tenth of a second after that.
    expect(Math.abs(hands[click]! - D.lever.paddleY)).toBeLessThan(0.006);
    expect(hands[click]! - hands[click + 6]!).toBeGreaterThan(0.002);
  });
  it('turns about in the tunnel nose first, in its own time', () => {
    const head = new Trace(),
      hips = new Trace();
    play(
      [{ spot: OPEN, does: a => pastimes.tunnel(a) }],
      (_, [w]) => {
        const { id } = w!.a.act,
          inside = id === 'squeeze' || id === 'sniff';
        head.see(w!, 'head', inside);
        hips.see(w!, 'pelvis', inside);
      },
      30,
      2,
    );
    expect(head.step).toBeLessThan(0.045);
    expect(hips.step).toBeLessThan(0.02);
  });
  it('drinks from under the spout: its nose never goes through it, coming or going', async () => {
    const skin = await Skin.load(),
      snout = skin.names.map(n => n === 'head' || n === 'nose' || n === 'jaw'),
      f = new Vector3();
    let deep = -1,
      laps = 0;
    play(
      [{ spot: { x: -2.42, z: 0.3 }, does: a => daily.drink(a) }],
      (_, [w], h) => {
        const { a, doll } = w!,
          tip = h.w.affordances('cage').find(o => o.kind === 'water')!.focus;
        if (a.act.id === 'drink') laps++;
        if (joint(doll, 'head').distanceTo(tip) > 0.12) return;
        skin.pose(doll);
        f.copy(joint(doll, 'nose')).sub(joint(doll, 'head')).setY(0).normalize();
        for (let i = 0; i < skin.count; i++) {
          if (!snout[skin.bone[i]!]) continue;
          const x = skin.at[3 * i]! - tip.x,
            z = skin.at[3 * i + 2]! - tip.z,
            along = x * f.x + z * f.z;
          // Skin on the far side of the spout and higher than its end.
          if (along > 0.002 && along < 0.02 && Math.abs(x * f.z - z * f.x) < 0.004) deep = Math.max(deep, skin.at[3 * i + 1]! - tip.y);
        }
      },
      40,
    );
    expect(laps).toBeGreaterThan(300);
    expect(deep).toBeLessThan(0.004);
  });
  it('waits to leap down while somebody sits where it would land, who steps aside when asked', () => {
    // (Off the front of the nest box: up there, and in front of it.)
    const down = { x: -2.537, z: -0.323 },
      watch = (busy: boolean): { near: number; landed: boolean } => {
        let near = 9,
          landed = false,
          flew = false;
        play(
          [
            {
              spot: ROOF,
              does: function* (a) {
                yield* a.go(new Vector3(OPEN.x, 0.824, OPEN.z));
              },
            },
            { spot: { ...down, yaw: 1 }, does: busy ? a => a.pose('eat', 9) : undefined },
          ],
          (_, [a, b]) => {
            const air = a!.a.body.mode === 'air';
            if (flew && !air) {
              landed = true;
              near = Math.min(near, a!.a.body.pos.distanceTo(b!.a.body.pos));
            }
            flew = air;
          },
          9,
        );
        return { near, landed };
      };
    // Busy with its food it stays, and nobody comes down on its back.
    expect(watch(true).landed).toBe(false);
    const free = watch(false);
    expect(free.landed).toBe(true);
    expect(free.near).toBeGreaterThan(0.07);
  });
});
