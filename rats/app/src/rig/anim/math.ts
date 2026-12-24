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

/** Leaves of v what stands square to the unit vector n. */
export function square(v: THREE.Vector3, n: THREE.Vector3): THREE.Vector3 {
  const k = v.x * n.x + v.y * n.y + v.z * n.z;
  v.x -= n.x * k;
  v.y -= n.y * k;
  v.z -= n.z * k;
  return v;
}

/** Makes v one long (nothing stays nothing). */
export function unit(v: THREE.Vector3): THREE.Vector3 {
  const k = 1 / (Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1);
  v.x *= k;
  v.y *= k;
  v.z *= k;
  return v;
}

/** Turns v by q and hangs it from p. (Three's `applyQuaternion` and `add` in one: this is most of what a skeleton asks for.) */
export function hang(v: THREE.Vector3, q: THREE.Quaternion, p: THREE.Vector3): THREE.Vector3 {
  const { x, y, z } = v,
    { x: qx, y: qy, z: qz, w } = q,
    a = 2 * (qy * z - qz * y),
    b = 2 * (qz * x - qx * z),
    c = 2 * (qx * y - qy * x);
  v.x = x + w * a + qy * c - qz * b + p.x;
  v.y = y + w * b + qz * a - qx * c + p.y;
  v.z = z + w * c + qx * b - qy * a + p.z;
  return v;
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
  // (Written part by part: numbers handed to a method are garbage a moment later.)
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    out.x = (m32 - m23) * s;
    out.y = (m13 - m31) * s;
    out.z = (m21 - m12) * s;
    out.w = 0.25 / s;
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
    out.x = 0.25 * s;
    out.y = (m12 + m21) / s;
    out.z = (m13 + m31) / s;
    out.w = (m32 - m23) / s;
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
    out.x = (m12 + m21) / s;
    out.y = 0.25 * s;
    out.z = (m23 + m32) / s;
    out.w = (m13 - m31) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    out.x = (m13 + m31) / s;
    out.y = (m23 + m32) / s;
    out.z = 0.25 * s;
    out.w = (m21 - m12) / s;
  }
  return out;
}

const E = new Float64Array(3);
/** q = Rx(x) Ry(y) Rz(z). */
export function eulerQ(x: number, y: number, z: number, out: THREE.Quaternion): THREE.Quaternion {
  E[0] = x;
  E[1] = y;
  E[2] = z;
  return eulerAt(E, 0, out);
}
/** The same for three angles that stand in a list from place i on. (A number handed over by itself leaves garbage behind, a list does not.) */
export function eulerAt(a: Float64Array, i: number, out: THREE.Quaternion): THREE.Quaternion {
  const x = a[i]! / 2,
    y = a[i + 1]! / 2,
    z = a[i + 2]! / 2,
    c1 = Math.cos(x),
    s1 = Math.sin(x),
    c2 = Math.cos(y),
    s2 = Math.sin(y),
    c3 = Math.cos(z),
    s3 = Math.sin(z);
  out.x = s1 * c2 * c3 + c1 * s2 * s3;
  out.y = c1 * s2 * c3 - s1 * c2 * s3;
  out.z = c1 * c2 * s3 + s1 * s2 * c3;
  out.w = c1 * c2 * c3 - s1 * s2 * s3;
  return out;
}

/** out = q, turned further by a about its own x axis: what a hinge does. */
export function roll(q: THREE.Quaternion, a: number, out: THREE.Quaternion): THREE.Quaternion {
  const { x, y, z, w } = q,
    s = Math.sin(a / 2),
    c = Math.cos(a / 2);
  out.x = x * c + w * s;
  out.y = y * c + z * s;
  out.z = z * c - y * s;
  out.w = w * c - x * s;
  return out;
}

/** Keep a local rotation inside its joint limits (as Rx Ry Rz angles). Returns true when it had to change. */
export function limitQ(q: THREE.Quaternion, l: Float64Array): boolean {
  const { x, y, z, w } = q;
  const m13 = 2 * (x * z + w * y),
    m23 = 2 * (y * z - w * x),
    m33 = 1 - 2 * (x * x + y * y),
    m12 = 2 * (x * y - w * z),
    m11 = 1 - 2 * (y * y + z * z);
  const ex = Math.atan2(-m23, m33),
    ey = Math.asin(clamp(m13, -1, 1)),
    ez = Math.atan2(-m12, m11);
  const cx = clamp(ex, l[0]!, l[1]!),
    cy = clamp(ey, l[2]!, l[3]!),
    cz = clamp(ez, l[4]!, l[5]!);
  if (cx === ex && cy === ey && cz === ez) return false;
  E[0] = cx;
  E[1] = cy;
  E[2] = cz;
  eulerAt(E, 0, q);
  return true;
}

/** Bearing of a point (x left, z ahead) for turning toward it: at most `most`, and nothing for a point straight behind, where the side is a toss-up. */
export function bearing(x: number, z: number, most: number): number {
  const a = Math.atan2(x, z);
  return clamp(a, -most, most) * (1 - ss(Math.abs(a), 2.1, 2.9));
}
