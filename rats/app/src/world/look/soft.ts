import { BufferGeometry, Color, Euler, Matrix4, TorusGeometry, Vector3 } from 'three';
import { makeRng, hash32 } from '../../core/rng';
import { D } from '../kinds';
import type { Placed } from '../layout';
import { at, Bucket, lin } from './bucket';
import { cord, loop, metric, moved, noise3, pipe, rbox, sheet, steps, stitches } from './forms';
import { Buckets, CREAM, FLEECE, I4, PI, STEEL, pick } from './parts';

const { x: HX, z: HZ } = D.hammock;

/** Fleece bed of the hammock: rest shape, with a second shape for a sleeping rat's weight. Own frame, y 0 at the corners. */
export function hammockCloth(sag: (s: number, t: number) => number, seed: number): BufferGeometry {
  const rest = hammockShape(sag, seed, 0);
  const full = hammockShape(sag, seed, 1);
  rest.morphAttributes.position = [full.attributes.position!];
  rest.morphAttributes.normal = [full.attributes.normal!];
  return rest;
}
function hammockShape(sag: (s: number, t: number) => number, seed: number, load: number): BufferGeometry {
  const colour = pick(FLEECE, seed);
  const b = new Bucket();
  /** Point of the cloth at s, t (0..1 each way), `drop` below its top face. */
  const point = (s: number, t: number, drop: number, o: Vector3): Vector3 => {
    // Edges pull in between the corners; folds run from corner to corner and flatten under weight.
    const c = 4 * s * (1 - s);
    const d = 4 * t * (1 - t);
    const inner = Math.min(1, 6 * Math.min(s, 1 - s, t, 1 - t) + 0.2);
    const long = Math.sin((s + t) * 21 + 1.4 * noise3(s * 3, t * 3, 2)) * (1 - Math.abs(s - t));
    const folds =
      (0.0034 * long + 0.0034 * noise3(s * 7, t * 7, seed % 13) + 0.0016 * noise3(s * 17, t * 17, 3)) * (1 - load * 0.7) * inner;
    return o.set((s - 0.5) * (HX - 0.018 * d), -sag(s, t) * (0.62 + 0.38 * load) + folds - drop, (t - 0.5) * (HZ - 0.016 * c));
  };
  const nu = steps(44);
  const nv = steps(34);
  b.add(
    sheet(nu, nv, (u, w, o) => void point(1 - u, w, 0, o)),
    I4,
    { color: CREAM, rough: 0.96, ao: p => 0.72 + 0.28 * Math.min(1, Math.max(0, 1 + p.y / 0.05)) },
  );
  b.add(
    sheet(nu, nv, (u, w, o) => void point(u, w, 0.005, o)),
    I4,
    { color: colour, rough: 0.96, ao: 0.75 },
  );
  // Bound edge, sewn down on the inside with a row of thread.
  const edge = (k: number, inset: number): [number, number] => {
    const side = Math.floor(k * 4) % 4;
    const f = inset + (1 - 2 * inset) * (k * 4 - Math.floor(k * 4));
    return (
      [
        [f, inset],
        [1 - inset, f],
        [1 - f, 1 - inset],
        [inset, 1 - f],
      ] as [number, number][]
    )[side]!;
  };
  const rim = Array.from({ length: 56 }, (_, i) => point(...edge(i / 56, 0), 0.0025, new Vector3()));
  const binding = colour.clone().multiplyScalar(0.88);
  b.add(metric(loop(rim, 0.0045, 9), 2 * (HX + HZ), 0.028), I4, { color: binding, rough: 0.96, uv: 'keep', extra: 0.7 });
  const seam = (k: number, o: Vector3): Vector3 => point(...edge(Math.min(k, 0.99999), 0.034), -0.0003, o);
  b.add(stitches(seam, 2 * (HX + HZ), 0.005), I4, { color: binding.clone().multiplyScalar(0.72), rough: 0.7 });
  return b.build();
}

export function straps(B: Buckets, p: Placed, M: Matrix4): void {
  const h = p.top - p.y;
  const colour = pick(FLEECE, hash32(p.item.id)).clone().multiplyScalar(0.8);
  const thread = colour.clone().lerp(lin(0xefe9da), 0.55);
  const cloth = { color: colour, rough: 0.9, fine: 2, grain: 'y' as const, extra: 0.25 };
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const X = (sx * HX) / 2;
      const Z = (sz * HZ) / 2;
      const T = M.clone().multiply(at(X, 0, Z, sx * sz * 0.78));
      // Webbing sewn to the corner with a crossed box of stitches, and a trigger clip over the roof bar.
      B.fabric.add(moved(rbox(0.011, h - 0.03, 0.0022, 0.0009, 1), 0, (h - 0.03) / 2 - 0.004, 0), T, cloth);
      B.fabric.add(moved(rbox(0.0142, 0.0165, 0.0064, 0.0022, 3), 0, -0.0005, 0), T, cloth);
      for (const face of [-1, 1]) {
        const run = h - 0.057;
        for (const s of [-1, 1]) {
          const line = (k: number, o: Vector3): Vector3 => o.set(s * 0.0042, 0.012 + k * run, face * 0.00125);
          B.fabric.add(stitches(line, run, 0.0066, 0.00032), T, { color: thread, rough: 0.7 });
        }
        const box = (k: number, o: Vector3): Vector3 => {
          const q = k * 4;
          const f = (q % 1) * 2 - 1;
          const [x, y] = q < 1 ? [f, -1] : q < 2 ? [1, f] : q < 3 ? [-f, 1] : [-1, -f];
          return o.set(x * 0.0046, -0.0005 + y * 0.0055, face * 0.0033);
        };
        B.fabric.add(stitches(box, 0.041, 0.0045, 0.00032), T, { color: thread, rough: 0.7 });
      }
      B.solid.add(moved(new TorusGeometry(0.0062, 0.0011, 9, 32), X, h - 0.036, Z), M, STEEL);
      const clip = [
        [X, h - 0.031, Z],
        [X + 0.0036, h - 0.022, Z],
        [X + 0.0044, h - 0.009, Z],
        [X + 0.001, h + 0.003, Z],
        [X - 0.0036, h - 0.003, Z],
        [X - 0.003, h - 0.017, Z],
        [X, h - 0.029, Z],
      ] as const;
      B.solid.add(pipe(clip, 0.0012, 30, 9), M, STEEL);
    }
  }
}

export function rope(B: Buckets, p: Placed): void {
  const r = D.rope.r,
    top = p.top,
    y0 = p.y + 0.034,
    seed = hash32(p.item.id),
    rng = makeRng(seed),
    M = at(p.x, 0, p.z, p.yaw),
    cotton = lin(0xe6dcc8),
    pts: Vector3[] = [],
    n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new Vector3(0.004 * Math.sin(t * 5 + (seed % 7)), y0 + 0.02 + t * (top - y0 - 0.05), 0.003 * Math.cos(t * 4)));
  }
  const look = { color: cotton, rough: 0.96, uv: 'keep' as const, ao: 0.9, extra: 0.3 },
    scaleUv = (g: BufferGeometry, l: number): BufferGeometry => {
      const U = g.attributes.uv!;
      for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * l, U.getY(i) * 0.03);
      return g;
    };
  for (const g of cord(pts, r, 0.034, 0.7)) B.fabric.add(scaleUv(g, top - y0), M, look);
  // Knots to hold on to, one at the end above a frayed tassel.
  const knot = (y: number, s: number): void => {
    for (let k = 0; k < 2; k++) {
      const q: Vector3[] = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * 2 * PI;
        q.push(
          new Vector3(
            Math.cos(a) * r * 1.05 * s,
            y + (k ? -1 : 1) * r * 0.55 * s + Math.sin(a * 2 + k * 1.5) * r * 0.4,
            Math.sin(a) * r * 1.05 * s,
          ),
        );
      }
      for (const g of cord([...q, q[0]!], r * 0.86 * s, 0.03, 0.6)) B.fabric.add(scaleUv(g, 0.07), M, look);
    }
  };
  knot(y0 + 0.026, 1);
  for (let y = y0 + 0.13; y < top - 0.09; y += 0.105) knot(y, 0.92);
  for (let i = 0; i < 34; i++) {
    const a = rng() * 2 * PI,
      q = Math.sqrt(rng()) * r * 0.7,
      s = 0.5 + rng() * 0.9;
    B.fabric.add(
      pipe(
        [
          [Math.cos(a) * q, y0 + 0.02, Math.sin(a) * q],
          [Math.cos(a) * q * 1.3, y0 + 0.004, Math.sin(a) * q * 1.3],
          [Math.cos(a + 0.3 * s) * (q + 0.006 * s), y0 - 0.014 - rng() * 0.008, Math.sin(a + 0.3 * s) * (q + 0.006 * s)],
        ],
        0.0009,
        5,
        4,
      ),
      M,
      look,
    );
  }
  B.solid.add(moved(new TorusGeometry(0.009, 0.0016, 10, 40), 0, top - 0.02, 0), M, STEEL);
  B.solid.add(
    pipe(
      [
        [0, top - 0.029, 0],
        [0.004, top - 0.034, 0],
        [0, top - 0.04, 0.001],
      ],
      0.0014,
      10,
      6,
    ),
    M,
    STEEL,
  );
  B.solid.add(
    pipe(
      [
        [0, top - 0.011, 0],
        [0.004, top - 0.005, 0],
        [0.002, top + 0.004, 0],
        [-0.003, top + 0.002, 0],
        [-0.003, top - 0.006, 0],
        [0, top - 0.011, 0],
      ],
      0.0013,
      18,
      6,
    ),
    M,
    STEEL,
  );
}

/** Undoes the brown of the card texture, so that its pulp can be shown as white paper. */
const BLEACH = new Color(0.8 / 0.55, 0.79 / 0.41, 0.755 / 0.275);

/** Curled strips of white paper; `grams` decides how many. */
export function nesting(B: Buckets, M: Matrix4, grams: number, seed: number): void {
  const rng = makeRng(seed);
  const n = Math.min(150, Math.round(8 + grams * 9));
  const R = D.nesting.r * Math.min(1.1, 0.55 + grams / 26);
  const H = D.nesting.h * (0.5 + grams / 24);
  for (let i = 0; i < n; i++) {
    // Each strip is a piece of a helix, as paper keeps the bend of the shredder, tipped any way up and settled into the heap.
    const a = rng() * 6.283;
    const q = Math.sqrt(rng()) * R * 0.85;
    const y = rng() * H * (1 - (q / R) ** 2);
    const L = rng.range(0.04, 0.085);
    const w = rng.range(0.003, 0.005);
    const turn = rng.range(1.2, 6);
    const rad = L / turn;
    const rise = L * rng.range(0.1, 0.45);
    const tip = new Euler(rng.gauss(0, 0.55), rng() * 6.283, (PI / 2) * (rng() < 0.45 ? 1 : 0) + rng.gauss(0, 0.4));
    const m = new Matrix4().makeRotationFromEuler(tip);
    const crease = rng.range(-0.3, 0.3);
    const strip = sheet(steps(6 + Math.round(turn * 3), 6), 1, (u, v, o) => {
      const s = (u - 0.5) * turn;
      const kink = 0.0012 * Math.abs(u - 0.5 - crease);
      o.set(Math.sin(s) * rad, (u - 0.5) * rise + (v - 0.5) * w, (1 - Math.cos(s)) * rad - rad * 0.4 + kink).applyMatrix4(m);
      o.y = o.y * 0.6 + y + 0.004;
      if (o.y < 0) o.y *= 0.15;
    });
    B.card.add(strip, M.clone().multiply(at(Math.cos(a) * q, 0, Math.sin(a) * q)), {
      color: BLEACH.clone().multiplyScalar(rng.range(0.86, 1)),
      rough: 0.85,
      uv: 'box',
      ao: k => 0.5 + 0.5 * Math.min(1, Math.max(0, k.y) / (H * 0.7)),
    });
  }
}
