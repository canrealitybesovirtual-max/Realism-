/** The maze from above: tap between two squares to raise or take away a wall, send somebody in, and look at the ways they took. */
import type { PlacedItem, RatId } from '../core/types';
import { MAZE, MAZE_X0, MAZE_Z0 } from '../world/kinds';
import { nameOf, say, type Ctx } from './ctx';

export class Mazing {
  private runs = false;
  constructor(private readonly c: Ctx) {}
  enter(): void {
    this.board(true);
  }
  /** The world draws the board when it next looks at the state. */
  private board(on: boolean): void {
    this.c.world.showMaze(on);
    this.c.world.sync(this.c.state);
  }
  leave(): void {
    if (this.c.minds().mazeRat) this.c.minds().stopMaze(this.c.state);
    this.board(false);
    this.c.world.showRuns(null);
    this.runs = false;
  }

  /** The chosen rat, else the one that ran last, else the first that will go. */
  runner(): RatId | null {
    const { c } = this,
      { rats, maze } = c.state;
    if (c.selected && rats[c.selected]) return c.selected;
    const last = maze.runs[maze.runs.length - 1]?.ratId;
    if (last && rats[last]) return last;
    for (const id in rats) if (rats[id]!.where === 'cage') return id;
    return null;
  }
  start(id: RatId): void {
    const { c } = this;
    c.wake();
    if (c.minds().startMaze(id, c.state)) return;
    const walls = c.state.items.some(i => i.kind === 'mazeWall');
    say(
      c,
      walls
        ? `${nameOf(c, id)} is not up for the maze just now, or there is no way through it.`
        : `${nameOf(c, id)} is not up for the maze just now.`,
    );
  }
  stop(): void {
    this.c.minds().stopMaze(this.c.state);
  }
  get showing(): boolean {
    return this.runs;
  }
  toggleRuns(): void {
    this.runs = !this.runs;
    this.c.world.showRuns(this.runs ? this.c.state.maze.runs : null);
  }

  /** A tap on the board: the nearest place for a wall between two squares. */
  tap(x: number, z: number): void {
    const { c } = this,
      u = (x - MAZE_X0) / MAZE.cell,
      w = (z - MAZE_Z0) / MAZE.cell,
      n = MAZE.n;
    if (u < 0 || w < 0 || u > n || w > n) return;
    const du = Math.abs(u - Math.round(u)),
      dw = Math.abs(w - Math.round(w)),
      across = du < dw,
      i = across ? Math.round(u) : Math.floor(u),
      j = across ? Math.floor(w) : Math.round(w);
    if (across ? i < 1 || i > n - 1 : j < 1 || j > n - 1) return;
    if (c.minds().mazeRat) {
      c.ui().toast('Wait until the run is over, then change the walls.');
      return;
    }
    const px = MAZE_X0 + (across ? i : i + 0.5) * MAZE.cell,
      pz = MAZE_Z0 + (across ? j + 0.5 : j) * MAZE.cell,
      there = c.state.items.find((k: PlacedItem) => k.kind === 'mazeWall' && Math.hypot(k.x - px, k.z - pz) < MAZE.cell * 0.3);
    if (say(c, there ? c.commands.store(there.id) : c.commands.place('mazeWall', 'maze', px, MAZE.y, pz, across ? Math.PI / 2 : 0)))
      c.bus.emit('sound', { id: 'land', pos: [px, MAZE.y, pz], gain: 0.35, pitch: 1.3, surface: 'wood' });
  }
}
