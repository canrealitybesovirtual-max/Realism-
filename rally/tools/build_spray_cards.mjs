// Foliage of the LOLIPOP firs and birches: node tools/build_spray_cards.mjs [fir] [birch]   (~20 s, ~600 MB)
// Writes assets/veg/lolipop/tex/{hi,lo}/{fir,birch}_sprays_{c,n}.webp: the pack's sprays drawn again on the same cards.
// The pack's birch leaves are 11 cm across and its fir shoots 6 cm wide and evenly lit, which reads as cut-out paper
// from a car. Here every shoot and leaf has its true size:
//  fir    shoots 3 cm wide, set with single needles; three layers, the lower ones dark, so a spray has depth inside; dark
//         and brown toward the bough, light at the young tips; every shoot is round in the normal map
//  birch  leaves of 3 to 5 cm on thin twigs to both sides of the stem, gaps between the strands, each leaf at its own angle and
//         tone. The cards are turned every way (treetrunk.js birchCrown): twigs drawn hanging down made palm fronds of them
// The stems run where the pack draws them and nothing leaves the pack's outline, so the cards of every LOD fit. Colours are
// scaled to the mean of the pack's (the grade in src/render/treelook.js stays valid). The birch atlas keeps its trunk foot.
import sharp from 'sharp';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATLAS, CARDS, OUT } from '../src/render/fir.js';
import { snowHeight } from './snow_height.mjs';
sharp.cache(false);
const TEX = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'veg', 'lolipop', 'tex');
let sd = 21; const rnd = () => { sd = (sd + 0x6d2b79f5) >>> 0; let t = Math.imul(sd ^ (sd >>> 15), sd | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lin = x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), toS = x => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)), mix = (a, b, t) => a + (b - a) * t, sat = x => Math.min(1, Math.max(0, x));
const raw = async f => (await sharp(join(TEX, 'hi', f + '.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;

// one atlas under construction, w x h px drawn at S times the size: the last stroke on a sample wins (painter's order). y down
class Canvas {
  constructor(w, h, S) { Object.assign(this, { w, h, S, C: new Float32Array(w * S * h * S * 3), G: new Int8Array(w * S * h * S * 2), M: new Uint8Array(w * S * h * S) }); }
  put(x, y, c, v, nx, ny) { const { w, h, S } = this, i = Math.round(x * S), j = Math.round(y * S); if (i < 0 || j < 0 || i >= w * S || j >= h * S) return; const o = j * w * S + i; this.M[o] = 1; for (let k = 0; k < 3; k++) this.C[o * 3 + k] = c[k] * v; this.G[o * 2] = nx * 127; this.G[o * 2 + 1] = ny * 127; }
  // a tapering stroke; its normal leans to (nx, ny)
  line(x, y, a, len, w, c, v, nx = 0, ny = 0) { const dx = Math.cos(a), dy = Math.sin(a), q = 0.7 / this.S; for (let s = 0; s <= len; s += q) { const h = w * (1 - 0.65 * s / len); for (let k = -h; k <= h; k += q) this.put(x + dx * s - dy * k, y + dy * s + dx * k, c, v * (0.8 + 0.3 * s / len), nx, ny); } }
  // files: colour with coverage, normal. target: mean luminance; keep: [is this place the pack's own (the birches' foot), its colour, its normal];
  // height(cover, x, y): 0 .. 1 into the alpha of the normal map: how high snow piles there
  async save(name, target, { keep = null, height = null } = {}) {
    const { w: W0, h: H0, S } = this, mean = [0, 0, 0]; let m = 0; for (let i = 0; i < this.M.length; i++) if (this.M[i]) { m++; for (let k = 0; k < 3; k++) mean[k] += this.C[i * 3 + k]; }
    const gain = target / ((0.3 * mean[0] + 0.59 * mean[1] + 0.11 * mean[2]) / m); console.log(name, 'mean', mean.map(v => (v / m * gain).toFixed(4)).join(' '), 'cover', (m / S / S / W0 / H0).toFixed(3));
    for (const [q, f] of [['hi', 1], ['lo', 2]]) {
      const w = W0 / f, h = H0 / f, c = new Float32Array(w * h * 3), a = new Float32Array(w * h), g = new Float32Array(w * h * 3), W = W0 * S, b = f * S;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x;
        if (keep?.[0](x * f, y * f)) { for (let j = 0; j < f * f; j++) { const p = ((y * f + (j / f | 0)) * W0 + x * f + j % f) * 4, t = keep[1][p + 3] / 255 / f / f; a[o] += t; for (let k = 0; k < 3; k++) { c[o * 3 + k] += lin(keep[1][p + k] / 255) * t; g[o * 3 + k] += (keep[2][p + k] / 127.5 - 1) * t; } } continue; }
        for (let j = 0; j < b; j++) for (let i = 0; i < b; i++) { const p = (y * b + j) * W + x * b + i; if (!this.M[p]) continue; const nx = this.G[p * 2] / 127, ny = this.G[p * 2 + 1] / 127; a[o] += 1 / b / b; for (let k = 0; k < 3; k++) c[o * 3 + k] += this.C[p * 3 + k] * gain / b / b; g[o * 3] += nx / b / b; g[o * 3 + 1] -= ny / b / b; g[o * 3 + 2] += Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)) / b / b; } }
      const H = height && height(a, w, h, f); bleed(c, a, w, h); bleed(g, a, w, h);
      const ch = H ? 4 : 3, oc = Buffer.alloc(w * h * 4), on = Buffer.alloc(w * h * ch);
      for (let i = 0; i < a.length; i++) { const l = Math.hypot(g[i * 3], g[i * 3 + 1], g[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) { oc[i * 4 + k] = toS(c[i * 3 + k]); on[i * ch + k] = Math.round((g[i * 3 + k] / l * 0.5 + 0.5) * 255); } oc[i * 4 + 3] = Math.round(sat(a[i]) * 255); if (H) on[i * ch + 3] = Math.max(1, Math.round(sat(H[i]) * 255)); }
      await sharp(oc, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 86, alphaQuality: 92, smartSubsample: true, exact: true, effort: 6 }).toFile(join(TEX, q, name + '_c.webp'));
      await sharp(on, { raw: { width: w, height: h, channels: ch } }).webp({ quality: 76, alphaQuality: 90, smartSubsample: true, exact: true, effort: 6 }).toFile(join(TEX, q, name + '_n.webp'));
    }
  }
}
// divides by the coverage; empty texels take the average of the covered ones around them (mips never pull a background in)
function bleed(C, A, w0, h0) {
  const lv = [{ c: C, a: A, w: w0, h: h0 }]; while (lv.at(-1).h > 1) { const p = lv.at(-1), w = p.w >> 1, h = p.h >> 1, c = new Float32Array(w * h * 3), a = new Float32Array(w * h); for (let i = 0; i < p.w * p.h; i++) { const o = (i / p.w >> 1) * w + ((i % p.w) >> 1); a[o] += p.a[i] / 4; for (let j = 0; j < 3; j++) c[o * 3 + j] += p.c[i * 3 + j] / 4; } lv.push({ c, a, w, h }); }
  const out = new Float32Array(C.length); for (let i = 0; i < w0 * h0; i++) { const x = i % w0, y = i / w0 | 0; for (let l = 0; l < lv.length; l++) { const L = lv[l], o = (y >> l) * L.w + (x >> l); if (L.a[o] < 0.004 && l < lv.length - 1) continue; for (let j = 0; j < 3; j++) out[i * 3 + j] = L.c[o * 3 + j] / Math.max(1e-6, L.a[o]); break; } } C.set(out);
}
const along = P => { const at = []; let l = 0; for (let i = 0; i < P.length - 1; i++) { const [x0, y0] = P[i], [x1, y1] = P[i + 1], d = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0); for (let s = 0; s < d; s++) at.push({ x: x0 + (x1 - x0) * s / d, y: y0 + (y1 - y0) * s / d, a, l: l + s }); l += d; } for (const p of at) p.t = p.l / l; return at; };

// ---------- fir: the cards of src/render/fir.js, 2048 x 1024 ----------
async function fir() {
  const K = new Canvas(...ATLAS, 3), TWIG = [0.12, 0.07, 0.045], OLD = [0.036, 0.075, 0.026], YOUNG = [0.085, 0.145, 0.03];
  const at = (A, x) => { let i = 0; while (i < A.length - 2 && x > A[i + 1][0]) i++; return mix(A[i][1], A[i + 1][1], sat((x - A[i][0]) / (A[i + 1][0] - A[i][0]))); };
  // a shoot: a bent brown twig and its needles, those of the far side first; young: 0 old wood .. 1 this year's tip; v: light that reaches it; nl: needle length (px); down: it hangs, bending toward the ground
  function shoot(inside, x, y, a, len, v, young, nl, w = 1, down = 0) {
    const P = [], bend = (rnd() - 0.5) * 0.014; for (let s = 0; s < len; s++) { a += bend + (rnd() - 0.5) * 0.05 + down * (Math.PI / 2 - a); x += Math.cos(a); y += Math.sin(a); if (!inside(x, y)) break; P.push([x, y, a]); }
    const n = P.length; if (n < nl * 0.8) return P;
    for (let i = 0; i < n; i++) K.line(...P[i], 1, w * (1 - 0.5 * i / n), TWIG, v * 0.9);
    for (let i = 0; i < n; i += nl * 0.085) {
      const [px, py, pa] = P[Math.floor(i)], t = i / n, side = rnd() * 2 - 1, L = nl * (0.8 + 0.4 * rnd()) * (1 - 0.35 * t * t) * Math.min(1, 0.55 + i / 14), b = pa + side * (1.05 - 0.45 * t) + (rnd() - 0.5) * 0.25, tip = young * t, tone = v * (0.62 + 0.62 * rnd()) * (0.75 + 0.45 * tip);
      K.line(px, py, b, L, 0.35 + 0.027 * nl, [0, 1, 2].map(k => mix(OLD[k], YOUNG[k], sat(tip + (rnd() - 0.5) * 0.3))), tone, Math.cos(pa + Math.PI / 2) * side * 0.75, Math.sin(pa + Math.PI / 2) * side * 0.75);   // round: a needle faces the side it stands on
    }
    return P;
  }
  // a spray: its stem and three layers of twigs, from the dark underside to the lit top. sides: [-1, 1] both, [1] hanging below the stem only
  const spray = ([x0, y0, l, h], out, sides, nl, step) => {
    const wob = y0 + (sides.length > 1 ? 0 : 3), W = x => (sides.length > 1 ? Math.sin((x - x0) / l * 9 + y0) * 2.5 * (l / 1000) : 0), inside = (x, y) => { const t = (x - x0) / l, d = y - y0; return t > 0.002 && t < 0.998 && (sides.length > 1 ? Math.abs(d) : d > 1 ? d : 1e9) < h * at(out, t) - nl * 0.45; };
    const stem = along([0, 0.25, 0.5, 0.75, 0.995].map(q => [x0 + q * l, wob + W(x0 + q * l)])), hang = sides.length === 1;
    for (const [layer, dim] of [[0, 0.24], [1, 0.5], [2, 1]]) { let k = layer, next = l * 0.02 + step * rnd();
      for (const p of stem) { if (p.l < next) continue; next = p.l + step * (0.75 + 0.5 * rnd()); const side = sides[k++ % sides.length], inner = 0.34 + 0.66 * p.t, tw = dim * (0.75 + 0.5 * rnd()), a = p.a + side * (hang ? 1.2 + 0.45 * rnd() : 0.78 + 0.3 * rnd());
        // a side twig goes out toward the outline and mostly ends short of it: the edge of the spray is uneven, never the cut of the card
        let room = 0; while (room < h * 3 && inside(p.x + Math.cos(a) * (room + 6), p.y + Math.sin(a) * (room + 6))) room += 4; const len = room * (hang ? 0.2 + 0.8 * rnd() ** 1.2 : [0.6, 0.85, 1][layer] * (0.5 + 0.5 * rnd()));
        const Q = shoot(inside, p.x, p.y, a, len, tw * inner * 0.8, 0.5, nl, 1.1, hang ? 0.012 : 0); let s2 = side, n2 = nl * (0.8 + 0.8 * rnd());
        for (let i = 0; i < Q.length; i++) { if (i < n2) continue; n2 = i + nl * (hang ? 2.4 : 1.05) * (0.7 + 0.6 * rnd()); s2 = -s2; const o = sat(i / (h * 0.6)), u = i / Math.max(1, Q.length); shoot(inside, Q[i][0], Q[i][1], Q[i][2] + s2 * (hang ? 0.35 + 0.3 * rnd() : 0.6 + 0.35 * rnd()), nl * (hang ? 2 + 2.5 * rnd() : 2 + (3.4 + 1.8 * rnd()) * Math.sin(Math.PI * Math.min(1, 0.22 + u * 0.75))), tw * mix(inner, 1, 0.6 * o) * (0.42 + 0.75 * o) * (0.85 + 0.35 * rnd()), 0.4 + 0.6 * o, nl, 0.8, hang ? 0.02 : 0); } } }
    // the stem itself, bare and brown at the bough, needles closing over it toward the tip
    for (const p of stem) K.line(p.x, p.y, p.a, 1.4, 2.6 * (l / 1000 + 0.3) * (1 - 0.6 * p.t), TWIG, 0.3 + 0.35 * p.t, 0, 0);
    let x = 0; for (const p of stem) { if (p.l < x) continue; x = p.l + nl * 0.1; const s = hang ? rnd() * 0.9 : rnd() * 2 - 1; K.line(p.x, p.y, p.a + s * 0.9, nl * (0.9 + 0.3 * rnd()), 0.35 + 0.027 * nl, OLD.map((o, k) => mix(o, YOUNG[k], p.t * 0.7)), (0.28 + 0.75 * p.t) * (0.6 + 0.6 * rnd()), 0, s * 0.7); }
  };
  for (const c of CARDS.bough) spray(c, OUT.bough, [1, -1], 7, 40);
  for (const c of CARDS.fringe) spray(c, OUT.fringe, [1], 7, 21);
  for (const c of CARDS.spray) spray(c, OUT.spray, [1, -1], 10, 40);
  // snow: thickest along the stem, less at the tip of a bough; twigs that hang hold it only at the top
  const height = (A, w, h, f) => { const { H, wide } = snowHeight(A, w, h, f), out = new Float32Array(w * h);
    for (const [kind, cs] of Object.entries(CARDS)) for (const [x0, y0, l, hh] of cs) { const hang = kind === 'fringe'; for (let y = Math.max(0, Math.floor((y0 - (hang ? 0 : hh)) / f)); y < Math.min(h, (y0 + hh) / f); y++) for (let x = Math.floor(x0 / f); x < Math.min(w, (x0 + l) / f); x++) {
      const o = y * w + x, d = Math.abs(y * f - y0), t = (x * f - x0) / l; out[o] = (H[o] + 0.25 * Math.exp(-((d / (24 * (l / 1000 + 0.2))) ** 2)) * wide[o]) * (hang ? sat(1.15 - d / 46) : 1 - 0.35 * sat((t - 0.8) / 0.2)); } }
    return out; };
  await K.save('fir_sprays', 0.0727, { height });
}

// ---------- birch: ~300 px / m ----------
async function birch() {
  const N = 1024, S = 4, K = new Canvas(N, N, S), TWIG = [0.075, 0.05, 0.035], BARK = [0.13, 0.115, 0.1], A = [0.055, 0.125, 0.018], B = [0.095, 0.165, 0.03];
  const SPRAYS = [{ poly: [[657, 4], [888, 44], [968, 240], [980, 372], [905, 480], [812, 496], [660, 491], [530, 330], [541, 128]], stem: [[934, 8], [885, 85], [822, 200], [757, 310], [713, 398], [690, 445], [672, 484]] },
    { poly: [[125, 590], [302, 633], [370, 600], [433, 660], [440, 996], [223, 951], [145, 980], [10, 790], [22, 690]], stem: [[437, 530], [382, 625], [352, 672], [292, 742], [254, 800], [200, 890], [158, 956]] }];
  const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  // a leaf: a broad base drawn out to a point, a pale midrib, tilted its own way
  function leaf(x, y, a, L, v) {
    const dx = Math.cos(a), dy = Math.sin(a), sq = 0.55 + 0.45 * rnd(), w = L * 0.4 * sq, h = rnd(), nx = (rnd() - 0.5) * 1.1, ny = (rnd() - 0.5) * 1.1, c = A.map((p, k) => mix(p, B[k], h)), q = 0.7 / S;
    for (let s = 0; s <= L; s += q) { const t = s / L, half = w * Math.min(1, (t * 4.5) ** 0.6) * (1 - t) ** 0.72 * 1.25 * (1 + 0.1 * Math.sin(s * 5)); for (let k = -half; k <= half; k += q) K.put(x + dx * s - dy * k, y + dy * s + dx * k, c, v * (Math.abs(k) < 0.28 ? 1.25 : k > 0 ? 1.06 : 0.92), nx, ny); }
  }
  for (const { poly, stem } of SPRAYS) {
    const strands = [];   // twigs first, then all leaves back to front, so that no strand is a flat layer of its own
    const twig = (x, y, a, l, r, depth) => { const P = []; let side = rnd() < 0.5 ? 1 : -1, next = l * 0.18; for (let s = 0; s < l; s++) { a += (rnd() - 0.5) * 0.09; x += Math.cos(a); y += Math.sin(a); if (!inside(poly, x, y)) break; P.push([x, y, a, Math.max(0.35, r * (1 - 0.7 * s / l))]); if (depth < 1 + (l > 150) && s > next) { twig(x, y, a + side * (0.5 + 0.4 * rnd()), (l - s) * (0.5 + 0.4 * rnd()) + 25, r * 0.6, depth + 1); side = -side; next = s + 24 + 22 * rnd(); } } if (P.length > 8) strands.push(P); };
    let side = 1, next = 60; const S_ = along(stem); for (const p of S_) { if (p.l < next) continue; next = p.l + 14 + 11 * rnd(); side = -side; twig(p.x, p.y, p.a + side * (0.7 + 0.5 * rnd()), (300 - 200 * p.t) * (0.55 + 0.45 * rnd()), 1.3, 0); }
    const leaves = []; for (const P of strands) { let s = rnd() < 0.5 ? 1 : -1; const z0 = rnd(); for (let i = 5; i < P.length; i += 7.5 + 5.5 * rnd()) { const [x, y, a] = P[i | 0]; s = -s; const b = a + s * (0.5 + 0.6 * rnd()); leaves.push([x + Math.cos(b) * 2.5, y + Math.sin(b) * 2.5, b, 9.5 + 6 * rnd(), z0 * 0.7 + rnd() * 0.3]); } }
    for (const p of S_) K.line(p.x, p.y, p.a, 1.4, 3 * (1 - 0.75 * p.t), p.t < 0.5 ? BARK : TWIG, 0.8, 0, 0);
    for (const P of strands) for (const [x, y, a, r] of P) K.line(x, y, a, 1.3, r, TWIG, 1, 0, 0);
    leaves.sort((p, q) => p[4] - q[4]).forEach(([x, y, a, L, z]) => leaf(x, y, a, L, (0.36 + 0.8 * z) * (0.8 + 0.4 * rnd())));
    console.log('birch: strands', strands.length, 'leaves', leaves.length);
  }
  await K.save('birch_sprays', 0.1633, { keep: [(x, y) => (x < 512 && y < 512) || (x > N * 0.436 && x < N * 0.96 && y > 512), await raw('birch_leaves_c'), await raw('birch_leaves_n')] });
}
const want = process.argv.slice(2); if (!want.length || want.includes('fir')) await fir(); if (!want.length || want.includes('birch')) await birch();
