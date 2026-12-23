/**
 * The pegs of the maze board: the gaps between them that a wall can fill, and the walls a finger draws by going from peg to peg.
 * The board in the room and its plan on the laptop both work with this, in cells from the corner of the board.
 */
import type { Commands, GameState, MazeRun, PlacedItem } from '../core/types';
import { MAZE, MAZE_X0, MAZE_Z0 } from '../world/kinds';

const N = MAZE.n;
/** Inner gaps only: `v` stands on the line after column i, in row j; the others lie on the line after row j, in column i. */
export interface Gap {
  v: boolean;
  i: number;
  j: number;
}
export const gapKey = (g: Gap): string => `${g.v ? 'v' : 'h'}${g.i},${g.j}`;
export const samePlace = (a: Gap | null, b: Gap | null): boolean =>
  a === b || (!!a && !!b && a.v === b.v && a.i === b.i && a.j === b.j);

export const gapPose = (g: Gap): { x: number; z: number; yaw: number } =>
  g.v
    ? { x: MAZE_X0 + (g.i + 1) * MAZE.cell, z: MAZE_Z0 + (g.j + 0.5) * MAZE.cell, yaw: Math.PI / 2 }
    : { x: MAZE_X0 + (g.i + 0.5) * MAZE.cell, z: MAZE_Z0 + (g.j + 1) * MAZE.cell, yaw: 0 };

export function gapOf(it: PlacedItem): Gap {
  const u = (it.x - MAZE_X0) / MAZE.cell,
    w = (it.z - MAZE_Z0) / MAZE.cell;
  return Math.abs(Math.sin(it.yaw)) > 0.7
    ? { v: true, i: Math.round(u) - 1, j: Math.floor(w) }
    : { v: false, i: Math.floor(u), j: Math.round(w) - 1 };
}

/** The gap next to a point, or null off the board, on its rim, or in the middle of a cell (farther than `reach` from any line). */
export function gapAt(u: number, w: number, reach = 0.36): Gap | null {
  if (u < 0 || w < 0 || u >= N || w >= N) return null;
  const ru = Math.round(u),
    rw = Math.round(w),
    du = ru >= 1 && ru < N ? Math.abs(u - ru) : 9,
    dw = rw >= 1 && rw < N ? Math.abs(w - rw) : 9;
  if (Math.min(du, dw) > reach) return null;
  return du < dw ? { v: true, i: ru - 1, j: Math.floor(w) } : { v: false, i: Math.floor(u), j: rw - 1 };
}

export const wallAt = (s: GameState, g: Gap): PlacedItem | undefined =>
  s.items.find(it => it.kind === 'mazeWall' && it.zone === 'maze' && samePlace(gapOf(it), g));

const BUILT = 'maze:built';
/** Raise a wall or fold it away. Runs before this moment were run in another maze. Null when done, else why not. */
export function setWall(s: GameState, commands: Commands, g: Gap, up: boolean): string | null {
  const there = wallAt(s, g);
  if (up === !!there) return null;
  const p = gapPose(g),
    why = there ? commands.store(there.id) : commands.place('mazeWall', 'maze', p.x, MAZE.y, p.z, p.yaw);
  if (!why) s.marks[BUILT] = s.time.bio;
  return why;
}
/** The start or the goal was moved: that makes another maze of it as well. */
export const rebuilt = (s: GameState): void => {
  s.marks[BUILT] = s.time.bio;
};
/** The runs through the maze as it stands now, oldest first. */
export const runsHere = (s: GameState, ratId?: string): MazeRun[] =>
  s.maze.runs.filter(r => r.bio >= (s.marks[BUILT] ?? -Infinity) && (!ratId || r.ratId === ratId));

/** How far past the half of a cell the finger must go before a line turns a corner. */
const TURN = 0.72;
/**
 * Walls drawn in one go: from the peg nearest the press to every peg the finger comes past. A press on a wall that stands folds walls
 * away instead. Without any movement it is a tap, and changes the one gap under it.
 */
export class WallPen {
  /** Raising (true) or folding away. */
  up = true;
  private on = false;
  private u = 0;
  private w = 0;
  private first: Gap | null = null;
  private along: 'u' | 'w' | null = null;
  private drawn = 0;
  private far = 0;
  private u0 = 0;
  private w0 = 0;

  constructor(
    private readonly stands: (g: Gap) => boolean,
    /** Does it; false ends the stroke. */ private readonly put: (g: Gap, up: boolean) => boolean,
  ) {}
  get drawing(): boolean {
    return this.on;
  }

  begin(u: number, w: number): void {
    this.on = u > -0.5 && w > -0.5 && u < N + 0.5 && w < N + 0.5;
    this.u0 = u;
    this.w0 = w;
    this.u = peg(u);
    this.w = peg(w);
    this.first = gapAt(u, w);
    this.up = !(this.first && this.stands(this.first));
    this.along = null;
    this.drawn = this.far = 0;
  }
  move(u: number, w: number): void {
    this.far = Math.max(this.far, Math.hypot(u - this.u0, w - this.w0));
    for (let k = 0; this.on && k < 2 * N; k++) {
      const du = clampTo(u) - this.u,
        dw = clampTo(w) - this.w,
        // A line goes on more easily than it turns, so a slightly crooked stroke still makes a straight wall.
        a = Math.abs(du) - (this.along === 'w' ? TURN : 0.5),
        b = Math.abs(dw) - (this.along === 'u' ? TURN : 0.5);
      if (a <= 0 && b <= 0) return;
      if (a >= b) this.step('u', Math.sign(du));
      else this.step('w', Math.sign(dw));
    }
  }
  /** The finger is lifted. */
  end(): void {
    if (this.on && this.first && !this.drawn && this.far < 0.5) this.fill(this.first);
    this.on = false;
  }
  cancel(): void {
    this.on = false;
  }

  private step(way: 'u' | 'w', d: number): void {
    const { u, w } = this,
      across = way === 'u',
      // The press was in the middle of a gap on this very line: that one belongs to the stroke as well.
      f = this.along === null ? this.first : null;
    if (f && f.v !== across && (across ? f.j + 1 === w : f.i + 1 === u)) this.fill(f);
    if (!this.on) return;
    this.along = way;
    if (across) {
      this.u += d;
      if (w >= 1 && w < N) this.fill({ v: false, i: Math.min(u, this.u), j: w - 1 });
    } else {
      this.w += d;
      if (u >= 1 && u < N) this.fill({ v: true, i: u - 1, j: Math.min(w, this.w) });
    }
  }
  private fill(g: Gap): void {
    if (this.stands(g) === this.up) return;
    this.drawn++;
    if (!this.put(g, this.up)) this.on = false;
  }
}
const clampTo = (x: number): number => Math.max(0, Math.min(N, x)),
  peg = (x: number): number => Math.round(clampTo(x));
