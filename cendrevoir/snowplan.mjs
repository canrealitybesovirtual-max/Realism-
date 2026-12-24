// Cendrevoir: where snow lies (pure: no three.js, checked by wintertest.mjs).
//   snowSite(P, T): a 0.5 m map of the town for the shader (snowglsl.mjs). Upper half, the ground: how the wind lays the snow
//     (it blows from the west-south-west: drifts in the lee of the houses and walls, a scoured strip at their windward foot
//     and at open corners), how much each spot is trodden, tree crowns overhead, swept doorsteps with the snow heaped at
//     their edge. Lower half, the roofs: each house's turn to shed its snow, how far up the slope a spot lies.
//   snowHeights(P, T): the drawn ground (paving, pavements, first treads, lawns, wharves) on a 0.25 m grid, for the snow
//     sheet and the footprints near you.
//   snowCaps(parts): the thickness of the snow on everything the builder made that faces the sky: each patch of roof,
//     coping, sill or tread once more, lifted in the vertex shader by its depth, with a skirt round its edges.
//   eaveIce(T, P, rnd): where icicles hang (north and shaded eaves, balcony slabs left out).
import { CLEAR, TRAILS } from './snowheaps.mjs';
import './plan.mjs';
import { LANES } from './outland.mjs';
export const WINDX = 0.93, WINDZ = -0.36;                            // where it blows to (weather.mjs: from the west-south-west)
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 9973) / 9973; };
export function snowSite(P, T) {
  const T0 = P.TOWN, C = 0.5, x0 = T0.x0 - 20, z0 = T0.z0 - 20, NX = Math.round((T0.x1 - T0.x0 + 40) / C), NZ = Math.round((T0.z1 - T0.z0 + 40) / C), D = new Uint8Array(NX * NZ * 2 * 4), solid = new Uint8Array(NX * NZ);
  const each = (cx, cz, r, fn) => { for (let j = Math.max(0, Math.floor((cz - r - z0) / C)); j <= Math.min(NZ - 1, Math.floor((cz + r - z0) / C)); j++) for (let i = Math.max(0, Math.floor((cx - r - x0) / C)); i <= Math.min(NX - 1, Math.floor((cx + r - x0) / C)); i++) fn(j * NX + i, x0 + (i + 0.5) * C, z0 + (j + 0.5) * C); };
  for (const p of T.plots) each(p.cx, p.cz, Math.hypot(p.hw, p.hd), (k, x, z) => { if (P.inObb(p, x, z)) solid[k] = 1; });
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C;
    if ((x < -T0.wallIn || x > T0.wallIn || z < -T0.wallInN || z > T0.wallInS) && x > T0.x0 && x < T0.x1 && z > T0.z0 && z < T0.z1) solid[j * NX + i] = 1; }
  const at = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i >= 0 && j >= 0 && i < NX && j < NZ && solid[j * NX + i]; };
  // the wind: walk upwind to the wall that shelters this spot, downwind to the one that stops the blow
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C; let up = 99, dn = 99;
    if (!solid[k]) { for (let s = 0.5; s < 9; s += 0.5) { if (up > 9 && at(x - WINDX * s, z - WINDZ * s)) up = s; if (dn > 9 && s < 4 && at(x + WINDX * s, z + WINDZ * s)) dn = s; } }
    let d = 1; if (up < 9) d += 0.75 * sm(0, 1.2, up) * (1 - sm(1.4, 7, up)) - 0.12 * (1 - sm(0, 1, up)); if (dn < 4) d += -0.42 * (1 - sm(0.7, 2.6, dn)) + 0.55 * (1 - sm(0.2, 0.9, dn));
    const side = (at(x - WINDZ * 1.5, z + WINDX * 1.5) ? 1 : 0) + (at(x + WINDZ * 1.5, z - WINDX * 1.5) ? 1 : 0); if (side === 1 && up > 9 && dn > 4) d -= 0.32;       // round a corner the wind sweeps it bare
    D[k * 4] = Math.round(Math.max(0.3, Math.min(2.4, d)) / 2.55 * 255); }
  // where people walk: the ways (most down the middle and along the pavements), the squares a little, the paths
  for (const w of P.WAYS) { const r = w.w / 2, wide = w.w > 7; for (let s = 0; s + 1 < w.pts.length; s++) { const [ax, az] = w.pts[s], [bx, bz] = w.pts[s + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    each((ax + bx) / 2, (az + bz) / 2, L / 2 + r, (k, x, z) => { const al = (x - ax) * ux + (z - az) * uz, ac = Math.abs(-(x - ax) * uz + (z - az) * ux); if (al < -r || al > L + r || ac > r) return;
      const wob = 0.6 * Math.sin(al * 0.21 + ax) + 0.35 * Math.sin(al * 0.57 + az), c = Math.abs(ac - Math.abs(wob)), v = wide ? Math.max(1 - sm(0.7, 2.0, c), 0.95 * (1 - sm(0.4, 1.2, Math.abs(ac - (r - 1.5)))), 0.3) : 1 - 0.7 * sm(r * 0.45, r, c); D[k * 4 + 1] = Math.max(D[k * 4 + 1], Math.round(v * 200)); }); } }
  for (const s of P.SPACES) if (s.rect && s.kind !== 'park') { const [a, b, c, d] = s.rect; each((a + c) / 2, (b + d) / 2, Math.hypot(c - a, d - b) / 2, (k, x, z) => { if (x > a && x < c && z > b && z < d) D[k * 4 + 1] = Math.max(D[k * 4 + 1], 40); }); }
  // the doors: a path trodden out to the way; shop fronts swept clean, the heap left at the edge
  const door = (px, pz, nx, nz, half, deep, swept) => each(px + nx * deep / 2, pz + nz * deep / 2, half + deep + 1, (k, x, z) => { const d = (x - px) * nx + (z - pz) * nz, s = Math.abs(-(x - px) * nz + (z - pz) * nx); if (d < -0.6 || solid[k]) return;
    if (s < half && d < deep) { if (swept) D[k * 4 + 3] = 255; D[k * 4 + 1] = Math.max(D[k * 4 + 1], 190); } else if (swept && s < half + 0.6 && d < deep + 0.6) D[k * 4] = Math.min(235, D[k * 4] + 55); });
  for (const d of T.shopFronts) { const m = [(d.a[0] + d.b[0]) / 2, (d.a[2] + d.b[2]) / 2]; door(m[0], m[1], d.n[0], d.n[2] ?? d.n[1], Math.hypot(d.a[0] - d.b[0], d.a[2] - d.b[2]) / 2, 1.7, true); }
  for (const d of T.houseDoors) { const s = (d.s0 + d.s1) / 2; door(d.o[0] + d.r[0] * s + d.n[0] * d.d, d.o[1] + d.r[1] * s + d.n[1] * d.d, d.n[0], d.n[1], 0.8, 2.6, false); }
  // the plough's lanes, and the snow it throws up on either side of them; then the feet: the courts and wharves, and from every door the short way to the next cleared stretch
  const ribbon = (pts, r, fn, wob = 1) => { for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; each((ax + bx) / 2, (az + bz) / 2, L / 2 + r, (k, x, z) => { const al = Math.max(0, Math.min(L, (x - ax) * ux + (z - az) * uz)), q = Math.hypot(x - ax - al * ux, z - az - al * uz) + wob * (0.16 * Math.sin(x * 0.7 + z * 0.9) + 0.1 * Math.sin(x * 1.9 - z * 1.3)); if (q < r && !solid[k]) fn(k, q); }); } };
  for (const [hw, pts] of CLEAR) ribbon(pts, hw + 0.2, (k, q) => { D[k * 4 + 3] = Math.max(D[k * 4 + 3], Math.round(245 * (1 - sm(hw - 0.25, hw + 0.2, q)))); D[k * 4 + 1] = Math.max(D[k * 4 + 1], 225); }, 0.2);
  for (const [hw, pts] of CLEAR) ribbon(pts, hw + 1.1, (k, q) => { if (D[k * 4 + 3] < 40 && !(D[k * 4 + 2] & 1)) { D[k * 4] = Math.min(245, D[k * 4] + Math.round(75 * sm(hw, hw + 0.35, q) * (1 - sm(hw + 0.5, hw + 1.1, q)))); D[k * 4 + 2] |= 1; } }, 0.2);
  const foot = pts => ribbon(pts, 0.95, (k, q) => { D[k * 4 + 1] = Math.max(D[k * 4 + 1], Math.round(215 * (1 - sm(0.3, 0.95, q)))); });
  for (const t of TRAILS) foot(t);
  // outside the walls the map reaches some way out: the lanes there, two ruts for the carts, one path for feet (farther off: snowglsl.mjs snT)
  for (const l of LANES) if (l.pts.some(p => p[0] > x0 - 90 && p[1] > z0 - 90 && p[0] < x0 + NX * C + 90 && p[1] < z0 + NZ * C + 90)) ribbon(l.pts, 1.7, (k, q) => { const cart = l.kind < 3 || l.kind === 5; D[k * 4 + 1] = Math.max(D[k * 4 + 1], Math.round(215 * (1 - (cart ? sm(0.25, 0.6, Math.abs(q - 0.8)) : sm(0.3, 0.9, q))))); });
  { const L = [...CLEAR.map(c => c[1]), ...TRAILS], from = [...T.shopFronts.map(d => [(d.a[0] + d.b[0]) / 2 + d.n[0] * 1.4, (d.a[2] + d.b[2]) / 2 + (d.n[2] ?? d.n[1]) * 1.4]), ...T.houseDoors.map(d => { const s = (d.s0 + d.s1) / 2; return [d.o[0] + d.r[0] * s + d.n[0] * (d.d + 1.2), d.o[1] + d.r[1] * s + d.n[1] * (d.d + 1.2)]; })];
    for (const [x, z] of from) { let b = 26, qx = 0, qz = 0; for (const pts of L) for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), X = ax + dx * t, Z = az + dz * t, l = Math.hypot(x - X, z - Z); if (l < b) { b = l; qx = X; qz = Z; } }
      if (b > 25 || b < 1.2 || Math.abs(z) < 9.6) continue; const lead = b * 0.45 * (hash('w' + Math.round(x * 3)) > 0.5 ? 1 : -1), ex = qx - (qz - z) / b * lead * 0.6, ez = qz + (qx - x) / b * lead * 0.6; let ok = true; for (let s = 0.1; s <= 1; s += 0.08) if (at(x + (ex - x) * s, z + (ez - z) * s)) ok = false; foot([[x, z], ok ? [ex, ez] : [qx, qz]]); } }
  for (const t of P.TREES) { const [x, z] = t.p, r = t.kind === 'pine' ? 2.6 : t.kind === 'apple' ? 1.9 : 3.0, a = t.kind === 'pine' ? 1 : 0.32; each(x, z, r + 1, (k, X, Z) => { const v = a * (1 - sm(r * 0.55, r + 0.8, Math.hypot(X - x, Z - z))); D[k * 4 + 2] = Math.max(D[k * 4 + 2], Math.round(v * 255)); }); }
  // the roofs
  for (const p of T.plots) { const R = T.roofs.find(q => q.id === p.id), h = Math.round(hash(p.id) * 255), o = NX * NZ;
    each(p.cx, p.cz, Math.hypot(p.hw, p.hd) + 0.8, (k, x, z) => { if (!P.inObb(p, x, z, 0.5) || (D[(k + o) * 4 + 2] && !P.inObb(p, x, z))) return; let s = 0.5;
      if (R) { const u = Math.abs((x - R.c[0]) * R.u[0] + (z - R.c[1]) * R.u[1]), v = (x - R.c[0]) * R.v[0] + (z - R.c[1]) * R.v[1], [, , b0, b1] = R.rect, B = R.type === 'gableFront' ? 1 - u / Math.max(0.1, p.hw) : 1 - Math.abs(v - (b0 + b1) / 2) / Math.max(0.1, (b1 - b0) / 2); s = Math.max(0, Math.min(1, B)); }
      D[(k + o) * 4] = h; D[(k + o) * 4 + 1] = Math.round(s * 255); D[(k + o) * 4 + 2] = R && R.type !== 'flat' && R.tan > 0.35 ? 255 : 0; }); }
  return { data: D, NX, NZ, C, x0, z0, solid, at: (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i >= 0 && j >= 0 && i < NX && j < NZ ? (j * NX + i) * 4 : -1; } };
}
const GROUND = new Set(['setts', 'flags', 'grass', 'garden', 'wharf', 'stone', 'sandstone', 'dressed']);
export function snowHeights(P, T) {
  const T0 = P.TOWN, C = 0.25, x0 = T0.x0, z0 = T0.z0, NX = Math.round((T0.x1 - x0) / C), NZ = Math.round((T0.z1 - z0) / C), H = new Float32Array(NX * NZ).fill(-99);
  const base = (x, z) => { const a = Math.abs(z); return a < P.CANAL.wharf + 0.05 && x < P.CANAL.wharfX[1] ? P.CANAL.yWharf : P.terrainY(x, z); };
  for (const b of T.parts.values()) { if (!GROUND.has(b.mat) || String(b.chunk).startsWith('in:')) continue; const p = b.p, hard = b.mat === 'stone' || b.mat === 'sandstone';
    for (let i = 0; i < p.length; i += 9) { if (b.n[i + 1] < 0.7) continue; const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8], det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-6) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / C)), i1 = Math.min(NX - 1, Math.floor((Math.max(ax, bx, cx) - x0) / C)), j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / C)), j1 = Math.min(NZ - 1, Math.floor((Math.max(az, bz, cz) - z0) / C));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const x = x0 + (k + 0.5) * C, z = z0 + (j + 0.5) * C, u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        const y = u * p[i + 1] + v * p[i + 4] + (1 - u - v) * p[i + 7], g = base(x, z); if (y > g + (hard ? 0.17 : 1.3) || y < g - 0.4 || (hard && Math.abs(x) < 2.8 && z < P.PARK.zFoot + 0.6 && z > P.PARK.zTop - 0.2)) continue; const q = j * NX + k; if (y > H[q]) H[q] = y; } } }
  const data = new Uint8Array(NX * NZ * 4); let n = 0;
  const get = (i, j) => i < 0 || j < 0 || i >= NX || j >= NZ ? -99 : H[j * NX + i];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const q = j * NX + i; let y = H[q], ok = y > -90; { const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C; if (Math.abs(x) < 2.4 && z < P.PARK.zFoot + 0.4 && z > P.PARK.zTop) ok = false; }        // the Belvedere's stair keeps its own treads
    if (!ok) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1], [-2, 0], [2, 0], [0, -2], [0, 2]]) y = Math.max(y, get(i + a, j + b));    // the sheet runs on level to where it is cut
    const v = Math.max(0, Math.min(65535, Math.round((Math.max(y, -7.9) + 8) * 2048))); data[q * 4] = v >> 8; data[q * 4 + 1] = v & 255; data[q * 4 + 2] = ok ? 255 : 0; data[q * 4 + 3] = 255; if (ok) n++; }
  return { data, NX, NZ, C, x0, z0, scale: 2048, off: 8, n, at: (x, z) => { const y = get(Math.floor((x - x0) / C), Math.floor((z - z0) / C)); return y > -90 ? y : null; } };
}
const CAPS = new Set(['stone', 'dressed', 'quay', 'metal', 'roof', 'kit', 'wood', 'plaster', 'sandstone', 'brick', 'glaze']);
export const CAPW = 40;                                             // one mesh a 40 m square
// tri soup in, { cell -> { p, l } } out: p positions, l = [lifted 0 / 1, kind (0 ledge, 1 roof), centre x, centre z] a vertex
export function snowCaps(list, out = new Map(), minUp = 0.45) {
  for (const { p, n, roof } of list) {
    const key = i => Math.round(p[i] * 200) + ',' + Math.round(p[i + 1] * 200) + ',' + Math.round(p[i + 2] * 200), T = [], E = new Map();
    for (let i = 0; i < p.length; i += 9) { if (n[i + 1] < minUp) continue; const a = [key(i), key(i + 3), key(i + 6)]; if (a[0] === a[1] || a[1] === a[2] || a[0] === a[2]) continue; const t = { i, id: T.length, g: T.length, a }; T.push(t);
      for (let e = 0; e < 3; e++) { const u = a[e], v = a[(e + 1) % 3], k = u < v ? u + '|' + v : v + '|' + u; let L = E.get(k); if (!L) E.set(k, L = []); L.push([t, e]); } }
    const root = t => { while (T[t].g !== t) t = T[t].g = T[T[t].g].g; return t; }, same = (s, t) => Math.abs(n[s.i] - n[t.i]) + Math.abs(n[s.i + 1] - n[t.i + 1]) + Math.abs(n[s.i + 2] - n[t.i + 2]) < 0.05;
    for (const L of E.values()) for (let i = 1; i < L.length; i++) if (same(L[0][0], L[i][0])) T[root(L[i][0].id)].g = root(L[0][0].id);
    const B = new Map(); T.forEach((t, k) => { const r = root(k); let b = B.get(r); if (!b) B.set(r, b = { x: 0, z: 0, w: 0, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }); for (let v = 0; v < 9; v += 3) { const x = p[t.i + v], z = p[t.i + v + 2]; b.x += x; b.z += z; b.w++; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); } });
    const cell = (x, z) => { const k = Math.floor(x / CAPW) + ',' + Math.floor(z / CAPW); let c = out.get(k); if (!c) out.set(k, c = { p: [], l: [] }); return c; };
    T.forEach((t, k) => { const b = B.get(root(k)), cx = b.x / b.w, cz = b.z / b.w, big = Math.max(b.x1 - b.x0, b.z1 - b.z0) > 1.6, o = cell((p[t.i] + p[t.i + 3] + p[t.i + 6]) / 3, (p[t.i + 2] + p[t.i + 5] + p[t.i + 8]) / 3);
      if (Math.max(b.x1 - b.x0, 0) * Math.max(b.z1 - b.z0, 0) < 0.0004) return;
      const put = (v, up) => { const x = p[t.i + v], y = p[t.i + v + 1], z = p[t.i + v + 2]; let hx = cx, hz = cz; if (big) { const dx = cx - x, dz = cz - z, L = Math.hypot(dx, dz) || 1; hx = x + dx / L * 0.3; hz = z + dz / L * 0.3; } o.p.push(x, y, z); o.l.push(up, roof ? 1 : 0, hx, hz); };   // where it asks whether the sky is open: a hand's breadth in from its edge
      put(0, 1); put(3, 1); put(6, 1);
      for (let e = 0; e < 3; e++) { const u = t.a[e], v = t.a[(e + 1) % 3], L = E.get(u < v ? u + '|' + v : v + '|' + u); if (L.some(([q]) => q !== t && same(q, t))) continue; const A = e * 3, C = (e + 1) % 3 * 3; put(A, 0); put(C, 0); put(C, 1); put(A, 0); put(C, 1); put(A, 1); } });
  }
  return out;
}
export const capList = T => [...T.parts.values()].filter(b => CAPS.has(b.mat) && !String(b.chunk).startsWith('in:')).map(b => ({ p: b.p, n: b.n, roof: b.mat === 'roof' || b.mat === 'glaze' }));
// icicles: [x, y, z, length, thickness, how shaded 0..1] along the eaves; in rows with gaps, longest under the north ones
export function eaveIce(T, step = 0.24) {
  let s = 4711; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, out = [];
  for (const R of T.roofs) { if (R.type === 'flat' || R.type === 'spire' || R.tan < 0.3) continue; const [a0, a1, b0, b1] = R.rect, front = R.type === 'gableFront', ov = R.ext ?? [];
    for (const sd of [-1, 1]) { const nx = (front ? R.u[0] : R.v[0]) * sd, nz = (front ? R.u[1] : R.v[1]) * sd, shade = 0.25 + 0.75 * sm(-0.2, 0.7, -nz), off = front ? (sd > 0 ? a1 : -a0) : (sd > 0 ? b1 : -b0), lo = front ? b0 : a0, hi = front ? b1 : a1, ex = 0.32, tx = front ? R.v[0] : R.u[0], tz = front ? R.v[1] : R.u[1];
      let run = 0; for (let t = lo + 0.2; t < hi - 0.2; t += step * (0.6 + 0.8 * r())) { if ((run -= 1) < -6 - 14 * r()) run = 6 + 16 * r(); if (run < 0) continue; const q0 = r(), len = (0.07 + 0.42 * Math.pow(q0, 2.2) + 0.45 * Math.max(0, q0 - 0.88) / 0.12) * shade;                 // the odd one, where the gutter leaks, as long as an arm
        out.push([R.c[0] + nx * (off + ex) + tx * t, R.e - 0.32 * R.tan - 0.05, R.c[1] + nz * (off + ex) + tz * t, len, 0.008 + 0.03 * len + 0.006 * r(), shade, R.id]); } } }
  return out;
}
