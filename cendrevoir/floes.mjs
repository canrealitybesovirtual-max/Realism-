// Cendrevoir: ice floes. When a thaw cracks the canal's ice (coldmodel.mjs fl), plates of it drift down on the current to
// the lock gates, turn slowly, nudge one another, rub along the walls and round the moored hulls, and give way to your
// rowboat. They shrink as they melt, and are gone with the frost in the water.
const TAU = 6.283, cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function floeK(c) { return (c.fl ?? 0) * sm(0.15, 1.6, c.fd) * (1 - sm(7, 11, c.fd)); }        // how much drifts: none while the sheet still holds from wall to wall
export function makeFloes(THREE, scene, o) {
  const { P, WATER, LOCK, BOATS, lite } = o, C = P.CANAL, N = lite ? 40 : 100, KIND = 5, X0 = -104, X1 = C.lock.x0 - 1.2; let sd = 5077; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat.defines = { SN_OFF: 1 };
  const shape = () => { const n = 7 + Math.floor(r() * 4), p = [], c = [], a0 = r() * TAU, R = Array.from({ length: n }, (_, i) => { const a = a0 + (i + (r() - 0.5) * 0.7) / n * TAU, q = 0.72 + 0.3 * r(); return [Math.cos(a) * q, Math.sin(a) * q * 0.8]; });
    const ice = [0.2, 0.245, 0.25], rim = [0.36, 0.41, 0.42], snow = [0.68, 0.71, 0.74], wet = [0.12, 0.155, 0.155], v = (x, y, z, k) => { p.push(x, y, z); c.push(...k); };
    for (let i = 0; i < n; i++) { const a = R[i], b = R[(i + 1) % n], ia = [a[0] * 0.76, a[1] * 0.76], ib = [b[0] * 0.76, b[1] * 0.76], d = 0.9 + 0.16 * r(), sn = snow.map(e => e * d);
      v(0, 0.03, 0, sn); v(ib[0], 0.027, ib[1], sn); v(ia[0], 0.027, ia[1], sn);                                                // old snow on it, a bare glassy rim, the wet edge going down
      v(ia[0], 0.027, ia[1], rim); v(ib[0], 0.027, ib[1], rim); v(b[0], 0.016, b[1], ice); v(ia[0], 0.027, ia[1], rim); v(b[0], 0.016, b[1], ice); v(a[0], 0.016, a[1], ice);
      v(a[0], 0.016, a[1], ice); v(b[0], 0.016, b[1], ice); v(b[0] * 0.97, -0.05, b[1] * 0.97, wet); v(a[0], 0.016, a[1], ice); v(b[0] * 0.97, -0.05, b[1] * 0.97, wet); v(a[0] * 0.97, -0.05, a[1] * 0.97, wet); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g; };
  const per = Math.ceil(N / KIND), ims = Array.from({ length: KIND }, () => { const im = new THREE.InstancedMesh(shape(), mat, per); im.frustumCulled = false; im.matrixAutoUpdate = false; im.receiveShadow = true; im.count = 0; im.visible = false; im.name = 'floes'; scene.add(im); return im; });
  const F = Array.from({ length: N }, (_, i) => ({ x: X0 + (X1 - X0) * r(), z: (r() * 2 - 1) * 4.2, vx: 0, vz: 0, a: r() * TAU, w: (r() - 0.5) * 0.06, r: 0.26 + 1.05 * Math.pow(r(), 1.6), h: (i + 0.5) / N, k: i % KIND, s: 0, dip: 0 }));
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), V = new THREE.Vector3(), prev = new Map(), st = { on: 0, F, ims };
  const edge = x => C.water - 0.05;
  function update(dt, pos, cold) {
    const K = floeK(cold), near = Math.abs(pos.z) < 60 && Math.abs(pos.x) < 150; st.on = K; if (K < 0.02 || !near) { if (ims[0].visible) for (const m of ims) m.visible = false; return; }
    dt = Math.min(dt, 0.05); const melt = 0.55 + 0.45 * sm(0.3, 4, cold.fd), nk = ims.map(() => 0);
    for (const f of F) { const want = f.h < K ? f.r * melt : 0; f.s += (want - f.s) * Math.min(1, dt * 0.4 + (st.fresh ? 1 : 0)); if (f.s < 0.05) continue;
      const u = WATER.flow(f.x, f.z) * (0.75 + 0.5 * f.h); f.vx += (u - f.vx) * 0.5 * dt; f.vz += (0.012 * Math.sin(f.h * 90 + f.x * 0.2) - f.vz) * 0.5 * dt; f.x += f.vx * dt; f.z += f.vz * dt; f.a += f.w * dt; f.w *= 1 - 0.05 * dt;
      const zm = edge(f.x) - f.s * 0.85; if (Math.abs(f.z) > zm) { f.z = Math.sign(f.z) * zm; f.vz *= -0.2; f.w += Math.sign(f.z) * f.vx * 0.2 * dt; }
      if (f.x > X1 - f.s) { f.x = X1 - f.s; f.vx = Math.min(0, f.vx); if (Math.abs(pos.x - f.x) > 80 && f.h > 0.5) { f.x = X0 + 4 * r(); f.z = (r() * 2 - 1) * 4; } } if (f.x < X0) { f.x = X0; f.vx = Math.abs(f.vx); } }
    for (let i = 0; i < N; i++) { const a = F[i]; if (a.s < 0.05) continue; for (let j = i + 1; j < N; j++) { const b = F[j]; if (b.s < 0.05) continue; const dx = b.x - a.x, R = (a.s + b.s) * 0.86; if (dx > R || dx < -R) continue; const dz = b.z - a.z, d2 = dx * dx + dz * dz; if (d2 >= R * R || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, ma = a.s * a.s, mb = b.s * b.s, q = (R - d) / (ma + mb), rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; a.x -= nx * q * mb; a.z -= nz * q * mb; b.x += nx * q * ma; b.z += nz * q * ma;
      if (rv < 0) { const J = -1.1 * rv / (1 / ma + 1 / mb); a.vx -= nx * J / ma; a.vz -= nz * J / ma; b.vx += nx * J / mb; b.vz += nz * J / mb; const t = ((b.vx - a.vx) * -nz + (b.vz - a.vz) * nx) * 0.2; a.w += t; b.w += t; } } }
    for (const b of BOATS.list) { if (!b.g.visible) continue; let p = prev.get(b); if (!p) prev.set(b, p = [b.x, b.z]); const bx = (b.x - p[0]) / Math.max(dt, 1e-3), bz = (b.z - p[1]) / Math.max(dt, 1e-3); p[0] = b.x; p[1] = b.z; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hl = b.len / 2;
      for (const f of F) { if (f.s < 0.05) continue; const ex = f.x - b.x, ez = f.z - b.z; if (ex * ex + ez * ez > (hl + 1.5) ** 2) continue; const al = ex * c - ez * s, ac = ex * s + ez * c, t = cl(al / hl, -1, 1), hw = b.beam / 2 * Math.sqrt(Math.max(0.06, 1 - t * t * t * t)) + f.s * 0.8; if (Math.abs(al) > hl + f.s * 0.7 || Math.abs(ac) > hw) continue;
        const side = ac >= 0 ? 1 : -1, out = Math.min(hw - Math.abs(ac), 1.2 * dt + 0.02), nx = s * side, nz = c * side; f.x += nx * out; f.z += nz * out; const v = Math.hypot(bx, bz); if (v < 5) { f.vx += (nx * (0.25 + v * 0.6) + bx * 0.3 - f.vx) * Math.min(1, dt * 4); f.vz += (nz * (0.25 + v * 0.6) + bz * 0.3 - f.vz) * Math.min(1, dt * 4); f.w += side * v * 0.4 * dt; if (v > 0.4 && f.dip < 0.01) { f.dip = 0.03; WATER.drop(f.x, f.z, 0.2, 0.012); } } } }
    for (const f of F) { if (f.s < 0.05) continue; f.dip = Math.max(0, f.dip - dt * 0.03); const e = f.s * 0.5, h = WATER.h(f.x, f.z), tx = cl((WATER.h(f.x, f.z + e) - WATER.h(f.x, f.z - e)) / (2 * e), -0.12, 0.12), tz = cl(-(WATER.h(f.x + e, f.z) - WATER.h(f.x - e, f.z)) / (2 * e), -0.12, 0.12);
      ims[f.k].setMatrixAt(nk[f.k]++, M4.compose(V.set(f.x, LOCK.levelAt(f.x) + h - f.dip, f.z), Q.setFromEuler(E.set(tx, f.a, tz, 'XYZ')), S.set(f.s, 1, f.s))); }
    st.fresh = false; ims.forEach((m, i) => { m.count = nk[i]; m.visible = nk[i] > 0; m.instanceMatrix.needsUpdate = true; });
  }
  st.fresh = true; return Object.assign(st, { update });
}
