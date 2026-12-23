// Cendrevoir: white storks, the bird of Alsace. Three nests of piled sticks on chimneys that do not smoke (the tallest
// ones, 45 m apart), a stork standing on each rim and on one a second sitting in it. Real sizes: a stork stands about
// 1 m, beak 19 cm, legs red; a nest is about 1.5 m across. Now and then one throws its head back over its shoulders
// beak to the sky (the clatter display), otherwise they turn their heads and preen. The nest chimneys are taken out
// of T.chimneys, so the pigeons do not land in them.
import { bakeParts } from './melt.mjs';
export function makeStorks(THREE, scene, T) {
  const hs = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const all = T.chimneys ?? [], cand = all.map((c, i) => ({ c, i })).filter(o => o.i % 3).sort((a, b) => b.c[1] - a.c[1]), nests = [];
  for (const o of cand) { if (nests.length >= 3) break; if (nests.every(n => Math.hypot(n.c[0] - o.c[0], n.c[2] - o.c[2]) > 45)) nests.push(o); }
  if (T.chimneys) T.chimneys = all.filter((c, i) => !nests.some(n => n.i === i));
  // sticks: a canvas of crossing twigs, nearest-filtered like the rest of the town
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  g.fillStyle = '#4a3a2a'; g.fillRect(0, 0, 64, 64);
  for (let k = 0; k < 160; k++) { const x = hs(k, 1) * 64, y = hs(k, 2) * 64, a = (hs(k, 3) - 0.5) * 1.2, l = 6 + hs(k, 4) * 14;
    g.strokeStyle = ['#6e5a42', '#8a7356', '#3a2e22', '#9c8a6a', '#5a4a36'][k % 5]; g.lineWidth = 1 + (k % 3 === 0); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  const twig = new THREE.CanvasTexture(cv); twig.magFilter = THREE.NearestFilter; twig.colorSpace = THREE.SRGBColorSpace; twig.wrapS = twig.wrapT = THREE.RepeatWrapping;
  const nestMat = new THREE.MeshLambertMaterial({ map: twig, side: THREE.DoubleSide }), white = new THREE.MeshLambertMaterial({ color: 0xeeeae2 }),
    black = new THREE.MeshLambertMaterial({ color: 0x18181a }), red = new THREE.MeshLambertMaterial({ color: 0xd2452a });
  const nestGeo = (() => { const gs = [new THREE.CylinderGeometry(0.78, 0.55, 0.4, 14, 1, true).translate(0, 0.2, 0), new THREE.CircleGeometry(0.66, 14).rotateX(-Math.PI / 2).translate(0, 0.32, 0),
    new THREE.CylinderGeometry(0.55, 0.55, 0.02, 14).translate(0, 0.0, 0)];
    for (let k = 0; k < 46; k++) { const a = hs(k, 7) * 6.283, len = 0.35 + hs(k, 8) * 0.45, b = new THREE.BoxGeometry(0.025, 0.025, len);
      b.rotateX((hs(k, 9) - 0.5) * 0.6); b.rotateY(a + (hs(k, 10) - 0.5) * 1.2); b.translate(Math.sin(a) * 0.68, 0.08 + hs(k, 11) * 0.3, Math.cos(a) * 0.68); gs.push(b); }
    return gs.map(x => x.index ? x.toNonIndexed() : x); })();
  const merge = list => { const ps = [], ns = [], us = []; for (const x of list) { ps.push(...x.attributes.position.array); ns.push(...x.attributes.normal.array); us.push(...x.attributes.uv.array); }
    const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(us, 2)); return m; };
  const NG = merge(nestGeo);
  const ell = (sx, sy, sz, x, y, z, m) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 7), m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); return o; };
  const birds = [];
  const stork = (sit) => {                                   // local +z = where it faces
    const S = new THREE.Group(), lift = sit ? -0.32 : 0;
    S.add(ell(0.15, 0.14, 0.3, 0, 0.6 + lift, 0, white));                                          // body
    for (const sx of [-1, 1]) S.add(ell(0.05, 0.09, 0.27, sx * 0.115, 0.6 + lift, -0.1, black));  // black flight feathers along the folded wings
    S.add(ell(0.07, 0.05, 0.14, 0, 0.6 + lift, -0.3, white));                                      // tail
    if (!sit) for (const sx of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.5, 5), red); l.position.set(sx * 0.05, 0.25, 0.02); S.add(l); }
    const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.3, 6), white); nk.position.set(0, 0.78 + lift, 0.22); nk.rotation.x = 0.35; S.add(nk);
    const H = new THREE.Group(); H.position.set(0, 0.92 + lift, 0.27); S.add(H);                  // the head turns and throws back
    H.add(ell(0.05, 0.05, 0.065, 0, 0, 0.01, white));
    const bk = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.19, 6).rotateX(Math.PI / 2), red); bk.position.set(0, -0.01, 0.15); H.add(bk);
    S.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return { S, H, sit };
  };
  for (const [ni, n] of nests.entries()) {
    const N = new THREE.Mesh(NG, nestMat); N.position.set(n.c[0], n.c[1] - 0.35, n.c[2]);  /* the pots sink into the sticks */ N.rotation.y = hs(ni, 1) * 6.28; N.castShadow = N.receiveShadow = true; scene.add(N);
    const pair = ni === 0 ? [false, true] : [false];
    for (const [k, sit] of pair.entries()) {
      const b = stork(sit), a = hs(ni, k + 3) * 6.283, r = sit ? 0.12 : 0.46;
      b.S.position.set(n.c[0] + Math.sin(a) * r, n.c[1] - 0.35 + (sit ? 0.32 : 0.3), n.c[2] + Math.cos(a) * r); b.S.rotation.y = a + (sit ? 2.2 : Math.PI / 2 + (hs(ni, 6) - 0.5));
      scene.add(b.S); birds.push({ ...b, t: hs(ni, k) * 20, mode: 0, mt: 6 + hs(k, ni) * 10, yaw: 0, want: 0 });
    }
  }
  bakeParts(THREE, birds.map(b => b.S), { movers: birds.map(b => b.H) });
  const update = dt => {
    for (const b of birds) {
      b.t += dt; b.mt -= dt;
      if (b.mt <= 0) { const r = Math.random(); b.mode = !b.sit && r < 0.25 ? 1 : r < 0.45 ? 2 : 0; b.mt = b.m0 = b.mode === 1 ? 3.2 : 4 + Math.random() * 9; b.want = (Math.random() - 0.5) * 2.2; }
      b.yaw += (b.want - b.yaw) * Math.min(1, dt * 2.5);
      let px = 0, ry = b.yaw, rz = 0;
      if (b.mode === 1) { const u = Math.min(1, (3.2 - b.mt) / 0.4, b.mt / 0.4); px = -2.3 * u + Math.sin(b.t * 28) * 0.08 * u; ry *= 1 - u; }   // the clatter: head over the back, beak up, rattling
      else if (b.mode === 2) { const u = Math.min(1, (b.m0 - b.mt) / 0.5, b.mt / 0.5); px = 0.9 * u; ry = 2.2 * Math.sign(b.want || 1) * u; rz = Math.sin(b.t * 6) * 0.15 * u; }   // preening under a wing
      b.H.rotation.set(px, ry, rz, 'YXZ');
    }
  };
  // how many are home (season.mjs storksHere: they leave for Africa at the end of August, in 2026 in the first week of October)
  const season = n => birds.forEach((b, i) => { b.S.visible = n >= 3 || i < n; });
  return { update, season, nests: nests.map(n => n.c.map(v => +v.toFixed(1))), birds: birds.length };
}
