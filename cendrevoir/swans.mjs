// Cendrevoir: a family of mute swans on the canal between the Pont-Neuf and the Pont des Tanneurs. The cob and the pen
// (white, orange bill with the black knob, the neck in its S), three of the summer's cygnets now nearly full size but
// still grey-brown with grey bills. They glide slowly about their stretch in a loose line, upend the neck to feed under
// water, preen; they do not flee like the ducks: come close on the wharf and the cob turns to you and raises his wings in
// the busking display while the rest drift away, then he follows them. Body, neck with head, and the two wings are one
// InstancedMesh each (adults and cygnets share them by colour), plus the wakes.
import { WATER } from './watersim.mjs';
export function makeSwans(THREE, scene, P, boats = []) {
  const Y = P.CANAL.yWater, X0 = 18, X1 = 72, ZM = P.CANAL.water - 1.0;
  const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) a.set(c(p, i), i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const merge = l => { const ps = [], cs = []; for (const g of l) { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { ps.push(p.getX(i), p.getY(i), p.getZ(i)); cs.push(c.getX(i), c.getY(i), c.getZ(i)); } }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); o.computeVertexNormals(); return o; };
  const W = [1, 1, 1];                                    // painted white; the instance colour makes the cygnets grey-brown
  // body: 0.95 m long, sitting high, a raised tail, stained a little where it meets the water (nose to -z)
  const body = paint(new THREE.IcosahedronGeometry(1, 2).scale(0.22, 0.17, 0.47).translate(0, 0.04, 0.02), (p, i) => { const y = p.getY(i), z = p.getZ(i);
    const k = y < -0.04 ? 0.82 : 1; return [k, k * 0.98, k * 0.92].map(v => v * (z > 0.35 ? 0.97 : 1)); });
  { const p = body.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i);
    if (z > 0.25) p.setY(i, y + (z - 0.25) * 0.45);                                                   // tail swept up
    if (y > 0.1 && z > -0.2) p.setY(i, p.getY(i) + 0.05 * Math.sin(Math.PI * (z + 0.2) / 0.7) * (y - 0.1) / 0.11); } }   // the folded wings' arch over the back
  const bodyG = merge([body]);
  // neck and head: an S-curved tube tapering from the chest to the head, pivot at the neck's base; the bill and knob
  const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.1, -0.05], [0, 0.24, -0.02], [0, 0.38, -0.06], [0, 0.47, -0.14], [0, 0.5, -0.2]].map(a => new THREE.Vector3(...a)));
  const tube = new THREE.TubeGeometry(curve, 14, 0.07, 7, false); { const p = tube.attributes.position, rs = 8;
    for (let i = 0; i < p.count; i++) { const ring = Math.floor(i / rs), t = ring / 14, c = curve.getPointAt(Math.min(1, t)), k = 1 - 0.45 * t + (t < 0.15 ? 0.6 * (0.15 - t) / 0.15 : 0);
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k); } }
  const neck = paint(tube, () => W);
  const head = paint(new THREE.IcosahedronGeometry(1, 1).scale(0.05, 0.056, 0.085).translate(0, 0.5, -0.235), () => W);
  const bill = paint(new THREE.ConeGeometry(0.028, 0.1, 6).rotateX(-Math.PI / 2 - 0.35).scale(1, 0.7, 1).translate(0, 0.475, -0.33), (p, i) => p.getZ(i) < -0.37 ? [0.1, 0.09, 0.08] : [0.95, 0.48, 0.16]);   // orange, black nail
  const knob = paint(new THREE.IcosahedronGeometry(0.022, 0).scale(1, 1.1, 1.2).translate(0, 0.51, -0.285), () => [0.08, 0.07, 0.07]);
  const mask = paint(new THREE.BoxGeometry(0.075, 0.03, 0.05).translate(0, 0.49, -0.265), () => [0.08, 0.07, 0.07]);   // the black skin from bill to eye
  const headG = merge([neck, head, bill, knob, mask]);
  const cygBill = merge([neck, head, paint(bill.clone(), () => [0.42, 0.4, 0.4])]);   // cygnets: a grey bill, no knob yet
  // a folded wing (half the back's cover): flattened and curved, its pivot at the shoulder; raised in the busking display
  const wing = paint(new THREE.IcosahedronGeometry(1, 2).scale(0.15, 0.06, 0.37).translate(0.09, 0.0, 0.07), (p, i) => p.getX(i) > 0.22 ? [0.92, 0.92, 0.9] : W);
  const wingG = merge([wing]);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // the family: cob leads, pen behind, cygnets in a loose line
  let seed = 71; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const who = ['cob', 'pen', 'cyg', 'cyg', 'cyg'], list = who.map((k, j) => ({ k, j, x: 44 + j * 1.6, z: (rnd() - 0.5) * 3, yaw: Math.PI / 2, sp: 0, t: rnd() * 9, ph: rnd() * 6, wait: 0, feed: 0, preen: 0, busk: 0, tgt: null,
    size: k === 'cob' ? 1.06 : k === 'pen' ? 0.96 : 0.86 + rnd() * 0.06, col: k === 'cyg' ? [0.41 + rnd() * 0.04, 0.39 + rnd() * 0.03, 0.385] : [0.96, 0.96, 0.93] }));
  const mk = (g, n) => { const o = new THREE.InstancedMesh(g, mat, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.castShadow = true; scene.add(o); return o; };
  const B = mk(bodyG, 5), H = mk(headG, 2), HC = mk(cygBill, 3), WL = mk(wingG, 5), WR = mk(wingG, 5), c = new THREE.Color();
  list.forEach((d, i) => { c.setRGB(...d.col); B.setColorAt(i, c); WL.setColorAt(i, c); WR.setColorAt(i, c); if (d.k === 'cyg') HC.setColorAt(i - 2, c.setRGB(d.col[0] * 1.05, d.col[1] * 1.05, d.col[2])); else H.setColorAt(i, c); });
  // the brood through the year (season.mjs cygnets): grey down in May, full grown by October, whitening over the winter, gone by spring
  const base = list.map(d => d.size), cB = new THREE.Color();
  function season(C) {
    list.forEach((d, i) => { if (d.k !== 'cyg') return; d.gone = i - 2 >= C.n; d.size = base[i] * C.k; const w = C.white, down = C.age < 40 ? 1 - C.age / 40 : 0, v = [0, 1, 2].map(j => (d.col[j] + (0.96 - d.col[j]) * w) * (1 + 0.45 * down));
      cB.setRGB(...v); B.setColorAt(i, cB); WL.setColorAt(i, cB); WR.setColorAt(i, cB); HC.setColorAt(i - 2, cB.setRGB(v[0] * 1.05, v[1] * 1.05, v[2])); });
    for (const m of [B, WL, WR, HC]) m.instanceColor.needsUpdate = true;
  }
  // wakes: a soft V behind each, longer with speed (same look as the ducks')
  const wt = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), im = cx.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const u = (x - 32) / 32, v = y / 63, arm = Math.abs(Math.abs(u) - v * 0.55), a = Math.max(0, 1 - arm * 12) * (1 - v) * Math.min(1, v * 6); im.data.set([235, 240, 242, Math.min(255, a * 190)], (y * 64 + x) * 4); }
    cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const WK = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ map: wt, transparent: true, depthWrite: false, opacity: 0.5 }), 5);
  WK.instanceMatrix.setUsage(THREE.DynamicDrawUsage); WK.frustumCulled = false; WK.renderOrder = 3; scene.add(WK);
  const M4 = new THREE.Matrix4(), Mt = new THREE.Matrix4(), Mh = new THREE.Matrix4(), Mw = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), MX = new THREE.Matrix4().makeScale(-1, 1, 1);
  const cx = x => Math.max(X0, Math.min(X1, x)), cz = z => Math.max(-ZM, Math.min(ZM, z));
  function update(dt, pos) {
    const cob = list[0];
    for (const d of list) {
      d.t += dt; if (d.wait > 0) d.wait -= dt; if (d.feed > 0) d.feed -= dt; if (d.preen > 0) d.preen -= dt;
      const dx = d.x - pos.x, dz = d.z - pos.z, dh = Math.hypot(dx, dz), near = Math.hypot(dh, (pos.y - Y) * 0.8);
      if (d.k === 'cob' && near < 3.6 && pos.y < Y + 2.2) { d.busk = Math.min(1, d.busk + dt * 1.5); d.feed = d.preen = 0; d.tgt = [cx(pos.x + dx / dh * 1.8), cz(pos.z + dz / dh * 1.8)]; }   // turns to face you, wings up
      else { d.busk = Math.max(0, d.busk - dt * 0.6);
        if (d.k !== 'cob' && near < 5) { d.tgt = [cx(d.x + dx / dh * 4), cz(d.z + dz / dh * 3)]; d.feed = d.preen = d.wait = 0; }   // the rest drift off
        else if (!d.tgt || Math.hypot(d.tgt[0] - d.x, d.tgt[1] - d.z) < 0.5) {
          if (d.tgt && rnd() < 0.7) { d.wait = 3 + rnd() * 9; if (rnd() < 0.55) d.feed = 3 + rnd() * 6; else if (rnd() < 0.5) d.preen = 3 + rnd() * 4; }
          const lead = d.j === 0 ? null : list[d.j - 1];                // each follows the one ahead, the cob roams the stretch
          d.tgt = lead ? [cx(lead.x + Math.sin(lead.yaw) * 1.4 + (rnd() - 0.5) * 1.2), cz(lead.z + Math.cos(lead.yaw) * 1.4 + (rnd() - 0.5) * 1.4)] : [cx(X0 + 4 + rnd() * (X1 - X0 - 8)), cz((rnd() - 0.5) * 6)];
        } }
      const want = d.busk > 0.2 ? 0.12 : (d.wait > 0 || d.feed > 0 || d.preen > 0) ? 0 : (d.k !== 'cob' && near < 5 ? 0.5 : 0.24);
      const ty = Math.atan2(-(d.tgt[0] - d.x), -(d.tgt[1] - d.z)), da = ((ty - d.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      d.yaw += Math.max(-1, Math.min(1, da)) * dt * (want > 0 || d.busk > 0 ? 1.1 : 0.3);
      d.sp += (want * Math.max(0, Math.cos(da)) - d.sp) * Math.min(1, dt * 0.9);
      d.x = cx(d.x - Math.sin(d.yaw) * d.sp * dt); d.z = cz(d.z - Math.cos(d.yaw) * d.sp * dt);
      for (const o of list) if (o !== d) { const ex = d.x - o.x, ez = d.z - o.z, e = Math.hypot(ex, ez); if (e < 0.9 && e > 1e-3) { d.x += ex / e * (0.9 - e) * 0.5; d.z += ez / e * (0.9 - e) * 0.5; } }
      for (const b of boats) {                                              // keep clear of the hulls
        const co = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = (d.x - b.x) * co - (d.z - b.z) * sn, lz = (d.x - b.x) * sn + (d.z - b.z) * co, hx = b.len / 2 + 0.6, hz = b.beam / 2 + 0.5;
        if (Math.abs(lx) < hx && Math.abs(lz) < hz) { const nz = (lz >= 0 ? 1 : -1) * hz, wz = b.z - lx * sn + nz * co; if (Math.abs(wz) <= ZM) { d.x = b.x + lx * co + nz * sn; d.z = wz; } else d.x = cx(b.x + Math.sign(lx || 1) * (hx + 0.1) * co); } }
      // pose: body on the water, gently bobbing; the neck dips to feed (head under), turns to preen, draws back in the display
      const i = d.j, bob = Math.sin(d.t * 1.4 + d.ph) * 0.01, fd = d.feed > 0 ? Math.min(1, Math.min(d.feed, 2) * 1.2) : 0, pr = d.preen > 0 ? Math.sin(d.t * 2.2) : 0;
      Q.setFromEuler(E.set(fd * 0.22 + Math.sin(d.t * 0.9 + d.ph) * 0.02, d.yaw, Math.sin(d.t * 0.7 + d.ph) * 0.025, 'YXZ'));
      V.set(d.x, Y + bob + WATER.h(d.x, d.z), d.z); S.setScalar(d.gone || list.away ? 0 : d.size); M4.compose(V, Q, S); B.setMatrixAt(i, M4);
      Mh.makeRotationFromEuler(E.set(-fd * 2.15 + d.busk * 0.45 + (d.preen > 0 ? 0.35 : 0), pr * 2.2 + Math.sin(d.t * 0.5 + d.ph) * 0.25 * (1 - fd), 0, 'YXZ')); Mh.setPosition(0, 0.06, -0.33);
      if (d.k === 'cyg') HC.setMatrixAt(i - 2, Mt.copy(M4).multiply(Mh)); else H.setMatrixAt(i, Mt.copy(M4).multiply(Mh));
      const up = d.busk * 0.85;                                             // busking: both wings lifted and arched off the back (folded, they lie inside the back's arch)
      for (const [m, sd] of [[WR, 1], [WL, -1]]) { Mw.makeRotationFromEuler(E.set(-up * 0.35, 0, 0.18 + up * 0.95)); if (sd < 0) Mw.premultiply(MX); Mw.setPosition(sd * 0.01, 0.06 + up * 0.1, 0.0);
        if (up < 0.02) Mw.scale(S.set(0.01, 0.01, 0.01)); m.setMatrixAt(i, Mt.copy(M4).multiply(Mw)); }
      const w = Math.min(1, d.sp / 0.45); Q.setFromAxisAngle(V.set(0, 1, 0), d.yaw); V.set(d.x, Y + 0.012 + WATER.h(d.x, d.z), d.z); WK.setMatrixAt(i, M4.compose(V, Q, S.set(0.6 + w * 1.6, 1, 0.5 + w * 3.2 * (1 - 0.4 * WATER.k(d.x))).multiplyScalar(w > 0.05 && !d.gone && !list.away ? Math.min(1, d.size * 1.1) : 0)));
    }
    for (const m of [B, H, HC, WL, WR, WK]) m.instanceMatrix.needsUpdate = true;
    void cob;
  }
  update(0, new THREE.Vector3(0, 50, 0));
  return { update, season, list };
}
