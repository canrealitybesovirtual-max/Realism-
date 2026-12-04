// Vegetation instancing across all live chunks, LOD chosen per instance (not per chunk):
//  - every chunk registers its instance lists (world matrices precomputed once)
//  - per KIND and distance band one InstancedMesh per part, shared instance buffers, drawn once
//    for the whole world (draw calls = kinds x bands x parts, independent of chunk count)
//  - band membership is recomputed when the camera has moved 4 m or 0.25 s passed; near bands
//    are frustum-culled every frame (widened frustum, so head turns in VR never show holes);
//    the far impostor band is not culled (4 vertices per tree)
import * as THREE from 'three';
import { KIND, IREC } from '../gen/chunk.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
export class VegPool {
  constructor(scene, lib, q, onAdd) {
    Object.assign(this, { scene, lib, q, onAdd });
    this.chunks = new Map(); this.ref = new THREE.Vector3(1e9, 0, 0); this.refT = 0; this.dirty = true;
    this.kinds = KIND.map((k, ki) => {
      const L = lib[k]; if (!L || !L.bands.length) return null;
      const r = Math.max(L.size.x, L.size.z, L.size.y) * 0.6;
      return { k, ki, r, cy: L.size.y * 0.5, bands: L.bands.map((b, bi) => ({ ...b, last: bi === L.bands.length - 1, near: b.d !== Infinity, cap: 0, n: 0, meshes: [], cand: [], mat: null, col: null, inst: null })) };
    }).filter(Boolean);
    this.byKi = []; for (const K of this.kinds) this.byKi[K.ki] = K;
    this.maxD = Math.max(...this.kinds.map(K => { const d = K.bands[K.bands.length - 1].d; return d === Infinity ? 0 : d; }));
    this.stats = { instances: 0, drawn: 0 };
  }
  // world-space instance data for one chunk
  set(key, ox, oz, veg) {
    const per = [];
    veg.forEach((arr, ki) => {
      if (!arr) return; const n = arr.length / IREC, M = new Float32Array(n * 16), C = new Float32Array(n * 3), G = new Float32Array(n * 2), P = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const o = i * IREC; _v.set(arr[o] + ox, arr[o + 1] - 0.05, arr[o + 2] + oz); _e.set(arr[o + 5], arr[o + 3], arr[o + 6]); _q.setFromEuler(_e);
        const sc = arr[o + 4]; _s.set(sc, sc, sc); _m.compose(_v, _q, _s).toArray(M, i * 16);
        const t = arr[o + 7], hue = (((i * 2654435761) >>> 0) % 1000) / 1000 - 0.5;   // per-instance tint: brightness + a little hue
        C[i * 3] = t * (1 + hue * 0.08); C[i * 3 + 1] = t * (1 + Math.abs(hue) * 0.02); C[i * 3 + 2] = t * (1 - hue * 0.1);
        G[i * 2] = arr[o + 8] ?? 0.5; G[i * 2 + 1] = sc; P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
      }
      per.push({ ki, n, M, C, G, P });
    });
    this.chunks.set(key, { cx: ox + 64, cz: oz + 64, per }); this.dirty = true;
  }
  remove(key) { if (this.chunks.delete(key)) this.dirty = true; }
  ensure(K, b, n) {
    if (n <= b.cap) return;
    const cap = Math.max(16, Math.ceil(n * 1.4)), mat = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16), col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3), inst = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    mat.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage); inst.setUsage(THREE.DynamicDrawUsage);
    for (const m of b.meshes) { this.scene.remove(m); m.dispose(); }
    b.meshes = b.parts.map(p => {
      const g = p.geo; g.setAttribute('aInst', inst);
      const im = new THREE.InstancedMesh(g, p.mat, cap); im.instanceMatrix = mat; im.instanceColor = col; im.count = 0; im.frustumCulled = false;
      im.castShadow = !!p.shadow && this.q.shadows > 0; im.receiveShadow = true; if (p.depthMat) im.customDepthMaterial = p.depthMat;
      im.matrixAutoUpdate = false; this.scene.add(im); this.onAdd?.(im); return im;
    });
    Object.assign(b, { cap, mat, col, inst });
  }
  // classify every instance into a band (by distance from `pos`); near bands keep candidate lists
  classify(pos) {
    for (const K of this.kinds) for (const b of K.bands) { b.n = 0; b.cand.length = 0; }
    const far = [], R = this.maxD + 100;
    let total = 0;
    for (const c of this.chunks.values()) {
      const dc = Math.hypot(c.cx - pos.x, c.cz - pos.z) - 91;
      for (const e of c.per) {
        const K = this.byKi[e.ki]; if (!K) continue; total += e.n;
        const last = K.bands[K.bands.length - 1], hasFar = last.d === Infinity;
        if (dc > R && !hasFar) continue;
        if (dc > R) { far.push([K, e, 0, e.n]); continue; }   // whole chunk beyond every near band
        for (let i = 0; i < e.n; i++) {
          const dx = e.P[i * 3] - pos.x, dz = e.P[i * 3 + 2] - pos.z, d = Math.sqrt(dx * dx + dz * dz);
          let bi = 0; while (bi < K.bands.length && d > K.bands[bi].d) bi++;
          if (bi >= K.bands.length) continue;
          const b = K.bands[bi];
          if (b.near) b.cand.push(e, i); else far.push([K, e, i, i + 1]);
        }
      }
    }
    // far (impostor) band: filled now, no culling
    for (const K of this.kinds) { const b = K.bands[K.bands.length - 1]; if (b.near) continue; b.fill = 0; }
    const cnt = new Map(); for (const [K, e, a, z] of far) cnt.set(K, (cnt.get(K) || 0) + z - a);
    for (const [K, n] of cnt) this.ensure(K, K.bands[K.bands.length - 1], n);
    for (const [K, e, a, z] of far) {
      const b = K.bands[K.bands.length - 1];
      for (let i = a; i < z; i++) { const o = b.fill++; b.mat.array.set(e.M.subarray(i * 16, i * 16 + 16), o * 16); b.col.array.set(e.C.subarray(i * 3, i * 3 + 3), o * 3); b.inst.array.set(e.G.subarray(i * 2, i * 2 + 2), o * 2); }
    }
    for (const K of this.kinds) { const b = K.bands[K.bands.length - 1]; if (b.near) continue; const n = b.fill || 0; this.upload(b, n); }
    this.stats.instances = total;
  }
  upload(b, n) {
    if (!b.mat && n === 0) return;
    for (const m of b.meshes) { m.count = n; m.visible = n > 0; }
    for (const [a, sz] of [[b.mat, 16], [b.col, 3], [b.inst, 2]]) { a.clearUpdateRanges(); if (n) a.addUpdateRange(0, n * sz); a.needsUpdate = true; }
  }
  update(camera) {
    camera.updateMatrixWorld(); const pos = _v.setFromMatrixPosition(camera.matrixWorld).clone(), now = performance.now();
    if (this.dirty || pos.distanceToSquared(this.ref) > 16 || now - this.refT > 250) { this.classify(pos); this.ref.copy(pos); this.refT = now; this.dirty = false; }
    // widened frustum (fov x1.35 + 8 m behind) for the near bands
    const pc = camera.projectionMatrix.clone(); pc.elements[0] /= 1.45; pc.elements[5] /= 1.45;
    _f.setFromProjectionMatrix(_pm.multiplyMatrices(pc, camera.matrixWorldInverse));
    let drawn = 0;
    for (const K of this.kinds) for (const b of K.bands) {
      if (!b.near) { drawn += b.meshes[0]?.count || 0; continue; }
      const c = b.cand, n0 = c.length / 2; this.ensure(K, b, n0); let n = 0;
      for (let j = 0; j < c.length; j += 2) {
        const e = c[j], i = c[j + 1], sc = e.G[i * 2 + 1];
        _sph.center.set(e.P[i * 3], e.P[i * 3 + 1] + K.cy * sc, e.P[i * 3 + 2]); _sph.radius = K.r * sc + 2;
        if (_sph.center.distanceToSquared(pos) > 64 && !_f.intersectsSphere(_sph)) continue;
        b.mat.array.set(e.M.subarray(i * 16, i * 16 + 16), n * 16); b.col.array.set(e.C.subarray(i * 3, i * 3 + 3), n * 3); b.inst.array.set(e.G.subarray(i * 2, i * 2 + 2), n * 2); n++;
      }
      if (b.mat) this.upload(b, n); drawn += n;
    }
    this.stats.drawn = drawn;
  }
}
