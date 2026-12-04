// Trees from real geometry (Poly Haven fir_tree_01 / pine_tree_01 / saplings, CC0).
// The source trees carry millions of real needle triangles. We keep the real structure and bake
// the real needles into textures:
//   prep : per tree, cluster the twig (needle) triangles into branch sprays (k-means, whorls kept
//          apart by a stretched y metric). Each spray becomes two crossed cards placed exactly where
//          the real spray is (PCA frame, measured extents). Per species, 32 sprays are picked as
//          prototypes; tools/bake/vegbake.html renders them from the real geometry into a card
//          atlas (albedo+alpha, tangent-space normal). Wood (trunk, branches, dead branches) is
//          simplified with meshoptimizer for LOD0 / LOD1. Crown occlusion per vertex (depth in the
//          crown, height in the crown) and a crown normal go into the card attributes.
//          Writes assets-src/veg/bake/* (full twig geometry for the bake page) and the runtime
//          geometry assets/veg/trees.{json,bin}.
//   pack : after the bake page has written assets-src/veg/bake/out/*.png, downsample (2x
//          supersampled, premultiplied), dilate colour into transparent texels, write WebP
//          atlases assets/veg/tex/{hi,lo}/*.webp (cards + octahedral impostors).
// node --max-old-space-size=8000 tools/build_trees.mjs prep|pack
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src'), BAKE = join(SRC, 'veg', 'bake'), OUT = join(H, '..', 'assets', 'veg');
mkdirSync(BAKE, { recursive: true }); mkdirSync(join(OUT, 'tex', 'hi'), { recursive: true }); mkdirSync(join(OUT, 'tex', 'lo'), { recursive: true });

// id, source, node, species, clusters LOD0 / LOD1, wood triangle budgets LOD0 / LOD1
const TREES = [
  { id: 'fir0', src: 'models/fir_tree_01/fir_tree_01.gltf', node: 'fir_tree_01_a_LOD0', sp: 'fir', K: [450, 100], wood: [4200, 900] },
  { id: 'fir1', src: 'models/fir_tree_01/fir_tree_01.gltf', node: 'fir_tree_01_b_LOD0', sp: 'fir', K: [400, 90], wood: [4000, 900] },
  { id: 'fir2', src: 'models/fir_tree_01/fir_tree_01.gltf', node: 'fir_tree_01_c_LOD0', sp: 'fir', K: [220, 60], wood: [4000, 900] },
  { id: 'snag', src: 'models/fir_tree_01/fir_tree_01.gltf', node: 'fir_tree_01_c_LOD0', sp: 'fir', K: [0, 0], wood: [5200, 1200], noTwig: true },
  { id: 'pine0', src: 'veg/ph_pine_tree_01/pine_tree_01_1k.gltf', node: 'pine_tree_01_a_LOD0', sp: 'pine', K: [450, 100], wood: [4200, 900] },
  { id: 'pine1', src: 'veg/ph_pine_tree_01/pine_tree_01_1k.gltf', node: 'pine_tree_01_b_LOD0', sp: 'pine', K: [400, 90], wood: [4000, 900] },
  { id: 'pine2', src: 'veg/ph_pine_tree_01/pine_tree_01_1k.gltf', node: 'pine_tree_01_c_LOD0', sp: 'pine', K: [420, 95], wood: [4000, 900] },
  { id: 'sapFir', src: 'veg/ph_fir_sapling/fir_sapling_1k.gltf', node: 'fir_sapling_a', sp: 'fir', K: [90, 26], wood: [1400, 350], small: true },
  { id: 'sapPine', src: 'veg/ph_pine_sapling_small/pine_sapling_small_1k.gltf', node: 'pine_sapling_small_a', sp: 'pine', K: [90, 26], wood: [1400, 350], small: true },
];
const NPROTO = 32, ROWS = 12, ATLAS = 2048, TILE = ATLAS / 8, IMP_N = 8, IMP_FRAME = 128;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

// ---------- small math ----------
function hashRand(s) { return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// symmetric 3x3 eigen (Jacobi): returns eigenvectors sorted by eigenvalue desc
function eig3(c) {
  const a = [[c[0], c[1], c[2]], [c[1], c[3], c[4]], [c[2], c[4], c[5]]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 30; it++) {
    let p = 0, q = 1; if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2; } if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-12) break;
    const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]), cs = Math.cos(th), sn = Math.sin(th);
    for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = cs * akp - sn * akq; a[k][q] = sn * akp + cs * akq; }
    for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = cs * apk - sn * aqk; a[q][k] = sn * apk + cs * aqk; }
    for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = cs * vkp - sn * vkq; v[k][q] = sn * vkp + cs * vkq; }
  }
  return [0, 1, 2].map(i => ({ l: a[i][i], v: [v[0][i], v[1][i], v[2][i]] })).sort((x, y) => y.l - x.l);
}

// ---------- read a source tree ----------
const docs = new Map();
async function load(src) { if (!docs.has(src)) docs.set(src, await io.read(join(SRC, src))); return docs.get(src); }
function texFile(src, tex) { return tex ? join(dirname(join(SRC, src)), tex.getURI()) : null; }
function primData(p) {
  const pos = p.getAttribute('POSITION').getArray(), nor = p.getAttribute('NORMAL')?.getArray(), uvA = p.getAttribute('TEXCOORD_0');
  let uv = uvA ? Float32Array.from(uvA.getArray()) : new Float32Array(pos.length / 3 * 2);
  if (uvA && uvA.getNormalized()) { const s = uvA.getArray() instanceof Uint16Array ? 65535 : 255; for (let i = 0; i < uv.length; i++) uv[i] /= s; }
  const idx = p.getIndices() ? Uint32Array.from(p.getIndices().getArray()) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
  return { pos: Float32Array.from(pos), nor: nor ? Float32Array.from(nor) : null, uv, idx };
}
// KHR_texture_transform baked into the UVs (offset, scale; no rotation in these assets)
function bakeUV(uv, info) {
  const tr = info?.getExtension?.('KHR_texture_transform'); if (!tr) return uv;
  const o = tr.getOffset(), s = tr.getScale(); for (let i = 0; i < uv.length; i += 2) { uv[i] = uv[i] * s[0] + o[0]; uv[i + 1] = uv[i + 1] * s[1] + o[1]; } return uv;
}

// crown profile: 95th percentile radius per height bin of the needle points
function crownProfile(pos, n) {
  let y0 = 1e9, y1 = -1e9; for (let i = 0; i < n; i += 7) { const y = pos[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const B = 24, bins = Array.from({ length: B }, () => []);
  for (let i = 0; i < n; i += 11) { const y = pos[i * 3 + 1]; const b = Math.min(B - 1, Math.max(0, Math.floor((y - y0) / (y1 - y0 + 1e-6) * B))); bins[b].push(Math.hypot(pos[i * 3], pos[i * 3 + 2])); }
  const R = bins.map(a => { if (!a.length) return 0; a.sort((x, y) => x - y); return a[Math.floor(a.length * 0.95)]; });
  for (let i = 0; i < B; i++) if (!R[i]) R[i] = R[i - 1] || 0.3;
  for (let k = 0; k < 2; k++) for (let i = 1; i < B - 1; i++) R[i] = Math.max(R[i], (R[i - 1] + R[i + 1]) * 0.45);
  return { y0, y1, R, B };
}
function crownR(cp, y) { const f = Math.min(cp.B - 1.001, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0) * cp.B - 0.5)), i = Math.floor(f), t = f - i; return Math.max(0.25, cp.R[i] * (1 - t) + cp.R[Math.min(cp.B - 1, i + 1)] * t); }
// occlusion inside the crown: deeper (toward the trunk) and lower = darker
function crownShade(cp, x, y, z) {
  const R = crownR(cp, y), depth = Math.min(1, Math.max(0, 1 - Math.hypot(x, z) / R)), hf = Math.min(1, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0)));
  return Math.max(0.3, Math.min(1, 1.02 - 0.62 * Math.pow(depth, 1.3) - 0.22 * (1 - hf)));
}
function crownNormal(cp, x, y, z) {
  const R = crownR(cp, y), hf = Math.min(1, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0)));
  return nrm([x / R, 0.25 + 0.55 * hf, z / R]);
}

// ---------- k-means of needle triangles (y stretched so whorls stay apart) ----------
function kmeans(cent, nT, K, ys, seed) {
  const rnd = hashRand(seed), S = Math.min(nT, 60000), samp = new Uint32Array(S);
  for (let i = 0; i < S; i++) samp[i] = Math.floor(rnd() * nT);
  const C = new Float64Array(K * 3);
  // k-means++ on the sample
  let first = samp[0]; C[0] = cent[first * 3]; C[1] = cent[first * 3 + 1] * ys; C[2] = cent[first * 3 + 2];
  const d2 = new Float64Array(S).fill(1e30);
  for (let k = 1; k < K; k++) {
    let sum = 0; for (let s = 0; s < S; s++) { const t = samp[s], dx = cent[t * 3] - C[(k - 1) * 3], dy = cent[t * 3 + 1] * ys - C[(k - 1) * 3 + 1], dz = cent[t * 3 + 2] - C[(k - 1) * 3 + 2]; const d = dx * dx + dy * dy + dz * dz; if (d < d2[s]) d2[s] = d; sum += d2[s]; }
    let r = rnd() * sum, s = 0; for (; s < S - 1; s++) { r -= d2[s]; if (r <= 0) break; }
    const t = samp[s]; C[k * 3] = cent[t * 3]; C[k * 3 + 1] = cent[t * 3 + 1] * ys; C[k * 3 + 2] = cent[t * 3 + 2];
  }
  const asg = new Uint16Array(nT);
  const assign = (list, n) => { for (let ii = 0; ii < n; ii++) { const t = list ? list[ii] : ii, x = cent[t * 3], y = cent[t * 3 + 1] * ys, z = cent[t * 3 + 2]; let bd = 1e30, bk = 0;
    for (let k = 0; k < K; k++) { const dx = x - C[k * 3], dy = y - C[k * 3 + 1], dz = z - C[k * 3 + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; bk = k; } } asg[t] = bk; } };
  for (let it = 0; it < 12; it++) {
    assign(samp, S); const acc = new Float64Array(K * 4);
    for (let s = 0; s < S; s++) { const t = samp[s], k = asg[t]; acc[k * 4] += cent[t * 3]; acc[k * 4 + 1] += cent[t * 3 + 1] * ys; acc[k * 4 + 2] += cent[t * 3 + 2]; acc[k * 4 + 3]++; }
    for (let k = 0; k < K; k++) if (acc[k * 4 + 3]) { C[k * 3] = acc[k * 4] / acc[k * 4 + 3]; C[k * 3 + 1] = acc[k * 4 + 1] / acc[k * 4 + 3]; C[k * 3 + 2] = acc[k * 4 + 2] / acc[k * 4 + 3]; }
  }
  assign(null, nT); return asg;
}
// cluster frame + extents (PCA of its triangle centroids, extents from vertex projections)
function clusterFrame(cent, tris, pos, idx, cp, rnd) {
  const n = tris.length, step = Math.max(1, Math.floor(n / 4000)); let m = [0, 0, 0], c = 0;
  for (let i = 0; i < n; i += step) { const t = tris[i]; m[0] += cent[t * 3]; m[1] += cent[t * 3 + 1]; m[2] += cent[t * 3 + 2]; c++; }
  m = m.map(v => v / c); const cv = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i += step) { const t = tris[i], x = cent[t * 3] - m[0], y = cent[t * 3 + 1] - m[1], z = cent[t * 3 + 2] - m[2]; cv[0] += x * x; cv[1] += x * y; cv[2] += x * z; cv[3] += y * y; cv[4] += y * z; cv[5] += z * z; }
  const ev = eig3(cv.map(v => v / c));
  let e1 = ev[0].v, e2 = ev[1].v, e3 = ev[2].v;
  // e1 points away from the trunk (branch base at u = 0), e2 up-ish, e3 = e1 x e2
  const rad = nrm([m[0], 0, m[2]]); if (dot(e1, rad) < 0) e1 = e1.map(v => -v);
  if (e2[1] < 0) e2 = e2.map(v => -v); e3 = nrm(cross(e1, e2)); e2 = nrm(cross(e3, e1));
  const P = [[], [], []]; const vstep = Math.max(1, Math.floor(n / 6000));
  for (let i = 0; i < n; i += vstep) { const t = tris[i]; for (let j = 0; j < 3; j++) { const v = idx[t * 3 + j], d = [pos[v * 3] - m[0], pos[v * 3 + 1] - m[1], pos[v * 3 + 2] - m[2]]; P[0].push(dot(d, e1)); P[1].push(dot(d, e2)); P[2].push(dot(d, e3)); } }
  const lo = [], hi = [];
  for (let a = 0; a < 3; a++) { P[a].sort((x, y) => x - y); lo.push(P[a][Math.floor(P[a].length * 0.015)]); hi.push(P[a][Math.floor(P[a].length * 0.985)]); }
  const ctr = [0, 1, 2].map(k => m[k] + e1[k] * (lo[0] + hi[0]) / 2 + e2[k] * (lo[1] + hi[1]) / 2 + e3[k] * (lo[2] + hi[2]) / 2);
  const ext = [0, 1, 2].map(a => Math.max(0.04, (hi[a] - lo[a]) / 2 * 1.04));
  return { c: ctr, e1, e2, e3, ext, n };
}

// ---------- mesh simplification (wood) ----------
function simplifyPrim(d, target, err = 0.02) {
  const nT = d.idx.length / 3; if (nT <= target) return d;
  let [out] = MeshoptSimplifier.simplify(d.idx, d.pos, 3, Math.floor(target * 3), err, ['LockBorder']);
  if (out.length / 3 > target * 1.4) [out] = MeshoptSimplifier.simplify(d.idx, d.pos, 3, Math.floor(target * 3), 0.2, []);
  if (out.length / 3 > target * 1.6) out = MeshoptSimplifier.simplifySloppy(d.idx, d.pos, 3, null, Math.floor(target * 3), 0.3)[0];
  return compact({ ...d, idx: out });
}
function compact(d) {
  const map = new Int32Array(d.pos.length / 3).fill(-1); let n = 0; const idx = new Uint32Array(d.idx.length);
  for (let i = 0; i < d.idx.length; i++) { const v = d.idx[i]; if (map[v] < 0) map[v] = n++; idx[i] = map[v]; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let v = 0; v < map.length; v++) { const k = map[v]; if (k < 0) continue; pos.set(d.pos.subarray(v * 3, v * 3 + 3), k * 3); if (d.nor) nor.set(d.nor.subarray(v * 3, v * 3 + 3), k * 3); uv.set(d.uv.subarray(v * 2, v * 2 + 2), k * 2); }
  return { ...d, pos, nor, uv, idx };
}
// weld by position (+uv) so the simplifier sees connected surfaces
function weldPrim(d) {
  const key = new Map(), n = d.pos.length / 3, remap = new Uint32Array(n); let m = 0; const keep = [];
  for (let v = 0; v < n; v++) { const k = `${Math.round(d.pos[v * 3] * 2000)},${Math.round(d.pos[v * 3 + 1] * 2000)},${Math.round(d.pos[v * 3 + 2] * 2000)},${Math.round(d.uv[v * 2] * 512)},${Math.round(d.uv[v * 2 + 1] * 512)}`;
    let r = key.get(k); if (r === undefined) { r = m++; key.set(k, r); keep.push(v); } remap[v] = r; }
  const pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), uv = new Float32Array(m * 2);
  keep.forEach((v, i) => { pos.set(d.pos.subarray(v * 3, v * 3 + 3), i * 3); if (d.nor) nor.set(d.nor.subarray(v * 3, v * 3 + 3), i * 3); uv.set(d.uv.subarray(v * 2, v * 2 + 2), i * 2); });
  return { ...d, pos, nor, uv, idx: d.idx.map(v => remap[v]) };
}

// ---------- binary writer ----------
class Bin { constructor() { this.parts = []; this.off = 0; } add(a) { const pad = (4 - (this.off % 4)) % 4; if (pad) { this.parts.push(Buffer.alloc(pad)); this.off += pad; } const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); const o = this.off; this.parts.push(b); this.off += b.length; return [o, a.length]; } buf() { return Buffer.concat(this.parts); } }

async function texOut(file, name, { srgb = true } = {}) {
  for (const [q, px] of [['hi', 1024], ['lo', 512]]) {
    const o = join(OUT, 'tex', q, name + '.webp'); if (existsSync(o)) continue;
    await sharp(file).resize(px, px, { fit: 'fill' }).webp({ quality: 88 }).toFile(o);
  }
  return name;
}

// ================= prep =================
async function prep() {
  const runtime = { trees: {}, version: 1 }, rbin = new Bin(), species = { fir: [], pine: [] };
  for (const T of TREES) {
    const t0 = Date.now(), doc = await load(T.src), node = doc.getRoot().listNodes().find(n => n.getName() === T.node);
    const prims = node.getMesh().listPrimitives(); const twigP = prims.find(p => /twig/.test(p.getMaterial().getName()));
    const woodP = prims.filter(p => p !== twigP);
    const tw = twigP && !T.noTwig ? primData(twigP) : null;
    // crown profile from the needles (snag: from its branches)
    const cpSrc = tw || primData(woodP.find(p => /bark|branches/.test(p.getMaterial().getName())) || woodP[0]);
    const cp = crownProfile(cpSrc.pos, cpSrc.pos.length / 3);
    const meta = { id: T.id, sp: T.sp, crown: { y0: cp.y0, y1: cp.y1 } };
    // --- wood ---
    const wood = []; let trunkR = 0.1, hTop = 0;
    for (const p of woodP) {
      const mat = p.getMaterial(), mn = mat.getName().replace(/^(fir|pine)_tree_01_|^fir_sapling_|^pine_sapling_small_/, '');
      let d = primData(p); d.uv = bakeUV(d.uv, mat.getBaseColorTextureInfo());
      const texName = `${T.src.includes('pine') ? 'pine' : 'fir'}${T.small ? 'sap' : ''}_${mn}`;
      const files = { diff: texFile(T.src, mat.getBaseColorTexture()), nor: texFile(T.src, mat.getNormalTexture()), arm: texFile(T.src, mat.getMetallicRoughnessTexture()) };
      for (let i = 1; i < d.pos.length; i += 3) hTop = Math.max(hTop, d.pos[i]);
      if (/trunk/.test(mn)) { const rs = []; for (let i = 0; i < d.pos.length; i += 3) if (Math.abs(d.pos[i + 1] - 1.0) < 0.15) rs.push(Math.hypot(d.pos[i], d.pos[i + 2])); rs.sort((a, b) => a - b); if (rs.length) trunkR = rs[Math.floor(rs.length * 0.6)]; }
      d = weldPrim(d);
      const tex = {}; for (const [k, f] of Object.entries(files)) if (f) tex[k] = await texOut(f, `${texName}_${k}`);
      wood.push({ mn, d, tex });
    }
    const woodTot = wood.reduce((s, w) => s + w.d.idx.length / 3, 0);
    meta.trunkR = trunkR;
    // --- twig clusters ---
    let clusters = [[], []], twigOut = null;
    if (tw) {
      const nT = tw.idx.length / 3, cent = new Float32Array(nT * 3);
      for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) cent[t * 3 + k] = (tw.pos[tw.idx[t * 3] * 3 + k] + tw.pos[tw.idx[t * 3 + 1] * 3 + k] + tw.pos[tw.idx[t * 3 + 2] * 3 + k]) / 3;
      for (let L = 0; L < 2; L++) {
        const K = T.K[L], asg = kmeans(cent, nT, K, L ? 1.4 : 1.9, 1000 + L * 7 + T.id.length * 31);
        const lists = Array.from({ length: K }, () => []); for (let t = 0; t < nT; t++) lists[asg[t]].push(t);
        const rnd = hashRand(77 + L);
        for (let k = 0; k < K; k++) { if (lists[k].length < 30) continue; const f = clusterFrame(cent, lists[k], tw.pos, tw.idx, cp, rnd); f.tris = lists[k]; f.lod = L; clusters[L].push(f); }
      }
      // bake file: needle triangles sorted by LOD0 cluster, then LOD1 cluster ranges via a second index list
      const nV = tw.pos.length / 3, col = new Uint8Array(nV * 4), nor8 = new Int8Array(nV * 4);
      for (let v = 0; v < nV; v++) { const s = crownShade(cp, tw.pos[v * 3], tw.pos[v * 3 + 1], tw.pos[v * 3 + 2]); col[v * 4] = col[v * 4 + 1] = col[v * 4 + 2] = Math.round(s * 255); col[v * 4 + 3] = 255;
        if (tw.nor) for (let k = 0; k < 3; k++) nor8[v * 4 + k] = Math.round(Math.max(-1, Math.min(1, tw.nor[v * 3 + k])) * 127); }
      twigOut = { col, nor8 };
      const bb = new Bin(), J = { id: T.id, sp: T.sp, twig: {}, clusters: [[], []], wood: [], tex: { diff: texFile(T.src, twigP.getMaterial().getBaseColorTexture()) } };
      J.twig.pos = bb.add(tw.pos); J.twig.nor = bb.add(nor8); J.twig.uv = bb.add(tw.uv); J.twig.col = bb.add(col);
      for (let L = 0; L < 2; L++) {
        const idx = new Uint32Array(clusters[L].reduce((s, c) => s + c.tris.length * 3, 0)); let o = 0;
        for (const c of clusters[L]) { c.start = o; for (const t of c.tris) { idx[o++] = tw.idx[t * 3]; idx[o++] = tw.idx[t * 3 + 1]; idx[o++] = tw.idx[t * 3 + 2]; } c.count = o - c.start; }
        J.twig['idx' + L] = bb.add(idx);
        J.clusters[L] = clusters[L].map(c => ({ c: c.c, e1: c.e1, e2: c.e2, e3: c.e3, ext: c.ext, start: c.start, count: c.count }));
      }
      // full-res wood for the impostor render
      for (const w of wood) { const src = woodP.find(p => p.getMaterial().getName().endsWith(w.mn)); const d = primData(src); d.uv = bakeUV(d.uv, src.getMaterial().getBaseColorTextureInfo());
        J.wood.push({ mn: w.mn, diff: texFile(T.src, src.getMaterial().getBaseColorTexture()), pos: bb.add(d.pos), uv: bb.add(d.uv), nor: bb.add(d.nor), idx: bb.add(d.idx) }); }
      J.crown = cp; writeFileSync(join(BAKE, T.id + '.bin'), bb.buf()); writeFileSync(join(BAKE, T.id + '.json'), JSON.stringify(J));
    } else {
      const bb = new Bin(), J = { id: T.id, sp: T.sp, twig: null, clusters: [[], []], wood: [], crown: cp };
      for (const w of wood) { const src = woodP.find(p => p.getMaterial().getName().endsWith(w.mn)); const d = primData(src); d.uv = bakeUV(d.uv, src.getMaterial().getBaseColorTextureInfo());
        J.wood.push({ mn: w.mn, diff: texFile(T.src, src.getMaterial().getBaseColorTexture()), pos: bb.add(d.pos), uv: bb.add(d.uv), nor: bb.add(d.nor), idx: bb.add(d.idx) }); }
      writeFileSync(join(BAKE, T.id + '.bin'), bb.buf()); writeFileSync(join(BAKE, T.id + '.json'), JSON.stringify(J));
    }
    species[T.sp].push(...clusters[0].map(c => ({ T, c })), ...clusters[1].map(c => ({ T, c })));
    // --- runtime wood LODs ---
    const lods = [];
    for (let L = 0; L < 2; L++) {
      const parts = [];
      for (const w of wood) { const share = (w.d.idx.length / 3) / woodTot; const s = simplifyPrim(w.d, Math.max(60, Math.round(T.wood[L] * share)), L ? 0.05 : 0.015);
        parts.push({ mat: w.mn, tex: w.tex, pos: rbin.add(s.pos), nor: rbin.add(s.nor), uv: rbin.add(s.uv), idx: rbin.add(s.idx), tris: s.idx.length / 3 }); }
      lods.push({ wood: parts, cards: null, clusters: clusters[L] });
    }
    // R = bounding sphere around (0, cy, 0)
    let ymin = 0, ymax = Math.max(hTop, cp.y1), rmax = 0; for (const w of wood) for (let i = 0; i < w.d.pos.length; i += 3) rmax = Math.max(rmax, Math.hypot(w.d.pos[i], w.d.pos[i + 2]));
    for (let i = 0; i < cp.B; i++) rmax = Math.max(rmax, cp.R[i]);
    runtime.trees[T.id] = { ...meta, height: ymax, radius: rmax, lods, cp, small: !!T.small };
    console.log(T.id, 'twig tris', tw ? tw.idx.length / 3 : 0, 'clusters', clusters[0].length, clusters[1].length, 'wood tris', woodTot, 'h', ymax.toFixed(1), 'r', rmax.toFixed(2), 'trunkR', trunkR.toFixed(3), ((Date.now() - t0) / 1000).toFixed(1) + 's');
    if (tw) { tw.pos = tw.nor = tw.uv = tw.idx = null; }
  }
  // ---------- prototypes per species, card geometry ----------
  const protoOut = {};
  for (const [sp, list] of Object.entries(species)) {
    if (!list.length) continue;
    // spread over size (log area) and LOD: sort by area, take evenly spaced, deterministic
    const sorted = list.filter(x => !x.T.small || true).slice().sort((a, b) => a.c.ext[0] * a.c.ext[1] - b.c.ext[0] * b.c.ext[1]);
    const protos = []; for (let i = 0; i < NPROTO; i++) protos.push(sorted[Math.floor((i + 0.5) / NPROTO * sorted.length)]);
    protoOut[sp] = protos.map((p, i) => ({ tree: p.T.id, lod: p.c.lod, start: p.c.start, count: p.c.count, c: p.c.c, e1: p.c.e1, e2: p.c.e2, e3: p.c.e3, ext: p.c.ext, tileTop: i * 3, tileSide: i * 3 + 1, tileEnd: i * 3 + 2 }));
    for (const x of list) {
      // nearest prototypes by aspect (main card) and size; pick among the best three, hashed
      const a = x.c.ext, score = p => Math.abs(Math.log((a[0] / a[1]) / (p.c.ext[0] / p.c.ext[1]))) * 1.5 + Math.abs(Math.log((a[0] * a[1]) / (p.c.ext[0] * p.c.ext[1]))) * 0.4;
      const best = protos.map((p, i) => ({ i, s: score(p) })).sort((u, v) => u.s - v.s).slice(0, 3);
      const h = (Math.abs(Math.round(x.c.c[0] * 1000) * 73856093 ^ Math.round(x.c.c[1] * 1000) * 19349663 ^ Math.round(x.c.c[2] * 1000) * 83492791) >>> 0);
      x.c.proto = best[h % best.length].i; x.c.flip = (h >> 4) & 1;
    }
  }
  writeFileSync(join(BAKE, 'protos.json'), JSON.stringify(protoOut));
  // ---------- card geometry per tree / LOD ----------
  for (const [id, tr] of Object.entries(runtime.trees)) {
    const cp = tr.cp;
    tr.lods.forEach((lod, L) => {
      const cl = lod.clusters; delete lod.clusters; if (!cl.length) return;
      const pos = [], nor = [], uv = [], crown = [], shade = [], idx = [];
      const tile = (t) => { const cx = t % 8, cy = Math.floor(t / 8); return [cx / 8, 1 - (cy + 1) / ROWS]; };   // uv origin bottom-left, atlas row 0 at top
      const pad = 0.5 / TILE, padV = 0.5 / TILE;
      for (const c of cl) {
        const P = protoOut[tr.sp][c.proto];
        // three crossed cards per spray (top, side, end view); the shader fades each by how square it faces the eye
        const mx = Math.max(c.ext[0], c.ext[1]) * 0.3;
        const quads = [[c.e1, c.e2, c.e3, c.ext[0], c.ext[1], P.tileTop], [c.e1, c.e3, c.e2.map(v => -v), c.ext[0], Math.max(c.ext[2], mx), P.tileSide],
          [c.e3.map(v => -v), c.e2, c.e1, Math.max(c.ext[2], mx), c.ext[1], P.tileEnd]];
        for (const [ax, ay, an, sx, sy, t] of quads) {
          const [u0, v0] = tile(t), base = pos.length / 3;
          for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const p = [0, 1, 2].map(k => c.c[k] + ax[k] * sx * i + ay[k] * sy * j); pos.push(...p); nor.push(...an);
            const uu = (i + 1) / 2, vv = (j + 1) / 2; const ufl = c.flip ? 1 - uu : uu;
            // mirroring flips the branch direction; only mirror the side card (main card keeps base->tip)
            uv.push(u0 + pad + (t === P.tileTop ? uu : ufl) * (1 / 8 - 2 * pad), v0 + padV / 1.5 + vv * (1 / ROWS - 2 * padV / 1.5));
            crown.push(...crownNormal(cp, p[0], p[1], p[2])); shade.push(crownShade(cp, p[0], p[1], p[2]));
          }
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
      lod.cards = { pos: rbin.add(new Float32Array(pos)), nor: rbin.add(new Float32Array(nor)), uv: rbin.add(new Float32Array(uv)), crown: rbin.add(new Float32Array(crown)), shade: rbin.add(new Float32Array(shade)), idx: rbin.add(new Uint32Array(idx)), tris: idx.length / 3, n: cl.length };
    });
    delete tr.cp;
    console.log(id, tr.lods.map(l => (l.cards?.tris || 0) + '+' + l.wood.reduce((s, w) => s + w.tris, 0)).join(' / '), 'tris');
  }
  runtime.imp = { n: IMP_N, frame: IMP_FRAME };
  writeFileSync(join(OUT, 'trees.bin'), rbin.buf()); writeFileSync(join(OUT, 'trees.json'), JSON.stringify(runtime));
  console.log('wrote trees.json/bin', (rbin.off / 1e6).toFixed(2), 'MB');
}

// ================= pack =================
// out/<name>_c.png (albedo, straight alpha) and out/<name>_n.png (normal rgb, depth a) at 2x
async function down2(file) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height, ch: info.channels };
}
function dilate(rgb, a, w, h, iters = 24) {
  // push colour into uncovered texels so mipmaps / filtering never mix in black
  const has = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) has[i] = a[i] > 8 ? 1 : 0;
  for (let it = 0; it < iters; it++) { const nh = has.slice(); let any = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (has[i]) continue; let r = 0, g = 0, b = 0, c = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (!has[j]) continue; r += rgb[j * 3]; g += rgb[j * 3 + 1]; b += rgb[j * 3 + 2]; c++; }
      if (c) { rgb[i * 3] = r / c; rgb[i * 3 + 1] = g / c; rgb[i * 3 + 2] = b / c; nh[i] = 1; any = 1; } }
    has.set(nh); if (!any) break; }
  // remaining: mean colour
  let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < w * h; i++) if (has[i]) { r += rgb[i * 3]; g += rgb[i * 3 + 1]; b += rgb[i * 3 + 2]; c++; }
  for (let i = 0; i < w * h; i++) if (!has[i]) { rgb[i * 3] = r / c; rgb[i * 3 + 1] = g / c; rgb[i * 3 + 2] = b / c; }
}
async function packPair(name, outName, isImp) {
  const C = await down2(join(BAKE, 'out', name + '_c.png')), N = await down2(join(BAKE, 'out', name + '_n.png'));
  const W = C.w / 2, Hh = C.h / 2, rgb = new Float32Array(W * Hh * 3), nrgb = new Float32Array(W * Hh * 3), a = new Float32Array(W * Hh), d = new Float32Array(W * Hh);
  const lin = v => Math.pow(v / 255, 2.2);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, al = 0, nr = 0, ng = 0, nb = 0, dd = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const j = ((y * 2 + dy) * C.w + x * 2 + dx) * 4, aa = C.data[j + 3] / 255;
      r += lin(C.data[j]) * aa; g += lin(C.data[j + 1]) * aa; b += lin(C.data[j + 2]) * aa; al += aa;
      nr += (N.data[j] / 255 * 2 - 1) * aa; ng += (N.data[j + 1] / 255 * 2 - 1) * aa; nb += (N.data[j + 2] / 255 * 2 - 1) * aa; dd += N.data[j + 3] / 255 * aa; }
    const i = y * W + x; a[i] = al / 4;
    if (al > 0) { rgb[i * 3] = Math.pow(r / al, 1 / 2.2) * 255; rgb[i * 3 + 1] = Math.pow(g / al, 1 / 2.2) * 255; rgb[i * 3 + 2] = Math.pow(b / al, 1 / 2.2) * 255;
      const l = Math.hypot(nr, ng, nb) || 1; nrgb[i * 3] = (nr / l * 0.5 + 0.5) * 255; nrgb[i * 3 + 1] = (ng / l * 0.5 + 0.5) * 255; nrgb[i * 3 + 2] = (nb / l * 0.5 + 0.5) * 255; d[i] = dd / al * 255; }
  }
  const a8 = new Uint8Array(W * Hh); for (let i = 0; i < W * Hh; i++) a8[i] = Math.round(Math.min(1, a[i] * (isImp ? 1.0 : 1.15)) * 255);
  dilate(rgb, a8, W, Hh); dilate(nrgb, a8, W, Hh);
  const oc = Buffer.alloc(W * Hh * 4), on = Buffer.alloc(W * Hh * 4);
  for (let i = 0; i < W * Hh; i++) { for (let k = 0; k < 3; k++) { oc[i * 4 + k] = Math.round(rgb[i * 3 + k]); on[i * 4 + k] = Math.round(nrgb[i * 3 + k]); } oc[i * 4 + 3] = a8[i]; on[i * 4 + 3] = isImp ? Math.round(d[i]) : 255; }
  for (const [q, s] of [['hi', 1], ['lo', 2]]) {
    const w = W / s, h = Hh / s;
    await sharp(oc, { raw: { width: W, height: Hh, channels: 4 } }).resize(w, h, { kernel: 'lanczos3' }).webp({ quality: 90, alphaQuality: 100, smartSubsample: true }).toFile(join(OUT, 'tex', q, outName + '_c.webp'));
    await sharp(on, { raw: { width: W, height: Hh, channels: 4 } }).resize(w, h, { kernel: 'lanczos3' }).webp({ quality: 92, alphaQuality: 100 }).toFile(join(OUT, 'tex', q, outName + '_n.webp'));
  }
  console.log('packed', outName, W + 'x' + Hh);
}
async function pack() {
  const files = readdirSync(join(BAKE, 'out')).filter(f => f.endsWith('_c.png')).map(f => f.slice(0, -6));
  for (const f of files) await packPair(f, f, f.startsWith('imp_'));
}

const cmd = process.argv[2];
if (cmd === 'prep') await prep(); else if (cmd === 'pack') await pack(); else console.log('usage: build_trees.mjs prep|pack');
