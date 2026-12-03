// Far-distance LODs for the CQC kit (models/kit.json + kit.bin): every part with more than 600 triangles gets a
// simplified copy (meshoptimizer 1.3, welded positions, 25 % of the triangles, error 1 cm) appended to kit.bin
// (part.lod = { o, n }). Nails and other parts that vanish at range get an empty LOD.
// Usage: node zombie-complex/tools/kit_lod.mjs   (after import_cqc_kit.py)
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const D = join(dirname(fileURLToPath(import.meta.url)), '..', 'models');
const { MeshoptSimplifier } = await import('../../cqc/vendor/meshopt/meshopt_simplifier.js');
await MeshoptSimplifier.ready;
const man = JSON.parse(readFileSync(join(D, 'kit.json'))), bin = readFileSync(join(D, 'kit.bin'));
const out = [Buffer.from(bin)]; let off = bin.length;
for (const [name, P] of Object.entries(man.protos)) for (const part of P.parts) {
  delete part.lod;
  const n = part.n, f = new Float32Array(bin.buffer, bin.byteOffset + part.o, n * (6 + (part.uv ? 2 : 0) + (part.col ? 3 : 0)));
  if (n / 3 <= 600) continue;
  const pos = f.subarray(0, n * 3), nrm = f.subarray(n * 3, n * 6), uv = part.uv ? f.subarray(n * 6, n * 8) : null, col = part.col ? f.subarray(n * (part.uv ? 8 : 6), n * (part.uv ? 11 : 9)) : null;
  if (part.mat.metal > 0.25 && !part.mat.map) { part.lod = { o: off, n: 0 }; continue; }          // nails: gone at range
  const key = new Map(), remap = new Uint32Array(n), wpos = []; let k = 0;                      // weld by position + normal
  for (let i = 0; i < n; i++) { const h = [pos[3*i], pos[3*i+1], pos[3*i+2], nrm[3*i], nrm[3*i+1], nrm[3*i+2]].map(v => Math.round(v * 2000)).join(',');
    let j = key.get(h); if (j === undefined) { j = k++; key.set(h, j); wpos.push(pos[3*i], pos[3*i+1], pos[3*i+2]); remap[j] = i; } remap[n + 0] = 0; part._idx = part._idx || []; part._idx.push(j); }
  const idx = new Uint32Array(part._idx); delete part._idx;
  const [out2] = MeshoptSimplifier.simplify(idx, new Float32Array(wpos), 3, Math.floor(idx.length * 0.25 / 3) * 3, 0.01, ['LockBorder']);
  const m = out2.length, w = 6 + (part.uv ? 2 : 0) + (part.col ? 3 : 0), o = new Float32Array(m * w);
  for (let i = 0; i < m; i++) { const s = remap[out2[i]];
    o.set(pos.subarray(3*s, 3*s+3), 3*i); o.set(nrm.subarray(3*s, 3*s+3), m*3 + 3*i);
    if (uv) o.set(uv.subarray(2*s, 2*s+2), m*6 + 2*i); if (col) o.set(col.subarray(3*s, 3*s+3), m*(uv ? 8 : 6) + 3*i); }
  part.lod = { o: off, n: m }; const b = Buffer.from(o.buffer); out.push(b); off += b.length;
  console.log(name, n / 3, '->', m / 3);
}
writeFileSync(join(D, 'kit.bin'), Buffer.concat(out)); writeFileSync(join(D, 'kit.json'), JSON.stringify(man));
