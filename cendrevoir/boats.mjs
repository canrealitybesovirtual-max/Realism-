// Cendrevoir: boats on the canal (step 8c). From plan.mjs BOATS: the old barge Marie-Louise (a 15 m Freycinet-style
// peniche cut down for the town canal: black hull, white sheer line, red boot-top, a hold under hatch boards, the
// varnished wheelhouse and the green living cabin with its flower pots and tricolour), a small white motor launch, a
// green fishing skiff and the three hire rowboats by the Location de barques. Each hull is lofted from sections (bluff
// or fine bow, transom or rounded stern, flat or round bilge), painted by height (antifouling below the water line, a
// boot-top, topsides, a sheer stripe) and lined inside. One mesh per boat; they ride the water (heave, roll, pitch) and
// pull at their mooring lines, which sag between the cleats and the bollards.

import { addDetail } from './detail.mjs';
export function makeBoats(THREE, scene, P) {
  const Y = P.CANAL.yWater, list = [];
  const mat = addDetail(THREE, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 3, 2.3, 0.26);   // paint on planking (CC0 scan), faint: stronger and coarser it read as fur
  const glass = new THREE.MeshPhongMaterial({ color: 0x1d2a30, specular: 0x8899a0, shininess: 80, transparent: true, opacity: 0.85 });
  // an open hull floats with its floor below the water line, and the canal is one flat sheet: a lid that writes only depth,
  // 10 cm over the water inside the hull, keeps the sheet, its rain rings and the drops' crowns out of the boat
  const wellM = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  // mooring lines: three-stranded 26 mm hemp, a three-sided tube along each line's points, all in one mesh; two turns of each on its bollard
  const ropeM = new THREE.MeshLambertMaterial({ color: 0x8d8166 }), NL = 16, ROPE_P = new Float32Array(NL * 60), TP = new THREE.BufferAttribute(new Float32Array(NL * 99), 3), TN = new THREE.BufferAttribute(new Float32Array(NL * 99), 3), ropeG = new THREE.BufferGeometry(), ix = [];
  for (let l = 0; l < NL; l++) for (let i = 0; i < 10; i++) for (let k = 0; k < 3; k++) { const a = l * 33 + i * 3 + k, b = l * 33 + i * 3 + (k + 1) % 3; ix.push(a, b, a + 3, b, b + 3, a + 3); }
  ropeG.setAttribute('position', TP); ropeG.setAttribute('normal', TN); ropeG.setIndex(ix); ropeM.side = THREE.DoubleSide;
  const ropeL = new THREE.Mesh(ropeG, ropeM); ropeL.frustumCulled = false; ropeL.name = 'mooring lines'; scene.add(ropeL); let ropeN = 0;
  const coils = new THREE.InstancedMesh(new THREE.TorusGeometry(0.152, 0.015, 4, 12).rotateX(Math.PI / 2), ropeM, NL * 2), CM = new THREE.Matrix4(); coils.count = 0; coils.frustumCulled = false; scene.add(coils);
  function tube(L) { const q = L.pts, o = L.off / 60 * 33, on = q[0] !== 0 || q[2] !== 0, r = 0.013, dx = q[57] - q[0], dz = q[59] - q[2], d = Math.hypot(dx, dz) || 1, sx = -dz / d, sz = dx / d;
    for (let i = 0; i <= 10; i++) { const p = i ? (2 * i - 1) * 3 : 0; for (let k = 0; k < 3; k++) { const c = k ? -0.5 : 1, u = k === 1 ? 0.866 : k ? -0.866 : 0, v = o + i * 3 + k; TN.setXYZ(v, sx * c, u, sz * c); if (on) TP.setXYZ(v, q[p] + sx * c * r, q[p + 1] + u * r, q[p + 2] + sz * c * r); else TP.setXYZ(v, 0, -9, 0); } }
    TP.needsUpdate = TN.needsUpdate = true; if (on !== L.on) { L.on = on; for (let k = 0; k < 2; k++) coils.setMatrixAt(L.off / 30 + k, CM.makeScale(on ? 1 : 0, 1, on ? 1 : 0).setPosition(L.bol[0], L.bol[1] - 0.03 * k, L.bol[2])); coils.instanceMatrix.needsUpdate = true; } }
  for (const B of P.BOATS) {
    const geo = buildBoat(THREE, B), g = new THREE.Group();
    const m = new THREE.Mesh(geo.hull, mat); m.castShadow = true; m.receiveShadow = true; g.add(m);
    if (geo.glass) g.add(new THREE.Mesh(geo.glass, glass));
    if (geo.well) { const w = new THREE.Mesh(geo.well, wellM); w.renderOrder = 1; g.add(w); }   // after everything solid, before the canal (it is see-through, so three draws it later)
    g.rotation.order = 'YXZ'; g.rotation.y = B.dir > 0 ? 0 : Math.PI; g.position.set(B.x, Y, B.z); scene.add(g);
    // mooring lines: from the cleats (local, x along the boat) to the bollard heads, each sagging
    const lines = (B.lines || []).map(([bx, sd], k) => {
      const bol = [bx, -3.2 + 0.32, sd * (P.CANAL.water + 0.45)], c0 = geo.cleats[k % geo.cleats.length], cleat = [c0[0], c0[1], Math.abs(c0[2]) * sd * B.dir];
      const off = ropeN++ * 60, L = { bol, cleat, off, pts: ROPE_P.subarray(off, off + 60) }; coils.count = ropeN * 2;      // 10 segments, as pairs of points
      L.lg = { attributes: { position: TP }, setDrawRange: () => { L.pts.fill(0); tube(L); } }; return L;
    });
    list.push({ B, g, lines, x: B.x, z: B.z, yaw: g.rotation.y, len: B.len, beam: B.beam, F: geo.F, ph: (B.x * 0.37) % 6.28, heave: 0, free: false, ensign: geo.ensign });
  }
  const V = new THREE.Vector3();
  const api = { list, mat, ride: null };
  function update(dt, t) {
    for (const b of list) {
      if (b.free) continue;                                   // a boat being rowed is posed by its rower
      const k = 1 / Math.sqrt(b.len), ph = b.ph;
      b.g.position.set(b.x, Y + 0.025 * Math.sin(t * 1.3 * (1 + k) + ph) + 0.012 * Math.sin(t * 2.7 + ph * 2), b.z);
      b.g.rotation.z = 0.06 * k * Math.sin(t * 1.1 + ph) + 0.03 * k * Math.sin(t * 2.3 + ph * 3);
      b.g.rotation.x = 0.025 * k * Math.sin(t * 0.9 + ph * 1.7);
      b.g.rotation.y = b.yaw + 0.01 * Math.sin(t * 0.21 + ph);
      if (api.ride) { const w = api.ride(b, Math.min(dt, 0.05)); b.g.position.x += w.x; b.g.position.y += w.y; b.g.position.z += w.z; b.g.rotation.z += w.p; b.g.rotation.x -= w.r; }   // the live water (watersurf.mjs)
      if (b.lines.length) sagLines(b);
    }
  }
  function sagLines(b) {
    b.g.updateMatrixWorld();
    for (const L of b.lines) {
      V.set(...L.cleat).applyMatrix4(b.g.matrixWorld); const [x1, y1, z1] = L.bol, d = Math.hypot(x1 - V.x, z1 - V.z), sag = 0.08 + d * 0.06;
      for (let i = 0; i < 20; i++) { const s = ((i + 1) >> 1) / 10, q = L.pts; q[i * 3] = V.x + (x1 - V.x) * s; q[i * 3 + 1] = V.y + (y1 - V.y) * s - sag * 4 * s * (1 - s); q[i * 3 + 2] = V.z + (z1 - V.z) * s; }   // segment pairs
      tube(L);
    }
  }
  const light = () => {};                                     // (the lines are lit like everything else now)
  return Object.assign(api, { update, sagLines, light });
}

// ------------------------------------------------ geometry
// local frame: x along the boat (bow +x), y up (0 = the water line), z across. Painted with vertex colours.
export function buildBoat(THREE, B) {
  const P = [], C = [], GP = [];
  const tri = (a, b, c, col, arr = P, carr = C) => { arr.push(...a, ...b, ...c); if (carr) for (let k = 0; k < 3; k++) carr.push(...(typeof col === 'function' ? col([a, b, c][k]) : col)); };
  const quad = (a, b, c, d, col, arr, carr) => { tri(a, b, c, col, arr, carr); tri(a, c, d, col, arr, carr); };
  function box(x0, y0, z0, x1, y1, z1, col) {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    for (const [a, b, c, d, sh] of [[0, 1, 2, 3, 0.82], [5, 4, 7, 6, 0.82], [4, 0, 3, 7, 0.9], [1, 5, 6, 2, 0.9], [3, 2, 6, 7, 1], [4, 5, 1, 0, 0.6]]) quad(v[a], v[b], v[c], v[d], col.map(x => x * sh));
  }
  function cyl(x, y, z, r, h, col, n = 8, axis = 'y') {
    for (let k = 0; k < n; k++) {
      const a = 2 * Math.PI * k / n, b = 2 * Math.PI * (k + 1) / n, p = (aa, yy) => axis === 'y' ? [x + r * Math.cos(aa), yy, z + r * Math.sin(aa)] : axis === 'x' ? [yy, y + r * Math.cos(aa), z + r * Math.sin(aa)] : [x + r * Math.cos(aa), y + r * Math.sin(aa), yy];
      const lo = axis === 'y' ? y : axis === 'x' ? x : z;
      quad(p(a, lo), p(b, lo), p(b, lo + h), p(a, lo + h), col.map(v => v * (0.8 + 0.2 * Math.cos(a - 0.6))));
      const cc = axis === 'y' ? [x, lo + h, z] : axis === 'x' ? [lo + h, y, z] : [x, y, lo + h]; tri(p(a, lo + h), p(b, lo + h), cc, col);
    }
  }
  function torus(x, y, z, R, r, col, n = 10, m = 5) {        // a tyre fender hung on the side (axis along z)
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const pt = (ii, jj) => { const u = 2 * Math.PI * ii / n, v = 2 * Math.PI * jj / m, q = R + r * Math.cos(v); return [x + q * Math.cos(u), y + q * Math.sin(u), z + r * Math.sin(v)]; };
      quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), col.map(c => c * (0.75 + 0.25 * Math.cos(2 * Math.PI * j / m))));
    }
  }
  const torusY = (x, y, z, R, r, col, n = 14, m = 4) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const pt = (ii, jj) => { const u = 6.28319 * ii / n, v = 6.28319 * jj / m, q = R + r * Math.cos(v); return [x + q * Math.cos(u), y + r * Math.sin(v), z + q * Math.sin(u)]; }; quad(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j), col.map(c => c * (0.8 + 0.2 * Math.sin(6.28319 * j / m)))); } };   // rope lying flat
  const K = B.kind, L = B.len, W = B.beam / 2;
  const S = {
    barge: { D: 0.75, F: 0.75, sheer: 0.12, bow: 0.13, stern: 0.1, bowPow: 2.2, sternPow: 2.4, flat: 0.25, tr: 0.0, rocker: 0.08, top: [0.07, 0.07, 0.08], stripe: [0.88, 0.88, 0.84], boot: [0.55, 0.12, 0.1], inside: null },
    launch: { D: 0.32, F: 0.55, sheer: 0.14, bow: 0.4, stern: 0.08, bowPow: 1.6, sternPow: 3, flat: 0.5, tr: 0.82, rocker: 0.12, top: [0.88, 0.89, 0.87], stripe: [0.16, 0.3, 0.58], boot: [0.16, 0.3, 0.58], inside: [0.78, 0.76, 0.7] },
    skiff: { D: 0.22, F: 0.42, sheer: 0.16, bow: 0.42, stern: 0.25, bowPow: 1.5, sternPow: 1.8, flat: 0.7, tr: 0.55, rocker: 0.1, top: B.col, stripe: [0.85, 0.82, 0.72], boot: [0.45, 0.18, 0.12], inside: [0.5, 0.38, 0.24] },
    cruiser: { D: 0.5, F: 0.72, sheer: 0.1, bow: 0.24, stern: 0.08, bowPow: 2.0, sternPow: 2.4, flat: 0.35, tr: 0.78, rocker: 0.05, top: [0.9, 0.9, 0.88], stripe: [0.13, 0.3, 0.6], boot: [0.13, 0.3, 0.6], inside: null },
    row: { D: 0.18, F: 0.38, sheer: 0.17, bow: 0.42, stern: 0.22, bowPow: 1.4, sternPow: 1.6, flat: 0.8, tr: 0.62, rocker: 0.12, top: B.col, stripe: [0.6, 0.42, 0.24], boot: [0.45, 0.18, 0.12], inside: [0.58, 0.44, 0.27] },
  }[K];
  const anti = [0.32, 0.12, 0.09], N = 22, M = 7;
  // half-breadth along the boat (s: 0 stern .. 1 bow), keel and sheer heights
  const half = s => W * (s > 1 - S.bow ? 1 - Math.pow((s - (1 - S.bow)) / S.bow, S.bowPow) : s < S.stern ? S.tr + (1 - S.tr) * (1 - Math.pow(1 - s / S.stern, S.sternPow)) : 1);
  const keel = s => -S.D + S.rocker * (Math.pow(Math.abs(2 * s - 1), 3)) + (s > 1 - S.bow ? S.D * 0.6 * Math.pow((s - (1 - S.bow)) / S.bow, 2) : 0);
  const sheerY = s => S.F + S.sheer * Math.pow(Math.abs(2 * s - 1), 2) * (s > 0.5 ? 1.25 : 0.8);
  const sec = (s, j, off = 0) => {                           // j: 0 keel .. M gunwale (one side); off: inward for the lining
    const a = (j / M) * Math.PI / 2, w = Math.max(0.02, half(s) - off), yk = keel(s) + off, yg = sheerY(s);
    const z = w * Math.pow(Math.sin(a), S.flat), y = yg - (yg - yk) * Math.cos(a);
    return [L * (s - 0.5), y, z];
  };
  // the topsides are cut at the water line, the boot-top and the sheer stripe, so every band of paint has a sharp edge (blended per vertex it ran like wet ink)
  const cut = (poly, y, up) => { const o = []; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], ia = up ? a[1] >= y : a[1] <= y, ib = up ? b[1] >= y : b[1] <= y; if (ia) o.push(a); if (ia !== ib) { const t = (y - a[1]) / (b[1] - a[1]); o.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]); } } return o; };
  const fan = (poly, col) => { for (let k = 1; k + 1 < poly.length; k++) tri(poly[0], poly[k], poly[k + 1], col); };
  const bands = (poly, row) => { if (row === M) return fan(poly, S.stripe); fan(cut(poly, -0.02, false), anti); fan(cut(cut(poly, -0.02, true), 0.06, false), S.boot); fan(cut(poly, 0.06, true), S.top); };
  const jS = s => Math.acos(0.08 / (sheerY(s) - keel(s))) / (Math.PI / 2) * M, rowJ = (r, s) => r < M ? r : r === M ? jS(s) : M;
  for (let i = 0; i < N; i++) for (let j = 0; j <= M; j++) for (const sd of [1, -1]) {
    const f = (ii, r) => { const p = sec(ii / N, rowJ(r, ii / N)); return [p[0], p[1], sd * p[2]]; }, a = f(i, j), b = f(i + 1, j), c = f(i + 1, j + 1), d = f(i, j + 1);
    bands(sd > 0 ? [a, b, c, d] : [b, a, d, c], j);
    if (S.inside && j < M) { const g = (ii, jj) => { const p = sec(ii / N, jj, 0.025); return [p[0], p[1], sd * p[2]]; }, a2 = g(i, j), b2 = g(i + 1, j), c2 = g(i + 1, j + 1), d2 = g(i, j + 1), ic = S.inside.map(v => v * (0.75 + 0.25 * j / M)); if (sd > 0) quad(b2, a2, d2, c2, ic); else quad(a2, b2, c2, d2, ic); }
  }
  // transom (and gunwale cap)
  if (S.tr > 0) for (let j = 0; j <= M; j++) { const a = sec(0, rowJ(j, 0)), b = sec(0, rowJ(j + 1, 0)); bands([[a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1], -b[2]], [a[0], a[1], -a[2]]], j); }
  if (S.inside) for (let j = 0; j < M; j++) { const a = sec(1, j), b = sec(1, j + 1), k = S.stripe.map(v => v * 0.85); quad([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1], -b[2]], [a[0], a[1], -a[2]], k); }   // the stem closes the bow
  // what runs along the sheer: an open boat's gunwale (rubbing strake outside, capping, inwale), a decked boat's toe rail.
  // One swept strip per side that follows the curve and closes at the bow (it was a staircase of boxes)
  const strip = (y0, y1, zi, zo, col) => { for (let i = 0; i < N; i++) for (const sd of [1, -1]) {
    const e = [i, i + 1].map(k => { const a = sec(k / N, M); return { x: a[0], y: a[1], i: Math.max(0, a[2] + zi), o: a[2] + zo }; }), q = (a, b, c, d, cc) => sd > 0 ? quad(a, b, c, d, cc) : quad(b, a, d, c, cc);
    const v = (n, z, y) => [e[n].x, e[n].y + y, sd * e[n][z]];
    q(v(0, 'i', y1), v(0, 'o', y1), v(1, 'o', y1), v(1, 'i', y1), col);
    q(v(0, 'o', y0), v(1, 'o', y0), v(1, 'o', y1), v(0, 'o', y1), col.map(c => c * 0.8));
    q(v(1, 'i', y0), v(0, 'i', y0), v(0, 'i', y1), v(1, 'i', y1), col.map(c => c * 0.7)); if (y0 > -0.1) q(v(0, 'o', y0), v(0, 'i', y0), v(1, 'i', y0), v(1, 'o', y0), col.map(c => c * 0.5)); } };
  if (S.inside) { strip(-0.045, 0.022, -0.05, 0.022, S.stripe.map(v => v * 0.92));
    if (S.tr > 0) { const a = sec(0, M); box(a[0] - 0.02, a[1] - 0.045, -a[2] - 0.02, a[0] + 0.035, a[1] + 0.022, a[2] + 0.02, S.stripe.map(v => v * 0.92)); } }
  else { strip(-0.02, K === 'barge' ? 0.15 : 0.05, -0.05, 0.012, K === 'barge' ? [0.8, 0.79, 0.74] : [0.84, 0.84, 0.82]); strip(-0.14, -0.08, 0, 0.035, [0.16, 0.16, 0.16]); }   // and a rubbing strake
  // steamed frames showing inside an open boat, every 40 cm
  if (K === 'row' || K === 'skiff') for (let x = -L * 0.38; x < L * 0.4; x += 0.4) for (const sd of [1, -1]) for (let j = 1; j < M; j++) {
    const s0 = x / L + 0.5, s1 = (x + 0.035) / L + 0.5, f = (q, jj) => { const p = sec(q, jj, 0.045); return [p[0], p[1], sd * p[2]]; }; const c = S.inside.map(v => v * 0.72); if (sd > 0) quad(f(s1, j), f(s0, j), f(s0, j + 1), f(s1, j + 1), c); else quad(f(s0, j), f(s1, j), f(s1, j + 1), f(s0, j + 1), c); }
  // a window in a flat side (axis z) or front (axis x): a proud frame, a bit of curtain, the glass
  function pane(ax, u0, y0, w, h, at, sd, fr, cur = [0.72, 0.68, 0.58]) {
    const b = (ua, ya, ub, yb, d0, d1, c) => { const [p, q] = [at + sd * d0, at + sd * d1].sort((m, n) => m - n); if (ax === 'z') box(ua, ya, p, ub, yb, q, c); else box(p, ya, ua, q, yb, ub, c); }, t = 0.035;
    b(u0 - t, y0 - t, u0 + w + t, y0, 0, 0.028, fr); b(u0 - t, y0 + h, u0 + w + t, y0 + h + t, 0, 0.028, fr); b(u0 - t, y0, u0, y0 + h, 0, 0.024, fr); b(u0 + w, y0, u0 + w + t, y0 + h, 0, 0.024, fr);
    b(u0, y0, u0 + w, y0 + h, 0, 0.003, [0.05, 0.055, 0.06]); if (cur) { b(u0, y0, u0 + w * 0.2, y0 + h, 0, 0.007, cur); b(u0 + w * 0.8, y0, u0 + w, y0 + h, 0, 0.007, cur.map(v => v * 0.9)); }
    const z = at + sd * 0.013; if (ax === 'z') GP.push(...side(u0, y0, z, w, h, sd)); else { const g = wind(z, y0, w / 2, h); for (let k = 2; k < g.length; k += 3) g[k] += u0 + w / 2; GP.push(...g); }
  }
  const bitts = (x, z, y, c = [0.13, 0.13, 0.14]) => { for (const d of [-0.13, 0.13]) { cyl(x + d, y, z, 0.05, 0.26, c, 8); cyl(x + d, y + 0.26, z, 0.065, 0.03, c, 8); } box(x - 0.2, y, z - 0.08, x + 0.2, y + 0.03, z + 0.08, c); };
  const cleats = [];
  if (K === 'row' || K === 'skiff') {
    const wood = [0.62, 0.47, 0.28], n = K === 'row' ? 3 : 2;
    for (let k = 0; k < n; k++) { const s = 0.22 + k * (0.56 / Math.max(1, n - 1)), x = L * (s - 0.5), w = half(s) - 0.04; box(x - 0.11, S.F - 0.17, -w, x + 0.11, S.F - 0.14, w, wood); }   // thwarts
    box(-L * 0.5 + 0.05, -0.12, -0.35, L * 0.3, -0.1, 0.35, wood.map(v => v * 0.8));     // floorboards
    for (const sd of [1, -1]) { box(L * 0.02 - 0.03, S.F - 0.02, sd * (W - 0.02) - 0.03, L * 0.02 + 0.03, S.F + 0.06, sd * (W - 0.02) + 0.03, [0.6, 0.55, 0.45]);   // rowlocks
      if (!B.hire) box(-L * 0.3, S.F - 0.16, sd * 0.25, L * 0.32, S.F - 0.13, sd * 0.25 + 0.06, wood.map(v => v * 1.1)); }       // oars, shipped (the hire boat's are in its rowlocks)
    cleats.push([L * 0.5 - 0.15, S.F + S.sheer, 0], [-L * 0.5 + 0.1, S.F, 0]);
  } else if (K === 'launch') {
    const w = W - 0.12, seat = [0.74, 0.73, 0.69], vinyl = [0.17, 0.25, 0.36], teak = [0.47, 0.35, 0.22], x0 = -L * 0.4, xs = -L * 0.05;
    for (let k = 0; k < 11; k++) { const z = -w * 0.82 + k * w * 1.64 / 11; box(x0, 0.05, z, xs, 0.1, z + w * 1.64 / 11 - 0.012, teak.map(v => v * (0.9 + 0.2 * ((k * 7) % 5) / 5))); }   // the sole: teak slats over the bilge
    box(x0, 0.03, -w * 0.9, xs, 0.052, w * 0.9, [0.12, 0.11, 0.1]);
    const cushion = (a, b, z0, z1, y) => { box(a + 0.015, y, z0 + 0.015, b - 0.015, y + 0.055, z1 - 0.015, vinyl); box(a + 0.04, y + 0.055, z0 + 0.04, b - 0.04, y + 0.075, z1 - 0.04, vinyl.map(v => v * 1.18)); };   // piped cushions, softened at the top
    box(-L * 0.42, 0.1, -w * 0.86, -L * 0.33, 0.36, w * 0.86, seat); for (const z of [-1, 0, 1]) cushion(-L * 0.42, -L * 0.33, z * w * 0.573 - w * 0.286, z * w * 0.573 + w * 0.286, 0.36);   // the stern bench
    for (const z of [-0.42, 0.42]) { box(-L * 0.17, 0.1, z - 0.2, -L * 0.1, 0.34, z + 0.2, seat); cushion(-L * 0.18, -L * 0.09, z - 0.22, z + 0.22, 0.34);                      // two seats, their backs aft
      box(-L * 0.185, 0.36, z - 0.21, -L * 0.172, 0.68, z + 0.21, seat); box(-L * 0.172, 0.42, z - 0.19, -L * 0.162, 0.67, z + 0.19, vinyl); }
    box(-0.02, 0.1, -w * 0.9, 0.1, S.F + 0.01, w * 0.9, [0.8, 0.8, 0.77]); box(-0.1, S.F - 0.13, 0.18, -0.02, S.F + 0.02, 0.66, [0.14, 0.14, 0.15]);                                  // bulkhead and the black dash
    for (const [z, r] of [[0.3, 0.035], [0.54, 0.035]]) cyl(-0.106, S.F - 0.05, z, r, 0.007, [0.75, 0.74, 0.68], 10, 'x');                                                       // two dials
    box(-L * 0.3, 0.1, -w * 0.78, -L * 0.24, 0.32, -w * 0.4, [0.5, 0.11, 0.09]); cyl(-L * 0.27, 0.32, -w * 0.6, 0.035, 0.035, [0.1, 0.1, 0.1]);   // the red petrol can
    for (let k = 0; k < 3; k++) torusY(-L * 0.265, 0.115 + k * 0.022, w * 0.55, 0.15 - k * 0.012, 0.014, [0.62, 0.57, 0.45]);                                                       // a line coiled down
    box(-L * 0.38, S.F - 0.12, w * 0.84, -L * 0.1, S.F - 0.09, w * 0.84 + 0.03, teak); box(-L * 0.42, S.F - 0.16, w * 0.83, -L * 0.38, S.F - 0.03, w * 0.83 + 0.02, teak);        // the paddle on its hooks
    for (let k = 0; k < 10; k++) { const s0 = 0.5 + 0.05 / L + (0.485 - 0.05 / L) * k / 10, s1 = 0.5 + 0.05 / L + (0.485 - 0.05 / L) * (k + 1) / 10, y = S.F + 0.02, h = q => Math.max(0.01, half(q) - 0.02), x0 = L * (s0 - 0.5), x1 = L * (s1 - 0.5);   // foredeck, narrowing with the bow
      quad([x0, y, -h(s0)], [x0, y, h(s0)], [x1, y, h(s1)], [x1, y, -h(s1)], [0.9, 0.9, 0.88]); if (!k) quad([x0, y - 0.07, -h(s0)], [x0, y - 0.07, h(s0)], [x0, y, h(s0)], [x0, y, -h(s0)], [0.74, 0.74, 0.72]); }
    { const al = [0.62, 0.63, 0.62], zz = w * 0.86, y0 = S.F + 0.02, y1 = S.F + 0.36; box(0.1, y0, -zz, 0.13, y0 + 0.03, zz, al); box(0.1, y1, -zz, 0.13, y1 + 0.025, zz, al); for (const z of [-zz, -0.012, zz - 0.025]) box(0.1, y0, z, 0.13, y1, z + 0.025, al);   // the windscreen's thin frame
      for (const sd of [1, -1]) { const a = sd * zz, b = a - sd * 0.02; box(-0.2, y0, Math.min(a, b), 0.1, y0 + 0.02, Math.max(a, b), al); quad([0.1, y1 + 0.02, a], [0.1, y1, a], [-0.2, y0, a], [-0.2, y0 + 0.02, a], al); quad([0.1, y1, a], [0.1, y1 + 0.02, a], [-0.2, y0 + 0.02, a], [-0.2, y0, a], al); } }   // its stays
    GP.push(...wind(0.115, S.F + 0.05, w * 0.84, 0.31));
    box(-L * 0.49, 0.28, -w * 0.78, -L * 0.42, 0.36, w * 0.78, [0.8, 0.8, 0.77]);                        // the motor well's lid
    // the outboard: a clamp on the transom, the leg, a rounded cowl with its band, the cavitation plate and propeller under water
    { const xo = -L * 0.5, dk = [0.16, 0.17, 0.18], gr = [0.36, 0.375, 0.39], sect = [[0.5, 0.16, 0.1], [0.54, 0.2, 0.13], [0.66, 0.215, 0.14], [0.68, 0.21, 0.136], [0.78, 0.19, 0.12], [0.84, 0.13, 0.08], [0.855, 0.05, 0.03]], xc = xo - 0.17;
      box(xo - 0.05, 0.3, -0.09, xo + 0.05, S.F + 0.04, 0.09, dk); for (const z of [-0.06, 0.06]) { cyl(xo + 0.05, S.F - 0.1, z, 0.012, 0.07, gr, 6, 'x'); box(xo + 0.115, S.F - 0.115, z - 0.03, xo + 0.125, S.F - 0.085, z + 0.03, gr); }   // clamp screws
      box(xo - 0.24, -0.42, -0.035, xo - 0.1, 0.5, 0.035, dk); box(xo - 0.27, 0.2, -0.05, xo - 0.05, 0.5, 0.05, dk); box(xo - 0.33, -0.28, -0.1, xo - 0.07, -0.265, 0.1, dk); cyl(xo - 0.32, -0.38, 0, 0.045, 0.26, dk, 8, 'x');
      for (let k = 0; k + 1 < sect.length; k++) for (let q = 0; q < 12; q++) { const p = (i, m) => { const a = 6.28319 * m / 12, [y, rx, rz] = sect[i], c = Math.cos(a), v = Math.sin(a); return [xc + rx * Math.sign(c) * Math.pow(Math.abs(c), 0.7), y, rz * Math.sign(v) * Math.pow(Math.abs(v), 0.7)]; }, a = p(k, q), b = p(k, q + 1), d = p(k + 1, q + 1), e = p(k + 1, q), sh = 0.78 + 0.22 * Math.sin(6.28319 * (q + 0.5) / 12 + 0.7), c = k === 2 ? [0.72, 0.72, 0.7] : k < 2 ? dk : gr; quad(a, e, d, b, c.map(v => v * sh * (0.9 + 0.05 * k))); }
      box(xo - 0.36, 0.7, -0.03, xo - 0.33, 0.74, 0.03, dk); }
    // the wheel: a rim on three spokes, tilted to the helmsman, on the starboard seat's side
    { const cx = -0.17, cy = S.F + 0.07, cz = 0.42, R = 0.155, tl = 0.45, pt = (a, r, o) => [cx - Math.sin(tl) * r * Math.sin(a) * -1 - o, cy + Math.cos(tl) * r * Math.sin(a), cz + r * Math.cos(a)];
      for (let k = 0; k < 14; k++) { const a = 6.28319 * k / 14, b = 6.28319 * (k + 1) / 14; for (const [r0, o0, r1, o1] of [[R - 0.012, 0, R, 0.012], [R, 0.012, R + 0.012, 0], [R + 0.012, 0, R, -0.012], [R, -0.012, R - 0.012, 0]]) { quad(pt(a, r0, o0), pt(b, r0, o0), pt(b, r1, o1), pt(a, r1, o1), [0.1, 0.1, 0.1]); quad(pt(b, r0, o0), pt(a, r0, o0), pt(a, r1, o1), pt(b, r1, o1), [0.1, 0.1, 0.1]); } }
      for (const a of [1.57, 3.66, 5.76]) { const n = [-Math.sin(a) * 0.011, Math.cos(a) * 0.011], f = (r, e) => { const q = pt(a, r, 0.004); return [q[0], q[1] + n[1] * e, q[2] + n[0] * e]; }; quad(f(0, 1), f(R, 1), f(R, -1), f(0, -1), [0.6, 0.6, 0.6]); quad(f(0, -1), f(R, -1), f(R, 1), f(0, 1), [0.6, 0.6, 0.6]); }
      cyl(cx, cy - 0.01, cz, 0.022, 0.16, [0.12, 0.12, 0.12], 8, 'x'); }
    cleats.push([L * 0.47, S.F + S.sheer * 1.2, 0], [-L * 0.47, S.F + 0.02, -w * 0.72]);   // (the stern line clear of the motor, on the wharf's side)
  } else if (K === 'cruiser') {
    // a hire cruiser (a 9 m canal holiday boat): deck, the long cabin with its window band, the open steering position
    // aft under a blue bimini, guard rails, blue fenders, a bicycle on the roof, the tricolour on the stern
    const w = W - 0.08, white = [0.9, 0.9, 0.88], deck = [0.72, 0.71, 0.66], blue = [0.13, 0.3, 0.6], grey = [0.55, 0.56, 0.57], steel = [0.78, 0.79, 0.8];
    for (let i = 0; i < N; i++) { const a = sec(i / N, M), b = sec((i + 1) / N, M); quad([a[0], a[1] - 0.01, -a[2]], [b[0], b[1] - 0.01, -b[2]], [b[0], b[1] - 0.01, b[2]], [a[0], a[1] - 0.01, a[2]], deck); }
    const c0 = -L * 0.3, c1 = L * 0.26, cw = w - 0.22, ct = S.F + 1.02;
    box(c0, S.F, -cw, c1, ct, cw, white);                                                                   // cabin
    box(c0 - 0.06, ct, -cw - 0.07, c1 + 0.08, ct + 0.06, cw + 0.07, [0.8, 0.8, 0.78]);                       // its roof
    box(c0, S.F + 0.08, -cw - 0.005, c1, S.F + 0.16, cw + 0.005, blue);                                        // a blue band low on the cabin
    for (let k = 0; k < 5; k++) for (const sd of [1, -1]) pane('z', c0 + 0.35 + k * 0.98, S.F + 0.45, 0.66, 0.38, sd * cw, sd, [0.5, 0.51, 0.52]);
    for (const u of [-cw * 0.85, 0.04]) pane('x', u, S.F + 0.5, cw * 0.85 - 0.04, 0.35, c1, 1, [0.5, 0.51, 0.52], null);                                                // front windows
    box(c0 + 0.4, ct + 0.06, -0.35, c0 + 1.1, ct + 0.14, 0.35, grey);                                         // a hatch on the roof
    // the steering position aft: console, wheel, seat bench; a blue bimini on four steel posts
    box(-L * 0.47, S.F - 0.02, -w + 0.05, c0, S.F + 0.02, w - 0.05, [0.62, 0.5, 0.36]);                        // teak cockpit sole
    box(c0 - 0.5, S.F, 0.15, c0 - 0.05, S.F + 0.95, 0.75, white); cyl(c0 - 0.5, S.F + 0.95, 0.45, 0.2, 0.03, [0.12, 0.12, 0.12], 10, 'x');   // console, wheel
    box(-L * 0.48, S.F, -w + 0.1, -L * 0.4, S.F + 0.42, w - 0.1, white);                                       // the stern seat
    for (const [x, z] of [[-L * 0.48, -w + 0.12], [-L * 0.48, w - 0.12], [c0 - 0.05, -w + 0.12], [c0 - 0.05, w - 0.12]]) box(x - 0.02, S.F, z - 0.02, x + 0.02, S.F + 1.92, z + 0.02, steel);
    box(-L * 0.49, S.F + 1.92, -w + 0.05, c0, S.F + 1.98, w - 0.05, blue);
    // guard rails on the foredeck and round the stern, stanchions every 0.8 m
    for (const sd of [1, -1]) {
      for (let x = c1 + 0.3; x < L * 0.44; x += 0.8) { const s = x / L + 0.5, z = sd * (half(s) - 0.1); box(x - 0.015, sheerY(s), z - 0.015, x + 0.015, sheerY(s) + 0.55, z + 0.015, steel); }
      box(c1 + 0.3, S.F + 0.62, sd * (w - 0.12) - 0.015, L * 0.4, S.F + 0.65, sd * (w - 0.12) + 0.015, steel);
      for (let k = 0; k < 3; k++) cyl(-L * 0.18 + k * L * 0.22, S.F - 0.55, sd * (W + 0.09), 0.09, 0.5, blue, 8);   // fenders
      box(-L * 0.18, S.F - 0.06, sd * (W + 0.01) - 0.01, L * 0.26, S.F - 0.04, sd * (W + 0.03), [0.4, 0.28, 0.16]);   // a rubbing strake
    }
    box(L * 0.42, S.F + 0.05, -0.1, L * 0.45, S.F + 0.35, 0.1, [0.2, 0.2, 0.2]);                                 // bow bitts
    // a bicycle strapped on the roof
    const by = ct + 0.06 + 0.34, bk = [0.65, 0.12, 0.1];
    torus(c0 + 1.6, by, 0.25, 0.3, 0.02, [0.12, 0.12, 0.12], 12, 4); torus(c0 + 2.65, by, 0.25, 0.3, 0.02, [0.12, 0.12, 0.12], 12, 4);
    box(c0 + 1.6, by - 0.01, 0.235, c0 + 2.65, by + 0.02, 0.265, bk); box(c0 + 2.0, by, 0.235, c0 + 2.04, by + 0.42, 0.265, bk); box(c0 + 2.0, by + 0.4, 0.235, c0 + 2.6, by + 0.43, 0.265, bk);
    box(c0 + 1.95, by + 0.45, 0.2, c0 + 2.12, by + 0.48, 0.3, [0.1, 0.1, 0.1]); box(c0 + 2.58, by + 0.5, 0.12, c0 + 2.62, by + 0.53, 0.38, [0.1, 0.1, 0.1]);
    box(-L * 0.5 - 0.02, S.F, -0.02, -L * 0.5 + 0.02, S.F + 1.3, 0.02, steel);                                    // ensign staff and tricolour
    cleats.push([L * 0.44, S.F + 0.2, 0], [-L * 0.46, S.F + 0.2, 0]);
  } else {
    // the barge: deck, a hold under hatch boards, wheelhouse aft, the living cabin, a dinghy-tyre fender row, the tricolour
    const w = W - 0.08, deck = [0.4, 0.33, 0.25], green = [0.18, 0.32, 0.22], cream = [0.86, 0.82, 0.7], varnish = [0.55, 0.36, 0.18];
    for (let i = 0; i < N; i++) { const a = sec(i / N, M), b = sec((i + 1) / N, M); quad([a[0], a[1] - 0.01, -a[2]], [b[0], b[1] - 0.01, -b[2]], [b[0], b[1] - 0.01, b[2]], [a[0], a[1] - 0.01, a[2]], deck); }
    // the hold: steel coaming with stiffeners, cambered hatch covers each with its rib and lifting rings, a gangplank and two boathooks lying on them
    const hz = w * 0.8, h0 = -L * 0.12, h1 = L * 0.36, coam = [0.2, 0.25, 0.24], hy = S.F + 0.52;
    box(h0, S.F, -hz, h1, hy, hz, coam); for (let x = h0 + 0.4; x < h1; x += 0.8) for (const sd of [1, -1]) box(x - 0.025, S.F, sd * hz - 0.03, x + 0.025, hy - 0.03, sd * hz + 0.03, coam.map(v => v * 1.25));
    for (let k = 0, n = 12, cw = (h1 - h0) / n; k < n; k++) { const x0 = h0 + k * cw + 0.01, x1 = x0 + cw - 0.02, t = 0.88 + 0.2 * Math.abs(Math.sin(k * 12.9)), c = [0.4, 0.41, 0.38].map(v => v * t), ys = [0, 0.08, 0.11, 0.08, 0], zs = [-1, -0.5, 0, 0.5, 1].map(v => v * (hz + 0.06));
      for (let q = 0; q < 4; q++) { quad([x0, hy + ys[q], zs[q]], [x0, hy + ys[q + 1], zs[q + 1]], [x1, hy + ys[q + 1], zs[q + 1]], [x1, hy + ys[q], zs[q]], c.map(v => v * [0.92, 1, 1, 0.92][q]));
        quad([x1 - 0.05, hy + ys[q] + 0.035, zs[q]], [x1 - 0.05, hy + ys[q + 1] + 0.035, zs[q + 1]], [x1 + 0.02, hy + ys[q + 1] + 0.035, zs[q + 1]], [x1 + 0.02, hy + ys[q] + 0.035, zs[q]], c.map(v => v * 1.12)); quad([x1 - 0.05, hy + ys[q], zs[q]], [x1 - 0.05, hy + ys[q + 1], zs[q + 1]], [x1 - 0.05, hy + ys[q + 1] + 0.035, zs[q + 1]], [x1 - 0.05, hy + ys[q] + 0.035, zs[q]], c.map(v => v * 0.7)); }
      for (const sd of [1, -1]) { box(x0, hy - 0.05, sd * (hz + 0.06) - 0.01, x1, hy, sd * (hz + 0.06) + 0.01, c.map(v => v * 0.75)); box((x0 + x1) / 2 - 0.05, hy + 0.085, sd * hz * 0.6 - 0.02, (x0 + x1) / 2 + 0.05, hy + 0.1, sd * hz * 0.6 + 0.02, [0.12, 0.12, 0.12]); } }
    box(h0 + 0.7, hy + 0.13, 0.12, h0 + 4.1, hy + 0.17, 0.5, [0.55, 0.44, 0.3]); for (let x = h0 + 0.9; x < h0 + 4; x += 0.35) box(x, hy + 0.17, 0.14, x + 0.04, hy + 0.19, 0.48, [0.42, 0.33, 0.22]);
    for (const z of [-0.3, -0.42]) { box(h0 + 0.5, hy + 0.13, z - 0.02, h0 + 4.6, hy + 0.165, z + 0.02, [0.6, 0.5, 0.34]); box(h0 + 4.6, hy + 0.125, z - 0.03, h0 + 4.75, hy + 0.17, z + 0.03, [0.15, 0.15, 0.15]); }
    // the living cabin: panelled sides under a cambered cream roof with a grab rail, windows in white frames, the after door
    const cz = w * 0.86, ca = -L * 0.46, cb = -L * 0.17, cy = S.F + 1.15;
    box(ca, S.F, -cz, cb, cy, cz, green); for (const sd of [1, -1]) { box(ca, S.F, sd * cz - 0.015, cb, S.F + 0.12, sd * cz + 0.015, green.map(v => v * 0.7)); box(ca, cy - 0.3, sd * cz - 0.012, cb, cy - 0.27, sd * cz + 0.012, cream);
      for (let k = 0; k < 3; k++) pane('z', ca + 0.45 + k * 1.3, S.F + 0.34, 0.66, 0.42, sd * cz, sd, cream);
      box(ca + 0.3, cy + 0.12, sd * cz * 0.72 - 0.015, cb - 0.2, cy + 0.15, sd * cz * 0.72 + 0.015, varnish); for (let x = ca + 0.35; x < cb - 0.2; x += 0.8) box(x, cy + 0.04, sd * cz * 0.72 - 0.015, x + 0.03, cy + 0.12, sd * cz * 0.72 + 0.015, varnish); }
    { const zs = [-1, -0.5, 0, 0.5, 1].map(v => v * (cz + 0.07)), ys = [0, 0.045, 0.06, 0.045, 0]; for (let q = 0; q < 4; q++) quad([ca - 0.1, cy + 0.05 + ys[q], zs[q]], [ca - 0.1, cy + 0.05 + ys[q + 1], zs[q + 1]], [cb + 0.1, cy + 0.05 + ys[q + 1], zs[q + 1]], [cb + 0.1, cy + 0.05 + ys[q], zs[q]], cream); box(ca - 0.1, cy, -cz - 0.07, cb + 0.1, cy + 0.05, cz + 0.07, cream.map(v => v * 0.86)); }
    box(ca - 0.02, S.F + 0.02, -0.3, ca, S.F + 1.02, 0.3, varnish); box(ca - 0.03, S.F + 0.5, 0.2, ca - 0.02, S.F + 0.56, 0.24, [0.7, 0.58, 0.25]);
    // the varnished wheelhouse: tongue and groove below, windows all round, a cream roof with a lamp
    const wa = -L * 0.25, wb = -L * 0.13, wz = w * 0.6, wy = cy + 0.05;
    box(wa, wy, -wz, wb, wy + 1.15, wz, varnish); for (const sd of [1, -1]) { for (let x = wa + 0.12; x < wb; x += 0.12) box(x - 0.005, wy + 0.08, sd * wz - 0.004, x + 0.005, wy + 0.45, sd * wz + 0.004, varnish.map(v => v * 0.6)); for (const k of [0, 1]) pane('z', wa + 0.1 + k * 0.85, wy + 0.55, 0.72, 0.46, sd * wz, sd, varnish.map(v => v * 1.35), null); }
    for (const [x, sd] of [[wb, 1], [wa, -1]]) for (const u of [-wz * 0.88, 0.05]) pane('x', u, wy + 0.55, wz * 0.88 - 0.05, 0.46, x, sd, varnish.map(v => v * 1.35), null);
    box(wa - 0.1, wy + 1.15, -wz - 0.1, wb + 0.14, wy + 1.21, wz + 0.1, cream); box(wa - 0.02, wy + 1.21, -wz - 0.02, wb + 0.04, wy + 1.24, wz + 0.02, cream.map(v => v * 0.95)); cyl(wb - 0.1, wy + 1.24, 0, 0.07, 0.16, [0.25, 0.26, 0.27], 8);
    // on the foredeck: the anchor windlass (cheeks, drum with its chain, crank wheel), bitts port and starboard, a scuttle
    { const x = L * 0.41, y = S.F + 0.1, ir = [0.17, 0.18, 0.19]; for (const z of [-0.32, 0.27]) box(x - 0.2, y, z, x + 0.2, y + 0.42, z + 0.05, ir); cyl(x, y + 0.3, -0.27, 0.1, 0.54, [0.3, 0.26, 0.22], 8, 'z'); cyl(x, y + 0.3, 0.32, 0.19, 0.03, ir, 10, 'z'); box(x + 0.1, y, -0.05, L * 0.485, y + 0.05, 0.05, [0.24, 0.2, 0.17]); }
    for (const sd of [1, -1]) { bitts(L * 0.38, sd * w * 0.68, S.F); bitts(-L * 0.485 + 0.32, sd * w * 0.5, S.F); }
    cyl(-L * 0.36, S.F + 1.22, -w * 0.4, 0.06, 0.5, [0.1, 0.1, 0.1], 8); cyl(-L * 0.36, S.F + 1.72, -w * 0.4, 0.1, 0.06, [0.14, 0.14, 0.14], 8);                                      // stove chimney
    for (let k = 0; k < 5; k++) { const x = -L * 0.44 + k * 0.5; box(x, S.F + 1.22, w * 0.6, x + 0.3, S.F + 1.42, w * 0.8, [0.58, 0.3, 0.18]);   // flower boxes
      for (let f = 0; f < 4; f++) box(x + 0.03 + f * 0.07, S.F + 1.42, w * 0.66, x + 0.08 + f * 0.07, S.F + 1.52 + (f % 2) * 0.04, w * 0.74, f % 3 ? [0.75, 0.12, 0.14] : [0.25, 0.45, 0.2]); }
    for (let k = 0; k < 6; k++) for (const sd of [1, -1]) torus(-L * 0.35 + k * L * 0.15, S.F - 0.35, sd * (W + 0.07), 0.22, 0.07, [0.1, 0.1, 0.11]);   // tyre fenders
    box(-L * 0.5 - 0.02, S.F, -0.02, -L * 0.5 + 0.02, S.F + 1.6, 0.02, [0.8, 0.8, 0.8]);                           // ensign staff and tricolour
    cleats.push([L * 0.44, S.F + 0.3, W - 0.2], [-L * 0.44, S.F + 0.3, W - 0.2]);
  }
  function wind(x, y0, w, h) { return [x, y0, -w, x, y0, w, x, y0 + h, w, x, y0, -w, x, y0 + h, w, x, y0 + h, -w]; }
  function side(x0, y0, z, w, h, sd) { const a = [x0, y0, z], b = [x0 + w, y0, z], c = [x0 + w, y0 + h, z], d = [x0, y0 + h, z]; return sd > 0 ? [...a, ...b, ...c, ...a, ...c, ...d] : [...b, ...a, ...d, ...b, ...d, ...c]; }
  const hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hull.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); hull.computeVertexNormals();
  let glass = null; if (GP.length) { glass = new THREE.BufferGeometry(); glass.setAttribute('position', new THREE.Float32BufferAttribute(GP, 3)); glass.computeVertexNormals(); }
  let well = null;                                            // the lid over the water inside an open hull, its rim within the thickness of the planking
  if (S.inside) { const yw = 0.1, v = [], st = []; for (let i = 0; i <= N * 2; i++) { const s = i / (N * 2), yg = sheerY(s), yk = keel(s); if (yk > yw - 0.02) continue; const a = Math.acos((yg - yw) / (yg - yk)), z = Math.max(0.01, half(s) - 0.012) * Math.pow(Math.sin(a), S.flat); st.push([L * (s - 0.5), z]); }
    for (let i = 0; i + 1 < st.length; i++) { const [x0, z0] = st[i], [x1, z1] = st[i + 1]; v.push(x0, yw, -z0, x0, yw, z0, x1, yw, z1, x0, yw, -z0, x1, yw, z1, x1, yw, -z1); }
    well = new THREE.BufferGeometry(); well.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); }
  return { hull, glass, cleats, well, F: S.F, ensign: K === 'barge' ? [-L * 0.5, S.F + 1.58, 0, 0.75] : K === 'cruiser' ? [-L * 0.5, S.F + 1.28, 0, 0.6] : null };
}
