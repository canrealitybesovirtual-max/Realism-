import type { ItemKind } from '../core/types';
import { D, MAZE } from './kinds';

/** Upright box turned about Y. Used for collisions, head room, picking and settling. */
export interface Box {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
  yaw: number;
  c: number;
  s: number;
  /** item id, or '' for fixed parts */ id: string;
}

export const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0, id = ''): Box => ({
  x,
  y,
  z,
  hx,
  hy,
  hz,
  yaw,
  c: Math.cos(yaw),
  s: Math.sin(yaw),
  id,
});
export const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, id = ''): Box =>
  box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, 0, id);

/** Signed horizontal distance from a point to a box's footprint (negative inside). */
export function distXZ(b: Box, x: number, z: number): number {
  const dx = x - b.x,
    dz = z - b.z;
  const ax = Math.abs(dx * b.c - dz * b.s) - b.hx,
    az = Math.abs(dx * b.s + dz * b.c) - b.hz;
  if (ax <= 0 && az <= 0) return Math.max(ax, az);
  const px = Math.max(ax, 0),
    pz = Math.max(az, 0);
  return Math.sqrt(px * px + pz * pz);
}
export function dist3(b: Box, x: number, y: number, z: number): number {
  const h = distXZ(b, x, z),
    v = Math.abs(y - b.y) - b.hy;
  if (h <= 0 && v <= 0) return Math.max(h, v);
  return Math.hypot(Math.max(h, 0), Math.max(v, 0));
}
/** Is a point closer to a box than d (> 0)? Most boxes are ruled out by their height alone. */
export const nearer = (b: Box, x: number, y: number, z: number, d: number): boolean => Math.abs(y - b.y) - b.hy < d && dist3(b, x, y, z) < d;

/** Overlap of two turned boxes (separating axes), with `gap` metres kept between them. */
export function overlap(a: Box, b: Box, gap = 0): boolean {
  if (Math.abs(a.y - b.y) > a.hy + b.hy + Math.min(gap, 0)) return false;
  const dx = b.x - a.x,
    dz = b.z - a.z,
    c = Math.abs(a.c * b.c + a.s * b.s),
    s = Math.abs(a.s * b.c - a.c * b.s);
  if (Math.abs(dx * a.c - dz * a.s) > a.hx + b.hx * c + b.hz * s + gap) return false;
  if (Math.abs(dx * a.s + dz * a.c) > a.hz + b.hx * s + b.hz * c + gap) return false;
  if (Math.abs(dx * b.c - dz * b.s) > b.hx + a.hx * c + a.hz * s + gap) return false;
  if (Math.abs(dx * b.s + dz * b.c) > b.hz + a.hx * s + a.hz * c + gap) return false;
  return true;
}

/** Item frame -> world, about Y. */
export const lx = (x: number, yaw: number, u: number, w: number): number => x + u * Math.cos(yaw) + w * Math.sin(yaw);
export const lz = (z: number, yaw: number, u: number, w: number): number => z - u * Math.sin(yaw) + w * Math.cos(yaw);

type Part = [x: number, y: number, z: number, hx: number, hy: number, hz: number];
const foot = (hx: number, h: number, hz: number, z = 0): Part => [0, h / 2, z, hx, h / 2, hz];

/** Solid parts of an item in its own frame. `rise` is the ramp height, `y` heights are above the item's foot. */
export function parts(kind: ItemKind, variant: number, rise: number = D.ramp.rise): Part[] {
  switch (kind) {
    case 'foodBowl':
      return [foot(D.bowl.r * 0.9, D.bowl.h, D.bowl.r * 0.9)];
    case 'waterBottle':
      return [[0, D.bottle.tipY + 0.012, D.bottle.tip / 2, 0.007, 0.012, D.bottle.tip / 2]];
    case 'wheel': {
      const w = D.wheel;
      return [[0, (w.hub + w.r) / 2, (w.front - w.back) / 2, w.r + 0.003, (w.hub + w.r) / 2, (w.front + w.back) / 2]];
    }
    case 'tunnel':
      return [foot(D.tunnel.r, D.tunnel.r * 2, D.tunnel.len / 2)];
    case 'hammock':
      return [[0, -0.012, 0, D.hammock.x / 2, 0.03, D.hammock.z / 2]];
    case 'nestBox':
      return [foot(D.nest.x / 2, D.nest.h, D.nest.z / 2)];
    case 'chewBlock':
      return [foot(D.chew.x / 2, D.chew.y, D.chew.z / 2)];
    case 'digBox':
      return [foot(D.dig.x / 2, D.dig.h, D.dig.z / 2)];
    case 'shelf':
      return [[0, -D.shelf.t / 2, D.shelf.z / 2, D.shelf.x / 2, D.shelf.t / 2, D.shelf.z / 2]];
    case 'ramp': {
      // Stepped under the slope, so a rat can walk below the high end but not into the low one.
      const out: Part[] = [],
        n = 6,
        L = D.ramp.run;
      for (let i = 0; i < n; i++) {
        const y = (rise * (i + 0.5)) / n,
          t = D.ramp.t + rise / n / 2;
        out.push([0, y - t * 0.4, -L / 2 + (L * (i + 0.5)) / n, D.ramp.w / 2, t * 0.6, L / n / 2]);
      }
      return out;
    }
    case 'rope':
      return [[0, 0, 0, D.rope.r, 1, D.rope.r]];
    case 'lever':
      return [foot(D.lever.x / 2, D.lever.h, D.lever.z / 2)];
    case 'gap': {
      const g = D.gap,
        d = (g.gaps[variant] ?? g.gaps[0]) / 2 + g.z / 2;
      return [foot(g.x / 2, g.h, g.z / 2, -d), foot(g.x / 2, g.h, g.z / 2, d)];
    }
    case 'mazeWall':
      return [foot(MAZE.cell / 2 + MAZE.wallT / 2, MAZE.wallH, MAZE.wallT / 2)];
    default:
      return [];
  }
}

/** Room at floor level that has to stay free for a rat to use the thing: doorways, the wheel's open side, the drinking spot. */
export function access(kind: ItemKind): Part[] {
  const w = 0.045,
    h = 0.03;
  switch (kind) {
    case 'nestBox':
      return [[D.nest.holeX, h, D.nest.z / 2 + 0.06, w, h, 0.058]];
    case 'tunnel':
      return [[0, h, D.tunnel.len / 2 + 0.06, w, h, 0.058]];
    case 'wheel':
      return [[0, h, D.wheel.front + 0.062, w, h, 0.058]];
    case 'waterBottle':
      return [[0, h, D.bottle.tip + 0.075, w, h, 0.07]];
    case 'lever':
      return [[0, h, D.lever.z / 2 + 0.07, w, h, 0.065]];
    default:
      return [];
  }
}
