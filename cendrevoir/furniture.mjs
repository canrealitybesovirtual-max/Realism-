// Cendrevoir: street furniture (step 7). The small things that make a French street:
// - the shops' wrought-iron blade signs (enseignes) hung out over the pavement on a scrolled bracket, each with its
//   painted emblem: the bakery's bretzel, the cafe's cup, the post horn, the teapot, the open book, the cheese and
//   grapes, the flowers, the beer mug; they swing in the wind (swing.mjs);
// - blue enamel street-name plaques (white border and letters, as in every French town) on the corner houses at both
//   ends of each street;
// - a yellow La Poste letter box on the post office's wall and another on a post in Le Petrin Square;
// - a Morris column on Place du Marche, its posters for the week (the grape harvest fair, an organ recital in
//   Saint-Val, the cinema club, a lost cat);
// - city bicycles parked at the bike stands, in faded colours, baskets and racks, chained to the hoops.

import { bakeParts } from './melt.mjs';
import { addDetail } from './detail.mjs';
export function makeFurniture(THREE, scene, P, T) {
  const DOORS = T.doors ?? P.DOORS;                 // the built doors carry their facade normal
  const iron = addDetail(THREE, new THREE.MeshLambertMaterial({ color: 0x1c1c1e }), 1, 3, 0.7), group = new THREE.Group(); scene.add(group);
  const pl = P.plots();
  const plotAt = (x, z) => { let best = null, bd = 1e9; for (const o of pl) { const d = Math.hypot(o.cx - x, o.cz - z) - Math.max(o.hw, o.hd); if (d < bd) { bd = d; best = o; } } return best; };
  // ------------------------------------------------ painted emblems for the blade signs (one canvas atlas, 4 x 2 cells)
  const EMB = { boulangerie: 0, cafe: 1, poste: 2, 'salon-the': 3, bibliotheque: 4, epicerie: 5, fleuriste: 6, brasserie: 7 };
  const emb = document.createElement('canvas'); emb.width = 512; emb.height = 256;
  {
    const g = emb.getContext('2d');
    for (let k = 0; k < 8; k++) {
      const x0 = (k % 4) * 128, y0 = Math.floor(k / 4) * 128, cx = x0 + 64, cy = y0 + 64;
      g.fillStyle = k === 2 ? '#f2c230' : '#2e3f33'; g.fillRect(x0 + 4, y0 + 4, 120, 120);                 // the panel, with a gilt rim
      g.strokeStyle = '#c9a24a'; g.lineWidth = 6; g.strokeRect(x0 + 8, y0 + 8, 112, 112);
      g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
      if (k === 0) { g.strokeStyle = '#c98a3a'; g.beginPath(); g.arc(cx - 16, cy + 4, 22, 0, Math.PI * 2); g.arc(cx + 16, cy + 4, 22, Math.PI, Math.PI * 3); g.stroke(); g.beginPath(); g.moveTo(cx - 34, cy + 22); g.lineTo(cx + 34, cy - 18); g.moveTo(cx + 34, cy + 22); g.lineTo(cx - 34, cy - 18); g.stroke(); }   // bretzel
      if (k === 1) { g.fillStyle = '#f1ece2'; g.fillRect(cx - 26, cy - 12, 40, 38); g.strokeStyle = '#f1ece2'; g.beginPath(); g.arc(cx + 18, cy + 6, 11, -1.3, 1.3); g.stroke(); g.fillRect(cx - 38, cy + 28, 64, 6); g.strokeStyle = '#b9b3a8'; g.lineWidth = 3; for (const dx of [-14, -2, 10]) { g.beginPath(); g.moveTo(cx + dx, cy - 18); g.bezierCurveTo(cx + dx + 8, cy - 28, cx + dx - 8, cy - 36, cx + dx, cy - 46); g.stroke(); } }   // steaming cup
      if (k === 2) { g.strokeStyle = '#1d3a7a'; g.beginPath(); g.arc(cx - 6, cy + 2, 24, 0.3, Math.PI * 2 - 0.3); g.stroke(); g.beginPath(); g.moveTo(cx + 16, cy - 6); g.lineTo(cx + 40, cy - 22); g.moveTo(cx + 40, cy - 30); g.lineTo(cx + 40, cy - 14); g.stroke(); g.fillStyle = '#1d3a7a'; g.beginPath(); g.arc(cx - 6, cy + 2, 8, 0, 7); g.fill(); }   // post horn
      if (k === 3) { g.fillStyle = '#e6e2d6'; g.beginPath(); g.ellipse(cx, cy + 8, 30, 24, 0, 0, 7); g.fill(); g.fillRect(cx - 8, cy - 26, 16, 10); g.strokeStyle = '#e6e2d6'; g.beginPath(); g.moveTo(cx + 28, cy); g.lineTo(cx + 46, cy - 18); g.stroke(); g.beginPath(); g.arc(cx - 32, cy + 6, 12, 1.6, 4.7); g.stroke(); }   // teapot
      if (k === 4) { g.fillStyle = '#efe7d0'; g.beginPath(); g.moveTo(cx, cy - 20); g.lineTo(cx - 44, cy - 30); g.lineTo(cx - 44, cy + 28); g.lineTo(cx, cy + 36); g.lineTo(cx + 44, cy + 28); g.lineTo(cx + 44, cy - 30); g.closePath(); g.fill(); g.strokeStyle = '#8a7d66'; g.lineWidth = 2; for (let l = 0; l < 5; l++) for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(cx + sd * 8, cy - 12 + l * 9); g.lineTo(cx + sd * 38, cy - 18 + l * 9); g.stroke(); } }   // open book
      if (k === 5) { g.fillStyle = '#e8c45a'; g.beginPath(); g.moveTo(cx - 40, cy + 26); g.lineTo(cx + 8, cy + 26); g.lineTo(cx - 16, cy - 20); g.closePath(); g.fill(); g.fillStyle = '#7a3a6a'; for (const [dx, dy] of [[20, -10], [32, -10], [26, 0], [14, 0], [38, 0], [20, 10], [32, 10], [26, 20]]) { g.beginPath(); g.arc(cx + dx, cy + dy, 7, 0, 7); g.fill(); } }   // cheese and grapes
      if (k === 6) { g.strokeStyle = '#4f7a3a'; g.lineWidth = 5; for (const dx of [-18, 0, 18]) { g.beginPath(); g.moveTo(cx, cy + 40); g.lineTo(cx + dx, cy - 6); g.stroke(); } for (const [dx, c] of [[-18, '#d24a5a'], [0, '#f2d04a'], [18, '#d24a5a']]) { g.fillStyle = c; for (let a = 0; a < 6; a++) { g.beginPath(); g.arc(cx + dx + Math.cos(a) * 9, cy - 12 + Math.sin(a) * 9, 7, 0, 7); g.fill(); } } }   // flowers
      if (k === 7) { g.fillStyle = '#e0a02a'; g.fillRect(cx - 24, cy - 14, 40, 48); g.fillStyle = '#f6f1e4'; g.fillRect(cx - 28, cy - 30, 48, 18); g.strokeStyle = '#e0a02a'; g.beginPath(); g.arc(cx + 18, cy + 8, 12, -1.4, 1.4); g.stroke(); }   // beer mug
    }
  }
  const embTex = new THREE.CanvasTexture(emb); embTex.colorSpace = THREE.SRGBColorSpace; embTex.magFilter = THREE.NearestFilter;
  const panelM = new THREE.MeshLambertMaterial({ map: embTex, side: THREE.DoubleSide });
  const signs = [], brk = [];
  const mergeG = list => { const ps = [], ns = []; for (const g of list) { ps.push(...g.getAttribute('position').array); ns.push(...g.getAttribute('normal').array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3)); return g; };
  for (const d of DOORS) {
    const k = EMB[d.id]; if (!d.n) continue; if (k === undefined) continue;
    const n = d.n, r = [-n[1], n[0]], o = plotAt(d.p[0], d.p[1]), low = o?.style === 'cottage', y = (low ? 2.75 : 3.6) + P.terrainY(d.p[0], d.p[1]);
    const fb = T.fascias?.find(f => f.id === d.id), side = 1.15, at = fb ? fb.w / 2 - 0.14 : 0, bx = fb ? fb.o[0] + r[0] * at - n[0] * 0.02 : d.p[0] + r[0] * side, bz = fb ? fb.o[2] + r[1] * at - n[1] * 0.02 : d.p[1] + r[1] * side;   // from the end pilaster, so it hides nothing of the name on the board
    // the bracket: wall plate, arm out along n, a scroll under it
    const B = new THREE.Group(); B.position.set(bx, y, bz); B.rotation.y = Math.atan2(n[0], n[1]); group.add(B);   // local +z = out from the wall
    B.updateMatrixWorld(true);                                                                   // static iron is merged for all signs (one draw)
    const add = (geo, x, yy, z, rx = 0, ry = 0) => brk.push(geo.rotateX(rx).rotateY(ry).translate(x, yy, z).applyMatrix4(B.matrixWorld).toNonIndexed());
    add(new THREE.BoxGeometry(0.12, 0.5, 0.03), 0, -0.15, 0.015);
    add(new THREE.BoxGeometry(0.035, 0.035, 1.0), 0, 0.0, 0.5);
    add(new THREE.TorusGeometry(0.2, 0.014, 4, 12, Math.PI * 1.3), 0, -0.2, 0.22, 0, Math.PI / 2);
    add(new THREE.BoxGeometry(0.02, 0.02, 0.78), 0, -0.32, 0.36, 0.45);
    const sz = low ? 0.5 : 0.72;
    add(new THREE.BoxGeometry(0.03, 0.03, sz + 0.06), 0, -0.08, 0.62);                    // the panel's top bar
    // the hanging panel on two links (one mesh), swinging about the arm
    const S = new THREE.Group(); S.position.set(0, -0.02, 0.66); B.add(S);
    S.add(new THREE.Mesh(mergeG([-sz * 0.35, sz * 0.35].map(dz => new THREE.BoxGeometry(0.012, 0.09, 0.012).translate(0, -0.045, dz).toNonIndexed())), iron));
    const pg = new THREE.PlaneGeometry(sz, sz).rotateY(Math.PI / 2), u = pg.getAttribute('uv'), cx = (k % 4) / 4, cy = 1 - Math.floor(k / 4) / 2;
    for (let i = 0; i < u.count; i++) u.setXY(i, cx + u.getX(i) * 0.25, cy - 0.5 + u.getY(i) * 0.5);
    const pm = new THREE.Mesh(pg, panelM); pm.position.set(0, -0.09 - sz / 2, 0); pm.castShadow = true; S.add(pm);
    signs.push({ S, x: bx, z: bz, n });
  }
  if (brk.length) { const bm = new THREE.Mesh(mergeG(brk), iron); bm.castShadow = true; scene.add(bm); }
  // ------------------------------------------------ street-name plaques
  const uniq = [...new Set(P.WAYS.filter(w => w.name && w.pts?.length >= 2).map(w => w.name))];
  const pc = document.createElement('canvas'); pc.width = 512; pc.height = 32 * Math.ceil(uniq.length / 2); const g = pc.getContext('2d');
  uniq.forEach((nm, i) => {
    const x0 = (i % 2) * 256, y0 = Math.floor(i / 2) * 32;
    g.fillStyle = '#1f3f8c'; g.fillRect(x0 + 1, y0 + 1, 254, 30); g.strokeStyle = '#f4f2ec'; g.lineWidth = 2; g.strokeRect(x0 + 4, y0 + 4, 248, 24);
    g.fillStyle = '#f4f2ec'; let fs = 15; g.font = `bold ${fs}px sans-serif`; const txt = nm.toUpperCase();
    while (g.measureText(txt).width > 236 && fs > 8) { fs--; g.font = `bold ${fs}px sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, x0 + 128, y0 + 17);
  });
  const plTex = new THREE.CanvasTexture(pc); plTex.colorSpace = THREE.SRGBColorSpace;
  const pos = [], nor = [], uvs = [];
  const obbHit = (o, x, z) => {                       // nearest point on a plot's outline and its outward normal
    const dx = x - o.cx, dz = z - o.cz; let a = dx * o.ux + dz * o.uz, b = -dx * o.uz + dz * o.ux;
    const ea = o.hw - Math.abs(a), eb = o.hd - Math.abs(b); let na = 0, nb = 0;
    if (Math.abs(a) > o.hw || Math.abs(b) > o.hd) { const ca = Math.max(-o.hw, Math.min(o.hw, a)), cb = Math.max(-o.hd, Math.min(o.hd, b)); if (Math.abs(ca) === o.hw && Math.abs(a) > o.hw) na = Math.sign(a); else nb = Math.sign(b); a = ca; b = cb; if (na && Math.abs(b) > o.hd - 0.6) b = Math.sign(b) * (o.hd - 0.6); if (nb && Math.abs(a) > o.hw - 0.6) a = Math.sign(a) * (o.hw - 0.6); }
    else if (ea < eb) { na = Math.sign(a); a = na * o.hw; } else { nb = Math.sign(b); b = nb * o.hd; }
    const px = o.cx + a * o.ux - b * o.uz, pz = o.cz + a * o.uz + b * o.ux, nx = na * o.ux - nb * o.uz, nz = na * o.uz + nb * o.ux;
    return { px, pz, nx, nz, d: Math.hypot(px - x, pz - z) };
  };
  for (const w of P.WAYS) {
    const i = uniq.indexOf(w.name); if (i < 0) continue;
    for (const end of [w.pts[0], w.pts[w.pts.length - 1]]) {
      let best = null; for (const o of pl) { if (o.church || o.landmark) continue; const h = obbHit(o, end[0], end[1]); if (h.d < 9 && (!best || h.d < best.d)) best = h; }
      if (!best) continue;
      const cxp = best.px + best.nx * 0.025, czp = best.pz + best.nz * 0.025, rx = best.nz, rz = -best.nx, W2 = 0.42, H2 = 0.06, ground = P.terrainY(best.px, best.pz);
      const clear = y => !T.windows.some(w => {          // no plaque across a window (or its frame, 12 cm round it)
        if (Math.abs(w.n[0] * best.nx + w.n[2] * best.nz) < 0.9 || Math.abs((w.q[0][0] - cxp) * best.nx + (w.q[0][2] - czp) * best.nz) > 0.5) return false;
        const ss = w.q.map(q => (q[0] - cxp) * rx + (q[2] - czp) * rz), ys = w.q.map(q => q[1]);
        return Math.min(...ss) - 0.12 < W2 && Math.max(...ss) + 0.12 > -W2 && Math.min(...ys) - 0.12 < y + H2 && Math.max(...ys) + 0.12 > y - H2; });
      const y = [3.1, 2.8, 3.45, 2.55, 3.8].map(h => h + ground).find(clear); if (y === undefined) continue;
      const u0 = (i % 2) * 0.5, v1 = 1 - Math.floor(i / 2) * 32 / pc.height, v0 = v1 - 32 / pc.height;
      const q = [[cxp - rx * W2, y - H2, czp - rz * W2, u0, v0], [cxp + rx * W2, y - H2, czp + rz * W2, u0 + 0.5, v0], [cxp + rx * W2, y + H2, czp + rz * W2, u0 + 0.5, v1], [cxp - rx * W2, y + H2, czp - rz * W2, u0, v1]];
      for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(q[j][0], q[j][1], q[j][2]); uvs.push(q[j][3], q[j][4]); nor.push(best.nx, 0, best.nz); }
    }
  }
  {
    const gq = new THREE.BufferGeometry(); gq.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gq.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); gq.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    group.add(new THREE.Mesh(gq, new THREE.MeshLambertMaterial({ map: plTex, polygonOffset: true, polygonOffsetFactor: -2 })));
  }
  // ------------------------------------------------ La Poste letter boxes: yellow, a blue band, the slot
  const yellow = addDetail(THREE, new THREE.MeshLambertMaterial({ color: 0xf0c020 }), 1, 3, 0.45), blue = addDetail(THREE, new THREE.MeshLambertMaterial({ color: 0x1d3a7a }), 1, 3, 0.45), black = new THREE.MeshLambertMaterial({ color: 0x151515 });
  const solid = [];                                                       // (put together from a few shapes each: one draw a material)
  const box = (parent, x, y, z) => { const b = new THREE.Group(); b.position.set(x, y, z); parent.add(b);
    const m = (geo, mt, yy, zz) => { const me = new THREE.Mesh(geo, mt); me.position.set(0, yy, zz); me.castShadow = true; b.add(me); };
    m(new THREE.BoxGeometry(0.4, 0.55, 0.22), yellow, 0, 0.11); m(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), yellow, 0.27, 0.11);
    m(new THREE.BoxGeometry(0.41, 0.06, 0.225), blue, 0.1, 0.11); m(new THREE.BoxGeometry(0.22, 0.02, 0.01), black, 0.2, 0.225); solid.push(b); return b; };
  const pst = DOORS.find(d => d.id === 'poste');
  if (pst) { const n = pst.n, r = [-n[1], n[0]], b = box(group, pst.p[0] - r[0] * 1.15, 1.05 + P.terrainY(pst.p[0], pst.p[1]), pst.p[1] - r[1] * 1.15); b.rotation.y = Math.atan2(n[0], n[1]); }
  if (P.FURNITURE?.postbox) { const [x, z] = P.FURNITURE.postbox, y0 = P.terrainY(x, z); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.05, 6).translate(0, 0.525, 0), black); pole.position.set(x, y0, z); group.add(pole); box(group, x, y0 + 1.05, z - 0.13); }
  let morris = null;
  // ------------------------------------------------ the Morris column
  if (P.FURNITURE?.morris) {
    const [x, z] = P.FURNITURE.morris, y0 = P.terrainY(x, z), cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const c = cv.getContext('2d');

    const posters = [['#8a2a2a', '#f2d9a0', 'FÊTE DU', 'VIN NOUVEAU', '10-11 OCT'], ['#1f2f4a', '#e8e2d0', 'RÉCITAL', "D'ORGUE", 'ST-VAL 20H'], ['#e0b040', '#202020', 'CINÉ-CLUB', 'JOUR DE FÊTE', 'VEN 21H'], ['#f2f0ea', '#222', 'CHAT', 'PERDU', 'MINOU'], ['#3a5a3a', '#f0eedc', 'MARCHÉ', 'DU SAMEDI', '7H-13H'], ['#6a2a5a', '#f2e6d0', 'BAL', 'MUSETTE', 'SALLE DES FÊTES']];
    const paste = L => { c.fillStyle = '#d8d0bc'; c.fillRect(0, 0, 512, 128); L.forEach(([bg, fg, a, b, d], i) => { const x0 = i * 85 + 3; c.fillStyle = bg; c.fillRect(x0, 8 + (i % 2) * 6, 78, 104); c.fillStyle = fg; c.textAlign = 'center'; c.font = 'bold 12px sans-serif'; c.fillText(a, x0 + 39, 36 + (i % 2) * 6, 74); c.font = 'bold 11px sans-serif'; c.fillText(b, x0 + 39, 56 + (i % 2) * 6, 74); c.font = '10px sans-serif'; c.fillText(d, x0 + 39, 90 + (i % 2) * 6, 74); }); };
    paste(posters);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; morris = { base: posters, set: L => { paste(L); t.needsUpdate = true; } };
    const green = addDetail(THREE, new THREE.MeshLambertMaterial({ color: 0x2e4a36 }), 1, 3, 0.55), M = new THREE.Group(); M.position.set(x, y0, z); group.add(M);
    const add = (geo, mt, yy) => { const me = new THREE.Mesh(geo, mt); me.position.y = yy; me.castShadow = true; M.add(me); return me; };
    add(new THREE.CylinderGeometry(0.62, 0.68, 0.35, 16), green, 0.175); add(new THREE.CylinderGeometry(0.58, 0.58, 2.4, 16, 1, true), new THREE.MeshLambertMaterial({ map: t }), 1.55);
    add(new THREE.CylinderGeometry(0.7, 0.62, 0.18, 16), green, 2.84); add(new THREE.ConeGeometry(0.7, 0.55, 16), green, 3.2).userData.cover = 1; add(new THREE.SphereGeometry(0.1, 8, 6), green, 3.55); solid.push(M);
  }
  // ------------------------------------------------ bicycles at the stands
  {
    const cols = [0x6a8a9a, 0x8a3a3a, 0x2f4a36, 0xb8a888, 0x3a3a46, 0x9a7a3a];
    const frame = [], dark = [], seg = (a, b, r = 0.016) => { const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), L = d.length(), g = new THREE.CylinderGeometry(r, r, L, 5); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...a); return g; };
    const R = 0.34, rw = [-0.53, R, 0], fw = [0.53, R, 0], bb = [0, 0.3, 0], st = [-0.12, 0.85, 0], hd = [0.42, 0.95, 0];
    frame.push(seg(rw, bb), seg(rw, st), seg(bb, st, 0.02), seg(bb, [0.4, 0.86, 0], 0.02), seg(st, [0.4, 0.9, 0]), seg(fw, hd, 0.018), seg(rw, [-0.4, 0.62, 0], 0.012));
    frame.push(new THREE.BoxGeometry(0.42, 0.02, 0.16).translate(-0.42, 0.66, 0));                                          // the rear rack
    for (const c of [rw, fw]) { dark.push(new THREE.TorusGeometry(R, 0.022, 4, 16).translate(...c)); for (let k = 0; k < 8; k++) dark.push(seg(c, [c[0] + Math.cos(k * 0.785) * R, c[1] + Math.sin(k * 0.785) * R, 0], 0.003)); }
    dark.push(seg([-0.12, 0.85, 0], [-0.12, 0.98, 0], 0.014), new THREE.BoxGeometry(0.24, 0.05, 0.1).translate(-0.12, 1.0, 0), seg([0.42, 1.0, -0.26], [0.42, 1.0, 0.26], 0.014), seg(hd, [0.42, 1.0, 0], 0.016));
    dark.push(new THREE.BoxGeometry(0.26, 0.2, 0.26).translate(0.66, 0.9, 0));                                               // a wicker basket in front
    const fg = merge(frame), dg = merge(dark);
    function merge(list) { const ps = [], ns = []; for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); ps.push(...g.getAttribute('position').array); ns.push(...g.getAttribute('normal').array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3)); return g; }
    const idx = (P.FURNITURE?.bikes ?? []).filter(i => P.BIKE_STANDS[i]);
    const fm = new THREE.InstancedMesh(fg, new THREE.MeshLambertMaterial({ color: 0xffffff }), idx.length), dm = new THREE.InstancedMesh(dg, new THREE.MeshLambertMaterial({ color: 0x232220 }), idx.length);
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), C = new THREE.Color();
    idx.forEach((i, k) => { const s = P.BIKE_STANDS[i], along = s.along === 'z' ? Math.PI / 2 : 0; Q.setFromEuler(E.set(0, along + (k % 2 ? Math.PI : 0), 0.06, 'YXZ'));
      const off = s.along === 'z' ? [0.12, 0] : [0, 0.12]; M4.compose(V.set(s.p[0] + off[0], s.y ?? 0.12, s.p[1] + off[1]), Q, S1); fm.setMatrixAt(k, M4); dm.setMatrixAt(k, M4); fm.setColorAt(k, C.setHex(cols[k % cols.length])); });
    for (const m of [fm, dm]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }
  }
  group.traverse(o => { if (o.isMesh) o.receiveShadow = true; }); bakeParts(THREE, solid);
  return { signs, morris };
}
