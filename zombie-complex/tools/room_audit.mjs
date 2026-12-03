// Floor 100 audit (FLOOR100_BRIEF.md phase 1): every 100 Level cell with its purpose (rooms100.mjs), size, doors, props
// placed (by kind), ceiling fixtures, finish layers and triangle count, and the purpose's required inventory checked
// against what is placed. Writes the generated part of ROOM_TRACKER.md (between the AUTO markers; the hand-written
// notes above / below are kept). Usage: node zombie-complex/tools/room_audit.mjs
import { readFileSync, writeFileSync } from 'fs';
import { buildComplex, LAY } from '../zc-build.mjs';
import { ROOMS100, PURPOSES } from '../rooms100.mjs';
const cx = buildComplex(), L = cx.levels.findIndex(l => l.key === 'l100'), lv = cx.levels[L], layName = Object.fromEntries(Object.entries(LAY).map(([k, v]) => [v, k]));
const rows = [], cats = {}, seen = {};
lv.cells.forEach((c, i) => {
  const no = lv.base + i + 1, nth = (seen[c.n] = (seen[c.n] ?? -1) + 1), spec = ROOMS100[nth ? `${c.n}#${nth + 1}` : c.n] || {}, pur = PURPOSES[spec.p] || null;
  const bb = c.bb, w = +(bb[2] - bb[0]).toFixed(1), d = +(bb[3] - bb[1]).toFixed(1);
  const props = {}; for (const q of lv.props) if (q.ci === i) props[q.k] = (props[q.k] || 0) + 1;
  const lights = lv.lights.filter(l => l.p[0] > bb[0] && l.p[0] < bb[2] && l.p[2] > bb[1] && l.p[2] < bb[3] && !c.corr).length;
  const lays = new Set();
  const doors = lv.doors.filter(dd => dd.cells && dd.cells.includes(i)).length || cx.portalsOf[lv.base + i].filter(p => cx.portals[p].kind !== 'shaft' && cx.portals[p].kind !== 'void').length;
  const req = pur ? pur.req : []; let have = 0; const miss = [];
  for (const [k, n] of req) { const ks = k.split('|'); const got = ks.reduce((s, kk) => s + (props[kk] || 0), 0); if (got >= n || ks.some(kk => (pur.builtin || []).includes(kk))) have++; else miss.push(k + (n > 1 ? ' x' + n : '')); }
  const pct = req.length ? Math.round(have / req.length * 100) : null;
  const cat = spec.p || (c.corr ? 'corridor' : c.t); cats[cat] = (cats[cat] || 0) + 1;
  rows.push({ no, name: c.n, use: c.t, purpose: pur ? pur.name : (c.corr ? 'Corridor' : '(unassigned)'), w, d, area: +c.area.toFixed(1), doors, lights, props, pct, tris: Math.round(c.A.p.length / 9), miss, status: spec.status || 'AUDITED', notes: spec.notes || '' });
});
const done = rows.filter(r => r.status === 'COMPLETE').length;
let md = `<!-- AUTO:BEGIN (tools/room_audit.mjs) -->\n## Overall: ${done} / ${rows.length} complete (${Math.round(done / rows.length * 100)} %)\n\n`;
md += '| # | Room | Purpose | Size m | Doors | Fixtures | Props placed | Inventory | Missing | Status |\n|---|---|---|---|---|---|---|---|---|---|\n';
for (const r of rows) md += `| ${r.no} | ${r.name} | ${r.purpose} | ${r.w} x ${r.d} | ${r.doors} | ${r.lights} | ${Object.entries(r.props).map(([k, n]) => k + (n > 1 ? ' ' + n : '')).join(', ') || '-'} | ${r.pct === null ? '-' : r.pct + ' %'} | ${r.miss.join(', ') || '-'} | ${r.status} |\n`;
md += '\n### Room categories\n' + Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, n]) => `- ${PURPOSES[k] ? PURPOSES[k].name : k}: ${n}`).join('\n') + '\n<!-- AUTO:END -->';
const f = new URL('../ROOM_TRACKER.md', import.meta.url); let old = ''; try { old = readFileSync(f, 'utf8'); } catch (e) {}
const out = old.includes('<!-- AUTO:BEGIN') ? old.replace(/<!-- AUTO:BEGIN[\s\S]*<!-- AUTO:END -->/, md) : '# Floor 100 room tracker\n\nGenerated table from tools/room_audit.mjs; per-room reports below it.\n\n' + md + '\n\n## Room reports\n';
writeFileSync(f, out); console.log(md.split('\n').slice(0, 3).join('\n'), '\n', JSON.stringify(cats));
