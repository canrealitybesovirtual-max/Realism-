// Cendrevoir: one house's upper floors, built from its design (uppers.mjs): the stair hall with its flights, the
// landings, every room's walls, floor, ceiling, windows seen from inside, drapes, doors and furniture (the kinds of
// interior.mjs and upkinds.mjs), the attic under its rafters, and the colliders that make it all walkable.
// buildUpper() is a generator: the game builds a house in small time slices while you walk toward it; the tests run it
// to the end (cols only, or with the full geometry). Light is baked per vertex in three parts (daylight through the
// room's own windows, its lamp, contact shade), mixed in the shader by the hour (upstairs.mjs).
import { Acc, hexRGB, uvOf, TILE } from './build.mjs';
import { buildInterior } from './interior.mjs';
import { HKINDS } from './hotelplan.mjs';
import { WALL, PART, SLAB, GO } from './uppers.mjs';

const KINDS = HKINDS;
export const LAYERS = ['i_plain', 'i_wall', 'i_wood', 'i_oak', 'i_panel', 'i_boards', 'i_terra', 'i_tile', 'i_damier', 'i_flags', 'i_zinc', 'i_menu', 'i_floor', 'i_mosaic', 'u_brick', 'u_sprig', 'u_stripe', 'u_trellis', 'u_star', 'u_rubble', 'u_earth', 'u_oldbrick', 'u_chevron', 'u_lambris'], KITL = 63, ARTL = 62;
const LAY = new Map(LAYERS.map((k, i) => [k, i])); LAY.set('kit', KITL); LAY.set('i_art', ARTL);       // (the house kit's atlas and the picture atlas are textures of their own)
const SECT = ['Fs', 'Fb', 'H', 'Bb', 'Bs'];                                  // front small things, front rooms, stair hall, back rooms, back small things: what is drawn is one run of these
const BIG = new Set(['bed', 'kidbed', 'armoire', 'bookcase', 'linenpress', 'tub', 'rug', 'commode', 'dresser', 'chester', 'upright', 'traintable', 'trunk', 'bureau', 'toyshelf']);
const nil = { push() {} }, IX = [0, 1, 2, 0, 2, 3];

const NIL = { p: nil, n: nil, u: nil, c: nil, l: nil, k: nil };           // clear glass is left out up here (a clock's door used to be a white board)
export const UNKNOWN = new Set();                                         // materials asked for upstairs that have no layer (they would come out blank: upcheck.mjs fails on them)
export class UAcc extends Acc {
  constructor() { super(); this.S = {}; this.sec = 'H'; this.room = 0; this.m = 0; this.shade = null; this.q0 = [0, 0, 0, 0]; this.lq = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0, 0]); }
  bucket(mat) { if (mat === 'glazing') return NIL; this.m = LAY.get(mat) ?? (UNKNOWN.add(mat), 0); return this.S[this.sec] ??= { p: [], n: nil, u: [], c: [], l: [], k: [] }; }
  // one flat quad: its four corners lit once (the plain Acc lights each triangle's corners on its own)
  quad(mat, a, b, c, d, col, face) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-9) { this.tri(mat, a, c, d, col, face); return; }
    nx /= l; ny /= l; nz /= l; let q = this.q0; q[0] = a; q[1] = b; q[2] = c; q[3] = d; if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) { q[1] = d; q[3] = b; nx = -nx; ny = -ny; nz = -nz; }
    const B = this.bucket(mat), T = PAPERS.has(mat) ? 1 : TILE[mat] || 2, m = this.m, R = this.room, li = this.lq, sh = this.shade;
    for (let i = 0; i < 4; i++) { const e = li[i]; if (sh) { const k = sh(q[i], nx, ny, nz); e[0] = k[0]; e[1] = k[1]; e[2] = k[2]; e[3] = 0; } else { e[0] = e[1] = e[2] = 0; e[3] = 1; } const t = uvOf(q[i], nx, ny, nz); e[4] = t[0] / T; e[5] = t[1] / T; }
    for (let j = 0; j < 6; j++) { const i = IX[j], v = q[i], e = li[i]; B.p.push(v[0], v[1], v[2]); B.u.push(e[4], e[5]); B.c.push(col[0], col[1], col[2]); B.k.push(m, R); B.l.push(e[0], e[1], e[2], e[3]); }
    this.tris += 2;
  }
  col(B, c, v, nx, ny, nz) { B.c.push(c[0], c[1], c[2]); B.k.push(this.m, this.room); if (this.shade) { const q = this.shade(v, nx, ny, nz); B.l.push(q[0], q[1], q[2], 0); } else B.l.push(0, 0, 0, 1); }
}
const PAPERS = new Set(['u_lambris', 'u_sprig', 'u_stripe', 'u_trellis', 'u_star']);      // wallpaper repeats every metre
class NoAcc { constructor() { this.parts = new Map(); this.tris = 0; } tri() {} triN() {} triUV() {} quad() {} }

const HF = new Float32Array(1), HI = new Int32Array(HF.buffer), half = v => { HF[0] = v; const x = HI[0]; let e = (x >> 23 & 255) - 112, m = x >> 13 & 1023, s = x >> 16 & 32768; return e <= 0 ? s : s | e << 10 | m; };
// the sections packed for the GPU: position, half-float uv (wrapped per triangle), colour (square root, up to 2.5), light (square root), layer and room.
// Within them the triangles go by the way they face, so that what cannot be seen from a side is one end of the run and is left out there (a third of a house):
// Fi faces away from the street, Fu upward (from below the floors you never see their tops), Fs small things, Fb rooms | hall: Ho toward the street, Hc, Hu, Hi away from it | Bb, Bs, Bu, Bi the same from behind
// (what stands lower than the window sills of an upper floor is out of sight from the street too: it goes with Fu, Hl, Bu)
export const RUNS = ['Fi', 'Fu', 'Fs', 'Fb', 'Ho', 'Hc', 'Hl', 'Hu', 'Hi', 'Bb', 'Bs', 'Bu', 'Bi'], RUN = Object.fromEntries(RUNS.map((k, i) => [k, i]));
// per upper floor [its level, its lowest window sill]
export const sillsOf = H => H.floors.map(q => { const ys = [...H.wins, ...(q.attic ? H.lofts : [])].map(w => w.y0).filter(y => y > q.y - 0.1 && y < q.y + 2.4); return [q.y, ys.length ? Math.min(...ys) - 0.02 : q.y + 0.6]; });
export function packUpper(A, n, y1, sills) { const g = packing(A, n, y1, sills); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
export function* packing(A, N, y1, sills) {                                        // N: the house front's outward normal; y1: the first upper floor
  const cnt = new Uint32Array(RUNS.length + 1), cls = {}; let n = 0;
  for (const k of SECT) { const B = A.S[k]; if (!B) continue; const p = B.p, m = p.length / 9, c = cls[k] = new Uint8Array(m), f = k[0] === 'F', h = k === 'H', base = RUN[h ? 'Hc' : k]; n += m * 3;
    for (let t = 0, i = 0; t < m; t++, i += 9) { if (t % 6000 === 5999) yield; const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, e = 0.02 * Math.sqrt(nx * nx + ny * ny + nz * nz), o = nx * N[0] + nz * N[1], up = ny > 40 * e && p[i + 1] > y1 - 0.3 && p[i + 4] > y1 - 0.3 && p[i + 7] > y1 - 0.3;      // (up: 0.8 of straight up)
      const sq = Math.sqrt(Math.max(0, nx * nx + nz * nz - o * o)) + Math.max(0, -ny), sideOn = sq > 0.35 * Math.abs(o);                                     // turned sideways (a curtain's fold): seen at a slant from either side
      const ty = Math.max(p[i + 1], p[i + 4], p[i + 7]); let low = false; for (let j = sills.length - 1; j >= 0; j--) if (ty > sills[j][0] - 0.02) { low = ty < sills[j][1] && Math.min(p[i + 1], p[i + 4], p[i + 7]) > sills[j][0] - 0.02; break; }
      const r = h ? (up ? RUN.Hu : low ? RUN.Hl : sideOn ? base : o < -e ? RUN.Hi : o > e ? RUN.Ho : base) : f ? (o < -e && !sideOn ? RUN.Fi : up || low ? RUN.Fu : base) : o > e && !sideOn ? RUN.Bi : up || low ? RUN.Bu : base; c[t] = r; cnt[r]++; } }
  const P = new Float32Array(n * 3), U = new Uint16Array(n * 2), C = new Uint8Array(n * 4), L = new Uint8Array(n * 4), at = {}, cur = new Uint32Array(RUNS.length); let v = 0; RUNS.forEach((k, i) => { at[k] = cur[i] = v; v += cnt[i] * 3; }); at.end = v;
  const q8 = x => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x)) * 255)));
  for (const k of SECT) { const B = A.S[k]; if (!B) continue; const m = B.p.length / 3, c = cls[k];
    for (let t = 0; t < m; t += 3) { if (t % 4500 === 4497) yield; const ou = Math.floor(Math.min(B.u[t * 2], B.u[t * 2 + 2], B.u[t * 2 + 4])), ov = Math.floor(Math.min(B.u[t * 2 + 1], B.u[t * 2 + 3], B.u[t * 2 + 5])), w = c[t / 3], v = cur[w]; cur[w] += 3;
      for (let j = 0; j < 3; j++) { const i = t + j, o = v + j; P[o * 3] = B.p[i * 3]; P[o * 3 + 1] = B.p[i * 3 + 1]; P[o * 3 + 2] = B.p[i * 3 + 2]; U[o * 2] = half(B.u[i * 2] - ou); U[o * 2 + 1] = half(B.u[i * 2 + 1] - ov);
        for (let c = 0; c < 3; c++) C[o * 4 + c] = q8(B.c[i * 3 + c] / 2.5); C[o * 4 + 3] = B.k[i * 2];
        L[o * 4] = q8(B.l[i * 4]); L[o * 4 + 1] = q8(B.l[i * 4 + 1] / 2.2); L[o * 4 + 2] = q8(B.l[i * 4 + 2]); L[o * 4 + 3] = B.k[i * 2 + 1] + (B.l[i * 4 + 3] ? 128 : 0); } } }
  return { P, U, C, L, at, n };
}

export function* buildUpper(H, full = true) {
  const A = full ? new UAcc() : new NoAcc(), cols = [], F = H.F, { hw, sMax, side, h0, h1, depth, storeys, stair: ST, attic } = H, dBk = depth - WALL, nF = H.floors.length;
  const seats = [];                                                       // somewhere to sit (seats.mjs)
  const C = hexRGB, mul = (c, k) => c.map(v => v * k), WH = [1, 1, 1];
  const W = (s, y, d) => [F.o[0] + F.r[0] * s - F.n[0] * d, y, F.o[1] + F.r[1] * s - F.n[1] * d];
  const dir = (ns, ny, nd) => [F.r[0] * ns - F.n[0] * nd, ny, F.r[1] * ns - F.n[1] * nd];
  const toF = v => [(v[0] - F.o[0]) * F.r[0] + (v[2] - F.o[1]) * F.r[1], v[1], -((v[0] - F.o[0]) * F.n[0] + (v[2] - F.o[1]) * F.n[1])];
  const G = [{ f: 0, y: H.L[0].y, h: H.L[0].h, ceil: H.L[0].y + H.L[0].h - SLAB, hallWins: [], rooms: [] }, ...H.floors], rooms = [], tag = 'up ' + H.id;
  const roofAt = s => H.roof ? H.roof.e + (hw - Math.abs(s)) * H.roof.tan - 0.2 : 99;                        // inner face of the rafters' boarding
  const OAK = mul(C(H.oak), 1.25), TRIM = C(H.trim), HALL = C(H.hallCol), CEILC = C('#ece6d8'), BRASS = C('#b8923e'), DARK = mul(OAK, 0.72);

  // ------------------------------------------------ colliders
  const colB = (s0, s1, y0, y1, d0, d1) => { if (s1 < s0) [s0, s1] = [s1, s0]; if (s1 - s0 < 0.004 || y1 - y0 < 0.004 || d1 - d0 < 0.004) return; const c = W((s0 + s1) / 2, 0, (d0 + d1) / 2);
    cols.push({ t: 'box', c: [c[0], (y0 + y1) / 2, c[2]], h: [(s1 - s0) / 2, (y1 - y0) / 2, (d1 - d0) / 2], yaw: Math.atan2(-F.r[1], F.r[0]), tag }); };
  const colX = (x0, x1, y0, y1, d0, d1) => colB(side * x0, side * x1, y0, y1, d0, d1);
  // ------------------------------------------------ light
  const patchesOf = ws => { const out = []; for (const w of ws) for (let i = 0; i < 2; i++) for (let j = 0; j < (w.k ? 1 : 2); j++) { const nj = w.k ? 1 : 2, u = w.u0 + (i + 0.5) * (w.u1 - w.u0) / 2, y = w.y0 + (j + 0.5) * (w.y1 - w.y0) / nj, a = (w.u1 - w.u0) * (w.y1 - w.y0) / (2 * nj) * (w.k ?? 1);
    const g = w.g ?? glass(w); out.push(w.wall === 'F' ? [u, y, g, a, 0, 1] : w.wall === 'B' ? [u, y, g, a, 0, -1] : w.wall === 'L' ? [g, y, u, a, 1, 0] : [g, y, u, a, -1, 0]); } return out; };
  const glass = w => w.wall === 'F' || w.wall === 'L' ? w.out + w.rd : w.out - w.rd;
  // dists(s, y, d, q) writes the point's distances to the room's faces into q (contact shade); one array is reused throughout
  const LQ = new Float64Array(6), LO = [0, 0, 0], [ox, oz] = F.o, [rx, rz] = F.r, [fx, fz] = F.n;
  function lightFn(patches, lamps, dists) {
    const N = patches.length, Q = new Float64Array(patches.flat());
    return (v, nx, ny, nz) => { const px = v[0] - ox, pz = v[2] - oz, s = px * rx + pz * rz, y = v[1], d = -(px * fx + pz * fz), ns = nx * rx + nz * rz, nd = -(nx * fx + nz * fz); let day = 0;
      for (let i = 0, k = 0; i < N; i++, k += 6) { const ls = Q[k] - s, ld = Q[k + 2] - d, cw = -(ls * Q[k + 4] + ld * Q[k + 5]); if (cw <= 0) continue; const ly = Q[k + 1] - y, cp = ns * ls + ny * ly + nd * ld; if (cp <= 0) continue; const l2 = ls * ls + ly * ly + ld * ld; day += Q[k + 3] * cp * cw / (l2 * Math.max(l2, 0.15)); }
      let lamp = 0; for (let i = 0; i < lamps.length; i++) { const L = lamps[i]; if (L[3] && !L[3](s, y, d)) continue; const ls = L[0] - s, ly = L[1] - y, ld = L[2] - d, c = ns * ls + ny * ly + nd * ld; if (c > 0) { const l2 = ls * ls + ly * ly + ld * ld; lamp += 0.6 * c / (Math.sqrt(l2) * Math.max(l2, 0.28)); } }
      let ao = 1; dists(s, y, d, LQ); for (let i = 0; i < 6; i++) { const q = LQ[i]; if (q > 0.03 && q < 1.2) ao *= 1 - 0.3 * Math.exp(-q / 0.24); }
      LO[0] = 1 - Math.exp(-day * 0.398); LO[1] = lamp < 2.2 ? lamp : 2.2; LO[2] = ao; return LO; };
  }
  // ------------------------------------------------ drawing helpers (frame coordinates; y absolute)
  const quad = (m, a, b, c, d, col, face) => A.quad(m, W(...a), W(...b), W(...c), W(...d), col, face);
  function box(m, s0, s1, y0, y1, d0, d1, col, faces = 'tblrfk') { if (!full) return; if (s1 < s0) [s0, s1] = [s1, s0]; if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4 || d1 - d0 < 1e-4) return;
    if (faces.includes('t')) quad(m, [s0, y1, d0], [s1, y1, d0], [s1, y1, d1], [s0, y1, d1], col, [0, 1, 0]);
    if (faces.includes('b')) quad(m, [s0, y0, d0], [s1, y0, d0], [s1, y0, d1], [s0, y0, d1], col, [0, -1, 0]);
    if (faces.includes('l')) quad(m, [s0, y0, d0], [s0, y1, d0], [s0, y1, d1], [s0, y0, d1], col, dir(-1, 0, 0));
    if (faces.includes('r')) quad(m, [s1, y0, d0], [s1, y1, d0], [s1, y1, d1], [s1, y0, d1], col, dir(1, 0, 0));
    if (faces.includes('f')) quad(m, [s0, y0, d0], [s0, y1, d0], [s1, y1, d0], [s1, y0, d0], col, dir(0, 0, -1));
    if (faces.includes('k')) quad(m, [s0, y0, d1], [s0, y1, d1], [s1, y1, d1], [s1, y0, d1], col, dir(0, 0, 1)); }
  const boxX = (m, x0, x1, ...r) => box(m, side * x0, side * x1, ...r);
  // a convex polygon in the (x, y) plane, given a thickness in d: strings, handrails, spandrels, soffits
  function prism(m, pts, d0, d1, col, faces = 'fke') { if (!full) return; const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    for (let i = 1; i + 1 < pts.length; i++) { if (faces.includes('f')) A.tri(m, W(side * pts[0][0], pts[0][1], d0), W(side * pts[i][0], pts[i][1], d0), W(side * pts[i + 1][0], pts[i + 1][1], d0), col, dir(0, 0, -1)); if (faces.includes('k')) A.tri(m, W(side * pts[0][0], pts[0][1], d1), W(side * pts[i][0], pts[i][1], d1), W(side * pts[i + 1][0], pts[i + 1][1], d1), col, dir(0, 0, 1)); }
    if (faces.includes('e')) for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; let ex = b[1] - a[1], ey = a[0] - b[0]; if (ex * ((a[0] + b[0]) / 2 - cx) + ey * ((a[1] + b[1]) / 2 - cy) < 0) { ex = -ex; ey = -ey; }
      quad(m, [side * a[0], a[1], d0], [side * b[0], b[1], d0], [side * b[0], b[1], d1], [side * a[0], a[1], d1], col, dir(side * ex, ey, 0)); } }
  // a horizontal rectangle cut to 0.5 m cells for the light (cells lap 2 mm over each other: no pinholes where rows of different counts meet)
  const LAP = 0.002;
  function flat(m, s0, s1, d0, d1, y, col, up, st = 0.55) { if (!full) return; if (s1 < s0) [s0, s1] = [s1, s0]; if (s1 - s0 < 0.01 || d1 - d0 < 0.01) return; const nu = Math.ceil((s1 - s0) / st), nv = Math.ceil((d1 - d0) / st);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = s0 + (s1 - s0) * i / nu, b = s0 + (s1 - s0) * (i + 1) / nu, c = d0 + (d1 - d0) * j / nv, e = d0 + (d1 - d0) * (j + 1) / nv; quad(m, [a - LAP, y, c - LAP], [b + LAP, y, c - LAP], [b + LAP, y, e + LAP], [a - LAP, y, e + LAP], col, [0, up ? 1 : -1, 0]); } }
  // a wall plane: t = which way it faces (F: +d, B: -d, L: +s, R: -s), at = its place, u0..u1 along it, y0 up to top(u); rectangular holes
  const on = (t, at, u, y, off = 0) => t === 'F' ? [u, y, at + off] : t === 'B' ? [u, y, at - off] : t === 'L' ? [at + off, y, u] : [at - off, y, u];
  const NRM = { F: dir(0, 0, 1), B: dir(0, 0, -1), L: dir(1, 0, 0), R: dir(-1, 0, 0) };
  function wall(m, t, at, u0, u1, y0, top, holes, col) { if (!full || u1 - u0 < 0.004) return; const fn = typeof top === 'function' ? top : () => top, xs = [u0, u1]; for (const h of holes) for (const v of [h.u0, h.u1]) if (v > u0 && v < u1) xs.push(v); if (u0 < 0 && u1 > 0 && typeof top === 'function') xs.push(0); xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k++) { const n = Math.max(1, Math.ceil((xs[k + 1] - xs[k]) / 0.55)); if (xs[k + 1] - xs[k] < 1e-4) continue;
      for (let i = 0; i < n; i++) { const a = xs[k] + (xs[k + 1] - xs[k]) * i / n, b = xs[k] + (xs[k + 1] - xs[k]) * (i + 1) / n, mid = (a + b) / 2, ta = fn(a + 1e-5), tb = fn(b - 1e-5), lo = Math.min(ta, tb), hs = holes.filter(h => h.u0 < mid && h.u1 > mid).sort((p, q) => p.y0 - q.y0); let y = y0;
        const run = (p, q) => { const r = Math.max(1, Math.ceil((q - p) / 0.7)); if (q - p < 0.003) return; for (let j = 0; j < r; j++) { const c = p + (q - p) * j / r, e = p + (q - p) * (j + 1) / r; quad(m, on(t, at, a - LAP, c - LAP), on(t, at, a - LAP, e + LAP), on(t, at, b + LAP, e + LAP), on(t, at, b + LAP, c - LAP), col, NRM[t]); } };
        for (const h of hs) { run(y, Math.min(h.y0, lo)); y = Math.max(y, h.y1); } run(y, lo);
        if (Math.abs(ta - tb) > 0.003 && lo >= y - 0.01) A.tri(m, W(...on(t, at, a, lo)), W(...(ta > tb ? on(t, at, a, ta) : on(t, at, b, tb))), W(...on(t, at, b, lo)), col, NRM[t]); } } }
  // a thin box on a wall (skirting, architrave, rods): u0..u1, y0..y1, from the wall face out to `o1`
  const onb = (m, t, at, u0, u1, y0, y1, o0, o1, col, faces = 'tblrfk') => { const v0 = t === 'F' || t === 'L' ? at + o0 : at - o1, v1 = t === 'F' || t === 'L' ? at + o1 : at - o0; t === 'F' || t === 'B' ? box(m, u0, u1, y0, y1, v0, v1, col, faces) : box(m, v0, v1, y0, y1, u0, u1, col, faces); };
  const skirt = (t, at, u0, u1, y, doors, col) => { let a = u0; for (const o of [...doors].sort((p, q) => p.u0 - q.u0)) { if (o.u0 - 0.085 > a) onb('i_plain', t, at, a, o.u0 - 0.085, y, y + 0.11, 0, 0.018, col); a = Math.max(a, o.u1 + 0.085); } if (u1 > a) onb('i_plain', t, at, a, u1, y, y + 0.11, 0, 0.018, col); };
  const archi = (t, at, o, y, col) => { onb('i_plain', t, at, o.u0 - 0.08, o.u0, y, y + o.h + 0.08, 0, 0.022, col); onb('i_plain', t, at, o.u1, o.u1 + 0.08, y, y + o.h + 0.08, 0, 0.022, col); onb('i_plain', t, at, o.u0 - 0.0, o.u1 + 0.0, y + o.h, y + o.h + 0.08, 0, 0.022, col); };
  // a door opening's lining through a partition d0..d1 (lapping under its architraves: daylight dotted the joint) and those on both faces
  function lining(o, d0, d1, y, col) { const e0 = d0 - 0.006, e1 = d1 + 0.006;  box('i_plain', o.u0 - 0.001, o.u0, y, y + o.h, e0, e1, col, 'r'); box('i_plain', o.u1, o.u1 + 0.001, y, y + o.h, e0, e1, col, 'l'); box('i_plain', o.u0, o.u1, y + o.h, y + o.h + 0.001, e0, e1, col, 'b'); box('i_oak', o.u0, o.u1, y, y + 0.012, d0 - 0.01, d1 + 0.01, DARK, 'tfk'); archi('B', d0, o, y, col); archi('F', d1, o, y, col); }
  // the partition between the landing and a zone of rooms: solid between its doors, a head over each
  function partCols(d0, d1, y, top, doors) { let a = -hw; for (const o of [...doors].sort((p, q) => p.u0 - q.u0)) { colB(a, o.u0, y, top, d0, d1); colB(o.u0, o.u1, y + o.h, top, d0, d1); a = o.u1; } colB(a, hw, y, top, d0, d1); }

  // ------------------------------------------------ the outer walls and slabs you stand on
  const yU = G[1].y, yT = attic ? H.roof.e + 2.6 : G[nF].y + G[nF].h;
  const TR = H.terr, dT = TR ? TR.dc : depth; colB(-hw, -sMax, yU - 0.24, yT, 0, dT); colB(sMax, hw, yU - 0.24, yT, 0, dT); if (TR) { colB(-hw, -sMax, yU - 0.24, TR.top, dT, depth); colB(sMax, hw, yU - 0.24, TR.top, dT, depth); }      // (behind a roof terrace's parapets: terraces.mjs)
  { const fr = (H.I.front ?? 0.32) - H.jet; let a = -hw; for (const w of H.wins.filter(w => w.bal).sort((p, q) => p.u0 - q.u0)) { colB(a, w.u0, yU - 0.05, yT, -H.jet, fr); colB(w.u0, w.u1, w.y1, yT, -H.jet, fr); a = w.u1; } colB(a, hw, yU - 0.05, yT, -H.jet, fr); }   // (open where a French door leads onto a balcony: perches.mjs)
  colB(-hw, hw, H.L[0].y - 0.2, TR ? TR.top : yT, dBk, depth);
  // the ground floor behind the room: its back wall with the open doorway, the hall, the wall to what lies behind
  const gd = H.gdoor, GD = { u0: gd.s - gd.w / 2, u1: gd.s + gd.w / 2, h: gd.h };
  partCols(h0 - PART, h0, H.L[0].y, H.L[1].y, [GD]); if (H.back) colB(-hw, hw, H.L[0].y, H.L[1].y, h1, h1 + 0.2);
  const holeX = (FL, z) => !FL?.hole ? sMax : ST.type === 'straight' ? null : z === 'F' ? FL.hole.hA : FL.hole.hB, dm = ST.dm ?? h1 - ST.w;
  for (let k = 1; k <= nF; k++) { const FL = G[k], y = FL.y, low = k === 1 ? 0.05 : SLAB;
    colB(-hw, hw, y - low, y, -H.jet, h0); if (H.back) colB(-hw, hw, y - SLAB, y, h1, depth);
    if (ST.type === 'straight') { colX(-hw, sMax, y - SLAB, y, h0, ST.d0); colX(-hw, FL.hole.x0, y - SLAB, y, ST.d0, h1); colX(FL.hole.x1, hw, y - SLAB, y, h0, h1); }
    else { colX(-hw, FL.hole.hA, y - SLAB, y, h0, dm); colX(-hw, FL.hole.hB, y - SLAB, y, dm, h1); } }
  if (!attic) colB(-hw, hw, yT - SLAB, yT, 0, depth);
  else { const x = hw - 1.5 / H.roof.tan, y = H.roof.e; for (const [a, b] of [[0, h0], ...(H.back && !TR ? [[h1, depth]] : [])]) for (const g of [-1, 1]) colB(g * x, g * hw, y, y + 2, a, b); colX(-hw, -x, y, y + 2, h0, h1); }

  // ================================================ the stair hall, all the way up
  const LV = G.map((FL, k) => ({ y: FL.y, c: FL.attic ? Math.min(roofAt(0.9), FL.y + 2.9) : FL.ceil })), xEnd = k => { const FL = G[k], nx = G[k + 1], st = ST.st[k]; return ST.type === 'straight' ? (st ? st.eA : FL.hole.x0) : Math.min(FL.hole ? FL.hole.hA : 99, FL.hole ? FL.hole.hB : 99, st ? st.eA : 99); };
  const PX = G.map(FL => FL.flat ? FL.flat.px : null), sHalf = PART / 2;                             // the wall with a flat's own front door across the landing
  const lampX = LV.map((L, k) => ((PX[k] ?? -sMax) + Math.min(xEnd(k), sMax)) / 2), lampD = ST.type === 'straight' ? (h0 + ST.d0) / 2 : dm, lampY = LV.map((L, k) => G[k].attic ? Math.min(roofAt(lampX[k]) - 0.3, L.y + 2.15) : L.c - Math.min(0.42, Math.max(0.24, L.c - L.y - 2.12)));
  const wellX = k => ST.type === 'straight' ? G[k].hole?.x0 ?? 99 : Math.min(G[k].hole?.hA ?? 99, G[k].hole?.hB ?? 99);
  const levelOf = y => { let k = 0; while (k + 1 < G.length && y > G[k + 1].y - 0.12) k++; return k; };
  const behind = (s, y) => { const p = PX[levelOf(y)]; return p != null && side * s < p; };               // in a flat's own hall
  const flatLamps = G.flatMap((FL, k) => FL.flat ? [[side * (-sMax + PX[k]) / 2, lampY[k], (h0 + h1) / 2, (s, y) => levelOf(y) === k && side * s < PX[k]]] : []);
  const hallLamps = LV.map((L, k) => [side * lampX[k], lampY[k], lampD, (s, y) => { if (behind(s, y)) return false; const q = levelOf(y); return q === k || (Math.abs(q - k) === 1 && side * s > Math.min(wellX(Math.max(q, k)), xEnd(k))); }]);
  const spill = []; for (const FL of H.floors) for (const R of FL.rooms) for (const o of R.doors) spill.push({ wall: R.zone, u0: o.u - o.w / 2, u1: o.u + o.w / 2, y0: R.y, y1: R.y + o.h, g: R.zone === 'F' ? h0 : h1, k: 0.16 });
  spill.push({ wall: 'F', u0: GD.u0, u1: GD.u1, y0: G[0].y, y1: G[0].y + GD.h, g: h0, k: 0.14 });
  const XE = LV.map((L, k) => xEnd(k)); A.sec = 'H'; A.room = 0; rooms.push({ idx: 0, y: H.L[0].y, get sched() { return H.hallRoom?.sched; }, id: H.id + '-hall', kind: 'hall', wins: H.floors.flatMap(q => q.hallWins) });
  const hallD = (s, y, d, q) => { const k = levelOf(y), L = LV[k]; q[0] = s + sMax; q[1] = sMax - s; q[2] = d - h0; q[3] = h1 - d; q[4] = side * s < XE[k] ? y - L.y : 9; q[5] = L.c - y; if (PX[k] != null) { const x = side * s - PX[k]; if (x < 0) { if (side > 0) q[1] = -x - sHalf; else q[0] = -x - sHalf; } else if (side > 0) q[0] = x - sHalf; else q[1] = x - sHalf; } };
  { const all = patchesOf([...H.floors.flatMap(q => q.hallWins), ...spill]), sO = lightFn(all.filter(p => !behind(p[0], p[1])), hallLamps, hallD), sI = PX.some(p => p != null) ? lightFn(all.filter(p => behind(p[0], p[1])), flatLamps, hallD) : null;
    A.shade = !sI ? sO : (v, nx, ny, nz) => (behind((v[0] - ox) * rx + (v[2] - oz) * rz, v[1]) ? sI : sO)(v, nx, ny, nz); }
  for (let k = 0; k <= nF; k++) {
    const FL = G[k], nx = G[k + 1] ?? null, y = FL.y, at = FL.attic, cl = at ? 0 : FL.ceil, full_ = y + (FL.h || 0), st = ST.st[k] ?? null;
    // floors: the landing (and the ground), round the hole
    const fm = k ? 'i_boards' : H.H & 4 ? 'i_terra' : H.H & 8 ? 'i_flags' : 'i_damier', fc = k ? H.boards : WH, XL = at ? Math.max(-sMax, -(hw - 1.2 / H.roof.tan)) : -sMax;
    if (!k && H.cellar) { const q = H.cellar.well; flat(fm, -sMax, sMax, h0, q.d0, y, fc, true); flat(fm, -sMax, q.s0, q.d0, h1, y, fc, true); flat(fm, q.s1, sMax, q.d0, h1, y, fc, true); }      // round the cellar stair (cellar-build.mjs)
    else if (!k) flat(fm, -sMax, sMax, h0, h1, y, fc, true);
    else if (ST.type === 'straight') { const o = FL.hole; flat(fm, side * XL, side * sMax, h0, ST.d0, y, fc, true); flat(fm, side * XL, side * o.x0, ST.d0, h1, y, fc, true); flat(fm, side * o.x1, side * sMax, ST.d0, h1, y, fc, true);
      boxX('i_plain', o.x0, o.x1, y - SLAB, y, ST.d0 - 0.001, ST.d0, TRIM, 'k'); boxX('i_plain', o.x0 - 0.001, o.x0, y - SLAB, y, ST.d0, h1, TRIM, side > 0 ? 'r' : 'l'); }
    else { const o = FL.hole; flat(fm, side * XL, side * o.hA, h0, dm, y, fc, true); flat(fm, side * XL, side * o.hB, dm, h1, y, fc, true); boxX('i_plain', o.hA - 0.001, o.hA, y - SLAB, y, h0, dm, TRIM, side > 0 ? 'r' : 'l'); boxX('i_plain', o.hB - 0.001, o.hB, y - SLAB, y - 0.02, dm, h1, TRIM, side > 0 ? 'r' : 'l');
      if (Math.abs(o.hA - o.hB) > 0.01) boxX('i_plain', Math.min(o.hA, o.hB), Math.max(o.hA, o.hB), y - SLAB, y, dm - 0.001, dm + 0.001, TRIM, o.hA > o.hB ? 'k' : 'f'); }
    // ceilings: the underside of the next floor, or the slope of the roof
    if (nx) { const o = nx.hole; if (ST.type === 'straight') { flat('i_wall', -side * sMax, side * sMax, h0, ST.d0, cl, CEILC, false); flat('i_wall', -side * sMax, side * o.x0, ST.d0, h1, cl, CEILC, false); flat('i_wall', side * o.x1, side * sMax, ST.d0, h1, cl, CEILC, false); }
      else { flat('i_wall', -side * sMax, side * o.hA, h0, dm, cl, CEILC, false); flat('i_wall', -side * sMax, side * o.hB, dm, h1, cl, CEILC, false); } }
    else if (!at) flat('i_wall', -sMax, sMax, h0, h1, cl, CEILC, false);
    else slopes(h0, h1, side > 0 ? XL : -sMax, side > 0 ? sMax : -XL, 0.62);
    // walls: up to the ceiling over the landing, through the floor's thickness beside the well
    const well = z => s => !nx ? cl : side * s > (ST.type === 'straight' ? (z === 'B' ? nx.hole.x0 : 99) : z === 'F' ? nx.hole.hA : nx.hole.hB) ? full_ : cl, tp = z => at ? s => Math.max(y, roofAt(s)) : well(z), cutX = z => nx ? [ST.type === 'straight' ? (z === 'B' ? side * nx.hole.x0 : 99) : side * (z === 'F' ? nx.hole.hA : nx.hole.hB)] : [];
    const dF = k ? FL.rooms.filter(R => R.zone === 'F').map(R => R.doors[0]) : [{ u: gd.s, w: gd.w, h: gd.h }], dB = k ? FL.rooms.filter(R => R.zone === 'B').map(R => R.doors[0]) : [], H1 = L => L.map(o => ({ u0: o.u - o.w / 2, u1: o.u + o.w / 2, y0: y, y1: y + o.h, h: o.h }));
    const E = at ? hw - 0.25 / H.roof.tan : sMax, a0 = side > 0 ? XL : -Math.min(E, sMax), a1 = side > 0 ? Math.min(E, sMax) : -XL;
    const seg = (z, t, dd, holes) => { const cs = [a0, ...cutX(z).filter(c => c > a0 + 0.01 && c < a1 - 0.01), a1]; for (let i = 0; i + 1 < cs.length; i++) wall('i_wall', t, dd, cs[i], cs[i + 1], y, tp(z), holes, HALL); };
    seg('F', 'F', h0, H1(dF)); const hB = FL.hallWins.filter(w => w.wall === 'B'); seg('B', 'B', h1, [...H1(dB), ...hB]);
    const Ls = FL.hallWins.filter(w => w.wall === 'L'), Rs = FL.hallWins.filter(w => w.wall === 'R'), sideTop = g => at ? (g === side ? Math.max(y, roofAt(sMax)) : roofAt(XL)) : g === side && nx ? full_ : cl;
    wall('i_wall', 'L', at && side > 0 ? XL : -sMax, h0, h1, y, sideTop(-1), Ls, HALL); wall('i_wall', 'R', at && side < 0 ? -XL : sMax, h0, h1, y, sideTop(1), Rs, HALL);
    for (const w of FL.hallWins) windowIn(w, w.wall === 'B' ? h1 : w.wall === 'L' ? -sMax : sMax, y, cl, null, HALL);
    // skirtings on the landing, linings of the doors
    const sk = mul(TRIM, 0.95), xe = Math.min(xEnd(k), sMax), s0 = Math.min(side * XL, side * xe), s1 = Math.max(side * XL, side * xe);
    skirt('F', h0, s0, s1, y, H1(dF), sk); skirt('B', h1, s0, s1, y, [...H1(dB), ...hB.filter(w => w.bal)], sk); side > 0 ? skirt('L', at ? XL : -sMax, h0, h1, y, [], sk) : skirt('R', at ? -XL : sMax, h0, h1, y, [], sk);
    for (const o of H1(dF)) lining({ ...o, h: o.h }, h0 - PART, h0, y, TRIM); for (const o of H1(dB)) lining(o, h1, h1 + PART, y, TRIM);
    // a flat's own front door: the wall across the landing, its opening cased both sides (the leaf and the plate: flatdoors.mjs)
    if (FL.flat) { const q = FL.flat, o = { u0: q.d - q.w / 2, u1: q.d + q.w / 2, y0: y, y1: y + q.h, h: q.h }, xi = q.px - sHalf, xo = q.px + sHalf, ti = side > 0 ? 'R' : 'L', tO = side > 0 ? 'L' : 'R', sa = Math.min(side * xi, side * xo), sb = Math.max(side * xi, side * xo);
      for (const [t, at2] of [[ti, side * xi], [tO, side * xo]]) { wall('i_wall', t, at2, h0, h1, y, cl, [o], HALL); skirt(t, at2, h0, h1, y, [o], sk); archi(t, at2, o, y, TRIM); }
      box('i_plain', sa - 0.006, sb + 0.006, y, y + o.h, o.u0 - 0.001, o.u0, TRIM, 'k'); box('i_plain', sa - 0.006, sb + 0.006, y, y + o.h, o.u1, o.u1 + 0.001, TRIM, 'f'); box('i_plain', sa - 0.006, sb + 0.006, y + o.h, y + o.h + 0.001, o.u0, o.u1, TRIM, 'b'); box('i_oak', sa - 0.01, sb + 0.01, y, y + 0.012, o.u0, o.u1, DARK, 'tlr');
      colX(xi, xo, y, y + FL.h, h0, o.u0); colX(xi, xo, y, y + FL.h, o.u1, h1); colX(xi, xo, y + o.h, y + FL.h, o.u0, o.u1); }
    // partitions' colliders
    if (k) { const top = at ? y + 2.6 : y + FL.h; partCols(h0 - PART, h0, y, top, H1(dF)); if (H.back) partCols(h1, at && TR ? TR.dc : h1 + PART, y, top, [...H1(dB), ...hB.filter(w => w.bal).map(w => ({ u0: w.u0, u1: w.u1, h: w.y1 - y }))]); }
    yield;
    if (st) { ST.type === 'straight' ? straight(k, st) : turned(k, st); yield; }
    if (k === nF) guard(k);
    lampAt(side * lampX[k], lampY[k], lampD, at ? roofAt(lampX[k]) : cl, k ? 'globe' : 'shade'); if (FL.flat) lampAt(side * (-sMax + PX[k]) / 2, lampY[k], (h0 + h1) / 2, cl, 'shade');
    dressHall(k, FL, FL.flat ? FL.flat.px - sHalf : !k && H.cellar && H.cellar.kind !== 'straight' ? Math.min(xe, H.cellar.x0) : xe);
    yield;
  }

  // ------------------------------------------------ flights
  // treads from x0 going sg along x, tops from y1 up by r; on d0..d1. The line of the nosings is y = y1 + (x - x0) * sg / GO * r
  function treads(x0, sg, m, r, y1, d0, d1) {
    for (let i = 0; i < m; i++) { const a = x0 + sg * i * GO, b = a + sg * GO, y = y1 + i * r, n = a - sg * 0.025;
      boxX('i_oak', Math.min(n, b), Math.max(n, b), y - 0.035, y, d0, d1, OAK, 'tb' + (sg * side > 0 ? 'l' : 'r')); boxX('i_plain', a - 0.001, a + 0.001, y - r, y - 0.035, d0, d1, mul(TRIM, 0.93), sg * side > 0 ? 'l' : 'r');
      if (H.carpet) { const e = Math.min(0.17, (d1 - d0) * 0.2), cc = C(H.carpet); boxX('i_plain', Math.min(n, b), Math.max(n, b), y, y + 0.006, d0 + e, d1 - e, cc, 't'); boxX('i_plain', Math.min(n, n - sg * 0.004), Math.max(n, n - sg * 0.004), y - r + 0.006, y + 0.006, d0 + e, d1 - e, mul(cc, 0.85), sg * side > 0 ? 'l' : 'r'); boxX('i_plain', Math.min(a - sg * 0.012, a), Math.max(a - sg * 0.012, a), y - r + 0.01, y - r + 0.022, d0 + e - 0.03, d1 - e + 0.03, BRASS, 't' + (sg * side > 0 ? 'l' : 'r')); }
      colX(Math.min(a, b), Math.max(a, b), y - 0.26, y, d0, d1); } }
  function lineAt(x0, sg, r, y1) { return x => y1 + (x - x0) * sg / GO * r; }
  // string, balusters, handrail on the open side of a flight; hiB = nothing above this line (a flight over it)
  function rails(x0, sg, m, r, y1, dA, dB, hiB = null, soff = null) {
    const L = lineAt(x0, sg, r, y1), xb = x0 + sg * m * GO, dc = (dA + dB) / 2; let xr = xb;
    prism('i_plain', [[x0, L(x0) - r - 0.12], [xb, L(xb) - r - 0.12], [xb, L(xb) + 0.05], [x0, L(x0) + 0.05]], dA, dB, TRIM);
    if (hiB) { while (Math.abs(xr - x0) > 0.05 && L(xr) + 0.98 > hiB(xr)) xr -= sg * 0.02; }
    prism('i_oak', [[x0, L(x0) + 0.9], [xr, L(xr) + 0.9], [xr, L(xr) + 0.95], [x0, L(x0) + 0.95]], dc - 0.032, dc + 0.032, mul(OAK, 0.85));
    for (let i = 0; i < m * 2; i++) { const x = x0 + sg * (i + 0.5) * GO / 2, t = Math.min(L(x) + 0.9, hiB ? hiB(x) : 99); if (t - L(x) - 0.05 < 0.05) continue; boxX('i_plain', x - 0.013, x + 0.013, L(x) + 0.045, t, dc - 0.013, dc + 0.013, TRIM, 'lrfk'); }
    for (let i = 0; i < m; i++) { const a = x0 + sg * i * GO, b = a + sg * GO, y = y1 + i * r; colX(Math.min(a, b), Math.max(a, b), y - 0.3, y + 0.95, dA, dB); }
  }
  function newel(x, y0, y1, d) { boxX('i_oak', x - 0.045, x + 0.045, y0, y1, d - 0.045, d + 0.045, mul(OAK, 0.85), 'lrfkb'); boxX('i_oak', x - 0.06, x + 0.06, y1, y1 + 0.03, d - 0.06, d + 0.06, mul(OAK, 0.95)); boxX('i_oak', x - 0.035, x + 0.035, y1 + 0.03, y1 + 0.08, d - 0.035, d + 0.035, OAK, 'tlrfk'); colX(x - 0.045, x + 0.045, y0, y1 + 0.08, d - 0.045, d + 0.045); }
  function soffit(x0, sg, m, r, y1, d0, d1) { const L = lineAt(x0, sg, r, y1), n = Math.max(1, Math.ceil(m / 3)); if (full) for (let i = 0; i < n; i++) { const a = x0 + sg * m * GO * i / n, b = x0 + sg * m * GO * (i + 1) / n; quad('i_wall', [side * a, L(a) - r - 0.1, d0], [side * b, L(b) - r - 0.1, d0], [side * b, L(b) - r - 0.1, d1], [side * a, L(a) - r - 0.1, d1], mul(CEILC, 0.96), dir(side * sg * 0.6, -1, 0)); } }
  // a panelled front closing off what is under a flight, with a cupboard door in it (faces -x)
  function cupFront(x, y, top, d0, d1) { if (full) { const P0 = [side * x, y, d0], N = dir(-side, 0, 0); quad('i_oak', P0, [side * x, top, d0], [side * x, top, d1], [side * x, y, d1], mul(TRIM, 0.95), N); const w = d1 - d0, a = d0 + 0.12, b = Math.min(d1 - 0.1, a + 0.72), h = Math.min(1.85, top - y - 0.12), f = side > 0 ? 'l' : 'r';
      const o = (e0, e1, u0, u1, v0, v1, c) => boxX('i_plain', x - e1, x - e0, y + v0, y + v1, u0, u1, c, f + 'tbfk'); o(0, 0.02, a - 0.07, a, 0, h + 0.07, TRIM); o(0, 0.02, b, b + 0.07, 0, h + 0.07, TRIM); o(0, 0.02, a, b, h, h + 0.07, TRIM); o(0.002, 0.012, a, b, 0.02, h, mul(TRIM, 0.9)); for (const [q, e] of [[0.12, 0.8], [0.92, h - 0.1]]) if (e - q > 0.15) o(0.012, 0.022, a + 0.1, b - 0.1, q, e, mul(TRIM, 0.97)); o(0.012, 0.045, b - 0.09, b - 0.05, 0.98, 1.02, BRASS); }
    colX(x, x + 0.06, y, top, d0, d1); }
  function turned(k, q) {
    const y = q.y0, r = q.r, w = ST.w, g = ST.gap / 2, dA1 = dm - g, dB0 = dm + g, yF = q.y1, dog = ST.type === 'dog', mA = dog ? q.nA - 1 : q.a, xA = q.eA, xT = dog ? q.xh : q.xw, mB = dog ? q.nB - 1 : q.b, yh = dog ? y + q.nA * r : y + (q.a + 6) * r, y1B = yh + r;   // y1B: the first tread of the second flight
    const LB = lineAt(xT, -1, r, y1B), under = x => LB(x) - r - 0.12;
    treads(xA, 1, mA, r, y + r, h0, dA1); treads(xT, -1, mB, r, y1B, dB0, h1);
    boxX('i_plain', q.eB - 0.001, q.eB + 0.001, yF - r, yF - 0.035, dB0, h1, mul(TRIM, 0.93), side > 0 ? 'r' : 'l'); boxX('i_oak', q.eB - 0.02, q.eB + 0.025, yF - 0.035, yF + 0.002, dm, h1, OAK, 't' + (side > 0 ? 'r' : 'l') + 'b');
    soffit(xT, -1, mB, r, y1B, dB0, h1); if (k) soffit(xA, 1, mA, r, y + r, h0, dA1);
    if (dog) {                                                        // the half landing
      flat('i_boards', side * xT, side * sMax, h0, h1, yh, H.boards, true, 0.5); boxX('i_oak', xT - 0.025, xT, yh - 0.035, yh, h0, dA1, OAK, 'tb' + (side > 0 ? 'l' : 'r')); boxX('i_plain', xT - 0.001, xT + 0.001, yh - r, yh - 0.035, h0, dA1, mul(TRIM, 0.93), side > 0 ? 'l' : 'r');
      flat('i_wall', side * xT, side * sMax, h0, h1, yh - 0.22, CEILC, false); boxX('i_plain', xT - 0.001, xT + 0.001, yh - 0.22, yh, dA1, h1, TRIM, side > 0 ? 'l' : 'r'); colX(xT, sMax, yh - 0.22, yh, h0, h1);
    } else {                                                          // six winders round the newel
      const R1 = sMax - xT, hd = [h0, h1], ray = a => { const c = Math.cos(a), s = Math.sin(a), t = Math.min(c > 1e-6 ? R1 / c : 99, s > 1e-6 ? (h1 - dm) / s : s < -1e-6 ? (h0 - dm) / s : 99); return [xT + c * t, dm + s * t]; };
      for (let i = 0; i < 6; i++) { const a0 = -Math.PI / 2 + i * Math.PI / 6, a1 = a0 + Math.PI / 6, yy = y + (q.a + 1 + i) * r, p0 = ray(a0), p1 = ray(a1), corner = i === 1 ? [sMax, h0] : i === 4 ? [sMax, h1] : null, poly = [[xT, dm], p0, ...(corner && Math.hypot(corner[0] - p0[0], corner[1] - p0[1]) > 0.02 && Math.hypot(corner[0] - p1[0], corner[1] - p1[1]) > 0.02 ? [corner] : []), p1];
        const n0 = [Math.sin(a0) * 0.02, -Math.cos(a0) * 0.02], P3 = (p, h) => W(side * p[0], h, p[1]);
        if (full) { for (let j = 1; j + 1 < poly.length; j++) { A.tri('i_oak', P3(poly[0], yy), P3(poly[j], yy), P3(poly[j + 1], yy), OAK, [0, 1, 0]); }
          // underneath one plastered slope winding up with the treads, and along the walls the same string as beside the flights
          const outer = poly.slice(1), T0 = q => (Math.atan2(q[1] - dm, q[0] - xT) - a0) / (a1 - a0), low = q => yy - r - 0.1 + r * T0(q), top = q => yy + 0.09 + r * T0(q); for (let j = 0; j + 1 < outer.length; j++) { const p = outer[j], q = outer[j + 1], c0 = [xT, dm]; for (let u2 = 0; u2 < 3; u2++) { const f = v => [p[0] + (q[0] - p[0]) * v / 3, p[1] + (q[1] - p[1]) * v / 3], a = f(u2), b = f(u2 + 1), ang = Math.atan2(b[1] - dm, b[0] - xT), hA = P3(c0, low(a)); A.tri('i_wall', hA, P3(a, low(a)), P3(b, low(b)), mul(CEILC, 0.96), [0, -1, 0]); A.tri('i_wall', hA, P3(b, low(b)), P3(c0, low(b)), mul(CEILC, 0.96), dir(side * -Math.sin(ang), 0, Math.cos(ang))); }
            const e = Math.abs(p[1] - q[1]) < 1e-6 ? [0, p[1] < dm ? 1 : -1] : [-1, 0], O = v => [v[0] + e[0] * 0.02, v[1] + e[1] * 0.02], N3 = dir(side * e[0], 0, e[1]); A.quad('i_plain', P3(O(p), low(p)), P3(O(p), top(p)), P3(O(q), top(q)), P3(O(q), low(q)), TRIM, N3); A.quad('i_plain', P3(p, top(p)), P3(O(p), top(p)), P3(O(q), top(q)), P3(q, top(q)), TRIM, [0, 1, 0]); }
          const fN = dir(side * Math.sin(a0), 0, -Math.cos(a0)), e0 = [xT + n0[0], dm + n0[1]], e1 = [p0[0] + n0[0], p0[1] + n0[1]]; A.quad('i_plain', P3([xT, dm], yy - r - 0.08), P3([xT, dm], yy - 0.035), P3(p0, yy - 0.035), P3(p0, yy - r - 0.08), mul(TRIM, 0.93), fN); A.quad('i_oak', P3(e0, yy - 0.035), P3(e0, yy), P3(e1, yy), P3(e1, yy - 0.035), OAK, fN); A.quad('i_oak', P3(e0, yy), P3([xT, dm], yy), P3(p0, yy), P3(e1, yy), OAK, [0, 1, 0]); }
        const vs = []; for (const h of [yy - 0.3, yy]) for (const p of poly) vs.push(...P3(p, h)); cols.push({ t: 'hull', v: vs, c: P3(poly[0], yy), tag }); }
    }
    // the rail: the lower flight's dies into the string of the upper one
    rails(xA, 1, mA, r, y + r, dm - 0.04, dm, under); rails(xT, -1, mB, r, y1B, dm, dm + 0.04);
    newel(xT, (k ? y + mA * r - 0.3 : y), yh + (dog ? 1.02 : 1.0), dm); newel(xA - 0.02, y - (k ? 0.26 : 0), y + 1.02, dm); if (Math.abs(q.eB - (ST.st[k + 1]?.eA ?? q.eB)) > 0.06 || !ST.st[k + 1]) newel(q.eB - 0.02, yF - 0.26, yF + 1.02, dm);
    const Lw = lineAt(xA, 1, r, y + r); prism('i_plain', [[xA, Lw(xA) - r], [xT, Lw(xT) - r], [xT, Lw(xT) + 0.09], [xA, Lw(xA) + 0.09]], h0, h0 + 0.02, TRIM, 'ke'); prism('i_plain', [[xT, LB(xT) - r], [q.eB, LB(q.eB) - r], [q.eB, LB(q.eB) + 0.09], [xT, LB(xT) + 0.09]], h1 - 0.02, h1, TRIM, 'fe');
    if (!k) {                                                         // the ground floor: the lower flight closed in under its string, a cupboard under the upper one
      prism('i_oak', [[xA, y], [xT, y], [xT, Lw(xT) - r - 0.1], [xA, Lw(xA) - r + 0.02]], dm - 0.03, dm, mul(TRIM, 0.92), 'k'); for (let i = 0; i < mA; i++) colX(xA + i * GO, xA + (i + 1) * GO, y, y + (i + 1) * r, dm - 0.04, dm);
      if (!H.cellar) { let xc = q.eB + 0.1; while (xc < xT - 0.4 && under(xc + 0.05) - y > 2.12) xc += 0.05; const top = under(xc); cupFront(xc, y, Math.min(top, y + G[0].h), dm - 0.02, h1); }
    }
  }
  function straight(k, q) {
    const y = q.y0, r = q.r, d0 = ST.d0, d1 = ST.d1, x0 = q.eA, m = q.n - 1, xE = q.eB, yF = q.y1, L = lineAt(x0, 1, r, y + r);
    treads(x0, 1, m, r, y + r, d0 + 0.04, d1); if (k || H.cellar) soffit(x0, 1, m, r, y + r, d0, d1);
    boxX('i_plain', xE - 0.001, xE + 0.001, yF - r, yF - 0.035, d0, d1, mul(TRIM, 0.93), side > 0 ? 'l' : 'r'); boxX('i_oak', xE - 0.025, xE + 0.02, yF - 0.035, yF + 0.002, d0, d1, OAK, 't' + (side > 0 ? 'l' : 'r') + 'b');
    // the open side: string, balusters, rail; above the floor's edge the well's own guard takes over
    const o = G[k + 1].hole, cut = x => x > o.x0 ? 99 : yF - SLAB; rails(x0, 1, m, r, y + r, d0, d0 + 0.04, cut); newel(x0 - 0.02, y, y + 1.02, d0 + 0.02);
    prism('i_plain', [[x0, L(x0) - r], [xE, L(xE) - r], [xE, L(xE) + 0.09], [x0, L(x0) + 0.09]], d1 - 0.02, d1, TRIM, 'fe');
    const pan = (a, b) => { const P0 = [[a, y], [b, y], [b, L(b) - r - 0.1], [a, Math.max(y, L(a) - r - 0.1)]]; prism('i_oak', P0, d0, d0 + 0.03, mul(TRIM, 0.92), 'f'); };
    for (let i = 0; i < m; i++) { pan(x0 + i * GO, x0 + (i + 1) * GO); if (!k || i < 40) colX(x0 + i * GO, x0 + (i + 1) * GO, y, y + (i + 1) * r, d0, d0 + 0.05); }   // closed under the string, all the way down to the floor
    if (!k) { const xa = xE - 0.95, xb = xE - 0.2, h = Math.min(1.8, L(xa) - r - 0.25 - y), f = 'ftblr'; if (h > 1.2 && !H.cellar) { boxX('i_plain', xa - 0.06, xb + 0.06, y, y + h + 0.06, d0 - 0.018, d0, TRIM, f); boxX('i_plain', xa, xb, y + 0.02, y + h, d0 - 0.028, d0 - 0.018, mul(TRIM, 0.92), f); boxX('i_plain', xa + 0.1, xb - 0.1, y + 0.12, y + h * 0.45, d0 - 0.036, d0 - 0.028, mul(TRIM, 0.98), f); boxX('i_plain', xa + 0.1, xb - 0.1, y + h * 0.52, y + h - 0.1, d0 - 0.036, d0 - 0.028, mul(TRIM, 0.98), f); boxX('i_plain', xa + 0.05, xa + 0.09, y + h * 0.48, y + h * 0.48 + 0.04, d0 - 0.06, d0 - 0.028, BRASS, f); }
      if (!H.cellar) { boxX('i_oak', xE - 0.001, xE + 0.001, y, yF - SLAB, d0, d1, mul(TRIM, 0.92), side > 0 ? 'r' : 'l'); colX(xE - 0.05, xE, y, yF - SLAB, d0, d1); } }
    else { boxX('i_oak', xE - 0.001, xE + 0.001, y, yF, d0, d1, mul(TRIM, 0.92), side > 0 ? 'r' : 'l'); colX(xE - 0.05, xE, y, yF - 0.3, d0, d1); }
    // the guard round the well upstairs, along the gallery (and across its end when no flight goes on from there)
    if (!ST.st[k + 1]) { fence([o.x0, d0 - 0.02], [xE - 0.02, d0 - 0.02], yF); fence([o.x0 - 0.02, d0 - 0.02], [o.x0 - 0.02, d1], yF, false); }
  }
  // a level guard rail between two points (x, d) on the floor at y
  function fence(a, b, y, post = true) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), al = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]), x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), d0 = Math.min(a[1], b[1]), d1 = Math.max(a[1], b[1]); if (L < 0.1) return;
    const bx = (m, e, h0_, h1_, c) => al ? boxX(m, x0, x1, y + h0_, y + h1_, d0 - e, d0 + e, c) : boxX(m, x0 - e, x0 + e, y + h0_, y + h1_, d0, d1, c); bx('i_oak', 0.032, 0.95, 1.0, mul(OAK, 0.85)); bx('i_plain', 0.02, 0.0, 0.06, TRIM);
    const n = Math.max(1, Math.round(L / 0.115)); for (let i = 1; i < n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, d = a[1] + (b[1] - a[1]) * i / n; boxX('i_plain', x - 0.013, x + 0.013, y + 0.06, y + 0.95, d - 0.013, d + 0.013, TRIM, 'lrfk'); }
    if (post) newel(a[0], y - 0.1, y + 1.05, a[1]); if (Math.abs(b[1] - h0) > 0.1 && Math.abs(b[1] - h1) > 0.1) newel(b[0], y - 0.1, y + 1.05, b[1]);
    al ? colX(x0, x1, y, y + 1.0, d0 - 0.03, d0 + 0.03) : colX(x0 - 0.03, x0 + 0.03, y, y + 1.0, d0, d1); }
  function guard(k) { const o = G[k].hole, y = G[k].y; if (ST.type === 'straight') return; fence([o.hA - 0.03, dm - 0.05], [o.hA - 0.03, h0], y, false); }

  // ------------------------------------------------ the roof's inside: boarded slopes, rafters, ridge, collars
  function slopes(d0, d1, sa, sb, gapR) { if (!full) return; const tn = H.roof.tan;
    for (const g of [-1, 1]) { const a = g < 0 ? Math.max(-hw, sa) : 0, b = g < 0 ? 0 : Math.min(hw, sb), n = Math.max(1, Math.ceil((b - a) / 0.5)), m = Math.max(1, Math.ceil((d1 - d0) / 0.7)), N = dir(-g * tn, -1, 0); if (b - a < 0.02) continue;
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = a + (b - a) * i / n, q = a + (b - a) * (i + 1) / n, e = d0 + (d1 - d0) * j / m, f = d0 + (d1 - d0) * (j + 1) / m; const K = H.sky, h = K && K.g === g && d0 < K.dm && d1 > K.dm ? [Math.min(g * K.a0, g * K.a1), Math.max(g * K.a0, g * K.a1), K.d0, K.d1] : null;
        for (const [a1, b1, c1, e1] of !h || q <= h[0] || p >= h[1] || f <= h[2] || e >= h[3] ? [[p, q, e, f]] : [[p, q, e, h[2]], [p, q, h[3], f], [p, h[0], Math.max(e, h[2]), Math.min(f, h[3])], [h[1], q, Math.max(e, h[2]), Math.min(f, h[3])]]) if (b1 - a1 > 0.003 && e1 - c1 > 0.003) quad('i_wall', [a1, roofAt(a1), c1], [b1, roofAt(b1), c1], [b1, roofAt(b1), e1], [a1, roofAt(a1), e1], C('#e9e2d2'), N); }      // (round the skylight you can stand up through)
      const nr = Math.max(1, Math.round((d1 - d0) / gapR)); for (let i = 0; i <= nr; i++) { const d = Math.max(d0 + 0.04, Math.min(d1 - 0.04, d0 + (d1 - d0) * i / nr)), P0 = [[a, roofAt(a)], [b, roofAt(b)], [b, roofAt(b) - 0.13], [a, roofAt(a) - 0.13]].map(v => [side * v[0], v[1]]); prism('i_oak', P0, d - 0.04, d + 0.04, DARK, 'fke'); } }
    if (sa < 0 && sb > 0) box('i_oak', -0.07, 0.07, roofAt(0) - 0.3, roofAt(0) - 0.05, d0, d1, DARK, 'blr'); }

  // the step stool under the skylight: two treads on splayed sides
  function stool(K) { const g = K.g, s = g * K.sc, y = K.y, c = mul(OAK, 0.9), a = Math.min(s + 0.26, s - 0.26), b = a + 0.52; for (const d of [K.dm - 0.25, K.dm + 0.225]) { box('i_oak', a, b, y, y + 0.525, d, d + 0.025, c); box('i_oak', g < 0 ? b : a - 0.24, g < 0 ? b + 0.24 : a, y, y + 0.255, d, d + 0.025, c); }
    box('i_oak', a - 0.01, b + 0.01, y + 0.525, y + 0.55, K.dm - 0.27, K.dm + 0.27, mul(OAK, 1.05)); const t0 = g < 0 ? b : a - 0.27, t1 = g < 0 ? b + 0.27 : a; box('i_oak', t0, t1, y + 0.255, y + 0.28, K.dm - 0.27, K.dm + 0.27, mul(OAK, 1.05)); box('i_oak', g < 0 ? b - 0.02 : a, g < 0 ? b : a + 0.02, y + 0.28, y + 0.525, K.dm - 0.225, K.dm + 0.225, mul(OAK, 0.8)); colB(a, b, y, y + 0.55, K.dm - 0.27, K.dm + 0.27); colB(t0, t1, y, y + 0.28, K.dm - 0.27, K.dm + 0.27); }

  // ------------------------------------------------ a window from inside: the reveal, the board, the kit's own frame, the drapes
  function windowIn(w, at, yF, yC, R, wc) {
    const t = w.wall, g = Math.abs(at - glass(w)), P4 = (u, y, o) => on(t, at, u, y, -o), Q = (a, b, c, d, col, n) => quad('i_wall', a, b, c, d, col, n), al = t === 'F' || t === 'B', N = s => al ? dir(s, 0, 0) : dir(0, 0, s);
    if (full) { Q(P4(w.u0, w.y0, 0), P4(w.u0, w.y1, 0), P4(w.u0, w.y1, g), P4(w.u0, w.y0, g), wc, N(1)); Q(P4(w.u1, w.y0, 0), P4(w.u1, w.y1, 0), P4(w.u1, w.y1, g), P4(w.u1, w.y0, g), wc, N(-1)); Q(P4(w.u0, w.y1, 0), P4(w.u1, w.y1, 0), P4(w.u1, w.y1, g), P4(w.u0, w.y1, g), wc, [0, -1, 0]); if (!w.bal) {
      const [cx, cy, cw, ch] = w.cell, a = W(...P4(w.u0, w.y0, g - 0.004)), b = W(...P4(w.u0, w.y1, g - 0.004)), c = W(...P4(w.u1, w.y1, g - 0.004)), d = W(...P4(w.u1, w.y0, g - 0.004)), v0 = 1 - cy - ch, v1 = 1 - cy; A.triUV('kit', a, b, c, [cx, v0], [cx, v1], [cx + cw, v1], TRIM, NRM[t]); A.triUV('kit', a, c, d, [cx, v0], [cx + cw, v1], [cx + cw, v0], TRIM, NRM[t]); } }
    if (w.y0 - yF > 0.15) onb('i_oak', t, at, w.u0 - 0.05, w.u1 + 0.05, w.y0 - 0.03, w.y0, -g + 0.01, 0.05, OAK, al ? 'tbfklr' : 'tblrfk'); else if (full) quad('i_oak', P4(w.u0, w.y0, 0), P4(w.u1, w.y0, 0), P4(w.u1, w.y0, g), P4(w.u0, w.y0, g), OAK, [0, 1, 0]);
    if (!R?.curtain || !full) return;
    const lim = al ? [R.s0, R.s1] : [R.d0, R.d1], CU = C(R.curtain), yr = Math.min(yC - 0.08, w.y1 + 0.16), zc = 0.07, o0 = Math.max(lim[0] + 0.03, w.u0 - 0.4), o1 = Math.min(lim[1] - 0.03, w.u1 + 0.4);
    if (R.kind === 'bath' || R.net && !w.bal) { const y1 = R.kind === 'bath' ? w.y0 + (w.y1 - w.y0) * 0.62 : w.y1 - 0.02, nf = 14; onb('i_plain', t, at, w.u0, w.u1, y1 - 0.008, y1 + 0.008, -0.03, -0.014, BRASS);   // a net curtain on a wire inside the reveal
      for (let k = 0; k < nf; k++) { if (R.kind !== 'bath' && k >= 5 && k < 9) continue; const a = w.u0 + (w.u1 - w.u0) * k / nf, b = w.u0 + (w.u1 - w.u0) * (k + 1) / nf, za = 0.02 + (k % 2 ? 0.02 : 0), zb = 0.02 + (k % 2 ? 0 : 0.02), c = mul([1, 0.98, 0.94], k % 2 ? 0.86 : 1); for (const o of [1, 0.5]) quad('i_plain', P4(a, w.y0 + 0.02, za), P4(a, y1, za), P4(b, y1, zb), P4(b, w.y0 + 0.02, zb), mul(c, o), o < 1 ? NRM[t].map(v => -v) : NRM[t]); }      // (from the street a net is as dim as the room behind it)
      if (R.kind === 'bath') return; }
    onb('i_plain', t, at, o0, o1, yr - 0.011, yr + 0.011, zc - 0.011, zc + 0.011, BRASS); for (const x of [o0 - 0.012, o1 - 0.012]) onb('i_plain', t, at, x, x + 0.024, yr - 0.024, yr + 0.024, zc - 0.024, zc + 0.024, BRASS);
    const yb = w.y0 - yF > 0.6 && R.kind !== 'parents' ? w.y0 - 0.12 : yF + 0.02, blocked = R.fit.some(f => f.k === 'radiator') && yb < w.y0 - 0.2 ? w.y0 - 0.12 : yb;
    for (const sg of [-1, 1]) { const lap = w.bal ? -0.03 : 0.14, xa = sg < 0 ? o0 + 0.03 : w.u1 - lap, xb = sg < 0 ? w.u0 + lap : o1 - 0.03, nf = 6, tie = yF + 1.0;
      for (let k = 0; k < nf; k++) { const u0 = xa + (xb - xa) * k / nf, u1 = xa + (xb - xa) * (k + 1) / nf, z0 = zc + (k % 2 ? 0.035 : -0.005), z1 = zc + (k % 2 ? -0.005 : 0.035), sh = k % 2 ? 0.86 : 1, p = (u, y, z) => on(t, at, u, y, z);
        quad('i_plain', p(u0, blocked, z0), p(u0, yr - 0.015, z0), p(u1, yr - 0.015, z1), p(u1, blocked, z1), mul(CU, sh), NRM[t]); quad('i_plain', p(u0, blocked, z0), p(u0, yr - 0.015, z0), p(u1, yr - 0.015, z1), p(u1, blocked, z1), mul(CU, sh * 0.75), NRM[t].map(v => -v)); }
      onb('i_plain', t, at, xa + 0.01, xb - 0.01, blocked, blocked + 0.035, zc - 0.008, zc + 0.045, mul(CU, 0.8), 'tbfklr'); }
  }
  // a ceiling lamp (its own light is drawn emissive, lit when the lamp is on)
  function lampAt(s, y, d, yc, kind) { if (!full) return; const sh = A.shade, I = { id: 'lamp', type: 'up', wall: 0, lamps: [[s, d]], lampDrop: yc - y, lampKind: kind, fit: [], doors: [] }; buildInterior(A, cols, { ...I, room: { s0: s - 1, s1: s + 1, d0: d - 1, d1: d + 1 }, shade: sh, seed: 1, kinds: KINDS }, { F, p: H.p, h: { s0: 0, s1: 1, y0: 0, y1: 1 }, floor: yc - 2.6, ceil: yc, spans: [], wins: [] }, { hexRGB, colBox }); A.shade = sh; }
  function colBox(list, x, z, ux, uz, a, b, y0, y1) { cols.push({ t: 'box', c: [x, (y0 + y1) / 2, z], h: [a, (y1 - y0) / 2, b], yaw: Math.atan2(-uz, ux), tag }); }
  function put(items, R, y, yc, sh, seed) { const q = buildInterior(A, cols, { id: H.id + (R.id ?? ''), type: 'up', wall: 0, oak: H.oak, ...(R.wallCol ? { wallCol: R.wallCol } : null), lamps: [], fit: items, doors: [], room: R, shade: sh, seed, kinds: KINDS }, { F, p: H.p, h: { s0: 0, s1: 1, y0: 0, y1: 1 }, floor: y, ceil: yc, spans: [], wins: [] }, { hexRGB, colBox }); if (R.serve) for (const s of q.seats) s.shop = R.serve; seats.push(...q.seats); A.shade = sh; }
  // what stands on the landings and in the hall: coats and boots below, a picture or two, a plant, a chest, where there is room
  function dressHall(k, FL, xe) {
    const y = FL.y, len = xe + sMax, items = [], sh = A.shade, end = -side * sMax, fc = side > 0 ? '+s' : '-s', u = q => ((Math.imul(H.H ^ (q * 7919 + k * 104729), 1597334677) >>> 8) % 1000) / 1000, yc = FL.attic ? roofAt(0) : FL.ceil, dl = k ? FL.rooms.map(R => ({ z: R.zone, x: side * R.doors[0].u })) : [{ z: 'F', x: side * gd.s }];
    const tone = q => [0, 1, 2].map(k2 => 0.8 + u(q + k2) * 0.32); const clear = Math.min(...dl.map(o => o.x - 0.42 + sMax));                                              // how far the nearest door is from the end wall
    if (!FL.hallWins?.some(w => w.wall === (side > 0 ? 'L' : 'R')) && !FL.attic) { items.push({ k: 'frame', s: end + side * 0.02, d: (h0 + h1) / 2, y: 1.45, w: 0.5 + u(1) * 0.25, h: 0.48, face: fc, pic: ['canal', 'village', 'mountain', 'vines', 'harbour', 'portrait'][Math.floor(u(2) * 6)], tone: tone(13) });
      if (items[0].pic === 'portrait') { items[0].w = 0.48; items[0].h = 0.6; } const kind = H.ends?.[k]; if (kind) { const [w0, dp, h] = { commode: [1, 0.42, 0.85], lowbooks: [1, 0.3, 0.85], trunk: [0.95, 0.42, 0.5], bench: [1, 0.42, 0.45], weddingchest: [1.1, 0.42, 0.6], plantstand: [0.4, 0.4, 1.25], clock: [0.46, 0.3, 2.0], hatstand: [0.44, 0.44, 1.85], suitcases: [0.76, 0.44, 0.85], birdcage: [0.4, 0.4, 1.55] }[kind], w = Math.min(w0, h1 - h0 - 0.7), hi = h > 1; items[0].y = 1.62; if (hi) items.length = 0;       // (no picture behind a tall piece)
        items.push({ k: kind, s: end + side * (dp / 2 + 0.01), d: hi && kind !== 'clock' ? h0 + 0.3 : (h0 + h1) / 2, w, dp, h, face: fc, mirror: false, col: kind === 'clock' ? H.clockCol : ['#7a6a5a', '#6a3a2a', '#5a6a4a', '#5a5a6a'][Math.floor(u(4) * 4)] }); } }
    const free = [-sMax + 0.1, Math.min(xe, 9) - 0.15]; if (!k && !(ST.type === 'straight')) { const w = Math.min(1.1, free[1] - free[0]); if (w > 0.95 && !H.cellar && !H.several) items.push({ k: 'hallstand', form: H.hallForm ?? 0, s: side * (free[0] + w / 2), d: h1 - 0.16, w, dp: 0.3, h: 0.8, face: '-d' }); }
    if (k && !H.back && !FL.hallWins.length && !FL.attic && len > 1.5) items.push({ k: 'frame', s: side * (-sMax + len * 0.5), d: h1 - 0.02, y: 1.5, w: 0.5, h: 0.62, face: '-d', pic: ['portrait', 'still', 'portrait', 'kids', 'abstract'][Math.floor(u(8) * 5)], tone: tone(9) });
    if (k && !FL.attic) for (const [z, d, face] of [['F', h0 + 0.02, '+d'], ['B', h1 - 0.02, '-d']]) { if (z === 'B' && !H.back) continue;      // the long walls between the doors: a picture in the middle of a wide enough stretch
      const ds = dl.filter(o => o.z === z).map(o => o.x).sort((a, b) => a - b), c = [-sMax - 0.35, ...ds, Math.min(xe, sMax) + 0.35]; let b = [0.95, 0]; for (let i = 0; i + 1 < c.length; i++) { const w = c[i + 1] - c[i] - 1.1; if (w > b[0]) b = [w, (c[i] + c[i + 1]) / 2]; }
      if (!b[1]) continue; const q = z === 'F' ? 21 : 31, pic = ['vines', 'portrait', 'canal', 'mountain', 'still', 'harbour', 'print', 'village'][Math.floor(u(q) * 8)], up = pic === 'portrait'; items.push({ k: 'frame', s: side * b[1], d, y: 1.42, w: up ? 0.42 : Math.min(0.72, b[0] - 0.2), h: up ? 0.55 : 0.46, face, pic, tone: tone(q + 2), wood: ['#2a2220', '#a8843a', '#5a3a24', '#8a7a62'][Math.floor(u(q + 1) * 4)] }); }
    if (len > 1.5 && !FL.attic) items.push({ k: 'rug', s: side * (-sMax + len / 2 + 0.05), d: ST.type === 'straight' ? (h0 + ST.d0) / 2 : (h0 + h1) / 2, w: Math.min(1.7, len - 0.6), dp: Math.min(0.8, h1 - h0 - 0.9), face: '-d', col: ['#8a3a2e', '#3a4a6a', '#5a4a3a', '#4a5a4a'][Math.floor(u(5) * 4)], pat: Math.floor(u(6) * 4), c2: '#d8b878', c3: '#3a2a24' });
    put(items, { s0: -sMax, s1: sMax, d0: h0, d1: h1 }, y, yc, sh, 7 + k * 13 + H.H % 97);
  }

  // ================================================ the rooms
  for (const FL of H.floors) {
    for (const zone of H.back ? ['F', 'B'] : ['F']) { const rs = FL.rooms.filter(R => R.zone === zone); for (let i = 0; i + 1 < rs.length; i++) colB(rs[i].s1, rs[i + 1].s0, FL.y, FL.attic ? FL.y + 2.6 : FL.y + FL.h, zone === 'F' ? 0 : h1, zone === 'F' ? h0 : depth); }
    for (const R of FL.rooms) {
      const y = R.y, at = R.attic, yc = at ? Math.min(roofAt(0), y + 3.4) : R.ceil, sec = R.zone === 'F' ? ['Fb', 'Fs'] : ['Bb', 'Bs'], idx = rooms.length, WC = C(R.wallCol), o = R.doors[0], D = { u0: o.u - o.w / 2, u1: o.u + o.w / 2, y0: y, y1: y + o.h, h: o.h };
      rooms.push({ idx, get sched() { return R.sched; }, id: R.id, kind: R.kind, title: R.title, wins: R.wins, f: R.f, s: [R.s0, R.s1], d: [R.d0, R.d1], y, attic: at }); R.idx = idx; A.sec = sec[0]; A.room = idx;
      const lampYs = at ? Math.min(roofAt(R.lamps[0][0]) - 0.55, y + 2.35) : yc - Math.min(0.55, Math.max(0.24, yc - y - 2.12)), topS = s => at ? roofAt(s) : yc;
      const sh = A.shade = lightFn(patchesOf(R.wins), R.lamps.map(([s, d]) => [s, lampYs, d]), (s, yy, d, q) => { q[0] = yy - y; q[1] = (at ? roofAt(s) : yc) - yy; q[2] = s - R.s0; q[3] = R.s1 - s; q[4] = d - R.d0; q[5] = R.d1 - d; });
      flat(R.floor, R.s0, R.s1, R.d0, R.d1, y, R.floorTint, true, 0.6); if (at) { slopes(R.d0, R.d1, R.s0, R.s1, 0.8); const yCo = y + 2.32, sc = hw - (yCo - H.roof.e + 0.2) / H.roof.tan, nr = Math.max(1, Math.round((R.d1 - R.d0) / 0.8)); if (sc > 0.35) for (let i = 1; i < nr; i += 2) { const d = R.d0 + (R.d1 - R.d0) * i / nr; if (R.chim && d > R.chim[2] - 0.1 && d < R.chim[3] + 0.1) continue; box('i_oak', -sc, sc, yCo, yCo + 0.13, d - 0.04, d + 0.04, DARK, 'tbfk'); } } else flat('i_wall', R.s0, R.s1, R.d0, R.d1, yc, CEILC, false, 0.6); if (H.sky?.R === R) stool(H.sky);
      yield;
      for (const t of ['F', 'B', 'L', 'R']) { const atw = t === 'F' ? R.d0 : t === 'B' ? R.d1 : t === 'L' ? R.s0 : R.s1, [a, b] = t === 'F' || t === 'B' ? [R.s0, R.s1] : [R.d0, R.d1], holes = [...R.wins.filter(w => w.wall === t), ...(o.wall === t ? [D] : [])], tp = at ? (t === 'F' || t === 'B' ? topS : roofAt(R.s0)) : yc;
        if (R.tile) { wall('i_tile', t, atw, a, b, y, y + 1.25, holes, C(R.tile)); wall(R.wallMat, t, atw, a, b, y + 1.25, tp, holes.map(q => ({ ...q, y0: Math.max(q.y0, y + 1.25) })).filter(q => q.y1 > y + 1.25), WC); }
        else if (R.dado) { wall(R.dadoMat ?? 'u_lambris', t, atw, a, b, y, y + R.dado, holes, mul(TRIM, 0.95)); wall(R.wallMat, t, atw, a, b, y + R.dado, tp, holes.map(q => ({ ...q, y0: Math.max(q.y0, y + R.dado) })).filter(q => q.y1 > y + R.dado), WC); }
        else wall(R.wallMat, t, atw, a, b, y, tp, holes, WC);
        const cut = holes.filter(q => q.y0 < y + R.dado + 0.05 || q === D); skirt(t, atw, a, b, y, cut.map(q => ({ u0: q.u0 + (q === D ? 0 : 0.085), u1: q.u1 - (q === D ? 0 : 0.085) })), R.tile ? mul(C(R.tile), 0.8) : TRIM);
        const railY = R.tile ? 1.25 : R.dado; if (railY) { let p = a; for (const q of holes.filter(q => q.y0 < y + railY && q.y1 > y + railY).sort((m, n) => m.u0 - n.u0)) { onb('i_plain', t, atw, p, q.u0 - (q === D ? 0.08 : 0), y + railY - 0.02, y + railY + 0.025, 0, 0.025, TRIM); p = q.u1 + (q === D ? 0.08 : 0); } onb('i_plain', t, atw, p, b, y + railY - 0.02, y + railY + 0.025, 0, 0.025, TRIM);
          if (R.dadoMat) for (let n = Math.max(1, Math.round((b - a) / 0.5)), k = 1; k < n; k++) { const u = a + (b - a) * k / n; if (!holes.some(q => q.y0 < y + railY && u > q.u0 - 0.14 && u < q.u1 + 0.14)) onb('i_plain', t, atw, u - 0.035, u + 0.035, y + 0.1, y + railY - 0.02, 0, 0.012, TRIM); } } }      // a painted panelled dado: stiles every half metre
      for (const w of R.wins) windowIn(w, w.wall === 'F' ? R.d0 : w.wall === 'B' ? R.d1 : w.wall === 'L' ? R.s0 : R.s1, y, at ? topS((w.u0 + w.u1) / 2 + 0.4) : yc, R, WC);
      // the door: four panels, folded back into the room on its hinges (a hotel room's is a real leaf: hotelgame.mjs)
      if (!R.leaf) { const hs = o.u + o.hinge * (o.w / 2 - 0.02), sg = o.wall === 'B' ? -1 : 1, dw = o.wall === 'B' ? R.d1 : R.d0, a = dw + sg * 0.02, b = dw + sg * (o.w - 0.03), d0 = Math.min(a, b), d1 = Math.max(a, b), s0 = hs - 0.02, s1 = hs + 0.02, lc = mul(TRIM, 1.02);
        box('i_plain', s0, s1, y + 0.01, y + o.h - 0.02, d0, d1, lc); for (const [p, q] of [[0.18, 0.86], [1.04, o.h - 0.16]]) for (const [e, f] of [[0.11, 0.5], [0.56, 0.89]]) for (const g of [-1, 1]) { const x = g < 0 ? s0 : s1; box('i_plain', Math.min(x, x + g * 0.006), Math.max(x, x + g * 0.006), y + p, y + q, d0 + (d1 - d0) * (e - 0.02), d0 + (d1 - d0) * f, mul(lc, 0.9), g < 0 ? 'ltbfk' : 'rtbfk'); }
        const hd = sg > 0 ? d1 - 0.08 : d0 + 0.08; box('i_plain', s0 - 0.05, s1 + 0.05, y + 0.99, y + 1.01, hd - 0.012, hd + 0.012, BRASS); for (const g of [-1, 1]) { const x = g < 0 ? s0 - 0.055 : s1 + 0.04; box('i_plain', x, x + 0.015, y + 0.985, y + 1.015, Math.min(hd, hd - sg * 0.1), Math.max(hd, hd - sg * 0.1), BRASS); }
        colB(s0, s1, y, y + o.h, d0, d1); }
      if (at) atticExtras(R, y);
      yield;
      const big = R.fit.filter(f => BIG.has(f.k)), small = R.fit.filter(f => !BIG.has(f.k)), B = { s0: R.s0, s1: R.s1, d0: R.d0, d1: R.d1, id: R.id, serve: R.serve };
      for (let i = 0; i < big.length; i += 3) { put(big.slice(i, i + 3), B, y, yc, sh, R.seed + i * 17); yield; }
      A.sec = sec[1]; for (let i = 0; i < small.length; i += 4) { put(small.slice(i, i + 4), B, y, yc, sh, R.seed + 300 + i * 17); yield; }
      for (const [s, d] of R.lamps) lampAt(s, lampYs, d, at ? roofAt(s) - 0.3 : yc, R.lampKind);
      yield;
    }
  }
  // the attic: the chimney breast coming up from the kitchens, the loading doors under the hoist seen from inside
  function atticExtras(R, y) {
    if (R.chim) { const [a, b, c, d] = R.chim, t = Math.max(roofAt(a), roofAt(b)); box('u_brick', a, b, y, Math.min(t, roofAt(0)), c, d, WH, 'lrfk'); colB(a, b, y, y + 2.4, c, d); }
    if (R.zone === 'F') for (const l of H.lofts) { if (l.y0 < y + 0.3) continue; const c = mul(C('#8a6a48'), 1), n = 6, w = (l.u1 - l.u0) / n; for (let i = 0; i < n; i++) onb('i_oak', 'F', R.d0, l.u0 + i * w + 0.004, l.u0 + (i + 1) * w - 0.004, l.y0, l.y1, 0, 0.03, mul(c, 0.85 + 0.25 * ((i * 7) % 5) / 5), 'klrtb'); for (const q of [0.25, 0.75]) onb('i_oak', 'F', R.d0, l.u0, l.u1, l.y0 + (l.y1 - l.y0) * q - 0.05, l.y0 + (l.y1 - l.y0) * q + 0.05, 0.03, 0.055, mul(c, 0.8), 'klrtb'); onb('i_plain', 'F', R.d0, l.u0 + 0.1, l.u1 - 0.1, (l.y0 + l.y1) / 2 - 0.015, (l.y0 + l.y1) / 2 + 0.015, 0.055, 0.075, C('#2a2a2a'), 'klrtb'); }
  }
  return { A, cols, rooms, seats };
}
export function runUpper(H, full) { const g = buildUpper(H, full); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
// the colliders of a house as Rapier colliders on a fixed body; returns them (the game removes them when you leave)
export function addColliders(RAPIER, world, body, cols) {
  return cols.map(c => { let d; if (c.t === 'hull') d = RAPIER.ColliderDesc.convexHull(new Float32Array(c.v)); else { const a = (c.yaw || 0) / 2; d = RAPIER.ColliderDesc.cuboid(Math.max(c.h[0], 0.005), Math.max(c.h[1], 0.005), Math.max(c.h[2], 0.005)).setTranslation(c.c[0], c.c[1], c.c[2]).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }); }
    return d ? world.createCollider(d, body) : null; }).filter(Boolean);
}
// the way up one flight, as you would walk it: points [s, d, y] from the foot to the landing above
export function stairWay(H, k) {
  const S = H.stair, q = S.st[k], P = (x, d, y) => [H.side * x, d, y], yh = q.y0 + (S.type === 'dog' ? q.nA * q.r : S.type === 'wind' ? (q.a + 3) * q.r : 0);
  if (S.type === 'straight') { const m = (S.d0 + S.d1) / 2 + 0.02; return [P(q.eA - 0.4, m, q.y0), P(q.eB + 0.45, m, q.y1)]; }
  const g = S.gap / 2, a = (H.h0 + S.dm - g) / 2, b = (S.dm + g + H.h1) / 2; if (S.type === 'dog') return [P(q.eA - 0.4, a, q.y0), P(q.xh + 0.46, a, yh), P(q.xh + 0.46, b, yh), P(q.eB - 0.4, b, q.y1)];
  const R = 0.52, out = [P(q.eA - 0.4, a, q.y0), P(q.xw, S.dm - R, q.y0 + q.a * q.r)]; for (let i = 0; i < 6; i++) { const t = -Math.PI / 2 + (i + 0.5) * Math.PI / 6; out.push(P(q.xw + Math.cos(t) * R, S.dm + Math.sin(t) * R, q.y0 + (q.a + 1 + i) * q.r)); } out.push(P(q.xw - 0.1, b, q.y0 + (q.a + 7) * q.r), P(q.eB - 0.4, b, q.y1)); return out;
}
