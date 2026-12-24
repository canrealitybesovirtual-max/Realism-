// Vegetation instancing across all live chunks, LOD chosen per instance (not per chunk):
//  - every chunk registers its instance lists (world matrices precomputed once)
//  - per KIND and distance band one InstancedMesh per part, shared instance buffers, drawn once
//    for the whole world (draw calls = kinds x bands x parts, independent of chunk count)
//  - ground cover (K.direct: what neither crossfades nor casts a shadow) is sorted into its bands every frame by its
//    distance now, and changes size with it: toward the end of a band the plants the next one leaves out shrink away and
//    the others take on its size, so nothing appears or vanishes in a ring that runs ahead of the car
//  - everything else is sorted in a pass spread over PASS frames (all of it in one frame was the longest frame of the
//    drive), begun when the camera has moved 3 m or a chunk came / went, for the place it will be at when the pass is
//    done; the drawn lists change all at once at its end. Rocks and logs grow in over the last fifth of their range
//  - near bands are frustum-culled every frame (widened frustum, so head turns in VR never show holes); the mirrors
//    have the verge behind the car in bands of their own (rears, rear())
//  - impostors: ONE far band for every tree kind (src/render/veg.js texture-array impostor, layer per kind), in
//    per-chunk blocks: a chunk arriving writes (and uploads) only its block, a chunk leaving frees its block.
//    Per instance aInst = (layer, visibility): 1 drawn, 0.5 drawn by a near band (the model), 0 hidden behind
//    the forest. Only visibility changes as the camera moves (small ranged uploads), never the matrices.
//  - forest occlusion (docs/VISUALS.md technique table): a 4 m grid per chunk holds the crown cover (sum of
//    crown widths x opacity / cell area) and the canopy top of the tall trees. Rays from the eye to a tree
//    (its top, both crown edges) add up that cover where they pass under the canopy top: the optical
//    depth tau ~ the number of tree rows in front of it. Close trees with tau < occ.full keep their models (the
//    first rows seen from the road, whatever their distance to it); tau up to occ.cull -> impostor; beyond
//    (Quest) -> not drawn at all. Clearings, gaps, downhill views and ridges have no cover on the ray (or the
//    ray passes over the canopy top), so the trees there stay. Far impostors are re-tested in a time-sliced
//    sweep (occ.ms per frame, a round every ROUND s at most) out to occ.R; near ones in every sorting pass.
//  - band distances scale with the tree's height (screen size): a 25 m spruce keeps its model further out
//    than a 5 m pole.
//  - bushes and saplings crossfade between their bands and with nothing in the same way as the trees below
//  - near trees never visibly switch (owner, Quest): within occ.keep (15 m) a tree always draws its model
//    (no occlusion impostor / cull). Every other change of representation (model band <-> next band <-> impostor <->
//    hidden) is a short screen-door crossfade in time (FADE_T), started when the tree is reclassified: a camera that
//    stands still never shows a dither, wherever it stops. Per tree: bd its band, pb the band before, ts when it
//    switched; both are drawn while the fade runs, aInst.y = +(1000 + ts) fading out / -(1000 + ts) fading in
//    (lodFade below; the impostor the other way round, veg.js). Hysteresis: HYS on the band distances, 1.3 x occ.full
//    on the occlusion; no fade after a camera jump (a new view starts complete).
//  - far trees never pop (owner, Quest: "distant trees disappear and spawn"): a tree is culled only when it is really
//    hidden: every ray to it, its tip included, passes under the canopy of >= occ.cull rows, crowns counted as cones
//    (a ray just under the tops of the trees in front passes their thin tips, so tree lines on ridges and across
//    valleys keep their outline), and a tip above the eye (seen against the sky / far slopes) needs 1.5 x that;
//    hysteresis (in at 1.1 x cull, out at 0.8 x) and a time fade (FADE_T) both ways, also where the sweep radius
//    ends. A chunk that changes LOD keeps every tree's state (same trees, matched by position), and far chunks
//    keep every tree: small ones are thinned per tree in the impostor shader (FARFADE.zw, shrinking away one by one),
//    not dropped with the chunk LOD. Near the streamed radius the impostors hand over to the horizon mesh's
//    canopy (viewcone.js viewBand, src/world/chunks.js): each tree sinks away at its own distance in the band.
//  - warm-up: the first frames show every band's meshes (count 0) so all shader programs, shadow
//    depth variants included (look.js CasterSets), compile during loading, not mid-stage
import * as THREE from 'three';
import { KIND, IREC, CHUNK } from '../gen/chunk.js';
import { IMPREF, LODT, FADE_T, DITHER } from '../render/veg.js';
import { treeTint } from '../render/treelook.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _pos = new THREE.Vector3(), _pc = new THREE.Matrix4();
// numbers in and out of the forest rays (eye, target, own crown, limit, result, good enough): a double handed to or from a
// function is a heap object, 10,000 of them a frame
const R = new Float64Array(10), V = new Float64Array(4);   // V: the car and its heading, for rearPut()
const OC = 4, ON = CHUNK / OC;                         // occlusion grid: 4 m cells, 32 x 32 per chunk
const HREF = 14;                                       // m: tree height the band distances are tuned for
const IMP = 100, HID = 101;                             // tree bands past the model bands 0, 1 ...: impostor, hidden
const HYS = 1.025;                                       // a tree leaves a band this factor past its distance and enters it this factor inside
const CONE = 6;                                          // m: crowns are cones: a ray this far under the canopy top meets the full cover
const pkey = (x, z) => (Math.round(x * 8) + 5e6) * 1e7 + (Math.round(z * 8) + 5e6);   // a tree's identity across chunk LODs
const ROUND = 0.07;                                      // s: a round of the occlusion sweep begins at most this often
const PASS = 4;                                          // frames a sorting pass is spread over
const THIN_H = 13.6;                                     // m: trees lower than this may be thinned in the distance (half of them)
const spOf = k => (/^pine|^sapPine/.test(k) ? 'pine' : /^lpBirch/.test(k) ? 'birch' : /^lpFir/.test(k) ? 'fir' : /^sapFir|^fir/.test(k) ? 'sapFir' : k === 'snag' ? 'snag' : null);   // tint family (treelook.js)
// near-band tree materials: per instance aInst.y = 0 (drawn), +(1000 + t0) (fading out since t0), -(1000 + t0) (fading
// in): complementary screen-door dither, so the two copies together always cover the tree once
function lodFade(m) {
  if (!m || m.userData.lodFade) return; m.userData.lodFade = true;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    const decl = /attribute\s+vec2\s+aInst\b/.test(s.vertexShader) ? '' : 'attribute vec2 aInst;';
    s.uniforms.uLodT = LODT;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${decl} flat varying vec2 vLodF; uniform float uLodT;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vLodF = vec2(0.);
        #ifdef USE_INSTANCING
        if (abs(aInst.y) > 999.) vLodF = vec2(sign(aInst.y), clamp((uLodT - (abs(aInst.y) - 1000.)) / ${FADE_T.toFixed(2)}, 0., 1.));
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat varying vec2 vLodF;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vLodF.x != 0. && (${DITHER} < vLodF.y) == (vLodF.x > 0.)) discard;`);
  };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|lodt';
  m.needsUpdate = true;
}
const SOFT = /^(sap|deadTree|brush|shrub|scrub|desertBush|lpFir[789]$)/;   // crossfade like the trees; their far end is nothing instead of an impostor
// how far inside the view (its six planes, F) a point lies: a sphere of radius r there is out of it if this is under -r
const F = new Float64Array(24);
function inside(x, y, z) { let d = Infinity; for (let k = 0; k < 24; k += 4) { const s = F[k] * x + F[k + 1] * y + F[k + 2] * z + F[k + 3]; if (s < d) d = s; } return d; }
// Slots lo..hi of an instance buffer go to the GPU, together with what it has not fetched yet (the mesh was not drawn meanwhile):
// three clears the ranges once they are up
function send(a, lo, hi) {
  const sz = a.itemSize, r = a.updateRanges[0]; let o = lo * sz, e = (hi + 1) * sz;
  if (r) { o = Math.min(o, r.start); e = Math.max(e, r.start + r.count); r.start = o; r.count = e - o; } else a.addUpdateRange(o, e - o);
  a.needsUpdate = true;
}
const smooth01 = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const newList = () => ({ n: 0, e: [], i: [], c: [] });     // instances of a band: chunk entry, index in it, crossfade code (> 0: leaving). Grows only: a cleared array gives its memory back, which is garbage every pass
const add = (L, e, i, c) => { const n = L.n++; L.e[n] = e; L.i[n] = i; L.c[n] = c; };
// The ground cover of a chunk, thousands of plants, is kept by 16 m cells (ord: indices cell by cell, at: where a cell starts), and
// a cell's matrices are only written when it first comes within reach: done with the chunk, they held up its frame for milliseconds.
const CG = 16, CN = CHUNK / CG, cellOf = v => Math.min(CN - 1, Math.max(0, Math.floor(v / CG)));
function cells(e) {
  const { P, n, ox, oz } = e, at = e.at = new Uint32Array(CN * CN + 1), ord = e.ord = new Uint32Array(n), c = new Uint8Array(n);
  for (let i = 0; i < n; i++) at[(c[i] = cellOf(P[i * 3 + 2] - oz) * CN + cellOf(P[i * 3] - ox)) + 1]++;
  for (let k = 0; k < CN * CN; k++) at[k + 1] += at[k];
  const to = at.slice(); for (let i = 0; i < n; i++) ord[to[c[i]]++] = i;
  e.done = new Uint8Array(CN * CN); const lo = e.lo = new Float32Array(CN * CN).fill(1e9), hi = e.hi = new Float32Array(CN * CN).fill(-1e9);   // height range of a cell
  for (let i = 0; i < n; i++) { const k = c[i], y = P[i * 3 + 1]; if (y < lo[k]) lo[k] = y; if (y > hi[k]) hi[k] = y; }
}
// matrix and tint of instance i, from its record (src/gen/chunk.js)
function write(e, i, sp) {
  const { arr, M, C, P } = e, o = i * IREC, sc = arr[o + 4], t = arr[o + 7];
  _v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); _e.set(arr[o + 5], arr[o + 3], arr[o + 6]); _q.setFromEuler(_e); _s.set(sc, sc, sc); _m.compose(_v, _q, _s).toArray(M, i * 16);
  if (sp) { treeTint(sp, _v.x, _v.z, t, C, i * 3); return; }
  const hue = (((i * 2654435761) >>> 0) % 1000) / 1000 - 0.5;   // per-instance tint: brightness + a little hue
  C[i * 3] = t * (1 + hue * 0.08); C[i * 3 + 1] = t * (1 + Math.abs(hue) * 0.02); C[i * 3 + 2] = t * (1 - hue * 0.1);
}
// a geometry of its own over the same buffers (the instances' are set on it)
const sharing = g => { const s = new THREE.BufferGeometry(); s.setIndex(g.index); for (const [k, a] of Object.entries(g.attributes)) s.setAttribute(k, a); s.boundingSphere = g.boundingSphere; return s; };
const REAR = 70;   // m: how far behind the car the mirrors show what grows there (rear())
const GROUND = /^(grass|grass2|grass3|fern|fern2|weed|twigs|roadStone|branches)$/;
export class VegPool {
  constructor(scene, lib, q, onAdd, cone = null) {
    Object.assign(this, { scene, lib, q, onAdd, cone });   // cone: the view budget (src/world/viewcone.js): tree bands shorter beside / behind the view
    this.chunks = new Map(); this.ref = new THREE.Vector3(1e9, 0, 0); this.from = this.ref.clone(); this.refT = 0; this.dirty = true;
    const o = q.occ || {};
    this.occ = { full: o.full ?? 2.6, cull: o.cull ?? 0, R: o.R ?? 0, ms: o.ms ?? 0, size: o.size || [0.6, 1.6], keep: o.keep ?? 15 };
    this.dirtyBlocks = new Set(); this.ids = 0; this.sw = { list: [], k: 0, i: 0, n: 0, t: -1e9, at: new THREE.Vector3(1e9, 0, 0), due: true };
    this.kinds = []; this.byKi = []; let imp = null;
    KIND.forEach((k, ki) => {
      const L = lib[k]; if (!L || !L.bands.length) return;
      const r = Math.max(L.size.x, L.size.z, L.size.y) * 0.6;
      const bands = L.bands.map((b, bi) => ({ ...b, last: bi === L.bands.length - 1, near: b.d !== Infinity, cap: 0, n: 0, meshes: [], mat: null, col: null, inst: null, id: null, sz: null, cand: null, back: null, thin: b.thin || 0, thinS: 1 }));
      const K = { k, ki, sp: spOf(k), r, cy: L.size.y * 0.5, H: L.size.y, D: Math.max(L.size.x, L.size.z), bands, layer: -1 };
      // Quest: ground cover past its first band thinned (q.groundThin of the instances dropped, the rest drawn a
      // little bigger so the cover reads the same at that distance); grass tufts are the biggest triangle share
      if (q.groundThin > 0 && GROUND.test(k) && bands.length > 1) for (const b of bands.slice(1)) { b.thin = Math.round(q.groundThin * 1000); b.thinS = 1 / Math.sqrt(1 - q.groundThin * 0.5); }
      const fb = bands[bands.length - 1], ip = !fb.near && fb.parts.find(p => p.imp && p.layer >= 0);
      if (!fb.near) bands.pop();   // the far band of every tree kind is the shared impostor band below
      if (ip) {
        K.layer = ip.layer; K.nearD = bands.length ? bands[bands.length - 1].d : 0;
        K.op = /snag/i.test(k) ? 0.2 : /birch/i.test(k) ? 0.55 : 0.85;   // crown opacity: dead / leafy / spruce
        if (!imp) imp = { k: 'impostors', ki: -1, r: 0, cy: 0, H: 0, D: 0, layer: -1, bands: [{ d: Infinity, last: true, near: false, parts: [ip], cap: 0, n: 0, meshes: [], mat: null, col: null, inst: null, blocks: new Map(), free: [], fill: 0, dead: 0 }] };
        imp.r = Math.max(imp.r, r);
      }
      if (!bands.length && K.layer < 0) return;
      K.fade = K.layer >= 0 || SOFT.test(k); K.direct = !K.fade && !bands.some(b => b.parts.some(p => p.shadow));
      if (K.fade) for (const b of bands) for (const p of b.parts) lodFade(p.mat);
      if (!K.direct) for (const b of bands) { b.cand = newList(); b.back = newList(); }   // the drawn list, and the one the running pass fills
      // farthest any instance is drawn by these bands; z0: from here to the end of a band its plants turn into the next band's
      K.reach = !bands.length ? -1 : K.layer >= 0 ? K.nearD / this.occ.size[0] * HYS : bands[bands.length - 1].d * (K.fade ? HYS : 1);
      K.sinks = k === 'cover' || k === 'litter' || !!bands[bands.length - 1]?.parts[0].ground;   // its shader takes it away at the end of the range
      bands.forEach((b, i) => { b.z0 = b.d * (i < bands.length - 1 ? 0.65 : 0.8); });
      this.kinds.push(K); this.byKi[ki] = K;
    });
    if (imp) { this.kinds.push(imp); this.impK = imp; this.far = imp.bands[0]; }
    // the forest the rays run through: the cells round the eye in one flat square, [crown cover, canopy top] each, some chunks wider
    // than the rays are long (rayR), so that it has to be laid again only every hundred metres or so (window(), gridPut())
    this.rayR = Math.max(this.occ.cull > 0 ? this.occ.R : 0, ...this.kinds.filter(K => K.layer >= 0).map(K => K.reach)) + 12;
    const wn = (2 * Math.ceil(this.rayR / CHUNK) + 1) * ON; this.win = { n: wn, x: 1e9, z: 1e9, a: new Float32Array(wn * wn * 2) };
    this.cover = this.kinds.filter(K => K.direct); this.coverD = Math.max(0, ...this.cover.map(K => K.reach));
    // The verge behind the car for the mirrors (rear()): ground cover, bushes, and what else stands there but the trees, in
    // bands of the pool's own, each in one plain shape: [kind, its band, from, to (m)]. Out of sight but for the mirrors' pass
    // (src/render/mirrors.js)
    const plain = this.kinds.filter(K => !K.direct && K.layer < 0 && K.k !== 'brush' && K !== imp).map(K => [K.k, K.bands.length - 1, 0, REAR]);
    this.rears = [['cover', 1, 0, 16], ['cover', 2, 16, 42], ['brush', 1, 0, REAR], ...plain].flatMap(([k, i, d0, d1]) => { const K = this.kinds.find(x => x.k === k), b = K?.bands[i]; return b ? [{ K, d0, d1, b: { ...b, cap: 0, n: 0, meshes: [], mat: null, parts: b.parts.map(p => ({ ...p, geo: sharing(p.geo) })) } }] : []; });
    for (const r of this.rears) (r.K.rears ??= []).push(r);
    this.pass = { on: false, list: [], i: 0, w: 0, done: 0, pos: new THREE.Vector3() }; this.last = new THREE.Vector3(1e9, 0, 0); this.lastT = 0;
    this.stats = { drawn: 0, sweepMs: 0, classMs: 0 }; this.ver = 0; this.cast = false;
    // warm-up: every band's meshes exist from the start (main.js's compileAsync sees them) and draw (count 0)
    // in the first 4 rendered frames (loading draws only every 16th frame: counted by onBeforeRender)
    this.warmFrames = 4; this.warmSeen = 0; this.warmAt = 0; this.warmCalls = 0;
    for (const K of this.kinds) for (const b of K.bands) this.ensure(K, b, 16);
    const m0 = this.kinds.find(K => K.bands[0]?.meshes.length)?.bands[0].meshes[0]; if (m0) m0.onBeforeRender = () => { this.warmSeen++; };
  }
  // world-space instance data for one chunk
  set(key, ox, oz, veg) {
    const per = [];
    veg.forEach((arr, ki) => {
      const K = this.byKi[ki];
      if (!arr) return; const n = arr.length / IREC, e = { ki, n, id: this.newIds(n), arr, ox, oz, M: new Float32Array(n * 16), C: new Float32Array(n * 3), G: new Float32Array(n * 2), P: new Float32Array(n * 3) }, { G, P } = e;
      for (let i = 0; i < n; i++) { const o = i * IREC; G[i * 2] = arr[o + 8] ?? 0.5; G[i * 2 + 1] = arr[o + 4]; P[i * 3] = arr[o] + ox; P[i * 3 + 1] = arr[o + 1] - 0.05; P[i * 3 + 2] = arr[o + 2] + oz; }
      if (K?.direct || K?.k === 'brush') cells(e); if (!K?.direct) { for (let i = 0; i < n; i++) write(e, i, K?.sp); e.done?.fill(1); }
      if (K?.direct && K.bands.some(b => b.thin)) { e.h = new Uint16Array(n); for (let i = 0; i < n; i++) e.h[i] = ((i * 2654435761) >>> 0) % 1000; }   // which ones a thinned band leaves out (h < thin)
      if (K?.fade) { const b0 = K.layer >= 0 ? IMP : HID; e.bd = new Uint8Array(n).fill(b0); e.pb = new Uint8Array(n).fill(b0); e.ts = new Float32Array(n); }   // band, band before, time of the switch (0: long ago)
      if (K?.layer >= 0) {
        e.th = new Float32Array(n);   // impostor layer fraction: 0 kept at every distance, 0.05..0.45 thinned (per-tree distance, veg.js FARFADE)
        for (let i = 0; i < n; i++) if (K.H * G[i * 2 + 1] < THIN_H) {
          const h = Math.imul(Math.round(P[i * 3] * 4) ^ 0x2f6b, 73856093) ^ Math.imul(Math.round(P[i * 3 + 2] * 4) ^ 0x51ad, 19349663);
          if (h & 1) e.th[i] = 0.05 + 0.4 * (((h >>> 8) & 1023) / 1023);
        }
      }
      per.push(e);
    });
    const old = this.chunks.get(key);
    if (old) {   // the same chunk at another LOD: the same trees (matched by position) keep their occlusion / fade state
      const was = new Map(), first = e => (e.th ? IMP : HID);   // most are still as set above: nothing to hand on
      for (const e of old.per) if (e.bd) for (let i = 0, b0 = first(e); i < e.n; i++) if (e.bd[i] !== b0 || e.pb[i] !== b0 || e.ts[i] > 0) was.set(pkey(e.P[i * 3], e.P[i * 3 + 2]) * 64 + e.ki, [e, i]);
      if (was.size) for (const e of per) if (e.bd) for (let i = 0; i < e.n; i++) {
        const w = was.get(pkey(e.P[i * 3], e.P[i * 3 + 2]) * 64 + e.ki); if (!w) continue; const [o, j] = w;
        e.bd[i] = o.bd[j]; e.pb[i] = o.pb[j]; e.ts[i] = o.ts[j]; if (e.bd[i] < IMP) e.near = true;
      }
      for (const e of old.per) e.next = per.find(x => x.ki === e.ki);   // a running pass goes on with the new one
      this.remove(key);
    }
    const c = { cx: ox + 64, cz: oz + 64, per, g: this.gridOf(ox, oz, per) }; this.chunks.set(key, c); this.dirty = this.sw.due = true; this.casters(ox + 64, oz + 64);
    if (c.g) this.gridPut(c, c.g);
    if (this.far) this.farAdd(key, per);
  }
  // numbers for n instances, never given twice: by them put() knows what a slot of a band's buffers holds
  newIds(n) { const id = this.ids; this.ids += n; return id; }
  // look.js CasterSets rebuilds when ver changes: once the plants of a chunk near enough to cast into the shadow maps are
  // in the drawn lists, at the end of the next pass (a row of chunks arriving 600 m away changes nothing there)
  casters(x, z) { if ((x - this.ref.x) ** 2 + (z - this.ref.z) ** 2 < 320 * 320) this.cast = true; }
  // Tilt instance id { k: chunk, ki: kind, i } by angle a (rad) about its foot, falling toward (dx, dz); a = 0 stands it up.
  lean({ k, ki, i }, dx, dz, a) {
    const e = this.chunks.get(k)?.per.find(p => p.ki === ki); if (!e || i >= e.n) return;
    const M0 = (e.up = e.up || new Map()), at = i * 16;
    if (!M0.has(i)) M0.set(i, e.M.slice(at, at + 16));
    _m.fromArray(M0.get(i)); _v.setFromMatrixPosition(_m);
    if (a > 0) _m.premultiply(_pm.makeRotationAxis(_s.set(dz, 0, -dx).normalize(), a)).setPosition(_v);
    _m.toArray(e.M, at); e.id = this.newIds(e.n);
    if (e.blk) { const b = this.far, o = (e.blk.o + e.fo + i) * 16; b.mat.array.set(e.M.subarray(at, at + 16), o); b.mat.addUpdateRange(o, 16); b.mat.needsUpdate = true; }
  }
  remove(key) {
    const c = this.chunks.get(key); if (!c) return;
    this.chunks.delete(key); if (c.g) this.gridPut(c, null); for (const e of c.per) e.gone = true;
    this.dirty = this.sw.due = true; this.casters(c.cx, c.cz);
    if (this.far) this.farRemove(key);
  }
  // ---- occlusion grid: crown cover and canopy top of the tall trees, per 4 m cell of a chunk
  gridOf(ox, oz, per) {
    let g = null;
    for (const e of per) {
      const K = this.byKi[e.ki]; if (!K || K.layer < 0) continue;
      if (!g) { g = new Float32Array(ON * ON * 2); for (let c = 1; c < g.length; c += 2) g[c] = -1e9; }
      const w = K.D * K.op / (OC * OC);
      for (let i = 0; i < e.n; i++) {
        const a = Math.min(ON - 1, Math.max(0, Math.floor((e.P[i * 3] - ox) / OC))), b = Math.min(ON - 1, Math.max(0, Math.floor((e.P[i * 3 + 2] - oz) / OC))), c = (b * ON + a) * 2, sc = e.G[i * 2 + 1];
        g[c] += w * sc; g[c + 1] = Math.max(g[c + 1], e.P[i * 3 + 1] + K.H * sc);
      }
    }
    return g;
  }
  // chunk c's cells into the square round the eye, if it lies in it (g null: it is gone)
  gridPut(c, g) {
    const W = this.win, x = (c.cx - 64 - W.x) / OC, z = (c.cz - 64 - W.z) / OC; if (x < 0 || z < 0 || x >= W.n || z >= W.n) return;
    for (let j = 0; j < ON; j++) for (let i = 0, o = ((z + j) * W.n + x) * 2, k = j * ON * 2; i < ON * 2; i++) W.a[o + i] = g ? g[k + i] : 0;
  }
  // the square holds every cell a ray from pos can pass
  window(pos) {
    const W = this.win, r = this.rayR, m = W.n * OC; if (pos.x - r >= W.x && pos.x + r < W.x + m && pos.z - r >= W.z && pos.z + r < W.z + m) return;
    const h = (W.n / ON - 1) / 2; W.x = (Math.floor(pos.x / CHUNK) - h) * CHUNK; W.z = (Math.floor(pos.z / CHUNK) - h) * CHUNK; W.a.fill(0);
    for (const c of this.chunks.values()) if (c.g) this.gridPut(c, c.g);
  }
  // optical depth of the forest along the segment from the eye R[0..2] to R[3..5], stopping R[6] m short of the target
  // (its own crown) and as soon as it reaches R[7]. The least of it and R[8] so far stays in R[8]
  ray(cone) {
    const { a, n, x, z } = this.win, py = R[1], dx = R[3] - R[0], dz = R[5] - R[2], L = Math.sqrt(dx * dx + dz * dz), end = L - R[6], tMax = Math.min(R[7], R[8]);
    const ax = (R[0] - x) / OC, az = (R[2] - z) / OC, bx = dx / L / OC, bz = dz / L / OC, by = (R[4] - py) / L, k = cone ? 1 / CONE : 1e3;   // cells and metres of height per metre along the ray
    let tau = 0;
    for (let s = 3, st = 2; s < end && tau < tMax; s += st) {
      if (s > 40) st = 4;
      const c = (((az + bz * s) | 0) * n + ((ax + bx * s) | 0)) * 2, u = (a[c + 1] - py - by * s) * k;
      tau += a[c] * st * 0.5 * (1 + Math.abs(u) - Math.abs(u - 1));   // u held between 0 and 1, without a branch: which way it goes is anyone's guess, step by step
    }
    if (tau < R[8]) R[8] = tau;
  }
  // smallest optical depth over the rays to the tree (its middle axis, both crown edges), into R[8]: a tree is hidden only if
  // no part of it is seen. Done as soon as it is under R[9] (the common case, front rows: the first ray)
  //  tip: the first ray to the very top, crowns as cones (for culling: a tip seen over the trees in front keeps the tree); else near
  //  the top. (A ray to any lower point of the axis passes the same cells deeper under the canopy: it never finds less)
  occTau(pos, e, i, K, tip) {
    const tx = e.P[i * 3], ty = e.P[i * 3 + 1], tz = e.P[i * 3 + 2], sc = e.G[i * 2 + 1], H = K.H * sc, rc = K.D * 0.4 * sc;
    R[0] = pos.x; R[1] = pos.y; R[2] = pos.z; R[3] = tx; R[5] = tz; R[6] = rc + 1.5; R[8] = tip ? 1e9 : R[7];
    R[4] = ty + H * (tip ? 0.97 : 0.85); this.ray(tip); if (R[8] < R[9]) return;
    const dx = tx - pos.x, dz = tz - pos.z, l = Math.sqrt(dx * dx + dz * dz) || 1, ox = -dz / l * rc, oz = dx / l * rc;
    R[4] = ty + H * 0.5; R[3] = tx + ox; R[5] = tz + oz; this.ray(tip); if (R[8] < R[9]) return;
    R[3] = tx - ox; R[5] = tz - oz; this.ray(tip);
  }
  // culling threshold for a tree: hysteresis (enter at 1.1 x occ.cull, leave at 0.8 x); 1.5 x when its tip is above
  // the eye (it would stand against the sky or a far slope if the forest in front were thinner than estimated)
  cullLim(pos, e, i, K, hid) { const top = e.P[i * 3 + 1] + K.H * e.G[i * 2 + 1]; return this.occ.cull * (hid ? 0.8 : 1.1) * (top > pos.y ? 1.5 : 1); }
  // move a tree to band b, crossfading from the one it is in; a fade in progress is finished first (false)
  setBand(e, i, b) {
    if (e.bd[i] === b) return true;
    if (!this.jump && this.fading(e, i)) { this.again = true; return false; }
    e.pb[i] = e.bd[i]; e.bd[i] = b; e.ts[i] = this.jump ? 0 : this.tsw;
    const B = e.blk; if (!B) return true;
    const k = B.o + e.fo + i; this.far.inst.array[k * 2 + 1] = this.farCode(e, i);
    if (k < B.d0) B.d0 = k; if (k > B.d1) B.d1 = k; this.dirtyBlocks.add(B); return true;
  }
  fading(e, i) { return e.ts[i] > 0 && this.now - e.ts[i] < FADE_T; }
  // the impostor's aInst.y (veg.js): 1 drawn, 0.5 a model draws the tree, 0 hidden, +-(1000 + ts) fading in / out
  farCode(e, i) { const b = e.bd[i], t = e.ts[i]; return b === IMP ? (t > 0 ? 1000 + t : 1) : t > 0 && e.pb[i] === IMP ? -(1000 + t) : b === HID ? 0 : 0.5; }
  // ---- shared impostor band: one block per chunk holding every tree kind's instances
  farAdd(key, per) {
    const b = this.far, ents = per.filter(e => this.byKi[e.ki]?.layer >= 0); let n = 0;
    for (const e of ents) { e.fo = n; n += e.n; }
    if (!n) return;
    let o = -1;
    for (let j = 0; j < b.free.length; j++) { const f = b.free[j]; if (f[1] >= n) { o = f[0]; f[0] += n; f[1] -= n; if (!f[1]) b.free.splice(j, 1); b.dead -= n; break; } }
    if (o < 0) { this.ensure(this.impK, b, b.fill + n); o = b.fill; b.fill += n; }
    const B = { o, n, ents, x: 0, y: 0, z: 0, r: 0, d0: Infinity, d1: -1 };
    this.farWrite(B);
    // the ball round its trees (look.js skips whole chunks by it)
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const { P } of ents) for (let i = 0; i < P.length; i++) { const k = i % 3, v = P[i]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    Object.assign(B, { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.1 });
    for (const e of ents) e.blk = B;
    b.blocks.set(key, B);
    this.farMark(b, o, n);
  }
  farWrite(B) {
    const b = this.far, L = b.inst.array;
    for (const e of B.ents) {
      const o = B.o + e.fo, layer = this.byKi[e.ki].layer;
      b.mat.array.set(e.M, o * 16); b.col.array.set(e.C, o * 3);
      for (let i = 0; i < e.n; i++) { L[(o + i) * 2] = layer + e.th[i]; L[(o + i) * 2 + 1] = this.farCode(e, i); }
    }
  }
  farRemove(key) {
    const b = this.far, B = b.blocks.get(key); if (!B) return;
    b.blocks.delete(key); this.dirtyBlocks.delete(B);
    for (const e of B.ents) e.blk = null;
    const M = b.mat.array; for (let i = B.o; i < B.o + B.n; i++) M[i * 16 + 15] = 0;   // dead slot: the impostor shader drops it
    b.free.push([B.o, B.n]); b.dead += B.n;
    // free blocks at the tail lower the high-water mark
    b.free.sort((x, y) => x[0] - y[0]);
    while (b.free.length && b.free[b.free.length - 1][0] + b.free[b.free.length - 1][1] === b.fill) { const f = b.free.pop(); b.fill = f[0]; b.dead -= f[1]; }
    // merge neighbouring free blocks (fewer, bigger holes)
    for (let j = b.free.length - 1; j > 0; j--) { const a = b.free[j - 1], c = b.free[j]; if (a[0] + a[1] === c[0]) { a[1] += c[1]; b.free.splice(j, 1); } }
    if (b.dead > 4096 && b.dead > b.fill * 0.5) { this.farCompact(); return; }
    this.farMark(b, B.o, B.n, true);
  }
  farCompact() {   // rare: repack the live blocks (one upload of them all)
    const b = this.far; let o = 0;
    for (const B of b.blocks.values()) { B.o = o; this.farWrite(B); o += B.n; }
    b.fill = o; b.free.length = 0; b.dead = 0; this.dirtyBlocks.clear();
    for (const [a, sz] of [[b.mat, 16], [b.col, 3], [b.inst, 2]]) { a.clearUpdateRanges(); a.addUpdateRange(0, o * sz); a.needsUpdate = true; }
    this.farCount(b);
  }
  farMark(b, o, n, matOnly = false) {
    for (const [a, sz] of matOnly ? [[b.mat, 16]] : [[b.mat, 16], [b.col, 3], [b.inst, 2]]) {
      a.addUpdateRange(o * sz, n * sz); a.needsUpdate = true;   // only this block goes to the GPU
    }
    this.farCount(b);
  }
  farCount(b) { for (const m of b.meshes) { m.count = b.fill; m.visible = b.fill > 0 || this.warmFrames > 0; } }
  ensure(K, b, n) {
    if (n <= b.cap) return;
    // grown buffers keep their contents (the far band is filled incrementally); a new attribute uploads whole
    const cap = Math.max(16, Math.ceil(n * 1.4)), mat = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16), col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3), inst = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    if (b.mat) { mat.array.set(b.mat.array); col.array.set(b.col.array); inst.array.set(b.inst.array); }
    mat.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage); inst.setUsage(THREE.DynamicDrawUsage);
    if (b !== this.far) { const id = new Float64Array(cap).fill(-1), sz = new Float64Array(cap); if (b.id) { id.set(b.id); sz.set(b.sz); } b.id = id; b.sz = sz; }   // what each slot holds: put()
    b.lo = 1e9; b.hi = -1;
    const seen = b.meshes[0]?.onBeforeRender;   // (the warm-up counts the draws of one mesh: the one that takes its place goes on counting)
    for (const m of b.meshes) { this.scene.remove(m); m.dispose(); }
    b.meshes = b.parts.map(p => {
      const g = p.geo; g.setAttribute('aInst', inst);
      const im = new THREE.InstancedMesh(g, p.mat, cap); im.instanceMatrix = mat; im.instanceColor = col; im.count = b.near ? 0 : b.fill; im.frustumCulled = false; im.visible = im.count > 0 || this.warmFrames > 0;
      im.castShadow = !!p.shadow && this.q.shadows > 0; im.receiveShadow = true; if (p.depthMat) im.customDepthMaterial = p.depthMat;
      im.matrixAutoUpdate = false; this.scene.add(im); this.onAdd?.(im); return im;
    });
    if (seen) b.meshes[0].onBeforeRender = seen;
    Object.assign(b, { cap, mat, col, inst }); this.meshVer = (this.meshVer || 0) + 1;
    if (b === this.far) this.dirtyBlocks.clear();   // the new attribute uploads whole
  }
  // The stage is loaded: room for what the drive will need, so no buffer has to grow (a new one goes to the GPU whole, megabytes in one frame).
  // The far trees of a whole stage came to 2.2 .. 3 x those of its start (tools/tests/motion.cjs, seven stages); ensure adds 1.4 x to this
  reserve() { for (const K of this.kinds) for (const b of K.bands) this.ensure(K, b, b === this.far ? (b.fill ? Math.ceil(b.fill * 2.2) + 1000 : 0) : Math.max(48, b.n * 2)); }
  // Sorting pass over what is not ground cover: the chunk entries within reach of their kind's bands, a share of the work
  // per frame. A switch it finds starts its crossfade when the pass ends and the lists are drawn (tsw), not before.
  begin(pos) {
    this.window(pos); const P = this.pass, L = P.list; P.on = true; P.i = P.done = P.w = L.length = 0; P.pos.copy(pos); this.again = false; P.cast = this.cast; this.cast = false;
    for (const K of this.kinds) for (const b of K.bands) if (b.back) b.back.n = 0;
    for (const c of this.chunks.values()) {
      const dx = Math.max(0, Math.abs(c.cx - pos.x) - 64), dz = Math.max(0, Math.abs(c.cz - pos.z) - 64), d = Math.sqrt(dx * dx + dz * dz);
      for (const e of c.per) {
        const K = this.byKi[e.ki]; if (!K || K.direct) continue;
        if (d > K.reach + 12) {   // all of it past its near bands: what is still in one (after a jump) goes back to the far state
          if (e.near) { e.near = false; for (let i = 0; i < e.n; i++) if (e.bd[i] < IMP && !this.setBand(e, i, K.layer >= 0 ? IMP : HID)) e.near = true; }   // one still in a crossfade: next pass
          continue;
        }
        L.push(e); P.w += e.w = e.n * (K.layer >= 0 && d < 60 ? 8 : 1);   // near trees: rays through the forest
      }
    }
  }
  step(share) {
    const P = this.pass, L = P.list, stop = P.done + P.w * share;
    while (P.i < L.length && P.done < stop) { let e = L[P.i++]; P.done += e.w; while (e.next) e = e.next; if (!e.gone) this.sort(P.pos, e); }
    if (P.i < L.length) return;
    P.on = false; L.length = 0; this.sw.due = true; IMPREF.value.copy(P.pos);   // the impostor shader hides what the near bands now draw
    for (const K of this.kinds) for (const b of K.bands) if (b.back) { const c = b.cand; b.cand = b.back; b.back = c; }
    if (P.cast) this.ver++;
  }
  sort(pos, e) {
    const K = this.byKi[e.ki], B = K.bands, nb = B.length, tree = K.layer >= 0, O = this.occ, cull = O.cull > 0 ? O.cull : Infinity, tMax = cull < Infinity ? cull : O.full, P = e.P;
    if (K.fade) e.near = true;
    for (let i = 0; i < e.n; i++) {
      const dx = P[i * 3] - pos.x, dz = P[i * 3 + 2] - pos.z, d = Math.sqrt(dx * dx + dz * dz);
      if (tree) { this.tree(pos, e, i, K, d, nb, cull, tMax, this.cone ? this.cone.vegK(dx, dz) : 1); continue; }
      let w = 0;
      if (K.fade) { const cur = e.bd[i]; while (w < nb && d > B[w].d * (cur <= w ? HYS : 1 / HYS)) w++; this.setBand(e, i, w < nb ? w : HID); this.list(e, i, B); }
      else { while (w < nb && d > B[w].d) w++; if (w < nb) add(B[w].back, e, i, 0); }
    }
  }
  // the band that draws instance i (also the shadow casters, look.js), and, while the crossfade runs, the one it is leaving (drawn only)
  list(e, i, B) {
    const b = e.bd[i], p = e.pb[i], f = this.fading(e, i);
    if (b < IMP) add(B[b].back, e, i, f ? -(1000 + e.ts[i]) : 0);
    if (f && p < IMP) add(B[p].back, e, i, 1000 + e.ts[i]);
  }
  // one tree: model band / impostor / hidden by distance and occlusion
  //  - within occ.keep m: always the model, never occlusion-tested (near trees must not switch)
  //  - vk: view budget (1 ahead, up to 1.6 beside / 2 behind): every band distance of the tree is divided by it
  tree(pos, e, i, K, d, nb, cull, tMax, vk = 1) {
    const O = this.occ, B = K.bands, k = vk * Math.min(O.size[1], Math.max(O.size[0], HREF / (K.H * e.G[i * 2 + 1])));   // screen size: tall trees keep their model further out
    const cur = e.bd[i], isM = cur < IMP, hys = isM ? HYS : 1 / HYS, Dimp = K.nearD / k * hys;
    let want = cur === HID ? HID : IMP;   // past the model bands the sweep decides what is hidden
    if (nb && d <= Dimp) {
      want = 0;
      if (d > O.keep * hys) {   // occluded (behind the first rows)?
        const thr = isM ? O.full * 1.3 : O.full, cl = cull < Infinity ? this.cullLim(pos, e, i, K, cur === HID) : Infinity;
        R[9] = thr; R[7] = Math.max(cl < Infinity ? cl : tMax, thr); this.occTau(pos, e, i, K, false);
        if (R[8] >= cl) { R[9] = R[7] = cl; this.occTau(pos, e, i, K, true); }   // culled only if the tip is hidden too
        if (R[8] >= thr) want = R[8] >= cl ? HID : IMP;
      }
      if (want < IMP) while (want < nb - 1 && d > B[want].d / k * (cur <= want ? HYS : 1 / HYS)) want++;
    }
    this.setBand(e, i, want);
    this.list(e, i, B);
  }
  // far impostors: forest occlusion re-tested a slice at a time (occ.ms per frame), all round once every ROUND s while the eye
  // moves or the forest changes; near trees belong to the sorting pass
  sweep(pos) {
    const O = this.occ, sw = this.sw, t0 = performance.now(); if (!(O.cull > 0) || !O.R || !this.far) return;
    if (sw.k >= sw.list.length) {
      this.stats.sweepMs = 0; if (t0 - sw.t < ROUND * 1000 || (!sw.due && pos.distanceToSquared(sw.at) < 1e-6)) return;
      sw.t = t0; sw.at.copy(pos); sw.due = false; sw.k = sw.i = sw.list.length = 0;
      for (const c of this.chunks.values()) { const dx = c.cx - pos.x, dz = c.cz - pos.z; if (dx * dx + dz * dz < (O.R + 91) ** 2) for (const e of c.per) if (e.bd && e.blk) sw.list.push(e); }
    }
    this.window(pos); const R2 = O.R * O.R;
    while (sw.k < sw.list.length) {
      const e = sw.list[sw.k], K = this.byKi[e.ki], P = e.P;
      if (e.blk) for (; sw.i < e.n; sw.i++) {
        const i = sw.i, b = e.bd[i]; if (b < IMP) continue;
        const dx = P[i * 3] - pos.x, dz = P[i * 3 + 2] - pos.z; let to = IMP;   // past the sweep radius: drawn (faded in, never popped)
        const near = dx * dx + dz * dz <= R2;
        if (near) { const lim = this.cullLim(pos, e, i, K, b === HID); R[9] = R[7] = lim; this.occTau(pos, e, i, K, true); if (R[8] >= lim) to = HID; }
        if (!this.setBand(e, i, to)) sw.due = true;   // (still in its last crossfade: again)
        if (near && (++sw.n & 7) === 0 && performance.now() - t0 > O.ms) { sw.i++; this.stats.sweepMs = performance.now() - t0; return; }
      }
      sw.k++; sw.i = 0;
    }
    this.stats.sweepMs = performance.now() - t0;
  }
  flushVis() {
    if (!this.dirtyBlocks.size) return;
    const a = this.far.inst;
    for (const B of this.dirtyBlocks) { if (B.d1 >= B.d0) a.addUpdateRange(B.d0 * 2, (B.d1 - B.d0 + 1) * 2); B.d0 = Infinity; B.d1 = -1; }
    a.needsUpdate = true; this.dirtyBlocks.clear();
  }
  upload(b, n) {
    if (!b.mat) return;
    for (const m of b.meshes) { m.count = n; m.visible = n > 0 || this.warmFrames > 0; }
    if (b.hi >= 0) { send(b.mat, b.lo, b.hi); send(b.col, b.lo, b.hi); send(b.inst, b.lo, b.hi); b.lo = 1e9; b.hi = -1; }
  }
  // for the profile panel (main.js, F3): trees drawn as a model, as an impostor, not at all
  counts() { const n = [0, 0, 0]; for (const c of this.chunks.values()) for (const e of c.per) if (e.th) for (const b of e.bd) n[b === HID ? 2 : b === IMP ? 1 : 0]++; return n; }
  // one instance into the draw list of band b, at size s. A slot that holds just that from the frame before is left alone;
  // lo, hi: the first and the last one written
  put(K, b, e, i, s, code) {
    if (b.n >= b.cap) this.ensure(K, b, b.n + 1);
    const n = b.n++, I = b.inst.array, id = e.id + i, other = b.id[n] !== id; if (!other && b.sz[n] === s && I[n * 2 + 1] === Math.fround(code)) return;
    const M = b.mat.array, S = e.M, o = i * 16, m = n * 16;   // plain copies: subarray() views here were ~1k short-lived objects per frame
    M[m] = S[o] * s; M[m + 1] = S[o + 1] * s; M[m + 2] = S[o + 2] * s; M[m + 4] = S[o + 4] * s; M[m + 5] = S[o + 5] * s; M[m + 6] = S[o + 6] * s; M[m + 8] = S[o + 8] * s; M[m + 9] = S[o + 9] * s; M[m + 10] = S[o + 10] * s;
    M[m + 12] = S[o + 12]; M[m + 13] = S[o + 13]; M[m + 14] = S[o + 14]; M[m + 15] = 1; b.sz[n] = s; I[n * 2 + 1] = code;   // aInst.y: LOD crossfade code (0: plain)
    if (other) { const C = b.col.array, c = e.C; b.id[n] = id; C[n * 3] = c[i * 3]; C[n * 3 + 1] = c[i * 3 + 1]; C[n * 3 + 2] = c[i * 3 + 2]; I[n * 2] = e.G[i * 2]; }
    if (n < b.lo) b.lo = n; b.hi = Math.max(b.hi, n);
  }
  inView(e, i, K, pos) {
    const P = e.P, sc = e.G[i * 2 + 1], x = P[i * 3], y = P[i * 3 + 1] + K.cy * sc, z = P[i * 3 + 2], dx = x - pos.x, dy = y - pos.y, dz = z - pos.z, r = -(K.r * sc + 2);
    if (dx * dx + dy * dy + dz * dz <= 64) return true;
    for (let k = 0; k < 24; k += 4) if (F[k] * x + F[k + 1] * y + F[k + 2] * z + F[k + 3] < r) return false;
    return true;
  }
  // ground cover of one chunk entry, by its distance now
  gather(e, K, pos) {
    const B = K.bands, last = B.length - 1, P = e.P, x = pos.x, z = pos.z, R2 = K.reach * K.reach, h = e.h;
    for (let k = 0; k < CN * CN; k++) {
      const j0 = e.at[k], j1 = e.at[k + 1]; if (j0 === j1) continue;
      const mx = e.ox + ((k % CN) + 0.5) * CG, mz = e.oz + (Math.floor(k / CN) + 0.5) * CG, cx = Math.max(0, Math.abs(mx - x) - CG / 2), cz = Math.max(0, Math.abs(mz - z) - CG / 2), c2 = cx * cx + cz * cz; if (c2 >= R2) continue;
      if (!e.done[k]) { e.done[k] = 1; for (let j = j0; j < j1; j++) write(e, e.ord[j], null); }
      const half = CG * 0.71 + (e.hi[k] - e.lo[k]) / 2, deep = inside(mx, (e.lo[k] + e.hi[k]) / 2, mz); if (c2 > 64 && deep < -(half + K.r * 2 + 2)) continue;
      const all = deep >= half;   // the whole cell is in view: so is every plant of it
      for (let j = j0; j < j1; j++) {
        const i = e.ord[j], dx = P[i * 3] - x, dz = P[i * 3 + 2] - z, d2 = dx * dx + dz * dz; if (d2 >= R2) continue;
        const d = Math.sqrt(d2); let bi = 0; while (bi < last && d > B[bi].d) bi++;
        const b = B[bi]; if (h && h[i] < b.thin) continue;
        let s = b.thinS;   // a thinned band draws what it keeps a little bigger
        if (d > b.z0 && !(bi === last && K.sinks)) {
          const t = smooth01((d - b.z0) / (b.d - b.z0)), nx = B[bi + 1];
          s = nx && !(h && h[i] < nx.thin) ? s + (nx.thinS - s) * t : s * (1 - t); if (s < 0.04) continue;
        }
        if (all || this.inView(e, i, K, pos)) this.put(K, b, e, i, s, 0);
      }
    }
  }
  // the verge behind the car at (x, z) that drives toward (fx, fz): a wedge as wide as the mirrors see
  rear(x, z, fx, fz) {
    V[0] = x; V[1] = z; V[2] = fx; V[3] = fz; for (const r of this.rears) r.b.n = 0;
    for (const c of this.chunks.values()) { if (Math.abs(c.cx - x) > 64 + REAR || Math.abs(c.cz - z) > 64 + REAR) continue;
      for (const e of c.per) { const K = this.byKi[e.ki]; if (!K?.rears) continue;
        if (!e.at) { for (const r of K.rears) for (let i = 0; i < e.n; i++) this.rearPut(r, e, i); continue; }   // (a few to a chunk)
        const reach = K.rears.at(-1).d1 + CG * 0.71;
        for (let k = 0; k < CN * CN; k++) {
          const j0 = e.at[k], j1 = e.at[k + 1]; if (j0 === j1) continue;
          const mx = e.ox + ((k % CN) + 0.5) * CG - x, mz = e.oz + (Math.floor(k / CN) + 0.5) * CG - z; if (mx * fx + mz * fz > CG * 0.71 || mx * mx + mz * mz > reach * reach) continue;
          if (!e.done[k]) { e.done[k] = 1; for (let j = j0; j < j1; j++) write(e, e.ord[j], null); }
          for (const r of K.rears) for (let j = j0; j < j1; j++) this.rearPut(r, e, e.ord[j]);
        }
      }
    }
    for (const { b } of this.rears) { this.upload(b, b.n); for (const m of b.meshes) m.visible = false; }
  }
  rearPut({ K, d0, d1, b }, e, i) {
    const fx = V[2], fz = V[3], dx = e.P[i * 3] - V[0], dz = e.P[i * 3 + 2] - V[1], back = -(dx * fx + dz * fz), d = Math.sqrt(dx * dx + dz * dz);
    if (back < -1 || d < d0 || d >= d1 || Math.abs(dx * fz - dz * fx) > 4 + back || (e.h && e.h[i] < b.thin)) return;
    this.put(K, b, e, i, b.thinS * (b.last ? 1 - smooth01((d / d1 - 0.75) * 4) : 1), 0);
  }
  update(camera) {
    camera.updateMatrixWorld(); const pos = _pos.setFromMatrixPosition(camera.matrixWorld), now = performance.now(), P = this.pass;
    this.now = this.tsw = LODT.value = now / 1000;
    const moved = pos.distanceToSquared(this.from); this.jump = moved > 900;   // another place (start, reset, camera change): no crossfades
    const go = _v.subVectors(pos, this.last), dt = Math.min(0.05, (now - this.lastT) / 1000); if (go.lengthSq() > 25) go.set(0, 0, 0); this.last.copy(pos); this.lastT = now;
    if (this.jump || (!P.on && (this.dirty || moved > 9 || (this.again && now - this.refT > FADE_T * 1000)))) {
      // sorted for where the car will be when the pass ends; the next one is due 3 m from where this one began (measured from the
      // place ahead it came twice as late, and twice as many trees changed, drawn double for the crossfade, in one frame)
      this.from.copy(pos); this.ref.copy(pos).addScaledVector(go, this.jump ? 0 : PASS); this.refT = now; this.dirty = false; P.left = this.jump ? 1 : PASS; this.begin(this.ref);
    }
    if (P.on) { this.tsw = this.now + --P.left * dt; this.step(P.left > 0 ? 1 / PASS : 1); this.stats.classMs = performance.now() - now; this.tsw = this.now; }
    if (!this.jump) this.sweep(pos);
    this.flushVis();
    // widened frustum (fov x1.35 + 8 m behind) for the near bands
    const pc = _pc.copy(camera.projectionMatrix); pc.elements[0] /= 1.45; pc.elements[5] /= 1.45;
    _f.setFromProjectionMatrix(_pm.multiplyMatrices(pc, camera.matrixWorldInverse)); for (let k = 0; k < 6; k++) { const { normal: v, constant } = _f.planes[k]; F[k * 4] = v.x; F[k * 4 + 1] = v.y; F[k * 4 + 2] = v.z; F[k * 4 + 3] = constant; }
    let drawn = 0;
    for (const K of this.kinds) for (const b of K.bands) if (b.near) b.n = 0;
    for (const c of this.chunks.values()) {
      const dx = Math.max(0, Math.abs(c.cx - pos.x) - 64), dz = Math.max(0, Math.abs(c.cz - pos.z) - 64), d2 = dx * dx + dz * dz; if (d2 > this.coverD * this.coverD) continue;
      for (const e of c.per) { const K = this.byKi[e.ki]; if (K?.direct && d2 < K.reach * K.reach) this.gather(e, K, pos); }
    }
    for (const K of this.kinds) for (const b of K.bands) {
      if (!b.near) { drawn += b.meshes[0]?.count || 0; continue; }
      const L = b.cand, end = !K.fade && b.last;
      if (L) for (let j = 0; j < L.n; j++) {
        const e = L.e[j], i = L.i[j]; let code = L.c[j], s = 1;
        if (code !== 0 && this.now - (Math.abs(code) - 1000) >= FADE_T) { if (code > 0) continue; code = 0; }   // the crossfade is over: the old copy is not drawn
        if (!this.inView(e, i, K, pos)) continue;
        if (end) { const dx = e.P[i * 3] - pos.x, dz = e.P[i * 3 + 2] - pos.z, d = Math.sqrt(dx * dx + dz * dz); if (d > b.z0) { s = 1 - smooth01((d - b.z0) / (b.d * 0.96 - b.z0)); if (s < 0.04) continue; } }
        this.put(K, b, e, i, s, code);
      }
      if (b.mat) this.upload(b, b.n); drawn += b.n;
    }
    this.stats.drawn = drawn;
    if (this.warmFrames > 0 && (this.warmSeen > this.warmAt || ++this.warmCalls > 600)) {
      this.warmAt = this.warmSeen; if (--this.warmFrames === 0) for (const K of this.kinds) for (const b of K.bands) for (const m of b.meshes) m.visible = m.count > 0; }
  }
}
