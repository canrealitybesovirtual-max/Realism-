/**
 * Shapes of the things a rat lives among, each in its thing's own axes (origin at its foot, y up).
 * One question is asked of all of them: here is a ball P, and a point O of the same body that is known to be on the right side; where may P be?
 */

/** The ball asked about and the point it hangs from. Written by the caller, P moved by `push`. */
export const P = new Float64Array(3),
  O = new Float64Array(3);
/**
 * The spot asked about by `top`, and the highest face found there so far, in the thing's axes.
 * (Numbers handed over here instead of as arguments: this is asked a thousand times a frame and must leave no garbage.)
 */
export const T = new Float64Array(3),
  H = new Float64Array(1);
/** An upper face at height h under the spot: true, and noted, when it is within reach from above and the highest yet. */
const face = (h: number): boolean => h <= T[1]! && raise(h);
const raise = (h: number): boolean => {
  if (!(h > H[0]!)) return false;
  H[0] = h;
  return true;
};

const mid = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const EDGE = new Float64Array(3);

export interface Solid {
  /** Moves P out of the thing, back to the side O is on. True when it had to move. */
  push(r: number): boolean;
  /** Whether there is anything to stand on. */
  readonly floor: boolean;
  /** Raises H to its upper face at the spot T, if it has one there no higher than T. True when it did. */
  top(): boolean;
}

export interface Hole {
  /** Extents along the panel's two other axes. */
  readonly lo: readonly [number, number];
  readonly hi: readonly [number, number];
}
/** Extents of a panel: along the two axes that are not its normal, in the order x, y, z. */
type Two = readonly [number, number];
type Axis = 0 | 1 | 2;

/** How far inside its edge the way past a board may still cross it (m). */
const CORNER = 0.0015;
const out = (x: number, way: number, a: number, b: number): boolean => (x < a && way < a + CORNER) || (x > b && way > b - CORNER);

/** A flat board, `half` thick to each side of the plane `axis = c`. It may have an opening, or be a round disc. */
export class Panel implements Solid {
  private readonly i: Axis;
  private readonly j: Axis;
  readonly floor: boolean;
  constructor(
    private readonly axis: Axis,
    private readonly c: number,
    private readonly half: number,
    private readonly lo: Two,
    private readonly hi: Two,
    private readonly hole: Hole | null = null,
    /** Radius, when it is a disc in the middle of its extents. */
    private readonly round = 0,
  ) {
    this.i = axis === 0 ? 1 : 0;
    this.j = axis === 2 ? 1 : 2;
    this.floor = axis === 1;
  }
  top(): boolean {
    const { lo, hi } = this;
    return T[0]! > lo[0] && T[0]! < hi[0] && T[2]! > lo[1] && T[2]! < hi[1] && face(this.c + this.half);
  }
  push(r: number): boolean {
    const { axis: k, c, half, lo, hi, i, j } = this,
      // (From within the doorway itself it may go either way.)
      side = (Math.abs(O[k]! - c) < half ? P[k]! : O[k]!) < c ? -1 : 1,
      d = (P[k]! - c) * side - half;
    if (d >= r) return false;
    // Where the way from O to P meets the face decides whether it goes through the board or past its edge.
    const from = (O[k]! - c) * side - half;
    let u = P[i]!,
      w = P[j]!;
    if (d < 0 && from > 0) {
      const f = from / (from - d);
      u = O[i]! + (u - O[i]!) * f;
      w = O[j]! + (w - O[j]!) * f;
    }
    if (this.round > 0) {
      const a = (lo[0] + hi[0]) / 2,
        b = (lo[1] + hi[1]) / 2;
      if ((u - a) * (u - a) + (w - b) * (w - b) >= this.round * this.round) return false;
    }
    const h = this.hole;
    if (h && u > h.lo[0] && u < h.hi[0] && w > h.lo[1] && w < h.hi[1]) return this.frame(h, d, r);
    const a = u - mid(u, lo[0], hi[0]),
      b = w - mid(w, lo[1], hi[1]);
    if (a === 0 && b === 0) {
      // One that hangs down past the edge may cut its corner a little.
      if (d < 0 && (out(P[i]!, u, lo[0], hi[0]) || out(P[j]!, w, lo[1], hi[1]))) return this.rim(r);
      P[k] = c + side * (half + r);
      return true;
    }
    return this.rim(r);
  }
  /** In the opening only its frame is in the way: above all its jambs and its lintel, never its sill. */
  private frame(h: Hole, d: number, r: number): boolean {
    const { i, j, half } = this;
    if (d < -2 * half - r) return false;
    const e = Math.max(0, Math.abs(P[this.axis]! - this.c) - half),
      room = Math.min((h.hi[0] - h.lo[0]) / 2, Math.sqrt(Math.max(0, r * r - e * e))),
      u = mid(P[i]!, h.lo[0] + room, h.hi[0] - room),
      w = Math.min(P[j]!, Math.max(h.hi[1] - room, h.lo[1]));
    if (u === P[i] && w === P[j]) return false;
    P[i] = u;
    P[j] = w;
    return true;
  }
  /** Beside the board: straight away from the nearest point of its edge. */
  private rim(r: number): boolean {
    const { axis: k, c, half, lo, hi, i, j } = this,
      a = P[i]! - mid(P[i]!, lo[0], hi[0]),
      b = P[j]! - mid(P[j]!, lo[1], hi[1]),
      s = P[k]! - c,
      e = Math.max(0, Math.abs(s) - half),
      l = Math.sqrt(a * a + b * b + e * e);
    if (l >= r || l < 1e-6) return false;
    const g = r / l - 1;
    P[i] = P[i]! + a * g;
    P[j] = P[j]! + b * g;
    if (e > 0) P[k] = P[k]! + Math.sign(s) * e * g;
    return true;
  }
}

/** A tube lying along z: height of its axis, inner and outer radius, ends. */
export class Tube implements Solid {
  /** The body stands in it: a joint at the very wall belongs inside. */
  within = false;
  readonly floor = true;
  constructor(
    readonly y: number,
    readonly inner: number,
    readonly outer: number,
    readonly z0: number,
    readonly z1: number,
    /** Too tight to turn in. */
    readonly narrow: boolean,
  ) {}
  /** Its round floor, for whoever is inside. */
  top(): boolean {
    if (T[2]! < this.z0 || T[2]! > this.z1) return false;
    const x = T[0]!,
      h = T[1]! - this.y,
      d2 = x * x + h * h;
    // (What hangs out over the rim of a wheel is not on its floor, whoever stands in it.)
    const far = this.within ? this.outer + 0.012 : this.inner;
    if (d2 > far * far || (this.within && h > 0.5 * this.inner)) return false;
    const u = Math.min(Math.abs(x), 0.96 * this.inner);
    return raise(this.y - Math.sqrt(this.inner * this.inner - u * u));
  }
  push(r: number): boolean {
    if (P[2]! < this.z0 || P[2]! > this.z1) return this.lip(r);
    const y = P[1]! - this.y,
      d = Math.sqrt(P[0]! * P[0]! + y * y),
      to = this.inside() ? Math.min(d, Math.max(this.inner - r, 0)) : Math.max(d, this.outer + r);
    if (to === d) return false;
    const g = to / Math.max(d, 1e-5);
    P[0] = P[0]! * g;
    P[1] = this.y + y * g;
    return true;
  }
  /** Which side of the wall the way from O leads to. */
  private inside(): boolean {
    let x = O[0]!,
      y = O[1]! - this.y;
    const z = O[2]!;
    if (z < this.z0 || z > this.z1) {
      // From in front of a mouth: what counts is where it enters.
      const f = ((z < this.z0 ? this.z0 : this.z1) - z) / (P[2]! - z);
      x += (P[0]! - x) * f;
      y += (P[1]! - this.y - y) * f;
    }
    const d = Math.sqrt(x * x + y * y),
      loose = this.within ? 0.004 : 0;
    if (d > this.inner && d < this.outer + loose) return this.within;
    return d <= this.inner;
  }
  /** Just past an end: round the edge of the wall. */
  private lip(r: number): boolean {
    const z = P[2]! < this.z0 ? this.z0 : this.z1,
      e = P[2]! - z;
    if (Math.abs(e) >= r) return false;
    const y = P[1]! - this.y,
      d = Math.sqrt(P[0]! * P[0]! + y * y),
      n = mid(d, this.inner, this.outer),
      a = d - n,
      l = Math.sqrt(a * a + e * e);
    if (l >= r || l < 1e-6 || d < 1e-5) return false;
    const g = r / l - 1,
      s = (d + a * g) / d;
    P[0] = P[0]! * s;
    P[1] = this.y + y * s;
    P[2] = P[2]! + e * g;
    return true;
  }
}

/** Something thin that gives: its height over a point (x y z) is asked for each time. A rat is above it or below it. */
export class Field implements Solid {
  readonly floor = true;
  constructor(
    private readonly height: (at: Float64Array) => number,
    private readonly hx: number,
    private readonly z0: number,
    private readonly z1: number,
    private readonly thick: number,
    /** Nothing gets under it (soil in a box, a solid ramp's foot). */
    private readonly full = false,
  ) {}
  /** Whether a point is above or under it, and not beside it. */
  private over(at: Float64Array): boolean {
    return at[0]! >= -this.hx && at[0]! <= this.hx && at[2]! >= this.z0 && at[2]! <= this.z1;
  }
  top(): boolean {
    if (!this.over(T)) return false;
    const h = this.height(T);
    return this.full ? raise(h) : face(h);
  }
  push(r: number): boolean {
    if (!this.over(P)) return false;
    const h = this.height(P);
    if (h !== h) return false;
    let above = this.full;
    if (!above) {
      EDGE[0] = mid(O[0]!, -this.hx, this.hx);
      EDGE[2] = mid(O[2]!, this.z0, this.z1);
      above = O[1]! > this.height(EDGE) - this.thick / 2;
    }
    if (above ? P[1]! >= h + r : P[1]! <= h - this.thick - r) return false;
    P[1] = above ? h + r : h - this.thick - r;
    return true;
  }
}

/** Distance of a point from the block's skin along one axis, negative inside. */
const beyond = (p: number, c: number, h: number): number => Math.abs(p - c) - h;
export class Block implements Solid {
  readonly floor = true;
  constructor(
    private readonly x: number,
    private readonly y: number,
    private readonly z: number,
    private readonly hx: number,
    private readonly hy: number,
    private readonly hz: number,
  ) {}
  top(): boolean {
    return Math.abs(T[0]! - this.x) < this.hx && Math.abs(T[2]! - this.z) < this.hz && face(this.y + this.hy);
  }
  push(r: number): boolean {
    const { x: cx, y: cy, z: cz, hx, hy, hz } = this,
      x = beyond(P[0]!, cx, hx),
      y = beyond(P[1]!, cy, hy),
      z = beyond(P[2]!, cz, hz),
      a = Math.max(0, x),
      b = Math.max(0, y),
      c = Math.max(0, z),
      out = Math.sqrt(a * a + b * b + c * c);
    if (out >= r) return false;
    if (out > 1e-6) {
      // Outside but too near: straight away from the nearest point of its skin.
      const g = r / out - 1;
      P[0] = P[0]! + Math.sign(P[0]! - cx) * a * g;
      P[1] = P[1]! + Math.sign(P[1]! - cy) * b * g;
      P[2] = P[2]! + Math.sign(P[2]! - cz) * c * g;
      return true;
    }
    // Inside: out through the face that O is in front of.
    const fx = beyond(O[0]!, cx, hx),
      fy = beyond(O[1]!, cy, hy),
      fz = beyond(O[2]!, cz, hz);
    if (fx >= fy && fx >= fz) P[0] = cx + (O[0]! < cx ? -1 : 1) * (hx + r);
    else if (fy >= fz) P[1] = cy + (O[1]! < cy ? -1 : 1) * (hy + r);
    else P[2] = cz + (O[2]! < cz ? -1 : 1) * (hz + r);
    return true;
  }
}

/** An upright bowl: a rat may hang its head into it. */
export class Bowl implements Solid {
  readonly floor = true;
  constructor(
    private readonly r: number,
    private readonly inner: number,
    private readonly h: number,
  ) {}
  top(): boolean {
    const d = T[0]! * T[0]! + T[2]! * T[2]!;
    return d < this.r * this.r && d > this.inner * this.inner && face(this.h);
  }
  push(r: number): boolean {
    const d = Math.sqrt(P[0]! * P[0]! + P[2]! * P[2]!),
      up = Math.max(0, P[1]! - this.h);
    if (d >= this.r + r || up >= r || d < this.inner) return false;
    const e = Math.max(0, d - this.r),
      l = Math.sqrt(e * e + up * up);
    if (l >= r) return false;
    if (up > 0 && d <= this.r) {
      P[1] = this.h + r;
      return true;
    }
    const g = (this.r + Math.sqrt(r * r - up * up)) / Math.max(d, 1e-5);
    P[0] = P[0]! * g;
    P[2] = P[2]! * g;
    return true;
  }
}
