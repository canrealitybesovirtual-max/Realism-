// Cendrevoir: life in the town (step 10c): flocks of feral pigeons on the squares. They walk, bob their heads and peck;
// come within a few metres (or run at them) and the flock bursts up with a clatter of wings, flies to the roofs round
// the square, perches on the chimneys a while, then drops back down. Each part (body, head, two wings) is one
// InstancedMesh for every bird, so the whole town's pigeons are four draw calls.

import { WATER } from './watersim.mjs';
export function makeLife(THREE, scene, P, T, groundY, sfx = {}, boats = []) {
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
  const mBody = mk(bodyG), mHead = mk(headG), mWL = mk(wingG, wmat), mWR = mk(wingG, wmat), WINGS = [[mWR, 1], [mWL, -1]], PARTS = [mBody, mHead, mWL, mWR];   // fixed lists: nothing new per bird per frame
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
  function update(dt, pos, running, rain = 0) {               // rain 0..1: they sit out anything more than a drizzle up on the chimneys
    for (const s of spots) {
      if (rain > 0.25 && s.flock.some(b => b.st === 'ground')) scare(s, s.c[0], s.c[1]);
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
        if (b.t > b.wait && rain < 0.12) {                                    // back down, somewhere in the square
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
      for (const [m, sd] of WINGS) {
        if (b.flap) Mw.makeRotationZ(beat); else Mw.copy(RY);
        Mw.premultiply(sd > 0 ? ID : MX); if (b.flap) Mw.setPosition(sd * 0.05, 0.17, 0.0); else Mw.setPosition(sd * 0.07, 0.185, -0.05);
        m.setMatrixAt(i, Mt.copy(M4).multiply(Mw));
      }
    });
    for (const m of PARTS) m.instanceMatrix.needsUpdate = true;
    ducks.update(dt, pos, running);
  }
  const ducks = makeDucks(THREE, scene, P, paint, mat, wmat, sfx, boats);
  return { update, birds, ducks: ducks.list, freeze: ducks.freeze };
}

// ------------------------------------------------ ducks on the canal (step 8b)
// Mallards in pairs and small parties: the drake green-headed with a white collar, chestnut breast, grey flanks and a
// curled black tail, the hen mottled brown; both with the blue speculum. They paddle about their stretch of the canal
// leaving a V of ripples, stop to preen, up-end to dabble (tail in the air), and quack. Come down onto the wharf near
// them and they paddle off; come close (or run) and they splash up and fly low along the canal, landing again 30-50 m
// on. Body, head and wing for each kind are instanced; the wakes are one more draw.
function makeDucks(THREE, scene, P, paint, mat, wmat, sfx, boats) {
  const Y = P.CANAL.yWater, X0 = P.CANAL.wharfX[0] + 4, X1 = P.CANAL.wharfX[1] - 2, ZM = P.CANAL.water - 0.8;
  const merge = (l) => mergeGeo(THREE, l);
  const kinds = {
    drake: { grey: [0.62, 0.62, 0.6], breast: [0.42, 0.22, 0.12], tail: [0.08, 0.08, 0.08], head: [0.08, 0.3, 0.16], bill: [0.82, 0.72, 0.2] },
    hen: { grey: [0.45, 0.33, 0.22], breast: [0.5, 0.37, 0.24], tail: [0.36, 0.27, 0.18], head: [0.42, 0.31, 0.2], bill: [0.62, 0.42, 0.18] },
  };
  const G = {};
  for (const [k, c] of Object.entries(kinds)) {
    const mottle = (base, i) => k === 'hen' ? base.map(v => v * (0.82 + 0.3 * ((i * 7919) % 13) / 13)) : base;
    const body = paint(new THREE.IcosahedronGeometry(0.12, 1).scale(1.0, 0.72, 2.05).translate(0, 0.06, 0.02),
      (p, i) => p.getZ(i) < -0.12 ? mottle(c.breast, i) : p.getZ(i) > 0.2 ? c.tail : p.getY(i) < 0.0 ? mottle(c.grey.map(v => v * 0.8), i) : mottle(c.grey, i));
    const curl = paint(new THREE.TorusGeometry(0.02, 0.006, 3, 6, Math.PI).rotateY(Math.PI / 2).translate(0, 0.16, 0.24), () => k === 'drake' ? c.tail : c.grey);
    const spec = paint(new THREE.BoxGeometry(0.245, 0.03, 0.06).translate(0, 0.1, 0.1), () => [0.15, 0.2, 0.6]);   // the blue speculum on the folded wing
    G[k] = { body: merge([body, curl, spec]) };
    const head = paint(new THREE.IcosahedronGeometry(0.055, 1).scale(0.9, 0.95, 1.15).translate(0, 0.11, 0), (p, i) => mottle(c.head, i));
    const neck = paint(new THREE.CylinderGeometry(0.035, 0.05, 0.12, 6).translate(0, 0.05, 0.01), (p, i) => p.getY(i) < 0.0 ? c.breast : k === 'drake' && p.getY(i) < 0.03 ? [0.92, 0.92, 0.9] : mottle(c.head, i));
    const bill = paint(new THREE.BoxGeometry(0.04, 0.016, 0.07).translate(0, 0.1, -0.08), () => c.bill);
    G[k].head = merge([head, neck, bill]);              // pivot at the base of the neck
    G[k].wing = paint(new THREE.BoxGeometry(0.3, 0.012, 0.15).translate(0.15, 0, 0.0), (p, i) => p.getX(i) > 0.24 ? [0.25, 0.22, 0.2] : Math.abs(p.getZ(i) - 0.03) < 0.03 && p.getX(i) < 0.18 ? [0.15, 0.2, 0.62] : c.grey);
  }
  // the party: who swims where
  let seed = 23; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const parties = [[-86, ['drake', 'hen']], [-48, ['drake', 'hen', 'hen']], [-6, ['drake', 'hen']], [30, ['drake', 'drake', 'hen', 'hen']], [70, ['hen', 'drake']]];
  const list = [];
  for (const [hx, ks] of parties) ks.forEach((k, j) => list.push({ k, hx, x: hx + j * 0.7 - 0.5, z: (rnd() - 0.5) * 4, y: Y, yaw: rnd() * 6.28, sp: 0, st: 'swim', t: rnd() * 5, tgt: null, dab: 0, preen: 0, ph: rnd() * 6, vy: 0, size: k === 'drake' ? 1.0 : 0.92, lead: j }));
  const count = { drake: list.filter(d => d.k === 'drake').length, hen: list.filter(d => d.k === 'hen').length };
  const mk = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; scene.add(o); return o; };
  const IM = {};
  for (const k of ['drake', 'hen']) IM[k] = { body: mk(G[k].body, mat, count[k]), head: mk(G[k].head, mat, count[k]), wl: mk(G[k].wing, wmat, count[k]), wr: mk(G[k].wing, wmat, count[k]) };
  let n = { drake: 0, hen: 0 }; list.forEach((d, j) => { d.i = n[d.k]++; d.j = j; });
  const DWINGS = {}, DPARTS = []; for (const k of ['drake', 'hen']) { DWINGS[k] = [[IM[k].wr, 1], [IM[k].wl, -1]]; DPARTS.push(...Object.values(IM[k])); }
  // the wake: a soft V of two ripple lines behind each duck, scaled by its speed
  const wakeTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const cx = cv.getContext('2d'), im = cx.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const u = (x - 32) / 32, v = y / 63, arm = Math.abs(Math.abs(u) - v * 0.62), a = Math.max(0, 1 - arm * 14) * (1 - v) * Math.min(1, v * 6) + Math.max(0, 1 - Math.abs(Math.abs(u) - v * 0.62 + 0.12) * 20) * (1 - v) * 0.45 * Math.min(1, v * 4);
      im.data.set([235, 240, 242, Math.min(255, a * 200)], (y * 64 + x) * 4);
    }
    cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const wakes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, opacity: 0.55 }), list.length);
  wakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); wakes.frustumCulled = false; wakes.renderOrder = 3; scene.add(wakes);
  const M4 = new THREE.Matrix4(), Mt = new THREE.Matrix4(), Mh = new THREE.Matrix4(), Mw = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), MX = new THREE.Matrix4().makeScale(-1, 1, 1);
  const FOLD = new THREE.Matrix4().makeBasis(new THREE.Vector3(0.04, -0.1, 0.99), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -0.3, -0.06));
  const clampX = x => Math.max(X0, Math.min(X1, x)), clampZ = z => Math.max(-ZM, Math.min(ZM, z));
  // frozen over (snow.mjs): they all crowd into the one hole they keep open
  const HOLE = [-6, 0.6], inHole = () => { const a = rnd() * 6.28, q = 2.7 * Math.sqrt(rnd()); return [HOLE[0] + Math.cos(a) * q, HOLE[1] + Math.sin(a) * q]; }; let hole = false;
  const freeze = on => { if (on !== hole) { hole = on; for (const d of list) { d.feed = null; d.wait = 0; if (on) { [d.x, d.z] = inHole(); d.st = 'swim'; d.y = Y; d.vy = 0; } d.tgt = null; } } return HOLE; };
  function update(dt, pos, running) {
    for (const d of list) {
      d.t += dt;
      const dx = d.x - pos.x, dz = d.z - pos.z, dh = Math.hypot(dx, dz), near = Math.hypot(dh, (pos.y - Y) * 0.8);
      if (d.st === 'swim' || d.st === 'flee') {
        if (d.feed?.gone) { d.feed = null; d.tgt = null; }
        if (d.feed && near < 0.9) d.feed = null;
        const bold = d.feed ? 0.4 : 1;                                   // bread on the water: they come closer than they like
        if (near < 2.3 * bold || (running && near < 6 * bold)) {                      // splash up and away along the canal
          const dir = Math.sign(dx) || (rnd() < 0.5 ? -1 : 1), go = 30 + rnd() * 20;
          let tx = clampX(d.x + dir * go); if (Math.abs(tx - d.x) < 12) tx = clampX(d.x - dir * go);
          d.st = 'fly'; d.tgt = hole ? inHole() : [tx, clampZ((rnd() - 0.5) * 5)]; d.vy = 2.4; d.t = 0; d.dab = d.preen = 0; sfx.splash?.(d.x, d.z, 1); if (rnd() < 0.7) sfx.quack?.(d.x, d.z, d.k);
        } else if (near < 5.5 * bold && !hole) { d.st = 'flee'; d.tgt = [clampX(d.x + dx / dh * 6), clampZ(d.z + dz / dh * 3 - Math.sign(pos.z) * 2)]; d.dab = d.preen = 0; }
        else if (d.st === 'flee' && near > 8) d.st = 'swim';
        if (!d.tgt || (d.st === 'swim' && Math.hypot(d.tgt[0] - d.x, d.tgt[1] - d.z) < 0.4)) {          // a new spot on its stretch, or a rest
          if (d.tgt && rnd() < 0.6) { d.wait = 2 + rnd() * 7; if (rnd() < 0.45) d.dab = 1.2 + rnd() * 1.8; else if (rnd() < 0.5) d.preen = 2 + rnd() * 2; }
          const lead = list.find(o => o.hx === d.hx && o.lead === 0);
          d.tgt = d.lead && lead !== d ? [clampX(lead.x + (rnd() - 0.5) * 2.5), clampZ(lead.z + (rnd() - 0.5) * 2)] : hole ? inHole() : [clampX(d.hx + (rnd() - 0.5) * 40), clampZ((rnd() - 0.5) * 7)]; if (hole) d.tgt = inHole();
        }
        // bread: each to its own side of it, bill in (afloat.mjs hands out the sides); no two in one place
        let peck = false, hold = false; if (d.feed && d.st === 'swim') { const tx = d.feed.x + Math.cos(d.fa) * 0.52, tz = d.feed.z + Math.sin(d.fa) * 0.52, l = Math.hypot(tx - d.x, tz - d.z); d.wait = d.dab = d.preen = 0; d.tgt ??= [0, 0]; if (l > (d.hd ? 0.32 : 0.16)) { d.hd = false; d.tgt[0] = clampX(tx); d.tgt[1] = clampZ(tz); } else { hold = d.hd = true; d.tgt[0] = d.feed.x; d.tgt[1] = d.feed.z; if (Math.sin(d.yaw) * (d.x - d.feed.x) + Math.cos(d.yaw) * (d.z - d.feed.z) > 0.8 * Math.hypot(d.x - d.feed.x, d.z - d.feed.z)) { peck = true; d.feed.eat += dt * 0.03; if (rnd() < dt * 1.5) sfx.ring?.(d.feed.x, d.feed.z); } }
          for (const q of list) if (q !== d && q.st !== 'fly') { const ax = d.x - q.x, az = d.z - q.z, a = Math.hypot(ax, az); if (a < 0.42 && a > 1e-3) { d.x += ax / a * (0.42 - a) * Math.min(1, dt * 5); d.z += az / a * (0.42 - a) * Math.min(1, dt * 5); } } }
        d.peck = (d.peck ?? 0) + ((peck ? 1 : 0) - (d.peck ?? 0)) * Math.min(1, dt * 5);
        const want = hold ? 0 : d.feed && d.st === 'swim' ? 0.75 : d.st === 'flee' ? 1.1 : d.wait > 0 || d.dab > 0 || d.preen > 0 ? 0 : 0.38;
        if (d.wait > 0) d.wait -= dt; if (d.dab > 0) d.dab -= dt; if (d.preen > 0) d.preen -= dt;
        const ty = Math.atan2(-(d.tgt[0] - d.x), -(d.tgt[1] - d.z)); let da = ((ty - d.yaw + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
        if (want > 0 || hold) d.yaw += Math.max(-1, Math.min(1, da)) * dt * 2.2;
        d.sp += (want * Math.max(0, Math.cos(da)) - d.sp) * Math.min(1, dt * 1.8);
        d.x = clampX(d.x - Math.sin(d.yaw) * d.sp * dt); d.z = clampZ(d.z - Math.cos(d.yaw) * d.sp * dt); d.y = Y;
        for (const b of boats) {                                          // keep clear of the boats' hulls
          const c = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = (d.x - b.x) * c - (d.z - b.z) * sn, lz = (d.x - b.x) * sn + (d.z - b.z) * c, hx = b.len / 2 + 0.35, hz = b.beam / 2 + 0.3;
          if (Math.abs(lx) < hx && Math.abs(lz) < hz) { const nz = (lz >= 0 ? 1 : -1) * hz, wx = b.x + lx * c + nz * sn, wz = b.z - lx * sn + nz * c;
            if (Math.abs(wz) <= ZM) { d.x = wx; d.z = wz; } else { d.x = clampX(b.x + Math.sign(lx || 1) * (hx + 0.1) * c); } }
        }
        if (d.st === 'swim' && rnd() < dt * 0.012) sfx.quack?.(d.x, d.z, d.k);
      } else if (d.st === 'fly') {                                         // low over the water, wings beating; glide in, splash down
        const ex = d.tgt[0] - d.x, ez = d.tgt[1] - d.z, l = Math.hypot(ex, ez), cruise = Y + 1.6;
        const hs = Math.min(9, 2 + d.t * 9, l * 1.2 + 1.5); d.yaw = Math.atan2(-ex, -ez);
        d.x += ex / (l || 1) * hs * dt; d.z += ez / (l || 1) * hs * dt;
        const ty = l > 6 ? cruise : Y + (l / 6) * 1.6; d.vy += ((ty - d.y) * 3 - d.vy) * Math.min(1, dt * 4); d.y += d.vy * dt;
        d.sp = hs;
        if (l < 0.3) { d.st = 'swim'; d.y = Y; d.sp = 0.6; d.t = 0; d.tgt = null; d.wait = 1.5; sfx.splash?.(d.x, d.z, 0.6); }
      }
      // pose
      const k = d.k, im = IM[k], fly = d.st === 'fly', bob = fly ? 0 : Math.sin(d.t * 1.9 + d.ph) * 0.008;
      const dab = d.dab > 0 ? Math.min(1, Math.min(d.dab, 3 - d.dab) * 3) : 0;
      Q.setFromEuler(E.set(fly ? -0.12 : -dab * 1.25 + Math.sin(d.t * 1.3 + d.ph) * 0.03, d.yaw, Math.sin(d.t * 1.1 + d.ph) * 0.03, 'YXZ'));
      V.set(d.x, d.y + bob + dab * 0.06 + (fly ? 0 : WATER.h(d.x, d.z)), d.z); S.setScalar(d.size); M4.compose(V, Q, S); im.body.setMatrixAt(d.i, M4);
      const pre = d.preen > 0 ? Math.sin(d.t * 3) : 0, look = Math.sin(d.t * 0.7 + d.ph) * 0.4 * (1 - dab);
      Mh.makeRotationFromEuler(E.set(-0.15 + (fly ? -0.6 : 0) + pre * 0.4 + dab * 0.3 - (d.peck > 0.02 ? d.peck * 1.1 * Math.max(0, Math.sin(d.t * 7 + d.ph)) : 0), look + pre * 1.8, 0, 'YXZ')); Mh.setPosition(0, 0.1, -0.2 + (fly ? -0.05 : 0)); im.head.setMatrixAt(d.i, Mt.copy(M4).multiply(Mh));
      const beat = fly ? Math.sin(d.t * 38 + d.ph) * 0.95 + 0.15 : 0;
      for (const [m, sd] of DWINGS[k]) {
        if (fly) { Mw.makeRotationZ(beat); Mw.premultiply(sd > 0 ? Mt.identity() : MX); Mw.setPosition(sd * 0.06, 0.11, 0.02); }
        else { Mw.copy(FOLD); if (sd < 0) Mw.premultiply(MX); Mw.setPosition(sd * 0.1, 0.12, -0.1); }
        m.setMatrixAt(d.i, Mt.copy(M4).multiply(Mw));
      }
      const w = fly ? 0 : Math.min(1, d.sp / 0.9);
      Q.setFromAxisAngle(V.set(0, 1, 0), d.yaw); S.set(0.35 + w * 1.4, 1, 0.3 + w * 2.6 * (1 - 0.4 * WATER.k(d.x))); V.set(d.x, Y + 0.012 + WATER.h(d.x, d.z), d.z); wakes.setMatrixAt(d.j, M4.compose(V, Q, S.multiplyScalar(w > 0.05 ? 1 : 0)));
    }
    for (const m of DPARTS) m.instanceMatrix.needsUpdate = true;
    wakes.instanceMatrix.needsUpdate = true;
  }
  return { update, list, freeze };
}

function mergeGeo(THREE, list) {                                // non-indexed merge of position + colour (and normals)
  const ps = [], cs = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0, p = g.getAttribute('position'), c = g.getAttribute('color'); for (let i = 0; i < p.count; i++) { ps.push(p.getX(i), p.getY(i), p.getZ(i)); cs.push(...(c ? [c.getX(i), c.getY(i), c.getZ(i)] : [1, 1, 1])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); g.computeVertexNormals(); return g;
}
