// Cendrevoir: red squirrels in the plane trees (two in the churchyard, one under the boules court's trees).
// On the ground they move in bounds (an arc every ~40 cm, the tail streaming), stop to sit up and nibble with the tail
// curled up the back, cache a seed, then bound to the next spot near their tree or across to the next tree. Now and then
// one runs up a trunk in a slight spiral and disappears into the crown for a while, then comes down head first.
// Come within 5 m (8 m if you run) and it races to the nearest trunk, climbs, and stops 2 m up on the side of the
// trunk away from you, peering round it. Each squirrel: body with head, and the tail on its own pivot (two meshes).
export function makeSquirrels(THREE, scene, P, groundAt) {
  const R = (a, b) => { const h = Math.sin(a * 39.71 + b * 83.13) * 43758.5453; return h - Math.floor(h); };
  const RED = [0.44, 0.2, 0.085], BELLY = [0.9, 0.85, 0.74];
  const paint = (g, f) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const merge = gs => { const ps = [], cs = []; for (const g of gs) { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { ps.push(p.getX(i), p.getY(i), p.getZ(i)); cs.push(c.getX(i), c.getY(i), c.getZ(i)); } }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); o.computeVertexNormals(); return o; };
  const ell = (sx, sy, sz, x, y, z, f) => paint(new THREE.IcosahedronGeometry(1, 1).scale(sx, sy, sz).translate(x, y, z), f);
  const fur = (x, y, z) => y < 0.035 && z < 0.06 ? BELLY : RED.map(v => v * (0.92 + 0.16 * R(x * 50, z * 50)));
  // body 20 cm with the head (nose to -z, back +y, ground at 0): haunches, chest, head, ears with tufts, black eye, paws
  const bodyG = merge([ell(0.045, 0.045, 0.085, 0, 0.055, 0.01, fur), ell(0.05, 0.05, 0.05, 0, 0.05, 0.05, fur),
    ell(0.032, 0.032, 0.04, 0, 0.075, -0.09, (x, y, z) => y < 0.06 ? BELLY : RED), ell(0.018, 0.016, 0.022, 0, 0.068, -0.12, () => RED.map(v => v * 0.8)),
    ell(0.009, 0.022, 0.006, 0.017, 0.11, -0.08, () => RED.map(v => v * 0.7)), ell(0.009, 0.022, 0.006, -0.017, 0.11, -0.08, () => RED.map(v => v * 0.7)),
    ell(0.006, 0.007, 0.005, 0.026, 0.083, -0.1, () => [0.02, 0.02, 0.02]), ell(0.006, 0.007, 0.005, -0.026, 0.083, -0.1, () => [0.02, 0.02, 0.02]),
    ell(0.012, 0.03, 0.04, 0.03, 0.025, 0.06, fur), ell(0.012, 0.03, 0.04, -0.03, 0.025, 0.06, fur),                    // hind legs
    ell(0.008, 0.028, 0.01, 0.018, 0.022, -0.055, () => RED), ell(0.008, 0.028, 0.01, -0.018, 0.022, -0.055, () => RED)]);   // forepaws
  // the tail: 18 cm of bushy fur on its own pivot at the rump; it is built straight back (+z) and bent per pose
  const tailG = merge(Array.from({ length: 7 }, (_, k) => ell(0.03 + 0.008 * Math.sin(k / 6 * Math.PI), 0.032, 0.035, 0, 0, 0.018 + k * 0.026, () => RED.map(v => v * (1.05 - 0.04 * k)))));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // home trees (plan TREES): each squirrel keeps to a group of trees
  const trees = P.TREES.filter(t => t.kind === 'plane'), byNear = (x, z) => trees.slice().sort((a, b) => Math.hypot(a.p[0] - x, a.p[1] - z) - Math.hypot(b.p[0] - x, b.p[1] - z));
  const groves = [[64, -114.25], [78, -114.25], [21, -43.4]].map(c => byNear(...c).filter(t => Math.hypot(t.p[0] - c[0], t.p[1] - c[1]) < 16).slice(0, 3));
  const onGrave = (x, z) => (P.GRAVES ?? []).some(g => Math.abs(x - g.p[0]) < 0.75 && z > g.p[1] - 0.45 && z < g.p[1] + 2.15);
  const blocked = (x, z) => onGrave(x, z) || (P.FEATURES ?? []).some(f => f.kind === 'boules' ? false : f.w && Math.abs(x - f.x) < f.w / 2 + 0.2 && Math.abs(z - f.z) < f.w / 2 + 0.2);
  const trunkR = h => 0.23 - 0.08 * Math.min(1, h / 4.2) + 0.03;               // the trunk's surface (index.html plane trunks: 0.23 m at the foot)
  const sq = groves.map((g, i) => { const B = new THREE.Mesh(bodyG, mat), T = new THREE.Mesh(tailG, mat); B.castShadow = T.castShadow = true; B.matrixAutoUpdate = T.matrixAutoUpdate = false; scene.add(B, T);
    const t0 = g[0].p, a = R(i, 1) * 6.28; return { i, g, B, T, x: t0[0] + Math.cos(a) * 2, z: t0[1] + Math.sin(a) * 2, y: 0, st: 'sit', wait: 2 + R(i, 2) * 4, tree: null, h: 0, ang: 0, fwd: [0, -1], ph: 0, tgt: null, t: R(i, 3) * 9 }; });
  const M = new THREE.Matrix4(), MT = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), V = new THREE.Vector3(), E = new THREE.Euler(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1);
  const pick = s => { for (let k = 0; k < 12; k++) { const tr = s.g[Math.floor(R(s.t, k) * s.g.length)].p, a = R(k, s.t) * 6.28, r = 0.8 + R(s.t + 1, k) * 3.2, x = tr[0] + Math.cos(a) * r, z = tr[1] + Math.sin(a) * r; if (!blocked(x, z)) return [x, z]; } return [s.x, s.z]; };
  function update(dt, pos, running, rain = 0) {
    for (const s of sq) {
      s.t += dt; s.wait -= dt;
      const dx = pos.x - s.x, dz = pos.z - s.z, near = Math.hypot(dx, dz) < (running ? 8 : 5) && Math.abs(pos.y - s.y) < 2;   // pos: the player's feet
      if (near && (s.st === 'sit' || s.st === 'hop')) { const tr = byNear(s.x, s.z)[0]; s.tree = tr; s.st = 'flee'; s.away = Math.atan2(-(pos.z - tr.p[1]), -(pos.x - tr.p[0])); }   // the side of the trunk away from you
      if (rain > 0.2 && s.st === 'sit') { s.tree = byNear(s.x, s.z)[0]; s.st = 'flee'; s.away = R(s.t, 9) * 6.28; s.up = true; }   // up into the crown out of the rain
      if (s.st === 'sit' && s.wait <= 0) { if (R(s.t, 7) < 0.22) { s.tree = s.g[Math.floor(R(s.t, 8) * s.g.length)]; s.st = 'flee'; s.away = R(s.t, 9) * 6.28; s.up = true; } else { s.tgt = pick(s); s.st = 'hop'; } }
      if (s.st === 'hop' || s.st === 'flee') {                       // bounding over the ground to a spot or to the foot of a trunk
        const [tx, tz] = s.st === 'flee' ? [s.tree.p[0] + Math.cos(s.away) * trunkR(0), s.tree.p[1] + Math.sin(s.away) * trunkR(0)] : s.tgt;
        const ex = tx - s.x, ez = tz - s.z, l = Math.hypot(ex, ez), sp = s.st === 'flee' ? 3.6 : 1.4;
        if (l < 0.08) { if (s.st === 'flee') { s.st = 'climb'; s.h = 0.05; s.ang = s.away; s.top = s.up ? 4.6 : 1.9 + R(s.t, 5) * 0.6; s.up = false; } else { s.st = 'sit'; s.wait = 2 + R(s.t, 11) * 6; } }
        else { const st = Math.min(l, sp * dt); s.x += ex / l * st; s.z += ez / l * st; s.fwd = [ex / l, ez / l]; s.ph = (s.ph + st / 0.38) % 1; }
        s.y = groundAt(s.x, s.z);
      } else if (s.st === 'climb') {                                  // up the trunk in a slight spiral; into the crown, or clinging to watch
        s.h = Math.min(s.top, s.h + dt * (s.top > 4 ? 1.6 : 2.4)); s.ang += dt * (s.top > 4 ? 0.5 : 0.15);
        if (s.h >= s.top) { if (s.top > 4) { s.st = 'crown'; scene.userData.shake?.(s.tree.p[0], s.tree.p[1], 0.4); s.wait = 20 + R(s.t, 12) * 40; } else { s.st = 'cling'; s.wait = 6 + R(s.t, 13) * 8; } }
      } else if (s.st === 'cling') {                                  // peering round the trunk; keeps on the far side while you move
        const away = Math.atan2(-(pos.z - s.tree.p[1]), -(pos.x - s.tree.p[0])); let da = ((away - s.ang + Math.PI) % 6.283 + 6.283) % 6.283 - Math.PI; s.ang += Math.max(-1.5 * dt, Math.min(1.5 * dt, da));
        if (s.wait <= 0 && !near) { s.st = 'down'; } else if (s.wait <= 0) s.wait = 3;
      } else if (s.st === 'crown') { if (s.wait <= 0 && rain < 0.1) { s.st = 'down'; s.h = 4.6; } }
      else if (s.st === 'down') { s.h -= dt * 1.4; if (s.h <= 0.05) { s.st = 'hop'; s.x = s.tree.p[0] + Math.cos(s.ang) * (trunkR(0) + 0.12); s.z = s.tree.p[1] + Math.sin(s.ang) * (trunkR(0) + 0.12); s.tgt = pick(s); } }
      // pose
      const hidden = s.st === 'crown' || (s.h > 3.9 && (s.st === 'climb' || s.st === 'down'));
      if (s.st === 'climb' || s.st === 'cling' || s.st === 'down') {
        const ty = groundAt(s.tree.p[0], s.tree.p[1]), rr = trunkR(s.h), ox = Math.cos(s.ang), oz = Math.sin(s.ang);
        V.set(s.tree.p[0] + ox * rr, ty + s.h, s.tree.p[1] + oz * rr); s.x = V.x; s.z = V.z; s.y = ty;
        Y.set(ox, 0, oz); const f = s.st === 'down' ? -1 : 1; Z.set(0, -f, 0); X.crossVectors(Y, Z);   // belly to the bark, nose up (or down)
        M.makeBasis(X, Y, Z).setPosition(V);
        if (s.st === 'cling') { Q.setFromAxisAngle(V.set(0, 1, 0), Math.sin(s.t * 1.3) * 0.25); M.multiply(MT.makeRotationFromQuaternion(Q)); }
        MT.makeRotationFromEuler(E.set(-0.5 + Math.sin(s.t * 6) * 0.05, 0, 0)).setPosition(0, 0.05, 0.08);   // tail flat along the bark, flicking
      } else {
        const sit = s.st === 'sit', hop = s.st === 'hop' || s.st === 'flee', arc = hop ? Math.sin(Math.PI * s.ph) * (s.st === 'flee' ? 0.16 : 0.1) : 0;
        Y.set(0, 1, 0); Z.set(-s.fwd[0], 0, -s.fwd[1]); X.crossVectors(Y, Z); M.makeBasis(X, Y, Z).setPosition(s.x, s.y + arc, s.z);
        if (sit) M.multiply(MT.makeTranslation(0, 0, 0.06)).multiply(MT.makeRotationX(0.72 + Math.sin(s.t * 9) * 0.03)).multiply(MT.makeTranslation(0, 0, -0.06));   // sitting up on the haunches, nibbling
        else if (hop) M.multiply(MT.makeRotationX(Math.cos(Math.PI * s.ph) * 0.25));
        MT.makeRotationFromEuler(E.set(sit ? 1.9 : hop ? 0.7 + Math.sin(s.ph * 6.283) * 0.3 : 1.2, 0, 0)).setPosition(0, sit ? 0.03 : 0.05, 0.09);   // sitting: the tail curled up the back
      }
      if (hidden) M.scale(S.set(0.001, 0.001, 0.001));
      s.B.matrix.copy(M); s.T.matrix.copy(M).multiply(MT);
      s.B.matrixWorldNeedsUpdate = s.T.matrixWorldNeedsUpdate = true;
    }
  }
  update(0, new THREE.Vector3(0, 100, 0), false);
  return { update, list: sq };
}
