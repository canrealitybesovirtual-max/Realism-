#!/usr/bin/env node
/* CQC layout checker (3.23): generates thousands of combat rooms in the real page (layouts only, nothing built) and
 * checks each (determinism for multiplayer, door-to-door walk, reachable floor, doorways, lights, QC, item budget).
 *   node cqc/tools/layoutcheck.js [--seeds 20] [--slots 300] [--seed-list 1337,1,2]
 * Prints a table per room type and every failing room id ('<world seed>-<slot>'); exit 1 on any failure.
 * Needs playwright (as autorun.js) and python3 (serves the repo). */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const ROOT = path.resolve(__dirname, '..', '..');
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
(async () => {
  const seeds = arg('seed-list') ? String(arg('seed-list')).split(',').map(Number) : [1337, ...Array.from({ length: +arg('seeds', 20) - 1 }, (_, i) => i + 1)];
  const slots = +arg('slots', 300), port = await freePort();
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => { try { srv.kill(); } catch (e) { /* gone */ } });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] });
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 300)));
  let code = 0;
  try {
    await page.goto(`http://127.0.0.1:${port}/cqc/index.html?dev&legal=skip&device=pc&lite=on&lowmem=on${arg('url-extra', '') || ''}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => window.__cqcDev && window.__cqcDev.layoutCheck && window.__cqcDev.isReady && window.__cqcDev.isReady(), null, { timeout: 600000, polling: 1000 });
    const all = { rooms: 0, fails: [], warns: [], nondet: [], types: {}, rep: [0, 0, 0], pat: {}, ms: 0 };
    for (const s of seeds) {                                        // one seed per call: the page stays responsive between
      const r = await page.evaluate(([s2, n]) => window.__cqcDev.layoutCheck({ seeds: [s2], slots: n }), [s, slots]);
      all.rooms += r.rooms; all.fails.push(...r.fails); all.warns.push(...r.warns); all.nondet.push(...r.nondet); all.ms += r.ms; if (r.rep) r.rep.forEach((v, i) => { all.rep[i] += v; }); if (r.pat) for (const [k, v] of Object.entries(r.pat)) all.pat[k] = (all.pat[k] || 0) + v;
      for (const [t, v] of Object.entries(r.types)) { const a = all.types[t] || (all.types[t] = { n: 0, items: 0, itemsMax: 0, area: 0, areaMin: 1e9, fails: 0 });
        a.items = (a.items * a.n + v.items * v.n) / (a.n + v.n); a.area = (a.area * a.n + v.area * v.n) / (a.n + v.n); a.n += v.n;
        a.itemsMax = Math.max(a.itemsMax, v.itemsMax); a.areaMin = Math.min(a.areaMin, v.areaMin); a.fails += v.fails; }
      process.stdout.write(`seed ${s}: ${r.rooms} rooms, ${r.fails.length} failing, ${r.nondet.length} not deterministic (${r.ms} ms)\n`);
    }
    console.log(`\n${all.rooms} rooms over ${seeds.length} world seeds x ${slots} slots in ${(all.ms / 1000).toFixed(1)} s`);
    console.log(`same type as 1 / 2 / 3 rooms back: ${all.rep.map((v) => (100 * v / Math.max(1, all.rooms)).toFixed(1) + '%').join(' / ')}`);
    console.log('door patterns / shapes / pillared rooms: ' + Object.entries(all.pat).map(([k, v]) => `${k} ${v}`).join(', '));
    console.log('type        rooms  items avg/max  open floor avg/min (m2)  failing');
    for (const [t, a] of Object.entries(all.types).sort()) console.log(`${t.padEnd(11)} ${String(a.n).padStart(5)}  ${a.items.toFixed(1).padStart(5)} / ${String(a.itemsMax).padEnd(4)}  ${a.area.toFixed(1).padStart(8)} / ${a.areaMin.toFixed(1).padEnd(14)} ${a.fails}`);
    if (all.nondet.length) { code = 1; console.log(`\nNOT DETERMINISTIC (multiplayer would build different rooms): ${all.nondet.length}\n  ` + all.nondet.slice(0, 40).join('\n  ')); }
    if (all.fails.length) { code = 1; console.log(`\nFAILING ROOMS: ${all.fails.length}\n  ` + all.fails.slice(0, 80).join('\n  ') + (all.fails.length > 80 ? `\n  ... ${all.fails.length - 80} more` : '')); }
    if (all.warns.length) console.log(`\nwarnings (playable, generator taste rules not met): ${all.warns.length}\n  ` + all.warns.slice(0, +(arg('warn-n', 20))).join('\n  '));
    if (errs.length) { code = 1; console.log('\nPAGE ERRORS:\n  ' + errs.join('\n  ')); }
    console.log(code ? '\nFAIL' : '\nPASS');
  } catch (e) { console.log('harness: ' + (e && e.message || e)); code = 2; }
  await browser.close(); process.exit(code);
})();
