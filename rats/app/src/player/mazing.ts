/** The maze from above: draw walls from peg to peg, send somebody in, and look at the ways they took. Nobody is left on the board afterwards. */
import { BoxGeometry, Color, Mesh, MeshBasicMaterial, Raycaster, Vector2 } from 'three';
import type { MazeRun, RatId } from '../core/types';
import { DETAIL_LAYER } from '../render/quality';
import { MAZE, MAZE_X0, MAZE_Z0 } from '../world/kinds';
import { nameOf, say, type Ctx } from './ctx';
import { Ease } from './ease';
import { fitBoard, freeSpace } from './mazeframe';
import { gapAt, gapPose, samePlace, setWall, wallAt, WallPen, type Gap } from './pegs';
import type { View } from './rig';

/** Everything of the interface that may lie over the board. */
const OVER = '.timebar .bar, .hint, .prompts button, .tools, .mazecard, .ratpanel, .ratstrip',
  LOOK_EVERY = 0.3,
  /** Seconds a rat may stay on the board after a run before somebody should carry it home. */ LINGER = 50;
const RAISE = new Color(0.55, 0.86, 0.6),
  FOLD = new Color(0.98, 0.5, 0.4);

export class Mazing {
  private runs: readonly MazeRun[] | null = null;
  private who: RatId | null = null;
  private readonly pen: WallPen;
  /** Shows the gap a press would change. */
  private readonly glow: Mesh<BoxGeometry, MeshBasicMaterial>;
  private readonly ray = new Raycaster();
  private readonly ndc = new Vector2();
  private under: Gap | null = null;
  private stands = false;
  private short = false;
  private idle = 0;
  private px = 9;
  private py = 9;
  private sinceSeen = 0;
  private sinceLook = 9;
  private fresh = true;
  private aspect = 0;
  private readonly want = { x: 0, y: 0, z: 0, fov: 0 };
  private readonly now = { x: new Ease(0), y: new Ease(0), z: new Ease(0), fov: new Ease(0) };

  constructor(
    private readonly c: Ctx,
    /** Does something behind closed eyes: so every rat is carried onto the board, across it and off again. */
    private readonly unseen: (what: () => void) => void,
  ) {
    this.pen = new WallPen(
      g => !!wallAt(c.state, g),
      (g, up) => this.wall(g, up),
    );
    this.glow = new Mesh(
      new BoxGeometry(MAZE.cell - 0.016, MAZE.wallH, 0.013),
      new MeshBasicMaterial({ transparent: true, opacity: 0.34, depthWrite: false }),
    );
    this.glow.name = 'maze gap';
    this.glow.visible = false;
    this.glow.renderOrder = 7;
    this.glow.layers.set(DETAIL_LAYER);
    c.stage.scene.add(this.glow);
  }
  dispose(): void {
    this.glow.removeFromParent();
    this.glow.geometry.dispose();
    this.glow.material.dispose();
  }

  enter(): void {
    this.fresh = true;
    this.short = false;
    this.idle = 0;
    this.who = null;
    this.board(true);
  }
  /** The world draws the board when it next looks at the state. */
  private board(on: boolean): void {
    this.c.world.showMaze(on);
    this.c.world.sync(this.c.state);
  }
  leave(): void {
    this.empty();
    this.pen.cancel();
    this.glow.visible = false;
    this.board(false);
    this.showRuns(null);
  }

  // ─────────────────────────────── rats
  /** Whether anybody is on the board. */
  get occupied(): boolean {
    const { rats } = this.c.state;
    for (const id in rats) if (rats[id]!.where === 'maze') return true;
    return false;
  }
  /** Everyone goes back to the cage at once, as they came: carried gently, and nobody thinks the worse of you. For when nobody is looking. */
  empty(): boolean {
    if (!this.occupied) return false;
    this.c.minds().stopMaze(this.c.state);
    return true;
  }
  /** Whoever sits on the board is carried home, and then comes `what`. */
  private carryBack(what?: () => void): void {
    const { c } = this,
      { rats } = c.state;
    this.idle = 0;
    this.unseen(() => {
      let id: RatId | null = null;
      for (const k in rats) if (rats[k]!.where === 'maze') id = k;
      if (id && this.empty()) c.ui().toast(`${nameOf(c, id)} is back in the cage.`, 'info');
      what?.();
    });
  }
  /** Those who may run: they live in the cage, or are here already. */
  private able(id: RatId): boolean {
    const w = this.c.state.rats[id]?.where;
    return w === 'cage' || w === 'maze';
  }
  /** The one picked here, else the selected rat, else the one that ran last, else the first that lives in the cage. */
  runner(): RatId | null {
    const { c } = this,
      { rats, maze } = c.state,
      last = maze.runs[maze.runs.length - 1]?.ratId;
    for (const id of [this.who, c.selected, last]) if (id && this.able(id)) return id;
    for (const id in rats) if (this.able(id)) return id;
    return null;
  }
  /** The one after that, null when there is nobody else. */
  other(): RatId | null {
    const all = Object.keys(this.c.state.rats).filter(id => this.able(id)),
      at = this.runner();
    return all.length > 1 && at ? all[(all.indexOf(at) + 1) % all.length]! : null;
  }
  choose(id: RatId): void {
    this.who = id;
  }

  start(id: RatId): void {
    const { c } = this;
    c.wake();
    if (c.minds().mayRun(id, c.state)) {
      this.pen.cancel();
      this.unseen(() => this.begin(id));
    } else this.unwilling(id);
  }
  private unwilling(id: RatId): void {
    const { c } = this,
      name = nameOf(c, id);
    say(
      c,
      c.state.items.some(i => i.kind === 'mazeWall')
        ? `${name} is not up for the maze just now, or there is no way through it.`
        : `${name} is not up for the maze just now.`,
    );
  }
  /** Sets it down at the start, with a treat in the bowl at the end. For when nobody is looking. */
  begin(id: RatId): void {
    const { c } = this,
      { rats } = c.state;
    // One at a time: whoever ran before goes home first.
    for (const k in rats)
      if (k !== id && rats[k]!.where === 'maze') {
        this.empty();
        break;
      }
    this.idle = 0;
    this.showRuns(null);
    // (It may have been frightened in this very moment.)
    if (!c.minds().startMaze(id, c.state)) this.unwilling(id);
  }
  stop(): void {
    this.unseen(() => void this.empty());
  }

  // ─────────────────────────────── the ways they took
  get showing(): readonly MazeRun[] | null {
    return this.runs;
  }
  showRuns(runs: readonly MazeRun[] | null): void {
    this.runs = runs?.length ? runs : null;
    this.c.world.showRuns(this.runs);
  }

  // ─────────────────────────────── walls
  private at(): { u: number; w: number } {
    const { input, stage } = this.c,
      r = this.ray.ray;
    this.ray.setFromCamera(this.ndc.set(input.px, input.py), stage.camera);
    const t = (MAZE.y - r.origin.y) / r.direction.y;
    SPOT.u = (r.origin.x + r.direction.x * t - MAZE_X0) / MAZE.cell;
    SPOT.w = (r.origin.z + r.direction.z * t - MAZE_Z0) / MAZE.cell;
    return SPOT;
  }
  press(): void {
    const { c } = this,
      { u, w } = this.at();
    if (c.minds().mazeRat) {
      if (gapAt(u, w)) c.ui().toast('Wait until the run is over, then change the walls.');
      return;
    }
    this.short = false;
    if (!this.occupied) this.pen.begin(u, w);
    // Whoever still sits at the goal does not want a wall on the tail.
    else if (gapAt(u, w))
      this.carryBack(() => {
        this.pen.begin(u, w);
        this.pen.end();
      });
  }
  lift(): void {
    this.pen.end();
  }
  private wall(g: Gap, up: boolean): boolean {
    const { c } = this,
      { x, z } = gapPose(g);
    if (up && !((c.state.economy.stock.mazeWall ?? 0) >= 1)) {
      if (!this.short) c.ui().toast('No walls left. Take one down, or get more in the shop on the laptop.');
      this.short = true;
      return false;
    }
    if (!say(c, setWall(c.state, c.commands, g, up))) return false;
    this.showRuns(null);
    c.bus.emit('sound', { id: 'land', pos: [x, MAZE.y, z], gain: 0.35, pitch: up ? 1.3 : 1.05, surface: 'wood' });
    return true;
  }

  // ─────────────────────────────── every frame
  update(dt: number): void {
    const { c, pen, glow } = this,
      { input } = c,
      running = c.minds().mazeRat !== null;
    if (pen.drawing) {
      const { u, w } = this.at();
      pen.move(u, w);
    }
    if (input.px !== this.px || input.py !== this.py || (this.sinceSeen += dt) > 0.1) {
      this.px = input.px;
      this.py = input.py;
      this.sinceSeen = 0;
      const { u, w } = this.at(),
        g = !running && !input.away && (!input.touch || input.pressed) ? gapAt(u, w) : null;
      if (!samePlace(g, this.under)) this.under = g;
      this.stands = !!g && !!wallAt(c.state, g);
    }
    glow.visible = !!this.under;
    if (this.under) {
      const p = gapPose(this.under),
        fold = pen.drawing ? !pen.up : this.stands;
      glow.position.set(p.x, MAZE.y + MAZE.wallH / 2 + 0.002, p.z);
      glow.rotation.y = p.yaw;
      glow.scale.set(1, 1.04, this.stands ? 1.25 : 1);
      glow.material.color.copy(fold ? FOLD : RAISE);
    }
    // Nobody is forgotten here, however long one looks at the lines.
    if (running || !this.occupied) this.idle = 0;
    else if ((this.idle += dt) > LINGER) this.carryBack();
  }

  /** `v` holds the usual view of the board: the eye moves until the board fits between the buttons, and follows softly when they change. */
  frame(v: View, aspect: number, dt: number): void {
    const { want, now } = this;
    // (The board stays where it is under a finger that draws on it.)
    if (((this.sinceLook += dt) > LOOK_EVERY && !this.pen.drawing) || this.fresh || aspect !== this.aspect) {
      this.sinceLook = 0;
      this.aspect = aspect;
      const el = this.c.stage.renderer.domElement;
      fitBoard(v, aspect, freeSpace(el.clientWidth, el.clientHeight, covering(), GAP));
      for (const a of AXES) {
        want[a] = v[a];
        if (this.fresh) now[a].set(v[a]);
      }
      this.fresh = false;
    }
    for (const a of AXES) v[a] = now[a].to(want[a], GLIDE, dt);
  }
}
const SPOT = { u: 0, w: 0 },
  GAP = 14,
  /** Seconds the eye takes to a better place over the board. */ GLIDE = 1.6,
  AXES = ['x', 'y', 'z', 'fov'] as const;
function covering(): DOMRect[] {
  const by = new Map<string, DOMRect>();
  for (const el of document.querySelectorAll(OVER)) {
    const r = el.getBoundingClientRect(),
      row = el.closest('.prompts');
    if (!r.width) continue;
    if (!row) {
      by.set(`${by.size}`, r);
      continue;
    }
    // The buttons count as one block; the row they stand in is wider than they are.
    const o = by.get('prompts');
    by.set(
      'prompts',
      o
        ? new DOMRect(
            Math.min(o.left, r.left),
            Math.min(o.top, r.top),
            Math.max(o.right, r.right) - Math.min(o.left, r.left),
            Math.max(o.bottom, r.bottom) - Math.min(o.top, r.top),
          )
        : r,
    );
  }
  return [...by.values()];
}
