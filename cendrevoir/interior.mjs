// Cendrevoir interiors (step 9): the room behind a shopfront, built from INTERIORS in plan.mjs.
// The plot's ground floor is hollow: wainscoted plaster walls, cement-tile floor, an oak-beamed ceiling; the shopfront
// glazing (kit.mjs) is the front wall. Light is baked into the vertex colours (unlit materials, PS1 style): daylight
// through the shop window falling off into the room, warm pools under the pendant globes, darker corners.
// Everything sits in its own bucket chunk ('in:<id>') so the game can count and cull it apart from the town.
import * as P from './plan.mjs';

const UP = [0, 1, 0], DOWN = [0, -1, 0], WH = [1, 1, 1];

export function buildInterior(A, cols, I, S, H) {
  if (!S) return null;
  const { F, h, p } = S, C = x => H.hexRGB(x), mulc = (c, k) => c.map(v => v * k), CH = 'in:' + I.id;
  const y0 = S.floor, yc = S.ceil - y0;                                   // floor (absolute), ceiling height above it
  const sA = -(F.hw - I.wall), sB = F.hw - I.wall;
  const depth = Math.abs(F.n[0] * p.ux + F.n[1] * p.uz) > 0.5 ? 2 * p.hw : 2 * p.hd;
  const dF = 0.14, dB = depth - I.wall;                                  // inner face of the shopfront, back wall
  const W = (s, y, d) => F.W(s, y0 + y, -d);
  const dir = (ns, ny, nd) => [F.r[0] * ns - F.n[0] * nd, ny, F.r[1] * ns - F.n[1] * nd];
  // ------------------------------------------------ baked light
  const win = { s0: h.s0, s1: h.s1, y0: Math.max(0, h.y0 - y0), y1: h.y1 - y0, d: 0.1 };
  const patches = []; for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
    const ws = win.s0 + (i + 0.5) * (win.s1 - win.s0) / 8, wy = win.y0 + (j + 0.5) * (win.y1 - win.y0) / 3;
    patches.push([ws, wy, (win.s1 - win.s0) / 8 * (win.y1 - win.y0) / 3]);
  }
  const LAMPY = yc - 1.15, lamps = I.lamps.map(([s, d]) => [s, LAMPY, d]);
  const planes = [[0, 1], [1, -1], [2, 1], [2, -1], [3, 1], [3, -1]];
  function shade(v, nx, ny, nz) {
    const ox = v[0] - F.o[0], oz = v[2] - F.o[1];
    const s = ox * F.r[0] + oz * F.r[1], d = -(ox * F.n[0] + oz * F.n[1]), y = v[1] - y0;
    const ns = nx * F.r[0] + nz * F.r[1], nd = -(nx * F.n[0] + nz * F.n[1]);
    let day = 0;
    for (const [ws, wy, a] of patches) {
      const ls = ws - s, ly = wy - y, ld = win.d - d, l2 = ls * ls + ly * ly + ld * ld, l = Math.sqrt(l2);
      const cp = (ns * ls + ny * ly + nd * ld) / l, cw = (d - win.d) / l;
      if (cp > 0 && cw > 0) day += a * cp * cw / (Math.PI * Math.max(l2, 0.15));
    }
    let lamp = 0;
    for (const [ls0, ly0, ld0] of lamps) {
      const ls = ls0 - s, ly = ly0 - y, ld = ld0 - d, l2 = ls * ls + ly * ly + ld * ld, l = Math.sqrt(l2);
      const c = (ns * ls + ny * ly + nd * ld) / l; if (c > 0) lamp += 0.55 * c / Math.max(l2, 0.25);
    }
    let ao = 1;
    const dist = [y, yc - y, s - sA, sB - s, d - dF, dB - d];
    for (const q of dist) if (q > 0.03) ao *= 1 - 0.3 * Math.exp(-q / 0.24);
    ao *= 0.82 + 0.18 * Math.min(1, y / 0.6);                            // low surfaces see less of the room
    const amb = 0.2 * ao, dl = Math.min(day, 1.4) * 1.7;
    return [amb * 1.0 + dl * 0.9 + lamp * 1.0, amb * 0.92 + dl * 0.95 + lamp * 0.8, amb * 0.8 + dl * 1.0 + lamp * 0.56];
  }
  A.shade = shade;
  // ------------------------------------------------ geometry helpers (object frame T: x across, z forward, turned by a)
  const ID = { s: 0, d: 0, a: 0 };
  const PT = (T, x, y, z) => { const c = Math.cos(T.a), sn = Math.sin(T.a); return W(T.s + x * c - z * sn, y, T.d + x * sn + z * c); };
  const DT = (T, x, y, z) => { const c = Math.cos(T.a), sn = Math.sin(T.a); return dir(x * c - z * sn, y, x * sn + z * c); };
  const quad = (mat, a, b, c, d, col, face) => A.quad(mat, a, b, c, d, col, face, CH);
  // a box in the frame; faces: t b, x X (-x +x), z Z (-z +z)
  function box(T, mat, x0, x1, ya, yb, z0, z1, col, faces = 'tbxXzZ') {
    if (x1 - x0 < 1e-4 || yb - ya < 1e-4 || z1 - z0 < 1e-4) return;
    const P_ = (x, y, z) => PT(T, x, y, z);
    if (faces.includes('t')) quad(mat, P_(x0, yb, z0), P_(x1, yb, z0), P_(x1, yb, z1), P_(x0, yb, z1), col, UP);
    if (faces.includes('b')) quad(mat, P_(x0, ya, z0), P_(x1, ya, z0), P_(x1, ya, z1), P_(x0, ya, z1), col, DOWN);
    if (faces.includes('x')) quad(mat, P_(x0, ya, z0), P_(x0, yb, z0), P_(x0, yb, z1), P_(x0, ya, z1), col, DT(T, -1, 0, 0));
    if (faces.includes('X')) quad(mat, P_(x1, ya, z0), P_(x1, yb, z0), P_(x1, yb, z1), P_(x1, ya, z1), col, DT(T, 1, 0, 0));
    if (faces.includes('z')) quad(mat, P_(x0, ya, z0), P_(x0, yb, z0), P_(x1, yb, z0), P_(x1, ya, z0), col, DT(T, 0, 0, -1));
    if (faces.includes('Z')) quad(mat, P_(x0, ya, z1), P_(x0, yb, z1), P_(x1, yb, z1), P_(x1, ya, z1), col, DT(T, 0, 0, 1));
  }
  // an n-sided upright cylinder or frustum in the frame (r0 at ya, r1 at yb)
  function cyl(T, mat, x, z, r0, r1, ya, yb, n, col, caps = 't') {
    const ring = (r, y) => Array.from({ length: n }, (_, k) => { const t = (k + 0.5) / n * Math.PI * 2; return PT(T, x + Math.cos(t) * r, y, z + Math.sin(t) * r); });
    const a = ring(r0, ya), b = ring(r1, yb), c0 = PT(T, x, ya, z), c1 = PT(T, x, yb, z);
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n, t = (k + 1) / n * Math.PI * 2;
      if (r0 > 1e-4 || r1 > 1e-4) quad(mat, a[k], b[k], b[k2], a[k2], col, DT(T, Math.cos(t), 0, Math.sin(t)));
      if (caps.includes('t') && r1 > 1e-4) A.tri(mat, c1, b[k], b[k2], col, UP, CH);
      if (caps.includes('b') && r0 > 1e-4) A.tri(mat, c0, a[k], a[k2], col, DOWN, CH);
    }
  }
  // a large flat rectangle subdivided so the baked light has vertices to sit on (origin, two edge vectors, all local)
  function grid(mat, o, u, v, col, face, step = 0.5) {
    const lu = Math.hypot(...u), lv = Math.hypot(...v), nu = Math.max(1, Math.ceil(lu / step)), nv = Math.max(1, Math.ceil(lv / step));
    const L = (i, j) => W(o[0] + u[0] * i / nu + v[0] * j / nv, o[1] + u[1] * i / nu + v[1] * j / nv, o[2] + u[2] * i / nu + v[2] * j / nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) quad(mat, L(i, j), L(i + 1, j), L(i + 1, j + 1), L(i, j + 1), col, face);
  }
  // a quad with its own texture coordinates (wainscot panels, the chalkboard)
  function uvq(mat, a, b, c, d, ta, tb, tc, td, col, face) { A.triUV(mat, a, b, c, ta, tb, tc, col, face, CH); A.triUV(mat, a, c, d, ta, tc, td, col, face, CH); }
  const colL = (s0, s1, ya, yb, d0, d1, tag) => { const c = W((s0 + s1) / 2, 0, (d0 + d1) / 2); H.colBox(cols, c[0], c[2], F.r[0], F.r[1], (s1 - s0) / 2, (d1 - d0) / 2, y0 + ya, y0 + yb, tag); };
  const colT = (T, x0, x1, ya, yb, z0, z1, tag) => { const c = PT(T, (x0 + x1) / 2, 0, (z0 + z1) / 2), ux = DT(T, 1, 0, 0); H.colBox(cols, c[0], c[2], ux[0], ux[2], (x1 - x0) / 2, (z1 - z0) / 2, y0 + ya, y0 + yb, tag); };

  // ------------------------------------------------ the shell
  const WALL = C('#e9dcc0'), CEIL = C('#e2d4b6'), OAK = [1.9, 1.6, 1.35], PAINT = C('#33493f'), BRASS = C('#b8923e'), ZINC = [1, 1, 1];
  grid('i_floor', [sA, 0, dF], [sB - sA, 0, 0], [0, 0, dB - dF], WH, UP);
  grid('i_wall', [sA, yc, dF], [sB - sA, 0, 0], [0, 0, dB - dF], CEIL, DOWN);
  // the walls: each a plane with door holes; lower part wainscot panels, dado rail, skirting; plaster above
  const wn = I.wainscot;
  function wall(key, holes) {
    // key: n (s = sA, faces +s), s (s = sB, faces -s), k (d = dB, faces -d)
    const along = key === 'k' ? [sA, sB] : [dF, dB];
    const at = (u, y, off = 0) => key === 'k' ? W(u, y, dB - off) : W(key === 'n' ? sA + off : sB - off, y, u);
    const face = key === 'k' ? dir(0, 0, -1) : key === 'n' ? dir(1, 0, 0) : dir(-1, 0, 0);
    const cuts = [...new Set([along[0], along[1], ...holes.flatMap(o => [o.u0, o.u1])])].sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const u0 = cuts[i], u1 = cuts[i + 1], hole = holes.find(o => o.u0 <= u0 + 1e-6 && o.u1 >= u1 - 1e-6);
      const yLo = hole ? hole.y1 : 0;
      // plaster from the wainscot (or the door head) to the ceiling, in 0.5 m cells
      for (let u = u0; u < u1 - 1e-6; u += 0.5) { const ue = Math.min(u1, u + 0.5);
        for (let y = Math.max(yLo, wn); y < yc - 1e-6; y += 0.6) { const ye = Math.min(yc, y + 0.6); quad('i_wall', at(u, y), at(u, ye), at(ue, ye), at(ue, y), WALL, face); } }
      if (hole) { if (hole.y1 < wn) { for (let u = u0; u < u1 - 1e-6; u += 0.5) { const ue = Math.min(u1, u + 0.5); quad('i_wall', at(u, hole.y1), at(u, wn), at(ue, wn), at(ue, hole.y1), WALL, face); } } continue; }
      // wainscot: two panels a metre, texture spans the whole wainscot height
      for (let u = u0; u < u1 - 1e-6; u += 0.5) { const ue = Math.min(u1, u + 0.5);
        uvq('i_panel', at(u, 0), at(u, wn), at(ue, wn), at(ue, 0), [u, 0], [u, 1], [ue, 1], [ue, 0], OAK, face); }
      const T = key === 'k' ? { s: 0, d: dB, a: 0 } : { s: key === 'n' ? sA : sB, d: 0, a: Math.PI / 2 * (key === 'n' ? 1 : -1) };
      // dado rail and skirting as thin boxes (frame x along the wall, -z into the room)
      const xs = key === 's' ? [-u1, -u0] : [u0, u1];
      box(T, 'i_wood', xs[0], xs[1], wn - 0.03, wn + 0.03, -0.04, 0, OAK, 'tbz');
      box(T, 'i_wood', xs[0], xs[1], 0, 0.12, -0.025, 0, mulc(OAK, 0.7), 'tz');
    }
    return at;
  }
  // doors in the side / back walls: a painted panelled leaf with an architrave and a plate
  const sideDoors = I.doors.map(o => ({ ...o, key: o.wall === 'back' ? 'k' : o.wall === 'right' ? 's' : 'n', u: o.wall === 'back' ? o.s : o.d }));
  for (const key of ['n', 's', 'k']) wall(key, sideDoors.filter(o => o.key === key).map(o => ({ u0: o.u - o.w / 2, u1: o.u + o.w / 2, y1: o.h })));
  for (const o of sideDoors) {
    const T = o.key === 'k' ? { s: o.u, d: dB, a: 0 } : o.key === 's' ? { s: sB, d: o.u, a: -Math.PI / 2 } : { s: sA, d: o.u, a: Math.PI / 2 };
    const w2 = o.w / 2, leaf = C('#c9bfa4');
    box(T, 'i_wood', -w2, w2, 0, o.h, 0.05, 0.09, leaf, 'z');                                // the leaf, set back in its lining
    box(T, 'i_wood', -w2, -w2 + 0.0001, 0, o.h, 0, 0.09, leaf, 'X'); box(T, 'i_wood', w2 - 0.0001, w2, 0, o.h, 0, 0.09, leaf, 'x');
    box(T, 'i_wood', -w2, w2, o.h - 0.0001, o.h, 0, 0.09, leaf, 'b');
    for (const [a, b] of [[0.15, 0.9], [1.05, o.h - 0.15]]) box(T, 'i_wood', -w2 + 0.12, w2 - 0.12, a, b, 0.035, 0.05, mulc(leaf, 0.85), 'zxXtb');   // panels
    box(T, 'i_wood', -w2 - 0.08, -w2, 0, o.h + 0.08, -0.025, 0, mulc(leaf, 0.95), 'zxXt'); box(T, 'i_wood', w2, w2 + 0.08, 0, o.h + 0.08, -0.025, 0, mulc(leaf, 0.95), 'zxXt');
    box(T, 'i_wood', -w2 - 0.08, w2 + 0.08, o.h, o.h + 0.08, -0.025, 0, mulc(leaf, 0.95), 'ztb');
    box(T, 'i_plain', w2 - 0.14, w2 - 0.06, 0.98, 1.02, 0.015, 0.05, BRASS, 'zxXtb');      // handle
    box(T, 'i_plain', -0.12, 0.12, 1.55, 1.65, 0.03, 0.035, C('#2b2b2b'), 'z');            // name plate (CUISINE / WC)
    if (o.sign === 'CUISINE') box(T, 'i_plain', -0.16, 0.16, 1.2, 1.5, 0.028, 0.032, C('#1e2a30'), 'z');   // the kitchen door's window
  }
  // the inner face of the shopfront: plaster above the glazing, the stallriser's back with a window board, mullion backs
  const yS = S.yS - y0, yT = S.yT - y0, yTop = h.y1 - y0;
  for (let s = sA; s < sB - 1e-6; s += 0.5) { const se = Math.min(sB, s + 0.5);
    for (let y = yTop; y < yc - 1e-6; y += 0.6) { const ye = Math.min(yc, y + 0.6); quad('i_wall', W(s, y, dF), W(s, ye, dF), W(se, ye, dF), W(se, y, dF), WALL, dir(0, 0, 1)); } }
  quad('i_wall', W(sA, 0, dF), W(sA, yTop, dF), W(h.s0, yTop, dF), W(h.s0, 0, dF), WALL, dir(0, 0, 1));
  quad('i_wall', W(h.s1, 0, dF), W(h.s1, yTop, dF), W(sB, yTop, dF), W(sB, 0, dF), WALL, dir(0, 0, 1));
  box(ID, 'i_wood', h.s0, h.s1, yTop - 0.02, yTop, dF - 0.04, dF + 0.04, mulc(PAINT, 1.2), 'b');
  for (const [a, b] of S.spans) {
    quad('i_wood', W(a, 0, dF), W(a, yS, dF), W(b, yS, dF), W(b, 0, dF), mulc(PAINT, 1.3), dir(0, 0, 1));
    box(ID, 'i_wood', a, b, yS - 0.03, yS, dF - 0.04, dF + 0.18, OAK, 'tZ');                // window board
    const n = Math.max(1, Math.round((b - a) / 1.3));
    for (let k = 1; k < n; k++) { const s = a + (b - a) * k / n; box(ID, 'i_wood', s - 0.035, s + 0.035, yS, yT, 0.1, dF + 0.01, mulc(PAINT, 1.3), 'Zxz'); }
  }
  box(ID, 'i_wood', h.s0, h.s1, yT, yT + 0.06, 0.1, dF + 0.01, mulc(PAINT, 1.3), 'Zb');   // transom bar
  for (const s of [S.ds0 - 0.05, S.ds1]) box(ID, 'i_wood', s, s + 0.05, 0, yT, 0.1, dF + 0.01, mulc(PAINT, 1.3), 'Zxz');
  // the ceiling: oak joists across the room
  const bm = I.beams;
  for (let d = dF + 0.6; d < dB - 0.3; d += bm.step) box(ID, 'i_wood', sA, sB, yc - bm.h, yc, d - bm.w / 2, d + bm.w / 2, mulc(OAK, 0.75), 'bzZ');
  // structure colliders: solid upper floors, the floor slab, the walls (the shopfront: glass with a door gap)
  H.colBox(cols, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, y0 + yc, S.e, 'building ' + p.id + ' (upper floors)');
  H.colBox(cols, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, S.y0, y0, 'building ' + p.id + ' (floor)');
  colL(-F.hw, sA, 0, yc, 0, depth, 'cafe wall'); colL(sB, F.hw, 0, yc, 0, depth, 'cafe wall'); colL(sA, sB, 0, yc, dB, depth, 'cafe wall');
  colL(sA, S.ds0 - 0.05, 0, yc, 0.06, dF + 0.02, 'shop window'); colL(S.ds1 + 0.05, sB, 0, yc, 0.06, dF + 0.02, 'shop window');
  colL(S.ds0 - 0.05, S.ds1 + 0.05, yT, yc, 0.06, dF + 0.02, 'shop door head');

  // ------------------------------------------------ the bar: zinc counter with a panelled front, brass foot rail
  const ct = I.counter, cd0 = ct.d, cd1 = ct.d + ct.deep, cs0 = ct.s[0], cs1 = ct.s[1];
  box(ID, 'i_wood', cs0, cs1, 0, ct.h - 0.05, cd0 + 0.04, cd1, mulc(OAK, 0.8), 'X');
  for (let s = cs0; s < cs1 - 1e-6; s += 0.5) { const se = Math.min(cs1, s + 0.5);
    uvq('i_panel', W(s, 0, cd0 + 0.04), W(s, ct.h - 0.05, cd0 + 0.04), W(se, ct.h - 0.05, cd0 + 0.04), W(se, 0, cd0 + 0.04), [s, 0], [s, 1], [se, 1], [se, 0], mulc(OAK, 0.85), dir(0, 0, -1)); }
  box(ID, 'i_zinc', cs0, cs1 + 0.04, ct.h - 0.05, ct.h, cd0 - 0.02, cd1, ZINC, 'tbzX');
  box(ID, 'i_plain', cs0, cs1, 0.17, 0.21, cd0 - 0.16, cd0 - 0.12, BRASS, 'tz');
  for (let s = cs0 + 0.3; s < cs1; s += 1.4) box(ID, 'i_plain', s - 0.015, s + 0.015, 0.0, 0.19, cd0 - 0.15, cd0 + 0.04, BRASS, 'xXz');
  colL(cs0, cs1 + 0.04, 0, ct.h, cd0 - 0.02, cd1, 'counter');
  // the pastry case: zinc base, slanted glass front, a glass tier, pastries on both
  const pc = I.pastryCase, py = ct.h, pz0 = cd0 + 0.02, pz1 = pz0 + pc.deep;
  box(ID, 'i_zinc', pc.s[0], pc.s[1], py, py + 0.05, pz0, pz1, ZINC, 'tzxX');
  const gq = (a, b, c, d) => A.quad('glazing', W(...a), W(...b), W(...c), W(...d), WH, null, CH);
  gq([pc.s[0], py + 0.05, pz0], [pc.s[0], py + pc.h, pz0 + 0.22], [pc.s[1], py + pc.h, pz0 + 0.22], [pc.s[1], py + 0.05, pz0]);
  gq([pc.s[0], py + pc.h, pz0 + 0.22], [pc.s[0], py + pc.h, pz1], [pc.s[1], py + pc.h, pz1], [pc.s[1], py + pc.h, pz0 + 0.22]);
  for (const s of pc.s) gq([s, py + 0.05, pz0], [s, py + pc.h, pz0 + 0.22], [s, py + pc.h, pz1], [s, py + 0.05, pz1]);
  gq([pc.s[0], py + 0.25, pz0 + 0.14], [pc.s[0], py + 0.25, pz1], [pc.s[1], py + 0.25, pz1], [pc.s[1], py + 0.25, pz0 + 0.14]);
  box(ID, 'i_plain', pc.s[0], pc.s[1], py + pc.h, py + pc.h + 0.02, pz0 + 0.22, pz1, BRASS, 'tz');
  const pastries = ['croissant', 'painchoc', 'tarte:#d8a850', 'tarte:#a8283a', 'kouglof', 'eclair', 'macarons', 'tarte:#e2cc4a', 'croissant', 'kouglof'];
  let k = 0;
  for (const [yy, zz] of [[py + 0.05, pz0 + 0.22], [py + 0.25, pz0 + 0.34]]) for (let s = pc.s[0] + 0.18; s < pc.s[1] - 0.12; s += 0.42) pastry(pastries[k++ % pastries.length], { s, d: zz, a: 0.15 * Math.sin(k * 2.3) }, yy);
  function pastry(kind, T, yy) {
    const plate = () => cyl(T, 'i_plain', 0, 0, 0.15, 0.16, yy, yy + 0.008, 10, C('#eeeae2'));
    const yb = yy + 0.008;
    if (kind === 'croissant') { plate(); for (const dx of [-0.07, 0.07]) { const T2 = { s: T.s, d: T.d + dx * 0.4, a: T.a };
        box(T2, 'i_plain', dx - 0.045, dx + 0.045, yb, yb + 0.045, -0.035, 0.035, C('#c27a34'), 'tbxXzZ'); box(T2, 'i_plain', dx - 0.09, dx - 0.045, yb, yb + 0.03, 0.0, 0.05, C('#b06a2c'), 'txXzZ'); box(T2, 'i_plain', dx + 0.045, dx + 0.09, yb, yb + 0.03, 0.0, 0.05, C('#b06a2c'), 'txXzZ'); } }
    else if (kind === 'painchoc') { plate(); for (const dx of [-0.06, 0.06]) { box(T, 'i_plain', dx - 0.05, dx + 0.05, yb, yb + 0.04, -0.07, 0.07, C('#bd7c3a'), 'txXzZ'); box(T, 'i_plain', dx - 0.05, dx + 0.05, yb + 0.04, yb + 0.042, -0.03, -0.01, C('#3a2418'), 't'); } }
    else if (kind.startsWith('tarte')) { cyl(T, 'i_plain', 0, 0, 0.13, 0.12, yy, yy + 0.03, 12, C('#c99a5a'), 't'); cyl(T, 'i_plain', 0, 0, 0.11, 0.11, yy + 0.03, yy + 0.034, 12, C(kind.slice(6)), 't');
      for (let a = 0; a < 6; a++) { const t = a / 6 * Math.PI * 2; box({ s: T.s, d: T.d, a: t }, 'i_plain', -0.004, 0.004, yy + 0.034, yy + 0.036, 0.0, 0.11, C('#7a5a30'), 't'); } }
    else if (kind === 'kouglof') { plate(); cyl(T, 'i_plain', 0, 0, 0.1, 0.06, yb, yb + 0.1, 10, C('#a86c36'), 't'); cyl(T, 'i_plain', 0, 0, 0.061, 0.03, yb + 0.1, yb + 0.115, 10, C('#f2eee6'), 't'); }
    else if (kind === 'eclair') { plate(); for (const dz of [-0.06, 0, 0.06]) { box(T, 'i_plain', -0.07, 0.07, yb, yb + 0.03, dz - 0.016, dz + 0.016, C('#c98c48'), 'xXzZ'); box(T, 'i_plain', -0.07, 0.07, yb + 0.03, yb + 0.036, dz - 0.016, dz + 0.016, C('#4a2a1a'), 'txXzZ'); } }
    else if (kind === 'macarons') { plate(); ['#e7a3b6', '#a8d0a0', '#e8d27a', '#c8a2d8', '#8a5a3a', '#f0c0a0'].forEach((c, i) => cyl(T, 'i_plain', -0.1 + (i % 3) * 0.1, i < 3 ? -0.05 : 0.05, 0.03, 0.03, yb, yb + 0.03, 8, C(c), 't')); }
  }
  // price cards along the case
  for (let s = pc.s[0] + 0.18; s < pc.s[1] - 0.12; s += 0.42) box(ID, 'i_plain', s - 0.04, s + 0.04, py + 0.06, py + 0.1, pz0 + 0.09, pz0 + 0.1, C('#f4f0e6'), 'z');
  // till and a stack of cups on the counter
  box(ID, 'i_plain', 1.3, 1.65, ct.h, ct.h + 0.12, cd0 + 0.15, cd0 + 0.5, C('#26292c'), 'tzxXZ');
  box(ID, 'i_plain', 1.33, 1.62, ct.h + 0.12, ct.h + 0.24, cd0 + 0.38, cd0 + 0.42, C('#1a2a30'), 'tzZxX');
  for (let i = 0; i < 4; i++) cyl(ID, 'i_plain', 0.6, cd0 + 0.3, 0.04, 0.045, ct.h + i * 0.05, ct.h + i * 0.05 + 0.05, 8, C('#f2efe8'), 't');
  box(ID, 'i_plain', -1.2, -0.7, ct.h, ct.h + 0.015, cd0 + 0.2, cd0 + 0.5, C('#8a6a3a'), 'tzxXZ');            // bread board
  box({ s: -0.95, d: cd0 + 0.35, a: 0.3 }, 'i_plain', -0.33, 0.33, ct.h + 0.015, ct.h + 0.065, -0.03, 0.03, C('#c58a42'), 'txXzZ');   // baguette

  // ------------------------------------------------ the back bar: counter, espresso machine, grinder, bottle shelves
  const bb = I.backbar;
  box(ID, 'i_wood', sA, cs1 - 0.2, 0, bb.h - 0.04, bb.d, dB, mulc(OAK, 0.7), 'zX');
  box(ID, 'i_zinc', sA, cs1 - 0.2, bb.h - 0.04, bb.h, bb.d - 0.03, dB, ZINC, 'tzX');
  colL(sA, cs1 - 0.2, 0, bb.h, bb.d - 0.03, dB, 'back bar');
  const em = { s: -1.6, d: bb.d + 0.35, a: Math.PI }, yb = bb.h;
  box(em, 'i_zinc', -0.4, 0.4, yb, yb + 0.42, -0.24, 0.22, [1.7, 1.7, 1.75], 'tzZxX');
  box(em, 'i_plain', -0.42, 0.42, yb + 0.42, yb + 0.44, -0.26, 0.24, C('#8a2a24'), 'tzZxX');
  for (const x of [-0.22, 0.22]) { cyl(em, 'i_zinc', x, 0.27, 0.035, 0.035, yb + 0.2, yb + 0.3, 8, [1.6, 1.6, 1.6], 'b'); box(em, 'i_plain', x - 0.015, x + 0.015, yb + 0.19, yb + 0.22, 0.27, 0.45, C('#1a1a1a'), 'tbxXZ'); }
  for (let i = 0; i < 6; i++) cyl(em, 'i_plain', -0.3 + i * 0.12, 0, 0.035, 0.04, yb + 0.44, yb + 0.5, 8, C('#f2efe8'), 't');
  box(em, 'i_plain', -0.35, 0.35, yb, yb + 0.02, 0.22, 0.34, C('#2a2a2a'), 'tZxX');
  const gr = { s: -0.6, d: bb.d + 0.3, a: 0 };
  box(gr, 'i_plain', -0.09, 0.09, yb, yb + 0.32, -0.1, 0.1, C('#2a2c2e'), 'tzZxX'); cyl(gr, 'i_plain', 0, 0, 0.07, 0.11, yb + 0.32, yb + 0.5, 8, C('#4a3022'), 't');
  for (const [i, sy] of bb.shelves.entries()) {
    box(ID, 'i_wood', sA + 0.4, cs1 - 0.6, sy - 0.03, sy, dB - 0.25, dB, OAK, 'tbz');
    const bc = ['#2e5a34', '#7a4a1a', '#c8d4c8', '#5a1a22', '#2e5a34', '#9a6a22', '#3a4a6a', '#d0c49a'];
    for (let s = sA + 0.55, j = 0; s < cs1 - 0.7; s += 0.15, j++) {
      if ((j + i * 3) % 7 === 5) continue;
      const tall = i < 2 ? 0.26 + ((j * 7 + i) % 3) * 0.03 : 0.11;
      if (i < 2) { cyl({ s, d: dB - 0.12, a: 0 }, 'i_plain', 0, 0, 0.035, 0.035, sy, sy + tall, 6, C(bc[(j + i) % bc.length]), ''); cyl({ s, d: dB - 0.12, a: 0 }, 'i_plain', 0, 0, 0.035, 0.012, sy + tall, sy + tall + 0.07, 6, C(bc[(j + i) % bc.length]), 't'); }
      else cyl({ s, d: dB - 0.12, a: 0 }, 'i_plain', 0, 0, 0.03, 0.035, sy, sy + tall, 6, C('#c8d4d0'), 't');
    }
  }

  // ------------------------------------------------ the banquette and its mirror
  const bq = I.banquette, LEATHER = C('#6a2422');
  box(ID, 'i_wood', sA, sA + bq.deep, 0, 0.2, bq.d[0], bq.d[1], mulc(OAK, 0.6), 'Xzt');
  box(ID, 'i_plain', sA, sA + bq.deep, 0.2, bq.seat, bq.d[0], bq.d[1], LEATHER, 'tXzZ');
  { const b0 = W(sA + 0.02, bq.seat, bq.d[0]), b1 = W(sA + 0.02, bq.back, bq.d[0]), b2 = W(sA + 0.02, bq.back, bq.d[1]), b3 = W(sA + 0.02, bq.seat, bq.d[1]);
    const t0 = W(sA + 0.2, bq.seat, bq.d[0]), t3 = W(sA + 0.2, bq.seat, bq.d[1]), t1 = W(sA + 0.08, bq.back, bq.d[0]), t2 = W(sA + 0.08, bq.back, bq.d[1]);
    quad('i_plain', t0, t1, t2, t3, mulc(LEATHER, 0.95), dir(1, 0.3, 0)); quad('i_plain', t1, b1, b2, t2, LEATHER, UP);
    for (const d of bq.d) { const a = W(sA, bq.seat, d), b = W(sA, bq.back, d), c = W(sA + 0.08, bq.back, d), e = W(sA + 0.2, bq.seat, d); quad('i_plain', a, b, c, e, mulc(LEATHER, 0.9), dir(0, 0, d === bq.d[0] ? -1 : 1)); }
    for (let d = bq.d[0] + 0.5; d < bq.d[1]; d += 0.5) box(ID, 'i_plain', sA + 0.09, sA + 0.21, bq.seat + 0.02, bq.back - 0.05, d - 0.01, d + 0.01, mulc(LEATHER, 0.7), 'X'); }
  colL(sA, sA + bq.deep, 0, bq.seat, bq.d[0], bq.d[1], 'banquette');
  const mr = I.mirror, GILT = C('#a8843a');
  // the mirror: old silvered glass, dark with the room's warm glow in it and two pale streaks (not lit by the room: it reflects)
  A.shade = null;
  { const M0 = [0.03, 0.03, 0.028], M1 = [0.075, 0.065, 0.05], at = (d, y) => W(sA + 0.03, y, d);
    const ym = (mr.y[0] + mr.y[1]) / 2;
    quad('i_plain', at(mr.d[0], mr.y[0]), at(mr.d[0], ym), at(mr.d[1], ym), at(mr.d[1], mr.y[0]), M1, dir(1, 0, 0));
    quad('i_plain', at(mr.d[0], ym), at(mr.d[0], mr.y[1]), at(mr.d[1], mr.y[1]), at(mr.d[1], ym), M0, dir(1, 0, 0));
    for (const d of [mr.d[0] + 1.2, mr.d[0] + 3.9]) { const a = at(d, mr.y[0] + 0.05), b = at(d + 0.35, mr.y[1] - 0.05), c = at(d + 0.55, mr.y[1] - 0.05), e = at(d + 0.2, mr.y[0] + 0.05);
      const off = dir(1, 0, 0);
      quad('i_plain', ...[a, b, c, e].map(v => [v[0] + off[0] * 0.002, v[1], v[2] + off[2] * 0.002]), [0.15, 0.145, 0.135], off); } }
  A.shade = shade;
  const mT0 = { s: sA, d: 0, a: Math.PI / 2 };          // the north wall: x = d, -z into the room
  box(mT0, 'i_plain', mr.d[0] - 0.07, mr.d[1] + 0.07, mr.y[0] - 0.07, mr.y[0], -0.05, 0, GILT, 'tbzxX');
  box(mT0, 'i_plain', mr.d[0] - 0.07, mr.d[1] + 0.07, mr.y[1], mr.y[1] + 0.07, -0.05, 0, GILT, 'tbzxX');
  for (const d of mr.d) box(mT0, 'i_plain', d - 0.035, d + 0.035, mr.y[0], mr.y[1], -0.05, 0, GILT, 'zxX');

  // ------------------------------------------------ tables and bentwood chairs
  const MARBLE = C('#e6e1d6'), IRON = C('#2a2a2a'), BENT = C('#3a2418'), CANE = C('#b89a62');
  const DIRS = { n: [-1, 0], s: [1, 0], in: [0, 1], out: [0, -1] };
  I.tables.forEach((t, ti) => {
    const T = { s: t.s, d: t.d, a: 0 }, r = t.window ? 0.33 : 0.3;
    if (t.kind === 'round') cyl(T, 'i_plain', 0, 0, r, r, 0.72, 0.745, 14, MARBLE, 'tb');
    else box(T, 'i_plain', -r, r, 0.72, 0.745, -r, r, MARBLE, 'tbxXzZ');
    cyl(T, 'i_plain', 0, 0, 0.03, 0.03, 0.03, 0.72, 6, IRON, ''); cyl(T, 'i_plain', 0, 0, 0.2, 0.12, 0, 0.03, 8, IRON, 't');
    colT(T, -r, r, 0, 0.745, -r, r, 'table');
    for (const c of t.chairs) {
      const [ds, dd] = DIRS[c], j = Math.sin(ti * 3.7 + c.length * 1.3), off = (t.window ? 0.6 : 0.55) + 0.04 * j;
      chair({ s: t.s + ds * off, d: t.d + dd * off, a: Math.atan2(ds, -dd) + 0.12 * j });
    }
    if (t.deco === 'flowers') { cyl(T, 'i_plain', 0.05, 0.02, 0.035, 0.03, 0.745, 0.9, 8, C('#9ab0b4'), 't');
      for (const [x, z, y, c] of [[0.05, 0.02, 1.0, '#c8302a'], [0.09, 0.0, 0.96, '#f0ece0'], [0.02, 0.05, 0.97, '#d86a8a'], [0.06, -0.03, 1.02, '#c8302a']]) {
        box(T, 'i_plain', 0.05 - 0.004, 0.05 + 0.004, 0.9, y, 0.016, 0.024, C('#3d5a2a'), 'xXzZ'); box(T, 'i_plain', x - 0.022, x + 0.022, y, y + 0.035, z - 0.022, z + 0.022, C(c), 'txXzZ'); } }
    if (t.deco === 'cups') for (const [x, z] of [[-0.12, 0.08], [0.1, -0.1]]) cup(T, x, z, 0.745);
    if (t.deco === 'paper') { box({ s: t.s, d: t.d, a: 0.3 }, 'i_plain', -0.16, 0.16, 0.745, 0.752, -0.12, 0.12, C('#d8d4c6'), 'txXzZ'); for (let i = 0; i < 5; i++) box({ s: t.s, d: t.d, a: 0.3 }, 'i_plain', -0.13, 0.13, 0.752, 0.753, -0.09 + i * 0.045, -0.08 + i * 0.045, C('#7a7a74'), 't'); cup(T, 0.18, 0.15, 0.745); }
    if (t.deco === 'croissant') { cyl(T, 'i_plain', 0.05, 0, 0.11, 0.12, 0.745, 0.752, 10, C('#eeeae2'), 't'); box({ s: t.s + 0.05, d: t.d, a: 0.5 }, 'i_plain', -0.06, 0.06, 0.752, 0.79, -0.03, 0.03, C('#c27a34'), 'txXzZ'); cup(T, -0.14, -0.08, 0.745); }
  });
  function cup(T, x, z, y) { cyl(T, 'i_plain', x, z, 0.065, 0.07, y, y + 0.01, 10, C('#f2efe8'), 't'); cyl(T, 'i_plain', x, z, 0.035, 0.045, y + 0.01, y + 0.07, 8, C('#f2efe8'), ''); cyl(T, 'i_plain', x, z, 0.04, 0.04, y + 0.06, y + 0.062, 8, C('#3a2014'), 't'); }
  function chair(T) {
    cyl(T, 'i_plain', 0, 0, 0.2, 0.2, 0.44, 0.47, 12, CANE, 'tb');
    cyl(T, 'i_plain', 0, 0, 0.205, 0.205, 0.41, 0.44, 12, BENT, 'b');
    for (const [x, z] of [[-0.15, 0.13], [0.15, 0.13], [-0.14, -0.14], [0.14, -0.14]]) box(T, 'i_plain', x - 0.013, x + 0.013, 0, 0.42, z - 0.013, z + 0.013, BENT, 'xXzZ');
    cyl(T, 'i_plain', 0, 0, 0.16, 0.16, 0.2, 0.22, 10, BENT, '');
    // the back: two bent uprights rising from the rear legs, a hoop on top, a curved slat
    for (const x of [-0.14, 0.14]) { const a = PT(T, x, 0.42, -0.15), b = PT(T, x * 1.05, 0.92, -0.22);
      quad('i_plain', a, b, PT(T, x * 1.05 + 0.025, 0.92, -0.22), PT(T, x + 0.025, 0.42, -0.15), BENT, DT(T, 0, 0, -1));
      quad('i_plain', a, b, PT(T, x * 1.05 + 0.025, 0.92, -0.22), PT(T, x + 0.025, 0.42, -0.15), BENT, DT(T, 0, 0, 1)); }
    for (let i = 0; i < 4; i++) { const t0 = i / 4 * Math.PI, t1 = (i + 1) / 4 * Math.PI, x0 = -Math.cos(t0) * 0.15, x1 = -Math.cos(t1) * 0.15, y0b = 0.92 + Math.sin(t0) * 0.08, y1b = 0.92 + Math.sin(t1) * 0.08;
      quad('i_plain', PT(T, x0, y0b, -0.22), PT(T, x1, y1b, -0.22), PT(T, x1, y1b - 0.03, -0.22), PT(T, x0, y0b - 0.03, -0.22), BENT, DT(T, 0, 0, 1));
      quad('i_plain', PT(T, x0, y0b, -0.24), PT(T, x1, y1b, -0.24), PT(T, x1, y1b - 0.03, -0.24), PT(T, x0, y0b - 0.03, -0.24), BENT, DT(T, 0, 0, -1)); }
    box(T, 'i_plain', -0.14, 0.14, 0.68, 0.71, -0.2, -0.19, BENT, 'zZ');
    colT(T, -0.21, 0.21, 0, 0.9, -0.23, 0.21, 'chair');
  }

  // ------------------------------------------------ pendant globes (opal glass, lit) on cords from the beams
  A.shade = null;
  const GLOW = [1.55, 1.3, 0.95];
  for (const [s, y, d] of lamps) {
    const T = { s, d, a: 0 };
    box(T, 'i_plain', -0.006, 0.006, y + 0.13, yc - 0.05, -0.006, 0.006, [0.05, 0.05, 0.05], 'xXzZ');
    cyl(T, 'i_plain', 0, 0, 0.05, 0.05, yc - 0.05, yc, 8, [0.08, 0.07, 0.06], 'b');
    cyl(T, 'i_plain', 0, 0, 0.035, 0.04, y + 0.1, y + 0.15, 8, mulc(BRASS, 0.6), 't');
    const rings = [[0, -0.13], [0.09, -0.1], [0.13, 0], [0.09, 0.1], [0.0, 0.13]];
    for (let i = 0; i + 1 < rings.length; i++) cyl(T, 'i_plain', 0, 0, rings[i][0], rings[i + 1][0], y + rings[i][1], y + rings[i + 1][1], 10, GLOW, '');
  }
  A.shade = shade;

  // ------------------------------------------------ the chalkboard menu, the clock, the coat stand, plants
  const mn = I.menu, mT = { s: sB, d: mn.d, a: -Math.PI / 2 };
  { const a = PT(mT, -mn.w / 2, mn.y, -0.03), b = PT(mT, -mn.w / 2, mn.y + mn.h, -0.03), c = PT(mT, mn.w / 2, mn.y + mn.h, -0.03), d = PT(mT, mn.w / 2, mn.y, -0.03);
    A.shade = (v, nx, ny, nz) => shade(v, nx, ny, nz).map(x => Math.max(x, 0.45) * 1.05);     // chalk stays legible
    uvq('i_menu', a, b, c, d, [1, 0], [1, 1], [0, 1], [0, 0], WH, DT(mT, 0, 0, -1)); A.shade = shade; }   // x runs right to left as seen
  box(mT, 'i_wood', -mn.w / 2 - 0.05, mn.w / 2 + 0.05, mn.y - 0.05, mn.y, -0.05, 0, OAK, 'ztb'); box(mT, 'i_wood', -mn.w / 2 - 0.05, mn.w / 2 + 0.05, mn.y + mn.h, mn.y + mn.h + 0.05, -0.05, 0, OAK, 'ztb');
  box(mT, 'i_wood', -mn.w / 2 - 0.05, -mn.w / 2, mn.y, mn.y + mn.h, -0.05, 0, OAK, 'zxX'); box(mT, 'i_wood', mn.w / 2, mn.w / 2 + 0.05, mn.y, mn.y + mn.h, -0.05, 0, OAK, 'zxX');
  const ck = I.clock, kT = { s: sB, d: ck.d, a: -Math.PI / 2 }, ckc = PT(kT, 0, ck.y, -0.04);
  for (let i = 0; i < 16; i++) { const t0 = i / 16 * Math.PI * 2, t1 = (i + 1) / 16 * Math.PI * 2;
    A.tri('i_plain', ckc, PT(kT, Math.cos(t0) * 0.17, ck.y + Math.sin(t0) * 0.17, -0.04), PT(kT, Math.cos(t1) * 0.17, ck.y + Math.sin(t1) * 0.17, -0.04), C('#f0ead8'), DT(kT, 0, 0, -1), CH);
    quad('i_plain', PT(kT, Math.cos(t0) * 0.17, ck.y + Math.sin(t0) * 0.17, -0.045), PT(kT, Math.cos(t1) * 0.17, ck.y + Math.sin(t1) * 0.17, -0.045), PT(kT, Math.cos(t1) * 0.2, ck.y + Math.sin(t1) * 0.2, -0.045), PT(kT, Math.cos(t0) * 0.2, ck.y + Math.sin(t0) * 0.2, -0.045), C('#1e1e1e'), DT(kT, 0, 0, -1)); }
  for (const [phi, len] of [[(4 + 10 / 60) / 12 * Math.PI * 2, 0.09], [10 / 60 * Math.PI * 2, 0.14]]) {       // ten past four; seen from the room, frame x runs right to left
    const c = -Math.sin(phi), s = Math.cos(phi), w = 0.008;
    quad('i_plain', PT(kT, -s * w, ck.y + c * w, -0.05), PT(kT, c * len - s * w, ck.y + s * len + c * w, -0.05), PT(kT, c * len + s * w, ck.y + s * len - c * w, -0.05), PT(kT, s * w, ck.y - c * w, -0.05), C('#151515'), DT(kT, 0, 0, -1)); }
  const cs = { s: I.coat[0], d: I.coat[1], a: 0 };
  cyl(cs, 'i_plain', 0, 0, 0.02, 0.02, 0.02, 1.78, 6, BENT, 't'); cyl(cs, 'i_plain', 0, 0, 0.22, 0.2, 0, 0.03, 8, BENT, 't');
  for (let i = 0; i < 4; i++) { const t = i / 4 * Math.PI * 2 + 0.4; box({ s: cs.s, d: cs.d, a: t }, 'i_plain', -0.01, 0.01, 1.62, 1.66, 0, 0.16, BENT, 'tbxXZ'); }
  box({ s: cs.s, d: cs.d, a: 0.4 }, 'i_plain', -0.2, 0.2, 0.75, 1.62, 0.04, 0.16, C('#24304a'), 'tbxXzZ');            // a navy coat on a hook
  box({ s: cs.s, d: cs.d, a: 2.0 }, 'i_plain', -0.06, 0.06, 1.05, 1.62, 0.05, 0.1, C('#b84a2a'), 'xXzZ');            // a rust scarf
  colT(cs, -0.22, 0.22, 0, 1.8, -0.22, 0.22, 'coat stand');
  for (const [s, d] of I.plants) { const T = { s, d, a: s }; cyl(T, 'i_plain', 0, 0, 0.14, 0.18, 0, 0.32, 8, C('#a65a3e'), 't');
    for (let i = 0; i < 7; i++) { const t = i / 7 * Math.PI * 2, rr = 0.12 + (i % 2) * 0.06; cyl({ s: s + Math.cos(t) * rr, d: d + Math.sin(t) * rr, a: 0 }, 'i_plain', 0, 0, 0.11, 0.0, 0.32 + (i % 3) * 0.12, 0.85 + (i % 3) * 0.18, 5, C(i % 2 ? '#3f6a32' : '#4e7a3a'), 'b'); }
    colT(T, -0.2, 0.2, 0, 1.0, -0.2, 0.2, 'plant'); }
  A.shade = null;

  // what the game needs: the room (world box), the floor, the door leaf (hinge, size, swing)
  const corners = [W(sA, 0, dF), W(sB, 0, dF), W(sA, 0, dB), W(sB, 0, dB)];
  const hs = I.hinge < 0 ? S.ds0 : S.ds1, along = I.hinge < 0 ? [F.r[0], F.r[1]] : [-F.r[0], -F.r[1]];
  const hp = W(hs, S.yD - y0, 0.1225);
  return { id: I.id, name: I.name, floor: y0,
    rect: [Math.min(...corners.map(c => c[0])), Math.min(...corners.map(c => c[2])), Math.max(...corners.map(c => c[0])), Math.max(...corners.map(c => c[2]))],
    leaf: { door: I.door, hinge: hp, w: S.ds1 - S.ds0, h: S.yT - S.yD, along, inward: [-F.n[0], -F.n[1]], col: S.fcol, glass: [0.9, S.yT - S.yD - 0.1] } };
}
