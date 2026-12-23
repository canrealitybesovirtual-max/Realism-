import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix4, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { makeRng, hash32 } from '../../core/rng';
import { D, MAZE, MAZE_GOAL, MAZE_START, MAZE_X0, MAZE_Z0 } from '../kinds';
import type { Placed } from '../layout';
import { at, Bucket, lin } from './bucket';
import { arc, blob, board, cord, loop, moved, noise3, outline, pipe, rbox, rod, shaped, sheet, turned } from './forms';

/** Merged geometry by material for one part of the room. */
export class Buckets { readonly wood = new Bucket(); readonly solid = new Bucket(); readonly fabric = new Bucket(); readonly card = new Bucket(); }

// ───────────────────────────────────────────── colours: oiled birch, steel, stoneware and washed fleece
const PLY = lin(0xffffff), PLY_WARM = lin(0xf6ebdc), OAK = lin(0xd3b89c);
const STEEL = { color: lin(0xc6c8ca), rough: 0.3, metal: 1 }, DARK_STEEL = { color: lin(0x8c8f92), rough: 0.42, metal: 1 };
const FLEECE = [lin(0xb9c4ae), lin(0xd9c3b4), lin(0xaebccb), lin(0xd8d0c2)], CREAM = lin(0xece4d6), GLAZE = [lin(0xe8e0d0), lin(0xa9b7a4), lin(0xc9a08c), lin(0xaab6c2)], CLAY = lin(0xb48f70);
const pick = <T>(a: readonly T[], i: number): T => a[((i % a.length) + a.length) % a.length]!;
const I4 = new Matrix4(), PI = Math.PI;

/** The part of a geometry made of the given vertex indices, without the rest. */
function subset(g: BufferGeometry, index: readonly number[]): BufferGeometry {
  const map = new Map<number, number>(), order: number[] = [], out = new BufferGeometry(), idx = index.map(i => { let k = map.get(i); if (k === undefined) { k = order.length; map.set(i, k); order.push(i); } return k; });
  for (const name of ['position', 'normal', 'uv']) { const s = g.attributes[name]; if (!s) continue; const a = new Float32Array(order.length * s.itemSize); order.forEach((v, i) => { for (let c = 0; c < s.itemSize; c++) a[i * s.itemSize + c] = s.getComponent(v, c); }); out.setAttribute(name, new BufferAttribute(a, s.itemSize)); }
  if (!out.attributes.uv) out.setAttribute('uv', new BufferAttribute(new Float32Array(order.length * 2), 2));
  return out.setIndex(idx);
}

/** Ply panel: the two faces show veneer, the cut edges show the plies. `thin` is the axis across the thickness. */
function ply(b: Bucket, g: BufferGeometry, m: Matrix4, o: { thin: 'x' | 'y' | 'z'; grain?: 'x' | 'y' | 'z'; color?: Color; ao?: (p: Vector3, n: Vector3) => number; rough?: number; /** a block of solid wood: no plies on its sides */ block?: boolean }): void {
  const N = g.attributes.normal!, I = g.index, count = I ? I.count : N.count, flat: number[] = [], sides: number[] = [], n = new Vector3(), p = new Vector3(), k = (i: number): number => I ? I.getX(i) : i;
  // Split triangles by which way they face, so each gets the right texture direction.
  for (let i = 0; i < count; i += 3) { const x = k(i), y = k(i + 1), z = k(i + 2); n.fromBufferAttribute(N, x).add(p.fromBufferAttribute(N, y)).add(p.fromBufferAttribute(N, z)).normalize(); (Math.abs(n[o.thin]) < 0.6 ? sides : flat).push(x, y, z); }
  const base = { color: o.color ?? PLY, rough: o.rough ?? 0.5, ...(o.ao && { ao: o.ao }) };
  b.add(subset(g, flat), m, { ...base, grain: o.grain ?? 'x' });
  if (!sides.length) return;
  if (o.block) { b.add(subset(g, sides), m, { ...base, rough: 0.58, grain: o.grain ?? 'x' }); return; }
  // Edge texture runs along the edge with the thickness across it.
  const e = subset(g, sides), E = e.attributes.position!, M = e.attributes.normal!, U = e.attributes.uv!;
  for (let i = 0; i < E.count; i++) { p.fromBufferAttribute(E, i); n.fromBufferAttribute(M, i); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z), along = o.thin === 'y' ? (ax > az ? p.z : p.x) : o.thin === 'x' ? (ay > az ? p.z : p.y) : ay > ax ? p.x : p.y; U.setXY(i, along + 0.17, p[o.thin] + 0.5); }
  b.add(e, m, { ...base, rough: 0.62, extra: 1, uv: 'keep' });
}

export function build(p: Placed, B: Buckets): void {
  const M = at(p.x, p.y, p.z, p.yaw), seed = hash32(p.item.id), v = p.item.variant;
  switch (p.kind) {
    case 'foodBowl': bowl(B, M, v); break;
    case 'waterBottle': bottle(B, M); break;
    case 'wheel': wheelStand(B, M); break;
    case 'tunnel': tunnel(B, M, v, p.item.wear, seed); break;
    case 'hammock': straps(B, p, M); break;
    case 'nestBox': nest(B, M); break;
    case 'chewBlock': chew(B, M, p.item.wear, seed); break;
    case 'digBox': digBox(B, M); break;
    case 'shelf': shelf(B, M); break;
    case 'ramp': ramp(B, M, p.rise); break;
    case 'rope': rope(B, p); break;
    case 'lever': lever(B, M); break;
    case 'gap': gap(B, M, v); break;
    case 'nesting': nesting(B, M, p.item.amount, seed); break;
    case 'mazeWall': mazeWall(B, M); break;
    default: break;
  }
}

function bowl(B: Buckets, M: Matrix4, v: number): void {
  const { r, h, inner, depth } = D.bowl, y0 = h - depth;
  // Stoneware crock: unglazed foot, glazed wall, rolled rim, smooth well.
  const g = turned([[0, 0.0022], [r * 0.78, 0.0022], ...arc(r * 0.86, 0.0018, 0.0018, -PI / 2, 0, 3), [r * 0.93, 0.008], [r * 0.955, h * 0.55], [r * 0.985, h - 0.007], ...arc(r - 0.0042, h - 0.0038, 0.0042, -0.3, PI * 0.98, 9), [inner - 0.0015, h - 0.009], ...arc(inner - 0.014, y0 + 0.0125, 0.0125, 0.1, -PI / 2, 7), [0, y0 + 0.0002]], 56), glaze = pick(GLAZE, v);
  B.solid.add(g, M, { color: (p) => p.y < 0.0068 && Math.hypot(p.x, p.z) > 0.03 ? CLAY : glaze, rough: 0.2, extra: 1, ao: (p, n) => { const q = Math.hypot(p.x, p.z); return q < inner && p.y > y0 - 0.001 && n.y > -0.2 ? 0.5 + 0.5 * Math.min(1, (p.y - y0) / depth) : p.y < 0.004 ? 0.35 : 0.75 + 0.25 * Math.min(1, p.y / 0.02); } });
}

function bottle(B: Buckets, M: Matrix4): void {
  const { r, tip, tipY } = D.bottle, z = -r - 0.008, cap = pick(FLEECE, 0);
  // Screw cap with a ribbed skirt, steel spout through the bars, spring clip round the bottle.
  const ribs = 28, skirt = shaped(new CylinderGeometry(0.0205, 0.0205, 0.021, ribs * 2, 3), (q) => { const a = Math.atan2(q.x, q.z), k = Math.hypot(q.x, q.z); if (k > 0.01) { const s = 1 - 0.045 * (0.5 - 0.5 * Math.cos(a * ribs)); q.x *= s; q.z *= s; } });
  B.solid.add(moved(skirt, 0, 0.1155, z), M, { color: cap.clone().multiplyScalar(0.7), rough: 0.42, ao: 0.85 });
  B.solid.add(moved(turned([[0.0062, -0.006], [0.0085, -0.004], [0.0092, 0], [0.0195, 0.0012], [0.0202, 0.003]], 32), 0, 0.104, z), M, { color: cap.clone().multiplyScalar(0.7), rough: 0.42, ao: 0.7 });
  const bend = pipe([[0, 0.112, z], [0, 0.1, z + 0.001], [0, 0.0935, z + 0.012], [0, 0.0915, -0.008], [0, tipY + 0.001, tip - 0.002]], 0.0041, 30, 14);
  B.solid.add(bend, M, STEEL);
  const dir = Math.atan2(0.0045, 0.03); // the spout looks slightly down
  B.solid.add(turned([[0.0041, 0], [0.0047, 0.0006], [0.0047, 0.003], [0.004, 0.0045], [0.0033, 0.005], [0.0027, 0.0046]], 18), M.clone().multiply(at(0, tipY + 0.0014, tip - 0.0042, 0, PI / 2 + dir)), STEEL);
  B.solid.add(new SphereGeometry(0.0031, 14, 10), M.clone().multiply(at(0, tipY + 0.0007, tip + 0.0004)), { color: lin(0xe6e8ea), rough: 0.14, metal: 1 });
  for (const y of [0.148, 0.218]) {
    const pts: Vector3[] = []; for (let i = 0; i <= 26; i++) { const a = -0.42 * PI + (i / 26) * 1.84 * PI; pts.push(new Vector3(Math.cos(a + PI / 2) * (r + 0.0021), y, z + Math.sin(a + PI / 2) * (r + 0.0021))); }
    const first = pts[0]!, last = pts[pts.length - 1]!;
    B.solid.add(pipe([[first.x * 0.9, y - 0.004, 0.0035], [first.x * 0.95, y - 0.001, 0.001], ...pts.map(q => [q.x, q.y, q.z] as const), [last.x * 0.95, y - 0.001, 0.001], [last.x * 0.9, y - 0.004, 0.0035]], 0.0011, 70, 6), M, STEEL);
  }
}

/** Glass of the bottle in its own frame (drawn with its own see-through material). */
export function bottleGlass(): BufferGeometry {
  const { r } = D.bottle, z = -r - 0.008;
  return moved(turned([[0.0165, 0.125], [0.0168, 0.129], [0.0185, 0.133], [r - 0.0035, 0.1405], ...arc(r - 0.006, 0.1475, 0.006, -0.6, 0, 4), [r, 0.18], [r, 0.245], ...arc(r - 0.009, 0.262, 0.009, 0, PI / 2, 6), [0.012, 0.2712], [0.0002, 0.269]], 40), 0, 0, z);
}
export const BOTTLE_FULL = 0.246, BOTTLE_EMPTY = 0.128;

export function wheelRotor(): BufferGeometry {
  const { r, w } = D.wheel, b = new Bucket(), z0 = -w / 2, z1 = w / 2, wall = (p: Vector3): number => Math.hypot(p.x, p.y) < r + 0.0005 ? 0.55 + 0.45 * Math.min(1, Math.max(0, (p.z - z0) / w)) : 0.9;
  // Back: one round of ply. Rim: bent ply. Track: a cork strip with thin battens a paw can push on.
  const disc = turned([[0, -0.003], [r + 0.0055, -0.003], ...arc(r + 0.0057, -0.0015, 0.0015, -PI / 2, PI / 2, 4), [r + 0.0055, 0], [0.0002, 0.003], [0, 0.003]].map(([a, y]) => [a!, y!] as const), 72);
  ply(b, disc, at(0, 0, z0 - 0.003, 0, PI / 2), { thin: 'y', grain: 'x', ao: (p) => p.y > 0 ? 0.62 : 0.8 });
  const tube = (rad: number, out: boolean): BufferGeometry => sheet(72, 2, (u, t, o) => { const a = (out ? 1 : -1) * u * 2 * PI; o.set(Math.cos(a) * rad, Math.sin(a) * rad, z0 - 0.004 + t * (w + 0.004)); });
  b.add(tube(r + 0.0045, true), I4, { color: PLY, rough: 0.5, uv: 'box', grain: 'z', ao: 0.9 });
  b.add(tube(r, false), I4, { color: lin(0xb9a892), rough: 0.88, uv: 'box', grain: 'z', ao: wall });
  const lip = turned([[r, -0.002], [r + 0.0045, -0.002], ...arc(r + 0.0035, 0.001, 0.0012, 0, PI, 4), [r, 0.0012]], 72);
  b.add(lip, at(0, 0, z1, 0, PI / 2), { color: PLY_WARM, rough: 0.55, extra: 0 });
  for (let i = 0, n = 44; i < n; i++) { const a = (i / n) * 2 * PI; b.add(rbox(0.0032, 0.0016, w - 0.004, 0.0007, 1), new Matrix4().makeRotationZ(a).multiply(at(0, -r + 0.0006, 0)), { color: OAK, rough: 0.6, grain: 'z', ao: 0.8 }); }
  return b.build();
}
function wheelStand(B: Buckets, M: Matrix4): void {
  const { hub, back } = D.wheel, z = -back + 0.008;
  const plate = outline([[-0.075, -0.0], [0.075, -0.0], ...Array.from({ length: 13 }, (_, i): [number, number] => { const a = (i / 12) * PI; return [Math.cos(a) * 0.026, hub + Math.sin(a) * 0.026]; })], 0.012);
  ply(B.wood, plate, M.clone().multiply(at(0, 0.004, z)), { thin: 'z', grain: 'y' });
  ply(B.wood, rbox(0.2, 0.008, back + 0.045, 0.003), M.clone().multiply(at(0, 0.004, (0.045 - back) / 2)), { thin: 'y', ao: (_p, n) => n.y > 0.5 ? 0.55 : 0.8 });
  // Axle, washers and a domed nut.
  const y = hub, s = (g: BufferGeometry, zz: number, k = STEEL): void => { B.solid.add(g, M.clone().multiply(at(0, y, zz, 0, PI / 2)), k); };
  s(rod(0.004, back - 0.03, 14), -(back + 0.03) / 2); s(rod(0.0105, 0.0016, 24), -0.0485); s(turned([[0, 0.0062], [0.003, 0.0058], [0.0052, 0.004], [0.006, 0.0015], [0.006, 0]].reverse().map(q => [q[0]!, q[1]!] as const), 20), -0.0478, DARK_STEEL); s(rod(0.0085, 0.0014, 24), z - 0.0068);
}

function tunnel(B: Buckets, M: Matrix4, v: number, wear: number, seed: number): void {
  const { r, inner, len } = D.tunnel, L = len / 2;
  if (v === 1) {
    // Quilted fleece tube on three hoops, lined in cream.
    const col = pick(FLEECE, seed), R = (t: number, a: number): number => r - 0.0025 + 0.0022 * Math.cos(t * 6 * PI * 2) + 0.0016 * noise3(t * 14, Math.cos(a) * 2.4 + 9, Math.sin(a) * 2.4) - (Math.sin(a) > 0 ? 0.003 * Math.sin(a) * (0.5 - 0.5 * Math.cos(t * 4 * PI)) : 0);
    const skin = (k: number, dir: number): BufferGeometry => sheet(48, 32, (t, u, o) => { const a = dir * u * 2 * PI, q = R(t, a) - k; o.set(Math.cos(a) * q, r - 0.001 + Math.sin(a) * q, -L + t * len); }, true);
    B.fabric.add(skin(0, 1), M, { color: col, rough: 0.95, ao: (p, n) => p.y < 0.02 ? 0.55 : 0.82 + 0.18 * n.y });
    B.fabric.add(skin(0.0035, -1), M, { color: CREAM, rough: 0.95, ao: (p) => 0.2 + 0.6 * (Math.abs(p.z) / L) ** 3 });
    for (const t of [0, 0.5, 1]) { const z = -L + t * len, pts = Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * 2 * PI, q = R(t, a) - (t === 0.5 ? 0.0005 : 0.0018); return new Vector3(Math.cos(a) * q, r - 0.001 + Math.sin(a) * q, z); }); B.fabric.add(loop(pts, t === 0.5 ? 0.0022 : 0.0042, 8), M, { color: t === 0.5 ? col.clone().multiplyScalar(0.8) : CREAM, rough: 0.95 }); }
    return;
  }
  if (v === 2) {
    // Length of drain pipe with a push-fit collar.
    const P = lin(0xd3d2cc), prof: [number, number][] = [[inner, -L + 0.001], [inner + 0.0012, -L], [r - 0.0032, -L], [r - 0.0022, -L + 0.001], [r - 0.0022, L - 0.062], [r - 0.0002, L - 0.056], [r - 0.0002, L - 0.02], ...arc(r - 0.002, L - 0.014, 0.0022, -1.2, 1.2, 4), [r - 0.0002, L - 0.008], [r - 0.0002, L - 0.0008], [r - 0.0014, L], [inner + 0.0016, L], [inner, L - 0.001]];
    const tube = turned(prof, 48); tube.computeVertexNormals();
    B.solid.add(tube, M.clone().multiply(at(0, r, 0, 0, PI / 2)), { color: P, rough: 0.36, ao: 0.9 });
    B.solid.add(sheet(48, 10, (u, t, o) => { const a = u * 2 * PI; o.set(Math.cos(a) * inner, r + Math.sin(a) * inner, -L + 0.001 + t * (len - 0.002)); }), M, { color: P, rough: 0.4, ao: (p) => 0.22 + 0.65 * (Math.abs(p.z) / L) ** 3 });
    return;
  }
  // Cardboard tube wound from strips; the ends get ragged where they are chewed.
  const bite = (a: number, end: number): number => { const n = noise3(Math.cos(a) * 3.1 + end * 7 + (seed % 97), Math.sin(a) * 3.1, 3), f = noise3(Math.cos(a) * 11 + end * 3, Math.sin(a) * 11, (seed % 31) + 5); return (0.0006 + (0.012 + 0.05 * wear) * Math.max(0, n - 0.42 + wear * 0.5) + 0.0016 * Math.max(0, f) * (0.4 + wear * 3)); };
  const t = 0.0038, zAt = (u: number, a: number): number => { const s = u * 2 - 1, k = L - bite(a, s > 0 ? 1 : 0); return s * k; };
  const shell = (rad: number, dir: number): BufferGeometry => sheet(12, 48, (u, w, o) => { const a = dir * w * 2 * PI; o.set(Math.cos(a) * rad, r + Math.sin(a) * rad, zAt(u, a)); }, true);
  const uv = (g: BufferGeometry): BufferGeometry => { const P = g.attributes.position!, U = g.attributes.uv!; for (let i = 0; i < P.count; i++) U.setXY(i, P.getZ(i) + 0.5, U.getY(i) * 2 * PI * r); return g; };
  for (const [rad, dir] of [[r - 0.0006, 1], [r - 0.0006 - t, -1]] as const) {
    B.card.add(uv(shell(rad, dir)), M, { color: PLY, rough: 0.93, uv: 'keep', ao: dir > 0 ? (q, n) => q.y < 0.02 ? 0.5 : 0.85 + 0.15 * n.y : (q) => 0.2 + 0.62 * (Math.abs(q.z) / L) ** 3 });
  }
  for (const s of [0, 1]) B.card.add(uv(sheet(2, 48, (u, w, o) => { const a = (s ? 1 : -1) * w * 2 * PI, q = r - 0.0006 - u * t; o.set(Math.cos(a) * q, r + Math.sin(a) * q, zAt(s, a)); }, true)), M, { color: lin(0xe9dccb), rough: 1, uv: 'keep' });
}

/** Fleece bed of the hammock: rest shape, with a second shape for a sleeping rat's weight. Own frame, y 0 at the corners. */
export function hammockCloth(sag: (s: number, t: number) => number, seed: number): BufferGeometry {
  const { x: X, z: Z } = D.hammock, nu = 26, nv = 20, col = pick(FLEECE, seed), make = (load: number): BufferGeometry => {
    const b = new Bucket(), f = (s: number, t: number, o: Vector3, drop: number): void => {
      // Edges pull in between the corners; folds run from corner to corner and flatten under weight.
      const c = 4 * s * (1 - s), d = 4 * t * (1 - t), k = 1 - load * 0.7, folds = (0.0034 * Math.sin((s + t) * 21 + 1.4 * noise3(s * 3, t * 3, 2)) * (1 - Math.abs(s - t)) + 0.0034 * noise3(s * 7, t * 7, seed % 13)) * k * Math.min(1, 6 * Math.min(s, 1 - s, t, 1 - t) + 0.2);
      o.set((s - 0.5) * (X - 0.018 * d), -sag(s, t) * (0.62 + 0.38 * load) + folds - drop, (t - 0.5) * (Z - 0.016 * c));
    };
    b.add(sheet(nu, nv, (u, w, o) => f(1 - u, w, o, 0)), I4, { color: CREAM, rough: 0.96, ao: (p) => 0.72 + 0.28 * Math.min(1, Math.max(0, 1 + p.y / 0.05)) });
    b.add(sheet(nu, nv, (u, w, o) => f(u, w, o, 0.005)), I4, { color: col, rough: 0.96, ao: 0.75 });
    const rim: Vector3[] = [], n = 14; for (const [a, c, d, e] of [[0, 0, 1, 0], [1, 0, 0, 1], [1, 1, -1, 0], [0, 1, 0, -1]] as const) for (let i = 0; i < n; i++) { const o = new Vector3(); f(a + (d * i) / n, c + (e * i) / n, o, 0.0025); rim.push(o); }
    b.add(loop(rim, 0.0043, 7), I4, { color: col.clone().multiplyScalar(0.88), rough: 0.96 });
    return b.build();
  };
  const rest = make(0), full = make(1); rest.morphAttributes.position = [full.attributes.position!]; rest.morphAttributes.normal = [full.attributes.normal!]; return rest;
}
function straps(B: Buckets, p: Placed, M: Matrix4): void {
  const { x, z } = D.hammock, h = p.top - p.y, col = pick(FLEECE, hash32(p.item.id)).clone().multiplyScalar(0.8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const X = (sx * x) / 2, Z = (sz * z) / 2;
    // Webbing sewn to the corner, a trigger clip over the roof bar.
    B.fabric.add(moved(rbox(0.011, h - 0.03, 0.0022, 0.0008, 1), X, (h - 0.03) / 2 - 0.004, Z, new Matrix4().makeRotationY(sx * sz * 0.78)), M, { color: col, rough: 0.9, fine: 3.5, grain: 'y' });
    B.fabric.add(moved(rbox(0.014, 0.014, 0.0062, 0.002, 2), X, -0.002, Z, new Matrix4().makeRotationY(sx * sz * 0.78)), M, { color: col, rough: 0.9, fine: 3.5, grain: 'y' });
    B.solid.add(moved(new TorusGeometry(0.0062, 0.0011, 7, 20), X, h - 0.036, Z), M, STEEL);
    B.solid.add(pipe([[X, h - 0.031, Z], [X + 0.0036, h - 0.022, Z], [X + 0.0044, h - 0.009, Z], [X + 0.001, h + 0.003, Z], [X - 0.0036, h - 0.003, Z], [X - 0.003, h - 0.017, Z], [X, h - 0.029, Z]], 0.0012, 26, 7), M, STEEL);
  }
}

function nest(B: Buckets, M: Matrix4): void {
  const { x: X, z: Z, h, t, holeW, holeH, holeX } = D.nest, w = B.wood, ix = X / 2 - t, iz = Z / 2 - t;
  // Light only reaches in through the doorway.
  const dark = (p: Vector3, n: Vector3): number => {
    const inside = Math.abs(p.x) < ix + 0.0012 && Math.abs(p.z) < iz + 0.0012 && p.y < h - t + 0.0012 && p.y > t - 0.0012; if (!inside) return p.y < 0.012 ? 0.6 : n.y < -0.5 ? 0.5 : 0.95;
    const d = Math.hypot(p.x - holeX, (p.z - iz) * 0.8, (p.y - 0.04) * 0.8); return Math.max(0.1, 0.55 * Math.exp(-d / 0.085));
  }, panel = (g: BufferGeometry, thin: 'x' | 'y' | 'z', grain: 'x' | 'y' | 'z', color = PLY): void => ply(w, g, M, { thin, grain, color, ao: dark });
  const H = h - t, turnY = new Matrix4().makeRotationY(PI / 2);
  panel(moved(board(X, H, t, 0.002, { x: holeX, w: holeW, h: holeH, y: 0.012 }), 0, H / 2, Z / 2 - t / 2), 'z', 'x');
  panel(moved(board(X, H, t, 0.002), 0, H / 2, -Z / 2 + t / 2), 'z', 'x');
  for (const s of [-1, 1]) panel(moved(board(Z - 2 * t + 0.0006, H, t, 0.001, undefined, 0.0006), s * (X / 2 - t / 2), H / 2, 0, turnY), 'x', 'z');
  panel(moved(rbox(X - 2 * t + 0.001, t, Z - 2 * t + 0.001, 0.0008, 1), 0, t / 2, 0), 'y', 'x', PLY_WARM);
  panel(moved(rbox(X + 0.012, t, Z + 0.012, 0.003, 3), 0, h - t / 2, 0), 'y', 'x');
  // Beech dowels where the panels are pinned, two brass hinges along the back of the lid.
  for (const s of [-1, 1]) for (const y of [0.022, 0.065, 0.108]) w.add(moved(rod(0.0032, 0.0012, 16), s * (X / 2 - t / 2), y, Z / 2 + 0.0002, new Matrix4().makeRotationX(PI / 2)), M, { color: OAK, rough: 0.5, grain: 'z' });
  const brass = { color: lin(0xc7a467), rough: 0.36, metal: 1 };
  for (const s of [-0.075, 0.075]) { B.solid.add(moved(rod(0.0026, 0.028, 12), s, h - 0.001, -Z / 2 - 0.0075, new Matrix4().makeRotationZ(PI / 2)), M, brass); B.solid.add(moved(rbox(0.026, 0.017, 0.0012, 0.0005, 1), s, h - 0.0115, -Z / 2 - 0.0004), M, brass); }
}

function chew(B: Buckets, M: Matrix4, wear: number, seed: number): void {
  // Length of apple branch: bark, pale cut ends with rings, and gnawed hollows that grow with use.
  const { x: L, y: H } = D.chew, r = H / 2, k = seed % 53, bark = lin(0x7d6a5c), bark2 = lin(0xa8998c), fresh = lin(0xf6e6cd), heart = lin(0xb98a66), nu = 72, nw = 44, c = new Color(), gone = new Float32Array((nu + 1) * (nw + 1));
  const eat = (q: number, a: number): number => { const n = noise3(q * 38 + k, Math.cos(a) * 1.7 + 3, Math.sin(a) * 1.7) * 0.75 + 0.25 * noise3(q * 120, Math.cos(a) * 6, Math.sin(a) * 6 + k), rim = 0.5 + 0.5 * Math.abs((q * 2) / L); return Math.min(1, Math.max(0, n * rim - 0.4 + wear * 0.9) * (0.5 + wear)); };
  const radius = (x: number, a: number, e: number): number => r * (0.93 + 0.05 * noise3(x * 12, Math.cos(a), Math.sin(a) + k)) + 0.004 * Math.exp(-((x - 0.018) ** 2) / 0.00008) * Math.max(0, Math.cos(a - 1)) + (0.0012 * noise3(x * 150, Math.cos(a) * 7, Math.sin(a) * 7 + k) + 0.0009 * noise3(x * 60, a * 5, k)) * (1 - Math.min(1, e * 5)) - e * r * 0.6 + 0.00045 * Math.sin(x * 2300 + Math.sin(a * 5) * 3) * Math.min(1, e * 6);
  const bend = (x: number): number => 0.0035 * Math.sin((x / L + 0.5) * 3);
  const g = sheet(nu, nw, (u, w, o) => { const a = w * 2 * PI, s = u * 2 - 1, x = (s * L) / 2, e = eat(x, a), q = radius(x, a, e) - (Math.max(0, Math.abs(s) - 0.965) / 0.035) * 0.0014; gone[Math.round(w * nw) * (nu + 1) + Math.round(u * nu)] = e; o.set(x, r * 0.95 + Math.sin(a) * q + bend(x), Math.cos(a) * q * 1.04); }, true);
  B.wood.add(g, M, { rough: 0.84, grain: 'x', color: (p, _n, i) => {
    const n = noise3(p.x * 70, p.y * 160, p.z * 160), f = noise3(p.x * 420, p.y * 300, p.z * 300), lent = Math.max(0, noise3(p.x * 520 + k, p.y * 90, p.z * 90) - 0.55) * 1.6;
    return c.copy(bark).lerp(bark2, Math.min(1, Math.max(0, 0.45 + 0.5 * n + lent))).multiplyScalar(0.9 + 0.22 * f).lerp(fresh, Math.min(1, Math.max(0, gone[i]! * 7)));
  }, ao: (p) => p.y < 0.01 ? 0.55 : 0.95 });
  for (const s of [-1, 1]) B.wood.add(sheet(6, nw, (u, w, o) => { const a = -s * w * 2 * PI, x = (s * L) / 2, q = u * (radius(x, a, eat(x, a)) - 0.0014); o.set(x, r * 0.95 + Math.sin(a) * q + bend(x), Math.cos(a) * q * 1.04); }, true), M, { rough: 0.72, grain: 'y', color: (p) => { const q = Math.hypot(p.y - r * 0.95 - bend(p.x), p.z) / r, ring = 0.5 + 0.5 * Math.sin(q * 42 + 2 * noise3(p.y * 120, p.z * 120, k)); return c.copy(heart).lerp(fresh, Math.min(1, q * 1.4) * (0.76 + 0.24 * ring)); } });
}

function digBox(B: Buckets, M: Matrix4): void {
  const { x: X, z: Z, h, t, fill } = D.dig, ao = (p: Vector3): number => Math.abs(p.x) < X / 2 - t + 0.001 && Math.abs(p.z) < Z / 2 - t + 0.001 ? 0.45 + 0.5 * Math.min(1, Math.max(0, (p.y - fill) / 0.025)) : p.y < 0.01 ? 0.6 : 0.95;
  for (const s of [-1, 1]) { ply(B.wood, moved(rbox(X, h, t, 0.0025), 0, h / 2, s * (Z / 2 - t / 2)), M, { thin: 'z', grain: 'x', ao }); ply(B.wood, moved(rbox(t, h - 0.002, Z - 2 * t + 0.001, 0.0022), s * (X / 2 - t / 2), h / 2 - 0.001, 0), M, { thin: 'x', grain: 'z', ao }); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0.018, 0.052]) B.solid.add(moved(turned([[0.0026, 0], [0.0024, 0.0006], [0.0012, 0.0009], [0, 0.0009]], 12), sx * (X / 2 - t / 2), y, sz * (Z / 2 + 0.0001), new Matrix4().makeRotationX((sz * PI) / 2)), M, { color: lin(0xc7a467), rough: 0.4, metal: 1 });
}
/** Soil surface of the dig box in its own frame; `hole` 0..1 is how far it has been dug out. */
export function soil(hole: number, old?: BufferGeometry): BufferGeometry {
  const { x: X, z: Z, t, fill } = D.dig, w = X - 2 * t, d = Z - 2 * t, y = (x: number, z: number): number => fill + 0.0035 * noise3(x * 40, z * 40, 2) + 0.0022 * noise3(x * 110, z * 110, 5) - hole * 0.03 * Math.exp(-((x - 0.05) ** 2 + z ** 2) / 0.0024) + hole * 0.022 * Math.exp(-((x + 0.085) ** 2 + (z * 0.7) ** 2) / 0.002);
  if (old) { const P = old.attributes.position!; for (let i = 0; i < P.count; i++) P.setY(i, y(P.getX(i), P.getZ(i))); P.needsUpdate = true; old.computeVertexNormals(); return old; }
  const b = new Bucket(); b.add(sheet(40, 30, (u, v, o) => { const x = (0.5 - u) * w, z = (v - 0.5) * d; o.set(x, y(x, z), z); }), I4, { ao: (p) => 0.6 + 0.4 * Math.min(1, Math.min(w / 2 - Math.abs(p.x), d / 2 - Math.abs(p.z)) / 0.02) });
  return b.build();
}

function shelf(B: Buckets, M: Matrix4): void {
  const { x: X, z: Z, t } = D.shelf, top = outline([[-X / 2, 0.004], [X / 2, 0.004], [X / 2, Z * 0.62], ...Array.from({ length: 9 }, (_, i): [number, number] => { const a = (i / 8) * (PI / 2); return [X / 2 - 0.045 + Math.cos(a) * 0.045, Z - 0.045 + Math.sin(a) * 0.045]; }), ...Array.from({ length: 9 }, (_, i): [number, number] => { const a = PI / 2 + (i / 8) * (PI / 2); return [-X / 2 + 0.045 + Math.cos(a) * 0.045, Z - 0.045 + Math.sin(a) * 0.045]; })], t, 0.002);
  ply(B.wood, moved(top, 0, -t / 2, 0, new Matrix4().makeRotationX(PI / 2)), M, { thin: 'y', grain: 'x' });
  for (const s of [-1, 1]) {
    // Folded steel bracket under the board, hooked over the bars with a wing nut outside.
    const x = s * 0.09; B.solid.add(moved(rbox(0.014, 0.002, 0.1, 0.0006, 1), x, -t - 0.001, 0.054), M, STEEL); B.solid.add(moved(rbox(0.014, 0.05, 0.002, 0.0006, 1), x, -t - 0.026, 0.0045), M, STEEL);
    B.solid.add(moved(rod(0.0022, 0.022, 10), x, -t - 0.036, -0.002, new Matrix4().makeRotationX(PI / 2)), M, STEEL); B.solid.add(moved(rod(0.0062, 0.0014, 20), x, -t - 0.036, -0.0055, new Matrix4().makeRotationX(PI / 2)), M, STEEL);
    B.solid.add(moved(rbox(0.017, 0.0065, 0.0032, 0.0014, 2), x, -t - 0.036, -0.0085, new Matrix4().makeRotationZ(0.5 * s)), M, STEEL);
    for (const z of [0.03, 0.08]) B.solid.add(moved(turned([[0, -0.0014], [0.002, -0.0012], [0.0034, 0]], 12), x, -t - 0.002, z), M, STEEL);
  }
}

function treadBoard(B: Buckets, M: Matrix4, w: number, len: number, battens: number): void {
  ply(B.wood, rbox(w, D.ramp.t, len, 0.0028), M, { thin: 'y', grain: 'z' });
  for (let i = 0; i < battens; i++) B.wood.add(moved(rbox(w - 0.016, 0.0042, 0.006, 0.0018, 2), 0, D.ramp.t / 2 + 0.0016, -len / 2 + ((i + 0.7) * len) / (battens + 0.4)), M, { color: OAK, rough: 0.55, grain: 'x' });
}
function ramp(B: Buckets, M: Matrix4, rise: number): void {
  const { w, run, t } = D.ramp, len = Math.hypot(rise, run), a = Math.atan2(rise, run), T = M.clone().multiply(at(0, rise / 2 - t / 2 + 0.001, 0, 0, -a));
  treadBoard(B, T, w, len, Math.round(len / 0.03));
  // Two splayed legs carry the high end.
  const lz = run / 2 - 0.045, ly = rise * (0.5 + lz / run) - t - 0.002; if (ly < 0.03) return;
  for (const s of [-1, 1]) ply(B.wood, moved(rbox(0.012, ly, 0.02, 0.002), s * (w / 2 - 0.012), ly / 2, lz), M, { thin: 'x', grain: 'y', ao: (p) => 0.6 + 0.4 * Math.min(1, p.y / 0.03) });
  B.wood.add(moved(rod(0.0042, w - 0.03, 12), 0, ly * 0.45, lz, new Matrix4().makeRotationZ(PI / 2)), M, { color: OAK, rough: 0.5, grain: 'y' });
}
/** Ramp of the tall cage's deck, from the bedding to the upper floor. */
export function longRamp(B: Buckets, x: number, y0: number, z0: number, y1: number, z1: number, w: number): void {
  const run = Math.abs(z1 - z0), rise = y1 - y0, len = Math.hypot(run, rise), a = Math.atan2(rise, run), M = at(x, (y0 + y1) / 2 - D.ramp.t / 2, (z0 + z1) / 2, z1 < z0 ? PI : 0).multiply(at(0, 0, 0, 0, -a));
  treadBoard(B, M, w - 0.004, len, Math.round(len / 0.03));
}
export function deck(B: Buckets, x0: number, x1: number, z0: number, z1: number, y: number, t: number): void {
  const M = at((x0 + x1) / 2, y - t / 2, (z0 + z1) / 2); ply(B.wood, rbox(x1 - x0 - 0.006, t, z1 - z0 - 0.004, 0.003), M, { thin: 'y', grain: 'x' });
  B.wood.add(moved(rbox(x1 - x0 - 0.13, 0.009, 0.008, 0.0025, 2), 0.05, t / 2 + 0.0035, (z1 - z0) / 2 - 0.006), M, { color: OAK, rough: 0.55, grain: 'x' });
}

function rope(B: Buckets, p: Placed): void {
  const r = D.rope.r, top = p.top, y0 = p.y + 0.034, seed = hash32(p.item.id), rng = makeRng(seed), M = at(p.x, 0, p.z, p.yaw), cotton = lin(0xe6dcc8), pts: Vector3[] = [], n = 7;
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new Vector3(0.004 * Math.sin(t * 5 + (seed % 7)), y0 + 0.02 + t * (top - y0 - 0.05), 0.003 * Math.cos(t * 4))); }
  const look = { color: cotton, rough: 0.96, uv: 'keep' as const, ao: 0.9 }, scaleUv = (g: BufferGeometry, l: number): BufferGeometry => { const U = g.attributes.uv!; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * l, U.getY(i) * 0.03); return g; };
  for (const g of cord(pts, r, 0.034, 0.7)) B.fabric.add(scaleUv(g, top - y0), M, look);
  // Knots to hold on to, one at the end above a frayed tassel.
  const knot = (y: number, s: number): void => { for (let k = 0; k < 2; k++) { const q: Vector3[] = []; for (let i = 0; i < 14; i++) { const a = (i / 14) * 2 * PI; q.push(new Vector3(Math.cos(a) * r * 1.05 * s, y + (k ? -1 : 1) * r * 0.55 * s + Math.sin(a * 2 + k * 1.5) * r * 0.4, Math.sin(a) * r * 1.05 * s)); } for (const g of cord([...q, q[0]!], r * 0.86 * s, 0.03, 0.6)) B.fabric.add(scaleUv(g, 0.07), M, look); } };
  knot(y0 + 0.026, 1); for (let y = y0 + 0.13; y < top - 0.09; y += 0.105) knot(y, 0.92);
  for (let i = 0; i < 34; i++) { const a = rng() * 2 * PI, q = Math.sqrt(rng()) * r * 0.7, s = 0.5 + rng() * 0.9; B.fabric.add(pipe([[Math.cos(a) * q, y0 + 0.02, Math.sin(a) * q], [Math.cos(a) * q * 1.3, y0 + 0.004, Math.sin(a) * q * 1.3], [Math.cos(a + 0.3 * s) * (q + 0.006 * s), y0 - 0.014 - rng() * 0.008, Math.sin(a + 0.3 * s) * (q + 0.006 * s)]], 0.0009, 5, 4), M, look); }
  B.solid.add(moved(new TorusGeometry(0.009, 0.0016, 8, 26), 0, top - 0.02, 0), M, STEEL); B.solid.add(pipe([[0, top - 0.029, 0], [0.004, top - 0.034, 0], [0, top - 0.04, 0.001]], 0.0014, 10, 6), M, STEEL); B.solid.add(pipe([[0, top - 0.011, 0], [0.004, top - 0.005, 0], [0.002, top + 0.004, 0], [-0.003, top + 0.002, 0], [-0.003, top - 0.006, 0], [0, top - 0.011, 0]], 0.0013, 18, 6), M, STEEL);
}

function lever(B: Buckets, M: Matrix4): void {
  const { x: X, z: Z, h, paddleY } = D.lever;
  ply(B.wood, moved(rbox(X, h, Z, 0.006, 3), 0, h / 2, 0), M, { thin: 'z', grain: 'x', block: true, ao: (p) => p.y < 0.012 ? 0.6 : 0.95 });
  // Brushed face plate with the lever's slot, and a small dish for the reward.
  B.solid.add(moved(board(X * 0.74, h * 0.62, 0.0018, 0.005, undefined, 0.0005), 0, h * 0.5, Z / 2 + 0.0008), M, { color: lin(0xb9bcbf), rough: 0.38, metal: 1 });
  B.solid.add(moved(rbox(0.036, 0.013, 0.0012, 0.0005, 1), 0, paddleY + 0.001, Z / 2 + 0.0014), M, { color: lin(0x0d0d0e), rough: 0.9 });
  for (const sx of [-1, 1]) for (const y of [0.026, 0.084]) B.solid.add(moved(turned([[0.0032, 0], [0.003, 0.0008], [0.0016, 0.0013], [0, 0.0014]], 14), sx * X * 0.31, y, Z / 2 + 0.0016, new Matrix4().makeRotationX(PI / 2)), M, DARK_STEEL);
  B.solid.add(moved(turned([[0, 0.0015], [0.012, 0.0015], [0.0145, 0.004], [0.0155, 0.0085], ...arc(0.0148, 0.0088, 0.001, 0, PI, 4), [0.0135, 0.006], [0.0105, 0.0032], [0, 0.003]], 28), 0.031, 0, Z / 2 + 0.018), M, { color: pick(GLAZE, 0), rough: 0.22, extra: 1 });
}
/** The lever itself: hinge line at the origin, sticking out along +Z. */
export function paddle(): BufferGeometry {
  const b = new Bucket(); b.add(moved(outline([[-0.014, -0.012], [0.014, -0.012], ...Array.from({ length: 11 }, (_, i): [number, number] => { const a = (i / 10) * PI; return [Math.cos(a) * 0.014, 0.018 + Math.sin(a) * 0.009]; })], 0.0034, 0.0009), 0, 0, 0, new Matrix4().makeRotationX(PI / 2)), I4, STEEL); return b.build();
}

function gap(B: Buckets, M: Matrix4, v: number): void {
  const { x: X, z: Z, h, gaps } = D.gap, d = (gaps[v] ?? gaps[0]) / 2 + Z / 2, pad = 0.014, col = pick(FLEECE, 1);
  for (const s of [-1, 1]) {
    ply(B.wood, moved(rbox(X, h - pad + 0.004, Z, 0.005, 3), 0, (h - pad + 0.004) / 2, s * d), M, { thin: 'y', grain: 'x', block: true, ao: (p) => p.y < 0.012 ? 0.6 : 0.95 });
    B.fabric.add(moved(shaped(rbox(X - 0.004, pad + 0.002, Z - 0.004, 0.0065, 5), (q) => { if (q.y > 0) q.y -= 0.0014 * Math.max(0, noise3(q.x * 50, q.z * 50, s) + 0.2); }), 0, h - pad / 2 - 0.001, s * d), M, { color: col, rough: 0.95 });
  }
}

/** Curled strips of white paper; `grams` decides how many. */
function nesting(B: Buckets, M: Matrix4, grams: number, seed: number): void {
  const rng = makeRng(seed), n = Math.min(150, Math.round(8 + grams * 9)), R = D.nesting.r * Math.min(1.1, 0.55 + grams / 26), H = D.nesting.h * (0.5 + grams / 24);
  for (let i = 0; i < n; i++) {
    // Each strip is a piece of a helix, as paper keeps the bend of the shredder, tipped any way up and settled into the heap.
    const a = rng() * 6.283, q = Math.sqrt(rng()) * R * 0.85, y = rng() * H * (1 - (q / R) ** 2), L = rng.range(0.04, 0.085), w = rng.range(0.003, 0.005), turn = rng.range(1.2, 6), rad = L / turn, rise = L * rng.range(0.1, 0.45), shade = 1.32 * rng.range(0.86, 1), col = new Color(shade, 0.985 * shade, 0.94 * shade);
    const m = new Matrix4().makeRotationFromEuler(new Euler(rng.gauss(0, 0.55), rng() * 6.283, PI / 2 * (rng() < 0.45 ? 1 : 0) + rng.gauss(0, 0.4))), seg = 5 + Math.round(turn * 1.6);
    const g = sheet(seg, 1, (u, v, o) => { const s = (u - 0.5) * turn; o.set(Math.sin(s) * rad, (u - 0.5) * rise + (v - 0.5) * w, (1 - Math.cos(s)) * rad - rad * 0.4).applyMatrix4(m); o.y = o.y * 0.6 + y + 0.004; if (o.y < 0) o.y *= 0.15; });
    B.fabric.add(g, M.clone().multiply(at(Math.cos(a) * q, 0, Math.sin(a) * q)), { color: col, rough: 0.9, uv: 'box', ao: (k) => 0.5 + 0.5 * Math.min(1, Math.max(0, k.y) / (H * 0.7)) });
  }
}

/** Hearts of sunflower seed: the treat. */
export function treatForm(): BufferGeometry {
  const b = new Bucket(); b.add(shaped(blob(1, 2), (p) => { const t = (p.x + 1) / 2; p.set(p.x * 0.0052, p.y * 0.0017 * (1.1 - 0.35 * t), p.z * 0.0029 * (1.15 - 0.62 * t * t)); p.y += 0.00012 * Math.sin(p.z * 5200); }), at(0, 0.0014, 0), { color: (p) => lin(0xd8cdb4).multiplyScalar(0.9 + 0.16 * noise3(p.x * 700, p.y * 700, p.z * 700)), rough: 0.55 });
  return b.build();
}

/** Ball woven from split willow. */
export function ballForm(): BufferGeometry {
  const R = D.ball.r, b = new Bucket(), n = 11, up = new Vector3(0, 1, 0), dir = new Vector3(), m = new Matrix4(), c = [lin(0xc4ab88), lin(0xd6c2a2), lin(0xa98d68)];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996; dir.set(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a)); m.identity().lookAt(new Vector3(), dir, up);
    const off = ((i % 3) - 1) * R * 0.3, rr = Math.sqrt(R * R - off * off);
    b.add(sheet(30, 3, (u, v, o) => { const s = u * 2 * PI, w = (v - 0.5) * 0.0052, h = rr - 0.0022 + 0.0014 * Math.sin(s * 6 + i * 2.1) + 0.0009 * Math.cos((v - 0.5) * PI); o.set(Math.cos(s) * h, Math.sin(s) * h, off + w); }), m, { color: c[i % 3]!, rough: 0.6, uv: 'keep' });
  }
  b.add(blob(R * 0.7, 1), I4, { color: lin(0x3b2a1a), rough: 1, ao: 0.25 });
  return b.build();
}

// ───────────────────────────────────────────── maze
function mazeWall(B: Buckets, M: Matrix4): void {
  const { cell, wallH, wallT } = MAZE; ply(B.wood, moved(rbox(cell - 0.0125, wallH - 0.002, wallT, 0.0028, 2), 0, (wallH - 0.002) / 2, 0), M, { thin: 'z', grain: 'x', ao: (p) => 0.6 + 0.4 * Math.min(1, p.y / 0.035) });
  for (const s of [-1, 1]) post(B, M, (s * cell) / 2, 0);
}
function post(B: Buckets, M: Matrix4, x: number, z: number): void { B.wood.add(moved(rbox(0.0125, MAZE.wallH + 0.003, 0.0125, 0.0025, 2), x, (MAZE.wallH + 0.003) / 2, z), M, { color: OAK, rough: 0.5, grain: 'y', ao: (p) => 0.6 + 0.4 * Math.min(1, p.y / 0.035) }); }

export function mazeBoard(B: Buckets, placed: readonly Placed[]): void {
  const { x, z, y, size, n, cell, wallH, wallT } = MAZE, M = at(x, y, z), e = size / 2, t = 0.016;
  const shade = (p: Vector3): number => { const q = Math.min(e - Math.abs(p.x), e - Math.abs(p.z)); return 0.6 + 0.4 * Math.min(1, Math.max(0, q) / 0.04); };
  // The floor is a fine grid so that the darker feet of the walls can be shaded into it.
  B.wood.add(sheet(48, 48, (u, v, o) => o.set((0.5 - u) * size, 0, (v - 0.5) * size)), M, { color: PLY_WARM, rough: 0.46, ao: shade });
  ply(B.wood, moved(rbox(size + 0.03, t, size + 0.03, 0.004, 3), 0, -t / 2 - 0.0006, 0), M, { thin: 'y', grain: 'x', ao: (_p, k) => k.y < -0.5 ? 0.3 : 0.9 });
  for (const s of [-1, 1]) {
    ply(B.wood, moved(rbox(size + 2 * wallT, wallH, wallT, 0.0028, 2), 0, wallH / 2, s * (e + wallT / 2 - 0.001)), M, { thin: 'z', grain: 'x', ao: (p) => 0.65 + 0.35 * Math.min(1, p.y / 0.04) });
    ply(B.wood, moved(rbox(wallT, wallH, size, 0.0028, 2), s * (e + wallT / 2 - 0.001), wallH / 2, 0), M, { thin: 'x', grain: 'z', ao: (p) => 0.65 + 0.35 * Math.min(1, p.y / 0.04) });
    for (const q of [-1, 1]) B.solid.add(moved(rod(0.018, 0.021, 20), s * (e - 0.05), -t - 0.0105, q * (e - 0.05)), M, { color: lin(0x2a2826), rough: 0.9 });
  }
  // Slots for the wall posts, inlaid where the grid lines cross.
  for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) B.wood.add(moved(rod(0.0042, 0.0006, 12), -e + i * cell, 0.0002, -e + j * cell), M, { color: lin(0x5d5044), rough: 0.7 });
  const spot = (kind: 'mazeStart' | 'mazeGoal', def: { i: number; j: number }): [number, number] => { const p = placed.find(q => q.kind === kind); return p ? [p.x, p.z] : [MAZE_X0 + (def.i + 0.5) * cell, MAZE_Z0 + (def.j + 0.5) * cell]; };
  const [sx, sz] = spot('mazeStart', MAZE_START), [gx, gz] = spot('mazeGoal', MAZE_GOAL), mat = (mx: number, mz: number, c: Color): void => { B.fabric.add(rbox(0.12, 0.0022, 0.12, 0.001, 2), at(mx, y + 0.0009, mz), { color: c, rough: 0.98 }); };
  mat(sx, sz, pick(FLEECE, 0)); mat(gx, gz, pick(FLEECE, 1));
  B.solid.add(turned([[0, 0.0015], [0.021, 0.0015], [0.0265, 0.0045], [0.029, 0.0105], ...arc(0.0279, 0.0108, 0.0012, 0, PI, 4), [0.0262, 0.008], [0.021, 0.0042], [0, 0.0036]], 36), at(gx, y + 0.002, gz + 0.034), { color: pick(GLAZE, 2), rough: 0.2, extra: 1 });
}
