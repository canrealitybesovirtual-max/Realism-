// Cendrevoir: the small things of a lived-in town (step 4, second part; procedural, PS1 style, no cars).
// - Pots by the front doors: about half the house doors have them, in groups that differ (a pair either side, one
//   big pot, a cluster of three sizes), terracotta or glazed, holding a geranium, a clipped box ball, lavender or a fern.
// - Drain grates in the gutters every ~20 m: cast-iron with slots, flush with the setts.
// - Posters on blank wall: concerts, the wine fair, the cinema, a lost cat, the municipal elections; weathered and
//   torn at the corners, never across a window or a door.
// Every repeated thing is instanced with its own size, turn and colour so no two read as clones.
import { houseNumbers } from './errandplan.mjs';
import { wets } from './wet.mjs';
import { WINDGLSL } from './wind.mjs';
import { standBy } from './facade-plan.mjs';
// parasols open and close with the terrace: wound up over ~2.5 s, the furled one hidden once the canopy is out
function terraceTick(TER, dt, isOpen, night) {
  if (!TER.canopy) return;
  let dirty = false, done = false;
  for (let i = 0; i < TER.tables.length; i++) { const t = TER.tables[i], want = isOpen(t.shop) && night < 0.4 ? 1 : 0;
    if (t.k === want) continue; t.k = want > t.k ? Math.min(1, t.k + dt * 0.4) : Math.max(0, t.k - dt * 0.4); dirty = true; if (t.k === want) done = true;
    const e = t.k * t.k * (3 - 2 * t.k), a = t.yaw + Math.PI / 8, c = Math.cos(a), s = Math.sin(a);
    const r = Math.max(0.0001, e), y0 = t.y - (1 - e) * 0.25;                      // the canopy runs up the pole as it opens
    const set = (im, sx, sy) => { im.instanceMatrix.array.set([c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sx, 0, c * sx, 0, t.x, y0, t.z, 1], i * 16); };
    set(TER.canopy, r, 1); set(TER.ribs, r, 1);
    const f = TER.furl.instanceMatrix.array, fa = t.yaw, fc = Math.cos(fa), fs = Math.sin(fa), k = e < 0.15 ? 1 : 0;
    f.set([fc * k, 0, -fs * k, 0, 0, k, 0, 0, fs * k, 0, fc * k, 0, t.x, t.y, t.z, 1], i * 16);
  }
  if (dirty) { TER.canopy.instanceMatrix.needsUpdate = TER.ribs.instanceMatrix.needsUpdate = TER.furl.instanceMatrix.needsUpdate = true; }
  return done;                                                                     // a parasol has just gone up or come down: the rain asks again what is under cover
}
import { cheeses, crate, loaves, makeHeaps, paint, slate, slateMat, stallCloth } from './squares.mjs';
export function makeClutter(THREE, scene, P, T, M, mergeGeometries, WU = null) {
  const hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), cc = new THREE.Color();
  const inst = (geo, mat, list, place, col, shadow = true) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, k) => { place(t, ps, q, sc); im.setMatrixAt(k, m4.compose(ps, q, sc)); if (col) im.setColorAt(k, col(t, cc)); });
    im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im; };
  // ------------------------------------------------ pots and plants
  const potGeo = (() => { const pr = [[0, 0], [0.12, 0], [0.14, 0.02], [0.17, 0.24], [0.2, 0.26], [0.2, 0.3], [0.16, 0.3], [0.15, 0.27], [0, 0.27]].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pr, 8).toNonIndexed(); })();                                     // 30 cm tall at scale 1
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const potMat = lam(0xffffff);
  // plants: crossed alpha cards painted leaf by leaf on one 5-cell canvas (64 px: clipped box, geranium leaves,
  // geranium flower umbels, lavender spikes, a fern frond), normals pointing out from the plant's middle so a clump
  // lights as one mass; nothing is a solid blob
  const PC = document.createElement('canvas'); PC.width = 320; PC.height = 64; const pg = PC.getContext('2d');
  const R = (a, b) => hs(a * 1.31 + 0.7, b * 0.77 + 3.1);
  const leaf = (x, y, rx, ry, rot, c) => { pg.save(); pg.translate(x, y); pg.rotate(rot); pg.fillStyle = c; pg.beginPath(); pg.ellipse(0, 0, rx, ry, 0, 0, 6.283); pg.fill(); pg.restore(); };
  for (let i = 0; i < 520; i++) { const a = R(i, 1) * 6.283, r = Math.sqrt(R(i, 2)) * 29; if (r > 26 && R(i, 3) < 0.5) continue;   // box: small dense leaves, lighter new growth at the edge
    const g = 0.85 + R(i, 4) * 0.55 + (r / 29) * 0.3; leaf(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 2.4, 1.4, R(i, 5) * 3, `rgb(${Math.floor(50 * g)},${Math.floor(66 * g)},${Math.floor(38 * g)})`); }
  for (let i = 0; i < 16; i++) { const a = R(i, 11) * 6.283, r = 6 + R(i, 12) * 18, x = 96 + Math.cos(a) * r, y = 34 + Math.sin(a) * r * 0.85, rr = 7 + R(i, 13) * 4;   // geranium: round scalloped leaves with the dark zone ring
    pg.strokeStyle = '#3b5a2a'; pg.lineWidth = 1; pg.beginPath(); pg.moveTo(96, 60); pg.lineTo(x, y); pg.stroke();
    leaf(x, y, rr, rr * 0.9, 0, i % 3 ? '#48683a' : '#53713f'); pg.strokeStyle = 'rgba(60,40,25,0.55)'; pg.lineWidth = 2; pg.beginPath(); pg.arc(x, y, rr * 0.55, 0, 6.283); pg.stroke(); leaf(x, y, rr * 0.25, rr * 0.25, 0, '#5a7a45'); }
  for (let u = 0; u < 4; u++) { const cx = 140 + (u % 2) * 22 + R(u, 21) * 6, cy = 18 + Math.floor(u / 2) * 22 + R(u, 22) * 6;   // geranium umbels (white, tinted per pot)
    pg.strokeStyle = '#3b5a2a'; pg.beginPath(); pg.moveTo(cx, cy); pg.lineTo(160, 63); pg.stroke();
    for (let k = 0; k < 14; k++) { const a = R(u * 20 + k, 23) * 6.283, r = R(u * 20 + k, 24) * 8; for (let q2 = 0; q2 < 5; q2++) leaf(cx + Math.cos(a) * r + Math.cos(q2 * 1.26) * 1.6, cy + Math.sin(a) * r + Math.sin(q2 * 1.26) * 1.6, 1.4, 1.1, q2, R(k, u) < 0.3 ? '#d8d0cc' : '#f4eeea'); } }
  for (let i = 0; i < 26; i++) { const x0 = 224, xt = 196 + R(i, 31) * 56, yt = 4 + R(i, 32) * 14;   // lavender: grey-green stems, purple spikes on the top third
    pg.strokeStyle = '#7d8f6c'; pg.lineWidth = 1; pg.beginPath(); pg.moveTo(x0 + (R(i, 33) - 0.5) * 10, 63); pg.lineTo(xt, yt); pg.stroke();
    for (let k = 0; k < 7; k++) { const t = k / 7 * 0.32; leaf(xt + (x0 - xt) * t, yt + (63 - yt) * t, 1.6, 1.2, 0, k % 2 ? '#6f5a9e' : '#8a74b8'); } }
  pg.strokeStyle = '#4a6a2a'; pg.lineWidth = 2; pg.beginPath(); pg.moveTo(288, 63); pg.lineTo(288, 1); pg.stroke();   // fern frond: pinnae shortening to the tip
  for (let k = 0; k < 20; k++) { const y = 60 - k * 3, w = 14 * (1 - k / 21) + 2; for (const sd of [-1, 1]) { pg.strokeStyle = k % 2 ? '#4f8a34' : '#5c9a3c'; pg.lineWidth = 2; pg.beginPath(); pg.moveTo(288, y); pg.lineTo(288 + sd * w, y - 2); pg.stroke(); } }
  const plantTex = new THREE.CanvasTexture(PC); plantTex.magFilter = THREE.NearestFilter; plantTex.colorSpace = THREE.SRGBColorSpace;
  const plantMat = new THREE.MeshLambertMaterial({ map: plantTex, alphaTest: 0.5, side: THREE.DoubleSide });
  // far off the small copies of the cards average their gaps in and fell under the cut (from the tower the flower beds were bare soil): they fill up with distance instead, as the fir boughs do (tex.mjs)
  plantMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `{ vec2 q = vMapUv * vec2(textureSize(map, 0)); float lod = 0.5 * log2(max(max(dot(dFdx(q), dFdx(q)), dot(dFdy(q), dFdy(q))), 1.0)); diffuseColor.a *= 1.0 + 0.6 * lod; }
    #include <alphatest_fragment>`); }; plantMat.customProgramCacheKey = () => 'plant1';
  const cell = (g, c) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (c + uv.getX(i)) / 5); return g; };
  const radial = (g, cy) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), (p.getY(i) - cy) * 0.8 + 0.12, p.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; };
  const shell = (n, r, cy, size, c, seed, yMin = -1) => { const gs = []; for (let k = 0; k < n; k++) {   // cards round a ball
    const a = R(seed, k) * 6.283, el = Math.max(yMin, (R(k, seed) - 0.4) * 2.2) , g = cell(new THREE.PlaneGeometry(size, size), c);
    g.rotateX((R(seed + 1, k) - 0.5) * 2.4); g.rotateY(R(k, seed + 2) * 6.283); g.translate(Math.cos(a) * Math.cos(el) * r, cy + Math.sin(el) * r * 0.9, Math.sin(a) * Math.cos(el) * r); gs.push(g); } return gs; };
  const plantGeo = {
    ball: radial(mergeGeometries([...shell(22, 0.11, 0.46, 0.24, 0, 1), ...shell(10, 0.05, 0.46, 0.2, 0, 7)]), 0.46),                      // clipped box: a dense ball of leaf cards
    gera: radial(mergeGeometries(shell(12, 0.11, 0.38, 0.26, 1, 3, -0.3)), 0.36),
    lav: radial(mergeGeometries([0, 1, 2, 3].map(k => cell(new THREE.PlaneGeometry(0.42, 0.44), 3).translate(0, 0.49, 0).rotateY(k * 0.785 + 0.2))), 0.4),
    fern: radial(mergeGeometries([0, 1, 2, 3, 4, 5, 6, 7].map(k => { const g = cell(new THREE.PlaneGeometry(0.1, 0.46, 1, 6), 4), p = g.attributes.position;   // fronds arching out and over
      for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.23) / 0.46; p.setXYZ(i, p.getX(i), 0.3 + 0.3 * t - 0.32 * t * t * (0.7 + 0.3 * R(k, 5)), t * 0.36); }
      return g.rotateY(k * 0.785 + R(k, 6) * 0.4); })), 0.32),
  };
  const flowerGeo = radial(mergeGeometries(shell(6, 0.1, 0.55, 0.21, 2, 9, 0.2)), 0.45);
  const PLANTED = [], plant = (role, im, x = {}) => { if (im) PLANTED.push({ role, im, ...x }); return im; };      // what the seasons replant (planting.mjs)
  const PLANTS = { ball: '#ffffff', gera: '#ffffff', lav: '#ffffff', fern: '#ffffff' }, POTC = ['#b4643e', '#a85a36', '#c27a52', '#8a8478', '#5b7a8a', '#6e4a3a'];
  const pots = [], PL = T.plots ?? [];

  for (const d of T.houseDoors ?? []) {
    const h = hs(d.o[0], d.o[1]); if (h < 0.48) continue;
    const pattern = h < 0.66 ? 'pair' : h < 0.82 ? 'one' : 'three', side = hs(d.o[1], d.s0) < 0.5 ? -1 : 1;
    const out = (s, dd, size0, plant, k) => { const f = standBy(P, T, d, s, dd, size0); if (!f) return; const { x, z, y, size } = f;   // never half off the end of the pavement (facade-plan.mjs)
      pots.push({ x, z, y, size, plant, c: POTC[Math.floor(hs(x, z + k) * POTC.length)], yaw: hs(z, x) * 6.28 }); };
    const sA = d.s0 - 0.5, sB = d.s1 + 0.5, dd = d.d + 0.3, kinds = ['ball', 'gera', 'lav', 'fern'], pk = kinds[Math.floor(hs(d.s1, d.o[0]) * 4)];
    if (pattern === 'pair') { const sz = 1.0 + hs(d.o[0], 3) * 0.45; out(sA, dd, sz, pk, 1); out(sB, dd, sz, pk, 2); }
    else if (pattern === 'one') out(side < 0 ? sA - 0.05 : sB + 0.05, dd + 0.05, 1.4 + hs(d.o[1], 4) * 0.4, pk, 3);
    else { const s = side < 0 ? sA : sB, sg = side < 0 ? -1 : 1; out(s, dd, 1.25, 'gera', 4); out(s + sg * 0.42, dd + 0.12, 0.9, kinds[Math.floor(hs(d.o[0], 9) * 4)], 5); out(s + sg * 0.2, dd + 0.42, 0.75, 'fern', 6); }
  }
  const potPlace = (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.setScalar(t.size); };
  inst(potGeo, potMat, pots, potPlace, (t, c) => c.set(t.c).multiplyScalar(0.85 + hs(t.x, 7) * 0.3));
  for (const kind of Object.keys(plantGeo)) { const im = inst(plantGeo[kind], plantMat, pots.filter(t => t.plant === kind), (t, pp, qq, ss) => { potPlace(t, pp, qq, ss); ss.multiplyScalar(0.85 + hs(t.z, 5) * 0.3); },
    (t, c) => c.setRGB(0.85 + hs(t.x, t.z) * 0.3, 0.9 + hs(t.z, t.x) * 0.2, 0.85 + hs(t.x, 1) * 0.25)); if (kind === 'gera') plant('leaf', im); if (kind === 'lav') plant('lav', im, { group: 'lav' }); }
  // geranium flowers: umbel cards over the leaves, red or pink per pot
  plant('flower', inst(flowerGeo, plantMat, pots.filter(t => t.plant === 'gera'), (t, pp, qq, ss) => { potPlace(t, pp, qq, ss); ss.multiplyScalar(0.85 + hs(t.z, 5) * 0.3); },
    (t, c) => c.set(hs(t.x, t.z) < 0.6 ? '#e0392f' : '#ec84a2'), false));
  // ------------------------------------------------ drain grates in the gutters
  const gc = document.createElement('canvas'); gc.width = 16; gc.height = 32; const gx = gc.getContext('2d');
  gx.fillStyle = '#585a59'; gx.fillRect(0, 0, 16, 32); gx.fillStyle = '#17191a'; for (let y = 3; y < 30; y += 4) gx.fillRect(3, y, 10, 2); gx.fillStyle = '#6f716e'; gx.fillRect(0, 0, 16, 1); gx.fillRect(0, 31, 16, 1);
  const gt = new THREE.CanvasTexture(gc); gt.magFilter = THREE.NearestFilter; gt.colorSpace = THREE.SRGBColorSpace;
  const grates = [];
  for (const w of P.WAYS) { if (w.kind === 'passage' || w.kind === 'path' || w.kind === 'alley') continue;
    const r = w.w / 2 - 0.45;
    for (let i = 0; i + 1 < w.pts.length; i++) { const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let s = 6 + hs(ax, az) * 8; s < L - 4; s += 18 + hs(s, ax) * 6) for (const sd of [-1, 1]) {
        let x, z, ok = false;                                                                        // in from the edge to the first spot clear of the kerb
        for (let o = w.w / 2 - 0.2; o > 0.8; o -= 0.2) { x = ax + ux * s - uz * o * sd; z = az + uz * s + ux * o * sd;
          if (!PL.some(p => P.inObb(p, x, z, 0.3 + (p.pave || 0)))) { ok = true; x -= -uz * 0.2 * sd; z -= ux * 0.2 * sd; break; } }
        if (!ok || Math.abs(z) < P.CANAL.wharf + 0.5 || P.TREES.some(t => Math.hypot(t.p[0] - x, t.p[1] - z) < 1.15) || (T.houseDoors ?? []).some(dd => Math.hypot(dd.o[0] + dd.r[0] * (dd.s0 + dd.s1) / 2 - x, dd.o[1] + dd.r[1] * (dd.s0 + dd.s1) / 2 - z) < 2.2)) continue;
        grates.push({ x, z, y: P.terrainY(x, z), yaw: Math.atan2(ux, uz) }); } } }
  { const S = T.surf, free = (x, z) => { const i = Math.floor((x - S.x0) / S.C), j = Math.floor((z - S.z0) / S.C), v = S.g[j * S.NX + i]; if (v !== 1 && v !== 2) return false; const y = P.terrainY(x, z);
      for (const c of T.colliders ?? []) { if (!c.c) continue; const dx = x - c.c[0], dz = z - c.c[2]; if (Math.abs(dx) > 14 || Math.abs(dz) > 14) continue; const w = c.h?.[0] ?? c.r ?? 0.5, d = c.h?.[2] ?? c.r ?? 0.5, hy = c.h?.[1] ?? c.hh ?? 1; if (w > 13 || d > 13 || c.c[1] + hy < y + 0.05 || c.c[1] - hy > y + 2) continue;
        const cs = Math.cos(c.yaw ?? 0), sn = Math.sin(c.yaw ?? 0), a = dx * cs - dz * sn, b = dx * sn + dz * cs; if (Math.abs(a) < w + 0.65 && Math.abs(b) < d + 0.65) return false; }
      return !PL.some(p => P.inObb(p, x, z, 1 + (p.pave || 0))) && !P.TREES.some(t => Math.hypot(t.p[0] - x, t.p[1] - z) < 1.5) && !(P.LAMPS ?? []).some(l => Math.hypot(l.p[0] - x, l.p[1] - z) < 0.8) && Math.abs(x) > 2 && !(P.MARKET ?? []).some(m => Math.hypot(m.x - x, m.z - z) < 1.9) && !(P.BENCHES ?? []).some(b => Math.hypot((b.p?.[0] ?? b.x) - x, (b.p?.[1] ?? b.z) - z) < 1.6); };
    for (const [x0, z0] of P.SQUARE_DRAINS) for (let n = 0; n < 60; n++) { const r = 0.42 * Math.sqrt(n), a = n * 2.4, x = x0 + r * Math.cos(a), z = z0 + r * Math.sin(a); if (free(x, z)) { grates.push({ x, z, y: P.terrainY(x, z), yaw: 0, sq: true }); break; } } }
  inst(new THREE.PlaneGeometry(0.32, 0.6).rotateX(-Math.PI / 2), wets(Object.assign(new THREE.MeshLambertMaterial({ map: gt, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -3 }), { defines: { SN_GND: '0.35' } }), 0.35, true), grates,
    (t, pp, qq, ss) => { pp.set(t.x, t.y + 0.005, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); }, null, false);

  // ------------------------------------------------ cast-iron manhole covers down the middle of the streets, every 30-40 m
  const MHC = document.createElement('canvas'); MHC.width = MHC.height = 32; const mh = MHC.getContext('2d');
  mh.fillStyle = '#5a5956'; mh.beginPath(); mh.arc(16, 16, 15.5, 0, 6.3); mh.fill(); mh.strokeStyle = '#7c7a74'; mh.lineWidth = 2; mh.beginPath(); mh.arc(16, 16, 13, 0, 6.3); mh.stroke();
  mh.strokeStyle = '#3a3937'; mh.lineWidth = 1; for (let k = -10; k <= 10; k += 4) { mh.beginPath(); mh.moveTo(16 + k, 4); mh.lineTo(16 + k, 28); mh.stroke(); mh.beginPath(); mh.moveTo(4, 16 + k); mh.lineTo(28, 16 + k); mh.stroke(); }
  mh.fillStyle = '#8c8a82'; mh.font = 'bold 6px sans-serif'; mh.textAlign = 'center'; mh.fillText('EAUX', 16, 18);
  const mhTex = new THREE.CanvasTexture(MHC); mhTex.magFilter = THREE.NearestFilter; mhTex.colorSpace = THREE.SRGBColorSpace;
  const holes = [];
  for (const w of P.WAYS) { if (w.kind === 'passage' || w.kind === 'path' || w.kind === 'alley' || !(w.w > 5)) continue;
    for (let i = 0; i + 1 < w.pts.length; i++) { const [a, b] = [w.pts[i], w.pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 12) continue;
      for (let t = 9 + hs(a[0], b[1]) * 10; t < L - 6; t += 30 + hs(t, a[0]) * 10) { const x = a[0] + (b[0] - a[0]) * t / L + (hs(t, 3) - 0.5) * 1.2, z = a[1] + (b[1] - a[1]) * t / L;
        if (Math.abs(z) < P.CANAL.wharf + 1 || PL.some(pl => P.inObb(pl, x, z, 0.5)) || P.BRIDGES?.some?.(br => Math.abs(x - (br.x ?? 1e9)) < 6)) continue;
        holes.push({ x, z, y: P.terrainY(x, z) + 0.006, yaw: hs(x, z) * 6.28 }); } } }
  inst(new THREE.CircleGeometry(0.33, 12).rotateX(-Math.PI / 2), wets(Object.assign(new THREE.MeshLambertMaterial({ map: mhTex, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -3 }), { defines: { SN_GND: '0.35' } }), 0.35, true), holes,
    (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); }, null, false);

  // ------------------------------------------------ the church clock: a painted dial over the rose on the west front, hands on the time
  const CK = { h: null, m: null };
  { const C0 = P.CHURCH, cx0 = C0.x0 - 0.07, cy = 25.3, cz = C0.zc, Rr = 1.3;
    const DC = document.createElement('canvas'); DC.width = DC.height = 128; const dc = DC.getContext('2d');
    dc.fillStyle = '#1c2c4a'; dc.beginPath(); dc.arc(64, 64, 63, 0, 6.3); dc.fill(); dc.strokeStyle = '#c8a040'; dc.lineWidth = 5; dc.beginPath(); dc.arc(64, 64, 60, 0, 6.3); dc.stroke();
    dc.lineWidth = 1.5; dc.beginPath(); dc.arc(64, 64, 42, 0, 6.3); dc.stroke();
    const RN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']; dc.fillStyle = '#d8b050'; dc.font = 'bold 11px serif'; dc.textAlign = 'center'; dc.textBaseline = 'middle';
    RN.forEach((t, k) => { const a = k / 12 * 6.283 - Math.PI / 2; dc.save(); dc.translate(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50); dc.rotate(a + Math.PI / 2); dc.fillText(t, 0, 0); dc.restore(); });
    for (let k = 0; k < 60; k++) { const a = k / 60 * 6.283; dc.fillRect(64 + Math.cos(a) * 41 - 0.5, 64 + Math.sin(a) * 41 - 0.5, 1.4, 1.4); }
    const dTex = new THREE.CanvasTexture(DC); dTex.colorSpace = THREE.SRGBColorSpace; dTex.anisotropy = 4;
    const face = new THREE.Mesh(new THREE.CircleGeometry(Rr, 24), new THREE.MeshLambertMaterial({ map: dTex })); face.position.set(cx0, cy, cz); face.rotation.y = -Math.PI / 2; scene.add(face);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(Rr + 0.04, 0.06, 6, 24), lam(0xb8923e)); rim.position.copy(face.position); rim.rotation.y = -Math.PI / 2; scene.add(rim);
    const gold = lam(0xd8b050), hand = (L, w) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, L, 0.03).translate(0, L / 2 - 0.08, 0), gold); g.add(m);
      g.position.set(cx0 - 0.04, cy, cz); g.rotation.y = -Math.PI / 2; scene.add(g); return g; };
    CK.h = hand(0.75, 0.1); CK.m = hand(1.1, 0.06);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 4), gold); boss.position.set(cx0 - 0.07, cy, cz); scene.add(boss); }
  const clockTo = min => { const m = ((min % 1440) + 1440) % 1440; CK.m.rotation.z = -(m % 60) / 60 * 6.283; CK.h.rotation.z = -(m / 60 % 12) / 12 * 6.283; };   // seen from the west: clockwise
  // ------------------------------------------------ posters on blank wall
  const PO = [['CONCERT', 'Orgue', 'Saint-Val · 10 oct.', '#2c3e6a', '#f2e8d0'], ['FÊTE DU VIN', '2026', 'Haut-Val · 17-18 oct.', '#7a1f2a', '#f4d98a'], ['CINÉMA', 'Le Lumière', 'ce soir 20h30', '#1d1d1d', '#e8c04a'],
    ['CHAT PERDU', 'Minou, tigré', 'tél. 03 89 ..', '#f2f0ea', '#222'], ['ÉLECTIONS', 'municipales', '2026', '#1f4a8a', '#ffffff'], ['BAL', 'des pompiers', 'samedi 21h', '#c25a1f', '#fff4e0']];
  const pc = document.createElement('canvas'); pc.width = 64 * PO.length; pc.height = 96; const px = pc.getContext('2d');
  const poDraw = L => L.forEach(([a, b, c, bg, fg], i) => { const x0 = i * 64; px.fillStyle = bg; px.fillRect(x0, 0, 64, 96); px.fillStyle = fg; px.textAlign = 'center';
    px.font = 'bold 11px sans-serif'; px.fillText(a, x0 + 32, 20, 60); px.font = '9px sans-serif'; px.fillText(b, x0 + 32, 36, 60); px.fillRect(x0 + 10, 44, 44, 26); px.fillStyle = bg; px.fillRect(x0 + 13, 47, 38, 20);
    px.fillStyle = fg; px.font = '7px sans-serif'; px.fillText(c, x0 + 32, 84, 60);
    px.fillStyle = 'rgba(120,110,90,0.25)'; for (let k = 0; k < 40; k++) px.fillRect(x0 + hs(i, k) * 64, hs(k, i + 7) * 96, 2, 2); });   // weathering spots
  poDraw(PO); const ptx = new THREE.CanvasTexture(pc); ptx.magFilter = THREE.NearestFilter; ptx.colorSpace = THREE.SRGBColorSpace;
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
    g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(posters.map(t => t.k)), 1));   // which poster: one draw for all of them
    const pm = new THREE.MeshLambertMaterial({ map: ptx, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    pm.onBeforeCompile = sh => { sh.vertexShader = 'attribute float aK;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vec2((aK + uv.x) / ' + PO.length + '.0, uv.y);'); };
    pm.customProgramCacheKey = () => 'poster1';
    inst(g, pm, posters, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromEuler(e.set(0, t.yaw, t.tilt)); ss.set(1, 1, 1); }, null, false);
  }


  // ------------------------------------------------ the Belvedere parterre: gravel, box-edged beds, asters, yew cones
  const PT = P.PARTERRE; const parterre = { cards: 0 };
  if (PT) {
    const tile = (n, paint) => { const c = document.createElement('canvas'); c.width = c.height = n; paint(c.getContext('2d'), n); const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; };
    const gravel = tile(64, (g, n) => { g.fillStyle = '#a59a82'; g.fillRect(0, 0, n, n); for (let i = 0; i < 900; i++) { const v = 120 + R(i, 41) * 90; g.fillStyle = `rgb(${v | 0},${(v * 0.95) | 0},${(v * 0.82) | 0})`; g.fillRect(R(i, 42) * n | 0, R(i, 43) * n | 0, 1 + (R(i, 44) < 0.2), 1); }
      g.fillStyle = 'rgba(60,50,40,0.25)'; for (let i = 0; i < 120; i++) g.fillRect(R(i, 45) * n | 0, R(i, 46) * n | 0, 1, 1); });
    const soil = tile(32, (g, n) => { g.fillStyle = '#3a2c20'; g.fillRect(0, 0, n, n); for (let i = 0; i < 260; i++) { const v = 30 + R(i, 51) * 40; g.fillStyle = `rgb(${v + 14 | 0},${v | 0},${v * 0.7 | 0})`; g.fillRect(R(i, 52) * n | 0, R(i, 53) * n | 0, 1, 1); } });
    const [gx0, gz0, gx1, gz1] = PT.gravel, Y = PT.y;
    const flat = (x0, z0, x1, z1, tex, rep, dy) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, Y + dy, (z0 + z1) / 2), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / rep, uv.getY(i) * (z1 - z0) / rep); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -1 - dy * 100, polygonOffsetUnits: -2 }));
      m.receiveShadow = true; scene.add(m); return m; };
    flat(gx0, gz0, gx1, gz1, gravel, 1.6, 0.012);
    // seen from the tower the small cards are a pixel or less and the beds were bare earth: with distance the earth takes the mean of what grows on it, leaf green flecked with the flowers (uBed: how full the bed stands, planting.mjs)
    const uBed = parterre.uBed = { value: 1 };
    for (const b of PT.beds) { const m = flat(b[0], b[1], b[2], b[3], soil, 0.8, 0.02).material; m.onBeforeCompile = sh => { sh.uniforms.uBed = uBed; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBed;').replace('#include <map_fragment>', `#include <map_fragment>
      { float far = smoothstep(11.0, 34.0, length(vViewPosition)) * uBed; vec2 q = vMapUv * 0.8, c = floor(q / 0.34), d = floor(q / 1.3); float h = fract(sin(dot(c, vec2(41.3, 17.9))) * 4375.8), k = fract(sin(dot(d, vec2(12.7, 71.1))) * 9137.5);
        vec3 fl = k < 0.25 ? vec3(0.23, 0.13, 0.30) : k < 0.5 ? vec3(0.42, 0.27, 0.07) : k < 0.7 ? vec3(0.30, 0.07, 0.09) : k < 0.85 ? vec3(0.45, 0.43, 0.36) : vec3(0.36, 0.17, 0.24);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.075, 0.125, 0.04), fl, h < 0.42 ? 0.75 : 0.12), far); }`); }; m.customProgramCacheKey = () => 'bed1'; }
    // box edging: a core of dense leaf texture (the gaps between leaves read as shadow) furred with leaf cards on top and both faces
    const H = PT.hedge, cores = [], fur = [], core = new THREE.MeshLambertMaterial({ map: plantTex, color: 0xd8e8c8 });
    const coreUV = g => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (0.25 + uv.getX(i) * 0.5) / 5, 0.25 + uv.getY(i) * 0.5); return g; };
    let k2 = 0;
    for (const b of PT.beds) for (const [x0, z0, x1, z1] of [[b[0], b[1], b[2], b[1] + H.w], [b[0], b[3] - H.w, b[2], b[3]], [b[0], b[1] + H.w, b[0] + H.w, b[3] - H.w], [b[2] - H.w, b[1] + H.w, b[2], b[3] - H.w]]) {
      const lx = x1 - x0, lz = z1 - z0, along = lx > lz, L = Math.max(lx, lz);
      for (let s0 = 0; s0 < L - 0.01; s0 += 0.5) { const sl = Math.min(0.5, L - s0), cx = along ? x0 + s0 + sl / 2 : (x0 + x1) / 2, cz = along ? (z0 + z1) / 2 : z0 + s0 + sl / 2;   // in 0.5 m pieces: UVs stay leaf-sized
        cores.push(coreUV(new THREE.BoxGeometry(along ? sl : H.w - 0.04, H.h - 0.04, along ? H.w - 0.04 : sl)).translate(cx, Y + (H.h - 0.04) / 2, cz).toNonIndexed()); }
      for (let s0 = 0.06; s0 < L; s0 += 0.13) for (const f of [0, 1, 2]) { k2++;   // top, one face, the other
        const t = cell(new THREE.PlaneGeometry(0.2, 0.2), 0), j = (R(k2, 61) - 0.5) * 0.05, h = f === 0 ? H.h - 0.02 : 0.08 + R(k2, 62) * (H.h - 0.16), o = f === 0 ? j : (f === 1 ? -1 : 1) * (H.w / 2 - 0.02);
        t.rotateX(f === 0 ? -Math.PI / 2 + (R(k2, 63) - 0.5) * 0.9 : (R(k2, 63) - 0.5) * 0.9); if (f) t.rotateY((along ? 0 : Math.PI / 2) + (R(k2, 64) - 0.5) * 0.8); else t.rotateY(R(k2, 64) * 6.28);
        const n = t.attributes.normal; for (let i = 0; i < n.count; i++) { const nx = f === 0 ? 0 : (along ? 0 : (f === 1 ? -1 : 1)), nz = f === 0 ? 0 : (along ? (f === 1 ? -1 : 1) : 0); n.setXYZ(i, nx * 0.7, f === 0 ? 1 : 0.55, nz * 0.7); }
        t.translate(along ? x0 + s0 : (x0 + x1) / 2 + o, Y + h, along ? (z0 + z1) / 2 + o : z0 + s0); fur.push(t.toNonIndexed()); } }
    const cm = new THREE.Mesh(mergeGeometries(cores), core); cm.castShadow = cm.receiveShadow = true; scene.add(cm);
    const fm = new THREE.Mesh(mergeGeometries(fur), plantMat); fm.castShadow = fm.receiveShadow = true; scene.add(fm); parterre.cards = fur.length;
    // in the beds: October asters and chrysanthemums in drifts (each clump a leaf mound and flower cards, colour by drift), a yew cone in the middle
    const clumps = [], cones = [], DRIFT = ['#8a6ac8', '#c86aa8', '#e8e0d8', '#d8902a', '#a8324a'];
    PT.beds.forEach((b, bi) => { const cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2; cones.push({ x: cx, y: Y, z: cz, size: 3.6, yaw: bi });
      for (let x = b[0] + H.w + 0.32; x < b[2] - H.w - 0.2; x += 0.5) for (let z = b[1] + H.w + 0.32; z < b[3] - H.w - 0.2; z += 0.5) {
        if (Math.hypot(x - cx, z - cz) < 0.75) continue; const jx = x + (R(x, z) - 0.5) * 0.2, jz = z + (R(z, x) - 0.5) * 0.2;
        clumps.push({ x: jx, y: Y + 0.02, z: jz, size: 1.05 + R(jx, jz) * 0.4, yaw: R(jz, 3) * 6.28, c: DRIFT[(Math.floor((jx + 20) / 2.2) + bi + Math.floor((jz + 200) / 1.8)) % DRIFT.length] }); } });
    const cPlace = (t, pp, qq, ss) => { pp.set(t.x, t.y - 0.27 * t.size, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.setScalar(t.size); };   // the plant without its pot
    plant('leaf', inst(plantGeo.gera, plantMat, clumps, cPlace, (t, c) => c.setRGB(0.8 + R(t.x, 1) * 0.2, 0.85 + R(t.z, 1) * 0.15, 0.8)), { group: 'bed' });
    plant('bed', inst(flowerGeo, plantMat, clumps, cPlace, (t, c) => c.set(t.c).multiplyScalar(0.9 + R(t.x, t.z) * 0.2), false), { group: 'bed' });
    const coneG = radial(mergeGeometries([...Array(150)].map((_, k) => { const t = 1 - Math.sqrt(1 - 0.97 * (k + 0.5) / 150), a = k * 2.39996, g = cell(new THREE.PlaneGeometry(0.1, 0.1), 0);   // a clipped yew cone: small sprays lying in its shorn surface
      g.rotateX(-0.35 + (R(k, 72) - 0.5) * 0.7).rotateY(Math.PI / 2 - a + (R(k, 73) - 0.5) * 0.9); return g.translate(Math.cos(a) * 0.205 * (1 - t), 0.275 + t * 0.56, Math.sin(a) * 0.205 * (1 - t)).toNonIndexed(); }).concat([coreUV(new THREE.ConeGeometry(0.2, 0.58, 12)).translate(0, 0.55, 0).toNonIndexed()])), 0.45);

    // (the viewing table and the coin telescope: squares.mjs)
    inst(coneG, plantMat, cones, (t, pp, qq, ss) => { pp.set(t.x, t.y - 0.27 * 2.2, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(2.2, 2.6, 2.2); }, (t, c) => c.setRGB(0.55, 0.62, 0.5));
  }




  // ------------------------------------------------ wall lanterns beside a third of the front doors, lit from dusk
  const lanterns = [];
  for (const d of T.houseDoors ?? []) { if (hs(d.o[0] * 2.3, d.o[1] * 0.7) > 0.36 || P.INTERIORS.some(q => q.plot === d.id && q.hotel)) continue;      // (the hotel has its own pair)
    const at = s => [d.o[0] + d.r[0] * s + d.n[0] * 0.17, d.o[1] + d.r[1] * s + d.n[1] * 0.17], own = ([x, z]) => PL.some(pl => pl.id === d.id && P.inObb(pl, x - d.n[0] * 0.35, z - d.n[1] * 0.35));      // d.o is on the wall face (d.d is 0.3 m out)
    const L2 = [at(d.s0 - 0.6), at(d.s1 + 0.6)]; if (hs(d.s0, d.o[1]) >= 0.5) L2.reverse(); if (!own(L2[0])) continue; const [x, z] = L2[0];   // only on the house's own wall, never on the neighbour's front
    lanterns.push({ x, z, y: d.y + 2.25, yaw: Math.atan2(d.n[0], d.n[1]) }); }
  const lanWall = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), lanGlass = new THREE.MeshBasicMaterial({ color: 0x6a6458 }), LAN_ON = new THREE.Color(0xffd890), LAN_OFF = new THREE.Color(0x6a6458);
  if (lanterns.length) {
    const lp = (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); };
    inst(mergeGeometries([new THREE.BoxGeometry(0.03, 0.03, 0.2).translate(0, 0.2, -0.08), new THREE.CylinderGeometry(0.08, 0.06, 0.04, 4).rotateY(Math.PI / 4).translate(0, -0.02, 0),   // bracket, base,
      new THREE.ConeGeometry(0.13, 0.12, 4).rotateY(Math.PI / 4).translate(0, 0.3, 0), new THREE.SphereGeometry(0.025, 5, 3).translate(0, 0.38, 0),                                        // cap, finial,
      ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => new THREE.BoxGeometry(0.014, 0.24, 0.014).translate(a * 0.065, 0.12, b * 0.065))].map(g => g.toNonIndexed())), lam(0x1e2022), lanterns, lp);   // corner bars
    inst(new THREE.CylinderGeometry(0.075, 0.06, 0.22, 4).rotateY(Math.PI / 4).translate(0, 0.12, 0), lanGlass, lanterns, lp, null, false);
    const gc2 = document.createElement('canvas'); gc2.width = gc2.height = 32; const g3 = gc2.getContext('2d'), gr2 = g3.createRadialGradient(16, 16, 0, 16, 16, 16);   // the light it throws on the wall
    gr2.addColorStop(0, 'rgba(255,255,255,1)'); gr2.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr2.addColorStop(1, 'rgba(255,255,255,0)'); g3.fillStyle = gr2; g3.fillRect(0, 0, 32, 32);
    const im2 = inst(new THREE.PlaneGeometry(2.2, 2.6).translate(0, -0.25, -0.15), lanWall, lanterns, lp, null, false); if (im2) { lanWall.map = new THREE.CanvasTexture(gc2); im2.receiveShadow = false; } }
  const nightLanterns = k => { lanGlass.color.copy(LAN_OFF).lerp(LAN_ON, Math.min(1, k * 1.4)).multiplyScalar(1 + k * 1.6); lanWall.color.setRGB(0.55, 0.33, 0.15).multiplyScalar(k * k * 0.6); lanWall.visible = k > 0.02; };

  // ------------------------------------------------ house numbers: blue enamel plates beside the front doors (odd one side, even the other)
  const NUMS = [];                                                                    // which number a door has: errandplan.mjs (the notes on the doors use the same addresses)
  for (const { d, num } of houseNumbers(P, T)) { const sIn = hs(d.s0, d.o[1]) < 0.5 ? d.s1 + 0.42 : d.s0 - 0.42;   // the side away from the lantern
    const wx = d.o[0] + d.r[0] * sIn - d.n[0] * 0.15, wz = d.o[1] + d.r[1] * sIn - d.n[1] * 0.15; if (!PL.some(pl => P.inObb(pl, wx, wz))) continue;   // only on wall
    NUMS.push({ x: d.o[0] + d.r[0] * sIn + d.n[0] * 0.014, z: d.o[1] + d.r[1] * sIn + d.n[1] * 0.014, y: d.y + 2.05, yaw: Math.atan2(d.n[0], d.n[1]), num }); }
  if (NUMS.length) {
    const NC = document.createElement('canvas'); NC.width = 512; NC.height = 192; const nc = NC.getContext('2d');   // 64 plates of 64 x 48, numbers 0-63
    for (let k = 0; k < 64; k++) { const x0 = (k % 16) * 32, y0 = Math.floor(k / 16) * 48;
      nc.fillStyle = '#1d3e7a'; nc.fillRect(x0, y0, 32, 48); nc.strokeStyle = '#f2f0ea'; nc.lineWidth = 2; nc.strokeRect(x0 + 3, y0 + 3, 26, 42);
      nc.fillStyle = '#f4f2ec'; nc.font = 'bold 20px serif'; nc.textAlign = 'center'; nc.textBaseline = 'middle'; nc.fillText(String(k), x0 + 16, y0 + 25);
      nc.fillStyle = 'rgba(255,255,255,0.18)'; nc.fillRect(x0 + 5, y0 + 6, 4, 10); }   // a glint on the enamel
    const nTex = new THREE.CanvasTexture(NC); nTex.colorSpace = THREE.SRGBColorSpace; nTex.anisotropy = 4;
    const ng = new THREE.PlaneGeometry(0.13, 0.17); ng.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(NUMS.map(t => t.num)), 1));
    const nm = new THREE.MeshLambertMaterial({ map: nTex, polygonOffset: true, polygonOffsetFactor: -2 });
    nm.onBeforeCompile = sh => { sh.vertexShader = 'attribute float aN;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vec2((mod(aN, 16.0) + uv.x) / 16.0, 1.0 - (floor(aN / 16.0) + 1.0 - uv.y) / 4.0);'); };
    nm.customProgramCacheKey = () => 'housenum1';
    inst(ng, nm, NUMS, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); }, null, false); }
  // ------------------------------------------------ zinc downpipes on the street faces: from a hopper head under the eaves
  // to a shoe at the pavement, at one end of the face (the other if a window or door is in the way), held by brackets
  const pipes = [];
  for (const pl of PL) { if (pl.church || pl.landmark || pl.eaves < 3) continue;
    for (const [fu, fn, half, along] of [[1, 0, pl.hw, pl.hd], [-1, 0, pl.hw, pl.hd], [0, 1, pl.hd, pl.hw], [0, -1, pl.hd, pl.hw]]) {
      if (along < 1.6) continue;
      const nx = fu * pl.ux - fn * pl.uz, nz = fu * pl.uz + fn * pl.ux, tx = -nz, tz = nx, c0 = [pl.cx + nx * half, pl.cz + nz * half];
      if (!open(c0[0] + nx * 1.2, c0[1] + nz * 1.2)) continue;
      const blocked = sp => wins.some(wn => { const v = wn.q[0]; if (Math.abs((v[0] - c0[0]) * nx + (v[2] - c0[1]) * nz) > 0.6) return false; let a = 1e9, b = -1e9;
          for (const q2 of wn.q) { const ss = (q2[0] - c0[0]) * tx + (q2[2] - c0[1]) * tz; a = Math.min(a, ss); b = Math.max(b, ss); } return sp > a - 0.3 && sp < b + 0.3; })
        || doorsAll.some(dd => { const dp = dd.p ?? (dd.o ? [dd.o[0] + dd.r[0] * (dd.s0 + dd.s1) / 2, dd.o[1] + dd.r[1] * (dd.s0 + dd.s1) / 2] : null); return dp && Math.abs((dp[0] - c0[0]) * nx + (dp[1] - c0[1]) * nz) < 0.8 && Math.abs((dp[0] - c0[0]) * tx + (dp[1] - c0[1]) * tz - sp) < 1.0; })
        || (T.shopFronts ?? []).some(sf => Math.abs((sf.a[0] - c0[0]) * nx + (sf.a[2] - c0[1]) * nz) < 0.6 && (() => { const a = (sf.a[0] - c0[0]) * tx + (sf.a[2] - c0[1]) * tz, b = (sf.b[0] - c0[0]) * tx + (sf.b[2] - c0[1]) * tz; return sp > Math.min(a, b) - 0.3 && sp < Math.max(a, b) + 0.3; })());
      const first = hs(pl.cx, pl.cz * 1.3) < 0.5 ? -1 : 1; let sp = null;
      for (const sd of [first, -first]) { const t = sd * (along - 0.14); if (!blocked(t)) { sp = t; break; } }
      if (sp === null) continue;
      const x = c0[0] + tx * sp + nx * 0.07, z = c0[1] + tz * sp + nz * 0.07, kerb = pl.pave > 0 && pl.out && nx * pl.out[0] + nz * pl.out[1] > 0.9 ? 0.12 : 0, y0 = P.terrainY(x, z) + kerb, y1 = y0 - kerb + pl.eaves - 0.12;   // the shoe stands on the raised pavement
      if (y1 - y0 < 2.5) continue;
      pipes.push({ x, z, y0, y1, yaw: Math.atan2(nx, nz) }); } }
  if (pipes.length) {
    const zinc = new THREE.MeshLambertMaterial({ color: 0x8e9294 });
    inst(new THREE.CylinderGeometry(0.045, 0.045, 1, 6).translate(0, 0.5, 0), zinc, pipes, (t, pp, qq, ss) => { pp.set(t.x, t.y0 + 0.12, t.z); qq.identity(); ss.set(1, t.y1 - t.y0 - 0.4, 1); });
    inst(mergeGeometries([new THREE.BoxGeometry(0.2, 0.18, 0.16).translate(0, 0.09, 0.0).toNonIndexed(), new THREE.CylinderGeometry(0.045, 0.07, 0.1, 6).translate(0, -0.05, 0).toNonIndexed()]), zinc, pipes,   // hopper head
      (t, pp, qq, ss) => { pp.set(t.x, t.y1 - 0.28, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); });
    inst(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 6).rotateX(Math.PI / 2 - 0.6).translate(0, 0.08, 0.08), zinc, pipes,   // the shoe, kicked out at the foot
      (t, pp, qq, ss) => { pp.set(t.x, t.y0, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); });
    const br = []; for (const t of pipes) for (let y = t.y0 + 1.8; y < t.y1 - 0.5; y += 2.2) br.push({ ...t, yb: y });
    inst(new THREE.BoxGeometry(0.12, 0.03, 0.11).translate(0, 0, -0.03), lam(0x4a4c4e), br, (t, pp, qq, ss) => { pp.set(t.x, t.yb, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); });
  }
  // ------------------------------------------------ canvas awnings over the shopfronts (the named shops always, half the others)
  // A striped canvas sloping out 1.35 m and down 0.5 m from a roller box under the fascia, a scalloped valance, two
  // folding arms and a front bar; built in 0.6 m pieces so the stripes keep their real width. One draw for the canvas.
  const AWP = [['#a8322e', '#efe6d4'], ['#2f5a3e', '#ece4d0'], ['#28406a', '#ebe6da'], ['#7a2a3a', '#7a2a3a'], ['#c8862e', '#f0e8d4']];
  const ac = document.createElement('canvas'); ac.width = 32 * AWP.length * 2; ac.height = 32; const ag = ac.getContext('2d');
  AWP.forEach(([c1, c2], i) => { for (const v of [0, 1]) { const x0 = (i * 2 + v) * 32;
    for (let k = 0; k < 4; k++) { ag.fillStyle = k % 2 ? c2 : c1; if (v === 0) ag.fillRect(x0 + k * 8, 0, 8, 32); else { ag.beginPath(); ag.moveTo(x0 + k * 8, 0); ag.lineTo(x0 + k * 8 + 8, 0); ag.lineTo(x0 + k * 8 + 8, 20); ag.arc(x0 + k * 8 + 4, 20, 4, 0, Math.PI); ag.closePath(); ag.fill(); } }
    ag.fillStyle = 'rgba(0,0,0,0.12)'; for (let y = 0; y < 32; y += 3) ag.fillRect(x0, y, 32, 1);   // the weave
    if (v === 0) { ag.fillStyle = 'rgba(60,50,40,0.18)'; for (let k = 0; k < 30; k++) ag.fillRect(x0 + R(i, k) * 32 | 0, R(k, i + 9) * 32 | 0, 2, 3); } } });   // weathering
  const awTex = new THREE.CanvasTexture(ac); awTex.magFilter = THREE.NearestFilter; awTex.colorSpace = THREE.SRGBColorSpace;
  const awGeo = [], awMetal = [], AW = { n: 0, list: [] };
  const bladeDoors = (P.DOORS ?? []).filter(d => d.p && ['boulangerie', 'cafe', 'poste', 'salon-the', 'bibliotheque', 'epicerie', 'fleuriste', 'brasserie'].includes(d.id));   // these hang a blade sign at awning height (furniture.mjs)
  const segAD = (p, a, b) => { const ex = b[0] - a[0], ez = b[2] - a[2], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[2]) * ez) / (ex * ex + ez * ez))); return Math.hypot(a[0] + ex * t - p[0], a[2] + ez * t - p[1]); };
  for (const a of T.awnings ?? []) {
    if (!a.named && hs(a.a[0], a.a[2]) < 0.5) continue;
    if (bladeDoors.some(d => segAD(d.p, a.a, a.b) < 2.2)) continue;
    const dx = a.b[0] - a.a[0], dz = a.b[2] - a.a[2], L = Math.hypot(dx, dz), tx = dx / L, tz = dz / L, nx = a.n[0], nz = a.n[1];
    const pal = Math.floor(hs(a.a[2], a.a[0]) * AWP.length), OUT = 1.35, DROP = 0.5, VH = 0.24, y0 = a.a[1] + 0.06;
    const pt = (s, o, y) => [a.a[0] + tx * s + nx * o, y, a.a[2] + tz * s + nz * o];
    const quad = (A, B, C, D, cellI, u0, u1) => { const P4 = [A, B, C, D], uv = [[u0, 1], [u1, 1], [u1, 0], [u0, 0]].map(([u, v]) => [(cellI + u) / (AWP.length * 2), v]);
      const pos = [], uvs = []; for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...P4[i]); uvs.push(...uv[i]); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.computeVertexNormals(); return g; };
    const n = Math.max(1, Math.round(L / 0.64)), w = L / n;
    for (let i = 0; i < n; i++) { const s0 = i * w, s1 = (i + 1) * w;
      awGeo.push(quad(pt(s0, 0.08, y0), pt(s1, 0.08, y0), pt(s1, OUT, y0 - DROP), pt(s0, OUT, y0 - DROP), pal * 2, 0, 1));          // the canopy, wall to front
      awGeo.push(quad(pt(s0, OUT, y0 - DROP), pt(s1, OUT, y0 - DROP), pt(s1, OUT, y0 - DROP - VH), pt(s0, OUT, y0 - DROP - VH), pal * 2 + 1, 0, 1)); }   // the valance
    const bar = (P1, P2, r) => { const v1 = new THREE.Vector3(...P1), v2 = new THREE.Vector3(...P2), g = new THREE.BoxGeometry(r, r, v1.distanceTo(v2)); g.lookAt(v2.clone().sub(v1)); g.translate((P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2, (P1[2] + P2[2]) / 2); return g.toNonIndexed(); };
    awMetal.push(bar(pt(0, 0.07, y0 + 0.02), pt(L, 0.07, y0 + 0.02), 0.13), bar(pt(0, OUT, y0 - DROP), pt(L, OUT, y0 - DROP), 0.045));   // roller box, front bar
    for (const s of [0.15, L - 0.15]) awMetal.push(bar(pt(s, 0.04, y0 - 0.62), pt(s, OUT - 0.04, y0 - DROP - 0.01), 0.03));          // the folding arms
    AW.list.push({ a: a.a, t: [tx, tz], n: a.n, L, y0, OUT, DROP, VH, quads: n * 2, id: a.id }); AW.n++; }
  if (awGeo.length) {
    const am = new THREE.Mesh(mergeGeometries(awGeo), new THREE.MeshLambertMaterial({ map: awTex, alphaTest: 0.5, side: THREE.DoubleSide })); am.castShadow = am.receiveShadow = true; scene.add(am); AW.canvas = am;
    const mm = new THREE.Mesh(mergeGeometries(awMetal), lam(0x3a3c3e)); mm.castShadow = true; mm.receiveShadow = true; scene.add(mm); AW.metal = mm; }

  // ------------------------------------------------ the Friday market (plan MARKET): trestle tables under striped canopies
  // Each stall: a 2.7 x 1 m table on trestles with a cloth to the ground in front, four poles, a canopy sloping back
  // with a valance (the awning canvas), its goods: crates of produce tilted to the aisle (a painted top in each), pumpkins
  // and squashes, cheese wheels, bread in baskets, honey jars, potted chrysanthemums; spare crates stacked behind.
  const pkG = (() => { const g = new THREE.SphereGeometry(1, 16, 9), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const ph = Math.atan2(v.z, v.x), rib = 1 - 0.09 * Math.abs(Math.sin(ph * 4)), dip = v.y > 0.8 ? 0.75 : 1;
      p.setXYZ(i, v.x * rib, v.y * 0.68 * dip + 0.68, v.z * rib); }
    g.computeVertexNormals(); return mergeGeometries([g.toNonIndexed(), new THREE.CylinderGeometry(0.07, 0.1, 0.28, 5).translate(0, 1.36, 0).toNonIndexed()]); })();
  const stalkStart = pkG.attributes.position.count - 5 * 6 * 2;
  { const c = new Float32Array(pkG.attributes.position.count * 3).fill(1); for (let i = stalkStart; i < pkG.attributes.position.count; i++) c.set([0.32, 0.38, 0.2], i * 3); pkG.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const MK = { stalls: 0 }, mk0 = scene.children.length;
  if (P.MARKET?.length) {
    const GC = document.createElement('canvas'); GC.width = 32 * 12; GC.height = 32; const gq = GC.getContext('2d');
    const GOODS = [['#b8322a', '#d8a030', 3.4], ['#b8b048', '#8a9a30', 3.2], ['#4a2a5a', '#6a3a7a', 2.2], ['#a8865a', '#8a6a44', 3.6], ['#5f7a48', '#8fa56c', 5], ['#c0622a', '#cf7c3a', 1.6], ['#7a5232', '#b08a5a', 3.8], ['#3a2a4a', '#5a3a6a', 2.6]];   // apples, pears, grapes, potatoes, cabbages, carrots, ceps, plums
    for (let k = 0; k < 4; k++) GOODS.push(GOODS[4]);                                GOODS.forEach((g, i) => { g[3] = [0, 0, 3, 0, 4, 5, 6, 0][Math.min(i, i > 7 ? 4 : i)]; });   // how the pieces are shaped (squares.mjs makeHeaps)
    // the last four cells: the pumpkin stalls' own crates (all cabbages now; four kinds of roots, or asparagus, melons and salads in their season: marketyear.mjs)
    GOODS.forEach(([a, b, r], i0) => { const x0 = i0 * 32, i = i0 >= 8 ? 4 : i0; gq.fillStyle = '#3a2a1c'; gq.fillRect(x0, 0, 32, 32);
      for (let k = 0; k < 120; k++) { const x = x0 + 2 + R(i, k) * 28, y = 2 + R(k, i + 3) * 28; gq.fillStyle = R(k, i) < 0.5 ? a : b; gq.beginPath();
        if (i === 5) gq.ellipse(x, y, 1.3, 4, R(i, k + 1) * 3, 0, 6.28); else gq.arc(x, y, r * (0.8 + R(k, 1) * 0.4), 0, 6.28); gq.fill();
        gq.strokeStyle = 'rgba(0,0,0,0.35)'; gq.lineWidth = 0.7; gq.stroke();                     // a dark rim: each piece reads on its own
        gq.fillStyle = 'rgba(255,255,255,0.35)'; gq.fillRect(x - r * 0.4, y - r * 0.5, 1, 1); } });
    const goodsTex = new THREE.CanvasTexture(GC); goodsTex.magFilter = THREE.NearestFilter; goodsTex.minFilter = THREE.NearestMipmapNearestFilter; goodsTex.colorSpace = THREE.SRGBColorSpace;
    const KIND_GOODS = { veg: [3, 4, 5], fruit: [0, 1, 2, 7], mushroom: [6, 6, 3], pumpkin: [8, 9, 10, 11], cheese: [], bread: [], flowers: [], honey: [] };
    const wood = [], metal = [], cloth = [], canopy = [], goods = [], goodsG = [], cratesG = [], slatesG = [], cells = [], bread = [], solid = [], gourds = [], pots2 = [], crates = [], spare = [], solidS = [], slates = [], crateF = crate(THREE, mergeGeometries, true), crateE = crate(THREE, mergeGeometries, false);
    const col3 = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), cc2 = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([cc2.r, cc2.g, cc2.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const CLOTH = ['#d6cfbc', '#3f5c48', '#7c3a34', '#3a4a64', '#c9b98f', '#565060'];                  // washed-out cotton
    P.MARKET.forEach((m, si) => {
      const M4 = new THREE.Matrix4().makeRotationY(m.face > 0 ? 0 : Math.PI).setPosition(m.x, P.terrainY(m.x, m.z), m.z);   // local: front looks +z, x along the table
      const put = (arr, g) => arr.push((g.index ? g.toNonIndexed() : g).applyMatrix4(M4));
      const B = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z);
      put(wood, B(2.7, 0.04, 1.0, 0, 0.86, 0));                                                         // the board
      for (const x of [-1.05, 1.05]) for (const sz of [-1, 1]) put(wood, B(0.05, 0.9, 0.05, x, 0.43, sz * 0.38, sz * 0.12));   // trestle legs splayed
      const cc0 = CLOTH[Math.floor(R(si, 91) * CLOTH.length)];
      put(cloth, stallCloth(THREE, mergeGeometries, si, cc0, R(si, 95) < 0.4 ? (cc0 === '#e8e2d0' || cc0 === '#d8c8a0' ? '#8a9a86' : '#d8d2c2') : null));   // the cloth, over the board and down the front in folds; two in five striped
      for (const [x, z, h] of [[-1.4, 0.55, 2.35], [1.4, 0.55, 2.35], [-1.4, -0.75, 2.1], [1.4, -0.75, 2.1]]) put(metal, B(0.035, h, 0.035, x, h / 2, z));   // poles
      const pal = Math.floor(R(si, 92) * AWP.length), pq = (A, Bq, Cq, D, ci) => { const P4 = [A, Bq, Cq, D], uv = [[0, 1], [1, 1], [1, 0], [0, 0]].map(([u, v]) => [(ci + u) / (AWP.length * 2), v]);
        const pos = [], uvs = []; for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...P4[i]); uvs.push(...uv[i]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.computeVertexNormals(); return g; };
      for (let k = 0; k < 5; k++) { const x0 = -1.5 + k * 0.6, x1 = x0 + 0.6;
        put(canopy, pq([x0, 2.1, -0.85], [x1, 2.1, -0.85], [x1, 2.37, 0.7], [x0, 2.37, 0.7], pal * 2)); put(canopy, pq([x0, 2.37, 0.7], [x1, 2.37, 0.7], [x1, 2.15, 0.7], [x0, 2.15, 0.7], pal * 2 + 1)); }
      const kinds = KIND_GOODS[m.kind] ?? [];
      if (kinds.length) for (let c = 0; c < 4; c++) for (let r2 = 0; r2 < 2; r2++) {   // crates on the table, the front row tilted to the aisle
        const gi = kinds[(c + r2 * 2 + si) % kinds.length], fr = m.kind === 'pumpkin' && r2 === 0, x = -0.98 + c * 0.65,   // (the pumpkin stall's front row gives way to pumpkins in their season)
          z = r2 ? -0.2 : 0.22, y = 0.88 + (r2 ? 0.12 : 0), rx = 0.28;
        put(fr ? cratesG : crates, crateF.clone().rotateX(rx).translate(x, y, z)); cells.push({ gi, fr, m4: M4.clone().multiply(new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z)), s: si * 8 + c * 2 + r2 }); if (r2 === 0) put(fr ? slatesG : slates, slate(THREE, [0, 1, 0, 3][(c + si) % 4], x + (R(c, si) - 0.5) * 0.2, y + 0.24, z + 0.2));   // the crate and its heaped produce, tilted together; its price stuck in it
        const top = new THREE.PlaneGeometry(0.52, 0.34).rotateX(-Math.PI / 2).translate(0, 0.215, 0).rotateX(rx).translate(x, y, z), uv = top.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, (gi + uv.getX(i)) / 12); put(fr ? goodsG : goods, top); }
      if (kinds.length) put(crates, paint(THREE, new THREE.BoxGeometry(2.56, 0.12, 0.3).translate(0, 0.945, -0.24), '#6d5a42'));   // the plank on edge the back row stands on
      if (m.kind === 'pumpkin') { const G = (x, y, z, r3, sq, c, i) => { const g = pkG.clone().scale(r3, r3 * sq, r3).rotateY(R(i, si + 5) * 6.28), q = g.attributes.color, cc2 = new THREE.Color(c).multiplyScalar(0.88 + 0.2 * R(si, i + 9)); for (let v = 0; v < stalkStart; v++) q.setXYZ(v, cc2.r, cc2.g, cc2.b); put(gourds, g.rotateX((R(i, 3 + si) - 0.5) * 0.24).translate(x, y - 0.01, z)); };
        const PK = [['#b8662c', 1], ['#a89160', 1.45], ['#5c6b45', 0.85], ['#b4562a', 0.8], ['#8d9484', 0.75], ['#c08a3c', 1.1]];           // musquee, butternut, green, potimarron, blue-grey, yellow
        let x = -1.2; for (let k = 0; k < 11 && x < 1.16; k++) { const [c, sq] = PK[Math.floor(R(k, si + 71) * 6)], r3 = 0.085 + R(si, k + 40) * 0.07; x += r3; G(x, 0.89, 0.22 + (R(k, si + 2) - 0.5) * 0.18, r3, sq, c, k); x += r3 + 0.012; }        // a row along the front of the board
        for (const [gx, gz, r3, k] of [[-0.98, 0.86, 0.23, 20], [-0.55, 0.92, 0.17, 21], [0.52, 0.88, 0.2, 22], [0.98, 0.84, 0.26, 23], [0.76, 1.14, 0.15, 24]]) G(gx + (R(k, si) - 0.5) * 0.08, 0, gz, r3 * (0.92 + 0.16 * R(si, k)), k === 22 ? 0.8 : 0.95, k === 21 ? '#8a7a4a' : k === 24 ? '#5c6b45' : '#b8622a', k); }   // the big ones stand on the setts in front
      if (m.kind === 'cheese') { const g = cheeses(THREE, mergeGeometries, si); put(solidS, g); for (const [i, x, z] of [[4, -0.95, 0.12], [4, 0.1, 0.42], [2, -0.72, 0.45], [2, 0.88, 0.45]]) put(slates, slate(THREE, i, x, 0.96, z)); }
      if (m.kind === 'bread') for (let k = 0; k < 4; k++) { const x = -0.95 + k * 0.63; put(crates, crateE.clone().scale(0.92, 0.6, 0.95).translate(x, 0.89, 0.05)); if (k % 2) put(slates, slate(THREE, k === 1 ? 2 : 7, x, 0.97, 0.3));
        for (const g of loaves(THREE, k, si)) put(bread, g.translate(x, 0.905, 0.05)); }
      if (m.kind === 'honey') for (let k = 0; k < 24; k++) put(solid, col3(new THREE.CylinderGeometry(0.04, 0.04, 0.11, 6).translate(-1.1 + (k % 12) * 0.2, 0.94, k < 12 ? 0.25 : 0.0), k % 5 ? '#c88a20' : '#a8681a'));
      if (m.kind === 'honey') { for (let k = 0; k < 24; k++) { put(solid, col3(new THREE.CylinderGeometry(0.042, 0.042, 0.018, 6).translate(-1.1 + (k % 12) * 0.2, 1.003, k < 12 ? 0.25 : 0.0), k % 3 ? '#c9b26a' : '#e4ddc8')); put(solid, col3(new THREE.PlaneGeometry(0.045, 0.05).translate(-1.1 + (k % 12) * 0.2, 0.94, (k < 12 ? 0.25 : 0.0) + 0.0412), '#ece4cc')); }
        for (const x of [-0.7, 0.5]) put(slates, slate(THREE, 5, x, 0.94, 0.42)); }      // lids, labels, two prices
      if (m.kind === 'flowers') for (const x of [-0.78, 0.26, 1.3]) put(slates, slate(THREE, 6, x, 0.95, 0.46));
      if (m.kind === 'flowers') for (let k = 0; k < 10; k++) { const lx = -1.05 + (k % 5) * 0.52, lz = k < 5 ? 0.22 : -0.22, wv = new THREE.Vector3(lx, 0.88, lz).applyMatrix4(M4);
        pots2.push({ x: wv.x, y: wv.y, z: wv.z, size: 0.95, yaw: R(k, si) * 6.28, c: ['#c84a6a', '#e8d8c8', '#d8902a', '#8a5ab8', '#b8282a'][(k + si) % 5] }); }
      for (let k = 0; k < 3; k++) put(spare, crateE.clone().rotateY((R(k, si + 3) - 0.5) * 0.3).translate(-0.9 + (k > 1 ? 0.7 : 0) + R(si, k) * 0.06, k === 1 ? 0.2 : 0, -0.62));   // empty crates behind, two stacked
      MK.stalls++; });
    const add = (gs, mat, cast = true) => { if (!gs.length) return; const me = new THREE.Mesh(mergeGeometries(gs), mat); me.castShadow = cast; me.receiveShadow = true; scene.add(me); return me; };
    const boardM = new THREE.MeshLambertMaterial({ map: M.timber?.map, color: 0x9c7d5a }), crateM = new THREE.MeshLambertMaterial({ map: M.timber?.map, vertexColors: true }); add(wood, boardM); add(metal, lam(0x4a4d50)); add(spare, crateM); const mk1 = scene.children.length;        // (what follows is packed away for the night: marketyear.mjs)
    add(crates, crateM); add(slates, slateMat(THREE), false); add(cloth, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); add(solidS, new THREE.MeshLambertMaterial({ vertexColors: true })); const solidM = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); add(solid, solidM); MK.gourds = add(gourds, new THREE.MeshLambertMaterial({ vertexColors: true })); add(bread, new THREE.MeshLambertMaterial({ vertexColors: true }));
    MK.canopy = add(canopy, new THREE.MeshLambertMaterial({ map: awTex, alphaTest: 0.5, side: THREE.DoubleSide })); const goodsM = new THREE.MeshLambertMaterial({ map: goodsTex }); add(goods, goodsM, false);
    MK.noGourds = [add(goodsG, goodsM, false), add(cratesG, crateM), add(slatesG, slateMat(THREE), false)]; MK.heaps = makeHeaps(THREE, scene, cells, GOODS);
    inst(potGeo, potMat, pots2, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.setScalar(0.7); }, (t, c) => c.set('#b4643e'));
    plant('leaf', inst(plantGeo.gera, plantMat, pots2, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.setScalar(0.7); }, (t, c) => c.setRGB(0.85, 0.9, 0.85)), { group: 'market' });
    plant('flower', inst(flowerGeo, plantMat, pots2, (t, pp, qq, ss) => { pp.set(t.x, t.y - 0.02, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.setScalar(0.85); }, (t, c) => c.set(t.c), false), { group: 'market' });
    MK.meshes = scene.children.slice(mk0); MK.wares = new Set(scene.children.slice(mk1).filter(m => m !== MK.canopy)); MK.goods = { ctx: gq, tex: goodsTex, base: GOODS };
  }

  // ------------------------------------------------ courtyards: firewood stacked against a wall under a lean-to, wheelie bins
  const LOGC = document.createElement('canvas'); LOGC.width = LOGC.height = 64; const lg = LOGC.getContext('2d');   // log ends in a stack
  // 77 cm of stacked beech and oak seen from the end: billets 12-18 cm across, most split in halves and quarters, greyed by a summer outside
  lg.fillStyle = '#3a3028'; lg.fillRect(0, 0, 64, 64);
  for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) for (const wx of [0, -64]) { const k = i * 7 + j * 13, x = ((i + (j % 2) * 0.5) * 10.67 + R(k, 121) * 2) % 64 + wx + 0, y = j * 10.67 + 5 + (R(k, 122) - 0.5) * 2, r = 5.4 + R(k, 123) * 1.1, sp = R(k, 125), a0 = R(k, 126) * 6.28, a1 = sp < 0.35 ? 6.3 : sp < 0.7 ? 3.3 : 2.0;
    const tone = ['#9c8a70', '#a8957a', '#8e8070', '#b09a78'][Math.floor(R(k, 124) * 4)], P2 = rr => { lg.beginPath(); if (a1 < 6) lg.moveTo(x, y); lg.arc(x, y, rr, a0, a0 + a1); lg.closePath(); };
    lg.fillStyle = '#574838'; P2(r + 0.8); lg.fill(); lg.fillStyle = tone; P2(r - 0.3); lg.fill(); lg.strokeStyle = 'rgba(90,72,52,.35)'; lg.lineWidth = 0.7; for (const f of [0.35, 0.68]) { lg.beginPath(); lg.arc(x, y, r * f, a0, a0 + a1); lg.stroke(); }
    if (a1 < 6) { lg.fillStyle = tone; lg.beginPath(); lg.arc(x - Math.cos(a0 + a1 / 2) * r * 0.75, y - Math.sin(a0 + a1 / 2) * r * 0.75, r * 0.5, 0, 6.3); lg.fill(); } }
  const logTex = new THREE.CanvasTexture(LOGC); logTex.magFilter = THREE.NearestFilter; logTex.colorSpace = THREE.SRGBColorSpace; logTex.wrapS = logTex.wrapT = THREE.RepeatWrapping;
  const stacks = [], bins = [], Ycy = [];
  for (const sp of P.SPACES.filter(q => q.kind === 'court')) { const [x0, z0, x1, z1] = sp.rect;
    const walls = [[x0, (z0 + z1) / 2, 1, 0, z1 - z0], [x1, (z0 + z1) / 2, -1, 0, z1 - z0], [(x0 + x1) / 2, z0, 0, 1, x1 - x0], [(x0 + x1) / 2, z1, 0, -1, x1 - x0]];   // inner faces, normal into the court
    let n = 0;
    for (let k = 0; k < 4 && n < 2; k++) { const [wx, wz, nx, nz, L] = walls[(k + Math.floor(hs(x0, z1) * 4)) % 4], tx = -nz, tz = nx;
      for (const u of [-0.32, 0.3]) { const off = u * L, cx = wx + tx * off + nx * 0.25, cz = wz + tz * off + nz * 0.25;
        if (P.BIKE_STANDS.some(b => Math.hypot(b.p[0] - cx, b.p[1] - cz) < 2.2) || (T.lanes?.backs ?? []).some(b => Math.hypot(b[0] - cx, b[1] - cz) < 1.9)) continue;      // not in the bicycle shelter or before a back door
        if (!PL.some(pl => P.inObb(pl, cx - nx * 0.5, cz - nz * 0.5)) || doorsAll.some(dd => { const dp = dd.p ?? (dd.o ? [dd.o[0] + dd.r[0] * (dd.s0 + dd.s1) / 2, dd.o[1] + dd.r[1] * (dd.s0 + dd.s1) / 2] : null); return dp && Math.hypot(dp[0] - cx, dp[1] - cz) < 2.4; })) continue;
        if (n === 0) stacks.push({ x: cx, z: cz, y: P.terrainY(cx, cz), yaw: Math.atan2(nx, nz) }); else bins.push({ x: cx, z: cz, y: P.terrainY(cx, cz), yaw: Math.atan2(nx, nz) });
        n++; if (n >= 2) break; } } }
  if (stacks.length) { const sp2 = (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(1, 1, 1); };
    const lgG = new THREE.BoxGeometry(1.7, 1.15, 0.42).translate(0, 0.575, 0.05), uvL = lgG.attributes.uv; for (let i = 0; i < uvL.count; i++) uvL.setXY(i, uvL.getX(i) * 2.2, uvL.getY(i) * 1.5);   // the stack, log ends out
    inst(lgG, new THREE.MeshLambertMaterial({ map: logTex }), stacks, sp2);
    inst(mergeGeometries([new THREE.BoxGeometry(1.95, 0.03, 0.7).rotateX(0.32).translate(0, 1.38, 0.08).toNonIndexed(), ...[-0.9, 0.9].map(x => new THREE.BoxGeometry(0.06, 1.45, 0.06).translate(x, 0.72, 0.36).toNonIndexed())]),   // tin lean-to and two posts
      lam(0x5a5650), stacks, sp2).userData.cover = 1; }
  // 240 l wheelie bins: a tapered body with ribs, a rim, a hinged lid with its lip, the push bar, two wheels on an axle; grey-green, yellow lid for the recycling
  if (bins.length) { const taper = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 - k * (1 - Math.min(1, Math.max(0, p.getY(i) / 0.94))); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f + (1 - f) * 0.08); } g.computeVertexNormals(); return g; };
    const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
    const binG = mergeGeometries([...[bx(0.54, 0.9, 0.66, 0, 0.49, 0), ...[-0.16, 0.16].map(x => bx(0.05, 0.62, 0.69, x, 0.5, 0))].map(g => taper(g, 0.2)), bx(0.58, 0.05, 0.71, 0, 0.945, 0)]);
    const lidG = mergeGeometries([bx(0.59, 0.035, 0.74, 0, 0.99, 0.01), bx(0.5, 0.03, 0.6, 0, 1.02, 0.01), bx(0.2, 0.03, 0.06, 0, 0.985, 0.4)]), whG = mergeGeometries([...[-1, 1].map(s2 => new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10).rotateZ(Math.PI / 2).translate(s2 * 0.25, 0.1, -0.33).toNonIndexed()), new THREE.CylinderGeometry(0.014, 0.014, 0.5, 5).rotateZ(Math.PI / 2).translate(0, 1.0, -0.42).toNonIndexed(), ...[-0.2, 0.2].map(x => bx(0.03, 0.03, 0.09, x, 0.99, -0.385))]);
    const pairs = bins.flatMap(t => [0, 1].map(k => ({ ...t, x: t.x + Math.cos(t.yaw) * (k ? 0.36 : -0.36), z: t.z - Math.sin(t.yaw) * (k ? 0.36 : -0.36), k })));   // household waste and recycling
    const binAt = (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw + (hs(t.x, t.k) - 0.5) * 0.3); ss.set(1, 1, 1); };        // the handle to the wall
    inst(binG, lam(0x46504a), pairs, binAt); inst(whG, lam(0x1f1f1f), pairs, binAt); inst(lidG, lam(0xffffff), pairs, binAt, (t, c) => c.set(t.k ? '#b59a3a' : '#3b4a40')); }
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
      if (P.LAMPS.some(lp => sd(lp.p[0], lp.p[1]) < 1.2) || P.TREES.some(t => sd(t.p[0], t.p[1]) < 3.4)) continue;   // never through a lantern or a crown
      if (lines.some(l => Math.abs(l.y - y) < 0.6 && Math.hypot((l.A[0] + l.B[0]) / 2 - (A[0] + B[0]) / 2, (l.A[1] + l.B[1]) / 2 - (A[1] + B[1]) / 2) < 2)) continue;
      lines.push({ A, B, y, sag: 0.02 + hs(y, A[0]) * 0.012 }); n++; } }
  const lineGeos = [], clothPos = [], clothUv = [], clothNrm = [], clothHang = [], clothPh = [], clothIdx = [], clothRun = [], clothT = [], clothMid = [];
  const lineAt = (l, t) => { const L = Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]); return [l.A[0] + (l.B[0] - l.A[0]) * t, l.y - 4 * l.sag * L * t * (1 - t), l.A[1] + (l.B[1] - l.A[1]) * t]; };
  for (const l of lines) { const L = Math.hypot(l.B[0] - l.A[0], l.B[1] - l.A[1]), dx = (l.B[0] - l.A[0]) / L, dz = (l.B[1] - l.A[1]) / L, nx = -dz, nz = dx, gL = lineGeos.length;
    for (let i = 0; i < 12; i++) { const p0 = lineAt(l, i / 12), p1 = lineAt(l, (i + 1) / 12), sl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      const g = new THREE.BoxGeometry(0.014, 0.014, sl); g.lookAt(new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])); g.translate((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); lineGeos.push(g.toNonIndexed()); }
    const mid = lineAt(l, 0.5);
    for (const [t, sx] of [[0, 1], [1, -1]]) { const p = lineAt(l, t);   // bracket into the wall and the pulley wheel
      lineGeos.push(new THREE.BoxGeometry(0.03, 0.03, 0.22).lookAt(new THREE.Vector3(dx, 0, dz)).translate(p[0] - dx * 0.11 * sx, p[1] + 0.02, p[2] - dz * 0.11 * sx).toNonIndexed());
      lineGeos.push(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 8).rotateX(Math.PI / 2).lookAt(new THREE.Vector3(nx, 0, nz)).translate(p[0], p[1], p[2]).toNonIndexed()); }
    // clothes: fill the line with a seeded run of items, gaps between, the middle third fuller
    let s = 0.5 + hs(L, l.y) * 0.6;
    while (s < L - 0.6) { const k = Math.floor(hs(s * 3.1 + l.y, L) * CL.length), [, w, h] = CL[k]; if (s + w > L - 0.4) break;
      const t0 = s / L, t1 = (s + w) / L, ph = hs(s, l.y) * 6.28, u0 = k / CL.length, u1 = (k + 1) / CL.length, base = clothPos.length / 3;
      for (let r = 0; r <= 3; r++) for (let c2 = 0; c2 <= 2; c2++) { const t = t0 + (t1 - t0) * c2 / 2, top = lineAt(l, t), hang = h * r / 3;
        clothPos.push(top[0], top[1] - hang - 0.01, top[2]); clothUv.push(u0 + (u1 - u0) * c2 / 2, 1 - r / 3); clothNrm.push(nx, 0, nz); clothHang.push(hang); clothPh.push(ph); clothRun.push(dx, dz, L, l.sag); clothT.push(t); clothMid.push(mid[0], mid[2], l.y); }
      for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 2; c2++) { const a = base + r * 3 + c2; clothIdx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
      for (const pt of [t0 + 0.06 / L, t1 - 0.06 / L]) { const p = lineAt(l, pt); lineGeos.push(new THREE.BoxGeometry(0.012, 0.06, 0.02).translate(p[0], p[1] - 0.015, p[2]).toNonIndexed()); }   // pegs
      s += w + 0.12 + hs(s, L) * 0.5; }
    // cord, wheels and pegs go with the cloth: every point knows how far along the line it is and which line it hangs on
    { const A = lineAt(l, 0); for (let i = gL; i < lineGeos.length; i++) { const q = lineGeos[i], pa = q.attributes.position, al = new Float32Array(pa.count * 4); for (let k = 0; k < pa.count; k++) { const t = ((pa.getX(k) - A[0]) * dx + (pa.getZ(k) - A[2]) * dz) / L; al.set([mid[0], mid[2], l.y, Math.max(0, Math.min(1, t))], k * 4); } q.setAttribute('aL', new THREE.BufferAttribute(al, 4)); } } }
  const HANG = {};
  const clothU = { ...(WU ?? {}), uT: { value: 0 }, uReel: { value: 0 }, uGustK: { value: 1 } };   // uReel 0 hung out .. 1 wound in along the pulley line and gone through the window
  if (lines.length) {
    // the cord bounces and swings with the gust that is passing, most in its middle; the cloths' shader below uses the same few lines
    const LINE = 'vec3 lineSway(vec3 md, float t) { vec4 W = windAt(md.xy); float b = 4.0 * t * (1.0 - t), li = windLift(W.x, 6.0); return b * (vec3(uWi.z, 0.0, uWi.w) * 0.09 * li * (0.7 + 0.3 * sin(uWi.y * 2.1 + md.z)) + vec3(0.0, (0.012 + 0.045 * li) * sin(uWi.y * 3.4 + md.z * 2.0 + md.x), 0.0)); }\n';
    const lm = new THREE.Mesh(mergeGeometries(lineGeos), lam(0x5a5650)); lm.material.onBeforeCompile = sh => { Object.assign(sh.uniforms, WU ?? {}); sh.vertexShader = WINDGLSL + LINE + 'attribute vec4 aL;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += lineSway(aL.xyz, aL.w);'); }; lm.material.customProgramCacheKey = () => 'washline1'; lm.castShadow = true; lm.receiveShadow = true; scene.add(lm);
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(clothPos, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(clothUv, 2));
    cg.setAttribute('normal', new THREE.Float32BufferAttribute(clothNrm, 3)); cg.setAttribute('aHang', new THREE.Float32BufferAttribute(clothHang, 1)); cg.setAttribute('aPh', new THREE.Float32BufferAttribute(clothPh, 1)); cg.setAttribute('aRun', new THREE.Float32BufferAttribute(clothRun, 4)); cg.setAttribute('aT', new THREE.Float32BufferAttribute(clothT, 1)); cg.setAttribute('aMid', new THREE.Float32BufferAttribute(clothMid, 3)); cg.setIndex(clothIdx); cg.computeBoundingSphere();
    const cm = new THREE.MeshLambertMaterial({ map: clTex, side: THREE.DoubleSide, alphaTest: 0.5 });
    cm.onBeforeCompile = sh => { Object.assign(sh.uniforms, clothU);
      sh.vertexShader = WINDGLSL + LINE + 'attribute vec3 aMid; uniform float uT, uReel, uGustK; attribute float aHang; attribute float aPh; attribute vec4 aRun; attribute float aT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float nT = aT + uReel * 1.05; transformed.xz += aRun.xy * (uReel * 1.05 * aRun.z); transformed.y += 4.0 * aRun.w * aRun.z * (aT * (1.0 - aT) - nT * (1.0 - nT));   // wound along the sagging line
        vec4 W = windAt(transformed.xz); float fc = dot(normal.xz, uWi.zw), li = windLift(W.x, 4.5), sd = fc < 0.0 ? -1.0 : 1.0;      // it hangs across the wind, or along it and only flutters
        float sw = 1.9 * li * (0.25 * sd + 0.75 * fc) + (0.12 + 0.5 * li) * (sin(uWi.y * 4.1 - aHang * 4.4 + aPh) * 0.6 + sin(uWi.y * 6.7 + aPh * 1.7 + dot(transformed.xz, vec2(1.9, 2.3))) * 0.4);
        transformed += normal * sw * 0.22 * aHang * aHang; transformed.y += abs(sw) * 0.08 * aHang * aHang;
        transformed += lineSway(aMid, clamp(nT, 0.0, 1.0)); if (nT > 0.985) transformed.y = -500.0;`); };
    cm.customProgramCacheKey = () => 'cloth4';
    const cmesh = new THREE.Mesh(cg, cm); cmesh.castShadow = true; cmesh.receiveShadow = true; cmesh.frustumCulled = false; scene.add(cmesh); clothU.mesh = cmesh; }

  // hanging baskets on the quay lamp standards: a scrolled iron bracket at 2.9 m, a moss-lined wire basket, geraniums with trailing stems
  const baskets = (P.LAMPS ?? []).filter(l => l.kind === 'quay').map((l, i) => ({ x: l.p[0], z: l.p[1], y: P.terrainY(l.p[0], l.p[1]), s: l.p[1] > 0 ? 1 : -1, c: hs(l.p[0], i) < 0.55 ? '#e0392f' : hs(i, l.p[0]) < 0.5 ? '#ec84a2' : '#f2ece6' }));
  if (baskets.length) {
    const bx = 0.5, by = 2.62;                                   // basket centre off the post, rim height
    const brk = mergeGeometries([new THREE.BoxGeometry(0.48, 0.03, 0.03).translate(0.3, 2.95, 0), new THREE.BoxGeometry(0.03, 0.03, 0.03).translate(0.08, 2.95, 0),
      new THREE.BoxGeometry(0.36, 0.022, 0.022).rotateZ(0.62).translate(0.22, 2.84, 0), new THREE.TorusGeometry(0.06, 0.009, 3, 7, Math.PI * 1.5).translate(0.44, 3.01, 0),
      ...[0, 2.09, 4.19].map(a => new THREE.CylinderGeometry(0.004, 0.004, 0.36, 3).translate(0, -0.18, 0).rotateZ(Math.cos(a) * 0.5).rotateX(Math.sin(a) * 0.5).translate(bx, 2.95, 0)),
      new THREE.SphereGeometry(0.21, 8, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.75, 1).translate(bx, by, 0)].map(g => g.index ? g.toNonIndexed() : g));
    const basketMat = new THREE.MeshLambertMaterial({ color: 0x3a3226, side: THREE.DoubleSide });
    const trail = mergeGeometries(Array.from({ length: 12 }, (_, k) => { const a = k / 12 * 6.283 + R(k, 41) * 0.4, len = 0.18 + R(k, 42) * 0.2, g = cell(new THREE.PlaneGeometry(0.11, len, 1, 3), 1), p = g.attributes.position;
      for (let j = 0; j < p.count; j++) { const t = (len / 2 - p.getY(j)) / len; p.setXYZ(j, p.getX(j), -t * len, 0.02 + t * t * 0.06); }
      g.rotateY(-a + Math.PI / 2); g.translate(Math.cos(a) * 0.2, 0.02, Math.sin(a) * 0.2); return g; }).map(g => g.toNonIndexed()));
    const tn = trail.attributes.normal, tp = trail.attributes.position; for (let i = 0; i < tn.count; i++) { const v = new THREE.Vector3(tp.getX(i), 0.3, tp.getZ(i)).normalize(); tn.setXYZ(i, v.x, v.y, v.z); }
    const bPlace = (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.s > 0 ? 0 : Math.PI); ss.setScalar(1); };
    const atB = (t, pp, qq, ss) => { const ax = t.s > 0 ? bx : -bx; pp.set(t.x + ax, t.y + by - 0.42, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hs(t.x, 3) * 6.28); ss.setScalar(1.15); };
    inst(brk, basketMat, baskets, bPlace, null); HANG.basket = basketMat;
    plant('leaf', inst(plantGeo.gera, plantMat, baskets, atB, (t, c) => c.setRGB(1.0, 0.74, 0.95)));
    plant('flower', inst(flowerGeo, plantMat, baskets, atB, (t, c) => c.set(t.c), false));
    plant('flower', inst(flowerGeo, plantMat, baskets, (t, pp, qq, ss) => { atB(t, pp, qq, ss); pp.y -= 0.2; ss.set(1.5, 1.1, 1.5); qq.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.3)); }, (t, c) => c.set(t.c), false), { trail: true });
    plant('flower', inst(trail, plantMat, baskets, (t, pp, qq, ss) => { atB(t, pp, qq, ss); pp.y += 0.44; ss.setScalar(1); }, (t, c) => c.setRGB(0.95, 0.72, 0.9), false), { trail: true });
  }

  // geranium boxes hung on the outside of the bridge parapets, over the water, following the hump
  const bboxes = [];
  { const { wharf, water, parapetT } = P.CANAL, hump = P.BRIDGE.hump, dY = z => hump * Math.cos(Math.PI * Math.max(-wharf, Math.min(wharf, z)) / (2 * wharf)) ** 2;
    for (const b of P.BRIDGES ?? []) for (const sx of [-1, 1]) for (let z = -water + 0.7; z + 1.0 <= water - 0.5; z += 1.18) {
      const zc = z + 0.5, x = b.x + sx * (b.w / 2 + 0.11), y = dY(zc) + 0.95 - 0.16;
      bboxes.push({ x, y, z: zc, sx, tilt: Math.atan2(dY(z + 1) - dY(z), 1), c: hs(b.x + zc, sx) < 0.7 ? '#e0392f' : '#ec84a2' }); } }
  if (bboxes.length) {
    const boxG = mergeGeometries([new THREE.BoxGeometry(0.2, 0.2, 1.0), new THREE.BoxGeometry(0.03, 0.12, 0.03).translate(-0.11, 0.12, -0.4), new THREE.BoxGeometry(0.03, 0.12, 0.03).translate(-0.11, 0.12, 0.4)].map(g => g.toNonIndexed()));
    const bPl = (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromEuler(new THREE.Euler(t.tilt * -1 * 0, t.sx > 0 ? 0 : Math.PI, 0)); qq.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), t.sx > 0 ? -t.tilt : t.tilt)); ss.setScalar(1); };
    inst(boxG, lam(0x5b3e28), bboxes, bPl, null);
    const tufts = []; for (const t of bboxes) for (let k = 0; k < 3; k++) tufts.push({ ...t, k, off: -0.33 + k * 0.33 + (hs(t.z, k) - 0.5) * 0.06 });
    const tPl = (t, pp, qq, ss) => { bPl(t, pp, qq, ss); pp.add(new THREE.Vector3(0, 0.1 - 0.3 * 0.9, t.off).applyQuaternion(qq)); qq.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hs(t.z, t.k) * 6.28)); ss.set(0.95, 0.8, 0.95); };
    plant('leaf', inst(plantGeo.gera, plantMat, tufts, tPl, (t, c) => c.setRGB(0.9, 0.95, 0.85)));
    plant('flower', inst(flowerGeo, plantMat, tufts, (t, pp, qq, ss) => { tPl(t, pp, qq, ss); pp.y -= 0.05; }, (t, c) => c.set(t.c), false));
    const hang = mergeGeometries(Array.from({ length: 7 }, (_, k) => { const len = 0.16 + R(k, 51) * 0.18, g = cell(new THREE.PlaneGeometry(0.13, len, 1, 2), 1), p = g.attributes.position;
      for (let j = 0; j < p.count; j++) { const t = (len / 2 - p.getY(j)) / len; p.setXYZ(j, 0.11 + t * t * 0.05, 0.1 - t * len, -0.45 + k * 0.15 + p.getX(j)); }
      g.computeVertexNormals(); const n = g.attributes.normal; for (let j = 0; j < n.count; j++) n.setXYZ(j, 0.8, 0.5, 0); return g.toNonIndexed(); }));
    plant('flower', inst(hang, plantMat, bboxes, bPl, (t, c) => c.setRGB(0.85, 0.92, 0.8), false), { trail: true });
  }



  // ------------------------------------------------ October: pumpkins and squashes on some doorsteps (1-3, beside the door)
  const pumpkins = [];
  for (const d of T.houseDoors ?? []) { if (hs(d.o[0] * 0.71, d.o[1] * 1.3) > 0.2) continue;
    const side = hs(d.o[1], d.o[0]) < 0.5 ? -1 : 1, s0 = side < 0 ? d.s0 - 0.35 : d.s1 + 0.35, n = 1 + Math.floor(hs(d.s0, d.o[1]) * 3);
    for (let k = 0; k < n; k++) { const s = s0 + side * k * 0.36, dd = d.d + 0.22 + (k === 2 ? 0.25 : 0), f = standBy(P, T, d, s, dd, 1, 0.23, 0.12); if (!f) continue; const { x, z, y } = f;
      if (pots.some(t => Math.hypot(t.x - x, t.z - z) < 0.45)) continue;
      const kind = hs(x, z + k), r = kind < 0.6 ? 0.15 + hs(z, x) * 0.08 : 0.11;
      pumpkins.push({ x, z, y, r, yaw: hs(x + 1, z) * 6.28, c: kind < 0.6 ? (hs(k, x) < 0.5 ? '#d26a18' : '#e0842a') : kind < 0.8 ? '#c8a05a' : '#4e6a3a', sq: kind >= 0.6 && kind < 0.8 }); } }
  const pkIm = inst(pkG, new THREE.MeshLambertMaterial({ vertexColors: true }), pumpkins, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.set(t.r * (t.sq ? 0.8 : 1), t.r * (t.sq ? 1.6 : 1), t.r * (t.sq ? 0.8 : 1)); },
    (t, c) => c.set(t.c).multiplyScalar(0.9 + hs(t.x, 2) * 0.2));

  // ------------------------------------------------ parasols through the cafe and brasserie terrace tables: open while the cafe is open by day, furled otherwise
  const TER = { tables: [] };
  const tables = (P.PROPS ?? []).filter(pp => /table/.test(pp.m)).map((pp, i) => ({ x: pp.p[0], z: pp.p[1], y: P.terrainY(pp.p[0], pp.p[1]) + (pp.y ?? 0), c: pp.p[1] > 0 ? '#7a2630' : '#e4dcc8', yaw: hs(i, 3) * 6.28 }));
  if (tables.length) {
    const furl = new THREE.CylinderGeometry(0.035, 0.13, 1.15, 8, 3); { const p = furl.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.18 * Math.max(0, Math.sin(a * 8)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }   // the folded panels
    furl.translate(0, 1.95, 0); furl.computeVertexNormals();
    TER.furl = inst(furl.toNonIndexed(), lam(0xffffff), tables, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw); ss.setScalar(1); }, (t, c) => c.set(t.c));
    // the open canopy: eight panels in a shallow pyramid (2.7 m across, edge at 2.25 m), a scalloped valance, ribs under it
    const can = mergeGeometries([new THREE.ConeGeometry(1.35, 0.4, 8, 1, true).translate(0, 2.45, 0), new THREE.CylinderGeometry(1.35, 1.35, 0.15, 8, 1, true).translate(0, 2.175, 0)].map(g => g.toNonIndexed()));
    TER.canopy = inst(can, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), tables, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw + Math.PI / 8); ss.set(0, 1, 0); }, (t, c) => c.set(t.c));
    const ribs = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ribs.push(new THREE.CylinderGeometry(0.008, 0.008, 1.36, 3).rotateZ(Math.PI / 2 - 0.29).translate(0.66, 2.43, 0).rotateY(a).toNonIndexed(), new THREE.CylinderGeometry(0.006, 0.006, 0.7, 3).rotateZ(Math.PI / 2 - 0.62).translate(0.3, 2.07, 0).rotateY(a).toNonIndexed()); }
    TER.ribs = inst(mergeGeometries(ribs), lam(0x6e5a44), tables, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw + Math.PI / 8); ss.set(0, 1, 0); }, null);
    TER.canopy.frustumCulled = TER.ribs.frustumCulled = false; TER.canopy.userData.cover = 1;      // (a furled one has no size, so it covers nothing)
    TER.tables = tables.map(t => ({ ...t, shop: t.z > 0 ? 'brasserie' : 'cafe', k: 0 }));
    const pole = mergeGeometries([new THREE.CylinderGeometry(0.02, 0.02, 2.62, 6).translate(0, 1.31, 0), new THREE.CylinderGeometry(0.03, 0.01, 0.12, 6).translate(0, 2.68, 0), new THREE.TorusGeometry(0.04, 0.012, 4, 8).rotateX(Math.PI / 2).translate(0, 1.6, 0)].map(g => g.toNonIndexed()));
    inst(pole, lam(0x6e5a44), tables, (t, pp, qq, ss) => { pp.set(t.x, t.y, t.z); qq.identity(); ss.setScalar(1); }, null);
  }
  // ------------------------------------------------ ivy hanging down the quay walls from the parapet toward the wharf
  // Dark evergreen curtains 2-5 m wide, densest under the coping, a ragged hem 0.8-2.6 m down; clear of the stairs,
  // the wharf doors, the lifebuoys and the bridges.
  const IV = document.createElement('canvas'); IV.width = IV.height = 64; const ig = IV.getContext('2d');
  for (let i = 0; i < 80; i++) { const x = 4 + R(i, 91) * 56, y = 4 + R(i, 92) * 56, k = R(i, 93), c = k < 0.45 ? [42, 54 + R(i, 94) * 14, 34] : k < 0.8 ? [56, 70 + R(i, 94) * 16, 42] : [78, 88, 54];
    ig.save(); ig.translate(x, y); ig.rotate(R(i, 95) * 6.28); ig.fillStyle = `rgb(${c.map(v => v | 0)})`;
    for (const a of [-1.1, -0.55, 0, 0.55, 1.1]) { ig.beginPath(); ig.ellipse(Math.sin(a) * 2.6, -Math.cos(a) * 2.6, 1.9, 3.2 - Math.abs(a), a, 0, 6.283); ig.fill(); }
    ig.strokeStyle = 'rgba(200,210,170,0.35)'; ig.beginPath(); ig.moveTo(0, 0); ig.lineTo(0, -3); ig.stroke(); ig.restore(); }
  const ivTex = new THREE.CanvasTexture(IV); ivTex.magFilter = THREE.NearestFilter; ivTex.colorSpace = THREE.SRGBColorSpace;
  const ivGeo = [], ivy = [], CW = P.CANAL, yWh = CW.yWharf;
  const ivBlock = (x, sd) => (P.STAIRS ?? []).some(st => st.side === sd && Math.abs(x - st.xs) < 8.5) || (P.BRIDGES ?? []).some(b => Math.abs(x - b.x) < b.w / 2 + 2.5)
    || (P.DOORS ?? []).some(d => d.level === 'wharf' && Math.sign(d.p[1]) === sd && Math.abs(d.p[0] - x) < 3) || (P.FEATURES ?? []).some(f => f.kind === 'lavoir' && f.side === sd && Math.abs(x - f.x) < f.w / 2 + 1) || (P.PROPS ?? []).some(pp => pp.m === 'lifebuoy' && Math.sign(pp.p[1]) === sd && Math.abs(pp.p[0] - x) < 1.3);
  for (let x = CW.wharfX[0] + 4; x < CW.wharfX[1] - 4; x += 1) for (const sd of [-1, 1]) {
    if (hs(x * 0.37, sd * 5.1) > 0.09 || ivy.some(q => q[1] === sd && Math.abs(q[0] - x) < 16)) continue;
    const W = 2 + hs(x, sd + 3) * 3; if ([-W / 2, 0, W / 2].some(dx => ivBlock(x + dx, sd))) continue;
    const zf = sd * (CW.wharf - 0.03), nz = -sd, n0 = ivGeo.length;
    for (let dx = -W / 2; dx <= W / 2; dx += 0.18) for (let d = 0.05; d < 2.8; d += 0.18) {
      const u = dx / (W / 2), hem = (0.8 + 1.8 * hs(Math.round(dx * 4), x)) * (0.6 + 0.4 * Math.cos(u * 1.4));   // a ragged hem, longer in the middle
      if (d > hem || hs(dx * 11.3 + x, d * 7.1) > 0.92 - 0.45 * (d / hem)) continue;
      const xj = x + dx + (hs(d, dx) - 0.5) * 0.12, yj = -0.05 - d + (hs(dx, d + 1) - 0.5) * 0.12;
      if (yj < yWh + 0.3) continue;
      const g = new THREE.PlaneGeometry(0.3, 0.3), o = 0.02 + hs(xj, yj) * 0.07; g.rotateZ(hs(yj, xj) * 6.28); g.rotateX(-(hs(xj + 2, yj) * 0.5)); g.rotateY(nz > 0 ? 0 : Math.PI);
      const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 0.45, nz * 0.8);
      ivGeo.push(g.translate(xj, yj, zf + nz * o).toNonIndexed()); }
    if (ivGeo.length > n0) ivy.push([x, sd, +W.toFixed(1)]);
  }
  if (ivGeo.length) { const im2 = new THREE.Mesh(mergeGeometries(ivGeo), new THREE.MeshLambertMaterial({ map: ivTex, alphaTest: 0.5, side: THREE.DoubleSide })); im2.material.defines = { SN_FEW: 1 }; im2.receiveShadow = true; scene.add(im2); HANG.ivy = im2.material; }

  // ------------------------------------------------ wall-bracket street lanterns along the streets and lanes that had none
  // The town's lantern on a wrought-iron console 4 m up, 0.75 m out from a facade, every 15-19 m alternating sides, between
  // the first-floor windows; pushed into P.LAMPS (kind 'console') so they light at dusk with pools, halos and real light.
  const consoles = [];
  const hangLamp = (cx, cz, nx, nz, tx, tz, w) => {
          let f = null; for (let t = w.w / 2 - 0.6; t < w.w / 2 + 3; t += 0.1) { const x = cx + nx * t, z = cz + nz * t, pl = PL.find(q => P.inObb(q, x, z)); if (pl) { f = { x: cx + nx * (t - 0.05), z: cz + nz * (t - 0.05), pl }; break; } }
          if (!f || (f.pl.eaves ?? 9) < 5.4 || f.pl.church || f.pl.landmark) return false;
          const y0 = P.terrainY(f.x, f.z), clash = wins.some(wn => { const ys = wn.q.map(v => v[1]); if (Math.min(...ys) > y0 + 5.1 || Math.max(...ys) < y0 + 3.4) return false;
            const off = wn.q.map(v => (v[0] - f.x) * nx + (v[2] - f.z) * nz); if (Math.min(...off.map(Math.abs)) > 0.7) return false;   // a window on this facade at bracket height
            const ss = wn.q.map(v => (v[0] - f.x) * tx + (v[2] - f.z) * tz); return Math.min(...ss) < 0.4 && Math.max(...ss) > -0.4; });
          if (clash || doorsAll.some(dd => { const dp = dd.p ?? dd.o; return dp && Math.hypot(dp[0] - f.x, dp[1] - f.z) < 1.4; }) || consoles.some(c => Math.hypot(c.f[0] - f.x, c.f[1] - f.z) < 9)) return false;
          if ((T.balc ?? []).some(b => { const X = f.x - b.o[0], Z = f.z - b.o[1], s = X * b.r[0] + Z * b.r[1]; return Math.abs(X * b.n[0] + Z * b.n[1]) < 0.6 && s > b.s0 - 0.35 && s < b.s1 + 0.35 && b.y > y0 + 3.3 && b.y < y0 + 5.6; })) return false;      // nor up against a balcony's slab and corbels
          consoles.push({ f: [f.x, f.z], n: [-nx, -nz], y0, jet: f.pl.jetty ?? 0 }); return true; };
  for (const w of (P.WAYS ?? []).filter(w => ['street', 'lane', 'alley'].includes(w.kind) && w.name)) {
    for (let si = 0; si + 1 < w.pts.length; si++) { const [ax, az] = w.pts[si], [bx, bz] = w.pts[si + 1], L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
      for (let at = 7, k = 0; at < L - 4; at += 15 + hs(at, ax) * 4, k++) { const sd = (k + si) % 2 ? 1 : -1, nx = -tz * sd, nz = tx * sd;
        for (const shift of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5, 1.8, -1.8, 2.1, -2.1, 2.4, -2.4]) if (hangLamp(ax + tx * (at + shift), az + tz * (at + shift), nx, nz, tx, tz, w)) break; } }
    // no stretch of a street left in the dark: where the next light is over 11 m off, the nearest wall that will take a bracket
    for (let si = 0; si + 1 < w.pts.length; si++) { const [ax, az] = w.pts[si], [bx, bz] = w.pts[si + 1], L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
      for (let at = 1; at < L; at += 0.5) { const x = ax + tx * at, z = az + tz * at; if ([...P.LAMPS.map(l => l.p), ...consoles.map(c => c.f)].some(q => Math.hypot(q[0] - x, q[1] - z) < 11)) continue;
        hangLamp(x, z, -tz, tx, tx, tz, w) || hangLamp(x, z, tz, -tx, tx, tz, w); } } }
  for (const c of consoles) P.LAMPS.push({ p: [c.f[0] + c.n[0] * (0.75 + c.jet), c.f[1] + c.n[1] * (0.75 + c.jet)], kind: 'console', n: c.n });
  // brown tourist finger-signs (France: white lettering on brown for monuments) clamped to lamp standards, 2.0-2.5 m up,
  // each blade pointing straight at its place; text on both faces from one canvas atlas
  const DEST = [['Église Saint-Val', 36, -89], ['Belvédère', 0, -108], ['Écluse', 100, 0], ['Musée de la Villa Jaune', 0, 88], ['Place du Marché', 70, -55], ['Location de barques', -32, -8], ['Cour de la Fontaine', -37, -45], ['Cour du Puits', -97, -58]];
  const SC = document.createElement('canvas'); SC.width = 256; SC.height = 32 * DEST.length; const sgc = SC.getContext('2d');
  DEST.forEach(([nm], i) => { const y0 = i * 32; sgc.fillStyle = '#6a3c26'; sgc.fillRect(0, y0, 256, 32); sgc.strokeStyle = '#efe6d6'; sgc.lineWidth = 2; sgc.strokeRect(3, y0 + 3, 250, 26);
    sgc.fillStyle = '#f4ede0'; let fs = 17; sgc.font = `bold ${fs}px sans-serif`; while (sgc.measureText(nm).width > 236 && fs > 9) { fs--; sgc.font = `bold ${fs}px sans-serif`; }
    sgc.textAlign = 'center'; sgc.textBaseline = 'middle'; sgc.fillText(nm, 128, y0 + 17); });
  const sTex = new THREE.CanvasTexture(SC); sTex.colorSpace = THREE.SRGBColorSpace; sTex.anisotropy = 4;
  const sPos = [], sNor = [], sUv = [], cPos = [], signPosts = [];
  const postIds = [[5, -41], [33, -55], [-14.5, -36.5], [31.5, -36.5], [-35, -44], [-37, 38], [36, 38], [-91.5, -52.5], [85, -43], [-5, -93]];
  for (const [px, pz] of postIds) {
    const L = (P.LAMPS ?? []).find(l => Math.hypot(l.p[0] - px, l.p[1] - pz) < 0.5); if (!L) continue;
    const gy = P.terrainY(L.p[0], L.p[1]), cand = DEST.map(([nm, x, z], i) => ({ i, d: Math.hypot(x - px, z - pz), a: Math.atan2(z - pz, x - px) })).filter(o => o.d > 18).sort((a, b) => a.d - b.d), pick = [];
    for (const o of cand) { if (pick.length >= 3) break; if (pick.every(q => Math.abs(Math.atan2(Math.sin(o.a - q.a), Math.cos(o.a - q.a))) > 0.55)) pick.push(o); }
    pick.forEach((o, k) => {
      const y = gy + 2.5 - k * 0.21, c = Math.cos(o.a), sn = Math.sin(o.a), W = (s, t, h) => [px + c * s, y + h, pz + sn * s];   // s along the blade, h up
      const s0 = 0.08, s1 = 0.86, s2 = 0.96, h = 0.085, u0 = 0, u1 = 1, v0 = 1 - (o.i + 1) / DEST.length, v1 = 1 - o.i / DEST.length;
      for (const f of [1, -1]) { const nx = -sn * f, nz = c * f, off = 0.011, P4 = (s, hh) => { const p = W(s, 0, hh); return [p[0] + nx * off, p[1], p[2] + nz * off]; };
        const quad = (a, b, cc, d, ua, ub) => { for (const [q, u, v] of [[a, ua, v0], [b, ub, v0], [cc, ub, v1], [a, ua, v0], [cc, ub, v1], [d, ua, v1]]) { sPos.push(...q); sNor.push(nx, 0, nz); sUv.push(u, v); } };
        const A2 = P4(s0, -h), B2 = P4(s1, -h), C2 = P4(s1, h), D2 = P4(s0, h);
        if (f > 0) quad(A2, B2, C2, D2, u0, u1); else quad(B2, A2, D2, C2, u0, u1);                            // text reads left-to-right on both faces
        const T0 = P4(s1, -h), T1 = P4(s2, 0), T2 = P4(s1, h);                                                     // the pointed tip (plain brown)
        for (const q of f > 0 ? [T0, T1, T2] : [T0, T2, T1]) { sPos.push(...q); sNor.push(nx, 0, nz); sUv.push(0.5, v0 + 0.02); } }
      cPos.push([px + c * 0.075, y, pz + sn * 0.075, o.a]); });
    signPosts.push([px, pz, pick.map(o => DEST[o.i][0])]);
  }
  if (sPos.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(sNor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    const sm = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: sTex, side: THREE.DoubleSide })); sm.castShadow = true; scene.add(sm);
    inst(new THREE.BoxGeometry(0.05, 0.12, 0.17), lam(0x1c1c1e), cPos, (t, pp, qq, ss) => { pp.set(t[0], t[1], t[2]); qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -t[3]); ss.setScalar(1); }, null);   // the clamp on the post
  }
  HANG.pot = potMat; return { ivy, hang: HANG, year: { posters: { base: PO, set: L => { poDraw(L); ptx.needsUpdate = true; } }, planted: PLANTED, uBed: parterre.uBed, plantMat, plantCanvas: PC, pumpkins: pkIm, terrace: TER }, pipeAt: pipes.map(t => [t.x, t.z]), manholeAt: holes.map(t => [t.x, t.z]), consoles: consoles.length, conList: consoles.slice(0, 10).map(c => [+c.f[0].toFixed(1), +c.f[1].toFixed(1)]), pumpkins: pumpkins.length, pkList: pumpkins.slice(0, 8).map(t => [+t.x.toFixed(1), +t.z.toFixed(1)]), signPosts, bboxes: bboxes.length, baskets: baskets.length, clock: clockTo, night: k => nightLanterns(k), lanterns: lanterns.length, lanList: lanterns.slice(0, 6).map(t => [+t.x.toFixed(1), +t.z.toFixed(1), +t.yaw.toFixed(2)]), update: dt => { clothU.uT.value += dt; }, terrace: (dt, isOpen, night) => terraceTick(TER, dt, isOpen, night), parterre, court: [stacks.map(t => [+t.x.toFixed(1), +t.z.toFixed(1)]), bins.map(t => [+t.x.toFixed(1), +t.z.toFixed(1)])], manholes: holes.length, mhList: holes.slice(0, 4).map(t => [+t.x.toFixed(1), +t.z.toFixed(1)]), numbers: NUMS.length, market: MK, pipes: pipes.length, pipeAll: pipes, awnings: AW.n, aw: AW, cloth: clothU, lines: lines.length, lineList: lines.map(l => [l.A, l.B, +l.y.toFixed(1)]), pots: pots.length, grates: grates.length, grateList: grates, stackAll: stacks, lanAll: lanterns, conAll: consoles, potAll: pots, pkAll: pumpkins, posters: posters.length, potList: pots.slice(0, 40).map(t => [+t.x.toFixed(1), +t.z.toFixed(1), t.plant]), posterList: posters.map(t => [+t.x.toFixed(1), +t.z.toFixed(1), +t.yaw.toFixed(2)]) };
}
