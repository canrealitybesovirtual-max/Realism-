/** Hand work round the cage, frame by frame: fingers are on what moves, and what changes does so where the hand is. */
import { Vector3, type Mesh } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PlacedItem } from '../src/core/types';
import type { Agent } from '../src/mind/agent';
import type { Ctx } from '../src/player/ctx';
import { CAGE, D } from '../src/world/kinds';
import type { Placed } from '../src/world/layout';
import { lidEdge, lidSwing } from '../src/world/lid';
import { dist3 } from '../src/world/shapes';
import type { WorldModel } from '../src/world/model';
import { RealArm } from './handkit';
import { play, STEP, type Play } from './playkit';
// (After playkit, which stands in for the files that these load.)
import { lamp } from '../src/player/chores';
import { Hands } from '../src/player/hands';

const DOOR = CAGE.door;
let hands: [RealArm, RealArm];
beforeAll(async () => {
  hands = [await RealArm.load(1), await RealArm.load(-1)];
});
const model = (p: Play): WorldModel => (p.world as unknown as { m: WorldModel }).m;
/** Fingertips of index and middle of the hands that are up. */
function tips(p: Play): Vector3[] {
  return p.arms.flatMap(b => (b.root.visible ? (['index', 'middle'] as const).map(t => hands[b.side > 0 ? 0 : 1].like(b).tip(t)) : []));
}
/** From a point to the door leaf when it stands open by `a`. */
function toLeaf(p: Vector3, a: number): number {
  const x = p.x - DOOR.hingeX,
    z = p.z - DOOR.hingeZ,
    along = Math.min(DOOR.z1 - DOOR.z0, Math.max(0, x * Math.sin(a) - z * Math.cos(a))),
    up = Math.min(DOOR.y1, Math.max(DOOR.y0, p.y));
  return Math.hypot(x - Math.sin(a) * along, p.y - up, z + Math.cos(a) * along);
}
const leaning = async (o: Parameters<typeof play>[0] = {}): Promise<Play> => {
  const p = await play({ seed: 3, ...o });
  p.player.enter('lean');
  p.run(2);
  return p;
};

/** A click of the mouse on a place in the room. */
function click(p: Play, x: number, y: number, z: number): void {
  const at = p.shows(new Vector3(x, y, z));
  for (const what of ['move', 'down', 'up'] as const) {
    p.pointer(what, at.x, at.y);
    p.run(0.05);
  }
  p.run(0.15);
}

describe('the cage door', () => {
  /** Runs until the leaf has come to rest and gives back how far the nearest fingertip was from it in every step in which it moved. */
  function swing(p: Play, open: boolean): { angle: number; finger: number }[] {
    const out: { angle: number; finger: number }[] = [];
    expect(p.press(open ? 'Open the door' : 'Close the door')).toBe(true);
    let was = p.world.doorAt;
    p.run(3.5, () => {
      const a = p.world.doorAt;
      if (a !== was && p.s.housing.doorOpen === open) out.push({ angle: a, finger: Math.min(...tips(p).map(t => toLeaf(t, a)), 9) });
      expect(Math.abs(a - was)).toBeLessThan(0.07);
      was = a;
    });
    return out;
  }
  it('is drawn open by fingers hooked behind it, and swings on when they let go', async () => {
    const way = swing(await leaning(), true);
    expect(way.at(-1)!.angle).toBeCloseTo(DOOR.swing, 1);
    // The latch springs, the fingers go round the edge, and are on it from there on.
    expect(way[0]!.finger).toBeLessThan(0.03);
    const led = way.filter(w => w.angle > 0.34 && w.angle < 1.25);
    expect(led.length).toBeGreaterThan(15);
    for (const w of led) expect(w.finger).toBeLessThan(0.012);
    // It never swings past where it stops.
    expect(Math.max(...way.map(w => w.angle))).toBeLessThan(DOOR.swing + 0.03);
  }, 30000);
  it('is pushed shut by a hand that stays on it, never into the cage, and is heard when it falls into its frame', async () => {
    const p = await leaning();
    swing(p, true);
    p.heard.length = 0;
    let shutAt = -1,
      heardAt = -1,
      n = 0;
    expect(p.press('Close the door')).toBe(true);
    p.run(3.5, () => {
      n++;
      const a = p.world.doorAt;
      expect(a).toBeGreaterThanOrEqual(0);
      if (a > 0.02 && !p.s.housing.doorOpen) expect(Math.min(...tips(p).map(t => toLeaf(t, a)))).toBeLessThan(0.02);
      if (a === 0 && shutAt < 0) shutAt = n;
      if (heardAt < 0 && p.heard.some(e => e.id === 'doorShut')) heardAt = n;
    });
    expect(shutAt).toBeGreaterThan(30);
    expect(Math.abs(heardAt - shutAt)).toBeLessThan(2);
  });
  it('is moved the same way from wherever one leans, and whoever looks away', async () => {
    for (const [dx, dy, zoom] of [
      [260, 0, 0],
      [-260, 60, 0],
      [0, -90, 4],
      [0, 200, -3],
    ] as const) {
      const p = await leaning();
      p.pointer('down', 0.1, 0.1);
      for (let i = 0; i < 10; i++) p.pointer('move', 0.1 + (dx / 1100) * (i / 9), 0.1 + (dy / 700) * (i / 9), { dx: dx / 10, dy: dy / 10 });
      p.pointer('up', 0.1 + dx / 1100, 0.1 + dy / 700);
      p.wheel(zoom);
      p.run(1);
      const led = swing(p, true).filter(w => w.angle > 0.34 && w.angle < 1.25);
      for (const w of led) expect(w.finger).toBeLessThan(0.013);
      for (const w of swing(p, false).filter(w => w.angle > 0.03)) expect(w.finger).toBeLessThan(0.02);
      expect(p.world.doorAt).toBe(0);
    }
  }, 40000);
  it('stands open when a game goes on that was left like that', async () => {
    const p = await play({ seed: 3, change: s => ((s.housing.doorOpen = true), (s.housing.beddingClean = 0.4)) });
    expect(p.world.doorAt).toBe(DOOR.swing);
    expect(p.world.materials.u.uSoil.value).toBeCloseTo(0.6, 5);
    p.run(1, () => expect(p.world.doorAt).toBeCloseTo(DOOR.swing, 3));
  });
  it('is opened by the free hand when the other one has a rat on it', async () => {
    const p = await leaning({ change: s => Object.values(s.rats).forEach(r => (r.trust = 1)) }),
      id = Object.keys(p.s.rats)[0]!;
    p.press('Open the door');
    p.run(3);
    p.player.select(id);
    for (let i = 0; i < 8 && !p.player.holding; i++) {
      p.press(/^Pick up/);
      p.run(3);
    }
    expect(p.player.holding).toBe(id);
    p.world.setDoor(false, p.s);
    p.run(3);
    expect(p.world.doorAt).toBe(0);
    const text = p.prompts.find(q => /down in the cage/.test(q.text))!.text;
    expect(p.press(text)).toBe(true);
    const palms = [new Vector3(), new Vector3()];
    let was = 0,
      led = 0;
    p.run(8, () => {
      const a = p.world.doorAt;
      if (a !== was && a > 0.34 && a < 1.25) {
        led++;
        expect(Math.min(...tips(p).map(t => toLeaf(t, a)))).toBeLessThan(0.013);
        // The rat stays where the other hand is.
        const { pos } = p.minds.runtimes.get(id)!.body,
          near = p.arms.map((b, i) =>
            b.root.visible
              ? palms[i]!.set(-0.02 * b.side, -0.03, -0.085)
                  .applyQuaternion(b.turn)
                  .add(b.at)
                  .distanceTo(pos)
              : 9,
          );
        expect(Math.min(...near)).toBeLessThan(0.07);
      }
      was = a;
    });
    expect(led).toBeGreaterThan(15);
    expect(p.s.rats[id]!.where).toBe('cage');
  }, 30000);
  it('goes to its end by itself when the hand is called away', async () => {
    const p = await leaning();
    p.press('Open the door');
    for (let i = 0; i < 200 && p.world.doorAt < 0.6; i++) p.run(STEP);
    p.player.carryHome();
    p.run(3);
    expect(p.world.doorAt).toBeCloseTo(p.s.housing.doorOpen ? DOOR.swing : 0, 1);
  });
});

describe('the roof of a nest box', () => {
  /** How far the nearest fingertip is from the front edge of the roof in every step in which that moves. */
  function lift(p: Play, box: PlacedItem, press: string, seconds = 3.5): { share: number; finger: number }[] {
    const out: { share: number; finger: number }[] = [],
      at = { ...box, item: box } as unknown as Placed,
      e = new Vector3(),
      along = new Vector3(Math.cos(box.yaw), 0, -Math.sin(box.yaw));
    let was = p.world.lidOf(box.id);
    expect(p.press(press)).toBe(true);
    p.run(seconds, () => {
      const t = p.world.lidOf(box.id);
      if (t === was) return;
      was = t;
      lidEdge(at, lidSwing(at) * t * t * (3 - 2 * t), e);
      // (Anywhere along the edge will do.)
      out.push({ share: t, finger: Math.min(9, ...tips(p).map(f => f.sub(e).addScaledVector(along, -f.dot(along)).length())) });
    });
    return out;
  }
  const open = async (seed = 3): Promise<[Play, PlacedItem]> => {
    const p = await leaning({ seed }),
      box = p.s.items.find(i => i.kind === 'nestBox')!;
    p.press('Open the door');
    p.run(3);
    click(p, box.x, box.y + 0.12, box.z);
    return [p, box];
  };
  // (With seed 5 one looks along the cage, and only the hand on the far side gets there.)
  it.each([3, 5])(
    'is lifted by fingers under its edge and shut by fingers over it, and heard when it lies on the walls (%i)',
    async seed => {
      const [p, box] = await open(seed),
        up = lift(p, box, 'Lift the lid');
      expect(up.at(-1)!.share).toBe(1);
      for (const { finger } of up) expect(finger).toBeLessThan(0.045);
      p.heard.length = 0;
      const down = lift(p, box, 'Close the lid');
      expect(down.at(-1)!.share).toBe(0);
      for (const { share, finger } of down) if (share > 0.06) expect(finger).toBeLessThan(0.045);
      expect(p.heard.filter(e => e.id === 'lidShut')).toHaveLength(1);
    },
    30000,
  );
  /** Somebody sits down on the roof; `stays`: and is not moved by a knock. */
  function sitter(p: Play, box: PlacedItem, stays: boolean): Agent {
    const a = [...(p.minds as unknown as { hub: { agents: Map<string, Agent> } }).hub.agents.values()].find(o => o.rat.where === 'cage')!;
    a.drop();
    expect(p.world.project(new Vector3(box.x, box.y + D.nest.h, box.z), 'cage', a.hub.hit, 0.1)).toBe(true);
    a.place(a.hub.hit.pos.clone());
    a.begin(
      'idle',
      3,
      (function* () {
        a.set('idle');
        yield () => false;
      })(),
    );
    if (!stays) a.hold = 0;
    return a;
  }
  it.each([1, 3, 4])(
    'waits under the hand that knocked for whoever sits on it, and is lifted by that hand (%i)',
    async seed => {
      const [p, box] = await open(seed);
      sitter(p, box, false);
      p.heard.length = 0;
      const up = lift(p, box, 'Lift the lid', 14);
      expect(p.said.join()).toContain('sitting on the lid');
      expect(up.at(-1)!.share).toBe(1);
      for (const { finger } of up) expect(finger).toBeLessThan(0.045);
      expect(p.heard.filter(e => e.id === 'tap')).toHaveLength(1);
      expect(p.heard.filter(e => e.id === 'lidOpen')).toHaveLength(1);
    },
    30000,
  );
  it('stays shut when somebody stays on it, and does not open by itself later', async () => {
    const [p, box] = await open(),
      a = sitter(p, box, true);
    expect(lift(p, box, 'Lift the lid', 18)).toEqual([]);
    expect(p.said.at(-1)).toBe('Not now, it seems. You leave the lid shut.');
    expect(p.arms.some(b => b.root.visible)).toBe(false);
    a.drop();
    a.place(new Vector3(-2.45, box.y, 0));
    p.run(3);
    expect(p.world.lidOf(box.id)).toBe(0);
  }, 30000);
  it('does not swing by itself when one presses on the box while a hand is at it', async () => {
    const [p, box] = await open();
    let was = 0;
    const rise = (): void => {
      const t = p.world.lidOf(box.id);
      expect(t).toBeGreaterThanOrEqual(was);
      if (t > was) expect(tips(p).length).toBeGreaterThan(0);
      was = t;
    };
    expect(p.press('Lift the lid')).toBe(true);
    for (let n = 0; n < 12; n++) {
      p.run(0.2, rise);
      const at = p.shows(new Vector3(box.x, box.y + 0.06, box.z));
      for (const what of ['move', 'down', 'up'] as const) {
        p.pointer(what, at.x, at.y);
        p.run(STEP, rise);
      }
      if (was === 1) break;
    }
    expect(was).toBe(1);
    expect(p.heard.filter(e => e.id === 'lidOpen')).toHaveLength(1);
  }, 30000);
  it.each(['Step back', 'Close the door'])(
    'is shut by the hand before anything else: %s',
    async what => {
      const [p, box] = await open();
      lift(p, box, 'Lift the lid');
      // (With a treat in the hand the buttons are about the cage again.)
      if (what !== 'Step back') p.player.setTool('treat');
      p.run(0.3);
      expect(p.press(what)).toBe(true);
      let least = 1;
      p.run(6, () => {
        const t = p.world.lidOf(box.id);
        if (t < least && t > 0.06) expect(tips(p).length).toBeGreaterThan(0);
        least = Math.min(least, t);
        // One is still there, and the door is open, as long as it is up.
        if (t > 0.06) expect([p.player.mode, p.s.housing.doorOpen]).toEqual(['lean', true]);
      });
      expect(least).toBe(0);
      if (what === 'Step back') expect(p.player.mode).toBe('walk');
      else expect(p.s.housing.doorOpen).toBe(false);
    },
    30000,
  );
});

describe('food and paper', () => {
  const middle = (p: Play): Vector3 => {
    const arm = p.arms.find(b => b.root.visible);
    return arm ? hands[arm.side > 0 ? 0 : 1].like(arm).arm.palm.getWorldPosition(new Vector3()) : new Vector3(9, 9, 9);
  };
  it('the bowl fills while pellets fall into it from the hand over it, and not before', async () => {
    const p = await leaning();
    p.press('Open the door');
    p.run(3);
    const bowl = p.s.items.find(i => i.kind === 'foodBowl')!,
      { motion, falling } = model(p);
    bowl.amount = 20;
    click(p, bowl.x, bowl.y + 0.02, bowl.z);
    expect(p.press('Fill the food bowl')).toBe(true);
    let was = 20,
      most = 0,
      seen = 0;
    p.run(4, () => {
      const shown = bowl.amount - motion.get(bowl.id)!.load;
      // A few pellets at a time, never less than before.
      expect(shown).toBeGreaterThanOrEqual(was - 1e-6);
      expect(shown - was).toBeLessThan(18);
      if (shown > was) {
        seen++;
        const palm = middle(p);
        expect(Math.hypot(palm.x - bowl.x, palm.z - bowl.z)).toBeLessThan(0.16);
      }
      for (const c of falling) expect(Math.hypot(c.x - bowl.x, c.z - bowl.z)).toBeLessThan(0.05);
      was = shown;
      most = Math.max(most, falling.length);
    });
    expect(was).toBeCloseTo(150, 3);
    expect(seen).toBeGreaterThan(15);
    expect(most).toBeGreaterThan(2);
    expect(falling).toHaveLength(0);
  }, 30000);
  it('nobody reaches in for nothing when the bowl is full or the bag is empty', async () => {
    const p = await leaning(),
      bowl = p.s.items.find(i => i.kind === 'foodBowl')!;
    p.press('Open the door');
    p.run(3);
    for (const [amount, stock, why] of [
      [150, 500, /already full/],
      [20, 0, /food bag is empty/],
    ] as const) {
      Object.assign(bowl, { amount, wear: 0 });
      p.s.economy.stock.food = stock;
      click(p, bowl.x, bowl.y + 0.02, bowl.z);
      expect(p.press('Fill the food bowl')).toBe(true);
      p.run(0.5, () => expect(p.arms.some(b => b.root.visible)).toBe(false));
      expect(p.said.at(-1)).toMatch(why);
    }
  }, 30000);
  it('one who is called away with food in the hand leaves it in the bowl', async () => {
    const p = await leaning(),
      bowl = p.s.items.find(i => i.kind === 'foodBowl')!;
    p.press('Open the door');
    p.run(3);
    bowl.amount = 20;
    click(p, bowl.x, bowl.y + 0.02, bowl.z);
    p.press('Fill the food bowl');
    for (let t = 0; t < 4 && model(p).falling.length < 4; t += STEP) p.run(STEP);
    p.player.enter('laptop');
    p.run(3);
    expect(model(p).motion.get(bowl.id)!.load).toBe(0);
    expect(bowl.amount).toBeCloseTo(150, 3);
  }, 30000);
  it('paper comes into the nest box from above, through its open roof, which is shut again', async () => {
    const p = await leaning();
    p.press('Open the door');
    p.run(3);
    const box = p.s.items.find(i => i.kind === 'nestBox')!,
      n = p.s.items.length;
    click(p, box.x, box.y + 0.12, box.z);
    expect(p.press('Add nesting paper')).toBe(true);
    let was = n;
    p.run(10, () => {
      if (p.s.items.length > was) {
        expect(p.world.lidOf(box.id)).toBe(1);
        const palm = middle(p);
        expect(Math.hypot(palm.x - box.x, palm.z - box.z)).toBeLessThan(0.14);
      }
      was = p.s.items.length;
    });
    expect(was).toBe(n + 1);
    expect(p.world.lidOf(box.id)).toBe(0);
  }, 30000);
});

describe('what a hand holds', () => {
  const NAMES = ['treat', 'clicker', 'brush', 'scoop', 'paper'];
  /** What is in each hand that is up, right and left. */
  const held = (p: Play): (string | null)[] => p.arms.map(b => (b.root.visible ? (NAMES.find((_, i) => b.palm.children[i]?.visible) ?? '') : null));
  /** Watches over all that follows: nothing comes into a hand or leaves it while that is in sight. */
  function watch(p: Play): (seconds: number) => void {
    let was = held(p);
    return seconds =>
      p.run(seconds, () => {
        const now = held(p);
        for (const i of [0, 1]) if (was[i] !== null && now[i] !== null) expect(now[i], `${was[i]} to ${now[i]}`).toBe(was[i]);
        was = now;
      });
  }
  it('is fetched and put away out of sight, whatever comes between', async () => {
    const p = await leaning(),
      go = watch(p);
    p.player.setTool('clicker');
    go(0.8);
    expect(held(p)).toContain('clicker');
    p.player.setTool('broom');
    go(1.2);
    expect(held(p)).toContain('brush');
    p.player.setTool('treat');
    go(1.2);
    expect(p.press('Open the door')).toBe(true);
    go(3);
    p.player.setTool('clicker');
    go(0.3);
    p.player.setTool('hand');
    go(0.2);
    p.player.setTool('clicker');
    go(1);
    p.player.setTool('hand');
    go(1);
    expect(held(p)).toEqual([null, null]);
  }, 30000);
  it('an empty scoop goes down for another helping, it does not fill up in the hand', async () => {
    const p = await leaning(),
      go = watch(p),
      bowl = p.s.items.find(i => i.kind === 'foodBowl')!;
    p.press('Open the door');
    go(3);
    let was: number | null = null,
      full = 0;
    for (let n = 0; n < 2; n++) {
      bowl.amount = 20;
      click(p, bowl.x, bowl.y + 0.02, bowl.z);
      expect(p.press('Fill the food bowl')).toBe(true);
      for (let t = 0; t < 5; t += STEP) {
        go(STEP);
        const arm = p.arms.find((_, i) => held(p)[i] === 'scoop'),
          left = arm ? (arm.palm.children[3]!.children[2] as Mesh).geometry.drawRange.count : null;
        if (was !== null && left !== null) expect(left).toBeLessThanOrEqual(was);
        else if (left) full++;
        was = left;
      }
      expect(bowl.amount).toBeCloseTo(150, 3);
    }
    expect(full).toBe(2);
  }, 30000);
  it('the brush goes over free floor only, and the cage is clean when it has', async () => {
    const p = await leaning({ change: s => Object.values(s.rats).forEach(r => (r.where = 'floor')) }),
      go = watch(p),
      m = model(p),
      v = new Vector3();
    p.s.housing.beddingClean = 0.2;
    p.player.setTool('broom');
    go(1);
    expect(p.press('Brush out the cage and lay fresh bedding')).toBe(true);
    const hair = new Vector3(),
      was = new Vector3();
    /** Metres that it was drawn toward the door on the floor, and how many of them when the cage was clean. */
    let drawn = 0,
      told = 0;
    for (let i = 0; i < 14 * 60; i++) {
      go(STEP);
      const arm = p.arms.find((b, i) => held(p)[i] === 'brush');
      if (p.s.housing.beddingClean > 0.9 && !told) told = drawn;
      if (!arm || arm.at.x > CAGE.x1) continue;
      const brush = arm.palm.children[2]!;
      arm.palm.position.copy(arm.at);
      arm.palm.quaternion.copy(arm.turn);
      arm.palm.scale.x = arm.side;
      arm.palm.updateMatrixWorld();
      brush.localToWorld(hair.set(-0.128, 0, -0.043));
      if (hair.y < m.floorAt('cage', hair.x, hair.z) + 0.02 && hair.x > was.x) drawn += hair.x - was.x;
      was.copy(hair);
      // Head and hair keep out of what stands there.
      for (const x of [-0.065, -0.128, -0.19]) {
        brush.localToWorld(v.set(x, 0, -0.012));
        if (v.x < CAGE.x1 - 0.02)
          for (const o of m.placed)
            for (const b of o.item.zone === 'cage' ? o.boxes : []) expect(dist3(b, v.x, v.y, v.z), o.kind).toBeGreaterThan(-0.01);
      }
    }
    expect(told).toBeGreaterThan(0.25);
    // (The rest is on its way out, just over the floor at first.)
    expect(drawn - told).toBeLessThan(0.13);
    expect(p.s.housing.beddingClean).toBeGreaterThan(0.9);
    expect(p.world.materials.u.uSoil.value).toBeLessThan(0.05);
  }, 40000);
  it('and in all that work neither hand jerks, nor stands behind the open door', async () => {
    const p = await leaning({ change: s => Object.values(s.rats).forEach(r => (r.where = 'floor')) }),
      last = [new Vector3(), new Vector3()],
      pace = [new Vector3(), new Vector3()],
      up = [0, 0],
      v = new Vector3();
    let doing = '';
    const look = (): void =>
      p.arms.forEach((b, i) => {
        if (!b.root.visible) return void (up[i] = 0);
        v.subVectors(b.at, last[i]!).divideScalar(STEP);
        if (up[i]!++ > 1) expect(v.distanceTo(pace[i]!), doing).toBeLessThan(0.9);
        pace[i]!.copy(v);
        last[i]!.copy(b.at);
        // An arm that is through the doorway comes from before the leaf (which is out here, not in the cage).
        if (b.at.x < CAGE.x1 - 0.1 && b.elbow.x > DOOR.hingeX && up[i]! > 60 && p.world.doorAt > 1.9) {
          const x = b.elbow.x - DOOR.hingeX,
            z = b.elbow.z - DOOR.hingeZ;
          expect(x * Math.cos(DOOR.swing) + z * Math.sin(DOOR.swing), doing).toBeLessThan(0.02);
        }
      });
    const press = (text: string, seconds: number): void => {
      doing = text;
      expect(p.press(text), text).toBe(true);
      p.run(seconds, look);
    };
    const at = (kind: string): PlacedItem => p.s.items.find(i => i.kind === kind)!;
    press('Open the door', 3);
    at('foodBowl').amount = 10;
    click(p, at('foodBowl').x, at('foodBowl').y + 0.03, at('foodBowl').z);
    press('Fill the food bowl', 5);
    click(p, at('nestBox').x, at('nestBox').y + 0.12, at('nestBox').z);
    press('Lift the lid', 4);
    press('Add nesting paper', 6);
    press('Close the lid', 4);
    for (const tool of ['broom', 'clicker', 'treat', 'broom'] as const) {
      doing = tool;
      p.player.setTool(tool);
      p.run(1.5, look);
    }
    press('Brush out the cage and lay fresh bedding', 12);
    p.player.setTool('hand');
    p.run(1, look);
    for (const trick of ['come', 'spin', 'jump'] as const) {
      doing = trick;
      p.player.cue(trick);
      p.run(2, look);
    }
    p.player.click();
    p.run(2.5, look);
    press('Close the door', 3);
  }, 90000);
  it('neither skin nor sleeve goes through the wire beside the door meanwhile, and one sees it', async () => {
    const p = await leaning({ change: s => Object.values(s.rats).forEach(r => (r.where = 'floor')) });
    p.press('Open the door');
    p.run(3);
    p.player.setTool('broom');
    p.run(1.5);
    const floor = new Vector3(CAGE.x1 - 0.28, CAGE.y, 0),
      /** Half the height of the picture there. */
      size = (): number => p.camera.position.distanceTo(floor) * Math.tan((p.camera.fov * Math.PI) / 360),
      whole = size();
    let n = 0,
      most = 0,
      near = 9;
    p.press('Brush out the cage and lay fresh bedding');
    p.run(12, () => {
      near = Math.min(near, size());
      const b = p.arms.find(a => a.root.visible);
      if (!b || n++ % 3) return;
      const arm = hands[b.side > 0 ? 0 : 1].like(b);
      for (const o of [arm.skin, arm.sleeve]) {
        o.pose();
        const at = o.at,
          index = o.mesh.geometry.index!.array;
        for (let k = 0; k + 2 < index.length; k += 3) {
          const i = index[k]! * 3,
            j = index[k + 1]! * 3,
            from = at[i]! - CAGE.x1,
            to = at[j]! - CAGE.x1;
          if (from * to >= 0) continue;
          const f = from / (from - to),
            y = at[i + 1]! + (at[j + 1]! - at[i + 1]!) * f,
            z = at[i + 2]! + (at[j + 2]! - at[i + 2]!) * f;
          most = Math.max(most, DOOR.y0 - y, y - DOOR.y1, DOOR.z0 - z, z - DOOR.z1);
        }
      }
    });
    expect(p.s.housing.beddingClean).toBeGreaterThan(0.9);
    // (Wool gives a little.)
    expect(most).toBeLessThan(0.022);
    // And one goes in to look at it.
    expect(near).toBeLessThan(0.75 * whole);
  }, 60000);
  it('no bedding in the cupboard: that is said, and nothing is brushed', async () => {
    const p = await leaning();
    p.s.economy.stock.beddingPaper = 0;
    p.player.setTool('broom');
    p.run(1);
    expect(p.press('Brush out the cage and lay fresh bedding')).toBe(true);
    p.run(1);
    expect(p.s.housing.doorOpen).toBe(false);
  });
});

describe('a hand that comes out of the cage again', () => {
  it('has its thumb in the opening, too, not in the frame', async () => {
    const now = new Vector3(),
      was = new Vector3();
    let out = 0;
    for (const seed of [1, 3]) {
      const p = await leaning({ seed });
      p.press('Open the door');
      p.run(3);
      p.player.setTool('treat');
      for (const z of [-0.42, -0.25, -0.12, 0.12, 0.25, 0.42]) {
        const at = p.shows(new Vector3(-2.4, 0.83, z));
        p.pointer('move', at.x, at.y);
        p.run(1);
        // (Somebody may be sitting there.)
        if (!p.press('Leave the treat here')) continue;
        let side = 0;
        p.run(5, () => {
          for (const b of p.arms) {
            if (!b.root.visible) continue;
            hands[b.side > 0 ? 0 : 1].like(b).tip('thumb', now);
            if (side === b.side && was.x < CAGE.x1 && now.x >= CAGE.x1) {
              out++;
              was.lerp(now, (CAGE.x1 - was.x) / (now.x - was.x));
              expect(Math.max(DOOR.z0 - was.z, was.z - DOOR.z1, DOOR.y0 - was.y, was.y - DOOR.y1)).toBeLessThan(0.005);
            }
            side = b.side;
            was.copy(now);
          }
        });
      }
    }
    expect(out).toBeGreaterThan(5);
  }, 30000);
});

describe('round the room', () => {
  /** Turns the view with the mouse until it looks along +X, at the window, and walks there. */
  async function atTheWindow(): Promise<Play> {
    const p = await play({ seed: 3 }),
      ahead = new Vector3();
    p.pointer('down', 0.5, 0.3);
    for (let i = 0; i < 400 && p.camera.getWorldDirection(ahead).x < 0.995; i++) {
      p.pointer('move', 0.5, 0.3, { dx: ahead.z > 0 ? -9 : 9 });
      p.run(STEP);
    }
    p.pointer('up', 0.5, 0.3);
    p.key('KeyW', false);
    for (let i = 0; i < 400 && p.camera.position.x < 0.98; i++) p.run(STEP);
    p.key('KeyW');
    p.run(0.5);
    return p;
  }
  it('the curtains are drawn by a hand at the edge of each half, as far as it gets', async () => {
    const p = await atTheWindow(),
      open = p.s.room.curtains;
    let held = 0,
      moved = 0,
      was = open;
    expect(p.prompts.map(q => q.text)).toContain(open > 0.5 ? 'Draw the curtains' : 'Open the curtains');
    p.key('KeyE');
    p.run(4, () => {
      const at = p.s.room.curtains;
      if (at === was) return;
      moved++;
      was = at;
      const up = p.arms.filter(b => b.root.visible && b.bent[9]! > 0.82);
      for (const b of up) {
        const z = 0.12 + (b.side > 0 ? 1.035 : -0.98) * at;
        expect(Math.min(...(['index', 'middle'] as const).map(t => Math.abs(hands[b.side > 0 ? 0 : 1].like(b).tip(t).z - z)))).toBeLessThan(0.07);
      }
      held += up.length ? 1 : 0;
    });
    expect(Math.round(p.s.room.curtains)).toBe(open > 0.5 ? 0 : 1);
    expect(moved).toBeGreaterThan(60);
    expect(held).toBeGreaterThan(12);
    expect(p.arms.some(b => b.root.visible)).toBe(false);
  }, 30000);
  it('a lamp goes on when the finger is there, not before', async () => {
    const p = await play({ seed: 5 }),
      seen = vi.spyOn(Hands.prototype, 'update');
    p.run(1);
    const work = seen.mock.contexts.at(-1) as Hands,
      { c } = work as unknown as { c: Ctx };
    seen.mockRestore();
    for (const to of [
      [0.1, -0.2, -0.5],
      [0.2, 0.2, -0.4],
    ] as const) {
      const at = new Vector3(...to).applyMatrix4(p.camera.matrixWorld),
        was = p.s.room.lamps.vanity;
      let far = 9;
      work.start(lamp(c, 'vanity', at));
      p.run(2.5, () => {
        const b = p.arms.find(a => a.root.visible);
        if (b && far === 9 && p.s.room.lamps.vanity !== was) far = hands[b.side > 0 ? 0 : 1].like(b).tip('index').distanceTo(at);
      });
      expect(far).toBeLessThan(0.012);
      expect(p.arms.some(b => b.root.visible)).toBe(false);
    }
  });
});

describe('one who leaves the cage', () => {
  const inside = (p: Play): boolean => tips(p).some(t => t.x < CAGE.x1 - 0.01);
  it.each(['a treat held out', 'the brush at work', 'a hand on its way to a rat', 'a brush just put down'])(
    'has the arm out of it first: %s',
    async what => {
      const p = await leaning();
      expect(p.press('Open the door')).toBe(true);
      p.run(3.5);
      if (what === 'a treat held out') {
        p.player.setTool('treat');
        const at = p.shows(new Vector3(CAGE.x, 0.84, 0.1));
        p.pointer('move', at.x, at.y);
      } else if (what === 'a hand on its way to a rat') {
        const id = Object.keys(p.s.rats)[0]!;
        p.player.select(id);
        p.run(0.3);
        expect(p.press(/^Pick up/)).toBe(true);
      } else {
        p.player.setTool('broom');
        p.run(0.3);
        expect(p.press(/^Brush out/)).toBe(true);
      }
      for (let t = 0; t < 8 && !inside(p); t += STEP) p.run(STEP);
      p.run(0.3);
      if (what === 'a brush just put down') for (let t = 0; t < 40 && !p.said.includes('Clean and dry again.'); t += STEP) p.run(STEP);
      expect(inside(p)).toBe(true);
      p.player.enter('laptop');
      let t = 0;
      for (; t < 30 && p.player.mode === 'lean'; t += STEP) p.run(STEP);
      expect(p.player.mode).toBe('laptop');
      expect(inside(p)).toBe(false);
      // Not a moment later than that takes.
      if (what !== 'the brush at work') expect(t).toBeLessThan(2.5);
    },
    30000,
  );
});
