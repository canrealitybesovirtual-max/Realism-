/** Where to stand so that the whole maze board lies in the part of the picture that no button covers. */
import { MAZE } from '../world/kinds';
import type { View } from './rig';

/** A part of the picture, -1..1 from left to right and from bottom to top. */
export interface Free {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** Eyes higher than this would look through the lamps; a wider lens does the rest. */
const HIGHEST = 2.35,
  RAD = Math.PI / 180;
const E = MAZE.size / 2 + 0.02,
  /** The rim of the board, above and below. */
  RIM = [-E, E].flatMap(x => [-E, E].flatMap(z => [0, MAZE.wallH + 0.01].map(y => [MAZE.x + x, MAZE.y + y, MAZE.z + z] as const)));

/** Keeps the direction `v` looks in and moves the eye until the board just fills `free`. */
export function fitBoard(v: View, aspect: number, free: Free): void {
  const sy = Math.sin(v.yaw),
    cy = Math.cos(v.yaw),
    sp = Math.sin(v.pitch),
    cp = Math.cos(v.pitch);
  let tan = Math.tan((v.fov * RAD) / 2);
  for (let n = 0; n < 24; n++) {
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9,
      deep = 0;
    for (const [px, py, pz] of RIM) {
      const dx = px - v.x,
        dy = py - v.y,
        dz = pz - v.z,
        level = -sy * dx - cy * dz,
        depth = level * cp + dy * sp,
        a = (cy * dx - sy * dz) / (depth * tan * aspect),
        b = (dy * cp - level * sp) / (depth * tan);
      x0 = Math.min(x0, a);
      x1 = Math.max(x1, a);
      y0 = Math.min(y0, b);
      y1 = Math.max(y1, b);
      deep += depth / RIM.length;
    }
    const grow = Math.max((x1 - x0) / (free.x1 - free.x0), (y1 - y0) / (free.y1 - free.y0)),
      right = ((x0 + x1 - free.x0 - free.x1) / 2) * deep * tan * aspect,
      up = ((y0 + y1 - free.y0 - free.y1) / 2) * deep * tan,
      back = deep * (grow - 1);
    // Right, up and backward as the eye has them.
    v.x += cy * right + sy * sp * up + sy * cp * back;
    v.y += cp * up - sp * back;
    v.z += -sy * right + cy * sp * up + cy * cp * back;
    if (v.y > HIGHEST) tan *= (v.y - MAZE.y) / (HIGHEST - MAZE.y);
  }
  v.fov = (2 * Math.atan(tan)) / RAD;
}

/** The largest place for a square between the things that lie over the picture, given in page pixels. */
export function freeSpace(w: number, h: number, over: readonly DOMRectReadOnly[], gap: number): Free {
  let best = -Infinity,
    out: readonly [number, number, number, number] = [gap, gap, w - gap, h - gap];
  // Each thing is passed on one of its four sides; there are never more than a handful of them.
  const pass = (k: number, l: number, t: number, r: number, b: number): void => {
    const o = over[k];
    if (!o) {
      const size = Math.min(r - l, b - t) + 0.01 * (r - l + (b - t));
      if (size > best) {
        best = size;
        out = [l, t, r, b];
      }
    } else if (!o.width || o.right <= l || o.left >= r || o.bottom <= t || o.top >= b) pass(k + 1, l, t, r, b);
    else {
      pass(k + 1, o.right + gap, t, r, b);
      pass(k + 1, l, o.bottom + gap, r, b);
      pass(k + 1, l, t, o.left - gap, b);
      pass(k + 1, l, t, r, o.top - gap);
    }
  };
  pass(0, gap, gap, w - gap, h - gap);
  const [l, t, r, b] = out;
  return { x0: (l / w) * 2 - 1, x1: (r / w) * 2 - 1, y0: 1 - (b / h) * 2, y1: 1 - (t / h) * 2 };
}
