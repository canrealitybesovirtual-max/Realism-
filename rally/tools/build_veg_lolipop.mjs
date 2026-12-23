// LOLIPOP tree packs (Sketchfab, CC-BY 4.0; credits in docs/ASSETS.md) -> assets/veg/lolipop/
//   assets-src/veg/sf_lolipop_fir/fir_pack.glb     "Realistic fir trees pack (LODS, gameready)": 9 firs, LOD0-2 + LOD3 billboard
//   assets-src/veg/sf_lolipop_birch/birch_pack.glb "Five Birch trees pack (lowpoly, LODs)":      5 birches, LOD0-2
// Steps (node tools/build_veg_lolipop.mjs [prep|bake|pack|all], default all):
//   prep: one GLB per tree and LOD (<fir1..9|birch1..5>_lod<n>.glb): y up, metres (the packs are real scale),
//         origin on the ground at the trunk axis, branches / leaves alpha-TESTED (MASK 0.4, was BLEND), positions /
//         normals quantized (KHR_mesh_quantization, no decoder), per-vertex crown normal (_CROWN) and crown occlusion
//         (_SHADE) on the foliage, textures NOT embedded: every GLB points at the shared WebP atlases in tex/hi/
//         (EXT_texture_webp, relative URI), written once per atlas (hi = source resolution, lo = half).
//         Birch LOD2 bark is simplified (the pack's LOD2 bark is up to 4.7k triangles). Fir LOD3 = the pack's own
//         billboard cross (kept as a fallback; the game uses the baked octahedral impostor instead).
//   bake: headless Chromium (Playwright, --use-angle=swiftshader) renders tools/bake/lolipopbake.html: octahedral
//         (hemisphere) impostors from LOD0, 8 x 8 frames, albedo with crown occlusion + object normal with depth
//         (same layout as the PH trees in src/render/veg.js), into assets-src/veg/lolipop_bake/*.png.
//   pack: impostor PNGs -> premultiplied 2x downsample, colour dilated into empty texels -> WebP hi 1024 / lo 512.
// Writes assets/veg/lolipop/manifest.json (per tree: kind, height, crown radius, trunk radius at 1.3 m, tris per LOD,
// files, crown profile, impostor frame data, billboard info).
// Needs the static server on http://localhost:8811/ (serving rally/) for the bake step.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const H = dirname(fileURLToPath(import.meta.url)), ROOT = join(H, '..'), SRC = join(ROOT, 'assets-src', 'veg'), OUT = join(ROOT, 'assets', 'veg', 'lolipop');
const BAKE = join(SRC, 'lolipop_bake');
for (const d of [OUT, join(OUT, 'tex', 'hi'), join(OUT, 'tex', 'lo'), BAKE]) mkdirSync(d, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const IMP_N = 8, IMP_FRAME = 128, CUTOFF = 0.4;   // impostor frames per side, final frame px (hi; baked at 2x)

const PACKS = {
  fir: {
    src: 'sf_lolipop_fir/fir_pack.glb', title: 'Realistic fir trees pack (LODS, gameready)', author: 'LOLIPOP', authorUrl: 'https://sketchfab.com/lolipop_1707',
    url: 'https://sketchfab.com/3d-models/realistic-fir-trees-pack-lods-gameready-f58e8b6d733e4b0586e5b7db847b89e7',
    // LOD node "Christmas tree[_N]_LOD<l>" -> tree N (1 when no suffix)
    lodOf: n => { const m = /^Christmas tree(?:_(\d))?_LOD(\d)$/.exec(n); return m && { tree: +(m[1] || 1), lod: +m[2] }; },
    role: mat => /Bark/.test(mat) ? 'bark' : /Brunch/.test(mat) ? 'leaf' : /Billboard/.test(mat) ? 'bb' : null,
  },
  birch: {
    src: 'sf_lolipop_birch/birch_pack.glb', title: 'Five Birch trees pack (lowpoly, LODs)', author: 'LOLIPOP', authorUrl: 'https://sketchfab.com/lolipop_1707',
    url: 'https://sketchfab.com/3d-models/five-birch-trees-pack-lowpoly-lods-08fe5117138e4fdaa7ca440ef1201e07',
    lodOf: n => { const m = /^Birch(?:_(\d))?(?:_LOD(\d))?$/.exec(n); return m && { tree: +(m[1] || 1), lod: +(m[2] || 0) }; },
    role: mat => /bark/.test(mat) ? 'bark' : /Atlas/.test(mat) ? 'leaf' : null,
  },
};
const credit = P => `"${P.title}" by ${P.author} (${P.authorUrl}), ${P.url}, CC BY 4.0`;

// ---------- small helpers ----------
const pct = (a, p) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const nrm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const triCount = prims => prims.reduce((s, p) => s + p.idx.length / 3, 0);
function crownProfile(pos) {
  const n = pos.length / 3; let y0 = 1e9, y1 = -1e9; for (let i = 0; i < n; i++) { const y = pos[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const B = 16, bins = Array.from({ length: B }, () => []);
  for (let i = 0; i < n; i++) { const y = pos[i * 3 + 1]; const b = Math.min(B - 1, Math.max(0, Math.floor((y - y0) / (y1 - y0 + 1e-6) * B))); bins[b].push(Math.hypot(pos[i * 3], pos[i * 3 + 2])); }
  const R = bins.map(a => pct(a, 0.95));
  for (let i = 0; i < B; i++) if (!R[i]) R[i] = R[i - 1] || 0.3;
  for (let k = 0; k < 2; k++) for (let i = 1; i < B - 1; i++) R[i] = Math.max(R[i], (R[i - 1] + R[i + 1]) * 0.45);
  return { y0: +y0.toFixed(3), y1: +y1.toFixed(3), B, R: R.map(r => +r.toFixed(3)) };
}
function crownR(cp, y) { const f = Math.min(cp.B - 1.001, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0) * cp.B - 0.5)), i = Math.floor(f), t = f - i; return Math.max(0.25, cp.R[i] * (1 - t) + cp.R[Math.min(cp.B - 1, i + 1)] * t); }
// occlusion inside the crown: deeper (toward the trunk) and lower = darker (same model as tools/build_trees.mjs)
function crownShade(cp, x, y, z) {
  const R = crownR(cp, y), depth = Math.min(1, Math.max(0, 1 - Math.hypot(x, z) / R)), hf = Math.min(1, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0)));
  return Math.max(0.3, Math.min(1, 1.02 - 0.62 * Math.pow(depth, 1.3) - 0.22 * (1 - hf)));
}
function crownNormal(cp, x, y, z) { const R = crownR(cp, y), hf = Math.min(1, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0))); return nrm([x / R, 0.25 + 0.55 * hf, z / R]); }
// weld by position + uv so the simplifier sees connected surfaces, then simplify (seams locked first)
function weldPrim(d) {
  const key = new Map(), n = d.pos.length / 3, remap = new Uint32Array(n); let m = 0; const keep = [];
  for (let v = 0; v < n; v++) { const k = `${Math.round(d.pos[v * 3] * 2000)},${Math.round(d.pos[v * 3 + 1] * 2000)},${Math.round(d.pos[v * 3 + 2] * 2000)},${Math.round(d.uv[v * 2] * 1024)},${Math.round(d.uv[v * 2 + 1] * 1024)}`;
    let r = key.get(k); if (r === undefined) { r = m++; key.set(k, r); keep.push(v); } remap[v] = r; }
  const pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), uv = new Float32Array(m * 2);
  keep.forEach((v, i) => { pos.set(d.pos.subarray(v * 3, v * 3 + 3), i * 3); nor.set(d.nor.subarray(v * 3, v * 3 + 3), i * 3); uv.set(d.uv.subarray(v * 2, v * 2 + 2), i * 2); });
  return { ...d, pos, nor, uv, idx: d.idx.map(v => remap[v]) };
}
function compact(d) {
  const map = new Int32Array(d.pos.length / 3).fill(-1); let n = 0; const idx = new Uint32Array(d.idx.length);
  for (let i = 0; i < d.idx.length; i++) { const v = d.idx[i]; if (map[v] < 0) map[v] = n++; idx[i] = map[v]; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let v = 0; v < map.length; v++) { const k = map[v]; if (k < 0) continue; pos.set(d.pos.subarray(v * 3, v * 3 + 3), k * 3); nor.set(d.nor.subarray(v * 3, v * 3 + 3), k * 3); uv.set(d.uv.subarray(v * 2, v * 2 + 2), k * 2); }
  return { ...d, pos, nor, uv, idx };
}
function simplifyPrim(d0, target) {
  if (d0.idx.length / 3 <= target) return d0;
  const d = weldPrim(d0);
  // attribute-aware (uv weight 1, normal 0.5): keeps bark UV seams and silhouettes
  const attr = new Float32Array((d.pos.length / 3) * 5); for (let v = 0; v < d.pos.length / 3; v++) { attr.set(d.uv.subarray(v * 2, v * 2 + 2), v * 5); attr.set(d.nor.subarray(v * 3, v * 3 + 3), v * 5 + 2); }
  let [out] = MeshoptSimplifier.simplifyWithAttributes(d.idx, d.pos, 3, attr, 5, [1, 1, 0.5, 0.5, 0.5], null, Math.floor(target * 3), 0.02, ['LockBorder']);
  if (out.length / 3 > target * 1.3) [out] = MeshoptSimplifier.simplifyWithAttributes(d.idx, d.pos, 3, attr, 5, [1, 1, 0.5, 0.5, 0.5], null, Math.floor(target * 3), 0.08, []);
  return compact({ ...d, idx: out });
}
// trunk radius at height h: cut the bark with horizontal planes from the ground up, cluster the cut points
// (points closer than ~1/5 of the ring circumference joined), keep the ring-shaped clusters and follow the biggest one near the trunk axis from the plane
// below (trunks lean; branches / leaf cards also cut the plane). Radius = mean distance of the ring's points.
function cutPts(prims, h) {
  const pts = [];
  for (const p of prims) for (let t = 0; t < p.idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = p.idx[t + e], b = p.idx[t + (e + 1) % 3], ya = p.pos[a * 3 + 1], yb = p.pos[b * 3 + 1];
    if ((ya - h) * (yb - h) > 0 || ya === yb) continue; const f = (h - ya) / (yb - ya);
    pts.push([p.pos[a * 3] + (p.pos[b * 3] - p.pos[a * 3]) * f, p.pos[a * 3 + 2] + (p.pos[b * 3 + 2] - p.pos[a * 3 + 2]) * f]);
  }
  return pts;
}
function rings(pts, eps) {
  const n = pts.length, par = Int32Array.from({ length: n }, (_, i) => i), find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < eps) par[find(j)] = find(i);
  const groups = new Map(); pts.forEach((q, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(q); });
  const out = [];
  for (const g of groups.values()) { if (g.length < 5) continue;
    const cx = g.reduce((s, q) => s + q[0], 0) / g.length, cz = g.reduce((s, q) => s + q[1], 0) / g.length, d = g.map(([x, z]) => Math.hypot(x - cx, z - cz));
    const m = d.reduce((s, v) => s + v, 0) / d.length, sd = Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / d.length);
    if (m > 0.008 && m < 0.8 && sd / m < 0.35) out.push({ cx, cz, r: m, n: g.length }); }
  return out;
}
// returns { base: [x, z] trunk centre, r: radius at h }; seed = biggest ring 0.2-0.8 m up, then followed upward
// (nearest ring at least half as big as the one below)
function trunkRing(prims, y0, h) {
  const at = y => { const pts = cutPts(prims, y0 + y); return [0.04, 0.08, 0.13].flatMap(eps => rings(pts, eps)); };
  const seed = [0.2, 0.3, 0.5, 0.8].flatMap(at).filter(q => q.r < 0.7 && q.n >= 7).sort((a, b) => b.r - a.r)[0];
  if (!seed) return null;
  let cur = seed;
  for (const y of [0.55, 0.8, 1.05, h].filter(v => v <= h)) {
    const nx = at(y).filter(q => q.r > cur.r * 0.5 && q.r < cur.r * 1.6).sort((a, b) => Math.hypot(a.cx - cur.cx, a.cz - cur.cz) - Math.hypot(b.cx - cur.cx, b.cz - cur.cz))[0];
    if (nx && Math.hypot(nx.cx - cur.cx, nx.cz - cur.cz) < Math.max(0.3, cur.r * 2)) cur = nx;
  }
  return { base: [seed.cx, seed.cz], r: cur.r };
}
async function rawRGBA(png) { const { data, info } = await sharp(Buffer.from(png)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; }
// push colour into uncovered texels so mipmaps / filtering never mix in the background (alpha-tested atlases)
function dilate(px, w, h, iters = 32) {
  const has = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) has[i] = px[i * 4 + 3] > 20 ? 1 : 0;
  const rgb = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = px[i * 4 + k];
  for (let it = 0; it < iters; it++) { const nh = has.slice(); let any = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (has[i]) continue; let r = 0, g = 0, b = 0, c = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const j = yy * w + xx; if (!has[j]) continue; r += rgb[j * 3]; g += rgb[j * 3 + 1]; b += rgb[j * 3 + 2]; c++; }
      if (c) { rgb[i * 3] = r / c; rgb[i * 3 + 1] = g / c; rgb[i * 3 + 2] = b / c; nh[i] = 1; any = 1; } }
    has.set(nh); if (!any) break; }
  let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < w * h; i++) if (has[i]) { r += rgb[i * 3]; g += rgb[i * 3 + 1]; b += rgb[i * 3 + 2]; c++; }
  for (let i = 0; i < w * h; i++) { if (!has[i]) { rgb[i * 3] = r / c; rgb[i * 3 + 1] = g / c; rgb[i * 3 + 2] = b / c; } for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.round(rgb[i * 3 + k]); }
}
// one shared atlas -> tex/hi (source resolution) + tex/lo (half), WebP
const TEXOUT = {};
async function texOut(png, name, { alpha = false, normal = false } = {}) {
  if (TEXOUT[name]) return TEXOUT[name];
  const { data, w, h } = await rawRGBA(png);
  if (alpha) dilate(data, w, h); else for (let i = 0; i < w * h; i++) data[i * 4 + 3] = 255;
  for (const [q, s] of [['hi', 1], ['lo', 2]]) {
    await sharp(data, { raw: { width: w, height: h, channels: 4 } }).resize(Math.round(w / s), Math.round(h / s), { kernel: 'lanczos3' })
      .webp(alpha ? { quality: 90, alphaQuality: 100, smartSubsample: true } : { quality: normal ? 92 : 88 }).toFile(join(OUT, 'tex', q, name + '.webp'));
  }
  return (TEXOUT[name] = { name, w, h });
}

// ---------- read a pack ----------
async function readPack(sp) {
  const P = PACKS[sp], doc = await io.read(join(SRC, P.src)), root = doc.getRoot(), texs = root.listTextures();
  const trees = new Map();
  for (const n of root.listNodes()) {
    const id = P.lodOf(n.getName()); if (!id) continue;
    const meshNodes = n.listChildren().filter(c => c.getMesh());
    if (!trees.has(id.tree)) trees.set(id.tree, { n: id.tree, lods: [] });
    trees.get(id.tree).lods[id.lod] = meshNodes;
  }
  return { P, doc, texs, trees: [...trees.values()].sort((a, b) => a.n - b.n) };
}
// primitive -> world-space arrays (the LOD0 mesh node's world matrix for every LOD: all LODs of a tree share
// local coordinates, the pack just lays the LOD nodes out side by side)
function primWorld(prim, M) {
  const pa = prim.getAttribute('POSITION'), na = prim.getAttribute('NORMAL'), ua = prim.getAttribute('TEXCOORD_0'), n = pa.getCount();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = [0, 0, 0], t = [0, 0];
  for (let i = 0; i < n; i++) {
    pa.getElement(i, v); for (let r = 0; r < 3; r++) pos[i * 3 + r] = M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r];
    na.getElement(i, v); const w = nrm([0, 1, 2].map(r => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2])); nor.set(w, i * 3);
    ua.getElement(i, t); uv[i * 2] = t[0]; uv[i * 2 + 1] = t[1];
  }
  const idx = prim.getIndices() ? Uint32Array.from(prim.getIndices().getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
  // the source mirrors once (det < 0): keep front faces outward
  const det = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]);
  if (det < 0) for (let i = 0; i < idx.length; i += 3) { const a = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = a; }
  return { pos, nor, uv, idx };
}

// ---------- GLB writer: geometry quantized, textures referenced (not embedded) ----------
const PH_WEBP = await sharp({ create: { width: 1, height: 1, channels: 3, background: '#808080' } }).webp().toBuffer();
async function writeGLB(file, prims, mats, extras) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), node = doc.createNode('tree'), mesh = doc.createMesh('tree');
  doc.createExtension(EXTTextureWebP).setRequired(true); doc.createExtension(KHRMeshQuantization).setRequired(true);
  const texRefs = [], gm = {};
  const tex = name => { const t = doc.createTexture(name).setImage(PH_WEBP).setMimeType('image/webp').setURI(name + '.webp'); texRefs.push(name); return t; };
  for (const [role, m] of Object.entries(mats)) {
    const mm = doc.createMaterial(role).setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(m.rough)
      .setBaseColorTexture(tex(m.c)).setNormalTexture(tex(m.n));
    if (m.cut) mm.setAlphaMode('MASK').setAlphaCutoff(CUTOFF);
    gm[role] = mm;
  }
  for (const p of prims) {
    const acc = (a, type) => doc.createAccessor().setArray(a).setType(type).setBuffer(buf);
    const pr = doc.createPrimitive().setMaterial(gm[p.role]).setIndices(acc(p.pos.length / 3 < 65536 ? Uint16Array.from(p.idx) : p.idx, 'SCALAR'))
      .setAttribute('POSITION', acc(p.pos, 'VEC3')).setAttribute('NORMAL', acc(p.nor, 'VEC3')).setAttribute('TEXCOORD_0', acc(p.uv, 'VEC2'));
    if (p.crown) pr.setAttribute('_CROWN', acc(p.crown, 'VEC3')).setAttribute('_SHADE', acc(p.shade, 'SCALAR'));
    mesh.addPrimitive(pr);
  }
  scene.addChild(node.setMesh(mesh));
  doc.getRoot().getAsset().extras = extras;
  await doc.transform(quantize({ pattern: /^(POSITION|NORMAL|TEXCOORD_0)$/, quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
  // swap the embedded placeholders for relative URIs to the shared atlases (tex/hi/<name>.webp)
  const glb = await io.writeBinary(doc), dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jl = dv.getUint32(12, true), json = JSON.parse(Buffer.from(glb.subarray(20, 20 + jl)).toString('utf8')), binChunk = glb.subarray(20 + jl);
  json.images.forEach((im, i) => { delete im.bufferView; delete im.mimeType; im.uri = 'tex/hi/' + texRefs[i] + '.webp'; im.name = texRefs[i]; });
  let js = Buffer.from(JSON.stringify(json), 'utf8'); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + binChunk.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  writeFileSync(file, Buffer.concat([head, js, binChunk]));
  return statSync(file).size;
}

// ================= prep =================
async function prep() {
  const manifest = { version: 1, imp: { n: IMP_N, frame: IMP_FRAME }, cutoff: CUTOFF, tex: { hi: 'source resolution (1024 max)', lo: 'half' }, sources: {}, trees: {} };
  for (const sp of ['fir', 'birch']) {
    const { P, texs, trees } = await readPack(sp);
    manifest.sources[sp] = { title: P.title, author: P.author, authorUrl: P.authorUrl, url: P.url, license: 'CC-BY-4.0', credit: credit(P) };
    // shared atlases (one per material across the whole pack)
    const firstMat = role => trees[0].lods[0].map(n => n.getMesh().listPrimitives()[0].getMaterial()).find(m => P.role(m.getName()) === role);
    const mats = {};
    for (const role of ['bark', 'leaf']) {
      const m = firstMat(role), base = `${sp}_${role === 'bark' ? 'bark' : sp === 'fir' ? 'needles' : 'leaves'}`;
      await texOut(m.getBaseColorTexture().getImage(), base + '_c', { alpha: role === 'leaf' });
      await texOut(m.getNormalTexture().getImage(), base + '_n', { normal: true });
      const own = role === 'leaf' ? sp + '_sprays' : base;   // the game wears the redrawn sprays of tools/build_spray_cards.mjs (run it after this; it reads the pack's)
      mats[role] = { c: own + '_c', n: own + '_n', rough: role === 'bark' ? 0.92 : 0.82, cut: role === 'leaf' };
    }
    for (const T of trees) {
      const id = sp + T.n, M0 = T.lods[0][0].getWorldMatrix();
      // world arrays per LOD
      const lods = T.lods.map(nodes => nodes.flatMap(n => n.getMesh().listPrimitives().map(p => ({ role: P.role(p.getMaterial().getName()), mat: p.getMaterial(), ...primWorld(p, M0) }))));
      // origin: ground at the lowest point, x / z on the trunk axis 0.3 m up; trunk radius at 1.3 m (breast height)
      const all0 = lods[0]; let ymin = 1e9, ymax = -1e9; for (const p of all0) for (let i = 1; i < p.pos.length; i += 3) { ymin = Math.min(ymin, p.pos[i]); ymax = Math.max(ymax, p.pos[i]); }
      const trunkAt = Math.min(1.3, (ymax - ymin) * 0.15), tr = trunkRing(all0.filter(p => p.role === 'bark' || sp === 'birch'), ymin, trunkAt);
      if (!tr) console.warn(id, 'no trunk ring found: origin at the median of the lowest 0.5 m');
      let off; if (tr) off = [-tr.base[0], -ymin, -tr.base[1]];
      else { const bx = [], bz = []; for (const p of all0) for (let i = 0; i < p.pos.length; i += 3) if (p.pos[i + 1] < ymin + 0.5) { bx.push(p.pos[i]); bz.push(p.pos[i + 2]); } off = [-pct(bx, 0.5), -ymin, -pct(bz, 0.5)]; }
      const trunkR = tr ? tr.r : 0;
      for (const L of lods) for (const p of L) for (let i = 0; i < p.pos.length; i += 3) { p.pos[i] += off[0]; p.pos[i + 1] += off[1]; p.pos[i + 2] += off[2]; }
      // measurements (LOD0)
      let height = 0, radius = 0; const leafPos = [];
      for (const p of all0) for (let i = 0; i < p.pos.length; i += 3) { height = Math.max(height, p.pos[i + 1]); radius = Math.max(radius, Math.hypot(p.pos[i], p.pos[i + 2])); if (p.role === 'leaf') leafPos.push(p.pos[i], p.pos[i + 1], p.pos[i + 2]); }
      const cp = crownProfile(Float32Array.from(leafPos));
      const crownRad = pct(Array.from({ length: leafPos.length / 3 }, (_, i) => Math.hypot(leafPos[i * 3], leafPos[i * 3 + 2])), 0.95);
      const small = height < 2.5;
      // crown attributes on foliage, birch LOD2 bark simplified
      for (const [L, prims] of lods.entries()) for (const p of prims) {
        if (p.role === 'leaf') {
          const n = p.pos.length / 3; p.crown = new Float32Array(n * 3); p.shade = new Float32Array(n);
          for (let i = 0; i < n; i++) { const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2]; p.crown.set(crownNormal(cp, x, y, z), i * 3); p.shade[i] = crownShade(cp, x, y, z);
            // birch atlas: the lower trunk and the boughs use the two bark tiles of the leaf atlas (top-left, bottom-right
            // quadrants): no crown occlusion / crown normal there (it would blacken the trunk)
            const u = p.uv[i * 2], v = p.uv[i * 2 + 1];
            if (sp === 'birch' && ((u < 0.5 && v < 0.5) || (u > 0.44 && v > 0.5))) { p.crown.set(p.nor.subarray(i * 3, i * 3 + 3), i * 3); p.shade[i] = 0.97; } }
        }
        if (sp === 'birch' && L === 2 && p.role === 'bark') Object.assign(p, simplifyPrim(p, 1400));
      }
      const files = [], tris = [], kb = [];
      const extras = { source: credit(P), changes: 'split from the pack per tree and LOD, origin at the trunk base, branches alpha-tested instead of blended, crown normal / occlusion attributes, quantized, textures to shared WebP atlases' };
      for (const [L, prims] of lods.entries()) {
        const file = `${id}_lod${L}.glb`;
        let useMats = mats, ps = prims;
        if (prims.some(p => p.role === 'bb')) {
          // fir LOD3: the pack's billboard cross with its own (per tree) billboard atlas
          const m = prims.find(p => p.role === 'bb').mat, bn = `${id}_bb`;
          await texOut(m.getBaseColorTexture().getImage(), bn + '_c', { alpha: true }); await texOut(m.getNormalTexture().getImage(), bn + '_n', { normal: true });
          useMats = { bb: { c: bn + '_c', n: bn + '_n', rough: 0.85, cut: true } };
        }
        kb.push(Math.round(await writeGLB(join(OUT, file), ps.map(p => ({ ...p })), useMats, { ...extras, lod: L })) / 1024);
        files.push(file); tris.push(triCount(prims));
      }
      manifest.trees[id] = {
        kind: sp, small, height: +height.toFixed(2), radius: +radius.toFixed(2), crownR: +crownRad.toFixed(2), trunkR: +trunkR.toFixed(3),
        trunkAt: +trunkAt.toFixed(2), tris, files, kb: kb.map(v => +v.toFixed(0)), crown: cp,
        mats: Object.fromEntries(Object.entries(mats).map(([k, m]) => [k, { c: m.c, n: m.n, rough: m.rough, cut: m.cut }])),
        billboard: lods[3] ? { file: files[3], c: `${id}_bb_c`, n: `${id}_bb_n`, tris: tris[3], note: 'pack billboard: 4 side views + top, 512 px (256 small trees); fallback only' } : null,
        imp: small ? null : { c: `imp_${id}_c`, n: `imp_${id}_n`, n_: IMP_N, R: +(Math.hypot(height / 2, radius) * 1.02).toFixed(3), cy: +(height / 2).toFixed(3) },
      };
      console.log(id, 'h', height.toFixed(2), 'r', radius.toFixed(2), 'crownR', crownRad.toFixed(2), 'trunkR@1.3', trunkR.toFixed(3), 'tris', tris.join(' / '), 'KB', kb.map(v => v.toFixed(0)).join(' / '));
    }
  }
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
}

// ================= bake (headless Chromium) =================
async function bake() {
  const { chromium } = createRequire((process.env.PW_ROOT || '/opt/node22/lib/node_modules') + '/')('playwright');
  const man = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage(); page.on('pageerror', e => console.error('pageerror', e.message)); page.on('console', m => m.type() === 'error' && console.error('console', m.text()));
  await page.goto('http://localhost:8811/tools/bake/lolipopbake.html'); await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  for (const [id, t] of Object.entries(man.trees)) {
    if (!t.imp) continue;
    const S = IMP_FRAME * 2, r = await page.evaluate(([f, tr, N, S]) => window.bakeImp(f, tr, N, S), [`../../assets/veg/lolipop/${t.files[0]}`, t, IMP_N, S]);
    const W = IMP_N * S;
    for (const pass of ['c', 'n']) {
      const raw = Buffer.from(r[pass], 'base64'), flip = Buffer.alloc(raw.length), row = W * 4;   // readPixels rows are bottom-up
      for (let y = 0; y < W; y++) raw.copy(flip, (W - 1 - y) * row, y * row, (y + 1) * row);
      await sharp(flip, { raw: { width: W, height: W, channels: 4 } }).png().toFile(join(BAKE, `imp_${id}_${pass}.png`));
    }
    console.log('baked', id);
  }
  await browser.close();
}

// ================= pack impostors =================
async function packImp(name) {
  const rd = async f => { const { data, info } = await sharp(f).raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height }; };
  const C = await rd(join(BAKE, name + '_c.png')), N = await rd(join(BAKE, name + '_n.png'));
  const W = C.w / 2, Hh = C.h / 2, out = Buffer.alloc(W * Hh * 4), on = Buffer.alloc(W * Hh * 4), lin = v => Math.pow(v / 255, 2.2);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, al = 0, nr = 0, ng = 0, nb = 0, dd = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const j = ((y * 2 + dy) * C.w + x * 2 + dx) * 4, aa = C.d[j + 3] / 255;
      r += lin(C.d[j]) * aa; g += lin(C.d[j + 1]) * aa; b += lin(C.d[j + 2]) * aa; al += aa;
      nr += (N.d[j] / 255 * 2 - 1) * aa; ng += (N.d[j + 1] / 255 * 2 - 1) * aa; nb += (N.d[j + 2] / 255 * 2 - 1) * aa; dd += N.d[j + 3] / 255 * aa; }
    const i = (y * W + x) * 4; out[i + 3] = Math.round(al / 4 * 255); on[i + 3] = 255;
    if (al > 0) { out[i] = Math.round(Math.pow(r / al, 1 / 2.2) * 255); out[i + 1] = Math.round(Math.pow(g / al, 1 / 2.2) * 255); out[i + 2] = Math.round(Math.pow(b / al, 1 / 2.2) * 255);
      const l = Math.hypot(nr, ng, nb) || 1; on[i] = Math.round((nr / l * 0.5 + 0.5) * 255); on[i + 1] = Math.round((ng / l * 0.5 + 0.5) * 255); on[i + 2] = Math.round((nb / l * 0.5 + 0.5) * 255); on[i + 3] = Math.round(dd / al * 255); }
  }
  // normal atlas carries depth in alpha: dilate rgb with the colour coverage as the mask
  const nm = Buffer.from(on); for (let i = 0; i < W * Hh; i++) nm[i * 4 + 3] = out[i * 4 + 3];
  dilate(out, W, Hh); dilate(nm, W, Hh); for (let i = 0; i < W * Hh; i++) for (let k = 0; k < 3; k++) on[i * 4 + k] = nm[i * 4 + k];
  for (const [q, s] of [['hi', 1], ['lo', 2]]) {
    await sharp(out, { raw: { width: W, height: Hh, channels: 4 } }).resize(W / s, Hh / s, { kernel: 'lanczos3' }).webp({ quality: 90, alphaQuality: 100, smartSubsample: true }).toFile(join(OUT, 'tex', q, name + '_c.webp'));
    await sharp(on, { raw: { width: W, height: Hh, channels: 4 } }).resize(W / s, Hh / s, { kernel: 'lanczos3' }).webp({ quality: 92, alphaQuality: 100 }).toFile(join(OUT, 'tex', q, name + '_n.webp'));
  }
  console.log('packed', name, W + 'x' + Hh);
}
async function pack() {
  const man = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
  for (const [id, t] of Object.entries(man.trees)) if (t.imp && existsSync(join(BAKE, `imp_${id}_c.png`))) await packImp(`imp_${id}`);
}

const cmd = process.argv[2] || 'all';
if (cmd === 'prep' || cmd === 'all') await prep();
if (cmd === 'bake' || cmd === 'all') await bake();
if (cmd === 'pack' || cmd === 'all') await pack();
