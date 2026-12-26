import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { GameState } from '../src/core/types';
import { MAZE, MAZE_X0, MAZE_Z0 } from '../src/world/kinds';
import { BOWL_Y } from '../src/world/look/things';
import type { WorldModel } from '../src/world/model';
import { Doll } from './bodykit';
import { clear, house, STEP } from './mindkit';
import { play, type Play } from './playkit';
import { item } from './worldkit';

/** The middle of a cell of the board. */
const cell = (i: number, j: number): readonly [number, number] => [MAZE_X0 + (i + 0.5) * MAZE.cell, MAZE_Z0 + (j + 0.5) * MAZE.cell];
/** Two calm rats, hungry enough, and a way of a few steps. */
const short = (s: GameState): void => {
  Object.assign(s.economy.stock, { mazeWall: 12, mazeStart: 1, mazeGoal: 1 });
  for (const r of Object.values(s.rats)) Object.assign(r, { trust: 0.85, needs: { ...r.needs, sleep: 0.05, hunger: 0.5 } });
};

describe('to the maze and home again', () => {
  /** Plays on and writes down every moment at which a rat or the board was suddenly elsewhere while the eyes were open. */
  const watched = (g: Play): { seen: string[]; run(secs: number): void } => {
    const was = new Map<string, Vector3>(),
      seen: string[] = [],
      m = g.world as unknown as { m: WorldModel };
    let dark = 0,
      out = m.m.mazeOut;
    return {
      seen,
      run: secs =>
        g.run(secs, () => {
          // (The veil takes 0.42 s to close.)
          const shut = dark > 0.45;
          for (const [id, rt] of g.minds.runtimes) {
            const p = was.get(id);
            if (p && p.distanceTo(rt.body.pos) > 0.03 && !shut) seen.push(`${id} jumps ${p.distanceTo(rt.body.pos).toFixed(2)} m`);
            was.set(id, (p ?? new Vector3()).copy(rt.body.pos));
          }
          if (m.m.mazeOut !== out && !shut) seen.push(`the board ${out ? 'goes' : 'comes'}`);
          out = m.m.mazeOut;
          dark = g.dark;
        }),
    };
  };
  it('nobody and nothing is suddenly there or gone: every rat is carried, and the board laid out, behind closed eyes', async () => {
    const g = await play({ change: short }),
      { seen, run } = watched(g),
      on = (): number => Object.values(g.s.rats).filter(r => r.where === 'maze').length;
    run(1);
    g.player.enter('maze');
    run(3);
    expect(g.player.mode).toBe('maze');
    g.s.items.push({
      id: 'goal',
      kind: 'mazeGoal',
      zone: 'maze',
      x: cell(2, 0)[0],
      y: MAZE.y,
      z: cell(2, 0)[1],
      yaw: 0,
      wear: 0,
      amount: 100,
      variant: 0,
    });
    g.world.sync(g.s);
    g.bus.emit('changed', { what: 'items' });
    run(0.5);
    expect(g.press(/^Let .* run$/)).toBe(true);
    run(1.5);
    expect(on()).toBe(1);
    // Stopped half way.
    expect(g.press('Stop the run')).toBe(true);
    run(1.5);
    expect(on()).toBe(0);
    // A whole run, and then the other one.
    for (let k = 0; k < 2; k++) {
      expect(g.press(/^Let .* run$/)).toBe(true);
      run(1.5);
      for (let t = 0; t < 90 && g.minds.mazeRat; t++) run(1);
      expect(g.s.maze.runs.length).toBe(k + 1);
      run(1);
      g.press(/ instead$/);
      run(0.3);
    }
    // A wall while somebody sits at the goal: first it is carried home, then the wall stands.
    const walls = (): number => g.s.items.filter(i => i.kind === 'mazeWall').length,
      p = g.shows(new Vector3(MAZE_X0 + 5 * MAZE.cell, MAZE.y, cell(0, 5)[1]));
    expect(on()).toBe(1);
    g.pointer('move', p.x, p.y);
    run(0.2);
    g.pointer('down', p.x, p.y);
    run(0.1);
    g.pointer('up', p.x, p.y);
    run(1.5);
    expect([on(), walls()]).toEqual([0, 1]);
    // Standing up while one runs.
    expect(g.press(/^Let .* run$/)).toBe(true);
    run(2);
    g.press('Stand up');
    run(2);
    expect([on(), g.player.mode]).toEqual([0, 'walk']);
    expect(seen).toEqual([]);
  }, 60_000);
  it('two buttons pressed one right after the other: nothing is seen of either, and nobody is left behind', async () => {
    const g = await play({ change: short }),
      { seen, run } = watched(g),
      on = (): number => Object.values(g.s.rats).filter(r => r.where === 'maze').length;
    run(1);
    // Up again before the runner is even there; and up twice, while one runs.
    for (const first of [/^Let .* run$/, 'Stand up']) {
      g.player.enter('maze');
      run(3);
      if (first === 'Stand up') {
        g.press(/^Let .* run$/);
        run(3);
        expect(on()).toBe(1);
      }
      // (The buttons go when the eyes begin to close, but not in the same breath.)
      expect(g.press(first)).toBe(true);
      expect(g.press('Stand up')).toBe(true);
      run(2);
      expect([on(), g.player.mode, g.minds.mazeRat]).toEqual([0, 'walk', null]);
    }
    expect(g.said.filter(t => t === 'Back home in the cage.').length).toBe(2);
    expect(seen).toEqual([]);
  }, 60_000);
  it('one that is no longer up for it when the eyes are closed stays at home, and that is told', async () => {
    const g = await play({ change: short });
    g.run(1);
    g.player.enter('maze');
    g.run(3);
    expect(g.press(/^Let .* run$/)).toBe(true);
    g.run(0.2);
    for (const r of Object.values(g.s.rats)) r.needs.sleep = 0.9;
    const before = g.said.length;
    g.run(1.5);
    expect(Object.values(g.s.rats).some(r => r.where === 'maze')).toBe(false);
    expect(g.said.slice(before).join()).toMatch(/not up for the maze just now/);
  }, 30_000);
  it('the view of the board never starts or stops with a jolt, whatever covers it', async () => {
    const g = await play({ change: short }),
      at = g.camera.position,
      was = at.clone(),
      step = new Vector3(),
      last = new Vector3();
    g.run(1);
    g.player.enter('maze');
    g.run(4);
    was.copy(at);
    let worst = 0;
    const look = (): void => {
      step.subVectors(at, was);
      worst = Math.max(worst, last.distanceTo(step) / STEP);
      last.copy(step);
      was.copy(at);
    };
    // The buttons and the card take more of the picture, and give it back.
    g.keys = [{ left: 700, top: 0, right: 1100, bottom: 700 }];
    g.run(2, look);
    g.keys = [];
    g.run(0.7, look);
    g.keys = [{ left: 0, top: 0, right: 300, bottom: 700 }];
    g.run(3, look);
    // (m/s from one step to the next: a glide of half a metre in a second and a half gains less than a tenth.)
    expect(worst).toBeLessThan(0.1);
  }, 30_000);
  it('the board lies still under a finger that draws, though the hint for it goes at the first wall', async () => {
    const g = await play({ change: short });
    g.keys = [{ left: 0, top: 200, right: 300, bottom: 700 }];
    g.run(1);
    g.player.enter('maze');
    g.run(5);
    const at = g.camera.position.clone(),
      [a, b] = [1, 5].map(j => g.shows(new Vector3(MAZE_X0 + 4 * MAZE.cell, MAZE.y, MAZE_Z0 + j * MAZE.cell))) as [Vector3, Vector3];
    g.pointer('down', a.x, a.y, { touch: true });
    for (let i = 1; i <= 60; i++) {
      if (i === 10) g.keys = [];
      g.pointer('move', a.x + ((b.x - a.x) * i) / 60, a.y + ((b.y - a.y) * i) / 60, { touch: true });
      g.run(STEP);
    }
    expect(g.camera.position.distanceTo(at)).toBeLessThan(0.002);
    g.pointer('up', b.x, b.y, { touch: true });
    g.run(3);
    expect(g.camera.position.distanceTo(at)).toBeGreaterThan(0.05);
    // One straight wall of four.
    const walls = g.s.items.filter(i => i.kind === 'mazeWall');
    expect(walls.length).toBe(4);
    for (const w of walls) expect(w.x).toBeCloseTo(MAZE_X0 + 4 * MAZE.cell, 5);
  }, 30_000);
});

describe('the treat at the end', () => {
  it('lies in the bowl during the run, is taken from there with the mouth, and is eaten', () => {
    for (const seed of [1, 2, 3]) {
      const h = house(seed, clear),
        r = h.add(seed % 2 ? 'f' : 'm', seed === 3 ? 45 : 120, { trust: 0.8 }),
        [x, z] = cell(2, 1),
        model = h.w as unknown as WorldModel,
        bowl = new Vector3(x, BOWL_Y, z);
      Object.assign(r.needs, { sleep: 0.1, hunger: 0.5 });
      item(h.s, 'mazeGoal', 'maze', x, 0, z);
      model.sync(h.s);
      h.run(1);
      const d = new Doll(undefined, 5, h.rt(r));
      h.run(0.5, () => d.tick());
      // (The second time it has eaten one already.)
      for (let run = 0; run < 2; run++) {
        expect(model.prize).toBe(false);
        expect(h.minds.startMaze(r.id, h.s)).toBe(true);
        expect(model.prize).toBe(true);
        const act = h.rt(r).act,
          was = new Vector3(),
          now = new Vector3();
        let before = act.id,
          eating = 0,
          jump = 0;
        for (let t = 0; t < 90 / STEP && eating < 2 / STEP; t++) {
          const lay = model.prize;
          h.run(STEP, () => d.tick());
          const mesh = d.root.getObjectByName('held');
          // In the bowl or with the rat, never in both and never in none.
          expect(!!mesh?.visible).toBe(!model.prize);
          if (model.prize) now.copy(bowl);
          else mesh!.getWorldPosition(now);
          if (t) jump = Math.max(jump, now.distanceTo(was));
          if (lay && !model.prize) expect(act.id).toBe('fetch');
          was.copy(now);
          if (act.id === 'eat') eating++;
          else before = act.id;
        }
        expect(before).toBe('fetch');
        expect(eating).toBeGreaterThan(10);
        expect(jump).toBeLessThan(0.012);
        h.minds.stopMaze(h.s);
        expect(model.prize).toBe(false);
      }
    }
  }, 60_000);
});
