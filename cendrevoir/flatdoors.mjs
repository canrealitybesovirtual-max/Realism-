// Cendrevoir: the front doors of the flats (step 24). In a house of several households every flat has its own door: on the
// ground floor off the entrance hall, upstairs across the landing. Real leaves with a brass name plate, a spy hole, a
// letter flap and a lever; they open into the flat (E / USE / the trigger, or walk into them) and fall shut behind you.
// flatDoors(P, T) is the pure list (also for the tests); only the doors near you are drawn: three instanced draws.
import { lampAt } from './homelight.mjs';
const PAINTS = ['#806a56', '#6e5c4c', '#6c7464', '#7a5c52', '#667078', '#94826a', '#8a8676'];
const hash = s => { let h = 5381; for (const c of s) h = Math.imul(h, 33) ^ c.charCodeAt(0); return h >>> 0; };
// p = the middle of the opening on the floor, a = unit vector along the leaf (hinge to latch), inn = into the flat
export function flatDoors(P, T) {
  const out = [], put = (F, s, d, y, along, sg, w, h, name, plot, x) => { const at = (u, v) => [F.o[0] + F.r[0] * u - F.n[0] * v, F.o[1] + F.r[1] * u - F.n[1] * v], p = at(s, d), k = hash(plot + name) % 997;
    out.push({ p: [p[0], y, p[1]], a: [-F.n[0] * along, -F.n[1] * along], inn: [F.r[0] * sg, F.r[1] * sg], w, h, name, plot, col: PAINTS[hash(plot) % PAINTS.length], k, ...x }); };
  for (const J of P.INTERIORS) { if (!J.isHall || !J.several) continue; const I = T.interiors.find(q => q.id === J.id); if (!I) continue; const [ox, oz, nx, nz] = I.front, F = { o: [ox, oz], n: [nx, nz], r: [-nz, nx] };
    J.doors.filter(q => q.flat).forEach((q, i) => { const f = P.INTERIORS.find(z => z.id === q.flat); put(F, J.parts[i].s, q.d, I.floor, 1, q.wall === 'right' ? 1 : -1, q.w, q.h, f.name, J.plot, { id: f.id, f: 0, I }); }); }
  for (const H of T.uppers.values()) if (H.several) for (const FL of H.floors) if (FL.flat) put(H.F, H.side * FL.flat.px, FL.flat.d, FL.y, 1, -H.side, FL.flat.w, FL.flat.h, FL.flat.name, H.plot, { id: H.plot + '/' + FL.f, f: FL.f, H });
  return out;
}
const N = 20, NEAR = 15;
export function makeFlatDoors(THREE, o) {
  const { scene, camera, P, T, PL, RAPIER, world, renderer, SHOPLIT, ICULL, merge, say, DAY, UP } = o, list = flatDoors(P, T), up = new THREE.Vector3(0, 1, 0);
  // ---- one leaf 1 x 1 x 1: scaled to its opening (all are 0.88-0.90 by 2.04-2.06 m), z = the hall's side
  const W = 0.886, Hh = 2.042, col = (g, k) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.normal, c = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { const s = (0.78 + 0.16 * Math.abs(n.getZ(i)) + 0.12 * n.getY(i)) * k; c.set([s, s, s], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const B = (w, h, d, x, y, z, k = 1) => col(new THREE.BoxGeometry(w, h, d).translate(x, y, z), k), cyl = (r, l, x, y, z, k = 1, r2 = r) => col(new THREE.CylinderGeometry(r2, r, l, 12).rotateX(Math.PI / 2).translate(x, y, z), k), wood = [B(W, Hh, 0.032, W / 2, Hh / 2, 0, 0.78)], brass = [];
  for (const [x, w] of [[0.055, 0.11], [W - 0.055, 0.11], [W / 2, 0.09]]) wood.push(B(w, Hh, 0.042, x, Hh / 2, 0)); for (const [y, h] of [[0.1, 0.2], [0.93, 0.17], [Hh - 0.065, 0.13]]) wood.push(B(W - 0.2, h, 0.0405, W / 2, y, 0, 0.97));
  for (const [a, b] of [[0.2, 0.845], [1.015, Hh - 0.13]]) for (const [u, v] of [[0.11, W / 2 - 0.045], [W / 2 + 0.045, W - 0.11]]) { wood.push(B(v - u - 0.09, b - a - 0.09, 0.0385, (u + v) / 2, (a + b) / 2, 0, 1.03)); for (const y of [a + 0.008, b - 0.008]) wood.push(B(v - u, 0.016, 0.039, (u + v) / 2, y, 0, 0.72)); for (const x of [u + 0.008, v - 0.008]) wood.push(B(0.016, b - a, 0.0388, x, (a + b) / 2, 0, 0.72)); }
  for (const z of [1, -1]) { brass.push(B(0.036, 0.2, 0.005, W - 0.056, 1.0, z * 0.0235), B(0.11, 0.015, 0.015, W - 0.1, 1.04, z * 0.056, 1.1), B(0.015, 0.015, 0.034, W - 0.055, 1.04, z * 0.04), B(0.007, 0.016, 0.0056, W - 0.056, 0.95, z * 0.0236, 0.12), cyl(0.012, 0.006, W / 2, 1.5, z * 0.024), cyl(0.006, 0.0066, W / 2, 1.5, z * 0.024, 0.1)); }
  brass.push(B(0.25, 0.055, 0.006, W / 2, 0.93, 0.0235), B(0.2, 0.026, 0.004, W / 2, 0.927, 0.028, 0.86), B(0.21, 0.04, 0.004, W / 2, 0.93, -0.023, 0.9)); for (const y of [0.24, 1.0, 1.8]) brass.push(col(new THREE.CylinderGeometry(0.009, 0.009, 0.1, 8).translate(-0.004, y, -0.02), 0.8));
  // ---- the plates: one engraved brass strip a name
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const g = cv.getContext('2d'), CW = 128, CH = 32, per = 8; if (list.length > per * 32) console.warn('flat doors: more names than plates', list.length);
  list.forEach((D, i) => { const x = i % per * CW, y = Math.floor(i / per) * CH, t = D.id === 'home' ? 'CHEZ VOUS' : D.name.replace(/^Chez les /, '').toUpperCase(); g.fillStyle = '#c2a052'; g.fillRect(x, y, CW, CH); g.fillStyle = 'rgba(255,240,190,0.35)'; g.fillRect(x, y, CW, 2); g.fillStyle = 'rgba(60,40,10,0.35)'; g.fillRect(x, y + CH - 2, CW, 2);
    for (const u of [6, CW - 6]) { g.fillStyle = '#7a5e24'; g.beginPath(); g.arc(x + u, y + 16, 2.2, 0, 7); g.fill(); } g.fillStyle = '#2a1e0c'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 19; do g.font = `600 ${s--}px Georgia, serif`; while (g.measureText(t).width > CW - 24 && s > 9); g.fillText(t, x + CW / 2, y + 17); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const PM = new THREE.MeshBasicMaterial({ map: tex }); PM.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vec2(aCell.x, 31.0 - aCell.y) + clamp(uv, 0.02, 0.98)) / vec2(${per}.0, 32.0);`); }; PM.customProgramCacheKey = () => 'flatplate1';
  const plate = new THREE.PlaneGeometry(0.17, 0.0425).translate(W / 2, 1.38, 0.0222), cell = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); plate.setAttribute('aCell', cell);
  const mk = (geo, mat, name) => { const m = new THREE.InstancedMesh(geo, mat, N); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); m.frustumCulled = false; m.visible = false; m.count = 0; m.name = name; m.userData.steady = true; scene.add(m); return m; };
  const MW = mk(merge(wood), new THREE.MeshBasicMaterial({ vertexColors: true }), 'flat doors'), MB = mk(merge(brass), new THREE.MeshBasicMaterial({ vertexColors: true }), 'flat doors brass'), MP = mk(plate, PM, 'flat doors plates');
  // ---- each door: where it hangs, its still collider while shut
  const X = new THREE.Vector3(), Y = up, Z = new THREE.Vector3(), M4 = new THREE.Matrix4(), c = new THREE.Color(), BR = new THREE.Color('#b8943e'), light = new THREE.Color();
  for (const D of list) { D.paint = new THREE.Color(D.col); D.ang = 0; D.want = 0; D.away = 0; D.v = 0;
    // z of the leaf looks to the hall, so x (hinge to latch) = up x z: the hinge is always on the same hand seen from the hall
    Z.set(-D.inn[0], 0, -D.inn[1]); X.crossVectors(Y, Z); D.x = [X.x, X.z]; D.z = [Z.x, Z.z]; D.h0 = [D.p[0] - X.x * D.w / 2, D.p[2] - X.z * D.w / 2]; const yaw = Math.atan2(-X.z, X.x);
    D.c = world.createCollider(RAPIER.ColliderDesc.cuboid(D.w / 2, D.h / 2, 0.025).setTranslation(D.p[0], D.p[1] + D.h / 2, D.p[2]).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })); }
  const S = { near: [], last: null, t: 0, tick: 0 }, f = new THREE.Vector3(), out = D => (PL.pos.x - D.p[0]) * D.inn[0] + (PL.pos.z - D.p[2]) * D.inn[1] < 0;
  function pick() { let b = null, bd = 1.5; camera.getWorldDirection(f); const fl = Math.hypot(f.x, f.z) || 1; for (const D of S.near) { if (Math.abs(D.p[1] - PL.pos.y) > 0.8) continue; const op = D.ang > 0.8, px = op ? D.h0[0] + D.inn[0] * 0.45 : D.p[0], pz = op ? D.h0[1] + D.inn[1] * 0.45 : D.p[2], dx = px - PL.pos.x, dz = pz - PL.pos.z, d = Math.hypot(dx, dz); if (d < bd && (renderer.xr.isPresenting || (dx * f.x + dz * f.z) / (d || 1) / fl > (op ? 0.8 : 0.6))) { bd = d; b = D; } } return b; }
  function use() { const D = pick(); if (!D) return false; D.want = D.want ? 0 : 1; D.away = 0; S.last = null; return true; }
  function prompt() { const D = PL.sit ? null : pick(), k = D && !D.want ? D.id + out(D) : null; if (k !== S.last) { S.last = k; if (k) say((out(D) ? D.name : 'The way out') + ' (E: open the door)'); } return !!k; }
  // the light on it: the hall's own, by day through its windows, in the evening from its lamp
  function lit(D) { const n = DAY.night(); if (!D.H) { const e = (D.sl ??= SHOPLIT.find(l => 'in:' + l.id === D.I.chunk)), here = Math.hypot(D.p[0] - PL.pos.x, D.p[2] - PL.pos.z) < 9 && Math.abs(PL.pos.y - D.p[1]) < 2, k = here ? 0.62 : lampAt(D.id.replace(/-b$/, ''), n, DAY.D.min), v = e ? e.k : 0.62; light.copy(e?.base.color ?? c.set('#fff')).multiplyScalar(v * 0.92); light.r *= 1 + n * (0.1 + 1.9 * k - 1); light.g *= 1 + n * (0.11 + 1.67 * k - 1); light.b *= 1 + n * (0.15 + 1.21 * k - 1); return light; }
    const U = D.H.S.mesh?.material.uniforms; if (!U) return light.setRGB(0, 0, 0); const a = U.uAmb.value, d = U.uDay.value, L = U.uLamp.value[0] * 0.62, e = U.uExp.value; return light.setRGB((a.r + d.r * 0.1 + 1.06 * L) * e, (a.g + d.g * 0.1 + 0.75 * L) * e, (a.b + d.b * 0.1 + 0.43 * L) * e); }
  function update(dt, wish) {
    if (S.tick++ % 12 === 0) { S.near = list.filter(D => (D.d = Math.hypot(D.p[0] - PL.pos.x, (D.p[1] - PL.pos.y) * 2, D.p[2] - PL.pos.z)) < NEAR || D.ang > 0).sort((a, b) => a.d - b.d).slice(0, N); }
    let n = 0; for (const D of S.near) {
      const dx = D.p[0] - PL.pos.x, dz = D.p[2] - PL.pos.z, d = Math.hypot(dx, dz), same = Math.abs(D.p[1] - PL.pos.y) < 1;
      if (!D.want && D.ang === 0 && same && d < 0.72 && wish && wish.x * dx + wish.z * dz > 0.6 * d * Math.hypot(wish.x, wish.z) && Math.hypot(wish.x, wish.z) > 0.2 && Math.abs(dx * D.x[0] + dz * D.x[1]) < 0.4) { D.want = 1; D.away = 0; }      // pushed open
      if (D.want) { if (!same || d > 1.35) { if ((D.away += dt) > 1.6) D.want = 0; } else D.away = 0; }
      const t = D.want * 1.62, e = t - D.ang; if (e) { const top = Math.min(D.want ? 2.6 : D.ang < 0.2 ? 0.7 : 1.7, Math.sqrt(6 * Math.abs(e)) + 0.05), k = (D.want ? 11 : 4) * dt; D.v += Math.max(-3 * k, Math.min(k, Math.sign(e) * top - D.v)); if (Math.abs(e) < 0.004 || (e > 0) !== (e - D.v * dt > 0)) { D.ang = t; D.v = 0; } else D.ang += D.v * dt; }
      const shut = D.ang === 0 && !(same && d < 0.33); if (D.c.isEnabled() !== shut) D.c.setEnabled(shut);
      if (D.H ? !D.H.S.vis : ICULL.get(D.I.chunk)?.on === false) continue;
      const cs = Math.cos(D.ang), sn = Math.sin(D.ang), ax = D.x[0] * cs + D.inn[0] * sn, az = D.x[1] * cs + D.inn[1] * sn;      // the latch swings into the flat
      M4.makeBasis(X.set(ax * (D.w - 0.011) / W, 0, az * (D.w - 0.011) / W), Z.set(0, (D.h - 0.016) / Hh, 0), f.set(-az, 0, ax)); M4.setPosition(D.h0[0] + D.x[0] * 0.007, D.p[1] + 0.014, D.h0[1] + D.x[1] * 0.007);
      lit(D); for (const m of [MW, MB, MP]) m.setMatrixAt(n, M4); MW.setColorAt(n, c.copy(D.paint).multiply(light)); MB.setColorAt(n, c.copy(BR).multiply(light)); MP.setColorAt(n, light); const i = D.i ??= list.indexOf(D); cell.setXY(n, i % per, Math.floor(i / per)); n++; }
    for (const m of [MW, MB, MP]) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } if (n) cell.needsUpdate = true;
  }
  return { list, use, prompt, update, S };
}
