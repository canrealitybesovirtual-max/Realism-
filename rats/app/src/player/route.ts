/** The way a thing takes through the cage in a hand: up, over or round whatever stands there, and down again, without touching any of it. */
import { Vector3 } from 'three';
import { CAGE, D } from '../world/kinds';
import type { Placed } from '../world/layout';
import { box, lx, lz, overlap, type Box } from '../world/shapes';
import type { CageSpace } from './reach';
import { smooth } from './rig';

export interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** Grid of the search (m), and how near its two ends it may graze its neighbours, as it stands there anyway. */
const STEP = 0.03,
  RISE = 0.025,
  NEAR = 0.035,
  GRAZE = -0.004,
  /** Room it keeps elsewhere. */ ROOM = 0.004,
  /** It is only turned when it is this far from both ends. */ TURN = 0.05;
/** How many places are looked at in one frame, and in all. */
const PACE = 120,
  ENOUGH = 7000;
/** Nearer to the ground than this it goes no farther than it must: rats are about there. */
const LOW = 0.07;

const q = new Vector3();
interface Node {
  p: Vector3;
  cost: number;
  guess: number;
  back: Node | null;
  shut: boolean;
}
/** The open ends of the search, the most promising at the top of the heap. */
function push(heap: Node[], n: Node): void {
  let i = heap.push(n) - 1;
  for (let up = (i - 1) >> 1; i > 0 && heap[up]!.guess > n.guess; up = (i - 1) >> 1) {
    heap[i] = heap[up]!;
    i = up;
  }
  heap[i] = n;
}
function pop(heap: Node[]): Node {
  const top = heap[0]!,
    n = heap.pop()!;
  for (let i = 0; heap.length; ) {
    let k = 2 * i + 1;
    if (k + 1 < heap.length && heap[k + 1]!.guess < heap[k]!.guess) k++;
    if (k >= heap.length || heap[k]!.guess >= n.guess) {
      heap[i] = n;
      break;
    }
    heap[i] = heap[k]!;
    i = k;
  }
  return top;
}

/** The solid parts of a thing, wherever it is held. */
export class Shape {
  private readonly parts: readonly { u: number; y: number; w: number; box: Box }[];
  /** How far it reaches about its upright and up and down from its foot, however it is turned. */
  private wide = 0;
  private low = 0;
  private high = 0;
  constructor(
    private readonly space: CageSpace,
    readonly of: Placed,
  ) {
    // (A ball is not in the way of rats, so it has nothing solid for them.)
    const { r } = D.ball,
      solid = of.kind === 'ball' ? [box(of.x, of.y + r, of.z, r, r, r, 0, of.item.id)] : of.boxes;
    this.parts = solid.map(b => {
      const dx = b.x - of.x,
        dz = b.z - of.z;
      this.wide = Math.max(this.wide, Math.hypot(dx, dz) + Math.hypot(b.hx, b.hz));
      this.low = Math.min(this.low, b.y - b.hy - of.y);
      this.high = Math.max(this.high, b.y + b.hy - of.y);
      return { u: dx * b.c - dz * b.s, w: dx * b.s + dz * b.c, y: b.y - of.y, box: { ...b } };
    });
  }
  at(x: number, y: number, z: number, yaw: number): readonly { box: Box }[] {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const { u, w, y: up, box } of this.parts) {
      box.x = lx(x, yaw, u, w);
      box.y = y + up;
      box.z = lz(z, yaw, u, w);
      box.yaw = yaw;
      box.c = c;
      box.s = s;
    }
    return this.parts;
  }
  /** How it stands right behind the door of the cage to go out through it, turned as little as can be and clear of what is there; null when it is too big. */
  leaves(yaw: number): Spot | null {
    const { door } = CAGE;
    let first: Spot | null = null;
    for (let k = 0; k < 13; k++) {
      const to = yaw + (((k + 1) >> 1) * (k % 2 ? 1 : -1) * Math.PI) / 12;
      let [x, bottom, top, half] = [0, Infinity, -Infinity, 0];
      for (const { box: b } of this.at(0, 0, 0, to)) {
        const ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz;
        x = Math.max(x, b.x + Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz);
        bottom = Math.min(bottom, b.y - b.hy);
        top = Math.max(top, b.y + b.hy);
        half = Math.max(half, Math.abs(b.z) + ez);
      }
      // Low, so that hand and arm have room over it, unless something stands there.
      const aside = (door.z1 - door.z0) / 2 - 0.008 - half,
        up = door.y1 - door.y0 - 0.016 - (top - bottom);
      if (aside < 0 || up < 0) continue;
      for (let y = 0; y <= up; y += 0.02)
        for (const z of [0, aside / 2, -aside / 2, aside, -aside]) {
          const at = { x: CAGE.x1 - x - 0.006, y: door.y0 + 0.008 - bottom + y, z: (door.z0 + door.z1) / 2 + z, yaw: to };
          first ??= at;
          if (this.fits(at.x, at.y, at.z, to, ROOM)) return at;
        }
    }
    return first;
  }
  /** Is there `room` all round it here, in the cage and clear of everything else in it? */
  fits(x: number, y: number, z: number, yaw: number, room: number): boolean {
    const { boxes, top, floor } = this.space,
      parts = this.at(x, y, z, yaw);
    for (const { box: b } of parts) {
      const ex = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz,
        ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz;
      if (b.x - ex < CAGE.x0 + room || b.x + ex > CAGE.x1 - room || b.z - ez < CAGE.z0 + room || b.z + ez > CAGE.z1 - room) return false;
      if (b.y + b.hy > top - room || b.y - b.hy < floor - 0.005) return false;
    }
    for (const o of boxes) {
      if (o.y - o.hy > y + this.high + 0.01 || o.y + o.hy < y + this.low - 0.01 || o.id === this.of.item.id) continue;
      const r = this.wide + o.hx + o.hz + 0.01;
      if (Math.abs(o.x - x) > r || Math.abs(o.z - z) > r) continue;
      for (const { box } of parts) if (overlap(box, o, room)) return false;
    }
    return true;
  }
}

export class Route {
  readonly points: Vector3[] = [];
  length = 0;
  /** By here it is turned as it is to be. */
  private turned = 0;
  private readonly bend: number;
  constructor(
    private readonly shape: Shape,
    private readonly from: Spot,
    private readonly to: Spot,
    /** What hangs has to come off its hooks first: so far down (m). */ private readonly dip = 0,
  ) {
    this.bend = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  }

  /** Where it is after `s` metres of the way, and how it is turned there. */
  at(s: number, out: Vector3): number {
    let left = Math.min(Math.max(s, 0), this.length);
    const { points } = this;
    for (let i = 1; i < points.length; i++) {
      const d = points[i - 1]!.distanceTo(points[i]!);
      if (left <= d || i === points.length - 1) {
        out.lerpVectors(points[i - 1]!, points[i]!, d ? left / d : 1);
        break;
      }
      left -= d;
    }
    const e = Math.min(TURN, this.turned / 2);
    return this.from.yaw + this.bend * smooth(e, Math.max(e + 0.001, this.turned - e), s);
  }

  private free(p: Vector3): boolean {
    const { from, to, shape, bend } = this,
      a = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z),
      b = Math.hypot(p.x - to.x, p.y - to.y, p.z - to.z),
      room = Math.min(a, b) < NEAR ? GRAZE : ROOM,
      ok = (yaw: number): boolean => shape.fits(p.x, p.y, p.z, yaw, room);
    if (Math.abs(bend) < 0.02) return ok(to.yaw);
    if (a < TURN && a <= b) return ok(from.yaw);
    if (b < TURN) return ok(to.yaw);
    return ok(from.yaw) && ok(from.yaw + bend / 2) && ok(to.yaw);
  }
  private clear(a: Vector3, b: Vector3): boolean {
    const n = Math.max(1, Math.ceil(a.distanceTo(b) / 0.012));
    for (let i = 1; i <= n; i++) if (!this.free(q.lerpVectors(a, b, i / n))) return false;
    return true;
  }

  /** Looks for the way, a few places a frame. True when there is one. */
  *find(): Generator<void, boolean> {
    const { from, to, points, bend } = this,
      A = new Vector3(from.x, from.y - this.dip, from.z),
      B = new Vector3(to.x, to.y - this.dip, to.z);
    points.length = 0;
    if (Math.abs(bend) >= 0.02 && A.distanceTo(B) < 4 * TURN) {
      // It hardly leaves its place but is turned: lifted straight up for that, and set down again.
      for (let h = 2 * TURN + 0.01; h < 0.32; h += 0.02) {
        const top = new Vector3((A.x + B.x) / 2, Math.max(A.y, B.y) + h, (A.z + B.z) / 2);
        if (!this.clear(A, top) || !this.clear(top, B)) continue;
        points.push(A, top, B);
        return this.done();
      }
      return false;
    }
    const nodes = new Map<number, Node | null>(),
      open: Node[] = [{ p: A, cost: 0, guess: A.distanceTo(B), back: null, shut: false }],
      low = from.y + LOW;
    let looked = 0;
    while (open.length) {
      const n = pop(open);
      if (n.shut) continue;
      n.shut = true;
      if (n.p.distanceTo(B) < 0.05 && this.clear(n.p, B)) {
        points.push(B);
        for (let k: Node | null = n; k; k = k.back) points.push(k.p);
        points.reverse();
        this.straighten();
        return this.done();
      }
      const [ci, cj, ck] = [Math.round((n.p.x - A.x) / STEP), Math.round((n.p.y - A.y) / RISE), Math.round((n.p.z - A.z) / STEP)];
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++) {
            if (!i && !j && !k) continue;
            const key = (ci + i + 64) * 16384 + (cj + j + 64) * 128 + (ck + k + 64);
            let m = nodes.get(key);
            if (m === null) continue;
            if (!m) {
              const p = new Vector3(A.x + (ci + i) * STEP, A.y + (cj + j) * RISE, A.z + (ck + k) * STEP);
              if (++looked % PACE === 0) yield;
              if (looked > ENOUGH) return false;
              m = this.free(p) ? { p, cost: Infinity, guess: Infinity, back: null, shut: false } : null;
              nodes.set(key, m);
              if (!m) continue;
            }
            const cost = n.cost + n.p.distanceTo(m.p) * (m.p.y < low && (i || k) ? 1.8 : 1);
            if (cost >= m.cost - 1e-6 || !this.free(q.lerpVectors(n.p, m.p, 0.5))) continue;
            m.cost = cost;
            m.guess = cost + m.p.distanceTo(B);
            m.back = n;
            m.shut = false;
            push(open, m);
          }
    }
    return false;
  }
  /** Leaves out the corners of the search that are none of the way. */
  private straighten(): void {
    const { points } = this;
    for (let i = 0; i + 2 < points.length; ) {
      let j = Math.min(points.length - 1, i + 12);
      while (j > i + 1 && !this.clear(points[i]!, points[j]!)) j--;
      points.splice(i + 1, j - i - 1);
      i++;
    }
  }
  private done(): boolean {
    const { points, dip, from, to } = this;
    if (dip) {
      points.unshift(new Vector3(from.x, from.y, from.z));
      points.push(new Vector3(to.x, to.y, to.z));
    }
    this.length = 0;
    for (let i = 1; i < this.points.length; i++) this.length += this.points[i - 1]!.distanceTo(this.points[i]!);
    this.turned = this.length;
    return true;
  }
  /** And straight on from there. */
  on(p: Vector3): void {
    this.length += this.points[this.points.length - 1]!.distanceTo(p);
    this.points.push(p);
  }
}
