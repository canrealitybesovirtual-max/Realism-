/** The film camera of the trailer (lab/film.ts): it never jerks, and what it follows never leaves it behind. */
import { describe, expect, it } from 'vitest';
import { along, soften } from '../lab/path';

const keys = [{ t: 0 }, { t: 1.5 }, { t: 2 }, { t: 5 }],
  points = [
    [0, 1, 0],
    [1, 1.2, -1],
    [1.1, 1.3, 0],
    [3, 1, 2],
  ];

describe('the way of the camera', () => {
  it('goes through every key', () => {
    for (const [i, k] of keys.entries()) for (const [c, x] of along(points, keys, k.t).toArray().entries()) expect(x).toBeCloseTo(points[i]![c]!, 9);
  });
  it('changes neither its speed nor its pull at a stroke, not even where it goes on beyond its ends', () => {
    const h = 1e-3,
      speed = (t: number): number[] =>
        along(points, keys, t + h)
          .sub(along(points, keys, t - h))
          .multiplyScalar(0.5 / h)
          .toArray();
    for (let t = -0.4; t < 5.4; t += 0.01) {
      const a = speed(t),
        b = speed(t + 0.01);
      for (let c = 0; c < 3; c++) expect(Math.abs(a[c]! - b[c]!)).toBeLessThan(0.2);
    }
  });
  it('is a straight and even way between two keys', () => {
    const p = along([points[0]!, points[3]!], [keys[0]!, keys[3]!], 1.25).toArray();
    expect(p[0]).toBeCloseTo(0.75, 9);
    expect(p[2]).toBeCloseTo(0.5, 9);
  });
  it('beside a rat is neither late nor early, and does not slow down at a cut', () => {
    // At an even run with a wag of the head at every stride.
    const way = Array.from({ length: 100 }, (_, i) => [0.012 * i, 0.05, 0.01 * Math.sin(i)]).flat(),
      out = soften(way, 12);
    for (let i = 0; i < 100; i++) {
      expect(out[i * 3]).toBeCloseTo(0.012 * i, 6);
      expect(Math.abs(out[i * 3 + 2]!)).toBeLessThan(0.002);
    }
  });
});
