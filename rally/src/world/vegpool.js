// Vegetation instancing across all live chunks, LOD chosen per instance (not per chunk):
//  - every chunk registers its instance lists (world matrices precomputed once)
//  - per KIND and distance band one InstancedMesh per part, shared instance buffers, drawn once
//    for the whole world (draw calls = kinds x bands x parts, independent of chunk count)
//  - near-band membership is recomputed when the camera has moved 3 m or a chunk came / went; near
//    bands are frustum-culled every frame (widened frustum, so head turns in VR never show holes)
//  - impostors: ONE far band for every tree kind (src/render/veg.js texture-array impostor, layer per kind), in
//    per-chunk blocks: a chunk arriving writes (and uploads) only its block, a chunk leaving frees its block.
//    Per instance aInst = (layer, visibility): 1 drawn, 0.5 drawn by a near band (the model), 0 hidden behind
//    the forest. Only visibility changes as the camera moves (small ranged uploads), never the matrices.
//  - forest occlusion (docs/VISUALS.md technique table): a 4 m grid per chunk holds the crown cover (sum of
//    crown widths x opacity / cell area) and the canopy top of the tall trees. Rays from the eye to a tree
//    (crown middle, top, both crown edges) add up that cover where they pass under the canopy top: the optical
//    depth tau ~ the number of tree rows in front of it. Close trees with tau < occ.full keep their models (the
//    first rows seen from the road, whatever their distance to it); tau up to occ.cull -> impostor; beyond
//    (Quest) -> not drawn at all. Clearings, gaps, downhill views and ridges have no cover on the ray (or the
//    ray passes over the canopy top), so the trees there stay. Far impostors are re-tested in a time-sliced
//    sweep (occ.ms per frame) out to occ.R; near ones on every reclassification.
//  - band distances scale with the tree's height (screen size): a 25 m spruce keeps its model further out
//    than a 5 m pole.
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
const _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(), _pos = new THREE.Vector3(), _pc = new THREE.Matrix4();
const OC = 4, ON = CHUNK / OC;                         // occlusion grid: 4 m cells, 32 x 32 per chunk
const gkey = (cx, cz) => (cx + 4096) * 8192 + (cz + 4096);
const HREF = 14;                                       // m: tree height the band distances are tuned for
const IMP = 100, HID = 101;                             // tree bands past the model bands 0, 1 ...: impostor, hidden
const HYS = 1.025;                                       // a tree leaves a band this factor past its distance and enters it this factor inside
const CONE = 6;                                          // m: crowns are cones: a ray this far under the canopy top meets the full cover
const pkey = (x, z) => (Math.round(x * 8) + 5e6) * 1e7 + (Math.round(z * 8) + 5e6);   // a tree's identity across chunk LODs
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
const GROUND = /^(grass|grass2|grass3|fern|fern2|weed|twigs|roadStone|branches)$/;
export class VegPool {
  constructor(scene, lib, q, onAdd, cone = null) {
    Object.assign(this, { scene, lib, q, onAdd, cone });   // cone: the view budget (src/world/viewcone.js): tree bands shorter beside / behind the view
    this.chunks = new Map(); this.ref = new THREE.Vector3(1e9, 0, 0); this.refT = 0; this.dirty = true;
    const o = q.occ || {};
    this.occ = { full: o.full ?? 2.6, cull: o.cull ?? 0, R: o.R ?? 0, ms: o.ms ?? 0, size: o.size || [0.6, 1.6], keep: o.keep ?? 15 };
    this.grid = new Map(); this.dirtyBlocks = new Set(); this.sw = null;
    this.kinds = []; this.byKi = []; let imp = null;
    KIND.forEach((k, ki) => {
      const L = lib[k]; if (!L || !L.bands.length) return;
      const r = Math.max(L.size.x, L.size.z, L.size.y) * 0.6;
      const bands = L.bands.map((b, bi) => ({ ...b, last: bi === L.bands.length - 1, near: b.d !== Infinity, cap: 0, n: 0, meshes: [], cand: [], mat: null, col: null, inst: null }));
      const K = { k, ki, sp: spOf(k), r, cy: L.size.y * 0.5, H: L.size.y, D: Math.max(L.size.x, L.size.z), bands, layer: -1 };
      // Quest: ground cover past its first band thinned (q.groundThin of the instances dropped, the rest drawn a
      // little bigger so the cover reads the same at that distance); grass tufts are the biggest triangle share
      if (q.groundThin > 0 && GROUND.test(k) && bands.length > 1) { K.thin = Math.round(q.groundThin * 1000); for (const b of bands.slice(1)) b.thinS = 1 / Math.sqrt(1 - q.groundThin * 0.5); }
      const fb = bands[bands.length - 1], ip = !fb.near && fb.parts.find(p => p.imp && p.layer >= 0);
      if (!fb.near) bands.pop();   // the far band of every tree kind is the shared impostor band below
      if (ip) {
        K.layer = ip.layer; K.nearD = bands.length ? bands[bands.length - 1].d : 0;
        K.op = /snag/i.test(k) ? 0.2 : /birch/i.test(k) ? 0.55 : 0.85;   // crown opacity: dead / leafy / spruce
        if (!imp) imp = { k: 'impostors', ki: -1, r: 0, cy: 0, H: 0, D: 0, layer: -1, bands: [{ d: Infinity, last: true, near: false, parts: [ip], cap: 0, n: 0, meshes: [], cand: [], mat: null, col: null, inst: null, blocks: new Map(), free: [], fill: 0, dead: 0 }] };
        imp.r = Math.max(imp.r, r);
      }
      if (!bands.length && K.layer < 0) return;
      for (const b of bands) { b.code = []; b.xcand = []; b.xcode = []; if (K.layer >= 0) for (const p of b.parts) lodFade(p.mat); }   // trees: LOD crossfade per instance
      this.kinds.push(K); this.byKi[ki] = K;
    });
    if (imp) { this.kinds.push(imp); this.impK = imp; this.far = imp.bands[0]; }
    this.maxD = Math.max(...this.kinds.map(K => K.bands.reduce((a, b) => (b.near ? Math.max(a, b.d / (K.layer >= 0 ? this.occ.size[0] : 1)) : a), 0)));
    this.stats = { instances: 0, drawn: 0, full: 0, imp: 0, hidden: 0, sweepMs: 0, classMs: 0 };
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
      if (!arr) return; const n = arr.length / IREC, M = new Float32Array(n * 16), C = new Float32Array(n * 3), G = new Float32Array(n * 2), P = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const o = i * IREC; _v.set(arr[o] + ox, arr[o + 1] - 0.05, arr[o + 2] + oz); _e.set(arr[o + 5], arr[o + 3], arr[o + 6]); _q.setFromEuler(_e);
        const sc = arr[o + 4]; _s.set(sc, sc, sc); _m.compose(_v, _q, _s).toArray(M, i * 16);
        const t = arr[o + 7], hue = (((i * 2654435761) >>> 0) % 1000) / 1000 - 0.5;   // per-instance tint: brightness + a little hue
        if (K?.sp) treeTint(K.sp, _v.x, _v.z, t, C, i * 3);
        else { C[i * 3] = t * (1 + hue * 0.08); C[i * 3 + 1] = t * (1 + Math.abs(hue) * 0.02); C[i * 3 + 2] = t * (1 - hue * 0.1); }
        G[i * 2] = arr[o + 8] ?? 0.5; G[i * 2 + 1] = sc; P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
      }
      const e = { ki, n, M, C, G, P };
      if (K?.layer >= 0) {
        e.tau = new Float32Array(n); e.bd = new Uint8Array(n).fill(IMP); e.pb = new Uint8Array(n).fill(IMP); e.ts = new Float32Array(n);   // occlusion depth, band, band before, time of the switch (0: long ago)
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
      const was = new Map();
      for (const e of old.per) if (e.bd) for (let i = 0; i < e.n; i++) was.set(pkey(e.P[i * 3], e.P[i * 3 + 2]) * 64 + e.ki, [e, i]);
      for (const e of per) if (e.bd) for (let i = 0; i < e.n; i++) {
        const w = was.get(pkey(e.P[i * 3], e.P[i * 3 + 2]) * 64 + e.ki); if (!w) continue; const [o, j] = w;
        e.bd[i] = o.bd[j]; e.pb[i] = o.pb[j]; e.tau[i] = o.tau[j]; e.ts[i] = o.ts[j];
      }
      this.remove(key);
    }
    const cx = Math.round(ox / CHUNK), cz = Math.round(oz / CHUNK);
    this.chunks.set(key, { cx: ox + 64, cz: oz + 64, per, gk: gkey(cx, cz) }); this.dirty = true; this.ver = (this.ver || 0) + 1;
    this.gridAdd(gkey(cx, cz), ox, oz, per);
    if (this.far) this.farAdd(key, per);
  }
  // Tilt instance id { k: chunk, ki: kind, i } by angle a (rad) about its foot, falling toward (dx, dz); a = 0 stands it up.
  lean({ k, ki, i }, dx, dz, a) {
    const e = this.chunks.get(k)?.per.find(p => p.ki === ki); if (!e || i >= e.n) return;
    const M0 = (e.up = e.up || new Map()), at = i * 16;
    if (!M0.has(i)) M0.set(i, e.M.slice(at, at + 16));
    _m.fromArray(M0.get(i)); _v.setFromMatrixPosition(_m);
    if (a > 0) _m.premultiply(_pm.makeRotationAxis(_s.set(dz, 0, -dx).normalize(), a)).setPosition(_v);
    _m.toArray(e.M, at);
    if (e.blk) { const b = this.far, o = (e.blk.o + e.fo + i) * 16; b.mat.array.set(e.M.subarray(at, at + 16), o); b.mat.addUpdateRange(o, 16); b.mat.needsUpdate = true; }
  }
  remove(key) {
    const c = this.chunks.get(key); if (!c) return;
    this.chunks.delete(key); this.grid.delete(c.gk);
    this.dirty = true; this.ver = (this.ver || 0) + 1;   // look.js CasterSets: the caster set changed
    if (this.far) this.farRemove(key);
  }
  // ---- occlusion grid: crown cover and canopy top of the tall trees, per 4 m cell
  gridAdd(gk, ox, oz, per) {
    let g = null;
    for (const e of per) {
      const K = this.byKi[e.ki]; if (!K || K.layer < 0) continue;
      if (!g) g = { dens: new Float32Array(ON * ON), top: new Float32Array(ON * ON).fill(-1e9) };
      const w = K.D * K.op / (OC * OC);
      for (let i = 0; i < e.n; i++) {
        const a = Math.min(ON - 1, Math.max(0, Math.floor((e.P[i * 3] - ox) / OC))), b = Math.min(ON - 1, Math.max(0, Math.floor((e.P[i * 3 + 2] - oz) / OC))), c = b * ON + a, sc = e.G[i * 2 + 1];
        g.dens[c] += w * sc; g.top[c] = Math.max(g.top[c], e.P[i * 3 + 1] + K.H * sc);
      }
    }
    if (g) this.grid.set(gk, g);
  }
  // optical depth of the forest along the segment eye -> (tx, ty, tz), stopping `skip` m short of the target
  // (its own crown) and as soon as it reaches tMax
  ray(px, py, pz, tx, ty, tz, skip, tMax, cone = false) {
    const dx = tx - px, dy = ty - py, dz = tz - pz, L = Math.sqrt(dx * dx + dz * dz), end = L - skip;
    let tau = 0, s = 3, lk = -1, g = null;
    while (s < end) {
      const st = s < 40 ? 2 : 4, f = s / L, x = px + dx * f, z = pz + dz * f;
      const gx = Math.floor(x / OC), gz = Math.floor(z / OC), k = gkey(gx >> 5, gz >> 5);
      if (k !== lk) { g = this.grid.get(k); lk = k; }
      if (g) { const c = (gz & 31) * ON + (gx & 31), dn = g.dens[c], u = g.top[c] - py - dy * f; if (dn > 0 && u > 0) { tau += cone ? dn * st * Math.min(1, u / CONE) : dn * st; if (tau >= tMax) return tau; } }
      s += st;
    }
    return tau;
  }
  // smallest optical depth over four rays to the tree (crown middle, near its top, both crown edges): a tree is
  // hidden only if no part of it is seen; cheap first ray for the common case (front rows: nothing in the way)
  //  tip: also the ray to the very top (for culling: a tip seen over the trees in front keeps the tree)
  occTau(pos, e, i, K, lo, tMax, tip = false) {
    const tx = e.P[i * 3], ty = e.P[i * 3 + 1], tz = e.P[i * 3 + 2], sc = e.G[i * 2 + 1], H = K.H * sc, rc = K.D * 0.4 * sc, skip = rc + 1.5;
    let t = tip ? this.ray(pos.x, pos.y, pos.z, tx, ty + H * 0.97, tz, skip, tMax, true) : tMax; if (t < lo) return t;   // culling: crowns as cones
    t = Math.min(t, this.ray(pos.x, pos.y, pos.z, tx, ty + H * 0.5, tz, skip, Math.min(t, tMax), tip)); if (t < lo) return t;
    t = Math.min(t, this.ray(pos.x, pos.y, pos.z, tx, ty + H * 0.85, tz, skip, Math.min(t, tMax), tip)); if (t < lo) return t;
    const dx = tx - pos.x, dz = tz - pos.z, l = Math.hypot(dx, dz) || 1, ox = -dz / l * rc, oz = dx / l * rc;
    t = Math.min(t, this.ray(pos.x, pos.y, pos.z, tx + ox, ty + H * 0.5, tz + oz, skip, Math.min(t, tMax), tip)); if (t < lo) return t;
    return Math.min(t, this.ray(pos.x, pos.y, pos.z, tx - ox, ty + H * 0.5, tz - oz, skip, Math.min(t, tMax), tip));
  }
  // culling threshold for a tree: hysteresis (enter at 1.1 x occ.cull, leave at 0.8 x); 1.5 x when its tip is above
  // the eye (it would stand against the sky or a far slope if the forest in front were thinner than estimated)
  cullLim(pos, e, i, K, hid) { const top = e.P[i * 3 + 1] + K.H * e.G[i * 2 + 1]; return this.occ.cull * (hid ? 0.8 : 1.1) * (top > pos.y ? 1.5 : 1); }
  // move a tree to band b, crossfading from the one it is in; a fade in progress is finished first (false)
  setBand(e, i, b) {
    if (e.bd[i] === b) return true;
    if (this.fading(e, i)) { this.again = true; return false; }
    e.pb[i] = e.bd[i]; e.bd[i] = b; e.ts[i] = this.jump ? 0 : this.now;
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
    let y0 = Infinity, y1 = -Infinity; for (const e of ents) for (let i = 0; i < e.n; i++) { const y = e.P[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    // chunk centre (instance 0 is somewhere inside the chunk: 130 m covers the whole 128 m chunk from any point in it)
    Object.assign(B, { x: ents[0].P[0], y: (y0 + y1) / 2, z: ents[0].P[2], r: Math.hypot(130, (y1 - y0) / 2) });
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
  farCompact() {   // rare: repack the live blocks (one full upload)
    const b = this.far; let o = 0;
    for (const B of b.blocks.values()) { B.o = o; this.farWrite(B); o += B.n; }
    b.fill = o; b.free.length = 0; b.dead = 0; this.dirtyBlocks.clear();
    for (const a of [b.mat, b.col, b.inst]) { a.clearUpdateRanges(); a.needsUpdate = true; }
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
    for (const m of b.meshes) { this.scene.remove(m); m.dispose(); }
    b.meshes = b.parts.map(p => {
      const g = p.geo; g.setAttribute('aInst', inst);
      const im = new THREE.InstancedMesh(g, p.mat, cap); im.instanceMatrix = mat; im.instanceColor = col; im.count = b.near ? 0 : b.fill; im.frustumCulled = false; im.visible = im.count > 0 || this.warmFrames > 0;
      im.castShadow = !!p.shadow && this.q.shadows > 0; im.receiveShadow = true; if (p.depthMat) im.customDepthMaterial = p.depthMat;
      im.matrixAutoUpdate = false; this.scene.add(im); this.onAdd?.(im); return im;
    });
    Object.assign(b, { cap, mat, col, inst });
    if (b === this.far) this.dirtyBlocks.clear();   // the new attribute uploads whole
  }
  // near-band candidate lists by distance from `pos`; tree kinds also by forest occlusion (see the top)
  classify(pos) {
    this.again = false;
    for (const K of this.kinds) for (const b of K.bands) if (b.near) { b.cand.length = 0; b.code.length = 0; b.xcand.length = 0; b.xcode.length = 0; }
    const R = this.maxD + 100, O = this.occ, cull = O.cull > 0 ? O.cull : Infinity, tMax = cull < Infinity ? cull : O.full;
    let total = 0, full = 0, imp = 0, hid = 0;
    for (const c of this.chunks.values()) {
      const dc = Math.hypot(c.cx - pos.x, c.cz - pos.z) - 91;
      for (const e of c.per) {
        const K = this.byKi[e.ki]; if (!K) continue; total += e.n;
        const B = K.bands, nb = B.length, tree = K.layer >= 0;
        if (dc > R) {   // whole chunk beyond every near band: trees it had near go back to the sweep's state
          if (tree) for (let i = 0; i < e.n; i++) if (e.bd[i] < IMP) this.setBand(e, i, IMP);
          continue;
        }
        for (let i = 0; i < e.n; i++) {
          const dx = e.P[i * 3] - pos.x, dz = e.P[i * 3 + 2] - pos.z; let d = Math.sqrt(dx * dx + dz * dz);
          if (tree) { if (this.tree(pos, e, i, K, d, nb, cull, tMax, this.cone ? this.cone.vegK(dx, dz) : 1)) full++; else if (e.bd[i] === HID) hid++; else imp++; continue; }
          let bi = 0; while (bi < nb && d > B[bi].d) bi++;
          if (bi > 0 && bi < nb && (B[bi].thin ?? K.thin) && ((i * 2654435761) >>> 0) % 1000 < (B[bi].thin ?? K.thin)) continue;
          if (bi < nb && B[bi].near) { B[bi].cand.push(e, i); B[bi].code.push(0); }
        }
      }
    }
    IMPREF.value.copy(pos);   // the impostor shader hides what the near bands now draw
    Object.assign(this.stats, { instances: total, full, imp, hidden: hid });
  }
  // one tree: model band / impostor / hidden by distance and occlusion. Returns true when a model draws it.
  //  - within occ.keep m: always the model, never occlusion-tested (near trees must not switch)
  //  - only its own band lists it in cand (also the shadow casters, look.js); the band it is leaving in xcand (drawn only)
  //  - vk: view budget (1 ahead, up to 1.6 beside / 2 behind): every band distance of the tree is divided by it
  tree(pos, e, i, K, d, nb, cull, tMax, vk = 1) {
    const O = this.occ, B = K.bands, k = vk * Math.min(O.size[1], Math.max(O.size[0], HREF / (K.H * e.G[i * 2 + 1])));   // screen size: tall trees keep their model further out
    const cur = e.bd[i], isM = cur < IMP, hys = isM ? HYS : 1 / HYS, Dimp = K.nearD / k * hys;
    let want = cur === HID ? HID : IMP;   // past the model bands the sweep decides what is hidden
    if (nb && d <= Dimp) {
      want = 0; e.tau[i] = 0;
      if (d > O.keep * hys) {   // occluded (behind the first rows)?
        const thr = isM ? O.full * 1.3 : O.full, cl = cull < Infinity ? this.cullLim(pos, e, i, K, cur === HID) : Infinity;
        let t = e.tau[i] = this.occTau(pos, e, i, K, thr, Math.max(cl < Infinity ? cl : tMax, thr));
        if (t >= cl) t = e.tau[i] = this.occTau(pos, e, i, K, cl, cl, true);   // culled only if the tip is hidden too
        if (t >= thr) want = t >= cl ? HID : IMP;
      }
      if (want < IMP) while (want < nb - 1 && d > B[want].d / k * (cur <= want ? HYS : 1 / HYS)) want++;
    }
    this.setBand(e, i, want);
    const b = e.bd[i], p = e.pb[i], f = this.fading(e, i);
    if (b < IMP) { B[b].cand.push(e, i); B[b].code.push(f ? -(1000 + e.ts[i]) : 0); }
    if (f && p < IMP) { B[p].xcand.push(e, i); B[p].xcode.push(1000 + e.ts[i]); }
    return b < IMP;
  }
  // far impostors: forest occlusion re-tested a slice at a time (occ.ms per frame); near trees belong to classify()
  sweep(pos) {
    const O = this.occ; if (!(O.cull > 0) || !O.R || !this.far) return;
    const t0 = performance.now(); let sw = this.sw;
    if (!sw || sw.k >= sw.list.length) {
      sw = this.sw = { list: [], k: 0, i: 0, n: 0, t: sw ? sw.t : 0 };
      for (const c of this.chunks.values()) if (Math.hypot(c.cx - pos.x, c.cz - pos.z) - 91 < O.R) for (const e of c.per) if (e.bd && e.blk) sw.list.push(e);
    }
    const R2 = O.R * O.R;
    while (sw.k < sw.list.length) {
      const e = sw.list[sw.k], K = this.byKi[e.ki];
      if (e.blk) for (; sw.i < e.n; sw.i++) {
        const i = sw.i, b = e.bd[i]; if (b < IMP) continue;
        const dx = e.P[i * 3] - pos.x, dz = e.P[i * 3 + 2] - pos.z, d2 = dx * dx + dz * dz;
        if (d2 > R2) { this.setBand(e, i, IMP); continue; }   // past the sweep radius: drawn (faded in, never popped)
        const lim = this.cullLim(pos, e, i, K, b === HID), t = e.tau[i] = this.occTau(pos, e, i, K, lim, lim, true);
        this.setBand(e, i, t >= lim ? HID : IMP);
        if ((++sw.n & 7) === 0 && performance.now() - t0 > O.ms) { sw.i++; this.stats.sweepMs = performance.now() - t0; return; }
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
    if (!b.mat && n === 0) return;
    for (const m of b.meshes) { m.count = n; m.visible = n > 0 || this.warmFrames > 0; }
    for (const [a, sz] of [[b.mat, 16], [b.col, 3], [b.inst, 2]]) { a.clearUpdateRanges(); if (n) a.addUpdateRange(0, n * sz); a.needsUpdate = true; }
  }
  update(camera) {
    camera.updateMatrixWorld(); const pos = _pos.setFromMatrixPosition(camera.matrixWorld), now = performance.now();
    this.now = LODT.value = now / 1000;
    const moved = pos.distanceToSquared(this.ref); this.jump = moved > 900;   // another place (start, reset, camera change): no crossfades
    if (this.dirty || moved > 9 || (this.again && now - this.refT > FADE_T * 1000)) { this.classify(pos); this.ref.copy(pos); this.refT = now; this.dirty = false; this.stats.classMs = performance.now() - now; }
    else this.sweep(pos);
    this.flushVis();
    // widened frustum (fov x1.35 + 8 m behind) for the near bands
    const pc = _pc.copy(camera.projectionMatrix); pc.elements[0] /= 1.45; pc.elements[5] /= 1.45;
    _f.setFromProjectionMatrix(_pm.multiplyMatrices(pc, camera.matrixWorldInverse));
    let drawn = 0;
    for (const K of this.kinds) for (const b of K.bands) {
      if (!b.near) { drawn += b.meshes[0]?.count || 0; continue; }
      const c = b.cand, x = b.xcand, nc = c.length, n0 = (nc + x.length) / 2; this.ensure(K, b, n0); let n = 0;
      for (let jj = 0; jj < nc + x.length; jj += 2) {
        const own = jj < nc, j = own ? jj : jj - nc, L = own ? c : x;
        const e = L[j], i = L[j + 1], sc = e.G[i * 2 + 1]; let code = (own ? b.code : b.xcode)[j >> 1];
        if (code !== 0 && this.now - (Math.abs(code) - 1000) >= FADE_T) { if (code > 0) continue; code = 0; }   // the crossfade is over: the old copy is not drawn
        _sph.center.set(e.P[i * 3], e.P[i * 3 + 1] + K.cy * sc, e.P[i * 3 + 2]); _sph.radius = K.r * sc + 2;
        if (_sph.center.distanceToSquared(pos) > 64 && !_f.intersectsSphere(_sph)) continue;
        const M = b.mat.array, C = b.col.array, I = b.inst.array;   // plain copies: subarray() views here were ~1k short-lived objects per frame
        for (let k = 0; k < 16; k++) M[n * 16 + k] = e.M[i * 16 + k];
        if (b.thinS) for (let k = 0; k < 11; k++) if ((k & 3) !== 3) M[n * 16 + k] *= b.thinS;   // thinned band: the kept instances a little bigger
        C[n * 3] = e.C[i * 3]; C[n * 3 + 1] = e.C[i * 3 + 1]; C[n * 3 + 2] = e.C[i * 3 + 2]; I[n * 2] = e.G[i * 2]; I[n * 2 + 1] = code; n++;   // aInst.y: LOD crossfade code (0: plain)
      }
      if (b.mat) this.upload(b, n); drawn += n;
    }
    this.stats.drawn = drawn;
    if (this.warmFrames > 0 && (this.warmSeen > this.warmAt || ++this.warmCalls > 600)) {
      this.warmAt = this.warmSeen; if (--this.warmFrames === 0) for (const K of this.kinds) for (const b of K.bands) for (const m of b.meshes) m.visible = m.count > 0; }
  }
}
