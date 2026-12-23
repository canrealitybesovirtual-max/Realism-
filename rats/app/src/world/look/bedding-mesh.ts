import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Vector3 } from 'three';
import { makeRng } from '../../core/rng';
import type { Housing } from '../../core/types';
import { CAGE, DIVIDER_Z, cageFloor } from '../kinds';
import { cups, type Placed } from '../layout';
import { distXZ, type Box } from '../shapes';
import { lin } from './bucket';
import { blob, noise3, shaped, sheet } from './forms';
import { SHADE } from './materials';

type Kind = Exclude<Housing['bedding'], 'none'>;
/** Colours of loose pieces, matched to the baked tiles. */
const TINT: Record<Kind, Color[]> = {
  paper: [lin(0xe0d9cb), lin(0xd3cbbb), lin(0xe8e2d5)], hemp: [lin(0xcbb48f), lin(0xb99f78), lin(0xdac7a5)], aspen: [lin(0xd9bf94), lin(0xcba97a), lin(0xe4cfa8)],
};
const LOOSE: Record<Kind, number> = { paper: 1000, hemp: 1500, aspen: 1500 };

/**
 * The whole bedding layer in one mesh: a soft surface, loose crumbs or curls lying on it, and droppings that show as it gets dirty.
 * Heights are relative to the live bedding surface, which the vertex shader adds.
 */
export function beddingMesh(kind: Kind, h: Housing): { geometry: BufferGeometry; surface: number } {
  const C = CAGE, rng = makeRng(kind.length * 31 + 5), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], bed: number[] = [], idx: number[] = [], p = new Vector3(), y = cageFloor(h);
  const emit = (g: BufferGeometry, place: (v: Vector3, n: Vector3) => void, c: Color, ax: number, az: number, k: number, on: number): void => {
    const P = g.attributes.position!, N = g.attributes.normal!, n = new Vector3(), base = pos.length / 3;
    for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); place(p, n); const low = 0.72 + 0.28 * Math.min(1, Math.max(0, (p.y - y) / 0.004)); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(p.x, p.z); col.push(c.r * low, c.g * low, c.b * low); bed.push(ax, az, k, on); }
    const I = g.index!; for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
  };
  // Surface: tapers down to the tray lip in the last two centimetres, with a crumbly edge.
  const nx = 48, nz = 80, m = 0.0035, w = C.x1 - C.x0 - 2 * m, d = C.z1 - C.z0 - 2 * m;
  const surf = sheet(nx, nz, (u, v, o) => { const x = C.x0 + m + (1 - u) * w, z = C.z0 + m + v * d, e = Math.min(x - C.x0, C.x1 - x, z - C.z0, C.z1 - z), t = Math.min(1, e / 0.018); o.set(x, y - 0.0065 * (1 - t) ** 2 * (0.7 + 0.6 * noise3(x * 60, z * 60, 1)) + 0.0011 * noise3(x * 70, z * 70, 4) * t, z); });
  { const P = surf.attributes.position!, N = surf.attributes.normal!; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); pos.push(x, P.getY(i), z); nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(x, z); col.push(1, 1, 1); bed.push(x, z, 0, 0); } for (let i = 0; i < surf.index!.count; i++) idx.push(surf.index!.getX(i)); }
  // Droppings: first the ones that show early, mostly along the walls and in the corners.
  const pill = blob(1, 0), dark = [lin(0x3a2c20), lin(0x4a3828), lin(0x2c211a)];
  for (let i = 0; i < 95; i++) {
    const corner = rng() < 0.6, x = corner ? (rng() < 0.5 ? C.x0 + 0.02 + rng() ** 2 * 0.16 : C.x1 - 0.02 - rng() ** 2 * 0.16) : rng.range(C.x0 + 0.02, C.x1 - 0.02), z = corner ? (rng() < 0.5 ? C.z0 + 0.02 + rng() ** 2 * 0.2 : C.z1 - 0.02 - rng() ** 2 * 0.2) : rng.range(C.z0 + 0.02, C.z1 - 0.02);
    const a = rng() * 6.283, l = rng.range(0.0042, 0.0062), r = rng.range(0.0019, 0.0025), c = Math.cos(a), s = Math.sin(a);
    emit(pill, (v, n) => { const bend = v.x * v.x * 0.0008, vx = v.x * l, vy = v.y * r, vz = v.z * r + bend; v.set(x + vx * c + vz * s, y + 0.0014 + vy, z - vx * s + vz * c); n.set(n.x * 0.4 * c + n.z * s, n.y, -n.x * 0.4 * s + n.z * c).normalize(); }, dark[i % 3]!, x, z, 2, 0.12 + 0.8 * (i / 95));
  }
  const surface = idx.length;
  // Loose pieces, in random order so that showing fewer thins them out evenly.
  const forms = Array.from({ length: 6 }, (_, i) => kind === 'paper' ? crumb(i, i % 3 === 0 ? 1 : 0) : kind === 'hemp' ? hurd(i) : curl(i)), out = new Vector3(), many = LOOSE[kind];
  for (let i = 0; i < many; i++) {
    const edge = rng() < 0.3; let x = rng.range(C.x0 + 0.008, C.x1 - 0.008), z = rng.range(C.z0 + 0.008, C.z1 - 0.008);
    if (edge) { const s = Math.floor(rng() * 4), q = 0.006 + rng() * 0.02; if (s === 0) x = C.x0 + q; else if (s === 1) x = C.x1 - q; else if (s === 2) z = C.z0 + q; else z = C.z1 - q; }
    const a = rng() * 6.283, tilt = rng.gauss(0, kind === 'paper' ? 0.8 : 0.24), size = kind === 'paper' ? rng.range(0.0022, 0.0052) : kind === 'hemp' ? rng.range(0.009, 0.02) : rng.range(0.012, 0.024), c = Math.cos(a), s = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt), lift = kind === 'paper' ? size * 0.32 : kind === 'hemp' ? 0.0016 : 0.0009;
    emit(forms[i % 6]!, (v, n) => { v.multiplyScalar(size); out.set(v.x * ct - v.y * st, v.x * st + v.y * ct, v.z); v.set(x + out.x * c + out.z * s, Math.max(y - 0.002, y + lift + out.y), z - out.x * s + out.z * c); out.set(n.x * ct - n.y * st, n.x * st + n.y * ct, n.z); n.set(out.x * c + out.z * s, out.y, -out.x * s + out.z * c); }, TINT[kind][i % 3]!, x, z, 1, i / many);
  }
  const g = new BufferGeometry(), f = (a: number[], k: number): BufferAttribute => new BufferAttribute(new Float32Array(a), k);
  g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('uv', f(uv, 2)); g.setAttribute('color', f(col, 3)); g.setAttribute('aBed', f(bed, 4)); g.setIndex(idx); g.computeBoundingSphere();
  return { geometry: g, surface };
}

/** Torn tuft of paper pulp. */
function crumb(i: number, detail: number): BufferGeometry {
  return shaped(new IcosahedronGeometry(1, detail), p => { const r = 0.95 + 0.5 * noise3(p.x * 1.3 + i * 5, p.y * 1.3, p.z * 1.3) + 0.42 * noise3(p.x * 3.1, p.y * 3.1 + i, p.z * 3.1); p.set(p.x * r * 1.2, p.y * r * 0.7, p.z * r * 0.92); }, true);
}
function hurd(i: number): BufferGeometry {
  const w = 0.09 + 0.05 * noise3(i, 2, 3), h = 0.045; return sheet(3, 4, (u, v, o) => { const a = v * 2 * Math.PI + 0.78, t = u - 0.5, e = Math.abs(t) > 0.4 ? 0.55 : 1; o.set(t, Math.sin(a) * h * 1.41 * e + 0.04 * Math.sin(u * 3 + i), Math.cos(a) * w * 1.41 * e + 0.05 * noise3(u * 3, i, 1)); }, true);
}
function curl(i: number): BufferGeometry {
  // Double-sided by hand: the same strip there and back.
  const bend = [0.6, 1.4, 2.4, 3.4, 1, 4.4][i]!, w = 0.24 + 0.1 * noise3(i, 1, 1), rad = 1 / bend, n = 6;
  return sheet(n * 2 + 1, 1, (u, v, o) => { const k = Math.round(u * (n * 2 + 1)), back = k > n, t = (back ? 2 * n + 1 - k : k) / n - 0.5, a = t * bend, e = back ? 0.012 : 0; o.set(Math.sin(a) * (rad - e), (1 - Math.cos(a)) * (rad - e) + e, (v - 0.5) * 2 * w * (0.8 + 0.3 * noise3(t * 5, v * 3, i)) + t * 0.16 * ((i % 3) - 1)); });
}

/** Soft contact shade under and around everything that stands on the bedding, as bytes for the shade texture. */
export function contactShade(placed: readonly Placed[], h: Housing, out: Uint8Array): void {
  const C = CAGE, { nx, nz } = SHADE, y = cageFloor(h), boxes: Box[] = [...placed.filter(p => p.item.zone === 'cage' && p.kind !== 'ramp').flatMap(p => p.boxes), ...cups()].filter(b => b.y - b.hy < y + 0.22 && b.hx > 0.008);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = C.x0 + ((i + 0.5) / nx) * (C.x1 - C.x0), z = C.z0 + ((j + 0.5) / nz) * (C.z1 - C.z0); let open = 1;
    for (const b of boxes) {
      const gap = Math.max(0, b.y - b.hy - y), d = distXZ(b, x, z), reach = 0.035 + Math.min(0.05, b.hy * 0.5) + gap * 0.6; if (d > reach) continue;
      const solid = gap < 0.02 ? 0.78 : 0.62 * Math.exp(-gap / 0.13); open *= 1 - solid * (d <= 0 ? 1 : (1 - d / reach) ** 2);
    }
    if (h.divider) open *= 1 - 0.12 * Math.exp(-(((z - DIVIDER_Z) / 0.01) ** 2));
    out[j * nx + i] = Math.round(255 * Math.max(0.12, open));
  }
}
