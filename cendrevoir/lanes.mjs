// Cendrevoir: what the lanes, courts and back yards were missing. Pure layout and geometry in the town's own materials (they
// go into the wall-walk's meshes: build.mjs `high`, drawn and culled by high.mjs, so their roofs keep the rain off):
// - the three vaulted passages: a segmental stone arch at each mouth, oak joists and boards overhead (it was bare render, and
//   ashlar hanging in the air), a lantern on a hook in the middle (high.lamps: lit from dusk);
// - the old well: oak posts, a windlass with its rope and crank, a small tiled roof;
// - the communal orchard in the empty north-west corner under the town wall: apple trees, bee hives, a woodpile;
// - the yards behind the houses that have no kitchen garden (they were 40 identical empty lawns from every upstairs window):
//   a shed, an apple tree, a beer table, a clothes post, stepping stones, shrubs along the party wall, compost, a swing. Seeded
//   per yard; nothing within 0.3 m of anything that stands there already.
const hs = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
const OAK = [0.62, 0.5, 0.37], BOARD = [0.5, 0.41, 0.31], UP = [0, 1, 0], DOWN = [0, -1, 0], IRON = [0.2, 0.195, 0.19], DRESS = [0.8, 0.75, 0.66];
const mul = (c, k) => c.map(v => v * k);

export function buildLanes(A, cols, P, T, { obox, abox, cyl, cone, colBox, surf, yards, kitchens = [], windows = [], plots = [], lamps }) {
  const L = { trees: [], sheds: 0, yards: 0, items: [] };
  // ------------------------------------------------ passages (along x)
  for (const p of P.LANDMARKS.filter(l => l.under)) {
    const [x0, z0, x1, z1] = p.box, H = p.under, zm = (z0 + z1) / 2, h = (z1 - z0) / 2, D = 0.36, R = H > 4 ? 0.8 : 0.55, crown = H - 0.05;
    const rad = (h * h + R * R) / (2 * R), yAt = z => crown - rad + Math.sqrt(Math.max(0, rad * rad - (z - zm) * (z - zm))), N = 13;
    for (const [xo, s] of [[x0, 1], [x1, -1]]) { const xi = xo + s * D;
      for (let i = 0; i < N; i++) { const za = z0 + (z1 - z0) * i / N, zb = z0 + (z1 - z0) * (i + 1) / N, ya = yAt(za), yb = yAt(zb), key = i === (N - 1) / 2, c = mul(DRESS, key ? 1.06 : 0.93 + 0.1 * hs(i, xo)), out = key ? 0.05 : 0, xf = xo - s * out, top = H + (key ? 0.16 : 0);
        A.quad('dressed', [xf, ya, za], [xf, top, za], [xf, top, zb], [xf, yb, zb], c, [-s, 0, 0]);
        A.quad('dressed', [xi, ya, za], [xi, H, za], [xi, H, zb], [xi, yb, zb], mul(c, 0.9), [s, 0, 0]);
        A.quad('dressed', [xf, ya, za], [xi, ya, za], [xi, yb, zb], [xf, yb, zb], mul(c, 0.72), DOWN);
        if (key) { for (const [z, n] of [[za, -1], [zb, 1]]) A.quad('dressed', [xf, yAt(z), z], [xf, top, z], [xo, top, z], [xo, yAt(z), z], c, [0, 0, n]); A.quad('dressed', [xf, top, za], [xo, top, za], [xo, top, zb], [xf, top, zb], c, UP); } } }
    // boards, joists every 0.8 m, a wall plate each side
    const xa = x0 + D, xb = x1 - D, n = Math.round((xb - xa) / 0.8), yB = H - 0.012;
    A.quad('timber', [xa, yB, z0], [xb, yB, z0], [xb, yB, z1], [xa, yB, z1], mul(BOARD, 0.8), DOWN);
    for (let i = 0; i < n; i++) { const x = xa + (xb - xa) * (i + 0.5) / n, w = 0.075 + 0.015 * hs(i, x0); abox(A, 'timber', x - w, z0, x + w, z1, H - 0.21, yB, mul(OAK, 0.82 + 0.2 * hs(x0, i)), 'web'); }
    for (const [za, zb, f] of [[z0, z0 + 0.12, 'nb'], [z1 - 0.12, z1, 'sb']]) abox(A, 'timber', xa, za, xb, zb, H - 0.36, H - 0.21, mul(OAK, 0.8), f);
    const xl = xa + (xb - xa) * (Math.floor(n / 2) + 0.5) / n; lamps.push({ p: [xl, H - 0.2, zm], y: 0.035, w: 1.9, d: 1.9, k: 7 });
  }
  // ------------------------------------------------ the well
  const W = P.FEATURES.find(f => f.kind === 'well');
  if (W) { const x = W.x, z = W.z, r = W.r + 0.02, yT = 2.25, o = 0.62;
    for (const s of [-1, 1]) { abox(A, 'timber', x + s * r - 0.07, z - 0.07, x + s * r + 0.07, z + 0.07, 0, yT, OAK, 'nsew'); colBox(cols, x + s * r, z, 1, 0, 0.09, 0.09, 0, yT, 'well post');
      for (const t of [-1, 1]) A.quad('timber', [x + s * r - 0.03, yT - 0.42, z], [x + s * r + 0.03, yT - 0.42, z], [x + s * r + 0.03, yT + 0.02, z + t * 0.5], [x + s * r - 0.03, yT + 0.02, z + t * 0.5], mul(OAK, 0.9), [0, 1, -t]), A.quad('timber', [x + s * r - 0.03, yT - 0.5, z], [x + s * r + 0.03, yT - 0.5, z], [x + s * r + 0.03, yT - 0.06, z + t * 0.5], [x + s * r - 0.03, yT - 0.06, z + t * 0.5], mul(OAK, 0.7), [0, -1, t]); }
    abox(A, 'timber', x - r - 0.25, z - 0.06, x + r + 0.25, z + 0.06, yT, yT + 0.13, OAK, 'nsewb');
    // the drum (lying along x), the rope down into the shaft, the crank
    const drum = (xa, xb, rr, c, yy) => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, b = a + Math.PI / 4, m = (a + b) / 2, q = t => [yy + rr * Math.sin(t), z + rr * Math.cos(t)], [ya, za] = q(a), [yb, zb] = q(b); A.quad('timber', [xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb], c, [0, Math.sin(m), Math.cos(m)]); for (const [X, n] of [[xa, -1], [xb, 1]]) A.tri('timber', [X, yy, z], [X, ya, za], [X, yb, zb], c, [n, 0, 0]); } };
    drum(x - r + 0.08, x + r - 0.08, 0.085, mul(OAK, 1.05), 1.5); drum(x - 0.2, x + 0.22, 0.11, [0.72, 0.62, 0.44], 1.5);
    abox(A, 'timber', x + 0.1, z + 0.095, x + 0.125, z + 0.12, W.h - 0.42, 1.5, [0.74, 0.64, 0.46], 'nsew');
    abox(A, 'steel', x - r - 0.3, z - 0.015, x - r + 0.08, z + 0.015, 1.485, 1.515, IRON); abox(A, 'steel', x - r - 0.3, z - 0.015, x - r - 0.27, z + 0.015, 1.2, 1.5, IRON); abox(A, 'steel', x - r - 0.5, z - 0.015, x - r - 0.27, z + 0.015, 1.19, 1.22, IRON);
    const X0 = x - r - 0.35, X1 = x + r + 0.35, yR = yT + 0.62, yE = yT + 0.08;                         // the roof: tiles over boards
    for (const t of [-1, 1]) { const e = [z + t * o, yE], n = [0, 0.75, t * 0.65];
      A.quad('roof', [X0, e[1] + 0.05, e[0]], [X1, e[1] + 0.05, e[0]], [X1, yR + 0.05, z], [X0, yR + 0.05, z], [0.3, 0.155, 0.11], n);
      A.quad('timber', [X0, e[1], e[0]], [X1, e[1], e[0]], [X1, yR, z], [X0, yR, z], BOARD, n.map(v => -v));
      A.quad('timber', [X0, e[1], e[0]], [X1, e[1], e[0]], [X1, e[1] + 0.05, e[0]], [X0, e[1] + 0.05, e[0]], BOARD, [0, 0, t]); }
    for (const [X, n] of [[X0, -1], [X1, 1]]) { A.tri('timber', [X, yE, z - o], [X, yE, z + o], [X, yR + 0.05, z], BOARD, [n, 0, 0]); A.tri('timber', [X, yE, z - o], [X, yE, z + o], [X, yR, z], mul(BOARD, 0.8), [-n, 0, 0]); }
    abox(A, 'roof', X0 - 0.01, z - 0.06, X1 + 0.01, z + 0.06, yR + 0.01, yR + 0.09, [0.3, 0.155, 0.11], 'tnsew');
  }
  // ------------------------------------------------ the land gates: the town's arms in sandstone over the arch, on the street side
  for (const g of P.LANDMARKS.filter(l => l.gate)) { const gx = (g.box[0] + g.box[2]) / 2, z = g.box[1], y = 8.05, S = [0.84, 0.7, 0.6], f = [0, 0, -1];
    abox(A, 'dressed', gx - 0.82, z - 0.05, gx + 0.82, z, y, y + 2.0, mul(S, 0.86), 'tsewb');
    for (const [a, b, c, d] of [[-0.92, -0.78, 0, 2.0], [0.78, 0.92, 0, 2.0], [-0.92, 0.92, -0.12, 0.02]]) abox(A, 'dressed', gx + a, z - 0.12, gx + b, z, y + c, y + d, S, 'tsewb');
    abox(A, 'dressed', gx - 1.02, z - 0.2, gx + 1.02, z, y + 2.0, y + 2.14, mul(S, 1.05), 'tsewb');
    const zS = z - 0.13, sh = [[-0.52, 1.75], [0.52, 1.75], [0.52, 0.95], [0.4, 0.6], [0, 0.26], [-0.4, 0.6], [-0.52, 0.95]].map(([a, b]) => [gx + a, y + b]);
    for (let i = 0; i < sh.length; i++) { const a = sh[i], b = sh[(i + 1) % sh.length], n = [a[1] - b[1], b[0] - a[0]], c = [gx, y + 1.1]; if ((a[0] - c[0]) * n[0] + (a[1] - c[1]) * n[1] < 0) { n[0] = -n[0]; n[1] = -n[1]; }
      A.tri('dressed', [gx, y + 1.1, zS], [...a, zS], [...b, zS], [0.56, 0.3, 0.26], f); A.quad('dressed', [...a, zS], [...b, zS], [...b, z - 0.05], [...a, z - 0.05], S, [n[0], n[1], 0]); }
    const pale = [0.86, 0.82, 0.74], B = (a, b, c, d, col, t = 0.03) => abox(A, 'dressed', gx + a, zS - t, gx + b, zS, y + c, y + d, col, 'tsewb');
    B(-0.17, 0.17, 0.98, 1.5, pale); for (const a of [-0.17, -0.05, 0.07]) B(a, a + 0.1, 1.5, 1.6, pale); B(-0.05, 0.05, 0.98, 1.2, [0.25, 0.2, 0.18], 0.032);        // a tower, crenellated, its gate open
    for (let i = 0; i < 6; i++) for (const k of [0, 1]) { const w = 0.98 - 0.0, a = -0.4 + i * 0.8 / 6, dy = i % 2 ? 0.03 : -0.02; if (k && (i === 0 || i === 5)) continue; B(a, a + 0.8 / 6 + 0.004, 0.76 - k * 0.14 + dy, 0.82 - k * 0.14 + dy, pale, 0.025); }                         // the canal: two wavy bars
  }
  // ------------------------------------------------ back doors: into the yards and kitchen gardens, and the service doors of the courts
  // A leaf in a dressed surround standing proud of the wall (no hole: they are shut), where the ground-floor windows leave 1.2 m
  // of wall, nearest to `want` along it. Three kinds: ledged planks, two panels, half glazed with a dark pane.
  const DOORC = [[0.42, 0.33, 0.25], [0.3, 0.38, 0.33], [0.36, 0.42, 0.47], [0.5, 0.42, 0.33], [0.4, 0.24, 0.21]];
  const backDoor = (fx, fz, ax, az, nx, nz, half, want, k) => {
    const W2 = windows.filter(w => w.n[0] * nx + w.n[2] * nz > 0.95 && Math.abs((w.q[0][0] - fx) * nx + (w.q[0][2] - fz) * nz) < 0.7 && Math.min(...w.q.map(q => q[1])) < P.terrainY(fx, fz) + 2.55).map(w => { const a = w.q.map(q => (q[0] - fx) * ax + (q[2] - fz) * az); return [Math.min(...a), Math.max(...a)]; });
    let t = null; for (let d = 0; d < 2 * half && t === null; d += 0.05) for (const s of [1, -1]) { const c = want + s * d; if (Math.abs(c) < half - 0.75 && W2.every(([a, b]) => c + 0.6 < a || c - 0.6 > b) && plots.some(q => P.inObb(q, fx + ax * (c - 0.6) - nx * 0.3, fz + az * (c - 0.6) - nz * 0.3)) && plots.some(q => P.inObb(q, fx + ax * (c + 0.6) - nx * 0.3, fz + az * (c + 0.6) - nz * 0.3))) { t = c; break; } }
    if (t === null) return null;
    const x = fx + ax * t, z = fz + az * t, y = P.terrainY(x, z) + 0.17, hw = 0.43, h = 2.02, B = (mat, u, hu, d0, d1, y0, y1, c) => obox(A, mat, x + ax * u + nx * (d0 + d1) / 2, z + az * u + nz * (d0 + d1) / 2, ax, az, hu, (d1 - d0) / 2, y + y0, y + y1, c);
    const c = DOORC[Math.floor(hs(k, 3) * 5)], kind = Math.floor(hs(k, 7) * 3), st = mul(DRESS, 0.7 + 0.14 * hs(k, 5));
    for (const s of [-1, 1]) B('dressed', s * (hw + 0.075), 0.075, -0.02, 0.075, 0, h, st); B('dressed', 0, hw + 0.2, -0.02, 0.095, h, h + 0.2, mul(st, 1.04)); B('dressed', 0, hw + 0.16, -0.02, 0.3, -0.17, 0, mul(st, 0.94));
    B('timber', 0, hw, -0.02, 0.012, 0, h, c);
    if (kind === 0) { for (const yy of [0.25, 1.0, 1.72]) B('timber', 0, hw - 0.03, 0.012, 0.032, yy, yy + 0.11, mul(c, 0.86)); }
    else { for (const s of [-1, 1]) B('timber', s * (hw - 0.055), 0.055, 0.012, 0.03, 0, h, c); for (const [a, b] of [[0, 0.2], [0.88, 1.02], [h - 0.12, h]]) B('timber', 0, hw - 0.11, 0.012, 0.03, a, b, c); B('timber', 0, hw - 0.17, 0.012, 0.022, 0.27, 0.81, mul(c, 0.9));
      if (kind === 2) { B('steel', 0, hw - 0.11, 0.012, 0.016, 1.02, h - 0.12, [0.1, 0.115, 0.125]); B('timber', 0, 0.014, 0.012, 0.028, 1.02, h - 0.12, c); B('timber', 0, hw - 0.11, 0.012, 0.028, 1.44, 1.468, c); } else B('timber', 0, hw - 0.17, 0.012, 0.022, 1.09, h - 0.19, mul(c, 0.9)); }
    const sd = hs(k, 9) < 0.5 ? -1 : 1; B('steel', sd * (hw - 0.055), 0.02, 0.03, 0.036, 0.92, 1.1, IRON); B('steel', sd * (hw - 0.095), 0.055, 0.05, 0.064, 1.03, 1.05, [0.42, 0.4, 0.36]); B('steel', sd * (hw - 0.055), 0.008, 0.03, 0.06, 1.03, 1.05, [0.42, 0.4, 0.36]);
    colBox(cols, x + nx * 0.14, z + nz * 0.14, ax, az, hw + 0.16, 0.16, y - 0.17, y, 'back step'); (L.backs ??= []).push([x, z]); return t; };
  for (const [i, y] of [...yards, ...kitchens].entries()) if (y.depth > 3.2 && y.half > 1.6) y.door = backDoor(y.f[0], y.f[1], y.a[0], y.a[1], y.n[0], y.n[1], y.half, (hs(i, 41) - 0.5) * y.half, i);
  for (const [id, L0] of [['cour-ouest', [['n', -39.6], ['n', -27.2], ['e', 40], ['s', -29.5]]], ['cour-est', [['n', 27.4], ['s', 36.2], ['w', 42.5]]], ['cour-fontaine', [['s', -38.2]]]]) { const r = P.SPACES.find(q => q.id === id).rect;
    for (const [s, at0] of L0) { const e = s === 'e' || s === 'w', c = e ? (r[1] + r[3]) / 2 : (r[0] + r[2]) / 2, fx = e ? (s === 'e' ? r[2] : r[0]) : c, fz = e ? c : (s === 's' ? r[3] : r[1]); backDoor(fx, fz, e ? 0 : 1, e ? 1 : 0, s === 'w' ? 1 : s === 'e' ? -1 : 0, s === 'n' ? 1 : s === 's' ? -1 : 0, (e ? r[3] - r[1] : r[2] - r[0]) / 2, at0 - c, 100 + at0); } }
  // ------------------------------------------------ the two big courts: a bicycle shelter, the neighbours' raised beds, a hand pump
  { const x0 = -41.95, x1 = -37.75, zW = 58, zF = 56.0, yW = 2.62, yF = 2.2;                                  // against the blank end of Cour Ouest's south wall
    for (const x of [x0 + 0.1, (x0 + x1) / 2, x1 - 0.1]) { abox(A, 'timber', x - 0.05, zF + 0.05, x + 0.05, zF + 0.15, 0.06, yF - 0.05, OAK, 'nsew'); abox(A, 'dressed', x - 0.09, zF + 0.01, x + 0.09, zF + 0.19, 0, 0.07, DRESS); colBox(cols, x, zF + 0.1, 1, 0, 0.06, 0.06, 0, yF, 'shelter post');
      for (const n of [[-1, x - 0.035], [1, x + 0.035]]) A.quad('timber', [n[1], yF - 0.02, zF], [n[1], yF + 0.09, zF], [n[1], yW + 0.09, zW], [n[1], yW - 0.02, zW], mul(OAK, 0.9), [n[0], 0, 0]); A.quad('timber', [x - 0.035, yF - 0.02, zF], [x + 0.035, yF - 0.02, zF], [x + 0.035, yW - 0.02, zW], [x - 0.035, yW - 0.02, zW], mul(OAK, 0.8), DOWN); }
    abox(A, 'timber', x0, zF + 0.05, x1, zF + 0.15, yF - 0.05, yF + 0.07, OAK); const ny = [0, 0.98, -0.2];
    A.quad('timber', [x0 - 0.12, yF + 0.08, zF - 0.12], [x1 + 0.12, yF + 0.08, zF - 0.12], [x1 + 0.12, yW + 0.09, zW], [x0 - 0.12, yW + 0.09, zW], BOARD, ny.map(v => -v)); A.quad('roof', [x0 - 0.12, yF + 0.13, zF - 0.12], [x1 + 0.12, yF + 0.13, zF - 0.12], [x1 + 0.12, yW + 0.14, zW], [x0 - 0.12, yW + 0.14, zW], [0.29, 0.155, 0.11], ny);
    A.quad('timber', [x0 - 0.12, yF + 0.08, zF - 0.12], [x1 + 0.12, yF + 0.08, zF - 0.12], [x1 + 0.12, yF + 0.13, zF - 0.12], [x0 - 0.12, yF + 0.13, zF - 0.12], OAK, [0, 0, -1]); for (const [x, s] of [[x0 - 0.12, -1], [x1 + 0.12, 1]]) A.quad('timber', [x, yF + 0.08, zF - 0.12], [x, yF + 0.13, zF - 0.12], [x, yW + 0.14, zW], [x, yW + 0.09, zW], OAK, [s, 0, 0]); }
  const leafy = (x, z, y, w, h, k, c) => { for (let i = 0; i < 4; i++) { const a = i * 0.79 + k, cs = Math.cos(a) * w / 2, sn = Math.sin(a) * w / 2, P0 = [x - cs, y, z - sn], P1 = [x + cs, y, z + sn], P2 = [x + cs, y + h, z + sn], P3 = [x - cs, y + h, z - sn]; A.triUV('leafp', P0, P1, P2, [0, 0], [1, 0], [1, 1], c, null); A.triUV('leafp', P0, P2, P3, [0, 0], [1, 1], [0, 1], c, null); } };
  for (const [i, [x, z, ux, uz]] of [[-38.6, 41.2, 1, 0], [-38.3, 43.1, 1, 0], [38.6, 47.6, 0, 1], [36.9, 48.1, 0, 1]].entries()) { const nx = -uz, nz = ux, c = mul([0.6, 0.53, 0.43], 0.9 + 0.2 * hs(i, 61)), hw = 0.85, hd = 0.4;
    for (let r = 0; r < 3; r++) for (const s of [-1, 1]) { const j = mul(c, 0.92 + 0.14 * hs(i * 3 + r, s)); obox(A, 'timber', x + nx * s * hd, z + nz * s * hd, ux, uz, hw, 0.02, 0.02 + r * 0.165, 0.175 + r * 0.165, j); obox(A, 'timber', x + ux * s * hw, z + uz * s * hw, ux, uz, 0.02, hd - 0.02, 0.02 + r * 0.165, 0.175 + r * 0.165, j); }
    for (const s of [-1, 1]) for (const q of [-1, 1]) obox(A, 'timber', x + ux * s * (hw + 0.005) + nx * q * (hd + 0.005), z + uz * s * (hw + 0.005) + nz * q * (hd + 0.005), ux, uz, 0.045, 0.045, 0, 0.55, mul(c, 0.85));
    obox(A, 'garden', x, z, ux, uz, hw - 0.02, hd - 0.02, 0.1, 0.45, [0.8, 0.72, 0.6], 't'); colBox(cols, x, z, ux, uz, hw + 0.04, hd + 0.04, 0, 0.55, 'raised bed');
    for (let n = 0; n < 11; n++) { if (hs(i, n + 20) > 0.86) continue; const a = -0.7 + (n % 6) * 0.28 + 0.05 * hs(n, i), b = (n < 6 ? -0.18 : 0.17) + 0.06 * hs(i, n), T0 = hs(i + 5, Math.floor(n / 2)), tall = T0 > 0.7; leafy(x + ux * a + nx * b, z + uz * a + nz * b, 0.43, tall ? 0.24 : 0.3, tall ? 0.42 : 0.2, n * 1.3, T0 < 0.35 ? [0.75, 0.95, 0.7] : T0 < 0.7 ? [0.95, 1, 0.75] : [0.8, 0.9, 0.9]); } }
  { const x = 26.2, z = 47.4, G = [0.2, 0.27, 0.23];                                                       // Cour Est: the old cast-iron hand pump and its stone trough
    cyl(A, 'steel', x, z, 0.13, 0, 0.07, 10, G); cyl(A, 'steel', x, z, 0.075, 0.07, 1.0, 10, G); cyl(A, 'steel', x, z, 0.1, 1.0, 1.06, 10, mul(G, 1.15)); cyl(A, 'steel', x, z, 0.088, 1.06, 1.3, 10, G); cyl(A, 'steel', x, z, 0.1, 1.3, 1.34, 10, mul(G, 1.15)); cone(A, 'steel', x, z, 0.09, 1.34, 1.5, 10, G);
    abox(A, 'steel', x + 0.06, z - 0.025, x + 0.34, z + 0.025, 0.9, 0.95, G); abox(A, 'steel', x + 0.29, z - 0.025, x + 0.34, z + 0.025, 0.82, 0.9, G);                                                                            // the spout
    abox(A, 'steel', x - 0.17, z - 0.018, x - 0.06, z + 0.018, 1.18, 1.22, G); for (const [a, b, c, d] of [[-0.2, -0.17, 0.62, 1.32], [-0.2, -0.02, 1.32, 1.35]]) abox(A, 'steel', x + a, z - 0.015, x + b, z + 0.015, c, d, G);         // the handle, hanging
    const S = [0.72, 0.66, 0.58], X = x + 0.52; for (const [a, b, c, d] of [[-0.3, -0.22, -0.42, 0.42], [0.22, 0.3, -0.42, 0.42], [-0.22, 0.22, -0.42, -0.34], [-0.22, 0.22, 0.34, 0.42]]) abox(A, 'dressed', X + a, z + c, X + b, z + d, 0, 0.46, S); abox(A, 'dressed', X - 0.22, z - 0.34, X + 0.22, z + 0.34, 0, 0.3, mul(S, 0.55), 't');
    colBox(cols, x, z, 1, 0, 0.12, 0.12, 0, 1.4, 'hand pump'); colBox(cols, X, z, 1, 0, 0.3, 0.42, 0, 0.46, 'trough'); }
  // ------------------------------------------------ yards and the orchard: free ground only
  const { g, NX, NZ, C, x0: gx0, z0: gz0 } = surf, YARD = 5, at = (x, z) => { const i = Math.floor((x - gx0) / C), j = Math.floor((z - gz0) / C); return i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : g[j * NX + i]; };
  const SOL = cols.filter(c => c.c && c.h && c.t === 'box' && c.c[1] + c.h[1] > P.terrainY(c.c[0], c.c[2]) + 0.12 && c.c[1] - c.h[1] < 3 && !/^(ground|land)/.test(c.tag ?? '')).concat(cols.filter(c => c.t === 'cyl'));
  const near = (c, x, z) => { if (c.t === 'cyl') return Math.hypot(x - c.c[0], z - c.c[2]) - c.r; const dx = x - c.c[0], dz = z - c.c[2], s = Math.sin(c.yaw ?? 0), k = Math.cos(c.yaw ?? 0), u = Math.abs(dx * k - dz * s) - c.h[0], v = Math.abs(dx * s + dz * k) - c.h[2]; return Math.hypot(Math.max(u, 0), Math.max(v, 0)); };
  const placed = [], clear = (x, z, r) => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (at(x + Math.cos(a) * r, z + Math.sin(a) * r) !== YARD) return false; } return at(x, z) === YARD && placed.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + r + 0.25) && SOL.every(c => Math.hypot(c.c[0] - x, c.c[2] - z) > r + 12 || near(c, x, z) > r + 0.3); };
  const take = (kind, x, z, r) => { if (!clear(x, z, r)) return false; placed.push([x, z, r]); L.items.push({ kind, x, z, r }); return true; };
  const tree = (x, z) => { if (!clear(x, z, 1.5)) return false; placed.push([x, z, 0.7]); L.trees.push({ p: [+x.toFixed(2), +z.toFixed(2)], kind: 'apple', yard: true }); L.items.push({ kind: 'tree', x, z, r: 0.25 }); cols.push({ t: 'box', c: [x, 1.5, z], h: [0.2, 1.5, 0.2], yaw: 0, tag: 'tree' }); return true; };
  const card = (x, z, y, w, h, yaw, col) => { const c = Math.cos(yaw) * w / 2, s = Math.sin(yaw) * w / 2, a = [x - c, y, z - s], b = [x + c, y, z + s], d = [x + c, y + h, z + s], e = [x - c, y + h, z - s]; A.triUV('leafp', a, b, d, [0, 0], [1, 0], [1, 1], col, null); A.triUV('leafp', a, d, e, [0, 0], [1, 1], [0, 1], col, null); };
  const shrub = (x, z, r, h, k) => { for (let i = 0; i < 6; i++) { const a = i * 1.05 + k, q = i < 3 ? 0 : r * 0.35; card(x + Math.cos(a) * q, z + Math.sin(a) * q, i < 3 ? 0 : h * 0.18, r * 2 * (0.8 + 0.3 * hs(i, k)), h * (0.75 + 0.3 * hs(k, i)), a, [1, 1, 1]); } };
  const TONE = [[0.55, 0.47, 0.37], [0.42, 0.46, 0.4], [0.5, 0.36, 0.28], [0.62, 0.6, 0.54]];
  const shed = (x, z, ux, uz, k) => { const nx = -uz, nz = ux, hw = 1.05, hd = 0.8, c = TONE[Math.floor(k * 4)], y = 1.85, yr = 2.35, Q = (a, b, yy) => [x + ux * a + nx * b, yy, z + uz * a + nz * b], rf = k < 0.5 ? [0.29, 0.155, 0.11] : [0.16, 0.165, 0.17], V = 0.16;
    obox(A, 'timber', x, z, ux, uz, hw, hd, 0, y, c, 'nsew'); colBox(cols, x, z, ux, uz, hw, hd, 0, y, 'shed');
    for (const s of [-1, 1]) { A.tri('timber', Q(s * hw, -hd, y), Q(s * hw, hd, y), Q(s * hw, 0, yr), c, [ux * s, 0, uz * s]);
      const e = y - (yr - y) * V / hd, n = [nx * s * 0.55, 0.83, nz * s * 0.55]; A.quad('roof', Q(-hw - V, s * (hd + V), e + 0.03), Q(hw + V, s * (hd + V), e + 0.03), Q(hw + V, 0, yr + 0.03), Q(-hw - V, 0, yr + 0.03), rf, n); A.quad('timber', Q(-hw - V, s * (hd + V), e), Q(hw + V, s * (hd + V), e), Q(hw + V, 0, yr), Q(-hw - V, 0, yr), BOARD, n.map(v => -v)); A.quad('timber', Q(-hw - V, s * (hd + V), e), Q(hw + V, s * (hd + V), e), Q(hw + V, s * (hd + V), e + 0.03), Q(-hw - V, s * (hd + V), e + 0.03), BOARD, [nx * s, 0, nz * s]); }
    // the door on the side toward the house (-n), ledged, a latch
    const D = -hd - 0.025, dx = -0.35; obox(A, 'timber', ...[x + ux * dx + nx * (D + 0.012), z + uz * dx + nz * (D + 0.012)], ux, uz, 0.42, 0.013, 0.06, 1.75, mul(c, 0.72), 'snewt'); for (const yy of [0.35, 1.4]) obox(A, 'timber', x + ux * dx + nx * (D - 0.008), z + uz * dx + nz * (D - 0.008), ux, uz, 0.4, 0.01, yy, yy + 0.09, mul(c, 0.62), 'snewtb'); obox(A, 'steel', x + ux * (dx + 0.33) + nx * (D - 0.012), z + uz * (dx + 0.33) + nz * (D - 0.012), ux, uz, 0.05, 0.014, 0.95, 0.99, IRON); };
  const post = (mat, x, z, r, y0, y1, c) => cyl(A, mat, x, z, r, y0, y1, 6, c);
  const KINDS = { shed: (x, z, u, k) => { shed(x, z, u[0], u[1], k); L.sheds++; },
    table: (x, z, [ux, uz], k) => { const nx = -uz, nz = ux, c = k < 0.5 ? [0.78, 0.6, 0.36] : [0.6, 0.55, 0.48], gr = [0.2, 0.3, 0.22]; obox(A, 'timber', x, z, ux, uz, 1.0, 0.25, 0.74, 0.77, c); for (const s of [-1, 1]) { obox(A, 'timber', x + nx * s * 0.55, z + nz * s * 0.55, ux, uz, 1.0, 0.125, 0.45, 0.48, c); for (const e of [-1, 1]) { obox(A, 'steel', x + ux * e * 0.72 + nx * s * 0.18, z + uz * e * 0.72 + nz * s * 0.18, ux, uz, 0.015, 0.015, 0, 0.74, gr); for (const w of [-0.08, 0.08]) obox(A, 'steel', x + ux * e * 0.75 + nx * (s * 0.55 + w), z + uz * e * 0.75 + nz * (s * 0.55 + w), ux, uz, 0.013, 0.013, 0, 0.45, gr); } } colBox(cols, x, z, ux, uz, 1.0, 0.68, 0, 0.6, 'garden table'); },
    dryer: (x, z, [ux, uz], k) => { post('steel', x, z, 0.022, 0, 1.75, [0.6, 0.62, 0.63]); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + k, c = Math.cos(a), s = Math.sin(a), A0 = [x, 1.35, z], q = t => [x + c * t, 1.35 + 0.4 * t / 1.15, z + s * t]; A.quad('steel', A0, q(1.15), q(1.15).map((v, j) => j === 1 ? v + 0.025 : v), [x, 1.375, z], [0.6, 0.62, 0.63], [-s, 0, c]); A.quad('steel', A0, q(1.15), q(1.15).map((v, j) => j === 1 ? v + 0.025 : v), [x, 1.375, z], [0.6, 0.62, 0.63], [s, 0, -c]);
      const b = a + Math.PI / 2; for (const t of [0.5, 0.8, 1.1]) { const p = q(t), e = [x + Math.cos(b) * t, p[1], z + Math.sin(b) * t]; for (const n of [1, -1]) A.quad('steel', p, e, [e[0], e[1] + 0.008, e[2]], [p[0], p[1] + 0.008, p[2]], [0.75, 0.77, 0.78], [n * (c + Math.cos(b)), 0, n * (s + Math.sin(b))]); } } colBox(cols, x, z, 1, 0, 0.05, 0.05, 0, 1.7, 'clothes post'); },
    compost: (x, z, u) => { for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { obox(A, 'timber', x + u[0] * s * 0.5, z + u[1] * s * 0.5, u[0], u[1], 0.012, 0.5, 0.06 + i * 0.17, 0.18 + i * 0.17, [0.48, 0.42, 0.34]); obox(A, 'timber', x - u[1] * s * 0.5, z + u[0] * s * 0.5, u[0], u[1], 0.5, 0.012, 0.06 + i * 0.17, 0.18 + i * 0.17, [0.5, 0.43, 0.34]); } obox(A, 'garden', x, z, u[0], u[1], 0.485, 0.485, 0, 0.62, [0.8, 0.72, 0.6], 't'); colBox(cols, x, z, u[0], u[1], 0.52, 0.52, 0, 0.9, 'compost'); },
    swing: (x, z, [ux, uz], k) => { const nx = -uz, nz = ux, c = [0.6, 0.5, 0.38]; for (const s of [-1, 1]) { for (const t of [-1, 1]) { const f = [x + ux * s * 1.05 + nx * t * 0.75, z + uz * s * 1.05 + nz * t * 0.75], h = [x + ux * s * 1.05, z + uz * s * 1.05], w = 0.045; for (const [a, b, n] of [[ux * w, uz * w, 1], [ux * w, uz * w, -1]]) A.quad('timber', [f[0] - a, 0, f[1] - b], [f[0] + a, 0, f[1] + b], [h[0] + a, 2.1, h[1] + b], [h[0] - a, 2.1, h[1] - b], c, [nx * t * n, 0.35 * n, nz * t * n]); for (const n of [1, -1]) A.quad('timber', [f[0] + ux * w * n - nx * 0.045, 0, f[1] + uz * w * n - nz * 0.045], [f[0] + ux * w * n + nx * 0.045, 0, f[1] + uz * w * n + nz * 0.045], [h[0] + ux * w * n + nx * 0.045, 2.1, h[1] + uz * w * n + nz * 0.045], [h[0] + ux * w * n - nx * 0.045, 2.1, h[1] + uz * w * n - nz * 0.045], c, [ux * n, 0, uz * n]); } }
      obox(A, 'timber', x, z, ux, uz, 1.2, 0.05, 2.06, 2.16, c); obox(A, 'timber', x, z, ux, uz, 0.23, 0.09, 0.42, 0.45, [0.62, 0.2, 0.16]); for (const s of [-1, 1]) obox(A, 'timber', x + ux * s * 0.21, z + uz * s * 0.21, ux, uz, 0.01, 0.01, 0.44, 2.07, [0.66, 0.6, 0.48], 'nsew'); colBox(cols, x, z, ux, uz, 1.15, 0.7, 0, 2.1, 'swing'); },
    hive: (x, z, [ux, uz], k) => { const c = [[0.86, 0.84, 0.78], [0.5, 0.62, 0.72], [0.82, 0.7, 0.4], [0.55, 0.66, 0.5]][Math.floor(k * 4)]; for (const s of [-1, 1]) obox(A, 'timber', x + ux * s * 0.2, z + uz * s * 0.2, ux, uz, 0.03, 0.22, 0, 0.3, OAK, 'nsew'); obox(A, 'timber', x, z, ux, uz, 0.25, 0.22, 0.3, 0.56, c, 'nsewb'); obox(A, 'timber', x, z, ux, uz, 0.25, 0.22, 0.565, 0.8, mul(c, 0.92), 'nsew'); obox(A, 'steel', x, z, ux, uz, 0.28, 0.25, 0.8, 0.88, [0.62, 0.64, 0.65]); const n = [-uz, ux]; obox(A, 'timber', x - n[0] * 0.225, z - n[1] * 0.225, ux, uz, 0.13, 0.01, 0.33, 0.35, [0.06, 0.05, 0.04], 'snewt'); obox(A, 'timber', x - n[0] * 0.27, z - n[1] * 0.27, ux, uz, 0.18, 0.05, 0.3, 0.32, OAK); colBox(cols, x, z, ux, uz, 0.28, 0.25, 0, 0.88, 'hive'); } };
  const SIZE = { shed: 1.3, table: 1.2, dryer: 1.15, compost: 0.7, swing: 1.35, hive: 0.4 };
  for (const [i, y] of yards.entries()) {
    const u = y.a, n = y.n, W2 = y.half, dep = y.depth, R = k => hs(y.f[0] + k * 3.1, y.f[1] - k * 1.7), pos = (t, d) => [y.f[0] + u[0] * t + n[0] * d, y.f[1] + u[1] * t + n[1] * d]; if (dep < 4.5 || W2 < 1.9) continue; let any = 0; const td = y.door ?? 0; if (y.door !== null) placed.push([...pos(td, 0.75), 0.75]);
    const put = (k, t, d) => { const [x, z] = pos(t, d); if (!take(k, x, z, SIZE[k])) return false; KINDS[k](x, z, [n[1], -n[0]], R(9)); any++; return true; };      // (u, -n): the front looks back at the house
    const s = R(1) < 0.5 ? -1 : 1, far = Math.min(dep, 14) - 2.2;
    let sh = null; if (R(2) < 0.5) for (const t of [s * (W2 - 1.85), -s * (W2 - 1.85), 0]) if (put('shed', t, far)) { sh = [t, far]; break; }
    if (R(3) < 0.62) { const [x, z] = pos(-s * (W2 - 1.9) * (0.6 + 0.4 * R(4)), dep * (0.5 + 0.2 * R(5))); if (tree(x, z)) any++; }
    if (R(6) < 0.45) put('table', s * Math.max(0, W2 - 1.7) * R(7), 2.7); else if (R(6) < 0.8) put('dryer', s * Math.max(0, W2 - 1.6) * 0.7, 3.2 + R(7));
    if (R(8) < 0.24 && dep > 9) put('swing', 0, dep * 0.55); if (R(10) < 0.45) put('compost', -s * (W2 - 1.25), far + 0.4);
    if (sh || R(11) < 0.4) { const [t1, d1] = sh ?? [0, dep - 3]; for (let d = 1.0; d < d1 - 1.0; d += 0.72) { const [x, z] = pos(td + (t1 - td) * Math.min(1, d / 3) + (hs(d, i) - 0.5) * 0.1, d); if (at(x, z) === YARD && clear(x, z, 0.24)) obox(A, 'flags', x, z, u[0], u[1], 0.2 + 0.04 * hs(i, d), 0.2, 0, 0.022, mul([0.9, 0.88, 0.84], 0.85 + 0.2 * hs(d, i)), 'tnsew'); } }
    for (let k = 0, m = 2 + Math.floor(R(12) * 4); k < m; k++) { const [x, z] = pos(s * (W2 - 0.9), 1.6 + k * 1.15 + hs(k, i) * 0.4); if (take('shrub', x, z, 0.34)) { shrub(x, z, 0.36 + 0.2 * hs(k, i + 5), 0.6 + 0.6 * hs(i, k + 3), k + i); any++; } }
    if (any) L.yards++; }
  // the orchard: old rows, a gap where a tree died
  for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { if (hs(i + 2, j + 5) > 0.86) continue; tree(-111 + i * 7.6 + (hs(i, j) - 0.5) * 1.1, -115.5 + j * 7.3 + (hs(j, i) - 0.5) * 1.1); }
  for (let i = 0; i < 5; i++) { const x = -106.5 + i * 1.5 + hs(i, 3) * 0.3, z = -119.4 + hs(3, i) * 0.2; if (take('hive', x, z, SIZE.hive)) KINDS.hive(x, z, [-1, 0], hs(i, 8)); }
  if (take('compost', -96, -119.6, 0.7)) KINDS.compost(-96, -119.6, [1, 0]);
  return L;
}
