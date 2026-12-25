// Stage dressing: start area (start gantry, time-control and stage-start boards, start clock, tents,
// cones, tape), flying finish and stop boards, chevron / caution boards at sharp corners and hairpins (from
// the pacenote grades), marker posts both sides every ~50 m, hay bales at hairpin apexes and jump landings,
// tape lines and parked cars at the outside of corners and at flat clear spots.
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
import { finishS, stopS } from './finish.js';
import { LOOK } from '../render/look.js';
import { noiseTex, dirtOf } from '../render/materials.js';
import { ASSET, image, send } from '../render/assets.js';
const ASSET_Q = () => (ASSET.q === 'lo' ? 'lo' : 'hi');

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
const POLE_H = 8.6;   // m above the ground line (the pole is set 0.3 m into the ground)
const wireEnd = (pole, dx) => { const c = Math.cos(pole.yaw), sn = Math.sin(pole.yaw); return [pole.x + c * dx, pole.y + POLE_H - 0.12, pole.z - sn * dx]; };   // crossarm is along the pole's local x
const surfaceKind = world => world.mods?.road && world.mods.road !== 'biome' ? world.mods.road : world.biome === 'tarmac' ? 'asphalt' : 'gravel';
// yaw that turns a +Z-facing object to face travel direction h (+Z along travel), or against it
const yawAlong = h => Math.atan2(Math.cos(h), Math.sin(h));
const yawAgainst = h => Math.atan2(-Math.cos(h), -Math.sin(h));
const yawTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const skip = (r, n) => { for (let i = 0; i < n; i++) r.next(); };   // drop n draws: what a removed feature drew, so the rest stays put

export function planStage(world, road) {
  if (road.net) return { items: [], sets: [], notes: [], start: 24, finish: finishS(road) };   // an interstate has its own furniture (src/stage/highway.js)
  const seed = world.seed, L = road.L, items = [], sets = [];
  const R = (a, b = 0) => rngAt(seed, DRESS, a, b);
  const gy = (x, z) => height(world, road, x, z);
  const q = { i: 0, t: 0 };
  const put = (k, x, z, yaw, o = {}) => { const it = { k, x, z, y: o.y ?? gy(x, z), yaw, ...o }; items.push(it); return it; };
  const at = (s, d) => { const f = frame(road, s); return { ...f, px: f.x + f.lx * d, pz: f.z + f.lz * d }; };
  const deck = (s, d) => { const f = frame(road, s); q.i = f.n; q.t = f.t; return deckY(road, q, d); };
  const finish = finishS(road), stop = stopS(road), start = 24;   // src/stage/finish.js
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
    const tent = at(9, frame(road, 9).hw + 5.6); put('tent_canopy', tent.px, tent.pz, yawAlong(tent.h));
    const rr = R(1, 0);
    const clutter = [['portable_generator', 3.5, 8.6], ['plastic_jerrycan', 4.2, 8.2], ['metal_jerrycan_green', 4.5, 8.0], ['korean_fire_extinguisher_01', 6, 3.6], ['wooden_crate_01', 12, 7.8], ['plastic_crate_01', 13, 7.6], ['metal_trash_can', 15, 3.4], ['covered_car', -4, 12.5]];
    skip(rr, 6);   // the draws of the three officials that stood by the tent
    for (const [k, s, d] of clutter) { const p = at(Math.max(0, s), frame(road, Math.max(0, s)).hw + d); put(k, p.px, p.pz, yawAlong(p.h) + rr.range(-0.5, 0.5) + (k === 'covered_car' ? 0 : 0)); }
    // cones along both shoulders of the start box, a bollard pair at the line
    for (let s = 0; s <= 40; s += 4) for (const sd of [1, -1]) { const p = at(s, sd * (frame(road, s).hw + 0.35)), yaw = rr.range(0, 6.28); if (s !== start || sd < 0) put(s > 30 ? 'traffic_cone_small' : 'traffic_cone', p.px, p.pz, yaw, { phys: 'cone' }); }   // (the start board stands there on the right)
    for (const sd of [1, -1]) { const p = at(start + 0.6, sd * (frame(road, start).hw + 0.25)); put('traffic_bollard', p.px, p.pz, 0, { phys: 'bollard' }); }
    tapeRun(32, 135, 1, 3.2, 0.4); tapeRun(32, 135, -1, 3.2, 0.45);
    busy.push([0, 200]);
  }
  // ---- finish ----------------------------------------------------------------------------------------
  {
    const f = at(finish, 0);
    sets.push({ type: 'gantry', s: finish, label: 'FLYING FINISH', sub: 'SS 1', x: f.x, z: f.z, h: f.h, hw: f.hw, y: deck(finish, 0), light: true });
    // FIA boards: yellow flying-finish 100 m before, red at the line; yellow stop board 100 m before the stop, red at it
    for (const [s, sign] of [[finish - 100, 'fia_flying_finish_yellow'], [finish, 'fia_flying_finish_red'], [stop - 100, 'fia_stop_yellow'], [stop, 'fia_stop_red']]) { const p = at(s, frame(road, s).hw + 0.7); put('fia_' + sign, p.px, p.pz, yawAgainst(p.h)); }
    const tent = at(stop + 6, -(frame(road, stop + 6).hw + 5.4)); put('tent_canopy', tent.px, tent.pz, yawAlong(tent.h));
    // the road closed beyond the stop: a line of cones across it after a short run-off
    for (let s = L - 20; s < L; s += 3) { const p = at(s, 0.9 * (s - (L - 20)) / 20 - 0.0); put('traffic_cone', p.px, p.pz, 0, { phys: 'cone', y: deck(s, 0.9 * (s - (L - 20)) / 20) }); }
    for (let k = -1; k <= 1; k += 0.5) { const s = L - 4, p = at(s, k * frame(road, s).hw); put('traffic_cone', p.px, p.pz, 0, { phys: 'cone', y: deck(s, k * frame(road, s).hw) }); }
    tapeRun(finish - 70, finish - 8, 1, 3.4, 0.55); tapeRun(finish - 70, finish - 8, -1, 3.4, 0.4);
    busy.push([finish - 260, L]);
  }
  // ---- along the stage: corners ----------------------------------------------------------------------
  let ci = 0, prevE = -1e9, lastE = -1e9;   // prevE: where the corner before this one ends
  for (const n of notes) {
    if (n.kind === 'corner') { prevE = lastE; lastE = n.e; }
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
      // on the way out of the corner before it when there is one in between: it stood before the wrong corner (1 in 4 did)
      const cs = Math.max(n.s - (55 + r.next() * 35), Math.min(prevE + 4, n.s - 15)), cBoard = n.grade === 'hairpin' ? 'caution_3' : n.grade === '1' ? 'caution_2' : 'caution_1';
      if (cs > 160) { const p = at(cs, frame(road, cs).hw + 1.0); put(cBoard, p.px, p.pz, yawAgainst(p.h), { phys: 'arrow' }); }
    }
    // 'no spectators' board on the outside where a car would go off (prohibited zone), facing the road
    const rb = R(11, ci);   // own stream: the draws below (bales, tape spots) stay as they were
    if (severe && rb.next() < 0.4) { const s = n.apex + rb.range(5, 18), p = at(s, out * (frame(road, s).hw + 3.2 + rb.next())), c = at(s, 0); put('no_spectators', p.px, p.pz, yawTo(p.px, p.pz, c.x, c.z), { phys: 'arrow' }); }
    // hay bales on the inside apex of hairpins (stops the cut)
    if (n.grade === 'hairpin' || (n.grade === '1' && r.next() < 0.5)) {
      for (let j = -1; j <= 1; j++) {
        const s = n.apex + j * 1.05, p = at(s, inside * (frame(road, s).hw + 0.55));
        const y0 = gy(p.px, p.pz);
        put('hay_bale', p.px, p.pz, yawAlong(p.h), { phys: 'bale', y: y0 });
        if (j !== 1) put('hay_bale', p.px, p.pz, yawAlong(p.h), { y: y0 + 0.39, phys: 'bale', top: true });
      }
    }
    // a tape spot with parked cars: outside of slower corners, on flat ground, keeping away from other spots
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
  // ---- clear flat spots (junction-like): a few tape spots with parked cars ---------------------------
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
  // ---- timber stacks: cut logs piled beside forest roads for the haulage trucks (a sight on almost every
  // forest stage), on fairly level ground just off the verge, logs along the road; plus the odd public road
  // sign (loose chippings, danger) left standing on the stage
  const forest = (world.mods?.trees ?? 1) > 0.2 && /forest|snow|mud|mountain/.test(world.biome);
  for (let s = 260, k = 0; forest && s < finish - 200; k++) {
    const r = R(60, k); s += 380 + r.next() * 620;
    if (!free(s - 40, s + 40)) continue;
    const f = frame(road, s); if (Math.abs(road.curv[f.n]) > 1 / 180) continue;
    const sd = r.sign(), off = f.hw + 2.4 + r.next() * 1.6, p = at(s, sd * off), e1 = at(s - 2.2, sd * off), e2 = at(s + 2.2, sd * off);
    const y = gy(p.px, p.pz), y1 = gy(e1.px, e1.pz), y2 = gy(e2.px, e2.pz), yr = deck(s, sd * f.hw);
    if (Math.abs(y1 - y2) > 0.6 || Math.abs(y - yr) > 1.4) continue;   // on a bank or down in a ditch: no truck could load there
    put('logpile_' + (k % 3), p.px, p.pz, yawAlong(f.h) + r.range(-0.12, 0.12), { y: Math.min(y, y1, y2) - 0.04 });
    if (r.next() < 0.35) { const q2 = at(s + 6 + r.next() * 4, sd * (off + r.range(-0.4, 0.6))); put('logpile_' + ((k + 1) % 3), q2.px, q2.pz, yawAlong(f.h) + r.range(-0.2, 0.2)); }
  }
  // ---- overhead lines: wooden poles with a crossarm and three wires, along straight-ish runs on one side
  // (rural power / telephone lines follow the forest roads); a run stops at a corner tighter than ~R 160
  for (let s = 300, k = 0; s < finish - 300; k++) {
    const r = R(62, k); s += 500 + r.next() * 1500; if (r.next() < 0.35) continue;
    const sd = r.sign(), off = 5 + r.next() * 3, len = 400 + r.next() * 900, step = 42 + r.next() * 8; let prev = null;
    for (let ss = s; ss < Math.min(s + len, finish - 150); ss += step + r.range(-3, 3)) {
      const f = frame(road, ss); if (Math.abs(road.curv[f.n]) > 1 / 160 || !free(ss - 6, ss + 6)) { prev = null; continue; }
      const p = at(ss, sd * (f.hw + off)), y = gy(p.px, p.pz);
      if (Math.abs(y - deck(ss, sd * f.hw)) > 3.5) { prev = null; continue; }   // deep in a cutting / high on a bank: the line leaves the road there
      const pole = put('pole', p.px, p.pz, yawAlong(f.h) + r.range(-0.05, 0.05), { y: y - 0.3, tilt: r.range(-0.025, 0.025) });
      if (prev) for (const dx of [-0.8, 0, 0.8]) {   // three wires from crossarm to crossarm
        const a = wireEnd(prev, dx), b = wireEnd(pole, dx); put('wire', a[0], a[2], 0, { y: a[1], to: b, a: prev, b: pole, sag: 0.012 * Math.hypot(b[0] - a[0], b[2] - a[2]) });
      }
      prev = pole;
    }
    s += len;
  }
  for (let s = 700, k = 0; s < finish - 300; k++) {
    const r = R(61, k); s += 900 + r.next() * 1400;
    const f = frame(road, s); if (Math.abs(road.curv[f.n]) > 1 / 150 || !free(s - 20, s + 20)) continue;
    const kind = surfaceKind(world) === 'asphalt' || r.next() < 0.5 ? 'warn_loose_chippings' : 'warn_danger', p = at(s, f.hw + 1.3 + r.next() * 0.5);
    put(kind, p.px, p.pz, yawAgainst(f.h) + r.range(-0.1, 0.1), { phys: 'arrow', tilt: r.range(-0.04, 0.04) });
  }
  return { items, sets, notes, start, finish };

  // a tape line from s0 to s1 on `side`, posts every 4 m at hw + d. dens: how many spectators once stood behind
  // it; their draws are still taken so every post keeps its yaw (the same stage per seed as before they went)
  function tapeRun(s0, s1, side, d, dens) {
    let prev = null; const r = R(50 + (s0 | 0), side > 0 ? 1 : 2);
    for (let s = s0; s <= s1 + 0.01; s += 4) {
      const f = frame(road, s), p = at(s, side * (f.hw + d)), y = gy(p.px, p.pz);
      const post = put('tape_post', p.px, p.pz, r.range(0, 6.28), { y, phys: 'tape' });
      if (prev) put('tape', prev.x, prev.z, 0, { y: prev.y + 0.92, to: [post.x, post.y + 0.92, post.z], a: prev, b: post });
      prev = post;
      skip(r, 5 * (r.next() < dens ? 1 + (r.next() < dens * 0.8 ? 1 : 0) + (r.next() < dens * 0.3 ? 1 : 0) : 0));
    }
  }
  // tape spot at s on side (tape line, parked cars further out): needs fairly flat ground at the road's level 3-14 m out
  function spot(s, side, r, size, cars) {
    const f = frame(road, s), y0 = deck(s, side * f.hw);
    for (const ds of [-14, 0, 14]) for (const dd of [4, 8, 13]) { const p = at(s + ds, side * (frame(road, s + ds).hw + dd)), y = gy(p.px, p.pz); if (Math.abs(y - y0) > 1.6 + dd * 0.08) return false; }
    const len = 16 + 18 * size * r.next() + 8;
    tapeRun(s - len / 2, s + len / 2, side, 3.0 + r.next() * 0.6, Math.min(0.95, 0.45 * size + 0.25));
    skip(r, 1);   // the draw that once stood a marshal at the spot
    if (cars || r.next() < 0.5) for (let j = 0, nc = 1 + (r.next() < 0.5 ? 1 : 0), s1 = -1e9; j < nc; j++) {
      let ss = s + r.range(-len / 2, len / 2); if (Math.abs(ss - s1) < 5.6) ss = s1 + (ss < s1 ? -5.6 : 5.6); s1 = ss;   // two cars parked nose to tail, not in each other
      const p = at(ss, side * (frame(road, ss).hw + 11 + r.next() * 4)), y = gy(p.px, p.pz);
      if (Math.abs(y - y0) < 2.5) put('covered_car', p.px, p.pz, yawAlong(f.h) + r.range(-0.4, 0.4), { y });
    }
    return true;
  }
}

// ==================================================================================== geometry ======
const texCache = new Map();
function ptex(path, srgb) {
  if (texCache.has(path)) return texCache.get(path);
  const t = image(BASE + path); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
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
  const key = name + lod, url = `${BASE}props/${name}_${lod}.glb`;
  if (!propCache.has(key)) propCache.set(key, loader.loadAsync(url).then(g => {
    g.scene.updateMatrixWorld(true); const by = new Map(); const box = new THREE.Box3();
    g.scene.traverse(o => { if (!o.isMesh) return; const geo = toFloat(o.geometry.clone()).applyMatrix4(o.matrixWorld); geo.computeBoundingBox(); box.union(geo.boundingBox); let l = by.get(o.material); if (!l) by.set(o.material, l = []); l.push(geo); });
    const parts = [];
    for (const [mat, geos] of by) {
      const keys = Object.keys(geos[0].attributes).filter(k => geos.every(gg => gg.attributes[k]));
      for (const gg of geos) for (const k of Object.keys(gg.attributes)) if (!keys.includes(k)) gg.deleteAttribute(k);
      const geo = geos.length > 1 ? mergeGeometries(geos.map(gg => gg.index ? gg : gg), false) : geos[0];
      geo.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2); geo.computeBoundingSphere();
      if (mat.transmission) { mat.transmission = 0; mat.transparent = true; mat.opacity = 0.35; }
      if (mat.transparent) mat.forceSinglePass = true;   // three draws see-through double-sided glass twice and looks its program up anew each time (0.5 ms and 70 KB of garbage a frame here)
      if (mat.map) mat.map.anisotropy = 4;
      parts.push({ geo, mat });
    }
    send(g, url); return parts;
  }));
  return propCache.get(key);
}
// marker post (European delineator): white plastic post, black band, reflector (right: red, left: two white), standing in a
// low collar of the ground it was driven into (soil heaved up around it, or snow blown against it: colour foot)
function postGeo(side, foot) {
  const parts = [], col = (g, c) => { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const body = new THREE.BoxGeometry(0.12, 1.08, 0.1, 1, 4, 1); body.translate(0, 0.49, 0); parts.push(col(body, [0.86, 0.86, 0.84]));
  const band = new THREE.BoxGeometry(0.124, 0.22, 0.104); band.translate(0, 0.83, 0); parts.push(col(band, [0.03, 0.03, 0.03]));
  if (side > 0) for (const y of [0.78, 0.88]) { const r = new THREE.BoxGeometry(0.035, 0.035, 0.11); r.translate(0, y, 0); parts.push(col(r, [1.6, 1.6, 1.55])); }
  else { const r = new THREE.BoxGeometry(0.04, 0.16, 0.108); r.translate(0, 0.83, 0); parts.push(col(r, [1.3, 0.12, 0.05])); }
  const heap = new THREE.CylinderGeometry(0.075, 0.27, 0.13, 9, 1, true), hp = heap.attributes.position;   // from 7 cm under the ground to 6 cm above it
  for (let i = 0; i < hp.count; i++) { const a = Math.atan2(hp.getZ(i), hp.getX(i)), k = 1 + 0.18 * Math.sin(a * 2 + side) + 0.1 * Math.sin(a * 5); hp.setXYZ(i, hp.getX(i) * k, hp.getY(i) * k - 0.005, hp.getZ(i) * k); }
  parts.push(col(heap, foot));
  const g = mergeGeometries(parts.map(p => p.toNonIndexed())); g.computeVertexNormals(); return g;
}
// The post's plastic as it looks beside a stage: splashed with the road's earth from the foot up (thick at the bottom, spots
// up to knee height, a film of dust over the rest), scuffed; in snow, powder clinging to its foot instead.
function postMaterial(biome, weather, normalMap) {
  const snow = biome === 'snow' || weather === 'snow', D = dirtOf(biome), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, normalMap, normalScale: new THREE.Vector2(0.4, 0.4) });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tNz: { value: noiseTex() }, uDirtC: { value: new THREE.Vector3(...(snow ? [0.84, 0.86, 0.9] : D.fine)) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPp; varying float vPs;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPp = position; vPs = fract(dot(floor(instanceMatrix[3].xz * .25), vec2(.37, .73)));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPp; varying float vPs; uniform sampler2D tNz; uniform vec3 uDirtC; float gDt;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 q = vec2(vPp.x + vPp.z, vPp.y); vec4 a = texture2D(tNz, mat2(.8, .6, -.6, .8) * q * .55 + vPs * 7.), b = texture2D(tNz, mat2(.6, -.8, .8, .6) * q * 1.3 + vPs * 3.);
          float y = vPp.y, spot = smoothstep(.62, .95, b.r * .55 + a.g * .45 + .3 - y * .6), foot = 1. - smoothstep(.04, .34, y + (a.r - .5) * .3 + (b.g - .5) * .1);
          float heap = step(.0085, vPp.x * vPp.x + vPp.z * vPp.z);   // the collar, outside the post
          gDt = max(${snow ? 'foot * .9' : 'max(foot * .9, spot * .55)'}, heap); float film = ${snow ? '.1' : '.3 - .16 * y'} + .2 * a.b;
          diffuseColor.rgb = mix(diffuseColor.rgb, uDirtC * (.7 + .6 * b.b), max(gDt, film)) * (1. - .35 * smoothstep(.86, .93, b.a) * (1. - heap)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness + .15 * step(.2, gDt), .95, gDt);');
  };
  m.customProgramCacheKey = () => 'post' + (snow ? 's' : 'd');
  return m;
}
// board on legs: front face (sign texture), back (galvanised plate), legs (tubes)
function boardKind(sign, w, h, v0, v1, legs, legH, round) {
  const front = new THREE.PlaneGeometry(w, h); const uv = front.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + (v1 - v0) * uv.getY(i));
  front.translate(0, legH + h / 2, 0.012);
  const back = front.clone(); back.rotateY(Math.PI); back.translate(0, 0, 0.0);
  const edge = new THREE.BoxGeometry(w, h, 0.02); edge.translate(0, legH + h / 2, 0);
  const tubes = [];
  const xs = legs === 2 ? [-w * 0.32, w * 0.32] : [0];
  for (const x of xs) { const c = new THREE.CylinderGeometry(0.03, 0.03, legH + h * 0.85, 8); c.translate(x, (legH + h * 0.85) / 2, -0.04); tubes.push(c); }
  if (!round) tubes.push(edge);   // the same metal: one draw
  const tg = mergeGeometries(tubes);
  const tex = ptex(`signs/${sign}.webp`, true);
  const fm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.0, alphaTest: 0.5, side: THREE.FrontSide });
  const bm = new THREE.MeshStandardMaterial({ color: 0x8c8f92, roughness: 0.55, metalness: 0.7, alphaMap: round ? tex : null, alphaTest: round ? 0.5 : 0, normalMap: ptex('tex/props/sign_warning_plate_nor.webp'), normalScale: new THREE.Vector2(0.5, 0.5) });
  if (round) { bm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', 'diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).a;'); }; bm.customProgramCacheKey = () => 'roundback'; }
  const em = new THREE.MeshStandardMaterial({ color: 0x9a9da0, roughness: 0.45, metalness: 0.8 });
  const parts = [{ geo: front, mat: fm }, { geo: back, mat: bm }, { geo: tg, mat: em }];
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

// timber stack: logs (bark sides, sawn end grain) piled in rows, ends staggered. One geometry per variant,
// one material: aCap marks end-grain vertices, aCapUV the position on the end disc (units of the radius),
// aLog a per-log random (colour, ring count, paint mark).
function logPileGeo(v, seed) {
  const rows = [[5, 4, 3, 2], [7, 6, 5], [3, 2, 1]][v], R0 = [0.15, 0.12, 0.2][v], LEN = [4, 4.6, 3][v], SEG = 9;
  let st = (hash(seed, DRESS, 900 + v) >>> 0) || 1; const rnd = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const pos = [], nor = [], uv = [], cap = [], cuv = [], lg = [], idx = [];
  const width = rows[0] * R0 * 2;
  rows.forEach((n, row) => {
    for (let j = 0; j < n; j++) {
      const r = R0 * (0.8 + rnd() * 0.4), x = -width / 2 + R0 + (j + row * 0.5) * R0 * 2 * 0.98 + (rnd() - 0.5) * 0.03;
      const y = R0 + row * R0 * 1.72, z0 = -LEN / 2 + (rnd() - 0.5) * 0.35, z1 = LEN / 2 + (rnd() - 0.5) * 0.35, taper = 0.85 + rnd() * 0.1, rk = rnd();
      const yaw = (rnd() - 0.5) * 0.04, rot = rnd() * 6.28;
      const P = (px, py, pz) => { const c = Math.cos(yaw), s2 = Math.sin(yaw); return [px * c + pz * s2, py, -px * s2 + pz * c]; };
      // sides
      const base = pos.length / 3;
      for (let i = 0; i <= SEG; i++) {
        const a = rot + i / SEG * 6.2832, ca = Math.cos(a), sa = Math.sin(a);
        for (const [z, k] of [[z0, 1], [z1, taper]]) { pos.push(...P(x + ca * r * k, y + sa * r * k, z)); nor.push(...P(ca, sa, 0)); uv.push(i / SEG * 2 * r * 3.1416 / 0.6, z / 0.6); cap.push(0); cuv.push(0, 0); lg.push(rk); }
      }
      for (let i = 0; i < SEG; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      // end discs (fan): the far end narrower (taper)
      for (const [z, k, sg] of [[z0, 1, -1], [z1, taper, 1]]) {
        const c0 = pos.length / 3; pos.push(...P(x, y, z)); nor.push(...P(0, 0, sg)); uv.push(0, 0); cap.push(1); cuv.push(0, 0); lg.push(rk);
        for (let i = 0; i <= SEG; i++) { const a = rot + i / SEG * 6.2832; pos.push(...P(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, z)); nor.push(...P(0, 0, sg)); uv.push(0, 0); cap.push(1); cuv.push(Math.cos(a), Math.sin(a)); lg.push(rk); }
        for (let i = 0; i < SEG; i++) sg > 0 ? idx.push(c0, c0 + 1 + i, c0 + 2 + i) : idx.push(c0, c0 + 2 + i, c0 + 1 + i);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aCap', new THREE.Float32BufferAttribute(cap, 1)); g.setAttribute('aCapUV', new THREE.Float32BufferAttribute(cuv, 2)); g.setAttribute('aLog', new THREE.Float32BufferAttribute(lg, 1));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}
// wooden utility pole (POLE_H above ground + 0.3 m set in), crossarm with three insulators; vertex colours
// tint the bark texture to creosoted / grey weathered wood, the insulators white porcelain
function poleGeo() {
  const parts = [], col = (g, c) => { const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set(c, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const H = POLE_H + 0.3, pole = new THREE.CylinderGeometry(0.11, 0.15, H, 8, 1, false); pole.translate(0, H / 2, 0);
  const uv = pole.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.8, uv.getY(i) * H / 0.8);
  parts.push(col(pole, [0.42, 0.36, 0.3]));
  const arm = new THREE.BoxGeometry(2.0, 0.1, 0.1); arm.translate(0, H - 0.45, 0.08); parts.push(col(arm, [0.36, 0.31, 0.26]));
  for (const x of [-0.8, 0, 0.8]) { const ins = new THREE.CylinderGeometry(0.035, 0.05, 0.16, 6); ins.translate(x, H - 0.33, 0.08); parts.push(col(ins, [1.6, 1.6, 1.55])); }
  const brace = new THREE.BoxGeometry(0.05, 0.6, 0.04); brace.rotateZ(0.9); brace.translate(-0.25, H - 0.7, 0.08); parts.push(col(brace, [0.3, 0.3, 0.3]));
  const g = mergeGeometries(parts.map(p => { const q = p.toNonIndexed(); if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q; }));
  g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
// wire span: unit length along +x, catenary-like sag of 0.25 at mid-span (the item scales y by 4 x sag), crossed ribbons ~1.6 cm
function wireGeo() {
  const N = 16, pos = [], idx = [];
  for (const [oy, oz] of [[0.004, 0], [0, 0.008]]) { const b = pos.length / 3;
    for (let i = 0; i <= N; i++) { const t = i / N, y = -4 * t * (1 - t) * 0.25; pos.push(t, y - oy, -oz, t, y + oy, oz); }
    for (let i = 0; i < N; i++) { const a = b + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
let logMat = null;
function logMaterial(snow) {
  if (logMat) return logMat;
  const m = logMat = new THREE.MeshStandardMaterial({ map: ptex(`tex/${ASSET_Q()}/bark_diff.webp`, true), normalMap: ptex(`tex/${ASSET_Q()}/bark_nor.webp`), roughness: 0.92 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCap, aLog; attribute vec2 aCapUV; varying float vCap, vLog; varying vec2 vCapUV; varying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCap = aCap; vLog = aLog; vCapUV = aCapUV;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ mat3 im = mat3(modelMatrix);\n#ifdef USE_INSTANCING\n im = im * mat3(instanceMatrix);\n#endif\n vUp = normalize(im * objectNormal).y; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vCap, vLog; varying vec2 vCapUV; varying float vUp;
      float lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float capK = step(.5, vCap);
        diffuseColor.rgb *= mix(.75, 1.1, fract(vLog * 7.3));   // logs differ (age, species)
        if (capK > 0.) {
          float r = length(vCapUV), a = atan(vCapUV.y, vCapUV.x), rings = 10. + vLog * 14.;
          float ring = .5 + .5 * sin(r * rings * 6.283 + sin(a * 3. + vLog * 9.) * .6);
          vec3 wood = mix(vec3(.62, .48, .30), vec3(.78, .63, .42), ring * .6 + .2) * mix(.8, 1.05, fract(vLog * 13.1));   // weathered spruce / pine end grain
          wood = mix(wood, wood * vec3(.72, .62, .5), smoothstep(.55, .85, r) * .5);   // darker heartwood / sapwood boundary
          wood *= 1. - .55 * smoothstep(.04, 0., abs(fract(a / 6.283 * 3. + vLog * 5.) - .5) - .47) * smoothstep(.15, .5, r);   // radial checks (drying cracks)
          wood = mix(wood, vec3(.16, .11, .07), smoothstep(.86, .93, r));   // bark ring
          wood *= mix(.7, 1., smoothstep(.0, .12, r));                       // pith
          float paint = step(.72, fract(vLog * 31.7)) * (1. - smoothstep(.28, .34, length(vCapUV - vec2(.12, .1))));   // forestry spray mark
          vec3 pc = fract(vLog * 3.7) < .5 ? vec3(.05, .22, .62) : vec3(.85, .25, .04);
          diffuseColor.rgb = mix(wood, pc, paint * .9);
        }`)
      .replace('#include <normal_fragment_maps>', '#ifdef USE_NORMALMAP_TANGENTSPACE\nif (vCap < .5) {\n#endif\n#include <normal_fragment_maps>\n#ifdef USE_NORMALMAP_TANGENTSPACE\n}\n#endif')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${snow ? 'float snowK = smoothstep(.35, .7, vUp) * (.75 + .25 * lh(floor(vCapUV * 9.) + vLog));' : 'float snowK = 0.;'}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .88, .92), snowK); roughnessFactor = mix(roughnessFactor, .75, snowK);`);
  };
  m.customProgramCacheKey = () => 'logpile' + (snow ? 's' : '');
  return m;
}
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
  const feet = (w, h, d, y, z, mat) => { const m = new THREE.Mesh(mergeGeometries([-span / 2, span / 2].map(x => new THREE.BoxGeometry(w, h, d).translate(x, y, z))), mat); g.add(m); return m; };   // the same under both legs
  feet(0.7, 0.05, 0.7, 0.025, 0, mats.alu); feet(0.5, 0.25, 0.5, 0.17, -0.55, mats.ballast).castShadow = true;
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
for (let i = 0; i < 3; i++) KINDS['logpile_' + i] = { d: 300, src: 'code' };
KINDS.pole = { d: 520, src: 'code' }; KINDS.wire = { d: 360, src: 'code', shadow: false };
const TREE_R = { pole: 0.5, logpile_0: 2.1, logpile_1: 2.3, logpile_2: 1.6, tent_canopy: 3.2, covered_car: 2.2, portable_generator: 0.5 };   // checked against trunks once their chunk is live
// Everything that stands there can be hit. SOLID: circles [along the item's local x, z, radius] of the drawn shape per
// kind; items with a `phys` name (planStage) use one circle at their foot. m / brk as in PROP (src/car/vehicle.js):
// light things fly, without brk it stops the car.
const LIGHT = (m, r, h, brk = 160) => ({ t: 2, m, brk, h, c: [[0, 0, r]] }), BOARD = { t: 3, m: 14, brk: 160, h: 1.8, c: [[0, 0, 0.3]] };
const stack = (w, len, h) => { const r = w / 4, c = []; for (const x of [-r, r]) for (let k = 0, n = Math.ceil((len - 2 * r) / (r * 1.2)); k <= n; k++) c.push([x, (len / 2 - r) * (2 * k / n - 1), r]); return { t: 1, h, c }; };
const SOLID = {
  pole: { t: 0, h: POLE_H, c: [[0, 0, 0.15]] }, logpile_0: stack(1.5, 4, 1.07), logpile_1: stack(1.68, 4.6, 0.65), logpile_2: stack(1.2, 3, 1.09),
  covered_car: { t: 1, h: 1.35, c: [[0, -1.4, 0.82], [0, -0.7, 0.85], [0, 0, 0.85], [0, 0.7, 0.85], [0, 1.4, 0.82]] },
  tent_canopy: { t: 2, m: 70, brk: 300, h: 2.6, c: [[-2.9, -3.4, 0.08], [2.9, -3.4, 0.08], [-2.9, 3.4, 0.08], [2.9, 3.4, 0.08]] },
  portable_generator: LIGHT(60, 0.4, 0.7, 300), wooden_crate_01: LIGHT(15, 0.38, 0.65), plastic_crate_01: LIGHT(4, 0.18, 0.27, 40), metal_trash_can: LIGHT(12, 0.28, 0.8),
  plastic_jerrycan: LIGHT(10, 0.16, 0.32, 80), metal_jerrycan_green: LIGHT(12, 0.2, 0.5, 80), korean_fire_extinguisher_01: LIGHT(9, 0.13, 0.66, 80),
};
const CHEVRON = { ...BOARD, h: 1, c: [[-0.38, 0, 0.24], [0.38, 0, 0.24]] };   // two legs
const TAPE = { t: 5, m: 0.2, brk: 1, r: 0.1, h: 0.95 };                          // the ribbon between two posts tears
const solidOf = it => SOLID[it.k] || (it.k.startsWith('fia_') ? BOARD : it.k.startsWith('chevron_') ? CHEVRON : null);
// obstacle records of one item for the car's collision pass
export function solids(it) {
  if (it.k === 'tape') return [0.1, 0.3, 0.5, 0.7, 0.9].map(k => ({ ...TAPE, x: it.x + (it.to[0] - it.x) * k, z: it.z + (it.to[2] - it.z) * k, y: it.y + (it.to[1] - it.y) * k - 0.92, item: it }));
  const S = solidOf(it), cy = Math.cos(it.yaw), sy = Math.sin(it.yaw);
  if (S) return S.c.map(([a, b, r]) => ({ t: S.t, m: S.m, brk: S.brk, r, h: S.h, x: it.x + a * cy + b * sy, z: it.z - a * sy + b * cy, y: it.y, item: it }));
  const P = PHYS[it.phys]; return P ? [{ ...P, x: it.x, z: it.z, y: it.y, item: it }] : null;
}
const PHYS = { post: PROP.post, arrow: PROP.arrow, tape: PROP.tape, bale: { t: 4, m: 30, brk: 260, r: 0.42, h: 0.4, soft: 1 }, cone: { t: 2, m: 3, brk: 15, r: 0.18, h: 0.74 }, bollard: { t: 2, m: 6, brk: 30, r: 0.16, h: 1.2 } };

export class Stage {
  constructor(scene, world, road, q, opts = {}) {
    this.scene = scene; this.world = world; this.road = road; this.quest = /quest/i.test(q.name);   // profile name is 'Quest 3'
    this.plan = planStage(world, road);
    this.group = new THREE.Group(); this.group.name = 'stage-dressing'; scene.add(this.group);
    this.fixed = []; this.kinds = new Map(); this.buckets = new Map(); this.frame = 0; this.camAt = new THREE.Vector3(1e9, 0, 0); this.carAt = new THREE.Vector3(1e9, 0, 0); this.flying = [];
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
      it.obs = solids(it);
      it.q = new THREE.Quaternion().setFromEuler(_e.set(it.tilt || 0, it.yaw, 0));
      if (it.k === 'tape' || it.k === 'wire') { const d = new THREE.Vector3(it.to[0] - it.x, it.to[1] - it.y, it.to[2] - it.z); it.len = d.length(); it.q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()); }
      it.p0 = { x: it.x, y: it.y, z: it.z, q: it.q.clone() };
      const bk = Math.floor(it.x / BUCKET) + ',' + Math.floor(it.z / BUCKET); let b = this.buckets.get(bk); if (!b) this.buckets.set(bk, b = []); b.push(it);
    }
    // kinds
    const used = [...new Set(P.items.map(i => i.k))];
    const plastic = ptex('tex/props/plastic_textured_nor.webp');
    await Promise.all(used.map(async k => {
      let lods, def = KINDS[k] || SIGN;
      if (k === 'post_l' || k === 'post_r') { const { biome, weather } = this.world, foot = biome === 'snow' || weather === 'snow' ? [0.84, 0.86, 0.9] : dirtOf(biome).soil.map(x => x * 1.3); lods = [[{ geo: postGeo(k === 'post_l' ? 1 : -1, foot), mat: postMaterial(biome, weather, plastic) }]]; }
      else if (k === 'tape') lods = [[{ geo: tapeGeo(), mat: new THREE.MeshStandardMaterial({ map: ptex('tex/props/tape_red_white_diff.webp', true), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.55 }) }]];
      else if (k === 'tape_post') lods = [[{ geo: tapePostGeo(), mat: new THREE.MeshStandardMaterial({ color: 0x6b5a45, roughness: 0.85 }) }]];
      else if (k.startsWith('fia_')) { const s = k.slice(4); lods = [boardKind(s, 0.7, 0.7, 0, 1, 1, 1.15, true)]; }
      else if (k.startsWith('chevron_')) lods = [boardKind(k, 1.2, 0.6, 0.25, 0.75, 2, 0.45, false)];
      else if (k.startsWith('caution_')) lods = [boardKind(k, 0.6, 0.6, 0, 1, 1, 1.0, false)];
      else if (k === 'no_spectators') lods = [boardKind(k, 0.6, 0.6, 0, 1, 1, 1.25, true)];
      else if (k.startsWith('warn_')) lods = [boardKind(k, 0.9, 0.9, 0, 1, 1, 1.35, true)];
      else if (k === 'pole') lods = [[{ geo: poleGeo(), mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map: ptex(`tex/${ASSET_Q()}/bark_diff.webp`, true) }) }]];
      else if (k === 'wire') lods = [[{ geo: wireGeo(), mat: new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide }) }]];
      else if (k.startsWith('logpile_')) lods = [[{ geo: logPileGeo(+k.slice(8), this.world.seed), mat: logMaterial(this.world.biome === 'snow' || this.world.weather === 'snow') }]];
      else lods = await Promise.all([loadProp(k, 0), loadProp(k, 1)]);
      const items = P.items.filter(i => i.k === k), cap = items.length, sphere = new THREE.Sphere().makeEmpty();
      for (const { geo } of lods.flat()) { if (!geo.boundingSphere) geo.computeBoundingSphere(); sphere.union(geo.boundingSphere); }
      for (const it of items) it.sphere = new THREE.Sphere();
      const K = { k, sphere, vis: [[], []], next: [[], []], def: { ...def }, lods: lods.map(parts => parts.map(({ geo, mat }) => { const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.castShadow = def.shadow !== false; im.receiveShadow = true; im.frustumCulled = false; this.group.add(im); return im; })) };
      if (this.quest) {   // Quest: shorter draw distance; far LODs and small props (<= 110 m class) cast no shadow (draws)
        K.lods.forEach((l, li) => { if (li > 0 || def.d <= 110) for (const im of l) im.castShadow = false; });
        K.def.d *= 0.62;
      }
      this.kinds.set(k, K);
    }));
    for (const K of this.kinds.values()) for (const l of K.lods) for (const im of l) this.onAdd?.(im);
    // gantries, start clock
    for (const S of P.sets) {
      if (S.type === 'gantry') {   // truss legs on ballast plates (buildGantry): they stop a car
        this.group.add(buildGantry(S, mats)); const w = S.hw + 1.1;
        for (const sd of [-1, 1]) this.fixed.push({ t: 1, r: 0.27, h: 4.6, x: S.x - Math.sin(S.h) * w * sd, z: S.z + Math.cos(S.h) * w * sd, y: S.y });
      }
      if (S.type === 'clock') { this.clock = buildClock(S, mats); this.group.add(this.clock); this.fixed.push(this.clockOb = { t: 2, m: 12, brk: 100, r: 0.3, h: 1.8, x: S.x, z: S.z, y: S.y, clock: 1 }); }
    }
    this.group.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; });   // nothing here moves but by its instances (and the clock: onBreak, reset)
    this.cold = [...new Set([...this.kinds.values()].flatMap(K => K.lods.flat()).flatMap(im => Object.values(im.material).filter(t => t?.isTexture)))];
  }
  // Trees come from the chunk workers, not from this plan: a tent / parked car / pole whose spot has a
  // trunk, stump, log or rock (chunk obstacle) within reach once its chunk is live is left out. true / false / null (chunk not live)
  clearOfTrees(x, z, rad) {
    const L = this.chunks?.colliders?.get(Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK)); if (!L) return null;
    for (const o of L) if (!o.low && !o.bush && (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + rad) ** 2) return false;
    return true;
  }
  // matrix of an item (flying ones carry their own pose)
  matrixOf(it, out) {
    if (it.k === 'tape') return out.compose(_p.set(it.x, it.y, it.z), it.q, _s.set(it.len, 1, 1));
    if (it.k === 'wire') return out.compose(_p.set(it.x, it.y, it.z), it.q, _s.set(it.len, it.sag * 4, 1));
    return out.compose(_p.set(it.x, it.y, it.z), it.q, _s.set(1, 1, 1));
  }
  // rewrite instance lists of every kind from the buckets near the camera
  refresh(cam) {
    for (const K of this.kinds.values()) K.next[0].length = K.next[1].length = 0;
    const r = 2, cx = Math.floor(cam.x / BUCKET), cz = Math.floor(cam.z / BUCKET);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const B = this.buckets.get((cx + a) + ',' + (cz + b)); if (!B) continue;
      for (const it of B) {
        if (it.hidden) continue;
        if (it.tree === undefined && TREE_R[it.k]) { const c = this.clearOfTrees(it.x, it.z, TREE_R[it.k]); if (c === null) continue; it.tree = c; if (!c) it.hidden = true; }
        if (it.tree === false) continue;
        if (it.k === 'wire' && (it.a.tree === false || it.b.tree === false)) continue;   // a pole left out (tree): its spans go too
        const K = this.kinds.get(it.k); if (!K) continue;
        const dx = it.x - cam.x, dz = it.z - cam.z, d2 = dx * dx + dz * dz, D = K.def.d;
        if (d2 > D * D) continue;
        const lod = K.lods.length > 1 && d2 > (K.def.lod || 40) ** 2 * (this.quest ? 0.5 : 1) ? 1 : 0;
        K.next[lod].push(it);
      }
    }
    let changed = false;
    for (const K of this.kinds.values()) {
      const old = K.vis, L = K.next; K.vis = L; K.next = old;
      K.lods.forEach((ims, l) => {
        const arr = L[l]; if (!K.moved && arr.length === old[l].length && arr.every((it, i) => it === old[l][i])) return;   // the same ones where they were: nothing to write or upload
        if (ims[0].count !== arr.length) changed = true;
        for (let i = 0; i < arr.length; i++) { this.matrixOf(arr[i], _m); arr[i].sphere.copy(K.sphere).applyMatrix4(_m); for (const im of ims) im.setMatrixAt(i, _m); }
        for (const im of ims) { im.count = arr.length; const a = im.instanceMatrix; a.clearUpdateRanges(); if (arr.length) { a.addUpdateRange(0, arr.length * 16); a.needsUpdate = true; } }
      });
      K.moved = false;
    }
    if (changed && LOOK.near) LOOK.near.ver++;   // shadow caster copies rebuild
  }
  // Before every pass over the scene (main.js): the kinds this camera sees none of stay out of it. An InstancedMesh with no
  // instance in view, or none at all, costs the main thread as much as one with: its material, textures and uniforms are set
  // up all the same, for each eye and each mirror. Its shadow does not hang on this: casters are copies (src/render/look.js CasterSets).
  cull(frustum) {
    if (!this.cold) return;   // still being built
    if (this.cold.length) { this.cold = this.cold.filter(t => !t.version); return; }   // loading: everything is drawn until each texture has been uploaded with it, none mid-stage
    for (const K of this.kinds.values()) for (let l = 0; l < K.lods.length; l++) {
      const L = K.vis[l]; let on = false; for (let i = 0; i < L.length && !on; i++) on = frustum.intersectsSphere(L[i].sphere);
      for (const im of K.lods[l]) im.visible = on;
    }
  }
  // per frame: visibility, physics hand-over, flying props
  update(dt, cam, veh, st) {
    if (!this.kinds.size) return;
    this.frame++;
    if (this.flying.length) this.fly(dt);
    if (this.frame % 6 === 0 || cam.distanceToSquared(this.camAt) > 25 || this.flyDirty) { this.refresh(cam); this.camAt.copy(cam); this.flyDirty = false; }
    // breakable props within reach of the car -> veh.props
    if (veh && (this.frame % 8 === 0 || veh.p.distanceToSquared(this.carAt) > 64)) {
      this.carAt.copy(veh.p); const out = []; const r = 1, cx = Math.floor(veh.p.x / BUCKET), cz = Math.floor(veh.p.z / BUCKET);
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const B = this.buckets.get((cx + a) + ',' + (cz + b)); if (B) for (const it of B) if (it.obs && !it.hidden && it.tree !== false && (it.x - veh.p.x) ** 2 + (it.z - veh.p.z) ** 2 < 32 * 32) for (const o of it.obs) if (!o.broken) out.push(o); }
      for (const o of this.fixed) if (!o.broken && (o.x - veh.p.x) ** 2 + (o.z - veh.p.z) ** 2 < 32 * 32) out.push(o);
      veh.props = out;
      if (!veh.__stageHook) { veh.__stageHook = true; const prev = veh.onBreak; veh.onBreak = ev => { prev?.(ev); this.onBreak(ev); }; }
    }
    if (this.clock && st) this.clock.userData.draw(st.phase, st.cd || 0, st.t || 0);
  }
  onBreak(ev) {
    if (ev.o.clock) { this.clock.rotation.x = -Math.PI / 2; this.clock.position.y += 0.1; this.clock.updateMatrix(); this.audio?.propHit?.('clock', ev.J, ev.o); return; }   // knocked over
    const it = ev.o.item; if (!it) return;
    for (const o of it.obs) o.broken = true;                                    // all of it goes: both legs of a board
    if (it.k === 'tape') { it.hidden = true; this.flyDirty = true; return; }   // torn
    it.vel = new THREE.Vector3(ev.vx, Math.max(ev.vy, 1.5) + Math.min(4, Math.abs(ev.vx) * 0.12), ev.vz);
    it.spin = new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10).multiplyScalar(Math.min(1, ev.J / 200 + 0.3));
    if (it.k === 'tent_canopy') { it.vel.multiplyScalar(0.25); it.spin.multiplyScalar(0.1); }   // drags along, does not sail off
    it.flyT = 0; this.flying.push(it);
    if (it.k === 'tape_post') for (const B of this.buckets.values()) for (const o of B) if (o.k === 'tape' && (o.a === it || o.b === it)) o.hidden = true;
    this.audio?.propHit?.(it.k, ev.J, it);
  }
  fly(dt) {
    const keep = [];
    for (const it of this.flying) {
      this.kinds.get(it.k).moved = true; it.flyT += dt; it.vel.y -= 11.5 * dt;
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
    for (const B of this.buckets.values()) for (const it of B) { if (it.obs) for (const o of it.obs) o.broken = false; it.hidden = false; if (it.p0) { it.x = it.p0.x; it.y = it.p0.y; it.z = it.p0.z; it.q.copy(it.p0.q); } }
    for (const o of this.fixed) o.broken = false;
    for (const K of this.kinds.values()) K.moved = true;
    if (this.clock) { this.clock.rotation.x = 0; this.clock.position.y = this.clockOb.y; this.clock.updateMatrix(); }
    this.flying.length = 0; this.flyDirty = true;
  }
}
