// Cendrevoir test suite: node test.mjs  (layout checker, then the geometry and collider build)
import { execFile } from 'node:child_process';
import * as THREE from '../cqc/vendor/three/build/three.module.js';
import { buildTown } from './build.mjs';
import * as P from './plan.mjs';

let bad = 0; const fail = (...m) => { console.log('FAIL', ...m); bad++; };
// the layout checker and the walk routes run beside the build checks (three processes, the slowest sets the time)
const run = (f, ...a) => new Promise(r => execFile(process.execPath, [f, ...a], { cwd: new URL('.', import.meta.url), maxBuffer: 1 << 26 }, (e, out, err) => r({ f: [f, ...a].join(' '), bad: !!e, out: out + (e ? err : '') })));
const CHECK = run('check.mjs'), WALKS = [0, 1].map(k => run('walk.mjs', `${k}/2`));

const t0 = performance.now(), T = buildTown(THREE), ms = performance.now() - t0;
const byMat = new Map(); let draws = 0;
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
const inner = [...T.parts.values()].filter(b => String(b.chunk).startsWith('in:')), innerTris = inner.reduce((a, b) => a + b.p.length / 9, 0);
console.log(`interiors: ${T.interiors.length}, ${inner.length} buckets, ${(innerTris / 1000).toFixed(1)}k triangles`);
if (draws - inner.length > 140) fail('too many draw buckets', draws - inner.length);     // the whole town; a view draws fewer (Quest budget ~150 calls)
if (T.tris - innerTris > 225000) fail('too many triangles', T.tris - innerTris);   // 200k + the 80 flats' see-through ground floors (real glass and bars, step 23)
for (const I of T.interiors) { const bs = inner.filter(b => b.chunk === 'in:' + I.id), t = bs.reduce((a, b) => a + b.p.length / 9, 0); if (bs.length > 10 || t > (I.church ? 40000 : 25000)) fail('interior over budget', I.id, bs.length, t); }
if (T.interiors.filter(I => !I.church).length !== P.INTERIORS.length) fail('interior not built (no shopfront found)', P.INTERIORS.map(i => i.id));
// street trees: every kind is drawn with leaves and in variants (index.html); no bare or unknown kinds
{ const kinds = new Set(P.TREES.map(t => t.kind)); for (const k of kinds) if (!['plane', 'lime', 'pine', 'chestnut', 'oak', 'apple'].includes(k)) fail('tree kind without leaves or variants', k); }
// the valley (valley.mjs): drawn whole from every view; its own budget, no NaN
{ const { buildValley } = await import('./valley.mjs'), V = buildValley(P);
  console.log(`valley: ${(V.tris / 1000).toFixed(1)}k triangles, ` + Object.entries(V.inst).map(([k, v]) => `${k} ${v.length}`).join(', '));
  if (V.tris > 65000) fail('valley over budget', V.tris);
  for (const o of [V.hills, V.vines, V.mesh]) if (o.p.some(v => !Number.isFinite(v)) || o.c.some(v => !Number.isFinite(v))) fail('NaN in the valley');
  for (const l of Object.values(V.inst)) for (const e of l) if (e.some(v => !Number.isFinite(v))) fail('NaN in a valley instance');
  console.log(`valley: ${V.wins.length / 6} lit windows`); if (V.wins.length < 6 * 150 || V.wins.some(v => !Number.isFinite(v))) fail('valley windows'); }
// every wall triangle on a building's outer face faces out of its plot (reveals, glass and recesses are deeper in)
let inward = 0;
for (const b of T.parts.values()) {
  if (!['brick', 'plaster', 'stone', 'sandstone', 'roof', 'kit', 'wood'].includes(b.mat)) continue;
  for (let i = 0; i < b.p.length; i += 9) {
    if (b.mat === 'roof') { if (b.n[i + 1] < -0.3) inward++; continue; }       // roof slopes face up (edge boards are vertical)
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
console.log(`props: ${P.PROPS.length} placed (${P.PROPS.filter(e => !e.wall).length} with colliders)`);
// walking: the game's own character controller over scripted routes (stairs, wharves, bridges, the lock, the hill)
for (const p of [CHECK, ...WALKS]) { const r = await p; process.stdout.write(r.out); if (r.bad) fail(r.f); }
console.log(bad ? `TESTS FAIL (${bad})` : 'TESTS OK');
process.exitCode = bad ? 1 : 0;
