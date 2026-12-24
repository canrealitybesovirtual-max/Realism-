// Zombie Complex: the world (geometry, baked light, colliders, doors, props, streaming, portal culling), with no player.
// Used by the standalone page (index.html) and by CQC's "Zombie Complex" map, which imports this file only when that map
// is picked. Paths are relative to this file. opt: { RAPIER, world, scene, renderer, body?, groups?, leafGroups?,
// onCollider?(col, c), onLeaf?(col, d, l), headset?, labels?, props?, say? }.
import * as THREE from 'three';
import { buildComplex, loadSetsG, levelAtY, LEVEL_Y, DIM, MSTAIR } from './zc-build.mjs';
import { GFXOPT, finishTextures, signAtlas, LOOK, levelMaterial, waterMaterial, leafHook, propHook, ROOMK, roomLightInit, roomLightTick } from './zc-look.mjs';
import { packLevel, lmUV, lmRect, vertexLitList } from './zc-light.mjs';
import { initProps, HATCH } from './zc-props.mjs';
import { decalAtlas, decalMaterial, decalGeo } from './zc-decals.mjs';
export { LOOK, GFXOPT, LEVEL_Y, DIM, levelAtY, ROOMK };
const BASE = new URL('./', import.meta.url).href;

export async function createComplex(opt) {
const { RAPIER, world, scene, renderer } = opt, HEADSET = !!opt.headset, say = opt.say || (() => {});
// opt.only: level keys to run (CQC: ['l100'] while the other floors are not ready). Others: no bake, colliders, doors,
// props or meshes; their stair doors locked, the machine-room stair to the 200 mezzanine barred.
const ON = lv => !opt.only || opt.only.includes(lv.key);
const t0 = performance.now();
const CX = buildComplex();
const { levels, N, portals, portalsOf, cellLevel } = CX;
const buildMs = performance.now() - t0;

// ---------------------------------------------------------------- Phase 3: baked light for the replica levels (bake/<key>.*)
// A level whose bake is missing or out of date (signature) falls back to the greybox material.
const BAKE = { ok: [], why: [] };
const FIN = await finishTextures(BASE + 'textures/');
LOOK.uTexA.value = FIN.alb; LOOK.uTexN.value = FIN.nor; LOOK.uTexO.value = FIN.orm;
LOOK.uLevel0.value = LEVEL_Y.b; LOOK.uFtf.value = DIM.ftf; LOOK.uDampTop.value = LEVEL_Y.b + DIM.ftf - 0.1;
await Promise.all(levels.map(async (lv, L) => {
  if (!lv.rep || !ON(lv)) return;
  try {
    const pack = packLevel(lv), j = await (await fetch(`${BASE}bake/${lv.key}.json`, { cache: 'no-cache' })).json();
    if (j.sig !== pack.sig) { BAKE.why.push(`${lv.key}: bake out of date`); return; }
    const vl = new Uint8Array(await (await fetch(`${BASE}bake/${lv.key}.vl`, { cache: 'no-cache' })).arrayBuffer());
    const tex = await new THREE.TextureLoader().loadAsync(`${BASE}bake/${lv.key}.png`);
    const ldir = await new THREE.TextureLoader().loadAsync(`${BASE}bake/${lv.key}_d.png`).catch(() => null);   // light direction (bake_light.mjs); none = flat
    tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    if (ldir) { ldir.flipY = false; ldir.colorSpace = THREE.NoColorSpace; ldir.generateMipmaps = false; ldir.minFilter = ldir.magFilter = THREE.LinearFilter; ldir.needsUpdate = true; }
    // baked noise masks (tools/bake_masks.mjs): optional, must match this pack; ?masks=off evaluates the noise instead
    let mask = null;
    if (!/[?&]masks=off\b/.test(location.search)) try {
      const mj = await (await fetch(`${BASE}bake/${lv.key}_m.json`, { cache: 'no-cache' })).json();
      if (mj.sig === pack.sig) {
        mask = await new THREE.TextureLoader().loadAsync(`${BASE}bake/${lv.key}_m.webp`).catch(() => new THREE.TextureLoader().loadAsync(`${BASE}bake/${lv.key}_m.png`));
        mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.premultiplyAlpha = false; mask.generateMipmaps = false; mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true;
      } else BAKE.why.push(`${lv.key}: mask bake out of date`);
    } catch (e) { mask = null; }
    LOOK.uEmax.value = j.emax;
    lv.cells.forEach(c => { c.uv = lmUV(c.A, pack); c.uvr = lmRect(c.A, pack); c.vl = new Float32Array(c.A.lq.length * 3); if (c.W.p.length) c.wuv = lmUV(c.W, pack, c.A); });
    const list = vertexLitList(lv);
    for (let k = 0; k < list.length; k += 2) { const c = lv.cells[list[k]], i = list[k + 1], b = 3 * (k / 2); c.vl[3 * i] = vl[b] / 255; c.vl[3 * i + 1] = vl[b + 1] / 255; c.vl[3 * i + 2] = vl[b + 2] / 255; }
    lv.mat = levelMaterial(tex, signAtlas(lv.signs), ldir, mask); lv.masked = !!mask; lv.wmat = waterMaterial(tex); lv.doorLight = j.doors; lv.propLight = j.props || []; lv.baked = true; BAKE.ok.push(lv.key);
  } catch (e) { BAKE.why.push(`${lv.key}: no bake (${e.message})`); }
}));
LOOK.uWaterY.value = LEVEL_Y.b + DIM.waterH;

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 });
const WATER = new THREE.MeshStandardMaterial({ color: 0x2c5a72, roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.55, depthWrite: false });

// ---------------------------------------------------------------- physics (all colliders made once, enabled per loaded cell)
const ground = opt.body || world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
const colByCell = Array.from({ length: N }, () => []), allCols = [];
const _q = new THREE.Quaternion();
for (const lv of levels) if (ON(lv)) for (const c of lv.colliders) {
  if (opt.noNpc && c.npc) continue;                         // CQC: the standalone page's test zombies are not drawn there
  let d;
  if (c.t === 'cyl') d = RAPIER.ColliderDesc.cylinder(c.hh, c.r).setTranslation(...c.c);
  else {
    d = RAPIER.ColliderDesc.cuboid(Math.max(c.h[0], 0.005), Math.max(c.h[1], 0.005), Math.max(c.h[2], 0.005)).setTranslation(...c.c);
    if (c.t === 'ramp') d.setRotation({ x: c.q[0], y: c.q[1], z: c.q[2], w: c.q[3] });
  }
  if (opt.groups != null) d.setCollisionGroups(opt.groups);
  const col = world.createCollider(d, ground); col.setEnabled(!!opt.allColliders); if (opt.onCollider) opt.onCollider(col, c);
  const rec = { col, cells: c.cells.map(i => lv.base + i), on: false }; allCols.push(rec);
  for (const g of rec.cells) colByCell[g].push(rec);
}

// The machine-room stair climbs to the 200 Level mezzanine: barred while 200 is not running (a steel bar on posts, solid).
if (opt.only && opt.only.includes('l100') && !opt.only.includes('l200')) {
  const M = MSTAIR, x = M.x0 - 0.3, zc = (M.z0 + M.z1) / 2, hz = (M.z1 - M.z0) / 2 + 0.05;
  const c = { t: 'box', c: [x, 0.6, zc], h: [0.06, 0.6, hz], mat: 'metal', cells: [] };
  const d = RAPIER.ColliderDesc.cuboid(c.h[0], c.h[1], c.h[2]).setTranslation(...c.c); if (opt.groups != null) d.setCollisionGroups(opt.groups);
  const col = world.createCollider(d, ground); if (opt.onCollider) opt.onCollider(col, c);
  const bm = new THREE.MeshStandardMaterial({ color: 0xd2ad1e, roughness: 0.55, metalness: 0.3 }), pm = new THREE.MeshStandardMaterial({ color: 0x2b2d2e, roughness: 0.6, metalness: 0.5 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 2 * hz), bm); bar.position.set(x, 0.95, zc); scene.add(bar);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 10), pm); p.position.set(x, 0.5, zc + s * (hz - 0.03)); scene.add(p); }
  const sg = document.createElement('canvas'); sg.width = 256; sg.height = 96; const g2 = sg.getContext('2d'); g2.fillStyle = '#c8102e'; g2.fillRect(0, 0, 256, 96); g2.fillStyle = '#fff'; g2.font = 'bold 40px Arial'; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('NO ACCESS', 128, 50);
  const st = new THREE.CanvasTexture(sg); st.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshStandardMaterial({ map: st, roughness: 0.6 })); sign.position.set(x - 0.03, 0.8, zc); sign.rotation.y = -Math.PI / 2; scene.add(sign);
}

// ---------------------------------------------------------------- doors: one instanced mesh for every leaf, kinematic leaf colliders
const DOORS = [];
// The Bank of Canada vault's steel hatch (bunkerdoor prop) is the vault door itself: the door's one leaf becomes the
// hatch's leaf (hinge, length, swing out of the vault), drawn from the model by zc-props (KIT.hatch), no box leaf.
for (const lv of levels) if (ON(lv)) for (const pr of lv.props || []) if (pr.k === 'bunkerdoor') {
  const th = Math.atan2(pr.n[0], pr.n[1]), c = Math.cos(th), sn = Math.sin(th);             // model -> world: x' = x c + z s, z' = -x s + z c
  let best = null, bd = 1.6;
  for (const d of lv.doors) { if (d.kind !== 'room' || d.leaves.length !== 1) continue; const l = d.leaves[0], cx = l.hinge[0] + l.e[0] * l.w / 2, cz = l.hinge[1] + l.e[1] * l.w / 2, dd = Math.hypot(cx - pr.p[0], cz - pr.p[2]); if (dd < bd) { bd = dd; best = d; } }
  if (!best) continue;
  best.leaves = [{ hinge: [pr.p[0] + HATCH.hx * c + HATCH.hz * sn, pr.p[2] - HATCH.hx * sn + HATCH.hz * c], e: [-c, sn], w: HATCH.w, hatch: true }];
  best.n = [sn, c]; best.both = false; best.hatch = true; best.thick = 0.12; best.h = Math.min(best.h, 2.0);
}
const DCOL = { room: 0x9c8f78, stair: 0x6d7f8f, fire: 0x7d8a6a, blast: 0x7a7e84, lock: 0x8a4038 };
for (const lv of levels) if (ON(lv)) for (const d of lv.doors) {
  d.L = levels.indexOf(lv); d.cur = 0; d.tgt = 0; d.sign = 1; d.idle = 0;
  if (opt.only && opt.only.length < 2 && d.kind === 'stair') { d.lock = true; d.lockMsg = 'Locked: this floor only for now'; }   // one floor only: its stairs shut
  if (!d.lock && (d.kind === 'room' || d.kind === 'stair' || d.kind === 'blast')) { d.cur = d.tgt = 1; }  // ransacked: room doors left open
  if (opt.doorEdit) opt.doorEdit(d, lv);                     // CQC: the vault door is the safe room's door (unlocked, shut)
  d.maxA = d.kind === 'blast' ? Math.PI / 2 : Math.PI * 0.52;
  d.cells = [portals[d.portal]?.a, portals[d.portal]?.b].filter(g => g >= 0);
  if (d.hatch && portals[d.portal]) portals[d.portal].always = true;   // the hatch stands 0.5 m out of the wall: the opening behind it is always seen through
  DOORS.push(d);
}
const nLeaves = DOORS.reduce((s, d) => s + d.leaves.length, 0);
const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.15 }); leafHook(leafMat);
const leafGeo = new THREE.BoxGeometry(1, 1, 1), leafL = new Float32Array(nLeaves * 2).fill(-1), leafM = new Float32Array(nLeaves * 16);   // sources (per leaf); the mesh gets only the visible ones
const leafA = new THREE.InstancedBufferAttribute(new Float32Array(nLeaves * 2), 2); leafGeo.setAttribute('aLeaf', leafA);
const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, nLeaves);
leafMesh.frustumCulled = false; leafMesh.matrixAutoUpdate = false; leafMesh.castShadow = leafMesh.receiveShadow = true; scene.add(leafMesh);
{ let k = 0; const c = new THREE.Color(), di = new Map(); for (const d of DOORS) { const lv = levels[d.L], n = di.get(d.L) ?? 0; di.set(d.L, n + 1);
    for (const l of d.leaves) { l.i = k++; leafMesh.setColorAt(l.i, c.setHex(d.lock ? DCOL.lock : d.vault ? DCOL.blast : DCOL[d.kind] ?? DCOL.room)); if (lv.baked && lv.doorLight[n]) { leafL[2 * l.i] = lv.doorLight[n][0]; leafL[2 * l.i + 1] = lv.doorLight[n][1]; } } } }
const _m = new THREE.Matrix4(), _s = new THREE.Matrix4(), _sc = new THREE.Matrix4(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3(0, 1, 0), _az = new THREE.Vector3(), _p = new THREE.Vector3();
// door hardware: kick plates, lever handles + roses, vision panels, push bars, blast-door handles and hazard stripes.
// One instanced mesh; each part rides its leaf (offset in the leaf frame: x from the leaf centre toward the latch, y up, z out).
const HW = [], HWC = { steel: 0xa7aaac, black: 0x1e1f20, glass: 0x1d2a32, yellow: 0xd2ad1e, dark: 0x2b2d2e };
for (const d of DOORS) for (const l of d.leaves) {
  const w = l.w, h = d.h, t = d.thick / 2, add = (x, y, z, sx, sy, sz, c) => HW.push({ l, d, x, y: y - h / 2, z, sx, sy, sz, c });
  const both = (x, y, z, sx, sy, sz, c) => { add(x, y, z + t, sx, sy, sz, c); add(x, y, -z - t, sx, sy, sz, c); };
  if (d.hatch) continue;                                     // the vault hatch: the model's own hardware
  if (d.kind === 'blast' || d.vault) {
    both(w / 2 - 0.2, 1.0, 0.06, 0.06, 0.9, 0.06, HWC.dark);                                   // grab bar on standoffs
    for (let k = 0; k < Math.floor(w / 0.16); k++) if (k % 2 === 0) both(-w / 2 + 0.08 + k * 0.16, 0.12, 0.002, 0.15, 0.16, 0.004, HWC.yellow);
    continue;
  }
  both(0, 0.17, 0.0015, w - 0.08, 0.25, 0.003, HWC.steel);                                     // kick plates
  if (d.kind === 'fire') {
    both(0.02, 1.0, 0.045, w * 0.78, 0.045, 0.035, HWC.steel);                                 // push bar
    both(-w * 0.36, 1.0, 0.022, 0.03, 0.07, 0.045, HWC.dark); both(w * 0.4, 1.0, 0.022, 0.06, 0.08, 0.045, HWC.dark);
    both(0, 1.5, 0.001, 0.22, 0.42, 0.002, HWC.glass);                                        // wired-glass panel
  } else {
    both(w / 2 - 0.08, 1.05, 0.006, 0.065, 0.065, 0.012, HWC.steel);                           // rose
    both(w / 2 - 0.13, 1.05, 0.045, 0.13, 0.022, 0.022, HWC.steel);                            // lever
    both(w / 2 - 0.08, 1.05, 0.025, 0.02, 0.02, 0.04, HWC.steel);
    if (d.kind === 'stair') both(0, 1.45, 0.001, 0.16, 0.6, 0.002, HWC.glass);                // narrow vision panel
  }
}
const hwGeo = new THREE.BoxGeometry(1, 1, 1), hwL = new Float32Array(HW.length * 2).fill(-1), hwM = new Float32Array(HW.length * 16);
const hwA = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, HW.length) * 2), 2); hwGeo.setAttribute('aLeaf', hwA);
const hwMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.6 }); leafHook(hwMat, 4);
const hwMesh = new THREE.InstancedMesh(hwGeo, hwMat, Math.max(1, HW.length)); hwMesh.frustumCulled = false; hwMesh.matrixAutoUpdate = false; scene.add(hwMesh);
{ const c = new THREE.Color(); HW.forEach((p, i) => { hwMesh.setColorAt(i, c.setHex(p.c)); (p.l.hw ||= []).push(i); }); }
// ---------------------------------------------------------------- baked models: CQC's extinguisher (models/extinguisher.bin +
// its painted atlas), one instanced mesh, an instance shown only while its cell is drawn, lit by the bake (aPL).
const PROPS = [];
for (const lv of levels) if (ON(lv)) for (let i = 0; i < (lv.props || []).length; i++) if (lv.props[i].k === 'ext') PROPS.push({ pr: lv.props[i], g: lv.base + lv.props[i].ci, L: lv.baked ? (lv.propLight[i] || [0.6, 0.15]) : [0.6, 0.15], on: false });
let propMesh = null;
const _pm = new THREE.Matrix4(), _p0 = new THREE.Matrix4().makeScale(0, 0, 0);
function propVis() {                                   // only the extinguishers seen, packed at the front
  if (!propMesh) return; let ch = false;
  for (const q of PROPS) { const v = sphVis(q.g, q.sph); if (v !== q.on) { q.on = v; ch = true; } }
  if (!ch) return;
  let n = 0; const pl = propMesh.geometry.attributes.aPL;
  for (const q of PROPS) if (q.on) { propMesh.setMatrixAt(n, q.m); pl.setXY(n, q.L[0], q.L[1]); n++; }
  propMesh.count = n; propMesh.visible = n > 0; propMesh.instanceMatrix.needsUpdate = true; pl.needsUpdate = true;
}
if (PROPS.length) try {
  const buf = await (await fetch(BASE + 'models/extinguisher.bin')).arrayBuffer(), nv = new Uint32Array(buf, 4, 1)[0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, 8, nv * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf, 8 + nv * 12, nv * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf, 8 + nv * 24, nv * 2), 2));
  const tl = new THREE.TextureLoader(), [map, orm] = await Promise.all([tl.loadAsync(BASE + 'models/ext_map.jpg'), tl.loadAsync(BASE + 'models/ext_orm.png')]);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = orm.anisotropy = GFXOPT.aniso;
  const mat = new THREE.MeshStandardMaterial({ map, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 }); propHook(mat);
  const pl = new Float32Array(PROPS.length * 2); PROPS.forEach((q, i) => { pl[2 * i] = q.L[0]; pl[2 * i + 1] = q.L[1]; });
  g.setAttribute('aPL', new THREE.InstancedBufferAttribute(pl, 2));
  propMesh = new THREE.InstancedMesh(g, mat, PROPS.length); propMesh.frustumCulled = false; propMesh.castShadow = true;
  PROPS.forEach((q, i) => { const [nx, nz] = q.pr.n; q.m = new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(q.pr.p[0], q.pr.p[1], q.pr.p[2]); propMesh.setMatrixAt(i, _p0);
    q.sph = new THREE.Sphere(new THREE.Vector3(q.pr.p[0] + nx * 0.1, q.pr.p[1] + 0.6, q.pr.p[2] + nz * 0.1), 0.55); });
  propMesh.count = 0; propMesh.visible = false;
  scene.add(propMesh);
} catch (e) { console.warn('extinguisher model', e); }
function poseLeaf(d, l) {
  const a = d.cur * d.maxA * d.sign, ca = Math.cos(a), sa = Math.sin(a);
  const ex = l.e[0] * ca + d.n[0] * sa, ez = l.e[1] * ca + d.n[1] * sa;
  _ax.set(ex, 0, ez); _az.set(-ez, 0, ex);
  const cx = l.hinge[0] + ex * l.w / 2, cz = l.hinge[1] + ez * l.w / 2, cy = d.y0 + d.h / 2;
  _m.makeBasis(_ax, _ay, _az).setPosition(cx, cy, cz);
  if (l.jm) { const G = l.jg; l.jm.copy(_m).multiply(_sc.makeTranslation(0, -d.h / 2, 0)).multiply(_sc.makeScale(l.w / G.sx, d.h / G.sy, G.sz)); JD.dirty = true; }
  else _s.copy(_m).multiply(_sc.makeScale(l.w, d.h, d.thick)).toArray(leafM, l.i * 16);
  if (l.hw && !l.jm) for (const i of l.hw) { const p = HW[i]; _s.copy(_m).multiply(_sc.makeTranslation(p.x, p.y, p.z)).multiply(_sc.makeScale(p.sx, p.sy, p.sz)).toArray(hwM, i * 16); }
  DP.dirty = true;
  _q.setFromRotationMatrix(_m);
  if (!l.body) {
    l.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(cx, cy, cz).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }));
    const cd = RAPIER.ColliderDesc.cuboid(l.w / 2, d.h / 2, d.thick / 2); if (opt.leafGroups != null) cd.setCollisionGroups(opt.leafGroups);
    l.col = world.createCollider(cd, l.body); l.col.setEnabled(!!opt.allColliders); if (opt.onLeaf) opt.onLeaf(l.col, d, l);
  } else { l.body.setNextKinematicTranslation({ x: cx, y: cy, z: cz }); l.body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }); }
}
// Door leaves and their hardware: each frame only the doors seen (a door cell drawn and the opening inside its portal rect)
// are packed into the two meshes (matrices, colours, baked light); hidden doors cost nothing.
const DP = { dirty: true, leafC: leafMesh.instanceColor.array.slice(), hwC: hwMesh.instanceColor.array.slice() };
for (const d of DOORS) { let x = 0, z = 0; for (const l of d.leaves) { x += l.hinge[0] + l.e[0] * l.w / 2; z += l.hinge[1] + l.e[1] * l.w / 2; }
  d.sph = new THREE.Sphere(new THREE.Vector3(x / d.leaves.length, d.y0 + d.h / 2, z / d.leaves.length), 0.6 + d.leaves.reduce((a, l) => a + l.w, 0)); d.vis = 0; }
for (const d of DOORS) for (const l of d.leaves) poseLeaf(d, l);
HW.forEach((p, i) => { hwL[2 * i] = leafL[2 * p.l.i]; hwL[2 * i + 1] = leafL[2 * p.l.i + 1]; });
function doorPack() {
  let ch = DP.dirty; DP.dirty = false;
  for (const d of DOORS) { let v = 0; for (let k = 0; k < d.cells.length; k++) if (sphVis(d.cells[k], d.sph)) { v = 1; break; } if (v !== d.vis) { d.vis = v; ch = true; } }
  if (!ch) return;
  const LM = leafMesh.instanceMatrix.array, LC = leafMesh.instanceColor.array, HM = hwMesh.instanceMatrix.array, HC = hwMesh.instanceColor.array;
  let n = 0, h = 0;
  for (const d of DOORS) { if (!d.vis) continue;
    for (const l of d.leaves) { if (l.jm || l.hatch) continue;
      LM.set(leafM.subarray(l.i * 16, l.i * 16 + 16), n * 16); LC.set(DP.leafC.subarray(l.i * 3, l.i * 3 + 3), n * 3); leafA.array[2 * n] = leafL[2 * l.i]; leafA.array[2 * n + 1] = leafL[2 * l.i + 1]; n++;
      if (l.hw) for (const i of l.hw) { HM.set(hwM.subarray(i * 16, i * 16 + 16), h * 16); HC.set(DP.hwC.subarray(i * 3, i * 3 + 3), h * 3); hwA.array[2 * h] = hwL[2 * i]; hwA.array[2 * h + 1] = hwL[2 * i + 1]; h++; } } }
  leafMesh.count = n; leafMesh.visible = n > 0; hwMesh.count = h; hwMesh.visible = h > 0;
  const up = (a, k) => { if (!k) return; a.clearUpdateRanges(); a.addUpdateRange(0, k); a.needsUpdate = true; };   // 4.14: only the packed part goes up
  up(leafMesh.instanceMatrix, n * 16); up(leafMesh.instanceColor, n * 3); up(leafA, n * 2); up(hwMesh.instanceMatrix, h * 16); up(hwMesh.instanceColor, h * 3); up(hwA, h * 2);
}
const portalOpen = p => p.always || !p.door || p.door.cur > 0.04;
for (const d of DOORS) if (portals[d.portal]) portals[d.portal].door = d;

// ---------------------------------------------------------------- cell meshes, built and dropped by the streamer (time-sliced)
const cellMesh = new Array(N).fill(null), cellWater = new Array(N).fill(null), cellAcc = [], cellName = [];
let KIT = null; const KITC = new THREE.Vector3();
try { if (opt.props !== false) KIT = await initProps({ base: BASE + 'models/', scene, levels: levels.filter(ON), cellMesh, propHook, leafHook, renderer, shadows: !HEADSET, hold: !!opt.propHold, inArea: g => STREAM.now.has(g) || !!(cellMesh[g] && cellMesh[g].visible) }); } catch (e) { console.warn('kit props', e); }

// Door models (models/ph), one leaf per instance scaled to its opening, lit by the leaf's bake, near / far by distance,
// drawn while one of the door's cells is drawn. Stair doors: the steel corridor door ('jaildoor'). Room doors: the user's
// office doors (Sketchfab, CC-BY), 'odoorB' (storage plate) on stores / plant / armoury / food rooms, 'odoorA' (name plate
// with an OCCUPIED slider) on the rest. The office model has one lever (front only): a mirrored copy goes on the back; its
// front (the sign) faces the corridor (a single leaf hinges on the other jamb when that is needed). Each sign plate gets a
// label (room name, ROOM #n) from one R8 atlas, drawn over the plate within 12 m.
const JD = { groups: [], list: [], meshes: [], dirty: true, lab: null };
const ROOMUSE = { off: 'OFFICE', soq: 'QUARTERS', store: 'STORE', arm: 'ARMOURY', bunk: 'BUNK ROOM', med: 'MEDICAL', food: 'FOOD STORE', plant: 'PLANT ROOM', mess: 'MESS', rec: 'RECORDS', wc: 'WASHROOM', cmd: 'OPERATIONS' };
const PLATE = { odoorA: [0.0316, 1.798, 0.4405, 1.9141, -0.0009, 'A'], odoorB: [0.0344, 1.834, 0.435, 1.9362, -0.0009, 'B'] };   // model x0 y0 x1 y1, face z
function prepOffice(P) {           // centre the leaf in z, turn 180 deg (lever on the latch side), mirror the lever onto the back
  const z0 = -0.0345, hand = (x, y, z) => x > -0.53 && x < -0.29 && y > 0.9 && y < 1.11 && z > -0.002;
  for (const pt of P.parts) {
    const g = pt.geo, pos = g.attributes.position.array, nrm = g.attributes.normal.array, uv = g.attributes.uv.array, nv = pos.length / 3;
    const isH = new Uint8Array(nv); for (let i = 0; i < nv; i++) isH[i] = hand(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]) ? 1 : 0;
    const hv = []; for (let i = 0; i < nv; i++) if (isH[i]) hv.push(i);
    const P2 = new Float32Array((nv + hv.length) * 3), N2 = new Float32Array((nv + hv.length) * 3), U2 = new Float32Array((nv + hv.length) * 2), map = new Int32Array(nv).fill(-1);
    P2.set(pos); N2.set(nrm); U2.set(uv);
    hv.forEach((i, k) => { const j = nv + k; map[i] = j; P2[3 * j] = pos[3 * i]; P2[3 * j + 1] = pos[3 * i + 1]; P2[3 * j + 2] = 2 * z0 - pos[3 * i + 2];
      N2[3 * j] = nrm[3 * i]; N2[3 * j + 1] = nrm[3 * i + 1]; N2[3 * j + 2] = -nrm[3 * i + 2]; U2[2 * j] = uv[2 * i]; U2[2 * j + 1] = uv[2 * i + 1]; });
    for (let i = 0; i < P2.length; i += 3) { P2[i] = -P2[i]; P2[i + 2] = -(P2[i + 2] - z0); N2[i] = -N2[i]; N2[i + 2] = -N2[i + 2]; }
    const attr = { position: new THREE.BufferAttribute(P2, 3), normal: new THREE.BufferAttribute(N2, 3), uv: new THREE.BufferAttribute(U2, 2) };
    const idx = src => { const I = src.index.array, out = []; for (let t = 0; t < I.length; t += 3) { out.push(I[t], I[t + 1], I[t + 2]);
      if (isH[I[t]] && isH[I[t + 1]] && isH[I[t + 2]]) out.push(map[I[t]], map[I[t + 2]], map[I[t + 1]]); }   // mirrored: winding reversed
      const ng = new THREE.BufferGeometry(); for (const k in attr) ng.setAttribute(k, attr[k]); ng.setIndex(out); ng.boundingSphere = src.boundingSphere; return ng; };
    const far = pt.far === pt.geo ? null : pt.far; pt.geo = idx(g); pt.far = far ? idx(far) : pt.geo;
  }
}
if (KIT) try {
  for (const d of DOORS) if (d.kind === 'room' && !d.vault) { const lv = levels[d.L], c = d.cells.map(g => cellAcc[g] || levels[cellLevel[g]].cells[g - levels[cellLevel[g]].base]).find(c => c && !c.corr);
    d.style = c && /store|plant|arm|food/.test(c.t || '') ? 'odoorB' : 'odoorA'; }
  for (const [key, sz, sel] of [['jaildoor', 0.7, d => d.kind === 'stair'], ['odoorA', 0.62, d => d.style === 'odoorA'], ['odoorB', 0.62, d => d.style === 'odoorB']]) {
    const P = await KIT.proto(key); if (!P) continue;
    if (PLATE[key]) prepOffice(P);
    const G = { key, sx: P.size[0], sy: P.size[1], sz, list: [], meshes: [], plate: PLATE[key] };
    for (const d of DOORS) if (sel(d)) for (const l of d.leaves) { l.jm = new THREE.Matrix4(); l.jg = G; const q = { d, l, s: -1 }; G.list.push(q); JD.list.push(q); }
    for (const pt of P.parts) for (const g of [pt.geo, pt.far]) {
      if (G.meshes.some(m => m.geometry === g)) continue;
      const pl = new THREE.InstancedBufferAttribute(new Float32Array(G.list.length * 2), 2); g.setAttribute('aPL', pl);
      const im = new THREE.InstancedMesh(g, pt.mat, Math.max(1, G.list.length)); im.frustumCulled = false; im.count = 0; im.userData.pl = pl; im.userData.far = g === pt.far && pt.far !== pt.geo; im.castShadow = !im.userData.far; im.userData.both = pt.far === pt.geo; im.matrixAutoUpdate = false;
      scene.add(im); G.meshes.push(im); JD.meshes.push(im);
    }
    JD.groups.push(G);
  }
  // sign faces the corridor: front of a prepared office leaf (closed) = (e.z, -e.x); hinge on the other jamb when it faces a room and the other side is a corridor
  const cellAtW = (d, x, z) => { const lv = levels[d.L], i = lv.S.cellAt(x, z); return i >= 0 ? lv.base + i : -1; };
  const isCorr = g => g >= 0 && !!(levels[cellLevel[g]].cells[g - levels[cellLevel[g]].base].corr);
  for (const q of JD.list) { const { d, l } = q; if (!l.jg.plate) continue;
    const cx = l.hinge[0] + l.e[0] * l.w / 2, cz = l.hinge[1] + l.e[1] * l.w / 2, fx = l.e[1], fz = -l.e[0];
    const fr = cellAtW(d, cx + fx * 0.5, cz + fz * 0.5), bk = cellAtW(d, cx - fx * 0.5, cz - fz * 0.5);
    if (d.leaves.length === 1 && !isCorr(fr) && isCorr(bk)) { l.hinge = [l.hinge[0] + l.e[0] * (l.w + 0.01), l.hinge[1] + l.e[1] * (l.w + 0.01)]; l.e = [-l.e[0], -l.e[1]]; q.room = fr; }
    else q.room = isCorr(bk) ? fr : bk;
  }
  for (const q of JD.list) poseLeaf(q.d, q.l);
  JD.lab = makeDoorLabels(JD.list.filter(q => q.l.jg.plate));
} catch (e) { console.warn('door models', e); }
function makeDoorLabels(qs) {
  if (!qs.length) return null;
  const CW = 224, CH = 64, COLS = 9, ROWS = Math.ceil(qs.length / COLS), W = CW * COLS, H = ROWS * CH;   // 3.5 : 1 cells, ~4 MB with mips
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'middle';
  const fit = (t, px, maxW) => { let s = px; do { x.font = `bold ${s}px Arial, Helvetica, sans-serif`; s--; } while (x.measureText(t).width > maxW && s > 8); };
  qs.forEach((q, i) => {
    const ox = (i % COLS) * CW, oy = Math.floor(i / COLS) * CH, g = q.room, A = q.l.jg.plate[5] === 'A';
    const c = g >= 0 ? levels[cellLevel[g]].cells[g - levels[cellLevel[g]].base] : null;
    let name = (c ? c.n : 'ROOM').toUpperCase(); if (c && /^\d+[A-Z]?$/.test(c.n) && ROOMUSE[c.t]) name = ROOMUSE[c.t] + ' ' + c.n;
    const no = 'ROOM ' + (g + 1);
    x.save(); x.translate(ox, oy); x.scale(CW / 256, CH / 72);   // drawn in a 256 x 72 frame
    if (A) {                                   // grey bar, a groove, then the lower bar split (number | OCCUPIED)
      x.fillStyle = '#d4d4d2'; x.fillRect(0, 0, 256, 72); x.fillStyle = '#9a9a96'; x.fillRect(0, 39, 256, 3); x.fillRect(128, 42, 2, 24); x.fillRect(0, 66, 256, 2);
      x.fillStyle = '#202020'; fit(name, 22, 238); x.fillText(name, 128, 20); fit(no, 16, 116); x.fillText(no, 64, 54); fit('OCCUPIED', 15, 116); x.fillText('OCCUPIED', 192, 54);
    } else {                                   // rounded brushed plate, two lines
      x.fillStyle = '#4a3020'; x.fillRect(0, 0, 256, 72); x.fillStyle = '#c9c9c7'; x.beginPath(); x.roundRect(2, 2, 252, 68, 9); x.fill();
      x.fillStyle = '#1c1c1c'; fit(name, 22, 234); x.fillText(name, 128, 25); fit(no, 18, 216); x.fillText(no, 128, 52);
    }
    x.restore();
  });
  const im = x.getImageData(0, 0, W, H).data, r8 = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) r8[i] = im[4 * i];   // grey only: one channel
  const tex = new THREE.DataTexture(r8, W, H, THREE.RedFormat); tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = GFXOPT.aniso; tex.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  propHook(mat); const ob = mat.onBeforeCompile;
  mat.onBeforeCompile = sh => { ob(sh);
    sh.uniforms.uCell = { value: new THREE.Vector2(CW / W, CH / H) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell; uniform vec2 uCell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2(uv.x, 1.0 - uv.y) * uCell + aCell;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'float zcLab = texture2D(map, vMapUv).r; diffuseColor.rgb *= vec3(pow(zcLab, 2.2));');
  };
  mat.customProgramCacheKey = () => 'zc-doorlab-1';
  const geo = new THREE.PlaneGeometry(1, 1), cell = new Float32Array(qs.length * 2), pl = new THREE.InstancedBufferAttribute(new Float32Array(qs.length * 2), 2), ca = new THREE.InstancedBufferAttribute(new Float32Array(qs.length * 2), 2);
  qs.forEach((q, i) => { cell[2 * i] = (i % COLS) * CW / W; cell[2 * i + 1] = Math.floor(i / COLS) * CH / H;
    const [x0, y0, x1, y1, zf] = q.l.jg.plate; q.lm = new THREE.Matrix4().makeTranslation(-(x0 + x1) / 2, (y0 + y1) / 2, -(zf + 0.0345) - 0.0006).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeScale(x1 - x0, y1 - y0, 1)); });
  geo.setAttribute('aPL', pl); geo.setAttribute('aCell', ca);
  const mesh = new THREE.InstancedMesh(geo, mat, qs.length); mesh.frustumCulled = false; mesh.count = 0; mesh.matrixAutoUpdate = false; scene.add(mesh);
  return { mesh, qs, cell, pl, ca, m: new THREE.Matrix4() };
}
const _jv = new THREE.Vector3(); window.__zcJD = JD; JD.close = d => { d.cur = d.tgt = 0; for (const l of d.leaves) poseLeaf(d, l); };
function jdUp(a, k) { if (!k) return; a.clearUpdateRanges(); a.addUpdateRange(0, k); a.needsUpdate = true; }   // only the packed part goes up (as doorPack); nothing drawn, nothing sent
function jailTick(dt, cam) {
  if (!JD.meshes.length) return;
  let ch = JD.dirty; JD.dirty = false;
  for (const q of JD.list) { const s = q.d.vis ? (_jv.setFromMatrixPosition(q.l.jm).distanceTo(cam) > 7 ? 2 : 1) : 0, lab = s && _jv.distanceToSquared(cam) < 144 ? 1 : 0; if (s !== q.s || lab !== q.lab) { q.s = s; q.lab = lab; ch = true; } }   // 0 hidden, 1 near, 2 far
  if (!ch) return;
  for (const G of JD.groups) for (const im of G.meshes) {
    let n = 0; const pl = im.userData.pl;
    for (const q of G.list) {
      if (!q.s || (im.userData.both ? false : q.s !== (im.userData.far ? 2 : 1))) continue;
      im.setMatrixAt(n, q.l.jm); pl.setXY(n, leafL[2 * q.l.i], leafL[2 * q.l.i + 1]); n++;
    }
    im.count = n; im.visible = n > 0; jdUp(im.instanceMatrix, n * 16); jdUp(pl, n * 2);
  }
  const L = JD.lab; if (L) { let n = 0;
    for (let i = 0; i < L.qs.length; i++) { const q = L.qs[i]; if (!q.lab) continue;
      L.m.multiplyMatrices(q.l.jm, q.lm); L.mesh.setMatrixAt(n, L.m); L.pl.setXY(n, leafL[2 * q.l.i], leafL[2 * q.l.i + 1]); L.ca.setXY(n, L.cell[2 * i], L.cell[2 * i + 1]); n++; }
    L.mesh.count = n; L.mesh.visible = n > 0; jdUp(L.mesh.instanceMatrix, n * 16); jdUp(L.pl, n * 2); jdUp(L.ca, n * 2); }
}
for (const lv of levels) lv.cells.forEach((c, i) => { cellAcc[lv.base + i] = c; cellName[lv.base + i] = c.n; });

// ---------------------------------------------------------------- room numbers (for bug reports): every cell (room, corridor
// segment, stair hall) has a fixed number = its global cell index + 1 (ROOMS.md lists them). A tag floats at 2.05 m in
// the middle of each cell, drawn while the cell is drawn; L (desktop) or the left controller's Y button shows / hides them.
const ROOMNO = { on: !!opt.labels, tags: [] };
if (!opt.noNpc) { const CW = 128, CH = 64, COLS = 16, cv = document.createElement('canvas');   // CQC (noNpc) never shows them
  cv.width = CW * COLS; cv.height = CH * Math.ceil(N / COLS);
  const g2 = cv.getContext('2d'); g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.font = 'bold 44px sans-serif';
  for (let g = 0; g < N; g++) { const x = (g % COLS) * CW, y = Math.floor(g / COLS) * CH;
    g2.fillStyle = '#c8102e'; g2.beginPath(); g2.roundRect(x + 4, y + 4, CW - 8, CH - 8, 12); g2.fill(); g2.strokeStyle = '#fff'; g2.lineWidth = 3; g2.stroke();
    g2.fillStyle = '#fff'; g2.fillText('#' + (g + 1), x + CW / 2, y + CH / 2 + 2); }
  const atlas = new THREE.CanvasTexture(cv); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
  for (const lv of levels) lv.cells.forEach((c, i) => { const g = lv.base + i, bb = c.bb; if (!bb) return;
    const t = atlas.clone(); t.repeat.set(1 / COLS, CH / cv.height); t.offset.set((g % COLS) / COLS, 1 - (Math.floor(g / COLS) + 1) * CH / cv.height);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, toneMapped: false, fog: false })); sp.scale.set(0.5, 0.25, 1);
    sp.position.set((bb[0] + bb[2]) / 2, lv.y0 + 2.05, (bb[1] + bb[3]) / 2); sp.visible = false; sp.matrixAutoUpdate = false; sp.updateMatrix(); scene.add(sp); ROOMNO.tags[g] = sp; }); }

const CELLBOX = []; for (const lv of levels) lv.cells.forEach((c, i) => { if (c.bb) CELLBOX[lv.base + i] = { bb: c.bb, y0: lv.y0 }; });
// dying power (opt.roomLights !== false): every room's light dims and flickers on its own (zc-look ROOMK)
if (opt.roomLights !== false) try { const L = levels.filter(ON).filter(lv => lv.S && lv.cells); if (L.length) { const sl = levels[levelAtY(0)], sc = sl && sl.S ? sl.S.cellAt(12.2, 11.3) : -1; roomLightInit(L, Math.min(...L.map(lv => lv.y0)), DIM.ftf, 0.125, sc >= 0 ? [sl.base + sc] : []); } } catch (e) { console.warn('room lights', e); }

function roomTags() { for (let g = 0; g < N; g++) { const sp = ROOMNO.tags[g]; if (sp) sp.visible = ROOMNO.on && !!(cellMesh[g] && cellMesh[g].visible); } }
// surface decals (zc-decals.mjs, GRAPHICS_PLAN.md phase 6): cracks, scuffs, stains, grime; one multiply-blended draw per drawn cell. ?decals=off
const DECAL = { mat: null, n: 0 };
if (opt.decals !== false && !(typeof location !== 'undefined' && /[?&]decals=off\b/.test(location.search))) try { DECAL.mat = decalMaterial(decalAtlas()); } catch (e) { console.warn('decals', e); }
function geoOf(A, uv, vl, uvr) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(A.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(A.c, 3));
  if (uv) { g.setAttribute('aLM', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aLP', new THREE.Float32BufferAttribute(A.lp, 2));
    { const nv = A.lq.length, e = new Float32Array(nv * 4); for (let i = 0; i < nv; i++) { const q = A.lq[i] >= 0 && A.q[A.lq[i]]; if (q && q.e) e.set(q.e, 4 * i); } g.setAttribute('aE', new THREE.BufferAttribute(e, 4)); } if (uvr) g.setAttribute('aLMR', new THREE.BufferAttribute(uvr, 4)); g.setAttribute('aLay', new THREE.Float32BufferAttribute(A.m, 1)); if (vl) g.setAttribute('aVL', new THREE.BufferAttribute(vl, 3)); g.setAttribute('aSU', new THREE.Float32BufferAttribute(A.su, 2)); }
  g.computeBoundingSphere(); return g;
}
function buildCell(g) {
  const c = cellAcc[g]; if (cellMesh[g]) return;
  const lv = levels[cellLevel[g]], baked = !!lv.baked;
  const m = new THREE.Mesh(geoOf(c.A, baked && c.uv, baked && c.vl, baked && c.uvr), baked ? lv.mat : MAT); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false;
  scene.add(m); cellMesh[g] = m;
  if (baked && DECAL.mat) { const dg = decalGeo(c.A, g + 1); if (dg) { const d = new THREE.Mesh(dg, DECAL.mat); d.matrixAutoUpdate = false; d.renderOrder = 1; m.add(d); DECAL.n += dg.index.count / 6; } }   // rides the cell mesh
  if (c.W.p.length) { const w = new THREE.Mesh(geoOf(c.W, baked && c.wuv), baked ? lv.wmat : WATER); w.matrixAutoUpdate = false; w.visible = false; w.renderOrder = 2; scene.add(w); cellWater[g] = w; }
}
function dropCell(g) {
  for (const arr of [cellMesh, cellWater]) { const m = arr[g]; if (m) { scene.remove(m); m.geometry.dispose(); for (const ch of m.children) ch.geometry && ch.geometry.dispose(); arr[g] = null; } }
}
const STREAM = { cur: -1, pre: new Set(), now: new Set(), lastNeed: new Float64Array(N), queue: [], seen: [], builds: 0, drops: 0 };
function streamTick(now, budgetMs = 2) {
  const { pre } = STREAM;
  for (const g of pre) STREAM.lastNeed[g] = now;
  const t = performance.now();
  if (STREAM.seen.length) { for (const g of STREAM.seen) if (!cellMesh[g]) STREAM.queue.unshift(g); STREAM.seen.length = 0; }   // cells a portal shows but not built yet go first
  while (STREAM.queue.length && performance.now() - t < budgetMs) { const g = STREAM.queue.shift(); if ((pre.has(g) || opt.keepCells) && !cellMesh[g]) { buildCell(g); STREAM.builds++; } }
  if (opt.keepCells) return;   // CQC: every cell of the running floors stays built (no black rooms seen down a corridor, no rebuild churn)
  for (let g = 0; g < N; g++) if (cellMesh[g] && !pre.has(g) && now - STREAM.lastNeed[g] > 3) { dropCell(g); STREAM.drops++; }   // hysteresis: two doors away for 3 s
}
function setStreamCell(g) {
  if (g === STREAM.cur || g < 0) return;
  STREAM.cur = g; const S = loadSetsG(CX, g);
  if (opt.only) for (const set of [S.now, S.pre]) for (const k of [...set]) if (!ON(levels[cellLevel[k]])) set.delete(k);   // only the floors that run
  STREAM.now = S.now; STREAM.pre = S.pre;
  for (const k of S.now) if (!cellMesh[k]) buildCell(k);                                     // must exist now (normally prefetched already)
  STREAM.queue = [...S.pre].filter(k => !cellMesh[k]);
  if (opt.keepCells) for (let k = 0; k < N; k++) if (!cellMesh[k] && !S.pre.has(k) && ON(levels[cellLevel[k]])) STREAM.queue.push(k);   // then the rest, nearest set first
  if (!opt.allColliders) {   // CQC keeps every collider on (dropped guns, rounds and props anywhere in the complex)
    for (const r of allCols) { const on = r.cells.some(k => S.pre.has(k)); if (on !== r.on) { r.col.setEnabled(on); r.on = on; } }
    for (const d of DOORS) { const on = d.cells.some(k => S.pre.has(k)); for (const l of d.leaves) if (l.col && l.col.isEnabled() !== on) l.col.setEnabled(on); }
  }
}

// ---------------------------------------------------------------- portal culling (screen-rect narrowing through open portals)
const visMark = new Int32Array(N), rects = new Float32Array(N * 4); let frameNo = 0, freeze = false;
const HIDE = new Uint8Array(N);   // cells never drawn (CQC: the vault, where its safe room stands); the portals still lead through them
function hideCell(g) { if (g >= 0 && g < N) HIDE[g] = 1; }
const vp = new THREE.Matrix4(), _v4 = new THREE.Vector4();
const stack = [], cpP = [0, 0, 0];
function nearPortal(p) {                                    // the camera within 0.45 m of the portal's plane and inside its opening
  const q = p.q, a = q[0], b = q[1], d = q[3], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz); if (nl < 1e-6) return false; nx /= nl; ny /= nl; nz /= nl;
  const px = cpP[0] - a[0], py = cpP[1] - a[1], pz = cpP[2] - a[2];
  if (Math.abs(px * nx + py * ny + pz * nz) > 0.45) return false;
  const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz, su = (px * ux + py * uy + pz * uz) / uu, sv = (px * vx + py * vy + pz * vz) / vv;
  return su > -0.05 && su < 1.05 && sv > -0.05 && sv < 1.05;
}
function cull(cam, g0) {
  frameNo++;
  cpP[0] = cam.matrixWorld.elements[12]; cpP[1] = cam.matrixWorld.elements[13]; cpP[2] = cam.matrixWorld.elements[14];
  vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const e = vp.elements;
  let visible = 0;
  const mark = (g, x0, y0, x1, y1) => {
    const o = g * 4;
    if (visMark[g] === frameNo) {
      if (x0 >= rects[o] && y0 >= rects[o + 1] && x1 <= rects[o + 2] && y1 <= rects[o + 3]) return false;
      rects[o] = Math.min(rects[o], x0); rects[o + 1] = Math.min(rects[o + 1], y0); rects[o + 2] = Math.max(rects[o + 2], x1); rects[o + 3] = Math.max(rects[o + 3], y1);
      return true;
    }
    visMark[g] = frameNo; visible++; rects[o] = x0; rects[o + 1] = y0; rects[o + 2] = x1; rects[o + 3] = y1; return true;
  };
  stack.length = 0; mark(g0, -1, -1, 1, 1); stack.push(g0, -1, -1, 1, 1);
  let guard = 0;
  while (stack.length && guard++ < 4000) {
    const y1 = stack.pop(), x1 = stack.pop(), y0 = stack.pop(), x0 = stack.pop(), g = stack.pop();
    for (const pi of portalsOf[g]) {
      const p = portals[pi], o = p.a === g ? p.b : p.a;
      if (o < 0 || !portalOpen(p)) continue;
      if (!cellMesh[o]) { if (STREAM.seen.length < 16 && (!opt.only || ON(levels[cellLevel[o]]))) STREAM.seen.push(o); continue; }
      let ax = 1e9, ay = 1e9, bx = -1e9, by = -1e9, behind = 0;
      for (const q of p.q) {
        const w = e[3] * q[0] + e[7] * q[1] + e[11] * q[2] + e[15];
        if (w < 0.05) { behind++; continue; }
        const sx = (e[0] * q[0] + e[4] * q[1] + e[8] * q[2] + e[12]) / w, sy = (e[1] * q[0] + e[5] * q[1] + e[9] * q[2] + e[13]) / w;
        ax = Math.min(ax, sx); ay = Math.min(ay, sy); bx = Math.max(bx, sx); by = Math.max(by, sy);
      }
      if (behind === 4 && !nearPortal(p)) continue;                                          // standing in the doorway: the room ahead stays drawn
      if (behind) { ax = x0; ay = y0; bx = x1; by = y1; }                                   // portal crosses the camera plane: keep the parent rect
      const nx0 = Math.max(ax, x0), ny0 = Math.max(ay, y0), nx1 = Math.min(bx, x1), ny1 = Math.min(by, y1);
      if (nx0 >= nx1 || ny0 >= ny1) continue;
      if (mark(o, nx0, ny0, nx1, ny1)) stack.push(o, nx0, ny0, nx1, ny1);
    }
  }
  for (let g = 0; g < N; g++) { const v = visMark[g] === frameNo && !HIDE[g]; if (cellMesh[g]) cellMesh[g].visible = v; if (cellWater[g]) cellWater[g].visible = v; }
  pE00 = Math.abs(cam.projectionMatrix.elements[0]) * 1.2; pE11 = Math.abs(cam.projectionMatrix.elements[5]) * 1.2;
  propVis(); doorPack();
  return visible;
}
// A bounding sphere is seen this frame when its cell is drawn and it overlaps the screen rect the portals narrowed that cell
// to (props in a room seen through a doorway are drawn only if they show through the opening).
let pE00 = 1, pE11 = 1;
function sphVis(g, s) {
  if (g < 0 || visMark[g] !== frameNo || HIDE[g]) return false;
  const e = vp.elements, c = s.center, r = s.radius, w = e[3] * c.x + e[7] * c.y + e[11] * c.z + e[15];
  if (w < r + 0.1) return w > -r;                                                   // reaches the camera plane
  const sx = (e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12]) / w, sy = (e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13]) / w, kx = r * pE00 / w, ky = r * pE11 / w, o = g * 4;
  return sx + kx > rects[o] && sx - kx < rects[o + 2] && sy + ky > rects[o + 1] && sy - ky < rects[o + 3];
}

// doors: E / trigger toggles the nearest door in front; walking into a closed door pushes it open
function leafCentre(d, l) { const a = 0, ex = l.e[0], ez = l.e[1]; return [l.hinge[0] + ex * l.w / 2, l.hinge[1] + ez * l.w / 2]; }
function nearestDoor(pos, fwd, reach) {
  let best = null, bd = reach;
  for (const d of DOORS) {
    if (Math.abs(pos.y - (d.y0 + 1.2)) > 1.6) continue;
    for (const l of d.leaves) {
      const [cx, cz] = leafCentre(d, l), dx = cx - pos.x, dz = cz - pos.z, dist = Math.hypot(dx, dz);
      if (dist > bd) continue;
      if (fwd && (dx * fwd.x + dz * fwd.z) / (dist || 1) < 0.35) continue;
      best = d; bd = dist;
    }
  }
  return best;
}
function swingAway(d, pos) {                         // which way to open: away from whoever opens it (one-way doors keep their side)
  if (!d.both) { d.sign = 1; return; }
  const l = d.leaves[0], [cx, cz] = leafCentre(d, l);
  d.sign = ((pos.x - cx) * d.n[0] + (pos.z - cz) * d.n[1]) > 0 ? -1 : 1;
}
function useDoor(pos, fwd) {
  const d = nearestDoor(pos, fwd, 2.4); if (!d) return;
  if (d.lock) { say(d.lockMsg || (d.kind === 'blast' ? 'Blast door: sealed (tunnel comes in Phase 6)' : 'Locked')); return; }
  if (d.tgt < 0.5) { swingAway(d, pos); d.tgt = 1; } else d.tgt = 0;
}
function doorsTick(dt, pos, pos2) {   // pos2: the other player (multiplayer), so a fire door never shuts on him
  let moved = false;
  if (KIT && KIT.hatch) for (const d of DOORS) if (d.hatch) KIT.hatch(d.cur * d.maxA * d.sign);   // the vault hatch's leaf follows its door
  for (const d of DOORS) {
    if (d.kind === 'fire' && d.tgt === 1) {             // fire doors self-close once nobody is near
      const l0 = d.leaves[0], lc = l0.lc || (l0.lc = leafCentre(d, l0)), cx = lc[0], cz = lc[1];
      if (Math.hypot(pos.x - cx, pos.z - cz) > 3 && !(pos2 && Math.hypot(pos2.x - cx, pos2.z - cz) <= 3)) { d.idle += dt; if (d.idle > 6) d.tgt = 0; } else d.idle = 0;
    }
    if (d.cur === d.tgt) continue;
    const sp = d.kind === 'blast' ? 0.35 : 1.4;
    d.cur = d.tgt > d.cur ? Math.min(d.tgt, d.cur + sp * dt) : Math.max(d.tgt, d.cur - sp * dt);
    for (const l of d.leaves) poseLeaf(d, l); moved = true;
  }
  if (moved) DP.dirty = true;
}
function pushDoors(pos, wish) {                            // walking into a closed door opens it
  if (wish.lengthSq() < 1e-4) return;
  for (const d of DOORS) {
    if (d.lock || d.tgt > 0.5 || Math.abs(pos.y - d.y0) > 0.6) continue;
    for (const l of d.leaves) {
      const lc = l.lc || (l.lc = leafCentre(d, l)), cx = lc[0], cz = lc[1], dx = cx - pos.x, dz = cz - pos.z;   // 4.14: closed centre, made once
      if (Math.abs(dx) > 1 || Math.abs(dz) > 1) continue; const dist = Math.hypot(dx, dz);
      if (dist < 0.85 && (dx * wish.x + dz * wish.z) > 0) { swingAway(d, pos); d.tgt = 1; d.idle = 0; break; }
    }
  }
}

// ---------------------------------------------------------------- blackout (B): lamps stutter, then die; emergency units come on
const BLK = { target: false, t: 0, phase: 'steady' };
function blackout(on) { if (on === BLK.target) return; BLK.target = on; BLK.phase = 'flicker'; BLK.t = 0; say(on ? 'Power failing…' : 'Power restored'); }
function blackoutTick(dt) {
  roomLightTick(dt);
  if (BLK.phase !== 'flicker') return;
  BLK.t += dt;
  const f = BLK.t < 1.3 ? (Math.sin(BLK.t * 47) * Math.sin(BLK.t * 13.3 + 1) > (BLK.target ? 0.15 : 0.45) ? 1 : 0.12) : 1;
  LOOK.uFlick.value = f;
  if (BLK.t > 1.3) { const k = Math.min(1, (BLK.t - 1.3) / 0.35); LOOK.uBlack.value = BLK.target ? k : 1 - k; if (k >= 1) { BLK.phase = 'steady'; LOOK.uFlick.value = 1; } }
}

const cellOfP = (x, y, z) => { const L = levelAtY(y), lv = levels[L]; if (!lv || !lv.S) return -1; const i = lv.S.cellAt(x, z); return i >= 0 ? lv.base + i : -1; };

// Walking grid of one level (zombies): cs m cells over the level's bounding box; a cell is free when it lies in a room /
// corridor of that level (not a stairwell) and no collider that stands between 0.4 m and 1.7 m over the floor comes within
// r of its centre. Returns { x0, z0, cs, nx, nz, y, free: Uint8Array, cell: Int16Array (global cell index) }.
function navGrid(key, cs = 0.3, r = 0.3) {
  const L = levels.findIndex(lv => lv.key === key), lv = levels[L]; if (!lv) return null;
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const c of lv.cells) if (c.bb) { x0 = Math.min(x0, c.bb[0]); z0 = Math.min(z0, c.bb[1]); x1 = Math.max(x1, c.bb[2]); z1 = Math.max(z1, c.bb[3]); }
  const nx = Math.ceil((x1 - x0) / cs), nz = Math.ceil((z1 - z0) / cs), free = new Uint8Array(nx * nz), cell = new Int16Array(nx * nz).fill(-1), y = lv.y0;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const ci = lv.S.cellAt(x0 + (i + 0.5) * cs, z0 + (k + 0.5) * cs); if (ci < 0) continue;
    const c = lv.cells[ci]; if (/stair/i.test(c.t || '') || /stair/i.test(c.n || '')) continue;
    free[k * nx + i] = 1; cell[k * nx + i] = lv.base + ci;
  }
  for (const c of lv.colliders) {
    if (c.t === 'ramp' || (opt.noNpc && c.npc)) continue;
    const hx = (c.t === 'cyl' ? c.r : c.h[0]) + r, hz = (c.t === 'cyl' ? c.r : c.h[2]) + r, hy = c.t === 'cyl' ? c.hh : c.h[1];
    if (c.c[1] + hy < y + 0.4 || c.c[1] - hy > y + 1.7) continue;
    const i0 = Math.max(0, Math.floor((c.c[0] - hx - x0) / cs)), i1 = Math.min(nx - 1, Math.floor((c.c[0] + hx - x0) / cs));
    const k0 = Math.max(0, Math.floor((c.c[2] - hz - z0) / cs)), k1 = Math.min(nz - 1, Math.floor((c.c[2] + hz - z0) / cs));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      if (c.t === 'cyl') { const dx = x0 + (i + 0.5) * cs - c.c[0], dz = z0 + (k + 0.5) * cs - c.c[2]; if (dx * dx + dz * dz > hx * hx) continue; }
      free[k * nx + i] = 0;
    }
  }
  // doorways and open gaps (portals of this level): the gap in the wall belongs to no cell and the walls' padding closes it, so it is carved in after the colliders, 12 cm off each jamb (locked doors stay shut)
  for (const p of portals) {
    if (p.L !== L || !p.q || (p.door && p.door.lock) || p.kind === 'shaft' || p.kind === 'void') continue;   // vertical links are no doorways
    const a = p.q[0], b = p.q[1], wx = b[0] - a[0], wz = b[2] - a[2], W = Math.hypot(wx, wz); if (W < 0.2) continue;
    const ex = wx / W, ez = wz / W, nX = -ez, nZ = ex;
    for (let t = 0.12; t <= W - 0.12; t += cs * 0.5) for (let o = -0.5; o <= 0.5; o += cs * 0.5) {
      const x = a[0] + ex * t + nX * o, z = a[2] + ez * t + nZ * o, i = Math.floor((x - x0) / cs), k = Math.floor((z - z0) / cs);
      if (i < 0 || k < 0 || i >= nx || k >= nz || free[k * nx + i]) continue;
      free[k * nx + i] = 1; cell[k * nx + i] = p.a >= 0 ? p.a : p.b;
    }
  }
  for (const p of portals) if (p.kind === 'void' && p.L === L) {   // a hole in this floor (the 200 Level over the machine room): nobody stands on it (its rail keeps the padding)
    const qa = p.q[0], qc = p.q[2], i0 = Math.max(0, Math.floor((Math.min(qa[0], qc[0]) - r - x0) / cs)), i1 = Math.min(nx - 1, Math.floor((Math.max(qa[0], qc[0]) + r - x0) / cs));
    const k0 = Math.max(0, Math.floor((Math.min(qa[2], qc[2]) - r - z0) / cs)), k1 = Math.min(nz - 1, Math.floor((Math.max(qa[2], qc[2]) + r - z0) / cs));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) free[k * nx + i] = 0;
  }
  return { x0, z0, cs, nx, nz, y, free, cell };
}

return { DECAL, navGrid, CX, levels, N, portals, portalsOf, cellLevel, buildMs, BAKE, MAT, WATER, allCols, colByCell, DOORS, KIT, JD, leafL, poseLeaf,
  cellMesh, cellWater, cellAcc, cellName, ROOMNO, CELLBOX, STREAM, streamTick, setStreamCell, cull, sphVis, roomTags, geoOf, buildCell, dropCell,
  useDoor, nearestDoor, doorsTick, pushDoors, leafCentre, jailTick, propVis, doorPack, hideCell, seen: g => g >= 0 && visMark[g] === frameNo, BLK, blackout, blackoutTick, cellOfP, ROOMK, start: [12.2, 0, 11.3, Math.PI] };
}
