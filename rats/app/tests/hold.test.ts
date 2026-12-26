/** Rats in the hands, both with their real skins: what lies against what in every step of picking up, carrying and setting down. */
import { Quaternion, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { door } from '../src/player/chores';
import { Carrying } from '../src/player/carrying';
import { close, type Lump } from '../src/player/hand/lie';
import { POINT } from '../src/player/hand/limb';
import { POSES } from '../src/player/hand/poses';
import { balls, COUNT, FINGERS } from '../src/player/hand/shape';
import { DOOR, WALL } from '../src/player/reach';
import type { Ctx } from '../src/player/ctx';
import { DAY } from '../src/core/types';
import { frameWeight } from '../src/sim/lifecycle';
import { CAGE } from '../src/world/kinds';
import { against, handSkin, skins } from './fleshkit';
import { play, STEP, type Play } from './playkit';

const kit = await skins();
interface Step {
  held: boolean;
  /** Nearest that skin comes to skin, and the deepest that a corner of either lies in the other (m). */
  gap: number;
  deep: number;
  rat: Vector3;
  wrists: (Vector3 | null)[];
  turns: Quaternion[];
}
/** The part of the player that has rats in its hands. */
const carrying = (g: Play): { carry: Carrying; c: Ctx } => {
  const seen = vi.spyOn(Carrying.prototype, 'update');
  g.run(STEP);
  const carry = seen.mock.contexts[0] as unknown as Carrying;
  seen.mockRestore();
  return { carry, c: (carry as unknown as { c: Ctx }).c };
};
/** Everything about one rat and the hands from now on, step by step. */
class Watch {
  readonly steps: Step[] = [];
  constructor(
    readonly g: Play,
    readonly id: string,
  ) {}
  get rt() {
    return this.g.minds.runtimes.get(this.id)!;
  }
  run(seconds: number): void {
    const { g, id } = this;
    g.run(seconds, () => {
      const lies = g.arms.map(a => (a.root.visible ? against(a, g.bodies!.dolls.get(id)!) : null));
      this.steps.push({
        held: g.player.holding === id,
        gap: Math.min(9, ...lies.map(l => l?.gap ?? 9)),
        deep: Math.max(0, ...lies.map(l => l?.deep ?? 0)),
        rat: g.bodies!.dolls.get(id)!.root.position.clone(),
        wrists: g.arms.map(a => (a.root.visible ? a.at.clone() : null)),
        turns: g.arms.map(a => a.turn.clone()),
      });
    });
  }
  until(ok: () => boolean, most: number): void {
    for (let t = 0; t < most && !ok(); t += 0.1) this.run(0.1);
    expect(ok()).toBe(true);
  }
  /** It lies on skin the whole time, nothing goes far into anything, and neither hand nor rat jumps. */
  sound(from = 0, much = 0.2, jerk = 0.75): void {
    const all = this.steps.slice(from),
      held = all.filter(s => s.held),
      loose = held.filter(s => s.gap > 0.012).length,
      most = (f: (a: Step, b: Step, c: Step) => number): number => Math.max(...all.slice(2).map((s, i) => f(s, all[i + 1]!, all[i]!))),
      bend = (a: Vector3 | null, b: Vector3 | null, c: Vector3 | null): number => (a && b && c ? a.clone().sub(b).sub(b).add(c).length() * 60 : 0);
    expect(held.length).toBeGreaterThan(30);
    expect(loose, 'steps in which nothing holds it').toBeLessThan(12);
    expect(Math.max(...held.map(s => s.deep)), 'deepest').toBeLessThan(0.024);
    expect(held.filter(s => s.deep > 0.014).length / held.length, 'share of steps deeper than 14 mm').toBeLessThan(much);
    expect(
      most((a, b, c) => Math.max(bend(a.wrists[0]!, b.wrists[0]!, c.wrists[0]!), bend(a.wrists[1]!, b.wrists[1]!, c.wrists[1]!))),
      'a wrist changes its speed within a step (m/s)',
    ).toBeLessThan(jerk);
    expect(
      most((a, b) => Math.max(...a.turns.map((q, i) => (a.wrists[i] && b.wrists[i] ? q.angleTo(b.turns[i]!) : 0)))),
      'a wrist turns within a step (rad)',
    ).toBeLessThan(0.16);
    expect(
      most((a, b) => (a.held && b.held ? a.rat.distanceTo(b.rat) : 0)),
      'the rat within a step (m)',
    ).toBeLessThan(0.03);
  }
}
const inCage = async (trust: number, seed = 5): Promise<Watch> => {
  const g = await play({
    seed,
    skins: kit,
    change: s => {
      for (const r of Object.values(s.rats)) r.trust = trust;
    },
  });
  g.player.enter('lean');
  g.run(2);
  g.press('Open the door');
  g.run(3);
  for (let t = 0; t < 120; t++) {
    g.run(0.5);
    for (const [id, { body, rat }] of g.minds.runtimes)
      if (body.mode === 'ground' && rat.where === 'cage' && body.speed < 0.03 && g.world.cover(body.pos, 'cage') < 0.3) return new Watch(g, id);
  }
  throw new Error('nobody about');
};
/** (One that does not want to is left alone, and asked again later.) */
const pickUp = (w: Watch): void => {
  for (let k = 0; k < 6 && w.g.player.holding !== w.id; k++) {
    if (w.rt.rat.where === 'cage') w.g.player.select(w.id);
    w.g.run(k ? 4 : 0.2);
    if (!w.g.press(/^Pick up/)) continue;
    w.steps.length = 0;
    for (let t = 0; t < 7 && w.g.player.holding !== w.id; t += 0.1) w.run(0.1);
  }
  expect(w.g.player.holding).toBe(w.id);
};

it('a friend is picked up on a hand that slides in under it, carried on two, and set down so that nothing drops', { timeout: 120000 }, async () => {
  const w = await inCage(0.8),
    { g } = w;
  pickUp(w);
  w.run(4.5);
  w.sound();
  // Out through the door, and in front of the eyes now.
  expect(w.rt.body.pos.x).toBeGreaterThan(-2.2);
  const down = w.steps.length;
  expect(g.press(/^Set .* down in the cage/)).toBe(true);
  w.until(() => !g.player.holding, 12);
  w.sound(down);
  const last = w.steps.at(-1)!.rat.y;
  w.run(0.5);
  expect(Math.abs(w.steps.at(-1)!.rat.y - last), 'how far it drops from the hand').toBeLessThan(0.004);
});

it('it lies on one hand while the other shuts the door and opens it again, and goes in on that same hand', { timeout: 120000 }, async () => {
  const w = await inCage(0.8),
    { g } = w,
    { carry, c } = carrying(g);
  pickUp(w);
  g.run(4.5);
  w.steps.length = 0;
  expect(c.start(carry.oneHanded(-1, door(c, false, true)))).toBe(true);
  w.run(4);
  expect(g.s.housing.doorOpen).toBe(false);
  expect(carry.holds.kind).toBe('both');
  w.sound();
  const from = w.steps.length,
    kinds: string[] = [];
  expect(g.press(/^Set .* down in the cage/)).toBe(true);
  w.until(() => {
    if (kinds.at(-1) !== carry.holds.kind) kinds.push(carry.holds.kind);
    return !g.player.holding;
  }, 14);
  expect(kinds).toEqual(['both', 'palm', 'none']);
  w.sound(from);
});

it('a hand that lies open on the bedding turns to a rat over it, not through it', { timeout: 120000 }, async () => {
  const w = await inCage(0.8, 7),
    { g } = w,
    ground = CAGE.y + CAGE.bed;
  let deep = 0;
  const q = g.shows(new Vector3(-2.36, 0.83, 0));
  g.pointer('move', q.x, q.y);
  g.run(0.1);
  g.pointer('down', q.x, q.y);
  g.run(0.05);
  g.pointer('up', q.x, q.y);
  g.run(2.5);
  expect(g.arms.some(a => a.root.visible && a.at.y < ground + 0.05)).toBe(true);
  g.player.select(w.id);
  g.run(0.2);
  expect(g.press(/^Pick up/)).toBe(true);
  g.run(2, () => {
    for (const a of g.arms) {
      if (!a.root.visible) continue;
      const f = handSkin(a);
      f.pose();
      for (let i = 0; i < f.count * 3; i += 3) if (f.at[i]! < WALL) deep = Math.max(deep, ground - f.at[i + 1]!);
    }
  });
  expect(g.player.holding).toBe(w.id);
  // (It lies in the bedding a little; the fingers went 30 mm into it.)
  expect(deep, 'how far it goes into the bedding (m)').toBeLessThan(0.016);
});

it('one that does not know you is taken from above, and then lies in both hands as well', { timeout: 120000 }, async () => {
  const w = await inCage(0.1);
  pickUp(w);
  w.run(6);
  // (Nor does the hand slip as it arrives under it, round from its back.)
  w.sound(0, 0.2, 0.6);
});

it('fingers that would be in the back even when they are open straighten until they lie on it', () => {
  // A back along the hand, right under the palm.
  const n = 8,
    body: Lump = { at: new Float64Array(n * 4), n },
    met = POSES.span.slice(),
    own = new Float64Array(COUNT * 4),
    /** How far the fingers are in it. */ deep = (pose: Float32Array): number => {
      let most = 0;
      balls(pose, own);
      for (let i = FINGERS[0].ball * 4; i < FINGERS[4].ball * 4; i += 4)
        for (let j = 0; j < n * 4; j += 4) {
          const d = Math.hypot(own[i]! - body.at[j]!, own[i + 1]! - body.at[j + 1]!, own[i + 2]! - body.at[j + 2]!);
          most = Math.max(most, own[i + 3]! + body.at[j + 3]! - d);
        }
      return most;
    };
  for (let i = 0; i < n; i++) body.at.set([-0.01, -0.05, -0.06 - 0.018 * i, 0.03], i * 4);
  expect(deep(POSES.span)).toBeGreaterThan(0.01);
  close(new Vector3(), new Quaternion(), 1, POSES.span, POSES.clasp, body, 0.6, met);
  expect(deep(met)).toBeLessThan(0.002);
});

it('a hand close before the opening of the door is not lifted by the sill when it goes in', { timeout: 60000 }, async () => {
  const g = await play({ seed: 5 });
  g.player.enter('lean');
  g.run(2);
  g.press('Open the door');
  g.run(3);
  const { c } = carrying(g),
    at: Vector3[] = [];
  c.start(
    (function* () {
      const m = c.main,
        far = new Vector3(WALL - 0.32, 0.9, (DOOR.z0 + DOOR.z1) / 2);
      m.pose = 'span';
      m.into(c.space, far, POINT.palm, undefined, 0.3);
      // Right before its way in: its fingertips are in the opening already, and below its edge.
      m.to(m.goal.via.clone().setX(WALL + 0.163), POINT.wrist, new Vector3(-1, -0.17, 0), new Vector3(0, 1, 0));
      for (let t = 0; t < 2 && m.gap > 0.004; t += yield);
      for (let t = 0; t < 1.5; t += yield) {
        m.into(c.space, far, POINT.palm, undefined, 0.3);
        at.push(m.at.clone());
      }
      m.rest();
    })(),
  );
  g.run(4);
  expect(at.at(-1)!.x).toBeLessThan(WALL - 0.1);
  const most = Math.max(
    ...at.slice(2).map(
      (p, i) =>
        p
          .clone()
          .sub(at[i + 1]!)
          .sub(at[i + 1]!)
          .add(at[i]!)
          .length() * 60,
    ),
  );
  expect(most, 'it changes its speed within a step (m/s)').toBeLessThan(0.6);
});

it('what lies in the hands goes where they go in the very same frame, also while time stands still', { timeout: 120000 }, async () => {
  const w = await inCage(0.8),
    { g } = w;
  pickUp(w);
  // (Until it lies still before the eyes.)
  g.run(6);
  const at = (): Vector3 => w.rt.body.pos.clone().sub(g.arms[0]!.at);
  g.s.time.speed = 0;
  let was = at(),
    step = 0,
    off = 0;
  const lies = was.length();
  // Back from the cage, a good step.
  const from = g.camera.position.clone(),
    there = w.rt.body.pos.clone();
  g.press('Step back');
  g.run(1.5, () => {
    step = Math.max(step, at().distanceTo(was));
    was = at();
    off = Math.max(off, Math.abs(was.length() - lies));
  });
  expect(g.camera.position.distanceTo(from)).toBeGreaterThan(0.3);
  expect(w.rt.body.pos.distanceTo(there), 'how far it came along').toBeGreaterThan(0.1);
  expect(step, 'how far it slips on the hand in a step').toBeLessThan(0.01);
  expect(off, 'and in all').toBeLessThan(0.04);
});

it('the hands bring it back from the cage over the open door, not through its leaf', { timeout: 120000 }, async () => {
  const w = await inCage(0.8),
    { g } = w,
    { hingeX, hingeZ, swing, y0, y1, z0, z1 } = CAGE.door,
    [dx, dz, long] = [Math.sin(swing), -Math.cos(swing), z1 - z0];
  pickUp(w);
  g.run(4.5);
  g.press('Step back');
  let through = 0;
  g.run(2.5, () => {
    for (const a of g.arms) {
      if (!a.root.visible) continue;
      // Skin right on both sides of the leaf.
      const { at } = handSkin(a);
      let sides = 0;
      for (let i = 0; i < at.length; i += 3) {
        const x = at[i]! - hingeX,
          z = at[i + 2]! - hingeZ,
          along = (x * dx + z * dz) / long,
          off = x * dz - z * dx;
        if (at[i + 1]! > y0 && at[i + 1]! < y1 && along > 0 && along < 1 && Math.abs(off) < 0.012) sides |= off > 0 ? 1 : 2;
      }
      if (sides === 3) through++;
    }
  });
  expect(g.player.holding).toBe(w.id);
  expect(through, 'steps in which a hand is in the leaf').toBeLessThan(8);
});

it(
  'it is set down where a hand can lie down: behind the sill of the door, clear of the wire, and never onto another',
  { timeout: 200000 },
  async () => {
    const w = await inCage(0.8),
      { g } = w,
      { carry, c } = carrying(g),
      other = [...g.minds.runtimes].find(([id]) => id !== w.id)![1];
    for (const spot of [new Vector3(CAGE.x1 - 0.12, c.space.floor, 0), new Vector3(CAGE.x0 + 0.03, c.space.floor, 0), null]) {
      pickUp(w);
      g.run(4.5);
      const from = w.steps.length;
      c.start(carry.down('cage', spot ?? other.body.pos));
      w.until(() => !g.player.holding, 12);
      expect(w.rt.body.pos.distanceTo(other.body.pos)).toBeGreaterThan(0.1);
      expect(w.rt.body.pos.x).toBeGreaterThan(CAGE.x0 + 0.1);
      // (On one hand a toe stands against the thumb.)
      w.sound(from, 0.45);
      g.run(1);
    }
  },
);

it('a pup in the open nest box is taken out over its walls', { timeout: 120000 }, async () => {
  let box = '',
    id = '';
  const g = await play({
    seed: 5,
    skins: kit,
    change: s => {
      const nest = s.items.find(i => i.kind === 'nestBox' && i.zone === 'cage')!;
      box = nest.id;
      id = Object.keys(s.rats)[0]!;
      for (const r of Object.values(s.rats))
        Object.assign(r, {
          trust: 0.9,
          pos: [nest.x, nest.y + 0.03, nest.z],
          born: s.time.bio - 9 * DAY,
          weight: frameWeight(r.sex, r.adultWeight, 9),
        });
    },
  });
  g.player.enter('lean');
  g.run(2);
  g.press('Open the door');
  g.run(3);
  g.world.setLid(box, true, g.s);
  g.player.select(id);
  g.run(1);
  const w = new Watch(g, id);
  expect(g.press(/^Hold/)).toBe(true);
  w.until(() => g.player.holding === id, 5);
  w.run(4);
  w.sound();
});

it('a hand on its way to a rat turns back when the laptop is opened', { timeout: 120000 }, async () => {
  const w = await inCage(0.8),
    { g } = w;
  g.player.select(w.id);
  g.run(0.2);
  g.press(/^Pick up/);
  g.run(0.5);
  g.player.enter('laptop');
  g.run(4);
  expect(g.player.holding).toBe(null);
  expect(w.rt.rat.where).toBe('cage');
});

type At = [number, number, number];
const OUT: { where: 'bed' | 'desk'; pos: At; stand: At; spot: At; far: At | null }[] = [
  { where: 'bed', pos: [-0.75, 0.43, -0.5], stand: [-0.75, 0, 0.42], spot: [-0.75, 0.45, -0.56], far: [-0.75, 0.45, -1.3] },
  // (Beside the cage, and as far back.)
  { where: 'desk', pos: [-2.36, 0.73, -1.6], stand: [-1.75, 0, -0.95], spot: [-2.3, 0.74, -1.58], far: null },
];
it.each(OUT)('a rat on the $where can be picked up where it lies, and is only set down where that is so', { timeout: 120000 }, async o => {
  let id = '';
  const g = await play({
      seed: 5,
      skins: kit,
      change: s => {
        id = Object.keys(s.rats)[0]!;
        Object.assign(s.rats[id]!, { trust: 0.9, where: o.where, pos: [...o.pos] });
        s.player = { ...s.player, pos: [...o.stand] };
      },
    }),
    w = new Watch(g, id);
  g.player.enter('walk');
  g.run(2);
  const { walker } = carrying(g).c,
    look = (x: number, y: number, z: number): void => {
      walker.yaw = Math.atan2(walker.pos.x - x, walker.pos.z - z);
      walker.pitch = -Math.atan2(g.camera.position.y - y, Math.hypot(walker.pos.x - x, walker.pos.z - z));
      g.run(0.3);
    },
    down = new RegExp(`^Set .* down on the ${o.where}`);
  for (let k = 0; k < 40 && !g.prompts.some(p => /^Pick up/.test(p.text)); k++) look(w.rt.body.pos.x, w.rt.body.pos.y + 0.03, w.rt.body.pos.z);
  // One's eyes stay with the place one bends down to, and come back to where they were.
  const seenAt = (p: Vector3): number => {
      g.camera.updateMatrixWorld();
      return p.clone().project(g.camera).y;
    },
    pitch = walker.pitch;
  pickUp(w);
  w.run(4);
  w.sound();
  expect(Math.abs(walker.pitch - pitch)).toBeLessThan(0.02);
  if (o.far) {
    // Farther than anybody's arm.
    look(...o.far);
    expect(g.prompts.some(p => down.test(p.text))).toBe(false);
  }
  look(...o.spot);
  // Crouching with it one keeps it in view.
  g.key('KeyC');
  g.run(1.5);
  expect(g.camera.position.y).toBeLessThan(1.2);
  expect(Math.abs(seenAt(w.rt.body.pos))).toBeLessThan(0.9);
  g.key('KeyC');
  g.run(1.5);
  look(...o.spot);
  const from = w.steps.length,
    spot = new Vector3(...o.spot);
  let slid = 0;
  expect(g.press(down)).toBe(true);
  for (let t = 0; t < 8 && g.player.holding; t += 0.1) {
    w.run(0.1);
    slid = Math.max(slid, Math.abs(seenAt(spot)));
  }
  expect(slid, 'how far the place it goes to leaves the middle of the view').toBeLessThan(0.1);
  w.sound(from);
  expect(w.rt.rat.where).toBe(o.where);
});
