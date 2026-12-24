// Cendrevoir: white storks, the bird of Alsace. Three nests of piled sticks on chimneys that do not smoke (the tallest
// ones, 45 m apart), a stork standing on each rim and on one a second sitting in it. Real sizes: a stork stands about
// 1 m, beak 19 cm, legs red; a nest is about 1.5 m across. Now and then one throws its head back over its shoulders
// beak to the sky (the clatter display), otherwise they turn their heads and preen. The nest chimneys are taken out
// of T.chimneys, so the pigeons do not land in them.
import { fauna } from './fauna.mjs';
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
  const nestMat = new THREE.MeshLambertMaterial({ map: twig, side: THREE.DoubleSide });
  const nestGeo = (() => { const gs = [new THREE.CylinderGeometry(0.78, 0.55, 0.4, 14, 1, true).translate(0, 0.2, 0), new THREE.CircleGeometry(0.66, 14).rotateX(-Math.PI / 2).translate(0, 0.32, 0),
    new THREE.CylinderGeometry(0.55, 0.55, 0.02, 14).translate(0, 0.0, 0)];
    for (let k = 0; k < 46; k++) { const a = hs(k, 7) * 6.283, len = 0.35 + hs(k, 8) * 0.45, b = new THREE.BoxGeometry(0.025, 0.025, len);
      b.rotateX((hs(k, 9) - 0.5) * 0.6); b.rotateY(a + (hs(k, 10) - 0.5) * 1.2); b.translate(Math.sin(a) * 0.68, 0.08 + hs(k, 11) * 0.3, Math.cos(a) * 0.68); gs.push(b); }
    return gs.map(x => x.index ? x.toNonIndexed() : x); })();
  const merge = list => { const ps = [], ns = [], us = []; for (const x of list) { ps.push(...x.attributes.position.array); ns.push(...x.attributes.normal.array); us.push(...x.attributes.uv.array); }
    const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(us, 2)); return m; };
  const NG = merge(nestGeo);
  const birds = [], B = fauna(THREE, scene).add('stork', 4, { range: 320 });
  for (const [ni, n] of nests.entries()) {
    const N = new THREE.Mesh(NG, nestMat); N.position.set(n.c[0], n.c[1] - 0.35, n.c[2]);  /* the pots sink into the sticks */ N.rotation.y = hs(ni, 1) * 6.28; N.castShadow = N.receiveShadow = true; scene.add(N);
    const pair = ni === 0 ? [false, true] : [false];
    for (const [k, sit] of pair.entries()) {
      const a = hs(ni, k + 3) * 6.283, r = sit ? 0.1 : 0.46, i = birds.length, y = n.c[1] - 0.35 + 0.315, w = 0.8 - 0.02 * i; B.color(i, [w, w * 0.975, w * 0.91], [1, 1, 1], 1 + i, 0);
      birds.push({ i, sit, t: hs(ni, k) * 20, mode: 0, mt: 6 + hs(k, ni) * 10, m0: 9, want: 0, one: sit ? 0 : 1 + i % 2, home: true, u: 0, pr: 0, q: { x: n.c[0] + Math.sin(a) * r, y, z: n.c[2] + Math.cos(a) * r, yaw: a + (sit ? 2.2 : Math.PI / 2 + (hs(ni, 6) - 0.5)), pitch: 0, roll: 0, sc: 1 - 0.03 * (i % 3), nk: [0, 0, 0, 0, 0], hy: 0, hr: 0, hz: 0, open: 0, legs: sit ? 1 : 0, dy: sit ? -0.5 : 0, crouch: 0, air: false, fx: null, shk: 0 } });
    }
  }
  const ease = (a, b, k) => a + (b - a) * Math.min(1, k);
  const update = (dt, pos) => {
    for (const b of birds) { if (!b.home) { B.hide(b.i); continue; } const q = b.q;
      b.t += dt; b.mt -= dt;
      if (b.mt <= 0) { const r = Math.random(); b.mode = !b.sit && r < 0.25 ? 1 : r < 0.45 ? 2 : 0; b.mt = b.m0 = b.mode === 1 ? 3.6 : 4 + Math.random() * 9; b.want = (Math.random() - 0.5) * 2.2; if (!b.sit && Math.random() < 0.3) b.one = b.one ? 0 : 1 + (b.i % 2); }
      b.u = ease(b.u, b.mode === 1 && b.mt > 0.5 ? 1 : 0, dt * 6); b.pr = ease(b.pr, b.mode === 2 ? 1 : 0, dt * 3); const u = b.u, p = b.pr, rat = Math.sin(b.t * 34) * 0.05 * u, s = b.sit ? 1 : 0;   // the clatter: the crown laid on the back, bill to the sky, rattling; or preening under a wing
      q.nk[0] = -0.5 * u - 0.35 * p - 0.3 * s; q.nk[1] = -0.75 * u - 0.35 * p - 0.25 * s; q.nk[2] = -0.75 * u + 0.35 * s; q.nk[3] = -0.65 * u + 0.6 * p + 0.45 * s; q.nk[4] = -0.7 * u + rat + p * (0.5 + 0.1 * Math.sin(b.t * 9)); q.hy = ease(q.hy, p > 0.3 ? 2.3 * Math.sign(b.want || 1) : b.want * (1 - u), dt * 2.5); q.one = u > 0.1 ? 0 : b.one; q.crouch = q.one ? 0.03 : 0;
      B.bird(b.i, q, dt);
    }
    B.end(pos?.x, pos?.z);
  };
  // how many are home (season.mjs storksHere: they leave for Africa at the end of August, in 2026 in the first week of October)
  const season = n => birds.forEach((b, i) => { b.home = n >= 3 || i < n; });
  return { update, season, nests: nests.map(n => n.c.map(v => +v.toFixed(1))), birds: birds.length };
}
