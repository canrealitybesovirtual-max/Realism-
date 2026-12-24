// Cendrevoir: what can be seen from here (window.__cdv.SIGHT). The town is houses in rows: from a street most of it stands
// behind the first row, but every mesh in front of the camera was drawn. Before each picture this leaves out what cannot be
// seen and puts it all back after, so no other module ever notices:
// - the horizon: a ring of 768 directions round the eye; for each direction and distance, how high the house fronts passed so
//   far stand (their eaves). A thing is hidden when the horizon in front of it is above its top in every direction it covers;
// - indoors you see out only through this storey's windows and the street door (from a stair hall, through its doorway);
// - below the quays the quay walls stand between the wharf and the streets;
// - things spread over the whole town (one instanced or merged mesh each) are looked at in 16 m cells: a stand-in (proxy) draws
//   only the instances, or the run of triangles, of the cells in sight, and nothing at all when there are none;
// - things smaller than a pixel from here are left out.
// It works on whatever is in the scene: a new module needs no word here. Trusted: a mesh with frustumCulled on stays inside its
// bounds. Left alone: shader effects and meshes that say frustumCulled = false (but for a few dozen moving instances).
// A stand-in is nobody else's business: a module that switches layers at run time (fartown.mjs) must pass over userData.proxy.
// ?sight=off turns it off; SIGHT.on = false too. SIGHT.why(mesh) tells what was decided.
const N = 768, NB = 96, KB = 10.6, CELL = 16, TAU = Math.PI * 2, PAD = 0.5;

// the horizon itself is plain numbers (sighttest.mjs tries it against real rays)
import { slowShade } from './slowshade.mjs';
import { makeGangs } from './gang.mjs';
export function makeHorizon(plots) {
  // (town gates and water gates are seen through: their passages and the arch over the canal)
  const H = new Float32Array(N * NB), C = new Float32Array(N / 8 * NB), lo = new Float32Array(N), hi = new Float32Array(N), own = new Float64Array(4), S = { x: 0, y: 0, z: 0, inside: null, skip: null };
  const R = plots.filter(p => !p.under && !p.lm?.gate && !p.lm?.waterArch).map(p => ({ p, cx: p.cx, cz: p.cz, ux: p.ux, uz: p.uz, hw: Math.max(0.1, p.hw - 0.35), hd: Math.max(0.1, p.hd - 0.35), top: p.eaves + (p.yb ?? 0), r: Math.hypot(p.hw, p.hd) }));
  const bk = t => Math.log2(t / 0.5) * KB;
  // a block seen from the eye: every direction it fills completely, from the bucket past its near face on
  function block(b) {
    const ex = S.x - b.cx, ez = S.z - b.cz, u = ex * b.ux + ez * b.uz, v = -ex * b.uz + ez * b.ux; if (Math.abs(u) < b.hw && Math.abs(v) < b.hd) return;
    const mid = Math.atan2(-ez, -ex); let a0 = 9, a1 = -9;
    for (let i = 0; i < 4; i++) { const su = i & 1 ? b.hw : -b.hw, sv = i & 2 ? b.hd : -b.hd; let a = Math.atan2(su * b.uz + sv * b.ux - ez, su * b.ux - sv * b.uz - ex) - mid; a -= Math.round(a / TAU) * TAU; if (a < a0) a0 = a; if (a > a1) a1 = a; }
    const i0 = Math.ceil((a0 + mid) / TAU * N), i1 = Math.floor((a1 + mid) / TAU * N); let prev = enter(b, u, v, i0 / N * TAU);
    for (let i = i0; i < i1; i++) { const nx = enter(b, u, v, (i + 1) / N * TAU), far = Math.max(prev, nx), near = Math.min(prev, nx); prev = nx; if (far > 1e8) continue;
      const k = Math.max(0, Math.ceil(bk(Math.max(0.5, far)))); if (k >= NB) continue; const s = (b.top - S.y) / (b.top > S.y ? far : Math.max(0.05, near)), q = ((i % N + N) % N) * NB + k; if (s > H[q]) H[q] = s; }
  }
  function enter(b, u, v, a) { const c = Math.cos(a), s = Math.sin(a), du = c * b.ux + s * b.uz, dv = -c * b.uz + s * b.ux; let t0 = 0, t1 = 1e9;
    for (const [p, d, h] of [[u, du, b.hw], [v, dv, b.hd]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return 1e9; continue; } const a0 = (-h - p) / d, a1 = (h - p) / d; t0 = Math.max(t0, Math.min(a0, a1)); t1 = Math.min(t1, Math.max(a0, a1)); }
    return t0 > t1 + 1e-6 ? 1e9 : t0; }
  // thin: houses that hide only up to so high (a Map, plot > height)
  // ways: openings of the house the eye is in [{ x0, z0, x1, z1, y0, y1, via }], or null out of doors. skip: plots that hide nothing now
  function look(x, y, z, ways = null, skip = null, extra = [], thin = null) {
    S.x = x; S.y = y; S.z = z; S.inside = ways; H.fill(-1e9); own.fill(1e9); own[2] = own[3] = -1e9;
    // the house you are in is always drawn: whatever touches it is
    for (const p of skip ?? []) { const ex = Math.abs(p.ux) * p.hw + Math.abs(p.uz) * p.hd + 0.6, ez = Math.abs(p.uz) * p.hw + Math.abs(p.ux) * p.hd + 0.6; own[0] = Math.min(own[0], p.cx - ex); own[1] = Math.min(own[1], p.cz - ez); own[2] = Math.max(own[2], p.cx + ex); own[3] = Math.max(own[3], p.cz + ez); }
    for (const b of R) if (!skip?.has(b.p) && Math.hypot(b.cx - x, b.cz - z) < 260) { const t = thin?.get(b.p); if (t === undefined || Math.hypot(b.cx - x, b.cz - z) > 60) block(b); else { const k = b.top; b.top = Math.min(k, t); block(b); b.top = k; } }
    for (const b of extra) block(b);
    for (let i = 0; i < N; i++) { let m = -1e9; for (let k = i * NB, e = k + NB; k < e; k++) { if (H[k] > m) m = H[k]; else H[k] = m; } }
    for (let i = 0; i < N / 8; i++) for (let k = 0; k < NB; k++) { let m = 1e9; for (let j = 0; j < 8; j++) { const v = H[(i * 8 + j) * NB + k]; if (v < m) m = v; } C[i * NB + k] = m; }     // eight directions at a time: the lowest of them
    if (!ways) return; lo.fill(1e9); hi.fill(-1e9);
    for (const w of ways) {
      let [a0, a1] = span(w); if (w.via) { const [b0, b1] = span(w.via), m = (b0 + b1) / 2, q = Math.round(((a0 + a1) / 2 - m) / TAU) * TAU; a0 = Math.max(a0 - q, b0); a1 = Math.min(a1 - q, b1); if (a1 <= a0) continue; }
      const near = Math.max(0.05, segDist(w)), far = Math.max(Math.hypot(w.x0 - x, w.z0 - z), Math.hypot(w.x1 - x, w.z1 - z)), t = w.y1 + 0.15 - y, b = w.y0 - 0.15 - y, sh = t > 0 ? t / near : t / far, sl = b < 0 ? b / near : b / far;
      for (let i = Math.floor(a0 / TAU * N) - 1, e = Math.floor(a1 / TAU * N) + 1; i <= e; i++) { const q = (i % N + N) % N; if (sl < lo[q]) lo[q] = sl; if (sh > hi[q]) hi[q] = sh; } }
  }
  function segDist(w) { const dx = w.x1 - w.x0, dz = w.z1 - w.z0, t = Math.max(0, Math.min(1, ((S.x - w.x0) * dx + (S.z - w.z0) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(w.x0 + dx * t - S.x, w.z0 + dz * t - S.z); }
  function span(w) { const a = Math.atan2(w.z0 - S.z, w.x0 - S.x); let b = Math.atan2(w.z1 - S.z, w.x1 - S.x); b -= Math.round((b - a) / TAU) * TAU; return a < b ? [a, b] : [b, a]; }
  // a box in the world: true when nothing of it can be seen
  function hidden(x0, y0, z0, x1, y1, z1) {
    const nx = Math.max(x0 - S.x, 0, S.x - x1), nz = Math.max(z0 - S.z, 0, S.z - z1), d0 = Math.sqrt(nx * nx + nz * nz) - PAD; if (d0 < 0.5 || (x1 > own[0] && x0 < own[2] && z1 > own[1] && z0 < own[3])) return false;
    const mx = Math.max(S.x - x0, x1 - S.x), mz = Math.max(S.z - z0, z1 - S.z), d1 = Math.sqrt(mx * mx + mz * mz), k = Math.min(NB - 1, Math.floor(bk(d0))), lf = S.x < x0, rt = S.x > x1, up = S.z < z0, dn = S.z > z1;
    // the two corners that bound it from here
    let ax = x0, az = z0, bx = x1, bz = z1; if (lf) { bx = x0; if (up) ax = x1; else if (dn) bx = x1; } else if (rt) { ax = x1; if (up) ax = x0; else if (dn) bx = x0; } else if (up) bz = z0; else az = z1;
    let a0 = Math.atan2(az - S.z, ax - S.x), a1 = Math.atan2(bz - S.z, bx - S.x); if (a1 < a0) { const q = a0; a0 = a1; a1 = q; } if (a1 - a0 > Math.PI) { const q = a0; a0 = a1; a1 = q + TAU; }
    const top = y1 - S.y, st = top > 0 ? top / d0 : top / d1, bot = y0 - S.y, sb = bot < 0 ? bot / d0 : bot / d1, inn = S.inside;
    for (let i = Math.floor(a0 / TAU * N), e = Math.floor(a1 / TAU * N); i <= e; i++) { const q = (i % N + N) % N; if (!(q & 7) && i + 7 <= e && C[(q >> 3) * NB + k] >= st) { i += 7; continue; } let s = st; if (inn) { if (sb > hi[q] || st < lo[q]) continue; if (hi[q] < s) s = hi[q]; } if (H[q * NB + k] < s) return false; }
    return true;
  }
  return { look, hidden, S, R };
}

// the house (or shop) a point stands in, and its ways out: [plot, ways] ; ways null = it hides nothing (roofs, balconies, the church)
export function makeRooms(P, T) {
  const L = T.plots.map(p => ({ p, wins: [], doors: [], H: T.uppers?.get(p.id) ?? null, I: null })), inP = (p, x, z, m = 0) => { const u = (x - p.cx) * p.ux + (z - p.cz) * p.uz, v = -(x - p.cx) * p.uz + (z - p.cz) * p.ux; return Math.abs(u) < p.hw + m && Math.abs(v) < p.hd + m; };
  for (const w of T.windows) { const a = w.q[0], c = w.q[2], x = (a[0] + c[0]) / 2 - w.n[0] * 0.5, z = (a[2] + c[2]) / 2 - (w.n[2] ?? w.n[1]) * 0.5; for (const h of L) if (inP(h.p, x, z)) { h.wins.push({ x0: a[0], z0: a[2], x1: c[0], z1: c[2], y0: Math.min(a[1], c[1]), y1: Math.max(a[1], c[1]) }); break; } }
  for (const I of T.interiors) { if (!I.front || !I.rect || I.cellar) continue; const x = (I.rect[0] + I.rect[2]) / 2, z = (I.rect[1] + I.rect[3]) / 2, h = L.find(h => inP(h.p, x, z)); if (h && !h.I) h.I = I; }
  // the whole front of the ground floor is one way out: the shop glass, the street door, the windows (simple, and never too little)
  for (const h of L) if (h.I && !h.I.turret) { const [ox, oz, nx, nz] = h.I.front, p = h.p, w = Math.abs(nx * p.ux + nz * p.uz) > 0.7 ? p.hd : p.hw, ax = -nz, az = nx, m = (p.cx - ox) * ax + (p.cz - oz) * az; h.gf = { x0: ox + ax * (m - w), z0: oz + az * (m - w), x1: ox + ax * (m + w), z1: oz + az * (m + w), y0: h.I.floor - 0.2, y1: h.I.floor + 3.6 }; }
  function at(x, y, z) {
    // (a party wall away stands the neighbour: the house you are really in comes first, else its windows hid the street)
    const home = L.find(h => inP(h.p, x, z));
    for (const h of home ? [home] : L) { const p = h.p; if (!inP(p, x, z, 0.6)) continue; if (p.church) return [p, null, L.filter(q => q.p.church).map(q => q.p)];
      const H = h.H, top = p.eaves + (p.yb ?? 0); if (!h.gf || !home || y > top - 0.4 || (H?.attic && y > H.floors[H.floors.length - 1].y)) return [p, null, [p]];
      const ways = [], low = !H || y < H.L[1].y - 0.4; let hall = null;
      if (low) { if (H) { const F = H.F, d = -((x - F.o[0]) * F.n[0] + (z - F.o[1]) * F.n[1]); if (d > H.h0 + 0.1) { const a = F.W(H.doorS - 0.75, 0, -H.h0), b = F.W(H.doorS + 0.75, 0, -H.h0); hall = { x0: a[0], z0: a[2], x1: b[0], z1: b[2] }; } } ways.push(hall ? { ...h.gf, via: hall } : h.gf); }
      for (const w of h.wins) if (w.y0 < y + 3.2 && w.y1 > y - 3.4 && !(low && w.y1 < h.gf.y1 && Math.abs((w.x0 - h.gf.x0) * h.I.front[2] + (w.z0 - h.gf.z0) * h.I.front[3]) < 0.8)) ways.push(w);
      // at a window or in the door you can lean out: from there all of the street counts
      for (const w of ways) { const dx = w.x1 - w.x0, dz = w.z1 - w.z0, t = Math.max(0, Math.min(1, ((x - w.x0) * dx + (z - w.z0) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(w.x0 + dx * t - x, w.z0 + dz * t - z) < 0.45) return [p, null, [p]]; }
      return [p, ways, [p]]; }
    return null; }
  return { at, L, inP };
}

export function makeSight(THREE, scene, camera, renderer, P, T, { skip = [], towns = null, xrK = 0.0009, off = false } = {}) {
  const HZ = makeHorizon(T.plots), RM = makeRooms(P, T), skipSet = new Set(skip.filter(Boolean)), ents = new Map(), list = [], A = { on: !off, hid: 0, n: 0, evals: 0, ms: 0 };
  const eye = new THREE.Vector3(), last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3(), lastF = new THREE.Vector3(0, 9, 0), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), box = new THREE.Box3(), m4 = new THREE.Matrix4(), v3 = new THREE.Vector3();
  const QUAY = P.CANAL ? quayBlocks(P, T) : [];
  // ---------------------------------------------------------------- what is in the scene
  function gather() {
    if (fresh) scene.updateMatrixWorld(); const seen = new Set(), walk = o => { if (skipSet.has(o) || o.isCamera || o.userData.proxy) return; if (o.isMesh || o.isPoints || o.isLine) { seen.add(o); if (!ents.has(o)) add(o); } for (const c of o.children) walk(c); };
    for (const c of scene.children) walk(c);
    if (seen.size !== ents.size) for (const [o, e] of ents) if (!seen.has(o)) { if (e.gang) { e.gang.in = false; e.gang.bad = 99; } drop(e); ents.delete(o); list.splice(list.indexOf(e), 1); }
  }
  const one = m => !Array.isArray(m), shader = m => m.isShaderMaterial || m.isRawShaderMaterial;
  function add(o) {
    // a see-through thing with two sides was drawn twice (its backs, then its fronts): for panes, decals and films once is the same
    for (const m of [].concat(o.material)) if (m && m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass && !m.depthWrite) { m.forceSinglePass = m.needsUpdate = true; m.userData.once = 1; }   // (needsUpdate: drawn the old way before, it still wears the program of its front side only)
    const g = o.geometry, mat = o.material, e = { o, how: 'none', hide: false, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, sz: 0, w: new Float32Array(6).fill(1e9), cells: null, px: null, live: 0, ver: 0, redo: 0, late: true }; ents.set(o, e); list.push(e);
    if (ghost.has(o)) { e.how = 'ghost'; e.hide = true; e.late = false; return; }     // drawn as part of its whole
    if (!g?.attributes?.position || o.isSkinnedMesh || (g.isInstancedBufferGeometry && !g.boundingBox)) return;
    const few = o.isInstancedMesh && !o.frustumCulled && o.count <= 64 && one(mat) && !shader(mat);
    if (!o.frustumCulled && !few) return; if (one(mat) && shader(mat) && !o.frustumCulled) return;
    e.how = few ? 'few' : 'box'; e.ver = version(o); bounds(e);
    if (!few && !String(o.userData.chunk ?? '').startsWith('in:') && one(mat) && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender && Math.max(e.x1 - e.x0, e.z1 - e.z0) > 34 && !o.children.length && !g.isInstancedBufferGeometry) split(e);
  }
  function version(o) { const g = o.geometry; let v = g.id * 7 + (g.index?.version ?? 0) + g.attributes.position.version; if (o.isInstancedMesh) { v += o.instanceMatrix.version * 3 + (o.instanceColor?.version ?? 0) + o.count * 13; for (const k in g.attributes) if (g.attributes[k].isInstancedBufferAttribute) v += g.attributes[k].version; } return v; }
  const moved = e => { const m = e.o.matrixWorld.elements, w = e.w; return Math.abs(m[12] - w[0]) + Math.abs(m[13] - w[1]) + Math.abs(m[14] - w[2]) > 0.02 || Math.abs(m[0] - w[3]) + Math.abs(m[2] - w[4]) + Math.abs(m[5] - w[5]) > 0.004; };
  function bounds(e) {
    const o = e.o, g = o.geometry, m = o.matrixWorld.elements, w = e.w; w[0] = m[12]; w[1] = m[13]; w[2] = m[14]; w[3] = m[0]; w[4] = m[2]; w[5] = m[5];
    if (!g.boundingSphere) g.computeBoundingSphere();
    if (o.isInstancedMesh) { const a = o.instanceMatrix.array, r = g.boundingSphere.radius + g.boundingSphere.center.length(); box.makeEmpty(); let big = 0;
      if (o.boundingSphere && e.how !== 'few') { sph.copy(o.boundingSphere); box.setFromCenterAndSize(sph.center, v3.setScalar(Math.max(0, sph.radius) * 2)); }
      for (let i = 0; i < o.count; i++) { const k = i * 16, s = Math.max(Math.hypot(a[k], a[k + 1], a[k + 2]), Math.hypot(a[k + 4], a[k + 5], a[k + 6]), Math.hypot(a[k + 8], a[k + 9], a[k + 10])); if (!s) continue; if (s > big) big = s; if (o.boundingSphere && e.how !== 'few') continue; const q = r * s; v3.set(a[k + 12], a[k + 13], a[k + 14]); box.min.min(m3(v3, -q)); box.max.max(m3(v3, q)); }
      e.sz = 2 * r * big * o.matrixWorld.getMaxScaleOnAxis(); }
    else { if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox); if (g.boundingSphere.radius > 1e5) box.set(v3.setScalar(-1e6), _b.setScalar(1e6)); }
    if (box.isEmpty()) { e.x0 = e.y0 = e.z0 = 1e6; e.x1 = e.y1 = e.z1 = 1e6 + 1; return; }
    box.applyMatrix4(o.matrixWorld); if (!o.isInstancedMesh) e.sz = box.getSize(v3).length();
    e.x0 = box.min.x; e.y0 = box.min.y; e.z0 = box.min.z; e.x1 = box.max.x; e.y1 = box.max.y; e.z1 = box.max.z; if (!e.cells) indoor(e);
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), m3 = (v, q) => _a.set(v.x + q, v.y + q, v.z + q);
  // a thing that stands inside a house is seen through its front: it counts as wide as the house (its height stays its own)
  function indoor(e) {
    const x = (e.x0 + e.x1) / 2, z = (e.z0 + e.z1) / 2, ch = String(e.o.userData?.chunk ?? ''), all = ch.startsWith('in:'); if (e.y1 < -0.5 || (!all && Math.max(e.x1 - e.x0, e.z1 - e.z0) > 30)) return;
    const X0 = e.x0, X1 = e.x1, Z0 = e.z0, Z1 = e.z1;     // (as it was: a box that grew house by house took in the whole row)
    for (const h of RM.L) { const p = h.p, hit = all ? RM.inP(p, Math.max(X0, Math.min(X1, p.cx)), Math.max(Z0, Math.min(Z1, p.cz)), -0.3) : RM.inP(p, x, z, -0.45); if (!hit) continue;
      const set = p.church ? RM.L.filter(q => q.p.church) : [h]; for (const { p } of set) { const ex = Math.abs(p.ux) * p.hw + Math.abs(p.uz) * p.hd + 0.3, ez = Math.abs(p.uz) * p.hw + Math.abs(p.ux) * p.hd + 0.3; e.x0 = Math.min(e.x0, p.cx - ex); e.x1 = Math.max(e.x1, p.cx + ex); e.z0 = Math.min(e.z0, p.cz - ez); e.z1 = Math.max(e.z1, p.cz + ez); } if (!all) return; }
  }
  // ---------------------------------------------------------------- spread over the town: cells and a stand-in
  const morton = (x, z) => { let r = 0; for (let i = 0; i < 6; i++) r |= ((x >> i) & 1) << (2 * i) | ((z >> i) & 1) << (2 * i + 1); return r; };
  function split(e) {
    const o = e.o, g = o.geometry, inst = o.isInstancedMesh, W = o.matrixWorld, by = new Map(), far = Math.max(e.x1 - e.x0, e.z1 - e.z0) > 320, cs = far ? 64 : CELL, og = far ? 2048 : 512, cellOf = (x, z) => morton(Math.max(0, Math.min(63, Math.floor((x + og) / cs))), Math.max(0, Math.min(63, Math.floor((z + og) / cs))));
    if (inst ? o.count < 6 || o.count > 60000 : g.groups.length || g.drawRange.start || g.drawRange.count !== Infinity || (g.index ? g.index.count : g.attributes.position.count) < 180) return;
    const put = (k, i, x0, y0, z0, x1, y1, z1, s) => { let c = by.get(k); if (!c) by.set(k, c = { k, ids: [], x0: 1e9, y0: 1e9, z0: 1e9, x1: -1e9, y1: -1e9, z1: -1e9, sz: 0, on: false, i0: 0, n: 0 }); c.ids.push(i); if (x0 < c.x0) c.x0 = x0; if (y0 < c.y0) c.y0 = y0; if (z0 < c.z0) c.z0 = z0; if (x1 > c.x1) c.x1 = x1; if (y1 > c.y1) c.y1 = y1; if (z1 > c.z1) c.z1 = z1; if (s > c.sz) c.sz = s; };
    if (inst) { if (!g.boundingSphere) g.computeBoundingSphere(); const a = o.instanceMatrix.array, c = g.boundingSphere.center, r = g.boundingSphere.radius;
      for (let i = 0; i < o.count; i++) { m4.fromArray(a, i * 16).premultiply(W); const s = m4.getMaxScaleOnAxis() * r + 0.05; v3.copy(c).applyMatrix4(m4); put(cellOf(v3.x, v3.z), i, v3.x - s, v3.y - s, v3.z - s, v3.x + s, v3.y + s, v3.z + s, s * 2); } }
    else { const p = g.attributes.position, ix = g.index, n = (ix ? ix.count : p.count) / 3 | 0;
      for (let t = 0; t < n; t++) { let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let j = 0; j < 3; j++) { const q = ix ? ix.getX(t * 3 + j) : t * 3 + j; v3.fromBufferAttribute(p, q).applyMatrix4(W); if (v3.x < x0) x0 = v3.x; if (v3.y < y0) y0 = v3.y; if (v3.z < z0) z0 = v3.z; if (v3.x > x1) x1 = v3.x; if (v3.y > y1) y1 = v3.y; if (v3.z > z1) z1 = v3.z; } put(cellOf((x0 + x1) / 2, (z0 + z1) / 2), t, x0, y0, z0, x1, y1, z1, 1e9); } }
    if (by.size < 2) return; const cells = [...by.values()].sort((a, b) => a.k - b.k), pg = new THREE.BufferGeometry(); let px;
    for (const k in g.attributes) if (!g.attributes[k].isInstancedBufferAttribute) pg.setAttribute(k, g.attributes[k]);
    if (inst) { if (g.index) pg.setIndex(g.index); px = new THREE.InstancedMesh(pg, o.material, o.count); px.instanceMatrix.setUsage(THREE.DynamicDrawUsage); e.at = [[px.instanceMatrix, o.instanceMatrix]];
      const like = a => { const q = new THREE.InstancedBufferAttribute(new a.array.constructor(a.array.length), a.itemSize, a.normalized, a.meshPerAttribute); q.gpuType = a.gpuType; q.setUsage(THREE.DynamicDrawUsage); e.at.push([q, a]); return q; };
      if (o.instanceColor) px.instanceColor = like(o.instanceColor); for (const k in g.attributes) if (g.attributes[k].isInstancedBufferAttribute) pg.setAttribute(k, like(g.attributes[k]));
      // see-through things are sorted by the middle of all their instances: the stand-in takes the same place in the row (lantern glass went behind shop windows)
      if (o.boundingSphere) px.boundingSphere = o.boundingSphere.clone(); else { px.instanceMatrix.array.set(o.instanceMatrix.array); px.computeBoundingSphere(); } px.count = 0; e.sz = 0; }
    else { const src = g.index, big = g.attributes.position.count > 65535, ix = new (big ? Uint32Array : Uint16Array)((src ? src.count : g.attributes.position.count)); let i = 0;
      for (const c of cells) { c.i0 = i; for (const t of c.ids) for (let j = 0; j < 3; j++) ix[i++] = src ? src.getX(t * 3 + j) : t * 3 + j; c.n = i - c.i0; c.ids = null; } pg.setIndex(new THREE.BufferAttribute(ix, 1)); pg.boundingSphere = g.boundingSphere; px = new THREE.Mesh(pg, o.material); }
    px.userData.proxy = 1; px.frustumCulled = false; px.visible = false; px.matrixAutoUpdate = px.matrixWorldAutoUpdate = false; px.matrixWorld.copy(W); px.renderOrder = o.renderOrder; px.receiveShadow = o.receiveShadow; scene.add(px); e.px = px; e.cells = cells; e.inst = inst; if (!inst) ranged(e); e.sig = -1; e.mat = o.material;
  }
  function drop(e) { if (!e.px) return; scene.remove(e.px); e.px.geometry.setIndex(null); for (const k in e.px.geometry.attributes) if (!e.at?.some(q => q[0] === e.px.geometry.attributes[k])) e.px.geometry.deleteAttribute(k); e.px.geometry.dispose(); e.px.dispose?.(); e.px = e.cells = e.at = null; }
  // the runs of triangles in sight, neighbours joined: three draws the first, the rest follow in one more call with everything still bound
  const gl = renderer.getContext(), multi = gl.getExtension('WEBGL_multi_draw');
  function runs(e) { const R = e.R; let n = 0, sum = 0; for (const c of e.cells) { if (!c.on || !inView(c) || (c.o && (!c.o.visible || !(c.o.layers.mask & 1)))) continue; if (n && c.i0 - (R.a[n - 1] + R.b[n - 1]) < 1) R.b[n - 1] += c.n; else { R.a[n] = c.i0; R.b[n++] = c.n; } sum += c.n; }
    if (!n) return false; if (e.hull) { R.b[0] = R.a[n - 1] + R.b[n - 1] - R.a[0]; n = 1; } R.n = n; e.px.geometry.setDrawRange(R.a[0], R.b[0]); return true; }
  function rest(r) { const R = this.userData.R; if (R.n < 2) return; const ix = this.geometry.index.array, by = ix.BYTES_PER_ELEMENT, ty = by === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; let t = 0; for (let i = 1; i < R.n; i++) { R.o[i] = R.a[i] * by; t += R.b[i]; }
    if (multi) multi.multiDrawElementsWEBGL(gl.TRIANGLES, R.b, 1, ty, R.o, 1, R.n - 1); else for (let i = 1; i < R.n; i++) gl.drawElements(gl.TRIANGLES, R.b[i], ty, R.o[i]); r.info.update(t, gl.TRIANGLES, 1); }
  const ranged = e => { const m = e.px.material, n = e.cells.length; e.hull = m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass; e.R = e.px.userData.R = { a: new Int32Array(n), b: new Int32Array(n), o: new Int32Array(n), n: 0 }; e.px.onAfterRender = rest; };
  // ---------------------------------------------------------------- the town itself: one mesh a material, cut by 16 m cells within each square
  const wholes = [], ghost = new Set();
  for (const w of towns?.values() ?? []) {
    const g = new THREE.BufferGeometry(); for (const [k, name, s] of [['p', 'position', 3], ['n', 'normal', 3], ['u', 'uv', 2], ['c', 'color', 3]]) g.setAttribute(name, new THREE.BufferAttribute(w.A[k], s)); const cells = [], ix = new (w.n > 65535 ? Uint32Array : Uint16Array)(w.n), p = w.A.p; let i = 0;
    for (const [m, at, n] of w.m) { const by = new Map(); for (let t = at; t < at + n; t += 3) { const a = t * 3, x0 = Math.min(p[a], p[a + 3], p[a + 6]), x1 = Math.max(p[a], p[a + 3], p[a + 6]), y0 = Math.min(p[a + 1], p[a + 4], p[a + 7]), y1 = Math.max(p[a + 1], p[a + 4], p[a + 7]), z0 = Math.min(p[a + 2], p[a + 5], p[a + 8]), z1 = Math.max(p[a + 2], p[a + 5], p[a + 8]), k = morton(Math.floor(((x0 + x1) / 2 + 512) / CELL), Math.floor(((z0 + z1) / 2 + 512) / CELL)); let c = by.get(k);
        if (!c) by.set(k, c = { k, o: m, ids: [], x0, y0, z0, x1, y1, z1, sz: 1e9, on: false, i0: 0, n: 0 }); else { if (x0 < c.x0) c.x0 = x0; if (y0 < c.y0) c.y0 = y0; if (z0 < c.z0) c.z0 = z0; if (x1 > c.x1) c.x1 = x1; if (y1 > c.y1) c.y1 = y1; if (z1 > c.z1) c.z1 = z1; } c.ids.push(t); }
      for (const c of [...by.values()].sort((a, b) => a.k - b.k)) { c.i0 = i; for (const t of c.ids) { ix[i++] = t; ix[i++] = t + 1; ix[i++] = t + 2; } c.n = i - c.i0; c.ids = null; cells.push(c); } ghost.add(m); }
    g.setIndex(new THREE.BufferAttribute(ix, 1)); const px = new THREE.Mesh(g, w.material), like = w.m[0][0]; px.userData.proxy = 1; px.frustumCulled = false; px.visible = false; px.matrixAutoUpdate = px.matrixWorldAutoUpdate = false; px.receiveShadow = like.receiveShadow; px.castShadow = like.castShadow; for (const [m] of w.m) m.castShadow = false; scene.add(px); w.A = null;
    const e = { px, cells, whole: true, how: 'box', hide: false }; ranged(e); wholes.push(e); }
  // small still things that look alike are drawn as one (gang.mjs)
  const unseen = o => { while (o && o.visible) o = o.parent; return !!o; };
  const GANG = makeGangs(THREE, scene, { drop, bounds, version, moved, split, rest });
  function gangRuns(G) { const R = G.R; let n = 0, sum = 0; for (const s of G.src) { if (!s.in) continue; if (unseen(s.o) || !(s.o.layers.mask & 1)) { s.late = true; continue; } if (s.late) judge(s.e); for (const c of s.cells) { if (!c.on || !inView(c)) continue; if (n && c.i0 === R.a[n - 1] + R.b[n - 1]) R.b[n - 1] += c.n; else { R.a[n] = c.i0; R.b[n++] = c.n; } sum += c.n; } }
    if (!n) return false; R.n = n; G.g.setDrawRange(R.a[0], R.b[0]); return true; }
  // ---------------------------------------------------------------- the look round
  let K = 0.0012, turn = 0, cursor = 0, tScan = 0, fresh = true, wall = null, wt = 0;
  const gone = (x0, y0, z0, x1, y1, z1, sz, inst) => { const dx = Math.max(x0 - eye.x, 0, eye.x - x1), dy = Math.max(y0 - eye.y, 0, eye.y - y1), dz = Math.max(z0 - eye.z, 0, eye.z - z1), d = Math.sqrt(dx * dx + dy * dy + dz * dz); return sz < (inst ? K * 0.45 : K) * d || (wall !== null && y1 < 0.05 && d > 1 && under(z0, y1, z1)) || HZ.hidden(x0, y0, z0, x1, y1, z1); };
  // from the street: down on the water or a wharf, behind the quay's edge on your side
  const under = (z0, y1, z1) => { const s = Math.sign(eye.z), a = Math.abs(eye.z), far = s > 0 ? z0 : -z1; if ((s > 0 ? z1 : -z0) > 8.55) return false; const f = (a - 8.6) / Math.max(0.1, a - far); return eye.y + (y1 - eye.y) * f < -0.1; };
  // userData.near: a fitting too small to tell beyond so many metres (a cord, a sucker, a board's edge)
  function judge(e) {
    if (e.gang?.in) { const s = e.gang, o = e.o, near = o.userData.near > 0 ? o.userData.near : 1e9, all = s.cells.length > 1 && HZ.hidden(e.x0, e.y0, e.z0, e.x1, e.y1, e.z1); s.late = false; for (const c of s.cells) c.on = !all && Math.max(c.x0 - eye.x, eye.x - c.x1, c.z0 - eye.z, eye.z - c.z1) <= near && !gone(c.x0, c.y0, c.z0, c.x1, c.y1, c.z1, c.sz, c.inst); return; }
    if (e.how === 'none' || e.how === 'ghost') return; const o = e.o; if (e.whole) { let h = 0; for (let i = 0; i < e.cells.length; i++) { const c = e.cells[i]; c.on = !gone(c.x0, c.y0, c.z0, c.x1, c.y1, c.z1, c.sz, true); if (c.on) h = (h * 31 + i + 1) | 0; } e.want = h; return; } if (unseen(o)) { e.late = true; return; } e.late = false;
    if (e.cells) { if (o.geometry.attributes.position !== e.px.geometry.attributes.position && !o.isInstancedMesh || o.children.length || moved(e) || (version(o) !== e.ver && !o.userData.steady)) { drop(e); e.ver = version(o); bounds(e); e.redo++; e.calm = performance.now() + 2500; } }
    else if (moved(e) || (o.isInstancedMesh && version(o) !== e.ver)) { e.ver = version(o); bounds(e); e.live = 90; if (e.calm) e.calm = performance.now() + 2500; } else if (e.live) e.live--;
    else if (e.calm && performance.now() > e.calm) { e.calm = 0; if (e.redo < 60) split(e); }                  // a conker kicked away: whole while it rolls, in cells again once all lies still
    if (e.cells) { const all = HZ.hidden(e.x0, e.y0, e.z0, e.x1, e.y1, e.z1); let h = 0; for (let i = 0; i < e.cells.length; i++) { const c = e.cells[i]; c.on = !all && !(o.userData.near > 0 && Math.max(c.x0 - eye.x, eye.x - c.x1, c.z0 - eye.z, eye.z - c.z1) > o.userData.near) && !gone(c.x0, c.y0, c.z0, c.x1, c.y1, c.z1, c.sz, true); if (c.on) h = (h * 31 + i + 1) | 0; } e.want = h; e.hide = true; return; }
    e.hide = gone(e.x0, e.y0, e.z0, e.x1, e.y1, e.z1, e.sz, o.isInstancedMesh) || (o.userData.near > 0 && Math.max(e.x0 - eye.x, eye.x - e.x1, e.z0 - eye.z, eye.z - e.z1) > o.userData.near);
  }
  let up = false; const THIN = new Map(RM.L.filter(h => h.H).map(h => [h.p, h.H.L[1].y]));
  let slack = 0;                                                                              // the headset's picture is taken from a head pose one frame newer than this one
  const inView = c => { sph.center.set((c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (c.z0 + c.z1) / 2); sph.radius = Math.sqrt((c.x1 - c.x0) ** 2 + (c.y1 - c.y0) ** 2 + (c.z1 - c.z0) ** 2) / 2; if (slack) sph.radius += 0.5 + slack * (Math.abs(sph.center.x - eye.x) + Math.abs(sph.center.z - eye.z)); return fr.intersectsSphere(sph); };
  // the instances of the cells in sight and roughly ahead, side by side at the front of the stand-in's buffers
  function pack(e) { let n = 0, h = 7; for (let i = 0; i < e.cells.length; i++) { const c = e.cells[i]; c.in = c.on && wide(c); if (c.in) h = (h * 31 + i + 1) | 0; } if (h === e.sig) return; e.sig = h; const at = e.at;
    for (const c of e.cells) if (c.in) for (const id of c.ids) { for (let j = 0; j < at.length; j++) { const q = at[j], s = q[1].itemSize, a = q[0].array, b = q[1].array; for (let k = 0, x = n * s, y = id * s; k < s; k++) a[x + k] = b[y + k]; } n++; }
    e.px.count = n; if (n) for (const [q] of at) { q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; } }
  const wide = c => { const x = (c.x0 + c.x1) / 2 - eye.x, z = (c.z0 + c.z1) / 2 - eye.z, r = Math.hypot(c.x1 - c.x0, c.z1 - c.z0) / 2 + 3, d = Math.hypot(x, z); return steep || d < r || x * fwd.x + z * fwd.z > d * cosW - r; };
  let cosW = 0, steep = false; const hids = [], shown = [];
  function look() {
    camera.getWorldPosition(eye); camera.getWorldDirection(fwd); steep = Math.abs(fwd.y) > 0.75; const fl = Math.hypot(fwd.x, fwd.z) || 1; fwd.x /= fl; fwd.z /= fl; fwd.y = 0;
    const xr = A.xr ?? renderer.xr.isPresenting, now = performance.now(), jump = eye.distanceToSquared(last) > 4, hfov = xr ? 1.15 : Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect); cosW = Math.cos(Math.min(Math.PI, hfov + 0.55)); slack = xr ? 0.1 : 0;
    K = xr ? xrK : 0.45 * 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(200, renderer.domElement.height);
    if (!A.freeze && (now > tScan || fresh)) { tScan = now + 2500; gather(); }
    if (jump || eye.distanceToSquared(last) > 0.0144) { last.copy(eye); const r = RM.at(eye.x, eye.y, eye.z); wall = !r && Math.abs(eye.z) > 8.9 && Math.abs(eye.x) < 119 && eye.y > 0.4 && eye.y < 4 ? 1 : null; const ways = r?.[1] ?? null, own = r ? new Set(r[2]) : null, quay = eye.y < -0.4 && Math.abs(eye.z) < 8.5 ? QUAY : []; A.at = r; turn = list.length;
      // upstairs you look in at a window opposite and out at the back of that house: the walls and roofs beyond it count too
      up = eye.y > 3; if (up) { HZ.look(eye.x, eye.y, eye.z, ways, own, quay, THIN); for (const e of wholes) judge(e); } HZ.look(eye.x, eye.y, eye.z, ways, own, quay); }
    GANG.check(now);
    // everything in the first picture and after a jump; walking, a fifth of it each frame; standing still, a little (things move)
    if (!up && (jump || fresh || turn > 0 && (wt = (wt + 1) % 5) === 0)) for (const e of wholes) judge(e);
    const n = jump || fresh ? list.length : turn > 0 ? Math.ceil(list.length / 5) : Math.ceil(list.length / 24); turn -= n; for (let i = 0; i < n && list.length; i++) { cursor = (cursor + 1) % list.length; judge(list[cursor]); } fresh = false; for (const e of list) if (e.live) judge(e); A.evals += n;
    const re = jump || lastF.dot(fwd) < 0.97 || steep; if (re) lastF.copy(fwd);
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    for (const e of wholes) if (runs(e)) shown.push(e.px);
    for (const G of GANG.list) if (gangRuns(G)) shown.push(G.px);
    for (const e of list) { if (e.late && !unseen(e.o)) judge(e); if (!e.hide || e.force) continue; const o = e.o; if (e.cells) {
        if (!(o.layers.mask & 1) || unseen(o)) continue; let any = false; const px = e.px; if (e.mat !== o.material) px.material = e.mat = o.material;
        if (e.inst) { if (re || e.want !== e.had) { e.had = e.want; pack(e); } for (const c of e.cells) if (c.in && inView(c)) { any = true; break; } any &&= px.count > 0; }
        else any = runs(e);
        if (any) shown.push(px); }
      hids.push(o); }
  }
  // ---------------------------------------------------------------- round each picture of the town; its shadows see everything
  const masks = [], put = () => { for (let i = 0; i < hids.length; i++) { masks[i] = hids[i].layers.mask; hids[i].layers.mask &= ~1; } for (const p of shown) p.visible = true; }, back = () => { for (let i = 0; i < hids.length; i++) hids[i].layers.mask = masks[i]; for (const p of shown) p.visible = false; };
  const draw = renderer.render, sm = renderer.shadowMap, shade = sm.render; let busy = false;
  // a thing smaller than one dot of the shadow map (15 cm) has no shadow of its own there, only flicker: conkers, mushrooms, vents, corks are left out of it
  const dust = [], speck = () => { dust.length = 0; for (const e of list) { const o = e.o; if (!o.castShadow || !o.isInstancedMesh) continue; let z = e.sz; { const cs = e.cells ?? e.gang?.cells; if (cs) for (const c of cs) z = Math.max(z, (c.sz ?? 9) - 0.1); } if (z > 0 && z < 0.15) { dust.push(o); o.castShadow = false; } } };
  const SLOW = slowShade(THREE, renderer, scene, shade), prep = () => { if (busy) back(); speck(); for (const e of wholes) { e.px.visible = e.cells.some(c => c.o.layers.mask & 1); e.px.geometry.setDrawRange(0, Infinity); } }, tidy = () => { for (const o of dust) o.castShadow = true; for (const e of wholes) { e.px.visible = false; const R = e.R; if (R.n) e.px.geometry.setDrawRange(R.a[0], R.b[0]); } if (busy) put(); };
  sm.render = function (l, s, c) { if (s !== scene || !l.length) return shade.call(this, l, s, c); if (busy && SLOW.step(this, l, c, prep, tidy)) return; if (!(sm.autoUpdate || sm.needsUpdate)) return; prep(); shade.call(this, l, s, c); tidy(); };
  renderer.render = function (s, c) { if (!A.on || s !== scene || c !== camera || s.overrideMaterial) return draw.call(this, s, c);
    const t = performance.now(); if (camera.parent === null) camera.updateMatrixWorld(); hids.length = shown.length = 0; look(); put(); A.ms += (performance.now() - t - A.ms) * 0.05; A.hid = hids.length; A.n = list.length; busy = true; try { draw.call(this, s, c); } finally { busy = false; back(); } };
  return Object.assign(A, { SLOW, GANG, gang: () => { gather(); GANG.build(ents); }, look: () => { hids.length = shown.length = 0; look(); }, HZ, RM, ents, list, refresh: () => { fresh = true; }, why: o => { const e = ents.get(o); return e && { how: e.how, hide: e.hide, cells: e.cells?.length, on: e.cells?.filter(c => c.on).length, box: [e.x0, e.y0, e.z0, e.x1, e.y1, e.z1], sz: e.sz }; } });
}

// the earth behind the quay walls, seen from the wharf (cut at the stairs up and at the doors in the wall)
function quayBlocks(P, T) {
  const out = []; for (const s of [-1, 1]) { const cut = [...P.BRIDGES.flatMap(b => [[b.x - b.w / 2 - 14, b.x + b.w / 2 + 14]]), ...T.interiors.filter(I => I.cellar && I.front && Math.sign(I.front[1]) === s).map(I => [I.rect[0] - 1, I.rect[2] + 1])].sort((a, b) => a[0] - b[0]); let x = -116; const seg = (a, b) => { if (b - a > 2) out.push({ cx: (a + b) / 2, cz: s * 10.4, ux: 1, uz: 0, hw: (b - a) / 2, hd: 1.5, top: -0.15 }); };
    for (const [a, b] of cut) { seg(x, Math.min(a, 116)); x = Math.max(x, b); } seg(x, 116); } return out;
}

// From more than 60 m a room behind shop glass or a flat's window is not drawn (index.html icull), and the sky showed through the
// house. A dim wall in the room's own colour stands behind the glass out there: one draw for all, folded away when you are near.
export function makeFarRooms(THREE, scene, rooms) {
  const P = [], C = [], R = [], I = [], c = new THREE.Color();
  for (const h of rooms.L) { const g = h.gf, i = h.I; if (!g || !i.rect) continue; const [, , nx, nz] = i.front, at = P.length / 3, x0 = g.x0 - nx * 0.7, z0 = g.z0 - nz * 0.7, x1 = g.x1 - nx * 0.7, z1 = g.z1 - nz * 0.7, sx = Math.sign(x1 - x0) * 0.25, sz = Math.sign(z1 - z0) * 0.25; c.set(i.wallCol ?? '#d8cbb0');
    for (const [y, k] of [[g.y0 + 0.2, 0.05], [g.y0 + 1.1, 0.12], [g.y0 + 1.15, 0.3], [i.floor + Math.min(3.2, i.ceil ?? 2.9), 0.36]]) { P.push(x0 + sx * Math.abs(nz), y, z0 + sz * Math.abs(nx), x1 - sx * Math.abs(nz), y, z1 - sz * Math.abs(nx)); for (let q = 0; q < 2; q++) { C.push(c.r * k, c.g * k, c.b * k); R.push(...i.rect); } }
    for (let q = 0; q < 6; q += 2) I.push(at + q, at + q + 1, at + q + 3, at + q, at + q + 3, at + q + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 4)); g.setIndex(I);
  const mat = new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uDay: { value: 1 } },
    vertexShader: `attribute vec3 aC; attribute vec4 aR; varying vec3 vC;
      #include <fog_pars_vertex>
      void main() { vC = aC; vec2 d = max(max(aR.xy - cameraPosition.xz, cameraPosition.xz - aR.zw), 0.0); vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = dot(d, d) < 3600.0 ? vec4(0.0, 0.0, 9.0, 1.0) : projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vC; uniform float uDay;
      #include <fog_pars_fragment>
      void main() { gl_FragColor = vec4(vC * uDay, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; scene.add(m); return { mesh: m, update(night) { mat.uniforms.uDay.value = 1 - 0.93 * night; } };
}
