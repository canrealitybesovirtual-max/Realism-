#!/usr/bin/env node
/* CQC learning bot, headless: runs cqc/bot/learnbot.js (the same bot you watch with ?dev&bot) for a while and reports
 * each life, the score trend and any page errors. Drawing is stubbed for speed unless --show.
 *
 *   node cqc/tools/learnbot.js [--minutes 20] [--lives 0] [--brain in.json] [--out brain.json] [--show] [--coverage] [--port 0]
 *
 * --brain loads a saved brain first (the overlay's Export); --out saves the brain at the end. --lives N stops after
 * N deaths. One browser at a time (shared memory).
 * The QA report (cqc/bot/qa.js: hitches, errors, falls, clipping, physics, stuck, frame time, balance) is written to
 * cqc/bot/reports/qa-<time>.md and .json. --coverage also lists the game's named functions that never ran in the run
 * (V8 precise coverage; slower) in the report and in coverage-<time>.txt.
 */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const fs = require('fs');

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const MINUTES = +arg('minutes', 20), LIVES = +arg('lives', 0), SHOW = !!arg('show', false), COVER = !!arg('coverage', false);
const ROOT = path.resolve(__dirname, '..', '..');
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

(async () => {
  const port = +arg('port', 0) || await freePort();
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  process.on('exit', () => { try { srv.kill(); } catch (e) { /* gone */ } });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ headless: !SHOW, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('page: ' + String(e && e.message || e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  const brain = arg('brain') ? fs.readFileSync(String(arg('brain')), 'utf8') : null;
  await page.addInitScript((b) => { if (b) localStorage.setItem('cqc.learnbot.v1', b); }, brain);
  await page.addInitScript(() => { try { localStorage.removeItem('cqc.qa.v1'); } catch (e) { /* first visit */ } });   // a report per run
  if (COVER) await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: false });
  const url = `http://127.0.0.1:${port}/cqc/index.html?bot&legal=skip&device=pc&lite=on&lowmem=on`;
  console.log('[learnbot] ' + url);
  const t0 = Date.now(), ts = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__cqcLearnBot && window.__cqcDev.isStarted(), null, { timeout: 600000, polling: 1000 });
  console.log(`[learnbot] ${ts()} started`);
  if (!SHOW) await page.evaluate(() => { const r = window.__cqcDev.renderer; r.render = () => {}; });
  let seen = 0, last = '';
  while (Date.now() - t0 < MINUTES * 60000) {
    await page.waitForTimeout(5000);
    const s = await page.evaluate(() => { const L = window.__cqcLearnBot, B = JSON.parse(localStorage.getItem('cqc.learnbot.v1') || '{"lives":[]}');
      return { st: L.st, life: L.lifeRec && L.lifeRec.n, rooms: L.lifeRec && L.lifeRec.rooms, hp: Math.round(window.__cqcDev.playerState.hp), slot: window.__cqcDev.stream.current && window.__cqcDev.stream.current.slot, log: L.log.slice(-1)[0] || '', lives: B.lives, mu: B.mu, qa: Object.values(window.__cqcQA.data.issues).length }; });
    for (const l of s.lives.slice(seen)) console.log(`[learnbot] ${ts()} LIFE ${l.n}: score ${l.F} (${l.rooms} rooms, ${l.kills} kills, ${l.secs} s) - ${l.cause}`);
    seen = s.lives.length;
    const line = `${s.st} life ${s.life} slot ${s.slot} hp ${s.hp} rooms ${s.rooms} qa ${s.qa} | ${s.log}`;
    if (line !== last) { console.log(`[learnbot] ${ts()} ${line}`); last = line; }
    if (LIVES && seen >= LIVES) break;
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'), dir = path.join(ROOT, 'cqc', 'bot', 'reports');
  fs.mkdirSync(dir, { recursive: true });
  if (COVER) {   // the game's named functions that never ran (the inline script of index.html)
    const cov = await page.coverage.stopJSCoverage(), E = cov.find((c) => /cqc\/index\.html$/.test(c.url.split('?')[0]) && c.source && c.source.length > 1e6);
    if (E) {
      const lineAt = (() => { const nl = []; for (let i = 0; i < E.source.length; i++) if (E.source.charCodeAt(i) === 10) nl.push(i); return (o) => { let lo = 0, hi = nl.length; while (lo < hi) { const m = (lo + hi) >> 1; if (nl[m] < o) lo = m + 1; else hi = m; } return lo + 1; }; })();
      const html = fs.readFileSync(path.join(ROOT, 'cqc', 'index.html'), 'utf8'), off = html.indexOf(E.source.slice(0, 200)), base = off >= 0 ? html.slice(0, off).split('\n').length - 1 : 0;
      const fns = E.functions.filter((f) => f.functionName && f.ranges.length);
      const never = fns.filter((f) => f.ranges[0].count === 0).map((f) => ({ name: f.functionName, line: base + lineAt(f.ranges[0].startOffset) }));
      never.sort((a, b) => a.line - b.line);
      fs.writeFileSync(path.join(dir, `coverage-${stamp}.txt`), never.map((f) => `${f.line}\t${f.name}`).join('\n') + '\n');
      const txt = `${never.length} of ${fns.length} named functions never ran (index.html line, name: cqc/bot/reports/coverage-${stamp}.txt). Many are headset, multiplayer or menu code a solo desktop run never reaches.`;
      await page.evaluate((c) => { window.__cqcQA.data.cover = c; }, txt);
    }
  }
  const rep = await page.evaluate(() => ({ md: window.__cqcQA.report(), json: window.__cqcQA.json() }));
  fs.writeFileSync(path.join(dir, `qa-${stamp}.md`), rep.md + '\n'); fs.writeFileSync(path.join(dir, `qa-${stamp}.json`), rep.json);
  console.log(`[learnbot] QA report: cqc/bot/reports/qa-${stamp}.md`);
  const B = await page.evaluate(() => localStorage.getItem('cqc.learnbot.v1'));
  if (arg('out') && B) fs.writeFileSync(String(arg('out')), B);
  await browser.close();
  const lives = B ? JSON.parse(B).lives : [];
  const avg = (a) => (a.length ? (a.reduce((s, l) => s + l.F, 0) / a.length).toFixed(2) : '-');
  console.log(`\n===== learnbot: ${lives.length} lives, first 5 avg ${avg(lives.slice(0, 5))}, last 5 avg ${avg(lives.slice(-5))} =====`);
  for (const e of [...new Set(errs)].slice(0, 20)) console.log('  ' + e);
  console.log(errs.length ? 'ERRORS: ' + errs.length : 'no page errors');
  process.exit(errs.some((e) => /learnbot|page:/.test(e)) ? 1 : 0);
})();
