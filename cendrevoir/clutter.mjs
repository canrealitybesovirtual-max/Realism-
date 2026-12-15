// Cendrevoir: the small things of a lived-in town (step 4, second part; procedural, PS1 style, no cars).
// - Pots by the front doors: about half the house doors have them, in groups that differ (a pair either side, one
//   big pot, a cluster of three sizes), terracotta or glazed, holding a geranium, a clipped box ball, lavender or a fern.
// - Drain grates in the gutters every ~20 m: cast-iron with slots, flush with the setts.
// - Posters on blank wall: concerts, the wine fair, the cinema, a lost cat, the municipal elections; weathered and
//   torn at the corners, never across a window or a door.
// Every repeated thing is instanced with its own size, turn and colour so no two read as clones.
export function makeClutter(THREE, scene, P, T, M, mergeGeometries) {
  const hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), cc = new THREE.Color();
  const inst = (geo, mat, list, place, col, shadow = true) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, k) => { place(t, ps, q, sc); im.setMatrixAt(k, m4.compose(ps, q, sc)); if (col) im.setColorAt(k, col(t, cc)); });
    im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im; };
  // ------------------------------------------------ pots and plants
  const potGeo = (() => { const pr = [[0, 0], [0.12, 0], [0.14, 0.02], [0.17, 0.24], [0.2, 0.26], [0.2, 0.3], [0.16, 0.3], [0.15, 0.27], [0, 0.27]].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pr, 8).toNonIndexed(); })();                                     // 30 cm tall at scale 1
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const potMat = lam(0xffffff), plantMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const plantGeo = {
    ball: new THREE.IcosahedronGeometry(0.19, 1).translate(0, 0.45, 0),                              // clipped box
    gera: mergeGeometries([new THREE.IcosahedronGeometry(0.2, 0).scale(1.2, 0.7, 1.2).translate(0, 0.38, 0).toNonIndexed(),
      ...[0, 1, 2, 3, 4].map(k => new THREE.BoxGeometry(0.07, 0.07, 0.07).translate(Math.cos(k * 1.3) * 0.13, 0.5 + (k % 2) * 0.04, Math.sin(k * 1.3) * 0.13).toNonIndexed())]),
    lav: mergeGeometries([0, 1, 2, 3, 4, 5, 6].map(k => new THREE.ConeGeometry(0.035, 0.38, 4).translate(Math.cos(k * 0.9) * 0.08 * (k % 3), 0.45, Math.sin(k * 0.9) * 0.08 * (k % 3)).toNonIndexed())),
    fern: mergeGeometries([0, 1, 2, 3, 4, 5, 6].map(k => new THREE.ConeGeometry(0.05, 0.42, 3).rotateX(Math.PI / 2 - 0.5).translate(0, 0.34, 0.16).rotateY(k * 0.9).toNonIndexed()).concat([new THREE.IcosahedronGeometry(0.11, 0).translate(0, 0.32, 0).toNonIndexed()])),   // arching fronds round a crown
  };
  const PLANTS = { ball: '#3e5c2e', gera: '#3f6a2e', lav: '#7d7aa8', fern: '#4c7a38' }, POTC = ['#b4643e', '#a85a36', '#c27a52', '#8a8478', '#5b7a8a', '#6e4a3a'];
  const pots = [], PL = T.plots ?? [];
  const onPave = (x, z) => PL.some(pl => pl.pave > 0 && P.inObb(pl, x, z, pl.pave));          // the 12 cm raised pavement in front of a house

  for (const d of T.houseDoors ?? []) {
    const h = hs(d.o[0], d.o[1]); if (h < 0.48) continue;
    const pattern = h < 0.66 ? 'pair' : h < 0.82 ? 'one' : 'three', side = hs(d.o[1], d.s0) < 0.5 ? -1 : 1;
    const out = (s, dd, size, plant, k) => { const x = d.o[0] + d.r[0] * s + d.n[0] * dd, z = d.o[1] + d.r[1] * s + d.n[1] * dd;
      pots.push({ x, z, y: d.y + (onPave(x, z) ? 0.12 : 0), size, plant, c: POTC[Math.floor(hs(x, z + k) * POTC.length)], yaw: hs(z, x) * 6.28 }); };
    const sA = d.s0 - 0.5, sB = d.s1 + 0.5, dd = d.d + 0.3, kinds = ['ball', 'gera', 'lav', 'fern'], pk = kinds[Math.floor(hs(d.s1, d.o[0]) * 4)];
    if (pattern === 'pair') { const sz = 1.0 + hs(d.o[0], 3) * 0.45; out(sA, dd, sz, pk, 1); out(sB, dd, sz, pk, 2); }
    else if (pattern === 'one') out(side < 0 ? sA - 0.05 : sB + 0.05, dd + 0.05, 1.4 + hs(d.o[1], 4) * 0.4, pk, 3);
    else { const s = side < 0 ? sA : sB, sg = side < 0 ? -1 : 1; out(s, dd, 1.25, 'gera', 4); out(s + sg * 0.42, dd + 0.12, 0.9, kinds[Math.floor(hs(d.o[0], 9) * 4)], 5); out(s + sg * 0.2, dd + 0.42, 0.75, 'fern', 6); }
  }
  const potPlace = (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.setScalar(t.size); };
  inst(potGeo, potMat, pots, potPlace, (t, c) => c.set(t.c).multiplyScalar(0.85 + hs(t.x, 7) * 0.3));
  for (const kind of Object.keys(plantGeo)) inst(plantGeo[kind], plantMat, pots.filter(t => t.plant === kind), (t, pp, qq, ss) => { potPlace(t, pp, qq, ss); ss.multiplyScalar(0.85 + hs(t.z, 5) * 0.3); },
    (t, c) => { c.set(PLANTS[kind]).multiplyScalar(0.8 + hs(t.x, t.z) * 0.4); if (kind === 'gera') c.lerp(new THREE.Color(hs(t.z, 2) < 0.6 ? '#c8302a' : '#d86a8a'), 0.0); return c; });
  // geranium flowers: their own small instanced heads (red or pink)
  inst(new THREE.IcosahedronGeometry(0.06, 0), plantMat, pots.filter(t => t.plant === 'gera').flatMap(t => [0, 1, 2, 3].map(k => ({ ...t, k }))),
    (t, pp, qq, ss) => { const a = t.k * 1.57 + t.yaw, r = 0.12 * t.size; pp.set(t.x + Math.cos(a) * r, t.y + 0.52 * t.size + (t.k % 2) * 0.03, t.z + Math.sin(a) * r); qq.identity(); ss.setScalar(t.size); },
    (t, c) => c.set(hs(t.x, t.z) < 0.6 ? '#c8302a' : '#d86a8a'), false);
  // ------------------------------------------------ drain grates in the gutters
  const gc = document.createElement('canvas'); gc.width = 16; gc.height = 32; const gx = gc.getContext('2d');
  gx.fillStyle = '#26282a'; gx.fillRect(0, 0, 16, 32); gx.fillStyle = '#0a0b0c'; for (let y = 3; y < 30; y += 4) gx.fillRect(3, y, 10, 2); gx.fillStyle = '#3a3c3e'; gx.fillRect(0, 0, 16, 1); gx.fillRect(0, 31, 16, 1);
  const gt = new THREE.CanvasTexture(gc); gt.magFilter = THREE.NearestFilter; gt.colorSpace = THREE.SRGBColorSpace;
  const grates = [];
  for (const w of P.WAYS) { if (w.kind === 'passage' || w.kind === 'path' || w.kind === 'alley') continue;
    const r = w.w / 2 - 0.45;
    for (let i = 0; i + 1 < w.pts.length; i++) { const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let s = 6 + hs(ax, az) * 8; s < L - 4; s += 18 + hs(s, ax) * 6) for (const sd of [-1, 1]) {
        let x, z, ok = false;                                                                        // in from the edge to the first spot clear of the kerb
        for (let o = w.w / 2 - 0.2; o > 0.8; o -= 0.2) { x = ax + ux * s - uz * o * sd; z = az + uz * s + ux * o * sd;
          if (!PL.some(p => P.inObb(p, x, z, 0.3 + (p.pave || 0)))) { ok = true; x -= -uz * 0.2 * sd; z -= ux * 0.2 * sd; break; } }
        if (!ok || Math.abs(z) < P.CANAL.wharf + 0.5 || (T.houseDoors ?? []).some(dd => Math.hypot(dd.o[0] + dd.r[0] * (dd.s0 + dd.s1) / 2 - x, dd.o[1] + dd.r[1] * (dd.s0 + dd.s1) / 2 - z) < 2.2)) continue;
        grates.push({ x, z, y: P.terrainY(x, z), yaw: Math.atan2(ux, uz) }); } } }
  inst(new THREE.PlaneGeometry(0.32, 0.6).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: gt, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), grates,
    (t, pp, qq, ss) => { pp.set(t.x, t.y + 0.005, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); }, null, false);
  // ------------------------------------------------ posters on blank wall
  const PO = [['CONCERT', 'Orgue', 'Saint-Val · 10 oct.', '#2c3e6a', '#f2e8d0'], ['FÊTE DU VIN', '2026', 'Haut-Val · 17-18 oct.', '#7a1f2a', '#f4d98a'], ['CINÉMA', 'Le Lumière', 'ce soir 20h30', '#1d1d1d', '#e8c04a'],
    ['CHAT PERDU', 'Minou, tigré', 'tél. 03 89 ..', '#f2f0ea', '#222'], ['ÉLECTIONS', 'municipales', '2026', '#1f4a8a', '#ffffff'], ['BAL', 'des pompiers', 'samedi 21h', '#c25a1f', '#fff4e0']];
  const pc = document.createElement('canvas'); pc.width = 64 * PO.length; pc.height = 96; const px = pc.getContext('2d');
  PO.forEach(([a, b, c, bg, fg], i) => { const x0 = i * 64; px.fillStyle = bg; px.fillRect(x0, 0, 64, 96); px.fillStyle = fg; px.textAlign = 'center';
    px.font = 'bold 11px sans-serif'; px.fillText(a, x0 + 32, 20); px.font = '9px sans-serif'; px.fillText(b, x0 + 32, 36); px.fillRect(x0 + 10, 44, 44, 26); px.fillStyle = bg; px.fillRect(x0 + 13, 47, 38, 20);
    px.fillStyle = fg; px.font = '7px sans-serif'; px.fillText(c, x0 + 32, 84);
    px.fillStyle = 'rgba(120,110,90,0.25)'; for (let k = 0; k < 40; k++) px.fillRect(x0 + hs(i, k) * 64, hs(k, i + 7) * 96, 2, 2); });   // weathering spots
  const ptx = new THREE.CanvasTexture(pc); ptx.magFilter = THREE.NearestFilter; ptx.colorSpace = THREE.SRGBColorSpace;
  const posters = [], wins = T.windows ?? [], doorsAll = [...(T.houseDoors ?? []), ...(T.doors ?? [])];
  // candidates: every face of every house, every 1.5 m, where the ground 1 m out is open (a way or a space) and the wall
  // there is blank (no window, door or shopfront within reach); a sparse, spaced choice of them
  const segD = (s2, x, z) => { const dx = s2.b[0] - s2.a[0], dz = s2.b[2] - s2.a[2], L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - s2.a[0]) * dx + (z - s2.a[2]) * dz) / L2)); return Math.hypot(s2.a[0] + dx * t - x, s2.a[2] + dz * t - z); };
  const open = (x, z) => !PL.some(pl => P.inObb(pl, x, z)) && (P.WAYS.some(w => P.inWay(w, x, z)) || P.SPACES.some(sp => sp.kind !== 'park' && sp.kind !== 'garden' && P.inRect(sp.rect, x, z)));
  const inner = new Set(P.INTERIORS.map(I => I.plot));   // shops and rooms with see-through windows
  for (const pl of PL) { if (pl.church || pl.landmark || inner.has(pl.id)) continue;
    for (const [fu, fn, half, along] of [[1, 0, pl.hw, pl.hd], [-1, 0, pl.hw, pl.hd], [0, 1, pl.hd, pl.hw], [0, -1, pl.hd, pl.hw]]) {
      const nx = fu * pl.ux - fn * pl.uz, nz = fu * pl.uz + fn * pl.ux, tx = -nz, tz = nx;   // outward normal and the face's run
      for (let s = -along + 1; s <= along - 1; s += 1.5) {
        const x = pl.cx + nx * (half + 0.012) + tx * s, z = pl.cz + nz * (half + 0.012) + tz * s;
        if (hs(x * 0.7, z * 1.3) > 0.4 || !open(x + nx, z + nz)) continue;
        const y = 1.35 + hs(x, 3) * 0.5;
        const ya = P.terrainY(x, z) + y;   // the poster's rect on the wall (0.6 x 0.9) and a 0.2 m margin must miss every window on this face
        if (wins.some(wn => { let s0 = 1e9, s1 = -1e9, y0 = 1e9, y1 = -1e9, off = 0;
          for (const v of wn.q) { const dx = v[0] - x, dz = v[2] - z, ss = dx * tx + dz * tz; off = Math.max(off, Math.abs(dx * nx + dz * nz)); s0 = Math.min(s0, ss); s1 = Math.max(s1, ss); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }
          return off < 0.8 && s0 < 0.75 && s1 > -0.75 && y0 < ya + 0.8 && y1 > ya - 0.8; })) continue;
        if ((T.shopFronts ?? []).some(s2 => segD(s2, x, z) < 0.9)) continue;
        if (doorsAll.some(dd => { const dp = dd.p ?? (dd.o ? [dd.o[0] + dd.r[0] * (dd.s0 + dd.s1) / 2, dd.o[1] + dd.r[1] * (dd.s0 + dd.s1) / 2] : null); return dp && Math.hypot(dp[0] - x, dp[1] - z) < 1.6; })) continue;
        if (posters.some(o => Math.hypot(o.x - x, o.z - z) < 12)) continue;
        posters.push({ x, z, y: P.terrainY(x, z) + y, yaw: Math.atan2(nx, nz), k: Math.floor(hs(x, z) * PO.length), tilt: (hs(z, x) - 0.5) * 0.08 });
      } } }
  if (posters.length) {
    const g = new THREE.PlaneGeometry(0.6, 0.9, 2, 3), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { const xx = pos.getX(i), yy = pos.getY(i); if (Math.abs(xx) > 0.29 && yy > 0.44) pos.setZ(i, 0.04); }   // a torn top corner lifting off the wall
    const uv = g.attributes.uv, mats = PO.map((_, i) => { const t = ptx.clone(); t.repeat.set(1 / PO.length, 1); t.offset.set(i / PO.length, 0); t.needsUpdate = true; return new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }); });
    PO.forEach((_, i) => inst(g, mats[i], posters.filter(t => t.k === i), (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromEuler(e.set(0, t.yaw, t.tilt)); ss.set(1, 1, 1); }, null, false));
  }

  // ------------------------------------------------ washing lines across the courtyards
  // Lines from wall to wall (a pulley on a bracket each end) at first- or second-floor height, sagging 2-3 %; the
  // clothes pegged along them hang on the line's curve and swing in the wind (vertex shader, more toward the hem).
  const CL = [['shirt', 0.55, 0.72], ['shirtb', 0.55, 0.72], ['sheet', 1.5, 1.05], ['towel', 0.7, 0.6], ['dress', 0.5, 0.98], ['jeans', 0.46, 0.95], ['socks', 0.28, 0.32], ['tea', 0.45, 0.55]];
  const cw = 48, ch = 64, cc2 = document.createElement('canvas'); cc2.width = cw * CL.length; cc2.height = ch; const cx = cc2.getContext('2d');
  CL.forEach(([k], i) => { const x0 = i * cw, g2 = cx; g2.save(); g2.translate(x0, 0);
    const cloth = (c) => { g2.fillStyle = c; };
    if (k === 'shirt' || k === 'shirtb') { cloth(k === 'shirt' ? '#ecebe4' : '#7f9fc4'); g2.fillRect(10, 2, 28, 60); g2.fillRect(0, 2, 10, 26); g2.fillRect(38, 2, 10, 26);   // body and sleeves hung by the hem
      g2.fillStyle = 'rgba(0,0,0,0.13)'; g2.fillRect(23, 4, 2, 58); g2.fillRect(10, 54, 28, 8); for (let b = 0; b < 5; b++) g2.fillRect(26, 10 + b * 10, 2, 2); }
    else if (k === 'sheet') { cloth('#f1efe8'); g2.fillRect(0, 0, 48, 64); g2.fillStyle = 'rgba(0,0,0,0.08)'; for (let f = 0; f < 6; f++) g2.fillRect(4 + f * 8, 0, 2, 64); g2.fillStyle = '#c9d6e4'; g2.fillRect(0, 58, 48, 3); }
    else if (k === 'towel') { cloth('#d8c39a'); g2.fillRect(0, 0, 48, 64); g2.fillStyle = '#a8443a'; g2.fillRect(0, 8, 48, 6); g2.fillRect(0, 50, 48, 6); g2.fillStyle = 'rgba(255,255,255,0.18)'; for (let y = 0; y < 64; y += 3) g2.fillRect(0, y, 48, 1); }
    else if (k === 'dress') { cloth('#9b2f34'); g2.beginPath(); g2.moveTo(12, 0); g2.lineTo(36, 0); g2.lineTo(46, 64); g2.lineTo(2, 64); g2.fill(); g2.fillStyle = 'rgba(255,240,220,0.5)'; for (let d = 0; d < 30; d++) g2.fillRect(6 + hs(d, 1) * 36, 6 + hs(d, 2) * 54, 2, 2); }
    else if (k === 'jeans') { cloth('#3d5577'); g2.fillRect(4, 0, 40, 18); g2.fillRect(4, 0, 18, 64); g2.fillRect(26, 0, 18, 64); g2.fillStyle = 'rgba(255,255,255,0.12)'; g2.fillRect(10, 20, 6, 30); g2.fillRect(32, 20, 6, 30); g2.fillStyle = '#c8a050'; g2.fillRect(4, 2, 40, 1); }
    else if (k === 'socks') { cloth('#4a4a50'); g2.fillRect(4, 0, 16, 50); g2.fillRect(4, 40, 24, 14); g2.fillStyle = '#8a3030'; g2.fillRect(26, 0, 16, 50); g2.fillRect(26, 40, 22, 14); }
    else { cloth('#efe9dc'); g2.fillRect(0, 0, 48, 64); g2.fillStyle = 'rgba(40,80,160,0.55)'; for (let a = 0; a < 48; a += 8) g2.fillRect(a, 0, 3, 64); for (let b = 0; b < 64; b += 8) g2.fillRect(0, b, 48, 3); }
    g2.restore(); });
  const clTex = new THREE.CanvasTexture(cc2); clTex.magFilter = THREE.NearestFilter; clTex.colorSpace = THREE.SRGBColorSpace;
  const lines = [], courts = P.SPACES.filter(sp => sp.kind === 'court');
  const wallAt = (x, z, y) => PL.some(pl => P.inObb(pl, x, z) && P.terrainY(x, z) + pl.eaves > y + 1);
  for (const sp of courts) { const [x0, z0, x1, z1] = sp.rect, W = x1 - x0, D = z1 - z0, cand = [];
    if (W <= 16) for (const f of [0.25, 0.5, 0.75]) cand.push([[x0, z0 + D * f], [x1, z0 + D * f], [-0.3, 0], [0.3, 0]]);
    if (D <= 16) for (const f of [0.3, 0.7]) cand.push([[x0 + W * f, z0], [x0 + W * f, z1], [0, -0.3], [0, 0.3]]);
    for (const [ax, az, bx, bz] of [[x0, z0, 1, 1], [x1, z0, -1, 1], [x0, z1, 1, -1], [x1, z1, -1, -1]]) {   // across a corner
      const a = 4 + hs(ax, az) * 3, b = 4 + hs(az, ax) * 3; cand.push([[ax, az + bz * a], [ax + bx * b, az], [-0.3 * bx, 0], [0, -0.3 * bz]]); }
    let n = 0;
    for (let ci = 0; ci < cand.length && n < 3; ci++) { const [A, B, oa, ob] = cand[(ci * 5 + Math.floor(hs(x0, z1) * 7)) % cand.length];
      const y = P.terrainY((A[0] + B[0]) / 2, (A[1] + B[1]) / 2) + 3.4 + hs(A[0] + ci, B[1]) * 2.4;
      if (!wallAt(A[0] + oa[0], A[1] + oa[1], y) || !wallAt(B[0] + ob[0], B[1] + ob[1], y)) continue;
      const sd = (px, pz) => { const dx = B[0] - A[0], dz = B[1] - A[1], t = Math.max(0, Math.min(1, ((px - A[0]) * dx + (pz - A[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(A[0] + dx * t - px, A[1] + dz * t - pz); };
      if (P.LAMPS.some(lp => sd(lp.p[0], lp.p[1]) < 1.2)) continue;   // never through a lantern
      if (lines.some(l => Math.abs(l.y - y) < 0.6 && Math.hypot((l.A[0] + l.B[0]) / 2 - (A[0] + B[0]) / 2, (l.A[1] + l.B[1]) / 2 - (A[1] + B[1]) / 2) < 2)) continue;
      lines.push({ A, B, y, sag: 0.02 + hs(y, A[0]) * 0.012 }); n++; } }
  const lineGeos = [], clothPos = [], clothUv = [], clothNrm = [], clothHang = [], clothPh = [], clothIdx = [];
  const lineAt = (l, t) => { const L = Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]); return [l.A[0] + (l.B[0] - l.A[0]) * t, l.y - 4 * l.sag * L * t * (1 - t), l.A[1] + (l.B[1] - l.A[1]) * t]; };
  for (const l of lines) { const L = Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]), dx = (l.B[0] - l.A[0]) / L, dz = (l.B[1] - l.A[1]) / L, nx = -dz, nz = dx;
    for (let i = 0; i < 12; i++) { const p0 = lineAt(l, i / 12), p1 = lineAt(l, (i + 1) / 12), sl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      const g = new THREE.BoxGeometry(0.014, 0.014, sl); g.lookAt(new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])); g.translate((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); lineGeos.push(g.toNonIndexed()); }
    for (const [t, sx] of [[0, 1], [1, -1]]) { const p = lineAt(l, t);   // bracket into the wall and the pulley wheel
      lineGeos.push(new THREE.BoxGeometry(0.03, 0.03, 0.22).lookAt(new THREE.Vector3(dx, 0, dz)).translate(p[0] - dx * 0.11 * sx, p[1] + 0.02, p[2] - dz * 0.11 * sx).toNonIndexed());
      lineGeos.push(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 8).rotateX(Math.PI / 2).lookAt(new THREE.Vector3(nx, 0, nz)).translate(p[0], p[1], p[2]).toNonIndexed()); }
    // clothes: fill the line with a seeded run of items, gaps between, the middle third fuller
    let s = 0.5 + hs(L, l.y) * 0.6;
    while (s < L - 0.6) { const k = Math.floor(hs(s * 3.1 + l.y, L) * CL.length), [, w, h] = CL[k]; if (s + w > L - 0.4) break;
      const t0 = s / L, t1 = (s + w) / L, ph = hs(s, l.y) * 6.28, u0 = k / CL.length, u1 = (k + 1) / CL.length, base = clothPos.length / 3;
      for (let r = 0; r <= 3; r++) for (let c2 = 0; c2 <= 2; c2++) { const t = t0 + (t1 - t0) * c2 / 2, top = lineAt(l, t), hang = h * r / 3;
        clothPos.push(top[0], top[1] - hang - 0.01, top[2]); clothUv.push(u0 + (u1 - u0) * c2 / 2, 1 - r / 3); clothNrm.push(nx, 0, nz); clothHang.push(hang); clothPh.push(ph); }
      for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 2; c2++) { const a = base + r * 3 + c2; clothIdx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
      for (const pt of [t0 + 0.06 / L, t1 - 0.06 / L]) { const p = lineAt(l, pt); lineGeos.push(new THREE.BoxGeometry(0.012, 0.06, 0.02).translate(p[0], p[1] - 0.015, p[2]).toNonIndexed()); }   // pegs
      s += w + 0.12 + hs(s, L) * 0.5; } }
  const clothU = { uT: { value: 0 } };
  if (lines.length) {
    const lm = new THREE.Mesh(mergeGeometries(lineGeos), lam(0x5a5650)); lm.castShadow = true; lm.receiveShadow = true; scene.add(lm);
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(clothPos, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(clothUv, 2));
    cg.setAttribute('normal', new THREE.Float32BufferAttribute(clothNrm, 3)); cg.setAttribute('aHang', new THREE.Float32BufferAttribute(clothHang, 1)); cg.setAttribute('aPh', new THREE.Float32BufferAttribute(clothPh, 1)); cg.setIndex(clothIdx); cg.computeBoundingSphere();
    const cm = new THREE.MeshLambertMaterial({ map: clTex, side: THREE.DoubleSide, alphaTest: 0.5 });
    cm.onBeforeCompile = sh => { sh.uniforms.uT = clothU.uT;
      sh.vertexShader = 'uniform float uT; attribute float aHang; attribute float aPh;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float sw = sin(uT * 1.7 + aPh) * 0.6 + sin(uT * 3.1 + aPh * 1.7) * 0.25 + 0.35;   // gusting, mostly one way
        transformed += normal * sw * 0.22 * aHang * aHang; transformed.y += abs(sw) * 0.08 * aHang * aHang;`); };
    cm.customProgramCacheKey = () => 'cloth1';
    const cmesh = new THREE.Mesh(cg, cm); cmesh.castShadow = true; cmesh.receiveShadow = true; cmesh.frustumCulled = false; scene.add(cmesh); }
  return { update: dt => { clothU.uT.value += dt; }, lines: lines.length, lineList: lines.map(l => [l.A, l.B, +l.y.toFixed(1)]), pots: pots.length, grates: grates.length, posters: posters.length, potList: pots.slice(0, 40).map(t => [+t.x.toFixed(1), +t.z.toFixed(1), t.plant]), posterList: posters.map(t => [+t.x.toFixed(1), +t.z.toFixed(1), +t.yaw.toFixed(2)]) };
}
