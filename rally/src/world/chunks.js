// Spatial chunk streaming. Workers generate; the main thread turns results into meshes under a
// per-frame time budget. Chunks are requested nearest-first around a point that leads the car
// by its velocity, upgraded / downgraded in LOD without holes (the old mesh stays until the new
// one is in), and dropped 4 s after leaving the radius. Generated data is cached (LRU).
// Draw calls and upload hitches (Quest perf):
//  - far terrain (LOD 2 / 3: no road, no shadows) is not one mesh per chunk: each 4 x 4 block of chunks is one
//    mesh with a fixed slot per chunk; a chunk arriving / changing LOD writes only its slot (bufferSubData) and
//    the block's compact index, so ~40 far chunks are ~6 draws and nothing uploads a whole buffer mid-drive
//    (empty blocks go back to a pool with their GPU buffers).
//  - near chunks (LOD 0 / 1) built while driving reach the GPU over several frames: an uploader mesh (drawn
//    with an empty range, so three uploads its attributes without drawing) carries ~100 KB of the new
//    chunk's attributes per frame; the chunk replaces the old one (or its block slot) once all of it is up.
import * as THREE from 'three';
import { CHUNK, KIND, IREC, LOD_STEP } from '../gen/chunk.js';
import { VegPool } from './vegpool.js';
import { FARFADE } from '../render/veg.js';

const FAR_SLICE = 4096;          // horizon vertices uploaded per frame during a rebuild (~160 KB)
const farSphere = d => new THREE.Sphere(new THREE.Vector3(d.bs[0], d.bs[1], d.bs[2]), d.bs[3]);
const RINGS = [75, 260, 620];     // LOD 0 / 1 / 2 boundaries (m); beyond = LOD 3
const BLK = 4, BN = CHUNK / LOD_STEP[2] + 1;                      // far blocks: 4 x 4 chunks; LOD 2 grid side
const SLOT_V = BN * BN + 4 * (BN - 1), SLOT_I = (BN - 1) ** 2 * 6 + 4 * (BN - 1) * 12;   // grid + skirt ring (src/gen/chunk.js)
const STAGE_BYTES = 110 * 1024;   // near-chunk upload per frame
export class Chunks {
  constructor(scene, world, mats, lib, q) {
    Object.assign(this, { scene, world, mats, lib, q });
    this.live = new Map(); this.pending = new Map(); this.cache = new Map(); this.inbox = [];
    this.gen = 0; this.stats = { gen: 0, genMs: 0, buildMs: 0, live: 0, instances: 0, queued: 0 };
    this.focus = new THREE.Vector3(); this.workers = [];
    const n = q.workers;
    this.ready = Promise.all(Array.from({ length: n }, () => new Promise(res => {
      const w = new Worker(new URL('../gen/worker.js', import.meta.url), { type: 'module' });
      w.busy = 0; w.onmessage = e => { if (e.data.type === 'ready') { this.roadMs = e.data.ms; res(); } else if (e.data.type === 'far') this.onFar(e.data); else this.onChunk(w, e.data); };
      w.onerror = e => console.error('worker', e.message); w.postMessage({ type: 'init', world });
      this.workers.push(w);
    })));
    this.colliders = new Map();   // chunk key -> obstacle list for physics
    this.blocks = new Map(); this.blockOf = new Map(); this.blockPool = []; this.stageQ = [];   // far blocks, staged near chunks
    this.veg = new VegPool(scene, lib, q, o => this.onAdd?.(o));   // vegetation: global instancing, per-instance LOD bands
    // far forest handover (src/render/veg.js FARFADE): impostors dither out over [E0, E1] while the horizon canopy rises
    // over the same range. E1 stays 70 m inside the streamed radius: every chunk within it is live up to ~20 m/s
    // whatever the car does (the ring is centred 2 s ahead of the car, chunks are 128 m; faster, behind the car only),
    // so trees of chunks arriving / leaving at the edge are not seen. Small trees thin out per tree from the old LOD 2
    // ring on (was: dropped with the chunk LOD).
    const E1 = q.view - 70, ring = RINGS[1] * q.lodScale;
    FARFADE.value.set(E1 - 80, E1, ring * 0.9, ring * 0.9);
  }
  key(cx, cz) { return cx + ',' + cz; }
  // Horizon: one coarse mesh out to q.farField, rebuilt (in a worker) every 700 m of travel.
  farUpdate(pos) {
    if (!this.q.farField || this.farBusy) return;
    if (this.farAt && Math.hypot(pos.x - this.farAt.x, pos.z - this.farAt.z) < 700) return;
    this.farBusy = true; this.farAt = pos.clone();
    // centre snapped to the grid step: every rebuild samples the same world points (the canopy outline does not shift)
    const res = 160, step = this.q.farField * 2 / res;
    this.workers[0].postMessage({ type: 'far', x: Math.round(pos.x / step) * step, z: Math.round(pos.z / step) * step, size: this.q.farField * 2, res });
  }
  // horizon material; fringe: the crown fringe pass (below)
  farMaterial(fringe) {
    // the coarse horizon grid (50-110 m cells) bridges hollows inside the streamed radius and poked
    // up through the real terrain as flat pale sheets: never drawn inside FARFADE.x (where the impostors are
    // still whole); out to the streamed radius R its bare ground sinks 6 m under the real terrain, only the canopy shows.
    // The canopy (aCan: the stand's tree height, src/gen/chunk.js standCanopy) rises over FARFADE.xy, where the
    // impostors dither out, so the forest's outline is handed over at the same height, not dropped at the chunk edge.
    // Crown fringe (owner: "the distant treeline is jagged every 50 m"): the canopy sheet stands at 0.92 x the stand
    // height and a second draw of the forested cells (worker 'fidx', within 3 km) at 1.12 x, alpha-tested to crown discs
    // on a 4.5 m jittered grid (one hash per pixel, no texture): the outline against the sky and over ridges is the
    // tops of crowns at tree spacing, not the grid's 50 m polygon. Far away the crown cell doubles per level wherever a
    // crown would be under ~3 px wide (clumps of crowns), so the outline never becomes sub-pixel noise; the disc edge is
    // antialiased (alpha to coverage).
    // no polygon offset: at grazing angles it pushed the raised canopy behind the real terrain (bare ground sinks 6 m instead)
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, alphaToCoverage: fringe && this.q.msaa > 0 });
    const inner = { get value() { return FARFADE.value.x; } }, outer = { value: this.q.view }, raise = fringe ? '1.12' : '.92';
    m.onBeforeCompile = s => {
      s.uniforms.uFarIn = inner; s.uniforms.uFarR = outer; s.uniforms.uFarFade = FARFADE;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCan; uniform float uFarR; uniform vec4 uFarFade; varying vec3 vFarW; varying float vCan;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec3 wp = (modelMatrix * vec4(transformed, 1.)).xyz; float d = length(wp.xz - cameraPosition.xz);
            float o = smoothstep(uFarFade.x, uFarFade.y, d), sink = 6. * (1. - smoothstep(uFarR, uFarR + 150., d));
            transformed.y += aCan * o * ${raise} - sink * (1. - o * clamp(aCan / 3., 0., 1.)); vCan = aCan * o / 16.; }`)
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFarW = (modelMatrix * vec4(transformed, 1.)).xyz;');
      // canopy texture: the far forest is a flat vertex colour; real distant forest is a speckle of lit
      // crowns and dark gaps (crowns 3-6 m), fading to its mean where a crown gets under ~1 px (no shimmer)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          uniform float uFarIn; varying vec3 vFarW; varying float vCan;
          float fhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float crowns(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 9.;
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = vec2(fhash(i + g), fhash(i + g + 7.3)); d = min(d, length(g + o - f)); }
            return d; }
          float farCrown(vec2 cp) { vec2 ci = floor(cp), cc = ci + .2 + .6 * vec2(fhash(ci), fhash(ci + 3.1));
            float r = length(cp - cc) / (.36 + .2 * fhash(ci + 5.7)), w = length(dFdx(cp)) * 2. + .02;
            return 1. - smoothstep(1. - w, 1. + w, r); }                         // crown disc, edge antialiased`)
        .replace('void main() {', 'void main() {\n if (length(vFarW.xz - cameraPosition.xz) < uFarIn) discard;')
        .replace('#include <color_fragment>', fringe ? `#include <color_fragment>
          { if (vCan <= .002) discard;
            // crown size by screen width (dFdx: across the view, not foreshortened): each level doubles the cell where a
            // crown would get under ~3 px (far crowns stand together as clumps), crossfaded between levels
            float lv = max(0., log2(length(dFdx(vFarW.xz)) / (4.5 * .35))), l0 = floor(lv);
            float a = mix(farCrown(vFarW.xz / (4.5 * exp2(l0))), farCrown(vFarW.xz / (4.5 * exp2(l0 + 1.))), lv - l0);
            a *= clamp(vCan * 4., 0., 1.);                                      // low / open stands: fewer crowns stand out
            if (a < .03) discard;
            diffuseColor.a = a; diffuseColor.rgb *= 1.12; }` : `#include <color_fragment>
          { vec2 cp = vFarW.xz / 4.2; float px = length(fwidth(cp)), vis = 1. - smoothstep(.35, 1.1, px);
            float c = crowns(cp), crown = 1. - smoothstep(.25, .75, c);   // 1 on a crown, 0 in the gaps
            diffuseColor.rgb *= mix(1., mix(.45, 1.35, crown), clamp(vCan * 1.4, 0., 1.) * vis); }`)
        // a canopy is porous, not a smooth surface: seen at a grazing angle its Fresnel sky reflection made the
        // far forest as pale as bare ground (the impostors cut theirs the same way, src/render/veg.js)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { float cf = clamp(vCan * 2., 0., 1.); reflectedLight.directSpecular *= 1. - .85 * cf; reflectedLight.indirectSpecular *= 1. - .85 * cf;
            reflectedLight.directDiffuse *= 1. - .45 * cf; reflectedLight.indirectDiffuse *= 1. - .45 * cf; }   // crowns shade each other (the impostors' darkness)`);
    };
    m.customProgramCacheKey = () => fringe ? 'far6f' : 'far6';
    return m;
  }
  onFar(d) {
    this.farBusy = false;
    if (!this.farMat) { this.farMat = this.farMaterial(false); this.farFrMat = this.farMaterial(true); }
    // Double buffer: the grid is the same every rebuild (same vertex count, same index), so a rebuild is written
    // into the hidden geometry a slice per frame (bufferSubData) and swapped in when all of it is on the GPU;
    // a new 26k-vertex geometry uploaded whole (~1.7 MB with its index) was a frame spike every 700 m.
    // Each geometry has a fringe twin (userData.fr: same attributes, own full-size index holding the forested
    // cells first, drawn up to nf); its index is written in slices after the vertices.
    const n = d.pos.length / 3, A = [['position', d.pos, 3], ['normal', d.nor, 3], ['color', d.col, 3], ['aCan', d.can, 1]];
    if (!this.far || !this.farBack || this.farBack.attributes.position.count !== n) {
      const idx = new THREE.BufferAttribute(d.idx, 1);
      const mk = copy => { const g = new THREE.BufferGeometry(); for (const [k, a, sz] of A) g.setAttribute(k, new THREE.BufferAttribute(copy ? a.slice() : a, sz).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
        const f = g.userData.fr = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) f.setAttribute(k, g.attributes[k]);
        f.setIndex(new THREE.BufferAttribute(copy ? d.fidx.slice() : d.fidx, 1).setUsage(THREE.DynamicDrawUsage)); return g; };
      if (this.far) { this.scene.remove(this.far, this.farUp, this.farFr, this.farUpF); for (const g of [this.far.geometry, this.farBack]) { g.userData.fr.dispose(); g.dispose(); } }
      const g = mk(true); g.boundingSphere = farSphere(d); g.userData.fr.boundingSphere = g.boundingSphere; g.userData.fr.setDrawRange(0, d.nf);
      this.far = new THREE.Mesh(g, this.farMat); this.far.position.set(d.x, 0, d.z); this.far.renderOrder = -0.5;
      this.farFr = new THREE.Mesh(g.userData.fr, this.farFrMat); this.farFr.position.copy(this.far.position); this.farFr.renderOrder = -0.5;
      // the uploaders: the back geometry (and its fringe twin), drawn with an empty range (no draw call) so three
      // uploads their pending ranges every frame; in the scene from the start so the first (whole) upload happens while loading
      this.farBack = mk(false); this.farUp = new THREE.Mesh(this.farBack, this.farMat); this.farUp.frustumCulled = false; this.farUp.geometry.setDrawRange(0, 0);
      this.farUpF = new THREE.Mesh(this.farBack.userData.fr, this.farFrMat); this.farUpF.frustumCulled = false; this.farUpF.geometry.setDrawRange(0, 0);
      this.farUp.onBeforeRender = () => { if (this.farQ) this.farQ.up = this.farQ.v; };
      this.farUpF.onBeforeRender = () => { if (this.farQ) this.farQ.fup = this.farQ.fv; };
      this.farQ = null; this.scene.add(this.far, this.farFr, this.farUp, this.farUpF); for (const o of [this.far, this.farFr, this.farUp, this.farUpF]) this.onAdd?.(o);
      return;
    }
    this.farQ = { d, A, n, v: 0, up: 0, fv: 0, fup: 0 };
  }
  // one slice of a pending horizon rebuild per frame (vertices, then the fringe index); swap once the renderer has uploaded all of it
  farStep() {
    const F = this.farQ; if (!F) return;
    const g = this.farBack;
    if (F.v < F.n) {
      const e = Math.min(F.n, F.v + FAR_SLICE);
      for (const [k, a, sz] of F.A) { const at = g.attributes[k]; at.array.set(a.subarray(F.v * sz, e * sz), F.v * sz); at.addUpdateRange(F.v * sz, (e - F.v) * sz); at.needsUpdate = true; }
      F.v = e; return;
    }
    if (F.fv < F.d.nf) {
      const fi = g.userData.fr.index, e = Math.min(F.d.nf, F.fv + FAR_SLICE * 6);
      fi.array.set(F.d.fidx.subarray(F.fv, e), F.fv); fi.addUpdateRange(F.fv, e - F.fv); fi.needsUpdate = true;
      F.fv = e; return;
    }
    if (F.up < F.n || F.fup < F.d.nf) return;
    const front = this.far.geometry;
    g.setDrawRange(0, Infinity); g.boundingSphere = farSphere(F.d); g.userData.fr.boundingSphere = g.boundingSphere; g.userData.fr.setDrawRange(0, F.d.nf);
    this.far.geometry = g; this.farFr.geometry = g.userData.fr; this.far.position.set(F.d.x, 0, F.d.z); this.farFr.position.copy(this.far.position);
    front.setDrawRange(0, 0); front.userData.fr.setDrawRange(0, 0); this.farBack = this.farUp.geometry = front; this.farUpF.geometry = front.userData.fr; this.farQ = null;
  }
  lodFor(d) { const s = this.q.lodScale; return d < RINGS[0] * s ? 0 : d < RINGS[1] * s ? 1 : d < RINGS[2] * s ? 2 : 3; }
  update(pos, vel, budgetMs = 4) {
    this.pcell = [Math.floor(pos.x / CHUNK), Math.floor(pos.z / CHUNK)];
    this.focus.copy(pos).addScaledVector(vel, 2.0); this.farUpdate(pos); this.farStep(); this.stageStep();   // predictive: where the car will be in 2 s
    const R = this.q.view, f = this.focus, cr = Math.ceil(R / CHUNK), fcx = Math.floor(f.x / CHUNK), fcz = Math.floor(f.z / CHUNK);
    const want = [];
    for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) {
      const cx = fcx + a, cz = fcz + b, mx = (cx + 0.5) * CHUNK, mz = (cz + 0.5) * CHUNK;
      const d = Math.max(0, Math.hypot(mx - f.x, mz - f.z) - CHUNK * 0.5); if (d > R) continue;
      // lead the ring a little ahead of the car so LOD0 arrives before you do
      want.push({ cx, cz, d, lod: this.lodFor(Math.max(0, Math.hypot(mx - pos.x, mz - pos.z) - CHUNK * 0.7)) });
    }
    want.sort((a, b) => a.d - b.d);
    const now = performance.now(); const wanted = new Set();
    for (const c of want) {
      const k = this.key(c.cx, c.cz); wanted.add(k);
      const live = this.live.get(k); if (live) live.seen = now;
      if (live && live.lod === c.lod) continue;
      const pk = k + ':' + c.lod; if (this.pending.has(pk)) continue;
      const cached = this.cache.get(pk); if (cached) { this.inbox.push(cached); this.pending.set(pk, 1); continue; }
      const w = this.workers.reduce((a, b) => (a.busy <= b.busy ? a : b));
      if (w.busy >= 2) continue;
      w.busy++; this.pending.set(pk, 1); w.postMessage({ type: 'chunk', cx: c.cx, cz: c.cz, lod: c.lod, key: pk, gen: this.gen });
    }
    for (const [k, c] of this.live) if (!wanted.has(k) && now - c.seen > 4000) this.drop(k);
    // build what arrived, within budget
    // once the start area is in, at most one chunk per frame: each build's buffers upload to the GPU on the
    // next render, so several in one frame stacked into a hitch (the ms budget only sees the CPU side)
    const t0 = performance.now(); let nb = 0;
    while (this.inbox.length && performance.now() - t0 < budgetMs && (nb < 1 || !this.streaming)) { this.build(this.inbox.shift()); nb++; }
    if (!this.streaming && this.live.size > 12 && this.pending.size === 0) this.streaming = true;
    this.stats.buildMs = performance.now() - t0; this.stats.live = this.live.size; this.stats.queued = this.pending.size; this.stats.staged = this.stageQ.length;
  }
  onChunk(w, d) { w.busy--; this.stats.gen++; this.stats.genMs = this.stats.genMs * 0.9 + d.ms * 0.1; this.cache.set(d.key, d); if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value); this.inbox.push(d); }
  build(d) {
    this.pending.delete(d.key);
    const k = this.key(d.cx, d.cz), old = this.live.get(k);
    const T = d.terrain, far = d.lod >= 2 && !d.road && T.pos.length <= SLOT_V * 3 && T.idx.length <= SLOT_I;
    let g = null;
    if (!far) {
      g = new THREE.Group(); g.position.set(d.cx * CHUNK, 0, d.cz * CHUNK);
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(T.pos, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(T.nor, 3));
      const ib = new THREE.InterleavedBuffer(T.mat, 8);   // 8 ground-layer weights (u8) -> aMat, aMat2
      tg.setAttribute('aMat', new THREE.InterleavedBufferAttribute(ib, 4, 0, true)); tg.setAttribute('aMat2', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
      tg.setAttribute('aAux', new THREE.BufferAttribute(T.aux, 3)); tg.setIndex(new THREE.BufferAttribute(T.idx, 1));
      if (T.bs) tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(T.bs[0], T.bs[1], T.bs[2]), T.bs[3]); else tg.computeBoundingSphere();   // worker-computed
      const tm = new THREE.Mesh(tg, this.mats.terrain); tm.receiveShadow = d.lod <= 1; tm.castShadow = d.lod <= (this.q.shadowLod ?? 1) && this.q.shadows > 0; g.add(tm);   // banks / ridges shadow the road
      if (d.road) {
        const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(d.road.pos, 3));
        rg.setAttribute('aRU', new THREE.BufferAttribute(d.road.uv, 2)); rg.setAttribute('aSf', new THREE.BufferAttribute(d.road.sf, 2)); rg.setIndex(new THREE.BufferAttribute(d.road.idx, 1));
        for (const [k, a] of [['aLX', d.road.lx]]) if (a) rg.setAttribute(k, new THREE.BufferAttribute(a, 2));   // across-road direction (road shader: berm shadows)
        if (d.road.nor) rg.setAttribute('normal', new THREE.BufferAttribute(d.road.nor, 3)); else rg.computeVertexNormals();
        if (d.road.bs) rg.boundingSphere = new THREE.Sphere(new THREE.Vector3(d.road.bs[0], d.road.bs[1], d.road.bs[2]), d.road.bs[3]); else rg.computeBoundingSphere();
        const rm = new THREE.Mesh(rg, this.mats.road); rm.receiveShadow = true; g.add(rm);
      }
    }
    // vegetation: physics obstacles here, drawing in the shared pool (per-instance LOD)
    let inst = 0; const obst = [];
    d.veg.forEach((arr, ki) => {
      if (!arr) return; const kind = KIND[ki], ob = this.lib[kind]?.obst, n = arr.length / IREC; inst += n;
      if (!ob || d.lod > 1) return;
      for (let i = 0; i < n; i++) {
        const o = i * IREC, sc = arr[o + 4];
        obst.push({ t: ob.rock ? 1 : 0, x: arr[o] + d.cx * CHUNK, z: arr[o + 2] + d.cz * CHUNK, y: arr[o + 1], r: ob.r * sc + (ob.rock ? 0 : 0.0), h: ob.h * (ob.rock ? sc : 1) });
      }
    });
    this.veg.set(k, d.cx * CHUNK, d.cz * CHUNK, d.veg);
    // what is drawn for this chunk: c.group (own meshes) or c.slot (a far block slot); c.pend: a near chunk
    // still uploading (the old drawing stays until it is all on the GPU)
    const c = old || { group: null, slot: false, pend: null };
    Object.assign(c, { lod: d.lod, seen: performance.now(), inst });
    this.cancel(c);
    if (far) { this.unshow(k, c, true); this.blockPut(k, d); c.slot = true; }
    else {
      g.userData = { lod: d.lod, inst }; g.matrixAutoUpdate = false; g.updateMatrix(); g.traverse(o => { if (o !== g) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
      // staged while driving; at once while loading, or when the car stands on / next to a chunk that has no near
      // ground drawn yet (after a reset or a restart moved it)
      const pc = this.pcell, urgent = !c.group && pc && Math.abs(d.cx - pc[0]) <= 1 && Math.abs(d.cz - pc[1]) <= 1;
      if (this.streaming && !urgent) this.stage(k, c, g); else this.show(k, c, g);
    }
    this.live.set(k, c);
    this.colliders.set(k, obst);
    this.stats.instances += inst - (old ? old.inst : 0);
  }
  // put a built near chunk on screen in place of whatever this chunk drew before
  show(k, c, g) { this.unshow(k, c, false); this.scene.add(g); this.onAdd?.(g); c.group = g; }
  unshow(k, c, keepSlot) { if (c.group) { this.dispose(c.group); c.group = null; } if (c.slot && !keepSlot) { this.blockRemove(k); c.slot = false; } }
  drop(k) { const c = this.live.get(k); if (!c) return; this.cancel(c); this.unshow(k, c, false); this.live.delete(k); this.colliders.delete(k); this.veg.remove(k); this.stats.instances -= c.inst; }
  vegUpdate(camera) { this.veg.update(camera); this.stats.vegDrawn = this.veg.stats.drawn; }
  dispose(g) { this.scene.remove(g); g.traverse(o => { if (o.isMesh && !o.isInstancedMesh) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
  // ---- far blocks ----------------------------------------------------------------------------------
  blockPut(k, d) {
    const bx = Math.floor(d.cx / BLK), bz = Math.floor(d.cz / BLK), bk = bx + ',' + bz;
    let B = this.blocks.get(bk);
    if (!B) { B = this.blockPool.pop() || this.newBlock(); B.members.clear(); B.free = Array.from({ length: BLK * BLK }, (_, i) => BLK * BLK - 1 - i);
      B.mesh.position.set(bx * BLK * CHUNK, 0, bz * BLK * CHUNK); B.mesh.updateMatrix(); B.mesh.geometry.setDrawRange(0, 0); this.scene.add(B.mesh); this.blocks.set(bk, B); }
    this.blockOf.set(k, B);
    let m = B.members.get(k); if (!m) { m = { slot: B.free.pop() }; B.members.set(k, m); }
    const T = d.terrain, G = B.mesh.geometry, A = G.attributes, nv = T.pos.length / 3, v0 = m.slot * SLOT_V;
    const ox = (d.cx - bx * BLK) * CHUNK, oz = (d.cz - bz * BLK) * CHUNK, P = A.position.array;
    for (let i = 0; i < nv; i++) { P[(v0 + i) * 3] = T.pos[i * 3] + ox; P[(v0 + i) * 3 + 1] = T.pos[i * 3 + 1]; P[(v0 + i) * 3 + 2] = T.pos[i * 3 + 2] + oz; }
    A.normal.array.set(T.nor, v0 * 3); A.aAux.array.set(T.aux, v0 * 3); A.aMat.data.array.set(T.mat, v0 * 8);
    for (const [a, sz] of [[A.position, 3], [A.normal, 3], [A.aAux, 3], [A.aMat.data, 8]]) { a.addUpdateRange(v0 * sz, nv * sz); a.needsUpdate = true; }
    m.idx = T.idx; m.bs = T.bs ? [T.bs[0] + ox, T.bs[1], T.bs[2] + oz, T.bs[3]] : [ox + CHUNK / 2, 0, oz + CHUNK / 2, CHUNK];
    this.blockIndex(B);
  }
  blockRemove(k) {
    const B = this.blockOf.get(k); if (!B) return; this.blockOf.delete(k);
    const m = B.members.get(k); if (m) { B.members.delete(k); B.free.push(m.slot); }
    if (B.members.size) { this.blockIndex(B); return; }
    for (const [bk, x] of this.blocks) if (x === B) this.blocks.delete(bk);
    this.scene.remove(B.mesh); this.blockPool.push(B);   // GPU buffers kept for the next block
  }
  // compact index of the members (each slot's triangles, offset to the slot), bounds from the members' spheres
  blockIndex(B) {
    const I = B.mesh.geometry.index, a = I.array; let n = 0;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const m of B.members.values()) { const v0 = m.slot * SLOT_V, x = m.idx; for (let i = 0; i < x.length; i++) a[n + i] = x[i] + v0; n += x.length;
      for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], m.bs[j] - m.bs[3]); hi[j] = Math.max(hi[j], m.bs[j] + m.bs[3]); } }
    I.clearUpdateRanges(); I.addUpdateRange(0, n); I.needsUpdate = true; B.mesh.geometry.setDrawRange(0, n);
    const bs = B.mesh.geometry.boundingSphere; bs.center.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); bs.radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  }
  newBlock() {
    const N = BLK * BLK * SLOT_V, g = new THREE.BufferGeometry(), dyn = a => a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(new THREE.BufferAttribute(new Float32Array(N * 3), 3))); g.setAttribute('normal', dyn(new THREE.BufferAttribute(new Float32Array(N * 3), 3)));
    const ib = dyn(new THREE.InterleavedBuffer(new Uint8Array(N * 8), 8));
    g.setAttribute('aMat', new THREE.InterleavedBufferAttribute(ib, 4, 0, true)); g.setAttribute('aMat2', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
    g.setAttribute('aAux', dyn(new THREE.BufferAttribute(new Float32Array(N * 3), 3))); g.setIndex(dyn(new THREE.BufferAttribute(new Uint16Array(BLK * BLK * SLOT_I), 1)));
    g.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(g, this.mats.terrain); mesh.name = 'terrain-block'; mesh.receiveShadow = mesh.castShadow = false; mesh.matrixAutoUpdate = false;
    this.stats.blocks = (this.stats.blocks || 0) + 1;
    return { mesh, members: new Map(), free: [] };
  }
  // ---- staged first upload of near chunks --------------------------------------------------------------
  stage(k, c, g) {
    const attrs = [];   // [attribute or index, bytes], index with its mesh's attributes in the same step
    g.traverse(o => { if (!o.isMesh) return; const G = o.geometry, seen = new Set();
      if (G.index) attrs.push([G.index, G.index.array.byteLength, true]);
      for (const a of Object.values(G.attributes)) { const x = a.isInterleavedBufferAttribute ? a.data : a; if (seen.has(x)) continue; seen.add(x); attrs.push([a, x.array.byteLength, false]); } });
    const steps = []; let cur = null;
    for (const [a, b, isIdx] of attrs) { if (!cur || (cur.bytes + b > STAGE_BYTES && cur.bytes) || (isIdx && cur.index)) steps.push(cur = { bytes: 0, attrs: [], index: null }); cur.bytes += b; if (isIdx) cur.index = a; else cur.attrs.push(a); }
    c.pend = { k, g, steps, i: 0, all: attrs };
    this.stageQ.push(c);
  }
  cancel(c) {
    const P = c.pend; if (!P) return; c.pend = null;
    const qi = this.stageQ.indexOf(c); if (qi >= 0) this.stageQ.splice(qi, 1);
    // free what already went to the GPU: three releases a geometry's buffers when a geometry it has drawn is
    // disposed, so hand them to a throwaway geometry on the uploader and dispose that
    if (P.i > 0 || (this.upl && this.upl.geometry === P.ug)) { const u = P.ug || new THREE.BufferGeometry(); let n = 0;
      for (const [a, , isIdx] of P.all) { if (isIdx) { if (!u.index) u.setIndex(a); } else u.setAttribute('x' + n++, a); }
      this.uplDrop(u); }
    P.g.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  }
  finish(c) {
    const P = c.pend, u = P.ug;
    if (u) { for (const n of Object.keys(u.attributes)) u.deleteAttribute(n); u.setIndex(null); this.uplDrop(u); }   // drop the carrier only, not the buffers
    this.stageQ.splice(this.stageQ.indexOf(c), 1); c.pend = null; this.show(P.k, c, P.g);
  }
  uplDrop(u) { if (this.upl.geometry === u) this.upl.geometry = this.uplIdle; u.dispose(); }
  stageStep() {
    if (!this.upl) {
      this.uplIdle = new THREE.BufferGeometry();
      this.upl = new THREE.Mesh(this.uplIdle, this.mats.terrain); this.upl.frustumCulled = false; this.upl.visible = false; this.upl.name = 'chunk-uploader';
      this.upl.receiveShadow = this.upl.castShadow = false; this.upl.onBeforeRender = () => { this.uplSeen = true; }; this.scene.add(this.upl);
    }
    const c = this.stageQ[0]; if (!c) { this.upl.visible = false; return; }
    const P = c.pend;
    if (P.ug && this.upl.geometry === P.ug) {   // the renderer took the last step?
      // the scene is not being drawn (loading screens, headset loading panel): put everything up at once
      if (!this.uplSeen) { if (++this.uplWait > 8) { this.uplWait = 0; while (this.stageQ.length) this.finish(this.stageQ[0]); } return; }
      P.i++;
    }
    this.uplWait = 0;
    if (P.i >= P.steps.length) { this.finish(c); this.stageStep(); return; }   // all of it is on the GPU: swap it in
    const st = P.steps[P.i], u = P.ug || (P.ug = new THREE.BufferGeometry());
    for (const n of Object.keys(u.attributes)) u.deleteAttribute(n);
    st.attrs.forEach((a, j) => u.setAttribute('a' + j, a)); u.setIndex(st.index); u.setDrawRange(0, 0);
    this.upl.geometry = u; this.upl.visible = true; this.uplSeen = false;
  }
  // Obstacles within radius r of (x,z): for the vehicle's collision pass.
  obstacles(x, z, out) {
    out.length = 0; const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.colliders.get(this.key(cx + a, cz + b)); if (l) for (const o of l) if (Math.abs(o.x - x) < 12 && Math.abs(o.z - z) < 12) out.push(o); }
    return out;
  }
}
