// Cendrevoir: tools left out in the kitchen gardens behind the houses (build.mjs T.kgardens: the house's back face f, its
// outward normal n, the face's direction a, half its width, how deep the yard runs). In the strip of grass between the back
// wall and the beds: a wheelbarrow parked along the wall, a green zinc watering can; a wooden ladder leaning on the back wall
// where no window is; out on the beds: a garden fork stuck in the soil, an October tepee of bean canes, string still tied.
// Seeded per garden, not every garden has every tool. Merged per material: five draws for the town.
export function makeGarden(THREE, scene, P, T, mergeGeometries) {
  const KG = T.kgardens ?? []; if (!KG.length) return null;
  const R = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
  const out = { wood: [], metal: [], zinc: [], cane: [], tyre: [] };
  const cyl = (r0, r1, h, seg = 6) => new THREE.CylinderGeometry(r0, r1, h, seg);
  const put = (mat, g, M) => out[mat].push(g.applyMatrix4(M).toNonIndexed());
  const m4 = () => new THREE.Matrix4(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  // a bar from p to q (local frame), square or round
  const bar = (mat, base, p, q, w, h = w, round = false) => {
    const d = V(q[0] - p[0], q[1] - p[1], q[2] - p[2]), L = d.length(), g = round ? cyl(w, w, L) : new THREE.BoxGeometry(w, L, h);
    const M = m4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
    put(mat, g, base.clone().multiply(M));
  };
  const winsOf = (k) => T.windows.filter(w => Math.abs(w.n[0] - k.n[0]) < 0.1 && Math.abs(w.n[2] - k.n[1]) < 0.1 && Math.abs((w.q[0][0] - k.f[0]) * k.n[0] + (w.q[0][2] - k.f[1]) * k.n[1]) < 0.5);
  let nB = 0, nL = 0; const tepees = [];
  KG.forEach((k, i) => {
    let [ax, az] = k.a; const [nx, nz] = k.n;
    if (Math.abs(-az - nx) > 0.1 || Math.abs(ax - nz) > 0.1) { ax = -ax; az = -az; }        // keep the local frame right-handed (x a, y up, z n)
    const yAt = (t, d) => P.terrainY(k.f[0] + ax * t + nx * d, k.f[1] + az * t + nz * d);
    const frame = (t, d, yaw = 0) => { const x = k.f[0] + ax * t + nx * d, z = k.f[1] + az * t + nz * d;
      return m4().makeBasis(V(ax, 0, az), V(0, 1, 0), V(nx, 0, nz)).setPosition(x, P.terrainY(x, z), z).multiply(m4().makeRotationY(yaw)); };
    const used = [], free = (t) => used.every(u => Math.abs(u - t) > 1.1), lim = k.half - 0.7;
    // a wheelbarrow parked along the back wall at one end: galvanised tray, two wooden handles resting on its legs, front wheel
    if (R(i, 1) < 0.65 && lim > 1.2) {
      const s = R(i, 2) < 0.5 ? -1 : 1, t = s * (lim - 0.45); used.push(t); nB++;
      const B = frame(t, 0.62, s < 0 ? 0 : Math.PI);                                              // wheel toward the garden's end
      const tray = new THREE.CylinderGeometry(0.42, 0.26, 0.28, 4, 1, true).rotateY(Math.PI / 4).scale(1.0, 1, 0.75);
      put('metal', tray, B.clone().multiply(m4().makeTranslation(-0.05, 0.5, 0)));
      put('metal', new THREE.BoxGeometry(0.36, 0.02, 0.27), B.clone().multiply(m4().makeTranslation(-0.05, 0.37, 0)));   // the tray's floor
      put('tyre', cyl(0.18, 0.18, 0.075, 10).rotateX(Math.PI / 2), B.clone().multiply(m4().makeTranslation(0.62, 0.18, 0)));
      for (const sd of [-1, 1]) {
        bar('wood', B, [0.64, 0.18, sd * 0.05], [-0.95, 0.52, sd * 0.27], 0.04, 0.05);            // handles, from the axle back past the tray
        bar('metal', B, [-0.35, 0.4, sd * 0.2], [-0.42, 0.0, sd * 0.24], 0.022, 0.022, true);      // legs
        bar('metal', B, [0.58, 0.2, sd * 0.06], [0.2, 0.42, sd * 0.2], 0.015, 0.015, true);        // stays from the axle to the tray
      }
    }
    // a green zinc watering can at the other end of the strip, its rose toward the beds
    if (R(i, 3) < 0.6) {
      let t = (R(i, 4) - 0.5) * 2 * lim; if (!free(t)) t = -t; if (free(t)) { used.push(t);
        const B = frame(t, 0.55, R(i, 5) * 6.28), body = cyl(0.11, 0.115, 0.26, 10);
        put('zinc', body, B.clone().multiply(m4().makeTranslation(0, 0.13, 0)));
        bar('zinc', B, [0.08, 0.06, 0], [0.42, 0.3, 0], 0.016, 0.016, true);                     // spout
        put('zinc', cyl(0.045, 0.02, 0.04, 8).rotateZ(-0.9), B.clone().multiply(m4().makeTranslation(0.43, 0.31, 0)));   // rose
        put('zinc', new THREE.TorusGeometry(0.1, 0.012, 4, 10, Math.PI).rotateY(Math.PI / 2), B.clone().multiply(m4().makeTranslation(-0.02, 0.26, 0)));   // handle over the top
      }
    }
    // a ladder leaning on the back wall where no ground- or first-floor window is (and clear of the barrow and can)
    if (R(i, 6) < 0.45) {
      const ws = winsOf(k).map(w => { const cx = (w.q[0][0] + w.q[2][0]) / 2 - k.f[0], cz = (w.q[0][2] + w.q[2][2]) / 2 - k.f[1];
        return { t: cx * ax + cz * az, hw: Math.hypot(w.q[0][0] - w.q[2][0], w.q[0][2] - w.q[2][2]) / 2, y0: Math.min(w.q[0][1], w.q[1][1]) }; });
      const top = 2.75 + R(i, 7) * 0.4;
      for (let j = 0; j < 20; j++) { const t = (R(i, 8 + j) - 0.5) * 2 * (lim - 0.2);
        if (!free(t) || ws.some(w => w.y0 < top + 0.3 && Math.abs(w.t - t) < w.hw + 0.45)) continue;
        used.push(t); nL++;
        const B = frame(t, 0, 0), foot = 0.82, wd = 0.21, Lr = Math.hypot(foot, top);
        for (const sd of [-1, 1]) bar('wood', B, [sd * wd, 0, foot], [sd * wd, top, 0.04], 0.04, 0.065);
        for (let r = 0.25; r < Lr - 0.15; r += 0.28) { const f = r / Lr; bar('wood', B, [-wd, f * top, foot * (1 - f) + 0.04 * f], [wd, f * top, foot * (1 - f) + 0.04 * f], 0.016, 0.016, true); }
        break; }
    }
    if (k.depth < 3.2) return;
    // out on the beds: a fork stuck in the soil, a tepee of bean canes
    if (R(i, 30) < 0.55) {
      const t = (R(i, 31) - 0.5) * 2 * lim, d = 1.6 + R(i, 32) * Math.min(2.5, k.depth - 2.6), B = frame(t, d, R(i, 33) * 6.28).multiply(m4().makeRotationZ(0.16));
      bar('wood', B, [0, 0.18, 0], [0, 1.02, 0], 0.017, 0.017, true);
      bar('wood', B, [-0.07, 1.06, 0], [0.07, 1.06, 0], 0.014, 0.014, true); bar('wood', B, [-0.06, 1.0, 0], [-0.07, 1.06, 0], 0.012, 0.012, true); bar('wood', B, [0.06, 1.0, 0], [0.07, 1.06, 0], 0.012, 0.012, true);   // D-grip
      bar('metal', B, [-0.09, 0.18, 0], [0.09, 0.18, 0], 0.02, 0.02);                              // the shoulder
      for (let q = 0; q < 4; q++) { const x = -0.075 + q * 0.05; bar('metal', B, [x, 0.18, 0], [x, -0.12, 0], 0.012, 0.008); }   // tines, half in the soil
    }
    if (R(i, 40) < 0.5 && k.depth > 4.2) {
      const t = (R(i, 41) - 0.5) * 2 * (lim - 0.3), d = 2.4 + R(i, 42) * (k.depth - 4.0), B = frame(t, d, R(i, 43) * 6.28), H = 2.0 + R(i, 44) * 0.3;
      tepees.push([k.f[0] + ax * t + nx * d, k.f[1] + az * t + nz * d, 0.6]);
      for (let c = 0; c < 5; c++) { const a = c / 5 * 6.283 + R(i, 50 + c) * 0.3, r = 0.34 + R(i, 60 + c) * 0.06;
        bar('cane', B, [Math.cos(a) * r, -0.15, Math.sin(a) * r], [Math.cos(a) * 0.05, H, Math.sin(a) * 0.05], 0.011, 0.011, true);
        for (let v = 0.3; v < 1.45; v += 0.16) { const f = v / H, x = Math.cos(a) * r * (1 - f) + Math.cos(a) * 0.05 * f, z = Math.sin(a) * r * (1 - f) + Math.sin(a) * 0.05 * f;   // the dried bean vine, a few leaves still on
          put('cane', new THREE.PlaneGeometry(0.08, 0.06).rotateY(a + R(c, v) * 2), B.clone().multiply(m4().makeTranslation(x * 1.08, v + R(v, c) * 0.08, z * 1.08))); } }
      put('cane', cyl(0.07, 0.07, 0.05, 6), B.clone().multiply(m4().makeTranslation(0, H - 0.2, 0)));    // string tied round the top
    }
  });
  const mats = {
    wood: new THREE.MeshLambertMaterial({ color: 0x7d6548 }), metal: new THREE.MeshLambertMaterial({ color: 0x80868a, side: THREE.DoubleSide }),
    zinc: new THREE.MeshLambertMaterial({ color: 0x46694e }), cane: new THREE.MeshLambertMaterial({ color: 0x9a7f52, side: THREE.DoubleSide }), tyre: new THREE.MeshLambertMaterial({ color: 0x26262a }),
  };
  for (const [k, list] of Object.entries(out)) if (list.length) { const m = new THREE.Mesh(mergeGeometries(list.map(g => { for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); return g; })), mats[k]);
    m.castShadow = m.receiveShadow = true; scene.add(m); }
  return { gardens: KG.length, barrows: nB, ladders: nL, tepees };
}
