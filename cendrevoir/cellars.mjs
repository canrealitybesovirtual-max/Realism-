// Cendrevoir: the cellars under the houses in the game (design cellars-plan.mjs, geometry cellar-build.mjs; their
// colliders are part of the town's from the start). A cellar is built in small time slices as you come near its house, is
// one draw (the upper floors' material: baked daylight and lamplight mixed by the hour), and is drawn only where it can be
// seen: from inside the house, or through a shop's window and the open door at its back. Where the house has a soupirail
// a dusty shaft of daylight falls from it.
import { UAcc, packing } from './upfloor.mjs';
import { buildCellar } from './cellar-build.mjs';
import { TILE } from './build.mjs';
import { fitSeats, solids as solids_ } from './seats.mjs';
import { toK, wOf, Y0, STEPS } from './cellars-plan.mjs';

Object.assign(TILE, { u_rubble: 1.6, u_earth: 1.8, u_oldbrick: 1.25 });
const LOW = 0.2, NEAR = 15, DROP = 60;
export function makeCellars(THREE, scene, P, T, UP, { small = false, rig = null, back = null, rooms = null } = {}) {
  const list = [...T.caves.values()].map(K => ({ K, gen: null, m: null, beam: null, d: 999, vis: false, c: wOf(K, 0, K.depth / 2),
    info: { id: K.id, chunk: 'cellar:' + K.id, name: `${K.name}, ${K.title}`, floor: Y0, step: 'stone', rect: [0, 0, 0, 0], cellar: true },
    top: { id: K.id + '-stair', chunk: 'cellar:' + K.id, name: `${K.name}, the cellar stair`, floor: K.yG, step: 'stone', rect: [0, 0, 0, 0], cellar: true } }));
  for (const q of list) if (q.K.shop) q.shop = T.interiors.find(I => I.id === q.K.key);
  const AIR = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  function* make(q) { const A = new UAcc(), it = buildCellar(q.K, A, T.vents); let r = it.next(); while (!r.done) { yield; r = it.next(); } q.seats = r.value.seats.length ? fitSeats(r.value.seats, solids_(r.value.cols), q.K.id) : null; return [A, yield* packing(A, q.K.n, 99, [])]; }
  function build(q, ms) { const t = performance.now(); q.gen ??= make(q); for (;;) { const r = q.gen.next(); if (r.done) { finish(q, r.value); return true; } if (performance.now() - t > ms) return false; } }
  function finish(q, [A, { P: p, U, C, L }]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aT', new THREE.Float16BufferAttribute(U, 2)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aL', new THREE.BufferAttribute(L, 4, true)); g.computeBoundingSphere();
    for (const [k, a] of Object.entries(g.attributes)) if (k !== 'position') a.onUpload(function () { this.array = null; });
    const K = q.K, m = new THREE.Mesh(g, UP.matOf({ F: { o: K.o, r: K.r, n: K.n } }, [{ idx: 0, wins: [] }])); m.matrixAutoUpdate = false; m.visible = false; scene.add(m); m.material.uniforms.uLamp.value[0] = 0.92; q.m = m; q.gen = null; q.tris = A.tris;
    if (K.vents.length) { q.beam = beams(K); scene.add(q.beam); } }
  // the shaft: thin sheets of lit dust from the opening down to the floor, brightest at the top
  function beams(K) { const pos = [], col = [], tri = (a, b, c, ka, kb, kc) => { for (const [p, k] of [[a, ka], [b, kb], [c, kc]]) { const w = wOf(K, p[0], p[2]); pos.push(w[0], p[1], w[1]); col.push(k, k * 0.98, k * 0.92); } }, quad = (a, b, c, d, ka, kc) => { tri(a, b, c, ka, ka, kc); tri(a, c, d, ka, kc, kc); };
    for (const v of K.vents) { const dF = K.dF, n = 6, run = 1.15, F = (x, y, s) => [x + (x - v.x) * s * 0.35, y - s * (y - Y0 - 0.02), dF + s * (y - Y0) / run];
      for (let i = 0; i < n; i++) { const x = v.u0 + (v.u1 - v.u0) * (i + 0.5) / n, k = 0.055 * Math.sin(Math.PI * (i + 0.5) / n); for (let j = 0; j < 5; j++) { const s0 = j / 5, s1 = (j + 1) / 5, f = s => k * (1 - s) ** 1.3; quad(F(x, v.y0, s0), F(x, v.y1, s0), F(x, v.y1, s1), F(x, v.y0, s1), f(s0), f(s1)); } }
      for (let i = 0; i < 4; i++) { const y = v.y0 + (v.y1 - v.y0) * (i + 0.5) / 4; for (let j = 0; j < 5; j++) { const s0 = j / 5, s1 = (j + 1) / 5, f = s => 0.045 * (1 - s) ** 1.3; for (const [a, b, ka, kb] of [[v.u0, v.x, 0, 1], [v.x, v.u1, 1, 0]]) { const A = F(a, y, s0), B = F(b, y, s0), C = F(b, y, s1), D = F(a, y, s1); tri(A, B, C, f(s0) * ka, f(s0) * kb, f(s1) * kb); tri(A, C, D, f(s0) * ka, f(s1) * kb, f(s1) * ka); } } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const m = new THREE.Mesh(g, AIR); m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = 4; return m; }
  function drop(q) { if (q.m) { scene.remove(q.m); q.m.geometry.dispose(); q.m.material.dispose(); } if (q.beam) { scene.remove(q.beam); q.beam.geometry.dispose(); } q.m = q.beam = q.gen = q.seats = null; q.vis = false; }
  // which cellar a place is in: under the ground floor's level inside its box; at a shop also the stair head behind the partition
  function at(x, y, z) { if (y > 3.2) return null; for (const q of list) { const g = q.K.dig; if (x < g[0] || x > g[2] || z < g[1] || z > g[3]) continue; if (y < -0.08) return q.info; if (q.K.shop) { const [u, d] = toK(q.K, x, z); if (d > q.K.L0 - 0.04 && u > q.K.xc - 0.1 && u < q.K.xe) return q.top; } } return null; }
  const inside = (x, z, y) => at(x, y, z);
  // the shop above is drawn while you look back up at it through the door at the stair head
  function keep(I, x, y, z) { const q = list.find(q => q.shop === I); if (!q || y < -1.7) return false; const g = q.K.dig; return x > g[0] && x < g[2] && z > g[1] && z < g[3]; }
  // down in the vault nothing of the town can be seen (2), and from the lower half of the stair only the house itself, up
  // through the door (1): the rest is taken off every layer (never touching `visible`, which its owners switch) until you
  // are higher up again
  let deep = 0; const hid = [];
  function under(on, K) { if (on === deep) return; if (deep) { for (let i = 0; i < hid.length; i += 2) hid[i].layers.mask = hid[i + 1]; hid.length = 0; } deep = on;
    if (!on) return back?.(); const mine = new Set(list.flatMap(q => [q.m, q.beam])); if (on === 1) { for (const m of UP.solids()) mine.add(m); for (const m of rooms?.(K.H ? K.H.J : T.interiors.find(I => I.id === K.key)) ?? []) mine.add(m); }
    for (const r of scene.children) { if (r === rig || mine.has(r) || r.userData.goods) continue; r.traverse(o => { if (!o.isLight && !o.isCamera && !o.userData.goods && (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.layers.mask) { hid.push(o, o.layers.mask); o.layers.mask = 0; } }); } }
  function update(dt, cam, pos, o) { let want = null, wd = 1e9, dp = 0, dK = null;
    for (const q of list) { const K = q.K; q.d = Math.hypot(pos.x - q.c[0], pos.z - q.c[1]); if (q.d > DROP) { if (q.m || q.gen) drop(q); continue; }
      const [px, pd] = toK(K, pos.x, pos.z), mine = pos.y < 0.4 && px > K.box.x0 && px < K.box.x1 && pd > 0.2 && pd < K.box.d1; K.open = mine && pd > K.dK - 0.35;      // on the stair: the hall above is in sight (upstairs.mjs)
      const [cx, cd] = toK(K, cam.x, cam.z), inn = Math.abs(cx) < K.hw + 0.1 && cd > -0.1 && cd < K.depth + 0.1 && cam.y < (K.shop ? 4 : 3.9), through = K.shop && cd < 0 && cd > -14 && Math.abs(cx) < K.hw + 5 && cam.y < 4;
      if (mine && !K.open && cam.y < -0.25 && cd < K.dK - 0.3 && cd > 0.2) dp = 2; else if (mine && cam.y < LOW + (deep ? 0.1 : 0) && (cx > K.x0 + 0.5 || cd < K.L0)) { dp = 1; dK = K; }      // (a little slack: a bobbing head must not switch it to and fro)
      const vis = inn || through; if (vis && !q.m) { if (inn && (cam.y < 0.9 || cd > K.dK - 1.5)) build(q, 60); } if (!q.m) { if ((q.d < NEAR || vis) && q.d < wd) { wd = q.d; want = q; } continue; }
      if (vis !== q.vis) { q.vis = vis; q.m.visible = vis; } if (q.beam) q.beam.visible = vis && cam.y < 1 && o.night < 0.8; if (vis) q.m.material.uniforms.uExp.value = 1; }
    under(dp, dK); AIR.color.setScalar((1 - o.night) * (1 - 0.6 * (o.rain ?? 0))); if (want) build(want, small ? 2 : 3); }
  const solids = () => list.filter(q => q.vis && q.m).map(q => q.m);
  const roomOn = I => !!list.find(q => q.info.chunk === I.chunk)?.vis;
  const roomAt = (x, y, z) => at(x, y, z);
  return { update, inside, keep, at, roomAt, solids, roomOn, list, AIR, get deep() { return deep > 1; }, get level() { return deep; }, under, get seats() { for (const q of list) if (q.K.open !== undefined && q.seats && q.d < 12 && q.vis) return q.seats; return null; } };
}
