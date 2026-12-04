// Owner-downloaded Sketchfab props (CC-BY 4.0, credits in docs/ASSETS.md) -> assets/props/<id>_0.glb / _1.glb
//   assets-src/owner/hay_bales.glb            -> hay_bale (one square bale of the pair)
//   assets-src/owner/traffic_cones.glb        -> traffic_cone(_small/_tall), traffic_barrier_panel, traffic_bollard,
//                                                traffic_bar, traffic_cone_lamp, traffic_panel_lamp (pieces of the set)
//   assets-src/owner/tent/source/TentCanopy.glb -> tent_canopy (open-frame canopy, scaled to a 2.2 m eave)
// Same convention as tools/build_extra.mjs: real scale in metres, origin at the base centre (bars: centre),
// LOD0 / LOD1 triangle budgets (meshoptimizer), WebP textures 1024 / 512, prune, quantize.
// Collision shapes are written into assets/stage_assets.json ("colliders"). node tools/build_owner_props.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, textureCompress, quantize, prune, dedup, flatten, clearNodeTransform, transformMesh, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src/owner'), OUT = join(H, '..', 'assets');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const CREDIT = {
  hay: '"Hay bales" by Zbrojmistrz, https://sketchfab.com/3d-models/hay-bales-d6e087f9a2a9416c94918f0503943c17, CC BY 4.0',
  cones: '"Traffic Cones" by NotAnotherApocalypticCo., https://sketchfab.com/3d-models/traffic-cones-e03b1d2dfdc0416bb8324d15573ea60c, CC BY 4.0',
  tent: '"Tent canopy rectangular" by MozillaHubs, https://sketchfab.com/3d-models/tent-canopy-rectangular-256b7c9e92d54a49af295be120b5ec59, CC BY 4.0',
};
// [id, source, credit key, piece node name | null, tris per LOD, origin 'base' | 'centre', extra]
const JOBS = [
  ['hay_bale', 'hay_bales.glb', 'hay', null, [1600, 300], 'base', { hayHalf: 'z+' }],
  ['traffic_cone', 'traffic_cones.glb', 'cones', 'Traffic_Cone_2_2.002', [752, 200], 'base'],
  ['traffic_cone_small', 'traffic_cones.glb', 'cones', 'Traffic_Cone_1_2.003', [752, 200], 'base'],
  ['traffic_cone_tall', 'traffic_cones.glb', 'cones', 'Traffic_Cone_3_2.001', [752, 200], 'base'],
  ['traffic_barrier_panel', 'traffic_cones.glb', 'cones', 'Vertical_Panel_1.001', [236, 120], 'base', { rotY: Math.PI / 2 }],   // chevron face toward +Z
  ['traffic_bollard', 'traffic_cones.glb', 'cones', 'Bollard_1.001', [434, 150], 'base'],
  ['traffic_bar', 'traffic_cones.glb', 'cones', 'Retractable_Bar_1.002', [220, 80], 'centre'],
  ['traffic_cone_lamp', 'traffic_cones.glb', 'cones', 'Collar_2.002', [710, 200], 'base'],
  ['traffic_panel_lamp', 'traffic_cones.glb', 'cones', 'Collar_1.002', [626, 200], 'base'],
  ['tent_canopy', 'tent/source/TentCanopy.glb', 'tent', null, [1976, 900], 'base', { scaleEave: 2.2, doubleSided: true }],
];
const tris = doc => doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0);
function bounds(doc) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], v = [0, 0, 0];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } } }
  return { lo, hi };
}
function moveAll(doc, off, scale = 1) {
  const v = [0, 0, 0], seen = new Set();
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); if (seen.has(a)) continue; seen.add(a); for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); a.setElement(i, [(v[0] + off[0]) * scale, (v[1] + off[1]) * scale, (v[2] + off[2]) * scale]); } }
}
// keep only triangles whose connected component satisfies keep(centroid, vertexCount)
function filterComponents(prim, keep, minN = 0) {
  const pos = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray(), n = pos.getCount();
  const key = i => { const v = pos.getElement(i, []); return v.map(x => Math.round(x * 1e5)).join(','); };
  const id = new Map(), rep = new Int32Array(n); for (let i = 0; i < n; i++) { const k = key(i); if (!id.has(k)) id.set(k, i); rep[i] = id.get(k); }
  const par = new Int32Array(n).map((_, i) => i), find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let f = 0; f < idx.length; f += 3) { const a = find(rep[idx[f]]); par[find(rep[idx[f + 1]])] = a; par[find(rep[idx[f + 2]])] = a; }
  const comp = new Map();
  for (let i = 0; i < n; i++) { const r = find(rep[i]); let c = comp.get(r); if (!c) comp.set(r, c = { s: [0, 0, 0], n: 0 }); const v = pos.getElement(i, []); c.s[0] += v[0]; c.s[1] += v[1]; c.s[2] += v[2]; c.n++; }
  const out = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let f = 0; f < idx.length; f += 3) { const c = comp.get(find(rep[idx[f]])); if (!keep(c.s.map(x => x / c.n), c.n)) continue; out.push(idx[f], idx[f + 1], idx[f + 2]);
    if (c.n > minN) for (let k = 0; k < 3; k++) { const v = pos.getElement(idx[f + k], []); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], v[a]); hi[a] = Math.max(hi[a], v[a]); } } }
  prim.getIndices().setArray(new Uint32Array(out));
  compactPrimitive(prim);   // drop the vertices no triangle uses (bounds, size)
  return { lo, hi };
}
async function load(job) {
  const [id, src, , piece, , origin, ex = {}] = job;
  const doc = await io.read(join(SRC, src)), root = doc.getRoot();
  if (piece) {
    // keep one piece of the set; its own placement in the set (translation, yaw) is dropped
    const pn = root.listNodes().find(n => n.getName() === piece);
    if (!pn) throw new Error('no piece ' + piece);
    pn.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]);
    for (const n of root.listNodes()) if (n.getMesh() && !pn.listChildren().includes(n) && n !== pn) n.setMesh(null);
  }
  await doc.transform(flatten());
  for (const n of root.listNodes()) if (n.getMesh()) clearNodeTransform(n);
  await doc.transform(prune(), dedup());
  if (ex.hayHalf) {
    // the source is a pair of identical bales side by side (z+ and z-) plus loose straw cards: keep one bale
    const p = root.listMeshes()[0].listPrimitives()[0];
    doc.bodyBounds = filterComponents(p, c => c[2] > 0.0, 6);   // the bale body without the loose straw cards
  }
  if (ex.rotY) { const c = Math.cos(ex.rotY), sn = Math.sin(ex.rotY); for (const m of root.listMeshes()) transformMesh(m, [c, 0, -sn, 0, 0, 1, 0, 0, sn, 0, c, 0, 0, 0, 0, 1]); }
  if (ex.doubleSided) for (const m of root.listMaterials()) m.setDoubleSided(true);
  const b = doc.bodyBounds || bounds(doc);
  let scale = 1;
  if (ex.scaleEave) scale = ex.scaleEave / 15;   // TentCanopy: eave of the frame at y = 15 source units
  const off = [-(b.lo[0] + b.hi[0]) / 2, origin === 'centre' ? -(b.lo[1] + b.hi[1]) / 2 : -b.lo[1], -(b.lo[2] + b.hi[2]) / 2];
  moveAll(doc, off, scale);
  if (doc.bodyBounds) doc.bodyBounds = { lo: b.lo.map((v, i) => (v + off[i]) * scale), hi: b.hi.map((v, i) => (v + off[i]) * scale) };
  await doc.transform(prune());
  return doc;
}
// collider: a cylinder for round things, a box otherwise (base-centred, metres)
function collider(doc, id) {
  const { lo, hi } = doc.bodyBounds || bounds(doc), size = hi.map((v, i) => +(v - lo[i]).toFixed(3));
  const box = { shape: 'box', half: size.map(v => +(v / 2).toFixed(3)), center: [0, +((lo[1] + hi[1]) / 2).toFixed(3), 0] };
  if (/cone$|cone_small|cone_tall|bollard/.test(id)) {
    // base footprint of the cone / bollard foot is square-ish: cylinder of the inscribed radius, plus the tip height
    return { shape: 'cylinder', radius: +(Math.min(size[0], size[2]) / 2 * 0.9).toFixed(3), height: size[1], center: [0, +(size[1] / 2).toFixed(3), 0], mass: id.includes('bollard') ? 6 : id.includes('small') ? 1.5 : id.includes('tall') ? 4.5 : 3 };
  }
  if (id === 'tent_canopy') return { ...box, solid: false, note: 'open frame: only the sloped leg frames on the two long sides are solid', legs: { x: +(hi[0] * 0.97).toFixed(3), zFrom: +lo[2].toFixed(3), zTo: +hi[2].toFixed(3), radius: 0.03 } };
  if (id === 'hay_bale') return { ...box, mass: 22 };
  if (id === 'traffic_barrier_panel') return { ...box, mass: 9 };
  if (/lamp/.test(id)) return null;
  return box;
}
const report = [], colliders = {}, mounts = {
  traffic_cone_lamp: { on: 'traffic_cone', y: 0.61, note: 'clamps on the cone top' },
  traffic_panel_lamp: { on: 'traffic_barrier_panel', y: 1.34, note: 'on top of the panel post (rotate it 90 deg about Y to face +Z like the panel)' },
  traffic_bar: { on: 'traffic_cone or traffic_barrier_panel', y: [0.69, 1.42], note: 'origin at the bar centre; 1.05 m long along z' },
};
for (const job of JOBS) {
  const [id, , ck, , lods] = job;
  for (let li = 0; li < lods.length; li++) {
    const doc = await load(job);
    const t0 = tris(doc);
    if (li === 1 && job[6]?.hayHalf) filterComponents(doc.getRoot().listMeshes()[0].listPrimitives()[0], (c, n) => n > 6);   // LOD1: no loose straw cards
    if (li === 0) colliders[id] = collider(doc, id);
    await doc.transform(weld());
    for (const err of [li ? 0.02 : 0.005, 0.05, 0.1, 0.25]) {
      if (tris(doc) <= lods[li] * 1.15) break;
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, lods[li] / tris(doc)), error: err, lockBorder: false }));
    }
    const px = 1024 >> li;
    await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 85, resize: [px, px] }), prune(), quantize());
    doc.getRoot().getAsset().extras = { source: CREDIT[ck], changes: 'split from the set / rescaled, origin at the base, simplified, WebP textures' };
    const out = join(OUT, 'props', `${id}_${li}.glb`);
    await io.write(out, doc);
    const { lo, hi } = bounds(doc);
    report.push({ id, lod: li, srcTris: Math.round(t0), tris: Math.round(tris(doc)), kb: Math.round(statSync(out).size / 1024) });
  }
}
console.table(report);
// stage_assets.json: new prop ids, colliders, mounts, credits
const sf = join(OUT, 'stage_assets.json'), sa = JSON.parse(readFileSync(sf, 'utf8'));
for (const id of JOBS.map(j => j[0])) if (!sa.props.includes(id)) sa.props.push(id);
sa.props.sort((a, b) => a.localeCompare(b));
sa.colliders = { ...(sa.colliders || {}), ...Object.fromEntries(Object.entries(colliders).filter(([, c]) => c)) };
delete sa.colliders._note;
sa.colliders_note = 'metres, in the prop\'s own frame (origin at the base centre unless noted); box = half extents; cylinder = radius / height; mass kg (suggested, for knock-over props)';
sa.mounts = { ...(sa.mounts || {}), ...mounts };
sa.credits_ccby = [...new Set([...(sa.credits_ccby || []), ...Object.values(CREDIT)])];
writeFileSync(sf, JSON.stringify(sa, null, 1) + '\n');
console.log(JSON.stringify(colliders, null, 1));
