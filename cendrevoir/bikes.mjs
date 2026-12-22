// Cendrevoir: bicycles and scooters as geometry (no materials, no canvas: test.mjs builds them in Node too). Each machine is
// built from its own spec (facade-plan.mjs BIKES) at real sizes: 28 inch town bikes with a 1.1 m wheelbase, a racer with
// drops, a 16 inch child's bike, a 20 inch folder. x forward, y up, z to the rider's right (the chain side).
// lean() finds how it rests against a wall: tyres on the ground, the bars and the back of the bike both touching.
const D = Math.PI / 180;
export function buildRide(THREE, B, seed = 1) {
  const parts = [], hs = k => { const h = Math.sin(seed * 91.7 + k * 47.3) * 43758.5453; return h - Math.floor(h); }, V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
  let steer = null, near = false;                                      // parts added while steer is set turn with the fork; near: only drawn close up
  const add = (g, col, cell = null) => { g = g.index ? g.toNonIndexed() : g; if (steer) g.applyMatrix4(steer); parts.push({ g, col, cell, near }); return g; };
  const tube = (a, b, r, col, n = 5, r2 = r) => { const d = b.clone().sub(a), L = d.length(); if (L < 1e-4) return; const g = new THREE.CylinderGeometry(r2, r, L, n, 1, n < 4); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); add(g, col); };
  const path = (pts, r, col, n = 5) => { for (let i = 1; i < pts.length; i++) tube(pts[i - 1], pts[i], r, col, n); };
  const curve = (pts, k) => new THREE.CatmullRomCurve3(pts).getPoints(k);
  const box = (w, h, d, x, y, z, col, rz = 0, cell = null, ry = 0) => add(new THREE.BoxGeometry(w, h, d).rotateY(ry).rotateZ(rz).translate(x, y, z), col, cell);
  const arc = (c, R, r, a0, a1, col, k = 9, sz = 1) => add(new THREE.TorusGeometry(R, r, 4, k, a1 - a0).rotateZ(a0).scale(1, 1, sz).translate(c.x, c.y, c.z), col);
  const ball = (sx, sy, sz, c, col, a = 7, b = 5, rz = 0) => add(new THREE.SphereGeometry(1, a, b).scale(sx, sy, sz).rotateZ(rz).translate(c.x, c.y, c.z), col);
  const RUB = '#1c1c1d', IRON = B.rust ? '#6b4a34' : '#a4a8aa', DULL = B.rust ? '#4f3a2c' : '#74787a', SAD = B.t === 'dutch' || B.t === 'vintage' ? '#4a3223' : '#1e1e20', c1 = B.c, c2 = B.c2 ?? B.c;
  const wheel = (c, R, rT, spokes, flat = false) => {
    const t = new THREE.TorusGeometry(R - rT, rT, 5, 20), p = t.attributes.position;
    if (flat) for (let i = 0; i < p.count; i++) if (p.getY(i) < -(R - rT * 2.1)) { p.setY(i, -(R - rT * 1.55)); p.setZ(i, p.getZ(i) * 1.9); }   // the air has gone: the tyre spreads under the rim
    add(t.translate(c.x, c.y, c.z), B.mud ? '#3a332a' : RUB); add(new THREE.TorusGeometry(R - rT * 2.15, rT * 0.42, 3, 18).scale(1, 1, 1.5).translate(c.x, c.y, c.z), IRON);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 6).rotateX(Math.PI / 2).translate(c.x, c.y, c.z), DULL);
    near = true; for (let k = 0; k < spokes; k++) { const a = (k + 0.3) * 6.2832 / spokes, s = k % 2 ? 0.028 : -0.028, e = a + (k % 4 < 2 ? 0.3 : -0.3); tube(V(c.x + Math.cos(e) * 0.018, c.y + Math.sin(e) * 0.018, s), V(c.x + Math.cos(a) * (R - rT * 2.2), c.y + Math.sin(a) * (R - rT * 2.2), 0), 0.0016, IRON, 3); } near = false; };
  if (B.t === 'scooter' || B.t === 'trott') {                              // kick scooters: a low deck, two small wheels, a T-bar
    const big = B.t === 'trott', R = big ? 0.1 : 0.06, WB = big ? 0.8 : 0.56, H = big ? 0.98 : 0.74, w = V(-WB / 2, R), f = V(WB / 2, R), dy = R * 0.95 + 0.01, k = V(WB / 2 - 0.11, dy + 0.12);
    box(WB - 0.24, 0.028, big ? 0.13 : 0.1, -0.05, dy, 0, c1); box(WB - 0.3, 0.004, big ? 0.11 : 0.08, -0.05, dy + 0.016, 0, '#2a2a2a'); path([V(WB / 2 - 0.18, dy), k], 0.018, c1); for (const s of [-1, 1]) tube(V(-WB / 2 + 0.09, dy, s * 0.03), V(w.x, w.y, s * 0.03), 0.01, DULL, 4);
    const wh = (c, col) => { add(new THREE.CylinderGeometry(R, R, 0.028, 14).rotateX(Math.PI / 2).translate(c.x, c.y, 0), RUB); add(new THREE.CylinderGeometry(R * 0.62, R * 0.62, 0.032, 10).rotateX(Math.PI / 2).translate(c.x, c.y, 0), col); };
    wh(w, c2); arc(w, R + 0.014, 0.012, 60 * D, 165 * D, DULL, 5, 1.8);
    steer = new THREE.Matrix4().makeTranslation(k.x, 0, 0).multiply(new THREE.Matrix4().makeRotationY((B.turn ?? 1) * 0.5)).multiply(new THREE.Matrix4().makeTranslation(-k.x, 0, 0));
    wh(f, c2); const top = V(k.x - 0.09, H); for (const s of [-1, 1]) tube(V(f.x, f.y, s * 0.03), V(k.x + 0.02, dy + 0.1, s * 0.03), 0.009, DULL, 4); box(0.04, 0.03, 0.08, k.x + 0.015, dy + 0.11, 0, DULL); tube(V(k.x + 0.012, dy + 0.1), top, 0.016, c2, 6); const b = big ? 0.24 : 0.17;
    tube(V(top.x, top.y, -b), V(top.x, top.y, b), 0.011, DULL, 6); for (const s of [-1, 1]) tube(V(top.x, top.y, s * (b - 0.09)), V(top.x, top.y, s * (b + 0.005)), 0.017, big ? '#1f1f20' : c1, 6); if (!big) for (const s of [-1, 1]) for (let q = 0; q < 3; q++) box(0.004, 0.09, 0.01, top.x - 0.004, top.y - 0.05, s * (b + 0.006), ['#d8b84a', '#e6e2da', c1][q], (q - 1) * 0.35);
    steer = null; return finish();
  }
  // [wheel radius, tyre half width, wheelbase, chainstay, bracket height, seat tube, its angle, saddle height, head tube, its angle, bar height, bar half width, saddle setback]
  const G = { dutch: [0.348, 0.021, 1.13, 0.48, 0.285, 0.5, 68, 0.93, 0.17, 67, 1.1, 0.27], racer: [0.338, 0.0125, 1.0, 0.415, 0.27, 0.54, 73, 0.93, 0.12, 73, 0.93, 0.2], mixte: [0.338, 0.016, 1.05, 0.45, 0.275, 0.5, 71, 0.9, 0.15, 71, 1.03, 0.26], porteur: [0.34, 0.019, 1.07, 0.45, 0.28, 0.54, 71, 0.94, 0.15, 71, 1.05, 0.27],
    vintage: [0.342, 0.018, 1.07, 0.45, 0.28, 0.54, 71, 0.92, 0.15, 70, 1.03, 0.255], mtb: [0.335, 0.027, 1.05, 0.44, 0.3, 0.43, 72, 0.9, 0.12, 70, 1.0, 0.3], child: [0.203, 0.02, 0.76, 0.3, 0.195, 0.24, 69, 0.55, 0.1, 69, 0.74, 0.22], junior: [0.255, 0.02, 0.9, 0.38, 0.25, 0.32, 71, 0.7, 0.11, 70, 0.87, 0.25], folder: [0.255, 0.019, 1.0, 0.4, 0.28, 0.2, 71, 0.92, 0.12, 71, 1.02, 0.25] }[B.t];
  const [R, rT, WB, cs, bbY, st, sa, sh, hl, ha, bh, bw] = G, dn = B.flat ? 0.012 : 0;
  const rh = V(-WB / 2, R - dn), fh = V(WB / 2, R), bb = V(rh.x + cs, bbY), up = (a, L) => V(-Math.cos(a * D) * L, Math.sin(a * D) * L), lug = bb.clone().add(up(sa, st)), sad = bb.clone().add(up(sa, (sh - bbY - 0.05) / Math.sin(sa * D)));
  const yLow = 2 * R + (B.t === 'mtb' ? 0.1 : 0.055), hLow = V(fh.x - 0.045 - (yLow - R) / Math.tan(ha * D), yLow), hTop = hLow.clone().add(up(ha, hl)), rT1 = B.t === 'mtb' ? 0.021 : B.t === 'child' ? 0.014 : 0.0145, z1 = 0.055;
  // ---- the frame
  tube(bb, lug, rT1, c1, 6); tube(hLow, hTop, 0.019, c2, 6); add(new THREE.CylinderGeometry(0.024, 0.024, 0.075, 7).rotateX(Math.PI / 2).translate(bb.x, bb.y, 0), c1);
  for (const s of [-1, 1]) { tube(V(bb.x - 0.03, bb.y, s * 0.03), V(rh.x, rh.y, s * z1), 0.009, c1, 4); if (B.t !== 'mixte') tube(V(lug.x, lug.y - 0.02, s * 0.018), V(rh.x, rh.y, s * z1), 0.0075, c1, 4); }
  if (B.t === 'dutch') { path(curve([V(hLow.x, hLow.y + 0.03), V(hLow.x - 0.16, hLow.y - 0.14), V(hLow.x - 0.33, bbY + 0.13), V(bb.x + 0.05, bbY + 0.025), bb], 7), 0.017, c1, 6); path(curve([V(hTop.x, hTop.y - 0.03), V(hLow.x - 0.2, hLow.y - 0.03), V(hLow.x - 0.4, bbY + 0.24), bb.clone().add(up(sa, 0.17))], 6), 0.012, c1, 5); }
  else if (B.t === 'mixte') { tube(hLow, bb, 0.0145, c1, 6); for (const s of [-1, 1]) { const m = V(lug.x + 0.07, bbY + 0.27, s * 0.022); tube(V(hTop.x, hTop.y - 0.03, s * 0.016), m, 0.0085, c1, 5); tube(m, V(rh.x, rh.y, s * z1), 0.0085, c1, 5); tube(V(lug.x, lug.y - 0.02, s * 0.018), V(rh.x, rh.y, s * z1), 0.007, c1, 4); } }
  else if (B.t === 'folder') { path([hLow.clone().add(V(0, 0.05)), V(0.02, bbY + 0.13), bb], 0.024, c1, 7); box(0.045, 0.07, 0.06, 0.04, bbY + 0.145, 0, DULL, -0.25); }
  else { tube(V(hLow.x, hLow.y + 0.02), bb, rT1 * 1.08, c1, 6); tube(V(hTop.x, hTop.y - 0.02), lug.clone().add(V(0, -0.015)), rT1, c1, 6); }
  if (B.t === 'racer') { const m = hLow.clone().lerp(bb, 0.42); tube(m.clone().add(V(-0.05, 0.05)), m.clone().add(V(0.05, -0.02)), 0.0155, c2, 6); }     // the maker's band
  tube(lug, sad, 0.0125, IRON, 6);
  // ---- saddle
  { const w = B.t === 'racer' || B.t === 'mtb' ? 0.065 : B.t === 'child' ? 0.065 : 0.095, L = B.t === 'child' ? 0.1 : 0.13, c = V(sad.x - 0.01, sad.y + 0.045); ball(L, 0.026, w * 0.5, V(c.x + 0.02, c.y), B.cover ? '#b9c0c2' : SAD); ball(L * 0.62, 0.032, w, V(c.x - 0.055, c.y + 0.002), B.cover ? '#aeb6b8' : SAD); if (B.cover) { box(0.2, 0.05, 0.12, c.x - 0.03, c.y - 0.025, 0, '#a2abae', 0.05); box(0.05, 0.07, 0.02, c.x - 0.09, c.y - 0.06, 0.03, '#b9c0c2', 0.3); } }
  // ---- cranks, chain
  { const cr = B.t === 'child' || B.t === 'junior' ? 0.055 : 0.085, a = hs(1) * 6.28, L = R > 0.3 ? 0.17 : 0.125, zc = 0.048; if (B.case) { const e = V(rh.x, rh.y, zc), n = 0.052; add(new THREE.CylinderGeometry(cr + 0.02, cr + 0.02, 0.022, 12).rotateX(Math.PI / 2).translate(bb.x, bb.y, zc), B.t === 'porteur' ? c1 : '#202224'); add(new THREE.CylinderGeometry(n, n, 0.022, 9).rotateX(Math.PI / 2).translate(e.x, e.y, zc), B.t === 'porteur' ? c1 : '#202224'); box(cs, cr * 1.6, 0.021, (bb.x + e.x) / 2, (bb.y + e.y) / 2, zc, B.t === 'porteur' ? c1 : '#202224', Math.atan2(bb.y - e.y, cs)); }
    else { add(new THREE.TorusGeometry(cr, 0.006, 3, 16).translate(bb.x, bb.y, zc), DULL); for (let k = 0; k < 5; k++) { const b = a + k * 1.2566; tube(V(bb.x, bb.y, zc), V(bb.x + Math.cos(b) * cr, bb.y + Math.sin(b) * cr, zc), 0.005, DULL, 3); } add(new THREE.CylinderGeometry(0.038, 0.038, 0.012, 9).rotateX(Math.PI / 2).translate(rh.x, rh.y, zc), B.rust ? '#5a3a26' : '#4a4a48'); for (const s of [-1, 1]) tube(V(bb.x, bb.y + s * cr, zc), V(rh.x, rh.y + s * 0.036, zc), 0.0045, B.rust ? '#6a4128' : '#3a3936', 3); }
    for (const s of [-1, 1]) { const e = V(bb.x + Math.cos(a) * L * s, bb.y + Math.sin(a) * L * s, s * 0.075); tube(V(bb.x, bb.y, s * 0.055), e, 0.0085, IRON, 4); box(0.085, 0.022, 0.075, e.x, e.y, s * 0.12, RUB, 0.1); } }
  // ---- wheels, guards, rack
  wheel(rh, R, rT, 14, !!B.flat);
  const rg = R + 0.022, G2 = B.t === 'dutch' || B.t === 'porteur' || B.t === 'folder' ? c1 : B.rust ? '#5c4030' : '#8d9194';
  if (B.fend || B.t === 'dutch') { arc(rh, rg, 0.013, 25 * D, 205 * D, G2, 10, 2.1); near = true; for (const s of [-1, 1]) tube(V(rh.x, rh.y, s * 0.05), V(rh.x + Math.cos(195 * D) * rg, rh.y + Math.sin(195 * D) * rg, s * 0.024), 0.003, IRON, 3); near = false; }
  if (B.skirt) { near = true; for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { const b = (50 + k * 15) * D; tube(V(rh.x, rh.y, s * 0.052), V(rh.x + Math.cos(b) * rg, rh.y + Math.sin(b) * rg, s * 0.03), 0.0022, '#26282a', 3); } near = false; }
  const ry = 2 * R + 0.055;
  if (B.rack) { const x0 = rh.x - 0.2, x1 = rh.x + 0.17; for (const s of [-1, 1]) { tube(V(x0, ry, s * 0.055), V(x1, ry, s * 0.055), 0.006, B.t === 'dutch' ? '#222426' : DULL, 4); for (const e of [-0.12, 0.08]) tube(V(rh.x, rh.y, s * 0.062), V(rh.x + e, ry, s * 0.058), 0.005, B.t === 'dutch' ? '#222426' : DULL, 4); } for (let k = 0; k < 4; k++) tube(V(x0 + k * 0.123, ry, -0.055), V(x0 + k * 0.123, ry, 0.055), 0.005, DULL, 4); tube(V(x1, ry), V(lug.x, lug.y - 0.02), 0.006, DULL, 4); box(0.022, 0.05, 0.07, x0 - 0.012, ry - 0.03, 0, '#7a1f1c'); }
  else if (B.t !== 'child' && B.t !== 'racer') box(0.02, 0.035, 0.03, lug.x - 0.035, lug.y + 0.03, 0, '#7a1f1c');
  if (B.crate) { const cy = ry + 0.125; for (const [w, d, x, z, r0] of [[0.38, 0, rh.x - 0.02, 0.145, 0], [0.38, 0, rh.x - 0.02, -0.145, 0], [0.29, 0, rh.x - 0.21, 0, 1], [0.29, 0, rh.x + 0.17, 0, 1]]) for (let k = 0; k < 3; k++) box(r0 ? 0.01 : w, 0.062, r0 ? w : 0.01, x, cy - 0.08 + k * 0.08, z, ['#9a7c54', '#8d7049', '#a58860'][(k + (r0 ? 1 : 0)) % 3]); box(0.37, 0.012, 0.28, rh.x - 0.02, ry + 0.015, 0, '#8a6c46'); ball(0.1, 0.05, 0.08, V(rh.x + 0.04, ry + 0.07, 0.02), '#6a705c', 6, 4); }
  if (B.bags) for (const s of [-1, 1]) { box(0.3, 0.27, 0.1, rh.x - 0.04, ry - 0.16, s * 0.125, '#5b5a42'); box(0.31, 0.11, 0.012, rh.x - 0.04, ry - 0.08, s * 0.182, '#4c4b37'); near = true; for (const e of [-0.08, 0.06]) box(0.018, 0.13, 0.006, rh.x + e, ry - 0.11, s * 0.19, '#2f2a22'); near = false; }
  if (B.seat) { box(0.24, 0.04, 0.24, rh.x - 0.02, ry + 0.05, 0, '#7f8384'); box(0.04, 0.42, 0.25, rh.x - 0.15, ry + 0.26, 0, '#7f8384', 0.12); box(0.02, 0.36, 0.19, rh.x - 0.12, ry + 0.26, 0, '#3a4650', 0.12); box(0.2, 0.02, 0.18, rh.x - 0.01, ry + 0.075, 0, '#3a4650'); for (const s of [-1, 1]) { box(0.2, 0.12, 0.02, rh.x - 0.02, ry + 0.12, s * 0.12, '#7f8384'); box(0.05, 0.3, 0.025, rh.x + 0.07, ry - 0.1, s * 0.15, '#7f8384', -0.12); } }
  if (B.stab) for (const s of [-1, 1]) { path([V(rh.x, rh.y, s * 0.06), V(rh.x - 0.01, rh.y - 0.06, s * 0.13), V(rh.x - 0.01, 0.075, s * 0.16)], 0.007, IRON, 4); add(new THREE.CylinderGeometry(0.055, 0.055, 0.028, 10).rotateX(Math.PI / 2).translate(rh.x - 0.01, 0.08, s * 0.18), '#2a2a2b'); add(new THREE.CylinderGeometry(0.026, 0.026, 0.036, 8).rotateX(Math.PI / 2).translate(rh.x - 0.01, 0.08, s * 0.18), '#b9b2a2'); }
  if (B.bottle) { const m = hLow.clone().lerp(bb, 0.55).add(V(-0.03, 0.045)); tube(m.clone().add(V(0.05, 0.08)), m.clone().add(V(-0.05, -0.08)), 0.035, '#cfd4d2', 7); }
  // ---- everything that turns with the fork
  { const ax = up(ha, 1).normalize(); steer = new THREE.Matrix4().makeTranslation(hLow.x, hLow.y, 0).multiply(new THREE.Matrix4().makeRotationAxis(ax, (B.turn ?? 1) * (0.14 + 0.22 * hs(4)))).multiply(new THREE.Matrix4().makeTranslation(-hLow.x, -hLow.y, 0)); }
  wheel(fh, R, rT, 14);
  if (B.fend || B.t === 'dutch') { arc(fh, rg, 0.013, 15 * D, 160 * D, G2, 8, 2.1); near = true; for (const s of [-1, 1]) tube(V(fh.x, fh.y, s * 0.045), V(fh.x + Math.cos(155 * D) * rg, fh.y + Math.sin(155 * D) * rg, s * 0.024), 0.003, IRON, 3); near = false; }
  const cw = V(hLow.x + 0.005, hLow.y - 0.02); box(0.03, 0.028, 0.115, cw.x, cw.y, 0, c1);
  for (const s of [-1, 1]) if (B.t === 'mtb') { tube(V(cw.x, cw.y, s * 0.058), V(cw.x + 0.06, cw.y - 0.17, s * 0.058), 0.017, c2, 6); tube(V(cw.x + 0.055, cw.y - 0.15, s * 0.058), V(fh.x, fh.y, s * 0.058), 0.022, '#2b2c2e', 6); } else path(curve([V(cw.x, cw.y, s * 0.05), V(cw.x + 0.05, cw.y - 0.16, s * 0.05), V(fh.x - 0.03, fh.y + 0.1, s * 0.05), V(fh.x, fh.y, s * 0.05)], 4), 0.0095, c1, 5);
  const stem = hTop.clone().add(up(ha, Math.max(0.02, (bh - hTop.y - 0.02) / Math.sin(ha * D)))); tube(hTop, stem, 0.0115, IRON, 6);
  const reach = B.t === 'racer' ? 0.09 : B.t === 'mtb' ? 0.07 : 0.05, bc = V(stem.x + reach, bh); tube(stem, bc, 0.0115, IRON, 6); const grip = B.t === 'child' ? (B.c2 ?? '#2a2a2a') : B.t === 'dutch' || B.t === 'vintage' ? '#3a2a20' : '#1f1f20';
  for (const s of [-1, 1]) {
    if (B.t === 'racer') { const z = s * bw, P = curve([V(bc.x, bc.y, s * 0.05), V(bc.x, bc.y, z * 0.9), V(bc.x + 0.045, bc.y, z), V(bc.x + 0.1, bc.y - 0.045, z), V(bc.x + 0.075, bc.y - 0.115, z * 1.03), V(bc.x - 0.03, bc.y - 0.135, z * 1.06)], 9); path(P, 0.0145, B.tape, 5); tube(V(bc.x + 0.095, bc.y - 0.02, z), V(bc.x + 0.125, bc.y + 0.02, z), 0.016, '#2a2624', 5); tube(V(bc.x + 0.12, bc.y + 0.005, z), V(bc.x + 0.1, bc.y - 0.11, z), 0.006, IRON, 4); }
    else { const sw = B.t === 'mtb' ? 0.02 : B.t === 'dutch' ? 0.2 : 0.13, rise = B.t === 'child' ? 0.05 : B.t === 'mtb' ? 0 : 0.015, a = V(bc.x, bc.y, s * 0.02), m = V(bc.x + 0.012, bc.y + rise, s * bw * 0.62), e = V(bc.x - sw, bc.y + rise - 0.012, s * bw); path(curve([a, m, V(bc.x - sw * 0.35, bc.y + rise, s * bw * 0.93), e], 6), 0.0105, IRON, 5); const g0 = V(bc.x - sw * 0.35, bc.y + rise, s * bw * 0.93), dg = sw < 0.05 ? V(0, 0, s) : e.clone().sub(g0).normalize(); tube(sw < 0.05 ? V(e.x, e.y, s * (bw - 0.11)) : e.clone().addScaledVector(dg, -0.1), e.clone().addScaledVector(dg, 0.012), 0.0155, grip, 6);
      if (B.t !== 'child') { near = true; tube(m.clone().lerp(g0, 0.6), e.clone().add(V(0.05, -0.03, 0)), 0.004, IRON, 3); near = false; } } }
  if (B.t === 'racer') tube(V(bc.x, bc.y, -0.06), V(bc.x, bc.y, 0.06), 0.013, IRON, 6);
  if (!['racer', 'mtb', 'child'].includes(B.t)) { add(new THREE.CylinderGeometry(0.036, 0.026, 0.06, 8).rotateZ(-Math.PI / 2).translate(hTop.x + 0.075, hTop.y - 0.02, 0), B.rust ? '#5a4030' : '#303234'); add(new THREE.CylinderGeometry(0.033, 0.033, 0.006, 8).rotateZ(-Math.PI / 2).translate(hTop.x + 0.108, hTop.y - 0.02, 0), '#d6d2c0'); ball(0.022, 0.018, 0.022, V(bc.x - 0.01, bc.y + 0.03, -0.09), IRON, 6, 4); }
  if (B.front) { const w = 0.34, d = 0.25, h = 0.23, x = bc.x + 0.05 + d / 2, y = bh - 0.17, k = B.front === 'crate' ? 1 : 0.84, cell = B.front === 'wicker' ? 'wicker' : B.front === 'wire' ? 'wire' : null, col = B.front === 'wicker' ? '#ffffff' : B.front === 'wire' ? '#c6cacc' : '#8d7049', q = (a, b, c, e) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0], 2)); g.computeVertexNormals(); add(g, col, cell); };
    const lo = [[-d / 2 * k, -w / 2 * k], [d / 2 * k, -w / 2 * k], [d / 2 * k, w / 2 * k], [-d / 2 * k, w / 2 * k]], hi = [[-d / 2, -w / 2], [d / 2, -w / 2], [d / 2, w / 2], [-d / 2, w / 2]], P = (e, yy) => [x + e[0], yy, e[1]];
    if (cell) { for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q(P(lo[j], y), P(hi[j], y + h), P(hi[i], y + h), P(lo[i], y)); } q(P(lo[0], y), P(lo[1], y), P(lo[2], y), P(lo[3], y)); for (let i = 0; i < 4; i++) tube(V(...P(hi[i], y + h)), V(...P(hi[(i + 1) % 4], y + h)), B.front === 'wicker' ? 0.011 : 0.004, B.front === 'wicker' ? '#8a6a42' : '#a4a8aa', 4); }
    else { for (let r = 0; r < 3; r++) for (const [bx, bz, bw2, bd] of [[0, w / 2, d, 0.01], [0, -w / 2, d, 0.01], [d / 2, 0, 0.01, w], [-d / 2, 0, 0.01, w]]) box(bw2, 0.055, bd, x + bx, y + 0.04 + r * 0.078, bz, ['#a08258', '#8f734c', '#977a52'][r]); box(d, 0.012, w, x, y + 0.006, 0, '#86693f'); }
    if (hs(7) < 0.7) { ball(0.09, 0.055, 0.12, V(x, y + 0.07, 0.02), '#7c6f58', 6, 4); }
    for (const s of [-1, 1]) tube(V(fh.x, fh.y, s * 0.052), V(x + 0.02, y, s * 0.1), 0.004, IRON, 3); }
  steer = null; return finish();
  function finish() { return { parts, WB: B.t === 'trott' ? 0.8 : B.t === 'scooter' ? 0.56 : G[2] }; }
}

// how it rests: rolled toward the wall (side w = +1: the wall is at +z), pitched so both tyres stand on the ground, yawed so
// the bars and the back of the machine both touch. plinth: the wall's foot stands 5 cm proud up to this height; top: the wall ends there.
// Returns the matrix in the bicycle's frame (the wall's face at z = 0, the ground at y = 0) and the gaps left.
export function lean(THREE, ride, w, { roll = 0.12, plinth = 0, plinthD = 0.05, top = 9 } = {}) {
  const pts = []; for (const p of ride.parts) { const a = p.g.attributes.position.array; for (let i = 0; i < a.length; i += 3) pts.push([a[i], a[i + 1], a[i + 2]]); }
  const M = new THREE.Matrix4(), v = new THREE.Vector3(), T = (pitch, yaw) => M.makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(roll * w)).multiply(new THREE.Matrix4().makeRotationZ(pitch));
  const low = m => { let a = 1e9, b = 1e9; for (const p of pts) { if (p[1] > 0.08) continue; v.set(...p).applyMatrix4(m); if (p[0] > 0.05) a = Math.min(a, v.y); else if (p[0] < -0.05) b = Math.min(b, v.y); } return [a, b]; };
  let pitch = 0; for (let k = 0; k < 4; k++) { const [a, b] = low(T(pitch, 0)); pitch -= Math.atan((a - b) / ride.WB); }
  const [la, lb] = low(T(pitch, 0)), y0 = Math.min(la, lb), reach = yaw => { const m = T(pitch, yaw); let f = -1e9, b = -1e9; for (const p of pts) { v.set(...p).applyMatrix4(m); const y = v.y - y0; if (y > top) continue; const z = v.z * w + (y < plinth ? plinthD : 0); if (p[0] > 0.08) f = Math.max(f, z); else if (p[0] < -0.1) b = Math.max(b, z); } return [f, b]; };
  let lo = -0.55, hi = 0.55; const gap = y => { const [f, b] = reach(y); return (f - b); }, up = gap(hi) > gap(lo);
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if ((gap(m) > 0) === up) hi = m; else lo = m; }
  const yaw = (lo + hi) / 2, [f, b] = reach(yaw), z = Math.max(f, b) + 0.002, out = T(pitch, yaw).clone(); out.premultiply(new THREE.Matrix4().makeTranslation(0, -y0, -z * w));
  return { m: out, front: z - f, back: z - b, tyres: [la - y0, lb - y0], yaw, pitch };
}
// the bicycle's frame on its wall (facade-plan.mjs spot): dir +1 rides along r with the wall on its right
export function rideMatrix(THREE, q, rest) {
  const { F, s, dir } = q, m = new THREE.Matrix4().makeBasis(new THREE.Vector3(F.r[0] * dir, 0, F.r[1] * dir), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-F.n[0] * dir, 0, -F.n[1] * dir));
  m.setPosition(F.o[0] + F.r[0] * s, q.y, F.o[1] + F.r[1] * s); return m.multiply(rest.m);
}
