// Ground cover, dead wood, stumps, logs, rocks, desert scrub: scanned CC0 assets -> runtime
// assets/veg/props.{json,bin} + WebP textures assets/veg/tex/{hi,lo}/ (1024 / 512).
//  - origin at the base centre, real scale (metres), one part per material
//  - alpha masks merged into base-colour alpha (Poly Haven ships them as separate maps)
//  - LOD0 / LOD1 with meshoptimizer; alpha-card plants are never sloppy-simplified: their LOD1
//    drops whole clumps / cards instead
//  - grass "patches": several scanned clumps arranged in a ~1.3 m disc (deterministic), so one
//    instance carries real variety
// node tools/build_veg.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src', 'veg'), OUT = join(H, '..', 'assets', 'veg');
for (const q of ['hi', 'lo']) mkdirSync(join(OUT, 'tex', q), { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

const G1 = 'ph_grass_medium_01/grass_medium_01_1k_rgba.gltf', G2 = 'ph_grass_medium_02/grass_medium_02_1k_rgba.gltf';
const GN1 = n => 'grass_medium_01_' + n + '_LOD0', GN2 = n => 'grass_medium_02_' + n;
// id: [sources], tris budget per LOD, kind (cards: alpha plants)
const ASSETS = [
  { id: 'grassA', patch: { src: [[G1, ['mid_a', 'mid_b', 'mid_c', 'tall_a', 'tall_b', 'tall_c', 'small_a', 'small_b'].map(GN1)], [G2, ['b', 'c', 'd', 'e'].map(GN2)]], n: 13, r: 0.75, sc: [1.25, 2.0], seed: 1 }, tris: [4200, 1100], cards: true },
  { id: 'grassB', patch: { src: [[G2, ['a', 'b', 'c', 'd', 'e'].map(GN2)], [G1, ['tall_a', 'tall_b', 'tall_c', 'mid_a'].map(GN1)]], n: 11, r: 0.7, sc: [1.3, 2.1], seed: 2 }, tris: [4200, 1100], cards: true },
  { id: 'grassC', patch: { src: [[G1, ['tall_a', 'tall_b', 'tall_c', 'mid_b', 'small_a', 'small_b', 'tiny_a'].map(GN1)]], n: 14, r: 0.6, sc: [1.4, 2.2], seed: 3 }, tris: [3200, 900], cards: true },
  { id: 'grassDry', patch: { src: [[G1, ['mid_a', 'mid_b', 'tall_a', 'tall_b', 'tall_c', 'small_a'].map(GN1)], [G2, ['b', 'c', 'e'].map(GN2)]], n: 12, r: 0.75, sc: [1.25, 2.0], seed: 4 }, tris: [4000, 1000], cards: true, dry: true },
  { id: 'fernA', src: 'ph_fern_02/fern_02_1k.gltf', nodes: ['fern_02_b'], alpha: 'ph_fern_02/textures/fern_02_alpha_1k.png', tris: [2400, 700], cards: true },
  { id: 'fernB', src: 'ph_fern_02/fern_02_1k.gltf', nodes: ['fern_02_c'], alpha: 'ph_fern_02/textures/fern_02_alpha_1k.png', tris: [2300, 700], cards: true },
  { id: 'shrubA', src: 'ph_shrub_02/shrub_02_1k.gltf', nodes: ['shrub_02_b'], alpha: 'ph_shrub_02/textures/shrub_02_alpha_1k.png', tris: [5300, 1600], cards: true },
  { id: 'shrubB', src: 'ph_shrub_02/shrub_02_1k.gltf', nodes: ['shrub_02_d'], alpha: 'ph_shrub_02/textures/shrub_02_alpha_1k.png', tris: [5300, 1600], cards: true },
  { id: 'weed', src: 'ph_weed_plant_02/weed_plant_02_1k.gltf', nodes: ['weed_plant_02_a_LOD0'], alpha: 'ph_weed_plant_02/textures/weed_plant_02_alpha_1k.png', tris: [3000, 800], cards: true },
  { id: 'deadTree', src: 'bk_small_photoscanned_tree_02/tree02_dec.glb', tris: [5000, 1200] },
  { id: 'stump', src: 'ph_tree_stump_02/tree_stump_02_1k.gltf', tris: [2200, 550] },
  { id: 'roots', src: 'ph_pine_roots/pine_roots_1k.gltf', nodes: ['pine_roots_a'], tris: [2400, 600] },
  { id: 'logLarge', src: 'bk_large_log/large-log_dec.glb', tris: [2800, 700] },
  { id: 'logPine', src: 'bk_pine_log_03/pine-log-03_dec.glb', tris: [1800, 450] },
  { id: 'logTrunk', src: 'ph_dead_tree_trunk_02/dead_tree_trunk_02_1k.gltf', tris: [2800, 700] },
  { id: 'twigs', src: 'bk_debris_twigs/debris-and-twigs_dec.glb', tris: [1100, 300] },
  { id: 'mossRockA', src: 'ph_rock_moss_set_02/rock_moss_set_02_1k.gltf', nodes: ['rock_moss_set_02_rock12'], tris: [1800, 450] },
  { id: 'mossRockB', src: 'ph_rock_moss_set_02/rock_moss_set_02_1k.gltf', nodes: ['rock_moss_set_02_rock10'], tris: [1800, 450] },
  { id: 'mossRockC', src: 'ph_rock_moss_set_02/rock_moss_set_02_1k.gltf', nodes: ['rock_moss_set_02_rock11'], tris: [1800, 450] },
  { id: 'scrub', src: 'ph_wild_rooibos_bush/wild_rooibos_bush_1k.gltf', nodes: ['wild_rooibos_bush_a'], alpha: 'ph_wild_rooibos_bush/textures/wild_rooibos_bush_alpha_1k.png', tris: [5000, 1500], cards: true },
  { id: 'boulder', src: 'ph_namaqualand_boulder_02/namaqualand_boulder_02_1k.gltf', tris: [2600, 650] },
  { id: 'quiver', src: 'ph_dead_quiver_branch_01/dead_quiver_branch_01_1k.gltf', tris: [1500, 400] },
];

const hrand = s => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
class Bin { constructor() { this.parts = []; this.off = 0; } add(a) { const pad = (4 - (this.off % 4)) % 4; if (pad) { this.parts.push(Buffer.alloc(pad)); this.off += pad; } const o = this.off; this.parts.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); this.off += a.byteLength; return [o, a.length]; } buf() { return Buffer.concat(this.parts); } }
const docs = new Map(); const load = async f => { if (!docs.has(f)) docs.set(f, await io.read(join(SRC, f))); return docs.get(f); };

// one primitive -> plain arrays in the node's local frame (rotation / scale kept, translation dropped)
function primArrays(node, p) {
  const m = node.getMatrix().slice(); m[12] = m[13] = m[14] = 0;
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0'), n = P.getCount();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), e = [0, 0, 0], f = [0, 0, 0];
  for (let i = 0; i < n; i++) { P.getElement(i, e); pos[i * 3] = m[0] * e[0] + m[4] * e[1] + m[8] * e[2]; pos[i * 3 + 1] = m[1] * e[0] + m[5] * e[1] + m[9] * e[2]; pos[i * 3 + 2] = m[2] * e[0] + m[6] * e[1] + m[10] * e[2];
    if (N) { N.getElement(i, f); const x = m[0] * f[0] + m[4] * f[1] + m[8] * f[2], y = m[1] * f[0] + m[5] * f[1] + m[9] * f[2], z = m[2] * f[0] + m[6] * f[1] + m[10] * f[2], l = Math.hypot(x, y, z) || 1; nor.set([x / l, y / l, z / l], i * 3); }
    if (T) { T.getElement(i, f); uv[i * 2] = f[0]; uv[i * 2 + 1] = f[1]; } }
  const idx = p.getIndices() ? Uint32Array.from(p.getIndices().getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
  return { pos, nor, uv, idx, mat: p.getMaterial() };
}
function meshNodes(doc, names) { return doc.getRoot().listNodes().filter(n => n.getMesh() && (!names || names.includes(n.getName()))); }
function xform(d, s, ry, tx, tz) { const c = Math.cos(ry), sn = Math.sin(ry), pos = d.pos.slice(), nor = d.nor.slice();
  for (let i = 0; i < pos.length; i += 3) { const x = d.pos[i], z = d.pos[i + 2]; pos[i] = (c * x + sn * z) * s + tx; pos[i + 1] = d.pos[i + 1] * s; pos[i + 2] = (-sn * x + c * z) * s + tz; const nx = d.nor[i], nz = d.nor[i + 2]; nor[i] = c * nx + sn * nz; nor[i + 2] = -sn * nx + c * nz; }
  return { ...d, pos, nor }; }
function concat(list) {
  const nV = list.reduce((s, d) => s + d.pos.length / 3, 0), nI = list.reduce((s, d) => s + d.idx.length, 0);
  const pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), idx = new Uint32Array(nI); let v = 0, k = 0;
  for (const d of list) { pos.set(d.pos, v * 3); nor.set(d.nor, v * 3); uv.set(d.uv, v * 2); for (let i = 0; i < d.idx.length; i++) idx[k++] = d.idx[i] + v; v += d.pos.length / 3; }
  return { pos, nor, uv, idx, mat: list[0].mat };
}
function compact(d, idx) {
  const map = new Int32Array(d.pos.length / 3).fill(-1); let n = 0; const o = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { const v = idx[i]; if (map[v] < 0) map[v] = n++; o[i] = map[v]; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let v = 0; v < map.length; v++) if (map[v] >= 0) { pos.set(d.pos.subarray(v * 3, v * 3 + 3), map[v] * 3); nor.set(d.nor.subarray(v * 3, v * 3 + 3), map[v] * 3); uv.set(d.uv.subarray(v * 2, v * 2 + 2), map[v] * 2); }
  return { ...d, pos, nor, uv, idx: o };
}
function weld(d) {
  const key = new Map(), n = d.pos.length / 3, remap = new Uint32Array(n), keep = [];
  for (let v = 0; v < n; v++) { const k = [d.pos[v * 3], d.pos[v * 3 + 1], d.pos[v * 3 + 2]].map(x => Math.round(x * 4000)).join() + '|' + Math.round(d.uv[v * 2] * 2048) + ',' + Math.round(d.uv[v * 2 + 1] * 2048) + '|' + [d.nor[v * 3], d.nor[v * 3 + 1], d.nor[v * 3 + 2]].map(x => Math.round(x * 20)).join();
    let r = key.get(k); if (r === undefined) { r = keep.length; key.set(k, r); keep.push(v); } remap[v] = r; }
  const pos = new Float32Array(keep.length * 3), nor = new Float32Array(keep.length * 3), uv = new Float32Array(keep.length * 2);
  keep.forEach((v, i) => { pos.set(d.pos.subarray(v * 3, v * 3 + 3), i * 3); nor.set(d.nor.subarray(v * 3, v * 3 + 3), i * 3); uv.set(d.uv.subarray(v * 2, v * 2 + 2), i * 2); });
  return { ...d, pos, nor, uv, idx: d.idx.map(v => remap[v]) };
}
function simplify(d, target, cards, blades) {
  const nT = d.idx.length / 3; if (nT <= target) return d;
  // uv-aware: positions + uv (weighted) so card outlines / texture seams survive
  const attr = new Float32Array(d.pos.length / 3 * 2); for (let i = 0; i < attr.length; i++) attr[i] = d.uv[i];
  let [o] = MeshoptSimplifier.simplifyWithAttributes(d.idx, d.pos, 3, attr, 2, [0.5, 0.5], null, Math.floor(target * 3), blades ? 0.03 : cards ? 0.01 : 0.02, cards && !blades ? ['LockBorder'] : []);
  if (!cards && o.length / 3 > target * 1.3) [o] = MeshoptSimplifier.simplify(d.idx, d.pos, 3, Math.floor(target * 3), 0.08, []);
  if (!cards && o.length / 3 > target * 1.5) o = MeshoptSimplifier.simplifySloppy(d.idx, d.pos, 3, null, Math.floor(target * 3), 0.2)[0];
  return compact(d, o);
}

// ---------- textures ----------
const texDone = new Map();
async function texture(t, name, alphaFile, opts = {}) {
  if (!t) return null; const img = t.getImage(), key = createHash('md5').update(img).update(alphaFile || '').digest('hex');
  if (texDone.has(key)) return texDone.get(key);
  let s = sharp(img);
  if (alphaFile) {
    const { data: rgb, info } = await sharp(img).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const a = await sharp(readFileSync(join(SRC, alphaFile))).resize(info.width, info.height).extractChannel(0).raw().toBuffer();
    const rgba = Buffer.alloc(info.width * info.height * 4); for (let i = 0, n = info.width * info.height; i < n; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = a[i]; }
    s = sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } });
  }
  const buf = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  // bleed colour into cut-out texels (no dark fringes in the mips)
  const { data, info } = buf; const W = info.width, Hh = info.height;
  if (alphaFile || opts.cut) { let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < W * Hh; i++) if (data[i * 4 + 3] > 128) { r += data[i * 4]; g += data[i * 4 + 1]; b += data[i * 4 + 2]; c++; }
    if (c) for (let i = 0; i < W * Hh; i++) if (data[i * 4 + 3] < 40) { data[i * 4] = r / c; data[i * 4 + 1] = g / c; data[i * 4 + 2] = b / c; } }
  for (const [q, px] of [['hi', 1024], ['lo', 512]]) await sharp(data, { raw: { width: W, height: Hh, channels: 4 } }).resize(Math.min(px, W), Math.min(px, Hh)).webp({ quality: 88, alphaQuality: 100 }).toFile(join(OUT, 'tex', q, name + '.webp'));
  texDone.set(key, name); return name;
}


// ---------- photographed-blade grass tufts (ambientCG Foliage blades, tools/build_blades.py) ----------
const BLADES = existsSync(join(SRC, 'blades.json')) ? JSON.parse(readFileSync(join(SRC, 'blades.json'))) : [];
function tuftPatch(T, lod) {
  const rnd = hrand(T.seed * 104729 + 17), pos = [], nor = [], uv = [], col = [], idx = [];
  const pick = type => { const l = BLADES.filter(b => b.type === type && !b.horizontal); return l[Math.floor(rnd() * l.length)]; };
  const SEG = lod ? 2 : 4;
  const blade = (rx, rz, L, type, lean) => {
    const b = pick(type); if (!b) return; const w = Math.min(0.06, L * b.aspect * (type === 'seed' ? 1 : 1.15)), a = rnd() * 6.283, dx = Math.cos(a), dz = Math.sin(a);
    const tw = (rnd() - 0.5) * 1.2, wx = -dz * Math.cos(tw), wz = dx * Math.cos(tw), wy = Math.sin(tw) * 0.2;
    const tint = [0.92 + rnd() * 0.16, 0.92 + rnd() * 0.16, 0.85 + rnd() * 0.2], base = pos.length / 3;
    let x = rx, y = 0, z = rz;
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG, th = lean * Math.pow(t, 1.6), tx = dx * Math.sin(th), ty = Math.cos(th), tz = dz * Math.sin(th);
      const ww = w * (type === 'seed' ? 0.5 : 0.5 * (1 - 0.25 * t));
      pos.push(x - wx * ww, y - wy * ww, z - wz * ww, x + wx * ww, y + wy * ww, z + wz * ww);
      // normal: blade face bent toward up (soft, grass-like lighting)
      let nx = wy * tz - wz * ty, ny = wz * tx - wx * tz, nz = wx * ty - wy * tx; nx = nx * 0.45; ny = ny * 0.45 + 0.75; nz = nz * 0.45; const l = Math.hypot(nx, ny, nz);
      nor.push(nx / l, ny / l, nz / l, nx / l, ny / l, nz / l);
      const v = b.uv[1] + (b.uv[3] - b.uv[1]) * t; uv.push(b.uv[0], v, b.uv[2], v);
      const ao = 0.5 + 0.5 * Math.pow(t, 0.7); for (let j = 0; j < 2; j++) col.push(tint[0] * ao, tint[1] * ao, tint[2] * ao);
      if (k < SEG) { x += tx * L / SEG; y += ty * L / SEG; z += tz * L / SEG; }
    }
    for (let k = 0; k < SEG; k++) { const q = base + k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  };
  const keep = () => !lod || rnd() < 0.45;
  for (let t = 0; t < T.tufts; t++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * T.r, cx = Math.cos(a) * r, cz = Math.sin(a) * r, n = T.blades[0] + Math.floor(rnd() * (T.blades[1] - T.blades[0]));
    for (let i = 0; i < n; i++) { const aa = rnd() * 6.283, rr = rnd() * 0.12, L = T.h[0] + rnd() * (T.h[1] - T.h[0]), type = rnd() < T.seed_ ? 'seed' : rnd() < T.thin ? 'thin' : 'blade';
      if (keep()) blade(cx + Math.cos(aa) * rr, cz + Math.sin(aa) * rr, type === 'seed' ? L * 1.35 : L, type, 0.25 + rnd() * rnd() * 1.3); }
  }
  for (let i = 0; i < T.loose; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * (T.r + 0.15), L = T.h[0] * 0.8 + rnd() * (T.h[1] - T.h[0]) * 0.8; if (keep()) blade(Math.cos(a) * r, Math.sin(a) * r, L, rnd() < T.thin ? 'thin' : 'blade', 0.3 + rnd() * 1.0); }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), col: new Float32Array(col), idx: new Uint32Array(idx) };
}
const TUFTS = [
  { id: 'tuftA', seed: 11, tufts: 6, blades: [20, 34], r: 0.62, h: [0.22, 0.55], seed_: 0.04, thin: 0.25, loose: 40 },
  { id: 'tuftB', seed: 23, tufts: 7, blades: [24, 40], r: 0.7, h: [0.3, 0.75], seed_: 0.12, thin: 0.3, loose: 50 },
  { id: 'tuftC', seed: 37, tufts: 8, blades: [18, 28], r: 0.66, h: [0.12, 0.32], seed_: 0.0, thin: 0.35, loose: 60 },
];

const json = { props: {} }, bin = new Bin(), report = [];
for (const A of ASSETS) {
  let parts0;   // list of {pos,nor,uv,idx,mat}
  let lod1src = null;
  if (A.patch) {
    const P = A.patch, rnd = hrand(P.seed * 7919), clumps = [];
    for (const [src, names] of P.src) { const doc = await load(src); for (const n of meshNodes(doc, names)) clumps.push(concat(n.getMesh().listPrimitives().map(p => primArrays(n, p)))); }
    // centre each clump on its base
    for (const c of clumps) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9; for (let i = 0; i < c.pos.length; i += 3) { x0 = Math.min(x0, c.pos[i]); x1 = Math.max(x1, c.pos[i]); z0 = Math.min(z0, c.pos[i + 2]); z1 = Math.max(z1, c.pos[i + 2]); y0 = Math.min(y0, c.pos[i + 1]); }
      for (let i = 0; i < c.pos.length; i += 3) { c.pos[i] -= (x0 + x1) / 2; c.pos[i + 1] -= y0; c.pos[i + 2] -= (z0 + z1) / 2; } c.tris = c.idx.length / 3; }
    const placed = [];
    for (let k = 0; k < P.n; k++) { const c = clumps[Math.floor(rnd() * clumps.length)], a = rnd() * 6.283, r = Math.sqrt(rnd()) * P.r, s = P.sc[0] + rnd() * (P.sc[1] - P.sc[0]);
      placed.push({ d: xform(c, s, rnd() * 6.283, Math.cos(a) * r, Math.sin(a) * r), s, tris: c.tris }); }
    const byM = list => { const m = new Map(); for (const d of list) { if (!m.has(d.mat)) m.set(d.mat, []); m.get(d.mat).push(d); } return [...m.values()].map(concat); };
    parts0 = byM(placed.map(p => p.d));
    // LOD1: keep the biggest clumps up to the budget (cards stay intact)
    const big = placed.slice().sort((a, b) => b.s - a.s); const keep = []; let t = 0; for (const p of big) { if (t + p.tris > A.tris[1] && keep.length) continue; keep.push(p.d); t += p.tris; }
    lod1src = byM(keep);
    if (A.dry) for (const p of [...parts0, ...lod1src]) p.dry = true;
  } else {
    const doc = await load(A.src); const ps = [];
    for (const n of meshNodes(doc, A.nodes)) for (const p of n.getMesh().listPrimitives()) ps.push(primArrays(n, p));
    // centre on the base
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9; for (const d of ps) for (let i = 0; i < d.pos.length; i += 3) { x0 = Math.min(x0, d.pos[i]); x1 = Math.max(x1, d.pos[i]); z0 = Math.min(z0, d.pos[i + 2]); z1 = Math.max(z1, d.pos[i + 2]); y0 = Math.min(y0, d.pos[i + 1]); }
    // solid props: base at the 2nd percentile of height (a stray root / splinter below must not lift it)
    if (!A.cards) { const ys = []; for (const d of ps) for (let i = 1; i < d.pos.length; i += 3) ys.push(d.pos[i]); ys.sort((a, b) => a - b); y0 = ys[Math.floor(ys.length * 0.02)]; }
    for (const d of ps) for (let i = 0; i < d.pos.length; i += 3) { d.pos[i] -= (x0 + x1) / 2; d.pos[i + 1] -= y0; d.pos[i + 2] -= (z0 + z1) / 2; }
    // group by material
    const byMat = new Map(); for (const d of ps) { const k = d.mat; if (!byMat.has(k)) byMat.set(k, []); byMat.get(k).push(d); }
    parts0 = [...byMat.values()].map(concat);
  }
  const tot0 = parts0.reduce((s, d) => s + d.idx.length / 3, 0);
  const lods = [];
  for (let L = 0; L < 2; L++) {
    const src = L && lod1src ? lod1src : parts0, tot = src.reduce((s, d) => s + d.idx.length / 3, 0), out = [];
    for (const d0 of src) {
      const d = simplify(weld(d0), Math.max(40, Math.round(A.tris[L] * (d0.idx.length / 3) / tot)), !!A.cards, !!(A.patch || A.id === 'scrub'));
      const m = d0.mat, base = A.id;
      const alpha = A.alpha && m.getAlphaMode() !== 'OPAQUE' ? A.alpha : null;
      let mapT = m.getBaseColorTexture();
      if (d0.dry) { const f = join(SRC, 'ph_' + m.getName(), 'textures', m.getName() + '_dry_diff_rgba_1k.png'); mapT = { getImage: () => readFileSync(f) }; }
      const mn = (m.getName() || 'm').replace(/[^a-z0-9]+/gi, '_');
      const tex = { map: await texture(mapT, `${base}_${mn}_c`, alpha, { cut: A.cards }), nor: await texture(m.getNormalTexture(), `${base}_${mn}_n`), arm: await texture(m.getMetallicRoughnessTexture(), `${base}_${mn}_arm`) };
      out.push({ mat: mn, tex, cut: !!A.cards || m.getAlphaMode() !== 'OPAQUE', double: m.getDoubleSided() || !!A.cards, rough: m.getRoughnessFactor(), color: m.getBaseColorFactor().slice(0, 3),
        pos: bin.add(d.pos), nor: bin.add(d.nor), uv: bin.add(d.uv), idx: bin.add(d.idx), tris: d.idx.length / 3 });
    }
    lods.push(out);
  }
  let size = [0, 0, 0]; { let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const d of parts0) for (let i = 0; i < d.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], d.pos[i + k]); mx[k] = Math.max(mx[k], d.pos[i + k]); } size = mx.map((v, k) => +(v - mn[k]).toFixed(3)); }
  json.props[A.id] = { lods, size, cards: !!A.cards };
  report.push({ id: A.id, srcTris: tot0, lod0: lods[0].reduce((s, p) => s + p.tris, 0), lod1: lods[1].reduce((s, p) => s + p.tris, 0), size: size.join('x') });
}

for (const T of TUFTS) {
  const lods = [0, 1].map(L => { const d = tuftPatch(T, L);
    return [{ mat: 'blades', tex: { map: 'blades_c', nor: 'blades_n', arm: null }, flip: true, cut: true, double: true, rough: 0.85, color: [1, 1, 1], vcol: bin.add(d.col),
      pos: bin.add(d.pos), nor: bin.add(d.nor), uv: bin.add(d.uv), idx: bin.add(d.idx), tris: d.idx.length / 3 }]; });
  json.props[T.id] = { lods, size: [T.r * 2 + 0.3, T.h[1], T.r * 2 + 0.3], cards: true };
  report.push({ id: T.id, srcTris: 0, lod0: lods[0][0].tris, lod1: lods[1][0].tris, size: 'blades' });
}
writeFileSync(join(OUT, 'props.bin'), bin.buf()); writeFileSync(join(OUT, 'props.json'), JSON.stringify(json));
console.table(report); console.log('props.bin', (bin.off / 1e6).toFixed(2), 'MB');
