// Finish test: the REAL game page (headless Chromium + SwiftShader, slow) with the autopilot started 120 m
// before the flying finish of a 2 km stage (?km=2&at=..., ?record: an autopilot run that is saved and paid
// like a player's). Checks: the clock stops at the line (interpolated crossing, frozen after it), the
// auto-brake stops the car at the stop control before the end of the road, the results panel appears
// with the time, the run is saved per stage code + car (localStorage), the prize money is in the wallet,
// Restart starts a new run, a second run lists both in the top ten, Main menu goes back to the menu where
// the Stage step shows the saved best (after the reload), Next stage loads another seed and starts it.
// Usage (from rally/, static server on :8811): node tools/tests/finish.cjs [--shot dir]
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8811';
const argv = process.argv.slice(2), SHOT = argv.includes('--shot') ? argv[argv.indexOf('--shot') + 1] : null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const IGNORE = /favicon|Autoplay|AudioContext was not allowed|speechSynthesis|GPU stall due to ReadPixels|WebGL.*performance warning/i;
async function waitFor(page, fn, arg, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, arg); if (v) return v; } catch { /* page busy / navigating */ } await sleep(1000); } throw new Error('timeout: ' + what); }
const RUN = `${BASE}/index.html?auto&quality=quest&nocount&autopilot&record&km=2&seed=1977&at=1600`, RUN2 = RUN.replace('at=1600', 'at=1690');   // runs 2, 3: closer to the line
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [], t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
  try {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } }), page = await ctx.newPage();
    page.on('pageerror', e => errs.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errs.push('console: ' + m.text().slice(0, 240)); });
    const money = () => page.evaluate(() => JSON.parse(localStorage.getItem('rally.garage.v1') || '{"money":3000}').money);
    // ---- run 1: to the finish
    await page.goto(RUN);
    const m0 = await waitFor(page, () => window.__rally?.()?.st?.phase === 'run' && JSON.parse(localStorage.getItem('rally.garage.v1') || '{"money":3000}').money, null, 900000, 'run');
    const g = await page.evaluate(() => { const G = __rally(); return { fin: G.st.finish, stop: G.st.stop, L: G.road.L }; });
    check(g.fin === g.L - 280 && g.stop === g.fin + 240, `flying finish ${g.fin} m, stop control ${g.stop} m, road ends at ${g.L} m (${T()})`);
    // sample the clock and position every frame near the line (in the page): the crossing interpolated between two frames
    await page.evaluate(() => { const G = __rally(); window.__trace = []; const u = G.veh.update.bind(G.veh); G.veh.update = (dt, m) => { const s0 = G.veh.s, t0 = G.st.t; u(dt, m); if (Math.abs(G.veh.s - G.st.finish) < 30) __trace.push({ s0, s1: G.veh.s, t: t0, ph: G.st.phase }); }; });
    const d1 = await waitFor(page, () => { const G = __rally(); return G.st.phase === 'done' && { t: G.st.t, s: G.veh.s }; }, null, 900000, 'finish');
    const tr = await page.evaluate(() => __trace), fr = tr.find(x => x.s0 < g.fin && x.s1 >= g.fin);
    const k = fr ? (g.fin - fr.s0) / (fr.s1 - fr.s0) : -1;
    check(!!fr && d1.t > fr.t - 0.15 && d1.t <= fr.t + 0.11, `clock stopped at the crossing: ${d1.t.toFixed(3)} s (frame ${fr?.s0.toFixed(1)} -> ${fr?.s1.toFixed(1)} m, ${(k * 100).toFixed(0)} % into it) (${T()})`);
    await sleep(4000);
    const d2 = await page.evaluate(() => __rally().st.t);
    check(d2 === d1.t, `clock frozen after the finish (${d1.t.toFixed(3)} -> ${d2.toFixed(3)})`);
    const st = await waitFor(page, () => { const G = __rally(); return G.st.stopped && { s: G.veh.s, v: G.veh.speed }; }, null, 900000, 'stopped');
    check(st.s > g.fin && st.s < g.L - 25 && Math.abs(st.v) < 1, `auto-brake: stopped at the stop control (${st.s.toFixed(0)} m, board ${g.stop} m, road end ${g.L} m) (${T()})`);
    const res = await waitFor(page, () => { const el = document.getElementById('uiResults'); return el && !el.hidden && el.textContent; }, null, 120000, 'results panel');
    const tStr = await page.evaluate(() => { const t = __rally().st.t, c = Math.round(t * 100); return `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(2).padStart(5, '0')}`; });
    check(res.includes(tStr) && /New best/i.test(res) && /Top 10/i.test(res), `results panel: time ${tStr}, NEW BEST, top ten`);
    if (SHOT) await page.screenshot({ path: `${SHOT}/results-desktop.png`, timeout: 240000 }).catch(e => console.log('      (screenshot: ' + e.message.split('\n')[0] + ')'));
    const saved = await page.evaluate(() => { const k = Object.keys(localStorage).filter(k => k.startsWith('rally.times.v1|')); return { k, rec: k[0] && JSON.parse(localStorage.getItem(k[0])) }; });
    check(saved.k.length === 1 && /^rally\.times\.v1\|1977:forest:clear:2:.*rally-gen-\d+\|fabia$/.test(saved.k[0]) && saved.rec.runs.length === 1 && Math.abs(saved.rec.runs[0].time - d1.t) < 0.01, `time saved under the stage code + car (${saved.k[0]}: ${saved.rec?.runs?.length} run)`);
    const m1 = await money();
    check(m1 > m0, `prize money added to the wallet ($${m0} -> $${m1})`);
    // ---- Restart
    await page.$eval('#resRestart', b => b.click());   // a DOM click: the page draws at ~1 fps, too slow for Playwright's stability check
    const r = await waitFor(page, () => { const G = __rally(); return G.st.phase !== 'done' && { ph: G.st.phase, t: G.st.t, s: G.veh.s, open: !document.getElementById('uiResults').hidden }; }, null, 60000, 'restart');
    check(!r.open && r.t < 1 && r.s < 30, `Restart: panel closed, new run from the start (${r.ph}, ${r.s.toFixed(0)} m, ${r.t.toFixed(2)} s)`);
    // ---- run 2, then Main menu: the Stage step shows the best after the reload
    await page.goto(RUN2);
    await waitFor(page, () => window.__rally?.()?.st?.phase === 'done', null, 1500000, 'finish 2');
    const res2 = await waitFor(page, () => { const el = document.getElementById('uiResults'); return el && !el.hidden && document.querySelectorAll('#uiResults .ui-res-tab tr').length; }, null, 180000, 'results 2');
    check(res2 >= 2, `second run: the top ten lists both runs (${res2} rows)`);
    const best = await page.evaluate(() => { const k = Object.keys(localStorage).find(k => k.startsWith('rally.times.v1|')); const r = JSON.parse(localStorage.getItem(k)).runs; const t = Math.min(...r.map(x => x.time)), c = Math.round(t * 100); return `${Math.floor(c / 6000)}:${((c % 6000) / 100).toFixed(2).padStart(5, '0')}`; });
    await page.$eval('#resQuit', b => b.click());
    await page.waitForURL(u => !/auto/.test(u.search), { timeout: 60000 });
    await page.waitForSelector('.fl-steps [data-go=stage]'); await page.click('.fl-steps [data-go=stage]');
    const shown = await waitFor(page, () => document.getElementById('flBest')?.textContent, null, 30000, 'best on the stage step');
    check(shown.includes(best), `Main menu: back in the menu; the Stage step shows the saved best "${shown}" (best ${best})`);
    if (SHOT) await page.screenshot({ path: `${SHOT}/menu-best.png`, timeout: 120000 }).catch(e => console.log('      (screenshot: ' + e.message.split('\n')[0] + ')'));
    // ---- run 3, then Next stage: another seed, started at once
    await page.goto(RUN2);
    await waitFor(page, () => window.__rally?.()?.st?.phase === 'done', null, 1500000, 'finish 3');
    await waitFor(page, () => !document.getElementById('uiResults')?.hidden, null, 180000, 'results 3');
    await page.$eval('#resNext', b => b.click());
    await page.waitForURL(u => /step=drive/.test(u.search) && !/seed=1977/.test(u.search), { timeout: 60000 });
    const nx = await waitFor(page, () => { const G = window.__rally?.(); return G?.world && { seed: G.world.seedText, km: G.world.stageKm }; }, null, 600000, 'next stage starts');
    check(nx.seed !== '1977' && nx.km === 2, `Next stage: a new seed ${nx.seed} (same length ${nx.km} km) starts loading at once`);
    check(errs.length === 0, `no page errors (${errs.length})${errs.length ? '\n  ' + errs.slice(0, 8).join('\n  ') : ''}`);
  } catch (e) { console.log('FAIL  ' + e.message); fails++; if (errs.length) console.log('  ' + errs.slice(0, 8).join('\n  ')); }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS', `(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(fails ? 1 : 0);
})();
