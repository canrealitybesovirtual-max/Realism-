// Cendrevoir: lamplight that lights the town. All the lamps together (street standards, wall brackets, door lanterns, the
// wharves' bulkhead lamps, the wall-walk's and the passages' lanterns, mill, farm and Haut-Val) are worked out once at load
// into a volume over the town: 1 m squares, 1.5 m high, and in each the light arriving there from every lamp that can see it
// (houses, bridges, the quay's edge and the Belvedere's bank throw their shadow), as one vector (whence, how much) and a sum.
// Every matt material reads it once a pixel by the way it faces (installLamps puts it into three's Lambert shader), so fronts,
// trunks, crowns, benches, boats, washing, animals and snow are all lit by the lamps beside them, at the price of one texture
// read after dark and one comparison by day. It takes the place of three point lights and of the pools once laid on the ground.
//   LAMP_U.lfK: x how bright the lamps are now (0 by day), y the glow of the town's own light under the sky
//   A new lamp: push it into P.LAMPS before makeNight, or give it to lampList. Defines: LF_OFF keeps a material out.
import * as P from './plan.mjs';
import { SNOW_U, F } from './snowglsl.mjs';
import { GATE } from './outland.mjs';
import { HOUSE as MILLH } from './moulinplan.mjs';
import { HOUSE as FARMH, BARN } from './fermeplan.mjs';

export const REACH = 20, DY = 1.5, NY = 14;
// the places it covers: corner, size (squares), height of the lowest layer, where its rows begin in the shared volume
export const ZONES = [
  { id: 'town', x0: -126, z0: -128, nx: 252, nz: 248, y0: -4, row: 0 },
  { id: 'mill', x0: -173, z0: 0, nx: 44, nz: 42, y0: -2.5, row: 249, at: 0 },
  { id: 'farm', x0: 134, z0: 159, nx: 44, nz: 42, y0: 2.2, row: 249, at: 45 },
  { id: 'hautval', x0: -642, z0: -422, nx: 160, nz: 42, y0: 47.6, row: 249, at: 90 },
];
export const SIZE = [252, NY, 291];
// a lamp: p its flame, k its strength (1 = a street lantern), r how far it carries, and what stops it: trench (down on the wharves),
// cap (a vault or roof overhead: nothing over this height), low (nothing under this)
// (lamps close to a wall are counted from a little way out, or the wall behind them, seen from the squares in front, would lie in the dark)
export function lampList(P, T, lanterns = []) {
  const L = [];
  for (const l of P.LAMPS) L.push({ p: [l.p[0], P.terrainY(l.p[0], l.p[1]) + 4.0, l.p[1]], k: l.kind === 'console' ? 0.8 : l.kind === 'arched' ? 0.75 : 1 });
  for (const l of T?.high?.lamps ?? []) { const y = l.p[1] - 0.4, in2 = l.k === 7; L.push({ p: l.q ?? [l.p[0], y, l.p[2]], k: in2 ? 0.55 : 0.3, r: in2 ? 13 : l.k ? 6 : 7, cap: y + 0.8, low: in2 ? undefined : (l.y ?? y - 2) - 0.5 }); }
  for (const l of P.WHARF_LAMPS ?? []) L.push({ p: l.p.map((v, k) => v + l.n[k] * 0.6), k: 0.42, r: 11, trench: 1, cap: -0.3 });
  for (const l of lanterns) L.push({ p: [l.x + Math.sin(l.yaw) * 0.7, l.y + 0.12, l.z + Math.cos(l.yaw) * 0.7], k: 0.1, r: 7 });
  return L;
}
// a shop's window: lamps along it, half a metre out, shining only away from the house
export function shopLamps(P, f) {
  const [a, b, n] = [f.a, f.b, f.n], w = Math.hypot(b[0] - a[0], b[2] - a[2]), c = Math.max(2, Math.round(w / 1.6)), y = P.terrainY((a[0] + b[0]) / 2 + n[0], (a[2] + b[2]) / 2 + n[2]) + 1.7;
  return Array.from({ length: c }, (_, i) => { const t = (i + 0.5) / c; return { p: [a[0] + (b[0] - a[0]) * t + n[0] * 0.5, y, a[2] + (b[2] - a[2]) * t + n[2] * 0.5], n: [n[0], n[2]], k: 0.4 * w / c / 1.6, r: 9 }; });
}
const sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// what stands there: two half-metre maps of heights, for the light's way (with the bridges) and for what is solid
function heights(Z, P, T) {
  const nx = Z.nx * 2, nz = Z.nz * 2, H = new Float32Array(nx * nz), S = new Float32Array(nx * nz), C = P.CANAL, land = new Float32Array(((nx >> 2) + 1) * ((nz >> 2) + 1)).fill(-1e4);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = Z.x0 + i * 0.5 + 0.25, z = Z.z0 + j * 0.5 + 0.25; let g, s;
    if (Z.id === 'town' && Math.abs(x) < 119 && z > -123 && z < 99) g = P.terrainY(x, z); else { const k = (j >> 2) * ((nx >> 2) + 1) + (i >> 2); if (land[k] < -9e3) land[k] = P.terrainY(Z.x0 + (i >> 2) * 2 + 1, Z.z0 + (j >> 2) * 2 + 1); g = land[k]; }       // (the country's ground is dear to ask: every 2 m will do)
    if (Z.id === 'town' && Math.abs(z) < C.wharf + C.parapetT) { const az = Math.abs(z), deck = P.BRIDGES.some(b => Math.abs(x - b.x) < b.w / 2);
      g = az > C.wharf ? (deck ? 0 : C.parapetH) : az > C.water && x > C.wharfX[0] && x < C.wharfX[1] ? C.yWharf : x > C.lock.x0 && az > C.water ? 0 : C.yWater; s = Math.min(g, 0); if (deck) g = 0.3; }
    H[j * nx + i] = g; S[j * nx + i] = s ?? g; }
  const block = (cx, cz, ux, uz, hw, hd, y) => { const r = Math.hypot(hw, hd); for (let j = Math.max(0, Math.floor((cz - r - Z.z0) * 2)); j < Math.min(nz, (cz + r - Z.z0) * 2 + 1); j++) for (let i = Math.max(0, Math.floor((cx - r - Z.x0) * 2)); i < Math.min(nx, (cx + r - Z.x0) * 2 + 1); i++) {
    const dx = Z.x0 + i * 0.5 + 0.25 - cx, dz = Z.z0 + j * 0.5 + 0.25 - cz; if (Math.abs(dx * ux + dz * uz) > hw || Math.abs(-dx * uz + dz * ux) > hd) continue; const k = j * nx + i; if (y > H[k]) H[k] = y; if (y > S[k]) S[k] = y; } };
  const box = (b, y) => block((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1, 0, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2, y);
  if (Z.id === 'town') {
    const W = P.TOWN, gate = (x, z) => z > GATE.zIn - 2 && GATE.xs.some(g => Math.abs(x - g) < GATE.half);                    // the carriage ways through the land gates stay open
    for (const p of T.plots) if (!p.under && !p.lm?.waterArch) block(p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, p.eaves);
    box({ x0: -W.x1, x1: W.x1, z0: -W.wallInN - 1.2, z1: -W.wallInN }, 6); box({ x0: -W.x1, x1: W.x1, z0: W.wallInS, z1: W.wallInS + 1.2 }, 6);
    for (const s of [-1, 1]) for (const [a, b] of [[-W.wallInN, -C.wharf], [C.wharf, W.wallInS]]) box({ x0: s < 0 ? -W.x1 : W.wallIn, x1: s < 0 ? -W.wallIn : W.x1, z0: a, z1: b }, 6);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (gate(Z.x0 + i * 0.5 + 0.25, Z.z0 + j * 0.5 + 0.25)) H[j * nx + i] = S[j * nx + i] = 0;
  } else if (Z.id === 'mill') box(MILLH, MILLH.eaves); else if (Z.id === 'farm') { const y = P.terrainY(140, 180); box(FARMH, y + FARMH.eaves); box(BARN, y + BARN.eaves); }
  else for (const c of T.colliders) if (c.t === 'box' && /^(building hv-|degustation wall|church)/.test(c.tag ?? '') && c.c[0] < -500 && c.h[1] > 1.2) { const a = c.yaw || 0; block(c.c[0], c.c[2], Math.cos(a), -Math.sin(a), c.h[0], c.h[2], c.c[1] + c.h[1]); }
  return { nx, nz, H, S };
}
// G: lights with hours of their own (shop windows): each a list of lamps, given back as the few squares it reaches: [square, x, y, z, sum]
export function bakeLamps(P, T, L, G = []) {
  const [SX, , SZ] = SIZE, N = SX * NY * SZ, V = new Float32Array(N * 4), at = (Z, i, y, j) => ((Z.row + j) * NY + y) * SX + (Z.at ?? 0) + i;
  const maps = {}, own = [];
  for (const Z of ZONES) { const M = maps[Z.id] = heights(Z, P, T), near = l => l.p[0] > Z.x0 - 12 && l.p[0] < Z.x0 + Z.nx + 12 && l.p[2] > Z.z0 - 12 && l.p[2] < Z.z0 + Z.nz + 12;
    const shine = l => { const [lx, ly, lz] = l.p, R = l.r ?? REACH, i0 = Math.max(0, Math.floor(lx - R - Z.x0)), i1 = Math.min(Z.nx - 1, Math.ceil(lx + R - Z.x0)), j0 = Math.max(0, Math.floor(lz - R - Z.z0)), j1 = Math.min(Z.nz - 1, Math.ceil(lz + R - Z.z0));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = Z.x0 + i + 0.5, z = Z.z0 + j + 0.5, dx = lx - x, dz = lz - z, h2 = dx * dx + dz * dz; if (h2 > R * R) continue; const h = Math.sqrt(h2), face = l.n ? sst(0.1, 0.8, -(l.n[0] * dx + l.n[1] * dz) / Math.max(h, 0.3)) : 1; if (!face) continue;
        if (l.trench && Math.abs(z) > P.CANAL.wharf + 0.6) continue;
        // walk from the lamp to this square: what stands between hides everything here under a certain height
        let vis = l.low ?? -99; const n = Math.ceil(h * 2);
        if (!l.trench) for (let s = 1; s < n; s++) { const t = s / n, a = ((lx - dx * t - Z.x0) * 2) | 0, b = ((lz - dz * t - Z.z0) * 2) | 0; if (a < 0 || b < 0 || a >= M.nx || b >= M.nz || h * t < 0.4) continue;
          const y = ly + (M.H[b * M.nx + a] - ly) / t; if (y > vis) vis = y; }
        if (vis > ly + 6) continue; const top = l.cap ?? 99, edge = 1 - sst(R * 0.62, R, h);
        for (let k = 0; k < NY; k++) { const y = Z.y0 + k * DY; if (y > top) break; const open = l.trench ? 1 : sst(vis - 0.7, vis + 0.7, y); if (open <= 0) continue;
          const dy = ly - y, d2 = h2 + dy * dy, d = Math.sqrt(d2) || 0.01, up = dy / d, out = 1 - up * up;                                                         // the lantern throws most of its light out and down, little past its cap
          const I = (l.k ?? 1) * 18 * (up >= 0 ? 1 + 1.3 * out * up * 1.6 : Math.max(0.3, 1 + up * 1.3)) * edge * open * face / (d2 + 3), o = at(Z, i, k, j) * 4, g = I / d;
          V[o] += dx * g; V[o + 1] += dy * g; V[o + 2] += dz * g; V[o + 3] += I; } } return [i0, i1, j0, j1]; };
    // squares inside a house or under the ground take their open neighbours' light, so a wall's face does not blend into the dark behind it
    const TH = new Float32Array(Z.nx * Z.nz), solid = (i, k, j) => TH[j * Z.nx + i] > Z.y0 + k * DY + 0.2;       // (the second highest of a square's four quarters: solid when half of it is)
    for (let j = 0; j < Z.nz; j++) for (let i = 0; i < Z.nx; i++) { const q = (j * M.nx + i) * 2, a = M.S[q], b = M.S[q + 1], c = M.S[q + M.nx], d = M.S[q + M.nx + 1]; TH[j * Z.nx + i] = Math.max(Math.min(a, b), Math.min(c, d), Math.min(Math.max(a, b), Math.max(c, d))); }
    const spread = (a0, a1, b0, b1) => { for (let k = NY - 1; k >= 0; k--) { const fill = []; for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) { if (!solid(i, k, j)) continue; const o = at(Z, i, k, j) * 4; let n = 0, s = [0, 0, 0, 0];
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const I = i + a, J = j + b; if (I < 0 || J < 0 || I >= Z.nx || J >= Z.nz || solid(I, k, J)) continue; const q = at(Z, I, k, J) * 4, w = a && b ? 0.7 : 1; n += w; for (let c = 0; c < 4; c++) s[c] += V[q + c] * w; }
        if (n) fill.push(o, s[0] / n, s[1] / n, s[2] / n, s[3] / n); else if (k < NY - 1 && !solid(i, k + 1, j)) { const q = at(Z, i, k + 1, j) * 4; fill.push(o, V[q], V[q + 1], V[q + 2], V[q + 3]); } else fill.push(o, 0, 0, 0, 0); }
      for (let f = 0; f < fill.length; f += 5) for (let c = 0; c < 4; c++) V[fill[f] + c] = fill[f + 1 + c]; } };
    // the lights with hours first, one after the other in the still empty volume, then all the lamps
    G.forEach((g, n) => { const W = g.filter(near); if (!W.length) return; let [a0, a1, b0, b1] = [1e9, -1, 1e9, -1]; for (const l of W) { const b = shine(l); a0 = Math.min(a0, b[0] - 1); a1 = Math.max(a1, b[1] + 1); b0 = Math.min(b0, b[2] - 1); b1 = Math.max(b1, b[3] + 1); }
      a0 = Math.max(a0, 0); b0 = Math.max(b0, 0); a1 = Math.min(a1, Z.nx - 1); b1 = Math.min(b1, Z.nz - 1); spread(a0, a1, b0, b1); const S = own[n] ??= [];
      for (let j = b0; j <= b1; j++) for (let k = 0; k < NY; k++) for (let i = a0; i <= a1; i++) { const o = at(Z, i, k, j) * 4; if (V[o + 3] > 0.004) S.push(o, V[o], V[o + 1], V[o + 2], V[o + 3]); V[o] = V[o + 1] = V[o + 2] = V[o + 3] = 0; } });
    for (const l of L) if (near(l)) shine(l);
    spread(0, Z.nx - 1, 0, Z.nz - 1); }
  return { V, maps, own: G.map((g, n) => Float32Array.from(own[n] ?? [])) };
}
// the light at a point facing n, as the shader works it out (tests, and whoever wants to know how bright a place is)
export function lampLight(V, p, n = [0, 1, 0]) {
  const q = p.map((v, k) => v + n[k] * 0.6), Z = ZONES.find(Z => q[0] > Z.x0 + 1 && q[0] < Z.x0 + Z.nx - 1 && q[2] > Z.z0 + 1 && q[2] < Z.z0 + Z.nz - 1); if (!Z) return 0;
  const i = Math.floor(q[0] - Z.x0), j = Math.floor(q[2] - Z.z0), k = Math.max(0, Math.min(NY - 1, Math.round((q[1] - Z.y0) / DY))), o = (((Z.row + j) * NY + k) * SIZE[0] + (Z.at ?? 0) + i) * 4, w = V[o + 3]; if (w < 1e-4) return 0;
  const r = Math.hypot(V[o], V[o + 1], V[o + 2]), c = (n[0] * V[o] + n[1] * V[o + 1] + n[2] * V[o + 2]) / Math.max(r, 1e-4); return r * Math.max(0, (c + 0.18) / 1.18) + (w - r) * 0.3 + w * 0.05;
}
export const LAMP_U = { lfMap: { value: null }, lfK: F(0, 0, 0, 0), lfB: F(...ZONES.flatMap(Z => [Z.x0, Z.z0, Z.nx, Z.nz])), lfO: F(...ZONES.flatMap(Z => [Z.at ?? 0, Z.row, Z.y0, 0])) };
export const LAMP_GL = `
  uniform highp sampler3D lfMap; uniform vec4 lfK; uniform vec4 lfB[${ZONES.length}], lfO[${ZONES.length}];
  vec3 lampE(vec3 p, vec3 n) {              // the light of all the lamps on a surface at p that faces n
    vec3 q = p + n * 0.6; vec3 E = lfK.y * vec3(1.0, 0.83, 0.64) * (0.62 + 0.38 * n.y) * (1.0 - smoothstep(125.0, 190.0, length(p.xz * vec2(0.85, 1.0))));       // the town's own glow, thrown back by walls and air
    for (int i = 0; i < ${ZONES.length}; i++) { vec2 a = q.xz - lfB[i].xy; if (a.x < 1.0 || a.y < 1.0 || a.x > lfB[i].z - 1.0 || a.y > lfB[i].w - 1.0) continue;
      vec4 v = textureLod(lfMap, vec3((a.x + lfO[i].x) / ${SIZE[0]}.0, ((q.y - lfO[i].z) / ${DY} + 0.5) / ${NY}.0, (a.y + lfO[i].y) / ${SIZE[2]}.0), 0.0);
      float r = length(v.xyz), e = r * max(0.0, (dot(n, v.xyz) / max(r, 1e-4) + 0.18) / 1.18) + max(v.w - r, 0.0) * 0.3 + v.w * 0.05;
      E += e * lfK.x * vec3(1.0, 0.6, 0.27); break; }
    return E; }`;
let done = false;
export function installLamps(THREE) {        // after installSnow: snow has turned the surface white and bent its normal by then
  if (done) return; done = true; const t = new THREE.Data3DTexture(new Uint16Array(4), 1, 1, 1); t.type = THREE.HalfFloatType; t.needsUpdate = true; LAMP_U.lfMap.value = t; Object.assign(SNOW_U, LAMP_U);
  const C = THREE.ShaderChunk, UU = THREE.UniformsUtils, clone = UU.clone, SL = THREE.ShaderLib;
  C.lights_lambert_pars_fragment += LAMP_GL; C.lights_phong_pars_fragment += LAMP_GL; UU.clone = src => { const u = clone(src); if (src === SL.phong.uniforms) Object.assign(u, LAMP_U); return u; };       // (brass, glass, the canal: Phong; the matt ones get theirs with the snow's)
  for (const L of [SL.lambert, SL.phong]) L.fragmentShader = L.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#ifndef LF_OFF
	if (lfK.x + lfK.y > 0.0005) reflectedLight.indirectDiffuse += BRDF_Lambert(diffuseColor.rgb) * lampE(cameraPosition - vViewPosition * mat3(viewMatrix), normal * mat3(viewMatrix));
#endif`);
}
export function makeLamps(THREE, P, T, lanterns) {
  const L = lampList(P, T, lanterns), t0 = performance.now(), F = T.shopFronts ?? [], { V, own } = bakeLamps(P, T, L, F.map(f => shopLamps(P, f))), H = new Uint16Array(V.length), h = THREE.DataUtils.toHalfFloat; for (let i = 0; i < V.length; i++) if (V[i]) H[i] = h(V[i]);
  const t = new THREE.Data3DTexture(H, ...SIZE); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  LAMP_U.lfMap.value.dispose(); LAMP_U.lfMap.value = t; const K = LAMP_U.lfK.value;
  // the shops' windows: only the squares they reach are kept, with the light there now; a shop that shuts or opens is taken out of the volume or
  // laid into it (eight at a time: at dusk one street after the other, never a long frame)
  const now = new Map(), on = F.map(() => 0); let begun = false; for (const o of own) for (let i = 0; i < o.length; i += 5) if (!now.has(o[i])) now.set(o[i], Float32Array.of(V[o[i]], V[o[i] + 1], V[o[i] + 2], V[o[i] + 3]));
  function shops(lit) { let n = 0; for (let f = 0; f < F.length && (n < 8 || !begun); f++) { const k = lit(F[f]) ? 1 : 0, o = own[f]; if (k === on[f]) continue; const d = k - on[f]; on[f] = k; n++;
      for (let i = 0; i < o.length; i += 5) { const q = now.get(o[i]); for (let c = 0; c < 4; c++) H[o[i] + c] = h(q[c] += d * o[i + 1 + c]); } }
    begun = true; if (n) t.needsUpdate = true; return n > 0; }
  return { n: L.length, ms: performance.now() - t0, tex: t, shops, on, cells: now.size, set(night) { K[0] = night * 2.3; K[1] = night * 0.13; } };
}
