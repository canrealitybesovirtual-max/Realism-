// Drives the interstate: the stage, the crossroad's bridge, under it, every ramp, and into a guard rail.   node tools/tests/highway-drive.mjs
import { makeWorld } from '../../src/gen/world.js'; import { buildRoad } from '../../src/gen/road.js'; import { deckAt } from '../../src/gen/highway.js';
import { planRails, planPiers, paveY } from '../../src/gen/highwayPlan.js'; import { Walls } from '../../src/stage/walls.js'; import { Vehicle } from '../../src/car/vehicle.js';
const w = makeWorld({ seed: 1977, biome: 'interstate', stageKm: +process.argv[2] || 4 }), r = buildRoad(w), rails = planRails(w, r), W = new Walls(rails, planPiers(w, r)), F = 1 / 72; let bad = 0;
const ok = (n, c, m = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + n + (m ? '  ' + m : '')); if (!c) bad++; };
const car = () => { const v = new Vehicle(w, r, { obstacles(x, z, o) { o.length = 0; return o; } }); v.walls = W.near.bind(W); return v; };
// keep to d on samples a..b of the network at speed V; what happened on the way
function follow(a, b, V, d = 0, D = 1) {
  const v = car(), h = r.heading[a] + (D < 0 ? Math.PI : 0), at = i => [r.x[i] - Math.sin(r.heading[i]) * d * D, r.z[i] + Math.cos(r.heading[i]) * d * D]; const [x, z] = at(a); v.p.y = deckAt(r, x, z) || r.y[a]; v.p.y += 0.6; v.place(x, z, h);
  let i = a, t = 0, off = 0, jolt = 0, gap = 0, air = 0, vy = 0; v.v.set(Math.cos(h) * V, 0, Math.sin(h) * V); for (const wh of v.wheels) wh.w = wh.omega = V / 0.32;
  for (; t < 400 && (b - i) * D > 6; t += F) {
    while ((b - i) * D > 0 && (r.x[i] - v.p.x) * v.forward.x + (r.z[i] - v.p.z) * v.forward.z < 0) i += D;
    const n = Math.min(Math.max(i + D * Math.round(1.5 + v.speed * 0.22), Math.min(a, b)), Math.max(a, b)), [X, Z] = at(n), dx = X - v.p.x, dz = Z - v.p.z, f = v.forward, k = Math.atan2(-(dx * -f.z + dz * f.x), dx * f.x + dz * f.z);
    Object.assign(v.in, { steer: Math.max(-1, Math.min(1, k * 3)), throttle: v.speed < V ? 0.5 : 0, brake: v.speed > V * 1.08 ? 0.3 : 0, handbrake: 0 }); v.update(F);
    if (v.p.y !== v.p.y) return { nan: 1 };
    if (t > 1) { jolt = Math.max(jolt, Math.abs(v.v.y - vy) / F); if (v.wheels.filter(q => q.contact).length < 2) air++; } vy = v.v.y;
    const [cx, cz] = at(i); off = Math.max(off, Math.abs((v.p.x - cx) * -Math.sin(r.heading[i]) + (v.p.z - cz) * Math.cos(r.heading[i])));
    const y = r.deck[i] ? deckAt(r, v.p.x, v.p.z) : paveY(r, v.p.x, v.p.z, 0); if (y === y && t > 1) gap = Math.max(gap, Math.abs(v.p.y - y - 0.5));
  }
  return { t, off, jolt, gap, air, done: (b - i) * D <= 6 };
}
const say = o => o.nan ? 'NaN' : `${o.t.toFixed(0)} s, off line ${o.off.toFixed(2)} m, jolt ${o.jolt.toFixed(1)} m/s2, height off the road ${o.gap.toFixed(2)} m, airborne ${o.air}`, fine = (o, m = 1.2) => o.done && o.off < m && o.jolt < 12 && o.gap < 0.3 && !o.air;
const [part, parts] = (process.argv[3] || '0/1').split('/').map(Number), jobs = r.net.roads.map((R, k) => [k, R]).filter(q => q[0] % parts === part);   // km, part/parts
for (const [k, R] of jobs) { const V = { main: 31, cd: 22, cross: 22, loop: 11, outer: 19, turn: 9, xover: 6 }[R.kind] * (R.dia ? 0.6 : R.rest ? 0.62 : 1), o = follow(R.a + (R.kind === 'xover' ? 0 : 4), R.b - (R.kind === 'xover' ? -5 : 1), V, R.kind === 'cross' ? 3 : R.kind === 'main' ? 0.95 : R.kind === 'cd' || R.kind === 'xover' ? 0 : -0.6); ok(`${R.kind} ${k} at ${(V * 3.6).toFixed()} km/h`, fine(o), say(o)); if (R.kind === 'cross') { const q = follow(R.b - 4, R.a + 1, V, 3, -1); ok(`${R.kind} ${k} the other way`, fine(q), say(q)); } }
// into the rail at 100 km/h, 15 degrees, and along the parapet
for (const R of [rails.find(q => q.kind === 'w' && r.net.roads[q.road].kind === 'main'), rails.find(q => q.kind === 'c')]) {
  const v = car(), k = Math.floor(R.pts.length / 10) * 5, p = R.pts, nx = p[k + 3], nz = p[k + 4], tx = p[k + 5] - p[k], tz = p[k + 7] - p[k + 2], l = Math.hypot(tx, tz), H = Math.atan2(tz, tx), s = Math.sign(-nx * Math.cos(H + 0.1) - nz * Math.sin(H + 0.1) + nx * Math.cos(H) + nz * Math.sin(H)) || 1, h = H + s * 0.26, V = 27.8, back = 0.45;
  const x = p[k] + nx * 3.4 - Math.cos(h) * V * back * 0.2, z = p[k + 2] + nz * 3.4 - Math.sin(h) * V * back * 0.2; v.p.y = p[k + 1] + 0.6; v.place(x, z, h); v.v.set(Math.cos(h) * V, 0, Math.sin(h) * V); for (const wh of v.wheels) wh.w = wh.omega = V / 0.32; let deep = 9, hit = 0;
  for (let t = 0; t < 1.6; t += F) { Object.assign(v.in, { steer: 0, throttle: 0, brake: 0, handbrake: 0 }); const u = v.v.length(); v.update(F); hit = Math.max(hit, u - v.v.length()); deep = Math.min(deep, (v.p.x - p[k]) * nx + (v.p.z - p[k + 2]) * nz); if (v.p.y !== v.p.y) deep = NaN; }
  ok(`${R.kind === 'w' ? 'guard rail' : 'parapet'} holds a car at 100 km/h`, deep > 0.35 && v.speed > 8, `nearest ${deep.toFixed(2)} m, left at ${(v.speed * 3.6).toFixed()} km/h, worst frame ${hit.toFixed(1)} m/s`);
}
// into a river: it slows down, stays above the bed and does not blow up
for (const q of r.net.rivers) for (const i of [96, 150]) { if (part) break; const v = car(), h = Math.atan2(q.z[i + 1] - q.z[i - 1], q.x[i + 1] - q.x[i - 1]) + Math.PI / 2; v.p.y = q.y[i] + 1; v.place(q.x[i], q.z[i], h); v.v.set(Math.cos(h) * 12, 0, Math.sin(h) * 12); let nan = 0; for (let t = 0; t < 4; t += F) { Object.assign(v.in, { steer: 0, throttle: 0, brake: 0, handbrake: 0 }); v.update(F); if (v.p.y !== v.p.y) nan = 1; }
  ok('a river takes the speed out of a car', !nan && v.speed < 4 && Math.abs(v.p.y - q.y[i]) < 4, `${(v.speed * 3.6).toFixed()} km/h after 4 s, ${(v.p.y - q.y[i]).toFixed(2)} m over the water`); }
console.log(bad ? `FAILED ${bad}` : 'all ok'); process.exit(bad ? 1 : 0);
