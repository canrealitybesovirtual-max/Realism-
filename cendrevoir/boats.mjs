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
  const mat = addDetail(THREE, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 3, 0.9, 0.6);   // painted planking (CC0 scan)
  const glass = new THREE.MeshPhongMaterial({ color: 0x1d2a30, specular: 0x8899a0, shininess: 80, transparent: true, opacity: 0.85 });
  // an open hull floats with its floor below the water line, and the canal is one flat sheet: a lid that writes only depth,
  // 10 cm over the water inside the hull, keeps the sheet, its rain rings and the drops' crowns out of the boat
  const wellM = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const ropeM = new THREE.LineBasicMaterial({ color: 0xcfc6a8 }), ROPE = new THREE.Color(0xcfc6a8);
  const ROPE_P = new Float32Array(64 * 60), ROPE_A = new THREE.BufferAttribute(ROPE_P, 3), ropeG = new THREE.BufferGeometry(); ropeG.setAttribute('position', ROPE_A);
  const ropeL = new THREE.LineSegments(ropeG, ropeM); ropeL.frustumCulled = false; scene.add(ropeL); let ropeN = 0;   // unlit lines: tinted by the light each frame (light())
  for (const B of P.BOATS) {
    const geo = buildBoat(THREE, B), g = new THREE.Group();
    const m = new THREE.Mesh(geo.hull, mat); m.castShadow = true; m.receiveShadow = true; g.add(m);
    if (geo.glass) g.add(new THREE.Mesh(geo.glass, glass));
    if (geo.well) { const w = new THREE.Mesh(geo.well, wellM); w.renderOrder = 1; g.add(w); }   // after everything solid, before the canal (it is see-through, so three draws it later)
    g.rotation.order = 'YXZ'; g.rotation.y = B.dir > 0 ? 0 : Math.PI; g.position.set(B.x, Y, B.z); scene.add(g);
    // mooring lines: from the cleats (local, x along the boat) to the bollard heads, each sagging
    const lines = (B.lines || []).map(([bx, sd], k) => {
      const bol = [bx, -3.2 + 0.4, sd * (P.CANAL.water + 0.45)], c0 = geo.cleats[k % geo.cleats.length], cleat = [c0[0], c0[1], Math.abs(c0[2]) * sd * B.dir];
      const off = ropeN++ * 60, pts = ROPE_P.subarray(off, off + 60);      // 10 segments in the shared rope buffer (one draw for all lines)
      const lg = { attributes: { position: ROPE_A }, setDrawRange: () => { pts.fill(0); ROPE_A.needsUpdate = true; } }; return { bol, cleat, pts, lg };
    });
    list.push({ B, g, lines, x: B.x, z: B.z, yaw: g.rotation.y, len: B.len, beam: B.beam, F: geo.F, ph: (B.x * 0.37) % 6.28, heave: 0, free: false });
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
      L.lg.attributes.position.needsUpdate = true;
    }
  }
  // the lines are unlit (1 px), so the day sets their shade: hemp in daylight, dark in the night and the fog
  function light(k) { ropeM.color.copy(ROPE).multiplyScalar(Math.max(0.06, Math.min(1, k))); }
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
  const paint = (p) => { const y = p[1], yg = sheerY(p[0] / L + 0.5); return y < -0.02 ? anti : y < 0.06 ? S.boot : yg - y < 0.08 ? S.stripe : S.top; };
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) for (const sd of [1, -1]) {
    const f = (ii, jj, o = 0) => { const p = sec(ii / N, jj, o); return [p[0], p[1], sd * p[2]]; };
    const a = f(i, j), b = f(i + 1, j), c = f(i + 1, j + 1), d = f(i, j + 1);
    if (sd > 0) quad(a, b, c, d, paint); else quad(b, a, d, c, paint);
    if (S.inside) { const o = 0.025, a2 = f(i, j, o), b2 = f(i + 1, j, o), c2 = f(i + 1, j + 1, o), d2 = f(i, j + 1, o); const ic = S.inside.map(v => v * (0.75 + 0.25 * j / M)); if (sd > 0) quad(b2, a2, d2, c2, ic); else quad(a2, b2, c2, d2, ic); }
  }
  // transom (and gunwale cap)
  if (S.tr > 0) for (let j = 0; j < M; j++) { const a = sec(0, j), b = sec(0, j + 1); quad([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1], -b[2]], [a[0], a[1], -a[2]], paint); }
  if (S.inside) for (let j = 0; j < M; j++) { const a = sec(1, j), b = sec(1, j + 1), k = S.stripe.map(v => v * 0.85); quad([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1], -b[2]], [a[0], a[1], -a[2]], k); }   // the stem closes the bow
  const rail = S.inside ? S.stripe : [0.3, 0.3, 0.3];
  for (let i = 0; i < N; i++) for (const sd of [1, -1]) { const a = sec(i / N, M), b = sec((i + 1) / N, M); box(Math.min(a[0], b[0]), a[1] - 0.02, sd * a[2] - 0.035, Math.max(a[0], b[0]), a[1] + 0.025, sd * a[2] + 0.035, rail.map(v => v * 0.9)); }
  const cleats = [];
  if (K === 'row' || K === 'skiff') {
    const wood = [0.62, 0.47, 0.28], n = K === 'row' ? 3 : 2;
    for (let k = 0; k < n; k++) { const s = 0.22 + k * (0.56 / Math.max(1, n - 1)), x = L * (s - 0.5), w = half(s) - 0.04; box(x - 0.11, S.F - 0.17, -w, x + 0.11, S.F - 0.14, w, wood); }   // thwarts
    box(-L * 0.5 + 0.05, -0.12, -0.35, L * 0.3, -0.1, 0.35, wood.map(v => v * 0.8));     // floorboards
    for (const sd of [1, -1]) { box(L * 0.02 - 0.03, S.F - 0.02, sd * (W - 0.02) - 0.03, L * 0.02 + 0.03, S.F + 0.06, sd * (W - 0.02) + 0.03, [0.6, 0.55, 0.45]);   // rowlocks
      if (!B.hire) box(-L * 0.3, S.F - 0.16, sd * 0.25, L * 0.32, S.F - 0.13, sd * 0.25 + 0.06, wood.map(v => v * 1.1)); }       // oars, shipped (the hire boat's are in its rowlocks)
    cleats.push([L * 0.5 - 0.15, S.F + S.sheer, 0], [-L * 0.5 + 0.1, S.F, 0]);
  } else if (K === 'launch') {
    const w = W - 0.12, seat = [0.75, 0.72, 0.66];
    box(-L * 0.4, 0.05, -w, -L * 0.05, 0.12, w, [0.55, 0.45, 0.32]);                                       // cockpit sole
    box(-L * 0.42, 0.12, -w, -L * 0.3, 0.42, w, seat); box(-L * 0.12, 0.12, -w * 0.9, 0.05, 0.4, w * 0.9, seat);   // seats
    for (let k = 0; k < 10; k++) { const s0 = 0.5 + 0.05 / L + (0.485 - 0.05 / L) * k / 10, s1 = 0.5 + 0.05 / L + (0.485 - 0.05 / L) * (k + 1) / 10, y = S.F + 0.02, h = q => Math.max(0.01, half(q) - 0.02), x0 = L * (s0 - 0.5), x1 = L * (s1 - 0.5);   // foredeck, narrowing with the bow
      quad([x0, y, -h(s0)], [x0, y, h(s0)], [x1, y, h(s1)], [x1, y, -h(s1)], [0.9, 0.9, 0.88]); if (!k) quad([x0, y - 0.07, -h(s0)], [x0, y - 0.07, h(s0)], [x0, y, h(s0)], [x0, y, -h(s0)], [0.74, 0.74, 0.72]); }
    box(0.08, S.F, -w * 0.85, 0.12, S.F + 0.34, w * 0.85, [0.85, 0.86, 0.85]);                                // windscreen frame
    GP.push(...wind(0.1, S.F + 0.02, w * 0.8, 0.3));
    box(-L * 0.5 - 0.28, -0.4, -0.12, -L * 0.5 + 0.05, 0.62, 0.12, [0.25, 0.27, 0.3]);                       // the outboard
    box(-L * 0.5 - 0.3, 0.45, -0.16, -L * 0.5 + 0.1, 0.78, 0.16, [0.5, 0.52, 0.55]);
    cyl(-L * 0.08, S.F + 0.02, 0, 0.13, 0.04, [0.1, 0.1, 0.1], 10, 'x');                                     // the wheel, on the console
    cleats.push([L * 0.47, S.F + S.sheer * 1.2, 0], [-L * 0.47, S.F, 0]);
  } else if (K === 'cruiser') {
    // a hire cruiser (a 9 m canal holiday boat): deck, the long cabin with its window band, the open steering position
    // aft under a blue bimini, guard rails, blue fenders, a bicycle on the roof, the tricolour on the stern
    const w = W - 0.08, white = [0.9, 0.9, 0.88], deck = [0.72, 0.71, 0.66], blue = [0.13, 0.3, 0.6], grey = [0.55, 0.56, 0.57], steel = [0.78, 0.79, 0.8];
    for (let i = 0; i < N; i++) { const a = sec(i / N, M), b = sec((i + 1) / N, M); quad([a[0], a[1] - 0.01, -a[2]], [b[0], b[1] - 0.01, -b[2]], [b[0], b[1] - 0.01, b[2]], [a[0], a[1] - 0.01, a[2]], deck); }
    const c0 = -L * 0.3, c1 = L * 0.26, cw = w - 0.22, ct = S.F + 1.02;
    box(c0, S.F, -cw, c1, ct, cw, white);                                                                   // cabin
    box(c0 - 0.06, ct, -cw - 0.07, c1 + 0.08, ct + 0.06, cw + 0.07, [0.8, 0.8, 0.78]);                       // its roof
    box(c0, S.F + 0.08, -cw - 0.005, c1, S.F + 0.16, cw + 0.005, blue);                                        // a blue band low on the cabin
    for (let k = 0; k < 5; k++) for (const sd of [1, -1]) GP.push(...side(c0 + 0.35 + k * 0.98, S.F + 0.45, sd * (cw + 0.006), 0.66, 0.38, sd));
    GP.push(...wind(c1 + 0.006, S.F + 0.5, cw * 0.85, 0.35));                                                // front windows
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
    box(-L * 0.5 - 0.55, S.F + 0.9, -0.004, -L * 0.5 - 0.37, S.F + 1.24, 0.004, [0.12, 0.2, 0.55]);
    box(-L * 0.5 - 0.37, S.F + 0.9, -0.004, -L * 0.5 - 0.19, S.F + 1.24, 0.004, [0.92, 0.92, 0.9]);
    box(-L * 0.5 - 0.19, S.F + 0.9, -0.004, -L * 0.5 - 0.01, S.F + 1.24, 0.004, [0.8, 0.15, 0.15]);
    cleats.push([L * 0.44, S.F + 0.2, 0], [-L * 0.46, S.F + 0.2, 0]);
  } else {
    // the barge: deck, a hold under hatch boards, wheelhouse aft, the living cabin, a dinghy-tyre fender row, the tricolour
    const w = W - 0.08, deck = [0.4, 0.33, 0.25], green = [0.18, 0.32, 0.22], cream = [0.86, 0.82, 0.7], varnish = [0.55, 0.36, 0.18];
    for (let i = 0; i < N; i++) { const a = sec(i / N, M), b = sec((i + 1) / N, M); quad([a[0], a[1] - 0.01, -a[2]], [b[0], b[1] - 0.01, -b[2]], [b[0], b[1] - 0.01, b[2]], [a[0], a[1] - 0.01, a[2]], deck); }
    box(-L * 0.12, S.F, -w * 0.82, L * 0.36, S.F + 0.55, w * 0.82, [0.38, 0.4, 0.42]);                          // hold coaming
    for (let k = 0; k < 9; k++) { const x0 = -L * 0.12 + k * (L * 0.48 / 9); box(x0 + 0.02, S.F + 0.55, -w * 0.86, x0 + L * 0.48 / 9 - 0.02, S.F + 0.62, w * 0.86, [0.52, 0.5, 0.45].map(v => v * (0.9 + 0.1 * (k % 2)))); }
    box(-L * 0.46, S.F, -w * 0.88, -L * 0.17, S.F + 1.15, w * 0.88, green);                                   // living cabin
    box(-L * 0.47, S.F + 1.15, -w * 0.93, -L * 0.16, S.F + 1.22, w * 0.93, cream);                             // its roof
    for (let k = 0; k < 3; k++) for (const sd of [1, -1]) GP.push(...side(-L * 0.42 + k * 1.15, S.F + 0.55, sd * (w * 0.88 + 0.005), 0.6, 0.4, sd));
    box(-L * 0.25, S.F + 1.22, -w * 0.62, -L * 0.13, S.F + 2.35, w * 0.62, varnish);                           // wheelhouse
    box(-L * 0.26, S.F + 2.35, -w * 0.7, -L * 0.12, S.F + 2.45, w * 0.7, cream);
    GP.push(...wind(-L * 0.13 + 0.005, S.F + 1.75, w * 0.55, 0.5));
    for (const sd of [1, -1]) GP.push(...side(-L * 0.22, S.F + 1.75, sd * (w * 0.62 + 0.005), 0.9, 0.5, sd));
    cyl(-L * 0.36, S.F + 1.22, -w * 0.4, 0.07, 0.6, [0.08, 0.08, 0.08], 8);                                      // stove chimney
    for (let k = 0; k < 5; k++) { const x = -L * 0.44 + k * 0.5; box(x, S.F + 1.22, w * 0.6, x + 0.3, S.F + 1.42, w * 0.8, [0.58, 0.3, 0.18]);   // flower boxes
      for (let f = 0; f < 4; f++) box(x + 0.03 + f * 0.07, S.F + 1.42, w * 0.66, x + 0.08 + f * 0.07, S.F + 1.52 + (f % 2) * 0.04, w * 0.74, f % 3 ? [0.75, 0.12, 0.14] : [0.25, 0.45, 0.2]); }
    for (let k = 0; k < 6; k++) for (const sd of [1, -1]) torus(-L * 0.35 + k * L * 0.15, S.F - 0.35, sd * (W + 0.07), 0.22, 0.07, [0.1, 0.1, 0.11]);   // tyre fenders
    box(-L * 0.5 - 0.02, S.F, -0.02, -L * 0.5 + 0.02, S.F + 1.6, 0.02, [0.8, 0.8, 0.8]);                           // ensign staff and tricolour
    box(-L * 0.5 - 0.7, S.F + 1.15, -0.004, -L * 0.5 - 0.47, S.F + 1.55, 0.004, [0.12, 0.2, 0.55]);
    box(-L * 0.5 - 0.47, S.F + 1.15, -0.004, -L * 0.5 - 0.24, S.F + 1.55, 0.004, [0.92, 0.92, 0.9]);
    box(-L * 0.5 - 0.24, S.F + 1.15, -0.004, -L * 0.5 - 0.01, S.F + 1.55, 0.004, [0.8, 0.15, 0.15]);
    box(L * 0.42, S.F + 0.1, -0.12, L * 0.46, S.F + 0.45, 0.12, [0.15, 0.15, 0.15]);                              // bow bitts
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
  return { hull, glass, cleats, well, F: S.F };
}
