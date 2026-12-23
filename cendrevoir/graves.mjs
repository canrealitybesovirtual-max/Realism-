// Cendrevoir: the old churchyard's graves (plan.mjs GRAVES). Instanced, one draw per part: kerbed beds (planted or a
// stone slab), sandstone tablets with rounded heads, stone and cast-iron crosses, tall family steles, flowers on some.
// Real sizes: beds 0.9 x 1.9 m, kerbs 15 cm, tablets 60 cm wide, 85-115 cm high. Colliders are built in build.mjs.
import { wets } from './wet.mjs';
import { grainTex, pebbleTex } from './squares.mjs';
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
  };
  const grain = grainTex(THREE);                                          // cut stone in one piece: no ashlar joints across a cross
  const stone = wets(new THREE.MeshLambertMaterial({ map: grain, color: 0xaea89b })), sand = wets(new THREE.MeshLambertMaterial({ map: grain, color: 0xa8705a }));
  const iron = new THREE.MeshLambertMaterial({ color: 0x1e2022 }), ivy = new THREE.MeshLambertMaterial({ map: tex.grass, color: 0xd8f0c0 }), gravel = wets(new THREE.MeshLambertMaterial({ map: pebbleTex(THREE), color: 0xd8d4ca }));
  const grey = wets(new THREE.MeshLambertMaterial({ map: grain, color: 0xa19d92 }));                  // weathered tablets: a warm grey, lichen in the tone
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), c = new THREE.Color();
  const add = (g, mat, list, place, col) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach((it, k) => { place(it, p, q, s); im.setMatrixAt(k, m4.compose(p, q, s)); if (col) im.setColorAt(k, col(it, k, c)); });
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im;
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
  // Toussaint chrysanthemums (chrysanthèmes boules): pots set on the graves from late September for All Saints. A clay,
  // glazed or black plastic pot (Ø 22 cm) holding a cushion dome Ø 36-48 cm: lumpy dark foliage at the base, the dome
  // covered in small double flowers (each a little cone of petals), the colour per plant (bronze, yellow, white,
  // burgundy, mauve, pink, orange). Instanced: one draw each for pots, foliage and flowers.
  const hm = i => { const h = Math.sin(i * 91.7 + 47.3) * 43758.5453; return h - Math.floor(h); };
  const potG = new THREE.LatheGeometry([[0, 0], [0.078, 0], [0.083, 0.012], [0.105, 0.118], [0.118, 0.122], [0.118, 0.142], [0.104, 0.142], [0.102, 0.13], [0, 0.13]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
  const R = 0.19, SY = 0.8, Y0 = 0.145;
  const leafG = (() => { const g = new THREE.SphereGeometry(R * 0.9, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.62); g.scale(1, SY, 1); g.translate(0, Y0, 0);
    const pos = g.attributes.position, col = []; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i) - Y0, z = pos.getZ(i), k = 1 + (hm(i * 3.1) - 0.5) * 0.12;
      pos.setXYZ(i, x * k, y * k + Y0, z * k); const t = 0.55 + hm(i * 5.7) * 0.45; col.push(0.13 * t, 0.24 * t, 0.1 * t); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g; })();
  const flowerG = (() => { const pos = [], col = [], nor = [], N = 190, ga = Math.PI * (3 - Math.sqrt(5)), t = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), c0 = new THREE.Vector3();
    for (let i = 0; i < N; i++) {                                       // golden-spiral spacing, from the top down past the dome's widest point
      const u = i / (N - 1), phi = Math.asin(-0.22 + 1.22 * Math.sqrt(1 - u)), th = i * ga, cp = Math.cos(phi);
      c0.set(R * cp * Math.cos(th), R * SY * Math.sin(phi), R * cp * Math.sin(th)); n.set(c0.x / (R * R), c0.y / (R * R * SY * SY), c0.z / (R * R)).normalize();
      c0.addScaledVector(n, hm(i) * 0.007); c0.y += Y0;
      t.set(0, 1, 0).cross(n); if (t.lengthSq() < 1e-4) t.set(1, 0, 0); t.normalize(); b.crossVectors(n, t);
      const r = 0.021 + hm(i * 2.3) * 0.007, v = 0.76 + hm(i * 4.1) * 0.3, a0 = hm(i * 6.9) * 6.28, P = (a, rr, h) => [c0.x + (t.x * Math.cos(a) + b.x * Math.sin(a)) * rr + n.x * h, c0.y + (t.y * Math.cos(a) + b.y * Math.sin(a)) * rr + n.y * h, c0.z + (t.z * Math.cos(a) + b.z * Math.sin(a)) * rr + n.z * h];
      const top = P(0, 0, 0.007), ring = [];                           // a double flower: 10 petal tips round a low raised centre
      for (let k = 0; k < 10; k++) ring.push(P(a0 + k * Math.PI / 5, k % 2 ? r * 0.62 : r, k % 2 ? 0.004 : 0));
      for (let k = 0; k < 10; k++) { pos.push(...top, ...ring[k], ...ring[(k + 1) % 10]); const e0 = k % 2 ? 0.9 : 0.8, e1 = k % 2 ? 0.8 : 0.9;
        col.push(v * 1.05, v * 1.03, v * 0.95, v * e0, v * e0, v * e0, v * e1, v * e1, v * e1);
        for (let q = 0; q < 3; q++) nor.push(n.x, n.y, n.z); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; })();
  const pots = []; let pi = 0;
  G.forEach((g, gi) => { if (!g.flowers) return; const two = hm(gi + 0.3) < 0.42, onSlab = g.kind === 3;
    const xs = two ? [-0.2, 0.2] : [(hm(gi + 0.7) - 0.5) * 0.2];
    xs.forEach(dx => pots.push({ x: g.p[0] + dx + (hm(pi * 1.3) - 0.5) * 0.04, y: y0(g) + (onSlab ? 0.2 : 0.14), z: g.p[1] + (onSlab ? 0.62 : 0.42) + (hm(pi * 2.9) - 0.5) * 0.08, s: 0.85 + hm(pi * 3.7) * 0.32, rot: hm(pi * 5.1) * 6.28, pc: hm(pi * 7.3), fc: Math.floor(hm(pi * 11.9) * 7), i: pi++ })); });
  // All Saints' brings a pot or two to nearly every grave (the rest of the year only the first ones: seasonlooks.mjs)
  const potsNow = pots.length;
  G.forEach((g, gi) => { const have = !!g.flowers, n = have ? (hm(gi + 5.3) < 0.4 ? 1 : 0) : hm(gi + 6.1) < 0.85 ? (hm(gi + 7.7) < 0.35 ? 2 : 1) : 0;
    for (let k = 0; k < n; k++) pots.push({ x: g.p[0] + (n > 1 ? (k ? 0.2 : -0.2) : (hm(gi + 8.9) - 0.5) * 0.22), y: y0(g) + (g.kind === 3 ? 0.2 : 0.14), z: g.p[1] + (g.kind === 3 ? 0.62 : 0.42) + (have ? 0.5 : 0) + (hm(pi * 2.9) - 0.5) * 0.08, s: 0.85 + hm(pi * 3.7) * 0.32, rot: hm(pi * 5.1) * 6.28, pc: hm(pi * 7.3), fc: Math.floor(hm(pi * 11.9) * 7), i: pi++ }); });
  const MUM = ['#b8642a', '#e2b030', '#efebe2', '#7c1f30', '#a6508c', '#d87a98', '#de7a2a'], POT = ['#a85a36', '#b8683e', '#3c5a40', '#26282a'];
  const potAt = (o, pp, qq, ss) => { pp.set(o.x, o.y, o.z); qq.setFromEuler(e.set(0, o.rot, 0)); ss.set(1, 1, 1); };
  const mumAt = (o, pp, qq, ss) => { pp.set(o.x, o.y, o.z); qq.setFromEuler(e.set(0, o.rot, 0)); ss.set(o.s, o.s * (0.92 + (o.i % 3) * 0.05), o.s); };
  const mums = [];
  mums.push(add(potG, new THREE.MeshLambertMaterial({ map: tex.stone, color: 0xffffff }), pots, potAt, (o, k, cc) => cc.set(POT[o.pc < 0.45 ? 0 : o.pc < 0.7 ? 1 : o.pc < 0.82 ? 2 : 3])));
  mums.push(add(leafG, new THREE.MeshLambertMaterial({ vertexColors: true }), pots, mumAt));
  mums.push(add(flowerG, new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffffff }), pots, mumAt, (o, k, cc) => cc.set(MUM[o.fc])));
  return { mums, potsNow };
}
