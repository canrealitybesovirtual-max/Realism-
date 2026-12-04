// Quick report for GLB / glTF files: triangles, skins, joints, animations, materials, texture sizes.
// node tools/inspect_assets.mjs file...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const rows = [];
for (const f of process.argv.slice(2)) {
  try {
    const doc = await io.read(f), r = doc.getRoot();
    let tris = 0, verts = 0;
    for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { const n = p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount(); tris += n / 3; verts += p.getAttribute('POSITION').getCount(); }
    const tex = [];
    for (const t of r.listTextures()) { try { const md = await sharp(t.getImage()).metadata(); tex.push(md.width); } catch { tex.push('?'); } }
    let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const n of r.listNodes()) { const m = n.getMesh(); if (!m) continue; const wm = n.getWorldMatrix();
      for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'), lo = a.getMin([]), hi = a.getMax([]);
        for (const c of [[lo[0],lo[1],lo[2]],[hi[0],hi[1],hi[2]]]) { const v = [0,1,2].map(i => wm[i]*c[0]+wm[4+i]*c[1]+wm[8+i]*c[2]+wm[12+i]); for (let i=0;i<3;i++){min[i]=Math.min(min[i],v[i]);max[i]=Math.max(max[i],v[i]);} } } }
    rows.push({ file: f.split('/').slice(-2).join('/'), tris: Math.round(tris), verts, mats: r.listMaterials().length, skins: r.listSkins().length, joints: r.listSkins().reduce((s, k) => s + k.listJoints().length, 0), anims: r.listAnimations().map(a => a.getName()).join(',').slice(0, 120), tex: tex.join(','), size: max.map((v, i) => (v - min[i]).toFixed(2)).join('x') });
  } catch (e) { rows.push({ file: f, err: String(e).slice(0, 100) }); }
}
for (const r of rows) console.log(JSON.stringify(r));
