// Forest-floor decal atlas (round 2 forest realism): assets/veg/tex/{hi,lo}/litter_{c,n}.webp,
// 2 x 2 cells, each a ground patch with a ragged alpha edge, drawn flat on the terrain by the
// 'litter' vegetation kind (src/render/veg.js, placed by src/gen/chunk.js):
//   0 needle duff (dark decomposed layer + dense needles; the ring at every trunk base)
//   1 fresh needles over duff with a few cones (open needle carpet)
//   2 brown leaf litter (birch / aspen leaves among the conifers)
//   3 moss cushion (feather moss in moist hollows)
// Sources (CC0, ambientCG, assets-src/veg/acg/): PineNeedles001 (needle sprigs: colour + opacity),
// ScatteredLeaves009 (dry leaf carpet: colour, normal, displacement), Moss002 (moss: colour,
// normal, displacement). Needles are scattered sprite by sprite (deterministic), leaves and moss are
// cut out of their carpets along the displacement (whole leaves / cushion edges), then a blob mask
// frays the patch edge. Rendered at 2x and downsampled. Normal map: needles from the composed
// height, leaves / moss from their own normal maps.
// node tools/build_veg_litter.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src', 'veg', 'acg'), OUT = join(H, '..', 'assets', 'veg', 'tex');
const C = 1024, A = 2 * C;   // cell size at 2x, atlas size at 2x
const raw = async (f, ch) => { const { data, info } = await sharp(join(SRC, f)).removeAlpha().ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height, ch: 4 }; };
const gray = async f => { const { data, info } = await sharp(join(SRC, f)).greyscale().raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height }; };
let s0 = 12345; const rnd = () => { s0 = (s0 + 0x6d2b79f5) >>> 0; let t = s0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// value noise (tileable not needed: one patch per cell)
const vh = (x, y, s) => { let h = Math.imul(x * 374761393 + y * 668265263 + s * 2147483647, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y, s) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (vh(xi, yi, s) * (1 - u) + vh(xi + 1, yi, s) * u) * (1 - v) + (vh(xi, yi + 1, s) * (1 - u) + vh(xi + 1, yi + 1, s) * u) * v; };
const fbm = (x, y, s, o = 4) => { let a = 0, m = 0.5, n = 0; for (let i = 0; i < o; i++) { a += vn(x, y, s + i * 7) * m; n += m; m *= 0.5; x *= 2.03; y *= 2.03; } return a / n; };
const sm = (a, b, t) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t); };

// atlas buffers (2x): colour RGBA (linear-ish sRGB values 0..255 as floats), height, normal
const col = new Float32Array(A * A * 4), hgt = new Float32Array(A * A), nrm = new Float32Array(A * A * 3), useN = new Uint8Array(A * A);
// patch shape for cell (cx, cy): 1 in the core, fraying to 0 at a noisy radius
function blob(u, v, seed, r0 = 0.36) {
  const dx = u - 0.5, dy = v - 0.5, a = Math.atan2(dy, dx), r = Math.hypot(dx, dy);
  const rr = r0 * (0.68 + 0.5 * fbm(Math.cos(a) * 1.9 + 3, Math.sin(a) * 1.9 + 3, seed, 3) + 0.22 * (fbm(u * 7, v * 7, seed + 5, 3) - 0.5));
  return 1 - sm(rr * 0.72, rr * 1.18, r);
}
function over(i, r, g, b, a, h) { const o = i * 4, ia = 1 - a; col[o] = r * a + col[o] * ia; col[o + 1] = g * a + col[o + 1] * ia; col[o + 2] = b * a + col[o + 2] * ia; col[o + 3] = Math.min(255, col[o + 3] + 255 * a * (1 - col[o + 3] / 255)); if (h !== undefined && a > 0.35) hgt[i] = Math.max(hgt[i], h); }

// ---- needle sprites (connected components of the opacity mask) ----
const NC = await raw('PineNeedles001/PineNeedles001_1K-PNG_Color.png'), NO = await gray('PineNeedles001/PineNeedles001_1K-PNG_Opacity.png');
const seen = new Uint8Array(NO.w * NO.h), sprites = [];
for (let y = 0; y < NO.h; y++) for (let x = 0; x < NO.w; x++) {
  const k = y * NO.w + x; if (seen[k] || NO.d[k] < 40) continue;
  let x0 = x, x1 = x, y0 = y, y1 = y, n = 0; const st = [k]; seen[k] = 1;
  while (st.length) { const q = st.pop(), qx = q % NO.w, qy = (q / NO.w) | 0; n++; x0 = Math.min(x0, qx); x1 = Math.max(x1, qx); y0 = Math.min(y0, qy); y1 = Math.max(y1, qy);
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const X = qx + a, Y = qy + b; if (X < 0 || Y < 0 || X >= NO.w || Y >= NO.h) continue; const kk = Y * NO.w + X; if (!seen[kk] && NO.d[kk] >= 40) { seen[kk] = 1; st.push(kk); } } }
  if (n > 200) sprites.push({ x0, y0, x1, y1, len: Math.hypot(x1 - x0, y1 - y0) });
}
console.log('needle sprites', sprites.length);
// draw a sprite rotated by ang, its long side scaled to len px, centred at (cx, cy) in atlas px
function needle(cx, cy, len, ang, tint, h, cellX, cellY) {
  const s = sprites[Math.floor(rnd() * sprites.length)], sc = len / s.len, ca = Math.cos(ang), sa = Math.sin(ang);
  const hw = (s.x1 - s.x0) * 0.5 * sc, hh = (s.y1 - s.y0) * 0.5 * sc, R = Math.ceil(Math.hypot(hw, hh)) + 1, mx = (s.x0 + s.x1) * 0.5, my = (s.y0 + s.y1) * 0.5;
  for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
    if (x < cellX || y < cellY || x >= cellX + C || y >= cellY + C) continue;
    const dx = x - cx, dy = y - cy, sx = (ca * dx + sa * dy) / sc + mx, sy = (-sa * dx + ca * dy) / sc + my;
    if (sx < s.x0 || sy < s.y0 || sx > s.x1 || sy > s.y1) continue;
    const k = (sy | 0) * NO.w + (sx | 0), a = NO.d[k] / 255; if (a < 0.05) continue;
    const o = k * 4; over(y * A + x, NC.d[o] * tint[0], NC.d[o + 1] * tint[1], NC.d[o + 2] * tint[2], a, h);
  }
}
function needleCell(cx0, cy0, seed, fresh, cones) {
  // decomposed duff under the needles (dark brown, mottled), only in the core
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const u = x / C, v = y / C, b = blob(u, v, seed, 0.34), n = fbm(u * 14, v * 14, seed + 9);
    const a = sm(0.35, 0.8, b) * sm(0.25, 0.55, fbm(u * 5, v * 5, seed + 3) + b * 0.35) * (fresh ? 0.7 : 1); if (a <= 0) continue;
    const t = 0.7 + 0.55 * n, i = (cy0 + y) * A + cx0 + x;
    over(i, 52 * t, 44 * t, 35 * t, a); hgt[i] = 0.15 * a + 0.1 * n;
  }
  // needles: dense inside the patch, thinning past its edge (frayed outline)
  const N = fresh ? 15000 : 21000;
  for (let k = 0; k < N; k++) {
    const u = rnd(), v = rnd(), b = blob(u, v, seed, 0.38); if (rnd() > b * b * 0.95 + 0.025 * sm(0.46, 0.36, Math.hypot(u - 0.5, v - 0.5))) continue;
    const grey = rnd(), f = fresh ? 0.95 : 0.78, tint = grey < 0.45 ? [0.66 * f, 0.66 * f, 0.64 * f] : grey < 0.85 ? [0.84 * f, 0.76 * f, 0.66 * f] : [0.98 * f, 0.84 * f, 0.64 * f];
    needle(cx0 + u * C, cy0 + v * C, 22 + rnd() * 34, rnd() * 6.283, tint, 0.3 + 0.7 * (k / N), cx0, cy0);
  }
  for (let k = 0; k < cones; k++) {   // spruce cones: brown cylinders with scale bands, 5-8 cm
    const u = 0.25 + rnd() * 0.5, v = 0.25 + rnd() * 0.5, L = 46 + rnd() * 26, W = L * 0.36, ang = rnd() * 6.283, ca = Math.cos(ang), sa = Math.sin(ang), cx = cx0 + u * C, cy = cy0 + v * C;
    for (let y = Math.floor(cy - L); y <= cy + L; y++) for (let x = Math.floor(cx - L); x <= cx + L; x++) {
      const dx = x - cx, dy = y - cy, p = (ca * dx + sa * dy) / (L * 0.5), q = (-sa * dx + ca * dy) / (W * 0.5 * (1 - 0.35 * p * p));
      const r = p * p + q * q; if (r > 1) continue;
      const sc = 0.6 + 0.4 * Math.abs(Math.sin(p * 9 + Math.abs(q) * 3)), sh = 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - q * q));
      over(y * A + x, 92 * sc * sh, 62 * sc * sh, 38 * sc * sh, Math.min(1, (1 - r) * 6), 1.4 * Math.sqrt(1 - r));
    }
  }
}
// carpet cut-out (leaves / moss): colour + normal from the scan, kept where its displacement stands
// above a threshold that rises toward the patch edge (whole leaves / cushions fall away first)
async function carpetCell(cx0, cy0, seed, base, grade, cut) {
  const Cc = await raw(base + '_Color.png'), Cn = await raw(base + '_NormalGL.png'), Cd = await gray(base + '_Displacement.png');
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const u = x / C, v = y / C, b = blob(u, v, seed, 0.37), sx = Math.floor(u * Cc.w * 0.999), sy = Math.floor(v * Cc.h * 0.999), k = sy * Cc.w + sx;
    const d = Cd.d[k] / 255, a = sm(cut[0], cut[1], d + (b - 1) * cut[2]) * sm(0.02, 0.2, b); if (a <= 0.003) continue;
    const i = (cy0 + y) * A + cx0 + x, o = k * 4, [r, g, bb] = grade(Cc.d[o], Cc.d[o + 1], Cc.d[o + 2], u, v);
    over(i, r, g, bb, a);
    nrm[i * 3] = Cn.d[o] / 127.5 - 1; nrm[i * 3 + 1] = Cn.d[o + 1] / 127.5 - 1; nrm[i * 3 + 2] = Cn.d[o + 2] / 127.5 - 1; useN[i] = 1;
  }
}
needleCell(0, 0, 11, false, 0);
needleCell(C, 0, 23, true, 5);
// leaves: desaturated, darker, a little greyer (wet northern litter, not autumn gold)
await carpetCell(0, C, 37, 'ScatteredLeaves009/ScatteredLeaves009_1K-PNG', (r, g, b, u, v) => { const L = 0.3 * r + 0.59 * g + 0.11 * b, t = 0.62 + 0.25 * fbm(u * 6, v * 6, 41); return [(L + (r - L) * 0.6) * t * 0.92, (L + (g - L) * 0.6) * t * 0.85, (L + (b - L) * 0.6) * t * 0.75]; }, [0.12, 0.38, 0.6]);
// moss: lawn-green scan pulled to olive feather moss, brighter tips
await carpetCell(C, C, 53, 'Moss002/Moss002_1K-PNG', (r, g, b, u, v) => { const L = 0.3 * r + 0.59 * g + 0.11 * b, t = 0.8 + 0.3 * fbm(u * 5, v * 5, 59); return [(L + (r - L) * 0.4) * 1.02 * t, (L + (g - L) * 0.4) * 0.95 * t, (L + (b - L) * 0.4) * 0.62 * t]; }, [0.22, 0.48, 0.45]);

// normal map: needles from the composed height (Sobel), carpets from their scans
const out = Buffer.alloc(A * A * 4), nb = Buffer.alloc(A * A * 4);
for (let y = 0; y < A; y++) for (let x = 0; x < A; x++) {
  const i = y * A + x, o = i * 4, a = col[o + 3];
  // un-premultiply against the coverage so the alpha-cut edge keeps the needle colour
  const k = a > 0 ? 255 / Math.max(a, 1) : 0; out[o] = Math.min(255, col[o] * k); out[o + 1] = Math.min(255, col[o + 1] * k); out[o + 2] = Math.min(255, col[o + 2] * k); out[o + 3] = a;
  let nx, ny, nz;
  if (useN[i]) { nx = nrm[i * 3]; ny = nrm[i * 3 + 1]; nz = nrm[i * 3 + 2]; }
  else { const h = (X, Y) => hgt[Math.min(A - 1, Math.max(0, Y)) * A + Math.min(A - 1, Math.max(0, X))]; nx = -(h(x + 1, y) - h(x - 1, y)) * 2.5; ny = (h(x, y + 1) - h(x, y - 1)) * 2.5; nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
  nb[o] = (nx * 0.5 + 0.5) * 255; nb[o + 1] = (ny * 0.5 + 0.5) * 255; nb[o + 2] = (nz * 0.5 + 0.5) * 255; nb[o + 3] = 255;
}
for (const [q, px] of [['hi', 1024], ['lo', 512]]) {
  mkdirSync(join(OUT, q), { recursive: true });
  await sharp(out, { raw: { width: A, height: A, channels: 4 } }).resize(px, px, { kernel: 'lanczos3' }).webp({ quality: 88, alphaQuality: 100 }).toFile(join(OUT, q, 'litter_c.webp'));
  await sharp(nb, { raw: { width: A, height: A, channels: 4 } }).removeAlpha().resize(px, px, { kernel: 'lanczos3' }).webp({ quality: 90 }).toFile(join(OUT, q, 'litter_n.webp'));
}
console.log('litter atlas written');
