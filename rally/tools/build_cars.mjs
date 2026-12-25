// Player / opponent cars: assets-src/cars/<src>.glb -> assets/cars/<id>.glb (LOD0, the player's car),
// <id>_lod1.glb (other players' cars, mirrors) and <id>.json (measured dimensions for the physics).
//   node tools/build_cars.mjs [fabia|rallycar ...]
// Every mesh is baked into the car frame (x = left, y = up, z = forward, metres; origin on the ground
// midway between the axles) and regrouped into named parts the runtime (src/car/carModel.js) drives:
//   paint (livery, clear coat, dirt, dents), body, glass, interior, sw (steering wheel), wheel<i> (spins:
//   tyre, rim, disc), hub<i> (steers, does not spin: calipers, uprights), disp_* (live display quads),
//   driver (rallycar only). Wheel i: 0 front-left, 1 front-right, 2 rear-left, 3 rear-right (vehicle.js).
// Parts keep identity node transforms (geometry in the car frame) so the runtime can wrap them; the
// pivots (wheel centres, steering hub and tilt) are written to the JSON. Each part is welded and simplified
// to a per-part triangle budget (meshoptimizer, attribute-aware: normals + UVs), textures go to WebP
// (LOD0 1024, LOD1 512), positions / normals / UVs are quantized (KHR_mesh_quantization, no decoder).
import { Document } from '@gltf-transform/core';
import { weldPrimitive, compactPrimitive, joinPrimitives, textureCompress, prune, dedup, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { io, bake, T, tris } from './gltf_bake.mjs';
const H = dirname(fileURLToPath(import.meta.url)), SRC = join(H, '..', 'assets-src', 'cars'), OUT = join(H, '..', 'assets', 'cars');
mkdirSync(OUT, { recursive: true });
await MeshoptSimplifier.ready;

// Per car: source, the matrix into the car frame (measured: tyre bounding boxes give the track centre,
// the axle midpoint and the ground), and a classifier (node name, material name) -> part.
const CARS = {
  fabia: {
    src: 'fabia_r5.glb', M: T(6.8625, 0, -0.305, 1), lhd: true,
    credit: 'Skoda Fabia R5 Rally Car by SenturyUK, CC-BY-4.0, https://sketchfab.com/3d-models/skoda-fabia-r5-rally-car-fe062f0fd05e43a6a32a88a1aa39ef14',
    licence: 'CC-BY-4.0',
    part(node, mat) {
      if (mat === 'TIRES.001') return 'tyre'; if (mat === 'mat_14') return 'rim'; if (mat === 'mat_15') return 'disc';
      if (mat === 'Car_body' || mat === 'mat_18') return 'paint';
      if (mat === 'mat_24' || mat === 'mat_25') return 'glass';
      if (mat === 'mat_19') return 'interior'; if (mat === 'mat_13') return 'sw';
      if (mat === 'mat_177') return 'disp_shift'; if (mat === 'mat_176') return 'disp_gear';
      return 'body';
    },
    // the Car_body mesh lost its livery map in the Sketchfab export; mat_18 holds the livery atlas and its UVs fit
    fixMaterials(doc) { const ms = doc.getRoot().listMaterials(), by = n => ms.find(m => m.getName() === n); const liv = by('mat_18'), body = by('Car_body'); body.setBaseColorTexture(liv.getBaseColorTexture()).setBaseColorFactor([1, 1, 1, 1]); },
    // [LOD0, LOD1] triangle budgets: per wheel for wheel parts, else per material within the part
    budget: { tyre: [5000, 560, 0.02, 0.05], rim: [2800, 520], disc: [92, 40], hub: [600, 120], paint: [23000, 7000], body: [0.65, 0.16], glass: [1, 0.5], interior: [32000, 3000], sw: [3200, 500], disp_shift: [1, 1], disp_gear: [1, 1] },
  },
  rallycar: {
    src: 'rally_car_nc.glb', M: [0.0075, 0, 0, 0, 0, 0.0075, 0, 0, 0, 0, 0.0075, 0, 0.035, 0.06, -0.17475, 1], lhd: true,
    credit: 'Rally Car by SpatialNeglect, CC-BY-NC-4.0 (NON-COMMERCIAL, development only), https://sketchfab.com/3d-models/rally-car-e0dfd3b6d19947df85002fd8de0a3a02',
    licence: 'CC-BY-NC-4.0',
    part(node, mat) {
      const n = node.toLowerCase();
      if (mat === 'wheel') {
        if (/^wheel\.003/.test(n)) return 'interior';                       // spare wheel in the boot
        if (/^wheel\./.test(n)) return 'tyre'; if (/brake disc/.test(n)) return 'disc';
        if (/brake caliper|^axle/.test(n)) return 'hub'; return 'body';      // shocks, springs
      }
      if (mat === 'livery') return 'paint'; if (mat === 'glass') return 'glass';
      if (mat === 'driver') return 'driver'; if (mat === 'lcd_screen') return 'disp_lcd';
      if (/^wheel_interior|^rfp|^lfp/.test(n)) return 'sw';
      if (['interior', 'seat', 'roll_cage', 'notes', 'buttons'].includes(mat)) return 'interior';
      return 'body';
    },
    fixMaterials() {},
    budget: { tyre: [3600, 520, 0.02, 0.05], disc: [92, 40], hub: [700, 120, 0.04, 0.08], paint: [18000, 4500], body: [0.75, 0.2], glass: [1, 0.5], interior: [0.45, 0.06], sw: [3200, 500], driver: [3000, 600, 0.012, 0.04], disp_lcd: [1, 1] },
  },
  // the interstate's road cars (tools/road_cars.mjs writes the sources: named parts, in the car frame)
  saloon97: {
    src: 'saloon97.glb', M: T(0, 0, 0), lhd: true, licence: 'CC-BY-4.0 (as stated by the uploader)',
    credit: '"art of rally Latest Version 2027" by FarHandle5255, Sketchfab, CC BY 4.0', part: n => n, fixMaterials() {},
    budget: { tyre: [6000, 700, .001, .03], rim: [5200, 700, .001, .03], disc: [400, 60], hub: [80, 24], paint: [14000, 5000, .001, .02], body: [46000, 7000, .002, .03], glass: [1, .4], interior: [34000, 3500, .003, .04], sw: [6000, 900, .001, .02], needle_rpm: [1, .3], needle_spd: [1, .3] },
  },
  patrol04: {
    src: 'patrol04.glb', M: T(0, 0, 0), lhd: true, sw: { hub: [.356, .960, .436], normal: [0, -.179, .984], tilt: .18, yaw: 0 }, licence: 'not recorded', credit: '"Chevrolet Impala Highway Patrol", Sketchfab (author and licence not recorded in the interstate game)', part: n => n, fixMaterials() {},
    budget: { tyre: [6000, 700, .001, .03], rim: [6500, 800, .001, .03], disc: [400, 60], hub: [80, 24], paint: [1, 6000, .001, .02], body: [1, 7000, .001, .03], glass: [1, .4], interior: [1, 3000, .001, .04], sw: [1, 600, .001, .02], needle_rpm: [1, .3], needle_spd: [1, .3] },
  },
};
const WHEEL_PARTS = new Set(['tyre', 'rim', 'disc', 'hub']);
const quad = p => (p[0] > 0 ? 0 : 1) + (p[2] > 0 ? 0 : 2);   // car frame: +x left, +z front

// ---- primitive helpers
function indexArray(p) { const i = p.getIndices(); if (i) return i.getArray(); const n = p.getAttribute('POSITION').getCount(); return Uint32Array.from({ length: n }, (_, k) => k); }
// New primitive with the triangles of `tri` (list of triangle numbers), vertices compacted, all attributes copied.
function subPrimitive(doc, p, tri) {
  const idx = indexArray(p), remap = new Map(), newIdx = new Uint32Array(tri.length * 3);
  tri.forEach((t, k) => { for (let j = 0; j < 3; j++) { const v = idx[t * 3 + j]; let r = remap.get(v); if (r === undefined) { r = remap.size; remap.set(v, r); } newIdx[k * 3 + j] = r; } });
  const q = doc.createPrimitive().setMaterial(p.getMaterial()).setMode(p.getMode());
  const buf = doc.getRoot().listBuffers()[0];
  for (const sem of p.listSemantics()) {
    const a = p.getAttribute(sem), es = a.getElementSize(), src = a.getArray(), out = new src.constructor(remap.size * es);
    for (const [o, n] of remap) for (let e = 0; e < es; e++) out[n * es + e] = src[o * es + e];
    q.setAttribute(sem, doc.createAccessor().setType(a.getType()).setArray(out).setNormalized(a.getNormalized()).setBuffer(buf));
  }
  q.setIndices(doc.createAccessor().setType('SCALAR').setArray(newIdx).setBuffer(buf));
  return q;
}
function centroid(pos, idx, t, out) { out[0] = out[1] = out[2] = 0; for (let j = 0; j < 3; j++) { const v = idx[t * 3 + j]; for (let k = 0; k < 3; k++) out[k] += pos[v * 3 + k] / 3; } return out; }
// Attribute-aware simplification to `target` triangles (normals and UVs weigh in, so seams and hard edges hold).
function simplifyTo(p, target, maxErr, sloppy = false, uvW = 1.2, flags = []) {
  weldPrimitive(p, { overwrite: true });
  const idx = new Uint32Array(p.getIndices().getArray()), n = tris(p);
  if (target >= n) return;
  const pos = new Float32Array(p.getAttribute('POSITION').getArray()), cnt = pos.length / 3;
  const nor = p.getAttribute('NORMAL')?.getArray(), uv = p.getAttribute('TEXCOORD_0')?.getArray();
  const stride = 5, attr = new Float32Array(cnt * stride);
  for (let i = 0; i < cnt; i++) { if (nor) for (let k = 0; k < 3; k++) attr[i * 5 + k] = nor[i * 3 + k]; if (uv) { attr[i * 5 + 3] = uv[i * 2]; attr[i * 5 + 4] = uv[i * 2 + 1]; } }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, stride, [0.5, 0.5, 0.5, uv ? uvW : 0, uv ? uvW : 0], null, Math.max(3, Math.floor(target) * 3), maxErr, flags);
  let res = out;
  if (sloppy && res.length / 3 > target * 1.35) { const [q] = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, Math.floor(target) * 3, maxErr * 2); if (q.length >= 3) res = q; }   // untextured parts only (tyres: disconnected tread blocks); it scrambles UVs
  p.getIndices().setArray(new Uint32Array(res));
  compactPrimitive(p);
}
// Principal axes of a vertex cloud (power iteration on the covariance): the steering wheel's plane normal.
function pca(pts) {
  const n = pts.length / 3, c = [0, 0, 0]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += pts[i * 3 + k] / n;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) { const d = [0, 1, 2].map(k => pts[i * 3 + k] - c[k]); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b] / n; }
  // smallest eigenvector: power iteration on (tr*I - C)
  const tr = C[0][0] + C[1][1] + C[2][2]; let v = [0.3, 0.2, 1];
  for (let it = 0; it < 200; it++) { const w = [0, 1, 2].map(a => tr * v[a] - (C[a][0] * v[0] + C[a][1] * v[1] + C[a][2] * v[2])); const l = Math.hypot(...w); v = w.map(x => x / l); }
  return { c, n: v };
}

async function build(id, lod) {
  const cfg = CARS[id];
  const { doc, items } = await bake(join(SRC, cfg.src), cfg.M);
  cfg.fixMaterials(doc);
  const root = doc.getRoot(), scene = root.listScenes()[0];
  // 1. classify every primitive; wheel parts split per wheel by triangle centroid
  const parts = new Map(), add = (k, p) => { if (!parts.has(k)) parts.set(k, []); parts.get(k).push(p); };
  const c3 = [0, 0, 0];
  for (const it of items) for (const p of it.m.listPrimitives()) {
    const part = cfg.part(it.n.getName(), p.getMaterial()?.getName() || '');
    if (!WHEEL_PARTS.has(part)) { add(part, p); continue; }
    const pos = p.getAttribute('POSITION').getArray(), idx = indexArray(p), by = [[], [], [], []];
    for (let t = 0; t < idx.length / 3; t++) by[quad(centroid(pos, idx, t, c3))].push(t);
    by.forEach((list, w) => { if (list.length) add(`${part}${w}`, subPrimitive(doc, p, list)); });
  }
  // 2. measurements (before simplification): wheel centres / radius from the tyres, steering hub + tilt
  const meas = { id, credit: cfg.credit, licence: cfg.licence, lhd: cfg.lhd, wheels: [] };
  for (let w = 0; w < 4; w++) {
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const p of parts.get(`tyre${w}`) || []) { const a = p.getAttribute('POSITION').getArray(); for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], a[i + k]); mx[k] = Math.max(mx[k], a[i + k]); } }
    meas.wheels.push({ c: [0, 1, 2].map(k => +((mn[k] + mx[k]) / 2).toFixed(4)), r: +((mx[1] - mn[1]) / 2).toFixed(4), width: +(mx[0] - mn[0]).toFixed(4) });
  }
  const W = meas.wheels; meas.wheelbase = +(((W[0].c[2] + W[1].c[2]) - (W[2].c[2] + W[3].c[2])) / 2).toFixed(4);
  meas.track = +(((W[0].c[0] - W[1].c[0]) + (W[2].c[0] - W[3].c[0])) / 2).toFixed(4);
  meas.wheelR = +((W[0].r + W[1].r + W[2].r + W[3].r) / 4).toFixed(4);
  {
    const pts = []; for (const p of parts.get('sw') || []) pts.push(...p.getAttribute('POSITION').getArray());
    const { c, n } = pca(new Float32Array(pts)); const nn = n[2] < 0 ? n.map(x => -x) : n;   // normal pointing forward (away from the driver)
    // hub: centre of the rim ring = bounding box centre in the wheel plane
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < pts.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pts[i + k]); mx[k] = Math.max(mx[k], pts[i + k]); }
    const hub = [0, 1, 2].map(k => (mn[k] + mx[k]) / 2);
    meas.sw = { hub: hub.map(x => +x.toFixed(4)), normal: nn.map(x => +x.toFixed(4)), tilt: +Math.atan2(-nn[1], nn[2]).toFixed(4), yaw: +Math.atan2(nn[0], nn[2]).toFixed(4) };
    if (cfg.sw) Object.assign(meas.sw, cfg.sw);   // (its column is one piece with the wheel: the rim's own plane)
  }
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const [k, ps] of parts) if (/^(paint|body|glass)/.test(k)) for (const p of ps) { const a = p.getAttribute('POSITION').getArray(); for (let i = 0; i < a.length; i += 3) for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], a[i + j]); mx[j] = Math.max(mx[j], a[i + j]); } }
  meas.body = { min: mn.map(x => +x.toFixed(3)), max: mx.map(x => +x.toFixed(3)) };
  // 3. new scene: one node + mesh per part, primitives joined per material, simplified to budget
  for (const n of scene.listChildren()) scene.removeChild(n);
  let total = 0; const partTris = {};
  for (const [k, ps] of parts) {
    const base = k.replace(/\d$/, ''), b = cfg.budget[base] ?? [1, 0.3], target = b[lod];
    // join by material + attribute layout
    const groups = new Map();
    for (const p of ps) { const key = (p.getMaterial()?.getName() || '') + '|' + p.listSemantics().sort().join(','); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(p); }
    const mesh = doc.createMesh(k), nTot = ps.reduce((s, p) => s + tris(p), 0);
    for (const g of groups.values()) {
      for (const p of g) if (!p.getIndices()) p.setIndices(doc.createAccessor().setType('SCALAR').setArray(indexArray(p)).setBuffer(root.listBuffers()[0]));
      const j = g.length > 1 ? joinPrimitives(g) : g[0];
      const n = tris(j), want = target <= 1 ? Math.ceil(n * target) : Math.ceil(target * n / nTot);
      simplifyTo(j, want, b[2 + lod] ?? (lod ? 0.05 : 0.004), base === 'tyre', lod ? 0.35 : 1.2, lod ? ['Permissive'] : []);   // LOD1: may collapse across UV seams (Permissive), keeps UVs sane unlike sloppy
      mesh.addPrimitive(j);
    }
    const node = doc.createNode(k).setMesh(mesh); scene.addChild(node);
    partTris[k] = mesh.listPrimitives().reduce((s, p) => s + tris(p), 0); total += partTris[k];
  }
  meas.tris = total; meas.parts = partTris;
  const px = lod ? 512 : 1024;
  await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: lod ? 82 : 88, resize: [px, px] }), quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }), prune());
  const out = join(OUT, lod ? `${id}_lod1.glb` : `${id}.glb`); await io.write(out, doc);
  meas.kb = Math.round(statSync(out).size / 1024);
  return meas;
}
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CARS);
for (const id of ids) {
  const m0 = await build(id, 0), m1 = await build(id, 1);
  // cog estimate for the record (the physics keeps its own CAR.cogH / front / rear, tuned in tools/tests)
  const json = { ...m0, lod1: { tris: m1.tris, kb: m1.kb, parts: m1.parts } };
  writeFileSync(join(OUT, `${id}.json`), JSON.stringify(json, null, 1));
  console.log(id, 'LOD0', m0.tris, 'tris', m0.kb, 'KB; LOD1', m1.tris, 'tris', m1.kb, 'KB'); console.log(JSON.stringify({ wb: m0.wheelbase, track: m0.track, r: m0.wheelR, sw: m0.sw, body: m0.body, parts: m0.parts }));
}
