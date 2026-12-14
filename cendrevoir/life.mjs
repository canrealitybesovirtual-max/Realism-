// Cendrevoir: life in the town (step 10c): flocks of feral pigeons on the squares. They walk, bob their heads and peck;
// come within a few metres (or run at them) and the flock bursts up with a clatter of wings, flies to the roofs round
// the square, perches on the chimneys a while, then drops back down. Each part (body, head, two wings) is one
// InstancedMesh for every bird, so the whole town's pigeons are four draw calls.

export function makeLife(THREE, scene, P, T, groundY, sfx = {}) {
  // ------------------------------------------------ a pigeon (metres; its nose to -z): body, neck and head, tail, wings
  const paint = (g, c) => { const n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c(g.getAttribute('position'), i), i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const grey = [0.42, 0.45, 0.52], pale = [0.6, 0.62, 0.66], dark = [0.2, 0.21, 0.25], neck = [0.25, 0.4, 0.32];
  const body = paint(new THREE.IcosahedronGeometry(0.085, 1).scale(0.85, 0.78, 1.55).translate(0, 0.13, 0.02), (p, i) => p.getZ(i) > 0.09 ? dark : p.getY(i) < 0.1 ? pale : grey);
  const tail = paint(new THREE.BoxGeometry(0.07, 0.012, 0.11).translate(0, 0.14, 0.17), () => dark);
  const legs = paint(new THREE.BoxGeometry(0.012, 0.075, 0.012).translate(0.025, 0.04, 0.02), () => [0.65, 0.3, 0.3]);
  const legs2 = legs.clone().translate(-0.05, 0, 0);
  const bodyG = mergeGeo(THREE, [body, tail, legs, legs2]);
  const headG = paint(mergeGeo(THREE, [new THREE.IcosahedronGeometry(0.038, 1).scale(1, 1, 1.15).translate(0, 0.05, -0.01), new THREE.CylinderGeometry(0.03, 0.042, 0.07, 6).translate(0, 0.0, 0.01), new THREE.ConeGeometry(0.009, 0.03, 4).rotateX(-Math.PI / 2).translate(0, 0.045, -0.055)]),
    (p, i) => p.getY(i) < 0.025 ? neck : p.getZ(i) < -0.045 ? [0.3, 0.28, 0.26] : dark);         // head pivot at the shoulders
  const wingG = paint(new THREE.BoxGeometry(0.2, 0.012, 0.13).translate(0.1, 0, 0.015), (p, i) => p.getX(i) > 0.16 ? dark : (Math.abs(p.getZ(i) - 0.04) < 0.02 ? dark : pale));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // ------------------------------------------------ the flocks
  const spots = [{ c: [6, -56], r: 7, n: 16 }, { c: [68, -52], r: 8, n: 14 }, { c: [-37, -45], r: 3.5, n: 6 }];
  const N = spots.reduce((a, s) => a + s.n, 0);
  const wmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });   // a wing mirrored for the left side
  const mk = (g, m0 = mat) => { const m = new THREE.InstancedMesh(g, m0, N); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; scene.add(m); return m; };
  const mBody = mk(bodyG), mHead = mk(headG), mWL = mk(wingG, wmat), mWR = mk(wingG, wmat);
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const birds = [];
  for (const s of spots) {
    const perch = T.chimneys.filter(c => Math.hypot(c[0] - s.c[0], c[2] - s.c[1]) < 45);   // where this flock flies to
    s.perch = perch.length ? perch : [[s.c[0], 12, s.c[1]]]; s.flock = [];
    for (let k = 0; k < s.n; k++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * s.r, x = s.c[0] + Math.cos(a) * r, z = s.c[1] + Math.sin(a) * r;
      const b = { s, x, y: groundY(x, z), z, yaw: rnd() * 6.28, st: 'ground', t: rnd() * 3, peck: 0, walk: 0, vx: 0, vy: 0, vz: 0, flap: 0, tgt: null, size: 0.9 + rnd() * 0.2, ph: rnd() * 6 };
      birds.push(b); s.flock.push(b);
    }
  }
  const RY = new THREE.Matrix4().makeBasis(new THREE.Vector3(0.05, -0.14, 0.99), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.5, -0.06)),   // folded: along the back, the chord down the flank
     MX = new THREE.Matrix4().makeScale(-1, 1, 1), ID = new THREE.Matrix4(), Mt = new THREE.Matrix4();
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), Mh = new THREE.Matrix4(), Mw = new THREE.Matrix4();
  function scare(s, px, pz) {                                  // the whole flock goes up
    if (s.flock.every(b => b.st !== 'ground')) return;
    sfx.flutter?.(s.c[0], s.c[1]);
    for (const b of s.flock) {
      if (b.st !== 'ground') continue;
      const p = s.perch[Math.floor(rnd() * s.perch.length)], dx = b.x - px, dz = b.z - pz, l = Math.hypot(dx, dz) || 1;
      b.st = 'fly'; b.tgt = [p[0] + (rnd() - 0.5) * 0.5, p[1] + 0.02, p[2] + (rnd() - 0.5) * 0.5]; b.vx = dx / l * 3; b.vz = dz / l * 3; b.vy = 3.2 + rnd() * 1.5; b.t = rnd() * 0.15;
    }
  }
  function update(dt, pos, running) {
    for (const s of spots) {
      const d = Math.hypot(pos.x - s.c[0], pos.z - s.c[1]);
      if (d < s.r + 6) for (const b of s.flock) if (b.st === 'ground' && Math.hypot(pos.x - b.x, pos.z - b.z) < (running ? 6 : 3.2) && Math.abs(pos.y - b.y) < 2.5) { scare(s, pos.x, pos.z); break; }
      if (sfx.coo && d < 14 && rnd() < dt * 0.15 && s.flock.some(b => b.st === 'ground')) sfx.coo(s.c[0], s.c[1]);
    }
    birds.forEach((b, i) => {
      b.t += dt;
      if (b.st === 'ground') {                                 // walk a few steps, bob, peck, turn
        if (b.peck > 0) b.peck -= dt; else if (rnd() < dt * 0.7) b.peck = 0.45;
        if (b.walk > 0) {
          b.walk -= dt; const sp = 0.32; b.x -= Math.sin(b.yaw) * sp * dt; b.z -= Math.cos(b.yaw) * sp * dt;
          const dc = Math.hypot(b.x - b.s.c[0], b.z - b.s.c[1]); if (dc > b.s.r) b.yaw = Math.atan2(b.x - b.s.c[0], b.z - b.s.c[1]);   // back toward the middle
          if ((b.t * 6 | 0) % 2 === 0) b.y = groundY(b.x, b.z);
        } else if (rnd() < dt * 0.5) { b.walk = 0.6 + rnd() * 1.8; b.yaw += (rnd() - 0.5) * 2.2; }
        b.flap = 0;
      } else if (b.st === 'fly' || b.st === 'home') {       // flap up and across, glide the last stretch, land
        const [tx, ty, tz] = b.tgt, dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, l = Math.hypot(dx, dy, dz);
        const want = Math.min(7.5, l * 1.6 + 0.6), k = Math.min(1, dt * 2.2);
        b.vx += ((dx / l) * want - b.vx) * k; b.vz += ((dz / l) * want - b.vz) * k; b.vy += ((dy / l) * want + (b.t < 0.6 ? 2.5 : 0) - b.vy) * k;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.yaw = Math.atan2(-b.vx, -b.vz);
        b.flap = l > 3 || b.t < 1 ? 1 : 0.35;
        if (l < 0.2) { b.x = tx; b.y = ty; b.z = tz; b.vx = b.vy = b.vz = 0; b.st = b.st === 'fly' ? 'perch' : 'ground'; b.t = 0; b.flap = 0; if (b.st === 'perch') b.wait = 18 + rnd() * 25; }
      } else if (b.st === 'perch') {
        if (b.t > b.wait) {                                    // back down, somewhere in the square
          const a = rnd() * 6.28, r = Math.sqrt(rnd()) * b.s.r * 0.8, x = b.s.c[0] + Math.cos(a) * r, z = b.s.c[1] + Math.sin(a) * r;
          b.st = 'home'; b.tgt = [x, groundY(x, z), z]; b.t = 0.6; b.vy = 0.5;
        }
        if (b.peck > 0) b.peck -= dt; else if (rnd() < dt * 0.15) b.peck = 0.6;
      }
      // pose: body (bob while walking, nose up in flight), head (pecks), wings (folded or beating)
      const bob = b.st === 'ground' && b.walk > 0 ? Math.sin(b.t * 16) : 0, pitch = b.st === 'ground' || b.st === 'perch' ? (b.peck > 0 ? 0.35 : 0) : -0.15 - Math.max(-0.4, Math.min(0.4, b.vy * 0.06));
      Q.setFromEuler(E.set(pitch, b.yaw, 0, 'YXZ')); V.set(b.x, b.y, b.z); S.setScalar(b.size); M4.compose(V, Q, S); mBody.setMatrixAt(i, M4);
      const hp = b.peck > 0 ? Math.sin(Math.min(1, (0.45 - b.peck) / 0.45) * Math.PI) * 0.9 : 0;
      Mh.makeRotationX(-hp); Mh.setPosition(0, 0.19, -0.1 - bob * 0.018); mHead.setMatrixAt(i, Mt.copy(M4).multiply(Mh));
      const beat = b.flap ? Math.sin(b.t * 50 + b.ph) * 1.1 * b.flap + 0.2 : 0;
      for (const [m, sd] of [[mWR, 1], [mWL, -1]]) {
        if (b.flap) Mw.makeRotationZ(beat); else Mw.copy(RY);
        Mw.premultiply(sd > 0 ? ID : MX); if (b.flap) Mw.setPosition(sd * 0.05, 0.17, 0.0); else Mw.setPosition(sd * 0.07, 0.185, -0.05);
        m.setMatrixAt(i, Mt.copy(M4).multiply(Mw));
      }
    });
    for (const m of [mBody, mHead, mWL, mWR]) m.instanceMatrix.needsUpdate = true;
  }
  return { update, birds };
}

function mergeGeo(THREE, list) {                                // non-indexed merge of position + colour (and normals)
  const ps = [], cs = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0, p = g.getAttribute('position'), c = g.getAttribute('color'); for (let i = 0; i < p.count; i++) { ps.push(p.getX(i), p.getY(i), p.getZ(i)); cs.push(...(c ? [c.getX(i), c.getY(i), c.getZ(i)] : [1, 1, 1])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); g.computeVertexNormals(); return g;
}
