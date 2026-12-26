/** The player's way through the game: what one clicks from afar, what cards say, keeping the home, and the little things round it. */
import { BoxGeometry, Mesh, Object3D, PerspectiveCamera, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newGame } from '../src/core/state';
import { DAY, type Player, type Rat, type Stage, type World } from '../src/core/types';
import { Awake } from '../src/game/awake';
import { Aim } from '../src/player/aim';
import { planOf } from '../src/player/collide';
import { patchThree } from '../src/render/patchThree';
import { memory } from '../src/save/backend';
import { forgets, keep } from '../src/save/keep';
import { createStore } from '../src/save/store';
import { BREED_FROM_DAY } from '../src/sim/lifecycle';
import { mixed, tooYoung } from '../src/ui/advice';
import { keepCard } from '../src/ui/copy';
import { createGuide } from '../src/ui/guide';
import { MazeTale } from '../src/ui/mazeTale';
import { within } from '../src/ui/ratPanel';
import { CAGE, MAZE, MAZE_X0, MAZE_Z0 } from '../src/world/kinds';
import { house } from './mindkit';
import { play } from './playkit';
import { map } from './worldkit';
import three from '../node_modules/three/build/three.module.js?raw';

afterEach(() => vi.unstubAllGlobals());

describe('from the door', () => {
  const laptop = new Mesh(new BoxGeometry(0.32, 0.23, 0.24));
  laptop.position.set(-2.2, 0.85, -1.63);
  laptop.updateMatrixWorld();
  const camera = new PerspectiveCamera(62, 1.6, 0.02, 30),
    lost = new Object3D(),
    stage = {
      camera,
      map,
      fixtures: { laptop, stool: lost, bed: [], curtains: [], door: null, lamps: { pendant: [], ceiling: [], vanity: [] } },
    } as unknown as Stage,
    aim = new Aim(stage, { pick: () => null } as unknown as World, planOf(map)),
    from = (x: number, y: number, z: number): unknown => {
      camera.position.set(x, y, z);
      camera.lookAt(laptop.position);
      camera.updateMatrixWorld();
      const h = house(1);
      aim.cast(0, 0, h.s, h.minds, new Map(), false, 0, null, null);
      return aim.kind;
    };
  it('the laptop can be chosen wherever one sees it, but not through furniture', () => {
    expect(from(0.95, 1.6, 1.3)).toBe('laptop');
    expect(from(1.2, 1.6, 0.2)).toBe('laptop');
    // From the floor behind the bed.
    expect(from(1.2, 0.3, -0.6)).not.toBe('laptop');
  });
});

describe('the floor lamp', () => {
  it('goes off and on at a click on its shade, while the mouse is still free', async () => {
    const g = await play({});
    g.player.enter('walk');
    g.run(0.5);
    const on = g.s.room.lamps.pendant,
      click = (x: number, y: number, z: number): void => {
        const at = g.shows(new Vector3(x, y, z));
        g.pointer('move', at.x, at.y);
        g.pointer('down', at.x, at.y);
        g.run(0.06);
        g.pointer('up', at.x, at.y);
        g.run(1.5);
      };
    click(-2.58, 1.35, -0.82);
    expect(g.s.room.lamps.pendant).toBe(!on);
    click(-2.58, 1.35, -0.82);
    expect(g.s.room.lamps.pendant).toBe(on);
    // Beside its thin rod one points past it.
    click(-2.58, 0.7, -0.93);
    expect(g.s.room.lamps.pendant).toBe(on);
  });
});

describe('the open card', () => {
  const s = newGame(3),
    [rat] = Object.values(s.rats) as [Rat];
  it('keeps lesson and cues while one leans in, at whichever end of the cage the rat is', () => {
    for (const z of [CAGE.z0, CAGE.z, CAGE.z1]) expect(within(rat, 'lean', { x: -2.8, z }, [-1.6, 1.5, 0.2])).toBe(true);
    expect(within(rat, 'lean', undefined, [-1.6, 1.5, 0.2])).toBe(true);
    expect(within(rat, 'walk', { x: -2.3, z: 0.4 }, [-1.7, 1.5, 0.4])).toBe(false);
    const loose = { ...rat, where: 'floor' } as Rat;
    expect(within(loose, 'walk', { x: -0.5, z: 0.4 }, [-1.5, 1.5, 0.4])).toBe(true);
    expect(within(loose, 'walk', { x: 1.2, z: 0.4 }, [-1.5, 1.5, 0.4])).toBe(false);
  });
});

describe('holding out a treat in vain', () => {
  it('is explained once it has taken a while, and never again once one was taken', () => {
    const h = house(1),
      g = createGuide(),
      p = { mode: 'lean', tool: 'treat', selected: 'r1' } as unknown as Player,
      go = (seconds: number): void => {
        for (let i = 0; i < seconds * 10; i++) g.update(0.1, h.s, p, h.minds, true, false);
      };
    for (const k of ['near', 'still', 'offer', 'select']) h.s.seen[k] = true;
    h.s.housing.doorOpen = true;
    go(10);
    expect(g.text).toBe(null);
    go(8);
    expect(g.text).toMatch(/strange hand/);
    h.s.economy.stock.treat!--;
    go(0.2);
    expect(g.text).toBe(null);
    expect(h.s.seen['shy']).toBe(true);
  });
});

describe('males and females together', () => {
  const s = newGame(3),
    now = 200 * DAY,
    [a, b] = Object.values(s.rats) as [Rat, Rat],
    set = (r: Rat, name: string, sex: 'f' | 'm', days: number): Rat => Object.assign(r, { name, sex, born: now - days * DAY });
  s.time.bio = now;
  it('names the one who is too young, and says how long to wait', () => {
    set(a, 'Fig', 'f', 65);
    set(b, 'Moss', 'm', 300);
    expect(mixed(s)).toBe(true);
    const t = tooYoung([a, b], now);
    expect(t).toMatch(/^Fig is only 9 weeks old\. She could conceive already/);
    expect(t).toMatch(/another 8 weeks, until she is four months old/);
    expect(t).not.toContain('Moss');
  });
  it('says nothing about age once she is old enough, or cannot have pups', () => {
    set(a, 'Fig', 'f', BREED_FROM_DAY + 1);
    expect(tooYoung([a, b], now)).toBe('');
    set(a, 'Fig', 'm', 65);
    expect(mixed(s)).toBe(false);
  });
});

describe('a run in the maze, told', () => {
  const at = (i: number, j: number) => ({ x: MAZE_X0 + (i + 0.5) * MAZE.cell, z: MAZE_Z0 + (j + 0.5) * MAZE.cell });
  it('counts wrong turns and speaks of what just happened, no faster than one can read', () => {
    const h = house(4),
      [r] = Object.values(h.s.rats) as [Rat],
      tale = new MazeTale();
    tale.begin(h.s);
    expect(tale.line(r, 0)).toContain('never seen this maze');
    const lines: { t: number; s: string }[] = [];
    let t = 0;
    const go = (i: number, j: number, seconds: number): void => {
      for (let k = 0; k < seconds * 10; k++, t += 0.1) if (tale.follow(0.1, at(i, j), 'explore' as never)) lines.push({ t, s: tale.line(r, 0) });
    };
    for (const [i, j] of [
      [1, 0],
      [2, 0],
      [3, 0],
      [2, 0],
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 1],
    ] as const)
      go(i, j, 1.5);
    // (Once out of the blind alley, once back from the next one.)
    expect(lines.some(l => /been here before/.test(l.s))).toBe(true);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.some(l => /own track|been here before/.test(l.s))).toBe(true);
    for (let k = 1; k < lines.length; k++) if (!/food|began/.test(lines[k]!.s)) expect(lines[k]!.t - lines[k - 1]!.t).toBeGreaterThan(1.4);
  });
  it('the numbers on the card grow into those of the record', () => {
    for (const seed of [5, 8, 10, 14, 18]) {
      const h = house(seed, s => Object.assign(s.economy.stock, { mazeStart: 1, mazeGoal: 1 })),
        [r] = Object.values(h.s.rats) as [Rat],
        { soFar, runtimes } = h.minds,
        was = { length: 0, errors: 0 };
      let run: { errors: number; length: number; shortest: number } | null = null,
        walked = 0;
      h.bus.on('mazeDone', e => (run = e));
      h.minds.startMaze(r.id, h.s);
      const { pos } = runtimes.get(r.id)!.body,
        last = pos.clone();
      for (let k = 0; k < 300 * 60 && !run; k++) {
        h.run(1 / 60);
        walked += last.distanceTo(pos);
        last.copy(pos);
        expect(soFar.length - was.length).toBeLessThan(MAZE.cell * 1.01);
        expect(soFar.length).toBeGreaterThanOrEqual(was.length);
        expect(soFar.errors - was.errors).toBeLessThan(2);
        Object.assign(was, soFar);
        // (It turns the corners short, and is told the way along the middle.)
        expect(Math.abs(walked - soFar.length), `seed ${seed}`).toBeLessThan(0.2 * soFar.length + 0.3);
      }
      expect(run).not.toBeNull();
      expect(run!.errors).toBe(soFar.errors);
      expect(run!.length).toBeCloseTo(soFar.length, 2);
      expect(run!.length).toBeGreaterThanOrEqual(run!.shortest);
    }
  }, 60000);
});

describe('a browser that keeps nothing', () => {
  it('still opens an imported home after the page loads again', async () => {
    vi.stubGlobal('window', { name: '' });
    const s = newGame(8);
    s.economy.money = 77;
    await createStore({ backend: async () => memory() }).save(s);
    const back = await createStore({ backend: async () => memory() }).load();
    expect(back?.economy.money).toBe(77);
  });
  it('leaves a name that is not ours alone', async () => {
    vi.stubGlobal('window', { name: 'somebody else' });
    expect(await createStore({ backend: async () => memory() }).load()).toBe(null);
  });
});

const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0';
describe('keeping the home', () => {
  const browser = (userAgent: string, own = false, storage?: object): void => {
    vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 5, storage });
    vi.stubGlobal('matchMedia', () => ({ matches: own }));
  };
  it('asks for storage that stays after the first save, once, and never surprises Firefox with a question', async () => {
    const persist = vi.fn(async () => true),
      storage = { persist, persisted: async () => false };
    browser(CHROME, false, storage);
    const store = createStore({ backend: async () => memory(), first: () => void keep() });
    await store.save(newGame(1));
    await store.save(newGame(1));
    await Promise.resolve();
    expect(persist).toHaveBeenCalledTimes(1);
    browser(FIREFOX, false, storage);
    await keep();
    expect(persist).toHaveBeenCalledTimes(1);
    await keep(true);
    expect(persist).toHaveBeenCalledTimes(2);
  });
  it('speaks of it once, in Safari alone, when there is something to lose', () => {
    const app = { onExport: () => '', toast: () => undefined, getState: () => s },
      s = newGame(1);
    browser(CHROME);
    expect(forgets()).toBe(false);
    expect(keepCard(app, 9999)).toBe(null);
    browser(IPHONE, true);
    expect(keepCard(app, 9999)).toBe(null);
    browser(IPHONE);
    expect(keepCard(app, 30)).toBe(null);
    expect(keepCard(app, 700)?.body).toContain('Add to Home Screen');
    expect(keepCard(app, 800)).toBe(null);
  });
});

describe('the screen', () => {
  it('stays lit while somebody watches, and is let go when time stands still or nobody has touched it for long', async () => {
    const released = vi.fn(),
      request = vi.fn(async () => ({ release: released, addEventListener: () => undefined })),
      heard: Record<string, () => void> = {};
    vi.stubGlobal('navigator', { wakeLock: { request } });
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal('addEventListener', (k: string, f: () => void) => (heard[k] = f));
    const a = new Awake(),
      go = async (seconds: number, on = true): Promise<void> => {
        for (let i = 0; i < seconds; i++) {
          a.update(1, on);
          await Promise.resolve();
        }
      };
    await go(300);
    expect(request).toHaveBeenCalledTimes(1);
    await go(400);
    expect(released).toHaveBeenCalledTimes(1);
    heard['pointerdown']!();
    await go(5);
    expect(request).toHaveBeenCalledTimes(2);
    await go(1, false);
    expect(released).toHaveBeenCalledTimes(2);
  });
  it('a phone that says no is not asked every frame', async () => {
    const request = vi.fn(() => Promise.reject(new Error('low power')));
    vi.stubGlobal('navigator', { wakeLock: { request } });
    vi.stubGlobal('document', { hidden: false });
    vi.stubGlobal('addEventListener', () => undefined);
    const a = new Awake();
    for (let i = 0; i < 600; i++) {
      a.update(0.1, true);
      await Promise.resolve();
    }
    expect(request.mock.calls.length).toBeLessThan(3);
  });
});

describe('shaders ahead of time', () => {
  it('three gathers the light grid when it compiles, counts a picture before it gathers it, asks for lamps only where they shine, and says so when it has changed', () => {
    const mended = patchThree(three);
    expect(mended).toMatch(/isLightProbeGrid \) currentRenderState\.pushLightProbeGrid\( object \);\s*else if/);
    expect(mended.indexOf('this.info.render.frame ++')).toBeLessThan(mended.indexOf('projectObject( scene, camera, 0'));
    expect(mended.split('this.info.render.frame ++').length).toBe(2);
    expect(mended).toMatch(/materialNeedsLights\( material \)\s*\? programCache\.getParameters\( material, lights\.state/);
    expect(() => patchThree(mended.replace('targetScene.traverseVisible', 'x'))).toThrow(/three has changed/);
  });
});
