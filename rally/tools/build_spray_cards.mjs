// Foliage of the LOLIPOP firs and birches: node tools/build_spray_cards.mjs [fir] [birch]   (~20 s, ~600 MB)
// Writes assets/veg/lolipop/tex/{hi,lo}/{fir,birch}_sprays_{c,n}.webp: the pack's sprays drawn again on the same cards.
// The pack's birch leaves are 11 cm across and its fir shoots 6 cm wide and evenly lit, which reads as cut-out paper
// from a car. Here every shoot and leaf has its true size:
//  fir    shoots 3 cm wide, set with single needles; three layers, the lower ones dark, so a spray has depth inside; dark
//         and brown toward the bough, light at the young tips; every shoot is round in the normal map
//  birch  leaves of 3 to 5 cm on thin hanging twigs, gaps between the strands, each leaf at its own angle and tone
// The stems run where the pack draws them and nothing leaves the pack's outline, so the cards of every LOD fit. Colours are
// scaled to the mean of the pack's (the grade in src/render/treelook.js stays valid). The birch atlas keeps its trunk foot.
import sharp from 'sharp';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
sharp.cache(false);
const TEX = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'veg', 'lolipop', 'tex'), N = 1024, S = 4;
let sd = 21; const rnd = () => { sd = (sd + 0x6d2b79f5) >>> 0; let t = Math.imul(sd ^ (sd >>> 15), sd | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const lin = x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), toS = x => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)), mix = (a, b, t) => a + (b - a) * t, sat = x => Math.min(1, Math.max(0, x));
const raw = async f => (await sharp(join(TEX, 'hi', f + '.webp')).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;

// one atlas under construction: the last stroke on a sample wins (painter's order). In px of the 1024 atlas, y down
class Canvas {
  constructor(src, nor) { Object.assign(this, { src, nor, C: new Float32Array(N * S * N * S * 3), G: new Int8Array(N * S * N * S * 2), M: new Uint8Array(N * S * N * S) }); }
  put(x, y, c, v, nx, ny) { const i = Math.round(x * S), j = Math.round(y * S); if (i < 0 || j < 0 || i >= N * S || j >= N * S) return; const o = j * N * S + i; this.M[o] = 1; for (let k = 0; k < 3; k++) this.C[o * 3 + k] = c[k] * v; this.G[o * 2] = nx * 127; this.G[o * 2 + 1] = ny * 127; }
  // a tapering stroke; its normal leans to (nx, ny)
  line(x, y, a, len, w, c, v, nx = 0, ny = 0) { const dx = Math.cos(a), dy = Math.sin(a), q = 0.7 / S; for (let s = 0; s <= len; s += q) { const h = w * (1 - 0.65 * s / len); for (let k = -h; k <= h; k += q) this.put(x + dx * s - dy * k, y + dy * s + dx * k, c, v * (0.8 + 0.3 * s / len), nx, ny); } }
  // files: colour with coverage, normal; keep(x, y): this place is the pack's own (the birches' foot)
  async save(name, keep) {
    const mean = [0, 0, 0], old = [0, 0, 0]; let m = 0, n = 0;
    for (let i = 0; i < N * N; i++) if (!keep(i % N, i / N | 0) && this.src[i * 4 + 3] > 127) { n++; for (let k = 0; k < 3; k++) old[k] += lin(this.src[i * 4 + k] / 255); }
    for (let i = 0; i < this.M.length; i++) if (this.M[i]) { m++; for (let k = 0; k < 3; k++) mean[k] += this.C[i * 3 + k]; }
    const L = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], gain = L(old) / n / (L(mean) / m); console.log(name, 'pack mean', old.map(v => (v / n).toFixed(4)).join(' '), 'new mean', mean.map(v => (v / m * gain).toFixed(4)).join(' '), 'cover', (m / S / S / n).toFixed(2));
    for (const [q, size] of [['hi', N], ['lo', N / 2]]) {
      const f = N / size, c = new Float32Array(size * size * 3), a = new Float32Array(size * size), g = new Float32Array(size * size * 3), W = N * S, b = f * S;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const o = y * size + x;
        if (keep(x * f, y * f)) { for (let j = 0; j < f * f; j++) { const p = ((y * f + (j / f | 0)) * N + x * f + j % f) * 4, w = this.src[p + 3] / 255 / f / f; a[o] += w; for (let k = 0; k < 3; k++) { c[o * 3 + k] += lin(this.src[p + k] / 255) * w; g[o * 3 + k] += (this.nor[p + k] / 127.5 - 1) * w; } } continue; }
        for (let j = 0; j < b; j++) for (let i = 0; i < b; i++) { const p = (y * b + j) * W + x * b + i; if (!this.M[p]) continue; const nx = this.G[p * 2] / 127, ny = this.G[p * 2 + 1] / 127; a[o] += 1 / b / b; for (let k = 0; k < 3; k++) c[o * 3 + k] += this.C[p * 3 + k] * gain / b / b; g[o * 3] += nx / b / b; g[o * 3 + 1] -= ny / b / b; g[o * 3 + 2] += Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)) / b / b; } }
      bleed(c, a, size); bleed(g, a, size);
      const oc = Buffer.alloc(size * size * 4), on = Buffer.alloc(size * size * 3);
      for (let i = 0; i < a.length; i++) { const l = Math.hypot(g[i * 3], g[i * 3 + 1], g[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) { oc[i * 4 + k] = toS(c[i * 3 + k]); on[i * 3 + k] = Math.round((g[i * 3 + k] / l * 0.5 + 0.5) * 255); } oc[i * 4 + 3] = Math.round(sat(a[i]) * 255); }
      await sharp(oc, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 86, alphaQuality: 92, smartSubsample: true, exact: true, effort: 6 }).toFile(join(TEX, q, name + '_c.webp'));
      await sharp(on, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 76, smartSubsample: true, effort: 6 }).toFile(join(TEX, q, name + '_n.webp'));
    }
  }
}
// divides by the coverage; empty texels take the average of the covered ones around them (mips never pull a background in)
function bleed(C, A, n0) {
  const lv = [{ c: C, a: A, n: n0 }]; while (lv.at(-1).n > 1) { const p = lv.at(-1), n = p.n >> 1, c = new Float32Array(n * n * 3), a = new Float32Array(n * n); for (let i = 0; i < p.n * p.n; i++) { const o = (i / p.n >> 1) * n + ((i % p.n) >> 1); a[o] += p.a[i] / 4; for (let j = 0; j < 3; j++) c[o * 3 + j] += p.c[i * 3 + j] / 4; } lv.push({ c, a, n }); }
  const out = new Float32Array(C.length); for (let i = 0; i < n0 * n0; i++) { const x = i % n0, y = i / n0 | 0; for (let l = 0; l < lv.length; l++) { const L = lv[l], o = (y >> l) * L.n + (x >> l); if (L.a[o] < 0.004 && l < lv.length - 1) continue; for (let j = 0; j < 3; j++) out[i * 3 + j] = L.c[o * 3 + j] / Math.max(1e-6, L.a[o]); break; } } C.set(out);
}
// inside the pack's outline of a spray: its coverage averaged over ~r px, so the gaps between its twigs count as inside
function outline(src, r, min) {
  let A = Float32Array.from({ length: N * N }, (_, i) => src[i * 4 + 3] / 255); for (let p = 0; p < 4; p++) { const B = new Float32Array(N * N), st = p & 1 ? N : 1; for (let u = 0; u < N; u++) { const o = u * (p & 1 ? 1 : N); let s = 0; for (let v = -r; v < N; v++) { if (v + r < N) s += A[o + (v + r) * st]; if (v - r - 1 >= 0) s -= A[o + (v - r - 1) * st]; if (v >= 0) B[o + v * st] = s / (2 * r + 1); } } A = B; }
  return (x, y) => x >= 1 && y >= 1 && x < N - 1 && y < N - 1 && A[(y | 0) * N + (x | 0)] > min;
}
const along = P => { const at = []; let l = 0; for (let i = 0; i < P.length - 1; i++) { const [x0, y0] = P[i], [x1, y1] = P[i + 1], d = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0); for (let s = 0; s < d; s++) at.push({ x: x0 + (x1 - x0) * s / d, y: y0 + (y1 - y0) * s / d, a, l: l + s }); l += d; } for (const p of at) p.t = p.l / l; return at; };

// ---------- fir: ~650 px / m ----------
async function fir() {
  const src = await raw('fir_needles_c'), K = new Canvas(src), inside = outline(src, 9, 0.2);
  const TWIG = [0.12, 0.07, 0.045], OLD = [0.036, 0.075, 0.026], YOUNG = [0.085, 0.145, 0.03];
  // a shoot: a bent brown twig and its needles, those of the far side first; young: 0 old wood .. 1 this year's tip; v: light that reaches it
  function shoot(x, y, a, len, v, young, w = 1) {
    const P = [], bend = (rnd() - 0.5) * 0.012; for (let s = 0; s < len; s++) { a += bend + (rnd() - 0.5) * 0.05; x += Math.cos(a); y += Math.sin(a); if (!inside(x, y)) break; P.push([x, y, a]); }
    const n = P.length; if (n < 9) return P;
    for (let i = 0; i < n; i++) K.line(...P[i], 1, w * (1 - 0.5 * i / n), TWIG, v * 0.9);
    for (let i = 0; i < n; i += 0.8) {
      const [px, py, pa] = P[Math.floor(i)], t = i / n, side = rnd() * 2 - 1, L = (8 + 4 * rnd()) * (1 - 0.35 * t * t) * Math.min(1, 0.55 + i / 14), b = pa + side * (1.05 - 0.45 * t) + (rnd() - 0.5) * 0.25, tip = young * t, tone = v * (0.62 + 0.62 * rnd()) * (0.75 + 0.45 * tip);
      K.line(px, py, b, L, 0.62, [0, 1, 2].map(k => mix(OLD[k], YOUNG[k], sat(tip + (rnd() - 0.5) * 0.3))), tone, Math.cos(pa + Math.PI / 2) * side * 0.75, Math.sin(pa + Math.PI / 2) * side * 0.75);   // round: a needle faces the side it stands on
    }
    return P;
  }
  // stems from the bough to the tip, as the pack draws them, and how long its side twigs get
  for (const [stem, reach] of [[[[1016, 290], [880, 302], [790, 286], [740, 283], [640, 284], [560, 290], [460, 302], [330, 296], [210, 304]], 330], [[[18, 758], [110, 748], [170, 750], [240, 768], [330, 762], [440, 756], [560, 748], [672, 738]], 250], [[[820, 597], [812, 690], [822, 780], [832, 860], [826, 994]], 170], [[[113, 50], [108, 130], [100, 190], [120, 280], [118, 360]], 0]]) {
    const A = along(stem);
    for (const [layer, step, dim] of [[0, 14, 0.24], [1, 14, 0.52], [2, 19, 1]]) {   // from the dark underside to the lit top
      if (reach) { let side = 1, next = 8; for (const p of A) { if (p.l < next) continue; next = p.l + step * (0.7 + 0.6 * rnd()); side = -side; const a = p.a + side * (0.75 + 0.4 * rnd()), inner = 0.34 + 0.66 * p.t, tw = dim * (0.75 + 0.5 * rnd());
        const Q = shoot(p.x, p.y, a, reach * (0.55 + 0.45 * rnd()), tw * inner * 0.8, 0.5, 1.1); let s2 = side, n2 = 10 + 8 * rnd();
        for (let i = 0; i < Q.length; i++) { if (i < n2) continue; n2 = i + 12 + 9 * rnd(); s2 = -s2; const out = sat(i / 150); shoot(...Q[i].slice(0, 2), Q[i][2] + s2 * (0.6 + 0.35 * rnd()), (32 + 48 * rnd()) * (1 - 0.3 * i / Q.length), tw * mix(inner, 1, 0.6 * out) * (0.42 + 0.75 * out) * (0.85 + 0.35 * rnd()), 0.4 + 0.6 * out); } } }
    }
    // the stem itself, bare and brown at the bough, needles closing over it toward the tip
    for (const p of A) K.line(p.x, p.y, p.a, 1.4, 2.6 * (1 - 0.6 * p.t), TWIG, 0.3 + 0.35 * p.t, -Math.sin(p.a) * 0.2, 0);
    let x = 0; for (const p of A) { if (p.l < x) continue; x = p.l + 1; const s = rnd() * 2 - 1; K.line(p.x, p.y, p.a + s * 0.9, 9 + 3 * rnd(), 0.62, OLD.map((o, k) => mix(o, YOUNG[k], p.t * 0.7)), (0.28 + 0.75 * p.t) * (0.6 + 0.6 * rnd()), -Math.sin(p.a) * s * 0.7, Math.cos(p.a) * s * 0.7); }
  }
  await K.save('fir_sprays', () => false);
}

// ---------- birch: ~300 px / m ----------
async function birch() {
  const K = new Canvas(await raw('birch_leaves_c'), await raw('birch_leaves_n')), TWIG = [0.075, 0.05, 0.035], BARK = [0.13, 0.115, 0.1], A = [0.055, 0.125, 0.018], B = [0.095, 0.165, 0.03];
  const SPRAYS = [{ poly: [[657, 4], [888, 44], [968, 240], [980, 372], [905, 480], [812, 496], [660, 491], [530, 330], [541, 128]], stem: [[934, 8], [885, 85], [822, 200], [757, 310], [713, 398], [690, 445], [672, 484]] },
    { poly: [[125, 590], [302, 633], [370, 600], [433, 660], [440, 996], [223, 951], [145, 980], [10, 790], [22, 690]], stem: [[437, 530], [382, 625], [352, 672], [292, 742], [254, 800], [200, 890], [158, 956]] }];
  const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  // a leaf: a broad base drawn out to a point, hanging from its stalk, a pale midrib, tilted its own way
  function leaf(x, y, a, L, v) {
    const dx = Math.cos(a), dy = Math.sin(a), sq = 0.55 + 0.45 * rnd(), w = L * 0.4 * sq, h = rnd(), nx = (rnd() - 0.5) * 1.1, ny = (rnd() - 0.5) * 1.1, c = A.map((p, k) => mix(p, B[k], h)), q = 0.7 / S;
    for (let s = 0; s <= L; s += q) { const t = s / L, half = w * Math.min(1, (t * 4.5) ** 0.6) * (1 - t) ** 0.72 * 1.25 * (1 + 0.1 * Math.sin(s * 5)); for (let k = -half; k <= half; k += q) K.put(x + dx * s - dy * k, y + dy * s + dx * k, c, v * (Math.abs(k) < 0.28 ? 1.25 : k > 0 ? 1.06 : 0.92), nx, ny); }
  }
  for (const { poly, stem } of SPRAYS) {
    const strands = [];   // twigs first, then all leaves back to front, so that no strand is a flat layer of its own
    const twig = (x, y, a, l, r, depth) => { const P = []; let side = rnd() < 0.5 ? 1 : -1, next = l * 0.18; for (let s = 0; s < l; s++) { a += (Math.PI / 2 - a) * 0.006 * (1 + depth) + (rnd() - 0.5) * 0.09; x += Math.cos(a); y += Math.sin(a); if (!inside(poly, x, y)) break; P.push([x, y, a, Math.max(0.35, r * (1 - 0.7 * s / l))]); if (depth < 1 + (l > 150) && s > next) { twig(x, y, a + side * (0.5 + 0.4 * rnd()), (l - s) * (0.5 + 0.4 * rnd()) + 25, r * 0.6, depth + 1); side = -side; next = s + 24 + 22 * rnd(); } } if (P.length > 8) strands.push(P); };
    let side = 1, next = 60; const S_ = along(stem); for (const p of S_) { if (p.l < next) continue; next = p.l + 14 + 11 * rnd(); side = -side; twig(p.x, p.y, p.a + side * (0.7 + 0.5 * rnd()), (300 - 200 * p.t) * (0.55 + 0.45 * rnd()), 1.3, 0); }
    const leaves = []; for (const P of strands) { let s = rnd() < 0.5 ? 1 : -1; const z0 = rnd(); for (let i = 5; i < P.length; i += 7.5 + 5.5 * rnd()) { const [x, y, a] = P[i | 0]; s = -s; const b = mix(a + s * (0.5 + 0.6 * rnd()), Math.PI / 2, 0.35); leaves.push([x + Math.cos(b) * 2.5, y + Math.sin(b) * 2.5, b, 9.5 + 6 * rnd(), z0 * 0.7 + rnd() * 0.3]); } }
    for (const p of S_) K.line(p.x, p.y, p.a, 1.4, 3 * (1 - 0.75 * p.t), p.t < 0.5 ? BARK : TWIG, 0.8, 0, 0);
    for (const P of strands) for (const [x, y, a, r] of P) K.line(x, y, a, 1.3, r, TWIG, 1, 0, 0);
    leaves.sort((p, q) => p[4] - q[4]).forEach(([x, y, a, L, z]) => leaf(x, y, a, L, (0.36 + 0.8 * z) * (0.8 + 0.4 * rnd())));
    console.log('birch: strands', strands.length, 'leaves', leaves.length);
  }
  await K.save('birch_sprays', (x, y) => (x < 512 && y < 512) || (x > N * 0.436 && x < N * 0.96 && y > 512));
}
const want = process.argv.slice(2); if (!want.length || want.includes('fir')) await fir(); if (!want.length || want.includes('birch')) await birch();
