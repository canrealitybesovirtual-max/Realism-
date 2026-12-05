// Stage dressing: start area (start gantry, time-control and stage-start boards, start clock, tents,
// cones, tape, spectators, start marshal), flying finish and stop boards, chevron / caution boards at
// sharp corners and hairpins (from the pacenote grades), marker posts both sides every ~50 m, hay bales at
// hairpin apexes and jump landings, tape lines and spectator groups at the outside of corners and at
// flat clear spots, parked cars.
//
// Placement is a pure function of (seed, DRESS stream, index): planStage(world, road) returns the same
// list for everyone (the pacenotes and the road are deterministic too). Nothing here touches src/gen:
// the chunk terrain / vegetation output is unchanged.
//
// Drawing: one InstancedMesh per kind, part and LOD (props from assets/props/<name>_{0,1}.glb, posts,
// boards and tape built in code). Items live in 256 m buckets; every few frames the buckets near the
// camera are walked and each kind's instances are rewritten (distance cull per kind, LOD0 / LOD1 by
// distance), so the draw count is the number of kinds in view, not the number of props.
// Physics: breakable items (PROP table in src/car/vehicle.js) near the car are handed to veh.props;
// a broken one flies off ballistically, tumbles and lies where it lands (Stage.reset puts them back).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rngAt, hash } from '../gen/rng.js';
import { height, deckY } from '../gen/terrain.js';
import { DS } from '../gen/road.js';
import { CHUNK } from '../gen/chunk.js';
import { PROP } from '../car/vehicle.js';
import { buildNotes } from '../pacenotes.js';
import { Crowd } from './people.js';
import { LOOK } from '../render/look.js';

const DRESS = 41;   // own rng stream (src/gen/rng.js STREAM ids stop at 10): adding dressing moves nothing else
const BASE = new URL('../../assets/', import.meta.url).href;
const BUCKET = 256;
const loader = new GLTFLoader();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

// ================================================================================== placement ======
// lateral unit at sample n: (-sin h, cos h) = road +d, the DRIVER'S RIGHT (road.js calls it left); a point at (s, d)
function frame(road, s) {
  const n = Math.max(0, Math.min(road.N - 2, Math.floor(s / DS))), t = Math.min(1, Math.max(0, s / DS - n)), h = road.heading[n];
  return { n, t, x: road.x[n] + (road.x[n + 1] - road.x[n]) * t, z: road.z[n] + (road.z[n + 1] - road.z[n]) * t, h, lx: -Math.sin(h), lz: Math.cos(h), hw: road.width[n] * 0.5 };
}
// yaw that turns a +Z-facing object to face travel direction h (+Z along travel), or against it
const yawAlong = h => Math.atan2(Math.cos(h), Math.sin(h));
const yawAgainst = h => Math.atan2(-Math.cos(h), -Math.sin(h));
const yawTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);

export function planStage(world, road) {
  const seed = world.seed, L = road.L, items = [], people = [], spots = [], sets = [];
  const R = (a, b = 0) => rngAt(seed, DRESS, a, b);
  const gy = (x, z) => height(world, road, x, z);
  const q = { i: 0, t: 0 };
  const put = (k, x, z, yaw, o = {}) => { const it = { k, x, z, y: o.y ?? gy(x, z), yaw, ...o }; items.push(it); return it; };
  const at = (s, d) => { const f = frame(road, s); return { ...f, px: f.x + f.lx * d, pz: f.z + f.lz * d }; };
  const deck = (s, d) => { const f = frame(road, s); q.i = f.n; q.t = f.t; return deckY(road, q, d); };
  const finish = L - 60, start = 24;
  const scheme = ['bw', 'yb', 'rw'][hash(seed, DRESS, 7) % 3];
  const notes = buildNotes(road);
  const busy = [];   // [s0, s1] ranges already dressed (spots keep away from each other and from the ends)
  const free = (s0, s1) => !busy.some(b => s1 > b[0] && s0 < b[1]);

  // ---- start area -----------------------------------------------------------------------------------
  {
    const f = at(start, 0);
    sets.push({ type: 'gantry', s: start, label: 'STAGE START', sub: 'SS 1', x: f.x, z: f.z, h: f.h, hw: f.hw, y: deck(start, 0) });
    const sideR = s => at(s, frame(road, s).hw + 0.7);   // road +d is the driver's right (boards on the right)
    for (const [s, sign] of [[3, 'fia_tc_yellow'], [9, 'fia_tc_red'], [15, 'fia_stage_start_yellow'], [start, 'fia_stage_start_red']]) {
      const p = sideR(s); put('fia_' + sign, p.px, p.pz, yawAgainst(p.h));
    }
    const clk = at(start - 1.5, -(frame(road, start).hw + 1.1)); sets.push({ type: 'clock', x: clk.px, z: clk.pz, y: gy(clk.px, clk.pz), yaw: yawTo(clk.px, clk.pz, f.x, f.z) });
    // marshal at the driver's window (left-hand drive: driver on the left), officials by the tent
    const mw = at(start - 2.2, -(frame(road, start).hw - 0.35)); people.push({ type: 'marshal_vest', role: 'marshal', x: mw.px, z: mw.pz, y: deck(start - 2.2, -(frame(road, start).hw - 0.35)), yaw: yawTo(mw.px, mw.pz, f.x, f.z) + 0.4, spot: 0 });
    const tent = at(9, frame(road, 9).hw + 5.6); put('tent_canopy', tent.px, tent.pz, yawAlong(tent.h));
    const rr = R(1, 0);
    const clutter = [['portable_generator', 3.5, 8.6], ['plastic_jerrycan', 4.2, 8.2], ['metal_jerrycan_green', 4.5, 8.0], ['korean_fire_extinguisher_01', 6, 3.6], ['wooden_crate_01', 12, 7.8], ['plastic_crate_01', 13, 7.6], ['metal_trash_can', 15, 3.4], ['covered_car', -4, 12.5]];
    for (const [s, d] of [[11, 4.3], [6, 4.6], [13.5, 5.4]]) { const p = at(s, frame(road, s).hw + d); people.push({ type: rr.next() < 0.6 ? 'marshal_vest' : 'police_officer', role: 'marshal', x: p.px, z: p.pz, y: gy(p.px, p.pz), yaw: yawTo(p.px, p.pz, f.x, f.z) + rr.range(-0.6, 0.6), spot: 0 }); }
    for (const [k, s, d] of clutter) { const p = at(Math.max(0, s), frame(road, Math.max(0, s)).hw + d); put(k, p.px, p.pz, yawAlong(p.h) + rr.range(-0.5, 0.5) + (k === 'covered_car' ? 0 : 0)); }
    // cones along both shoulders of the start box, a bollard pair at the line
    for (let s = 0; s <= 40; s += 4) for (const sd of [1, -1]) { const p = at(s, sd * (frame(road, s).hw + 0.35)); put(s > 30 ? 'traffic_cone_small' : 'traffic_cone', p.px, p.pz, rr.range(0, 6.28), { phys: 'cone' }); }
    for (const sd of [1, -1]) { const p = at(start + 0.6, sd * (frame(road, start).hw + 0.25)); put('traffic_bollard', p.px, p.pz, 0, { phys: 'bollard' }); }
    tapeRun(32, 135, 1, 3.2, true, 0.4); tapeRun(32, 135, -1, 3.2, true, 0.45);
    busy.push([0, 200]);
  }
  // ---- finish ----------------------------------------------------------------------------------------
  {
    const f = at(finish, 0);
    sets.push({ type: 'gantry', s: finish, label: 'FLYING FINISH', sub: 'SS 1', x: f.x, z: f.z, h: f.h, hw: f.hw, y: deck(finish, 0), light: true });
    for (const [s, sign] of [[finish - 100, 'fia_flying_finish_yellow'], [finish, 'fia_flying_finish_red'], [finish + 28, 'fia_stop_yellow'], [L - 8, 'fia_stop_red']]) { const p = at(s, frame(road, s).hw + 0.7); put('fia_' + sign, p.px, p.pz, yawAgainst(p.h)); }
    const rr = R(2, 0);
    for (const [s, d] of [[finish + 2, 4], [L - 10, 2.2], [L - 6, 3.5]]) { const p = at(s, -(frame(road, s).hw + d)); people.push({ type: rr.next() < 0.7 ? 'marshal_vest' : 'police_officer', role: 'marshal', x: p.px, z: p.pz, y: gy(p.px, p.pz), yaw: yawTo(p.px, p.pz, f.x, f.z), spot: -1 }); }
    const tent = at(L - 14, -(frame(road, L - 14).hw + 5.4)); put('tent_canopy', tent.px, tent.pz, yawAlong(tent.h));
    for (let s = L - 20; s < L; s += 3) { const p = at(s, 0.9 * (s - (L - 20)) / 20 - 0.0); put('traffic_cone', p.px, p.pz, 0, { phys: 'cone', y: deck(s, 0.9 * (s - (L - 20)) / 20) }); }
    tapeRun(finish - 70, finish - 8, 1, 3.4, true, 0.55); tapeRun(finish - 70, finish - 8, -1, 3.4, true, 0.4);
    busy.push([finish - 260, L]);
  }
  // ---- along the stage: corners ----------------------------------------------------------------------
  let ci = 0;
  for (const n of notes) {
    if (n.kind !== 'corner' || n.s < 150 || n.e > finish - 120) { ci++; continue; }
    const r = R(10, ci++), out = n.dir > 0 ? -1 : 1, inside = -out;   // dir > 0: turns toward +d (outside on -d)
    const severe = n.grade === 'hairpin' || n.grade === '1' || n.grade === '2';
    if (severe || (n.grade === '3' && r.next() < 0.35)) {
      // chevron boards on the outside around the apex, each facing the car on the way in
      const count = n.grade === 'hairpin' ? 4 : n.grade === '3' ? 2 : 3, span = Math.min(n.e - n.s, n.grade === 'hairpin' ? 30 : 22);
      for (let j = 0; j < count; j++) {
        const s = n.apex - span / 2 + span * (count === 1 ? 0.5 : j / (count - 1)), p = at(s, out * (frame(road, s).hw + 1.5 + (n.grade === 'hairpin' ? 0.8 : 0)));
        const look = at(Math.max(0, s - 28), 0);
        put(`chevron_${scheme}_${n.side}`, p.px, p.pz, yawTo(p.px, p.pz, look.x, look.z), { phys: 'arrow' });
      }
      // caution board before it (!, !!, !!!)
      const cs = n.s - (55 + r.next() * 35), cBoard = n.grade === 'hairpin' ? 'caution_3' : n.grade === '1' ? 'caution_2' : 'caution_1';
      if (cs > 160) { const p = at(cs, frame(road, cs).hw + 1.0); put(cBoard, p.px, p.pz, yawAgainst(p.h), { phys: 'arrow' }); }
    }
    // hay bales on the inside apex of hairpins (stops the cut)
    if (n.grade === 'hairpin' || (n.grade === '1' && r.next() < 0.5)) {
      for (let j = -1; j <= 1; j++) {
        const s = n.apex + j * 1.05, p = at(s, inside * (frame(road, s).hw + 0.55));
        const y0 = gy(p.px, p.pz);
        put('hay_bale', p.px, p.pz, yawAlong(p.h), { phys: 'bale', y: y0 });
        if (j !== 1) put('hay_bale', p.px, p.pz, yawAlong(p.h), { y: y0 + 0.39, phys: 'bale', top: true });
      }
    }
    // spectators: outside of slower corners, on flat ground, keeping away from other spots
    const want = n.grade === 'hairpin' ? 0.75 : n.grade === '1' || n.grade === '2' ? 0.4 : n.grade === '3' ? 0.18 : 0;
    if (want && r.next() < want && free(n.apex - 300, n.apex + 300)) { if (spot(n.apex, out, r, n.grade === 'hairpin' ? 1.4 : 1)) busy.push([n.apex - 300, n.apex + 300]); }
  }
  // ---- crests / jumps: hay bales at the landing --------------------------------------------------------
  let ji = 0;
  for (const n of notes) {
    if (n.kind !== 'jump' && !(n.kind === 'crest' && n.big)) continue;
    if (n.s < 160 || n.s > finish - 140) continue;
    const r = R(20, ji++);
    for (const sd of [1, -1]) for (let j = 0; j < 3; j++) {
      const s = n.s + 32 + j * 1.0 + r.next() * 0.2, p = at(s, sd * (frame(road, s).hw + 1.2 + r.next() * 0.4));
      put('hay_bale', p.px, p.pz, yawAlong(p.h) + r.range(-0.08, 0.08), { phys: 'bale' });
    }
    if (n.kind === 'jump' && r.next() < 0.7 && free(n.s - 200, n.s + 200)) { if (spot(n.s + 20, r.sign(), r, 1.2)) busy.push([n.s - 200, n.s + 200]); }
  }
  // ---- clear flat spots (junction-like): a few spectator groups with parked cars --------------------
  for (let s = 400, k = 0; s < finish - 300; s += 230, k++) {
    const r = R(30, k);
    if (r.next() > 0.22 || !free(s - 280, s + 280)) continue;
    if (Math.abs(road.curv[Math.floor(s / DS)]) > 1 / 120) continue;
    const sd = r.sign();
    if (spot(s, sd, r, 0.8, true)) busy.push([s - 280, s + 280]);
  }
  // ---- marker posts both sides every ~50 m --------------------------------------------------------------
  for (let s = 150, k = 0; s < finish - 20; s += 50, k++) {
    const r = R(40, k);
    for (const sd of [1, -1]) {
      if (r.next() < 0.08) continue;
      const ss = s + r.range(-4, 4), f = frame(road, ss); if (Math.abs(road.curv[f.n]) > 1 / 25) continue;
      const p = at(ss, sd * (f.hw + 0.75 + r.next() * 0.25));
      put(sd > 0 ? 'post_r' : 'post_l', p.px, p.pz, yawAlong(f.h) + r.range(-0.06, 0.06), { phys: 'post', tilt: r.range(-0.05, 0.05) });
    }
  }
  return { items, people, spots, sets, notes, start, finish };

  // a tape line from s0 to s1 on `side`, posts every 4 m at hw + d; crowd behind it (density 0..1)
  function tapeRun(s0, s1, side, d, crowd, dens, spotId = 0) {
    let prev = null; const r = R(50 + (s0 | 0), side > 0 ? 1 : 2);
    for (let s = s0; s <= s1 + 0.01; s += 4) {
      const f = frame(road, s), p = at(s, side * (f.hw + d)), y = gy(p.px, p.pz);
      const post = put('tape_post', p.px, p.pz, r.range(0, 6.28), { y, phys: 'tape' });
      if (prev) put('tape', prev.x, prev.z, 0, { y: prev.y + 0.92, to: [post.x, post.y + 0.92, post.z], a: prev, b: post });
      prev = post;
      if (crowd) {
        const n = r.next() < dens ? 1 + (r.next() < dens * 0.8 ? 1 : 0) + (r.next() < dens * 0.3 ? 1 : 0) : 0;
        for (let j = 0; j < n; j++) {
          const dd = side * (f.hw + d + 0.7 + r.next() * 2.4), ps = at(s + r.range(-1.7, 1.7), dd), look = at(s + r.range(-12, 12), 0);
          const ty = r.next(); people.push({ type: ty < 0.42 ? 'spectator_man' : ty < 0.8 ? 'spectator_woman' : 'spectator_elderly_man', role: 'spectator', x: ps.px, z: ps.pz, y: gy(ps.px, ps.pz), yaw: yawTo(ps.px, ps.pz, look.x, look.z) + r.range(-0.3, 0.3), spot: spotId });
        }
      }
    }
  }
  // spectator spot at s on side: needs fairly flat ground at the road's level 3-14 m out
  function spot(s, side, r, size, cars) {
    const f = frame(road, s), y0 = deck(s, side * f.hw);
    for (const ds of [-14, 0, 14]) for (const dd of [4, 8, 13]) { const p = at(s + ds, side * (frame(road, s + ds).hw + dd)), y = gy(p.px, p.pz); if (Math.abs(y - y0) > 1.6 + dd * 0.08) return false; }
    const id = spots.length + 1, len = 16 + 18 * size * r.next() + 8;
    const c = at(s, side * (f.hw + 6)); spots.push({ id, s, side, x: c.px, z: c.pz, y: gy(c.px, c.pz), size });
    tapeRun(s - len / 2, s + len / 2, side, 3.0 + r.next() * 0.6, true, Math.min(0.95, 0.45 * size + 0.25), id);
    if (r.next() < 0.6) { const m = at(s - len / 2 - 2, side * (f.hw + 2.6)); people.push({ type: 'marshal_vest', role: 'marshal', x: m.px, z: m.pz, y: gy(m.px, m.pz), yaw: yawTo(m.px, m.pz, f.x, f.z), spot: id }); }
    if (cars || r.next() < 0.5) for (let j = 0, nc = 1 + (r.next() < 0.5 ? 1 : 0); j < nc; j++) {
      const ss = s + r.range(-len / 2, len / 2), p = at(ss, side * (frame(road, ss).hw + 11 + r.next() * 4)), y = gy(p.px, p.pz);
      if (Math.abs(y - y0) < 2.5) put('covered_car', p.px, p.pz, yawAlong(f.h) + r.range(-0.4, 0.4), { y });
    }
    return true;
  }
}

// ==================================================================================== geometry ======
const texL = new THREE.TextureLoader();
const texCache = new Map();
function ptex(path, srgb) {
  if (texCache.has(path)) return texCache.get(path);
  const t = texL.load(BASE + path); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  texCache.set(path, t); return t;
}
function toFloat(g) {
  for (const [k, a] of Object.entries(g.attributes)) {
    if (a.array instanceof Float32Array && !a.normalized) continue;
    const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  return g;
}
// GLB prop -> [{ geo, mat }] merged per material, origin at the base centre
const propCache = new Map();
function loadProp(name, lod) {
  const key = name + lod;
  if (!propCache.has(key)) propCache.set(key, loader.loadAsync(`${BASE}props/${name}_${lod}.glb`).then(g => {
    g.scene.updateMatrixWorld(true); const by = new Map(); const box = new THREE.Box3();
    g.scene.traverse(o => { if (!o.isMesh) return; const geo = toFloat(o.geometry.clone()).applyMatrix4(o.matrixWorld); geo.computeBoundingBox(); box.union(geo.boundingBox); let l = by.get(o.material); if (!l) by.set(o.material, l = []); l.push(geo); });
    const parts = [];
    for (const [mat, geos] of by) {
      const keys = Object.keys(geos[0].attributes).filter(k => geos.every(gg => gg.attributes[k]));
      for (const gg of geos) for (const k of Object.keys(gg.attributes)) if (!keys.includes(k)) gg.deleteAttribute(k);
      const geo = geos.length > 1 ? mergeGeometries(geos.map(gg => gg.index ? gg : gg), false) : geos[0];
      geo.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2); geo.computeBoundingSphere();
      if (mat.transmission) { mat.transmission = 0; mat.transparent = true; mat.opacity = 0.35; }
      if (mat.map) mat.map.anisotropy = 4;
      parts.push({ geo, mat });
    }
    return parts;
  }));
  return propCache.get(key);
}
// marker post (European delineator): white plastic post, black band, reflector (right: red, left: two white)
function postGeo(side) {
  const parts = [], col = (g, c) => { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const body = new THREE.BoxGeometry(0.12, 1.08, 0.1, 1, 4, 1); body.translate(0, 0.49, 0); parts.push(col(body, [0.86, 0.86, 0.84]));
  const band = new THREE.BoxGeometry(0.124, 0.22, 0.104); band.translate(0, 0.83, 0); parts.push(col(band, [0.03, 0.03, 0.03]));
  if (side > 0) for (const y of [0.78, 0.88]) { const r = new THREE.BoxGeometry(0.035, 0.035, 0.11); r.translate(0, y, 0); parts.push(col(r, [1.6, 1.6, 1.55])); }
  else { const r = new THREE.BoxGeometry(0.04, 0.16, 0.108); r.translate(0, 0.83, 0); parts.push(col(r, [1.3, 0.12, 0.05])); }
  const g = mergeGeometries(parts.map(p => p.toNonIndexed())); g.computeVertexNormals(); return g;
}
// board on legs: front face (sign texture), back (galvanised plate), legs (tubes)
function boardKind(sign, w, h, v0, v1, legs, legH, round) {
  const front = new THREE.PlaneGeometry(w, h); const uv = front.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + (v1 - v0) * uv.getY(i));
  front.translate(0, legH + h / 2, 0.012);
  const back = front.clone(); back.rotateY(Math.PI); back.translate(0, 0, 0.0);
  const edge = new THREE.BoxGeometry(w, h, 0.02); edge.translate(0, legH + h / 2, 0); if (round) edge.scale(0.001, 0.001, 0.001);
  const tubes = [];
  const xs = legs === 2 ? [-w * 0.32, w * 0.32] : [0];
  for (const x of xs) { const c = new THREE.CylinderGeometry(0.03, 0.03, legH + h * 0.85, 8); c.translate(x, (legH + h * 0.85) / 2, -0.04); tubes.push(c); }
  const tg = mergeGeometries(tubes);
  const tex = ptex(`signs/${sign}.webp`, true);
  const fm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.0, alphaTest: 0.5, side: THREE.FrontSide });
  const bm = new THREE.MeshStandardMaterial({ color: 0x8c8f92, roughness: 0.55, metalness: 0.7, alphaMap: round ? tex : null, alphaTest: round ? 0.5 : 0, normalMap: ptex('tex/props/sign_warning_plate_nor.webp'), normalScale: new THREE.Vector2(0.5, 0.5) });
  if (round) { bm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', 'diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).a;'); }; bm.customProgramCacheKey = () => 'roundback'; }
  const em = new THREE.MeshStandardMaterial({ color: 0x9a9da0, roughness: 0.45, metalness: 0.8 });
  const parts = [{ geo: front, mat: fm }, { geo: back, mat: bm }, { geo: tg, mat: em }];
  if (!round) parts.push({ geo: edge, mat: em });
  for (const p of parts) p.geo.computeBoundingSphere();
  return parts;
}
// tape segment: unit length along +x, sagging, 5 cm wide, double sided
function tapeGeo() {
  const N = 12, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) { const t = i / N, sag = -0.09 * 4 * t * (1 - t); for (const yy of [-0.025, 0.025]) { pos.push(t, sag + yy, 0); uv.push(t * 8, yy > 0 ? 1 : 0); } }
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
function tapePostGeo() { const g = new THREE.CylinderGeometry(0.018, 0.022, 1.05, 6); g.translate(0, 0.5, 0); return g; }

// ============================================================================== gantry / clock ======
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData = { c, x }; return t; }
// aluminium box truss (0.29 m), from a to b (Vector3), as merged thin tubes
function truss(a, b, w = 0.29) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length(); dir.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), parts = [];
  const tube = (p0, p1, r) => { const d = new THREE.Vector3().subVectors(p1, p0), l = d.length(); const c = new THREE.CylinderGeometry(r, r, l, 6, 1, true); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2); parts.push(c); };
  const h = w / 2, cs = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (const [x, z] of cs) tube(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, len, z), 0.024);
  const step = w; for (let y = 0; y + step <= len + 1e-3; y += step) for (let k = 0; k < 4; k++) { const [x0, z0] = cs[k], [x1, z1] = cs[(k + 1) % 4]; tube(new THREE.Vector3(x0, y, z0), new THREE.Vector3(x1, y + step, z1), 0.01); }
  const g = mergeGeometries(parts); g.applyQuaternion(q); g.translate(a.x, a.y, a.z); return g;
}
function buildGantry(S, mats) {
  const g = new THREE.Group(); g.name = 'gantry';
  const span = S.hw * 2 + 2.2, H = 4.6, hy = S.y;
  const parts = [truss(new THREE.Vector3(-span / 2, 0, 0), new THREE.Vector3(-span / 2, H, 0)), truss(new THREE.Vector3(span / 2, 0, 0), new THREE.Vector3(span / 2, H, 0)), truss(new THREE.Vector3(-span / 2 - 0.15, H, 0), new THREE.Vector3(span / 2 + 0.15, H, 0))];
  const tm = new THREE.Mesh(mergeGeometries(parts), mats.alu); tm.castShadow = true; tm.receiveShadow = true; g.add(tm);
  for (const x of [-span / 2, span / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.7), mats.alu); b.position.set(x, 0.025, 0); g.add(b); const bl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.5), mats.ballast); bl.position.set(x, 0.17, -0.55); bl.castShadow = true; g.add(bl); }
  // banner on both faces under the top truss
  const bw = span - 0.6, bh = 0.9;
  const tex = canvasTex(1024, 128 * 1024 / 1024 * (bh / bw) * 8 | 0, (x, w, h) => {
    x.fillStyle = S.light ? '#f3f3f0' : '#c8161d'; x.fillRect(0, 0, w, h);
    x.fillStyle = S.light ? '#c8161d' : '#ffd400'; x.fillRect(0, 0, w, h * 0.09); x.fillRect(0, h * 0.91, w, h * 0.09);
    x.fillStyle = S.light ? '#111' : '#fff'; x.font = `bold ${h * 0.5 | 0}px Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(S.label, w / 2, h * 0.53);
    x.font = `bold ${h * 0.24 | 0}px Arial, sans-serif`; x.textAlign = 'left'; x.fillText(S.sub, w * 0.025, h * 0.5); x.textAlign = 'right'; x.fillText(S.sub, w * 0.975, h * 0.5);
  });
  const bm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh, 8, 2), bm); banner.position.set(0, H - bh / 2 - 0.2, 0); banner.castShadow = true; g.add(banner);
  const ty = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, bw, 4), mats.dark); ty.rotation.z = Math.PI / 2; ty.position.set(0, H - 0.18, 0); g.add(ty);
  g.position.set(S.x, hy - 0.05, S.z);
  g.rotation.y = yawAgainst(S.h);   // truss along local x = across the road (left of travel), banner faces the car coming in
  return g;
}
function buildClock(C, mats) {
  const g = new THREE.Group(); g.name = 'start-clock';
  const tex = canvasTex(256, 192, () => {});
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.465), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.54, 0.14), mats.dark); box.position.y = 1.55; box.castShadow = true; g.add(box);
  face.position.set(0, 1.55, 0.071); g.add(face);
  for (const a of [0, 2.1, 4.2]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.42, 6), mats.alu); l.position.set(Math.sin(a) * 0.22, 0.65, Math.cos(a) * 0.22 - 0.04); l.rotation.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3); l.castShadow = true; g.add(l); }
  g.position.set(C.x, C.y, C.z); g.rotation.y = C.yaw;
  let last = '';
  g.userData.draw = (phase, cd, t) => {
    const key = phase + (phase === 'count' ? Math.ceil(cd) : phase === 'run' ? Math.floor(t) : '');
    if (key === last) return; last = key;
    const { x, c } = tex.userData; x.fillStyle = '#050607'; x.fillRect(0, 0, c.width, c.height);
    const lights = phase === 'run' ? 5 : phase === 'count' ? Math.max(0, 5 - Math.ceil(cd)) : 0, green = phase === 'run';
    for (let i = 0; i < 5; i++) { x.fillStyle = green ? '#2bff3c' : i < lights ? '#ff2418' : '#2a1010'; x.beginPath(); x.arc(28 + i * 50, 38, 18, 0, 7); x.fill(); }
    x.fillStyle = '#ffb21a'; x.font = 'bold 64px ui-monospace, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const s = phase === 'count' ? `00:0${Math.max(0, Math.ceil(cd))}` : phase === 'run' ? `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '00:00';
    x.fillText(s, 128, 128); tex.needsUpdate = true;
  };
  g.userData.draw('loading', 0, 0);
  return g;
}

// ===================================================================================== runtime ======
const KINDS = {   // draw distance (m, PC), LOD0 distance, physics, source
  post_l: { d: 230, src: 'code' }, post_r: { d: 230, src: 'code' },
  tape: { d: 150, src: 'code', shadow: false }, tape_post: { d: 150, src: 'code' },
  hay_bale: { d: 260, lod: 40 }, traffic_cone: { d: 160, lod: 25 }, traffic_cone_small: { d: 140, lod: 25 }, traffic_bollard: { d: 160, lod: 25 },
  tent_canopy: { d: 420, lod: 60 }, covered_car: { d: 420, lod: 45 },
  portable_generator: { d: 110, lod: 25 }, plastic_jerrycan: { d: 80, lod: 20 }, metal_jerrycan_green: { d: 80, lod: 20 }, korean_fire_extinguisher_01: { d: 70, lod: 20 },
  wooden_crate_01: { d: 110, lod: 25 }, plastic_crate_01: { d: 90, lod: 20 }, metal_trash_can: { d: 100, lod: 25 },
};
const SIGN = { d: 380 };
const TREE_R = { tent_canopy: 3.2, covered_car: 2.2, portable_generator: 0.5 };   // checked against trunks once their chunk is live
const PHYS = { post: PROP.post, arrow: PROP.arrow, tape: PROP.tape, bale: { t: 4, m: 30, brk: 260, r: 0.42, h: 0.4, soft: 1 }, cone: { t: 2, m: 3, brk: 15, r: 0.18, h: 0.74 }, bollard: { t: 2, m: 6, brk: 30, r: 0.16, h: 1.2 } };

export class Stage {
  constructor(scene, world, road, q, opts = {}) {
    this.scene = scene; this.world = world; this.road = road; this.q = q; this.quest = /quest/i.test(q.name);   // profile name is 'Quest 3'
    this.plan = planStage(world, road);
    this.group = new THREE.Group(); this.group.name = 'stage-dressing'; scene.add(this.group);
    this.kinds = new Map(); this.buckets = new Map(); this.frame = 0; this.camAt = new THREE.Vector3(1e9, 0, 0); this.carAt = new THREE.Vector3(1e9, 0, 0); this.flying = [];
    this.near = []; this.onAdd = opts.onAdd; this.audio = opts.audio; this.chunks = opts.chunks;
    this.ready = this.build(opts);
  }
  async build() {
    const P = this.plan, mats = {
      alu: new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.32, metalness: 0.92 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, metalness: 0.2 }),
      ballast: new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.9 }),
    };
    // physics records and buckets
    for (const it of P.items) {
      if (it.phys) { const ph = PHYS[it.phys]; it.ob = { ...ph, x: it.x, z: it.z, y: it.y, r: ph.r, h: ph.h, item: it }; }
      it.q = new THREE.Quaternion().setFromEuler(_e.set(it.tilt || 0, it.yaw, 0));
      if (it.k === 'tape') { const d = new THREE.Vector3(it.to[0] - it.x, it.to[1] - it.y, it.to[2] - it.z); it.len = d.length(); it.q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()); }
      it.p0 = { x: it.x, y: it.y, z: it.z, q: it.q.clone() };
      const bk = Math.floor(it.x / BUCKET) + ',' + Math.floor(it.z / BUCKET); let b = this.buckets.get(bk); if (!b) this.buckets.set(bk, b = []); b.push(it);
    }
    // kinds
    const used = [...new Set(P.items.map(i => i.k))];
    const plastic = ptex('tex/props/plastic_textured_nor.webp');
    await Promise.all(used.map(async k => {
      let lods, def = KINDS[k] || SIGN;
      if (k === 'post_l' || k === 'post_r') lods = [[{ geo: postGeo(k === 'post_l' ? 1 : -1), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, normalMap: plastic, normalScale: new THREE.Vector2(0.4, 0.4) }) }]];
      else if (k === 'tape') lods = [[{ geo: tapeGeo(), mat: new THREE.MeshStandardMaterial({ map: ptex('tex/props/tape_red_white_diff.webp', true), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.55 }) }]];
      else if (k === 'tape_post') lods = [[{ geo: tapePostGeo(), mat: new THREE.MeshStandardMaterial({ color: 0x6b5a45, roughness: 0.85 }) }]];
      else if (k.startsWith('fia_')) { const s = k.slice(4); lods = [boardKind(s, 0.7, 0.7, 0, 1, 1, 1.15, true)]; }
      else if (k.startsWith('chevron_')) lods = [boardKind(k, 1.2, 0.6, 0.25, 0.75, 2, 0.45, false)];
      else if (k.startsWith('caution_')) lods = [boardKind(k, 0.6, 0.6, 0, 1, 1, 1.0, false)];
      else lods = await Promise.all([loadProp(k, 0), loadProp(k, 1)]);
      const items = P.items.filter(i => i.k === k), cap = items.length;
      const K = { k, def: { ...def }, lods: lods.map(parts => parts.map(({ geo, mat }) => { const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.castShadow = def.shadow !== false; im.receiveShadow = true; im.frustumCulled = false; this.group.add(im); return im; })), dirty: true };
      if (this.quest) {   // Quest: shorter draw distance; far LODs and small props (<= 110 m class) cast no shadow (draws)
        K.lods.forEach((l, li) => { if (li > 0 || def.d <= 110) for (const im of l) im.castShadow = false; });
        K.def.d *= 0.62;
      }
      this.kinds.set(k, K);
    }));
    for (const K of this.kinds.values()) for (const l of K.lods) for (const im of l) this.onAdd?.(im);
    // gantries, start clock
    for (const S of P.sets) {
      if (S.type === 'gantry') this.group.add(buildGantry(S, mats));
      if (S.type === 'clock') { this.clock = buildClock(S, mats); this.group.add(this.clock); }
    }
    // people
    this.crowd = new Crowd(this.scene, P.people, this.world.seed, this.q); this.crowd.clear = (x, z) => this.clearOfTrees(x, z, 0.45);
    await this.crowd.ready;
    this.spots = P.spots;
  }
  // Trees come from the chunk workers, not from this plan: a person / tent / parked car whose spot has a
  // trunk (chunk obstacle t 0) within reach once its chunk is live is left out. true / false / null (chunk not live)
  clearOfTrees(x, z, rad) {
    const L = this.chunks?.colliders?.get(Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK)); if (!L) return null;
    for (const o of L) if (o.t === 0 && (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + rad) ** 2) return false;
    return true;
  }
  // matrix of an item (flying ones carry their own pose)
  matrixOf(it, out) {
    if (it.k === 'tape') return out.compose(_p.set(it.x, it.y, it.z), it.q, _s.set(it.len, 1, 1));
    return out.compose(_p.set(it.x, it.y, it.z), it.q, _s.set(1, 1, 1));
  }
  // rewrite instance lists of every kind from the buckets near the camera
  refresh(cam) {
    const lists = new Map(); for (const k of this.kinds.keys()) lists.set(k, [[], []]);
    const r = 2, cx = Math.floor(cam.x / BUCKET), cz = Math.floor(cam.z / BUCKET);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const B = this.buckets.get((cx + a) + ',' + (cz + b)); if (!B) continue;
      for (const it of B) {
        if (it.hidden) continue;
        if (it.tree === undefined && TREE_R[it.k]) { const c = this.clearOfTrees(it.x, it.z, TREE_R[it.k]); if (c === null) continue; it.tree = c; if (!c) it.hidden = true; }
        if (it.tree === false) continue;
        const K = this.kinds.get(it.k); if (!K) continue;
        const dx = it.x - cam.x, dz = it.z - cam.z, d2 = dx * dx + dz * dz, D = K.def.d;
        if (d2 > D * D) continue;
        const lod = K.lods.length > 1 && d2 > (K.def.lod || 40) ** 2 * (this.quest ? 0.5 : 1) ? 1 : 0;
        lists.get(it.k)[lod].push(it);
      }
    }
    let changed = false;
    for (const [k, K] of this.kinds) {
      const L = lists.get(k);
      K.lods.forEach((ims, l) => { const arr = L[l]; for (const im of ims) { if (im.count !== arr.length) changed = true; im.count = arr.length; for (let i = 0; i < arr.length; i++) { this.matrixOf(arr[i], _m); im.setMatrixAt(i, _m); } im.instanceMatrix.needsUpdate = true; } });
      K.vis = L;
    }
    if (changed && LOOK.near) LOOK.near.ver++;   // shadow caster copies rebuild
  }
  // per frame: visibility, physics hand-over, flying props, crowd
  update(dt, cam, veh, st) {
    if (!this.kinds.size) return;
    this.frame++;
    if (this.flying.length) this.fly(dt);
    if (this.frame % 6 === 0 || cam.distanceToSquared(this.camAt) > 25 || this.flyDirty) { this.refresh(cam); this.camAt.copy(cam); this.flyDirty = false; }
    // breakable props within reach of the car -> veh.props
    if (veh && (this.frame % 8 === 0 || veh.p.distanceToSquared(this.carAt) > 64)) {
      this.carAt.copy(veh.p); const out = []; const r = 1, cx = Math.floor(veh.p.x / BUCKET), cz = Math.floor(veh.p.z / BUCKET);
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const B = this.buckets.get((cx + a) + ',' + (cz + b)); if (B) for (const it of B) if (it.ob && !it.ob.broken && (it.x - veh.p.x) ** 2 + (it.z - veh.p.z) ** 2 < 70 * 70) out.push(it.ob); }
      veh.props = out;
      if (!veh.__stageHook) { veh.__stageHook = true; const prev = veh.onBreak; veh.onBreak = ev => { prev?.(ev); this.onBreak(ev); }; }
    }
    if (this.clock && st) this.clock.userData.draw(st.phase, st.cd || 0, st.t || 0);
    if (this.crowd && veh) this.crowd.update(dt, cam, veh.p, veh.v);
  }
  onBreak(ev) {
    const it = ev.o.item; if (!it) return;
    it.vel = new THREE.Vector3(ev.vx, Math.max(ev.vy, 1.5) + Math.min(4, Math.abs(ev.vx) * 0.12), ev.vz);
    it.spin = new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10).multiplyScalar(Math.min(1, ev.J / 200 + 0.3));
    it.flyT = 0; this.flying.push(it);
    if (it.k === 'tape_post') for (const B of this.buckets.values()) for (const o of B) if (o.k === 'tape' && (o.a === it || o.b === it)) o.hidden = true;
    this.audio?.propHit?.(it.k, ev.J, it);
  }
  fly(dt) {
    const keep = [];
    for (const it of this.flying) {
      it.flyT += dt; it.vel.y -= 11.5 * dt;
      it.x += it.vel.x * dt; it.y += it.vel.y * dt; it.z += it.vel.z * dt;
      _q.setFromEuler(_e.set(it.spin.x * dt, it.spin.y * dt, it.spin.z * dt, 'XYZ')); it.q.premultiply(_q);
      const g = height(this.world, this.road, it.x, it.z) + (it.k === 'hay_bale' ? 0.2 : 0.05);
      if (it.y < g) { it.y = g; it.vel.multiplyScalar(0.35); it.vel.y = Math.abs(it.vel.y) * 0.3; it.spin.multiplyScalar(0.45); if (it.vel.lengthSq() < 0.3) { it.vel.set(0, 0, 0); it.spin.set(0, 0, 0); }
        if (it.vel.lengthSq() === 0) { const e = _e.setFromQuaternion(it.q, 'YXZ'); it.q.setFromEuler(_e.set(it.k === 'hay_bale' ? 0 : Math.PI / 2 * Math.sign(e.x || 1), e.y, it.k === 'hay_bale' ? 0 : e.z * 0.2, 'YXZ')); continue; } }
      if (it.flyT < 8) keep.push(it);
    }
    this.flying = keep; this.flyDirty = true;
  }
  // restart: broken props back to where they stood
  reset() {
    for (const B of this.buckets.values()) for (const it of B) { if (it.ob) it.ob.broken = false; it.hidden = false; if (it.p0) { it.x = it.p0.x; it.y = it.p0.y; it.z = it.p0.z; it.q.copy(it.p0.q); } }
    this.flying.length = 0; this.flyDirty = true;
  }
  // the spectator spots within r m of p (crowd audio)
  spotsNear(p, r) { return (this.spots || []).filter(s => (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < r * r); }
}
