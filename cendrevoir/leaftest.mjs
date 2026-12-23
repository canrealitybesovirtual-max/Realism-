// Cendrevoir: the leaves' physics, checked in Node (from test.mjs): falling speeds and manners, coming to rest, gusts, the lee of the corners
import { makeRolls } from './rolls.mjs';
import { makePlates, character, stepPlate, gust, eddies } from './leafphys.mjs';
export function testLeaves(fail, P) {
  const N = 300, A = makePlates(N), R = (i, k) => { const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return h - Math.floor(h); }, K = { spin: [], spiral: [], tumble: [], flutter: [] };
  for (let i = 0; i < N; i++) {
    const r0 = R(i, 1); character(A, i, 0.06 + R(i, 5) * 0.05, r0, R(i, 2), R(i, 3), R(i, 4)); A.q.set([0.1, 0, 0.05, 0.9937], i * 4); A.p.set([0, 8, 0], i * 3); let t = 0, flips = 0, up = 1, yaw = 0, side = 0;
    while (A.p[i * 3 + 1] > 0 && t < 20) { stepPlate(A, i, 1 / 90, 0, 0, 0, 0, null); t += 1 / 90; const q = i * 4, ny = 1 - 2 * (A.q[q] ** 2 + A.q[q + 2] ** 2); if (ny * up < 0) { flips++; up = ny; } yaw += Math.abs(A.w[i * 3 + 1]) / 90; side += Math.hypot(A.v[i * 3], A.v[i * 3 + 2]) / 90; }
    K[r0 < 0.2 ? 'spin' : r0 < 0.42 ? 'spiral' : r0 < 0.6 ? 'tumble' : 'flutter'].push([8 / t, flips / t, yaw / t / 6.283, side / t]);
    // blown along the ground by 3 m/s for a second and a half, then left alone: it went downwind and lies still and flat
    A.p.set([0, 0.02, 0], i * 3); A.v.set([1.2, 0.7, 0], i * 3); A.w.set([0, 0, -8], i * 3); for (let k = 0; k < 270; k++) stepPlate(A, i, 1 / 90, k < 135 ? 3 : 0.3, 0, 0, 0, 0);
    const v = Math.hypot(...A.v.subarray(i * 3, i * 3 + 3)), y = A.p[i * 3 + 1], q = i * 4, ny = Math.abs(1 - 2 * (A.q[q] ** 2 + A.q[q + 2] ** 2)); if (!(A.p[i * 3] > 0.2) || v > 0.4 || y > 0.05 || y < -0.02 || ny < 0.8) fail('a leaf does not come to rest', i, A.p[i * 3], v, y, ny);
  }
  const m = {}; for (const k in K) m[k] = [0, 1, 2, 3].map(c => K[k].reduce((s, v) => s + v[c], 0) / K[k].length);
  for (const k in K) for (const v of K[k]) if (!(v[0] > 0.6 && v[0] < 1.7)) fail('a leaf falls at', v[0], 'm/s', k);
  if (m.spin[2] < 0.7 || m.tumble[1] < 1.5 || m.flutter[1] > 0.5 || m.flutter[3] < 0.35 || m.spiral[3] < 0.35) fail('leaves do not keep their manners', JSON.stringify(m));
  let hi = 0, s = 0; for (let t = 0; t < 600; t += 0.25) { const g = gust(12, 40, t, 0.93, -0.36); if (!(g > 0.05 && g < 2.6)) fail('gust', g); hi += g > 1.2; s += g; } if (hi < 60 || hi > 1000) fail('gusts', hi);
  const plots = P.plots(), inn = (x, z) => plots.some(q => !q.under && P.inObb(q, x, z, 0)), E = eddies(plots, 0.93, -0.36, (x, z) => !inn(x, z) && Math.abs(z) > P.CANAL.wharf + 0.6 && P.insideWalls(x, z)); if (E.length < 25 || E.some(e => inn(e.x, e.z))) fail('eddies', E.length);
  console.log(`leaves: fall ${Object.keys(m).map(k => `${k} ${m[k][0].toFixed(2)}`).join(', ')} m/s, ${E.length} corners with an eddy, gusts ${(hi / 24).toFixed(0)} % of the time`);
}
// conkers underfoot: one walked into rolls on ahead, stops against a kerb and lies still on the ground; one a step aside stays put
export function testRolls(fail, THREE) {
  const im = new THREE.InstancedMesh(new THREE.BufferGeometry(), null, 9), m = new THREE.Matrix4(); for (let i = 0; i < 9; i++) im.setMatrixAt(i, m.makeTranslation(i * 0.5, 0, i === 8 ? 1 : 0.05 * (i % 3)));
  const R = makeRolls(THREE, { FALL: { meshOf: { conker: im } }, ground: x => x > 6 ? 0.12 : 0, wall: () => 0 }), p = { x: -1, y: 0, z: 0 }; let far = 0;
  for (let t = 0; t < 14; t += 1 / 60) { if (p.x < 5) p.x += 2.8 / 60; R.update(1 / 60, p); for (const b of R.live) if (b.m && (!Number.isFinite(b.x + b.y + b.z) || b.y < 0 || b.y > 0.4 || (b.x < 6 && b.y > 0.35))) return fail('a conker leaves the ground', b.x, b.y, b.z); }
  const a = im.instanceMatrix.array; for (let i = 0; i < 8; i++) far = Math.max(far, Math.hypot(a[i * 16 + 12] - i * 0.5, a[i * 16 + 14])); if (R.st.live || R.st.kicks < 5 || far < 0.4 || a[8 * 16 + 12] !== 4) fail('conkers underfoot', R.st.live, R.st.kicks, far); console.log(`conkers: ${R.st.kicks} kicked, the farthest ${far.toFixed(1)} m`);
}
