// Cendrevoir: the proof of the upper floors. The game's own character controller walks every house that has them: in at
// the street door, to the foot of the stair, up every flight to every landing, into every room upstairs, and back down.
// The way through each floor is found on a grid tested against the house's real colliders, then walked.
// node upcheck.mjs            all houses      node upcheck.mjs 0/2   every second one      node upcheck.mjs quai-n1   by name
// node upcheck.mjs geo        builds every house's geometry too: finite numbers, triangle budget, the design's own rules
import RAPIER from '../cqc/vendor/rapier/rapier.es.js';
import * as THREE from '../cqc/vendor/three/build/three.module.js';
import * as P from './plan.mjs';
import { fitSeats, solids } from './seats.mjs';
import { DARKOK } from './uppers.mjs';
import { runUpper, addColliders, stairWay, packUpper, sillsOf } from './upfloor.mjs';

const arg = process.argv[2] || '';
// ---------------------------------------------------------------- the design's own rules and the geometry
if (arg.startsWith('geo')) {
  const { buildTown } = await import('./build.mjs'), T = buildTown(THREE), L = [...T.uppers.values()]; let bad = 0; const sets = {}; let tot = 0, mx = 0, rooms = 0; const fail = (...m) => { console.log('FAIL', ...m); bad++; };
  const [k, n] = (/(\d+)\/(\d+)$/.exec(arg) || [0, 0, 1]).slice(1).map(Number);
  const two = L.filter(H => H.floors.length > 1).length, attic = L.filter(H => H.attic).length;
  if (L.length < 45) fail('only', L.length, 'houses with a stair'); if (L.filter(H => H.floors.length > 1).length < 12) fail('only', two, 'houses with two upper floors or an attic');
  for (const [i, H] of L.entries()) {
    for (const q of H.stair.st) { if (q.r < 0.165 || q.r > 0.192) fail(H.id, 'riser', q.r); if (H.stair.w < 0.8) fail(H.id, 'stair width', H.stair.w); }
    for (const FL of H.floors) { if (!FL.rooms.length) fail(H.id, 'no rooms on floor', FL.f); for (const R of FL.rooms) { rooms++; if (R.s1 - R.s0 < 1.9 || R.d1 - R.d0 < 1.6) fail(R.id, 'room too small', R.s1 - R.s0, R.d1 - R.d0); if (R.fit.filter(f => f.k !== 'radiator' && f.k !== 'frame' && f.k !== 'rug').length < 2) fail(R.id, R.kind, 'nearly empty'); if (!R.attic && FL.h < 2.4) fail(R.id, 'low room', FL.h); } }
    // a house is a home, not a warehouse: one longcase clock at most, a few of the other single things; bathrooms that differ; no daylight, no living room; no two sets of furniture alike among the attics
    const all = [...H.I.fit, ...H.floors.flatMap(q => q.rooms.flatMap(R => R.fit)), ...(H.ends ?? []).filter(Boolean).map(k => ({ k }))], cnt = k => all.filter(q => q.k === k).length; if (cnt('clock') > 1) fail(H.id, 'longcase clocks', cnt('clock')); if (cnt('trunk') > 3) fail(H.id, 'trunks', cnt('trunk')); for (const k of ['telescope', 'gramophone', 'spinwheel', 'weddingchest', 'shipmodel', 'cradle']) if (cnt(k) > 1) fail(H.id, k, cnt(k));
    const bt = H.floors.flatMap(q => q.rooms.filter(R => R.kind === 'bath')); for (let a = 0; a < bt.length; a++) for (let b = a + 1; b < bt.length; b++) if (bt[a].tile === bt[b].tile && bt[a].floor === bt[b].floor) fail(H.id, 'the same bathroom twice');
    for (const FL of H.floors) for (const R of FL.rooms) { if (!R.wins.length && !DARKOK.has(R.kind)) fail(R.id, R.kind, 'without a window'); if (FL.attic || R.kind === 'bath') { const k = R.kind + ' ' + R.fit.filter(f => !['rug', 'frame', 'radiator', 'mat', 'plant'].includes(f.k)).map(f => f.k).sort().join(' '); (sets[k] ??= []).push(R); } }
    const w = H.wins.filter(w => w.live && w.wall === 'F' && !w.attic), wf = H.wins.filter(q => q.wall === 'F' && !q.attic && q.f >= 1 && q.f <= H.floors.length); if (w.length < wf.length) fail(H.id, 'front windows without a room', w.length, 'of', wf.length);
    if (i % n !== k) continue;
    const r = runUpper(H, true), pk = packUpper(r.A, H.F.n, H.L[1].y, sillsOf(H)); for (let j = 0; j < pk.P.length; j++) if (!Number.isFinite(pk.P[j])) { fail(H.id, 'NaN in the geometry'); break; }
    if (r.rooms.length > 24) fail(H.id, 'too many rooms for the shader', r.rooms.length); if (H.wins.filter(w => w.live).length > 40) fail(H.id, 'too many windows'); tot += pk.n / 3; mx = Math.max(mx, pk.n / 3); if (pk.n / 3 > 88000) fail(H.id, 'over its triangle budget', pk.n / 3);
  }
  for (const [k, q] of Object.entries(sets)) if (q.length > 1 && (q[0].kind !== 'bath' || q.length > 7)) fail('the same room', q.length, 'times:', k, q.map(R => R.id).join(' '));
  console.log(`upstairs: ${L.length} houses, ${two} with two or more floors up, ${attic} attics, ${rooms} rooms, ${L.reduce((a, H) => a + H.wins.filter(w => w.live).length, 0)} see-through windows; a house averages ${(tot / Math.ceil((L.length - k) / n) / 1000).toFixed(1)}k triangles, the largest ${(mx / 1000).toFixed(1)}k (built only near you)`);
  const { UNKNOWN } = await import('./upfloor.mjs'); if (UNKNOWN.size) fail('materials with no picture upstairs', [...UNKNOWN].join(' '));
  console.log(bad ? `UPSTAIRS GEO FAIL (${bad})` : 'UPSTAIRS GEO OK'); process.exitCode = bad ? 1 : 0;
} else {
  // -------------------------------------------------------------- the walk
  const { buildTown } = await import('./build.mjs'), T = buildTown(THREE); await RAPIER.init();
  // a small world for one house: the town's colliders round it and the game's walker (the same capsule and settings)
  const walker = (H, cols) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()), R = Math.hypot(H.hw, H.depth / 2) + 2.5, near = T.colliders.filter(c => c.t === 'box' && c.up !== H.plot && Math.hypot(Math.max(0, Math.abs(c.c[0] - H.p.cx) - Math.hypot(c.h[0], c.h[2])), Math.max(0, Math.abs(c.c[2] - H.p.cz) - Math.hypot(c.h[0], c.h[2]))) < R);
    addColliders(RAPIER, world, fixed, near).forEach((c, j) => { c.userData = near[j].tag; }); addColliders(RAPIER, world, fixed, cols).forEach((c, j) => { c.userData = cols[j].tag; });
    const pcol = world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.28)), put = () => pcol.setTranslation({ x: pos.x, y: pos.y + 0.84, z: pos.z }), kcc = world.createCharacterController(0.02), pos = new THREE.Vector3(); let vy = 0;
    kcc.setUp({ x: 0, y: 1, z: 0 }); kcc.enableAutostep(0.3, 0.15, true); kcc.enableSnapToGround(0.35); kcc.setMaxSlopeClimbAngle(32 * Math.PI / 180); kcc.setMinSlopeSlideAngle(40 * Math.PI / 180); kcc.setSlideEnabled(true);
    const W = { world, pos, pcol, boxes: [...near, ...cols].filter(c => c.t === 'box').map(c => ({ ...c })), at(x, z, y) { pos.set(x, y, z); vy = 0; put(); world.step(); for (let i = 0; i < 20; i++) W.step(0, 0); },
      step(dx, dz, dt = 1 / 60, speed = 1.4) { const l = Math.hypot(dx, dz) || 1; vy = Math.max(vy - 9.81 * dt, -20); kcc.computeColliderMovement(pcol, { x: dx / l * speed * dt, y: vy * dt, z: dz / l * speed * dt }); const mv = kcc.computedMovement(); if (kcc.computedGrounded()) vy = 0; pos.x += mv.x; pos.y += mv.y; pos.z += mv.z; put(); },
      blockers() { const out = new Set(); for (let i = 0; i < kcc.numComputedCollisions(); i++) out.add(kcc.computedCollision(i).collider?.userData); return [...out]; } };
    return W; };
  const [k0, n0] = (/^(\d+)\/(\d+)$/.exec(arg) || [0, 0, 1]).slice(1).map(Number), only = /^\d+\/\d+$/.test(arg) ? '' : arg.toLowerCase(), verbose = !!only; let sat = 0, lost = 0; const kinds = {}; let bad = 0, houses = 0, rooms = 0, flights = 0, metres = 0, perches = 0;
  const CELL = 0.12, T0 = performance.now();
  for (const [i, H] of [...T.uppers.values()].entries()) {
    if (only ? !(H.id + ' ' + H.name).toLowerCase().includes(only) : i % n0 !== k0) continue; houses++;
    const F = H.F, wx = (s, d) => [F.o[0] + F.r[0] * s - F.n[0] * d, F.o[1] + F.r[1] * s - F.n[1] * d], fr = (x, z) => [(x - F.o[0]) * F.r[0] + (z - F.o[1]) * F.r[1], -((x - F.o[0]) * F.n[0] + (z - F.o[1]) * F.n[1])];
    const { cols, seats } = runUpper(H, false), W = walker(H, cols), { world, pos } = W;
    let why = null; const err = m => { why ??= m; };
    // every chair, sofa and bed's edge up here (seats.mjs) has a free place to stand beside it, so that sitting down on it works
    { const hit = solids(cols), L = fitSeats(seats, hit, H.id); sat += L.length; for (const s of L) { kinds[s.kind] = (kinds[s.kind] ?? 0) + 1; let ok = false; for (let r = 0.45; r <= 1.7 && !ok; r += 0.12) for (let k = 0; k < 24 && !ok; k++) { const a = k / 24 * Math.PI * 2; ok = !hit(s.p[0] + Math.sin(a) * r, s.p[1] + Math.cos(a) * r, 0.29, s.y + 0.33, s.y + 1.65); } if (!ok) { lost++; if (verbose) console.log('  no way to the', s.kind, s.p.map(v => v.toFixed(2)).join(' '), s.y.toFixed(2)); } } }
    // a grid of free standing places on a floor, from the colliders: ground at this level, room for the capsule round it (a plan only: the walker then has to walk it)
    const nx = Math.ceil(2 * H.hw / CELL), nz = Math.ceil(H.depth / CELL), free = y => { const g = new Uint8Array(nx * nz), no = new Uint8Array(nx * nz);
      for (const c of W.boxes) { const [cs, cd] = c.fr ??= fr(c.c[0], c.c[2]), a = c.yaw - Math.atan2(-F.r[1], F.r[0]), ca = Math.cos(a), sa = Math.sin(a), y0 = c.c[1] - c.h[1], y1 = c.c[1] + c.h[1], gr = Math.abs(y1 - y) < 0.12, bl = y1 > y + 0.32 && y0 < y + 1.88; if (!gr && !bl) continue;
        const R = Math.hypot(c.h[0], c.h[2]) + 0.35, a0 = Math.max(0, Math.floor((cs - R + H.hw) / CELL)), a1 = Math.min(nx - 1, Math.ceil((cs + R + H.hw) / CELL)), b0 = Math.max(0, Math.floor((cd - R) / CELL)), b1 = Math.min(nz - 1, Math.ceil((cd + R) / CELL));
        for (let b = b0; b <= b1; b++) for (let q = a0; q <= a1; q++) { const s = -H.hw + (q + 0.5) * CELL - cs, d = (b + 0.5) * CELL - cd, u = Math.abs(s * ca - d * sa) - c.h[0], v = Math.abs(s * sa + d * ca) - c.h[2]; if (gr && u < 0 && v < 0) g[b * nx + q] = 1; if (bl && Math.hypot(Math.max(u, 0), Math.max(v, 0)) < 0.3) no[b * nx + q] = 1; } }
      for (let q = 0; q < g.length; q++) if (no[q]) g[q] = 0; return g; };
    const cell = (s, d) => [Math.floor((s + H.hw) / CELL), Math.floor(d / CELL)], at = (c) => [-H.hw + (c % nx + 0.5) * CELL, (Math.floor(c / nx) + 0.5) * CELL];
    const near = (g, s, d, r = 5) => { const [a, b] = cell(s, d); let best = -1, bd = 1e9; for (let j = -r; j <= r; j++) for (let i2 = -r; i2 <= r; i2++) { const x = a + i2, z = b + j; if (x < 0 || z < 0 || x >= nx || z >= nz || !g[z * nx + x]) continue; const e = i2 * i2 + j * j; if (e < bd) { bd = e; best = z * nx + x; } } return best; };
    const flood = (g, from) => { const D = new Int32Array(nx * nz).fill(-1), Q = [from]; D[from] = from; for (let q = 0; q < Q.length; q++) { const c = Q[q], a = c % nx, b = (c - a) / nx; for (const [i2, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = a + i2, z = b + j; if (x < 0 || z < 0 || x >= nx || z >= nz) continue; const e = z * nx + x; if (D[e] >= 0 || !g[e] || (i2 && j && !(g[b * nx + x] && g[z * nx + a]))) continue; D[e] = c; Q.push(e); } } return D; };
    const path = (D, to) => { const L = [to]; let c = to; while (D[c] !== c && L.length < 4000) L.push(c = D[c]); return L.reverse(); };
    const go = (s, d, tol = 0.13, sec = 6) => { const [x, z] = wx(s, d); let t = 0; for (; t < sec; t += 1 / 60) { const dx = x - pos.x, dz = z - pos.z, l = Math.hypot(dx, dz); if (l < tol) return true; W.step(dx, dz, 1 / 60, Math.min(2.6, l * 60)); metres += Math.min(2.6 / 60, l); } return false; };
    const follow = (D, to, what) => { const L = path(D, to); for (let q = 2; q < L.length + 2; q += 3) { const c = L[Math.min(q, L.length - 1)]; if (!go(...at(c))) { const p = fr(pos.x, pos.z); err(`${what}: stuck at s ${p[0].toFixed(2)} d ${p[1].toFixed(2)} y ${pos.y.toFixed(2)} (${W.blockers().join(', ')})`); return false; } } return true; };
    const G = [{ f: 0, y: H.L[0].y, rooms: [] }, ...H.floors], ds = T.interiors.find(q => q.id === H.id), door = T.doors.find(q => q.id === H.I.door), [s0] = fr(door.p[0], door.p[1]);
    // in at the street door, up through the house
    const [x0, z0] = wx(s0, -1.3); W.at(x0, z0, P.terrainY(x0, z0) + 0.25); if (!go(s0, 0.75, 0.2, 8)) err('the street door'); let grid = free(G[0].y), D = null; const seen = [], maps = [];
    for (let f = 0; f <= H.floors.length && !why; f++) {
      const p = fr(pos.x, pos.z), from = near(grid, ...p); if (from < 0) { err('nowhere to stand on the ' + (f ? 'landing ' + f : 'ground floor')); break; } D = flood(grid, from); maps[f] = grid; if (Math.abs(pos.y - G[f].y) > 0.12) { err(`landing ${f} at y ${pos.y.toFixed(2)}, not ${G[f].y.toFixed(2)}`); break; }
      for (const R of G[f].rooms) {                                       // every room: how much floor is there to walk on, and go to the far side of it
        let n = 0, far = -1, fd = -1; const o = R.doors[0], od = o.wall === 'B' ? R.d1 : R.d0; for (let c = 0; c < nx * nz; c++) if (D[c] >= 0) { const [s, d] = at(c); if (s < R.s0 || s > R.s1 || d < R.d0 || d > R.d1) continue; n++; const e = Math.hypot(s - o.u, d - od); if (e > fd) { fd = e; far = c; } }
        if (n * CELL * CELL < 0.55 || fd < 1.1) { err(`${R.id} (${R.kind}): hardly any floor to walk on (${(n * CELL * CELL).toFixed(2)} m2, ${fd.toFixed(1)} m in)`); continue; } R.free = n * CELL * CELL;
        if (!follow(D, far, `into ${R.id} (${R.kind})`)) break; rooms++; const q = fr(pos.x, pos.z), b = near(grid, ...q), D2 = b < 0 ? null : flood(grid, b); if (!D2) { err('lost in ' + R.id); break; } if (D2[from] < 0 || !follow(D2, from, `out of ${R.id}`)) { err('no way out of ' + R.id); break; } }
      if (why || f === H.floors.length) break;
      const way = stairWay(H, f), q = fr(pos.x, pos.z), b = near(grid, ...q), foot = near(grid, way[0][0], way[0][1], 6), D3 = b < 0 ? null : flood(grid, b); if (foot < 0 || !D3 || D3[foot] < 0) { err(`no way to the foot of flight ${f + 1} (s ${way[0][0].toFixed(2)} d ${way[0][1].toFixed(2)}, foot ${foot})`); if (verbose) for (let b2 = 0; b2 < nz; b2 += 2) console.log(Array.from({ length: Math.floor(nx / 1) }, (_, a) => grid[b2 * nx + a] ? (D3?.[b2 * nx + a] >= 0 ? '+' : '.') : '#').join('')); break; }
      if (!follow(D3, foot, `to flight ${f + 1}`)) break; for (const w of way) if (!go(w[0], w[1], 0.16, 7)) { const p2 = fr(pos.x, pos.z); err(`flight ${f + 1} up: stuck at s ${p2[0].toFixed(2)} d ${p2[1].toFixed(2)} y ${pos.y.toFixed(2)}, for ${w.map(v => v.toFixed(2))} (${W.blockers().join(', ')})`); break; } flights++; seen.push(way); if (!why) grid = free(G[f + 1].y);
    }
    // and back down to the street
    for (let f = seen.length - 1; f >= 0 && !why; f--) { const way = seen[f], g = maps[f + 1], q = fr(pos.x, pos.z), b = near(g, ...q), h = near(g, way[way.length - 1][0], way[way.length - 1][1], 6); if (b < 0 || h < 0) { err('lost on landing ' + (f + 1)); break; } if (!follow(flood(g, b), h, `to the head of flight ${f + 1}`)) break;
      for (const w of [...way].reverse()) if (!go(w[0], w[1], 0.16, 7)) { const p2 = fr(pos.x, pos.z); err(`flight ${f + 1} down: stuck at s ${p2[0].toFixed(2)} d ${p2[1].toFixed(2)} y ${pos.y.toFixed(2)} (${W.blockers().join(', ')})`); break; } if (!why && Math.abs(pos.y - G[f].y) > 0.12) err(`floor ${f} at y ${pos.y.toFixed(2)} coming down`); }
    if (!why) { const g = maps[0], q = fr(pos.x, pos.z), b = near(g, ...q), h = near(g, s0, 0.75, 6); if (b < 0 || h < 0 || !follow(flood(g, b), h, 'to the street door') || !go(s0, -1.0, 0.2, 6)) err('the street door from inside'); }
    // out through every French door onto its balcony or terrace, hard against the rails on all sides, along it and back in; up on the stool under the skylight
    for (const D of T.high.perch.doors) { if (D.id !== H.id || why) continue; const w = D.w, B = w.wall === 'B', m = (w.u0 + w.u1) / 2, y = D.y, [din, dout] = B ? [w.out - 1.0, w.out + 0.6] : [1.05, -0.36], nm = `${D.name} (s ${m.toFixed(1)})`; perches++; W.at(...wx(m, din), y + 0.05);
      if (!go(m, dout, 0.12, 6)) { err(`${nm}: stuck at ${fr(pos.x, pos.z).map(v => v.toFixed(2))} (${W.blockers().join(', ')})`); break; } let far = 0;
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, [x0, z0] = wx(0, 0), [x1, z1] = wx(Math.cos(a), Math.sin(a)); if (B ? Math.sin(a) < -0.1 : Math.sin(a) > 0.1) continue; for (let i = 0; i < 260; i++) W.step(x1 - x0, z1 - z0); const [s, d] = fr(pos.x, pos.z); far = Math.max(far, Math.abs(s - m)); if (Math.abs(pos.y - y) > 0.12) err(`${nm}: fell to y ${pos.y.toFixed(2)} at s ${s.toFixed(2)} d ${d.toFixed(2)}`); if (why) break; if (!go(m, dout, 0.2, 8)) { W.at(...wx(m, dout), y + 0.05); } }
      if (!why && far < (B ? 2 : 0.5)) err(`${nm}: no room to stand (${far.toFixed(2)} m)`); if (!why && !go(m, din, 0.15, 6)) err(`${nm}: no way back in`); }
    if (H.sky && !why) { const K = H.sky, s = K.g * K.sc; perches++; W.at(...wx(s + 1.0, K.dm), K.y + 0.05); if (!go(s, K.dm, 0.08, 6) || Math.abs(pos.y - K.y - 0.55) > 0.08) err(`the skylight's stool: at ${fr(pos.x, pos.z).map(v => v.toFixed(2))} y ${pos.y.toFixed(2)} (${W.blockers().join(', ')})`); for (let i = 0; i < 200 && !why; i++) W.step(...wx(-1, 0).map((v, j) => v - wx(0, 0)[j])); if (pos.y < K.y - 0.1) err('fell from the skylight'); }
    if (why) bad++; if (why || verbose) console.log(`${why ? 'FAIL' : 'ok  '} ${H.id.padEnd(24)} ${H.stair.type}${H.back ? '' : ' (hall to the back wall)'} ${H.floors.map(q => q.name + ': ' + q.rooms.map(R => R.kind + (R.free ? ' ' + R.free.toFixed(1) + ' m2' : '')).join(', ')).join(' | ')}${why ? '\n       ' + why : ''}`);
    world.free();
  }
  if (sat < 5 * houses || lost > sat * 0.02) { bad++; console.log('FAIL seats upstairs:', sat, 'of them out of reach', lost); }
  console.log(`upstairs seats: ${sat} (${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')}), ${lost} out of reach`);
  console.log(`upstairs walked: ${houses} houses, ${flights} flights up and down, ${rooms} rooms in and out, ${perches} balconies, terraces and skylights, ${(metres / 1000).toFixed(2)} km`); console.log(bad ? `UPSTAIRS WALK FAIL (${bad})` : 'UPSTAIRS WALK OK'); process.exitCode = bad ? 1 : 0;
}
