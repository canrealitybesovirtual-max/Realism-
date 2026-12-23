// Cendrevoir: the parish church of Saint-Val, built from its spec in plan.mjs (CHURCH).
// A late-Gothic Alsace hall-and-basilica church in pink Vosges sandstone: a west porch tower with angle
// buttresses, a rose and a belfry, an octagon and a stone spire with crockets; a basilican nave with
// lean-to aisles, buttresses, pinnacles and flying buttresses; a narrower, lower choir with a five-sided
// apse; steep roofs of glazed tiles. Every wall with an opening is a real solid (the reveals have depth),
// the glass, louvres and doors sit in the opening. Local frame: X along the axis from the tower's west
// face (0) to the east, Z across (+ south), Y up; world = (x0 + X, Y, zc + Z).
import { CHURCH as C, churchDims, turretStair } from './plan.mjs';

const UP = [0, 1, 0], DOWN = [0, -1, 0], WHITE = [1, 1, 1];

// an opening's outline in its wall's (u, v): `round`, `rect` or pointed (two arcs struck from the springing line)
export function archPts(o, n = 7) {           // opening outline (u, v), counter-clockwise
  const { u, w, y0, ys, kind } = o, h = w / 2, pts = [[u - h, y0], [u + h, y0], [u + h, ys]];
  if (kind === 'round') for (let k = 1; k <= n * 2; k++) { const t = Math.PI * k / (n * 2); pts.push([u + h * Math.cos(t), ys + h * Math.sin(t)]); }
  else if (kind === 'rect') pts.push([u - h, ys]);
  else {                                  // pointed (two arcs struck from the springing line)
    const rise = o.ya - ys, R = (h * h + rise * rise) / w, ta = Math.acos((R - h) / R);
    for (let k = 1; k <= n; k++) { const t = ta * k / n; pts.push([u + h - R + R * Math.cos(t), ys + R * Math.sin(t)]); }
    for (let k = n - 1; k >= 0; k--) { const t = ta * k / n; pts.push([u - h + R - R * Math.cos(t), ys + R * Math.sin(t)]); }
  }
  if (kind !== 'rect') pts.push([u - h, ys]);
  return pts;
}

export function buildChurch(A, cols, THREE, H, c = C) {
  const D = churchDims(c), { T, nb, bay, XNe, XCe, nw2, Za, cw2, naveRidge, choirRidge, towerTop, octTop, apseA, AV } = D;
  const { colBox } = H, wt = c.wall, hollow = !!H.hollow, lines = [];   // hollow: the inside is built by nave.mjs (step 9p); lines = the walls it lines
  const W = (X, Y, Z) => [c.x0 + X, Y, c.zc + Z];
  const S = 'sandstone', ROOF = 'glaze', tint = k => [k, k * 0.985, k * 0.97];
  const colWall = tint(1), colTrim = tint(1.08), colDark = tint(0.86);
  const tri = (m, a, b, cc, col = colWall, face = null) => A.tri(m, W(...a), W(...b), W(...cc), col, face);
  const quad = (m, a, b, cc, d, col = colWall, face = null) => { tri(m, a, b, cc, col, face); tri(m, a, cc, d, col, face); };

  // ------------------------------------------------ boxes and bars (local frame)
  // axis-aligned box X0..X1, Y0..Y1, Z0..Z1 (local); faces default all but bottom
  function box(m, X0, Y0, Z0, X1, Y1, Z1, col = colWall, faces = 'tnsew') {
    if (faces.includes('t')) quad(m, [X0, Y1, Z0], [X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], col, UP);
    if (faces.includes('b')) quad(m, [X0, Y0, Z0], [X0, Y0, Z1], [X1, Y0, Z1], [X1, Y0, Z0], col, DOWN);
    if (faces.includes('n')) quad(m, [X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0], [X1, Y0, Z0], col, [0, 0, -1]);
    if (faces.includes('s')) quad(m, [X0, Y0, Z1], [X0, Y1, Z1], [X1, Y1, Z1], [X1, Y0, Z1], col, [0, 0, 1]);
    if (faces.includes('w')) quad(m, [X0, Y0, Z0], [X0, Y1, Z0], [X0, Y1, Z1], [X0, Y0, Z1], col, [-1, 0, 0]);
    if (faces.includes('e')) quad(m, [X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [X1, Y0, Z1], col, [1, 0, 0]);
  }
  // a prism between two parallel quads (8 corners): p[0..3] at one end, p[4..7] at the other, same order
  function hull8(m, p, col = colWall) {
    const cen = p.reduce((s, q) => [s[0] + q[0] / 8, s[1] + q[1] / 8, s[2] + q[2] / 8], [0, 0, 0]);
    const F = (a, b, cc, d) => {
      const fc = [(a[0] + b[0] + cc[0] + d[0]) / 4, (a[1] + b[1] + cc[1] + d[1]) / 4, (a[2] + b[2] + cc[2] + d[2]) / 4];
      quad(m, a, b, cc, d, col, [fc[0] - cen[0], fc[1] - cen[1], fc[2] - cen[2]]);
    };
    F(p[0], p[1], p[2], p[3]); F(p[4], p[5], p[6], p[7]);
    for (let k = 0; k < 4; k++) F(p[k], p[(k + 1) % 4], p[4 + (k + 1) % 4], p[4 + k]);
  }
  // square pyramid / pinnacle cap: base centre (X, Y, Z), half size h, height ht, axis-aligned
  function pyramid(m, X, Y, Z, h, ht, col = colWall) {
    const t = [X, Y + ht, Z], b = [[X - h, Y, Z - h], [X + h, Y, Z - h], [X + h, Y, Z + h], [X - h, Y, Z + h]];
    for (let k = 0; k < 4; k++) { const a = b[k], d = b[(k + 1) % 4], mx = (a[0] + d[0]) / 2 - X, mz = (a[2] + d[2]) / 2 - Z; tri(m, a, t, d, col, [mx, h / ht, mz]); }
  }
  // a pinnacle: square shaft, little gablets, spirelet with a knob
  function pinnacle(X, Y, Z, h, ht) {
    box(S, X - h, Y, Z - h, X + h, Y + ht * 0.45, Z + h, colTrim, 'tnsew');
    pyramid(S, X, Y + ht * 0.45, Z, h * 1.05, ht * 0.55, colTrim);
    box(S, X - h * 0.25, Y + ht, Z - h * 0.25, X + h * 0.25, Y + ht + h * 0.5, Z + h * 0.25, colTrim, 'tnsew');
  }

  // ------------------------------------------------ walls with openings (real solids via THREE extrusion)
  // A wall whose outer face runs along a horizontal line through (X0, Z0) with outward normal n = (nx, 0, nz),
  // length L along a = (nz, 0, -nx), heights y0..y1, thickness wt inward. Openings in (u, v) of that face.
  function frameOf(X0, Z0, nx, nz, depthIn = wt) {
    const ax = nz, az = -nx, o = [X0 - nx * depthIn, Z0 - nz * depthIn];
    const M = new THREE.Matrix4().set(ax, 0, nx, c.x0 + o[0], 0, 1, 0, 0, az, 0, nz, c.zc + o[1], 0, 0, 0, 1);
    return { M, ax, az, nx, nz, X0, Z0 };
  }
  const arch = archPts;
  const circle = (u, v, r, n = 24) => Array.from({ length: n }, (_, k) => [u + r * Math.cos(2 * Math.PI * k / n), v + r * Math.sin(2 * Math.PI * k / n)]);
  function emitGeo(g, m, col) {
    const ng = g.index ? g.toNonIndexed() : g, pa = ng.getAttribute('position');
    for (let k = 0; k < pa.count; k += 3) A.tri(m, [pa.getX(k), pa.getY(k), pa.getZ(k)], [pa.getX(k + 1), pa.getY(k + 1), pa.getZ(k + 1)], [pa.getX(k + 2), pa.getY(k + 2), pa.getZ(k + 2)], col);
    g.dispose(); if (ng !== g) ng.dispose();
  }
  const toShape = (pts, holes = []) => {
    const s = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v))));
    return s;
  };
  // solid slab of a 2D outline (with holes) between depths d0..d1 measured outward from the inner face
  function solid(F, pts, holes, d0, d1, m = S, col = colWall) {
    const g = new THREE.ExtrudeGeometry(toShape(pts, holes), { depth: d1 - d0, bevelEnabled: false, curveSegments: 1, steps: 1 });
    g.translate(0, 0, d0); g.applyMatrix4(F.M); emitGeo(g, m, col);
  }
  // flat infill (glass, louvre, door, tympanum) at depth d facing outward
  function infill(F, pts, d, m, col = WHITE) {
    const g = new THREE.ShapeGeometry(toShape(pts)); g.translate(0, 0, d); g.applyMatrix4(F.M); emitGeo(g, m, col);
  }
  // a bar in the wall plane from (u0, v0) to (u1, v1), width bw, depths d0..d1 (tracery, mullions)
  function bar(F, u0, v0, u1, v1, bw, d0, d1, col = colTrim) {
    const L = Math.hypot(u1 - u0, v1 - v0), pu = -(v1 - v0) / L * bw / 2, pv = (u1 - u0) / L * bw / 2;
    solid(F, [[u0 - pu, v0 - pv], [u1 - pu, v1 - pv], [u1 + pu, v1 + pv], [u0 + pu, v0 + pv]].reverse(), [], d0, d1, S, col);
  }
  // window / opening furniture: reveals come from the wall; here the infill, mullions, a simple Y-tracery and the sill
  function fitOpening(F, o) {
    const pts = arch(o), inset = o.inset ?? 0.35, d = wt - inset;
    if (o.fill === 'door') {
      const door = arch({ ...o, kind: 'rect', ys: o.door });
      if (!o.open) {                                                     // an open portal: the leaves are moving bodies in the game
        const oak = [1.9, 1.45, 1.05], iron = [0.07, 0.065, 0.06], x0 = o.u - o.w / 2, x1 = o.u + o.w / 2, y0 = o.y0 + 0.3;
        infill(F, door, d, 'oakdoor', oak);                                 // ledged oak leaves: plank joints, the meeting line, strap hinges
        for (let u = x0 + 0.2; u < x1 - 0.05; u += 0.2) solid(F, [[u - 0.01, y0], [u + 0.01, y0], [u + 0.01, o.door - 0.02], [u - 0.01, o.door - 0.02]], [], d, d + 0.012, 'metal', iron);
        for (const v of [y0 + 0.5, (y0 + o.door) / 2, o.door - 0.55]) for (const [a, b] of [[x0 + 0.06, o.u - 0.12], [o.u + 0.12, x1 - 0.06]])
          solid(F, [[a, v - 0.04], [b, v - 0.04], [b, v + 0.04], [a, v + 0.04]], [], d, d + 0.03, 'metal', iron);
      }
      if (o.ys > o.door + 0.01 || o.kind !== 'rect') infill(F, pts.map(([u, v]) => [u, Math.max(v, o.door)]), d + 0.02, S, colDark);   // tympanum
      solid(F, [[o.u - o.w / 2, o.door - 0.25], [o.u + o.w / 2, o.door - 0.25], [o.u + o.w / 2, o.door], [o.u - o.w / 2, o.door]], [], d, d + 0.25, S, colTrim);  // lintel
      if (o.trumeau) solid(F, [[o.u - 0.3, o.y0], [o.u + 0.3, o.y0], [o.u + 0.3, o.door], [o.u - 0.3, o.door]], [], d, d + 0.45, S, colTrim);   // central pier between the two leaves
      return;
    }
    if (o.fill !== 'open') infill(F, pts, d, o.fill || 'glass');
    const n = o.mullions ?? (o.w > 1.9 ? 1 : 0), top = o.kind === 'pointed' ? o.ys + (o.ya - o.ys) * 0.35 : o.ys;
    for (let k = 1; k <= n; k++) {
      const u = o.u - o.w / 2 + o.w * k / (n + 1);
      bar(F, u, o.y0, u, top, 0.16, d, wt - 0.06);
      if (o.kind === 'pointed') {                   // Y tracery: the mullion forks into the head
        bar(F, u, top, u - o.w / (n + 1) * 0.42, o.ya - (o.ya - o.ys) * 0.12, 0.13, d, wt - 0.06);
        bar(F, u, top, u + o.w / (n + 1) * 0.42, o.ya - (o.ya - o.ys) * 0.12, 0.13, d, wt - 0.06);
      }
    }
    if (o.transom) bar(F, o.u - o.w / 2, o.transom, o.u + o.w / 2, o.transom, 0.14, d, wt - 0.06);
    // sill: a weathered slab projecting below the opening
    solid(F, [[o.u - o.w / 2 - 0.12, o.y0 - 0.18], [o.u + o.w / 2 + 0.12, o.y0 - 0.18], [o.u + o.w / 2 + 0.12, o.y0], [o.u - o.w / 2 - 0.12, o.y0]], [], wt - 0.05, wt + 0.12, S, colTrim);
  }
  // the rose: glass, twelve spokes, a hub ring and a moulded rim standing proud of the wall
  function fitRose(F, o) {
    const d = wt - 0.3;
    infill(F, circle(o.u, o.v, o.r, 32), d, 'glass');
    for (let k = 0; k < 12; k++) { const a = 2 * Math.PI * k / 12; bar(F, o.u + Math.cos(a) * o.r * 0.3, o.v + Math.sin(a) * o.r * 0.3, o.u + Math.cos(a) * o.r, o.v + Math.sin(a) * o.r, 0.15, d, wt - 0.04); }
    solid(F, circle(o.u, o.v, o.r * 0.34, 16), [circle(o.u, o.v, o.r * 0.24, 16).reverse()], d, wt - 0.04, S, colTrim);
    solid(F, circle(o.u, o.v, o.r * 0.1, 8), [], d, wt - 0.02, S, colTrim);
    solid(F, circle(o.u, o.v, o.r + 0.38, 32), [circle(o.u, o.v, o.r, 32).reverse()], wt, wt + 0.16, S, colTrim);
  }
  // archivolt orders: concentric arches stepping into a deep portal (each 0.3 m narrower and further in)
  function fitOrders(F, o) {
    for (let k = 1; k <= o.orders; k++) {
      const out = { ...o, w: o.w - 0.6 * (k - 1), ya: o.ya - 0.32 * (k - 1) }, inn = { ...o, w: o.w - 0.6 * k, ya: o.ya - 0.32 * k };
      const A0 = arch(out), I0 = arch(inn);
      const poly = [[inn.u + inn.w / 2, o.y0], [out.u + out.w / 2, o.y0], ...A0.slice(2), [out.u - out.w / 2, o.y0], [inn.u - inn.w / 2, o.y0], ...I0.slice(2).reverse()];
      solid(F, poly, [], wt - 0.3 * k, wt - 0.3 * (k - 1), S, k % 2 ? colTrim : colWall);
    }
  }
  // the wall itself: rectangle (or polygon `outline`) with its openings; openings starting at y0 become notches
  function wall(X0, Z0, nx, nz, L, y0, y1, openings = [], outline = null, line = false) {
    const F = frameOf(X0, Z0, nx, nz);
    let pts = outline || [[0, y0], [L, y0], [L, y1], [0, y1]];
    const holes = [];
    for (const o of openings) {
      if (o.round) { holes.push(circle(o.u, o.v, o.r).reverse()); continue; }
      if (o.y0 <= y0 + 1e-3) {                       // a door from the ground: a notch cut up into the outline
        // arch() runs counter-clockwise from the bottom-left; reversed (minus its base) it climbs the left jamb, goes over, comes down the right
        pts = [[0, y0], [o.u - o.w / 2, y0], ...arch(o).slice(2).reverse(), [o.u + o.w / 2, y0], [L, y0], [L, y1], [0, y1]];
      } else holes.push(arch(o));
    }
    solid(F, pts, holes, 0, wt);
    for (const o of openings) if (o.round) fitRose(F, o); else fitOpening(F, o);
    if (openings.some(o => o.orders)) for (const o of openings) if (o.orders) fitOrders(F, o);
    if (line && hollow) lines.push({ F, pts, holes, y0, y1, vMax: typeof line === 'number' ? line : undefined, ops: openings.filter(o => !o.round).map(o => ({ o, poly: arch(o), notch: o.y0 <= y0 + 1e-3, depth: wt - (o.inset ?? 0.35) })) });
    return F;
  }

  // ------------------------------------------------ dimensions of the openings
  const ah = c.aisle.h, arise = c.aisle.rise, nh = c.nave.h, ch = c.choir.h, tw = c.tower, ts = tw.stages, th2 = T / 2;
  // windows: aisles ~6.5 m tall from a 2.8 m sill, clerestory over the aisle roofs, choir ~15 m tall (Thann)
  const aisleWin = u => ({ u, w: 2.4, y0: 2.8, ys: ah - 3.2, ya: ah - 1.15, kind: 'pointed', mullions: 1 });
  const clerWin = u => ({ u, w: 2.2, y0: ah + arise + 0.8, ys: nh - 2.8, ya: nh - 0.9, kind: 'pointed', mullions: 1 });
  const choirWin = (u, w = 2.8) => ({ u, w, y0: 4.2, ys: ch - 4.0, ya: ch - 1.4, kind: 'pointed', mullions: w > 2.4 ? 2 : 1, transom: (4.2 + ch - 4.0) / 2 });

  // ================================================= the west tower
  {
    // west portal: 5 m wide, three archivolt orders, two leaves under a tympanum, a gable (wimperg) above
    const portal = { u: th2, w: 5.2, y0: -0.3, ys: 6.2, ya: 10.4, kind: 'pointed', fill: 'door', door: 5.6, inset: 1.0, orders: 3, trumeau: true, open: hollow };
    const rose = { round: true, u: th2, v: ts[0] + (ts[1] - ts[0]) / 2, r: 2.6 };
    const lancet = (u, y0, y1, w = 1.2) => ({ u, w, y0, ys: y1 - w * 0.95, ya: y1, kind: 'pointed', mullions: 0 });
    const belfry = u => ({ u, w: 1.55, y0: ts[1] + 2.0, ys: ts[2] - 3.6, ya: ts[2] - 1.7, kind: 'pointed', fill: 'open', mullions: 0, inset: 0.55 });   // slatted louvres and the bells: bells.mjs
    const bel2 = [belfry(th2 - 1.35), belfry(th2 + 1.35)];
    for (let s = 0; s < ts.length; s++) {
      const y0 = s ? ts[s - 1] : -0.3, y1 = ts[s];
      wall(0, -th2, -1, 0, T, y0, y1, s === 0 ? [portal] : s === 1 ? [rose] : bel2, null, s === 0 && 12.2);                          // west (a runs +z)
      const side = s === 0 ? [lancet(th2, 4.5, 11)] : s === 1 ? [lancet(th2, ts[0] + 2.4, ts[1] - 1.6)] : bel2;
      wall(0, th2, 0, 1, T, y0, y1, side, null, s === 0 && 12.2);                                                        // south (a runs +x)
      wall(T, -th2, 0, -1, T, y0, y1, side, null, s === 0 && 12.2);                                                                     // north (a runs -x)
      if (y1 > nh - 1) wall(T, th2, 1, 0, T, Math.max(y0, nh - 1), y1, s === 2 ? bel2 : []);                    // east, above the nave roof
      box(S, -0.24, y1 - 0.34, -th2 - 0.24, T + 0.24, y1, th2 + 0.24, colTrim, 'tnsewb');                       // string course
    }
    // plinth round the tower, open at the portal
    const pu0 = th2 - portal.w / 2, pu1 = th2 + portal.w / 2;
    box(S, -0.2, -0.3, -th2 - 0.2, 0.05, 0.75, -th2 + pu0, colTrim, 'tnsew'); box(S, -0.2, -0.3, -th2 + pu1, 0.05, 0.75, th2 + 0.2, colTrim, 'tnsew');
    box(S, 0, -0.3, -th2 - 0.2, T + 0.2, 0.75, -th2, colTrim, 'tnse'); box(S, 0, -0.3, th2, T + 0.2, 0.75, th2 + 0.2, colTrim, 'tnse');
    // the portal's gable (wimperg) over the arch, with a finial
    {
      const F = frameOf(0, -th2, -1, 0), gw = portal.w / 2 + 0.5, gy0 = portal.ya, gy1 = portal.ya + 4.0;     // base on the arch crown
      solid(F, [[th2 - gw, gy0], [th2 + gw, gy0], [th2, gy1]], [], wt, wt + 0.28, S, colTrim);
      solid(F, [[th2 - 0.18, gy1 - 0.2], [th2 + 0.18, gy1 - 0.2], [th2 + 0.18, gy1 + 0.9], [th2 - 0.18, gy1 + 0.9]], [], wt, wt + 0.34, S, colTrim);
    }
    // angle buttresses: two per corner, stepping back at each stage; pinnacles crown the last stage
    for (const [cx, cz] of [[0, -th2], [0, th2], [T, -th2], [T, th2]]) {
      const sx = cx === 0 ? -1 : 1, sz = cz < 0 ? -1 : 1;
      for (let s = 0; s < ts.length; s++) {
        const y0 = s ? ts[s - 1] : -0.3, y1 = s < ts.length - 1 ? ts[s] - 0.002 : ts[s] - 0.34, dep = tw.but * (1 - s * 0.24), wd = 1.25 - s * 0.12;
        // on the side face (projects in z), flush with the end face
        box(S, sx < 0 ? cx : cx - wd, y0, sz < 0 ? cz - dep : cz, sx < 0 ? cx + wd : cx, y1, sz < 0 ? cz : cz + dep, colWall, 'tnsew');
        // on the end face (projects in x), flush with the side face
        box(S, sx < 0 ? cx - dep : cx, y0, sz < 0 ? cz : cz - wd, sx < 0 ? cx : cx + dep, y1, sz < 0 ? cz + wd : cz, colWall, 'tnsew');
      }
    }
    // gallery parapet on the tower top, corner pinnacles, a stone floor
    quad(S, [0, towerTop, -th2], [0, towerTop, th2], [T, towerTop, th2], [T, towerTop, -th2], colWall, UP);
    const gapX = D.turret[0], PAR = [[-0.24, -th2 - 0.24, gapX - 0.45, -th2 + 0.32], [gapX + 0.45, -th2 - 0.24, T + 0.24, -th2 + 0.32], [-0.24, th2 - 0.32, T + 0.24, th2 + 0.24], [-0.24, -th2 + 0.32, 0.32, th2 - 0.32], [T - 0.32, -th2 + 0.32, T + 0.24, th2 - 0.32]];
    for (const [x0, z0, x1, z1] of PAR) {                // the north parapet stops either side of the stair turret's top door
      box(S, x0, towerTop, z0, x1, towerTop + 1.05, z1, colTrim, 'tnsew');
      colBox(cols, c.x0 + (x0 + x1) / 2, c.zc + (z0 + z1) / 2, 1, 0, (x1 - x0) / 2, (z1 - z0) / 2, towerTop, towerTop + 1.05, 'gallery parapet');
    }
    // the gallery: a stone floor over the belfry, the octagon in the middle, the corner pinnacles (all walkable round)
    colBox(cols, c.x0 + th2, c.zc, 1, 0, th2, th2, towerTop - 0.3, towerTop, 'gallery floor');
    cols.push({ t: 'cyl', c: [c.x0 + th2, towerTop + 8, c.zc], r: th2 * 0.84 * Math.cos(Math.PI / 8), hh: 8, tag: 'octagon' });
    const corners = [[0.35, -th2 + 0.35], [0.35, th2 - 0.35], [T - 0.35, -th2 + 0.35], [T - 0.35, th2 - 0.35]];
    for (const [cx, cz] of corners) { pinnacle(cx, towerTop, cz, 0.55, 7.5); cols.push({ t: 'cyl', c: [c.x0 + cx, towerTop + 3.75, c.zc + cz], r: 0.55, hh: 3.75, tag: 'pinnacle' }); }
    // the octagon: a tall open lantern, a lancet and a little gable in every face
    const R8 = th2 * 0.84, n8 = 8, yo0 = towerTop, yo1 = octTop, ang = k => 2 * Math.PI * k / n8 + Math.PI / 8;
    for (let k = 0; k < n8; k++) {
      const a0 = ang(k - 0.5), a1 = ang(k + 0.5), am = ang(k);
      const p0 = [th2 + R8 * Math.cos(a0), R8 * Math.sin(a0)], p1 = [th2 + R8 * Math.cos(a1), R8 * Math.sin(a1)];
      const nx = Math.cos(am), nz = Math.sin(am), L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const start = (p1[0] - p0[0]) * nz - (p1[1] - p0[1]) * nx > 0 ? p0 : p1;          // the frame's a = (nz, -nx)
      wall(start[0], start[1], nx, nz, L, yo0, yo1, [{ u: L / 2, w: 1.35, y0: yo0 + 2.0, ys: yo1 - 3.4, ya: yo1 - 1.9, kind: 'pointed', fill: 'louvre', mullions: 0, inset: 0.45, transom: (yo0 + yo1) / 2 }]);
      const ap8 = R8 * Math.cos(Math.PI / n8), gx = th2 + (ap8 + 0.04) * nx, gz = (ap8 + 0.04) * nz, tx = -nz, tz = nx, gw = 1.0;
      tri(S, [gx - tx * gw, yo1 - 0.55, gz - tz * gw], [gx, yo1 + 1.6, gz], [gx + tx * gw, yo1 - 0.55, gz + tz * gw], colTrim, [nx, 0, nz]);
    }
    // stone struts from the corner pinnacles to the octagon
    for (const [cx, cz] of corners) {
      const dx = th2 - cx, dz = -cz, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, px = -uz * 0.2, pz = ux * 0.2;
      const a = [cx, towerTop + 4.2, cz], b = [th2 - ux * R8 * 0.95, yo0 + 8.5, -uz * R8 * 0.95];
      hull8(S, [[a[0] - px, a[1], a[2] - pz], [a[0] + px, a[1], a[2] + pz], [a[0] + px, a[1] + 0.5, a[2] + pz], [a[0] - px, a[1] + 0.5, a[2] - pz],
        [b[0] - px, b[1], b[2] - pz], [b[0] + px, b[1], b[2] + pz], [b[0] + px, b[1] + 0.5, b[2] + pz], [b[0] - px, b[1] + 0.5, b[2] - pz]], colTrim);
    }
    // the spire: an octagonal stone pyramid with crockets up every edge, a collar and an iron cross
    // the faces are pierced tracery (Thann's openwork spire): an alpha-cut stone lattice between solid ribs
    const Rs = R8 - 0.12, ys0 = yo1, ys1 = D.spireTop, nC = Math.floor((ys1 - ys0) / 1.9), yWork = ys1 - 2.4;
    for (let k = 0; k < n8; k++) {
      const a0 = ang(k - 0.5), a1 = ang(k + 0.5), am = ang(k), f = [Math.cos(am), Rs / (ys1 - ys0), Math.sin(am)];
      const rW = Rs * (ys1 - yWork) / (ys1 - ys0);       // the solid tip above the openwork
      const b0 = [th2 + Rs * Math.cos(a0), ys0, Rs * Math.sin(a0)], b1 = [th2 + Rs * Math.cos(a1), ys0, Rs * Math.sin(a1)];
      const w0 = [th2 + rW * Math.cos(a0), yWork, rW * Math.sin(a0)], w1 = [th2 + rW * Math.cos(a1), yWork, rW * Math.sin(a1)];
      quad('openwork', b0, w0, w1, b1, tint(0.97), f);
      tri(S, w0, [th2, ys1, 0], w1, tint(0.94), f);
      // the rib up this corner: a square stone shaft from the foot to the tip
      const rx = Math.cos(a0), rz = Math.sin(a0), tx = -rz, tz = rx, q = 0.17;
      const at = (R, y, a, b) => [th2 + R * rx + rx * a + tx * b, y, R * rz + rz * a + tz * b];
      hull8(S, [at(Rs, ys0, q, -q), at(Rs, ys0, q, q), at(Rs, ys0, -q, q), at(Rs, ys0, -q, -q),
        at(0.05, ys1 - 0.3, q * 0.5, -q * 0.5), at(0.05, ys1 - 0.3, q * 0.5, q * 0.5), at(0.05, ys1 - 0.3, -q * 0.5, q * 0.5), at(0.05, ys1 - 0.3, -q * 0.5, -q * 0.5)], colTrim);
      for (let j = 1; j < nC; j++) {
        const t = j / nC, r = Rs * (1 - t) + 0.04, y = ys0 + (ys1 - ys0) * t, ex = th2 + r * Math.cos(a0), ez = r * Math.sin(a0), q = 0.22 * (1 - t * 0.5);
        box(S, ex - q, y - q, ez - q, ex + q, y + q, ez + q, colTrim, 'tnsewb');
      }
    }
    for (const t of [0.0, 0.25, 0.5, 0.75]) {       // stone rings binding the openwork: at the foot and every quarter
      const yc = ys0 + (ys1 - ys0) * t, rc = Rs * (1 - t) + 0.2;
      for (let k = 0; k < n8; k++) {
        const a0 = ang(k - 0.5), a1 = ang(k + 0.5), am = ang(k);
        quad(S, [th2 + rc * Math.cos(a0), yc, rc * Math.sin(a0)], [th2 + rc * Math.cos(a0), yc + 0.5, rc * Math.sin(a0)], [th2 + rc * Math.cos(a1), yc + 0.5, rc * Math.sin(a1)], [th2 + rc * Math.cos(a1), yc, rc * Math.sin(a1)], colTrim, [Math.cos(am), 0, Math.sin(am)]);
        const P = (R, y, a) => [th2 + R * Math.cos(a), y, R * Math.sin(a)], rS = Rs * (1 - t) - 0.02, rT = Rs * (1 - t) - 0.5 * Rs / (ys1 - ys0) - 0.02;
        quad(S, P(rc, yc + 0.5, a0), P(rT, yc + 0.5, a0), P(rT, yc + 0.5, a1), P(rc, yc + 0.5, a1), colTrim, UP);
        quad(S, P(rc, yc, a0), P(rS, yc, a0), P(rS, yc, a1), P(rc, yc, a1), colTrim, DOWN);
        quad(S, P(rS, yc, a0), P(rT, yc + 0.5, a0), P(rT, yc + 0.5, a1), P(rS, yc, a1), colTrim, [-Math.cos(am), 0, -Math.sin(am)]);
      }
    }
    box(S, th2 - 0.4, ys1 - 0.3, -0.4, th2 + 0.4, ys1 + 0.45, 0.4, colTrim, 'tnsewb');          // finial knob
    box('metal', th2 - 0.08, ys1 + 0.45, -0.08, th2 + 0.08, ys1 + 3.4, 0.08, WHITE, 'tnsew');    // the cross
    box('metal', th2 - 0.08, ys1 + 2.1, -0.8, th2 + 0.08, ys1 + 2.28, 0.8, WHITE, 'tnsewb');
    {
      const yT = towerTop, pw = portal.w / 2, xd = portal.inset;                          // xd: the door plane (X, from the west face)
      if (hollow) for (const s of [-1, 1]) colBox(cols, c.x0 + (xd + T + 0.24) / 2, c.zc + s * (th2 + 0.24 - (wt + 0.24) / 2), 1, 0, (T + 0.24 - xd) / 2, (wt + 0.24) / 2, -0.3, yT, 'church tower');
      else colBox(cols, c.x0 + (xd + T + 0.24) / 2, c.zc, 1, 0, (T + 0.24 - xd) / 2, th2 + 0.24, -0.3, yT, 'church tower');
      for (const s of [-1, 1]) colBox(cols, c.x0 + (xd - 0.24) / 2, c.zc + s * (pw + th2 + 0.24) / 2, 1, 0, (xd + 0.24) / 2, (th2 + 0.24 - pw) / 2, -0.3, yT, 'church tower');
      colBox(cols, c.x0 + (xd - 0.24) / 2, c.zc, 1, 0, (xd + 0.24) / 2, pw, portal.ya, yT, 'church tower');
      colBox(cols, c.x0 + xd - 0.225, c.zc, 1, 0, 0.225, 0.3, -0.3, portal.door, 'trumeau');
    }
    for (const [cx, cz] of [[0, -th2], [0, th2], [T, -th2], [T, th2]]) {
      const sx = cx === 0 ? -1 : 1, sz = cz < 0 ? -1 : 1, dep = tw.but, wd = 1.25;
      colBox(cols, c.x0 + cx - sx * wd / 2, c.zc + cz + sz * dep / 2, 1, 0, wd / 2, dep / 2, -0.3, ts[0], 'tower buttress');
      colBox(cols, c.x0 + cx + sx * dep / 2, c.zc + cz - sz * wd / 2, 1, 0, dep / 2, wd / 2, -0.3, ts[0], 'tower buttress');
    }
    // the stair turret in the angle between the tower's north face and the north aisle's west wall: drawn by stairs.mjs
    // (out of the town mesh); here its colliders: the walls round the two doors, the floor, the newel and every step
    {
      const S2 = turretStair(c), mid = (S2.ai + S2.ao) / 2, th = (S2.ao - S2.ai) / 2, fl = mid * Math.tan(Math.PI / S2.n) + 0.05;
      for (let k = 0; k < S2.n; k++) {
        const am = 2 * Math.PI * k / S2.n, cs = Math.cos(am), sn = Math.sin(am), ux = -sn, uz = cs, cx = S2.x + cs * mid, cz = S2.z + sn * mid;
        const dr = [S2.door, S2.doorTop].find(d => Math.abs(Math.atan2(Math.sin(d.a - am), Math.cos(d.a - am))) < 0.1);
        if (!dr) { colBox(cols, cx, cz, ux, uz, fl, th, -0.3, S2.top, 'stair turret'); continue; }
        const hw = dr.w / 2, jw = (fl - hw) / 2;
        for (const s of [-1, 1]) colBox(cols, cx + ux * s * (hw + jw), cz + uz * s * (hw + jw), ux, uz, jw, th, dr.y0 - 0.3, dr.y1, 'stair turret');
        if (dr.y0 > 0) colBox(cols, cx, cz, ux, uz, fl, th, -0.3, dr.y0, 'stair turret');
        colBox(cols, cx, cz, ux, uz, fl, th, dr.y1, S2.top, 'stair turret');
      }
      colBox(cols, S2.x, S2.z, 1, 0, S2.ai, S2.ai, -0.3, 0, 'turret floor');
      cols.push({ t: 'cyl', c: [S2.x, (S2.towerTop + 2.3) / 2, S2.z], r: S2.newel, hh: (S2.towerTop + 2.3) / 2, tag: 'newel' });
      const rm = (S2.newel + S2.ai) / 2, hl = (S2.ai - S2.newel) / 2;
      for (const st of S2.steps) colBox(cols, S2.x + Math.cos(st.a) * rm, S2.z + Math.sin(st.a) * rm, Math.cos(st.a), Math.sin(st.a), hl, 0.21, st.y - 0.25, st.y, 'turret step');
      // the threshold from the top door across the gap in the parapet onto the gallery
      colBox(cols, S2.x, c.zc - th2 - 0.1, 1, 0, S2.doorTop.w / 2 + 0.05, 0.55, towerTop - 0.3, towerTop, 'turret threshold');
    }
  }

  // ================================================= nave, aisles, clerestory, flying buttresses
  for (const sd of [-1, 1]) {
    const portalBay = sd > 0 ? c.southPortalBay : -1;
    for (let i = 0; i < nb; i++) {                    // aisle wall and clerestory, bay by bay (n = (0, 0, sd))
      const xa = T + i * bay, xb = xa + bay;
      const op = i === portalBay ? [{ u: bay / 2, w: 2.8, y0: -0.3, ys: 4.1, ya: 6.3, kind: 'pointed', fill: 'door', door: 3.8, inset: 0.7, orders: 2 }] : [aisleWin(bay / 2)];
      wall(sd > 0 ? xa : xb, sd * Za, 0, sd, bay, -0.3, ah, op, null, true);
      wall(sd > 0 ? xa : xb, sd * nw2, 0, sd, bay, ah + arise - 0.4, nh, [clerWin(bay / 2)], null, true);
    }
    // aisle end walls (west by the tower, east by the choir), each with a window, and their half gables
    for (const [X, n] of [[T, -1], [XNe, 1]]) {
      const zi = n > 0 ? cw2 : nw2, z0 = sd > 0 ? zi : -Za, z1 = sd > 0 ? Za : -zi, L = z1 - z0;   // the east one runs on to the choir wall
      const turretHere = n < 0 && sd < 0;              // the stair turret stands in front of the north aisle's west wall
      const u = n > 0 ? (sd > 0 ? (Za - nw2) / 2 : (nw2 + Za) / 2 - cw2) : L / 2;      // the window on the aisle's axis
      wall(X, n < 0 ? z0 : z1, n, 0, L, -0.3, ah, turretHere ? [] : [aisleWin(u)], null, true);
      const yZa = ah - 0.1 + (arise + 0.1) * 0.45 / (Za + 0.45 - nw2);              // the aisle roof's underside at the wall line
      tri(S, [X, ah, sd * Za], [X, yZa, sd * Za], [X, ah + arise, sd * nw2], colWall, [n, 0, 0]);
      tri(S, [X, ah, sd * Za], [X, ah + arise, sd * nw2], [X, ah, sd * nw2], colWall, [n, 0, 0]);
    }
    // the nave's west wall beside the tower (the tower is narrower than the nave)
    wall(T, sd > 0 ? th2 : -nw2, -1, 0, nw2 - th2, -0.3, nh, [], null, true);
    // the lean-to aisle roof with its eaves overhang and soffit
    const zo = sd * (Za + 0.45), zi = sd * nw2, xr0 = T - 0.1, xr1 = XNe + 0.35, yo = ah - 0.1, yi = ah + arise;
    quad(ROOF, [xr0, yo, zo], [xr0, yi, zi], [xr1, yi, zi], [xr1, yo, zo], WHITE, [0, 1, sd]);
    quad('wood', [xr0, yo - 0.18, zo], [xr0, yo - 0.18, sd * Za], [xr1, yo - 0.18, sd * Za], [xr1, yo - 0.18, zo], tint(0.5), DOWN);
    quad(ROOF, [xr0, yo - 0.18, zo], [xr0, yo, zo], [xr1, yo, zo], [xr1, yo - 0.18, zo], WHITE, [0, 0, sd]);
    for (const [xe, nx] of [[xr0, -1], [xr1, 1]]) tri(ROOF, [xe, yo - 0.18, zo], [xe, yi + 0.1, zi], [xe, yo, zo], WHITE, [nx, 0, 0]);
    // buttresses at every bay line: a set-off, a weathering slope, a pinnacle, and a flying buttress to the clerestory
    for (let i = 0; i <= nb; i++) {
      const X = T + i * bay, bw = c.buttress.w / 2, bd = c.buttress.d, zA = sd * (Za + bd), zB = sd * (Za + bd * 0.6), yA = ah - 2.6, yB = ah - 1.5;
      box(S, X - bw, -0.3, sd > 0 ? Za : -Za - bd, X + bw, yA, sd > 0 ? Za + bd : -Za, colWall, 'nsew');
      quad(S, [X - bw, yA, zA], [X - bw, yB, zB], [X + bw, yB, zB], [X + bw, yA, zA], colTrim, [0, 1, sd]);
      tri(S, [X - bw, yA, zA], [X - bw, yB, zB], [X - bw, yA, zB], colWall, [-1, 0, 0]); tri(S, [X + bw, yA, zA], [X + bw, yB, zB], [X + bw, yA, zB], colWall, [1, 0, 0]);
      box(S, X - bw, yA, sd > 0 ? Za : zB, X + bw, ah + 1.0, sd > 0 ? zB : -Za, colWall, 'tnsew');
      pinnacle(X, ah + 1.0, sd * (Za + bd * 0.6 - 0.48), 0.42, 4.2);
      if (i > 0 && i < nb) {                         // the end bays lean on the tower and on the choir
        const a0 = [X, ah + 0.9, sd * (Za + bd * 0.6 - 0.9)], a1 = [X, nh - 2.4, sd * (nw2 + 0.05)], hw = 0.3, tk = 0.6;     // foot on the pier, against the pinnacle
        hull8(S, [[a0[0] - hw, a0[1], a0[2]], [a0[0] + hw, a0[1], a0[2]], [a0[0] + hw, a0[1] + tk, a0[2]], [a0[0] - hw, a0[1] + tk, a0[2]],
          [a1[0] - hw, a1[1], a1[2]], [a1[0] + hw, a1[1], a1[2]], [a1[0] + hw, a1[1] + tk, a1[2]], [a1[0] - hw, a1[1] + tk, a1[2]]], colTrim);
        box(S, X - 0.34, ah + arise - 0.4, sd > 0 ? nw2 : -nw2 - 0.5, X + 0.34, nh - 0.4, sd > 0 ? nw2 + 0.5 : -nw2, colWall, 'tnsew');   // clerestory pilaster
      }
      colBox(cols, c.x0 + X, c.zc + sd * (Za + bd / 2), 1, 0, bw, bd / 2, -0.3, ah + 1.0, 'buttress');
    }
    // cornices under the eaves and the plinth (open at the south portal)
    box(S, T, ah - 0.4, sd > 0 ? Za : -Za - 0.32, XNe, ah - 0.12, sd > 0 ? Za + 0.32 : -Za, colTrim, 'tnsewb');
    box(S, T, nh - 0.4, sd > 0 ? nw2 : -nw2 - 0.32, XNe, nh - 0.05, sd > 0 ? nw2 + 0.32 : -nw2, colTrim, 'tnsewb');
    const runs = portalBay >= 0 ? [[T, T + portalBay * bay + bay / 2 - 1.4], [T + portalBay * bay + bay / 2 + 1.4, XNe]] : [[T, XNe]];
    for (const [xa, xb] of runs) box(S, xa, -0.3, sd > 0 ? Za : -Za - 0.2, xb, 0.7, sd > 0 ? Za + 0.2 : -Za, colTrim, 'tnsew');
  }
  // the nave's east wall above the choir roof, and the high roof (60 deg) with its ridge
  if (!hollow) wall(XNe, nw2, 1, 0, 2 * nw2, ah, nh);            // hollow: the chancel arch wall (nave.mjs) takes its place
  // the nave's gables, west (behind the tower) and east, closed up to the roof's underside
  for (const [X, nx] of [[T, -1], [XNe, 1]]) {
    const ap = [X, naveRidge, 0], A0 = [X, nh - 0.05, nw2 + 0.45], B0 = [X, nh, nw2], C0 = [X, nh, -nw2], D0 = [X, nh - 0.05, -nw2 - 0.45];
    tri(S, ap, A0, B0, colWall, [nx, 0, 0]); tri(S, ap, B0, C0, colWall, [nx, 0, 0]); tri(S, ap, C0, D0, colWall, [nx, 0, 0]);
  }
  for (const sd of [-1, 1]) {
    const x0 = T - 0.05, x1 = XNe + 0.35, ze = sd * (nw2 + 0.45);
    quad(ROOF, [x0, nh - 0.05, ze], [x0, naveRidge, 0], [x1, naveRidge, 0], [x1, nh - 0.05, ze], WHITE, [0, 1, sd]);
    quad('wood', [x0, nh - 0.22, ze], [x0, nh - 0.22, sd * nw2], [x1, nh - 0.22, sd * nw2], [x1, nh - 0.22, ze], tint(0.5), DOWN);
    quad(ROOF, [x0, nh - 0.22, ze], [x0, nh - 0.05, ze], [x1, nh - 0.05, ze], [x1, nh - 0.22, ze], WHITE, [0, 0, sd]);
    tri(ROOF, [x1, nh - 0.22, ze], [x1, naveRidge + 0.05, 0], [x1, nh - 0.05, ze], WHITE, [1, 0, 0]);   // verge edge
  }
  box(ROOF, T, naveRidge - 0.05, -0.17, XNe + 0.35, naveRidge + 0.24, 0.17, tint(0.6), 'tnsew');
  if (!hollow) colBox(cols, c.x0 + (T + XNe) / 2, c.zc, 1, 0, (XNe - T) / 2, Za, -0.3, nh, 'nave');

  // ================================================= the choir and its apse
  for (const sd of [-1, 1]) for (let i = 0; i < c.choir.bays; i++) {
    const xa = XNe + i * bay, xb = xa + bay;
    wall(sd > 0 ? xa : xb, sd * cw2, 0, sd, bay, -0.3, ch, [choirWin(bay / 2)], null, true);
  }
  for (let k = 0; k < 3; k++) {
    const p0 = AV[k], p1 = AV[k + 1], am = (apseA[k] + apseA[k + 1]) / 2, nx = Math.cos(am), nz = Math.sin(am), L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const start = (p1[0] - p0[0]) * nz - (p1[1] - p0[1]) * nx > 0 ? p0 : p1;
    wall(start[0], start[1], nx, nz, L, -0.3, ch, [choirWin(L / 2, 2.2)], null, true);
  }
  // choir buttresses: deep, two set-offs, a pinnacle; at the bay lines and radially at the apse corners
  const cbut = [];
  for (const sd of [-1, 1]) for (let i = 1; i < c.choir.bays; i++) cbut.push([XNe + i * bay, sd * cw2, 0, sd]);
  for (let k = 0; k < 4; k++) cbut.push([AV[k][0], AV[k][1], Math.cos(apseA[k]), Math.sin(apseA[k])]);
  for (const [bx, bz, ux, uz] of cbut) {
    const L = Math.hypot(ux, uz), dx = ux / L, dz = uz / L, tx = -dz, tz = dx, w2 = 0.5, d1 = 2.4, d2 = 1.5;
    const Q = (a, b, y) => [bx + dx * a + tx * b, y, bz + dz * a + tz * b];
    const seg = (a0, a1, y0, y1) => hull8(S, [Q(a0, -w2, y0), Q(a1, -w2, y0), Q(a1, w2, y0), Q(a0, w2, y0), Q(a0, -w2, y1), Q(a1, -w2, y1), Q(a1, w2, y1), Q(a0, w2, y1)]);
    seg(-0.3, d1, -0.3, ch * 0.46); seg(-0.3, d2, ch * 0.46, ch - 1.2);
    hull8(S, [Q(d2, -w2, ch * 0.46), Q(d1, -w2, ch * 0.46), Q(d1, w2, ch * 0.46), Q(d2, w2, ch * 0.46), Q(d2, -w2, ch * 0.46 + 0.9), Q(d2 + 0.02, -w2, ch * 0.46 + 0.9), Q(d2 + 0.02, w2, ch * 0.46 + 0.9), Q(d2, w2, ch * 0.46 + 0.9)], colTrim);
    const pc = Q(d2 - 0.55, 0, ch - 1.2);
    pinnacle(pc[0], ch - 1.2, pc[2], 0.42, 4.2);
    colBox(cols, c.x0 + bx + dx * d1 / 2, c.zc + bz + dz * d1 / 2, tx, tz, w2, d1 / 2 + 0.15, -0.3, ch, 'choir buttress');
  }
  // choir cornice, plinth and roof: a gable to the apse centre, then a fan over the apse
  for (const sd of [-1, 1]) {
    box(S, XNe, ch - 0.4, sd > 0 ? cw2 : -cw2 - 0.32, AV[0][0], ch - 0.1, sd > 0 ? cw2 + 0.32 : -cw2, colTrim, 'tnsewb');
    box(S, XNe, -0.3, sd > 0 ? cw2 : -cw2 - 0.2, AV[0][0], 0.7, sd > 0 ? cw2 + 0.2 : -cw2, colTrim, 'tnsew');
    const ze = sd * (cw2 + 0.45);
    quad(ROOF, [XNe - 0.1, ch, ze], [XNe - 0.1, choirRidge, 0], [XCe, choirRidge, 0], [XCe, ch, ze], WHITE, [0, 1, sd]);
    quad('wood', [XNe - 0.1, ch - 0.15, ze], [XNe - 0.1, ch - 0.15, sd * cw2], [AV[0][0], ch - 0.15, sd * cw2], [AV[0][0], ch - 0.15, ze], tint(0.5), DOWN);
    quad(ROOF, [XNe - 0.1, ch - 0.15, ze], [XNe - 0.1, ch, ze], [XCe, ch, ze], [XCe, ch - 0.15, ze], WHITE, [0, 0, sd]);          // fascia
  }
  {
    const o = 0.45 / Math.sin(3 * Math.PI / 8), apex = [XCe, choirRidge, 0], R0 = D.R0;
    const E = [[XCe, cw2 + 0.45], ...AV.map(([x, z]) => [XCe + (x - XCe) * (R0 + o) / R0, z * (R0 + o) / R0]), [XCe, -cw2 - 0.45]];
    for (let k = 0; k + 1 < E.length; k++) {
      const a = [E[k][0], ch, E[k][1]], b = [E[k + 1][0], ch, E[k + 1][1]], mx = (a[0] + b[0]) / 2 - XCe, mz = (a[2] + b[2]) / 2;
      tri(ROOF, a, apex, b, WHITE, [mx, 1, mz]);
      tri('wood', [a[0], a[1] - 0.12, a[2]], [apex[0], apex[1] - 0.12, apex[2]], [b[0], b[1] - 0.12, b[2]], tint(0.5), [0, -1, 0]);   // soffit seen from below
      quad(ROOF, [a[0], ch - 0.15, a[2]], a, b, [b[0], ch - 0.15, b[2]], WHITE, [mx, 0, mz]);                                            // fascia
    }
    box(ROOF, XNe - 0.1, choirRidge - 0.05, -0.17, XCe, choirRidge + 0.22, 0.17, tint(0.6), 'tnsew');
    for (let k = 0; k < 3; k++) {                       // cornice and plinth round the apse
      const p0 = AV[k], p1 = AV[k + 1], am = (apseA[k] + apseA[k + 1]) / 2, nx = Math.cos(am), nz = Math.sin(am);
      for (const [y0, y1, e] of [[ch - 0.4, ch - 0.1, 0.32], [-0.3, 0.7, 0.2]])
        hull8(S, [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0] + nx * e, y0, p1[1] + nz * e], [p0[0] + nx * e, y0, p0[1] + nz * e],
          [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [p1[0] + nx * e, y1, p1[1] + nz * e], [p0[0] + nx * e, y1, p0[1] + nz * e]], colTrim);
    }
  }
  if (hollow) for (const sd of [-1, 1]) colBox(cols, c.x0 + (XNe + AV[0][0]) / 2, c.zc + sd * (cw2 - wt / 2), 1, 0, (AV[0][0] - XNe) / 2, wt / 2, -0.3, ch, 'choir wall');
  else colBox(cols, c.x0 + (XNe + AV[0][0]) / 2, c.zc, 1, 0, (AV[0][0] - XNe) / 2, cw2, -0.3, ch, 'choir');
  for (let k = 0; k < 3; k++) {                       // the apse: one box per facet, as thick as the wall
    const p0 = AV[k], p1 = AV[k + 1], am = (apseA[k] + apseA[k + 1]) / 2, nx = Math.cos(am), nz = Math.sin(am), L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    colBox(cols, c.x0 + (p0[0] + p1[0]) / 2 - nx * wt / 2, c.zc + (p0[1] + p1[1]) / 2 - nz * wt / 2, nz, -nx, L / 2 + 0.05, wt / 2, -0.3, ch, 'apse');
  }
  return { ...D, lines, hollow };
}
