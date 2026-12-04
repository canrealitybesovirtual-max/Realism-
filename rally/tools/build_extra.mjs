// Runtime props and characters for the stage (NEXT.md item 7).
//   assets-src/props/polyhaven/<id>/<id>.gltf  -> assets/props/<id>_<lod>.glb
//   assets-src/characters/grab3d/<id>.glb      -> assets/characters/<id>_<lod>.glb (skin + clips kept)
//   assets-src/characters/vinish/anim/...      -> assets/characters/anim_library.glb (clip source, CC-BY)
// Weld, simplify to a triangle budget per LOD (meshoptimizer), WebP textures sized per LOD,
// prune, quantize (KHR_mesh_quantization, no decoder needed). node tools/build_extra.mjs [filter]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, textureCompress, quantize, prune, dedup, resample } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src'), OUT = join(H, '..', 'assets');
const only = process.argv[2];
// [id, source path (rel. assets-src), out dir, [tris per LOD], texture px LOD0]
const JOBS = [
  // Poly Haven (CC0): roadside, barriers, service park
  ['concrete_road_barrier_02', 'props/polyhaven/concrete_road_barrier_02/concrete_road_barrier_02.gltf', 'props', [2500, 600], 1024],
  ['modular_chainlink_fence', 'props/polyhaven/modular_chainlink_fence/modular_chainlink_fence.gltf', 'props', [9000, 2500], 1024],
  ['old_tyre', 'props/polyhaven/old_tyre/old_tyre.gltf', 'props', [1400, 400], 512],
  ['metal_jerrycan_green', 'props/polyhaven/metal_jerrycan_green/metal_jerrycan_green.gltf', 'props', [1500, 400], 512],
  ['plastic_jerrycan', 'props/polyhaven/plastic_jerrycan/plastic_jerrycan.gltf', 'props', [1200, 350], 512],
  ['portable_generator', 'props/polyhaven/portable_generator/portable_generator.gltf', 'props', [12000, 3000], 1024],
  ['plastic_crate_01', 'props/polyhaven/plastic_crate_01/plastic_crate_01.gltf', 'props', [6000, 2500], 512],
  ['metal_trash_can', 'props/polyhaven/metal_trash_can/metal_trash_can.gltf', 'props', [2500, 700], 1024],
  ['utility_box_01', 'props/polyhaven/utility_box_01/utility_box_01.gltf', 'props', [1500, 400], 512],
  ['propane_tank', 'props/polyhaven/propane_tank/propane_tank.gltf', 'props', [1500, 400], 512],
  ['Barrel_01', 'props/polyhaven/Barrel_01/Barrel_01.gltf', 'props', [1500, 400], 512],
  ['cardboard_box_01', 'props/polyhaven/cardboard_box_01/cardboard_box_01.gltf', 'props', [800, 200], 512],
  ['korean_fire_extinguisher_01', 'props/polyhaven/korean_fire_extinguisher_01/korean_fire_extinguisher_01.gltf', 'props', [2000, 500], 512],
  ['street_lamp_01', 'props/polyhaven/street_lamp_01/street_lamp_01.gltf', 'props', [4000, 1000], 1024],
  ['covered_car', 'props/polyhaven/covered_car/covered_car.gltf', 'props', [6000, 1500], 1024],
  ['wooden_crate_01', 'props/polyhaven/wooden_crate_01/wooden_crate_01.gltf', 'props', [1200, 300], 512],
  ['cement_bag', 'props/polyhaven/cement_bag/cement_bag.gltf', 'props', [844, 250], 512],
  ['hand_truck', 'props/polyhaven/hand_truck/hand_truck.gltf', 'props', [3000, 800], 512],
  ['modular_electricity_poles', 'props/polyhaven/modular_electricity_poles/modular_electricity_poles.gltf', 'props', [40000, 14000], 1024],
  // Grab3D rigged people (CC0): marshal + spectators, walk / run clips
  ['marshal_vest', 'characters/grab3d/construction-worker-rigged.glb', 'characters', [16000, 4500], 1024],
  ['spectator_elderly_man', 'characters/grab3d/elderly-man-rigged.glb', 'characters', [16000, 4500], 1024],
  ['spectator_man', 'characters/grab3d/man-rigged.glb', 'characters', [16000, 4500], 1024],
  ['spectator_woman', 'characters/grab3d/woman-rigged.glb', 'characters', [16000, 4500], 1024],
  ['police_officer', 'characters/grab3d/police-officer-rigged.glb', 'characters', [16000, 4500], 1024],
  // vinish.dev mannequin (CC-BY 4.0): 36 clips on a Mixamo-named 65-bone rig, used as the clip library
  ['anim_library', 'characters/vinish/anim/animations/mannequin-man.glb', 'characters', [6000], 256],
];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tris = doc => doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
await MeshoptSimplifier.ready;
const report = [];
function permissive(doc, target) {
  const total = tris(doc);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const pos = p.getAttribute('POSITION').getArray(), idx = p.getIndices().getArray();
    const want = Math.max(3, Math.floor(target * idx.length / 3 / total) * 3);
    const [out] = MeshoptSimplifier.simplify(new Uint32Array(idx), new Float32Array(pos), 3, want, 0.05, ['Permissive', 'Prune']);
    p.getIndices().setArray(new Uint32Array(out));
  }
}
function sloppy(doc, target) {
  const total = tris(doc);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const pos = p.getAttribute('POSITION').getArray(), idx = p.getIndices().getArray();
    const want = Math.max(3, Math.floor(target * idx.length / 3 / total) * 3);
    const [out] = MeshoptSimplifier.simplifySloppy(new Uint32Array(idx), new Float32Array(pos), 3, null, Math.min(want, idx.length - idx.length % 3), 0.05);
    p.getIndices().setArray(new Uint32Array(out));
  }
}
for (const [id, src, dir, lods, px] of JOBS) {
  if (only && !id.includes(only)) continue;
  mkdirSync(join(OUT, dir), { recursive: true });
  for (let li = 0; li < lods.length; li++) {
    const doc = await io.read(join(SRC, src));
    await doc.transform(dedup(), weld());
    // Poly Haven keeps cutouts in separate <part>_alpha maps (wire_alpha.jpg next to the gltf):
    // bake into the base colour alpha, alpha-test instead of blending (no sorting, casts shadows)
    for (const m of doc.getRoot().listMaterials()) {
      const part = m.getName().split('_').pop(), ap = join(SRC, dirname(src), `${part}_alpha.jpg`), t = m.getBaseColorTexture();
      if (!t || !existsSync(ap)) continue;
      const { data: rgb, info } = await sharp(t.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const a = await sharp(readFileSync(ap)).resize(info.width, info.height).extractChannel(0).raw().toBuffer();
      const rgba = Buffer.alloc(info.width * info.height * 4);
      for (let i = 0, n = info.width * info.height; i < n; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = a[i]; }
      t.setImage(await sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()).setMimeType('image/png');
      m.setAlphaMode('MASK').setAlphaCutoff(0.3).setDoubleSided(true);
    }
    const t0 = tris(doc), ratio = Math.min(1, lods[li] / t0);
    // raise the allowed error until the budget is met (UV seams and loose parts stall the first pass),
    // then fall back to the topology-free sloppy simplifier (indices only: skin weights stay valid)
    for (const err of [li ? 0.03 : 0.01, 0.05, 0.1, 0.25, 0.5, 1]) {
      if (tris(doc) <= lods[li] * 1.25) break;
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, lods[li] / tris(doc)), error: err, lockBorder: false }));
    }
    // no sloppy pass: it tears lattices / thin parts and scrambles UV seams. Meshes cut into many UV
    // islands (the AI-made characters) stall at the seams: allow collapses across them (Permissive).
    if (tris(doc) > lods[li] * 1.25) permissive(doc, lods[li]);
    if (tris(doc) > lods[li] * 1.25) console.warn(id, 'LOD', li, 'over budget', Math.round(tris(doc)));
    await doc.transform(resample(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 85, resize: [px >> li, px >> li] }), prune(), quantize());
    const name = lods.length > 1 ? `${id}_${li}.glb` : `${id}.glb`, out = join(OUT, dir, name);
    await io.write(out, doc);
    report.push({ id, lod: li, srcTris: Math.round(t0), tris: Math.round(tris(doc)), kb: Math.round(statSync(out).size / 1024), clips: doc.getRoot().listAnimations().length });
  }
}
console.table(report);
