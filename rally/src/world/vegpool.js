// Vegetation instancing across all live chunks, LOD chosen per instance (not per chunk):
//  - every chunk registers its instance lists (world matrices precomputed once)
//  - per KIND and distance band one InstancedMesh per part, shared instance buffers, drawn once
//    for the whole world (draw calls = kinds x bands x parts, independent of chunk count)
//  - near-band membership is recomputed when the camera has moved 4 m or a chunk came / went; near
//    bands are frustum-culled every frame (widened frustum, so head turns in VR never show holes)
//  - the far impostor band holds every instance of every live chunk in per-chunk blocks: a chunk
//    arriving writes (and uploads) only its block, a chunk leaving frees its block; the impostor
//    shader hides the instances a near band draws (veg.js IMPREF). Before, every 4 m of travel
//    re-copied and re-uploaded ~30k far matrices (2.7 MB), a frame spike several times a second.
//  - warm-up: the first frames show every band's meshes (count 0) so all shader programs, shadow
//    depth variants included (look.js CasterSets), compile during loading, not mid-stage
import * as THREE from 'three';
import { KIND, IREC } from '../gen/chunk.js';
import { IMPREF } from '../render/veg.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _f = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(), _pos = new THREE.Vector3(), _pc = new THREE.Matrix4();
export class VegPool {
  constructor(scene, lib, q, onAdd) {
    Object.assign(this, { scene, lib, q, onAdd });
    this.chunks = new Map(); this.ref = new THREE.Vector3(1e9, 0, 0); this.refT = 0; this.dirty = true;
    this.kinds = KIND.map((k, ki) => {
      const L = lib[k]; if (!L || !L.bands.length) return null;
      const r = Math.max(L.size.x, L.size.z, L.size.y) * 0.6;
      const K = { k, ki, r, cy: L.size.y * 0.5, bands: L.bands.map((b, bi) => ({ ...b, last: bi === L.bands.length - 1, near: b.d !== Infinity, cap: 0, n: 0, meshes: [], cand: [], mat: null, col: null, inst: null })) };
      const fb = K.bands[K.bands.length - 1];
      if (!fb.near) {   // far impostor band: per-chunk blocks, free list, high-water mark
        K.far = Object.assign(fb, { blocks: new Map(), free: [], fill: 0, dead: 0 });
        const dn = K.bands.length > 1 ? K.bands[K.bands.length - 2].d : 0; for (const p of fb.parts) if (p.impNear) p.impNear.value = dn;
      }
      return K;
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
    if (this.chunks.has(key)) this.remove(key);
    this.chunks.set(key, { cx: ox + 64, cz: oz + 64, per }); this.dirty = true; this.ver = (this.ver || 0) + 1;
    for (const e of per) { const K = this.byKi[e.ki]; if (K?.far) this.farAdd(K, key, e); }
  }
  remove(key) {
    if (!this.chunks.delete(key)) return;
    this.dirty = true; this.ver = (this.ver || 0) + 1;   // look.js CasterSets: the caster set changed for (const K of this.kinds) if (K.far) this.farRemove(K, key);
  }
  // ---- far band blocks
  farAdd(K, key, e) {
    const b = K.far, n = e.n; if (!n) return;
    let o = -1;
    for (let j = 0; j < b.free.length; j++) { const f = b.free[j]; if (f[1] >= n) { o = f[0]; f[0] += n; f[1] -= n; if (!f[1]) b.free.splice(j, 1); b.dead -= n; break; } }
    if (o < 0) { this.ensure(K, b, b.fill + n); o = b.fill; b.fill += n; }
    b.mat.array.set(e.M, o * 16); b.col.array.set(e.C, o * 3); b.inst.array.set(e.G, o * 2);
    let y0 = Infinity, y1 = -Infinity; for (let i = 0; i < n; i++) { const y = e.P[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    b.blocks.set(key, { o, n, e, x: e.P[0], y: (y0 + y1) / 2, z: e.P[2], r: Math.hypot(130, (y1 - y0) / 2) });
    // chunk centre (instance 0 is somewhere inside the chunk: 130 m covers the whole 128 m chunk from any point in it)
    this.farMark(b, o, n);
  }
  farRemove(K, key) {
    const b = K.far, B = b.blocks.get(key); if (!B) return;
    b.blocks.delete(key);
    const M = b.mat.array; for (let i = B.o; i < B.o + B.n; i++) M[i * 16 + 15] = 0;   // dead slot: the impostor shader drops it
    b.free.push([B.o, B.n]); b.dead += B.n;
    // free blocks at the tail lower the high-water mark
    b.free.sort((x, y) => x[0] - y[0]);
    while (b.free.length && b.free[b.free.length - 1][0] + b.free[b.free.length - 1][1] === b.fill) { const f = b.free.pop(); b.fill = f[0]; b.dead -= f[1]; }
    // merge neighbouring free blocks (fewer, bigger holes)
    for (let j = b.free.length - 1; j > 0; j--) { const a = b.free[j - 1], c = b.free[j]; if (a[0] + a[1] === c[0]) { a[1] += c[1]; b.free.splice(j, 1); } }
    if (b.dead > 4096 && b.dead > b.fill * 0.5) { this.farCompact(K); return; }
    this.farMark(b, B.o, B.n, true);
  }
  farCompact(K) {   // rare: repack the live blocks (one full upload)
    const b = K.far; let o = 0;
    for (const B of b.blocks.values()) { b.mat.array.set(B.e.M, o * 16); b.col.array.set(B.e.C, o * 3); b.inst.array.set(B.e.G, o * 2); B.o = o; o += B.n; }
    b.fill = o; b.free.length = 0; b.dead = 0;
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
  }
  // near-band candidate lists by distance from `pos` (the far band is static, see farAdd)
  classify(pos) {
    for (const K of this.kinds) for (const b of K.bands) if (b.near) b.cand.length = 0;
    const R = this.maxD + 100;
    let total = 0;
    for (const c of this.chunks.values()) {
      const dc = Math.hypot(c.cx - pos.x, c.cz - pos.z) - 91;
      for (const e of c.per) {
        const K = this.byKi[e.ki]; if (!K) continue; total += e.n;
        if (dc > R) continue;   // whole chunk beyond every near band
        const B = K.bands, nb = B.length;
        for (let i = 0; i < e.n; i++) {
          const dx = e.P[i * 3] - pos.x, dz = e.P[i * 3 + 2] - pos.z, d = Math.sqrt(dx * dx + dz * dz);
          let bi = 0; while (bi < nb && d > B[bi].d) bi++;
          if (bi < nb && B[bi].near) B[bi].cand.push(e, i);
        }
      }
    }
    IMPREF.value.copy(pos);   // the impostor shader hides what the near bands now draw (same test, same point)
    this.stats.instances = total;
  }
  upload(b, n) {
    if (!b.mat && n === 0) return;
    for (const m of b.meshes) { m.count = n; m.visible = n > 0 || this.warmFrames > 0; }
    for (const [a, sz] of [[b.mat, 16], [b.col, 3], [b.inst, 2]]) { a.clearUpdateRanges(); if (n) a.addUpdateRange(0, n * sz); a.needsUpdate = true; }
  }
  update(camera) {
    if (this.warmFrames === undefined) {   // first frame (loading): every band's meshes exist and draw (count 0) for a few frames
      this.warmFrames = 4; for (const K of this.kinds) for (const b of K.bands) this.ensure(K, b, 16);
    }
    camera.updateMatrixWorld(); const pos = _pos.setFromMatrixPosition(camera.matrixWorld), now = performance.now();
    if (this.dirty || pos.distanceToSquared(this.ref) > 16) { this.classify(pos); this.ref.copy(pos); this.refT = now; this.dirty = false; }
    // widened frustum (fov x1.35 + 8 m behind) for the near bands
    const pc = _pc.copy(camera.projectionMatrix); pc.elements[0] /= 1.45; pc.elements[5] /= 1.45;
    _f.setFromProjectionMatrix(_pm.multiplyMatrices(pc, camera.matrixWorldInverse));
    let drawn = 0;
    for (const K of this.kinds) for (const b of K.bands) {
      if (!b.near) { drawn += b.meshes[0]?.count || 0; continue; }
      const c = b.cand, n0 = c.length / 2; this.ensure(K, b, n0); let n = 0;
      for (let j = 0; j < c.length; j += 2) {
        const e = c[j], i = c[j + 1], sc = e.G[i * 2 + 1];
        _sph.center.set(e.P[i * 3], e.P[i * 3 + 1] + K.cy * sc, e.P[i * 3 + 2]); _sph.radius = K.r * sc + 2;
        if (_sph.center.distanceToSquared(pos) > 64 && !_f.intersectsSphere(_sph)) continue;
        const M = b.mat.array, C = b.col.array, I = b.inst.array;   // plain copies: subarray() views here were ~1k short-lived objects per frame
        for (let k = 0; k < 16; k++) M[n * 16 + k] = e.M[i * 16 + k];
        C[n * 3] = e.C[i * 3]; C[n * 3 + 1] = e.C[i * 3 + 1]; C[n * 3 + 2] = e.C[i * 3 + 2]; I[n * 2] = e.G[i * 2]; I[n * 2 + 1] = e.G[i * 2 + 1]; n++;
      }
      if (b.mat) this.upload(b, n); drawn += n;
    }
    this.stats.drawn = drawn;
    if (this.warmFrames > 0 && --this.warmFrames === 0) for (const K of this.kinds) for (const b of K.bands) for (const m of b.meshes) m.visible = m.count > 0;
  }
}
