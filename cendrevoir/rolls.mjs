// Cendrevoir: conkers, husks, acorns and the planes' seed balls under your feet: a foot that strikes one sends it off, rolling and
// hopping over the setts, off the kerbs and walls, faster down a slope, until it has run out; one that goes over the edge of the
// wharf sinks. It stays where it stops. Same instances as treefall.mjs
// laid out: only the ones on the move are touched.
//   ground(x, y, z): what lies under a point; wall(x, z, m, N): how deep inside a house wall, its face in N (leaves.mjs)
import { WATER } from './watersim.mjs';
export function makeRolls(THREE, { FALL, ground, wall, level = null }) {
  const KINDS = [['conker', 0.0125, 1], ['husk', 0.015, 0.45], ['acorn', 0.008, 0.6], ['seed', 0.012, 0.8]], L = [], CAP = 14, N = { x: 0, z: 0 };   // name, height of its middle, how willingly it rolls
  for (const [k, r, ro] of KINDS) { const im = FALL.meshOf[k]; if (!im) continue; const a = im.instanceMatrix.array, p = new Float32Array(im.instanceMatrix.count * 3); for (let i = 0; i < p.length / 3; i++) for (let c = 0; c < 3; c++) p[i * 3 + c] = a[i * 16 + 12 + c]; L.push({ im, r, ro, p }); }
  const live = Array.from({ length: CAP }, () => ({ on: false, m: null, i: 0, s: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, wet: 0, q: new THREE.Quaternion() })), m4 = new THREE.Matrix4(), V = new THREE.Vector3(), S = new THREE.Vector3(), O = new THREE.Vector3(), dq = new THREE.Quaternion(), pp = { x: 0, z: 0, ok: false }, st = { live: 0, kicks: 0 };
  function write(b) { O.set(0, b.m.r * b.s, 0).applyQuaternion(b.q); V.set(b.x - O.x, b.y - O.y, b.z - O.z); S.setScalar(b.s); m4.compose(V, b.q, S); m4.toArray(b.m.im.instanceMatrix.array, b.i * 16); b.m.im.instanceMatrix.needsUpdate = true; const p = b.m.p, k = b.i * 3; p[k] = V.x; p[k + 1] = V.y; p[k + 2] = V.z; }
  function strike(m, i, vx, vz, s) {
    let b = null; for (const e of live) { if (e.on && e.m === m && e.i === i) return; if (!e.on) b ??= e; } if (!b) return;
    m4.fromArray(m.im.instanceMatrix.array, i * 16).decompose(V, b.q, S); b.on = true; b.m = m; b.i = i; b.s = S.x; O.set(0, m.r * S.x, 0).applyQuaternion(b.q); b.x = V.x + O.x; b.y = V.y + O.y; b.z = V.z + O.z; b.t = b.wet = 0; const a = (Math.random() - 0.5) * 0.9, c = Math.cos(a), n = Math.sin(a), k = (0.55 + 0.6 * Math.random()) * (0.6 + 0.4 * m.ro);
    b.vx = (vx * c - vz * n) * k; b.vz = (vx * n + vz * c) * k; b.vy = Math.min(1.4, s * 0.25 * Math.random()); st.kicks++;
  }
  function update(dt, pos) {
    dt = Math.min(dt, 0.05); const mx = pos.x - pp.x, mz = pos.z - pp.z, l = Math.hypot(mx, mz); pp.x = pos.x; pp.z = pos.z; const s = pp.ok && l < 1 && dt > 0 ? l / dt : 0; pp.ok = true;
    if (s > 0.6) { const vx = mx / dt, vz = mz / dt, f = Math.min(1, 5 / s), fx = pos.x + vx / s * 0.15, fz = pos.z + vz / s * 0.15; for (const m of L) { const p = m.p, c = m.im.visible ? m.im.count : 0; for (let i = 0; i < c; i++) { const ex = p[i * 3] - fx, ez = p[i * 3 + 2] - fz; if (ex * ex + ez * ez < 0.034 && Math.abs(p[i * 3 + 1] - pos.y) < 0.2) strike(m, i, vx * f, vz * f, s * f); } } }
    st.live = 0;
    for (const b of live) { if (!b.on) continue; st.live++; b.t += dt; const r = b.m.r * b.s, x0 = b.x, z0 = b.z;
      if (b.wet) { b.wet += dt; b.y -= 0.16 * dt; const k = Math.exp(-3 * dt); b.x += (b.vx *= k) * dt; b.z += (b.vz *= k) * dt; if (b.wet > 5) { b.on = false; b.s = 1e-4; b.y -= 5; } write(b); continue; }
      if (level && Math.abs(b.z) < 8.6 && b.y < level(b.x) + r && b.x > -119 && b.x < 119) { b.wet = 1e-3; WATER.drop(b.x, b.z, 0.09, 0.02); write(b); continue; } b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const w = wall(b.x, b.z, r, N); if (w > 0) { b.x += N.x * w; b.z += N.z * w; const a = b.vx * N.x + b.vz * N.z; if (a < 0) { b.vx -= 1.4 * a * N.x; b.vz -= 1.4 * a * N.z; } }
      let g = ground(b.x, b.y + 0.05, b.z); if (g > b.y + 0.02) { const gx = ground(b.x, b.y + 0.05, z0) > b.y + 0.02, gz = ground(x0, b.y + 0.05, b.z) > b.y + 0.02; if (gx || !gz) { b.x = x0; b.vx *= -0.35; } if (gz || !gx) { b.z = z0; b.vz *= -0.35; } g = ground(x0, b.y + 0.05, z0); if (g > b.y + 0.1) g = b.y - r; }          // a kerb, a step, a trunk's grate
      if (b.y < g + r) { b.y = g + r; b.vy = b.vy < -0.35 ? -b.vy * 0.38 : 0; const e = 0.12, sx = ground(b.x + e, b.y + 0.05, b.z) - ground(b.x - e, b.y + 0.05, b.z), sz = ground(b.x, b.y + 0.05, b.z + e) - ground(b.x, b.y + 0.05, b.z - e); if (Math.abs(sx) < 0.11) b.vx -= 7 * sx / (2 * e) * dt; if (Math.abs(sz) < 0.11) b.vz -= 7 * sz / (2 * e) * dt;      // a slope (a step's edge is no slope)
        const v = Math.hypot(b.vx, b.vz), d = Math.min(1, (0.9 + 1.4 * (1 - b.m.ro)) * dt / Math.max(v, 1e-4)), j = (Math.random() - 0.5) * 2.2 * dt * v, ux = b.vx, uz = b.vz; b.vx = ux * (1 - d) - uz * j; b.vz = uz * (1 - d) + ux * j; if (v > 0.8 && b.vy === 0 && Math.random() < dt * 9) b.vy = v * 0.12 * Math.random();      // the joints between the setts
        if (v < 0.04 && b.vy === 0) b.on = false; }
      const v = Math.hypot(b.vx, b.vz); if (v > 1e-3) { V.set(b.vz / v, 0, -b.vx / v); dq.setFromAxisAngle(V, v * dt / r); b.q.premultiply(dq).normalize(); } if (b.t > 12) b.on = false; write(b); }
  }
  return { update, st, L, live };
}
