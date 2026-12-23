// The land outside the walls (outland.mjs, outlay.mjs) in the game's own physics: ground everywhere you can stand and at the height
// it is drawn, lanes clear, everything standing on the ground, the edges of the walk closed, long random walks that never fall.
import RAPIER from '../cqc/vendor/rapier/rapier.es.js';
import { makeWalker } from './walk.mjs';
import { LANES, LIMIT, EDGE, NLIM, groundY, inTownBox, laneAt, hsh, buildLand } from './outland.mjs';
import { noLand } from './moulinplan.mjs';
import { regionAt } from './upplan.mjs';
import { layoutLand } from './outlay.mjs';
import { wallWhere } from './wallwalk.mjs';
import { makeGates } from './gates.mjs';
import * as THREE from '../cqc/vendor/three/build/three.module.js';

const W = await makeWalker(); W.world.step(); const O = layoutLand(), bad = [], fail = (...a) => bad.push(a.join(' '));
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), inside = (x, z) => Math.abs(x) < 300 && z < 291 && z > NLIM(x);
let n = 0, hole = 0, off = 0;
for (let x = -297; x < 298; x += 4.3) for (let z = -300; z < 290; z += 4.3) {
  if (!inside(x, z + 0.6) || !inside(x, z - 0.6) || inTownBox(x, z, 2) || Math.abs(z) < 5.2 || noLand(x, z)) continue; n++;
  const y = groundY(x, z); if (y === null) { hole++; continue; }
  ray.origin.x = x; ray.origin.y = y + 0.3; ray.origin.z = z; const h = W.world.castRay(ray, 6, false); if (!h) { hole++; fail('no ground under', x.toFixed(1), z.toFixed(1)); } else if (h.timeOfImpact > 0.36) off++;
}
if (hole) fail(hole, 'holes in the land'); if (off) fail(off, 'spots where the ground collider lies under the drawn ground');
// the wine road lies level across the slope (a little less where the hill's lanes leave it); the names of the wall-walk stay on the wall
for (let x = -296; x <= 296; x += 8) { const z = NLIM(x) + 7.6, t = (groundY(x, z + 2) - groundY(x, z - 2)) / 4; if (Math.abs(t) > (x < -280 || Math.abs(x - 120) < 9 ? 0.24 : 0.09)) fail('the wine road tips over at', x, t.toFixed(2)); }
for (const L of LANES) for (const [x, z] of L.pts) if (!inTownBox(x, z, 2)) for (const y of [4.9, 6, 7.3]) if (wallWhere(x, z, y)) fail('a lane named as the wall-walk', L.id, x.toFixed(0), z.toFixed(0));
// the lanes: a walker's capsule fits all along them (the stile is climbed, the barriers end them)
const cap = new RAPIER.Capsule(0.5, 0.26), rot = { x: 0, y: 0, z: 0, w: 1 }; let ln = 0;
for (const L of LANES) for (let q = 0; q + 1 < L.pts.length; q++) { const [ax, az] = L.pts[q], [bx, bz] = L.pts[q + 1], l = Math.hypot(bx - ax, bz - az);
  for (let s = 0; s < l; s += 1.5) { const x = ax + (bx - ax) * s / l, z = az + (bz - az) * s / l; if (Math.abs(x) > 297 || z > 289.5 || z < NLIM(x) + 1 || (L.up && z < NLIM(x) + 3) || inTownBox(x, z, 1.2) || Math.hypot(x - O.stile.x, z - O.stile.z) < 1.6) continue; ln++;
    const y = groundY(x, z), c = W.world.intersectionWithShape({ x, y: y + 1.05, z }, rot, cap, undefined, undefined, W.pcol); if (c) fail('something in', L.id, 'at', x.toFixed(1), z.toFixed(1), c.userData); } }
for (const [k, l] of [['trees', O.trees], ['hives', O.hives], ['bales', O.bales], ['signs', O.signs], ['stones', O.stones], ['sheds', O.sheds]]) for (const e of l) { const y = groundY(e.x, e.z); if (y !== null && Math.abs(y - e.y) > 0.12) fail(k, 'not on the ground at', e.x.toFixed(1), e.z.toFixed(1), (e.y - y).toFixed(2)); }
for (const t of O.trees) { const q = laneAt(t.x, t.z); if (q && q.e < 0.3) fail('tree in a lane', t.x.toFixed(1), t.z.toFixed(1)); if (inTownBox(t.x, t.z, -1)) fail('tree in the wall', t.x, t.z); }
// the edges hold, at a run, everywhere
const run = (x, z, dx, dz, t) => { for (let i = 0; i < t * 60; i++) W.step(dx, dz, 1 / 60, 5.2); };
for (let a = -285; a <= 285; a += 30) for (const [x, z, dx, dz] of [[a, 285, 0.12, 1], [a, NLIM(a) + 5, 0.12, -1], [-293, a, -1, 0.1], [293, a, 1, 0.1]]) {
  if (Math.abs(z) < 9 || z < NLIM(x) + 2) continue; W.at(x, z, groundY(x, z) + 0.3); run(x, z, dx, dz, 4); const p = W.pos; if (!regionAt(p.x, p.z) && (Math.abs(p.x) > 301 || p.z > 292.5 || p.z < NLIM(p.x) - 0.6 || p.y < (groundY(p.x, p.z) ?? 0) - 0.3)) fail('over the edge from', x, z, 'to', p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)); }
// long random walks: never through the ground, never into the canal or over the edge
let km = 0; for (let k = 0; k < 14; k++) { let x, z, j = 0; do { x = (hsh(k, j) - 0.5) * 580; z = -285 + hsh(j + 3, k) * 570; j++; } while (inTownBox(x, z, 4) || Math.abs(z) < 12 || !inside(x, z - 4));
  W.at(x, z, groundY(x, z) + 0.3); let a = hsh(k, 77) * 6.28; for (let s = 0; s < 60; s++) { a += (hsh(k * 61 + s, 5) - 0.5) * 2.2; const px = W.pos.x, pz = W.pos.z; for (let i = 0; i < 90; i++) W.step(Math.cos(a), Math.sin(a), 1 / 60, 5.2); const p = W.pos, d = Math.hypot(p.x - px, p.z - pz); km += d / 1000; if (d < 1) a += 2.4;
    if (!inTownBox(p.x, p.z, 0.5)) { const y = groundY(p.x, p.z); if (y === null || p.y < y - 0.3 || Math.abs(p.z) < 4.6) { fail('walk', k, 'fell at', p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)); break; } } } }
// the land gates in the same physics: open you walk through anywhere, shut the leaves stop you and only the wicket lets you by
{ const body = W.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()), GT = makeGates(THREE, new THREE.Scene(), new THREE.MeshBasicMaterial(), { RAPIER, world: W.world, body }), far = { x: 0, z: 0 };
  for (const [min, tag, want] of [[720, 'open', () => true], [1380, 'shut', dx => dx === 1.2]]) { for (let i = 0; i < 600; i++) GT.update(1 / 60, min, far); W.world.step();
    for (const gx of [-78, 78]) for (const dx of [-1.3, 0.1, 1.2]) { W.at(gx + dx, 104, 0.4); for (let i = 0; i < 240; i++) W.step(0, -1, 1 / 60, 2.8); const thru = W.pos.z < 96; if (thru !== want(dx)) fail('gate', gx, tag, 'at', dx, thru ? 'lets you through' : 'stops you', W.pos.z.toFixed(1)); } }
  W.at(0, 12, 0.3); for (let i = 0; i < 480; i++) W.step(0, -1, 1 / 60, 2.8); if (W.pos.z > -8) fail('something on the Pont-Neuf when the gates are shut', W.pos.z.toFixed(1)); }
const tris = buildLand().tris; if (tris > 43000) fail("land ground", tris, "triangles (43k: the mill's leat)");
console.log(`land: ${n} drops, ${ln} lane steps, ${km.toFixed(1)} km of random walks, ground ${tris} triangles, ${O.trees.length} trees`);
for (const b of bad.slice(0, 40)) console.log('FAIL ' + b); console.log(bad.length ? `LAND FAIL (${bad.length})` : 'LAND OK'); process.exitCode = bad.length ? 1 : 0;
