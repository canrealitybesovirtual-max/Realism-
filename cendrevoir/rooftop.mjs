// Cendrevoir: what is on the roofs (build.mjs T.roofs: each house roof's frame, eave lines and slopes, its chimneys).
// Zinc half-round gutters under every eave that overhangs (the downpipes in clutter.mjs come down from them); TV aerials
// clamped to a chimney on a third of the houses, every one pointed the same way (the Nordheim transmitter, north-north-east);
// a satellite dish on some chimneys, all of them on Astra 19.2E (south-south-east, 35 deg up); zinc cowls on some chimney
// pots; roof windows (78 x 118 cm) on the back slopes of a third of the gable and hip roofs, clear of the chimneys; small
// cast-iron skylights (tabatieres) on the street slopes of old roofs without dormers, some propped open.
// Seeded per house. Instanced: seven draws for the town, none of it in the town mesh budget.
export function makeRooftop(THREE, scene, P, T) {
  const RF = T.roofs ?? []; if (!RF.length) return null;
  const H = (s, k) => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 100000) / 100000; };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = V(0, 1, 0);
  // north is -z, east +x: azimuth (deg from north, clockwise) to a direction
  const azDir = az => V(Math.sin(az * Math.PI / 180), 0, -Math.cos(az * Math.PI / 180));
  const TX = azDir(28), SAT = azDir(165), SAT_EL = 35 * Math.PI / 180;
  const lists = { gutter: [], aerial: [], dish: [], cowl: [], sky: [], tab: [], tabOpen: [] };
  for (const r of RF) {
    const [ux, uz] = r.u, [vx, vz] = r.v, W = (a, b, y) => [r.c[0] + ux * a + vx * b, y, r.c[1] + uz * a + vz * b];
    const [hw0, hw1, B0n, B1] = r.rect, B0 = -B0n, hw = hw1;
    const qOf = (a, b) => r.type === 'gable' ? Math.min(B1 - b, b + B0) : r.type === 'gableFront' ? Math.min(hw - a, a + hw) : Math.min(B1 - b, b + B0, hw - a, a + hw);
    const yOf = (a, b) => r.e + r.tv + r.tan * qOf(a, b);
    // ---- gutters: one per overhanging eave, hung 6 cm under the tile edge
    const [x0, x1, z0, z1] = r.ext, eaves = [];
    if (r.type === 'gable' || r.type === 'hip') { if (z1 > B1 + 0.05) eaves.push([x0, z1, x1, z1]); if (z0 < -B0 - 0.05) eaves.push([x0, z0, x1, z0]); }
    if (r.type === 'gableFront' || r.type === 'hip') { if (x0 < -hw - 0.05) eaves.push([x0, z0, x0, z1]); if (x1 > hw + 0.05) eaves.push([x1, z0, x1, z1]); }
    for (const [a0, b0, a1, b1] of eaves) {
      const pa = W(a0, b0, 0), pb = W(a1, b1, 0), mx = (a0 + a1) / 2, mb = (b0 + b1) / 2, y = yOf(mx, mb) - 0.07;
      const d = V(pb[0] - pa[0], 0, pb[2] - pa[2]), L = d.length(); if (L < 0.5) continue;
      lists.gutter.push({ p: V((pa[0] + pb[0]) / 2, y, (pa[2] + pb[2]) / 2), q: new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), s: V(1, L, 1) });
    }
    // ---- on a chimney: an aerial, or a dish, and maybe a cowl on a pot
    r.chim.forEach(([a, b, top], ci) => {
      const c = W(a, b, 0), k = H(r.id, 10 + ci);
      if (ci === 0 && k < 0.32) {                                                   // an aerial on a mast clamped to the stack's side
        const side = V(ux, 0, uz).multiplyScalar(0.36), m = V(c[0] + side.x, top - 0.7, c[2] + side.z);
        lists.aerial.push({ p: m, q: new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), TX), s: V(1, 1, 1) });
      } else if (ci === 0 && k < 0.44) {                                            // a dish on the stack's face toward the satellite
        const m = V(c[0] + SAT.x * 0.62, top - 0.4, c[2] + SAT.z * 0.62);
        const aim = SAT.clone().multiplyScalar(Math.cos(SAT_EL)).setY(Math.sin(SAT_EL));
        lists.dish.push({ p: m, q: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), aim), s: V(1, 1, 1) });
      }
      if (H(r.id, 20 + ci) < 0.28) { const sg = H(r.id, 30 + ci) < 0.5 ? -1 : 1, pp = W(a + sg * 0.14, b, top + 0.42); lists.cowl.push({ p: V(...pp), q: new THREE.Quaternion().setFromAxisAngle(up, H(r.id, 40 + ci) * 6.28), s: V(1, 1, 1) }); }
    });
    // ---- roof windows on the back slope
    if ((r.type === 'gable' || r.type === 'hip') && H(r.id, 50) < 0.36) {
      const span = (B0 + B1) / 2, n = 2 * hw > 9 && H(r.id, 51) < 0.5 ? 2 : 1, qd = Math.min(1.5, span - 1.4); if (qd < 1.0) continue;
      for (let i = 0; i < n; i++) {
        const a = n === 1 ? (H(r.id, 52) - 0.5) * (hw - 1.4) : (i ? 1 : -1) * hw * 0.4, b = -B0 + qd + 0.59;
        if (r.type === 'hip' && hw - Math.abs(a) - 0.5 < qd + 1.2) continue;
        if (Math.abs(a) > hw - 0.9 || r.chim.some(([ca, cb]) => Math.abs(ca - a) < 1.0 && cb < 0.5)) continue;
        const X = V(-ux, 0, -uz), Y = V(vx, r.tan, vz).normalize(), Z = new THREE.Vector3().crossVectors(X, Y);
        const pc = W(a, b, yOf(a, b) + 0.05); q.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
        lists.sky.push({ p: V(...pc), q: q.clone(), s: V(1, 1, 1) });
      }
    }
    // ---- cast-iron skylights (tabatieres, 46 x 56 cm) on the street slope of old roofs without dormers; one in five propped open
    if ((r.type === 'gable' || r.type === 'hip') && !r.dorm && H(r.id, 60) < 0.34) {
      const span = (B0 + B1) / 2, n = 2 * hw > 8 && H(r.id, 61) < 0.45 ? 2 : 1, qd = Math.min(1.1 + H(r.id, 62) * 0.7, span - 0.9); if (qd < 0.9) continue;
      for (let i = 0; i < n; i++) {
        const a = n === 1 ? (H(r.id, 63 + i) - 0.5) * (hw - 1.2) : (i ? 1 : -1) * hw * (0.3 + H(r.id, 65) * 0.2), b = B1 - qd - 0.28;
        if (r.type === 'hip' && hw - Math.abs(a) - 0.4 < qd + 0.8) continue;
        if (Math.abs(a) > hw - 0.7 || r.chim.some(([ca, cb]) => Math.abs(ca - a) < 0.9 && cb > b - 1.2)) continue;
        const X = V(ux, 0, uz), Y = V(-vx, r.tan, -vz).normalize(), Z = new THREE.Vector3().crossVectors(X, Y);
        const pc = W(a, b, yOf(a, b) + 0.03); q.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
        (H(r.id, 70 + i) < 0.2 ? lists.tabOpen : lists.tab).push({ p: V(...pc), q: q.clone(), s: V(1, 1, 1) });
      }
    }
  }
  // ------------------------------------------------ the shapes
  const merge = (gs) => { const out = new THREE.BufferGeometry(), pos = [], nor = []; for (const g of gs) { const n = g.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); }
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return out; };
  const bar = (x0, y0, z0, x1, y1, z1, r) => { const d = V(x1 - x0, y1 - y0, z1 - z0), L = d.length(), g = new THREE.CylinderGeometry(r, r, L, 4);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())); return g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); };
  // gutter: a round zinc trough along +y, scaled to the eave's length
  const gutter = new THREE.CylinderGeometry(0.06, 0.06, 1, 6);
  // aerial (boom along +x toward the transmitter): mast, clamp brackets, boom, a reflector and director rods, the dipole
  const aer = [bar(0, 0, 0, 0, 2.3, 0, 0.022), bar(-0.36, 0.25, 0, 0, 0.25, 0, 0.012), bar(-0.36, 0.55, 0, 0, 0.55, 0, 0.012), bar(-0.35, 2.15, 0, 0.75, 2.15, 0, 0.012)];
  for (let i = 0; i < 9; i++) { const x = -0.3 + i * 0.12, w = i === 0 ? 0.3 : i === 1 ? 0.26 : 0.22 - i * 0.008; aer.push(bar(x, 2.15, -w, x, 2.15, w, 0.005)); }
  // dish (facing +z): a shallow dish, the feed arm and LNB, a wall bracket back to the stack
  const dishP = []; for (let i = 0; i <= 6; i++) { const t = i / 6; dishP.push(new THREE.Vector2(t * 0.3, t * t * 0.07)); }
  const dsh = [new THREE.LatheGeometry(dishP, 14).rotateX(-Math.PI / 2).scale(0.9, 1.0, 0.9), bar(0, -0.28, 0.0, 0, -0.08, 0.36, 0.01), new THREE.BoxGeometry(0.05, 0.05, 0.1).translate(0, -0.06, 0.38), bar(0, 0, -0.05, 0, -0.08, -0.3, 0.018)];
  // cowl: a short zinc pipe and a conical hat on three legs
  const cwl = [new THREE.CylinderGeometry(0.075, 0.075, 0.16, 8, 1, true).translate(0, 0.08, 0), new THREE.ConeGeometry(0.16, 0.1, 8).translate(0, 0.27, 0)];
  for (let i = 0; i < 3; i++) { const a = i * 2.09; cwl.push(bar(Math.cos(a) * 0.07, 0.15, Math.sin(a) * 0.07, Math.cos(a) * 0.1, 0.23, Math.sin(a) * 0.1, 0.006)); }
  // roof window (lying in its slope: x across, y up the slope, z out of the roof): aluminium frame, glass, flashing apron
  const frame = [new THREE.BoxGeometry(0.78, 1.18, 0.07).translate(0, 0, 0.0), new THREE.BoxGeometry(0.86, 0.12, 0.02).translate(0, -0.62, -0.025)];
  const glass = new THREE.BoxGeometry(0.66, 1.04, 0.012).translate(0, 0.01, 0.036);
  // tabatiere (same frame convention): a low curb, a hinged sash with two glazing bars, hinged at the top; the open one propped up
  const curb = [new THREE.BoxGeometry(0.5, 0.04, 0.06).translate(0, 0.28, 0.02), new THREE.BoxGeometry(0.5, 0.04, 0.06).translate(0, -0.28, 0.02),
    new THREE.BoxGeometry(0.04, 0.6, 0.06).translate(-0.25, 0, 0.02), new THREE.BoxGeometry(0.04, 0.6, 0.06).translate(0.25, 0, 0.02), new THREE.BoxGeometry(0.58, 0.1, 0.01).translate(0, -0.33, -0.005)];
  const sashG = (open) => { const g = [new THREE.BoxGeometry(0.52, 0.03, 0.025).translate(0, 0.29, 0), new THREE.BoxGeometry(0.52, 0.03, 0.025).translate(0, -0.29, 0),
    new THREE.BoxGeometry(0.03, 0.6, 0.025).translate(-0.26, 0, 0), new THREE.BoxGeometry(0.03, 0.6, 0.025).translate(0.26, 0, 0),
    new THREE.BoxGeometry(0.014, 0.58, 0.02).translate(-0.085, 0, 0.003), new THREE.BoxGeometry(0.014, 0.58, 0.02).translate(0.085, 0, 0.003)];
    if (open) g.push(bar(0.2, -0.27, 0.05, 0.2, -0.24, 0.22, 0.006));
    return g.map(x => open ? x.translate(0, -0.3, 0).rotateX(-0.32).translate(0, 0.3, 0.06) : x.translate(0, 0, 0.06)); };
  const tglass = open => { const g = new THREE.BoxGeometry(0.5, 0.56, 0.008); return open ? g.translate(0, -0.3, 0).rotateX(-0.32).translate(0, 0.3, 0.062) : g.translate(0, 0, 0.062); };
  const mats = {
    zinc: new THREE.MeshLambertMaterial({ color: 0x7f878c, side: THREE.DoubleSide }), alu: new THREE.MeshLambertMaterial({ color: 0x9aa0a4 }), dish: new THREE.MeshLambertMaterial({ color: 0xaeb0aa, side: THREE.DoubleSide }),
    frame: new THREE.MeshLambertMaterial({ color: 0x4b5054 }), glass: new THREE.MeshPhongMaterial({ color: 0x1b242c, specular: 0x8a98a6, shininess: 90 }),
  };
  const add = (geo, mat, L) => { if (!L.length) return; const m = new THREE.InstancedMesh(geo, mat, L.length);
    L.forEach((o, i) => m.setMatrixAt(i, m4.compose(o.p, o.q, o.s))); m.castShadow = false; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); };
  add(gutter, mats.zinc, lists.gutter); add(merge(aer), mats.alu, lists.aerial); add(merge(dsh), mats.dish, lists.dish); add(merge(cwl), mats.zinc, lists.cowl);
  add(merge(frame), mats.frame, lists.sky); add(glass, mats.glass, lists.sky);
  const iron = new THREE.MeshLambertMaterial({ color: 0x6b7072 }), tglassM = new THREE.MeshPhongMaterial({ color: 0x5d7286, specular: 0xb8c8d8, shininess: 60 });
  add(merge(curb), iron, [...lists.tab, ...lists.tabOpen]); add(merge(sashG(false)), iron, lists.tab); add(merge(sashG(true)), iron, lists.tabOpen);
  add(tglass(false), tglassM, lists.tab); add(tglass(true), tglassM, lists.tabOpen);
  return { ...Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length])), at: Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.slice(0, 6).map(o => [+o.p.x.toFixed(1), +o.p.y.toFixed(1), +o.p.z.toFixed(1)])])) };
}
