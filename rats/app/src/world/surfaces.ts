import { hash32 } from '../core/rng';
import cloth from './data/bedcloth.json';
import { D } from './kinds';
import { noise3 } from './look/forms';

/**
 * Soft surfaces exactly as they are drawn: the hammock's cloth, the soil of a dig box and the bed's blanket.
 * The picture is built from the same numbers a paw, a belly or a tail comes to rest on.
 */

/** Cloth hanging from its four corners with a rat in it: 0 at the corners, deepest in the middle. s, t in 0..1. */
export function hammockSag(s: number, t: number): number {
  const a = 1 - (2 * s - 1) ** 2,
    b = 1 - (2 * t - 1) ** 2;
  return D.hammock.sag * Math.min(1, 0.22 * (a + b) + 0.62 * a * b);
}

/** Folds of the hanging cloth run from corner to corner and pull flat under weight: height over the smooth sag of an empty one. */
export function hammockFolds(s: number, t: number, seed: number): number {
  const inner = Math.min(1, 6 * Math.min(s, 1 - s, t, 1 - t) + 0.2),
    long = Math.sin((s + t) * 21 + 1.4 * noise3(s * 3, t * 3, 2)) * (1 - Math.abs(s - t));
  return (0.0034 * long + 0.0034 * noise3(s * 7, t * 7, seed % 13) + 0.0016 * noise3(s * 17, t * 17, 3)) * inner;
}
/** Upper face of the cloth over its corners; load 0 empty .. 1 one grown rat. */
export const clothHeight = (s: number, t: number, load: number, folds: number): number =>
  -hammockSag(s, t) * (0.62 + 0.38 * load) + folds * (1 - 0.7 * load);

const NU = 27,
  NV = 21;
const known = new Map<string, Float32Array>();
/** Height of a hammock's cloth at a place in its own axes (m from its middle), over its corners; NaN past its edge. */
export function hammockCloth(id: string, x: number, z: number, load: number): number {
  const s = x / D.hammock.x + 0.5,
    t = z / D.hammock.z + 0.5;
  if (s < 0 || s > 1 || t < 0 || t > 1) return NaN;
  let f = known.get(id);
  if (!f) {
    f = new Float32Array(NU * NV);
    const seed = hash32(id);
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) f[j * NU + i] = hammockFolds(i / (NU - 1), j / (NV - 1), seed);
    known.set(id, f);
  }
  const u = s * (NU - 1),
    v = t * (NV - 1),
    i = Math.min(u | 0, NU - 2),
    j = Math.min(v | 0, NV - 2),
    a = u - i,
    b = v - j,
    k = j * NU + i;
  const folds = (f[k]! * (1 - a) + f[k + 1]! * a) * (1 - b) + (f[k + NU]! * (1 - a) + f[k + NU + 1]! * a) * b;
  return clothHeight(s, t, load, folds);
}

/** Earth in a dig box over its foot, with the hollow rats scrape in it and the heap behind (hole 0 fresh .. 1). */
export const soilHeight = (x: number, z: number, hole: number): number =>
  D.dig.fill -
  hole * 0.03 * Math.exp(-((x - 0.05) ** 2 + z ** 2) / 0.0024) +
  hole * 0.022 * Math.exp(-((x + 0.085) ** 2 + (z * 0.7) ** 2) / 0.002);

const raw = atob(cloth.h),
  heap = new Float32Array(cloth.nx * cloth.nz);
for (let i = 0; i < heap.length; i++) {
  const c = raw.charCodeAt(i);
  heap[i] = c ? cloth.low + (c - 1) * cloth.scale : NaN;
}
/** Height of the sheet, blanket or pillow on top at a spot of the bed, folds and all; NaN past its edge. */
export function blanket(x: number, z: number): number {
  const { nx, nz, step } = cloth,
    u = (x - cloth.x0) / step,
    v = (z - cloth.z0) / step;
  if (u < 0 || v < 0 || u > nx - 1 || v > nz - 1) return NaN;
  const i = Math.min(u | 0, nx - 2),
    j = Math.min(v | 0, nz - 2),
    a = u - i,
    b = v - j,
    k = j * nx + i;
  return (heap[k]! * (1 - a) + heap[k + 1]! * a) * (1 - b) + (heap[k + nx]! * (1 - a) + heap[k + nx + 1]! * a) * b;
}
