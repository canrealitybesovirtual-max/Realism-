// Cuts, wrong way and resets (src/stage/course.js) driven by the real vehicle on a real stage. Node only:  node tools/tests/course.mjs
import { Vehicle } from '../../src/car/vehicle.js';
import { autopilot } from '../../src/car/autopilot.js';
import { makeWorld } from '../../src/gen/world.js';
import { buildRoad, DS } from '../../src/gen/road.js';
import { Course } from '../../src/stage/course.js';
let bad = 0; const ok = (n, p, x = '') => { if (!p) bad++; console.log((p ? 'ok   ' : 'FAIL ') + n + '  ' + x); };
// honest laps, corners cut a little by the autopilot: never a penalty. (tarmac 1 slides 58 m wide at s 4145, where the
// nearest road is briefly 86 m further on: the position is not believed for 0.8 s and nothing is charged; under 1 s here)
for (const [seed, biome] of [[1977, 'forest'], [7, 'desert'], [42, 'snow'], [1, 'tarmac']]) {
  const w = makeWorld({ seed, biome, stageKm: 5 }), r = buildRoad(w), v = new Vehicle(w, r, null), c = new Course(20); v.resetTo(20); let pen = 0, wrong = 0, lost = 0, t = 0;
  for (; v.s < r.L - 100 && t < 700; t += 1 / 72) { Object.assign(v.in, autopilot(v, r, 0.8)); v.update(1 / 72); const o = c.step(v.s, !v.offRoad, v.speed, 1 / 72); pen += o.cut; wrong += o.wrong; lost += !o.there; }
  ok(`honest run ${biome} ${seed}`, pen === 0 && wrong === 0 && lost < 72 && v.s > r.L - 120, `${t.toFixed(0)} s, off the road ${c.offT.toFixed(1)} s, position doubted ${(lost / 72).toFixed(1)} s`);
}
// forest 1977: the legs at s 1050 and 3330 are 92 m apart; straight across the wood between them
{
  const w = makeWorld({ seed: 1977, biome: 'forest', stageKm: 8 }), r = buildRoad(w), a = 1050 / DS, b = 3330 / DS, hop = () => {
    const v = new Vehicle(w, r, null), c = new Course(1000); v.resetTo(1050); c.step(v.s, true, 0, 0); let cut = 0, lost = 0, missed = 0, t = 0; const L = Math.hypot(r.x[b] - r.x[a], r.z[b] - r.z[a]);
    return { v, c, L, go(k) { for (; t < k * L / 15; t += 1 / 72) { const f = t * 15 / L; v.p.x = r.x[a] + (r.x[b] - r.x[a]) * f; v.p.z = r.z[a] + (r.z[b] - r.z[a]) * f; v.updateStagePos(); const o = c.step(v.s, !v.offRoad, 15, 1 / 72); cut += o.cut; missed += o.missed; if (!o.there) lost++; } return { cut, missed, lost, there: c.out.there, s: v.s }; } };
  };
  const h = hop(), o = h.go(1); ok('cut from s 1050 to 3330', o.s > 3300 && o.missed > 2000 && o.cut >= 2000 / 12 && o.cut % 5 === 0, `${o.missed} m missed, +${o.cut} s`);
  ok('nothing counts until back on the road', o.lost > 0 && o.there, `${o.lost} frames of ${Math.round(h.L / 15 * 72)} on the far leg's side`);
  const g = hop(), q = g.go(0.8), back = g.c.resetS(g.v.s); ok('reset in the wood goes back to where it left', q.cut === 0 && !q.there && Math.abs(back - 1040) < 15, `stage position said ${Math.round(q.s)}, reset to ${Math.round(back)}`);
}
{ const c = new Course(500); for (let i = 0; i < 72 * 5; i++) c.step(500, false, 1, 1 / 72); c.resetS(500); const kept = c.offT; c.start(500); ok('a reset keeps the off-road time, a new run clears it', Math.abs(kept - 5) < 0.1 && c.offT === 0, `${kept.toFixed(1)} s`); }
{ const c = new Course(500); let n = 0; for (let i = 0; i < 72 * 5; i++) n += c.step(500 - i / 72 * 15, true, 15, 1 / 72).wrong; ok('wrong way after 3 s', n === 1); }
console.log(bad ? `\n${bad} FAILED` : '\nall checks ok'); process.exit(bad ? 1 : 0);
