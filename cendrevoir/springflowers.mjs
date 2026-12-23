// Cendrevoir: what flowers in the grass from February to summer. Crocuses in drifts under the churchyard's trees and on
// the Belvedere bank (mid-February to mid-March), clumps of daffodils (Lent lilies, late March to mid-April), dandelions
// everywhere at the end of April and their clocks in May, daisies from March on. Real sizes: a crocus 9 cm, a daffodil
// 30 cm, a dandelion on a 12 cm stalk, a daisy 7 cm. Only on lawn (grass.mjs's map), never on a grave, off the trodden
// edge. Built the first spring you see; one draw a kind, none out of season.
const H = (a, b) => { const x = Math.sin(a * 71.17 + b * 213.7) * 43758.5453; return x - Math.floor(x); };
export function makeSpringFlowers(THREE, scene, P, GRASS, wind) {
  const kinds = {}; let built = false;
  const onGrave = (x, z) => (P.GRAVES ?? []).some(g => Math.abs(x - g.p[0]) < 0.62 && z > g.p[1] - 0.4 && z < g.p[1] + 2.15), ok = (x, z) => GRASS?.at(x, z) && !onGrave(x, z);
  // ---------------------------------------------------------------- shapes: flat-coloured triangles, both faces
  function shape(fn) { const p = [], c = [], n = []; const tri = (a, b, d, k, k2 = k) => { p.push(...a, ...b, ...d); c.push(...k, ...k2, ...k2); for (let i = 0; i < 3; i++) n.push(0, 1, 0); }; fn(tri);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; }
  const at = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r], G1 = [0.09, 0.19, 0.05], G2 = [0.16, 0.29, 0.08], W = [1, 1, 1];
  const blade = (tri, a, L, h, w, k) => { const s = [Math.sin(a) * w, -Math.cos(a) * w], b = at(0.004, a, 0), t = at(L, a, h), m = at(L * 0.4, a, h * 0.75); tri([b[0] - s[0], 0, b[2] - s[1]], [b[0] + s[0], 0, b[2] + s[1]], m, k); tri([m[0] - s[0], m[1], m[2] - s[1]], [m[0] + s[0], m[1], m[2] + s[1]], t, k); };
  const stalk = (tri, y, w, k, x = 0) => { for (const [dx, dz] of [[w, 0], [0, w]]) { tri([-dx, 0, -dz], [dx, 0, dz], [x + dx, y, dz], k); tri([-dx, 0, -dz], [x + dx, y, dz], [x - dx, y, -dz], k); } };
  const SHAPE = {
    crocus: () => shape(tri => { for (let i = 0; i < 5; i++) blade(tri, i * 1.26 + 0.4, 0.045, 0.06, 0.0018, G1); stalk(tri, 0.045, 0.0022, [0.75, 0.72, 0.78]);
      for (let i = 0; i < 6; i++) { const a = i * 1.047, r = i % 2 ? 0.017 : 0.021; tri(at(0.002, a, 0.043), at(r, a - 0.5, 0.068), at(r, a + 0.5, 0.068), [0.7, 0.66, 0.76], W); tri(at(r, a - 0.5, 0.068), at(r * 0.8, a, 0.092), at(r, a + 0.5, 0.068), W); } tri(at(0.004, 0, 0.05), at(0.004, 2.1, 0.082), at(0.004, 4.2, 0.082), [1.6, 0.42, 0.02]); }),
    daffodil: () => shape(tri => { for (let i = 0; i < 4; i++) blade(tri, i * 1.6 + 0.3, 0.07, 0.25 + 0.03 * (i % 2), 0.0055, [0.12, 0.23, 0.12]); stalk(tri, 0.3, 0.0028, G2, 0.01);
      const c = [0.026, 0.302, 0], pt = (r, a, x) => [c[0] + x, c[1] + Math.cos(a) * r, Math.sin(a) * r]; for (let i = 0; i < 6; i++) { const a = i * 1.047; tri(pt(0.003, a, 0), pt(0.024, a - 0.42, 0.001), pt(0.024, a + 0.42, 0.001), [0.86, 0.66, 0.08], W); tri(pt(0.024, a - 0.42, 0.001), pt(0.042, a, -0.004), pt(0.024, a + 0.42, 0.001), W); }
      for (let i = 0; i < 6; i++) { const a = i * 1.047, b = a + 1.047; tri(pt(0.009, a, 0), pt(0.009, b, 0), pt(0.015, b, 0.028), [0.95, 0.42, 0.01]); tri(pt(0.009, a, 0), pt(0.015, b, 0.028), pt(0.015, a, 0.028), [0.95, 0.42, 0.01], [1.0, 0.5, 0.02]); } }),
    dandelion: () => shape(tri => { for (let i = 0; i < 7; i++) { const a = i * 0.9, s = 0.011, m = at(0.05, a, 0.014), t = at(0.085, a, 0.004); tri(at(0.004, a, 0.003), [m[0] - Math.sin(a) * s, 0.014, m[2] + Math.cos(a) * s], [m[0] + Math.sin(a) * s, 0.014, m[2] - Math.cos(a) * s], G1); tri([m[0] - Math.sin(a) * s, 0.014, m[2] + Math.cos(a) * s], t, [m[0] + Math.sin(a) * s, 0.014, m[2] - Math.cos(a) * s], G2); }
      stalk(tri, 0.105, 0.0018, [0.3, 0.32, 0.14]); for (let i = 0; i < 9; i++) { const a = i * 0.698, b = a + 0.698, r = i % 2 ? 0.02 : 0.017; tri([0, 0.114, 0], at(r, a, 0.107), at(r, b, 0.107), [0.8, 0.8, 0.8], W); } }),
    daisy: () => shape(tri => { for (let i = 0; i < 5; i++) blade(tri, i * 1.26, 0.028, 0.008, 0.005, G1); stalk(tri, 0.066, 0.0011, G2);
      for (let i = 0; i < 10; i++) { const a = i * 0.628; tri([0, 0.066, 0], at(0.0115, a - 0.24, 0.0685), at(0.0115, a + 0.24, 0.0685), W); } for (let i = 0; i < 4; i++) { const a = i * 1.571; tri([0, 0.071, 0], at(0.0042, a, 0.0693), at(0.0042, a + 1.571, 0.0693), [0.86, 0.5, 0.02]); } }),
  };
  const PALS = { crocus: [[0.38, 0.2, 0.62], [0.62, 0.5, 0.78], [0.9, 0.9, 0.92], [0.92, 0.55, 0.04]], daffodil: [[0.95, 0.72, 0.07], [0.95, 0.72, 0.07], [0.95, 0.9, 0.62]], dandelion: [[0.95, 0.62, 0.02], [0.92, 0.58, 0.02]], daisy: [[0.93, 0.92, 0.92], [0.93, 0.88, 0.9]] };
  // ---------------------------------------------------------------- where
  function places() {
    const L = { crocus: [], daffodil: [], dandelion: [], daisy: [] }, trees = P.TREES.filter(t => ['plane', 'chestnut', 'oak', 'apple'].includes(t.kind) && Math.abs(t.p[1]) > 30);
    trees.forEach((t, ti) => { for (let c = 0; c < 4; c++) { const a = H(ti, c) * 6.283, d = 0.9 + H(c, ti) * 2.6, cx = t.p[0] + Math.cos(a) * d, cz = t.p[1] + Math.sin(a) * d, pal = Math.floor(H(ti, c + 9) * 4);
        for (let k = 0; k < 13; k++) { const x = cx + (H(k, ti * 9 + c) - 0.5) * 1.1, z = cz + (H(ti * 9 + c, k + 40) - 0.5) * 1.1; if (ok(x, z)) L.crocus.push({ x, z, r: H(k, c + ti), t: H(k + 60, ti) < 0.8 ? pal / 4 : H(k, 71) }); } } });
    for (let c = 0; c < 260 && L.daffodil.length < 520; c++) { const bank = c % 2, cx = bank ? -58 + H(c, 1) * 116 : 38 + H(c, 1) * 64, cz = bank ? -104 + H(c, 2) * 12 : -121.5 + H(c, 2) * 12; if (!ok(cx, cz)) continue; const n = 5 + Math.floor(H(c, 3) * 9), pal = H(c, 4);
      for (let k = 0; k < n; k++) { const x = cx + (H(c, k + 5) - 0.5) * 0.5, z = cz + (H(k + 5, c) - 0.5) * 0.5; if (ok(x, z)) L.daffodil.push({ x, z, r: H(c, k + 25), t: pal }); } }
    const T = P.TOWN; for (let i = 0; i < 26000; i++) { const x = T.x0 + H(i, 11) * (T.x1 - T.x0), z = T.z0 + H(i, 12) * (T.z1 - T.z0); if (!ok(x, z) || !ok(x + 0.5, z) || !ok(x - 0.5, z) || !ok(x, z + 0.5) || !ok(x, z - 0.5)) continue;
      const patch = 0.5 + 0.5 * Math.sin(x * 0.4 + Math.sin(z * 0.31) * 2); if (H(i, 13) < 0.45) { if (H(i, 14) < 0.35 + 0.65 * patch && L.dandelion.length < 2200) L.dandelion.push({ x, z, r: H(i, 15), t: H(i, 16) }); } else if (H(i, 14) < 1 - 0.8 * patch) for (let k = 0; k < 3 && L.daisy.length < 3600; k++) L.daisy.push({ x: x + (H(i, 20 + k) - 0.5) * 0.35, z: z + (H(20 + k, i) - 0.5) * 0.35, r: H(i, 30 + k), t: H(i, 16) }); }
    return L;
  }
  function build() {
    built = true; const L = places(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (const k of Object.keys(L)) { const list = L[k]; if (!list.length) continue; const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      // lit like the grass they stand in (a double-sided leaf would turn its back to the sky)
      mat.onBeforeCompile = sh => { sh.uniforms.uTime = wind; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.xz += vec2(0.05, 0.03) * position.y * sin(uTime * 2.3 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.6);');
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); nonPerturbedNormal = normal;'); };
      mat.customProgramCacheKey = () => 'springfl1';
      const im = new THREE.InstancedMesh(SHAPE[k](), mat, list.length), P0 = PALS[k];
      list.forEach((d, i) => { const z = 0.8 + 0.45 * d.r; im.setMatrixAt(i, m4.compose(v.set(d.x, P.terrainY(d.x, d.z), d.z), q.setFromEuler(e.set((H(i, 1) - 0.5) * 0.25, d.r * 40, (H(i, 2) - 0.5) * 0.25)), s.set(z, z * (0.85 + 0.3 * H(i, 3)), z))); c.setRGB(...P0[Math.min(P0.length - 1, Math.floor(d.t * P0.length))]).multiplyScalar(0.85 + 0.25 * H(i, 4)); im.setColorAt(i, c); });
      im.computeBoundingSphere(); im.receiveShadow = true; im.visible = false; im.name = 'spring ' + k; scene.add(im); kinds[k] = im; }
  }
  const NAMES = ['crocus', 'daffodil', 'dandelion', 'daisy'];
  return { kinds, set(S, sift) { if (!built) { if (!NAMES.some(k => S.amt[k] > 0)) return; build(); } for (const k of NAMES) if (kinds[k]) sift(kinds[k], S.amt[k] > 0 ? (i, h) => h < S.amt[k] : 0); } };
}
