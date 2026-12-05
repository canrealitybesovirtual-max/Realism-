// Quest LODs for the LOLIPOP trees (src/render/lolipop.js, q.texQ 'lo'): lighter index buffers over the pack's own LOD
// vertices, so no new geometry files and no new textures. Writes assets/veg/lolipop/quest.json + quest.bin.
//   q0 (Quest near tier, was the pack's LOD1, 4-13k triangles): LOD1 (LOD2 for the big birches, as before), every
//      foliage card simplified (the 10-triangle curved branch strips toward a flatter 4-6-triangle strip; coverage and
//      outline kept: the card's border is locked) and the bark simplified to ~45 %.
//   q1 (Quest mid tier, was LOD2, 2-4.5k): LOD2 with the cards collapsed further (border not locked: a branch strip
//      becomes a quad or two; it is 18-45 m away) and the bark to ~35 %.
// The simplifier works per primitive on the quantized positions (relative error, so the quantization scale does not
// matter); cards are separate components, so one card never merges into another. Indices only; unused vertices stay.
// Also the ground cover's far band (assets/veg/props_quest.*, below).
// Run after tools/build_veg_lolipop.mjs / tools/build_veg.mjs (node tools/build_veg_lolipop_quest.mjs); the manifest's tree list and the
// LOD files must exist.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'veg', 'lolipop');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const man = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8'));
// [ratio, relative error, lock border] per tier and role
const SETS = {
  q0: { leaf: [0.45, 0.02, true], bark: [0.45, 0.01, false] },
  q1: { leaf: [0.25, 0.04, false], bark: [0.35, 0.02, false] },
  // fir branch strips: an unlocked border lets a strip collapse to a sliver (the crown went see-through); birch
  // leaf clusters are larger components and keep their area
  q1fir: { leaf: [0.3, 0.06, true], bark: [0.35, 0.02, false] },
};
const chunks = [], out = { version: 1, trees: {} }; let off = 0;
const tris = a => a.length / 3;
function simplify(prim, [ratio, err, lock]) {
  const idx = Uint32Array.from(prim.getIndices().getArray()), P = prim.getAttribute('POSITION'), n = P.getCount(), pos = new Float32Array(n * 3), e = [];
  for (let i = 0; i < n; i++) { P.getElement(i, e); pos[i * 3] = e[0]; pos[i * 3 + 1] = e[1]; pos[i * 3 + 2] = e[2]; }
  const target = Math.max(3, Math.floor(idx.length * ratio / 3) * 3);
  const [res] = MeshoptSimplifier.simplify(idx, pos, 3, target, err, lock ? ['LockBorder'] : []);
  return res.length >= 3 ? res : idx;
}
for (const [id, t] of Object.entries(man.trees)) {
  if (t.small) continue;   // the 1.5 m saplings are 300-600 triangles already
  const L0 = (t.tris?.[1] || 0) > 8000 ? 2 : 1, rec = {};
  for (const [tier, L] of [['q0', L0], ['q1', 2]]) {
    const doc = await io.read(join(OUT, t.files[L])), parts = [];
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh(); if (!mesh) continue;
      for (const prim of mesh.listPrimitives()) {
        const role = prim.getMaterial()?.getName(); if (role !== 'leaf' && role !== 'bark') { parts.push(null); continue; }
        const before = prim.getIndices().getCount() / 3, ix = simplify(prim, SETS[tier === 'q1' && t.kind === 'fir' ? 'q1fir' : tier][role]);
        chunks.push(ix); parts.push({ role, o: off, n: ix.length }); off += ix.length;
        console.log(`${id} ${tier} (LOD${L}) ${role}: ${before} -> ${tris(ix)}`);
      }
    }
    rec[tier] = { lod: L, parts, tris: parts.reduce((s, p) => s + (p ? p.n / 3 : 0), 0) };
  }
  out.trees[id] = rec;
}
// ground cover and dead wood (assets/veg/props.json, tools/build_veg.mjs): Quest draws their LOD1 in every band; the
// far band gets these simpler index buffers (grass blades 4 -> ~2 triangles, fern fronds / shrub sprays / dead tree ~45 %)
// -> assets/veg/props_quest.json / .bin: { props: { id: [{ o, n } per LOD1 part] } } (o in indices)
{
  const PJ = JSON.parse(readFileSync(join(OUT, '..', 'props.json'), 'utf8')), PB = readFileSync(join(OUT, '..', 'props.bin'));
  const LIST = { tuftA: [0.5, 0.05], tuftB: [0.5, 0.05], tuftC: [0.5, 0.05], grassDry: [0.45, 0.04], fernA: [0.45, 0.03], fernB: [0.45, 0.03], weed: [0.45, 0.04], shrubA: [0.45, 0.03], shrubB: [0.45, 0.03], scrub: [0.45, 0.03], deadTree: [0.45, 0.02] };
  const pc = [], po = { version: 1, props: {} }; let pOff = 0;
  for (const [id, [ratio, err]] of Object.entries(LIST)) {
    const P = PJ.props[id]; if (!P) continue;
    po.props[id] = P.lods[1].map(p => {
      const idx = new Uint32Array(PB.buffer.slice(PB.byteOffset + p.idx[0], PB.byteOffset + p.idx[0] + p.idx[1] * 4)), pos = new Float32Array(PB.buffer.slice(PB.byteOffset + p.pos[0], PB.byteOffset + p.pos[0] + p.pos[1] * 4));
      const target = Math.max(3, Math.floor(idx.length * ratio / 3) * 3), [r] = MeshoptSimplifier.simplify(idx, pos, 3, target, err, []);
      const ix = r.length >= 3 ? r : idx; pc.push(ix); const rec = { o: pOff, n: ix.length }; pOff += ix.length;
      console.log(`${id} far band: ${idx.length / 3} -> ${ix.length / 3}`); return rec;
    });
  }
  const b = new Uint32Array(pOff); let o2 = 0; for (const c of pc) { b.set(c, o2); o2 += c.length; }
  writeFileSync(join(OUT, '..', 'props_quest.bin'), Buffer.from(b.buffer)); writeFileSync(join(OUT, '..', 'props_quest.json'), JSON.stringify(po));
}
const bin = new Uint32Array(off); let o = 0; for (const c of chunks) { bin.set(c, o); o += c.length; }
writeFileSync(join(OUT, 'quest.bin'), Buffer.from(bin.buffer));
writeFileSync(join(OUT, 'quest.json'), JSON.stringify(out));
console.log('quest.bin', (bin.byteLength / 1024).toFixed(0), 'KB;', Object.entries(out.trees).map(([k, r]) => `${k} ${man.trees[k].tris[r.q0.lod]}/${man.trees[k].tris[2]} -> ${r.q0.tris}/${r.q1.tris}`).join(', '));
