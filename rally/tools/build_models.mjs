// Runtime models: assets-src gltf -> assets/models/<id>_<lod>.glb
// Weld, simplify to a triangle budget per LOD (meshoptimizer), textures to WebP at the
// LOD's size, prune, quantize (KHR_mesh_quantization: no decoder needed at runtime).
// node tools/build_models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, textureCompress, quantize, prune, dedup, join as joinPrims, flatten } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src', 'models'), OUT = join(H, '..', 'assets', 'models');
mkdirSync(OUT, { recursive: true });
// [id, [tris LOD0, tris LOD1], texture px LOD0]
const BUDGET = [
  ['rock_07', [1400, 350], 512], ['rock_09', [1400, 350], 512],
  ['rock_moss_set_01', [3000, 700], 1024], ['tree_stump_01', [1800, 450], 512], ['dead_tree_trunk', [2600, 700], 1024],
  ['fern_02', [6300, 1400], 512], ['shrub_03', [4200, 1500], 512], ['dry_branches_medium_01', [500, 160], 512],
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tris = doc => doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
await MeshoptSimplifier.ready;
const report = [];
// meshoptimizer's sloppy simplifier: ignores topology, hits the budget on foliage cards.
function sloppy(doc, target) {
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const pos = p.getAttribute('POSITION').getArray(), idx = p.getIndices().getArray();
    const want = Math.max(3, Math.floor(target * idx.length / 3 / Math.max(1, tris(doc))) * 3);
    const [out] = MeshoptSimplifier.simplifySloppy(new Uint32Array(idx), new Float32Array(pos), 3, null, Math.min(want, idx.length - idx.length % 3), 0.2);
    p.getIndices().setArray(new Uint32Array(out));
  }
}
for (const [id, lods, px] of BUDGET) {
  for (let li = 0; li < lods.length; li++) {
    const doc = await io.read(join(SRC, id, `${id}.gltf`));
    await doc.transform(dedup(), flatten(), joinPrims(), weld());
    // Poly Haven keeps the cutout in a separate Alpha map: put it in the base colour's alpha
    const ap = join(SRC, id, 'alpha.jpg');
    if (existsSync(ap)) for (const m of doc.getRoot().listMaterials()) {
      const t = m.getBaseColorTexture(); if (!t) continue;
      const { data: rgb, info } = await sharp(t.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const a = await sharp(readFileSync(ap)).resize(info.width, info.height).extractChannel(0).raw().toBuffer();
      const rgba = Buffer.alloc(info.width * info.height * 4);
      for (let i = 0, n = info.width * info.height; i < n; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = a[i]; }
      t.setImage(await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()).setMimeType('image/png');
      m.setAlphaMode('MASK').setAlphaCutoff(0.5);
    }
    const t0 = tris(doc), ratio = Math.min(1, lods[li] / t0);
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: li ? 0.06 : 0.02, lockBorder: false }));
    if (tris(doc) > lods[li] * 1.3 && !existsSync(join(SRC, id, 'alpha.jpg'))) sloppy(doc, lods[li]);   // cards / thin parts: topology-free simplification
    await doc.transform(
      textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86, resize: [px >> li, px >> li] }),
      prune(), quantize());
    const out = join(OUT, `${id}_${li}.glb`); await io.write(out, doc);
    report.push({ id, lod: li, srcTris: t0, tris: tris(doc), kb: Math.round(statSync(out).size / 1024) });
  }
}
console.table(report);
