/** You and them: a treat held out, a hand they can or cannot come to, one held in the hands, and sitting or crouching down beside one. */
import sharp from 'sharp';
import { Ray, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { GameState, RatId, Where } from '../src/core/types';
import { CageSpace, WALL } from '../src/player/reach';
import { PARTS, Sight } from '../src/player/sight';
import { CAGE, D, MAZE } from '../src/world/kinds';
import { dist3 } from '../src/world/shapes';
import type { Placed } from '../src/world/layout';
import { play, type Bones, type Play } from './playkit';
import { map } from './worldkit';

vi.setConfig({ testTimeout: 30000 });
const h = new Vector3(),
  a = new Vector3(),
  b = new Vector3(),
  n = new Vector3(),
  line = new Ray();
const friends = (s: GameState): void => {
  s.economy.stock.treat = 80;
  for (const r of Object.values(s.rats)) Object.assign(r, { trust: 0.9, handled: 40 });
};
const ids = (g: Play): RatId[] => [...g.minds.runtimes.keys()];
const arm = (g: Play): Bones | undefined => g.arms.find(m => m.root.visible);
/** Whether sleeve or hand lie between the eye and a point. */
function hides(g: Play, m: Bones, to: Vector3): boolean {
  const eye = g.camera.position,
    tip = new Vector3(-0.02 * m.side, -0.02, -0.13).applyQuaternion(m.turn).add(m.at);
  line.set(eye, n.copy(to).sub(eye).normalize());
  for (const [p, q, r] of [
    [m.at, m.elbow, 0.047],
    [m.elbow, m.shoulder, 0.055],
    [m.at, tip, 0.034],
  ] as const)
    if (line.distanceSqToSegment(p, q, a, b) < r * r && a.distanceTo(eye) < to.distanceTo(eye) - 0.02) return true;
  return false;
}
async function leaning(o: Parameters<typeof play>[0] = {}): Promise<Play> {
  const g = await play({ change: friends, ...o });
  g.player.enter('lean');
  g.run(3);
  g.press('Open the door');
  g.run(3);
  return g;
}
const inView = (q: Vector3, m = 0.05): boolean => q.z < 1 && q.x > m && q.x < 1 - m && q.y > m && q.y < 1 - m;
/** Someone in the cage who is in the picture; waits for one. */
function someone(g: Play): RatId | null {
  for (let t = 0; t < 12; t++, g.run(3))
    for (const [id, v] of g.views) if (g.s.rats[id]!.where === 'cage' && inView(g.shows(v.backPos(h)), 0.12)) return id;
  return null;
}

it('a treat is held out beside the rat, not across the picture, and a friend has it within seconds', async () => {
  let offers = 0,
    taken = 0,
    frames = 0,
    middle = 0,
    face = 0,
    into = 0;
  const waits: number[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    const g = await leaning({ seed, bodies: true }),
      space = new CageSpace();
    space.sync(1, g.s);
    for (let k = 0; k < 3; k++) {
      g.player.setTool('treat');
      const id = someone(g);
      if (!id) continue;
      const q = g.shows(g.views.get(id)!.backPos(h)),
        had = g.s.economy.stock.treat!;
      let took = -1;
      g.pointer('move', q.x, q.y + 0.03);
      offers++;
      g.run(10, t => {
        if (took < 0 && g.s.economy.stock.treat! < had) took = t;
        const m = arm(g);
        if (t < 2 || Math.round(t * 60) % 15 || !m || m.at.x > CAGE.x1 + 0.1) return;
        frames++;
        if (hides(g, m, g.views.get(id)!.headPos(h))) face++;
        let c = 0;
        for (let i = 0; i < 24; i++) if (hides(g, m, h.set(((i % 6) - 2.5) / 6, ((i / 6) | 0) / 4 - 0.375, 0.995).unproject(g.camera))) c++;
        middle += c / 24;
        // Thumb and forefinger with what they hold, in the frame of the hand.
        for (const [x, y, z] of [
          [-0.045, -0.05, -0.1],
          [-0.024, -0.063, -0.095],
          [-0.006, -0.05, -0.075],
        ] as const) {
          h.set(x * m.side, y, z)
            .applyQuaternion(m.turn)
            .add(m.at);
          if (h.x < WALL - 0.005 && space.boxes.some(o => dist3(o, h.x, h.y, h.z) < -0.004)) {
            into++;
            break;
          }
        }
      });
      if (took >= 0) (taken++, waits.push(took));
      g.pointer('move', 0.95, 0.98);
      g.player.setTool('hand');
      g.run(3);
    }
  }
  waits.sort((x, y) => x - y);
  expect(offers).toBeGreaterThan(14);
  // (One in ten or twelve has something else in mind; of so few that may be three.)
  expect(taken / offers).toBeGreaterThan(0.8);
  expect(waits[waits.length >> 1]).toBeLessThan(6);
  expect(middle / frames).toBeLessThan(0.16);
  expect(face / frames).toBeLessThan(0.15);
  expect(into / frames).toBeLessThan(0.05);
}, 90_000);

it('before the bars of a shut cage the hand has its place beside the middle of the picture too', async () => {
  // (It comes from below, so that the one that takes the treat is seen over it: its sleeve lies in the corner, the middle stays free.)
  let frames = 0,
    wide = 0,
    middle = 0;
  for (const seed of [61, 64, 65]) {
    const g = await play({ seed, change: s => (friends(s), void (s.time.bio = 21 * 3600)) });
    g.player.enter('lean');
    g.run(6);
    for (let k = 0; k < 3; k++) {
      g.player.setTool('treat');
      const id = someone(g);
      if (!id) continue;
      const q = g.shows(g.views.get(id)!.backPos(h));
      g.pointer('move', q.x, q.y + 0.03);
      g.run(9, t => {
        if (t < 1.5 || Math.round(t * 60) % 15) return;
        frames++;
        const m = arm(g);
        let c = 0,
          mid = 0;
        for (let i = 0; m && i < 24; i++) {
          const x = i % 6,
            y = (i / 6) | 0;
          if (!hides(g, m, h.set((x - 2.5) / 6, y / 4 - 0.375, 0.995).unproject(g.camera))) continue;
          c++;
          if ((x === 2 || x === 3) && (y === 1 || y === 2)) mid++;
        }
        if (c > 8) wide++;
        if (mid > 1) middle++;
      });
      g.pointer('move', 0.95, 0.98);
      g.player.setTool('hand');
      g.run(4);
    }
  }
  expect(frames).toBeGreaterThan(150);
  expect(wide / frames).toBeLessThan(0.05);
  expect(middle / frames).toBeLessThan(0.1);
});

it('a hand that cannot get to a rat says so, waits for it on the bedding, and the words go when it is held', async () => {
  const g = await leaning(),
    id = ids(g)[0]!,
    rt = g.minds.runtimes.get(id)!,
    p = rt.body.pos,
    stay = (): void => void p.set(-2.3, p.y, 0.42);
  g.run(0.5, stay);
  const q = g.shows(g.views.get(id)!.backPos(h));
  g.pointer('move', q.x, q.y);
  g.pointer('down', q.x, q.y);
  g.run(2.5, stay);
  const word = g.said.find(t => t.includes('out of reach'));
  expect(word).toBeTruthy();
  g.pointer('up', q.x, q.y);
  g.run(1, stay);
  expect(arm(g)!.at.x).toBeLessThan(CAGE.x1);
  p.set(-2.55, p.y, 0.1);
  for (let i = 0; i < 6 && !g.player.holding; i++) {
    // (Straight from the bedding: the waiting hand need not be taken back first.)
    g.player.select(id);
    g.run(0.3);
    g.press(/^Pick up/);
    g.run(6);
  }
  expect(g.player.holding).toBeTruthy();
  expect(g.hushed).toContain(word);
});

it('whoever goes on pressing strokes it after all when it comes within reach', async () => {
  const g = await leaning(),
    id = ids(g)[0]!,
    p = g.minds.runtimes.get(id)!.body.pos,
    y = p.y;
  let at = 0.42,
    felt = 0;
  g.views.get(id)!.touch = (to: Vector3 | null): void => void (felt += to ? 1 : 0);
  const stay = (): void => {
    p.set(-2.36, y, at);
    const q = g.shows(g.views.get(id)!.backPos(h));
    g.pointer('move', q.x, q.y);
  };
  g.run(0.5, stay);
  const q = g.shows(g.views.get(id)!.backPos(h));
  g.pointer('down', q.x, q.y);
  g.run(4, stay);
  const word = g.said.find(t => t.includes('out of reach'));
  expect(word).toBeTruthy();
  expect(felt).toBe(0);
  at = 0.05;
  g.run(2.5, stay);
  expect(felt).toBeGreaterThan(30);
  expect(g.hushed).toContain(word);
  expect(g.said.filter(t => t === word).length).toBe(1);
});

it('a rat in its tunnel is not reached for: one is told, and the hand waits', async () => {
  const g = await leaning(),
    id = ids(g)[0]!,
    p = g.minds.runtimes.get(id)!.body.pos,
    space = new CageSpace();
  space.sync(1, g.s);
  const t = space.placed.find(o => o.kind === 'tunnel')!,
    stay = (): void => void p.set(t.x, t.y + 0.012, t.z);
  g.run(1, stay);
  const q = g.shows(g.views.get(id)!.backPos(h));
  g.pointer('move', q.x, q.y);
  g.pointer('down', q.x, q.y);
  g.run(2, stay);
  g.pointer('up', q.x, q.y);
  expect(g.said.join()).toMatch(/out of reach in the tunnel/);
  g.run(0.5, stay);
  expect(arm(g)?.root.visible).toBe(true);
});

describe('a rat in the hands', () => {
  it.each([
    [844, 390, 0.77],
    [1440, 900, 0.9],
    [844, 340, 0.735],
    [1280, 420, 0.8],
    [390, 844, 0.8],
  ])('%i x %i: keeps its face above the buttons', async (w, H, top) => {
    const g = await leaning({ w, h: H }),
      id = ids(g)[0]!;
    g.player.select(id);
    for (let i = 0; i < 8 && !g.player.holding; i++) {
      g.press(/^Pick up/);
      g.run(3);
    }
    expect(g.player.holding).toBe(id);
    g.keys = [{ left: 0.3 * w, right: 0.7 * w, top: top * H, bottom: H - 20 }];
    g.run(3);
    let low = 0,
      out = 0;
    const watch = (): void => {
      const q = g.shows(g.views.get(id)!.headPos(h));
      low = Math.max(low, q.y);
      if (!inView(q, 0.02)) out++;
    };
    g.run(4, watch);
    g.player.enter('walk');
    g.run(2.5);
    g.run(6, watch);
    expect(low).toBeLessThan(top);
    expect(out).toBe(0);
  });
});

it('the straps of the hammock count before a face, not before a rump', () => {
  const see = new Sight(),
    item = { id: 'h', kind: 'hammock' },
    [X, Z] = [D.hammock.x / 2, D.hammock.z / 2];
  see.sync({ placed: [{ kind: 'hammock', item, x: 0, y: 1, z: 0, yaw: 0 } as unknown as Placed], boxes: [] } as unknown as CageSpace);
  const eye = new Vector3(1, 1.12, Z),
    head = new Vector3(0, 1.03, Z * 0.98);
  expect(see.blocked(eye, head)).toBe(true);
  expect(see.blocked(eye, head, false)).toBe(false);
  expect(see.blocked(eye.setZ(Z + 0.3), head)).toBe(false);
  const parts = PARTS.map((_, i) => new Vector3(X - 0.1 - 0.03 * i, 1.03, 0));
  expect(see.share(new Vector3(1, 1.12, 0), parts)).toBeCloseTo(1);
});

/** Sets somebody down out in the room. */
function out(g: Play, id: RatId, where: Where, x: number, y: number, z: number): void {
  const rt = g.minds.runtimes.get(id)!;
  g.minds.stimulus({ kind: 'release', ratId: id, zone: where } as never);
  g.s.rats[id]!.where = where;
  rt.body.pos.set(x, y, z);
}
describe('beside a rat', () => {
  it.each([
    ['bed', -0.7, 0.58, 0.35],
    ['floor', -1.5, 0.02, -0.7],
    ['desk', -2.35, 0.76, -1.1],
  ] as const)('sitting down one looks at the one on the %s and after it, until one looks elsewhere', async (where, x, y, z) => {
    const g = await play({ change: friends }),
      id = ids(g)[0]!,
      p = g.minds.runtimes.get(id)!.body.pos;
    let at = x;
    const put = (): void => void p.set(at, y, z);
    out(g, id, where, x, y, z);
    g.run(0.1, put);
    g.player.enter('sit');
    g.run(2.5, put);
    const seen = (): Vector3 => g.shows(p);
    expect(inView(seen(), 0.3)).toBe(true);
    // It wanders off a little: the view goes along, and never whips round.
    let last = g.camera.rotation.y,
      fast = 0;
    g.run(3, () => {
      at += 0.0012;
      put();
      fast = Math.max(fast, Math.abs(g.camera.rotation.y - last) * 60);
      last = g.camera.rotation.y;
    });
    expect(inView(seen(), 0.25)).toBe(true);
    expect(fast).toBeLessThan(1.2);
    const close = g.camera.fov;
    g.pointer('down', 0.1, 0.1);
    for (let i = 0; i < 30; i++) {
      g.pointer('move', 0.1 + i * 0.01, 0.1, { dx: 25 });
      g.run(1 / 60, put);
    }
    g.pointer('up', 0.4, 0.1);
    const yaw = g.camera.rotation.y;
    expect(close).toBeLessThan(40);
    g.run(2, put);
    expect(Math.abs(g.camera.rotation.y - yaw)).toBeLessThan(0.05);
    // Looking about, one sees the room again and not a corner of it.
    expect(g.camera.fov).toBeGreaterThan(close + 8);
  });

  it('crouching down to one brings it into view, wherever one was looking; one behind furniture is not spoken of', async () => {
    const g = await play({ change: friends }),
      id = ids(g)[0]!,
      p = g.minds.runtimes.get(id)!.body.pos,
      { pos } = g.s.player;
    let down = 0;
    out(g, id, 'floor', pos[0], 0.02, pos[2]);
    for (let k = 0; k < 8; k++) {
      const put = (): void => void p.set(pos[0] + 0.9 * Math.sin(k * 0.785), 0.02, pos[2] + 0.9 * Math.cos(k * 0.785));
      put();
      const inside = map.boxes.some(
        o => o.solid && [0, 2].every(i => p.getComponent(i) > o.min[i]! && p.getComponent(i) < o.max[i]!) && o.min[1]! < 0.1,
      );
      g.run(0.5, put);
      if (!g.press(/^Crouch down to/)) continue;
      expect(inside).toBe(false);
      down++;
      g.run(2.5, put);
      expect(inView(g.shows(p), 0.25)).toBe(true);
      g.key('KeyC');
      g.run(1, put);
    }
    expect(down).toBeGreaterThan(3);
  });
});

it('after a thumb has turned the view, what is offered is what one looks at, not where the thumb came off the glass', async () => {
  const g = await play({
      w: 844,
      h: 390,
      change: s => {
        s.economy.stock['mazeWall'] = 12;
        Object.assign(s.player, { pos: [MAZE.x, 0, MAZE.z - 0.9], yaw: Math.PI, pitch: -1.1 });
      },
    }),
    offered = (): string => g.prompts.map(p => p.text).join();
  g.run(3);
  expect(offered()).toMatch(/maze/);
  // Down at the edge, about in a circle and back again: the view is the old one, the thumb points at the wall.
  for (const [what, x, y] of [
    ['down', 0.9, 0.1],
    ['move', 0.96, 0.1],
    ['move', 0.96, 0.06],
    ['move', 0.9, 0.1],
    ['up', 0.9, 0.1],
  ] as const) {
    g.pointer(what, x, y, { touch: true });
    g.run(0.15);
  }
  g.run(0.5);
  expect(offered()).toMatch(/maze/);
});

describe('the maze', () => {
  const kit = ['mazeWall', 'mazeStart', 'mazeGoal'];
  it.each([false, true])('is offered on the bare floor only to one who has one (%s)', async has => {
    const g = await play({
      change: s => {
        for (const k of kit) delete s.economy.stock[k];
        s.items = s.items.filter(i => !kit.includes(i.kind));
        if (has) s.economy.stock['mazeWall'] = 12;
        Object.assign(s.player, { pos: [MAZE.x, 0, MAZE.z - 0.9], yaw: Math.PI, pitch: -1.1 });
      },
    });
    g.run(3);
    expect(g.prompts.some(q => /maze/.test(q.text))).toBe(has);
    g.player.enter('maze');
    // (The board is laid out while the eyes are shut.)
    g.run(0.8);
    expect(g.player.mode === 'maze').toBe(has);
  });
});

it('drawing the free mouse away from the cage looks round, a click on it leans in', async () => {
  const g = await play();
  g.run(0.5);
  const q = g.shows(h.set(CAGE.x, CAGE.y + 0.2, CAGE.z)),
    yaw = g.camera.rotation.y;
  g.pointer('move', q.x, q.y);
  g.pointer('down', q.x, q.y);
  for (let i = 1; i <= 12; i++) {
    g.pointer('move', q.x + i * 0.01, q.y, { dx: 14 });
    g.run(1 / 60);
  }
  g.pointer('up', q.x + 0.12, q.y);
  g.run(0.5);
  expect(g.player.mode).toBe('walk');
  expect(Math.abs(g.camera.rotation.y - yaw)).toBeGreaterThan(0.1);
  const c = g.shows(h);
  g.pointer('move', c.x, c.y);
  g.pointer('down', c.x, c.y);
  g.run(0.1);
  expect(g.player.mode).toBe('walk');
  g.pointer('up', c.x, c.y);
  expect(g.player.mode).toBe('lean');
});

it('the skin of the hand has no dents of its own: folds belong to the pose it was sculpted in', async () => {
  const { data } = await sharp('public/assets/hand/skin_n.webp').removeAlpha().resize(128, 128).raw().toBuffer({ resolveWithObject: true });
  let most = 0;
  for (let i = 0; i < data.length; i += 3) most = Math.max(most, Math.hypot(data[i]! / 127.5 - 1, data[i + 1]! / 127.5 - 1));
  expect(most).toBeLessThan(0.2);
});
