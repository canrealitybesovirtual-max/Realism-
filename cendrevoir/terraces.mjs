// Cendrevoir: up through the roof. Your flat and the Hotel du Val lose the back of their attic to a roof terrace (a "terrasse
// tropezienne"): behind the attic landing the roof is cut away, its back gable stays as a parapet a metre high, a new wall with
// glazed doors closes the landing, the chimney stands on down to a zinc floor under duckboards. One house at a row's end has a
// skylight propped open over a step stool in its drying loft: you stand up through the roof. Pure geometry, called by build.mjs
// once the upper floors are designed; upfloor.mjs makes it solid (H.terr, H.sky), high.mjs hangs the doors.
import { AT, CELL } from './kit.mjs';
const TERR = { 'quai-n2.4': 'The roof terrace, Quai Nord 11', 'quai-n3.0': 'Hôtel du Val, the roof terrace' }, SKY = 'quai-s1.0';
export const PH = 1.05;                                                   // parapets: chest high from the boards, the masonry a little under the rail
const ZINC = [10, 9.1, 8.2], BOARD = [2.9, 3.25, 3.4];

// clip one triangle's corners ({ p, n, u, c, q }) by q[k] * g <= v * g: the part kept, as triangles
function half(T, k, g, v) { const out = [], at = a => (a.q[k] - v) * g, L = T.length; for (let i = 0; i < L; i++) { const a = T[i], b = T[(i + 1) % L], x = at(a), y = at(b); if (x <= 1e-6) out.push(a); if ((x > 1e-6) !== (y > 1e-6) && Math.abs(x) > 1e-6 && Math.abs(y) > 1e-6) { const t = x / (x - y), o = {}; for (const m of ['p', 'n', 'u', 'c', 'q']) o[m] = a[m].map((w, j) => w + (b[m][j] - w) * t); out.push(o); } } return out.length > 2 ? out : null; }
// every triangle the test wants goes out of the town mesh; what `keep` returns of it (polygons) goes back in
function recut(A, H, want, keep) { const F = H.F; let n = 0;
  for (const b of A.parts.values()) { const P = b.p, N = P.length / 9; let hit = null; const cx = H.F.o[0] - F.n[0] * 7, cz = F.o[1] - F.n[1] * 7;
    for (let i = 0; i < N; i++) { const o = i * 9; if (Math.abs(P[o] - cx) > 20 || Math.abs(P[o + 2] - cz) > 20 || (P[o + 1] < 8 && P[o + 4] < 8 && P[o + 7] < 8)) continue;
      const T = [0, 1, 2].map(k => { const x = P[o + k * 3], y = P[o + k * 3 + 1], z = P[o + k * 3 + 2]; return { q: [(x - F.o[0]) * F.r[0] + (z - F.o[1]) * F.r[1], -((x - F.o[0]) * F.n[0] + (z - F.o[1]) * F.n[1]), y], i: i * 3 + k }; }), lo = k => Math.min(T[0].q[k], T[1].q[k], T[2].q[k]), hi = k => Math.max(T[0].q[k], T[1].q[k], T[2].q[k]);
      if (!want(b.mat, [lo(0), hi(0), lo(1), hi(1), lo(2), hi(2)])) continue; for (const v of T) { const j = v.i; v.p = P.slice(j * 3, j * 3 + 3); v.n = b.n.slice(j * 3, j * 3 + 3); v.u = b.u.slice(j * 2, j * 2 + 2); v.c = b.c.slice(j * 3, j * 3 + 3); } (hit ??= new Map()).set(i, keep(b.mat, T)); }
    if (!hit) continue; const q = { p: [], n: [], u: [], c: [] }; for (let i = 0; i < N; i++) { const h = hit.get(i); if (h === undefined) { for (const [k, m] of [['p', 9], ['n', 9], ['u', 6], ['c', 9]]) for (let j = 0; j < m; j++) q[k].push(b[k][i * m + j]); continue; } n--;
      for (const G of h) for (let j = 1; j + 1 < G.length; j++) { n++; for (const v of [G[0], G[j], G[j + 1]]) for (const k of ['p', 'n', 'u', 'c']) q[k].push(...v[k]); } } Object.assign(b, q); }
  A.tris += n; }

export function openRoofs(A, cols, uppers, { roofs, windows, sills, hexRGB }) {
  const doors = [], lamps = [], places = [], C = hexRGB, mul = (c, k) => c.map(v => v * k);
  const kit = H => { const F = H.F, W = (s, y, d) => [F.o[0] + F.r[0] * s - F.n[0] * d, y, F.o[1] + F.r[1] * s - F.n[1] * d], dir = (a, y, b) => [F.r[0] * a - F.n[0] * b, y, F.r[1] * a - F.n[1] * b], Q = (m, a, b, c, d, col, n) => A.quad(m, W(...a), W(...b), W(...c), W(...d), col, dir(...n));
    const box = (m, s0, s1, y0, y1, d0, d1, col, f = 'tlrfk') => { if (f.includes('t')) Q(m, [s0, y1, d0], [s1, y1, d0], [s1, y1, d1], [s0, y1, d1], col, [0, 1, 0]); if (f.includes('b')) Q(m, [s0, y0, d0], [s1, y0, d0], [s1, y0, d1], [s0, y0, d1], col, [0, -1, 0]); if (f.includes('l')) Q(m, [s0, y0, d0], [s0, y1, d0], [s0, y1, d1], [s0, y0, d1], col, [-1, 0, 0]); if (f.includes('r')) Q(m, [s1, y0, d0], [s1, y1, d0], [s1, y1, d1], [s1, y0, d1], col, [1, 0, 0]); if (f.includes('f')) Q(m, [s0, y0, d0], [s0, y1, d0], [s1, y1, d0], [s1, y0, d0], col, [0, 0, -1]); if (f.includes('k')) Q(m, [s0, y0, d1], [s0, y1, d1], [s1, y1, d1], [s1, y0, d1], col, [0, 0, 1]); };
    return { F, W, dir, Q, box }; };
  for (const H of uppers.values()) {
    if (TERR[H.plot]) terrace(H, TERR[H.plot]); else if (H.plot === SKY) skylight(H); }
  return { doors, lamps, places };

  function terrace(H, name) {
    const { F, W, dir, Q, box } = kit(H), FL = H.floors[H.floors.length - 1], y = FL.y, e = H.roof.e, tn = H.roof.tan, hw = H.hw, sM = H.sMax, h1 = H.h1, dc = h1 + 0.3, dV = dc + 0.16, D = H.depth, ch = H.chim?.[0], Rf = roofs.find(r => r.id === H.plot);
    // the room behind the landing (the hotel's linen loft) goes, and the windows of the back gable's top
    FL.rooms = FL.rooms.filter(R => R.zone !== 'B'); const inBack = (x, yy, z) => { const s = (x - F.o[0]) * F.r[0] + (z - F.o[1]) * F.r[1], d = -((x - F.o[0]) * F.n[0] + (z - F.o[1]) * F.n[1]); return Math.abs(s) < hw + 0.2 && d > D - 0.6 && d < D + 0.4 && yy > e - 0.05; };
    const old = H.wins.filter(w => w.wall === 'B' && w.attic), cut = []; for (const w of old) w.live = false;
    for (let i = windows.length - 1; i >= 0; i--) { const w = windows[i], p = w.q?.[0]; if (p && inBack(p[0], p[1], p[2])) { cut.push(w); windows.splice(i, 1); } }
    for (let i = sills.length - 1; i >= 0; i--) { const S = sills[i], m = (S.s0 + S.s1) / 2; if (S.id === H.plot && inBack(S.o[0] + S.r[0] * m, S.y0 + 0.05, S.o[1] + S.r[1] * m)) sills.splice(i, 1); }
    let wall = null, brick = null; const stack = q => ch && q[0] > -0.7 && q[1] < 0.7 && q[2] > ch[1] - 0.6 && q[3] < ch[1] + 0.6 && q[4] > e + 3.2;
    recut(A, H, (m, q) => { if (q[5] < e + 0.004 || q[3] < dV || q[2] > D + 0.7 || q[1] < -hw - 0.6 || q[0] > hw + 0.6) return false; if (q[1] - q[0] < 0.01 && Math.abs(Math.abs(q[0]) - hw) < 0.012 && (m !== 'roof' || q[5] - q[4] > 0.5)) return false; if (q[0] < -hw - 0.6 || q[1] > hw + 0.6 || q[0] > hw - 0.01 || q[1] < -hw - 0.3) return false; if (m !== 'roof' && stack(q)) { if (m === 'brick') brick ??= [1]; return false; } return true; },
      (m, T) => { if (m === 'roof') { const a = half(T, 1, 1, dV); return a ? [a] : []; } if (m === 'plaster' || m === 'brick' || m === 'stone') wall ??= m === 'stone' ? null : [m, T[0].c.slice()]; const a = half(T, 2, 1, e); return a ? [a] : []; });
    if (Rf) { const b0 = D / 2 - dV; Rf.rect = [Rf.rect[0], Rf.rect[1], b0, Rf.rect[3]]; Rf.ext = [Rf.ext[0], Rf.ext[1], b0, Rf.ext[3]]; }
    const [wm, wc] = wall ?? ['plaster', [0.6, 0.55, 0.45]], ST = [0.69, 0.66, 0.59], WD = [0.07, 0.05, 0.03], top = y + 0.96, slope = s => e + (hw - Math.abs(s)) * tn, w2 = 0.5, u = H.side * Math.min(H.side * FL.rooms.find(R => R.zone === 'F').doors[0].u, (FL.hole?.hB ?? 9) - 0.08 - w2), u0 = u - w2, u1 = u + w2, y1 = y + 2.16;
    // the end wall under the cut roof: plaster round the doors, up to the tiles; bargeboards and the roof's own thickness over it
    const xs = [-hw, u0, 0, u1, hw].sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i], b = xs[i + 1]; if (b - a < 0.01) continue; const m = (a + b) / 2, lo = m > u0 && m < u1 ? y1 : y - 0.06; Q(wm, [a, lo, dc], [a, slope(a) + 0.1, dc], [b, slope(b) + 0.1, dc], [b, lo, dc], wc, [0, 0, 1]); }
    for (const g of [-1, 1]) { const a = g * hw, ya = e, yb = slope(0), tv = 0.17; Q('wood', [a, ya - 0.02, dV], [a, ya + tv, dV], [0, yb + tv, dV], [0, yb - 0.02, dV], WD, [0, 0, 1]); Q('wood', [a, ya + 0.02, dc], [a, ya + 0.02, dV], [0, yb + 0.02, dV], [0, yb + 0.02, dc], mul(WD, 1.5), [0, -1, 0]); }
    for (const g of [u0, u1]) box('stone', g - (g === u0 ? 0.12 : 0), g + (g === u0 ? 0 : 0.12), y, y1 + 0.14, dc, dc + 0.03, ST, 'lrk'); box('stone', u0, u1, y1, y1 + 0.14, dc, dc + 0.03, ST, 'kb'); box('stone', u0 - 0.12, u1 + 0.12, y1 + 0.139, y1 + 0.14, dc, dc + 0.03, ST, 't'); box('stone', u0, u1, y - 0.04, y + 0.004, dc - 0.12, dc + 0.12, ST, 'tk');
    for (const [a, b, n] of [[u0, y, 1], [u1, y, -1]]) { Q(wm, [a, b, dc - 0.1], [a, y1, dc - 0.1], [a, y1, dc], [a, b, dc], wc, [n, 0, 0]); } Q(wm, [u0, y1, dc - 0.1], [u1, y1, dc - 0.1], [u1, y1, dc], [u0, y1, dc], wc, [0, -1, 0]);
    // parapets: the back gable's foot and the two side walls, rendered inside and out, a stone coping, a thin iron rail on it
    const sI = sM, dI = D - 0.32; Q(wm, [-hw, e, D], [-hw, top, D], [hw, top, D], [hw, e, D], wc, [0, 0, 1]); Q(wm, [-sI, y - 0.06, dI], [-sI, top, dI], [sI, top, dI], [sI, y - 0.06, dI], wc, [0, 0, -1]);
    for (const g of [-1, 1]) { Q(wm, [g * hw, e, dc], [g * hw, top, dc], [g * hw, top, D], [g * hw, e, D], wc, [g, 0, 0]); Q(wm, [g * sI, y - 0.06, dc], [g * sI, top, dc], [g * sI, top, dI], [g * sI, y - 0.06, dI], wc, [-g, 0, 0]); }
    box('stone', -hw - 0.03, hw + 0.03, top, top + 0.07, dI - 0.04, D + 0.04, ST, 'tlrfkb'); for (const g of [-1, 1]) box('stone', Math.min(g * (sI - 0.04), g * (hw + 0.03)), Math.max(g * (sI - 0.04), g * (hw + 0.03)), top, top + 0.07, dc, dI - 0.04, ST, 'tlrb');
    // the floor: zinc with standing seams falling to the walls, duckboards on it up to a hand's breadth from them
    Q('metal', [-sI, y - 0.05, dc], [sI, y - 0.05, dc], [sI, y - 0.05, dI], [-sI, y - 0.05, dI], ZINC, [0, 1, 0]); for (const g of [-1, 1]) box('metal', g * sI - (g > 0 ? 0.012 : 0), g * sI + (g > 0 ? 0 : 0.012), y - 0.05, y + 0.12, dc, dI, ZINC, 'lrt'); box('metal', -sI, sI, y - 0.05, y + 0.12, dI - 0.012, dI, ZINC, 'ft');
    const inC = (a, b, c, d) => ch && b > -0.37 && a < 0.37 && d > ch[1] - 0.43 && c < ch[1] + 0.43, B0 = -sI + 0.12, B1 = sI - 0.12, nb = Math.floor((dI - 0.14 - dc - 0.05) / 0.118), hs = (a, b) => ((Math.imul(a * 7919 + b * 104729 + H.H, 1597334677) >>> 9) % 1000) / 1000;
    for (let i = 0; i < nb; i++) { const d0 = dc + 0.05 + i * 0.118, d1 = d0 + 0.106, off = hs(i, 1) * 1.2; for (let a = B0 - off, k = 0; a < B1; a += 2.1, k++) { let s0 = Math.max(a + 0.004, B0), s1 = Math.min(a + 2.096, B1); if (s1 - s0 < 0.05) continue; const c = mul(BOARD, 0.82 + 0.3 * hs(i, k + 3)); if (inC(s0, s1, d0, d1)) { if (s0 < -0.4) box('wood', s0, -0.37, y - 0.024, y, d0, d1, c, 'tfkr'); if (s1 > 0.4) box('wood', 0.37, s1, y - 0.024, y, d0, d1, c, 'tfkl'); continue; } box('wood', s0, s1, y - 0.024, y, d0, d1, c, 'tfklr'); } }
    if (ch) { const bc = [0.33, 0.1, 0.07]; box('brick', -0.3, 0.3, y - 0.05, e + H.roof.rise - 0.9, ch[1] - 0.36, ch[1] + 0.36, bc, 'lrfk'); box('metal', -0.315, 0.315, y - 0.05, y + 0.14, ch[1] - 0.375, ch[1] + 0.375, ZINC, 'tlrfk'); }
    // the doors: they take over the pane and the window code of the gable's old window, so that tex.mjs opens their glass
    const cell = CELL.pane, w = { code: old[0]?.code ?? 0, cell: old[0]?.cell, wall: 'B', u0, u1, y0: y + 0.02, y1, out: dc, rd: 0.1, n: [-F.n[0], -F.n[1]], live: true, bal: true, attic: true, a: W(u0, y, dc), b: W(u1, y, dc), f: FL.f }; if (!old.length) throw new Error('no window code for the terrace of ' + H.id);
    H.wins.push(w); FL.hallWins.push(w); w.room = H.hallRoom ??= {}; H.terr = { dc, top: y + PH + 0.1, w };
    const o = W(0, 0, dc), cx = cell[0] / AT, cw = cell[2] / AT, cy = cell[1] / AT, chh = cell[3] / AT; doors.push({ id: H.id, kind: 'terrace', label: 'Terrace doors', name, o: [o[0], o[2]], r: [-F.r[0], -F.r[1]], n: [-F.n[0], -F.n[1]], u0: -u1, u1: -u0, y0: y + 0.02, y1, y, d: 0.06, uv: [w.code + cx, w.code + cx + cw, 1 - cy - chh, 1 - cy], col: [0.79, 0.75, 0.67], w });
    const lu = u1 + 0.42 < sM - 0.3 ? u1 + 0.42 : u0 - 0.42, l = W(lu, y + 2.0, dc + 0.14); lamps.push({ p: l, q: W(lu, y + 1.6, dc + 0.95), y, w: 1.5, d: 1.2, k: 1.5 }); box('metal', ...(u1 + 0.42 < sM - 0.3 ? [u1 + 0.41, u1 + 0.43] : [u0 - 0.43, u0 - 0.41]), y + 1.985, y + 2.005, dc, dc + 0.15, [1, 1, 1], 'tblrk');
    places.push({ id: H.id, name, H, F, y, s0: -sI, s1: sI, d0: dc, d1: dI, door: [u0, u1], ch: ch?.[1] ?? null, hotel: H.id === 'hotel' });
  }

  function skylight(H) {
    const { F, W, dir, Q, box } = kit(H), FL = H.floors[H.floors.length - 1], y = FL.y, R = FL.rooms.find(q => q.zone === 'B'), tn = H.roof.tan, e = H.roof.e, tv = 0.17, g = -1, sc = H.hw - 1.5 / tn - 0.34;
    // between two rafters (upfloor.mjs sets them 0.8 m apart), clear of what stands in the loft
    const nr = Math.max(1, Math.round((R.d1 - R.d0) / 0.8)), step = (R.d1 - R.d0) / nr, cl = i => { const d = R.d0 + (i + 0.5) * step; return R.hard.reduce((a, q) => a + Math.max(0, Math.min(q[1], g * sc + 0.75) - Math.max(q[0], g * sc - 0.45)) * Math.max(0, Math.min(q[3], d + 0.5) - Math.max(q[2], d - 0.5)), 0); };
    let bi = 1; for (let i = 1; i + 1 < nr; i++) if (cl(i) < cl(bi) - 0.01) bi = i; const dm = R.d0 + (bi + 0.5) * step, d0 = dm - step / 2 + 0.05, d1 = dm + step / 2 - 0.05, a0 = sc - 0.42, a1 = sc + 0.4;                                   // |s| from a0 (up the slope) to a1
    const Z = [g * sc - 0.45, g * sc + 0.8, dm - 0.5, dm + 0.5], off = q => q[1] < Z[0] || q[0] > Z[1] || q[3] < Z[2] || q[2] > Z[3]; R.hard = R.hard.filter(off); R.fit = R.fit.filter(f => { if (!f.w || f.k === 'frame') return true; const side = /s$/.test(f.face ?? ''), a = (side ? f.dp ?? f.w : f.w) / 2, b = (side ? f.w : f.dp ?? f.w) / 2; return off([f.s - a, f.s + a, f.d - b, f.d + b]); });
    H.sky = { g, a0, a1, d0, d1, sc, dm, y, R }; R.hard.push([g * sc - 0.3, g * sc + 0.62, dm - 0.3, dm + 0.3]);
    // the hole through the tiles
    const s0 = Math.min(g * a0, g * a1), s1 = Math.max(g * a0, g * a1), P = s => e + (H.hw - Math.abs(s)) * tn;
    recut(A, H, (m, q) => m === 'roof' && q[1] > s0 && q[0] < s1 && q[3] > d0 && q[2] < d1 && q[5] - q[4] > 0.05 && q[5] > P(a1), (m, T) => { const out = []; let c = T, h; if ((h = half(c, 1, 1, d0))) out.push(h); if (!(c = half(c, 1, -1, d0))) return out; if ((h = half(c, 1, -1, d1))) out.push(h); if (!(c = half(c, 1, 1, d1))) return out; if ((h = half(c, 0, 1, s0))) out.push(h); if (!(c = half(c, 0, -1, s0))) return out; if ((h = half(c, 0, -1, s1))) out.push(h); return out; });
    // its lead-grey iron frame, the lining through the roof's thickness, and the sash propped up on its stay (hinged at the top)
    const up = [g * tn, 1], l = Math.hypot(tn, 1), N = [up[0] / l, 1 / l], pt = (a, d, o) => [g * a + N[0] * o, P(a) + N[1] * o, d], IR = [1.7, 1.75, 1.8], LN = [1.3, 1.24, 1.1];
    const bar = (m, a, b, c, d, o0, o1, col) => { const q = (x, z, o) => pt(x, z, o); const f = [[[a, c], [b, c], [b, d], [a, d]]][0]; Q(m, q(...f[0], o1), q(...f[1], o1), q(...f[2], o1), q(...f[3], o1), col, [N[0], N[1], 0]); for (const [i, n] of [[0, [0, 0, -1]], [1, [g * 0.6, -0.8, 0]], [2, [0, 0, 1]], [3, [-g * 0.6, 0.8, 0]]]) Q(m, q(...f[i], o0), q(...f[i], o1), q(...f[(i + 1) % 4], o1), q(...f[(i + 1) % 4], o0), col, n); };
    bar('metal', a0 - 0.07, a0, d0 - 0.07, d1 + 0.07, 0, tv + 0.06, IR); bar('metal', a1, a1 + 0.07, d0 - 0.07, d1 + 0.07, 0, tv + 0.06, IR); bar('metal', a0, a1, d0 - 0.07, d0, 0, tv + 0.06, IR); bar('metal', a0, a1, d1, d1 + 0.07, 0, tv + 0.06, IR);
    const lin = (A0, A1, n) => Q('wood', pt(...A0, -0.24), pt(...A0, tv + 0.02), pt(...A1, tv + 0.02), pt(...A1, -0.24), LN, n); lin([a0, d0], [a1, d0], [0, 0, 1]); lin([a0, d1], [a1, d1], [0, 0, -1]); lin([a0, d0], [a0, d1], [g, -0.7, 0]); lin([a1, d0], [a1, d1], [-g, 0.7, 0]);
    // the sash, turned 62 degrees up about its top edge
    const an = 1.08, L = (a1 - a0) * l, c = Math.cos(an), s = Math.sin(an), T = [g / l, -tn / l], h0 = pt(a0, 0, tv + 0.07), sp = (t, d, o) => [h0[0] + (T[0] * c + N[0] * s) * t + (N[0] * c - T[0] * s) * o, h0[1] + (T[1] * c + N[1] * s) * t + (N[1] * c - T[1] * s) * o, d], sn = [N[0] * c - T[0] * s, N[1] * c - T[1] * s];
    const rail = (t0, t1, e0, e1) => { for (const [o, k] of [[0.035, 1], [0, -1]]) Q('metal', sp(t0, e0, o), sp(t1, e0, o), sp(t1, e1, o), sp(t0, e1, o), IR, [sn[0] * k, sn[1] * k, 0]); Q('metal', sp(t0, e0, 0), sp(t0, e0, 0.035), sp(t1, e0, 0.035), sp(t1, e0, 0), IR, [0, 0, -1]); Q('metal', sp(t0, e1, 0), sp(t0, e1, 0.035), sp(t1, e1, 0.035), sp(t1, e1, 0), IR, [0, 0, 1]); const E = [T[0] * c + N[0] * s, T[1] * c + N[1] * s]; Q('metal', sp(t1, e0, 0), sp(t1, e0, 0.035), sp(t1, e1, 0.035), sp(t1, e1, 0), IR, [E[0], E[1], 0]); };
    rail(0, 0.05, d0 - 0.03, d1 + 0.03); rail(L - 0.05, L, d0 - 0.03, d1 + 0.03); rail(0.05, L - 0.05, d0 - 0.03, d0 + 0.02); rail(0.05, L - 0.05, d1 - 0.02, d1 + 0.03); rail(0.05, L - 0.05, dm - 0.012, dm + 0.012);
    const foot = pt(a1 - 0.02, d1 - 0.05, tv + 0.02), tip = sp(L * 0.8, d1 - 0.05, 0); for (const k of [-1, 1]) Q('metal', [foot[0], foot[1], foot[2]], [tip[0], tip[1], tip[2]], [tip[0] + 0.014, tip[1] + 0.006, tip[2]], [foot[0] + 0.014, foot[1] + 0.006, foot[2]], IR, [0, 0, k]);
    places.push({ id: H.id, name: H.name + ', at the skylight', H, F, y, sky: true, s: g * sc, d: dm });
  }
}
// what stands on the terraces, for facade-plan.mjs: [kind, s, d, options] in the house's frame, clear of the doors and the chimney
export function terraceThings(p) {
  const w = p.d1 - p.d0, L = [], in_ = 0.24, far = p.d1 - 0.3, dr = (p.door[0] + p.door[1]) / 2, g = dr > 0 ? -1 : 1, K = ['bay', 'olive', 'gera', 'thyme', 'heather', 'gera', 'olive', 'bay'];
  for (let i = 0; i < (p.hotel ? 9 : 7); i++) { const s = p.s0 + 0.3 + (i + 0.5) * (p.s1 - p.s0 - 0.6) / (p.hotel ? 9 : 7) + ((i * 37) % 10 - 5) * 0.02; L.push(['pot', s, far, { k: K[(i + (p.hotel ? 3 : 0)) % 8], r: 0.13 + ((i * 53) % 7) * 0.009 }]); }
  for (const [s, d, k, r] of [[p.s0 + in_, p.d0 + 0.45, 'olive', 0.19], [p.s1 - in_, p.d0 + 0.5, 'bay', 0.18]]) L.push(['pot', s, d, { k, r }]);
  if (p.hotel) { L.push(['bistro', -2.6, p.d0 + 1.75], ['bistro', 2.7, p.d0 + 1.6, { flip: true }], ['bistro', g * 1.75, p.d0 + 3.35, { flip: g > 0 }], ['bistro', -g * 2.55, p.d0 + 3.3, { flip: g < 0 }]); }
  else L.push(['bistro', g * 2.35, p.d0 + 1.35, { flip: g > 0 }], ['rack', -g * 2.35, p.d0 + 1.75, { w: 1.4 }], ['can', g * 3.2, p.d0 + 2.0]);
  void w; return L;
}
