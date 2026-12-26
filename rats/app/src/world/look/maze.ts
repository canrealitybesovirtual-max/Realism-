import { Color, Matrix4, Vector3 } from 'three';
import { MAZE, MAZE_GOAL, MAZE_START, MAZE_X0, MAZE_Z0 } from '../kinds';
import type { Placed } from '../layout';
import { at, lin } from './bucket';
import { arc, moved, rbox, rod, sheet, steps, turned } from './forms';
import { type Buckets, FLEECE, GLAZE, OAK, PI, PLY_WARM, pick, ply } from './parts';

const HOLE_RIM = [
  [0.0049, 0.0001],
  [0.0045, 0.0002],
  [0.0041, 0.0001],
] as const;

export function mazeWall(B: Buckets, M: Matrix4): void {
  const { cell, wallH, wallT } = MAZE;
  ply(B.wood, moved(rbox(cell - 0.0125, wallH - 0.002, wallT, 0.0028, 2), 0, (wallH - 0.002) / 2, 0), M, {
    thin: 'z',
    grain: 'x',
    ao: p => 0.6 + 0.4 * Math.min(1, p.y / 0.035),
  });
  for (const s of [-1, 1]) post(B, M, (s * cell) / 2, 0);
}
function post(B: Buckets, M: Matrix4, x: number, z: number): void {
  B.wood.add(moved(rbox(0.0125, MAZE.wallH + 0.003, 0.0125, 0.0025, 2), x, (MAZE.wallH + 0.003) / 2, z), M, {
    color: OAK,
    rough: 0.5,
    grain: 'y',
    ao: p => 0.6 + 0.4 * Math.min(1, p.y / 0.035),
  });
}

/** The board without what the player changes on it. */
export function mazeFrame(B: Buckets): void {
  const { x, z, y, size, n, cell, wallH, wallT } = MAZE,
    M = at(x, y, z),
    e = size / 2,
    t = 0.016;
  ply(B.wood, moved(rbox(size + 0.03, t, size + 0.03, 0.004, 3), 0, -t / 2 - 0.0006, 0), M, {
    thin: 'y',
    grain: 'x',
    ao: (_p, k) => (k.y < -0.5 ? 0.3 : 0.9),
  });
  for (const s of [-1, 1]) {
    ply(B.wood, moved(rbox(size + 2 * wallT, wallH, wallT, 0.0028, 2), 0, wallH / 2, s * (e + wallT / 2 - 0.001)), M, {
      thin: 'z',
      grain: 'x',
      ao: p => 0.65 + 0.35 * Math.min(1, p.y / 0.04),
    });
    ply(B.wood, moved(rbox(wallT, wallH, size, 0.0028, 2), s * (e + wallT / 2 - 0.001), wallH / 2, 0), M, {
      thin: 'x',
      grain: 'z',
      ao: p => 0.65 + 0.35 * Math.min(1, p.y / 0.04),
    });
    for (const q of [-1, 1])
      B.solid.add(moved(rod(0.018, 0.021, 32), s * (e - 0.05), -t - 0.0105, q * (e - 0.05)), M, { color: lin(0x2a2826), rough: 0.9 });
  }
  // Holes for the wall posts where the grid lines cross: a dark bore with a worn, paler rim, all but flush with the floor.
  const rim = turned(HOLE_RIM, 24);
  const bore = moved(rod(0.0041, 0.0001, 24), 0, 0.00006, 0);
  for (let i = 1; i < n; i++)
    for (let j = 1; j < n; j++) {
      const hole = at(x - e + i * cell, y, z - e + j * cell);
      B.wood.add(rim, hole, { color: PLY_WARM, rough: 0.6, ao: p => (Math.hypot(p.x, p.z) < 0.0041 ? 0.35 : 0.95) });
      B.solid.add(bore, hole, { color: lin(0x17100b), rough: 1, ao: 0.15 });
    }
}
const spot = (placed: readonly Placed[], kind: 'mazeStart' | 'mazeGoal', def: { i: number; j: number }): { x: number; z: number } =>
  placed.find(q => q.kind === kind) ?? { x: MAZE_X0 + (def.i + 0.5) * MAZE.cell, z: MAZE_Z0 + (def.j + 0.5) * MAZE.cell };
/** Where the bowl stands, and how high its hollow lies. */
export const goalOf = (placed: readonly Placed[]): { x: number; z: number } => spot(placed, 'mazeGoal', MAZE_GOAL);
export const BOWL_Y = MAZE.y + 0.0066;
/** Its floor, shaded by the walls that stand on it, with the mats of start and goal and the bowl. */
export function mazeFloor(B: Buckets, placed: readonly Placed[]): void {
  const { x, z, y, size, cell } = MAZE,
    e = size / 2;
  const walls = placed.filter(p => p.kind === 'mazeWall');
  // The floor is a fine grid, so that it can be darker along the foot of every wall.
  const shade = (p: Vector3): number => {
    let open = 0.6 + 0.4 * Math.min(1, Math.max(0, Math.min(e - Math.abs(p.x), e - Math.abs(p.z))) / 0.04);
    for (const w of walls) {
      const dx = p.x + x - w.x;
      const dz = p.z + z - w.z;
      const along = Math.abs(dx * Math.cos(w.yaw) - dz * Math.sin(w.yaw));
      const across = Math.abs(dx * Math.sin(w.yaw) + dz * Math.cos(w.yaw));
      const d = Math.hypot(Math.max(0, along - cell / 2), across);
      if (d < 0.045) open *= 1 - 0.42 * (1 - d / 0.045) ** 1.5;
    }
    return open;
  };
  B.wood.add(
    sheet(steps(80), steps(80), (u, v, o) => o.set((0.5 - u) * size, 0, (v - 0.5) * size)),
    at(x, y, z),
    { color: PLY_WARM, rough: 0.46, ao: shade },
  );
  const { x: sx, z: sz } = spot(placed, 'mazeStart', MAZE_START),
    { x: gx, z: gz } = goalOf(placed),
    mat = (mx: number, mz: number, c: Color): void => {
      B.fabric.add(rbox(0.12, 0.0022, 0.12, 0.001, 2), at(mx, y + 0.0009, mz), { color: c, rough: 0.98 });
    };
  mat(sx, sz, pick(FLEECE, 0));
  mat(gx, gz, pick(FLEECE, 1));
  B.solid.add(
    turned(
      [
        [0, 0.0015],
        [0.021, 0.0015],
        [0.0265, 0.0045],
        [0.029, 0.0105],
        ...arc(0.0279, 0.0108, 0.0012, 0, PI, 4),
        [0.0262, 0.008],
        [0.021, 0.0042],
        [0, 0.0036],
      ],
      72,
    ),
    at(gx, y + 0.002, gz),
    { color: pick(GLAZE, 2), rough: 0.2, extra: 1 },
  );
}
