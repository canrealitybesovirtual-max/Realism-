// Spatial chunk streaming. Workers generate; the main thread turns results into meshes under a
// per-frame time budget. Chunks are requested nearest-first around a point that leads the car
// by its velocity, upgraded / downgraded in LOD without holes (the old mesh stays until the new
// one is in), and dropped 4 s after leaving the radius. Generated data is cached (LRU).
import * as THREE from 'three';
import { CHUNK, KIND, IREC } from '../gen/chunk.js';
import { VegPool } from './vegpool.js';

const FAR_SLICE = 4096;          // horizon vertices uploaded per frame during a rebuild (~160 KB)
const farSphere = d => new THREE.Sphere(new THREE.Vector3(d.bs[0], d.bs[1], d.bs[2]), d.bs[3]);
const RINGS = [75, 260, 620];     // LOD 0 / 1 / 2 boundaries (m); beyond = LOD 3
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
    this.veg = new VegPool(scene, lib, q, o => this.onAdd?.(o));   // vegetation: global instancing, per-instance LOD bands
  }
  key(cx, cz) { return cx + ',' + cz; }
  // Horizon: one coarse mesh out to q.farField, rebuilt (in a worker) every 700 m of travel.
  farUpdate(pos) {
    if (!this.q.farField || this.farBusy) return;
    if (this.farAt && Math.hypot(pos.x - this.farAt.x, pos.z - this.farAt.z) < 700) return;
    this.farBusy = true; this.farAt = pos.clone();
    this.workers[0].postMessage({ type: 'far', x: Math.round(pos.x), z: Math.round(pos.z), size: this.q.farField * 2, res: 160 });
  }
  onFar(d) {
    this.farBusy = false;
    if (!this.farMat) {
      this.farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8 });
      // the coarse horizon grid (50-110 m cells) bridges hollows inside the streamed radius and poked
      // up through the real terrain as flat pale sheets: never draw it where streamed chunks exist
      // (discard inside 0.8 R: chunks may still be loading near R). Outside the streamed radius R the
      // forest is raised into a canopy silhouette; inside it the mesh sinks 6 m under the real terrain.
      const inner = { value: this.q.view * 0.8 }, outer = { value: this.q.view };
      this.farMat.onBeforeCompile = s => {
        s.uniforms.uFarIn = inner; s.uniforms.uFarR = outer;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCan; uniform float uFarR; varying vec3 vFarW; varying float vCan;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            { vec3 wp = (modelMatrix * vec4(transformed, 1.)).xyz; float o = smoothstep(uFarR, uFarR + 180., length(wp.xz - cameraPosition.xz));
              transformed.y += aCan * o - 6. * (1. - o); vCan = aCan / 14.; }`)
          .replace('#include <project_vertex>', '#include <project_vertex>\nvFarW = (modelMatrix * vec4(transformed, 1.)).xyz;');
        // canopy texture: the far forest is a flat vertex colour; real distant forest is a speckle of lit
        // crowns and dark gaps (crowns 3-6 m), fading to its mean where a crown gets under ~1 px (no shimmer)
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
            uniform float uFarIn; varying vec3 vFarW; varying float vCan;
            float fhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float crowns(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 9.;
              for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = vec2(fhash(i + g), fhash(i + g + 7.3)); d = min(d, length(g + o - f)); }
              return d; }`)
          .replace('void main() {', 'void main() {\n if (length(vFarW.xz - cameraPosition.xz) < uFarIn) discard;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            { vec2 cp = vFarW.xz / 4.2; float px = length(fwidth(cp)), vis = 1. - smoothstep(.35, 1.1, px);
              float c = crowns(cp), crown = 1. - smoothstep(.25, .75, c);   // 1 on a crown, 0 in the gaps
              diffuseColor.rgb *= mix(1., mix(.45, 1.35, crown), clamp(vCan * 1.4, 0., 1.) * vis); }`);
      };
      this.farMat.customProgramCacheKey = () => 'far4';
    }
    // Double buffer: the grid is the same every rebuild (same vertex count, same index), so a rebuild is written
    // into the hidden geometry a slice per frame (bufferSubData) and swapped in when all of it is on the GPU;
    // a new 26k-vertex geometry uploaded whole (~1.7 MB with its index) was a frame spike every 700 m.
    const n = d.pos.length / 3, A = [['position', d.pos, 3], ['normal', d.nor, 3], ['color', d.col, 3], ['aCan', d.can, 1]];
    if (!this.far || !this.farBack || this.farBack.attributes.position.count !== n) {
      const idx = new THREE.BufferAttribute(d.idx, 1);
      const mk = copy => { const g = new THREE.BufferGeometry(); for (const [k, a, sz] of A) g.setAttribute(k, new THREE.BufferAttribute(copy ? a.slice() : a, sz).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx); return g; };
      if (this.far) { this.scene.remove(this.far, this.farUp); this.far.geometry.dispose(); this.farBack.dispose(); }
      const g = mk(true); g.boundingSphere = farSphere(d);
      this.far = new THREE.Mesh(g, this.farMat); this.far.position.set(d.x, 0, d.z); this.far.renderOrder = -0.5;
      // the uploader: the back geometry, drawn with an empty range (no draw call) so three uploads its pending
      // ranges every frame; it is in the scene from the start so its first (whole) upload happens while loading
      this.farBack = mk(false); this.farUp = new THREE.Mesh(this.farBack, this.farMat); this.farUp.frustumCulled = false; this.farUp.geometry.setDrawRange(0, 0);
      this.farUp.onBeforeRender = () => { if (this.farQ) this.farQ.up = this.farQ.v; };
      this.farQ = null; this.scene.add(this.far, this.farUp); this.onAdd?.(this.far); this.onAdd?.(this.farUp);
      return;
    }
    this.farQ = { d, A, n, v: 0, up: 0 };
  }
  // one slice of a pending horizon rebuild per frame; swap once the renderer has uploaded all of it
  farStep() {
    const F = this.farQ; if (!F) return;
    if (F.v >= F.n) {
      if (F.up < F.n) return;
      const g = this.farBack, front = this.far.geometry;
      g.setDrawRange(0, Infinity); g.boundingSphere = farSphere(F.d); this.far.geometry = g; this.far.position.set(F.d.x, 0, F.d.z);
      front.setDrawRange(0, 0); this.farBack = this.farUp.geometry = front; this.farQ = null; return;
    }
    const e = Math.min(F.n, F.v + FAR_SLICE), g = this.farBack;
    for (const [k, a, sz] of F.A) { const at = g.attributes[k]; at.array.set(a.subarray(F.v * sz, e * sz), F.v * sz); at.addUpdateRange(F.v * sz, (e - F.v) * sz); at.needsUpdate = true; }
    F.v = e;
  }
  lodFor(d) { const s = this.q.lodScale; return d < RINGS[0] * s ? 0 : d < RINGS[1] * s ? 1 : d < RINGS[2] * s ? 2 : 3; }
  update(pos, vel, budgetMs = 4) {
    this.focus.copy(pos).addScaledVector(vel, 2.0); this.farUpdate(pos); this.farStep();          // predictive: where the car will be in 2 s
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
    this.stats.buildMs = performance.now() - t0; this.stats.live = this.live.size; this.stats.queued = this.pending.size;
  }
  onChunk(w, d) { w.busy--; this.stats.gen++; this.stats.genMs = this.stats.genMs * 0.9 + d.ms * 0.1; this.cache.set(d.key, d); if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value); this.inbox.push(d); }
  build(d) {
    this.pending.delete(d.key);
    const k = this.key(d.cx, d.cz), old = this.live.get(k);
    const g = new THREE.Group(); g.position.set(d.cx * CHUNK, 0, d.cz * CHUNK);
    const T = d.terrain, tg = new THREE.BufferGeometry();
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
    g.userData = { lod: d.lod, inst }; g.matrixAutoUpdate = false; g.updateMatrix(); g.traverse(o => { if (o !== g) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
    this.scene.add(g); this.onAdd?.(g);
    if (old) this.dispose(old.group);
    this.live.set(k, { group: g, lod: d.lod, seen: performance.now(), inst });
    this.colliders.set(k, obst);
    this.stats.instances += inst - (old ? old.inst : 0);
  }
  drop(k) { const c = this.live.get(k); if (!c) return; this.dispose(c.group); this.live.delete(k); this.colliders.delete(k); this.veg.remove(k); this.stats.instances -= c.inst; }
  vegUpdate(camera) { this.veg.update(camera); this.stats.vegDrawn = this.veg.stats.drawn; }
  dispose(g) { this.scene.remove(g); g.traverse(o => { if (o.isMesh && !o.isInstancedMesh) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
  // Obstacles within radius r of (x,z): for the vehicle's collision pass.
  obstacles(x, z, out) {
    out.length = 0; const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.colliders.get(this.key(cx + a, cz + b)); if (l) for (const o of l) if (Math.abs(o.x - x) < 12 && Math.abs(o.z - z) < 12) out.push(o); }
    return out;
  }
}
