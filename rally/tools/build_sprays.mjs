// Foliage and wood of the scanned trees (pine0-2, snag, sapPine, sapFir) for the game: node tools/build_sprays.mjs
// Needs the bake geometry of `build_trees.mjs prep` (veg/bake/*; ASSETS_SRC: another place for assets-src). ~1 GB.
//
// The pine scan is built from 7 twigs, placed 1,100-1,800 times by a rotation and a scale. So nothing has to be guessed:
//  near   every big twig of the scan is one card at its own place, seen from its better side: the whole twig from its woody
//         base to the needle tips, never cropped, so no straight cuts, no pieces without a branch and a feathery outline.
//         PC gets both sides crossed, and the small sprigs
//  mid    groups of ~10 neighbouring twigs; five typical groups, rendered whole, stand for all of them
//  sapPine  its needle brushes are the scan's small sprigs; sapFir: six of its own sprays
//  wood   the trunk as a tube through the scan's axis, swelling into lobed roots that go on 0.6 m into the ground (the scan
//         ends in a plate of soil, which stood on every slope like a lamp base); boughs as three-sided tubes. One material
// Writes assets/veg/trees.{json,bin} and tex/{hi,lo}/cards_{c,n}.webp (colour is linear-averaged under the needles, so
// mips and compression never pull a background colour in; alpha of the normals: where snow piles, snow_height.mjs).
import sharp from 'sharp';
import { readFileSync, writeFileSync, openSync, readSync, closeSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { trunkProfile, trunkTube } from '../src/render/treetrunk.js';
import { snowHeight } from './snow_height.mjs';
sharp.cache(false);
const HERE = dirname(fileURLToPath(import.meta.url)), SRC = process.env.ASSETS_SRC || join(HERE, '..', 'assets-src'), BAKE = join(SRC, 'veg', 'bake'), OUT = join(HERE, '..', 'assets', 'veg');
const ATLAS = 2048, SS = 4, SCALE = 1.16;   // SCALE: a flat card shows a little less than the round twig
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
const toS = x => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * Math.max(0, x) ** (1 / 2.4) - 0.055));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
let sd = 5; const rnd = () => { sd = (sd + 0x6d2b79f5) >>> 0; let t = Math.imul(sd ^ (sd >>> 15), sd | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- the scan ----------
const T = { Float32Array: 4, Uint32Array: 4, Int8Array: 1 };
function scan(id) {
  const J = JSON.parse(readFileSync(join(BAKE, id + '.json'), 'utf8')), fd = openSync(join(BAKE, id + '.bin'));
  const rd = (A, [o, n]) => { const b = new ArrayBuffer(n * T[A.name]); readSync(fd, new Uint8Array(b), 0, b.byteLength, o); return new A(b); };
  const t = J.twig, tw = t && { pos: rd(Float32Array, t.pos), uv: rd(Float32Array, t.uv), nor: rd(Int8Array, t.nor), idx: rd(Uint32Array, t.idx0) };
  if (tw) { const n = tw.pos.length / 3, s = tw.nor.length / n, N = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) N[i * 3 + k] = tw.nor[i * s + k] / 127; tw.nor = N; }
  const wood = J.wood.map(w => ({ mn: w.mn, diff: w.diff, pos: rd(Float32Array, w.pos), uv: rd(Float32Array, w.uv), idx: rd(Uint32Array, w.idx) }));
  closeSync(fd); return { id, tw, wood, crown: J.crown, diff: J.tex?.diff };
}
const texs = new Map();
async function image(f) { if (!texs.has(f)) { const { data, info } = await sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); texs.set(f, { d: data, w: info.width, h: info.height }); } return texs.get(f); }

// ---------- the 7 twigs and where they stand ----------
const SIZES = [4834, 1373, 1521, 4795, 4324, 4251, 5379], SMALL = new Set([1, 2]);   // vertices of the twigs, in the order of pine0's first group
function twigs(P) {
  let o = 0; const { pos, uv, nor, idx } = P.tw;
  return SIZES.map(n => { const a = o; o += n; const t = []; for (let i = 0; i < idx.length; i += 3) if (idx[i] >= a && idx[i] < o) t.push(idx[i] - a, idx[i + 1] - a, idx[i + 2] - a);
    return { n, pos: pos.slice(a * 3, o * 3), uv: uv.slice(a * 2, o * 2), nor: nor.slice(a * 3, o * 3), idx: Uint32Array.from(t), diff: P.diff }; });
}
// three far-apart vertices give the frame of a copy
function frame3(pos, v, o = 0) { const p = v.map(i => [0, 1, 2].map(k => pos[(o + i) * 3 + k])), x = nrm(sub(p[1], p[0])), z = nrm(cross(x, sub(p[2], p[0]))); return { o: p[0], l: len(sub(p[1], p[0])), B: [x, cross(z, x), z] }; }
function placed(S, PR) {
  const { pos, uv } = S.tw, n = pos.length / 3, out = [];
  for (const p of PR) if (!p.key) { const P = i => [0, 1, 2].map(k => p.pos[i * 3 + k]); let a = 0, b = 0, c = 0, m = 0; for (let i = 0; i < p.n; i++) { const d = len(sub(P(i), P(a))); if (d > m) { m = d; b = i; } } m = 0; const x = nrm(sub(P(b), P(a))); for (let i = 0; i < p.n; i++) { const d = len(cross(x, sub(P(i), P(a)))); if (d > m) { m = d; c = i; } }
    p.key = [a, b, c]; p.f = frame3(p.pos, p.key); }
  for (let i = 0; i < n;) {
    const k = PR.findIndex(p => { if (i + p.n > n) return false; for (let j = 0; j < p.n; j += 41) if (Math.abs(uv[(i + j) * 2] - p.uv[j * 2]) + Math.abs(uv[(i + j) * 2 + 1] - p.uv[j * 2 + 1]) > 1e-5) return false; return true; });
    if (k < 0) throw new Error(`${S.id}: unknown twig at vertex ${i}`);
    const f = frame3(pos, PR[k].key, i), g = PR[k].f, s = f.l / g.l;
    out.push({ k, s, at: p => { const q = sub(p, g.o), c = g.B.map(b => dot(q, b) * s); return [0, 1, 2].map(j => f.o[j] + f.B[0][j] * c[0] + f.B[1][j] * c[1] + f.B[2][j] * c[2]); }, dir: d => { const c = g.B.map(b => dot(d, b)); return [0, 1, 2].map(j => f.B[0][j] * c[0] + f.B[1][j] * c[1] + f.B[2][j] * c[2]); } });
    i += PR[k].n;
  }
  return out;
}
const mean = pos => { const m = [0, 0, 0]; for (let i = 0; i < pos.length; i++) m[i % 3] += pos[i]; return m.map(x => x / (pos.length / 3)); };
// axes by spread, longest first, the first one pointing away from `base` when given
function axes(pos, base) {
  const c = mean(pos), M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let i = 0; i < pos.length; i += 3) { const d = [pos[i] - c[0], pos[i + 1] - c[1], pos[i + 2] - c[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a][b] += d[a] * d[b]; }
  const pw = v0 => { let v = v0; for (let i = 0; i < 60; i++) v = nrm(M.map(r => dot(r, v))); return v; };
  let x = pw([0.6, 0.5, 0.62]); const l = dot(x, M.map(r => dot(r, x))); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a][b] -= l * x[a] * x[b];
  let y = pw([0.5, -0.7, 0.3]); y = nrm(mad(y, x, -dot(x, y))); if (base && dot(x, sub(c, base)) < 0) x = x.map(q => -q);
  return { c, x, y, z: cross(x, y) };
}

// ---------- tiles ----------
// A model seen along -z of the frame (x right, y up): colour (needles deep in the spray darker), coverage, normal in the tile's frame
async function tile(parts, F, ppm) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], Q = parts.map(p => { const o = new Float32Array(p.pos.length); for (let i = 0; i < o.length; i += 3) { const d = [p.pos[i], p.pos[i + 1], p.pos[i + 2]]; [F.x, F.y, F.z].forEach((a, k) => { o[i + k] = dot(d, a); }); }
    for (const i of p.idx) for (let k = 0; k < 3; k++) { const v = o[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } return o; });
  const pad = 2 / ppm, x0 = lo[0] - pad, y0 = lo[1] - pad, w = Math.ceil((hi[0] - x0 + pad) * ppm), h = Math.ceil((hi[1] - y0 + pad) * ppm), W = w * SS, H = h * SS, k = ppm * SS;
  const Z = new Float32Array(W * H).fill(-1e9), acc = new Float32Array(W * H * 6);
  for (let q = 0; q < parts.length; q++) {
    const p = parts[q], P = Q[q], X = await image(p.diff);
    for (let t = 0; t < p.idx.length; t += 3) {
      const [a, b, c] = [p.idx[t], p.idx[t + 1], p.idx[t + 2]], s = i => [(P[i * 3] - x0) * k, H - (P[i * 3 + 1] - y0) * k, P[i * 3 + 2]], A = s(a), B = s(b), C = s(c);
      const det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(det) < 1e-9) continue;
      const X0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]) - 0.5)), X1 = Math.min(W - 1, Math.floor(Math.max(A[0], B[0], C[0]) - 0.5)), Y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]) - 0.5)), Y1 = Math.min(H - 1, Math.floor(Math.max(A[1], B[1], C[1]) - 0.5));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const px = x + 0.5 - A[0], py = y + 0.5 - A[1], u = (px * (C[1] - A[1]) - (C[0] - A[0]) * py) / det, v = ((B[0] - A[0]) * py - px * (B[1] - A[1])) / det; if (u < 0 || v < 0 || u + v > 1) continue;
        const o = y * W + x, z = A[2] + (B[2] - A[2]) * u + (C[2] - A[2]) * v; if (z <= Z[o]) continue; Z[o] = z;
        const at = (D, st, j) => D[a * st + j] * (1 - u - v) + D[b * st + j] * u + D[c * st + j] * v; let U = at(p.uv, 2, 0), V = at(p.uv, 2, 1); U -= Math.floor(U); V -= Math.floor(V);
        const e = (Math.min(X.h - 1, V * X.h | 0) * X.w + Math.min(X.w - 1, U * X.w | 0)) * 4, g = p.gain || 1; for (let j = 0; j < 3; j++) acc[o * 6 + j] = LIN[X.d[e + j]] * g;
        let N = [at(p.nor, 3, 0), at(p.nor, 3, 1), at(p.nor, 3, 2)]; N = nrm([dot(N, F.x), dot(N, F.y), dot(N, F.z)]); const f = N[2] < 0 ? -1 : 1; for (let j = 0; j < 3; j++) acc[o * 6 + 3 + j] = N[j] * f;
      }
    }
  }
  const zm = (lo[2] + hi[2]) / 2, zh = (hi[2] - lo[2]) / 2 || 1, c = new Float32Array(w * h * 3), a = new Float32Array(w * h), n = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, S = [0, 0, 0, 0, 0, 0]; let m = 0;
    for (let j = 0; j < SS * SS; j++) { const i = (y * SS + (j >> 2)) * W + x * SS + (j & 3); if (Z[i] < -1e8) continue; const ao = 0.5 + 0.5 * smooth(-0.75, 0.35, (Z[i] - zm) / zh); m++; for (let q = 0; q < 6; q++) S[q] += acc[i * 6 + q] * (q < 3 ? ao : 1); }
    if (!m) continue; a[o] = m / (SS * SS); const l = Math.hypot(S[3], S[4], S[5]) || 1; for (let q = 0; q < 3; q++) { c[o * 3 + q] = S[q] / m; n[o * 3 + q] = S[3 + q] / l; } }
  return { w, h, c, a, n, x0, y0, x1: x0 + w / ppm, y1: y0 + h / ppm, F };   // extents in the frame's units
}
// islands of a tile smaller than a twelfth of its largest one go: offcuts of neighbouring boughs, which would hang in the air
function islands(t) {
  const own = new Int32Array(t.w * t.h), size = [0];
  for (let i = 0; i < own.length; i++) if (!own[i] && t.a[i] > 0.12) { const id = size.length, S = [i]; own[i] = id; size.push(0);
    while (S.length) { const p = S.pop(), x = p % t.w, y = p / t.w | 0; size[id]++; for (let v = Math.max(0, y - 1); v <= Math.min(t.h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(t.w - 1, x + 1); u++) { const q = v * t.w + u; if (!own[q] && t.a[q] > 0.12) { own[q] = id; S.push(q); } } } }
  const min = Math.max(...size) / 12; for (let i = 0; i < own.length; i++) if (size[own[i]] < min) t.a[i] = 0;
}
// rectangles into the square atlas: tallest first, each at the lowest place along the skyline
function pack(tiles) {
  const sky = new Int32Array(ATLAS);
  for (const t of [...tiles].sort((a, b) => b.h - a.h)) {
    let best = null; for (let x = 0; x + t.w <= ATLAS; x += 4) { let y = 0; for (let i = x; i < x + t.w; i++) y = Math.max(y, sky[i]); if (!best || y < best[1]) best = [x, y]; }
    [t.px, t.py] = best; if (t.py + t.h > ATLAS) throw new Error('atlas full'); sky.fill(t.py + t.h + 4, t.px, Math.min(ATLAS, t.px + t.w + 4));
    t.uv = [t.px / ATLAS, 1 - t.py / ATLAS, (t.px + t.w) / ATLAS, 1 - (t.py + t.h) / ATLAS];   // left, top, right, bottom (flipY textures)
  }
  console.log('atlas filled to', Math.max(...sky), 'of', ATLAS);
}
async function writeAtlas(tiles) {
  const N = ATLAS, C = new Float32Array(N * N * 3), A = new Float32Array(N * N), G = new Float32Array(N * N * 3);
  for (const t of tiles) for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const o = (t.py + y) * N + t.px + x, i = y * t.w + x; A[o] = t.a[i]; for (let q = 0; q < 3; q++) { C[o * 3 + q] = t.c[i * 3 + q]; G[o * 3 + q] = t.n[i * 3 + q]; } }
  for (const [q, size] of [['hi', N], ['lo', N / 2]]) {
    const f = N / size, c = new Float32Array(size * size * 3), a = new Float32Array(size * size), g = new Float32Array(size * size * 3);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = y * N + x, i = (y / f | 0) * size + (x / f | 0); a[i] += A[o] / (f * f); for (let j = 0; j < 3; j++) { c[i * 3 + j] += C[o * 3 + j] * A[o]; g[i * 3 + j] += G[o * 3 + j] * A[o]; } }
    for (let i = 0; i < a.length; i++) if (a[i] > 0) for (let j = 0; j < 3; j++) { c[i * 3 + j] /= a[i] * f * f; g[i * 3 + j] /= a[i] * f * f; }
    bleed(c, a, size); bleed(g, a, size);
    const oc = Buffer.alloc(size * size * 4), on = Buffer.alloc(size * size * 4), { H } = snowHeight(a, size, size, f);
    for (let i = 0; i < a.length; i++) { const l = Math.hypot(g[i * 3], g[i * 3 + 1], g[i * 3 + 2]) || 1; for (let j = 0; j < 3; j++) { oc[i * 4 + j] = toS(c[i * 3 + j]); on[i * 4 + j] = Math.round((g[i * 3 + j] / l * 0.5 + 0.5) * 255); } oc[i * 4 + 3] = Math.round(a[i] * 255); on[i * 4 + 3] = Math.max(1, Math.round(Math.min(1, H[i]) * 255)); }
    mkdirSync(join(OUT, 'tex', q), { recursive: true });
    await sharp(oc, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 88, alphaQuality: 92, smartSubsample: true, exact: true, effort: 6 }).toFile(join(OUT, 'tex', q, 'cards_c.webp'));
    await sharp(on, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 82, alphaQuality: 90, smartSubsample: true, exact: true, effort: 6 }).toFile(join(OUT, 'tex', q, 'cards_n.webp'));
  }
}
// empty texels take the average of the covered ones around them
function bleed(C, A, N) {
  const lv = [{ c: C.map((v, i) => v * A[i / 3 | 0]), a: A, n: N }]; while (lv.at(-1).n > 1) { const p = lv.at(-1), n = p.n >> 1, c = new Float32Array(n * n * 3), a = new Float32Array(n * n); for (let i = 0; i < p.n * p.n; i++) { const o = (i / p.n >> 1) * n + ((i % p.n) >> 1); a[o] += p.a[i] / 4; for (let j = 0; j < 3; j++) c[o * 3 + j] += p.c[i * 3 + j] / 4; } lv.push({ c, a, n }); }
  for (let i = 0; i < N * N; i++) { if (A[i] > 0) continue; const x = i % N, y = i / N | 0; for (let l = 1; l < lv.length; l++) { const L = lv[l], o = (y >> l) * L.n + (x >> l); if (L.a[o] < 0.002 && l < lv.length - 1) continue; for (let j = 0; j < 3; j++) C[i * 3 + j] = L.c[o * 3 + j] / Math.max(1e-6, L.a[o]); break; } }
}

// ---------- cards ----------
const crownR = (cp, y) => { const f = Math.min(1, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0))) * (cp.B - 1), i = Math.min(cp.B - 2, Math.floor(f)); return Math.max(0.1, cp.R[i] + (cp.R[i + 1] - cp.R[i]) * (f - i)); };
function crownAt(cp, [x, y, z]) {   // how open to the sky (1) a place in the crown is, and the crown's own outward normal
  const R = crownR(cp, y), hf = Math.min(1, Math.max(0, (y - cp.y0) / (cp.y1 - cp.y0))), d = Math.min(1, Math.max(0, 1 - Math.hypot(x, z) / R));
  return [Math.max(0.3, Math.min(1, 1.02 - 0.62 * d ** 1.3 - 0.22 * (1 - hf))), nrm([x / R, 0.25 + 0.55 * hf, z / R])];
}
class Cards {
  constructor(cp) { Object.assign(this, { cp, pos: [], nor: [], uv: [], crown: [], shade: [], idx: [] }); }
  // tile t with its frame's origin at o, axes x, y (already scaled), z: normal
  add(t, o, x, y, z) {
    const b = this.pos.length / 3;
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = mad(mad(o, x, i ? t.x1 : t.x0), y, j ? t.y1 : t.y0), [s, n] = crownAt(this.cp, p); this.pos.push(...p); this.nor.push(...z); this.uv.push(t.uv[i ? 2 : 0], t.uv[j ? 1 : 3]); this.crown.push(...n); this.shade.push(s); }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
}
// the card of a placed twig: seen from side v of the twig, a little enlarged about its middle
function twigCard(C, tw, i, v) { const t = tw.tiles[v], c = tw.F.c, z = dot(c, t.F.z), g = k => mad([0, 0, 0], t.F.z, z).map((q, j) => q + t.F.x[j] * k[0] + t.F.y[j] * k[1]);
  const m = i.at(c), o = i.at(g([0, 0])), d = k => sub(i.at(g(k)), o).map(q => q * SCALE); C.add(t, m.map((q, j) => q + (o[j] - q) * SCALE), d([1, 0]), d([0, 1]), i.dir(t.F.z)); }
// how much of a card is seen from around the tree at eye level and a little below, for its normal
const seen = n => { let s = 0; for (let a = 0; a < 12; a++) s += Math.abs(n[0] * Math.sin(a * Math.PI / 6) * 0.97 + n[1] * 0.25 + n[2] * Math.cos(a * Math.PI / 6) * 0.97); return s / 12; };
function kmeans(P, K, ys = 1.6) {   // y stretched: whorls stay apart
  const D = (a, b) => (a[0] - b[0]) ** 2 + ((a[1] - b[1]) * ys) ** 2 + (a[2] - b[2]) ** 2, C = [P[Math.floor(rnd() * P.length)]]; const d = P.map(p => D(p, C[0]));
  while (C.length < K) { let r = rnd() * d.reduce((a, b) => a + b, 0), i = 0; while (i < P.length - 1 && (r -= d[i]) > 0) i++; C.push(P[i]); P.forEach((p, j) => { d[j] = Math.min(d[j], D(p, P[i])); }); }
  let L; for (let it = 0; it < 14; it++) { L = P.map(p => { let b = 0, m = 1e9; for (let c = 0; c < K; c++) { const q = D(p, C[c]); if (q < m) { m = q; b = c; } } return b; }); const S = C.map(() => [0, 0, 0, 0]); P.forEach((p, j) => { const s = S[L[j]]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }); S.forEach((s, c) => { if (s[3]) C[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; }); }
  return C.map((_, c) => P.map((p, j) => j).filter(j => L[j] === c)).filter(g => g.length);
}

// ---------- wood ----------
// boughs of the scan: rings of five vertices, one u each, along the bough; dead branches: points along their own axis
function components({ pos, idx }) {
  const id = new Map(), n = pos.length / 3, w = new Int32Array(n), up = []; const find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < n; i++) { const k = `${Math.round(pos[i * 3] * 5000)},${Math.round(pos[i * 3 + 1] * 5000)},${Math.round(pos[i * 3 + 2] * 5000)}`; if (!id.has(k)) { id.set(k, up.length); up.push(up.length); } w[i] = id.get(k); }
  for (let i = 0; i < idx.length; i += 3) { const a = find(w[idx[i]]); up[find(w[idx[i + 1]])] = a; up[find(w[idx[i + 2]])] = a; }
  const g = new Map(); for (let i = 0; i < n; i++) { const r = find(w[i]); if (!g.has(r)) g.set(r, []); g.get(r).push(i); } return [...g.values()];
}
function boughs(w, prof, rings) {
  let high = 0; for (let i = 1; i < w.pos.length; i += 3) high = Math.max(high, w.pos[i]);
  return components(w).map(c => {
    const p = i => [w.pos[i * 3], w.pos[i * 3 + 1], w.pos[i * 3 + 2]]; let L = [];
    if (rings) { const m = new Map(); for (const i of c) { const u = Math.round(w.uv[i * 2] * 2000); if (!m.has(u)) m.set(u, []); m.get(u).push(p(i)); } L = [...m.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]).filter(q => q.length > 2); }
    else { const A = axes(Float32Array.from(c.flatMap(p))), s = c.map(i => dot(sub(p(i), A.c), A.x)), a = Math.min(...s), b = Math.max(...s); for (let k = 0; k < 4; k++) { const m = c.filter((_, j) => s[j] >= a + (b - a) * k / 4 - 1e-6 && s[j] <= a + (b - a) * (k + 1) / 4 + 1e-6).map(p); if (m.length > 2) L.push(m); } }
    let R = L.map(m => { const q = [0, 1, 2].map(k => m.reduce((x, v) => x + v[k], 0) / m.length); return { p: q, r: rings ? m.reduce((x, v) => x + len(sub(v, q)), 0) / m.length : 0.014 }; });
    const off = q => { const c0 = prof(q.p[1]); return Math.hypot(q.p[0] - c0.x, q.p[2] - c0.z); }; if (R.length > 1 && off(R[0]) > off(R.at(-1))) R.reverse();
    let l = 0; for (let i = 1; i < R.length; i++) l += len(sub(R[i].p, R[i - 1].p)); const y = R.at(-1)?.p[1]; return { R, l, w: l * R[0]?.r * (y > high - 2.5 ? 4 : 1) };   // the leader first: without it the top of the crown floats
  }).filter(b => b.R.length > 1);
}
// n-sided tubes through the rings, thinned to `segs` pieces; bark runs along the bough at the trunk's scale
function tubes(list, segs, sides, minR, out) {
  for (const b of list) {
    const k = Math.min(segs, b.R.length - 1), R = Array.from({ length: k + 1 }, (_, i) => b.R[Math.round(i * (b.R.length - 1) / k)]); let l = 0;
    R.forEach((q, i) => {
      const d = nrm(sub(R[Math.min(k, i + 1)].p, R[Math.max(0, i - 1)].p)), s = nrm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d), r = Math.max(minR, q.r) * (i === k ? 0.35 : 1), at = out.pos.length / 3; if (i) l += len(sub(q.p, R[i - 1].p));
      for (let j = 0; j <= sides; j++) { const a = j / sides * 2 * Math.PI + 0.5, n = [0, 1, 2].map(z => s[z] * Math.cos(a) + u[z] * Math.sin(a)); out.pos.push(...mad(q.p, n, r)); out.nor.push(...n); out.uv.push(j / sides * 0.4, l / 1.5);
        if (i && j) { const p = at + j, m = sides + 1; out.idx.push(p - m - 1, p - 1, p, p - m - 1, p, p - m); } }
    });
  }
}

// ---------- build ----------
const old = JSON.parse(readFileSync(join(OUT, 'trees.json'), 'utf8')).trees, bin = [], runtime = { version: 3, trees: {} }; let off = 0;
const put = (A, v) => { const a = A.from(v), r = [off, a.length]; bin.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); off += a.byteLength; return r; };
const geo = g => ({ pos: put(Float32Array, g.pos), nor: put(Float32Array, g.nor), uv: put(Float32Array, g.uv), idx: put(Uint32Array, g.idx), tris: g.idx.length / 3 });
const cards = C => ({ ...geo(C), crown: put(Float32Array, C.crown), shade: put(Float32Array, C.shade) });
const S = {}, tiles = []; for (const id of ['pine0', 'pine1', 'pine2', 'snag', 'sapPine', 'sapFir']) S[id] = scan(id);
const PR = twigs(S.pine0), add = async (parts, F, ppm) => { const t = await tile(parts, F, ppm); tiles.push(t); return t; };
for (const p of PR) { p.F = axes(p.pos); p.tiles = [await add([p], p.F, 880), await add([p], { x: p.F.x, y: p.F.z, z: p.F.y.map(v => -v) }, 880)]; }
const at = {}; for (const id of ['pine0', 'pine1', 'pine2']) { at[id] = placed(S[id], PR).map(i => ({ ...i, c: i.at(PR[i.k].F.c) })); S[id].tw = null; }

// The scan's leaders carry few twigs: from afar the top of a crown was four or five lumps on bare rods. More of its own twigs
// close the top 2.6 m to a dome: one every 0.2 m of bough, its woody end on the bough, turned about the vertical only.
// woody[k]: which end of twig k is that, the one nearer to the trunk
for (const id of Object.keys(S)) S[id].prof = /sap/.test(id) ? null : trunkProfile(S[id].wood.find(w => /trunk/.test(w.mn)));
const ends = i => { const { F, tiles: [t] } = PR[i.k]; return [t.x0, t.x1].map(x => i.at(mad(F.c, F.x, x - dot(F.c, F.x)))); };
const woody = PR.map((_, k) => { let d = 0; for (const i of at.pine0) if (i.k === k) { const [a, b] = ends(i).map(p => { const q = S.pine0.prof(p[1]); return Math.hypot(p[0] - q.x, p[2] - q.z); }); d += Math.sign(b - a); } return d > 0 ? 0 : 1; });
function crest(id) {
  const I = at[id], top = Math.max(...I.map(i => i.c[1])), from = I.filter(i => i.c[1] > top - 4 && !SMALL.has(i.k)), out = [];
  for (const b of boughs(S[id].wood.find(w => /^(bark|branches)$/.test(w.mn)), S[id].prof, true)) for (let i = 1, l = 0; i < b.R.length; i++) {
    const p = b.R[i].p; l += len(sub(p, b.R[i - 1].p)); if (p[1] < top - 2.6 || (l < 0.2 && i < b.R.length - 1)) continue; l = 0;
    const s = from[Math.floor(rnd() * from.length)], e = ends(s)[woody[s.k]], a = out.length * 2.4, c = Math.cos(a), n = Math.sin(a), turn = v => [v[0] * c + v[2] * n, v[1], v[2] * c - v[0] * n];
    const q = { k: s.k, s: s.s, at: v => { const t = turn(sub(s.at(v), e)); return [p[0] + t[0], p[1] + t[1], p[2] + t[2]]; }, dir: v => turn(s.dir(v)) }; q.c = q.at(PR[s.k].F.c); if (q.c[1] < top + 0.1) out.push(q);
  }
  I.push(...out); console.log(id, 'crest', out.length, 'twigs'); return Math.round(out.length / 8);
}
const CREST = { pine0: crest('pine0'), pine1: crest('pine1'), pine2: crest('pine2') };

// mid: groups of twigs. Frame of a group: outward along its longest axis; the card leans so that it shows from beside and below
function groups(id, K) {
  const I = at[id], prof = S[id].prof; return kmeans(I.map(i => i.c), K).map(g => {
    const P = Float32Array.from(g.flatMap(j => { const i = I[j], p = PR[i.k], o = []; for (let v = 0; v < p.n; v += 97) o.push(...i.at([p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]])); return o; })), c = mean(P), t = prof(c[1]), A = axes(P, [t.x, c[1], t.z]);
    let s = nrm(cross(A.x, [0, 1, 0])), u = nrm(cross(s, A.x)); const a = (rnd() < 0.5 ? 1 : -1) * (0.45 + 0.5 * rnd()), z = nrm(mad(s.map(v => v * Math.cos(a)), u, Math.sin(a)));   // normal: 25-55 deg above or below level
    const F = { x: A.x, z, y: cross(z, A.x) }, e = [0, 0]; for (let i = 0; i < P.length; i += 3) { const d = sub([P[i], P[i + 1], P[i + 2]], c); e[0] = Math.max(e[0], Math.abs(dot(d, F.x))); e[1] = Math.max(e[1], Math.abs(dot(d, F.y))); }
    return { g, c, F, e, l: Math.min(...Array.from({ length: P.length / 3 }, (_, i) => dot(sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], c), F.x))) };
  });
}
const G = { pine0: groups('pine0', 300 + CREST.pine0), pine1: groups('pine1', 230 + CREST.pine1), pine2: groups('pine2', 280 + CREST.pine2) };
const typical = G.pine0.filter(q => q.g.length >= 4).sort((a, b) => a.e[0] / a.e[1] - b.e[0] / b.e[1]), protos = [0.1, 0.3, 0.5, 0.7, 0.9].map(f => typical[Math.floor(f * typical.length)]);
for (const q of protos) {
  const parts = q.g.map(j => { const i = at.pine0[j], p = PR[i.k], pos = new Float32Array(p.pos.length), nor = new Float32Array(p.pos.length); for (let v = 0; v < pos.length; v += 3) { pos.set(sub(i.at([p.pos[v], p.pos[v + 1], p.pos[v + 2]]), q.c), v); nor.set(i.dir([p.nor[v], p.nor[v + 1], p.nor[v + 2]]), v); } return { ...p, pos, nor }; });
  // and the boughs of the scan they grow on
  const w = S.pine0.wood.find(v => v.mn === 'bark'), pos = new Float32Array(w.pos.length), nor = new Float32Array(w.pos.length), idx = [], e = [...q.e, 0.35], inside = v => [q.F.x, q.F.y, q.F.z].every((a, k) => Math.abs(dot([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], a)) < e[k] * 0.96);
  for (let v = 0; v < pos.length; v += 3) { pos.set(sub([w.pos[v], w.pos[v + 1], w.pos[v + 2]], q.c), v); nor.set(q.F.z, v); }
  for (let i = 0; i < w.idx.length; i += 3) if (inside(w.idx[i]) && inside(w.idx[i + 1]) && inside(w.idx[i + 2])) idx.push(w.idx[i], w.idx[i + 1], w.idx[i + 2]);
  q.t = await add([...parts, { pos, nor, uv: w.uv, idx, diff: w.diff }], q.F, 400);
  islands(q.t);
}
// the fir sapling: its needles in ~44 sprays, six of them as tiles
const FS = (() => { const s = S.sapFir, C = components(s.tw).map(c => ({ c, m: mean(Float32Array.from(c.flatMap(i => [s.tw.pos[i * 3], s.tw.pos[i * 3 + 1], s.tw.pos[i * 3 + 2]]))) })), own = new Int32Array(s.tw.pos.length / 3), L = kmeans(C.map(c => c.m), 44, 2);
  L.forEach((g, k) => g.forEach(j => C[j].c.forEach(i => { own[i] = k; }))); const tri = L.map(() => []); for (let i = 0; i < s.tw.idx.length; i += 3) tri[own[s.tw.idx[i]]].push(s.tw.idx[i], s.tw.idx[i + 1], s.tw.idx[i + 2]);
  return tri.map(t => { const m = new Map(), pos = [], uv = [], nor = [], idx = t.map(i => { if (!m.has(i)) { m.set(i, pos.length / 3); pos.push(...s.tw.pos.subarray(i * 3, i * 3 + 3)); nor.push(...s.tw.nor.subarray(i * 3, i * 3 + 3)); uv.push(s.tw.uv[i * 2], s.tw.uv[i * 2 + 1]); } return m.get(i); });
    const c0 = mean(pos), F = axes(pos, [0, c0[1] - 0.05, 0]), P = pos.map((v, i) => v - F.c[i % 3]), e = [F.x, F.y].map(a => { let l = 0; for (let i = 0; i < P.length; i += 3) l = Math.max(l, Math.abs(dot([P[i], P[i + 1], P[i + 2]], a))); return l; }); return { pos: P, uv, nor, idx, F, e, diff: s.diff }; }); })();
const fp = [...FS].sort((a, b) => a.e[0] / a.e[1] - b.e[0] / b.e[1]), firP = [0.08, 0.25, 0.42, 0.58, 0.75, 0.92].map(f => fp[Math.floor(f * fp.length)]); for (const p of firP) p.t = await add([p], p.F, 760);
pack(tiles); await writeAtlas(tiles);

for (const id of Object.keys(S)) {
  const s = S[id], o = old[id], tr = runtime.trees[id] = { id, sp: o.sp, crown: o.crown, trunkR: o.trunkR, height: o.height, radius: o.radius, small: o.small, lods: [] }, cp = s.crown, C = [];
  if (at[id]) {
    const near = new Cards(cp), hi = new Cards(cp), mid = new Cards(cp);
    for (const i of at[id]) { const tw = PR[i.k], v = tw.tiles.map(t => seen(i.dir(t.F.z)) * (t.x1 - t.x0) * (t.y1 - t.y0)), b = v[0] * (0.7 + 0.6 * rnd()) > v[1] ? 0 : 1; if (!SMALL.has(i.k)) twigCard(near, tw, i, b); twigCard(hi, tw, i, b); if (!SMALL.has(i.k)) twigCard(hi, tw, i, 1 - b); }
    for (const q of G[id]) { const r = q.e[0] / q.e[1], b = [...protos].sort((a, c) => Math.abs(Math.log(a.e[0] / a.e[1] / r)) - Math.abs(Math.log(c.e[0] / c.e[1] / r)))[Math.floor(rnd() * 2)], k = 1.08 * Math.sqrt(q.e[0] * q.e[1] / (b.e[0] * b.e[1])), f = rnd() < 0.5 ? -1 : 1;
      mid.add(b.t, mad(q.c, q.F.x, q.l - b.l * k), q.F.x.map(v => v * k), q.F.y.map(v => v * k * f), q.F.z); }
    C.push(near, mid, hi);
  } else if (id === 'sapPine') {   // brushes at the needles' clusters, each a small sprig of the big scan, its woody end on the stem's side
    const c = components(s.tw).map(c => mean(Float32Array.from(c.flatMap(i => [s.tw.pos[i * 3], s.tw.pos[i * 3 + 1], s.tw.pos[i * 3 + 2]])))), near = new Cards(cp), mid = new Cards(cp);
    for (const [K, out] of [[56, near], [34, mid]]) for (const g of kmeans(c, K, 1.2)) { const P = g.flatMap(j => c[j]), m = mean(P), A = axes(P, [m[0] * 0.3, m[1] - 0.12, m[2] * 0.3]), tw = PR[1 + (rnd() * 2 | 0)], F = tw.F, base = mean(tw.pos), s = Array.from({ length: P.length / 3 }, (_, i) => dot(sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], m), A.x)), l0 = Math.min(...s) - 0.04, k = Math.max(0.42, (Math.max(...s) - l0 + 0.03) / (tw.tiles[0].x1 - tw.tiles[0].x0));
      const x = A.x, y0 = nrm(cross(Math.abs(x[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x)), a = rnd() * 3.1; const y = nrm(mad(y0.map(v => v * Math.cos(a)), cross(x, y0), Math.sin(a))), z = cross(x, y);
      for (const [t, ay, az] of out === near ? [[tw.tiles[0], y, z], [tw.tiles[1], z, y.map(v => -v)]] : [[tw.tiles[0], y, z]]) { const o2 = mad(mad(m, x, l0 - t.x0 * k), ay, -dot(base, t.F.y) * k); out.add(t, o2, x.map(v => v * k), ay.map(v => v * k), az); } }
    C.push(near, mid);
  } else if (id === 'sapFir') {
    const near = new Cards(cp), mid = new Cards(cp);
    FS.forEach((q, j) => { const r = q.e[0] / q.e[1], b = [...firP].sort((a, c) => Math.abs(Math.log(a.e[0] / a.e[1] / r)) - Math.abs(Math.log(c.e[0] / c.e[1] / r)))[0], k = q.e[0] / b.e[0];
      const x = q.F.x.map(v => v * k), y = q.F.y.map(v => v * k), z = q.F.z; near.add(b.t, q.F.c, x, y, z); near.add(b.t, q.F.c, x, z.map(v => v * k * 0.7), q.F.y.map(v => -v)); mid.add(b.t, q.F.c, x.map(v => v * 1.1), y.map(v => v * 1.1), z); if (j % 2) mid.add(b.t, q.F.c, x, z.map(v => v * k * 0.9), q.F.y.map(v => -v)); });
    C.push(near, mid);
  }
  // wood
  const bark = s.wood.find(w => /^(bark|branches)$/.test(w.mn)), dead = s.wood.find(w => w.mn === 'dead_branches'), W = [];
  if (s.prof) {
    const top = s.wood.find(w => /trunk/.test(w.mn)).pos.reduce((m, y, i) => (i % 3 === 1 && y > m ? y : m), 0);
    const B = boughs(bark, s.prof, true).sort((a, b) => b.w - a.w), D = boughs(dead, s.prof, false).sort((a, b) => b.w - a.w);
    for (const L of [0, 1]) { const g = trunkTube(s.prof, top, L); tubes(B.slice(0, L ? 52 : 90), L ? 2 : 3, 3, L ? 0.02 : 0.009, g); if (!L) tubes(B.slice(90, 210), 1, 3, 0.009, g); tubes(D.slice(0, L ? 12 : 40), L ? 1 : 2, 3, L ? 0.018 : 0.009, g); W.push(g); }
  } else {   // saplings: as they were (the stem is part of the scan's bark)
    const buf = readFileSync(join(OUT, 'trees.bin')), rd = (A, [a, n]) => { const b = Buffer.from(buf.subarray(a, a + n * 4)); return new A(b.buffer, b.byteOffset, n); };
    for (const l of o.lods) { const w = l.wood[0] ?? l.wood; W.push({ pos: rd(Float32Array, w.pos), nor: rd(Float32Array, w.nor), uv: rd(Float32Array, w.uv), idx: rd(Uint32Array, w.idx) }); }
  }
  const wt = (o.lods[0].wood.find?.(w => /^(bark|branches)$/.test(w.mat)) ?? o.lods[0].wood).tex;
  tr.lods = [0, 1].map(L => ({ wood: { ...geo(W[L]), tex: wt }, cards: C[L] ? cards(C[L]) : null })); if (C[2]) tr.lods[0].cardsHi = cards(C[2]);
  console.log(id, tr.lods.map(l => `${l.cards?.tris || 0}${l.cardsHi ? ` (PC ${l.cardsHi.tris})` : ''} + ${l.wood.tris}`).join(' / '), 'tris');
}
writeFileSync(join(OUT, 'trees.bin'), Buffer.concat(bin)); writeFileSync(join(OUT, 'trees.json'), JSON.stringify(runtime)); console.log('trees.bin', (off / 1e6).toFixed(2), 'MB');
