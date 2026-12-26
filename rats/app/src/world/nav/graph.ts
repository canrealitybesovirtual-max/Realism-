import { Vector3 } from 'three';
import type { NavHit, NavOptions, PathJob, PathStep, Rng, SurfaceKind } from '../../core/types';
import { Crowd, type Patch } from './patch';

export type Move = 'jump' | 'drop' | 'squeeze' | 'climb' | 'walk';
/** A point passed on the way; `how` it is reached going a -> b, `back` going b -> a. */
export interface Via {
  pos: Vector3;
  normal: Vector3;
  surface: SurfaceKind;
  how: PathStep['how'];
  back: PathStep['how'];
}
/** One way across from a spot on one patch to a spot on another. */
export interface Link {
  a: Patch;
  ua: number;
  va: number;
  b: Patch;
  ub: number;
  vb: number;
  how: Move;
  len: number;
  cost: number;
  via: Via[];
  /** Top of a rim it leads over (m), NaN when there is none. */
  over: number;
  climb: boolean;
  next: Link | null;
  to: number;
}

const CLIMB_COST = 1.7;
/** Half the width a small pup squeezes through (m). */
const PUP = 0.016;
/** Leaning the search toward the goal: at worst this much longer a way, for a third of the cells looked at. */
const LEAN = 1.12;
/** What setting out (finding both ends, looking straight across) counts for in cells looked at. */
const SET_OUT = 60;
const uvA = { u: 0, v: 0 },
  uvB = { u: 0, v: 0 },
  uvT = { u: 0, v: 0 };
const pb = new Vector3();

/** Everything a rat can walk on in one zone: patches, the links between them, and A* over both. */
export class Graph {
  readonly patches: Patch[] = [];
  private nodes = 0;
  private links: (Link | null)[] = [];
  private g = new Float32Array(0);
  private stamp = new Int32Array(0);
  private from = new Int32Array(0);
  private closed = new Uint8Array(0);
  private viaLink: (Link | null)[] = [];
  private mark = 0;
  private owner = new Int16Array(0);
  private heapN = 0;
  private heapK = new Int32Array(4096);
  private heapF = new Float32Array(4096);
  private readonly crowd = new Crowd();
  private readonly pool: PathStep[] = [];
  private readonly out: PathStep[] = [];
  private pu = new Float32Array(1024);
  private pv = new Float32Array(1024);
  private pn = 0;
  private readonly chainN: number[] = [];
  private readonly chainL: (Link | null)[] = [];
  // The search under way; it may be spread over several steps.
  private active: PathJob | null = null;
  private round: Crowd | null = null;
  private soft: Float32Array | null = null;
  private a!: Patch;
  private b!: Patch;
  private readonly S = { u: 0, v: 0 };
  private readonly T = { u: 0, v: 0 };
  private start = 0;
  private goal = 0;

  add(p: Patch): Patch {
    p.base = this.nodes;
    this.nodes += p.nx * p.ny;
    this.patches.push(p);
    return p;
  }
  /** Call once after the last patch, before links. */
  seal(): void {
    this.g = new Float32Array(this.nodes);
    this.stamp = new Int32Array(this.nodes);
    this.from = new Int32Array(this.nodes);
    this.closed = new Uint8Array(this.nodes);
    this.links = new Array<Link | null>(this.nodes).fill(null);
    this.viaLink = new Array<Link | null>(this.nodes).fill(null);
    this.owner = new Int16Array(this.nodes);
    this.patches.forEach((p, i) => this.owner.fill(i, p.base, p.base + p.nx * p.ny));
  }

  /** Join two spots both ways. Fails (false) when either end has no room to stand. */
  link(
    a: Patch,
    ua: number,
    va: number,
    b: Patch,
    ub: number,
    vb: number,
    how: Move,
    opt: { via?: Via[]; over?: number; back?: Move; climb?: boolean; room?: number; slack?: number } = {},
  ): boolean {
    uvA.u = ua;
    uvA.v = va;
    uvB.u = ub;
    uvB.v = vb;
    const room = opt.room ?? 0.026,
      slack = opt.slack ?? 0.03;
    if (!a.settle(uvA, a.need(room), slack) || !b.settle(uvB, b.need(room), slack)) return false;
    const via = opt.via ?? [],
      A = a.world(uvA.u, uvA.v, new Vector3()),
      B = b.world(uvB.u, uvB.v, new Vector3());
    let len = 0;
    const last = A.clone();
    for (const p of via) {
      len += last.distanceTo(p.pos);
      last.copy(p.pos);
    }
    len += last.distanceTo(B);
    const extra: Record<Move, number> = { jump: 0.12 + len * 0.4, drop: 0.07, squeeze: 0.03, climb: 0.05 + len * 0.5, walk: 0 },
      back = opt.back ?? how,
      over = opt.over ?? NaN,
      climb = opt.climb ?? false;
    const mk = (p: Patch, u: number, v: number, q: Patch, s: number, t: number, h: Move, list: Via[]): void => {
      const k = p.base + p.cellAt(u, v),
        l: Link = {
          a: p,
          ua: u,
          va: v,
          b: q,
          ub: s,
          vb: t,
          how: h,
          len,
          cost: len + extra[h],
          via: list,
          over,
          climb,
          next: this.links[k]!,
          to: q.base + q.cellAt(s, t),
        };
      this.links[k] = l;
    };
    mk(a, uvA.u, uvA.v, b, uvB.u, uvB.v, how, via);
    mk(
      b,
      uvB.u,
      uvB.v,
      a,
      uvA.u,
      uvA.v,
      back,
      [...via].reverse().map(v => ({ ...v, how: v.back, back: v.how })),
    );
    return true;
  }

  private main = new Uint8Array(0);
  /** Marks everything a grown rat can get to from a decent stretch of open ground; pockets cut off by furniture are left out. */
  survey(ground: Patch, enough: number): void {
    const { base, clr } = ground;
    const seen = new Uint8Array(this.nodes);
    const part = new Int32Array(this.nodes);
    this.main = new Uint8Array(this.nodes);
    for (let c = 0; c < clr.length; c++) {
      if (seen[base + c] || clr[c]! < 0.03) continue;
      seen[base + c] = 1;
      part[0] = base + c;
      const size = this.spread(seen, part, 1, 0.03, 0);
      let area = 0;
      for (let i = 0; i < size; i++) if (part[i]! >= base && part[i]! < base + clr.length) area++;
      if (area >= enough) for (let i = 0; i < size; i++) this.main[part[i]!] = 1;
    }
  }
  /** What not even a pup can get to is no place at all: nobody is ever set down or pushed into a pocket behind the wheel. */
  close(): void {
    const seen = this.main.slice();
    const part = new Int32Array(this.nodes);
    let size = 0;
    for (let n = 0; n < this.nodes; n++) if (seen[n]) part[size++] = n;
    this.spread(seen, part, size, PUP);
    for (const { stand, base, clr } of this.patches)
      if (stand) for (let k = 0; k < clr.length; k++) if (!seen[base + k]) clr[k] = Math.min(clr[k]!, 0);
  }
  /**
   * From the first `size` cells of `part` on to every cell not seen yet that a body of half-width `radius` gets to, beside them or over a link; a
   * link asks for `landing` of room where it ends. Adds them to `part` and returns how many there are then.
   */
  private spread(seen: Uint8Array, part: Int32Array, size: number, radius: number, landing?: number): number {
    const { links, owner, patches } = this;
    for (let at = 0; at < size; at++) {
      const n = part[at]!;
      const q = patches[owner[n]!]!;
      const { clr, nx } = q;
      const k = n - q.base;
      const i = k % nx;
      const need = q.need(radius);
      if (i > 0 && !seen[n - 1] && clr[k - 1]! >= need) seen[(part[size++] = n - 1)] = 1;
      if (i < nx - 1 && !seen[n + 1] && clr[k + 1]! >= need) seen[(part[size++] = n + 1)] = 1;
      if (k >= nx && !seen[n - nx] && clr[k - nx]! >= need) seen[(part[size++] = n - nx)] = 1;
      if (k < clr.length - nx && !seen[n + nx] && clr[k + nx]! >= need) seen[(part[size++] = n + nx)] = 1;
      for (let l = links[n] ?? null; l; l = l.next)
        if (!seen[l.to] && l.b.clr[l.to - l.b.base]! >= (landing ?? l.b.need(radius))) seen[(part[size++] = l.to)] = 1;
    }
    return size;
  }
  /** Is this spot part of the connected world? */
  open(q: Patch, u: number, v: number): boolean {
    return this.main[q.base + q.cellAt(u, v)] === 1;
  }

  /** Patch and place nearest to p with room for `radius`. */
  find(p: Vector3, uv: { u: number; v: number }, radius: number, climb: boolean, standOnly: boolean, max: number): Patch | null {
    let best = max,
      hit: Patch | null = null;
    for (const q of this.patches) {
      if (standOnly && !q.stand) continue;
      if (q.beyond(p, best)) continue;
      let d = q.locate(p, uvT);
      if (q.gait === 'climb') d += climb ? 0.008 : 0.03;
      if (d >= best) continue;
      if (q.clear(uvT.u, uvT.v) < q.need(radius)) {
        const u = uvT.u,
          v = uvT.v;
        if (!q.settle(uvT, q.need(radius), Math.min(best, 0.4))) continue;
        d += len2(uvT.u - u, uvT.v - v);
        if (d >= best) continue;
      }
      best = d;
      hit = q;
      uv.u = uvT.u;
      uv.v = uvT.v;
    }
    return hit;
  }

  hit(q: Patch, u: number, v: number, out: NavHit): void {
    q.world(u, v, out.pos);
    q.normal(u, v, out.normal);
    out.surface = q.surface;
  }

  random(rng: Rng, out: NavHit, radius: number): boolean {
    let total = 0;
    for (const q of this.patches) if (q.stand) total += weight(q);
    for (let tries = 0; tries < 40; tries++) {
      let r = rng() * total,
        pick: Patch | null = null;
      for (const q of this.patches)
        if (q.stand && (r -= weight(q)) <= 0) {
          pick = q;
          break;
        }
      if (!pick) continue;
      const u = pick.thin ? pick.lenU / 2 : rng() * pick.lenU,
        v = rng() * pick.lenV;
      if (pick.clear(u, v) < pick.room(radius) || !this.open(pick, u, v)) continue;
      this.hit(pick, u, v, out);
      return true;
    }
    return false;
  }

  path(from: Vector3, to: Vector3, o: NavOptions): PathStep[] | null {
    const { job, work } = o,
      { S, T } = this;
    if (job) {
      const mine = job.waiting && this.active === job;
      if (!mine && this.active === job) this.active = null;
      // One search at a time, and none once the work of this step is done.
      job.waiting = (!mine && !!this.active?.waiting) || (!!work && work.left <= 0);
      if (job.waiting) return null;
      if (mine) return this.pursue(o);
    }
    this.active = null;
    const a = this.find(from, S, o.radius, true, false, 0.3),
      b = a && this.find(to, T, o.radius, o.climb, false, 0.3);
    if (work) work.left -= SET_OUT;
    if (!a || !b) return null;
    const crowd = (this.round = this.crowd.set(o.avoid));
    if (a === b && a.sees(S.u, S.v, T.u, T.v, a.need(o.radius), crowd)) {
      this.out.length = 0;
      this.pn = 0;
      this.push(S.u, S.v);
      this.push(T.u, T.v);
      this.emit(a, null);
      return this.out;
    }
    this.a = a;
    this.b = b;
    this.goal = b.base + b.cellAt(T.u, T.v);
    this.start = a.base + a.cellAt(S.u, S.v);
    this.soft = crowd && crowd.spread(this.patches, this.nodes);
    this.heapN = 0;
    this.reach(this.start, -1, null, 0, ++this.mark, 0);
    return this.pursue(o);
  }
  private pursue(o: NavOptions): PathStep[] | null {
    const end = this.search(o);
    if (o.job) {
      this.active = end === 'later' ? o.job : null;
      o.job.waiting = end === 'later';
    }
    if (end !== 'found') return null;
    this.out.length = 0;
    this.trace(o.radius);
    return this.out;
  }

  // ─────────────────────────────── search
  private reach(n: number, k: number, l: Link | null, f: number, mark: number, h: number): void {
    this.stamp[n] = mark;
    this.closed[n] = 0;
    this.g[n] = f;
    this.from[n] = k;
    this.viaLink[n] = l;
    this.heapPush(n, f + h * LEAN);
  }
  private search(o: NavOptions): 'found' | 'none' | 'later' {
    const { g, stamp, closed, links, owner, patches, soft, goal, mark, a } = this,
      r = o.radius,
      dear = o.climbCost ?? CLIMB_COST,
      work = o.job ? o.work : undefined;
    this.b.world(this.T.u, this.T.v, pb);
    const gx = pb.x,
      gy = pb.y,
      gz = pb.z;
    while (this.heapN) {
      if (work && work.left <= 0) return 'later';
      const k = this.heapPop();
      if (closed[k]) continue;
      closed[k] = 1;
      if (k === goal) return 'found';
      if (work) work.left--;
      const q = patches[owner[k]!]!,
        c = k - q.base,
        nx = q.nx,
        i = c % nx,
        j = (c - i) / nx,
        need = q.need(r),
        gk = g[k]!,
        wire = q.gait === 'climb',
        step = wire ? dear : 1,
        diag = Math.sqrt(q.du * q.du + q.dv * q.dv);
      if (!wire || o.climb || q === a)
        for (let e = 0; e < 8; e++) {
          const di = DI[e]!,
            dj = DJ[e]!,
            x = i + di,
            y = j + dj;
          if (x < 0 || y < 0 || x >= nx || y >= q.ny) continue;
          const m = y * nx + x;
          if (q.clr[m]! < need) continue;
          if (di && dj && (q.clr[j * nx + x]! < need || q.clr[y * nx + i]! < need)) continue;
          const n = q.base + m;
          if (stamp[n] === mark && closed[n]) continue;
          let w = (di ? (dj ? diag : q.du) : q.dv) * step;
          if (soft) w *= 1 + soft[n]!;
          const f = gk + w;
          if (stamp[n] === mark && f >= g[n]!) continue;
          this.reach(n, k, null, f, mark, this.far(q, x, y, gx, gy, gz));
        }
      for (let l = links[k] ?? null; l; l = l.next) {
        if ((l.how === 'jump' && l.len > o.jump) || (l.how === 'drop' && l.len > Math.max(o.jump * 1.5, 0.16))) continue;
        if (l.climb && !o.climb && l.a !== a) continue;
        if (l.b.gait === 'climb' && !o.climb) continue;
        const n = l.to;
        if (stamp[n] === mark && closed[n]) continue;
        const f = gk + (l.climb ? (l.cost * dear) / CLIMB_COST : l.cost);
        if (stamp[n] === mark && f >= g[n]!) continue;
        const m = n - l.b.base,
          x = m % l.b.nx;
        this.reach(n, k, l, f, mark, this.far(l.b, x, (m - x) / l.b.nx, gx, gy, gz));
      }
    }
    return 'none';
  }
  private far(q: Patch, i: number, j: number, gx: number, gy: number, gz: number): number {
    const u = (i + 0.5) * q.du,
      v = (j + 0.5) * q.dv;
    const dx = q.o.x + q.u.x * u + q.v.x * v - gx,
      dy = q.o.y + q.u.y * u + q.v.y * v - gy,
      dz = q.o.z + q.u.z * u + q.v.z * v - gz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  private heapPush(k: number, f: number): void {
    if (this.heapN === this.heapK.length) {
      const a = new Int32Array(this.heapN * 2),
        b = new Float32Array(this.heapN * 2);
      a.set(this.heapK);
      b.set(this.heapF);
      this.heapK = a;
      this.heapF = b;
    }
    const K = this.heapK,
      F = this.heapF;
    let i = this.heapN++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p]! <= f) break;
      K[i] = K[p]!;
      F[i] = F[p]!;
      i = p;
    }
    K[i] = k;
    F[i] = f;
  }
  private heapPop(): number {
    const K = this.heapK,
      F = this.heapF,
      top = K[0]!,
      n = --this.heapN,
      k = K[n]!,
      f = F[n]!;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && F[c + 1]! < F[c]!) c++;
      if (F[c]! >= f) break;
      K[i] = K[c]!;
      F[i] = F[c]!;
      i = c;
    }
    K[i] = k;
    F[i] = f;
    return top;
  }

  // ─────────────────────────────── result
  private trace(radius: number): void {
    const { goal, start, a, S, T, round: crowd, chainN: N, chainL: L } = this;
    N.length = L.length = 0;
    for (let k = goal; ; k = this.from[k]!) {
      N.push(k);
      L.push(this.viaLink[k]!);
      if (k === start) break;
    }
    let q = a,
      arrived: Link | null = null;
    this.pn = 0;
    this.push(S.u, S.v);
    for (let i = N.length - 2; i >= 0; i--) {
      const l = L[i]!;
      if (l) {
        this.push(l.ua, l.va);
        this.straighten(q, radius, crowd);
        // Over a rod it goes straight, not some steps along it first.
        if (q.thin && arrived && this.pn === 2 && Math.abs(this.pv[1]! - this.pv[0]!) < 0.07) {
          this.pv[0] = (this.pv[0]! + this.pv[1]!) / 2;
          this.pn = 1;
        }
        this.emit(q, arrived);
        q = l.b;
        arrived = l;
        this.pn = 0;
        this.push(l.ub, l.vb);
        continue;
      }
      const c = N[i]! - q.base,
        x = c % q.nx;
      this.push(q.thin ? q.lenU / 2 : (x + 0.5) * q.du, ((c - x) / q.nx + 0.5) * q.dv);
    }
    this.push(T.u, T.v);
    this.straighten(q, radius, crowd);
    this.emit(q, arrived);
  }
  private push(u: number, v: number): void {
    if (this.pn === this.pu.length) {
      const a = new Float32Array(this.pn * 2),
        b = new Float32Array(this.pn * 2);
      a.set(this.pu);
      b.set(this.pv);
      this.pu = a;
      this.pv = b;
    }
    this.pu[this.pn] = u;
    this.pv[this.pn++] = v;
  }
  /** Pull the cell path taut, then round its corners. */
  private straighten(q: Patch, radius: number, crowd: Crowd | null): void {
    const U = this.pu,
      V = this.pv,
      need = q.need(radius) - 0.0005;
    let n = this.pn;
    if (n < 3) return;
    let w = 0; // index of the last kept point
    for (let i = 2; i < n; i++)
      if (!q.sees(U[w]!, V[w]!, U[i]!, V[i]!, need, crowd)) {
        w++;
        U[w] = U[i - 1]!;
        V[w] = V[i - 1]!;
      }
    w++;
    U[w] = U[n - 1]!;
    V[w] = V[n - 1]!;
    n = w + 1;
    for (let it = 0; it < 4; it++)
      for (let i = 1; i < n - 1; i++) {
        // Slide each corner toward the line between its neighbours; drop it when they see each other.
        const au = U[i - 1]!,
          av = V[i - 1]!,
          cu = U[i + 1]!,
          cv = V[i + 1]!;
        if (q.sees(au, av, cu, cv, need, crowd)) {
          for (let k = i; k < n - 1; k++) {
            U[k] = U[k + 1]!;
            V[k] = V[k + 1]!;
          }
          n--;
          i--;
          continue;
        }
        const l2 = (cu - au) ** 2 + (cv - av) ** 2 || 1,
          t = Math.min(Math.max(((U[i]! - au) * (cu - au) + (V[i]! - av) * (cv - av)) / l2, 0), 1);
        for (let f = 0.6; f > 0.05; f *= 0.5) {
          const u = U[i]! + (au + (cu - au) * t - U[i]!) * f,
            v = V[i]! + (av + (cv - av) * t - V[i]!) * f;
          if (q.sees(au, av, u, v, need, crowd) && q.sees(u, v, cu, cv, need, crowd)) {
            U[i] = u;
            V[i] = v;
            break;
          }
        }
      }
    // Corner cutting (up to 3 cm each side) turns sharp bends into arcs a body can follow.
    for (let pass = 0; pass < 2; pass++)
      for (let i = n - 2; i > 0; i--) {
        const lu = U[i - 1]! - U[i]!,
          lv = V[i - 1]! - V[i]!,
          ru = U[i + 1]! - U[i]!,
          rv = V[i + 1]! - V[i]!,
          ll = len2(lu, lv),
          rl = len2(ru, rv);
        if (ll < 0.012 || rl < 0.012 || (lu * ru + lv * rv) / (ll * rl) < -0.98) continue;
        const cut = Math.min(0.03 / (pass + 1), ll * 0.35, rl * 0.35),
          p0 = U[i]! + (lu / ll) * cut,
          p1 = V[i]! + (lv / ll) * cut,
          r0 = U[i]! + (ru / rl) * cut,
          r1 = V[i]! + (rv / rl) * cut;
        if (!q.sees(p0, p1, r0, r1, need, crowd)) continue;
        this.pn = n;
        this.push(0, 0);
        for (let k = n; k > i; k--) {
          this.pu[k] = this.pu[k - 1]!;
          this.pv[k] = this.pv[k - 1]!;
        }
        this.pu[i] = p0;
        this.pv[i] = p1;
        this.pu[i + 1] = r0;
        this.pv[i + 1] = r1;
        n++;
        if (this.pu !== U) {
          this.pn = n;
          return;
        }
      }
    this.pn = n;
  }
  private step(): PathStep {
    const i = this.out.length;
    let s = this.pool[i];
    if (!s) this.pool.push((s = { pos: new Vector3(), normal: new Vector3(), surface: 'floor', how: 'walk' }));
    s.over = NaN;
    this.out.push(s);
    return s;
  }
  private emit(q: Patch, arrived: Link | null): void {
    if (arrived)
      for (const v of arrived.via) {
        const s = this.step();
        s.pos.copy(v.pos);
        s.normal.copy(v.normal);
        s.surface = v.surface;
        s.how = v.how;
      }
    for (let i = 0; i < this.pn; i++) {
      const u = this.pu[i]!,
        v = this.pv[i]!;
      if (i > 0) {
        const pu = this.pu[i - 1]!,
          pv = this.pv[i - 1]!,
          d = len2(u - pu, v - pv);
        if (d < 1e-4) continue;
        // Follow soft ground closely; flat ground needs corners only.
        const n = q.height ? Math.ceil(d / 0.05) : 1;
        for (let k = 1; k < n; k++) this.put(q, pu + ((u - pu) * k) / n, pv + ((v - pv) * k) / n, q.gait);
      }
      const s = this.put(q, u, v, i === 0 && arrived ? arrived.how : q.gait);
      if (i === 0 && arrived) s.over = arrived.over;
    }
  }
  private put(q: Patch, u: number, v: number, how: PathStep['how']): PathStep {
    const s = this.step();
    q.world(u, v, s.pos);
    q.normal(u, v, s.normal);
    s.surface = q.surface;
    s.how = how;
    return s;
  }
}

const DI = [1, -1, 0, 0, 1, 1, -1, -1],
  DJ = [0, 0, 1, -1, 1, -1, 1, -1];
const len2 = (x: number, y: number): number => Math.sqrt(x * x + y * y);
const weight = (q: Patch): number => q.free * q.du * q.dv * (q.thin ? 0.6 : 1);
