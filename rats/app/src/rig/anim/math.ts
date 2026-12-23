import * as THREE from 'three';

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Smooth 0..1 ramp between a and b. */
export const ss = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const frac = (x: number): number => x - Math.floor(x);
export const TAU = Math.PI * 2;

/** Hash of an integer to 0..1, so a cycle number always gives the same variation. */
export function hash(n: number): number {
  let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x5bd1e995;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
/** Smooth 1-D value noise, -1..1. */
export function noise(t: number, seed: number): number {
  const i = Math.floor(t),
    f = t - i,
    u = f * f * f * (f * (f * 6 - 15) + 10);
  return lerp(hash(i * 7 + seed * 131), hash(i * 7 + 7 + seed * 131), u) * 2 - 1;
}

/** Critically damped spring, exact step. `v` holds [value, velocity] pairs. */
export function spring(v: Float64Array, i: number, target: number, omega: number, dt: number): number {
  const e = Math.exp(-omega * dt),
    d = v[i]! - target,
    c = v[i + 1]! + omega * d;
  v[i] = target + (d + c * dt) * e;
  v[i + 1] = (v[i + 1]! - omega * c * dt) * e;
  return v[i]!;
}

/** Quaternion of an orthonormal basis (columns). */
export function basisQ(x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const m11 = x.x,
    m21 = x.y,
    m31 = x.z,
    m12 = y.x,
    m22 = y.y,
    m32 = y.z,
    m13 = z.x,
    m23 = z.y,
    m33 = z.z,
    tr = m11 + m22 + m33;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    return out.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
  }
  if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    return out.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
  }
  if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    return out.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
  }
  const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
  return out.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
}

/** q = Rx(x) Ry(y) Rz(z). */
export function eulerQ(x: number, y: number, z: number, out: THREE.Quaternion): THREE.Quaternion {
  const c1 = Math.cos(x / 2),
    s1 = Math.sin(x / 2),
    c2 = Math.cos(y / 2),
    s2 = Math.sin(y / 2),
    c3 = Math.cos(z / 2),
    s3 = Math.sin(z / 2);
  return out.set(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3);
}

/** Keep a local rotation inside its joint limits (as Rx Ry Rz angles). Returns true when it had to change. */
export function limitQ(q: THREE.Quaternion, l: Float64Array, give = 1): boolean {
  const { x, y, z, w } = q;
  const m13 = 2 * (x * z + w * y),
    m23 = 2 * (y * z - w * x),
    m33 = 1 - 2 * (x * x + y * y),
    m12 = 2 * (x * y - w * z),
    m11 = 1 - 2 * (y * y + z * z);
  const ex = Math.atan2(-m23, m33),
    ey = Math.asin(clamp(m13, -1, 1)),
    ez = Math.atan2(-m12, m11);
  const cx = clamp(ex, l[0]! * give, l[1]! * give),
    cy = clamp(ey, l[2]! * give, l[3]! * give),
    cz = clamp(ez, l[4]! * give, l[5]! * give);
  if (cx === ex && cy === ey && cz === ez) return false;
  eulerQ(cx, cy, cz, q);
  return true;
}

/** Bearing of a point (x left, z ahead) for turning toward it: at most `most`, and nothing for a point straight behind, where the side is a toss-up. */
export function bearing(x: number, z: number, most: number): number {
  const a = Math.atan2(x, z);
  return clamp(a, -most, most) * (1 - ss(Math.abs(a), 2.1, 2.9));
}
