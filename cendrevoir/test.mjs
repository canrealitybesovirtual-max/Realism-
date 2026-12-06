// Cendrevoir test suite: node test.mjs  (layout checker, then the geometry and collider build)
import { execFileSync } from 'node:child_process';
import * as THREE from '../cqc/vendor/three/build/three.module.js';
import { buildTown } from './build.mjs';
import * as P from './plan.mjs';

let bad = 0; const fail = (...m) => { console.log('FAIL', ...m); bad++; };
try { process.stdout.write(execFileSync(process.execPath, ['check.mjs'], { cwd: new URL('.', import.meta.url) })); }
catch (e) { process.stdout.write(e.stdout || ''); fail('check.mjs'); }

const t0 = performance.now(), T = buildTown(THREE), ms = performance.now() - t0;
const byMat = new Map(); let draws = 0;
for (const b of T.parts.values()) {
  draws++;
  if (b.p.some(v => !Number.isFinite(v)) || b.u.some(v => !Number.isFinite(v)) || b.n.some(v => !Number.isFinite(v))) fail('NaN in', b.mat, b.chunk);
  if (b.p.length / 3 !== b.u.length / 2 || b.p.length !== b.c.length || b.p.length !== b.n.length) fail('attribute sizes differ', b.mat, b.chunk);
  byMat.set(b.mat, (byMat.get(b.mat) || 0) + b.p.length / 9);
}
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
// budget: the whole town drawn must stay well inside a Quest frame
if (draws > 120) fail('too many draw buckets', draws);
if (T.tris > 200000) fail('too many triangles', T.tris);
// every building triangle faces out of its plot (walls) or up (roofs)
let inward = 0;
for (const b of T.parts.values()) {
  if (!['brick', 'plaster', 'stone', 'roof'].includes(b.mat)) continue;
  for (let i = 0; i < b.p.length; i += 9) {
    const cx = (b.p[i] + b.p[i + 3] + b.p[i + 6]) / 3, cy = (b.p[i + 1] + b.p[i + 4] + b.p[i + 7]) / 3, cz = (b.p[i + 2] + b.p[i + 5] + b.p[i + 8]) / 3;
    if (cy < 0.5 || Math.abs(b.n[i + 1]) > 0.99) continue;
    const hosts = T.plots.filter(p => P.inObb(p, cx, cz, 0.05));       // a shared wall belongs to either neighbour
    if (!hosts.length || hosts.some(p => p.lm?.oriel || p.lm?.turret || p.lm?.towers || p.lm?.waterArch)) continue;
    if (hosts.every(p => (cx - p.cx) * b.n[i] + (cz - p.cz) * b.n[i + 2] < -1e-3)) inward++;
  }
}
if (inward) fail('building faces facing inward', inward);
// walking: the game's own character controller over scripted routes (stairs, wharves, bridges, the lock, the hill)
try { process.stdout.write(execFileSync(process.execPath, ['walk.mjs'], { cwd: new URL('.', import.meta.url) })); }
catch (e) { process.stdout.write(e.stdout || ''); fail('walk.mjs'); }
console.log(bad ? `TESTS FAIL (${bad})` : 'TESTS OK');
process.exitCode = bad ? 1 : 0;
