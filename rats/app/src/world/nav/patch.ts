import { Vector3 } from 'three';
import type { SurfaceKind } from '../../core/types';

export type Gait = 'walk' | 'climb' | 'squeeze';
export interface PatchSpec {
  name: string; item?: string;
  origin: Vector3; u: Vector3; v: Vector3; lenU: number; lenV: number; cell: number;
  surface: SurfaceKind; gait: Gait;
  /** Narrower than a rat: it walks the middle line along V (perches, ramps, rope, table edge). */
  thin?: boolean;
  /** Rats may stop here. Climbing surfaces and the table ledge are only for passing. */
  stand: boolean;
  /** 0..1 enclosure of a rat on this patch. */
  cover?: number;
  /** Extra height along the normal at (u, v): bedding, cloth. Read live. */
  height?: (u: number, v: number) => number;
  /** Clearance at (u, v): metres of free half-width, <= 0 blocked. */
  clear: (u: number, v: number) => number;
}

/** A flat walkable or climbable rectangle, sampled on a grid. Position = origin + u*U + v*V + height*N. */
export class Patch {
  readonly name: string; readonly item: string; readonly o: Vector3; readonly u: Vector3; readonly v: Vector3; readonly n: Vector3;
  readonly lenU: number; readonly lenV: number; readonly nx: number; readonly ny: number; readonly du: number; readonly dv: number;
  readonly surface: SurfaceKind; readonly gait: Gait; readonly thin: boolean; readonly stand: boolean; readonly cover: number;
  readonly clr: Float32Array; readonly height: ((u: number, v: number) => number) | null;
  /** First node index in its graph, and how many cells are free (for weighting random picks). */
  base = 0; free = 0;

  constructor(s: PatchSpec) {
    this.name = s.name; this.item = s.item ?? ''; this.o = s.origin; this.u = s.u; this.v = s.v; this.n = new Vector3().crossVectors(s.v, s.u).normalize();
    this.lenU = s.lenU; this.lenV = s.lenV; this.thin = s.thin ?? false;
    this.nx = Math.max(1, Math.round(s.lenU / s.cell)); this.ny = Math.max(1, Math.round(s.lenV / s.cell));
    this.du = s.lenU / this.nx; this.dv = s.lenV / this.ny;
    this.surface = s.surface; this.gait = s.gait; this.stand = s.stand; this.cover = s.cover ?? 0; this.height = s.height ?? null;
    this.clr = new Float32Array(this.nx * this.ny);
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const c = s.clear((i + 0.5) * this.du, (j + 0.5) * this.dv); this.clr[j * this.nx + i] = c; if (c > 0.02) this.free++;
    }
  }

  /** Free half-width at (u, v); outside the patch it is negative. */
  clear(u: number, v: number): number {
    const { nx, ny } = this;
    if (u < 0 || v < 0 || u > this.lenU || v > this.lenV) return -1;
    const fx = Math.min(Math.max(u / this.du - 0.5, 0), nx - 1), fy = Math.min(Math.max(v / this.dv - 0.5, 0), ny - 1);
    const i = Math.min(fx | 0, Math.max(nx - 2, 0)), j = Math.min(fy | 0, Math.max(ny - 2, 0)), a = fx - i, b = fy - j;
    const k = j * nx + i, r = nx > 1 ? 1 : 0, d = ny > 1 ? nx : 0, c = this.clr;
    return (c[k]! * (1 - a) + c[k + r]! * a) * (1 - b) + (c[k + d]! * (1 - a) + c[k + d + r]! * a) * b;
  }
  /** What a body of half-width r needs here. */
  need(r: number): number { return this.thin ? 0 : this.gait === 'squeeze' ? Math.min(r, 0.02) : r; }

  world(u: number, v: number, out: Vector3): Vector3 {
    out.copy(this.o).addScaledVector(this.u, u).addScaledVector(this.v, v);
    if (this.height) out.addScaledVector(this.n, this.height(u, v));
    return out;
  }
  normal(u: number, v: number, out: Vector3): Vector3 {
    out.copy(this.n); if (!this.height) return out;
    // Slope over a paw's reach, so single crumbs do not tilt the body.
    const e = 0.02, h = this.height, gu = (h(u + e, v) - h(u - e, v)) / (2 * e), gv = (h(u, v + e) - h(u, v - e)) / (2 * e);
    return out.addScaledVector(this.u, -gu).addScaledVector(this.v, -gv).normalize();
  }
  /** In-plane coordinates of a world point, clamped to the patch; returns its distance to the point found. */
  locate(p: Vector3, uv: { u: number; v: number }): number {
    const dx = p.x - this.o.x, dy = p.y - this.o.y, dz = p.z - this.o.z;
    const u = dx * this.u.x + dy * this.u.y + dz * this.u.z, v = dx * this.v.x + dy * this.v.y + dz * this.v.z, w = dx * this.n.x + dy * this.n.y + dz * this.n.z;
    uv.u = this.thin ? this.lenU / 2 : Math.min(Math.max(u, 0), this.lenU); uv.v = Math.min(Math.max(v, 0), this.lenV);
    return Math.hypot(u - uv.u, v - uv.v, w - (this.height ? this.height(uv.u, uv.v) : 0));
  }
  cellAt(u: number, v: number): number {
    const i = Math.min(Math.max(Math.floor(u / this.du), 0), this.nx - 1), j = Math.min(Math.max(Math.floor(v / this.dv), 0), this.ny - 1);
    return j * this.nx + i;
  }
  /** Nearest spot to (u, v) that is at least `need` clear, within `max` metres. Edits uv. */
  settle(uv: { u: number; v: number }, need: number, max: number): boolean {
    if (this.clear(uv.u, uv.v) >= need) return true;
    const { nx, ny, du, dv } = this, i0 = Math.floor(uv.u / du), j0 = Math.floor(uv.v / dv), rad = Math.ceil(max / Math.min(du, dv)) + 1;
    let best = max * max, bi = -1, bj = 0;
    for (let r = 0; r <= rad; r++) {
      if (bi >= 0 && (r - 1) * Math.min(du, dv) > Math.sqrt(best)) break;
      for (let j = Math.max(j0 - r, 0); j <= Math.min(j0 + r, ny - 1); j++) {
        const edge = Math.abs(j - j0) === r;
        for (let i = edge ? Math.max(i0 - r, 0) : i0 - r; i <= Math.min(i0 + r, nx - 1); i += edge ? 1 : Math.max(2 * r, 1)) {
          if (i < 0 || this.clr[j * nx + i]! < need) continue;
          const a = (i + 0.5) * du - uv.u, b = (j + 0.5) * dv - uv.v, d = a * a + b * b;
          if (d < best) { best = d; bi = i; bj = j; }
        }
      }
    }
    if (bi < 0) return false;
    uv.u = (bi + 0.5) * du; uv.v = (bj + 0.5) * dv; return true;
  }
  /** Straight line kept clear all the way? */
  sees(u0: number, v0: number, u1: number, v1: number, need: number, crowd: Crowd | null): boolean {
    const du = u1 - u0, dv = v1 - v0, len = Math.hypot(du, dv), step = Math.min(this.du, this.dv) * 0.6, n = Math.max(1, Math.ceil(len / step));
    for (let i = 0; i <= n; i++) { const t = i / n; if (this.clear(u0 + du * t, v0 + dv * t) < need) return false; }
    return !crowd || crowd.segment(this, u0, v0, u1, v1);
  }
}

/** Other rats to steer round: a soft cost, never a wall (they move, and a rat may push past). */
export class Crowd {
  private n = 0; private readonly u = new Float32Array(16); private readonly v = new Float32Array(16); private readonly r = new Float32Array(16); private patch: Patch | null = null;
  private src: { pos: Vector3; r: number }[] = [];
  private readonly uv = { u: 0, v: 0 };
  set(list: { pos: Vector3; r: number }[] | undefined): Crowd | null { this.src = list ?? []; this.patch = null; return this.src.length ? this : null; }
  private bind(p: Patch): void {
    if (this.patch === p) return;
    this.patch = p; this.n = 0;
    for (const s of this.src) if (this.n < 16 && p.locate(s.pos, this.uv) < 0.05) { this.u[this.n] = this.uv.u; this.v[this.n] = this.uv.v; this.r[this.n++] = s.r; }
  }
  cost(p: Patch, u: number, v: number): number {
    this.bind(p); let c = 0;
    for (let i = 0; i < this.n; i++) { const d = Math.hypot(u - this.u[i]!, v - this.v[i]!), r = this.r[i]!; if (d < r) c += 5 * (1 - d / r) + 1; }
    return c;
  }
  segment(p: Patch, u0: number, v0: number, u1: number, v1: number): boolean {
    this.bind(p); const du = u1 - u0, dv = v1 - v0, l2 = du * du + dv * dv || 1;
    for (let i = 0; i < this.n; i++) {
      const cu = this.u[i]!, cv = this.v[i]!, r = this.r[i]!;
      if (Math.hypot(u0 - cu, v0 - cv) < r || Math.hypot(u1 - cu, v1 - cv) < r) continue;
      const t = Math.min(Math.max(((cu - u0) * du + (cv - v0) * dv) / l2, 0), 1);
      if (Math.hypot(u0 + du * t - cu, v0 + dv * t - cv) < r * 0.95) return false;
    }
    return true;
  }
}
