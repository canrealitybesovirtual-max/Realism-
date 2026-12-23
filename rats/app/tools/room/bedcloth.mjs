// Bakes the height of the drawn bed (sheet, blanket, pillows) out of the packed room, for paws, bellies and tails:
//   node tools/room/bedcloth.mjs   ->  src/world/data/bedcloth.json
// Every triangle is drawn from straight above at 2.5 mm; the map keeps the highest of nine samples round each 1 cm node, one byte each.
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const FINE = 0.0025,
  STEP = 0.01,
  BOX = { x0: -1.24, z0: -1.74, x1: 0.6, z1: 0.2 },
  LOW = 0.3,
  TOP = 0.75;
const nx = Math.round((BOX.x1 - BOX.x0) / FINE) + 1,
  nz = Math.round((BOX.z1 - BOX.z0) / FINE) + 1,
  seen = new Float32Array(nx * nz);

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }),
  room = await io.read(new URL('../../public/assets/room/room.glb', import.meta.url).pathname);

/** One triangle, given as three corners in the world. */
function draw(a, b, c) {
  if (Math.max(a[1], b[1], c[1]) < LOW) return;
  const D = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(D) < 1e-12) return;
  const cell = (v, from) => (v - from) / FINE,
    i0 = Math.max(0, Math.ceil(cell(Math.min(a[0], b[0], c[0]), BOX.x0))),
    i1 = Math.min(nx - 1, Math.floor(cell(Math.max(a[0], b[0], c[0]), BOX.x0))),
    j0 = Math.max(0, Math.ceil(cell(Math.min(a[2], b[2], c[2]), BOX.z0))),
    j1 = Math.min(nz - 1, Math.floor(cell(Math.max(a[2], b[2], c[2]), BOX.z0)));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const x = BOX.x0 + i * FINE - c[0],
        z = BOX.z0 + j * FINE - c[2],
        u = ((b[2] - c[2]) * x + (c[0] - b[0]) * z) / D,
        w = ((c[2] - a[2]) * x + (a[0] - c[0]) * z) / D,
        r = 1 - u - w;
      if (Math.min(u, w, r) < -1e-6) continue;
      const y = u * a[1] + w * b[1] + r * c[1],
        k = j * nx + i;
      if (y < TOP && y > seen[k]) seen[k] = y;
    }
}

for (const node of room.getRoot().listNodes()) {
  const mesh = node.getMesh(),
    m = node.getWorldMatrix();
  for (const p of mesh?.listPrimitives() ?? []) {
    const at = p.getAttribute('POSITION'),
      index = p.getIndices(),
      q = [],
      corner = (n) => {
        at.getElement(index ? index.getScalar(n) : n, q);
        return [0, 1, 2].map((k) => m[k] * q[0] + m[4 + k] * q[1] + m[8 + k] * q[2] + m[12 + k]);
      };
    for (let n = 0, all = index ? index.getCount() : at.getCount(); n < all; n += 3) draw(corner(n), corner(n + 1), corner(n + 2));
  }
}

const by = Math.round(STEP / FINE),
  mx = (nx - 1) / by + 1,
  mz = (nz - 1) / by + 1,
  out = new Uint8Array(mx * mz),
  scale = (TOP - LOW) / 254;
for (let j = 0; j < mz; j++)
  for (let i = 0; i < mx; i++) {
    let y = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const p = i * by + a,
          q = j * by + b;
        if (p >= 0 && q >= 0 && p < nx && q < nz) y = Math.max(y, seen[q * nx + p]);
      }
    out[j * mx + i] = y > LOW ? 1 + Math.round((y - LOW) / scale) : 0;
  }
const data = { x0: BOX.x0, z0: BOX.z0, step: STEP, nx: mx, nz: mz, low: LOW, scale: +scale.toFixed(8), h: Buffer.from(out).toString('base64') };
writeFileSync(new URL('../../src/world/data/bedcloth.json', import.meta.url), JSON.stringify(data));
console.log(`${mx} x ${mz}, ${out.filter((v) => v).length} nodes with cloth`);
