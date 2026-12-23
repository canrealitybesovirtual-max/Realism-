// Cendrevoir: the ruined Château du Haut-Val at walking distance (valley.mjs draws the same castle far off). Pure data: builds
// into an Acc (triangles by material) and one collider mesh. Local frame: x east, z south (towards the town), origin COURT.
// - masonry(): thick walls cut into upright columns at every opening and break in their top, so windows, arrow slits, arches
//   and broken crowns are real holes with their own reveals, and nothing is open at the edges;
// - outer ward with its gate tower, chapel and bastion; inner ward behind the gatehouse with the well; the roofless hall;
//   the keep with an oak and steel stair inside, 154 steps up to the platform behind the battlements.
import { hexRGB } from './build.mjs';
import { COURT } from './upplan.mjs';
import { upGroundY, upH } from './upland.mjs';

const UP = [0, 1, 0], DN = [0, -1, 0], C = hexRGB, mul = (c, k) => c.map(v => v * k), mix = (a, b, t) => a + (b - a) * t;
const H = (a, b = 0) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
export const Y = COURT.y;
export const KEEP = { x0: -11, z0: -9, x1: -1, z1: 1, t: 2.2, top: 29.4, flights: 11, steps: 14 };

export function buildCastleNear(A) {
  const X = x => COURT.x + x, Z = z => COURT.z + z, g = (x, z) => upGroundY(X(x), Z(z)) ?? upH(X(x), Z(z)), solid = [], CH = 'castle';
  const st = [1.0, 0.97, 0.95], st2 = [0.93, 0.89, 0.87], st3 = [0.84, 0.8, 0.78], oak = C('#8a7458'), steel = C('#b4babb'), grey = C('#a39a8c');
  const plants = [], nests = [], lit = null; void lit;
  let shade = null, coll = true;                                               // shade(x, y, z) -> brightness (the keep's inside); coll: also solid
  const W = v => [X(v[0]), v[1], Z(v[2])], S = c => (shade ? c : c);
  const tri = (m, a, b, c, col, n) => { const p = [a, b, c].map(W); if (coll) for (const v of p) solid.push(...v); if (shade) { const k = (shade(a) + shade(b) + shade(c)) / 3; col = mul(col, k); } A.tri(m, ...p, S(col), n, CH); };
  const quad = (m, a, b, c, d, col, n) => { tri(m, a, b, c, col, n); tri(m, a, c, d, col, n); };
  const box = (m, x0, z0, x1, z1, y0, y1, col, faces = 'tnsewb') => {
    if (faces.includes('t')) quad(m, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], col, UP); if (faces.includes('b')) quad(m, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], mul(col, 0.7), DN);
    if (faces.includes('n')) quad(m, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], col, [0, 0, -1]); if (faces.includes('s')) quad(m, [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], col, [0, 0, 1]);
    if (faces.includes('w')) quad(m, [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], col, [-1, 0, 0]); if (faces.includes('e')) quad(m, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], col, [1, 0, 0]);
  };
  // a box turned by yaw and tipped by tilt (fallen blocks, treads), centre (x, y, z), half sizes
  const obox = (m, x, y, z, hx, hy, hz, yaw, tilt, col) => { const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), sn = Math.sin(tilt), P = (i, j, k) => { const a = i * hx, b = j * hy, d = k * hz, b2 = b * ct - d * sn, d2 = b * sn + d * ct; return [x + a * c + d2 * s, y + b2, z - a * s + d2 * c]; }, N = (i, j, k) => { const b2 = j * ct - k * sn, d2 = j * sn + k * ct; return [i * c + d2 * s, b2, -i * s + d2 * c]; };
    for (const [n, a, b, d, e] of [[[0, 1, 0], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], [[0, -1, 0], [-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[0, 0, 1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[0, 0, -1], [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [[1, 0, 0], [1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, 0, 0], [-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]]]) quad(m, P(...a), P(...b), P(...d), P(...e), n[1] > 0.5 ? mul(col, 1.05) : col, N(...n)); };
  // a round bar (square section) from a to b
  const bar = (m, a, b, r, col) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), u = Math.abs(d[1]) / l > 0.9 ? [1, 0, 0] : [0, 1, 0], s = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], sl = Math.hypot(...s), p = s.map(v => v / sl * r), q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]].map(v => v / l), O = (o, i, j) => o.map((v, k) => v + p[k] * i + q[k] * j), K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const [i, j] = K[k], [i2, j2] = K[(k + 1) % 4]; quad(m, O(a, i, j), O(b, i, j), O(b, i2, j2), O(a, i2, j2), col, [0, 1, 2].map(t => p[t] * (i + i2) + q[t] * (j + j2))); } quad(m, ...K.map(([i, j]) => O(b, i, j)), col, d); quad(m, ...K.map(([i, j]) => O(a, i, j)), col, d.map(v => -v)); };

  // ---------------------------------------------------------------- walls
  // a -> b is one face; the wall is t thick on the side of `into` (a point). top: [[s, y], ...]; holes: { s, w, y0, y1, arch } (arch: rise of a pointed head)
  function wall(a, b, t, into, o) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; let nx = uz, nz = -ux; if ((into[0] - a[0]) * nx + (into[1] - a[1]) * nz > 0) { nx = -nx; nz = -nz; }   // n: out of the face
    const m = o.mat ?? 'gres', col = o.col ?? st, col2 = o.col2 ?? col, y0 = o.y0 ?? (s => Math.min(g(a[0] + ux * s, a[1] + uz * s), g(a[0] + ux * s - nx * t, a[1] + uz * s - nz * t)) - 1.2), base = typeof y0 === 'function' ? y0 : () => y0, top = o.top, holes = o.holes ?? [];
    const P = (s, y, d) => [a[0] + ux * s - nx * d, y, a[1] + uz * s - nz * d], F = [nx, 0, nz], B = [-nx, 0, -nz], E = [ux, 0, uz], M = [-ux, 0, -uz];
    const br = [0, L, ...top.map(q => q[0])]; for (let s = 4; s < L; s += 4) br.push(s);
    for (const h of holes) { const a0 = h.s - h.w / 2, n = h.arch ? 6 : 1; for (let k = 0; k <= n; k++) br.push(a0 + h.w * k / n); }
    const S = [...new Set(br.map(v => +Math.max(0, Math.min(L, v)).toFixed(3)))].sort((p, q) => p - q), topAt = (s, side) => { for (let i = 0; i + 1 < top.length; i++) { const [p, yp] = top[i], [q, yq] = top[i + 1]; if (q - p > 1e-4 && (side > 0 ? s >= p - 1e-3 && s < q - 1e-3 : s > p + 1e-3 && s <= q + 1e-3)) return mix(yp, yq, (s - p) / (q - p)); } return top[side > 0 ? top.length - 1 : 0][1]; };
    const headAt = (h, s) => h.y1 + (h.arch ? h.arch * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s - h.s) / (h.w / 2), 1.55)), 0.75) : 0);
    const cols = []; for (let i = 0; i + 1 < S.length; i++) { const s0 = S[i], s1 = S[i + 1], mid = (s0 + s1) / 2; let run = [[base(s0), base(s1), topAt(s0, 1), topAt(s1, -1)]];
      for (const h of holes) if (mid > h.s - h.w / 2 && mid < h.s + h.w / 2) run = run.flatMap(([b0, b1, t0, t1]) => { const h0 = headAt(h, s0), h1 = headAt(h, s1), o2 = []; if (h.y0 > Math.min(b0, b1) + 0.02) o2.push([b0, b1, Math.min(h.y0, t0), Math.min(h.y0, t1)]); if (h0 < t0 - 0.02 || h1 < t1 - 0.02) o2.push([Math.max(b0, h0), Math.max(b1, h1), t0, t1]); return h.y0 >= Math.max(t0, t1) || Math.max(h0, h1) <= Math.min(b0, b1) ? [[b0, b1, t0, t1]] : o2; });
      cols.push({ s0, s1, run }); }
    for (const { s0, s1, run } of cols) for (const [b0, b1, t0, t1] of run) {
      quad(m, P(s0, b0, 0), P(s0, t0, 0), P(s1, t1, 0), P(s1, b1, 0), col, F); quad(o.mat2 ?? m, P(s0, b0, t), P(s0, t0, t), P(s1, t1, t), P(s1, b1, t), col2, B);
      quad(m, P(s0, t0, 0), P(s1, t1, 0), P(s1, t1, t), P(s0, t0, t), mul(col, 1.02), UP); if (b0 > base(s0) + 0.05) quad(m, P(s0, b0, 0), P(s1, b1, 0), P(s1, b1, t), P(s0, b0, t), mul(col, 0.75), DN);
    }
    // the ends of each column where its neighbour is not
    const sub = (p, q) => { let o2 = [p]; for (const [c, d] of q) o2 = o2.flatMap(([e, f]) => [[e, Math.min(f, c)], [Math.max(e, d), f]].filter(([i, j]) => j - i > 0.01)); return o2; };
    for (let i = 0; i <= cols.length; i++) { const l = i ? cols[i - 1].run.map(r => [r[1], r[3]]) : [], r = i < cols.length ? cols[i].run.map(q => [q[0], q[2]]) : [], s = i ? cols[i - 1].s1 : 0;
      for (const p of l) for (const [e, f] of sub(p, r)) quad(m, P(s, e, 0), P(s, f, 0), P(s, f, t), P(s, e, t), mul(col, 0.94), E); for (const p of r) for (const [e, f] of sub(p, l)) quad(m, P(s, e, 0), P(s, f, 0), P(s, f, t), P(s, e, t), mul(col, 0.94), M); }
    return { L, P, topAt, nx, nz, ux, uz };
  }
  // a broken crown: steps of about 1.3 m, between y - fall and y, following `env(s / L)` (0..1 how much still stands)
  const crown = (L, y, fall, sd, env = () => 1) => { const n = Math.max(1, Math.round(L / 1.35)), o = []; for (let k = 0; k < n; k++) { const e = env((k + 0.5) / n), v = y - fall * (1 - e) - 0.55 * fall * H(k, sd) * (e > 0.98 ? 0.35 : 1); const q = Math.round(v / 0.3) * 0.3; o.push([L * k / n, q], [L * (k + 1) / n, q - (H(k, sd + 3) < 0.25 ? 0.3 : 0)]); } return o; };
  const flat = (L, y) => [[0, y], [L, y]], len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const slit = (s, y, h = 1.3) => ({ s, w: 0.28, y0: y, y1: y + h });
  const growth = (w, t, sd, n = 1) => { for (let k = 0; k < w.L / 2.2 * n; k++) { const s = w.L * H(k, sd), d = t * (0.2 + 0.6 * H(sd, k)); if (H(k, sd + 9) < 0.55) plants.push([...w.P(s, w.topAt(s, 1), d), H(k + 5, sd) * 6.28, 0.7 + 0.6 * H(k, sd + 1), H(k, sd + 2) < 0.4 ? 0 : H(k, sd + 2) < 0.75 ? 1 : 2]); } };

  // ---- the outer ward: its curtain (low now, higher outside where the hill falls away), slits, the gate tower
  const mid = [4, 12], outW = (a, b, h, env, sd, holes = 1, o = {}) => { const L = len(a, b), hs = []; if (holes) for (let s = 3.2; s < L - 2; s += 6.4) hs.push(slit(s, Y + 1.15, 1.1)); const w = wall(a, b, 1.6, mid, { col: sd % 2 ? st2 : st3, top: crown(L, Y + h, h - 1.7, sd, env), holes: hs, ...o }); growth(w, 1.6, sd); return w; };
  outW([-30, 10], [-30, 28], 5.6, t => 1 - 0.7 * Math.sin(t * 3.1) ** 6, 21); outW([-30, 28], [-14, 38.6], 5.2, t => 0.75 + 0.25 * t, 22);
  outW([-4, 41.2], [6, 44], 5.0, t => 0.9 - 0.5 * t, 23, 0); outW([6, 44], [28, 38], 4.6, t => 0.35 + 0.5 * Math.abs(t - 0.45), 24);
  outW([28, 38], [32.8, 33.2], 4.8, () => 0.8, 25, 0); outW([42.6, 23.4], [44, 22], 4.8, () => 0.9, 26, 0); outW([44, 22], [48, 2], 5.4, t => 1 - 0.6 * t * (1 - t) * 3, 27); outW([48, 2], [42, -16], 5.2, t => 0.95 - 0.4 * t, 28); outW([42, -16], [29, -11], 5.0, () => 0.7, 29, 0); outW([-23.4, 5], [-30, 10], 5.2, () => 0.85, 30, 0);
  { const x0 = -14, x1 = -4, z0 = 37, z1 = 45, t = 1.6, c = [-9, 41], yl = g(-9, 45) - 0.1, yh = g(-9, 37) - 0.1, T = g(-9, 45) + 12, pass = (y, w = 2.8) => ({ s: 5, w, y0: y - 1, y1: y + 3.2, arch: 1.5 });
    wall([x0, z1], [x1, z1], t, c, { col: st2, top: flat(10, T), holes: [pass(yl), slit(5, T - 4.4, 1.6), slit(2, yl + 4.6), slit(8, yl + 4.6)] }); wall([x0, z0], [x1, z0], t, c, { col: st2, top: crown(10, T, 5, 31, q => 0.3 + 0.7 * q), holes: [pass(yh)] });
    for (const x of [x0, x1]) { const w = wall([x, z0 + 0.02], [x, z1 - 0.02], t, c, { col: st2, top: x === x0 ? crown(8, T, 5.5, 32, q => 0.25 + 0.75 * q) : crown(8, T, 2, 33, q => 0.7 + 0.3 * q), holes: [slit(4, yh + 4.4)] }); growth(w, t, 34); }
    for (let u = x0 + 0.25; u < x1 - 1; u += 2.6) box('gres', u, z1 - 0.75, u + 1.55, z1, T, T + 1.5, st2);
    for (const s of [-1, 1]) { const x = -9 + s * 1.62; coll = false; for (let k = 0; k < 6; k++) box('timber', x - 0.05, 43.2 - k * 0.24 - 0.23, x + 0.05, 43.2 - k * 0.24, yl + 0.3, yl + 3.5 + 0.06 * (k % 3), mul(oak, 0.7 + 0.2 * H(k, s + 4))); coll = true; }          // what is left of the gate's leaves, folded back against the sides
  }
  // ---- the inner ward's curtain and gatehouse
  const ring = [[-24, 4], [-22, -14], [-8, -20], [14, -19], [30, -10], [32, 6], [20, 16], [6, 18], [-2, 18], [-14, 14], [-24, 4]], E = [t => 1 - 0.3 * t, t => 0.7 - 0.5 * Math.sin(t * 3.1), t => 0.35 + 0.4 * t, () => 0.8, t => 0.9 - 0.3 * t, t => 0.6 + 0.3 * t, t => 0.95 - 0.35 * t, null, () => 0.9, t => 0.85 - 0.25 * Math.sin(t * 6)];
  for (let i = 0; i + 1 < ring.length; i++) if (i !== 7) { const a = ring[i], b = ring[i + 1], L = len(a, b), hs = []; for (let s = 4; s < L - 3; s += 7.3) hs.push(slit(s, Y + 1.3, 1.3)); growth(wall(a, b, 2, [4, 0], { col: i % 3 ? st : st2, top: crown(L, Y + 9, 5.5, 40 + i, E[i]), holes: hs }), 2, 40 + i); }
  { const x0 = -3, x1 = 7, z0 = 14, z1 = 21, t = 1.7, c = [2, 17.5], T = Y + 13, pass = { s: 5, w: 2.8, y0: Y - 2, y1: Y + 3.3, arch: 1.6 };
    wall([x0, z1], [x1, z1], t, c, { top: flat(10, T), holes: [pass, slit(5, T - 5, 1.7), slit(2.2, Y + 7), slit(7.8, Y + 7)] }); wall([x0, z0], [x1, z0], t, c, { top: crown(10, T, 4.5, 51, q => 0.5 + 0.5 * q), holes: [pass, { s: 5, w: 1.3, y0: Y + 8, y1: Y + 9.6, arch: 0.7 }] });
    for (const x of [x0, x1]) growth(wall([x, z0 + 0.02], [x, z1 - 0.02], t, c, { top: crown(7, T, 3, x + 52, q => 0.5 + 0.5 * q), holes: [slit(3.5, Y + 7)] }), t, 53);
    box('gres', x0 + 1, z0 + 1, x1 - 1, z1 - 1, Y + 5.35, Y + 5.9, mul(st, 0.75)); for (const x of [0.3, 3.4]) box('gres', x, z0 + 1.65, x + 0.3, z1 - 1.65, Y - 1, Y + 5.4, mul(st2, 0.8));   // the guard room's floor over the passage, the passage's own walls
    for (let u = x0 + 0.3; u < x1 - 1; u += 2.65) box('gres', u, z1 - 0.8, u + 1.6, z1, T, T + 1.6, st); }

  // ---- the keep: 10 m square, walls 2.2 m, 154 steps up to the platform
  { const { x0, z0, x1, z1, t, top } = KEEP, c = [-6, -4], T = Y + top, k0 = 0.34;
    // light inside: from the slits, the door and the hatch above
    const inside = p => p[0] > x0 + t - 0.05 && p[0] < x1 - t + 0.05 && p[2] > z0 + t - 0.05 && p[2] < z1 - t + 0.05 && p[1] < T - 0.12;
    const LT = [[-6, Y + 1.2, -1.2, 2.2], [-3.7, T, -4.5, 6], ...[9, 16, 23].flatMap(y => [[-6, Y + y + 0.8, -1.2, 1.3], [-8.8, Y + y + 0.8, -4, 1.3], [-3.2, Y + y + 0.8, -4, 1.3]]), [-6, Y + 13.4, -1.2, 3]];
    shade = p => { if (!inside(p)) return 1; let v = k0; for (const [lx, ly, lz, k] of LT) v += k / (2.2 + (p[0] - lx) ** 2 + (p[1] - ly) ** 2 + (p[2] - lz) ** 2); return Math.min(0.95, v); };
    const sl = y => slit(5, Y + y, 1.7), face = (a, b, holes) => { const L = len(a, b); wall(a, b, t, c, { y0: Y - 5, top: flat(L, T - 0.1), holes }); };   // (its top lies under the platform's slab)
    face([x0, z1], [x1, z1], [{ s: 5, w: 1.15, y0: Y - 0.02, y1: Y + 2.05, arch: 0.35 }, sl(9), { s: 5, w: 1.5, y0: Y + 12.2, y1: Y + 14.2, arch: 0.8 }, sl(17), sl(23)]);
    face([x0, z0], [x1, z0], [sl(6.2), sl(14), sl(21)]); face([x0, z0 + 0.02], [x0, z1 - 0.02], [sl(9), sl(16), sl(23)]); face([x1, z0 + 0.02], [x1, z1 - 0.02], [sl(4), sl(11), sl(19)]);
    box('flags', x0 + t - 0.02, z0 + t - 0.02, x1 - t + 0.02, z1 - t + 0.02, Y - 0.2, Y + 0.02, [1.0, 0.9, 0.82], 't'); box('flags', -6.56, z1 - t, -5.44, z1 + 0.25, Y - 0.2, Y + 0.02, [1.0, 0.9, 0.82], 'tsew');   // stone underfoot, out over the threshold
    // the platform: a stone floor out to the battlements, a hatch over the last flight
    const i0 = x0 + t, i1 = x1 - t, j0 = z0 + t, j1 = z1 - t, hx = i1 - 1.12, hz0 = j0, hz1 = j1 - 1.0, o = 0.8, f = 'flags';
    for (const [a, b, c2, d] of [[x0 - o, z0 - o, hx, z1 + o], [hx, z0 - o, x1 + 0.0, hz0], [hx, hz1, x1, z1 + o], [i1, hz0, x1, hz1]]) box(f, a, b, c2, d, T - 0.22, T, [0.8, 0.74, 0.68], 'tb');
    for (const [a, b, c2, d, n] of [[hx, hz0, hx, hz1, [1, 0, 0]], [hx, hz1, i1, hz1, [0, 0, -1]]]) quad('gres', [a, T - 0.22, b], [a, T, b], [c2, T, d], [c2, T - 0.22, d], mul(st, 0.8), n);
    // battlements on corbels round three sides; the east side fell long ago and has a railing
    const pt = 0.45, P0 = [x0 - o, z0 - o], P1 = [x1 - 0.02, z1 + o]; const cren = (L, s0) => { const q = []; for (let s = 0; s < L - 0.01; s += 2.75) { q.push([s, T + 2.0], [Math.min(L, s + 1.6), T + 2.0]); if (s + 1.6 < L) q.push([s + 1.6, T + 0.95], [Math.min(L, s + 2.75), T + 0.95]); } void s0; return q; };
    wall([P0[0], P1[1]], P1, pt, c, { y0: T - 1.1, top: cren(P1[0] - P0[0]), col: st }); wall([P0[0], P0[1] + 0.01], [P0[0], P1[1] - 0.01], pt, c, { y0: T - 1.1, top: cren(P1[1] - P0[1]), col: st }); wall(P0, [P1[0], P0[1]], pt, c, { y0: T - 1.1, top: crown(P1[0] - P0[0], T + 1.9, 0.9, 61, q => 1 - 0.6 * q), col: st });
    for (let u = x0 - 0.5; u < x1 - 0.4; u += 1.15) for (const [a, b] of [[z1, z1 + o - 0.05], [z0 - o + 0.05, z0]]) { box('gres', u, a, u + 0.45, b, T - 1.1, T - 0.22, st3); box('gres', u, a === z1 ? a : b - 0.4, u + 0.45, a === z1 ? a + 0.4 : b, T - 1.9, T - 1.1, st3); }
    for (let v = z0 - 0.4; v < z1; v += 1.15) { box('gres', x0 - o + 0.05, v, x0, v + 0.45, T - 1.1, T - 0.22, st3); box('gres', x0 - 0.4, v, x0, v + 0.45, T - 1.9, T - 1.1, st3); }
    { const q = crown(z1 - z0 - 0.5, T + 0.45, 0.6, 62); wall([x1, z0 - o], [x1, z1 + o - 0.02], 0.5, c, { y0: T - 1, top: q.map(([s, y]) => [s * (z1 - z0 + 2 * o) / (z1 - z0 - 0.5), y]), col: st }); }
    const rail = (a, b, n, y = T) => { for (let k = 0; k <= n; k++) { const p = [mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)]; bar('steel', [p[0], y - 0.05, p[1]], [p[0], y + 1.1, p[1]], 0.02, steel); } for (const h of [0.35, 0.72, 1.1]) bar('steel', [a[0], y + h, a[1]], [b[0], y + h, b[1]], h > 1 ? 0.024 : 0.012, steel); };
    rail([x1 - 0.62, z0 - 0.3], [x1 - 0.62, z1 + 0.3], 6); rail([hx - 0.03, j0], [hx - 0.03, hz1 + 0.05], 3); rail([i1 + 0.03, j0], [i1 + 0.03, hz1 + 0.05], 3); rail([hx, j0 - 0.03], [i1, j0 - 0.03], 1);
    // the stair: oak treads between steel stringers, flights along the walls, square landings in the corners
    const w = 1.0, n = KEEP.steps, rise = top / KEEP.flights / n, a = i1 - i0, run = (a - 2 * w) / (n - 1), cor = [[i0, j1], [i0, j0], [i1, j0], [i1, j1]], dir = [[0, -1], [1, 0], [0, 1], [-1, 0]], side = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (let q = 0; q < KEEP.flights; q++) { const k = q % 4, [cx, cz] = cor[k], d = dir[k], s = side[k], y = Y + q * n * rise, at = (u, v) => [cx + d[0] * u + s[0] * v, cz + d[1] * u + s[1] * v], B = (m, u0, v0, u1, v1, ya, yb, col, fc) => { const p = at(u0, v0), r = at(u1, v1); box(m, Math.min(p[0], r[0]), Math.min(p[1], r[1]), Math.max(p[0], r[0]), Math.max(p[1], r[1]), ya, yb, col, fc); };
      if (q) B('timber', 0, 0, w, w, y - 0.06, y, mul(oak, 1.0));                // the corner landing
      for (let i = 0; i < n - 1; i++) B('timber', w + i * run - 0.02, 0.04, w + (i + 1) * run, w - 0.04, y + (i + 1) * rise - 0.05, y + (i + 1) * rise, mul(oak, 0.92 + 0.22 * H(i, q)));
      const u0 = w, u1 = w + (n - 1) * run, yb = y + (n - 1) * rise; for (const v of [0.03, w - 0.03]) { const p = at(u0, v), r = at(u1, v); bar('steel', [p[0], y + rise - 0.13, p[1]], [r[0], yb - 0.13 + rise * 0.4, r[1]], 0.05, mul(steel, 0.9)); }
      const p0 = at(u0 - 0.02, w), p1 = at(u1 + 0.02, w); for (const h of [0.45, 0.75, 1.02]) bar('steel', [p0[0], y + h + rise * 0.5, p0[1]], [p1[0], yb + rise + h, p1[1]], h > 1 ? 0.024 : 0.012, steel); for (const i of [0, 4, 8, 12]) { const p = at(w + (i + 0.5) * run, w); bar('steel', [p[0], y + (i + 1) * rise - 0.1, p[1]], [p[0], y + (i + 1) * rise + 1.0, p[1]], 0.018, steel); } }
    for (const u of [-6.45, -6, -5.55]) bar('steel', [u, Y + 12.2, 0.4], [u, Y + 14.9, 0.4], 0.016, steel);   // bars in the old high doorway
    shade = null;
    for (let k = 0; k < 6; k++) nests.push([x0 + 1.2 + k * 1.35, T - 1.95, z1 + 0.06, 0]);
  }

  // ---- the great hall: roofless, two rows of pointed windows, the hearth in the east gable, a doorway from the ward
  { const x0 = 6, x1 = 27, z0 = -14, z1 = -2, t = 1.5, c = [16.5, -8], ht = Y + 14, L = 21, win = (s, up) => ({ s, w: up ? 1.35 : 1.0, y0: Y + (up ? 9.4 : 3.2), y1: Y + (up ? 12.0 : 5.4), arch: up ? 1.0 : 0.6 }), row = ss => ss.flatMap(s => [win(s, 0), win(s, 1)]);
    const south = wall([x0, z1], [x1, z1], t, c, { col: st2, top: crown(L, ht, 3.6, 71, q => 1 - 0.8 * Math.max(0, 1 - Math.abs(q - 0.72) * 7)), holes: [{ s: 3.1, w: 1.7, y0: Y - 0.4, y1: Y + 2.6, arch: 1.0 }, win(3.1, 1), ...row([6.7, 10.3, 13.9, 17.5])] });
    const north = wall([x0, z0], [x1, z0], t, c, { col: st2, top: crown(L, ht, 5.5, 72, q => 0.5 + 0.5 * Math.abs(Math.cos(q * 3))), holes: row([4.4, 9.2, 16.4]) }); growth(south, t, 71, 1.6); growth(north, t, 72, 1.6);
    const gab = (y, a, s) => [[0, ht - 1], [6, y], [12 - a, ht - 0.6]].flatMap(([p, q], i, l) => { if (i === 2) return []; const [p2, q2] = l[i + 1], n = 5, o = []; for (let k = 0; k < n; k++) { const h = mix(q, q2, (k + (q2 > q ? 0 : 1)) / n) - 0.4 * H(k + i * 7, s); o.push([mix(p, p2, k / n), h], [mix(p, p2, (k + 1) / n), h]); } return o; });
    wall([x1, z0 + 0.02], [x1, z1 - 0.02], t, c, { col: st2, top: gab(ht + 8.4, 0.04, 73), holes: [{ s: 6, w: 1.0, y0: ht + 1.4, y1: ht + 3.6, arch: 0.6 }] }); growth(wall([x0, z0 + 0.02], [x0, z1 - 0.02], t, c, { col: st2, top: crown(11.96, ht + 1, 7, 74, q => 0.35 + 0.65 * q), holes: [{ s: 6, w: 1.3, y0: Y + 8, y1: Y + 10.3, arch: 0.7 }] }), t, 74);
    box('gres', x1 - 0.3, -9.1, x1 + 1.1, -6.6, ht - 2, ht + 11, st3); box('gres', x1 + 0.0, -9.6, x1 + 0.7, -6.1, Y - 1, ht - 2, st2);
    { const xi = x1 - t; for (const z of [-9.9, -6.4]) box('gres', xi - 0.75, z, xi + 0.05, z + 0.5, Y - 0.3, Y + 1.9, st3); box('gres', xi - 0.9, -10.05, xi + 0.05, -5.75, Y + 1.9, Y + 2.35, st);   // the hearth: jambs, lintel, the hood narrowing up the wall
      const a = [[xi - 0.8, -9.95], [xi - 0.8, -5.85], [xi + 0.05, -5.85], [xi + 0.05, -9.95]], b = [[xi - 0.12, -8.7], [xi - 0.12, -7.1], [xi + 0.05, -7.1], [xi + 0.05, -8.7]]; for (const [i, j, n] of [[0, 1, [-1, 0.2, 0]], [0, 3, [0, 0.2, -1]], [1, 2, [0, 0.2, 1]]]) quad('gres', [a[i][0], Y + 2.35, a[i][1]], [b[i][0], Y + 5.6, b[i][1]], [b[j][0], Y + 5.6, b[j][1]], [a[j][0], Y + 2.35, a[j][1]], st2, n);
      box('gres', xi - 0.03, -9.4, xi + 0.01, -6.4, Y, Y + 1.9, C('#3a322d')); box('flags', xi - 1.5, -10, xi, -5.8, Y - 0.2, Y + 0.09, [0.62, 0.55, 0.5], 'tnsw'); }
    for (const z of [z0 + t, z1 - t - 0.35]) for (let x = x0 + 2.2; x < x1 - 1.6; x += 1.82) { box('gres', x, z, x + 0.3, z + 0.35, Y + 7.6, Y + 8.05, st3); if (H(x, z) < 0.3) nests.push([x + 0.5, Y + 7.72, z === z0 + t ? z + 0.06 : z + 0.29, z === z0 + t ? 0 : Math.PI]); }   // the corbels that carried the upper floor
    coll = false; for (let i = 0; i < 14; i++) for (let j = 0; j < 7; j++) { const x = x0 + t + 0.3 + i * 1.24, z = z0 + t + 0.15 + j * 1.24; if (H(i, j + 3) < 0.34 + 0.25 * (j === 0 || j === 6)) continue; const y = Y + 0.03 + 0.02 * H(j, i), s = 0.6; box('flags', x + 0.02, z + 0.02, x + 2 * s, z + 2 * s, y - 0.2, y, mul([0.86, 0.78, 0.7], 0.8 + 0.3 * H(i * 3, j)), 'tnsew'); } coll = true;   // what is left of the hall's floor
  }

  // ---- round towers: the east one a broken tooth, the south-west one still roofed
  const round = (x, z, r, t, h, roofed, sd, door) => { const n = 12, q = k => [x + r * Math.cos(6.28319 * k / n), z + r * Math.sin(6.28319 * k / n)];
    for (let k = 0; k < n; k++) { const a = q(k), b = q(k + 1), L = len(a, b), e = 0.5 + 0.5 * Math.cos(6.28319 * k / n - 2.2); wall(a, b, t, [x, z], { col: k % 2 ? st2 : mul(st2, 0.95), y0: Math.min(g(...a), g(...b), Y) - 1.5, top: roofed ? flat(L, Y + h) : crown(L, Y + h, 8, sd + k, () => 0.25 + 0.75 * e), holes: k === door ? [{ s: L / 2, w: 1.05, y0: Y, y1: Y + 2.0, arch: 0.4 }] : k % 3 === 1 ? [slit(L / 2, Y + h * 0.5, 1.4), slit(L / 2, Y + h * 0.78, 1.2)] : [] }); }
    if (roofed) { for (let k = 0; k < n; k++) { const m = 6.28319 * (k + 0.5) / n, R = r + 0.45, p = i => [x + R * Math.cos(6.28319 * i / n), z + R * Math.sin(6.28319 * i / n)], a = p(k), b = p(k + 1), f = [Math.cos(m), 0.5, Math.sin(m)]; tri('roof', [a[0], Y + h - 0.1, a[1]], [x, Y + h + r * 2.1, z], [b[0], Y + h - 0.1, b[1]], C('#6d727a'), f); tri('timber', [a[0], Y + h - 0.12, a[1]], [x, Y + h - 0.12, z], [b[0], Y + h - 0.12, b[1]], mul(oak, 0.5), DN); } bar('steel', [x, Y + h + r * 2.05, z], [x, Y + h + r * 2.1 + 1.5, z], 0.04, steel); } };
  round(31, -2, 4.2, 1.4, 15, false, 80); round(-15, 13, 3.6, 1.2, 15, true, 90, 10);
  { const a = 6.28319 * 10.5 / 12, r = 3.6 * Math.cos(Math.PI / 12) - 0.35, x = -15 + r * Math.cos(a), z = 13 + r * Math.sin(a); obox('timber', x, Y + 1.15, z, 0.6, 1.25, 0.04, Math.PI / 2 - a, 0, mul(oak, 0.62)); obox('steel', x + Math.cos(a) * 0.05, Y + 1.0, z + Math.sin(a) * 0.05, 0.1, 0.05, 0.015, Math.PI / 2 - a, 0, steel); }   // its door is locked

  // ---- the chapel in the outer ward: tiled, open, the altar slab in its apse
  { const x0 = 12, x1 = 24, z0 = 26, z1 = 32, t = 0.75, e = Y + 5.4, r1 = e + 3.7, zm = 29, c = [18, 29], cc = [1.0, 0.88, 0.78], lime = C('#cfc4b0'), win = s => ({ s, w: 0.42, y0: Y + 2.0, y1: Y + 3.6, arch: 0.4 });
    const gable = apex => [[0, e], [3, apex], [6, e]];
    wall([x0, z0], [x1, z0], t, c, { col: cc, col2: lime, mat2: 'plaster', top: flat(12, e), holes: [win(6), win(9.2)] }); wall([x0, z1], [x1, z1], t, c, { col: cc, col2: lime, mat2: 'plaster', top: flat(12, e), holes: [win(2.8), win(6), win(9.2)] });
    wall([x0, z0], [x0, z1], t, c, { col: cc, col2: lime, mat2: 'plaster', top: gable(r1), holes: [{ s: 3, w: 1.25, y0: Y - 0.3, y1: Y + 2.05, arch: 0.75 }, { s: 3, w: 0.8, y0: e + 0.7, y1: e + 1.2, arch: 0.5 }] }); wall([x1, z0], [x1, z1], t, c, { col: cc, col2: lime, mat2: 'plaster', top: gable(r1), holes: [{ s: 3, w: 3.4, y0: Y - 0.3, y1: Y + 2.6, arch: 1.7 }] });
    for (const s of [-1, 1]) { const z = zm + s * 3.4, y = e - 0.45; quad('roof', [x0 - 0.35, y, z], [x0 - 0.35, r1 + 0.12, zm], [x1 + 0.35, r1 + 0.12, zm], [x1 + 0.35, y, z], C('#9a6a52'), [0, 1, s]); coll = false; quad('timber', [x0 - 0.35, y - 0.06, z], [x0 - 0.35, r1 + 0.06, zm], [x1 + 0.35, r1 + 0.06, zm], [x1 + 0.35, y - 0.06, z], mul(oak, 0.5), [0, -1, -s]); for (let x = x0 + 1.4; x < x1; x += 1.85) bar('timber', [x, e - 0.02, zm + s * 2.9], [x, r1 - 0.12, zm + s * 0.05], 0.07, mul(oak, 0.6)); coll = true; }
    for (let x = x0 + 1.4; x < x1; x += 3.7) box('timber', x - 0.09, z0 + 0.3, x + 0.09, z1 - 0.3, e - 0.12, e + 0.08, mul(oak, 0.6)); box('roof', x0 - 0.35, zm - 0.1, x1 + 0.35, zm + 0.1, r1 + 0.05, r1 + 0.2, C('#8a5c46'));
    const ap = k => [x1 + 0.0 + 3.0 * Math.sin(Math.PI * k / 5), zm - 2.9 * Math.cos(Math.PI * k / 5)]; for (let k = 0; k < 5; k++) { const a = ap(k), b = ap(k + 1); wall(a, b, 0.7, [x1, zm], { col: cc, col2: lime, mat2: 'plaster', top: flat(len(a, b), e - 0.8), holes: k === 0 || k === 4 ? [] : [win(len(a, b) / 2)] }); const f = [(a[0] + b[0]) / 2 - x1, 1.6, (a[1] + b[1]) / 2 - zm], R = p => [x1 + (p[0] - x1) * 1.12, zm + (p[1] - zm) * 1.12], A1 = R(a), B1 = R(b); tri('roof', [A1[0], e - 0.95, A1[1]], [x1, e + 1.5, zm], [B1[0], e - 0.95, B1[1]], C('#9a6a52'), f); coll = false; tri('plaster', [a[0], e - 0.85, a[1]], [x1, e + 0.9, zm], [b[0], e - 0.85, b[1]], mul(lime, 0.7), f.map(v => -v)); coll = true; }
    box('gres', x0 - 0.15, zm - 0.95, x0 + 0.55, zm + 0.95, r1 - 0.9, r1 + 1.0, cc); for (const s of [-1, 1]) box('gres', x0 - 0.15, zm + s * 0.95 - (s > 0 ? 0.4 : 0), x0 + 0.55, zm + s * 0.95 + (s > 0 ? 0 : 0.4), r1 + 1.0, r1 + 2.2, cc); box('gres', x0 - 0.25, zm - 1.05, x0 + 0.65, zm + 1.05, r1 + 2.2, r1 + 2.5, cc);   // the bell gable, its bell long gone
    box('flags', x0 + 0.1, z0 + 0.1, x1 + 2.4, z1 - 0.1, Y - 0.3, Y + 0.05, [0.72, 0.66, 0.6], 't'); box('gres', x1 + 0.5, zm - 1.55, x1 + 2.9, zm + 1.55, Y - 0.1, Y + 0.2, st2);
    for (const z of [-0.65, 0.65]) box('gres', x1 + 1.05, zm + z - 0.16, x1 + 1.7, zm + z + 0.16, Y + 0.2, Y + 1.0, st3); box('gres', x1 + 0.9, zm - 1.1, x1 + 1.85, zm + 1.1, Y + 1.0, Y + 1.16, st);   // the altar: a slab on two uprights
    for (const s of [-1, 1]) box('gres', x0 + 1.4, s < 0 ? z0 + t : z1 - t - 0.4, x1 - 1, s < 0 ? z0 + t + 0.4 : z1 - t, Y, Y + 0.45, st3); }

  // ---- the bastion: a half round open to the ward, wide gun ports, a gap in the parapet with a railing to look out by
  { const cx = 40, cz = 27, r = 6.8, n = 10, a0 = -0.78, a1 = 2.35, q = k => [cx + r * Math.cos(a0 + (a1 - a0) * k / n), cz + r * Math.sin(a0 + (a1 - a0) * k / n)];
    for (let k = 0; k < n; k++) { const a = q(k), b = q(k + 1), L = len(a, b), low = k > 4 && k < 8; growth(wall(a, b, 1.7, [cx, cz], { col: k % 2 ? st2 : st3, top: low ? flat(L, Y + 0.75) : crown(L, Y + 4.4, 1.6, 100 + k), holes: !low && k % 2 ? [{ s: L / 2, w: 0.85, y0: Y + 0.95, y1: Y + 1.6, arch: 0.18 }] : [] }), 1.7, 100 + k); }
    const m = k => { const p = q(k), f = (r - 0.5) / r; return [cx + (p[0] - cx) * f, cz + (p[1] - cz) * f]; }; for (let k = 5; k < 8; k++) { const a = m(k), b = m(k + 1); for (const h of [1.2, 1.55]) bar('steel', [a[0], Y + h, a[1]], [b[0], Y + h, b[1]], 0.02, steel); bar('steel', [a[0], Y + 0.6, a[1]], [a[0], Y + 1.57, a[1]], 0.022, steel); if (k === 7) bar('steel', [b[0], Y + 0.6, b[1]], [b[0], Y + 1.57, b[1]], 0.022, steel); } }

  // ---- the well in the inner ward (grated), fallen blocks under the breaches, picnic tables, the visitors' panels
  { const x = -12, z = 7, n = 12; for (let k = 0; k < n; k++) { const p = (i, r) => [x + r * Math.cos(6.28319 * i / n), z + r * Math.sin(6.28319 * i / n)], a = p(k, 1.05), b = p(k + 1, 1.05); wall(a, b, 0.32, [x, z], { col: st3, top: flat(len(a, b), Y + 0.85), y0: Y - 0.5 }); } box('metal', x - 0.8, z - 0.8, x + 0.8, z + 0.8, Y + 0.3, Y + 0.31, C('#141311'), 't'); for (let k = -4; k <= 4; k++) { const w = Math.sqrt(0.8 - (k * 0.18) ** 2); bar('steel', [x + k * 0.18, Y + 0.8, z - w], [x + k * 0.18, Y + 0.8, z + w], 0.014, steel); } for (const d of [-0.3, 0.3]) bar('steel', [x - 0.8, Y + 0.81, z + d], [x + 0.8, Y + 0.81, z + d], 0.014, steel); }
  const clear = (x, z) => !(Math.abs(x - 2) < 3.4 && z > 0) && !(x > -9 && x < -3 && z > 0 && z < 12) && !(Math.abs(x + 9) < 3 && z > 30) && !(x > 7 && x < 11.5 && z > -4 && z < 3) && Math.hypot(x + 12, z - 7) > 2.6 && !(x > 10.5 && x < 28 && z > 24.5 && z < 33.5) && !(x > 9.2 && x < 13 && z > 26 && z < 32);
  const heap = (x, z, r, n, sd, s1 = 1) => { for (let k = 0; k < n; k++) { const a = H(k, sd) * 6.28, d = r * Math.sqrt(H(sd, k)), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, s = (0.18 + 0.3 * H(k, sd + 2) ** 2) * s1; if (!clear(px, pz)) continue; obox('gres', px, g(px, pz) + s * (0.55 - 0.3 * H(k, sd + 4)), pz, s * (1.2 + 0.7 * H(k, sd + 3)), s * 0.75, s, H(k, sd + 5) * 6.28, (H(k, sd + 6) - 0.5) * 0.7, mul(H(k, sd + 7) < 0.5 ? st2 : st3, 0.85 + 0.25 * H(sd, k + 8))); } };
  heap(21, -4.6, 2.4, 13, 110, 1.15); heap(11, -11, 2.2, 9, 111); heap(-17, -13.5, 3.2, 14, 112, 1.2); heap(4, -15, 3, 10, 113); heap(-27, 19, 2.6, 11, 114); heap(16, 40.2, 2.6, 9, 115); heap(27, 3.5, 3, 14, 116, 1.25); heap(44.6, 11, 1.8, 7, 117); heap(-6, 34, 1.5, 4, 118, 0.8);
  const picnic = (x, z, yaw) => { const y = g(x, z), c = Math.cos(yaw), s = Math.sin(yaw), at = (a, b) => [x + a * c + b * s, z - a * s + b * c], pl = (a, b, h, hx, hz) => { const p = at(a, b); obox('timber', p[0], y + h, p[1], hx, 0.022, hz, yaw, 0, mul(oak, 0.8 + 0.2 * H(a * 9 + b * 31, h))); };
    for (let k = -2; k <= 2; k++) pl(0, k * 0.145, 0.74, 0.92, 0.066); for (const b of [-0.72, 0.72]) for (const e of [-0.075, 0.075]) pl(0, b + e, 0.45, 0.92, 0.066); for (const a of [-0.62, 0.62]) { for (const e of [-1, 1]) { const p = at(a, e * 0.66), q = at(a, e * 0.2); bar('timber', [p[0], y - 0.05, p[1]], [q[0], y + 0.72, q[1]], 0.035, mul(oak, 0.7)); } const p = at(a, -0.8), q = at(a, 0.8); bar('timber', [p[0], y + 0.4, p[1]], [q[0], y + 0.4, q[1]], 0.035, mul(oak, 0.7)); } };
  picnic(38.5, 24.5, 0.6); picnic(24, 10.5, -0.3); picnic(-22, 24, 1.2);
  const panels = [{ id: 'chateau', x: -4.2, z: 33.4, yaw: -0.5 }, { id: 'donjon', x: -9.4, z: 4.4, yaw: 0.25 }, { id: 'vue', x: -6, z: 0.55, yaw: Math.PI, y: Y + KEEP.top, low: true }].map(p => ({ ...p, y: p.y ?? g(p.x, p.z) }));
  for (const p of panels) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), h = p.low ? 0.86 : 1.0; for (const a of [-0.42, 0.42]) bar('steel', [p.x + a * c, p.y - 0.2, p.z - a * s], [p.x + a * c, p.y + h - 0.05, p.z - a * s], 0.03, mul(steel, 0.7)); obox('steel', p.x, p.y + h, p.z, 0.55, 0.018, 0.34, p.yaw, 0.55, mul(steel, 0.6)); }
  return { solid: new Float32Array(solid), plants: plants.map(p => [X(p[0]), p[1], Z(p[2]), ...p.slice(3)]), nests: nests.map(p => [X(p[0]), p[1], Z(p[2]), p[3]]), panels: panels.map(p => ({ ...p, x: X(p.x), z: Z(p.z) })), tris: solid.length / 9 };
}
