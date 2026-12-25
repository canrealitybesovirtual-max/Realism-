// Cendrevoir interiors (step 9): the room behind a shopfront, built from INTERIORS in plan.mjs.
// The plot's ground floor is hollow: wainscoted plaster walls, cement-tile floor, an oak-beamed ceiling; the shopfront
// glazing (kit.mjs) is the front wall. Light is baked into the vertex colours (unlit materials, PS1 style): daylight
// through the shop window falling off into the room, warm pools under the pendant globes, darker corners.
// Everything sits in its own bucket chunk ('in:<id>') so the game can count and cull it apart from the town.
import * as P from './plan.mjs';

const UP = [0, 1, 0], DOWN = [0, -1, 0], WH = [1, 1, 1];

import { shopKit } from './shopwindow.mjs';
import { mirrorOf } from './mirror.mjs';
import { rugOf } from './rugart.mjs';
export const PRUNED = { n: 0 };
export function buildInterior(A, cols, I, S, H) {
  if (!S) return null;
  const { F, h, p } = S, C = x => H.hexRGB(x), mulc = (c, k) => c.map(v => v * k), CH = 'in:' + (I.chunk ?? I.id);
  const y0 = S.floor, yc = S.ceil - y0;                                   // floor (absolute), ceiling height above it
  const RM = I.room ?? null;                                               // upstairs: one room of a house (upfloor.mjs), its own bounds, only its furniture and lamps
  const CE = I.cell ?? null;                                               // one part of a ground floor (apartments.mjs): the entrance hall, or a flat beside it; each is a room of its own with a partition between
  const sA = RM ? RM.s0 : CE ? CE.s0 : -(F.hw - I.wall), sB = RM ? RM.s1 : CE ? CE.s1 : F.hw - I.wall, inCell = o => !CE || (o.s0 > sA - 0.02 && o.s1 < sB + 0.02), DOOR = !CE || !!CE.door, MAIN = !CE || !!CE.main;
  const depth = Math.abs(F.n[0] * p.ux + F.n[1] * p.uz) > 0.5 ? 2 * p.hw : 2 * p.hd;
  const dF = RM ? RM.d0 : I.front ?? 0.14, dB = RM ? RM.d1 : I.back ?? depth - I.wall;               // I.back: a partition closes the shop off from the back rooms                                  // inner face of the shopfront, back wall
  const W = (s, y, d) => F.W(s, y0 + y, -d);
  const dir = (ns, ny, nd) => [F.r[0] * ns - F.n[0] * nd, ny, F.r[1] * ns - F.n[1] * nd];
  // world (x, z) to the shop frame (s, d), and a world direction to frame components
  const toF = (x, z) => [(x - F.o[0]) * F.r[0] + (z - F.o[1]) * F.r[1], -((x - F.o[0]) * F.n[0] + (z - F.o[1]) * F.n[1])];
  const toFd = (vx, vz) => [vx * F.r[0] + vz * F.r[1], -(vx * F.n[0] + vz * F.n[1])];
  const TU = I.turret ? P.turretOf(I) : null, [sT, dT] = TU ? toF(...TU.c) : [0, 0];    // a museum's hollow turret: the hall
  // ------------------------------------------------ baked light
  // daylight comes in through the openings: the whole shopfront, or a house's windows and the door's fanlight
  const opens = S.house ? [...S.wins.filter(inCell).map(o => ({ s0: o.s0, s1: o.s1, y0: o.y0 - y0, y1: o.y1 - y0, d: o.rd })), ...(DOOR ? [{ s0: h.s0, s1: h.s1, y0: S.yT - y0, y1: h.y1 - y0, d: S.rd }] : [])]
    : [{ s0: h.s0, s1: h.s1, y0: Math.max(0, h.y0 - y0), y1: h.y1 - y0, d: 0.1 }];
  const patches = []; for (const win of opens) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const ws = win.s0 + (i + 0.5) * (win.s1 - win.s0) / 4, wy = win.y0 + (j + 0.5) * (win.y1 - win.y0) / 3;
    patches.push([ws, wy, (win.s1 - win.s0) / 4 * (win.y1 - win.y0) / 3, win.d, 0, 1]);
  }
  if (TU) for (const k of TU.wins) {                                       // the turret's windows: light comes in along each one's own normal
    const f = TU.facet(k), [ww, wh, sill] = TU.win, [ns, nd] = toFd(-f.n[0], -f.n[1]);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const u = -ww / 2 + (i + 0.5) * ww / 4, [ps, pd] = toF(TU.c[0] + f.n[0] * (TU.Ro - TU.wall / 2) + f.t[0] * u, TU.c[1] + f.n[1] * (TU.Ro - TU.wall / 2) + f.t[1] * u);
      patches.push([ps, sill + (j + 0.5) * wh / 3, ww / 4 * wh / 3, pd, ns, nd]);
    }
  }
  const B0 = new Map(); for (const b of A.parts.values()) if (b.chunk === CH) B0.set(b, b.p.length);   // where this room's triangles start (flats share a chunk)
  const LAMPY = yc - (I.lampDrop ?? 1.15), lamps = I.lamps.map(([s, d]) => [s, LAMPY, d]);
  const ROOM = { sA, sB, dF, dB, yc, y0 };                                  // the clear room (shopwindow.mjs; globalThis.__ROOMS lists them for tools)
  globalThis.__ROOMS?.push({ id: I.id, ...ROOM, ds0: S.ds0, ds1: S.ds1, yS: S.yS - y0 });
  const REFL = !RM && I.type !== 'home' && !I.turret, GLASSM = REFL ? 'i_mirror' : 'i_plain';   // the shops' mirrors show their room (mirror.mjs)
  const planes = [[0, 1], [1, -1], [2, 1], [2, -1], [3, 1], [3, -1]];
  function shade(v, nx, ny, nz) {
    if (I.shade) return I.shade(v, nx, ny, nz);
    const ox = v[0] - F.o[0], oz = v[2] - F.o[1];
    const s = ox * F.r[0] + oz * F.r[1], d = -(ox * F.n[0] + oz * F.n[1]), y = v[1] - y0;
    const ns = nx * F.r[0] + nz * F.r[1], nd = -(nx * F.n[0] + nz * F.n[1]);
    let day = 0;
    for (let i = 0; i < patches.length; i++) {
      const q = patches[i], ws = q[0], wy = q[1], a = q[2], wd = q[3], pns = q[4], pnd = q[5], ls = ws - s, ly = wy - y, ld = wd - d, e = ns * ls + ny * ly + nd * ld; if (!(e > 0)) continue; const f = (s - ws) * pns + (d - wd) * pnd; if (!(f > 0)) continue;
      const l2 = ls * ls + ly * ly + ld * ld, l = Math.sqrt(l2), cp = e / l, cw = f / l;
      day += a * cp * cw / (Math.PI * Math.max(l2, 0.15));
    }
    let lamp = 0;
    for (let i = 0; i < lamps.length; i++) {
      const q = lamps[i], ls = q[0] - s, ly = q[1] - y, ld = q[2] - d, e = ns * ls + ny * ly + nd * ld; if (!(e > 0)) continue; const l2 = ls * ls + ly * ly + ld * ld, c = e / Math.sqrt(l2); lamp += (I.lampK ?? 0.55) * c / Math.max(l2, 0.25);
    }
    let ao = 1;
    for (let i = 0; i < 6; i++) { const q = i === 0 ? y : i === 1 ? yc - y : i === 2 ? s - sA : i === 3 ? sB - s : i === 4 ? d - dF : dB - d; if (q > 0.03) ao *= 1 - 0.3 * Math.exp(-q / 0.24); }
    if (TU && d < dF) { const q = TU.Ri - Math.hypot(s - sT, d - dT); if (q > 0.03) ao *= 1 - 0.3 * Math.exp(-q / 0.24); }
    ao *= 0.82 + 0.18 * Math.min(1, y / 0.6);                            // low surfaces see less of the room
    const amb = 0.2 * ao, dl = 1.45 * (1 - Math.exp(-day * 1.25));      // soft knee: reveals and boards next to a window stay below white
    return [amb * 1.0 + dl * 0.9 + lamp * 1.0, amb * 0.92 + dl * 0.95 + lamp * 0.8, amb * 0.8 + dl * 1.0 + lamp * 0.56];
  }
  A.shade = shade;
  // ------------------------------------------------ geometry helpers (object frame T: x across, z forward, turned by a)
  const ID = { s: 0, d: 0, a: 0 };
  const PT = (T, x, y, z) => { const c = Math.cos(T.a), sn = Math.sin(T.a); return W(T.s + x * c - z * sn, y + (T.y ?? 0), T.d + x * sn + z * c); };   // T.y: stood on a platform
  const DT = (T, x, y, z) => { const c = Math.cos(T.a), sn = Math.sin(T.a); return dir(x * c - z * sn, y, x * sn + z * c); };
  // somewhere to sit (seats.mjs): the middle of the seat (x, z), its height, the local way you face, half its free length
  const SEATS = [], SEAT = (T, x, z, h, [fx, fz], kind, half = 0, o = {}) => { const w = PT(T, x, h, z), n = DT(T, fx, 0, fz); SEATS.push({ p: [w[0], w[2]], y: y0 + (o.y ?? 0), h, face: [n[0], n[2]], half, kind, ...(o.two ? { two: 1 } : 0) }); };
  const quad = (mat, a, b, c, d, col, face) => A.quad(mat, a, b, c, d, col, face, CH);
  // a box in the frame; faces: t b, x X (-x +x), z Z (-z +z)
  function box(T, mat, x0, x1, ya, yb, z0, z1, col, faces = 'tbxXzZ') {
    if (x1 - x0 < 5e-5 || yb - ya < 5e-5 || z1 - z0 < 5e-5) return;   // (single faces are drawn as boxes 0.1 mm thick: rounding used to lose some, and you saw the street past the back doors)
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
  const colT = (T, x0, x1, ya, yb, z0, z1, tag) => { const c = PT(T, (x0 + x1) / 2, 0, (z0 + z1) / 2), ux = DT(T, 1, 0, 0); H.colBox(cols, c[0], c[2], ux[0], ux[2], (x1 - x0) / 2, (z1 - z0) / 2, y0 + ya + (T.y ?? 0), y0 + yb + (T.y ?? 0), tag); };

  // ------------------------------------------------ the shell
  const WALL = C(I.wallCol ?? '#e9dcc0'), CEIL = C(I.ceilCol ?? '#e2d4b6'), OAK = I.panel ?? [1.9, 1.6, 1.35], PAINT = C(I.paint ?? '#33493f'), BRASS = C('#b8923e'), ZINC = [1, 1, 1];
  // the homes' panelling: natural oak, dark oak, or painted long ago (cream, grey-green, grey-blue); t tints the oak texture, p paints rail and skirting
  const PK = I.apt && !I.panel ? [{ t: [1.4, 1.45, 1.5] }, { t: [0.85, 0.88, 0.92] }, { t: [1.7, 2.75, 4.5], p: '#c6bba2' }, { t: [1.1, 2.4, 3.9], p: '#97a28c' }, { t: [1.05, 2.3, 5.4], p: '#93a0a8' }, { t: [1.65, 1.5, 1.35] }][[...I.plot].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7) % 6] : null, PANT = PK?.t ?? OAK, RAILM = PK?.p ? 'i_plain' : PK ? 'i_oak' : 'i_wood', RAILC = PK?.p ? C(PK.p) : PK ? C('#8d6a48').map((v, k) => v * PK.t[k] / 1.2) : OAK;     // ('i_wood' is nearly black: the rails looked tarred)
  const TILEC = C(I.tileCol ?? '#f2ecdc'), FRIEZE = C(I.frieze ?? '#5f7f72');
  const MARBLE = C('#e6e1d6'), IRON = C('#2a2a2a'), BENT = C('#3a2418'), CANE = C('#b89a62');
  if (RM) { shopFit(); return { seats: SEATS }; }
  grid(I.floor ?? 'i_floor', [sA - 0.02, 0, dF], [sB - sA + 0.04, 0, 0], [0, 0, dB - dF + 0.02], I.floorTint ?? WH, UP);
  const WM = I.wallMat ?? 'i_wall', yW = I.vault ? I.vault.spring : yc;         // wall material; walls stop at the vault's springing
  if (!I.vault) grid('i_wall', [sA - 0.03, yc, dF], [sB - sA + 0.06, 0, 0], [0, 0, dB - dF + 0.03], CEIL, DOWN);   // floor and ceiling run a little into the walls, and the walls past the ceiling: their cells do not match, and pinholes sparkled along the seam
  else {                                                                            // a segmental barrel vault across the room, in 0.5 m bays
    const a = sB, rr = yc - yW, R = (a * a + rr * rr) / (2 * rr), yC = yc - R, t0 = Math.asin(a / R), n = 12;
    const at = (k, d) => { const t = -t0 + 2 * t0 * k / n; return W(R * Math.sin(t), yC + R * Math.cos(t), d); };
    for (let k = 0; k < n; k++) { const t = -t0 + 2 * t0 * (k + 0.5) / n, nrm = dir(-Math.sin(t), -Math.cos(t), 0);
      for (let d = dF; d < dB - 1e-6; d += 0.5) { const de = Math.min(dB, d + 0.5); quad(WM, at(k, d), at(k + 1, d), at(k + 1, de), at(k, de), CEIL, nrm); } }
  }
  // the walls: each a plane with door holes; lower part wainscot panels, dado rail, skirting; plaster above
  const wn = I.wainscot ?? 0;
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
        const top = key === 'k' ? yc : yW;
        for (let y = Math.max(yLo, wn); y < top - 1e-6; y += 0.6) { const ye = y + 0.6 >= top - 1e-6 ? top + (I.vault ? 0 : 0.03) : y + 0.6; quad(WM, at(u, y), at(u, ye), at(ue, ye), at(ue, y), WALL, face); } }
      if (hole) { if (hole.y1 < wn) { for (let u = u0; u < u1 - 1e-6; u += 0.5) { const ue = Math.min(u1, u + 0.5); quad(WM, at(u, hole.y1), at(u, wn), at(ue, wn), at(ue, hole.y1), WALL, face); } } continue; }
      // wainscot: oak panels (two a metre, the texture spans the whole height) or glazed faience tiles (a 1 m texture)
      for (let u = u0; u < u1 - 1e-6; u += 0.5) { const ue = Math.min(u1, u + 0.5);
        if (I.dado === 'none') continue;
        if (I.dado === 'tile') uvq('i_tile', at(u, 0), at(u, wn), at(ue, wn), at(ue, 0), [u, 0], [u, wn], [ue, wn], [ue, 0], TILEC, face);
        else uvq('i_panel', at(u, 0), at(u, wn), at(ue, wn), at(ue, 0), [u, 0], [u, 1], [ue, 1], [ue, 0], PANT, face); }
      const T = key === 'k' ? { s: 0, d: dB, a: 0 } : { s: key === 'n' ? sA : sB, d: 0, a: Math.PI / 2 * (key === 'n' ? 1 : -1) };
      // dado rail (a painted frieze over tiles) and skirting as thin boxes (frame x along the wall, -z into the room)
      const xs = key === 's' ? [-u1, -u0] : [u0, u1];
      // (in metre lengths: lit at its ends only, a whole wall's skirting came out as dark as the corners)
      for (let q = 0, nq = Math.max(1, Math.round((xs[1] - xs[0]) / 1.2)); q < nq; q++) { const xa = xs[0] + (xs[1] - xs[0]) * q / nq, xb = xs[0] + (xs[1] - xs[0]) * (q + 1) / nq;
      if (I.dado === 'none') box(T, 'i_plain', xa, xb, 0, 0.1, -0.015, 0, mulc(WALL, 0.72), 'tz');
      else if (I.dado === 'tile') { box(T, 'i_plain', xa, xb, wn, wn + 0.09, -0.012, 0, FRIEZE, 'tbz'); box(T, 'i_plain', xa, xb, 0, 0.1, -0.014, 0, mulc(FRIEZE, 0.8), 'tz'); }
      else { box(T, RAILM, xa, xb, wn - 0.03, wn + 0.03, -0.04, 0, RAILC, 'tbz');
        box(T, RAILM, xa, xb, 0, 0.12, -0.025, 0, mulc(RAILC, PK?.p ? 0.85 : 0.7), 'tz'); } }
    }
    return at;
  }
  // doors in the side / back walls: a painted panelled leaf with an architrave and a plate
  const sideDoors = I.doors.map(o => ({ ...o, key: o.wall === 'back' ? 'k' : o.wall === 'right' ? 's' : 'n', u: o.wall === 'back' ? o.s : o.d }));
  for (const key of ['n', 's', 'k']) wall(key, sideDoors.filter(o => o.key === key).map(o => ({ u0: o.u - o.w / 2, u1: o.u + o.w / 2, y1: o.h })));
  for (const o of sideDoors) {
    if (o.open) { openDoor(o); continue; }
    const T = o.key === 'k' ? { s: o.u, d: dB, a: 0 } : o.key === 's' ? { s: sB, d: o.u, a: -Math.PI / 2 } : { s: sA, d: o.u, a: Math.PI / 2 };
    const w2 = o.w / 2, leaf = C('#c9bfa4');
    box(T, 'i_plain', -w2, w2, 0, o.h, 0.05, 0.09, leaf, 'z');                               // the leaf, set back in its lining
    box(T, 'i_wood', -w2, -w2 + 0.0001, 0, o.h, 0, 0.09, leaf, 'X'); box(T, 'i_wood', w2 - 0.0001, w2, 0, o.h, 0, 0.09, leaf, 'x');
    box(T, 'i_wood', -w2, w2, o.h - 0.0001, o.h, 0, 0.09, leaf, 'b');
    for (const [a, b] of [[0.15, 0.9], [1.05, o.h - 0.15]]) box(T, 'i_plain', -w2 + 0.12, w2 - 0.12, a, b, 0.035, 0.05, mulc(leaf, 0.9), 'zxXtb');   // panels
    box(T, 'i_wood', -w2 - 0.08, -w2, 0, o.h + 0.08, -0.025, 0, mulc(leaf, 0.95), 'zxXt'); box(T, 'i_wood', w2, w2 + 0.08, 0, o.h + 0.08, -0.025, 0, mulc(leaf, 0.95), 'zxXt');
    box(T, 'i_wood', -w2 - 0.08, w2 + 0.08, o.h, o.h + 0.08, -0.025, 0, mulc(leaf, 0.95), 'ztb');
    box(T, 'i_plain', w2 - 0.14, w2 - 0.06, 0.98, 1.02, 0.015, 0.05, BRASS, 'zxXtb');      // handle
    if (o.plate !== false) box(T, 'i_plain', -0.12, 0.12, 1.55, 1.65, 0.03, 0.035, C('#2b2b2b'), 'z');            // name plate (CUISINE / WC)
    if (o.window) box(T, 'i_plain', -0.16, 0.16, 1.2, 1.5, 0.028, 0.032, C('#1e2a30'), 'z');   // the kitchen door's window
  }
  // an open cased doorway through the back partition into the stair hall (upfloor.mjs draws the hall's side of it)
  function openDoor(o) { const T = o.key === 'k' ? { s: o.u, d: dB, a: 0 } : o.key === 's' ? { s: sB, d: o.u, a: -Math.PI / 2 } : { s: sA, d: o.u, a: Math.PI / 2 }, w2 = o.w / 2, c = C(o.trim ?? '#d8d0bc');
    if (o.through) { const t = o.through + 0.004; box(T, 'i_plain', -w2 - 0.001, -w2, 0, o.h, -0.004, t, c, 'X'); box(T, 'i_plain', w2, w2 + 0.001, 0, o.h, -0.004, t, c, 'x'); box(T, 'i_plain', -w2, w2, o.h, o.h + 0.001, -0.004, t, c, 'b'); box(T, 'i_oak', -w2, w2, 0, 0.014, -0.012, t + 0.008, C('#7a5a3e'), 'tzZ'); }      // the lining and oak threshold of a flat's own entrance (its leaf: flatdoors.mjs)
    box(T, 'i_plain', -w2 - 0.08, -w2, 0, o.h + 0.08, -0.022, 0, c, 'zxXt'); box(T, 'i_plain', w2, w2 + 0.08, 0, o.h + 0.08, -0.022, 0, c, 'zxXt'); box(T, 'i_plain', -w2, w2, o.h, o.h + 0.08, -0.022, 0, c, 'ztb'); }
  if (S.house) houseFront(); else {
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
  }
  // a house front: plaster with the door and window holes, deep reveals (the wall is dF thick), window boards,
  // the inner face of the casements and the fanlight, a painted skirting
  function houseFront() {
    const yTop = h.y1 - y0, hs = [...(DOOR ? [{ s0: h.s0, s1: h.s1, y0: 0, y1: yTop, door: true }] : []), ...S.wins.filter(inCell).map(o => ({ s0: o.s0, s1: o.s1, y0: o.y0 - y0, y1: o.y1 - y0, rd: o.rd }))];
    const xs = [...new Set([sA, sB, ...hs.flatMap(o => [o.s0, o.s1])])].sort((a, b) => a - b), face = dir(0, 0, 1);
    for (let k = 0; k + 1 < xs.length; k++) {
      const a = xs[k], b = xs[k + 1], o = hs.find(q => q.s0 <= a + 1e-6 && q.s1 >= b - 1e-6);
      const spans = o ? [[0, o.y0], [o.y1, yc]] : [[0, yc]], pw = I.frontDado && wn > 0 ? wn : 0;     // oak panels run on along the front (museum)
      for (const [ya0, yb] of spans) for (let u = a; u < b - 1e-6; u += 0.5) { const ue = Math.min(b, u + 0.5), ya = ya0 === 0 && pw ? Math.min(yb, pw) : ya0;
        if (ya > ya0) uvq('i_panel', W(u, 0, dF), W(u, ya, dF), W(ue, ya, dF), W(ue, 0, dF), [u, 0], [u, ya / pw], [ue, ya / pw], [ue, 0], PANT, face);
        for (let y = ya; y < yb - 1e-6; y += 0.6) { const ye = Math.min(yb, y + 0.6); quad(WM, W(u, y, dF), W(u, ye, dF), W(ue, ye, dF), W(ue, y, dF), WALL, face); } }
      if (pw && (!o || o.y0 > pw)) box(ID, 'i_wood', a, b, pw - 0.03, pw + 0.03, dF, dF + 0.04, OAK, 'tbZ');
      if (!o || !o.door) box(ID, 'i_plain', a, b, 0, 0.1, dF, dF + 0.015, mulc(WALL, 0.72), 'tZ');
    }
    const FR = S.frameCol ?? [0.9, 0.88, 0.84];
    for (const o of hs) {
      const r0 = o.door ? S.rd + 0.045 : o.rd;                                               // reveals: from the glass (or the leaf) to the room
      if (dF - r0 > 0.005) {
      quad(WM, W(o.s0, o.y0, r0), W(o.s0, o.y1, r0), W(o.s0, o.y1, dF), W(o.s0, o.y0, dF), WALL, dir(1, 0, 0));
      quad(WM, W(o.s1, o.y0, r0), W(o.s1, o.y1, r0), W(o.s1, o.y1, dF), W(o.s1, o.y0, dF), WALL, dir(-1, 0, 0));
      quad(WM, W(o.s0, o.y1, r0), W(o.s1, o.y1, r0), W(o.s1, o.y1, dF), W(o.s0, o.y1, dF), mulc(WALL, 0.95), DOWN); }
      if (o.door) { if (!S.gap) box(ID, 'i_wood', o.s0, o.s1, 0, 0.02, S.rd, dF, mulc(OAK, 0.8), 't'); continue; }      // oak threshold
      box(ID, 'i_wood', o.s0 - 0.06, o.s1 + 0.06, o.y0 - 0.035, o.y0, o.rd, dF + 0.05, OAK, 'tZxX');          // window board
      for (const [a, b, ya, yb] of P.winBars(o.s0, o.s1, o.y0 + y0, o.y1 + y0)) box(ID, 'i_plain', a, b, ya - y0, yb - y0, o.rd - 0.03, o.rd + 0.03, FR, 'ZtbxX');
    }
    if (I.curtain) for (const o of hs) { if (o.door) continue;                            // full-length drapes either side of every window on a brass rod (the flats)
      const CU = C(I.curtain), yr = Math.min(yc - 0.12, o.y1 + 0.2), zc = dF + 0.07;
      box(ID, 'i_plain', o.s0 - 0.42, o.s1 + 0.42, yr - 0.012, yr + 0.012, zc - 0.012, zc + 0.012, BRASS, 'tbZ');
      for (const x of [o.s0 - 0.45, o.s1 + 0.42]) box(ID, 'i_plain', x, x + 0.03, yr - 0.025, yr + 0.025, zc - 0.025, zc + 0.025, BRASS, 'tbZxX');
      for (const sg of [-1, 1]) { const xa = sg < 0 ? o.s0 - 0.36 : o.s1 - 0.16, xb = sg < 0 ? o.s0 + 0.16 : o.s1 + 0.36, nf = 6;
        for (let k = 0; k < nf; k++) { const u0 = xa + (xb - xa) * k / nf, u1 = xa + (xb - xa) * (k + 1) / nf, z0 = zc + (k % 2 ? 0.035 : -0.005), z1 = zc + (k % 2 ? -0.005 : 0.035), sh = k % 2 ? 0.86 : 1;
          quad('i_plain', W(u0, 0.02, z0), W(u0, yr - 0.02, z0), W(u1, yr - 0.02, z1), W(u1, 0.02, z1), mulc(CU, sh), face);
          quad('i_plain', W(u1, 0.02, z1), W(u1, yr - 0.02, z1), W(u0, yr - 0.02, z0), W(u0, 0.02, z0), mulc(CU, sh * 0.75), dir(0, 0, -1)); }
        box(ID, 'i_plain', xa + 0.02, xb - 0.02, 0.95, 0.99, zc - 0.01, zc + 0.05, mulc(CU, 0.8), 'tbZ'); } }     // the tie-back
    if (!DOOR) return;
    if (h.y1 - S.yT > 0.1) for (const [a, b, ya, yb] of P.fanBars(h.s0, h.s1, S.yT, h.y1)) box(ID, 'i_plain', a, b, ya - y0, yb - y0, S.rd - 0.03, S.rd + 0.03, mulc(S.fcol, 1.1), 'ZtbxX');
    if (S.plank) return;                                                                   // a cellar door: no architrave
    for (const sg of [-1, 1]) { const s0 = sg < 0 ? h.s0 - 0.09 : h.s1; box(ID, 'i_wood', s0, s0 + 0.09, 0, yTop + 0.09, dF, dF + 0.02, mulc(WALL, 0.92), 'ZxX'); }   // architrave
    box(ID, 'i_wood', h.s0 - 0.09, h.s1 + 0.09, yTop, yTop + 0.09, dF, dF + 0.02, mulc(WALL, 0.92), 'Ztb');
  }
  // the turret's hall: half a twelve-sided room standing out of the facade, its back half open into the gallery
  function rotunda() {
    const RW = C(I.rotCol ?? '#e6dcc4'), n = TU.n, Rv = TU.Ri / Math.cos(Math.PI / n), [dw, dh] = TU.door, [ww, wh, sill] = TU.win, half = TU.wall / 2, yG = h.y1 - y0;
    // floor (marble damier) and ceiling over the half polygon, in three rings so the baked light has vertices
    const vs = [];
    for (let k = 0; k < n; k++) { const a = (k + 0.5) * 2 * Math.PI / n, q = toF(TU.c[0] + Rv * Math.cos(a), TU.c[1] + Rv * Math.sin(a)); if (q[1] < dT - 1e-6) vs.push(q); }
    vs.sort((p, q) => Math.atan2(p[1] - dT, p[0] - sT) - Math.atan2(q[1] - dT, q[0] - sT));
    const bnd = [[sT - TU.Ri, dT], ...vs, [sT + TU.Ri, dT]], ring = (q, k) => [sT + (q[0] - sT) * k, dT + (q[1] - dT) * k];
    for (let i = 0; i + 1 < bnd.length; i++) for (const [k0, k1] of [[0, 0.34], [0.34, 0.67], [0.67, 1]]) {
      const a0 = ring(bnd[i], k0), a1 = ring(bnd[i + 1], k0), b0 = ring(bnd[i], k1), b1 = ring(bnd[i + 1], k1);
      quad('i_damier', W(a0[0], 0, a0[1]), W(b0[0], 0, b0[1]), W(b1[0], 0, b1[1]), W(a1[0], 0, a1[1]), WH, UP);
      quad('i_wall', W(a0[0], yc, a0[1]), W(b0[0], yc, b0[1]), W(b1[0], yc, b1[1]), W(a1[0], yc, a1[1]), CEIL, DOWN);
    }
    grid('i_damier', [sT - TU.Ri, 0, dT], [2 * TU.Ri, 0, 0], [0, 0, dF - dT], WH, UP);                // under the bay's opening
    grid('i_wall', [sT - TU.Ri, yG, dT - 0.005], [2 * TU.Ri, 0, 0], [0, yc - yG, 0], RW, dir(0, 0, -1));   // the facade over the opening, plastered
    cyl({ s: sT, d: -1.1, a: 0 }, 'i_plain', 0, 0, 0.26, 0.2, yc - 0.05, yc, 12, mulc(RW, 1.05), 'b');      // ceiling rose
    // the ring wall's inner faces: plaster with the door and the windows, reveals, skirting, dado rail, cornice
    for (let k = 0; k < n; k++) {
      const f = TU.facet(k), [fs, fd] = toFd(-f.n[0], -f.n[1]); if (fd < -1e-3) continue;
      const [cs, cd] = toF(TU.c[0] + f.n[0] * TU.Ri, TU.c[1] + f.n[1] * TU.Ri), a = Math.atan2(fs, -fd), T = { s: cs, d: cd, a }, sn = Math.sin(a);
      let x0 = -TU.hi, x1 = TU.hi; if (Math.abs(fd) < 1e-3) { if (sn > 0) x1 = 0; else x0 = 0; }       // the side facets: only the half out of the facade
      const holes = k === TU.kd ? [[-dw / 2, dw / 2, 0, dh]] : TU.wins.includes(k) ? [[-ww / 2, ww / 2, sill, sill + wh]] : [];
      const xs = [...new Set([x0, x1, ...holes.flatMap(o => [o[0], o[1]])])].sort((p, q) => p - q), face = DT(T, 0, 0, -1);
      for (let i = 0; i + 1 < xs.length; i++) {
        const a0 = xs[i], a1 = xs[i + 1], hole = holes.find(o => o[0] <= a0 + 1e-6 && o[1] >= a1 - 1e-6);
        for (const [ya, yb] of hole ? [[0, hole[2]], [hole[3], yc]] : [[0, yc]])
          for (let y = ya; y < yb - 1e-6; y += 0.6) { const ye = Math.min(yb, y + 0.6); quad('i_wall', PT(T, a0, y, 0), PT(T, a0, ye, 0), PT(T, a1, ye, 0), PT(T, a1, y, 0), RW, face); }
      }
      for (const [xa, xb, ya, yb] of holes) {
        quad('i_wall', PT(T, xa, ya, 0), PT(T, xa, yb, 0), PT(T, xa, yb, half), PT(T, xa, ya, half), mulc(RW, 0.95), DT(T, 1, 0, 0));
        quad('i_wall', PT(T, xb, ya, 0), PT(T, xb, yb, 0), PT(T, xb, yb, half), PT(T, xb, ya, half), mulc(RW, 0.95), DT(T, -1, 0, 0));
        quad('i_wall', PT(T, xa, yb, 0), PT(T, xb, yb, 0), PT(T, xb, yb, half), PT(T, xa, yb, half), mulc(RW, 0.9), DOWN);
        if (ya > 0) box(T, 'i_wood', xa - 0.05, xb + 0.05, ya - 0.035, ya, -0.05, half, OAK, 'tzxX');         // window board
        else { for (const [p0, p1] of [[xa - 0.08, xa], [xb, xb + 0.08]]) box(T, 'i_wood', p0, p1, 0, yb + 0.08, -0.025, 0, mulc(RW, 0.9), 'zxXt');
          box(T, 'i_wood', xa - 0.08, xb + 0.08, yb, yb + 0.08, -0.025, 0, mulc(RW, 0.9), 'ztb'); }          // the door's architrave
      }
      const segs = k === TU.kd ? [[x0, -dw / 2 - 0.08], [dw / 2 + 0.08, x1]] : [[x0, x1]];
      for (const [p0, p1] of segs) { box(T, 'i_plain', p0, p1, 0, 0.12, -0.02, 0, mulc(RW, 0.7), 'tz'); box(T, 'i_wood', p0, p1, 0.92, 0.97, -0.03, 0, mulc(OAK, 0.9), 'tbz'); }
      box(T, 'i_plain', x0, x1, yc - 0.16, yc, -0.1, 0, mulc(RW, 1.02), 'bz');                               // cornice
    }
    // the hall's floor slab (three boxes inside the ring)
    for (const [hw2, d0] of [[1.2, -TU.Ri], [2.0, -1.25], [TU.Ri, -0.6]]) colL(sT - hw2, sT + hw2, S.y0 - y0, 0, dT + d0, dT, 'museum hall floor');
  }
  // the ceiling: oak joists across the room
  const bm = I.beams;
  if (bm) for (let d = dF + 0.6; d < dB - 0.3; d += bm.step) { const hm = I.type === 'home', m = hm ? 'i_oak' : 'i_wood', c = hm ? C('#7d5f45') : mulc(OAK, 0.75);      // (at home brown oak: 'i_wood' made them tar black)
    box(ID, m, sA, sB, yc - bm.h, yc, d - bm.w / 2, d + bm.w / 2, c, 'b'); box(ID, m, sA, sB, yc - bm.h - 0.004, yc, d - bm.w / 2, d + bm.w / 2, c, 'zZ'); }      // (the sides reach a little lower: no pinholes along the edge)
  if (TU) rotunda();
  // structure colliders: solid upper floors, the floor slab, the walls (the shopfront: glass with a door gap)
  const wA = -(F.hw - I.wall), wB = F.hw - I.wall;
  for (const q of I.parts ?? []) { const o = q.door, t = q.t / 2, tag = I.id + ' partition'; if (!o) { colL(q.s - t, q.s + t, 0, yc, dF, dB, tag); continue; } colL(q.s - t, q.s + t, 0, yc, dF, o.d - o.w / 2, tag); colL(q.s - t, q.s + t, 0, yc, o.d + o.w / 2, dB, tag); colL(q.s - t, q.s + t, o.h, yc, o.d - o.w / 2, o.d + o.w / 2, tag); }   // between the hall and the flats
  if (MAIN) {
  H.colBox(cols, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, y0 + yc, S.e, 'building ' + p.id + ' (upper floors)');
  if (I.up) cols[cols.length - 1].up = I.up;                                 // a house with real floors above: solid only until you come near (upstairs.mjs)
  if (!I.well) H.colBox(cols, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, S.y0, y0, 'building ' + p.id + ' (floor)');
  else { const q = I.well, fl = (a, b, c, d) => colL(a, b, S.y0 - y0, 0, c, d, 'building ' + p.id + ' (floor)'); fl(-F.hw, F.hw, 0, q.d0); fl(-F.hw, F.hw, q.d1, depth); fl(-F.hw, q.s0, q.d0, q.d1); fl(q.s1, F.hw, q.d0, q.d1); }   // the floor round a cellar stair (cellars-plan.mjs)
  colL(-F.hw, wA, 0, yc, 0, depth, I.id + ' wall'); colL(wB, F.hw, 0, yc, 0, depth, I.id + ' wall'); if (!I.well?.shop) colL(wA, wB, 0, yc, dB, depth, I.id + ' wall'); if (I.up) cols[cols.length - 1].up = I.up;
  if (S.house) { colL(-F.hw, S.ds0, 0, yc, 0, dF, I.id + ' front wall'); colL(S.ds1, F.hw, 0, yc, 0, dF, I.id + ' front wall'); colL(S.ds0, S.ds1, h.y1 - y0, yc, 0, dF, I.id + ' door head'); }
  else { colL(sA, S.ds0 - 0.05, 0, yc, 0.06, dF + 0.02, 'shop window'); colL(S.ds1 + 0.05, sB, 0, yc, 0.06, dF + 0.02, 'shop window');
    colL(S.ds0 - 0.05, S.ds1 + 0.05, S.yT - y0, yc, 0.06, dF + 0.02, 'shop door head'); }
  }

  const cellUV = (cell, u, v) => [((cell % 4) + u) / 4, 1 - (Math.floor(cell / 4) + 1 - v) / 4];   // the sign atlas: 4 x 4 boards
  let STAFF = null;                                                         // where the shopkeeper stands (step 11): behind the counter, facing the shop
  if (I.type === 'cafe') { cafeFit(); shopKit({ A, C, mulc, box, cyl, quad, PT, DT, colT, OAK: C('#a27a4c'), BRASS, I, S, CH, room: ROOM, rnd: () => 0.5, hash: () => 0.5, loc: null }).dress(); } else shopFit();
  A.shade = null;
  pruneHidden();

  // what the game needs: the room (world box), the floor, the door leaf (hinge, size, swing)
  const corners = [W(sA, 0, dF), W(sB, 0, dF), W(sA, 0, dB), W(sB, 0, dB)];
  const hs = I.hinge < 0 ? S.ds0 : S.ds1, along = I.hinge < 0 ? [F.r[0], F.r[1]] : [-F.r[0], -F.r[1]];
  const hp = W(hs, S.yD - y0, S.house ? S.rd + 0.0225 : 0.1225);
  let leaf = null;
  if (TU) {                                                                  // the museum's door is in the turret's front facet
    const f = TU.facet(TU.kd), [dw, dh] = TU.door, hs2 = I.hinge < 0 ? -dw / 2 : dw / 2, dep = 0.15 + 0.0225, o = [TU.c[0] + f.n[0] * TU.Ro, TU.c[1] + f.n[1] * TU.Ro];
    leaf = { door: I.door, hinge: [o[0] + f.t[0] * hs2 - f.n[0] * dep, y0, o[1] + f.t[1] * hs2 - f.n[1] * dep], w: dw, h: dh, along: I.hinge < 0 ? [f.t[0], f.t[1]] : [-f.t[0], -f.t[1]],
      inward: [-f.n[0], -f.n[1]], col: C(I.turret.col), glass: [1.0, dh - 0.15], bell: false, plank: false, pair: null };
    corners.push(W(sT - TU.Ri, 0, -TU.Ri), W(sT + TU.Ri, 0, -TU.Ri));
  }
  const pair = S.carriage ? [{ hinge: W(S.ds0, S.yD - y0, S.rd + 0.0225), along: [F.r[0], F.r[1]] }, { hinge: W(S.ds1, S.yD - y0, S.rd + 0.0225), along: [-F.r[0], -F.r[1]] }] : null;
  const sunWins = S.plank ? [] : opens.slice(0, 6).map(w => ({ q: [W(w.s0, w.y0, w.d), W(w.s1, w.y0, w.d), W(w.s1, w.y1, w.d), W(w.s0, w.y1, w.d)], n: [-F.n[0], -F.n[1]], house: !!S.house }));   // for the moving sun patches (sunpatch.mjs)
  return { id: I.id, name: I.name, plot: I.plot, hall: !!I.isHall, floor: y0, staff: STAFF, seats: SEATS, sunWins, chunk: CH, mirror: REFL ? mirrorOf(I, F, ROOM, C, lamps, S.plank ? [] : opens, y0) : null, front: [F.o[0], F.o[1], F.n[0], F.n[1]],
    obb: !TU && Math.abs(F.n[0] * F.n[1]) > 1e-3 ? [F.o[0], F.o[1], F.r[0], F.r[1], F.n[0], F.n[1], sA, sB, dF, dB] : null,   // a slanted house: its box in the world holds half the lane (plan.mjs inRoom)
    rect: [Math.min(...corners.map(c => c[0])), Math.min(...corners.map(c => c[2])), Math.max(...corners.map(c => c[0])), Math.max(...corners.map(c => c[2]))],
    leaf: !DOOR ? null : leaf ?? { door: I.door, hinge: hp, w: S.ds1 - S.ds0, h: S.yT - S.yD, along, inward: [-F.n[0], -F.n[1]], col: S.fcol, glass: S.house ? null : [0.9, S.yT - S.yD - 0.1], bell: !S.house, plank: !!S.plank, pair } };

  // faces nobody can ever see: backs of things standing against the side walls, the back wall or a partition,
  // undersides resting on the floor, tops touching the ceiling (all behind the front 5 cm, so the window views and
  // the turret hall keep everything). Viewed from inside or through the front windows they are always covered.
  function pruneHidden() {
    const e = 0.025, parts = (I.fit ?? []).filter(f => f.k === 'partition').map(f => [f.s, (f.dp ?? 0.12) / 2, f.d - f.w / 2, f.d + f.w / 2]);
    const hid = (q, ns, ny, nd) => {
      if (q.some(v => v[2] < dF + 0.05)) return false;
      if (ns < -0.7 && q.every(v => v[0] <= sA + e)) return true;
      if (ns > 0.7 && q.every(v => v[0] >= sB - e)) return true;
      if (nd > 0.7 && q.every(v => v[2] >= dB - e)) return true;
      if (ny < -0.7 && q.every(v => v[1] <= e)) return true;
      if (ny > 0.7 && q.every(v => v[1] >= yc - e)) return true;
      for (const [ps, th, d0, d1] of parts) if (q.every(v => v[2] > d0 - e && v[2] < d1 + e)) {
        if (ns > 0.7 && q.every(v => Math.abs(v[0] - (ps - th)) < e)) return true;
        if (ns < -0.7 && q.every(v => Math.abs(v[0] - (ps + th)) < e)) return true;
      }
      return false;
    };
    for (const b of A.parts.values()) {
      if (b.chunk !== CH) continue;
      const st = B0.get(b) ?? 0, n = b.p.length; if (n === st) continue;
      const q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let w = st;                    // (closed up in place: copies of these arrays were most of the page's memory)
      for (let i = st; i < n; i += 9) {
        for (let k = 0; k < 3; k++) { const x = b.p[i + k * 3] - F.o[0], z = b.p[i + k * 3 + 2] - F.o[1]; q[k][0] = x * F.r[0] + z * F.r[1]; q[k][1] = b.p[i + k * 3 + 1] - y0; q[k][2] = -(x * F.n[0] + z * F.n[1]); }
        const ux = b.p[i + 3] - b.p[i], uy = b.p[i + 4] - b.p[i + 1], uz = b.p[i + 5] - b.p[i + 2], vx = b.p[i + 6] - b.p[i], vy = b.p[i + 7] - b.p[i + 1], vz = b.p[i + 8] - b.p[i + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (hid(q, nx * F.r[0] + nz * F.r[1], ny, -(nx * F.n[0] + nz * F.n[1]))) { A.tris--; PRUNED.n++; continue; }
        if (w !== i) { const j = i / 3 * 2, v = w / 3 * 2; for (let k = 0; k < 9; k++) { b.p[w + k] = b.p[i + k]; b.n[w + k] = b.n[i + k]; b.c[w + k] = b.c[i + k]; } for (let k = 0; k < 6; k++) b.u[v + k] = b.u[j + k]; }
        w += 9;
      }
      b.p.length = b.n.length = b.c.length = w; b.u.length = w / 3 * 2;
    }
  }

  // ================================================ the cafe
  function cafeFit() {
  // ------------------------------------------------ the bar: zinc counter with a panelled front, brass foot rail
  const ct = I.counter, cd0 = ct.d, cd1 = ct.d + ct.deep, cs0 = ct.s[0], cs1 = ct.s[1];
  { const a = W((cs0 + cs1) / 2, 0, cd1 + 0.5), b = W((cs0 + cs1) / 2, 0, cd1); STAFF = { p: a, face: [b[0] - a[0], b[2] - a[2]], top: ct.h, half: Math.abs(cs1 - cs0) / 2 }; }
  box(ID, 'i_wood', cs0, cs1, 0, ct.h - 0.05, cd0 + 0.04, cd1, mulc(OAK, 0.8), 'X');
  for (let s = cs0; s < cs1 - 1e-6; s += 0.5) { const se = Math.min(cs1, s + 0.5);
    uvq('i_panel', W(s, 0, cd0 + 0.04), W(s, ct.h - 0.05, cd0 + 0.04), W(se, ct.h - 0.05, cd0 + 0.04), W(se, 0, cd0 + 0.04), [s, 0], [s, 1], [se, 1], [se, 0], mulc(OAK, 0.85), dir(0, 0, -1)); }
  box(ID, 'i_zinc', cs0, cs1 + 0.04, ct.h - 0.05, ct.h, cd0 - 0.02, cd1, ZINC, 'tbzX');
  box(ID, 'i_plain', cs0, cs1, 0.17, 0.21, cd0 - 0.16, cd0 - 0.12, BRASS, 'tz');
  for (let s = cs0 + 0.3; s < cs1; s += 1.4) box(ID, 'i_plain', s - 0.015, s + 0.015, 0.0, 0.19, cd0 - 0.15, cd0 + 0.04, BRASS, 'xXz');
  colL(cs0, cs1 + 0.04, 0, ct.h, cd0 - 0.02, cd1, 'counter');
  if (I.pastryCase) {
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
  // price cards along the case
  for (let s = pc.s[0] + 0.18; s < pc.s[1] - 0.12; s += 0.42) box(ID, 'i_plain', s - 0.04, s + 0.04, py + 0.06, py + 0.1, pz0 + 0.09, pz0 + 0.1, C('#f4f0e6'), 'z');
  }
  // beer taps: chrome towers on the bar, three handles each, a drip tray
  for (const ts of I.taps ?? []) {
    const T = { s: ts, d: cd0 + 0.3, a: 0 };
    box(T, 'i_zinc', -0.2, 0.2, ct.h, ct.h + 0.02, -0.12, 0.12, [1.3, 1.3, 1.3], 'tzZxX');
    cyl(T, 'i_zinc', 0, 0.05, 0.045, 0.04, ct.h, ct.h + 0.42, 8, [1.6, 1.6, 1.6], 't');
    for (const [x, c] of [[-0.12, '#1a1a1a'], [0, '#f2ece0'], [0.12, '#b8923e']]) {
      box(T, 'i_zinc', x - 0.012, x + 0.012, ct.h + 0.3, ct.h + 0.33, -0.06, 0.05, [1.6, 1.6, 1.6], 'tbzxX');
      box(T, 'i_plain', x - 0.016, x + 0.016, ct.h + 0.33, ct.h + 0.5, -0.05, -0.02, C(c), 'tzZxX'); }
  }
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
  for (const t of I.tables) if (t.s < sA + bq.deep + 0.6 && t.d > bq.d[0] + 0.2 && t.d < bq.d[1] - 0.2) SEAT(ID, sA + bq.deep * 0.62, t.d, bq.seat, [1, 0], 'banquette');   // a place at each table along it
  const mr = I.mirror, GILT = C('#a8843a');
  A.shade = null;
  { const at = (d, y) => W(sA + 0.03, y, d); quad(GLASSM, at(mr.d[0], mr.y[0]), at(mr.d[0], mr.y[1]), at(mr.d[1], mr.y[1]), at(mr.d[1], mr.y[0]), WH, dir(1, 0, 0)); }   // mirror.mjs draws the room in it
  A.shade = shade;
  const mT0 = { s: sA, d: 0, a: Math.PI / 2 };          // the north wall: x = d, -z into the room
  box(mT0, 'i_plain', mr.d[0] - 0.07, mr.d[1] + 0.07, mr.y[0] - 0.07, mr.y[0], -0.05, 0, GILT, 'tbzxX');
  box(mT0, 'i_plain', mr.d[0] - 0.07, mr.d[1] + 0.07, mr.y[1], mr.y[1] + 0.07, -0.05, 0, GILT, 'tbzxX');
  for (const d of mr.d) box(mT0, 'i_plain', d - 0.035, d + 0.035, mr.y[0], mr.y[1], -0.05, 0, GILT, 'zxX');

  // ------------------------------------------------ tables and bentwood chairs
  const DIRS = { n: [-1, 0], s: [1, 0], in: [0, 1], out: [0, -1] };
  I.tables.forEach((t, ti) => {
    const T = { s: t.s, d: t.d, a: 0 }, r = t.window ? 0.33 : 0.3;
    if (t.cloth) {                                                      // a white tablecloth hanging round the top
      const CL = C('#f4f2ec');
      if (t.kind === 'round') { cyl(T, 'i_plain', 0, 0, r + 0.09, r + 0.02, 0.5, 0.745, 14, mulc(CL, 0.95), ''); cyl(T, 'i_plain', 0, 0, r + 0.02, r + 0.02, 0.745, 0.745, 14, CL, 't'); }
      else { box(T, 'i_plain', -r - 0.02, r + 0.02, 0.74, 0.745, -r - 0.02, r + 0.02, CL, 'tbxXzZ'); for (const [a, b, c2, d2] of [[-r - 0.02, r + 0.02, -r - 0.025, -r - 0.02], [-r - 0.02, r + 0.02, r + 0.02, r + 0.025], [-r - 0.025, -r - 0.02, -r - 0.02, r + 0.02], [r + 0.02, r + 0.025, -r - 0.02, r + 0.02]]) box(T, 'i_plain', a, b, 0.5, 0.745, c2, d2, mulc(CL, 0.95), 'xXzZ'); }
    } else if (t.kind === 'round') cyl(T, 'i_plain', 0, 0, r, r, 0.72, 0.745, 14, MARBLE, 'tb');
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
    if (t.deco === 'wine' || t.deco === 'dinner') {                       // a carafe of red, two glasses, two plates with knife and fork
      cyl(T, 'i_plain', 0, 0, 0.045, 0.05, 0.745, 0.83, 8, C('#5a0e1a'), ''); cyl(T, 'i_plain', 0, 0, 0.05, 0.02, 0.83, 0.9, 8, C('#c8d0d0'), 't');
      for (const sg of [-1, 1]) { cyl(T, 'i_plain', sg * 0.12, sg * 0.1, 0.03, 0.03, 0.745, 0.748, 6, C('#d8e0e0'), 't'); cyl(T, 'i_plain', sg * 0.12, sg * 0.1, 0.004, 0.004, 0.748, 0.82, 4, C('#d8e0e0'), ''); cyl(T, 'i_plain', sg * 0.12, sg * 0.1, 0.02, 0.035, 0.82, 0.88, 6, C(t.deco === 'wine' ? '#6a1020' : '#d8e0e0'), 't');
        const P2 = { s: t.s, d: t.d + sg * 0.2, a: 0 };
        cyl(P2, 'i_plain', 0, 0, 0.11, 0.12, 0.745, 0.755, 10, C('#f6f4ee'), 't');
        if (t.deco === 'dinner') { box(P2, 'i_plain', -0.07, 0.07, 0.755, 0.79, -0.03, 0.01, C('#c88a5a'), 'txXzZ'); box(P2, 'i_plain', -0.06, 0.06, 0.755, 0.77, 0.02, 0.07, C('#e8d89a'), 'txXzZ'); }
        for (const x of [-0.14, 0.14]) box(P2, 'i_plain', x - 0.006, x + 0.006, 0.746, 0.749, -0.09, 0.09, C('#c8ccd0'), 't'); } }
    if (t.deco === 'beer') for (const [x, z] of [[-0.1, 0.06], [0.08, -0.08]]) { cyl(T, 'i_plain', x, z, 0.05, 0.05, 0.745, 0.747, 8, C('#e8e0d0'), 't'); cyl(T, 'i_plain', x, z, 0.03, 0.038, 0.747, 0.92, 8, C('#d8962a'), ''); cyl(T, 'i_plain', x, z, 0.038, 0.038, 0.92, 0.95, 8, C('#f4f0e6'), 't'); }
    if (t.deco === 'cups') for (const [x, z] of [[-0.12, 0.08], [0.1, -0.1]]) cup(T, x, z, 0.745);
    if (t.deco === 'paper') { box({ s: t.s, d: t.d, a: 0.3 }, 'i_plain', -0.16, 0.16, 0.745, 0.752, -0.12, 0.12, C('#d8d4c6'), 'txXzZ'); for (let i = 0; i < 5; i++) box({ s: t.s, d: t.d, a: 0.3 }, 'i_plain', -0.13, 0.13, 0.752, 0.753, -0.09 + i * 0.045, -0.08 + i * 0.045, C('#7a7a74'), 't'); cup(T, 0.18, 0.15, 0.745); }
    if (t.deco === 'croissant') { cyl(T, 'i_plain', 0.05, 0, 0.11, 0.12, 0.745, 0.752, 10, C('#eeeae2'), 't'); box({ s: t.s + 0.05, d: t.d, a: 0.5 }, 'i_plain', -0.06, 0.06, 0.752, 0.79, -0.03, 0.03, C('#c27a34'), 'txXzZ'); cup(T, -0.14, -0.08, 0.745); }
  });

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
    uvq('i_menu', a, b, c, d, cellUV(mn.cell ?? 0, 1, 0), cellUV(mn.cell ?? 0, 1, 1), cellUV(mn.cell ?? 0, 0, 1), cellUV(mn.cell ?? 0, 0, 0), WH, DT(mT, 0, 0, -1)); A.shade = shade; }   // x runs right to left as seen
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

  }

  // ================================================ shared pieces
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
    SEAT(T, 0, 0, 0.47, [0, 1], 'chair', 0, { y: T.y ?? 0 });
  }

  // ================================================ shops: items laid out in plan.mjs (fit), one builder per kind
  // Item frame: centre (s, d), turned so its front (local -z) looks the way `face` says; x across the front (w), z deep (dp).
  function shopFit() {
    const OAK = C(I.oak ?? '#a27a4c');                                 // shop joinery: waxed oak, plain (the cafe's dark grain is too heavy here)
    const FACE = { '-d': 0, '+s': Math.PI / 2, '+d': Math.PI, '-s': -Math.PI / 2 };
    const hash = (i) => { const x = Math.sin(i * 127.1 + (I.seed ?? I.id.length) * 311.7) * 43758.5453; return x - Math.floor(x); };
    const loc = (T, x, z, da = 0) => { const c = Math.cos(T.a), sn = Math.sin(T.a); return { s: T.s + x * c - z * sn, d: T.d + x * sn + z * c, a: T.a + da }; };
    const KRAFT = C('#b8935e'), CRUST = ['#a8662e', '#b87436', '#9a5a28', '#c4843e'].map(C), WICKER = C('#a07a44');
    let seed = 1; const rnd = () => hash(seed++);
    // ---- a shop counter: painted panelled front on a dark plinth, a marble (or oak) top, the staff's open shelf
    // behind, a glass case of pastries on its front half, small things on top
    function counter(it, T, w2, z0, z1) {
      const col = C(it.col), h = it.h;
      if (!STAFF) { const a = PT(T, 0, 0, z1 + 0.5), b = PT(T, 0, 0, z1); STAFF = { p: a, face: [b[0] - a[0], b[2] - a[2]], top: h, half: w2 }; }
      box(T, 'i_plain', -w2 + 0.02, w2 - 0.02, 0, 0.1, z0 + 0.05, z1, mulc(col, 0.45), 'zt');
      const n = Math.max(1, Math.round(it.w / 0.7));
      if (it.vitrine) {                                                    // glazed front: frames, glass, two shelves of boxes behind
        box(T, 'i_plain', -w2, w2, 0.1, h - 0.04, z0 + 0.25, z1, col, 'xX');
        box(T, 'i_plain', -w2, w2, 0.1, 0.22, z0, z0 + 0.25, col, 'ztxX'); box(T, 'i_plain', -w2, w2, h - 0.12, h - 0.04, z0, z0 + 0.25, col, 'zbxX');
        box(T, 'i_plain', -w2, w2, 0.1, h - 0.04, z0 + 0.24, z0 + 0.25, mulc(col, 0.6), 'z');
        for (let k = 0; k <= n; k++) { const x = -w2 + it.w * k / n; box(T, 'i_plain', x - 0.03, x + 0.03, 0.22, h - 0.12, z0, z0 + 0.25, col, 'zxX'); }
        A.quad('glazing', PT(T, -w2, 0.22, z0 + 0.01), PT(T, -w2, h - 0.12, z0 + 0.01), PT(T, w2, h - 0.12, z0 + 0.01), PT(T, w2, 0.22, z0 + 0.01), WH, null, CH);
        for (const y of [0.22, 0.52]) { box(T, 'i_plain', -w2 + 0.03, w2 - 0.03, y, y + 0.015, z0 + 0.02, z0 + 0.24, C('#d8d4ca'), 't'); goods(T, -w2 + 0.05, w2 - 0.05, y + 0.015, z0 + 0.04, z0 + 0.2, 0.26, it.vgoods ?? 'pharma', y > 0.3 ? 1 : 0); }
      } else box(T, 'i_plain', -w2, w2, 0.1, h - 0.04, z0, z1, col, 'zxX');
      for (let k = 0; k < (it.vitrine ? 0 : n); k++) { const xa = -w2 + it.w * k / n + 0.09, xb = -w2 + it.w * (k + 1) / n - 0.09;
        box(T, 'i_plain', xa, xb, 0.24, h - 0.18, z0 - 0.012, z0, mulc(col, 1.18), 'zxXtb');
        box(T, 'i_plain', xa + 0.05, xb - 0.05, 0.29, h - 0.23, z0 - 0.02, z0 - 0.012, mulc(col, 1.05), 'z'); }
      box(T, 'i_plain', -w2, w2, 0.1, h - 0.04, z1 - 0.01, z1, mulc(col, 0.6), 'Z');
      for (const y of [0.35, 0.65]) box(T, 'i_plain', -w2 + 0.05, w2 - 0.05, y - 0.025, y, z1 - 0.01, z1 + 0.001, OAK, 'tZ');   // the staff's shelf edges
      const topc = it.top === 'marble' ? MARBLE : it.top === 'zinc' ? ZINC : mulc(OAK, 0.9), topm = it.top === 'zinc' ? 'i_zinc' : 'i_plain';
      box(T, topm, -w2 - 0.025, w2 + 0.025, h - 0.04, h, z0 - 0.035, z1, topc, 'tbzZxX');
      colT(T, -w2 - 0.025, w2 + 0.025, 0, it.screen ?? h, z0 - 0.035, z1, 'counter');
      if (it.rail) { box(T, 'i_plain', -w2 + 0.05, w2 - 0.05, 0.2, 0.235, z0 - 0.16, z0 - 0.125, BRASS, 'tzbxX');          // the brass foot rail on its brackets
        for (let x = -w2 + 0.2; x < w2 - 0.1; x += 0.9) box(T, 'i_plain', x - 0.015, x + 0.015, 0.205, 0.23, z0 - 0.13, z0, BRASS, 'tzxX'); }
      if (it.screen) {                                                     // a glazed screen over the counter with two guichet windows
        const zs = (z0 + z1) / 2 + 0.05, ys = it.screen, F2 = mulc(col, 0.9), wins = [-it.w / 4, it.w / 4];
        const gq = (xa, xb, ya, yb) => A.quad('glazing', PT(T, xa, ya, zs), PT(T, xa, yb, zs), PT(T, xb, yb, zs), PT(T, xb, ya, zs), WH, null, CH);
        box(T, 'i_plain', -w2, w2, ys - 0.06, ys, zs - 0.03, zs + 0.03, F2, 'tbzZ');
        for (const x of [-w2 + 0.03, ...wins.map(c => c - 0.45), ...wins.map(c => c + 0.45), w2 - 0.03]) box(T, 'i_plain', x - 0.03, x + 0.03, h, ys, zs - 0.03, zs + 0.03, F2, 'zZxX');
        let xa = -w2 + 0.06;
        for (const c of wins) {
          gq(xa, c - 0.48, h, ys - 0.06);
          gq(c - 0.42, c + 0.42, h + 0.12, h + 0.28); gq(c - 0.42, c + 0.42, h + 0.52, ys - 0.06);       // the speaking slot (open) and the window over it
          box(T, 'i_plain', c - 0.42, c + 0.42, h + 0.28, h + 0.3, zs - 0.03, zs + 0.03, F2, 'tbzZ'); box(T, 'i_plain', c - 0.42, c + 0.42, h + 0.5, h + 0.52, zs - 0.03, zs + 0.03, F2, 'tbzZ');
          box(T, 'i_plain', c - 0.3, c + 0.3, ys - 0.06 - 0.16, ys - 0.06, zs - 0.035, zs - 0.03, C('#f2c200'), 'z');                // GUICHET plate
          box(T, 'i_plain', c - 0.26, c + 0.26, ys - 0.06 - 0.12, ys - 0.06 - 0.04, zs - 0.037, zs - 0.035, C('#2a4a8a'), 'z');
          xa = c + 0.48; }
        gq(xa, w2 - 0.06, h, ys - 0.06);
      }
      if (it.glass) {
        const [xa, xb] = it.glass.x, gh = it.glass.h, gz0 = z0 + 0.02, gz1 = z1 - 0.06, gq = (a, b, c, d) => A.quad('glazing', PT(T, ...a), PT(T, ...b), PT(T, ...c), PT(T, ...d), WH, null, CH);
        box(T, 'i_plain', xa, xb, h, h + 0.04, gz0, gz1, mulc(col, 0.9), 'tzxXZ');
        gq([xa, h + 0.04, gz0], [xa, h + gh, gz0 + 0.18], [xb, h + gh, gz0 + 0.18], [xb, h + 0.04, gz0]);
        gq([xa, h + gh, gz0 + 0.18], [xa, h + gh, gz1], [xb, h + gh, gz1], [xb, h + gh, gz0 + 0.18]);
        for (const x of [xa, xb]) gq([x, h + 0.04, gz0], [x, h + gh, gz0 + 0.18], [x, h + gh, gz1], [x, h + 0.04, gz1]);
        gq([xa, h + 0.22, gz0 + 0.12], [xa, h + 0.22, gz1], [xb, h + 0.22, gz1], [xb, h + 0.22, gz0 + 0.12]);
        box(T, 'i_plain', xa, xb, h + gh, h + gh + 0.02, gz0 + 0.18, gz0 + 0.21, BRASS, 'tzZ'); box(T, 'i_plain', xa, xb, h + gh, h + gh + 0.02, gz1 - 0.03, gz1, BRASS, 'tzZ');   // the brass edges of the glass top
        const kinds = it.glass.goods === 'fish' ? ['fish:trout', 'fish:salmon', 'fish:pike', 'fish:shell', 'fish:trout', 'fish:carp'] : it.glass.goods === 'glace' ? ['ice:#f2e8c8', 'ice:#e89ab0', 'ice:#5a3020', 'ice:#a8d070', 'ice:#f2d040', 'ice:#d84a4a', 'ice:#e8e4dc', 'ice:#c8a070'] : it.glass.goods === 'meat' ? ['meat:steak', 'meat:saus', 'meat:pate', 'meat:roast', 'meat:steak', 'meat:chop'] : it.glass.goods === 'choco' ? ['pral:#3a1e14', 'pral:#6a3a22', 'pral:#e8d8b8', 'pral:#4a2618', 'pral:#8a5a32'] : it.glass.goods === 'cheese' ? ['comte', 'munster', 'tomme', 'saucisson', 'chevre', 'comte'] : ['croissant', 'painchoc', 'tarte:#d8a850', 'eclair', 'tarte:#a8283a', 'macarons', 'kouglof', 'tarte:#e2cc4a'];
        let k = 0;
        for (const [yy, zz] of [[h + 0.04, gz0 + 0.2], [h + 0.22, gz0 + 0.33]]) for (let x = xa + 0.18; x < xb - 0.12; x += 0.36) {
          const kind = kinds[k++ % kinds.length], P2 = loc(T, x, zz, Math.PI + 0.15 * Math.sin(k * 2.3));
          if (it.glass.goods === 'cheese') cheese(kind, P2, yy); else if (it.glass.goods === 'choco') praline(kind, P2, yy); else if (it.glass.goods === 'meat') meat(kind, P2, yy); else if (it.glass.goods === 'glace') glace(kind, P2, yy); else if (it.glass.goods === 'fish') fish(kind, P2, yy); else pastry(kind, P2, yy);
          box(T, 'i_plain', x - 0.04, x + 0.04, h + 0.045, h + 0.085, gz0 + 0.07, gz0 + 0.08, C('#f4f0e6'), 'z');   // price card
        }
      }
      for (const [what, x] of it.on ?? []) {
        if (what === 'till') { box(T, 'i_plain', x - 0.17, x + 0.17, h, h + 0.1, z1 - 0.42, z1 - 0.1, C('#2a2c2e'), 'tzZxX');
          box(T, 'i_plain', x - 0.14, x + 0.14, h + 0.1, h + 0.22, z1 - 0.38, z1 - 0.34, C('#17252b'), 'tzZxX');
          const kc = ['#d8d4c8', '#d8d4c8', '#d8d4c8', '#c8602a']; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) box(T, 'i_plain', x - 0.13 + i * 0.045, x - 0.095 + i * 0.045, h + 0.1, h + 0.112, z1 - 0.31 + j * 0.055, z1 - 0.27 + j * 0.055, C(kc[i]), 'tZxX');   // keys, the slip coming out, the price turned to the customer
          box(T, 'i_plain', x + 0.08, x + 0.14, h + 0.1, h + 0.16, z1 - 0.24, z1 - 0.236, C('#f2f0e8'), 'zZ'); box(T, 'i_plain', x - 0.17, x + 0.17, h + 0.03, h + 0.034, z1 - 0.1, z1 - 0.096, C('#6a6e70'), 'Zt'); box(T, 'i_plain', x - 0.008, x + 0.008, h + 0.22, h + 0.3, z1 - 0.37, z1 - 0.355, C('#4a4e50'), 'zZxX'); box(T, 'i_plain', x - 0.09, x + 0.09, h + 0.3, h + 0.36, z1 - 0.38, z1 - 0.345, C('#2a2c2e'), 'tbzZxX'); A.shade = null; box(T, 'i_plain', x - 0.05, x + 0.05, h + 0.315, h + 0.345, z1 - 0.383, z1 - 0.381, C('#5ad08a'), 'z'); A.shade = shade; }
        else if (what === 'scale') { box(T, 'i_plain', x - 0.12, x + 0.12, h, h + 0.08, z0 + 0.12, z0 + 0.36, C('#e8e4da'), 'tzZxX');
          cyl(T, 'i_zinc', x, z0 + 0.24, 0.12, 0.13, h + 0.08, h + 0.1, 10, [1.5, 1.5, 1.5], 't');
          box(T, 'i_plain', x - 0.08, x + 0.08, h + 0.02, h + 0.06, z0 + 0.119, z0 + 0.12, C('#25352f'), 'z'); }
        else if (what === 'paper') {                                       // kraft paper on a roll holder, a sheet pulled out
          for (const xx of [x - 0.42, x + 0.42]) box(T, 'i_plain', xx - 0.015, xx + 0.015, h, h + 0.2, z1 - 0.2, z1 - 0.12, IRON, 'tzZxX');
          for (let k = 0; k < 10; k++) { const t0 = k / 10 * Math.PI * 2, t1 = (k + 1) / 10 * Math.PI * 2, R = 0.07, yc0 = h + 0.17;
            quad('i_plain', PT(T, x - 0.4, yc0 + Math.sin(t0) * R, z1 - 0.16 + Math.cos(t0) * R), PT(T, x + 0.4, yc0 + Math.sin(t0) * R, z1 - 0.16 + Math.cos(t0) * R), PT(T, x + 0.4, yc0 + Math.sin(t1) * R, z1 - 0.16 + Math.cos(t1) * R), PT(T, x - 0.4, yc0 + Math.sin(t1) * R, z1 - 0.16 + Math.cos(t1) * R), KRAFT, DT(T, 0, Math.sin((t0 + t1) / 2), Math.cos((t0 + t1) / 2))); }
          box(T, 'i_plain', x - 0.4, x + 0.4, h + 0.001, h + 0.004, z0 + 0.08, z1 - 0.16, mulc(KRAFT, 1.05), 't');
          box(T, 'i_plain', x - 0.12, x + 0.12, h + 0.004, h + 0.012, z0 + 0.15, z0 + 0.2, C('#8a8a8a'), 't'); }        // scissors
        else if (what === 'ribbons') { ['#c8302a', '#f2ece0', '#3a6a4a', '#d8a8b8', '#c8a040'].forEach((c, i) => {
          cyl(T, 'i_plain', x + i * 0.085, z1 - 0.2, 0.035, 0.035, h, h + 0.03, 8, C(c), 't');
          cyl(T, 'i_plain', x + i * 0.085, z1 - 0.2, 0.012, 0.012, h + 0.03, h + 0.035, 6, C('#e8e4da'), 't'); }); }
        else if (what === 'books') { let yy = h; for (let i = 0; i < 4; i++) { const hh = 0.03 + rnd() * 0.02, a2 = (rnd() - 0.5) * 0.3; box({ ...loc(T, x, z1 - 0.3, a2), a: T.a + a2 }, 'i_plain', -0.13, 0.13, yy, yy + hh, -0.09, 0.09, C(['#6a2a22', '#2e4a3a', '#2a3a5a', '#8a6a3a'][i]), 'tzZxX'); yy += hh; } }
        else if (what === 'bottles') { ['#2e4a2a', '#5a2a1a', '#c8b878', '#2a3a2a', '#e8e4d8', '#6a3a1a'].forEach((c, i) => { const xx = x + i * 0.11, z = z1 - 0.2;
          cyl(T, 'i_plain', xx, z, 0.036, 0.036, h, h + 0.2, 6, C(c), ''); cyl(T, 'i_plain', xx, z, 0.036, 0.013, h + 0.2, h + 0.26, 6, C(c), ''); cyl(T, 'i_plain', xx, z, 0.013, 0.013, h + 0.26, h + 0.31, 6, mulc(C(c), 0.6), 't');
          box(T, 'i_plain', xx - 0.03, xx + 0.03, h + 0.06, h + 0.14, z - 0.037, z - 0.036, C('#ece4cc'), 'z'); }); }               // labels out
        else if (what === 'glasses') for (let i = 0; i < 4; i++) { const xx = x + i * 0.1, z = z0 + 0.15 + (i % 2) * 0.08;         // stemmed glasses, one with red in it
          cyl(T, 'i_plain', xx, z, 0.03, 0.03, h, h + 0.004, 6, C('#d8e4e4'), 't'); cyl(T, 'i_plain', xx, z, 0.004, 0.004, h + 0.004, h + 0.08, 4, C('#d8e4e4'), '');
          cyl(T, 'i_plain', xx, z, 0.02, 0.034, h + 0.08, h + 0.15, 6, C(i === 1 ? '#6a1020' : '#d8e4e4'), 't'); }
        else if (what === 'shaker') { cyl(T, 'i_plain', x, z1 - 0.25, 0.04, 0.045, h, h + 0.16, 8, ZINC, ''); cyl(T, 'i_plain', x, z1 - 0.25, 0.045, 0.02, h + 0.16, h + 0.21, 8, ZINC, 't');
          for (const [xx, c] of [[x + 0.15, '#c82a2a'], [x + 0.28, '#e8d890']]) { cyl(T, 'i_plain', xx, z0 + 0.2, 0.035, 0.035, h, h + 0.004, 6, C('#d8e4e4'), 't'); cyl(T, 'i_plain', xx, z0 + 0.2, 0.004, 0.004, h + 0.004, h + 0.09, 4, C('#d8e4e4'), '');
            cyl(T, 'i_plain', xx, z0 + 0.2, 0.005, 0.055, h + 0.09, h + 0.14, 8, C(c), 't'); } }                                     // a coupe and a martini glass
        else if (what === 'stamp') { box(T, 'i_plain', x - 0.06, x + 0.06, h, h + 0.012, z1 - 0.35, z1 - 0.27, C('#2a2a2a'), 'tzZxX'); cyl(T, 'i_plain', x + 0.12, z1 - 0.3, 0.02, 0.016, h, h + 0.08, 6, mulc(OAK, 0.7), 't'); }
        else if (what === 'blamp') bankers(T, x, z1 - 0.25, h);
        else if (what === 'cakes') for (const [dx, c] of [[-0.35, '#f2e6c8'], [0.05, '#6a3a24'], [0.45, '#e8d25a']]) {   // cakes on stands under glass domes
          const P2 = loc(T, x + dx, z0 + 0.25);
          cyl(P2, 'i_plain', 0, 0, 0.05, 0.04, h, h + 0.08, 6, C('#f4f2ec'), ''); cyl(P2, 'i_plain', 0, 0, 0.14, 0.14, h + 0.08, h + 0.09, 10, C('#f4f2ec'), 't');
          cyl(P2, 'i_plain', 0, 0, 0.11, 0.11, h + 0.09, h + 0.17, 10, C(c), 't'); cyl(P2, 'i_plain', 0, 0, 0.112, 0.112, h + 0.13, h + 0.14, 10, C('#f6f0e4'), '');
          A.quad('glazing', PT(P2, -0.15, h + 0.09, 0), PT(P2, -0.15, h + 0.33, 0), PT(P2, 0.15, h + 0.33, 0), PT(P2, 0.15, h + 0.09, 0), WH, null, CH);
          A.quad('glazing', PT(P2, 0, h + 0.09, -0.15), PT(P2, 0, h + 0.33, -0.15), PT(P2, 0, h + 0.33, 0.15), PT(P2, 0, h + 0.09, 0.15), WH, null, CH);
          cyl(P2, 'i_plain', 0, 0, 0.02, 0.02, h + 0.33, h + 0.37, 6, mulc(BRASS, 1.1), 't'); }
        else if (what === 'griddle') for (const dx of [-0.25, 0.25]) {                // a crepe griddle: black cast-iron plates on a steel stand, a crepe cooking, the rozell
          box(T, 'i_plain', x + dx - 0.2, x + dx + 0.2, h, h + 0.08, z0 + 0.12, z0 + 0.48, C('#8a8a86'), 'tzxX');
          cyl(T, 'i_plain', x + dx, z0 + 0.3, 0.19, 0.19, h + 0.08, h + 0.1, 12, C('#1a1a1a'), 't');
          if (dx < 0) cyl(T, 'i_plain', x + dx, z0 + 0.3, 0.16, 0.16, h + 0.1, h + 0.103, 12, C('#d8a860'), 't');
          else box(T, 'i_plain', x + dx - 0.12, x + dx + 0.12, h + 0.1, h + 0.11, z0 + 0.29, z0 + 0.31, mulc(OAK, 0.7), 'tzZ'); }
        else if (what === 'bags') { for (let i = 0; i < 6; i++) box(T, 'i_plain', x - 0.14, x + 0.14, h + i * 0.012, h + i * 0.012 + 0.011, z1 - 0.32 - i * 0.004, z1 - 0.08, KRAFT, 'tzxX'); }
      }
    }
    // ---- cheeses and charcuterie on boards: a Comté wheel with a wedge out, Munster in its box, a tomme, saucissons, chèvre logs
    function cheese(kind, T, yy) {
      box(T, 'i_plain', -0.15, 0.15, yy, yy + 0.015, -0.12, 0.12, mulc(OAK, 0.9), 'tzZxX');
      const y = yy + 0.015;
      if (kind === 'comte') { for (let i = 0; i < 7; i++) { const t0 = i / 8 * Math.PI * 2 + 0.6, t1 = (i + 1) / 8 * Math.PI * 2 + 0.6, R = 0.12;
          quad('i_plain', PT(T, Math.cos(t0) * R, y, Math.sin(t0) * R), PT(T, Math.cos(t0) * R, y + 0.09, Math.sin(t0) * R), PT(T, Math.cos(t1) * R, y + 0.09, Math.sin(t1) * R), PT(T, Math.cos(t1) * R, y, Math.sin(t1) * R), C('#b8863e'), DT(T, Math.cos((t0 + t1) / 2), 0, Math.sin((t0 + t1) / 2)));
          A.tri('i_plain', PT(T, 0, y + 0.09, 0), PT(T, Math.cos(t0) * R, y + 0.09, Math.sin(t0) * R), PT(T, Math.cos(t1) * R, y + 0.09, Math.sin(t1) * R), C('#e8c870'), UP, CH); }
        for (const t of [0.6, 0.6 + Math.PI / 4]) quad('i_plain', PT(T, 0, y, 0), PT(T, 0, y + 0.09, 0), PT(T, Math.cos(t) * 0.12, y + 0.09, Math.sin(t) * 0.12), PT(T, Math.cos(t) * 0.12, y, Math.sin(t) * 0.12), C('#e2c066'), null); }
      else if (kind === 'munster') { cyl(T, 'i_plain', 0, 0, 0.08, 0.08, y, y + 0.045, 10, C('#d8843a'), 't'); cyl(T, 'i_plain', 0.12, 0.02, 0.07, 0.07, y, y + 0.05, 10, C('#c8a878'), 't'); }
      else if (kind === 'tomme') { cyl(T, 'i_plain', 0, 0, 0.11, 0.11, y, y + 0.08, 10, C('#8a7a6a'), 't'); cyl(T, 'i_plain', 0, 0, 0.1, 0.1, y + 0.08, y + 0.082, 10, C('#e8dcc0'), 't'); }
      else if (kind === 'saucisson') { for (const z of [-0.06, 0, 0.06]) box({ ...T, a: T.a + z * 2 }, 'i_plain', -0.12, 0.12, y, y + 0.045, z - 0.022, z + 0.022, C(z ? '#7a3a2e' : '#e8e2d6'), 'tzZxX'); }
      else { for (const z of [-0.05, 0.05]) box(T, 'i_plain', -0.1, 0.1, y, y + 0.045, z - 0.022, z + 0.022, C('#f2eee4'), 'tzZxX'); }
    }
    // ---- loaves
    const boule = (T, x, z, y, r) => { const c = CRUST[Math.floor(rnd() * 4)];
      cyl(T, 'i_plain', x, z, r, r * 0.82, y, y + r * 0.5, 9, c, ''); cyl(T, 'i_plain', x, z, r * 0.82, r * 0.25, y + r * 0.5, y + r * 0.78, 9, mulc(c, 1.08), 't');
      box({ ...T, a: T.a + rnd() }, 'i_plain', -r * 0.5, r * 0.5, y + r * 0.6, y + r * 0.62, -0.006, 0.006, C('#e8c890'), 't'); };    // the slash, floury
    const baguette = (T, x, y, z, len, along, tilt = 0) => {               // along: 0 = along x, 1 = along z, 2 = standing up
      const c = CRUST[Math.floor(rnd() * 4)], r = along === 1 ? 0.045 : 0.03;
      if (along === 2) {                                                   // standing, leaning a little: a hexagonal stick, tapered at the top
        const T2 = loc(T, x, z, rnd() * 3), n = 6, top = [Math.sin(tilt) * len, len * Math.cos(tilt)];
        const ring = (k, rr) => Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2; return PT(T2, Math.cos(t) * rr + top[0] * k, y + top[1] * k, Math.sin(t) * rr); });
        const R = [ring(0, r), ring(0.85, r), ring(1, r * 0.45)];
        for (let q = 0; q < 2; q++) for (let i = 0; i < n; i++) { const i2 = (i + 1) % n, t = (i + 0.5) / n * Math.PI * 2;
          quad('i_plain', R[q][i], R[q + 1][i], R[q + 1][i2], R[q][i2], mulc(c, 1 + q * 0.06), DT(T2, Math.cos(t), 0.1, Math.sin(t))); }
        for (let i = 0; i < n; i++) A.tri('i_plain', PT(T2, top[0], y + top[1] + 0.006, 0), R[2][i], R[2][(i + 1) % n], mulc(c, 1.1), UP, CH);
        return; }
      const hx = along === 0 ? len / 2 : r * 1.2, hz = along === 0 ? r * 1.2 : len / 2;
      box(T, 'i_plain', x - hx, x + hx, y, y + r * 1.8, z - hz, z + hz, c, 'tzZxX');
      for (let k = -1; k <= 1; k++) { const o = k * len * 0.28;                // three grigne cuts
        if (along === 0) box(T, 'i_plain', x + o - 0.06, x + o + 0.06, y + r * 1.8, y + r * 1.8 + 0.004, z - 0.01, z + 0.012, C('#dcb884'), 't');
        else box(T, 'i_plain', x - 0.01, x + 0.012, y + r * 1.8, y + r * 1.8 + 0.004, z + o - 0.06, z + o + 0.06, C('#dcb884'), 't'); }
    };
    const basket = (T, x0, x1, y0, y1, za, zb) => {                      // wicker, open on top
      box(T, 'i_plain', x0, x1, y0, y1, za, zb, WICKER, 'zZxXb');
      box(T, 'i_plain', x0 + 0.015, x1 - 0.015, y0 + 0.01, y1 - 0.005, za + 0.015, zb - 0.015, mulc(WICKER, 0.6), 'zZxX');
      for (let y = y0 + 0.04; y < y1; y += 0.05) box(T, 'i_plain', x0 - 0.002, x1 + 0.002, y, y + 0.008, za - 0.002, za, mulc(WICKER, 0.75), 'z');
    };
    // ---- the bread rack on the back wall: three bays of sloped oak shelves over a cupboard; standing baguettes on top
    function breadrack(it, T, w2, z0, z1) {
      const h = it.h, bays = 3, bw = it.w / bays, D = mulc(OAK, 0.95);
      box(T, 'i_plain', -w2, w2, 0.1, h, z1 - 0.02, z1, mulc(OAK, 0.78), 'z');
      for (let k = 0; k <= bays; k++) { const x = -w2 + bw * k; box(T, 'i_plain', x - 0.03, x + 0.03, 0, h, z0, z1 - 0.02, D, 'zxXt'); }
      box(T, 'i_plain', -w2, w2, 0, 0.1, z0 + 0.04, z1, mulc(OAK, 0.4), 'z');
      for (let k = 0; k < bays; k++) { const xa = -w2 + bw * k + 0.03, xb = xa + bw - 0.06;                    // cupboard doors
        for (const [a, b] of [[xa, (xa + xb) / 2 - 0.005], [(xa + xb) / 2 + 0.005, xb]]) { box(T, 'i_plain', a, b, 0.1, 0.4, z0, z0 + 0.02, OAK, 'ztxX'); box(T, 'i_plain', (a + b) / 2 - 0.01, (a + b) / 2 + 0.01, 0.33, 0.36, z0 - 0.015, z0, BRASS, 'zt'); } }
      box(T, 'i_plain', -w2, w2, h - 0.04, h, z0 - 0.04, z1, D, 'tbzxX');
      const levels = [0.4, 0.9, 1.4];
      for (const [li, y] of levels.entries()) {
        quad('i_plain', PT(T, -w2, y, z0 + 0.02), PT(T, -w2, y + 0.08, z1 - 0.03), PT(T, w2, y + 0.08, z1 - 0.03), PT(T, w2, y, z0 + 0.02), OAK, DT(T, 0, 1, 0.15));
        box(T, 'i_plain', -w2, w2, y, y + 0.05, z0, z0 + 0.025, D, 'ztb');                                   // the lip keeps the loaves on
        for (let k = 0; k < bays; k++) { const xa = -w2 + bw * k + 0.08, xb = xa + bw - 0.16;
          if (li === 0) for (let x = xa + 0.12; x < xb - 0.08; x += 0.27) for (const z of [z0 + 0.14, z1 - 0.15]) boule(T, x + (z > 0 ? 0.13 : 0), z, y + 0.012 + (z - z0) * 0.18, 0.12);
          else if (li === 1) for (let x = xa + 0.06; x < xb - 0.04; x += 0.12) baguette(T, x, y + 0.035, 0.02, 0.34, 1);          // batards lying across
          else for (let j = 0; j < 14; j++) { const L = Math.min(0.62, (xb - xa) / 2 - 0.04); baguette(T, (j % 2 ? 1 : -1) * (L / 2 + 0.02) + (xa + xb) / 2 + 0.03 * (rnd() - 0.5), y + 0.04 + Math.floor(j / 8) * 0.055, z0 + 0.07 + (Math.floor(j / 2) % 4) * 0.07, L, 0); }
        }
      }
      // on top: wicker baskets of standing baguettes in the outer bays, a basket of lying ones in the middle
      for (let k = 0; k < bays; k++) { const xa = -w2 + bw * k + 0.12, xb = xa + bw - 0.24, mid = k === 1;
        basket(T, xa, xb, h, h + (mid ? 0.14 : 0.24), z0 + 0.06, z1 - 0.06);
        if (mid) for (let j = 0; j < 6; j++) baguette(T, (xa + xb) / 2, h + 0.03 + Math.floor(j / 3) * 0.05, z0 + 0.12 + (j % 3) * 0.08, xb - xa - 0.05, 0);
        else for (let x = xa + 0.06; x < xb - 0.04; x += 0.075) for (const z of [-0.06, 0.06]) baguette(T, x, h + 0.02, z, 0.55 + rnd() * 0.12, 2, (rnd() - 0.5) * 0.25);
      }
      colT(T, -w2, w2, 0, h, z0 - 0.04, z1, 'bread rack');
    }
    // ---- wall shelving: sides, back and shelves, goods on each level
    function shelves(it, T, w2, z0, z1) {
      const h = it.h, n = it.levels, D = mulc(OAK, 0.85);
      box(T, 'i_plain', -w2, w2, 0, h, z1 - 0.015, z1, mulc(OAK, 0.6), 'z');
      for (const x of [-w2, w2]) box(T, 'i_plain', x - 0.02, x + 0.02, 0, h, z0, z1, D, 'zxXt');
      box(T, 'i_plain', -w2, w2, 0, 0.08, z0 + 0.03, z1, mulc(OAK, 0.4), 'z');
      for (let i = 0; i <= n; i++) {
        const y = 0.08 + (h - 0.08) * i / n;
        box(T, 'i_plain', -w2 + 0.02, w2 - 0.02, y, y + 0.025, z0, z1 - 0.015, D, i === n ? 'tbz' : 'tz');
        if (i < n) goods(T, -w2 + 0.04, w2 - 0.04, y + 0.025, z0 + 0.04, z1 - 0.04, (h - 0.08) / n - 0.05, it.goods, i);
      }
      colT(T, -w2 - 0.02, w2 + 0.02, 0, h, z0, z1, 'shelves');
    }
    // goods on a shelf: rows of jars, tins, packets and bottles from the front edge back
    function goods(T, xa, xb, y, za, zb, room, kind, lvl) {
      if (KIT2.goodsRow(T, xa, xb, y, za, zb, room, kind, lvl)) return;                 // trades of their own: boxes, wool, seeds, tins, terrines, film, books, leaflets
      if (kind === 'vases') {                                             // ceramic vases, jugs and stacked terracotta pots
        let x = xa + 0.03;
        while (x < xb - 0.12) { const t = Math.floor(rnd() * 4), cz = za + 0.12, cx = x + 0.08, col = C(['#e8e2d4', '#5a7a8a', '#c8b89a', '#2e4a5a', '#a86a4a'][Math.floor(rnd() * 5)]);
          if (t === 0) { const hh = Math.min(room - 0.02, 0.3); cyl(T, 'i_plain', cx, cz, 0.06, 0.08, y, y + hh * 0.6, 8, col, ''); cyl(T, 'i_plain', cx, cz, 0.08, 0.04, y + hh * 0.6, y + hh, 8, col, 't'); }
          else if (t === 1) { const hh = Math.min(room - 0.02, 0.22); cyl(T, 'i_plain', cx, cz, 0.07, 0.07, y, y + hh, 8, col, 't'); }
          else if (t === 2) for (let k = 0; k < 4; k++) cyl(T, 'i_plain', cx, cz, 0.065, 0.08, y + k * 0.035, y + k * 0.035 + 0.1, 8, C('#a8603e'), 't');
          else { const hh = Math.min(room - 0.02, 0.16); cyl(T, 'i_plain', cx, cz, 0.05, 0.075, y, y + hh, 8, col, 't'); }
          x += 0.19 + rnd() * 0.05; }
        return;
      }
      if (kind === 'relics') {                                            // the town's old things: jugs, a plate on a stand, a bronze figure, books, a lantern
        let x = xa + 0.08;
        while (x < xb - 0.1) { const t = [0, 0, 1, 1, 2, 2, 3, 3, 4][Math.floor(rnd() * 9)], cz = za + 0.12, col = C(['#b8a07a', '#6a5a4a', '#c8c0b0', '#8a4a3a'][Math.floor(rnd() * 4)]);
          if (t === 0) { const hh = Math.min(room - 0.03, 0.26); cyl(T, 'i_plain', x, cz, 0.05, 0.08, y, y + hh * 0.55, 8, col, ''); cyl(T, 'i_plain', x, cz, 0.08, 0.035, y + hh * 0.55, y + hh, 8, col, 't'); x += 0.22; }
          else if (t === 1) { const c0 = PT(T, x, y + 0.13, cz + 0.04), P2 = (a, r) => PT(T, x + Math.cos(a) * r, y + 0.13 + Math.sin(a) * r, cz + 0.04);
            for (let i = 0; i < 10; i++) { const a0 = i / 10 * Math.PI * 2, a1 = (i + 1) / 10 * Math.PI * 2;
              A.tri('i_plain', c0, P2(a0, 0.07), P2(a1, 0.07), C('#ece6d8'), DT(T, 0, 0, -1), CH); quad('i_plain', P2(a0, 0.07), P2(a0, 0.1), P2(a1, 0.1), P2(a1, 0.07), C('#3a5a9a'), DT(T, 0, 0, -1));
              quad('i_plain', P2(a0, 0.1), P2(a0, 0.115), P2(a1, 0.115), P2(a1, 0.1), C('#ece6d8'), DT(T, 0, 0, -1)); }
            box(T, 'i_plain', x - 0.04, x + 0.04, y, y + 0.02, cz + 0.02, cz + 0.08, mulc(OAK, 0.6), 'tzxX'); x += 0.27; }
          else if (t === 2) { const B2 = C('#6a5030'); box(T, 'i_plain', x - 0.04, x + 0.04, y, y + 0.03, cz - 0.04, cz + 0.04, C('#2a2624'), 'tzxX');
            cyl(T, 'i_plain', x, cz, 0.03, 0.022, y + 0.03, y + 0.17, 6, B2, ''); cyl(T, 'i_plain', x, cz, 0.022, 0.0, y + 0.17, y + 0.21, 6, B2, ''); x += 0.16; }
          else if (t === 3) { for (let i = 0; i < 2; i++) box(T, 'i_plain', x - 0.1, x + 0.08, y + i * 0.035, y + i * 0.035 + 0.035, cz - 0.07 + i * 0.01, cz + 0.06, C(['#5a2a22', '#2e3a4a'][i]), 'tzxX'); x += 0.24; }
          else { lantern(T, x, cz, y, 0.55); x += 0.18; }
        }
        return;
      }
      if (kind === 'jars') {                                              // albarelli: white porcelain apothecary jars, a blue band and a label
        for (let x = xa + 0.08; x < xb - 0.06; x += 0.2) { const hh = Math.min(room - 0.03, 0.2 + (Math.floor(rnd() * 3)) * 0.03), cz = za + 0.1;
          cyl(T, 'i_plain', x, cz, 0.06, 0.065, y, y + hh * 0.25, 6, C('#f2efe6'), '');
          cyl(T, 'i_plain', x, cz, 0.065, 0.06, y + hh * 0.25, y + hh * 0.75, 6, C('#2e4f8a'), '');
          cyl(T, 'i_plain', x, cz, 0.06, 0.05, y + hh * 0.75, y + hh, 6, C('#f2efe6'), 't');
          box(T, 'i_plain', x - 0.035, x + 0.035, y + hh * 0.38, y + hh * 0.62, cz - 0.068, cz - 0.064, C('#f4ecd4'), 'z'); }
        return;
      }
      if (kind === 'wine') {                                              // Alsace flûtes (tall, slim, green and brown) and Burgundy bottles, labels out
        let x = xa + 0.05;
        while (x < xb - 0.05) { const flute = rnd() < 0.6, col = C(flute ? (rnd() < 0.6 ? '#2e4a2a' : '#5a3a1a') : '#1e2a1e'), hh = Math.min(room - 0.02, flute ? 0.34 : 0.29), cz = za + 0.08;
          cyl(T, 'i_plain', x, cz, 0.036, 0.036, y, y + hh * 0.66, 5, col, '');
          cyl(T, 'i_plain', x, cz, 0.036, 0.013, y + hh * 0.66, y + hh, 5, col, 't');
          cyl(T, 'i_plain', x, cz, 0.0135, 0.0135, y + hh * 0.86, y + hh, 4, C(rnd() < 0.5 ? '#b81a2a' : '#c8a040'), '');
          box(T, 'i_plain', x - 0.026, x + 0.026, y + hh * 0.18, y + hh * 0.42, cz - 0.04, cz - 0.036, C('#f0e8d4'), 'z');
          x += 0.095; }
        return;
      }
      if (kind === 'specs' || kind === 'watches') {                       // spectacles on little stands, rims and lenses out; or watches on cushions, faces up
        for (let x = xa + 0.08; x < xb - 0.08; x += kind === 'specs' ? 0.16 : 0.12) {
          const cz = za + 0.08, col = C(['#1a1a1a', '#6a3a22', '#2a3a6a', '#a8822e', '#7a2a3a', '#c8c0b0'][Math.floor(rnd() * 6)]);
          if (kind === 'specs') { box(T, 'i_plain', x - 0.006, x + 0.006, y, y + 0.05, cz, cz + 0.012, C('#d8e0e0'), 'zxX');
            for (const dx of [-0.033, 0.033]) { box(T, 'i_plain', x + dx - 0.028, x + dx + 0.028, y + 0.05, y + 0.088, cz - 0.004, cz, col, 'ztxX'); box(T, 'i_plain', x + dx - 0.022, x + dx + 0.022, y + 0.055, y + 0.083, cz - 0.0045, cz - 0.004, C('#c8d8dc'), 'z'); }
            box(T, 'i_plain', x - 0.006, x + 0.006, y + 0.075, y + 0.08, cz - 0.004, cz, col, 'z'); }
          else { box(T, 'i_plain', x - 0.045, x + 0.045, y, y + 0.035, cz - 0.04, cz + 0.04, C('#2a2a3a'), 'tzxX');
            box(T, 'i_plain', x - 0.012, x + 0.012, y + 0.035, y + 0.04, cz - 0.045, cz + 0.045, rnd() < 0.5 ? C('#5a3a22') : C('#c8c0b0'), 'tzZ');
            cyl(T, 'i_plain', x, cz, 0.02, 0.02, y + 0.04, y + 0.05, 10, C(rnd() < 0.6 ? '#c8a050' : '#c8c8c4'), 't'); cyl(T, 'i_plain', x, cz, 0.016, 0.016, y + 0.05, y + 0.051, 10, C('#f2ede0'), 't'); }
        }
        return;
      }
      if (kind === 'hardware') {                                          // paint tins with coloured lids, boxes of nails and screws, coils of rope and wire, brushes
        let x = xa + 0.04;
        while (x < xb - 0.12) { const t = Math.floor(rnd() * 4), cz = za + 0.1;
          if (t === 0) { const c = C(['#c8302a', '#2a5a9a', '#e8c040', '#efe8dc', '#3a7a4a'][Math.floor(rnd() * 5)]); for (let k = 0; k < 2 && x < xb - 0.1; k++, x += 0.13) { cyl(T, 'i_plain', x + 0.06, cz, 0.06, 0.06, y, y + Math.min(room, 0.14), 8, C('#b8b8b4'), ''); cyl(T, 'i_plain', x + 0.06, cz, 0.06, 0.06, y + Math.min(room, 0.14), y + Math.min(room, 0.14) + 0.006, 8, c, 't'); box(T, 'i_plain', x + 0.02, x + 0.1, y + 0.03, y + 0.09, cz - 0.061, cz - 0.06, c, 'z'); } }
          else if (t === 1) { for (let k = 0; k < 3 && x < xb - 0.1; k++, x += 0.1) { box(T, 'i_plain', x, x + 0.09, y, y + 0.07, za + 0.02, za + 0.16, C('#c8a878'), 'tzxX'); box(T, 'i_plain', x + 0.015, x + 0.075, y + 0.02, y + 0.05, za + 0.015, za + 0.02, C('#f2eee4'), 'z'); } }
          else if (t === 2) { const c = C(rnd() < 0.5 ? '#c8b080' : '#a8682a'); for (let k = 0; k < 4; k++) cyl(T, 'i_plain', x + 0.1, cz, 0.1 - k * 0.012, 0.1 - k * 0.012, y + k * 0.02, y + k * 0.02 + 0.02, 10, mulc(c, 1 - k * 0.04), 't'); x += 0.22; }
          else { for (let k = 0; k < 3; k++) { box(T, 'i_plain', x + k * 0.05, x + k * 0.05 + 0.035, y, y + 0.05, cz - 0.03, cz + 0.03, C('#d8c8a0'), 'tzxX'); box(T, 'i_plain', x + k * 0.05 + 0.01, x + k * 0.05 + 0.025, y + 0.05, y + Math.min(room - 0.02, 0.2), cz - 0.01, cz + 0.01, C('#8a5a32'), 'zxX'); } x += 0.17; }
          x += 0.03; }
        return;
      }
      if (kind === 'toys') {                                              // teddy bears, boxed games, wooden trains, balls, spinning tops
        let x = xa + 0.05;
        while (x < xb - 0.14) { const t = Math.floor(rnd() * 5), cz = za + 0.11;
          if (t === 0 && room > 0.24) { const c = C(['#a8743a', '#c89a5a', '#8a5a32'][Math.floor(rnd() * 3)]);
            box(T, 'i_plain', x, x + 0.14, y, y + 0.12, cz - 0.06, cz + 0.06, c, 'tzxX'); box(T, 'i_plain', x + 0.025, x + 0.115, y + 0.12, y + 0.21, cz - 0.045, cz + 0.045, c, 'tzxX');
            for (const ex of [0.03, 0.095]) box(T, 'i_plain', x + ex, x + ex + 0.025, y + 0.2, y + 0.235, cz - 0.015, cz + 0.015, c, 'tzxX');
            box(T, 'i_plain', x + 0.05, x + 0.09, y + 0.15, y + 0.18, cz - 0.05, cz - 0.045, C('#1a1a1a'), 'z'); box(T, 'i_plain', x + 0.04, x + 0.1, y + 0.1, y + 0.12, cz - 0.061, cz - 0.06, C('#c8302a'), 'z'); x += 0.18; }
          else if (t === 1) { for (let k = 0; k < 3 && (k + 1) * 0.05 < room; k++) { const c = MAG[Math.floor(rnd() * MAG.length)]; box(T, 'i_plain', x, x + 0.3, y + k * 0.05, y + k * 0.05 + 0.048, za + 0.02, za + 0.22, c, 'tzxX'); box(T, 'i_plain', x + 0.04, x + 0.26, y + k * 0.05 + 0.012, y + k * 0.05 + 0.036, za + 0.015, za + 0.02, C('#f2eee4'), 'z'); } x += 0.34; }
          else if (t === 2) { for (let k = 0; k < 3; k++) { const c = C(['#c8302a', '#2a5a9a', '#e8c040', '#3a7a4a'][k % 4]); box(T, 'i_plain', x + k * 0.11, x + k * 0.11 + 0.1, y + 0.02, y + 0.08, cz - 0.03, cz + 0.03, c, 'tzxX');
              for (const wx of [0.02, 0.08]) cyl({ ...T, a: T.a }, 'i_plain', x + k * 0.11 + wx, cz - 0.035, 0.02, 0.02, y, y + 0.005, 6, C('#1a1a1a'), 't'); }
            box(T, 'i_plain', x + 0.01, x + 0.05, y + 0.08, y + 0.12, cz - 0.02, cz + 0.02, C('#1a1a1a'), 'tzxX'); x += 0.36; }
          else if (t === 3) { cyl(T, 'i_plain', x + 0.07, cz, 0.06, 0.07, y, y + Math.min(room, 0.13), 8, C(['#c8302a', '#2a5a9a', '#e8c040'][Math.floor(rnd() * 3)]), 't'); x += 0.16; }
          else { cyl(T, 'i_plain', x + 0.05, cz, 0.0, 0.05, y, y + 0.05, 8, C('#c8302a'), ''); cyl(T, 'i_plain', x + 0.05, cz, 0.05, 0.01, y + 0.05, y + 0.08, 8, C('#e8c040'), 't'); x += 0.12; }
          x += 0.03; }
        return;
      }
      if (kind === 'bolts') {                                             // bolts of cloth lying ends out: plain colours, stripes and checks
        let x = xa + 0.03;
        while (x < xb - 0.12) { const c = CLOTH[Math.floor(rnd() * CLOTH.length)], hh = Math.min(room - 0.02, 0.09 + rnd() * 0.06);
          for (let k = 0; k * hh < room - hh && k < 2; k++) { box(T, 'i_plain', x, x + 0.11, y + k * hh, y + (k + 1) * hh - 0.004, za + 0.01, zb - 0.01, k ? mulc(c, 0.9) : c, 'tzxX');
            if (rnd() < 0.3) for (let j = 0; j < 3; j++) box(T, 'i_plain', x + 0.02 + j * 0.03, x + 0.03 + j * 0.03, y + k * hh, y + (k + 1) * hh - 0.004, za + 0.005, za + 0.01, C('#efe8dc'), 'z'); }
          x += 0.125; }
        return;
      }
      if (kind === 'shoes') {                                             // pairs of shoes and boots, toes out: brogues, boots, red heels, a ticket on each
        for (let x = xa + 0.06; x < xb - 0.2; x += 0.24) { const c = C(['#3a2418', '#1a1a1a', '#6a3a22', '#8a2a2a', '#a8742e'][Math.floor(rnd() * 5)]), boot = rnd() < 0.3 && room > 0.2;
          for (const dx of [0, 0.1]) { box(T, 'i_plain', x + dx, x + dx + 0.085, y, y + 0.07, za + 0.02, za + 0.28, c, 'tzxX'); box(T, 'i_plain', x + dx, x + dx + 0.085, y, y + 0.015, za + 0.02, za + 0.28, C('#2a1a12'), 'zxX');
            if (boot) box(T, 'i_plain', x + dx, x + dx + 0.085, y + 0.07, y + 0.18, za + 0.16, za + 0.28, c, 'tzxX'); }
          box(T, 'i_plain', x + 0.04, x + 0.1, y + 0.02, y + 0.05, za + 0.015, za + 0.02, C('#f2eee4'), 'z'); }
        return;
      }
      if (kind === 'wheels') {                                            // whole cheeses maturing on the boards: big wheels, tommes, small rounds
        let x = xa + 0.05;
        while (x < xb - 0.1) { const t = rnd(), r = t < 0.35 ? 0.18 : t < 0.7 ? 0.11 : 0.06, hh = Math.min(room - 0.02, t < 0.35 ? 0.1 : t < 0.7 ? 0.08 : 0.04), col = C(t < 0.35 ? '#c8984a' : t < 0.7 ? (rnd() < 0.5 ? '#9a8a70' : '#d89a3a') : '#efe6d0');
          if (x + 2 * r > xb) break;
          const n = t < 0.7 ? 1 + Math.floor(rnd() * 2) : 1;
          for (let k = 0; k < n && (k + 1) * hh < room; k++) cyl(T, 'i_plain', x + r, za + Math.min(r + 0.02, (zb - za) / 2), r, r * 0.98, y + k * hh, y + (k + 1) * hh - 0.004, 10, k ? mulc(col, 0.92) : col, 't');
          x += 2 * r + 0.03; }
        return;
      }
      if (kind === 'tabac' || kind === 'choco') {                       // cigarette packs in rows (the tabac's wall), or ribboned chocolate boxes stacked
        const T2 = kind === 'tabac' ? ['#c8302a', '#f2eee4', '#c8a040', '#2a3a6a', '#1a1a1a', '#e8e4dc', '#3a7a4a'] : ['#4a2618', '#e8d8b8', '#7a1a22', '#2a1810', '#c8a040', '#f2ece0'];
        let x = xa;
        while (x < xb - 0.06) {
          if (kind === 'tabac') { const c = C(T2[Math.floor(rnd() * T2.length)]), n = 4 + Math.floor(rnd() * 4);
            for (let j = 0; j < n && x + 0.056 < xb; j++, x += 0.058) { const hh = Math.min(room, 0.088);
              box(T, 'i_plain', x, x + 0.056, y, y + hh, za + 0.01, za + 0.04, c, 'tzxX'); box(T, 'i_plain', x, x + 0.056, y + hh * 0.55, y + hh * 0.85, za + 0.005, za + 0.01, C('#f6f2e8'), 'z'); }
            x += 0.02; continue; }
          const c = C(T2[Math.floor(rnd() * T2.length)]), n = 1 + Math.floor(rnd() * 3), bw = 0.14 + rnd() * 0.06, rib = C(rnd() < 0.5 ? '#c8a040' : '#a8202a');
          for (let j = 0; j < n; j++) { const yy = y + j * 0.055; if (yy + 0.05 > y + room) break;
            box(T, 'i_plain', x, x + bw, yy, yy + 0.05, za + 0.01, za + 0.16, j ? mulc(c, 0.94) : c, 'tzxX');
            box(T, 'i_plain', x + bw / 2 - 0.008, x + bw / 2 + 0.008, yy, yy + 0.051, za + 0.005, za + 0.16, rib, 'tz'); }
          x += bw + 0.03; }
        return;
      }
      const pal = { pharma: [['pack', '#f4f2ec'], ['pack', '#e8eef2'], ['tube', '#f0e8e0'], ['brown', '#5a3018'], ['pack', '#f6f0f4'], ['tin', '#3a8a5a'], ['pack', '#eef4ee']], grocery: [['jar', '#a8283a'], ['jar', '#d8782a'], ['jar', '#5a2a52'], ['tin', '#2e5a8a'], ['tin', '#c8a040'], ['pack', '#e8dcc0'], ['pack', '#8a3a2a'], ['bottle', '#6a8a3a']] }[kind];
      let x = xa;
      while (x < xb - 0.06) {
        const [g, c] = pal[(lvl * 3 + Math.floor(rnd() * pal.length)) % pal.length], col = C(c), n = 2 + Math.floor(rnd() * 3);
        const wd = g === 'pack' ? (kind === 'pharma' ? 0.09 : 0.13) : g === 'bottle' || g === 'brown' ? 0.08 : g === 'tube' ? 0.05 : 0.085;
        for (let j = 0; j < n && x + wd < xb; j++, x += wd + 0.01) {
          const cx = x + wd / 2, cz = za + 0.06;
          if (g === 'jar') { const hh = Math.min(room, 0.11); cyl(T, 'i_plain', cx, cz, 0.036, 0.036, y, y + hh, 7, col, ''); cyl(T, 'i_plain', cx, cz, 0.04, 0.038, y + hh, y + hh + 0.02, 7, j % 2 ? C('#e8e2d4') : C('#c84a3a'), 't'); }
          else if (g === 'tin') { cyl(T, 'i_plain', cx, cz, 0.04, 0.04, y, y + Math.min(room, 0.12), 8, col, 't'); box(T, 'i_plain', cx - 0.03, cx + 0.03, y + 0.03, y + 0.07, cz - 0.041, cz - 0.04, C('#f0ead8'), 'z'); }
          else if (g === 'brown') { const hh = Math.min(room, 0.14); cyl(T, 'i_plain', cx, cz, 0.032, 0.032, y, y + hh * 0.75, 6, col, ''); cyl(T, 'i_plain', cx, cz, 0.022, 0.018, y + hh * 0.75, y + hh, 6, C('#f0ece4'), 't'); }
          else if (g === 'tube') { box(T, 'i_plain', x, x + wd, y, y + Math.min(room, 0.16), za + 0.02, za + 0.06, col, 'tzxX'); box(T, 'i_plain', x + 0.01, x + wd - 0.01, y + 0.02, y + 0.05, za + 0.015, za + 0.02, C('#3a8a5a'), 'z'); }
          else if (g === 'pack' && kind === 'pharma') { const hh = Math.min(room, 0.09 + rnd() * 0.08); box(T, 'i_plain', x, x + wd, y, y + hh, za + 0.01, za + 0.09, col, 'tzxX');
            box(T, 'i_plain', x, x + wd, y + hh * 0.6, y + hh * 0.8, za + 0.005, za + 0.01, C(['#2e7a4a', '#c83a3a', '#2e5a9a', '#e88a2a'][Math.floor(rnd() * 4)]), 'z'); }
          else if (g === 'pack') { const hh = Math.min(room, 0.2 + rnd() * 0.06); box(T, 'i_plain', x, x + wd, y, y + hh, za + 0.01, za + 0.08, col, 'tzxX'); box(T, 'i_plain', x + 0.02, x + wd - 0.02, y + hh * 0.45, y + hh * 0.75, za + 0.005, za + 0.01, C('#f6f0e0'), 'z'); }
          else { const hh = Math.min(room, 0.24); cyl(T, 'i_plain', cx, cz, 0.035, 0.035, y, y + hh * 0.7, 6, col, ''); cyl(T, 'i_plain', cx, cz, 0.035, 0.013, y + hh * 0.7, y + hh, 6, col, 't'); }
        }
        x += 0.03;
      }
    }
    // ---- a wicker stand of standing baguettes by the window
    function baskets(it, T, w2, z0, z1) {
      for (const x of [-w2 + 0.04, w2 - 0.04]) for (const z of [z0 + 0.04, z1 - 0.04]) box(T, 'i_plain', x - 0.02, x + 0.02, 0, it.h, z - 0.02, z + 0.02, mulc(OAK, 0.7), 'xXzZ');
      basket(T, -w2, w2, it.h - 0.32, it.h, z0, z1);
      for (let x = -w2 + 0.07; x < w2 - 0.04; x += 0.07) for (const z of [z0 + 0.1, 0, z1 - 0.1]) baguette(T, x, it.h - 0.3, z, 0.6 + rnd() * 0.1, 2, (rnd() - 0.5) * 0.3);
      colT(T, -w2, w2, 0, it.h + 0.3, z0, z1, 'bread stand');
    }
    // ---- cut flowers: a bunch fanning out of a bucket (stems as crossed blades, heads as small blocks, some leaves)
    const FLOWERS = [['#c8302a', 0.05], ['#f2ece0', 0.05], ['#e8a0b0', 0.06], ['#d86a2a', 0.05], ['#e8c840', 0.05], ['#8a4a9a', 0.04], ['#b81a3a', 0.06], ['#f0c8a8', 0.07]].map(([c, r]) => [C(c), r]);
    const STEM = C('#4a6a32'), LEAF = C('#3d5e2c');
    function bunch(T, x, z, y, len, n, fl) {
      const [hc, hr] = fl, form = Math.floor(rnd() * 4);                       // one kind of flower to a bucket
      for (let i = 0; i < n; i++) {
        const t = i / n * Math.PI * 2 + rnd(), spread = 0.05 + rnd() * 0.06, L = len * (0.85 + rnd() * 0.25);
        const tx = x + Math.cos(t) * spread * 2.2, tz = z + Math.sin(t) * spread * 2.2, ty = y + L;
        KIT2.flower(T, x + Math.cos(t) * 0.02, y, z + Math.sin(t) * 0.02, tx, ty, tz, mulc(hc, 0.88 + rnd() * 0.24), form, hr * 0.62 + 0.004);
      }
    }
    const bucket = (T, x, z, y, fl) => {
      cyl(T, 'i_zinc', x, z, 0.1, 0.125, y, y + 0.3, 10, [1.25, 1.25, 1.28], '');
      cyl(T, 'i_zinc', x, z, 0.127, 0.127, y + 0.27, y + 0.3, 10, [1.4, 1.4, 1.42], 't');
      cyl(T, 'i_plain', x, z, 0.12, 0.12, y + 0.22, y + 0.22, 10, C('#2e3a34'), 't');                   // water, dark
      bunch(T, x, z, y + 0.12, 0.42 + rnd() * 0.25, 9 + Math.floor(rnd() * 5), fl);
    };
    // ---- tiered staging of flower buckets (steps 0.3 m); one tier = a low window bench
    function staging(it, T, w2, z0, z1) {
      const n = it.tiers, step = it.dp / n, D = mulc(OAK, 0.9);
      for (let k = 0; k < n; k++) {
        const za = z0 + step * k, zb = z1, yt = it.h * (k + 1) / n;
        box(T, 'i_plain', -w2, w2, yt - 0.03, yt, za, za + step, OAK, 'tzxX');
        box(T, 'i_plain', -w2, w2, 0, yt - 0.03, za, za + 0.02, D, 'zxX');
        for (const x of [-w2 + 0.03, w2 - 0.03]) box(T, 'i_plain', x - 0.025, x + 0.025, 0, yt, za + 0.02, Math.min(zb, za + step), mulc(D, 0.8), 'xX');
        for (let x = -w2 + 0.2; x < w2 - 0.12; x += 0.3) bucket(T, x + (rnd() - 0.5) * 0.04, za + step / 2, yt, FLOWERS[Math.floor(rnd() * FLOWERS.length)]);
      }
      colT(T, -w2, w2, 0, it.h + 0.1, z0, z1, 'flower staging');
    }
    const plant = (it, T) => KIT2.plant(it, T);                            // pot plants: shopwindow.mjs
    // ---- apothecary wall: a run of small drawers with brass knobs and label plates under a worktop, open shelves of jars over it
    function drawers(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.55), zu = z1 - 0.32, cols = Math.max(2, Math.round(it.w / 0.34)), dw = it.w / cols;
      box(T, 'i_plain', -w2, w2, 0, 0.1, z0 + 0.04, z1, mulc(D, 0.6), 'z');
      for (let c = 0; c < cols; c++) for (let r2 = 0; r2 < 4; r2++) {
        const xa = -w2 + c * dw + 0.012, xb = xa + dw - 0.024, ya = 0.1 + r2 * 0.2 + 0.012, yb = ya + 0.176;
        box(T, 'i_plain', xa, xb, ya, yb, z0 + 0.02, z0 + 0.035, mulc(D, 1.12), 'zt');
        box(T, 'i_plain', (xa + xb) / 2 - 0.045, (xa + xb) / 2 + 0.045, yb - 0.075, yb - 0.04, z0 + 0.015, z0 + 0.02, C('#f0e8d4'), 'z');
        box(T, 'i_plain', (xa + xb) / 2 - 0.012, (xa + xb) / 2 + 0.012, ya + 0.05, ya + 0.075, z0 + 0.0, z0 + 0.015, BRASS, 'zt');
      }
      box(T, 'i_plain', -w2, w2, 0.1, 0.9, z0 + 0.035, z1, D, 'xX');
      box(T, 'i_plain', -w2 - 0.01, w2 + 0.01, 0.9, 0.94, z0 - 0.02, z1, mulc(D, 1.25), 'tbzxX');
      box(T, 'i_plain', -w2, w2, 0.94, h, z1 - 0.02, z1, mulc(D, 0.75), 'z');
      for (const x of [-w2, w2]) box(T, 'i_plain', x - 0.025, x + 0.025, 0.94, h, zu, z1, D, 'zxX');
      for (let x = -w2 + 1.4; x < w2 - 0.5; x += 1.4) box(T, 'i_plain', x - 0.02, x + 0.02, 0.94, h, zu, z1, D, 'zxX');
      for (const y of [1.3, 1.68, 2.06]) { box(T, 'i_plain', -w2, w2, y - 0.025, y, zu, z1, mulc(D, 1.15), 'tzb'); goods(T, -w2 + 0.04, w2 - 0.04, y, zu + 0.02, z1 - 0.02, 0.33, it.goods ?? 'jars', 0); }
      goods(T, -w2 + 0.04, w2 - 0.04, 0.94, zu + 0.02, z1 - 0.02, 0.3, it.goods ?? 'jars', 0);
      box(T, 'i_plain', -w2 - 0.03, w2 + 0.03, h - 0.12, h, zu - 0.05, z1, mulc(D, 1.1), 'tbzxX');
      box(T, 'i_plain', -w2 - 0.06, w2 + 0.06, h, h + 0.05, zu - 0.08, z1, mulc(D, 1.2), 'tbzxX');
      colT(T, -w2, w2, 0, 0.94, z0, z1, 'apothecary drawers'); colT(T, -w2, w2, 0.94, h, zu, z1, 'apothecary shelves');
    }
    // ---- a glazed display cabinet: plinth, glass doors with a centre stile, four glass shelves of boxes
    function vitrine(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.55), ys = [0.14, 0.6, 1.05, 1.5];
      box(T, 'i_plain', -w2, w2, 0, 0.12, z0 + 0.03, z1, mulc(D, 0.6), 'zt');
      box(T, 'i_plain', -w2, w2, 0.12, h, z1 - 0.02, z1, C(it.back ?? '#e8e4da'), 'z');
      for (const x of [-w2, w2]) box(T, 'i_plain', x - 0.03, x + 0.03, 0.12, h, z0, z1, D, 'zxX');
      for (const x of [0]) box(T, 'i_plain', x - 0.02, x + 0.02, 0.12, h - 0.1, z0, z0 + 0.03, D, 'zxX');
      box(T, 'i_plain', -w2 - 0.04, w2 + 0.04, h - 0.1, h + 0.04, z0 - 0.04, z1, mulc(D, 1.1), 'tbzxX');
      for (const y of ys) { box(T, 'i_plain', -w2 + 0.03, w2 - 0.03, y - 0.01, y, z0 + 0.04, z1 - 0.02, C('#cfd8d6'), 't'); goods(T, -w2 + 0.05, w2 - 0.05, y, z0 + 0.06, z1 - 0.04, 0.3, it.goods ?? 'pharma', ys.indexOf(y)); }
      A.quad('glazing', PT(T, -w2, 0.12, z0 + 0.01), PT(T, -w2, h - 0.1, z0 + 0.01), PT(T, w2, h - 0.1, z0 + 0.01), PT(T, w2, 0.12, z0 + 0.01), WH, null, CH);
      for (const x of [-0.06, 0.06]) box(T, 'i_plain', x - 0.008, x + 0.008, 1.05, 1.15, z0 - 0.02, z0, BRASS, 'zxX');
      colT(T, -w2, w2, 0, h, z0, z1, 'display cabinet');
    }
    // ================================================ the museum
    // ---- a marble bust on a stone pedestal (the villa's builder), a brass name plate
    function bust(it, T, w2) {
      const S2 = C('#d4cebe'), M2 = C('#f2eee4'), hp = 1.12;
      box(T, 'i_plain', -w2, w2, 0, 0.08, -w2, w2, mulc(S2, 0.85), 'tzZxX');
      box(T, 'i_plain', -w2 + 0.04, w2 - 0.04, 0.08, hp - 0.06, -w2 + 0.04, w2 - 0.04, S2, 'zZxX');
      box(T, 'i_plain', -w2 - 0.02, w2 + 0.02, hp - 0.06, hp, -w2 - 0.02, w2 + 0.02, mulc(S2, 1.05), 'tbzZxX');
      box(T, 'i_plain', -0.08, 0.08, 0.62, 0.68, -w2 + 0.035, -w2 + 0.04, BRASS, 'z');
      cyl(T, 'i_plain', 0, 0, 0.09, 0.07, hp, hp + 0.07, 8, M2, 't');                                    // socle
      box(T, 'i_plain', -0.14, 0.14, hp + 0.07, hp + 0.22, -0.07, 0.07, M2, 'zZxX');                    // chest
      box(T, 'i_plain', -0.21, 0.21, hp + 0.2, hp + 0.29, -0.08, 0.07, M2, 'tzZxX');                    // shoulders
      cyl(T, 'i_plain', 0, 0, 0.048, 0.045, hp + 0.29, hp + 0.36, 8, M2, '');                           // neck
      const prof = [[0.055, 0.36], [0.085, 0.41], [0.095, 0.47], [0.085, 0.53], [0.05, 0.58], [0.0, 0.6]];
      for (let i = 0; i + 1 < prof.length; i++) cyl(T, 'i_plain', 0, 0.005, prof[i][0], prof[i + 1][0], hp + prof[i][1], hp + prof[i + 1][1], 10, M2, '');
      box(T, 'i_plain', -0.014, 0.014, hp + 0.43, hp + 0.48, -0.112, -0.09, M2, 'tbzxX');               // nose
      if (it.cap) {                                                                                     // Marianne: the Phrygian cap folded forward, hair gathered behind, a tricolour cockade
        cyl(T, 'i_plain', 0, 0.01, 0.1, 0.085, hp + 0.5, hp + 0.6, 10, M2, ''); cyl(T, 'i_plain', 0, -0.01, 0.085, 0.045, hp + 0.6, hp + 0.69, 8, M2, '');
        cyl(T, 'i_plain', 0, -0.06, 0.045, 0.03, hp + 0.6, hp + 0.66, 8, M2, 't');                       // its point folded forward over the brow
        box(T, 'i_plain', -0.07, 0.07, hp + 0.36, hp + 0.5, 0.05, 0.11, M2, 'tbZxX');
        for (const [r2, c] of [[0.032, '#2a3e8a'], [0.021, '#f2eee4'], [0.01, '#c8282e']]) cyl(T, 'i_plain', 0.072, -0.05, r2, r2, hp + 0.54 - 0.002, hp + 0.56 + (0.04 - r2) * 0.1, 8, C(c), 't');
      } else box(T, 'i_plain', -0.06, 0.06, hp + 0.4, hp + 0.43, -0.098, -0.085, mulc(M2, 0.9), 'tz');          // moustache
      colT(T, -w2, w2, 0, it.h, -w2, w2, 'bust');
    }
    // ---- a leather museum bench: buttoned top on an oak frame
    function ottoman(it, T, w2, z0, z1) {
      const L = C('#5a2a22'), D = mulc(OAK, 0.55), h = it.h;
      for (const x of [-w2 + 0.06, w2 - 0.06]) for (const z of [z0 + 0.06, z1 - 0.06]) cyl(T, 'i_plain', x, z, 0.024, 0.017, 0, h - 0.15, 6, D, '');
      box(T, 'i_plain', -w2, w2, h - 0.16, h - 0.1, z0, z1, D, 'bzZxX');
      box(T, 'i_plain', -w2 + 0.01, w2 - 0.01, h - 0.1, h, z0 + 0.01, z1 - 0.01, L, 'tzZxX');
      for (let x = -w2 + 0.2; x < w2 - 0.1; x += 0.25) box(T, 'i_plain', x - 0.012, x + 0.012, h, h + 0.003, -0.012, 0.012, mulc(L, 0.55), 't');
      colT(T, -w2, w2, 0, h, z0, z1, 'museum bench');
      SEAT(T, 0, (z0 + z1) / 2, h, [0, -1], 'bench', w2 - 0.25, { two: 1 });
    }
    // ---- a table case: oak legs and apron, a velvet bed of deeds, keys, coins and a pocket watch under glass
    function showcase(it, T, w2, z0, z1) {
      const D = mulc(OAK, 0.6), h = it.h, yt = h - 0.16, gq = (a, b, c, d) => A.quad('glazing', PT(T, ...a), PT(T, ...b), PT(T, ...c), PT(T, ...d), WH, null, CH);
      for (const x of [-w2 + 0.05, w2 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) box(T, 'i_plain', x - 0.025, x + 0.025, 0, yt, z - 0.025, z + 0.025, D, 'zZxX');
      box(T, 'i_plain', -w2, w2, yt - 0.1, yt, z0, z1, D, 'bzZxX');
      box(T, 'i_plain', -w2 + 0.03, w2 - 0.03, yt, yt + 0.004, z0 + 0.03, z1 - 0.03, C('#3a2238'), 't');
      const yy = yt + 0.004, PAPER = C('#e6d8b4'), INK = C('#4a3a2a');
      for (const [x, z, a] of [[-w2 + 0.22, -0.05, 0.1], [-w2 + 0.48, 0.06, -0.08]]) {                  // two deeds, ruled with ink, a red seal
        const P2 = { ...loc(T, x, z, a), a: T.a + a };
        box(P2, 'i_plain', -0.11, 0.11, yy, yy + 0.002, -0.15, 0.15, PAPER, 't');
        for (let r2 = -0.1; r2 < 0.09; r2 += 0.03) box(P2, 'i_plain', -0.08, 0.08 - (r2 > 0.06 ? 0.05 : 0), yy + 0.002, yy + 0.0025, r2, r2 + 0.006, INK, 't');
        cyl(P2, 'i_plain', 0.05, 0.12, 0.018, 0.018, yy + 0.002, yy + 0.008, 8, C('#9a1a1a'), 't');
      }
      for (let k = 0; k < 3; k++) { const x = 0.05 + k * 0.1, z = -0.12 + k * 0.03;                     // the old town keys
        cyl(T, 'i_plain', x, z - 0.07, 0.022, 0.022, yy, yy + 0.008, 8, mulc(BRASS, 0.8), 't'); box(T, 'i_plain', x - 0.005, x + 0.005, yy, yy + 0.008, z - 0.05, z + 0.08, mulc(BRASS, 0.8), 't');
        box(T, 'i_plain', x, x + 0.025, yy, yy + 0.008, z + 0.05, z + 0.075, mulc(BRASS, 0.8), 't'); }
      for (let k = 0; k < 6; k++) cyl(T, 'i_plain', w2 - 0.25 + (k % 3) * 0.05, 0.08 + Math.floor(k / 3) * 0.05, 0.015, 0.015, yy, yy + 0.003, 8, C(k % 2 ? '#a8a49a' : '#a87a3a'), 't');
      cyl(T, 'i_plain', w2 - 0.18, -0.08, 0.032, 0.032, yy, yy + 0.01, 10, C('#c8c4ba'), 't'); cyl(T, 'i_plain', w2 - 0.18, -0.08, 0.026, 0.026, yy + 0.01, yy + 0.011, 10, C('#f2ecdc'), 't');
      for (const [a, b, c, d] of [[[-w2, yt, z0], [-w2, h - 0.02, z0], [w2, h - 0.02, z0], [w2, yt, z0]], [[-w2, yt, z1], [-w2, h - 0.02, z1], [w2, h - 0.02, z1], [w2, yt, z1]],
        [[-w2, yt, z0], [-w2, h - 0.02, z0], [-w2, h - 0.02, z1], [-w2, yt, z1]], [[w2, yt, z0], [w2, h - 0.02, z0], [w2, h - 0.02, z1], [w2, yt, z1]],
        [[-w2, h - 0.02, z0], [-w2, h - 0.02, z1], [w2, h - 0.02, z1], [w2, h - 0.02, z0]]]) gq(a, b, c, d);
      for (const [xa, xb, za, zb] of [[-w2, w2, z0, z0 + 0.03], [-w2, w2, z1 - 0.03, z1], [-w2, -w2 + 0.03, z0, z1], [w2 - 0.03, w2, z0, z1]]) box(T, 'i_plain', xa, xb, h - 0.02, h, za, zb, D, 'tzZxX');
      colT(T, -w2, w2, 0, h, z0, z1, 'table case');
    }
    // ---- the town in a glass case: the canal and its quays, the bridges, rows of houses, the church, the villa
    function model(it, T, w2, z0, z1) {
      const D = mulc(OAK, 0.6), h = it.h, yb = h - 0.1, gq = (a, b, c, d) => A.quad('glazing', PT(T, ...a), PT(T, ...b), PT(T, ...c), PT(T, ...d), WH, null, CH);
      for (const x of [-w2 + 0.06, w2 - 0.06]) for (const z of [z0 + 0.06, z1 - 0.06]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, yb - 0.08, z - 0.03, z + 0.03, D, 'zZxX');
      box(T, 'i_plain', -w2, w2, yb - 0.08, yb, z0, z1, D, 'bzZxX');
      const xa = -w2 + 0.05, xb = w2 - 0.05, za = z0 + 0.05, zb = z1 - 0.05;
      box(T, 'i_plain', xa, xb, yb, yb + 0.008, za, zb, C('#9aa286'), 't');
      box(T, 'i_plain', xa, xb, yb + 0.008, yb + 0.012, -0.11, 0.11, C('#c8c0a8'), 't');
      box(T, 'i_plain', xa, xb, yb + 0.012, yb + 0.013, -0.07, 0.07, C('#4a6a8a'), 't');
      for (const x of [-0.55, 0.05, 0.6]) box(T, 'i_plain', x - 0.03, x + 0.03, yb + 0.012, yb + 0.03, -0.11, 0.11, C('#b8b0a0'), 'tzZxX');
      const WC = ['#e6dcc4', '#d8b878', '#d8a8a0', '#c8c4b8', '#e0cfa0'].map(C), RC = [C('#4a5058'), C('#8a4a3a')];
      for (const sg of [-1, 1]) for (const row of [0, 1]) {
        let x = xa + 0.03;
        while (x < xb - 0.05) {
          const hw = 0.03 + rnd() * 0.015, dp = 0.07 + rnd() * 0.03, hh = 0.04 + rnd() * 0.05, z0b = sg * (0.13 + row * 0.13), z1b = z0b + sg * dp;
          if (!(row && Math.abs(x - 0.55) < 0.12 && sg > 0) && !(row && Math.abs(x) < 0.12 && sg < 0)) {
            box(T, 'i_plain', x - hw, x + hw, yb + 0.012, yb + 0.012 + hh, Math.min(z0b, z1b), Math.max(z0b, z1b), WC[Math.floor(rnd() * WC.length)], 'zZxX');
            box(T, 'i_plain', x - hw - 0.004, x + hw + 0.004, yb + 0.012 + hh, yb + 0.026 + hh, Math.min(z0b, z1b) - 0.004, Math.max(z0b, z1b) + 0.004, RC[rnd() < 0.8 ? 0 : 1], 'tzZxX');
          }
          x += 2 * hw + 0.012;
        }
      }
      const zc = 0.32;                                                                                    // the church and its tower
      box(T, 'i_plain', 0.47, 0.65, yb + 0.012, yb + 0.1, zc - 0.05, zc + 0.05, C('#c8b89a'), 'zZxX'); box(T, 'i_plain', 0.47, 0.65, yb + 0.1, yb + 0.12, zc - 0.055, zc + 0.055, C('#7a4a3a'), 'tzZxX');
      box(T, 'i_plain', 0.42, 0.47, yb + 0.012, yb + 0.2, zc - 0.025, zc + 0.025, C('#c8b89a'), 'tzZxX'); cyl(T, 'i_plain', 0.445, zc, 0.035, 0, yb + 0.2, yb + 0.29, 8, C('#4a5058'), '');
      box(T, 'i_plain', -0.1, 0.1, yb + 0.012, yb + 0.09, -0.36, -0.29, C('#d8b34a'), 'zZxX'); box(T, 'i_plain', -0.105, 0.105, yb + 0.09, yb + 0.11, -0.365, -0.285, C('#4a5560'), 'tzZxX');   // the villa
      cyl(T, 'i_plain', 0, -0.29, 0.022, 0.022, yb + 0.012, yb + 0.13, 8, C('#d8b34a'), ''); cyl(T, 'i_plain', 0, -0.29, 0.026, 0, yb + 0.13, yb + 0.17, 8, C('#4a5560'), '');
      for (let x = -0.08; x < 0.1; x += 0.04) for (const z of [-0.2, -0.25]) cyl(T, 'i_plain', x + (z < -0.22 ? 0.02 : 0), z, 0.014, 0.008, yb + 0.02, yb + 0.05, 5, C('#5a7a3a'), 't');
      const yg = yb + 0.34;                                                                               // the glass cover in a brass frame
      for (const [a, b, c, d] of [[[xa, yb, za], [xa, yg, za], [xb, yg, za], [xb, yb, za]], [[xa, yb, zb], [xa, yg, zb], [xb, yg, zb], [xb, yb, zb]],
        [[xa, yb, za], [xa, yg, za], [xa, yg, zb], [xa, yb, zb]], [[xb, yb, za], [xb, yg, za], [xb, yg, zb], [xb, yb, zb]], [[xa, yg, za], [xa, yg, zb], [xb, yg, zb], [xb, yg, za]]]) gq(a, b, c, d);
      for (const [x, z] of [[xa, za], [xb, za], [xa, zb], [xb, zb]]) box(T, 'i_plain', x - 0.008, x + 0.008, yb, yg, z - 0.008, z + 0.008, BRASS, 'zZxX');
      for (const [p0, p1, q0, q1] of [[xa, xb, za - 0.008, za + 0.008], [xa, xb, zb - 0.008, zb + 0.008], [xa - 0.008, xa + 0.008, za, zb], [xb - 0.008, xb + 0.008, za, zb]]) box(T, 'i_plain', p0, p1, yg, yg + 0.012, q0, q1, BRASS, 'tzZxX');
      colT(T, -w2, w2, 0, yg, z0, z1, 'town model');
    }
    // ---- a gondola: a low double-sided unit of shelves in the middle of the shop
    function gondola(it, T, w2, z0, z1) {
      const h = it.h, D = C('#e6e2d8');
      box(T, 'i_plain', -w2, w2, 0, 0.1, z0 + 0.03, z1 - 0.03, mulc(OAK, 0.5), 'zZxXt');
      box(T, 'i_plain', -w2, w2, 0.1, h, -0.02, 0.02, D, 'xXt');
      for (const x of [-w2, w2]) { box(T, 'i_plain', x - 0.02, x + 0.02, 0.1, h, z0, z1, C('#8a6238'), 'zZxXt');
        const e = x + Math.sign(x) * 0.026, a = Math.min(x, e), b = Math.max(x, e), c = mulc(PAINT, 1.5), f = x < 0 ? 'xtbzZ' : 'XtbzZ';   // the end: two painted panels in its oak, a price card
        for (const [ya, yb] of [[0.18, h * 0.5 - 0.03], [h * 0.5 + 0.03, h - 0.07]]) box(T, 'i_plain', a, b, ya, yb, z0 + 0.06, z1 - 0.06, c, f);
        box(T, 'i_plain', Math.min(x, e * 1.002), Math.max(x, e * 1.002), h - 0.3, h - 0.16, -0.1, 0.1, C('#efe8d4'), f); }
      for (const [zz0, zz1, sg] of [[z0, -0.02, -1], [0.02, z1, 1]]) for (const [i, y] of [0.1, 0.5, 0.9].entries()) {
        box(T, 'i_plain', -w2 + 0.02, w2 - 0.02, y, y + 0.02, zz0, zz1, D, sg < 0 ? 'tz' : 'tZ');
        if (sg < 0) goods(T, -w2 + 0.04, w2 - 0.04, y + 0.02, zz0 + 0.02, zz1 - 0.02, 0.34, it.goods ?? 'pharma', i);
        else goods({ ...T, s: T.s, d: T.d, a: T.a + Math.PI }, -w2 + 0.04, w2 - 0.04, y + 0.02, -zz1 + 0.02, -zz0 - 0.02, 0.34, it.goods ?? 'pharma', i + 1);
      }
      box(T, 'i_plain', -w2, w2, h, h + 0.03, z0, z1, mulc(OAK, 0.8), 'tbzZxX');
      colT(T, -w2, w2, 0, h, z0, z1, 'gondola');
    }
    // ---- a waiting bench: oak seat and slatted back on turned legs
    function bench(it, T, w2, z0, z1) {
      const D = mulc(OAK, 0.6);
      for (const x of [-w2 + 0.06, w2 - 0.06]) for (const z of [z0 + 0.05, z1 - 0.05]) cyl(T, 'i_plain', x, z, 0.025, 0.02, 0, it.h, 6, D, '');
      box(T, 'i_plain', -w2, w2, it.h - 0.04, it.h, z0, z1, mulc(OAK, 0.85), 'tbzZxX');
      for (const x of [-w2 + 0.06, w2 - 0.06]) box(T, 'i_plain', x - 0.02, x + 0.02, it.h, it.h + 0.42, z1 - 0.06, z1 - 0.02, D, 'zZxX');
      for (const y of [0.18, 0.32]) box(T, 'i_plain', -w2 + 0.04, w2 - 0.04, it.h + y, it.h + y + 0.08, z1 - 0.06, z1 - 0.03, mulc(OAK, 0.85), 'tbzZ');
      colT(T, -w2, w2, 0, it.h + 0.5, z0, z1, 'bench');
      SEAT(T, 0, z0 + 0.2, it.h, [0, -1], 'bench', w2 - 0.25);
    }
    // ---- the old weighing scale: cream enamel platform and column, a round dial with a red pointer
    function weigh(it, T) {
      const E = C('#e8e0cc');
      box(T, 'i_plain', -0.22, 0.22, 0, 0.08, -0.25, 0.2, E, 'tzZxX'); box(T, 'i_plain', -0.2, 0.2, 0.08, 0.085, -0.23, 0.1, C('#3a3a38'), 't');
      box(T, 'i_plain', -0.05, 0.05, 0.08, 1.25, 0.12, 0.2, E, 'zZxX');
      const cT = { ...loc(T, 0, 0.12), a: T.a }, c0 = PT(cT, 0, 1.4, -0.03);
      for (let i = 0; i < 16; i++) { const t0 = i / 16 * Math.PI * 2, t1 = (i + 1) / 16 * Math.PI * 2;
        A.tri('i_plain', c0, PT(cT, Math.cos(t0) * 0.17, 1.4 + Math.sin(t0) * 0.17, -0.03), PT(cT, Math.cos(t1) * 0.17, 1.4 + Math.sin(t1) * 0.17, -0.03), C('#f6f2e6'), DT(cT, 0, 0, -1), CH);
        quad('i_plain', PT(cT, Math.cos(t0) * 0.17, 1.4 + Math.sin(t0) * 0.17, -0.035), PT(cT, Math.cos(t1) * 0.17, 1.4 + Math.sin(t1) * 0.17, -0.035), PT(cT, Math.cos(t1) * 0.2, 1.4 + Math.sin(t1) * 0.2, -0.035), PT(cT, Math.cos(t0) * 0.2, 1.4 + Math.sin(t0) * 0.2, -0.035), E, DT(cT, 0, 0, -1)); }
      box(cT, 'i_plain', -0.2, 0.2, 1.2, 1.6, -0.03, 0.06, E, 'tbZxX');
      box(cT, 'i_plain', -0.004, 0.004, 1.4, 1.54, -0.04, -0.035, C('#c02a24'), 'z');
      colT(T, -0.22, 0.22, 0, 1.6, -0.25, 0.2, 'weighing scale');
    }
    // ---- the green cross hung out over the street on a bracket (lit: it glows)
    function cross(it, T, w2) {
      const y = it.y, a = 0.12, b = w2, G = [0.08, 0.9, 0.3];
      box(T, 'i_plain', w2, w2 + 0.62, y - 0.02, y + 0.02, -0.02, 0.02, IRON, 'tbzZ');
      box(T, 'i_plain', w2 + 0.58, w2 + 0.62, y - 0.15, y + 0.15, -0.04, 0.04, IRON, 'zZxX');
      A.shade = null;
      box(T, 'i_plain', -a, a, y - b, y + b, -0.05, 0.05, G, 'tbzZxX'); box(T, 'i_plain', -b, -a, y - a, y + a, -0.05, 0.05, G, 'tbzZx'); box(T, 'i_plain', a, b, y - a, y + a, -0.05, 0.05, G, 'tbzZX');
      A.shade = shade;
    }
    // ---- produce: a stand of sloped wooden crates (two tiers), fruit and vegetables heaped in them
    const PRODUCE = [['apple', '#b8282a'], ['apple', '#8aa83a'], ['orange', '#e88a1a'], ['lemon', '#e8d23a'], ['tomato', '#d8301e'], ['potato', '#b89a6a'], ['onion', '#c8884a'], ['leek', '#6a9a4a'], ['carrot', '#e0701e'], ['pear', '#c8b84a']];
    function crate(T, xa, xb, y, za, zb, tilt) {
      const yb = (z) => y + (z - za) * tilt;
      quad('i_plain', PT(T, xa, yb(za), za), PT(T, xa, yb(zb), zb), PT(T, xb, yb(zb), zb), PT(T, xb, yb(za), za), mulc(OAK, 0.85), DT(T, 0, 1, -tilt));
      for (const [x0, x1] of [[xa, xa + 0.015], [xb - 0.015, xb]]) box(T, 'i_plain', x0, x1, yb(za), yb(zb) + 0.06, za, zb, mulc(OAK, 1.05), 'tzZxX');
      box(T, 'i_plain', xa, xb, yb(za), yb(za) + 0.05, za, za + 0.015, mulc(OAK, 1.05), 'tzZ');
      const [kind, c] = PRODUCE[Math.floor(rnd() * PRODUCE.length)], col = C(c);
      for (let z = za + 0.05; z < zb - 0.03; z += 0.085) for (let x = xa + 0.05; x < xb - 0.03; x += 0.085) {
        const yy = yb(z) + 0.01 + (rnd() * 0.02), r = kind === 'potato' ? 0.04 : 0.046, cc = mulc(col, 0.9 + rnd() * 0.2);
        if (kind === 'leek' || kind === 'carrot') { if ((x - xa) % 0.15 > 0.08) continue; box({ ...loc(T, x, z, 0.1 * rnd()), a: T.a }, 'i_plain', -0.018, 0.018, yy, yy + 0.03, -0.12, 0.12, cc, 'tzZxX'); if (kind === 'leek') box({ ...loc(T, x, z), a: T.a }, 'i_plain', -0.02, 0.02, yy, yy + 0.035, -0.12, -0.06, C('#e8e4c8'), 'tzZxX'); continue; }
        cyl({ ...loc(T, x, z), a: T.a }, 'i_plain', 0, 0, r, r * 0.8, yy, yy + r * 1.1, 6, cc, 't');
      }
    }
    function crates(it, T, w2, z0, z1) {
      const D = mulc(OAK, 0.65), h = it.h;
      for (const x of [-w2, w2]) { box(T, 'i_plain', x - 0.025, x + 0.025, 0, h * 0.55, z0, z0 + 0.05, D, 'zZxX'); box(T, 'i_plain', x - 0.025, x + 0.025, 0, h, z1 - 0.05, z1, D, 'zZxX'); }
      const n = Math.max(1, Math.round(it.w / 0.45)), cw = it.w / n;
      for (let k = 0; k < n; k++) { const xa = -w2 + k * cw + 0.01, xb = xa + cw - 0.02;
        crate(T, xa, xb, h * 0.45, z0, (z0 + z1) / 2 + 0.04, 0.35);
        crate(T, xa, xb, h * 0.75, (z0 + z1) / 2 - 0.02, z1, 0.35); }
      colT(T, -w2, w2, 0, h, z0, z1, 'produce stand');
    }
    // ---- burlap sacks rolled down, heaped with potatoes and onions
    function sacks(it, T, w2) {
      for (const [x, kind] of [[-w2 / 2, 'potato'], [w2 / 2, 'onion']]) {
        const col = C(PRODUCE.find(p => p[0] === kind)[1]);
        cyl(T, 'i_plain', x, 0, 0.2, 0.23, 0, it.h * 0.7, 9, C('#9a845a'), '');
        cyl(T, 'i_plain', x, 0, 0.25, 0.24, it.h * 0.62, it.h * 0.72, 9, C('#a8925e'), 't');
        for (let i = 0; i < 9; i++) { const t = i / 9 * Math.PI * 2 + rnd(), r = i < 6 ? 0.12 : 0.0, yy = it.h * 0.68 + (i < 6 ? 0 : 0.04);
          cyl({ ...loc(T, x + Math.cos(t) * r, Math.sin(t) * r), a: T.a }, 'i_plain', 0, 0, 0.045, 0.035, yy, yy + 0.06, 6, mulc(col, 0.9 + rnd() * 0.2), 't'); }
      }
      colT(T, -w2 - 0.05, w2 + 0.05, 0, it.h, -0.3, 0.3, 'sacks');
    }
    // ---- a rail of saucissons and garlic hung from the beams over the counter
    function hang(it, T, w2) {
      const y = it.y;
      box(T, 'i_plain', -w2, w2, y + 0.5, y + 0.52, -0.012, 0.012, IRON, 'tbzZ');
      for (const x of [-w2 + 0.05, w2 - 0.05]) box(T, 'i_plain', x - 0.006, x + 0.006, y + 0.52, yc, -0.006, 0.006, IRON, 'xXzZ');
      for (let x = -w2 + 0.15; x < w2 - 0.1; x += 0.13) {
        const len = 0.3 + rnd() * 0.15, garlic = rnd() < 0.2;
        box(T, 'i_plain', x - 0.003, x + 0.003, y + 0.5 - 0.06, y + 0.5, -0.003, 0.003, C('#d8d0b8'), 'zZ');
        if (it.herbs) { const c = C(['#6a7a3a', '#8a8a4a', '#5a6a3a', '#9a7a4a', '#7a6a8a'][Math.floor(rnd() * 5)]);   // a bunch of herbs hung head down: tied stalks, a fan of dry leaves
          box(T, 'i_plain', x - 0.01, x + 0.01, y + 0.36, y + 0.44, -0.01, 0.01, C('#b8a070'), 'zZxX');
          for (const a2 of [-0.4, 0, 0.4]) { const T2 = { ...loc(T, x, 0, a2), a: T.a + a2 }; quad('i_plain', PT(T2, -0.015, y + 0.36, 0), PT(T2, -0.05, y + 0.36 - len * 0.7, 0), PT(T2, 0.05, y + 0.36 - len * 0.7, 0), PT(T2, 0.015, y + 0.36, 0), c, DT(T2, 0, 0, -1));
            quad('i_plain', PT(T2, 0.015, y + 0.36, 0.001), PT(T2, 0.05, y + 0.36 - len * 0.7, 0.001), PT(T2, -0.05, y + 0.36 - len * 0.7, 0.001), PT(T2, -0.015, y + 0.36, 0.001), mulc(c, 0.8), DT(T2, 0, 0, 1)); } continue; }
        if (garlic) for (let k = 0; k < 4; k++) cyl(T, 'i_plain', x, 0, 0.03, 0.02, y + 0.42 - k * 0.07, y + 0.46 - k * 0.07, 6, C('#ece4d4'), 't');
        else cyl(T, 'i_plain', x, 0, 0.022, 0.026, y + 0.44 - len, y + 0.44, 6, C(rnd() < 0.5 ? '#6a2a22' : '#8a4a3a'), 'b');
      }
    }
    // ---- the sorting pigeonholes behind the counter: a grid of cubbies, letters in some
    function pigeon(it, T, w2, z0, z1) {
      const h = it.h, cols = Math.round(it.w / 0.26), rows = 7, y0b = 0.75, ch = (h - y0b) / rows, cw = it.w / cols, D = mulc(OAK, 0.85);
      box(T, 'i_plain', -w2, w2, 0, y0b, z0, z1, mulc(D, 0.7), 'ztxX');
      box(T, 'i_plain', -w2, w2, y0b, h, z1 - 0.015, z1, mulc(D, 0.55), 'z');
      for (let c = 0; c <= cols; c++) { const x = -w2 + c * cw; box(T, 'i_plain', x - 0.008, x + 0.008, y0b, h, z0, z1, D, 'zxX'); }
      for (let r2 = 0; r2 <= rows; r2++) { const y = y0b + r2 * ch; box(T, 'i_plain', -w2, w2, y - 0.008, y + 0.008, z0, z1, D, 'tbz');
        if (r2 < rows) for (let c = 0; c < cols; c++) if (rnd() < 0.55) { const x = -w2 + (c + 0.5) * cw; box(T, 'i_plain', x - cw * 0.35, x + cw * 0.35, y + 0.01, y + 0.01 + ch * (0.3 + rnd() * 0.4), z0 + 0.06, z1 - 0.05, C(rnd() < 0.7 ? '#f4f0e6' : '#d8c8a4'), 'tz'); } }
      colT(T, -w2, w2, 0, h, z0, z1, 'pigeonholes');
    }
    // ---- a stack of parcels in brown paper and tape
    function parcels(it, T, w2, z0, z1) {
      let y = 0;
      for (const [w, d, hh] of [[0.7, 0.5, 0.32], [0.5, 0.4, 0.26], [0.38, 0.3, 0.2]]) { const a = (rnd() - 0.5) * 0.3, T2 = { ...T, a: T.a + a };
        box(T2, 'i_plain', -w / 2, w / 2, y, y + hh, -d / 2, d / 2, KRAFT, 'tzZxX'); box(T2, 'i_plain', -0.03, 0.03, y + hh, y + hh + 0.002, -d / 2, d / 2, C('#d8c8a0'), 't');
        box(T2, 'i_plain', -w / 2 + 0.05, -w / 2 + 0.2, y + hh * 0.4, y + hh * 0.8, -d / 2 - 0.002, -d / 2, C('#f4f0e6'), 'z'); y += hh; }
      colT(T, -w2, w2, 0, y, z0, z1, 'parcels');
    }
    // ---- PO boxes: a wall of small brass-framed doors with number plates, a larger row at the bottom
    function poboxes(it, T, w2, z0, z1) {
      const h = it.h, cols = Math.round(it.w / 0.2), cw = it.w / cols, D = C('#6a4a2a'), B2 = mulc(BRASS, 0.85);
      box(T, 'i_plain', -w2 - 0.04, w2 + 0.04, 0, h + 0.06, z0 + 0.02, z1, D, 'zxXt');
      for (let c = 0; c < cols; c++) for (let r2 = 0; r2 < 12; r2++) {
        const big = r2 === 0, ya = 0.35 + (big ? 0 : 0.25 + (r2 - 1) * 0.135), yb = ya + (big ? 0.23 : 0.12), xa = -w2 + c * cw + 0.012, xb = xa + cw - 0.024;
        if (yb > h) continue;
        box(T, 'i_plain', xa, xb, ya, yb, z0 + 0.005, z0 + 0.02, B2, 'z');
        box(T, 'i_plain', xa + 0.02, xb - 0.02, ya + 0.02, yb - 0.05, z0, z0 + 0.005, mulc(B2, 0.7), 'z');
        box(T, 'i_plain', (xa + xb) / 2 - 0.025, (xa + xb) / 2 + 0.025, yb - 0.04, yb - 0.015, z0 - 0.002, z0, C('#f2ecd8'), 'z');
      }
      colT(T, -w2 - 0.04, w2 + 0.04, 0, h, z0, z1, 'PO boxes');
    }
    // ---- a standing writing desk: sloped top with forms and a pen on its chain, a shelf below
    function desk(it, T, w2, z0, z1) {
      const h = it.h;
      for (const x of [-w2 + 0.05, w2 - 0.05]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, h - 0.1, z0 + 0.05, z1 - 0.05, mulc(OAK, 0.7), 'zZxX');
      quad('i_plain', PT(T, -w2, h - 0.12, z0), PT(T, -w2, h, z1), PT(T, w2, h, z1), PT(T, w2, h - 0.12, z0), OAK, DT(T, 0, 1, -0.24));
      box(T, 'i_plain', -w2, w2, h - 0.15, h - 0.12, z0, z1, mulc(OAK, 0.8), 'zxX');
      box(T, 'i_plain', -w2 + 0.05, w2 - 0.05, 0.25, 0.27, z0 + 0.05, z1 - 0.05, mulc(OAK, 0.85), 'tz');
      const Y = z => h - 0.12 + 0.12 * (z - z0) / (z1 - z0) + 0.003, flat = (xa, xb, za, zb, c, e) => quad('i_plain', PT(T, xa, Y(za) + e, za), PT(T, xa, Y(zb) + e, zb), PT(T, xb, Y(zb) + e, zb), PT(T, xb, Y(za) + e, za), c, DT(T, 0, 1, -0.24)), n = Math.min(4, Math.floor((2 * w2 - 0.06) / 0.27));   // forms and a pen lying on the slope, as many as it holds
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * Math.min(0.36, (2 * w2 - 0.28) / Math.max(1, n - 1)), q = (i * 0.37 % 1 - 0.5) * 0.05; flat(x - 0.1, x + 0.1, -0.1 + q, 0.13 + q, C(i % 2 ? '#e3bd2c' : '#f4f0e6'), 0); }
      flat(0.1, 0.25, -0.02, -0.008, C('#1a1a1a'), 0.005);
      colT(T, -w2, w2, 0, h, z0, z1, 'writing desk');
    }
    // ---- the yellow letter box on the wall: La Poste yellow, a blue band with the slot
    function letterbox(it, T, w2, z0, z1) {
      const y1 = it.h, y0b = y1 - 0.58, Y = C('#f2c200');
      box(T, 'i_plain', -w2, w2, y0b, y1, z0, z1, Y, 'tbzxX');
      box(T, 'i_plain', -w2 - 0.01, w2 + 0.01, y1, y1 + 0.03, z0 - 0.02, z1, mulc(Y, 0.9), 'tbzxX');
      box(T, 'i_plain', -w2, w2, y1 - 0.18, y1 - 0.08, z0 - 0.003, z0, C('#2a4a8a'), 'z');
      box(T, 'i_plain', -w2 + 0.08, w2 - 0.08, y1 - 0.15, y1 - 0.12, z0 - 0.006, z0 - 0.003, C('#101010'), 'z');
      box(T, 'i_plain', -w2 + 0.1, w2 - 0.1, y0b + 0.12, y0b + 0.2, z0 - 0.003, z0, C('#f4f0e6'), 'z');            // collection times
      colT(T, -w2, w2, y0b, y1, z0, z1, 'letter box');
    }
    // ---- a queue rope: brass posts on weighted feet, red rope sagging between them
    function rope(it, T, w2) {
      const posts = [-w2, 0, w2], h = it.h;
      for (const x of posts) { cyl(T, 'i_plain', x, 0, 0.16, 0.14, 0, 0.03, 10, BRASS, 't'); cyl(T, 'i_plain', x, 0, 0.022, 0.022, 0.03, h, 6, BRASS, ''); cyl(T, 'i_plain', x, 0, 0.035, 0.0, h, h + 0.06, 6, BRASS, '');
        colT(T, x - 0.16, x + 0.16, 0, h, -0.16, 0.16, 'rope post'); }
      for (let i = 0; i + 1 < posts.length; i++) { const xa = posts[i] + 0.03, xb = posts[i + 1] - 0.03, n = 6, y0r = h - 0.06;
        for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, sag = t => 0.22 * 4 * t * (1 - t);
          const xa0 = xa + (xb - xa) * t0, xa1 = xa + (xb - xa) * t1, ya0 = y0r - sag(t0), ya1 = y0r - sag(t1), r = 0.017, RC = C('#8a1a22');
          quad('i_plain', PT(T, xa0, ya0 + r, -r), PT(T, xa1, ya1 + r, -r), PT(T, xa1, ya1 + r, r), PT(T, xa0, ya0 + r, r), RC, UP);
          quad('i_plain', PT(T, xa0, ya0 - r, -r), PT(T, xa1, ya1 - r, -r), PT(T, xa1, ya1 + r, -r), PT(T, xa0, ya0 + r, -r), RC, DT(T, 0, 0, -1));
          quad('i_plain', PT(T, xa0, ya0 - r, r), PT(T, xa1, ya1 - r, r), PT(T, xa1, ya1 + r, r), PT(T, xa0, ya0 + r, r), RC, DT(T, 0, 0, 1)); } }
    }
    // ---- a banker's lamp: brass foot and stem, a green glass shade glowing a little underneath
    function bankers(T, x, z, y) {
      box(T, 'i_plain', x - 0.1, x + 0.1, y, y + 0.02, z - 0.06, z + 0.06, BRASS, 'tzZxX');
      box(T, 'i_plain', x - 0.008, x + 0.008, y + 0.02, y + 0.33, z + 0.03, z + 0.046, BRASS, 'zZxX');
      const sh = (ya, yb, za, zb, c, f) => box(T, 'i_plain', x - 0.14, x + 0.14, ya, yb, za, zb, c, f);
      sh(y + 0.3, y + 0.36, z - 0.06, z + 0.06, C('#1e5a3a'), 'tzZxX');
      A.shade = null; sh(y + 0.299, y + 0.3, z - 0.055, z + 0.055, [1.5, 1.4, 1.05], 'b'); A.shade = shade;
    }
    // ---- a bookcase: oak carcass in bays, plinth and cornice, six shelves of books (spines out), a rolling ladder
    const BOOK = ['#6a2a22', '#2e4a3a', '#2a3a5a', '#7a5a2a', '#4a2a3a', '#3a3a32', '#8a3a2a', '#2a4a4a', '#5a4a3a', '#9a8a6a'].map(C);
    function bookcase(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.72), bays = Math.max(1, Math.round(it.w / 0.9)), bw = it.w / bays, n = 6, y0s = 0.14, gap = (h - 0.16 - y0s) / n;
      box(T, 'i_plain', -w2, w2, 0, y0s, z0 + 0.03, z1, mulc(D, 0.6), 'zt');
      box(T, 'i_plain', -w2, w2, y0s, h, z1 - 0.015, z1, mulc(D, 0.55), 'z');
      for (let k = 0; k <= bays; k++) { const x = -w2 + bw * k; box(T, 'i_plain', x - 0.02, x + 0.02, 0, h, z0, z1, D, 'zxX'); }
      box(T, 'i_plain', -w2 - 0.03, w2 + 0.03, h - 0.16, h, z0 - 0.04, z1, mulc(D, 1.1), 'tbzxX');
      for (let i = 0; i < n; i++) { const y = y0s + gap * i;
        box(T, 'i_plain', -w2, w2, y, y + 0.022, z0, z1 - 0.015, mulc(D, 1.12), 'tz');
        for (let k = 0; k < bays; k++) { let x = -w2 + bw * k + 0.025; const xe = x + bw - 0.05;
          while (x < xe - 0.03) { const bwid = it.binders ? 0.075 : (0.025 + rnd() * 0.03) * (it.fat ?? 1), bh = Math.min(gap - 0.04, it.binders ? 0.31 : 0.2 + rnd() * 0.13), c = it.binders ? C(['#2e4a7a', '#5a6a3a', '#7a2a22', '#2a2a2a'][Math.floor(i / 2) % 4]) : BOOK[Math.floor(rnd() * BOOK.length)];
            if (it.binders) { box(T, 'i_plain', x, Math.min(xe, x + bwid), y + 0.022, y + 0.022 + bh, z0 + 0.03, z1 - 0.03, c, 'zt'); box(T, 'i_plain', x + 0.015, Math.min(xe, x + bwid) - 0.015, y + 0.12, y + 0.2, z0 + 0.025, z0 + 0.03, C('#efe8d8'), 'z'); x += bwid + 0.004; continue; }
            if (rnd() < 0.04) { x += 0.06; continue; }                    // a gap where a book is out
            box(T, 'i_plain', x, Math.min(xe, x + bwid), y + 0.022, y + 0.022 + bh, z0 + 0.025 + rnd() * 0.02, z1 - 0.03, c, y < 1.5 ? 'zt' : 'z');
            if (rnd() < 0.25) box(T, 'i_plain', x + 0.004, Math.min(xe, x + bwid) - 0.004, y + 0.022 + bh * 0.75, y + 0.022 + bh * 0.8, z0 + 0.02, z0 + 0.025, C('#c8a850'), 'z');   // gilt band
            x += bwid + 0.002; } } }
      if (it.ladder != null) {                                             // the rolling ladder: rails from the brass rail down to the floor, rungs
        const lx = it.ladder, foot = z0 - 0.7;
        box(T, 'i_plain', -w2, w2, h - 0.25, h - 0.23, z0 - 0.05, z0 - 0.03, BRASS, 'tbz');
        for (const dx of [-0.22, 0.22]) quad('i_plain', PT(T, lx + dx, h - 0.24, z0 - 0.06), PT(T, lx + dx, 0, foot), PT(T, lx + dx + 0.04, 0, foot), PT(T, lx + dx + 0.04, h - 0.24, z0 - 0.06), mulc(OAK, 0.9), DT(T, 0, 0.3, -1));
        for (let k = 1; k < 9; k++) { const t = k / 9, y = (h - 0.24) * (1 - t), zz = z0 - 0.06 + (foot - z0 + 0.06) * t;
          box(T, 'i_plain', lx - 0.22, lx + 0.26, y - 0.015, y + 0.015, zz - 0.03, zz + 0.03, mulc(OAK, 0.85), 'tzZ'); }
        colT(T, lx - 0.3, lx + 0.3, 0, 1.5, foot, z0, 'ladder');
      }
      colT(T, -w2, w2, 0, h, z0, z1, 'bookcase');
    }
    // ---- a long reading table: oak top on turned legs, chairs both sides, banker's lamps down the middle, books open
    function rtable(it, T, w2) {
      const h = it.h, tz = 0.45;
      box(T, 'i_plain', -w2, w2, h - 0.05, h, -tz, tz, mulc(OAK, 0.85), 'tbzZxX');
      box(T, 'i_plain', -w2 + 0.08, w2 - 0.08, h - 0.15, h - 0.05, -tz + 0.06, tz - 0.06, mulc(OAK, 0.65), 'zZxX');
      for (const x of [-w2 + 0.1, w2 - 0.1]) for (const z of [-tz + 0.1, tz - 0.1]) cyl(T, 'i_plain', x, z, 0.04, 0.03, 0, h - 0.15, 6, mulc(OAK, 0.6), '');
      for (let x = -w2 + 0.4; x < w2 - 0.2; x += 0.8) for (const sg of [-1, 1]) {
        const P2 = loc(T, x, sg * (tz + 0.33), sg < 0 ? 0 : Math.PI); chair(P2);
        if (rnd() < 0.5) { const P3 = loc(T, x, sg * (tz - 0.2), sg < 0 ? 0 : Math.PI);
          box(P3, 'i_plain', -0.16, 0.16, h, h + 0.02, -0.11, 0.11, BOOK[Math.floor(rnd() * BOOK.length)], 'tzZxX'); box(P3, 'i_plain', -0.15, 0.15, h + 0.02, h + 0.025, -0.1, 0.1, C('#f0e8d4'), 't'); }
      }
      for (let x = -w2 + 0.8; x < w2 - 0.4; x += 1.6) bankers(T, x, 0, h);
      colT(T, -w2, w2, 0, h, -tz, tz, 'reading table');
    }
    // ---- the card catalogue: an oak cabinet of small drawers on legs
    function catalog(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.75), cols = 4, rows = 8, cw = it.w / cols, rh = (h - 0.45) / rows;
      for (const x of [-w2 + 0.04, w2 - 0.04]) for (const z of [z0 + 0.04, z1 - 0.04]) box(T, 'i_plain', x - 0.025, x + 0.025, 0, 0.45, z - 0.025, z + 0.025, D, 'xXzZ');
      box(T, 'i_plain', -w2, w2, 0.45, h, z0 + 0.02, z1, D, 'xXZ');
      box(T, 'i_plain', -w2 - 0.02, w2 + 0.02, h, h + 0.03, z0, z1 + 0.02, mulc(D, 1.15), 'tbzZxX');
      for (let c = 0; c < cols; c++) for (let r2 = 0; r2 < rows; r2++) { const xa = -w2 + c * cw + 0.012, xb = xa + cw - 0.024, ya = 0.45 + r2 * rh + 0.01, yb = ya + rh - 0.02;
        box(T, 'i_plain', xa, xb, ya, yb, z0, z0 + 0.02, mulc(D, 1.1), 'z');
        box(T, 'i_plain', (xa + xb) / 2 - 0.04, (xa + xb) / 2 + 0.04, yb - 0.04, yb - 0.015, z0 - 0.002, z0, C('#f2ead4'), 'z');
        box(T, 'i_plain', (xa + xb) / 2 - 0.02, (xa + xb) / 2 + 0.02, ya + 0.015, ya + 0.03, z0 - 0.012, z0, BRASS, 'zt'); }
      colT(T, -w2, w2, 0, h, z0, z1, 'card catalogue');
    }
    // ---- a globe on a tripod stand, tilted on its axis in a brass meridian
    function globe(it, T) {
      const D = C('#5a3a24'), r = 0.24, cy = it.h - r - 0.03, t0 = (it.s * 7.3 + it.d * 3.1) % 6.28;
      for (let i = 0; i < 3; i++) { const t = i / 3 * Math.PI * 2 + 0.4, c = Math.cos(t), q = Math.sin(t); bar(T, [c * 0.27, 0.02, q * 0.27], [c * 0.13, 0.13, q * 0.13], 0.017, D); bar(T, [c * 0.13, 0.13, q * 0.13], [0, 0.3, 0], 0.02, D); }   // a turned pillar on three splayed feet
      for (const [a, b, ra, rb] of [[0.22, 0.32, 0.03, 0.05], [0.32, 0.38, 0.05, 0.028], [0.38, cy - r - 0.09, 0.028, 0.034], [cy - r - 0.09, cy - r - 0.05, 0.034, 0.06]]) cyl(T, 'i_plain', 0, 0, ra, rb, a, b, 8, D, 't');
      // the map on the ball, cell by cell: seas, land by rough outlines, ice; its axis tilted in a brass meridian
      const LAND = [[20, 5, 20, 30], [22, 52, 20, 13], [95, 48, 52, 24], [78, 20, 11, 14], [108, 18, 12, 14], [-102, 46, 30, 22], [-88, 18, 9, 9], [-60, -14, 17, 24], [-68, -42, 7, 15], [134, -25, 18, 11], [-42, 72, 14, 9]], tl = 0.41, NU = 22, NV = 12;
      const P3 = (la, lo) => { const x = Math.cos(la) * Math.cos(lo) * r, y = Math.sin(la) * r, z = Math.cos(la) * Math.sin(lo) * r; return [x * Math.cos(tl) - y * Math.sin(tl), x * Math.sin(tl) + y * Math.cos(tl), z]; };
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = (j / NV - 0.5) * Math.PI, b = ((j + 1) / NV - 0.5) * Math.PI, u = i / NU * Math.PI * 2 + t0, v = (i + 1) / NU * Math.PI * 2 + t0, la = (a + b) / 2 * 57.3, lo = 180 - (i + 0.5) / NU * 360;
        const land = LAND.some(([x, y, w, h]) => ((lo - x) / w) ** 2 + ((la - y) / h) ** 2 < 1), c = Math.abs(la) > 76 ? C('#e0ddd0') : land ? C(la > 12 && la < 32 && lo > -20 && lo < 60 ? '#c8a860' : (i + j) % 3 ? '#a89a5c' : '#8f9458') : C(j % 2 ? '#4f7f92' : '#4a788c');
        const q = [P3(a, u), P3(b, u), P3(b, v), P3(a, v)], m = P3((a + b) / 2, (u + v) / 2); quad('i_plain', ...q.map(p => PT(T, p[0], cy + p[1], p[2])), c, DT(T, ...m.map(k => k / r))); }
      for (let k = 0; k < 20; k++) { const a0 = k / 20 * Math.PI * 2, a1 = (k + 1) / 20 * Math.PI * 2, R = r + 0.018; bar(T, [Math.cos(a0) * R, cy + Math.sin(a0) * R, 0], [Math.cos(a1) * R, cy + Math.sin(a1) * R, 0], 0.008, BRASS); }
      colT(T, -0.3, 0.3, 0, it.h, -0.3, 0.3, 'globe');
    }
    // ---- a tea table: round, a white cloth, two chairs facing, a teapot, cups and saucers, a tiered cake stand
    function teatable(it, T) {
      const h = it.h, r = 0.36, CL = C('#f6f2ea');
      cyl(T, 'i_plain', 0, 0, r + 0.07, r + 0.01, 0.48, h, 12, mulc(CL, 0.95), ''); cyl(T, 'i_plain', 0, 0, r + 0.01, r + 0.01, h, h, 12, CL, 't');
      for (let k = 0; k < 12; k++) { const t = k / 12 * Math.PI * 2; box({ ...loc(T, Math.cos(t) * (r + 0.07), Math.sin(t) * (r + 0.07), -t), a: T.a - t }, 'i_plain', -0.035, 0.035, 0.46, 0.48, -0.003, 0.003, CL, 'zZ'); }   // lace scallops
      cyl(T, 'i_plain', 0, 0, 0.04, 0.04, 0, 0.48, 6, mulc(OAK, 0.6), ''); cyl(T, 'i_plain', 0, 0, 0.22, 0.16, 0, 0.04, 8, mulc(OAK, 0.6), 't');
      for (const sg of [-1, 1]) chair(loc(T, (rnd() - 0.5) * 0.08, sg * 0.62, sg < 0 ? 0 : Math.PI));
      const y = h + 0.002, TP = C(rnd() < 0.5 ? '#3a5a8a' : '#f2eee6');
      cyl(T, 'i_plain', 0.12, 0.05, 0.07, 0.08, y, y + 0.1, 8, TP, ''); cyl(T, 'i_plain', 0.12, 0.05, 0.08, 0.03, y + 0.1, y + 0.15, 8, TP, 't');      // teapot
      box(T, 'i_plain', 0.2, 0.25, y + 0.05, y + 0.07, 0.04, 0.06, TP, 'tzZxX'); box(T, 'i_plain', 0.0, 0.04, y + 0.04, y + 0.1, 0.04, 0.06, TP, 'zZxX');
      for (const sg of [-1, 1]) cup(T, -0.05 + sg * 0.05, sg * 0.2, y);
      cyl(T, 'i_plain', -0.16, -0.02, 0.008, 0.008, y, y + 0.3, 4, C('#c8c8c0'), 't');                                                  // the cake stand
      for (const [yy, rr] of [[0.03, 0.12], [0.14, 0.09], [0.24, 0.065]]) { cyl(T, 'i_plain', -0.16, -0.02, rr, rr, y + yy, y + yy + 0.008, 10, C('#f4f2ec'), 't');
        for (let k = 0; k < 4; k++) { const t = k / 4 * Math.PI * 2 + yy * 9; cyl(T, 'i_plain', -0.16 + Math.cos(t) * rr * 0.55, -0.02 + Math.sin(t) * rr * 0.55, 0.022, 0.02, y + yy + 0.008, y + yy + 0.035, 6, C(['#e8c890', '#c8506a', '#f2e8d4', '#8a5a3a'][k]), 't'); } }
      colT(T, -r - 0.07, r + 0.07, 0, h, -r - 0.07, r + 0.07, 'tea table');
    }
    // ---- an inglenook fireplace in Cotswold stone: jambs, a timber bressumer, a stone hood to the ceiling, a log fire
    function fireplace(it, T, w2, z0, z1) {
      const STN = C('#c9b48a'), h = it.h, W2 = w2 - 0.25;
      box(T, 'i_plain', -w2, -W2, 0, h, z0, z1, STN, 'tzxX'); box(T, 'i_plain', W2, w2, 0, h, z0, z1, STN, 'tzxX');
      box(T, 'i_plain', -w2 - 0.05, w2 + 0.05, h, h + 0.22, z0 - 0.06, z1, mulc(OAK, 0.45), 'tbzxX');                                        // bressumer beam
      box(T, 'i_plain', -w2 + 0.05, w2 - 0.05, h + 0.22, yc, z0 + 0.05, z1, STN, 'zxX');
      box(T, 'i_plain', -W2, W2, 0, h, z1 - 0.02, z1, C('#2a221c'), 'z');                                                                     // sooty back
      box(T, 'i_plain', -W2, W2, 0, 0.06, z0, z1, mulc(STN, 0.7), 't');                                                                       // hearth
      for (const x of [-0.18, 0.18]) box(T, 'i_plain', x - 0.02, x + 0.02, 0.06, 0.22, -0.05, 0.12, IRON, 'tzxX');                           // fire dogs
      for (const [x, a2] of [[-0.05, 0.2], [0.05, -0.25], [0, 0.0]]) box({ ...loc(T, x, 0.05, a2), a: T.a + a2 }, 'i_plain', -0.22, 0.22, 0.14 + (x === 0 ? 0.08 : 0), 0.22 + (x === 0 ? 0.08 : 0), -0.05, 0.05, C('#5a3e28'), 'tzZxX');
      A.shade = null;                                                                                                                         // the fire glows
      for (const [x, ht, c] of [[-0.12, 0.3, [1.7, 0.75, 0.2]], [0.05, 0.42, [1.8, 1.05, 0.3]], [0.16, 0.28, [1.6, 0.6, 0.15]]]) quad('i_plain', PT(T, x - 0.08, 0.2, 0.05), PT(T, x, 0.2 + ht, 0.05), PT(T, x + 0.002, 0.2 + ht, 0.05), PT(T, x + 0.08, 0.2, 0.05), c, null);
      A.shade = shade;
      for (const x of [-w2 + 0.3, w2 - 0.3]) { cyl(T, 'i_plain', x, z0 + 0.12, 0.04, 0.035, h + 0.22, h + 0.26, 6, BRASS, 't'); cyl(T, 'i_plain', x, z0 + 0.12, 0.012, 0.012, h + 0.26, h + 0.45, 6, C('#f2eee0'), 't'); }   // candlesticks
      colT(T, -w2, w2, 0, yc, z0, z1, 'inglenook');
    }
    // ---- a Welsh dresser: cupboard base with drawers, a plate rack above with blue-and-white plates on edge and jugs
    function dresser(it, T, w2, z0, z1) {
      const D = mulc(OAK, 0.8), h = it.h, zr = z1 - 0.22;
      box(T, 'i_plain', -w2, w2, 0, 0.82, z0, z1, D, 'zxX'); box(T, 'i_plain', -w2 - 0.02, w2 + 0.02, 0.82, 0.86, z0 - 0.02, z1, mulc(D, 1.1), 'tbzxX');
      for (const x of [-w2 / 2, w2 / 2]) { box(T, 'i_plain', x - w2 / 2 + 0.04, x + w2 / 2 - 0.04, 0.6, 0.78, z0 - 0.015, z0, mulc(D, 1.08), 'ztb'); box(T, 'i_plain', x - 0.03, x + 0.03, 0.67, 0.71, z0 - 0.03, z0 - 0.015, BRASS, 'zt');
        box(T, 'i_plain', x - w2 / 2 + 0.04, x + w2 / 2 - 0.04, 0.08, 0.55, z0 - 0.015, z0, mulc(D, 1.04), 'ztb'); }
      box(T, 'i_plain', -w2, w2, 0.86, h, z1 - 0.02, z1, mulc(D, 0.7), 'z');
      for (const x of [-w2, w2]) box(T, 'i_plain', x - 0.025, x + 0.025, 0.86, h, zr, z1, D, 'zxX');
      box(T, 'i_plain', -w2 - 0.04, w2 + 0.04, h, h + 0.06, zr - 0.04, z1, mulc(D, 1.1), 'tbzxX');
      for (const y of [1.2, 1.55]) { box(T, 'i_plain', -w2, w2, y - 0.02, y, zr, z1, D, 'tz'); box(T, 'i_plain', -w2, w2, y + 0.05, y + 0.065, zr - 0.005, zr + 0.005, D, 'z');
        for (let x = -w2 + 0.13; x < w2 - 0.1; x += 0.2) { const P2 = loc(T, x, z1 - 0.1);
          for (let k = 0; k < 10; k++) { const t0 = k / 10 * Math.PI * 2, t1 = (k + 1) / 10 * Math.PI * 2, R = 0.09;      // a plate on edge, blue rim
            A.tri('i_plain', PT(P2, 0, y + R, -0.02), PT(P2, Math.cos(t0) * R, y + R + Math.sin(t0) * R, -0.02), PT(P2, Math.cos(t1) * R, y + R + Math.sin(t1) * R, -0.02), k % 2 ? C('#2e4a8a') : C('#f2eee6'), DT(P2, 0, 0.2, -1), CH); } } }
      for (let x = -w2 + 0.15; x < w2 - 0.1; x += 0.24) cyl(T, 'i_plain', x, z1 - 0.12, 0.05, 0.045, 0.86, 1.0, 8, C(rnd() < 0.5 ? '#f2eee6' : '#3a5a8a'), 't');   // jugs on the counter
      colT(T, -w2, w2, 0, h, z0, z1, 'dresser');
    }
    // ---- a chalk board on the wall (the sign atlas, cells 0-15) in an oak frame
    function board(it, T, w2) {
      const y = it.y, h = it.h, z = -0.012;
      A.shade = (v, nx, ny, nz) => shade(v, nx, ny, nz).map(x => Math.max(x, 0.45) * 1.05);
      uvq('i_menu', PT(T, -w2, y, z), PT(T, -w2, y + h, z), PT(T, w2, y + h, z), PT(T, w2, y, z), cellUV(it.cell, 1, 0), cellUV(it.cell, 1, 1), cellUV(it.cell, 0, 1), cellUV(it.cell, 0, 0), WH, DT(T, 0, 0, -1));
      A.shade = shade;
      for (const [xa, xb, ya, yb] of [[-w2 - 0.05, w2 + 0.05, y - 0.05, y], [-w2 - 0.05, w2 + 0.05, y + h, y + h + 0.05], [-w2 - 0.05, -w2, y, y + h], [w2, w2 + 0.05, y, y + h]])
        box(T, 'i_plain', xa, xb, ya, yb, -0.04, 0.015, OAK, 'ztbxX');
    }
    // ================================================ a home (your flat)
    // ---- upholstered seating: a sofa (it.w wide) or an armchair: plinth on short legs, seat cushions, back cushions, rolled arms
    function seat(it, T, w2, z0, z1, n) {
      const FAB = C(it.col ?? '#5d6e66'), D = mulc(FAB, 0.82), L = C('#3a2a1e'), sh = 0.44, aw = 0.15, bz = z1 - 0.22;
      for (const x of [-w2 + 0.06, w2 - 0.06]) for (const z of [z0 + 0.08, z1 - 0.08]) box(T, 'i_plain', x - 0.025, x + 0.025, 0, 0.1, z - 0.025, z + 0.025, L, 'xXzZ');
      box(T, 'i_plain', -w2, w2, 0.1, 0.3, z0 + 0.02, z1, D, 'tzZxX');                                       // the base
      for (const sg of [-1, 1]) { const xa = sg < 0 ? -w2 : w2 - aw;                                                // arms, rounded on top
        box(T, 'i_plain', xa, xa + aw, 0.1, 0.56, z0, z1, FAB, 'zZxX');
        for (let k = 0; k < 6; k++) { const t0 = k / 6 * Math.PI, t1 = (k + 1) / 6 * Math.PI, r = aw / 2 + 0.01, xc = xa + aw / 2;
          quad('i_plain', PT(T, xc - Math.cos(t0) * r, 0.56 + Math.sin(t0) * 0.05, z0), PT(T, xc - Math.cos(t1) * r, 0.56 + Math.sin(t1) * 0.05, z0), PT(T, xc - Math.cos(t1) * r, 0.56 + Math.sin(t1) * 0.05, z1), PT(T, xc - Math.cos(t0) * r, 0.56 + Math.sin(t0) * 0.05, z1), FAB, DT(T, -Math.cos((t0 + t1) / 2), Math.sin((t0 + t1) / 2), 0)); } }
      const iw = (2 * (w2 - aw)) / n;
      for (let i = 0; i < n; i++) { const xa = -w2 + aw + i * iw + 0.005, xb = xa + iw - 0.01;
        box(T, 'i_plain', xa, xb, 0.3, sh, z0 + 0.03, bz, FAB, 'tzxX');                                         // seat cushion
        box(T, 'i_plain', xa, xb, 0.3, sh - 0.015, z0 + 0.01, z0 + 0.03, D, 'z');                               // its piped front edge
        const P = (x, y, z) => PT(T, x, y, z);                                                                  // back cushion, leaning back
        quad('i_plain', P(xa, sh, bz), P(xa, it.h, z1 - 0.06), P(xb, it.h, z1 - 0.06), P(xb, sh, bz), FAB, DT(T, 0, 0.3, -1));
        quad('i_plain', P(xa, it.h, z1 - 0.06), P(xa, it.h, z1), P(xb, it.h, z1), P(xb, it.h, z1 - 0.06), FAB, UP);
        for (const x of [xa, xb]) A.tri('i_plain', P(x, sh, bz), P(x, it.h, z1 - 0.06), P(x, sh, z1), D, DT(T, x === xa ? -1 : 1, 0, 0), CH); }
      box(T, 'i_plain', -w2 + aw, w2 - aw, 0.3, it.h, z1 - 0.04, z1, D, 'Z');
      if (n > 1) for (const [x, c] of [[-w2 + aw + 0.22, '#c89a4a'], [w2 - aw - 0.24, '#e8dcc4']]) { const P2 = loc(T, x, bz - 0.06, 0.25 * Math.sign(x));   // two cushions
        box({ ...P2, a: T.a + 0.25 * Math.sign(x) }, 'i_plain', -0.2, 0.2, sh, sh + 0.36, -0.06, 0.06, C(c), 'tzZxX'); }
      colT(T, -w2, w2, 0, it.h, z0, z1, n > 1 ? 'sofa' : 'armchair');
      for (let i = 0; i < n; i++) SEAT(T, -w2 + aw + (i + 0.5) * iw, (z0 + bz) / 2 + 0.04, sh, [0, -1], n > 1 ? 'sofa' : 'armchair');
    }
    const sofa = (it, T, w2, z0, z1) => seat(it, T, w2, z0, z1, 3);
    const armchair = (it, T, w2, z0, z1) => seat(it, T, w2, z0, z1, 1);
    // ---- a rug, flat on the boards (no collider): one of the weaves of rugart.mjs, by a seed of its own
    function rug(it, T, w2, z0, z1) {
      let q = 7; for (const c of `${it.col}${it.pat}${it.c2}${it.c3}${it.s}${it.d}`) q = Math.imul(q ^ c.charCodeAt(0), 16777619) >>> 0;
      const n = rugOf(2 * w2, z1 - z0, q >>> 9), y = 0.008, t = 0.98 + (q % 7) * 0.02, long = 2 * w2 >= z1 - z0, P = (x, z) => PT(T, x, y, z), a = P(-w2, z0), b = P(-w2, z1), c = P(w2, z1), d = P(w2, z0);
      if (long) KIT2.artQ(n, a, b, c, d, UP, null, [t, t, t]); else KIT2.artQ(n, b, c, d, a, UP, null, [t, t, t]);
      box(T, 'i_plain', -w2, w2, 0, y, z0, z1, C('#6e6252'), 'xXzZ');                                       // its thickness
    }
    // ---- a coffee table: oak top on four tapered legs, a lower shelf of magazines, books and a cup on top
    function ctable(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.85);
      box(T, 'i_plain', -w2, w2, h - 0.035, h, z0, z1, OAK, 'tbzZxX');
      for (const x of [-w2 + 0.05, w2 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) box(T, 'i_plain', x - 0.02, x + 0.02, 0, h - 0.035, z - 0.02, z + 0.02, D, 'xXzZ');
      box(T, 'i_plain', -w2 + 0.05, w2 - 0.05, 0.12, 0.14, z0 + 0.05, z1 - 0.05, D, 'tzZxX');
      for (let i = 0; i < 3; i++) box({ ...loc(T, -0.15 + i * 0.03, 0, i * 0.2), a: T.a + i * 0.2 }, 'i_plain', -0.15, 0.15, 0.14 + i * 0.008, 0.148 + i * 0.008, -0.11, 0.11, C(['#c83a2e', '#e8e0d0', '#2e5a8a'][i]), 'tzZxX');
      for (let i = 0; i < 2; i++) box({ ...loc(T, w2 - 0.3, 0.02, 0.15), a: T.a + 0.15 }, 'i_plain', -0.13, 0.13, h + i * 0.035, h + (i + 1) * 0.035, -0.09, 0.09, C(['#2e4a3a', '#8a6a3a'][i]), 'tzZxX');
      cup(T, -w2 + 0.25, 0.05, h);
      const kv = Math.abs(Math.round((it.s ?? 0) * 43 + (it.d ?? 0) * 71)) % 6;                                    // what stands on it differs from house to house
      if (kv === 5) { cyl(T, 'i_plain', 0, -0.05, 0.07, 0.15, h, h + 0.07, 10, C('#a8b0a4'), 't'); for (let k = 0; k < 5; k++) { const P2 = loc(T, Math.cos(k * 1.26) * 0.07, -0.05 + Math.sin(k * 1.26) * 0.07, k); box({ ...P2, a: T.a + k }, 'i_plain', -0.032, 0.032, h + 0.06, h + 0.125, -0.032, 0.032, C(['#a8543c', '#b89a48', '#8f9a50'][k % 3]), 'tzZxX'); } }
      else { const [V, F1, F2] = [['#5c7078', '#93809f', '#b3a5b8'], ['#b5ab98', '#b0604c', '#c98f70'], ['#7a5a48', '#d2c6a6', '#c0a458'], ['#8a9a8c', '#c0909a', '#ddccc8'], ['#c8c2b4', '#c29a40', '#94603a']][kv];
        cyl(T, 'i_plain', 0, -0.05, 0.05, 0.07, h, h + 0.1, 8, C(V), ''); cyl(T, 'i_plain', 0, -0.05, 0.07, 0.045, h + 0.1, h + 0.16, 8, C(V), 't');
        for (let k = 0; k < 8; k++) { const t = k / 8 * Math.PI * 2, r = 0.03 + (k % 3) * 0.025, y = h + 0.24 + ((k * 5) % 4) * 0.03, x = Math.cos(t) * r, z = -0.05 + Math.sin(t) * r; bar(T, [0, h + 0.15, -0.05], [x, y, z], 0.004, C('#66734a')); cyl(T, 'i_plain', x, z, 0.012, 0.032, y - 0.012, y + 0.008, 6, C(k % 2 ? F1 : F2), ''); cyl(T, 'i_plain', x, z, 0.032, 0.008, y + 0.008, y + 0.022, 6, C(k % 2 ? F2 : F1), 't'); } }
      colT(T, -w2, w2, 0, h, z0, z1, 'coffee table');
    }
    // ---- the kitchen run: plinth, painted doors and drawers on a carcass, an oak worktop, a sink under a mixer tap,
    // a gas hob over the oven, a tall fridge at one end, wall cupboards, a tiled splashback, a hood; things on the worktop
    function kitchen(it, T, w2, z0, z1) {
      const h = it.h, PNT = C(it.col ?? '#6a7f86'), D = mulc(PNT, 0.85), WT = C('#b08a5a'), WHT = C('#ece8e0'), STEEL = [1.25, 1.25, 1.28];
      const fx = it.fridge ? (it.fridge > 0 ? w2 - 0.3 : -w2 + 0.3) : null, xa = it.fridge > 0 ? -w2 : -w2 + 0.62, xb = it.fridge > 0 ? w2 - 0.62 : w2;
      box(T, 'i_plain', xa, xb, 0, 0.1, z0 + 0.06, z1, C('#2a2826'), 'z');                                              // plinth
      box(T, 'i_plain', xa, xb, 0.1, h - 0.04, z0 + 0.02, z1, D, 'xX');
      const nb = Math.round((xb - xa) / 0.6), bw = (xb - xa) / nb;
      for (let i = 0; i < nb; i++) { const a = xa + i * bw + 0.004, b = a + bw - 0.008, xm = (a + b) / 2;
        if (Math.abs(xm - it.hob) < bw / 2) {                                                                          // the oven: black glass door, handle, knobs
          box(T, 'i_plain', a, b, 0.12, 0.72, z0, z0 + 0.02, C('#1c1d1f'), 'ztbxX'); box(T, 'i_plain', a + 0.06, b - 0.06, 0.2, 0.58, z0 - 0.002, z0, C('#2a2e30'), 'z');
          box(T, 'i_plain', a + 0.06, b - 0.06, 0.64, 0.66, z0 - 0.04, z0 - 0.02, STEEL, 'tbzxX'); box(T, 'i_plain', a, b, 0.72, h - 0.04, z0, z0 + 0.02, STEEL, 'zt');
          for (let k = 0; k < 4; k++) cyl({ s: 0, d: 0, a: 0, ...loc(T, a + 0.1 + k * (b - a - 0.2) / 3, z0 - 0.01) }, 'i_plain', 0, 0, 0.017, 0.017, 0.77, 0.81, 6, C('#222'), 't');
          continue; }
        if (i % 2 === 0) { box(T, 'i_plain', a, b, 0.12, 0.66, z0, z0 + 0.02, PNT, 'ztbxX'); box(T, 'i_plain', a, b, 0.68, h - 0.05, z0, z0 + 0.02, PNT, 'ztbxX');
          box(T, 'i_plain', xm - 0.07, xm + 0.07, 0.75, 0.765, z0 - 0.03, z0, STEEL, 'tbzxX'); box(T, 'i_plain', b - 0.05, b - 0.035, 0.45, 0.6, z0 - 0.03, z0, STEEL, 'tbzxX'); }
        else for (const [ya, yb] of [[0.12, 0.36], [0.38, 0.62], [0.64, h - 0.05]]) { box(T, 'i_plain', a, b, ya, yb, z0, z0 + 0.02, PNT, 'ztbxX'); box(T, 'i_plain', xm - 0.07, xm + 0.07, yb - 0.06, yb - 0.045, z0 - 0.03, z0, STEEL, 'tbzxX'); } }
      box(T, 'i_plain', xa, xb, h - 0.04, h, z0 - 0.02, z1, WT, 'tzxX');                                                // oak worktop
      colT(T, xa, xb, 0, h, z0 - 0.02, z1, 'kitchen run');
      // sink: a white ceramic bowl let into the worktop, a draining board, a mixer tap
      const sx = it.sink; box(T, 'i_plain', sx - 0.3, sx + 0.3, h - 0.18, h + 0.001, z0 + 0.06, z1 - 0.1, WHT, 'zZxX'); box(T, 'i_plain', sx - 0.26, sx + 0.26, h - 0.18, h - 0.17, z0 + 0.09, z1 - 0.13, mulc(WHT, 0.8), 't');
      box(T, 'i_plain', sx - 0.32, sx + 0.32, h + 0.0, h + 0.012, z0 + 0.03, z0 + 0.06, WHT, 'tz'); box(T, 'i_plain', sx - 0.32, sx + 0.32, h, h + 0.012, z1 - 0.1, z1 - 0.07, WHT, 'tz');
      cyl(T, 'i_plain', sx, z1 - 0.05, 0.022, 0.018, h, h + 0.32, 6, STEEL, ''); box(T, 'i_plain', sx - 0.012, sx + 0.012, h + 0.3, h + 0.325, z1 - 0.26, z1 - 0.05, STEEL, 'tbzxX');
      box(T, 'i_plain', sx + 0.33, sx + 0.33 + 0.42, h, h + 0.02, z0 + 0.06, z1 - 0.1, mulc(WHT, 0.95), 'tzxX');       // drainer with plates in a rack
      for (let k = 0; k < 4; k++) { const x = sx + 0.42 + k * 0.07; box(T, 'i_plain', x, x + 0.012, h + 0.02, h + 0.24, z0 + 0.15, z1 - 0.2, C(k % 2 ? '#f2eee6' : '#3a5a8a'), 'zZxX'); }
      // hob: black glass with four burners
      const hx = it.hob; box(T, 'i_plain', hx - 0.29, hx + 0.29, h, h + 0.008, z0 + 0.05, z1 - 0.06, C('#141517'), 't');
      for (const [x, z] of [[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.12], [0.14, 0.12]]) cyl(T, 'i_plain', hx + x, (z0 + z1) / 2 + z, 0.07, 0.07, h + 0.008, h + 0.012, 8, C('#2e3032'), 't');
      cyl(T, 'i_plain', hx - 0.14, (z0 + z1) / 2 - 0.1, 0.11, 0.1, h + 0.012, h + 0.14, 10, C('#c84a2a'), 't');           // a red casserole on the hob
      // fridge: a tall white unit
      if (fx != null) { box(T, 'i_plain', fx - 0.3, fx + 0.3, 0, 1.95, z0 - 0.04, z1, WHT, 'tzxX'); box(T, 'i_plain', fx - 0.3, fx + 0.3, 1.22, 1.235, z0 - 0.045, z0 - 0.04, mulc(WHT, 0.7), 'z');
        box(T, 'i_plain', fx - 0.27, fx - 0.25, 1.3, 1.6, z0 - 0.08, z0 - 0.045, STEEL, 'tbzxX'); box(T, 'i_plain', fx - 0.27, fx - 0.25, 0.85, 1.15, z0 - 0.08, z0 - 0.045, STEEL, 'tbzxX');
        for (const [y, c] of [[1.5, '#e8c84a'], [1.38, '#c83a3a'], [1.65, '#3a8ac8']]) box(T, 'i_plain', fx - 0.05, fx + 0.04, y, y + 0.07, z0 - 0.047, z0 - 0.04, C(c), 'z');   // notes and magnets
        colT(T, fx - 0.3, fx + 0.3, 0, 1.95, z0 - 0.04, z1, 'fridge'); }
      // splashback tiles to 1.45 m, wall cupboards above (0.33 deep), the cooker hood
      uvq('i_tile', PT(T, xa, h, z1 - 0.005), PT(T, xa, 1.45, z1 - 0.005), PT(T, xb, 1.45, z1 - 0.005), PT(T, xb, h, z1 - 0.005), [0, 0], [0, 0.55], [xb - xa, 0.55], [xb - xa, 0], C('#f0ece2'), DT(T, 0, 0, -1));
      for (let i = 0; i < nb; i++) { const a = xa + i * bw + 0.004, b = a + bw - 0.008, xm = (a + b) / 2;
        if (Math.abs(xm - it.hob) < bw / 2) { box(T, 'i_plain', a + 0.03, b - 0.03, 1.62, 1.72, z1 - 0.48, z1, STEEL, 'tbzxX'); box(T, 'i_plain', xm - 0.12, xm + 0.12, 1.72, 2.4, z1 - 0.3, z1, STEEL, 'zxX'); continue; }
        box(T, 'i_plain', a, b, 1.5, 2.25, z1 - 0.33, z1, PNT, 'tbzxX'); box(T, 'i_plain', b - 0.05, b - 0.035, 1.55, 1.7, z1 - 0.36, z1 - 0.33, STEEL, 'tbzxX'); }
      // on the worktop: a kettle, a crock of utensils, a bread board with a baguette, a bowl of apples, a coffee pot
      const wx = it.sink - 0.95;
      cyl(T, 'i_plain', wx, z1 - 0.16, 0.08, 0.07, h, h + 0.2, 8, C('#d8d4cc'), 't'); box(T, 'i_plain', wx - 0.01, wx + 0.01, h + 0.12, h + 0.22, z1 - 0.26, z1 - 0.06, C('#2a2a2a'), 'tzZxX');
      cyl(T, 'i_plain', wx + 0.3, z1 - 0.12, 0.06, 0.06, h, h + 0.16, 8, C('#c8b89a'), ''); for (let k = 0; k < 4; k++) box(T, 'i_plain', wx + 0.27 + k * 0.02, wx + 0.285 + k * 0.02, h + 0.1, h + 0.34, z1 - 0.14, z1 - 0.1, C(k % 2 ? '#7a5a3a' : '#c8c8c8'), 'zZxX');
      box({ ...loc(T, it.hob + 0.62, -0.02, 0.2), a: T.a + 0.2 }, 'i_plain', -0.2, 0.2, h, h + 0.02, -0.13, 0.13, C('#9a7448'), 'tzZxX');
      baguette({ ...loc(T, it.hob + 0.62, -0.02, 0.2), a: T.a + 0.2 }, 0, h + 0.02, 0, 0.55, 0);
      cyl(T, 'i_plain', -w2 + 0.4, -0.05, 0.13, 0.09, h, h + 0.08, 10, C('#f2eee6'), 't');
      for (let k = 0; k < 4; k++) { const t = k / 4 * Math.PI * 2; cyl(T, 'i_plain', -w2 + 0.4 + Math.cos(t) * 0.05, -0.05 + Math.sin(t) * 0.05, 0.035, 0.03, h + 0.07, h + 0.12, 6, C(k % 2 ? '#a82a22' : '#7a9a3a'), 't'); }
    }
    // ---- the dining table: oak on turned legs, four chairs, a runner, a jug of water, a bowl of fruit, a candle
    function dining(it, T, w2) {
      const h = it.h, td = 0.425;
      box(T, 'i_plain', -w2, w2, h - 0.04, h, -td, td, OAK, 'tbzZxX');
      box(T, 'i_plain', -w2 + 0.06, w2 - 0.06, h - 0.13, h - 0.04, -td + 0.06, td - 0.06, mulc(OAK, 0.8), 'zZxX');
      for (const x of [-w2 + 0.08, w2 - 0.08]) for (const z of [-td + 0.08, td - 0.08]) cyl(T, 'i_plain', x, z, 0.03, 0.022, 0, h - 0.04, 6, mulc(OAK, 0.75), '');
      for (const x of [-w2 / 2, w2 / 2]) for (const sg of [-1, 1]) chair(loc(T, x + (rnd() - 0.5) * 0.06, sg * (td + 0.2), sg < 0 ? 0 : Math.PI));
      if (it.laid) {                                                     // a restaurant table: white cloth to the floor's half, four places laid, a candle and a rose
        const WC = C('#f4f2ec');
        box(T, 'i_plain', -w2 - 0.05, w2 + 0.05, h, h + 0.004, -td - 0.05, td + 0.05, WC, 't');
        for (const [a2, b2, c2, d2, nn] of [[[-w2 - 0.05, -td - 0.05], [w2 + 0.05, -td - 0.05], 0, 0, [0, 0, -1]], [[w2 + 0.05, td + 0.05], [-w2 - 0.05, td + 0.05], 0, 0, [0, 0, 1]], [[-w2 - 0.05, td + 0.05], [-w2 - 0.05, -td - 0.05], 0, 0, [-1, 0, 0]], [[w2 + 0.05, -td - 0.05], [w2 + 0.05, td + 0.05], 0, 0, [1, 0, 0]]])
          quad('i_plain', PT(T, a2[0], h - 0.28, a2[1]), PT(T, a2[0], h + 0.004, a2[1]), PT(T, b2[0], h + 0.004, b2[1]), PT(T, b2[0], h - 0.28, b2[1]), WC, DT(T, ...nn));
        for (const x of [-w2 / 2, w2 / 2]) for (const sg of [-1, 1]) { const z = sg * (td - 0.13);
          cyl(T, 'i_plain', x, z, 0.13, 0.12, h + 0.004, h + 0.014, 12, C('#f8f6f0'), 't'); cyl(T, 'i_plain', x, z, 0.08, 0.08, h + 0.014, h + 0.016, 10, C('#e8e4da'), 't');
          for (const dx of [-0.17, 0.17]) box(T, 'i_zinc', x + dx - 0.008, x + dx + 0.008, h + 0.004, h + 0.008, z - 0.1, z + 0.1, [1.3, 1.3, 1.3], 't');
          const gx = x + 0.2, gz = z - sg * 0.12; cyl(T, 'i_plain', gx, gz, 0.03, 0.03, h + 0.004, h + 0.008, 6, C('#d8e4e4'), 't'); cyl(T, 'i_plain', gx, gz, 0.005, 0.005, h + 0.008, h + 0.09, 4, C('#d8e4e4'), ''); cyl(T, 'i_plain', gx, gz, 0.025, 0.035, h + 0.09, h + 0.16, 6, C('#d8e4e4'), 't'); }
        cyl(T, 'i_plain', 0, 0, 0.03, 0.03, h, h + 0.05, 6, BRASS, 't'); cyl(T, 'i_plain', 0, 0, 0.01, 0.01, h + 0.05, h + 0.2, 6, C('#f2eee0'), 't');
        A.shade = null; cyl(T, 'i_plain', 0, 0, 0.012, 0.0, h + 0.2, h + 0.24, 5, [1.6, 1.15, 0.5], ''); A.shade = shade;
        cyl(T, 'i_plain', 0.18, 0.04, 0.025, 0.03, h, h + 0.12, 6, C('#d8e4e4'), ''); cyl(T, 'i_plain', 0.18, 0.04, 0.03, 0.025, h + 0.14, h + 0.18, 6, C('#a8202a'), 't');
        colT(T, -w2, w2, 0, h, -td, td, 'restaurant table'); return;
      }
      if (!it.bare) box(T, 'i_plain', -w2 + 0.2, w2 - 0.2, h, h + 0.003, -0.15, 0.15, C('#d8ccb0'), 't');                                    // linen runner
      else { cyl(T, 'i_plain', 0.45, 0.1, 0.12, 0.1, h, h + 0.06, 8, C('#c8b89a'), 't'); for (const z of [-0.18, 0.15]) cup(T, -0.1, z, h); }   // a loaf tin and two bowls of coffee
      cyl(T, 'i_plain', -0.35, 0, 0.05, 0.045, h, h + 0.22, 8, C('#c8d8d8'), 't');                                              // glass jug
      cyl(T, 'i_plain', 0.05, 0.02, 0.15, 0.11, h, h + 0.08, 10, C('#e8e2d4'), 't');                                            // fruit bowl
      for (let k = 0; k < 5; k++) { const t = k / 5 * Math.PI * 2; cyl(T, 'i_plain', 0.05 + Math.cos(t) * 0.07, 0.02 + Math.sin(t) * 0.07, 0.04, 0.035, h + 0.06, h + 0.12, 6, C(['#d8a82a', '#a82a22', '#e8c84a', '#7a9a3a', '#c8602a'][k]), 't'); }
      if (!it.bare) { cyl(T, 'i_plain', 0.4, 0, 0.035, 0.035, h, h + 0.04, 6, BRASS, 't'); cyl(T, 'i_plain', 0.4, 0, 0.012, 0.012, h + 0.04, h + 0.24, 6, C('#f2eee0'), 't'); }
      colT(T, -w2, w2, 0, h, -td, td, 'dining table');
    }
    // ---- a cast-iron column radiator on feet, painted cream, a valve at one end
    function radiator(it, T, w2) {
      const h = it.h, n = Math.round(it.w / (I.type === 'up' ? 0.09 : 0.065)), sw = it.w / n, CR = C('#e6dfcf');
      for (let i = 0; i < n; i++) { const x = -w2 + i * sw; box(T, 'i_plain', x + 0.004, x + sw - 0.004, 0.14, h, -0.05, 0.05, CR, i === 0 ? 'tzxX' : i === n - 1 ? 'tzX' : 'tzX'); }
      box(T, 'i_plain', -w2 + 0.004, w2 - 0.004, 0.2, h - 0.06, -0.02, 0.02, mulc(CR, 0.55), 'z');                     // the web between the columns: no wall showing through the slits
      box(T, 'i_plain', -w2, w2, 0.14, 0.2, -0.04, 0.04, mulc(CR, 0.92), 'z'); box(T, 'i_plain', -w2, w2, h - 0.06, h - 0.02, -0.04, 0.04, mulc(CR, 0.92), 'z');
      for (const x of [-w2 + 0.06, w2 - 0.06]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, 0.14, -0.05, 0.05, mulc(CR, 0.85), 'zxX');
      cyl(T, 'i_plain', w2 + 0.04, 0, 0.012, 0.012, 0, 0.2, 6, BRASS, ''); cyl(T, 'i_plain', w2 + 0.04, 0, 0.028, 0.028, 0.2, 0.25, 6, C('#2a2a2a'), 't');
      colT(T, -w2, w2, 0, h, -0.06, 0.06, 'radiator');
    }
    // ---- a white marble chimneypiece on a plaster chimney breast: jambs, frieze, shelf, a black cast-iron insert with logs
    // laid, a hearth slab; a gilt mirror over it; a clock and two candlesticks on the shelf
    function mantel(it, T, w2, z0, z1) {
      const MB = C('#ece8e0'), h = it.h, zb = z0 + 0.2;                                                         // the breast's front face
      const fx = w2 - 0.4, fy = h - 0.16, bk = Math.min(z1 - 0.02, zb + 0.24);                                  // the fire opening: half its width, its height, its back
      box(T, 'i_wall', -w2, w2, fy, yc, zb, z1, WALL, 'zxX'); box(T, 'i_wall', -w2, -fx, 0, fy, zb, z1, WALL, 'zx'); box(T, 'i_wall', fx, w2, 0, fy, zb, z1, WALL, 'zX');
      box(T, 'i_plain', -w2 + 0.15, -w2 + 0.4, 0, h - 0.16, z0 + 0.05, zb, MB, 'zxX'); box(T, 'i_plain', w2 - 0.4, w2 - 0.15, 0, h - 0.16, z0 + 0.05, zb, MB, 'zxX');
      box(T, 'i_plain', -w2 + 0.15, w2 - 0.15, h - 0.16, h - 0.03, z0 + 0.05, zb, MB, 'zxXb');
      box(T, 'i_plain', -w2 + 0.08, w2 - 0.08, h - 0.03, h, z0, zb, mulc(MB, 1.05), 'tbzxX');                   // shelf
      const IR = C('#2b2a2b'), SO = C('#1f1d1c'), k0 = C('#a59a86');                                          // a cast-iron insert, sooty firebrick, ash; logs laid ready on the dogs (nobody is home to light them)
      for (const [xa, xb, ya, yb] of [[-fx, -fx + 0.05, 0.02, fy], [fx - 0.05, fx, 0.02, fy], [-fx + 0.05, fx - 0.05, fy - 0.06, fy]]) box(T, 'i_plain', xa, xb, ya, yb, zb - 0.015, zb + 0.02, IR, 'zxXb');
      quad('i_plain', PT(T, -fx + 0.12, 0.02, bk), PT(T, -fx + 0.12, fy, bk), PT(T, fx - 0.12, fy, bk), PT(T, fx - 0.12, 0.02, bk), SO, DT(T, 0, 0, -1));
      for (const s of [-1, 1]) quad('i_plain', PT(T, s * (fx - 0.05), 0.02, zb), PT(T, s * (fx - 0.05), fy, zb), PT(T, s * (fx - 0.12), fy, bk), PT(T, s * (fx - 0.12), 0.02, bk), mulc(SO, 1.5), DT(T, -s, 0, -0.3));      // splayed cheeks
      box(T, 'i_plain', -0.17, 0.17, 0.1, Math.min(0.56, fy - 0.12), bk - 0.025, bk, mulc(IR, 1.35), 'ztxX'); box(T, 'i_plain', -0.06, 0.06, 0.24, 0.4, bk - 0.033, bk - 0.025, mulc(IR, 1.9), 'ztxX');      // the fireback and its shield
      box(T, 'i_plain', -w2 + 0.05, w2 - 0.05, 0, 0.02, z0 - 0.3, bk, C('#5a5a5c'), 'tzxX');            // hearth slab
      box(T, 'i_plain', -fx + 0.14, fx - 0.14, 0.02, 0.035, zb + 0.05, bk, k0, 'tz');
      for (const x of [-0.17, 0.17]) { box(T, 'i_plain', x - 0.012, x + 0.012, 0.02, 0.24, zb + 0.015, zb + 0.04, mulc(IR, 1.6), 'zxXt'); box(T, 'i_plain', x - 0.01, x + 0.01, 0.09, 0.11, zb + 0.04, bk - 0.03, mulc(IR, 1.6), 'txXz'); }
      for (const [x, y, z, a2, q] of [[-0.03, 0.11, zb + 0.07, 0.05, 1], [0.04, 0.11, zb + 0.145, -0.08, 0.82], [0, 0.185, zb + 0.105, 0.16, 1.15]]) box({ ...loc(T, x, z, a2), a: T.a + a2 }, 'i_oak', -0.21, 0.21, y, y + 0.075, -0.036, 0.036, C('#6b5138').map(v => v * q), 'tzxX');
      const my0 = h + 0.25, my1 = Math.min(yc - 0.4, h + 1.45);         // the mirror's old silvered glass
      const glass = (ya, yb, c, m = 'i_plain') => quad(m, PT(T, -w2 + 0.3, ya, zb - 0.025), PT(T, -w2 + 0.3, yb, zb - 0.025), PT(T, w2 - 0.3, yb, zb - 0.025), PT(T, w2 - 0.3, ya, zb - 0.025), c, DT(T, 0, 0, -1));
      if (REFL) glass(my0, my1, WH, GLASSM);
      A.shade = shade; if (!REFL) KIT2.artZ(T, 'glace', -w2 + 0.3, w2 - 0.3, my0, my1, zb - 0.025);
      const GILT = C('#a8843a');
      for (const [xa, xb, ya, yb] of [[-w2 + 0.24, w2 - 0.24, my0 - 0.06, my0], [-w2 + 0.24, w2 - 0.24, my1, my1 + 0.08], [-w2 + 0.24, -w2 + 0.3, my0, my1], [w2 - 0.3, w2 - 0.24, my0, my1]])
        box(T, 'i_plain', xa, xb, ya, yb, zb - 0.05, zb, GILT, 'ztbxX');
      box(T, 'i_plain', -0.12, 0.12, h, h + 0.26, zb - 0.16, zb - 0.06, C('#3a2418'), 'tzxX');                   // the mantel clock
      box(T, 'i_plain', -0.07, 0.07, h + 0.08, h + 0.22, zb - 0.165, zb - 0.16, C('#f2eee0'), 'z'); box(T, 'i_plain', -0.004, 0.004, h + 0.15, h + 0.2, zb - 0.17, zb - 0.165, C('#1a1a1a'), 'z');
      for (const x of [-w2 + 0.35, w2 - 0.35]) { cyl(T, 'i_plain', x, zb - 0.12, 0.04, 0.025, h, h + 0.2, 6, BRASS, 't'); cyl(T, 'i_plain', x, zb - 0.12, 0.011, 0.011, h + 0.2, h + 0.36, 6, C('#f2eee0'), 't'); }
      colT(T, -w2, w2, 0, yc, zb, z1, 'chimney breast'); colT(T, -w2 + 0.1, w2 - 0.1, 0, h, z0, zb, 'chimneypiece');
    }
    // ---- a hall console by the front door: a narrow table with a drawer, a lamp, a dish for keys, coat hooks above
    function hall(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.85);
      box(T, 'i_plain', -w2, w2, h - 0.03, h, z0, z1, OAK, 'tbzxX'); box(T, 'i_plain', -w2 + 0.03, w2 - 0.03, h - 0.14, h - 0.03, z0 + 0.02, z1, D, 'zxX');
      box(T, 'i_plain', -0.2, 0.2, h - 0.125, h - 0.045, z0 + 0.01, z0 + 0.02, mulc(D, 1.1), 'z'); box(T, 'i_plain', -0.03, 0.03, h - 0.09, h - 0.075, z0 - 0.01, z0 + 0.01, BRASS, 'tz');
      for (const x of [-w2 + 0.03, w2 - 0.03]) for (const z of [z0 + 0.03, z1 - 0.03]) box(T, 'i_plain', x - 0.018, x + 0.018, 0, h - 0.03, z - 0.018, z + 0.018, D, 'xXzZ');
      cyl(T, 'i_plain', -w2 + 0.2, 0.02, 0.07, 0.05, h, h + 0.3, 8, C('#2e5a6a'), 't'); cyl(T, 'i_plain', -w2 + 0.2, 0.02, 0.16, 0.1, h + 0.3, h + 0.5, 10, C('#efe6d0'), '');   // lamp
      cyl(T, 'i_plain', 0.15, 0, 0.09, 0.07, h, h + 0.03, 8, C('#b85a3a'), 't'); box(T, 'i_plain', 0.12, 0.2, h + 0.03, h + 0.04, -0.02, 0.03, BRASS, 'tzZxX');   // keys in a dish
      for (let k = 0; k < 4; k++) { const x = -w2 + 0.15 + k * (2 * w2 - 0.3) / 3;                                                                   // coat hooks with a coat and a scarf
        box(T, 'i_plain', x - 0.012, x + 0.012, 1.72, 1.78, z1 - 0.08, z1, BRASS, 'tbzxX'); }
      box(T, 'i_plain', -w2 + 0.05, -w2 + 0.45, 1.0, 1.72, z1 - 0.12, z1 - 0.01, C('#3a4a5a'), 'zxXb');
      box(T, 'i_plain', w2 - 0.32, w2 - 0.2, 1.25, 1.74, z1 - 0.06, z1 - 0.02, C('#b83a2a'), 'zxXb');
      colT(T, -w2, w2, 0, h, z0, z1, 'console');
    }
    // ---- a floor lamp: weighted base, brass pole, a pleated linen shade lit from inside
    function flamp(it, T) {
      const h = it.h;
      cyl(T, 'i_plain', 0, 0, 0.16, 0.14, 0, 0.03, 10, C('#2a2a2a'), 't'); cyl(T, 'i_plain', 0, 0, 0.012, 0.012, 0.03, h - 0.3, 6, BRASS, '');
      A.shade = null; cyl(T, 'i_plain', 0, 0, 0.22, 0.15, h - 0.32, h, 10, [1.45, 1.25, 0.95], ''); cyl(T, 'i_plain', 0, 0, 0.2, 0.14, h - 0.318, h - 0.002, 10, [1.6, 1.4, 1.0], ''); A.shade = shade;
      colT(T, -0.16, 0.16, 0, h, -0.16, 0.16, 'floor lamp');
    }
    // ---- a picture on the wall: a painted canvas (the canal at dusk, a portrait, the vineyards) in a frame
    function frame(it, T, w2) {
      const C = it.tone ? x => H.hexRGB(x).map((v, k) => v * it.tone[k]) : x => H.hexRGB(x);      // the same subject by another hand: warmer, cooler, darker with age
      const y = it.y, h = it.h, z = -0.018, P = (x, yy) => PT(T, x, yy, z), F2 = DT(T, 0, 0, -1);
      const art = it.art ?? KIT2.pick(it.pic);
      if (art) { KIT2.artZ(T, art, -w2, w2, y, y + h, z, it.tone); if (it.label) box(T, 'i_plain', -0.09, 0.09, y - 0.22, y - 0.15, -0.006, 0, C('#f2ecdc'), 'z');
        for (const [xa, xb, ya, yb] of [[-w2 - 0.05, w2 + 0.05, y - 0.05, y], [-w2 - 0.05, w2 + 0.05, y + h, y + h + 0.05], [-w2 - 0.05, -w2, y, y + h], [w2, w2 + 0.05, y, y + h]]) box(T, 'i_plain', xa, xb, ya, yb, -0.035, 0, C(it.wood ?? (/^portrait|^still/.test(art) ? '#a8843a' : /^[pfc]-/.test(art) ? '#2a2220' : '#4a3222')), 'ztbxX');
        return; }
      const bands = { canal: [['#e8b878', 0.55, 1], ['#9a8a7a', 0.35, 0.55], ['#5a6a72', 0.22, 0.35], ['#3a4a52', 0, 0.22]], portrait: [['#6a5a3e', 0, 1], ['#d8b090', 0.5, 0.82], ['#4a3a5a', 0.0, 0.47]], vines: [['#c8d4dc', 0.6, 1], ['#a8843a', 0.35, 0.6], ['#6a7a3a', 0.15, 0.35], ['#7a5a3a', 0, 0.15]], chart: [['#e8dcbc', 0, 1]],
        abstract: [['#ece6da', 0, 1]], poster: [['#1a1e2e', 0, 1], ['#c8302a', 0.72, 0.86]], poster2: [['#2a1a1a', 0, 1], ['#e8c040', 0.08, 0.18]], eyechart: [['#f4f2ec', 0, 1]], still: [['#3a2e24', 0, 1], ['#6a4a30', 0, 0.32]], harbour: [['#d8c8a8', 0.5, 1], ['#4a6a7a', 0.18, 0.5], ['#2a3a42', 0, 0.18]],
        villa: [['#9ab8d4', 0, 1], ['#4a5560', 0.6, 0.7], ['#d8b34a', 0.22, 0.6], ['#5a7a3a', 0, 0.22]], mountain: [['#c8d4e0', 0, 1], ['#8a96a8', 0.4, 0.62], ['#3e5a3a', 0.2, 0.42], ['#a8b46a', 0, 0.2]],
        ddhc: [['#e2d2aa', 0, 1]], france: [['#d6e2ea', 0, 1]], notices: [['#9a7650', 0, 1]], kids: [['#f4f0e4', 0, 1]] }[it.pic];
      for (const [k, [c, a, b]] of bands.entries()) { const narrow = it.pic === 'portrait' && a > 0.4 ? 0.3 : it.pic === 'portrait' && b < 0.5 ? 0.62 : it.pic === 'villa' && (k === 1 || k === 2) ? (k === 1 ? 0.58 : 0.52) : 1, zk = z - k * 0.002;
        quad('i_plain', PT(T, -w2 * narrow, y + a * h, zk), PT(T, -w2 * narrow, y + b * h, zk), PT(T, w2 * narrow, y + b * h, zk), PT(T, w2 * narrow, y + a * h, zk), C(c), F2); }
      if (it.pic === 'chart') {                                                // the canal's course: a blue line with locks, the river, contours, a title strip
        const pts = Array.from({ length: 9 }, (_, k) => [-w2 + 0.08 + k * (2 * w2 - 0.16) / 8, y + h * (0.45 + 0.18 * Math.sin(k * 0.9))]), zl = z - 0.004;
        for (let k = 0; k + 1 < pts.length; k++) { const [x0, y1] = pts[k], [x1, y2] = pts[k + 1]; quad('i_plain', PT(T, x0, y1 - 0.012, zl), PT(T, x0, y1 + 0.012, zl), PT(T, x1, y2 + 0.012, zl), PT(T, x1, y2 - 0.012, zl), C('#3a6a9a'), F2);
          if (k % 2) quad('i_plain', PT(T, x1 - 0.01, y2 - 0.03, zl - 0.001), PT(T, x1 - 0.01, y2 + 0.03, zl - 0.001), PT(T, x1 + 0.01, y2 + 0.03, zl - 0.001), PT(T, x1 + 0.01, y2 - 0.03, zl - 0.001), C('#a82a22'), F2); }
        for (const [a, b, c] of [[0.15, 0.3, '#c8d0a8'], [0.7, 0.85, '#c8d0a8']]) quad('i_plain', PT(T, -w2 + 0.06, y + a * h, z - 0.002), PT(T, -w2 + 0.06, y + b * h, z - 0.002), PT(T, w2 - 0.06, y + b * h, z - 0.002), PT(T, w2 - 0.06, y + a * h, z - 0.002), C(c), F2);
        quad('i_plain', PT(T, -w2 + 0.06, y + 0.04, zl), PT(T, -w2 + 0.06, y + 0.1, zl), PT(T, -w2 + 0.5, y + 0.1, zl), PT(T, -w2 + 0.5, y + 0.04, zl), C('#2a2a2a'), F2);
      }
      const rects = { abstract: [[-0.85, 0.15, 0.5, 0.92, '#c8302a'], [0.25, 0.85, 0.58, 0.88, '#2a5a9a'], [-0.6, 0.55, 0.1, 0.4, '#e8c040'], [0.35, 0.8, 0.1, 0.5, '#1a1a1a'], [-0.85, -0.55, 0.08, 0.42, '#2e7a4a']],
        still: [[-0.45, 0.45, 0.32, 0.36, '#d8d0c0'], [-0.3, 0.3, 0.36, 0.48, '#e8e2d4'], [-0.25, -0.05, 0.48, 0.62, '#c8302a'], [-0.02, 0.2, 0.48, 0.64, '#d8a83a'], [0.1, 0.28, 0.46, 0.6, '#6a8a3a'], [0.4, 0.55, 0.32, 0.78, '#3a5a3a']],
        poster: [[-0.5, 0.5, 0.2, 0.66, '#e8b878'], [-0.2, 0.2, 0.3, 0.6, '#2a2a3a'], [-0.7, 0.7, 0.04, 0.1, '#efe8dc']], poster2: [[-0.6, 0.6, 0.3, 0.9, '#5a7a9a'], [-0.1, 0.35, 0.3, 0.7, '#c8302a'], [-0.7, 0.7, 0.9, 0.96, '#efe8dc']],
        harbour: [[-0.7, -0.4, 0.2, 0.3, '#c8302a'], [-0.2, 0.2, 0.18, 0.26, '#e8e4d8'], [-0.15, -0.12, 0.26, 0.62, '#4a3a2a'], [0.4, 0.75, 0.5, 0.72, '#b07a5e']] }[it.pic];
      if (it.pic === 'eyechart') for (let r2 = 0; r2 < 7; r2++) { const n2 = r2 + 1, sz = 0.11 - r2 * 0.014, yy = y + h * (0.9 - r2 * 0.12);
        for (let k = 0; k < n2; k++) { const x = (k - (n2 - 1) / 2) * sz * 1.5; quad('i_plain', PT(T, x - sz / 2, yy - sz, z - 0.003), PT(T, x - sz / 2, yy, z - 0.003), PT(T, x + sz / 2, yy, z - 0.003), PT(T, x + sz / 2, yy - sz, z - 0.003), C(r2 === 4 ? '#a82a2a' : '#1a1a1a'), F2); } }
      if (rects) for (const [x0, x1, ya, yb, c] of rects) quad('i_plain', PT(T, x0 * w2, y + ya * h, z - 0.003), PT(T, x0 * w2, y + yb * h, z - 0.003), PT(T, x1 * w2, y + yb * h, z - 0.003), PT(T, x1 * w2, y + ya * h, z - 0.003), C(c), F2);
      if (it.pic === 'mountain') for (const [cx, w, ht, c] of [[-0.25, 0.5, 0.36, '#8a96a8'], [0.15, 0.6, 0.44, '#7a8698'], [0.15, 0.2, 0.12, '#eef2f6']]) {      // peaks, one with snow
        const yb2 = y + (c === '#eef2f6' ? 0.92 - 0.12 : 0.6) * h, yt = y + (c === '#eef2f6' ? 0.92 : Math.min(0.96, 0.6 + ht)) * h, zl = z - 0.006 - (c === '#eef2f6' ? 0.001 : 0);
        A.tri('i_plain', PT(T, cx * w2 * 2 - w * w2, yb2, zl), PT(T, cx * w2 * 2, yt, zl), PT(T, cx * w2 * 2 + w * w2, yb2, zl), C(c), F2, CH); }
      if (it.pic === 'villa') for (let k = 0; k < 3; k++) { const x = -w2 * 0.4 + k * w2 * 0.4; quad('i_plain', PT(T, x - 0.04, y + 0.3 * h, z - 0.009), PT(T, x - 0.04, y + 0.48 * h, z - 0.009), PT(T, x + 0.04, y + 0.48 * h, z - 0.009), PT(T, x + 0.04, y + 0.3 * h, z - 0.009), C('#f2ecdc'), F2); }
      const R2 = (x0, x1, ya, yb, c, dz = 0.003) => quad('i_plain', PT(T, x0, y + ya * h, z - dz), PT(T, x0, y + yb * h, z - dz), PT(T, x1, y + yb * h, z - dz), PT(T, x1, y + ya * h, z - dz), C(c), F2);
      if (it.pic === 'ddhc') {                                                 // the Declaration of the Rights of Man: tricolour head, title, two columns of articles
        for (const [k, c] of ['#2a3e8a', '#f2eee4', '#c8282e'].entries()) R2(-w2 * 0.9 + k * w2 * 0.6, -w2 * 0.3 + k * w2 * 0.6, 0.93, 0.97, c);
        R2(-w2 * 0.7, w2 * 0.7, 0.85, 0.89, '#3a2e22'); R2(-w2 * 0.45, w2 * 0.45, 0.81, 0.83, '#5a4a38');
        for (const col of [-1, 1]) for (let r2 = 0; r2 < 24; r2++) { const ya = 0.06 + r2 * 0.029, len = r2 % 6 === 0 ? 0.35 : 0.7 + 0.3 * hash(r2 * 7 + col + 3);
          const x0 = col < 0 ? -w2 * 0.9 : w2 * 0.08, x1 = x0 + w2 * 0.82 * len; R2(x0, x1, ya, ya + (r2 % 6 === 0 ? 0.014 : 0.008), r2 % 6 === 0 ? '#3a2e22' : '#6a5a46'); }
        R2(-0.004, 0.004, 0.06, 0.78, '#8a7a5e');
      }
      if (it.pic === 'notices') {                                              // a cork board: the commune's notices pinned up, a red pin in each
        const sheets = [[-0.9, -0.3, 0.52, 0.94, '#f4f2ea'], [-0.22, 0.4, 0.58, 0.95, '#f8f0c8'], [0.48, 0.92, 0.5, 0.9, '#f4f2ea'], [-0.85, -0.2, 0.06, 0.45, '#eef2f4'], [-0.1, 0.5, 0.08, 0.48, '#f4f2ea'], [0.58, 0.9, 0.08, 0.4, '#e8f0dc']];
        sheets.forEach(([x0, x1, ya, yb, c], k) => { R2(x0 * w2, x1 * w2, ya, yb, c, 0.003);
          for (let r2 = 0; r2 < 6; r2++) { const yy = yb - 0.1 - r2 * (yb - ya - 0.14) / 6; R2(x0 * w2 + 0.02, (x0 + (x1 - x0) * (0.55 + 0.4 * hash(k * 9 + r2))) * w2, yy - 0.012, yy, r2 ? '#8a8a8a' : '#2a2a3a', 0.004); }
          R2((x0 + x1) / 2 * w2 - 0.006, (x0 + x1) / 2 * w2 + 0.006, yb - 0.025, yb - 0.01, '#c82a2a', 0.006); });
      }
      if (it.pic === 'france') {                                               // a schoolroom map of France: the hexagon in green, rivers, Paris and Strasbourg, Corsica
        const O = [[-0.82, 0.6], [-0.35, 0.9], [0.05, 0.96], [0.45, 0.84], [0.74, 0.66], [0.66, 0.42], [0.78, 0.2], [0.5, 0.06], [0.1, 0.1], [-0.22, 0.04], [-0.48, 0.18], [-0.5, 0.42], [-0.9, 0.5]];
        const cx = O.reduce((a2, q) => a2 + q[0], 0) / O.length, cy = O.reduce((a2, q) => a2 + q[1], 0) / O.length, zl = z - 0.004;
        for (let k = 0; k < O.length; k++) { const q0 = O[k], q1 = O[(k + 1) % O.length];
          A.tri('i_plain', PT(T, cx * w2, y + cy * h, zl), PT(T, q0[0] * w2, y + q0[1] * h, zl), PT(T, q1[0] * w2, y + q1[1] * h, zl), C(k % 3 ? '#a8c48a' : '#b4cc92'), F2, CH); }
        for (const rv of [[[0.05, 0.75], [-0.2, 0.62], [-0.55, 0.5]], [[0.45, 0.55], [0.35, 0.3], [0.32, 0.1]], [[0.0, 0.55], [-0.15, 0.3], [-0.35, 0.2]]])
          for (let k = 0; k + 1 < rv.length; k++) { const [x0, y1] = rv[k], [x1, y2] = rv[k + 1]; quad('i_plain', PT(T, x0 * w2, y + y1 * h - 0.004, zl - 0.001), PT(T, x0 * w2, y + y1 * h + 0.004, zl - 0.001), PT(T, x1 * w2, y + y2 * h + 0.004, zl - 0.001), PT(T, x1 * w2, y + y2 * h - 0.004, zl - 0.001), C('#3a6aa8'), F2); }
        for (const [px, py, c] of [[0.02, 0.76, '#c82a2a'], [0.7, 0.68, '#c82a2a']]) R2(px * w2 - 0.01, px * w2 + 0.01, py - 0.012, py + 0.012, c, 0.006);
        R2(0.86 * w2, 0.92 * w2, 0.04, 0.16, '#a8c48a', 0.004);
      }
      if (it.pic === 'kids') {                                                 // a child's drawing: sun, house, a figure, grass
        R2(-w2, w2, 0, 0.18, '#5aa83a'); R2(-w2 * 0.55, -w2 * 0.05, 0.18, 0.5, '#d84a3a'); A.tri('i_plain', PT(T, -w2 * 0.62, y + 0.5 * h, z - 0.004), PT(T, -w2 * 0.3, y + 0.75 * h, z - 0.004), PT(T, w2 * 0.02, y + 0.5 * h, z - 0.004), C('#2a4aa8'), F2, CH);
        R2(w2 * 0.45, w2 * 0.8, 0.7, 0.92, '#f2c82a'); R2(w2 * 0.28, w2 * 0.32, 0.18, 0.5, '#2a2a2a'); R2(w2 * 0.18, w2 * 0.42, 0.38, 0.41, '#2a2a2a'); R2(w2 * 0.24, w2 * 0.36, 0.5, 0.6, '#e8a888');
      }
      if (it.label) box(T, 'i_plain', -0.09, 0.09, y - 0.22, y - 0.15, -0.006, 0, C('#f2ecdc'), 'z');
      if (it.pic === 'canal') for (let k = 0; k < 4; k++) { const x = (-0.75 + k * 0.467) * w2, xe = x + 0.333 * w2; quad('i_plain', PT(T, x, y + 0.35 * h, z - 0.001), PT(T, x, y + (0.62 + (k % 2) * 0.12) * h, z - 0.001), PT(T, xe, y + (0.62 + (k % 2) * 0.12) * h, z - 0.001), PT(T, xe, y + 0.35 * h, z - 0.001), C(['#8a4e40', '#c9b48f', '#b07a5e', '#a89a86'][k]), F2); }
      for (const [xa, xb, ya, yb] of [[-w2 - 0.05, w2 + 0.05, y - 0.05, y], [-w2 - 0.05, w2 + 0.05, y + h, y + h + 0.05], [-w2 - 0.05, -w2, y, y + h], [w2, w2 + 0.05, y, y + h]])
        box(T, 'i_plain', xa, xb, ya, yb, -0.035, 0, C(it.wood ?? (it.pic === 'portrait' ? '#a8843a' : '#2a2220')), 'ztbxX');
    }
    // ================================================ the mairie and the school
    // ---- two flags on brass-tipped poles in a weighted stand: the tricolour and the European flag, hanging in folds
    function flagstand(it, T, w2) {
      const H = it.h ?? 2.4, POLE = C('#3a2a1e'), F2 = DT(T, 0, 0, -1), B2 = DT(T, 0, 0, 1);
      cyl(T, 'i_plain', 0, 0, 0.2, 0.23, 0, 0.07, 10, mulc(BRASS, 0.8), 't');
      for (const [sx, kind] of [[-0.1, 'fr'], [0.1, 'eu']]) {
        cyl(T, 'i_plain', sx, 0, 0.016, 0.016, 0.07, H, 6, POLE, ''); cyl(T, 'i_plain', sx, 0, 0.025, 0.0, H, H + 0.12, 6, BRASS, '');
        const dir = Math.sign(sx), fw = 0.62, fh = 1.05, nf = 8, top = H - 0.06;              // the fly hangs down beside the pole, pleated
        for (let k = 0; k < nf; k++) {
          const x0 = sx + dir * (0.02 + k * fw / nf), x1 = sx + dir * (0.02 + (k + 1) * fw / nf), za = (k % 2 ? 0.045 : -0.045), zb = (k % 2 ? -0.045 : 0.045);
          const f = (k + 0.5) / nf, c = kind === 'fr' ? (f < 1 / 3 ? '#2a3e8a' : f < 2 / 3 ? '#f2eee4' : '#c8282e') : '#203a8a';
          const bot = top - fh + (1 - f) * 0.05;
          for (const [nrm, dzz] of [[F2, -0.002], [B2, 0.002]]) quad('i_plain', PT(T, x0, bot, za + dzz), PT(T, x0, top, za + dzz), PT(T, x1, top, zb + dzz), PT(T, x1, bot, zb + dzz), C(c), nrm);
        }
        if (kind === 'eu') for (let j = 0; j < 12; j++) {                                   // twelve gold stars in a ring, on the pleats they fall on
          const u = 0.5 + 0.33 * Math.cos(j * Math.PI / 6), yy = top - fh * 0.48 + 0.3 * Math.sin(j * Math.PI / 6), k = Math.min(nf - 1, Math.floor(u * nf)), t2 = u * nf - k;
          const zc = (k % 2 ? 0.045 : -0.045) * (1 - 2 * t2), xx = sx + dir * (0.02 + u * fw);
          for (const [nrm, dzz] of [[F2, -0.006], [B2, 0.006]]) quad('i_plain', PT(T, xx - 0.017, yy - 0.017, zc + dzz), PT(T, xx - 0.017, yy + 0.017, zc + dzz), PT(T, xx + 0.017, yy + 0.017, zc + dzz), PT(T, xx + 0.017, yy - 0.017, zc + dzz), C('#f0c828'), nrm);
        }
      }
      colT(T, -0.25, 0.25, 0, H, -0.25, 0.25, 'flag stand');
    }
    // ---- a partition across the room from the front wall to the back, a doorway in it (local x along the room's depth)
    // ---- a bed against the wall (headboard at the wall, z1): an oak or painted frame on turned legs, a mattress, a duvet
    // turned down at the top with a sheet showing, two pillows, a folded throw across the foot; with it.ns, a bedside table
    // each side (a drawer, a little lamp with a cream shade, a book). Real sizes: mattress top 0.55 m, headboard 1.05 m.
    function bed(it, T, w2, z0, z1) {
      const ns = it.ns ? 0.48 : 0, bw2 = w2 - ns, FR = it.frame ? C(it.frame) : mulc(OAK, 0.9), Q = C(it.col ?? '#8a9aa8'), SH = C('#efe9dc'), TH = C(it.throw ?? '#9a5a3a');
      const zf = z0, zh = z1 - 0.06;                                         // foot end, headboard face
      for (const x of [-bw2 + 0.04, bw2 - 0.04]) for (const z of [zf + 0.04, zh - 0.02]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, 0.3, z - 0.03, z + 0.03, mulc(FR, 0.85), 'xXzZ');
      box(T, 'i_plain', -bw2, bw2, 0.22, 0.32, zf, zh, FR, 'tzxX');                                             // the frame's rails
      box(T, 'i_plain', -bw2 - 0.03, bw2 + 0.03, 0, 1.05, zh, z1, FR, 'tzxX');                                   // headboard
      box(T, 'i_plain', -bw2 + 0.08, bw2 - 0.08, 0.45, 0.92, zh - 0.012, zh, mulc(FR, 1.1), 'z');                 // its raised panel
      box(T, 'i_plain', -bw2 - 0.03, bw2 + 0.03, 0, 0.58, zf - 0.03, zf, FR, 'tzZxX');                          // footboard
      box(T, 'i_plain', -bw2 + 0.03, bw2 - 0.03, 0.32, 0.5, zf + 0.02, zh - 0.02, SH, 'tzZxX');                 // mattress
      box(T, 'i_plain', -bw2 + 0.01, bw2 - 0.01, 0.5, 0.56, zf + 0.01, zh - 0.55, Q, 'tzZxX');                  // duvet over most of it
      box(T, 'i_plain', -bw2 + 0.0, bw2 - 0.0, 0.3, 0.5, zf + 0.0, zf + 0.012, Q, 'z');                         // hanging over the foot
      for (const sg of [-1, 1]) box(T, 'i_plain', sg < 0 ? -bw2 : bw2 - 0.012, sg < 0 ? -bw2 + 0.012 : bw2, 0.3, 0.56, zf, zh - 0.55, Q, sg < 0 ? 'x' : 'X');
      box(T, 'i_plain', -bw2 + 0.01, bw2 - 0.01, 0.5, 0.575, zh - 0.6, zh - 0.5, mulc(SH, 0.96), 'tzZ');        // turned-down sheet
      const np = bw2 > 0.6 ? 2 : 1;
      for (let i = 0; i < np; i++) { const xc = np === 1 ? 0 : (i ? 1 : -1) * bw2 / 2, pw = np === 1 ? bw2 - 0.12 : bw2 / 2 - 0.08;
        box(T, 'i_plain', xc - pw, xc + pw, 0.5, 0.66, zh - 0.42, zh - 0.05, C('#f4f0e6'), 'tzZxX');
        box(T, 'i_plain', xc - pw + 0.02, xc + pw - 0.02, 0.66, 0.68, zh - 0.38, zh - 0.09, mulc(C('#f4f0e6'), 0.95), 't'); }
      box(T, 'i_plain', -bw2 + 0.02, bw2 - 0.02, 0.56, 0.6, zf + 0.12, zf + 0.5, TH, 'tzZxX');                  // the folded throw
      for (let x = -bw2 + 0.06; x < bw2 - 0.05; x += 0.12) box(T, 'i_plain', x, x + 0.04, 0.6, 0.602, zf + 0.12, zf + 0.5, mulc(TH, 0.8), 't');
      if (ns) for (const sg of [-1, 1]) { const xc = sg * (w2 - 0.23), D = mulc(FR, 0.95);
        box(T, 'i_plain', xc - 0.22, xc + 0.22, 0, 0.55, z1 - 0.4, z1, D, 'tzxX');
        box(T, 'i_plain', xc - 0.19, xc + 0.19, 0.38, 0.5, z1 - 0.412, z1 - 0.4, mulc(D, 1.1), 'z'); box(T, 'i_plain', xc - 0.03, xc + 0.03, 0.43, 0.45, z1 - 0.425, z1 - 0.41, BRASS, 'zt');
        cyl(T, 'i_plain', xc, z1 - 0.2, 0.05, 0.06, 0.55, 0.85, 8, C(sg < 0 ? '#c8b89a' : '#8a6a4a'), 't');
        cyl(T, 'i_plain', xc, z1 - 0.2, 0.09, 0.14, 0.82, 1.0, 10, C('#efe6d0'), 'tb');
        box({ ...loc(T, xc + sg * 0.08, z1 - 0.32), a: T.a + 0.2 * sg }, 'i_plain', -0.07, 0.07, 0.55, 0.58, -0.1, 0.1, C(sg < 0 ? '#7a2a2a' : '#2a4a6a'), 'tzZxX'); }
      colT(T, -w2, w2, 0, 0.6, z0, z1, 'bed');
      for (const sg of [-1, 1]) SEAT(T, sg * (bw2 - 0.14), zf + (zh - zf) * 0.42, 0.54, [sg, 0], 'bed', Math.max(0, (zh - zf) * 0.42 - 0.35));   // on its edge, either side (seats.mjs drops the side against a wall)
    }
    // ---- a tall armoire: plinth on bun feet, two panelled doors with a brass escutcheon and key, a moulded cornice
    // ---- a small round side table with a table lamp (fabric shade, warm glow) and a book: beside armchairs and sofas
    function sidetable(it, T, w2) {
      const D = mulc(OAK, 0.85), h = it.h ?? 0.6, SH = C(it.shade ?? '#e8d8b0');
      cyl(T, 'i_plain', 0, 0, w2, w2, h - 0.03, h, 12, D, 'tb'); cyl(T, 'i_plain', 0, 0, 0.03, 0.04, 0, h - 0.03, 6, D, '');
      for (let k = 0; k < 3; k++) { const t = k / 3 * Math.PI * 2; box({ ...loc(T, Math.cos(t) * 0.09, Math.sin(t) * 0.09, -t), a: T.a - t }, 'i_plain', -0.1, 0.1, 0, 0.03, -0.015, 0.015, D, 'tzZxX'); }
      cyl(T, 'i_plain', 0.04, 0, 0.06, 0.07, h, h + 0.04, 8, C(it.base ?? '#5a6a5a'), 't'); cyl(T, 'i_plain', 0.04, 0, 0.012, 0.012, h + 0.04, h + 0.3, 4, BRASS, '');
      cyl(T, 'i_plain', 0.04, 0, 0.09, 0.14, h + 0.26, h + 0.44, 10, SH, 'tb');
      cyl(T, 'i_plain', 0.04, 0, 0.088, 0.138, h + 0.26, h + 0.262, 10, C('#fff4d8'), 'b');
      box({ ...T, a: T.a + 0.3 }, 'i_plain', -0.12, -0.0, h, h + 0.035, -0.08, 0.06, C(it.book ?? '#6a2a2a'), 'tzZxX');
      colT(T, -w2, w2, 0, h + 0.44, -w2, w2, 'side table');
    }
    // ---- a chest of drawers (commode): three drawers with brass knobs, a moulded top, a swing mirror, a jug and bowl or a vase
    function commode(it, T, w2, z0, z1) {
      const D = it.col ? C(it.col) : mulc(OAK, 0.85), h = it.h ?? 0.85;
      for (const x of [-w2 + 0.05, w2 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, 0.1, z - 0.03, z + 0.03, mulc(D, 0.8), 'xXzZ');
      box(T, 'i_plain', -w2, w2, 0.1, h - 0.03, z0 + 0.02, z1, D, 'xXz');
      box(T, 'i_plain', -w2 - 0.02, w2 + 0.02, h - 0.03, h, z0, z1 + 0.0, mulc(D, 1.12), 'tzxX');
      for (let k = 0; k < 3; k++) { const ya = 0.14 + (h - 0.2) * k / 3, yb = 0.14 + (h - 0.2) * (k + 1) / 3 - 0.025;
        box(T, 'i_plain', -w2 + 0.04, w2 - 0.04, ya, yb, z0 + 0.008, z0 + 0.02, mulc(D, 1.06), 'z');
        for (const x of [-w2 * 0.5, w2 * 0.5]) box(T, 'i_plain', x - 0.015, x + 0.015, (ya + yb) / 2 - 0.015, (ya + yb) / 2 + 0.015, z0 - 0.006, z0 + 0.008, BRASS, 'ztbxX'); }
      if (it.mirror !== false) { box(T, 'i_plain', -0.24, 0.24, h, h + 0.04, z1 - 0.16, z1 - 0.06, mulc(D, 0.9), 'tzZxX');
        for (const x of [-0.25, 0.25]) box(T, 'i_plain', x - 0.015, x + 0.015, h + 0.04, h + 0.5, z1 - 0.12, z1 - 0.09, mulc(D, 0.9), 'zZxX');
        box(T, 'i_plain', -0.22, 0.22, h + 0.1, h + 0.52, z1 - 0.115, z1 - 0.095, mulc(D, 0.95), 'zZxXtb');
        KIT2.artZ(T, 'glace', -0.19, 0.19, h + 0.13, h + 0.49, z1 - 0.12); }
      // on top: an ewer in its basin, or photographs and a clock, or scent bottles and a jewel box, or a few books and a dish
      const zc = (z0 + z1) / 2, X = -w2 + 0.2, v = it.jug ? 0 : Math.abs(Math.round((it.s ?? 0) * 37 + (it.d ?? 0) * 53)) % 4, J = C(it.jug ?? ['#efe9dc', '#dfe6e6', '#e8dccb'][Math.abs(Math.round((it.d ?? 0) * 91)) % 3]), tn = (x, z, R, c, cap = '') => { for (let i = 0; i + 1 < R.length; i++) cyl(T, 'i_plain', x, z, R[i][0], R[i + 1][0], h + R[i][1], h + R[i + 1][1], 9, c, i === R.length - 2 ? cap : ''); };
      box(T, 'i_plain', X - 0.17, X + 0.17, h, h + 0.003, zc - 0.13, zc + 0.13, C('#efeade'), 't');
      if (v === 0) { tn(X, zc, [[0.075, 0.003], [0.15, 0.06], [0.165, 0.075]], J); cyl(T, 'i_plain', X, zc, 0.085, 0.085, h + 0.02, h + 0.021, 9, mulc(J, 0.86), 't'); tn(X, zc, [[0.05, 0.02], [0.078, 0.07], [0.07, 0.13], [0.036, 0.19], [0.034, 0.22], [0.05, 0.25]], J); cyl(T, 'i_plain', X, zc, 0.044, 0.044, h + 0.238, h + 0.24, 9, mulc(J, 0.5), 't'); cyl(T, 'i_plain', X, zc, 0.0795, 0.0755, h + 0.085, h + 0.1, 9, C('#5a7090'), '');
        for (const [ya, yb, xa, xb] of [[0.22, 0.235, 0.036, 0.09], [0.12, 0.23, 0.078, 0.092], [0.11, 0.125, 0.06, 0.09]]) box(T, 'i_plain', X + xa, X + xb, h + ya, h + yb, zc - 0.007, zc + 0.007, J, 'tbzZxX'); }
      else if (v === 1) { for (const [dx, w, q] of [[-0.09, 0.05, 0.17], [0.05, 0.04, 0.12]]) { box(T, 'i_plain', X + dx - w - 0.012, X + dx + w + 0.012, h, h + q, zc + 0.02, zc + 0.035, dx < 0 ? BRASS : mulc(D, 0.6), 'tzxX'); box(T, 'i_plain', X + dx - w, X + dx + w, h + 0.014, h + q - 0.012, zc + 0.018, zc + 0.02, C('#cbbb98'), 'z'); box(T, 'i_plain', X + dx - w * 0.5, X + dx + w * 0.5, h + 0.02, h + q * 0.62, zc + 0.0165, zc + 0.018, C('#54463a'), 'z'); }
        const cx = w2 - 0.17; box(T, 'i_plain', cx - 0.085, cx + 0.085, h, h + 0.02, zc - 0.045, zc + 0.045, mulc(OAK, 0.6), 'tzZxX'); box(T, 'i_plain', cx - 0.065, cx + 0.065, h + 0.02, h + 0.16, zc - 0.035, zc + 0.035, mulc(OAK, 0.7), 'tzZxX'); box(T, 'i_plain', cx - 0.045, cx + 0.045, h + 0.05, h + 0.14, zc - 0.037, zc - 0.035, C('#f0ead8'), 'z'); box(T, 'i_plain', cx - 0.003, cx + 0.003, h + 0.095, h + 0.13, zc - 0.039, zc - 0.037, C('#202020'), 'z'); box(T, 'i_plain', cx - 0.003, cx + 0.024, h + 0.092, h + 0.098, zc - 0.039, zc - 0.037, C('#202020'), 'z'); }
      else if (v === 2) { box(T, 'i_plain', X - 0.13, X + 0.01, h, h + 0.075, zc - 0.05, zc + 0.06, mulc(OAK, 0.55), 'tzZxX'); box(T, 'i_plain', X - 0.07, X - 0.05, h + 0.035, h + 0.055, zc - 0.053, zc - 0.05, BRASS, 'z'); for (const [dx, dz, r, q, c] of [[0.07, 0.03, 0.022, 0.07, '#a8b8a0'], [0.12, -0.02, 0.016, 0.05, '#c8a888'], [0.05, -0.05, 0.018, 0.045, '#9aa8b8']]) tn(X + dx, zc + dz, [[r, 0.003], [r, q], [0.007, q + 0.012], [0.01, q + 0.03]], C(c), 't'); }
      else { for (const [k, c] of ['#5a2a24', '#2e4258', '#b8a57c'].entries()) { const o = [0, 0.012, -0.008][k], w = 0.085 - k * 0.008; box(T, 'i_plain', X + o - w, X + o + w, h + 0.003 + k * 0.026, h + 0.028 + k * 0.026, zc - 0.06, zc + 0.06 - k * 0.006, C(c), 'tzZxX'); } tn(w2 - 0.18, zc, [[0.03, 0], [0.09, 0.035], [0.095, 0.045]], J); cyl(T, 'i_plain', w2 - 0.18, zc, 0.07, 0.07, h + 0.026, h + 0.027, 9, mulc(J, 0.8), 't'); }
      colT(T, -w2, w2, 0, h, z0, z1, 'commode');
    }
    function armoire(it, T, w2, z0, z1) {
      const D = it.col ? C(it.col) : mulc(OAK, 0.82), h = it.h ?? 2.1;
      for (const x of [-w2 + 0.06, w2 - 0.06]) cyl(T, 'i_plain', x, z0 + 0.08, 0.05, 0.04, 0, 0.1, 6, mulc(D, 0.8), 't');
      box(T, 'i_plain', -w2, w2, 0.1, h, z0 + 0.02, z1, D, 'tzxX');
      box(T, 'i_plain', -w2 - 0.04, w2 + 0.04, h, h + 0.1, z0 - 0.04, z1, mulc(D, 1.1), 'tbzxX');
      box(T, 'i_plain', -w2 - 0.02, w2 + 0.02, 0.1, 0.22, z0 - 0.02, z1, mulc(D, 0.9), 'tzxX');
      for (const sg of [-1, 1]) { const xa = sg < 0 ? -w2 + 0.05 : 0.01, xb = sg < 0 ? -0.01 : w2 - 0.05;
        box(T, 'i_plain', xa, xb, 0.27, h - 0.06, z0 + 0.008, z0 + 0.02, mulc(D, 1.06), 'z');
        for (const [ya, yb] of [[0.36, 0.98], [1.08, h - 0.16]]) box(T, 'i_plain', xa + 0.07, xb - 0.07, ya, yb, z0 - 0.002, z0 + 0.008, mulc(D, 0.94), 'ztbxX'); }
      box(T, 'i_plain', -0.025, 0.025, 1.0, 1.1, z0 - 0.004, z0 + 0.008, BRASS, 'ztb');
      colT(T, -w2, w2, 0, h + 0.1, z0, z1, 'armoire');
    }
    function partition(it, T, w2) {
      const th = (it.dp ?? 0.12) / 2, dx0 = (it.door ?? 0) - 0.46, dx1 = (it.door ?? 0) + 0.46, dh = 2.1, P2 = C(I.wallCol ?? '#ece4d2'), wn = I.wainscot ?? 0;
const PO = RAILC, pl = wn > 0 && I.dado !== 'none' && I.dado !== 'tile';      // the room's own plaster and panelling run on over it
      const seg = (xa, xb, ya, yb) => { if (xb - xa < 0.01) return; colT(T, xa, xb, ya, yb, -th, th, 'partition'); const nx = Math.max(1, Math.ceil((xb - xa) / 0.8)), yb2 = yb > yc - 0.01 ? yb + 0.03 : yb;
        for (const sg of [-1, 1]) { const N = DT(T, 0, 0, sg), z = sg * th; for (let i = 0; i < nx; i++) { const x0 = xa + (xb - xa) * i / nx, x1 = xa + (xb - xa) * (i + 1) / nx, y1 = pl && ya < wn ? wn : ya, ny = Math.max(1, Math.ceil((yb2 - y1) / 0.8));
          for (let j = 0; j < ny; j++) { const p = y1 + (yb2 - y1) * j / ny, q = y1 + (yb2 - y1) * (j + 1) / ny; quad(I.wallMat ?? 'i_wall', PT(T, x0, p, z), PT(T, x0, q, z), PT(T, x1, q, z), PT(T, x1, p, z), P2, N); }
          if (y1 > ya) for (let j = 0; j < 2; j++) { const u0 = x0 + (x1 - x0) * j / 2, u1 = x0 + (x1 - x0) * (j + 1) / 2; uvq('i_panel', PT(T, u0, 0, z), PT(T, u0, wn, z), PT(T, u1, wn, z), PT(T, u1, 0, z), [u0, 0], [u0, 1], [u1, 1], [u1, 0], PANT, N); } }
          if (I.dado === 'none' && ya < 0.01) for (let i = 0; i < nx; i++) box(T, 'i_plain', xa + (xb - xa) * i / nx, xa + (xb - xa) * (i + 1) / nx, 0, 0.1, Math.min(z, z + sg * 0.015), Math.max(z, z + sg * 0.015), mulc(P2, 0.72), sg < 0 ? 'tz' : 'tZ');
          if (pl && ya < wn) { const f = sg < 0 ? 'tbz' : 'tbZ'; box(T, RAILM, xa, xb, wn - 0.03, wn + 0.03, Math.min(z, z + sg * 0.03), Math.max(z, z + sg * 0.03), PO, f); box(T, RAILM, xa, xb, 0, 0.12, Math.min(z, z + sg * 0.02), Math.max(z, z + sg * 0.02), mulc(PO, 0.7), f); } } };
      seg(-w2, dx0, 0, yc); seg(dx1, w2, 0, yc); seg(dx0, dx1, dh, yc);
      box(T, 'i_plain', dx0, dx1, dh - 0.002, dh, -th, th, P2, 'b'); for (const x of [dx0, dx1]) box(T, 'i_plain', x - 0.001, x + 0.001, 0, dh, -th, th, P2, x === dx0 ? 'X' : 'x');
      for (const sg of [-1, 1]) {                                              // oak panelling to the wainscot height and an architrave round the doorway, both faces
        if (wn > 0 && !pl) for (const [xa, xb] of [[-w2, dx0], [dx1, w2]]) if (xb - xa > 0.01) box(T, 'i_plain', xa, xb, 0, wn, sg * th, sg * (th + 0.018), mulc(OAK, 0.85), sg < 0 ? 'zt' : 'Zt');
        const zz = sg * (th + 0.02); for (const [xa, xb, ya, yb] of [[dx0 - 0.08, dx0, 0, dh + 0.08], [dx1, dx1 + 0.08, 0, dh + 0.08], [dx0 - 0.08, dx1 + 0.08, dh, dh + 0.08]]) box(T, 'i_plain', xa, xb, ya, yb, Math.min(sg * th, zz), Math.max(sg * th, zz), mulc(OAK, 0.7), sg < 0 ? 'ztxXb' : 'ZtxXb');
      }
    }
    // ---- a blackboard on the wall: an oak frame round a dark slate, a day's lesson in chalk, the chalk tray and the duster
    function blackboard(it, T, w2) {
      const y = it.y ?? 0.85, h = it.h ?? 1.2, F2 = DT(T, 0, 0, -1), CK = C('#dcdcd2'), CK2 = C('#e8d878');
      box(T, 'i_plain', -w2 - 0.06, w2 + 0.06, y - 0.06, y + h + 0.06, -0.035, 0, mulc(OAK, 0.7), 'ztbxX');
      quad('i_plain', PT(T, -w2, y, -0.037), PT(T, -w2, y + h, -0.037), PT(T, w2, y + h, -0.037), PT(T, w2, y, -0.037), C('#1c2622'), F2);
      const L = (x0, x1, ya, th2, c) => quad('i_plain', PT(T, x0, ya, -0.039), PT(T, x0, ya + th2, -0.039), PT(T, x1, ya + th2, -0.039), PT(T, x1, ya, -0.039), c, F2);
      let x = -w2 + 0.12; for (const wl of [0.22, 0.05, 0.08, 0.2, 0.12]) { L(x, x + wl, y + h - 0.14, 0.035, CK); x += wl + 0.05; }      // the date, underlined
      L(-w2 + 0.12, x - 0.05, y + h - 0.165, 0.006, CK);
      for (let r2 = 0; r2 < 6; r2++) { let xx = -w2 + 0.16 + (r2 === 0 ? 0 : 0.06); const yy = y + h - 0.28 - r2 * 0.11, end = -w2 + (r2 === 0 ? 0.9 : 0.45 + 0.6 * hash(r2 + 40)) * 2 * w2 * 0.55;
        while (xx < end) { const wl = 0.03 + 0.12 * hash(r2 * 13 + Math.floor(xx * 37)); L(xx, Math.min(end, xx + wl), yy, r2 === 0 ? 0.03 : 0.022, r2 === 0 ? CK2 : CK); xx += wl + 0.035; } }
      for (let r2 = 0; r2 < 3; r2++) { const xr = w2 * 0.45, yy = y + h - 0.32 - r2 * 0.13;                                 // a sum on the right
        for (let k = 0; k < 3; k++) L(xr + k * 0.06, xr + k * 0.06 + 0.035, yy, 0.05, CK); }
      L(w2 * 0.4, w2 * 0.45 + 0.2, y + h - 0.66, 0.006, CK);
      for (let k = 0; k < 3; k++) L(w2 * 0.45 + k * 0.06, w2 * 0.45 + k * 0.06 + 0.035, y + h - 0.73, 0.05, CK);
      box(T, 'i_plain', -w2, w2, y - 0.08, y - 0.06, -0.1, 0, mulc(OAK, 0.75), 'tzxX');                                     // chalk tray
      for (const [xx, c] of [[-0.3, CK], [-0.22, CK], [0.1, CK2], [0.5, CK]]) box(T, 'i_plain', xx, xx + 0.07, y - 0.06, y - 0.045, -0.07, -0.055, c, 'tzxX');
      box(T, 'i_plain', 0.62, 0.76, y - 0.06, y - 0.025, -0.09, -0.04, C('#6a5a48'), 'tzZxX'); box(T, 'i_plain', 0.62, 0.76, y - 0.06, y - 0.05, -0.09, -0.04, C('#3a3a3a'), 'zxX');
    }
    // ---- rows of old double school desks: oak lids sloping to the pupil on cast-iron ends, the bench fixed behind, an
    // inkwell each; on some an exercise book, a slate, a pencil case. Local -z is the front (the blackboard).
    function schooldesks(it, T) {
      const IRON = C('#1e1f22'), WD = mulc(OAK, 0.95), rows = it.rows ?? 3, cols = it.cols ?? 3, dx = it.dx ?? 1.6, dz = it.dz ?? 1.1;
      for (let r2 = 0; r2 < rows; r2++) for (let c2 = 0; c2 < cols; c2++) {
        const D = loc(T, (c2 - (cols - 1) / 2) * dx, (r2 - (rows - 1) / 2) * dz);
        for (const x of [-0.5, 0.5]) {                                          // the iron ends: a leg front and back joined by a rail, a bench leg
          box(D, 'i_plain', x - 0.02, x + 0.02, 0, 0.7, -0.18, -0.15, IRON, 'zZxX'); box(D, 'i_plain', x - 0.02, x + 0.02, 0, 0.42, 0.42, 0.45, IRON, 'zZxX');
          box(D, 'i_plain', x - 0.02, x + 0.02, 0.06, 0.1, -0.18, 0.45, IRON, 'tzZxX'); box(D, 'i_plain', x - 0.02, x + 0.02, 0.36, 0.42, 0.06, 0.45, IRON, 'tzZxX'); }
        quad('i_plain', PT(D, -0.55, 0.74, -0.2), PT(D, -0.55, 0.69, 0.14), PT(D, 0.55, 0.69, 0.14), PT(D, 0.55, 0.74, -0.2), WD, DT(D, 0, 1, 0.15));   // the sloping lid
        box(D, 'i_plain', -0.55, 0.55, 0.735, 0.75, -0.3, -0.2, WD, 'tzZxX');                                      // the flat strip with the inkwells
        box(D, 'i_plain', -0.55, 0.55, 0.52, 0.69, -0.2, 0.13, mulc(WD, 0.7), 'zZxX'); box(D, 'i_plain', -0.55, 0.55, 0.52, 0.54, -0.2, 0.13, mulc(WD, 0.6), 'b');
        for (const x of [-0.28, 0.28]) cyl(D, 'i_plain', x, -0.25, 0.018, 0.018, 0.75, 0.758, 6, C('#2a2a3a'), 't');
        box(D, 'i_plain', -0.55, 0.55, 0.42, 0.45, 0.22, 0.46, WD, 'tbzZxX'); box(D, 'i_plain', -0.55, 0.55, 0.55, 0.75, 0.47, 0.5, WD, 'tzZxX');   // bench seat and back
        const kk = hash(r2 * 7 + c2 * 3 + 1);
        if (kk < 0.45) box(D, 'i_plain', -0.4, -0.18, 0.722, 0.73, -0.08, 0.08, C(['#2a5a9a', '#b8382e', '#3a7a3a'][r2 % 3]), 'tzxX');
        if (kk > 0.6) box(D, 'i_plain', 0.12, 0.36, 0.712, 0.72, -0.12, 0.06, C('#2a2a2e'), 'tzxX');
        colT(D, -0.58, 0.58, 0, 0.78, -0.3, 0.5, 'school desk');
        for (const x of [-0.27, 0.27]) SEAT(D, x, 0.33, 0.45, [0, -1], 'school bench');
      }
    }
    // ---- the teacher's platform (estrade) with the desk on it: drawers, the register, an inkwell, a bell; a chair
    function estrade(it, T, w2, z0, z1) {
      box(T, 'i_plain', -w2, w2, 0, 0.18, z0, z1, mulc(OAK, 0.75), 'tzZxX'); colT(T, -w2, w2, 0, 0.18, z0, z1, 'estrade');
      const D = loc(T, 0, z0 + 0.55), y = 0.18, h = 0.76, DK = mulc(OAK, 0.85);
      box(D, 'i_plain', -0.7, 0.7, y + h - 0.03, y + h, -0.35, 0.35, OAK, 'tbzZxX');
      box(D, 'i_plain', -0.68, -0.25, y, y + h - 0.03, -0.33, 0.33, DK, 'zZxX'); box(D, 'i_plain', 0.25, 0.68, y, y + h - 0.03, -0.33, 0.33, DK, 'zZxX');
      for (let k = 0; k < 3; k++) for (const xa of [-0.66, 0.27]) { const ya = y + 0.05 + k * 0.22; box(D, 'i_plain', xa, xa + 0.39, ya, ya + 0.19, -0.345, -0.33, mulc(DK, 1.12), 'z'); box(D, 'i_plain', xa + 0.17, xa + 0.22, ya + 0.08, ya + 0.11, -0.36, -0.345, BRASS, 'z'); }
      box(D, 'i_plain', -0.3, 0.1, y + h, y + h + 0.03, -0.15, 0.15, C('#3a2a6a'), 'tzZxX'); box(D, 'i_plain', -0.29, 0.09, y + h + 0.03, y + h + 0.032, -0.14, 0.14, C('#f0ead8'), 't');
      cyl(D, 'i_plain', 0.35, -0.1, 0.05, 0.05, y + h, y + h + 0.06, 8, BRASS, 't'); cyl(D, 'i_plain', 0.35, -0.1, 0.012, 0.012, y + h + 0.06, y + h + 0.11, 6, C('#2a2a2a'), 't');   // the bell
      cyl(D, 'i_plain', 0.5, 0.1, 0.025, 0.025, y + h, y + h + 0.04, 6, C('#2a2a3a'), 't');
      chair({ ...loc(D, 0, 0.62, Math.PI), y });
      colT(D, -0.7, 0.7, y, y + h, -0.35, 0.35, 'teacher desk');
    }
    // ================================================ homes: the Alsace stube
    // ---- the Kachelofen: a green faience tiled stove on a stone plinth, two tiers of tiles proud of the body, moulded
    // cornices, a brass rail round the upper tier to dry things on, and the Ofenbank (a wooden bench) round its front and side
    function kachelofen(it, T, w2, z0, z1) {
      const h = it.h ?? 1.95, G1 = C(it.col ?? ['#5f7d6c', '#7d8a72', '#8a7458', '#6c7f88'][Math.abs(Math.round((it.s ?? 0) * 31 + (it.d ?? 0) * 17)) % 4]), ST = C('#8a8478');
      box(T, 'i_plain', -w2 - 0.03, w2 + 0.03, 0, 0.2, z0 - 0.03, z1, ST, 'tzxX');                                         // plinth
      const tier = (xa, xb, za, ya, yb, n2) => {                                                                            // one tier of tiles on the front and both sides
        box(T, 'i_plain', xa, xb, ya, yb, za, z1, mulc(G1, 0.55), 'zxX');
        const nx = Math.max(2, Math.round((xb - xa) / 0.22)), ny = Math.max(2, Math.round((yb - ya) / 0.22)), nz = Math.max(2, Math.round((z1 - za) / 0.22));
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const k = 0.86 + 0.24 * hash(i * 7 + j * 13 + n2), x0 = xa + (xb - xa) * i / nx + 0.006, x1 = xa + (xb - xa) * (i + 1) / nx - 0.006, y0 = ya + (yb - ya) * j / ny + 0.006, y1 = ya + (yb - ya) * (j + 1) / ny - 0.006;
          box(T, 'i_plain', x0, x1, y0, y1, za - 0.014, za, mulc(G1, k), 'zxXtb'); box(T, 'i_plain', x0 + 0.03, x1 - 0.03, y0 + 0.03, y1 - 0.03, za - 0.02, za - 0.014, mulc(G1, k * 1.25), 'z'); }
        for (const sx of [-1, 1]) for (let i = 0; i < nz; i++) for (let j = 0; j < ny; j++) { const k = 0.86 + 0.24 * hash(i * 5 + j * 11 + n2 + sx * 3), z_0 = za + (z1 - za) * i / nz + 0.006, z_1 = za + (z1 - za) * (i + 1) / nz - 0.006, y0 = ya + (yb - ya) * j / ny + 0.006, y1 = ya + (yb - ya) * (j + 1) / ny - 0.006, xo = sx < 0 ? xa : xb;
          box(T, 'i_plain', sx < 0 ? xo - 0.014 : xo, sx < 0 ? xo : xo + 0.014, y0, y1, z_0, z_1, mulc(G1, k), sx < 0 ? 'xzZtb' : 'XzZtb'); }
      };
      tier(-w2, w2, z0, 0.2, 1.08, 1);
      box(T, 'i_plain', -w2 - 0.05, w2 + 0.05, 1.08, 1.16, z0 - 0.05, z1, mulc(G1, 0.8), 'tbzxX');                        // cornice
      tier(-w2 + 0.14, w2 - 0.14, z0 + 0.14, 1.16, h - 0.12, 2);
      box(T, 'i_plain', -w2 + 0.08, w2 - 0.08, h - 0.12, h - 0.04, z0 + 0.08, z1, mulc(G1, 0.8), 'tbzxX'); box(T, 'i_plain', -w2 + 0.14, w2 - 0.14, h - 0.04, h, z0 + 0.14, z1, mulc(G1, 0.9), 'tzxX');
      box(T, 'i_plain', -w2 + 0.3, -w2 + 0.52, 0.32, 0.5, z0 - 0.022, z0 - 0.014, C('#2a2826'), 'z');                     // the little iron door of the fire
      for (const [xa, xb, za, zb] of [[-w2 + 0.04, w2 - 0.04, z0 + 0.04, z0 + 0.06], [-w2 + 0.04, -w2 + 0.06, z0 + 0.04, z1], [w2 - 0.06, w2 - 0.04, z0 + 0.04, z1]]) box(T, 'i_plain', xa, xb, 1.62, 1.64, za, zb, BRASS, 'tbzZxX');   // brass rail
      const BN = mulc(OAK, 0.8), bh = 0.45, SB = it.front ? 0 : 0.42;                                                                                // the Ofenbank, front and the open side
      box(T, 'i_plain', -w2 - SB, w2, bh - 0.04, bh, z0 - 0.42, z0 - 0.02, BN, 'tbzZxX'); if (SB) box(T, 'i_plain', -w2 - 0.42, -w2 - 0.02, bh - 0.04, bh, z0 - 0.02, z1, BN, 'tbzZxX');
      for (const [x, z] of [[-w2 - SB + 0.04, z0 - 0.38], [w2 - 0.05, z0 - 0.38], ...(SB ? [[-w2 - 0.38, z1 - 0.06]] : [])]) box(T, 'i_plain', x, x + 0.05, 0, bh - 0.04, z, z + 0.05, mulc(BN, 0.8), 'zZxX');
      colT(T, -w2 - 0.05, w2 + 0.05, 0, h, z0 - 0.05, z1, 'kachelofen'); colT(T, -w2 - SB, w2, 0, bh, z0 - 0.42, z0 - 0.02, 'ofenbank'); if (SB) colT(T, -w2 - 0.42, -w2 - 0.02, 0, bh, z0, z1, 'ofenbank');
      SEAT(T, -0.1, z0 - 0.24, bh, [0, -1], 'stove bench', w2 - 0.2); if (SB) SEAT(T, -w2 - 0.24, (z0 + z1) / 2, bh, [-1, 0], 'stove bench', Math.max(0, (z1 - z0) / 2 - 0.25));
    }
    // ---- the Eckbank: a corner bench along two walls round the table (behind it, -z, and at its left, -x), a blue
    // Kelsch-check cloth, two chairs on the open sides; above the bench's corner the Herrgottswinkel: a corner shelf,
    // the crucifix and a sprig of dried flowers
    function eckbank(it, T, w2) {
      const td = (it.dp ?? 0.85) / 2, h = 0.76, BN = mulc(OAK, 0.75), bh = 0.46, bz = -td - 0.27, bx = -w2 - 0.27;
      box(T, 'i_plain', -w2, w2, h - 0.04, h, -td, td, OAK, 'tbzZxX');
      for (const x of [-w2 + 0.07, w2 - 0.07]) for (const z of [-td + 0.07, td - 0.07]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, h - 0.04, z - 0.03, z + 0.03, mulc(OAK, 0.7), 'zZxX');
      const n2 = 8; for (let i = 0; i < n2; i++) for (let j = 0; j < 4; j++) { const x0 = -w2 - 0.04 + (2 * w2 + 0.08) * i / n2, x1 = -w2 - 0.04 + (2 * w2 + 0.08) * (i + 1) / n2, z_0 = -td - 0.04 + (2 * td + 0.08) * j / 4, z_1 = -td - 0.04 + (2 * td + 0.08) * (j + 1) / 4;
        box(T, 'i_plain', x0, x1, h, h + 0.004, z_0, z_1, C((i + j) % 2 ? '#e8ecf2' : (i % 2 ? '#2a4a8a' : '#6a86b8')), 't'); }
      for (const [xa, xb, za, zb, nn] of [[-w2 - 0.04, w2 + 0.04, td + 0.04, td + 0.04, [0, 0, 1]], [-w2 - 0.04, w2 + 0.04, -td - 0.04, -td - 0.04, [0, 0, -1]], [w2 + 0.04, w2 + 0.04, -td - 0.04, td + 0.04, [1, 0, 0]], [-w2 - 0.04, -w2 - 0.04, -td - 0.04, td + 0.04, [-1, 0, 0]]])
        quad('i_plain', PT(T, xa, h - 0.22, za), PT(T, xa, h + 0.004, za), PT(T, xb, h + 0.004, zb), PT(T, xb, h - 0.22, zb), C('#4a6a9a'), DT(T, ...nn));
      box(T, 'i_plain', -w2 - 0.45, w2 + 0.1, bh - 0.05, bh, bz - 0.18, bz + 0.18, BN, 'tbzZxX'); box(T, 'i_plain', bx - 0.18, bx + 0.18, bh - 0.05, bh, -td - 0.45, td + 0.1, BN, 'tbzZxX');
      box(T, 'i_plain', -w2 - 0.45, w2 + 0.1, 0, bh - 0.05, bz - 0.18, bz + 0.14, mulc(BN, 0.8), 'zxX'); box(T, 'i_plain', bx - 0.18, bx + 0.14, 0, bh - 0.05, -td - 0.45, td + 0.1, mulc(BN, 0.8), 'xzZ');
      box(T, 'i_plain', -w2 - 0.45, w2 + 0.1, bh, bh + 0.5, bz - 0.2, bz - 0.15, BN, 'tzZxX'); box(T, 'i_plain', bx - 0.2, bx - 0.15, bh, bh + 0.5, -td - 0.45, td + 0.1, BN, 'txXzZ');
      for (let x = -w2 - 0.3; x < w2; x += 0.5) box(T, 'i_plain', x, x + 0.44, bh, bh + 0.05, bz - 0.15, bz + 0.15, C('#8a2a28'), 'tzZxX');          // cushions
      for (let z = -td - 0.3 + 0.5; z < td; z += 0.5) box(T, 'i_plain', bx - 0.15, bx + 0.15, bh, bh + 0.05, z, z + 0.44, C('#8a2a28'), 'tzZxX');
      for (const [x, z, a2] of [[0, td + 0.42, Math.PI], [w2 + 0.42, 0, -Math.PI / 2]]) chair(loc(T, x, z, a2));
      const cx = -w2 - 0.45, cz = -td - 0.45, cy = 1.55;                                                                   // the Herrgottswinkel
      A.tri('i_plain', PT(T, cx, cy, cz), PT(T, cx + 0.4, cy, cz), PT(T, cx, cy, cz + 0.4), mulc(OAK, 0.85), DT(T, 0, 1, 0), CH);
      box(T, 'i_plain', cx + 0.13, cx + 0.16, cy + 0.04, cy + 0.5, cz + 0.13, cz + 0.16, C('#3a2418'), 'zZxX'); box(T, 'i_plain', cx + 0.06, cx + 0.23, cy + 0.34, cy + 0.37, cz + 0.13, cz + 0.16, C('#3a2418'), 'tbzZxX');
      box(T, 'i_plain', cx + 0.135, cx + 0.155, cy + 0.2, cy + 0.33, cz + 0.155, cz + 0.17, C('#e8d8b8'), 'zZ');
      for (let k = 0; k < 5; k++) box(T, 'i_plain', cx + 0.24 + k * 0.012, cx + 0.25 + k * 0.012, cy, cy + 0.2 + k * 0.02, cz + 0.08, cz + 0.09, C(['#c8a050', '#a85a3a', '#d8c078'][k % 3]), 'zxX');
      colT(T, -w2, w2, 0, h, -td, td, 'table'); colT(T, -w2 - 0.45, w2 + 0.1, 0, bh + 0.5, bz - 0.2, bz + 0.18, 'eckbank'); colT(T, bx - 0.2, bx + 0.18, 0, bh + 0.5, -td - 0.45, td + 0.1, 'eckbank');
      SEAT(T, 0, bz, bh + 0.05, [0, 1], 'corner bench', w2 - 0.2); SEAT(T, bx, 0, bh + 0.05, [1, 0], 'corner bench', Math.max(0, td - 0.25));
    }
    // ================================================ the lock keeper
    // ---- a cast-iron wood stove on a slate hearth: legs, firebox with a glowing window, the flue to the ceiling, a kettle
    // and a coffee pot on top, a log basket beside it
    function stove(it, T, w2, z0, z1) {
      const h = it.h, IR = C('#262422'), zb = z1 - 0.62;
      box(T, 'i_plain', -w2 - 0.25, w2 + 0.25, 0, 0.03, z0, z1, C('#3a3c40'), 'tzxX');                                      // slate hearth
      for (const x of [-w2 + 0.06, w2 - 0.06]) for (const z of [zb + 0.06, zb + 0.44]) box(T, 'i_plain', x - 0.025, x + 0.025, 0.03, 0.16, z - 0.025, z + 0.025, IR, 'xXzZ');
      box(T, 'i_plain', -w2 + 0.02, w2 - 0.02, 0.16, h - 0.04, zb, zb + 0.5, IR, 'zZxX');
      box(T, 'i_plain', -w2, w2, h - 0.04, h, zb - 0.02, zb + 0.52, mulc(IR, 1.2), 'tzZxX');
      box(T, 'i_plain', -w2 + 0.1, w2 - 0.1, 0.22, h - 0.12, zb - 0.015, zb, mulc(IR, 0.9), 'z');                          // the door
      A.shade = null; box(T, 'i_plain', -w2 + 0.17, w2 - 0.17, 0.3, h - 0.22, zb - 0.017, zb - 0.015, [1.7, 0.7, 0.18], 'z'); A.shade = shade;   // fire behind the window
      box(T, 'i_plain', w2 - 0.16, w2 - 0.1, 0.45, 0.5, zb - 0.06, zb - 0.015, mulc(IR, 1.4), 'tzxX');                    // handle
      cyl(T, 'i_plain', 0, zb + 0.32, 0.075, 0.075, h, yc, 8, IR, '');                                                       // the flue
      cyl(T, 'i_plain', 0, zb + 0.32, 0.11, 0.11, yc - 0.03, yc, 8, mulc(IR, 1.2), 'b');
      cyl(T, 'i_plain', -0.13, zb + 0.15, 0.1, 0.08, h, h + 0.13, 8, C('#c8c0b0'), ''); cyl(T, 'i_plain', -0.13, zb + 0.15, 0.08, 0.025, h + 0.13, h + 0.17, 8, C('#c8c0b0'), 't');   // kettle
      box(T, 'i_plain', -0.155, -0.105, h + 0.17, h + 0.25, zb + 0.14, zb + 0.16, C('#2a2a2a'), 'zZxX');
      cyl(T, 'i_plain', 0.16, zb + 0.15, 0.055, 0.06, h, h + 0.17, 8, C('#3a5a8a'), 't');                                  // coffee pot (enamel)
      const lx = (it.log ?? 1) * (w2 + 0.45); if (it.log !== 0) box(T, 'i_plain', lx - 0.22, lx + 0.22, 0, 0.32, zb, zb + 0.4, C('#8a6a3a'), 'zZxX');          // log basket
      if (it.log !== 0) for (let k = 0; k < 5; k++) box({ ...loc(T, lx - 0.12 + (k % 3) * 0.12, zb + 0.2, (rnd() - 0.5) * 0.2), a: T.a + Math.PI / 2 + (rnd() - 0.5) * 0.2 }, 'i_plain', -0.2, 0.2, 0.26 + Math.floor(k / 3) * 0.08, 0.34 + Math.floor(k / 3) * 0.08, -0.04, 0.04, C('#6a4a30'), 'tzZxX');
      colT(T, -w2, w2, 0, h, zb - 0.02, zb + 0.52, 'stove'); if (it.log !== 0) colT(T, lx - 0.22, lx + 0.22, 0, 0.35, zb, zb + 0.4, 'log basket');
    }
    // ---- the keeper's bureau: an oak desk with drawers, the passage ledger open, a telephone, the VHF radio and its
    // handset, a lamp, a mug of pencils; a chair pulled up
    function bureau(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.85), zt = z1 - 0.7;
      box(T, 'i_plain', -w2, w2, h - 0.03, h, zt, z1, OAK, 'tbzxX');
      for (const xa of [-w2, w2 - 0.42]) { box(T, 'i_plain', xa, xa + 0.42, 0, h - 0.03, zt + 0.02, z1, D, 'zxX');
        for (let k = 0; k < 3; k++) { const ya = 0.05 + k * 0.23; box(T, 'i_plain', xa + 0.02, xa + 0.4, ya, ya + 0.2, zt + 0.005, zt + 0.02, mulc(D, 1.1), 'ztb'); box(T, 'i_plain', xa + 0.17, xa + 0.25, ya + 0.12, ya + 0.14, zt - 0.01, zt + 0.005, BRASS, 'tz'); } }
      box(T, 'i_plain', -0.36, 0.36, h, h + 0.012, zt + 0.12, zt + 0.42, C('#f0e8d6'), 't');                                   // the ledger, open
      box(T, 'i_plain', -0.37, 0.37, h, h + 0.008, zt + 0.11, zt + 0.43, C('#5a2a22'), 'zZxX');
      for (let k = 0; k < 7; k++) box(T, 'i_plain', -0.33, -0.03, h + 0.012, h + 0.013, zt + 0.15 + k * 0.035, zt + 0.155 + k * 0.035, C('#6a6a7a'), 't');
      box(T, 'i_plain', 0.42, 0.62, h, h + 0.07, zt + 0.35, zt + 0.55, C('#e8e0c8'), 'tzxX'); box(T, 'i_plain', 0.42, 0.62, h + 0.07, h + 0.1, zt + 0.37, zt + 0.42, C('#e8e0c8'), 'tzZxX');   // telephone
      if (!it.noRadio) { box(T, 'i_plain', -w2 + 0.12, -w2 + 0.42, h, h + 0.1, z1 - 0.3, z1 - 0.06, C('#2a2c2e'), 'tzxX');      // VHF radio
        A.shade = null; box(T, 'i_plain', -w2 + 0.16, -w2 + 0.28, h + 0.04, h + 0.07, z1 - 0.305, z1 - 0.3, [0.4, 1.3, 0.5], 'z'); A.shade = shade;
        box(T, 'i_plain', -w2 + 0.44, -w2 + 0.5, h, h + 0.11, z1 - 0.22, z1 - 0.17, C('#1a1a1a'), 'tzxX'); }                       // its handset
      bankers(T, w2 - 0.2, z1 - 0.15, h);
      cyl(T, 'i_plain', 0.25, z1 - 0.12, 0.04, 0.04, h, h + 0.1, 8, C('#b8683e'), 't'); for (let k = 0; k < 3; k++) box(T, 'i_plain', 0.23 + k * 0.015, 0.24 + k * 0.015, h + 0.1, h + 0.2, z1 - 0.13, z1 - 0.12, C('#d8b030'), 'zZxX');
      chair(loc(T, 0.05, zt - 0.2, 0));
      colT(T, -w2, w2, 0, h, zt, z1, 'bureau');
    }
    // ---- a peg rail by the door: yellow oilskins and a sou'wester, a coil of rope, the lock windlass, a boathook,
    // rubber boots below, a lifebuoy on the wall
    function pegs(it, T, w2, z0, z1) {
      const y = it.h, D = mulc(OAK, 0.8);
      box(T, 'i_plain', -w2, w2, y - 0.08, y, z1 - 0.03, z1, D, 'ztbxX');
      for (let k = 0; k < 5; k++) { const x = -w2 + 0.15 + k * (2 * w2 - 0.3) / 4; box(T, 'i_plain', x - 0.012, x + 0.012, y - 0.06, y - 0.04, z1 - 0.1, z1 - 0.03, D, 'tbzxX'); }
      const YEL = C('#e8b82a');
      box(T, 'i_plain', -w2 + 0.02, -w2 + 0.42, y - 1.0, y - 0.06, z1 - 0.14, z1 - 0.03, YEL, 'zxXb');                          // oilskin coat
      box(T, 'i_plain', -w2 + 0.02, -w2 + 0.42, y - 0.62, y - 0.58, z1 - 0.145, z1 - 0.14, mulc(YEL, 0.8), 'z');
      cyl(T, 'i_plain', -w2 + 0.6, z1 - 0.12, 0.17, 0.1, y - 0.2, y - 0.1, 8, YEL, 't');                                          // sou'wester
      for (let k = 0; k < 4; k++) cyl(T, 'i_plain', -0.05, z1 - 0.1, 0.17 - k * 0.012, 0.17 - k * 0.012, y - 0.55 + k * 0.03, y - 0.52 + k * 0.03, 10, C('#c8b07a'), '');   // rope coil
      box(T, 'i_plain', 0.28, 0.3, y - 0.75, y - 0.05, z1 - 0.07, z1 - 0.05, C('#2a2a2a'), 'zxX'); box(T, 'i_plain', 0.28, 0.45, y - 0.77, y - 0.73, z1 - 0.07, z1 - 0.05, C('#2a2a2a'), 'ztbxX');   // windlass
      quad('i_plain', PT(T, w2 - 0.12, 0, z1 - 0.12), PT(T, w2 - 0.05, y + 0.6, z1 - 0.04), PT(T, w2 - 0.02, y + 0.6, z1 - 0.04), PT(T, w2 - 0.09, 0, z1 - 0.12), mulc(OAK, 0.95), DT(T, 0, 0, -1));   // boathook
      for (const x of [-w2 + 0.15, -w2 + 0.32, 0.2, 0.37]) { box(T, 'i_plain', x - 0.06, x + 0.06, 0, 0.36, z1 - 0.2, z1 - 0.08, C('#2e3a2e'), 'tzxX'); box(T, 'i_plain', x - 0.06, x + 0.06, 0, 0.08, z1 - 0.28, z1 - 0.2, C('#2e3a2e'), 'tzxX'); }
      const R = { ...loc(T, 0.05, z1 - 0.02) };                                                                                        // lifebuoy, red and white
      for (let k = 0; k < 12; k++) { const t0 = k / 12 * Math.PI * 2, t1 = (k + 1) / 12 * Math.PI * 2, r0 = 0.15, r1 = 0.28, yy = y + 0.45, P2 = (r, t) => PT(R, Math.cos(t) * r, yy + Math.sin(t) * r, -0.05);
        quad('i_plain', P2(r0, t0), P2(r1, t0), P2(r1, t1), P2(r0, t1), C(Math.floor(k / 3) % 2 ? '#f2eee6' : '#c8302a'), DT(T, 0, 0, -1)); }
      colT(T, -w2, w2, 0, 1.0, z1 - 0.28, z1, 'peg rail');
    }
    // ================================================ the wine cellar
    // ---- wooden bottle racks to the vault's springing: uprights, a cell grid, a bottle's punt (green, brown, white) in
    // most cells, the odd cell empty; labels chalked on slates along the top
    function winerack(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.75), cell = 0.115, nx = Math.floor(it.w / cell), ny = Math.floor((h - 0.1) / cell), x0 = -nx * cell / 2;
      const GL = ['#1e3a1e', '#2a4a22', '#3a2a14', '#1e3a1e', '#d8d0a8', '#2a2018'].map(C);
      box(T, 'i_plain', -w2, w2, 0, h, z1 - 0.01, z1, mulc(D, 0.4), 'z');
      for (let i = 0; i <= nx; i += 4) box(T, 'i_plain', x0 + i * cell - 0.02, x0 + i * cell + 0.02, 0, h + 0.04, z0, z1, D, 'zxXt');
      for (let j = 0; j <= ny; j++) box(T, 'i_plain', -w2, w2, 0.08 + j * cell - 0.008, 0.08 + j * cell + 0.008, z0 + 0.01, z1, D, j === ny ? 'tz' : 'z');
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        if (rnd() < 0.12) continue;
        const cx = x0 + (i + 0.5) * cell, cy = 0.08 + (j + 0.5) * cell, r = 0.037, c = GL[Math.floor(rnd() * GL.length)], z = z0 + 0.015;
        for (let k = 0; k < 6; k++) { const t0 = k / 6 * Math.PI * 2, t1 = (k + 1) / 6 * Math.PI * 2;
          A.tri('i_plain', PT(T, cx, cy, z + 0.008), PT(T, cx + Math.cos(t0) * r, cy + Math.sin(t0) * r, z), PT(T, cx + Math.cos(t1) * r, cy + Math.sin(t1) * r, z), c, DT(T, 0, 0, -1), CH); }
      }
      for (let x = -w2 + 0.5; x < w2 - 0.3; x += 1.2) box(T, 'i_plain', x - 0.12, x + 0.12, h + 0.06, h + 0.16, z0 + 0.06, z0 + 0.07, C('#2e3134'), 'z');   // slates
      colT(T, -w2, w2, 0, h, z0, z1, 'wine rack');
    }
    // ---- a cask lying on its side along local x: staves bulging to the middle, iron hoops, heads with a chalk mark
    function cask(T, x, y, z, r, len) {
      const n = 10, rs = [[-0.5, 0.86], [-0.25, 0.97], [0, 1], [0.25, 0.97], [0.5, 0.86]], ST = C('#8a5e34'), IRN = C('#2e2a26');
      const P2 = (u, t, k) => PT(T, x + u * len, y + Math.cos(t) * r * k, z + Math.sin(t) * r * k);
      for (let i = 0; i + 1 < rs.length; i++) for (let q = 0; q < n; q++) { const t0 = q / n * Math.PI * 2, t1 = (q + 1) / n * Math.PI * 2, tm = (t0 + t1) / 2;
        quad('i_plain', P2(rs[i][0], t0, rs[i][1]), P2(rs[i + 1][0], t0, rs[i + 1][1]), P2(rs[i + 1][0], t1, rs[i + 1][1]), P2(rs[i][0], t1, rs[i][1]), q % 2 ? ST : mulc(ST, 0.9), DT(T, 0, Math.cos(tm), Math.sin(tm))); }
      for (const [u, k] of [[-0.42, 0.9], [-0.3, 0.955], [0.3, 0.955], [0.42, 0.9]]) for (let q = 0; q < n; q++) { const t0 = q / n * Math.PI * 2, t1 = (q + 1) / n * Math.PI * 2, tm = (t0 + t1) / 2;
        quad('i_plain', P2(u - 0.02, t0, k + 0.012), P2(u + 0.02, t0, k + 0.012), P2(u + 0.02, t1, k + 0.012), P2(u - 0.02, t1, k + 0.012), IRN, DT(T, 0, Math.cos(tm), Math.sin(tm))); }
      for (const sg of [-1, 1]) for (let q = 0; q < n; q++) { const t0 = q / n * Math.PI * 2, t1 = (q + 1) / n * Math.PI * 2, u = sg * 0.48;
        A.tri('i_plain', PT(T, x + u * len, y, z), P2(u, t0, 0.84), P2(u, t1, 0.84), mulc(ST, 0.8), DT(T, sg, 0, 0), CH); }
      box(T, 'i_plain', x - 0.5 * len - 0.002, x - 0.48 * len, y + 0.05, y + 0.12, z - 0.12, z + 0.12, C('#e8e4d8'), 'x');    // a chalked vintage on the head
    }
    // ---- casks on chocks along the back wall, in two tiers
    function casks(it, T, w2, z0, z1) {
      const r = 0.36, len = 0.85, CH2 = mulc(OAK, 0.6);
      box(T, 'i_plain', -w2, w2, 0, 0.12, z0 + 0.1, z0 + 0.22, CH2, 'tzZxX'); box(T, 'i_plain', -w2, w2, 0, 0.12, z1 - 0.22, z1 - 0.1, CH2, 'tzZxX');   // the gantry beams
      const lane = (x, y) => cask({ ...loc(T, x, 0), a: T.a + Math.PI / 2 }, 0, y, 0, r, len);
      const n = Math.max(1, Math.floor(it.w / (2 * r + 0.06)));
      for (let i = 0; i < n; i++) lane(-w2 + r + 0.03 + i * (2 * r + 0.06), 0.12 + r);
      for (let i = 0; i + 1 < n; i++) lane(-w2 + 2 * r + 0.06 + i * (2 * r + 0.06), 0.12 + r + 2 * r * 0.87);
      colT(T, -w2, w2, 0, it.h, z0, z1, 'casks');
    }
    // ---- a cask on end as a tasting table: a bottle, two glasses of white, a candle in a saucer, a plate of bretzels;
    // two stools beside it
    function casktable(it, T) {
      const r = 0.3, h = it.h, ST = C('#8a5e34');
      for (const [ya, yb, ra, rb] of [[0, h * 0.5, r * 0.86, r], [h * 0.5, h, r, r * 0.86]]) cyl(T, 'i_plain', 0, 0, ra, rb, ya, yb, 10, ST, '');
      cyl(T, 'i_plain', 0, 0, r * 0.86, r * 0.86, h, h + 0.005, 10, mulc(ST, 0.85), 't');
      for (const y of [0.1, 0.3, h - 0.3, h - 0.1]) cyl(T, 'i_plain', 0, 0, r * (y < h / 2 ? 0.86 + 0.14 * y / (h / 2) : 0.86 + 0.14 * (h - y) / (h / 2)) + 0.01, r * (y < h / 2 ? 0.86 + 0.14 * y / (h / 2) : 0.86 + 0.14 * (h - y) / (h / 2)) + 0.01, y - 0.02, y + 0.02, 10, C('#2e2a26'), '');
      const y = h + 0.005;
      cyl(T, 'i_plain', -0.08, 0.05, 0.036, 0.036, y, y + 0.22, 8, C('#2a4a22'), ''); cyl(T, 'i_plain', -0.08, 0.05, 0.036, 0.013, y + 0.22, y + 0.33, 8, C('#2a4a22'), 't');   // a flute of riesling
      box(T, 'i_plain', -0.115, -0.045, y + 0.08, y + 0.16, 0.012, 0.014, C('#e8dcb0'), 'z');
      for (const [x, z] of [[0.1, -0.05], [0.13, 0.1]]) { cyl(T, 'i_plain', x, z, 0.03, 0.03, y, y + 0.004, 8, C('#d8e0e0'), 't'); cyl(T, 'i_plain', x, z, 0.004, 0.004, y, y + 0.08, 4, C('#d8e0e0'), '');
        cyl(T, 'i_plain', x, z, 0.022, 0.035, y + 0.08, y + 0.15, 8, C('#e8d890'), 't'); }
      cyl(T, 'i_plain', 0.02, -0.15, 0.05, 0.05, y, y + 0.01, 8, C('#e8e4d8'), 't'); cyl(T, 'i_plain', 0.02, -0.15, 0.012, 0.012, y + 0.01, y + 0.1, 6, C('#f2eee0'), 't');
      A.shade = null; cyl(T, 'i_plain', 0.02, -0.15, 0.008, 0.0, y + 0.1, y + 0.14, 4, [1.8, 1.2, 0.4], ''); A.shade = shade;
      for (const sg of [-1, 1]) { const S2 = loc(T, sg * 0.62, 0.05);
        cyl({ ...S2, a: 0 }, 'i_plain', 0, 0, 0.17, 0.17, 0.62, 0.66, 8, mulc(OAK, 0.9), 'tb');
        for (let k = 0; k < 3; k++) { const t = k / 3 * Math.PI * 2; box({ ...loc(S2, Math.cos(t) * 0.12, Math.sin(t) * 0.12, -t), a: S2.a - t }, 'i_plain', -0.015, 0.015, 0, 0.62, -0.015, 0.015, mulc(OAK, 0.7), 'xXzZ'); }
        colT(S2, -0.17, 0.17, 0, 0.66, -0.17, 0.17, 'stool'); SEAT(S2, 0, 0, 0.66, [-sg, 0], 'stool'); }
      colT(T, -r, r, 0, h, -r, r, 'cask table');
    }
    // ================================================ the rowing-boat hire
    // ---- a clinker rowboat upturned on two trestles: lofted sections from a pointed bow to a transom, white topsides,
    // a red-brown bottom (on top now), lapped plank lines, an oak gunwale and keel; the inside (seen from below) bare wood
    function hull(it, T, w2, z0, z1) {
      const L = it.dp, B = it.w, D = 0.5, y0 = it.h - D, ns = 10, nj = 7, WHT = C('#e8e4da'), RED = C('#8a3a2a'), IN = mulc(OAK, 0.7);
      for (const z of [-L * 0.28, L * 0.28]) {                                                              // trestles: a beam on splayed legs
        box(T, 'i_plain', -w2 - 0.1, w2 + 0.1, y0 - 0.1, y0, z - 0.05, z + 0.05, mulc(OAK, 0.8), 'tbzZxX');
        for (const sg of [-1, 1]) quad('i_plain', PT(T, sg * (w2 - 0.05), y0 - 0.1, z), PT(T, sg * (w2 + 0.12), 0, z), PT(T, sg * (w2 + 0.05), 0, z), PT(T, sg * (w2 - 0.12), y0 - 0.1, z), mulc(OAK, 0.75), DT(T, 0, 0, 1));
        colT(T, -w2 - 0.12, w2 + 0.12, 0, y0, z - 0.06, z + 0.06, 'trestle'); }
      const half = t => B / 2 * (t < 0 ? Math.pow(1 - Math.pow(-t, 1.7), 0.75) : 0.72 + 0.28 * Math.pow(1 - t * t, 0.5));   // t -1 bow .. 1 transom
      const P2 = (t, j, inside = 0) => { const ph = j / (nj - 1) * Math.PI / 2, b = half(t) - inside, dd = D * (t < -0.9 ? 1 - (-t - 0.9) * 2 : 1) - inside;
        return [Math.cos(ph) ** 0.7 * b, y0 + Math.sin(ph) * dd, t * L / 2]; };
      for (let i = 0; i < ns; i++) for (let j = 0; j < nj - 1; j++) for (const sg of [-1, 1]) {
        const ta = -1 + 2 * i / ns, tb = -1 + 2 * (i + 1) / ns, ph = (j + 0.5) / (nj - 1) * Math.PI / 2, col = j >= 3 ? RED : (j % 2 ? WHT : mulc(WHT, 0.9));
        const q = (t, jj, ins) => { const [x, y, z] = P2(t, jj, ins); return PT(T, sg * x, y, z); };
        quad('i_plain', q(ta, j, 0), q(tb, j, 0), q(tb, j + 1, 0), q(ta, j + 1, 0), col, DT(T, sg * Math.cos(ph), Math.sin(ph), 0));
        quad('i_plain', q(ta, j, 0.015), q(tb, j, 0.015), q(tb, j + 1, 0.015), q(ta, j + 1, 0.015), IN, DT(T, -sg * Math.cos(ph), -Math.sin(ph), 0));
      }
      for (const sg of [-1, 1]) for (let i = 0; i < ns; i++) { const ta = -1 + 2 * i / ns, tb = -1 + 2 * (i + 1) / ns, [xa, , za] = P2(ta, 0), [xb, , zb] = P2(tb, 0);   // gunwale
        quad('i_plain', PT(T, sg * xa, y0 - 0.04, za), PT(T, sg * xb, y0 - 0.04, zb), PT(T, sg * xb, y0 + 0.02, zb), PT(T, sg * xa, y0 + 0.02, za), mulc(OAK, 0.9), DT(T, sg, 0, 0)); }
      const tr = P2(1, 0), ttop = P2(1, nj - 1);                                                                          // the transom, varnished
      quad('i_plain', PT(T, -tr[0], y0, L / 2), PT(T, tr[0], y0, L / 2), PT(T, 0.02, ttop[1], L / 2), PT(T, -0.02, ttop[1], L / 2), OAK, DT(T, 0, 0, 1));
      box(T, 'i_plain', -0.03, 0.03, y0 + D - 0.01, y0 + D + 0.05, -L / 2 + 0.25, L / 2, mulc(OAK, 0.6), 'tzZxX');                  // keel
      cyl(T, 'i_plain', w2 + 0.35, -0.6, 0.08, 0.08, 0, 0.18, 8, C('#4a5a3a'), 't');                                              // a tin of varnish and a brush
      box(T, 'i_plain', w2 + 0.3, w2 + 0.42, 0.18, 0.2, -0.62, -0.58, C('#c8a060'), 'tzZxX');
      colT(T, -w2, w2, y0 - 0.1, it.h, -L / 2, L / 2, 'rowboat');
    }
    // ---- oars and paddles racked flat on iron brackets out of the wall, blades painted with the hire's colours
    function oars(it, T, w2, z0, z1) {
      const IRN = C('#2e2a26'), BLU = C('#2e5a8a');
      for (const x of [-w2 + 0.3, 0, w2 - 0.3]) for (const y of [0.55, 0.9, 1.25]) box(T, 'i_plain', x - 0.02, x + 0.02, y - 0.02, y, z0, z1, IRN, 'tbzxX');
      for (const y of [0.55, 0.9, 1.25]) for (let k = 0; k < 3; k++) { const z = z0 + 0.06 + k * 0.1, xo = (k % 2 ? 0.2 : -0.15) + (y - 0.9) * 0.3;
        box(T, 'i_plain', -w2 + xo, w2 - 0.55 + xo, y, y + 0.035, z - 0.018, z + 0.018, mulc(OAK, 1.05), 'tzxX');                     // loom
        box(T, 'i_plain', w2 - 0.55 + xo, w2 + xo - 0.02, y + 0.012, y + 0.024, z - 0.07, z + 0.07, k % 2 ? BLU : C('#e8e4da'), 'tzxX'); }   // blade
      colT(T, -w2, w2, 0.4, it.h, z0, z1, 'oar rack');
    }
    // ---- life jackets: orange vests on a hook rail, a shelf of folded ones, white fenders hanging, a coil of rope, a lifebuoy
    function jackets(it, T, w2, z0, z1) {
      const OR = C('#e86a1e'), D = mulc(OAK, 0.8), y = it.h;
      box(T, 'i_plain', -w2, w2, y - 0.06, y, z1 - 0.03, z1, D, 'ztbxX');
      for (let k = 0; k < 6; k++) { const x = -w2 + 0.22 + k * 0.3;
        box(T, 'i_plain', x - 0.012, x + 0.012, y - 0.05, y - 0.03, z1 - 0.1, z1 - 0.03, D, 'tbzxX');
        box(T, 'i_plain', x - 0.17, x + 0.17, y - 0.62, y - 0.12, z1 - 0.13, z1 - 0.04, k % 3 ? OR : C('#d84a1a'), 'zxXb');
        box(T, 'i_plain', x - 0.1, x + 0.1, y - 0.16, y - 0.08, z1 - 0.14, z1 - 0.05, OR, 'ztxX');
        box(T, 'i_plain', x - 0.17, x + 0.17, y - 0.4, y - 0.37, z1 - 0.135, z1 - 0.13, C('#2a2a2a'), 'z');
        box(T, 'i_plain', x - 0.17, x + 0.17, y - 0.5, y - 0.48, z1 - 0.135, z1 - 0.13, C('#d8d8d0'), 'z'); }
      box(T, 'i_plain', -w2, w2, 0.45, 0.48, z0, z1, D, 'tbzxX');
      for (let k = 0; k < 4; k++) box(T, 'i_plain', -w2 + 0.1 + k * 0.4, -w2 + 0.45 + k * 0.4, 0.48, 0.48 + 0.07 * (1 + k % 2), z0 + 0.05, z1 - 0.05, OR, 'tzxX');
      for (const x of [-w2 + 0.3, w2 - 0.3]) { cyl(T, 'i_plain', x, z0 + 0.12, 0.09, 0.09, 0.0, 0.42, 8, C('#eeece6'), 'tb'); }       // fenders on the floor
      for (let k = 0; k < 4; k++) cyl(T, 'i_plain', 0.1, z0 + 0.2, 0.2 - k * 0.012, 0.2 - k * 0.012, k * 0.03, k * 0.03 + 0.03, 10, C('#c8b07a'), k === 3 ? 't' : '');
      colT(T, -w2, w2, 0, y, z0, z1, 'life jackets');
    }
    // ================================================ the municipal workshop
    // ---- a lantern head (the town's four-sided lamps, as on the standards outside): cast-iron frame, glass sides, cap, finial
    function lantern(T, x, z, y, k = 1, open = false) {
      const IR = C('#2a2d2e'), w = 0.17 * k, h = 0.42 * k, P2 = (xx, yy, zz) => PT(T, x + xx, y + yy, z + zz);
      box({ ...loc(T, x, z) }, 'i_plain', -w * 0.55, w * 0.55, y, y + 0.05 * k, -w * 0.55, w * 0.55, IR, 'tzZxX');
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box({ ...loc(T, x + a * w, z + b * w) }, 'i_plain', -0.012, 0.012, y + 0.05 * k, y + h, -0.012, 0.012, IR, 'xXzZ');
      for (let f = 0; f < 4; f++) { if (open && f === 0) continue; const T2 = { ...loc(T, x, z, f * Math.PI / 2), a: T.a + f * Math.PI / 2 };
        box(T2, 'i_plain', -w + 0.012, w - 0.012, y + 0.07 * k, y + h - 0.02, -w - 0.002, -w, C('#c8d4d0'), 'zZ'); }
      for (let f = 0; f < 4; f++) { const t0 = f / 4 * Math.PI * 2 + Math.PI / 4, t1 = (f + 1) / 4 * Math.PI * 2 + Math.PI / 4, R = w * 1.55;
        A.tri('i_plain', P2(0, h + 0.16 * k, 0), P2(Math.cos(t0) * R, h, Math.sin(t0) * R), P2(Math.cos(t1) * R, h, Math.sin(t1) * R), IR, UP, CH); }
      cyl(T, 'i_plain', x, z, 0.018, 0.005, y + h + 0.16 * k, y + h + 0.26 * k, 4, IR, 't');
      cyl(T, 'i_plain', x, z, 0.025, 0.03, y + 0.06 * k, y + 0.16 * k, 6, C('#e8e0c8'), 't');                            // the lamp inside
    }
    // ---- the long workbench: a thick beech top on a framed base with a shelf, a vise, a pegboard of outlined tools
    // above, a lantern head opened on the bench, a toolbox, a drill, a can of oil
    function workbench(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.75), BCH = C('#c8a878'), IR = C('#3a3d40');
      box(T, 'i_plain', -w2, w2, h - 0.06, h, z0, z1, BCH, 'tbzxX');
      for (const x of [-w2 + 0.06, 0, w2 - 0.06]) for (const z of [z0 + 0.06, z1 - 0.06]) box(T, 'i_plain', x - 0.04, x + 0.04, 0, h - 0.06, z - 0.04, z + 0.04, D, 'xXzZ');
      box(T, 'i_plain', -w2 + 0.06, w2 - 0.06, 0.18, 0.21, z0 + 0.06, z1 - 0.06, D, 'tzZxX');
      for (let k = 0; k < 4; k++) box(T, 'i_plain', -w2 + 0.15 + k * 0.42, -w2 + 0.5 + k * 0.42, 0.21, 0.4, z0 + 0.12, z1 - 0.12, C(['#a83a2a', '#3a5a8a', '#c8a830', '#5a6a4a'][k]), 'tzxX');   // bins and boxes underneath
      const vx = -w2 + 0.25; box(T, 'i_plain', vx - 0.1, vx + 0.1, h, h + 0.12, z0 - 0.08, z0 + 0.12, IR, 'tzZxX'); box(T, 'i_plain', vx - 0.1, vx + 0.1, h + 0.02, h + 0.12, z0 - 0.16, z0 - 0.1, IR, 'tzZxX');   // vise
      box(T, 'i_plain', vx - 0.004, vx + 0.004, h + 0.06, h + 0.075, z0 - 0.3, z0 - 0.1, C('#b8b8b0'), 'tzZxX');
      const py0 = h + 0.25, py1 = py0 + 1.0;                                                                         // pegboard and its tools
      box(T, 'i_plain', -w2 + 0.1, w2 - 0.1, py0, py1, z1 - 0.03, z1 - 0.01, C('#c8b88e'), 'zxXt');
      const tools = [[-1.2, 0.08, 0.45, '#5a5a5a'], [-0.95, 0.05, 0.32, '#a83a2a'], [-0.7, 0.06, 0.28, '#3a3a3a'], [-0.45, 0.12, 0.08, '#c8a830'], [-0.2, 0.05, 0.36, '#5a5a5a'], [0.05, 0.05, 0.22, '#3a5a8a'], [0.3, 0.14, 0.14, '#8a8a8a'], [0.6, 0.04, 0.5, '#7a5a3a'], [0.85, 0.06, 0.3, '#a83a2a'], [1.1, 0.07, 0.34, '#5a5a5a']];
      for (const [x, tw, th, c] of tools) { const yy = py0 + 0.55 - th / 2;
        box(T, 'i_plain', x - tw / 2 - 0.015, x + tw / 2 + 0.015, yy - 0.015, yy + th + 0.015, z1 - 0.032, z1 - 0.03, C('#2a2a2a'), 'z');   // painted outline
        box(T, 'i_plain', x - tw / 2, x + tw / 2, yy, yy + th, z1 - 0.06, z1 - 0.032, C(c), 'zxXt'); }
      if (it.lantern) lantern(T, 0.25, -0.05, h, 1, true);   // the lamplighter's bench: an opened lantern head
      else { box(T, 'i_plain', 0.1, 0.4, h, h + 0.1, -0.1, 0.1, C('#2a4a6a'), 'tzZxX'); box(T, 'i_plain', 0.12, 0.38, h + 0.1, h + 0.12, -0.08, 0.08, C('#1a1a1a'), 't'); }   // a toolbox
      box(T, 'i_plain', 0.75, 1.2, h, h + 0.18, -0.15, 0.1, C('#a8302a'), 'tzZxX'); box(T, 'i_plain', 0.75, 1.2, h + 0.18, h + 0.2, -0.13, 0.08, C('#8a2822'), 'tzZxX');   // toolbox
      box(T, 'i_plain', 0.75, 0.81, h + 0.2, h + 0.26, -0.03, -0.01, C('#2a2a2a'), 'tzZxX'); box(T, 'i_plain', 1.14, 1.2, h + 0.2, h + 0.26, -0.03, -0.01, C('#2a2a2a'), 'tzZxX');
      cyl(T, 'i_plain', -0.35, 0.1, 0.05, 0.05, h, h + 0.14, 8, C('#c8a830'), 't'); cyl(T, 'i_plain', -0.35, 0.1, 0.008, 0.004, h + 0.14, h + 0.24, 4, C('#c8a830'), 't');   // oil can
      colT(T, -w2, w2, 0, h, z0, z1, 'workbench');
    }
    // ---- steel racking: four shelves of boxes of bulbs, spare lantern glass in a crate, mantles, tins of green lamp paint
    function racking(it, T, w2, z0, z1) {
      const h = it.h, ST = C('#4a5a6a'), ys = [0.12, 0.62, 1.12, 1.62, h];
      for (const x of [-w2, -w2 / 3, w2 / 3, w2]) for (const z of [z0, z1]) box(T, 'i_plain', x - 0.02, x + 0.02, 0, h, z - 0.02, z + 0.02, ST, 'xXzZ');
      for (const y of ys) box(T, 'i_plain', -w2, w2, y - 0.025, y, z0, z1, ST, 'tbz');
      for (let i = 0; i < 4; i++) { const y = ys[i];
        for (let x = -w2 + 0.08; x < w2 - 0.2;) { const bw = 0.16 + rnd() * 0.2, bh = 0.12 + rnd() * 0.22, kind = rnd();
          if (kind < 0.35) box(T, 'i_plain', x, x + bw, y, y + bh, z0 + 0.05, z1 - 0.04, C(rnd() < 0.5 ? '#b8935e' : '#c8a878'), 'tzxX');       // boxes of bulbs
          else if (kind < 0.6) { for (let k = 0; k < 2; k++) cyl(T, 'i_plain', x + 0.07 + k * 0.1, (z0 + z1) / 2, 0.05, 0.05, y, y + 0.12, 8, C('#3a6a4a'), 't'); }   // paint tins
          else if (kind < 0.8) box(T, 'i_plain', x, x + bw, y, y + bh * 0.6, z0 + 0.04, z1 - 0.04, C('#c8d4d0'), 'tzxX');                            // stacked glass panes
          x += bw + 0.04; } }
      colT(T, -w2, w2, 0, h, z0, z1, 'racking');
    }
    // ---- the lamplighter's long ladder hung flat on wall brackets; a coil of cable and a bucket below
    function ladder(it, T, w2, z0, z1) {
      const IR = C('#2e2a26'), y = it.h, LW = mulc(OAK, 1.05);
      for (const x of [-w2 + 0.4, w2 - 0.4]) box(T, 'i_plain', x - 0.025, x + 0.025, y - 0.05, y, z0, z1, IR, 'tbzxX');
      for (const yy of [y, y + 0.42]) box(T, 'i_plain', -w2, w2, yy, yy + 0.06, z1 - 0.2, z1 - 0.12, LW, 'tbzxX');     // stiles (the ladder lies flat, rungs up)
      for (let x = -w2 + 0.15; x < w2; x += 0.3) box(T, 'i_plain', x - 0.016, x + 0.016, y + 0.06, y + 0.42, z1 - 0.17, z1 - 0.15, LW, 'zxX');
      cyl(T, 'i_plain', -w2 + 0.8, z0 + 0.12, 0.13, 0.12, 0, 0.3, 8, C('#8a8a86'), 't');                                 // bucket
      for (let k = 0; k < 5; k++) cyl(T, 'i_plain', w2 - 1.0, z0 + 0.1, 0.22 - k * 0.012, 0.22 - k * 0.012, 0.02 + k * 0.025, 0.045 + k * 0.025, 10, C('#2a2a2a'), k === 4 ? 't' : '');   // cable drum
      colT(T, -w2, w2, y - 0.05, y + 0.5, z0, z1, 'ladder');
    }
    // ---- the municipal handcart: a wooden box on two spoked wheels, shafts forward, a lantern and a coil of rope in it
    function cart(it, T, w2, z0, z1) {
      const GR = C('#3a5a42'), IR = C('#2a2a2a'), yb = 0.42, bx = w2 - 0.08, bz0 = z0 + 0.55, bz1 = z1 - 0.05;
      box(T, 'i_plain', -bx, bx, yb, yb + 0.04, bz0, bz1, GR, 'tbzZxX');
      for (const [xa, xb, za, zb] of [[-bx, -bx + 0.03, bz0, bz1], [bx - 0.03, bx, bz0, bz1], [-bx, bx, bz0, bz0 + 0.03], [-bx, bx, bz1 - 0.03, bz1]]) box(T, 'i_plain', xa, xb, yb + 0.04, yb + 0.36, za, zb, GR, 'tzZxX');
      box(T, 'i_plain', -bx + 0.1, -bx + 0.5, yb + 0.3, yb + 0.34, bz1 - 0.035, bz1 - 0.03, C('#e8e0c8'), 'Z');        // the town's name board
      for (const sg of [-1, 1]) { const x = sg * (w2 - 0.03), zc = (bz0 + bz1) / 2 + 0.15, R = 0.38;
        const rim = (t, r) => [R + Math.sin(t) * r, zc + Math.cos(t) * r];
        for (let k = 0; k < 16; k++) { const t0 = k / 16 * Math.PI * 2, t1 = (k + 1) / 16 * Math.PI * 2, [ya, za] = rim(t0, R), [yb, zb] = rim(t1, R), [yc2, zc2] = rim(t1, R - 0.05), [yd, zd] = rim(t0, R - 0.05);
          for (const xx of [x - 0.03, x + 0.03]) quad('i_plain', PT(T, xx, ya, za), PT(T, xx, yb, zb), PT(T, xx, yc2, zc2), PT(T, xx, yd, zd), C('#5a4430'), DT(T, xx > x ? 1 : -1, 0, 0));   // felloe, both faces
          quad('i_plain', PT(T, x - 0.03, ya, za), PT(T, x + 0.03, ya, za), PT(T, x + 0.03, yb, zb), PT(T, x - 0.03, yb, zb), IR, DT(T, 0, Math.sin((t0 + t1) / 2), Math.cos((t0 + t1) / 2)));   // iron tyre
          if (k % 2 === 0) for (const xx of [x - 0.012, x + 0.012]) quad('i_plain', PT(T, xx, R - 0.02, zc), PT(T, xx, ya - Math.sin(t0) * 0.05 - 0.01, za - Math.cos(t0) * 0.05), PT(T, xx, ya - Math.sin(t0) * 0.05 + 0.01, za - Math.cos(t0) * 0.05), PT(T, xx, R + 0.02, zc), C('#7a5a3a'), DT(T, xx > x ? 1 : -1, 0, 0)); }
        cyl({ ...loc(T, x, zc) }, 'i_plain', 0, 0, 0.06, 0.06, R - 0.06, R + 0.06, 8, IR, 'tb');
        quad('i_plain', PT(T, sg * bx * 0.8, yb + 0.05, bz0), PT(T, sg * bx * 0.6, 0.85, z0), PT(T, sg * bx * 0.6 + 0.04, 0.85, z0), PT(T, sg * bx * 0.8 + 0.04, yb + 0.05, bz0), mulc(OAK, 0.9), DT(T, 0, 0.5, -1)); }   // shafts
      box(T, 'i_plain', -bx * 0.6, bx * 0.6 + 0.04, 0.83, 0.87, z0, z0 + 0.04, mulc(OAK, 0.9), 'tbzZ');
      lantern(T, -0.15, (bz0 + bz1) / 2, yb + 0.04, 1.0);
      for (let k = 0; k < 3; k++) cyl(T, 'i_plain', 0.22, (bz0 + bz1) / 2 + 0.2, 0.16 - k * 0.012, 0.16 - k * 0.012, yb + 0.04 + k * 0.03, yb + 0.07 + k * 0.03, 10, C('#c8b07a'), k === 2 ? 't' : '');
      colT(T, -w2, w2, 0, 0.85, z0 + 0.4, z1, 'handcart');
    }
    // ---- lantern heads waiting their turn on a low pallet
    function lanterns(it, T, w2, z0, z1) {
      box(T, 'i_plain', -w2, w2, 0, 0.12, z0, z1, mulc(OAK, 0.85), 'tzZxX');
      for (let k = 0; k < 3; k++) lantern(T, -w2 + 0.3 + k * 0.5, 0, 0.12, 0.9);
      colT(T, -w2, w2, 0, 0.75, z0, z1, 'lantern heads');
    }
    // ================================================ the lounges
    // ---- bar stools in a row: black base, brass post and foot ring, a round buttoned leather seat (0.76 m)
    function stools(it, T, w2) {
      const n = Math.max(1, Math.round(it.w / 0.62)), L = C(it.col ?? '#6a2a24');
      for (let i = 0; i < n; i++) { const x = -w2 + (i + 0.5) * it.w / n;
        cyl(T, 'i_plain', x, 0, 0.19, 0.17, 0, 0.03, 10, C('#1e1c1a'), 't');
        cyl(T, 'i_plain', x, 0, 0.024, 0.024, 0.03, 0.7, 6, BRASS, '');
        for (let k = 0; k < 8; k++) { const t = k / 8 * Math.PI * 2; box({ ...loc(T, x + Math.cos(t) * 0.16, Math.sin(t) * 0.16, -t), a: T.a - t }, 'i_plain', -0.012, 0.012, 0.28, 0.3, -0.065, 0.065, BRASS, 'tzZxX'); }
        cyl(T, 'i_plain', x, 0, 0.17, 0.19, 0.69, 0.73, 10, mulc(L, 0.75), ''); cyl(T, 'i_plain', x, 0, 0.19, 0.17, 0.73, 0.76, 10, L, 't'); }
      colT(T, -w2, w2, 0, 0.76, -0.19, 0.19, 'bar stools');
      for (let i = 0; i < n; i++) SEAT(T, -w2 + (i + 0.5) * it.w / n, 0, 0.76, [0, 1], 'bar stool');
    }
    // ---- a gueridon: a round marble top on a brass column and tripod foot, two drinks and a candle in a glass
    function gueridon(it, T, w2) {
      const h = it.h, M2 = C(it.top ?? '#ece8e0');
      cyl(T, 'i_plain', 0, 0, w2, w2, h - 0.025, h, 14, M2, 't'); cyl(T, 'i_plain', 0, 0, w2 - 0.01, w2, h - 0.04, h - 0.025, 14, BRASS, '');
      cyl(T, 'i_plain', 0, 0, 0.025, 0.03, 0.06, h - 0.04, 6, BRASS, '');
      for (let k = 0; k < 3; k++) { const t = k / 3 * Math.PI * 2; box({ ...loc(T, Math.cos(t) * 0.12, Math.sin(t) * 0.12, -t), a: T.a - t }, 'i_plain', -0.13, 0.13, 0, 0.04, -0.018, 0.018, BRASS, 'tzZxX'); }
      for (const [x, z, c] of [[-0.12, 0.08, '#c8a040'], [0.1, -0.1, '#6a1020']]) { cyl(T, 'i_plain', x, z, 0.028, 0.028, h, h + 0.004, 6, C('#d8e4e4'), 't');
        cyl(T, 'i_plain', x, z, 0.004, 0.004, h + 0.004, h + 0.07, 4, C('#d8e4e4'), ''); cyl(T, 'i_plain', x, z, 0.018, 0.032, h + 0.07, h + 0.13, 6, C(c), 't'); }
      cyl(T, 'i_plain', 0.02, 0.1, 0.03, 0.03, h, h + 0.07, 6, C('#c8d0d0'), '');
      A.shade = null; cyl(T, 'i_plain', 0.02, 0.1, 0.018, 0.0, h + 0.03, h + 0.07, 5, [1.9, 1.2, 0.45], ''); A.shade = shade;       // the flame
      colT(T, -w2, w2, 0, h, -w2, w2, 'gueridon');
    }
    // ---- leather Chesterfield (n seats) or club chair: rolled arms as high as the deep-buttoned back, turned feet
    function chester(it, T, w2, z0, z1) {
      const L = C(it.col ?? '#5a2418'), D = mulc(L, 0.72), B = mulc(L, 0.42), h = it.h, n = it.n ?? 3, aw = 0.19, sh = 0.43, bt = 0.2, zb = z1 - bt;
      for (const x of [-w2 + 0.07, w2 - 0.07]) for (const z of [z0 + 0.07, z1 - 0.07]) cyl(T, 'i_plain', x, z, 0.032, 0.022, 0, 0.1, 6, C('#2a1a12'), '');
      box(T, 'i_plain', -w2, w2, 0.1, 0.3, z0, z1, D, 'tzZxX');
      const roll = (xa, xb, za, zb2, along) => { const r = (along ? zb2 - za : xb - xa) / 2 + 0.02, yc2 = h - 0.07;
        for (let k = 0; k < 6; k++) { const t0 = k / 6 * Math.PI, t1 = (k + 1) / 6 * Math.PI, P = (t, e) => along ? PT(T, e, yc2 + Math.sin(t) * 0.08, (za + zb2) / 2 - Math.cos(t) * r) : PT(T, (xa + xb) / 2 - Math.cos(t) * r, yc2 + Math.sin(t) * 0.08, e);
          const tm = (t0 + t1) / 2, nr = along ? DT(T, 0, Math.sin(tm), -Math.cos(tm)) : DT(T, -Math.cos(tm), Math.sin(tm), 0);
          if (along) quad('i_plain', P(t0, xa), P(t1, xa), P(t1, xb), P(t0, xb), L, nr); else quad('i_plain', P(t0, za), P(t1, za), P(t1, zb2), P(t0, zb2), L, nr); } };
      for (const sg of [-1, 1]) { const xa = sg < 0 ? -w2 : w2 - aw;
        box(T, 'i_plain', xa, xa + aw, 0.1, h - 0.07, z0, z1, L, 'zZxX'); roll(xa, xa + aw, z0, z1, false);
        for (let y = 0.2; y < h - 0.15; y += 0.12) for (let z = z0 + 0.1; z < z1 - 0.05; z += 0.13) box(T, 'i_plain', sg < 0 ? xa - 0.004 : xa + aw, sg < 0 ? xa : xa + aw + 0.004, y, y + 0.02, z, z + 0.02, B, sg < 0 ? 'x' : 'X'); }
      box(T, 'i_plain', -w2 + aw, w2 - aw, 0.3, h - 0.07, zb, z1, L, 'zZ'); roll(-w2 + aw, w2 - aw, zb, z1, true);
      let row = 0; for (let y = sh + 0.08; y < h - 0.12; y += 0.09, row++) for (let x = -w2 + aw + 0.07 + (row % 2) * 0.06; x < w2 - aw - 0.05; x += 0.12) box(T, 'i_plain', x, x + 0.02, y, y + 0.02, zb - 0.004, zb, B, 'z');
      const iw = 2 * (w2 - aw) / n;
      for (let i = 0; i < n; i++) { const xa = -w2 + aw + i * iw + 0.005, xb = xa + iw - 0.01; box(T, 'i_plain', xa, xb, 0.3, sh, z0 + 0.02, zb, L, 'tzxX'); box(T, 'i_plain', xa, xb, 0.3, sh - 0.015, z0 + 0.005, z0 + 0.02, D, 'z'); }
      colT(T, -w2, w2, 0, h, z0, z1, n > 1 ? 'chesterfield' : 'club chair');
      for (let i = 0; i < n; i++) SEAT(T, -w2 + aw + (i + 0.5) * iw, (z0 + zb) / 2 + 0.04, sh, [0, -1], n > 1 ? 'sofa' : 'armchair');
    }
    // ---- a rattan tub chair: a woven skirt, a linen cushion, a back that wraps round and drops to the arms
    // at home not every easy chair is the same rattan tub: a ladder-back with a rush seat, a padded chair with bare wooden arms
    function easychair(it, T, w2, v) {
      const h = it.h, D = mulc(OAK, [0.62, 0.9, 1.1][Math.abs(Math.round((it.d ?? 0) * 29)) % 3]), r = 0.02, X = 0.255, zf = -0.23, zb = 0.2, ST = v === 1 ? C('#c2a468') : C(it.cushion && it.cushion !== '#e8dcc4' ? it.cushion : ['#6a7a6a', '#8a4a3a', '#5a6a80', '#a08a5a'][Math.abs(Math.round((it.s ?? 0) * 17)) % 4]);
      for (const x of [-X, X]) { box(T, 'i_oak', x - r, x + r, 0, 0.66, zf - r, zf + r, D, 'xXzZ'); box(T, 'i_oak', x - r, x + r, 0, 0.44, zb - r, zb + r, D, 'xXzZ'); box(T, 'i_oak', x - 0.028, x + 0.028, 0.66, 0.69, zf - 0.04, zb + 0.04, mulc(D, 1.08), 'tbzZxX');
        quad('i_oak', PT(T, x - r, 0.44, zb - r), PT(T, x - r, h, zb + 0.07 - r), PT(T, x + r, h, zb + 0.07 - r), PT(T, x + r, 0.44, zb - r), D, DT(T, 0, 0, -1)); quad('i_oak', PT(T, x - r, 0.44, zb + r), PT(T, x - r, h, zb + 0.07 + r), PT(T, x + r, h, zb + 0.07 + r), PT(T, x + r, 0.44, zb + r), D, DT(T, 0, 0, 1));
        for (const s of [-1, 1]) quad('i_oak', PT(T, x + s * r, 0.44, zb - r), PT(T, x + s * r, h, zb + 0.07 - r), PT(T, x + s * r, h, zb + 0.07 + r), PT(T, x + s * r, 0.44, zb + r), D, DT(T, s, 0, 0)); box(T, 'i_oak', x - 0.012, x + 0.012, 0.16, 0.185, zf, zb, D, 'tbxX'); }
      for (const [y, z] of [[0.2, zf], [0.26, zb]]) box(T, 'i_oak', -X, X, y, y + 0.025, z - 0.012, z + 0.012, D, 'tbzZ');
      box(T, 'i_oak', -X, X, 0.37, 0.42, zf - 0.015, zb + 0.015, D, 'bzZxX'); box(T, 'i_plain', -X + 0.01, X - 0.01, 0.42, v === 1 ? 0.445 : 0.48, zf - 0.02, zb - 0.02, ST, 'tzxXZ');
      const at = y => zb + 0.07 * (y - 0.44) / (h - 0.44);
      if (v === 1) for (const y of [0.56, 0.68, 0.8, h - 0.09]) if (y < h - 0.06) box(T, 'i_oak', -X + r, X - r, y, y + 0.065, at(y) - 0.008, at(y) + 0.008, mulc(D, 1.06), 'tbzZ');
      if (v === 2) { for (let k = 0; k < 2; k++) { const ya = 0.52 + (h - 0.56) * k / 2, yb = 0.52 + (h - 0.56) * (k + 1) / 2; box(T, 'i_plain', -X + 0.03, X - 0.03, ya, yb, at(ya) - 0.045 + k * 0.012, at(ya) + 0.03 + k * 0.012, k ? mulc(ST, 1.04) : ST, 'tbzZxX'); } box(T, 'i_oak', -X, X, h - 0.035, h + 0.01, at(h) - 0.03, at(h) + 0.03, mulc(D, 1.05), 'tbzZxX'); }
    }
    function cane(it, T, w2) {
      const v = I.type === 'home' || I.room ? Math.abs(Math.round((it.s ?? 0) * 41 + (it.d ?? 0) * 67)) % 3 : 0;
      if (v) easychair(it, T, w2, v); else {
      // rattan: four canes for legs, a woven seat ring, an open back of rods under a rolled rim that runs down into the arms
      const R = w2 - 0.02, h = it.h, K1 = C(it.col ?? '#b8a07a'), R1 = K1.map(v => v * 0.92), R2 = mulc(K1, 0.72), CU = C(it.cushion ?? '#d8cfba'), a0 = 0.62 * Math.PI, n = 12;
      const top = t => 0.63 + (h - 0.63) * (0.5 + 0.5 * Math.cos(t / a0 * Math.PI)), P = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r];
      for (const t of [0.8, -0.8, 2.35, -2.35]) bar(T, P(t, R * 0.92, 0), P(t, R * 0.86, 0.4), 0.017, R2);
      for (let k = 0; k < 4; k++) { const t = [0.8, 2.35, 3.93, 5.48]; bar(T, P(t[k], R * 0.9, 0.14), P(t[(k + 1) % 4], R * 0.9, 0.14), 0.009, R1); }
      cyl(T, 'i_plain', 0, 0, R * 0.9, R * 0.96, 0.33, 0.41, 12, R1, ''); cyl(T, 'i_plain', 0, 0, R * 0.95, R * 0.95, 0.35, 0.385, 12, R2, ''); cyl(T, 'i_plain', 0, 0, R * 0.86, R * 0.88, 0.41, 0.46, 12, CU, ''); cyl(T, 'i_plain', 0, 0, R * 0.88, R * 0.66, 0.46, 0.49, 12, mulc(CU, 1.05), 't');
      for (let k = 0; k <= 2 * n; k++) { const t = -a0 + a0 * k / n; bar(T, P(t, R * 0.95, 0.38), P(t, R, top(t)), k % 6 ? 0.0065 : 0.012, k % 2 ? R1 : R2); }
      for (let k = 0; k < n; k++) { const t0 = -a0 + 2 * a0 * k / n, t1 = -a0 + 2 * a0 * (k + 1) / n; bar(T, P(t0, R, top(t0)), P(t1, R, top(t1)), 0.02, R1); bar(T, P(t0, R * 0.975, 0.41 + (top(t0) - 0.41) * 0.55), P(t1, R * 0.975, 0.41 + (top(t1) - 0.41) * 0.55), 0.009, R2); } }
      colT(T, -w2, w2, 0, it.h, -w2, w2, 'cane chair');
      SEAT(T, 0, 0, 0.47, [0, -1], v ? 'armchair' : 'cane chair');
    }
    // ---- a winstub table: oak, a red and white checked cloth that hangs over the edge, benches both sides, a pichet and glasses
    function wtable(it, T, w2) {
      const h = it.h, td = 0.4, D = mulc(OAK, 0.75), nx = Math.max(4, Math.round(it.w / 0.14)), nz = 6, RED = C(it.cloth?.[0] ?? '#a8222a'), WH2 = C(it.cloth?.[1] ?? '#efe8dc');
      for (const x of [-w2 + 0.1, w2 - 0.1]) for (const z of [-td + 0.08, td - 0.08]) box(T, 'i_plain', x - 0.035, x + 0.035, 0, h - 0.04, z - 0.035, z + 0.035, D, 'xXzZ');
      box(T, 'i_plain', -w2, w2, h - 0.04, h, -td, td, OAK, 'bxXzZ');
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const xa = -w2 - 0.06 + (2 * w2 + 0.12) * i / nx, xb = -w2 - 0.06 + (2 * w2 + 0.12) * (i + 1) / nx, za = -td - 0.06 + (2 * td + 0.12) * j / nz, zb = -td - 0.06 + (2 * td + 0.12) * (j + 1) / nz;
        box(T, 'i_plain', xa, xb, h, h + 0.003, za, zb, (i + j) % 2 ? RED : WH2, 't'); }
      for (const sg of [-1, 1]) for (let i = 0; i < nx; i++) { const xa = -w2 - 0.06 + (2 * w2 + 0.12) * i / nx, xb = xa + (2 * w2 + 0.12) / nx, z = sg * (td + 0.06);
        quad('i_plain', PT(T, xa, h - 0.18, z), PT(T, xa, h + 0.003, z), PT(T, xb, h + 0.003, z), PT(T, xb, h - 0.18, z), i % 2 ? RED : WH2, DT(T, 0, 0, sg)); }
      for (const sg of [-1, 1]) { const z = sg * (td + 0.34);
        box(T, 'i_plain', -w2, w2, 0.42, 0.46, z - 0.14, z + 0.14, OAK, 'tbzZxX');
        for (const x of [-w2 + 0.08, w2 - 0.08]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, 0.42, z - 0.1, z + 0.1, D, 'xXzZ'); }
      cyl(T, 'i_plain', 0, 0, 0.06, 0.05, h, h + 0.16, 8, C('#8a96a8'), ''); cyl(T, 'i_plain', 0, 0, 0.05, 0.04, h + 0.16, h + 0.2, 8, C('#5a6a88'), 't');   // a stoneware pichet
      for (const [x, z] of [[-0.35, -0.18], [0.3, -0.2], [-0.25, 0.2], [0.4, 0.18]]) { if (Math.abs(x) > w2 - 0.08) continue;
        cyl(T, 'i_plain', x, z, 0.028, 0.028, h, h + 0.004, 6, C('#3a6a32'), 't'); cyl(T, 'i_plain', x, z, 0.006, 0.006, h + 0.004, h + 0.08, 4, C('#3a6a32'), '');   // green-stemmed Alsace glasses
        cyl(T, 'i_plain', x, z, 0.022, 0.036, h + 0.08, h + 0.14, 6, C('#e8dc88'), 't'); }
      colT(T, -w2, w2, 0, h, -td, td, 'winstub table');
      for (const sg of [-1, 1]) colT(T, -w2, w2, 0, 0.46, sg * (td + 0.34) - 0.14, sg * (td + 0.34) + 0.14, 'bench');
      for (const sg of [-1, 1]) SEAT(T, 0, sg * (td + 0.34), 0.46, [0, -sg], 'bench', w2 - 0.25);
    }
    // ---- a baby grand piano: black lacquer case, lid up on its stick, gilt plate inside, keyboard, three legs, lyre, a bench
    function piano(it, T) {
      const K = C('#121214'), K2 = C('#24242a'), oz = 0.2, out = [[-0.74, -0.62], [0.74, -0.62], [0.74, -0.1], [0.62, 0.32], [0.38, 0.72], [0.02, 0.98], [-0.34, 1.04], [-0.74, 1.04]].map(([x, z]) => [x, z + oz]);
      const ya = 0.62, yb = 0.97, cx = 0, cz = 0.25 + oz, pts = (y, k = 1) => out.map(([x, z]) => PT(T, cx + (x - cx) * k, y, cz + (z - cz) * k));
      const lo = pts(ya), hi = pts(yb), nO = out.length;
      for (let i = 0; i < nO; i++) { const j = (i + 1) % nO, ex = out[j][0] - out[i][0], ez = out[j][1] - out[i][1], l = Math.hypot(ex, ez); quad('i_plain', lo[i], hi[i], hi[j], lo[j], K, DT(T, ez / l, 0, -ex / l)); }
      const c0 = PT(T, cx, ya, cz), c1 = PT(T, cx, yb - 0.08, cz), pl = pts(yb - 0.08, 0.95);
      for (let i = 0; i < nO; i++) { const j = (i + 1) % nO; A.tri('i_plain', c0, lo[j], lo[i], K, DOWN, CH); A.tri('i_plain', c1, pl[i], pl[j], C('#a8843a'), UP, CH); }   // gilt iron plate and strings
      for (let i = 0; i < nO; i++) { const j = (i + 1) % nO; quad('i_plain', pl[i], hi[i], hi[j], pl[j], K2, UP); }                                            // the rim's top edge
      const ang = 0.7, hx = -0.74, lid = out.map(([x, z]) => { const r = x - hx; return PT(T, hx + r * Math.cos(ang), yb + 0.01 + r * Math.sin(ang), z); });   // lid hinged on the bass side
      const lc = PT(T, hx + 0.5 * Math.cos(ang), yb + 0.01 + 0.5 * Math.sin(ang), cz), ln = DT(T, -Math.sin(ang), Math.cos(ang), 0);
      for (let i = 0; i < nO; i++) { const j = (i + 1) % nO; A.tri('i_plain', lc, lid[i], lid[j], K, ln, CH); A.tri('i_plain', lc, lid[j], lid[i], K2, [-ln[0], -ln[1], -ln[2]], CH); }
      box(T, 'i_plain', 0.42, 0.44, yb, yb + 0.01 + 1.16 * Math.sin(ang) - 0.02, 0.35 + oz, 0.37 + oz, K, 'xXzZ');                                           // the lid stick
      const kz0 = -0.92 + oz, kz1 = -0.62 + oz;
      box(T, 'i_plain', -0.74, 0.74, 0.6, 0.7, kz0 - 0.02, kz1, K, 'tbzxX');                                                                                   // key bed and cheeks
      for (const x of [-0.74, 0.66]) box(T, 'i_plain', x, x + 0.08, 0.7, 0.8, kz0 - 0.02, kz1, K, 'tzxX');
      box(T, 'i_plain', -0.66, 0.66, 0.7, 0.725, kz0, kz1 - 0.12, C('#ece6d4'), 'tz');                                                                        // white keys
      for (let i = 0; i < 52; i++) { const x = -0.66 + 1.32 * i / 52; box(T, 'i_plain', x - 0.001, x + 0.001, 0.725, 0.726, kz0, kz1 - 0.12, C('#7a766c'), 't'); }
      for (let i = 0; i < 51; i++) { const m = (i + 5) % 7; if (m === 2 || m === 6) continue; const x = -0.66 + 1.32 * (i + 1) / 52; box(T, 'i_plain', x - 0.008, x + 0.008, 0.725, 0.745, kz0 + 0.1, kz1 - 0.12, C('#101012'), 'tzxX'); }
      box(T, 'i_plain', -0.66, 0.66, 0.73, 0.83, kz1 - 0.12, kz1, K, 'tz');                                                                                   // fallboard
      quad('i_plain', PT(T, -0.4, 0.84, kz1 - 0.06), PT(T, -0.4, 1.1, kz1 - 0.02), PT(T, 0.4, 1.1, kz1 - 0.02), PT(T, 0.4, 0.84, kz1 - 0.06), K, DT(T, 0, 0.2, -1));   // music desk
      quad('i_plain', PT(T, -0.25, 0.86, kz1 - 0.065), PT(T, -0.25, 1.06, kz1 - 0.03), PT(T, 0.25, 1.06, kz1 - 0.03), PT(T, 0.25, 0.86, kz1 - 0.065), C('#ece4cc'), DT(T, 0, 0.2, -1));   // a score
      for (const [x, z] of [[-0.66, -0.55 + oz], [0.66, -0.55 + oz], [-0.2, 0.95 + oz]]) cyl(T, 'i_plain', x, z, 0.055, 0.04, 0.02, ya, 8, K, '');
      box(T, 'i_plain', -0.1, 0.1, 0.05, ya, -0.45 + oz, -0.43 + oz, K, 'zZxX'); for (const x of [-0.06, 0, 0.06]) box(T, 'i_plain', x - 0.012, x + 0.012, 0.05, 0.07, -0.52 + oz, -0.45 + oz, BRASS, 'tzxX');   // lyre and pedals
      const bz = -1.25 + oz;
      box(T, 'i_plain', -0.38, 0.38, 0.47, 0.5, bz - 0.18, bz + 0.18, K, 'tbzZxX'); box(T, 'i_plain', -0.37, 0.37, 0.5, 0.53, bz - 0.17, bz + 0.17, C('#2a2a2e'), 'tzZxX');
      for (const x of [-0.33, 0.33]) for (const z of [bz - 0.13, bz + 0.13]) box(T, 'i_plain', x - 0.02, x + 0.02, 0, 0.47, z - 0.02, z + 0.02, K, 'xXzZ');
      colT(T, -0.74, 0.74, 0, yb, kz0 - 0.02, 1.04 + oz, 'piano'); colT(T, -0.38, 0.38, 0, 0.53, bz - 0.18, bz + 0.18, 'piano bench');
      SEAT(T, 0, bz, 0.53, [0, 1], 'piano bench');
    }
    // ---- a French carom billiard table: green cloth, cushioned mahogany rails with diamond sights, six turned legs,
    // three balls (white, yellow, red); its long green lamp hangs over it, glowing underneath
    function billiard(it, T, w2, z0, z1) {
      const h = it.h, M2 = C('#4a2216'), CL = C('#1f6a3a'), pw = 1.42, ph = 0.71, rw = (2 * w2 - 2.84) / 2;
      box(T, 'i_plain', -w2, w2, h - 0.2, h - 0.06, z0, z1, M2, 'bzZxX');                                                                                      // the apron
      for (const x of [-w2 + 0.15, 0, w2 - 0.15]) for (const z of [z0 + 0.15, z1 - 0.15]) { cyl(T, 'i_plain', x, z, 0.07, 0.05, 0.08, h - 0.2, 8, M2, ''); cyl(T, 'i_plain', x, z, 0.08, 0.08, 0, 0.08, 8, mulc(M2, 0.8), 't'); }
      box(T, 'i_plain', -w2 + rw, w2 - rw, h - 0.06, h - 0.02, -ph, ph, CL, 't');                                                                             // the cloth
      for (const [xa, xb, za, zb] of [[-w2, w2, z0, -ph], [-w2, w2, ph, z1], [-w2, -w2 + rw, -ph, ph], [w2 - rw, w2, -ph, ph]]) box(T, 'i_plain', xa, xb, h - 0.06, h + 0.02, za, zb, M2, 'tzZxX');
      for (const [xa, xb, za, zb] of [[-w2 + rw, w2 - rw, -ph, -ph + 0.04], [-w2 + rw, w2 - rw, ph - 0.04, ph], [-w2 + rw, -w2 + rw + 0.04, -ph, ph], [w2 - rw - 0.04, w2 - rw, -ph, ph]]) box(T, 'i_plain', xa, xb, h - 0.02, h + 0.015, za, zb, mulc(CL, 0.8), 'tzZxX');   // cushions
      for (let k = 1; k < 8; k++) { const x = -w2 + rw + 2.84 * k / 8; for (const z of [z0 + rw / 2, z1 - rw / 2]) box(T, 'i_plain', x - 0.01, x + 0.01, h + 0.02, h + 0.022, z - 0.01, z + 0.01, C('#e8e0c8'), 't'); }   // diamonds
      for (const [x, z, c] of [[-0.6, 0.1, '#f2eee4'], [0.5, -0.25, '#e8c832'], [0.9, 0.3, '#b82a22']]) { cyl(T, 'i_plain', x, z, 0.03, 0.03, h - 0.02, h + 0.01, 6, C(c), ''); cyl(T, 'i_plain', x, z, 0.03, 0.0, h + 0.01, h + 0.04, 6, C(c), ''); }
      box({ ...loc(T, -0.2, 0.25, 0.35), a: T.a + 0.35 }, 'i_plain', -0.75, 0.75, h + 0.02, h + 0.035, -0.009, 0.009, C('#c8a46a'), 'tzZ');            // a cue left on the cloth
      const ly = 2.15; box(T, 'i_plain', -1.1, 1.1, ly, ly + 0.16, -0.22, 0.22, C('#1e4a2e'), 'tzZxX');                                                       // the long lamp
      for (const x of [-0.9, 0.9]) box(T, 'i_plain', x - 0.004, x + 0.004, ly + 0.16, 3.0, -0.004, 0.004, [0.05, 0.05, 0.05], 'xXzZ');
      A.shade = null; box(T, 'i_plain', -1.06, 1.06, ly - 0.001, ly, -0.19, 0.19, [1.7, 1.55, 1.2], 'b'); A.shade = shade;
      colT(T, -w2, w2, 0, h + 0.02, z0, z1, 'billiard table');
    }
    // ---- the cue rack on the wall: a mahogany board, cues standing in it, a bead scoreboard over it
    function cues(it, T, w2) {
      const y = it.y, M2 = C('#4a2216');
      box(T, 'i_plain', -w2, w2, y, y + 0.12, -0.06, 0, M2, 'tzxXb'); box(T, 'i_plain', -w2, w2, y + 1.3, y + 1.4, -0.08, 0, M2, 'tzxXb');
      for (let k = 0; k < 7; k++) { const x = -w2 + 0.15 + k * (2 * w2 - 0.3) / 6; cyl(T, 'i_plain', x, -0.04, 0.011, 0.006, 0.02, y + 1.42, 5, C(k % 2 ? '#c8a46a' : '#a8844a'), 't'); cyl(T, 'i_plain', x, -0.04, 0.013, 0.013, 0.02, 0.4, 5, C('#2a1a12'), ''); }
      for (let r2 = 0; r2 < 2; r2++) { const yy = y + 1.55 + r2 * 0.12; box(T, 'i_plain', -w2, w2, yy - 0.004, yy + 0.004, -0.02, 0, C('#8a7a5a'), 'z'); for (let k = 0; k < 9; k++) box(T, 'i_plain', -w2 + 0.1 + k * 0.05 + (k > 4 ? 0.5 : 0), -w2 + 0.13 + k * 0.05 + (k > 4 ? 0.5 : 0), yy - 0.015, yy + 0.015, -0.04, -0.01, C(r2 ? '#b82a22' : '#f2eee4'), 'zxX'); }
    }
    // ================================================ more shops: bookshop, antiques, tabac-presse, chocolatier, barber, gallery
    // ---- a bookshop display table: oak top on legs, piles of new books lying flat (each its own size and turn), a few propped up
    function booktable(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.7);
      box(T, 'i_plain', -w2, w2, h - 0.04, h, z0, z1, mulc(OAK, 0.9), 'tbzZxX');
      box(T, 'i_plain', -w2 + 0.06, w2 - 0.06, h - 0.13, h - 0.04, z0 + 0.06, z1 - 0.06, D, 'zZxX');
      for (const x of [-w2 + 0.07, w2 - 0.07]) for (const z of [z0 + 0.07, z1 - 0.07]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, h - 0.13, z - 0.03, z + 0.03, D, 'zZxX');
      const cols = Math.max(1, Math.floor((it.w - 0.1) / 0.3)), rows = Math.max(1, Math.floor((it.dp - 0.1) / 0.28));
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const cx = -w2 + 0.05 + (i + 0.5) * (it.w - 0.1) / cols, cz = z0 + 0.05 + (j + 0.5) * (it.dp - 0.1) / rows;
        if (j === 0 && i % 2 && rnd() < 0.7) {                              // a book propped up on its stand, cover out
          const c = BOOK[Math.floor(rnd() * BOOK.length)], a = PT(T, cx - 0.08, h, cz - 0.04), b = PT(T, cx - 0.08, h + 0.22, cz + 0.03), c2 = PT(T, cx + 0.08, h + 0.22, cz + 0.03), d2 = PT(T, cx + 0.08, h, cz - 0.04);
          quad('i_plain', a, b, c2, d2, c, DT(T, 0, 0.3, -1)); quad('i_plain', d2, c2, b, a, mulc(c, 0.6), DT(T, 0, -0.3, 1));
          quad('i_plain', PT(T, cx - 0.06, h + 0.13, cz - 0.019), PT(T, cx - 0.06, h + 0.19, cz + 0.0), PT(T, cx + 0.06, h + 0.19, cz + 0.0), PT(T, cx + 0.06, h + 0.13, cz - 0.019), C('#f2ead6'), DT(T, 0, 0.3, -1));
          continue; }
        let y = h; const n = 2 + Math.floor(rnd() * 4), bw = 0.12 + rnd() * 0.03, bd = 0.09 + rnd() * 0.03, col = BOOK[Math.floor(rnd() * BOOK.length)];
        for (let k = 0; k < n; k++) { const hh = 0.022 + rnd() * 0.012, a2 = (rnd() - 0.5) * 0.12, P2 = { ...loc(T, cx, cz, a2), a: T.a + a2 };
          box(P2, 'i_plain', -bw, bw, y, y + hh, -bd, bd, k === n - 1 ? col : mulc(col, 0.95), 'tzZxX');
          box(P2, 'i_plain', -bw + 0.004, bw - 0.004, y + 0.003, y + hh - 0.003, bd, bd + 0.002, C('#efe6d0'), 'Z');           // the page edges
          y += hh; }
        box({ ...loc(T, cx, cz), a: T.a }, 'i_plain', -bw * 0.6, bw * 0.6, y, y + 0.001, -bd * 0.5, -bd * 0.15, C('#f2ead6'), 't');   // the title panel
      }
      colT(T, -w2, w2, 0, h, z0, z1, 'book table');
    }
    // ---- a newsagent's wall rack: sloped tiers of magazines leaning back, covers out, newspapers folded on the bottom ledge
    const MAG = ['#c8302a', '#2a5a9a', '#e8c040', '#2e7a4a', '#d86a2a', '#7a2a6a', '#1a1a1a', '#e8e4dc', '#3aa0c8', '#c83a6a'].map(C);
    function press(it, T, w2, z0, z1) {
      const h = it.h, D = mulc(OAK, 0.7), tiers = it.tiers ?? 4, th = (h - 0.45) / tiers;
      box(T, 'i_plain', -w2, w2, 0, h, z1 - 0.02, z1, mulc(OAK, 0.55), 'z');
      for (const x of [-w2, w2]) box(T, 'i_plain', x - 0.02, x + 0.02, 0, h, z0, z1, D, 'zxXt');
      box(T, 'i_plain', -w2, w2, 0, 0.1, z0 + 0.03, z1, mulc(OAK, 0.45), 'z');
      const paper = (x, y, za, zb) => { let yy = y; for (let k = 0; k < 6; k++) { box(T, 'i_plain', x - 0.17, x + 0.17, yy, yy + 0.012, za, zb, C(k % 2 ? '#e8e4da' : '#dcd8ce'), k === 5 ? 'tzxX' : 'zxX'); yy += 0.012; }
        box(T, 'i_plain', x - 0.15, x + 0.15, yy, yy + 0.001, za + 0.02, za + 0.07, C('#1a1a1a'), 't'); box(T, 'i_plain', x - 0.15, x + 0.02, yy, yy + 0.001, za + 0.1, zb - 0.04, C('#8a8a86'), 't'); };
      box(T, 'i_plain', -w2 + 0.02, w2 - 0.02, 0.1, 0.12, z0, z1 - 0.02, D, 'tz');
      for (let x = -w2 + 0.22; x < w2 - 0.18; x += 0.38) paper(x, 0.12, z0 + 0.04, z0 + 0.04 + Math.min(0.3, it.dp - 0.08));
      for (let i = 0; i < tiers; i++) {
        const y = 0.45 + th * i, zf = z0 + 0.06 + (tiers - 1 - i) * 0.03, lean = 0.08;
        box(T, 'i_plain', -w2 + 0.02, w2 - 0.02, y - 0.03, y, zf - 0.04, z1 - 0.02, D, 'tz');
        box(T, 'i_plain', -w2 + 0.02, w2 - 0.02, y, y + 0.05, zf - 0.045, zf - 0.035, mulc(D, 1.1), 'zt');       // the lip
        if (it.papers) { for (let x = -w2 + 0.22; x < w2 - 0.18; x += 0.38) paper(x, y, zf - 0.03, Math.min(z1 - 0.04, zf + 0.28)); continue; }
        const lw = it.leaflets ? 0.11 : 0.21;                               // leaflets: tri-fold brochures, narrower and shorter
        for (let x = -w2 + 0.04; x < w2 - lw - 0.03; x += lw + 0.025) {
          const c = MAG[Math.floor(rnd() * MAG.length)], mh = Math.min(th - 0.06, it.leaflets ? 0.21 : 0.29), N = DT(T, 0, lean / mh, -1);
          const Q = (xa, xb, ya, yb, col, e) => quad('i_plain', PT(T, xa, y + ya, zf - e + lean * ya / mh), PT(T, xa, y + yb, zf - e + lean * yb / mh), PT(T, xb, y + yb, zf - e + lean * yb / mh), PT(T, xb, y + ya, zf - e + lean * ya / mh), col, N);
          Q(x, x + lw, 0, mh, c, 0);
          Q(x + 0.01, x + lw - 0.01, mh * 0.82, mh * 0.96, C(rnd() < 0.5 ? '#f2eee4' : '#1a1a1a'), 0.002);                  // the masthead
          if (rnd() < 0.7) Q(x + 0.015 + rnd() * lw * 0.15, x + lw - 0.03, mh * 0.2, mh * 0.72, MAG[Math.floor(rnd() * MAG.length)], 0.002);   // the cover picture
          box(T, 'i_plain', x, x + lw, y, y + mh * 0.9, zf + 0.005, zf + 0.02 + lean * 0.9, mulc(c, 0.8), 'xX');       // the stack behind
        }
      }
      colT(T, -w2 - 0.02, w2 + 0.02, 0, h, z0, z1, 'magazine rack');
    }
    // ---- a postcard spinner: weighted base, a pole, four tiers of wire pockets round it, views of the town and the valley
    function spinner(it, T) {
      const h = it.h, WIRE = C('#c8c8c0');
      cyl(T, 'i_plain', 0, 0, 0.26, 0.24, 0, 0.04, 10, C('#2a2a2a'), 't'); cyl(T, 'i_plain', 0, 0, 0.015, 0.015, 0.04, h, 6, WIRE, 't');
      const sides = 6, R = 0.17, VIEW = [['#8ab0d0', '#d8b34a'], ['#9ab8d4', '#6a7a3a'], ['#e8b878', '#3a4a52'], ['#a8c4dc', '#b4746a'], ['#c8d4e0', '#3e5a3a'], ['#d8c8b0', '#5a6a72']];
      for (let t = 0; t < 4; t++) { const y = 0.55 + t * 0.29;
        for (let k = 0; k < sides; k++) { const a = (k + 0.5) / sides * Math.PI * 2 + t * 0.2, n = [Math.cos(a), Math.sin(a)], tg = [-n[1], n[0]];
          const P2 = (u, v, r) => PT(T, n[0] * r + tg[0] * u, y + v, n[1] * r + tg[1] * u), Nn = DT(T, n[0], 0.15, n[1]);
          const [sky, land] = VIEW[(k + t * 2) % VIEW.length];
          for (const u of [-0.06, 0.06]) { const r = R + 0.01 + (u > 0 ? 0.004 : 0);
            quad('i_plain', P2(u - 0.055, 0, r), P2(u - 0.055, 0.08, r - 0.01), P2(u + 0.055, 0.08, r - 0.01), P2(u + 0.055, 0, r), C(land), Nn);
            quad('i_plain', P2(u - 0.055, 0.08, r - 0.01), P2(u - 0.055, 0.15, r - 0.02), P2(u + 0.055, 0.15, r - 0.02), P2(u + 0.055, 0.08, r - 0.01), C(sky), Nn); }
          quad('i_plain', P2(-0.12, -0.01, R + 0.03), P2(-0.12, 0.03, R + 0.03), P2(0.12, 0.03, R + 0.03), P2(0.12, -0.01, R + 0.03), WIRE, Nn);   // the wire pocket front
        } }
      cyl(T, 'i_plain', 0, 0, 0.03, 0.03, h, h + 0.03, 6, C('#c8302a'), 't');
      colT(T, -0.26, 0.26, 0, h, -0.26, 0.26, 'postcard spinner');
    }
    // ---- a longcase clock: plinth, trunk with a glazed door on the pendulum, the hood with a painted dial, hands, finials
    function clock(it, T, w2, z0, z1) {
      const h = it.h, D = C(it.col ?? '#5a321e'), D2 = mulc(D, 1.25);
      box(T, 'i_plain', -w2, w2, 0, 0.32, z0, z1, D, 'tzxX'); box(T, 'i_plain', -w2 - 0.02, w2 + 0.02, 0.32, 0.37, z0 - 0.02, z1, D2, 'tbzxX');
      box(T, 'i_plain', -w2 + 0.05, w2 - 0.05, 0.37, h - 0.6, z0 + 0.03, z1, D, 'zxX');
      box(T, 'i_plain', -w2 + 0.09, w2 - 0.09, 0.55, h - 0.72, z0 + 0.025, z0 + 0.03, mulc(D, 0.6), 'z');
      A.quad('glazing', PT(T, -w2 + 0.11, 0.6, z0 + 0.02), PT(T, -w2 + 0.11, h - 0.76, z0 + 0.02), PT(T, w2 - 0.11, h - 0.76, z0 + 0.02), PT(T, w2 - 0.11, 0.6, z0 + 0.02), WH, null, CH);
      box(T, 'i_plain', -0.005, 0.005, 0.95, h - 0.76, z0 + 0.04, z0 + 0.045, BRASS, 'z'); cyl({ ...T, a: T.a }, 'i_plain', 0, z0 + 0.05, 0.06, 0.06, 0.9, 0.92, 10, BRASS, 'tb');   // rod and bob
      box(T, 'i_plain', -w2 - 0.03, w2 + 0.03, h - 0.6, h - 0.56, z0 - 0.03, z1, D2, 'tbzxX');
      box(T, 'i_plain', -w2, w2, h - 0.56, h - 0.08, z0, z1, D, 'zxX');
      const yc = h - 0.32, R = Math.min(w2 - 0.04, 0.17), cz = z0 - 0.002, c0 = PT(T, 0, yc, cz), Nf = DT(T, 0, 0, -1), P2 = (a, r) => PT(T, Math.cos(a) * r, yc + Math.sin(a) * r, cz);
      for (let k = 0; k < 16; k++) { const a0 = k / 16 * Math.PI * 2, a1 = (k + 1) / 16 * Math.PI * 2;
        A.tri('i_plain', c0, P2(a1, R), P2(a0, R), C('#f2ead4'), Nf, CH); quad('i_plain', P2(a0, R), P2(a0, R + 0.02), P2(a1, R + 0.02), P2(a1, R), BRASS, Nf); }
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, x = Math.cos(a) * R * 0.82, y = yc + Math.sin(a) * R * 0.82;
        box(T, 'i_plain', x - 0.006, x + 0.006, y - 0.012, y + 0.012, cz - 0.003, cz - 0.001, C('#1a1a1a'), 'z'); }
      const hand = (a, L, wd) => { const e = [Math.cos(a), Math.sin(a)], p = [-e[1], e[0]];
        quad('i_plain', PT(T, -p[0] * wd, yc - p[1] * wd, cz - 0.005), PT(T, e[0] * L - p[0] * wd * 0.4, yc + e[1] * L - p[1] * wd * 0.4, cz - 0.005), PT(T, e[0] * L + p[0] * wd * 0.4, yc + e[1] * L + p[1] * wd * 0.4, cz - 0.005), PT(T, p[0] * wd, yc + p[1] * wd, cz - 0.005), C('#1a1a1a'), Nf); };
      hand(Math.PI / 2 - 2.2, R * 0.55, 0.008); hand(Math.PI / 2 + 0.9, R * 0.78, 0.006);
      box(T, 'i_plain', -w2 - 0.02, w2 + 0.02, h - 0.08, h - 0.02, z0 - 0.02, z1, D2, 'tbzxX');
      for (const x of [-w2 + 0.03, 0, w2 - 0.03]) { cyl(T, 'i_plain', x, (z0 + z1) / 2, 0.025, 0.018, h - 0.02, h + 0.04, 6, BRASS, ''); cyl(T, 'i_plain', x, (z0 + z1) / 2, 0.018, 0, h + 0.04, h + 0.1, 6, BRASS, ''); }
      colT(T, -w2 - 0.03, w2 + 0.03, 0, h, z0 - 0.03, z1, 'longcase clock');
    }
    // ---- an artist's easel: two front legs and a back leg, a ledge, a canvas leaning back, painted (a landscape or abstract)
    function easel(it, T) {
      const h = it.h, D = C('#8a6a44'), back = 0.18;
      for (const x of [-0.26, 0.26]) quad('i_plain', PT(T, x - 0.02, 0, 0), PT(T, x * 0.25 - 0.02, h, back * 0.6), PT(T, x * 0.25 + 0.02, h, back * 0.6), PT(T, x + 0.02, 0, 0), D, DT(T, 0, 0.2, -1));
      for (const x of [-0.26, 0.26]) quad('i_plain', PT(T, x + 0.02, 0, 0.012), PT(T, x * 0.25 + 0.02, h, back * 0.6 + 0.012), PT(T, x * 0.25 - 0.02, h, back * 0.6 + 0.012), PT(T, x - 0.02, 0, 0.012), mulc(D, 0.8), DT(T, 0, -0.2, 1));
      quad('i_plain', PT(T, -0.02, 0, 0.55), PT(T, -0.02, h - 0.1, back * 0.7), PT(T, 0.02, h - 0.1, back * 0.7), PT(T, 0.02, 0, 0.55), D, DT(T, 1, 0, 0));
      const yL = 0.72, zL = back * 0.6 * yL / h; box(T, 'i_plain', -0.32, 0.32, yL - 0.03, yL, zL - 0.06, zL + 0.02, D, 'tzZ');
      const cw = it.cw ?? 0.32, ch = it.ch ?? 0.8, lean = 0.14, N = DT(T, 0, lean / ch, -1);
      const Q = (xa, xb, ya, yb, col, e) => quad('i_plain', PT(T, xa, yL + ya, zL - 0.02 - e + lean * ya / ch), PT(T, xa, yL + yb, zL - 0.02 - e + lean * yb / ch), PT(T, xb, yL + yb, zL - 0.02 - e + lean * yb / ch), PT(T, xb, yL + ya, zL - 0.02 - e + lean * ya / ch), col, N);
      const e1 = (x, ya) => PT(T, x, yL + ya, zL - 0.02 + lean * ya / ch); KIT2.art(it.art ?? KIT2.pick(it.pic) ?? 'vines1', e1(cw, 0), e1(cw, ch), e1(-cw, ch), e1(-cw, 0), N, 2 * cw / ch);
      quad('i_plain', PT(T, -cw, yL, zL - 0.012), PT(T, -cw, yL + ch, zL - 0.012 + lean), PT(T, cw, yL + ch, zL - 0.012 + lean), PT(T, cw, yL, zL - 0.012), C('#c8b48c'), DT(T, 0, 0, 1));   // the canvas's back
      for (const [xa, xb, ya, yb] of [[-cw - 0.02, cw + 0.02, -0.02, 0], [-cw - 0.02, cw + 0.02, ch, ch + 0.02], [-cw - 0.02, -cw, 0, ch], [cw, cw + 0.02, 0, ch]]) Q(xa, xb, ya, yb, C('#d8ccb0'), -0.001);
      colT(T, -0.3, 0.3, 0, h, -0.05, 0.55, 'easel');
    }
    // ---- a barber's chair: chrome pump base, oxblood leather seat, back and headrest, chrome arms, a footrest
    function barber(it, T) {
      const L = C(it.col ?? '#6a1a1a'), CHR = [1.35, 1.35, 1.3];
      cyl(T, 'i_zinc', 0, 0.05, 0.26, 0.24, 0, 0.05, 12, CHR, 't'); cyl(T, 'i_zinc', 0, 0.05, 0.09, 0.07, 0.05, 0.38, 10, CHR, '');
      box(T, 'i_plain', -0.27, 0.27, 0.38, 0.5, -0.24, 0.26, L, 'tbzZxX');
      box(T, 'i_plain', -0.25, 0.25, 0.5, 0.56, -0.22, 0.22, mulc(L, 1.12), 'tzZxX');
      box(T, 'i_plain', -0.26, 0.26, 0.5, 1.12, 0.22, 0.34, L, 'tbzZxX');
      box(T, 'i_plain', -0.12, 0.12, 1.16, 1.34, 0.24, 0.32, L, 'tbzZxX'); box(T, 'i_zinc', -0.012, 0.012, 1.1, 1.18, 0.27, 0.29, CHR, 'zZxX');
      for (const x of [-0.31, 0.31]) { box(T, 'i_zinc', x - 0.035, x + 0.035, 0.72, 0.76, -0.24, 0.3, CHR, 'tbzZxX'); box(T, 'i_plain', x - 0.03, x + 0.03, 0.76, 0.79, -0.22, 0.28, mulc(L, 0.8), 'tzxX');
        box(T, 'i_zinc', x - 0.012, x + 0.012, 0.5, 0.72, -0.2, -0.17, CHR, 'zZxX'); }
      box(T, 'i_zinc', -0.012, 0.012, 0.15, 0.4, -0.34, -0.3, CHR, 'zZxX'); box(T, 'i_zinc', -0.18, 0.18, 0.13, 0.16, -0.46, -0.28, CHR, 'tbzxX');
      colT(T, -0.34, 0.34, 0, 1.34, -0.46, 0.34, 'barber chair');
      SEAT(T, 0, 0.02, 0.56, [0, -1], 'barber chair');
    }
    // ---- a barber's station on the wall: a marble shelf on brackets, a big mirror in a frame, bottles, a jar of combs
    function station(it, T, w2, z0, z1) {
      const F2 = C('#2a2a2a'), y = 0.88, full = it.form === 'full', ya = full ? 0.3 : 1.05;                       // form 'full': a dress shop's long glass in an oak frame, no shelf; 'plain': no barber's bottles
      const fr = full ? mulc(OAK, 0.8) : F2, zg = z1 - 0.021;
      if (!full) { box(T, 'i_plain', -w2, w2, y, y + 0.03, z0, z1, MARBLE, 'tbzxX');
        for (const x of [-w2 + 0.1, w2 - 0.1]) box(T, 'i_plain', x - 0.015, x + 0.015, y - 0.25, y, z0 + 0.04, z1, BRASS, 'zxX'); }
      const ex = w2 - 0.04, yt = full ? 2.05 : 1.95; for (const [xa, xb, a, b] of [[-ex, ex, ya, ya + 0.04], [-ex, ex, yt - 0.04, yt], [-ex, -ex + 0.04, ya + 0.04, yt - 0.04], [ex - 0.04, ex, ya + 0.04, yt - 0.04]]) box(T, full ? 'i_oak' : 'i_plain', xa, xb, a, b, z1 - 0.035, z1, fr, 'zxXtb');
      A.shade = null; quad(GLASSM, PT(T, -ex + 0.04, ya + 0.04, zg), PT(T, -ex + 0.04, yt - 0.04, zg), PT(T, ex - 0.04, yt - 0.04, zg), PT(T, ex - 0.04, ya + 0.04, zg), WH, DT(T, 0, 0, -1)); A.shade = shade;
      colT(T, -w2, w2, full ? 0.3 : 0.6, full ? 2 : y + 0.03, full ? z1 - 0.05 : z0, z1, 'wall mirror'); if (it.form) return;
      ['#2a6a4a', '#c8b878', '#5a2a1a', '#e8e4d8', '#3a5a8a'].forEach((c, i) => { const x = -w2 + 0.15 + i * 0.12, z = (z0 + z1) / 2;
        cyl(T, 'i_plain', x, z, 0.03, 0.03, y + 0.03, y + 0.17, 6, C(c), ''); cyl(T, 'i_plain', x, z, 0.03, 0.01, y + 0.17, y + 0.21, 6, C(c), 't'); });
      cyl(T, 'i_plain', w2 - 0.18, (z0 + z1) / 2, 0.05, 0.05, y + 0.03, y + 0.2, 8, C('#bfe0d8'), 't');                          // the blue disinfectant jar
      for (let k = 0; k < 4; k++) box(T, 'i_plain', w2 - 0.21 + k * 0.02, w2 - 0.205 + k * 0.02, y + 0.15, y + 0.27, (z0 + z1) / 2 - 0.01, (z0 + z1) / 2 + 0.01, C('#1a1a1a'), 'zZxX');
      box(T, 'i_plain', w2 - 0.45, w2 - 0.3, y + 0.03, y + 0.05, z0 + 0.04, z0 + 0.1, C('#d8d4cc'), 'tzxX');                     // a folded towel
    }
    // ---- meat under the counter glass on white enamel trays: steaks, coiled sausages, a terrine of pate, a tied roast, chops, parsley
    function meat(kind, T, yy) {
      box(T, 'i_plain', -0.16, 0.16, yy, yy + 0.012, -0.11, 0.11, C('#f2f0ea'), 'tzZxX');
      const y = yy + 0.012, R2 = C('#9a2a2a'), FAT = C('#efe2d0');
      if (kind === 'meat:steak' || kind === 'meat:chop') for (let i = 0; i < 3; i++) { const x = -0.1 + i * 0.1;
        box(T, 'i_plain', x - 0.045, x + 0.045, y, y + 0.025, -0.07, 0.06, mulc(R2, 1 - i * 0.06), 'tzZxX'); box(T, 'i_plain', x - 0.045, x + 0.045, y, y + 0.026, 0.06, 0.08, FAT, 'tzZxX');
        if (kind === 'meat:chop') box(T, 'i_plain', x - 0.006, x + 0.006, y + 0.025, y + 0.03, -0.08, 0.02, C('#f2ecdc'), 'tz'); }
      else if (kind === 'meat:saus') for (let k = 0; k < 10; k++) { const a = k * 0.62, r = 0.03 + k * 0.007; cyl(T, 'i_plain', Math.cos(a) * r, Math.sin(a) * r, 0.016, 0.016, y, y + 0.028, 6, C('#b85a4a'), 't'); }
      else if (kind === 'meat:pate') { box(T, 'i_plain', -0.12, 0.12, y, y + 0.06, -0.05, 0.05, C('#a86a4a'), 'tzZxX'); box(T, 'i_plain', -0.12, 0.12, y + 0.06, y + 0.065, -0.05, 0.05, C('#e8d8a8'), 't'); box(T, 'i_plain', 0.07, 0.12, y, y + 0.06, -0.051, 0.051, C('#c88a6a'), 'xX'); }
      else { cyl(T, 'i_plain', 0, 0, 0.06, 0.06, y, y + 0.08, 8, C('#a83a32'), 't'); for (const dz of [-0.04, 0, 0.04]) cyl(T, 'i_plain', 0, dz, 0.062, 0.062, y + 0.03, y + 0.036, 8, C('#efe8d8'), ''); }
      cyl(T, 'i_plain', 0.12, -0.08, 0.025, 0.02, y, y + 0.02, 6, C('#3a7a2a'), 't');
    }
    // ---- a butcher's block: end-grain beech on thick legs, worn hollow, a cleaver, a knife and a steel on the rail
    function block(it, T, w2, z0, z1) {
      const h = it.h, B = C('#c8a070');
      box(T, 'i_plain', -w2, w2, h - 0.3, h, z0, z1, B, 'tzZxX');
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) box(T, 'i_plain', -w2 + i * it.w / 6 + 0.005, -w2 + (i + 1) * it.w / 6 - 0.005, h, h + 0.001, z0 + j * it.dp / 4 + 0.005, z0 + (j + 1) * it.dp / 4 - 0.005, mulc(B, 0.92 + ((i + j) % 2) * 0.1), 't');
      for (const x of [-w2 + 0.08, w2 - 0.08]) for (const z of [z0 + 0.08, z1 - 0.08]) box(T, 'i_plain', x - 0.06, x + 0.06, 0, h - 0.3, z - 0.06, z + 0.06, mulc(B, 0.75), 'xXzZ');
      box(T, 'i_plain', -0.12, 0.05, h + 0.001, h + 0.012, -0.08, 0.04, C('#b8b8b4'), 'tzZxX'); box(T, 'i_plain', 0.05, 0.17, h + 0.001, h + 0.025, -0.03, 0.0, C('#2a1a12'), 'tzZxX');
      box(T, 'i_plain', -w2, w2, h - 0.18, h - 0.16, z0 - 0.04, z0 - 0.03, C('#b8b8b4'), 'tzb');
      colT(T, -w2, w2, 0, h, z0, z1, 'butcher block');
    }
    // ---- ice cream in steel tubs sunk in the counter: a mounded swirl of colour in each, a spade, a fruit on top
    function glace(kind, T, yy) {
      const c = C(kind.slice(4));
      box(T, 'i_zinc', -0.13, 0.13, yy, yy + 0.05, -0.08, 0.08, [1.2, 1.2, 1.2], 'tzZxX');
      for (let i = 0; i < 3; i++) box(T, 'i_plain', -0.11 + i * 0.012, 0.11 - i * 0.02, yy + 0.05 + i * 0.018, yy + 0.068 + i * 0.018, -0.065 + i * 0.012, 0.065 - i * 0.016, mulc(c, 1 - i * 0.05), 'tzZxX');
      box(T, 'i_zinc', 0.04, 0.07, yy + 0.1, yy + 0.11, -0.02, 0.06, [1.3, 1.3, 1.3], 't');
    }
    // ---- a babyfoot (table football): wooden cabinet on four legs, green pitch with white lines, eight steel rods with red and blue men, handles, the goals
    function babyfoot(it, T, w2, z0, z1) {
      const h = it.h, W2 = C('#8a5a32'), G = C('#2e7a3a'), Lx = w2 - 0.06, Lz = z1 - 0.06;
      for (const x of [-w2 + 0.08, w2 - 0.08]) for (const z of [z0 + 0.08, z1 - 0.08]) box(T, 'i_plain', x - 0.04, x + 0.04, 0, h - 0.2, z - 0.04, z + 0.04, mulc(W2, 0.7), 'xXzZ');
      box(T, 'i_plain', -w2, w2, h - 0.2, h, z0, z1, W2, 'zZxXb');
      box(T, 'i_plain', -Lx, Lx, h - 0.12, h - 0.11, -Lz, Lz, G, 't');
      box(T, 'i_plain', -0.005, 0.005, h - 0.11, h - 0.109, -Lz, Lz, C('#f2f2ee'), 't');
      for (const sg of [-1, 1]) box(T, 'i_plain', sg * Lx - 0.03, sg * Lx + 0.03, h - 0.12, h - 0.05, -0.1, 0.1, C('#1a1a1a'), 'zZxX');
      for (let r2 = 0; r2 < 8; r2++) { const x = -Lx + 0.08 + r2 * (2 * Lx - 0.16) / 7, team = [0, 0, 1, 0, 1, 0, 1, 1][r2], n2 = [1, 2, 3, 5, 5, 3, 2, 1][r2];
        box(T, 'i_zinc', x - 0.008, x + 0.008, h - 0.04, h - 0.024, z0 - 0.12, z1 + 0.12, [1.3, 1.3, 1.3], 'tbzZ');
        const hz = team ? z1 + 0.12 : z0 - 0.12; box(T, 'i_plain', x - 0.018, x + 0.018, h - 0.045, h - 0.019, hz - (team ? 0 : 0.1), hz + (team ? 0.1 : 0), C('#1a1a1a'), 'tzZxX');
        for (let k = 0; k < n2; k++) { const z = -Lz + (k + 0.5) * 2 * Lz / n2; box(T, 'i_plain', x - 0.015, x + 0.015, h - 0.11, h - 0.02, z - 0.02, z + 0.02, C(team ? '#2a4a9a' : '#c8302a'), 'tzZxX'); } }
      colT(T, -w2, w2, 0, h, z0, z1, 'babyfoot');
    }
    // ---- a wood-fired pizza oven: brick base, a domed brick oven, the arched mouth with the fire glowing inside, a peel and logs
    function oven(it, T, w2, z0, z1) {
      const BR = C('#a85a3a'), base = 1.0, R = Math.min(w2, (z1 - z0) / 2) - 0.02, zc = (z0 + z1) / 2 + 0.05;
      box(T, 'i_plain', -w2, w2, 0, base, z0, z1, mulc(BR, 0.9), 'tzxX');
      for (let x = -w2 + 0.15; x < w2 - 0.1; x += 0.4) for (let y = 0.15; y < 0.6; y += 0.17) box(T, 'i_plain', x, x + 0.3, y, y + 0.1, z0 - 0.005, z0, C('#3a2218'), 'z');   // the log store
      for (let k = 0; k < 6; k++) { const a0 = k / 6 * Math.PI / 2, a1 = (k + 1) / 6 * Math.PI / 2;
        cyl(T, 'i_plain', 0, zc, R * Math.cos(a0), R * Math.cos(a1), base + R * Math.sin(a0) * 0.8, base + R * Math.sin(a1) * 0.8, 12, mulc(BR, 1 - k * 0.04), k === 5 ? 't' : ''); }
      box(T, 'i_plain', -0.32, 0.32, base, base + 0.42, z0 - 0.05, zc - R * 0.6, BR, 'tzxX');
      A.shade = null;
      quad('i_plain', PT(T, -0.22, base + 0.02, z0 - 0.052), PT(T, -0.22, base + 0.22, z0 - 0.052), PT(T, 0.22, base + 0.22, z0 - 0.052), PT(T, 0.22, base + 0.02, z0 - 0.052), [0.9, 0.35, 0.08], DT(T, 0, 0, -1));
      quad('i_plain', PT(T, -0.18, base + 0.22, z0 - 0.052), PT(T, -0.08, base + 0.3, z0 - 0.052), PT(T, 0.08, base + 0.3, z0 - 0.052), PT(T, 0.18, base + 0.22, z0 - 0.052), [0.9, 0.35, 0.08], DT(T, 0, 0, -1));
      quad('i_plain', PT(T, -0.12, base + 0.03, z0 - 0.053), PT(T, -0.05, base + 0.16, z0 - 0.053), PT(T, 0.08, base + 0.12, z0 - 0.053), PT(T, 0.14, base + 0.03, z0 - 0.053), [1.6, 1.0, 0.35], DT(T, 0, 0, -1));
      A.shade = shade;
      box(T, 'i_plain', -0.36, 0.36, base + 0.42, base + 0.47, z0 - 0.08, zc - R * 0.6, mulc(BR, 1.1), 'tzxX');
      cyl(T, 'i_plain', 0, zc + R * 0.3, 0.12, 0.1, base + R * 0.8, 2.9, 8, C('#2a2a2a'), '');   // the flue
      box(T, 'i_plain', w2 - 0.08, w2 - 0.05, 0.1, 1.9, z0 - 0.1, z0 - 0.07, C('#8a6a44'), 'zxX'); box(T, 'i_zinc', w2 - 0.2, w2 + 0.07, 0.06, 0.1, z0 - 0.14, z0 - 0.03, [1.2, 1.2, 1.2], 'tzxX');   // the peel
      colT(T, -w2, w2, 0, base + R * 0.8, z0, z1, 'pizza oven');
    }
    // ---- a clothes rail: chrome uprights and bar, garments hanging on wooden hangers side on (coats long, shirts short), a few turned face out at the ends
    const CLOTH = ['#2a3a5a', '#c8b89a', '#6a2a2a', '#efe8dc', '#3a4a3a', '#1a1a1a', '#a8742e', '#8a8a9a', '#c86a4a', '#4a5a7a'].map(C);
    function rail(it, T, w2) {
      const h = it.h, CHR = [1.2, 1.2, 1.2];
      for (const x of [-w2, w2]) { box(T, 'i_zinc', x - 0.015, x + 0.015, 0, h, -0.015, 0.015, CHR, 'zZxX'); box(T, 'i_zinc', x - 0.02, x + 0.02, 0, 0.03, -0.25, 0.25, CHR, 'tzZxX'); }
      box(T, 'i_zinc', -w2, w2, h - 0.03, h, -0.012, 0.012, CHR, 'tbzZ');
      // hung in runs of one cut and one cloth, as a shop does: each piece with sloping shoulders, a waist, a hem, sleeves
      // on the jackets and shirts, seen edge-on as a thin lens; [half width, height below the hanger] down the outline
      const CUT = { dress: [[0.05, 0], [0.2, 0.07], [0.19, 0.2], [0.14, 0.42], [0.25, 1.02]], coat: [[0.05, 0], [0.22, 0.07], [0.255, 0.3], [0.24, 0.62], [0.25, 0.98]], jacket: [[0.05, 0], [0.22, 0.07], [0.26, 0.3], [0.245, 0.64]], shirt: [[0.045, 0], [0.21, 0.08], [0.235, 0.3], [0.21, 0.7]], skirt: [[0.13, 0.02], [0.14, 0.06], [0.23, 0.66]] };
      const kinds = Object.keys(CUT); let run = 0, kd = 0, c = null, y0h = h - 0.075;
      for (let x = -w2 + 0.08; x < w2 - 0.06; x += 0.05 + rnd() * 0.022) {
        if (run-- <= 0) { x += c ? 0.05 : 0; if (x > w2 - 0.06) break; run = 3 + Math.floor(rnd() * 4); kd = (kd + 1 + Math.floor(rnd() * 4)) % kinds.length; c = CLOTH[Math.floor(rnd() * CLOTH.length)]; }
        const O = CUT[kinds[kd]], q = mulc(c, 0.82 + rnd() * 0.36), kl = 0.96 + rnd() * 0.06, tw = (rnd() - 0.5) * 0.02, zz = (rnd() - 0.5) * 0.02;
        box(T, 'i_plain', x - 0.004, x + 0.004, y0h - 0.012, y0h + 0.012, -0.17 + zz, 0.17 + zz, mulc(OAK, 0.6), 'tzZxX'); box(T, 'i_zinc', x - 0.003, x + 0.003, y0h, h + 0.002, -0.003 + zz, 0.003 + zz, CHR, 'zZxX');
        for (let k = 0; k + 1 < O.length; k++) { const [wa, da] = O[k], [wb, db] = O[k + 1], ya = y0h - da * kl, yb = y0h - db * kl, X = z => x + z * tw * 4, f = k % 2 ? 0.96 : 1;
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) quad('i_plain', PT(T, X(0) + sx * 0.021, ya, zz), PT(T, X(sz * wa) + sx * 0.004, ya, sz * wa + zz), PT(T, X(sz * wb) + sx * 0.004, yb, sz * wb + zz), PT(T, X(0) + sx * 0.021, yb, zz), mulc(q, f * (sx > 0 ? 1 : 0.9)), DT(T, sx, 0.05, sz * 0.12)); 
          for (const sz of [-1, 1]) quad('i_plain', PT(T, X(sz * wa) - 0.004, ya, sz * wa + zz), PT(T, X(sz * wb) - 0.004, yb, sz * wb + zz), PT(T, X(sz * wb) + 0.004, yb, sz * wb + zz), PT(T, X(sz * wa) + 0.004, ya, sz * wa + zz), mulc(q, 1.08), DT(T, 0, k ? 0 : 0.8, sz)); }
        if (kinds[kd] !== 'dress' && kinds[kd] !== 'skirt') for (const sz of [-1, 1]) box(T, 'i_plain', x - 0.024, x + 0.024, y0h - 0.6 * kl, y0h - 0.075, sz > 0 ? 0.2 + zz : -0.262 + zz, sz > 0 ? 0.262 + zz : -0.2 + zz, mulc(q, 0.9), 'zZxXtb'); }
      colT(T, -w2, w2, 0, h, -0.27, 0.27, 'clothes rail');
    }
    // ---- a dress-shop mannequin on a turned stand: a torso in a dress, a hat
    function mannequin(it, T) {
      const c = C(it.col ?? '#6a2a3a'), SK = C('#e8dccc');
      cyl(T, 'i_plain', 0, 0, 0.16, 0.14, 0, 0.03, 8, C('#2a2a2a'), 't'); cyl(T, 'i_plain', 0, 0, 0.015, 0.015, 0.03, 0.62, 6, C('#2a2a2a'), '');
      cyl(T, 'i_plain', 0, 0, 0.3, 0.17, 0.62, 1.05, 10, c, ''); cyl(T, 'i_plain', 0, 0, 0.13, 0.15, 1.05, 1.32, 10, c, ''); cyl(T, 'i_plain', 0, 0, 0.15, 0.06, 1.32, 1.42, 10, c, 't');
      cyl(T, 'i_plain', 0, 0, 0.04, 0.04, 1.42, 1.5, 6, SK, ''); cyl(T, 'i_plain', 0, 0, 0.08, 0.07, 1.5, 1.68, 8, SK, 't');
      if (it.hat) { cyl(T, 'i_plain', 0, 0, 0.16, 0.16, 1.66, 1.68, 10, C(it.hat), 't'); cyl(T, 'i_plain', 0, 0, 0.085, 0.08, 1.68, 1.76, 8, C(it.hat), 't'); }
      colT(T, -0.3, 0.3, 0, 1.7, -0.3, 0.3, 'mannequin');
    }
    // ---- a dappled rocking horse on bow rockers: body, neck, head, mane, saddle, painted dapples
    function rockinghorse(it, T) {
      // turned and carved, dapple grey: a barrel body, arched neck, long head, splayed legs, mane and tail of horsehair, a leather saddle
      const G = C('#b9b2a4'), GD = C('#8f887c'), D = C('#8a6242'), HR = C('#4a4038'), LE = C('#7c4a34');
      const lathe = (pts, n = 8) => { for (let i = 0; i + 1 < pts.length; i++) { const [z0, y0, a0, b0] = pts[i], [z1, y1, a1, b1] = pts[i + 1]; for (let k = 0; k < n; k++) { const t = [k, k + 1].map(q => q / n * Math.PI * 2), p = (z, y, a, b, t) => PT(T, Math.cos(t) * a, y + Math.sin(t) * b, z), m = (t[0] + t[1]) / 2, dap = ((k * 5 + i * 3) % 7) < 2 && Math.sin(m) > -0.6;
        quad('i_plain', p(z0, y0, a0, b0, t[0]), p(z1, y1, a1, b1, t[0]), p(z1, y1, a1, b1, t[1]), p(z0, y0, a0, b0, t[1]), dap ? mulc(G, 0.86) : Math.sin(m) < -0.6 ? GD : G, DT(T, Math.cos(m), Math.sin(m), 0)); } } };
      for (const x of [-0.18, 0.18]) for (let k = 0; k < 8; k++) { const a0 = -0.6 + k * 0.15, a1 = a0 + 0.15, R = 1.2, y = a => R - Math.cos(a) * R + 0.02; bar(T, [x, y(a0), Math.sin(a0) * R], [x, y(a1), Math.sin(a1) * R], 0.02, D); }
      for (const z of [-0.42, 0, 0.42]) box(T, 'i_plain', -0.2, 0.2, 0.06 + z * z * 0.42, 0.085 + z * z * 0.42, z - 0.022, z + 0.022, D, 'tzZ');
      for (const [sx, z, zf] of [[-1, -0.24, -0.4], [1, -0.24, -0.4], [-1, 0.24, 0.4], [1, 0.24, 0.4]]) { const x = sx * 0.085, fx = sx * 0.16; bar(T, [x, 0.56, z], [(x + fx) / 2, 0.34, (z + zf) / 2 + (z < 0 ? -0.02 : 0.03)], 0.036, G); bar(T, [(x + fx) / 2, 0.36, (z + zf) / 2 + (z < 0 ? -0.02 : 0.03)], [fx, 0.13, zf], 0.022, G); box(T, 'i_plain', fx - 0.028, fx + 0.028, 0.1, 0.15, zf - 0.032, zf + 0.028, HR, 'tzZxX'); }
      lathe([[-0.36, 0.6, 0.01, 0.01], [-0.33, 0.6, 0.085, 0.09], [-0.2, 0.6, 0.125, 0.125], [0, 0.585, 0.12, 0.115], [0.2, 0.61, 0.13, 0.13], [0.33, 0.62, 0.085, 0.09], [0.36, 0.62, 0.01, 0.01]]);
      for (const [p, q, r] of [[[0, 0.62, -0.25], [0, 0.78, -0.36], 0.078], [[0, 0.76, -0.35], [0, 0.93, -0.4], 0.058], [[0, 0.95, -0.38], [0, 0.88, -0.52], 0.046], [[0, 0.885, -0.51], [0, 0.835, -0.595], 0.034]]) bar(T, p, q, r, G);
      for (const s of [-1, 1]) { bar(T, [s * 0.028, 0.98, -0.385], [s * 0.034, 1.045, -0.39], 0.011, GD); box(T, 'i_plain', s * 0.047 - 0.003, s * 0.047 + 0.003, 0.925, 0.942, -0.46, -0.442, C('#2a221c'), 'xX'); bar(T, [s * 0.05, 0.86, -0.53], [s * 0.1, 0.73, -0.1], 0.005, LE); }
      box(T, 'i_plain', -0.05, 0.05, 0.852, 0.868, -0.575, -0.55, LE, 'tbzZxX'); bar(T, [-0.09, 0.955, -0.43], [0.09, 0.955, -0.43], 0.011, D);                   // the noseband, the turned handle
      for (let k = 0; k < 6; k++) { const y = 0.98 - k * 0.05, z = -0.335 + k * 0.028; bar(T, [0, y, z], [0.03 * (k % 2 ? 1 : -1), y - 0.075, z + 0.02], 0.017, k % 2 ? HR : mulc(HR, 1.25)); }
      box(T, 'i_plain', -0.11, 0.11, 0.69, 0.728, -0.1, 0.13, LE, 'tzZxX'); box(T, 'i_plain', -0.08, 0.08, 0.725, 0.768, 0.09, 0.135, mulc(LE, 0.9), 'tzZxX'); for (const s of [-1, 1]) { quad('i_plain', PT(T, s * 0.132, 0.52, -0.05), PT(T, s * 0.112, 0.7, -0.08), PT(T, s * 0.112, 0.7, 0.1), PT(T, s * 0.132, 0.52, 0.06), LE, DT(T, s, 0.1, 0)); }
      bar(T, [0, 0.66, 0.33], [0, 0.62, 0.42], 0.024, HR); bar(T, [0, 0.63, 0.41], [0.01, 0.38, 0.44], 0.028, mulc(HR, 1.15));
      colT(T, -0.22, 0.22, 0, 1.0, -0.62, 0.4, 'rocking horse');
    }
    // a thin square bar between two local points (bike tubes, spokes)
    function bar(T, p0, p1, r, col) {
      const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], L = Math.hypot(...d) || 1, u = d.map(v => v / L);
      let a = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const v1 = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]], l1 = Math.hypot(...v1); for (let i = 0; i < 3; i++) v1[i] /= l1;
      const v2 = [u[1] * v1[2] - u[2] * v1[1], u[2] * v1[0] - u[0] * v1[2], u[0] * v1[1] - u[1] * v1[0]];
      const c = (p, i, j) => PT(T, p[0] + (v1[0] * i + v2[0] * j) * r, p[1] + (v1[1] * i + v2[1] * j) * r, p[2] + (v1[2] * i + v2[2] * j) * r);
      const S = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
      for (let k = 0; k < 4; k++) { const [i0, j0] = S[k], [i1, j1] = S[(k + 1) % 4]; quad('i_plain', c(p0, i0, j0), c(p1, i0, j0), c(p1, i1, j1), c(p0, i1, j1), col, DT(T, v1[0] * (i0 + i1) + v2[0] * (j0 + j1), v1[1] * (i0 + i1) + v2[1] * (j0 + j1), v1[2] * (i0 + i1) + v2[2] * (j0 + j1))); }
    }
    // ---- bicycles: town bikes side on (x along the bike), wheels as tyre rings with spokes, a diamond frame, bars, saddle; on a work stand if it.stand
    function bikes(it, T, w2) {
      const n = it.n ?? 1, gap = n > 1 ? it.dp / n : 0;
      for (let i = 0; i < n; i++) {
        const z = n > 1 ? -it.dp / 2 + gap * (i + 0.5) : 0, y0b = it.stand ? 0.45 : 0, R = 0.34, col = C(['#2a4a6a', '#a8222a', '#2e5a3a', '#1a1a1a', '#e8e4dc'][(i + (it.seed ?? 0)) % 5]), TY = C('#1a1a1a'), CH = [1.2, 1.2, 1.2];
        const wf = [0.52, y0b + R, z], wr = [-0.52, y0b + R, z];
        for (const w of [wf, wr]) { for (let k = 0; k < 16; k++) { const a0 = k / 16 * Math.PI * 2, a1 = (k + 1) / 16 * Math.PI * 2; bar(T, [w[0] + Math.cos(a0) * R, w[1] + Math.sin(a0) * R, z], [w[0] + Math.cos(a1) * R, w[1] + Math.sin(a1) * R, z], 0.018, TY); }
          for (let k = 0; k < 6; k++) { const a0 = k / 6 * Math.PI; bar(T, [w[0] + Math.cos(a0) * (R - 0.02), w[1] + Math.sin(a0) * (R - 0.02), z], [w[0] - Math.cos(a0) * (R - 0.02), w[1] - Math.sin(a0) * (R - 0.02), z], 0.003, CH); } }
        const bb = [0, y0b + 0.3, z], st = [-0.12, y0b + 0.85, z], ht = [0.42, y0b + 0.85, z];
        for (const [a, b] of [[bb, st], [st, ht], [bb, ht], [bb, wr], [st, wr], [ht, wf]]) bar(T, a, b, 0.016, col);
        bar(T, ht, [0.4, y0b + 1.02, z], 0.014, CH); bar(T, [0.34, y0b + 1.04, z - 0.25], [0.34, y0b + 1.04, z + 0.25], 0.012, CH);
        bar(T, st, [-0.16, y0b + 0.98, z], 0.012, CH); box(T, 'i_plain', -0.28, -0.06, y0b + 0.98, y0b + 1.02, z - 0.06, z + 0.06, C('#3a2418'), 'tzZxX');
        box(T, 'i_plain', -0.03, 0.03, y0b + 0.24, y0b + 0.36, z - 0.08, z + 0.08, C('#5a5a5a'), 'tzZxX');
        if (it.stand) { cyl(T, 'i_plain', -0.1, z + 0.3, 0.2, 0.18, 0, 0.03, 8, C('#c8302a'), 't'); bar(T, [-0.1, 0.03, z + 0.3], [-0.1, y0b + 0.9, z + 0.3], 0.025, C('#c8302a')); bar(T, [-0.1, y0b + 0.9, z + 0.3], [-0.12, y0b + 0.85, z], 0.025, C('#c8302a')); }
      }
      colT(T, -0.9, 0.9, 0, 1.1 + (it.stand ? 0.45 : 0), -it.dp / 2, it.dp / 2, 'bicycles');
    }
    // ---- a treadle sewing machine: cast-iron legs and treadle, a wooden top, the black machine with gold lines, a spool, cloth under the foot
    function sewing(it, T, w2, z0, z1) {
      const h = it.h, IR = C('#1e1e1e');
      for (const x of [-w2 + 0.05, w2 - 0.05]) { box(T, 'i_plain', x - 0.02, x + 0.02, 0, h - 0.03, z0 + 0.05, z1 - 0.05, IR, 'xXzZ'); }
      box(T, 'i_plain', -w2 + 0.1, w2 - 0.1, 0.12, 0.15, z0 + 0.1, z1 - 0.1, IR, 'tzZ');
      box(T, 'i_plain', -w2, w2, h - 0.03, h, z0, z1, mulc(OAK, 0.8), 'tbzZxX');
      box(T, 'i_plain', -0.2, 0.18, h, h + 0.07, -0.07, 0.07, IR, 'tzZxX'); box(T, 'i_plain', 0.1, 0.18, h + 0.07, h + 0.26, -0.06, 0.06, IR, 'tzZxX');
      box(T, 'i_plain', -0.24, 0.18, h + 0.2, h + 0.27, -0.05, 0.05, IR, 'tbzZxX'); box(T, 'i_plain', -0.24, -0.18, h + 0.1, h + 0.2, -0.04, 0.04, IR, 'zZxX');
      box(T, 'i_plain', -0.2, 0.15, h + 0.23, h + 0.235, -0.051, -0.05, C('#c8a040'), 'z');
      cyl(T, 'i_plain', 0.22, 0, 0.06, 0.06, h + 0.1, h + 0.12, 10, C('#8a8a86'), 't'); cyl(T, 'i_plain', -0.05, 0.0, 0.015, 0.015, h + 0.27, h + 0.32, 6, C('#a8222a'), 't');
      box(T, 'i_plain', -0.4, 0.0, h, h + 0.006, -0.2, 0.18, C(it.cloth ?? '#4a6a9a'), 't');
      chair(loc(T, 0, z0 - 0.35, 0));
      colT(T, -w2, w2, 0, h, z0, z1, 'sewing machine');
    }
    // ---- a row of washing machines (or dryers stacked on top): white cabinets, round chrome-ringed doors with the drum and washing behind the glass, a coin slot
    function washers(it, T, w2, z0, z1) {
      const n = Math.max(1, Math.floor(it.w / 0.66)), mw = it.w / n, rows = it.stack ? 2 : 1, mh = 0.85, Nf = DT(T, 0, 0, -1);
      for (let r2 = 0; r2 < rows; r2++) for (let i = 0; i < n; i++) {
        const xa = -w2 + i * mw + 0.01, xb = xa + mw - 0.02, ya = r2 * mh, yb = ya + mh - 0.01, cx = (xa + xb) / 2, cy = ya + (r2 ? 0.45 : 0.42), R = 0.2, cz = z0 - 0.002;
        box(T, 'i_plain', xa, xb, ya, yb, z0, z1, C('#eeeeea'), 'tzxX');
        box(T, 'i_plain', xa + 0.03, xb - 0.03, yb - 0.12, yb - 0.04, z0 - 0.004, z0, C('#c8ccd0'), 'z');
        box(T, 'i_plain', xb - 0.14, xb - 0.06, yb - 0.11, yb - 0.05, z0 - 0.008, z0 - 0.004, C('#2a2a2a'), 'z');
        const P2 = (a, r) => PT(T, cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz), c0 = PT(T, cx, cy, cz - 0.001), wash = C(CLOTH[(i * 3 + r2) % CLOTH.length].map ? '#4a6a9a' : '#4a6a9a');
        for (let k = 0; k < 14; k++) { const a0 = k / 14 * Math.PI * 2, a1 = (k + 1) / 14 * Math.PI * 2;
          A.tri('i_plain', c0, P2(a1, R - 0.03), P2(a0, R - 0.03), mulc(CLOTH[(i * 2 + r2 + (k > 7 ? 1 : 0)) % CLOTH.length], 0.7), Nf, CH);
          quad('i_plain', P2(a0, R - 0.03), P2(a0, R), P2(a1, R), P2(a1, R - 0.03), [1.3, 1.3, 1.3], Nf); }
      }
      colT(T, -w2, w2, 0, rows * mh, z0, z1, 'washing machines');
    }
    // ---- a potter's wheel: splashed wooden frame and tray, the turning head with a pot half thrown on it, a stool, a bucket of slip
    function potwheel(it, T) {
      const D = C('#9a8a72'), CL = C('#b88a6a');
      for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.25], [0.3, 0.25]]) box(T, 'i_plain', x - 0.03, x + 0.03, 0, 0.5, z - 0.03, z + 0.03, D, 'xXzZ');
      box(T, 'i_plain', -0.34, 0.34, 0.5, 0.56, -0.3, 0.3, mulc(CL, 0.8), 'tbzZxX');
      cyl(T, 'i_plain', 0, 0, 0.17, 0.17, 0.56, 0.6, 12, C('#7a7a76'), 't');
      cyl(T, 'i_plain', 0, 0, 0.07, 0.09, 0.6, 0.66, 10, CL, ''); cyl(T, 'i_plain', 0, 0, 0.09, 0.06, 0.66, 0.74, 10, CL, ''); cyl(T, 'i_plain', 0, 0, 0.06, 0.065, 0.74, 0.78, 10, CL, 't');
      cyl(T, 'i_plain', 0, 0.55, 0.16, 0.15, 0, 0.42, 8, mulc(D, 0.8), 't');
      cyl(T, 'i_plain', 0.45, -0.1, 0.12, 0.1, 0, 0.25, 8, C('#c8c8c0'), ''); cyl(T, 'i_plain', 0.45, -0.1, 0.11, 0.11, 0.24, 0.245, 8, CL, 't');
      colT(T, -0.36, 0.36, 0, 0.66, -0.32, 0.32, "potter's wheel");
      SEAT(T, 0, 0.55, 0.42, [0, -1], 'stool');
    }
    // ---- an electric kiln: a steel box on legs, a door with a spyhole, the dial panel
    function kiln(it, T, w2, z0, z1) {
      const h = it.h, St = C('#8a8e92');
      for (const x of [-w2 + 0.05, w2 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) box(T, 'i_plain', x - 0.025, x + 0.025, 0, 0.2, z - 0.025, z + 0.025, C('#2a2a2a'), 'xXzZ');
      box(T, 'i_plain', -w2, w2, 0.2, h, z0, z1, St, 'tzZxX');
      box(T, 'i_plain', -w2 + 0.06, w2 - 0.06, 0.28, h - 0.08, z0 - 0.02, z0, mulc(St, 0.85), 'zxXtb');
      box(T, 'i_plain', -w2 + 0.1, -w2 + 0.3, h - 0.28, h - 0.12, z0 - 0.03, z0 - 0.02, C('#2a2a2a'), 'z');
      A.shade = null; cyl(T, 'i_plain', 0.1, z0 - 0.025, 0.015, 0.015, h * 0.55, h * 0.55 + 0.002, 6, [1.6, 0.6, 0.15], 't'); A.shade = shade;
      colT(T, -w2, w2, 0, h, z0, z1, 'kiln');
    }
    // ---- a studio camera on a wooden tripod (bellows camera), and a painted backdrop on a roller with a posing stool
    function camera(it, T) {
      const D = C('#8a6a44');
      for (const a2 of [0, 2.1, 4.2]) bar(T, [Math.cos(a2) * 0.35, 0, Math.sin(a2) * 0.35], [0, 1.2, 0], 0.018, D);
      box(T, 'i_plain', -0.12, 0.12, 1.2, 1.24, -0.12, 0.12, D, 'tbzZxX');
      box(T, 'i_plain', -0.1, 0.1, 1.24, 1.44, 0.04, 0.16, mulc(D, 0.8), 'tbzZxX');
      for (let k = 0; k < 4; k++) box(T, 'i_plain', -0.085 + k * 0.008, 0.085 - k * 0.008, 1.255 + k * 0.008, 1.425 - k * 0.008, -0.04 - k * 0.04, 0.04 - k * 0.04, C('#1a1a1a'), 'tbxX');
      box(T, 'i_plain', -0.07, 0.07, 1.27, 1.41, -0.22, -0.19, mulc(D, 0.8), 'zZxXtb'); cyl(T, 'i_plain', 0, -0.24, 0.035, 0.035, 1.3, 1.38, 8, BRASS, 't');
      colT(T, -0.35, 0.35, 0, 1.44, -0.35, 0.35, 'studio camera');
    }
    function backdrop(it, T, w2, z0, z1) {
      const h = it.h, N = DT(T, 0, 0, -1);
      box(T, 'i_plain', -w2, w2, h - 0.08, h, z1 - 0.08, z1, C('#2a2a2a'), 'tbzxX');
      for (let j = 0; j < 6; j++) { const ya = (h - 0.08) * j / 6, yb = (h - 0.08) * (j + 1) / 6, c = C(['#5a6a72', '#6a7a82', '#7a8a8e', '#8a969a', '#9aa4a6', '#a8b0b0'][j]);
        quad('i_plain', PT(T, -w2 + 0.05, ya, z1 - 0.04), PT(T, -w2 + 0.05, yb, z1 - 0.04), PT(T, w2 - 0.05, yb, z1 - 0.04), PT(T, w2 - 0.05, ya, z1 - 0.04), c, N); }
      quad('i_plain', PT(T, -w2 + 0.05, 0.001, z1 - 0.04), PT(T, -w2 + 0.05, 0.001, z0), PT(T, w2 - 0.05, 0.001, z0), PT(T, w2 - 0.05, 0.001, z1 - 0.04), C('#5a6a72'), UP);
      cyl(T, 'i_plain', 0, (z0 + z1) / 2, 0.2, 0.18, 0, 0.5, 8, C('#6a2a2a'), 't');
      colT(T, -0.2, 0.2, 0, 0.5, (z0 + z1) / 2 - 0.2, (z0 + z1) / 2 + 0.2, 'posing stool');
      SEAT(T, 0, (z0 + z1) / 2, 0.5, [0, -1], 'stool');
    }
    // ---- fish on crushed ice: whole river fish side by side (tapered body, tail), a salmon steak tray, mussels in a heap, lemon and parsley
    function fish(kind, T, yy) {
      box(T, 'i_plain', -0.17, 0.17, yy, yy + 0.03, -0.12, 0.12, C('#eef2f2'), 'tzZxX');
      const y = yy + 0.03;
      if (kind === 'fish:salmon') for (let i = 0; i < 4; i++) { const x = -0.12 + i * 0.08; box(T, 'i_plain', x - 0.035, x + 0.035, y, y + 0.025, -0.07, 0.07, C('#e8906a'), 'tzZxX'); box(T, 'i_plain', x - 0.035, x + 0.035, y + 0.025, y + 0.027, -0.07, -0.06, C('#d8d8d0'), 't'); }
      else if (kind === 'fish:shell') for (let k = 0; k < 18; k++) { const a2 = k * 2.4, r = 0.02 + (k % 6) * 0.018; box(T, 'i_plain', Math.cos(a2) * r - 0.018, Math.cos(a2) * r + 0.018, y, y + 0.02 + (k < 6 ? 0.02 : 0), Math.sin(a2) * r - 0.01, Math.sin(a2) * r + 0.01, C('#2a2e3a'), 'tzZxX'); }
      else { const col = C({ 'fish:trout': '#8a9a8a', 'fish:pike': '#6a7a4a', 'fish:carp': '#a8904a' }[kind]);
        for (const dz of [-0.06, 0.06]) { box(T, 'i_plain', -0.12, 0.08, y, y + 0.035, dz - 0.025, dz + 0.025, col, 'tzZxX'); box(T, 'i_plain', -0.12, 0.08, y + 0.035, y + 0.037, dz - 0.012, dz + 0.012, mulc(col, 0.7), 't');
          box(T, 'i_plain', 0.08, 0.13, y, y + 0.025, dz - 0.015, dz + 0.015, mulc(col, 0.9), 'tzZxX'); box(T, 'i_plain', -0.17, -0.12, y, y + 0.01, dz - 0.03, dz + 0.03, mulc(col, 0.8), 'tzZxX');
          box(T, 'i_plain', 0.1, 0.11, y + 0.012, y + 0.022, dz - 0.016, dz - 0.015, C('#1a1a1a'), 'z'); } }
      cyl(T, 'i_plain', 0.14, -0.09, 0.02, 0.02, y, y + 0.03, 6, C('#e8d840'), 't'); cyl(T, 'i_plain', -0.15, 0.09, 0.025, 0.02, y, y + 0.02, 6, C('#3a7a2a'), 't');
    }
    // ---- chocolates under the counter glass: trays of pralines and truffles in rows, a slab, a bowl of mendiants
    function praline(kind, T, yy) {
      box(T, 'i_plain', -0.15, 0.15, yy, yy + 0.012, -0.1, 0.1, C('#2a1810'), 'tzZxX');
      const c = C(kind.slice(5));
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const x = -0.11 + i * 0.073, z = -0.06 + j * 0.06;
        if (kind.endsWith('e8d8b8')) cyl(T, 'i_plain', x, z, 0.02, 0.016, yy + 0.012, yy + 0.034, 6, c, 't');
        else box(T, 'i_plain', x - 0.02, x + 0.02, yy + 0.012, yy + 0.032, z - 0.02, z + 0.02, mulc(c, (i + j) % 2 ? 1 : 1.25), 'tzZxX'); }
    }
    const KIT2 = shopKit({ A, C, mulc, box, cyl, bar, quad, PT, DT, loc, colT, rnd, hash, OAK, BRASS, I, S, CH, room: ROOM, goods, boule, basket, radiator, block: (T, x, z, y, r, c) => box(T, 'i_plain', x - r, x + r, y, y + r * 1.5, z - r, z + r, c, 'tzZxX') });
    // build the items (after the helpers above are set)
    const UK = I.kinds ? { A, C, mulc, box, cyl, bar, loc, quad, PT, DT, colT, rnd, OAK, BRASS, CLOTH, SEAT, art: KIT2.artZ, artQ: KIT2.artQ, chair: T => chair(T), lit: f => { A.shade = null; f(); A.shade = shade; } } : null;
    for (const it of I.fit) {
      const T = { s: it.s, d: it.d, a: FACE[it.face] }, w2 = it.w / 2, z0 = -it.dp / 2, z1 = it.dp / 2;
      if (it.till && !STAFF) { const a = PT(T, 0, 0, z1), b = PT(T, 0, 0, z0); STAFF = { p: a, face: [b[0] - a[0], b[2] - a[2]], top: it.h }; }   // a shop without a counter: you pay at its desk
      const t0 = A.tris; if (I.kinds?.[it.k]) { I.kinds[it.k](UK, it, T, w2, z0, z1); continue; }
      ({ counter, breadrack, shelves, baskets, board, staging, plant, drawers, vitrine, gondola, bench, weigh, cross, crates, sacks, hang, pigeon, parcels, poboxes, desk, letterbox, rope, bookcase, rtable, catalog, globe, teatable, fireplace, dresser, sofa, armchair, rug, ctable, kitchen, dining, radiator, mantel, hall, flamp, frame, stove, bureau, pegs, winerack, casks, casktable, hull, oars, jackets, workbench, racking, ladder, cart, lanterns, bust, ottoman, showcase, model, stools, gueridon, chester, cane, wtable, piano, billiard, cues, booktable, press, spinner, clock, easel, barber, station, block, babyfoot, oven, rail, mannequin, rockinghorse, bikes, sewing, washers, potwheel, kiln, camera, backdrop, flagstand, partition, blackboard, schooldesks, estrade, kachelofen, eckbank, bed, armoire, sidetable, commode })[it.k](it, T, w2, z0, z1); if (globalThis.__TRIS) console.log(I.id, it.k, A.tris - t0);
    }
    if (!RM) { KIT2.windowDisplay(); KIT2.dress(); }
    // ---- pendant lamps: white enamel shades on cords, the bulb glowing inside
    A.shade = null;
    const GLOW = [1.6, 1.38, 1.0];
    for (const [s, y, d] of lamps) {
      const T = { s, d, a: 0 };
      if (I.lampKind === 'bulb') {                                          // a bare bulb on a flex from a porcelain rose
        box(T, 'i_plain', -0.004, 0.004, y + 0.09, yc - 0.02, -0.004, 0.004, [0.05, 0.05, 0.05], 'xXzZ');
        cyl(T, 'i_plain', 0, 0, 0.04, 0.04, yc - 0.03, yc, 8, [0.9, 0.88, 0.84], 'b'); cyl(T, 'i_plain', 0, 0, 0.018, 0.018, y + 0.06, y + 0.1, 6, [0.15, 0.12, 0.08], '');
        cyl(T, 'i_plain', 0, 0, 0.02, 0.035, y + 0.02, y + 0.06, 8, GLOW, ''); cyl(T, 'i_plain', 0, 0, 0.035, 0.012, y - 0.02, y + 0.02, 8, GLOW, 'b');
        continue;
      }
      if (I.lampKind === 'globe') {                                         // opal globes on rods, as in the cafe
        box(T, 'i_plain', -0.006, 0.006, y + 0.13, yc - 0.05, -0.006, 0.006, [0.05, 0.05, 0.05], 'xXzZ');
        cyl(T, 'i_plain', 0, 0, 0.05, 0.05, yc - 0.05, yc, 8, [0.15, 0.12, 0.08], 'b');
        cyl(T, 'i_plain', 0, 0, 0.035, 0.04, y + 0.1, y + 0.15, 8, mulc(BRASS, 0.6), 't');
        const rings = [[0, -0.15], [0.1, -0.11], [0.15, 0], [0.1, 0.11], [0.0, 0.15]];
        for (let i = 0; i + 1 < rings.length; i++) cyl(T, 'i_plain', 0, 0, rings[i][0], rings[i + 1][0], y + rings[i][1], y + rings[i + 1][1], 10, GLOW, '');
        continue;
      }
      box(T, 'i_plain', -0.005, 0.005, y + 0.17, yc - 0.04, -0.005, 0.005, [0.05, 0.05, 0.05], 'xXzZ');
      cyl(T, 'i_plain', 0, 0, 0.045, 0.045, yc - 0.04, yc, 8, [0.12, 0.12, 0.11], 'b');
      cyl(T, 'i_plain', 0, 0, 0.025, 0.03, y + 0.13, y + 0.18, 8, [0.12, 0.12, 0.12], 't');
      cyl(T, 'i_plain', 0, 0, 0.21, 0.03, y, y + 0.13, 12, [0.85, 0.84, 0.8], '');           // shade outside, lit by the room
      cyl(T, 'i_plain', 0, 0, 0.2, 0.025, y + 0.002, y + 0.125, 12, [1.4, 1.3, 1.1], '');     // its white inside, lit by the bulb
      cyl(T, 'i_plain', 0, 0, 0.05, 0.035, y + 0.05, y + 0.1, 8, GLOW, 'b');
    }
    A.shade = shade;
  }
}
