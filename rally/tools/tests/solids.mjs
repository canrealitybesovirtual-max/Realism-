// What looks solid is solid, at the size it is drawn; what looks thin gives way. Node only. Run from rally/:
//   node tools/tests/solids.mjs
// Covers src/world/solids.js (trees, rocks, logs), the collision pass of src/car/vehicle.js against them, and the stage
// dressing's obstacles (src/stage/dressing.js) on real stages; standing water.
import fs from 'node:fs';
import { Vehicle } from '../../src/car/vehicle.js';
import { makeWorld } from '../../src/gen/world.js';
import { buildRoad, nearest } from '../../src/gen/road.js';
import { KIND } from '../../src/gen/chunk.js';
import { addSolids, SHAPE } from '../../src/world/solids.js';
globalThis.document ??= { createElement: () => ({ style: {}, getContext: () => null }), baseURI: 'file:///' }; globalThis.location ??= { href: 'file:///', search: '' };
const { planStage, solids } = await import('../../src/stage/dressing.js');
let bad = 0; const ok = (name, pass, note = '') => { if (!pass) bad++; console.log((pass ? 'ok   ' : 'FAIL ') + name + (note ? '  ' + note : '')); };
const world = makeWorld({ seed: 1977, biome: 'forest', weather: 'clear' }), flat = { height: () => 0, surf: () => 'gravel' };

// ---- drawn size: the circles against the mesh outline at bumper height (0.15 .. 1 m), both ways
{
  const V = new URL('../../assets/veg/', import.meta.url), P = JSON.parse(fs.readFileSync(new URL('props.json', V))).props, bin = fs.readFileSync(new URL('props.bin', V));
  const id = { stump: 'stump', logPine: 'logPine', logLarge: 'logLarge', logTrunk: 'logTrunk', mossRock: 'mossRockA', mossRock2: 'mossRockB', mossRock3: 'mossRockC', boulder: 'boulder' };
  for (const [kind, name] of Object.entries(id)) {
    const pts = []; for (const p of P[name].lods[0]) { const a = new Float32Array(bin.buffer.slice(bin.byteOffset + p.pos[0], bin.byteOffset + p.pos[0] + p.pos[1] * 4)); for (let i = 0; i < a.length; i += 3) if (a[i + 1] > 0.15 && a[i + 1] < 1) pts.push([a[i], a[i + 2]]); }
    const S = SHAPE[kind], sd = (x, z) => Math.min(...S.c.map(([u, w, r]) => Math.hypot(x - u, z - w) - r));
    let out = 0; for (const [x, z] of pts) out = Math.max(out, sd(x, z));                  // mesh sticking out of the circles
    let over = 0; for (const [u, w, r] of S.c) for (let k = 0; k < 24; k++) {                 // circles reaching past the mesh (edges of the union only)
      const x = u + Math.cos(k / 3.82) * r, z = w + Math.sin(k / 3.82) * r; if (sd(x, z) < -0.01) continue;
      let d = 9; for (const p of pts) d = Math.min(d, Math.hypot(p[0] - x, p[1] - z)); over = Math.max(over, d);
    }
    ok(`drawn size ${kind}`, out < 0.24 && over < 0.32, `mesh outside ${(out * 100).toFixed(0)} cm, empty inside ${(over * 100).toFixed(0)} cm`);
  }
}
// ---- every plant kind the generator can place, with the shipped tree data in the two shapes the libraries give it
// (src/render/veg.js: no trunkR / small; src/render/lolipop.js: both; a kind without a model: bare). Saplings: obst null
{
  const J = f => JSON.parse(fs.readFileSync(new URL('../../assets/veg/' + f, import.meta.url))), entry = t => ({ obst: t.small ? null : { r: t.trunkR + 0.05, h: 30 }, height: t.height }), err = [], thin = {}, n = {};
  const src = fs.readFileSync(new URL('../../src/render/veg.js', import.meta.url), 'utf8'), T = J('trees.json').trees, L = J('lolipop/manifest.json').trees;
  const id = Object.fromEntries([...src.match(/TREE_K = \{([^}]*)\}/)[1].matchAll(/(\w+): '(\w+)'/g)].map(m => [m[1], m[2]]));
  const lib = Object.fromEntries([...Object.entries(id).filter(([, i]) => T[i]).map(([k, i]) => [k, entry(T[i])]), ...Object.entries(L).map(([i, t]) => ['lp' + t.kind[0].toUpperCase() + t.kind.slice(1) + i.replace(/\D/g, ''), { ...entry(t), small: t.small, trunkR: t.trunkR }])]);
  for (const k of KIND) try { const o = []; addSolids(o, k, lib[k] || { obst: null }, [0, 0, 0, 0, 1, 0, 0, 1, 1], 1, 9, 0, 0, i => ({ i })); n[k] = o.length; if (lib[k] && o[0]?.E) thin[k] = o[0].r; if (o.some(q => !(q.r > 0 && q.h > 0))) err.push(k + ' bad size'); } catch (e) { err.push(`${k}: ${e.message}`); }
  ok('every plant kind', !err.length && Object.keys(lib).every(k => n[k] === 1) && Object.entries(lib).every(([k, l]) => l.obst || thin[k]), `${KIND.length} kinds, ${Object.keys(lib).length} trees, thin: ${Object.keys(thin).join(' ')} ${err.join('; ')}`);
}
// ---- driving into them
const make = (kind, lib, sc, rot = 0) => { const o = []; addSolids(o, kind, lib, [10, 0.05, 0, rot, sc, 0, 0, 1, 1], 1, 9, 0, 0, i => ({ i })); return o; };
function drive(obst, kmh, z = 0, throttle = 0, sec = 1.7) {
  let fell = 0; const chunks = { obstacles: (x, zz, out) => { out.length = 0; for (const o of obst) out.push(o); return out; }, fell: () => fell++ };
  const v = new Vehicle(world, null, chunks, 'awd', { ground: flat }), u = kmh / 3.6; v.p.z = z; v.speed = u; v.v.set(u, 0, 0); for (const w of v.wheels) w.omega = u / v.C.wheelR;
  const y0 = v.p.y; let up = 0, back = 0; for (let i = 0; i < sec * 72; i++) { v.in.throttle = throttle; v.update(1 / 72); up = Math.max(up, v.p.y - y0); back = Math.min(back, v.v.x); }
  return { x: v.p.x, v: v.v.x * 3.6, back: back * 3.6, up, fell, dmg: Math.max(...Object.values(v.damage)) };
}
const tree = (h, r, small) => make('tree', { height: h, trunkR: r, obst: small ? null : { r: r + 0.05, h: 30 } }, 1);
{ const a = drive(tree(1.5, 0.02, true), 60); ok('sapling 1.5 m at 60', a.fell === 1 && a.v > 45 && a.dmg < 0.02, `${a.v.toFixed(0)} km/h left, damage ${a.dmg.toFixed(2)}`); }
{ const a = drive(tree(6, 0.066), 60), b = drive(tree(6, 0.066), 10); ok('13 cm stem at 60 / 10', a.fell === 1 && a.v < 52 && a.dmg > 0.02 && !b.fell && b.x < 9, `gives way, ${a.v.toFixed(0)} km/h left, damage ${a.dmg.toFixed(2)} / stops the car`); }
{ const a = drive(tree(14, 0.133), 100); ok('27 cm trunk at 100', !a.fell && a.x < 9 && a.dmg > 0.3, `stops at ${a.x.toFixed(1)} m, damage ${a.dmg.toFixed(2)}`); }
{ const a = drive(make('shrub', {}, 1), 60); ok('bush at 60', a.fell === 1 && a.v > 48 && a.dmg === 0); }
{ const o = tree(3, 0.03, true); o[0].x = 3; const a = drive(o, 0, 0, 1, 3); ok('sapling, full throttle from rest', a.fell === 1 && a.x > 5); }
for (const k of [30, 60, 100, 200]) { const a = drive(make('log', {}, 1, Math.PI / 2), k); ok(`log across at ${k}`, a.x < 10 && a.back > -0.25 * k, `thrown back at ${(-a.back).toFixed(0)} km/h`); }
{ const a = drive(make('stump', {}, 0.5), 60, 0.76), b = drive(make('stump', {}, 0.9), 60, 0.76); ok('stump 24 cm / 44 cm high at 60', a.x > 15 && a.up > 0.05 && a.up < 0.5 && b.x < 9, `rides over (+${(a.up * 100).toFixed(0)} cm) / stops`); }
// ---- standing water under the left wheels for 12 m at 120 km/h: it holds that side back
{
  const wet = makeWorld({ seed: 1977, biome: 'tarmac', weather: 'rain' }), go = deep => {
    const v = new Vehicle(wet, null, null, 'awd', { ground: { height: () => 0, surf: () => 'asphalt' } }), f = v.surfaceAt.bind(v), u = 120 / 3.6;
    v.surfaceAt = (wh, x, z) => { f(wh, x, z); if (deep && wh.left && x > 10 && x < 22) wh.puddle = 1; };
    v.speed = u; v.v.set(u, 0, 0); for (const w of v.wheels) w.omega = u / v.C.wheelR; let yaw = 0;
    while (v.p.x < 40) { v.in.throttle = 0.15; v.update(1 / 72); yaw = Math.max(yaw, v.w.y); } return { v: v.speed * 3.6, yaw: yaw * 57.3, off: -v.p.z };
  }, a = go(false), b = go(true);
  ok('puddle under the left wheels at 120', a.v - b.v > 1 && b.yaw > 2 && b.yaw < 15 && b.off > 0.2, `-${(a.v - b.v).toFixed(1)} km/h, pulls left ${b.off.toFixed(2)} m, ${b.yaw.toFixed(1)} deg/s`);
}
// ---- stage dressing: everything that stands there can be hit, and nothing stands in the road (any leg of it)
const soft = new Set(['wire']), kinds = new Set(), ghosts = new Set(); let inRoad = [], n = 0, wrongBoard = 0, boards = 0;
for (const biome of ['forest', 'snow', 'desert', 'mountain', 'tarmac', 'mud']) for (const seed of [1, 1977]) {
  const w = makeWorld({ seed, biome, stageKm: 4 }), r = buildRoad(w), P = planStage(w, r);
  const corners = P.notes.filter(c => c.kind === 'corner'), grades = { 1: ['2', '3'], 2: ['1'], 3: ['hairpin'] };
  for (const it of P.items) if (it.k.startsWith('caution_')) { boards++; const s = nearest(r, it.x, it.z, {}, 60, -1).s; if (!grades[it.k.slice(-1)].includes(corners.find(c => c.apex > s)?.grade)) wrongBoard++; }
  for (const it of P.items) {
    if (soft.has(it.k)) continue; kinds.add(it.k); n++;
    const S = solids(it); if (!S?.length) { ghosts.add(it.k); continue; }
    if (it.k.startsWith('traffic_cone')) continue;   // the line of cones closing the road after the finish
    for (const o of S) for (let i = 0; i < r.N; i++) { const dx = o.x - r.x[i], dz = o.z - r.z[i]; if (dx * dx + dz * dz < 400 && Math.sqrt(dx * dx + dz * dz) - o.r < r.width[i] / 2 - 0.15) { inRoad.push(`${it.k} ${biome} ${seed} s ${i * 2}`); break; } }
  }
}
ok('every prop kind can be hit', !ghosts.size, `${kinds.size} kinds, ${n} items; ghosts: ${[...ghosts].join(' ') || 'none'}`);
ok('caution boards warn of the corner that comes next', !wrongBoard, `${boards} boards, ${wrongBoard} before another corner`);
ok('no prop in the road', !inRoad.length, inRoad.slice(0, 4).join(', '));
console.log(bad ? `\n${bad} FAILED` : '\nall checks ok'); process.exit(bad ? 1 : 0);
