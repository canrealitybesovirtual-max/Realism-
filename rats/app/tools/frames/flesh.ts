/** Skinned meshes as the player sees them, posed on the processor, and what they touch or go through. Runs in the page (tools/frames.mjs). */
import * as THREE from 'three';

const m4 = new THREE.Matrix4();
/** One skinned mesh: every corner in the world, with its normal and the joint it follows most. */
export class Flesh {
  readonly at: Float32Array;
  readonly out: Float32Array;
  readonly bone: Uint8Array;
  readonly names: string[];
  readonly count: number;
  readonly lo = new THREE.Vector3();
  readonly hi = new THREE.Vector3();
  /** Every edge once, as pairs of corners. */
  readonly edges: Uint32Array;
  private readonly pos: Float32Array;
  private readonly nrm: Float32Array;
  private readonly joint: THREE.BufferAttribute;
  private readonly weight: Float32Array;
  private readonly g: THREE.BufferGeometry;
  private readonly mats: Float64Array;
  private shape = '';

  constructor(
    private readonly mesh: THREE.SkinnedMesh,
    /** Weights of the body's shapes, when it has any. */ private readonly forms: { weights: number[]; names: Record<string, number> } | null = null,
    geometry: THREE.BufferGeometry = mesh.geometry,
  ) {
    const g = (this.g = geometry),
      A = g.attributes;
    this.count = A.position!.count;
    this.pos = new Float32Array(A.position!.array as Float32Array);
    this.nrm = new Float32Array(A.normal!.array as Float32Array);
    this.joint = A.skinIndex as THREE.BufferAttribute;
    this.at = new Float32Array(this.count * 3);
    this.out = new Float32Array(this.count * 3);
    this.bone = new Uint8Array(this.count);
    this.weight = new Float32Array(this.count * 4);
    this.names = mesh.skeleton.bones.map(b => b.name);
    this.mats = new Float64Array(this.names.length * 16);
    for (let i = 0; i < this.count; i++) {
      let best = 0;
      for (let k = 0; k < 4; k++) {
        const w = (this.weight[i * 4 + k] = (A.skinWeight as THREE.BufferAttribute).getComponent(i, k));
        if (w > this.weight[i * 4 + best]!) best = k;
      }
      this.bone[i] = this.joint.getComponent(i, best);
    }
    const seen = new Set<number>(),
      I = g.index!.array,
      // (Rat bodies keep the triangles of coat and shadow in the same list: the skin comes first.)
      n = forms ? Math.min(I.length, 16428) : I.length;
    for (let i = 0; i + 2 < n; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = I[i + k]!,
          b = I[i + ((k + 1) % 3)]!;
        seen.add(Math.min(a, b) * 65536 + Math.max(a, b));
      }
    this.edges = Uint32Array.from([...seen].flatMap(e => [Math.floor(e / 65536), e % 65536]));
  }

  pose(): void {
    const { mesh, mats, pos, nrm, at, out, weight, joint, forms } = this;
    if (forms) {
      // Growing, fat, thin and pregnant bodies; blinking and licking do not matter here.
      const use = Object.entries(forms.names).filter(([n]) => !/blink|lick/.test(n)),
        key = use.map(([, i]) => (forms.weights[i] ?? 0).toFixed(3)).join();
      if (key !== this.shape) {
        this.shape = key;
        pos.set(this.g.attributes.position!.array as Float32Array);
        for (const [, i] of use) {
          const w = forms.weights[i] ?? 0,
            d = this.g.morphAttributes.position?.[i]?.array;
          if (w && d) for (let k = 0; k < pos.length; k++) pos[k]! += w * d[k]!;
        }
      }
    }
    const { bones, boneInverses } = mesh.skeleton;
    bones.forEach((b, i) =>
      m4
        .multiplyMatrices(b.matrixWorld, boneInverses[i]!)
        .multiply(mesh.bindMatrix)
        .toArray(mats, i * 16),
    );
    this.lo.setScalar(9);
    this.hi.setScalar(-9);
    const J = joint.array;
    for (let i = 0, p = 0; i < this.count; i++, p += 3) {
      const x = pos[p]!,
        y = pos[p + 1]!,
        z = pos[p + 2]!,
        nx = nrm[p]!,
        ny = nrm[p + 1]!,
        nz = nrm[p + 2]!;
      let a = 0,
        b = 0,
        c = 0,
        u = 0,
        v = 0,
        w = 0;
      for (let k = 0; k < 4; k++) {
        const s = weight[i * 4 + k]!;
        if (!s) continue;
        const o = J[i * 4 + k]! * 16;
        a += s * (mats[o]! * x + mats[o + 4]! * y + mats[o + 8]! * z + mats[o + 12]!);
        b += s * (mats[o + 1]! * x + mats[o + 5]! * y + mats[o + 9]! * z + mats[o + 13]!);
        c += s * (mats[o + 2]! * x + mats[o + 6]! * y + mats[o + 10]! * z + mats[o + 14]!);
        u += s * (mats[o]! * nx + mats[o + 4]! * ny + mats[o + 8]! * nz);
        v += s * (mats[o + 1]! * nx + mats[o + 5]! * ny + mats[o + 9]! * nz);
        w += s * (mats[o + 2]! * nx + mats[o + 6]! * ny + mats[o + 10]! * nz);
      }
      const l = Math.hypot(u, v, w) || 1;
      at[p] = a;
      at[p + 1] = b;
      at[p + 2] = c;
      out[p] = u / l;
      out[p + 1] = v / l;
      out[p + 2] = w / l;
      if (a < this.lo.x) this.lo.x = a;
      if (a > this.hi.x) this.hi.x = a;
      if (b < this.lo.y) this.lo.y = b;
      if (b > this.hi.y) this.hi.y = b;
      if (c < this.lo.z) this.lo.z = c;
      if (c > this.hi.z) this.hi.z = c;
    }
  }
  joints(i: number, o: THREE.Vector3): THREE.Vector3 {
    return o.setFromMatrixPosition(this.mesh.skeleton.bones[i]!.matrixWorld);
  }
}

/** The worst place where something goes into something else. */
export interface Hit {
  what: string;
  deep: number;
  part: string;
  at: [number, number, number];
  /** That place is in the player's picture. */ seen?: boolean;
}
export class Hits {
  private readonly worst = new Map<string, Hit>();
  add(what: string, deep: number, part: string, x: number, y: number, z: number): void {
    if (!(deep > 0.0015)) return;
    const h = this.worst.get(what);
    if (!h) this.worst.set(what, { what, deep, part, at: [x, y, z] });
    else if (deep > h.deep) {
      h.deep = deep;
      h.part = part;
      h.at = [x, y, z];
    }
  }
  list(): Hit[] {
    return [...this.worst.values()];
  }
}

/**
 * A thin flat thing, as a frame (origin, u along, v up, n through it): how far the skin goes out on the far side of it, wherever its edges
 * cross it at a place that is `solid`: so far from its nearest edge (above 0), for a sleeve that brushes the edge is no deeper in it than that. Only
 * what hangs on the same joints as the crossing counts.
 */
export function cross(
  f: Flesh,
  o: THREE.Vector3,
  u: THREE.Vector3,
  v: THREE.Vector3,
  n: THREE.Vector3,
  solid: (u: number, v: number) => number,
  what: string,
  hits: Hits,
): void {
  const { at, edges, bone, names } = f,
    d = (i: number): number => (at[i]! - o.x) * n.x + (at[i + 1]! - o.y) * n.y + (at[i + 2]! - o.z) * n.z;
  let min = 9,
    max = -9;
  for (let i = 0; i < 8; i++) {
    const q = ((i & 1 ? f.hi.x : f.lo.x) - o.x) * n.x + ((i & 2 ? f.hi.y : f.lo.y) - o.y) * n.y + ((i & 4 ? f.hi.z : f.lo.z) - o.z) * n.z;
    min = Math.min(min, q);
    max = Math.max(max, q);
  }
  if (min > 0 || max < 0) return;
  const where = new Map<number, [number, number, number, number]>();
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e]! * 3,
      b = edges[e + 1]! * 3,
      p = d(a),
      q = d(b);
    if (p * q >= 0) continue;
    const k = p / (p - q),
      x = at[a]! + (at[b]! - at[a]!) * k,
      y = at[a + 1]! + (at[b + 1]! - at[a + 1]!) * k,
      z = at[a + 2]! + (at[b + 2]! - at[a + 2]!) * k;
    const deep = solid((x - o.x) * u.x + (y - o.y) * u.y + (z - o.z) * u.z, (x - o.x) * v.x + (y - o.y) * v.y + (z - o.z) * v.z);
    if (deep <= 0) continue;
    for (const i of [a, b]) if (deep > (where.get(bone[i / 3]!)?.[3] ?? 0)) where.set(bone[i / 3]!, [x, y, z, deep]);
  }
  // The lesser side of each part is the one that went through.
  for (const [j, [x, y, z, deep]] of where) {
    let over = 0,
      under = 0;
    for (let i = 0; i < f.count; i++) {
      if (bone[i] !== j) continue;
      const q = d(i * 3);
      if (q > over) over = q;
      else if (-q > under) under = -q;
    }
    hits.add(what, Math.min(over, under, deep), names[j]!, x, y, z);
  }
}

/** How hand and rat lie against each other: nearest distance of skin to skin (below 0: in it), and where the hand has hold of it. */
export interface Touch {
  gap: number;
  deep: number;
  part: string;
  on: string;
  /** Corners of the hand within reach of the fur: under the middle of the body, and beside or over it; and which parts of the hand they belong to. */
  under: number;
  beside: number;
  parts: string[];
}
const REACH = 0.009,
  /** Farther from the nearest corner of the rat than this says nothing about which side of the skin it is on, so nothing is ever found deeper. */
  SIDE = 0.022,
  cells = new Map<number, number[]>(),
  cell = (x: number, y: number, z: number): number => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
export function touch(h: Flesh, r: Flesh, middle: number): Touch | null {
  const pad = 0.04;
  if (
    h.lo.x > r.hi.x + pad ||
    h.hi.x < r.lo.x - pad ||
    h.lo.y > r.hi.y + pad ||
    h.hi.y < r.lo.y - pad ||
    h.lo.z > r.hi.z + pad ||
    h.hi.z < r.lo.z - pad
  )
    return null;
  // The rat's corners near the hand, by cubes as wide as what counts: every pair of corners would be millions a step.
  const near: number[] = [],
    whisker = r.names.map(n => n.startsWith('whisk')),
    // (Nothing is in a toe that is farther behind its skin than a toe is thick: it is past it.)
    thin = r.names.map(n => /^(toes|fingers|tail|ear)/.test(n)),
    { at: A, out: O } = r,
    { at: H } = h;
  cells.clear();
  for (let i = 0; i < r.count; i++) {
    const k = i * 3,
      x = A[k]!,
      y = A[k + 1]!,
      z = A[k + 2]!;
    if (whisker[r.bone[i]!] || x < h.lo.x - pad || x > h.hi.x + pad || y < h.lo.y - pad || y > h.hi.y + pad || z < h.lo.z - pad || z > h.hi.z + pad)
      continue;
    near.push(k);
    const c = cell(Math.floor(x / SIDE), Math.floor(y / SIDE), Math.floor(z / SIDE)),
      l = cells.get(c);
    if (l) l.push(k);
    else cells.set(c, [k]);
  }
  if (!near.length) return null;
  const t: Touch = { gap: 9, deep: 0, part: '', on: '', under: 0, beside: 0, parts: [] },
    parts = new Set<string>();
  for (let i = 0; i < h.count; i += 3) {
    const k = i * 3,
      x = H[k]!,
      y = H[k + 1]!,
      z = H[k + 2]!,
      cx = Math.floor(x / SIDE),
      cy = Math.floor(y / SIDE),
      cz = Math.floor(z / SIDE);
    let best = SIDE * SIDE,
      at = -1;
    for (let n = 0; n < 27; n++) {
      const l = cells.get(cell(cx + (n % 3) - 1, cy + (((n / 3) | 0) % 3) - 1, cz + ((n / 9) | 0) - 1));
      if (!l) continue;
      for (let m = 0; m < l.length; m++) {
        const q = l[m]!,
          a = A[q]! - x,
          b = A[q + 1]! - y,
          c = A[q + 2]! - z,
          s = a * a + b * b + c * c;
        if (s < best) {
          best = s;
          at = q;
        }
      }
    }
    if (at < 0) continue;
    best = Math.sqrt(best);
    // Which side of the skin it is on, from the normal there.
    const along = (x - A[at]!) * O[at]! + (y - A[at + 1]!) * O[at + 1]! + (z - A[at + 2]!) * O[at + 2]!,
      d = along < 0 && (along > -0.007 || !thin[r.bone[at / 3]!]) ? along : Math.max(along, best - 0.005);
    if (d < t.gap) {
      t.gap = d;
      t.deep = Math.max(0, -d);
      t.part = h.names[h.bone[i]!]!;
      t.on = r.names[r.bone[at / 3]!]!;
    }
    if (d < REACH) {
      parts.add(h.names[h.bone[i]!]!.replace(/_.*/, ''));
      if (y < middle) t.under++;
      else t.beside++;
    }
  }
  if (t.gap > 8)
    // Not that near: how far, to a few millimetres.
    for (let i = 0; i < h.count; i += 12)
      for (let m = 0; m < near.length; m += 6) {
        const q = near[m]!;
        t.gap = Math.min(t.gap, Math.hypot(A[q]! - H[i * 3]!, A[q + 1]! - H[i * 3 + 1]!, A[q + 2]! - H[i * 3 + 2]!));
      }
  t.parts = [...parts];
  return t;
}
