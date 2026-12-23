// Cendrevoir: October mushrooms, each where it grows. A fairy ring of fairy-ring champignons (small tan caps on thin
// stems, a broken circle) on the Belvedere bank's lawn; clumps of shaggy ink caps (tall white scaly bells, the old ones
// blackening at the rim) and field mushrooms in the churchyard grass; fly agarics (scarlet caps with white warts) under
// the firs on the Belvedere; ceps (fat brown caps on swollen stems) under the oaks and the horse chestnuts. Only where
// the ground is grass (a ray down onto the town, the grass material), never on a grave. One draw per species.
export function makeMushrooms(THREE, scene, P, M) {
  const H = (a, b) => { const h = Math.sin(a * 41.37 + b * 289.13) * 43758.5453; return h - Math.floor(h); };
  const meshes = []; scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.material === M.grass) meshes.push(o); });
  const ray = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  const onGrave = (x, z) => (P.GRAVES ?? []).some(g => Math.abs(x - g.p[0]) < 0.65 && z > g.p[1] - 0.4 && z < g.p[1] + 2.2);
  const PG = P.PARTERRE?.gravel, inParterre = (x, z) => PG && x > PG[0] - 0.4 && x < PG[2] + 0.4 && z > PG[1] - 0.4 && z < PG[3] + 0.4;   // the gravel and its beds: the lawn mesh runs under them
  const surf = (x, z) => { if (onGrave(x, z) || inParterre(x, z)) return null; o.set(x, P.terrainY(x, z) + 1.5, z); ray.set(o, dn); ray.far = 3; const h = ray.intersectObjects(meshes, false)[0]; return h ? h.point.y : null; };
  const out = { champ: [], ink: [], field: [], agaric: [], cep: [] };
  const put = (k, x, z, s, seed) => { const y = surf(x, z); if (y != null) out[k].push({ x, y, z, s, r: H(seed, 1) * 6.28, lean: (H(seed, 2) - 0.5) * 0.25, t: H(seed, 3) }); };
  // the fairy ring on the bank west of the grand stair
  { const cx = -19, cz = -95.5, R = 2.3; for (let k = 0; k < 46; k++) { const a = k / 46 * 6.283 + (H(k, 5) - 0.5) * 0.1; if (a > 4.3 && a < 4.9) continue; const r = R + (H(k, 6) - 0.5) * 0.35; put('champ', cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.8 + H(k, 7) * 0.45, k); } }
  // ink caps and field mushrooms in the churchyard grass
  for (let c = 0; c < 6; c++) { const cx = 42 + H(c, 11) * 54, cz = -121 + H(c, 12) * 10, ink = c % 3 !== 2, n = ink ? 3 + Math.floor(H(c, 13) * 5) : 4 + Math.floor(H(c, 14) * 5);
    for (let k = 0; k < n; k++) put(ink ? 'ink' : 'field', cx + (H(c * 9 + k, 15) - 0.5) * (ink ? 0.5 : 2.2), cz + (H(c * 9 + k, 16) - 0.5) * (ink ? 0.5 : 2.2), 0.75 + H(c * 9 + k, 17) * 0.5, c * 31 + k); }
  // field mushrooms on the bank's lawn too
  for (let k = 0; k < 10; k++) put('field', -44 + H(k, 21) * 30, -100 + H(k, 22) * 8, 0.7 + H(k, 23) * 0.5, 400 + k);
  // fly agarics under the firs, ceps under the oaks and the chestnuts
  for (const t of P.TREES) {
    const kind = t.kind === 'pine' ? 'agaric' : t.kind === 'oak' || t.kind === 'chestnut' ? 'cep' : null; if (!kind) continue;
    const n = kind === 'agaric' ? 3 + Math.floor(H(t.p[0], 31) * 3) : 2 + Math.floor(H(t.p[0], 32) * 3);
    for (let k = 0; k < n; k++) { const a = H(t.p[0] + k, 33) * 6.283, d = 1.3 + H(k, t.p[1]) * 1.8; put(kind, t.p[0] + Math.cos(a) * d, t.p[1] + Math.sin(a) * d, 0.75 + H(k, t.p[0] + 34) * 0.5, Math.round(t.p[0] * 10) + k); }
  }
  // shapes (metres, standing on y = 0): a stem and a lathed cap, coloured per vertex; fly agarics with white warts
  const col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.toNonIndexed(); };
  const lathe = (pts, n = 10) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  const stem = (r0, r1, h, c) => col(new THREE.CylinderGeometry(r1, r0, h, 7).translate(0, h / 2, 0), c);
  const merge = gs => { const pos = [], nor = [], cc = []; for (const g of gs) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); cc.push(...g.attributes.color.array); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); return g; };
  const warts = []; for (let k = 0; k < 14; k++) { const a = H(k, 51) * 6.28, r = 0.012 + H(k, 52) * 0.035, y = 0.115 + 0.022 * Math.cos(r / 0.05 * 1.4); warts.push(col(new THREE.SphereGeometry(0.0055, 4, 2).scale(1, 0.5, 1).translate(Math.cos(a) * r, y, Math.sin(a) * r), [0.95, 0.94, 0.88])); }
  const G = {
    champ: merge([stem(0.0035, 0.003, 0.055, [0.82, 0.72, 0.56]), col(lathe([[0, 0.068], [0.009, 0.066], [0.016, 0.06], [0.018, 0.054], [0.003, 0.052]]), [0.78, 0.6, 0.4])]),
    ink: merge([stem(0.008, 0.006, 0.07, [0.93, 0.92, 0.88]), col(lathe([[0, 0.15], [0.012, 0.148], [0.019, 0.13], [0.021, 0.09], [0.019, 0.065], [0.009, 0.063]]), [0.9, 0.88, 0.82]),
      col(lathe([[0.019, 0.075], [0.021, 0.07], [0.019, 0.063], [0.012, 0.063]]), [0.22, 0.2, 0.2])]),
    field: merge([stem(0.009, 0.008, 0.04, [0.92, 0.9, 0.86]), col(lathe([[0, 0.062], [0.02, 0.06], [0.034, 0.052], [0.039, 0.042], [0.008, 0.038]]), [0.93, 0.91, 0.86]),
      col(lathe([[0.008, 0.039], [0.036, 0.041], [0.036, 0.04], [0.008, 0.038]]), [0.42, 0.28, 0.22])]),
    agaric: merge([stem(0.015, 0.01, 0.11, [0.94, 0.93, 0.88]), col(lathe([[0.013, 0.08], [0.02, 0.083], [0.022, 0.078], [0.012, 0.076]]), [0.93, 0.92, 0.86]),
      col(lathe([[0, 0.128], [0.028, 0.124], [0.046, 0.112], [0.052, 0.1], [0.012, 0.096]]), [0.82, 0.1, 0.06]), ...warts]),
    cep: merge([stem(0.022, 0.016, 0.06, [0.86, 0.8, 0.66]), col(lathe([[0, 0.092], [0.03, 0.088], [0.048, 0.076], [0.052, 0.066], [0.014, 0.058]]), [0.45, 0.28, 0.14]),
      col(lathe([[0.014, 0.059], [0.05, 0.066], [0.049, 0.064], [0.014, 0.058]]), [0.82, 0.78, 0.5])]),
  };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), counts = {}, meshes_ = [];
  for (const k of Object.keys(out)) {
    const L = out[k]; counts[k] = L.length; if (!L.length) continue;
    const im = new THREE.InstancedMesh(G[k], mat, L.length);
    L.forEach((d, i) => { const s = d.s * (k === 'ink' && d.t < 0.3 ? 0.8 : 1); im.setMatrixAt(i, m4.compose(new THREE.Vector3(d.x, d.y - 0.004, d.z), q.setFromEuler(e.set(d.lean, d.r, d.lean * 0.5)), new THREE.Vector3(s, s, s))); });
    im.receiveShadow = true; im.castShadow = true; im.computeBoundingSphere(); scene.add(im); meshes_.push(im);
  }
  return { counts, meshes: meshes_, at: Object.fromEntries(Object.entries(out).map(([k, L]) => [k, L.slice(0, 2).map(d => [+d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2)])])) };
}
