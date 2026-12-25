// The interstate's road network, checked over many seeds: node tools/tests/highway.mjs [seeds] [first] (run parts side by side)
import { makeWorld } from '../../src/gen/world.js';
import { buildRoad } from '../../src/gen/road.js';
import { height } from '../../src/gen/terrain.js';
import { netNearest, netDeckY, deckAt, DECK_D } from '../../src/gen/highway.js';
const seeds = +(process.argv[2] || 12), first = +(process.argv[3] || 0), rnd = Math.random; Math.random = () => { throw new Error('Math.random in generation'); };
const worst = {}, bad = []; const see = (k, v, lim, less, at) => { if (!(k in worst) || (less ? v < worst[k][0] : v > worst[k][0])) worst[k] = [v, lim, at]; if (less ? v < lim : v > lim) bad.push(`${at}: ${k} ${v.toFixed(3)} (limit ${lim})`); };
for (let q = first; q < first + seeds; q++) {
  const o = { seed: 1977 + q * 7, biome: 'interstate', stageKm: q % 5 === 4 ? 16 : 4 + q % 3, relief: [1, 0.4, 2][q % 3], twist: [0.5, -0.5, 1][q % 3], trend: [0, 0.7, -0.7][(q >> 1) % 3] }, w = makeWorld(o), r = buildRoad(w), at = `seed ${o.seed} ${o.stageKm} km`;
  const r2 = buildRoad(makeWorld(o)); for (const k of ['x', 'z', 'y', 'width', 'bank']) if (Buffer.compare(Buffer.from(r[k].buffer), Buffer.from(r2[k].buffer))) bad.push(at + ': not the same twice: ' + k);
  if (!r.net.ics.length) bad.push(at + ': no interchange');
  for (const [id, R] of r.net.roads.entries()) {
    const kd = R.dia ? 'diamond' : R.rest ? 'rest' : R.kind; if (kd === 'xover') continue;
    const lim = { main: 0.05, cd: 0.055, cross: 0.055, loop: 0.07, outer: 0.07, diamond: 0.065, rest: 0.065, turn: 0.07 }[kd], minR = { main: 850, cd: 290, cross: 300, loop: 42, outer: 150, diamond: 170, rest: 55, turn: 42 }[kd], nm = `${at} ${R.kind}#${id}`;
    for (let i = R.a; i < R.b; i++) {
      const g = (r.y[i + 1] - r.y[i]) / r.len[i]; see(kd + ' grade', Math.abs(g), lim, false, nm); see('sample spacing off', Math.abs(r.len[i] - 2), 0.05, false, nm);
if (i > R.a + 5 && i < R.b - 5) { const c = (r.y[i + 5] - 2 * r.y[i] + r.y[i - 5]) / 100, M = R.kind === 'main'; see(kd + (c < 0 ? ' crest' : ' sag') + ' /m', Math.abs(c), M ? (c < 0 ? 0.000133 : 0.000182) : kd === 'cd' ? 0.0006 : 0.003, false, nm); }   // main: stopping sight distance at 70 mph (K 75 m, 55 m per 1 %)
      if (i > R.a + 3 && i < R.b - 3) see(kd + ' radius', 1 / Math.max(1e-6, Math.abs(r.curv[i])), minR, true, nm);
      if (Math.abs(r.bank[i + 1] - r.bank[i]) > 0.012) bad.push(`${nm}: bank step at ${i - R.a}/${R.b - R.a} free ${R.free} ${r.bank[i].toFixed(3)} ${r.bank[i + 1].toFixed(3)}`);
    }
    // ramps: both ends lie on a lane of the parent, same heading, same height
    if (R.from >= 0) for (const [p, i] of [[R.from, R.a + 2], [R.to, R.b - 2]]) {
      const P = r.net.roads[p]; let b = -1, m = 1e9; for (let j = P.a; j < P.b; j++) { const d = Math.hypot(r.x[j] - r.x[i], r.z[j] - r.z[i]); if (d < m) { m = d; b = j; } }
      const h = r.heading[b], d = -(r.x[i] - r.x[b]) * Math.sin(h) + (r.z[i] - r.z[b]) * Math.cos(h), dh = Math.abs(Math.atan2(Math.sin(r.heading[i] - h), Math.cos(r.heading[i] - h))), turn = P.two ? Math.min(dh, Math.PI - dh) : dh;
      see('ramp end heading off', turn, 0.02, false, nm);
      const wrong = P.two && (dh < 1) !== (d > 0); if (wrong) bad.push(nm + ': joins the crossroad against the traffic');
      const lane = (P.two ? Math.abs(d) * 1 - 0.6 : d - 0.6), right = r.pr[b] - 1.85; see('ramp end off its lane', Math.abs(lane - right), 0.25, false, nm); see('ramp end height step', Math.abs(netDeckY(r, b, 0, d) - r.y[i]), 0.05, false, nm);
    }
  }
  // the car's ground along every road and both wheel tracks: no steps, and it is the road's own height
  for (const [id, R] of r.net.roads.entries()) for (const f of [-0.45, 0, 0.45]) { let p = NaN, g0 = NaN;
    for (let i = R.a; i < R.b; i += 1) { const d = f * r.width[i], x = r.x[i] - Math.sin(r.heading[i]) * d, z = r.z[i] + Math.cos(r.heading[i]) * d, D = r.deck[i] ? deckAt(r, x, z) : NaN, y = D === D ? D : height(w, r, x, z); if (!Number.isFinite(y)) bad.push(at + ' height NaN');
      if (p === p) { const st = Math.abs(y - p); see('step along a road (2 m)', st, 0.2, false, `${at} ${R.kind}#${id} @${i - R.a}/${R.b - R.a} f${f}`); } p = y; see('ground off the road surface', Math.abs(y - netDeckY(r, i, 0, d)), 0.12, false, `${at} ${R.kind}#${id} @${i - R.a}/${R.b - R.a} f${f}`); } }
  // bridges: clearance over every road beneath, ends meet the ground, levels told apart
  for (const D of r.net.decks) for (const [id, R] of r.net.roads.entries()) if (id !== D.road) for (let i = R.a; i <= R.b; i++) for (const f of [-0.5, 0.5]) { const x = r.x[i] - Math.sin(r.heading[i]) * f * r.width[i], z = r.z[i] + Math.cos(r.heading[i]) * f * r.width[i], y = deckAt(r, x, z); if (y !== y || Math.abs((x - D.x) * D.dx + (z - D.z) * D.dz) > D.half || Math.abs((x - D.x) * D.dz - (z - D.z) * D.dx) > D.hw) continue;
    const g = netDeckY(r, i, 0, f * r.width[i]); if (Math.abs(y - g) < 0.2) continue; see('bridge clearance', y - DECK_D - g, 4.9, true, `${at} ${R.kind}#${id}`);
    const lo = netNearest(r, x, z, {}, 60, g + 0.5), hi = netNearest(r, x, z, {}, 60, y + 0.5); if (lo.id === D.road || hi.id !== D.road) bad.push(`${at}: levels mixed up on the bridge (${lo.id}, ${hi.id})`); }
  for (const D of r.net.decks) for (const s of [-1, 1]) { const v = s * (D.half + 0.3), u = s * (D.half - 0.1); see('step onto the bridge', Math.abs(deckAt(r, D.x + D.dx * u, D.z + D.dz * u) - height(w, r, D.x + D.dx * v, D.z + D.dz * v)), 0.05, false, at); }
  // rivers: under both bridges, wet all the way across, never on a road, running downhill
  for (const q of r.net.rivers) for (let i = 0; i < q.x.length; i++) { if (i && q.y[i] > q.y[i - 1] + 1e-6) bad.push(at + ': a river runs uphill'); const y = height(w, r, q.x[i], q.z[i]), up = deckAt(r, q.x[i], q.z[i]);
    if (i >= 24 && i <= q.x.length - 25) see('river bed under the water', q.y[i] - y, 0.3, true, `${at} @${i}/${q.x.length}`); if (up === up) see('bridge above the river', up - DECK_D - q.y[i], 5, true, at);
    const n = netNearest(r, q.x[i], q.z[i], {}, 90, y); if (n.i >= 0) see('road dry beside the river', n.dist - r.width[n.i] / 2 - q.hw[i], 4, true, `${at} @${i} ${r.net.roads[n.id].kind}`); }
  // no two roads cross on the level except where a ramp meets its own parent
  for (const [id, R] of r.net.roads.entries()) if (R.from >= 0) for (let i = R.free[0] + R.a + 8; i < R.a + R.free[1] - 8; i += 2) for (const [jd, P] of r.net.roads.entries()) { if (jd === id) continue; for (let j = P.a; j <= P.b; j += 3) { const m = Math.hypot(r.x[j] - r.x[i], r.z[j] - r.z[i]); if (m < (r.width[i] + r.width[j]) / 2 - 0.5 && Math.abs(r.y[i] - r.y[j]) < 4.9) { bad.push(`${at}: ${R.kind}#${id} runs into ${P.kind}#${jd}`); j = P.b; i = 1e9; } } }
  // open land: no cliffs in the banks (steepest 2 m step within 40 m of a road)
  for (const [q, c] of [...r.net.ics, ...r.net.rivers.map(q => ({ X: q.x[120], Z: q.z[120], river: 1 }))].entries()) { const n = c.s / 2, X = c.X ?? r.net.axis.x[n], Z = c.Z ?? r.net.axis.z[n]; for (let a = -340; a < 340; a += 9) for (let b = -340; b < 340; b += 9) { const s = Math.abs(height(w, r, X + a, Z + b) - height(w, r, X + a + 2, Z + b)) / 2; if (deckAt(r, X + a, Z + b) !== deckAt(r, X + a, Z + b) && deckAt(r, X + a + 2, Z + b) !== deckAt(r, X + a + 2, Z + b)) see('bank slope', s, 1.2, false, `${at} u${Math.round(a)} v${Math.round(b)}`); } }
}
Math.random = rnd;
for (const [k, [v, l, at]] of Object.entries(worst)) console.log(k.padEnd(32), v.toFixed(4).padStart(10), ' limit', l, ' ', at);
{ const n = {}; for (let q = first; q < first + seeds; q++) { const r = buildRoad(makeWorld({ seed: 1977 + q * 7, biome: 'interstate', stageKm: q % 5 === 4 ? 16 : 4 + q % 3 })); for (const c of r.net.ics) n[c.kind] = (n[c.kind] || 0) + 1; n.rivers = (n.rivers || 0) + r.net.rivers.length; n.rests = (n.rests || 0) + r.net.rests.length; n.turnarounds = (n.turnarounds || 0) + r.net.xovers.length; } console.log('seen:', JSON.stringify(n)); }
console.log(bad.length ? `FAILED ${bad.length}\n` + [...new Map(bad.map(b => [b.replace(/[-\d.@/]+/g, ''), b])).values()].slice(0, 25).join('\n') : `ok: ${seeds} seeds`); process.exit(bad.length ? 1 : 0);
