// The birches' winter foliage (snow stages): node tools/build_birch_winter.mjs
// Writes assets/veg/lolipop/tex/{hi,lo}/birch_winter_c.webp: the leaf atlas with its two leaved sprays replaced by bare ones,
// so the same cards carry a leafless crown. The stem runs where the pack draws it; fine hanging twigs grow on it inside
// the outline of each spray, dark red-brown with a little hoar frost on their upper side. The trunk foot is unchanged.
import sharp from 'sharp';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const TEX = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'veg', 'lolipop', 'tex'), N = 1024, S = 4, M = N * S;
let sd = 11; const rnd = () => { sd = (sd + 0x6d2b79f5) >>> 0; let t = Math.imul(sd ^ (sd >>> 15), sd | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { data: src } = await sharp(join(TEX, 'hi', 'birch_leaves_c.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
// sprays: outline of the cards (px of the 1024 atlas) and the direction the twigs hang in
const SPRAYS = [{ poly: [[657, 4], [888, 44], [968, 240], [970, 372], [842, 508], [660, 491], [516, 320], [541, 128]], stem: [[908, 8], [885, 75], [822, 150], [757, 280], [713, 368], [690, 415], [664, 480]] },
  { poly: [[125, 590], [302, 633], [370, 600], [433, 660], [433, 996], [223, 951], [145, 964], [4, 773], [41, 650]], stem: [[428, 520], [370, 602], [345, 660], [292, 718], [254, 786], [191, 882], [155, 950]] }];
const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const A = new Float32Array(M * M), F = new Float32Array(M * M);   // coverage; frost
function dab(x, y, r) { for (let j = Math.floor((y - r) * S); j <= (y + r) * S; j++) for (let i = Math.floor((x - r) * S); i <= (x + r) * S; i++) { if (i < 0 || j < 0 || i >= M || j >= M) continue; const dx = i / S - x, dy = j / S - y; if (dx * dx + dy * dy > r * r) continue; A[j * M + i] = 1; F[j * M + i] = Math.max(0, -dy / r * 0.8 + 0.25); } }
// a twig from (x, y) at angle a, l px long: it curves down under its own weight and branches alternately
function twig(P, x, y, a, l, r, depth) {
  let side = rnd() < 0.5 ? 1 : -1, next = l * (0.12 + 0.1 * rnd());
  for (let s = 0; s < l; s += 0.35) {
    const t = s / l; a += (Math.PI / 2 - a) * 0.0016 * (1 + depth) + (rnd() - 0.5) * 0.05; x += Math.cos(a) * 0.35; y += Math.sin(a) * 0.35;
    if (!inside(P, x, y)) return; dab(x, y, Math.max(0.42, r * (1 - 0.65 * t)));
    if (depth < 3 && s > next) { twig(P, x, y, a + side * (0.45 + 0.4 * rnd()), (l - s) * (0.45 + 0.35 * rnd()) + 14, r * 0.62, depth + 1); side = -side; next = s + (depth > 1 ? 12 : 18) + 13 * rnd(); }
  }
}
for (const { poly, stem } of SPRAYS) {
  let side = 1; for (let i = 0; i < stem.length - 1; i++) { const [x0, y0] = stem[i], [x1, y1] = stem[i + 1], d = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0), r = 2.6 * (1 - i / stem.length);
    for (let s = 0; s < d; s += 0.5) dab(x0 + (x1 - x0) * s / d, y0 + (y1 - y0) * s / d, Math.max(0.8, r));
    if (i) for (let s = 0; s < d; s += 17 + 12 * rnd()) { side = -side; twig(poly, x0 + (x1 - x0) * s / d, y0 + (y1 - y0) * s / d, a + side * (0.7 + 0.5 * rnd()), (270 - 26 * i) * (0.55 + 0.45 * rnd()), 1.25, 1); } }
}
const LIN = x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), toS = x => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
const DARK = [0.07, 0.055, 0.047], FROST = [0.42, 0.44, 0.46];
for (const [q, size] of [['hi', N], ['lo', N / 2]]) {
  const f = N / size, out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const foot = (x < size / 2 && y < size / 2) || (x > size * 0.436 && x < size * 0.96 && y > size * 0.512), c = [0, 0, 0]; let a = 0, w = 0, fr = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const o = ((y * f + j) * N + x * f + i) * 4; if (foot) { for (let k = 0; k < 3; k++) c[k] += LIN(src[o + k] / 255) / (f * f); a += src[o + 3] / 255 / (f * f); } }
    if (!foot) { const n = f * S; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (y * n + j) * M + x * n + i; if (A[o]) { w++; fr += F[o]; } } const k = w ? Math.min(1, fr / w) * 0.42 : 0.12; for (let i = 0; i < 3; i++) c[i] = DARK[i] + (FROST[i] - DARK[i]) * k; a = w / (n * n); }
    for (let k = 0; k < 3; k++) out[(y * size + x) * 4 + k] = toS(c[k]); out[(y * size + x) * 4 + 3] = Math.round(a * 255);
  }
  await sharp(out, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 86, alphaQuality: 90, smartSubsample: true, exact: true, effort: 6 }).toFile(join(TEX, q, 'birch_winter_c.webp'));
}
