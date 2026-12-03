// Recompute props-dims.mjs `tops` (shelf / desk top heights) exactly from the drawn (near LOD) meshes in models/ph.bin.
// The importer used to round them down to 2 cm, so things stood up to ~1 cm inside desk tops and shelves.
// Usage: node zombie-complex/tools/fix_tops.mjs
import { readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path'; import { fileURLToPath } from 'url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const man = JSON.parse(readFileSync(join(ROOT, 'models/ph.json'), 'utf8')), B = readFileSync(join(ROOT, 'models/ph.bin'));
const buf = B.buffer.slice(B.byteOffset, B.byteOffset + B.byteLength);
const src = readFileSync(join(ROOT, 'props-dims.mjs'), 'utf8'), D = JSON.parse(src.slice(src.indexOf('{', src.indexOf('PH_DIMS')), src.lastIndexOf('}') + 1));
export function topsOf(tris, size) {   // tris: [[ax,ay,az,bx,...], ...] flat array of triangles
  const bins = new Map();
  for (let t = 0; t < tris.length; t += 9) {
    const ux = tris[t + 3] - tris[t], uy = tris[t + 4] - tris[t + 1], uz = tris[t + 5] - tris[t + 2], vx = tris[t + 6] - tris[t], vy = tris[t + 7] - tris[t + 1], vz = tris[t + 8] - tris[t + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (!l || ny / l < 0.95) continue;
    const y = (tris[t + 1] + tris[t + 4] + tris[t + 7]) / 3, k = Math.round(y * 50), b = bins.get(k) || { a: 0, ya: 0 }; b.a += l / 2; b.ya += y * l / 2; bins.set(k, b);
  }
  const foot = size[0] * size[2], tops = [];
  for (const [k, b] of [...bins].sort((x, y) => x[0] - y[0])) if (b.a >= foot * 0.25 && k / 50 > 0.08) { const y = b.ya / b.a; if (tops.length && y - tops[tops.length - 1] < 0.06) tops[tops.length - 1] = y; else tops.push(y); }
  return tops.map(y => +y.toFixed(4));
}
let changed = 0;
for (const [key, p] of Object.entries(man.protos)) {
  if (!D[key]) continue; const tris = [];
  for (const q of p.parts) {
    const P = new Float32Array(buf, q.pos, q.nv * 3), I = q.i16 ? new Uint16Array(buf, q.near.o, q.near.n) : new Uint32Array(buf, q.near.o, q.near.n);
    for (let i = 0; i < I.length; i++) tris.push(P[I[i] * 3], P[I[i] * 3 + 1], P[I[i] * 3 + 2]);
  }
  const t = topsOf(tris, p.size); if (JSON.stringify(t) !== JSON.stringify(D[key].tops)) changed++;
  D[key].tops = t; p.tops = t;
}
writeFileSync(join(ROOT, 'props-dims.mjs'), src.slice(0, src.indexOf('{', src.indexOf('PH_DIMS'))) + JSON.stringify(D) + ';\n');
writeFileSync(join(ROOT, 'models/ph.json'), JSON.stringify(man));
console.log('tops updated for', changed, 'props; desk', D.desk.tops, 'rack', D.rack.tops, 'mshelf', D.mshelf.tops);
