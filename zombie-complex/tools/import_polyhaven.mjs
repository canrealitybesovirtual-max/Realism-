// Poly Haven props (CC0, photoscanned) -> zombie-complex/models/ph.json + ph.bin + ph/*.jpg|png, plus props-dims.mjs.
// Usage: node zombie-complex/tools/import_polyhaven.mjs <dir>   (<dir>/<id>/<id>.gltf + textures, the 1k glTF downloads)
// Per asset (LIST below): every primitive put in the asset's frame (node transforms), turned so its front faces +z,
// stood on y 0 and centred in x / z (wall pieces: back on z 0). Primitives merged per material. Near detail is
// simplified with meshoptimizer's attribute-aware simplifier (normals + uv) to a triangle budget by size, the far
// level to a fifth of that (collapses across uv seams allowed where the seams stop it). Indexed geometry, float32 position / normal / uv. Textures resized by size of the model
// (256 / 512 / 1024 px): base colour, GL normal, ARM (R ambient occlusion, G roughness, B metal: three reads G / B,
// aoMap reads R). Glass parts are kept as a clear material, cut-out parts (alpha) as alpha-tested PNGs.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { execFileSync } from 'child_process';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'models'), TEX = join(OUT, 'ph');
const SRC = process.argv[2];
const { MeshoptSimplifier: MS } = await import('../../cqc/vendor/meshopt/meshopt_simplifier.js');
await MS.ready;

// key, Poly Haven id, yaw (deg, turns the model so its front faces +z; checked with tools/ph_preview.html), wall-mounted,
// optional scale, optional tilt about x (deg, e.g. to lay a tool flat)
export const LIST = [
  ['rack', 'worn_metal_rack', 0], ['cardboard', 'cardboard_box_01', 0], ['pcrate', 'plastic_crate_02', 0],
  ['mcrate', 'old_military_crate', 0], ['wcrate', 'wooden_military_crate', 0], ['jerry', 'metal_jerrycan_green', 0], ['drum', 'barrel_03', 0], ['drumR', 'Barrel_01', 0], ['drumP', 'Barrel_02', 0],
  ['chest', 'metal_tool_chest', 0], ['toolcart', 'tool_cart', 0], ['vice', 'bench_vice_01', 0], ['toolbox', 'metal_toolbox', 0],
  ['stool', 'metal_stool_02', 0], ['welder', 'portable_welding_cart', 0], ['desk', 'metal_office_desk', 0],
  ['chair', 'SchoolChair_01', 0], ['filing', 'vintage_wooden_drawer_01', 0], ['radio', 'vintage_radio_transceiver', 0],
  ['meter', 'retro_multimeter', 0], ['clock', 'wall_clock', 0, true], ['bed', 'old_bed_frame', 180], ['medbox', 'medical_box', 0],
  ['gasmask', 'old_gas_mask', 0, true], ['gallon', 'plastic_bottle_gallon', 0], ['wheelchair', 'wheelchair_01', 0],
  ['panel', 'power_box_01', 0, true], ['jbox', 'utility_box_01', 0, true], ['bin', 'metal_trash_can', 0],
  ['tub', 'industrial_pastic_container', 0], ['wetsign', 'WetFloorSign_01', 0], ['boots', 'rubber_boots', 0],
  ['alarm', 'fire_alarm', 0, true], ['wrench', 'pipe_wrench', 0, false, 1, 90], ['torch', 'signal_flashlight', 0],
  // Sketchfab, CC-BY-4.0 (models/CREDITS.txt): the user's uploads, GLB converted to a glTF folder of the same layout
  ['toilet', 'prison_toilet', 0, true], ['sink', 'metal_sink', 0, true], ['fluo', 'fluo_lamp', 0],
  ['jaildoor', 'jail_door', 180], ['odoorA', 'office_door_a', 0, false, 1, 0, 1600], ['odoorB', 'office_door_b', 0, false, 1, 0, 1600], ['bunkerdoor', 'bunker_door', 0, false, 0.009], ['tees', 'folded_tees', 0, false, 1, 0, 1500],
  // user uploads Dec 3 (Sketchfab, CC-BY-4.0, split by tools/split_glb.py): tanks, pump, shelf, food, machinery pipes
  ['tankA', 'tank_a', 0, false, 0.01, 0, 2500], ['tankB', 'tank_b', 0, false, 0.01, 0, 2500], ['tankC', 'tank_c', 0, false, 0.01, 0, 2500], ['tankD', 'tank_d', 0, false, 0.01, 0, 2500],
  ['cpump', 'cpump', 0, false, 0.0254, 0, 6000], ['mshelf', 'mshelf', 90], ['mop', 'mop', 0, false, 0.0037, -8, 1500], ['morgue', 'morgue', -90, false, 0.68, 0, 20000], ['bunk', 'bunk', 0, false, 1, 0, 6000],
  ['fcan1', 'fcan1', 0, false, 1, 0, 300],  ['fcan2', 'fcan2', 0, false, 1, 0, 300],  ['fcan3', 'fcan3', 0, false, 1, 0, 300],  ['fcan4', 'fcan4', 0, false, 1, 0, 300],  ['fcan5', 'fcan5', 0, false, 1, 0, 300],  ['fcereal', 'fcereal', 0, false, 1, 0, 300],  ['fcoffee', 'fcoffee', 0, false, 1, 0, 300],  ['fpasta', 'fpasta', 0, false, 1, 0, 300],  ['fsalt', 'fsalt', 0, false, 1, 0, 300],  ['fporridge', 'fporridge', 0, false, 1, 0, 300],  ['fsaus', 'fsaus', 0, false, 1, 0, 300],  ['fmatch', 'fmatch', 0, false, 1, 0, 300],  ['fpills', 'fpills', 0, false, 1, 0, 300],  ['fdeterg', 'fdeterg', 0, false, 1, 0, 300],  ['fdish', 'fdish', 0, false, 1, 0, 300],  ['fbleach', 'fbleach', 0, false, 1, 0, 300],  ['foil', 'foil', 0, false, 1, 0, 300],
  ['pipeS1', 'pipeS1', 0, false, 0.01, 0, 600], ['pipeS2', 'pipeS2', 0, false, 0.01, 0, 600], ['pipeC1', 'pipeC1', 0, false, 0.01, 0, 600], ['pipeP1', 'pipeP1', 0, false, 0.01, 0, 900], ['pipeP2', 'pipeP2', 0, false, 0.01, 0, 900],
 ['clothes', 'folded_clothes', 0, false, 1, 0, 2500],   // BlenderKit photoscans (royalty free), recoloured to issue olive / khaki   // odoorA / B: room doors (two sign styles)
  // second batch: bunker clutter (budget kept low: they are many and mostly small)
  ['propane', 'propane_tank', 0], ['lpg', 'small_lpg_tank', 0], ['handtruck', 'hand_truck', 0, false, 1, 0, 1800], ['pjerry', 'plastic_jerrycan', 0],
  ['pbin', 'plastic_container', 0], ['cement', 'cement_bag', 0], ['trashbag', 'trashbag', 0], ['compressor', 'old_military_compressor', 90, false, 1, 0, 3000],
  ['genset', 'portable_generator', 0], ['drillpress', 'old_drill_press', 0], ['oiltin', 'oil_tin', 0, false, 1, 0, 300], ['cleantin', 'cleaner_tin_01', 0, false, 1, 0, 300],
  ['crowbar', 'crowbar_01', 0, false, 1, 0, 300], ['sledge', 'sledgehammer_01', 0, false, 1, 0, 400], ['cutters', 'bolt_cutters_01', 0, false, 1, 0, 600],
  ['ladder', 'wooden_ladder', 0, false, 1, 0, 1800], ['broom', 'plastic_broom', 0, false, 1, 0, 800], ['dustpan', 'dustpan', 0, false, 1, 0, 300],
  ['plunger', 'plunger', 0, false, 1, 0, 300], ['bleach', 'bleach_bottle', 0, false, 1, 0, 300], ['cleaner5', 'multi_cleaner_5_litre', 0, false, 1, 0, 300],
  ['crt', 'television_02', 0], ['clipboard', 'clipboard', 0, false, 1, 0, 300], ['binder', 'binder_notebook', 0, false, 1, 0, 400],
  ['stapler', 'vintage_stapler', 0, false, 1, 0, 300], ['notepads', 'office_notepads', 0, false, 1, 0, 200], ['instrument', 'vintage_spacecraft_instrument', 0],
  ['microscope', 'industrial_microscope', 0, false, 1, 0, 1200], ['chemset', 'chemistry_set', 0, false, 1, 0, 1500], ['crutches', 'vintage_crutches_01', 0, false, 1, 0, 1200],
  ['cigs', 'cigarette_pack', 0, false, 1, 0, 150],
  ['thermos', 'plastic_thermos', 0, false, 1, 0, 400], ['mousetrap', 'mousetrap', 0, false, 1, 0, 200], ['cctv', 'security_camera_01', 0, true, 1, 0, 1200],
  // third batch: per room use (workshop tools, saferoom belongings, radiac bench, records, food store, basement)
  ['oilcan', 'small_oil_can_01', 0, false, 1, 0, 400], ['lube', 'lubricant_spray', 0, false, 1, 0, 250], ['rustcan', 'can_rusted', 0, false, 1, 0, 250],
  ['mjerry', 'metal_jerrycan', 0, false, 1, 0, 900], ['cwrench', 'combination_wrench', 0, false, 1, 0, 200], ['awrench', 'adjustable_wrench', 0, false, 1, 90, 300],
  ['screwdrivers', 'screwdrivers_02', 0, false, 1, 0, 400], ['tape', 'measuring_tape_01', 0, false, 1, 0, 250], ['hacksaw', 'rusted_hacksaw', 0, false, 1, 90, 400],
  ['pipelamp', 'industrial_pipe_lamp', 0, false, 1, 0, 900], ['stool3', 'metal_stool_03', 0, false, 1, 0, 1200], ['scart', 'industrial_storage_cart', 0, false, 1, 0, 2000],
  ['drainc', 'drain_cleaner', 0, false, 1, 0, 300], ['manhole', 'water_manhole_cover', 0, false, 1, 0, 600], ['pcrate3', 'plastic_crate_03', 0, false, 1, 0, 1200],
  ['bcrate', 'plastic_crate_01', 0, false, 1, 0, 1200], ['suitcase', 'vintage_suitcase', 0, false, 1, 0, 1200], ['kettle', 'vintage_electric_kettle', 0, false, 1, 0, 800],
  ['searchlight', 'portable_searchlight', 0, false, 1, 0, 1000], ['mthermos', 'modified_thermos', 0, false, 1, 0, 600], ['pot', 'pot_enamel_01', 0, false, 1, 0, 700],
  ['jug', 'jug_01', 0, false, 1, 0, 500], ['bunsen', 'bunsen_burner', 0, false, 1, 0, 700], ['circuit', 'circuit_board', 0, false, 1, 0, 800],
  ['binoculars', 'binoculars', 0, false, 1, 0, 900], ['magnifier', 'magnifying_glass_01', 0, false, 1, 90, 400], ['specs', 'round_spectacles', 0, false, 1, 0, 400],
  ['bookshelf', 'wooden_bookshelf_worn', 0, false, 1, 0, 2000], ['cabinet', 'painted_wooden_cabinet_02', 0, false, 1, 0, 900], ['cigcase', 'cigarette_case', 0, false, 1, 0, 300],
  ['medtape', 'medical_tape', 0, false, 1, 0, 300],
  // characters (static, for a look in the headset before rigging): Sketchfab, CC-BY-4.0; human_female: Sketchfab Standard licence
  ['zf1', 'zombie_female1', 0, false, 0.01, 0, 9000], ['zwoman', 'zombie_woman', 0, false, 0.01, 0, 9000],
  ['zgirl', 'zombie_girl', 0, false, 0.01, 0, 9000], ['human', 'human_female', 0, false, 1, 0, 14000],
];

const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function trs(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, t[0], t[1], t[2], 1];
}
function load(id) {
  const dir = join(SRC, id), g = JSON.parse(readFileSync(join(dir, id + '.gltf')));
  const bufs = g.buffers.map(b => readFileSync(join(dir, b.uri)));
  const acc = i => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], b = bufs[v.buffer], off = b.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
    const w = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const st = v.byteStride ? v.byteStride / T.BYTES_PER_ELEMENT : w, src = new T(b.buffer, off, (a.count - 1) * st + w), out = new (T === Float32Array ? Float32Array : Uint32Array)(a.count * w);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < w; k++) out[i * w + k] = src[i * st + k]; return out; };
  const prims = [];
  const walk = (ni, M) => { const n = g.nodes[ni], W = mul(M, trs(n));
    if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue;   // lines / points (CAD edge outlines): not surfaces
      const P = acc(p.attributes.POSITION), N = p.attributes.NORMAL !== undefined ? acc(p.attributes.NORMAL) : null, U = p.attributes.TEXCOORD_0 !== undefined ? acc(p.attributes.TEXCOORD_0) : new Float32Array(P.length / 3 * 2);
      const I = p.indices !== undefined ? acc(p.indices) : Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
      const Nn = N || (() => { const nn = new Float32Array(P.length); for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;   // no normals: area-weighted face normals
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
        for (const v of [a, b, c]) { nn[v] += fx; nn[v + 1] += fy; nn[v + 2] += fz; } } return nn; })();
      const Mw = n.skin !== undefined ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : W;   // skinned: vertices are already in model space
      for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]], [a, b, c] = [Nn[i], Nn[i + 1], Nn[i + 2]];
        P[i] = Mw[0] * x + Mw[4] * y + Mw[8] * z + Mw[12]; P[i + 1] = Mw[1] * x + Mw[5] * y + Mw[9] * z + Mw[13]; P[i + 2] = Mw[2] * x + Mw[6] * y + Mw[10] * z + Mw[14];
        const nx = Mw[0] * a + Mw[4] * b + Mw[8] * c, ny = Mw[1] * a + Mw[5] * b + Mw[9] * c, nz = Mw[2] * a + Mw[6] * b + Mw[10] * c, l = Math.hypot(nx, ny, nz) || 1;
        Nn[i] = nx / l; Nn[i + 1] = ny / l; Nn[i + 2] = nz / l; }
      prims.push({ P, N: Nn, U, I, mat: p.material ?? 0 });
    }
    for (const c of n.children || []) walk(c, W); };
  for (const r of g.scenes[g.scene || 0].nodes) walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return { g, dir, prims };
}
function texPath(g, ti) { if (ti === undefined) return null; const img = g.images[g.textures[ti].source]; return img.uri; }
function simplify(P, N, U, I, target, err, flags = []) {
  if (I.length / 3 <= target) return I;
  const nv = P.length / 3, A = new Float32Array(nv * 5);
  for (let i = 0; i < nv; i++) { A[i * 5] = N[i * 3]; A[i * 5 + 1] = N[i * 3 + 1]; A[i * 5 + 2] = N[i * 3 + 2]; A[i * 5 + 3] = U[i * 2]; A[i * 5 + 4] = U[i * 2 + 1]; }
  const [out] = MS.simplifyWithAttributes(I, P, 3, A, 5, [0.6, 0.6, 0.6, 1.2, 1.2], null, Math.floor(target) * 3, err, flags);
  return out;
}

mkdirSync(TEX, { recursive: true });
const blob = []; let off = 0;
const put = arr => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const o = off; blob.push(b); off += b.length; const pad = (4 - (b.length % 4)) % 4; if (pad) { blob.push(Buffer.alloc(pad)); off += pad; } return o; };
const man = { protos: {} }, dims = {}, report = [];
for (const [key, id, yawD, wall, scl = 1, rxD = 0, budgetMax = 0] of LIST) {
  const { g, dir, prims } = load(id), yaw = yawD * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), rc = Math.cos(rxD * Math.PI / 180), rs = Math.sin(rxD * Math.PI / 180);
  if (rxD) for (const p of prims) for (const A of [p.P, p.N]) for (let i = 0; i < A.length; i += 3) { const y = A[i + 1], z = A[i + 2]; A[i + 1] = rc * y - rs * z; A[i + 2] = rs * y + rc * z; }
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let i = 0; i < p.P.length; i += 3) {
    const x = p.P[i] * scl, z = p.P[i + 2] * scl; p.P[i] = cy * x + sy * z; p.P[i + 1] *= scl; p.P[i + 2] = -sy * x + cy * z;
    const nx = p.N[i], nz = p.N[i + 2]; p.N[i] = cy * nx + sy * nz; p.N[i + 2] = -sy * nx + cy * nz;
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.P[i + k]); hi[k] = Math.max(hi[k], p.P[i + k]); } }
  const sh = [-(lo[0] + hi[0]) / 2, -lo[1], wall ? -lo[2] : -(lo[2] + hi[2]) / 2];
  for (const p of prims) for (let i = 0; i < p.P.length; i += 3) for (let k = 0; k < 3; k++) p.P[i + k] += sh[k];
  const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], big = Math.max(...size);
  const res = big < 0.4 ? 256 : big < 1.3 ? 512 : 1024, budget = budgetMax || (big < 0.4 ? 700 : big < 1.0 ? 1500 : big < 1.6 ? 3000 : 4500);
  // merge per material
  const byMat = new Map();
  for (const p of prims) { const L = byMat.get(p.mat) || []; L.push(p); byMat.set(p.mat, L); }
  const totalTris = prims.reduce((s, p) => s + p.I.length / 3, 0), parts = [];
  for (const [mi, L] of byMat) {
    const nv = L.reduce((s, p) => s + p.P.length / 3, 0), ni = L.reduce((s, p) => s + p.I.length, 0);
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni);
    let v = 0, k = 0; for (const p of L) { P.set(p.P, v * 3); N.set(p.N, v * 3); U.set(p.U, v * 2); for (const x of p.I) I[k++] = x + v; v += p.P.length / 3; }
    const share = ni / 3 / totalTris, nearT = budget * share, farT = Math.max(40, budget * share * 0.2);
    let nearI = simplify(P, N, U, I, nearT, 0.012);
    if (nearI.length / 3 > nearT * 1.6) nearI = simplify(P, N, U, I, nearT, 0.035);                       // dense scans: allow a little more error
    if (nearI.length / 3 > nearT * 1.6) nearI = simplify(P, N, U, I, nearT, 0.035, ['Permissive']);       // uv seams stopped it
    let farI = simplify(P, N, U, nearI, farT, 0.05);
    if (farI.length / 3 > farT * 1.5) farI = simplify(P, N, U, nearI, farT, 0.05, ['Permissive']);   // uv seams stopped it: far away, collapses may cross them
    // compact to the vertices the near level uses (the far level uses a subset)
    const used = new Int32Array(nv).fill(-1); let c = 0; for (const x of nearI) if (used[x] < 0) used[x] = c++;
    const cP = new Float32Array(c * 3), cN = new Float32Array(c * 3), cU = new Float32Array(c * 2);
    for (let i = 0; i < nv; i++) { const j = used[i]; if (j < 0) continue; cP.set(P.subarray(i * 3, i * 3 + 3), j * 3); cN.set(N.subarray(i * 3, i * 3 + 3), j * 3); cU.set(U.subarray(i * 2, i * 2 + 2), j * 2); }
    const rI = a => { const o = c < 65536 ? new Uint16Array(a.length) : new Uint32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = used[a[i]]; return o; };
    const nI = rI(nearI), fI = rI(farI);
    const m = g.materials[mi] || {}, sg = m.extensions?.KHR_materials_pbrSpecularGlossiness,
      pb = sg && !m.pbrMetallicRoughness?.baseColorTexture ? { baseColorTexture: sg.diffuseTexture, baseColorFactor: sg.diffuseFactor, roughnessFactor: 0.8, metallicFactor: 0 } : m.pbrMetallicRoughness || {}, glass = /cornea/i.test(m.name || '') || m.alphaMode === 'BLEND' && (/glass/i.test(m.name || '') || !pb.baseColorTexture);
    const cut = (m.alphaMode === 'BLEND' || m.alphaMode === 'MASK') && !glass;
    // small parts (eyes, teeth, nails) get smaller textures than the model's

    const pBig = Math.max(...[0, 1, 2].map(k => { let a = 1e9, b = -1e9; for (let i = k; i < c * 3; i += 3) { a = Math.min(a, cP[i]); b = Math.max(b, cP[i]); } return b - a; }));
    const pres = Math.min(res, pBig < 0.06 ? 128 : pBig < 0.2 ? 256 : pBig < 0.5 ? 512 : 1024);
    const tex = (ti, suf, alpha) => { const uri = texPath(g, ti); if (!uri) return null; const name = `${key}_${mi}_${suf}.${alpha ? 'png' : 'jpg'}`;
      execFileSync('python3', ['-I', '-c', `import sys;from PIL import Image;im=Image.open(sys.argv[1]);im=im.convert('RGBA' if sys.argv[4]=='1' else 'RGB').resize((int(sys.argv[3]),int(sys.argv[3])),Image.LANCZOS);im.save(sys.argv[2],**({} if sys.argv[4]=='1' else {'quality':88}))`, join(dir, uri), join(TEX, name), String(pres), alpha ? '1' : '0']);
      return 'ph/' + name; };
    const mat = { name: m.name, glass, cut,
      // a black base-colour factor (vertex-coloured hair here) becomes dark brown
      color: (c3 => c3.every(v => v === 0) ? [0.11, 0.09, 0.075] : c3)((pb.baseColorFactor || [1, 1, 1, 1]).slice(0, 3)), opacity: (pb.baseColorFactor || [1, 1, 1, 1])[3], rough: pb.roughnessFactor ?? 1, metal: pb.metallicFactor ?? 1,
      map: glass ? null : tex(pb.baseColorTexture?.index, 'd', cut), normalMap: glass ? null : tex(m.normalTexture?.index, 'n'),
      arm: glass ? null : tex(pb.metallicRoughnessTexture?.index, 'a'), emissive: glass ? null : tex(m.emissiveTexture?.index, 'e') };
    parts.push({ nv: c, pos: put(cP), nrm: put(cN), uv: put(cU), i16: c < 65536, near: { o: put(nI), n: nI.length }, far: { o: put(fI), n: fI.length }, mat });
    report.push(`${key} m${mi} ${ni / 3} -> ${nI.length / 3} / ${fI.length / 3} tris, ${c} verts, ${res}px${glass ? ' glass' : ''}${cut ? ' cut' : ''}`);
  }
  const s = size.map(x => +x.toFixed(3));
  // tops: heights of upward-facing surfaces (shelves, desk tops, lids) that cover at least a quarter of the footprint
  const bins = new Map();
  for (const p of prims) for (let t = 0; t < p.I.length; t += 3) {
    const a = p.I[t] * 3, b = p.I[t + 1] * 3, c = p.I[t + 2] * 3, P = p.P;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); if (!l || ny / l < 0.95) continue;
    const y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3, k = Math.round(y * 50), bb = bins.get(k) || { a: 0, ya: 0 }; bb.a += l / 2; bb.ya += y * l / 2; bins.set(k, bb);   // exact height per bin (area-weighted), not rounded
  }
  const foot = size[0] * size[2], tops = [];
  for (const [k, bb] of [...bins].sort((x, y) => x[0] - y[0])) if (bb.a >= foot * 0.25 && k / 50 > 0.08) { const y = +(bb.ya / bb.a).toFixed(4); if (tops.length && y - tops[tops.length - 1] < 0.06) tops[tops.length - 1] = y; else tops.push(+y.toFixed(3)); }
  man.protos[key] = { id, parts, size: s, wall: !!wall, tops };
  dims[key] = { s, tops };
}
// half-size copies for standalone headsets (zc-props loads ph/q/ on the Quest browser)
mkdirSync(join(TEX, 'q'), { recursive: true });
execFileSync('python3', ['-I', '-c', `import sys,glob,os
from PIL import Image
for f in [g for e in ('*.jpg','*.png') for g in glob.glob(os.path.join(sys.argv[1],e))]:
  im=Image.open(f); w,h=im.size; nw=max(128,w//2) if w>256 else w; nh=max(128,h//2) if h>256 else h
  o=os.path.join(sys.argv[1],'q',os.path.basename(f)); im2=im.resize((nw,nh),Image.LANCZOS) if (nw,nh)!=(w,h) else im
  im2.save(o) if f.endswith('.png') else im2.convert('RGB').save(o,quality=86)`, TEX]);
writeFileSync(join(OUT, 'ph.bin'), Buffer.concat(blob));
writeFileSync(join(OUT, 'ph.json'), JSON.stringify(man));
writeFileSync(join(ROOT, 'props-dims.mjs'), '// Generated by tools/import_polyhaven.mjs: per Poly Haven prop: s = size [x, y, z] in metres as placed (front +z),\n// tops = heights of its shelves / top surfaces (where other props can stand).\nexport const PH_DIMS = ' + JSON.stringify(dims) + ';\n');
console.log(report.join('\n')); console.log('bin', (off / 1024 / 1024).toFixed(2), 'MB');
