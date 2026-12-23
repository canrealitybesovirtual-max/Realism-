// Cendrevoir: carrion crows and a great spotted woodpecker.
// Crows (Corvus corone, 47 cm, all black with a faint blue-green gloss, a heavy bill): pairs and singles on the ridges of
// the gable roofs, turning their heads, now and then bowing with the tail fanned (the cawing bow, silent); a few walk and
// peck in the allotment gardens under the north wall. Every minute or two one flies, flapping slow and steady, to
// another ridge or down to the gardens and back. Walk at them in the gardens (14 m) and they all lift off to the roofs.
// Woodpecker (Dendrocopos major, 23 cm: black back, big white shoulder ovals, white face with a black bar, red under the
// tail, a red nape: a male): on the two oaks of the Belvedere bank. It clings upright to the bark propped on its stiff
// tail, hitches up the trunk in little jumps spiralling round it, pecks at the bark in bouts and now and then drums.
// Near the top of the trunk it drops off and flies to the foot of the other oak with the bounding flight (a burst of
// wing beats, wings shut, a dip). Come within 7 m and it slips round to the far side of the trunk; within 3 m it flies.
// Trunk surfaces are found by rays at load, so it sits on the bark of the trees as drawn. Crows are instanced (4 draws).
export function makeCorvids(THREE, scene, P, T) {
  let seed = 9173; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  scene.updateMatrixWorld(true);
  // meshes near a point (bounding sphere), for the load-time rays
  const meshesNear = (pts, pad) => { const out = [], bs = new THREE.Sphere();
    scene.traverse(o => { if (!(o.isMesh || o.isInstancedMesh) || !o.visible || !o.geometry || o.material?.transparent && !o.material.alphaTest) return;
      if (o.isInstancedMesh) { o.computeBoundingSphere(); bs.copy(o.boundingSphere).applyMatrix4(o.matrixWorld); }
      else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); bs.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld); }
      if (bs.radius < 600 && pts.some(p => Math.hypot(p[0] - bs.center.x, p[1] - bs.center.z) < bs.radius + pad)) out.push(o); });
    return out; };
  const ray = new THREE.Raycaster(), DN = V(0, -1, 0);

  // ======================================================================== crows
  const L = (c, k) => { const col = new THREE.Color(c); return g => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r * k; a[i * 3 + 1] = col.g * k; a[i * 3 + 2] = col.b * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }; };
  const ell = (rx, ry, rz, x, y, z, rot, col) => { const g = new THREE.SphereGeometry(1, 9, 6); g.scale(rx, ry, rz); g.rotateX(rot); g.translate(x, y, z); return col(g.toNonIndexed()); };
  const merge = list => { let n = 0; for (const g of list) n += g.attributes.position.count; const p = new Float32Array(n * 3), nr = new Float32Array(n * 3), c = new Float32Array(n * 3); let o = 0;
    for (const g of list) { const k = g.attributes.position.count; p.set(g.attributes.position.array, o * 3); nr.set(g.attributes.normal.array, o * 3); c.set(g.attributes.color.array, o * 3); o += k; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; };
  const plum = L(0x16181d, 1), plum2 = L(0x22262e, 1), bill = L(0x101012, 1), legC = L(0x18181a, 1);
  // body: feet at the origin, length along +z (head forward), perched with the body tipped up ~25 deg
  const crowBody = merge([
    ell(0.068, 0.072, 0.14, 0, 0.15, 0.0, -0.42, plum),                                         // body
    ell(0.06, 0.05, 0.11, 0, 0.13, 0.04, -0.3, plum2),                                          // breast feathers, a shade lighter
    ...[-1, 1].map(s => ell(0.022, 0.06, 0.15, s * 0.058, 0.165, -0.04, -0.45, plum2)),          // folded wings along the flanks
    (() => { const g = new THREE.BoxGeometry(0.075, 0.012, 0.17); g.rotateX(-0.55); g.translate(0, 0.1, -0.17); return plum(g.toNonIndexed()); })(),   // tail, dipping back
    ...[-1, 1].map(s => { const g = new THREE.CylinderGeometry(0.006, 0.006, 0.085, 4); g.translate(s * 0.03, 0.043, 0.01); return legC(g.toNonIndexed()); }),
    ...[-1, 1].map(s => { const g = new THREE.BoxGeometry(0.012, 0.006, 0.06); g.translate(s * 0.03, 0.003, 0.025); return legC(g.toNonIndexed()); }),
  ]);
  // head on its own pivot (the neck at 0, 0.22, 0.09 in the body frame) so it can turn
  const crowHead = merge([
    ell(0.042, 0.042, 0.05, 0, 0.01, 0.02, 0, plum),
    (() => { const g = new THREE.ConeGeometry(0.017, 0.062, 6); g.rotateX(Math.PI / 2); g.scale(1, 1.15, 1); g.translate(0, 0.0, 0.085); return bill(g.toNonIndexed()); })(),
    ...[-1, 1].map(s => ell(0.006, 0.006, 0.006, s * 0.034, 0.02, 0.045, 0, L(0x2a2420, 1))),  // dark eyes
  ]);
  // a wing: arm narrow, hand broad with fingered primaries; hinge at x = 0, wing out along +x, flat in xz
  const wingShape = new THREE.Shape(); wingShape.moveTo(0, 0.06); wingShape.lineTo(0.2, 0.08); wingShape.lineTo(0.3, 0.07);
  for (let k = 0; k < 5; k++) { const x = 0.3 + k * 0.035; wingShape.lineTo(x + 0.03, 0.05 - k * 0.012); wingShape.lineTo(x + 0.035, -0.02 - k * 0.02); }
  wingShape.lineTo(0.33, -0.1); wingShape.lineTo(0.15, -0.09); wingShape.lineTo(0, -0.06); wingShape.lineTo(0, 0.06);
  const wingGeo = new THREE.ShapeGeometry(wingShape); wingGeo.rotateX(Math.PI / 2); L(0x14161b, 1)(wingGeo);
  const crowMat = new THREE.MeshLambertMaterial({ vertexColors: true }), wingMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // ridge perches: gable roofs (ridge along the frame's a) and gable-front roofs (ridge along b), not the landmarks
  const ridges = [];
  for (const r of T.roofs ?? []) {
    if (r.type !== 'gable' && r.type !== 'gableFront') continue;
    const [hw0, hw1, nB0, B1] = r.rect, B0 = -nB0, y = r.e + r.rise + r.tv + 0.1;
    const W = (a, b) => [r.c[0] + r.u[0] * a + r.v[0] * b, r.c[1] + r.u[1] * a + r.v[1] * b];
    const [A, B] = r.type === 'gable' ? [W(hw0 + 0.6, (B1 - B0) / 2), W(hw1 - 0.6, (B1 - B0) / 2)] : [W(0, -B0 + 0.6), W(0, B1 - 0.6)];
    if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 2) continue;
    ridges.push({ A, B, y, id: r.id });
  }
  const ridgeSpot = () => { const R = ridges[Math.floor(rnd() * ridges.length)], f = 0.1 + rnd() * 0.8, along = Math.atan2(R.B[0] - R.A[0], R.B[1] - R.A[1]);
    return { x: R.A[0] + (R.B[0] - R.A[0]) * f, y: R.y, z: R.A[1] + (R.B[1] - R.A[1]) * f, yaw: along + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.3, roof: true }; };
  // the allotment gardens under the north wall (paths between the plots): ground found by a ray
  const gardenPts = []; for (let k = 0; k < 40; k++) gardenPts.push([-54 + rnd() * 108, -150 - rnd() * 24]);
  const gT = meshesNear(gardenPts, 2);
  // the ground they walk on: the triangles under the gardens, picked out once (a ray through the whole terrain mesh every half second cost more than all the birds)
  const gb = gardenPts.reduce((b, p) => [Math.min(b[0], p[0] - 6), Math.min(b[1], p[1] - 6), Math.max(b[2], p[0] + 6), Math.max(b[3], p[1] + 6)], [1e9, 1e9, -1e9, -1e9]), GT = [];
  for (const m of gT) { if (m.isInstancedMesh) continue; const q = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : q.count, a = [V(), V(), V()]; for (let i = 0; i < n; i += 3) { for (let j = 0; j < 3; j++) a[j].fromBufferAttribute(q, ix ? ix.getX(i + j) : i + j).applyMatrix4(m.matrixWorld);
    if (Math.max(a[0].x, a[1].x, a[2].x) < gb[0] || Math.min(a[0].x, a[1].x, a[2].x) > gb[2] || Math.max(a[0].z, a[1].z, a[2].z) < gb[1] || Math.min(a[0].z, a[1].z, a[2].z) > gb[3]) continue;
    const d = (a[1].x - a[0].x) * (a[2].z - a[0].z) - (a[2].x - a[0].x) * (a[1].z - a[0].z); if (d < -1e-9) GT.push([a[0].x, a[0].z, a[0].y, a[1].x - a[0].x, a[1].z - a[0].z, a[1].y - a[0].y, a[2].x - a[0].x, a[2].z - a[0].z, a[2].y - a[0].y, d]); } }   // (faces up)
  const ground = (x, z) => { let y = -1e9; for (const t of GT) { const px = x - t[0], pz = z - t[1], u = (px * t[7] - pz * t[6]) / t[9], v = (pz * t[3] - px * t[4]) / t[9]; if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue; const h = t[2] + u * t[5] + v * t[8]; if (h < 30 && h > y) y = h; } return y > -1e8 ? y : P.valleyY(x, z); };
  const fieldSpot = () => { const [x, z] = gardenPts[Math.floor(rnd() * gardenPts.length)], dx = (rnd() - 0.5) * 3, dz = (rnd() - 0.5) * 3;
    return { x: x + dx, y: ground(x + dx, z + dz), z: z + dz, yaw: rnd() * 6.28, roof: false }; };
  const crows = [];
  if (ridges.length) {
    for (let k = 0; k < 7; k++) { const s = ridgeSpot(); crows.push({ ...s, st: 'perch', t: 5 + rnd() * 60 }); if (k % 3 === 0) { const m = { ...s }; const R = 0.55; m.x += Math.sin(s.yaw + 1.57) * R; m.z += Math.cos(s.yaw + 1.57) * R; crows.push({ ...m, st: 'perch', t: 10 + rnd() * 60 }); } }
    for (let k = 0; k < 5; k++) crows.push({ ...fieldSpot(), st: 'walk', t: 2 + rnd() * 6 });
  }
  const NC = crows.length;
  const iBody = new THREE.InstancedMesh(crowBody, crowMat, Math.max(1, NC)), iHead = new THREE.InstancedMesh(crowHead, crowMat, Math.max(1, NC)),
    iWL = new THREE.InstancedMesh(wingGeo, wingMat, Math.max(1, NC)), iWR = new THREE.InstancedMesh(wingGeo, wingMat, Math.max(1, NC));
  for (const m of [iBody, iHead, iWL, iWR]) { m.frustumCulled = false; m.castShadow = true; scene.add(m); }
  crows.forEach(c => { c.ph = rnd() * 100; c.hy = 0; c.hyT = 0; c.bow = 0; c.flap = 0; c.from = null; });
  const m4 = new THREE.Matrix4(), mB = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = V(1, 1, 1), p = V(0, 0, 0), hn = V(0, 0.22, 0.09), zero = V(0, 0, 0), one = V(1, 1, 1);
  let t = 0;
  function crowFly(c, to) { c.from = { x: c.x, y: c.y, z: c.z }; c.to = to; c.st = 'fly'; c.ft = 0; const d = Math.hypot(to.x - c.x, to.z - c.z); c.fdur = Math.max(2, d / 9 + Math.abs(to.y - c.y) / 6); c.yaw = Math.atan2(to.x - c.x, to.z - c.z); }
  function updateCrows(dt, pos) {
    let scare = false;
    if (pos) for (const c of crows) if (!c.roof && c.st !== 'fly' && Math.hypot(pos.x - c.x, pos.z - c.z) < 14 && Math.abs(pos.y - c.y) < 4) scare = true;
    crows.forEach((c, i) => {
      c.t -= dt; let pitch = 0, bob = 0, wing = -1;
      if (c.st === 'fly') {
        c.ft += dt; const f = Math.min(1, c.ft / c.fdur), s = f * f * (3 - 2 * f), arc = Math.sin(f * Math.PI) * (2.5 + c.fdur * 0.6);
        c.x = c.from.x + (c.to.x - c.from.x) * s; c.z = c.from.z + (c.to.z - c.from.z) * s; c.y = c.from.y + (c.to.y - c.from.y) * s + arc;
        pitch = 0.5 - (f < 0.15 ? (0.15 - f) * 3 : 0) + (f > 0.85 ? (f - 0.85) * 4 : 0);           // level in the air, tipped up taking off and landing
        wing = Math.sin(c.ft * 22 + c.ph) * 0.55 * (f > 0.4 && f < 0.7 ? 0.35 : 1);                 // steady rowing beats, a short glide mid-way
        if (f >= 1) { c.x = c.to.x; c.y = c.to.y; c.z = c.to.z; c.yaw = c.to.yaw; c.roof = c.to.roof; c.st = c.roof ? 'perch' : 'walk'; c.t = c.roof ? 20 + rnd() * 80 : 4 + rnd() * 10; }
      } else if (c.st === 'perch') {
        if (c.t < 0) { c.t = 0; if (rnd() < 0.3) crowFly(c, rnd() < 0.35 ? fieldSpot() : ridgeSpot()); else c.t = 15 + rnd() * 40; }
        c.hyT -= dt; if (c.hyT < 0) { c.hy = (rnd() - 0.5) * 1.6; c.hyT = 1 + rnd() * 4; }
        if (c.bowT === undefined || c.bowT < 0) c.bowT = 6 + rnd() * 20; c.bowT -= dt;
        const b = c.bowT < 1.4 ? Math.max(0, Math.sin((1.4 - c.bowT) / 1.4 * Math.PI * 3)) : 0; pitch = b * 0.5; bob = -b * 0.01;   // three bows with the call
      } else {                                                                                       // walking and pecking in the garden
        if (scare) { const s = ridgeSpot(); crowFly(c, s); return; }
        if (c.t < 0) { c.t = 3 + rnd() * 8; if (rnd() < 0.08) { crowFly(c, ridgeSpot()); return; } c.yaw += (rnd() - 0.5) * 2; c.peck = rnd() < 0.5; }
        if (!c.peck) { const sp = 0.35; c.x += Math.sin(c.yaw) * sp * dt; c.z += Math.cos(c.yaw) * sp * dt; bob = Math.abs(Math.sin(t * 9 + c.ph)) * 0.012; c.gt = (c.gt ?? 0) - dt; if (c.gt < 0) { c.gt = 0.5; c.y = ground(c.x, c.z); }
          if (c.x < -55 || c.x > 55 || c.z > -149 || c.z < -175) c.yaw = Math.atan2(-c.x, -162 - c.z); }
        else { const pk = Math.max(0, Math.sin(t * 5 + c.ph)); pitch = pk * pk * 0.9; }
        c.hy = Math.sin(t * 0.7 + c.ph) * 0.5;
      }
      // body
      q.setFromEuler(e.set(pitch, c.yaw, 0, 'YXZ')); p.set(c.x, c.y + bob, c.z); mB.compose(p, q, one); iBody.setMatrixAt(i, mB);
      // head: from the neck point, turned and tipped
      m4.compose(hn, q.setFromEuler(e.set(0, c.st === 'fly' ? 0 : c.hy, 0, 'YXZ')), one); iHead.setMatrixAt(i, m4.premultiply(mB));
      // wings: only out in flight (folded wings are part of the body)
      if (wing < -0.9) { m4.compose(zero, q, zero); iWL.setMatrixAt(i, m4); iWR.setMatrixAt(i, m4); }
      else for (const [s, im] of [[1, iWR], [-1, iWL]]) {
        m4.compose(V(s * 0.05, 0.17, 0.02), q.setFromEuler(e.set(-0.42, 0, s * wing, 'XYZ')), sc.set(s, 1, 1)); im.setMatrixAt(i, m4.premultiply(mB));
      }
    });
    for (const m of [iBody, iHead, iWL, iWR]) m.instanceMatrix.needsUpdate = true;
  }

  // ======================================================================== woodpecker
  const oaks = (P.TREES ?? []).filter(o => o.kind === 'oak').map(o => o.p);
  let WP = null;
  if (oaks.length >= 2) {
    const tT = meshesNear(oaks.map(o => [o[0], o[1]]), 1);
    // bark surface of each oak every 0.2 m up, every 30 deg round: a ray in toward the trunk's axis, kept if it hits
    // within 0.6 m of the axis on a near-vertical face (the trunk, not a leaf card)
    const trunk = oaks.map(o => { const rings = [], cy = ground0(o[0], o[1]);
      for (let h = 1.0; h <= 4.5; h += 0.2) { const ring = [];
        for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, d = V(Math.sin(a), 0, Math.cos(a));
          ray.set(V(o[0] + d.x * 2.5, cy + h, o[1] + d.z * 2.5), d.clone().negate()); ray.far = 2.5;
          const hit = ray.intersectObjects(tT, false).find(x => Math.hypot(x.point.x - o[0], x.point.z - o[1]) < 0.6 && x.face && Math.abs(x.face.normal.clone().transformDirection(x.object.matrixWorld).y) < 0.5);
          ring.push(hit ? { p: hit.point.clone(), a } : null); }
        if (ring.filter(Boolean).length < 9) break; rings.push(ring); }
      return { o, cy, rings }; });
    function ground0(x, z) { x += 1.5; ray.set(V(x, 40, z), DN); ray.far = 80; const h = ray.intersectObjects(meshesNear([[x, z]], 0.5), false).find(h => !h.object.material?.alphaTest); return h ? h.point.y : 9; }
    if (trunk.every(t => t.rings.length >= 6)) {
      const G = new THREE.Group(); scene.add(G);
      const M = c => new THREE.MeshLambertMaterial({ color: c });
      const blk = M(0x111114), wht = M(0xece8de), buff = M(0xc8bba2), red = M(0xc0242a), gry = M(0x5a5a5e);
      const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; G.add(m); return m; };
      const S = (rx, ry, rz) => new THREE.SphereGeometry(1, 8, 6).scale(rx, ry, rz);
      // frame: belly toward -z (the bark), up +y; the bird clings upright 4 cm off the bark
      add(S(0.032, 0.07, 0.028), blk, 0, 0.0, 0.004);                                   // back
      add(S(0.03, 0.062, 0.022), buff, 0, -0.005, -0.012);                              // buff underparts toward the bark
      for (const s of [-1, 1]) add(S(0.01, 0.022, 0.012), wht, s * 0.026, 0.02, 0.012);  // white shoulder ovals
      for (const s of [-1, 1]) add(S(0.008, 0.04, 0.01), M(0x1a1a1e), s * 0.029, -0.02, 0.01);   // barred flight feathers
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) add(S(0.004, 0.003, 0.004), wht, s * 0.032, -0.005 - k * 0.012, 0.014);
      add(S(0.018, 0.012, 0.014), red, 0, -0.07, -0.004);                               // red undertail
      add(new THREE.BoxGeometry(0.028, 0.08, 0.006), blk, 0, -0.1, 0.004, 0.25);         // stiff tail, propped on the bark
      const H = new THREE.Group(); H.position.set(0, 0.07, -0.004); G.add(H);           // head pivot (pecking)
      const hm = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; H.add(m); return m; };
      hm(S(0.022, 0.024, 0.024), wht, 0, 0.012, -0.004);                                 // white face
      hm(S(0.019, 0.012, 0.022), blk, 0, 0.03, 0.002);                                   // black crown
      hm(S(0.012, 0.007, 0.01), red, 0, 0.028, 0.017);                                   // red nape
      for (const s of [-1, 1]) hm(new THREE.BoxGeometry(0.003, 0.006, 0.03), blk, s * 0.021, 0.006, -0.004, 0.5);   // black moustache bar
      for (const s of [-1, 1]) hm(S(0.004, 0.004, 0.004), M(0x0a0a0a), s * 0.019, 0.017, -0.014);
      const bk = hm(new THREE.ConeGeometry(0.0065, 0.03, 5).rotateX(-Math.PI / 2), gry, 0, 0.012, -0.036);    // chisel bill toward the bark
      const WG = [-1, 1].map(s => { const w = new THREE.Group(); w.position.set(s * 0.025, 0.02, 0.01); G.add(w);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.065).translate(s * 0.085, 0, 0), M(0x141418)); m.material.side = THREE.DoubleSide; w.add(m); w.visible = false; return w; });
      void bk;
      // where it is: tree i, ring r (height), angle index k (fractional)
      const W2 = { tree: 0, r: 1, k: 3, st: 'climb', t: 1, peck: 0, drum: 0, fly: null };
      const spot = (ti, r, k) => { const R = trunk[ti].rings, rr = Math.min(R.length - 1, Math.max(0, r)); const ring = R[rr];
        let k0 = Math.floor(k) % 12, k1 = (k0 + 1) % 12; while (!ring[k0]) k0 = (k0 + 1) % 12; while (!ring[k1]) k1 = (k1 + 1) % 12;
        const f = k - Math.floor(k), a = ring[k0], b = ring[k1]; return a.p.clone().lerp(b.p, f); };
      const axis = (ti, y) => V(trunk[ti].o[0], y, trunk[ti].o[1]);
      WP = { G, H, WG, W2, trunk };
      WP.update = (dt, pos) => {
        const w = W2; w.t -= dt;
        if (w.st !== 'fly' && pos) { const tp = trunk[w.tree], dd = Math.hypot(pos.x - tp.o[0], pos.z - tp.o[1]);
          if (dd < 3.2) startFly(1 - w.tree);
          else if (dd < 7) { const away = Math.atan2(tp.o[0] - pos.x, tp.o[1] - pos.z), ka = ((away / (Math.PI * 2)) * 12 + 12) % 12;
            let dk = ((ka - w.k + 18) % 12) - 6; w.k = (w.k + Math.sign(dk) * Math.min(Math.abs(dk), dt * 5) + 12) % 12; } }
        if (w.st === 'climb') {
          if (w.t < 0) {
            if (w.r >= trunk[w.tree].rings.length - 1) { startFly(1 - w.tree); }
            else if (rnd() < 0.25) { w.st = rnd() < 0.3 ? 'drum' : 'peck'; w.t = w.st === 'drum' ? 1.4 : 2 + rnd() * 4; }
            else { w.r += 0.3; w.k = (w.k + (rnd() - 0.35) * 0.8 + 12) % 12; w.t = 0.35 + rnd() * 0.6; w.hop = 0.12; }
          }
        } else if (w.st === 'peck' || w.st === 'drum') { if (w.t < 0) { w.st = 'climb'; w.t = 0.5; } }
        let hp = 0;
        if (w.st === 'peck') hp = Math.max(0, Math.sin(w.t * 26)) * 0.45;
        if (w.st === 'drum') hp = Math.max(0, Math.sin(w.t * 95)) * 0.35;
        w.hop = Math.max(0, (w.hop ?? 0) - dt);
        if (w.st === 'fly') {
          const F = w.fly; F.t += dt; const f = Math.min(1, F.t / F.dur);
          const P0 = F.a, P1 = F.b, x = P0.x + (P1.x - P0.x) * f, z = P0.z + (P1.z - P0.z) * f;
          const cyc = (F.t * 2.2) % 1, burst = cyc < 0.45;                                   // bounding flight: beats, then a closed-wing dip
          const y = P0.y + (P1.y - P0.y) * f + Math.sin(f * Math.PI) * 1.6 + (burst ? cyc * 0.35 : 0.16 - (cyc - 0.45) * 0.5);
          G.position.set(x, y, z); G.rotation.set(0, Math.atan2(P1.x - P0.x, P1.z - P0.z) + Math.PI, 0); G.rotateX(-Math.PI / 2 + 0.15);   // belly down, head forward
          for (const [s, wg] of [[1, WG[1]], [-1, WG[0]]]) { wg.visible = burst || f < 0.1; wg.rotation.y = s * Math.sin(F.t * 40) * 0.8; }
          H.rotation.x = 0;
          if (f >= 1) { w.tree = F.to; w.r = 0; w.k = F.k; w.st = 'climb'; w.t = 0.8; for (const wg of WG) wg.visible = false; }
          return;
        }
        for (const wg of WG) wg.visible = false;
        // on the bark: centre on the surface point, belly to the trunk (frame -z toward the axis), a small jump while hitching
        const sp = spot(w.tree, Math.floor(w.r), w.k), up = Math.sin(Math.min(1, (0.12 - w.hop) / 0.12) * Math.PI) * 0.03 * (w.hop > 0 ? 1 : 0);
        const toAx = axis(w.tree, sp.y).sub(sp).setY(0).normalize();
        G.position.copy(sp).addScaledVector(toAx, -0.035); G.position.y += 0.06 + (w.r - Math.floor(w.r)) * 0.2 + up;
        G.rotation.set(0, Math.atan2(-toAx.x, -toAx.z), 0); G.rotateX(0.12);           // leaning back a touch on the tail
        H.rotation.x = -hp;
      };
      function startFly(to) {
        const w = W2, a = G.position.clone(), k = rnd() * 12, b = spot(to, 0, k).add(V(0, 0.06, 0));
        { const o = trunk[w.tree]?.o; if (o) scene.userData.shake?.(o[0], o[1], 0.35); } w.st = 'fly'; w.fly = { a, b, to, k, t: 0, dur: Math.max(1.5, a.distanceTo(b) / 7) };
      }
      WP.update(0, null);
    }
  }
  return {
    crows, ridges: ridges.length, WP,
    update(dt, pos) { t += dt; if (NC) updateCrows(dt, pos); if (WP) WP.update(dt, pos); },
  };
}
