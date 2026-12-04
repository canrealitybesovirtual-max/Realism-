// Runtime models: assets-src gltf -> assets/models/<id>_<lod>.glb
// Weld, simplify to a triangle budget per LOD (meshoptimizer), textures to WebP at the
// LOD's size, prune, quantize (KHR_mesh_quantization: no decoder needed at runtime).
// node tools/build_models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, textureCompress, quantize, prune, dedup, join as joinPrims, flatten } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src', 'models'), OUT = join(H, '..', 'assets', 'models');
mkdirSync(OUT, { recursive: true });
// [id, [tris LOD0, tris LOD1], texture px LOD0]
const BUDGET = [
  ['rock_07', [1400, 350], 512], ['rock_09', [1400, 350], 512],
  ['rock_moss_set_01', [3000, 700], 1024], ['tree_stump_01', [1800, 450], 512], ['dead_tree_trunk', [2600, 700], 1024],
  ['fern_02', [3000, 1200], 512], ['shrub_03', [3500, 1200], 512], ['dry_branches_medium_01', [1600, 500], 512],
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tris = doc => doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
await MeshoptSimplifier.ready;
const report = [];
for (const [id, lods, px] of BUDGET) {
  for (let li = 0; li < lods.length; li++) {
    const doc = await io.read(join(SRC, id, `${id}.gltf`));
    await doc.transform(dedup(), flatten(), joinPrims(), weld());
    const t0 = tris(doc), ratio = Math.min(1, lods[li] / t0);
    await doc.transform(
      simplify({ simplifier: MeshoptSimplifier, ratio, error: (id === 'boulder_01' ? 4 : 1) * (li ? 0.06 : 0.02), lockBorder: false }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86, resize: [px >> li, px >> li] }),
      prune(), quantize());
    const out = join(OUT, `${id}_${li}.glb`); await io.write(out, doc);
    report.push({ id, lod: li, srcTris: t0, tris: tris(doc), kb: Math.round(statSync(out).size / 1024) });
  }
}
console.table(report);
