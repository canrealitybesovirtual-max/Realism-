import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';
import { makeRng } from '../../core/rng';
import type { Housing } from '../../core/types';
import { BED_CELL, type Bedding } from '../bedding';
import { CAGE, DIVIDER_Z, cageFloor } from '../kinds';
import type { Placed } from '../layout';
import { distXZ, type Box } from '../shapes';
import { lin } from './bucket';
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

/** Vertex streams of the whole layer while it is put together. */
class Pile {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly col: number[] = [];
  private readonly bed: number[] = [];
  private readonly idx: number[] = [];
  private readonly p = new Vector3();
  private readonly n = new Vector3();
  get indices(): number {
    return this.idx.length;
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
    bed: (v: Vector3) => [number, number, number, number],
    over: readonly [number, number] = [0, 0],
    edge = 0,
  ): void {
    const P = g.attributes.position!;
    const N = g.attributes.normal!;
    const I = g.index!;
    const base = this.pos.length / 3;
    const { p, n } = this;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i);
      place(p, n);
      const low = 0.8 + 0.2 * Math.min(1, Math.max(0, (p.y - y) / 0.004));
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      const down = Math.max(0, edge - p.y);
      this.uv.push(p.x + over[0] * down, p.z + over[1] * down);
      this.col.push(c.r * low, c.g * low, c.b * low);
      this.bed.push(...bed(p));
    }
    for (let i = 0; i < I.count; i++) this.idx.push(base + I.getX(i));
  }
  build(): BufferGeometry {
    const g = new BufferGeometry();
    const f = (a: number[], k: number): BufferAttribute => new BufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', f(this.pos, 3));
    g.setAttribute('normal', f(this.nor, 3));
    g.setAttribute('uv', f(this.uv, 2));
    g.setAttribute('color', f(this.col, 3));
    g.setAttribute('aBed', f(this.bed, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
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
  const pile = new Pile();
  const y = cageFloor(h);

  surface(pile, field, y);
  const bare = pile.indices;

  // Droppings: first the ones that show early, mostly along the walls and in the corners.
  const pill = sheet(
    4,
    6,
    (u, v, o) => o.set(-Math.cos(u * Math.PI), Math.sin(u * Math.PI) * Math.sin(v * 2 * Math.PI), Math.sin(u * Math.PI) * Math.cos(v * 2 * Math.PI)),
    true,
  );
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
      () => [x, z, BED.dropping, SHOWS[0] + (SHOWS[1] - SHOWS[0]) * (i / DROPPINGS)],
    );
  }
  const fixed = pile.indices;

  if (kind === 'paper') return { geometry: pile.build(), bare, fixed };

  // Loose pieces, in random order so that showing fewer thins them out evenly.
  const L = LOOSE[kind];
  const forms = Array.from({ length: SHAPES }, (_, i) => L.shape(i));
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
      forms[i % SHAPES]!,
      (v, n) => {
        v.multiplyScalar(size);
        out.set(v.x * ct - v.y * st, v.x * st + v.y * ct, v.z);
        v.set(x + out.x * c + out.z * s, Math.max(foot - (spilt ? 0 : 0.002), foot + lift + out.y), z - out.x * s + out.z * c);
        out.set(n.x * ct - n.y * st, n.x * st + n.y * ct, n.z);
        n.set(out.x * c + out.z * s, out.y, -out.x * s + out.z * c);
      },
      L.tint[i % L.tint.length]!,
      foot,
      () => [x, z, spilt ? BED.spilt : BED.loose, 0],
    );
  }
  return { geometry: pile.build(), bare, fixed };
}

/** How far inside the wire the lip of the tray stands. */
const INWARD = 0.007;
/** One vertex on every point of the field, and a skirt round it where the pile leans against the bars, down to the lip of the tray. */
function surface(pile: Pile, field: Bedding, y: number): void {
  const { nx, nz } = field;
  const X = (i: number): number => CAGE.x0 + i * BED_CELL.x;
  const Z = (j: number): number => CAGE.z0 + j * BED_CELL.z;
  const white = lin(0xffffff);
  const top = sheet(nx - 1, nz - 1, (u, v, o) => o.set(X((1 - u) * (nx - 1)), y, Z(v * (nz - 1))));
  pile.add(
    top,
    () => undefined,
    white,
    -1,
    p => [p.x, p.z, BED.surface, 0],
  );
  // Each side by itself, from one corner to the next.
  for (const [at, sign] of [
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    const cells = (at ? nz : nx) - 1;
    const skirt = sheet(cells, 2, (u, v, o) => {
      const t = Math.round((at ? sign : -sign) * (u - 0.5) * cells + cells / 2);
      const inward = v > 0.9 ? INWARD : 0;
      const across = (sign < 0 ? (at ? CAGE.x0 : CAGE.z0) : at ? CAGE.x1 : CAGE.z1) - sign * inward;
      o.set(at ? across : X(t), v ? CAGE.y + CAGE.lip : y, at ? Z(t) : across);
    });
    // The picture runs on over the edge, and only the upper row moves with the field.
    pile.add(
      skirt,
      () => undefined,
      white,
      -1,
      p => [p.x, p.z, BED.surface, p.y < y - 1e-4 ? 1 : 0],
      at ? [sign, 0] : [0, sign],
      y,
    );
  }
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
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = C.x0 + ((i + 0.5) / nx) * (C.x1 - C.x0),
        z = C.z0 + ((j + 0.5) / nz) * (C.z1 - C.z0);
      let open = 1;
      for (const b of boxes) {
        const gap = Math.max(0, b.y - b.hy - y),
          d = distXZ(b, x, z),
          reach = 0.035 + Math.min(0.05, b.hy * 0.5) + gap * 0.6;
        if (d > reach) continue;
        const solid = gap < 0.02 ? 0.78 : 0.62 * Math.exp(-gap / 0.13);
        open *= 1 - solid * (d <= 0 ? 1 : (1 - d / reach) ** 2);
      }
      if (h.divider) open *= 1 - 0.12 * Math.exp(-(((z - DIVIDER_Z) / 0.01) ** 2));
      out[j * nx + i] = Math.round(255 * Math.max(0.3, open));
    }
}
