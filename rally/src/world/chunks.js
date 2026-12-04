// Spatial chunk streaming. Workers generate; the main thread turns results into meshes under a
// per-frame time budget. Chunks are requested nearest-first around a point that leads the car
// by its velocity, upgraded / downgraded in LOD without holes (the old mesh stays until the new
// one is in), and dropped 4 s after leaving the radius. Generated data is cached (LRU).
import * as THREE from 'three';
import { CHUNK, KIND, IREC } from '../gen/chunk.js';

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
  }
  key(cx, cz) { return cx + ',' + cz; }
  // Horizon: one coarse mesh out to q.farField, rebuilt (in a worker) every 700 m of travel.
  farUpdate(pos) {
    if (!this.q.farField || this.farBusy) return;
    if (this.farAt && Math.hypot(pos.x - this.farAt.x, pos.z - this.farAt.z) < 700) return;
    this.farBusy = true; this.farAt = pos.clone();
    this.workers[0].postMessage({ type: 'far', x: Math.round(pos.x), z: Math.round(pos.z), size: this.q.farField * 2, res: 160, inner: this.q.view * 0.92 });
  }
  onFar(d) {
    this.farBusy = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(d.col, 3)); g.setIndex(new THREE.BufferAttribute(d.idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere();
    if (!this.farMat) this.farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8 });
    const m = new THREE.Mesh(g, this.farMat); m.position.set(d.x, 0, d.z); m.renderOrder = -0.5;
    if (this.far) { this.scene.remove(this.far); this.far.geometry.dispose(); }
    this.far = m; this.scene.add(m); this.onAdd?.(m);
  }
  lodFor(d) { const s = this.q.lodScale; return d < RINGS[0] * s ? 0 : d < RINGS[1] * s ? 1 : d < RINGS[2] * s ? 2 : 3; }
  update(pos, vel, budgetMs = 4) {
    this.focus.copy(pos).addScaledVector(vel, 2.0); this.farUpdate(pos);          // predictive: where the car will be in 2 s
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
    const t0 = performance.now();
    while (this.inbox.length && performance.now() - t0 < budgetMs) this.build(this.inbox.shift());
    this.stats.buildMs = performance.now() - t0; this.stats.live = this.live.size; this.stats.queued = this.pending.size;
  }
  onChunk(w, d) { w.busy--; this.stats.gen++; this.stats.genMs = this.stats.genMs * 0.9 + d.ms * 0.1; this.cache.set(d.key, d); if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value); this.inbox.push(d); }
  build(d) {
    this.pending.delete(d.key);
    const k = this.key(d.cx, d.cz), old = this.live.get(k);
    const g = new THREE.Group(); g.position.set(d.cx * CHUNK, 0, d.cz * CHUNK);
    const T = d.terrain, tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(T.pos, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(T.nor, 3));
    tg.setAttribute('aMat', new THREE.BufferAttribute(T.mat, 4)); tg.setAttribute('aAux', new THREE.BufferAttribute(T.aux, 3)); tg.setIndex(new THREE.BufferAttribute(T.idx, 1));
    tg.computeBoundingSphere();
    const tm = new THREE.Mesh(tg, this.mats.terrain); tm.receiveShadow = d.lod <= 1; g.add(tm);
    if (d.road) {
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(d.road.pos, 3));
      rg.setAttribute('aRU', new THREE.BufferAttribute(d.road.uv, 2)); rg.setAttribute('aSf', new THREE.BufferAttribute(d.road.sf, 2)); rg.setIndex(new THREE.BufferAttribute(d.road.idx, 1));
      rg.computeVertexNormals(); rg.computeBoundingSphere();
      const rm = new THREE.Mesh(rg, this.mats.road); rm.receiveShadow = true; g.add(rm);
    }
    let inst = 0; const tier = Math.min(2, d.lod), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const obst = [];
    d.veg.forEach((arr, ki) => {
      if (!arr) return; const kind = KIND[ki], parts = this.lib[kind]?.[tier]; const n = arr.length / IREC;
      if (d.lod <= 1) for (let i = 0; i < n; i++) {   // physics obstacles (trees, rocks, logs, stumps)
        const o = i * IREC, sc = arr[o + 4], x = arr[o] + d.cx * CHUNK, z = arr[o + 2] + d.cz * CHUNK;
        if (ki <= 3) obst.push({ t: 0, x, z, y: arr[o + 1], r: (this.lib[kind].trunkR || 0.25) * sc + 0.05, h: 30 });
        else if (kind === 'rock' || kind === 'mossRock') { const sz = this.lib[kind].size; obst.push({ t: 1, x, z, y: arr[o + 1], r: Math.max(sz.x, sz.z) * 0.42 * sc, h: sz.y * sc }); }
        else if (kind === 'stump') obst.push({ t: 1, x, z, y: arr[o + 1], r: 0.35 * sc, h: 0.6 * sc });
      }
      if (!parts || !parts.length) return;
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geo, p.mat, n);
        for (let i = 0; i < n; i++) {
          const o = i * IREC; v.set(arr[o], arr[o + 1] - 0.05, arr[o + 2]); e.set(arr[o + 5], arr[o + 3], arr[o + 6]); qq.setFromEuler(e);
          const sc = arr[o + 4]; s.set(sc, sc, sc); im.setMatrixAt(i, m4.compose(v, qq, s));
          if (p.mat.vertexColors !== true) { /* tint via instanceColor */ }
        }
        if (n && 'setColorAt' in im) { const col = new THREE.Color(); for (let i = 0; i < n; i++) { const t = arr[i * IREC + 7]; im.setColorAt(i, col.setRGB(t, t * (0.97 + 0.06 * (i % 3) / 2), t * 0.95)); } }
        im.computeBoundingSphere(); im.castShadow = p.shadow && d.lod === 0 && this.q.shadows > 0; im.receiveShadow = d.lod === 0;
        g.add(im); inst += n;
      }
    });
    g.userData = { lod: d.lod, inst }; g.matrixAutoUpdate = false; g.updateMatrix(); g.traverse(o => { if (o !== g) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
    this.scene.add(g); this.onAdd?.(g);
    if (old) this.dispose(old.group);
    this.live.set(k, { group: g, lod: d.lod, seen: performance.now(), inst });
    this.colliders.set(k, obst);
    this.stats.instances = [...this.live.values()].reduce((a, c) => a + c.inst, 0);
  }
  drop(k) { const c = this.live.get(k); if (!c) return; this.dispose(c.group); this.live.delete(k); this.colliders.delete(k); }
  dispose(g) { this.scene.remove(g); g.traverse(o => { if (o.isMesh && !o.isInstancedMesh) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
  // Obstacles within radius r of (x,z): for the vehicle's collision pass.
  obstacles(x, z, out) {
    out.length = 0; const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.colliders.get(this.key(cx + a, cz + b)); if (l) for (const o of l) if (Math.abs(o.x - x) < 12 && Math.abs(o.z - z) < 12) out.push(o); }
    return out;
  }
}
