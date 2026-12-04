// tiny software rasterizer for previews: node raster.mjs in.glb out.png view [size]
// views: front (+Z looking -Z), side (+X), top, back, iso
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
export async function loadTris(file) {
  const doc = await io.read(file); const tris = [];
  const texCache = new Map();
  for (const n of doc.getRoot().listNodes()) { const m = n.getMesh(); if (!m) continue; const wm = n.getWorldMatrix();
    for (const p of m.listPrimitives()) {
      const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), ix = p.getIndices();
      const mat = p.getMaterial(); let tex = null; const t = mat && mat.getBaseColorTexture();
      if (t) { if (!texCache.has(t)) { const { data, info } = await sharp(t.getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); texCache.set(t, { data, w: info.width, h: info.height }); } tex = texCache.get(t); }
      const col = mat ? mat.getBaseColorFactor() : [1, 1, 1, 1];
      const N = ix ? ix.getCount() : pos.getCount(); const v = [0, 0, 0], u = [0, 0];
      const W = i => { pos.getElement(i, v); return [0, 1, 2].map(k => wm[k] * v[0] + wm[4 + k] * v[1] + wm[8 + k] * v[2] + wm[12 + k]); };
      for (let i = 0; i < N; i += 3) { const id = ix ? [ix.getScalar(i), ix.getScalar(i + 1), ix.getScalar(i + 2)] : [i, i + 1, i + 2];
        tris.push({ p: id.map(W), uv: uv ? id.map(j => { uv.getElement(j, u); return [u[0], u[1]]; }) : null, tex, col, mask: mat && mat.getAlphaMode() === 'MASK' });
      }
    } }
  return tris;
}
export function render(tris, { view = 'front', size = 512, bg = [40, 70, 40] } = {}) {
  const rot = { front: p => [p[0], p[1], p[2]], back: p => [-p[0], p[1], -p[2]], side: p => [-p[2], p[1], p[0]], left: p => [p[2], p[1], -p[0]], top: p => [p[0], -p[2], p[1]],
    iso: p => { const a = 0.6, b = 0.35; const x = p[0] * Math.cos(a) + p[2] * Math.sin(a), z = -p[0] * Math.sin(a) + p[2] * Math.cos(a); return [x, p[1] * Math.cos(b) - z * Math.sin(b), p[1] * Math.sin(b) + z * Math.cos(b)]; } }[view];
  const T = tris.map(t => ({ ...t, q: t.p.map(rot) }));
  let min = [1e9, 1e9], max = [-1e9, -1e9];
  for (const t of T) for (const q of t.q) for (let k = 0; k < 2; k++) { min[k] = Math.min(min[k], q[k]); max[k] = Math.max(max[k], q[k]); }
  const span = Math.max(max[0] - min[0], max[1] - min[1]) * 1.06, cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2, s = size / span;
  const img = Buffer.alloc(size * size * 3), zb = new Float32Array(size * size).fill(-1e9);
  for (let i = 0; i < size * size; i++) img.set(bg, i * 3);
  const L = [0.4, 0.7, 0.6]; const ln = Math.hypot(...L); L.forEach((x, i) => L[i] = x / ln);
  for (const t of T) {
    const P = t.q.map(q => [(q[0] - cx) * s + size / 2, size / 2 - (q[1] - cy) * s, q[2]]);
    const e1 = t.q[1].map((x, i) => x - t.q[0][i]), e2 = t.q[2].map((x, i) => x - t.q[0][i]);
    let nrm = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const nl = Math.hypot(...nrm) || 1; nrm = nrm.map(x => x / nl);
    const sh = 0.35 + 0.65 * Math.abs(nrm[0] * L[0] + nrm[1] * L[1] + nrm[2] * L[2]);
    const x0 = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), x1 = Math.min(size - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), y1 = Math.min(size - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
    const d = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]); if (Math.abs(d) < 1e-12) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const a = ((P[1][1] - P[2][1]) * (x + .5 - P[2][0]) + (P[2][0] - P[1][0]) * (y + .5 - P[2][1])) / d, b = ((P[2][1] - P[0][1]) * (x + .5 - P[2][0]) + (P[0][0] - P[2][0]) * (y + .5 - P[2][1])) / d, c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue; const z = a * P[0][2] + b * P[1][2] + c * P[2][2]; const k = y * size + x; if (z <= zb[k]) continue;
      let rgb = [t.col[0] * 255, t.col[1] * 255, t.col[2] * 255];
      if (t.tex && t.uv) { let u = a * t.uv[0][0] + b * t.uv[1][0] + c * t.uv[2][0], v = a * t.uv[0][1] + b * t.uv[1][1] + c * t.uv[2][1]; u -= Math.floor(u); v -= Math.floor(v);
        const tx = Math.min(t.tex.w - 1, Math.floor(u * t.tex.w)), ty = Math.min(t.tex.h - 1, Math.floor(v * t.tex.h)), o = (ty * t.tex.w + tx) * 4;
        if (t.mask && t.tex.data[o + 3] < 77) continue; rgb = [t.tex.data[o] * t.col[0], t.tex.data[o + 1] * t.col[1], t.tex.data[o + 2] * t.col[2]]; }
      zb[k] = z; img[k * 3] = Math.min(255, rgb[0] * sh); img[k * 3 + 1] = Math.min(255, rgb[1] * sh); img[k * 3 + 2] = Math.min(255, rgb[2] * sh);
    }
  }
  const proj = q0 => { const q = rot(q0); return [(q[0] - cx) * s + size / 2, size / 2 - (q[1] - cy) * s]; };
  const out = sharp(img, { raw: { width: size, height: size, channels: 3 } }); out.proj = proj; out.raw = img; out.size = size; return out;
}
export function dots(r, pts, color = [255, 255, 0], rad = 3) { const { raw, size } = r; for (const p of pts) { const [x, y] = r.proj(p); for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { const X = Math.round(x + dx), Y = Math.round(y + dy); if (X < 0 || Y < 0 || X >= size || Y >= size || dx * dx + dy * dy > rad * rad) continue; raw.set(color, (Y * size + X) * 3); } } }
export function line(r, a, b, color = [255, 255, 0]) { const A = r.proj(a), B = r.proj(b), n = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1])) + 1; for (let i = 0; i <= n; i++) { const X = Math.round(A[0] + (B[0] - A[0]) * i / n), Y = Math.round(A[1] + (B[1] - A[1]) * i / n); if (X >= 0 && Y >= 0 && X < r.size && Y < r.size) r.raw.set(color, (Y * r.size + X) * 3); } }
if (process.argv[1].endsWith('raster.mjs') && process.argv[2]) {
  const tris = await loadTris(process.argv[2]); const views = (process.argv[4] || 'front,side,top,iso').split(','); const size = +(process.argv[5] || 400);
  const imgs = []; for (const v of views) imgs.push(await render(tris, { view: v, size }).png().toBuffer());
  await sharp({ create: { width: size * imgs.length, height: size, channels: 3, background: '#000' } }).composite(imgs.map((b, i) => ({ input: b, left: i * size, top: 0 }))).png().toFile(process.argv[3]);
  console.log('ok', tris.length);
}
