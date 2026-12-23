/** The maze board from above: tap a line to raise or fold a wall, move the start and goal, and see a run's real path. */
import { useMemo, useRef, useState } from 'preact/hooks';
import type { GameState, MazeRun, PlacedItem } from '../core/types';
import { MAZE, MAZE_GOAL, MAZE_START, MAZE_X0, MAZE_Z0 } from '../world/kinds';
import { useApp } from './ctx';
import { Segmented } from './parts';
import { plural } from './text';

const N = MAZE.n,
  U = 100,
  SIZE = N * U;
/** Inner grid lines only: `v` stands on the line right of column i, `h` on the line below row j. */
type Edge = { v: boolean; i: number; j: number };
const keyOf = (e: Edge) => `${e.v ? 'v' : 'h'}${e.i},${e.j}`;
const edgePose = (e: Edge) =>
  e.v
    ? { x: MAZE_X0 + (e.i + 1) * MAZE.cell, z: MAZE_Z0 + (e.j + 0.5) * MAZE.cell, yaw: Math.PI / 2 }
    : { x: MAZE_X0 + (e.i + 0.5) * MAZE.cell, z: MAZE_Z0 + (e.j + 1) * MAZE.cell, yaw: 0 };
function edgeOf(it: PlacedItem): Edge {
  const u = (it.x - MAZE_X0) / MAZE.cell,
    w = (it.z - MAZE_Z0) / MAZE.cell;
  return Math.abs(Math.sin(it.yaw)) > 0.7
    ? { v: true, i: Math.round(u) - 1, j: Math.floor(w) }
    : { v: false, i: Math.floor(u), j: Math.round(w) - 1 };
}
const cellOf = (it: PlacedItem | undefined, d: { i: number; j: number }) =>
  it ? { i: Math.floor((it.x - MAZE_X0) / MAZE.cell), j: Math.floor((it.z - MAZE_Z0) / MAZE.cell) } : d;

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
    if (it.kind === 'mazeWall') walls.set(keyOf(edgeOf(it)), it);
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
    const step = (ni: number, nj: number, e: Edge) => {
      const k = nj * N + ni;
      if (ni >= 0 && nj >= 0 && ni < N && nj < N && dist[k]! < 0 && !walls.has(keyOf(e))) {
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

type Mode = 'walls' | 'start' | 'goal';
export function MazeBoard({ run, locked }: { run: MazeRun | null; locked: boolean }) {
  const app = useApp(),
    s = app.getState(),
    m = readMaze(s),
    svg = useRef<SVGSVGElement>(null);
  const [mode, setMode] = useState<Mode>('walls'),
    [at, setAt] = useState<Edge | null>(null);
  const stock = s.economy.stock,
    left = stock['mazeWall'] ?? 0;
  const trail = useMemo(() => {
    if (!run) return '';
    let d = '';
    for (let k = 0; k + 1 < run.path.length; k += 2)
      d += `${k ? 'L' : 'M'}${(((run.path[k]! - MAZE_X0) / MAZE.cell) * U).toFixed(1)} ${(((run.path[k + 1]! - MAZE_Z0) / MAZE.cell) * U).toFixed(1)}`;
    return d;
  }, [run]);

  const toggle = (e: Edge) => {
    if (locked) {
      app.toast('Wait for the run to finish before moving walls.');
      return;
    }
    const there = m.walls.get(keyOf(e));
    if (there) {
      app.run(app.commands.store(there.id));
      return;
    }
    const p = edgePose(e);
    app.run(app.commands.place('mazeWall', 'maze', p.x, MAZE.y, p.z, p.yaw));
  };
  const setCell = (i: number, j: number) => {
    if (locked) {
      app.toast('Wait for the run to finish before moving it.');
      return;
    }
    const other = mode === 'start' ? m.goal : m.start,
      it = mode === 'start' ? m.startItem : m.goalItem,
      x = MAZE_X0 + (i + 0.5) * MAZE.cell,
      z = MAZE_Z0 + (j + 0.5) * MAZE.cell;
    if (other.i === i && other.j === j) {
      app.toast('The start and the goal need different places.');
      return;
    }
    app.run(
      it
        ? app.commands.move(it.id, x, MAZE.y, z, 0)
        : app.commands.place(mode === 'start' ? 'mazeStart' : 'mazeGoal', 'maze', x, MAZE.y, z, 0),
    );
  };
  const find = (e: PointerEvent): { u: number; w: number; edge: Edge | null } => {
    const r = svg.current!.getBoundingClientRect(),
      pad = 12,
      u = (((e.clientX - r.left) / r.width) * (SIZE + 2 * pad) - pad) / U,
      w = (((e.clientY - r.top) / r.height) * (SIZE + 2 * pad) - pad) / U;
    const ru = Math.round(u),
      rw = Math.round(w),
      du = ru >= 1 && ru < N ? Math.abs(u - ru) : 9,
      dw = rw >= 1 && rw < N ? Math.abs(w - rw) : 9;
    const edge =
      Math.min(du, dw) > 0.36 || u < 0 || w < 0 || u >= N || w >= N
        ? null
        : du < dw
          ? { v: true, i: ru - 1, j: Math.floor(w) }
          : { v: false, i: Math.floor(u), j: rw - 1 };
    return { u, w, edge };
  };
  const up = (e: PointerEvent) => {
    const f = find(e);
    if (mode === 'walls') {
      if (f.edge) toggle(f.edge);
    } else if (f.u >= 0 && f.w >= 0 && f.u < N && f.w < N) setCell(Math.floor(f.u), Math.floor(f.w));
  };
  /** One tab stop; arrows walk from line to line, R swaps between standing and lying, Enter builds. */
  const key = (e: KeyboardEvent) => {
    const c = at ?? { v: true, i: 0, j: 0 },
      clampE = (n: Edge): Edge => ({
        v: n.v,
        i: Math.max(0, Math.min(n.v ? N - 2 : N - 1, n.i)),
        j: Math.max(0, Math.min(n.v ? N - 1 : N - 2, n.j)),
      });
    const mv: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] },
      d = mv[e.key];
    if (d) setAt(clampE({ v: c.v, i: c.i + d[0], j: c.j + d[1] }));
    else if (e.key === 'r' || e.key === 'R') setAt(clampE({ ...c, v: !c.v }));
    else if (e.key === 'Enter' || e.key === ' ') {
      if (mode === 'walls') toggle(c);
      else setCell(c.i, c.j);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const line = (e: Edge) => (e.v ? `M${(e.i + 1) * U} ${e.j * U}v${U}` : `M${e.i * U} ${(e.j + 1) * U}h${U}`);
  const mark = (c: { i: number; j: number }, cls: string, text: string) => (
    <g class={cls}>
      <rect x={c.i * U + 10} y={c.j * U + 10} width={U - 20} height={U - 20} rx={14} />
      <text x={(c.i + 0.5) * U} y={(c.j + 0.5) * U + 9} text-anchor="middle">
        {text}
      </text>
    </g>
  );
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
        viewBox={`-12 -12 ${SIZE + 24} ${SIZE + 24}`}
        tabindex={0}
        role="application"
        aria-label="Maze board. Arrow keys choose a line, R turns it, Enter raises or folds the wall."
        onPointerMove={e => {
          if (e.pointerType === 'mouse' && mode === 'walls') setAt(find(e).edge);
        }}
        onPointerLeave={() => setAt(null)}
        onPointerUp={up}
        onKeyDown={key}
        onBlur={() => setAt(null)}
      >
        <rect class="board" x={0} y={0} width={SIZE} height={SIZE} rx={10} />
        {Array.from({ length: N - 1 }, (_, k) => (
          <g key={k}>
            <path class="cellline" d={`M${(k + 1) * U} 0V${SIZE}M0 ${(k + 1) * U}H${SIZE}`} />
          </g>
        ))}
        {trail && <path class="trail" d={trail} />}
        {mark(m.start, 'mstart', 'Start')}
        {mark(m.goal, 'mgoal', 'Goal')}
        {[...m.walls.keys()].map(k => {
          const [i, j] = k.slice(1).split(',').map(Number);
          return <path key={k} class="wall" d={line({ v: k[0] === 'v', i: i!, j: j! })} />;
        })}
        {at && mode === 'walls' && <path class={`wall ghost ${m.walls.has(keyOf(at)) ? 'off' : ''}`} d={line(at)} />}
        <rect class="rim" x={0} y={0} width={SIZE} height={SIZE} rx={10} />
      </svg>
    </div>
  );
}
