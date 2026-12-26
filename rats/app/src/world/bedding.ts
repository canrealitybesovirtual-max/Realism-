import type { Housing } from '../core/types';
import { CAGE, D, DIVIDER_Z, cageFloor } from './kinds';
import type { Placed } from './layout';
import { noise3 } from './noise';
import { distXZ, type Box } from './shapes';

const NX = 49;
const NZ = 81;
const W = CAGE.x1 - CAGE.x0;
const L = CAGE.z1 - CAGE.z0;
/** Size of a cell of the field. */
export const BED_CELL = { x: W / (NX - 1), z: L / (NZ - 1) } as const;
/** The layer is never scraped thinner than this above the table, nor heaped higher over its level. */
const LEAST = CAGE.tray + 0.002;
const MOST = 0.04;
/** How high it lies under the round flanks of a tunnel. */
const BANK = 0.0095;
/** How far from a thing the pile has forgotten it, and where between the two it is lowest: rats walk round things, close along their sides. */
const APART = 0.075;
const TRACK = { at: 0.032, deep: 0.0045, wide: 0.017 } as const;

/** Where a vertex of the field lies. */
const alongX = (k: number): number => CAGE.x0 + (k % NX) * BED_CELL.x;
const alongZ = (k: number): number => CAGE.z0 + Math.floor(k / NX) * BED_CELL.z;

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/**
 * Height of the bedding over the cage tray. How it was heaped in (`rest`: rolling, thin in places, banked up along the wire and in the
 * corners, worn low round whatever stands in it and in front of doorways) and what the rats did to it since (`dug`: hollows, heaps and trodden paths, slowly
 * slumping back). The drawn surface has a vertex on every point of this field.
 */
export class Bedding {
  readonly nx = NX;
  readonly nz = NZ;
  private readonly rest = new Float32Array(NX * NZ);
  private readonly dug = new Float32Array(NX * NZ);
  /** How far it still is from where it will lie: what was put in or taken out a moment ago, the flakes slump to only now. */
  private readonly late = new Float32Array(NX * NZ);
  private slumps = false;
  /** Metres above or below the level `cageFloor`, row-major nz*nx. */
  readonly field = new Float32Array(NX * NZ);
  /** Bumped when `field` changes, for the renderer. */
  version = 1;
  /** The pile without anything in it, by whether the divider is in, and how high crumbs reach up the foot of things: the slow parts of `rest`. */
  private readonly pile = new Float64Array(NX * NZ);
  private readonly crumbs = Float64Array.from({ length: NX * NZ }, (_, k) => 0.003 + 0.0024 * noise3(alongX(k) * 30, alongZ(k) * 30, 3));
  private split: boolean | null = null;
  private kind: Housing['bedding'] = 'none';
  private base = 0;
  /** What it was last heaped round. */
  private things: readonly Thing[] | null = null;
  private layer = '';

  /** Heaps it round the furniture as it stands now. */
  set(h: Housing, placed: readonly Placed[]): void {
    const other = this.kind !== h.bedding || !this.things;
    if (other) {
      this.kind = h.bedding;
      this.dug.fill(0);
    }
    this.base = cageFloor(h) - CAGE.y;
    const inside = placed.filter(p => p.item.zone === 'cage' && p.y < cageFloor(h) + 0.02 && GROUNDED.has(p.kind));
    const spouts = placed.filter(p => p.kind === 'waterBottle' && p.y < cageFloor(h) + 0.02);
    const things = inside.map(p => ({ p, stand: stand(p), boxes: p.kind === 'gap' ? p.boxes : p.boxes.slice(0, 1) }));
    const layer = [h.bedding, h.divider, ...spouts.map(stand)].join(';');
    const moved = layer === this.layer && this.things ? changed(this.things, things) : null;
    this.layer = layer;
    this.things = things;
    if (moved?.length === 0) return;
    if (this.split !== h.divider) {
      this.split = h.divider;
      for (let k = 0; k < this.pile.length; k++) this.pile[k] = heaped(alongX(k), alongZ(k), h.divider);
    }
    for (let k = 0; k < this.rest.length; k++) {
      const x = alongX(k),
        z = alongZ(k);
      // Further from what came, went or was moved it lies as before.
      if (!moved || moved.some(t => away(t, x, z) <= APART)) this.rest[k] = round(x, z, this.pile[k]!, this.crumbs[k]!, things, spouts);
    }
    this.add(!other);
  }
  /** Fresh bedding sinks to where it was heaped in. */
  smooth(): void {
    this.dug.fill(0);
    this.add(true);
  }
  /** A brush goes over it at (x, z), and it lies more evenly there. */
  even(x: number, z: number): void {
    if (this.kind !== 'none') this.work(x, z, 0.12, (dx, dz, now) => -0.2 * now * Math.exp(-(dx * dx + dz * dz) / 0.0034));
  }
  /** `slowly`: from where it lies now it goes there in its own time. */
  private add(slowly: boolean): void {
    const { field, late } = this;
    for (let k = 0; k < field.length; k++) {
      const was = field[k]!;
      late[k] = 0;
      this.sum(k);
      if (!slowly) continue;
      late[k] = was - field[k]!;
      field[k] = was;
    }
    this.slumps = slowly;
    this.version++;
  }
  private sum(k: number): void {
    this.field[k] = Math.min(Math.max(this.rest[k]! + this.dug[k]!, LEAST - CAGE.bed), MOST) + this.late[k]!;
  }
  /** Lets it go on to where it will lie. */
  slump(dt: number): void {
    if (!this.slumps) return;
    const { late } = this,
      e = Math.exp(-5 * dt);
    this.slumps = false;
    for (let k = 0; k < late.length; k++) {
      if (!late[k]) continue;
      late[k] = Math.abs(late[k]!) < 2e-5 ? 0 : late[k]! * e;
      if (late[k]) this.slumps = true;
      this.sum(k);
    }
    this.version++;
  }

  /** Height above the table top at a world position. */
  height(x: number, z: number): number {
    return this.kind === 'none' ? this.base : this.base + this.offset(x, z);
  }
  /** The same once it has slumped. */
  lies(x: number, z: number): number {
    return this.kind === 'none' ? this.base : this.base + this.offset(x, z) - this.offset(x, z, this.late);
  }
  offset(x: number, z: number, d = this.field): number {
    const fx = (x - CAGE.x0) / BED_CELL.x;
    const fz = (z - CAGE.z0) / BED_CELL.z;
    const i = Math.min(Math.max(Math.floor(fx), 0), NX - 2);
    const j = Math.min(Math.max(Math.floor(fz), 0), NZ - 2);
    const a = Math.min(Math.max(fx - i, 0), 1);
    const b = Math.min(Math.max(fz - j, 0), 1);
    const k = j * NX + i;
    return (d[k]! * (1 - a) + d[k + 1]! * a) * (1 - b) + (d[k + NX]! * (1 - a) + d[k + NX + 1]! * a) * b;
  }
  /** Scrape at (x, z), throwing material back along -fwd. */
  dig(x: number, z: number, fx: number, fz: number, amount: number): void {
    if (this.kind === 'none') return;
    this.work(x, z, 0.17, (dx, dz) => {
      const hx = dx + fx * 0.1;
      const hz = dz + fz * 0.1;
      const hole = Math.exp(-(dx * dx + dz * dz) / 0.0011);
      const heap = Math.exp(-(hx * hx + hz * hz) / 0.0016) * 0.7;
      return amount * (heap - hole);
    });
  }
  /** A paw or a body of `weight` kg comes down at (x, z): it packs the pile a little, so paths and beds form where they go most. */
  tread(x: number, z: number, weight: number): void {
    if (this.kind === 'none') return;
    const k = Math.min(1.5, weight / 0.3);
    this.work(x, z, 0.036, (dx, dz, now) => -0.0011 * k * Math.exp(-(dx * dx + dz * dz) / 0.00022) * Math.max(0, 1 + now / 0.0065));
  }
  private work(x: number, z: number, reach: number, by: (dx: number, dz: number, now: number) => number): void {
    const i0 = Math.max(0, Math.ceil((x - reach - CAGE.x0) / BED_CELL.x));
    const i1 = Math.min(NX - 1, Math.floor((x + reach - CAGE.x0) / BED_CELL.x));
    const j0 = Math.max(0, Math.ceil((z - reach - CAGE.z0) / BED_CELL.z));
    const j1 = Math.min(NZ - 1, Math.floor((z + reach - CAGE.z0) / BED_CELL.z));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * NX + i;
        const now = this.dug[k]!;
        const next = now + by(CAGE.x0 + i * BED_CELL.x - x, CAGE.z0 + j * BED_CELL.z - z, now);
        this.dug[k] = Math.min(Math.max(next, -0.016), 0.016);
        this.sum(k);
      }
    this.version++;
  }
  /** Loose material slumps a little with every step taken over it. */
  settle(amount: number): void {
    let moved = 0;
    const d = this.dug;
    for (let k = 0; k < d.length; k++) {
      const v = d[k]!;
      if (v === 0) continue;
      d[k] = Math.abs(v) < 2e-5 ? 0 : v * (1 - amount);
      this.sum(k);
      moved += Math.abs(v);
    }
    if (moved > 0) this.version++;
  }
}

/** Inward from the wire: where a rat stands that drinks. */
const SPOUT = 0.05;
/** What stands in the bedding with a foot of its own. */
const GROUNDED: ReadonlySet<string> = new Set(['foodBowl', 'wheel', 'tunnel', 'nestBox', 'chewBlock', 'digBox', 'lever', 'gap']);

/** One of them: the bedding lies round `boxes`, and as before as long as `stand` is the same. */
interface Thing {
  p: Placed;
  boxes: readonly Box[];
  stand: string;
}
const stand = (p: Placed): string => [p.kind, p.item.variant, p.x, p.z, p.yaw].join();
/** What is in one list and not in the other, or not in the same order. */
function changed(old: readonly Thing[], now: readonly Thing[]): Thing[] {
  const most = Math.min(old.length, now.length);
  let head = 0,
    tail = 0;
  while (head < most && old[head]!.stand === now[head]!.stand) head++;
  while (tail < most - head && old.at(-1 - tail)!.stand === now.at(-1 - tail)!.stand) tail++;
  return [...old.slice(head, old.length - tail), ...now.slice(head, now.length - tail)];
}
/** Distance from its foot, negative inside. */
function away({ p, boxes }: Thing, x: number, z: number): number {
  if (p.kind === 'foodBowl') return Math.hypot(x - p.x, z - p.z) - D.bowl.r;
  let d = Infinity;
  for (const b of boxes) d = Math.min(d, distXZ(b, x, z));
  return d;
}

/** Height over the level where nothing stands and nobody has walked yet. */
function heaped(x: number, z: number, divider: boolean): number {
  const ex = Math.min(x - CAGE.x0, CAGE.x1 - x);
  const ez = Math.min(z - CAGE.z0, CAGE.z1 - z, divider ? Math.abs(z - DIVIDER_Z) : 9);
  const e = Math.min(ex, ez);
  let y = -0.0015 + 0.0105 * noise3(x * 8 + 3, z * 8, 5) + 0.0062 * noise3(x * 17, z * 17 + 7, 2) + 0.0026 * noise3(x * 34, z * 34, 4);
  // Kicked up against the wire: a crest that wanders to and fro and dies down here and there, sloping off to the bars.
  const crest = 0.024 + 0.009 * noise3(x * 9, z * 9, 11);
  const wide = e < crest ? 0.026 : 0.034;
  y += Math.exp(-(((e - crest) / wide) ** 2)) * Math.max(0.002, 0.0125 + 0.0125 * noise3(x * 7, z * 7, 9));
  y += 0.02 * Math.exp(-(ex * ex + ez * ez) / 0.006) * (1 + 0.4 * noise3(x * 12, z * 12, 6));
  // At the bars themselves the pile leans on them, never far from the lip of the tray. The door swings out over a low sill.
  y *= 0.4 + 0.6 * smooth(e / 0.016);
  const d = CAGE.door;
  return Math.min(y, 0.003 + 0.5 * Math.hypot(CAGE.x1 - x, Math.max(0, d.z0 - z, z - d.z1)));
}
/** The same round what stands there; `foot` is how high the crumbs reach at this spot. */
function round(x: number, z: number, y: number, foot: number, things: readonly Thing[], spouts: readonly Placed[]): number {
  // Rats sit to drink: it is packed down there, and the spout stays free.
  for (const p of spouts) {
    const off = Math.hypot(x - p.x - Math.sin(p.yaw) * SPOUT, z - p.z - Math.cos(p.yaw) * SPOUT);
    y = Math.min(y, 0.001 + 0.35 * Math.max(0, off - 0.03));
  }
  let near = 0;
  let by = 0;
  for (const t of things) {
    const { p } = t;
    const d = away(t, x, z);
    if (d > APART) continue;
    // A few crumbs high against its foot, so that no seam shows.
    let here = d > 0 ? foot * Math.exp(-((d / 0.014) ** 2)) - TRACK.deep * Math.exp(-(((d - TRACK.at) / TRACK.wide) ** 2)) : under(p, x, z, d, foot);
    if (p.kind === 'tunnel' && d > 0) here += BANK * 0.7 * Math.exp(-((d / 0.02) ** 2));
    for (const k of p.keep) {
      // Rats keep their doorsteps clear.
      const open = smooth(1 - Math.max(0, distXZ(k, x, z)) / 0.022);
      if (d > 0 && open > 0) here = Math.min(here, here * (1 - open) + 0.001 * open);
    }
    const w = smooth(1 - Math.max(0, d) / APART);
    by = near > 0 ? (by * near + here * w) / (near + w) : here;
    near = Math.max(near, w);
  }
  return y + (by - y) * near;
}
/** Under a thing it lies flat, out of sight, and falls away only well inside its edge; below the round flanks of a tunnel it shows. */
function under(p: Placed, x: number, z: number, d: number, foot: number): number {
  if (p.kind !== 'tunnel') return foot + (-0.004 - foot) * smooth((-d - 0.013) / 0.02);
  const u = Math.abs((x - p.x) * Math.cos(p.yaw) - (z - p.z) * Math.sin(p.yaw));
  const r = D.tunnel.r;
  return Math.min(BANK, r - Math.sqrt(Math.max(0, r * r - u * u)) - 0.0012);
}
/** The boxes of everything that stands in the bedding. */
export const footing = (placed: readonly Placed[]): Box[] => placed.filter(p => p.item.zone === 'cage' && GROUNDED.has(p.kind)).flatMap(p => p.boxes);
/** Free of all of those by at least `room` metres? */
export const openSpot = (x: number, z: number, room: number, feet: readonly Box[]): boolean => !feet.some(b => distXZ(b, x, z) < room);
