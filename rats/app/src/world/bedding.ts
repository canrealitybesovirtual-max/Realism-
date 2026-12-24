import type { Housing } from '../core/types';
import { CAGE, D, DIVIDER_Z, cageFloor } from './kinds';
import type { Placed } from './layout';
import { noise3 } from './noise';
import { distXZ } from './shapes';

const NX = 49;
const NZ = 81;
const W = CAGE.x1 - CAGE.x0;
const L = CAGE.z1 - CAGE.z0;
/** Size of a cell of the field. */
export const BED_CELL = { x: W / (NX - 1), z: L / (NZ - 1) } as const;
/** The layer is never scraped thinner than this above the table, nor heaped higher over its level. */
const LEAST = CAGE.tray + 0.002;
const MOST = 0.026;
/** How high it is banked round things that stand in it. */
const BANK = 0.0095;

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/**
 * Height of the bedding over the cage tray. How it was heaped in (`rest`: uneven, deeper along the walls and in the corners, banked up round
 * whatever stands in it, low in front of doorways) and what the rats did to it since (`dug`: hollows, heaps and trodden paths, slowly
 * slumping back). The drawn surface has a vertex on every point of this field.
 */
export class Bedding {
  readonly nx = NX;
  readonly nz = NZ;
  private readonly rest = new Float32Array(NX * NZ);
  private readonly dug = new Float32Array(NX * NZ);
  /** Metres above or below the level `cageFloor`, row-major nz*nx. */
  readonly field = new Float32Array(NX * NZ);
  /** Bumped when `field` changes, for the renderer. */
  version = 1;
  private kind: Housing['bedding'] = 'none';
  private base = 0;
  private seen = '';

  /** Heaps it round the furniture as it stands now. */
  set(h: Housing, placed: readonly Placed[]): void {
    if (this.kind !== h.bedding) {
      this.kind = h.bedding;
      this.dug.fill(0);
    }
    this.base = cageFloor(h) - CAGE.y;
    const inside = placed.filter(p => p.item.zone === 'cage' && p.y < cageFloor(h) + 0.02 && GROUNDED.has(p.kind));
    const now = `${h.bedding}${h.divider}${inside.map(p => [p.kind, p.item.variant, p.x, p.z, p.yaw].join()).join(';')}`;
    if (now === this.seen) return;
    this.seen = now;
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) this.rest[j * NX + i] = heaped(CAGE.x0 + i * BED_CELL.x, CAGE.z0 + j * BED_CELL.z, h, inside);
    this.add();
  }
  /** Fresh or raked bedding lies as it was heaped in. */
  smooth(): void {
    this.dug.fill(0);
    this.add();
  }
  private add(): void {
    for (let k = 0; k < this.field.length; k++) this.sum(k);
    this.version++;
  }
  private sum(k: number): void {
    this.field[k] = Math.min(Math.max(this.rest[k]! + this.dug[k]!, LEAST - CAGE.bed), MOST);
  }

  /** Height above the table top at a world position. */
  height(x: number, z: number): number {
    return this.kind === 'none' ? this.base : this.base + this.offset(x, z);
  }
  offset(x: number, z: number): number {
    const fx = (x - CAGE.x0) / BED_CELL.x;
    const fz = (z - CAGE.z0) / BED_CELL.z;
    const i = Math.min(Math.max(Math.floor(fx), 0), NX - 2);
    const j = Math.min(Math.max(Math.floor(fz), 0), NZ - 2);
    const a = Math.min(Math.max(fx - i, 0), 1);
    const b = Math.min(Math.max(fz - j, 0), 1);
    const k = j * NX + i;
    const d = this.field;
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

/** What stands in the bedding with a foot of its own. */
const GROUNDED: ReadonlySet<string> = new Set(['foodBowl', 'wheel', 'tunnel', 'nestBox', 'chewBlock', 'digBox', 'lever', 'gap']);

/** Height over the level where nobody has walked yet. */
function heaped(x: number, z: number, h: Housing, placed: readonly Placed[]): number {
  const ex = Math.min(x - CAGE.x0, CAGE.x1 - x);
  const ez = Math.min(z - CAGE.z0, CAGE.z1 - z, h.divider ? Math.abs(z - DIVIDER_Z) : 9);
  const e = Math.min(ex, ez);
  const uneven = 0.0048 * noise3(x * 8.5 + 3, z * 8.5, 5) + 0.0034 * noise3(x * 21, z * 21 + 7, 2);
  const wall = Math.exp(-(((e - 0.016) / 0.032) ** 2)) * (0.0075 + 0.0055 * noise3(x * 13, z * 13, 9));
  const corner = 0.0085 * Math.exp(-(ex * ex + ez * ez) / 0.0045);
  let y = uneven + wall + corner;
  // Level with the lip of the tray at the very edge.
  y *= smooth(e / 0.014) * 0.85 + 0.15;
  let bank = 0;
  let near = 0;
  for (const p of placed) {
    const b = p.boxes[0]!;
    const d = p.kind === 'gap' ? Math.min(...p.boxes.map(q => distXZ(q, x, z))) : distXZ(b, x, z);
    if (d > 0.055) continue;
    near = Math.max(near, smooth(1 - d / 0.055));
    bank = Math.max(bank, d > 0 ? BANK * Math.exp(-((d / 0.02) ** 2)) * (0.85 + 0.35 * noise3(x * 30, z * 30, 3)) : under(p, x, z));
    for (const k of p.keep) {
      // Rats keep their doorsteps clear.
      const open = smooth(1 - Math.max(0, distXZ(k, x, z)) / 0.022);
      if (d > 0 && open > 0) bank = Math.min(bank, BANK * (1 - open) + 0.001 * open);
    }
  }
  return y + (bank - y) * near;
}
/** Under a thing it lies flat, out of sight; only below the round flanks of a tunnel does it show. */
function under(p: Placed, x: number, z: number): number {
  if (p.kind !== 'tunnel') return -0.004;
  const u = Math.abs((x - p.x) * Math.cos(p.yaw) - (z - p.z) * Math.sin(p.yaw));
  const r = D.tunnel.r;
  return Math.min(BANK, r - Math.sqrt(Math.max(0, r * r - u * u)) - 0.0012);
}
/** Free of anything that stands there, by at least `room` metres? */
export function openSpot(x: number, z: number, room: number, placed: readonly Placed[]): boolean {
  for (const p of placed)
    if (p.item.zone === 'cage' && GROUNDED.has(p.kind)) for (const b of p.boxes) if (distXZ(b, x, z) < room) return false;
  return true;
}
