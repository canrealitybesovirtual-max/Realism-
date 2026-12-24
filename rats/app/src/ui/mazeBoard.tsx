/**
 * The maze board from above: draw walls along the lines, tap one to take it away, move the start and goal, and see a run's real path.
 * It lies the way one sees it from the foot of the bed: the start at the lower right.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { GameState, MazeRun, PlacedItem } from '../core/types';
import { gapAt, gapKey, gapOf, gapPose, rebuilt, setWall, WallPen, type Gap } from '../player/pegs';
import { catalogEntry } from '../sim/catalog';
import { MAZE, MAZE_GOAL, MAZE_START, MAZE_X0, MAZE_Z0 } from '../world/kinds';
import { useApp } from './ctx';
import { LAYOUTS, type Layout } from './layouts';
import { drawnAt, Segmented, useUnit } from './parts';
import { money, plural } from './text';

const N = MAZE.n,
  U = 100,
  SIZE = N * U,
  /** Room round the board in the drawing, so that a line on the rim is whole. */ PAD = 12,
  FULL = SIZE + 2 * PAD;
type Cell = { i: number; j: number };
const cellOf = (it: PlacedItem | undefined, d: Cell): Cell =>
  it ? { i: Math.floor((it.x - MAZE_X0) / MAZE.cell), j: Math.floor((it.z - MAZE_Z0) / MAZE.cell) } : d;
const middle = (c: Cell): { x: number; z: number } => ({ x: MAZE_X0 + (c.i + 0.5) * MAZE.cell, z: MAZE_Z0 + (c.j + 0.5) * MAZE.cell });

export interface MazeInfo {
  walls: Map<string, PlacedItem>;
  start: { i: number; j: number };
  goal: { i: number; j: number };
  startItem: PlacedItem | undefined;
  goalItem: PlacedItem | undefined;
  /** cells on the shortest way, null when walled off */ steps: number | null;
}
export function readMaze(s: GameState): MazeInfo {
  const walls = new Map<string, PlacedItem>();
  let startItem: PlacedItem | undefined, goalItem: PlacedItem | undefined;
  for (const it of s.items) {
    if (it.zone !== 'maze') continue;
    if (it.kind === 'mazeWall') walls.set(gapKey(gapOf(it)), it);
    else if (it.kind === 'mazeStart') startItem = it;
    else if (it.kind === 'mazeGoal') goalItem = it;
  }
  const start = cellOf(startItem, MAZE_START),
    goal = cellOf(goalItem, MAZE_GOAL);
  const dist = new Int16Array(N * N).fill(-1),
    q = [start.j * N + start.i];
  dist[q[0]!] = 0;
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!,
      i = c % N,
      j = (c / N) | 0;
    const step = (ni: number, nj: number, g: Gap) => {
      const k = nj * N + ni;
      if (ni >= 0 && nj >= 0 && ni < N && nj < N && dist[k]! < 0 && !walls.has(gapKey(g))) {
        dist[k] = dist[c]! + 1;
        q.push(k);
      }
    };
    step(i + 1, j, { v: true, i, j });
    step(i - 1, j, { v: true, i: i - 1, j });
    step(i, j + 1, { v: false, i, j });
    step(i, j - 1, { v: false, i, j: j - 1 });
  }
  const d = dist[goal.j * N + goal.i]!;
  return { walls, start, goal, startItem, goalItem, steps: d < 0 ? null : d };
}

/** The plan is turned half round. */
const HALF = `rotate(180 ${SIZE / 2} ${SIZE / 2})`;
const WAIT = 'Wait for the run to finish before changing the maze.';
type Mode = 'walls' | 'start' | 'goal';
const lineOf = (g: Gap): string => (g.v ? `M${(g.i + 1) * U} ${g.j * U}v${U}` : `M${g.i * U} ${(g.j + 1) * U}h${U}`);
const KEYS: Record<string, readonly [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

function Mark({ at, cls, text, size }: { at: Cell; cls: string; text: string; size: number }) {
  const x = (at.i + 0.5) * U,
    y = (at.j + 0.5) * U;
  return (
    <g class={cls}>
      <rect x={x - U / 2 + 10} y={y - U / 2 + 10} width={U - 20} height={U - 20} rx={14} />
      <text x={x} y={y} text-anchor="middle" dominant-baseline="central" style={{ fontSize: `${size}px` }} transform={`rotate(180 ${x} ${y})`}>
        {text}
      </text>
    </g>
  );
}

export function MazeBoard({ run, locked }: { run: MazeRun | null; locked: boolean }) {
  const app = useApp(),
    s = app.getState(),
    m = readMaze(s),
    svg = useRef<SVGSVGElement>(null),
    tap = app.touch ? 'Tap' : 'Click',
    size = Math.max(26, 12.5 * useUnit(svg, FULL, FULL));
  const [mode, setMode] = useState<Mode>('walls'),
    [at, setAt] = useState<Gap | null>(null);
  const left = s.economy.stock['mazeWall'] ?? 0;
  const trail = useMemo(() => {
    if (!run) return '';
    let d = '';
    for (let k = 0; k + 1 < run.path.length; k += 2) {
      const x = ((run.path[k]! - MAZE_X0) / MAZE.cell) * U,
        y = ((run.path[k + 1]! - MAZE_Z0) / MAZE.cell) * U;
      d += `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  }, [run]);
  const free = (): boolean => {
    if (locked) app.toast(WAIT);
    return !locked;
  };
  // One pen for as long as the plan is open; it asks the state, never a picture of it that may be old.
  const pen = useMemo(
    () =>
      new WallPen(
        g => app.getState().items.some(it => it.kind === 'mazeWall' && it.zone === 'maze' && gapKey(gapOf(it)) === gapKey(g)),
        (g, up) => app.run(setWall(app.getState(), app.commands, g, up)),
      ),
    [],
  );
  useEffect(() => () => pen.cancel(), []);
  const setCell = (which: 'start' | 'goal', c: Cell): boolean => {
    const other = which === 'start' ? m.goal : m.start,
      it = which === 'start' ? m.startItem : m.goalItem,
      { x, z } = middle(c);
    if (other.i === c.i && other.j === c.j) {
      app.toast('The start and the goal need different places.');
      return false;
    }
    const done = app.run(
      it ? app.commands.move(it.id, x, MAZE.y, z, 0) : app.commands.place(which === 'start' ? 'mazeStart' : 'mazeGoal', 'maze', x, MAZE.y, z, 0),
    );
    if (done) rebuilt(s);
    return done;
  };
  /** In cells from the start corner. The plan is turned half round, so both ways run backwards. */
  const find = (e: PointerEvent): { u: number; w: number } => {
    const [x, y] = drawnAt(svg.current!, FULL, FULL, e);
    return { u: N + (PAD - x) / U, w: N + (PAD - y) / U };
  };
  const down = (e: PointerEvent) => {
    if (!free() || e.button > 0) return;
    const { u, w } = find(e);
    if (mode === 'walls') {
      svg.current!.setPointerCapture(e.pointerId);
      pen.begin(u, w);
      setAt(null);
    } else if (u >= 0 && w >= 0 && u < N && w < N) setCell(mode, { i: Math.floor(u), j: Math.floor(w) });
  };
  const move = (e: PointerEvent) => {
    if (mode !== 'walls') return;
    const { u, w } = find(e);
    if (pen.drawing) pen.move(u, w);
    else if (e.pointerType === 'mouse') setAt(gapAt(u, w));
  };
  /** One tab stop; arrows walk from line to line, R swaps between standing and lying, Enter builds. */
  const key = (e: KeyboardEvent) => {
    const c = at ?? { v: true, i: 0, j: 0 },
      within = (g: Gap): Gap => ({
        v: g.v,
        i: Math.max(0, Math.min(g.v ? N - 2 : N - 1, g.i)),
        j: Math.max(0, Math.min(g.v ? N - 1 : N - 2, g.j)),
      });
    const d = KEYS[e.key];
    if (d) setAt(within({ v: c.v, i: c.i + d[0], j: c.j + d[1] }));
    else if (e.key === 'r' || e.key === 'R') setAt(within({ ...c, v: !c.v }));
    else if (e.key === 'Enter' || e.key === ' ') {
      if (!free()) return;
      if (mode === 'walls') app.run(setWall(s, app.commands, c, !m.walls.has(gapKey(c))));
      else setCell(mode, c);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div class="maze">
      <div class="planbar">
        <Segmented
          label="What to change"
          value={mode}
          onChange={setMode}
          options={[
            { v: 'walls', text: 'Walls' },
            { v: 'start', text: 'Start' },
            { v: 'goal', text: 'Goal' },
          ]}
        />
        <p class={m.steps === null ? 'warn' : 'quiet'}>
          {m.steps === null ? 'There is no way through yet.' : `Shortest way: ${(m.steps * MAZE.cell).toFixed(1)} m.`}{' '}
          {plural(left, 'wall')} left.
        </p>
      </div>
      <svg
        ref={svg}
        viewBox={`${-PAD} ${-PAD} ${FULL} ${FULL}`}
        tabindex={0}
        role="application"
        aria-label="Maze board. Arrow keys choose a line, R turns it, Enter raises or folds the wall."
        onPointerDown={down}
        onPointerMove={move}
        onPointerLeave={() => setAt(null)}
        onPointerUp={() => pen.end()}
        onPointerCancel={() => pen.cancel()}
        onKeyDown={key}
        onBlur={() => setAt(null)}
      >
        <g transform={HALF}>
          <rect class="board" x={0} y={0} width={SIZE} height={SIZE} rx={10} />
          {Array.from({ length: N - 1 }, (_, k) => (
            <path key={k} class="cellline" d={`M${(k + 1) * U} 0V${SIZE}M0 ${(k + 1) * U}H${SIZE}`} />
          ))}
          {trail && <path class="trail" d={trail} />}
          <Mark at={m.start} cls="mstart" text="Start" size={size} />
          <Mark at={m.goal} cls="mgoal" text="Goal" size={size} />
          {[...m.walls.values()].map(it => (
            <path key={it.id} class="wall" d={lineOf(gapOf(it))} />
          ))}
          {at && mode === 'walls' && <path class={`wall ghost ${m.walls.has(gapKey(at)) ? 'off' : ''}`} d={lineOf(at)} />}
          <rect class="rim" x={0} y={0} width={SIZE} height={SIZE} rx={10} />
        </g>
      </svg>
      <p class="quiet">
        {mode === 'walls'
          ? `Drag along the lines to raise walls. ${tap} a wall to take it down again.`
          : `${tap} the cell where the ${mode === 'start' ? 'run begins' : 'food waits'}.`}
      </p>
    </div>
  );
}

/** Mazes that put themselves up. */
export function ReadyMade({ locked }: { locked: boolean }) {
  const app = useApp(),
    s = app.getState(),
    m = readMaze(s),
    left = s.economy.stock['mazeWall'] ?? 0;
  /** Folds what stands and raises the ready-made maze, between the two corners. */
  const build = (l: Layout): void => {
    for (const it of m.walls.values()) app.commands.store(it.id);
    for (const [it, c] of [
      [m.startItem, MAZE_START],
      [m.goalItem, MAZE_GOAL],
    ] as const) {
      const { x, z } = middle(c);
      if (it) app.commands.move(it.id, x, MAZE.y, z, 0);
    }
    for (const g of l.gaps) {
      const p = gapPose(g);
      if (!app.run(app.commands.place('mazeWall', 'maze', p.x, MAZE.y, p.z, p.yaw))) break;
    }
    rebuilt(s);
  };
  const pick = (l: Layout): void => {
    if (locked) {
      app.toast(WAIT);
      return;
    }
    const have = left + m.walls.size,
      short = l.gaps.length - have,
      pack = catalogEntry('maze-walls')!,
      packs = Math.ceil(short / pack.gives['mazeWall']!);
    if (short <= 0) {
      build(l);
      return;
    }
    app.ask({
      title: `${l.name} needs ${l.gaps.length} walls`,
      body:
        `${plural(packs * pack.gives['mazeWall']!, 'more wall')} would cost ${money(packs * pack.price)}. ` +
        `You have ${plural(have, 'wall')} and ${money(s.economy.money)}.`,
      yes: 'Buy them and build',
      no: 'Keep my maze',
      onYes: () => {
        if (app.run(app.commands.buy(pack.sku, packs))) build(l);
      },
    });
  };

  return (
    <div class="layouts" role="group" aria-label="Ready-made mazes">
      {LAYOUTS.map(l => (
        <button key={l.id} onClick={() => pick(l)}>
          <svg viewBox={`-30 -30 ${SIZE + 60} ${SIZE + 60}`} aria-hidden="true">
            <g transform={HALF}>
              <path d={`M0 0H${SIZE}V${SIZE}H0Z${l.gaps.map(lineOf).join('')}`} />
            </g>
          </svg>
          <span>
            <b>{l.name}</b>
            <small>
              {l.about}, {l.gaps.length} walls
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}
