// Cendrevoir: where a small thing can stand. The colliders are too coarse for a shelf or a window sill, so this works on
// the drawn triangles round you: gathered once when you start to put something down (and again when you have moved a
// metre), then a ray finds the spot you look at, the thing's footprint is checked for support at nine points and its
// box against every triangle, so nothing floats, sinks in or passes through a wall. If the exact spot is taken the
// nearest free one within 30 cm is used. Door leaves move, so they are not gathered: they are laid in as they stand each
// time something is asked, and block the look like a wall (nothing goes through a shut door, and nothing stands on one).
export function makeSurfaces(THREE, scene, o) {
  const R = 3.3, C = { x: 1e9, y: 0, z: 0, n: 0, P: new Float32Array(9 * 4096), N: new Float32Array(3 * 4096), F: new Uint8Array(4096) };
  const m4 = new THREE.Matrix4(), im = new THREE.Matrix4(), sph = new THREE.Sphere(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), box = [0, 0, 0];
  let list = null; const skip = o.skip ?? (() => false), wet = new Set(o.wet ?? []), block = new Set([...(o.block ?? []), ...wet]);
  // (o.moving: things that swing, like the lock gates: in the way as they stand, but nothing is left on them)
  // what counts: solid static meshes. Not: moving things (their instance buffers or matrices change), cut-out leaves,
  // decals, sprites, skies. Glass (plain see-through panes) and water block the look but carry nothing: nothing is put
  // through a shop window or under the water of a fountain, where you could never pick it up again.
  function collect() {
    list = []; const pane = m => m && m.transparent && !m.map && m.opacity < 1 && m.blending === THREE.NormalBlending && (m.isMeshPhongMaterial || m.isMeshLambertMaterial), bad = m => !m || m.isShaderMaterial || m.isPointsMaterial || (m.transparent && !block.has(m)) || m.alphaTest > 0 || m.depthWrite === false && !block.has(m) || m.blending === THREE.AdditiveBlending;
    const walk = (q, mv) => { if (skip(q)) return; mv ||= !!o.moving?.has(q); { const m = Array.isArray(q.material) ? q.material[0] : q.material; if (q.isMesh && pane(m)) block.add(m); } if (q.isMesh && !q.isSkinnedMesh && q.geometry?.attributes?.position && !bad(Array.isArray(q.material) ? q.material[0] : q.material)) { q.updateWorldMatrix(true, false); list.push({ q, m: q.matrixWorld.clone(), v: q.isInstancedMesh ? q.instanceMatrix.version : 0, mv }); } for (const k of q.children) walk(k, mv); }; walk(scene, false);
  }
  function add(x1, y1, z1, x2, y2, z2, x3, y3, z3, f) {
    if (Math.max(x1, x2, x3) < box[0] - R || Math.min(x1, x2, x3) > box[0] + R || Math.max(z1, z2, z3) < box[2] - R || Math.min(z1, z2, z3) > box[2] + R || Math.max(y1, y2, y3) < box[1] - 1.7 || Math.min(y1, y2, y3) > box[1] + 2.6) return;
    const ux = x2 - x1, uy = y2 - y1, uz = z2 - z1, vx = x3 - x1, vy = y3 - y1, vz = z3 - z1; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    if (C.n * 9 + 9 > C.P.length) { const p = new Float32Array(C.P.length * 2), q = new Float32Array(C.N.length * 2), g = new Uint8Array(C.F.length * 2); p.set(C.P); q.set(C.N); g.set(C.F); C.P = p; C.N = q; C.F = g; }
    C.P.set([x1, y1, z1, x2, y2, z2, x3, y3, z3], C.n * 9); C.N.set([nx / l, ny / l, nz / l], C.n * 3); C.F[C.n++] = f;
  }
  function mesh(q, M, f) {
    const p = q.geometry.attributes.position, ix = q.geometry.index, N = ix ? ix.count : p.count, e = M.elements, arr = p.array, st = p.isInterleavedBufferAttribute ? 0 : p.itemSize;
    if (!st) return; const X = new Float32Array(9), dr = q.geometry.drawRange, k0 = f & 16 ? 0 : dr.start, k1 = f & 16 ? N : Math.min(N, dr.count === Infinity ? N : dr.start + dr.count);
    for (let k = k0; k + 2 < k1; k += 3) { for (let j = 0; j < 3; j++) { const i = (ix ? ix.getX(k + j) : k + j) * st, x = arr[i], y = arr[i + 1], z = arr[i + 2]; X[j * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; X[j * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; X[j * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } add(X[0], X[1], X[2], X[3], X[4], X[5], X[6], X[7], X[8], f); }
  }
  const DOOR = 8, BX = [[0, 1, 3, 2], [5, 4, 6, 7], [4, 0, 2, 6], [1, 5, 7, 3]], BV = new Float32Array(24); let ns = 0;      // a leaf: its two faces and two edges
  function leaves() {
    C.n = ns; for (const D of o.leaves?.() ?? []) { const l = D.L.hinge; if (Math.abs(l[0] - box[0]) > R + 1.5 || Math.abs(l[2] - box[2]) > R + 1.5 || Math.abs(D.y - box[1]) > 4) continue; const a = D.g.rotation.y, c = Math.cos(a), s = Math.sin(a);
      for (let i = 0; i < 8; i++) { const x = i & 1 ? D.w : 0, y = i & 2 ? D.L.h : 0, z = i & 4 ? -0.0225 : 0.0225; BV[i * 3] = l[0] + x * c + z * s; BV[i * 3 + 1] = l[1] + y; BV[i * 3 + 2] = l[2] - x * s + z * c; }
      for (const [p, q, r, t] of BX) { const P = i => i * 3, tri = (u, v, w) => add(BV[P(u)], BV[P(u) + 1], BV[P(u) + 2], BV[P(v)], BV[P(v) + 1], BV[P(v) + 2], BV[P(w)], BV[P(w) + 1], BV[P(w) + 2], 2 | DOOR); tri(p, q, r); tri(p, r, t); } }
  }
  const fresh = p => Math.hypot(p.x - C.x, p.z - C.z) < 1 && Math.abs(p.y - C.y) < 0.5;
  function scan(p, force) {
    if (!force && fresh(p)) { leaves(); return; } if (!list) collect();
    C.x = box[0] = p.x; C.y = box[1] = p.y; C.z = box[2] = p.z; C.n = 0;
    for (const L of list) { const q = L.q; if (!q.parent || !q.visible) continue; const mat = Array.isArray(q.material) ? q.material[0] : q.material, f = (block.has(mat) ? 2 : 0) | (wet.has(mat) ? 4 : 0) | (L.mv ? 2 : 0) | (mat.side === THREE.DoubleSide ? 1 : 0), G = q.geometry;
      if (!G.boundingSphere) G.computeBoundingSphere();
      if (q.isInstancedMesh) { if (q.instanceMatrix.version > L.v + 1 || q.count > 20000) continue; const A = q.instanceMatrix.array, r = G.boundingSphere.radius; for (let i = 0; i < q.count; i++) { const k = i * 16, dx = A[k + 12] - p.x, dz = A[k + 14] - p.z, s = Math.max(Math.abs(A[k]) + Math.abs(A[k + 1]) + Math.abs(A[k + 2]), Math.abs(A[k + 4]) + Math.abs(A[k + 5]) + Math.abs(A[k + 6]), 0.001), lim = R + (r + G.boundingSphere.center.length()) * s; if (dx * dx + dz * dz > lim * lim) continue; m4.multiplyMatrices(q.matrixWorld, im.fromArray(A, k)); mesh(q, m4, f); } }
      else { let ok = true; for (let i = 0; i < 16; i++) if (Math.abs(q.matrixWorld.elements[i] - L.m.elements[i]) > 1e-4) { ok = false; break; } if (!ok && !(f & 4) && !L.mv) continue; sph.copy(G.boundingSphere).applyMatrix4(q.matrixWorld); if (Math.hypot(sph.center.x - p.x, sph.center.y - p.y, sph.center.z - p.z) > sph.radius + R * 1.5) continue; mesh(q, q.matrixWorld, f); } }
    for (const q of o.more?.() ?? []) mesh(q, q.matrixWorld, 16);            // the house you are upstairs in (built near you: upstairs.mjs); all of it, not only the run being drawn
    ns = C.n; leaves();
  }
  // is the way from one point to another free (stopping `gap` short of it)?
  function sees(ox, oy, oz, x, y, z, gap = 0.05) { const ax = x - ox, ay = y - oy, az = z - oz, l = Math.hypot(ax, ay, az); return l <= gap + 1e-4 || !ray(ox, oy, oz, ax / l, ay / l, az / l, l - gap); }
  // nearest triangle on a ray: { t, i } (single-sided faces only count from their front)
  const H = { t: 0, i: -1 };
  function ray(ox, oy, oz, dx, dy, dz, max) {
    H.t = max; H.i = -1; const P = C.P, N = C.N;
    for (let i = 0, k = 0; i < C.n; i++, k += 9) {
      const dn = N[i * 3] * dx + N[i * 3 + 1] * dy + N[i * 3 + 2] * dz; if (!(C.F[i] & 1) && dn >= 0 || Math.abs(dn) < 1e-7) continue;
      const t = ((P[k] - ox) * N[i * 3] + (P[k + 1] - oy) * N[i * 3 + 1] + (P[k + 2] - oz) * N[i * 3 + 2]) / dn; if (t < 1e-5 || t >= H.t) continue;
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t; let s = 0, ok = true;
      for (let j = 0; j < 3; j++) { const p = k + j * 3, q = k + ((j + 1) % 3) * 3, ex = P[q] - P[p], ey = P[q + 1] - P[p + 1], ez = P[q + 2] - P[p + 2], wx = x - P[p], wy = y - P[p + 1], wz = z - P[p + 2], v = (ey * wz - ez * wy) * N[i * 3] + (ez * wx - ex * wz) * N[i * 3 + 1] + (ex * wy - ey * wx) * N[i * 3 + 2]; if (v < -1e-7) { ok = false; break; } }
      if (ok) { H.t = t; H.i = i; }
    }
    return H.i >= 0 ? H : null;
  }
  const flat = i => (C.F[i] & 2) === 0 && Math.abs(C.N[i * 3 + 1]) > 0.955;
  const down = (x, y, z, len) => { const h = ray(x, y, z, 0, -1, 0, len); return h && flat(h.i) ? y - h.t : null; };
  // the same over a slatted seat or a grille: a gap up to 7 cm with the surface on both sides of it carries too
  function rest(x, y, z, len) { const s = down(x, y, z, len); if (s !== null) return s; for (let d = 0.018; d < 0.04; d += 0.017) for (let k = 0; k < 4; k++) { const an = k * Math.PI / 4, ax = Math.cos(an) * d, az = Math.sin(an) * d, p = down(x + ax, y, z + az, len); if (p === null) continue; const q = down(x - ax, y, z - az, len); if (q !== null && Math.abs(p - q) < 0.008) return Math.max(p, q); } return null; }
  // does any triangle touch the box (centre x, z, half sizes hx, hz, turned by yaw, from y0 to y1)? separating axes
  function touches(x, z, y0, y1, hx, hz, yaw) {
    const co = Math.cos(yaw), si = Math.sin(yaw), P = C.P, r = Math.hypot(hx, hz), hy = (y1 - y0) / 2, cy = (y0 + y1) / 2, V = touches.v ??= new Float64Array(9), h = [hx, hy, hz];
    for (let i = 0, k = 0; i < C.n; i++, k += 9) {
      if (Math.min(P[k + 1], P[k + 4], P[k + 7]) > y1 || Math.max(P[k + 1], P[k + 4], P[k + 7]) < y0 || Math.min(P[k], P[k + 3], P[k + 6]) > x + r || Math.max(P[k], P[k + 3], P[k + 6]) < x - r || Math.min(P[k + 2], P[k + 5], P[k + 8]) > z + r || Math.max(P[k + 2], P[k + 5], P[k + 8]) < z - r) continue;
      for (let j = 0; j < 3; j++) { const dx = P[k + j * 3] - x, dz = P[k + j * 3 + 2] - z; V[j * 3] = dx * co - dz * si; V[j * 3 + 1] = P[k + j * 3 + 1] - cy; V[j * 3 + 2] = dx * si + dz * co; }
      let hit = true; for (let q = 0; q < 3 && hit; q++) if (Math.min(V[q], V[q + 3], V[q + 6]) > h[q] || Math.max(V[q], V[q + 3], V[q + 6]) < -h[q]) hit = false; if (!hit) continue;
      const e = [V[3] - V[0], V[4] - V[1], V[5] - V[2], V[6] - V[3], V[7] - V[4], V[8] - V[5], V[0] - V[6], V[1] - V[7], V[2] - V[8]];
      { const nx = e[1] * e[5] - e[2] * e[4], ny = e[2] * e[3] - e[0] * e[5], nz = e[0] * e[4] - e[1] * e[3]; if (Math.abs(nx * V[0] + ny * V[1] + nz * V[2]) > hx * Math.abs(nx) + hy * Math.abs(ny) + hz * Math.abs(nz)) continue; }
      for (let j = 0; j < 3 && hit; j++) for (let q = 0; q < 3 && hit; q++) { const ex = e[j * 3], ey = e[j * 3 + 1], ez = e[j * 3 + 2], ax = q === 0 ? 0 : q === 1 ? ez : -ey, ay = q === 0 ? -ez : q === 1 ? 0 : ex, az = q === 0 ? ey : q === 1 ? -ex : 0, p0 = ax * V[0] + ay * V[1] + az * V[2], p1 = ax * V[3] + ay * V[4] + az * V[5], p2 = ax * V[6] + ay * V[7] + az * V[8], rr = hx * Math.abs(ax) + hy * Math.abs(ay) + hz * Math.abs(az); if (Math.min(p0, p1, p2) > rr || Math.max(p0, p1, p2) < -rr) hit = false; }
      if (hit) return true;
    }
    return false;
  }
  // can a box [x0, h, z0 .. ] of half sizes hx, hz, height h stand at (x, z) on a surface near y? returns the height or null
  const lay = { soft: false };                                                       // an armful of hay lies on sloping ground as it does on a floor
  function stand(x, y, z, hx, hz, h, yaw, free) {
    const give = lay.soft ? 0.09 : 0;
    const co = Math.cos(yaw), si = Math.sin(yaw), y0 = rest(x, y + 0.035, z, 0.075); if (y0 === null) return null; let top = y0;
    const kx = hx > 0.22 ? 0.55 : 0.9, kz = hz > 0.22 ? 0.55 : 0.9;                                                       // a long loaf may stick out over the edge of a small table
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { if (!i && !j) continue; const dx = i * hx * kx, dz = j * hz * kz, s = rest(x + dx * co + dz * si, y0 + 0.03 + give, z - dx * si + dz * co, 0.05 + 2 * give); if (s === null || Math.abs(s - y0) > 0.008 + give) return null; top = Math.max(top, s); }
    if (touches(x, z, top + 0.009, top + Math.max(0.012, h), Math.max(0.004, hx - 0.002), Math.max(0.004, hz - 0.002), yaw)) return null;
    return free && !free(x, top, z, hx, hz, h, yaw) ? null : lay.soft ? (top + y0) / 2 : top;
  }
  // the spot for a thing where the ray (o, d) looks, within reach
  // (show: there is a spot in sight to draw it at, even if it cannot stand there)
  const out = { ok: false, show: false, x: 0, y: 0, z: 0, why: '' };
  function aim(p, ox, oy, oz, dx, dy, dz, reach, hx, hz, h, yaw, free) {
    scan(p); out.ok = out.show = false; out.why = 'Nothing to put it on here'; const hit = ray(ox, oy, oz, dx, dy, dz, reach); let x, y, z;
    if (hit && C.F[hit.i] & 4) { out.why = 'Not in the water'; return out; }
    const door = !!hit && (C.F[hit.i] & DOOR) > 0, lift = Math.min(h, 0.12); if (hit) { const i = hit.i, nx = C.N[i * 3], ny = C.N[i * 3 + 1], nz = C.N[i * 3 + 2], sg = nx * dx + ny * dy + nz * dz > 0 ? -1 : 1; x = ox + dx * hit.t; y = oy + dy * hit.t; z = oz + dz * hit.t;
      if (ny * sg < 0.9) { const l = Math.hypot(nx, nz) || 1, q = Math.min(0.35, Math.max(hx, hz)) + 0.012, ex = nx * sg / l, ez = nz * sg / l;
        const X = x - ex * (q + 0.01), Z = z - ez * (q + 0.01); let t = l > 0.3 && !door ? rest(X, y + 0.17, Z, 0.172) : null;                      // the edge of a table or the face of a low wall: on top of it is meant
        if (t !== null && !sees(ox, oy, oz, X, t + lift, Z)) t = null;                                                      // a thin wall with a floor behind it: not that
        if (t !== null) { x -= ex * (q + 0.01); z -= ez * (q + 0.01); y = t; } else { x += ex * q; z += ez * q; const s = rest(x, y + 0.02, z, 1.9); if (s === null) return out; y = s; } } }
    else { x = ox + dx * reach; z = oz + dz * reach; const s = down(x, oy + dy * reach, z, 2.2); if (s === null) return out; y = s; }
    out.show = sees(ox, oy, oz, x, y + lift, z); out.why = 'No room for it there'; if (free) free.door = false;
    for (let r = 0; r <= 0.3; r += 0.05) for (let k = 0; k < (r ? 8 : 1); k++) { const an = k * Math.PI / 4 + r * 7, X = x + Math.cos(an) * r, Z = z + Math.sin(an) * r, s = stand(X, y, Z, hx, hz, h, yaw, free); if (s !== null) { { const w = ray(X, s + 1.6, Z, 0, -1, 0, 1.59); if (w && C.F[w.i] & 4) { out.why = 'Not in the water'; continue; } } if (!sees(ox, oy, oz, X, s + lift, Z)) { out.why = 'Nothing to put it on here'; continue; } out.x = X; out.y = s; out.z = Z; out.ok = out.show = true; return out; } }
    out.x = x; out.y = y; out.z = z; if (door || free?.door) out.why = 'Keep the doorway clear'; return out;
  }
  return { scan, fresh, prime: collect, ray, sees, aim, stand, lay, C, reset() { list = null; C.x = 1e9; }, get list() { return list; } };
}
