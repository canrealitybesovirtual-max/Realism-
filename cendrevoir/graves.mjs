// Cendrevoir: the old churchyard's graves (plan.mjs GRAVES). Instanced, one draw per part: kerbed beds (planted or a
// stone slab), sandstone tablets with rounded heads, stone and cast-iron crosses, tall family steles, flowers on some.
// Real sizes: beds 0.9 x 1.9 m, kerbs 15 cm, tablets 60 cm wide, 85-115 cm high. Colliders are built in build.mjs.
export function makeGraves(THREE, scene, P, tex, mergeGeometries) {
  const G = P.GRAVES; if (!G?.length) return;
  const T = 2;                                                          // texture tile (m): UVs in metres like the town's
  const box = (w, h, d, x = 0, y = 0, z = 0) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / T, uv.getY(i) * dims[f][1] / T); }
    return g.translate(x, y + h / 2, z);
  };
  const half = (r, d, x, y, z) => { const g = new THREE.CylinderGeometry(r, r, d, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);   // a rounded head
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 3 / T, uv.getY(i) * 0.3 / T); return g.translate(x, y, z); };
  const geo = {
    bed: mergeGeometries([box(0.92, 0.16, 0.14, 0, 0, -0.88), box(0.92, 0.16, 0.14, 0, 0, 0.88), box(0.14, 0.16, 1.62, -0.39, 0, 0), box(0.14, 0.16, 1.62, 0.39, 0, 0)]),
    slab: box(0.92, 0.2, 1.9),
    soil: new THREE.PlaneGeometry(0.64, 1.62).rotateX(-Math.PI / 2).translate(0, 0.14, 0),
    0: mergeGeometries([box(0.6, 0.62, 0.09), half(0.3, 0.09, 0, 0.62, 0), box(0.72, 0.1, 0.2, 0, 0, 0)]),
    1: mergeGeometries([box(0.42, 0.24, 0.3), box(0.11, 0.95, 0.1, 0, 0.24, 0), box(0.5, 0.11, 0.1, 0, 0.86, 0)]),
    2: mergeGeometries([box(0.05, 1.05, 0.05), box(0.46, 0.04, 0.04, 0, 0.78, 0), box(0.16, 0.04, 0.04, 0, 0.36, 0), box(0.2, 0.05, 0.12, 0, 0, 0)]),
    4: mergeGeometries([box(0.62, 0.35, 0.36), box(0.5, 1.05, 0.26, 0, 0.35, 0), box(0.6, 0.08, 0.34, 0, 1.4, 0), box(0.42, 0.22, 0.2, 0, 1.48, 0)]),
    bloom: box(0.07, 0.14, 0.07),
  };
  const stone = new THREE.MeshLambertMaterial({ map: tex.stone, color: 0xc9c3b6 }), sand = new THREE.MeshLambertMaterial({ map: tex.sandstone, color: 0xe2d2bc });
  const iron = new THREE.MeshLambertMaterial({ color: 0x1e2022 }), ivy = new THREE.MeshLambertMaterial({ map: tex.grass, color: 0xd8f0c0 }), gravel = new THREE.MeshLambertMaterial({ map: tex.setts, color: 0xffffff });
  const grey = new THREE.MeshLambertMaterial({ map: tex.stone, color: 0xd9d1c3 });                  // weathered tablets: a warm grey, lichen in the tone
  const bloom = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x220808 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), c = new THREE.Color();
  const add = (g, mat, list, place, col) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach((it, k) => { place(it, p, q, s); im.setMatrixAt(k, m4.compose(p, q, s)); if (col) im.setColorAt(k, col(it, k, c)); });
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  };
  const y0 = g => P.terrainY(g.p[0], g.p[1]);
  const bedAt = (g, pp, qq, ss) => { pp.set(g.p[0], y0(g), g.p[1] + 0.97); qq.identity(); ss.set(1, 1, 1); };
  const tone = (g, k, cc) => cc.setScalar(g.tone);
  add(geo.bed, stone, G.filter(g => g.kind !== 3), bedAt, tone);
  add(geo.slab, stone, G.filter(g => g.kind === 3), bedAt, tone);
  add(geo.soil, ivy, G.filter(g => g.kind !== 3 && g.planted), bedAt);                       // ivy over most beds, white gravel on the rest
  add(geo.soil, gravel, G.filter(g => g.kind !== 3 && !g.planted), bedAt);
  const headAt = (g, pp, qq, ss) => { pp.set(g.p[0], y0(g) - 0.04, g.p[1] - 0.03); qq.setFromEuler(e.set(g.tilt, 0, g.lean)); ss.set(1, g.kind === 2 ? 1 : g.h, 1); };
  add(geo[0], grey, G.filter(g => g.kind === 0), headAt, tone);
  add(geo[1], stone, G.filter(g => g.kind === 1), headAt, tone);
  add(geo[2], iron, G.filter(g => g.kind === 2), headAt);
  add(geo[4], sand, G.filter(g => g.kind === 4), (g, pp, qq, ss) => { headAt(g, pp, qq, ss); ss.set(1, 1, 1); }, (g, k, cc) => cc.setScalar(g.tone * 0.85));
  // flowers: a few blooms on the planted beds (chrysanthemums for All Saints, a month away)
  const fl = []; G.filter(g => g.flowers && g.planted && g.kind !== 3).forEach((g, i) => { for (let j = 0; j < 5; j++) fl.push({ g, j, i }); });
  const FC = ['#c8402e', '#e2b13a', '#e8e2d6', '#b04a8a', '#d9772a'];
  add(geo.bloom, bloom, fl, (f, pp, qq, ss) => { pp.set(f.g.p[0] - 0.22 + (f.j % 3) * 0.22, y0(f.g) + 0.12, f.g.p[1] + 0.35 + Math.floor(f.j / 3) * 0.22); qq.identity(); ss.set(1.4, 1, 1.4); },
    (f, k, cc) => cc.set(FC[(f.i + f.j * (f.i % 2 ? 1 : 0)) % FC.length]));
}
