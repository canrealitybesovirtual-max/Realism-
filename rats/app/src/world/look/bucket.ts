import { Box3, BufferAttribute, BufferGeometry, Color, Matrix4, Sphere, Vector3, type InterleavedBufferAttribute } from 'three';

/** How a piece of merged geometry looks: linear colour, roughness, metalness, ambient occlusion and one extra number (ply edge, speckle...). */
export interface Look {
  color?: Color | ((p: Vector3, n: Vector3, i: number) => Color);
  rough?: number;
  metal?: number;
  ao?: number | ((p: Vector3, n: Vector3) => number);
  extra?: number;
  /** metres per texture tile are the material's; this turns the grain */ grain?: 'x' | 'y' | 'z';
  uv?: 'keep' | 'box';
  /** repeats the texture this many times finer */ fine?: number;
}

const p = new Vector3(),
  n = new Vector3(),
  lp = new Vector3(),
  ln = new Vector3(),
  m3 = new Matrix4(),
  WHITE = new Color(1, 1, 1);

/** Numbers of each attribute a point has. */
const SIZE = { position: 3, normal: 3, uv: 2, color: 3, aSurf: 4 } as const;
type Name = keyof typeof SIZE;
const NAMES = Object.keys(SIZE) as Name[];
/**
 * One added shape, already in the arrays that go to the chip; its corners count from `base`. Once it stands in a geometry these are its place in
 * that one, so nothing is held twice.
 */
type Part = Record<Name, Float32Array> & { count: number; index: Uint32Array | Uint16Array; base: number };

/** Collects parts that share a material into one geometry, so a furnished cage stays a handful of draw calls. */
export class Bucket {
  private readonly parts: Part[] = [];
  /** Points and corners of triangles so far. */
  count = 0;
  private corners = 0;
  get empty(): boolean {
    return this.corners === 0;
  }
  get triangles(): number {
    return this.corners / 3;
  }

  add(g: BufferGeometry, at: Matrix4, look: Look = {}): this {
    const P = g.attributes.position!;
    const N = g.attributes.normal!;
    const U = g.attributes.uv;
    const I = g.index;
    const keep = look.uv === 'keep' && !!U;
    const flip = at.determinant() < 0;
    const corners = I ? I.count : P.count;
    const index = new Uint32Array(corners);
    // A point is written once for every side of the box its triangles are projected from, so the texture is never smeared round an edge.
    const written = new Int32Array(P.count * 6).fill(-1);
    const order = new Uint32Array(Math.min(corners, written.length));
    let count = 0;
    const corner = (i: number, side: number): number => {
      const k = i * 6 + side;
      if (written[k]! < 0) {
        order[count] = k;
        written[k] = count++;
      }
      return written[k]!;
    };
    for (let i = 0; i < corners; i += 3) {
      const a = I ? I.getX(i) : i;
      const b = I ? I.getX(i + 1) : i + 1;
      const c = I ? I.getX(i + 2) : i + 2;
      const side = keep ? 0 : facing(N, a, b, c);
      index[i] = corner(a, side);
      const y = corner(b, side);
      const z = corner(c, side);
      index[i + 1] = flip ? z : y;
      index[i + 2] = flip ? y : z;
    }
    const part = { count, index, base: 0 } as Part;
    for (const k of NAMES) part[k] = new Float32Array(count * SIZE[k]);
    m3.copy(at).invert().transpose();
    const { color = WHITE, ao = 1, rough = 0.6, metal = 0, extra = 0, grain = 'x', fine = 1 } = look;
    for (let v = 0; v < count; v++) {
      const side = order[v]! % 6;
      const i = (order[v]! - side) / 6;
      lp.fromBufferAttribute(P, i);
      ln.fromBufferAttribute(N, i);
      p.copy(lp)
        .applyMatrix4(at)
        .toArray(part.position, v * 3);
      n.copy(ln)
        .transformDirection(m3)
        .toArray(part.normal, v * 3);
      if (keep) {
        part.uv[v * 2] = U!.getX(i);
        part.uv[v * 2 + 1] = U!.getY(i);
      } else boxUv(lp, side, grain, fine, part.uv, v * 2);
      (typeof color === 'function' ? color(lp, ln, i) : color).toArray(part.color, v * 3);
      const s = v * 4;
      part.aSurf[s] = rough;
      part.aSurf[s + 1] = metal;
      part.aSurf[s + 2] = typeof ao === 'function' ? ao(lp, ln) : ao;
      part.aSurf[s + 3] = extra;
    }
    this.parts.push(part);
    this.count += count;
    this.corners += corners;
    return this;
  }
  build(): BufferGeometry {
    return Bucket.join([this]);
  }
  /** One geometry out of several collections, in order. */
  static join(all: readonly Bucket[]): BufferGeometry {
    const parts = all.flatMap(b => b.parts);
    const count = all.reduce((s, b) => s + b.count, 0);
    const g = new BufferGeometry();
    for (const k of NAMES) {
      const a = new Float32Array(count * SIZE[k]);
      let at = 0;
      for (const q of parts) {
        a.set(q[k], at);
        q[k] = a.subarray(at, (at += q[k].length));
      }
      g.setAttribute(k, new BufferAttribute(a, SIZE[k]));
    }
    const index = new (count > 65535 ? Uint32Array : Uint16Array)(all.reduce((s, b) => s + b.corners, 0));
    let at = 0;
    let base = 0;
    for (const q of parts) {
      const { index: own } = q;
      for (let i = 0; i < own.length; i++) index[at + i] = own[i]! - q.base + base;
      q.index = index.subarray(at, (at += own.length));
      q.base = base;
      base += q.count;
    }
    g.setIndex(new BufferAttribute(index, 1));
    return bounded(g);
  }
}
/** Gives a shape the ball three would work out for it, read straight from the array of its points. */
export function bounded(g: BufferGeometry): BufferGeometry {
  const a = g.attributes.position!.array;
  const box = new Box3();
  const { min, max } = box;
  for (let i = 0; i < a.length; i += 3) {
    const x = a[i]!;
    const y = a[i + 1]!;
    const z = a[i + 2]!;
    if (x < min.x) min.x = x;
    if (y < min.y) min.y = y;
    if (z < min.z) min.z = z;
    if (x > max.x) max.x = x;
    if (y > max.y) max.y = y;
    if (z > max.z) max.z = z;
  }
  const c = box.getCenter(new Vector3());
  let most = 0;
  for (let i = 0; i < a.length; i += 3) {
    const x = c.x - a[i]!;
    const y = c.y - a[i + 1]!;
    const z = c.z - a[i + 2]!;
    const d = x * x + y * y + z * z;
    if (d > most) most = d;
  }
  g.boundingSphere = new Sphere(c, Math.sqrt(most));
  return g;
}

/** Side of a box a triangle looks to: 0..2 for +x, +y, +z, and 3..5 for the opposite ones. */
function facing(N: BufferAttribute | InterleavedBufferAttribute, a: number, b: number, c: number): number {
  const x = N.getX(a) + N.getX(b) + N.getX(c);
  const y = N.getY(a) + N.getY(b) + N.getY(c);
  const z = N.getZ(a) + N.getZ(b) + N.getZ(c);
  const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
  if (ay >= ax && ay >= az) return y < 0 ? 4 : 1;
  if (ax >= az) return x < 0 ? 3 : 0;
  return z < 0 ? 5 : 2;
}
const AXES = ['x', 'y', 'z'] as const;
const REST = { x: ['z', 'y'], y: ['x', 'z'], z: ['x', 'y'] } as const;
/** Texture coordinates in metres from the side a point is projected from; the grain axis runs along U. */
function boxUv(q: Vector3, side: number, grain: 'x' | 'y' | 'z', k: number, out: Float32Array, i: number): void {
  const f = AXES[side % 3]!;
  const rest = REST[f];
  const along = f === grain ? rest[0] : grain;
  const across = rest[0] === along ? rest[1] : rest[0];
  // Every face starts somewhere else in the texture, so opposite sides are not copies of each other.
  const o = f === 'y' ? 0 : f === 'x' ? 0.37 : 0.71;
  out[i] = q[along] * k + o;
  out[i + 1] = q[across] * k + o * 0.6 + (side > 2 ? 0.23 : 0);
}

export const lin = (hex: number): Color => new Color(hex);
export const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s = 1): Matrix4 => {
  const m = new Matrix4().makeRotationY(ry);
  if (rx) m.multiply(new Matrix4().makeRotationX(rx));
  if (rz) m.multiply(new Matrix4().makeRotationZ(rz));
  if (s !== 1) m.scale(new Vector3(s, s, s));
  m.setPosition(x, y, z);
  return m;
};
