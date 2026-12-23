// Cendrevoir: the walk along the top of the town wall (pure: geometry into an Acc of its own, colliders, seats, places).
// The wall is 1.2 m thick and 6 m high. Its outer half metre carries the battlements: a breast wall 0.9 m high, merlons
// to 1.85 m (head height, as at Riquewihr and Obernai), every third one with an arrow slit. You walk on the other 0.7 m,
// widened over the town by stone slabs on corbels, an oak railing along the edge; here and there a tiled roof on posts.
// - stone stairs go up from the streets (34 steps of 17.6 cm, an iron handrail, a blind arch under the high end);
// - square watch turrets stand in three corners, a roof on oak posts over two benches and a lantern;
// - the walk passes through both land gatehouses (a guard room over the carriage way) and behind the Villa Jaune, meets the
//   Belvedere at both ends, and goes on through the water gates' towers (watergate.mjs).
// Local frame of a side: u along the wall (x or z), d inward from the wall's inner face (the stone is d -1.2..0), y up.
import { GATE } from './outland.mjs';
import { buildWaterRooms, waterWhere } from './watergate.mjs';

export const WY = 6, BR = 0.9, MER = 1.85, OUTD = -0.7, IND = 0.64;            // the walk's floor, breast wall, merlon tops, the walk's edges
const RISE = 6 / 34, GO = 0.29, SD0 = 0.7, SD1 = 1.95;                          // stairs stand outside the deck's edge, against a thickening of the wall
export const SIDE = {
  N: { p: (u, d) => [u, -122.2 + d], i: 'n', o: 's', a: 'w', z: 'e', inn: [0, 1], al: [1, 0] }, S: { p: (u, d) => [u, 98.2 - d], i: 's', o: 'n', a: 'w', z: 'e', inn: [0, -1], al: [1, 0] },
  W: { p: (u, d) => [-118.2 + d, u], i: 'e', o: 'w', a: 's', z: 'n', inn: [1, 0], al: [0, 1] }, E: { p: (u, d) => [118.2 - d, u], i: 'w', o: 'e', a: 's', z: 'n', inn: [-1, 0], al: [0, 1] },
};
const GX = GATE.xs, HX = 8;                                                      // the gatehouses: 16 m wide
export const GROOM = { d0: 0.06, d1: 2.0, y1: 8.25 };                             // the guard room over each carriage way: how deep, how high
const TUR = 2.75;                                                                // the turrets' inner edge
// deck: where the slabs, the rail and the roofs run; par: where the battlements are the tall ones
export const WALKS = [
  { s: 'W', deck: [-122.2 + TUR, -21.02], par: [-123.4, -21.02], roof: [[-66, -54]], stairs: [{ u: -98, dir: 1 }], shut: -21.02 },
  { s: 'N', deck: [-118.2 + TUR, -33.4], par: [-118.9, -33.4], roof: [], stairs: [{ u: -70, dir: -1 }, { u: -33.4, dir: 1, park: true }] },
  { s: 'N', deck: [17.9, 103.2], par: [14.6, 103.9], roof: [[44, 58]], stairs: [{ u: 17.9, dir: -1, yTop: 9, park: true }, { u: 26, dir: 1 }] },
  { s: 'S', deck: [-118.2 + TUR, GX[0] - HX], par: [-118.9, GX[0] - HX], roof: [], stairs: [] },
  { s: 'S', deck: [GX[0] + HX, GX[1] - HX], par: [GX[0] + HX, GX[1] - HX], roof: [[-46, -34], [38, 48]], stairs: [{ u: -23.2, dir: 1 }, { u: 23.2, dir: -1 }] },
  { s: 'S', deck: [GX[1] + HX, 118.2 - TUR], par: [GX[1] + HX, 118.9], roof: [], stairs: [] },
  { s: 'W', deck: [21.02, 98.2 - TUR], par: [21.02, 99.4], roof: [[58, 68]], stairs: [], shut: 21.02 },
  { s: 'E', deck: [21.02, 98.2 - TUR], par: [21.02, 99.4], roof: [[40, 52]], stairs: [], shut: 21.02 },
];
export const TURRETS = [{ c: [-118.2, -122.2], a: 1, b: 1, y1: 11.5, seed: 1 }, { c: [-118.2, 98.2], a: 1, b: -1, y1: 12.1, seed: 2 }, { c: [118.2, 98.2], a: -1, b: -1, y1: 11.2, seed: 3 }];
const LAND = 1.25;                                                               // the landing at a stair's head
// a stair's run along the wall: [from, to] with its landing, and how far down it goes (steps end at the ground)
export function stairOf(S, w, terrainY) {
  const yT = S.yTop ?? WY, g = SIDE[w.s], d0 = S.park ? 0 : SD0, d1 = S.park ? 1.3 : SD1, out = [];
  if (S.yTop) {                                                                  // down from the Belvedere's terrace onto the walk
    const n = 17, r = (yT - WY) / n; for (let k = 1; k < n; k++) out.push({ u0: S.u - LAND + S.dir * (n - 1 - k) * GO, u1: S.u - LAND + S.dir * (n - k) * GO, y: yT - k * r }); return { steps: out, foot: S.u - LAND, head: S.u - LAND + S.dir * (n - 1) * GO, d0, d1, land: [S.u - LAND, S.u], r, yT };
  }
  const a0 = S.u + S.dir * (S.park ? 0 : LAND); let k = 1, y = yT - RISE, u = a0;
  for (; k < 40; k++) { const m = u + S.dir * GO / 2, [x, z] = g.p(m, (d0 + d1) / 2), gy = terrainY(x, z); if (y < gy + 0.05) break; out.push({ u0: u, u1: u + S.dir * GO, y, gy }); u += S.dir * GO; y -= RISE; }
  return { steps: out, foot: u, head: a0, d0, d1, land: S.park ? null : [Math.min(S.u, a0), Math.max(S.u, a0)], r: RISE, yT };
}
// for build.mjs: is this stretch of the inner face taken (no buttress), and are its merlons drawn here
const spanHas = (a, b, u, m) => u > Math.min(a, b) - m && u < Math.max(a, b) + m;
export function taken(side, u) {
  for (const w of WALKS) { if (w.s !== side) continue; for (const S of w.stairs) { const L = S.u + S.dir * (S.yTop ? -8 : 11.5); if (spanHas(S.u, L, u, 0.6)) return true; } for (const p of padsOf(w)) if (spanHas(p[0], p[1], u, 0.6)) return true; }
  const lo = side === 'N' || side === 'S' ? 118.2 : side === 'W' || side === 'E' ? null : 0;
  if (lo) return Math.abs(u) > lo - TUR - 0.7 && !(side === 'N' && u > 0); return u > 98.2 - TUR - 0.7 || (side === 'W' && u < -122.2 + TUR + 0.7);
}
export const crowned = (side, u) => WALKS.some(w => w.s === side && u > w.par[0] - 0.01 && u < w.par[1] + 0.01);
// a garden wall that runs up to the town wall stops short of a stair standing there
export function clearOfStairs(w) {
  for (const k of WALKS) for (const S of k.stairs) { if (S.park) continue; const g = SIDE[k.s], X = k.s === 'N' || k.s === 'S', a = Math.min(S.u, S.u + S.dir * 12) - 0.4, b = Math.max(S.u, S.u + S.dir * 12) + 0.4;
    for (const [p, q] of [[w.a, w.b], [w.b, w.a]]) { const u = X ? p[0] : p[1], d = (X ? p[1] : p[0]) - g.p(0, 0)[X ? 1 : 0], e = d * (X ? g.inn[1] : g.inn[0]); if (u > a && u < b && e < SD1 + 0.05 && Math.abs((X ? q[0] : q[1]) - u) < 0.5) { const [x, z] = g.p(u, SD1 + 0.02); p[0] = x; p[1] = z; } } }
}
// wide landings where the walk meets a doorway: in front of the gatehouses' and the water gates' doors
function padsOf(w) { const o = []; for (const [u, d] of [[w.deck[0], 1], [w.deck[1], -1]]) if (Math.abs(Math.abs(u) - 78) < 8.1 && w.s === 'S' || w.shut === u) o.push([Math.min(u, u + d * 1.7), Math.max(u, u + d * 1.7)]); return o; }

export function buildWallWalk(A, cols, P, { abox, hexRGB, gate = null }) {
  const C = hexRGB, mul = (c, k) => c.map(v => v * k), W1 = [1, 1, 1], ST = C('#d8d0c0'), DK = C('#b9b09f'), OAK = [1.45, 1.86, 2.2], IRON = [0.5, 0.5, 0.52], TILE = C('#8a5a48');
  const hs = (a, b = 0) => { const h = Math.sin(a * 91.7 + b * 47.3) * 43758.5453; return h - Math.floor(h); }, seats = [], lamps = [];
  const B = (S, m, u0, u1, d0, d1, y0, y1, col, f = 'tbioaz', solid = null) => { if (u1 < u0) [u0, u1] = [u1, u0]; if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return; const g = SIDE[S], p = g.p(u0, d0), q = g.p(u1, d1), x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), z0 = Math.min(p[1], q[1]), z1 = Math.max(p[1], q[1]);
    if (m) abox(A, m, x0, z0, x1, z1, y0, y1, col, [...f].map(c => g[c] ?? c).join('')); if (solid) hard(x0, x1, y0, y1, z0, z1, solid); };
  const hard = (x0, x1, y0, y1, z0, z1, tag) => cols.push({ t: 'box', c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], yaw: 0, tag });
  const V = (S, u, d, y) => { const [x, z] = SIDE[S].p(u, d); return [x, y, z]; }, N = (S, du, dd, dy) => { const g = SIDE[S]; return [g.al[0] * du + g.inn[0] * dd, dy, g.al[1] * du + g.inn[1] * dd]; };
  const Q = (S, m, a, b, c, d, col, n) => A.quad(m, V(S, ...a), V(S, ...b), V(S, ...c), V(S, ...d), col, N(S, ...n));      // points (u, d, y)
  const oak = k => mul(OAK, 0.86 + 0.28 * hs(k, 3));
  // ---------------------------------------------------------------- the oak rail along the town edge: posts, a flat handrail, two rails
  function rail(S, u0, u1, d, y = WY) {
    const L = u1 - u0; if (L < 0.15) return; const n = Math.max(1, Math.round(L / 1.9));
    for (let k = 0; k <= n; k++) { const u = u0 + 0.045 + (L - 0.09) * k / n; B(S, 'wood', u - 0.045, u + 0.045, d - 0.045, d + 0.045, y - 0.12, y + 0.98, oak(u), 'ioaz'); }
    B(S, 'wood', u0, u1, d - 0.065, d + 0.065, y + 0.97, y + 1.03, oak(u0 + 1), 'tbioaz'); for (const h of [0.32, 0.64]) B(S, 'wood', u0, u1, d - 0.022, d + 0.022, y + h - 0.045, y + h + 0.045, oak(u0 + h * 9), 'tbio');
    B(S, null, u0, u1, d - 0.05, d + 0.05, y - 0.1, y + 1.08, null, '', 'wall walk rail');
  }
  const railD = (S, d0, d1, u, y = WY) => { B(S, 'wood', u - 0.065, u + 0.065, d0, d1, y + 0.97, y + 1.03, oak(u + d0), 'tbioaz'); for (const h of [0.32, 0.64]) B(S, 'wood', u - 0.022, u + 0.022, d0, d1, y + h - 0.045, y + h + 0.045, oak(u + h), 'tbaz'); for (const d of [d0 + 0.045, d1 - 0.045]) B(S, 'wood', u - 0.045, u + 0.045, d - 0.045, d + 0.045, y, y + 0.98, oak(d + u), 'ioaz'); B(S, null, u - 0.05, u + 0.05, d0, d1, y - 0.1, y + 1.08, null, '', 'wall walk rail'); };
  // ---------------------------------------------------------------- the battlements
  function battlements(S, u0, u1) {
    B(S, 'stone', u0, u1, -1.2, OUTD, WY, WY + BR, DK, 'tioaz'); B(S, null, u0, u1, -1.2, OUTD, WY, WY + MER, null, '', 'battlement');
    const n = Math.max(1, Math.round((u1 - u0) / 2.05)), st = (u1 - u0) / n, cap = mul(ST, 0.94);
    for (let k = 0; k < n; k++) { const a = u0 + st * k + 0.38, b = a + st - 0.76, m = (a + b) / 2, col = mul(DK, 0.94 + 0.1 * hs(k, u0)), y0 = WY + BR, y1 = WY + MER - 0.08;
      if (k % 3 === 1) { const s = 0.045; B(S, 'stone', a, m - s, -1.2, OUTD, y0, y1, col, 'ioaz'); B(S, 'stone', m + s, b, -1.2, OUTD, y0, y1, col, 'ioaz'); B(S, 'stone', m - s, m + s, -1.2, OUTD, y1 - 0.16, y1, col, 'iob'); }
      else B(S, 'stone', a, b, -1.2, OUTD, y0, y1, col, 'ioaz');
      B(S, 'stone', a - 0.05, b + 0.05, -1.25, OUTD + 0.05, y1, y1 + 0.08, cap, 'tbioaz'); }
  }
  // ---------------------------------------------------------------- a stretch of the walk: slabs, corbels, rail, a roof
  function deck(S, u0, u1, gaps) {
    B(S, 'flags', u0, u1, OUTD, 0, WY - 0.02, WY + 0.012, [0.9, 0.88, 0.84], 't'); B(S, 'flags', u0, u1, 0, IND, WY - 0.02, WY + 0.012, [0.84, 0.82, 0.78], 't'); B(S, 'stone', u0, u1, 0, IND, WY - 0.2, WY + 0.012, mul(ST, 0.92), 'biaz', 'wall walk');
    for (let u = Math.ceil(u0 / 1.5) * 1.5 + 0.1; u < u1 - 0.2; u += 1.5) { if (u < u0 + 0.2 || gaps.some(g => spanHas(g[0], g[1], u, 0.2))) continue; const c = mul(ST, 0.8 + 0.14 * hs(u, 9)); B(S, 'stone', u - 0.13, u + 0.13, 0, 0.5, WY - 0.38, WY - 0.2, c, 'bioaz'); B(S, 'stone', u - 0.13, u + 0.13, 0, 0.27, WY - 0.6, WY - 0.38, mul(c, 0.94), 'bioaz'); }
    let a = u0; for (const [p, q] of [...gaps].filter(g => g[2]).sort((x, y) => x[0] - y[0])) { if (p > a) rail(S, a, p, IND - 0.07); a = Math.max(a, q); } if (u1 > a) rail(S, a, u1, IND - 0.07);
  }
  function roof(S, u0, u1) {                                                       // a tiled gable roof on oak posts at the walk's edge and on the merlons
    const e = WY + 2.18, dA = -1.45, dB = IND + 0.36, dm = (dA + dB) / 2, rise = 0.92, n = Math.round((u1 - u0) / 2), c = mul(TILE, 0.9 + 0.15 * hs(u0)), o = 0.25;
    for (let k = 0; k <= n; k++) { const u = u0 + 0.07 + (u1 - u0 - 0.14) * k / n; B(S, 'wood', u - 0.07, u + 0.07, IND - 0.14, IND, WY - 0.12, e, oak(k), 'ioaz'); B(S, null, u - 0.07, u + 0.07, IND - 0.14, IND, WY, e, null, '', 'gallery post'); B(S, 'wood', u - 0.06, u + 0.06, -1.0, -0.86, WY + MER, e, oak(k + 9), 'ioaz'); B(S, 'wood', u - 0.05, u + 0.05, -1.2, IND + 0.05, e, e + 0.14, oak(k + 20), 'tbaz');
      for (const [p, q, s] of [[IND - 0.1, IND - 0.5, 1], [-0.86, -0.46, -1]]) Q(S, 'wood', [u, p, e - 0.45], [u, p, e - 0.33], [u, q, e + 0.02], [u, q, e - 0.1], oak(k + s), [1, 0, 0]), Q(S, 'wood', [u, p, e - 0.45], [u, p, e - 0.33], [u, q, e + 0.02], [u, q, e - 0.1], oak(k + s), [-1, 0, 0]); }
    for (const d of [IND - 0.13, -0.99]) B(S, 'wood', u0 - o, u1 + o, d, d + 0.12, e, e + 0.13, oak(d * 9), 'bioaz');
    const yr = e + 0.12 + rise, t = 0.07; for (const [d, s] of [[dA, -1], [dB, 1]]) { const y = e + 0.12 - 0.02; Q(S, 'roof', [u0 - o, d, y + t], [u1 + o, d, y + t], [u1 + o, dm, yr + t], [u0 - o, dm, yr + t], c, [0, s * 0.6, 0.7]); Q(S, 'wood', [u0 - o, d, y], [u1 + o, d, y], [u1 + o, dm, yr], [u0 - o, dm, yr], mul(OAK, 0.62), [0, -s * 0.6, -0.7]);
      Q(S, 'wood', [u0 - o, d, y], [u1 + o, d, y], [u1 + o, d, y + t], [u0 - o, d, y + t], mul(OAK, 0.6), [0, s, 0]); for (const u of [u0 - o, u1 + o]) Q(S, 'wood', [u, d, y - 0.05], [u, dm, yr - 0.05], [u, dm, yr + t + 0.01], [u, d, y + t + 0.01], mul(OAK, 0.7), [u < (u0 + u1) / 2 ? -1 : 1, 0, 0]); }
    B(S, 'roof', u0 - o, u1 + o, dm - 0.07, dm + 0.07, yr + 0.03, yr + 0.12, mul(c, 0.85), 'tioaz');
    for (const u of [u0, u1]) for (const s of [-1, 1]) A.tri('wood', V(S, u, -1.15, e + 0.14), V(S, u, IND, e + 0.14), V(S, u, dm, yr - 0.08), mul(OAK, 0.66), N(S, s, 0, 0));
    const m = (u0 + u1) / 2; bench(S, m - 2.6, m - 1.2); bench(S, m + 1.0, m + 2.4); lamps.push({ p: V(S, m, dm + 0.1, e - 0.02), r: 2.1, y: WY });
  }
  // an oak bench against the breast wall, looking over the town
  function bench(S, u0, u1, d0 = OUTD + 0.02, dep = 0.32, y = WY) {
    B(S, 'wood', u0, u1, d0, d0 + dep, y + 0.41, y + 0.455, oak(u0), 'tbioaz'); for (const u of [u0 + 0.14, u1 - 0.2]) B(S, 'wood', u, u + 0.06, d0 + 0.03, d0 + dep - 0.03, y, y + 0.41, oak(u + 5), 'ioaz'); B(S, 'wood', u0 + 0.2, u1 - 0.2, d0 + dep / 2 - 0.02, d0 + dep / 2 + 0.02, y + 0.16, y + 0.22, oak(u1), 'tbio'); B(S, null, u0, u1, d0, d0 + dep, y, y + 0.455, null, '', 'wall bench');
    const [x, z] = SIDE[S].p((u0 + u1) / 2, d0 + dep / 2 + 0.03); seats.push({ p: [x, z], y, h: 0.455, face: [...SIDE[S].inn], half: Math.max(0, (u1 - u0) / 2 - 0.35), kind: 'bench', id: null, open: true });
  }
  // ---------------------------------------------------------------- stairs
  function stair(w, S0) {
    const S = w.s, q = stairOf(S0, w, P.terrainY), { d0, d1, steps } = q, dir = S0.yTop ? -S0.dir * -1 : S0.dir, GR = u => { const [x, z] = SIDE[S].p(u, d1); return P.terrainY(x, z) - 0.35; };
    const down = S0.yTop ? S0.dir * -1 : S0.dir, bl = S0.yTop ? [] : arch(q, down);                       // which way it goes down
    if (q.land) { const [a, b] = q.land; if (S0.yTop) { B(S, 'stone', a, b, 0, d1, GR(a), WY, ST, 'iaz', 'wall stair'); B(S, 'flags', a, b, 0, d1, WY - 0.02, WY + 0.013, [0.86, 0.84, 0.8], 't'); } else { B(S, 'stone', a, b, 0, d1, -0.3, WY, ST, 'iaz', 'wall stair'); B(S, 'flags', a, b, IND, d1, WY - 0.02, WY + 0.012, [0.86, 0.84, 0.8], 't'); } }
    if (!S0.park) B(S, 'stone', q.head, q.foot, 0, d0, -0.3, WY - 0.2, mul(ST, 0.93), 'iaz', 'wall stair');            // the wall is thicker beside it
    steps.forEach((s, k) => { const c = mul(ST, 0.9 + 0.14 * hs(k, S0.u)), y0 = Math.min(GR(s.u0), GR(s.u1)), low = s.y - q.r, f = down > 0 ? 'z' : 'a'; B(S, null, s.u0, s.u1, d0, d1, y0, s.y, null, '', 'wall stair');
      B(S, 'flags', s.u0, s.u1, d0, d1 - 0.0, s.y - 0.05, s.y, mul([0.9, 0.88, 0.84], 0.92 + 0.12 * hs(k, 5)), 't'); B(S, 'stone', s.u0, s.u1, d0, d1, low - 0.01, s.y, c, f);
      const sol = bl.find(b => b.k === k); if (sol) { const U = Math.min(s.u0, s.u1), Z = Math.max(s.u0, s.u1), [ya, yb] = down > 0 ? [sol.ya, sol.yb] : [sol.yb, sol.ya]; Q(S, 'stone', [U, d1, ya], [Z, d1, yb], [Z, d1, s.y], [U, d1, s.y], mul(ST, 0.97), [0, 1, 0]); Q(S, 'stone', [U, d1 - 0.75, -0.3], [Z, d1 - 0.75, -0.3], [Z, d1 - 0.75, yb], [U, d1 - 0.75, ya], mul(ST, 0.42), [0, 1, 0]); Q(S, 'stone', [U, d1 - 0.75, ya], [Z, d1 - 0.75, yb], [Z, d1, yb], [U, d1, ya], mul(ST, 0.55), [0, 0, -1]); }
      else B(S, 'stone', s.u0, s.u1, d1 - 0.01, d1, y0, s.y, mul(ST, 0.97), 'i'); });
    for (const [u, n] of bl.jambs ?? []) Q(S, 'stone', [u, d1 - 0.75, -0.3], [u, d1, -0.3], [u, d1, bl.spring], [u, d1 - 0.75, bl.spring], mul(ST, 0.6), [n, 0, 0]);
    // the outer handrail: iron balusters every other step, a rail along the pitch line; its collider follows in short boxes
    const pts = [[S0.yTop ? q.head : q.head, q.yT], ...steps.map(s => [down > 0 ? Math.max(s.u0, s.u1) : Math.min(s.u0, s.u1), s.y])], d = d1 - 0.07, bar = (a, ya, b, yb, h, t) => { const F = (D, n) => Q(S, 'metal', [a, D, ya + h - t], [b, D, yb + h - t], [b, D, yb + h + t], [a, D, ya + h + t], IRON, [0, n, 0]); F(d + 0.02, 1); F(d - 0.02, -1); Q(S, 'metal', [a, d - 0.02, ya + h + t], [b, d - 0.02, yb + h + t], [b, d + 0.02, yb + h + t], [a, d + 0.02, ya + h + t], IRON, [0, 0, 1]); };
    if (steps.length > 2) { const L = steps.length, uA = q.head, uB = steps[L - 1].u1 === undefined ? q.foot : (down > 0 ? Math.max(steps[L - 1].u0, steps[L - 1].u1) : Math.min(steps[L - 1].u0, steps[L - 1].u1)), yA = q.yT - q.r * 0.5, yB = steps[L - 1].y; for (const h of [0.93, 0.5]) bar(uA, yA, uB, yB, h, h > 0.8 ? 0.022 : 0.012);
      steps.forEach((s, k) => { if (k % 2) return; const u = (s.u0 + s.u1) / 2; B(S, 'metal', u - 0.012, u + 0.012, d - 0.012, d + 0.012, s.y - 0.02, s.y + 0.93, IRON, 'ioaz'); }); for (const [u, y] of [[uA, yA], [uB, yB]]) B(S, 'metal', u - 0.025, u + 0.025, d - 0.025, d + 0.025, y - 0.1, y + 1.02, IRON, 'tioaz');
      steps.forEach(s => B(S, null, s.u0, s.u1, d - 0.03, d + 0.05, s.y - 0.1, s.y + 1.1, null, '', 'stair rail')); }
    if (q.land && !S0.yTop) { const [a, b] = q.land; rail(S, a, b, d1 - 0.07); railD(S, IND, d1, S0.u + (S0.dir > 0 ? 0.06 : -0.06)); }
    if (S0.yTop) { const [a, b] = q.land; rail(S, a, b, d1 - 0.07); railD(S, IND, d1, b - 0.05); B(S, 'stone', 14.6, a, OUTD, 0, WY, WY + MER, DK, 'tioaz', 'battlement'); B(S, 'stone', 14.6, a, -0.02, 0, WY - 0.4, WY + 0.02, DK, 'i'); }      // (the last of the wall-top beside the stair is walled up)
    void dir;
  }
  // the blind arch under a street stair's high end: for each step inside it the soffit heights at its two ends (head side first)
  function arch(q, down) { const out = [], R = 1.45, sp = 1.35, c = q.head + down * (R + 0.55); out.spring = sp; const yAt = u => { const x = u - c; return Math.abs(x) >= R ? sp : sp + Math.sqrt(R * R - x * x) * 0.9; }; let lo = null, hi = null;
    q.steps.forEach((s, k) => { const a = q.head + down * GO * k, b = a + down * GO; if (Math.abs((a + b) / 2 - c) > R - 0.02) return; if (lo === null) lo = a; hi = b; out.push({ k, ya: yAt(a), yb: yAt(b) }); }); out.jambs = lo === null ? [] : [[lo, down], [hi, -down]]; return out; }

  for (const w of WALKS) {
    const S = w.s, gaps = padsOf(w).map(p => [...p, true]); if (w.s === 'N' && w.deck[0] < 0) gaps.push([w.deck[1] - LAND, w.deck[1], true]); for (const s of w.stairs) { const q = stairOf(s, w, P.terrainY); if (q.land && !s.yTop) { gaps.push([...q.land, true]); gaps.push([Math.min(q.head, q.foot), Math.max(q.head, q.foot), false]); } }
    battlements(S, ...w.par); deck(S, ...w.deck, gaps); for (const s of w.stairs) stair(w, s); for (const r of w.roof) roof(S, ...r);
    for (const [a, b] of padsOf(w)) { B(S, 'stone', a, b, 0, 1.55, -0.3, WY, ST, 'iaz', 'wall stair'); B(S, 'flags', a, b, IND, 1.55, WY - 0.02, WY + 0.012, [0.86, 0.84, 0.8], 't'); rail(S, a, b, 1.48); const far = w.deck[0] === a ? b : a; railD(S, IND, 1.55, far + (far === b ? -0.06 : 0.06)); }
    // the way into a water gate's tower (the bare wall-top beside it is walled off), or the Belvedere's rail
    if (w.shut !== undefined) { const u = w.shut, n = u < 0 ? -1 : 1; B(S, 'stone', u - n * 0.35, u, OUTD - 0.5, 0, WY, WY + 2.6, DK, 'tioaz', 'battlement'); }
    if (w.s === 'N' && w.deck[0] < 0) { const u = w.deck[1]; B(S, 'stone', u, u + 0.4, OUTD, 0, WY, WY + MER, DK, 'tioaz', 'battlement'); B(S, 'stone', u, u + 0.02, 0, 1.3, WY - 0.2, WY, ST, 'z'); rail(S, u - LAND, u, 1.23); B(S, 'stone', u - LAND, u, 0, 1.3, -0.3, WY, ST, 'iaz', 'wall stair'); B(S, 'flags', u - LAND, u, IND, 1.3, WY - 0.02, WY + 0.013, [0.86, 0.84, 0.8], 't'); railD(S, IND, 1.3, u - LAND + 0.06); }
    if (w.s === 'N' && w.deck[1] > 90) { railD(S, OUTD, IND, w.deck[1] - 0.05); bench(S, w.deck[1] - 2, w.deck[1] - 0.5); }
  }
  // ---------------------------------------------------------------- the corner turrets, in (p, q) inward from the walls' inner corner
  for (const t of TURRETS) {
    const X = p => t.c[0] + t.a * p, Z = q => t.c[1] + t.b * q, box = (m, p0, p1, q0, q1, y0, y1, col, f = 'tbnsew', tag = null) => { const x0 = Math.min(X(p0), X(p1)), x1 = Math.max(X(p0), X(p1)), z0 = Math.min(Z(q0), Z(q1)), z1 = Math.max(Z(q0), Z(q1)); if (m) abox(A, m, x0, z0, x1, z1, y0, y1, col, f); if (tag) hard(x0, x1, y0, y1, z0, z1, tag); };
    const T = TUR, fI = (t.a > 0 ? 'e' : 'w') + (t.b > 0 ? 'n' : 's');                                          // the two faces toward the town
    box('stone', 0, T, 0, T, -0.3, WY - 0.02, ST, fI, 'turret'); box('stone', 0, T + 0.14, 0, T + 0.14, -0.3, 1.0, DK, 't' + fI, 'turret'); box('stone', 0, T + 0.08, 0, T + 0.08, WY - 0.3, WY - 0.1, mul(ST, 0.9), 'tb' + fI);
    for (let k = 0; k < 11; k++) { const y = 1.0 + k * 0.45, l = k % 2 ? 0.62 : 0.36; box('stone', T - l, T + 0.03, T - (0.98 - l), T + 0.03, y, y + 0.43, mul(ST, k % 2 ? 1.06 : 0.88), 'tb' + fI); }      // quoins
    box('flags', OUTD, T, OUTD, T, WY - 0.02, WY + 0.014, [0.88, 0.86, 0.82], 't'); box(null, OUTD, T, OUTD, T, WY - 0.3, WY, null, '', 'turret');
    // breast walls on the town sides, open where the walk comes in; benches against them, posts, the roof
    for (const s of [0, 1]) { const R = (m, a0, a1, b0, b1, ...r) => s ? box(m, b0, b1, a0, a1, ...r) : box(m, a0, a1, b0, b1, ...r); R('stone', T - 0.28, T, IND + 0.1, T, WY, WY + 0.92, mul(ST, 0.95), 'nsew', 'turret'); R('stone', T - 0.31, T + 0.03, IND + 0.08, T + 0.03, WY + 0.92, WY + 1.0, mul(ST, 0.86), 'tbnsew');
      R('wood', T - 0.62, T - 0.29, IND + 0.3, T - 0.66, WY + 0.41, WY + 0.455, oak(t.seed + s)); for (const b of [IND + 0.42, T - 0.84]) R('wood', T - 0.58, T - 0.33, b, b + 0.06, WY, WY + 0.41, oak(b), 'nsew'); R(null, T - 0.62, T - 0.28, IND + 0.3, T - 0.66, WY, WY + 0.455, null, '', 'wall bench');
      const m = (IND + 0.3 + T - 0.66) / 2; seats.push({ p: s ? [X(m), Z(T - 0.48)] : [X(T - 0.48), Z(m)], y: WY, h: 0.455, face: s ? [0, -t.b] : [-t.a, 0], half: 0.25, kind: 'bench', id: null, open: true }); }
    const e = WY + 2.45, PO = [[T - 0.14, T - 0.14], [T - 0.14, IND + 0.18], [IND + 0.18, T - 0.14], [T - 0.14, OUTD - 0.14], [OUTD - 0.14, T - 0.14], [OUTD - 0.14, OUTD - 0.14], [OUTD - 0.14, 1.0], [1.0, OUTD - 0.14]];
    for (const [p, q] of PO) { box('wood', p - 0.08, p + 0.08, q - 0.08, q + 0.08, p < OUTD || q < OUTD ? WY + BR : WY + 0.98, e, oak(p + q * 3), 'nsew'); }
    const o0 = -1.55, o1 = T + 0.42, c0 = (OUTD - 0.5 + T) / 2 - 0.0, half = (o1 - o0) / 2, cm = (o0 + o1) / 2, tc = mul(TILE, 0.86 + 0.16 * hs(t.seed, 8)); void c0;
    for (const [a, b] of [[OUTD - 0.22, OUTD - 0.06], [T - 0.22, T - 0.06]]) { box('wood', a, b, OUTD - 0.35, T + 0.1, e, e + 0.16, oak(a), 'tbnsew'); box('wood', OUTD - 0.35, T + 0.1, a, b, e + 0.001, e + 0.161, oak(a + 4), 'tbnsew'); }
    box('wood', cm - 0.08, cm + 0.08, OUTD - 0.2, T, e + 0.02, e + 0.18, oak(5), 'tbnsew');
    // a tiled pyramid, kicked out flatter at the eaves, boarded underneath
    const ye = e + 0.12, h1 = half * 0.72, ym = ye + 0.42, ring = (h, y) => [[cm - h, cm - h], [cm + h, cm - h], [cm + h, cm + h], [cm - h, cm + h]].map(([p, q]) => [X(p), y, Z(q)]), r0 = ring(half, ye), r1 = ring(h1, ym), rb = ring(half, ye - 0.09), rc = ring(h1, ym - 0.09), ap = [X(cm), t.y1, Z(cm)];
    for (let k = 0; k < 4; k++) { const j = (k + 1) % 4, mx = (r0[k][0] + r0[j][0]) / 2 - ap[0], mz = (r0[k][2] + r0[j][2]) / 2 - ap[2], up = [mx, half, mz], dn = [-mx, -half, -mz]; A.quad('roof', r0[k], r0[j], r1[j], r1[k], tc, up); A.tri('roof', r1[k], r1[j], ap, mul(tc, 0.97), up); A.quad('wood', rb[k], rb[j], rc[j], rc[k], mul(OAK, 0.55), dn); A.tri('wood', rc[k], rc[j], [ap[0], t.y1 - 0.4, ap[2]], mul(OAK, 0.42), dn); A.quad('wood', rb[k], rb[j], r0[j], r0[k], mul(OAK, 0.6), [mx, 0, mz]); }
    abox(A, 'metal', ap[0] - 0.05, ap[2] - 0.05, ap[0] + 0.05, ap[2] + 0.05, t.y1 - 0.12, t.y1 + 0.5, IRON, 'nsewt'); abox(A, 'metal', ap[0] - 0.1, ap[2] - 0.1, ap[0] + 0.1, ap[2] + 0.1, t.y1 + 0.12, t.y1 + 0.3, mul([0.9, 0.7, 0.34], 0.9), 'tbnsew');
    lamps.push({ p: [X(cm), e + 0.02, Z(cm)], r: 2.6, y: WY });
    // oak boards close the weather sides above the merlons' shoulders, with a gap to look through under the plate
    for (const s of [0, 1]) for (let k = 0; k < 11; k++) { const a = OUTD - 0.1 + k * (T + 0.6) / 11, b = a + (T + 0.6) / 11, y0 = e - 0.42 - 0.03 * hs(k, s); s ? box('wood', a, b, OUTD - 0.3, OUTD - 0.27, y0, e, oak(k + 30), 'bnsew') : box('wood', OUTD - 0.3, OUTD - 0.27, a, b, y0, e, oak(k + 40), 'bnsew'); }
  }
  // ---------------------------------------------------------------- the guard rooms over the carriage ways: boards, beams, a windlass, a bench, a lantern
  for (const gx of GX) { const u0 = gx - HX, u1 = gx + HX, { d0, d1, y1 } = GROOM, dim = mul(ST, 0.72);
    B('S', 'wood', u0, u1, d0, d1, WY - 0.05, WY + 0.012, mul(OAK, 0.62), 't'); B('S', null, u0, u1, d0, d1, WY - 0.3, WY, null, '', 'gate room');
    Q('S', 'stone', [u0, d0, WY], [u1, d0, WY], [u1, d0, y1], [u0, d0, y1], dim, [0, 1, 0]); Q('S', 'stone', [u0, d1, WY], [u1, d1, WY], [u1, d1, y1], [u0, d1, y1], dim, [0, -1, 0]); Q('S', 'wood', [u0, d0, y1], [u1, d0, y1], [u1, d1, y1], [u0, d1, y1], mul(OAK, 0.3), [0, 0, -1]);
    for (let k = 0; k < 9; k++) { const u = u0 + 0.9 + k * (u1 - u0 - 1.8) / 8; B('S', 'wood', u - 0.09, u + 0.09, d0, d1, y1 - 0.2, y1, mul(OAK, 0.45), 'baz'); }
    for (const [u, n] of [[u0, -1], [u1, 1]]) { for (const d of [d0 - 0.0, d1]) B('S', 'stone', u, u + n * 0.07, d - (d === d1 ? 0 : 0.0), d + (d === d1 ? 0.2 : 0.0), WY, y1, ST, 'tbioaz'); B('S', 'stone', u, u + n * 0.07, d0, d1 + 0.2, y1, y1 + 0.26, mul(ST, 0.96), 'tbioaz'); }
    // the portcullis windlass against the inner side: a drum on two trestles with its bars, the rope up through the ceiling
    const wd = d1 - 0.32, wy = WY + 0.78; for (const s of [-1, 1]) { B('S', 'wood', gx + s * 0.85 - 0.05, gx + s * 0.85 + 0.05, wd - 0.05, wd + 0.05, WY, wy + 0.22, mul(OAK, 0.6), 'tioaz'); B('S', 'wood', gx + s * 0.85 - 0.06, gx + s * 0.85 + 0.06, wd - 0.24, wd + 0.24, WY, WY + 0.09, mul(OAK, 0.55), 'tioaz'); B('S', 'wood', gx + s * 1.02 - 0.025, gx + s * 1.02 + 0.025, wd - 0.29, wd + 0.29, wy - 0.03, wy + 0.03, mul(OAK, 0.75), 'tbioaz'); B('S', 'wood', gx + s * 1.02 - 0.025, gx + s * 1.02 + 0.025, wd - 0.03, wd + 0.03, wy - 0.3, wy + 0.3, mul(OAK, 0.72), 'tbioaz'); }
    B('S', 'wood', gx - 1.06, gx + 1.06, wd - 0.1, wd + 0.1, wy - 0.1, wy + 0.1, mul(OAK, 0.66), 'tbioaz'); for (let k = 0; k < 7; k++) B('S', 'wood', gx - 0.24 + k * 0.07, gx - 0.185 + k * 0.07, wd - 0.125, wd + 0.125, wy - 0.125, wy + 0.125, [0.95, 0.86, 0.66], 'tbioaz'); B('S', 'wood', gx - 0.02, gx + 0.02, wd - 0.13, wd - 0.09, wy, y1, [0.9, 0.8, 0.6], 'ioaz'); B('S', null, gx - 1.08, gx + 1.08, wd - 0.27, d1, WY, wy + 0.3, null, '', 'windlass');
    const b0 = gx + (gx < 0 ? 3.4 : -5.2); B('S', 'wood', b0, b0 + 1.6, d1 - 0.36, d1 - 0.03, WY + 0.41, WY + 0.455, mul(OAK, 0.7), 'tbioaz'); for (const u of [b0 + 0.12, b0 + 1.42]) B('S', 'wood', u, u + 0.06, d1 - 0.33, d1 - 0.06, WY, WY + 0.41, mul(OAK, 0.6), 'ioaz'); B('S', null, b0, b0 + 1.6, d1 - 0.36, d1, WY, WY + 0.455, null, '', 'wall bench');
    { const [x, z] = SIDE.S.p(b0 + 0.8, d1 - 0.22); seats.push({ p: [x, z], y: WY, h: 0.455, face: [0, 1], half: 0.4, kind: 'bench', id: null, open: true }); }
    // sockets and a rack of halberds are long gone: ladders, a coil of rope and lamp-oil crates instead
    const c0 = gx + (gx < 0 ? -5.4 : 4.2); for (const [k, x, y, w2, h] of [[0, 0, 0, 0.62, 0.42], [1, 0.7, 0, 0.55, 0.36], [2, 0.12, 0.42, 0.5, 0.34]]) { B('S', 'wood', c0 + x, c0 + x + w2, d1 - 0.48, d1 - 0.05, WY + y, WY + y + h, mul([0.95, 0.8, 0.6], 0.55 + 0.1 * k), 'tioaz'); } B('S', null, c0, c0 + 1.25, d1 - 0.48, d1, WY, WY + 0.76, null, '', 'crates');
    lamps.push({ p: V('S', gx, (d0 + d1) / 2 - 0.25, y1 - 0.2), r: 2.2, y: WY, room: true }); }
  // a lantern on an oak post with an arm at the head of each street stair
  for (const w of WALKS) for (const S0 of w.stairs) { if (S0.park) continue; const S = w.s, u = S0.u + S0.dir * 0.06, d = SD1 - 0.07, y = WY + 2.3; B(S, 'wood', u - 0.055, u + 0.055, d - 0.055, d + 0.055, WY - 0.3, y + 0.12, oak(u + 60), 'tbioaz'); B(S, 'wood', u - 0.035, u + 0.035, d - 0.62, d - 0.055, y - 0.01, y + 0.06, oak(u + 61), 'tboaz'); Q(S, 'wood', [u, d - 0.05, y - 0.38], [u, d - 0.05, y - 0.3], [u, d - 0.36, y], [u, d - 0.44, y], oak(u), [1, 0, 0]); Q(S, 'wood', [u, d - 0.05, y - 0.38], [u, d - 0.05, y - 0.3], [u, d - 0.36, y], [u, d - 0.44, y], oak(u), [-1, 0, 0]);
    lamps.push({ p: V(S, u, d - 0.55, y), r: 2, y: WY }); }
  if (gate) buildWaterRooms({ B, bench, V, WY, OAK, mul, hs, IRON, lamps, p: { wall: gate.wall, rgb: C(gate.col), eaves: gate.eaves } });
  return { seats, lamps };
}
// ---------------------------------------------------------------- names for the place under your feet up here
export function wallWhere(x, z, y) {
  if (y < WY - 1.6 || y > WY + 1.5) return null;
  for (const t of TURRETS) if ((x - t.c[0]) * t.a < TUR && (z - t.c[1]) * t.b < TUR && (x - t.c[0]) * t.a > -1.3 && (z - t.c[1]) * t.b > -1.3) return ['', 'Tour des Tanneurs', 'Tour du Moulin', "Tour de l'Ecluse"][t.seed] + ', the wall-walk';
  const wr = waterWhere(x, z); if (wr) return wr;
  const d = Math.min(122.2 + z, 98.2 - z, 118.2 + x, 118.2 - x); if (d > 2.1 || d < -2) return null;   // (nor out on the land, where the hill comes up to the walk's height)
  for (const g of GX) if (Math.abs(x - g) < HX && z > 90) return (g < 0 ? 'Porte du Moulin' : "Porte de l'Ecluse") + ', the guard room';
  return 'Chemin de ronde, ' + (d === 122.2 + z ? 'north wall' : d === 98.2 - z ? 'south wall' : d === 118.2 + x ? 'west wall' : 'east wall');
}
