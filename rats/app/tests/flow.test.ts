import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Commands, GameState, ItemKind } from '../src/core/types';
import type { Ctx } from '../src/player/ctx';
import { fitBoard, freeSpace } from '../src/player/mazeframe';
import { Mazing } from '../src/player/mazing';
import { gapKey, gapOf, gapPose, runsHere, setWall, wallAt, WallPen, type Gap } from '../src/player/pegs';
import { mazeView, type View } from '../src/player/rig';
import { createCommands } from '../src/sim/commands';
import { LAYOUTS } from '../src/ui/layouts';
import { readMaze } from '../src/ui/mazeBoard';
import { clickSense } from '../src/ui/ratFacts';
import { MAZE, MAZE_GOAL, MAZE_START, MAZE_X0, MAZE_Z0 } from '../src/world/kinds';
import { house, type House } from './mindkit';

const kit = (s: GameState, walls = 40): void => {
  Object.assign(s.economy.stock, { mazeWall: walls, mazeStart: 1, mazeGoal: 1 });
};
const orders = (h: House): Commands =>
  createCommands(
    () => h.s,
    h.bus,
    h.rng,
    () => 0,
  );
const middle = (i: number, j: number): [number, number, number, number] => [
  MAZE_X0 + (i + 0.5) * MAZE.cell,
  MAZE.y,
  MAZE_Z0 + (j + 0.5) * MAZE.cell,
  0,
];

describe('drawing walls', () => {
  const board = () => {
    const up = new Set<string>(),
      pen = new WallPen(
        g => up.has(gapKey(g)),
        (g, on) => {
          if (on) up.add(gapKey(g));
          else up.delete(gapKey(g));
          return true;
        },
      );
    const drag = (...to: readonly (readonly [number, number])[]): void => {
      let [u, w] = to[0]!;
      pen.begin(u, w);
      for (const [a, b] of to.slice(1)) {
        for (let k = 1; k <= 20; k++) pen.move(u + ((a - u) * k) / 20, w + ((b - w) * k) / 20);
        u = a;
        w = b;
      }
      pen.end();
    };
    return { up, drag };
  };
  it('a tap changes one gap, and the same tap takes it back', () => {
    const { up, drag } = board();
    drag([2.5, 3.1]);
    expect([...up]).toEqual(['h2,2']);
    drag([2.5, 2.95]);
    expect(up.size).toBe(0);
  });
  it('a slightly crooked stroke makes a straight wall, a corner turns it, and going over it folds it away', () => {
    const { up, drag } = board();
    drag([1, 2], [5, 2.3]);
    expect([...up].sort()).toEqual(['h1,1', 'h2,1', 'h3,1', 'h4,1']);
    drag([5, 2], [5, 4]);
    expect([...up].filter(k => k[0] === 'v').sort()).toEqual(['v4,2', 'v4,3']);
    drag([1.5, 2], [5, 2]);
    expect([...up].every(k => k[0] === 'v')).toBe(true);
  });
  it('nothing is ever built on the rim or beside the board', () => {
    const { up, drag } = board();
    drag([0, 0], [8, 0], [8, 8], [0, 8], [0, 0]);
    drag([9.5, 4], [4, 4]);
    expect(up.size).toBe(0);
  });
});

describe('ready-made mazes', () => {
  it('have a way through, nowhere is walled in, and the kit is enough for the first', () => {
    const h = house(3);
    kit(h.s);
    const c = orders(h);
    for (const l of LAYOUTS) {
      for (const g of l.gaps) expect(setWall(h.s, c, g, true)).toBe(null);
      expect(new Set(l.gaps.map(gapKey)).size).toBe(l.gaps.length);
      const m = readMaze(h.s);
      expect(m.start).toEqual(MAZE_START);
      expect(m.goal).toEqual(MAZE_GOAL);
      expect(m.steps).toBeGreaterThan(14);
      for (const g of l.gaps) expect(setWall(h.s, c, g, false)).toBe(null);
    }
    expect(LAYOUTS[0]!.gaps.length).toBeLessThanOrEqual(12);
  });
});

describe('the board from above', () => {
  it('lies between the bars on every screen, start at the lower right as on the plan', () => {
    for (const [w, h, over] of [
      [
        960,
        600,
        [
          [14, 14, 420, 66],
          [14, 540, 600, 586],
          [682, 14, 946, 240],
        ],
      ],
      [
        1366,
        768,
        [
          [14, 14, 420, 66],
          [300, 700, 900, 740],
          [1088, 14, 1352, 240],
        ],
      ],
      [
        390,
        844,
        [
          [14, 14, 330, 66],
          [14, 590, 376, 750],
          [60, 770, 374, 824],
        ],
      ],
      [
        844,
        390,
        [
          [14, 14, 330, 66],
          [566, 14, 830, 200],
          [560, 322, 830, 370],
        ],
      ],
    ] as const) {
      const v: View = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 },
        rects = over.map(([left, top, right, bottom]) => ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect);
      mazeView(v, w / h);
      fitBoard(v, w / h, freeSpace(w, h, rects, 12));
      const cam = new PerspectiveCamera(v.fov, w / h, 0.01, 10);
      cam.position.set(v.x, v.y, v.z);
      cam.rotation.set(v.pitch, v.yaw, 0, 'YXZ');
      cam.updateMatrixWorld();
      const on = (x: number, y: number, z: number): [number, number] => {
        const q = new Vector3(MAZE.x + x, MAZE.y + y, MAZE.z + z).project(cam);
        return [((q.x + 1) / 2) * w, ((1 - q.y) / 2) * h];
      };
      for (const x of [-0.6, 0.6])
        for (const z of [-0.6, 0.6])
          for (const y of [0, MAZE.wallH]) {
            const [a, b] = on(x, y, z);
            expect(a > 0 && b > 0 && a < w && b < h).toBe(true);
            for (const r of rects) expect(a > r.left && a < r.right && b > r.top && b < r.bottom).toBe(false);
          }
      const [sx, sy] = on(-0.525, 0, -0.525),
        [gx, gy] = on(0.525, 0, 0.525);
      expect(sx).toBeGreaterThan(gx);
      expect(sy).toBeGreaterThan(gy);
    }
  });
});

describe('a visit to the maze', () => {
  /** What the maze asks of the player around it. */
  const visit = (h: House): { maze: Mazing; said: string[] } => {
    const said: string[] = [];
    const c = {
      state: h.s,
      commands: orders(h),
      bus: h.bus,
      selected: null,
      input: { px: 0, py: 0, away: true, touch: false, pressed: false },
      stage: { scene: new Scene(), camera: new PerspectiveCamera() },
      world: Object.assign(Object.create(h.w), { showMaze: () => {}, showRuns: () => {} }),
      minds: () => h.minds,
      ui: () => ({ toast: (t: string) => said.push(t) }),
      wake: () => {},
    };
    return { maze: new Mazing(c as unknown as Ctx, what => what()), said };
  };
  it('whoever has run is home when you leave, and nobody waits on the board for ever', () => {
    const h = house(11, s => kit(s)),
      r = h.add('f', 120, { trust: 0.9, bold: 0.9 }),
      { maze, said } = visit(h);
    expect(h.s.maze.runs.length).toBe(0);
    for (const kind of ['mazeStart', 'mazeGoal'] as ItemKind[]) orders(h).place(kind, 'maze', ...middle(kind === 'mazeStart' ? 0 : 3, 0));
    h.run(1);
    let done = 0;
    h.bus.on('mazeDone', () => done++);
    maze.enter();
    maze.start(r.id);
    expect(h.minds.mazeRat).toBe(r.id);
    for (let k = 0; k < 60 && !done; k++) h.run(5);
    expect(done).toBe(1);
    expect(r.where).toBe('maze');
    expect(runsHere(h.s, r.id).length).toBe(1);
    // It stays to eat and look about, and then somebody carries it back.
    for (let t = 0; t < 49; t++) maze.update(1);
    expect(r.where).toBe('maze');
    for (let t = 0; t < 3; t++) maze.update(1);
    expect(r.where).toBe('cage');
    expect(said.join()).toContain('back in the cage');
    h.run(20);
    maze.start(r.id);
    expect(r.where).toBe('maze');
    maze.leave();
    expect(r.where).toBe('cage');
    expect(h.minds.mazeRat).toBe(null);
    maze.dispose();
  }, 120000);
  it('runs through another maze are not compared with this one', () => {
    const h = house(4, s => kit(s)),
      c = orders(h),
      g: Gap = { v: true, i: 3, j: 3 };
    h.s.maze.runs.push({ ratId: 'r1', bio: h.s.time.bio, seconds: 30, length: 3, errors: 2, path: [] });
    expect(runsHere(h.s).length).toBe(1);
    h.s.time.bio += 60;
    expect(setWall(h.s, c, g, true)).toBe(null);
    expect(runsHere(h.s).length).toBe(0);
    const p = gapPose(g);
    expect(gapOf(wallAt(h.s, g)!)).toEqual(g);
    expect(wallAt(h.s, g)!.x).toBeCloseTo(p.x);
  });
});

describe('the click', () => {
  it('goes from not yet to sure', () => {
    expect([0, 0.2, 0.8].map(x => clickSense(x).word)).toEqual(['Not yet', 'Starting to', 'Sure of it']);
  });
});
