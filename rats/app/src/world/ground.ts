import type { HeightGrid, RoomMap } from '../core/types';
import floorData from './data/floor.json';
import { MAZE, MAZE_X0, MAZE_Z0 } from './kinds';

/** Something flat enough to stand on: height and distance to its nearest edge or obstacle. */
export interface Ground {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  /** Surface height, NaN where there is nothing to stand on. */
  height(x: number, z: number): number;
  /** Metres to the nearest edge or built-in obstacle (<= 0: not walkable). */
  clear(x: number, z: number): number;
}

/** Exact Euclidean distance (in cells) from every free cell to the nearest blocked one. Felzenszwalb & Huttenlocher, two passes. */
export function distanceField(blocked: Uint8Array, nx: number, nz: number): Float32Array {
  const INF = 1e9,
    d = new Float32Array(nx * nz),
    n = Math.max(nx, nz);
  const f = new Float64Array(n),
    v = new Int32Array(n),
    z = new Float64Array(n + 1);
  const pass = (count: number, at: number, step: number): void => {
    for (let q = 0; q < count; q++) f[q] = d[at + q * step]!;
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < count; q++) {
      let s: number;
      do {
        const p = v[k]!;
        s = (f[q]! + q * q - f[p]! - p * p) / (2 * q - 2 * p);
      } while (s <= z[k]! && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < count; q++) {
      while (z[k + 1]! < q) k++;
      const p = v[k]!;
      d[at + q * step] = (q - p) * (q - p) + f[p]!;
    }
  };
  for (let i = 0; i < d.length; i++) d[i] = blocked[i] ? 0 : INF;
  for (let i = 0; i < nx; i++) pass(nz, i, nx);
  for (let j = 0; j < nz; j++) pass(nx, j * nx, 1);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]!);
  return d;
}

const bilinear = (g: Float32Array, nx: number, nz: number, fx: number, fz: number): number => {
  const i = Math.min(Math.max(Math.floor(fx), 0), nx - 2),
    j = Math.min(Math.max(Math.floor(fz), 0), nz - 2);
  const u = Math.min(Math.max(fx - i, 0), 1),
    w = Math.min(Math.max(fz - j, 0), 1),
    k = j * nx + i;
  return (g[k]! * (1 - u) + g[k + 1]! * u) * (1 - w) + (g[k + nx]! * (1 - u) + g[k + nx + 1]! * u) * w;
};

/** Bed or desk top from the room map's height grid. Steep drops and gaps are edges a rat keeps away from. */
export class GridGround implements Ground {
  readonly x0;
  readonly z0;
  readonly x1;
  readonly z1;
  private readonly h: Float32Array;
  private readonly d: Float32Array;
  constructor(
    private readonly g: HeightGrid,
    maxStep: number,
  ) {
    const { nx, nz } = g,
      n = nx * nz,
      blocked = new Uint8Array(n),
      h = new Float32Array(n);
    let low = Infinity;
    for (const v of g.h) if (v !== null && v < low) low = v;
    const typical = [...g.h].filter((v): v is number => v !== null).sort((a, b) => a - b),
      mid = typical[typical.length >> 1] ?? low;
    for (let i = 0; i < n; i++) {
      const v = g.h[i] ?? null;
      blocked[i] = v === null || v < mid - 0.06 ? 1 : 0;
      h[i] = v ?? mid;
    }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) blocked[k] = 1;
        else if (Math.max(Math.abs(h[k + 1]! - h[k - 1]!), Math.abs(h[k + nx]! - h[k - nx]!)) / 2 > maxStep) blocked[k] = 1;
      }
    keepLargest(blocked, nx, nz);
    this.d = distanceField(blocked, nx, nz);
    for (let i = 0; i < n; i++) this.d[i] = (this.d[i]! - 0.5) * g.step;
    // Bedding folds are softened a little: paws press them flat.
    this.h = new Float32Array(h);
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (!blocked[k]) this.h[k] = (h[k]! * 4 + h[k - 1]! + h[k + 1]! + h[k - nx]! + h[k + nx]!) / 8;
      }
    this.x0 = g.x0;
    this.z0 = g.z0;
    this.x1 = g.x0 + (nx - 1) * g.step;
    this.z1 = g.z0 + (nz - 1) * g.step;
  }
  private at(a: Float32Array, x: number, z: number): number {
    const g = this.g;
    return bilinear(a, g.nx, g.nz, (x - g.x0) / g.step, (z - g.z0) / g.step);
  }
  clear(x: number, z: number): number {
    return x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1 ? -1 : this.at(this.d, x, z);
  }
  height(x: number, z: number): number {
    return this.clear(x, z) <= 0 ? NaN : this.at(this.h, x, z);
  }
}

function keepLargest(blocked: Uint8Array, nx: number, nz: number): void {
  const label = new Int32Array(nx * nz),
    stack: number[] = [];
  let best = 0,
    bestN = 0,
    id = 0;
  for (let s = 0; s < label.length; s++) {
    if (blocked[s] || label[s]) continue;
    id++;
    let n = 0;
    stack.push(s);
    label[s] = id;
    while (stack.length) {
      const k = stack.pop()!;
      n++;
      const i = k % nx;
      if (i > 0) visit(k - 1);
      if (i < nx - 1) visit(k + 1);
      if (k >= nx) visit(k - nx);
      if (k < nx * (nz - 1)) visit(k + nx);
    }
    if (n > bestN) {
      bestN = n;
      best = id;
    }
  }
  for (let k = 0; k < label.length; k++) if (label[k] !== best) blocked[k] = 1;
  function visit(k: number): void {
    if (!blocked[k] && !label[k]) {
      label[k] = id;
      stack.push(k);
    }
  }
}

const bits = (b64: string, n: number): Uint8Array => {
  const raw = atob(b64),
    out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (raw.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
};

/** The bedroom floor: measured obstacles (tools/cage/floor_mask.py) inside the room's walkable outline. */
export class FloorGround implements Ground {
  readonly x0 = floorData.x0;
  readonly z0 = floorData.z0;
  readonly x1 = floorData.x0 + floorData.nx * floorData.step;
  readonly z1 = floorData.z0 + floorData.nz * floorData.step;
  private readonly d: Float32Array;
  private readonly roof: Uint8Array;
  private readonly y: number;
  constructor(map: RoomMap) {
    const { nx, nz, step, x0, z0 } = floorData,
      n = nx * nz,
      blocked = bits(floorData.solid, n);
    this.roof = bits(floorData.over, n);
    this.y = map.floorY;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) if (!inside(map.outline, x0 + (i + 0.5) * step, z0 + (j + 0.5) * step)) blocked[j * nx + i] = 1;
    keepLargest(blocked, nx, nz);
    this.d = distanceField(blocked, nx, nz);
    for (let i = 0; i < n; i++) this.d[i] = (this.d[i]! - 0.5) * step;
  }
  clear(x: number, z: number): number {
    const { nx, nz, step } = floorData;
    return x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1
      ? -1
      : bilinear(this.d, nx, nz, (x - this.x0) / step - 0.5, (z - this.z0) / step - 0.5);
  }
  height(x: number, z: number): number {
    return this.clear(x, z) <= 0 ? NaN : this.y;
  }
  /** Furniture hangs low over this spot. */
  covered(x: number, z: number): boolean {
    const i = Math.floor((x - this.x0) / floorData.step),
      j = Math.floor((z - this.z0) / floorData.step);
    return i >= 0 && j >= 0 && i < floorData.nx && j < floorData.nz && this.roof[j * floorData.nx + i] === 1;
  }
}

function inside(poly: readonly number[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i]!,
      zi = poly[i + 1]!,
      xj = poly[j]!,
      zj = poly[j + 1]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** A flat rectangle with solid sides. */
export class FlatGround implements Ground {
  constructor(
    readonly x0: number,
    readonly x1: number,
    readonly z0: number,
    readonly z1: number,
    private readonly y: (x: number, z: number) => number,
  ) {}
  clear(x: number, z: number): number {
    return Math.min(x - this.x0, this.x1 - x, z - this.z0, this.z1 - z);
  }
  height(x: number, z: number): number {
    return this.clear(x, z) < 0 ? NaN : this.y(x, z);
  }
}
export const mazeGround = (): FlatGround =>
  new FlatGround(
    MAZE_X0 + MAZE.wallT / 2,
    MAZE_X0 + MAZE.size - MAZE.wallT / 2,
    MAZE_Z0 + MAZE.wallT / 2,
    MAZE_Z0 + MAZE.size - MAZE.wallT / 2,
    () => MAZE.y,
  );
