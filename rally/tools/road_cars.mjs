// The two road cars, from the interstate game's own packed files to GLBs that tools/build_cars.mjs can read:
//   assets-src/cars/saloon-player.json -> saloon97.glb,  assets-src/cars/police.glb -> patrol04.glb
//   node tools/road_cars.mjs && node tools/build_cars.mjs saloon97 patrol04
// Both came without wheels (that game drew its own), the saloon also without a steering wheel: built here to the real sizes
// (tyres 225/60 R16; cast five-spoke rims, the patrol car's black steel ones with a chrome cap). Car frame as in build_cars.mjs.
import * as THREE from '../vendor/three/build/three.module.js';
import { Document } from '@gltf-transform/core';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from './gltf_bake.mjs';
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets-src', 'cars'), PI = Math.PI;

class Out {
  constructor() { this.doc = new Document(); this.buf = this.doc.createBuffer(); this.scene = this.doc.createScene(); this.mats = {}; this.tex = {}; }
  async png(name, w, h, px) { return this.tex[name] ??= this.doc.createTexture(name).setMimeType('image/png').setImage(new Uint8Array(await sharp(Buffer.from(px), { raw: { width: w, height: h, channels: 4 } }).png().toBuffer())); }
  image(name, bytes, mime) { return this.tex[name] ??= this.doc.createTexture(name).setMimeType(mime).setImage(new Uint8Array(bytes)); }
  // o: { color [r, g, b, a], rough, metal, map, glow (texture), blend, double }
  mat(name, o = {}) {
    if (this.mats[name]) return this.mats[name]; const m = this.mats[name] = this.doc.createMaterial(name), c = o.color || [1, 1, 1];
    m.setBaseColorFactor([c[0], c[1], c[2], c[3] ?? 1]).setRoughnessFactor(o.rough ?? 0.6).setMetallicFactor(o.metal ?? 0).setDoubleSided(o.double ?? true);
    if (o.map) m.setBaseColorTexture(o.map); if (o.glow) m.setEmissiveTexture(o.glow).setEmissiveFactor([1, 1, 1]); if (o.blend) m.setAlphaMode('BLEND');
    return m;
  }
  // g: a THREE geometry in the car frame
  add(part, g, mat) {
    if (g.index) {   // only the vertices still in use: build_cars.mjs measures the parts by them
      const map = new Map(), I = Array.from(g.index.array, i => { if (!map.has(i)) map.set(i, map.size); return map.get(i); }), q = new THREE.BufferGeometry(), keep = [...map.keys()];
      for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(keep.flatMap(i => Array.from({ length: a.itemSize }, (_, j) => a.array[i * a.itemSize + j]))), a.itemSize));
      q.setIndex(I); g = q;
    }
    const n = g.attributes.position.count, A = (a, k, T) => this.doc.createAccessor().setType(T).setArray(new Float32Array(a ? Array.from({ length: n * k }, (_, i) => a.array[i]) : n * k)).setBuffer(this.buf);
    const p = this.doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', A(g.attributes.position, 3, 'VEC3')).setAttribute('NORMAL', A(g.attributes.normal, 3, 'VEC3')).setAttribute('TEXCOORD_0', A(g.attributes.uv, 2, 'VEC2'));
    p.setIndices(this.doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.index ? g.index.array : Array.from({ length: n }, (_, i) => i))).setBuffer(this.buf));
    this.scene.addChild(this.doc.createNode(part).setMesh(this.doc.createMesh(part).addPrimitive(p)));
  }
  write(f) { return io.write(join(SRC, f), this.doc); }
}
const pick = (g, keep) => {   // the triangles whose centre passes keep(x, y, z)
  const P = g.attributes.position, I = g.index.array, out = []; for (let t = 0; t < I.length; t += 3) { const c = [0, 1, 2].map(k => (P.array[I[t] * 3 + k] + P.array[I[t + 1] * 3 + k] + P.array[I[t + 2] * 3 + k]) / 3); if (keep(...c)) out.push(I[t], I[t + 1], I[t + 2]); }
  const q = g.clone(); q.setIndex(out); return q;
};
// whole connected pieces (by position) inside a box: [outside, inside]
function pieces(g, inside) {
  const P = g.attributes.position.array, I = g.index.array, n = P.length / 3, at = new Map(), par = new Int32Array(n), f = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 5e3)},${Math.round(P[i * 3 + 1] * 5e3)},${Math.round(P[i * 3 + 2] * 5e3)}`; if (!at.has(k)) at.set(k, i); par[i] = at.get(k); }
  for (let t = 0; t < I.length; t += 3) { const a = f(I[t]); par[f(I[t + 1])] = a; par[f(I[t + 2])] = a; }
  const B = new Map(); for (const i of I) { const r = f(i); let b = B.get(r); if (!b) B.set(r, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[i * 3 + k]); b[k + 3] = Math.max(b[k + 3], P[i * 3 + k]); } }
  const a = [], b = []; for (let t = 0; t < I.length; t += 3) (inside(B.get(f(I[t]))) ? b : a).push(I[t], I[t + 1], I[t + 2]);
  const q = g.clone(), r = g.clone(); q.setIndex(a); r.setIndex(b); return [q, r];
}

// A pane in an opening: the ordered border loop split at its four corners, filled as a Coons patch. up: which way is outside
function pane(loop, side, nu = 8, nv = 6) {
  const a = side ? 2 : 0, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], lo = k => Math.min(...loop.map(p => p[k])), hi = k => Math.max(...loop.map(p => p[k])), F = p => [(p[a] - lo(a)) / (hi(a) - lo(a)), (p[1] - lo(1)) / (hi(1) - lo(1))];
  const at = c.map(([u, v]) => { let b = -9, k = 0; loop.forEach((p, i) => { const q = F(p), s = q[0] * u + q[1] * v; if (s > b) { b = s; k = i; } }); return k; }), n = loop.length;
  if ((at[1] - at[0] + n) % n > (at[2] - at[0] + n) % n) { loop = loop.slice().reverse(); for (let i = 0; i < 4; i++) at[i] = n - 1 - at[i]; }
  const edge = (i, j) => { const P = [loop[i]]; for (let k = i; k !== j;) P.push(loop[k = (k + 1) % n]); const L = [0]; for (let k = 1; k < P.length; k++) L.push(L[k - 1] + Math.hypot(...P[k].map((x, q) => x - P[k - 1][q]))); return t => { const l = t * L[L.length - 1]; let k = 1; while (k < L.length - 1 && L[k] < l) k++; const f = (l - L[k - 1]) / (L[k] - L[k - 1] || 1); return P[k].map((x, q) => P[k - 1][q] + (x - P[k - 1][q]) * f); }; };
  const B = edge(at[0], at[1]), R = edge(at[1], at[2]), T = edge(at[2], at[3]), L = edge(at[3], at[0]), V = [], U = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, b = B(u), t = T(1 - u), l = L(1 - v), r = R(v), c0 = B(0), c1 = B(1), c2 = T(0), c3 = T(1);
    for (let k = 0; k < 3; k++) V.push((1 - v) * b[k] + v * t[k] + (1 - u) * l[k] + u * r[k] - ((1 - u) * (1 - v) * c0[k] + u * (1 - v) * c1[k] + u * v * c2[k] + (1 - u) * v * c3[k])); U.push(u, v); if (i && j) { const q = j * (nu + 1) + i; I.push(q - nu - 2, q - nu - 1, q, q - nu - 2, q, q - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  const m = (nv >> 1) * (nu + 1) + (nu >> 1), N = g.attributes.normal, d = N.getX(m) * V[m * 3] + N.getY(m) * (V[m * 3 + 1] - .6) + N.getZ(m) * V[m * 3 + 2];
  if (d < 0) { I.reverse(); g.setIndex(I); g.computeVertexNormals(); } return g;
}
// the open borders of a mesh, as ordered loops of points
function loops(g) {
  const A = g.attributes.position.array, I = g.index.array, id = new Map(), P = [], w = []; for (let i = 0; i < A.length; i += 3) { const p = [A[i], A[i + 1], A[i + 2]], k = p.map(x => Math.round(x * 2000)).join(); if (!id.has(k)) { id.set(k, P.length); P.push(p); } w.push(id.get(k)); }
  const E = new Map(); for (let t = 0; t < I.length; t += 3) for (let j = 0; j < 3; j++) { const a = w[I[t + j]], b = w[I[t + (j + 1) % 3]], k = Math.min(a, b) + '_' + Math.max(a, b); if (a !== b) E.set(k, (E.get(k) || 0) + 1); }
  const N = new Map(), put = (a, b) => N.get(a)?.push(b) ?? N.set(a, [b]); for (const [k, c] of E) if (c === 1) { const [a, b] = k.split('_').map(Number); put(a, b); put(b, a); }
  const seen = new Set(), out = []; for (const s of N.keys()) { if (seen.has(s)) continue; const L = []; let a = s; while (a !== undefined) { seen.add(a); L.push(P[a]); a = N.get(a).find(b => !seen.has(b)); } out.push(L); }
  return out;
}

// ---- wheels: built round x with the outer face at +x, set at each hub (the right side turned round)
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-PI / 2);   // [radius, x]
function wheels(o, W) {
  const R = W.r, w = W.width / 2, rr = 0.2032 + 0.012, tyre = [[rr - .01, -w * .8], [rr + .012, -w * .93], [rr + .05, -w * 1.02], [R - .04, -w * .99], [R - .012, -w * .87], [R - .003, -w * .7]];
  for (const q of [-.42, -.14, .14, .42]) { const g = w * .055; tyre.push([R - .001, q * w - g], [R - .009, q * w - g * .8], [R - .009, q * w + g * .8], [R - .001, q * w + g]); }   // four rain grooves
  tyre.push([R - .003, w * .7], [R - .012, w * .87], [R - .04, w * .99], [rr + .05, w * 1.02], [rr + .012, w * .93], [rr - .01, w * .8]);
  const T = lathe(tyre, 56), face = w * .62;   // the disc's outer plane
  const parts = [lathe([[rr - .022, -w * .78], [rr - .022, w * .5], [rr - .012, w * .72], [rr, w * .78], [rr + .004, w * .9], [rr - .004, w * .92], [rr - .012, w * .8], [rr - .03, w * .55]], 48)];
  // the disc: cast spokes, or pressed steel with ten holes; x = the dish at that radius
  const grid = (nu, nv, f) => { const P = [], U = [], I = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { P.push(...f(i / nu, j / nv)); U.push(0, 0); if (i && j) { const q = i * (nv + 1) + j, a = q - nv - 2; I.push(a, a + 1, q, a, q, q - 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
  const mix = (a, b, t) => a + (b - a) * t, polar = (x, r, a) => [x, Math.cos(a) * r, Math.sin(a) * r], caps = [];
  if (W.steel) {
    const X = r => face - .022 + (r > .105 ? .012 * Math.sin((r - .105) / .085 * PI) : -.024 * Math.min(1, (.105 - r) / .025)), r1 = .118, r2 = .176, h = 2 * PI / 10;
    parts.push(lathe([[.02, X(.02)], [.075, X(.075)], [.085, X(.085)], [.095, X(.095)], [.105, X(.105)], [r1, X(r1)]].reverse(), 50), lathe([[r2, X(r2)], [.185, X(.185)], [.192, X(.19) - .008], [rr - .02, X(.19) - .02]].reverse(), 50));
    for (let k = 0; k < 10; k++) parts.push(grid(28, 5, (u, v) => {
      const t = u * 2 * PI, c = Math.cos(t), n = Math.sin(t), m = 1 / Math.max(Math.abs(c), Math.abs(n)), R0 = (r1 + r2) / 2 + c * m * (r2 - r1) / 2, A0 = n * m * h / 2, R1 = (r1 + r2) / 2 + c * .0165, A1 = n * .021 / .147, e = Math.min(1, v / .8);
      const r = mix(R0, R1, e), a = mix(A0, A1, e); return polar(X(r) - (v > .8 ? .007 : 0), r, a + k * h); }));
  } else {
    const X = r => face - .012 - .022 * Math.cos(Math.min(1, r / .185) * PI / 2), sec = [[-1, -.024], [-1, -.004], [-.86, .001], [0, .004], [.86, .001], [1, -.004], [1, -.024]];
    for (let k = 0; k < 5; k++) parts.push(grid(10, 6, (u, v) => { const r = mix(.035, rr - .02, u), q = sec[Math.round(v * 6)], w = mix(.040, .050, u * u) + .022 * Math.max(0, u - .82) / .18 + .012 * Math.max(0, .25 - u) / .25; return polar(X(r) + q[1], r, k / 5 * 2 * PI + Math.asin(Math.min(1, q[0] * w / 2 / r * 1.15))); }));
    parts.push(lathe([[.001, X(0) + .004], [.052, X(.05) + .003], [.062, X(.06) - .004], [.064, X(.06) - .024]].reverse(), 40), lathe([[rr - .034, X(.18) - .022], [rr - .030, X(.18) + .001], [rr - .014, X(.18) + .004]].reverse(), 48));
    caps.push(lathe([[.001, X(0) + .012], [.022, X(0) + .011], [.029, X(0) + .006], [.030, X(0)]].reverse(), 28));
    for (let k = 0; k < 5; k++) { const a = (k + .5) / 5 * 2 * PI; caps.push(new THREE.CylinderGeometry(.009, .010, .014, 6).rotateZ(-PI / 2).translate(X(.05) + .006, Math.cos(a) * .0445, Math.sin(a) * .0445)); }
  }
  const disc = lathe([[.05, .012], [.075, .012], [.076, .004], [W.disc, .004], [W.disc, -.022], [.076, -.022], [.05, -.022]], 40).translate(W.offset, 0, 0);
  const cal = new THREE.BoxGeometry(.10, .062, .15).translate(W.offset - .045, 0, W.disc - .035).rotateX(-.5), arm = new THREE.CylinderGeometry(.03, .045, .12, 12).rotateZ(PI / 2).translate(-.07, 0, 0);
  W.at.forEach(([x, z], i) => {
    const s = Math.sign(x), put = g => { g = g.clone(); if (s < 0) g.rotateY(PI); return g.translate(x, R, z); };
    o.add('tyre', put(T), o.mat('tyre', { color: [.02, .02, .021], rough: .88, double: false }));
    for (const g of parts) o.add('rim', put(g), o.mat('rim', W.steel ? { color: [.018, .018, .02], rough: .42 } : { color: [.55, .56, .58], rough: .3, metal: .85 }));
    for (const g of caps) o.add('rim', put(g), o.mat('rim'));
    // the arch's liner: from outside no daylight over the tyre
    { const L = new THREE.CylinderGeometry(R + .062, R + .062, .30, 26, 1, true, 0, PI).rotateZ(PI / 2).translate(s * (Math.abs(x) - .06), R + .01, z), back = new THREE.CircleGeometry(R + .062, 26, 0, PI).rotateY(PI / 2).translate(s * (Math.abs(x) - .21), R + .01, z); for (const g of [L, back]) o.add('body', g, o.mat('liner', { color: [.012, .012, .012], rough: .95 })); }
    o.add('disc', put(disc), o.mat('disc', { color: [.42, .41, .40], rough: .38, metal: .9 }));
    for (const g of [cal, arm]) o.add('hub', (i > 1 ? put(g.clone().rotateX(PI * .8)) : put(g)), o.mat('hub', { color: [.09, .09, .09], rough: .7, metal: .4 }));
  });
}
// ---- a four-spoke airbag wheel, facing the driver (local -z), then tilted and set on its column
function steering(o, at, tilt, R) {
  const L = o.mat('sw_leather', { color: [.028, .027, .026], rough: .55 }), V = o.mat('sw_pad', { color: [.036, .035, .034], rough: .68 }), put = g => g.rotateX(tilt).translate(...at);
  const rim = new THREE.TorusGeometry(R, .0145, 14, 72), P = rim.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) * 1.12); rim.computeVertexNormals(); o.add('sw', put(rim), L);
  const box = (w, h, d, r) => { const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.absarc(a, b, r, 0, PI / 2).absarc(-a, b, r, PI / 2, PI).absarc(-a, -b, r, PI, PI * 1.5).absarc(a, -b, r, PI * 1.5, PI * 2); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .008, bevelThickness: .010, bevelSegments: 4, curveSegments: 8 }); };
  const pad = box(.150, .118, .020, .034), Q = pad.attributes.position; for (let i = 0; i < Q.count; i++) { const y = Q.getY(i); Q.setX(i, Q.getX(i) * (1 + .9 * (y - .0) * 1)); } pad.computeVertexNormals(); o.add('sw', put(pad.translate(0, -.004, -.012)), V);
  for (const [a, w] of [[.17, .034], [PI - .17, .034], [-.95, .026], [PI + .95, .026]]) { const s = box(R - .055, w, .008, w * .4).translate(R / 2 + .02, 0, .004).rotateZ(a); o.add('sw', put(s), V); }
  o.add('sw', put(new THREE.CylinderGeometry(.038, .05, .10, 20).rotateX(PI / 2).translate(0, -.004, .065)), V);
}

// ---- Saloon '97
{
  const o = new Out(), D = JSON.parse(readFileSync(join(SRC, 'saloon-player.json'))), B = Uint8Array.from(Buffer.from(D.bin, 'base64')).buffer, K = .9694;   // the real car: wheelbase 2.850 m
  const tex = k => { const [, mime, b] = /^data:(.*?);base64,(.*)$/s.exec(D.textures[k].uri); return o.image('sal' + k, Buffer.from(b, 'base64'), mime); };
  const solid = (n, c) => o.png(n, 4, 4, Array.from({ length: 16 }, () => [...c, 255]).flat());
  // colour and finish by what the part is made of (the packed file had the cabin's colour at zero and mirror-smooth plastics)
  const LOOK = { chrome: { color: [.75, .76, .78], rough: .12, metal: 1 }, Material_27: { color: [.016, .016, .017], rough: .62 }, matte_colors: { rough: .58 }, material: { rough: .6 }, plastic: { rough: .6 }, Material_26: { rough: .55 }, Material_68: { color: [.62, .62, .62], rough: .6 },
    int_texture__spec: { rough: .28 }, metal: { rough: .35, metal: .6 }, gauge_needle: { color: [1, 1, 1], rough: .5 }, silver__spec: { rough: .3 }, Material_38: { color: [.7, .72, .74], rough: .04, metal: 1 }, Material_39: { color: [.7, .72, .74], rough: .04, metal: 1 }, jzs161_matte__spec_1: { rough: .6 } };
  const CABIN = /^(INT_|plastic|gauge_needle|Material_26|metal|Material_68|Material_49|celsior|sticker|int_texture|Matte|Material_39)/;
  for (const m of D.meshes) {
    const U = new Uint16Array(B.slice(m.pos[0], m.pos[0] + m.n * 6)), N = new Int8Array(B.slice(m.nor[0], m.nor[0] + m.n * 3)), T = new Uint16Array(B.slice(m.uv[0], m.uv[0] + m.n * 4)), I = new (m.i32 ? Uint32Array : Uint16Array)(B.slice(m.idx[0], m.idx[0] + m.idx[1]));
    const p = new Float32Array(m.n * 3), n = new Float32Array(m.n * 3), u = new Float32Array(m.n * 2), sg = [-K, K, -K];
    for (let i = 0; i < p.length; i++) { const k = i % 3; p[i] = (m.pmin[k] + (m.pmax[k] - m.pmin[k]) * U[i] / 65535) * sg[k]; n[i] = N[i] / 127 * Math.sign(sg[k]); }
    for (let i = 0; i < u.length; i++) u[i] = m.umin[i % 2] + (m.umax[i % 2] - m.umin[i % 2]) * T[i] / 65535;
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(Array.from(I));
    if (/^Material_3[89]$/.test(m.mat)) continue;   // the mirrors' glasses: src/car/mirrorbody.js
    if (m.mat === 'supra_plate' || m.mat === 'sticker_01') continue;
    if (/textured_reflector|Material_106/.test(m.mat)) {
      const w = await solid('white', [255, 250, 238]), r = await solid('red', [255, 14, 8]);
      if (m.mat === 'Material_106') { o.add('body', g, o.mat('lamp_tail', { color: [.42, .012, .01], rough: .08, glow: r })); continue; }   // the glass over the lenses
      o.add('body', pick(g, (x, y, z) => z > 0), o.mat('lamp_head', { map: tex(m.tex), rough: .12, metal: .3, glow: w }));
      o.add('body', pick(g, (x, y, z) => z <= 0), o.mat('lamp_tail', { color: [.42, .012, .01], rough: .08, glow: r })); continue;
    }
    if (m.mat === 'Material_27') {   // the panes, in the rubbers' inner borders (the packed car had none)
      const L = loops(g).map(l => ({ l, lo: [0, 1, 2].map(k => Math.min(...l.map(p => p[k]))), hi: [0, 1, 2].map(k => Math.max(...l.map(p => p[k]))) })), W = o.mat('window', { color: [0, 0, 0, .3], rough: .03, blend: true });
      const want = [[-.72, .96, .32, .72, 1.42, 1.02, 0], [-.73, 1.04, -1.85, .72, 1.42, -1.08, 0], [.6, .94, -.3, .82, 1.38, .67, 1], [-.82, .94, -.3, -.6, 1.38, .67, 1], [.6, .96, -1.08, .82, 1.38, -.17, 1], [-.82, .96, -1.08, -.6, 1.38, -.17, 1], [-.47, 1.39, -.32, .46, 1.46, .25, 2]];
      for (const w of want) { let b = null, e = 9; for (const q of L) { const d = q.lo.concat(q.hi).reduce((a, x, k) => a + Math.abs(x - w[k]), 0); if (d < e) { e = d; b = q; } } if (e > .45) { console.log('no border for', w, e); continue; } o.add('glass', w[6] === 2 ? new THREE.PlaneGeometry(b.hi[0] - b.lo[0], b.hi[2] - b.lo[2]).rotateX(-PI / 2).translate(0, b.hi[1] - .006, (b.hi[2] + b.lo[2]) / 2) : pane(b.l, w[6]), W); }
    }
    if (m.mat === 'chrome') g = pieces(g, b => b[0] > -.09 && b[3] < .09 && b[1] > .55 && b[4] < 1 && b[4] - b[1] < .15 && (b[2] > 2.2 || b[5] < -2.2) || b[5] < -2.2 && b[1] > .72 && b[4] - b[1] < .1 && b[3] - b[0] < .12 || b[5] < -2.2 && b[1] > .88 && b[4] < .95 && b[3] - b[0] < .25)[0];   // the maker's badges
    const lk = LOOK[m.mat] || {}, c = lk.color || (m.tex != null ? [1, 1, 1] : m.color.slice(0, 3));
    if (m.paintKind) { o.add('paint', g, o.mat('paint', { color: [1, 1, 1], rough: .3 })); continue; }
    if (m.mat === 'gauge_needle') {   // two needles, each turning on its own spindle (CARS[id].gauges in src/car/carModel.js)
      for (const [n, lo] of [['needle_rpm', .4], ['needle_spd', .2]]) o.add(n, pick(g, x => x > lo && x < lo + .15), o.mat('needle', { color: [.9, .9, .88], rough: .5 })); continue;
    }
    o.add(CABIN.test(m.mat) ? 'interior' : 'body', g, o.mat('s_' + m.mat, { ...lk, color: c, rough: lk.rough ?? Math.max(.35, m.rough), map: m.tex != null ? tex(m.tex) : null, blend: !!m.blend }));
  }
  wheels(o, { r: .338, width: .225, disc: .148, offset: .02, at: [[.785, 1.58 * K], [-.785, 1.58 * K], [.785, -1.36 * K], [-.785, -1.36 * K]] });
  steering(o, [.396 * K, .911 * K, .473 * K], .42, .19);
  await o.write('saloon97.glb'); console.log('saloon97');
}
// ---- Highway patrol '04
{
  const o = new Out(), src = await io.read(join(SRC, 'police.glb')), red = await o.png('red', 4, 4, Array(16).fill([255, 14, 8, 255]).flat()), blue = await o.png('blue', 4, 4, Array(16).fill([12, 40, 255, 255]).flat()), white = await o.png('white', 4, 4, Array(16).fill([255, 250, 238, 255]).flat());
  const grey = [.075, .075, .078], LOOK = { Chrome: { color: [.72, .73, .75], rough: .12, metal: 1 }, Dessous: { color: [.02, .02, .02], rough: .9 }, Metal_noir: { color: [.02, .02, .02], rough: .6 }, Plastique_noir: { color: [.03, .03, .031], rough: .62 }, Miroir: { color: [.7, .72, .74], rough: .04, metal: 1 }, Logo_Chevy: { color: [.5, .4, .1], rough: .3, metal: .8 },
    Feux_chrome: { color: [.6, .6, .62], rough: .15, metal: 1 }, Giro_chrome: { color: [.5, .5, .52], rough: .18, metal: 1 }, Feux_blanc: { rough: .15 }, Phare_orange: { color: [.7, .22, .03], rough: .12 }, Flash_light: { rough: .15 },
    Interieur: { color: grey, rough: .7 }, Interieur_sol: { color: [.035, .035, .037], rough: .95 }, Siege: { color: [.06, .062, .068], rough: .85 }, Interieur_av: { color: [.22, .22, .225], rough: .62 }, Interieur_porte: { color: [.22, .22, .225], rough: .7 }, Speed: { rough: .5 } };
  for (const n of src.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() || []) {
    const M = p.getMaterial(), k = M.getName(), a = s => { const q = p.getAttribute(s); if (!q) return null; const e = q.getElementSize(), f = new Float32Array(q.getCount() * e), v = []; for (let i = 0; i < q.getCount(); i++) { q.getElement(i, v); if (e === 3) { v[0] *= -1; v[2] *= -1; } f.set(v.slice(0, e), i * e); } return new THREE.BufferAttribute(f, e); };
    let g = new THREE.BufferGeometry(); g.setAttribute('position', a('POSITION')); g.setAttribute('normal', a('NORMAL')); const uv = a('TEXCOORD_0'); if (uv) g.setAttribute('uv', uv); g.setIndex(Array.from(p.getIndices().getArray()));
    if (k === 'Speed') {   // the needles painted on the dials go (the fuel and temperature ones stay), two that turn take their places
      const t = M.getBaseColorTexture(), { data: d, info: { width: w, height: h, channels: c } } = await sharp(Buffer.from(t.getImage())).raw().toBuffer({ resolveWithObject: true }), px = Buffer.alloc(w * h * 4, 255), was = Buffer.from(d);
      const red = (x, y) => { const i = (y * w + x) * c; return d[i] > 50 && d[i] > 1.35 * Math.max(d[i + 1], d[i + 2]); };
      for (const [x0, y0, x1, y1] of [[97, 50, 133, 76], [180, 54, 209, 67]]) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        let hit = false; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) hit ||= red(x + i, y + j); if (!hit) continue;
        const v = [0, 0, 0]; let n = 0; for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) { const q = ((y + j) * w + x + i) * c, m = Math.max(d[q], d[q + 1], d[q + 2]); if (m < 48 && !red(x + i, y + j)) { n++; for (let e = 0; e < 3; e++) v[e] += d[q + e]; } }
        for (let e = 0; e < 3; e++) was[(y * w + x) * c + e] = n ? v[e] / n : 22;
      }
      for (let i = 0; i < w * h; i++) for (let e = 0; e < 3; e++) px[i * 4 + e] = was[i * c + e];
      o.add('interior', g, o.mat('p_Speed', { rough: .5, map: await o.png('dials', w, h, px) }));
      // [spindle, the way it points at 0 (x, y), length]; the dials face up by 8.4 degrees
      for (const [n, at, dir, len] of [['needle_spd', [.3832, 1.04, .6685], [.0453, -.0195], .037], ['needle_rpm', [.2882, 1.0273, .6659], [.0295, -.0063], .027]]) {
        const a = Math.atan2(dir[1], dir[0]), put = q => q.rotateZ(a).rotateX(-.147).translate(at[0], at[1] + .0005, at[2] - .0035), s = new THREE.Shape([[-.008, -.0011], [len, -.0005], [len, .0005], [-.008, .0011]].map(p => new THREE.Vector2(...p)));
        o.add(n, put(new THREE.ExtrudeGeometry(s, { depth: .0006, bevelEnabled: false })), o.mat('needle', { color: [.8, .05, .02], rough: .5 }));
        o.add(n, put(new THREE.CylinderGeometry(.0052, .0056, .002, 20).rotateX(PI / 2)), o.mat('needle_cap', { color: [.02, .02, .02], rough: .6 }));
      }
      continue;
    }
    const t = M.getBaseColorTexture(), map = t ? o.image(t.getName() || 'p' + k, t.getImage(), t.getMimeType()) : null;
    if (/^Body_/.test(k)) { o.add('paint', g, o.mat('paint_' + k, { map, rough: .3 })); continue; }
    if (/^(Vitre|Phare_vitre|Projo_vitre)$/.test(k)) { o.add('glass', g, o.mat(k === 'Vitre' ? 'window' : 'cover', { color: [0, 0, 0, .3], rough: .03, blend: true })); continue; }
    if (/^(Feux_rouge_1|Feux_stop)$/.test(k)) { o.add('body', g, o.mat('lamp_tail' + (map ? '' : 0), { map, color: [.8, .8, .8], rough: .08, glow: red })); continue; }
    if (k === 'Logo_Chevy' || k === 'Miroir') continue;   // (glasses: src/car/mirrorbody.js)
    if (/^(Chrome|Metal_noir|Plastique_noir|Dessous)$/.test(k)) {   // hub caps and nuts left on the body: they belong to the wheels
      const [rest, cap] = pieces(g, b => Math.min(Math.abs(b[0]), Math.abs(b[3])) > .6 && b[1] > .349 - .15 && b[4] < .349 + .15 && [1.4413, -1.4153].some(z => b[2] > z - .15 && b[5] < z + .15)); console.log(k, 'hub tris', cap.index.count / 3); if (cap.index.count) o.add('rim', cap, o.mat('p_' + k, { rough: .6, ...LOOK[k] })); g = rest;
    }
    if (k === 'Feux_glass') continue;   // dark covers in front of the lenses
    if (k === 'Phare') { o.add('body', g, o.mat('lamp_head', { map, rough: .15, metal: .3, glow: white })); continue; }
    if (/^Giro_(bleu|red)_text$/.test(k)) { const b = /bleu/.test(k); o.add('body', g, o.mat(b ? 'bar_blue' : 'bar_red', { map, color: [.8, .8, .8], rough: .1, glow: b ? blue : red })); continue; }
    const lk = LOOK[k] || {}, mt = o.mat('p_' + k, { rough: .6, ...lk, color: lk.color || M.getBaseColorFactor().slice(0, 3), map });
    const cabin = /^(Interieur|Siege|Speed|Plastique_orange)/.test(k);
    if (k === 'Interieur' || k === 'Plastique_noir') {   // its steering wheel (whole pieces of the cabin mesh) turns
      const [rest, sw] = pieces(g, b => b[0] > .165 && b[1] > .785 && b[2] > .385 && b[3] < .545 && b[4] < 1.14 && b[5] < .705); console.log(k, 'wheel tris', sw.index.count / 3); if (sw.index.count) o.add('sw', sw, o.mat('sw_pad', { color: [.036, .035, .034], rough: .62 })); g = rest;
    }
    o.add(cabin ? 'interior' : 'body', g, mt);
  }
  wheels(o, { steel: true, r: .338, width: .225, disc: .15, offset: .015, at: [[.79, 1.4413], [-.79, 1.4413], [.79, -1.4153], [-.79, -1.4153]] });
  await o.write('patrol04.glb'); console.log('patrol04');
}
