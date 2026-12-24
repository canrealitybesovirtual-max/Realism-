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
// Trunk surfaces are found by rays at load, so it sits on the bark of the trees as drawn. Both birds: one instanced draw a species (fauna.mjs).
import { fauna, COL } from './fauna.mjs';
import { groundY as soil } from './outland.mjs';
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
  const GC = 2, GN = Math.max(1, Math.ceil((gb[2] - gb[0]) / GC)), GM = Math.max(1, Math.ceil((gb[3] - gb[1]) / GC)), GB = Array.from({ length: GN * GM }, () => []), gi = (v, a, n) => Math.max(0, Math.min(n - 1, Math.floor((v - a) / GC)));   // which of them lie over each 2 m square
  for (const t of GT) { const x0 = t[0] + Math.min(0, t[3], t[6]), x1 = t[0] + Math.max(0, t[3], t[6]), z0 = t[1] + Math.min(0, t[4], t[7]), z1 = t[1] + Math.max(0, t[4], t[7]), e = 0.01; for (let j = gi(z0 - e, gb[1], GM); j <= gi(z1 + e, gb[1], GM); j++) for (let i = gi(x0 - e, gb[0], GN); i <= gi(x1 + e, gb[0], GN); i++) GB[j * GN + i].push(t); }
  const ground = (x, z) => { let y = -1e9; for (const t of GB[gi(z, gb[1], GM) * GN + gi(x, gb[0], GN)]) { const px = x - t[0], pz = z - t[1], u = (px * t[7] - pz * t[6]) / t[9], v = (pz * t[3] - px * t[4]) / t[9]; if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue; const h = t[2] + u * t[5] + v * t[8]; if (h < 30 && h > y) y = h; } return y > -1e8 ? y : P.valleyY(x, z); };
  // open ground: nothing built on it (a shed's or a greenhouse's roof is the first thing under a ray there: crows came down on it and sank through)
  const open = (x, z) => { const h = soil(x, z); return h === null || Math.abs(ground(x, z) - h) < 0.12; }, room = (x, z) => open(x, z) && open(x + 0.45, z) && open(x - 0.45, z) && open(x, z + 0.45) && open(x, z - 0.45);
  const fieldSpot = () => { let x = 0, z = 0; for (let k = 0; k < 14; k++) { const g = gardenPts[Math.floor(rnd() * gardenPts.length)]; x = g[0] + (rnd() - 0.5) * 3; z = g[1] + (rnd() - 0.5) * 3; if (room(x, z)) break; } const dx = 0, dz = 0;
    return { x: x + dx, y: ground(x + dx, z + dz), z: z + dz, yaw: rnd() * 6.28, roof: false }; };
  const crows = [];
  if (ridges.length) {
    for (let k = 0; k < 7; k++) { const s = ridgeSpot(); crows.push({ ...s, st: 'perch', t: 5 + rnd() * 60 }); if (k % 3 === 0) { const m = { ...s }; const R = 0.55; m.x += Math.sin(s.yaw + 1.57) * R; m.z += Math.cos(s.yaw + 1.57) * R; crows.push({ ...m, st: 'perch', t: 10 + rnd() * 60 }); } }
    for (let k = 0; k < 5; k++) crows.push({ ...fieldSpot(), st: 'walk', t: 2 + rnd() * 6 });
  }
  const NC = crows.length, K = fauna(THREE, scene), CB = K.add('crow', Math.max(1, NC), { range: 230 }), ease = (a, b, k) => a + (b - a) * Math.min(1, k), snow = (x, z) => K.snow ? K.snow(x, z) * 0.7 : 0;
  crows.forEach((c, i) => { Object.assign(c, { i, ph: rnd() * 100, hy: 0, hyT: 0, from: null, dn: 0, bw: 0, v: 0, turn: c.yaw, yt: c.yaw }); CB.color(i, COL(['#1b1c21', '#1f2025', '#18191e'][i % 3]), [1, 1, 1], 1 + i * 2, 0);
    c.q = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sc: 0.95 + 0.1 * rnd(), nk: [0, 0, 0, 0, 0], hy: 0, hr: 0, hz: 0, open: 0, f1: 0, f2: 0, tw: 0, fan: 0, tail: 0, legs: 0, crouch: 0, air: false, gnd: null }; c.gf = (x, z) => ground(x, z) + snow(x, z); });
  let t = 0;
  function crowFly(c, to) { c.from = { x: c.x, y: c.y, z: c.z }; c.to = to; c.st = 'fly'; c.ft = 0; const d = Math.hypot(to.x - c.x, to.z - c.z); c.fdur = Math.max(2.4, d / 9 + Math.abs(to.y - c.y) / 6); }
  const turn = (c, to, r) => { const d = Math.atan2(Math.sin(to - c.yaw), Math.cos(to - c.yaw)); c.yaw += Math.sign(d) * Math.min(Math.abs(d), r); return Math.abs(d); };
  function updateCrows(dt, pos) {
    let scare = false;
    if (pos) for (const c of crows) if (!c.roof && c.st !== 'fly' && ((Math.hypot(pos.x - c.x, pos.z - c.z) < 14 && Math.abs(pos.y - c.y) < 4) || K.scared(c.x, c.y, c.z, 6))) scare = true;
    for (const c of crows) { const q = c.q; c.t -= dt; let dn = 0, bow = 0, land = 0;
      if (c.st === 'fly') {
        c.ft += dt; const f = Math.min(1, c.ft / c.fdur), s = f * f * (3 - 2 * f), ox = c.x, oy = c.y, oz = c.z, arc = Math.sin(f * Math.PI) * (2.5 + c.fdur * 0.6);
        c.x = c.from.x + (c.to.x - c.from.x) * s; c.z = c.from.z + (c.to.z - c.from.z) * s; c.y = c.from.y + (c.to.y - c.from.y) * s + arc; const vx = c.x - ox, vz = c.z - oz, vy = (c.y - oy) / Math.max(dt, 1e-3); land = Math.max(0, 1 - (1 - f) * c.fdur / 0.9);
        const was = c.yaw; turn(c, land > 0.4 ? c.to.yaw : Math.hypot(vx, vz) > 1e-4 ? Math.atan2(vx, vz) : c.yaw, dt * 4); const gl = f > 0.45 && f < 0.68 ? 1 : 0; c.gl = ease(c.gl ?? 0, gl, dt * 4); const w = c.ft * 25 + c.ph, a = 1 - c.gl;   // steady rowing beats, a short glide mid-way
        q.f1 = Math.sin(w) * 0.62 * a + 0.12 + 0.12 * c.gl; q.f2 = Math.sin(w - 0.95) * 0.36 * a - 0.12; q.tw = Math.cos(w) * -0.18 * a; q.roll = ease(q.roll, Math.max(-0.5, Math.min(0.5, -(c.yaw - was) / Math.max(dt, 1e-3) * 0.25)), dt * 4); q.pitch = ease(q.pitch, 0.36 - Math.max(-0.4, Math.min(0.6, vy * 0.1)) - land * 0.7, dt * 7); q.open = ease(q.open, 1, dt * 9); q.fan = land; q.legs = land > 0.4 ? 0 : 1; q.air = true; q.hy = 0; q.hz = q.crouch = 0; const n = q.nk; n[0] = ease(n[0], 0.6, dt * 6); n[1] = ease(n[1], 0.25, dt * 6); n[2] = ease(n[2], 0, dt * 6); n[3] = ease(n[3], -0.2, dt * 6); n[4] = ease(n[4], -0.85 + land * 0.5, dt * 6);
        if (f >= 1) { c.x = c.to.x; c.y = c.to.y; c.z = c.to.z; c.turn = c.yaw; c.roof = c.to.roof; c.st = c.roof ? 'perch' : 'walk'; c.t = c.roof ? 20 + rnd() * 80 : 4 + rnd() * 10; c.v = 0; }
        q.x = c.x; q.y = c.y; q.z = c.z; q.yaw = c.yaw; q.shk = 0; CB.bird(c.i, q, dt); continue;
      }
      if (c.st === 'perch') {
        if (c.t < 0) { c.t = 0; if (rnd() < 0.3) crowFly(c, rnd() < 0.35 ? fieldSpot() : ridgeSpot()); else c.t = 15 + rnd() * 40; }
        c.hyT -= dt; if (c.hyT < 0) { c.hy = (rnd() - 0.5) * 1.6; c.hyT = 1 + rnd() * 4; }
        if (c.bowT === undefined || c.bowT < 0) c.bowT = 6 + rnd() * 20; c.bowT -= dt;
        bow = c.bowT < 1.4 ? Math.max(0, Math.sin((1.4 - c.bowT) / 1.4 * Math.PI * 3)) : 0;           // three bows with the call
      } else {                                                                                       // walking and pecking in the garden
        if (scare) { crowFly(c, ridgeSpot()); continue; }
        if (c.t < 0) { c.t = 3 + rnd() * 8; if (rnd() < 0.08) { crowFly(c, ridgeSpot()); continue; } c.turn = c.yaw + (rnd() - 0.5) * 2; c.peck = rnd() < 0.5; }
        if (c.x < -55 || c.x > 55 || c.z > -149 || c.z < -175) { c.turn = Math.atan2(-c.x * 0.2, -162 - c.z); c.peck = false; } const off = turn(c, c.turn, dt * 1.8);
        c.v = ease(c.v, c.peck || off > 1 ? 0 : 0.36, dt * 6); if (c.v > 0.02 && !open(c.x + Math.sin(c.yaw) * 0.32, c.z + Math.cos(c.yaw) * 0.32)) { c.v = 0; c.turn = c.yaw + (c.i % 2 ? 1.3 : -1.3); } c.x += Math.sin(c.yaw) * c.v * dt; c.z += Math.cos(c.yaw) * c.v * dt; c.y = ease(c.y, ground(c.x, c.z), dt * 12);
        if (c.peck) { const u = (t * 0.85 + c.ph) % 1; dn = u < 0.34 ? Math.sin(u / 0.34 * Math.PI) : 0; } c.hy = Math.sin(t * 0.7 + c.ph) * 0.6;
      }
      c.dn = ease(c.dn, dn, dt * 18); c.bw = ease(c.bw, bow, dt * 14); const D = c.dn, b = c.bw, n = q.nk, u = (CB.A[c.i].ph * 2) % 1; q.hz = Math.min(1, c.v * 4) * 0.02 * (u < 0.6 ? 0.5 - u / 0.6 : (u - 0.6) / 0.4 - 0.5); q.pitch = ease(q.pitch, 0.76 * D + 0.42 * b, dt * 16); q.crouch = 0.08 * D; q.roll = ease(q.roll, 0, dt * 6);
      n[0] = 0.5 * D + 0.1 * b; n[1] = 0.25 * D + 0.1 * b; n[2] = 0.1 * D; n[3] = 0; n[4] = -0.05 * D - 0.35 * b; q.hy = ease(q.hy, c.hy * (1 - D), dt * 7); q.open = ease(q.open, 0, dt * 7); q.f1 = ease(q.f1, 0.4, dt * 6); q.f2 = ease(q.f2, 0, dt * 6); q.fan = ease(q.fan, b * 0.6, dt * 8); q.legs = 0; q.air = false; q.gnd = c.roof ? null : c.gf;
      q.x = c.x; q.y = c.y + (c.roof ? 0 : snow(c.x, c.z)); q.z = c.z; q.yaw = c.yaw; q.shk = c.roof ? 0 : 1; CB.bird(c.i, q, dt);
    }
    CB.end(pos?.x, pos?.z);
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
      const S = K.add('woodpecker', 1, { range: 80, shadow: false }); S.color(0, COL('#17171b'), [1, 1, 1], 1, 0);
      const q = { x: 0, y: 0, z: 0, yaw: 0, pitch: -1.6, roll: 0, sc: 1, nk: [0, 0, 0, 0, 0], hy: 0, hr: 0, hz: 0, open: 0, f1: 0, f2: 0, tw: 0, fan: 0, tail: -0.12, legs: 1, crouch: 0, air: true, shk: 0 }, CY = 0.068, OUT = 0.047;   // the belly 4.7 cm off the bark: feet, bill and tail tip reach it
      // where it is: tree, ring r (height), angle index k (fractional); (x, y, z) = the body's middle
      const w = { tree: 0, r: 1, k: 3, st: 'climb', t: 1, hop: 0, look: 0, lt: 1, x: 0, y: 0, z: 0, ax: 0, az: 0, a: V(), b: V(), to: 0, kb: 0, ft: 0, dur: 1, op: 0 };
      // the bark under it, and which way the trunk's axis lies; between two rings it goes from one to the next (it hitches up, it does not jump from ring to ring)
      const spot = (ti, r, k) => { const R = trunk[ti].rings, r0 = Math.max(0, Math.min(R.length - 1, Math.floor(r))), fr = Math.max(0, Math.min(1, r - r0)); let x = 0, y = 0, z = 0;
        for (const [ri, wr] of [[r0, 1 - fr], [Math.min(R.length - 1, r0 + 1), fr]]) { const ring = R[ri]; let k0 = Math.floor(k) % 12, k1 = (k0 + 1) % 12; while (!ring[k0]) k0 = (k0 + 11) % 12; while (!ring[k1]) k1 = (k1 + 1) % 12; const f = k - Math.floor(k), A = ring[k0].p, B = ring[k1].p; x += (A.x + (B.x - A.x) * f) * wr; y += (A.y + (B.y - A.y) * f) * wr; z += (A.z + (B.z - A.z) * f) * wr; }
        const dx = trunk[ti].o[0] - x, dz = trunk[ti].o[1] - z, l = Math.hypot(dx, dz) || 1; w.ax = dx / l; w.az = dz / l; w.x = x - w.ax * OUT; w.y = y; w.z = z - w.az * OUT; };
      function startFly(to) { { const o = trunk[w.tree].o; scene.userData.shake?.(o[0], o[1], 0.2); } w.a.set(w.x, w.y, w.z); w.kb = rnd() * 12; spot(to, 0.4, w.kb); w.b.set(w.x, w.y, w.z); w.to = to; w.st = 'fly'; w.ft = 0; w.dur = Math.max(1.6, w.a.distanceTo(w.b) / 6.5); w.x = w.a.x; w.y = w.a.y; w.z = w.a.z; }
      WP = { w, q, S, trunk, startFly };
      WP.update = (dt, pos, away) => {
        w.t -= dt; const far = pos ? Math.hypot(pos.x - w.x, pos.z - w.z) : 1e9;
        if (away && w.st !== 'fly') { if (!w.gone && (far > 14 || !K.sees(w.x, w.z))) w.gone = true; } else if (w.gone && (far > 14 || !K.sees(w.x, w.z))) w.gone = false;      // at night and in the rain it sits in its hole
        if (w.gone) { S.hide(0); S.end(); return; }
        if (w.st !== 'fly' && pos) { const tp = trunk[w.tree], dd = Math.hypot(pos.x - tp.o[0], pos.z - tp.o[1]);
          if (dd < 3.2) startFly(1 - w.tree);
          else if (dd < 7) { const aw = Math.atan2(tp.o[0] - pos.x, tp.o[1] - pos.z), ka = ((aw / (Math.PI * 2)) * 12 + 12) % 12, dk = ((ka - w.k + 18) % 12) - 6; if (Math.abs(dk) > 0.3) { w.k = (w.k + Math.sign(dk) * Math.min(Math.abs(dk), dt * 3) + 12) % 12; w.hop = Math.max(w.hop, 0.06); } } }   // round to the far side
        if (w.st === 'climb' && w.t < 0) {
          if (w.r >= trunk[w.tree].rings.length - 1.2) startFly(1 - w.tree);
          else if (rnd() < 0.25) { w.st = rnd() < 0.2 ? 'drum' : 'peck'; w.t = w.st === 'drum' ? 0.7 : 2 + rnd() * 4; }
          else { w.r1 = w.r + 0.28; w.k1 = w.k + (rnd() - 0.35) * 0.6; w.hop = 0.14; w.t = 0.45 + rnd() * 0.8; }
        } else if ((w.st === 'peck' || w.st === 'drum') && w.t < 0) { w.st = 'climb'; w.t = 0.5; }
        const n = q.nk;
        if (w.st === 'fly') {                                       // bounding flight: a burst of beats, then the wings shut and a dip
          w.ft += dt; const f = Math.min(1, w.ft / w.dur), e = f * f * (3 - 2 * f) * 0.35 + f * 0.65, dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, cyc = (w.ft * 1.9) % 1, beat = cyc < 0.55 || f < 0.12 || f > 0.8, land = Math.max(0, (f - 0.82) / 0.18), off = Math.min(1, w.ft * 5), py = w.y;
          w.x = w.a.x + dx * e; w.z = w.a.z + dz * e; w.y = w.a.y + (w.b.y - w.a.y) * e + Math.sin(f * Math.PI) * 1.3 + 0.16 * Math.sin(cyc * 6.283 - 0.6) * Math.sin(f * Math.PI); 
          const lx = Math.atan2(dx, dz), D = Math.atan2(Math.sin(lx - q.yaw), Math.cos(lx - q.yaw)); q.yaw += D * Math.min(1, dt * 9);
          w.op = ease(w.op, beat ? 1 : 0.12, dt * 16); const u = w.ft * 78; q.open = w.op; q.f1 = Math.sin(u) * 0.85 * w.op + 0.15; q.f2 = Math.sin(u - 0.9) * 0.4 * w.op; q.tw = Math.cos(u) * -0.2 * w.op; q.pitch = ease(q.pitch, land > 0 ? -1.35 * land : 0.12 - Math.max(-0.4, Math.min(0.5, (w.y - py) / Math.max(dt, 1e-3) * 0.12)), dt * (land > 0 ? 14 : 8)); q.fan = land; q.tail = 0; q.hy = 0; q.hz = 0;
          n[0] = ease(n[0], 0.35 * off, dt * 9); n[1] = ease(n[1], 0.2 * off, dt * 9); n[2] = ease(n[2], 0, dt * 9); n[3] = ease(n[3], -0.1, dt * 9); n[4] = ease(n[4], -0.35 + 0.8 * land, dt * 9);
          if (f >= 1) { w.tree = w.to; w.r = w.r1 = 0.4; w.k = w.k1 = w.kb; w.st = 'climb'; w.t = 0.8; }
        } else {
          if (w.hop > 0) { w.hop -= dt; const u = Math.min(1, dt / Math.max(w.hop + dt, dt)); if (w.r1 !== undefined) { w.r += (w.r1 - w.r) * u; w.k = (w.k + (w.k1 - w.k) * u + 24) % 12; w.k1 = w.hop > 0 ? w.k1 : w.k; } } else { w.r1 = w.r; w.k1 = w.k; }
          spot(w.tree, w.r, w.k); const up = w.hop > 0 ? Math.sin(Math.min(1, w.hop / 0.14) * Math.PI) : 0, ph = w.st === 'peck' ? Math.max(0, Math.sin(w.t * 17)) * (Math.sin(w.t * 2.1) > -0.35 ? 1 : 0) : w.st === 'drum' ? 0.5 + 0.5 * Math.sin(w.t * 110) : 0, back = w.st === 'peck' ? 1 - ph : w.st === 'drum' ? 0.25 : 0.15;
          if ((w.lt -= dt) < 0) { w.lt = 0.7 + rnd() * 2.2; w.look = rnd() < 0.5 ? 0 : (rnd() - 0.5) * 1.8; }
          w.x -= w.ax * 0.012 * up; w.z -= w.az * 0.012 * up; const yw = Math.atan2(w.ax, w.az), D = Math.atan2(Math.sin(yw - q.yaw), Math.cos(yw - q.yaw)); q.yaw += Math.max(-9, Math.min(9, D * 14)) * dt;
          q.open = ease(q.open, 0, dt * 9); w.op = q.open; q.f1 = ease(q.f1, 0.3, dt * 9); q.f2 = ease(q.f2, 0, dt * 9); q.tw = 0; q.fan = ease(q.fan, 0, dt * 9); q.tail = -0.12 - 0.12 * up; q.pitch = ease(q.pitch, -1.58 - 0.07 * back, dt * 16); q.hy = ease(q.hy, w.st === 'climb' ? w.look : 0, dt * 9);
          n[0] = 0.24 - 0.2 * back; n[1] = 0.27 - 0.16 * back; n[2] = 0.3 - 0.05 * back; n[3] = 0.3; n[4] = 0.42 + 0.15 * back; }
        q.x = w.x; q.y = w.y - CY; q.z = w.z; S.bird(0, q, dt); S.end(pos?.x, pos?.z);
      };
    }
  }
  return {
    crows, ridges: ridges.length, WP,
    update(dt, pos, away) { t += dt; if (NC) updateCrows(dt, pos); if (WP) WP.update(dt, pos, away); },
  };
}
