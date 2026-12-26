/** The ways of the film camera: through its keys, and beside a rat. */
import { Vector3 } from 'three';

/** A curve through points at given times whose speed never jumps and whose pull never jumps either (natural cubic); straight on beyond both ends. */
export function along(points: number[][], keys: readonly { t: number }[], t: number): Vector3 {
  const n = points.length;
  if (n === 1) return new Vector3(...points[0]!);
  const h = keys.slice(1).map((k, i) => k.t - keys[i]!.t),
    out = [0, 0, 0];
  let i = 0;
  while (i < n - 2 && t > keys[i + 1]!.t) i++;
  const x = t - keys[i]!.t,
    past = x < 0 ? x : Math.max(0, x - h[i]!),
    u = (x - past) / h[i]!;
  for (let c = 0; c < 3; c++) {
    const y = points.map(p => p[c]!),
      // Bend at every point (the second derivative), from the tridiagonal system.
      m = new Array<number>(n).fill(0),
      a = new Array<number>(n).fill(0),
      b = new Array<number>(n).fill(0);
    for (let k = 1; k < n - 1; k++) {
      const d = 2 * (h[k - 1]! + h[k]!) - h[k - 1]! * a[k - 1]!;
      a[k] = h[k]! / d;
      b[k] = (6 * ((y[k + 1]! - y[k]!) / h[k]! - (y[k]! - y[k - 1]!) / h[k - 1]!) - h[k - 1]! * b[k - 1]!) / d;
    }
    for (let k = n - 2; k > 0; k--) m[k] = b[k]! - a[k]! * m[k + 1]!;
    const H = h[i]!,
      w = 1 - u,
      slope = (y[i + 1]! - y[i]!) / H + (H / 6) * ((3 * u * u - 1) * m[i + 1]! - (3 * w * w - 1) * m[i]!);
    out[c] = w * y[i]! + u * y[i + 1]! + ((H * H) / 6) * ((w * w * w - w) * m[i]! + (u * u * u - u) * m[i + 1]!) + past * slope;
  }
  return new Vector3(...out);
}

/**
 * A way of x, y, z at every picture with its shakes taken out, neither late nor early: at each picture the straight line that fits those
 * around it best, near ones most (a bell `sd` pictures wide). So it does not slow down at a cut either, where there are pictures on one side only.
 */
export function soften(way: readonly number[], sd: number): Float64Array {
  const n = way.length / 3,
    out = new Float64Array(way.length),
    r = Math.ceil(3 * sd);
  for (let i = 0; i < n; i++) {
    const from = Math.max(0, i - r),
      to = Math.min(n - 1, i + r);
    let a = 0,
      b = 0,
      d = 0;
    for (let j = from; j <= to; j++) {
      const k = j - i,
        g = Math.exp((-0.5 * k * k) / (sd * sd));
      a += g;
      b += g * k;
      d += g * k * k;
    }
    const all = a * d - b * b;
    for (let j = from; j <= to; j++) {
      const k = j - i,
        g = (Math.exp((-0.5 * k * k) / (sd * sd)) * (d - b * k)) / all;
      for (let c = 0; c < 3; c++) out[i * 3 + c]! += g * way[j * 3 + c]!;
    }
  }
  return out;
}
