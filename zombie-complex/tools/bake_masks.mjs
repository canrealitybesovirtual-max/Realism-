// Mask atlas bake (GRAPHICS_PLAN.md phase 3b): the static procedural fields the level shader used to evaluate per pixel
// (each a 3-octave value noise), baked once per lightmap texel into bake/<key>_m.png, same layout as the lightmap.
//   R: large mottle            zcF(xz * 0.23 + y * 0.17)
//   G: leak patches            zcF(xz * 0.16 + 3.7)
//   B: per face kind: floors   zcN(xz * 1.6)  (puddle edge wobble)
//                     ceilings zcF(xz * 0.9)  (damp patch shape)
//                     walls    zcF((al * 0.35, y * 0.05) + 9.1)  (streak source)
//   A: grime noise             zcF(xz * 1.7 + y * 2.3)
// The runtime (zc-look.mjs) reads them with one bilinear tap kept inside the quad's rect; vertex-lit surfaces still
// evaluate the noise. Stored 6 bits per channel as lossless WebP (<key>_m.webp). <key>_m.json holds the lightmap pack signature (the runtime and test.mjs compare it).
// Usage: node zombie-complex/tools/bake_masks.mjs [--only l100]     (a second or two per level)
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildComplex } from '../zc-build.mjs';
import { packLevel } from '../zc-light.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), OUT = join(HERE, '..', 'bake');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };

// the shader's noise, same constants (float rounding differs from a GPU: the pattern is the same kind, not bit-equal)
const fract = x => x - Math.floor(x);
const H = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function N(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = H(ix, iy), b = H(ix + 1, iy), c = H(ix, iy + 1), d = H(ix + 1, iy + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
const F = (x, y) => N(x, y) * 0.55 + N(x * 2.07 + 17.3, y * 2.07 + 17.3) * 0.3 + N(x * 4.31 + 5.1, y * 4.31 + 5.1) * 0.15;
const b8 = v => (Math.max(0, Math.min(63, Math.floor(v * 64))) << 2) | 2;   // 6 bits (+ half step): smooth noise needs no more, and it packs ~3x smaller

export function maskAt(px, py, pz, nx, ny, nz) {
  const mac = F(px * 0.23 + py * 0.17, pz * 0.23 + py * 0.17);
  const leak = F(px * 0.16 + 3.7, pz * 0.16 + 3.7);
  let k;
  if (ny > 0.6) k = N(px * 1.6, pz * 1.6);
  else if (ny < -0.6) k = F(px * 0.9, pz * 0.9);
  else { const l = Math.hypot(nx, nz) || 1, al = (px * -nz + pz * nx) / l; k = F(al * 0.35 + 9.1, py * 0.05 + 9.1); }
  const gn = F(px * 1.7 + py * 2.3, pz * 1.7 + py * 2.3);
  return [mac, leak, k, gn];
}

function run(lv) {
  const t0 = Date.now(), pack = packLevel(lv), { W, H: Hh } = pack, img = new Uint8Array(W * Hh * 4), have = new Uint8Array(W * Hh);
  lv.cells.forEach(c => c.A.q.forEach((q, qi) => {
    const r = c.A.qr[qi], u = [q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]], w = [q.d[0] - q.a[0], q.d[1] - q.a[1], q.d[2] - q.a[2]];
    for (let j = 0; j < r[3]; j++) for (let i = 0; i < r[2]; i++) {
      const s = (i + 0.5) / r[2], t = (j + 0.5) / r[3];
      const m = maskAt(q.a[0] + u[0] * s + w[0] * t, q.a[1] + u[1] * s + w[1] * t, q.a[2] + u[2] * s + w[2] * t, q.n[0], q.n[1], q.n[2]);
      const p = (r[1] + j) * W + r[0] + i;
      for (let ch = 0; ch < 4; ch++) img[4 * p + ch] = b8(m[ch]); have[p] = 1;
    }
  }));
  for (let pass = 0; pass < 2; pass++) {                  // dilate into the 1-texel borders (as the lightmap)
    const add = [];
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (have[p]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= Hh) continue; const qq = Y * W + X;
        if (have[qq]) { add.push(p, qq); break; }
      }
    }
    for (let k = 0; k < add.length; k += 2) { const p = add[k], qq = add[k + 1]; for (let c = 0; c < 4; c++) img[4 * p + c] = img[4 * qq + c]; have[p] = 1; }
  }
  mkdirSync(OUT, { recursive: true });
  const pf = join(OUT, lv.key + '_m.png'), wf = join(OUT, lv.key + '_m.webp');
  writeFileSync(pf, png(W, Hh, img));
  // lossless WebP (exact: keep every channel as baked) via Pillow; the PNG stays if that fails (the runtime tries both)
  const r = spawnSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], "WEBP", lossless=True, method=6, exact=True)', pf, wf]);
  if (r.status === 0) rmSync(pf); else console.warn(`  ${lv.key}: no WebP (${String(r.stderr).trim().split('\n').pop()}), kept the PNG`);
  writeFileSync(join(OUT, lv.key + '_m.json'), JSON.stringify({ key: lv.key, sig: pack.sig, W, H: Hh, ver: 1 }));
  console.log(`${lv.key}: mask atlas ${W}x${Hh} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
function png(W, H, rgba) {
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) {                           // filter 3 (average of left and up): the fields are smooth, so rows compress well
    const o = y * (W * 4 + 1); raw[o] = 3;
    for (let x = 0; x < W * 4; x++) { const i = y * W * 4 + x, a = x >= 4 ? rgba[i - 4] : 0, b = y ? rgba[i - W * 4] : 0; raw[o + 1 + x] = (rgba[i] - ((a + b) >> 1)) & 255; }
  }
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 6; ih[10] = 0; ih[11] = 0; ih[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const only = arg('only', ''), cx = buildComplex();
  for (const lv of cx.levels) if (lv.rep && (!only || only === lv.key)) run(lv);
}
