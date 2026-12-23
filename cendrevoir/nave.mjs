// Cendrevoir: inside the church of Saint-Val (step 9p). church.mjs builds the shell hollow and hands over the walls
// it wants lined; here: the bare sandstone lining with deep reveals and stained glass, the nave arcades on round piers,
// rib vaults over the nave, aisles, tower hall, choir and apse (quadripartite bays, a radiating apse vault), the tower
// and chancel arches, the floors and sanctuary steps, and the furnishings: pews, pulpit, font, choir stalls, the high
// altar with a carved and gilded retable, iron candle crowns, a votive stand, the sanctuary lamp. Light is baked into
// the vertex colours (unlit materials): daylight through the windows falling off into the church, candle pools.
// Local frame as church.mjs: X along the axis from the tower's west face, Z across (+ south), Y up.
import { CHURCH as C } from './plan.mjs';
import { archPts } from './church.mjs';

const UP = [0, 1, 0], DOWN = [0, -1, 0];

export function buildNave(A, cols, THREE, D, H) {
  const c = C, CH = 'in:eglise', wt = c.wall, { T, bay, XNe, XCe, nw2, Za, cw2, AV, apseA } = D;
  const ah = c.aisle.h, arise = c.aisle.rise, nh = c.nave.h, th2 = T / 2, col = h => H.hexRGB(h), { colBox } = H;
  const W = (X, Y, Z) => [c.x0 + X, Y, c.zc + Z];
  const ASH = col('#c4b8ae'), RIB = col('#d8cabb'), WEB = col('#b8a690'), FLAG = col('#c6bcaa'), OAK = col('#a4805e'), DARK = col('#74583e');
  const GOLD = col('#c8952e'), BRASS = col('#b8923e'), CLOTH = col('#f2efe6'), IRON = col('#2a2724'), WAX = col('#efe6cc');
  const zi = cw2 - wt, zn = nw2 - wt, za = Za - wt;          // inner faces: choir walls, nave (clerestory / arcade), aisle walls
  const XW = T + wt, XE = XNe - wt;                          // the nave's west and east inner faces
  const xs = [XW, T + bay, T + 2 * bay, T + 3 * bay, XE];    // the bay lines (transverse ribs over the piers)

  // ------------------------------------------------ baked light: daylight patches in the windows, candle points
  // WINS: the windows (world quads, inward normal) for the game's light shafts; CANDLES: wick tips (world) for its live flames
  let SANCT = null; const PATCH = [], LAMPS = [], WINS = [], CANDLES = [];
  function shade(v, nx, ny, nz) {
    let day = 0, lamp = 0;
    for (const p of PATCH) {
      const lx = p[0] - v[0], ly = p[1] - v[1], lz = p[2] - v[2], l2 = lx * lx + ly * ly + lz * lz, l = Math.sqrt(l2);
      const cp = (nx * lx + ny * ly + nz * lz) / l, cw = -(p[3] * lx + p[4] * lz) / l;      // the glass scatters: some light leaves it sideways
      if (cp > 0 && cw > -0.1) day += p[5] * cp * (0.3 + 0.7 * Math.max(0, cw)) / (Math.PI * Math.max(l2, 1.2));
    }
    for (const [x, y, z, k] of LAMPS) {
      const lx = x - v[0], ly = y - v[1], lz = z - v[2], l2 = lx * lx + ly * ly + lz * lz, cp = (nx * lx + ny * ly + nz * lz) / Math.sqrt(l2);
      if (cp > 0) lamp += k * cp / Math.max(l2, 0.12);
    }
    const ao = 0.76 + 0.24 * Math.min(1, v[1] / 1.6), amb = 0.62 * ao, d = Math.min(day, 1.2) * 2.6;
    return [amb * 0.92 + d * 1.0 + lamp, amb * 0.9 + d * 0.93 + lamp * 0.74, amb * 0.86 + d * 0.82 + lamp * 0.44];
  }

  // ------------------------------------------------ triangle helpers (local frame) with subdivision for the light
  function triL(m, a, b, cc, cl, face, maxE = 1.3) {
    const e = [[a, b], [b, cc], [cc, a]].map(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
    const k = e.indexOf(Math.max(...e));
    if (e[k] > maxE) {                                        // bisect the longest edge
      const P = [a, b, cc], p = P[k], q = P[(k + 1) % 3], o = P[(k + 2) % 3], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      triL(m, p, mid, o, cl, face, maxE); triL(m, mid, q, o, cl, face, maxE); return;
    }
    A.tri(m, W(...a), W(...b), W(...cc), cl, face, CH);
  }
  const quadL = (m, a, b, cc, d, cl, face, maxE) => { triL(m, a, b, cc, cl, face, maxE); triL(m, a, cc, d, cl, face, maxE); };
  // a box X0..X1, Y0..Y1, Z0..Z1; faces t b x X z Z
  function box(m, X0, Y0, Z0, X1, Y1, Z1, cl, faces = 'tbxXzZ', maxE = 9) {
    if (faces.includes('t')) quadL(m, [X0, Y1, Z0], [X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], cl, UP, maxE);
    if (faces.includes('b')) quadL(m, [X0, Y0, Z0], [X0, Y0, Z1], [X1, Y0, Z1], [X1, Y0, Z0], cl, DOWN, maxE);
    if (faces.includes('x')) quadL(m, [X0, Y0, Z0], [X0, Y1, Z0], [X0, Y1, Z1], [X0, Y0, Z1], cl, [-1, 0, 0], maxE);
    if (faces.includes('X')) quadL(m, [X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [X1, Y0, Z1], cl, [1, 0, 0], maxE);
    if (faces.includes('z')) quadL(m, [X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0], [X1, Y0, Z0], cl, [0, 0, -1], maxE);
    if (faces.includes('Z')) quadL(m, [X0, Y0, Z1], [X0, Y1, Z1], [X1, Y1, Z1], [X1, Y0, Z1], cl, [0, 0, 1], maxE);
  }
  // an upright prism round (X, Z): n sides, radius r0 at Y0 to r1 at Y1; caps 't' / 'b'
  function cyl(m, X, Z, r0, r1, Y0, Y1, n, cl, caps = 't', a0 = 0) {
    for (let k = 0; k < n; k++) {
      const a = a0 + 2 * Math.PI * k / n, b = a0 + 2 * Math.PI * (k + 1) / n, am = (a + b) / 2;
      quadL(m, [X + r0 * Math.cos(a), Y0, Z + r0 * Math.sin(a)], [X + r1 * Math.cos(a), Y1, Z + r1 * Math.sin(a)], [X + r1 * Math.cos(b), Y1, Z + r1 * Math.sin(b)], [X + r0 * Math.cos(b), Y0, Z + r0 * Math.sin(b)], cl, [Math.cos(am), (r0 - r1) / Math.max(1e-3, Y1 - Y0), Math.sin(am)], 9);
      if (caps.includes('t') && r1 > 0) triL(m, [X, Y1, Z], [X + r1 * Math.cos(a), Y1, Z + r1 * Math.sin(a)], [X + r1 * Math.cos(b), Y1, Z + r1 * Math.sin(b)], cl, UP, 9);
      if (caps.includes('b') && r0 > 0) triL(m, [X, Y0, Z], [X + r0 * Math.cos(a), Y0, Z + r0 * Math.sin(a)], [X + r0 * Math.cos(b), Y0, Z + r0 * Math.sin(b)], cl, DOWN, 9);
    }
  }
  // emit a BufferGeometry already placed in world space (lining, extruded walls): face from its normals or given
  function emitWorld(g, m, cl, face = null, maxE = 1.3) {
    const ng = g.index ? g.toNonIndexed() : g, pa = ng.getAttribute('position'), na = ng.getAttribute('normal');
    const L = k => [pa.getX(k) - c.x0, pa.getY(k), pa.getZ(k) - c.zc];
    for (let k = 0; k < pa.count; k += 3) {
      const f = face || [na.getX(k) + na.getX(k + 1) + na.getX(k + 2), na.getY(k) + na.getY(k + 1) + na.getY(k + 2), na.getZ(k) + na.getZ(k + 1) + na.getZ(k + 2)];
      triL(m, L(k), L(k + 1), L(k + 2), cl, f, maxE);
    }
    g.dispose(); if (ng !== g) ng.dispose();
  }
  const toShape = (pts, holes = []) => {
    const s = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
    return s;
  };
  // a frame: u along (ax, az), v up, w along (nx, nz), origin (X, Z) local
  const frame = (X, Z, ax, az, nx, nz) => ({ M: new THREE.Matrix4().set(ax, 0, nx, c.x0 + X, 0, 1, 0, 0, az, 0, nz, c.zc + Z, 0, 0, 0, 1), ax, az, nx, nz });
  const _v = new THREE.Vector3(), at = (F, u, v, w) => { _v.set(u, v, w).applyMatrix4(F.M); return [_v.x - c.x0, _v.y, _v.z - c.zc]; };
  // a wall of thickness w0..w1 whose outline runs from u0 to u1, y0 to y1, with arches cut up from the floor
  function notched(u0, u1, y0, y1, ops) {
    const pts = []; ops = [...ops].sort((a, b) => a.u - b.u);
    if (!(ops[0] && ops[0].u - ops[0].w / 2 <= u0 + 1e-6)) pts.push([u0, y0]);
    for (const o of ops) {
      const h = o.w / 2, a = archPts({ ...o, y0 }).slice(2).reverse();
      if (o.u - h > u0 + 1e-6) pts.push([o.u - h, y0]);
      pts.push(...a);
      if (o.u + h < u1 - 1e-6) pts.push([o.u + h, y0]);
    }
    const last = ops[ops.length - 1];
    if (!(last && last.u + last.w / 2 >= u1 - 1e-6)) pts.push([u1, y0]);
    pts.push([u1, y1], [u0, y1]);
    return pts.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6);
  }
  // a flat panel (outline + holes, in a frame's u, v) at depth w, facing `face`: triangulated with Steiner points on a
  // grid (one-point holes), so the baked light gets even, well-shaped triangles instead of long earcut slivers
  const inPoly = (P, u, v) => { let ins = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ui, vi] = P[i], [uj, vj] = P[j]; if ((vi > v) !== (vj > v) && u < (uj - ui) * (v - vi) / (vj - vi) + ui) ins = !ins; } return ins; };
  const segD = (P, u, v) => { let d = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx, by] = P[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / l2)); d = Math.min(d, Math.hypot(ax + dx * t - u, ay + dy * t - v)); } return d; };
  function panel(F, pts, holes, w, m, cl, face, step = 2.1, vMax = Infinity) {
    const V2 = a => a.map(([u, v]) => new THREE.Vector2(u, Math.min(v, vMax)));
    const contour = V2(pts), hs = holes.filter(h => Math.min(...h.map(p => p[1])) < vMax).map(V2), us = pts.map(p => p[0]), vs = pts.map(p => Math.min(p[1], vMax));
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), stein = [], cP = contour.map(p => [p.x, p.y]), hP = hs.map(h => h.map(p => [p.x, p.y]));
    for (let v = v0 + step * 0.6; v < v1 - step * 0.3; v += step) for (let u = u0 + step * 0.6; u < u1 - step * 0.3; u += step) {
      if (!inPoly(cP, u, v) || hP.some(h => inPoly(h, u, v))) continue;
      if (segD(cP, u, v) < step * 0.4 || hP.some(h => segD(h, u, v) < step * 0.4)) continue;
      stein.push([new THREE.Vector2(u, v)]);
    }
    const allH = [...hs, ...stein], faces = THREE.ShapeUtils.triangulateShape(contour, allH), verts = [...contour, ...allH.flat()];
    for (const [a, b, d] of faces) triL(m, at(F, verts[a].x, verts[a].y, w), at(F, verts[b].x, verts[b].y, w), at(F, verts[d].x, verts[d].y, w), cl, face, 9);
  }
  // a wall slab between depths w0..w1 of a frame: both faces, and the outline's edges (jambs, soffits) facing out of it
  function slab(F, pts, w0, w1, m, cl, vMax = Infinity) {
    const n = [F.nx, 0, F.nz];
    panel(F, pts, [], w0, m, cl, [-n[0], 0, -n[2]], 2.1, vMax); panel(F, pts, [], w1, m, cl, n, 2.1, vMax);
    const ccw = pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + (p[0] * q[1] - q[0] * p[1]); }, 0) > 0 ? 1 : -1;
    for (let k = 0; k < pts.length; k++) {
      const [pu, pv] = pts[k], [qu, qv] = pts[(k + 1) % pts.length], L = Math.hypot(qu - pu, qv - pv);
      if (L < 1e-6 || Math.min(pv, qv) >= vMax) continue;
      const ru = ccw * (qv - pv) / L, rv = -ccw * (qu - pu) / L;                     // outward of the solid
      quadL(m, at(F, pu, Math.min(pv, vMax), w0), at(F, qu, Math.min(qv, vMax), w0), at(F, qu, Math.min(qv, vMax), w1), at(F, pu, Math.min(pv, vMax), w1), cl, [F.ax * ru, rv, F.az * ru], 2.6);
    }
  }

  // ------------------------------------------------ the openings church.mjs walls carry: light patches first
  for (const r of D.lines) for (const op of r.ops) {
    if ((op.o.fill || 'glass') !== 'glass') continue;
    const us = op.poly.map(p => p[0]), vs = op.poly.map(p => p[1]), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
    WINS.push({ q: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => W(...at(r.F, u, v, op.depth - 0.02))), n: [-r.F.nx, -r.F.nz] });
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
      const p = at(r.F, u0 + (i + 0.5) * (u1 - u0) / 2, v0 + (j + 0.5) * (v1 - v0) / 3, op.depth);
      PATCH.push([...p, -r.F.nx, -r.F.nz, (u1 - u0) / 2 * (v1 - v0) / 3 * 0.8]);
    }
  }
  // candle light: the crowns over the nave, the altar candles, the votive stand
  const crowns = [(xs[0] + xs[1]) / 2, (xs[1] + xs[2]) / 2, (xs[2] + xs[3]) / 2, (xs[3] + xs[4]) / 2];
  for (const X of crowns) LAMPS.push([X, 5.4, 0, 0.55]);
  LAMPS.push([XCe - 0.4, 2.2, 0, 0.5], [XCe - 3.2, 3.0, 3.0, 0.08], [T + 3.5 * bay + 0.6, 1.2, -za + 0.9, 0.35]);
  A.shade = shade;

  // ------------------------------------------------ lining: every wall's inside face, reveals, glass, doors
  for (const r of D.lines) {
    const F = r.F, inward = [-F.nx, 0, -F.nz];
    panel(F, r.pts, r.holes, -0.012, 'i_ashlar', ASH, inward, 2.1, r.vMax ?? Infinity);
    for (const op of r.ops) {
      const o = op.o, poly = op.poly;
      for (let k = 0; k < poly.length; k++) {                                // the reveal from the inside face to the glass (or the door)
        if (op.notch && k === 0) continue;
        const [pu, pv] = poly[k], [qu, qv] = poly[(k + 1) % poly.length], L = Math.hypot(qu - pu, qv - pv);
        if (L < 1e-6) continue;
        const lu = -(qv - pv) / L, lv = (qu - pu) / L, e = 0.012, f = [F.ax * lu, lv, F.az * lu];
        quadL('i_ashlar', at(F, pu + lu * e, pv + lv * e, -0.012), at(F, qu + lu * e, qv + lv * e, -0.012), at(F, qu + lu * e, qv + lv * e, op.depth), at(F, pu + lu * e, pv + lv * e, op.depth), ASH, f, 1.3);
      }
      if ((o.fill || 'glass') === 'glass') {
        A.shade = null;                                                       // the glass glows: unlit
        const gg = new THREE.ShapeGeometry(toShape(poly)); gg.translate(0, 0, op.depth - 0.015); gg.applyMatrix4(F.M); emitWorld(gg, 'i_stain', [1, 1, 1], inward, 4);
        A.shade = shade;
        const n = o.mullions ?? (o.w > 1.9 ? 1 : 0), top = o.kind === 'pointed' ? o.ys + (o.ya - o.ys) * 0.35 : o.ys, w0 = op.depth - 0.12, w1 = op.depth - 0.015;
        const bar = (u0, v0, u1, v1, bw) => {                                 // a stone bar seen from inside: its face and two sides
          const L = Math.hypot(u1 - u0, v1 - v0), pu = -(v1 - v0) / L * bw / 2, pv = (u1 - u0) / L * bw / 2;
          const q = [[u0 - pu, v0 - pv], [u1 - pu, v1 - pv], [u1 + pu, v1 + pv], [u0 + pu, v0 + pv]];
          quadL('i_ashlar', ...q.map(([u, v]) => at(F, u, v, w0)), ASH, inward, 9);
          for (const [i, j, s] of [[0, 1, -1], [3, 2, 1]]) quadL('i_ashlar', at(F, ...q[i], w0), at(F, ...q[j], w0), at(F, ...q[j], w1), at(F, ...q[i], w1), ASH, [F.ax * (s * pu), s * pv, F.az * (s * pu)], 9);
        };
        for (let k = 1; k <= n; k++) {
          const u = o.u - o.w / 2 + o.w * k / (n + 1);
          bar(u, o.y0, u, top, 0.16);
          if (o.kind === 'pointed') { bar(u, top, u - o.w / (n + 1) * 0.42, o.ya - (o.ya - o.ys) * 0.12, 0.13); bar(u, top, u + o.w / (n + 1) * 0.42, o.ya - (o.ya - o.ys) * 0.12, 0.13); }
        }
        if (o.transom) bar(o.u - o.w / 2, o.transom, o.u + o.w / 2, o.transom, 0.14);
      } else if (o.fill === 'door') {                                         // a door's inside: oak boards (unless open), the tympanum's back
        const h = o.w / 2;
        if (!o.open) quadL('i_oak', at(F, o.u - h, Math.max(o.y0, 0), op.depth - 0.012), at(F, o.u + h, Math.max(o.y0, 0), op.depth - 0.012), at(F, o.u + h, o.door, op.depth - 0.012), at(F, o.u - h, o.door, op.depth - 0.012), OAK, inward, 1.3);
        const ty = poly.map(([u, v]) => [u, Math.max(v, o.door)]).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6);
        const tg = new THREE.ShapeGeometry(toShape(ty)); tg.translate(0, 0, op.depth - 0.012); tg.applyMatrix4(F.M); emitWorld(tg, 'i_ashlar', ASH, inward, 1.3);
        if (o.trumeau) box('i_ashlar', wt - 0.11, 0, o.u - th2 - 0.3, wt - 0.09, o.door, o.u - th2 + 0.3, ASH, 'X');   // the trumeau's inner face
      }
    }
  }

  // ------------------------------------------------ the tower arch, the arcades, the chancel arch (both faces inside)
  const towerArch = { u: 0, w: 5.6, ys: 7.4, ya: 11.4, kind: 'pointed' };
  { const F = frame(T - wt, th2, 0, -1, 1, 0); const o = { ...towerArch, u: th2 }; slab(F, notched(0, T, 0, nh, [o]), 0, 2 * wt, 'i_ashlar', ASH, 24); }
  const capY = 7.0, arc = [], piers = [T + bay, T + 2 * bay, T + 3 * bay], pr = 0.62;
  for (let i = 0; i < 4; i++) { const a = i ? piers[i - 1] + 0.6 : XW, b = i < 3 ? piers[i] - 0.6 : XE; arc.push({ u: (a + b) / 2, w: b - a, ys: capY, ya: 11.0, kind: 'pointed' }); }
  for (const sd of [-1, 1]) {
    const F = sd > 0 ? frame(0, zn, 1, 0, 0, 1) : frame(0, -zn, 1, 0, 0, -1);
    slab(F, notched(XW, XE, 0, ah + arise - 0.4, arc), 0, wt, 'i_ashlar', ASH);
  }
  const chancel = { u: 0, w: 9.4, ys: 13.5, ya: 21.0, kind: 'pointed' };
  { const F = frame(XE, nw2, 0, -1, 1, 0); const o = { ...chancel, u: nw2 }; slab(F, notched(0, 2 * nw2, 0, nh, [o]), 0, wt, 'i_ashlar', ASH, 24); }

  // ------------------------------------------------ round piers with bases and capitals, vaulting shafts, wall responds
  for (const X of piers) for (const sd of [-1, 1]) {
    const Z = sd * (zn + wt / 2);
    cyl('i_ashlar', X, Z, 0.86, 0.86, 0, 0.42, 8, ASH, 't', Math.PI / 8);            // octagonal plinth
    cyl('i_ashlar', X, Z, 0.74, 0.66, 0.42, 0.62, 12, ASH, '');                       // moulded base
    cyl('i_ashlar', X, Z, pr, pr, 0.62, capY - 0.42, 12, ASH, '');
    cyl('i_ashlar', X, Z, pr, 0.84, capY - 0.42, capY - 0.12, 12, RIB, '');            // capital bell
    cyl('i_ashlar', X, Z, 0.9, 0.9, capY - 0.12, capY, 8, RIB, 'tb', Math.PI / 8);   // abacus
    cols.push({ t: 'cyl', c: [c.x0 + X, 3.5, c.zc + Z], r: 0.86, hh: 3.8, tag: 'pier' });
  }
  for (const X of [XW + 0.15, ...piers, XE - 0.15]) for (const sd of [-1, 1]) {            // shafts up the nave walls to the vault
    const Z = sd * (zn - 0.12), y0 = piers.includes(X) ? capY : 0;
    cyl('i_ashlar', X, Z, 0.15, 0.15, y0, 17.3, 8, ASH, '');
    cyl('i_ashlar', X, Z, 0.15, 0.24, 17.3, 17.5, 8, RIB, 't');
  }
  for (let i = 1; i < 4; i++) for (const sd of [-1, 1]) {                                 // half-columns on the aisle walls
    const X = T + i * bay, Z = sd * (za - 0.05);
    cyl('i_ashlar', X, Z, 0.3, 0.3, 0.3, 6.8, 8, ASH, ''); cyl('i_ashlar', X, Z, 0.3, 0.42, 6.8, 7.0, 8, RIB, 't');
    cyl('i_ashlar', X, Z, 0.4, 0.4, 0, 0.3, 8, ASH, 't');
  }
  // string course over the arcades (the base of the clerestory)
  for (const sd of [-1, 1]) box('i_ashlar', XW, 16.2, sd > 0 ? zn - 0.18 : -zn, XE, 16.45, sd > 0 ? zn : -zn + 0.18, RIB, 'tbzZ', 3);

  // ------------------------------------------------ vaults: sandstone webs (laid in courses), paler sandstone ribs, a boss at each crown
  const gOf = R => t => { t = Math.min(1, Math.max(0, t)); return R <= 1.0001 ? Math.sqrt(1 - t * t) : Math.sqrt(R * R - (t + R - 1) ** 2) / Math.sqrt(2 * R - 1); };
  function sector(Ac, Bc, Cc, V, nS = 5, nR = 3) {
    const P = (s, r) => { const x = (Ac[0] + (Bc[0] - Ac[0]) * s) * (1 - r) + Cc[0] * r, z = (Ac[1] + (Bc[1] - Ac[1]) * s) * (1 - r) + Cc[1] * r; return [x, V.y + V.rise * V.g(Math.abs(2 * s - 1) * (1 - r)), z]; };
    for (let i = 0; i < nS; i++) for (let j = 0; j < nR; j++) {
      const s0 = i / nS, s1 = (i + 1) / nS, r0 = j / nR, r1 = (j + 1) / nR;
      triL('i_ashlar', P(s0, r0), P(s1, r0), P(s1, r1), WEB, DOWN, 3);
      triL('i_ashlar', P(s0, r0), P(s1, r1), P(s0, r1), WEB, DOWN, 3);
    }
  }
  function rib(f, n = 6, w = 0.26, dep = 0.24) {           // f(t) -> [X, Y, Z] along the rib's top (the web)
    const pts = Array.from({ length: n + 1 }, (_, k) => f(k / n));
    for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[k + 1], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, px = -dz / L * w / 2, pz = dx / L * w / 2;
      const S = (p, s, y) => [p[0] + px * s, p[1] + y, p[2] + pz * s];
      quadL('i_ashlar', S(a, -1, -dep), S(b, -1, -dep), S(b, 1, -dep), S(a, 1, -dep), RIB, DOWN, 9);
      quadL('i_ashlar', S(a, -1, 0.03), S(b, -1, 0.03), S(b, -1, -dep), S(a, -1, -dep), RIB, [-px, 0, -pz], 9);
      quadL('i_ashlar', S(a, 1, 0.03), S(b, 1, 0.03), S(b, 1, -dep), S(a, 1, -dep), RIB, [px, 0, pz], 9);
    }
  }
  const boss = (X, Y, Z, r = 0.34) => { cyl('i_ashlar', X, Z, r, r * 0.7, Y - 0.32, Y - 0.05, 8, GOLD, 'b'); };
  // a vault over the polygon `corners` (X, Z) with its keystone at K; transverse: ribs along the sides too
  function vault(corners, K, V, sideRibs) {
    const n = corners.length;
    for (let k = 0; k < n; k++) sector(corners[k], corners[(k + 1) % n], K, V);
    for (const p of corners) rib(t => [p[0] + (K[0] - p[0]) * t, V.y + V.rise * V.g(1 - t), p[1] + (K[1] - p[1]) * t]);
    for (const k of sideRibs) { const a = corners[k], b = corners[(k + 1) % n]; rib(t => [a[0] + (b[0] - a[0]) * t, V.y + V.rise * V.g(Math.abs(2 * t - 1)), a[1] + (b[1] - a[1]) * t], 10, 0.3, 0.28); }
    boss(K[0], V.y + V.rise, K[1]);
  }
  const NAVE = { y: 17.5, rise: 6.1, g: gOf(1.0) }, AISLE = { y: capY, rise: 4.2, g: gOf(1.3) }, TOWER = { y: 7.4, rise: 4.2, g: gOf(1.3) }, CHOIR = { y: 16, rise: 6.3, g: gOf(1.3) };
  for (let i = 0; i < 4; i++) {
    const x0 = xs[i], x1 = xs[i + 1], xm = (x0 + x1) / 2;
    vault([[x0, -zn], [x1, -zn], [x1, zn], [x0, zn]], [xm, 0], NAVE, i === 3 ? [1, 3] : [3]);
    for (const sd of [-1, 1]) { const zm = sd * (zn + wt + za) / 2; vault([[x0, sd * (zn + wt)], [x1, sd * (zn + wt)], [x1, sd * za], [x0, sd * za]], [xm, zm], AISLE, i === 3 ? [1, 3] : [3]); }
  }
  vault([[wt, -th2 + wt], [T - wt, -th2 + wt], [T - wt, th2 - wt], [wt, th2 - wt]], [T / 2, 0], TOWER, []);
  // the choir: two bays, then the last bay and the apse under one radiating vault keyed at the apse centre
  const inner = k => { const am = (apseA[k] + apseA[k + 1]) / 2; return [Math.cos(am), Math.sin(am), Math.cos(am) * AV[k][0] + Math.sin(am) * AV[k][1] - wt]; };
  const meet = (a, b) => { const det = a[0] * b[1] - a[1] * b[0]; return [(a[2] * b[1] - a[1] * b[2]) / det, (a[0] * b[2] - a[2] * b[0]) / det]; };
  const side = [0, 1, zi], sideN = [0, -1, zi], ci = [meet(side, inner(0)), meet(inner(0), inner(1)), meet(inner(1), inner(2)), meet(inner(2), sideN)];
  const xc2 = XNe + 2 * bay;
  for (let i = 0; i < 2; i++) { const x0 = XNe + i * bay, x1 = x0 + bay; vault([[x0, -zi], [x1, -zi], [x1, zi], [x0, zi]], [(x0 + x1) / 2, 0], CHOIR, i ? [1] : [1, 3]); }
  vault([[xc2, zi], ...ci, [xc2, -zi]], [XCe, 0], CHOIR, []);

  // ------------------------------------------------ floors: stone flags; the choir two steps up, the sanctuary one more
  const yC = 0.3, yS = 0.45, xS = XCe - 2.6;
  quadL('i_flags', [wt, 0, -th2 + wt], [wt, 0, th2 - wt], [XW, 0, th2 - wt], [XW, 0, -th2 + wt], FLAG, UP, 2.4);
  quadL('i_flags', [XW, 0, -za], [XW, 0, za], [XE, 0, za], [XE, 0, -za], FLAG, UP, 2.4);
  quadL('i_flags', [XE, 0, -chancel.w / 2], [XE, 0, chancel.w / 2], [XNe, 0, chancel.w / 2], [XNe, 0, -chancel.w / 2], FLAG, UP);
  box('i_flags', XNe, 0, -zi, XNe + 0.35, 0.15, zi, FLAG, 'tx', 2.4);
  box('i_flags', XNe + 0.35, 0, -zi, xS, yC, zi, FLAG, 'tx', 2.4);
  box('i_flags', xS, 0, -zi, XCe, yS, zi, FLAG, 'tx', 2.4);
  for (let k = 0; k < 4; k++) { const p = k ? ci[k - 1] : [XCe, zi], q = ci[k]; triL('i_flags', [XCe, yS, 0], [p[0], yS, p[1]], [q[0], yS, q[1]], FLAG, UP); }
  triL('i_flags', [XCe, yS, 0], [ci[3][0], yS, ci[3][1]], [XCe, yS, -zi], FLAG, UP);
  colBox(cols, c.x0 + XNe + 0.175, c.zc, 1, 0, 0.175, zi, -0.2, 0.15, 'choir step');
  colBox(cols, c.x0 + (XNe + 0.35 + XCe + 5.4) / 2, c.zc, 1, 0, (XCe + 5.4 - XNe - 0.35) / 2, zi, -0.2, yC, 'choir floor');
  colBox(cols, c.x0 + (xS + XCe + 5.4) / 2, c.zc, 1, 0, (XCe + 5.4 - xS) / 2, zi, -0.2, yS, 'sanctuary');

  // ------------------------------------------------ the walls' colliders (the shell is hollow)
  const wallC = (X0, X1, Z0, Z1, y1, tag) => colBox(cols, c.x0 + (X0 + X1) / 2, c.zc + (Z0 + Z1) / 2, 1, 0, (X1 - X0) / 2, (Z1 - Z0) / 2, -0.3, y1, tag);
  for (const sd of [-1, 1]) {
    wallC(T - wt, XW, sd > 0 ? towerArch.w / 2 : -th2, sd > 0 ? th2 : -towerArch.w / 2, nh, 'tower arch');
    wallC(T, XW, sd > 0 ? th2 : -za, sd > 0 ? za : -th2, nh, 'nave west wall');
    wallC(T, XNe, sd > 0 ? za : -Za, sd > 0 ? Za : -za, ah, 'aisle wall');
    wallC(XE, XNe, sd > 0 ? chancel.w / 2 : -za, sd > 0 ? za : -chancel.w / 2, nh, 'chancel wall');
  }

  // ------------------------------------------------ pews: two blocks either side of the centre walk, facing the altar
  const SEATS = [];                                                                             // somewhere to sit (seats.mjs)
  const pew = (X0, Z0, Z1) => {
    const sd = Math.sign(Z0 + Z1);
    box('i_oak', X0 + 0.04, 0.42, Z0, X0 + 0.44, 0.46, Z1, OAK, 'tbX', 2);                     // seat
    box('i_oak', X0, 0.18, Z0, X0 + 0.05, 0.94, Z1, OAK, 'xXt', 2);                            // back, its book ledge behind
    box('i_oak', X0 - 0.2, 0.74, Z0, X0, 0.77, Z1, OAK, 'tbx', 2);
    box('i_oak', X0 + 0.52, 0.06, Z0 + 0.05 * sd, X0 + 0.68, 0.16, Z1 - 0.05 * sd, DARK, 'txX', 2);   // kneeler (the row in front's)
    for (const Z of [Z0, Z1]) box('i_oak', X0 - 0.22, 0, Z - 0.03, X0 + 0.5, 1.0, Z + 0.03, DARK, 'tbxXzZ', 2);   // bench ends
    colBox(cols, c.x0 + X0 + 0.24, c.zc + (Z0 + Z1) / 2, 1, 0, 0.36, Math.abs(Z1 - Z0) / 2, 0, 0.94, 'pew');
    SEATS.push({ p: [c.x0 + X0 + 0.24, c.zc + (Z0 + Z1) / 2], y: 0, h: 0.46, face: [1, 0], half: Math.abs(Z1 - Z0) / 2 - 0.35, kind: 'pew' });
  };
  const rows = 15, pulpitX = piers[1], stairX0 = pulpitX + 0.7, stairX1 = stairX0 + 1.75;
  for (let r = 0; r < rows; r++) {
    const X0 = XW + 2.3 + r * 0.95;
    pew(X0, 1.0, 4.4);
    pew(X0, -1.0, X0 + 0.7 > stairX0 - 0.3 && X0 - 0.25 < stairX1 + 0.2 ? -3.2 : -4.4);
  }
  // ------------------------------------------------ the pulpit on the north pier: a hexagonal tub on a stem, stair, sounding board
  {
    const X = pulpitX, Z = -(zn - 0.45), y = 2.4;
    cyl('i_oak', X, Z, 0.22, 0.22, 0, y - 0.3, 6, OAK, '');
    cyl('i_oak', X, Z, 0.22, 0.62, y - 0.3, y, 6, OAK, 'b');
    cyl('i_oak', X, Z, 0.62, 0.62, y, y + 1.05, 6, OAK, 't');
    cyl('i_oak', X, Z, 0.68, 0.68, y + 1.05, y + 1.15, 6, DARK, 't');                       // book rest rim
    box('i_oak', X - 0.5, y + 1.15, -zn + 0.05, X + 0.5, y + 2.9, -zn + 0.12, OAK, 'Z', 2);   // back board on the pier
    cyl('i_oak', X, Z + 0.05, 0.95, 0.95, y + 2.9, y + 3.15, 6, DARK, 'tb');                 // sounding board
    cyl('i_oak', X, Z + 0.05, 0.25, 0.0, y + 3.15, y + 3.8, 6, GOLD, '');
    for (let k = 0; k < 7; k++) {                                                           // the stair, east of the pier
      const x0 = stairX1 - (k + 1) * 0.25, h = (k + 1) * y / 7;
      box('i_oak', x0, h - 0.06, Z + 0.15, x0 + 0.25, h, Z + 0.85, OAK, 'tX', 2);
    }
    box('i_oak', stairX0, 0, Z + 0.85, stairX1, 0.05, Z + 0.9, DARK, 'Z', 2);
    for (let k = 0; k <= 7; k++) { const x = stairX1 - k * 0.25; box('i_oak', x - 0.03, k * y / 7, Z + 0.85, x + 0.03, k * y / 7 + 0.95, Z + 0.91, DARK, 'xXzZ', 2); }
    cols.push({ t: 'cyl', c: [c.x0 + X, 1.6, c.zc + Z], r: 0.62, hh: 1.9, tag: 'pulpit' });
    colBox(cols, c.x0 + (stairX0 + stairX1) / 2, c.zc + Z + 0.5, 1, 0, (stairX1 - stairX0) / 2, 0.4, 0, y, 'pulpit stair');
  }
  // ------------------------------------------------ the font, by the south door: octagonal bowl, stem, wooden cover
  {
    const X = T + 0.75 * bay, Z = za - 2.2;
    cyl('i_ashlar', X, Z, 0.55, 0.55, 0, 0.16, 8, ASH, 't', Math.PI / 8);
    cyl('i_ashlar', X, Z, 0.24, 0.24, 0.16, 0.66, 8, ASH, '', Math.PI / 8);
    cyl('i_ashlar', X, Z, 0.3, 0.62, 0.66, 0.84, 8, ASH, 'b', Math.PI / 8);
    cyl('i_ashlar', X, Z, 0.62, 0.62, 0.84, 1.04, 8, RIB, 't', Math.PI / 8);
    cyl('i_oak', X, Z, 0.58, 0.0, 1.04, 1.6, 8, OAK, 'b', Math.PI / 8);
    cyl('i_plain', X, Z, 0.04, 0.0, 1.6, 1.78, 6, BRASS, '');
    cols.push({ t: 'cyl', c: [c.x0 + X, 0.55, c.zc + Z], r: 0.62, hh: 0.55, tag: 'font' });
  }
  // ------------------------------------------------ candle crowns: iron rings on chains from the vault bosses
  for (const X of crowns) {
    const Y = 5.2, R = 0.95, n = 12;
    for (let k = 0; k < n; k++) {
      const a = 2 * Math.PI * k / n, b = 2 * Math.PI * (k + 1) / n, P = (r, aa, y) => [X + r * Math.cos(aa), y, r * Math.sin(aa)];
      quadL('i_plain', P(R, a, Y), P(R, b, Y), P(R, b, Y + 0.12), P(R, a, Y + 0.12), IRON, [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)], 9);
      quadL('i_plain', P(R - 0.02, a, Y + 0.12), P(R - 0.02, b, Y + 0.12), P(R - 0.02, b, Y), P(R - 0.02, a, Y), IRON, [-Math.cos((a + b) / 2), 0, -Math.sin((a + b) / 2)], 9);
      const [cx, , cz] = P(R, a, Y);
      cyl('i_plain', cx, cz, 0.025, 0.025, Y + 0.12, Y + 0.36, 5, WAX, 't');
      A.shade = null; cyl('i_plain', cx, cz, 0.012, 0.0, Y + 0.37, Y + 0.45, 4, [1.0, 0.82, 0.42], ''); A.shade = shade;
      CANDLES.push([c.x0 + cx, Y + 0.37, c.zc + cz, 0.075]);
    }
    for (const a of [0, 2 * Math.PI / 3, 4 * Math.PI / 3]) { const x1 = X + R * Math.cos(a), z1 = R * Math.sin(a);
      quadL('i_plain', [x1 - 0.01, Y + 0.12, z1], [X - 0.01, Y + 1.4, 0], [X + 0.01, Y + 1.4, 0], [x1 + 0.01, Y + 0.12, z1], IRON, [Math.cos(a), 0.3, Math.sin(a)], 9); }
    box('i_plain', X - 0.012, Y + 1.4, -0.012, X + 0.012, NAVE.y + NAVE.rise - 0.3, 0.012, IRON, 'xXzZ', 20);
  }
  // ------------------------------------------------ the votive stand in the north aisle: tiers of night lights
  {
    const X0 = T + 3.5 * bay, Z0 = -za + 0.5;
    box('i_plain', X0, 0, Z0, X0 + 1.3, 0.75, Z0 + 0.5, IRON, 'xXzZ', 2);
    for (let t = 0; t < 3; t++) {
      const y = 0.78 + t * 0.14, z0 = Z0 + 0.05 + (2 - t) * 0.0, z1 = Z0 + 0.45 - t * 0.12;
      box('i_plain', X0, y - 0.03, z0, X0 + 1.3, y, z1, IRON, 'tZ', 2);
      for (let k = 0; k < 8; k++) { const x = X0 + 0.1 + k * 0.155, z = z1 - 0.07;
        box('i_plain', x - 0.03, y, z - 0.03, x + 0.03, y + 0.05, z + 0.03, col('#a8202a'), 'tZx', 2);
        A.shade = null; box('i_plain', x - 0.006, y + 0.05, z - 0.006, x + 0.006, y + 0.085, z + 0.006, [1.0, 0.8, 0.4], 'tzZxX', 2); A.shade = shade;
        CANDLES.push([c.x0 + x, y + 0.055, c.zc + z, 0.045]); }
    }
    colBox(cols, c.x0 + X0 + 0.65, c.zc + Z0 + 0.25, 1, 0, 0.65, 0.25, 0, 1.2, 'votive stand');
  }
  // ------------------------------------------------ choir stalls: two ranks of oak seats with high backs and a canopy
  for (const sd of [-1, 1]) {
    const x0 = XNe + 0.9, x1 = XNe + 2 * bay - 0.8, zb = sd * (zi - 0.05), zs = sd * (zi - 0.62), zd = sd * (zi - 1.45), Z = (a, b) => [Math.min(a, b), Math.max(a, b)];
    let [a, b] = Z(zb - sd * 0.08, zb); box('i_oak', x0, yC, a, x1, 3.2, b, OAK, 'tzZ', 2);                       // back panelling
    [a, b] = Z(zb, sd * (zi - 0.75)); box('i_oak', x0, 3.0, a, x1, 3.3, b, DARK, 'tbzZxX', 2);                      // canopy cornice
    [a, b] = Z(zb, zs); box('i_oak', x0, yC, a, x1, yC + 0.45, b, OAK, 'tzZ', 2);                                   // seats
    for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / 12) { [a, b] = Z(zb, zs - sd * 0.05); box('i_oak', x - 0.03, yC, a, x + 0.03, yC + 1.05, b, DARK, 'tzZxX', 2); }
    [a, b] = Z(zd, zd + sd * 0.06); box('i_oak', x0, yC, a, x1, yC + 0.95, b, OAK, 'tzZ', 2);                       // desk front
    [a, b] = Z(zd + sd * 0.06, zd + sd * 0.4); box('i_oak', x0, yC + 0.9, a, x1, yC + 0.95, b, DARK, 'tbzZ', 2);    // book desk
    colBox(cols, c.x0 + (x0 + x1) / 2, c.zc + sd * (zi - 0.75), 1, 0, (x1 - x0) / 2, 0.75, 0, 1.4, 'choir stalls');
    for (let i = 0; i < 12; i++) SEATS.push({ p: [c.x0 + x0 + (i + 0.5) * (x1 - x0) / 12, c.zc + sd * (zi - 0.36)], y: yC, h: 0.45, face: [0, -sd], half: 0, kind: 'choir stall' });
  }
  // ------------------------------------------------ the high altar and its retable (a carved, gilded Alsace altarpiece)
  {
    const X = XCe - 0.4, y = yS;
    box('i_ashlar', X - 0.5, y, -1.3, X + 0.5, y + 1.0, 1.3, RIB, 'txXzZ', 1.3);
    box('i_plain', X - 0.56, y + 1.0, -1.36, X + 0.56, y + 1.03, 1.36, CLOTH, 'tbxXzZ', 2);
    box('i_plain', X - 0.565, y + 0.55, -1.36, X - 0.56, y + 1.0, 1.36, CLOTH, 'x', 2);                               // frontal hanging
    for (const z of [-1.0, -0.6, -0.2, 0.2, 0.6, 1.0]) {
      const zz = Math.abs(z) < 0.3 ? null : z; if (zz === null) continue;
      cyl('i_plain', X + 0.3, z, 0.07, 0.04, y + 1.03, y + 1.5, 6, BRASS, 't');
      cyl('i_plain', X + 0.3, z, 0.03, 0.03, y + 1.5, y + 1.75, 5, WAX, 't');
      A.shade = null; cyl('i_plain', X + 0.3, z, 0.014, 0.0, y + 1.76, y + 1.86, 4, [1.0, 0.82, 0.42], ''); A.shade = shade;
      CANDLES.push([c.x0 + X + 0.3, y + 1.76, c.zc + z, 0.09]);
    }
    box('i_plain', X + 0.28, y + 1.03, -0.02, X + 0.32, y + 1.9, 0.02, GOLD, 'xXzZt', 2);                              // crucifix
    box('i_plain', X + 0.28, y + 1.62, -0.22, X + 0.32, y + 1.66, 0.22, GOLD, 'xXzZtb', 2);
    // the retable: a shrine with three carved figures under canopies, painted wings, a predella, the openwork crest
    const R0 = X + 0.7, R1 = X + 1.0, yb = y + 1.15;
    box('i_oak', R0, y, -1.5, R1, yb, 1.5, DARK, 'tx', 2);                                                            // predella
    box('i_plain', R0 - 0.01, yb, -1.4, R0, yb + 2.6, 1.4, col('#1e2e5a'), 'x', 2);                                     // the shrine's blue ground
    for (const z of [-0.85, 0, 0.85]) {                                                                                 // three gilded figures
      const h = z === 0 ? 2.1 : 1.8;
      box('i_plain', R0 - 0.2, yb + 0.1, z - 0.22, R0 - 0.02, yb + 0.1 + h * 0.78, z + 0.22, GOLD, 'txzZ', 2);
      box('i_plain', R0 - 0.18, yb + 0.1 + h * 0.78, z - 0.1, R0 - 0.04, yb + 0.1 + h, z + 0.1, col('#d8b48a'), 'txzZ', 2);
      box('i_plain', R0 - 0.25, yb + 2.35, z - 0.36, R0, yb + 2.6, z + 0.36, GOLD, 'bxzZ', 2);                          // canopy
    }
    for (const z of [-1.42, -0.42, 0.42, 1.42]) box('i_plain', R0 - 0.06, yb, z - 0.04, R0, yb + 2.6, z + 0.04, GOLD, 'xzZ', 2);   // gilt frame
    box('i_plain', R0 - 0.06, yb + 2.6, -1.45, R1, yb + 2.75, 1.45, GOLD, 'txb', 2);
    for (const sd of [-1, 1]) {                                                                                        // open wings, painted
      const z0 = sd * 1.45, z1 = sd * 2.75, [a, b] = z0 < z1 ? [z0, z1] : [z1, z0];
      box('i_plain', R0 + 0.05, yb, a, R0 + 0.09, yb + 2.6, b, col('#7a2a24'), 'x', 2);
      for (const yy of [yb + 0.3, yb + 1.4]) box('i_plain', R0 + 0.045, yy, a + 0.12, R0 + 0.05, yy + 0.95, b - 0.12, col('#3c5a8a'), 'x', 2);
      box('i_plain', R0 + 0.04, yb, sd > 0 ? b - 0.06 : a, R0 + 0.1, yb + 2.6, sd > 0 ? b : a + 0.06, GOLD, 'xzZ', 2);
    }
    for (const [z, h] of [[0, 2.6], [-0.85, 1.7], [0.85, 1.7]]) {                                                      // the crest: gilt spires
      box('i_plain', R0 - 0.04, yb + 2.75, z - 0.06, R0 + 0.04, yb + 2.75 + h, z + 0.06, GOLD, 'xXzZ', 2);
      cyl('i_plain', R0, z, 0.16, 0.0, yb + 2.75 + h * 0.55, yb + 2.75 + h + 0.2, 4, GOLD, '', Math.PI / 4);
    }
    colBox(cols, c.x0 + X + 0.2, c.zc, 1, 0, 0.8, 1.5, y, y + 1.2, 'high altar');
    // the sanctuary lamp: red glass in a brass cage on a chain
    const lx = XCe - 3.2, lz = 3.0;
    box('i_plain', lx - 0.006, 3.4, lz - 0.006, lx + 0.006, CHOIR.y + 4.5, lz + 0.006, BRASS, 'xXzZ', 20);
    cyl('i_plain', lx, lz, 0.14, 0.1, 3.0, 3.4, 6, BRASS, 'b');
    A.shade = null; cyl('i_plain', lx, lz, 0.07, 0.07, 3.05, 3.25, 6, [0.85, 0.12, 0.1], 't'); A.shade = shade;
    SANCT = [c.x0 + lx, 3.15, c.zc + lz];
  }
  // ------------------------------------------------ holy water stoups by the doors, the lectern
  for (const sd of [-1, 1]) { const Z = sd * (th2 - wt - 0.2); cyl('i_ashlar', wt + 0.6, Z, 0.08, 0.22, 0.75, 0.95, 8, RIB, 't'); cyl('i_ashlar', wt + 0.6, Z, 0.06, 0.06, 0, 0.75, 6, ASH, ''); }
  {
    const X = XE - 1.4, Z = 3.6;
    cyl('i_plain', X, Z, 0.2, 0.05, 0, 0.15, 6, BRASS, 't'); cyl('i_plain', X, Z, 0.04, 0.04, 0.15, 1.1, 6, BRASS, '');
    quadL('i_plain', [X - 0.25, 1.1, Z - 0.3], [X - 0.25, 1.1, Z + 0.3], [X + 0.12, 1.32, Z + 0.3], [X + 0.12, 1.32, Z - 0.3], BRASS, [-0.5, 1, 0], 9);
    quadL('i_plain', [X - 0.2, 1.13, Z - 0.22], [X - 0.2, 1.13, Z + 0.22], [X + 0.08, 1.3, Z + 0.22], [X + 0.08, 1.3, Z - 0.22], CLOTH, [-0.5, 1, 0], 9);
    cols.push({ t: 'cyl', c: [c.x0 + X, 0.6, c.zc + Z], r: 0.2, hh: 0.6, tag: 'lectern' });
  }
  A.shade = null;

  // ------------------------------------------------ what the game needs: the room, the floor, the west portal's four leaves
  const xd = wt - 0.1, h = 5.6, pw = 2.6, tr = 0.3, ow = pw - tr;          // door plane; each opening beside the trumeau
  const hinge = Z => [c.x0 + xd, 0, c.zc + Z];
  return { id: 'eglise', name: 'Eglise Saint-Val', floor: 0, church: true, seats: SEATS, windows: WINS, candles: CANDLES, sanct: SANCT, flames: LAMPS.map(([x, y, z, k]) => [c.x0 + x, y, c.zc + z, k]),
    rect: [c.x0 + wt, c.zc - za, c.x0 + XCe + 5.4, c.zc + za],
    leaf: { door: 'eglise', hinge: hinge(-pw), w: ow, h, along: [0, 1], inward: [1, 0], col: col('#4a3524'), glass: null, bell: false, plank: true,
      pair: [{ hinge: hinge(-pw), along: [0, 1], w: ow / 2 }, { hinge: hinge(-tr), along: [0, -1], w: ow / 2 }, { hinge: hinge(tr), along: [0, 1], w: ow / 2 }, { hinge: hinge(pw), along: [0, -1], w: ow / 2 }] } };
}
