import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Curve,
  CylinderGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Matrix4,
  Path,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** Shapes the things are made of. Everything has softened edges: nothing real has a perfectly sharp one. */
let fine = 1;
/** Coarser curves for weak devices: set before building, 1 = full detail. */
export const setDetail = (k: number): void => {
  fine = k;
};
const cut = (n: number, least: number): number => Math.max(least, Math.round(n * fine));

/** Steps for a curve that will be seen close: `n` at full detail. */
export const steps = (n: number, least = 12): number => cut(n, least);

export const rbox = (w: number, h: number, d: number, r = 0.0016, seg = 2): BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, cut(seg, 1), Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const moved = (g: BufferGeometry, x: number, y: number, z: number, m?: Matrix4): BufferGeometry => {
  if (m) g.applyMatrix4(m);
  return g.translate(x, y, z);
};
export const rod = (r: number, len: number, seg = 14): BufferGeometry => new CylinderGeometry(r, r, len, cut(seg, 6), 1);

/** Turned profile from [radius, height] pairs, corners rounded by the caller's points. Normals are smooth except across sharp steps. */
export function turned(pts: readonly (readonly [number, number])[], seg = 40): BufferGeometry {
  return new LatheGeometry(
    pts.map(([r, y]) => new Vector2(Math.max(r, 1e-5), y)),
    cut(seg, 10),
  );
}
/** Rounded corner points for a lathe profile: arc from angle a0 to a1 (radians) about (cx, cy). */
export const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n = 5): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });

export const pipe = (pts: readonly (readonly [number, number, number])[], r: number, seg = 24, sides = 10): BufferGeometry =>
  new TubeGeometry(
    new CatmullRomCurve3(
      pts.map(p => new Vector3(...p)),
      false,
      'catmullrom',
      0.5,
    ),
    cut(seg, 4),
    r,
    cut(sides, 4),
  );
export function loop(points: readonly Vector3[], r: number, sides = 7): BufferGeometry {
  return new TubeGeometry(new CatmullRomCurve3([...points], true, 'catmullrom', 0.5), cut(points.length * 2, 8), r, cut(sides, 4), true);
}

/** Rounded rectangle outline, optionally with an arched doorway cut out, extruded to a board. Lies in XY, thickness along Z, centred. */
export function board(
  w: number,
  h: number,
  t: number,
  r: number,
  door?: { x: number; w: number; h: number; y: number },
  bevel = 0.0013,
): BufferGeometry {
  const s = new Shape(),
    x = w / 2,
    y = h / 2,
    b = bevel;
  rounded(s, x - b, y - b, Math.max(r - b, 0.0004));
  if (door) {
    const q = new Path(),
      dw = door.w / 2 + b,
      top = door.h - door.w / 2,
      y0 = door.y - h / 2;
    q.moveTo(door.x - dw, y0 + 0.004);
    q.quadraticCurveTo(door.x - dw, y0 - b, door.x - dw + 0.005, y0 - b);
    q.lineTo(door.x + dw - 0.005, y0 - b);
    q.quadraticCurveTo(door.x + dw, y0 - b, door.x + dw, y0 + 0.004);
    q.lineTo(door.x + dw, y0 + top);
    const n = cut(28, 8);
    for (let i = 1; i <= n; i++) q.lineTo(door.x + Math.cos((i / n) * Math.PI) * dw, y0 + top + Math.sin((i / n) * Math.PI) * dw);
    q.closePath();
    s.holes.push(q);
  }
  const g = new ExtrudeGeometry(s, {
    depth: t - 2 * b,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: cut(3, 1),
    curveSegments: cut(5, 3),
  });
  return rounder(g).translate(0, 0, -(t - 2 * b) / 2);
}
function rounded(s: Shape, x: number, y: number, r: number): void {
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, 1.5 * Math.PI, false);
}
export function outline(points: readonly (readonly [number, number])[], t: number, bevel = 0.0013): BufferGeometry {
  const s = new Shape(points.map(p => new Vector2(p[0], p[1])));
  const g = new ExtrudeGeometry(s, {
    depth: t - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: cut(3, 1),
    curveSegments: cut(8, 4),
  });
  return rounder(g).translate(0, 0, -(t - 2 * bevel) / 2);
}
/** An extruded shape comes with hard facets: smooths its bevels and curved edges, and leaves the two faces and true corners crisp. */
function rounder(g: BufferGeometry): BufferGeometry {
  const P = g.attributes.position!;
  const N = g.attributes.normal!;
  const at = new Map<string, number[]>();
  const key = (i: number): string => `${Math.round(P.getX(i) * 2e5)},${Math.round(P.getY(i) * 2e5)},${Math.round(P.getZ(i) * 2e5)}`;
  for (let i = 0; i < P.count; i++) {
    const k = key(i);
    const list = at.get(k);
    if (list) list.push(i);
    else at.set(k, [i]);
  }
  const old = N.clone();
  const n = new Vector3();
  const m = new Vector3();
  const sum = new Vector3();
  for (const list of at.values()) {
    for (const i of list) {
      n.fromBufferAttribute(old, i);
      if (Math.abs(n.z) > 0.999) continue;
      sum.set(0, 0, 0);
      let face = false;
      for (const j of list) {
        m.fromBufferAttribute(old, j);
        if (m.dot(n) < 0.64) continue;
        // The flat face counts once, however many triangles of it meet here.
        const flat = Math.abs(m.z) > 0.999;
        if (!flat || !face) sum.add(m);
        face ||= flat;
      }
      sum.normalize();
      N.setXYZ(i, sum.x, sum.y, sum.z);
    }
  }
  return g;
}

/** Smooth value noise for shaping geometry (the shader has its own). */
export function noise3(x: number, y: number, z: number): number {
  const h = (a: number, b: number, c: number): number => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    f = (t: number): number => t * t * (3 - 2 * t),
    u = f(x - i),
    v = f(y - j),
    w = f(z - k),
    mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  return (
    mix(
      mix(mix(h(i, j, k), h(i + 1, j, k), u), mix(h(i, j + 1, k), h(i + 1, j + 1, k), u), v),
      mix(mix(h(i, j, k + 1), h(i + 1, j, k + 1), u), mix(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v),
      w,
    ) *
      2 -
    1
  );
}
/** Push every vertex by a function of its place, then work out normals again. */
export function shaped(g: BufferGeometry, f: (p: Vector3, i: number) => void, weld = false): BufferGeometry {
  if (weld) {
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g = mergeVertices(g, 1e-6);
  }
  const P = g.attributes.position!,
    p = new Vector3();
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i);
    f(p, i);
    P.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}
export const blob = (r: number, detail: number): BufferGeometry => shaped(new IcosahedronGeometry(r, detail), () => undefined, true);

/** Grid of (nu+1) x (nv+1) points from a function; smooth normals. `closed` joins the V ends without a seam in the shading. */
export function sheet(nu: number, nv: number, f: (u: number, v: number, out: Vector3) => void, closed = false): BufferGeometry {
  const g = new BufferGeometry(),
    P = new Float32Array((nu + 1) * (nv + 1) * 3),
    U = new Float32Array((nu + 1) * (nv + 1) * 2),
    I: number[] = [],
    p = new Vector3();
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const k = j * (nu + 1) + i;
      f(i / nu, j / nv, p);
      p.toArray(P, k * 3);
      U[k * 2] = i / nu;
      U[k * 2 + 1] = j / nv;
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const k = j * (nu + 1) + i;
      I.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1);
    }
  g.setAttribute('position', new BufferAttribute(P, 3));
  g.setAttribute('uv', new BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  if (closed) {
    const N = g.attributes.normal!,
      a = new Vector3(),
      b = new Vector3();
    for (let i = 0; i <= nu; i++) {
      const k = nv * (nu + 1) + i;
      a.fromBufferAttribute(N, i).add(b.fromBufferAttribute(N, k)).normalize();
      N.setXYZ(i, a.x, a.y, a.z);
      N.setXYZ(k, a.x, a.y, a.z);
    }
  }
  return g;
}

/** One strand of a twisted cord round a centre line. */
class Strand extends Curve<Vector3> {
  constructor(
    private readonly line: Curve<Vector3>,
    private readonly r: number,
    private readonly turns: number,
    private readonly phase: number,
  ) {
    super();
  }
  private readonly a = new Vector3();
  private readonly side = new Vector3();
  private readonly up = new Vector3();
  override getPoint(t: number, out = new Vector3()): Vector3 {
    this.line.getPoint(t, out);
    this.line.getTangent(t, this.a);
    this.side
      .set(Math.abs(this.a.z) < 0.9 ? 0 : 1, 0, Math.abs(this.a.z) < 0.9 ? 1 : 0)
      .cross(this.a)
      .normalize();
    this.up.crossVectors(this.a, this.side);
    const w = t * this.turns * 2 * Math.PI + this.phase;
    return out.addScaledVector(this.side, Math.cos(w) * this.r).addScaledVector(this.up, Math.sin(w) * this.r);
  }
}
/** Three-strand cotton cord along a line. */
export function cord(points: readonly Vector3[], r: number, pitch: number, detail = 1): BufferGeometry[] {
  const line = new CatmullRomCurve3([...points]),
    len = line.getLength(),
    turns = len / pitch,
    seg = Math.ceil(turns * 9 * detail * (0.4 + 0.6 * fine));
  return [0, 1, 2].map(i => new TubeGeometry(new Strand(line, r * 0.53, turns, (i * 2 * Math.PI) / 3), seg, r * 0.56, cut(7, 4)));
}

/** Stretches 0..1 texture coordinates to metres: `u` and `v` are the real lengths they run over. */
export function metric(g: BufferGeometry, u: number, v: number, swap = false): BufferGeometry {
  const U = g.attributes.uv!;
  for (let i = 0; i < U.count; i++) {
    const a = U.getX(i) * u;
    const b = U.getY(i) * v;
    U.setXY(i, swap ? b : a, swap ? a : b);
  }
  return g;
}

/** Row of thread stitches along a line (0..1 gives its points), each a short bead of yarn that dips into the cloth at both ends. */
export function stitches(line: (t: number, out: Vector3) => Vector3, length: number, pitch: number, r = 0.00042): BufferGeometry {
  const count = Math.max(2, Math.round((length / pitch) * (fine < 1 ? 0.5 : 1)));
  const RINGS = 3;
  const SIDES = 3;
  const P = new Float32Array(count * RINGS * SIDES * 3);
  const I: number[] = [];
  const [p, q, along, side, up] = Array.from({ length: 5 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3];
  for (let i = 0; i < count; i++) {
    const t0 = (i + 0.16) / count;
    const t1 = (i + 0.84) / count;
    along.copy(line(t1, q)).sub(line(t0, p)).normalize();
    side.set(0, 1, 0).cross(along);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0).cross(along);
    side.normalize();
    up.crossVectors(along, side);
    for (let k = 0; k < RINGS; k++) {
      const t = k / (RINGS - 1);
      line(t0 + (t1 - t0) * t, p);
      const w = r * (k === 0 || k === RINGS - 1 ? 0.35 : 1);
      for (let s = 0; s < SIDES; s++) {
        const a = ((s + 0.5) / SIDES) * 2 * Math.PI;
        const v = (i * RINGS + k) * SIDES + s;
        q.copy(p)
          .addScaledVector(side, Math.cos(a) * w * 1.25)
          .addScaledVector(up, Math.sin(a) * w);
        q.toArray(P, v * 3);
        if (k) {
          const n = (i * RINGS + k) * SIDES + ((s + 1) % SIDES);
          I.push(v - SIDES, n - SIDES, v, n - SIDES, n, v);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
