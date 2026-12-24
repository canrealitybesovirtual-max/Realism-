// Cendrevoir: fixtures put together from many small boxes (a phone box, a memorial, a notice board, a stork) were one draw a
// box. bakeParts() melts the still meshes under a group into one mesh a material; plain colours of one kind share a single
// vertex-coloured material, so they look exactly as before. movers: the groups inside that turn on their own; each keeps its own.
// Left alone: instanced meshes, whatever says frustumCulled = false, onBeforeRender or userData.cover / keep.
export function bakeParts(THREE, roots, { movers = [] } = {}) {
  const mv = new Set(movers), mats = new Map(), inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  const plain = m => (m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshBasicMaterial) && !m.map && !m.alphaMap && !m.emissiveMap && !m.normalMap && !m.envMap && !m.transparent && !m.vertexColors && !Object.hasOwn(m, 'onBeforeCompile') && !m.polygonOffset && !m.alphaTest;
  const own = n => { const list = [], walk = o => { for (const c of o.children) { if (mv.has(c)) continue; if (c.isMesh && !c.isInstancedMesh && c.frustumCulled && c.visible && !c.userData.cover && !c.userData.keep && !c.children.length && ![].concat(c.material).some(m => Object.hasOwn(m, 'onBeforeCompile')) && c.onBeforeRender === THREE.Object3D.prototype.onBeforeRender && !c.renderOrder) list.push(c); walk(c); } }; walk(n); return list; };
  let n0 = 0, n1 = 0;
  for (const root of [...roots, ...mv]) {
    root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert(); const by = new Map(), list = own(root); if (list.length < 2) continue;
    for (const o of list) { const g = o.geometry, arr = Array.isArray(o.material), gs = arr ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }], ix = g.index, tot = ix ? ix.count : g.attributes.position.count; rel.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(rel); const flip = rel.determinant() < 0;
      for (const q of gs) { const m = arr ? o.material[q.materialIndex] : o.material, p = plain(m), key = (p ? [m.type, m.side, m.shininess, m.specular?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.fog, m.flatShading, JSON.stringify(m.defines ?? 0)].join() : m.uuid) + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '');
        let b = by.get(key); if (!b) by.set(key, b = { m, p, o, key, P: [], N: [], U: [], C: [], vc: !p && m.vertexColors }); const at = g.attributes;
        for (let i = q.start, e = Math.min(tot, q.start + q.count); i < e; i++) { const w = flip ? i - i % 3 + (3 - i % 3) % 3 : i, k = ix ? ix.getX(w) : w; v.fromBufferAttribute(at.position, k).applyMatrix4(rel); b.P.push(v.x, v.y, v.z); v.fromBufferAttribute(at.normal, k).applyMatrix3(nm).normalize(); b.N.push(v.x, v.y, v.z); if (at.uv) b.U.push(at.uv.getX(k), at.uv.getY(k)); else b.U.push(0, 0); if (p) b.C.push(m.color.r, m.color.g, m.color.b); else if (b.vc) b.C.push(at.color.getX(k), at.color.getY(k), at.color.getZ(k)); } } }
    for (const o of list) o.removeFromParent(); n0 += list.length;
    for (const b of by.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3)); if (!b.p) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2)); if (b.p || b.vc) g.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3));
      let m = b.m; if (b.p) { const k = b.key.replace(/[cr]*$/, ''); m = mats.get(k); if (!m) { m = b.m.clone(); if (b.m.defines) m.defines = { ...b.m.defines }; m.color.set(0xffffff); m.vertexColors = true; mats.set(k, m); } }
      const q = new THREE.Mesh(g, m); q.castShadow = b.o.castShadow; q.receiveShadow = b.o.receiveShadow; q.userData.baked = 1; root.add(q); n1++; }
  }
  return [n0, n1];
}

// The town's shut doors are one mesh a material: a leaf that turns steps out of it and draws itself until it is shut again.
// (Its place in the merged mesh is folded to a point meanwhile.) leaves: { g, ang, want }; its own meshes stay where they are for
// whoever asks about the leaf, only their layer goes. Things hung on a leaf that swing by themselves (skip) are not taken.
export function shutDoors(THREE, scene, leaves, { skip = () => false } = {}) {
  const by = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3(), D = leaves.map(d => { d.g.updateWorldMatrix(true, true); const ms = []; const walk = o => { for (const c of o.children) { if (skip(c)) continue; if (c.isMesh && !Array.isArray(c.material) && !c.isInstancedMesh) ms.push(c); walk(c); } }; walk(d.g); return { d, ms, at: [], shut: true }; });
  for (const q of D) for (const o of q.ms) { const k = o.material.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '') + Object.keys(o.geometry.attributes).sort(); let b = by.get(k); if (!b) by.set(k, b = { o, a: Object.keys(o.geometry.attributes), A: {} }); const g = o.geometry, ix = g.index, n = ix ? ix.count : g.attributes.position.count, s = (b.A.position?.length ?? 0) / 3; nm.getNormalMatrix(o.matrixWorld);
    for (const a of b.a) { const t = g.attributes[a], out = b.A[a] ??= []; for (let i = 0; i < n; i++) { const j = ix ? ix.getX(i) : i; if (a === 'position' || a === 'normal') { v.fromBufferAttribute(t, j); if (a === 'position') v.applyMatrix4(o.matrixWorld); else v.applyMatrix3(nm).normalize(); out.push(v.x, v.y, v.z); } else for (let c = 0; c < t.itemSize; c++) out.push(t.getComponent(j, c)); } } q.at.push([b, s, n]); }
  for (const b of by.values()) { const g = new THREE.BufferGeometry(); for (const a of b.a) g.setAttribute(a, new THREE.Float32BufferAttribute(b.A[a], b.o.geometry.attributes[a].itemSize)); g.computeBoundingSphere(); g.computeBoundingBox(); b.home = g.attributes.position.array.slice(); b.m = new THREE.Mesh(g, b.o.material); b.m.castShadow = b.o.castShadow; b.m.receiveShadow = b.o.receiveShadow; b.m.renderOrder = b.o.renderOrder; b.m.matrixAutoUpdate = false; b.m.userData.steady = 1; b.m.userData.doors = 1; b.A = null; scene.add(b.m); }
  for (const q of D) for (const o of q.ms) o.userData.leaf = 1;                    // whoever else takes meshes off the camera's layer keeps off these: put back on it, every shut door was drawn twice from then on (outside.mjs)
  const put = (q, shut) => { q.shut = shut; for (const o of q.ms) { if (shut) o.layers.disable(0); else o.layers.enable(0); } for (const [b, s, n] of q.at) { const p = b.m.geometry.attributes.position, a = p.array; if (shut) a.set(b.home.subarray(s * 3, (s + n) * 3), s * 3); else for (let i = s * 3; i < (s + n) * 3; i += 3) { a[i] = b.home[s * 3]; a[i + 1] = b.home[s * 3 + 1]; a[i + 2] = b.home[s * 3 + 2]; } p.addUpdateRange(s * 3, n * 3); p.needsUpdate = true; } };
  for (const q of D) put(q, true); for (const b of by.values()) b.m.geometry.attributes.position.clearUpdateRanges();
  return { list: D, meshes: [...by.values()].map(b => b.m), update(held = false) { if (held) return; for (const q of D) { const shut = q.d.ang === 0 && q.d.want === 0; if (shut !== q.shut) { for (const [b] of q.at) b.m.geometry.attributes.position.clearUpdateRanges(); put(q, shut); } } } };
}
