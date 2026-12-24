// Cendrevoir: what the trees drop in early October, each under its own tree. Plane trees: the bristly seed balls on
// their stalks; limes: the little round nutlets hanging from a pale bract; horse chestnuts: glossy conkers and their
// split spiny husks; oaks: acorns, some still in their cups; apple trees: red and yellow windfalls on the soil (a few
// going brown) and apples still in the crown. Laid on the drawn surface (a ray down onto the town, flat faces near the
// ground only), denser near the trunk, out to the crown's edge; never on the canal side of the quay wall.
export function makeTreefall(THREE, scene, P, crowns) {
  const H = (a, b) => { const h = Math.sin(a * 63.71 + b * 171.37) * 43758.5453; return h - Math.floor(h); };
  const meshes = []; scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes.position.count > 24 && !o.material?.transparent && o.visible) meshes.push(o); });
  const ray = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const surf = (x, z) => { const g = P.terrainY(x, z); o.set(x, g + 1.2, z); ray.set(o, dn); ray.far = 2; const h = ray.intersectObjects(meshes, false)[0];
    if (!h || !h.face) return null; const ny = h.face.normal.clone().transformDirection(h.object.matrixWorld).y; return ny > 0.84 && Math.abs(h.point.y - g) < 0.35 ? h.point.y : null; };
  const onGrave = (x, z) => (P.GRAVES ?? []).some(g => Math.abs(x - g.p[0]) < 0.6 && z > g.p[1] - 0.35 && z < g.p[1] + 2.15);   // stones and kerbed beds are drawn apart (graves.mjs)
  const quaySide = (z) => Math.abs(z) < P.CANAL.wharf + P.CANAL.parapetT + 0.1;           // the wharf and the water: nothing lands there
  const kinds = { seed: [], lime: [], conker: [], husk: [], acorn: [], cup: [], apple: [], crownApple: [] };
  const spread = (t, R, n, list, seed, lift = 0.0) => {
    for (let k = 0; k < n; k++) {
      const a = H(seed, k) * 6.283, d = 0.35 + R * Math.sqrt(H(k, seed + 1)) * (0.4 + 0.6 * H(seed + 2, k)), x = t.p[0] + Math.cos(a) * d, z = t.p[1] + Math.sin(a) * d;
      if (quaySide(z) || onGrave(x, z)) continue; const y = surf(x, z); if (y == null) continue;
      list.push({ x, y: y + lift, z, r: H(k, seed + 3) * 6.28, t: H(seed + 4, k), seed: seed * 31 + k });
    }
  };
  const crownOf = t => crowns.find(c => c.t === t);
  P.TREES.forEach((t, i) => {
    const c = crownOf(t), R = c ? c.rx : t.kind === 'lime' ? 2.2 : 2.8;
    if (t.kind === 'plane') spread(t, R, 6 + Math.floor(H(i, 1) * 6), kinds.seed, i * 7 + 1);
    else if (t.kind === 'lime') spread(t, R, 22, kinds.lime, i * 7 + 2);
    else if (t.kind === 'chestnut') { spread(t, R, 46, kinds.conker, i * 7 + 3); spread(t, R * 0.9, 26, kinds.husk, i * 7 + 4); }
    else if (t.kind === 'oak') { spread(t, R, 70, kinds.acorn, i * 7 + 5); spread(t, R, 26, kinds.cup, i * 7 + 6); }
    else if (t.kind === 'apple') {
      spread(t, R * 1.1, 9 + Math.floor(H(i, 2) * 8), kinds.apple, i * 7 + 7);
      if (c) for (let k = 0; k < 26; k++) {                                                      // apples still on the tree: on the crown's lower half
        const a = H(i, 40 + k) * 6.283, el = -0.5 + H(41 + k, i) * 0.9, rr = 0.6 + 0.35 * H(i, 80 + k);
        kinds.crownApple.push({ x: t.p[0] + Math.cos(a) * Math.cos(el) * c.rx * rr, y: P.terrainY(t.p[0], t.p[1]) + c.cy + Math.sin(el) * c.ry * rr, z: t.p[1] + Math.sin(a) * Math.cos(el) * c.rx * rr, r: 0, t: H(k, i + 9), seed: i * 97 + k });
      }
    }
  });
  // the shapes (metres), each lying on y = 0
  const jitter = (g, a, s) => { const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const f = 1 + (H(k, s) - 0.5) * a; p.setXYZ(k, p.getX(k) * f, p.getY(k) * f, p.getZ(k) * f); } g.computeVertexNormals(); return g; };
  const G = {
    seed: jitter(new THREE.IcosahedronGeometry(0.0135, 1), 0.45, 3).translate(0, 0.012, 0),
    lime: new THREE.SphereGeometry(0.0045, 5, 3).translate(0, 0.004, 0),
    conker: new THREE.SphereGeometry(0.016, 7, 5).scale(1, 0.78, 0.9).translate(0, 0.012, 0),
    husk: jitter(new THREE.IcosahedronGeometry(0.023, 1), 0.6, 7).scale(1, 0.7, 1).translate(0, 0.015, 0),
    acorn: new THREE.SphereGeometry(0.009, 6, 4).scale(1, 1, 1.75).translate(0, 0.008, 0),
    cup: new THREE.SphereGeometry(0.009, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI).translate(0, 0.009, 0),
    apple: new THREE.SphereGeometry(0.036, 8, 6).scale(1, 0.92, 1).translate(0, 0.032, 0),
    crownApple: new THREE.SphereGeometry(0.036, 7, 5),
  };
  const lam = c => new THREE.MeshLambertMaterial({ color: c }), phong = (c, sh) => new THREE.MeshPhongMaterial({ color: c, shininess: sh, specular: 0x3a2a20 });
  const MAT = { seed: lam(0x6b4b2b), lime: lam(0xa8a060), conker: phong(0xffffff, 60), husk: lam(0x7b7444), acorn: phong(0xffffff, 30), cup: lam(0x6a5a40), apple: phong(0xffffff, 25), crownApple: phong(0xffffff, 25) };
  const COL = {
    conker: t => [0.38 + 0.08 * t, 0.16 + 0.04 * t, 0.07], acorn: t => t < 0.5 ? [0.55, 0.42, 0.22] : [0.5, 0.55, 0.28],
    apple: t => t < 0.12 ? [0.36, 0.24, 0.12] : t < 0.6 ? [0.72, 0.12 + t * 0.12, 0.08] : [0.84, 0.66, 0.18], crownApple: t => t < 0.6 ? [0.74, 0.14, 0.08] : [0.86, 0.7, 0.2],
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), counts = {}, meshOf = {};
  for (const k of Object.keys(kinds)) {
    const L = kinds[k]; counts[k] = L.length; if (!L.length) continue;
    const im = new THREE.InstancedMesh(G[k], MAT[k], L.length);
    L.forEach((d, i) => { const tilt = k === 'acorn' || k === 'conker' ? 0.2 : 0; q.setFromEuler(e.set((H(d.seed, 1) - 0.5) * tilt, d.r, (H(d.seed, 2) - 0.5) * tilt));
      const s = 0.85 + 0.3 * d.t; im.setMatrixAt(i, m4.compose(new THREE.Vector3(d.x, d.y, d.z), q, new THREE.Vector3(s, s, s))); if (COL[k]) im.setColorAt(i, c.setRGB(...COL[k](d.t))); });
    im.receiveShadow = true; im.castShadow = k === 'crownApple'; im.computeBoundingSphere(); scene.add(im); meshOf[k] = im;
  }
  meshes.length = 0;   // (a list of every mesh, kept alive by the functions above, holds on to what is taken out of the scene later)
  return { counts, meshOf, at: Object.fromEntries(Object.entries(kinds).map(([k, L]) => [k, L.slice(0, 3).map(d => [+d.x.toFixed(2), +d.y.toFixed(3), +d.z.toFixed(2)])])) };
}
