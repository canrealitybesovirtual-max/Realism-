// Cendrevoir: the cellars under the houses, checked. node cellarcheck.mjs [part of an id] -> one line a cellar; exit 1 on a fault.
// Design (clear of the canal, the quay cellars, other plots, wells), what stands in them (inside, not in each other or in
// the way), the geometry (no NaN, budget), and the walk: from the door at the top down the stair, through, and back up.
import * as THREE from '../cqc/vendor/three/build/three.module.js';
import RAPIER from '../cqc/vendor/rapier/rapier.es.js';
import * as P from './plan.mjs';
import { makeWalker } from './walk.mjs';
import { buildUpper, UAcc } from './upfloor.mjs';
import { fitSeats, solids } from './seats.mjs';
import { buildCellar } from './cellar-build.mjs';
import { walkOf, wOf, Y0, YC, STEPS, roofY } from './cellars-plan.mjs';

let bad = 0; const fail = (...a) => { bad++; console.log('FAIL', ...a); };
const W = await makeWalker(), T = W.T, C = [...T.caves.values()], only = (process.argv[2] || '').toLowerCase();
if (C.length < 16) fail('only', C.length, 'cellars'); if (new Set(C.map(K => K.use)).size < 14) fail('too many alike');
const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], q90 = c => Math.abs(Math.sin(c.yaw || 0)) > 0.7;
let tris = 0;
for (const K of C) { if (only && !K.id.includes(only)) continue;
  const g = K.dig, own = T.plots.find(p => p.id === K.plot);
  if (g[1] < P.CANAL.wharf + 1 && g[3] > -P.CANAL.wharf - 1) fail(K.id, 'runs into the quay wall');
  for (const I of P.INTERIORS.filter(I => I.type === 'cellar')) { const q = P.cellarOf(I); if (hit(g, [q.cx - q.pw, q.cz - q.pd, q.cx + q.pw, q.cz + q.pd])) fail(K.id, 'runs into', I.id); }
  for (const p of T.plots) if (p !== own) for (const [x, z] of [[g[0], g[1]], [g[2], g[1]], [g[0], g[3]], [g[2], g[3]], [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2]]) if (P.inObb(p, x, z, -0.06)) fail(K.id, 'under another plot', p.id);
  for (const f of P.FEATURES) if (f.p && f.p[0] > g[0] - 1 && f.p[0] < g[2] + 1 && f.p[1] > g[1] - 1 && f.p[1] < g[3] + 1) fail(K.id, 'under the', f.kind);
  if (YC - Y0 < 2 || YC - Y0 > 2.45) fail('headroom'); if (K.rise > 0.215 || K.t < 0.195) fail(K.id, 'stair too steep', K.rise, K.t);
  // what stands in it
  const R = K.items.filter(q => q.k !== 'dryline').map(q => { const al = q.face === '+s' || q.face === '-s', x = K.sx * q.s, w = (al ? q.dp : q.w) / 2, d = (al ? q.w : q.dp) / 2; return { k: q.k, b: [x - w, q.d - d, x + w, q.d + d], h: q.h }; });
  R.forEach((a, i) => { if (a.b[0] < K.v0 - 0.02 || a.b[2] > K.v1 + 0.02 || a.b[1] < K.dF - 0.02 || a.b[3] > K.dK + 0.02) fail(K.id, a.k, 'outside the room', a.b.map(v => v.toFixed(2)).join()); for (let j = i + 1; j < R.length; j++) if (hit(a.b, R[j].b)) fail(K.id, a.k, 'stands in', R[j].k); if (hit(a.b, [K.xf - 0.1, K.dK - 1.0, K.xe, K.dK])) fail(K.id, a.k, 'in front of the stair'); });
  if (R.length < 3) fail(K.id, 'too empty');
  // the geometry
  const A = new UAcc(), it = buildCellar(K, A, T.vents); let r = it.next(); while (!r.done) r = it.next(); const B = A.S.H; tris += A.tris; if (B.p.some(v => !Number.isFinite(v)) || B.l.some(v => !Number.isFinite(v))) fail(K.id, 'NaN'); if (A.tris > 24000) fail(K.id, 'too heavy', A.tris); if (B.l.length / 4 !== B.p.length / 3) fail(K.id, 'light count');
  for (const q of K.items) if (q.k === 'stool' || q.k === 'casktable') if (!fitSeats(r.value.seats, solids(r.value.cols), K.id).length) fail(K.id, 'nowhere to sit on the', q.k);
  // the walk
  const own2 = W.ups.filter(([p]) => p === K.plot), add = []; let ok = true;
  if (K.H) { for (const [, c] of own2) c.setEnabled(false); const u = buildUpper(K.H, false); let q = u.next(); while (!q.done) q = u.next(); for (const c of q.value.cols) { const d = c.t === 'hull' ? RAPIER.ColliderDesc.convexHull(new Float32Array(c.v)) : RAPIER.ColliderDesc.cuboid(...c.h.map(v => Math.max(v, 0.005))).setTranslation(...c.c); if (!d) continue; if (c.t !== 'hull') { const e = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yaw || 0); d.setRotation(e); } const k = W.world.createCollider(d, W.ground); k.userData = c.tag; add.push(k); } }
  const w = walkOf(K), [sx, sz] = wOf(K, ...w.start); W.at(sx, sz, 0.34); const y0 = W.pos.y, go = pts => { for (const p of pts) { const [x, z] = wOf(K, ...p); if (!W.go(x, z, 14)) { fail(K.id, 'stuck on the way to', p.map(v => v.toFixed(2)).join(), 'at', W.pos.toArray().map(v => v.toFixed(2)).join(), W.blockers().join()); return false; } } return true; };
  if (Math.abs(y0 - 0.32) > 0.06) fail(K.id, 'not standing at the top', y0); ok = go(w.down); const yd = W.pos.y; if (ok && Math.abs(yd - Y0) > 0.06) fail(K.id, 'not on the cellar floor', yd);
  if (ok) { ok = go([...w.down.slice(0, -1).reverse(), w.start]); if (ok && Math.abs(W.pos.y - 0.32) > 0.06) fail(K.id, 'not back upstairs', W.pos.y); }
  for (const k of add) W.world.removeCollider(k, false); for (const [, c] of own2) c.setEnabled(true);
  console.log(`${ok ? 'ok  ' : 'BAD '} ${K.id.padEnd(28)} ${K.use.padEnd(11)} ${K.roof.padEnd(7)} ${String(A.tris).padStart(6)} tris  ${K.vents.length} vents  ${K.items.length} things`);
}
console.log(`${C.length} cellars, ${tris} triangles`, bad ? `CELLARS FAIL (${bad})` : 'CELLARS OK'); process.exitCode = bad ? 1 : 0;
