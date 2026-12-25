// Cendrevoir test suite: node test.mjs  (layout checker, then the geometry and collider build)
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as THREE from '../cqc/vendor/three/build/three.module.js';
import { buildTown } from './build.mjs';
import * as P from './plan.mjs';
import { SHOPT } from './fascia.mjs';
import { testGoods } from './goodstest.mjs';
import { testSeats } from './seatstest.mjs';
import { testAngling } from './anglingtest.mjs';
import { testWater } from './watertest.mjs';
import { testLeaves, testRolls } from './leaftest.mjs';
import { stepWheel, train } from './mill.mjs';
import { testBodies } from './bodytest.mjs';
import { testFauna } from './faunatest.mjs';
import { lampAt } from './homelight.mjs';
import { lampList, bakeLamps, lampLight, shopLamps, ZONES } from './lampfield.mjs';
import { GATE_LAMPS } from './gates.mjs';
import { VLAMPS } from './hautval.mjs';
import { MLAMP } from './moulin.mjs';
import { FLAMP } from './fermeplan.mjs';

let bad = 0; const fail = (...m) => { console.log('FAIL', ...m); bad++; };
// the layout checker and the walk routes run beside the build checks (three processes, the slowest sets the time)
// each check is a process of about 1.1 GB: start as many as the machine has memory for (one killed for want of it, by a
// signal and not by a fault, is run again), so a busy machine only makes this slower
const freeGB = () => { try { return +/MemAvailable:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))[1] / 1048576; } catch { return 99; } };
let busy = 0; const nap = ms => new Promise(r => setTimeout(r, ms)), once = (f, a) => new Promise(r => execFile(process.execPath, [f, ...a], { cwd: new URL('.', import.meta.url), maxBuffer: 1 << 26 }, (e, out, err) => r({ f: [f, ...a].join(' '), bad: !!e, killed: !!e?.signal, out: out + (e ? err : '') })));
let gate = Promise.resolve(); const turn = () => gate = gate.then(async () => { while (busy > 0 && freeGB() < 1.8) await nap(400); busy++; if (freeGB() < 6) await nap(1500); });      // one after the other through the gate, a moment for the last one to fill its memory
const run = async (f, ...a) => { for (let i = 0; ; i++) { await turn(); const r = await once(f, a); busy--; if (!r.killed || i > 3) return r; await nap(3000); } };
const CHECK = run('check.mjs'), LAND = run('landtest.mjs'), HILL = run('uptest.mjs'), CAVES = run('cellarcheck.mjs'), SIGHTS = run('sighttest.mjs'), SPEEDS = run('speedtest.mjs'), WALKS = [0, 1].map(k => run('walk.mjs', `${k}/2`)), UPPER = [run('upcheck.mjs', 'geo'), ...[0, 1].map(k => run('upcheck.mjs', `${k}/2`))];      // the upper floors: designed, built and every stair climbed

const t0 = performance.now(), T = buildTown(THREE), ms = performance.now() - t0;
// the light of the lamps (lampfield.mjs): streets and fronts lit, houses and yards behind them dark, every lamp's place covered
{ const L = lampList({ ...P, LAMPS: [...P.LAMPS, ...GATE_LAMPS, ...VLAMPS, MLAMP, FLAMP] }, T), { V } = bakeLamps(P, T, L), at = (n, p, f, a, b) => { const v = lampLight(V, p, f); if (!(v >= a && v <= b)) fail('lamplight', n, v.toFixed(3), 'not within', a, b); }, up = [0, 1, 0];
  if (V.some(v => !(Math.abs(v) < 60))) fail('lamplight: a number out of bounds');
  for (const l of L) if (!ZONES.some(Z => l.p[0] > Z.x0 + 2 && l.p[0] < Z.x0 + Z.nx - 2 && l.p[2] > Z.z0 + 2 && l.p[2] < Z.z0 + Z.nz - 2 && l.p[1] > Z.y0 && l.p[1] < Z.y0 + 19.6)) fail('a lamp outside the lamp field', l.p);
  at('under the quay lamps', [28, 0, 10], up, 1.2, 3); at('the middle of the quay', [30, 0, 15], up, 0.3, 1.2); at('a front on the quay', [30, 1.5, 20.9], [0, 0, -1], 0.2, 1.2); at('the same front under the roof', [30, 9, 20.9], [0, 0, -1], 0, 0.2);
  at('a yard behind the houses', [60, 0, 35], up, 0, 0.05); at('inside a house', [30, 1, 26], up, 0, 0.05); at('the Moulin gate', [-78, 0, 94], up, 0.4, 3); at('Porche Ouest', [-14, 0, 52], up, 0.3, 3); at('the wharf arch', [0, -3.2, 6.8], up, 0.4, 5);
  at('the hotel\'s roof terrace', [7.9, 13.4, -30.6], up, 0.1, 3);
  { const G = T.shopFronts.map(f => shopLamps(P, f)), { own } = bakeLamps(P, T, L, G); own.forEach((o, n) => { const f = T.shopFronts[n], m = [0, 2].map(k => (f.a[k] + f.b[k]) / 2); let best = 0, back = 0;      // every shop lights its own stretch of street, and nothing behind its front
      for (let i = 0; i < o.length; i += 5) { const q = o[i] / 4, x = q % 252 - 126 + 0.5, z = Math.floor(q / (252 * 14)) - 128 + 0.5, d = (x - m[0]) * f.n[0] + (z - m[1]) * f.n[2]; if (d > 0.5) best = Math.max(best, o[i + 4]); else if (d < -2) back = Math.max(back, o[i + 4]); }
      if (!(best > 0.15 && best < 6) || back > 0.02) fail('a shop window\'s light', f.shop, best.toFixed(2), back.toFixed(2)); if (o.length > 5 * 9000) fail('a shop window lights too much', f.shop, o.length / 5); }); }
  at('the mill yard', [-150, 0, 22], up, 0.3, 3); at('the farm yard', [156, 3.72, 180], up, 0.3, 3); at('Haut-Val', [-540, 49, -400], up, 0.3, 3); }
const byMat = new Map(); let draws = 0;
// the square's lamps stand clear of the benches, and no lamp, bench or tree on another
{ const B = P.BENCHES.filter(b => b.park), near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); for (const l of P.LAMPS.filter(q => q.kind === 'square')) { for (const b of B) if (near(l.p, b.p) < 1.4 || (Math.abs((l.p[0] - b.p[0]) * b.face[1] - (l.p[1] - b.p[1]) * b.face[0]) < 0.6 && ((l.p[0] - b.p[0]) * b.face[0] + (l.p[1] - b.p[1]) * b.face[1]) > 0 && near(l.p, b.p) < 2.5)) fail('lamp in front of a bench', l.p, b.p); for (const t of P.TREES) if (near(l.p, t.p) < 1.3) fail('lamp against a tree', l.p, t.p); } }
for (const b of T.parts.values()) {
  draws++;
  if (b.p.some(v => !Number.isFinite(v)) || b.u.some(v => !Number.isFinite(v)) || b.n.some(v => !Number.isFinite(v))) fail('NaN in', b.mat, b.chunk);
  if (b.p.length / 3 !== b.u.length / 2 || b.p.length !== b.c.length || b.p.length !== b.n.length) fail('attribute sizes differ', b.mat, b.chunk);
  byMat.set(b.mat, (byMat.get(b.mat) || 0) + b.p.length / 9);
}
// every bucket must name a material tex.mjs makes (an unknown name draws as three's unlit white default)
{ const src = (await import('node:fs')).readFileSync(new URL('tex.mjs', import.meta.url), 'utf8');
  for (const m of byMat.keys()) if (!new RegExp(`['"]${m}['"]|M\\.${m}\\b`).test(src)) fail('no material for bucket', m); }
console.log(`build ${ms.toFixed(0)} ms, ${(T.tris / 1000).toFixed(1)}k triangles in ${draws} buckets (material x chunk)`);
console.log('  ' + [...byMat].map(([m, n]) => `${m} ${(n / 1000).toFixed(1)}k`).join(' · '));
const kinds = {}; for (const c of T.colliders) kinds[c.t] = (kinds[c.t] || 0) + 1;
console.log(`colliders: ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')}`);
for (const c of T.colliders) {
  const nums = c.t === 'mesh' ? [...c.v] : [...c.c, ...(c.h || []), c.r ?? 0, c.hh ?? 0, c.yaw ?? 0];
  if (nums.some(v => !Number.isFinite(v))) fail('NaN collider', c.tag);
  if (c.t === 'box' && c.h.some(v => v <= 0)) fail('empty box collider', c.tag, c.h);
  if (c.t === 'mesh' && c.i.some(k => k >= c.v.length / 3)) fail('mesh index out of range', c.tag);
}
// budget: the whole town drawn must stay well inside a Quest frame; interiors are counted apart (seen only up close)
const hill = [...T.parts.values()].filter(b => b.chunk === 'castle' || b.chunk === 'haut-val'), hillTris = hill.reduce((a, b) => a + b.p.length / 9, 0);   // the ruin and the wine village: never drawn together with the town or each other (uplands.mjs), their own budget (56k: the village church and two houses are real shells with framed gables, open to walk in)
const mill = [...T.parts.values()].filter(b => b.chunk === 'moulin'), millTris = mill.reduce((a, b) => a + b.p.length / 9, 0);   // the water mill outside the west wall: its own chunk, culled with the wall between
const farm = [...T.parts.values()].filter(b => b.chunk === 'ferme'), orat = [...T.parts.values()].filter(b => b.chunk === 'oratoire'), oratTris = orat.reduce((a, b) => a + b.p.length / 9, 0), farmTris = farm.reduce((a, b) => a + b.p.length / 9, 0);   // the farm outside the south-east gate, the same
const inner = [...T.parts.values()].filter(b => String(b.chunk).startsWith('in:')), innerTris = inner.reduce((a, b) => a + b.p.length / 9, 0);
console.log(`interiors: ${T.interiors.length}, ${inner.length} buckets, ${(innerTris / 1000).toFixed(1)}k triangles`);
if (oratTris > 5000 || orat.length > 8) fail('the oratory over budget', oratTris, orat.length); if (draws - orat.length - inner.length - hill.length - mill.length - farm.length > 148) fail('too many draw buckets', draws - orat.length - inner.length - hill.length - mill.length - farm.length); if (hillTris > 58500 || hill.length > 20) fail('castle and village over budget', hillTris, hill.length);     // the whole town (148: one-block stone and the church's oak door, one bucket each); a view draws fewer (Quest budget ~150 calls)
// 232k: window surrounds, quoins and gable stones give the town blocks four different fronts; 238k: and the corner blocks are dressed on their street sides too
if (T.tris - innerTris - hillTris - millTris - farmTris - oratTris > 238000) fail('too many triangles', T.tris - innerTris - hillTris - millTris - farmTris); console.log(`farm: ${farm.length} buckets, ${farmTris} triangles, inside ${inner.filter(b => b.chunk === 'in:grange').reduce((a, b) => a + b.p.length / 9, 0)}`); if (farmTris > 28500 || farm.length > 13) fail('farm over budget', farmTris, farm.length); if (millTris > 14000 || mill.length > 10) fail('water mill over budget', millTris, mill.length);   // 200k + the 80 flats' see-through ground floors (real glass and bars, step 23)
for (const I of T.interiors) { const bs = inner.filter(b => b.chunk === 'in:' + I.id), t = bs.reduce((a, b) => a + b.p.length / 9, 0); if (bs.length > 10 || t > (I.church ? 46000 : 29000)) fail('interior over budget', I.id, bs.length, t); }
for (const id of ['cafe', 'brasserie', 'coiffeur', 'mode', 'opticien', 'grandval', 'cercle']) { const I = T.interiors.find(i => i.id === id); if (!inner.some(b => b.chunk === 'in:' + id && b.mat === 'i_mirror') || !(I?.mirror?.B.length > 2)) fail('a mirror with no room in it (mirror.mjs)', id); }
for (const n of [...P.DOORS, ...Object.values(P.SHOPS)].map(o => o.title ?? o.name)) if (/\b(Cafe|Eglise|Ecole|Musee|Epicerie|Creperie|Patisserie|Cinema|Antiquites|Bibliotheque|Petrin|Marche)\b/.test(n)) fail('a French name without its accents', n);
for (const b of P.BENCHES) for (const d of P.DOORS) if (d.p && !(b.y > 1)) { const dx = b.p[0] - d.p[0], dz = b.p[1] - d.p[1], o = dx * d.n[0] + dz * d.n[1], s = Math.abs(dx * d.n[1] - dz * d.n[0]); if (o > 0 && o < 2.4 && s < 1.2) fail('a bench before a door', d.id, b.p); }
if (T.interiors.filter(I => !I.church && I.id !== 'moulin' && !T.village.interiors.includes(I)).length !== P.INTERIORS.length || !T.village.interiors.length) fail('interior not built (no shopfront found)', P.INTERIORS.map(i => i.id));
// street trees: every kind is drawn with leaves and in variants (index.html); no bare or unknown kinds
// paving: no two kinds drawn over each other at street level (setts flickered through the courts' flags), sheds and swings stand on free grass
{ const G = new Map(), C = 0.5, bad2 = new Set(); for (const B of T.parts.values()) { if (!['setts', 'flags', 'grass', 'garden'].includes(B.mat)) continue; const p = B.p; if (!p) continue;
    for (let i = 0; i < p.length; i += 9) { if (Math.abs(p[i + 1]) + Math.abs(p[i + 4]) + Math.abs(p[i + 7]) > 1e-4 || Math.abs(p[i]) > 111 || Math.abs(p[i + 2]) > 118) continue; const e = (a, b, x, z) => (p[i + b] - p[i + a]) * (z - p[i + a + 2]) - (x - p[i + a]) * (p[i + b + 2] - p[i + a + 2]);
      const xs = [p[i], p[i + 3], p[i + 6]], zs = [p[i + 2], p[i + 5], p[i + 8]]; for (let x = Math.floor(Math.min(...xs) / C) * C + 0.27; x < Math.max(...xs); x += C) for (let z = Math.floor(Math.min(...zs) / C) * C + 0.23; z < Math.max(...zs); z += C) { const q = [e(0, 3, x, z), e(3, 6, x, z), e(6, 0, x, z)]; if (!(q.every(v => v > 0) || q.every(v => v < 0))) continue; const k = Math.round(x * 100) + ',' + Math.round(z * 100), o = G.get(k); if (o && o !== B.mat) bad2.add(Math.round(x) + ',' + Math.round(z) + ' ' + o + '/' + B.mat); G.set(k, B.mat); } } }
  if (bad2.size) fail('paving over paving', bad2.size, [...bad2].slice(0, 5));
  // back doors (lanes.mjs): most yards have one, none over a ground-floor window
  if (T.lanes.backs.length < 50) fail('back doors', T.lanes.backs.length); for (const b of T.lanes.backs) for (const w of T.windows) { const y = w.q.map(q => q[1]); if (Math.min(...y) < 2 && Math.hypot((w.q[0][0] + w.q[2][0]) / 2 - b[0], (w.q[0][2] + w.q[2][2]) / 2 - b[1]) < 0.62) fail('a back door over a window', b); }
  for (const d of T.houseDoors) { const m = (d.s0 + d.s1) / 2, c = [d.o[0] + d.r[0] * m, d.o[1] + d.r[1] * m]; for (const l of P.LAMPS) { const x = l.p[0] - c[0], z = l.p[1] - c[1], o = x * d.n[0] + z * d.n[1]; if (l.kind !== 'console' && Math.abs(x * d.r[0] + z * d.r[1]) < 0.9 && o > 0 && o < 2.4) fail('a lamp stands in front of a door', d.id, l.p); } }
  for (const d of P.DOORS) if (d.p && d.n) for (const [what, L] of [['bike stand', P.BIKE_STANDS], ['bench', P.BENCHES], ['tree', P.TREES], ['bin', P.BINS]]) for (const b of L) { if (Math.abs((b.y ?? 0) - (d.y ?? 0)) > 1.5) continue; const x = b.p[0] - d.p[0], z = b.p[1] - d.p[1], o = x * d.n[0] + z * d.n[1]; if (what === 'tree' && o > 2.2) continue; if (Math.abs(x * d.n[1] - z * d.n[0]) < 0.9 && o > 0 && o < 2.6) fail('a ' + what + ' stands in front of a shop door', d.id, b.p); }
  if (T.lanes.yards < 25 || T.lanes.sheds < 8) fail('the yards behind the houses are bare', T.lanes.yards, T.lanes.sheds);
  for (const [i, q] of T.lanes.items.entries()) for (const o of T.lanes.items.slice(i + 1)) if (Math.hypot(q.x - o.x, q.z - o.z) < q.r + o.r - 0.05) fail('things in a yard stand in each other', q.kind, o.kind, q.x, q.z); }
{ const kinds = new Set(P.TREES.map(t => t.kind)); for (const k of kinds) if (!['plane', 'lime', 'pine', 'chestnut', 'oak', 'apple'].includes(k)) fail('tree kind without leaves or variants', k); }
// the valley (valley.mjs): drawn whole from every view; its own budget, no NaN
{ const { buildValley } = await import('./valley.mjs'), V = buildValley(P);
  console.log(`valley: ${(V.tris / 1000).toFixed(1)}k triangles, ` + Object.entries(V.inst).map(([k, v]) => `${k} ${v.length}`).join(', '));
  // (75k: the 283 trees you walk up to outside the walls have real crowns)
  if (V.tris > 90000) fail('valley over budget', V.tris);
  // the far roads lie on the ground where you can walk up to them (past Haut-Val's barrier one hung 1.5 m in the air)
  { const { upGroundY, upDist } = await import('./upland.mjs'), p = V.hills.p; let n = 0; for (let i = 0; i < p.length; i += 3) { if (p[i] > -640 || p[i] < -700 || p[i + 2] < -412 || p[i + 2] > -380 || upDist(p[i], p[i + 2]) > 8) continue; const y = upGroundY(p[i], p[i + 2]); if (y !== null && y !== undefined && p[i + 1] - y > 0.7) n++; } if (n) fail('a far road hangs over the ground at Haut-Val', n); }
  for (const o of [V.hills, V.vines, V.mesh, V.castle, V.hv]) if (o.p.some(v => !Number.isFinite(v)) || o.c.some(v => !Number.isFinite(v))) fail('NaN in the valley');
  for (const l of Object.values(V.inst)) for (const e of l) if (e.some(v => !Number.isFinite(v))) fail('NaN in a valley instance');
  console.log(`valley: ${V.wins.length / 6} lit windows`); if (V.wins.length + V.hvWins.length < 6 * 150 || V.wins.some(v => !Number.isFinite(v))) fail('valley windows'); }
// every wall triangle on a building's outer face faces out of its plot (reveals, glass and recesses are deeper in)
let inward = 0;
for (const b of T.parts.values()) {
  if (!['brick', 'plaster', 'stone', 'sandstone', 'roof', 'kit', 'wood'].includes(b.mat)) continue;
  for (let i = 0; i < b.p.length; i += 9) {
    if (b.mat === 'roof') { if (b.n[i + 1] < -0.3 && !(b.n[i + 1] < -0.99 && (b.chunk === 'castle' || b.chunk === 'haut-val'))) inward++; continue; }   // (the hill's porch roofs are slabs you see from under)
          // roof slopes face up (edge boards are vertical)
    const cx = (b.p[i] + b.p[i + 3] + b.p[i + 6]) / 3, cy = (b.p[i + 1] + b.p[i + 4] + b.p[i + 7]) / 3, cz = (b.p[i + 2] + b.p[i + 5] + b.p[i + 8]) / 3;
    if (cy < 0.5 || Math.abs(b.n[i + 1]) > 0.99) continue;
    const hosts = T.plots.filter(p => P.inObb(p, cx, cz, 0.05));       // a shared wall belongs to either neighbour
    if (!hosts.length || hosts.some(p => p.church || p.lm?.oriel || p.lm?.turret || p.lm?.towers || p.lm?.waterArch)) continue;
    const bad = p => {
      const dx = cx - p.cx, dz = cz - p.cz, du = dx * p.ux + dz * p.uz, dn = -dx * p.uz + dz * p.ux;
      const faces = [[p.hw - du, p.ux, p.uz], [p.hw + du, -p.ux, -p.uz], [p.hd - dn, -p.uz, p.ux], [p.hd + dn, p.uz, -p.ux]].sort((a, b) => a[0] - b[0]);
      const [dist, fx, fz] = faces[0], dot = b.n[i] * fx + b.n[i + 2] * fz;
      return dist < 0.04 && Math.abs(dot) > 0.9 && dot < 0;
    };
    if (hosts.every(bad)) inward++;
  }
}
if (inward) fail('building faces facing inward', inward);
// PS1 props: on the ground they stand on, out of the buildings, clear of the doors' swing (1 m in front)
for (const e of P.PROPS) {
  if (e.wall) continue;
  const h = P.PROP_BOX[e.m], c = Math.cos(e.yaw || 0), s = Math.sin(e.yaw || 0);
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => [e.p[0] + a * h[0] * c + b * h[2] * s, e.p[1] - a * h[0] * s + b * h[2] * c]);
  if (pts.some(([x, z]) => T.plots.some(p => P.inObb(p, x, z, -0.02)))) fail('prop inside a building', e.m, e.p);
  for (const d of T.doors || []) { const dp = d.p || d; if (!dp || dp.length < 2) continue;
    if ((e.y ?? 0) > -1 !== ((d.level || 'street') === 'street')) continue;
    if (pts.some(([x, z]) => Math.hypot(x - dp[0], z - dp[1]) < 0.75)) fail('prop in front of a door', e.m, e.p, d.id); }
}
// the street furniture (street-plan.mjs): clear of doors, benches, stairs, stalls, walls and each other; plates on blank wall
{ const { streetIssues } = await import('./street-plan.mjs'), bad = streetIssues(P, T), S = T.street; for (const b of bad) fail('street furniture', ...b);
  if (S.colliders.some(c => !c.thin)) fail('street furniture collider without thin: leaves would lie on its top (groundAt)');
  console.log(`street: ${S.bollards.length} bollards, ${S.posts.length} sign posts, ${S.walls.length} wall signs, ${S.hydrants.length} hydrants, ${S.covers.length} flush covers, ${S.grates.length} tree grates, ${S.pits.length} pits, ${S.guards.length} guards, ${S.corners.length} corner stones`); }
testFauna(THREE, P, T, fail);
{ const RAPIER = (await import('../cqc/vendor/rapier/rapier.es.js')).default; await RAPIER.init(); testBodies(THREE, RAPIER, P, fail); }
testLeaves(fail, P); testRolls(fail, THREE);
// light and thin plates on the ground lie on real height: a sloped polygon offset pulls them over the wheels standing in them
{ const { readFileSync } = await import('node:fs'); for (const [f, re] of [['nightlights.mjs', /polygonOffsetFactor/], ['street.mjs', /polygonOffsetFactor: -/], ['litter.mjs', /polygonOffsetFactor: -/], ['puddles.mjs', /polygonOffsetFactor: -/], ['leaves.mjs', /polygonOffsetFactor: -/]]) if (re.test(readFileSync(new URL(f, import.meta.url), 'utf8'))) fail('a ground sheet with a sloped polygon offset', f); }
// the facades' life (facade-plan.mjs, bikes.mjs): pots on their sills, washing on its rack, and every bicycle really leaning:
// front and back touching the wall, both tyres on the ground, inside the box its collider and the plan give it
{ const { facadeIssues } = await import('./facade-plan.mjs'), { buildRide, lean, rideMatrix } = await import('./bikes.mjs'), bad = facadeIssues(P, T), L = T.facade; for (const b of bad) fail('facade', ...b);
  if (L.colliders.some(c => !c.thin)) fail('facade collider without thin: leaves would lie on its top (groundAt)');
  let tris = 0; const v = new THREE.Vector3();
  L.bikes.forEach((q, i) => { const R = buildRide(THREE, { ...q.bike, turn: q.dir }, i + 1), l = lean(THREE, R, q.dir, { plinth: q.plinth, top: q.top }), M = rideMatrix(THREE, q, l); let d0 = 1e9, d1 = -1e9, m = 0, y0 = 1e9;
    if (Math.abs(l.front) > 0.005 || Math.abs(l.back) > 0.005 || l.tyres.some(y => Math.abs(y) > 0.004)) fail('bicycle not leaning on its wall', q.id, q.t, l.front.toFixed(3), l.back.toFixed(3), l.tyres.map(y => y.toFixed(3)).join(' '));
    for (const p of R.parts) { const a = p.g.attributes.position; tris += a.count / 3; for (let k = 0; k < a.count; k++) { v.fromBufferAttribute(a, k).applyMatrix4(M); const x = v.x - q.F.o[0], z = v.z - q.F.o[1], d = x * q.F.n[0] + z * q.F.n[1]; if (v.y - q.y < q.top) d0 = Math.min(d0, d); d1 = Math.max(d1, d); y0 = Math.min(y0, v.y - q.y); m = Math.max(m, Math.abs(x * q.F.r[0] + z * q.F.r[1] - q.s)); } }
    if (!(d0 > -0.001) || !(d1 < q.dep + 0.16) || !(m < q.hl + 0.06) || !(y0 > -0.004)) fail('bicycle out of its place', q.id, q.t, d0.toFixed(3), d1.toFixed(3), m.toFixed(2), y0.toFixed(3)); });
  if (L.bikes.length < 16 || L.racks.length < 60 || L.mats.length < 40 || tris > 45000) fail('facade counts', L.bikes.length, L.racks.length, L.mats.length, tris);
  console.log(`facades: ${L.racks.length} with washing, ${L.sills.reduce((a, q) => a + q.pots.length, 0)} pots on ${L.sills.length} sills, ${L.boxes.length} planters, ${L.balcony.length} balcony things, ${L.bikes.length} bicycles and scooters (${tris} triangles), ${L.prams.length} pushchairs, ${L.mats.length} mats, ${L.scrapers.length} scrapers`); }
console.log(`props: ${P.PROPS.length} placed (${P.PROPS.filter(e => !e.wall).length} with colliders)`);
// rain: the calendar is the same every time, Friday starts dry, October is neither a desert nor a flood; no strobing; the
// ground's water rises, drains and stays in bounds; puddles only on open paving, streams never through a house
{ const C = await import('./climate.mjs'), R = await import('./runoff.mjs'), a = {}, b = {}; let days = 0, th = 0, SD = 12;
  for (let s = 1; s <= SD; s++) { for (let m = 0; m < 16 * 60; m += 10) if (C.auto(s, m, a).I > 0) { fail('rain on the first day before four', s, m); break; }
    for (let d = 0; d < 30; d++) { let wet = 0, t = 0; for (let m = 0; m < 1440; m += 10) { C.auto(s, d * 1440 + m, a); C.auto(s, d * 1440 + m, b); for (const k of ['I', 'over', 'storm', 'wind', 'cell', 'gone']) { if (!(a[k] >= 0 && a[k] <= 1.001)) fail('weather out of range', k, a[k]); if (a[k] !== b[k]) fail('weather not repeatable', k); }
        if (a.I > 0.02) { wet = 1; if (a.over < 0.6) fail('rain from a clear sky', s, d, m); } if (a.storm > 0.3) t = 1; } days += wet; th += t; } }
  if (days / SD < 8 || days / SD > 19 || th / SD > 3) fail('October rain days', days / SD, th / SD);
  const S = C.makeStrikes(41); let gap = 1e9, last = -1e9, n = 0, up = 0, prev = 0; for (let i = 0; i < 60 * 1800; i++) { S.step(1 / 60, 1); if (S.k > 0.05 && prev <= 0.05) { gap = Math.min(gap, i / 60 - last); last = i / 60; n++; } if (S.k < prev) up = 0; else if (S.k > prev && up < 0) up = 1; prev = S.k; if (!(S.k >= 0 && S.k <= 1.2)) fail('flash strength', S.k); }
  if (gap < 3) fail('lightning strobes', gap);
  const g = { wet: 0, pud: 0 }; for (let i = 0; i < 90; i++) C.stepGround(g, 0.9, 1); const full = g.pud; if (full < 0.6 || full > 1 || g.wet < 0.95) fail('a downpour fills the puddles', g); for (let i = 0; i < 60 * 20; i++) C.stepGround(g, 0, 1, 0.6); if (g.pud > 0.05 || g.wet > 0.05) fail('puddles drain and dry', g);
  const L = R.lowSpots(P, T.surf, T.plots); let hit = 0; for (let j = 0; j < L.H; j++) for (let i = 0; i < L.W; i++) if (L.data[(j * L.W + i) * 4]) { const x = L.X0 + (i + 0.5) * L.C, z = L.Z0 + (j + 0.5) * L.C; if (T.plots.some(p => P.inObb(p, x, z, -0.3))) hit++; }
  if (hit) fail('puddles inside buildings', hit); if (L.low / L.paved > 0.25) fail('the town floods', L.low / L.paved);
  if (L.at(-23, -48, 1) > 0.5 || L.at(-14, 52, 1) > 0.5 || L.at(0, 6.8, 2) > 0.5 || L.at(-4, -52, 1) < 0.9) fail('what is under cover');   // the passages and the bridge arches dry, the square open
  const runs = R.gutterRuns(P, T.surf, T.plots, [{ x: -100.7, z: -17, yaw: Math.PI / 2, y: 0 }, { x: -80, z: -17, yaw: Math.PI / 2, y: 0 }]); for (const r of runs) for (let s = 0; s <= r.L; s += 0.5) if (T.plots.some(p => P.inObb(p, r.x + r.dx * s, r.z + r.dz * s, -0.02))) fail('a gutter stream through a house', r);
  // the waterways: from every downpipe to a drain, never through a house or up a slope, and no drain drowned
  { const N0 = await import('./waterways.mjs'), gr = [...[-1, 1].flatMap(s => [-100, -80, -61, -41, -19, 2, 23, 46, 64, 86].map(x => ({ x, z: 17 * s, y: 0, yaw: Math.PI / 2 }))), ...[-1, 1].flatMap(s => [[76, 48], [-79, 55], [76, 74], [-76, 76], [30, 74], [-50, 74], [-4.4, 46], [4.4, 46]].map(([x, z]) => ({ x, z, y: 0, yaw: 0 })).slice(s < 0 ? 0 : 8)), { x: -40, z: -82, y: P.terrainY(-40, -82), yaw: 0 }, { x: -78, z: -45, y: P.terrainY(-78, -45), yaw: 0 }, ...P.SQUARE_DRAINS.map(([x, z]) => ({ x, z, y: P.terrainY(x, z), yaw: 0, sq: true }))];
    const L2 = R.lowSpots(P, T.surf, T.plots, gr.map(g => [g.x, g.z])), W2 = N0.network(P, T.surf, T.plots, gr, [], R.gutterRuns(P, T.surf, T.plots, gr.filter(g => !g.sq)), L2); let m = 0, most = 0, wall = 0, rise = 0, loose = 0; const ends = W2.paths.map(q => q.p);
    for (const p of ends) { m += p[0][2] - p[p.length - 1][2]; for (let i = 0; i < p.length; i++) { if (!Number.isFinite(p[i][0] + p[i][1] + p[i][2] + p[i][3])) fail('a waterway of NaN'); if (T.plots.some(q => !(q.under > 0) && P.inObb(q, p[i][0], p[i][1], -0.12))) wall++; if (i && P.terrainY(p[i][0], p[i][1]) - P.terrainY(p[i - 1][0], p[i - 1][1]) > 0.05) rise++; }
      const e = p[p.length - 1]; if (e[2] > 0.01 && !ends.some(q => q !== p && q.some(v => Math.hypot(v[0] - e[0], v[1] - e[1]) < 0.6))) loose++; }
    for (const g of gr) most = Math.max(most, W2.Q[W2.cell(g.x, g.z)]);
    if (wall || rise || loose) fail('waterways through walls, uphill or ending nowhere', wall, rise, loose); if (m < 1200 || m > 5000 || most > 1800) fail('waterways: metres, busiest drain', m, most);
    const O = N0.outfalls(P, gr); if (O.length < 12 || O.some(o => P.BRIDGES.some(b => Math.abs(b.x - o.x) < b.w / 2 + 0.3))) fail('outfalls', O.length); console.log(`waterways: ${ends.length} threads, ${m.toFixed(0)} m, busiest drain ${most.toFixed(0)} m2, ${O.length} outfalls`); }
  console.log(`rain: ${(days / SD).toFixed(1)} wet days and ${(th / SD).toFixed(1)} thunderstorms a month, flashes ${gap.toFixed(1)} s apart at least (${n} in half an hour), ${(L.low * L.C * L.C).toFixed(0)} m2 of low spots, ${runs.length} test streams`); }
// open boats: a depth lid over the water inside the hull (or the canal and its rain rings show through the floor), its rim
// inside the planking; every small roof outside the town mesh is tagged for the rain's roof map
{ const { buildBoat } = await import('./boats.mjs'), { readFileSync } = await import('node:fs');
  for (const B of P.BOATS) { const g = buildBoat(THREE, B), open = ['row', 'skiff', 'launch'].includes(B.kind); if (open !== !!g.well) { fail('boat lid', B.kind); continue; } if (!open) continue;
    g.well.computeBoundingBox(); g.hull.computeBoundingBox(); const w = g.well.boundingBox, h = g.hull.boundingBox; if (!(w.max.y > 0.04 && w.max.y < g.F - 0.2) || w.max.z > B.beam / 2 || w.max.z < B.beam / 2 - 0.12 || w.min.x < h.min.x || w.max.x > h.max.x || w.max.x - w.min.x < B.len * 0.85) fail('boat lid does not fit', B.kind, w); }
  for (const B of [...P.BOATS, { kind: 'cruiser', len: 9.3, beam: 3 }]) { const g = buildBoat(THREE, B), a = g.hull.attributes.position.array, n = a.length / 9; if (a.some(v => !Number.isFinite(v)) || n > 7000) fail('boat hull', B.kind, n); }
  // the wharf lamps hang on the quay walls, clear of doors, lifebuoys and the stairs; the parapets run between the openings only
  for (const l of P.WHARF_LAMPS) { if (l.n[1] || l.n[0]) continue; const s = Math.sign(l.p[2]), x = l.p[0]; if (P.PROPS.some(q => q.m === 'lifebuoy' && Math.sign(q.p[1]) === s && Math.abs(q.p[0] - x) < 0.7) || P.STAIRS.some(t => t.side === s && x > t.xs - P.STAIR.w && x < t.xs + P.stairRun() + 0.3) || P.DOORS.some(d => d.level === 'wharf' && Math.sign(d.p[1]) === s && Math.abs(d.p[0] - x) < 0.9)) fail('a wharf lamp hangs in the way at', l.p); }
  for (const s of [-1, 1]) if (P.parapetRuns(s).length !== 7 || P.parapetRuns(s).some(([a, b]) => b <= a || P.BRIDGES.some(q => a < q.x && b > q.x))) fail('quay parapets do not stop at the bridges and stairs');
  if (P.copingAt(20.6, 8.7, 1.2) !== P.CANAL.parapetH || P.copingAt(20.6, 9.5, 0) !== 0 || Math.abs(P.copingAt(P.BRIDGES[1].x + P.BRIDGES[1].w / 2 - 0.1, 0, 1.6) - 1.3) > 0.01) fail('things on the canal parapets do not lie on the coping');
  for (const f of ['bookbox.mjs', 'clutter.mjs', 'dogs.mjs', 'furniture.mjs', 'index.html']) if (!readFileSync(new URL(f, import.meta.url), 'utf8').includes('userData.cover')) fail('rain falls through a roof of', f); }
// the valley's air goes over the lit colour (air.mjs; under the light the October woods looked snowed on), and what follows you about
// (rain, snow, blades of grass, your shadow) is never put away with the town when you look at it from the hill (fartown.mjs)
{ const R = f => readFileSync(new URL(f, import.meta.url), 'utf8'); for (const f of ['./weather.mjs', './outside.mjs']) if (!/#include <opaque_fragment>\\n gl_FragColor\.rgb = airC\(/.test(R(f))) fail(`${f}: the valley's air is no longer laid over the lit colour`);
  if (!/const small = [^\n]*m\.frustumCulled/.test(R('./fartown.mjs'))) fail('fartown.mjs: rain, grass and snow would vanish on the hill'); }
// the far hills and the storm deck fade to one colour (stormsky.mjs STORM_AIR), by depth like the town's fog: otherwise the castle
// hill is cut out pale against the dark cloud, and the fields outside the walls stop in a line
{ const { readFileSync } = await import('node:fs'), W = readFileSync(new URL('weather.mjs', import.meta.url), 'utf8'), S = readFileSync(new URL('stormsky.mjs', import.meta.url), 'utf8');
  if (!W.includes('uVC * stormAir(') || !W.includes('uVR.y, vViewPosition.z)') || !S.includes('STORM_AIR + `') || !S.includes('uAir * stormTone(d)') || !S.includes('mistAir(d))')) fail('the hills and the storm sky no longer share their air'); }
testGoods(THREE, P, T, fail);
{ const { makeHeaps, loaves } = await import('./squares.mjs'), v = new THREE.Vector3(), m = new THREE.Matrix4();                 // the market's crates: pieces stay in their crate, none lost in the air, every shape
  const base = [0, 1, 2, 3, 4, 5, 6].map(sh => ['#806040', '#a08060', [3.4, 2, 5, 1.6, 5.6, 1.6, 3.8][sh], sh]), H = makeHeaps(THREE, { add() {} }, base.map((_, gi) => ({ gi, fr: gi === 6, m4: new THREE.Matrix4(), s: gi })), base), n0 = H.im.count;
  if (n0 < 150 || n0 > 900) fail('market heaps', n0); for (let i = 0; i < n0; i++) { H.im.getMatrixAt(i, m); v.setFromMatrixPosition(m); if (!(Math.abs(v.x) < 0.27 && Math.abs(v.z) < 0.19 && v.y > 0.19 && v.y < 0.34)) { fail('a piece out of its crate', v.toArray()); break; } }
  H.show(true, false); if (H.im.count <= n0) fail('the pumpkin stall\'s front crates stay empty out of season'); for (let k = 0; k < 4; k++) for (const g of loaves(THREE, k, 3)) { g.computeBoundingBox(); const b = g.boundingBox; if (Math.max(-b.min.x, b.max.x) > 0.36 || Math.max(-b.min.z, b.max.z) > 0.24 || b.min.y < -0.01) fail('a loaf over the edge', k, b); } }
(await import('./errandtest.mjs')).testErrands(P, T, fail);
(await import('./seasontest.mjs')).testSeasons(P, fail);
(await import('./wintertest.mjs')).testWinter(P, T, fail);
(await import('./feasttest.mjs')).testFeasts(P, T, fail);
for (const I of T.interiors) if (I.obb) { const [ox, oz, rx, rz, nx, nz, s0, s1, d0, d1] = I.obb, at = (a, d) => P.inRoom(I, ox + rx * a - nx * d, oz + rz * a - nz * d);   // a slanted cottage's room ends at its walls, not at its box in the world
  const m = (s0 + s1) / 2; if (!at(m, (d0 + d1) / 2) || !at(s0 + 0.1, d1 - 0.1) || at(m, -0.6) || at(s1 + 0.6, d0 + 0.2)) fail('slanted room', I.id); }
testSeats(P, T, fail);
testWater(fail); testAngling(THREE, fail);
// walking: the game's own character controller over scripted routes (stairs, wharves, bridges, the lock, the hill)
for (const p of [CHECK, LAND, HILL, CAVES, SIGHTS, SPEEDS, ...WALKS, ...UPPER]) { const r = await p; process.stdout.write(r.out); if (r.bad) fail(r.f); }
{ // eggs: none in the dark of the year, two or three a day in the season, laid in the morning
  const { laid } = await import('./eggs.mjs'); for (let d = 0; d < 365; d++) { const L = laid(d, d + 1), n = L.length; if (d + 1 > 318 || d + 1 < 32 ? n : n < 1 || n > 3 || L.some(t => t < 420 || t > 780)) { fail('eggs', d + 1, L.join()); break; } }
}
{ // the farm's animals, two days of theirs: in their pens, never through each other, cows out by day and in their stalls by night, birds shut in at dusk, the flock keeps off you and together, food is found
  const { makeLife, BODY, COUNT } = await import('./fermelife.mjs'), { outH } = await import('./outland.mjs'), F = await import('./fermeplan.mjs'), gy = (x, z) => F.inBarn(x, z) ? F.Y0 + F.BARN.floor : F.inYard(x, z) ? F.Y0 : outH(x, z), L = makeLife({ gy }), E = { pos: { x: 0, y: 0, z: 0, v: 0 }, min: 380, sunset: 1140, sunrise: 440, night: 1, rain: 0, winter: false, warm: 1, foods: [], hand: null }, bad = new Set(), dt = 0.05;
  const run = (n, k = 0.5) => { for (let i = 0; i < n / dt; i++) { E.night = E.min > 1185 || E.min < 425 ? 1 : 0; const was = L.all.map(a => [a.x, a.z, a.hid]); L.update(dt, E); E.min += dt * k; L.all.forEach((a, q) => { if (!Number.isFinite(a.x + a.z + a.yaw + a.gy)) bad.add('NaN ' + a.k); if (!a.hid && !was[q][2] && !a.jump && Math.hypot(a.x - was[q][0], a.z - was[q][1]) > dt * 4.2) bad.add('jump ' + a.k + ' ' + a.st); const pen = L.rects[a.k].some(p => a.x > p[0] - 0.05 && a.x < p[2] + 0.05 && a.z > p[1] - 0.05 && a.z < p[3] + 0.05); if (!pen && !a.inside && !a.path && !a.hid && !a.homing && !a.ramp && !(a.leave > 0) && a.on === undefined && !a.jump) bad.add('out of its pen: ' + a.k + ' ' + a.st + ' ' + a.x.toFixed(1) + ' ' + a.z.toFixed(1)); });
    if (i % 20 === 0) for (const k2 in L.by) { const S = L.by[k2]; for (let a = 0; a < S.length; a++) for (let b = a + 1; b < S.length; b++) if (!S[a].hid && !S[b].hid && !S[a].ramp && !S[b].ramp && Math.hypot(S[a].x - S[b].x, S[a].z - S[b].z) < BODY[k2][0] * 1.1 && Math.abs(S[a].gy - S[b].gy) < 0.2) bad.add('inside each other: ' + k2 + ' ' + S[a].st + ' ' + S[b].st); } } };
  L.update(dt, E); run(20); if (L.by.cow.some(a => !a.inside)) bad.add('cows out at night'); E.min = 455; run(300); if (L.by.cow.some(a => a.inside)) bad.add('cows still in at ' + E.min); if (L.by.hen.some(a => a.hid) || L.by.goose.some(a => a.hid)) bad.add('birds still shut in'); run(200); E.pos.x = L.flock.x; E.pos.z = L.flock.z + 6; E.pos.y = gy(E.pos.x, E.pos.z); run(25); const near = Math.min(...L.by.sheep.map(a => Math.hypot(a.x - E.pos.x, a.z - E.pos.z))), wide = Math.max(...L.by.sheep.map(a => Math.hypot(a.x - L.flock.x, a.z - L.flock.z))); if (near < 3 || wide > 9) bad.add('flock ' + near + ' ' + wide);
  E.pos.x = 0; const c = L.by.cow[2], f = { kind: 'hay', x: c.x + 6, z: c.z + 3 }; let ate = 0; E.foods.push(f); for (let i = 0; i < 90 / dt && !ate; i++) { L.update(dt, E); if (L.eaten.includes(f)) ate = 1; } E.foods.length = 0; if (!ate) bad.add('hay left lying'); { const t = { ...F.TROUGH, pen: 'yard' }, g = { kind: 'bread', x: t.x + 0.1, z: t.z + 0.3, tr: t }; let got = 0; E.foods.push(g); for (let i = 0; i < 120 / dt && !got; i++) { L.update(dt, E); if (L.by.goose.some(a => Math.abs(a.x - t.x) < t.w / 2 && Math.abs(a.z - t.z) < t.l / 2)) bad.add('goose in the trough'); if (L.eaten.includes(g)) got = 1; } E.foods.length = 0; if (!got) bad.add('bread left in the trough'); } E.min = E.sunset - 60; run(420, 0.4); if (L.by.cow.some(a => !a.inside)) bad.add('cows not home: ' + L.by.cow.map(a => a.x.toFixed(0) + ',' + a.z.toFixed(0) + (a.path?.length ?? '')).join(' ')); if (L.by.hen.some(a => !a.hid) || L.by.goose.some(a => !a.hid)) bad.add('birds out after dark'); E.winter = true; E.min = 720; run(30); if (L.by.cow.some(a => !a.inside)) bad.add('cows out in winter');
  E.winter = false; E.rain = 0.6; E.min = 700; L.snap(E); run(60); if (L.by.goat.some(a => !a.inH)) bad.add('goats out in the rain'); E.rain = 0; E.min = 700; L.snap(E); E.pos.x = 92; E.pos.z = 146; L.fillRack(); run(40); if (L.by.sheep.filter(q => q.graze === 0.34 && Math.abs(q.z - F.RACK.z) < 1.3).length < 8) bad.add('sheep do not come to the filled rack');
  E.min = 1320; E.night = 1; L.snap(E); E.pos.x = F.STALLS[2].x; E.pos.z = 182.7; E.pos.y = F.Y0 + F.BARN.floor; E.hand = { kind: 'hay' }; run(6); if (!L.by.cow[2].reach || L.by.cow[0].reach) bad.add('a cow in her stall does not take hay over the manger'); E.hand = null; void COUNT; if (bad.size) fail('farm animals', [...bad].slice(0, 12));
}
{ // the water mill: runs up to its speed, runs down when the sluice is shut, ice holds it, and the gears drive the stones 16 times as fast
  const S = { fill: 0, g: 1, ice: 0, w: 0, a: 0 }, run = (n, o) => { Object.assign(S, o); for (let i = 0; i < n * 30; i++) stepWheel(S, 1 / 30); return S.w * 30 / Math.PI; };
  const slow = run(1, {}), full = run(40, {}), shut = run(40, { g: 0 }), again = run(40, { g: 1 }), ice = run(40, { ice: 1 }), t = train(1);
  if (slow > 1.5 || full < 6 || full > 9 || shut > 0.2 || again < 6 || ice > 0.01) fail('mill wheel', slow, full, shut, again, ice);
  if (Math.abs(Math.abs(t.nut) - 16) > 0.01) fail('mill gears', t.nut);
}
{ // shops: a name for every board over a shopfront, and nothing in a room (a palm's leaves) out through its front wall
  for (const f of T.fascias) if (!SHOPT[f.id]) fail('shopfront without a name', f.id);
  for (const I of T.interiors) { if (I.up || !SHOPT[I.id]) continue; const [ox, oz, nx, nz] = I.front; let out = 0;
    for (const b of T.parts.values()) if (b.chunk === 'in:' + I.id && b.mat !== 'glazing') for (let i = 0; i < b.p.length; i += 3) if ((b.p[i] - ox) * nx + (b.p[i + 2] - oz) * nz > (I.id === 'pharmacie' ? 1.6 : 0.12)) out++;
    if (out) fail('shop fittings through the front wall', I.id, out); }
}
{ // the homes' evenings (homelight.mjs): most living rooms lit at nine, not all, none in the small hours or by day
  const H = P.INTERIORS.filter(I => I.apt).map(I => I.id), n = (nk, m) => H.filter(id => lampAt(id, nk, m) > 0.5).length, a = n(1, 1250), b = n(1, 1390);
  if (a < H.length * 0.7 || a > H.length * 0.95 || b < 5 || b > H.length * 0.7 || n(1, 120) || n(0, 780)) fail('the homes\' evening lamps', H.length, a, b, n(1, 120), n(0, 780)); }
{ // nothing on the floor comes through a partition into the next room
  for (const I of P.INTERIORS) { const F = I.fit ?? []; for (const p of F) if (p.k === 'partition' && p.face[1] === 's') for (const r of F) { if (r === p || r.k === 'frame') continue; const sd = r.face[1] === 's', hs = (sd ? r.dp : r.w) / 2, hd = (sd ? r.w : r.dp) / 2;
    if (Math.min(r.s + hs - p.s + 0.06, p.s + 0.06 - r.s + hs) > 0.02 && Math.abs(r.d - p.d) < hd + p.w / 2 - 0.02) fail('through a partition', I.id, r.k, r.s); } } }
{ // the light: lifted for the picture, put back exactly, never dimmer than the lamps were
  const { makeLight } = await import('./light.mjs'); const sun = { intensity: 2.2 }, hemi = { intensity: 1.7 }, L = makeLight({ sun, hemi });
  for (let e = -40; e <= 66; e += 2) { L.apply(e); L.apply(e); const a = sun.intensity / 2.2, b = hemi.intensity / 1.7; if (a < 1 || a > 2 || b < 1.2 || b > 4) fail('the light at', e, a, b); L.undo(); L.undo(); if (sun.intensity !== 2.2 || hemi.intensity !== 1.7) fail('the light is not put back', e); } }
{ // the list of files the page asks for up front names every one (node preload.mjs writes it)
  const L = await import('./preload.mjs'), have = new Set(L.listed()), want = L.list(); if (want.length < 200) fail('preload list', want.length); for (const f of want) if (!have.has(f)) fail('not preloaded: run node preload.mjs', f); for (const f of have) if (!want.includes(f)) fail('preloaded for nothing: run node preload.mjs', f); }
console.log(bad ? `TESTS FAIL (${bad})` : 'TESTS OK');
process.exitCode = bad ? 1 : 0;
