import { Color, Euler, Matrix4, Vector3, type BufferGeometry } from 'three';
import { makeRng } from '../../core/rng';
import { D } from '../kinds';
import type { Placed } from '../layout';
import { at, Bucket } from './bucket';
import { noise3, sheet, steps } from './forms';
import type { Buckets } from './parts';

/** Undoes the brown of the card texture, so that its pulp can be shown as white paper. */
const BLEACH = new Color(0.8 / 0.55, 0.79 / 0.41, 0.755 / 0.275);
/** How far a nest reaches from its middle where nothing holds it in, and inside a nest box: up to the walls. */
const OPEN = [0.085, 0.085] as const;
const BOXED = [D.nest.x / 2 - D.nest.t - 0.004, D.nest.z / 2 - D.nest.t - 0.004] as const;
/** From this much paper on (g) it is a nest and no longer a heap. */
const MADE = 9;

/**
 * Soft torn strips of white tissue that rats build with; `light` tells how much of the room's light reaches them. A little is a loose heap.
 * More becomes a nest, as rats make it: a hollow trodden flat, where the pups lie, with a soft high rim. In a nest box (`home`) it fills the
 * whole floor and leans on the walls, low in front of the doorway.
 */
export function nesting(B: Buckets, p: Placed, seed: number, light: number, home: Placed | null): void {
  const grams = p.item.amount;
  const H = D.nesting.h * (0.5 + grams / 20);
  const M = home ? at(home.x, home.y + D.nest.t, home.z, home.yaw) : at(p.x, p.y, p.z, p.yaw);
  // A heap lies where it was dropped; the more there is, the more the middle of the box becomes the middle of the nest.
  const made = Math.min(1, grams / MADE);
  const off = new Vector3(p.x, p.y, p.z).applyMatrix4(M.clone().invert()).multiplyScalar(1 - made);
  const key = [seed, grams, off.x, off.z, !!home, steps(16, 7)].join();
  if (key !== last.key) last = { key, strips: torn(seed, grams, made, H, off, !!home) };
  lay(B.card, last.strips, M, H, light);
}
function lay(b: Bucket, strips: readonly Strip[], M: Matrix4, H: number, light: number): void {
  for (const { g, white } of strips)
    b.add(g, M, {
      color: BLEACH.clone().multiplyScalar(white),
      rough: 0.92,
      uv: 'keep',
      ao: k => light * (0.62 + 0.38 * Math.min(1, Math.max(0, k.y) / (H * 0.7))),
    });
}
/** A bunch of them, middle at the origin: what a hand brings along. */
export function bunch(): BufferGeometry {
  const b = new Bucket();
  lay(b, torn(3, 3.2, 0, 0.04, new Vector3(), false), at(0, -0.018, 0), 0.04, 1);
  return b.build();
}
type Strip = { g: BufferGeometry; white: number };
/** Those of the nest asked for last: when the lid over it goes up or down, only the light on them is another. */
let last: { key: string; strips: Strip[] } = { key: '', strips: [] };
function torn(seed: number, grams: number, made: number, H: number, off: Vector3, home: boolean): Strip[] {
  const rng = makeRng(seed);
  const n = Math.min(230, Math.round(8 + grams * (home ? 15 : 11)));
  const R = D.nesting.r * Math.min(1.1, 0.55 + grams / 26);
  const [ex, ez] = home ? BOXED : OPEN;
  const strips: Strip[] = [];
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.283;
    const rim = rng() < made * 0.56;
    const wide = made * 0.72;
    const far = rim ? rng.range(0.76, 0.97) : Math.sqrt(rng());
    const cx = off.x + Math.sin(a) * far * (rim ? ex : R + (ex - R) * wide);
    const cz = off.z + Math.cos(a) * far * (rim ? ez : R + (ez - R) * wide);
    const door = home && cz > 0 ? Math.exp(-(((cx - D.nest.holeX) / 0.04) ** 2)) : 0;
    const high = rim ? H * 1.3 * (1 - 0.75 * door) : H * (1 - far ** 2) * 0.8 * (1 - 0.94 * made);
    const y = rng() ** 1.3 * high;
    // What lies in the hollow is trodden flat.
    const flat = rim ? 0.75 - 0.4 * door : 0.6 - 0.53 * made;
    const L = rng.range(0.035, 0.085);
    const w = rng.range(0.005, 0.0115);
    const bend = rng.range(0.8, 3.6) * (rng() < 0.5 ? -1 : 1);
    const rad = L / bend;
    const from = rng() * 90;
    // On the rim they lie round the nest, the others any way.
    const turn = rim ? Math.atan2(Math.sin(a) * ez, Math.cos(a) * ex) + rng.gauss(0, 0.45) : rng() * 6.283;
    const m = new Matrix4().makeRotationFromEuler(new Euler(rng.gauss(0, 0.6), turn, rng.gauss(0, 0.45)));
    const strip = sheet(steps(16, 7), 1, (u, v, o) => {
      const s = (u - 0.5) * bend;
      const side = v - 0.5;
      // Torn, not cut: the edges wander, and it is crumpled all along.
      const across = side * w * (1 + 0.55 * noise3(u * 7 + from, v * 3, 1)) * Math.min(1, 0.35 + 5 * Math.min(u, 1 - u));
      const crumple = 0.0028 * noise3(u * 9 + from, side * 1.6, 4) + 0.0012 * noise3(u * 21 + from, side * 2.5, 8);
      o.set(Math.sin(s) * rad, crumple * 1.6 + (1 - Math.cos(s)) * rad * 0.35, (1 - Math.cos(s)) * rad * 0.9 + across).applyMatrix4(m);
      // The walls turn it up, and so does the floor.
      const x = cx + o.x;
      const z = cz + o.z;
      const past = Math.max(0, Math.abs(x) - ex, Math.abs(z) - ez);
      o.set(Math.min(ex, Math.max(-ex, x)), y + 0.0012 + (Math.abs(o.y) + past * 0.6) * flat, Math.min(ez, Math.max(-ez, z)));
    });
    // Tissue is plain: only a thumbnail of the card's texture is spread over a strip.
    const U = strip.attributes.uv!;
    for (let k = 0; k < U.count; k++) U.setXY(k, from + U.getX(k) * 0.016, U.getY(k) * 0.004);
    strips.push({ g: strip, white: rng.range(0.9, 1) });
  }
  return strips;
}
