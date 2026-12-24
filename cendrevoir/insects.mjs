// Cendrevoir: late insects on a sunny October day. Wasps (the last workers of the year, drunk on rotting fruit) zigzag
// over the litter bins' rims and the fruit and honey stalls, landing on the rim or the crates for a moment and taking
// off again; butterflies (red admiral, small tortoiseshell, speckled wood) flutter between the asters of the Belvedere
// parterre and the market's flower stalls, settle on a flower and bask with their wings open, or close them. Only in
// sun and mild air: from late morning to mid-afternoon, not in drizzle, not under cloud. Small and CPU-cheap (about
// 60 instances, set on the CPU, three draws), drawn only near you.
export function makeInsects(THREE, scene, P) {
  const rnd = (() => { let s = 77; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  // ---------------------------------------------------------------- the wasps
  const spots = [];
  for (const b of P.BINS ?? []) spots.push({ x: b.p[0], y: 0.97, z: b.p[1], r: 0.24, n: 3 });
  for (const m of P.MARKET ?? []) if (m.kind === 'fruit' || m.kind === 'honey') spots.push({ x: m.x, y: 1.05, z: m.z - (m.face ?? 1) * 0.35, r: 0.55, n: 4, stall: true });
  const W = [];
  for (const s of spots) for (let i = 0; i < s.n; i++) W.push({ s, a: rnd() * 6.28, ph: rnd() * 100, land: 0, lx: 0, lz: 0, p: new THREE.Vector3(s.x, s.y + 0.3, s.z), hd: 0 });
  const wb = []; const add = (geo, col) => { const c = new THREE.Color(col); const n = geo.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(arr, 3)); wb.push(geo.toNonIndexed ? (geo.index ? geo.toNonIndexed() : geo) : geo); };
  // 17 mm: yellow face, black thorax, a waist like a thread, the banded abdomen tapering to its sting, feelers and dangling legs (it flies backwards along -z: the head)
  add(new THREE.SphereGeometry(0.0021, 6, 5).scale(1.15, 1, 0.8).translate(0, 0, -0.0072), 0x1c1810); add(new THREE.SphereGeometry(0.0017, 5, 4).scale(1, 1, 0.6).translate(0, -0.0004, -0.0084), 0xc79a22);
  add(new THREE.SphereGeometry(0.0025, 6, 5).scale(1, 1, 1.35).translate(0, 0, -0.0028), 0x17140e); for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.0006, 4, 3).translate(s * 0.0018, 0.0013, -0.0048), 0xc79a22);
  { const R = [0.0009, 0.0024, 0.0029, 0.0028, 0.0023, 0.0014, 0.0003], Z = [0.0006, 0.0018, 0.0036, 0.0054, 0.0072, 0.0088, 0.0102]; for (let k = 0; k < 6; k++) { const zm = Z[k] + (Z[k + 1] - Z[k]) * 0.42, rm = R[k] + (R[k + 1] - R[k]) * 0.42; add(new THREE.CylinderGeometry(rm, R[k], zm - Z[k], 7, 1, true).rotateX(Math.PI / 2).translate(0, 0, (Z[k] + zm) / 2), 0x15120c); add(new THREE.CylinderGeometry(R[k + 1], rm, Z[k + 1] - zm, 7, 1, true).rotateX(Math.PI / 2).translate(0, 0, (zm + Z[k + 1]) / 2), 0xcf9f1c); } }
  for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.0002, 0.00025, 0.0036, 3).rotateX(-1.1).rotateY(-s * 0.5).translate(s * 0.0018, 0.001, -0.0102), 0x15120c); for (let k = 0; k < 3; k++) add(new THREE.CylinderGeometry(0.0002, 0.0003, 0.006, 3).rotateX(0.5 + k * 0.25).rotateZ(s * 0.45).translate(s * 0.0024, -0.0034, -0.0032 + k * 0.0024), 0x9a7a24); }
  const wgeo = mergeAll(THREE, wb), wmat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const wim = new THREE.InstancedMesh(wgeo, wmat, W.length); wim.frustumCulled = false; scene.add(wim);
  const wing = new THREE.PlaneGeometry(0.0105, 0.0032).translate(0.0052, 0, 0).rotateX(-Math.PI / 2);
  const wwm = new THREE.MeshBasicMaterial({ color: 0x6a5c42, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
  const wwi = new THREE.InstancedMesh(wing, wwm, W.length * 2); wwi.frustumCulled = false; scene.add(wwi);
  // ---------------------------------------------------------------- the butterflies
  const SP = [{ n: 'red admiral' }, { n: 'small tortoiseshell' }, { n: 'speckled wood' }];
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 64; const g = cv.getContext('2d');
  const wingShape = (x0, draw) => {                                           // one cell: the right fore and hind wing seen from above, body on the left edge
    g.save(); g.beginPath(); g.moveTo(x0 + 2, 30); g.quadraticCurveTo(x0 + 30, 0, x0 + 62, 6); g.quadraticCurveTo(x0 + 56, 26, x0 + 44, 33);
    g.quadraticCurveTo(x0 + 54, 46, x0 + 40, 60); g.quadraticCurveTo(x0 + 18, 62, x0 + 2, 36); g.closePath(); g.clip(); draw(); g.restore();
  };
  wingShape(0, () => { g.fillStyle = '#1a1410'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#d8461e'; g.save(); g.translate(30, 18); g.rotate(-0.45); g.fillRect(-14, -4, 30, 8); g.restore(); g.fillRect(22, 50, 30, 6);
    g.fillStyle = '#f2efe6'; for (const [x, y, r] of [[52, 10, 3], [46, 8, 2.5], [56, 15, 2]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } });
  wingShape(64, () => { g.fillStyle = '#d0661c'; g.fillRect(64, 0, 64, 64); g.fillStyle = '#1a140e'; for (const [x, y, r] of [[86, 14, 5], [96, 10, 4], [104, 20, 4], [118, 8, 5], [84, 44, 8]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.fillStyle = '#e8d060'; g.beginPath(); g.arc(112, 12, 3, 0, 7); g.fill(); g.fillStyle = '#3a5a9a'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(94 + k * 5, 56 - k * 2, 1.6, 0, 7); g.fill(); } g.fillStyle = '#2a1c12'; g.fillRect(64, 0, 10, 64); });
  wingShape(128, () => { g.fillStyle = '#4a3a26'; g.fillRect(128, 0, 64, 64); g.fillStyle = '#d8c48a'; for (const [x, y, r] of [[150, 16, 4], [160, 22, 3.5], [170, 14, 3], [176, 9, 2.5], [150, 40, 3.5], [162, 46, 3], [158, 54, 2.5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.fillStyle = '#1a140e'; g.beginPath(); g.arc(178, 8, 1.6, 0, 7); g.fill(); });
  const btex = new THREE.CanvasTexture(cv); btex.colorSpace = THREE.SRGBColorSpace; btex.magFilter = THREE.NearestFilter;
  const flowers = [];
  for (const [x0, z0, x1, z1] of P.PARTERRE?.beds ?? []) for (let k = 0; k < 30; k++) flowers.push([x0 + 0.3 + rnd() * (x1 - x0 - 0.6), (P.PARTERRE.y ?? 9) + 0.2, z0 + 0.3 + rnd() * (z1 - z0 - 0.6), 'park']);
  for (const m of P.MARKET ?? []) if (m.kind === 'flowers') for (let k = 0; k < 4; k++) flowers.push([m.x - 1 + rnd() * 2, 1.15, m.z - (m.face ?? 1) * 0.3, 'mk' + m.x]);
  // set each landing point on the top of the plant there (one ray down at load), so they sit on the flower heads
  // (meshes near the flowers only, nested ones too: the parterre's plants sit in groups; the first hit from above is the head)
  const ray = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0), targets = [], bs = new THREE.Sphere();
  scene.updateMatrixWorld(true);
  scene.traverse(o => { if (!(o.isMesh || o.isInstancedMesh) || !o.visible || o.material?.transparent) return; const g = o.geometry; if (!g) return;
    if (o.isInstancedMesh) { o.computeBoundingSphere(); bs.copy(o.boundingSphere).applyMatrix4(o.matrixWorld); } else { if (!g.boundingSphere) g.computeBoundingSphere(); bs.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); }
    if (bs.radius > 400) return; if (flowers.some(f => Math.hypot(f[0] - bs.center.x, f[2] - bs.center.z) < bs.radius + 1)) targets.push(o); });
  for (const f of flowers) { ray.set(new THREE.Vector3(f[0], f[1] + 1.2, f[2]), dn); ray.far = 1.6; const h = ray.intersectObjects(targets, false).find(x => x.point.y > f[1] - 0.5); if (h) f[1] = h.point.y + 0.005; f.ok = f[3] !== 'park' || (h && h.point.y > (P.PARTERRE.y ?? 9) + 0.15); }
  for (let i = flowers.length - 1; i >= 0; i--) if (!flowers[i].ok) flowers.splice(i, 1);                 // bare soil between the clumps: no flower to land on
  const B = [], groupsOf = {};
  for (const f of flowers) (groupsOf[f[3]] ??= []).push(f);
  for (const key in groupsOf) { const list = groupsOf[key], n = key === 'park' ? 7 : 1; for (let i = 0; i < n; i++) { const f = list[Math.floor(rnd() * list.length)]; B.push({ list, stall: key !== 'park', sp: Math.floor(rnd() * 3), p: new THREE.Vector3(f[0], f[1], f[2]), to: f, st: 'rest', t: rnd() * 6, ph: rnd() * 100, open: rnd() < 0.6, hd: rnd() * 6.28, s: 0.85 + rnd() * 0.3 }); } }
  const bgeo = new THREE.PlaneGeometry(0.03, 0.03).translate(0.015, 0, 0).rotateX(Math.PI / 2);    // one wing flat, its hinge along the body (local z), the forewing forward
  const ua = new Float32Array(B.length * 2 * 2);
  const bmat = new THREE.MeshLambertMaterial({ map: btex, alphaTest: 0.5, side: THREE.DoubleSide });
  bmat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((aCell.x + uv.x) / 3.0, uv.y);');
  };
  bmat.customProgramCacheKey = () => 'butterfly1';
  const bim = new THREE.InstancedMesh(bgeo, bmat, B.length * 2); bim.frustumCulled = false; scene.add(bim);
  const cellAt = new Float32Array(B.length * 2 * 2); B.forEach((b, i) => { cellAt[i * 4] = b.sp; cellAt[i * 4 + 2] = b.sp; });
  bgeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cellAt, 2));
  const bodyGeo = new THREE.CylinderGeometry(0.0018, 0.0013, 0.016, 5).rotateX(Math.PI / 2), bodyM = new THREE.MeshLambertMaterial({ color: 0x1a140e });
  const bbody = new THREE.InstancedMesh(bodyGeo, bodyM, B.length); bbody.frustumCulled = false; scene.add(bbody);
  void ua;
  // ---------------------------------------------------------------- update
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(0, 0, 0);
  let t = 0, act = 0; const Y = { wasp: 1, butterfly: 1, stalls: true, up: 0, down: 0 };   // the year (seasonlooks.mjs): how many are about, whether the market stands, hours the warm part of the day starts earlier / ends later than in October
  function update(dt, pos, min, sunK, rain) {
    t += dt;
    const h = (min % 1440) / 60, warm = Math.max(0, Math.min(1, (h - 10.5 + Y.up) / 1.2, (16.8 + Y.down - h) / 1.2)) * Math.max(0, Math.min(1, (sunK - 0.35) / 0.4)) * (rain ? 0 : 1);
    act += (warm - act) * Math.min(1, dt * 0.2);
    const near = (x, z, r) => !pos || Math.hypot(pos.x - x, pos.z - z) < r;
    // wasps: a jittery orbit over their spot, landing for a moment, off again
    W.forEach((w, i) => {
      const s = w.s, on = act > 0.1 && near(s.x, s.z, 25) && ((i * 0.37) % 1) < act * Y.wasp && (Y.stalls || !s.stall);
      if (!on) { wim.setMatrixAt(i, m4.compose(v, q, zero)); wwi.setMatrixAt(i * 2, m4); wwi.setMatrixAt(i * 2 + 1, m4); return; }
      let x, y, z, fly = true;
      if (w.land > 0) { w.land -= dt; x = s.x + w.lx; z = s.z + w.lz; y = s.y + 0.005; fly = false; }
      else {
        w.ph += dt; const a = w.ph * (2.2 + (i % 3) * 0.4) + w.a;
        x = s.x + Math.cos(a) * s.r * (0.6 + 0.4 * Math.sin(w.ph * 1.7 + i)) + Math.sin(w.ph * 13 + i) * 0.02;
        z = s.z + Math.sin(a * 1.3) * s.r * (0.6 + 0.4 * Math.cos(w.ph * 1.3)) + Math.cos(w.ph * 11 + i) * 0.02;
        y = s.y + 0.12 + 0.2 * (0.5 + 0.5 * Math.sin(w.ph * 2.1 + i * 2)) + Math.sin(w.ph * 17) * 0.01;
        if (rnd() < dt * 0.25) { w.land = 1 + rnd() * 2.5; const a2 = rnd() * 6.28; w.lx = Math.cos(a2) * s.r * 0.9; w.lz = Math.sin(a2) * s.r * 0.9; }
        const nh = Math.atan2(x - w.p.x, z - w.p.z); if (Math.hypot(x - w.p.x, z - w.p.z) > 1e-4) w.hd = nh;
      }
      w.p.set(x, y, z); q.setFromEuler(e.set(0, w.hd, 0)); wim.setMatrixAt(i, m4.compose(w.p, q, one));
      for (const sd of [-1, 1]) {                                            // a blur of wings: a fast flicker in flight, folded flat on landing
        const ang = fly ? 0.3 + 0.5 * Math.sin(t * 190 + i) : 0.05; q.setFromEuler(e.set(0, w.hd + (sd > 0 ? 0 : Math.PI), sd * ang * (sd > 0 ? 1 : -1)));
        wwi.setMatrixAt(i * 2 + (sd > 0 ? 1 : 0), m4.compose(v.set(x, y + 0.002, z), q, one));
      }
    });
    wim.instanceMatrix.needsUpdate = true; wwi.instanceMatrix.needsUpdate = true;
    // butterflies: rest on a flower basking (wings open) or closed, then flutter to another flower, bobbing
    B.forEach((b, i) => {
      const on = act > 0.1 && near(b.p.x, b.p.z, 35) && ((i * 0.53) % 1) < act * Y.butterfly && (Y.stalls || !b.stall);
      if (!on) { for (const k of [0, 1]) bim.setMatrixAt(i * 2 + k, m4.compose(v, q, zero)); bbody.setMatrixAt(i, m4); return; }
      b.t -= dt; let flap;
      if (b.st === 'rest') {
        flap = b.open ? 0.08 + 0.06 * Math.max(0, Math.sin(t * 0.7 + b.ph)) : 1.5;                  // basking open, or folded up
        if (b.t < 0 || (pos && b.p.distanceTo(pos) < 1.2)) { b.st = 'fly'; b.to = b.list[Math.floor(rnd() * b.list.length)]; b.t = 0; }
      } else {
        const tx = b.to[0], ty = b.to[1], tz = b.to[2], dx = tx - b.p.x, dz = tz - b.p.z, d = Math.hypot(dx, dz);
        b.hd += ((Math.atan2(dx, dz) - b.hd + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 2.5) + Math.sin(t * 3 + b.ph) * dt * 2;
        const sp = 0.9; b.p.x += Math.sin(b.hd) * sp * dt; b.p.z += Math.cos(b.hd) * sp * dt;
        b.p.y += ((ty + 0.25 + 0.25 * Math.sin(t * 2.3 + b.ph) * Math.min(1, d)) - b.p.y) * Math.min(1, dt * 3) + Math.sin(t * 9 + b.ph) * dt * 0.4;
        flap = 0.9 * (0.5 + 0.5 * Math.sin(t * 22 + b.ph)) + 0.1;
        if (d < 0.08) { b.p.set(tx, ty, tz); b.st = 'rest'; b.t = 3 + rnd() * 10; b.open = rnd() < 0.65; }
      }
      q.setFromEuler(e.set(0, b.hd, 0)); bbody.setMatrixAt(i, m4.compose(b.p, q, v.set(b.s, b.s, b.s)));
      for (const sd of [-1, 1]) {                                            // right wing, and the left mirrored; both flap about the body
        q.setFromEuler(e.set(0, b.hd, sd * flap, 'YXZ')); bim.setMatrixAt(i * 2 + (sd > 0 ? 1 : 0), m4.compose(b.p, q, v.set(b.s * sd, b.s, b.s)));
      }
    });
    bim.instanceMatrix.needsUpdate = true; bbody.instanceMatrix.needsUpdate = true;
  }
  return { update, Y, wasps: W, butterflies: B, get act() { return act; } };
}
function mergeAll(THREE, list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const p = new Float32Array(n * 3), nr = new Float32Array(n * 3), c = new Float32Array(n * 3); let o = 0;
  for (const g of list) { const k = g.attributes.position.count; p.set(g.attributes.position.array, o * 3); nr.set(g.attributes.normal.array, o * 3); c.set(g.attributes.color.array, o * 3); o += k; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}
