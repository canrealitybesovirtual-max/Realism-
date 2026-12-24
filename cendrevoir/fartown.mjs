// Cendrevoir: the town as it is seen from the castle's hill and Haut-Val, 300 to 700 m off. What is under half a pixel from
// up there is left out and the rest is drawn in one piece per material: its own walls, roofs, streets and trees in about 20
// draws instead of 200. Built the first time you are up there, a few meshes a frame; until it is ready the town stays whole.
// The town's own meshes leave the camera's layer meanwhile, whatever they are: rooms, street furniture, birds, boats.
export function makeFarTown(THREE, scene, { M, box, dirty, group }) {           // box: x0, z0, x1, z1 of the town with its walls
  const S = { on: false, ready: false, tris: 0, hidden: 0 }, AREA = 0.3; let todo = null, acc = null, made = [], off = [];
  const TREES = new Set([M.leafp, M.bark, M.barkp, M.needles, M.pine]), SKIP = new Set([M.water, M.bed, M.hills, M.vines, M.glazing, M.glazingOut]);
  const b3 = new THREE.Box3(), inTown = m => { if (m.isInstancedMesh) { if (!m.boundingBox) m.computeBoundingBox(); b3.copy(m.boundingBox); } else { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b3.copy(m.geometry.boundingBox); } b3.applyMatrix4(m.matrixWorld); return b3.min.x > box[0] && b3.max.x < box[2] && b3.min.z > box[1] && b3.max.z < box[3]; };
  const part = m => m.isMesh && !m.isInstancedMesh && m.userData.town === 1 && !Array.isArray(m.material) && m.material.isMeshLambertMaterial && !m.material.transparent && !SKIP.has(m.material) && !String(m.userData.chunk ?? '').startsWith('in:') && ['normal', 'uv', 'color'].every(k => m.geometry.attributes[k]?.itemSize >= 2);
  function gather() { todo = []; acc = new Map(); scene.updateMatrixWorld(); scene.traverseVisible(m => { if (part(m) && inTown(m)) todo.push(m); }); }
  function take(m) {
    const G = m.geometry, p = G.attributes.position, n = G.attributes.normal, u = G.attributes.uv, c = G.attributes.color, I = G.index, N = I ? I.count : p.count, w = m.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(w), V = [0, 1, 2].map(() => new THREE.Vector3()), e = new THREE.Vector3(), f = new THREE.Vector3();
    let a = acc.get(m.material); if (!a) acc.set(m.material, a = { p: [], n: [], u: [], c: [], cast: false }); a.cast ||= m.castShadow;
    for (let i = 0; i + 2 < N; i += 3) { const id = [0, 1, 2].map(k => (I ? I.getX(i + k) : i + k)); id.forEach((q, k) => V[k].fromBufferAttribute(p, q).applyMatrix4(w));
      if (e.subVectors(V[1], V[0]).cross(f.subVectors(V[2], V[0])).length() < AREA * 2) continue;
      id.forEach((q, k) => { a.p.push(V[k].x, V[k].y, V[k].z); f.fromBufferAttribute(n, q).applyMatrix3(nm).normalize(); a.n.push(f.x, f.y, f.z); a.u.push(u.getX(q), u.getY(q)); a.c.push(c.getX(q), c.getY(q), c.getZ(q)); }); }
  }
  function finish() {
    for (const [mat, a] of acc) { if (!a.p.length) continue; const g = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', a.p, 3], ['normal', a.n, 3], ['uv', a.u, 2], ['color', a.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.name = 'far town'; m.castShadow = a.cast; m.receiveShadow = true; m.visible = false; scene.add(m); made.push(m); S.tris += a.p.length / 9; }
    acc = todo = null; S.ready = true;
  }
  // everything of the town's but its trees, water, glows and smoke (nor sight.mjs's stand-ins, this far town's own among them); what is never
  // culled by its box goes along with you: rain, snow and your own shadow are born at the town's middle and were gone up here
  const small = m => (m.isMesh || m.isLine || m.isPoints) && m.frustumCulled && m.geometry?.attributes?.position && !made.includes(m) && !m.userData.proxy && !TREES.has(m.material) && !SKIP.has(m.material) && m.userData.far !== 1 && !m.isPoints && !(m.material.transparent && m.material.blending === THREE.AdditiveBlending) && m.name !== 'hill ground';
  function show(on) {
    S.on = on; for (const m of made) m.visible = on; if (!on) { for (const m of off) m.layers.enable(0); off = []; dirty?.(); return; }
    scene.traverse(m => { if (m.userData.proxy || m.userData.leaf || !small(m) || !m.layers.isEnabled(0)) return; for (let q = m; q; q = q.parent) if (q.isCamera || q === group) return; if (inTown(m)) { m.layers.disable(0); off.push(m); } }); S.hidden = off.length;
  }
  // want: you are far up the hill; the season's sheets (snow, leaves) are in the shared materials, so they follow by themselves
  function update(want) {
    if (want === S.on) return S.on; if (!want) { show(false); return false; }
    if (!S.ready) { if (!todo) { gather(); return false; } const t = performance.now(); while (todo.length && performance.now() - t < 3) take(todo.pop()); if (todo.length) return false; finish(); }
    show(true); return true;
  }
  return { S, update, meshes: () => made };
}
