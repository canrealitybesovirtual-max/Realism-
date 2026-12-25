// Traffic cars for the interstate: packs the chosen models into one file that draws one call per type.
//   node tools/pack_traffic.mjs <folder with traffic-pack.glb/.json, veh58.json> <folder with node_modules/meshoptimizer> ; then tools/pack_traffic_tex.py
// Out: assets/traffic/cars.bin (gzip) + cars.json. Axes: x ahead, y up, z right, metres, origin on the ground under the middle.
// A vertex: position i16/5000, normal i8, uv u16 in the shared picture, colour u8 x4 (a: how much of it is the car's paint),
// part u8 (0 body, 1 glass, 2 head lamp, 3 tail lamp, 4 tyre, 5 rim, 6 indicator), wheel u8 (0 none, 1 front axle, 2 rear)
import fs from 'fs'; import zlib from 'zlib'; import { pathToFileURL } from 'url'; import path from 'path';
const [src, mods] = process.argv.slice(2), load = f => import(pathToFileURL(path.join(mods, 'node_modules/meshoptimizer', f))), { MeshoptDecoder } = await load('index.js'), { MeshoptSimplifier } = await load('index.js');
await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const AW = 2560, AH = 2048, rect = { minivan: [0, 0, 1024, 1024], pickup: [1024, 0, 1024, 1024], sedan: [0, 1024, 1024, 1024], suv: [1024, 1024, 1024, 1024], optics: [2048, 0, 512, 512], veh: [2048, 512, 448, 512], white: [2048, 1024, 512, 512] };
const uvIn = (r, u, v) => { const [x, y, w, h] = rect[r]; const f = q => Math.min(0.9995, Math.max(0.0005, q)); return [(x + f(u) * w) / AW, (y + f(v) * h) / AH]; }, W0 = uvIn('white', 0.5, 0.5);
const mesh = () => ({ p: [], n: [], u: [], c: [], k: [], w: [], i: [] });
const vert = (m, p, n, u, c, k, w) => { m.p.push(...p); m.n.push(...n); m.u.push(...u); m.c.push(...c); m.k.push(k); m.w.push(w); return m.k.length - 1; };
// a wheel: tyre and rim as lathes round z, outer face away from the car
function wheel(m, x, r, z, wd, ax, seg) {
  const sg = Math.sign(z), T = [[0.64, 0.5], [0.72, 0.53], [0.93, 0.5], [1, 0.36], [1, -0.4], [0.9, -0.5], [0.6, -0.5]], R = [[0.02, 0.34], [0.2, 0.34], [0.24, 0.26], [0.58, 0.24], [0.62, 0.42], [0.65, 0.5]];
  for (const [P, k, c] of [[T, 4, [17, 17, 18, 0]], [R, 5, [176, 180, 184, 0]]]) for (let j = 0; j < P.length - 1; j++) { const [a, b] = [P[j], P[j + 1]], dr = b[0] - a[0], dz = (b[1] - a[1]) * wd / r, l = Math.hypot(dr, dz) || 1, nr = -dz / l, nz = dr / l, s = k === 4 ? 1 : 1, ids = [];
    for (let q = 0; q <= seg; q++) { const t = q / seg * 2 * Math.PI, C = Math.cos(t), D = Math.sin(t); for (const e of [a, b]) ids.push(vert(m, [x + C * e[0] * r, r + D * e[0] * r, z + sg * e[1] * wd], [C * nr * s, D * nr * s, sg * nz * s], W0, c, k, ax)); }
    for (let q = 0; q < seg; q++) { const o = ids[q * 2], f = [[o, o + 1, o + 2], [o + 1, o + 3, o + 2]]; for (const t of f) { const v = t.map(i => m.p.slice(i * 3, i * 3 + 3)), e1 = v[1].map((a, i) => a - v[0][i]), e2 = v[2].map((a, i) => a - v[0][i]), cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], N = m.n.slice(t[0] * 3, t[0] * 3 + 3); if (cr[0] * N[0] + cr[1] * N[1] + cr[2] * N[2] < 0) t.reverse(); m.i.push(...t); } } }
}
function plate(m, x, y, sg) { const c = [205, 208, 206, 0], n = [sg, 0, 0], q = [[y - 0.076, -0.152], [y - 0.076, 0.152], [y + 0.076, 0.152], [y + 0.076, -0.152]].map(([Y, Z]) => vert(m, [x, Y, Z], n, W0, c, 0, 0)); m.i.push(...(sg < 0 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]])); }
// fewer triangles, borders kept together by position
function simple(m, want, err = 0.05) {
  const n = m.k.length; if (m.i.length / 3 <= want) return m; const P = new Float32Array(m.p), A = new Float32Array(n * 7); for (let i = 0; i < n; i++) { A.set(m.n.slice(i * 3, i * 3 + 3), i * 7); A[i * 7 + 3] = m.k[i] * 0.5; for (let j = 0; j < 3; j++) A[i * 7 + 4 + j] = m.c[i * 4 + j] / 255; }
  let [I] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(m.i), P, 3, A, 7, [0.35, 0.35, 0.35, 0.8, 0.3, 0.3, 0.3], null, want * 3, err, ['Permissive']);
  if (I.length / 3 > want * 1.35) [I] = MeshoptSimplifier.simplifySloppy(new Uint32Array(m.i), P, 3, null, want * 3, 1);
  const o = mesh(), map = new Map(); for (const i of I) { let j = map.get(i); if (j === undefined) { j = vert(o, m.p.slice(i * 3, i * 3 + 3), m.n.slice(i * 3, i * 3 + 3), m.u.slice(i * 2, i * 2 + 2), m.c.slice(i * 4, i * 4 + 4), m.k[i], m.w[i]); map.set(i, j); } o.i.push(j); } return o;
}
// ---- the passenger car pack (glTF, meshopt)
const G = fs.readFileSync(path.join(src, 'traffic-pack.glb')), jl = G.readUInt32LE(12), J = JSON.parse(G.subarray(20, 20 + jl)), BIN = G.subarray(28 + jl), META = JSON.parse(fs.readFileSync(path.join(src, 'traffic-pack.json'))).cars, views = new Map();
const view = i => { if (views.has(i)) return views.get(i); const v = J.bufferViews[i], e = v.extensions?.EXT_meshopt_compression; let o; if (e) { o = new Uint8Array(e.count * e.byteStride); MeshoptDecoder.decodeGltfBuffer(o, e.count, e.byteStride, BIN.subarray(e.byteOffset || 0, (e.byteOffset || 0) + e.byteLength), e.mode, e.filter); } else o = BIN.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); views.set(i, o); return o; };
const TYP = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const acc = i => { const a = J.accessors[i], b = view(a.bufferView), d = new DataView(b.buffer, b.byteOffset, b.byteLength), [f, z, mx] = TYP[a.componentType], n = NC[a.type], bv = J.bufferViews[a.bufferView], st = bv.extensions?.EXT_meshopt_compression?.byteStride || bv.byteStride || z * n, o = []; for (let q = 0; q < a.count; q++) for (let c = 0; c < n; c++) { const v = d[f]((a.byteOffset || 0) + q * st + c * z, true); o.push(a.normalized ? Math.max(-1, v / mx) : v); } return o; };
function pack(id) {
  const m = mesh(), M = META[id], W = M.wheels, top = J.nodes.find(n => n.name === id), nd = J.nodes[top.children[0]], s = nd.scale[0], t = nd.translation;
  for (const P of J.meshes[nd.mesh].primitives) { const mat = J.materials[P.material], kind = /glass/.test(mat.name) ? 1 : /head/.test(mat.name) ? 2 : /tail/.test(mat.name) ? 3 : /ind/.test(mat.name) ? 6 : 0, p = acc(P.attributes.POSITION), n = acc(P.attributes.NORMAL), tx = mat.pbrMetallicRoughness.baseColorTexture, X = tx?.extensions?.KHR_texture_transform, u = P.attributes.TEXCOORD_0 !== undefined && tx ? acc(P.attributes.TEXCOORD_0) : null, b = m.k.length;
    for (let i = 0; i < p.length / 3; i++) { const q = [0, 1, 2].map(j => p[i * 3 + j] * s + t[j]), l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1; let uv = W0; if (u) { let a = u[i * 2], c = u[i * 2 + 1]; if (X) { a = a * (X.scale?.[0] ?? 1) + (X.offset?.[0] ?? 0); c = c * (X.scale?.[1] ?? 1) + (X.offset?.[1] ?? 0); } uv = uvIn(kind === 0 ? id : 'optics', a, c); }
      vert(m, [-q[2], q[1], q[0]], [-n[i * 3 + 2] / l, n[i * 3 + 1] / l, n[i * 3] / l], uv, kind === 1 ? [10, 11, 12, 0] : [255, 255, 255, kind ? 0 : 255], kind, 0); }
    for (const i of acc(P.indices)) m.i.push(b + i); }
  const wh = seg => { const o = mesh(); for (const [z, r, a] of [[W.zf, W.rf, 1], [W.zr, W.rr, 2]]) for (const sg of [-1, 1]) wheel(o, -z, r, sg * W.x, W.w, a, seg); return o; };
  return { body: m, wheels: wh, len: M.len, wid: M.hw * 2, hgt: M.hgt, ax: [-W.zf, -W.zr], r: W.rf };
}
// ---- the two from the Yokohama map (its own packing)
const V = JSON.parse(fs.readFileSync(path.join(src, 'veh58.json')));
function yoko(id, L, ax, r, back) {
  const d = V[id], [z, nv, nt] = d.lod[L], raw = zlib.inflateRawSync(Buffer.from(z, 'base64')), b = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length); let o = 0; const take = (A, k) => { const a = new A(b.slice(o, o + k * A.BYTES_PER_ELEMENT)); o += k * A.BYTES_PER_ELEMENT; return a; };
  const p = take(Int16Array, nv * 3), q = take(Int8Array, nv * 3), uv = take(Uint16Array, nv * 2), c = take(Uint8Array, nv), ao = take(Uint8Array, nv), I = take(Uint16Array, nt * 3), m = mesh(), near = new Set();
  for (let i = 0; i < nv; i++) { const [t, col, glow] = d.cls[c[i]], P = [0, 1, 2].map(j => p[nv * j + i] / 5000), N = [0, 1, 2].map(j => q[nv * j + i]), l = Math.hypot(...N) || 1, U = uv[i] / 65535, Q = uv[nv + i] / 65535, isPlate = t === 29 && Math.abs(P[2]) < 0.18 && Math.abs(P[0]) > d.size[0] / 2 - 0.35 && c[i] === d.cls.length - 1;
    const wx = ax.findIndex(a => Math.hypot(P[0] - a, P[1] - r) < r + 0.012), wheelOn = wx >= 0 && Math.abs(P[2]) > d.size[2] / 2 - (id === 'truck' ? 0.62 : 0.5) && (id === 'truck' ? c[i] === 7 || c[i] === 8 : [3, 4, 5, 14].includes(c[i]));
    const lamp = glow >= 0.5 ? (P[0] < back ? 3 : 2) : t === 14 ? 1 : 0, k = wheelOn ? (c[i] === 4 || c[i] === 7 ? 5 : 4) : lamp, a = 0.55 + 0.45 * ao[i] / 255, paint = t === 13;
    if (t === 29 && !isPlate) near.add([U, Q].map(v => Math.floor(v * 16)).join());
    vert(m, P, N.map(v => v / l), t === 29 && !isPlate ? uvIn('veh', (U - 0.3125) / 0.4375, Q / 0.5) : W0, isPlate ? [205, 208, 206, 0] : [...(t === 14 ? [10, 11, 12] : paint ? [255, 255, 255] : col).map(v => Math.round(v * (t === 14 ? 1 : a))), paint ? 255 : 0], k, wheelOn ? wx + 1 : 0); }
  for (let i = 0; i < nt; i++) m.i.push(I[i], I[nt + i], I[nt * 2 + i]);
  for (let i = 0; i < m.i.length; i += 3) { const w = [0, 1, 2].map(j => m.w[m.i[i + j]]); if (w.some(v => !v) && w.some(v => v)) for (let j = 0; j < 3; j++) { const v = m.i[i + j]; if (m.w[v]) m.i[i + j] = vert(m, m.p.slice(v * 3, v * 3 + 3), m.n.slice(v * 3, v * 3 + 3), m.u.slice(v * 2, v * 2 + 2), m.c.slice(v * 4, v * 4 + 4), 0, 0); } }
  if (id === 'swift') for (const s of [-1, 1]) {   // (it came without its black window pillars: a dark sheet just behind the side windows)
    const Q = [[.8, .965, .64], [.3, 1.372, .515], [.44, .985, .7], [.14, 1.378, .56], [-1, 1, .68], [-1.03, 1.36, .55], [-1.6, 1.045, .56], [-1.38, 1.315, .5]].map(([x, y, w], j) => { const n = [j > 5 ? -30 : j < 2 ? 40 : 0, 45, 110 * s], l = Math.hypot(...n); return vert(m, [x, y, w * s], n.map(v => v / l), W0, [12, 12, 13, 0], 0, 0); });
    for (const a of [0, 2, 4]) m.i.push(...(s > 0 ? [Q[a], Q[a + 1], Q[a + 3], Q[a], Q[a + 3], Q[a + 2]] : [Q[a], Q[a + 3], Q[a + 1], Q[a], Q[a + 2], Q[a + 3]])); }
  console.log(id, 'picture cells used', near.size, [...near].reduce((b, s) => { const [x, y] = s.split(',').map(Number); return [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; }, [99, 99, -1, -1]), 'of 16');
  // its own wheels close by; further off plain ones of the same size in their place
  const own = seg => { if (seg === 18 && id === 'truck') return split(m, 1); const o = mesh(); for (const a of [1, 2]) for (const s of [-1, 1]) { let lo = 9, hi = 0; for (let i = 0; i < m.k.length; i++) if (m.w[i] === a && m.p[i * 3 + 2] * s > 0) { const z = Math.abs(m.p[i * 3 + 2]); lo = Math.min(lo, z); hi = Math.max(hi, z); } wheel(o, ax[a - 1], r, s * (lo + hi) / 2, hi - lo, a, seg); } return o; };
  return { body: m, wheels: own, len: d.size[0], wid: d.size[2] - (id === 'truck' ? 0.25 : 0.12), hgt: d.size[1], ax, r };
}
// the triangles of the car's own wheels, or the rest
const split = (m, on) => { const o = mesh(), map = new Map(); for (let t = 0; t < m.i.length; t += 3) { if ((m.w[m.i[t]] > 0) !== !!on) continue; for (let q = 0; q < 3; q++) { const i = m.i[t + q]; let j = map.get(i); if (j === undefined) { j = vert(o, m.p.slice(i * 3, i * 3 + 3), m.n.slice(i * 3, i * 3 + 3), m.u.slice(i * 2, i * 2 + 2), m.c.slice(i * 4, i * 4 + 4), m.k[i], m.w[i]); map.set(i, j); } o.i.push(j); } } return o; };
const join = (a, b) => { const o = mesh(), n = a.k.length; for (const f of ['p', 'n', 'u', 'c', 'k', 'w']) o[f] = a[f].concat(b[f]); o.i = a.i.concat(b.i.map(i => i + n)); return o; };
const cars = { suv: pack('suv'), pickup: pack('pickup'), minivan: pack('minivan'), sedan: pack('sedan'), swift: yoko('swift', 0, [1.065, -1.325], 0.305, 0), truck: yoko('truck', 0, [1.815, -1.345], 0.32, 0) }, out = [], meta = {}; let off = 0;
const put = A => { const b = Buffer.from(A.buffer, A.byteOffset, A.byteLength), pad = (4 - b.length % 4) % 4, o = off; out.push(b, Buffer.alloc(pad)); off += b.length + pad; return o; };
for (const [id, C] of Object.entries(cars)) {
  meta[id] = { len: +C.len.toFixed(3), wid: +C.wid.toFixed(3), hgt: +C.hgt.toFixed(3), ax: C.ax.map(v => +v.toFixed(3)), r: C.r, lod: [] };
  for (const [want, seg] of [[id === 'truck' || id === 'swift' ? 5200 : 6000, 18], [1500, 10], [420, 6]]) {
    const m = join(simple(split(C.body, 0), want, seg === 18 ? 0.004 : 0.06), C.wheels(seg)), n = m.k.length; if (n > 65535) throw Error('too many vertices');
    meta[id].lod.push({ n, t: m.i.length / 3, p: put(Int16Array.from(m.p, v => Math.round(v * 5000))), nr: put(Int8Array.from(m.n, v => Math.round(v * 127))), u: put(Uint16Array.from(m.u, v => Math.round(v * 65535))), c: put(Uint8Array.from(m.c)), k: put(Uint8Array.from(m.k)), w: put(Uint8Array.from(m.w)), i: put(Uint16Array.from(m.i)) }); }
  console.log(id, meta[id].lod.map(l => l.n + 'v ' + l.t + 't').join(', '));
}
const dir = new URL('../assets/traffic/', import.meta.url); fs.mkdirSync(dir, { recursive: true }); const z = zlib.gzipSync(Buffer.concat(out), { level: 9 }); fs.writeFileSync(new URL('cars.bin', dir), z); fs.writeFileSync(new URL('cars.json', dir), JSON.stringify(meta)); fs.writeFileSync(path.join(src, 'atlas.json'), JSON.stringify({ AW, AH, rect })); console.log('cars.bin', z.length >> 10, 'KB');
