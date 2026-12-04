// Phase 1 test suite: node test.mjs   (runs the layout validator, then checks the loader output)
import { execFileSync } from 'node:child_process';
import { buildComplex, loadSetsG, DIM } from './zc-build.mjs';
import { FLOORS, BUDGET } from './levels.mjs';
import { SCRAP } from './zc-scrap.mjs';
let bad = 0; const fail = (...m) => { console.log('FAIL', ...m); bad++; };
try { process.stdout.write(execFileSync(process.execPath, ['validate.mjs'], { cwd: new URL('.', import.meta.url) })); }
catch (e) { process.stdout.write(e.stdout || ''); fail('validate.mjs'); }
const cx = buildComplex();
// every placed prop kind has a material ID for recycling (zc-scrap.mjs); people and vents are not props to recycle
{ const miss = new Set(); for (const lv of cx.levels) for (const q of lv.props || []) if (!SCRAP[q.k] && !/^(zf1|zwoman|zgirl|human)$/.test(q.k)) miss.add(q.k); if (miss.size) fail('props without a material ID', [...miss].join(' ')); }
for (const lv of cx.levels) {
  // production rules: props stand on something, nothing intersects (a second settle pass must find nothing to do)
  const sc = lv.settleCheck; if (sc && (sc.dropped || sc.shifted || sc.snapped)) fail(lv.key, `props not settled: ${sc.snapped} floating / sunk, ${sc.shifted} off their shelf, ${sc.dropped} intersecting`, sc.list.slice(0, 4).map(w => w.join(' ')).join('; '));
  for (const q of lv.props) if (q.p.some(v => !Number.isFinite(v))) fail(lv.key, 'NaN prop', q.k);
  if (lv.unhit.length) fail(lv.key, 'openings not on any wall', lv.unhit.join(', '));
  lv.cells.forEach((c, i) => {
    if (!c.A.p.length) fail(lv.key, 'cell has no geometry', c.n);
    if (c.A.p.some(v => !Number.isFinite(v)) || c.A.c.some(v => !Number.isFinite(v))) fail(lv.key, 'NaN in cell', c.n);
  });
  for (const col of lv.colliders) if ([...(col.c || []), ...(col.h || [])].some(v => !Number.isFinite(v))) fail(lv.key, 'NaN collider');
  // every streaming link has a portal in the loader (doors, fire doors, blast doors)
  lv.S.adj.forEach((s, i) => s.forEach(j => {
    const g = lv.base + i, h = lv.base + j;
    if (!cx.portalsOf[g].some(pi => { const p = cx.portals[pi]; return (p.a === g && p.b === h) || (p.a === h && p.b === g); })) fail(lv.key, 'link without portal', lv.cells[i].n, '->', lv.cells[j].n);
  }));
  const tris = lv.cells.reduce((s, c) => s + c.A.p.length / 9, 0);
  console.log(`${lv.key.padEnd(5)} loader: cells ${lv.cells.length} · walls ${lv.wallSegs} · doors ${lv.doors.length} · colliders ${lv.colliders.length} · ${(tris / 1000).toFixed(1)}k tris`);
}
// vertical links: every stair stacks, the 200 void opens onto the 100 machinery room
const shafts = cx.portals.filter(p => p.kind === 'shaft').length;
if (shafts !== 3 * (FLOORS.length - 1)) fail('stair shafts', shafts);
if (cx.portals.filter(p => p.kind === 'void').length !== FLOORS.reduce((s, F) => s + F.voids.length, 0)) fail('void links');
// streaming sets stay within the brief's budget across levels too
let worst = 0; for (let g = 0; g < cx.N; g++) { const { pre } = loadSetsG(cx, g); let a = 0; for (const k of pre) a += cx.levels[cx.cellLevel[k]].cells[k - cx.levels[cx.cellLevel[k]].base].area; worst = Math.max(worst, a); }
console.log(`cross-level prefetch worst ${Math.round(worst)} m²`);
if (worst > BUDGET.prefetch) fail('cross-level prefetch over budget', Math.round(worst));
// baked light (Phase 3): every replica level has a bake that matches its geometry
{ const { packLevel } = await import('./zc-light.mjs'), fs = await import('node:fs');
  for (const lv of cx.levels) if (lv.rep) {
    const f = new URL(`./bake/${lv.key}.json`, import.meta.url);
    if (!fs.existsSync(f)) { fail(lv.key, 'no light bake: node zombie-complex/tools/bake_light.mjs'); continue; }
    const j = JSON.parse(fs.readFileSync(f, 'utf8')), sig = packLevel(lv).sig;
    if (j.sig !== sig) fail(lv.key, 'light bake out of date (geometry changed): node zombie-complex/tools/bake_light.mjs');
    else console.log(`${lv.key.padEnd(5)} bake: ${j.W}x${j.H} atlas, ${lv.lights.length} lights (${lv.lights.filter(l => l.e).length} emergency), ${j.rays} rays`);
    const fm = new URL(`./bake/${lv.key}_m.json`, import.meta.url);   // noise masks (phase 3b): cheap, always kept in step
    if (!fs.existsSync(fm) || JSON.parse(fs.readFileSync(fm, 'utf8')).sig !== sig) fail(lv.key, 'mask bake missing or out of date: node zombie-complex/tools/bake_masks.mjs');
  } }
console.log(bad ? `TESTS FAIL (${bad})` : 'TESTS OK'); process.exit(bad ? 1 : 0);
