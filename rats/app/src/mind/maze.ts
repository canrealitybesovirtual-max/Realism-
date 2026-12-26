import { Vector3 } from 'three';
import { DAY, type GameState, type MazeNews, type MazeRun, type Rng } from '../core/types';
import { MAZE, MAZE_GOAL, MAZE_START, MAZE_X0, MAZE_Z0 } from '../world/kinds';
import { TREAT, type Agent, type Script } from './agent';
import { fidget, munch } from './daily';
import { appetite, LIPS, mouth, paid } from './training';
import { SMELL } from './scent';
import { clamp, len, lerp, ramp } from './util';

const N = MAZE.n,
  DX = [1, 0, -1, 0],
  DZ = [0, 1, 0, -1];
/** Openings between the cells of the board, start and goal, and the way there is to the goal through them (for keeping score, and for how its smell spreads). */
export class MazeMap {
  readonly open = new Uint8Array(N * N * 4);
  start = 0;
  goal = 0;
  key = '';
  readonly far = new Int16Array(N * N);
  read(state: GameState): this {
    this.open.fill(1);
    this.start = MAZE_START.j * N + MAZE_START.i;
    this.goal = MAZE_GOAL.j * N + MAZE_GOAL.i;
    const names: string[] = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++)
        for (let d = 0; d < 4; d++) {
          const x = i + DX[d]!,
            z = j + DZ[d]!;
          if (x < 0 || z < 0 || x >= N || z >= N) this.open[(j * N + i) * 4 + d] = 0;
        }
    for (const it of state.items) {
      if (it.zone !== 'maze') continue;
      const fx = (it.x - MAZE_X0) / MAZE.cell,
        fz = (it.z - MAZE_Z0) / MAZE.cell;
      if (it.kind === 'mazeStart') this.start = cell(fx, fz);
      else if (it.kind === 'mazeGoal') this.goal = cell(fx, fz);
      else if (it.kind === 'mazeWall') {
        const along = Math.abs(Math.sin(it.yaw)) > 0.7,
          i = along ? Math.round(fx) : Math.floor(fx),
          j = along ? Math.floor(fz) : Math.round(fz);
        names.push(`${along ? 'z' : 'x'}${i}.${j}`);
        if (along) {
          this.shut(i - 1, j, 0);
          this.shut(i, j, 2);
        } else {
          this.shut(i, j - 1, 1);
          this.shut(i, j, 3);
        }
      }
    }
    this.key = `${this.goal}|${names.sort().join()}`;
    this.far.fill(-1);
    this.far[this.goal] = 0;
    const q = [this.goal];
    for (let h = 0; h < q.length; h++)
      for (let d = 0; d < 4; d++) {
        const c = q[h]!;
        if (!this.open[c * 4 + d]) continue;
        const n = c + DX[d]! + DZ[d]! * N;
        if (this.far[n]! < 0) {
          this.far[n] = this.far[c]! + 1;
          q.push(n);
        }
      }
    return this;
  }
  private shut(i: number, j: number, d: number): void {
    if (i >= 0 && j >= 0 && i < N && j < N) this.open[(j * N + i) * 4 + d] = 0;
  }
}
const cell = (fx: number, fz: number): number => clamp(Math.floor(fz), 0, N - 1) * N + clamp(Math.floor(fx), 0, N - 1);
export const step = (c: number, d: number): number => c + DX[d]! + DZ[d]! * N;
export const centre = (c: number, out: Vector3): Vector3 =>
  out.set(MAZE_X0 + ((c % N) + 0.5) * MAZE.cell, MAZE.y, MAZE_Z0 + (Math.floor(c / N) + 0.5) * MAZE.cell);

/** What a rat keeps of a maze: how good each way out of each cell has proved, and how often it was tried. */
export interface MazeMemory {
  /** Goal and walls it was learned with. */ key: string;
  q: number[];
  n: number[];
  runs: number;
  best: number;
  /** Smoothed shortest / walked, for the records page. */ skill: number;
  /** Metres of the very first run, and when it last ran (biological seconds). */
  first: number;
  bio: number;
}
export const freshMaze = (): MazeMemory => ({
  key: '',
  q: new Array<number>(N * N * 4).fill(0),
  n: new Array<number>(N * N * 4).fill(0),
  runs: 0,
  best: 0,
  skill: 0,
  first: 0,
  bio: 0,
});
export function readMaze(x: unknown): MazeMemory {
  const m = x as Partial<MazeMemory> | null | undefined,
    f = freshMaze(),
    size = N * N * 4;
  if (!m || typeof m !== 'object' || !Array.isArray(m.q) || !Array.isArray(m.n) || m.q.length !== size || m.n.length !== size) return f;
  for (let i = 0; i < size; i++) {
    const q = m.q[i],
      n = m.n[i];
    f.q[i] = typeof q === 'number' && Number.isFinite(q) ? clamp(q) : 0;
    f.n[i] = typeof n === 'number' && Number.isFinite(n) ? clamp(n, 0, 999) : 0;
  }
  if (typeof m.key === 'string') f.key = m.key.slice(0, 600);
  for (const k of ['runs', 'best', 'skill', 'first', 'bio'] as const) {
    const v = m[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) f[k] = v;
  }
  return f;
}

const GAMMA = 0.93,
  TRACE = 0.9;
/** Share of the way to the truth that one run brings each junction, and visits it takes to rely on what it remembers. */
const STEP = 0.25,
  RELY = 16,
  /** How much worse than the way it knows it takes an untried one to be. */
  NEW = 0.2;
/**
 * Within one run: how much it prefers ground it has not been over. Staleness spreads back from a corner that leads nowhere, so a blind
 * alley is left for good after a look round and not circled in.
 */
const STALE = 2;
/** A way that led back to where it was is believed bad at once, long before the good way is certain. */
const BURNT = 0.3;
/** What a night takes from the certainty about each junction (share a day). */
const FADE = 0.09;
/**
 * Learning a maze by running it, junction by junction: one good run is a hint, not a map, and it takes ten or so to run a walled one
 * without a mistake (Tolman and Honzik 1930: a trial a day, errors falling over a week or two). The rat never sees the map: it
 * feels which ways are open where it stands, remembers this run well enough not to turn straight back, smells the food in the last
 * few cells, and goes by the value each way out has gathered.
 *
 * Values are filled in afterwards, resting at the goal: the way just walked is replayed backwards from the reward (as the
 * hippocampus does) with a trace that fades with distance, so the stretch before the goal is learned first and the start last.
 */
export class MazeLearner {
  private readonly stale = new Float32Array(N * N);
  private readonly done = new Uint8Array(N * N);
  private readonly path: number[] = [];
  private curious = false;
  constructor(
    readonly mem: MazeMemory,
    private readonly quick = 1,
  ) {}
  /** `curious`: this time it will look into ways it has never taken. */
  begin(curious = false): void {
    this.curious = curious;
    this.stale.fill(0);
    this.path.length = 0;
  }
  /** Days without a run: the values stay, the certainty goes. */
  forget(bio: number): void {
    const m = this.mem,
      k = m.bio ? Math.exp((-FADE * Math.max(0, bio - m.bio)) / DAY) : 1;
    if (k < 1) for (let i = 0; i < m.n.length; i++) m.n[i] = m.n[i]! * k;
    m.bio = bio;
  }
  /** How sure it is of the way from here, 0..1. */
  sure(c: number): number {
    let b = 0,
      n = 0;
    for (let d = 0; d < 4; d++) {
      if (this.mem.q[c * 4 + d]! > b) b = this.mem.q[c * 4 + d]!;
      n += this.mem.n[c * 4 + d]!;
    }
    return b > 0 ? 1 - Math.exp(-n / RELY) : 0;
  }
  /** Choose a way out. `came` is the direction it is heading in (-1 at the start), `whiff(d)` 0..1 how much stronger the food smells that way. */
  choose(c: number, open: Uint8Array, came: number, whiff: (d: number) => number, nerve: number, rng: Rng): number {
    const m = this.mem;
    let least = 1e9;
    for (let d = 0; d < 4; d++) if (open[c * 4 + d]) least = Math.min(least, this.stale[step(c, d)]!);
    this.stale[c] = Math.max(this.stale[c]!, 1 + least);
    let bestQ = 0,
      ways = 0;
    for (let d = 0; d < 4; d++)
      if (open[c * 4 + d]) {
        ways++;
        bestQ = Math.max(bestQ, m.q[c * 4 + d]!);
      }
    const sure = this.sure(c),
      w = W;
    let sum = 0;
    for (let d = 0; d < 4; d++) {
      w[d] = 0;
      if (!open[c * 4 + d]) continue;
      const q = m.q[c * 4 + d]!,
        tried = m.n[c * 4 + d]!,
        trust = 4 * (tried && q < 0.9 * bestQ ? Math.max(sure, BURNT) : sure),
        worse = tried ? q - bestQ : this.curious ? 0 : -NEW * bestQ;
      let u = bestQ > 0 ? trust * Math.max(-2.2, worse / (bestQ * 0.06)) : 0;
      u -= STALE * (this.stale[step(c, d)]! - least);
      if (came >= 0) {
        if (d === came) u += 0.5;
        else if (d === (came + 2) % 4) u -= ways > 1 ? 2.6 : 0;
      } // momentum; no about-turns except in dead ends
      u += 1.6 * whiff(d);
      sum += w[d] = Math.exp(u / nerve);
    }
    let r = rng() * sum,
      pick = -1;
    for (let d = 0; d < 4; d++)
      if (w[d]! > 0) {
        pick = d;
        if ((r -= w[d]!) <= 0) break;
      }
    // (One new way a run is enough.)
    if (bestQ > 0 && !m.n[c * 4 + pick]!) this.curious = false;
    this.path.push(c * 4 + pick);
    return pick;
  }
  /** At the goal: replay the run backwards. `reward` 0..1. */
  replay(reward: number): void {
    const m = this.mem;
    this.done.fill(0);
    let g = 1,
      e = 1;
    const eager = this.quick * (0.5 + 0.5 * reward);
    for (let i = this.path.length - 1; i >= 0; i--) {
      const k = this.path[i]!,
        c = k >> 2;
      m.n[k] = Math.min(999, m.n[k]! + 1);
      // The first time counts in full; later runs correct it bit by bit.
      const rate = Math.max(STEP * eager, 0.7 / m.n[k]!);
      // Only the last leave-taking from a cell led to the goal; what was tried there before was a detour.
      if (this.done[c]) {
        m.q[k] = Math.max(0, m.q[k]! + rate * e * 0.5 * (g * GAMMA * 0.9 - m.q[k]!));
        g *= GAMMA;
        continue;
      }
      this.done[c] = 1;
      g = Math.max(g * GAMMA, 0);
      let best = 0;
      const next = step(c, k & 3);
      for (let d = 0; d < 4; d++) best = Math.max(best, m.q[next * 4 + d]!);
      const target = Math.max(g, GAMMA * best);
      m.q[k] = m.q[k]! + rate * Math.max(0.06, e) * (target - m.q[k]!);
      g = target;
      e *= TRACE;
    }
    for (let i = 0; i < m.q.length; i++) m.q[i] = Math.round(m.q[i]! * 1e4) / 1e4;
    m.runs++;
  }
}
const W = new Float64Array(4);

/** Does the food lie straight ahead that way, no farther off than a rat makes it out? */
function inSight(map: MazeMap, c: number, d: number): boolean {
  for (let k = 0; k < 4; k++) {
    if (!map.open[c * 4 + d]) return false;
    c = step(c, d);
    if (c === map.goal) return true;
  }
  return false;
}
const p = new Vector3();
/** One run: from the start piece to the food, at the pace of its confidence. `so` is kept up to date on the way. */
export function* runMaze(a: Agent, map: MazeMap, so: { length: number; errors: number }, onDone: (run: MazeRun, news: MazeNews) => void): Script {
  const { hub } = a,
    r = hub.rng,
    L = new MazeLearner(a.maze, a.learner.quick),
    at = new Vector3(),
    from = hub.clock,
    trail: number[] = [],
    dir = { x: 0, z: 0 };
  // Knowing the board, it now and then tries whether there is a better way; and it has a feeling for where the food lies from here,
  // though not for what is in between (Tolman, Ritchie and Kalish 1946).
  L.begin(a.maze.runs > 2 && r.chance(0.45 * Math.exp(-a.maze.runs / 10)));
  const bearing = 0.4 * Math.min(1, a.maze.runs / 4),
    gi = map.goal % N,
    gj = Math.floor(map.goal / N);
  L.forget(Math.round(hub.state.time.bio));
  /** Ground it has covered in this run. A wrong turn is counted once, when it finds itself back on it: out of a blind alley, or round in a ring. */
  const trod = new Uint8Array(N * N);
  let c = map.start,
    came = -1,
    astray = false;
  so.length = so.errors = 0;
  trod[c] = 1;
  const nerve = 1 + 0.8 * a.fear + 0.4 * (1 - a.rat.personality.calm);
  a.rt.mood.arousal = 0.8;
  const note = (p: Vector3): void => {
    const n = trail.length;
    if (n < 2 || len(trail[n - 2]! - p.x, trail[n - 1]! - p.z) > 0.03) trail.push(Math.round(p.x * 1000) / 1000, Math.round(p.z * 1000) / 1000);
  };
  yield* a.pose('sniff', a.maze.runs ? r.range(0.4, 1.2) : r.range(1.5, 3), { power: 1 });
  a.set('walk', { power: 0.4 });
  note(a.body.pos);
  while (c !== map.goal) {
    const gx =
        hub.scents.gradient('maze', SMELL.food, a.body.pos.x, a.body.pos.z, dir) * hub.scents.smell('maze', SMELL.food, a.body.pos.x, a.body.pos.z),
      sure = L.sure(c),
      ex = gi - (c % N),
      ez = gj - Math.floor(c / N),
      away = Math.max(1, len(ex, ez)),
      // The food smells along the open ways, faintly; the longer it searches, the better it reads that.
      drift = 0.1 + 1.1 * ramp(hub.clock - from, 10, 50),
      pull = (k: number): number =>
        Math.max(0, DX[k]! * dir.x + DZ[k]! * dir.z) * gx +
        (inSight(map, c, k) ? 1.5 : 0) +
        (bearing * (DX[k]! * ex + DZ[k]! * ez)) / away +
        (map.open[c * 4 + k] && map.far[step(c, k)]! < map.far[c]! ? drift : 0),
      d = L.choose(c, map.open, came, pull, nerve, r);
    let ways = 0;
    for (let k = 0; k < 4; k++) ways += map.open[c * 4 + k]!;
    // At a fork it does not know: stop, look into the arms (vicarious trial and error), rear, sniff.
    if (came >= 0 && ways > 2 && r.chance(0.3 * (1 - sure)) && a.mover.busy) {
      yield () => a.mover.rest < 0.03 || !a.mover.busy;
      a.mover.stop();
      if (r.chance(0.55)) {
        centre(step(c, (d + 1 + r.int(0, 1)) % 4), at);
        at.y += 0.02;
        a.gaze(at, 1);
        yield* a.pose('sniff', r.range(0.5, 1.5), { power: 1 });
      } else yield* a.pose('rearUp', r.range(0.9, 1.9), { power: 0.6 });
    }
    if (d !== came && came >= 0 && d === (came + 2) % 4) {
      yield () => !a.mover.busy || a.mover.rest < 0.02;
      yield* a.pose('sniff', r.range(0.3, 0.9), { power: 0.9 });
    }
    const n = step(c, d);
    if (trod[n]) {
      if (!astray) so.errors++;
      astray = true;
    } else {
      trod[n] = 1;
      astray = false;
    }
    // (Counted along the middle of the lanes, as the shortest way is: corners are cut.)
    so.length += MAZE.cell;
    centre(n, at);
    // The last few steps bring its mouth to the bowl, not its belly.
    if (n === map.goal) at.addScaledVector(p.set(DX[d]!, 0, DZ[d]!), -LIPS * a.size);
    a.mover.append(at, 'wood');
    a.setPace('walk', lerp(1.6, 2.6, sure) * r.range(0.9, 1.12));
    c = n;
    came = d;
    // Decide about the next cell a little before reaching this one, so that it never stops without a reason.
    yield () => {
      note(a.body.pos);
      const id = a.mover.busy ? 'walk' : 'sniff';
      if (a.act.id !== id) a.set(id, { power: clamp(a.mover.pace) });
      return a.mover.rest < 0.05 || !a.mover.busy;
    };
  }
  yield () => {
    note(a.body.pos);
    return !a.mover.busy;
  };
  const seconds = Math.round((hub.clock - from) * 10) / 10,
    value = appetite(a),
    short = map.far[map.start]! * MAZE.cell,
    length = Math.round(so.length * 100) / 100,
    bio = Math.round(hub.state.time.bio);
  L.replay(value);
  if (a.maze.runs === 1) a.maze.first = length;
  a.maze.best = a.maze.best ? Math.min(a.maze.best, length) : length;
  a.maze.skill = lerp(a.maze.skill, clamp(short / Math.max(length, 0.01)), a.maze.runs < 2 ? 0.4 : 0.35);
  // The first run is luck; it takes a few good ones to call it knowing the way.
  a.rat.skills.maze = {
    level: Math.round(clamp((a.maze.skill - 0.2) / 0.75) * Math.min(1, a.maze.runs / 6) * 1000) / 1000,
    trials: a.maze.runs,
    lastBio: bio,
  };
  onDone(
    { ratId: a.id, bio, seconds, length, errors: so.errors, path: thin(trail) },
    { no: a.maze.runs, first: a.maze.first, best: a.maze.best, shortest: Math.round(short * 100) / 100 },
  );
  centre(map.goal, at).y += 0.009;
  yield* a.turn(at, 5);
  try {
    yield* mouth(
      a,
      at,
      null,
      () => {
        hub.world.prize = false;
        paid(a, value);
        a.take('treat', TREAT);
        return 'treat';
      },
      'treat',
    );
    yield* munch(a, 5);
  } finally {
    a.letGo();
  }
  yield* a.pose('groomFace', r.range(2, 4), { power: 0.5 });
  yield* fidget(a);
}
/** At most 240 points, evenly picked. */
function thin(p: number[]): number[] {
  const n = p.length / 2,
    k = Math.ceil(n / 240);
  if (k <= 1) return p;
  const out: number[] = [];
  for (let i = 0; i < n; i += k) out.push(p[i * 2]!, p[i * 2 + 1]!);
  out.push(p[p.length - 2]!, p[p.length - 1]!);
  return out;
}
