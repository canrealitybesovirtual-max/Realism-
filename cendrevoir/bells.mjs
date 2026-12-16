// Cendrevoir: the bells of Saint-Val in the belfry, and the belfry's louvres.
// Louvres: real slanted oak boards in the eight belfry openings (down and out at 40 deg, 0.24 m apart), so from the
// street you look up between them into the belfry, as at a real church. Bells: three bronze bells (1.0, 1.6 and 1.25 m
// at the mouth) in an oak frame on the belfry floor, each on a headstock with an axle along the church's axis, swinging
// across it. The clock strikes the hours and halves with a hammer on the outside of the big bell (the bell stays still,
// as in Alsace). The Angelus is tolled on the big bell by the hammer, then the three bells are swung up and rung in a
// peal: each one strikes at the end of every swing, timed to the sound (vibes.mjs ring), then they swing down to rest.
import { archPts } from './church.mjs';

export function makeBells(THREE, scene, P, mergeGeometries) {
  const C = P.CHURCH, T = C.tower.w, th2 = T / 2, wt = C.wall, ts = C.tower.stages, X0 = C.x0, ZC = C.zc;
  const op = u => ({ u, w: 1.55, y0: ts[1] + 2.0, ys: ts[2] - 3.6, ya: ts[2] - 1.7, kind: 'pointed' });
  const col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c); for (let k = 0; k < n; k++) { a[k * 3] = cc.r; a[k * 3 + 1] = cc.g; a[k * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const ni = g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k); return n; };
  const boxG = (w, h, d, c) => col(ni(new THREE.BoxGeometry(w, h, d)), c);

  // ---- louvres: per face (outer line point, outward normal), two openings each
  const faces = [[0, -th2, -1, 0], [0, th2, 0, 1], [T, -th2, 0, -1], [T, th2, 1, 0]];
  const slats = [], oak = '#4a3f35', m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [fx, fz, nx, nz] of faces) {
    const ax = nz, az = -nx, ox = X0 + fx - nx * wt, oz = ZC + fz - nz * wt;       // inner-face origin, u along (ax, az)
    for (const u of [th2 - 1.35, th2 + 1.35]) {
      const pts = archPts(op(u)), o = op(u);
      for (let v = o.y0 + 0.14; v < o.ya - 0.12; v += 0.24) {
        let lo = Infinity, hi = -Infinity;                                        // the opening's width at this height
        for (let k = 0; k < pts.length; k++) { const [u1, v1] = pts[k], [u2, v2] = pts[(k + 1) % pts.length]; if ((v1 - v) * (v2 - v) <= 0 && v1 !== v2) { const uu = u1 + (u2 - u1) * (v - v1) / (v2 - v1); lo = Math.min(lo, uu); hi = Math.max(hi, uu); } }
        const w = hi - lo - 0.04; if (!(w > 0.12)) continue;
        const g = boxG(w, 0.022, 0.36, oak), um = (lo + hi) / 2, d = wt - 0.55;    // the louvre plane, half way through the wall
        e.set(0.7, 0, 0); q.setFromEuler(e); g.applyQuaternion(q);                 // tilt: the outer edge down
        const r = new THREE.Matrix4().makeBasis(new THREE.Vector3(ax, 0, az), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz));
        g.applyMatrix4(r); g.translate(ox + ax * um + nx * d, v, oz + az * um + nz * d); slats.push(g);
      }
      for (const s of [-1, 1]) {                                                    // the louvre frame's stiles, against the jambs
        const g = boxG(0.06, o.ys - o.y0, 0.4, oak), r = new THREE.Matrix4().makeBasis(new THREE.Vector3(ax, 0, az), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz));
        g.applyMatrix4(r); const uu = u + s * (o.w / 2 - 0.03), d = wt - 0.55; g.translate(ox + ax * uu + nx * d, (o.y0 + o.ys) / 2, oz + az * uu + nz * d); slats.push(g);
      }
    }
  }
  const woodM = new THREE.MeshLambertMaterial({ vertexColors: true });
  const fixed = [...slats];

  // ---- the bell frame: oak sills along the axis, an A-trestle each side of every bell, bearing caps
  const floorY = ts[1] + 2.2, axleY = floorY + 6.4, cz = ZC;    // a plank floor at the sills; the bells hang high, where the street sees them between the slats
  const BELLS = [{ x: X0 + 2.5, D: 1.0, n: 'Marie' }, { x: X0 + 5.0, D: 1.6, n: 'Valentin' }, { x: X0 + 7.55, D: 1.25, n: 'Odile' }];
  const frameC = '#5a4838', iron = '#2a2826';
  { const g = boxG(T - 2 * wt - 0.02, 0.12, T - 2 * wt - 0.02, '#463a2f'); g.translate(X0 + th2, floorY - 0.06, cz); fixed.push(g); }
  for (const sz of [-1, 1]) { const g = boxG(7.4, 0.3, 0.32, frameC); g.translate(X0 + 5.02, floorY + 0.15, cz + sz * 1.15); fixed.push(g); }
  for (const b of BELLS) for (const sx of [-1, 1]) {
    const px = b.x + sx * (b.D / 2 + 0.2);
    for (const sz of [-1, 1]) {                                                    // two raking posts from the sills up to the bearing
      const a = new THREE.Vector3(px, floorY + 0.3, cz + sz * 1.15), c = new THREE.Vector3(px, axleY - 0.12, cz + sz * 0.12), L = a.distanceTo(c);
      const g = boxG(0.2, L, 0.2, frameC); g.applyQuaternion(q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize())); g.translate((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2); fixed.push(g);
    }
    const tie = boxG(0.16, 0.18, 2.0, frameC); tie.translate(px, floorY + 2.6, cz); fixed.push(tie);
    const cap = boxG(0.24, 0.16, 0.44, frameC); cap.translate(px, axleY - 0.12, cz); fixed.push(cap);
    const brg = boxG(0.2, 0.1, 0.2, iron); brg.translate(px, axleY - 0.02, cz); fixed.push(brg);
  }
  for (const sx of [-1, 1]) { const g = boxG(7.4, 0.18, 0.16, frameC); g.translate(X0 + 5.02, axleY - 0.28, cz + sx * 0.34); fixed.push(g); }   // top rails
  // the clock hammer stands outside the big bell's swing: a post 1.7 m off the axle line, an arm reaching in to the sound bow
  const big = BELLS[1], lipY = axleY - 0.3 - 0.79 * big.D, hamY = lipY + 0.08, hamZ = cz + 1.7, armL = hamZ - (cz + 0.505 * big.D + 0.09);
  { const g = boxG(0.18, hamY - floorY, 0.18, frameC); g.translate(big.x, (floorY + hamY) / 2, hamZ + 0.12); fixed.push(g); }
  const fixedMesh = new THREE.Mesh(mergeGeometries(fixed), woodM); fixedMesh.receiveShadow = true; scene.add(fixedMesh);

  // ---- a bell: lathe profile (per unit mouth diameter) up from the lip: sound bow, waist, shoulder, crown, back down inside
  const prof = [[0.5, 0], [0.505, 0.03], [0.47, 0.1], [0.41, 0.22], [0.37, 0.4], [0.355, 0.56], [0.34, 0.66], [0.3, 0.73], [0.22, 0.775], [0.0, 0.79],
    [0.0, 0.755], [0.2, 0.74], [0.3, 0.69], [0.315, 0.62], [0.33, 0.5], [0.345, 0.38], [0.38, 0.21], [0.43, 0.08], [0.45, 0.0]];
  const bronze = '#5e5236', lip = '#8a7448', patina = '#4c5a46';
  const bellGeo = D => {
    const pts = prof.map(([r, y]) => new THREE.Vector2(r * D, y * D));
    const g = ni(new THREE.LatheGeometry(pts, 18)), p = g.attributes.position, n = p.count, a = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { const y = p.getY(k) / D, r = Math.hypot(p.getX(k), p.getZ(k)) / D, c = new THREE.Color(y < 0.035 ? lip : y > 0.6 && r > 0.25 ? patina : bronze); if (y < 0.12 && r < 0.46 && r > 0.35) c.set(lip); a[k * 3] = c.r; a[k * 3 + 1] = c.g; a[k * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.translate(0, -0.79 * D - 0.3, 0); return g;      // crown 0.3 under the axle
  };
  const bellM = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const bells = BELLS.map((b, i) => {
    const D = b.D, parts = [bellGeo(D)];
    const hs = boxG(D * 0.62 + 0.3, 0.3, 0.3, '#4e3e30'); hs.translate(0, -0.15, 0); parts.push(hs);                   // oak headstock
    for (const sx of [-1, 1]) { const st = boxG(0.05, 0.42, 0.33, iron); st.translate(sx * D * 0.2, -0.22, 0); parts.push(st); }   // iron straps over the crown
    const ax = col(ni(new THREE.CylinderGeometry(0.045, 0.045, D + 0.4, 8)), iron); ax.rotateZ(Math.PI / 2); parts.push(ax);     // the axle into its bearings
    const lever = boxG(0.06, 0.7, 0.06, iron); lever.translate(D * 0.31 + 0.15, 0.32, 0); parts.push(lever);                   // the swing motor's lever
    const g = new THREE.Group(); g.position.set(b.x, axleY, cz);
    const m = new THREE.Mesh(mergeGeometries(parts), bellM); m.receiveShadow = true; g.add(m);
    const cl = new THREE.Group(); cl.position.set(0, -0.36, 0);                                                                 // the clapper on its pivot in the crown
    const rod = boxG(0.04, 0.64 * D, 0.04, iron); rod.translate(0, -0.32 * D, 0);
    const ball = col(ni(new THREE.SphereGeometry(0.075 * D, 8, 6)), iron); ball.translate(0, -0.66 * D, 0);
    const clm = new THREE.Mesh(mergeGeometries([rod, ball]), bellM); cl.add(clm); g.add(cl);
    scene.add(g);
    return { g, cl, D, x: b.x, idx: i, th: 0, ph: 0, A: 0 };
  });
  // the clock hammer: an arm from its pivot on the post, an iron head resting a few cm off the big bell's sound bow
  const hamPivot = new THREE.Group(); hamPivot.position.set(big.x, hamY, hamZ);
  { const arm = boxG(0.05, 0.06, armL, iron); arm.translate(0, 0, -armL / 2);
    const head = boxG(0.14, 0.16, 0.12, '#1e1c1a'); head.translate(0, 0, -armL + 0.06);
    const boss = col(ni(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 8)), iron); boss.rotateZ(Math.PI / 2);
    hamPivot.add(new THREE.Mesh(mergeGeometries([arm, head, boss]), bellM)); scene.add(hamPivot); }

  // ---- ringing: events in real seconds from ring() (the same timetable as vibes.mjs)
  let t = 0; const strikes = [], peal = [];
  function ring(kind, n = 1) {
    const t0 = t + 0.1;
    if (kind === 'hour') for (let k = 0; k < n; k++) strikes.push(t0 + k * 2.1);
    else if (kind === 'half') strikes.push(t0);
    else if (kind === 'angelus') {
      let s = t0; for (let g = 0; g < 3; g++) { for (let k = 0; k < 3; k++) { strikes.push(s); s += 2.2; } s += 4.5; }
      peal.push({ t0: s, end: s + 35 * 0.55 });                                         // bell b strikes at s + (3m + b) 0.55
    }
  }
  const PER = 1.65, AMP = 1.15, RISE = 8, FALL = 14;
  function update(dt) {
    t += Math.min(dt, 0.1);
    // the hammer: lifts 0.4 s before each strike and drops onto the bell
    let lift = 0; for (let k = strikes.length - 1; k >= 0; k--) { const s = strikes[k]; if (t > s + 0.25) { strikes.splice(k, 1); continue; } const a = s - t; if (a < 0.4 && a > 0) lift = Math.max(lift, Math.sin((0.4 - a) / 0.4 * Math.PI / 2) * (a < 0.06 ? a / 0.06 : 1)); }
    const parked = peal.length && t > peal[0].t0 - RISE - 2 && t < peal[0].end + FALL;   // hooked up out of the bells' way during a peal
    hamPivot.rotation.x += ((parked ? 1.5 : 0.35 * lift) - hamPivot.rotation.x) * (parked ? Math.min(1, dt * 2) : 1);
    // the peal: swing up, ring, swing down
    const P0 = peal[0]; if (P0 && t > P0.end + FALL + 2) peal.shift();
    for (const b of bells) {
      let A = 0, phase = 0;
      if (P0) {
        const tb = P0.t0 + b.idx * 0.55;
        if (t < P0.t0 - RISE) A = 0; else if (t < tb) A = AMP * Math.min(1, (t - (P0.t0 - RISE)) / (RISE + b.idx * 0.55));
        else if (t < P0.end) A = AMP; else A = AMP * Math.max(0, 1 - (t - P0.end) / FALL);
        phase = Math.PI * (t - tb) / PER;                                                // an extreme (a strike) at tb + k PER
      }
      b.A += (A - b.A) * Math.min(1, dt * 3);
      const th = b.A * Math.cos(phase);
      b.g.rotation.x = th;
      // the clapper trails the bell and falls against the sound bow at each extreme
      const lag = b.A * Math.cos(phase - 0.55) * 0.7;
      b.cl.rotation.x = Math.max(-0.5, Math.min(0.5, lag - th));
    }
  }
  return { update, ring, bells, hammer: hamPivot, t: () => t };
}
