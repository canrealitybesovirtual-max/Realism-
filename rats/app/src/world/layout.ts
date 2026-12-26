import type { Housing, ItemKind, PlacedItem } from '../core/types';
import type { Ground } from './ground';
import { CAGE, D, DECK, DIVIDER_Z, MAZE, MAZE_X0, MAZE_Z0, ZONES, cageFloor, cageTop, deckTop, isLoose } from './kinds';
import { access, box, dist3, distXZ, lx, lz, overlap, parts, span, type Box } from './shapes';

/** An item settled on something: exact pose, solid parts and the numbers its geometry needs. */
export interface Placed {
  item: PlacedItem;
  kind: ItemKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  boxes: Box[];
  /** Floor space kept free in front of it. */
  keep: Box[];
  /** Height it hangs from (hammock, rope) and rise of a ramp. */
  top: number;
  rise: number;
}
export type Grounds = Record<'floor' | 'bed' | 'desk' | 'maze', Ground>;

const local = CAGE;
/** Cage frame (as modelled) -> world: x right along the front, z toward the door. */
export const cx = (_x: number, z: number): number => local.x + z;
export const cz = (x: number, _z: number): number => local.z - x;

/** Upright bars: where the first stands and how far apart they are, along the short sides (x) and the front (z). */
const SIDE_BARS = [-2.842, 0.012604] as const;
const FRONT_BARS = [-0.504, 0.012575] as const;
/** Middle of the gap between two bars nearest to v. */
const gapAt = (v: number, [first, pitch]: readonly [number, number]): number => first + (Math.floor((v - first) / pitch) + 0.5) * pitch;

/** Perch ends in world space, each bolted through a gap in the wire; in the tall cage the second one goes up to the top storey. */
export function perches(h: Housing): { a: [number, number, number]; b: [number, number, number] }[] {
  const lift = h.cage === 'tall' ? CAGE.storey : 0;
  const perch = (x0: number, x1: number, y: number): { a: [number, number, number]; b: [number, number, number] } => ({
    a: [cx(x0, -PERCH_END), CAGE.y + y, gapAt(cz(x0, 0), FRONT_BARS)],
    b: [cx(x1, PERCH_END), CAGE.y + y, gapAt(cz(x1, 0), FRONT_BARS)],
  });
  return [perch(0.1, 0.19, 0.225), perch(-0.13, -0.35, 0.1895 + lift)];
}
export const PERCH_R = 0.0052;
/** Half the length of a perch across the cage. */
const PERCH_END = 0.2985;

/** Fixed solid parts of the cage. Perches and deck carry an id so that a rat landing on one is not blocked by it. */
export function cageParts(h: Housing): Box[] {
  const out: Box[] = [];
  perches(h).forEach((p, i) => {
    const dx = p.b[0] - p.a[0];
    const dz = p.b[2] - p.a[2];
    const [x, y, z] = [(p.a[0] + p.b[0]) / 2, p.a[1], (p.a[2] + p.b[2]) / 2];
    out.push(box(x, y, z, PERCH_R, PERCH_R, Math.hypot(dx, dz) / 2, Math.atan2(dx, dz), `perch${i + 2}`));
  });
  if (h.cage === 'tall') {
    out.push(span(CAGE.x0, CAGE.x1, deckTop - DECK.thick, deckTop, DECK.z0, DECK.z1, 'deck'));
    const r = DECK.ramp,
      y0 = cageFloor(h),
      n = 10,
      rise = deckTop - y0;
    for (let i = 0; i < n; i++) {
      const y = y0 + (rise * (i + 0.5)) / n;
      out.push(span(CAGE.x0, CAGE.x0 + r.w, y - 0.03, y - 0.002, r.z1 + ((r.z0 - r.z1) * (i + 1)) / n, r.z1 + ((r.z0 - r.z1) * i) / n, 'deck'));
    }
  }
  if (h.divider) out.push(span(CAGE.x0, CAGE.x1, CAGE.y, cageTop(h), DIVIDER_Z - 0.003, DIVIDER_Z + 0.003));
  return out;
}

/** A bottle's spout goes through the gap between two bars; anything else hangs where it was put. */
const between = (v: number, bars: readonly [number, number], k: ItemKind): number => (k === 'waterBottle' ? gapAt(v, bars) : v);
const ORDER: ItemKind[] = [
  'nestBox',
  'wheel',
  'digBox',
  'hammock',
  'shelf',
  'ramp',
  'gap',
  'tunnel',
  'lever',
  'foodBowl',
  'waterBottle',
  'rope',
  'chewBlock',
  'mazeWall',
  'mazeStart',
  'mazeGoal',
  'ball',
  'treat',
  'nesting',
];
const rank = (k: ItemKind): number => ORDER.indexOf(k);
const WALLS = [
  { nx: -1, nz: 0 },
  { nx: 1, nz: 0 },
  { nx: 0, nz: 1 },
  { nx: 0, nz: -1 },
] as const;

interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  top: number;
  rise: number;
}

/** Resolves where things really stand: on their support, against their wall, inside their zone and clear of each other. */
export class Layout {
  constructor(private readonly g: Grounds) {}

  /**
   * Settle every item. What stands where it may stays exactly there; poses that had to move are written back so the save, the minds and
   * the view agree. `homeless`, when given, gets the things for which there is no room left.
   */
  all(items: readonly PlacedItem[], h: Housing, homeless?: PlacedItem[]): Placed[] {
    const out: Placed[] = [],
      fixed = cageParts(h);
    for (const it of items.filter(i => !i.held).sort((a, b) => rank(a.kind) - rank(b.kind))) {
      const p = ZONES[it.kind].includes(it.zone) ? this.settle(it, h, out, fixed) : null;
      if (!p) {
        homeless?.push(it);
        continue;
      }
      if (Math.abs(p.x - it.x) + Math.abs(p.z - it.z) + Math.abs(p.y - it.y) + Math.abs(p.yaw - it.yaw) > 1e-5) {
        it.x = p.x;
        it.y = p.y;
        it.z = p.z;
        it.yaw = p.yaw;
      }
      if (it.kind === 'ramp') it.rise = p.rise;
      out.push(p);
    }
    return out;
  }

  /** Nearest pose where `it` fits beside `others`, or null when the zone is full. */
  settle(it: PlacedItem, h: Housing, others: readonly Placed[], fixed: readonly Box[] = cageParts(h)): Placed | null {
    const start = this.pose(it, it.x, it.z, it.yaw, h, others);
    if (start && this.free(it, start, h, others, fixed)) return make(it, start);
    if (it.kind === 'mazeWall' || it.kind === 'mazeGoal' || it.kind === 'mazeStart') return null;
    // Rings outward; as it is, squared up to the walls, then turned.
    const square = Math.round(it.yaw / (Math.PI / 2)) * (Math.PI / 2),
      turns =
        Math.abs(square - it.yaw) < 0.01
          ? [it.yaw, it.yaw + Math.PI / 2, it.yaw - Math.PI / 2, it.yaw + Math.PI]
          : [it.yaw, square, square + Math.PI / 2, square - Math.PI / 2, square + Math.PI];
    for (let r = 0.02; r < 1; r += r < 0.3 ? 0.02 : 0.04) {
      const n = Math.max(8, Math.round((2 * Math.PI * r) / 0.04));
      for (const yaw of turns)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 2 * Math.PI,
            p = this.pose(it, it.x + Math.cos(a) * r, it.z + Math.sin(a) * r, yaw, h, others);
          if (p && this.free(it, p, h, others, fixed)) return make(it, p);
        }
    }
    return null;
  }

  /** Snap a wished position to what carries the item. */
  private pose(it: PlacedItem, x: number, z: number, yaw: number, h: Housing, others: readonly Placed[]): Pose | null {
    const k = it.kind;
    if (it.zone === 'maze') return mazePose(k, x, z, yaw);
    if (it.zone !== 'cage') {
      const g = this.g[it.zone as 'floor' | 'bed' | 'desk'];
      if (!g) return null;
      const y = g.height(x, z);
      if (Number.isNaN(y)) return null;
      return this.lean(it, { x, y, z, yaw, top: y + 0.3, rise: D.ramp.rise }, others);
    }
    const onDeck = h.cage === 'tall' && it.y > deckTop - 0.12 && z < DECK.z1,
      top = cageTop(h);
    const floor = onDeck ? deckTop : cageFloor(h),
      ceiling = !onDeck && h.cage === 'tall' && z < DECK.z1 + 0.02 ? deckTop - DECK.thick : top;
    if (k === 'shelf' || k === 'waterBottle') {
      const px = Math.min(Math.max(x, CAGE.x0), CAGE.x1),
        pz = Math.min(Math.max(z, CAGE.z0), CAGE.z1);
      const d = [CAGE.x1 - px, px - CAGE.x0, pz - CAGE.z0, CAGE.z1 - pz],
        w = WALLS[d.indexOf(Math.min(...d))]!;
      // The back wall stands too close to the room's wall for a bottle.
      if (k === 'waterBottle' && w.nx === 1) return null;
      const half = k === 'shelf' ? D.shelf.x / 2 + 0.004 : D.bottle.r + 0.006,
        y = k === 'shelf' ? Math.min(Math.max(it.y, floor + 0.12), ceiling - 0.13) : floor;
      return {
        x: w.nx ? (w.nx < 0 ? CAGE.x1 : CAGE.x0) : between(Math.min(Math.max(px, CAGE.x0 + half), CAGE.x1 - half), SIDE_BARS, k),
        z: w.nz ? (w.nz < 0 ? CAGE.z1 : CAGE.z0) : between(Math.min(Math.max(pz, CAGE.z0 + half), CAGE.z1 - half), FRONT_BARS, k),
        y,
        yaw: Math.atan2(w.nx, w.nz),
        top: ceiling,
        rise: 0,
      };
    }
    if (k === 'hammock') return { x, y: ceiling - D.hammock.drop, z, yaw, top: ceiling, rise: 0 };
    if (k === 'rope') return { x, y: floor, z, yaw, top: ceiling, rise: 0 };
    return this.lean(it, { x, y: floor, z, yaw, top: ceiling, rise: D.ramp.rise }, others);
  }

  /** A ramp being put down with its high end near a shelf or a roof leans on it. Afterwards it stands as it is, whatever becomes of that. */
  private lean(it: PlacedItem, p: Pose, others: readonly Placed[]): Pose {
    if (it.kind !== 'ramp') return p;
    if (it.rise !== undefined) return { ...p, rise: it.rise };
    const run = D.ramp.run / 2,
      tx = lx(p.x, p.yaw, 0, run),
      tz = lz(p.z, p.yaw, 0, run);
    for (const o of others) {
      if (o.item.zone !== it.zone || (o.kind !== 'shelf' && o.kind !== 'nestBox' && o.kind !== 'gap')) continue;
      for (const b of o.boxes) {
        const rise = b.y + b.hy - p.y;
        if (rise < 0.08 || rise > 0.24) continue;
        const d = distXZ(b, tx, tz);
        if (d > 0.1 || d < -0.08) continue;
        // Which side of the box does the ramp come from? Square it to that side and touch the edge.
        const dx = p.x - b.x,
          dz = p.z - b.z,
          u = dx * b.c - dz * b.s,
          w = dx * b.s + dz * b.c;
        if (Math.abs(u) / b.hx > Math.abs(w) / b.hz) {
          const s = Math.sign(u),
            v = Math.min(Math.max(w, -b.hz + D.ramp.w / 2), b.hz - D.ramp.w / 2),
            at = s * (b.hx + run + 0.001);
          return { ...p, x: lx(b.x, b.yaw, at, v), z: lz(b.z, b.yaw, at, v), yaw: b.yaw - (s * Math.PI) / 2, rise };
        }
        const s = Math.sign(w),
          v = Math.min(Math.max(u, -b.hx + D.ramp.w / 2), b.hx - D.ramp.w / 2),
          at = s * (b.hz + run + 0.001);
        return { ...p, x: lx(b.x, b.yaw, v, at), z: lz(b.z, b.yaw, v, at), yaw: b.yaw + (s > 0 ? Math.PI : 0), rise };
      }
    }
    return p;
  }

  private free(it: PlacedItem, p: Pose, h: Housing, others: readonly Placed[], fixed: readonly Box[]): boolean {
    // Most places a search tries lie outside the cage altogether: no need to build the thing there first.
    if (it.zone === 'cage' && (p.x < CAGE.x0 || p.x > CAGE.x1 || p.z < CAGE.z0 || p.z > CAGE.z1)) return false;
    const mine = solids(it, p);
    if (it.zone === 'maze') {
      if (it.kind === 'mazeWall') return !others.some(o => o.kind === 'mazeWall' && Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 0.01);
      return it.kind === 'ball' || it.kind === 'treat' ? !others.some(o => o.boxes.some(b => distXZ(b, p.x, p.z) < 0.02)) : true;
    }
    if (isLoose(it.kind)) {
      const r = it.kind === 'nesting' ? D.nesting.r * 0.6 : 0.02;
      if (it.zone === 'cage') {
        if (p.x < CAGE.x0 + r || p.x > CAGE.x1 - r || p.z < CAGE.z0 + r || p.z > CAGE.z1 - r) return false;
      } else if (this.g[it.zone as 'floor']!.clear(p.x, p.z) < r) return false;
      // Nesting may lie inside a nest box; nothing loose may lie inside a wall or a bowl.
      const inNest = (o: Placed): boolean => o.kind === 'nestBox' && distXZ(o.boxes[0]!, p.x, p.z) < -0.045,
        // Paper and treats lie on the upper storey as well; a ball would roll off it.
        up = it.kind === 'ball' ? 0.01 : r + 1e-3;
      return (
        !others.some(o => o.item.zone === it.zone && !inNest(o) && o.boxes.some(b => dist3(b, p.x, p.y + 0.01, p.z) < r)) &&
        !(it.zone === 'cage' && fixed.some(b => dist3(b, p.x, p.y + up, p.z) < r))
      );
    }
    const reach = it.kind === 'hammock' ? [swing(p)] : mine;
    for (const b of reach) {
      const ex = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz,
        ez = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz;
      if (it.zone === 'cage') {
        const wall = it.kind === 'shelf' || it.kind === 'waterBottle' ? -0.001 : 0.004;
        if (b.x - ex < CAGE.x0 + wall || b.x + ex > CAGE.x1 - wall || b.z - ez < CAGE.z0 + wall || b.z + ez > CAGE.z1 - wall) return false;
        if (b.y + b.hy > p.top + 0.001) return false;
        // Nothing stands half over the edge of the upper storey.
        if (p.y === deckTop && it.kind !== 'shelf' && b.z + ez > DECK.z1) return false;
        if (fixed.some(f => overlap(b, f, 0.004))) return false;
      } else {
        const g = this.g[it.zone as 'floor' | 'bed' | 'desk'],
          y = p.y;
        for (let i = 0; i < 9; i++) {
          const u = ((i % 3) - 1) * b.hx,
            w = (Math.floor(i / 3) - 1) * b.hz,
            qx = lx(b.x, b.yaw, u, w),
            qz = lz(b.z, b.yaw, u, w);
          if (g.clear(qx, qz) < 0.004 || Math.abs(g.height(qx, qz) - y) > 0.035) return false;
        }
      }
      for (const o of others) {
        if (o.item.zone !== it.zone) continue;
        // Paper gives way to what is put on it. A ball or a treat does not.
        if (isLoose(o.kind)) {
          if (o.kind !== 'nesting' && dist3(b, o.x, o.y + 0.01, o.z) < 0.02) return false;
        } else
          for (const c of o.kind === 'hammock' ? [swing(o)] : o.boxes)
            if (overlap(b, c, it.kind === 'ramp' || o.kind === 'ramp' ? 0 : 0.004)) return false;
      }
    }
    const keep = put(it, p, access(it.kind));
    for (const o of others)
      if (
        o.item.zone === it.zone &&
        !isLoose(o.kind) &&
        (o.keep.some(k => reach.some(b => overlap(k, b))) || keep.some(k => o.boxes.some(b => overlap(k, b))))
      )
        return false;
    for (const k of keep) {
      if (it.zone !== 'cage') {
        if (this.g[it.zone as 'floor'].clear(k.x, k.z) < 0.03) return false;
        continue;
      }
      const ex = Math.abs(k.c) * k.hx + Math.abs(k.s) * k.hz,
        ez = Math.abs(k.s) * k.hx + Math.abs(k.c) * k.hz;
      if (k.x - ex < CAGE.x0 || k.x + ex > CAGE.x1 || k.z - ez < CAGE.z0 || k.z + ez > CAGE.z1 || fixed.some(f => overlap(k, f))) return false;
    }
    if (it.zone === 'cage') {
      // Keep the door usable: nothing screwed onto it, nothing tall jammed right behind it.
      const d = CAGE.door;
      for (const b of mine) if (b.x + b.hx > CAGE.x1 - 0.03 && b.z + b.hz > d.z0 && b.z - b.hz < d.z1 && b.y + b.hy > d.y0) return false;
      if (it.kind === 'waterBottle' && p.yaw === Math.atan2(-1, 0) && p.z > d.z0 - 0.05 && p.z < d.z1 + 0.05) return false;
      if (it.kind === 'waterBottle' && h.divider && Math.abs(p.z - DIVIDER_Z) < 0.05) return false;
    }
    return true;
  }
}

/** Room a hammock swings in: its cloth and a little more. */
const swing = (p: Pose): Box => box(p.x, p.y + 0.02, p.z, D.hammock.x / 2 + 0.012, 0.03, D.hammock.z / 2 + 0.012, p.yaw);
const put = (it: PlacedItem, p: Pose, list: ReturnType<typeof parts>): Box[] =>
  list.map(([x, y, z, hx, hy, hz]) => box(lx(p.x, p.yaw, x, z), p.y + y, lz(p.z, p.yaw, x, z), hx, hy, hz, p.yaw, it.id));
const solids = (it: PlacedItem, p: Pose): Box[] =>
  it.kind === 'rope'
    ? [box(p.x, (p.y + 0.03 + p.top) / 2, p.z, D.rope.r, (p.top - p.y - 0.03) / 2, D.rope.r, p.yaw, it.id)]
    : put(it, p, parts(it.kind, it.variant, p.rise));
const make = (it: PlacedItem, p: Pose): Placed => ({
  item: it,
  kind: it.kind,
  ...p,
  keep: put(it, p, access(it.kind)),
  boxes: solids(it, p),
});

/** Walls sit on grid lines (yaw 0 along X, 90 degrees along Z); start and goal in the middle of a cell. */
export function mazePose(k: ItemKind, x: number, z: number, yaw: number): Pose | null {
  const { cell, n, y } = MAZE,
    base = { y, top: y + 0.3, rise: 0 },
    clamp = (v: number, a: number, b: number): number => Math.min(Math.max(v, a), b);
  if (k === 'mazeWall') {
    const along = Math.abs(Math.sin(yaw)) > 0.7;
    if (along)
      return {
        ...base,
        x: MAZE_X0 + clamp(Math.round((x - MAZE_X0) / cell), 1, n - 1) * cell,
        z: MAZE_Z0 + (clamp(Math.floor((z - MAZE_Z0) / cell), 0, n - 1) + 0.5) * cell,
        yaw: Math.PI / 2,
      };
    return {
      ...base,
      x: MAZE_X0 + (clamp(Math.floor((x - MAZE_X0) / cell), 0, n - 1) + 0.5) * cell,
      z: MAZE_Z0 + clamp(Math.round((z - MAZE_Z0) / cell), 1, n - 1) * cell,
      yaw: 0,
    };
  }
  if (k === 'mazeStart' || k === 'mazeGoal')
    return {
      ...base,
      x: MAZE_X0 + (clamp(Math.floor((x - MAZE_X0) / cell), 0, n - 1) + 0.5) * cell,
      z: MAZE_Z0 + (clamp(Math.floor((z - MAZE_Z0) / cell), 0, n - 1) + 0.5) * cell,
      yaw: 0,
    };
  const e = 0.03,
    s = MAZE.size;
  return { ...base, x: clamp(x, MAZE_X0 + e, MAZE_X0 + s - e), z: clamp(z, MAZE_Z0 + e, MAZE_Z0 + s - e), yaw };
}
