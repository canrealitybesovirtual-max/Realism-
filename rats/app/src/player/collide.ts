/** Keeps the player a body's width away from walls and furniture, on the floor plan. Pure numbers, no three.js. */
import type { RoomMap } from '../core/types';

export const BODY_R = 0.2;
/** What stands between these heights stops a walking person: low things are stepped over, high ones passed under. */
const FROM = 0.12,
  TO = 1.7;

export interface Plan {
  /** outline corners, x and z in turn */ edge: Float64Array;
  /** x0, z0, x1, z1 of every solid thing */ rects: Float64Array;
}
export interface Spot {
  x: number;
  z: number;
}

export function planOf(map: RoomMap): Plan {
  const solid = map.boxes.filter(b => b.solid && b.max[1] > FROM && b.min[1] < TO);
  return { edge: Float64Array.from(map.outline), rects: Float64Array.from(solid.flatMap(b => [b.min[0], b.min[2], b.max[0], b.max[2]])) };
}

export function insideOutline(p: Plan, x: number, z: number): boolean {
  const e = p.edge,
    n = e.length;
  let odd = false;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const zi = e[i + 1]!,
      zj = e[j + 1]!;
    if (zi > z !== zj > z && x < ((e[j]! - e[i]!) * (z - zi)) / (zj - zi) + e[i]!) odd = !odd;
  }
  return odd;
}

/** Free distance to the nearest wall or thing; negative when something is entered. */
export function room(p: Plan, x: number, z: number): number {
  let d = Infinity;
  const e = p.edge,
    n = e.length,
    r = p.rects;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) d = Math.min(d, Math.hypot(...toEdge(x, z, e[j]!, e[j + 1]!, e[i]!, e[i + 1]!)));
  if (!insideOutline(p, x, z)) d = -d;
  for (let i = 0; i < r.length; i += 4) {
    const dx = Math.max(r[i]! - x, x - r[i + 2]!),
      dz = Math.max(r[i + 1]! - z, z - r[i + 3]!);
    d = Math.min(d, dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz));
  }
  return d;
}
const toEdge = (x: number, z: number, ax: number, az: number, bx: number, bz: number): [number, number] => {
  const ux = bx - ax,
    uz = bz - az,
    t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
  return [x - ax - ux * t, z - az - uz * t];
};

const at: Spot = { x: 0, z: 0 };
/** Pushes `at` out of whatever it touches. A few rounds settle corners between two things. */
function free(p: Plan, r: number): boolean {
  const e = p.edge,
    n = e.length,
    R = p.rects;
  for (let round = 0; round < 6; round++) {
    let clear = true;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ax = e[j]!,
        az = e[j + 1]!,
        ux = e[i]! - ax,
        uz = e[i + 1]! - az,
        t = Math.max(0, Math.min(1, ((at.x - ax) * ux + (at.z - az) * uz) / (ux * ux + uz * uz || 1)));
      const dx = at.x - ax - ux * t,
        dz = at.z - az - uz * t,
        d2 = dx * dx + dz * dz;
      if (d2 >= r * r || d2 < 1e-12) continue;
      const d = Math.sqrt(d2),
        k = (r - d) / d;
      at.x += dx * k;
      at.z += dz * k;
      clear = false;
    }
    for (let i = 0; i < R.length; i += 4) {
      const x0 = R[i]!,
        z0 = R[i + 1]!,
        x1 = R[i + 2]!,
        z1 = R[i + 3]!,
        nx = Math.max(x0, Math.min(x1, at.x)),
        nz = Math.max(z0, Math.min(z1, at.z)),
        dx = at.x - nx,
        dz = at.z - nz,
        d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-12) {
        const d = Math.sqrt(d2),
          k = (r - d) / d;
        at.x += dx * k;
        at.z += dz * k;
      } else {
        const w = at.x - x0,
          q = x1 - at.x,
          s = at.z - z0,
          u = z1 - at.z,
          m = Math.min(w, q, s, u);
        if (m === w) at.x = x0 - r;
        else if (m === q) at.x = x1 + r;
        else if (m === s) at.z = z0 - r;
        else at.z = z1 + r;
      }
      clear = false;
    }
    if (clear) return true;
  }
  return room(p, at.x, at.z) > r - 1e-3;
}

/** Moves a round body by (dx, dz), sliding along what it meets. Never lets it end inside or outside of anything. */
export function slide(p: Plan, from: Spot, dx: number, dz: number, r = BODY_R): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.45)));
  dx /= steps;
  dz /= steps;
  for (let i = 0; i < steps; i++) {
    at.x = from.x + dx;
    at.z = from.z + dz;
    if (!free(p, r) || !insideOutline(p, at.x, at.z)) {
      // Wedged into a narrow corner: try each direction alone, else stay.
      at.x = from.x + dx;
      at.z = from.z;
      if (!free(p, r) || !insideOutline(p, at.x, at.z)) {
        at.x = from.x;
        at.z = from.z + dz;
        if (!free(p, r) || !insideOutline(p, at.x, at.z)) return;
      }
    }
    from.x = at.x;
    from.z = at.z;
  }
}

/** The nearest place to (x, z) where a person can stand. */
export function standable(p: Plan, x: number, z: number, r = BODY_R): Spot {
  if (room(p, x, z) >= r - 1e-6) return { x, z };
  for (let d = 0.03; d < 4; d += 0.03)
    for (let a = 0, n = Math.ceil(d * 40) + 8; a < n; a++) {
      const q = (a / n) * Math.PI * 2,
        u = x + Math.cos(q) * d,
        v = z + Math.sin(q) * d;
      if (room(p, u, v) >= r) return { x: u, z: v };
    }
  return { x: -1.5, z: 0.6 };
}
