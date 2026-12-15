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
  return { pots: pots.length, grates: grates.length, posters: posters.length, potList: pots.slice(0, 40).map(t => [+t.x.toFixed(1), +t.z.toFixed(1), t.plant]), posterList: posters.map(t => [+t.x.toFixed(1), +t.z.toFixed(1), +t.yaw.toFixed(2)]) };
}
