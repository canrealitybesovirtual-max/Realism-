import * as THREE from 'three';
import type { GameState, NavHit, PlacedItem, RatRuntime, Surroundings, Where, World } from '../../core/types';
import { CAGE, cageFloor, cageTop, D, DECK, deckTop, DIVIDER_Z, MAZE } from '../../world/kinds';
import { PERCH_R, perches } from '../../world/layout';
import { lerp, ss } from './math';

type Axis = 0 | 1 | 2;
/** A flat sheet of something solid: normal along `axis` at `c`, half as thick as `t`, from `lo` to `hi`, perhaps with an opening. */
interface Sheet {
  axis: Axis;
  c: number;
  t: number;
  lo: readonly [number, number, number];
  hi: readonly [number, number, number];
  hole?: { lo: readonly [number, number, number]; hi: readonly [number, number, number] };
}
/** A tube lying along z: height of its axis, inner and outer radius, ends. */
interface Tube {
  y: number;
  inner: number;
  outer: number;
  z0: number;
  z1: number;
  within: boolean;
  narrow: boolean;
}
/** An upright bowl: a rat may hang its head into it. */
interface Bowl {
  r: number;
  inner: number;
  h: number;
}
interface Block {
  x: number;
  y: number;
  z: number;
  hx: number;
  hy: number;
  hz: number;
}
/** One thing with its place, and how far its parts reach from there. */
interface Solid {
  zone: Where;
  x: number;
  y: number;
  z: number;
  cos: number;
  sin: number;
  reach: number;
  /** Walled in: half its inner size and its height. The floor reaches up to the walls, though no rat can stand there. */
  room?: { x: number; z: number; h: number };
  sheets: Sheet[];
  tubes: Tube[];
  bowls: Bowl[];
  blocks: Block[];
}
interface Pole {
  a: THREE.Vector3;
  dir: THREE.Vector3;
  length: number;
  r: number;
}

const P: [number, number, number] = [0, 0, 0],
  O: [number, number, number] = [0, 0, 0];
const v = new THREE.Vector3();

/** An open box of thin walls from the ground up, by its outer size. */
function walls(hx: number, hz: number, h: number, t: number, hole?: Sheet['hole']): Sheet[] {
  const side = (axis: Axis, c: number, opening?: Sheet['hole']): Sheet => ({
    axis,
    c,
    t: t / 2,
    lo: [-hx, -0.03, -hz],
    hi: [hx, h, hz],
    ...(opening && { hole: opening }),
  });
  return [side(0, -hx + t / 2), side(0, hx - t / 2), side(2, -hz + t / 2), side(2, hz - t / 2, hole)];
}

function shape(it: PlacedItem): (Pick<Solid, 'reach'> & Partial<Solid>) | null {
  switch (it.kind) {
    case 'nestBox': {
      const n = D.nest,
        hx = n.x / 2,
        hz = n.z / 2;
      const hole = { lo: [n.holeX - n.holeW / 2, 0, 0], hi: [n.holeX + n.holeW / 2, n.holeH, 0] } as const;
      const roof: Sheet = { axis: 1, c: n.h - n.t / 2, t: n.t / 2, lo: [-hx, 0, -hz], hi: [hx, 0, hz] };
      return { reach: 0.17, room: { x: hx - n.t, z: hz - n.t, h: n.h - n.t }, sheets: [...walls(hx, hz, n.h, n.t, hole), roof] };
    }
    case 'digBox': {
      const d = D.dig,
        hx = d.x / 2,
        hz = d.z / 2;
      return { reach: 0.18, room: { x: hx - d.t, z: hz - d.t, h: d.h }, sheets: walls(hx, hz, d.h, d.t) };
    }
    case 'tunnel': {
      const t = D.tunnel;
      return { reach: 0.19, tubes: [{ y: t.r, inner: t.inner, outer: t.r, z0: -t.len / 2, z1: t.len / 2, within: false, narrow: true }] };
    }
    case 'wheel': {
      const w = D.wheel,
        z = w.w / 2;
      const back: Sheet = { axis: 2, c: -z - 0.003, t: 0.003, lo: [-w.r, w.hub - w.r, 0], hi: [w.r, w.hub + w.r, 0] };
      return {
        reach: 0.2,
        tubes: [{ y: w.hub, inner: w.r, outer: w.r + 0.005, z0: -z, z1: z, within: false, narrow: false }],
        sheets: [back],
      };
    }
    case 'chewBlock': {
      const c = D.chew;
      return { reach: 0.06, blocks: [{ x: 0, y: c.y / 2, z: 0, hx: c.x / 2, hy: c.y / 2, hz: c.z / 2 }] };
    }
    case 'foodBowl':
      return { reach: 0.06, bowls: [{ r: D.bowl.r, inner: D.bowl.inner, h: D.bowl.h }] };
    case 'lever': {
      const l = D.lever;
      return { reach: 0.07, blocks: [{ x: 0, y: l.h / 2, z: 0, hx: l.x / 2, hy: l.h / 2, hz: l.z / 2 }] };
    }
    case 'shelf': {
      const s = D.shelf;
      return { reach: 0.22, sheets: [{ axis: 1, c: -s.t / 2, t: s.t / 2, lo: [-s.x / 2, 0, 0], hi: [s.x / 2, 0, s.z] }] };
    }
    case 'gap': {
      const g = D.gap,
        d = (g.gaps[it.variant] ?? g.gaps[0]) / 2 + g.z / 2;
      return { reach: 0.28, blocks: [-d, d].map((z) => ({ x: 0, y: g.h / 2, z, hx: g.x / 2, hy: g.h / 2, hz: g.z / 2 })) };
    }
    case 'mazeWall': {
      const hx = MAZE.cell / 2 + MAZE.wallT / 2,
        t = MAZE.wallT / 2;
      return { reach: 0.08, sheets: [{ axis: 2, c: 0, t, lo: [-hx, 0, 0], hi: [hx, MAZE.wallH, 0] }] };
    }
    default:
      return null;
  }
}

/**
 * What a rat's body can feel of the place it is in: the ground under each paw, walls beside it, a perch in its grip.
 * Built from the furniture list and rebuilt when that changes; one is shared by all rats, `enter` points it at the next.
 */
export class Around implements Surroundings {
  private solids: Solid[] = [];
  private poles: Pole[] = [];
  private version = -1;
  private readonly near: Solid[] = [];
  private zone: Where = 'cage';
  private low = 0;
  private pole: Pole | null = null;
  private readonly hit: NavHit = { pos: new THREE.Vector3(), normal: new THREE.Vector3(), surface: 'bedding' };
  constructor(
    private readonly state: GameState,
    private readonly world: Pick<World, 'project' | 'version'>,
  ) {}

  private build(): void {
    const { items, housing } = this.state;
    this.version = this.world.version;
    this.solids = [];
    this.poles = [];
    const add = (zone: Where, x: number, y: number, z: number, yaw: number, s: Pick<Solid, 'reach'> & Partial<Solid>): void => {
      this.solids.push({ zone, x, y, z, cos: Math.cos(yaw), sin: Math.sin(yaw), sheets: [], tubes: [], bowls: [], blocks: [], ...s });
    };
    for (const it of items) {
      const s = shape(it);
      if (s) add(it.zone, it.x, it.y, it.z, it.yaw, s);
    }
    const c = CAGE,
      top = cageTop(housing),
      t = 0.002,
      lo = [c.x0, c.y, c.z0] as const,
      hi = [c.x1, top, c.z1] as const;
    const door = housing.doorOpen ? { hole: { lo: [0, c.door.y0, c.door.z0], hi: [0, c.door.y1, c.door.z1] } as const } : null;
    const sheets: Sheet[] = [
      { axis: 0, c: c.x0 - t, t, lo, hi },
      { axis: 0, c: c.x1 + t, t, lo, hi, ...door },
      { axis: 2, c: c.z0 - t, t, lo, hi },
      { axis: 2, c: c.z1 + t, t, lo, hi },
    ];
    if (housing.divider) sheets.push({ axis: 2, c: DIVIDER_Z, t: 0.003, lo, hi });
    if (housing.cage === 'tall')
      sheets.push({ axis: 1, c: deckTop - DECK.thick / 2, t: DECK.thick / 2, lo: [c.x0, 0, DECK.z0], hi: [c.x1, 0, DECK.z1] });
    add('cage', 0, 0, 0, 0, { reach: Infinity, sheets });
    for (const p of perches(housing)) {
      const a = new THREE.Vector3(...p.a),
        dir = new THREE.Vector3(...p.b).sub(a),
        length = dir.length();
      this.poles.push({ a, dir: dir.normalize(), length, r: PERCH_R });
    }
    this.low = cageFloor(housing);
  }

  enter(rt: RatRuntime): void {
    if (this.world.version !== this.version) this.build();
    const b = rt.body,
      z = (this.zone = rt.rat.where);
    this.near.length = 0;
    this.pole = null;
    for (const s of this.solids)
      if (s.zone === z && Math.hypot(b.pos.x - s.x, b.pos.z - s.z) < s.reach + 0.3 * rt.morph.scale) this.near.push(s);
    // One too big for the tube it stands in is squeezed, not turned inside out.
    for (const s of this.near) for (const t of s.tubes) t.within = this.inside(s, t, b.pos);
    if (z !== 'cage' || b.mode !== 'ground') return;
    for (const p of this.poles) {
      const k = v.subVectors(b.pos, p.a).dot(p.dir);
      if (k > -0.02 && k < p.length + 0.02 && v.addScaledVector(p.dir, -k).length() < p.r + 0.012) this.pole = p;
    }
  }

  private inside(s: Solid, t: Tube, p: THREE.Vector3): boolean {
    const dx = p.x - s.x,
      dz = p.z - s.z,
      w = dx * s.sin + dz * s.cos;
    return w > t.z0 - 0.06 && w < t.z1 + 0.06 && Math.hypot(dx * s.cos - dz * s.sin, p.y + 0.01 - s.y - t.y) < t.outer + 0.004;
  }

  snug(pos: THREE.Vector3, fwd: THREE.Vector3, was: THREE.Vector3, scale: number): void {
    for (const s of this.near)
      for (const t of s.tubes) {
        if (!t.within || !t.narrow) continue;
        const dx = pos.x - s.x,
          dz = pos.z - s.z,
          along = dx * s.sin + dz * s.cos,
          side = dx * s.cos - dz * s.sin;
        const deep = Math.min(along - t.z0, t.z1 - along),
          k = ss(deep, -0.03, 0.03),
          spare = t.inner - 0.028 * scale;
        if (k <= 0) continue;
        const over = (side - mid(side, -0.5 * spare, 0.5 * spare)) * k;
        pos.x -= over * s.cos;
        pos.z += over * s.sin;
        // Half its length has to fit beside the axis; which way round it lies changes only when it means to.
        const most = lerp(Math.PI / 2, Math.asin(Math.min(1, spare / (0.085 * scale))), k);
        const a = fwd.x * s.sin + fwd.z * s.cos,
          b = fwd.x * s.cos - fwd.z * s.sin,
          way = a + 0.35 * Math.sign(was.x * s.sin + was.z * s.cos) < 0 ? -1 : 1;
        const turn = Math.atan2(b, a * way),
          to = mid(turn, -most, most);
        if (to === turn) continue;
        const u = Math.sin(to),
          w = Math.cos(to) * way;
        fwd.x = u * s.cos + w * s.sin;
        fwd.z = w * s.cos - u * s.sin;
      }
  }

  ground(p: THREE.Vector3, normal: THREE.Vector3): number {
    normal.set(0, 1, 0);
    for (const s of this.near)
      for (const t of s.tubes) {
        const dx = p.x - s.x,
          dz = p.z - s.z,
          u = dx * s.cos - dz * s.sin,
          w = dx * s.sin + dz * s.cos,
          y = p.y - s.y - t.y;
        if (w < t.z0 || w > t.z1 || Math.hypot(u, y) > t.inner + 0.01 || y > 0) continue;
        const x = Math.max(-0.8 * t.inner, Math.min(0.8 * t.inner, u)),
          h = Math.sqrt(t.inner * t.inner - x * x);
        normal.set((-x / t.inner) * s.cos, h / t.inner, (x / t.inner) * s.sin);
        return s.y + t.y - h;
      }
    const h = this.hit;
    v.copy(p);
    for (const s of this.near) {
      const q = s.room;
      if (!q || p.y < s.y - 0.04 || p.y > s.y + q.h) continue;
      const dx = p.x - s.x,
        dz = p.z - s.z,
        x = dx * s.cos - dz * s.sin,
        z = dx * s.sin + dz * s.cos;
      if (Math.abs(x) > q.x || Math.abs(z) > q.z) continue;
      const a = mid(x, -q.x + 0.025, q.x - 0.025),
        b = mid(z, -q.z + 0.025, q.z - 0.025);
      v.x = s.x + a * s.cos + b * s.sin;
      v.z = s.z - a * s.sin + b * s.cos;
    }
    if (this.world.project(v, this.zone, h, 0.06) && Math.hypot(h.pos.x - v.x, h.pos.z - v.z) < 0.034 && h.normal.y > 0.7) {
      normal.copy(h.normal);
      return h.pos.y;
    }
    return NaN;
  }
  /** Nothing in a cage lies lower than its tray, whatever the way there. */
  floor(): number {
    return this.zone === 'cage' ? this.low - 0.004 : -Infinity;
  }

  grip(at: THREE.Vector3, out: number, normal: THREE.Vector3): boolean {
    const p = this.pole;
    if (!p) return false;
    const k = Math.max(0.004, Math.min(p.length - 0.004, v.subVectors(at, p.a).dot(p.dir)));
    // Sideways across the pole, toward the side the paw belongs to.
    v.set(p.dir.z, 0, -p.dir.x).normalize();
    const side = Math.sign(v.dot(normal)) || 1,
      a = out * side;
    at.copy(p.a).addScaledVector(p.dir, k);
    at.addScaledVector(v, Math.sin(a) * p.r);
    at.y += Math.cos(a) * p.r;
    normal.copy(v).multiplyScalar(Math.sin(a));
    normal.y = Math.cos(a);
    normal.normalize();
    return true;
  }
  get onPole(): boolean {
    return this.pole !== null;
  }

  push(p: THREE.Vector3, from: THREE.Vector3, r: number): boolean {
    let moved = false;
    for (const s of this.near) {
      const dx = p.x - s.x,
        dz = p.z - s.z,
        ex = from.x - s.x,
        ez = from.z - s.z;
      P[0] = dx * s.cos - dz * s.sin;
      P[1] = p.y - s.y;
      P[2] = dx * s.sin + dz * s.cos;
      O[0] = ex * s.cos - ez * s.sin;
      O[1] = from.y - s.y;
      O[2] = ex * s.sin + ez * s.cos;
      let hit = false;
      for (const q of s.sheets) if (sheet(q, r)) hit = true;
      for (const q of s.tubes) if (tube(q, r)) hit = true;
      for (const q of s.blocks) if (block(q, r)) hit = true;
      for (const q of s.bowls) if (bowl(q, r)) hit = true;
      if (!hit) continue;
      moved = true;
      p.x = s.x + P[0] * s.cos + P[2] * s.sin;
      p.y = s.y + P[1];
      p.z = s.z - P[0] * s.sin + P[2] * s.cos;
    }
    return moved;
  }
}

const mid = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const OTHER: readonly (readonly [Axis, Axis])[] = [
  [2, 1],
  [0, 2],
  [0, 1],
];

/** Ball P against a sheet, kept on the side O is on. */
function sheet(q: Sheet, r: number): boolean {
  const k = q.axis,
    [i, j] = OTHER[k]!,
    side = O[k] < q.c ? -1 : 1,
    d = (P[k] - q.c) * side - q.t;
  if (d >= r) return false;
  const h = q.hole;
  if (h && P[i] > h.lo[i] && P[i] < h.hi[i] && P[j] > h.lo[j] && P[j] < h.hi[j]) {
    // In the opening: only its frame is in the way.
    if (d < -2 * q.t - r) return false;
    const near = Math.abs(P[k] - q.c),
      half = (h.hi[i] - h.lo[i]) / 2;
    const room = Math.min(half, near > q.t ? Math.sqrt(Math.max(0, r * r - (near - q.t) ** 2)) : r);
    const a = mid(P[i], h.lo[i] + room, h.hi[i] - room),
      b = k === 1 ? P[j] : Math.min(P[j], Math.max(h.hi[j] - room, h.lo[j]));
    if (a === P[i] && b === P[j]) return false;
    P[i] = a;
    P[j] = b;
    return true;
  }
  const a = P[i] - mid(P[i], q.lo[i], q.hi[i]),
    b = P[j] - mid(P[j], q.lo[j], q.hi[j]),
    over = Math.hypot(a, b);
  if (over >= r) return false;
  if (over > 0) {
    // Round the edge: from the nearest point of the rim.
    const e = Math.max(0, Math.abs(P[k] - q.c) - q.t),
      l = Math.hypot(over, e);
    if (l >= r) return false;
    const g = r / Math.max(l, 1e-5) - 1;
    P[i] += a * g;
    P[j] += b * g;
    if (e > 0) P[k] += Math.sign(P[k] - q.c) * e * g;
    return true;
  }
  P[k] = q.c + side * (q.t + r);
  return true;
}

function tube(q: Tube, r: number): boolean {
  if (P[2] < q.z0 || P[2] > q.z1) return false;
  const y = P[1] - q.y,
    d = Math.hypot(P[0], y),
    o = Math.hypot(O[0], O[1] - q.y);
  // What comes before it tells which side it is on, unless that is itself at the wall.
  const within = O[2] < q.z0 || O[2] > q.z1 ? d < q.inner : o < 0.6 * q.inner || (o < 1.4 * q.outer && q.within);
  const to = within ? Math.min(d, Math.max(q.inner - r, 0)) : Math.max(d, q.outer + r);
  if (to === d) return false;
  const g = to / Math.max(d, 1e-5);
  P[0] *= g;
  P[1] = q.y + y * g;
  return true;
}

/** Distance of P (or O) from the block's skin along one axis, negative inside. */
const beyond = (p: number, c: number, h: number): number => Math.abs(p - c) - h;
function block(q: Block, r: number): boolean {
  const x = beyond(P[0], q.x, q.hx),
    y = beyond(P[1], q.y, q.hy),
    z = beyond(P[2], q.z, q.hz);
  const out = Math.hypot(Math.max(0, x), Math.max(0, y), Math.max(0, z));
  if (out >= r) return false;
  if (out > 1e-6) {
    // Outside but too near: straight away from the nearest point of its skin.
    const g = r / out - 1;
    if (x > 0) P[0] += Math.sign(P[0] - q.x) * x * g;
    if (y > 0) P[1] += Math.sign(P[1] - q.y) * y * g;
    if (z > 0) P[2] += Math.sign(P[2] - q.z) * z * g;
    return true;
  }
  // Inside: out through the face that O is in front of.
  const a = beyond(O[0], q.x, q.hx),
    b = beyond(O[1], q.y, q.hy),
    c = beyond(O[2], q.z, q.hz);
  if (a >= b && a >= c) P[0] = q.x + (O[0] < q.x ? -1 : 1) * (q.hx + r);
  else if (b >= c) P[1] = q.y + (O[1] < q.y ? -1 : 1) * (q.hy + r);
  else P[2] = q.z + (O[2] < q.z ? -1 : 1) * (q.hz + r);
  return true;
}

function bowl(q: Bowl, r: number): boolean {
  const d = Math.hypot(P[0], P[2]),
    up = Math.max(0, P[1] - q.h);
  if (d >= q.r + r || up >= r || d < q.inner) return false;
  const e = Math.max(0, d - q.r),
    l = Math.hypot(e, up);
  if (l >= r) return false;
  if (up > 0 && d <= q.r) {
    P[1] = q.h + r;
    return true;
  }
  const g = (q.r + Math.sqrt(r * r - up * up)) / Math.max(d, 1e-5);
  P[0] *= g;
  P[2] *= g;
  return true;
}
