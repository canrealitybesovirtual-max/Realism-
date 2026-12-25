import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { Bucket, lin } from './bucket';
/** Merged geometry by material for one part of the room. */
export class Buckets {
  readonly wood = new Bucket();
  readonly solid = new Bucket();
  readonly fabric = new Bucket();
  readonly card = new Bucket();
}

// ───────────────────────────────────────────── colours: oiled birch, steel, stoneware and washed fleece
export const PLY = lin(0xffffff);
export const PLY_WARM = lin(0xf6ebdc);
export const OAK = lin(0xd3b89c);
export const STEEL = { color: lin(0xc6c8ca), rough: 0.3, metal: 1 };
export const DARK_STEEL = { color: lin(0x8c8f92), rough: 0.42, metal: 1 };
export const BRASS = { color: lin(0xc7a467), rough: 0.36, metal: 1 };
export const FLEECE = [lin(0xb9c4ae), lin(0xd9c3b4), lin(0xaebccb), lin(0xd8d0c2)];
export const CREAM = lin(0xece4d6);
export const GLAZE = [lin(0xe8e0d0), lin(0xa9b7a4), lin(0xc9a08c), lin(0xaab6c2)];
export const CLAY = lin(0xb48f70);
export const I4 = new Matrix4();
export const PI = Math.PI;
export const pick = <T>(a: readonly T[], i: number): T => a[((i % a.length) + a.length) % a.length]!;

/** The part of a geometry made of the given vertex indices, without the rest. */
function subset(g: BufferGeometry, index: readonly number[]): BufferGeometry {
  const map = new Map<number, number>(),
    order: number[] = [],
    out = new BufferGeometry(),
    idx = index.map(i => {
      let k = map.get(i);
      if (k === undefined) {
        k = order.length;
        map.set(i, k);
        order.push(i);
      }
      return k;
    });
  for (const name of ['position', 'normal', 'uv']) {
    const s = g.attributes[name];
    if (!s) continue;
    const a = new Float32Array(order.length * s.itemSize);
    order.forEach((v, i) => {
      for (let c = 0; c < s.itemSize; c++) a[i * s.itemSize + c] = s.getComponent(v, c);
    });
    out.setAttribute(name, new BufferAttribute(a, s.itemSize));
  }
  if (!out.attributes.uv) out.setAttribute('uv', new BufferAttribute(new Float32Array(order.length * 2), 2));
  return out.setIndex(idx);
}

interface PlyLook {
  thin: 'x' | 'y' | 'z';
  grain?: 'x' | 'y' | 'z';
  color?: Color;
  ao?: (p: Vector3, n: Vector3) => number;
  rough?: number;
  /** a block of solid wood: no plies on its sides */ block?: boolean;
}
/** Ply panel: the two faces show veneer, the cut edges show the plies. `thin` is the axis across the thickness. */
export const ply = (b: Bucket, g: BufferGeometry, m: Matrix4, o: PlyLook): void => glue(b, saw(g, o), m, o);

/** Splits a panel's triangles by which way they face, so each gets the right texture direction. */
export function saw(g: BufferGeometry, o: Pick<PlyLook, 'thin' | 'block'>): { faces: BufferGeometry; edges: BufferGeometry | null } {
  const N = g.attributes.normal!,
    I = g.index,
    count = I ? I.count : N.count,
    flat: number[] = [],
    sides: number[] = [],
    n = new Vector3(),
    p = new Vector3(),
    k = (i: number): number => (I ? I.getX(i) : i);
  for (let i = 0; i < count; i += 3) {
    const x = k(i),
      y = k(i + 1),
      z = k(i + 2);
    n.fromBufferAttribute(N, x).add(p.fromBufferAttribute(N, y)).add(p.fromBufferAttribute(N, z)).normalize();
    (Math.abs(n[o.thin]) < 0.6 ? sides : flat).push(x, y, z);
  }
  const faces = subset(g, flat);
  if (!sides.length) return { faces, edges: null };
  const edges = subset(g, sides);
  if (o.block) return { faces, edges };
  // Edge texture runs along the edge with the thickness across it.
  const E = edges.attributes.position!,
    M = edges.attributes.normal!,
    U = edges.attributes.uv!;
  for (let i = 0; i < E.count; i++) {
    p.fromBufferAttribute(E, i);
    n.fromBufferAttribute(M, i);
    const ax = Math.abs(n.x),
      ay = Math.abs(n.y),
      az = Math.abs(n.z),
      along = o.thin === 'y' ? (ax > az ? p.z : p.x) : o.thin === 'x' ? (ay > az ? p.z : p.y) : ay > ax ? p.x : p.y;
    U.setXY(i, along + 0.17, p[o.thin] + 0.5);
  }
  return { faces, edges };
}
/** Adds a panel that was split into its faces and its edges. */
export function glue(b: Bucket, { faces, edges }: ReturnType<typeof saw>, m: Matrix4, o: PlyLook): void {
  const base = { color: o.color ?? PLY, rough: o.rough ?? 0.5, ...(o.ao && { ao: o.ao }) };
  b.add(faces, m, { ...base, grain: o.grain ?? 'x' });
  if (edges) b.add(edges, m, o.block ? { ...base, rough: 0.58, grain: o.grain ?? 'x' } : { ...base, rough: 0.62, extra: 1, uv: 'keep' });
}
