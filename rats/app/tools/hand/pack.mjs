// Squeezes the raw hand model and its textures into public/assets/hand.
// node tools/hand/pack.mjs <work folder with hand_raw.glb, tex_c.png, tex_n.png, tex_orm.png, knit_diff.jpg, knit_nor.jpg>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const work = process.argv[2], out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/assets/hand');
fs.mkdirSync(out, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(path.join(work, 'hand_raw.glb'));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
// Fewer mantissa bits (8 um, 1/512, 1/16384 of a texture) keep the floats exact enough and let meshopt squeeze them.
const GRID = { POSITION: 131072, NORMAL: 512, TEXCOORD_0: 16384 };
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  for (const [k, s] of Object.entries(GRID)) { const a = prim.getAttribute(k); a.setArray(Float32Array.from(a.getArray(), v => Math.round(v * s) / s)); }
  const a = prim.getAttribute('WEIGHTS_0'), w = a.getArray(), d = new Uint16Array(w.length);
  for (let i = 0; i < w.length; i += 4) {
    let sum = 0, top = 0;
    for (let k = 0; k < 4; k++) { sum += d[i + k] = Math.round(w[i + k] * 65535); if (w[i + k] > w[i + top]) top = k; }
    d[i + top] += 65535 - sum;
  }
  a.setArray(d).setNormalized(true);
}
fs.writeFileSync(path.join(out, 'hand.glb'), await io.writeBinary(doc));

const file = (n) => path.join(work, n), to = (n) => path.join(out, n);
await sharp(file('tex_c.png')).webp({ quality: 88, effort: 6 }).toFile(to('skin_c.webp'));
await sharp(file('tex_n.png')).webp({ quality: 90, effort: 6, smartSubsample: true }).toFile(to('skin_n.webp'));
await sharp(file('tex_orm.png')).resize(1024).webp({ quality: 84, effort: 6 }).toFile(to('skin_r.webp'));
// The jumper: only the stitch is kept, the wool is dyed in the game. The mean is moved to mid grey.
const grey = sharp(file('knit_diff.jpg')).resize(1024).greyscale(), { channels: [{ mean }] } = await grey.clone().stats();
await grey.linear(150 / mean, 0).webp({ quality: 80, effort: 6 }).toFile(to('knit_c.webp'));
await sharp(file('knit_nor.jpg')).resize(1024).webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(to('knit_n.webp'));
for (const f of fs.readdirSync(out)) console.log(f, (fs.statSync(to(f)).size / 1024).toFixed(0), 'KB');
