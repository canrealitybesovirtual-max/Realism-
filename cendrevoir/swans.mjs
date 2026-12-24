// Cendrevoir: a family of mute swans on the canal between the Pont-Neuf and the Pont des Tanneurs. The cob and the pen
// (white, orange bill with the black knob, the neck in its S), three of the summer's cygnets now nearly full size but
// still grey-brown with grey bills. They glide slowly about their stretch in a loose line, upend the neck to feed under
// water, preen; they do not flee like the ducks: come close on the wharf and the cob turns to you and raises his wings in
// the busking display while the rest drift away, then he follows them. Bread on the water brings
// them too. Their bodies: fauna.mjs (adults and cygnets one draw each), plus the wakes.
import { WATER } from './watersim.mjs';
import { fauna } from './fauna.mjs';
const ease = (a, b, k) => a + (b - a) * Math.min(1, k);
export function makeSwans(THREE, scene, P, boats = []) {
  const Y = P.CANAL.yWater, X0 = 18, X1 = 72, ZM = P.CANAL.water - 1.0, K = fauna(THREE, scene);
  // the family: cob leads, pen behind, cygnets in a loose line
  let seed = 71; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const who = ['cob', 'pen', 'cyg', 'cyg', 'cyg'], list = who.map((k, j) => ({ k, j, x: 44 + j * 1.6, z: (rnd() - 0.5) * 3, yaw: Math.PI / 2, sp: 0, t: rnd() * 9, ph: rnd() * 6, wait: 0, feed: 0, preen: 0, busk: 0, tgt: null, fd: 0, pr: 0, sl: 0,
    size: k === 'cob' ? 1.06 : k === 'pen' ? 0.96 : 0.86 + rnd() * 0.06, col: k === 'cyg' ? [0.24 + rnd() * 0.05, 0.205 + rnd() * 0.04, 0.18] : [0.8, 0.785, 0.74],
    q: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sc: 1, nk: [0, 0, 0, 0, 0], hy: 0, hr: 0, open: 0, lift: 0, legs: 3, air: true, shk: 0 } }));
  const A = K.add('swan', 2, { shadow: false, range: 170 }), C3 = K.add('cygnet', 3, { shadow: false, range: 170 }), W = [0.8, 0.785, 0.74], paint = (d, v, k) => d.k === 'cyg' ? C3.color(d.j - 2, v, v, 3 + d.j * 4, k) : A.color(d.j, v, v, 1, 0);
  for (const d of list) paint(d, d.col, d.k === 'cyg' ? 1 : 0);
  // the brood through the year (season.mjs cygnets): grey down in May, full grown by October, whitening over the winter, gone by spring
  const base = list.map(d => d.size);
  function season(C) { list.forEach((d, i) => { if (d.k !== 'cyg') return; d.gone = i - 2 >= C.n; d.size = base[i] * C.k; const w = C.white, down = C.age < 40 ? 1 - C.age / 40 : 0; paint(d, [0, 1, 2].map(j => (d.col[j] + (W[j] - d.col[j]) * w) * (1 + 0.6 * down)), 1 - w); }); }
  // wakes: a soft V behind each, longer with speed (same look as the ducks')
  const wt = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), im = cx.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const u = (x - 32) / 32, v = y / 63, arm = Math.abs(Math.abs(u) - v * 0.55), a = Math.max(0, 1 - arm * 12) * (1 - v) * Math.min(1, v * 6); im.data.set([235, 240, 242, Math.min(255, a * 190)], (y * 64 + x) * 4); }
    cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const WK = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ map: wt, transparent: true, depthWrite: false, opacity: 0.5 }), 5);
  WK.instanceMatrix.setUsage(THREE.DynamicDrawUsage); WK.frustumCulled = false; WK.renderOrder = 3; scene.add(WK);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  const cx = x => Math.max(X0, Math.min(X1, x)), cz = z => Math.max(-ZM, Math.min(ZM, z));
  function update(dt, pos, night = 0) {
    for (const d of list) {
      d.t += dt; d.stop = false; d.dip = 0; if (d.wait > 0) d.wait -= dt; if (d.feed > 0) d.feed -= dt; if (d.preen > 0) d.preen -= dt;
      const dx = d.x - pos.x, dz = d.z - pos.z, dh = Math.hypot(dx, dz), near = Math.hypot(dh, (pos.y - Y) * 0.8);
      if (d.k === 'cob' && near < 3.6 && pos.y < Y + 2.2) { d.busk = Math.min(1, d.busk + dt * 1.5); d.feed = d.preen = 0; d.tgt = [cx(pos.x + dx / dh * 1.8), cz(pos.z + dz / dh * 1.8)]; }   // turns to face you, wings up
      else { d.busk = Math.max(0, d.busk - dt * 0.6);
        if (d.k !== 'cob' && near < 5) { d.tgt = [cx(d.x + dx / dh * 4), cz(d.z + dz / dh * 3)]; d.feed = d.preen = d.wait = 0; }   // the rest drift off
        else if (d.bread && !d.bread.gone && d.bread.eat < 1 && near > 2) { const f = d.bread, a = Math.atan2(d.z - f.z, d.x - f.x), l = Math.hypot(d.x - f.x, d.z - f.z); d.feed = d.preen = d.wait = 0; d.tgt ??= [0, 0]; d.tgt[0] = cx(f.x + Math.cos(a) * 0.62); d.tgt[1] = cz(f.z + Math.sin(a) * 0.62); if (l < 0.85) { d.tgt[0] = f.x; d.tgt[1] = f.z; d.stop = true; d.dip = 1; f.eat += dt * 0.05; } }
        else if (!d.tgt || Math.hypot(d.tgt[0] - d.x, d.tgt[1] - d.z) < 0.5) {
          if (d.tgt && rnd() < 0.7) { d.wait = night > 0.35 ? 60 + rnd() * 120 : 3 + rnd() * 9; if (night > 0.35) ; else if (rnd() < 0.55) d.feed = 5 + rnd() * 8; else if (rnd() < 0.5) d.preen = 5 + rnd() * 6; }
          const lead = d.j === 0 ? null : list[d.j - 1];                // each follows the one ahead, the cob roams the stretch
          d.tgt = lead ? [cx(lead.x + Math.sin(lead.yaw) * 1.4 + (rnd() - 0.5) * 1.2), cz(lead.z + Math.cos(lead.yaw) * 1.4 + (rnd() - 0.5) * 1.4)] : [cx(X0 + 4 + rnd() * (X1 - X0 - 8)), cz((rnd() - 0.5) * 6)];
        } }
      if (d.bread && (d.bread.gone || d.bread.eat >= 1)) { d.bread = null; d.tgt = null; }
      const want = d.stop ? 0 : d.bread ? 0.55 : d.busk > 0.2 ? 0.12 : (d.wait > 0 || d.feed > 0 || d.preen > 0) ? 0 : (d.k !== 'cob' && near < 5 ? 0.5 : 0.24);
      const ty = Math.atan2(-(d.tgt[0] - d.x), -(d.tgt[1] - d.z)), da = ((ty - d.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      d.yaw += Math.max(-1, Math.min(1, da)) * dt * (want > 0 || d.busk > 0 ? 1.1 : 0.3);
      d.sp += (want * Math.max(0, Math.cos(da)) - d.sp) * Math.min(1, dt * 0.9);
      d.x = cx(d.x - Math.sin(d.yaw) * d.sp * dt); d.z = cz(d.z - Math.cos(d.yaw) * d.sp * dt);
      for (const o of list) if (o !== d) { const ex = d.x - o.x, ez = d.z - o.z, e = Math.hypot(ex, ez); if (e < 0.9 && e > 1e-3) { d.x += ex / e * (0.9 - e) * 0.5; d.z += ez / e * (0.9 - e) * 0.5; } }
      for (const b of boats) {                                              // keep clear of the hulls
        const co = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = (d.x - b.x) * co - (d.z - b.z) * sn, lz = (d.x - b.x) * sn + (d.z - b.z) * co, hx = b.len / 2 + 0.6, hz = b.beam / 2 + 0.5;
        if (Math.abs(lx) < hx && Math.abs(lz) < hz) { const nz = (lz >= 0 ? 1 : -1) * hz, wz = b.z - lx * sn + nz * co; if (Math.abs(wz) <= ZM) { d.x = b.x + lx * co + nz * sn; d.z = wz; } else d.x = cx(b.x + Math.sign(lx || 1) * (hx + 0.1) * co); } }
      // pose: on the water, gently bobbing; the neck goes down to feed (head under), back to preen or to sleep, draws back in the display with the wings arched
      const q = d.q, k = dt * 2.2; d.fd = ease(d.fd, d.feed > 0 ? 1 : 0, dt * 1.6); d.pr = ease(d.pr, d.preen > 0 ? 1 : 0, dt * 1.8); d.sl = ease(d.sl, night > 0.35 && d.wait > 0 ? 1 : 0, dt * 0.8); d.dp = ease(d.dp ?? 0, d.dip * (0.6 + 0.4 * Math.sin(d.t * 5 + d.ph)), dt * 4);
      const f = d.fd, r = Math.max(d.pr, d.sl), b2 = d.busk, dp = d.dp, n = q.nk, sv = Math.sin(d.t * 0.45 + d.ph) * 0.05, st = Math.min(1, d.sp * 2) * 0.04 * Math.sin(d.t * 2.6);
      n[0] = ease(n[0], 1.3 * f - 0.3 * r - 0.35 * b2 + 1.05 * dp + sv + st, k * 2); n[1] = ease(n[1], 0.75 * f - 0.45 * r - 0.5 * b2 + 0.55 * dp, k * 2); n[2] = ease(n[2], 0.35 * f - 0.15 * r + 0.25 * b2 + 0.1 * dp, k * 2); n[3] = ease(n[3], 0.55 * r + 0.7 * b2 - 0.1 * dp, k * 2); n[4] = ease(n[4], 0.2 * f + 0.5 * r + 0.3 * b2 - 0.5 * dp - sv - st + (d.preen > 0 ? 0.1 * Math.sin(d.t * 9) : 0), k * 2);
      q.hy = ease(q.hy, Math.sin(d.t * 0.5 + d.ph) * 0.35 * (1 - f) * (1 - r) * (1 - dp) + r * (d.j % 2 ? 2.6 : -2.6), k); q.lift = b2 * 0.95; q.x = d.x; q.z = d.z; q.y = Y + Math.sin(d.t * 1.4 + d.ph) * 0.008 + WATER.h(d.x, d.z); q.yaw = d.yaw + Math.PI; q.pitch = f * 0.1 + Math.sin(d.t * 0.9 + d.ph) * 0.012; q.roll = Math.sin(d.t * 0.7 + d.ph) * 0.018; q.sc = d.size;
      const cyg = d.k === 'cyg', i = d.j; if (d.gone || list.away) { if (cyg) C3.hide(i - 2); else A.hide(i); } else if (cyg) C3.bird(i - 2, q, dt); else A.bird(i, q, dt);
      const w = Math.min(1, d.sp / 0.45); Q.setFromAxisAngle(V.set(0, 1, 0), d.yaw); V.set(d.x, Y + 0.012 + WATER.h(d.x, d.z), d.z); WK.setMatrixAt(i, M4.compose(V, Q, S.set(0.6 + w * 1.6, 1, 0.5 + w * 3.2 * (1 - 0.4 * WATER.k(d.x))).multiplyScalar(w > 0.05 && !d.gone && !list.away ? Math.min(1, d.size * 1.1) : 0)));
    }
    WK.instanceMatrix.needsUpdate = true; A.end(pos.x, pos.z); C3.end(pos.x, pos.z);
  }
  update(0, new THREE.Vector3(0, 50, 0));
  return { update, season, list };
}
