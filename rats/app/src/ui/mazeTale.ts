/** A run in the maze told while it lasts: what the rat is doing this moment, how far it has come, how often it went wrong. */
import type { BehaviourId, GameState, Rat } from '../core/types';
import { MAZE, MAZE_GOAL, MAZE_START, MAZE_X0, MAZE_Z0 } from '../world/kinds';
import { cap, they } from './text';

const N = MAZE.n,
  /** Seconds a line stays at the least: nobody can read faster. */ STAYS = 2.6,
  /** Seconds of standing still that are worth a word. */ PAUSE = 0.35;
/** What has just happened, the weightier the later. */
type Beat = 'start' | 'new' | 'fork' | 'known' | 'again' | 'home' | 'near';
const WEIGHT: Record<Beat, number> = { start: 0, new: 1, fork: 1, known: 1, again: 2, home: 3, near: 4 };

export class MazeTale {
  /** Metres and wrong turns so far. */
  walked = 0;
  wrong = 0;
  private readonly trod = new Uint8Array(N * N);
  private cell = -1;
  private astray = false;
  private left = false;
  private still = 0;
  private beat: Beat = 'start';
  private since = 0;
  private x = 0;
  private z = 0;
  private start = 0;
  private goal = 0;

  /** `at`: where it stands. */
  begin(at: { x: number; z: number }, s: GameState): void {
    this.trod.fill(0);
    this.walked = this.wrong = this.still = this.since = 0;
    this.astray = this.left = false;
    this.beat = 'start';
    this.x = at.x;
    this.z = at.z;
    const find = (kind: 'mazeStart' | 'mazeGoal', usual: { i: number; j: number }): number => {
      const it = s.items.find(i => i.kind === kind && i.zone === 'maze');
      return it ? cellAt(it.x, it.z) : usual.j * N + usual.i;
    };
    this.cell = this.start = find('mazeStart', MAZE_START);
    this.goal = find('mazeGoal', MAZE_GOAL);
    this.trod[this.cell] = 1;
  }

  /** Every frame. True when there is something new to say. */
  follow(dt: number, at: { x: number; z: number }, act: BehaviourId): boolean {
    const d = Math.hypot(at.x - this.x, at.z - this.z),
      c = cellAt(at.x, at.z),
      was = this.beat;
    this.x = at.x;
    this.z = at.z;
    this.walked += d;
    this.since += dt;
    this.still = act === 'sniff' || act === 'rearUp' ? this.still + dt : 0;
    if (c !== this.cell && inside(at.x - MAZE_X0) && inside(at.z - MAZE_Z0)) {
      this.cell = c;
      const known = !!this.trod[c];
      // Counted as the record counts it: once each time it finds itself back on its own track.
      if (known && !this.astray) this.wrong++;
      this.astray = known;
      this.trod[c] = 1;
      if (Math.abs((c % N) - (this.goal % N)) + Math.abs(Math.floor(c / N) - Math.floor(this.goal / N)) < 2) this.say('near');
      else if (c === this.start) this.say('home');
      else if (known) this.say(this.wrong > 1 ? 'again' : 'known');
      else this.say('new');
      this.left = true;
    } else if (this.left && this.still > PAUSE) this.say('fork');
    return this.beat !== was;
  }
  private say(b: Beat): void {
    if (b === this.beat || (this.since < STAYS && WEIGHT[b] <= WEIGHT[this.beat])) return;
    this.beat = b;
    this.since = 0;
  }

  /** `runs`: how often it has run this maze before. */
  line(rat: Rat, runs: number): string {
    const she = they(rat.sex),
      She = cap(she);
    switch (this.beat) {
      case 'start':
        return runs ? `${She} has a sniff, and sets off.` : `${She} has never seen this maze. The nose goes first.`;
      case 'new':
        return this.wrong
          ? `A way ${she} has not tried yet.`
          : runs
            ? `${She} keeps going.`
            : `New ground, and ${she} takes it step by step.`;
      case 'fork':
        return `${She} stops and weighs up which way to go.`;
      case 'known':
        return `Back on ${rat.sex === 'f' ? 'her' : 'his'} own track. That way led nowhere.`;
      case 'again':
        return `${She} has been here before. ${She} will look for another way.`;
      case 'home':
        return `Back where ${she} began. ${She} starts again from here.`;
      case 'near':
        return `The food is close now, and ${she} can smell it.`;
    }
  }
}
/** Well within a cell: one that is only brushed on the way round a corner is not one it has turned into. */
const inside = (v: number): boolean => Math.abs(((v / MAZE.cell) % 1) - 0.5) < 0.25;
const clampCell = (v: number): number => Math.max(0, Math.min(N - 1, Math.floor(v))),
  cellAt = (x: number, z: number): number => clampCell((z - MAZE_Z0) / MAZE.cell) * N + clampCell((x - MAZE_X0) / MAZE.cell);
