// Cendrevoir: the animals (fauna.mjs, fauna-shapes.mjs, life.mjs): whole, light enough, feet where they were put, and the pigeons get up to a ridge and home again
import { fauna } from './fauna.mjs';
import { SHAPES, POSES } from './fauna-shapes.mjs';
import { makeLife } from './life.mjs';
import { makeSwans } from './swans.mjs';
import { ratWay } from './rats.mjs';
export function testFauna(THREE, P, T, fail) {
  const scene = new THREE.Scene(), K = fauna(THREE, scene), V = { pigeon: 0.32, crow: 0.35, woodpecker: 0.12, heron: 0.3, stork: 0.3, cat: 0.5, spaniel: 0.8, beauceron: 0.9, squirrel: 1.4, rat: 0.7 }, bad = a => { for (const v of a) if (!Number.isFinite(v)) return true; return false; }; let tris = 0, worst = 0, who = '';
  for (const name of Object.keys(SHAPES)) {
    const S = K.all[name] ?? K.add(name, 1, {}), D = S.D, g = D.geo, t = (g.index ? g.index.count : g.attributes.position.count) / 3; tris = Math.max(tris, t); if (t > 2600) fail(`${name}: ${t} triangles`); if (bad(g.attributes.position.array)) fail(name + ': NaN in its shape');
    const bird = !POSES[name], swim = !V[name], q = { x: 0, y: 0, z: 0, yaw: 0.4, sc: 1, legs: swim ? 3 : 0, nk: [0, 0, 0, 0, 0], open: 0, pose: bird ? null : POSES[name].stand ?? POSES[name].run, gnd: () => 0 };
    const last = D.legs.map(() => null);
    for (let i = 0; i < 400; i++) { const v = i < 300 ? V[name] ?? 0.3 : 0; if (i < 300) q.yaw += 0.004; q.x += Math.sin(q.yaw) * v / 60; q.z += Math.cos(q.yaw) * v / 60; if (bird) S.bird(0, q, 1 / 60); else S.quad(0, q, 1 / 60);
      if (!swim && i > 30) for (let j = 0; j < D.legs.length; j++) { const F = S.A[0].F[j], L = D.legs[j], m = S.B[L.b + 2], p = L.P[3], w = [0, 1, 2].map(r => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]); if (F.st) { last[j] = null; continue; }
        w[0] += q.x; w[2] += q.z; if (last[j]) { const s = Math.hypot(w[0] - last[j][0], w[2] - last[j][2], w[1]) / (D.H ?? D.hip); if (s > worst) { worst = s; who = name; } } else last[j] = w; } }
    if (bad(S.B.flatMap(m => [...m]))) fail(name + ': NaN in its bones');
  }
  console.log(`animals: ${Object.keys(SHAPES).length} kinds, at most ${tris} triangles; a planted foot strays at most ${(worst * 100).toFixed(1)} % of a leg (${who})`);
  if (worst > 0.12) fail('feet slide: ' + who);
  { const free = (x, z) => (Math.abs(x) < 0.5 && z < 4) || z < -0.2 ? null : x > 3 ? 0.12 : 0, G = ratWay([-4, 0.3, 0], [4, 0.3, 0.12], free); let q; do q = G.next(); while (!q.done); const p = q.value; if (!p || p.some(([x, z]) => Math.abs(x) < 0.45 && z < 3.95) || Math.max(...p.map(a => a[1])) < 4) fail('a rat goes through a wall'); const R = ratWay([-4, 0.3, 0], [4, 0.3, 0], (x, z) => Math.abs(x) < 0.5 ? null : 0); do q = R.next(); while (!q.done); if (q.value) fail('a rat finds a way where there is none'); console.log('rats: round the wall in ' + p.length + ' steps, over the kerb'); }
  const doc = globalThis.document; if (!doc) globalThis.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };   // (the ducks' ripples paint a small canvas)
  const s2 = new THREE.Scene(), L = makeLife(THREE, s2, P, T, () => 0, {}, []), far = { x: 500, y: 0, z: 500 }, st = () => L.birds.reduce((o, b) => (o[b.st] = (o[b.st] ?? 0) + 1, o), {}), go = (s, r) => { for (let i = 0; i < s * 60; i++) L.update(1 / 60, far, false, r); };
  { const far = { x: 45, y: -3.2, z: 5.3 }, boat = { x: -20, z: -0.15, yaw: 0, len: 9.3, beam: 3.2 }, W = makeSwans(THREE, s2, P, [boat]), f = { x: 44, z: 1, eat: 0, gone: false }; for (const d of W.list) d.bread = f; let near = 9, jump = 0;       // swans: bread to the last crumb, then the cruiser through the family
    for (let i = 0; i < 60 * 120; i++) { if (f.eat >= 1) f.gone = true; if (i > 1200) boat.x += 1.4 / 60; const was = W.list.map(d => [d.x, d.z]); W.update(1 / 60, far, 0); W.list.forEach((d, k) => { jump = Math.max(jump, Math.hypot(d.x - was[k][0], d.z - was[k][1])); if (!Number.isFinite(d.x + d.z)) fail('swan NaN'); if (Math.abs(d.x - boat.x) < 4.6 && Math.abs(d.z - boat.z) < 1.5) near = 0; }); }
    if (!f.gone) fail('the swans leave the bread'); if (jump > 0.12) fail('a swan jumps ' + jump.toFixed(2) + ' m'); if (!near) fail('the cruiser runs over a swan'); console.log('swans: eat the bread, make way for the cruiser'); }
  if (!doc) delete globalThis.document; go(5, 0); go(26, 1); const up = st(); if (up.perch !== L.birds.length) fail('pigeons not on the roofs 26 s after the rain set in: ' + JSON.stringify(up));
  let near = 9; for (const a of L.birds) for (const b of L.birds) if (a !== b) near = Math.min(near, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)); if (near < 0.2) fail('pigeons sit in each other ' + near.toFixed(2));
  go(75, 0); const dn = st(); if ((dn.ground ?? 0) < L.birds.length * 0.9) fail('pigeons do not come home: ' + JSON.stringify(dn)); if (L.birds.some(b => b.st === 'ground' && Math.abs(b.q.y) > 0.03)) fail('a pigeon off the ground');
  console.log(`pigeons: all on the ridges in the rain, ${(near * 100).toFixed(0)} cm apart at least, back on the squares after`);
}
