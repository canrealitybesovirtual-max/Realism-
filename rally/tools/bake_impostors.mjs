// Tree impostor atlases (src/render/veg.js far band): node tools/bake_impostors.mjs [name ...]   (no browser, ~250 MB)
// Reads the shipped LOD0 models (assets/veg/trees.*, assets/veg/lolipop/*_lod0.glb) and writes assets/veg/tex/imp/, and the
// same trees for the snow stages (snow pads on the boughs, bare birches) into assets/veg/tex/imp/winter/:
//   <name>_c.webp  768 px: graded albedo (src/render/treelook.js, so an impostor has the colours of its model) with the
//                  crown occlusion in it; alpha: coverage, not a cut-out (the shader cuts needles / leaves into it)
//   <name>_n.webp  384 px: tree-space normal; alpha: smoothed depth toward the viewer (the shader turns the crown with it)
//   detail.webp    tiling needles / spruce twigs / leaves in R, G, B at their true size (3.2 m tile): how far in front a
//                  stroke lies, evenly distributed (0: gap between them)
//   imp.json       atlas layout and the size of every tree
// Atlas: 6 x 3 cells of 128 x 256 px fitted to the tree (radius x height): 12 azimuths seen level, then 6 from 35 deg above
// (from a car, a tree 40 m away or more is seen nearly level; the shader turns a frame to the exact view).
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFileSync, writeFileSync, mkdirSync, openSync, readSync, closeSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leafGrade, barkGrade, footGrade, depthGrade, isFoot, clump, skyLoad, snowNoise, snowDepth, snowCover, snowGrade, snowOver } from '../src/render/treelook.js';
import { birchCrown, birchFeet, addPart, thinTwigs } from '../src/render/treetrunk.js';
import { firModel, snowRidge } from '../src/render/fir.js';
sharp.cache(false); sharp.concurrency(1);
const VEG = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'veg'), OUT = join(VEG, 'tex', 'imp'), WIN = join(OUT, 'winter'); mkdirSync(WIN, { recursive: true });
const COLS = 6, ROWS = 3, CW = 128, CH = 256, SS = 4, W = COLS * CW, H = ROWS * CH, SW = CW * SS, SH = CH * SS, MX = 1.04, MY = 1.03;
const FRAMES = [[0, 12], [35, 6]];   // [elevation deg, azimuths]
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
const toS = x => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * Math.max(0, x) ** (1 / 2.4) - 0.055));
const texs = new Map();
// colour textures reduced to about the size of a bake sample (point sampling the full scan would only add noise)
async function tex(file, div = 1) {
  const key = file + div; if (!texs.has(key)) { const im = sharp(file), m = await im.metadata(); const { data, info } = await im.ensureAlpha().resize(m.width / div, m.height / div).raw().toBuffer({ resolveWithObject: true }); texs.set(key, { d: data, w: info.width, h: info.height }); }
  return texs.get(key);
}

// ---------- models: parts { pos, nor, uv, idx, crown?, shade?, file, div, flip, leaf: species | null, bark: species, uv2?, old? (the birches' foot) }
// cut: alpha range of the coverage, fade: cards fade edge-on, both as in the model's shader; pad: atlas with the height of the snow on it in winter
function phParts(T, id) {
  const t = T.trees[id], fd = openSync(join(VEG, 'trees.bin')), rd = (A, [o, n]) => { const b = Buffer.alloc(n * 4); readSync(fd, b, 0, n * 4, o); return new A(b.buffer, b.byteOffset, n); };
  const L = t.lods[0], geo = p => ({ pos: rd(Float32Array, p.pos), nor: rd(Float32Array, p.nor), uv: rd(Float32Array, p.uv), idx: rd(Uint32Array, p.idx) });
  const sp = id === 'snag' ? 'snag' : 'pine', out = [{ ...geo(L.wood), file: join(VEG, 'tex/hi', L.wood.tex.diff + '.webp'), div: 4, bark: sp }], c = L.cardsHi || L.cards;
  if (c) out.push({ ...geo(c), crown: rd(Float32Array, c.crown), shade: rd(Float32Array, c.shade), file: join(VEG, 'tex/hi/cards_c.webp'), div: 2, flip: true, leaf: sp, bark: sp, cut: [0.17, 0.42], fade: true, pad: join(VEG, 'tex/hi/cards_n.webp') });
  closeSync(fd); return { parts: out, r: t.radius, h: t.height, sp };
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
async function lpParts(M, id, winter) {
  const t = M.trees[id];
  if (t.kind === 'fir') { const { bark, leaf } = firModel(id, t, 0), T = f => join(VEG, 'lolipop/tex/hi', f + '.webp');
    return { parts: [{ ...bark, file: join(VEG, 'tex/hi/fir_bark_diff.webp'), div: 4, bark: 'fir' }, { ...leaf, file: T(t.mats.leaf.c), div: 2, leaf: 'fir', bark: 'fir', cut: [0.22, 0.42], pad: T(t.mats.leaf.n) }], r: t.radius, h: t.height, sp: 'fir' }; }
  const doc = await io.read(join(VEG, 'lolipop', t.files[0])), parts = [], bare = winter;
  for (const node of doc.getRoot().listNodes()) for (const p of node.getMesh()?.listPrimitives() || []) {
    const m = node.getWorldMatrix(), get = (k, s) => { const a = p.getAttribute(k); if (!a) return null; const o = new Float32Array(a.getCount() * s), e = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); for (let j = 0; j < s; j++) o[i * s + j] = e[j]; } return o; };
    const pos = get('POSITION', 3), leaf = p.getMaterial().getName() === 'leaf';
    for (let i = 0; i < pos.length; i += 3) { const [x, y, z] = pos.subarray(i, i + 3); for (let j = 0; j < 3; j++) pos[i + j] = m[j] * x + m[4 + j] * y + m[8 + j] * z + m[12 + j]; }
    parts.push({ pos, nor: get('NORMAL', 3), uv: get('TEXCOORD_0', 2), idx: Uint32Array.from(p.getIndices().getArray()), crown: get('_CROWN', 3), shade: get('_SHADE', 1),
      file: join(VEG, `lolipop/tex/hi/${leaf && bare ? 'birch_winter_c' : t.mats[leaf ? 'leaf' : 'bark'].c}.webp`), div: bare && leaf ? 1 : 2,
      leaf: leaf ? (bare ? 'bare' : 'birch') : null, bark: 'birch', cut: bare ? [0.03, 0.9] : [0.22, 0.42] });
  }
  const B = parts.find(p => !p.leaf), F = parts.find(p => p.leaf);
  const twigs = birchCrown(F, B, isFoot, t), { foot, leafIdx } = birchFeet(B, F, isFoot); addPart(foot, twigs); F.idx = bare ? thinTwigs(F.pos, leafIdx) : leafIdx; parts.push({ ...B, ...foot, crown: null, shade: null, old: F.file, oldDiv: F.div });
  return { parts, r: t.radius, h: t.height, sp: 'birch' };
}

const IN = { pine: 0.5, fir: 0.6, birch: 0.5, snag: 0 };   // how much darker the wood is inside the crown (the models: shadow maps)

// ---------- one tree ----------
const old = (p, u, v) => { const T = p.t2, q = (Math.min(T.h - 1, v * T.h | 0) * T.w + Math.min(T.w - 1, u * T.w | 0)) * 4; return [LIN[T.d[q]], LIN[T.d[q + 1]], LIN[T.d[q + 2]]]; };
const Z = new Float32Array(SW * SH), TRI = new Int32Array(SW * SH), B1 = new Float32Array(SW * SH), B2 = new Float32Array(SW * SH);
async function bake(name, { parts, r, h, sp }, winter) {
  const rx = r * MX, hh = h / 2, n = parts.reduce((a, p) => a + p.idx.length / 3, 0);
  for (const p of parts) { p.t = await tex(p.file, p.div); if (p.old) p.t2 = await tex(p.old, p.oldDiv); if (winter && p.pad) { p.snow = await tex(p.pad, p.div); p.load = skyLoad(p.pos, p.idx); if (p.ridge) snowRidge(p, p.load); } }
  // triangle soup: part, vertex indices
  const TP = new Uint8Array(n), TV = new Uint32Array(n * 3); let k = 0;
  parts.forEach((p, pi) => { for (let i = 0; i < p.idx.length; i += 3, k++) { TP[k] = pi; TV.set(p.idx.slice(i, i + 3), k * 3); } });
  const col = new Float32Array(W * H * 3), cov = new Float32Array(W * H), nrm = new Float32Array(W * H * 3), dep = new Float32Array(W * H);
  let row0 = 0;
  for (const [elD, na] of FRAMES) {
    const e = elD * Math.PI / 180, ce = Math.cos(e), se = Math.sin(e), ry = (hh * ce + rx * se) * MY;
    for (let f = 0; f < na; f++) {
      const a = f / na * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), D = [sa * ce, se, ca * ce], X = [ca, 0, -sa], Y = [-sa * se, ce, -ca * se];   // to the viewer, right, up (Y = D x X)
      Z.fill(-1e9); TRI.fill(-1);
      const P = parts.map(p => { const o = new Float32Array(p.pos.length); for (let i = 0; i < o.length; i += 3) { const x = p.pos[i], y = p.pos[i + 1] - hh, z = p.pos[i + 2];
        o[i] = ((x * X[0] + z * X[2]) / rx * 0.5 + 0.5) * SW; o[i + 1] = (0.5 - (x * Y[0] + y * Y[1] + z * Y[2]) / ry * 0.5) * SH; o[i + 2] = x * D[0] + y * D[1] + z * D[2]; } return o; });
      for (let t = 0; t < n; t++) raster(t, P[TP[t]], parts[TP[t]], TV, D);
      shade(row0 + Math.floor(f / COLS), f % COLS, D);
    }
    row0 += na / COLS;
  }
  // depth of the snow at a point of a card
  function snowAt(p, i0, i1, i2, a, b, c, D, u, v) {
    const at = (A, s, q) => A[i0 * s + q] * a + A[i1 * s + q] * b + A[i2 * s + q] * c, nx = at(p.nor, 3, 0), ny = at(p.nor, 3, 1), nz = at(p.nor, 3, 2), l = (Math.hypot(nx, ny, nz) || 1) * (nx * D[0] + ny * D[1] + nz * D[2] < 0 ? -1 : 1);
    return snowDepth(at(p.load, 1, 0), snowNoise(at(p.pos, 3, 0), at(p.pos, 3, 1), at(p.pos, 3, 2)), p.snow.d[(Math.min(p.snow.h - 1, v * p.snow.h | 0) * p.snow.w + Math.min(p.snow.w - 1, u * p.snow.w | 0)) * 4 + 3] / 255, ny / l);
  }
  function raster(t, P, p, V, D) {
    const i0 = V[t * 3], i1 = V[t * 3 + 1], i2 = V[t * 3 + 2], ax = P[i0 * 3], ay = P[i0 * 3 + 1], bx = P[i1 * 3], by = P[i1 * 3 + 1], cx = P[i2 * 3], cy = P[i2 * 3 + 1];
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(det) < 1e-6) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(SW - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(SH - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    const az = P[i0 * 3 + 2], bz = P[i1 * 3 + 2], cz = P[i2 * 3 + 2], cut = p.leaf, T = p.t, uv = p.uv; let edge = 1;
    if (p.fade) { const N = p.nor, f = Math.min(1, Math.max(0, (Math.abs(N[i0 * 3] * D[0] + N[i0 * 3 + 1] * D[1] + N[i0 * 3 + 2] * D[2]) - 0.1) / 0.22)); edge = f * f * (3 - 2 * f); }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, b = (px * (cy - ay) - (cx - ax) * py) / det, c = ((bx - ax) * py - px * (by - ay)) / det; if (b < 0 || c < 0 || b + c > 1) continue;
      const z = az + (bz - az) * b + (cz - az) * c, o = y * SW + x; if (z <= Z[o]) continue;
      if (cut) {   // the game's alpha to coverage, one threshold per sample
        let u = uv[i0 * 2] * (1 - b - c) + uv[i1 * 2] * b + uv[i2 * 2] * c, v = uv[i0 * 2 + 1] * (1 - b - c) + uv[i1 * 2 + 1] * b + uv[i2 * 2 + 1] * c; if (p.flip) v = 1 - v;
        u -= Math.floor(u); v -= Math.floor(v); let al = T.d[(Math.min(T.h - 1, v * T.h | 0) * T.w + Math.min(T.w - 1, u * T.w | 0)) * 4 + 3] / 255 * edge;
        if (p.load) al = Math.max(al, snowCover(snowAt(p, i0, i1, i2, 1 - b - c, b, c, D, u, v)));
        const q = Math.imul(o ^ (t * 7919), 2654435761) >>> 24; if ((al - p.cut[0]) / p.cut[1] * 256 <= q) continue;
      }
      Z[o] = z; TRI[o] = t; B1[o] = b; B2[o] = c;
    }
  }
  function shade(cr, cc, D) {
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      // needles and wood are never averaged: their mix is a tan smear. A texel is wood only where wood fills most of it
      let w_ = 0, m_ = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const t = TRI[(y * SS + j) * SW + x * SS + i]; if (t < 0) continue; m_++; if (!parts[TP[t]].leaf) w_++; }
      const wood = w_ > 0.5 * m_; let r_ = 0, g = 0, bl = 0, nx = 0, ny = 0, nz = 0, d = 0, m = 0;
      for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
        const o = (y * SS + j) * SW + x * SS + i, t = TRI[o]; if (t < 0) continue;
        const pi = TP[t], p = parts[pi]; if (!p.leaf !== wood) continue; const i0 = TV[t * 3], i1 = TV[t * 3 + 1], i2 = TV[t * 3 + 2], b = B1[o], c = B2[o], a = 1 - b - c;
        const at = (A, s, q) => A[i0 * s + q] * a + A[i1 * s + q] * b + A[i2 * s + q] * c;
        let u = at(p.uv, 2, 0), v = at(p.uv, 2, 1); if (p.flip) v = 1 - v; u -= Math.floor(u); v -= Math.floor(v);
        const T = p.t, q = (Math.min(T.h - 1, v * T.h | 0) * T.w + Math.min(T.w - 1, u * T.w | 0)) * 4, X = at(p.pos, 3, 0), Y = at(p.pos, 3, 1), Zz = at(p.pos, 3, 2);
        let C = [LIN[T.d[q]], LIN[T.d[q + 1]], LIN[T.d[q + 2]]], N = [at(p.nor, 3, 0), at(p.nor, 3, 1), at(p.nor, 3, 2)], l = Math.hypot(...N) || 1;
        if (N[0] * D[0] + N[1] * D[1] + N[2] * D[2] < 0) l = -l; N = N.map(w => w / l);   // double-sided: toward the viewer
        if (p.leaf) {
          const cl = clump(p.leaf, X, Y, Zz); C = depthGrade(leafGrade(p.leaf, C), at(p.shade, 1, 0), p.leaf).map((w, z) => w * cl[z]);
          const K = [at(p.crown, 3, 0), at(p.crown, 3, 1), at(p.crown, 3, 2)], kl = Math.hypot(...K) || 1; N = N.map((w, z) => w * 0.5 + K[z] / kl * 0.5);
          if (p.load) { const s = snowAt(p, i0, i1, i2, a, b, c, D, u, v), al = T.d[q + 3] / 255, k = 0.5 * snowOver(s, al); C = snowGrade(C, s, al); N = N.map((w, z) => w * (1 - k) + (z === 1 ? k : 0)); }
        } else C = barkGrade(p.bark, p.old ? footGrade(C, old(p, at(p.uv2, 2, 0), at(p.uv2, 2, 1)), at(p.uv2, 2, 0), at(p.uv2, 2, 1)) : C, Y).map(w => w * (1 - IN[p.bark] * Math.min(1, Math.max(0, (Y / h - 0.1) * 8))) * Math.min(1, 0.4 + Math.max(0, Y)));   // little light at the ground: the foot stands on it instead of ending in a pale edge
        if (winter && !p.leaf) { const up = Math.min(1, Math.max(0, (N[1] - 0.25) / 0.5)); C = C.map((w, z) => w + ([0.86, 0.88, 0.91][z] - w) * up * up * (3 - 2 * up) * 0.83); }   // snow on boughs of wood
        r_ += C[0]; g += C[1]; bl += C[2]; nx += N[0]; ny += N[1]; nz += N[2]; d += Z[o]; m++;
      }
      const o = (cr * CH + y) * W + cc * CW + x; if (!m) continue;
      cov[o] = m_ / (SS * SS); col[o * 3] = r_ / m; col[o * 3 + 1] = g / m; col[o * 3 + 2] = bl / m; dep[o] = d / m / rx; const l = Math.hypot(nx, ny, nz) || 1; nrm[o * 3] = nx / l; nrm[o * 3 + 1] = ny / l; nrm[o * 3 + 2] = nz / l;
    }
  }
  fill(col, 3, cov); fill(nrm, 3, cov); smoothDepth(dep, cov);
  const oc = Buffer.alloc(W * H * 4), on = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i++) { for (let c = 0; c < 3; c++) oc[i * 4 + c] = toS(col[i * 3 + c]); oc[i * 4 + 3] = Math.round(cov[i] * 255); }
  await sharp(oc, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, smartSubsample: true, exact: true, effort: 6 }).toFile(join(winter ? WIN : OUT, name + '_c.webp'));
  const w2 = W / 2, h2 = H / 2, n4 = Buffer.alloc(w2 * h2 * 4);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) for (let c = 0; c < 4; c++) { let s = 0; for (let q = 0; q < 4; q++) { const i = (y * 2 + (q >> 1)) * W + x * 2 + (q & 1); s += c < 3 ? nrm[i * 3 + c] : dep[i]; } n4[(y * w2 + x) * 4 + c] = Math.max(1, Math.min(255, Math.round((s / 8 + 0.5) * 255))); }
  await sharp(n4, { raw: { width: w2, height: h2, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, exact: true, effort: 6 }).toFile(join(winter ? WIN : OUT, name + '_n.webp'));
  let cs = 0, L = [0, 0, 0]; for (let i = 0; i < W * CH * 2; i++) if (cov[i] > 0.5) { cs++; for (let c = 0; c < 3; c++) L[c] += col[i * 3 + c]; }
  console.log(name, 'tris', n, 'cover', (cs / (W * CH * 2)).toFixed(2), 'mean albedo', L.map(x => (x / cs).toFixed(3)).join(' '));
  return { r: +rx.toFixed(3), h: +hh.toFixed(3), sp };
}
// colour of empty texels: the average of the covered ones around them (mips and filtering never pull in black), per cell
function fill(A, s, cov) {
  for (let cr = 0; cr < ROWS; cr++) for (let cc = 0; cc < COLS; cc++) {
    const lv = []; let w = CW, h = CH, a = new Float32Array(w * h * s), m = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (cr * CH + y) * W + cc * CW + x, q = y * w + x; m[q] = cov[o]; for (let c = 0; c < s; c++) a[q * s + c] = A[o * s + c] * cov[o]; }
    lv.push({ a, m, w, h });
    while (w > 1) { const w2 = w >> 1, h2 = h >> 1, b = new Float32Array(w2 * h2 * s), n = new Float32Array(w2 * h2); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (y >> 1) * w2 + (x >> 1); n[q] += m[y * w + x] / 4; for (let c = 0; c < s; c++) b[q * s + c] += a[(y * w + x) * s + c] / 4; } a = b; m = n; w = w2; h = h2; lv.push({ a, m, w, h }); }
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const o = (cr * CH + y) * W + cc * CW + x; if (cov[o] > 0) continue;
      for (let l = 1; l < lv.length; l++) { const L = lv[l], q = (y >> l) * L.w + (x >> l); if (L.m[q] < 1e-3 && l < lv.length - 1) continue; const k = 1 / Math.max(L.m[q], 1e-6); for (let c = 0; c < s; c++) A[o * s + c] = L.a[q * s + c] * k; break; } }
  }
}
// depth of the crown as a soft shape: 9 px box blur, twice, empty texels counting as the trunk's plane (depth 0), so the
// outline stays put when the shader turns the crown
function smoothDepth(d, cov) {
  const R = 4, t = new Float32Array(CW * CH), u = new Float32Array(CW * CH);
  for (let cr = 0; cr < ROWS; cr++) for (let cc = 0; cc < COLS; cc++) {
    const O = (x, y) => (cr * CH + y) * W + cc * CW + x;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) t[y * CW + x] = d[O(x, y)] * cov[O(x, y)];
    for (let p = 0; p < 2; p++) {
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { let s = 0; for (let k = -R; k <= R; k++) s += x + k >= 0 && x + k < CW ? t[y * CW + x + k] : 0; u[y * CW + x] = s / (2 * R + 1); }
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { let s = 0; for (let k = -R; k <= R; k++) s += y + k >= 0 && y + k < CH ? u[(y + k) * CW + x] : 0; t[y * CW + x] = s / (2 * R + 1); }
    }
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) d[O(x, y)] = t[y * CW + x];
  }
}

// ---------- needle / leaf detail: strokes painted back to front, then every channel equalised (ranks; equal values, the gaps, share one) ----------
async function detail() {
  const N = 512, S = 1024, out = Buffer.alloc(N * N * 3); let sd = 7; const rnd = () => { sd = Math.imul(sd ^ (sd >>> 15), 2246822519) + 0x9e3779b9 | 0; let t = sd; t = Math.imul(t ^ (t >>> 13), 3266489917); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  const M = S / 3.2;   // px per metre: the tile is 3.2 m
  const line = (A, x, y, dx, dy, len, wd, v) => { for (let s = 0; s <= len; s += 0.5) { const w = wd * (1 - 0.6 * s / len); for (let k = -w; k <= w; k += 0.5) { const X = (Math.round(x + dx * s - dy * k) % S + S) % S, Y = (Math.round(y - dy * s - dx * k) % S + S) % S; A[Y * S + X] = v; } } };
  const paint = [
    // Scots pine: every shoot is a bottle brush, needles 5-7 cm long standing off a bent stem at 35-60 deg, apart from each other
    A => { const n = 2600; for (let i = 0; i < n; i++) { const v = 0.08 + 0.92 * i / n, L = (0.05 + 0.1 * rnd()) * M, a = Math.PI / 2 + (rnd() - 0.5) * 3.4, dx = Math.cos(a), dy = Math.sin(a), x = rnd() * S, y = rnd() * S;
      line(A, x, y, dx, dy, L, 1, v * 0.3); for (let s = 0; s < L; s += 0.011 * M) for (const q of [-1, 1]) { const b = a + q * (0.45 + 0.6 * rnd()) * (1 - 0.4 * s / L); line(A, x + dx * s, y - dy * s, Math.cos(b), Math.sin(b), (0.04 + 0.03 * rnd()) * M, 0.8, v * (0.45 + 0.55 * rnd())); } } },
    // spruce: flat hanging twigs, needles 1.5 cm
    A => { const n = 4200; for (let i = 0; i < n; i++) { const v = 0.08 + 0.92 * i / n, side = rnd() < 0.5 ? 0 : Math.PI, a = side + (side ? 1 : -1) * (0.15 + rnd() * 0.9), dx = Math.cos(a), dy = Math.sin(a), L = (0.05 + 0.08 * rnd()) * M, x = rnd() * S, y = rnd() * S;
      line(A, x, y, dx, dy, L, 1, v * 0.5); for (let s = 0; s < L; s += 0.008 * M) for (const q of [-1, 1]) { const b = a + q * (0.6 + 0.5 * rnd()); line(A, x + dx * s, y - dy * s, Math.cos(b), Math.sin(b), 0.017 * M * (1 - 0.5 * s / L), 0.7, v * (0.55 + 0.45 * rnd())); } } },
    // birch: leaves of 3-5 cm in strings hanging off thin twigs, gaps between the strings
    A => { const n = 1500; for (let i = 0; i < n; i++) { const v = 0.08 + 0.92 * i / n; let x = rnd() * S, y = rnd() * S, a = -Math.PI / 2 + (rnd() - 0.5) * 1.1; const L = (0.15 + 0.25 * rnd()) * M;
      for (let s = 0; s < L; s += 0.028 * M) { a += (rnd() - 0.5) * 0.25; x += Math.cos(a) * 0.028 * M; y -= Math.sin(a) * 0.028 * M; const b = a + (rnd() < 0.5 ? -1 : 1) * (0.3 + 0.8 * rnd()), l = (0.028 + 0.02 * rnd()) * M, w = l * (0.3 + 0.1 * rnd()), g = v * (0.55 + 0.45 * rnd()), dx = Math.cos(b), dy = Math.sin(b);
        for (let q = 0; q <= l; q += 0.5) { const h = w * Math.sin(Math.PI * Math.min(1, q / l * 0.9 + 0.1) ** 0.8); for (let k = -h; k <= h; k += 0.5) { const X = (Math.round(x + dx * q - dy * k) % S + S) % S, Y = (Math.round(y - dy * q - dx * k) % S + S) % S; A[Y * S + X] = g; } } } } },
  ];
  paint.forEach((f, c) => { const A = new Float32Array(S * S), B = new Float32Array(N * N), r = S / N; f(A);
    for (let i = 0; i < S * S; i++) B[(i / S / r | 0) * N + (i % S / r | 0)] += A[i] / r / r;
    const K = [...B.keys()].sort((p, q) => B[p] - B[q]); for (let k = 0; k < K.length;) { let e = k; while (e < K.length && B[K[e]] === B[K[k]]) e++; const r = Math.round((k + e - 1) / 2 / (N * N - 1) * 255); for (; k < e; k++) out[K[k] * 3 + c] = r; } });
  await sharp(out, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 86, effort: 6 }).toFile(join(OUT, 'detail.webp'));
}

const T = JSON.parse(readFileSync(join(VEG, 'trees.json'), 'utf8')), M = JSON.parse(readFileSync(join(VEG, 'lolipop/manifest.json'), 'utf8'));
const LIST = [...['pine0', 'pine1', 'pine2', 'snag'].map(id => [id, () => phParts(T, id)]), ...Object.keys(M.trees).filter(id => !M.trees[id].small).map(id => ['lp' + id[0].toUpperCase() + id.slice(1), w => lpParts(M, id, w)])];
const want = process.argv.slice(2), file = join(OUT, 'imp.json');
let J = { trees: {} }; if (want.length) J = JSON.parse(readFileSync(file, 'utf8'));
if (!want.length || want.includes('detail')) await detail();
for (const [name, load] of LIST) if (!want.length || want.includes(name)) for (const w of [true, false]) J.trees[name] = await bake(name, await load(w), w);
writeFileSync(file, JSON.stringify({ version: 3, my: MY, trees: J.trees }));
