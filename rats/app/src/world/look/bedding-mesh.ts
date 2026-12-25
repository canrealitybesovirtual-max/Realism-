import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { makeRng } from '../../core/rng';
import type { Housing } from '../../core/types';
import { BED_CELL, type Bedding } from '../bedding';
import { CAGE, DIVIDER_Z, cageFloor } from '../kinds';
import type { Placed } from '../layout';
import { distXZ, type Box } from '../shapes';
import { bounded, lin } from './bucket';
import { noise3, sheet } from './forms';
import { SHADE } from './glsl';
import { BED } from './litter';

type Kind = Exclude<Housing['bedding'], 'none'>;
interface Loose {
  /** Colours of loose pieces, matched to the baked tiles. */
  tint: Color[];
  many: number;
  /** Half length of a piece, smallest and largest. */
  size: [number, number];
  /** How far pieces lean out of the level, and how high one lies per metre of its size. */
  tilt: number;
  lift: number;
  shape: (i: number) => BufferGeometry;
}
/** Paper lies in soft lumps, which are drawn by themselves: see fluff.ts. */
const LOOSE: Record<Exclude<Kind, 'paper'>, Loose> = {
  hemp: { tint: [lin(0xcbb48f), lin(0xb99f78), lin(0xdac7a5)], many: 1300, size: [0.009, 0.02], tilt: 0.3, lift: 0.11, shape: hurd },
  aspen: { tint: [lin(0xd9bf94), lin(0xcba97a), lin(0xe4cfa8)], many: 1300, size: [0.012, 0.024], tilt: 0.3, lift: 0.05, shape: curl },
};
const SHAPES = 9;
/** Share of the loose pieces that lie along the walls, on the lip of the tray and out on the table. */
const EDGE = 0.3,
  LIP = 0.05,
  SPILT = 0.022;
const DROPPINGS = 95;

/** Where a point lies on the field (x, z), what it is part of and one number more: `aBed` of the shader. */
type Lies = readonly [number, number, number, number];
/** The whole layer while it is put together: tens of thousands of points, so there is room for all of them from the start. */
class Pile {
  private readonly pos: Float32Array;
  private readonly nor: Float32Array;
  private readonly uv: Float32Array;
  private readonly col: Float32Array;
  private readonly bed: Float32Array;
  private readonly idx: Uint16Array | Uint32Array;
  private points = 0;
  indices = 0;
  private readonly p = new Vector3();
  private readonly n = new Vector3();

  /** `all`: every shape that will be added, as often as it will be. */
  constructor(all: readonly BufferGeometry[]) {
    const n = all.reduce((s, g) => s + g.attributes.position!.count, 0),
      f = (k: number): Float32Array => new Float32Array(n * k);
    this.pos = f(3);
    this.nor = f(3);
    this.uv = f(2);
    this.col = f(3);
    this.bed = f(4);
    this.idx = new (n > 65535 ? Uint32Array : Uint16Array)(all.reduce((s, g) => s + g.index!.count, 0));
  }
  /**
   * Adds a shape; `place` moves each point and normal, `c` colours it by height above the piece's foot at `y`. Below `edge` the picture
   * runs on in the direction `over`, as if the sheet were folded down there.
   */
  add(
    g: BufferGeometry,
    place: (v: Vector3, n: Vector3) => void,
    c: Color,
    y: number,
    bed: Lies | ((v: Vector3) => Lies),
    over: readonly [number, number] = [0, 0],
    edge = 0,
  ): void {
    const P = g.attributes.position!;
    const N = g.attributes.normal!;
    const I = g.index!;
    const base = this.points;
    const { p, n } = this;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i);
      place(p, n);
      const low = 0.8 + 0.2 * Math.min(1, Math.max(0, (p.y - y) / 0.004));
      const k = this.points++;
      p.toArray(this.pos, k * 3);
      n.toArray(this.nor, k * 3);
      const down = Math.max(0, edge - p.y);
      this.uv[k * 2] = p.x + over[0] * down;
      this.uv[k * 2 + 1] = p.z + over[1] * down;
      this.col[k * 3] = c.r * low;
      this.col[k * 3 + 1] = c.g * low;
      this.col[k * 3 + 2] = c.b * low;
      const lies = typeof bed === 'function' ? bed(p) : bed;
      for (let j = 0; j < 4; j++) this.bed[k * 4 + j] = lies[j]!;
    }
    for (let i = 0; i < I.count; i++) this.idx[this.indices++] = base + I.getX(i);
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new BufferAttribute(this.uv, 2));
    g.setAttribute('color', new BufferAttribute(this.col, 3));
    g.setAttribute('aBed', new BufferAttribute(this.bed, 4));
    g.setIndex(new BufferAttribute(this.idx, 1));
    return bounded(g);
  }
}

/** The mesh and where its parts begin: up to index `bare` the surface, up to `fixed` the droppings (the first to show come first), then loose pieces. */
export interface Strewn {
  geometry: BufferGeometry;
  bare: number;
  fixed: number;
}
/** Soiling at which the first and the last dropping show. */
export const SHOWS = [0.12, 0.92] as const;

/**
 * The whole bedding layer in one mesh: a soft surface, loose crumbs or curls lying on it, and droppings that show as it gets dirty.
 * Heights are relative to the live bedding surface, which the vertex shader adds.
 */
export function beddingMesh(kind: Kind, h: Housing, field: Bedding): Strewn {
  const C = CAGE;
  const rng = makeRng(kind.length * 31 + 5);
  const y = cageFloor(h);
  const sheets = surface(field, y);
  const pill = sheet(
    4,
    6,
    (u, v, o) => o.set(-Math.cos(u * Math.PI), Math.sin(u * Math.PI) * Math.sin(v * 2 * Math.PI), Math.sin(u * Math.PI) * Math.cos(v * 2 * Math.PI)),
    true,
  );
  const L = kind === 'paper' ? null : LOOSE[kind];
  const loose = L ? Array.from({ length: SHAPES }, (_, i) => L.shape(i)) : [];
  const pile = new Pile([
    ...sheets.map(s => s.shape),
    ...Array.from({ length: DROPPINGS }, () => pill),
    ...Array.from({ length: L?.many ?? 0 }, (_, i) => loose[i % SHAPES]!),
  ]);

  const white = lin(0xffffff);
  for (const { shape, over } of sheets)
    // The picture runs on over the edge, and only the upper row moves with the field.
    pile.add(
      shape,
      () => undefined,
      white,
      -1,
      p => [p.x, p.z, BED.surface, p.y < y - 1e-4 ? 1 : 0],
      over,
      y,
    );
  const bare = pile.indices;

  // Droppings: first the ones that show early, mostly along the walls and in the corners.
  const dark = [lin(0x3a2c20), lin(0x4a3828), lin(0x2c211a)];
  const near = (a: number, b: number, reach: number): number => (rng() < 0.5 ? a + 0.02 + rng() ** 2 * reach : b - 0.02 - rng() ** 2 * reach);
  for (let i = 0; i < DROPPINGS; i++) {
    const corner = rng() < 0.6;
    const x = corner ? near(C.x0, C.x1, 0.16) : rng.range(C.x0 + 0.02, C.x1 - 0.02);
    const z = corner ? near(C.z0, C.z1, 0.2) : rng.range(C.z0 + 0.02, C.z1 - 0.02);
    const turn = rng() * 6.283;
    const len = rng.range(0.0046, 0.0064);
    const r = rng.range(0.0019, 0.0024);
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    pile.add(
      pill,
      (v, n) => {
        const along = v.x * len;
        const across = v.z * r * (1 - 0.25 * v.x * v.x) + v.x * v.x * 0.0011;
        v.set(x + along * c + across * s, y + (kind === 'paper' ? 0.0032 : 0.0014) + v.y * r * (1 - 0.25 * v.x * v.x), z - along * s + across * c);
        n.set(n.x * 0.4 * c + n.z * s, n.y, -n.x * 0.4 * s + n.z * c).normalize();
      },
      dark[i % 3]!,
      y,
      [x, z, BED.dropping, SHOWS[0] + (SHOWS[1] - SHOWS[0]) * (i / DROPPINGS)],
    );
  }
  const fixed = pile.indices;

  if (!L) return { geometry: pile.build(), bare, fixed };

  // Loose pieces, in random order so that showing fewer thins them out evenly.
  const out = new Vector3();
  for (let i = 0; i < L.many; i++) {
    const spot = rng();
    const spilt = spot < SPILT;
    const lip = !spilt && spot < SPILT + LIP;
    let x = rng.range(C.x0 + 0.008, C.x1 - 0.008);
    let z = rng.range(C.z0 + 0.008, C.z1 - 0.008);
    if (spot < SPILT + LIP + EDGE) {
      // Rats kick it against the walls, over the lip and a little way out on the table.
      const inward = spilt ? -(0.008 + rng() ** 2 * 0.036) : lip ? rng.range(0.0005, 0.004) : 0.006 + rng() * 0.02;
      const side = Math.floor(rng() * 4);
      if (side === 0) x = C.x0 + inward;
      else if (side === 1) x = C.x1 - inward;
      else if (side === 2) z = C.z0 + inward;
      else z = C.z1 - inward;
    }
    const size = rng.range(...L.size) * (spilt || lip ? 0.72 : 1);
    const foot = spilt ? C.y : lip ? y - 0.0012 : y;
    const turn = rng() * 6.283;
    const tilt = rng.gauss(0, L.tilt);
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const lift = size * L.lift;
    pile.add(
      loose[i % SHAPES]!,
      (v, n) => {
        v.multiplyScalar(size);
        out.set(v.x * ct - v.y * st, v.x * st + v.y * ct, v.z);
        v.set(x + out.x * c + out.z * s, Math.max(foot - (spilt ? 0 : 0.002), foot + lift + out.y), z - out.x * s + out.z * c);
        out.set(n.x * ct - n.y * st, n.x * st + n.y * ct, n.z);
        n.set(out.x * c + out.z * s, out.y, -out.x * s + out.z * c);
      },
      L.tint[i % L.tint.length]!,
      foot,
      [x, z, spilt ? BED.spilt : BED.loose, 0],
    );
  }
  return { geometry: pile.build(), bare, fixed };
}

/** How far inside the wire the lip of the tray stands. */
const INWARD = 0.007;
/**
 * One vertex on every point of the field, and a skirt round it where the pile leans against the bars, down to the lip of the tray. `over`: which way
 * the picture runs on down there.
 */
function surface(field: Bedding, y: number): { shape: BufferGeometry; over: readonly [number, number] }[] {
  const { nx, nz } = field;
  const X = (i: number): number => CAGE.x0 + i * BED_CELL.x;
  const Z = (j: number): number => CAGE.z0 + j * BED_CELL.z;
  const top = sheet(nx - 1, nz - 1, (u, v, o) => o.set(X((1 - u) * (nx - 1)), y, Z(v * (nz - 1))));
  // Each side by itself, from one corner to the next.
  const skirts = (
    [
      [0, -1],
      [0, 1],
      [1, -1],
      [1, 1],
    ] as const
  ).map(([at, sign]) => {
    const cells = (at ? nz : nx) - 1;
    const shape = sheet(cells, 2, (u, v, o) => {
      const t = Math.round((at ? sign : -sign) * (u - 0.5) * cells + cells / 2);
      const inward = v > 0.9 ? INWARD : 0;
      const across = (sign < 0 ? (at ? CAGE.x0 : CAGE.z0) : at ? CAGE.x1 : CAGE.z1) - sign * inward;
      o.set(at ? across : X(t), v ? CAGE.y + CAGE.lip : y, at ? Z(t) : across);
    });
    return { shape, over: at ? ([sign, 0] as const) : ([0, sign] as const) };
  });
  return [{ shape: top, over: [0, 0] }, ...skirts];
}
/** Split woody splinter of hemp stem, one unit long. */
function hurd(i: number): BufferGeometry {
  const w = 0.09 + 0.05 * noise3(i, 2, 3);
  const h = 0.045;
  return sheet(
    3,
    4,
    (u, v, o) => {
      const a = v * 2 * Math.PI + 0.78;
      const t = u - 0.5;
      const e = Math.abs(t) > 0.4 ? 0.55 : 1;
      o.set(t, Math.sin(a) * h * 1.41 * e + 0.04 * Math.sin(u * 3 + i), Math.cos(a) * w * 1.41 * e + 0.05 * noise3(u * 3, i, 1));
    },
    true,
  );
}
/** Thin plane curl of aspen, one unit long. */
function curl(i: number): BufferGeometry {
  const bend = [0.6, 1.4, 2.4, 3.4, 1, 4.4, 1.8, 2.9, 0.8][i]!;
  const w = 0.24 + 0.1 * noise3(i, 1, 1);
  const rad = 1 / bend;
  return sheet(9, 1, (u, v, o) => {
    const t = u - 0.5;
    const a = t * bend;
    const wide = 2 * w * (0.8 + 0.3 * noise3(t * 5, v * 3, i));
    o.set(Math.sin(a) * rad, (1 - Math.cos(a)) * rad, (v - 0.5) * wide + t * 0.16 * ((i % 3) - 1));
  });
}

/** Soft contact shade under and around everything that stands on the bedding, as bytes for the shade texture. */
export function contactShade(placed: readonly Placed[], h: Housing, out: Uint8Array): void {
  const C = CAGE,
    { nx, nz } = SHADE,
    y = cageFloor(h),
    boxes: Box[] = [...placed.filter(p => p.item.zone === 'cage' && p.kind !== 'ramp').flatMap(p => p.boxes)].filter(
      b => b.y - b.hy < y + 0.22 && b.hx > 0.008,
    );
  const X = (i: number): number => C.x0 + ((i + 0.5) / nx) * (C.x1 - C.x0),
    Z = (j: number): number => C.z0 + ((j + 0.5) / nz) * (C.z1 - C.z0),
    /** The first and the last of `n` cells from `a` to `b` that can be less than `r` from `at`. */
    cells = (at: number, r: number, a: number, b: number, n: number): [number, number] => [
      Math.max(0, Math.floor(((at - r - a) / (b - a)) * n) - 1),
      Math.min(n - 1, Math.ceil(((at + r - a) / (b - a)) * n)),
    ];
  open.fill(1);
  for (const b of boxes) {
    const gap = Math.max(0, b.y - b.hy - y),
      reach = 0.035 + Math.min(0.05, b.hy * 0.5) + gap * 0.6,
      solid = gap < 0.02 ? 0.78 : 0.62 * Math.exp(-gap / 0.13),
      far = Math.hypot(b.hx, b.hz) + reach,
      [i0, i1] = cells(b.x, far, C.x0, C.x1, nx),
      [j0, j1] = cells(b.z, far, C.z0, C.z1, nz);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = distXZ(b, X(i), Z(j));
        if (d <= reach) open[j * nx + i]! *= 1 - solid * (d <= 0 ? 1 : (1 - d / reach) ** 2);
      }
  }
  for (let j = 0; j < nz; j++) {
    const wire = h.divider ? 1 - 0.12 * Math.exp(-(((Z(j) - DIVIDER_Z) / 0.01) ** 2)) : 1;
    for (let k = j * nx; k < (j + 1) * nx; k++) out[k] = Math.round(255 * Math.max(0.3, open[k]! * wire));
  }
}
/** Share of the light that reaches each cell of the shade texture. */
const open = new Float64Array(SHADE.nx * SHADE.nz);
