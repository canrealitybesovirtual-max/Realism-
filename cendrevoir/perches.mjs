// Cendrevoir: standing places out of the upper rooms. The iron balconies of the blocks whose first floor is lived in (uppers.mjs)
// get French doors that open: here (pure, called by build.mjs once the rooms are designed) one window of each front room is chosen,
// what stood before it is moved out of the way, the kit's painted pane is taken out of the town mesh (high.mjs hangs two leaves in
// its place) and the balcony gets a floor and rails you can lean on. Two houses in Rue des Jardins had only guards: they get small ones.
import { AT, CELL } from './kit.mjs';
const LONG = ['ilot-o-w.0', 'ilot-o-w.1', 'ilot-e-n.1', 'ilot-e-e.0', 'ilot-e-e.1'], SMALL = ['ilot-o-s.1', 'ilot-e-s.0'];
export const BD = 0.75, RAIL = 0.72;                                      // how far a balcony stands out, and where its rail runs

// take the triangles of one material out of the town mesh where every corner passes the test; returns their corners
export function pull(A, mat, test, uv = null) {
  const out = [];
  for (const b of A.parts.values()) { if (b.mat !== mat) continue; const keep = []; let hit = false;
    for (let i = 0; i < b.p.length; i += 9) { const q = b.p; if (test(q[i], q[i + 1], q[i + 2]) && test(q[i + 3], q[i + 4], q[i + 5]) && test(q[i + 6], q[i + 7], q[i + 8]) && (!uv || uv([b.u[i / 9 * 6], b.u[i / 9 * 6 + 1]]))) { hit = true; const v = i / 3; for (let k = v; k < v + 3; k++) out.push({ p: q.slice(k * 3, k * 3 + 3), u: b.u.slice(k * 2, k * 2 + 2), c: b.c.slice(k * 3, k * 3 + 3) }); } else keep.push(i / 9); }
    if (!hit) continue; for (const [k, n] of [['p', 9], ['n', 9], ['u', 6], ['c', 9]]) { const s = b[k], d = new Array(keep.length * n); keep.forEach((t, j) => { for (let m = 0; m < n; m++) d[j * n + m] = s[t * n + m]; }); b[k] = d; } A.tris -= (out.length / 3); }
  return out;
}

// wrought iron as the kit draws it: a metre high over a floor line from a to b (up to 2 m: one atlas cell)
export function grille(A, a, b, col, face) { const [cx, cy, cw, ch] = CELL.grille, w = Math.hypot(b[0] - a[0], b[2] - a[2]), u0 = cx / AT, u1 = (cx + Math.min(w * 32, cw)) / AT, v0 = 1 - (cy + ch) / AT, v1 = v0 + 32 / AT, up = p => [p[0], p[1] + 1, p[2]];
  A.triUV('kit', a, up(a), up(b), [u0, v0], [u0, v1], [u1, v1], col, face); A.triUV('kit', a, up(b), b, [u0, v0], [u1, v1], [u1, v0], col, face); }

export function openBalconies(A, cols, uppers, { balc, sills, hexRGB }) {
  const doors = [], seats = [], C = hexRGB;
  const fbox = (m, F, s0, s1, y0, y1, d0, d1, col, f) => { const Q = (a, b, c, d, n) => A.quad(m, F.W(...a), F.W(...b), F.W(...c), F.W(...d), col, n);
    if (f.includes('o')) Q([s0, y0, d1], [s0, y1, d1], [s1, y1, d1], [s1, y0, d1], F.out); if (f.includes('l')) Q([s0, y0, d0], [s0, y1, d0], [s0, y1, d1], [s0, y0, d1], F.L); if (f.includes('r')) Q([s1, y0, d0], [s1, y1, d0], [s1, y1, d1], [s1, y0, d1], F.R);
    if (f.includes('t')) Q([s0, y1, d0], [s1, y1, d0], [s1, y1, d1], [s0, y1, d1], [0, 1, 0]); if (f.includes('b')) Q([s0, y0, d0], [s1, y0, d0], [s1, y0, d1], [s0, y0, d1], [0, -1, 0]); };
  for (const H of uppers.values()) {
    const long = LONG.includes(H.plot); if (!long && !SMALL.includes(H.plot)) continue;
    const F = H.F, FL = H.floors[0], W = (s, y, d) => [F.o[0] + F.r[0] * s - F.n[0] * d, y, F.o[1] + F.r[1] * s - F.n[1] * d], y = FL.y, B = long ? balc.find(b => b.id === H.plot && b.f === 1) : null, yaw = Math.atan2(-F.r[1], F.r[0]);
    const sd = (px, pz) => [(px - F.o[0]) * F.r[0] + (pz - F.o[1]) * F.r[1], -((px - F.o[0]) * F.n[0] + (pz - F.o[1]) * F.n[1])];
    const col = (s0, s1, y0, y1, d0, d1) => { const c = W((s0 + s1) / 2, 0, (d0 + d1) / 2); cols.push({ t: 'box', c: [c[0], (y0 + y1) / 2, c[2]], h: [(s1 - s0) / 2, (y1 - y0) / 2, (d1 - d0) / 2], yaw, tag: 'balcony' }); };
    const FO = { o: F.o, r: F.r, n: F.n, W: (s, yy, d) => W(s, yy, -d), out: [F.n[0], 0, F.n[1]], inn: [-F.n[0], 0, -F.n[1]], R: [F.r[0], 0, F.r[1]], L: [-F.r[0], 0, -F.r[1]] };
    const opened = [];
    for (const R of FL.rooms) { if (R.zone !== 'F') continue;
      // the window with least standing before it; what does stand there finds another place in the house
      const zone = w => [w.u0 - 0.08, w.u1 + 0.08, 0.3, 1.3], over = (q, z) => Math.max(0, Math.min(q[1], z[1]) - Math.max(q[0], z[0])) * Math.max(0, Math.min(q[3], z[3]) - Math.max(q[2], z[2]));
      const best = R.wins.filter(w => w.wall === 'F' && w.french).map(w => [R.hard.reduce((a, q) => a + over(q, zone(w)), 0) + 0.02 * Math.abs((w.u0 + w.u1) / 2 - R.doors[0].u), w]).sort((a, b) => a[0] - b[0])[0]; if (!best) continue;
      const w = best[1], z = zone(w); w.bal = true; R.hard = R.hard.filter(q => over(q, z) < 0.004);
      R.fit = R.fit.filter(f => { if (f.k === 'rug' || f.k === 'frame' || !f.w) return true; const side = /s$/.test(f.face ?? ''), a = (side ? f.dp ?? f.w : f.w) / 2, b = (side ? f.w : f.dp ?? f.w) / 2; return over([f.s - a, f.s + a, f.d - b, f.d + b], z) < 0.004; });
      const at = (x, yy, zz, e = 0.03) => { const [s, d] = sd(x, zz); return s > w.u0 - e && s < w.u1 + e && yy > w.y0 - e && yy < w.y1 + e ? d : null; };
      const pane = pull(A, 'kit', (x, yy, zz) => { const d = at(x, yy, zz); return d !== null && Math.abs(d - w.rd) < 0.004; }), us = pane.map(v => v.u[0]), vs = pane.map(v => v.u[1]); if (!pane.length) throw new Error('no pane at ' + H.id);
      const lo = pane.reduce((a, v) => sd(v.p[0], v.p[2])[0] < sd(a.p[0], a.p[2])[0] ? v : a), mn = Math.min(...us), mx = Math.max(...us), flip = lo.u[0] > (mn + mx) / 2;
      doors.push({ id: H.id, kind: 'french', name: H.name + ', the balcony', o: F.o, r: F.r, n: F.n, u0: w.u0, u1: w.u1, y0: w.y0, y1: w.y1, y, d: w.rd, uv: [flip ? mx : mn, flip ? mn : mx, Math.min(...vs), Math.max(...vs)], col: pane[0].c, w });
      opened.push([w.u0, w.u1]); if (long) continue;
      // Rue des Jardins: the guard goes, a stone slab on two corbels takes its place, with the blocks' own ironwork
      const [gx, gy, gw, gh] = CELL.grille, gu = u => u[0] > gx / AT - 1e-4 && u[0] < (gx + gw) / AT + 1e-4 && u[1] < 1 - gy / AT + 1e-4 && u[1] > 1 - (gy + gh) / AT - 1e-4, low = (x, yy, zz) => { const d = at(x, yy, zz, 0.06); return d !== null && d < 0 && yy < w.y0 + 1.02; };
      pull(A, 'kit', low, gu); pull(A, 'metal', low);
      const S = sills.find(q => q.id === H.plot && q.f === 1 && q.guard && Math.abs(q.s0 - w.u0) < 0.05 && q.o[0] === F.o[0]) ?? sills.find(q => q.id === H.plot && q.f === 1 && q.guard && Math.abs((q.s0 + q.s1) / 2 - (w.u0 + w.u1) / 2) < 0.1); if (S) S.guard = false;
      const m = (w.u0 + w.u1) / 2, s0 = m - 1.15, s1 = m + 1.15, ST = C('#d0c4ac'), G = C('#2a2d30'); fbox('stone', FO, s0, s1, y - 0.16, y, 0, BD, ST, 'olrtb');
      for (const s of [m - 0.72, m + 0.72]) for (const [a, dd] of [[0.16, 0.56], [0.32, 0.34], [0.48, 0.16]]) fbox('stone', FO, s - 0.09, s + 0.09, y - a - 0.16, y - a, 0, dd, ST, 'olrb');
      for (const [a, b] of [[s0, m], [m, s1]]) for (const f of [FO.out, FO.inn]) grille(A, FO.W(a, y, RAIL), FO.W(b, y, RAIL), G, f); for (const s of [s0, s1]) { for (const f of [FO.R, FO.L]) grille(A, FO.W(s, y, 0), FO.W(s, y, RAIL), G, f); fbox('metal', FO, s - 0.02, s + 0.02, y + 0.97, y + 1.02, 0, BD, [1, 1, 1], 'olrtb'); }
      fbox('metal', FO, s0, s1, y + 0.97, y + 1.02, 0.7, 0.75, [1, 1, 1], 'olrtb');
      const o = W(m, 0, 0); balc.push({ id: H.plot, o: [o[0], o[2]], r: F.r, n: F.n, s0: -1.15, s1: 1.15, y, f: 1, front: true, small: true, open: [[w.u0 - m, w.u1 - m]] }); rail(s0, s1); }
    if (long) { B.open = opened; rail(B.s0, B.s1); }
    // a floor and rails as high as they look (and a little higher: nobody climbs over)
    function rail(s0, s1) { col(s0, s1, y - 0.16, y, -BD, 0); col(s0, s1, y, y + 1.15, -BD, -RAIL + 0.03); col(s0 - 0.03, s0 + 0.03, y, y + 1.15, -BD, 0); col(s1 - 0.03, s1 + 0.03, y, y + 1.15, -BD, 0); }
  }
  return { doors, seats };
}

// the folding chair of each bistro set on a balcony you can walk onto (facades.mjs draws it: the chair's back away from its table)
export function bistroSeats(L, balc) {
  return L.balcony.filter(b => b.kind === 'bistro' && (b.terr || balc.some(q => q.open && q.o[0] === b.F.o[0] && q.o[1] === b.F.o[1] && q.y === b.y))).map(b => { const f = b.flip ? -1 : 1, F = b.F, s = b.s - f * 0.24, a = 0.25, fx = f * Math.cos(a), fz = Math.sin(a);
    return { p: [F.o[0] + F.r[0] * s + F.n[0] * 0.34, F.o[1] + F.r[1] * s + F.n[1] * 0.34], y: b.y, h: 0.46, face: [F.r[0] * fx + F.n[0] * fz, F.r[1] * fx + F.n[1] * fz], half: 0, kind: 'folding chair', id: null, open: true }; });
}
