import { Color, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import { makeRng } from '../../core/rng';
import { D } from '../kinds';
import { at, Bucket, lin } from './bucket';
import { blob, noise3, shaped, turned } from './forms';

const PIECES = 190;
/** How thick a pellet is, and its colour. */
const THICK = 0.0041,
  PELLET = 0x857562;

/**
 * A bowlful: extruded pellets with a few sunflower hearts, maize, peas and oat flakes. Pieces were dropped one by one onto the heap below,
 * so showing the first N of them gives a natural heap for any amount left. Yields now and then, for it is the longest piece of modelling there is.
 */
export function* foodHeap(): Generator<void, { geometry: BufferGeometry; /** index count after each piece */ ends: number[] }> {
  const rng = makeRng(77),
    { inner, h, depth } = D.bowl,
    y0 = h - depth + 0.0008,
    b = new Bucket(),
    ends: number[] = [],
    C = 24,
    cell = (inner * 2) / C,
    top = new Float32Array(C * C),
    ball = blob(1, 1),
    pea = blob(0.0031, 1);
  const well = (x: number, z: number): number => {
    const r = Math.hypot(x, z),
      e = r - (inner - 0.0135);
    return y0 + (e > 0 ? 0.0135 - Math.sqrt(Math.max(0, 0.0135 ** 2 - e * e)) : 0);
  };
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) top[j * C + i] = well((i + 0.5) * cell - inner, (j + 0.5) * cell - inner);
  const pellet = extruder();
  const m = new Matrix4(),
    q = new Quaternion(),
    axis = new Vector3(),
    up = new Vector3(0, 1, 0),
    pos = new Vector3(),
    one = new Vector3(1, 1, 1),
    c = new Color();
  for (let i = 0; i < PIECES; i++) {
    const u = rng(),
      kind = u < 0.5 ? 0 : u < 0.68 ? 1 : u < 0.8 ? 2 : u < 0.89 ? 3 : 4;
    const len = [rng.range(0.011, 0.016), 0.0095, 0.0085, 0.0062, 0.0095][kind]!,
      rad = [THICK, 0.0021, 0.0036, 0.0031, 0.0009][kind]!;
    // Roll toward the lowest spot of a few tries.
    let bx = 0,
      bz = 0,
      by = Infinity;
    for (let t = 0; t < 9; t++) {
      const a = rng() * 6.283,
        r = Math.sqrt(rng()) * (inner - len * 0.42),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        y = under(x, z, len * 0.42);
      if (y < by) {
        by = y;
        bx = x;
        bz = z;
      }
    }
    const yaw = rng() * 6.283,
      tilt = rng.gauss(0, kind === 0 ? 0.22 : 0.3);
    axis.set(Math.cos(yaw), Math.sin(tilt), Math.sin(yaw)).normalize();
    q.setFromUnitVectors(up, axis);
    pos.set(bx, by + rad * 0.86, bz);
    m.compose(pos, q, one);
    const g =
      kind === 0
        ? pellet(len, i)
        : kind === 1
          ? shaped(ball.clone(), p => {
              const t = (p.y + 1) / 2;
              p.set(p.x * 0.0027 * (1.1 - 0.6 * t * t), p.y * 0.0048, p.z * 0.0016 * (1.1 - 0.3 * t));
            })
          : kind === 2
            ? shaped(ball.clone(), p => {
                const t = (p.y + 1) / 2;
                p.set(p.x * 0.0036 * (0.55 + 0.5 * t), p.y * 0.0043, p.z * 0.0024 * (0.6 + 0.4 * t));
              })
            : kind === 3
              ? pea
              : shaped(ball.clone(), p => {
                  p.set(p.x * 0.0034, p.y * 0.0048, p.z * 0.0009 + 0.0009 * Math.sin(p.y * 2.2));
                });
    const tone = rng.range(0.74, 1.22),
      base = lin([PELLET, 0xcabfa2, 0xd9a23c, 0x8c9a52, 0xd8c199][kind]!).multiplyScalar(tone);
    b.add(g, m, {
      rough: [0.93, 0.62, 0.45, 0.6, 0.85][kind]!,
      color: p => c.copy(base).multiplyScalar(0.84 + 0.3 * (0.5 + 0.5 * noise3(p.x * 900 + i, p.y * 900, p.z * 900))),
      ao: 0.72 + 0.28 * Math.min(1, i / PIECES),
    });
    raise(bx, bz, axis, len, by + rad * 1.7);
    ends.push(b.triangles * 3);
    if (i % 20 === 19) yield;
  }
  return { geometry: b.build(), ends };

  function under(x: number, z: number, r: number): number {
    let y = 0;
    each(x, z, r, k => {
      if (top[k]! > y) y = top[k]!;
    });
    return y * 0.8 + 0.2 * (top[idx(x, z)] ?? y);
  }
  function idx(x: number, z: number): number {
    return Math.min(Math.max(Math.floor((z + inner) / cell), 0), C - 1) * C + Math.min(Math.max(Math.floor((x + inner) / cell), 0), C - 1);
  }
  function each(x: number, z: number, r: number, f: (k: number) => void): void {
    const from = (v: number): number => Math.max(0, Math.floor((v - r + inner) / cell - 0.5)),
      to = (v: number): number => Math.min(C - 1, Math.ceil((v + r + inner) / cell - 0.5));
    for (let j = from(z), last = to(z); j <= last; j++)
      for (let i = from(x), end = to(x); i <= end; i++) if (Math.hypot((i + 0.5) * cell - inner - x, (j + 0.5) * cell - inner - z) < r) f(j * C + i);
  }
  function raise(x: number, z: number, a: Vector3, len: number, y: number): void {
    for (let t = -1; t <= 1; t += 0.5)
      each(x + a.x * len * 0.42 * t, z + a.z * len * 0.42 * t, 0.0042, k => {
        if (top[k]! < y) top[k] = y;
      });
  }
}
/** Pieces to show for a share 0..1 of a full bowl; the last few pellets go one at a time. */
export const piecesFor = (share: number): number => (share <= 0.003 ? 0 : Math.max(1, Math.round(PIECES * Math.min(1, share))));

/** Makes pellets of any length. */
function extruder(): (len: number, k: number) => BufferGeometry {
  // Extruded, then broken off: blunt uneven ends, a dull crumbly skin. Only their length and their skin differ, so one is turned for all of
  // them, with the number of each ring for its height.
  const rings = [0, THICK * 0.8, THICK, THICK, THICK * 0.8, 0].map((r, i) => [r, i] as const);
  const blank = shaped(turned(rings, 12), () => undefined, true);
  return (len, k) => {
    const e = len / 2;
    const heights = [-e, -e, -e + 0.0011, e - 0.0011, e, e];
    return shaped(blank.clone(), p => {
      p.y = Math.fround(heights[p.y]!);
      const out = Math.hypot(p.x, p.z);
      if (out < 1e-4) return;
      const end = Math.abs(p.y) > len * 0.42 ? 1 : 0;
      const q = 1 + 0.06 * noise3(p.y * 420 + k, (p.x / out) * 2, (p.z / out) * 2) - 0.1 * end * Math.max(0, noise3(p.x * 500, k, p.z * 500));
      p.x *= q;
      p.z *= q;
      p.y += end * 0.0011 * noise3(p.x * 380, p.z * 380, k + (p.y > 0 ? 9 : 0));
    });
  };
}
/** One pellet lying on its side: in the scoop, and on its way from there into the bowl. */
export const pelletForm = (): BufferGeometry =>
  new Bucket().add(extruder()(0.0135, 3), at(0, 0, 0, 0, 0, Math.PI / 2), { color: lin(PELLET), rough: 0.93 }).build();
