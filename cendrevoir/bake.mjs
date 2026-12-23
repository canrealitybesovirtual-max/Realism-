// Cendrevoir: a prop built from many small meshes that never move, drawn as one mesh per material (bakeProp(THREE, group, merge)).
// Instanced, transparent and multi-material meshes stay as they are; the look does not change, only the number of draws.
export function bakeProp(THREE, G, merge) {
  G.updateMatrixWorld(true); const inv = G.matrixWorld.clone().invert(), by = new Map(), m4 = new THREE.Matrix4();
  G.traverse(o => { if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.transparent || o.children.length || !o.visible) return; const k = o.material.uuid + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : '') + o.renderOrder; if (!by.has(k)) by.set(k, []); by.get(k).push(o); });
  for (const L of by.values()) { if (L.length < 2) continue;
    const names = Object.keys(L[0].geometry.attributes).filter(n => L.every(o => o.geometry.attributes[n]));
    if (L.some(o => Object.keys(o.geometry.attributes).length !== names.length)) continue;
    const g = merge(L.map(o => { const s = o.geometry, q = s.index ? s.toNonIndexed() : s.clone(); q.morphAttributes = {}; q.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)); return q; })); if (!g) continue;
    const m = new THREE.Mesh(g, L[0].material); m.castShadow = L[0].castShadow; m.receiveShadow = L[0].receiveShadow; m.renderOrder = L[0].renderOrder; m.customDepthMaterial = L[0].customDepthMaterial; for (const o of L) { o.removeFromParent(); o.geometry.dispose(); } G.add(m); }
  return G;
}
